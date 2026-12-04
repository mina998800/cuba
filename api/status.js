// POST /api/status {id,status,etaMinutes,reason} + Bearer token → صاحب المطعم يغيّر حالة الأوردر
const lib = require('./_lib');

const FLOW = ['new', 'confirmed', 'out', 'delivered', 'cancelled'];

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });
  const session = lib.requireOwner(req, res);
  if (!session) return;

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
  }

  const order = await lib.getOrder(String(body.id || ''));
  if (!order) return lib.json(res, 404, { error: 'الأوردر مش موجود' });

  const status = String(body.status || '');
  if (!FLOW.includes(status)) return lib.json(res, 400, { error: 'حالة غير معروفة' });

  order.status = status;
  if (status === 'out') {
    const eta = parseInt(body.etaMinutes, 10);
    order.etaMinutes = Number.isFinite(eta) && eta > 0 ? Math.min(eta, 180) : 30;
  }
  if (status === 'cancelled') {
    order.reason = String(body.reason || '').slice(0, 200);
  }
  order.history.push({ status, at: new Date().toISOString(), by: session.email, reason: status === 'cancelled' ? order.reason : undefined });
  await lib.updateOrder(order);
  try { await lib.syncTelegram(order); } catch (e) { /* ثانوي */ }

  return lib.json(res, 200, { ok: true, id: order.id, status: order.status, etaMinutes: order.etaMinutes });
};
