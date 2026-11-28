// Cuba Burger — أدوات مشتركة للسيرفر (Vercel Serverless Functions)
const crypto = require('crypto');
const MENU = require('../menu.js');

const OWNER_EMAIL = process.env.OWNER_EMAIL || 'mina1999adel@gmail.com';

// مفتاح صاحب المطعم: بيجي من Environment Variables بس (مش في الكود ومش في اللينكات)
const OWNER_KEY = String(process.env.OWNER_KEY || '').trim();
// سر توقيع الجلسات ولينكات التأكيد — لو مش متظبط بنستخدم OWNER_KEY نفسه
const SESSION_SECRET = String(process.env.SESSION_SECRET || OWNER_KEY).trim();
const ownerConfigured = OWNER_KEY.length >= 6;

// ---------- تخزين الأوردرات ----------
// لو Vercel KV متظبط (KV_REST_API_URL + KV_REST_API_TOKEN) بنستخدمه.
// لو لأ، بنشتغل في وضع تجريبي بذاكرة السيرفر (الأوردرات ممكن تتمسح مع إعادة التشغيل).
const hasKV = !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
const mem = global.__CUBA_MEM__ || (global.__CUBA_MEM__ = { orders: new Map(), ids: [], rl: new Map(), track: new Map(), codes: new Map() });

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
    if (order.trackToken) await kv('set/track:' + order.trackToken + '/' + order.id);
    if (order.trackCode) await kv('set/trackcode:' + order.trackCode + '/' + order.id);
  } else {
    if (!mem.orders.has(order.id)) mem.ids.unshift(order.id);
    mem.orders.set(order.id, order);
    if (order.trackToken) mem.track.set(order.trackToken, order.id);
    if (order.trackCode) mem.codes.set(order.trackCode, order.id);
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

async function getOrderByTrackToken(token) {
  if (!token) return null;
  let id;
  if (hasKV) {
    const r = await kv('get/track:' + encodeURIComponent(token));
    id = r.result;
  } else {
    id = mem.track.get(token);
  }
  return id ? getOrder(String(id)) : null;
}

async function getOrderByTrackCode(code) {
  if (!code) return null;
  let id;
  if (hasKV) {
    const r = await kv('get/trackcode:' + encodeURIComponent(code));
    id = r.result;
  } else {
    id = mem.codes.get(code);
  }
  return id ? getOrder(String(id)) : null;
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

// إخفاء البيانات الحساسة في صفحة متابعة العميل
function maskPhone(p) {
  if (!p) return '';
  const s = '0' + p;
  return s.slice(0, 3) + '•••••' + s.slice(-2);
}
// بنسيب أول جزء من العنوان (الشارع/المنطقة) ونخفي رقم العمارة والدور
function maskAddress(a) {
  const s = String(a || '').trim();
  if (!s) return '';
  const first = s.split(/[،,\n]/)[0].trim();
  const cut = first.length <= 24 ? first : first.slice(0, 24).trim();
  return cut + (cut.length < s.length ? '…' : '');
}

// ---------- تحديد معدل الاستعلام (rate limit) ----------
const RL_WINDOW_MS = 10 * 60 * 1000;
const RL_MAX = 20;
async function rateLimitOk(ip, name, max, windowMs) {
  const nm = name || 'default';
  const mx = max || RL_MAX;
  const win = windowMs || RL_WINDOW_MS;
  const key = 'rl:' + nm + ':' + (ip || 'unknown');
  const now = Date.now();
  if (hasKV) {
    const r = await kv('incr/' + encodeURIComponent(key));
    if (r.result === 1) await kv('pexpire/' + encodeURIComponent(key) + '/' + win);
    return r.result <= mx;
  }
  const e = mem.rl.get(key) || { count: 0, reset: now + win };
  if (now > e.reset) { e.count = 0; e.reset = now + win; }
  e.count += 1;
  mem.rl.set(key, e);
  return e.count <= mx;
}

// ---------- جلسة صاحب المطعم + توقيع لينك التأكيد ----------
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function hmac(data) {
  return b64url(crypto.createHmac('sha256', SESSION_SECRET).update(String(data)).digest());
}
function safeEqual(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}
function checkOwnerKey(key) {
  return ownerConfigured && !!key && safeEqual(String(key), OWNER_KEY);
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
function makeSession() {
  const payload = b64url(JSON.stringify({ exp: Date.now() + SESSION_TTL_MS }));
  return payload + '.' + hmac('sess:' + payload);
}
function verifySession(token) {
  if (!token || !SESSION_SECRET) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  if (!safeEqual(parts[1], hmac('sess:' + parts[0]))) return false;
  try {
    const obj = JSON.parse(Buffer.from(parts[0], 'base64').toString('utf8'));
    return typeof obj.exp === 'number' && obj.exp > Date.now();
  } catch (e) {
    return false;
  }
}
// لينك التأكيد اللي في الإيميل: توقيع HMAC للأوردر، مش المفتاح
function signAction(kind, id) {
  return hmac(kind + ':' + String(id));
}
function verifyAction(kind, id, sig) {
  return !!sig && !!SESSION_SECRET && safeEqual(String(sig), signAction(kind, id));
}
function bearerToken(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const m = /^Bearer\s+(.+)$/i.exec(String(h));
  return m ? m[1].trim() : '';
}
// بترجع true لو الطلب من صاحب المطعم، وغير كده بترد 401/503 وبترجع false
function requireOwner(req, res) {
  if (!ownerConfigured) {
    json(res, 503, { error: 'مفتاح صاحب المطعم لسه متظبطش — ضيف OWNER_KEY في Environment Variables على Vercel', code: 'owner-not-configured' });
    return false;
  }
  if (verifySession(bearerToken(req))) return true;
  json(res, 401, { error: 'غير مصرح — ادخل مفتاح الإدارة من جديد', code: 'unauthorized' });
  return false;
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

// كود متابعة قصير بيتقال في التليفون بسهولة (من غير حروف/أرقام متلخبطة)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newTrackCode(n) {
  const len = n || 6;
  const b = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[b[i] % CODE_ALPHABET.length];
  return s;
}
function newTrackToken() {
  return crypto.randomBytes(16).toString('hex');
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
      trackCode: newTrackCode(),
      trackToken: newTrackToken(),
      history: [{ status: 'new', at: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    },
  };
}

// اللي بيشوفه العميل في صفحة المتابعة (من غير عنوان كامل ولا ملاحظات)
function publicOrder(o) {
  return {
    id: o.id,
    status: o.status,
    etaMinutes: o.etaMinutes,
    lines: o.lines,
    total: o.total,
    history: o.history,
    createdAt: o.createdAt,
    customer: {
      name: o.customer && o.customer.name,
      phone: maskPhone(o.customer && o.customer.phone),
      address: maskAddress(o.customer && o.customer.address),
    },
  };
}

// ---------- إيميل صاحب المطعم (EmailJS — يبعت من جيميل صاحب المطعم نفسه) ----------
// كل القيم من Environment Variables على Vercel (مش في الكود، والريبو عام):
//   EMAILJS_SERVICE_ID / EMAILJS_TEMPLATE_ID / EMAILJS_PUBLIC_KEY
//   EMAILJS_PRIVATE_KEY (اختياري — لو مفعّل "Use Private Key" في Account → Security)
const EMAILJS_SERVICE_ID = String(process.env.EMAILJS_SERVICE_ID || '').trim();
const EMAILJS_TEMPLATE_ID = String(process.env.EMAILJS_TEMPLATE_ID || '').trim();
const EMAILJS_PUBLIC_KEY = String(process.env.EMAILJS_PUBLIC_KEY || '').trim();
const EMAILJS_PRIVATE_KEY = String(process.env.EMAILJS_PRIVATE_KEY || '').trim();
const emailConfigured = !!(EMAILJS_SERVICE_ID && EMAILJS_TEMPLATE_ID && EMAILJS_PUBLIC_KEY);

async function emailjsSend(subject, message) {
  const body = {
    service_id: EMAILJS_SERVICE_ID,
    template_id: EMAILJS_TEMPLATE_ID,
    user_id: EMAILJS_PUBLIC_KEY,
    template_params: { subject, message },
  };
  if (EMAILJS_PRIVATE_KEY) body.accessToken = EMAILJS_PRIVATE_KEY;
  const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (r.ok) return { ok: true };
  const t = await r.text().catch(() => '');
  return { ok: false, status: r.status, response: String(t).slice(0, 300) };
}

async function sendOwnerEmail(order, baseUrl) {
  if (process.env.CUBA_NO_EMAIL === '1') return { ok: false, skipped: 'disabled' };
  if (!emailConfigured) return { ok: false, skipped: 'not-configured' };
  const confirmUrl = baseUrl + '/api/confirm?id=' + encodeURIComponent(order.id) + '&s=' + signAction('confirm', order.id);
  const panelUrl = baseUrl + '/owner.html';
  const trackUrl = baseUrl + '/?t=' + encodeURIComponent(order.trackToken || '');
  const rows = order.lines.map((l) => `${l.qty} × ${l.label} = ${l.total} جنيه`).join('\n');
  const message =
    `أوردر جديد ${order.id}\n\n` +
    `الاسم: ${order.customer.name}\nالموبايل: 0${order.customer.phone}\nالعنوان: ${order.customer.address}\n` +
    (order.customer.notes ? `ملاحظات: ${order.customer.notes}\n` : '') +
    `\nالأصناف:\n${rows}\n\nالإجمالي: ${order.total} جنيه (كاش عند الاستلام)\n\n` +
    `كود متابعة العميل: ${order.trackCode || ''}\n` +
    `تأكيد الأوردر من هنا: ${confirmUrl}\n\n` +
    `لوحة الأوردرات: ${panelUrl}\nلينك متابعة العميل: ${trackUrl}\n`;
  try {
    return await emailjsSend(`أوردر جديد ${order.id} — كوبا برجر (${order.total} جنيه)`, message);
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function sendTestEmail(baseUrl) {
  if (process.env.CUBA_NO_EMAIL === '1') return { ok: false, skipped: 'disabled' };
  if (!emailConfigured) return { ok: false, skipped: 'not-configured' };
  const message =
    `ده إيميل تجريبي من موقع كوبا برجر.\n\n` +
    `لو وصلَك الإيميل ده، يبقى إشعارات الأوردرات شغالة تمام.\n\n` +
    `الوقت: ${new Date().toLocaleString('ar-EG')}\n` +
    `لوحة الأوردرات: ${baseUrl}/owner.html\n`;
  try {
    return await emailjsSend('✅ إيميل تجريبي — كوبا برجر', message);
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

function baseUrlOf(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  return proto + '://' + host;
}

function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
}

module.exports = {
  MENU, OWNER_EMAIL, hasKV, ownerConfigured, emailConfigured,
  saveOrder, getOrder, listOrders, listOrdersByPhone,
  getOrderByTrackToken, getOrderByTrackCode,
  normalizePhone, isValidEgyptianPhone, rateLimitOk,
  buildOrder, publicOrder, sendOwnerEmail, sendTestEmail,
  checkOwnerKey, makeSession, verifySession, signAction, verifyAction,
  bearerToken, requireOwner, baseUrlOf,
  json, clientIp, updateOrder,
};
