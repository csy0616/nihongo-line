/* 화면 이동, 아이콘, 저장, 새 버전 알림. 서버에 요청하는 대신 폰 안의 server.js에 묻는다. */
const db = require('./db');
const store = require('./store');
const device = require('./device');

const $ = (id) => document.getElementById(id);
const { el } = App;
let server;

let toastTimer;
function toast(text, action) {
  const box = $('toast');
  box.replaceChildren(el('span', {}, text), ...(action ? [action] : [])); box.hidden = false;
  clearTimeout(toastTimer); if (!action) toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}
/** 0.4초 넘게 걸리는 일에만 기다려 달라고 알린다. */
async function busy(text, work) {
  const timer = setTimeout(() => { $('busy').lastElementChild.textContent = text; $('busy').hidden = false; }, 400);
  try { return await work; } finally { clearTimeout(timer); $('busy').hidden = true; }
}

/* 그림: 파일 하나로 묶어 두고 필요할 때 꺼낸다 */
let pics = {}; const urls = new Map();
function picUrl(name) {
  if (!urls.has(name)) urls.set(name, pics[name] ? URL.createObjectURL(new Blob([pics[name]], { type: 'image/svg+xml' })) : '');
  return urls.get(name);
}
const withPics = (html) => html.replace(/\/img\/pic\/([a-z0-9-]+)\.svg/g, (_, name) => picUrl(name));
const basePic = App.pic;
App.pic = (name, className) => { const img = basePic(name, className); img.src = picUrl(name); return img; };

App.post = async (url, body = {}) => {
  const r = await server.handle('POST', url, JSON.parse(JSON.stringify(body)));
  if (r.status >= 400) throw Object.assign(new Error(r.json?.error || '요청을 처리하지 못했어요.'), { status: r.status });
  return r.json;
};

const Nav = (() => {
  let current = '/'; let life = {}; let off = []; let turn = 0; let halted = false;
  const listen = (target) => (type, fn, opts) => { target.addEventListener(type, fn, opts); off.push(() => target.removeEventListener(type, fn, opts)); };

  function paint(html, { top, hash }) {
    life.on = false; life = { on: true }; const mine = life;
    off.forEach((fn) => fn()); off = []; window.speechSynthesis?.cancel();
    document.querySelectorAll('.confetti').forEach((x) => x.remove());
    const page = new DOMParser().parseFromString(withPics(html), 'text/html');
    const main = page.querySelector('main'); const scripts = page.querySelector('#scripts').textContent.trim();
    document.title = page.title; document.body.className = page.body.className;
    $('head').replaceChildren(...[...page.querySelectorAll('header.topbar, nav.tabbar')].map((x) => document.adoptNode(x)));
    $('main').className = main.className; $('main').replaceChildren(...[...main.childNodes].map((x) => document.adoptNode(x)));
    App.paintPrefs(); // 메뉴와 화면을 새로 그릴 때마다 설정 단추의 글자를 맞춘다
    const guard = (fn) => (...a) => { if (mine.on) fn(...a); };
    if (scripts) {
      SCREENS[scripts]({
        Nav: { go, reload, on: listen(document), onWindow: listen(window) },
        setTimeout: (fn, ms, ...a) => setTimeout(guard(fn), ms, ...a),
        setInterval: (fn, ms) => { const t = setInterval(guard(fn), ms); off.push(() => clearInterval(t)); return t; },
        requestAnimationFrame: (fn) => requestAnimationFrame(guard(fn)),
      });
    }
    const spot = hash && $(decodeURIComponent(hash));
    if (spot) spot.scrollIntoView(); else window.scrollTo({ top, behavior: 'instant' });
  }

  async function open(method, url, body, { mode = 'push', top = 0 } = {}) {
    if (halted) return;
    turn += 1; const mine = turn;
    let address = url; let r = await busy(/song|sing|lyrics/.test(url) ? '가사를 분석하고 있어요. 처음 한 번은 조금 걸려요.' : '잠깐만요.', server.handle(method, address, body));
    for (let i = 0; r.redirect && i < 5; i += 1) { address = r.redirect; r = await busy('잠깐만요.', server.handle('GET', address.split('#')[0])); }
    if (halted || mine !== turn) return;
    const [path, hash] = address.split('#');
    if (mode === 'push') { history.replaceState({ ...history.state, top: window.scrollY }, ''); if (path !== current || method === 'POST') history.pushState({ url: path, top: 0 }, ''); }
    if (mode === 'replace') history.replaceState({ url: path, top: 0 }, '');
    current = path;
    paint(r.html, { top, hash });
  }
  const go = (url) => {
    if (/^https?:/.test(url)) { window.open(url, '_blank', 'noopener'); return undefined; }
    return open('GET', url.startsWith('?') ? current.split('?')[0] + url : url);
  };
  const reload = () => open('GET', current, {}, { mode: 'stay' });
  window.addEventListener('popstate', (e) => { if (e.state?.url) open('GET', e.state.url, {}, { mode: 'stay', top: e.state.top || 0 }); });
  /** 다른 창이 이어받으면 멈춘다. 뒤로 가기로 다시 살아나면 그때부터 한 것이 저장되지 않는다. */
  const halt = () => { halted = true; life.on = false; off.forEach((fn) => fn()); off = []; };
  return { go, reload, open, halt, here: () => current };
})();

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented) return;
  const href = a.getAttribute('href');
  if (/^(https?|blob):/.test(href)) return;
  e.preventDefault();
  if (href.startsWith('#')) { $(href.slice(1))?.scrollIntoView({ behavior: App.calm ? 'auto' : 'smooth' }); return; }
  Nav.go(href);
});
// 가운데 단추로 눌러도 새 탭 대신 이 화면에서 연다. 두 탭에서 열면 기록이 엉킨다
document.addEventListener('auxclick', (e) => {
  const href = e.target.closest('a[href]')?.getAttribute('href');
  if (e.button !== 1 || !href || /^(https?|blob):/.test(href)) return;
  e.preventDefault(); if (!href.startsWith('#')) Nav.go(href);
});
const sending = new WeakSet(); // 두 번 눌러도 한 번만 보낸다
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  const form = e.target; if (sending.has(form)) return; const data = Object.fromEntries(new FormData(form, e.submitter)); const action = form.getAttribute('action') || Nav.here().split('?')[0];
  document.activeElement?.blur();
  if (form.method === 'post') { sending.add(form); Nav.open('POST', action, data).finally(() => sending.delete(form)); } else Nav.go(`${action}?${new URLSearchParams(data)}`);
});

/* 안드로이드와 PC의 Chrome은 설치할 수 있을 때 알려 준다. 아이폰과 아이패드에는 없어서 손으로 추가한다 */
let installer = null;
const setInstaller = (e) => { installer = e; document.dispatchEvent(new Event('install-state')); };
window.addEventListener('beforeinstallprompt', setInstaller);
window.addEventListener('appinstalled', () => { setInstaller(null); toast('홈 화면에 설치했어요. 이제 노란 기차로 여세요.'); });

/* 백업과 설정 화면이 쓰는 기능 */
const standalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const fileOf = (input) => new Promise((ok, no) => { const f = input.files[0]; if (!f) return no(new Error('파일을 골라 주세요.')); if (f.size > 30e6) return no(new Error('파일이 너무 커요.')); return f.text().then((t) => { try { ok(JSON.parse(t)); } catch { no(new Error('읽을 수 없는 파일이에요. .json 파일을 골라 주세요.')); } }, no); });
const Phone = {
  standalone, toast,
  ...device,
  canInstall: () => Boolean(installer),
  /** 설치 창을 띄운다. 한 번 띄운 것은 다시 쓸 수 없다. */
  async install() { const e = installer; installer = null; document.dispatchEvent(new Event('install-state')); await e?.prompt(); },
  async makeBackup() {
    const data = await store.backup(); const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    return new File([JSON.stringify(data)], `nihongo-backup-${day}.json`, { type: 'application/json' });
  },
  saved: () => store.put('savedAt', Date.now()),
  async restore(input) { const file = store.check(await fileOf(input)); return { xp: file.tables.users[0].xp, at: file.savedAt, apply: async () => { await store.load(file); await store.put('savedAt', Date.now()); window.location.reload(); } }; },
  async personal(input) {
    const list = await fileOf(input);
    if (!Array.isArray(list) || !list.length || list.some((r) => !['word', 'kanji'].includes(r?.type) || typeof r.front !== 'string' || typeof r.meaning !== 'string' || (r.reading != null && typeof r.reading !== 'string'))) throw new Error('단어 파일이 아니에요.');
    await store.flush(); await store.put('personal', list); window.location.reload();
  },
  async wipe() { await store.wipe(); window.location.reload(); },
  offline: () => offline,
};
window.Phone = Phone;

/* 인터넷 없이 열리게 하기 */
let offline = { app: false, dict: false };
const tell = () => document.dispatchEvent(new CustomEvent('offline-state', { detail: offline }));
async function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const offer = (w) => toast('새 버전이 준비됐어요.', el('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: async () => {
    await store.flush(); navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload()); w.postMessage('switch');
  } }, '바꾸기'));
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.offline) { offline = e.data.offline; tell(); } });
  const ready = await navigator.serviceWorker.ready;
  ready.active.postMessage('prepare');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
}

/** 두 곳에서 동시에 열면 기록이 서로 덮어써진다. 나중에 연 쪽만 쓰게 한다. */
function holdLock() {
  const stop = () => {
    store.freeze(); Nav.halt(); $('head').replaceChildren();
    $('main').replaceChildren(el('div', { class: 'splash' }, App.nori('sad'), el('p', {}, '다른 창에서 이어서 하고 있어요.'), el('button', { type: 'button', class: 'btn btn-primary', onclick: () => window.location.reload() }, '여기서 하기')));
  };
  if (navigator.locks) { navigator.locks.request('nihongo-line', { steal: true }, () => new Promise(() => {})).catch(stop); return; }
  // http://192.168.…처럼 https가 아닌 주소에는 잠금 기능이 없다. 새로 연 탭이 먼저 연 탭에 알린다
  if (!window.BroadcastChannel) return;
  const line = new BroadcastChannel('nihongo-line');
  line.onmessage = stop; line.postMessage('opened');
}

const grab = async (name, kind = 'json') => { const r = await fetch(name); if (!r.ok) throw new Error(name); return r[kind](); };
(async () => {
  try {
    const [SQL, bytes, files, strokes, pictures] = await Promise.all([initSqlJs({ locateFile: () => 'sql-wasm.wasm' }), grab('content.db', 'arrayBuffer'), grab('content.json'), grab('strokes.json'), grab('pics.json')]);
    pics = pictures; globalThis.__files = { core: files, strokes, personal: [] };
    db.open(new SQL.Database(new Uint8Array(bytes)), store.touch);
    store.onFail(() => toast('기록을 저장하지 못했어요. 기기의 저장 공간을 확인해 주세요.'));
    server = require('./server');
    await store.restore();
    holdLock();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });
    window.addEventListener('pagehide', () => store.flush());
    await Nav.open('GET', '/', {}, { mode: 'replace' });
    navigator.storage?.persist?.().catch(() => {});
    serviceWorker().catch(() => {});
  } catch (err) {
    console.error(err);
    $('main').replaceChildren(el('div', { class: 'splash' }, App.nori('sad'), el('p', { role: 'alert' }, '앱을 열지 못했어요. 인터넷에 연결한 뒤 다시 열어 주세요.'), el('button', { type: 'button', class: 'btn btn-primary', onclick: () => window.location.reload() }, '다시 열기')));
  }
})();
