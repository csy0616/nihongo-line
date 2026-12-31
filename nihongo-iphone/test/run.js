/* 휴대폰과 태블릿 크기의 화면에서 눌러 보는 시험. node test/run.js [playwright 경로] [작업 이름,...] */
const { chromium } = require(process.argv[2] || 'playwright'); const fs = require('fs'); const L = require('./lib');
const PORT = 4100 + Math.floor(Math.random() * 800); const SHOT = process.env.SHOT || '/tmp/phone';
const plain = (p, s) => p.$$eval(s, (e) => e.map((x) => { const c = x.cloneNode(true); c.querySelectorAll('rt,.ko-sound').forEach((r) => r.remove()); return c.textContent; }));
/** 답을 모르면 하나 고르고, 다시 나오면 배운 답을 고른다. */
async function solve(p, url, max = 140) {
  await L.go(p, url); await p.waitForSelector('#quiz'); const seen = {}; let n = 0;
  while (n < max) {
    await p.waitForSelector('.lesson-card,.answer:enabled,.tile:enabled,.result'); if (await p.$('.result')) break; if (await p.$('.lesson-card')) { await p.click('.quiz-foot .btn'); await p.waitForTimeout(30); continue; } n += 1;
    const k = await p.innerText('.stage'); const key = k.slice(0, 400);
    if (await p.$('.tiles')) {
      const tx = await plain(p, '.tiles .tile'); const nn = (x) => x.replace(/[。、？！\s「」]/g, ''); let ord = tx.map((_, i) => i); const id = [...tx].sort().join('|');
      for (const known of seen[id] || []) { const g = nn(known); const rec = (at, u) => { if (u.length === tx.length) return u; for (let i = 0; i < tx.length; i += 1) if (!u.includes(i) && g.startsWith(nn(tx[i]), at)) { const r = rec(at + nn(tx[i]).length, [...u, i]); if (r) return r; } return null; }; ord = rec(0, []) || ord; } // 가나 쓰기는 후리가나가 답이다
      const ts = await p.$$('.tiles .tile'); for (const i of ord) await ts[i].click();
      await p.click('#check'); if (/mode=(test|exam)/.test(url)) { await p.waitForTimeout(150); continue; } await p.waitForSelector('.feedback'); seen[id] = [...await plain(p, '.feedback-title'), ...await p.$$eval('.feedback-title', (e) => e.map((x) => { const c = x.cloneNode(true); c.querySelectorAll('ruby').forEach((r) => r.replaceWith(r.querySelector('rt').textContent)); return c.textContent; }))];
    } else {
      await (await p.$$('.answer'))[seen[key] ? seen[key][n % seen[key].length] : 0].click(); await p.waitForSelector('.feedback,.result,.answer:enabled,.tile:enabled');
      if (await p.$('.answer.is-right')) { const at = await p.$$eval('.answer', (a) => a.findIndex((x) => x.classList.contains('is-right'))); seen[key] = [...new Set([...(seen[key] || []), at])]; } // 소리만 나오는 문제는 글자가 똑같아서 답이 여럿일 수 있다
    }
    const next = await p.$('.feedback > .btn'); if (next) await next.click();
  }
  const done = await p.$('.result'); return `${url} ${n}문제 ${done ? (await p.innerText('.result')).slice(0, 70).replace(/\n+/g, ' | ') : '끝나지 않음'}`;
}
const LYRICS = fs.readFileSync(`${__dirname}/../site/screens.js`, 'utf8').match(/lyrics: `([^`]+)`/)[1];
const jobs = {
  // 카드를 끝까지 넘기면 배웠다고 남고, 바로 퀴즈로 튀지 않는다
  async learn(b) {
    const p = await L.phone(b, PORT); await L.start(p); const out = [];
    for (const u of ['/kanji/step/1/chars', '/kanji/step/30/kun', '/kanji/step/60/on', '/kanji/step/90/sentence', '/kanji/step/214/chars', '/grammar/te/learn', '/learn/1/kana', '/learn/3/word', '/learn/40/kanji', '/learn/5/sentence', '/words/5-1', '/words/1-20']) {
      await L.go(p, u); let n = 0; let bad = '';
      while (await p.isVisible('#learn-nav')) { n += 1; const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 390 || !(await p.innerText('#card')).trim() || !(await p.$('#card .ko-sound')) && !u.endsWith('kana')) bad += ` ${n}번 카드 ${w}`; if (n === 1) await p.screenshot({ path: `${SHOT}-learn-${out.length}.png` }); await p.click('#next'); }
      await p.waitForFunction(() => /경험치/.test(document.querySelector('#card').innerText)); out.push(`${u} ${n}장${bad}`);
    }
        await L.go(p, '/kanji/人'); const shown = () => p.$$eval('.ko-sound', (e) => e.filter((x) => x.offsetParent).length); const on = await shown(); await p.click('.site-nav .dropdown-toggle, .dropdown-toggle'); await p.click('.dropdown-menu.show [data-level=hard]'); out.push(`한글 발음 ${on} / 끄면 ${await shown()}`);
    return out.join('\n   ');
  },
  // 모든 화면을 돌며 깨진 링크, 넘치는 화면, 오류를 찾는다
  async walk(b, part, parts) {
    const p = await L.phone(b, PORT); await L.start(p); const seen = new Set(['/home']); const queue = ['/home']; const count = {}; const bad = []; let n = 0; const t0 = Date.now();
    ['/kanji/hot', '/kanji/hot?level=1', '/jlpt', '/jlpt?level=1', '/notes', '/songs/lemon', '/songs/lemon/learn/grammar/1', '/kanji', '/kanji/step/1', '/kanji/step/214', '/grammar/easy', '/talk/answer', '/songs', '/settings', '/library/kanji?level=1', '/library/word?q=%E9%9B%A8', '/library/grammar', '/wordbook?type=grammar&group=star', '/wordbook?type=kanji&group=grade-9', '/stats', '/stamps', '/write', '/words/1-3', '/chant/40', '/games/shiritori', '/conjugate', '/write/char/%E6%A3%AE', '/write/day/2?type=kana', '/learn/3/kanji', '/kanji/step/5/chars', '/plan', '/day/269', '/library/phrase', '/library/proverb', '/library/usage', '/library/kana', '/games/play/boss?deck=reading1'].forEach((u) => { seen.add(u); queue.push(u); });
    const kind = (u) => u.split('?')[0].split('/').slice(1, 3).map((x) => x.replace(/\d+/g, 'N')).join('/');
    while (queue.length && Date.now() - t0 < 42000) {
      const u = queue.shift(); n += 1; await L.go(p, u);
      const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth, err: /운행 안내/.test(document.title) && document.querySelector('main').innerText.slice(0, 80), img: [...document.querySelectorAll('img')].filter((i) => !i.src.startsWith('blob:')).map((i) => i.getAttribute('src')), links: [...document.querySelectorAll('main a[href^="/"]')].map((a) => a.getAttribute('href')) }));
      if (r.over > 391 || r.err || r.img.length) bad.push([u, r.over, r.err, r.img.slice(0, 2)]);
      for (const l of r.links) { const h = l.split('#')[0]; if (seen.has(h)) continue; const k = kind(h); count[k] = (count[k] || 0) + 1; if (count[k] > 14) continue; if (count[k] % parts !== part) continue; seen.add(h); queue.push(h); }
    }
    return `화면 ${n}개, 문제 ${JSON.stringify(bad.slice(0, 8))}`;
  },
  walk1: (b) => jobs.walk(b, 0, 2), walk2: (b) => jobs.walk(b, 1, 2),
  async quiz1(b) { const p = await L.phone(b, PORT); await L.start(p); const out = []; for (const u of ['/quiz?mode=lesson&day=2&segment=word', '/quiz?mode=set&source=dojo:1:kun', '/quiz?mode=set&source=easy:tense', '/quiz?mode=set&source=topic:te']) out.push(await solve(p, u)); await L.go(p, '/home'); out.push((await p.innerText('.board-foot')).replace(/\n/g, ' ')); return out.join('\n   '); },
  async quiz2(b) { const p = await L.phone(b, PORT); await L.start(p); const out = []; for (const u of ['/quiz?mode=test', '/quiz?mode=set&source=song:lemon', '/quiz?mode=set&source=reading:4', '/quiz?mode=set&source=char:%E9%96%8B', '/quiz?mode=set&source=spartan']) out.push(await solve(p, u)); await L.go(p, '/stats'); await p.screenshot({ path: `${SHOT}-stats.png` }); return out.join('\n   '); },
  async song(b) {
    const p = await L.phone(b, PORT); await L.start(p); await L.go(p, '/songs'); await p.click('#sample'); const t = Date.now(); await p.click('.song-form .btn-primary'); await p.waitForSelector('#lyric-lines', { timeout: 40000 }); const first = Date.now() - t;
    await p.screenshot({ path: `${SHOT}-song.png`, fullPage: true }); const mine = await p.evaluate(() => [...document.querySelectorAll('a[href*="/sing"]')][0].getAttribute('href'));
    await L.go(p, mine); await p.waitForSelector('.sing-lines li'); await p.screenshot({ path: `${SHOT}-sing.png` }); for (let i = 0; i < 3; i += 1) { await p.click('#tools .btn-primary'); await p.waitForTimeout(300); } const sang = await p.innerText('#help');
    const q = await solve(p, `/quiz?mode=set&source=mysong:${mine.match(/\d+/)[0]}`);
    // 앱에 있는 노래에 가사 넣기
    await L.go(p, '/songs/lemon'); await p.fill('textarea[name=lyrics]', LYRICS); await p.evaluate(() => document.querySelector('textarea[name=lyrics]').form.requestSubmit()); await p.waitForSelector('#lyric-lines'); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('.board'); await L.go(p, '/songs/lemon'); const t2 = Date.now(); await p.waitForSelector('#lyric-lines'); return `첫 분석 ${first}ms, 다시 열기 ${Date.now() - t2}ms, ${sang}\n   ${q}`;
  },
  // 3.4.0에서 더한 것: 이어지는 수업, 복습 노트, JLPT, 노래 배우기, 예전 백업
  async v34(b) {
    const p = await L.phone(b, PORT); await L.start(p); const out = []; const tabs = async () => (await p.innerText('.note-tabs')).replace(/\n/g, ' ');
    await L.go(p, '/kanji'); await p.click('.go-big'); await p.waitForSelector('.lesson-card'); const first = await p.evaluate(() => location.hash || location.href); out.push(`수업 ${first}`); out.push(await solve(p, '/quiz?mode=set&source=path:1:1')); await p.click('#go-next'); await p.waitForSelector('.lesson-card');
    for (const u of ['/quiz?mode=set&source=hot:n4:1', '/quiz?mode=set&source=hot:n2:test', '/quiz?mode=set&source=jlpt:4:reading', '/quiz?mode=set&source=jlpt:3:listening', '/quiz?mode=exam&source=jlpt:5:full', '/quiz?mode=set&source=song:lemon:kanji:1', '/quiz?mode=set&source=drill:n4:spell']) out.push(await solve(p, u));
    await L.go(p, '/jlpt?level=5'); await p.waitForSelector('.exam-bar'); await L.go(p, '/notes'); const before = await tabs(); await p.fill('.note-memo textarea', '다시 보기').catch(async () => { await p.click('.note-memo summary'); await p.fill('.note-memo textarea', '다시 보기'); }); await p.press('.note-memo textarea', 'Tab'); await p.waitForTimeout(700);
    await p.reload(); await p.waitForSelector('.board'); await L.go(p, '/notes'); await p.waitForSelector('.note-tabs'); out.push(`노트 ${before} / 다시 열면 ${await tabs()} / 메모 ${await p.evaluate(() => [...document.querySelectorAll('.note-memo textarea')].some((t) => t.value === '다시 보기'))}`); await p.click('#again'); await p.waitForSelector('.answer,.tile');
    const old = await p.evaluate(async () => { const f = JSON.parse(await (await Phone.makeBackup()).text()); const n = f.tables.notes.length; delete f.tables.notes; return [n, JSON.stringify(f)]; });
    await L.go(p, '/settings'); await p.setInputFiles('#import', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(old[1]) }); await p.waitForSelector('#import-ask:not([hidden])'); await p.click('#import-yes'); await p.waitForSelector('.board'); await L.go(p, '/notes'); await p.waitForSelector('.note-tabs'); out.push(`백업 속 노트 ${old[0]}개, 노트가 없던 백업을 넣으면 ${await tabs()}`);
    return out.join('\n   ');
  },
  async answer(b) { const p = await L.phone(b, PORT); await L.start(p); await L.go(p, '/talk/answer/today'); let n = 0; let typed = ''; while (n < 60 && !(await p.$('#answer .result'))) { n += 1; await p.waitForSelector('#answer .answer:enabled,#answer .result-actions,#answer .result'); if (await p.$('#answer .result')) break; const mic = await p.$('.dictate input'); if (mic && !typed) { await mic.fill('はい、元気です'); typed = await p.innerText('.heard-text'); await p.screenshot({ path: `${SHOT}-answer.png` }); } if (await p.$('#answer .result-actions')) await p.click('#answer .result-actions .btn-primary'); else for (let k = 0; k < 4 && !(await p.$('#answer .feedback')); k += 1) { await p.click('#answer .answer:enabled'); await p.waitForTimeout(60); } await p.click('text=다음 질문'); } return `${n}번 답함, 쓰기: ${typed}, ${(await p.innerText('.result h2'))}`; },
  async game(b) {
    const p = await L.phone(b, PORT); await L.start(p); const out = [];
    for (const u of ['/games/stage/hira/1', '/games/play/match?deck=kun5', '/games/play/match?deck=dojo:12']) { await L.go(p, u); const cards = await p.evaluate(() => App.data().cards); await p.click('.game-intro .btn-primary'); for (let t = 0; t < 200 && !(await p.$('.result')); t += 1) { const bs = await p.$$('.match-board button:enabled'); const tx = await plain(p, '.match-board button:enabled'); const c = cards.find((x) => tx.includes(x.front) && tx.includes(x.answer)); if (!c) { await p.waitForTimeout(100); continue; } await bs[tx.indexOf(c.front)].click(); await bs[tx.indexOf(c.answer)].click(); if (t === 2) await p.screenshot({ path: `${SHOT}-match.png` }); } out.push((await p.innerText('.result')).slice(0, 70).replace(/\n+/g, ' | ')); }
    for (const g of ['rain', 'mole', 'memory', 'speed', 'boss']) { await L.go(p, `/games/play/${g}?deck=kanji5`); await p.click('.game-intro .btn-primary'); await p.waitForTimeout(900); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) out.push(`${g} 넘침`); await p.screenshot({ path: `${SHOT}-${g}.png` }); }
    return out.join('\n   ');
  },
  async back(b) {
    // 뒤로 가기, 백업과 복원, 두 곳에서 열기
    const p = await L.phone(b, PORT, { acceptDownloads: true }); await L.start(p); await solve(p, '/quiz?mode=lesson&day=1&segment=word'); await L.go(p, '/kanji'); await L.go(p, '/kanji/step/3'); await p.goBack(); await p.waitForSelector('.dan-list'); const xp = await p.evaluate(async () => (await App.post('/api/games', { game: 'match', won: true, score: 0, results: [] }).catch((e) => e.message), document.querySelector('.me-button').textContent));
    await L.go(p, '/wordbook'); await p.click('.book li [aria-pressed]'); await L.go(p, '/settings'); await p.waitForTimeout(300); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); await d.saveAs('/tmp/backup.json'); const file = JSON.parse(fs.readFileSync('/tmp/backup.json')); const before = [file.tables.reviews.length, file.tables.bookmarks.length, file.tables.users[0].xp];
    await p.click('#wipe'); await p.click('#wipe-yes'); await p.waitForSelector('.landing'); await L.start(p); await L.go(p, '/settings'); await p.setInputFiles('#import', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.waitForSelector('#toast:not([hidden])'); const refuse = await p.innerText('#toast');
    await p.setInputFiles('#import', '/tmp/backup.json'); await p.waitForSelector('#import-ask:not([hidden])'); await p.screenshot({ path: `${SHOT}-settings.png`, fullPage: true }); await p.click('#import-yes'); await p.waitForSelector('.board'); await L.go(p, '/settings'); await p.waitForTimeout(300); const after = await p.evaluate(async () => { const t = JSON.parse(await (await Phone.makeBackup()).text()).tables; return [t.reviews.length, t.bookmarks.length, t.users[0].xp]; });
    await p.setInputFiles('#personal', '/home/user/nihongo-line/data/personal/words-1700.json').catch(() => {}); await p.waitForSelector('.board', { timeout: 9000 }).catch(() => {}); await L.go(p, '/library/word?deck=personal'); const mine = (await p.$$('main tbody tr, main .kanji-card')).length;
    const q = await p.context().newPage(); await q.goto(`http://localhost:${PORT}/nihongo/`); await q.waitForSelector('.board'); await p.waitForSelector('text=다른 창에서'); return `${xp} / 백업 ${before} 복원 ${after} / 잘못된 파일: ${refuse} / 내 단어 ${mine}`;
  },
  // 안드로이드 폰과 태블릿, 아이패드에서 화면이 넘치지 않고, 설치 안내와 마이크가 기기에 맞게 나온다
  async devices(b) {
    const PAD = { userAgent: 'Mozilla/5.0 (iPad; CPU OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1' };
    const droid = (model) => ({ userAgent: `Mozilla/5.0 (Linux; Android 16; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36` });
    const list = [['안드로이드 폰', 412, 839, droid('Pixel 9')], ['작은 안드로이드 폰', 360, 640, droid('SM-A155N')], ['눕힌 안드로이드 폰', 863, 360, droid('Pixel 9')], ['안드로이드 태블릿', 800, 1205, droid('SM-X510')], ['눕힌 안드로이드 태블릿', 1280, 725, droid('SM-X510')], ['아이패드', 834, 1194, PAD], ['눕힌 아이패드', 1194, 834, PAD], ['아이패드 반쪽 창', 507, 1110, PAD]];
    const visit = async ([name, width, height, agent]) => {
      const p = await L.phone(b, PORT, { viewport: { width, height }, ...agent }); await L.start(p); const bad = [];
      const fits = async (what, s) => { const cut = await p.$$eval(s, (els) => !els.length || els.some((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.top < 0; })); if (cut) bad.push(`${what} 잘림`); };
      for (const u of ['/home', '/kanji', '/kanji/step/1/chars', '/grammar/easy', '/wordbook', '/games', '/songs/lemon', '/jlpt', '/plan', '/settings']) { await L.go(p, u); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(`${u} 넘침`); }
      const guide = (await p.innerText('#install')).match(/Safari|Chrome/)[0]; const android = agent !== PAD; if (guide !== (android ? 'Chrome' : 'Safari')) bad.push(`설치 안내가 ${guide}`);
      await p.screenshot({ path: `${SHOT}-${width}-settings.png`, fullPage: true });
      await L.go(p, '/write/char/%E6%A3%AE'); await p.click('.trace-actions .btn-primary'); await fits('쓰는 칸', '.stroke-board'); await fits('쓰기 단추', '.trace-actions .btn'); await p.screenshot({ path: `${SHOT}-${width}-write.png` });
      for (const [g, s] of [['rain', '.rain-controls .answer'], ['memory', '.flip'], ['boss', '.answer']]) { await L.go(p, `/games/play/${g}?deck=kanji5`); await p.click('.game-intro .btn-primary'); await p.waitForSelector(s); await fits(g, s); await p.screenshot({ path: `${SHOT}-${width}-${g}.png` }); }
      await p.context().close(); return `${name} ${bad.join(', ') || '문제 없음'}`;
    };
    // 말하기: 안드로이드는 단추, 아이패드는 키보드의 마이크
    const speak = async (agent) => {
      const p = await L.phone(b, PORT, { viewport: { width: 800, height: 1100 }, ...agent }); await p.evaluate(() => { window.SpeechRecognition = class { start() { setTimeout(() => { this.onresult({ results: [[{ transcript: 'はい、元気です' }]] }); this.onend(); }, 50); } abort() {} }; });
      await L.start(p); await L.go(p, '/talk/answer/today');
      await p.evaluate(async () => { for (const q of App.data().questions) for (const stage of [1, 2]) await App.post('/api/answers', { id: q.id, stage, ok: true }); }); // 말하는 단계까지 올린다
      await L.go(p, '/talk/answer'); await L.go(p, '/talk/answer/today'); await p.waitForSelector('.dictate');
      const button = await p.$('button:text("마이크로 말하기")'); if (!button) return '키보드'; await button.click(); await p.screenshot({ path: `${SHOT}-speak.png` }); await p.waitForFunction(() => document.querySelector('.heard-text').textContent); return `단추, ${await p.inputValue('.dictate input')}`;
    };
    // 펜으로 쓸 때 손바닥이 닿아도 획이 끊기거나 섞이지 않는다
    const pencil = async () => {
      const p = await L.phone(b, PORT, { viewport: { width: 834, height: 1194 }, ...PAD }); await L.start(p); await L.go(p, '/write/char/%E4%B8%80'); await p.click('.trace-actions .btn-primary');
      return p.evaluate(() => {
        const n = document.querySelector('.is-writing'); n.setPointerCapture = () => {}; const r = n.getBoundingClientRect(); const send = (type, pointerType, pointerId, x, y) => n.dispatchEvent(new PointerEvent(type, { pointerType, pointerId, clientX: r.left + (x / 109) * r.width, clientY: r.top + (y / 109) * r.height, bubbles: true, cancelable: true }));
        send('pointerdown', 'touch', 5, 80, 95); send('pointerdown', 'pen', 9, 12, 55); for (let x = 14; x < 98; x += 4) { send('pointermove', 'touch', 5, 80, 96); send('pointermove', 'pen', 9, x, 54); } send('pointerup', 'touch', 5, 80, 96); send('pointerup', 'pen', 9, 97, 53);
        return document.querySelector('.trace-message').textContent;
      });
    };
    const [screens, android, pad, pen] = await Promise.all([Promise.all(list.map(visit)), speak(droid('SM-X510')), speak(PAD), pencil()]);
    return [...screens, `말하기: 안드로이드 ${android} / 아이패드 ${pad}`, `펜과 손바닥: ${pen}`].join('\n   ');
  },
  async offline(b) {
    const p = await L.phone(b, PORT, { serviceWorkers: 'allow' }); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }); await L.start(p); await L.go(p, '/settings'); await p.waitForSelector('#offline-dict.is-ok', { timeout: 30000 }); await p.waitForTimeout(600); await server.close(); server.closeAllConnections(); await p.context().setOffline(true);
    await p.reload(); await p.waitForSelector('.board'); await L.go(p, '/songs'); await p.click('#sample'); await p.click('.song-form .btn-primary'); await p.waitForSelector('#lyric-lines', { timeout: 30000 }); return '인터넷을 끊고 다시 열어 새 가사까지 분석함';
  },
};
let server;
(async () => { server = await L.serve(PORT); const b = await chromium.launch(); const only = (process.argv[3] || 'walk1,walk2,quiz1,quiz2,song,answer,game,back,learn,v34,devices').split(','); await Promise.all(only.map(async (n) => { const t = Date.now(); try { const r = await jobs[n](b); console.log(`[${n}] ${((Date.now() - t) / 1000).toFixed(0)}초 ${r}`); } catch (e) { console.log(`[${n}] 실패 ${e.message.slice(0, 500)}`); } })); await b.close(); process.exit(); })();
