// لينك التأكيد اللي بيوصل صاحب المطعم في الإيميل: /api/confirm?id=CB-1234&s=<توقيع>
// GET  → صفحة فيها زرار تأكيد (عشان أي فتح تلقائي للينك ميعملش تأكيد بالغلط)
// POST → تأكيد الأوردر وتحويله للوحة الأوردرات
const lib = require('./_lib');

function page(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body{margin:0;background:#0d0d0f;color:#f5f1e6;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
  .card{background:#17171b;border:1px solid #2a2a31;border-radius:18px;padding:26px 22px;max-width:420px;width:100%;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.5)}
  h1{font-size:20px;margin:0 0 10px}
  p{color:#b9b3a4;line-height:1.7;font-size:15px;margin:8px 0}
  .gold{color:#e0b64c}
  button{margin-top:18px;width:100%;padding:15px;border:0;border-radius:14px;background:linear-gradient(135deg,#e0b64c,#c8952b);color:#1a1206;font-size:17px;font-weight:800;cursor:pointer}
  a{color:#e0b64c}
</style></head><body><div class="card">${bodyHtml}</div></body></html>`;
}

module.exports = async function handler(req, res) {
  const id = String(req.query.id || '');
  const sig = String(req.query.s || '');
  if (!id || !lib.verifyAction('confirm', id, sig)) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page('لينك غير صحيح', '<h1>اللينك ده مش صحيح</h1><p>ممكن يكون قديم أو ناقص. افتح لوحة الأوردرات وحدّث الحالة من هناك.</p><p><a href="/' + lib.ADMIN_PAGE + '">لوحة الأوردرات</a></p>'));
  }

  const order = await lib.getOrder(id);
  if (!order) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page('الأوردر مش موجود', '<h1>الأوردر مش موجود</h1><p>يمكن الأوردر اتشال من التخزين (الموقع في وضع تجريبي من غير KV).</p><p><a href="/' + lib.ADMIN_PAGE + '">لوحة الأوردرات</a></p>'));
  }

  if (req.method === 'GET') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const lines = (order.lines || []).map((l) => `${l.qty} × ${l.label}`).join(' · ');
    return res.end(page('تأكيد أوردر ' + order.id,
      `<h1>أوردر ${order.id}</h1>
       <p>${order.customer.name} — 0${order.customer.phone}</p>
       <p>${lines}</p>
       <p class="gold">الإجمالي: ${order.total} جنيه (كاش)</p>
       <form method="POST"><button type="submit">✅ أكد الأوردر — جاري التحضير</button></form>
       <p style="font-size:13px"><a href="/' + lib.ADMIN_PAGE + '">لوحة الأوردرات</a></p>`));
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    return res.end('method not allowed');
  }

  if (order.status === 'new') {
    order.status = 'confirmed';
    order.history.push({ status: 'confirmed', at: new Date().toISOString() });
    await lib.updateOrder(order);
  }

  res.statusCode = 302;
  res.setHeader('Location', '/' + lib.ADMIN_PAGE + '?done=' + encodeURIComponent(order.id));
  res.end();
};
