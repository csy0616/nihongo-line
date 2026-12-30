const { pool } = require('../config/db');
const { koreaDate } = require('../shared/dates');

const toItem = (row) => ({
  id: row.id, type: row.type, day: row.day, deck: row.deck, level: row.level,
  front: row.front, reading: row.reading, meaning: row.meaning, detail: row.detail,
  ...(row.box === undefined ? {} : { box: row.box }),
  ...(row.item_key ? { key: row.item_key } : {}),
  ...(row.wrong === undefined ? {} : { wrong: row.wrong }),
  ...(row.starred === undefined ? {} : { starred: Boolean(row.starred) }),
});
const all = async (sql, params) => (await pool.query(sql, params))[0].map(toItem);

const byDay = (day, types) => all(
  'SELECT * FROM items WHERE deck = "core" AND day = ? AND type IN (?) ORDER BY type, sort', [day, types]);

const byIds = (ids) => (ids.length ? all('SELECT * FROM items WHERE id IN (?)', [ids]) : Promise.resolve([]));

/** 문형 이름이나 글자로 찾는다. 기본 자료에서만 찾는다. */
const byFronts = (types, fronts) => (fronts.length
  ? all('SELECT * FROM items WHERE deck = "core" AND type IN (?) AND front IN (?)', [types, fronts]) : Promise.resolve([]));

const CACHE_MS = 60 * 1000;
const cache = new Map();
/** 기본 자료는 만 개가 넘고 거의 바뀌지 않으므로 잠깐 기억해 둔다. */
function coreOf(type) {
  const hit = cache.get(type);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.items;
  const items = all('SELECT * FROM items WHERE type = ? AND deck = "core" ORDER BY sort', [type]);
  cache.set(type, { at: Date.now(), items });
  items.catch(() => cache.delete(type));
  return items;
}
/** 오답 보기를 만들 때 쓸 같은 종류의 항목. 돌려받은 항목을 고치면 안 된다. */
const sameType = async (types) => (await Promise.all([
  ...types.map(coreOf), all('SELECT * FROM items WHERE type IN (?) AND deck = "personal"', [types])])).flat();

/** 단어 묶음 하나. n은 1부터 센다. */
const pack = (level, n, size) => all(
  `SELECT * FROM items WHERE type = 'word' AND deck = 'core' AND day IS NULL AND level = ? ORDER BY sort LIMIT ? OFFSET ?`, [level, size, (n - 1) * size]);
/** 급수마다 묶음으로 나눌 단어가 몇 개인지 */
async function vocabCounts() {
  const [rows] = await pool.query("SELECT level, COUNT(*) AS n FROM items WHERE type = 'word' AND deck = 'core' AND day IS NULL GROUP BY level");
  return new Map(rows.map((r) => [r.level, r.n]));
}
const byLevel = (type, level, limit) => all(
  'SELECT * FROM items WHERE type = ? AND deck = "core" AND level = ? ORDER BY RAND() LIMIT ?', [type, level, limit]);

const due = (userId, limit) => all(
  `SELECT i.*, r.box FROM reviews r JOIN items i ON i.id = r.item_id
   WHERE r.user_id = ? AND r.due_at <= UTC_TIMESTAMP() ORDER BY r.box, r.due_at LIMIT ?`, [userId, limit]);

const weakest = (userId, limit) => all(
  `SELECT i.*, r.box, r.wrong FROM reviews r JOIN items i ON i.id = r.item_id
   WHERE r.user_id = ? AND r.wrong > 0 AND r.box < 4
   ORDER BY r.wrong / (r.wrong + r.correct) DESC, r.wrong DESC LIMIT ?`, [userId, limit]);

/** 아무거나 고른다. 처음 배우는 사람에게 어려운 급수가 나오지 않게 기초 범위에서만 고른다. */
const random = ({ types, maxDay, deck = 'core', limit }) => all(
  `SELECT * FROM items WHERE type IN (?) AND deck = ? AND (day <= ? OR deck = 'personal'
     OR (day IS NULL AND type <> 'word' AND (level IS NULL OR level >= 4))) ORDER BY RAND() LIMIT ?`,
  [types, deck, maxDay, limit]);

const studied = (userId, limit) => all(
  'SELECT i.*, r.box FROM reviews r JOIN items i ON i.id = r.item_id WHERE r.user_id = ? ORDER BY RAND() LIMIT ?',
  [userId, limit]);

/** 도감 목록. 내 복습 상자 번호를 함께 준다. */
const library = ({ userId, type, deck, q, level = null }) => {
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  return all(
    `SELECT i.*, r.box FROM items i LEFT JOIN reviews r ON r.item_id = i.id AND r.user_id = ?
     WHERE i.type = ? AND i.deck = ? ${q ? 'AND (i.front LIKE ? OR i.reading LIKE ? OR i.meaning LIKE ?)' : ''}
       ${level === null ? '' : 'AND i.level = ?'}
     ORDER BY i.sort LIMIT 3000`,
    [userId, type, deck, ...(q ? [like, like, like] : []), ...(level === null ? [] : [level])]);
};

/** 단어장 한 쪽. day는 역, level은 급수(단어는 역 밖의 단어만), grade는 한자 단계다. */
async function wordbook({ userId, type, set, day, level, grade, star, limit, offset }) {
  const where = ['i.type IN (?)', 'i.deck = "core"'];
  const params = [type === 'grammar' ? ['grammar', 'usage'] : [type]];
  if (set === 'star') where.push('b.item_id IS NOT NULL');
  if (set === 'wrong') where.push('r.wrong > 0 AND r.box < 4');
  if (set === 'new') where.push('r.item_id IS NULL');
  if (set === 'today') { where.push('r.last_at >= ?'); params.push(new Date(`${koreaDate()}T00:00:00+09:00`)); }
  if (day) { where.push('i.day = ?'); params.push(day); }
  if (level !== undefined) { where.push(type === 'word' ? 'i.day IS NULL AND i.level = ?' : 'i.level = ?'); params.push(level); }
  if (grade) { where.push('i.detail->"$.grade" = ?'); params.push(grade); }
  if (star) where.push('i.detail->"$.star" = true');
  const from = `FROM items i LEFT JOIN reviews r ON r.item_id = i.id AND r.user_id = ?
    LEFT JOIN bookmarks b ON b.item_id = i.id AND b.user_id = ? WHERE ${where.join(' AND ')}`;
  const [[{ n }]] = await pool.query(`SELECT COUNT(*) AS n ${from}`, [userId, userId, ...params]);
  const items = await all(`SELECT i.*, r.box, b.item_id IS NOT NULL AS starred ${from} ORDER BY i.type, i.sort LIMIT ? OFFSET ?`,
    [userId, userId, ...params, limit, offset]);
  return { items, total: n };
}

const starred = (userId, limit) => all(
  'SELECT i.* FROM bookmarks b JOIN items i ON i.id = b.item_id WHERE b.user_id = ? ORDER BY RAND() LIMIT ?', [userId, limit]);
/** 별표를 최근에 누른 것부터 */
const starredList = (userId, limit) => all(
  'SELECT i.* FROM bookmarks b JOIN items i ON i.id = b.item_id WHERE b.user_id = ? ORDER BY b.created_at DESC, i.id LIMIT ?', [userId, limit]);
async function starredIds(userId, ids) {
  if (!ids.length) return new Set();
  const [rows] = await pool.query('SELECT item_id FROM bookmarks WHERE user_id = ? AND item_id IN (?)', [userId, ids]);
  return new Set(rows.map((r) => r.item_id));
}
const studiedToday = (userId, limit) => all(
  'SELECT i.*, r.box FROM reviews r JOIN items i ON i.id = r.item_id WHERE r.user_id = ? AND r.last_at >= ? ORDER BY RAND() LIMIT ?',
  [userId, new Date(`${koreaDate()}T00:00:00+09:00`), limit]);

async function personalCounts() {
  const [rows] = await pool.query('SELECT type, COUNT(*) AS n FROM items WHERE deck = "personal" GROUP BY type');
  return Object.fromEntries(rows.map((r) => [r.type, r.n]));
}

module.exports = { pack, vocabCounts, byLevel, byDay, byIds, byFronts, wordbook, starred, starredList, starredIds, studiedToday, sameType, due, weakest, random, studied, library, personalCounts };
