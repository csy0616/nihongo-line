/* 노선: 역 269개. 역은 여러 구간(segment)으로 나뉜다. 1~30번은 주제가 있고, 그다음은 한자 역이다. */
const { pool, withTransaction } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { recordStudy } = require('./progress');
const courses = require('./courses');
const { stepOf } = require('./kanjibook');
const { HttpError } = require('../middleware/errors');

const SEGMENTS = {
  kana: { label: '문자', types: ['kana'], line: 'kana', minutes: 8 },
  word: { label: '단어', types: ['word'], line: 'word', minutes: 10 },
  kanji: { label: '한자', types: ['kanji'], line: 'kanji', minutes: 8 },
  sentence: { label: '문장과 속담', types: ['grammar', 'usage', 'proverb'], line: 'grammar', minutes: 6 },
};
/** 가타카나는 7번 역부터 배운다. 이미 읽을 수 있는 글자는 건너뛴다. */
const KATAKANA_FROM = 7;
const knowsKana = (user, day) => user.kana_level >= 2 || (user.kana_level === 1 && day < KATAKANA_FROM);

/** 한자 단계마다 다른 풍경을 달린다. 1~6은 초등학교 학년, 7~9는 나머지 상용한자다. */
const REGIONS = [
  { grade: 1, name: '벚꽃 마을', slug: 'spring' }, { grade: 2, name: '여름 바다', slug: 'sea' },
  { grade: 3, name: '단풍 산길', slug: 'autumn' }, { grade: 4, name: '눈 나라', slug: 'snow' },
  { grade: 5, name: '축제의 밤', slug: 'festival' }, { grade: 6, name: '별하늘 노선', slug: 'space' },
  { grade: 7, name: '온천 골짜기', slug: 'onsen' }, { grade: 8, name: '도쿄 야경', slug: 'city' }, { grade: 9, name: '구름 위 성', slug: 'sky' },
];

/** 주제가 있는 30개 역의 그림. 한자 역은 역 이름의 첫 글자를 보여 준다. */
const ICONS = ['waving-hand', 'student', 'house', 'abacus', 'alarm-clock', 'rice-ball', 'bubble-tea', 'convenience-store', 'high-speed-train', 'running-shoe',
  'backpack', 'toothbrush', 'shopping-bags', 'elephant', 'umbrella-with-rain-drops', 'face-with-tears-of-joy', 'steaming-bowl', 'flexed-biceps', 'couch-and-lamp', 'mount-fuji',
  'artist-palette', 'world-map', 'guitar', 'speech-balloon', 'high-voltage', 'wrapped-gift', 'luggage', 'briefcase', 'birthday-cake', 'rocket'];

let cached;
/** 역과 구간은 데이터를 다시 넣기 전에는 바뀌지 않으므로 한 번만 읽는다. */
function network() {
  cached ??= (async () => {
    const [stations] = await pool.query('SELECT * FROM stations ORDER BY day');
    const [rows] = await pool.query('SELECT DISTINCT day, type FROM items WHERE deck = "core" AND day IS NOT NULL');
    return stations.map((s) => ({
      ...s, icon: ICONS[s.day - 1] || null, segments: Object.keys(SEGMENTS).filter((name) => rows.some((r) => r.day === s.day && SEGMENTS[name].types.includes(r.type))),
    }));
  })().catch((err) => { cached = undefined; throw err; });
  return cached;
}

/** 통과한 구간. 키는 "역:구간", 값은 통과한 시각 */
async function clearsOf(userId) {
  const [rows] = await pool.query('SELECT day, segment, cleared_at FROM segment_clears WHERE user_id = ?', [userId]);
  return new Map(rows.map((r) => [`${r.day}:${r.segment}`, r.cleared_at]));
}

/** 노선도에 필요한 모든 역과 내 진행 상황 */
async function journey(user, clears) {
  const [list, done] = await Promise.all([network(), clears || clearsOf(user.id)]);
  const days = list.map((s) => {
    const segments = s.segments.map((name) => ({
      name, ...SEGMENTS[name], cleared: done.has(`${s.day}:${name}`), learned: done.has(`${s.day}:learn:${name}`), known: name === 'kana' && knowsKana(user, s.day),
    }));
    return { ...s, segments, cleared: segments.every((x) => x.cleared || x.known) };
  });
  return { days, clearedCount: days.filter((d) => d.cleared).length };
}

/** 끝까지 배운 카드 묶음. '3:learn:kanji', '0:learn:dojo:12:kun', '0:learn:topic:te' 같은 이름이다. */
const LEARN_KEY = /^(?:([1-9]\d{0,2}):(learn:(?:kana|word|kanji|sentence))|0:(learn:(?:dojo:\d{1,3}:(?:chars|kun|on|sentence)|(?:topic|pack|phrase):[\w-]{1,24}|(?:song|mysong):[\w-]{1,16}:(?:word|kanji|grammar):\d{1,2})))$/;
const LEARN_XP = 15;
/** 없는 묶음이면 404를 던진다. set은 'learn:pack:5-1' 같은 이름이다. */
async function setExists(user, set) {
  const [, kind, name, part, no] = set.split(':');
  if (part && ['song', 'mysong'].includes(kind)) { await require('./songflow').step(user, `${kind}:${name}`, part, Number(no)); return; }
  if (kind !== 'dojo') await { topic: courses.topic, pack: courses.pack, phrase: courses.phrases }[kind](name);
  else if (!stepOf(Number(name))) throw new HttpError(404, '없는 단이에요.');
}
/** 다 배웠다고 적어 둔다. 경험치는 묶음마다 처음 한 번만 준다. */
async function markLearned(user, key) {
  const [, day, lesson, set] = LEARN_KEY.exec(String(key)) || [];
  if (!lesson && !set) throw new HttpError(400, '없는 배우기예요.');
  if (day && !(await isDay(Number(day)))) throw new HttpError(400, '없는 배우기예요.');
  if (set) await setExists(user, set);
  const at = [user.id, Number(day || 0), lesson || set];
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const [[before]] = await conn.query('SELECT cleared_at FROM segment_clears WHERE user_id = ? AND day = ? AND segment = ? FOR UPDATE', at);
    if (before) return { xp: 0 };
    await conn.query('INSERT IGNORE INTO segment_clears (user_id, day, segment, cleared_at) VALUES (?, ?, ?, ?)', [...at, new Date()]);
    await recordStudy(conn, user.id, { xp: LEARN_XP });
    return { xp: LEARN_XP };
  });
}

const segmentItems = (day, segment) => itemsRepo.byDay(day, SEGMENTS[segment].types);
async function isDay(day) {
  return Number.isInteger(day) && (await network()).some((s) => s.day === day);
}

module.exports = { markLearned, SEGMENTS, REGIONS, network, clearsOf, journey, segmentItems, isDay, knowsKana };
