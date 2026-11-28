import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import MENU, { STATUS_TXT, STATUS_CLS } from './data';
import { ownerList, ownerSetStatus, ownerLogin, ownerLogout, ownerLoggedIn, ownerTestEmail } from './api';

function CopyBtn({ text, label }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* ignore */ }
      document.body.removeChild(ta);
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  return <button className="copy-btn" onClick={copy}>{done ? 'اتنسخ ✓' : label}</button>;
}

function OwnerOrderCard({ order, onAction }) {
  const [eta, setEta] = useState(30);
  const [flash, setFlash] = useState('');
  const act = async (status, etaMinutes) => {
    const r = await onAction(order.id, status, etaMinutes);
    setFlash(r.ok ? 'اتحدث ✓' : 'خطأ: ' + (r.error || ''));
    setTimeout(() => setFlash(''), 2500);
  };
  const hist = (order.history || []).map((h) => STATUS_TXT[h.status]).filter(Boolean).join(' ← ');
  const trackLink = order.trackToken ? location.origin + '/?t=' + order.trackToken : '';
  return (
    <motion.div className="order-card" layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className="oc-head"><b>{order.id}</b><span className={'status-pill ' + (STATUS_CLS[order.status] || 'local')}>{STATUS_TXT[order.status] || order.status}</span></div>
      <div className="oc-meta">🕐 {new Date(order.createdAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })} — {order.customer.name} — <a href={'tel:+2' + order.customer.phone} style={{ color: 'var(--gold)' }}>0{order.customer.phone}</a></div>
      <div className="oc-addr">📍 {order.customer.address}</div>
      <div className="oc-lines">{(order.lines || []).map((l, i) => <div key={i}>{l.qty} × {l.label || l.name} — {l.total} {MENU.currency}</div>)}</div>
      <div className="oc-total"><span>الإجمالي (كاش)</span><span>{order.total} {MENU.currency}</span></div>
      {order.customer.notes && <div className="oc-addr">📝 {order.customer.notes}</div>}
      {order.trackCode && (
        <div className="oc-track">
          <span>🔑 كود متابعة العميل: <b>{order.trackCode}</b></span>
          {trackLink && <CopyBtn text={trackLink} label="انسخ لينك المتابعة" />}
        </div>
      )}
      {order.email && <div className="oc-addr">📧 الإيميل: {order.email === 'sent' ? 'اتبعت ✓' : order.email === 'disabled' ? 'متوقف (وضع التجربة)' : order.email === 'not-configured' ? 'EmailJS لسه متظبطش' : 'فشل — ' + (order.emailError || 'شوف الـ logs')}</div>}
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

function Dashboard({ flash: flashInit }) {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(ownerLoggedIn());
  const [pageFlash] = useState(flashInit || '');
  const [orders, setOrders] = useState([]);
  const [err, setErr] = useState('');
  const [updated, setUpdated] = useState('');
  const [filter, setFilter] = useState('open');
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [mailMsg, setMailMsg] = useState('');
  const [mailBusy, setMailBusy] = useState(false);
  const timer = useRef(null);

  const load = async (silent) => {
    const r = await ownerList();
    if (r.unauthorized) { setAuthed(false); ownerLogout(); if (!silent) setErr('انتهت الجلسة — ادخل المفتاح تاني'); return; }
    if (r.error) { if (!silent) setErr(r.error); return; }
    setErr('');
    setAuthed(true);
    setOrders(r.orders);
    setEmailConfigured(r.emailConfigured !== false);
    setOwnerEmail(r.ownerEmail || '');
    setUpdated(new Date().toLocaleTimeString('ar-EG'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(true), 10000);
  };

  useEffect(() => {
    if (authed) load();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async () => {
    setErr('');
    const r = await ownerLogin(key.trim());
    if (r.error) { setErr(r.error); return; }
    setAuthed(true);
    load();
  };

  const action = async (id, status, etaMinutes) => {
    const r = await ownerSetStatus(id, status, etaMinutes);
    if (r.ok) load(true);
    return r;
  };

  const testMail = async () => {
    setMailBusy(true);
    setMailMsg('');
    const r = await ownerTestEmail();
    setMailBusy(false);
    setMailMsg(r.ok ? `✅ الإيميل اتبعت لـ ${r.to || 'إيميل صاحب المطعم'} — بص على الإنبوكس` : `❌ ${r.error}${r.detail ? ' — ' + r.detail : ''}`);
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
        <p className="sub">الصفحة دي لصاحب المطعم بس — ادخل مفتاح الإدارة (OWNER_KEY اللي ظبطته في Environment Variables على Vercel)</p>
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
      {!emailConfigured && (
        <div className="form-err" style={{ margin: '10px 0' }}>
          إيميل الإشعارات لسه متظبطش — ضيف EMAILJS_SERVICE_ID و EMAILJS_TEMPLATE_ID و EMAILJS_PUBLIC_KEY في Environment Variables على Vercel وبعدين اعمل Redeploy.
        </div>
      )}
      <div className="owner-tools">
        <button className="mini-btn" onClick={testMail} disabled={mailBusy}>{mailBusy ? 'بيبعت...' : '📧 ابعت إيميل تجريبي'}</button>
        <button className="mini-btn" onClick={() => { ownerLogout(); setAuthed(false); setKey(''); }}>🚪 خروج</button>
      </div>
      {mailMsg && <div className="refresh-note" style={{ marginTop: 8 }}>{mailMsg}</div>}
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
  const doneId = params.get('done');
  return (
    <>
      <header className="topbar">
        <img src="/assets/logo.jpg" alt="Cuba Burger" />
        <div className="brand">كوبا برجر<small>لوحة صاحب المطعم</small></div>
      </header>
      <Dashboard flash={doneId ? `✅ تم تأكيد الطلب ${doneId} — العميل هيشوف إنه بيتجهز` : ''} />
    </>
  );
}
