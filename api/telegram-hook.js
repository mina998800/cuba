// POST /api/telegram-hook → تليجرام بيبعت هنا لما صاحب المطعم يدوس زرار في الرسالة
// بيتظبط مرة واحدة: setWebhook مع secret_token = TELEGRAM_WEBHOOK_SECRET
const lib = require('./_lib');

const MAP = { ok: 'confirmed', no: 'cancelled', out: 'out', done: 'delivered' };
const LABEL = { confirmed: 'اتأكد — جاري التحضير', cancelled: 'اتلغى', out: 'خرج للتوصيل', delivered: 'اتسلم' };

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });

  const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '');
  const got = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  if (secret && got !== secret) return lib.json(res, 401, { error: 'unauthorized' });
  if (!lib.telegramConfigured) return lib.json(res, 503, { error: 'telegram not configured' });

  let update;
  try {
    update = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return lib.json(res, 400, { error: 'bad json' });
  }

  // البوت اتضاف لجروب؟ نسجّله. لو اللي ضافه هو صاحب البوت (نفس رقم شاته الخاص) يتفعّل لوحده.
  const mcm = update.my_chat_member;
  const grp = mcm ? mcm.chat : (update.message && update.message.chat);
  if (grp && (grp.type === 'group' || grp.type === 'supergroup')) {
    const joined = mcm ? ['member', 'administrator'].includes(mcm.new_chat_member && mcm.new_chat_member.status) : true;
    const who = mcm ? mcm.from : (update.message && update.message.from);
    const st = await lib.getTgState();
    st.seen = st.seen || {};
    st.seen[String(grp.id)] = { title: String(grp.title || '').slice(0, 80), type: grp.type, byUserId: who && who.id, joined, at: new Date().toISOString() };
    if (mcm && joined && who && String(who.id) === lib.TG_CHAT && String(st.groupId || '') !== String(grp.id)) {
      st.groupId = String(grp.id);
      await lib.tgApi('sendMessage', { chat_id: grp.id, text: '✅ كوبا برجر: الجروب ده اتفعّل لاستقبال الأوردرات. أي حد من الجروب يقدر يدوس أزرار التأكيد.' }).catch(function () {});
    }
    await lib.setTgState(st);
    return lib.json(res, 200, { ok: true, group: true });
  }
  if (mcm) return lib.json(res, 200, { ok: true, ignored: true });

  const cq = update.callback_query;
  if (!cq) return lib.json(res, 200, { ok: true, ignored: true });

  // الضغطات تتقبل بس من شات صاحب البوت أو الجروب المفعّل
  const allowed = await lib.tgTargets();
  const cqChat = cq.message && cq.message.chat && String(cq.message.chat.id);
  if (!cqChat || !allowed.includes(cqChat)) {
    await lib.tgApi('answerCallbackQuery', { callback_query_id: cq.id, text: 'مش مسموح' }).catch(function () {});
    return lib.json(res, 200, { ok: true, ignored: true });
  }
  const tapper = [cq.from && cq.from.first_name, cq.from && cq.from.last_name].filter(Boolean).join(' ').slice(0, 40);

  const data = String(cq.data || '');
  const parts = data.split(':');
  const action = parts[0];
  const id = parts[1];
  const status = MAP[action];
  const order = id ? await lib.getOrder(id) : null;

  if (!status || !order) {
    await lib.tgApi('answerCallbackQuery', { callback_query_id: cq.id, text: 'الأوردر مش موجود' }).catch(function () {});
    return lib.json(res, 200, { ok: true });
  }

  // ضغطة قديمة متأخرة ما ترجّعش الأوردر لورا (خصوصًا مع التحريك التلقائي)
  const RANK = { new: 0, confirmed: 1, out: 2, delivered: 3 };
  const stale = status === 'cancelled'
    ? (order.status === 'delivered' || order.status === 'cancelled')
    : (order.status === 'cancelled' || RANK[status] <= RANK[order.status]);
  if (stale) {
    await lib.tgApi('answerCallbackQuery', { callback_query_id: cq.id, text: 'الأوردر دلوقتي: ' + (LABEL[order.status] || order.status) }).catch(function () {});
    return lib.json(res, 200, { ok: true, id: order.id, status: order.status, ignored: true });
  }

  order.status = status;
  if (status === 'out') order.etaMinutes = order.etaMinutes || 30;
  order.history.push({ status, at: new Date().toISOString(), by: 'telegram' + (tapper ? ':' + tapper : ''), source: 'telegram' });
  await lib.updateOrder(order);

  await lib.tgApi('answerCallbackQuery', { callback_query_id: cq.id, text: 'تم: ' + LABEL[status] }).catch(function () {});
  const msg = cq.message || {};
  if (msg.chat && msg.message_id) {
    order.tgMessages = order.tgMessages || [];
    if (!order.tgMessages.some((m) => String(m.chat_id) === String(msg.chat.id) && m.message_id === msg.message_id)) {
      order.tgMessages.push({ chat_id: String(msg.chat.id), message_id: msg.message_id });
      await lib.updateOrder(order);
    }
  }
  await lib.syncTelegram(order);

  return lib.json(res, 200, { ok: true, id: order.id, status: order.status });
};
