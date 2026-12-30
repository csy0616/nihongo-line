/* 새 버전을 올렸을 때 기록을 지키며 바뀌는지 본다. node test/update.js [playwright 경로] */
const { chromium } = require(process.argv[2] || 'playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
fs.cpSync(path.join(__dirname, '../site'), dir, { recursive: true });
process.env.SITE = dir;
const L = require('./lib');

(async () => {
  await L.serve(4990);
  const b = await chromium.launch();
  const p = await L.phone(b, 4990, { serviceWorkers: 'allow' });
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await L.start(p);
  await L.go(p, '/wordbook');
  await p.click('.book li [aria-pressed]');
  await p.waitForTimeout(600);
  const change = (name, from, to) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to));
  };
  change('index.html', '<title>', '<title data-new="1">');
  change('sw.js', "'app-", "'app-2");
  await p.reload();
  await p.waitForSelector('#toast .btn', { timeout: 20000 });
  await p.click('#toast .btn');
  await p.waitForSelector('title[data-new]', { state: 'attached', timeout: 20000 });
  await p.waitForSelector('.board');
  await L.go(p, '/wordbook?set=star');
  console.log('새 버전으로 바뀜, 별표 단어', (await p.$$('.book li')).length);
  await b.close();
  process.exit();
})().catch((e) => { console.log('실패', e.message); process.exit(1); });
