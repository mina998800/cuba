// POST /api/owner-login {key} → جلسة مؤقتة لصاحب المطعم (توكن موقّع، صالح 12 ساعة)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });

  if (!lib.ownerConfigured) {
    return lib.json(res, 503, { error: 'مفتاح صاحب المطعم لسه متظبطش — ضيف OWNER_KEY في Environment Variables على Vercel', code: 'owner-not-configured' });
  }
  if (!(await lib.rateLimitOk(lib.clientIp(req), 'login', 10))) {
    return lib.json(res, 429, { error: 'محاولات دخول كتير — جرب بعد 10 دقايق' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (!lib.checkOwnerKey(body.key)) return lib.json(res, 401, { error: 'مفتاح الإدارة غلط' });

  return lib.json(res, 200, { ok: true, token: lib.makeSession(), ownerEmail: lib.OWNER_EMAIL });
};
