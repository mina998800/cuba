import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import MENU, { STATUS_TXT, STATUS_CLS, fmt } from './data';
import {
  ownerData, ownerSetStatus, ownerLogin, ownerLogin2, ownerLogout, ownerLoggedIn,
  ownerTestEmail, ownerTestTelegram, ownerSaveSettings, ownerDelete, ownerCustomers, ownerChangePassword,
} from './api';

const TABS = [
  ['orders', 'الأوردرات'],
  ['menu', 'المنيو'],
  ['customers', 'العملاء'],
  ['areas', 'المناطق'],
  ['settings', 'الإعدادات'],
  ['report', 'الكشف'],
];

const OWNER_STATUS = {
  new: 'جديد',
  confirmed: 'مؤكد — بيتحضر',
  out: 'خرج للتوصيل',
  delivered: 'اتسلم',
  cancelled: 'ملغي',
};

const FEE_MODELS = [
  ['fixed', 'رقم ثابت على كل أوردر', 'بيتضاف على العميل — أوضح حاجة وأسهل في الحساب'],
  ['percent', 'نسبة من إجمالي الأوردر', 'بتتخصم من نصيب المحل — بتكبر مع الأوردرات'],
  ['markup', 'زيادة على كل صنف', 'بتتضاف على العميل — الأضعف لأنها بتغيّر سعر المنيو'],
  ['none', 'من غير رسوم', 'مفيش أي رسوم على حد'],
];

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    o.stop(ctx.currentTime + 0.28);
    setTimeout(() => ctx.close(), 600);
  } catch (e) { /* ignore */ }
}

function CopyBtn({ text, label }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* ignore */ }
      document.body.removeChild(ta);
    }
    setDone(true); setTimeout(() => setDone(false), 1600);
  };
  return <button className="copy-btn" onClick={copy}>{done ? 'اتنسخ ✓' : label}</button>;
}

// ---------- الأوردرات ----------
function OrderCard({ order, onAction, onReject, onDelete }) {
  const [confirmDel, setConfirmDel] = useState(false);
  const [eta, setEta] = useState(30);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [flash, setFlash] = useState('');
  const act = async (status, etaMinutes, why) => {
    const r = await onAction(order.id, status, etaMinutes, why);
    setFlash(r.ok ? 'اتحدث ✓' : 'خطأ: ' + (r.error || ''));
    setTimeout(() => setFlash(''), 2500);
    return r;
  };
  const trackLink = order.trackToken ? location.origin + '/?t=' + order.trackToken : '';
  return (
    <motion.div className="order-card" layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className="oc-head">
        <b>{order.id}</b>
        <span className={'status-pill ' + (STATUS_CLS[order.status] || 'local')}>{OWNER_STATUS[order.status] || order.status}</span>
      </div>
      <div className="oc-meta">
        {new Date(order.createdAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}
        {' — '}{order.customer.name}{' — '}
        <a href={'tel:+2' + order.customer.phone} style={{ color: 'var(--gold)' }}>0{order.customer.phone}</a>
      </div>
      {order.area && <div className="oc-addr">{order.area.name}{order.deliveryFee ? ' — توصيل ' + order.deliveryFee + ' ' + MENU.currency : ''}</div>}
      <div className="oc-addr">{order.customer.address}</div>
      <div className="oc-lines">{(order.lines || []).map((l, i) => <div key={i}>{l.qty} × {l.label || l.name} — {l.total} {MENU.currency}</div>)}</div>
      <div className="sum-box">
        <div><span>الأصناف</span><span>{(order.subtotal != null ? order.subtotal : order.total)} {MENU.currency}</span></div>
        {order.deliveryFee > 0 && <div><span>التوصيل</span><span>{order.deliveryFee} {MENU.currency}</span></div>}
        {order.serviceFee > 0 && <div><span>رسوم خدمة ({order.serviceFeeChargedTo === 'customer' ? 'على العميل' : 'على المحل'})</span><span>{order.serviceFee} {MENU.currency}</span></div>}
        <div className="tot"><span>الإجمالي (كاش)</span><span>{order.total} {MENU.currency}</span></div>
      </div>
      {order.customer.notes && <div className="oc-addr">ملاحظات: {order.customer.notes}</div>}
      {order.reason && <div className="oc-addr">سبب الرفض: {order.reason}</div>}
      {order.trackCode && (
        <div className="oc-track">
          <span>كود المتابعة: <b>{order.trackCode}</b></span>
          {trackLink && <CopyBtn text={trackLink} label="انسخ لينك المتابعة" />}
        </div>
      )}
      <div className="oc-addr" style={{ fontSize: 12 }}>
        إيميل: {order.email === 'sent' ? 'اتبعت' : order.email === 'disabled' ? 'إيميل متوقف' : order.email === 'not-configured' ? 'إيميل مش متظبط' : 'إيميل فشل'}
        {' · '}تليجرام: {order.telegram === 'sent' ? 'اتبعت' : order.telegram === 'not-configured' || !order.telegram ? 'تليجرام مش متظبط' : order.telegram === 'disabled' ? 'تليجرام متوقف' : 'تليجرام فشل'}
      </div>
      {flash && <div className="flash">{flash}</div>}

      {rejecting ? (
        <div className="reject-box">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الرفض (اختياري)" maxLength={120} />
          <div className="row">
            <button className="cancel" onClick={async () => { const r = await act('cancelled', null, reason); if (r.ok) setRejecting(false); }}>تأكيد الرفض</button>
            <button className="mini-btn" onClick={() => setRejecting(false)}>رجوع</button>
          </div>
        </div>
      ) : (
        <div className="actions">
          {order.status === 'new' && (
            <>
              <button className="confirm" onClick={() => act('confirmed')}>أكد الطلب</button>
              <button className="cancel" onClick={() => setRejecting(true)}>رفض</button>
            </>
          )}
          {order.status === 'confirmed' && (
            <>
              <input type="number" min={5} max={180} value={eta} onChange={(e) => setEta(Number(e.target.value) || 30)} />
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>دقيقة</span>
              <button className="out" onClick={() => act('out', eta)}>خرج للتوصيل</button>
            </>
          )}
          {order.status === 'out' && <button className="deliver" onClick={() => act('delivered')}>اتسلم</button>}
          {(order.status === 'delivered' || order.status === 'cancelled') && <span style={{ color: 'var(--muted)', fontSize: 13 }}>الطلب ده خلص</span>}
        </div>
      )}
      {onDelete && (
        <div className="actions" style={{ marginTop: 8 }}>
          {confirmDel ? (
            <>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>مسح نهائي من القاعدة؟</span>
              <button className="cancel" onClick={async () => { const r = await onDelete(order.id); if (r && r.error) { setFlash('خطأ: ' + r.error); setConfirmDel(false); } }}>أيوه امسح</button>
              <button className="mini-btn" onClick={() => setConfirmDel(false)}>لأ</button>
            </>
          ) : (
            <button className="mini-btn" onClick={() => setConfirmDel(true)}>🗑 حذف الأوردر</button>
          )}
        </div>
      )}
    </motion.div>
  );
}

// ---------- المنيو ----------
function MenuTab({ settings, onSave }) {
  const [draft, setDraft] = useState({});
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const menu = (settings && settings.menu) || {};

  const items = MENU.items.filter((i) => !q || i.name.includes(q));
  const get = (id) => draft[id] !== undefined ? draft[id] : (menu[id] || {});
  const setField = (id, patch) => setDraft((d) => ({ ...d, [id]: { ...(d[id] !== undefined ? d[id] : (menu[id] || {})), ...patch } }));

  const save = async () => {
    setBusy(true); setMsg('');
    const merged = { ...menu, ...draft };
    const r = await onSave({ menu: merged });
    setBusy(false);
    if (r.error) setMsg('' + r.error);
    else { setMsg('اتحدث المنيو'); setDraft({}); }
    setTimeout(() => setMsg(''), 2500);
  };

  return (
    <div>
      <div className="admin-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دور على صنف" className="search" />
        <button className="big-btn small" onClick={save} disabled={busy || !Object.keys(draft).length}>{busy ? 'بيحفظ...' : 'حفظ التعديلات'}</button>
      </div>
      {msg && <div className="refresh-note">{msg}</div>}
      <div className="menu-list">
        {items.map((it) => {
          const e = get(it.id);
          const avail = e.available !== false;
          return (
            <div className={'menu-row' + (avail ? '' : ' off')} key={it.id}>
              <img src={'/assets/items/' + it.id + '.jpg'} alt="" loading="lazy" />
              <div className="mi">
                <b>{it.name}</b>
                <small>{it.sizes ? 'وسط / كبير' : 'سعر ثابت'}</small>
              </div>
              {it.sizes ? (
                <div className="prices">
                  <span className="psz">M</span>
                  <input type="number" value={e.sizes && e.sizes.M ? e.sizes.M : ''} placeholder={String(it.sizes.M)} onChange={(ev) => setField(it.id, { sizes: { ...(e.sizes || {}), M: Number(ev.target.value) || null } })} />
                  <span className="psz">L</span>
                  <input type="number" value={e.sizes && e.sizes.L ? e.sizes.L : ''} placeholder={String(it.sizes.L)} onChange={(ev) => setField(it.id, { sizes: { ...(e.sizes || {}), L: Number(ev.target.value) || null } })} />
                </div>
              ) : (
                <div className="prices">
                  <input type="number" value={e.price ? e.price : ''} placeholder={String(it.price)} onChange={(ev) => setField(it.id, { price: Number(ev.target.value) || null })} />
                </div>
              )}
              <button className={'toggle' + (avail ? ' on' : '')} onClick={() => setField(it.id, { available: !avail })}>
                {avail ? 'متاح' : 'خلص'}
              </button>
            </div>
          );
        })}
      </div>
      <div className="refresh-note">سيب السعر فاضي يعني السعر الأصلي. التعديلات بتتحفظ لما تدوس "حفظ التعديلات".</div>
    </div>
  );
}

// ---------- تغيير الباسورد ----------
function PasswordBox() {
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [nw2, setNw2] = useState('');
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setOk(false);
    if (nw !== nw2) { setMsg('الباسورد الجديد مش متطابق'); return; }
    setBusy(true); setMsg('');
    const r = await ownerChangePassword(cur, nw);
    setBusy(false);
    if (r.ok) { setOk(true); setMsg('اتغير الباسورد. استخدمه في الدخول الجاي.'); setCur(''); setNw(''); setNw2(''); }
    else setMsg(r.error);
  };
  return (
    <div className="pw-box" style={{ marginTop: 24, display: 'grid', gap: 8, maxWidth: 420 }}>
      <h3 style={{ margin: 0 }}>تغيير الباسورد</h3>
      <input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="الباسورد الحالي" />
      <input type="password" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} placeholder="الباسورد الجديد (8 حروف على الأقل)" />
      <input type="password" autoComplete="new-password" value={nw2} onChange={(e) => setNw2(e.target.value)} placeholder="أكد الباسورد الجديد" />
      <button className="big-btn small" onClick={save} disabled={busy || !cur || !nw}>{busy ? 'بيغير...' : 'غيّر الباسورد'}</button>
      {msg && <div className={ok ? 'refresh-note' : 'form-err'}>{msg}</div>}
    </div>
  );
}

// ---------- العملاء ----------
function CustomersTab() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState('');
  const load = async () => {
    const r = await ownerCustomers();
    setRows(r.customers); setErr(r.error || '');
  };
  useEffect(() => { load(); }, []);
  const del = async (phone) => {
    const r = await ownerDelete('customer', phone);
    if (r.ok) { setAsk(''); load(); } else { setErr(r.error); setAsk(''); }
  };
  return (
    <div>
      <p className="sub">بيانات العملاء المحفوظة من الأوردرات (الاسم، الموبايل، العنوان). المسح هنا بيمسح بيانات العميل من جدول العملاء بس، والأوردرات القديمة بتتمسح من تاب الأوردرات.</p>
      {err && <div className="form-err">{err}</div>}
      {rows && rows.length === 0 && <div className="empty-note">مفيش عملاء لسه</div>}
      <div className="area-list">
        {(rows || []).map((c) => (
          <div className="area-row" key={c.phone} style={{ flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <strong>{c.name || '—'}</strong> · <span dir="ltr">{c.phone}</span>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{c.address || ''}</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{c.orders_count || 0} أوردر · {fmt(Number(c.total_spent) || 0)}</div>
            </div>
            {ask === c.phone ? (
              <>
                <button className="cancel" onClick={() => del(c.phone)}>أيوه امسح</button>
                <button className="mini-btn" onClick={() => setAsk('')}>لأ</button>
              </>
            ) : (
              <button className="mini-btn" onClick={() => setAsk(c.phone)}>🗑 حذف</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- المناطق ----------
function AreasTab({ settings, onSave }) {
  const [rows, setRows] = useState((settings && settings.areas) || []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setRows((settings && settings.areas) || []); }, [settings]);

  const upd = (i, patch) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const add = () => setRows((r) => [...r, { id: 'area-' + Date.now().toString(36), name: '', fee: 15, active: true }]);
  const del = (i) => setRows((r) => r.filter((_, k) => k !== i));

  const save = async () => {
    setBusy(true); setMsg('');
    const r = await onSave({ areas: rows.filter((x) => x.name.trim()) });
    setBusy(false);
    setMsg(r.error ? '' + r.error : 'اتحدثت المناطق');
    setTimeout(() => setMsg(''), 2500);
  };

  return (
    <div>
      <p className="sub">المناطق اللي الموقع بيوصّل لها، ورسم التوصيل لكل واحدة. اللي مقفول مش هيظهر للعميل.</p>
      <div className="area-list">
        {rows.map((a, i) => (
          <div className="area-row" key={a.id || i}>
            <input value={a.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder="اسم المنطقة" />
            <input type="number" value={a.fee} onChange={(e) => upd(i, { fee: Number(e.target.value) || 0 })} placeholder="رسم التوصيل" />
            <button className={'toggle' + (a.active !== false ? ' on' : '')} onClick={() => upd(i, { active: a.active === false })}>{a.active !== false ? 'شغالة' : 'مقفولة'}</button>
            <button className="mini-btn" onClick={() => del(i)}>حذف</button>
          </div>
        ))}
      </div>
      <div className="admin-row" style={{ marginTop: 12 }}>
        <button className="mini-btn" onClick={add}>+ ضيف منطقة</button>
        <button className="big-btn small" onClick={save} disabled={busy}>{busy ? 'بيحفظ...' : 'حفظ'}</button>
      </div>
      {msg && <div className="refresh-note">{msg}</div>}
    </div>
  );
}

// ---------- الإعدادات ----------
function SettingsTab({ settings, onSave, flags }) {
  const [shopOpen, setShopOpen] = useState(!!(settings && settings.shopOpen));
  const [closedMessage, setClosedMessage] = useState((settings && settings.closedMessage) || '');
  const [feeModel, setFeeModel] = useState((settings && settings.feeModel) || 'fixed');
  const [feeValue, setFeeValue] = useState(settings ? settings.feeValue : 7);
  const [minOrder, setMinOrder] = useState(settings ? settings.minOrder : 0);
  const [msg, setMsg] = useState('');
  const [mailMsg, setMailMsg] = useState('');
  const [tgMsg, setTgMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setShopOpen(!!settings.shopOpen); setClosedMessage(settings.closedMessage || '');
    setFeeModel(settings.feeModel || 'fixed'); setFeeValue(settings.feeValue || 0); setMinOrder(settings.minOrder || 0);
  }, [settings]);

  const save = async () => {
    setBusy(true); setMsg('');
    const r = await onSave({ shopOpen, closedMessage, feeModel, feeValue: Number(feeValue) || 0, minOrder: Number(minOrder) || 0 });
    setBusy(false);
    setMsg(r.error ? '' + r.error : 'اتحدثت الإعدادات');
    setTimeout(() => setMsg(''), 2500);
  };

  return (
    <div>
      <div className={'open-switch' + (shopOpen ? ' on' : '')}>
        <div>
          <b>{shopOpen ? 'المحل مفتوح — بيستقبل أوردرات' : 'المحل مقفول — الطلبات متوقفة'}</b>
          <small>{shopOpen ? 'العميل يقدر يطلب عادي' : 'العميل هيشوف رسالة المقفول ومش هيقدر يأكد'}</small>
        </div>
        <button className="toggle" onClick={() => setShopOpen((v) => !v)}>{shopOpen ? 'اقفل المحل' : 'افتح المحل'}</button>
      </div>

      <div className="field"><label>رسالة وقت الإغلاق</label><input value={closedMessage} onChange={(e) => setClosedMessage(e.target.value)} /></div>

      <div className="field">
        <label>طريقة تحصيل نصيبك</label>
        <div className="fee-list">
          {FEE_MODELS.map(([id, title, hint]) => (
            <div key={id} className={'fee-opt' + (feeModel === id ? ' sel' : '')} onClick={() => setFeeModel(id)}>
              <b>{title}</b>
              <small>{hint}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="admin-row">
        <div className="field" style={{ flex: 1 }}>
          <label>{feeModel === 'percent' ? 'النسبة %' : 'القيمة بالجنيه'}</label>
          <input type="number" value={feeValue} onChange={(e) => setFeeValue(e.target.value)} disabled={feeModel === 'none'} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>أقل أوردر (جنيه)</label>
          <input type="number" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
        </div>
      </div>

      <button className="big-btn" onClick={save} disabled={busy}>{busy ? 'بيحفظ...' : 'حفظ الإعدادات'}</button>
      {msg && <div className="refresh-note" style={{ marginTop: 8 }}>{msg}</div>}

      <div className="config-box">
        <h4>الإشعارات</h4>
        <div className="cfg-row">
          <span>إيميل الأوردرات: <b>{flags.emailConfigured ? 'متظبط' : 'لسه متظبطش'}</b></span>
          <button className="mini-btn" onClick={async () => { setMailMsg('بيبعت...'); const r = await ownerTestEmail(); setMailMsg(r.ok ? 'الإيميل اتبعت' : '' + (r.error || '') + (r.detail ? ' — ' + r.detail : '')); }}>ابعت إيميل تجريبي</button>
        </div>
        {mailMsg && <div className="refresh-note">{mailMsg}</div>}
        <div className="cfg-row">
          <span>تليجرام: <b>{flags.telegramConfigured ? 'متظبط' : 'لسه متظبطش'}</b></span>
          <button className="mini-btn" onClick={async () => { setTgMsg('بيبعت...'); const r = await ownerTestTelegram(); setTgMsg(r.ok ? 'الرسالة اتبعت' : '' + (r.error || '') + (r.detail ? ' — ' + r.detail : '')); }}>ابعت رسالة تجريبية</button>
        </div>
        {tgMsg && <div className="refresh-note">{tgMsg}</div>}
      </div>
    </div>
  );
}

// ---------- الكشف ----------
function ReportTab({ orders, settings }) {
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const buckets = [
    ['النهاردة', startOfDay.getTime()],
    ['آخر 7 أيام', now - 7 * dayMs],
    ['آخر 30 يوم', now - 30 * dayMs],
  ];
  const rows = buckets.map(([label, from]) => {
    const list = orders.filter((o) => new Date(o.createdAt).getTime() >= from && o.status !== 'cancelled');
    const gross = list.reduce((s, o) => s + (o.total || 0), 0);
    const items = list.reduce((s, o) => s + (o.subtotal != null ? o.subtotal : o.total || 0), 0);
    const fees = list.reduce((s, o) => s + (o.serviceFee || 0), 0);
    return { label, count: list.length, gross, items, fees, avg: list.length ? Math.round(gross / list.length) : 0 };
  });
  const all = orders.filter((o) => o.status !== 'cancelled');
  const topItems = {};
  all.forEach((o) => (o.lines || []).forEach((l) => {
    topItems[l.name] = topItems[l.name] || { qty: 0, total: 0 };
    topItems[l.name].qty += l.qty; topItems[l.name].total += l.total;
  }));
  const top = Object.entries(topItems).sort((a, b) => b[1].qty - a[1].qty).slice(0, 6);
  const statusCount = all.reduce((acc, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {});

  return (
    <div>
      <div className="report-grid">
        {rows.map((r) => (
          <div className="report-card" key={r.label}>
            <small>{r.label}</small>
            <b>{r.count}</b>
            <span>أوردر</span>
            <div className="rc-line"><span>إجمالي</span><span>{r.gross} {MENU.currency}</span></div>
            <div className="rc-line"><span>متوسط الأوردر</span><span>{r.avg} {MENU.currency}</span></div>
            <div className="rc-line hl"><span>نصيبك (رسوم)</span><span>{r.fees} {MENU.currency}</span></div>
          </div>
        ))}
      </div>
      <div className="refresh-note">نصيبك = مجموع رسوم الخدمة المسجلة على كل أوردر وقت الطلب (النموذج الحالي: {settings && settings.feeModel === 'percent' ? settings.feeValue + '%' : settings && settings.feeModel === 'fixed' ? settings.feeValue + ' جنيه/أوردر' : settings && settings.feeModel === 'markup' ? 'زيادة على الأصناف' : 'من غير رسوم'})</div>

      <h4 style={{ marginTop: 18 }}>الأكثر طلبًا</h4>
      <div className="top-list">
        {top.length === 0 && <div className="empty-note">مفيش أوردرات لسه</div>}
        {top.map(([name, v]) => (
          <div className="top-row" key={name}><span>{name}</span><b>{v.qty}</b><small>{v.total} {MENU.currency}</small></div>
        ))}
      </div>

      <h4 style={{ marginTop: 18 }}>حالات الأوردرات</h4>
      <div className="chips">
        {Object.entries(statusCount).map(([st, n]) => (
          <span className="chip" key={st}>{OWNER_STATUS[st] || st}: <b>{n}</b></span>
        ))}
      </div>
    </div>
  );
}

// ---------- الدخول ----------
function Login({ onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [useKey, setUseKey] = useState(false);
  const [key, setKey] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(''); setBusy(true);
    const r = useKey ? await ownerLogin(key.trim()) : await ownerLogin2(email.trim(), password);
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    onDone(r);
  };

  return (
    <main className="page">
      <h1 className="pg">لوحة الإدارة</h1>
      <p className="sub">دخول صاحب الموقع وصاحب المطعم بحساب خاص لكل واحد</p>
      {err && <div className="form-err">{err}</div>}
      {useKey ? (
        <div className="field"><label>مفتاح الإدارة</label>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="OWNER_KEY" onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>
      ) : (
        <>
          <div className="field"><label>الإيميل</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="username" /></div>
          <div className="field"><label>كلمة السر</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" onKeyDown={(e) => e.key === 'Enter' && submit()} /></div>
        </>
      )}
      <button className="big-btn" onClick={submit} disabled={busy}>{busy ? 'بيدخل...' : 'دخول'}</button>
      <button className="big-btn ghost" style={{ marginTop: 10 }} onClick={() => { setUseKey((v) => !v); setErr(''); }}>
        {useKey ? 'دخول بالإيميل وكلمة السر' : 'دخول بمفتاح الإدارة'}
      </button>
    </main>
  );
}

// ---------- اللوحة ----------
function Admin({ who, onLogout }) {
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState(null);
  const [flags, setFlags] = useState({ emailConfigured: true, telegramConfigured: true });
  const [filter, setFilter] = useState('open');
  const [err, setErr] = useState('');
  const [updated, setUpdated] = useState('');
  const timer = useRef(null);
  const seen = useRef(null);

  const load = async (silent) => {
    const r = await ownerData();
    if (r.unauthorized) { onLogout(); return; }
    if (r.error) { if (!silent) setErr(r.error); return; }
    setErr('');
    setOrders(r.orders);
    if (r.settings) setSettings((prev) => (prev && prev.updatedAt === r.settings.updatedAt ? prev : r.settings));
    setFlags({ emailConfigured: r.emailConfigured !== false, telegramConfigured: r.telegramConfigured !== false });
    setUpdated(new Date().toLocaleTimeString('ar-EG'));
    const ids = new Set(r.orders.map((o) => o.id));
    if (seen.current) {
      let fresh = 0;
      ids.forEach((id) => { if (!seen.current.has(id)) fresh += 1; });
      if (fresh > 0) beep();
    }
    seen.current = ids;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(true), 10000);
  };

  useEffect(() => {
    load();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const action = async (id, status, etaMinutes, reason) => {
    const r = await ownerSetStatus(id, status, etaMinutes, reason);
    if (r.ok) load(true);
    return r;
  };

  const deleteOrder = async (id) => {
    const r = await ownerDelete('order', id);
    if (r.ok) setOrders((os) => os.filter((o) => o.id !== id));
    return r;
  };

  const saveSettings = async (patch) => {
    const r = await ownerSaveSettings(patch);
    if (r.ok && r.settings) setSettings(r.settings);
    return r;
  };

  const shown = orders.filter((o) => {
    if (filter === 'open') return ['new', 'confirmed', 'out'].includes(o.status);
    if (filter === 'done') return o.status === 'delivered';
    if (filter === 'cancelled') return o.status === 'cancelled';
    return true;
  });
  const newCount = orders.filter((o) => o.status === 'new').length;

  return (
    <main className="page admin">
      <div className="admin-head">
        <div>
          <h1 className="pg">لوحة الإدارة</h1>
          <small className="refresh-note">{who ? who.name || who.email : ''} · آخر تحديث {updated}{settings && settings.shopOpen === false ? ' · المحل مقفول' : ''}</small>
        </div>
        <button className="mini-btn" onClick={() => { ownerLogout(); onLogout(); }}>خروج</button>
      </div>

      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}{id === 'orders' && newCount > 0 ? ' (' + newCount + ')' : ''}
          </button>
        ))}
      </div>

      {err && <div className="form-err">{err}</div>}

      {tab === 'orders' && (
        <>
          <div className="filter-row">
            {[['open', 'شغالة'], ['done', 'اتسلمت'], ['cancelled', 'ملغية'], ['all', 'الكل']].map(([v, t]) => (
              <button key={v} className={filter === v ? 'active' : ''} onClick={() => setFilter(v)}>{t}</button>
            ))}
          </div>
          {shown.length === 0 && <div className="empty-note">مفيش أوردرات هنا</div>}
          <AnimatePresence initial={false}>
            {shown.map((o) => <OrderCard key={o.id} order={o} onAction={action} onDelete={deleteOrder} />)}
          </AnimatePresence>
        </>
      )}

      {tab === 'menu' && settings && <MenuTab settings={settings} onSave={saveSettings} />}
      {tab === 'customers' && <CustomersTab />}
      {tab === 'areas' && settings && <AreasTab settings={settings} onSave={saveSettings} />}
      {tab === 'settings' && settings && <SettingsTab settings={settings} onSave={saveSettings} flags={flags} />}
      {tab === 'settings' && <PasswordBox />}
      {tab === 'report' && <ReportTab orders={orders} settings={settings} />}
    </main>
  );
}

export default function OwnerApp() {
  const params = new URLSearchParams(location.search);
  const doneId = params.get('done');
  const [who, setWho] = useState(ownerLoggedIn() ? {} : null);

  return (
    <>
      <header className="topbar">
        <img src="/assets/logo.jpg" alt="Cuba Burger" />
        <div className="brand">كوبا برجر<small>لوحة الإدارة</small></div>
      </header>
      {doneId && <div className="flash" style={{ position: 'static', margin: '10px 16px' }}>تم تأكيد الطلب {doneId}</div>}
      {who ? <Admin who={who} onLogout={() => setWho(null)} /> : <Login onDone={(r) => setWho(r || {})} />}
    </>
  );
}
