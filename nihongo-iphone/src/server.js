/* 서버 대신 폰 안에서 요청을 처리한다. 화면과 규칙은 원래 앱의 코드를 그대로 쓴다. */
const { Router } = require('./express');
const { HttpError } = require('@app/middleware/errors');
const Ruby = require('@app/shared/ruby');
const { furigana } = require('@app/shared/furigana');
const levels = require('@app/shared/levels');
const facts = require('@app/services/facts');
const users = require('@app/services/users');
const { levelOf, visibleStreak } = require('@app/services/progress');
const study = require('@app/services/study');
const templates = require('virtual:views');
const store = require('./store');
const device = require('./device');

const { LEVELS, levelName, gradeName } = levels;
const globals = {
  soundOf: study.soundOf, nameSound: study.nameSound, talk: (t) => Ruby.toHtml(study.talk(t)), paint: (t) => Ruby.toHtml(study.paint(t)), wordText: (w) => furigana(w.front, w.reading),
  ruby: Ruby.toHtml, wordRuby: (w) => Ruby.toHtml(furigana(w.front, w.reading)), facts, LEVELS, levelName, gradeName, csrf: '', version: __VERSION__,
  json: (data) => JSON.stringify(data).replace(/</g, '\\u003c'),
};
const escape = (v) => (v === undefined || v === null ? '' : String(v).replace(/[&<>'"]/g, (c) => `&#${c.charCodeAt(0)};`));
function render(view, data) {
  const draw = (name, locals) => templates[name](locals, escape, (path, extra) => draw(`partials/${path.split('/').pop()}`, { ...locals, ...extra }));
  return draw(view, data);
}

const local = Router();
local.post('/guest', async (req, res) => {
  if (!req.user) await users.createGuest(req.body.start);
  res.redirect('/plan');
});
local.get('/settings', async (req, res) => {
  if (!req.user) return res.redirect('/');
  const [saved, personal] = await Promise.all([store.get('savedAt'), store.get('personal')]);
  return res.render('pages/settings', { title: '백업과 설정', savedAt: saved ? new Date(saved) : null, personal: personal?.length || 0, device: device.kind, version: __VERSION__ });
});
local.get('/rank', (req, res) => res.redirect('/stats'));
const api = require('@app/routes/api'); const pages = require('@app/routes/pages');

/** @returns {Promise<{status: number, html?: string, json?: any, redirect?: string}>} */
async function handle(method, address, body = {}) {
  const url = new URL(address, 'http://app');
  const isApi = url.pathname.startsWith('/api/');
  const out = { status: 200 };
  const req = { method, originalUrl: address, path: isApi ? url.pathname.slice(4) : url.pathname, query: Object.fromEntries(url.searchParams), body, get: () => '' };
  const res = {
    locals: {}, done: false,
    status(n) { out.status = n; return res; }, set() { return res; },
    json(v) { out.json = JSON.parse(JSON.stringify(v ?? null)); res.done = true; },
    redirect(to) { out.redirect = to; res.done = true; },
    render(view, data) { out.html = render(view, { ...globals, ...res.locals, ...data }); res.done = true; },
  };
  try {
    const [first] = store.run('SELECT id FROM users LIMIT 1')[0];
    req.user = first ? await users.find(first.id) : null;
    res.locals.me = req.user && { ...req.user, level: levelOf(req.user.xp), streakNow: visibleStreak(req.user) };
    res.locals.path = url.pathname;
    const found = isApi ? await api.handle(req, res) : (await local.handle(req, res)) || (await pages.handle(req, res));
    if (!found) throw new HttpError(404, '이 주소에는 페이지가 없어요.');
  } catch (err) {
    const known = err instanceof HttpError;
    if (!known) console.error(err);
    const message = known ? err.message : '앱에서 문제가 생겼어요. 다시 눌러 보고, 계속 그러면 앱을 껐다 켜 주세요.';
    out.status = known ? err.status : 500; delete out.redirect;
    if (isApi) out.json = { error: message };
    else out.html = render('pages/error', { ...globals, ...res.locals, title: '운행 안내', status: out.status, message });
  }
  return out;
}
module.exports = { handle };
