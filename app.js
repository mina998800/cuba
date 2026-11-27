/* Cuba Burger — منطق صفحة العميل */
(function () {
  'use strict';
  const M = window.CUBA_MENU;
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => n + ' ' + M.currency;

  // ---------- الحالة ----------
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem('cuba_cart') || '[]'); } catch (e) { cart = []; }
  let demoMode = false; // لو الـ API مش متاح بنحاكي محليًا

  const saveCart = () => localStorage.setItem('cuba_cart', JSON.stringify(cart));
  const itemById = {};
  M.items.forEach((i) => { itemById[i.id] = i; });
  const addonById = {};
  ['beef', 'chicken', 'sauces'].forEach((g) => (M.addons[g] || []).forEach((a) => { addonById[a.id] = a; }));

  function linePrice(line) {
    const item = itemById[line.id];
    let unit = item.sizes ? item.sizes[line.size || 'M'] : item.price;
    (line.addons || []).forEach((aid) => { unit += (addonById[aid] || { price: 0 }).price; });
    return unit * line.qty;
  }
  function lineLabel(line) {
    const item = itemById[line.id];
    const parts = [item.name];
    if (item.sizes) parts.push(line.size === 'L' ? 'كبير' : 'وسط');
    (line.addons || []).forEach((aid) => parts.push((addonById[aid] || {}).name || aid));
    return parts.join(' + ');
  }
  function cartTotal() { return cart.reduce((s, l) => s + linePrice(l), 0); }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- المنيو ----------
  function renderCats() {
    const el = $('#cats');
    el.innerHTML = '';
    M.categories.forEach((c, i) => {
      const b = document.createElement('button');
      b.textContent = c.name;
      if (i === 0) b.classList.add('active');
      b.onclick = () => {
        document.getElementById('cat-' + c.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      el.appendChild(b);
    });
  }

  function renderMenu() {
    const el = $('#menu');
    el.innerHTML = '';
    M.categories.forEach((c) => {
      const h = document.createElement('h2');
      h.className = 'cat-title';
      h.id = 'cat-' + c.id;
      h.textContent = c.name;
      el.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'items';
      M.items.filter((i) => i.cat === c.id).forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = 'item' + (item.soon ? ' soon' : '');
        card.style.animationDelay = (idx * 0.05) + 's';
        const priceHtml = item.sizes
          ? (item.soon ? '' : `<div class="price">${item.sizes.M} / ${item.sizes.L} <small>${M.currency}</small></div>`)
          : `<div class="price">${item.price} <small>${M.currency}</small></div>`;
        card.innerHTML = `
          <div class="row1">
            <h3>${item.name}
              ${item.isNew ? '<span class="badge new">NEW</span>' : ''}
              ${item.soon ? '<span class="badge soon">قريبًا</span>' : ''}
            </h3>
            ${priceHtml}
          </div>
          ${item.desc ? `<p class="desc">${item.desc}</p>` : ''}
          ${item.sizes && !item.soon ? '<p class="desc">وسط M / كبير L</p>' : ''}
          <button class="add-btn" ${item.soon ? 'disabled' : ''}>${item.soon ? 'متاح قريبًا' : (item.sizes ? 'اختار الحجم' : 'ضيف للسلة +')}</button>`;
        if (!item.soon) {
          card.querySelector('.add-btn').onclick = () => openItem(item);
          if (!item.sizes && item.cat !== 'beef' && item.cat !== 'chicken') {
            card.querySelector('.add-btn').onclick = () => {
              addToCart({ id: item.id, qty: 1, addons: [] });
              toast('اتضاف للسلة: ' + item.name);
            };
          }
        }
        grid.appendChild(card);
      });
      el.appendChild(grid);
    });
  }

  // تفعيل الشريط حسب القسم الظاهر
  window.addEventListener('scroll', () => {
    let current = M.categories[0].id;
    M.categories.forEach((c) => {
      const el = document.getElementById('cat-' + c.id);
      if (el && el.getBoundingClientRect().top <= 130) current = c.id;
    });
    document.querySelectorAll('#cats button').forEach((b, i) => {
      b.classList.toggle('active', M.categories[i].id === current);
    });
  }, { passive: true });

  // ---------- مودال الصنف ----------
  let modal = { item: null, size: 'M', addons: [], qty: 1 };

  function openItem(item) {
    modal = { item, size: 'M', addons: [], qty: 1 };
    $('#is-name').textContent = item.name;
    $('#is-desc').textContent = item.desc || '';
    const hasSizes = !!item.sizes;
    $('#is-size-group').style.display = hasSizes ? '' : 'none';
    if (hasSizes) {
      $('#is-size-m').textContent = `وسط M — ${fmt(item.sizes.M)}`;
      $('#is-size-l').textContent = `كبير L — ${fmt(item.sizes.L)}`;
      $('#is-size-m').classList.add('sel');
      $('#is-size-l').classList.remove('sel');
    }
    const isBurger = item.cat === 'beef' || item.cat === 'chicken';
    const ag = $('#is-addons-group');
    const al = $('#is-addons');
    al.innerHTML = '';
    if (isBurger) {
      const addons = M.addons[item.cat].concat(M.addons.sauces);
      addons.forEach((a) => {
        const lab = document.createElement('label');
        lab.innerHTML = `<input type="checkbox" value="${a.id}"> ${a.name} <span class="p">+${a.price} ${M.currency}</span>`;
        lab.querySelector('input').onchange = (e) => {
          modal.addons = Array.from(al.querySelectorAll('input:checked')).map((i) => i.value);
          refreshModal();
        };
        al.appendChild(lab);
      });
      ag.style.display = '';
    } else {
      ag.style.display = 'none';
    }
    $('#is-qty').textContent = '1';
    refreshModal();
    openSheet('#item-sheet');
  }

  function modalUnit() {
    const item = modal.item;
    let unit = item.sizes ? item.sizes[modal.size] : item.price;
    modal.addons.forEach((aid) => { unit += addonById[aid].price; });
    return unit;
  }
  function refreshModal() {
    $('#is-total').textContent = fmt(modalUnit() * modal.qty);
  }
  $('#is-size-m').onclick = () => { modal.size = 'M'; $('#is-size-m').classList.add('sel'); $('#is-size-l').classList.remove('sel'); refreshModal(); };
  $('#is-size-l').onclick = () => { modal.size = 'L'; $('#is-size-l').classList.add('sel'); $('#is-size-m').classList.remove('sel'); refreshModal(); };
  $('#is-minus').onclick = () => { if (modal.qty > 1) modal.qty--; $('#is-qty').textContent = modal.qty; refreshModal(); };
  $('#is-plus').onclick = () => { if (modal.qty < 20) modal.qty++; $('#is-qty').textContent = modal.qty; refreshModal(); };
  $('#is-add').onclick = () => {
    addToCart({ id: modal.item.id, size: modal.item.sizes ? modal.size : null, addons: modal.addons.slice(), qty: modal.qty });
    closeSheets();
    toast('اتضاف للسلة: ' + modal.item.name);
  };

  // ---------- السلة ----------
  function addToCart(line) {
    cart.push(line);
    saveCart();
    updateFab();
  }

  function updateFab() {
    const n = cart.reduce((s, l) => s + l.qty, 0);
    $('#cart-count').textContent = n;
    $('#cart-total').textContent = fmt(cartTotal());
    $('#cart-fab').classList.toggle('show', cart.length > 0);
  }

  function renderCart() {
    const el = $('#cart-lines');
    el.innerHTML = '';
    if (!cart.length) {
      el.innerHTML = '<div class="empty-note">السلة فاضية — ضيف حاجة من المنيو 😋</div>';
      $('#cart-sum-row').style.display = 'none';
      $('#go-checkout').disabled = true;
      return;
    }
    $('#cart-sum-row').style.display = '';
    $('#go-checkout').disabled = false;
    cart.forEach((l, i) => {
      const row = document.createElement('div');
      row.className = 'cart-line';
      row.innerHTML = `
        <div class="info">
          <b>${lineLabel(l)}</b>
          <small>${fmt(linePrice(l) / l.qty)} للقطعة</small>
        </div>
        <div class="qty-mini">
          <button type="button" data-a="m">−</button><span>${l.qty}</span><button type="button" data-a="p">+</button>
        </div>
        <div class="line-total">${fmt(linePrice(l))}</div>
        <button class="rm" type="button">🗑</button>`;
      row.querySelector('[data-a="m"]').onclick = () => { if (l.qty > 1) l.qty--; else cart.splice(i, 1); saveCart(); renderCart(); updateFab(); };
      row.querySelector('[data-a="p"]').onclick = () => { if (l.qty < 20) l.qty++; saveCart(); renderCart(); updateFab(); };
      row.querySelector('.rm').onclick = () => { cart.splice(i, 1); saveCart(); renderCart(); updateFab(); };
      el.appendChild(row);
    });
    $('#cart-sum').textContent = fmt(cartTotal());
  }

  // ---------- الشيتات ----------
  function openSheet(sel) {
    $('#overlay').classList.add('show');
    $(sel).classList.add('show');
  }
  function closeSheets() {
    $('#overlay').classList.remove('show');
    document.querySelectorAll('.sheet').forEach((s) => s.classList.remove('show'));
  }
  $('#overlay').onclick = closeSheets;
  $('#cart-fab').onclick = () => { renderCart(); openSheet('#cart-sheet'); };
  $('#go-checkout').onclick = () => {
    $('#co-total').textContent = fmt(cartTotal());
    closeSheets();
    openSheet('#checkout-sheet');
  };

  // ---------- تأكيد الطلب ----------
  function validPhone(p) {
    p = p.replace(/[^\d+]/g, '').replace(/^\+/, '');
    if (p.startsWith('0020')) p = p.slice(4);
    else if (p.startsWith('20') && p.length >= 12) p = p.slice(2);
    if (p.startsWith('0')) p = p.slice(1);
    return /^1[0125][0-9]{8}$/.test(p) ? p : null;
  }

  $('#co-submit').onclick = async () => {
    const err = $('#co-err');
    err.classList.remove('show');
    const name = $('#co-name').value.trim();
    const phone = validPhone($('#co-phone').value);
    const address = $('#co-address').value.trim();
    const notes = $('#co-notes').value.trim();
    const bad = (msg, el) => {
      err.textContent = msg; err.classList.add('show');
      if (el) el.classList.add('err');
      setTimeout(() => document.querySelectorAll('.field input, .field textarea').forEach((i) => i.classList.remove('err')), 2500);
    };
    if (!name) return bad('اكتب اسمك', $('#co-name'));
    if (!phone) return bad('رقم الموبايل مش صحيح — اكتب 11 رقم يبدأ بـ 01', $('#co-phone'));
    if (!address) return bad('اكتب العنوان بالتفصيل', $('#co-address'));
    if (!cart.length) return bad('السلة فاضية');

    const btn = $('#co-submit');
    btn.disabled = true;
    btn.textContent = 'جاري إرسال الطلب...';

    const payload = {
      items: cart.map((l) => ({ id: l.id, size: l.size, addons: l.addons, qty: l.qty })),
      customer: { name, phone, address, notes },
    };

    let result = null;
    try {
      const r = await fetch('api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error || 'server');
      }
      result = await r.json();
      setDemo(result.demo ? 'server' : false);
    } catch (e) {
      // الـ API مش متاح (استضافة ثابتة مثلًا) → وضع المعاينة المحلية
      if (e.message && e.message !== 'server' && e.message !== 'Failed to fetch') {
        btn.disabled = false; btn.textContent = 'أكد الطلب ✅';
        return bad(e.message);
      }
      setDemo('local');
      const id = 'CB-' + String(Math.floor(10000 + Math.random() * 90000));
      const order = {
        id, status: 'new', etaMinutes: null,
        lines: cart.map((l) => ({ qty: l.qty, label: lineLabel(l), total: linePrice(l), unit: linePrice(l) / l.qty, name: itemById[l.id].name })),
        total: cartTotal(),
        customer: { name, phone, address, notes },
        history: [{ status: 'new', at: new Date().toISOString() }],
        createdAt: new Date().toISOString(),
      };
      const all = JSON.parse(localStorage.getItem('cuba_orders') || '[]');
      all.unshift(order);
      localStorage.setItem('cuba_orders', JSON.stringify(all));
      result = { ok: true, id, demo: true };
    }

    rememberMyPhone(phone);
    btn.disabled = false;
    btn.textContent = 'أكد الطلب ✅';
    cart = [];
    saveCart();
    updateFab();
    closeSheets();
    $('#ok-id').textContent = 'رقم الطلب: ' + result.id;
    openSheet('#success-sheet');
    $('#ok-track').onclick = () => { closeSheets(); showTrack(phone); };
    $('#ok-again').onclick = () => { closeSheets(); location.hash = '#menu'; showMenu(); };
  };

  function rememberMyPhone(p) { localStorage.setItem('cuba_phone', p); }

  function setDemo(mode) {
    demoMode = !!mode;
    const b = $('#demo-banner');
    if (mode === 'server') {
      b.textContent = '⚠️ وضع تجريبي: الأوردرات محفوظة مؤقتًا لحد ما قاعدة البيانات تتربط من Vercel (خطوة واحدة في الـ README) — إيميل الإشعار شغال';
      b.style.display = '';
    } else if (mode === 'local') {
      b.textContent = '⚠️ وضع المعاينة: الطلبات بتتسجل على الجهاز ده بس ومفيش إيميل بيتبعت — النسخة الحية على Vercel فيها التنبيهات';
      b.style.display = '';
    } else {
      b.style.display = 'none';
    }
  }

  // ---------- المتابعة ----------
  const STATUS_TXT = {
    new: 'تم استلام الطلب',
    confirmed: 'تم التأكيد — جاري التحضير',
    out: 'خرج للتوصيل',
    delivered: 'تم التوصيل',
    cancelled: 'ملغي',
  };

  function showMenu() {
    $('#view-menu').style.display = '';
    $('#view-track').style.display = 'none';
    $('#nav-menu').classList.add('active');
    $('#nav-track').classList.remove('active');
  }
  function showTrack(phone) {
    $('#view-menu').style.display = 'none';
    $('#view-track').style.display = '';
    $('#nav-track').classList.add('active');
    $('#nav-menu').classList.remove('active');
    if (phone) {
      $('#track-phone').value = '0' + phone;
      doTrack();
    } else {
      const saved = localStorage.getItem('cuba_phone');
      if (saved) { $('#track-phone').value = '0' + saved; doTrack(); }
    }
    window.scrollTo(0, 0);
  }
  $('#nav-menu').onclick = (e) => { e.preventDefault(); location.hash = '#menu'; showMenu(); };
  $('#nav-track').onclick = (e) => { e.preventDefault(); location.hash = '#track'; showTrack(); };
  $('#track-go').onclick = doTrack;
  $('#track-phone').addEventListener('keydown', (e) => { if (e.key === 'Enter') doTrack(); });

  let trackTimer = null;
  async function doTrack() {
    const phone = validPhone($('#track-phone').value);
    const out = $('#track-results');
    if (!phone) { out.innerHTML = '<div class="form-err show">اكتب رقم موبايل صحيح (11 رقم يبدأ بـ 01)</div>'; return; }
    rememberMyPhone(phone);
    out.innerHTML = '<div class="empty-note">بندور على طلباتك...</div>';

    let orders = null;
    try {
      const r = await fetch('api/track?phone=' + encodeURIComponent(phone));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'server');
      orders = j.orders;
      setDemo(j.demo ? 'server' : false);
    } catch (e) {
      if (e.message && e.message !== 'server' && e.message !== 'Failed to fetch') {
        out.innerHTML = '<div class="form-err show">' + e.message + '</div>'; return;
      }
      setDemo('local');
      const all = JSON.parse(localStorage.getItem('cuba_orders') || '[]');
      orders = all.filter((o) => o.customer.phone === phone);
    }

    clearTimeout(trackTimer);
    renderOrders(out, orders);
    trackTimer = setTimeout(() => { if ($('#view-track').style.display !== 'none') doTrack(); }, 15000);
  }

  function renderOrders(out, orders) {
    if (!orders || !orders.length) {
      out.innerHTML = '<div class="empty-note">مفيش طلبات على الرقم ده لسه 🤔</div>';
      return;
    }
    out.innerHTML = '';
    orders.forEach((o) => {
      const card = document.createElement('div');
      card.className = 'order-card';
      const steps = ['new', 'confirmed', 'out', 'delivered'];
      const icons = { new: '📥', confirmed: '👨‍🍳', out: '🛵', delivered: '✅' };
      const cur = o.status === 'cancelled' ? -1 : steps.indexOf(o.status);
      let stepsHtml = '';
      if (o.status === 'cancelled') {
        stepsHtml = '<div class="form-err show">الطلب ده اتلغى — كلم المطعم للاستفسار</div>';
      } else {
        stepsHtml = '<div class="track-steps">' + steps.map((s, i) => {
          const cls = i < cur ? 'done' : (i === cur ? 'now' : 'future');
          const hist = (o.history || []).find((h) => h.status === s);
          const when = hist ? new Date(hist.at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '';
          return `<div class="step ${cls}">
            <div class="dot">${i < cur ? '✓' : icons[s]}</div>
            <div class="txt"><b>${STATUS_TXT[s]}</b><small>${when}</small></div>
          </div>`;
        }).join('') + '</div>';
        if (o.status === 'out' && o.etaMinutes) {
          const t = (o.history || []).filter((h) => h.status === 'out').pop();
          const etaAt = t ? new Date(new Date(t.at).getTime() + o.etaMinutes * 60000) : null;
          stepsHtml += `<div class="eta-chip">🛵 الوصول المتوقع: خلال ${o.etaMinutes} دقيقة${etaAt ? ' (حوالي ' + etaAt.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) + ')' : ''}</div>`;
        }
      }
      const lines = (o.lines || []).map((l) => `${l.qty} × ${l.label || l.name} — ${l.total} ${M.currency}`).join('<br>');
      card.innerHTML = `
        <div class="oc-head"><b>${o.id}</b><span class="status-pill ${o.status}">${STATUS_TXT[o.status] || o.status}</span></div>
        ${stepsHtml}
        <div class="lines" style="background:var(--card-2);border-radius:12px;padding:10px 13px;margin-top:12px;font-size:13px;font-weight:700;line-height:2">${lines}</div>
        <div class="total-row" style="display:flex;justify-content:space-between;font-weight:900"><span>الإجمالي (كاش عند الاستلام)</span><span style="color:var(--gold)">${o.total} ${M.currency}</span></div>
        <div style="font-size:12px;color:var(--ink-2);font-weight:600;margin-top:6px">التوصيل إلى: ${o.customer ? o.customer.address : ''}</div>`;
      out.appendChild(card);
    });
    const note = document.createElement('div');
    note.className = 'refresh-note';
    note.textContent = 'الصفحة بتتحدث لوحدها كل 15 ثانية';
    out.appendChild(note);
  }

  // ---------- تشغيل ----------
  renderCats();
  renderMenu();
  updateFab();
  if (location.hash === '#track') showTrack();
})();
