// POST /api/orders  → إنشاء أوردر جديد (العميل)
// GET  /api/orders?key=... → قائمة الأوردرات (صاحب المطعم)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    if ((req.query.key || '') !== lib.OWNER_KEY) return lib.json(res, 401, { error: 'غير مصرح' });
    const orders = await lib.listOrders();
    return lib.json(res, 200, { orders, demo: !lib.hasKV, ownerEmail: lib.OWNER_EMAIL });
  }

  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });

  if (!(await lib.rateLimitOk(lib.clientIp(req)))) {
    return lib.json(res, 429, { error: 'طلبات كتير جدًا، جرب بعد شوية' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { order, error } = lib.buildOrder(body);
  if (error) return lib.json(res, 400, { error });

  // رقم أوردر غير مكرر
  while (await lib.getOrder(order.id)) {
    order.id = 'CB-' + String(Math.floor(10000 + Math.random() * 90000));
  }

  await lib.saveOrder(order);

  // إيميل صاحب المطعم — لو فشل، الأوردر يتسجل عادي ومنقولش للعميل حاجة
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const baseUrl = proto + '://' + req.headers.host;
  let email = { ok: false };
  try {
    email = await lib.sendOwnerEmail(order, baseUrl);
  } catch (e) {
    email = { ok: false, error: String(e && e.message || e) };
  }

  // نسجل حالة الإيميل على الأوردر عشان تظهر في لوحة صاحب المطعم
  order.email = email.ok ? 'sent' : (email.skipped || 'failed');
  try { await lib.updateOrder(order); } catch (e) { /* الأوردر متسجل أصلًا */ }

  return lib.json(res, 200, {
    ok: true,
    id: order.id,
    total: order.total,
    demo: !lib.hasKV,
    emailSent: !!email.ok,
  });
};
