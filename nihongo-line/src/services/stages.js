/* 게임 코스: 세계마다 8판. 마지막 판은 보스전이다. */
const itemsRepo = require('../repositories/items');
const { pool, withTransaction } = require('../config/db');
const { recordStudy } = require('./progress');
const { saveReview } = require('./reviews');
const { shuffle, overlaps, withRuby } = require('./questions');
const { THEME_DAYS } = require('./content');
const { LEVELS, levelName, levelOfGrade, gradeName } = require('../shared/levels');
const dojo = require('./dojo');
const courses = require('./courses');
const mysongs = require('./mysongs');
const { HttpError } = require('../middleware/errors');

const STAGES = 8;
const PER_PLAY = 12;
const GAMES = {
  rain: { label: '글자 비', icon: 'cloud-with-rain' }, mole: { label: '두더지 잡기', icon: 'hammer' },
  match: { label: '짝 맞추기', icon: 'puzzle-piece' }, memory: { label: '카드 뒤집기', icon: 'flower-playing-cards' },
  speed: { label: '스피드', icon: 'high-voltage' }, boss: { label: '보스전', icon: 'ogre' },
};
const ORDER = ['rain', 'match', 'mole', 'memory', 'speed', 'rain', 'mole', 'boss'];
const SENTENCE_ORDER = ['speed', 'mole', 'speed', 'mole', 'speed', 'mole', 'speed', 'boss']; // 빈칸 문제는 짝 맞추기로 낼 수 없다

const isSentence = (i) => i.type === 'grammar' || i.type === 'usage';
/* level은 목표 급수에 맞춰 세계를 고를 때 쓴다. types는 DB에서 가져올 종류, pick은 그중에서 이 세계에 나올 것 */
const WORLDS = [
  { slug: 'hira', name: '히라가나 마을', icon: 'cherry-blossom', boss: 'hamster', level: 5, types: ['kana'], pick: (i) => i.detail.script === 'hiragana' },
  { slug: 'kata', name: '가타카나 항구', icon: 'sailboat', boss: 'octopus', level: 5, types: ['kana'], pick: (i) => i.detail.script === 'katakana' },
  ...[1, 2, 3].map((n) => ({
    slug: `word${n}`, name: `단어 숲 ${n}`, icon: ['deciduous-tree', 'maple-leaf', 'evergreen-tree'][n - 1], boss: ['fox', 'goblin', 'ninja'][n - 1],
    level: n === 1 ? 5 : 4, types: ['word'], pick: (i) => i.day !== null && Math.ceil(i.day / 10) === n,
  })),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    slug: `kanji${n}`, name: `한자 산 ${gradeName(n).replace('초등 ', '')}`,
    icon: ['seedling', 'sunflower', 'mountain', 'snow-capped-mountain', 'mount-fuji', 'ringed-planet', 'hot-springs', 'tokyo-tower', 'cloud'][n - 1],
    boss: ['snowman', 'ghost', 'goblin', 'ninja', 'ogre', 'dragon-face', 'octopus', 'alien-monster', 'dragon-face'][n - 1],
    level: levelOfGrade(n), types: ['kanji'], pick: (i) => i.detail.grade === n,
  })),
  ...LEVELS.map((level, n) => ({
    slug: `vocab${level}`, name: `${levelName(level)} 단어 바다`, icon: ['fish', 'turtle', 'water-wave', 'spouting-whale', 'desert-island'][n], boss: ['hamster', 'fox', 'octopus', 'ghost', 'dragon-face'][n],
    level, types: ['word'], pick: (i) => i.day === null && i.level === level,
  })),
  ...LEVELS.map((level, n) => ({
    slug: `kun${level}`, name: `${levelName(level)} 훈독 벚꽃길`, icon: ['cherry-blossom', 'tulip', 'sunflower', 'rose', 'bouquet'][n], boss: ['snowman', 'cat-face', 'goblin', 'ogre', 'dragon-face'][n],
    level, make: (step) => dojo.kunCards(level, step),
  })),
  ...LEVELS.map((level, n) => ({
    slug: `reading${level}`, name: `${levelName(level)} 문장 속 한자`, icon: ['open-book', 'scroll', 'closed-book', 'green-book', 'blue-book'][n], boss: ['fox', 'ghost', 'ninja', 'alien-monster', 'dragon-face'][n],
    level, order: SENTENCE_ORDER, make: (step) => dojo.sentenceCards(level, step),
  })),
  { slug: 'phrase', name: '현지인 골목', icon: 'red-paper-lantern', boss: 'cat-face', level: 4, types: ['phrase'], pick: () => true },
  { slug: 'sentence', name: '문법 성', icon: 'japanese-castle', boss: 'dragon-face', level: 4, order: SENTENCE_ORDER, types: ['grammar', 'usage'], pick: (i) => i.level >= 4 },
  ...[3, 2, 1].map((level, n) => ({
    slug: `sentence${level}`, name: `${levelName(level)} 문법 성`, icon: ['shinto-shrine', 'stadium', 'crown'][n], boss: ['ninja', 'ogre', 'dragon-face'][n],
    level, order: SENTENCE_ORDER, types: ['grammar'], pick: (i) => i.level === level,
  })),
].sort((a, b) => b.level - a.level);

const label = (item) => (item.type === 'kana' ? `${item.meaning} (${item.reading})` : isSentence(item) ? item.detail.blank : item.meaning);

/** 게임이 쓰는 문제 카드. 오답도 서버가 골라, 정답이 둘이 되는 일을 막는다. */
function toCard(item, pool) {
  const sentence = isSentence(item);
  const answer = label(item);
  const wrongs = sentence ? item.detail.wrongs : [...new Set(shuffle(pool)
    .filter((p) => p.type === item.type && p.id !== item.id && label(p) !== answer
      && (item.type === 'kana' ? p.reading !== item.reading : !overlaps(p.meaning, item.meaning)))
    .slice(0, 12).map(label))].slice(0, 5);
  return {
    id: item.id, type: item.type, answer, wrongs,
    front: sentence ? item.detail.cloze : item.type === 'word' ? withRuby(item) : item.type === 'phrase' ? item.detail.label : item.front,
    sub: sentence ? item.detail.ko : '', typed: item.type === 'kana' ? item.reading : null,
    speech: { kana: item.front, word: item.reading || item.front, kanji: item.detail.ex?.reading || item.front, phrase: item.front.replace(/[〜…]/g, '') }[item.type] || '',
    pic: item.detail.pic || null,
  };
}
/** 한 판 안에서 답이 겹치지 않게 고른다. 짝 맞추기에서 정답이 둘이 되면 안 되기 때문이다. */
function distinct(items, count) {
  const out = [];
  for (const item of items) {
    const clash = out.some((o) => label(o) === label(item) || o.front === item.front || (item.type !== 'kana' && item.detail.blank === undefined && overlaps(o.meaning, item.meaning)));
    if (!clash) out.push(item);
    if (out.length === count) break;
  }
  return out;
}

/** 이미 만들어진 카드에서 앞면이나 답이 겹치는 것을 뺀다. */
function distinctCards(cards, count) {
  const out = [];
  for (const c of cards) {
    if (!out.some((o) => o.front === c.front || o.answer === c.answer || o.id === c.id || overlaps(o.answer, c.answer))) out.push(c);
    if (out.length === count) break;
  }
  return out;
}

const worldOf = (slug) => WORLDS.find((w) => w.slug === slug);
const gameOf = (world, n) => (world.order || ORDER)[n - 1];

async function starsOf(userId) {
  const [rows] = await pool.query(
    `SELECT game, MAX(score) AS stars, MIN(CASE WHEN score > 0 THEN created_at END) AS first_at
     FROM game_records WHERE user_id = ? AND game LIKE 'stage:%' GROUP BY game`, [userId]);
  return new Map(rows.map((r) => [r.game.slice(6), { stars: r.stars, firstAt: r.first_at }]));
}

async function worlds(userId) {
  const stars = await starsOf(userId);
  return WORLDS.map((w) => {
    const list = Array.from({ length: STAGES }, (_, i) => {
      const n = i + 1;
      return { n, game: gameOf(w, n), stars: stars.get(`${w.slug}:${n}`)?.stars || 0 };
    });
    list.forEach((s, i) => { s.open = i === 0 || list[i - 1].stars > 0; });
    return { slug: w.slug, name: w.name, icon: w.icon, boss: w.boss, stages: list, stars: list.reduce((a, s) => a + s.stars, 0) };
  });
}

async function stage(user, slug, n) {
  const world = worldOf(slug);
  if (!world || !Number.isInteger(n) || n < 1 || n > STAGES) throw new HttpError(404, '없는 판이에요.');
  if (n > 1 && !(await starsOf(user.id)).get(`${slug}:${n - 1}`)?.stars) throw new HttpError(403, '앞 판을 먼저 깨 주세요.');
  const common = { world: { slug, name: world.name }, n, game: gameOf(world, n), boss: world.boss };
  if (world.make) return { ...common, cards: distinctCards(await world.make({ n, last: STAGES }), PER_PLAY) };
  const all = (await itemsRepo.sameType(world.types)).filter((i) => i.deck === 'core' && world.pick(i));
  // 1~7판은 새로 나오는 것을 차례로, 보스전은 세계 전체에서 낸다
  const size = all.length / (STAGES - 1);
  const slice = n === STAGES ? all : all.slice(Math.floor((n - 1) * size), Math.ceil(n * size));
  return {
    ...common,
    cards: distinct(shuffle(slice), PER_PLAY).map((i) => toCard(i, all)),
  };
}

const DECKS = {
  hiragana: '히라가나', katakana: '가타카나', word: '기초 단어', kanji: '기초 한자', phrase: '현지인 표현', mine: '내가 배운 것', reverse: '뜻 보고 읽기 (단어 전체)',
  ...Object.fromEntries(LEVELS.flatMap((l) => [[`word${l}`, `${levelName(l)} 단어`], [`kanji${l}`, `${levelName(l)} 한자`], [`kun${l}`, `${levelName(l)} 훈독`], [`reading${l}`, `${levelName(l)} 문장 속 한자`]])),
};

const SENTENCE_GAMES = ['mole', 'speed', 'boss']; // 문장은 짝 맞추기로 낼 수 없다
/** 고를 수 있는 묶음인지. 노래는 'song:lemon', 한자 한 단은 'dojo:12'처럼 쓴다. */
function deckOf(deck, game) {
  if (/^reading\d$/.test(deck) && !SENTENCE_GAMES.includes(game)) return null;
  if (Object.hasOwn(DECKS, deck)) return { name: DECKS[deck], back: '/games' };
  const [kind, name] = deck.split(':');
  if (kind === 'song' && courses.songOf(name)) return { name: courses.songOf(name).title, back: `/songs/${name}` };
  if (kind === 'mysong' && /^\d+$/.test(name)) return { name: '내 노래', back: `/songs/mine/${name}` };
  if (kind === 'dojo' && dojo.stepName(Number(name))) return { name: dojo.stepName(Number(name)), back: `/kanji/step/${Number(name)}` };
  return null;
}

/** 뜻을 보고 읽기를 맞히는 카드. 단어 자료를 거꾸로 쓴다. 오답은 뜻이 다른 단어의 읽기다. */
function reverseCard(item, pool) {
  const wrongs = [...new Set(shuffle(pool)
    .slice(0, 40).filter((p) => p.front !== item.front && p.reading !== item.reading && !overlaps(p.meaning, item.meaning))
    .map((p) => p.reading))].slice(0, 5);
  // 가나로만 쓰는 단어는 표기가 곧 답이라 보여 주지 않는다
  return { id: item.id, type: 'word', answer: item.reading, wrongs, front: item.meaning, sub: item.front === item.reading ? '' : item.front, typed: null, speech: item.reading, pic: null };
}
/** 단어 전체에서 뽑아 뒤집은 카드. 뜻이 겹치는 단어는 함께 내지 않는다. */
async function reverseCards(count) {
  const words = (await itemsRepo.sameType(['word'])).filter((i) => i.deck === 'core' && i.reading && i.meaning);
  return distinctCards(distinct(shuffle(words), count * 2).map((w) => reverseCard(w, words)), count);
}

/** 자유롭게 하는 게임의 카드 */
async function freePlay(user, deck, count = 40) {
  let items;
  if (deck === 'reverse') return reverseCards(count);
  if (/^kun\d$/.test(deck)) return distinctCards(await dojo.kunCards(Number(deck.at(-1))), count);
  if (/^reading\d$/.test(deck)) return distinctCards(await dojo.sentenceCards(Number(deck.at(-1))), count);
  if (deck.startsWith('dojo:')) return distinctCards(await dojo.stepCards(Number(deck.slice(5))), count);
  if (/^(my)?song:/.test(deck)) {
    const name = deck.split(':')[1];
    const s = deck.startsWith('my') ? await mysongs.find(user.id, name) : await courses.song(name);
    const [words, kanji] = await Promise.all([itemsRepo.sameType(['word']), itemsRepo.sameType(['kanji'])]);
    return distinct(shuffle([...s.words.filter((w) => w.id), ...shuffle(s.kanji).slice(0, 24)].map((i) => (i.type ? i : words.find((w) => w.id === i.id))).filter(Boolean)), count).map((i) => toCard(i, i.type === 'word' ? words : kanji));
  }
  if (deck === 'mine') {
    items = (await itemsRepo.studied(user.id, 200)).filter((i) => ['kana', 'word', 'kanji', 'phrase'].includes(i.type));
    if (items.length < 12) throw new HttpError(409, '배운 것이 아직 적어요. 노선에서 한두 구간을 먼저 지나 보세요.');
  } else if (/^(word|kanji)\d$/.test(deck)) items = await itemsRepo.byLevel(deck.slice(0, -1), Number(deck.at(-1)), 80);
  else if (deck === 'phrase') items = shuffle(await itemsRepo.sameType(['phrase']));
  else if (deck === 'word' || deck === 'kanji') items = await itemsRepo.random({ types: [deck], maxDay: THEME_DAYS, limit: 80 });
  else items = shuffle((await itemsRepo.sameType(['kana'])).filter((i) => i.detail.script === (deck === 'katakana' ? 'katakana' : 'hiragana')));
  const pool = deck === 'mine' ? await itemsRepo.sameType([...new Set(items.map((i) => i.type))]) : items;
  return distinct(items, count).map((i) => {
    const own = pool.filter((p) => p.deck === i.deck);
    return toCard(i, own.length > 12 ? own : pool); // 개인 자료가 적으면 보기가 모자란다
  });
}

const starsFor = (won, correct, total) => {
  if (!won || total < 4) return 0;
  const rate = correct / total;
  return rate >= 0.95 ? 3 : rate >= 0.8 ? 2 : 1;
};

/**
 * 게임 결과를 저장한다. 게임은 브라우저가 채점하므로 결과를 그대로 믿지 않고,
 * 한 판에 줄 수 있는 경험치에 상한을 두고 실제로 있는 항목만 복습에 반영한다.
 */
async function finish(user, { game, stage: key, results, score, won }) {
  const valid = GAMES[game] && Array.isArray(results) && results.length <= 80 && Number.isInteger(score) && score >= 0 && score <= 100000
    && results.every((r) => r && Number.isInteger(r.id) && typeof r.ok === 'boolean');
  if (!valid) throw new HttpError(400, '점수를 저장할 수 없어요.');
  let where = null;
  if (key) {
    const world = worldOf(key.world);
    if (!world || !Number.isInteger(key.n) || key.n < 1 || key.n > STAGES || gameOf(world, key.n) !== game) throw new HttpError(400, '없는 판이에요.');
    if (key.n > 1 && !(await starsOf(user.id)).get(`${key.world}:${key.n - 1}`)?.stars) throw new HttpError(403, '앞 판을 먼저 깨 주세요.');
    where = `stage:${key.world}:${key.n}`;
  }
  const first = new Map();
  for (const r of results) if (!first.has(r.id)) first.set(r.id, r.ok);
  const known = new Set((await itemsRepo.byIds([...first.keys()])).map((i) => i.id));
  const list = [...first].filter(([id]) => known.has(id)).sort((a, b) => a[0] - b[0]);
  const correct = list.filter(([, ok]) => ok).length;
  const stars = where ? starsFor(won === true, correct, list.length) : null;
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const now = new Date();
    const record = where || game;
    const [[prev]] = await conn.query('SELECT MAX(score) AS best FROM game_records WHERE user_id = ? AND game = ?', [user.id, record]);
    const xp = Math.min(correct * 3, 60) + (stars && !prev.best ? 20 : 0);
    for (const [id, ok] of list) await saveReview(conn, user.id, id, ok, now);
    await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, ?, ?, ?)', [user.id, record, where ? stars : score, now]);
    await recordStudy(conn, user.id, { xp, answers: list.length, correct }, now);
    return { xp, stars, previousBest: prev.best, correct, total: list.length };
  });
}

module.exports = { deckOf, WORLDS, STAGES, GAMES, DECKS, worlds, stage, freePlay, finish, starsOf, gameOf };
