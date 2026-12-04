import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import MENU, { applyShopMenu, fmt, photo, itemById, addonById, lineLabel, normalizePhone, STATUS_TXT } from './data';
import { createOrder, trackByToken, trackByPhoneCode, getSettings } from './api';
import IntroVideo from './IntroVideo';

const sheetTrans = { type: 'spring', damping: 30, stiffness: 300 };

// سعر الصنف مع تعديلات صاحب المطعم (الأسعار النهائية بتتحسب على السيرفر برضه)
function unitPrice(line, shop) {
  const item = itemById[line.id];
  if (!item) return 0;
  const ov = (shop && shop.menu && shop.menu[line.id]) || {};
  let unit;
  if (item.sizes) {
    const size = line.size || 'M';
    const o = ov.sizes && Number(ov.sizes[size]);
    unit = o > 0 ? o : item.sizes[size];
  } else {
    const o = Number(ov.price);
    unit = o > 0 ? o : item.price;
  }
  (line.addons || []).forEach((aid) => { unit += (addonById[aid] || { price: 0 }).price; });
  return unit;
}
function cartLineTotal(line, shop) { return unitPrice(line, shop) * line.qty; }
function itemPriceText(item, shop) {
  const ov = (shop && shop.menu && shop.menu[item.id]) || {};
  if (item.sizes) {
    const m = Number(ov.sizes && ov.sizes.M) > 0 ? Number(ov.sizes.M) : item.sizes.M;
    const l = Number(ov.sizes && ov.sizes.L) > 0 ? Number(ov.sizes.L) : item.sizes.L;
    return `${m} / ${l}`;
  }
  const p = Number(ov.price) > 0 ? Number(ov.price) : item.price;
  return String(p);
}
function isAvailable(item, shop) {
  if (item.soon) return false;
  const ov = shop && shop.menu && shop.menu[item.id];
  return !ov || ov.available !== false;
}
function calcFee(shop, subtotal, itemsCount) {
  const model = (shop && shop.feeModel) || 'none';
  const v = Number(shop && shop.feeValue) || 0;
  if (!v || model === 'none') return { model, amount: 0, chargedTo: 'none' };
  if (model === 'fixed') return { model, amount: Math.round(v), chargedTo: 'customer' };
  if (model === 'percent') return { model, amount: Math.round(subtotal * v / 100), chargedTo: 'shop' };
  if (model === 'markup') return { model, amount: Math.round(v * itemsCount), chargedTo: 'customer' };
  return { model, amount: 0, chargedTo: 'none' };
}

function Toast({ toast }) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div className="toast" key={toast.key}
          initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }}>
          {toast.msg}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Sheet({ onClose, children }) {
  return (
    <>
      <motion.div className="overlay" onClick={onClose}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="sheet"
        initial={{ y: '105%' }} animate={{ y: 0 }} exit={{ y: '105%' }} transition={sheetTrans}>
        <div className="grab" />
        {children}
      </motion.div>
    </>
  );
}

function ItemModal({ item, shop, onClose, onAdd }) {
  const [size, setSize] = useState('M');
  const [addons, setAddons] = useState([]);
  const [qty, setQty] = useState(1);
  const isBurger = item.cat === 'beef' || item.cat === 'chicken';
  const addonList = isBurger ? MENU.addons[item.cat].concat(MENU.addons.sauces) : [];
  const ov = (shop && shop.menu && shop.menu[item.id]) || {};
  const basePrice = item.sizes
    ? (Number(ov.sizes && ov.sizes[size]) > 0 ? Number(ov.sizes[size]) : item.sizes[size])
    : (Number(ov.price) > 0 ? Number(ov.price) : item.price);
  const unit = basePrice +
    addons.reduce((s, aid) => s + (MENU.addons.sauces.concat(MENU.addons.beef, MENU.addons.chicken).find((a) => a.id === aid) || { price: 0 }).price, 0);
  const toggle = (aid) => setAddons((p) => (p.includes(aid) ? p.filter((x) => x !== aid) : [...p, aid]));

  return (
    <Sheet onClose={onClose}>
      <img className="sheet-photo" src={photo(item.id)} alt={item.name} />
      <h2>{item.name}</h2>
      {item.desc && <p className="sub">{item.desc}</p>}
      {item.sizes && (
        <div className="opt-group">
          <label>الحجم</label>
          <div className="size-row">
            <button type="button" className={size === 'M' ? 'sel' : ''} onClick={() => setSize('M')}>وسط M — {fmt(Number(ov.sizes && ov.sizes.M) > 0 ? Number(ov.sizes.M) : item.sizes.M)}</button>
            <button type="button" className={size === 'L' ? 'sel' : ''} onClick={() => setSize('L')}>كبير L — {fmt(Number(ov.sizes && ov.sizes.L) > 0 ? Number(ov.sizes.L) : item.sizes.L)}</button>
          </div>
        </div>
      )}
      {addonList.length > 0 && (
        <div className="opt-group">
          <label>إضافات (اختياري)</label>
          <div className="checks">
            {addonList.map((a) => (
              <div key={a.id} className={'chk' + (addons.includes(a.id) ? ' on' : '')} onClick={() => toggle(a.id)}>
                <input type="checkbox" readOnly checked={addons.includes(a.id)} /> {a.name}
                <span className="p">+{a.price} {MENU.currency}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="qty-row">
        <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))}>+</button>
        <span>{qty}</span>
        <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
      </div>
      <button className="big-btn" onClick={() => onAdd({ id: item.id, size: item.sizes ? size : null, addons, qty })}>
        ضيف للسلة — {fmt(unit * qty)}
      </button>
    </Sheet>
  );
}

function ItemCard({ item, compact, shop, onOpen, onQuickAdd, photoRefSetter }) {
  const avail = isAvailable(item, shop);
  return (
    <motion.div className={'item' + (avail ? '' : ' soon')}
      initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-20px' }}
      transition={{ duration: 0.35 }}
      onClick={() => avail && onOpen(item)}>
      <div className="photo">
        <div className="badges">
          {item.isNew && avail && <span className="badge new">NEW</span>}
          {item.soon && <span className="badge soon">قريبًا</span>}
          {!item.soon && !avail && <span className="badge soon">خلص</span>}
        </div>
        <img src={photo(item.id)} alt={item.name} loading="lazy" ref={photoRefSetter ? photoRefSetter(item.id) : undefined} />
      </div>
      <div className="body">
        <div className="row1">
          <h3>{item.name}</h3>
          {avail && (
            <div className="price">
              {itemPriceText(item, shop)} <small>{MENU.currency}</small>
            </div>
          )}
        </div>
        {item.desc && <p className="desc">{item.desc}</p>}
        {item.sizes && !item.soon && <p className="desc">وسط M / كبير L</p>}
        <button className="add-btn" disabled={!avail}
          onClick={(e) => {
            e.stopPropagation();
            if (!avail) return;
            if (!item.sizes && item.cat !== 'beef' && item.cat !== 'chicken') onQuickAdd(item);
            else onOpen(item);
          }}>
          {item.soon ? 'متاح قريبًا' : (!avail ? 'خلص دلوقتي' : (item.sizes || item.cat === 'beef' || item.cat === 'chicken' ? 'اختار وضيف +' : 'ضيف للسلة +'))}
        </button>
      </div>
    </motion.div>
  );
}

function CartSheet({ cart, setCart, shop, onClose, onCheckout }) {
  const total = cart.reduce((s, l) => s + cartLineTotal(l, shop), 0);
  const closed = shop && shop.shopOpen === false;
  const upd = (i, d) => {
    const c = cart.slice();
    c[i] = { ...c[i], qty: Math.min(20, Math.max(1, c[i].qty + d)) };
    setCart(c);
  };
  const rm = (i) => setCart(cart.filter((_, x) => x !== i));
  return (
    <Sheet onClose={onClose}>
      <h2>سلتك 🛒</h2>
      {!cart.length && <div className="empty-note">السلة فاضية — ضيف حاجة من المنيو 😋</div>}
      <AnimatePresence initial={false}>
        {cart.map((l, i) => (
          <motion.div className="cart-line" key={i + ':' + lineLabel(l)}
            layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}>
            <div className="info">
              <b>{lineLabel(l)}</b>
              <small>{fmt(unitPrice(l, shop))} للقطعة</small>
            </div>
            <div className="qty-mini">
              <button type="button" onClick={() => (l.qty > 1 ? upd(i, -1) : rm(i))}>−</button>
              <span>{l.qty}</span>
              <button type="button" onClick={() => upd(i, 1)}>+</button>
            </div>
            <div className="line-total">{fmt(cartLineTotal(l, shop))}</div>
            <button className="rm" type="button" onClick={() => rm(i)}>🗑</button>
          </motion.div>
        ))}
      </AnimatePresence>
      {cart.length > 0 && (
        <>
          <div className="cart-sum"><span>الأصناف</span><span className="t">{fmt(total)}</span></div>
          <div className="hint" style={{ marginBottom: 10 }}>التوصيل ورسوم الخدمة بتتحسب في الخطوة اللي بعدها حسب المنطقة</div>
          {closed && <div className="form-err" style={{ marginBottom: 10 }}>🔴 {shop.closedMessage || 'المطعم قافل دلوقتي'}</div>}
          <button className="big-btn" disabled={closed} onClick={onCheckout}>{closed ? 'المطعم قافل دلوقتي' : 'كمل الطلب'}</button>
        </>
      )}
    </Sheet>
  );
}

function CheckoutSheet({ cart, shop, onClose, onDone }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [areaId, setAreaId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const subtotal = cart.reduce((s, l) => s + cartLineTotal(l, shop), 0);
  const itemsCount = cart.reduce((s, l) => s + l.qty, 0);
  const areas = (shop && shop.areas) || [];
  const area = areas.find((a) => a.id === areaId) || null;
  const deliveryFee = area ? Number(area.fee) || 0 : 0;
  const fee = calcFee(shop, subtotal, itemsCount);
  const total = subtotal + deliveryFee + (fee.chargedTo === 'customer' ? fee.amount : 0);
  const minOrder = Number(shop && shop.minOrder) || 0;
  const belowMin = minOrder > 0 && subtotal < minOrder;

  const submit = async () => {
    setErr('');
    const ph = normalizePhone(phone);
    if (!areaId) return setErr('اختار منطقة التوصيل الأول');
    if (!name.trim()) return setErr('اكتب اسمك');
    if (!ph) return setErr('رقم الموبايل مش صحيح — اكتب 11 رقم يبدأ بـ 01');
    if (!address.trim()) return setErr('اكتب العنوان بالتفصيل');
    if (belowMin) return setErr('أقل أوردر ' + minOrder + ' جنيه — ناقصك ' + (minOrder - subtotal) + ' جنيه');
    if (!cart.length) return setErr('السلة فاضية');
    setBusy(true);
    const payload = {
      items: cart.map((l) => ({ id: l.id, size: l.size, addons: l.addons, qty: l.qty })),
      areaId,
      customer: { name: name.trim(), phone: ph, address: address.trim(), notes: notes.trim() },
    };
    const res = await createOrder(payload, cart);
    setBusy(false);
    if (res.error) return setErr(res.error);
    onDone(res, ph);
  };

  return (
    <Sheet onClose={onClose}>
      <h2>بيانات التوصيل 📍</h2>
      <p className="sub">اختار منطقتك، واملأ بياناتك، ودوس "أكد الطلب"</p>
      {err && <div className="form-err">{err}</div>}

      <div className="field">
        <label>منطقة التوصيل</label>
        <div className="area-grid">
          {areas.length === 0 && <div className="hint">مفيش مناطق متاحة دلوقتي — كلم المطعم</div>}
          {areas.map((a) => (
            <button type="button" key={a.id} className={'area-chip' + (areaId === a.id ? ' sel' : '')} onClick={() => setAreaId(a.id)}>
              <span>{a.name}</span>
              <small>{a.fee ? a.fee + ' ' + MENU.currency : 'مجانًا'}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="field"><label>الاسم</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك الكريم" /></div>
      <div className="field"><label>رقم الموبايل</label><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="numeric" placeholder="01xxxxxxxxx" maxLength={14} />
        <div className="hint">هتتبع بيه حالة طلبك بعدين مع كود الأوردر</div></div>
      <div className="field"><label>العنوان بالتفصيل</label><textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الشارع، رقم العمارة، الدور، علامة مميزة" /></div>
      <div className="field"><label>ملاحظات (اختياري)</label><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="مثال: من غير بصل" /></div>

      <div className="sum-box">
        <div><span>الأصناف ({itemsCount})</span><span>{fmt(subtotal)}</span></div>
        <div><span>التوصيل{area ? ' — ' + area.name : ''}</span><span>{area ? fmt(deliveryFee) : '—'}</span></div>
        {fee.chargedTo === 'customer' && fee.amount > 0 && <div><span>رسوم خدمة الطلب أونلاين</span><span>{fmt(fee.amount)}</span></div>}
        <div className="tot"><span>الإجمالي (كاش عند الاستلام)</span><span>{fmt(total)}</span></div>
        {belowMin && <div className="min-warn">أقل أوردر {fmt(minOrder)} — ناقصك {fmt(minOrder - subtotal)}</div>}
      </div>

      <button className="big-btn" disabled={busy} onClick={submit}>{busy ? 'جاري إرسال الطلب...' : 'أكد الطلب ✅'}</button>
    </Sheet>
  );
}

function SuccessSheet({ orderId, trackCode, onTrack, onAgain }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(trackCode); } catch (e) { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <Sheet onClose={onAgain}>
      <div className="success-box">
        <motion.div className="check"
          initial={{ scale: 0 }} animate={{ scale: 1 }}
          transition={{ type: 'spring', damping: 10, stiffness: 200, delay: 0.1 }}>✓</motion.div>
        <h2>طلبك وصل للمطعم!</h2>
        <div className="oid">رقم الطلب: {orderId}</div>
        {trackCode && (
          <div className="track-code-box">
            <div className="tc-label">كود متابعة الطلب</div>
            <div className="tc-code">{trackCode}</div>
            <button className="tc-copy" onClick={copy}>{copied ? 'اتنسخ ✓' : 'انسخ الكود'}</button>
          </div>
        )}
        <p>صاحب المطعم هيأكد طلبك خلال دقايق.<br />عشان تتابع حالة الطلب هتحتاج <b>رقم موبايلك + الكود</b> اللي فوق.</p>
        <button className="big-btn gold" style={{ marginTop: 16 }} onClick={onTrack}>تابع طلبك دلوقتي</button>
        <button className="big-btn ghost" style={{ marginTop: 10 }} onClick={onAgain}>اطلب تاني</button>
      </div>
    </Sheet>
  );
}

const STEPS = ['new', 'confirmed', 'out', 'delivered'];
const ICONS = { new: '📥', confirmed: '👨‍🍳', out: '🛵', delivered: '✅' };

function OrderCard({ order }) {
  const cur = order.status === 'cancelled' ? -1 : STEPS.indexOf(order.status);
  const outHist = (order.history || []).filter((h) => h.status === 'out').pop();
  const etaAt = order.status === 'out' && order.etaMinutes && outHist
    ? new Date(new Date(outHist.at).getTime() + order.etaMinutes * 60000) : null;
  return (
    <motion.div className="order-card" layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className="oc-head"><b>{order.id}</b><span className={'status-pill ' + order.status}>{STATUS_TXT[order.status]}</span></div>
      {order.status === 'cancelled' ? (
        <div className="form-err">الطلب ده اتلغى — كلم المطعم للاستفسار</div>
      ) : (
        <div className="track-steps">
          {STEPS.map((s, i) => {
            const cls = i < cur ? 'done' : i === cur ? 'now' : 'future';
            const hist = (order.history || []).find((h) => h.status === s);
            const when = hist ? new Date(hist.at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '';
            return (
              <div className={'step ' + cls} key={s}>
                <div className="dot">{i < cur ? '✓' : ICONS[s]}</div>
                <div className="txt"><b>{STATUS_TXT[s]}</b><small>{when}</small></div>
              </div>
            );
          })}
        </div>
      )}
      {order.status === 'out' && order.etaMinutes && (
        <div className="eta-chip">🛵 الوصول المتوقع: خلال {order.etaMinutes} دقيقة{etaAt ? ` (حوالي ${etaAt.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })})` : ''}</div>
      )}
      <div className="oc-lines">{(order.lines || []).map((l, i) => <div key={i}>{l.qty} × {l.label || l.name} — {l.total} {MENU.currency}</div>)}</div>
      <div className="sum-box">
        <div><span>الأصناف</span><span>{(order.subtotal != null ? order.subtotal : order.total)} {MENU.currency}</span></div>
        {order.deliveryFee > 0 && <div><span>التوصيل{order.area ? ' — ' + order.area.name : ''}</span><span>{order.deliveryFee} {MENU.currency}</span></div>}
        {order.serviceFee > 0 && <div><span>رسوم خدمة الطلب أونلاين</span><span>{order.serviceFee} {MENU.currency}</span></div>}
        <div className="tot"><span>الإجمالي (كاش عند الاستلام)</span><span>{order.total} {MENU.currency}</span></div>
      </div>
      {order.customer && (
        <div className="oc-addr">📍 التوصيل إلى: {order.customer.address}
          <span className="muted-note"> (التفاصيل الكاملة عند المطعم)</span>
        </div>
      )}
    </motion.div>
  );
}

function TrackView({ initialToken, initialPhone, setDemo }) {
  const [token, setToken] = useState(initialToken || localStorage.getItem('cuba_track_token') || '');
  const [phone, setPhone] = useState(initialPhone ? '0' + initialPhone : '');
  const [code, setCode] = useState('');
  const [orders, setOrders] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [manual, setManual] = useState(!token);
  const timer = useRef(null);

  const arm = (fn) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, 15000);
  };

  const byToken = async (tk, silent) => {
    if (!silent) setLoading(true);
    const res = await trackByToken(tk);
    setLoading(false);
    if (res.error) {
      setErr(res.error);
      if (res.invalid) { setToken(''); localStorage.removeItem('cuba_track_token'); setManual(true); }
      return;
    }
    setErr('');
    setDemo(res.demo);
    setOrders(res.orders);
    localStorage.setItem('cuba_track_token', tk);
    arm(() => byToken(tk, true));
  };

  const byCode = async (silent) => {
    const ph = normalizePhone(phone);
    const cd = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!ph) { setErr('اكتب رقم موبايل صحيح (11 رقم يبدأ بـ 01)'); return; }
    if (cd.length < 4) { setErr('اكتب كود الأوردر اللي ظهرلك بعد ما طلبت'); return; }
    if (!silent) setLoading(true);
    const res = await trackByPhoneCode(ph, cd);
    setLoading(false);
    if (res.error) { setErr(res.error); return; }
    setDemo(res.demo);
    setOrders(res.orders);
    if (!res.orders.length) setErr('مفيش أوردر بالرقم والكود دول — راجع الكود اللي ظهرلك بعد الطلب');
    else { setErr(''); arm(() => byCode(true)); }
  };

  useEffect(() => {
    if (initialToken) byToken(initialToken);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="page">
      <h1 className="pg">تتبع طلبك</h1>
      {manual ? (
        <>
          <div className="field">
            <label>رقم الموبايل اللي اتطلب بيه</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="numeric" placeholder="01xxxxxxxxx" maxLength={14} />
          </div>
          <div className="field">
            <label>كود الأوردر</label>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={8}
              style={{ letterSpacing: 4, fontWeight: 800 }} onKeyDown={(e) => e.key === 'Enter' && byCode()} />
            <div className="hint">الكود ظهرلك بعد ما أكدت الطلب — 6 حروف وأرقام</div>
          </div>
          <button className="big-btn gold" onClick={() => byCode()} disabled={loading}>{loading ? 'بندور...' : 'شوف طلبي'}</button>
          {token && <button className="big-btn ghost" style={{ marginTop: 10 }} onClick={() => { setManual(false); byToken(token); }}>رجوع لطلب الجهاز ده</button>}
        </>
      ) : (
        <div className="refresh-note" style={{ marginBottom: 12 }}>
          بتعرض طلب الجهاز ده — <a href="#" onClick={(e) => { e.preventDefault(); setManual(true); setOrders(null); }} style={{ color: 'var(--gold)' }}>متابعة طلب تاني بالرقم والكود</a>
        </div>
      )}
      {err && <div className="form-err" style={{ marginTop: 14 }}>{err}</div>}
      <div style={{ marginTop: 20 }}>
        {orders && orders.map((o) => <OrderCard key={o.id} order={o} />)}
        {orders && orders.length > 0 && <div className="refresh-note">الصفحة بتتحدث لوحدها كل 15 ثانية</div>}
      </div>
    </main>
  );
}

export default function App() {
  const [cart, setCartState] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cuba_cart') || '[]'); } catch (e) { return []; }
  });
  const [view, setView] = useState(() => (new URLSearchParams(location.search).get('t') ? 'track' : 'menu'));
  const [trackToken, setTrackToken] = useState(() => new URLSearchParams(location.search).get('t') || '');
  const [sheet, setSheet] = useState(null); // cart | checkout | success
  const [modalItem, setModalItem] = useState(null);
  const [toast, setToast] = useState(null);
  const [demo, setDemo] = useState(false);
  const [shop, setShop] = useState(null);
  const [lastOrder, setLastOrder] = useState(null);
  const [fly, setFly] = useState(null);
  const [activeCat, setActiveCat] = useState(MENU.categories[0].id);
  // الانترو بيظهر أول ما الموقع يفتح، مرة واحدة لكل جلسة، ومش في لينك متابعة الطلب
  const [intro, setIntro] = useState(() => {
    try {
      if (new URLSearchParams(location.search).get('t')) return false;
      if (sessionStorage.getItem('cuba_intro_seen') === '1') return false;
    } catch (e) { return false; }
    return true;
  });
  const closeIntro = () => {
    try { sessionStorage.setItem('cuba_intro_seen', '1'); } catch (e) { /* ignore */ }
    setIntro(false);
  };
  const fabRef = useRef(null);
  const photoRefs = useRef({});

  const setCart = (c) => {
    setCartState((prev) => {
      const next = typeof c === 'function' ? c(prev) : c;
      localStorage.setItem('cuba_cart', JSON.stringify(next));
      return next;
    });
  };
  // بنسجّل اللينك في العنوان عشان لو العميل عمل refresh يفضل في صفحة المتابعة
  const goView = (v, tk) => {
    setView(v);
    try {
      const u = new URL(location.href);
      if (v === 'track' && tk) u.searchParams.set('t', tk); else u.searchParams.delete('t');
      const qs = u.searchParams.toString();
      history.replaceState(null, '', u.pathname + (qs ? '?' + qs : ''));
    } catch (e) { /* ignore */ }
  };

  const showToast = (msg) => {
    const key = Date.now();
    setToast({ msg, key });
    setTimeout(() => setToast((t) => (t && t.key === key ? null : t)), 2200);
  };

  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const cartTotal = cart.reduce((s, l) => s + cartLineTotal(l, shop), 0);

  const flyToCart = (itemId) => {
    const img = photoRefs.current[itemId];
    const fab = fabRef.current;
    if (!img || !fab) return;
    const a = img.getBoundingClientRect();
    const b = fab.getBoundingClientRect();
    setFly({
      key: Date.now(), src: photo(itemId),
      from: { x: a.left, y: a.top, w: a.width, h: a.height },
      to: { x: b.left + b.width / 2 - 18, y: b.top + b.height / 2 - 18, w: 36, h: 36 },
    });
  };

  const addLine = (line, doFly) => {
    if (doFly) flyToCart(line.id);
    setTimeout(() => setCart((prev) => [...prev, line]), doFly ? 350 : 0);
    showToast('اتضاف للسلة: ' + itemById[line.id].name);
    setModalItem(null);
  };

  useEffect(() => {
    let alive = true;
    const loadShop = () => getSettings().then((st) => { if (alive) { applyShopMenu(st); setShop(st); } });
    loadShop();
    const shopTimer = setInterval(loadShop, 60000);
    return () => { alive = false; clearInterval(shopTimer); };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      let current = MENU.categories[0].id;
      MENU.categories.forEach((c) => {
        const el = document.getElementById('cat-' + c.id);
        if (el && el.getBoundingClientRect().top <= 130) current = c.id;
      });
      setActiveCat(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const demoText = demo === 'server'
    ? '⚠️ وضع تجريبي: الأوردرات محفوظة مؤقتًا لحد ما قاعدة البيانات تتربط من Vercel (خطوة واحدة في الـ README) — إيميل الإشعار شغال'
    : demo === 'local'
      ? '⚠️ وضع المعاينة: الطلبات بتتسجل على الجهاز ده بس ومفيش إيميل بيتبعت — النسخة الحية على Vercel فيها التنبيهات'
      : '';

  return (
    <>
      <AnimatePresence>{intro && <IntroVideo key="intro" onDone={closeIntro} />}</AnimatePresence>

      <header className="topbar">
        <img src="/assets/logo.jpg" alt="Cuba Burger" />
        <div className="brand">كوبا برجر<small>CUBA BURGER</small></div>
        <nav>
          <button className={view === 'menu' ? 'active' : ''} onClick={() => goView('menu')}>المنيو</button>
          <button className={view === 'track' ? 'active' : ''} onClick={() => goView('track', trackToken)}>تتبع طلبك</button>
        </nav>
      </header>

      {demoText && <div className="demo-banner">{demoText}</div>}
      {shop && shop.shopOpen === false && <div className="closed-banner">🔴 {shop.closedMessage || 'المطعم قافل دلوقتي — جرب بعدين'}</div>}

      {view === 'menu' ? (
        <main>
          <section className="hero">
            <motion.img className="logo" src="/assets/logo.jpg" alt="Cuba Burger"
              initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', damping: 14, stiffness: 160 }} />
            <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>كوبا برجر</motion.h1>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>برجر ونودلز على الأصول 🔥 اطلب أونلاين ووصلنا لحد باب البيت</motion.p>
          </section>
          <div className="cats">
            {MENU.categories.map((c) => (
              <button key={c.id} className={activeCat === c.id ? 'active' : ''}
                onClick={() => document.getElementById('cat-' + c.id).scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="menu">
            {MENU.categories.map((c) => {
              const items = MENU.items.filter((i) => i.cat === c.id);
              const compact = c.id === 'extras' || c.id === 'sauces';
              return (
                <React.Fragment key={c.id}>
                  <h2 className="cat-title" id={'cat-' + c.id}>{c.name}</h2>
                  <div className={'items' + (compact ? ' compact' : '')}>
                    {items.map((item) => (
                      <ItemCard key={item.id} item={item} compact={compact} shop={shop}
                        onOpen={setModalItem}
                        onQuickAdd={(it) => addLine({ id: it.id, size: null, addons: [], qty: 1 }, true)}
                        photoRefSetter={(id) => (el) => { if (el) photoRefs.current[id] = el; }} />
                    ))}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </main>
      ) : (
        <TrackView initialToken={trackToken} initialPhone={lastOrder ? lastOrder.phone : localStorage.getItem('cuba_phone')} setDemo={setDemo} />
      )}

      <AnimatePresence>
        {cart.length > 0 && view === 'menu' && !sheet && !modalItem && (
          <motion.button className="cart-fab" ref={fabRef}
            initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }}
            onClick={() => setSheet('cart')}>
            <span>🛒 السلة
              <motion.span className="count" key={cartCount}
                initial={{ scale: 1.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 12 }}>{cartCount}</motion.span>
            </span>
            <span>{fmt(cartTotal)}</span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {fly && (
          <motion.img className="fly-img" src={fly.src} key={fly.key} alt=""
            initial={{ x: fly.from.x, y: fly.from.y, width: fly.from.w, height: fly.from.h, opacity: 1 }}
            animate={{ x: fly.to.x, y: fly.to.y, width: fly.to.w, height: fly.to.h, opacity: 0.6 }}
            transition={{ duration: 0.45, ease: 'easeInOut' }}
            onAnimationComplete={() => setFly(null)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {modalItem && (
          <ItemModal key="item" item={modalItem} shop={shop} onClose={() => setModalItem(null)}
            onAdd={(line) => addLine(line, true)} />
        )}
        {sheet === 'cart' && (
          <CartSheet key="cart" cart={cart} setCart={setCart} shop={shop} onClose={() => setSheet(null)}
            onCheckout={() => setSheet('checkout')} />
        )}
        {sheet === 'checkout' && (
          <CheckoutSheet key="co" cart={cart} shop={shop} onClose={() => setSheet(null)}
            onDone={(res, ph) => {
              setDemo(res.demo);
              setLastOrder({ id: res.id, phone: ph, trackCode: res.trackCode, trackToken: res.trackToken });
              if (res.trackToken) { setTrackToken(res.trackToken); localStorage.setItem('cuba_track_token', res.trackToken); }
              setCart([]);
              setSheet('success');
            }} />
        )}
        {sheet === 'success' && lastOrder && (
          <SuccessSheet key="ok" orderId={lastOrder.id} trackCode={lastOrder.trackCode}
            onTrack={() => { setSheet(null); goView('track', lastOrder.trackToken); }}
            onAgain={() => { setSheet(null); goView('menu'); }} />
        )}
      </AnimatePresence>

      <Toast toast={toast} />
    </>
  );
}
