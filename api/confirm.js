// GET /api/confirm?id=...&key=... → لينك التأكيد اللي بيوصل صاحب المطعم في الإيميل
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if ((req.query.key || '') !== lib.OWNER_KEY) return lib.json(res, 401, { error: 'غير مصرح' });

  const order = await lib.getOrder(String(req.query.id || ''));
  if (!order) return lib.json(res, 404, { error: 'الأوردر مش موجود' });

  if (order.status === 'new') {
    order.status = 'confirmed';
    order.history.push({ status: 'confirmed', at: new Date().toISOString() });
    await lib.saveOrder(order);
  }

  res.statusCode = 302;
  res.setHeader('Location', '/owner.html?key=' + encodeURIComponent(lib.OWNER_KEY) + '&done=' + encodeURIComponent(order.id));
  res.end();
};
