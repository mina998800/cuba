import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import MENU, { fmt, photo, normalizePhone, STATUS_TXT, STATUS_CLS } from './data';
import { ownerList, ownerSetStatus } from './api';

function OwnerOrderCard({ order, onAction }) {
  const [eta, setEta] = useState(30);
  const [flash, setFlash] = useState('');
  const act = async (status, etaMinutes) => {
    const r = await onAction(order.id, status, etaMinutes);
    setFlash(r.ok ? 'اتحدث ✓' : 'خطأ: ' + (r.error || ''));
    setTimeout(() => setFlash(''), 2500);
  };
  const hist = (order.history || []).map((h) => STATUS_TXT[h.status]).filter(Boolean).join(' ← ');
  return (
    <motion.div className="order-card" layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className="oc-head"><b>{order.id}</b><span className={'status-pill ' + (STATUS_CLS[order.status] || 'local')}>{STATUS_TXT[order.status] || order.status}</span></div>
      <div className="oc-meta">🕐 {new Date(order.createdAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })} — {order.customer.name} — <a href={'tel:+2' + order.customer.phone} style={{ color: 'var(--gold)' }}>0{order.customer.phone}</a></div>
      <div className="oc-addr">📍 {order.customer.address}</div>
      <div className="oc-lines">{(order.lines || []).map((l, i) => <div key={i}>{l.qty} × {l.label || l.name} — {l.total} {MENU.currency}</div>)}</div>
      <div className="oc-total"><span>الإجمالي (كاش)</span><span>{order.total} {MENU.currency}</span></div>
      {order.customer.notes && <div className="oc-addr">📝 {order.customer.notes}</div>}
      {order.email && <div className="oc-addr">📧 الإيميل: {order.email === 'sent' ? 'اتبعت ✓' : order.email === 'disabled' ? 'متوقف (وضع التجربة)' : order.email === 'not-configured' ? 'EmailJS لسه متظبطش' : order.email === 'no-customer' ? 'مفيش بيانات عميل' : 'فشل — شوف الـ logs'}</div>}
      {hist && <div className="refresh-note">{hist}</div>}
      {flash && <div className="flash">{flash}</div>}
      <div className="actions">
        {order.status === 'new' && (
          <>
            <button className="confirm" onClick={() => act('confirmed')}>✅ أكد الطلب</button>
            <button className="cancel" onClick={() => act('cancelled')}>❌ إلغاء</button>
          </>
        )}
        {order.status === 'confirmed' && (
          <>
            <input type="number" min={5} max={180} value={eta} onChange={(e) => setEta(Number(e.target.value) || 30)} />
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>دقيقة</span>
            <button className="out" onClick={() => act('out', eta)}>🛵 خرج للتوصيل</button>
          </>
        )}
        {order.status === 'out' && <button className="deliver" onClick={() => act('delivered')}>✅ اتسلم</button>}
        {(order.status === 'delivered' || order.status === 'cancelled') && <span style={{ color: 'var(--muted)', fontSize: 13 }}>الطلب ده خلص</span>}
      </div>
    </motion.div>
  );
}

function Dashboard({ initialKey, flash: flashInit }) {
  const [key, setKey] = useState(initialKey || sessionStorage.getItem('cuba_owner_key') || '');
  const [authed, setAuthed] = useState(false);
  const [pageFlash] = useState(flashInit || '');
  const [orders, setOrders] = useState([]);
  const [err, setErr] = useState('');
  const [updated, setUpdated] = useState('');
  const [filter, setFilter] = useState('open');
  const timer = useRef(null);

  const load = async (k, silent) => {
    const r = await ownerList(k);
    if (r.unauthorized) { setErr('مفتاح الإدارة غلط'); setAuthed(false); sessionStorage.removeItem('cuba_owner_key'); return; }
    if (r.error) { if (!silent) setErr(r.error); return; }
    setErr('');
    setAuthed(true);
    setOrders(r.orders);
    setUpdated(new Date().toLocaleTimeString('ar-EG'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(k, true), 10000);
  };

  useEffect(() => {
    if (key) load(key);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = () => {
    sessionStorage.setItem('cuba_owner_key', key.trim());
    load(key.trim());
  };

  const action = async (id, status, etaMinutes) => {
    const r = await ownerSetStatus(key.trim(), id, status, etaMinutes);
    if (r.ok) load(key.trim(), true);
    return r;
  };

  const shown = orders.filter((o) => {
    if (filter === 'open') return ['new', 'confirmed', 'out'].includes(o.status);
    if (filter === 'done') return o.status === 'delivered';
    if (filter === 'cancelled') return o.status === 'cancelled';
    return true;
  });

  if (!authed) {
    return (
      <main className="page">
        <h1 className="pg">لوحة صاحب المطعم</h1>
        <p className="sub">الصفحة دي لصاحب المطعم بس — ادخل مفتاح الإدارة (OWNER_KEY من إعدادات Vercel، أو 'owner123' في النسخة المحلية)</p>
        {err && <div className="form-err">{err}</div>}
        <div className="field"><label>مفتاح الإدارة</label><input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="OWNER_KEY" onKeyDown={(e) => e.key === 'Enter' && login()} /></div>
        <button className="big-btn" onClick={login}>دخول</button>
      </main>
    );
  }

  return (
    <main className="page">
      <h1 className="pg">الأوردرات</h1>
      {pageFlash && <div className="flash" style={{ position: 'static', margin: '10px 0' }}>{pageFlash}</div>}
      <div className="refresh-note">آخر تحديث {updated} — بيتحدث لوحده كل 10 ثواني</div>
      <div className="filter-row">
        {[['open', 'شغالة'], ['done', 'اتسلمت'], ['cancelled', 'ملغية'], ['all', 'الكل']].map(([v, t]) => (
          <button key={v} className={filter === v ? 'active' : ''} onClick={() => setFilter(v)}>{t}</button>
        ))}
      </div>
      {shown.length === 0 && <div className="empty-note">مفيش أوردرات هنا</div>}
      <AnimatePresence initial={false}>
        {shown.map((o) => <OwnerOrderCard key={o.id} order={o} onAction={action} />)}
      </AnimatePresence>
    </main>
  );
}

export default function OwnerApp() {
  const params = new URLSearchParams(location.search);
  const keyParam = params.get('key');
  const doneId = params.get('done');
  if (keyParam) sessionStorage.setItem('cuba_owner_key', keyParam);
  return (
    <>
      <header className="topbar">
        <img src="/assets/logo.jpg" alt="Cuba Burger" />
        <div className="brand">كوبا برجر<small>لوحة صاحب المطعم</small></div>
      </header>
      <Dashboard initialKey={keyParam} flash={doneId ? `✅ تم تأكيد الطلب ${doneId} — العميل هيشوف إنه بيتجهز` : ''} />
    </>
  );
}
