/* 복습 노트: 모르는 문제, 오답, 즐겨찾기를 한곳에 모은다. */
const { pool } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { shuffle, withRuby } = require('./questions');
const study = require('./study');
const Ruby = require('../shared/ruby');
const { HttpError } = require('../middleware/errors');

const SOLVED = 2; // 이만큼 이어서 맞히면 오답에서 뺀다
const LIST = 100; // 한 번에 보여 주는 수
const QUIZ = 20;
const MEMO = 300;
const idOf = (id) => (Number.isSafeInteger(Number(id)) ? Number(id) : 0);
const OPEN = `(unsure = 1 OR (wrong > 0 AND streak < ${SOLVED}))`;

/** 같은 문제인지 가리는 이름. 항목이 없는 활용 문제 등은 물음과 글로 가린다. */
const keyOf = (q, itemKey) => `${itemKey || q.type}|${q.kind}|${Ruby.toPlain(q.prompt)}`.slice(0, 190);
const itemKeyOf = async (conn, q) => (q.itemId ? (await conn.query('SELECT item_key FROM items WHERE id = ?', [q.itemId]))[0][0]?.item_key || null : null);
/** 고른 답을 글로 바꾼다. */
function pickedText(q, value) {
  if (Array.isArray(value)) return value.map((i) => q.choices[i] ?? '').join('').slice(0, 300);
  return Number.isInteger(value) ? String(q.choices[value] ?? '').slice(0, 300) : '';
}

async function stateOf(conn, userId, q) {
  const key = keyOf(q, await itemKeyOf(conn, q));
  const [[row]] = await conn.query('SELECT unsure FROM notes WHERE user_id = ? AND note_key = ?', [userId, key]);
  const [[star]] = q.itemId ? await conn.query('SELECT item_id FROM bookmarks WHERE user_id = ? AND item_id = ?', [userId, q.itemId]) : [[]];
  return { unsure: Boolean(row?.unsure), itemId: q.itemId || null, starred: Boolean(star) };
}

const insert = (conn, userId, q, key, itemKey, now) => {
  const { itemId, intro, ...keep } = q;
  return conn.query(`INSERT INTO notes (user_id, note_key, item_key, question, picked, unsure, wrong, streak, memo, updated_at) VALUES (?, ?, ?, ?, '', 0, 0, 0, '', ?)
    ON DUPLICATE KEY UPDATE question = VALUES(question), updated_at = VALUES(updated_at)`, [userId, key, itemKey, JSON.stringify(keep), now]);
};
/** 처음 푼 결과를 적는다. 틀리면 오답에 넣고, 노트에 있던 문제를 맞히면 해결에 가까워진다. */
async function record(conn, userId, q, { correct, value, gaveUp, now }) {
  const itemKey = await itemKeyOf(conn, q);
  const key = keyOf(q, itemKey);
  if (correct) await conn.query('UPDATE notes SET streak = streak + 1 WHERE user_id = ? AND note_key = ? AND wrong > 0 AND streak < ?', [userId, key, SOLVED]);
  else {
    await insert(conn, userId, q, key, itemKey, now);
    await conn.query(`UPDATE notes SET wrong = wrong + 1, streak = 0, picked = ?${gaveUp ? ', unsure = 1' : ''} WHERE user_id = ? AND note_key = ?`, [pickedText(q, value), userId, key]);
  }
  return stateOf(conn, userId, q);
}

/** 퀴즈에서 '이해 안 돼요'를 켜고 끈다. */
async function mark(user, quizId, index, on) {
  if (typeof quizId !== 'string' || !Number.isInteger(index) || typeof on !== 'boolean') throw new HttpError(400, '담을 수 없는 문제예요.');
  const [[s]] = await pool.query('SELECT questions, results FROM quiz_sessions WHERE id = ? AND user_id = ?', [quizId, user.id]);
  const q = s?.questions[index];
  if (!q || !s.results[index]) throw new HttpError(404, '아직 풀지 않은 문제예요.');
  const itemKey = await itemKeyOf(pool, q);
  const key = keyOf(q, itemKey);
  if (on) await insert(pool, user.id, q, key, itemKey, new Date());
  await pool.query('UPDATE notes SET unsure = ? WHERE user_id = ? AND note_key = ?', [on ? 1 : 0, user.id, key]);
  return { on };
}

/** 노트에서 고친다. known은 이해했다는 표시, solved는 오답 정리를 끝냈다는 표시다. */
async function edit(user, id, { known, solved, memo }) {
  const [[row]] = await pool.query('SELECT id FROM notes WHERE id = ? AND user_id = ?', [idOf(id), user.id]);
  if (!row) throw new HttpError(404, '노트에 없는 문제예요.');
  if (typeof memo === 'string') await pool.query('UPDATE notes SET memo = ? WHERE id = ?', [memo.trim().slice(0, MEMO), row.id]);
  if (typeof known === 'boolean') await pool.query('UPDATE notes SET unsure = ? WHERE id = ?', [known ? 0 : 1, row.id]);
  if (typeof solved === 'boolean') await pool.query('UPDATE notes SET streak = ? WHERE id = ?', [solved ? SOLVED : 0, row.id]);
  return { ok: true };
}

/** 화면에 보일 모양. 미리보기도 같은 것을 쓴다. */
function view(n) {
  const q = n.question;
  const right = Array.isArray(q.answer) ? '' : q.right || q.choices[q.answer];
  const said = q.lang === 'ja' ? study.soundOf(q.prompt) : '';
  const e = study.dress(q);
  const { script = null, ko = '' } = q.explain;
  return {
    passage: q.passage || null, script, ko, askLang: q.askLang || 'ko',
    id: n.id, type: q.type, ask: study.askOf(q), prompt: q.prompt, lang: q.lang, said, sub: q.sub || '', right, rightLang: q.right ? 'ja' : q.choiceLang || 'ko', rightSaid: right && (q.right || q.choiceLang === 'ja') ? study.soundOf(right) : '',
    picked: n.picked, title: e.title, body: e.body, speech: q.speech, unsure: Boolean(n.unsure), wrong: n.wrong, streak: n.streak, open: n.wrong > 0 && n.streak < SOLVED, memo: n.memo,
  };
}
const frontOf = (i) => i.detail.label || (['word', 'kanji'].includes(i.type) && i.type === 'word' ? withRuby(i) : i.front);
const itemView = (i) => ({
  itemId: i.id, type: i.type, front: frontOf(i), sound: i.type === 'word' ? i.detail.ko || '' : ['grammar', 'usage'].includes(i.type) ? study.nameSound(i.front) : i.type === 'kana' ? '' : study.soundOf(frontOf(i)), meaning: i.type === 'kana' ? `${i.meaning} (${i.reading})` : i.meaning,
  sub: i.type === 'kanji' ? [i.detail.on && `음독 ${i.detail.on}`, i.detail.kun && `훈독 ${i.detail.kun}`].filter(Boolean).join(' / ') : ['grammar', 'usage'].includes(i.type) ? study.paint(i.detail.full) : '',
  speech: i.type === 'word' ? i.reading : ['grammar', 'usage'].includes(i.type) ? Ruby.toPlain(i.detail.full) : i.type === 'kanji' ? i.detail.ex?.reading || i.front : i.front.replace(/[〜…]/g, ''),
  href: i.type === 'kanji' && i.deck === 'core' ? `/kanji/${encodeURIComponent(i.front)}` : null, wrong: i.wrong || 0,
});

/** 복습 노트 화면의 자료 */
async function page(user) {
  const [rows] = await pool.query(`SELECT * FROM notes WHERE user_id = ? AND ${OPEN} ORDER BY updated_at DESC LIMIT ?`, [user.id, LIST * 2]);
  const [[solved]] = await pool.query(`SELECT COUNT(*) AS n FROM notes WHERE user_id = ? AND wrong > 0 AND streak >= ${SOLVED}`, [user.id]);
  const [stars, weak, [past]] = await Promise.all([itemsRepo.starredList(user.id, LIST), itemsRepo.weakest(user.id, 30), pool.query('SELECT item_key FROM notes WHERE user_id = ? AND wrong > 0', [user.id])]);
  // 노트가 생기기 전에 틀린 것도 빠지지 않게 자주 틀리는 항목을 함께 보여 준다
  const noted = new Set(past.map((r) => r.item_key)); // 이미 정리한 것도 다시 꺼내지 않는다
  return { notes: rows.map(view), stars: stars.map(itemView), weak: weak.filter((i) => !noted.has(i.key)).map(itemView), solved: solved.n };
}

/** 모은 문제를 다시 푼다. kind는 unsure, wrong, all */
async function questions(user, kind) {
  const where = { __proto__: null, unsure: 'unsure = 1', wrong: `wrong > 0 AND streak < ${SOLVED}`, all: OPEN }[kind];
  if (!where) throw new HttpError(400, '없는 문제 묶음이에요.');
  const [rows] = await pool.query(`SELECT n.question, i.id AS iid FROM notes n LEFT JOIN items i ON i.item_key = n.item_key WHERE n.user_id = ? AND ${where} ORDER BY n.updated_at DESC LIMIT 60`, [user.id]);
  return shuffle(rows).slice(0, QUIZ).map(({ question: q, iid }) => {
    if (Array.isArray(q.answer)) return { ...q, itemId: iid, choices: shuffle(q.choices) };
    if (q.fixed) return { ...q, itemId: iid }; // 소리로 들려주는 보기는 차례를 바꿀 수 없다
    const right = q.choices[q.answer];
    const choices = shuffle(q.choices);
    return { ...q, itemId: iid, choices, answer: choices.indexOf(right) };
  });
}
const count = async (userId) => (await pool.query(`SELECT COUNT(*) AS n FROM notes WHERE user_id = ? AND ${OPEN}`, [userId]))[0][0].n;

module.exports = { SOLVED, keyOf, pickedText, view, itemView, stateOf, record, mark, edit, page, questions, count };
