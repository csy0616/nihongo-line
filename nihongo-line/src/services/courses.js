/* 문법 과, 노래, 표현, 단어 묶음. 내용은 data/core에 있고, 배운 결과만 DB에 남는다. */
const itemsRepo = require('../repositories/items');
const { loadTopics, loadSongs, loadPhrases } = require('./content');
const { PACK_SIZE, levelName } = require('../shared/levels');
const { HttpError } = require('../middleware/errors');

const TOPICS = loadTopics();
const SONGS = loadSongs();
const PHRASES = loadPhrases().map(({ items, ...g }, i) => ({ ...g, no: i + 1, count: items.length }));
const SENTENCE_TYPES = ['grammar', 'usage'];

const topicOf = (slug) => TOPICS.find((t) => t.slug === slug);
const songOf = (slug) => SONGS.find((s) => s.slug === slug);

/** 목록에 적힌 순서를 지켜 항목을 가져온다. */
async function byFronts(types, fronts) {
  const items = await itemsRepo.byFronts(types, fronts);
  return fronts.map((f) => items.find((i) => i.front === f)).filter(Boolean);
}

async function topic(slug) {
  const t = topicOf(slug);
  if (!t) throw new HttpError(404, '없는 문법 과예요.');
  return { ...t, items: await byFronts(SENTENCE_TYPES, t.fronts), next: TOPICS[t.no] || null, prev: TOPICS[t.no - 2] || null };
}

async function song(slug) {
  const s = songOf(slug);
  if (!s) throw new HttpError(404, '없는 노래예요.');
  const [items, kanji, words] = await Promise.all([byFronts(SENTENCE_TYPES, s.fronts), byFronts(['kanji'], s.kanji), byFronts(['word'], s.words.map((w) => w.front))]);
  const word = (w) => { const i = words.find((x) => x.front === w.front && (!w.reading || x.reading === w.reading)); return i ? { ...i, meaning: i.meaning } : w; };
  return { ...s, items, kanji, words: s.words.map(word).filter((w) => w.reading) };
}

/** 가수마다 묶은 노래. 노래가 많은 가수부터 */
const songsByArtist = () => [...Map.groupBy(SONGS, (s) => s.artist)].map(([artist, songs]) => ({ artist, songs })).sort((a, b) => b.songs.length - a.songs.length);

/** 현지인 표현 한 묶음 */
async function phrases(slug) {
  const group = PHRASES.find((g) => g.slug === slug);
  if (!group) throw new HttpError(404, '없는 표현 묶음이에요.');
  const items = (await itemsRepo.sameType(['phrase'])).filter((i) => i.detail.group === slug);
  return { ...group, items, next: PHRASES[group.no] || null };
}

/** 배우는 순서대로 늘어놓은 급수. 0(생활)은 N3을 마친 다음에 배운다. */
const PACK_ORDER = [5, 4, 3, 0, 2, 1];
let packCounts;
/** 급수마다 단어 묶음이 몇 개인지. 데이터를 다시 넣기 전에는 바뀌지 않는다. */
function packLevels() {
  packCounts ??= itemsRepo.vocabCounts().then((counts) => PACK_ORDER.map((level) => ({
    level, name: levelName(level), words: counts.get(level) || 0, packs: Math.ceil((counts.get(level) || 0) / PACK_SIZE),
  }))).catch((err) => { packCounts = undefined; throw err; });
  return packCounts;
}
/** 급수 하나의 단어 전부 */
const packWords = async (level) => (await itemsRepo.sameType(['word'])).filter((w) => w.deck === 'core' && w.day === null && w.level === level);
/** 단어 묶음. 이름은 '3-12'(N3의 열두 번째)처럼 쓴다. */
async function pack(slug) {
  const [, l, n] = /^([0-5])-(\d{1,3})$/.exec(slug) || [];
  const group = (await packLevels()).find((x) => x.level === Number(l));
  const no = Number(n);
  if (!l || !group || no < 1 || no > group.packs) throw new HttpError(404, '없는 단어 묶음이에요.');
  return { slug: `${group.level}-${no}`, level: group.level, no, title: `${group.name} 단어 ${no}묶음`, last: no === group.packs, items: await itemsRepo.pack(group.level, no, PACK_SIZE) };
}

/** 활용 연습에 쓸 낱말: 주제 역의 단어와 N5, N4 단어. 어려운 단어로 활용까지 외우면 부담이 크다. */
const canDrill = (word) => word.deck === 'core' && (word.day !== null || word.level >= 4);

/** 문형 이름으로 그 문형을 배우는 과를 찾는다. */
const topicOfFront = (front) => TOPICS.find((t) => t.fronts.includes(front));

module.exports = { songsByArtist, TOPICS, SONGS, PHRASES, canDrill, phrases, packLevels, packWords, pack, topicOf, songOf, topic, song, byFronts, topicOfFront };
