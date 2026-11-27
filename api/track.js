// GET /api/track?phone=01xxxxxxxxx → أوردرات الرقم ده للعميل (متابعة الحالة)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return lib.json(res, 405, { error: 'method not allowed' });

  if (!(await lib.rateLimitOk(lib.clientIp(req)))) {
    return lib.json(res, 429, { error: 'محاولات كتير جدًا، جرب بعد 10 دقايق' });
  }

  const phone = lib.normalizePhone(req.query.phone || '');
  if (!lib.isValidEgyptianPhone(phone)) {
    return lib.json(res, 400, { error: 'اكتب رقم الموبايل اللي اتطلب بيه (11 رقم يبدأ بـ 01)' });
  }

  const orders = await lib.listOrdersByPhone(phone);
  // ملاحظة: مبدئيًا صفحة المتابعة بتعرض كل تفاصيل الأوردر (اسم/عنوان/ملاحظات)
  // لأن صاحب المشروع طلب كده دلوقتي، وده ممكن يتقفل بعدين.
  return lib.json(res, 200, {
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status,
      etaMinutes: o.etaMinutes,
      lines: o.lines,
      total: o.total,
      customer: o.customer,
      history: o.history,
      createdAt: o.createdAt,
    })),
    demo: !lib.hasKV,
  });
};
