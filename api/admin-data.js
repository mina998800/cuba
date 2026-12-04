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
