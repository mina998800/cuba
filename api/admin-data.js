// GET    /api/admin-data?what=customers → كل العملاء (صاحب المطعم)
// DELETE /api/admin-data  {type:'order'|'customer', id|phone} → مسح نهائي (owner بس)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  const session = lib.requireOwner(req, res);
  if (!session) return;
  if (!lib.hasSupabase) return lib.json(res, 501, { error: 'المسح محتاج قاعدة Supabase متربطة' });

  if (req.method === 'GET') {
    const rows = await lib.sb('cuba_customers?select=*&order=last_order_at.desc.nullslast&limit=500');
    return lib.json(res, 200, { customers: rows || [] });
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch (e) {
      return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
    }
    if (session.role !== 'owner') return lib.json(res, 403, { error: 'رفع الصور للأونر بس' });
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
    const id = String(body.id || '');
    if (!m || !/^[a-z0-9-]{2,40}$/.test(id)) return lib.json(res, 400, { error: 'الصورة مش مقبولة (JPG أو PNG أو WebP)' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 1500000) return lib.json(res, 413, { error: 'الصورة كبيرة، أقصى حجم 1.5 ميجا' });
    const ext = m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg';
    const path = id + '-' + Date.now().toString(36) + '.' + ext;
    const up = await fetch(lib.SB_URL + '/storage/v1/object/menu-images/' + path, {
      method: 'POST',
      headers: { apikey: lib.SB_KEY, Authorization: 'Bearer ' + lib.SB_KEY, 'Content-Type': m[1], 'x-upsert': 'true' },
      body: buf,
    });
    if (!up.ok) return lib.json(res, 502, { error: 'مقدرتش أرفع الصورة' });
    return lib.json(res, 200, { ok: true, url: lib.SB_URL + '/storage/v1/object/public/menu-images/' + path });
  }

  if (req.method === 'DELETE') {
    if (session.role !== 'owner') return lib.json(res, 403, { error: 'المسح للأونر بس' });
    let body;
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch (e) {
      return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
    }
    if (body.type === 'order' && body.id) {
      const id = String(body.id).slice(0, 40);
      await lib.sb('cuba_orders?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return lib.json(res, 200, { ok: true, deleted: 'order', id });
    }
    if (body.type === 'customer' && body.phone) {
      const phone = String(body.phone).slice(0, 30);
      await lib.sb('cuba_customers?phone=eq.' + encodeURIComponent(phone), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return lib.json(res, 200, { ok: true, deleted: 'customer', phone });
    }
    return lib.json(res, 400, { error: 'نوع المسح غير معروف' });
  }

  return lib.json(res, 405, { error: 'method not allowed' });
};
