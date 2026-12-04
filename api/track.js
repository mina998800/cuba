// GET /api/track?t=<trackToken>          → متابعة أوردر من لينك فيه توكن عشوائي
// GET /api/track?phone=01x&code=ABC123   → متابعة برقم الموبايل + كود الأوردر
// بيرجع بيانات مختصرة: العنوان مش كامل والملاحظات مش موجودة (التفاصيل الكاملة لصاحب المطعم بس)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return lib.json(res, 405, { error: 'method not allowed' });

  if (!(await lib.rateLimitOk(lib.clientIp(req), 'track', 20))) {
    return lib.json(res, 429, { error: 'محاولات كتير جدًا، جرب بعد 10 دقايق' });
  }

  const token = String(req.query.t || '').trim();
  if (token) {
    const order = await lib.getOrderByTrackToken(token);
    if (!order) return lib.json(res, 404, { error: 'لينك المتابعة مش صحيح أو الأوردر مش موجود' });
    return lib.json(res, 200, { orders: [lib.publicOrder(order)], demo: !lib.hasStore });
  }

  const phone = lib.normalizePhone(req.query.phone || '');
  const code = String(req.query.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!lib.isValidEgyptianPhone(phone)) {
    return lib.json(res, 400, { error: 'اكتب رقم الموبايل اللي اتطلب بيه (11 رقم يبدأ بـ 01)' });
  }
  if (!code) {
    return lib.json(res, 400, { error: 'اكتب كود الأوردر اللي ظهرلك بعد ما طلبت (6 حروف/أرقام)' });
  }

  const order = await lib.getOrderByTrackCode(code);
  // لازم الرقم والكود يكونوا لنفس الأوردر — مفيش أي معلومات لو الكود مش مطابق
  if (!order || !order.customer || order.customer.phone !== phone) {
    return lib.json(res, 200, { orders: [], demo: !lib.hasStore });
  }

  return lib.json(res, 200, { orders: [lib.publicOrder(order)], demo: !lib.hasStore });
};
