/* 한자마다 함께 쓰는 훈독 단어, 음독 단어, 문장을 묶는다. DB를 쓰지 않고 data/core만으로 만든다. */
const { loadCore, loadSentences } = require('./content');
const { toHiragana } = require('../shared/kana');
const { LEVELS, levelName } = require('../shared/levels');

const STEP_SIZE = 10; // 한 단에 들어가는 한자 수
const isKanji = (c) => /[一-龯々𠮟]/u.test(c);
const VOICED = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
const HALF = { は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ' };
const STEM = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' };

/** 'ひら(く)' 같은 표기를 어간과 오쿠리가나로 나눈다. */
function parseKun(kun) {
  return kun.split('・').filter(Boolean).map((raw) => {
    const [, stem, tail = ''] = /^([^(]+)(?:\((.*)\))?$/.exec(raw);
    return { stem, tail, full: stem + tail };
  });
}

/** 한자 하나가 단어 안에서 낼 수 있는 소리. 탁음과 촉음으로 바뀌는 것까지 넣는다. */
function soundsOf(kanji) {
  const out = new Map();
  const add = (sound, kind, base) => { if (sound && !out.has(sound)) out.set(sound, { kind, base }); };
  const vary = (sound, kind, base) => {
    add(sound, kind, base);
    const [head, ...rest] = sound;
    if (VOICED[head]) add(VOICED[head] + rest.join(''), kind, base);
    if (HALF[head]) add(HALF[head] + rest.join(''), kind, base);
  };
  for (const on of kanji.detail.on.split('・').filter(Boolean).map(toHiragana)) {
    vary(on, 'on', on);
    if (/[くきちつ]$/.test(on) && on.length > 1) vary(`${on.slice(0, -1)}っ`, 'on', on);
  }
  for (const { stem, tail, full } of parseKun(kanji.detail.kun)) {
    // 死ぬ(し)처럼 음독과 훈독의 소리가 같으면 뒤에 오는 가나를 보고 가른다
    if (out.get(stem)?.kind === 'on') out.get(stem).orKun = { base: full, tail };
    vary(stem, 'kun', full);
    if (tail) {
      // 受付(うけつけ)처럼 오쿠리가나를 안 쓰는 단어
      vary(full, 'kun', full);
      if (tail.endsWith('る') && tail.length > 1) vary(full.slice(0, -1), 'kun', full);
      if (/[うつるく]$/.test(tail)) add(`${full.slice(0, -1)}っ`, 'kun', full);
      if (STEM[tail.at(-1)]) vary(full.slice(0, -1) + STEM[tail.at(-1)], 'kun', full);
    }
  }
  return out;
}

/** 단어의 읽기를 한자마다 나눈다. 今日(きょう)처럼 나눌 수 없으면 null */
function align(front, reading, sounds) {
  const chars = [...front];
  const walk = (i, rest) => {
    if (i === chars.length) return rest ? null : [];
    const c = chars[i];
    if (!isKanji(c)) {
      if (!rest || toHiragana(c) !== rest[0]) return null;
      const next = walk(i + 1, rest.slice(1));
      return next && [{ char: c }, ...next];
    }
    const known = c === '々' ? sounds.get(chars[i - 1]) : sounds.get(c);
    const list = [...(known || [])].filter(([s]) => rest.startsWith(s)).sort((a, b) => b[0].length - a[0].length);
    for (const [sound, info] of list) {
      const next = walk(i + 1, rest.slice(sound.length));
      if (!next) continue;
      const { orKun, kind, base } = info;
      const after = chars[i + 1];
      const isKun = orKun && (orKun.tail ? after === orKun.tail[0] : chars.length === 1);
      return [{ char: c, sound, kind: isKun ? 'kun' : kind, base: isKun ? orKun.base : base }, ...next];
    }
    return null;
  };
  return walk(0, toHiragana(reading));
}

/** '{漢字/かな}' 문장에서 한자가 들어간 조각을 찾는다. */
const pieces = (text) => [...text.matchAll(/\{([^/{}]+)\/([^/{}]+)\}/g)].map((m) => ({ at: m.index, raw: m[0], word: m[1], reading: m[2] }));

function build() {
  const { items, dialogues } = loadCore();
  const kanji = items.filter((i) => i.type === 'kanji');
  const words = items.filter((i) => i.type === 'word');
  const sounds = new Map(kanji.map((k) => [k.front, soundsOf(k)]));
  const book = new Map(kanji.map((k) => [k.front, { kun: [], on: [], special: [], sentences: [] }]));

  const seen = new Set();
  const addWord = (front, reading, meaning, level, isItem) => {
    const id = `${front}:${reading}`;
    if (seen.has(id) || ![...front].some((c) => book.has(c)) || /[〜（(]/.test(front)) return;
    seen.add(id);
    const parts = align(front, reading, sounds);
    const entry = { front, reading, meaning, level, isItem };
    for (const c of new Set([...front].filter((x) => book.has(x)))) {
      const part = parts?.find((p) => p.char === c);
      book.get(c)[part ? part.kind : 'special'].push(part ? { ...entry, base: part.base } : entry);
    }
  };
  words.forEach((w) => addWord(w.front, w.reading, w.meaning, w.level || 2, true));
  kanji.forEach((k) => addWord(k.detail.ex.word, k.detail.ex.reading, k.detail.ex.meaning, k.level, false));

  const sentences = [
    ...loadSentences(),
    ...items.filter((i) => ['grammar', 'usage', 'phrase'].includes(i.type)).map((i) => ({ text: i.detail.full, ko: i.detail.ko })),
    ...dialogues.flatMap((d) => d.turns.map((t) => ({ text: t.jp, ko: t.ko }))),
  ].filter((s) => s.text && s.ko);
  for (const s of sentences) {
    if (/^[(（]/.test(s.text)) continue; // 회화의 상황 설명은 예문으로 쓰지 않는다
    for (const p of pieces(s.text)) {
      for (const c of new Set(p.word)) book.get(c)?.sentences.push({ ...s, ...p, whole: s.text });
    }
  }
  // 쉬운 단어를 앞에, 한자 하나와 오쿠리가나로 된 기본 단어를 맨 앞에 둔다
  const rank = (w) => ([...w.front].filter(isKanji).length - 1) * 2 + (5 - w.level);
  for (const b of book.values()) for (const key of ['kun', 'on', 'special']) b[key].sort((a, z) => rank(a) - rank(z));

  // 급수가 쉬운 것부터, 같은 급수에서는 학년 순서로 열 자씩 나눈다
  const steps = [];
  for (const level of LEVELS) {
    const list = kanji.filter((k) => k.level === level);
    for (let i = 0; i < list.length; i += STEP_SIZE) {
      steps.push({ no: steps.length + 1, level, dan: i / STEP_SIZE + 1, name: `${levelName(level)} ${i / STEP_SIZE + 1}단`, chars: list.slice(i, i + STEP_SIZE).map((k) => k.front) });
    }
    // 마지막에 한두 자만 남으면 앞 단에 붙인다
    const tail = steps.at(-1);
    if (tail.chars.length < 4 && steps.at(-2)?.level === level) { steps.at(-2).chars.push(...tail.chars); steps.pop(); }
  }
  return { book, steps };
}

const { book, steps } = build();
const levelBy = new Map(steps.flatMap((s) => s.chars.map((c) => [c, s.level])));
/** 문장에서 가장 어려운 한자의 급수. 숫자가 클수록 쉽다. */
const easeOf = (text) => Math.min(6, ...[...text].filter((c) => levelBy.has(c)).map((c) => levelBy.get(c)));
for (const p of book.values()) p.sentences.sort((a, b) => easeOf(b.whole) - easeOf(a.whole) || a.whole.length - b.whole.length);
const EMPTY = { kun: [], on: [], special: [], sentences: [] };
const pageOf = (char) => book.get(char) || EMPTY;
const stepOf = (no) => steps[no - 1];

module.exports = { STEP_SIZE, steps, stepOf, pageOf, parseKun, align, soundsOf, isKanji };
