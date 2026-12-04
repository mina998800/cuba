// POST /api/owner-login {email,password} أو {key} → جلسة موقتة (12 ساعة)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });

  if (!lib.ownerConfigured) {
    return lib.json(res, 503, { error: 'الدخول لسه متظبطش — ضيف OWNER_PASSWORD (أو OWNER_KEY) في Environment Variables على Vercel', code: 'owner-not-configured' });
  }
  if (!(await lib.rateLimitOk(lib.clientIp(req), 'login', 10))) {
    return lib.json(res, 429, { error: 'محاولات دخول كتير — جرب بعد 10 دقايق' });
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
  }

  if (body.key !== undefined && body.key !== '') {
    if (!lib.checkOwnerKey(body.key)) return lib.json(res, 401, { error: 'المفتاح غلط' });
    return lib.json(res, 200, { ok: true, token: lib.makeSession({ email: 'key', name: 'صاحب المطعم', role: 'owner' }) });
  }

  const acc = await lib.checkLogin(body.email, body.password);
  if (!acc) return lib.json(res, 401, { error: 'الإيميل أو كلمة السر غلط' });
  return lib.json(res, 200, { ok: true, token: lib.makeSession(acc), name: acc.name, role: acc.role, email: acc.email });
};
