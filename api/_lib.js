// Cuba Burger — أدوات مشتركة للسيرفر (Vercel Serverless Functions)
const MENU = require('../menu.js');

const OWNER_EMAIL = process.env.OWNER_EMAIL || 'mina1999adel@gmail.com';
const OWNER_KEY = process.env.OWNER_KEY || 'cuba2026';

// ---------- تخزين الأوردرات ----------
// لو Vercel KV متظبط (KV_REST_API_URL + KV_REST_API_TOKEN) بنستخدمه.
// لو لأ، بنشتغل في وضع تجريبي بذاكرة السيرفر (الأوردرات ممكن تتمسح مع إعادة التشغيل).
const hasKV = !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
const mem = global.__CUBA_MEM__ || (global.__CUBA_MEM__ = { orders: new Map(), ids: [], rl: new Map() });

async function kv(path) {
  const r = await fetch(process.env.KV_REST_API_URL + '/' + path, {
    headers: { Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN },
  });
  if (!r.ok) throw new Error('KV ' + r.status);
  return r.json();
}

async function saveOrder(order) {
  if (hasKV) {
    await kv('set/order:' + order.id + '/' + encodeURIComponent(JSON.stringify(order)));
    await kv('lpush/orders/' + order.id);
  } else {
    if (!mem.orders.has(order.id)) mem.ids.unshift(order.id);
    mem.orders.set(order.id, order);
  }
}

// تحديث أوردر موجود من غير تكراره في القايمة
async function updateOrder(order) {
  if (hasKV) {
    await kv('set/order:' + order.id + '/' + encodeURIComponent(JSON.stringify(order)));
  } else {
    mem.orders.set(order.id, order);
  }
}

async function getOrder(id) {
  if (hasKV) {
    const r = await kv('get/order:' + id);
    return r.result ? JSON.parse(r.result) : null;
  }
  return mem.orders.get(id) || null;
}

async function listOrders() {
  let ids;
  if (hasKV) {
    const r = await kv('lrange/orders/0/99');
    ids = r.result || [];
  } else {
    ids = mem.ids.slice(0, 100);
  }
  const out = [];
  for (const id of ids) {
    const o = await getOrder(id);
    if (o) out.push(o);
  }
  return out;
}

async function listOrdersByPhone(phone) {
  const all = await listOrders();
  return all.filter((o) => o.customer && o.customer.phone === phone);
}

// ---------- رقم الموبايل المصري ----------
// بيوحّد الصيغ: 01012345678 / +201012345678 / 00201012345678 / 1012345678 كلها تبقى 1012345678
function normalizePhone(raw) {
  if (!raw) return '';
  let p = String(raw).replace(/[^\d+]/g, '');
  p = p.replace(/^\+/, '');
  if (p.startsWith('0020')) p = p.slice(4);
  else if (p.startsWith('20') && p.length >= 12) p = p.slice(2);
  if (p.startsWith('0')) p = p.slice(1);
  return p;
}
function isValidEgyptianPhone(p) {
  return /^1[0125][0-9]{8}$/.test(p);
}

// ---------- تحديد معدل الاستعلام (rate limit) ----------
// 20 استعلام لكل IP كل 10 دقايق
const RL_WINDOW_MS = 10 * 60 * 1000;
const RL_MAX = 20;
async function rateLimitOk(ip) {
  const key = 'rl:' + (ip || 'unknown');
  const now = Date.now();
  if (hasKV) {
    const r = await kv('incr/' + encodeURIComponent(key));
    if (r.result === 1) await kv('pexpire/' + encodeURIComponent(key) + '/' + RL_WINDOW_MS);
    return r.result <= RL_MAX;
  }
  const e = mem.rl.get(key) || { count: 0, reset: now + RL_WINDOW_MS };
  if (now > e.reset) { e.count = 0; e.reset = now + RL_WINDOW_MS; }
  e.count += 1;
  mem.rl.set(key, e);
  return e.count <= RL_MAX;
}

// ---------- حساب سعر الأوردر من المنيو (السيرفر هو المرجع، مش المتصفح) ----------
const itemById = {};
MENU.items.forEach((i) => { itemById[i.id] = i; });
const addonById = {};
['beef', 'chicken', 'sauces'].forEach((g) => (MENU.addons[g] || []).forEach((a) => { addonById[a.id] = a; }));

function priceLine(line) {
  const item = itemById[line.id];
  if (!item || item.soon) return null;
  let unit;
  const parts = [item.name];
  if (item.sizes) {
    const size = line.size === 'L' ? 'L' : 'M';
    unit = item.sizes[size];
    parts.push(size === 'L' ? 'كبير' : 'وسط');
  } else {
    unit = item.price;
  }
  const addons = [];
  if (Array.isArray(line.addons)) {
    for (const aid of line.addons) {
      const a = addonById[aid];
      if (!a) continue;
      // إضافات البرجر اللحمة للحمة بس والفراخ للفراخ بس
      if (aid === 'double-beef' && item.cat !== 'beef') continue;
      if (aid === 'double-chicken' && item.cat !== 'chicken') continue;
      if ((aid === 'combo') && item.cat !== 'beef' && item.cat !== 'chicken') continue;
      unit += a.price;
      addons.push({ id: a.id, name: a.name, price: a.price });
      parts.push(a.name);
    }
  }
  const qty = Math.min(Math.max(parseInt(line.qty, 10) || 1, 1), 20);
  return { id: item.id, name: item.name, size: line.size || null, addons, qty, unit, total: unit * qty, label: parts.join(' + ') };
}

function buildOrder(body) {
  const lines = [];
  for (const l of (body.items || [])) {
    const priced = priceLine(l);
    if (priced) lines.push(priced);
  }
  if (!lines.length) return { error: 'الأوردر فاضي أو فيه صنف غلط' };
  const total = lines.reduce((s, l) => s + l.total, 0);
  const phone = normalizePhone(body.customer && body.customer.phone);
  if (!isValidEgyptianPhone(phone)) return { error: 'رقم الموبايل مش صحيح. اكتب رقم مصري 11 رقم يبدأ بـ 01' };
  const name = String((body.customer && body.customer.name) || '').trim().slice(0, 60);
  if (!name) return { error: 'اكتب اسمك' };
  const address = String((body.customer && body.customer.address) || '').trim().slice(0, 300);
  if (!address) return { error: 'اكتب العنوان بالتفصيل' };
  return {
    order: {
      id: 'CB-' + String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(Math.random() * 10)),
      lines, total,
      customer: {
        name, phone, address,
        notes: String((body.customer && body.customer.notes) || '').trim().slice(0, 300),
      },
      status: 'new',
      etaMinutes: null,
      history: [{ status: 'new', at: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    },
  };
}

// ---------- إيميل صاحب المطعم (EmailJS — يبعت من جيميل صاحب المطعم نفسه) ----------
// الإعداد (خطوة واحدة من صاحب المطعم، شرحها في README):
//   يعمل حساب مجاني على emailjs.com بجيميله، يضيف خدمة Gmail، يعمل قالب فيه
//   {{subject}} و {{message}}، ويحط القيم التلاتة هنا أو في Environment Variables على Vercel.
// القيم دي عامة بطبيعتها (Public Key) ومش سرية — EmailJS مصمم كده.
const EMAILJS_SERVICE_ID = process.env.EMAILJS_SERVICE_ID || 'YOUR_SERVICE_ID';
const EMAILJS_TEMPLATE_ID = process.env.EMAILJS_TEMPLATE_ID || 'YOUR_TEMPLATE_ID';
const EMAILJS_PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY || 'YOUR_PUBLIC_KEY';

async function sendOwnerEmail(order, baseUrl) {
  if (process.env.CUBA_NO_EMAIL === '1') return { ok: false, skipped: 'disabled' };
  if (EMAILJS_SERVICE_ID === 'YOUR_SERVICE_ID' || EMAILJS_TEMPLATE_ID === 'YOUR_TEMPLATE_ID' || EMAILJS_PUBLIC_KEY === 'YOUR_PUBLIC_KEY') {
    return { ok: false, skipped: 'not-configured' };
  }
  const confirmUrl = baseUrl + '/api/confirm?id=' + encodeURIComponent(order.id) + '&key=' + encodeURIComponent(OWNER_KEY);
  const panelUrl = baseUrl + '/owner.html?key=' + encodeURIComponent(OWNER_KEY);
  const rows = order.lines.map((l) => `${l.qty} × ${l.label} = ${l.total} جنيه`).join('\n');
  const message =
    `أوردر جديد ${order.id}\n\n` +
    `الاسم: ${order.customer.name}\nالموبايل: 0${order.customer.phone}\nالعنوان: ${order.customer.address}\n` +
    (order.customer.notes ? `ملاحظات: ${order.customer.notes}\n` : '') +
    `\nالأصناف:\n${rows}\n\nالإجمالي: ${order.total} جنيه (كاش عند الاستلام)\n\n` +
    `تأكيد الأوردر من هنا: ${confirmUrl}\n\nلوحة الأوردرات: ${panelUrl}\n`;
  const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: EMAILJS_SERVICE_ID,
      template_id: EMAILJS_TEMPLATE_ID,
      user_id: EMAILJS_PUBLIC_KEY,
      template_params: {
        subject: `أوردر جديد ${order.id} — كوبا برجر (${order.total} جنيه)`,
        message,
      },
    }),
  });
  if (r.ok) return { ok: true };
  const t = await r.text().catch(() => '');
  return { ok: false, status: r.status, response: t.slice(0, 200) };
}

function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
}

module.exports = {
  MENU, OWNER_EMAIL, OWNER_KEY, hasKV,
  saveOrder, getOrder, listOrders, listOrdersByPhone,
  normalizePhone, isValidEgyptianPhone, rateLimitOk,
  buildOrder, sendOwnerEmail, json, clientIp, updateOrder,
};
