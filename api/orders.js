// POST /api/orders  → أوردر جديد (العميل)
// GET  /api/orders  → كل الأوردرات (صاحب المطعم — Bearer token)
const lib = require('./_lib');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET' && req.query && req.query.sweep) {
    // cron يومي: بيطبّق التحريك التلقائي على الأوردرات المتأخرة (مفيش بيانات بترجع)
    try { const l = await lib.listOrders(300); return lib.json(res, 200, { ok: true, checked: l.length }); } catch (e) { return lib.json(res, 500, { ok: false }); }
  }
  if (req.method === 'GET') {
    const session = lib.requireOwner(req, res);
    if (!session) return;
    const orders = await lib.listOrders(300);
    const settings = await lib.getSettings();
    return lib.json(res, 200, {
      orders,
      demo: !lib.hasStore,
      ownerEmail: lib.OWNER_EMAIL,
      emailConfigured: lib.emailConfigured,
      telegramConfigured: lib.telegramConfigured,
      accountsConfigured: lib.accountsConfigured,
      settings,
      session: { email: session.email, name: session.name, role: session.role },
    });
  }

  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });

  if (!(await lib.rateLimitOk(lib.clientIp(req), 'order', 20))) {
    return lib.json(res, 429, { error: 'طلبات كتير جدًا، جرب بعد شوية' });
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
  }

  const settings = await lib.getSettings();
  if (!settings.shopOpen) {
    return lib.json(res, 409, { error: settings.closedMessage || 'المطعم قافل دلوقتي', closed: true });
  }

  const { order, error } = await lib.buildOrder(body, settings);
  if (error) return lib.json(res, 400, { error });

  let guard = 0;
  while (guard++ < 20) {
    const dupId = await lib.getOrder(order.id);
    const dupCode = await lib.getOrderByTrackCode(order.trackCode);
    if (!dupId && !dupCode) break;
    if (dupId) order.id = 'CB-' + String(Math.floor(10000 + Math.random() * 90000));
    if (dupCode) order.trackCode = randomCode();
  }

  await lib.saveOrder(order);

  const baseUrl = lib.baseUrlOf(req);
  let email = { ok: false };
  let tg = { ok: false };
  try { email = await lib.sendOwnerEmail(order, baseUrl); } catch (e) { email = { ok: false, error: String((e && e.message) || e) }; }
  try { tg = await lib.sendTelegramOrder(order, baseUrl); } catch (e) { tg = { ok: false, error: String((e && e.message) || e) }; }

  order.email = email.ok ? 'sent' : (email.skipped || 'failed');
  order.emailError = email.ok ? '' : String(email.error || (email.status ? email.status + ' ' + (email.response || '') : '')).slice(0, 200);
  if (tg.messages) order.tgMessages = tg.messages;
  order.telegram = tg.ok ? 'sent' : (tg.skipped || 'failed');
  order.telegramError = tg.ok ? '' : String(tg.error || (tg.status ? tg.status + ' ' + (tg.response || '') : '')).slice(0, 200);
  try { await lib.updateOrder(order); } catch (e) { /* متسجل أصلًا */ }

  return lib.json(res, 200, {
    ok: true,
    id: order.id,
    total: order.total,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    serviceFee: order.serviceFeeChargedTo === 'customer' ? order.serviceFee : 0,
    area: order.area,
    trackCode: order.trackCode,
    trackToken: order.trackToken,
    demo: !lib.hasStore,
    emailSent: !!email.ok,
    telegramSent: !!tg.ok,
  });
};
