/* 회화와 끝말잇기, 게임 최고 기록 */
const { pool, withTransaction } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { recordStudy } = require('./progress');
const { shuffle } = require('./questions');
const { toHiragana } = require('../shared/kana');
const { HttpError } = require('../middleware/errors');

async function bestScores(userId) {
  const [rows] = await pool.query('SELECT game, MAX(score) AS best FROM game_records WHERE user_id = ? GROUP BY game', [userId]);
  return Object.fromEntries(rows.map((r) => [r.game, r.best]));
}

/** 끝말잇기에 쓸 낱말. 읽기가 두 글자 이상인 명사만 쓴다. */
async function shiritoriWords() {
  const seen = new Set();
  const out = [];
  const add = (front, reading, meaning) => {
    const r = toHiragana(reading || '');
    if (r.length < 2 || /[^ぁ-んー]/.test(r) || seen.has(r)) return;
    seen.add(r); out.push({ front, reading: r, meaning });
  };
  for (const i of await itemsRepo.sameType(['word'])) if (i.detail.pos === '명사') add(i.front, i.reading, i.meaning);
  // 한자의 예시 단어 가운데 가나로 끝나는 것은 동사나 형용사라서 뺀다
  for (const i of await itemsRepo.sameType(['kanji'])) if (i.detail.ex && /^[一-龯々]+$/.test(i.detail.ex.word)) add(i.detail.ex.word, i.detail.ex.reading, i.detail.ex.meaning);
  return out;
}
async function finishShiritori(user, score) {
  if (!Number.isInteger(score) || score < 0 || score > 500) throw new HttpError(400, '점수를 저장할 수 없어요.');
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const [[row]] = await conn.query('SELECT MAX(score) AS best FROM game_records WHERE user_id = ? AND game = "shiritori"', [user.id]);
    const xp = Math.min(score * 3, 60);
    await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, "shiritori", ?, ?)', [user.id, score, new Date()]);
    if (xp) await recordStudy(conn, user.id, { xp });
    return { xp, previousBest: row.best };
  });
}

/* 회화 */
async function dialogues(userId) {
  const [rows] = await pool.query(
    `SELECT d.slug, d.day, d.title, d.place, d.intro, JSON_LENGTH(d.turns) AS turns, MAX(g.score) AS best
     FROM dialogues d LEFT JOIN game_records g ON g.game = CONCAT('talk:', d.slug) AND g.user_id = ?
     GROUP BY d.slug ORDER BY d.day`, [userId]);
  return rows;
}
async function dialogue(slug) {
  const [[row]] = await pool.query('SELECT * FROM dialogues WHERE slug = ?', [slug]);
  if (!row) throw new HttpError(404, '없는 회화예요.');
  return { ...row, turns: row.turns.map((t) => ({ ...t, choices: shuffle(t.choices) })) };
}
async function finishDialogue(user, slug, score) {
  const d = await dialogue(slug);
  if (!Number.isInteger(score) || score < 0 || score > d.turns.length) throw new HttpError(400, '점수를 저장할 수 없어요.');
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const game = `talk:${slug}`;
    const [[row]] = await conn.query('SELECT MAX(score) AS best FROM game_records WHERE user_id = ? AND game = ?', [user.id, game]);
    // 같은 회화를 반복해 경험치를 쌓지 못하게, 최고 점수를 넘긴 만큼만 준다
    const xp = 15 * Math.max(0, score - (row.best ?? 0));
    await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, ?, ?, ?)', [user.id, game, score, new Date()]);
    await recordStudy(conn, user.id, { xp });
    return { xp, score, total: d.turns.length };
  });
}

module.exports = { shiritoriWords, finishShiritori, bestScores, dialogues, dialogue, finishDialogue };
