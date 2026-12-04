// Cuba Burger — أدوات مشتركة للسيرفر (Vercel Serverless Functions)
const crypto = require('crypto');
const MENU = require('../menu.js');

const OWNER_EMAIL = process.env.OWNER_EMAIL || 'mina1999adel@gmail.com';

// ---------- حسابات الدخول ----------
// كل الحسابات من Environment Variables (مش في الكود).
// OWNER_ACCOUNTS ممكن تكون JSON: [{"email":"..","password":"..","name":"..","role":"owner"}]
// أو الأبسط: OWNER_EMAIL + OWNER_PASSWORD لحسابك، و SHOP_EMAIL + SHOP_PASSWORD لصاحب المطعم.
const OWNER_KEY = String(process.env.OWNER_KEY || '').trim();
const ADMIN_PAGE = 'admin-x7k2m9qd.html';
const SESSION_SECRET = String(process.env.SESSION_SECRET || process.env.OWNER_KEY || process.env.OWNER_PASSWORD || process.env.SHOP_PASSWORD || 'cuba-dev-only-secret').trim();

function loadAccounts() {
  const out = [];
  const raw = String(process.env.OWNER_ACCOUNTS || '').trim();
  if (raw) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach((a) => {
        if (a && a.email && a.password) out.push({ email: String(a.email).toLowerCase(), password: String(a.password), name: String(a.name || a.email), role: a.role === 'shop' ? 'shop' : 'owner' });
      });
    } catch (e) { /* ignore bad JSON */ }
  }
  if (process.env.OWNER_PASSWORD) out.push({ email: String(process.env.OWNER_EMAIL || 'mina1999adel@gmail.com').toLowerCase(), password: String(process.env.OWNER_PASSWORD), name: 'مينا', role: 'owner' });
  if (process.env.SHOP_PASSWORD) out.push({ email: String(process.env.SHOP_EMAIL || 'shop@cuba.local').toLowerCase(), password: String(process.env.SHOP_PASSWORD), name: 'صاحب المطعم', role: 'shop' });
  return out;
}
const ACCOUNTS = loadAccounts();
const accountsConfigured = ACCOUNTS.length > 0;
const ownerConfigured = accountsConfigured || OWNER_KEY.length >= 6;

// ---------- تخزين: Supabase (الأساسي) → KV (احتياطي) → ذاكرة (تجربة) ----------
const SB_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SB_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
const hasSupabase = !!(SB_URL && SB_KEY);
const hasKV = !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
const hasStore = hasSupabase || hasKV;
const mem = global.__CUBA_MEM__ || (global.__CUBA_MEM__ = { orders: new Map(), ids: [], rl: new Map(), track: new Map(), codes: new Map(), settings: null });

async function sb(path, opts) {
  const o = opts || {};
  const r = await fetch(SB_URL + '/rest/v1/' + path, {
    method: o.method || 'GET',
    headers: Object.assign({
      apikey: SB_KEY,
      Authorization: 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    }, o.headers || {}),
    body: o.body,
  });
  const txt = await r.text();
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + txt.slice(0, 180));
  return txt ? JSON.parse(txt) : null;
}

async function kv(path) {
  const r = await fetch(process.env.KV_REST_API_URL + '/' + path, {
    headers: { Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN },
  });
  if (!r.ok) throw new Error('KV ' + r.status);
  return r.json();
}

async function saveOrder(order) {
  if (hasSupabase) {
    await sb('cuba_orders?on_conflict=id', {
      method: 'POST',
      body: JSON.stringify([{ id: order.id, data: order, created_at: order.createdAt || new Date().toISOString() }]),
    });
    try { await upsertCustomer(order); } catch (e) { /* الأوردر اتحفظ، العميل ثانوي */ }
    return;
  }
  if (hasKV) {
    await kv('set/order:' + order.id + '/' + encodeURIComponent(JSON.stringify(order)));
    await kv('lpush/orders/' + order.id);
    if (order.trackToken) await kv('set/track:' + order.trackToken + '/' + order.id);
    if (order.trackCode) await kv('set/trackcode/' + order.trackCode + '/' + order.id);
  } else {
    if (!mem.orders.has(order.id)) mem.ids.unshift(order.id);
    mem.orders.set(order.id, order);
    if (order.trackToken) mem.track.set(order.trackToken, order.id);
    if (order.trackCode) mem.codes.set(order.trackCode, order.id);
  }
}

async function upsertCustomer(order) {
  const c = order.customer || {};
  if (!c.phone) return;
  const rows = await sb('cuba_customers?phone=eq.' + encodeURIComponent(c.phone) + '&select=orders_count,total_spent,first_order_at&limit=1');
  const prev = rows && rows[0];
  const now = order.createdAt || new Date().toISOString();
  await sb('cuba_customers?on_conflict=phone', {
    method: 'POST',
    body: JSON.stringify([{
      phone: c.phone, name: c.name || null, address: c.address || null,
      orders_count: (prev ? prev.orders_count : 0) + 1,
      total_spent: (prev ? Number(prev.total_spent) : 0) + (Number(order.total) || 0),
      first_order_at: prev ? prev.first_order_at : now, last_order_at: now, last_order_id: order.id,
    }]),
  });
}

async function syncMenuTable(settings) {
  const ov = settings.menu || {};
  const imap = effectiveItemMap(settings);
  const rows = Object.values(imap).map((i) => {
    const o = ov[i.id] || {};
    const sz = i.sizes || {};
    const osz = o.sizes || {};
    return {
      id: i.id, category: i.cat, name: i.name, description: i.desc || '',
      price: i.sizes ? null : (Number(o.price) > 0 ? Number(o.price) : (Number(i.price) || null)),
      price_m: i.sizes ? (Number(osz.M) > 0 ? Number(osz.M) : (sz.M || null)) : null,
      price_l: i.sizes ? (Number(osz.L) > 0 ? Number(osz.L) : (sz.L || null)) : null,
      available: o.available !== false,
      updated_at: new Date().toISOString(),
    };
  });
  if (rows.length) {
    await sb('cuba_menu?on_conflict=id', { method: 'POST', body: JSON.stringify(rows) });
  }
  const removed = Object.keys(ov).filter((id) => ov[id] && ov[id].removed);
  for (const id of removed) {
    await sb('cuba_menu?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  }
}

async function updateOrder(order) {
  if (hasSupabase) {
    await sb('cuba_orders?id=eq.' + encodeURIComponent(order.id), {
      method: 'PATCH',
      body: JSON.stringify({ data: order }),
    });
    return;
  }
  if (hasKV) {
    await kv('set/order:' + order.id + '/' + encodeURIComponent(JSON.stringify(order)));
  } else {
    mem.orders.set(order.id, order);
  }
}

async function getOrderRaw(id) {
  if (hasSupabase) {
    const rows = await sb('cuba_orders?id=eq.' + encodeURIComponent(id) + '&select=data&limit=1');
    return rows && rows[0] ? rows[0].data : null;
  }
  if (hasKV) {
    const r = await kv('get/order/' + id);
    return r.result ? JSON.parse(r.result) : null;
  }
  return mem.orders.get(id) || null;
}


// ===== تحريك الأوردر أوتوماتيك بعد التأكيد (lazy: بيتحسب عند أي قراءة + cron يومي) =====
// confirmed --X دقيقة--> out --Y دقيقة--> delivered. أي تغيير يدوي بيكسب: الوقت بيتحسب من آخر تغيير في التاريخ،
// وأي حالة تانية (ملغي/اتسلم/جديد) مفيش فيها تحريك.
function advanceOrder(o, s, nowMs) {
  if (!o || !s || !s.autoAdvance || !Array.isArray(o.history)) return false;
  let changed = false;
  for (let guard = 0; guard < 3; guard++) {
    if (o.status !== 'confirmed' && o.status !== 'out') break;
    const last = o.history[o.history.length - 1];
    if (!last || last.status !== o.status) break;
    const t0 = new Date(last.at).getTime();
    if (!Number.isFinite(t0)) break;
    const mins = o.status === 'confirmed' ? s.outAfterMin : s.deliveredAfterMin;
    const due = t0 + mins * 60000;
    if (nowMs < due) break;
    const next = o.status === 'confirmed' ? 'out' : 'delivered';
    o.status = next;
    if (next === 'out') o.etaMinutes = s.deliveredAfterMin;
    o.history.push({ status: next, at: new Date(due).toISOString(), by: 'auto' });
    changed = true;
  }
  return changed;
}

let settleCache = { at: 0, s: null };
async function settleSettings() {
  if (settleCache.s && Date.now() - settleCache.at < 5000) return settleCache.s;
  const s = await getSettings();
  settleCache = { at: Date.now(), s };
  return s;
}
function settleCacheReset() { settleCache = { at: 0, s: null }; }

async function settle(o) {
  if (!o || (o.status !== 'confirmed' && o.status !== 'out')) return o;
  try {
    const s = await settleSettings();
    if (advanceOrder(o, s, Date.now())) { await updateOrder(o); await syncTelegram(o); }
  } catch (e) { /* القراءة تكمّل حتى لو التحريك فشل */ }
  return o;
}
async function settleAll(list) {
  for (const o of list) await settle(o);
  return list;
}

async function getOrder(id) {
  return settle(await getOrderRaw(id));
}

async function findByField(field, value) {
  if (hasSupabase) {
    const rows = await sb('cuba_orders?data->>' + field + '=eq.' + encodeURIComponent(value) + '&select=data&limit=1');
    return rows && rows[0] ? settle(rows[0].data) : null;
  }
  return null;
}

async function getOrderByTrackToken(token) {
  if (!token) return null;
  if (hasSupabase) return findByField('trackToken', token);
  let id;
  if (hasKV) {
    const r = await kv('get/track/' + encodeURIComponent(token));
    id = r.result;
  } else {
    id = mem.track.get(token);
  }
  return id ? getOrder(String(id)) : null;
}

async function getOrderByTrackCode(code) {
  if (!code) return null;
  if (hasSupabase) return findByField('trackCode', code);
  let id;
  if (hasKV) {
    const r = await kv('get/trackcode/' + encodeURIComponent(code));
    id = r.result;
  } else {
    id = mem.codes.get(code);
  }
  return id ? getOrder(String(id)) : null;
}

async function listOrders(limit) {
  const max = Math.min(limit || 300, 500);
  if (hasSupabase) {
    const rows = await sb('cuba_orders?select=data&order=created_at.desc&limit=' + max);
    return settleAll((rows || []).map((r) => r.data).filter(Boolean));
  }
  let ids;
  if (hasKV) {
    const r = await kv('lrange/orders/0/' + (max - 1));
    ids = r.result || [];
  } else {
    ids = mem.ids.slice(0, max);
  }
  const out = [];
  for (const id of ids) {
    const o = await getOrder(id);
    if (o) out.push(o);
  }
  return out;
}

async function listOrdersByPhone(phone) {
  if (hasSupabase) {
    const rows = await sb('cuba_orders?data->customer->>phone=eq.' + encodeURIComponent(phone) + '&select=data&order=created_at.desc&limit=200');
    if (rows && rows.length) return settleAll(rows.map((r) => r.data).filter((o) => o && o.customer && o.customer.phone === phone));
  }
  const all = await listOrders(200);
  return all.filter((o) => o.customer && o.customer.phone === phone);
}

// ---------- إعدادات المحل ----------
const DEFAULT_AREAS = [
  { id: 'mansoura-center', name: 'المنصورة — وسط البلد', fee: 15, active: true },
  { id: 'mansoura-mashaya', name: 'المنصورة — المشاية', fee: 20, active: true },
  { id: 'talkha', name: 'طلخا', fee: 25, active: true },
  { id: 'mit-ghamr', name: 'ميت غمر', fee: 30, active: false },
];

const DEFAULT_SETTINGS = {
  shopOpen: true,
  shopMode: 'auto', // auto (حسب المواعيد) | open (مفتوح دلوقتي) | closed (مقفول دلوقتي)
  hoursEnabled: true,
  autoAdvance: true, // بعد التأكيد: يتحرك لوحده
  outAfterMin: 30, // دقايق من التأكيد لحد خرج للتوصيل
  deliveredAfterMin: 30, // دقايق من خرج للتوصيل لحد اتسلم
  openAt: '15:00',
  closeAt: '01:00',
  closedMessage: 'المطعم قافل دلوقتي — بنستقبل الطلبات من 3 العصر لـ 1 بالليل',
  customItems: [],
  feeModel: 'fixed', // fixed | percent | markup | none
  feeValue: 7,
  minOrder: 40,
  areas: DEFAULT_AREAS,
  menu: {}, // itemId -> { available:false, price: 0, sizes:{M,L} }
  updatedAt: null,
};

function cairoMinutes() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const h = Number((parts.find((p) => p.type === 'hour') || {}).value) || 0;
  const m = Number((parts.find((p) => p.type === 'minute') || {}).value) || 0;
  return h * 60 + m;
}
function toMinutes(hhmm, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return fallback;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}
function inHours(openAt, closeAt) {
  const o = toMinutes(openAt, 15 * 60);
  const c = toMinutes(closeAt, 60);
  const n = cairoMinutes();
  if (o === c) return true;
  return o < c ? (n >= o && n < c) : (n >= o || n < c);
}
function computeShopOpen(s) {
  if (s.shopMode === 'open') return true;
  if (s.shopMode === 'closed') return false;
  if (!s.hoursEnabled) return true;
  return inHours(s.openAt, s.closeAt);
}

function mergeSettings(raw) {
  const s = Object.assign({}, DEFAULT_SETTINGS, raw || {});
  if (raw && raw.shopMode === undefined && raw.shopOpen === false) s.shopMode = 'closed';
  if (!['auto', 'open', 'closed'].includes(s.shopMode)) s.shopMode = 'auto';
  s.hoursEnabled = s.hoursEnabled !== false;
  s.autoAdvance = s.autoAdvance !== false;
  s.outAfterMin = Math.min(600, Math.max(1, Math.round(Number(s.outAfterMin)) || 30));
  s.deliveredAfterMin = Math.min(600, Math.max(1, Math.round(Number(s.deliveredAfterMin)) || 30));
  if (s.closedMessage === 'المطعم قافل دلوقتي — بنستقبل الطلبات من 12 الظهر لـ 2 بالليل') s.closedMessage = DEFAULT_SETTINGS.closedMessage;
  if (!Array.isArray(s.customItems)) s.customItems = [];
  if (!Array.isArray(s.areas)) s.areas = DEFAULT_AREAS.slice();
  if (!s.menu || typeof s.menu !== 'object') s.menu = {};
  s.feeModel = ['fixed', 'percent', 'markup', 'none'].includes(s.feeModel) ? s.feeModel : 'fixed';
  s.feeValue = Math.max(0, Number(s.feeValue) || 0);
  s.minOrder = Math.max(0, Number(s.minOrder) || 0);
  s.shopOpen = computeShopOpen(s);
  return s;
}

async function getSettings() {
  if (hasSupabase) {
    const rows = await sb('cuba_settings?key=eq.shop&select=data&limit=1');
    return mergeSettings(rows && rows[0] ? rows[0].data : null);
  }
  if (hasKV) {
    const r = await kv('get/settings');
    return mergeSettings(r.result ? JSON.parse(r.result) : null);
  }
  if (!mem.settings) mem.settings = mergeSettings(null);
  return mem.settings;
}

async function saveSettings(patch) {
  const cur = await getSettings();
  settleCacheReset();
  const next = mergeSettings(Object.assign({}, cur, patch || {}, { updatedAt: new Date().toISOString() }));
  if (hasSupabase) {
    await sb('cuba_settings?on_conflict=key', {
      method: 'POST',
      body: JSON.stringify([{ key: 'shop', data: next, updated_at: new Date().toISOString() }]),
    });
    try { await syncMenuTable(next); } catch (e) { /* ثانوي */ }
    return next;
  }
  if (hasKV) {
    await kv('set/settings/' + encodeURIComponent(JSON.stringify(next)));
  } else {
    mem.settings = next;
  }
  return next;
}

// اللي بيشوفه العميل: المناطق الشغالة، الأسعار المتاحة، وحالة المحل
function publicSettings(s) {
  const menu = {};
  Object.keys(s.menu || {}).forEach((id) => {
    const m = s.menu[id] || {};
    menu[id] = { available: m.available !== false, price: m.price || null, sizes: m.sizes || null, removed: !!m.removed, name: m.name || null, desc: m.desc != null ? m.desc : null, image: m.image || null };
  });
  return {
    shopOpen: s.shopOpen,
    shopMode: s.shopMode,
    hoursEnabled: s.hoursEnabled,
    autoAdvance: s.autoAdvance,
    outAfterMin: s.outAfterMin,
    deliveredAfterMin: s.deliveredAfterMin,
    openAt: s.openAt,
    closeAt: s.closeAt,
    customItems: s.customItems,
    updatedAt: s.updatedAt,
    closedMessage: s.closedMessage,
    feeModel: s.feeModel,
    feeValue: s.feeValue,
    minOrder: s.minOrder,
    areas: (s.areas || []).filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, fee: a.fee })),
    menu,
  };
}

// ---------- رقم الموبايل المصري ----------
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

function maskPhone(p) {
  if (!p) return '';
  const s = '0' + p;
  return s.slice(0, 3) + '•••••' + s.slice(-2);
}
function maskAddress(a) {
  const s = String(a || '').trim();
  if (!s) return '';
  const first = s.split(/[،,\n]/)[0].trim();
  const cut = first.length <= 24 ? first : first.slice(0, 24).trim();
  return cut + (cut.length < s.length ? '…' : '');
}

// ---------- rate limit ----------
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

// ---------- الجلسات ----------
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
function hashPassword(p) {
  return crypto.createHash('sha256').update('cuba:' + String(p)).digest('hex');
}
function checkOwnerKey(key) {
  return OWNER_KEY.length >= 6 && !!key && safeEqual(String(key), OWNER_KEY);
}
// باسوردات اتغيرت من صفحة الإدارة بتتخزن مشفرة (scrypt) في Supabase وبتغلب على متغيرات Vercel
async function getAuthOverrides() {
  if (!hasSupabase) return {};
  try {
    const rows = await sb('cuba_settings?key=eq.auth&select=data&limit=1');
    return (rows && rows[0] && rows[0].data && rows[0].data.accounts) || {};
  } catch (e) { return {}; }
}
function scryptHash(password, saltHex) {
  return crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), 32).toString('hex');
}
async function setPasswordOverride(email, password) {
  const accounts = await getAuthOverrides();
  const salt = crypto.randomBytes(16).toString('hex');
  accounts[email] = { salt, hash: scryptHash(password, salt), changedAt: new Date().toISOString() };
  await sb('cuba_settings?on_conflict=key', {
    method: 'POST',
    body: JSON.stringify([{ key: 'auth', data: { accounts }, updated_at: new Date().toISOString() }]),
  });
}
// بترجع الحساب لو البيانات صح، أو null
async function checkLogin(email, password) {
  const e = String(email || '').trim().toLowerCase();
  const p = String(password || '');
  if (!e || !p) return null;
  const acc = ACCOUNTS.find((a) => a.email === e);
  if (!acc) return null;
  const ov = (await getAuthOverrides())[e];
  if (ov && ov.salt && ov.hash) {
    return safeEqual(scryptHash(p, ov.salt), ov.hash) ? { email: acc.email, name: acc.name, role: acc.role } : null;
  }
  return safeEqual(hashPassword(p), hashPassword(acc.password)) ? { email: acc.email, name: acc.name, role: acc.role } : null;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
function makeSession(account) {
  const payload = b64url(JSON.stringify({
    exp: Date.now() + SESSION_TTL_MS,
    email: (account && account.email) || 'key',
    name: (account && account.name) || 'صاحب المطعم',
    role: (account && account.role) || 'owner',
  }));
  return payload + '.' + hmac('sess:' + payload);
}
function readSession(token) {
  if (!token || !SESSION_SECRET) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (!safeEqual(parts[1], hmac('sess:' + parts[0]))) return null;
  try {
    const obj = JSON.parse(Buffer.from(parts[0], 'base64').toString('utf8'));
    if (typeof obj.exp !== 'number' || obj.exp <= Date.now()) return null;
    return obj;
  } catch (e) {
    return null;
  }
}
function verifySession(token) { return !!readSession(token); }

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
function requireOwner(req, res) {
  if (!ownerConfigured) {
    json(res, 503, { error: 'الدخول لسه متظبطش — ضيف OWNER_PASSWORD (أو OWNER_KEY) في Environment Variables على Vercel', code: 'owner-not-configured' });
    return null;
  }
  const s = readSession(bearerToken(req));
  if (s) return s;
  json(res, 401, { error: 'غير مصرح — ادخل من جديد', code: 'unauthorized' });
  return null;
}

// ---------- المنيو والأسعار ----------
const itemById = {};
MENU.items.forEach((i) => { itemById[i.id] = i; });
const addonById = {};
['beef', 'chicken', 'sauces'].forEach((g) => (MENU.addons[g] || []).forEach((a) => { addonById[a.id] = a; }));

function effectiveItemMap(settings) {
  const ov = (settings && settings.menu) || {};
  const map = {};
  MENU.items.forEach((i) => { const o = ov[i.id] || {}; if (!o.removed) map[i.id] = Object.assign({}, i, { name: o.name || i.name }); });
  ((settings && settings.customItems) || []).forEach((c) => { const o = ov[c.id] || {}; if (!o.removed) map[c.id] = Object.assign({}, c, { name: o.name || c.name }); });
  return map;
}

function menuEntry(settings, id) {
  const m = (settings && settings.menu && settings.menu[id]) || {};
  return { available: m.available !== false, price: m.price || null, sizes: m.sizes || null };
}

function priceLine(line, settings, imap) {
  const item = (imap || itemById)[line.id];
  if (!item || item.soon) return null;
  const entry = menuEntry(settings, item.id);
  if (!entry.available) return { unavailable: true, name: item.name };
  let unit;
  const parts = [item.name];
  if (item.sizes) {
    const size = line.size === 'L' ? 'L' : 'M';
    const override = entry.sizes && entry.sizes[size];
    unit = Number(override) > 0 ? Number(override) : item.sizes[size];
    parts.push(size === 'L' ? 'كبير' : 'وسط');
  } else {
    unit = Number(entry.price) > 0 ? Number(entry.price) : item.price;
  }
  const addons = [];
  if (Array.isArray(line.addons)) {
    for (const aid of line.addons) {
      const a = addonById[aid];
      if (!a) continue;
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

// رسوم الخدمة حسب الموديل المختار في الإعدادات
function calcServiceFee(settings, subtotal, itemsCount) {
  const model = settings.feeModel;
  const v = Number(settings.feeValue) || 0;
  if (!v || model === 'none') return { model: 'none', value: 0, amount: 0, chargedTo: 'none' };
  if (model === 'fixed') return { model, value: v, amount: Math.round(v), chargedTo: 'customer' };
  if (model === 'percent') return { model, value: v, amount: Math.round(subtotal * v / 100), chargedTo: 'shop' };
  if (model === 'markup') return { model, value: v, amount: Math.round(v * itemsCount), chargedTo: 'customer' };
  return { model: 'none', value: 0, amount: 0, chargedTo: 'none' };
}

async function buildOrder(body, settings) {
  const s = settings || (await getSettings());
  const lines = [];
  const imap = effectiveItemMap(s);
  for (const l of (body.items || [])) {
    const priced = priceLine(l, s, imap);
    if (!priced) continue;
    if (priced.unavailable) return { error: 'الصنف "' + priced.name + '" خلص دلوقتي — شيله من السلة وجرب تاني' };
    lines.push(priced);
  }
  if (!lines.length) return { error: 'الأوردر فاضي أو فيه صنف غلط' };

  const area = (s.areas || []).find((a) => a.id === String(body.areaId || '')) || null;
  if (!area) return { error: 'اختار منطقة التوصيل الأول' };
  if (!area.active) return { error: 'المنطقة دي مش متاحة للتوصيل دلوقتي' };

  const subtotal = lines.reduce((x, l) => x + l.total, 0);
  if (s.minOrder && subtotal < s.minOrder) {
    return { error: 'أقل أوردر ' + s.minOrder + ' جنيه — ناقصك ' + (s.minOrder - subtotal) + ' جنيه' };
  }
  const itemsCount = lines.reduce((x, l) => x + l.qty, 0);
  const fee = calcServiceFee(s, subtotal, itemsCount);
  const deliveryFee = Number(area.fee) || 0;
  const total = subtotal + deliveryFee + (fee.chargedTo === 'customer' ? fee.amount : 0);

  const phone = normalizePhone(body.customer && body.customer.phone);
  if (!isValidEgyptianPhone(phone)) return { error: 'رقم الموبايل مش صحيح. اكتب رقم مصري 11 رقم يبدأ بـ 01' };
  const name = String((body.customer && body.customer.name) || '').trim().slice(0, 60);
  if (!name) return { error: 'اكتب اسمك' };
  const address = String((body.customer && body.customer.address) || '').trim().slice(0, 300);
  if (!address) return { error: 'اكتب العنوان بالتفصيل' };

  return {
    order: {
      id: 'CB-' + String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(Math.random() * 10)),
      lines,
      subtotal,
      deliveryFee,
      serviceFee: fee.amount,
      serviceFeeModel: fee.model,
      serviceFeeValue: fee.value,
      serviceFeeChargedTo: fee.chargedTo,
      total,
      area: { id: area.id, name: area.name },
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

function publicOrder(o) {
  return {
    id: o.id,
    status: o.status,
    etaMinutes: o.etaMinutes,
    lines: o.lines,
    subtotal: o.subtotal != null ? o.subtotal : o.total,
    deliveryFee: o.deliveryFee || 0,
    serviceFee: o.serviceFeeChargedTo === 'customer' ? o.serviceFee : 0,
    total: o.total,
    area: o.area || null,
    history: o.history,
    createdAt: o.createdAt,
    customer: {
      name: o.customer && o.customer.name,
      phone: maskPhone(o.customer && o.customer.phone),
      address: maskAddress(o.customer && o.customer.address),
    },
  };
}

// ---------- الإيميل (EmailJS) ----------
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

function orderText(order, baseUrl) {
  const rows = order.lines.map((l) => `${l.qty} × ${l.label} = ${l.total} جنيه`).join('\n');
  const feeLine = order.serviceFee && order.serviceFeeChargedTo === 'customer' ? `\nرسوم خدمة: ${order.serviceFee} جنيه` : '';
  return `أوردر جديد ${order.id}\n\n` +
    `الاسم: ${order.customer.name}\nالموبايل: 0${order.customer.phone}\n` +
    `المنطقة: ${order.area ? order.area.name : '-'}\nالعنوان: ${order.customer.address}\n` +
    (order.customer.notes ? `ملاحظات: ${order.customer.notes}\n` : '') +
    `\nالأصناف:\n${rows}\n\n` +
    `الأصناف: ${order.subtotal != null ? order.subtotal : order.total} جنيه\n` +
    `التوصيل: ${order.deliveryFee || 0} جنيه${feeLine}\n` +
    `الإجمالي: ${order.total} جنيه (كاش عند الاستلام)\n\n` +
    `كود متابعة العميل: ${order.trackCode || ''}\n` +
    `تأكيد الأوردر من هنا: ${baseUrl}/api/confirm?id=${encodeURIComponent(order.id)}&s=${signAction('confirm', order.id)}\n\n` +
    `لوحة الإدارة: ${baseUrl}/${ADMIN_PAGE}\nلينك متابعة العميل: ${baseUrl}/?t=${encodeURIComponent(order.trackToken || '')}\n`;
}

async function sendOwnerEmail(order, baseUrl) {
  if (process.env.CUBA_NO_EMAIL === '1') return { ok: false, skipped: 'disabled' };
  if (!emailConfigured) return { ok: false, skipped: 'not-configured' };
  try {
    return await emailjsSend(`أوردر جديد ${order.id} — كوبا برجر (${order.total} جنيه)`, orderText(order, baseUrl));
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function sendTestEmail(baseUrl) {
  if (process.env.CUBA_NO_EMAIL === '1') return { ok: false, skipped: 'disabled' };
  if (!emailConfigured) return { ok: false, skipped: 'not-configured' };
  const message = `ده إيميل تجريبي من موقع كوبا برجر.\n\nلو وصلَك، يبقى إشعارات الأوردرات شغالة.\n\nالوقت: ${new Date().toLocaleString('ar-EG')}\nلوحة الإدارة: ${baseUrl}/${ADMIN_PAGE}\n`;
  try {
    return await emailjsSend('✅ إيميل تجريبي — كوبا برجر', message);
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// ---------- تليجرام ----------
const TG_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TG_CHAT = String(process.env.TELEGRAM_CHAT_ID || '').trim();
const telegramConfigured = !!(TG_TOKEN && TG_CHAT);

async function tgApi(method, payload) {
  const r = await fetch('https://api.telegram.org/bot' + TG_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) return { ok: false, status: r.status, response: String(j.description || '').slice(0, 300) };
  return { ok: true, result: j.result };
}


// ===== أهداف تليجرام: شات صاحب البوت (TELEGRAM_CHAT_ID) + جروب اختياري متخزن في Supabase (cuba_settings key=telegram) =====
async function getTgState() {
  if (!hasSupabase) return { groupId: null, seen: {} };
  try {
    const rows = await sb('cuba_settings?key=eq.telegram&select=data&limit=1');
    const d = rows && rows[0] ? rows[0].data : null;
    return Object.assign({ groupId: null, seen: {} }, d || {});
  } catch (e) { return { groupId: null, seen: {} }; }
}
async function setTgState(st) {
  if (!hasSupabase) return;
  await sb('cuba_settings?on_conflict=key', { method: 'POST', body: JSON.stringify([{ key: 'telegram', data: st, updated_at: new Date().toISOString() }]) });
}
async function tgTargets() {
  const st = await getTgState();
  const ids = [TG_CHAT];
  if (st.groupId && String(st.groupId) !== TG_CHAT) ids.push(String(st.groupId));
  return ids;
}

const TG_LABEL = { confirmed: 'تم التأكيد', cancelled: 'تم الرفض', out: 'خرج للتوصيل', delivered: 'تم التسليم' };
function tgAlertText(order) {
  return `أوردر جديد ${order.id}\n\n` +
    `الاسم: ${order.customer.name}\n` +
    `العنوان: ${order.customer.address}\n` +
    `الموبايل: 0${order.customer.phone}\n\n` +
    order.lines.map((l) => `${l.qty} × ${l.label}`).join('\n') +
    `\n\nالإجمالي: ${order.total} جنيه`;
}
function tgByLabel(order) {
  const h = (order.history || [])[(order.history || []).length - 1] || {};
  const by = String(h.by || '');
  if (by === 'auto') return 'تلقائي';
  if (by.startsWith('telegram:')) return by.slice(9);
  if (by === 'telegram') return 'تليجرام';
  if (by) return 'الأدمن';
  return '';
}
function tgButtons(order) {
  const id = order.id;
  if (order.status === 'new') return [[{ text: '✅ تأكيد', callback_data: 'ok:' + id }, { text: '❌ رفض', callback_data: 'no:' + id }]];
  if (order.status === 'confirmed') return [[{ text: '🛵 خرج للتوصيل', callback_data: 'out:' + id }, { text: '✅ اتسلم', callback_data: 'done:' + id }]];
  if (order.status === 'out') return [[{ text: '✅ اتسلم', callback_data: 'done:' + id }]];
  return [];
}
// بيحدّث كل نسخ رسالة الأوردر (الشات الخاص + الجروب): الحالة الجديدة وبواسطة مين، والأزرار المناسبة بس
async function syncTelegram(order) {
  if (!telegramConfigured || !order || !Array.isArray(order.tgMessages) || !order.tgMessages.length) return;
  const who = tgByLabel(order);
  const at = new Date().toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
  const line = order.status === 'new' ? '' : `\n\n➡️ ${TG_LABEL[order.status] || order.status}${who ? ' بواسطة ' + who : ''} (${at})`;
  const text = tgAlertText(order) + line;
  for (const m of order.tgMessages) {
    try {
      await tgApi('editMessageText', { chat_id: m.chat_id, message_id: m.message_id, text, disable_web_page_preview: true, reply_markup: { inline_keyboard: tgButtons(order) } });
    } catch (e) { /* مثلاً الرسالة اتعدلت قبل كده بنفس المحتوى */ }
  }
}

async function sendTelegramOrder(order, baseUrl) {
  if (process.env.CUBA_NO_TELEGRAM === '1') return { ok: false, skipped: 'disabled' };
  if (!telegramConfigured) return { ok: false, skipped: 'not-configured' };
  const text = tgAlertText(order);
  const markup = { inline_keyboard: tgButtons({ id: order.id, status: 'new' }) };
  const targets = await tgTargets();
  const messages = []; let lastErr = null;
  for (const chat of targets) {
    try {
      const r = await tgApi('sendMessage', { chat_id: chat, text, disable_web_page_preview: true, reply_markup: markup });
      const mid = r && r.result && r.result.message_id;
      if (r && r.ok !== false && mid) messages.push({ chat_id: String(chat), message_id: mid });
    } catch (e) { lastErr = String((e && e.message) || e); }
  }
  if (messages.length) return { ok: true, sentTo: messages.length, messages };
  return { ok: false, error: lastErr || 'send failed' };
}

async function sendTelegramTest() {
  if (process.env.CUBA_NO_TELEGRAM === '1') return { ok: false, skipped: 'disabled' };
  if (!telegramConfigured) return { ok: false, skipped: 'not-configured' };
  let okCount = 0; let lastErr = null; let res = null;
  for (const chat of await tgTargets()) {
    try { res = await tgApi('sendMessage', { chat_id: chat, text: '✅ تجربة من موقع كوبا برجر — الإشعارات شغالة.\n' + new Date().toLocaleString('ar-EG') }); okCount++; } catch (e) { lastErr = String((e && e.message) || e); }
  }
  return okCount ? Object.assign({}, res || {}, { ok: true, sentTo: okCount }) : { ok: false, error: lastErr || 'send failed' };
}

// ---------- أدوات ----------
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
  sb, SB_URL, SB_KEY, MENU, OWNER_EMAIL, hasKV, hasSupabase, hasStore, ADMIN_PAGE, ownerConfigured, accountsConfigured, emailConfigured, telegramConfigured,
  saveOrder, getOrder, listOrders, listOrdersByPhone,
  getOrderByTrackToken, getOrderByTrackCode,
  getSettings, saveSettings, publicSettings, mergeSettings,
  normalizePhone, isValidEgyptianPhone, rateLimitOk,
  buildOrder, publicOrder, sendOwnerEmail, sendTestEmail,
  sendTelegramOrder, sendTelegramTest, tgApi,
  checkOwnerKey, checkLogin, setPasswordOverride, makeSession, readSession, verifySession, signAction, verifyAction,
  bearerToken, requireOwner, baseUrlOf, orderText,
  json, clientIp, updateOrder, maskPhone, maskAddress, newTrackCode,
};
module.exports.advanceOrder = advanceOrder;
module.exports.getTgState = getTgState;
module.exports.setTgState = setTgState;
module.exports.tgTargets = tgTargets;
module.exports.TG_CHAT = TG_CHAT;
module.exports.syncTelegram = syncTelegram;
