/* 앱 파일을 폰에 받아 두어 인터넷 없이도 열리게 한다. 학습 기록은 여기서 다루지 않는다. */
const APP = 'app-__HASH__'; const DICT = 'dict-__DICT__';
const FILES = __FILES__; const DICTS = __DICTS__;
const fill = async (name, list) => {
  const cache = await caches.open(name);
  const have = new Set((await cache.keys()).map((r) => r.url));
  // 한꺼번에 받으면 아이폰이 끊는 일이 있어 네 개씩 받는다
  const need = list.filter((f) => !have.has(new URL(f, self.registration.scope).href));
  for (let i = 0; i < need.length; i += 4) {
    await Promise.all(need.slice(i, i + 4).map(async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); await cache.put(new URL(f, self.registration.scope).href, r); }));
  }
};
self.addEventListener('install', (e) => e.waitUntil(fill(APP, FILES)));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^(app|dict)-/.test(k) && k !== APP && k !== DICT) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => {
  if (e.data === 'switch') self.skipWaiting();
  if (e.data !== 'prepare') return;
  e.waitUntil((async () => {
    const tell = async (state) => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ offline: state }); };
    await tell({ app: true, dict: false });
    try { await fill(DICT, DICTS); await tell({ app: true, dict: true }); } catch { /* 인터넷이 끊겼다. 다음에 열 때 이어서 받는다 */ }
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  // 새 탭에서 /kanji/step/1 같은 화면 주소를 열면 파일 위치가 어긋나 멈춘다. 처음 화면으로 보낸다
  const home = new URL(self.registration.scope);
  if (e.request.mode === 'navigate' && ![home.pathname, `${home.pathname}index.html`].includes(url.pathname)) { e.respondWith(Response.redirect(home.href)); return; }
  e.respondWith((async () => {
    const key = e.request.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : url.origin + url.pathname;
    return (await (await caches.open(APP)).match(key)) || (await (await caches.open(DICT)).match(key)) || fetch(e.request);
  })());
});
