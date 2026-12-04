// GET  /api/settings → إعدادات المحل للعميل (مناطق، رسوم، حالة الفتح، الأصناف المتاحة)
// PUT  /api/settings → صاحب المطعم يعدّل الإعدادات (Bearer token)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    const s = await lib.getSettings();
    return lib.json(res, 200, Object.assign({ demo: !lib.hasStore }, lib.publicSettings(s)));
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const session = lib.requireOwner(req, res);
    if (!session) return;
    let body;
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch (e) {
      return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
    }
    const patch = {};
    ['shopOpen', 'closedMessage', 'feeModel', 'feeValue', 'minOrder', 'areas', 'menu'].forEach((k) => {
      if (body[k] !== undefined) patch[k] = body[k];
    });
    if (patch.areas && Array.isArray(patch.areas)) {
      patch.areas = patch.areas.map((a, i) => ({
        id: String(a.id || 'area-' + (i + 1)).slice(0, 40),
        name: String(a.name || '').slice(0, 60),
        fee: Math.max(0, Number(a.fee) || 0),
        active: a.active !== false,
      })).filter((a) => a.name);
    }
    const next = await lib.saveSettings(patch);
    return lib.json(res, 200, { ok: true, settings: next, updatedBy: session.email });
  }

  return lib.json(res, 405, { error: 'method not allowed' });
};
