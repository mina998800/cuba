// Cuba Burger — الوصول للـ API مع وضع معاينة محلي لو الـ API مش متاح
import { itemById, lineLabel, lineTotal } from './data';

const LS_ORDERS = 'cuba_orders';

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LS_ORDERS) || '[]'); } catch (e) { return []; }
}
function writeLocal(all) { localStorage.setItem(LS_ORDERS, JSON.stringify(all)); }

// يرجع { ok, id, demo: 'server'|'local'|false, error? }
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
      history: [{ status: 'new', at: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    };
    const all = readLocal();
    all.unshift(order);
    writeLocal(all);
    return { ok: true, id: order.id, demo: 'local' };
  }
}

// يرجع { orders, demo } أو { error }
export async function trackByPhone(phone) {
  try {
    const r = await fetch('/api/track?phone=' + encodeURIComponent(phone));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j && j.error) return { error: j.error };
      throw new Error('server');
    }
    return { orders: j.orders || [], demo: j.demo ? 'server' : false };
  } catch (e) {
    const all = readLocal();
    return { orders: all.filter((o) => o.customer.phone === phone), demo: 'local' };
  }
}

// لوحة المطعم: { orders, demo, local } أو { error } أو { unauthorized: true }
export async function ownerList(key) {
  try {
    const r = await fetch('/api/orders?key=' + encodeURIComponent(key));
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) return { unauthorized: true };
    if (!r.ok) throw new Error('server');
    return { orders: j.orders || [], demo: j.demo ? 'server' : false };
  } catch (e) {
    return { orders: readLocal(), demo: 'local' };
  }
}

export async function ownerSetStatus(key, id, status, etaMinutes) {
  try {
    const r = await fetch('/api/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, id, status, etaMinutes }),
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
    o.history = o.history || [];
    o.history.push({ status, at: new Date().toISOString() });
    writeLocal(all);
    return { ok: true, local: true };
  }
}
