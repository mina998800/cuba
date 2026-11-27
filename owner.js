/* Cuba Burger — لوحة صاحب المطعم */
(function () {
  'use strict';
  const M = window.CUBA_MENU;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const key = params.get('key') || '';
  const flashId = params.get('done') || '';

  const STATUS_TXT = {
    new: 'جديد 📥',
    confirmed: 'اتأكد — جاري التحضير 👨‍🍳',
    out: 'خرج للتوصيل 🛵',
    delivered: 'اتسلّم ✅',
    cancelled: 'ملغي ❌',
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove('show'), 2500);
  }

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
      o.start(); o.stop(ctx.currentTime + 0.7);
    } catch (e) { /* الصوت اختياري */ }
  }

  let lastIds = null;

  async function load() {
    const list = $('#list');
    let data = null;
    try {
      const r = await fetch('api/orders?key=' + encodeURIComponent(key));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'server');
      data = j;
    } catch (e) {
      if (e.message === 'غير مصرح') {
        list.innerHTML = '<div class="form-err show">اللينك ده غلط أو ناقصه كلمة السر. استخدم اللينك اللي بيوصلك في إيميل الأوردرات.</div>';
        return;
      }
      // وضع المعاينة المحلية: نقرأ من نفس الجهاز
      $('#demo-banner').textContent = '⚠️ وضع المعاينة: بتشوف أوردرات الجهاز ده بس — النسخة الحية بتشوف كل الأجهزة';
      $('#demo-banner').style.display = '';
      data = { orders: JSON.parse(localStorage.getItem('cuba_orders') || '[]'), demo: true };
    }

    if (data.demo) {
      $('#demo-banner').textContent = '⚠️ وضع تجريبي: الأوردرات محفوظة مؤقتًا — قاعدة البيانات الدائمة خطوتها في الـ README';
      $('#demo-banner').style.display = '';
    }

    const orders = data.orders || [];
    const ids = orders.map((o) => o.id + ':' + o.status).join(',');
    if (lastIds !== null && ids !== lastIds && orders.some((o) => o.status === 'new')) beep();
    lastIds = ids;

    if (!orders.length) {
      list.innerHTML = '<div class="empty-note">لسه مفيش أوردرات — أول ما عميل يطلب هيظهر هنا فورًا 🔔</div>';
      return;
    }

    list.innerHTML = '';
    orders.forEach((o) => {
      const card = document.createElement('div');
      card.className = 'owner-order' + (o.id === flashId ? ' flash' : '');
      const lines = (o.lines || []).map((l) => `${l.qty} × ${l.label || l.name} — ${l.total} ${M.currency}`).join('<br>');
      const when = new Date(o.createdAt).toLocaleString('ar-EG', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' });

      let actions = '';
      if (o.status === 'new') {
        actions = `<div class="owner-actions">
          <button class="btn-confirm" data-s="confirmed">✅ تأكيد الطلب</button>
          <button class="btn-cancel" data-s="cancelled">إلغاء</button>
        </div>`;
      } else if (o.status === 'confirmed') {
        actions = `<div class="eta-row"><input type="number" min="5" max="120" value="30" id="eta-${o.id}"><span>دقيقة للتوصيل</span></div>
          <div class="owner-actions">
            <button class="btn-out" data-s="out">🛵 خرج للتوصيل</button>
            <button class="btn-cancel" data-s="cancelled">إلغاء</button>
          </div>`;
      } else if (o.status === 'out') {
        actions = `<div class="owner-actions">
          <button class="btn-deliver" data-s="delivered">✅ تم التوصيل</button>
        </div>`;
      }

      card.innerHTML = `
        <div class="oo-head"><b>${o.id}</b><span class="status-pill ${o.status}">${STATUS_TXT[o.status] || o.status}</span></div>
        <div class="kv">
          👤 <b>${o.customer.name}</b> — <a href="tel:0${o.customer.phone}" style="color:var(--gold);font-weight:800">0${o.customer.phone}</a><br>
          📍 ${o.customer.address}<br>
          ${o.customer.notes ? '📝 ' + o.customer.notes + '<br>' : ''}
          🕐 ${when}${o.etaMinutes && o.status === 'out' ? ' — التوصيل خلال ' + o.etaMinutes + ' دقيقة' : ''}
        </div>
        <div class="lines">${lines}</div>
        <div class="total-row"><span>الإجمالي (كاش)</span><span>${o.total} ${M.currency}</span></div>
        ${actions}`;

      card.querySelectorAll('button[data-s]').forEach((b) => {
        b.onclick = () => setStatus(o.id, b.dataset.s);
      });
      list.appendChild(card);
    });
  }

  async function setStatus(id, status) {
    let eta = null;
    if (status === 'out') {
      const inp = document.getElementById('eta-' + id);
      eta = inp ? parseInt(inp.value, 10) || 30 : 30;
    }
    try {
      const r = await fetch('api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, id, status, etaMinutes: eta }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'server');
      toast(status === 'confirmed' ? 'اتأكد ✅ العميل هيشوف إن الطلب بيتحضر' : status === 'out' ? '🛵 اتسجل إنه خرج للتوصيل' : 'اتحدثت الحالة');
    } catch (e) {
      // وضع المعاينة المحلية
      const all = JSON.parse(localStorage.getItem('cuba_orders') || '[]');
      const o = all.find((x) => x.id === id);
      if (o) {
        o.status = status;
        if (status === 'out') o.etaMinutes = eta || 30;
        o.history = o.history || [];
        o.history.push({ status, at: new Date().toISOString() });
        localStorage.setItem('cuba_orders', JSON.stringify(all));
        toast('اتحدثت الحالة (معاينة محلية)');
      }
    }
    load();
  }

  if (!key) {
    $('#list').innerHTML = '<div class="form-err show">افتح اللوحة من اللينك اللي فيه كلمة السر (بيوصلك في إيميل كل أوردر).</div>';
  } else {
    load();
    setInterval(load, 10000);
  }
})();
