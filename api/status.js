// POST /api/status {id, status, etaMinutes} + Bearer token → صاحب المطعم يغيّر حالة الأوردر
const lib = require('./_lib');

const FLOW = ['new', 'confirmed', 'out', 'delivered', 'cancelled'];

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });
  if (!lib.requireOwner(req, res)) return;

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

  const order = await lib.getOrder(String(body.id || ''));
  if (!order) return lib.json(res, 404, { error: 'الأوردر مش موجود' });

  const status = String(body.status || '');
  if (!FLOW.includes(status)) return lib.json(res, 400, { error: 'حالة غير معروفة' });

  order.status = status;
  if (status === 'out') {
    const eta = parseInt(body.etaMinutes, 10);
    order.etaMinutes = Number.isFinite(eta) && eta > 0 ? Math.min(eta, 180) : 30;
  }
  order.history.push({ status, at: new Date().toISOString() });
  await lib.updateOrder(order);

  return lib.json(res, 200, { ok: true, id: order.id, status: order.status, etaMinutes: order.etaMinutes });
};
