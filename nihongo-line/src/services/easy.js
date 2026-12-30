/* 한눈에 보는 문법: 긍정, 부정, 과거, 과거부정을 나란히 놓고 끝모양을 색으로 구별한다. */
const { lines, loadBlocks } = require('./content');
const { conjugate, groupOf, ruby, GROUP_NAME } = require('../shared/conjugate');
const { makeChoices, shuffle } = require('./questions');
const Ruby = require('../shared/ruby');

/** 네 칸의 이름. key는 형광펜 색을 고르는 이름이다. */
const TENSES = [
  { key: 'now', name: '현재', ko: '~하다' }, { key: 'neg', name: '부정', ko: '~하지 않다' },
  { key: 'past', name: '과거', ko: '~했다' }, { key: 'pastneg', name: '과거부정', ko: '~하지 않았다' },
];
const VERB = { plain: [null, 'nai', 'ta', 'nakatta'], polite: ['masu', 'masen', 'mashita', 'masendeshita'] };
const ENDS = {
  i: { plain: ['い', 'くない', 'かった', 'くなかった'], polite: ['いです', 'くないです', 'かったです', 'くなかったです'] },
  na: { plain: ['だ', 'じゃない', 'だった', 'じゃなかった'], polite: ['です', 'じゃないです', 'でした', 'じゃなかったです'] },
};

/** 두 모양에서 바뀐 끝부분만 형광펜으로 감싼다. */
function mark(text, base) {
  let same = 0;
  while (same < text.length && same < base.length && text[same] === base[same]) same += 1;
  // 후리가나 묶음 안에서 끊기지 않게 한다
  const open = text.lastIndexOf('{', same); const close = text.indexOf('}', open);
  if (open >= 0 && close >= same) same = close + 1;
  return same >= text.length ? text : `${text.slice(0, same)}⟦${text.slice(same)}⟧`;
}

/** 단어 하나를 네 칸으로 바꾼다. style은 plain(편한 말) 또는 polite(정중한 말) */
function tenses(word, style) {
  const label = ruby(word.front, word.reading);
  if (word.pos === '동사') {
    if (word.front === '来る') {
      const forms = { plain: [['く', 'る'], ['こ', 'ない'], ['き', 'た'], ['こ', 'なかった']], polite: [['き', 'ます'], ['き', 'ません'], ['き', 'ました'], ['き', 'ませんでした']] }[style];
      return forms.map(([sound, tail]) => `{来/${sound}}⟦${tail}⟧`);
    }
    const stem = groupOf(word) === 3 ? '' : label.slice(0, -1);
    return VERB[style].map((form) => mark(form ? conjugate(word, form).text : label, stem));
  }
  const kind = word.pos === 'い형용사' ? 'i' : 'na';
  const stem = kind === 'i' ? label.slice(0, -1) : label;
  return ENDS[kind][style].map((end) => `${stem}⟦${end}⟧`);
}

const words = lines('easy.txt').filter((l) => l.startsWith('W: ')).map((l) => {
  const [front, reading, pos, plain, polite] = l.slice(3).split('|');
  const word = { front, reading, pos };
  const group = groupOf(word);
  return { ...word, group: pos === '명사' ? '명사' : GROUP_NAME[group], ko: { plain: plain.split(';'), polite: polite.split(';') }, plain: tenses(word, 'plain'), polite: tenses(word, 'polite') };
});
const cell = (raw) => { if (!raw || raw === '-') return null; const at = raw.lastIndexOf('='); return { jp: raw.slice(0, at), ko: raw.slice(at + 1) }; };
const groups = loadBlocks('easy.txt', ([slug, title, intro, icon]) => ({ slug, title, intro, icon }), (l) => !l.startsWith('W: ')).map(({ rows, ...g }) => ({
  ...g, patterns: rows.P.map((row) => {
    const [name, form, meaning, tip, now, neg, past, pastneg, front] = row.split('|');
    return { name, form, meaning, tip, cells: [now, neg, past, pastneg].map(cell), front };
  }),
}));

/** 표 맨 위에 보여 줄 대표 단어. 종류마다 하나씩 */
const TABLE = ['行く', '食べる', 'する', '来る', '高い', '静か', '学生'].map((f) => words.find((w) => w.front === f));

const HOW = {
  now: '기본 모양이에요.', neg: 'ない나 ません이 보이면 부정이에요.', past: 'た로 끝나면 과거예요.', pastneg: 'なかった나 ませんでした가 보이면 과거이면서 부정이에요.',
};
/** 끝모양만 보고 뜻을 고르거나, 뜻을 보고 모양을 고른다. */
function wordQuestion(w, style, n, toKo) {
  const jp = w[style]; const ko = w.ko[style];
  const base = {
    itemId: null, type: 'grammar', kind: `tense:${TENSES[n].key}`, lang: toKo ? 'ja' : 'ko', big: toKo, audio: null, sub: style === 'plain' ? '편한 말' : '정중한 말',
    explain: { title: `${jp[n]}  ${ko[n]}`, body: `${TENSES[n].name}: ${HOW[TENSES[n].key]}` }, speech: Ruby.toPlain(jp[n]),
  };
  const plain = jp.map((t) => t.replace(/[⟦⟧]/g, ''));
  return toKo ? { ...base, ask: '무슨 뜻일까요?', prompt: plain[n], ...makeChoices(ko[n], ko) }
    : { ...base, ask: '일본어로 하면?', prompt: ko[n], choiceLang: 'ja', ...makeChoices(plain[n], plain) };
}
function patternQuestion(p, n, toKo) {
  const c = p.cells[n];
  const peers = groups.flatMap((g) => g.patterns).filter((x) => x !== p && x.front !== p.front).flatMap((x) => x.cells).filter(Boolean);
  const mine = p.cells.filter((x) => x && x !== c);
  const near = [...mine, ...shuffle(peers).slice(0, 4 - Math.min(mine.length, 3))];
  const clean = (t) => t.replace(/[⟦⟧]/g, '');
  const base = { itemId: null, type: 'grammar', kind: `easy:${TENSES[n].key}`, audio: null, explain: { title: `${c.jp}  ${c.ko}`, body: `${p.name}: ${p.tip}` }, speech: Ruby.toPlain(c.jp) };
  return toKo ? { ...base, ask: '무슨 뜻일까요?', prompt: clean(c.jp), lang: 'ja', big: true, ...makeChoices(c.ko, near.map((x) => x.ko)) }
    : { ...base, ask: '일본어로 하면?', prompt: c.ko, lang: 'ko', choiceLang: 'ja', ...makeChoices(clean(c.jp), near.map((x) => clean(x.jp))) };
}

/** source: 'tense'는 네 칸 연습, 'easy'는 필수 문형, 묶음 이름은 그 묶음만 */
function questions(name, count = 20) {
  if (name === 'tense') {
    const seen = new Set();
    return [...shuffle(words), ...shuffle(words), ...shuffle(words), ...shuffle(words)].map((w, i) => wordQuestion(w, i % 2 ? 'polite' : 'plain', i % 4, i % 3 !== 2))
      .filter((q) => !seen.has(q.prompt) && seen.add(q.prompt)).slice(0, count);
  }
  const g = groups.find((x) => x.slug === name);
  if (!g && name !== 'all') return null;
  const list = (g ? g.patterns : groups.flatMap((x) => x.patterns)).flatMap((p) => p.cells.map((c, n) => c && [p, n]).filter(Boolean));
  return shuffle(list).slice(0, count).map(([p, n], i) => patternQuestion(p, n, i % 2 === 0));
}

module.exports = { TENSES, TABLE, words, groups, tenses, questions };
