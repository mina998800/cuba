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
    ['shopMode', 'hoursEnabled', 'autoAdvance', 'outAfterMin', 'deliveredAfterMin', 'openAt', 'closeAt', 'closedMessage', 'feeModel', 'feeValue', 'minOrder', 'areas', 'menu', 'customItems'].forEach((k) => {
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
    if (patch.shopMode !== undefined && !['auto', 'open', 'closed'].includes(patch.shopMode)) delete patch.shopMode;
    if (patch.autoAdvance !== undefined) patch.autoAdvance = patch.autoAdvance !== false;
    ['outAfterMin', 'deliveredAfterMin'].forEach((k) => { if (patch[k] !== undefined) { const n = Math.round(Number(patch[k])); if (n >= 1 && n <= 600) patch[k] = n; else delete patch[k]; } });
    if (patch.hoursEnabled !== undefined) patch.hoursEnabled = patch.hoursEnabled !== false;
    ['openAt', 'closeAt'].forEach((k) => { if (patch[k] !== undefined && !/^\d{1,2}:\d{2}$/.test(String(patch[k]))) delete patch[k]; });
    if (patch.customItems !== undefined) {
      const CATS = ['beef', 'chicken', 'noodles', 'extras', 'sauces'];
      const list = Array.isArray(patch.customItems) ? patch.customItems : [];
      patch.customItems = list.slice(0, 100).map((c) => {
        const out = {
          id: String(c.id || '').slice(0, 20),
          cat: CATS.includes(c.cat) ? c.cat : 'beef',
          name: String(c.name || '').trim().slice(0, 60),
          desc: String(c.desc || '').trim().slice(0, 200),
        };
        if (c.sizes && (Number(c.sizes.M) > 0 || Number(c.sizes.L) > 0)) out.sizes = { M: Math.max(0, Number(c.sizes.M) || 0), L: Math.max(0, Number(c.sizes.L) || 0) };
        else out.price = Math.max(0, Number(c.price) || 0);
        return out;
      }).filter((c) => /^x-[a-z0-9]{4,14}$/.test(c.id) && c.name);
    }
    if (patch.menu !== undefined && patch.menu && typeof patch.menu === 'object') {
      const clean = {};
      Object.keys(patch.menu).slice(0, 300).forEach((id) => {
        const m = patch.menu[id] || {};
        const o = {};
        if (m.available !== undefined) o.available = m.available !== false;
        if (Number(m.price) > 0) o.price = Number(m.price);
        if (m.sizes && typeof m.sizes === 'object') o.sizes = { M: Number(m.sizes.M) > 0 ? Number(m.sizes.M) : null, L: Number(m.sizes.L) > 0 ? Number(m.sizes.L) : null };
        if (m.removed) o.removed = true;
        if (m.name) o.name = String(m.name).slice(0, 60);
        if (m.desc != null) o.desc = String(m.desc).slice(0, 200);
        if (m.image && /^(\/assets\/|https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\/v1\/object\/public\/menu-images\/)/.test(String(m.image))) o.image = String(m.image).slice(0, 300);
        clean[String(id).slice(0, 40)] = o;
      });
      patch.menu = clean;
    }
    const next = await lib.saveSettings(patch);
    return lib.json(res, 200, { ok: true, settings: next, updatedBy: session.email });
  }

  return lib.json(res, 405, { error: 'method not allowed' });
};
