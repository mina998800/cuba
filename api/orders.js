// POST /api/orders            → إنشاء أوردر جديد (العميل)
// GET  /api/orders            → قائمة الأوردرات (صاحب المطعم — Bearer token)
const lib = require('./_lib');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    if (!lib.requireOwner(req, res)) return;
    const orders = await lib.listOrders();
    return lib.json(res, 200, {
      orders,
      demo: !lib.hasKV,
      ownerEmail: lib.OWNER_EMAIL,
      emailConfigured: lib.emailConfigured,
      ownerConfigured: lib.ownerConfigured,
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
  const { order, error } = lib.buildOrder(body);
  if (error) return lib.json(res, 400, { error });

  // رقم أوردر وكود متابعة غير مكررين
  let guard = 0;
  while (guard++ < 20) {
    const dupId = await lib.getOrder(order.id);
    const dupCode = await lib.getOrderByTrackCode(order.trackCode);
    if (!dupId && !dupCode) break;
    if (dupId) order.id = 'CB-' + String(Math.floor(10000 + Math.random() * 90000));
    if (dupCode) order.trackCode = randomCode();
  }

  await lib.saveOrder(order);

  // إيميل صاحب المطعم — لو فشل، الأوردر يتسجل عادي ومنقولش للعميل حاجة
  const baseUrl = lib.baseUrlOf(req);
  let email = { ok: false };
  try {
    email = await lib.sendOwnerEmail(order, baseUrl);
  } catch (e) {
    email = { ok: false, error: String((e && e.message) || e) };
  }

  // نسجل حالة الإيميل على الأوردر عشان تظهر في لوحة صاحب المطعم
  order.email = email.ok ? 'sent' : (email.skipped || 'failed');
  order.emailError = email.ok ? '' : String(email.error || (email.status ? email.status + ' ' + (email.response || '') : '')).slice(0, 200);
  try { await lib.updateOrder(order); } catch (e) { /* الأوردر متسجل أصلًا */ }

  return lib.json(res, 200, {
    ok: true,
    id: order.id,
    total: order.total,
    trackCode: order.trackCode,
    trackToken: order.trackToken,
    demo: !lib.hasKV,
    emailSent: !!email.ok,
  });
};
