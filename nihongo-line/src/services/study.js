/* 배우기 화면의 자료: 한글 발음, 문형의 변형, 한자의 음과 훈, 단어에 쓰인 한자 */
const fs = require('fs');
const path = require('path');
const { pageOf, parseKun, isKanji } = require('./kanjibook');
const { loadCore } = require('./content');
const conjugator = require('../shared/conjugate');
const { toHangul, toHiragana } = require('../shared/kana');
const { toPlain } = require('../shared/ruby');
const { annotate } = require('../shared/paint');

const BOOK = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/core/study.json'), 'utf8'));
const NAMES = new Map(loadCore().items.filter((i) => i.type === 'kanji').map((k) => [k.front, k.meaning]));

/** 따로 만들어 둔 글의 발음을 더한다. table은 { 글: [읽기를 단 글, 발음] } */
const addSounds = (table) => Object.entries(table).forEach(([text, [, sound]]) => { BOOK.sounds[text] ??= sound; });

const JAPANESE = /[ぁ-んァ-ヶ一-龯々]/;
const PARTICLE = { は: '와', へ: '에', を: '오' };
/** 읽기의 한글 발음. word를 주면 끝의 う가 동사 어미인지 가려 읽는다 (会う는 아우, 学校는 갓코ー). */
const hangul = (reading, word = '') => toHangul(reading, { verb: /[一-龯々].*う$/.test(word) });

/** 문장이나 단어의 한글 발음. 읽기를 알 수 없는 한자가 있으면 빈 글자 */
function soundOf(text) {
  if (!text || !JAPANESE.test(text)) return '';
  const plain = toPlain(text);
  if (Object.hasOwn(BOOK.sounds, plain)) return BOOK.sounds[plain];
  if (PARTICLE[plain]) return PARTICLE[plain];
  const reading = text.replace(/[⟦⟧]/g, '').replace(/\{([^/{}]+)\/([^/{}]+)\}/g, '$2');
  if ([...reading].some(isKanji) || /[가-힣◯＿]/.test(reading)) return '';
  // 말끝만 떼어 쓴 って, では: 받침으로 이어지는 소리와 '와'로 읽는 は
  const spoken = reading.replace(/([でてにと])は(?=[いあな]|$)/g, '$1わ').replace(/^は(?=も)/, 'わ');
  return (/^っ./.test(spoken) ? 'ㅅ' : '') + hangul(spoken, plain);
}

/** 설명 글 속의 일본어마다 한글 발음을 붙인다. more는 { 표기: [읽기를 단 표기, 발음] } */
const talk = (text, more = {}) => annotate(text || '', (run) => {
  const plain = toPlain(run);
  if (plain === '開く' && /開ける/.test(text)) return ['{開/あ}く', '아쿠']; // 開ける와 짝일 때는 ひらく가 아니라 あく
  return more[plain] || BOOK.reads[plain] || [run, soundOf(run)];
});
/** 문형 이름의 한글 발음 */
const nameSound = (front) => BOOK.names[front] || '';
/** 활용한 곳에 색을 칠한 문장. 분석해 둔 문장이 아니면 그대로 준다. */
const paint = (text) => BOOK.marks[toPlain(text)] || text;

const TONE_OF = { nai: 'neg', nakatta: 'pastneg', masen: 'neg', masendeshita: 'pastneg', mashita: 'past', ta: 'past', masu: 'now', 'adj-nai': 'neg', 'adj-ta': 'past' };
/** 활용한 모양에서 사전형과 달라진 끝부분을 칠한다. */
function bent(from, to, form) {
  const cut = (s) => s.match(/\{[^{}]+\}|[^{}]/gu) || [];
  const [a, b] = [cut(from), cut(to)];
  let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  // 乗り換える처럼 후리가나를 나눈 자리가 서로 다르면 글자로 견준다
  if (!n && a[0] && b[0] && toPlain(a[0]) !== toPlain(b[0])) {
    const word = toPlain(from);
    let seen = ''; while (n < b.length && word.startsWith(seen + toPlain(b[n]))) { seen += toPlain(b[n]); n += 1; }
  }
  if (n === b.length) return n < a.length ? `${b.slice(0, -1).join('')}⟦turn:${b.at(-1)}⟧` : to;
  // 来る처럼 한자의 읽기만 바뀌면 통째로 칠한다
  return `${b.slice(0, n).join('')}⟦${TONE_OF[form] || 'turn'}:${b.slice(n).join('')}⟧`;
}

/** 문법 문제의 정답 풀이. 바뀐 곳에 색을 칠하고 설명 속 일본어에 한글 발음을 붙인다. */
function dress(q) {
  if (!['grammar', 'usage'].includes(q.type)) return q.explain;
  const [jp, ...ko] = q.explain.title.split('  ');
  const conj = jp.match(/^(.+) → (.+)$/);
  const more = Object.fromEntries((q.explain.title.match(/\{[^{}]+\}[ぁ-ん]*/g) || []).map((w) => [toPlain(w), [w, soundOf(w)]]));
  return { title: [conj ? `${conj[1]} → ${bent(conj[1], conj[2], q.kind.split(':')[1])}` : jp.includes('⟦') ? jp : paint(jp), ...ko].join('  '), body: talk(q.explain.body, more) };
}
/** 문법 문제의 물음. 'て형으로 바꾸면?' 같은 말에도 발음을 붙인다. */
const askOf = (q) => (['grammar', 'usage'].includes(q.type) ? talk(q.ask) : q.ask);
/** 문법 문제에 나온 일본어의 한글 발음. 빈칸이 있으면 정답 자리를 ◯◯로 가린다. */
function promptSound(q) {
  if (q.said) return q.said;
  if (!['grammar', 'usage'].includes(q.type) || q.lang !== 'ja' || q.audio) return '';
  const all = soundOf(q.prompt);
  if (all || !q.speech || !q.choices || !Number.isInteger(q.answer)) return all || BOOK.names[toPlain(q.prompt)] || '';
  const parts = soundOf(q.speech).split(soundOf(q.choices[q.answer]) || '-');
  return parts.length === 2 ? parts.join(' ◯◯ ').replace(/\s+/g, ' ').trim() : '';
}

/* 문법 */
const SAMPLES = { verb: [['飲む', 'のむ', '동사'], ['食べる', 'たべる', '동사'], ['する', 'する', '동사']] };
/** 붙는 모양을 부르는 말과 그 모양을 만드는 법. form이 함수면 직접 만든다. */
const cutTail = (text) => text.replace(/ます$/, '');
const SHAPES = [
  [/사전형/, '사전형', '사전에 나오는 그대로', null], [/て형/, 'て형', '"~하고, ~해서" 모양', 'te'], [/た형/, 'た형', '"~했다" 모양', 'ta'],
  [/ない형|ない를 떼/, 'ない형', '"~하지 않다" 모양', 'nai'], [/ます를 뗀|お \+ ます/, 'ます를 뗀 모양', 'ます형에서 ます만 뺀 것', 'stem'], [/ます형/, 'ます형', '"~합니다" 모양', 'masu'],
  [/의지형/, '의지형', '"~하자" 모양', 'you'], [/ば형|え단 \+ ば/, 'ば형', '"~하면" 모양', 'ba'], [/가능형/, '가능형', '"~할 수 있다" 모양', 'potential'], [/수동형|あ단 \+ れる/, '수동형', '"~되다, 당하다" 모양', 'passive'], [/사역형|あ단 \+ せる/, '사역형', '"~하게 하다" 모양', 'causative'],
];
const shapeWords = (key) => SAMPLES.verb.map(([front, reading, pos]) => {
  const from = conjugator.ruby(front, reading);
  const said = hangul(reading, front);
  if (!key) return { from: '', to: from, mark: from, sound: said };
  const made = conjugator.conjugate({ front, reading, pos }, key === 'stem' ? 'masu' : key);
  return key === 'stem' 
    ? { from, said, to: cutTail(made.text), mark: bent(from, cutTail(made.text), key), sound: hangul(cutTail(made.reading)) }
    : { from, said, to: made.text, mark: bent(from, made.text, key), sound: hangul(made.reading, made.plain) };
});
const PLAIN = { name: '보통형', hint: '반말 모양. 현재, 부정, 과거를 모두 쓸 수 있어요', words: [
  ['{行/い}く', '이쿠', '가다'], ['{行/い}⟦neg:かない⟧', '이카나이', '안 가다'], ['{行/い}⟦past:った⟧', '잇타', '갔다'], ['{高/たか}い', '타카이', '비싸다'], ['{静/しず}か⟦now:だ⟧', '시즈카다', '조용하다'], ['{学生/がくせい}⟦now:だ⟧', '가쿠세이다', '학생이다'],
].map(([mark, sound, ko]) => ({ from: '', to: toPlain(mark), mark, sound, ko })) };
/** '동사 て형 + いる' 같은 설명에 나오는 모양을 예와 함께 풀어 준다. */
function shapesOf(form) {
  const found = SHAPES.filter(([re]) => re.test(form)).map(([, name, hint, key]) => ({ name, hint, words: shapeWords(key) }));
  return /보통형/.test(form) ? [...found, PLAIN] : found;
}

/** 문형 하나를 배우는 데 필요한 모든 것 */
function pattern(item) {
  const extra = BOOK.patterns[item.front] || { form: '', cells: [], mark: '' };
  const d = item.detail;
  const form = d.form || extra.form;
  return {
    front: d.label || item.front, sound: BOOK.names[item.front] || '', meaning: item.meaning, star: Boolean(d.star), form, shapes: shapesOf(form), explain: d.explain,
    example: { jp: d.full, mark: extra.mark || d.full, sound: soundOf(d.full), ko: d.ko },
    words: (BOOK.words[toPlain(d.full)] || []).map(([jp, sound, ko, base, tail, mark, said]) => ({ jp, mark, sound, ko, base, said: base && said, tail: tail.map(([t, m]) => ({ jp: t, sound: soundOf(t), ko: m })) })),
    cells: extra.cells.map(([name, jp, ko, mark]) => ({ name, jp, mark, sound: soundOf(jp), ko })),
  };
}

/* 한자 */
/** '모일 회'를 훈 '모일'과 음 '회'로 나눈다. '고칠 경, 다시 갱'이면 둘이 된다. */
const splitName = (meaning) => meaning.split(', ').map((m) => { const at = m.lastIndexOf(' '); return at < 0 ? { hun: '', eum: m } : { hun: m.slice(0, at), eum: m.slice(at + 1) }; });
const wordOf = (w) => ({ front: w.front, reading: w.reading, sound: hangul(w.reading, w.front), meaning: w.meaning });

/** 한자 하나의 훈과 음, 일본어 음독과 훈독, 읽기마다 쓰는 단어 전부, 문장 */
function kanji(item) {
  const page = pageOf(item.front);
  const kunyomi = parseKun(item.detail.kun);
  const taken = new Set();
  const take = (list) => list.filter((w) => !taken.has(w) && taken.add(w)).map(wordOf);
  const kun = kunyomi.map(({ stem, tail, full }) => ({
    kana: tail ? `${stem}(${tail})` : full, say: full, sound: hangul(full, `${item.front}${tail}`),
    words: take(page.kun.filter((w) => w.reading === full || (w.base === full && !kunyomi.some((y) => y.full === w.reading)))),
  }));
  const on = item.detail.on.split('・').filter(Boolean).map((kana) => ({ kana, say: kana, sound: hangul(toHiragana(kana)), words: take(page.on.filter((w) => w.base === toHiragana(kana))) }));
  const others = [...take(page.kun), ...take(page.on), ...page.special.map(wordOf)];
  const seen = new Set();
  const sentences = page.sentences.filter((s) => !seen.has(s.whole) && seen.add(s.whole)).slice(0, 8)
    .map((s) => ({ jp: `${s.whole.slice(0, s.at)}⟦${s.raw}⟧${s.whole.slice(s.at + s.raw.length)}`, sound: soundOf(s.whole), ko: s.ko }));
  return { front: item.front, meaning: item.meaning, names: splitName(item.meaning), hint: item.detail.hint, on, kun, others, sentences, count: [...on, ...kun].reduce((n, r) => n + r.words.length, others.length) };
}

/** 단어 카드에 덧붙일 것: 들어 있는 한자의 훈음과, 그 단어가 나오는 문장 */
function word(front, reading) {
  const chars = [...new Set([...front].filter((c) => NAMES.has(c)))];
  if (!chars.length) return { chars: [], sentence: null };
  const stem = front.replace(/[ぁ-ん]+$/, '');
  const read = reading.slice(0, reading.length - (front.length - stem.length));
  const hit = pageOf(chars[0]).sentences.find((s) => s.word === stem && s.reading === read);
  return { chars: chars.map((c) => ({ front: c, meaning: NAMES.get(c) })), sentence: hit ? { jp: hit.whole, sound: soundOf(hit.whole), ko: hit.ko } : null };
}

/** 보기 아래에 붙일 한글 발음. 가나 문제는 발음이 곧 답이라 붙이지 않는다. */
const choiceSounds = (q) => (q.choiceLang === 'ja' && q.type !== 'kana' ? q.choices.map((c) => (toPlain(c) === c && /う$/.test(toPlain(q.prompt)) && [...q.prompt].some(isKanji) ? toHangulVerb(c) : soundOf(c))) : null);
const toHangulVerb = (c) => ([...c].some(isKanji) ? '' : toHangul(c, { verb: true }));

module.exports = { addSounds, soundOf, talk, paint, nameSound, bent, dress, askOf, promptSound, pattern, kanji, word, choiceSounds, splitName, shapesOf };
