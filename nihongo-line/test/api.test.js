/* 실제 MySQL을 쓰는 통합 테스트. 끝나면 만든 사용자를 지운다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { app, store } = require('../src/app');
const { pool, withTransaction } = require('../src/config/db');

let base; let server;
const created = [];
let clients = 0;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  if (created.length) await pool.query('DELETE FROM users WHERE id IN (?)', [created]);
  server.close();
  await store.close();
  await pool.end();
});

/** 쿠키와 CSRF 토큰을 기억하는 작은 브라우저 */
function client() {
  let cookie = ''; let token = '';
  const ip = `10.0.0.${clients += 1}`; // 손님 만들기는 주소마다 횟수를 세므로 사람마다 다른 주소를 쓴다
  const request = async (url, options = {}) => {
    const res = await fetch(base + url, { redirect: 'manual', ...options, headers: { cookie, 'x-forwarded-for': ip, ...options.headers } });
    const set = res.headers.getSetCookie().find((c) => c.startsWith('nihongo.sid='));
    if (set) cookie = set.split(';')[0];
    return res;
  };
  const page = async (url) => {
    const res = await request(url);
    const html = await res.text();
    token = html.match(/name="csrf-token" content="([^"]+)"/)?.[1] || token;
    return { status: res.status, html, headers: res.headers };
  };
  const form = (url, data) => request(url, { method: 'POST', body: new URLSearchParams({ _csrf: token, ...data }) });
  const api = async (url, data, headers = {}) => {
    const res = await request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token, ...headers }, body: JSON.stringify(data) });
    return { status: res.status, body: await res.json() };
  };
  return { page, form, api, clearToken: () => { token = ''; } };
}
async function guest(start = '0') {
  const c = client();
  await c.page('/');
  assert.equal((await c.form('/guest', { start })).status, 302);
  await c.page('/home');
  const [[u]] = await pool.query('SELECT MAX(id) AS id FROM users');
  created.push(u.id);
  return { ...c, id: u.id };
}
const stored = async (id) => (await pool.query('SELECT * FROM quiz_sessions WHERE id = ?', [id]))[0][0];
/** 저장된 정답으로 올바른 답을 만든다 */
function solve(q) {
  if (q.input === 'choice') return q.answer;
  const plain = (s) => s.replace(/\{([^/]+)\/[^}]+\}/g, '$1');
  const permute = (left, picked) => {
    if (!left.length) return q.answer.includes(picked.map((i) => plain(q.choices[i])).join('')) ? picked : null;
    for (const i of left) {
      const text = [...picked, i].map((n) => plain(q.choices[n])).join('');
      if (!q.answer.some((a) => a.startsWith(text))) continue;
      const found = permute(left.filter((x) => x !== i), [...picked, i]);
      if (found) return found;
    }
    return null;
  };
  return permute(q.choices.map((_, i) => i), []);
}
const wrongAnswer = (q) => (q.input === 'choice' ? (q.answer + 1) % q.choices.length : []);

test('로그인하지 않으면 학습 화면과 API를 쓸 수 없다', async () => {
  const c = client();
  assert.equal((await c.page('/home')).status, 302);
  await c.page('/');
  assert.equal((await c.api('/api/quiz', { mode: 'test' })).status, 401);
});

test('CSRF 토큰이 없으면 거절한다', async () => {
  const c = await guest();
  c.clearToken();
  assert.equal((await c.api('/api/quiz', { mode: 'test' })).status, 403);
});

test('모든 화면이 열린다', async () => {
  const c = await guest();
  const urls = ['/home', '/plan', '/stamps', '/day/1', '/day/127', '/day/269', '/learn/1/kana', '/learn/3/sentence', '/learn/8/kanji', '/learn/127/kanji', '/learn/269/kanji', '/quiz?mode=test',
    '/quiz?mode=set&source=topic:te', '/grammar', '/grammar/te', '/grammar/important', '/grammar/n1-time', '/words', '/words?level=1', '/words?level=0', '/words/5-1', '/words/1-2', '/conjugate', '/songs', '/songs/lemon', '/write', '/write?tab=6', '/write?tab=9', '/write?tab=hiragana',
    '/write/day/1', '/write/char/%E6%B0%B4', '/chant/1', '/wordbook', '/wordbook?type=kanji&group=grade-2', '/wordbook?type=word&group=day-3', '/wordbook?type=word&group=level-1', '/wordbook?type=grammar', '/wordbook?type=grammar&group=star', '/wordbook?type=phrase', '/wordbook?set=star', '/games',
    '/games/stage/hira/1', '/games/stage/kanji9/1', '/games/stage/vocab1/1', '/games/stage/phrase/1', '/games/stage/sentence1/1', '/games/play/rain?deck=hiragana', '/games/play/boss?deck=kanji', '/games/play/match?deck=word1', '/games/play/match?deck=reverse', '/games/play/speed?deck=phrase', '/games/play/rain?deck=kanji2', '/games/shiritori', '/talk', '/talk/cafe', '/talk/confess', '/talk/phrases/slang', '/library/kana',
    '/library/kanji', '/library/word?q=%25', '/library/grammar', '/library/grammar?level=1', '/library/kanji?level=1', '/library/word?level=0', '/library/usage', '/library/proverb', '/library/phrase', '/stats', '/rank', '/notes', '/jlpt', '/jlpt?level=1', '/kanji/hot', '/kanji/hot?level=1', '/quiz?mode=set&source=hot:n3:1', '/quiz?mode=set&source=drill:h2:kun', '/quiz?mode=exam&source=jlpt:3:full', '/quiz?mode=set&source=path:3:2'];
  for (const url of urls) assert.equal((await c.page(url)).status, 200, url);
  assert.equal((await c.page('/games/stage/hira/2')).status, 403);
  for (const url of ['/kanji', '/kanji?level=1', '/kanji/step/1', '/kanji/step/214', '/kanji/step/9/chars', '/kanji/step/9/kun', '/kanji/step/9/on', '/kanji/%E9%96%8B', '/grammar/easy', '/talk/answer', '/talk/answer/today', '/talk/answer/shop',
    '/games/play/speed?deck=reading1', '/games/play/match?deck=kun3', '/games/play/memory?deck=dojo:20', '/games/play/boss?deck=song:lemon', '/games/stage/kun5/1', '/games/stage/reading2/1']) {
    assert.equal((await c.page(url)).status, 200, url);
  }
  for (const url of ['/kanji/step/215', '/kanji/step/1/x', '/kanji/x', '/talk/answer/x', '/songs/mine/1/sing', '/day/270', '/day/x', '/words/9-1', '/words/5-999', '/words/x', '/talk/phrases/x', '/grammar/x', '/songs/x', '/songs/mine/1', '/write/day/999', '/games/stage/x/1', '/chant/0', '/learn/127/word', '/learn/1/toString', '/library/x', '/talk/x', '/quiz?mode=x', '/nope']) {
    assert.equal((await c.page(url)).status, 404, url);
  }
});

test('구간 퀴즈: 틀린 문제를 다시 맞혀야 통과하고, 점수는 처음 푼 것만 센다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'lesson', day: 1, segment: 'kana' });
  assert.equal(quiz.questions.length, 10);
  assert.ok(quiz.questions.every((q) => !('answer' in q)));
  const { questions } = await stored(quiz.id);
  const send = (index, answer) => c.api(`/api/quiz/${quiz.id}/answers`, { index, answer });

  assert.equal((await send(0, wrongAnswer(questions[0]))).body.correct, false);
  for (let i = 1; i < 10; i += 1) {
    const r = (await send(i, solve(questions[i]))).body;
    assert.equal(r.combo, i);
  }
  assert.equal((await c.api(`/api/quiz/${quiz.id}/finish`)).status, 409);
  const retry = (await send(0, solve(questions[0]))).body;
  assert.equal(retry.correct, true);
  assert.equal(retry.xp, 0);
  const repeat = await send(0, solve(questions[0])); // 답장이 끊겨 같은 답이 또 온 경우
  assert.deepEqual([repeat.status, repeat.body.correct, repeat.body.xp], [200, true, 0]);

  const done = (await c.api(`/api/quiz/${quiz.id}/finish`)).body;
  assert.equal(done.correct, 9);
  assert.equal(done.review.length, 1);
  const doneAgain = (await c.api(`/api/quiz/${quiz.id}/finish`)).body;
  assert.deepEqual([doneAgain.correct, doneAgain.xp], [done.correct, done.xp]); // 경험치는 아래에서 한 번만 는 것을 확인한다

  const [[user]] = await pool.query('SELECT * FROM users WHERE id = ?', [c.id]);
  const [[log]] = await pool.query('SELECT * FROM daily_logs WHERE user_id = ?', [c.id]);
  assert.equal(user.xp, done.xp);
  assert.equal(log.xp, done.xp);
  assert.deepEqual([log.answers, log.correct, user.streak], [10, 9, 1]);
  const [clears] = await pool.query('SELECT * FROM segment_clears WHERE user_id = ?', [c.id]);
  assert.equal(clears.length, 1);
  const [boxes] = await pool.query('SELECT box FROM reviews WHERE user_id = ? ORDER BY box', [c.id]);
  assert.deepEqual(boxes.map((b) => b.box), [0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
});

test('같은 답을 동시에 두 번 보내도 한 번만 센다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'lesson', day: 1, segment: 'word' });
  const { questions } = await stored(quiz.id);
  const payload = { index: 0, answer: solve(questions[0]) };
  const both = await Promise.all([c.api(`/api/quiz/${quiz.id}/answers`, payload), c.api(`/api/quiz/${quiz.id}/answers`, payload)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 200]);
  assert.deepEqual(both.map((r) => r.body.xp > 0).sort(), [false, true]);
  assert.equal((await stored(quiz.id)).correct, 1);
});

test('실력 측정과 모의시험은 답이나 끝내기가 다시 와도 이어진다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'exam', source: 'jlpt:5:full' });
  const send = () => c.api(`/api/quiz/${quiz.id}/answers`, { index: 0, answer: 0 });
  assert.deepEqual((await send()).body, { recorded: true });
  assert.deepEqual((await send()).body, { recorded: true });
  const [one, two] = [await c.api(`/api/quiz/${quiz.id}/finish`), await c.api(`/api/quiz/${quiz.id}/finish`)];
  assert.deepEqual(two.body.exam, one.body.exam);
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM game_records WHERE user_id = ? AND game = 'jlpt:5'", [c.id]);
  assert.equal(n, 1);
});

test('회화 기록과 배운 표시를 동시에 여러 번 보내도 경험치는 한 번만 준다', async () => {
  const c = await guest();
  const [[{ slug }]] = await pool.query('SELECT slug FROM dialogues ORDER BY day LIMIT 1');
  const talks = await Promise.all([1, 2, 3].map(() => c.api(`/api/talk/${slug}/records`, { score: 2 })));
  assert.ok(talks.every((r) => r.status < 300));
  assert.equal(talks.filter((r) => r.body.xp > 0).length, 1);
  const learned = await Promise.all([1, 2, 3, 4].map(() => c.api('/api/learned', { key: '1:learn:kana' })));
  assert.ok(learned.every((r) => r.status < 300));
  assert.equal(learned.filter((r) => r.body.xp > 0).length, 1);
});

test('화면은 저장해 두지 않고, 쓸 때마다 로그인 기간이 늘어난다', async () => {
  const c = await guest();
  const res = await c.page('/home');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('set-cookie'), /nihongo\.sid=.*Expires=/);
});

test('쓸 수 없는 글자에는 획순 링크가 없고, 드문 한자도 퀴즈가 열린다', async () => {
  const c = await guest();
  const html = async (url) => (await c.page(url)).html;
  assert.match(await html('/day/1'), /write\/day\/1\?type=kana/);
  assert.doesNotMatch(await html('/day/6'), /write\/day\/6\?type=kana/);
  assert.doesNotMatch(await html(`/kanji/${encodeURIComponent('𠮟')}`), /write\/char/);
  assert.equal((await c.page(`/quiz?mode=set&source=char:${encodeURIComponent('𠮟')}`)).status, 200);
});

test('다른 사람의 퀴즈에는 답할 수 없다', async () => {
  const a = await guest(); const b = await guest();
  const { body: quiz } = await a.api('/api/quiz', { mode: 'test' });
  assert.equal((await b.api(`/api/quiz/${quiz.id}/answers`, { index: 0, answer: 0 })).status, 404);
});

test('실력 측정: 푸는 동안 정답을 알려 주지 않고 끝나면 과목별 점수를 준다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'test' });
  const { questions } = await stored(quiz.id);
  assert.equal(questions.length, 20);
  for (let i = 0; i < 20; i += 1) {
    const answer = i < 15 ? solve(questions[i]) : wrongAnswer(questions[i]);
    assert.deepEqual((await c.api(`/api/quiz/${quiz.id}/answers`, { index: i, answer })).body, { recorded: true });
  }
  const r = (await c.api(`/api/quiz/${quiz.id}/finish`)).body;
  assert.equal(r.correct, 15);
  assert.equal(r.byType.reduce((n, t) => n + t.total, 0), 20);
  assert.match((await c.page('/stats')).html, /75점/);
});

test('급수별 실력 측정: 고른 급수의 단어, 한자, 문법만 나온다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'test', level: 1 });
  const { questions, segment } = await stored(quiz.id);
  assert.deepEqual([questions.length, segment], [20, 'N1']);
  const [rows] = await pool.query('SELECT DISTINCT level FROM items WHERE id IN (?)', [questions.map((q) => q.itemId)]);
  assert.deepEqual(rows.map((r) => r.level), [1]);
});

test('기초 문제에는 어려운 급수의 단어가 섞이지 않는다', async () => {
  const c = await guest('kana');
  for (const mode of ['practice', 'sprint', 'test', 'build']) {
    const { body: quiz } = await c.api('/api/quiz', { mode });
    const { questions } = await stored(quiz.id);
    const [rows] = await pool.query('SELECT front FROM items WHERE id IN (?) AND (level < 4 OR (type = "word" AND day IS NULL))', [questions.map((q) => q.itemId)]);
    assert.deepEqual(rows.filter((r) => ![...r.front].every((x) => /[一-龯]/.test(x) && r.front.length === 1)), [], mode);
  }
});

test('복습: 때가 된 항목만 나오고 맞히면 상자가 올라간다', async () => {
  const c = await guest();
  assert.equal((await c.api('/api/quiz', { mode: 'review' })).status, 409);
  const [[item]] = await pool.query('SELECT id FROM items WHERE type = "word" LIMIT 1');
  await pool.query('INSERT INTO reviews (user_id, item_id, box, due_at, last_at) VALUES (?, ?, 2, UTC_TIMESTAMP() - INTERVAL 1 MINUTE, UTC_TIMESTAMP())', [c.id, item.id]);
  const { body: quiz } = await c.api('/api/quiz', { mode: 'review' });
  const { questions } = await stored(quiz.id);
  assert.equal(questions.length, 1);
  await c.api(`/api/quiz/${quiz.id}/answers`, { index: 0, answer: solve(questions[0]) });
  const [[r]] = await pool.query('SELECT box FROM reviews WHERE user_id = ?', [c.id]);
  assert.equal(r.box, 3);
});

test('스피드 퀴즈: 시간이 지난 답은 받지 않는다', async () => {
  const c = await guest();
  const { body: quiz } = await c.api('/api/quiz', { mode: 'sprint' });
  const { questions } = await stored(quiz.id);
  await c.api(`/api/quiz/${quiz.id}/answers`, { index: 0, answer: solve(questions[0]) });
  await pool.query('UPDATE quiz_sessions SET created_at = created_at - INTERVAL 2 MINUTE WHERE id = ?', [quiz.id]);
  assert.equal((await c.api(`/api/quiz/${quiz.id}/answers`, { index: 1, answer: 0 })).status, 409);
  const [one, two] = [(await c.api(`/api/quiz/${quiz.id}/finish`)).body, (await c.api(`/api/quiz/${quiz.id}/finish`)).body];
  assert.deepEqual([one.correct, one.previousBest, one.xp], [1, null, two.xp]);
  assert.equal(two.previousBest, null);
});

test('긴 단어의 문장 문제와 단어가 적은 단의 게임에도 보기가 모자라지 않는다', async () => {
  const c = await guest();
  for (let i = 0; i < 4; i += 1) {
    const { questions } = (await c.api('/api/quiz', { mode: 'set', source: 'dojo:27:sentence' })).body; // 電話番号
    assert.ok(questions.every((q) => q.choices.length === 4));
  }
  const { html } = await c.page('/games/play/boss?deck=dojo:194');
  const { cards } = JSON.parse(html.match(/id="data">([\s\S]*?)<\/script>/)[1]);
  assert.ok(cards.length && cards.every((x) => x.wrongs.length >= 3));
});

test('내 노래의 가사를 잘못 고치면 적은 글을 그대로 다시 보여 준다', async () => {
  const c = await guest();
  const { headers } = await c.form('/songs', { title: 't', artist: '', url: '', lyrics: '夢ならば' });
  const res = await c.form(`${headers.get('location')}/lyrics`, { lyrics: '한글만 적었어요' });
  const html = await res.text();
  assert.equal(res.status, 400);
  assert.match(html, /일본어 가사가 보이지 않아요/);
  assert.match(html, />한글만 적었어요<\/textarea>/);
});

/** 주제 퀴즈를 모두 맞힌다 */
async function clearSet(c, source) {
  const { status, body: quiz } = await c.api('/api/quiz', { mode: 'set', source });
  assert.equal(status, 201, source);
  const { questions } = await stored(quiz.id);
  for (let i = 0; i < questions.length; i += 1) {
    const r = (await c.api(`/api/quiz/${quiz.id}/answers`, { index: i, answer: solve(questions[i]) })).body;
    assert.equal(r.correct, true, `${source} ${i}`);
  }
  return { questions, done: (await c.api(`/api/quiz/${quiz.id}/finish`)).body };
}

test('문법, 활용, 노래 퀴즈를 끝내면 통과로 남는다', async () => {
  const c = await guest();
  await clearSet(c, 'topic:te');
  await clearSet(c, 'song:lemon');
  await clearSet(c, 'topic:n2-reason');
  await clearSet(c, 'phrase:shorten');
  assert.equal((await clearSet(c, 'pack:2-3')).questions.length, 20);
  const { questions } = await clearSet(c, 'conj:te,nai');
  assert.ok(questions.length >= 10);
  const [clears] = await pool.query('SELECT segment FROM segment_clears WHERE user_id = ? AND day = 0 ORDER BY segment', [c.id]);
  assert.deepEqual(clears.map((x) => x.segment), ['pack:2-3', 'phrase:shorten', 'song:lemon', 'topic:n2-reason', 'topic:te']);
  for (const source of ['topic:x', 'conj:x', 'pack:9-1', 'pack:5-0', 'pack:x', 'phrase:x', 'song:x', 'mysong:1', 'book:x', 'dojo:0:kun', 'dojo:1:x', 'char:x', 'easy:x', '']) {
    const { status } = await c.api('/api/quiz', { mode: 'set', source });
    assert.ok(status >= 400 && status < 500, `${source} ${status}`);
  }
});

test('목표 날짜: 잘못된 값은 거절하고, 정한 코스와 할 일이 첫 화면에 나온다', async () => {
  const c = await guest();
  const day = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  for (const [course, targetDate] of [['hack', day(9)], ['kanji', '2026-02-31'], ['kanji', ''], ['kanji', day(-1)], ['kanji', day(5000)]]) {
    assert.equal((await c.form('/plan', { course, gradeTo: 1, targetDate, start: 0 })).status, 400, `${course} ${targetDate}`);
  }
  for (const course of ['all', 'base', 'kanji', 'grammar', 'word', 'game']) {
    assert.equal((await c.form('/plan', { course, gradeTo: 2, targetDate: day(9), start: 0 })).status, 302, course);
    assert.equal((await c.page('/home')).status, 200, course);
  }
  const [[plan]] = await pool.query('SELECT course, target_date FROM plans WHERE user_id = ?', [c.id]);
  assert.deepEqual([plan.course, plan.target_date], ['game', day(9)]);
});

test('메인에 보여 줄 걸음 수는 고를 수 있고, 자동이나 범위 밖 값은 정해진 대로 처리한다', async () => {
  const c = await guest();
  const day = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  assert.equal((await c.form('/plan', { course: 'all', gradeTo: 1, targetDate: day(30), start: 0, tasksPerDay: '2' })).status, 302);
  const [[two]] = await pool.query('SELECT tasks_per_day FROM plans WHERE user_id = ?', [c.id]);
  assert.equal(two.tasks_per_day, 2);
  assert.equal((await c.form('/plan', { course: 'all', gradeTo: 1, targetDate: day(30), start: 0, tasksPerDay: '' })).status, 302);
  const [[auto]] = await pool.query('SELECT tasks_per_day FROM plans WHERE user_id = ?', [c.id]);
  assert.equal(auto.tasks_per_day, null);
  assert.equal((await c.form('/plan', { course: 'all', gradeTo: 1, targetDate: day(30), start: 0, tasksPerDay: '20' })).status, 400);
});

test('게임 코스: 앞 판을 깨야 다음 판이 열리고, 이상한 결과는 거절한다', async () => {
  const c = await guest();
  const [cards] = await pool.query('SELECT id FROM items WHERE type = "kana" LIMIT 12');
  const results = cards.map(({ id }) => ({ id, ok: true }));
  const send = (over = {}) => c.api('/api/games', { game: 'rain', stage: { world: 'hira', n: 1 }, results, score: 100, won: true, ...over });
  for (const bad of [{ score: -1 }, { score: 1e9 }, { score: '10' }, { game: 'hack' }, { game: 'match' }, { results: 'x' }, { results: [{ id: '1', ok: true }] }, { stage: { world: 'x', n: 1 } }]) {
    assert.equal((await send(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await send({ game: 'match', stage: { world: 'hira', n: 2 } })).status, 403);
  const lost = (await send({ won: false })).body;
  assert.equal(lost.stars, 0);
  const won = (await send()).body;
  assert.deepEqual([won.stars, won.xp], [3, 56]);
  assert.equal((await send()).body.xp, 36);
  assert.equal((await c.page('/games/stage/hira/2')).status, 200);
});

test('쓰기 기록: 경험치는 글자마다 하루 한 번만 준다', async () => {
  const c = await guest();
  const [[k]] = await pool.query('SELECT id FROM items WHERE type = "kanji" AND front = "水"');
  assert.equal((await c.api('/api/writings', { itemId: k.id, misses: 0, named: true })).body.xp, 8);
  assert.equal((await c.api('/api/writings', { itemId: k.id, misses: 0, named: true })).body.xp, 0);
  assert.equal((await c.api('/api/writings', { itemId: k.id, misses: -1, named: true })).status, 400);
  assert.equal((await c.api('/api/writings', { itemId: 0, misses: 0, named: true })).status, 404);
});

test('단어장: 바로 맞히고 별표로 모은다', async () => {
  const c = await guest();
  const [[w]] = await pool.query('SELECT id, front, meaning FROM items WHERE type = "word" LIMIT 1');
  assert.equal((await c.api('/api/wordbook/check', { itemId: w.id, choice: w.meaning })).body.correct, true);
  assert.equal((await c.api('/api/wordbook/check', { itemId: w.id, choice: '아닌 뜻' })).body.answer, w.meaning);
  assert.equal((await c.api('/api/wordbook/check', { itemId: 'x', choice: 'a' })).status, 404);
  await c.api('/api/wordbook/star', { itemId: w.id, on: true });
  await c.api('/api/wordbook/star', { itemId: w.id, on: true });
  const count = async () => (await pool.query('SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ?', [c.id]))[0][0].n;
  assert.equal(await count(), 1);
  await c.api('/api/wordbook/star', { itemId: w.id, on: false });
  assert.equal(await count(), 0);
});

test('내 노래: 가사에서 배울 것을 찾고, 넣은 사람만 볼 수 있다', async () => {
  const a = await guest(); const b = await guest();
  await a.page('/songs');
  const res = await a.form('/songs', { title: '<b>연습</b>', artist: '', url: 'https://youtu.be/abcdefghijk', lyrics: '水を飲みたいけど' });
  const url = res.headers.get('location');
  const { html } = await a.page(url);
  assert.match(html, /〜たいです/);
  assert.ok(!html.includes('<b>연습</b>'));
  assert.equal((await b.page(url)).status, 404);
  await b.form(`${url}/delete`, {});
  assert.equal((await a.page(url)).status, 200);
  assert.equal((await a.form('/songs', { title: 'x', url: 'https://evil.example/', lyrics: '' })).status, 400);
  await a.form(`${url}/delete`, {});
  assert.equal((await a.page(url)).status, 404);
});

const LYRICS = '朝の電車に揺られながら\n아침 전철에 흔들리면서\n昨日の夢を思い出していた\n키노-노 유메오\n어제 꾼 꿈을 떠올리고 있었어\n\n運命(さだめ)なんて信じなかった\nもう迷わない <b>泣かないよ</b>\n君に会いたい 会いに行こう';

test('노래 가사: 앱에 있는 노래에도 넣을 수 있고, 나에게만 분석과 퀴즈와 따라 부르기가 열린다', async () => {
  const a = await guest(); const b = await guest();
  await a.page('/songs/feelingood');
  assert.equal((await a.form('/songs/feelingood/lyrics', { lyrics: '한국어만 있는 글' })).status, 400);
  assert.equal((await a.form('/songs/feelingood/lyrics', { lyrics: LYRICS })).status, 302);
  const { html } = await a.page('/songs/feelingood');
  assert.match(html, /아침 전철에 흔들리면서/);
  assert.match(html, /덴샤니/);
  assert.match(html, /<rt>さだめ<\/rt>/);
  assert.match(html, /hl-pastneg/);
  assert.ok(!html.includes('<b>泣'));
  assert.ok(!(await b.page('/songs/feelingood')).html.includes('덴샤니'));

  const [[row]] = await pool.query('SELECT id FROM my_songs WHERE user_id = ? AND slug = "feelingood"', [a.id]);
  assert.equal((await a.page(`/songs/mine/${row.id}/sing`)).status, 200);
  assert.equal((await b.page(`/songs/mine/${row.id}/sing`)).status, 404);
  assert.equal((await a.page(`/games/play/match?deck=mysong:${row.id}`)).status, 200);
  assert.equal((await b.page(`/games/play/match?deck=mysong:${row.id}`)).status, 404);
  assert.equal((await b.api('/api/quiz', { mode: 'set', source: `mysong:${row.id}` })).status, 404);
  const quiz = await a.api('/api/quiz', { mode: 'set', source: `mysong:${row.id}` });
  assert.equal(quiz.status, 201);
  for (const [index, q] of (await stored(quiz.body.id)).questions.entries()) {
    assert.equal((await a.api(`/api/quiz/${quiz.body.id}/answers`, { index, answer: solve(q) })).body.correct, true, q.prompt);
  }

  const sing = `/api/songs/${row.id}/singing`;
  assert.deepEqual((await a.api(sing, { sung: 1 })).body, { sung: 1, xp: 20 });
  assert.deepEqual((await a.api(sing, { sung: 1 })).body, { sung: 1, xp: 0 });
  for (const bad of [{}, { sung: 4 }, { marks: ['x'] }, { marks: [-1] }]) assert.equal((await a.api(sing, bad)).status, 400);
  assert.equal((await b.api(sing, { sung: 2 })).status, 404);
  assert.equal((await a.api(sing, { marks: [1, 2, 3, 4, 5] })).status, 200);
  assert.match((await a.page(`/songs/mine/${row.id}/sing`)).html, /"marks":\[1,2,3,4,5\]/);
  await a.form('/songs/feelingood/lyrics', { lyrics: '空が青い' });
  assert.match((await a.page(`/songs/mine/${row.id}/sing`)).html, /"marks":null/); // 가사를 바꾸면 박자도 새로 맞춘다
});

test('한자 도장: 정해진 비율을 넘겨야 관문을 통과한다', async () => {
  const c = await guest();
  const play = async (source, misses) => {
    const { body: quiz } = await c.api('/api/quiz', { mode: 'set', source });
    const { questions } = await stored(quiz.id);
    for (const [index, q] of questions.entries()) {
      if (index < misses) await c.api(`/api/quiz/${quiz.id}/answers`, { index, answer: wrongAnswer(q) });
      await c.api(`/api/quiz/${quiz.id}/answers`, { index, answer: solve(q) });
    }
    return (await c.api(`/api/quiz/${quiz.id}/finish`)).body;
  };
  const low = await play('dojo:1:meaning', 5); // 20문제 가운데 15개
  assert.deepEqual([low.total, low.need, low.passed], [20, 16, false]);
  assert.equal((await play('dojo:1:meaning', 4)).passed, true);
  const [rows] = await pool.query('SELECT segment FROM segment_clears WHERE user_id = ?', [c.id]);
  assert.deepEqual(rows.map((r) => r.segment), ['dojo:1:meaning']);
  assert.equal((await play('spartan', 0)).total, 30);
});

test('한자가 익으면 복습에서 문장 속 한자를 묻는다', async () => {
  const c = await guest();
  const [kanji] = await pool.query("SELECT id FROM items WHERE type = 'kanji' AND deck = 'core' AND level = 5 LIMIT 6");
  for (const { id } of kanji) await pool.query("INSERT INTO reviews (user_id, item_id, box, correct, wrong, due_at, last_at) VALUES (?, ?, 4, 4, 0, '2020-01-01', '2020-01-01')", [c.id, id]);
  const { body } = await c.api('/api/quiz', { mode: 'review' });
  const { questions } = await stored(body.id);
  assert.equal(questions.length, 6);
  for (const q of questions) { assert.match(q.kind, /^sentence-/); assert.match(q.prompt, /⟦.+⟧/); }
});

test('대답 연습: 자신 있으면 한 단계 오르고, 앞지를 수는 없다', async () => {
  const c = await guest();
  const id = 'hello-1';
  assert.equal((await c.api('/api/answers', { id, stage: 4, ok: true })).body.stage, 2); // 아직 1단계라 한 단계만 오른다
  assert.equal((await c.api('/api/answers', { id, stage: 2, ok: true })).body.stage, 3);
  assert.equal((await c.api('/api/answers', { id, stage: 3, ok: false })).body.stage, 2);
  for (const stage of [2, 3]) await c.api('/api/answers', { id, stage, ok: true });
  assert.equal((await c.api('/api/answers', { id, stage: 4, ok: true })).body.sure, true);
  for (const bad of [{ id: 'x', stage: 1, ok: true }, { id, stage: 9, ok: true }, { id, stage: 1, ok: 'yes' }]) assert.equal((await c.api('/api/answers', bad)).status, 400);
});

test('회화와 끝말잇기 점수: 이상한 값은 거절하고 경험치에는 상한이 있다', async () => {
  const c = await guest();
  for (const score of [-1, 1.5, '10', 1e9, null]) assert.equal((await c.api('/api/games/shiritori', { score })).status, 400);
  assert.equal((await c.api('/api/talk/cafe/records', { score: 5 })).status, 400);
  assert.equal((await c.api('/api/talk/cafe/records', { score: 3 })).body.xp, 45);
  assert.equal((await c.api('/api/talk/cafe/records', { score: 4 })).body.xp, 15);
  assert.equal((await c.api('/api/talk/cafe/records', { score: 4 })).body.xp, 0);
});

test('손님이 가입하면 기록을 이어받고 다시 로그인할 수 있다', async () => {
  const c = await guest();
  await c.api('/api/talk/cafe/records', { score: 4 });
  const loginId = `t_${Date.now()}`;
  await c.page('/signup');
  assert.equal((await c.form('/signup', { loginId, password: 'short', nickname: '테스터' })).status, 400);
  assert.equal((await c.form('/signup', { loginId, password: 'long-enough-1', nickname: '테스터' })).status, 302);
  const [[u]] = await pool.query('SELECT * FROM users WHERE id = ?', [c.id]);
  assert.deepEqual([u.xp, u.is_guest, u.login_id], [60, 0, loginId]);
  assert.notEqual(u.password_hash, 'long-enough-1');

  const other = client();
  await other.page('/login');
  assert.equal((await other.form('/login', { loginId, password: 'wrong-password' })).status, 401);
  assert.equal((await other.form('/login', { loginId, password: 'long-enough-1' })).status, 302);
  assert.match((await other.page('/home')).html, /테스터/);

  const dup = client();
  await dup.page('/signup');
  assert.equal((await dup.form('/signup', { loginId, password: 'long-enough-1', nickname: '둘째' })).status, 409);
});

test('배우기를 마치면 한 번만 경험치를 받고 모르는 구간은 거절한다', async () => {
  const c = await guest();
  for (const url of ['/kanji/step/1/chars/', '/grammar/te/learn', '/learn/1/word', '/kanji/step/1/sentence']) assert.equal((await c.page(url)).status, 200, url);
  const first = await c.api('/api/learned', { key: '0:learn:topic:te' });
  assert.deepEqual([first.status, first.body.xp], [201, 15]);
  assert.equal((await c.api('/api/learned', { key: '0:learn:topic:te' })).body.xp, 0);
  for (const key of ['0:learn:topic:none', '1:kanji', '', null]) assert.ok([400, 404].includes((await c.api('/api/learned', { key })).status), String(key));
});

/** 문제를 모두 풀고 끝낸다. wrong에 든 번호는 한 번 틀린 뒤에 맞힌다. */
async function clear(c, options, wrong = []) {
  const started = await c.api('/api/quiz', options);
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const { id } = started.body;
  const { questions } = await stored(id);
  for (const [index, q] of questions.entries()) {
    if (wrong.includes(index)) await c.api(`/api/quiz/${id}/answers`, { index, answer: wrongAnswer(q) });
    const { body } = await c.api(`/api/quiz/${id}/answers`, { index, answer: solve(q) });
    assert.ok(body.correct ?? body.recorded, q.kind);
  }
  return { id, questions, public: started.body, ...(await c.api(`/api/quiz/${id}/finish`)).body };
}

test('이어지는 한자 수업: 새 한자를 배우고 바로 풀면 다음 수업으로 이어진다', async () => {
  const c = await guest();
  await c.page('/kanji');
  const first = await clear(c, { mode: 'set', source: 'path:1:1' });
  assert.ok(first.questions.filter((q) => q.intro).length >= 3);
  assert.match(first.next.href, /path:1:2/);
  await clear(c, { mode: 'set', source: 'path:1:2' });
  const last = await clear(c, { mode: 'set', source: 'path:1:3' });
  assert.match(last.next.href, /dojo:1:kun/);
  const [clears] = await pool.query('SELECT segment FROM segment_clears WHERE user_id = ?', [c.id]);
  assert.ok(clears.some((r) => r.segment === 'dojo:1:meaning'));
  for (const drill of ['kun', 'on', 'mean', 'word', 'spell', 'blank', 'sentence']) assert.ok((await c.api('/api/quiz', { mode: 'set', source: `drill:n5:${drill}` })).body.questions.length >= 10, drill);
  assert.equal((await c.api('/api/quiz', { mode: 'set', source: 'path:1:4' })).status, 404);
  assert.equal((await c.api('/api/quiz', { mode: 'set', source: 'drill:n5:x' })).status, 404);
});

test('복습 노트: 틀린 문제와 모르는 문제가 모이고, 두 번 이어서 맞히면 정리된다', async () => {
  const c = await guest(); const other = await guest();
  await c.page('/notes');
  const quiz = await clear(c, { mode: 'set', source: 'path:1:1' }, [0, 2]);
  assert.equal((await c.api('/api/notes', { quizId: quiz.id, index: 5, on: true })).status, 200);
  assert.equal((await other.api('/api/notes', { quizId: quiz.id, index: 5, on: true })).status, 404);
  const rows = async () => (await pool.query('SELECT * FROM notes WHERE user_id = ? ORDER BY id', [c.id]))[0];
  assert.deepEqual((await rows()).map((r) => [r.wrong, r.unsure]), [[1, 0], [1, 0], [0, 1]]);
  assert.equal((await c.page('/notes')).status, 200);
  const [note] = await rows();
  assert.equal((await other.api(`/api/notes/${note.id}`, { memo: '남의 것' })).status, 404);
  await c.api(`/api/notes/${note.id}`, { memo: '첫 글자를 보자' });
  await clear(c, { mode: 'set', source: 'notes:wrong' });
  assert.equal((await rows()).filter((r) => r.streak >= 2).length, 0);
  await clear(c, { mode: 'set', source: 'notes:wrong' });
  assert.equal((await rows()).filter((r) => r.streak >= 2).length, 2);
  assert.equal((await rows())[0].memo, '첫 글자를 보자');
  assert.equal((await c.api('/api/quiz', { mode: 'set', source: 'notes:wrong' })).status, 409);
});

test('JLPT 모의시험: 정답을 숨기고, 끝나면 배점대로 점수와 약한 영역을 알려 준다', async () => {
  const c = await guest();
  await c.page('/jlpt?level=2');
  const started = (await c.api('/api/quiz', { mode: 'exam', source: 'jlpt:2:full' })).body;
  assert.ok(started.limit >= 1800);
  assert.ok(started.questions.every((q) => !('answer' in q) && !('explain' in q) && !('right' in q) && !q.said));
  assert.ok(!/\{[^{}]+\/[^{}]+\}/.test(JSON.stringify(started.questions.map((q) => [q.ask, q.passage, q.prompt]))), 'N2 시험지에는 후리가나가 없다');
  const { questions } = await stored(started.id);
  assert.deepEqual([...new Set(questions.map((q) => q.section))], ['vocab', 'grammar', 'reading', 'listening']);
  for (const [index, q] of questions.entries()) {
    if (q.section === 'listening') break; // 시간이 모자라 청해를 풀지 못한 셈
    assert.deepEqual((await c.api(`/api/quiz/${started.id}/answers`, { index, answer: solve(q) })).body, { recorded: true });
  }
  const done = (await c.api(`/api/quiz/${started.id}/finish`)).body;
  assert.deepEqual(done.exam.parts.map((p) => p.score), [60, 60, 0]);
  assert.deepEqual([done.exam.score, done.exam.line, done.exam.pass], [120, 90, false]); // 총점을 넘어도 한 영역이 모자라면 불합격
  assert.match(done.next.href, /jlpt:2:listening/);
  assert.match((await c.page('/jlpt')).html, /120점/);

  const late = (await c.api('/api/quiz', { mode: 'exam', source: 'jlpt:5:full' })).body;
  await pool.query('UPDATE quiz_sessions SET created_at = DATE_SUB(created_at, INTERVAL 2 HOUR) WHERE id = ?', [late.id]);
  assert.equal((await c.api(`/api/quiz/${late.id}/answers`, { index: 0, answer: 0 })).status, 409);
  assert.equal((await c.api('/api/quiz', { mode: 'exam', source: 'jlpt:6:full' })).status, 400);
});

test('JLPT 영역 연습: 급수마다 네 영역이 모두 나오고 다음 영역으로 이어진다', async () => {
  const c = await guest();
  await c.page('/jlpt');
  for (const level of [5, 4, 3, 2, 1]) for (const section of ['vocab', 'grammar', 'reading', 'listening']) {
    const { status, body } = await c.api('/api/quiz', { mode: 'set', source: `jlpt:${level}:${section}` });
    assert.equal(status, 201); assert.ok(body.questions.length >= 4, `${level} ${section}`);
  }
  const read = await clear(c, { mode: 'set', source: 'jlpt:3:reading' }, [0]);
  assert.match(read.next.href, /jlpt:3:listening/);
  const { html } = await c.page('/notes');
  assert.match(html, /"passage":\[\[/);
  assert.equal((await c.api('/api/quiz', { mode: 'set', source: 'jlpt:3:x' })).status, 404);
});

test('노래 배우기: 단어, 한자, 문법 차례로 이어지고 시각이 적힌 가사는 박자를 그대로 쓴다', async () => {
  const c = await guest();
  const { html } = await c.page('/songs/lemon');
  assert.ok(html.indexOf('id="story"') < html.indexOf('id="words"') && html.indexOf('id="words"') < html.indexOf('id="kanji"') && html.indexOf('id="kanji"') < html.indexOf('id="patterns"') && html.indexOf('id="patterns"') < html.indexOf('id="lyrics"') && html.indexOf('id="lyrics"') < html.indexOf('id="sing"'));
  assert.equal((await c.page('/songs/lemon/learn/word/1')).status, 200);
  assert.equal((await c.page('/songs/lemon/learn/word/99')).status, 404);
  const done = await clear(c, { mode: 'set', source: 'song:lemon:word:1' });
  assert.match(done.next.href, /\/songs\/lemon\/learn\//);
  await c.form('/songs/lemon/lyrics', { lyrics: '[00:05.50]朝の駅で待っている\n아침 역에서 기다려\n[01:10.00]白い雲が流れた' });
  const [[row]] = await pool.query('SELECT id FROM my_songs WHERE user_id = ?', [c.id]);
  assert.match((await c.page(`/songs/mine/${row.id}/sing`)).html, /"marks":\[5.5,70\]/);
  assert.equal((await c.api(`/api/songs/${row.id}/singing`, { marks: [6, 71], fixed: [0] })).status, 200);
  assert.match((await c.page(`/songs/mine/${row.id}/sing`)).html, /"marks":\[6,71\],"fixed":\[0\]/);
});

test('시험에 잘 나오는 한자는 묶음을 마치면 다음 묶음으로 이어진다', async () => {
  const c = await guest();
  const first = await clear(c, { mode: 'set', source: 'hot:n4:1' });
  assert.match(first.next.href, /hot:n4:2$/);
  const html = (await c.page('/kanji/hot')).html;
  assert.match(html, /1\/25</);
  assert.match(html, /기출 횟수가 아니라/);
  const exam = (await c.api('/api/quiz', { mode: 'set', source: 'hot:n1:test' })).body;
  assert.equal(exam.questions.length, 20);
  for (const source of ['hot:n4:26', 'hot:n4:0', 'hot:n6:1', 'hot:x', 'drill:h6:kun']) assert.equal((await c.api('/api/quiz', { mode: 'set', source })).status, 404, source);
});

test('지난 세션을 지우다 DB 오류가 나도 서버가 꺼지지 않는다', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  t.mock.method(store, 'query', async () => { throw Object.assign(new Error('꺼진 DB'), { code: 'ECONNREFUSED' }); });
  await store.clearExpiredSessions(); // 시계가 부르는 함수라 오류를 던지면 받을 곳이 없다
  assert.match(String(log.mock.calls[0].arguments), /ECONNREFUSED/);
});

test('교착으로 취소된 저장은 다시 하고, 연결이 끊기면 처음 오류를 알린 뒤 다음 저장은 이어진다', async () => {
  let tries = 0;
  assert.equal(await withTransaction(async () => {
    tries += 1;
    if (tries < 3) throw Object.assign(new Error('교착'), { code: 'ER_LOCK_DEADLOCK' });
    return tries;
  }), 3);
  await assert.rejects(withTransaction((conn) => conn.query('KILL CONNECTION_ID()').catch(() => {}).then(() => conn.query('SELECT 1')).catch(() => { throw new Error('처음 오류'); })), /처음 오류/);
  assert.equal(await withTransaction(async (conn) => (await conn.query('SELECT 1 AS n'))[0][0].n), 1);
});

test('토큰이 맞지 않으면 화면과 쿠키에 맞는 방법을 알려 준다', async () => {
  const c = await guest();
  const bad = { 'x-csrf-token': 'old' };
  assert.match((await c.api('/api/learned', { key: '1:learn:kana' }, bad)).body.error, /새로고침한 뒤/);
  const old = await c.form('/plan', { _csrf: 'old' }); // 이 화면에서 새로고침하면 예전 토큰을 또 보낸다
  assert.equal(old.status, 403);
  assert.match(await old.text(), /이전 화면으로 돌아가/);
  const blocked = await fetch(`${base}/guest`, { method: 'POST' });
  assert.equal(blocked.status, 403);
  assert.match(await blocked.text(), /쿠키를 허용했는지/);
});
