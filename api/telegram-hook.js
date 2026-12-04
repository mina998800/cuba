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

  const cq = update.callback_query;
  if (!cq) return lib.json(res, 200, { ok: true, ignored: true });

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
  order.history.push({ status, at: new Date().toISOString(), by: 'telegram', source: 'telegram' });
  await lib.updateOrder(order);

  await lib.tgApi('answerCallbackQuery', { callback_query_id: cq.id, text: 'تم: ' + LABEL[status] }).catch(function () {});
  const msg = cq.message || {};
  if (msg.chat && msg.message_id) {
    const text = String(msg.text || '') + '\n\n➡️ ' + LABEL[status] + ' (' + new Date().toLocaleTimeString('ar-EG') + ')';
    await lib.tgApi('editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text: text, disable_web_page_preview: true }).catch(function () {});
  }

  return lib.json(res, 200, { ok: true, id: order.id, status: order.status });
};
