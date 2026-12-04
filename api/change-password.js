// POST /api/change-password {current, next} → الأونر يغير باسورد حسابه (بيتخزن مشفر في Supabase)
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });
  const session = lib.requireOwner(req, res);
  if (!session) return;
  if (!lib.hasSupabase) return lib.json(res, 501, { error: 'تغيير الباسورد محتاج قاعدة Supabase متربطة' });
  if (!session.email || session.email === 'key') return lib.json(res, 400, { error: 'ادخل بالإيميل والباسورد الأول عشان تغير الباسورد' });
  if (!(await lib.rateLimitOk(lib.clientIp(req), 'pwchange', 10))) return lib.json(res, 429, { error: 'محاولات كتير — جرب بعد شوية' });

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch (e) {
    return lib.json(res, 400, { error: 'بيانات مش مفهومة' });
  }
  const next = String(body.next || '');
  if (next.length < 8) return lib.json(res, 400, { error: 'الباسورد الجديد لازم 8 حروف على الأقل' });
  if (next.length > 100) return lib.json(res, 400, { error: 'الباسورد طويل قوي' });
  const ok = await lib.checkLogin(session.email, String(body.current || ''));
  if (!ok) return lib.json(res, 401, { error: 'الباسورد الحالي غلط' });
  await lib.setPasswordOverride(session.email, next);
  return lib.json(res, 200, { ok: true });
};
