const http = require('http'); const fs = require('fs'); const path = require('path');
const SITE = process.env.SITE || path.join(__dirname, '../site');
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', gz: 'application/gzip', db: 'application/octet-stream' };
/** GitHub Pages처럼 /저장소이름/ 아래에서 연다. */
exports.serve = (port) => new Promise((ok) => { const s = http.createServer((q, r) => {
  const p = q.url.split('?')[0]; let f = p.startsWith('/nihongo/') ? path.join(SITE, p.slice(8)) : null; if (p === '/nihongo/') f = path.join(SITE, 'index.html');
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'text/plain', 'cache-control': 'max-age=600' }); return r.end(fs.readFileSync(f));
}).listen(port, () => ok(s)); });
exports.phone = async (browser, port, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 763 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1', ...opts });
  const p = await c.newPage(); p.setDefaultTimeout(9000);
  p.on('console', (m) => { if (m.type() === 'error' && !/youtube|ERR_/.test(m.text())) console.log('ERR', m.text().slice(0, 400)); }); p.on('pageerror', (e) => console.log('PAGEERR', (e.stack || e.message).slice(0, 400)));
  await p.goto(`http://localhost:${port}/nihongo/`); await p.waitForSelector('.landing, .board', { timeout: 20000 }); return p;
};
exports.start = async (p) => { await p.click('.ticket-radio:has([value=kana])'); await p.click('.start-form button'); await p.waitForSelector('#plan-form'); await p.click('#plan-form .btn-primary'); await p.waitForSelector('.board'); };
exports.go = async (p, u) => { await p.evaluate((u) => { const a = document.createElement('a'); a.href = u; a.id = 'jump'; document.querySelector('#main').append(a); a.click(); }, u); await p.waitForFunction(() => !document.getElementById('jump')); };
