/* 한자 도장: 열 자씩 214단. 단마다 훈음, 훈독, 음독, 문장을 익히고 승급 시험을 본다. */
const { pool } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { steps, stepOf, pageOf, parseKun, isKanji } = require('./kanjibook');
const { makeQuestion, makeChoices, shuffle, overlaps } = require('./questions');
const study = require('./study');
const hotkanji = require('./hotkanji');
const { MASTERED_BOX } = require('./srs');
const { toHangul } = require('../shared/kana');
const { furigana } = require('../shared/furigana');
const { LEVELS, levelName } = require('../shared/levels');
const { koreaDate } = require('../shared/dates');
const { HttpError } = require('../middleware/errors');

/** 한 단에서 거치는 관문. pass는 한 번에 맞혀야 하는 비율이다. */
/** 관문마다 먼저 배울 카드 */
const LEARN = { meaning: 'chars', kun: 'kun', on: 'on', sentence: 'sentence' };
const GATES = {
  meaning: { name: '훈음', intro: '글자를 보고 훈과 음을, 훈과 음을 보고 글자를', icon: 'writing-hand', pass: 0.8, minutes: 5 },
  kun: { name: '훈독', intro: '함께 쓰는 훈독 단어 읽고 고르기', icon: 'cherry-blossom', pass: 0.8, minutes: 6 },
  on: { name: '음독', intro: '한자어 속에서 음독으로 읽기', icon: 'japanese-castle', pass: 0.8, minutes: 6 },
  sentence: { name: '문장', intro: '문장에 들어 있는 한자 읽기', icon: 'open-book', pass: 0.8, minutes: 6 },
  exam: { name: '승급 시험', intro: '훈음, 단어, 문장을 섞어 서른 문제', icon: 'trophy', pass: 0.9, minutes: 8 },
};
/** 단마다 짧은 수업 세 번으로 새 한자를 배우고, 이어서 관문을 지난다. */
const LESSONS = 3;
const SPARTAN = 30; // 스파르타 한 번에 나오는 문제 수
const DAILY_GOAL = 50; // 하루에 만나면 좋은 한자 수

const pick = (list, n) => shuffle(list).slice(0, n);
const near = (reading, list) => {
  const others = [...new Set(list)].filter((r) => r && r !== reading);
  const close = others.filter((r) => Math.abs(r.length - reading.length) <= 1);
  const same = close.filter((r) => r[0] === reading[0] || r.at(-1) === reading.at(-1));
  return same.length >= 3 ? same : close.length >= 3 ? close : others;
};
const infoOf = (k) => [`${k.front} ${k.meaning}`, k.detail.on && `음독 ${k.detail.on}`, k.detail.kun && `훈독 ${k.detail.kun}`].filter(Boolean).join(' / ');
const ofKanji = (k, kind, q, title, body, speech) => ({ itemId: k.id, type: 'kanji', kind, audio: null, ...q, explain: { title, body: `${body} / ${infoOf(k)}` }, speech });

/** 단어를 보고 읽기를 고른다. 같은 한자의 다른 읽기를 먼저 보기로 쓴다. */
function readWord(k, word, kind, peers) {
  const mine = pageOf(k.front);
  const wrong = (w) => w.front !== word.front || !overlaps(w.meaning, word.meaning);
  const others = [...mine.kun, ...mine.on].filter(wrong).map((w) => w.reading);
  const wide = pick(peers, 40).flatMap((p) => pageOf(p.front)[kind].filter(wrong).map((w) => w.reading));
  // 오쿠리가나가 다르면 답이 드러나므로 끝이 같은 읽기만 남긴다
  const tail = /[ぁ-ん]*$/.exec(word.front)[0];
  const fits = [...others, ...wide].filter((r) => r.endsWith(tail) && r.length > tail.length);
  const wrongs = near(word.reading, fits);
  return ofKanji(k, `${kind}-read`, {
    ask: kind === 'kun' ? '훈독으로 읽으면?' : '음독으로 읽으면?', prompt: word.front, sub: word.meaning, lang: 'ja', big: true, choiceLang: 'ja',
    ...makeChoices(word.reading, wrongs.length >= 3 ? wrongs : near(word.reading, [...others, ...wide])),
  }, `{${word.front}/${word.reading}}  ${word.meaning}`, kind === 'kun' ? '훈독 단어' : '음독 단어', word.reading);
}

/** 읽기와 뜻을 보고 빈칸의 한자를 고른다. 開ける와 空ける처럼 읽기가 같은 한자는 보기에서 뺀다. */
function pickKanji(k, word, kind, peers) {
  const same = (p) => p.detail.kun && parseKun(p.detail.kun).some((x) => word.reading.endsWith(x.full) || x.full === word.reading);
  const wrongs = peers.filter((p) => p.id !== k.id && !word.front.includes(p.front) && !overlaps(p.meaning, k.meaning) && !(kind === 'kun' ? same(p) : p.detail.on.split('・').some((on) => k.detail.on.split('・').includes(on))));
  const closest = wrongs.filter((p) => p.level === k.level);
  return ofKanji(k, `${kind}-pick`, {
    ask: '빈칸에 들어갈 한자는?', prompt: word.front.replaceAll(k.front, '◯'), sub: `${word.reading}, ${word.meaning}`, lang: 'ja', big: true, choiceLang: 'ja',
    ...makeChoices(k.front, pick(closest.length >= 6 ? closest : wrongs, 20).map((p) => p.front)),
  }, `{${word.front}/${word.reading}}  ${word.meaning}`, kind === 'kun' ? '훈독 단어' : '음독 단어', word.reading);
}

const marked = (s) => s.whole.slice(0, s.at) + `⟦${s.word}⟧` + s.whole.slice(s.at + s.raw.length);
/** 문장 속에 표시된 한자의 읽기를 고른다. */
function readSentence(k, s, peers) {
  const readings = [...pageOf(k.front).sentences, ...pick(peers, 40).flatMap((p) => pageOf(p.front).sentences)].filter((x) => x.word !== s.word).map((x) => x.reading);
  return ofKanji(k, 'sentence-read', {
    ask: '표시된 한자는 어떻게 읽을까요?', prompt: marked(s), sub: s.ko, lang: 'ja', choiceLang: 'ja',
    ...makeChoices(s.reading, near(s.reading, readings)),
  }, s.whole, s.ko, s.whole);
}
/** 문장의 빈칸에 들어갈 한자를 고른다. */
function pickInSentence(k, s, peers) {
  const words = pick(peers, 60).flatMap((p) => pageOf(p.front).sentences).filter((x) => x.word.length === s.word.length && x.reading !== s.reading && ![...x.word].some((c) => s.word.includes(c))).map((x) => x.word);
  return ofKanji(k, 'sentence-pick', {
    ask: '빈칸에 들어갈 한자는?', prompt: `${s.whole.slice(0, s.at)}⟦${s.reading}⟧${s.whole.slice(s.at + s.raw.length)}`, sub: s.ko, lang: 'ja', choiceLang: 'ja',
    ...makeChoices(s.word, words),
  }, s.whole, s.ko, s.whole);
}

/** 단어의 뜻을 고른다. */
function wordMeaning(k, word, kind, peers) {
  const others = pick(peers, 40).flatMap((p) => pageOf(p.front)[kind].slice(0, 3)).filter((w) => w.reading !== word.reading && !overlaps(w.meaning, word.meaning)).map((w) => w.meaning);
  return ofKanji(k, `${kind}-mean`, {
    ask: '무슨 뜻일까요?', prompt: furigana(word.front, word.reading), lang: 'ja', big: true, audio: word.reading, ...makeChoices(word.meaning, others),
  }, `{${word.front}/${word.reading}}  ${word.meaning}`, kind === 'kun' ? '훈독 단어' : '음독 단어', word.reading);
}
/** 뜻을 보고 단어를 고른다. 같은 한자가 든 단어를 먼저 보기로 쓴다. */
function pickWord(k, word, kind, peers) {
  const mine = pageOf(k.front);
  const fits = (list) => list.filter((w) => w.front !== word.front && w.reading !== word.reading && !overlaps(w.meaning, word.meaning)).map((w) => furigana(w.front, w.reading));
  return ofKanji(k, `${kind}-word`, {
    ask: '일본어로 하면?', prompt: word.meaning, lang: 'ko', choiceLang: 'ja',
    ...makeChoices(furigana(word.front, word.reading), [...pick(fits([...mine.kun, ...mine.on]), 1), ...pick(fits(pick(peers, 20).flatMap((p) => pageOf(p.front)[kind].slice(0, 3))), 6)]),
  }, `{${word.front}/${word.reading}}  ${word.meaning}`, kind === 'kun' ? '훈독 단어' : '음독 단어', word.reading);
}
/** 가나를 순서대로 눌러 읽기를 만든다. きょ처럼 한 박자인 글자는 묶는다. */
function spellWord(k, word, kind) {
  const tiles = word.reading.match(/.[ゃゅょぁぃぅぇぉャュョァィゥェォ]?/g);
  if (tiles.length < 2 || tiles.length > 7 || new Set(tiles).size < 2) return null;
  let mixed = shuffle(tiles);
  for (let i = 0; i < 8 && mixed.join('') === word.reading; i += 1) mixed = shuffle(tiles);
  return ofKanji(k, `${kind}-spell`, {
    ask: '가나를 순서대로 눌러 읽기를 만드세요', prompt: word.front, sub: word.meaning, lang: 'ja', big: true, input: 'order', choices: mixed, choiceLang: 'ja', answer: [word.reading],
  }, `{${word.front}/${word.reading}}  ${word.meaning}`, kind === 'kun' ? '훈독 단어' : '음독 단어', word.reading);
}
/** 소리를 듣고 뜻을 고른다. */
function hearWord(k, word, kind, peers) {
  const q = wordMeaning(k, word, kind, peers);
  return { ...q, kind: `${kind}-listen`, ask: '잘 듣고 뜻을 고르세요', prompt: '', big: false, listen: true };
}

const meaning = (k, peers, kinds = ['name', 'pick']) => makeQuestion(k, peers, { kinds });
/** 단어 문제. 앞의 쉬운 단어일수록 자주 나온다. */
function wordQuestion(k, kind, peers, { word, form } = {}) {
  const list = pageOf(k.front)[kind];
  const w = word || list[Math.floor(Math.random() ** 1.6 * Math.min(list.length, 12))];
  if (!w) return null;
  return (form || (Math.random() < 0.65 ? 'read' : 'pick')) === 'read' ? readWord(k, w, kind, peers) : pickKanji(k, w, kind, peers);
}
function sentenceQuestion(k, peers, { sentence, form } = {}) {
  const s = sentence || pick(pageOf(k.front).sentences.slice(0, 6), 1)[0]; // 쉬운 문장이 앞에 있다
  if (!s) return null;
  // 답이 되는 한자가 문장의 다른 곳에도 있거나, 電話番号처럼 길어서 글자 수가 같은 보기가 모자라면 읽기를 묻는다
  const blank = (form || (Math.random() < 0.7 ? 'read' : 'pick')) === 'pick' && s.whole.split(s.word).length <= 2;
  const q = blank && pickInSentence(k, s, peers);
  return q && q.choices.length === 4 ? q : readSentence(k, s, peers);
}

/** 외운 정도에 맞춰 문제를 바꾼다. 처음에는 훈음, 익으면 단어, 잘 외우면 문장 속에서 묻는다. */
function adaptive(k, peers) {
  const box = k.box ?? 0;
  if (box >= MASTERED_BOX) return sentenceQuestion(k, peers) || wordQuestion(k, 'kun', peers) || meaning(k, peers);
  if (box >= 2) {
    const [a, b] = Math.random() < 0.6 ? ['kun', 'on'] : ['on', 'kun'];
    return wordQuestion(k, a, peers) || wordQuestion(k, b, peers) || meaning(k, peers);
  }
  return meaning(k, peers);
}

const coreKanji = async () => (await itemsRepo.sameType(['kanji'])).filter((k) => k.deck === 'core');
async function kanjiOf(chars) {
  const items = await itemsRepo.byFronts(['kanji'], chars);
  return chars.map((c) => items.find((i) => i.front === c)).filter(Boolean);
}

/** 한 관문의 문제 */
async function gateQuestions(no, gate) {
  const step = stepOf(no);
  if (!step || !Object.hasOwn(GATES, gate)) throw new HttpError(404, '없는 단이에요.');
  const [list, peers] = [await kanjiOf(step.chars), await coreKanji()];
  const close = peers.filter((p) => p.level === step.level);
  const words = (kind, each) => list.flatMap((k) => pageOf(k.front)[kind].slice(0, each).flatMap((word, i) => [
    wordQuestion(k, kind, close, { word, form: 'read' }), i === 0 ? wordQuestion(k, kind, close, { word, form: 'pick' }) : null]));
  const made = {
    meaning: () => [...shuffle(list).map((k) => meaning(k, close, ['name'])), ...shuffle(list).map((k) => meaning(k, close, ['pick']))],
    kun: () => shuffle(words('kun', 3)).slice(0, 30),
    on: () => shuffle(words('on', 2)).slice(0, 30),
    sentence: () => shuffle(list.flatMap((k) => pick(pageOf(k.front).sentences.slice(0, 5), 2).map((sentence, i) => sentenceQuestion(k, close, { sentence, form: i ? 'pick' : 'read' })))),
    exam: () => shuffle(list.flatMap((k) => [meaning(k, close), wordQuestion(k, pageOf(k.front).kun.length ? 'kun' : 'on', close), sentenceQuestion(k, close) || wordQuestion(k, 'on', close)])),
  }[gate]();
  return made.filter(Boolean);
}

/** 수업 한 번에 배우는 한자 서너 자 */
function lessonChars(no, n) {
  const step = stepOf(no);
  if (!step || !(n >= 1 && n <= LESSONS)) throw new HttpError(404, '없는 수업이에요.');
  const cut = (i) => Math.floor((i * step.chars.length) / LESSONS);
  return step.chars.slice(cut(n - 1), cut(n));
}
/** 수업에서 보여 줄 카드 */
const lessonCards = async (no, n) => (await kanjiOf(lessonChars(no, n))).map((k) => ({ char: k.front, study: study.kanji(k) }));
/**
 * 짧은 수업의 문제. 한자마다 카드(intro)를 본 직후 훈음과 읽기를 묻고,
 * 그다음 배운 한자를 모두 섞어 단어의 뜻, 쓰기, 듣기, 문장으로 넓혀 간다.
 */
const lessonQuestions = (no, n, tts = false) => teach(lessonChars(no, n), stepOf(no)?.level, tts);
async function teach(chars, level, tts) {
  const list = await kanjiOf(chars);
  const peers = (await coreKanji()).filter((p) => p.level === level);
  const first = list.flatMap((k) => {
    const { kun, on } = pageOf(k.front);
    const qs = [meaning(k, peers, ['name']), kun[0] && readWord(k, kun[0], 'kun', peers), on[0] && readWord(k, on[0], 'on', peers)].filter(Boolean);
    return qs.map((q, i) => (i ? q : { ...q, intro: k.front }));
  });
  const rounds = [
    list.map((k) => meaning(k, peers, ['pick'])),
    list.map((k) => { const { kun, on } = pageOf(k.front); const kind = kun.length ? 'kun' : 'on'; const w = { kun, on }[kind][0]; return w && wordMeaning(k, w, kind, peers); }),
    list.map((k) => { const { kun, on } = pageOf(k.front); return kun[1] ? readWord(k, kun[1], 'kun', peers) : on[1] && readWord(k, on[1], 'on', peers); }),
    list.map((k, i) => { const { kun, on } = pageOf(k.front); const kind = (i % 2 && on.length) || !kun.length ? 'on' : 'kun'; const w = { kun, on }[kind][0]; return w && (spellWord(k, w, kind) || pickWord(k, w, kind, peers)); }),
    list.map((k, i) => { const { on } = pageOf(k.front); const w = on[1] || on[0]; return w && (tts && i % 2 ? hearWord : pickWord)(k, w, 'on', peers); }),
    list.map((k) => sentenceQuestion(k, peers, { form: 'read' })),
  ];
  return [...first, ...rounds.flatMap((r) => shuffle(r.filter(Boolean)))];
}

/** 시험에 잘 나오는 한자의 n번째 묶음 */
function hotChars(level, n) {
  const list = hotkanji.setOf(level, n).map((k) => k.char);
  if (!list.length) throw new HttpError(404, '없는 묶음이에요.');
  return list;
}
const hotCards = async (level, n) => (await kanjiOf(hotChars(level, n))).map((k) => ({ char: k.front, study: study.kanji(k) }));
/** n이 'test'면 고른 한자 전체에서 시험처럼 문장과 단어로 묻고, 숫자면 그 묶음을 새로 배운다. */
async function hotQuestions(level, n, tts = false) {
  if (n !== 'test') return teach(hotChars(level, Number(n)), level, tts);
  const chars = hotkanji.hotOf(level).map((k) => k.char);
  if (!chars.length) throw new HttpError(404, '없는 급수예요.');
  const peers = (await coreKanji()).filter((p) => p.level === level);
  const forms = ['read', 'pick', 'word'];
  return (await kanjiOf(pick(chars, DRILL_SIZE))).map((k, i) => {
    const word = () => wordQuestion(k, pageOf(k.front).on.length ? 'on' : 'kun', peers) || wordQuestion(k, 'kun', peers);
    return forms[i % 3] === 'word' ? word() : sentenceQuestion(k, peers, { form: forms[i % 3] }) || word();
  }).filter(Boolean);
}
/** 시험 한자 화면 */
async function hotPage(user, wanted) {
  const [done, state] = await Promise.all([passed(user.id), boxes(user.id)]);
  // 고르지 않았으면 마지막으로 배우던 급수, 처음이면 지금 다니는 단의 급수를 연다
  const [last] = [...done].filter(([key]) => key.startsWith('hot:')).sort((x, y) => y[1] - x[1]);
  const level = LEVELS.includes(wanted) ? wanted : last ? Number(last[0][5]) : currentStep(done).level;
  const list = hotkanji.hotOf(level);
  const items = new Map((await kanjiOf(list.map((k) => k.char))).map((k) => [k.front, k]));
  const sets = Array.from({ length: hotkanji.setCount(level) }, (_, i) => ({
    no: i + 1, cleared: done.has(`hot:n${level}:${i + 1}`), href: `/quiz?mode=set&source=hot:n${level}:${i + 1}`,
    kanji: hotkanji.setOf(level, i + 1).map((k) => ({ ...k, meaning: items.get(k.char).meaning, box: state.get(k.char)?.box ?? -1 })),
  }));
  const next = nextHot(level, done);
  return {
    level, sets, count: list.length, all: steps.filter((s) => s.level === level).reduce((a, s) => a + s.chars.length, 0), go: next && sets[next - 1],
    levels: LEVELS.map((l) => { const total = hotkanji.setCount(l); return { level: l, total, done: Array.from({ length: total }, (_, i) => done.has(`hot:n${l}:${i + 1}`)).filter(Boolean).length }; }),
  };
}
/** 아직 안 배운 첫 묶음의 번호. 모두 배웠으면 null */
function nextHot(level, done) {
  for (let n = 1; n <= hotkanji.setCount(level); n += 1) if (!done.has(`hot:n${level}:${n}`)) return n;
  return null;
}

/** 한 가지만 골라 많이 푸는 연습. where는 단 번호('12'), 급수('n5'), 급수의 시험 한자('h5') 가운데 하나다. */
const DRILLS = {
  kun: { name: '훈독 읽기', icon: 'cherry-blossom' }, on: { name: '음독 읽기', icon: 'japanese-castle' }, mean: { name: '단어 뜻', icon: 'light-bulb' }, word: { name: '단어 고르기', icon: 'books' },
  spell: { name: '가나로 쓰기', icon: 'pencil' }, blank: { name: '빈칸 한자', icon: 'puzzle-piece' }, listen: { name: '듣고 맞히기', icon: 'headphone' }, sentence: { name: '문장 읽기', icon: 'open-book' },
};
const DRILL_SIZE = 20;
async function drillQuestions(where, drill, tts = false) {
  const level = Number(/^[nh]([1-5])$/.exec(where)?.[1]);
  const step = level ? null : stepOf(Number(where));
  if ((!level && !step) || !Object.hasOwn(DRILLS, drill)) throw new HttpError(404, '없는 연습이에요.');
  if (drill === 'listen' && !tts) throw new HttpError(409, '이 브라우저에는 일본어 음성이 없어서 듣기 문제를 낼 수 없어요.');
  const all = await coreKanji();
  const peers = all.filter((p) => p.level === (level || step.level));
  const list = step ? await kanjiOf(step.chars) : where[0] === 'h' ? await kanjiOf(pick(hotkanji.hotOf(level).map((k) => k.char), DRILL_SIZE * 2)) : pick(peers, DRILL_SIZE * 2);
  if (drill === 'sentence') return shuffle(list.flatMap((k) => pick(pageOf(k.front).sentences.slice(0, 8), step ? 3 : 1).map((sentence) => sentenceQuestion(k, peers, { sentence, form: 'read' })))).filter(Boolean).slice(0, DRILL_SIZE);
  const kinds = { kun: ['kun'], on: ['on'] }[drill] || ['kun', 'on'];
  const make = { kun: readWord, on: readWord, mean: wordMeaning, word: pickWord, spell: spellWord, blank: pickKanji, listen: hearWord }[drill];
  const seen = new Set();
  const words = shuffle(list.flatMap((k) => kinds.flatMap((kind) => pageOf(k.front)[kind].slice(0, step ? 6 : 3).map((word) => ({ k, word, kind }))))).filter(({ word }) => !seen.has(word.front) && seen.add(word.front));
  const out = [];
  for (const { k, word, kind } of words) { const q = out.length < DRILL_SIZE && make(k, word, kind, peers); if (q) out.push(q); }
  return out;
}

/** 훈독만, 또는 음독만 급수에서 골라 낸다. 이미 외운 한자도 섞여 나온다. */
async function levelWords(kind, level, count = 20) {
  const peers = (await coreKanji()).filter((k) => k.level === level);
  return pick(peers.filter((k) => pageOf(k.front)[kind].length), count).map((k) => wordQuestion(k, kind, peers));
}
async function levelSentences(level, count = 20) {
  const peers = (await coreKanji()).filter((k) => k.level === level);
  return pick(peers, count).map((k) => sentenceQuestion(k, peers)).filter(Boolean);
}
async function charQuestions(char) {
  const [k] = await kanjiOf([char]);
  if (!k) throw new HttpError(404, '없는 한자예요.');
  const peers = (await coreKanji()).filter((p) => p.level === k.level);
  const { kun, on, sentences } = pageOf(char);
  return [
    ...['name', 'pick'].map((kind) => meaning(k, peers, [kind])),
    ...kun.slice(0, 5).map((word) => wordQuestion(k, 'kun', peers, { word, form: 'read' })),
    ...on.slice(0, 4).map((word) => wordQuestion(k, 'on', peers, { word, form: 'read' })),
    ...pick(sentences, 4).map((sentence) => sentenceQuestion(k, peers, { sentence })),
  ].filter(Boolean);
}

async function passed(userId) {
  const [rows] = await pool.query("SELECT segment, cleared_at FROM segment_clears WHERE user_id = ? AND day = 0 AND (segment LIKE 'dojo:%' OR segment LIKE 'learn:dojo:%' OR segment LIKE 'path:%' OR segment LIKE 'hot:%')", [userId]);
  return new Map(rows.map((r) => [r.segment.replace('dojo:', ''), r.cleared_at]));
}
const currentStep = (done) => steps.find((s) => !done.has(`${s.no}:exam`)) || steps.at(-1);

/**
 * 한 단을 처음부터 끝까지 이어 가는 길: 수업 세 번, 훈독, 음독, 문장, 승급 시험.
 * @param {Map} done passed()가 준 통과 기록
 */
function pathOf(no, done) {
  const lessons = Array.from({ length: LESSONS }, (_, i) => ({
    source: `path:${no}:${i + 1}`, name: `수업 ${i + 1}`, note: lessonChars(no, i + 1).join(' '), icon: 'writing-hand', cleared: done.has(`path:${no}:${i + 1}`) || done.has(`${no}:meaning`),
  }));
  const gates = Object.entries(GATES).filter(([key]) => key !== 'meaning').map(([key, g]) => ({ source: `dojo:${no}:${key}`, name: g.name, note: `${Math.round(g.pass * 100)}% 넘기`, icon: g.icon, cleared: done.has(`${no}:${key}`) }));
  return [...lessons, ...gates].map((s) => ({ ...s, href: `/quiz?mode=set&source=${s.source}` }));
}
/** 지금 이어서 할 것. 단을 다 지났으면 다음 단의 첫 수업 */
function nextOnPath(no, done) {
  const here = stepOf(no);
  const todo = here && pathOf(no, done).find((s) => !s.cleared);
  if (todo) return { ...todo, step: here };
  const after = stepOf(no + 1);
  return after ? { ...(pathOf(after.no, done).find((s) => !s.cleared) || pathOf(after.no, done)[0]), step: after } : null;
}

const stepWith = (char) => steps.find((s) => s.chars.includes(char));

async function boxes(userId) {
  const [rows] = await pool.query(
    `SELECT i.front, r.box, r.wrong, r.due_at, r.last_at FROM reviews r JOIN items i ON i.id = r.item_id
     WHERE r.user_id = ? AND i.type = 'kanji' AND i.deck = 'core'`, [userId]);
  return new Map(rows.map((r) => [r.front, r]));
}

/**
 * 오늘의 스파르타. 틀렸던 한자, 복습할 때가 된 한자, 잘 외운 한자(문장으로), 지금 단의 한자를 섞는다.
 * 할 때마다 다르게 나오고, 몇 번이든 이어서 할 수 있다.
 */
async function spartan(user) {
  const [state, done, peers] = await Promise.all([boxes(user.id), passed(user.id), coreKanji()]);
  const now = new Date();
  const known = peers.filter((k) => state.has(k.front)).map((k) => ({ ...k, ...{ box: state.get(k.front).box } }));
  const at = (k) => state.get(k.front);
  const shaky = pick(known.filter((k) => k.box === 0), 10);
  const due = pick(known.filter((k) => k.box > 0 && at(k).due_at <= now), 12);
  const strong = pick(known.filter((k) => k.box >= 3 && at(k).due_at > now), 6);
  const here = (await kanjiOf(currentStep(done).chars)).map((k) => ({ ...k, box: at(k)?.box ?? 0 }));
  const chosen = [...new Map([...shaky, ...due, ...strong, ...shuffle(here)].map((k) => [k.id, k])).values()];
  const more = pick(known.filter((k) => !chosen.some((c) => c.id === k.id)), SPARTAN);
  const list = [...chosen, ...more].slice(0, SPARTAN);
  const out = list.map((k) => adaptive(k, peers.filter((p) => p.level === k.level))).filter(Boolean);
  // 아직 배운 한자가 적으면 같은 글자를 단어와 문장으로 한 번 더 묻는다
  for (const turn of ['kun', 'on', 'sentence']) {
    for (const k of shuffle(list)) {
      if (out.length >= SPARTAN) break;
      const q = turn === 'sentence' ? sentenceQuestion(k, peers) : wordQuestion(k, turn, peers);
      if (q) out.push(q);
    }
  }
  return out;
}

/** 도장 첫 화면 */
async function overview(user, level) {
  const [done, state] = await Promise.all([passed(user.id), boxes(user.id)]);
  const now = currentStep(done);
  const lv = LEVELS.includes(level) ? level : now.level;
  const boxOf = (c) => state.get(c)?.box ?? -1;
  const count = (test) => [...state.values()].filter((r) => test(r.box)).length;
  const today = [...state.values()].filter((r) => koreaDate(r.last_at) === koreaDate()).length;
  return {
    now, go: nextOnPath(now.no, done), path: pathOf(now.no, done), level: lv, today, goal: DAILY_GOAL, exams: steps.filter((s) => done.has(`${s.no}:exam`)).length, total: steps.length,
    mastery: { shaky: count((b) => b === 0), seen: count((b) => b === 1), word: count((b) => b === 2 || b === 3), sentence: count((b) => b >= MASTERED_BOX) },
    levels: LEVELS.map((l) => { const list = steps.filter((s) => s.level === l); return { level: l, name: levelName(l), steps: list.length, chars: list.reduce((a, s) => a + s.chars.length, 0), done: list.filter((s) => done.has(`${s.no}:exam`)).length }; }),
    steps: steps.filter((s) => s.level === lv).map((s) => ({
      ...s, chars: s.chars.map((c) => ({ c, box: boxOf(c) })), gates: Object.keys(GATES).map((g) => done.has(`${s.no}:${g}`)),
      passed: done.has(`${s.no}:exam`), shaky: done.has(`${s.no}:exam`) ? s.chars.filter((c) => boxOf(c) === 0).length : 0,
    })),
  };
}

const wordCard = (w) => ({ type: 'word', front: w.front, label: furigana(w.front, w.reading), reading: w.reading, meaning: w.meaning, detail: { ko: toHangul(w.reading, { verb: /[うくぐすつぬぶむる]$/.test(w.front) }) } });
/** 단 하나의 학습 화면 */
async function stepPage(user, no) {
  const step = stepOf(no);
  if (!step) throw new HttpError(404, '없는 단이에요.');
  const [items, done, state] = await Promise.all([kanjiOf(step.chars), passed(user.id), boxes(user.id)]);
  return {
    ...step, path: pathOf(no, done), go: nextOnPath(no, done), prev: stepOf(no - 1), next: stepOf(no + 1),
    kanji: items.map((k) => ({ ...k, box: state.get(k.front)?.box ?? -1, words: pageOf(k.front) })),
    gates: Object.entries(GATES).map(([key, g]) => ({ key, ...g, cleared: done.has(`${no}:${key}`), learn: LEARN[key], learned: !LEARN[key] || done.has(`learn:${no}:${LEARN[key]}`) })),
  };
}
/** 카드로 넘겨 보는 단어. 한자마다 쉬운 것부터 네 개까지 */
function stepWords(no, kind) {
  const step = stepOf(no);
  if (!step || !['kun', 'on'].includes(kind)) throw new HttpError(404, '없는 단이에요.');
  const seen = new Set();
  return step.chars.flatMap((c) => pageOf(c)[kind].slice(0, 4)).filter((w) => !seen.has(w.front) && seen.add(w.front)).map((w) => wordCard(w));
}
/** 문장 카드. 한자마다 쉬운 문장 두 개 */
function stepSentences(no) {
  const step = stepOf(no);
  if (!step) throw new HttpError(404, '없는 단이에요.');
  const seen = new Set();
  return step.chars.flatMap((c) => pageOf(c).sentences.filter((s) => !seen.has(s.whole)).slice(0, 2).filter((s) => !seen.has(s.whole) && seen.add(s.whole)).map((s) => ({
    type: 'sentence', front: s.whole, target: s.raw, char: c, meaning: s.ko, detail: {}, jp: `${s.whole.slice(0, s.at)}⟦${s.raw}⟧${s.whole.slice(s.at + s.raw.length)}`, sound: study.soundOf(s.whole) })));
}
async function charPage(user, char) {
  const [k] = await kanjiOf([char]);
  if (!k) throw new HttpError(404, '없는 한자예요.');
  return { ...k, starred: (await itemsRepo.starredIds(user.id, [k.id])).has(k.id), box: (await boxes(user.id)).get(char)?.box ?? -1, step: steps.find((s) => s.chars.includes(char)), study: study.kanji(k) };
}

/* 게임 카드 */
/** 훈독 카드. 한자를 보고 읽기를 맞힌다. words에는 복습에 남길 수 있는 단어만 쓴다. */
async function readingCards(chars, kind) {
  const byKey = new Map((await itemsRepo.sameType(['word'])).filter((w) => w.deck === 'core').map((w) => [`${w.front}:${w.reading}`, w]));
  const seen = new Set();
  const words = chars.flatMap((c) => pageOf(c)[kind].slice(0, 3)).filter((w) => byKey.has(`${w.front}:${w.reading}`) && !seen.has(w.front) && seen.add(w.front));
  // 단 하나에는 단어가 몇 개뿐일 때가 있다. 그때는 같은 급수의 다른 단어에서 보기를 빌린다
  const more = words.length < 12 ? pick(charsAt(stepWith(chars[0]).level), 40).flatMap((c) => pageOf(c)[kind].slice(0, 3)).filter((w) => !seen.has(w.front)) : [];
  const readings = [...words, ...more].map((w) => w.reading);
  return shuffle(words).map((w) => ({
    id: byKey.get(`${w.front}:${w.reading}`).id, type: 'word', jp: true, front: w.front, answer: w.reading, sub: w.meaning, speech: w.reading, typed: null, pic: null,
    wrongs: pick(near(w.reading, readings), 5),
  }));
}
const slice = (list, step) => (!step || step.n === step.last ? list : list.slice(Math.floor(((step.n - 1) * list.length) / (step.last - 1)), Math.ceil((step.n * list.length) / (step.last - 1))));
const charsAt = (level) => steps.filter((s) => s.level === level).flatMap((s) => s.chars);
const kunCards = (level, step) => readingCards(slice(charsAt(level), step), 'kun');
/** 문장 카드. 화면에서는 문법 문장과 똑같이 다루므로 type을 grammar로 둔다. */
async function sentenceCards(level, step) {
  const list = await kanjiOf(pick(slice(charsAt(level), step), 40));
  return list.map((k) => sentenceQuestion(k, list, { form: 'read' })).filter(Boolean).map((q) => ({
    id: q.itemId, type: 'grammar', front: q.prompt, answer: q.choices[q.answer], wrongs: q.choices.filter((_, i) => i !== q.answer), sub: q.sub, speech: q.speech, typed: null, pic: null,
  }));
}
/** 한 단의 한자와 그 훈독, 음독 단어를 섞은 카드 */
async function stepCards(no) {
  const step = stepOf(no);
  if (!step) throw new HttpError(404, '없는 단이에요.');
  return shuffle([...(await readingCards(step.chars, 'kun')), ...(await readingCards(step.chars, 'on'))]);
}
const stepName = (no) => (stepOf(no) ? `한자 ${stepOf(no).name}` : null);

/** 코스 계획에 넣을 걸음 */
const planSteps = () => steps.flatMap((s) => Object.entries(GATES).map(([key, g]) => ({
  key: `0:dojo:${s.no}:${key}`, kind: 'dojo', level: s.level, title: `한자 ${s.name} ${g.name}`, sub: s.chars.join(' '), icon: g.icon,
  href: `/kanji/step/${s.no}/go`, minutes: g.minutes,
})));

/** 'dojo:12:exam' 같은 이름에서 통과 기준을 찾는다. 도장 문제가 아니면 null */
function passLine(source) {
  const [, gate] = /^dojo:\d+:(\w+)$/.exec(source || '') || [];
  return GATES[gate]?.pass ?? null;
}

module.exports = { hotCards, hotQuestions, hotPage, nextHot, wordCard, LESSONS, stepWith, DRILLS, lessonCards, lessonQuestions, drillQuestions, nextOnPath, passed, kunCards, sentenceCards, stepCards, stepName, GATES, SPARTAN, DAILY_GOAL, adaptive, gateQuestions, levelWords, levelSentences, charQuestions, spartan, overview, stepPage, stepWords, stepSentences, charPage, planSteps, passLine, isKanji, wordQuestion, sentenceQuestion };
