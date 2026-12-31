/* 획순 자료와 쓰기 기록 */
const path = require('path');
const { pool, withTransaction } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { recordStudy, koreaDate } = require('./progress');
const { saveReview } = require('./reviews');
const { shuffle, overlaps } = require('./questions');
const { HttpError } = require('../middleware/errors');

const STROKES = require(path.join(__dirname, '../../data/strokes/strokes.json'));
const XP = { write: 5, perfect: 3 };
const PASS_MISSES = 2;

const strokesOf = (chars) => Object.fromEntries([...new Set(chars)].filter((c) => STROKES[c]).map((c) => [c, STROKES[c]]));
const canWrite = (item) => item.front.length === 1 && Boolean(STROKES[item.front]);

/** 쓰기 연습에 쓸 글자. 외워 쓴 뒤 바로 물어볼 보기도 함께 만든다. */
async function sheet(items) {
  const list = items.filter(canWrite);
  if (!list.length) throw new HttpError(404, '쓸 수 있는 글자가 없어요.');
  const peers = await itemsRepo.sameType([...new Set(list.map((i) => i.type))]);
  const name = (i) => (i.type === 'kana' ? `${i.meaning} (${i.reading})` : i.meaning);
  return list.map((item) => {
    const wrongs = [...new Set(shuffle(peers.filter((p) => p.type === item.type && p.deck === 'core' && p.id !== item.id
      && (item.type === 'kana' ? p.reading !== item.reading : !overlaps(p.meaning, item.meaning)))).slice(0, 8).map(name))].slice(0, 3);
    return {
      id: item.id, type: item.type, char: item.front, name: name(item), choices: shuffle([name(item), ...wrongs]),
      on: item.detail.on || '', kun: item.detail.kun || '', hint: item.detail.hint || '', ex: item.detail.ex || null,
      speech: item.detail.ex?.reading || item.front, strokes: STROKES[item.front],
    };
  });
}

async function record(user, { itemId, misses, named }) {
  if (!Number.isInteger(itemId) || !Number.isInteger(misses) || misses < 0 || misses > 999 || typeof named !== 'boolean') {
    throw new HttpError(400, '기록을 저장할 수 없어요.');
  }
  const [item] = await itemsRepo.byIds([itemId]);
  if (!item || !canWrite(item)) throw new HttpError(404, '없는 글자예요.');
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const now = new Date();
    const today = koreaDate(now);
    const [[prev]] = await conn.query('SELECT last_date FROM writings WHERE user_id = ? AND item_id = ? FOR UPDATE', [user.id, itemId]);
    // 같은 글자를 반복해 써도 경험치는 하루에 한 번만 준다
    const xp = prev?.last_date === today ? 0 : XP.write + (misses === 0 ? XP.perfect : 0);
    await conn.query(
      `INSERT INTO writings (user_id, item_id, times, best_misses, last_date) VALUES (?, ?, 1, ?, ?)
       ON DUPLICATE KEY UPDATE times = times + 1, best_misses = LEAST(best_misses, VALUES(best_misses)), last_date = VALUES(last_date)`,
      [user.id, itemId, misses, today]);
    await saveReview(conn, user.id, itemId, named && misses <= PASS_MISSES, now);
    await recordStudy(conn, user.id, { xp, answers: 1, correct: named ? 1 : 0 }, now);
    return { xp };
  });
}

/** 써 본 글자. 값은 가장 적게 틀린 횟수 */
async function written(userId) {
  const [rows] = await pool.query('SELECT item_id, best_misses FROM writings WHERE user_id = ?', [userId]);
  return new Map(rows.map((r) => [r.item_id, r.best_misses]));
}

module.exports = { strokesOf, sheet, record, written, canWrite };
