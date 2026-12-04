// Cuba Burger — الوصول للـ API مع وضع معاينة محلي لو الـ API مش متاح
import { itemById, lineLabel, lineTotal } from './data';

const LS_ORDERS = 'cuba_orders';
const LS_TOKEN = 'cuba_track_token';
const LS_OWNER = 'cuba_owner_token';

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LS_ORDERS) || '[]'); } catch (e) { return []; }
}
function writeLocal(all) { localStorage.setItem(LS_ORDERS, JSON.stringify(all)); }

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}
function randomToken() {
  const a = new Uint8Array(16);
  (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.floor(Math.random() * 256)));
  return Array.from(a).map((b) => b.toString(16).padStart(2, '0')).join('');
}
// نفس إخفاء السيرفر — عشان وضع المعاينة يبان زي الحقيقي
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
function publicLocal(o) {
  return {
    id: o.id, status: o.status, etaMinutes: o.etaMinutes, lines: o.lines, total: o.total,
    history: o.history, createdAt: o.createdAt,
    customer: { name: o.customer.name, phone: maskPhone(o.customer.phone), address: maskAddress(o.customer.address) },
  };
}

// يرجع { ok, id, trackCode, trackToken, demo: 'server'|'local', error? }
export async function createOrder(payload, cart) {
  try {
    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j && j.error) return { error: j.error };
      throw new Error('server');
    }
    return { ...j, demo: j.demo ? 'server' : false };
  } catch (e) {
    if (e.message !== 'server' && e.message !== 'Failed to fetch') throw e;
    const order = {
      id: 'CB-' + String(Math.floor(10000 + Math.random() * 90000)),
      status: 'new', etaMinutes: null,
      lines: cart.map((l) => ({ qty: l.qty, label: lineLabel(l), total: lineTotal(l), unit: lineTotal(l) / l.qty, name: itemById[l.id].name })),
      total: cart.reduce((s, l) => s + lineTotal(l), 0),
      customer: payload.customer,
      trackCode: randomCode(),
      trackToken: randomToken(),
      history: [{ status: 'new', at: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    };
    const all = readLocal();
    all.unshift(order);
    writeLocal(all);
    return { ok: true, id: order.id, total: order.total, trackCode: order.trackCode, trackToken: order.trackToken, demo: 'local' };
  }
}

export function rememberTrackToken(token) {
  if (token) localStorage.setItem(LS_TOKEN, token);
}

// متابعة بلينك فيه توكن عشوائي
export async function trackByToken(token) {
  try {
    const r = await fetch('/api/track?t=' + encodeURIComponent(token));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'لينك المتابعة مش صحيح', invalid: r.status === 404 };
    rememberTrackToken(token);
    return { orders: j.orders || [], demo: j.demo ? 'server' : false };
  } catch (e) {
    const all = readLocal();
    const o = all.find((x) => x.trackToken === token);
    return { orders: o ? [publicLocal(o)] : [], demo: 'local', invalid: !o };
  }
}

// متابعة برقم الموبايل + كود الأوردر
export async function trackByPhoneCode(phone, code) {
  try {
    const r = await fetch('/api/track?phone=' + encodeURIComponent(phone) + '&code=' + encodeURIComponent(code));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j && j.error) return { error: j.error };
      throw new Error('server');
    }
    return { orders: j.orders || [], demo: j.demo ? 'server' : false };
  } catch (e) {
    const all = readLocal();
    return { orders: all.filter((o) => o.customer.phone === phone && o.trackCode === code).map(publicLocal), demo: 'local' };
  }
}


const LS_SETTINGS = 'cuba_settings';
const LOCAL_SETTINGS = {
  shopOpen: true,
  closedMessage: 'المحل مقفول دلوقتي — هنفتح قريب إن شاء الله',
  feeModel: 'none', feeValue: 0, minOrder: 0,
  areas: [
    { id: 'talkha', name: 'طلخا', fee: 15, active: true },
    { id: 'mansoura', name: 'المنصورة', fee: 25, active: true },
    { id: 'mit-ghamr', name: 'ميت غمر', fee: 30, active: true },
    { id: 'other', name: 'منطقة تانية', fee: 20, active: true },
  ],
  menu: {},
};
function readLocalSettings() {
  try { return { ...LOCAL_SETTINGS, ...JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}') }; } catch (e) { return { ...LOCAL_SETTINGS }; }
}
function writeLocalSettings(s) { localStorage.setItem(LS_SETTINGS, JSON.stringify(s)); }

// ---------- إعدادات المحل (عامة) ----------
export async function getSettings() {
  try {
    const r = await fetch('/api/settings');
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('settings');
    return j;
  } catch (e) {
    return { ...readLocalSettings(), local: true };
  }
}

// ---------- لوحة صاحب المطعم (توكن جلسة، مش المفتاح) ----------
function ownerToken() { return sessionStorage.getItem(LS_OWNER) || ''; }
export function ownerLoggedIn() { return !!ownerToken(); }
export function ownerLogout() { sessionStorage.removeItem(LS_OWNER); }

export async function ownerLogin(key) {
  try {
    const r = await fetch('/api/owner-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أدخل', notConfigured: j.code === 'owner-not-configured' };
    sessionStorage.setItem(LS_OWNER, j.token);
    return { ok: true, ownerEmail: j.ownerEmail };
  } catch (e) {
    // معاينة محلية من غير سيرفر: بنسمح بالدخول ونعرض الأوردرات المحلية
    sessionStorage.setItem(LS_OWNER, 'local-preview');
    return { ok: true, local: true };
  }
}

function authHeaders() {
  return { Authorization: 'Bearer ' + ownerToken(), 'Content-Type': 'application/json' };
}

export async function ownerList() {
  try {
    const r = await fetch('/api/orders', { headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) return { unauthorized: true };
    if (!r.ok) return { error: j.error || 'حصل خطأ', notConfigured: j.code === 'owner-not-configured' };
    return {
      orders: j.orders || [],
      demo: j.demo ? 'server' : false,
      emailConfigured: !!j.emailConfigured,
      ownerEmail: j.ownerEmail || '',
    };
  } catch (e) {
    return { orders: readLocal(), demo: 'local', emailConfigured: false, local: true };
  }
}

export async function ownerSetStatus(id, status, etaMinutes, reason) {
  try {
    const r = await fetch('/api/status', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ id, status, etaMinutes, reason }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'حصل خطأ' };
    return { ok: true };
  } catch (e) {
    const all = readLocal();
    const o = all.find((x) => x.id === id);
    if (!o) return { error: 'الأوردر مش موجود' };
    o.status = status;
    if (status === 'out') o.etaMinutes = etaMinutes || 30;
    if (reason) o.reason = reason;
    o.history = o.history || [];
    o.history.push({ status, at: new Date().toISOString() });
    writeLocal(all);
    return { ok: true, local: true };
  }
}

export async function ownerTestEmail() {
  try {
    const r = await fetch('/api/test-email', { method: 'POST', headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || 'فشل الإرسال', detail: j.detail || '', status: j.status || 0 };
    return { ok: !!j.ok, error: j.error || '', to: j.to || '' };
  } catch (e) {
    return { ok: false, error: 'مفيش سيرفر في وضع المعاينة المحلي' };
  }
}

export async function ownerData() {
  try {
    const r = await fetch('/api/orders', { headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) return { unauthorized: true };
    if (!r.ok) return { error: j.error || 'حصل خطأ', notConfigured: j.code === 'owner-not-configured' };
    return {
      orders: j.orders || [],
      settings: j.settings || null,
      session: j.session || null,
      demo: j.demo ? 'server' : false,
      emailConfigured: !!j.emailConfigured,
      telegramConfigured: !!j.telegramConfigured,
      ownerEmail: j.ownerEmail || '',
      local: false,
    };
  } catch (e) {
    return { orders: readLocal(), settings: readLocalSettings(), demo: 'local', emailConfigured: false, telegramConfigured: false, local: true };
  }
}

export async function ownerSaveSettings(patch) {
  try {
    const r = await fetch('/api/settings', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(patch) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أحفظ' };
    return { ok: true, settings: j.settings };
  } catch (e) {
    const merged = { ...readLocalSettings(), ...patch };
    writeLocalSettings(merged);
    return { ok: true, settings: merged, local: true };
  }
}

export async function ownerTestTelegram() {
  try {
    const r = await fetch('/api/test-telegram', { method: 'POST', headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || 'فشل الإرسال', detail: j.detail || '' };
    return { ok: !!j.ok, error: j.error || '' };
  } catch (e) {
    return { ok: false, error: 'مفيش سيرفر في وضع المعاينة' };
  }
}

export async function ownerLogin2(email, password) {
  try {
    const r = await fetch('/api/owner-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أدخل', notConfigured: j.code === 'owner-not-configured' };
    sessionStorage.setItem(LS_OWNER, j.token);
    return { ok: true, name: j.name, role: j.role, email: j.email };
  } catch (e) {
    sessionStorage.setItem(LS_OWNER, 'local-preview');
    return { ok: true, local: true };
  }
}

export async function ownerDelete(type, key) {
  try {
    const r = await fetch('/api/admin-data', {
      method: 'DELETE', headers: authHeaders(),
      body: JSON.stringify(type === 'order' ? { type, id: key } : { type, phone: key }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أمسح' };
    return { ok: true };
  } catch (e) { return { error: 'مفيش اتصال' }; }
}

export async function ownerCustomers() {
  try {
    const r = await fetch('/api/admin-data?what=customers', { headers: authHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'حصل خطأ', customers: [] };
    return { customers: j.customers || [] };
  } catch (e) { return { error: 'مفيش اتصال', customers: [] }; }
}

export async function ownerChangePassword(current, next) {
  try {
    const r = await fetch('/api/change-password', {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ current, next }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أغير الباسورد' };
    return { ok: true };
  } catch (e) { return { error: 'مفيش اتصال' }; }
}

export async function ownerUploadImage(id, dataUrl) {
  try {
    const r = await fetch('/api/admin-data', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ id, dataUrl }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || 'مش قادر أرفع الصورة' };
    return { ok: true, url: j.url };
  } catch (e) { return { error: 'مفيش اتصال' }; }
}
