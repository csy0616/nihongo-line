/* 원래 앱(nihongo-line)의 코드와 자료로 서버 없이 폰과 태블릿에서 도는 판을 만든다.
   node build.js [원래 앱 폴더]  →  site/ 폴더. 원래 앱의 파일은 읽기만 하고 고치지 않는다. */
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const esbuild = require('esbuild'); const initSqlJs = require('sql.js');

const HERE = __dirname; const APP = fs.realpathSync(path.resolve(process.argv[2] || path.join(HERE, '..', 'nihongo-line'))); const OUT = path.join(HERE, 'site');
if (!fs.existsSync(path.join(APP, 'node_modules/ejs'))) { console.error('nihongo-line 폴더에서 npm install을 먼저 실행해 주세요.'); process.exit(1); }
const ejs = require(path.join(APP, 'node_modules/ejs'));
const { version } = require('./package.json');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/\r\n/g, '\n'); // 윈도우에서 받은 파일은 줄바꿈이 다르다
/** 바꿀 곳이 원래 코드에 꼭 한 번 있는지 확인하고 바꾼다. 원래 앱이 달라지면 여기서 멈춘다. */
const swap = (text, pairs, name) => pairs.reduce((t, [a, b]) => { if (t.split(a).length !== 2) throw new Error(`${name}에서 바꿀 곳을 찾지 못했어요: ${a}`); return t.replace(a, () => b); }, text);

/* 1. 화면 틀 */
function views() {
  const out = {};
  const own = path.join(HERE, 'views');
  const nav = (t) => {
    const from = t.indexOf('<% if (me.is_guest) { %>'); const to = t.indexOf('<% } %>', t.indexOf('action="/logout"')) + '<% } %>'.length;
    if (from < 0 || to < from) throw new Error('nav.ejs의 로그인 메뉴를 찾지 못했어요');
    return swap(t.slice(0, from) + '<li><a class="dropdown-item" href="/settings">백업과 설정</a></li>' + t.slice(to), [
      ["['/rank', 'trophy', '이번 주 순위']", "['/settings', 'mobile-phone', '백업과 설정']"],
      ['<div class="topbar-side"><a class="btn btn-light btn-sm" href="/login">로그인</a></div>', '<div class="topbar-side"><a class="btn btn-light btn-sm" href="/">처음으로</a></div>'],
    ], 'nav.ejs').replace('<li><a class="dropdown-item" href="/settings">백업과 설정</a></li>\n', '');
  };
  const landing = (t) => swap(t, [['가입 없이 출발하기', '출발하기'], ['기록을 저장하려면 <a href="/signup">회원가입</a>, 계정이 있으면 <a href="/login">로그인</a>', '기록은 이 기기 안에만 저장돼요. 백업이 있으면 출발한 뒤 "백업과 설정"에서 불러오세요.']], 'landing.ejs');
  for (const dir of ['partials', 'pages']) {
    const names = new Set([...fs.readdirSync(path.join(APP, 'views', dir)), ...fs.readdirSync(path.join(own, dir))]);
    for (const f of names) {
      if (['login.ejs', 'signup.ejs', 'rank.ejs'].includes(f)) continue;
      const mine = path.join(own, dir, f);
      let text = fs.existsSync(mine) ? read(mine) : read(APP, 'views', dir, f);
      if (f === 'nav.ejs') text = nav(text);
      if (f === 'landing.ejs') text = landing(text);
      const key = `${dir}/${f.slice(0, -4)}`;
      const tpl = new ejs.Template(text, { compileDebug: false }); tpl.compile();
      out[key] = `function (locals, escapeFn, include) {\n${tpl.source}\n}`;
    }
  }
  return `module.exports = {\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(',\n')}\n};`;
}

/* 2. 앱의 규칙과 출제 코드 */
const EDITS = {
  'repositories/items.js': [['const CACHE_MS = 60 * 1000;', 'const CACHE_MS = Infinity;']],
  'services/writing.js': [["require(path.join(__dirname, '../../data/strokes/strokes.json'))", 'globalThis.__files.strokes']],
  'services/lyrics.js': [["path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict')", "''"], ['(await tokenizer()).tokenize(text)', 'await (await tokenizer()).tokenize(text)']],
  'services/users.js': [["require('bcryptjs')", '{ hashSync: () => null }'], ['`손님 ${1000 + Math.floor(Math.random() * 9000)}`', "'나'"]],
  'middleware/auth.js': [["require('crypto')", '{}']],
};
const SHIMS = {
  fs: `const files = () => globalThis.__files; const name = (p) => p.split('/').pop();
    module.exports = { readFileSync: (p) => (p.includes('/personal') ? JSON.stringify(files().personal) : files().core[name(p)]), existsSync: () => true, readdirSync: () => (files().personal.length ? ['personal.json'] : []) };`,
  path: `const join = (...p) => { const out = []; for (const s of p.join('/').split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return '/' + out.join('/'); }; module.exports = { join };`,
  // 브라우저의 randomUUID는 https나 localhost에서만 있다. 같은 와이파이의 폰(http://192.168.…)에서도 되게 직접 만든다
  crypto: `const hex = (n) => [...globalThis.crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
    module.exports = { randomUUID: () => [hex(4), hex(2), hex(2), hex(2), hex(6)].join('-') };`,
};
const plugin = { name: 'phone', setup(b) {
  const src = path.join(APP, 'src');
  b.onResolve({ filter: /^@app\// }, (a) => ({ path: path.join(src, `${a.path.slice(5)}.js`) }));
  b.onResolve({ filter: /config\/db$/ }, () => ({ path: path.join(HERE, 'src/db.js') }));
  b.onResolve({ filter: /^express$/ }, () => ({ path: path.join(HERE, 'src/express.js') }));
  b.onResolve({ filter: /^kuromoji$/ }, () => ({ path: path.join(HERE, 'src/kuromoji.js') }));
  b.onResolve({ filter: /^(fs|path|crypto)$/ }, (a) => ({ path: a.path, namespace: 'shim' }));
  b.onResolve({ filter: /^virtual:views$/ }, () => ({ path: 'views', namespace: 'views' }));
  b.onLoad({ filter: /.*/, namespace: 'shim' }, (a) => ({ contents: SHIMS[a.path] }));
  b.onLoad({ filter: /.*/, namespace: 'views' }, () => ({ contents: views() }));
  b.onLoad({ filter: /\.js$/ }, (a) => {
    if (!a.path.startsWith(src)) return undefined;
    const name = path.relative(src, a.path).split(path.sep).join('/');
    const text = swap(read(a.path), EDITS[name] || [], name);
    return { contents: text.replace(/__dirname/g, JSON.stringify(`/app/src/${path.posix.dirname(name)}`)) };
  });
} };

/* 3. 화면 스크립트: 화면을 열 때마다 새로 실행한다 */
function screens() {
  const js = path.join(APP, 'public/js');
  const mic = (t) => {
    // 홈 화면 앱의 음성 인식은 최신 iOS에서 자주 멈춘다(WebKit 321436). 아이폰과 아이패드에서는 키보드의 마이크로 대신한다
    const from = t.indexOf('  function mic(q) {'); const to = t.indexOf('  function finish() {');
    if (from < 0 || to < 0) throw new Error('answer.js의 mic을 찾지 못했어요');
    return `${t.slice(0, from)}  function mic(q) {
    const out = el('p', { class: 'heard-text', 'aria-live': 'polite' });
    const input = el('input', { class: 'form-control', lang: 'ja', placeholder: '日本語で', 'aria-label': '일본어로 말하거나 쓰기', autocomplete: 'off', autocapitalize: 'off' });
    const compare = () => {
      if (clean(input.value).length < 2) { out.textContent = ''; return; }
      const best = Math.max(...q.answers.flatMap((parts) => [joined(parts), parts[0].jp, parts[0].jp + parts[1].jp]).map((x) => likeness(clean(input.value), clean(x))));
      out.textContent = best >= 0.6 ? '예시와 거의 같아요!' : '예시와 달라도 뜻이 통하면 돼요.';
    };
    input.addEventListener('input', compare);
    const byKeyboard = '일본어 키보드의 마이크 버튼을 누르고 말하면 글로 바뀌어요.';
    if (Phone.ios || !Recognition) return [el('div', { class: 'dictate' }, input, el('small', {}, byKeyboard), out)];
    const b = el('button', { type: 'button', class: 'btn btn-light', onclick: () => {
      heardStop?.(); window.speechSynthesis?.cancel();
      const r = new Recognition(); r.lang = 'ja-JP'; // 안드로이드는 듣는 도중의 글을 겹쳐서 주기도 한다. 다 들은 것만 받는다
      const end = () => { heardStop = null; b.textContent = '다시 말하기'; };
      b.textContent = '듣고 있어요'; out.textContent = '';
      r.onresult = (e) => { input.value = e.results[0][0].transcript; compare(); };
      r.onerror = (e) => { out.textContent = e.error === 'not-allowed' ? '마이크를 허용하면 말한 것이 글로 보여요.' : e.error === 'no-speech' ? '잘 안 들렸어요. 한 번 더 말해 보세요.' : \`지금은 마이크를 쓸 수 없어요. \${byKeyboard}\`; };
      r.onend = end;
      heardStop = () => { r.onend = null; r.onresult = null; r.onerror = null; r.abort(); end(); };
      try { r.start(); } catch { heardStop(); }
    } }, '마이크로 말하기');
    return [b, el('div', { class: 'dictate' }, input, out)];
  }

${t.slice(to)}`;
  };
  const source = (s) => (s === 'settings' ? read(HERE, 'src/settings.js') : s === 'answer' ? mic(read(js, 'answer.js')) : read(js, `${s}.js`))
    .replace(/window\.location\.href = ([^;]+);/g, 'Nav.go($1);').replace(/window\.location\.reload\(\)/g, 'Nav.reload()')
    .replace(/document\.addEventListener\(/g, 'Nav.on(').replace(/window\.addEventListener\(/g, 'Nav.onWindow(').replace(/form\.submit\(\)/g, 'form.requestSubmit()');
  const sets = new Set();
  const games = fs.readdirSync(path.join(js, 'games')).map((f) => `games/${f.slice(0, -3)}`);
  for (const dir of [path.join(APP, 'views/pages'), path.join(HERE, 'views/pages')]) for (const f of fs.readdirSync(dir)) {
    const m = /scripts: \[([^\]]+)\]/.exec(read(dir, f)); if (!m) continue;
    if (m[1].includes('${')) for (const g of games) sets.add(['play', g, 'play-start'].join(' '));
    else sets.add([...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).join(' '));
  }
  let out = 'const SCREENS = {};\n';
  for (const s of sets) out += `SCREENS['${s}'] = ({ Nav, setTimeout, setInterval, requestAnimationFrame }) => {\n${s.split(' ').filter((x) => !['ruby', 'app', 'strokes'].includes(x)).map(source).join('\n')}\n};\n`;
  if (/window\.location|document\.addEventListener/.test(out)) throw new Error('화면 스크립트에 바꾸지 못한 주소 이동이 있어요');
  return out;
}

/* 4. 학습 자료 */
const SCHEMA = `
CREATE TABLE stations (day INTEGER PRIMARY KEY, name TEXT, reading TEXT, romaji TEXT, theme TEXT, grade INTEGER);
CREATE TABLE items (id INTEGER PRIMARY KEY, item_key TEXT NOT NULL UNIQUE, type TEXT NOT NULL, deck TEXT NOT NULL, day INTEGER, level INTEGER, sort INTEGER NOT NULL, front TEXT NOT NULL, reading TEXT NOT NULL, meaning TEXT NOT NULL, detail TEXT NOT NULL);
CREATE INDEX idx_items_day ON items (day, type); CREATE INDEX idx_items_type ON items (type, deck, sort); CREATE INDEX idx_items_level ON items (type, level, sort);
CREATE TABLE dialogues (slug TEXT PRIMARY KEY, day INTEGER, title TEXT, place TEXT, intro TEXT, turns TEXT);
CREATE TABLE users (id INTEGER PRIMARY KEY, nickname TEXT NOT NULL, is_guest INTEGER NOT NULL DEFAULT 0, kana_level INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, best_streak INTEGER NOT NULL DEFAULT 0, last_study_date TEXT, login_id TEXT);
CREATE TABLE plans (user_id INTEGER PRIMARY KEY, course TEXT, grade_to INTEGER, start_date TEXT, target_date TEXT, tasks_per_day INTEGER);
CREATE TABLE reviews (user_id INTEGER, item_id INTEGER, box INTEGER, due_at TEXT, correct INTEGER, wrong INTEGER, last_at TEXT, PRIMARY KEY (user_id, item_id)) WITHOUT ROWID;
CREATE TABLE bookmarks (user_id INTEGER, item_id INTEGER, created_at TEXT, PRIMARY KEY (user_id, item_id)) WITHOUT ROWID;
CREATE TABLE writings (user_id INTEGER, item_id INTEGER, times INTEGER, best_misses INTEGER, last_date TEXT, PRIMARY KEY (user_id, item_id)) WITHOUT ROWID;
CREATE TABLE segment_clears (user_id INTEGER, day INTEGER, segment TEXT, cleared_at TEXT, PRIMARY KEY (user_id, day, segment)) WITHOUT ROWID;
CREATE TABLE daily_logs (user_id INTEGER, study_date TEXT, xp INTEGER, answers INTEGER, correct INTEGER, PRIMARY KEY (user_id, study_date)) WITHOUT ROWID;
CREATE TABLE game_records (id INTEGER PRIMARY KEY, user_id INTEGER, game TEXT, score INTEGER, created_at TEXT); CREATE INDEX idx_game ON game_records (user_id, game, score);
CREATE TABLE notes (id INTEGER PRIMARY KEY, user_id INTEGER, note_key TEXT NOT NULL, item_key TEXT, question TEXT NOT NULL, picked TEXT NOT NULL DEFAULT '', unsure INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, memo TEXT NOT NULL DEFAULT '', updated_at TEXT, UNIQUE (user_id, note_key));
CREATE TABLE my_songs (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, artist TEXT DEFAULT '', video_id TEXT DEFAULT '', slug TEXT, lyrics TEXT NOT NULL, marks TEXT, sung INTEGER NOT NULL DEFAULT 0, created_at TEXT, UNIQUE (user_id, slug));
CREATE TABLE quiz_sessions (id TEXT PRIMARY KEY, user_id INTEGER, mode TEXT, day INTEGER, segment TEXT, questions TEXT, results TEXT, combo INTEGER NOT NULL DEFAULT 0, max_combo INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0, total INTEGER, correct INTEGER NOT NULL DEFAULT 0, created_at TEXT, finished_at TEXT);`;
async function content() {
  const { loadCore } = require(path.join(APP, 'src/services/content'));
  const { stations, items, dialogues } = loadCore();
  const SQL = await initSqlJs(); const db = new SQL.Database();
  db.run(SCHEMA); db.run('BEGIN');
  const put = (table, cols, rows) => { const st = db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`); for (const r of rows) st.run(cols.map((c) => { const v = c === 'item_key' ? r.key : r[c]; return v === undefined ? null : v && typeof v === 'object' ? JSON.stringify(v) : v; })); st.free(); };
  put('stations', ['day', 'name', 'reading', 'romaji', 'theme', 'grade'], stations);
  put('items', ['item_key', 'type', 'deck', 'day', 'level', 'sort', 'front', 'reading', 'meaning', 'detail'], items);
  put('dialogues', ['slug', 'day', 'title', 'place', 'intro', 'turns'], dialogues);
  db.run('COMMIT'); db.run('VACUUM');
  if (items.some((i) => i.deck !== 'core')) throw new Error('개인 자료가 섞였어요');
  return Buffer.from(db.export());
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'dict'), { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(OUT, name), data);
  const copy = (from, name) => fs.copyFileSync(from, path.join(OUT, name));
  const nori = await ejs.render(read(APP, 'views/partials/nori.ejs'), {});

  await esbuild.build({ entryPoints: [path.join(HERE, 'src/shell.js')], bundle: true, format: 'iife', platform: 'browser', target: 'safari16.4', minify: true, legalComments: 'none', charset: 'utf8', outfile: path.join(OUT, 'shell.js'), plugins: [plugin], define: { __VERSION__: JSON.stringify(version) }, logLevel: 'warning' });
  write('index.html', read(HERE, 'src/index.html').replaceAll('<!--NORI-->', () => nori));
  write('screens.js', screens());
  for (const f of ['before.js', 'phone.css', 'tokenizer.js']) copy(path.join(HERE, 'src', f), f);
  copy(path.join(APP, 'public/js/app.js'), 'app.js'); copy(path.join(APP, 'public/css/app.css'), 'app.css');
  const strokesCode = read(APP, 'src/shared/strokes.js');
  write('ruby.js', `${read(APP, 'src/shared/ruby.js')}\n${strokesCode}`);
  for (const [f, name] of [['css/bootstrap.min.css', 'bootstrap.min.css'], ['js/bootstrap.bundle.min.js', 'bootstrap.bundle.min.js']]) write(name, read(APP, 'node_modules/bootstrap/dist', f).replace(/\n?\/[*/]# sourceMappingURL=.*$/m, ''));
  copy(path.join(HERE, 'node_modules/sql.js/dist/sql-wasm.js'), 'sql-wasm.js'); copy(path.join(HERE, 'node_modules/sql.js/dist/sql-wasm.wasm'), 'sql-wasm.wasm');
  write('kuromoji.js', swap(read(APP, 'node_modules/kuromoji/build/kuromoji.js'), [['var gz = new zlib.Zlib.Gunzip(new Uint8Array(arraybuffer));', 'var head = new Uint8Array(arraybuffer); if (head[0] !== 0x1f || head[1] !== 0x8b) return callback(null, arraybuffer); // 서버가 이미 푼 경우\n        var gz = new zlib.Zlib.Gunzip(head);']], 'kuromoji.js'));
  const dicts = fs.readdirSync(path.join(APP, 'node_modules/kuromoji/dict')).map((f) => { copy(path.join(APP, 'node_modules/kuromoji/dict', f), `dict/${f}`); return `dict/${f}`; });
  write('content.db', await content());
  write('content.json', JSON.stringify(Object.fromEntries(fs.readdirSync(path.join(APP, 'data/core')).filter((f) => f.endsWith('.txt') || ['study.json', 'jlpt.json'].includes(f)).map((f) => [f, read(APP, 'data/core', f)]))));
  copy(path.join(APP, 'data/strokes/strokes.json'), 'strokes.json');
  write('pics.json', JSON.stringify(Object.fromEntries(fs.readdirSync(path.join(APP, 'public/img/pic')).filter((f) => f.endsWith('.svg')).map((f) => [f.slice(0, -4), read(APP, 'public/img/pic', f)]))));
  for (const f of fs.readdirSync(path.join(HERE, 'fonts'))) copy(path.join(HERE, 'fonts', f), f);
  write('manifest.webmanifest', JSON.stringify({ name: '니혼고선', short_name: '니혼고선', lang: 'ko', start_url: './', scope: './', display: 'standalone', background_color: '#eef8ff', theme_color: '#2369d8', icons: [[192, 'any'], [512, 'any'], [512, 'maskable']].map(([n, purpose]) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose })) }));
  copy(path.join(HERE, 'src/licenses.txt'), 'licenses.txt');

  const files = fs.readdirSync(OUT).filter((f) => f !== 'dict').sort();
  const hash = (list) => { const h = crypto.createHash('sha256'); for (const f of list) h.update(f).update(fs.readFileSync(path.join(OUT, f))); return h.digest('hex').slice(0, 10); };
  const list = files.filter((f) => f !== 'licenses.txt');
  write('sw.js', read(HERE, 'src/sw.js').replace('__HASH__', hash(list) + crypto.createHash('sha256').update(read(HERE, 'src/sw.js')).digest('hex').slice(0, 4)).replace('__DICT__', hash(dicts)).replace('__FILES__', JSON.stringify(list)).replace('__DICTS__', JSON.stringify(dicts)));
  const all = [...files, 'sw.js', ...dicts]; const size = all.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
  console.log(`site/에 파일 ${all.length}개, ${(size / 1e6).toFixed(1)}MB`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
