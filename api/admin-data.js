// GET    /api/admin-data?what=customers → كل العملاء (صاحب المطعم)
// DELETE /api/admin-data  {type:'order'|'customer', id|phone} → مسح نهائي (owner بس)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  const session = lib.requireOwner(req, res);
  if (!session) return;
  if (!lib.hasSupabase) return lib.json(res, 501, { error: 'المسح محتاج قاعدة Supabase متربطة' });

  if (req.method === 'GET') {
    // ملف كل عميل: متجمّع من الأوردرات نفسها بالرقم (متطبّع)، فكل أوردر جديد بنفس الرقم يتضاف لنفس العميل
    const profiles = await lib.sb('cuba_customers?select=*&limit=1000');
    const orders = await lib.listOrders(500);
    const by = {};
    (profiles || []).forEach((c) => { by[c.phone] = { phone: c.phone, name: c.name || '', address: c.address || '', orders: [] }; });
    orders.forEach((o) => {
      const ph = o.customer && o.customer.phone;
      if (!ph) return;
      const c = by[ph] || (by[ph] = { phone: ph, name: '', address: '', orders: [] });
      c.orders.push({
        id: o.id, createdAt: o.createdAt, status: o.status, total: o.total, subtotal: o.subtotal, deliveryFee: o.deliveryFee || 0,
        lines: (o.lines || []).map((l) => ({ qty: l.qty, label: l.label || l.name, total: l.total })),
        area: o.area ? o.area.name : '', address: (o.customer && o.customer.address) || '', name: (o.customer && o.customer.name) || '',
        notes: (o.customer && o.customer.notes) || '',
        history: (o.history || []).map((h) => ({ status: h.status, at: h.at, by: h.by === 'auto' ? 'auto' : (h.by ? 'staff' : '') })),
      });
    });
    const out = Object.values(by).map((c) => {
      c.orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const live = c.orders.filter((o) => o.status !== 'cancelled');
      const spent = live.reduce((x, o) => x + (Number(o.total) || 0), 0);
      const cnt = {};
      live.forEach((o) => o.lines.forEach((l) => { cnt[l.label] = (cnt[l.label] || 0) + (Number(l.qty) || 0); }));
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, qty]) => ({ label, qty }));
      const latest = c.orders[0];
      const addrs = Array.from(new Set(c.orders.map((o) => o.address).filter(Boolean)));
      return {
        phone: c.phone, name: (latest && latest.name) || c.name || '', address: (latest && latest.address) || c.address || '', addresses: addrs,
        ordersCount: live.length, cancelledCount: c.orders.length - live.length, totalSpent: spent, avgOrder: live.length ? Math.round(spent / live.length) : 0,
        firstOrderAt: c.orders.length ? c.orders[c.orders.length - 1].createdAt : null, lastOrderAt: latest ? latest.createdAt : null,
        top, orders: c.orders,
      };
    }).sort((a, b) => String(b.lastOrderAt || '').localeCompare(String(a.lastOrderAt || '')));
    return lib.json(res, 200, { customers: out });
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
      // مسح العميل بيمسح ملفه وكل أوردراته (نهائي)
      const all = await lib.listOrders(500);
      const mine = all.filter((o) => o.customer && o.customer.phone === phone);
      for (const o of mine) await lib.sb('cuba_orders?id=eq.' + encodeURIComponent(o.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await lib.sb('cuba_customers?phone=eq.' + encodeURIComponent(phone), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return lib.json(res, 200, { ok: true, deleted: 'customer', phone, ordersDeleted: mine.length });
    }
    return lib.json(res, 400, { error: 'نوع المسح غير معروف' });
  }

  return lib.json(res, 405, { error: 'method not allowed' });
};
