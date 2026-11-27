// سيرفر محلي للتجربة بس: node dev-server.js ثم افتح http://localhost:3456
// بيقلد Vercel: بيخدم الملفات الثابتة وبيشغل دوال api/ بنفس الشكل
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const STATIC = fs.existsSync(path.join(ROOT, 'dist', 'index.html')) ? path.join(ROOT, 'dist') : ROOT;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/api/')) {
    const name = u.pathname.replace('/api/', '').replace(/\/$/, '');
    try {
      const handler = require('./api/' + name + '.js');
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', async () => {
        req.query = Object.fromEntries(u.searchParams);
        req.body = body;
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        try { await handler(req, res); } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: String(e && e.message || e) })); }
      });
    } catch (e) {
      res.statusCode = 404; res.end(JSON.stringify({ error: 'not found' }));
    }
    return;
  }
  let p = path.join(STATIC, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!p.startsWith(STATIC)) { res.statusCode = 403; return res.end(); }
  fs.readFile(p, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', MIME[path.extname(p)] || 'application/octet-stream');
    res.end(data);
  });
});
server.listen(3456, () => console.log('http://localhost:3456'));
