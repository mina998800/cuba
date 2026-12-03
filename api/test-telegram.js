// POST /api/test-telegram + Bearer token → رسالة تجريبية على تليجرام
const lib = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return lib.json(res, 405, { error: 'method not allowed' });
  if (!lib.requireOwner(req, res)) return;
  if (!(await lib.rateLimitOk(lib.clientIp(req), 'testtg', 5))) {
    return lib.json(res, 429, { error: 'جربت كتير — استنى شوية' });
  }
  const r = await lib.sendTelegramTest();
  if (r.ok) return lib.json(res, 200, { ok: true });
  if (r.skipped === 'not-configured') {
    return lib.json(res, 400, { ok: false, error: 'TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID مش متظبطين في Vercel' });
  }
  if (r.skipped === 'disabled') return lib.json(res, 200, { ok: false, error: 'الإرسال متوقف (CUBA_NO_TELEGRAM=1)' });
  return lib.json(res, 502, { ok: false, error: 'تليجرام رفض الرسالة', status: r.status || 0, detail: String(r.response || r.error || '').slice(0, 300) });
};
