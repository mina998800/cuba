// POST /api/test-email + Bearer token → يبعت إيميل تجريبي لصاحب المطعم ويقول له النتيجة
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });
  if (!lib.requireOwner(req, res)) return;
  if (!(await lib.rateLimitOk(lib.clientIp(req), 'testmail', 5))) {
    return lib.json(res, 429, { error: 'جربت كتير — استنى شوية' });
  }

  const r = await lib.sendTestEmail(lib.baseUrlOf(req));
  if (r.ok) return lib.json(res, 200, { ok: true, to: lib.OWNER_EMAIL });
  if (r.skipped === 'not-configured') {
    return lib.json(res, 400, { ok: false, error: 'EMAILJS_SERVICE_ID / EMAILJS_TEMPLATE_ID / EMAILJS_PUBLIC_KEY مش متظبطين في Vercel' });
  }
  if (r.skipped === 'disabled') {
    return lib.json(res, 200, { ok: false, error: 'الإرسال متوقف (CUBA_NO_EMAIL=1)' });
  }
  return lib.json(res, 502, {
    ok: false,
    error: 'EmailJS رفض الإرسال',
    status: r.status || 0,
    detail: String(r.response || r.error || '').slice(0, 300),
  });
};
