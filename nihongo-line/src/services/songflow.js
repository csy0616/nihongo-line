/* 노래 배우는 차례: 뜻을 읽고, 단어와 한자와 문법을 카드로 익혀 바로 풀고, 그다음 가사 분석과 따라 부르기로 간다. */
const courses = require('./courses');
const mysongs = require('./mysongs');
const dojo = require('./dojo');
const itemsRepo = require('../repositories/items');
const { pageOf } = require('./kanjibook');
const { makeChoices, overlaps } = require('./questions');
const { furigana } = require('../shared/furigana');
const { HttpError } = require('../middleware/errors');

const PARTS = { word: '단어', kanji: '한자', grammar: '문법' };
const SIZE = { word: 10, kanji: 8, grammar: 5 }; // 한 번에 배우는 수
const HAS_KANJI = /[一-龯々]/;

/** 앱에 적어 둔 것과 가사에서 찾은 것을 합친다. 가사에 많이 나오는 것부터 온다. */
function partsOf(song, text) {
  const merge = (first, second) => [...first, ...second.filter((x) => !first.some((y) => y.front === x.front))];
  const inText = text || { words: [], kanji: [], grammar: [] };
  const kanji = merge(inText.kanji, song.kanji);
  let word = merge(inText.words, song.words).filter((w) => w.meaning && w.reading);
  // 가사도 단어 목록도 없으면 노래에 나오는 한자의 대표 단어를 먼저 익힌다
  const borrowed = !word.length;
  if (borrowed) word = kanji.map((k) => { const { kun, on } = pageOf(k.front); return kun[0] || on[0]; }).filter(Boolean);
  return { word: [...new Map(word.map((w) => [w.front, w])).values()], kanji, grammar: merge(inText.grammar, song.items), borrowed };
}

/** 이름은 'song:lemon' 또는 'mysong:3' */
async function open(user, ref) {
  const [kind, name] = ref.split(':');
  if (kind === 'mysong') {
    const text = await mysongs.find(user.id, name);
    if (text.slug) return open(user, `song:${text.slug}`);
    return { ref, href: `/songs/mine/${text.id}`, title: text.title, textId: text.id, sung: text.sung, parts: partsOf({ words: [], kanji: [], items: [] }, text) };
  }
  const [song, text] = await Promise.all([courses.song(name), mysongs.forSong(user.id, name)]);
  return { ref, href: `/songs/${song.slug}`, title: song.title, textId: text?.id ?? null, sung: text?.sung ?? 0, parts: partsOf(song, text) };
}

/** 배우는 차례. clears는 지금까지 마친 것 */
function stepsOf({ ref, href, parts }, clears) {
  return Object.entries(PARTS).flatMap(([part, name]) => {
    const count = Math.ceil(parts[part].length / SIZE[part]);
    return Array.from({ length: count }, (_, i) => ({
      part, no: i + 1, name: count > 1 ? `${name} ${i + 1}` : name, items: parts[part].slice(i * SIZE[part], (i + 1) * SIZE[part]),
      source: `${ref}:${part}:${i + 1}`, href: `${href}/learn/${part}/${i + 1}`, cleared: clears.has(`0:${ref}:${part}:${i + 1}`),
    }));
  });
}
async function step(user, ref, part, no) {
  const flow = await open(user, ref);
  const found = stepsOf(flow, new Map()).find((s) => s.part === part && s.no === no);
  if (!found) throw new HttpError(404, '이 노래에는 없는 묶음이에요.');
  return { ...found, flow };
}
/** 카드로 배울 항목. 단어장에 없는 단어도 카드로 만든다. */
const cards = ({ part, items }) => (part === 'word' ? items.map((w) => ({ ...dojo.wordCard(w), id: w.id || null })) : items);

function wordQuestions(items, all) {
  return items.flatMap((w) => {
    const base = { itemId: w.id || null, type: 'word', input: 'choice', lang: 'ja', big: true, audio: null, speech: w.reading, explain: { title: `${furigana(w.front, w.reading)}  ${w.meaning}`, body: '' } };
    const others = all.filter((x) => x.front !== w.front);
    const means = others.filter((x) => !overlaps(x.meaning, w.meaning)).map((x) => x.meaning);
    const reads = [...new Set(others.map((x) => x.reading).filter((r) => r !== w.reading))].sort((a, b) => Math.abs(a.length - w.reading.length) - Math.abs(b.length - w.reading.length)).slice(0, 6);
    return [
      means.length >= 3 && { ...base, kind: 'song-meaning', ask: '무슨 뜻일까요?', prompt: furigana(w.front, w.reading), audio: w.reading, ...makeChoices(w.meaning, means) },
      HAS_KANJI.test(w.front) && reads.length >= 3 && { ...base, kind: 'song-reading', ask: '어떻게 읽을까요?', prompt: w.front, sub: w.meaning, choiceLang: 'ja', ...makeChoices(w.reading, reads) },
    ].filter(Boolean);
  });
}
/** 묶음 하나의 퀴즈 */
async function pick(user, ref, part, no) {
  const { items, flow } = await step(user, ref, part, no);
  if (part !== 'word') return { items: part === 'grammar' ? [...items, ...items] : items, extra: [] };
  const all = [...flow.parts.word, ...(await itemsRepo.sameType(['word'])).filter((w) => w.deck === 'core' && w.level >= 4)];
  return { items: [], extra: wordQuestions(items, all) };
}
/** 묶음을 마친 다음에 갈 곳 */
async function after(user, ref, clears) {
  const flow = await open(user, ref);
  const next = stepsOf(flow, clears).find((s) => !s.cleared);
  if (next) return { href: next.href, label: '계속하기', note: `다음은 ${next.name}` };
  if (flow.textId && flow.sung < 3) return { href: `/songs/mine/${flow.textId}/sing`, label: '따라 부르기', note: '배운 말을 노래로 불러 봐요' };
  return { href: `${flow.href}#lyrics`, label: '가사 분석으로', note: '이제 가사를 한 줄씩 봐요' };
}

module.exports = { PARTS, open, stepsOf, step, cards, pick, after };
