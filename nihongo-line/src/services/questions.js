/* 학습 항목으로 문제를 만든다. DB를 쓰지 않는 순수 함수라 단독으로 시험할 수 있다. */
const Ruby = require('../shared/ruby');
const { furigana } = require('../shared/furigana');
const conjugator = require('../shared/conjugate');

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const senses = (meaning) => meaning.replace(/\(.*?\)/g, '').split(/[,\s]+/).filter(Boolean);
/** 뜻이 하나라도 겹치면 둘 다 정답이 될 수 있으므로 보기에 함께 넣지 않는다. */
const overlaps = (a, b) => senses(a).some((s) => senses(b).includes(s));

/** 정답 하나와 서로 다른 오답 셋을 섞는다. */
function makeChoices(answer, candidates) {
  const wrongs = [];
  for (const c of shuffle(candidates)) {
    if (c && c !== answer && !wrongs.includes(c)) wrongs.push(c);
    if (wrongs.length === 3) break;
  }
  const choices = shuffle([answer, ...wrongs]);
  return { input: 'choice', choices, answer: choices.indexOf(answer) };
}

const SAMPLE = 120; // 단어가 수천 개라 모두 견주지 않고 이만큼만 뽑아 고른다
const sample = (list) => (list.length > SAMPLE ? shuffle(list).slice(0, SAMPLE) : list);

/** 품사와 급수가 같은 낱말을 보기로 써야 뜻을 정확히 알아야 맞힐 수 있다. */
function samePos(item, peers) {
  const pos = peers.filter((p) => p.detail.pos === item.detail.pos);
  const near = pos.filter((p) => p.level === item.level);
  const same = sample(near.length >= 30 ? near : pos).filter((p) => !overlaps(p.meaning, item.meaning));
  return same.length >= 6 ? same : sample(peers);
}

/** 한자는 같은 학년끼리 견준다. */
function sameGrade(item, peers) {
  const same = peers.filter((p) => p.detail.grade === item.detail.grade);
  return same.length >= 12 ? same : peers;
}

const hasKanji = (s) => /[一-龯々]/.test(s);
/** 소리. 직접 넣은 단어는 읽기가 비어 있을 수 있다. */
const soundOf = (word) => word.reading || word.front;
const withRuby = (item) => furigana(item.front, item.reading);
/** 음성으로 읽을 글자. 물결표는 읽지 않는다. */
const spoken = (text) => text.replace(/[〜…]/g, '');
const kanaLabel = (k) => `${k.meaning} (${k.reading})`;

const makers = {
  kana: {
    read: (it, peers) => ({
      ask: '어떻게 읽을까요?', prompt: it.front, lang: 'ja', big: true, audio: null,
      ...makeChoices(kanaLabel(it), peers.filter((p) => p.reading !== it.reading).map(kanaLabel)),
    }),
    pick: (it, peers) => ({
      ask: it.detail.script === 'katakana' ? '알맞은 가타카나는?' : '알맞은 히라가나는?',
      prompt: kanaLabel(it), lang: 'ko', audio: it.front, choiceLang: 'ja',
      ...makeChoices(it.front, peers
        .filter((p) => p.detail.script === it.detail.script && p.reading !== it.reading).map((p) => p.front)),
    }),
  },
  word: {
    meaning: (it, peers) => ({
      ask: '무슨 뜻일까요?', prompt: withRuby(it), lang: 'ja', big: true, audio: soundOf(it),
      ...makeChoices(it.meaning, peers.filter((p) => !overlaps(p.meaning, it.meaning)).map((p) => p.meaning)),
    }),
    japanese: (it, peers) => ({
      ask: '일본어로 하면?', prompt: it.meaning, pic: it.detail.pic, lang: 'ko', audio: null, choiceLang: 'ja',
      ...makeChoices(withRuby(it), peers.filter((p) => !overlaps(p.meaning, it.meaning)).map(withRuby)),
    }),
    // 표기나 소리가 같은 다른 단어의 답도 맞는 답이다. 추린 보기가 아니라 전체(all)에서 찾아 뺀다
    reading: (it, peers, all) => {
      if (!hasKanji(it.front) || !it.reading) return null;
      const right = new Set(all.filter((p) => p.front === it.front).map((p) => p.reading));
      return {
        ask: '어떻게 읽을까요?', prompt: it.front, lang: 'ja', big: true, audio: null, choiceLang: 'ja',
        ...makeChoices(it.reading, similarLength(it.reading, peers.map((p) => p.reading).filter((r) => r && r !== it.reading && !right.has(r)))),
      };
    },
    listen: (it, peers, all) => {
      const right = [it, ...all.filter((p) => soundOf(p) === soundOf(it))];
      return {
        ask: '잘 듣고 뜻을 고르세요', prompt: '', lang: 'ja', audio: soundOf(it), listen: true,
        ...makeChoices(it.meaning, peers.filter((p) => !right.some((w) => overlaps(p.meaning, w.meaning))).map((p) => p.meaning)),
      };
    },
  },
  kanji: {
    name: (it, peers) => ({
      ask: '훈과 음은?', prompt: it.front, lang: 'ja', big: true, audio: null,
      ...makeChoices(it.meaning, peers.filter((p) => !overlaps(p.meaning, it.meaning)).map((p) => p.meaning)),
    }),
    pick: (it, peers) => ({
      ask: '알맞은 한자는?', prompt: it.meaning, lang: 'ko', audio: null, choiceLang: 'ja',
      ...makeChoices(it.front, peers.filter((p) => p.meaning !== it.meaning).map((p) => p.front)),
    }),
    word: (it, peers) => (it.detail.ex && hasKanji(it.detail.ex.word) ? {
      ask: '이 단어는 어떻게 읽을까요?', prompt: it.detail.ex.word, sub: it.detail.ex.meaning,
      lang: 'ja', big: true, audio: null, choiceLang: 'ja',
      ...makeChoices(it.detail.ex.reading, similarLength(it.detail.ex.reading, peers
        .filter((p) => p.detail.ex && p.detail.ex.word !== it.detail.ex.word).map((p) => p.detail.ex.reading))),
    } : null),
  },
  proverb: {
    meaning: (it, peers) => ({
      ask: '이 속담의 뜻은?', prompt: it.front, sub: it.reading, lang: 'ja', audio: it.front,
      ...makeChoices(it.meaning, peers.map((p) => p.meaning)),
    }),
    cloze: (it, peers) => ({
      ask: '빈칸에 들어갈 말은?', prompt: it.detail.cloze, sub: it.meaning, lang: 'ja', audio: null, choiceLang: 'ja',
      ...makeChoices(it.detail.blank, peers.map((p) => p.detail.blank)),
    }),
  },
};
const sentence = {
  cloze: (it) => ({
    ask: '빈칸에 들어갈 말은?', prompt: it.detail.cloze, sub: it.detail.ko, lang: 'ja', audio: null, choiceLang: 'ja',
    ...makeChoices(it.detail.blank, it.detail.wrongs),
  }),
  order: (it) => ({
    ask: '순서대로 눌러 문장을 완성하세요', prompt: it.detail.ko, lang: 'ko', audio: null,
    input: 'order', choices: scramble(it.detail.tokens), choiceLang: 'ja',
    answer: [it.detail.full, ...it.detail.orders].map(Ruby.toPlain),
  }),
};
// 급수별 문형은 어순 문제 대신 뜻을 묻는다. 뜻이 닮은 문형은 같은 과에 모여 있어서 다른 과에서 보기를 고른다
const pattern = {
  cloze: sentence.cloze,
  meaning: (it, peers) => ({
    ask: '이 문형의 뜻은?', prompt: it.detail.label, lang: 'ja', big: true, audio: null,
    ...makeChoices(it.meaning, peers.filter((p) => p.level === it.level && p.detail.topic !== it.detail.topic && !overlaps(p.meaning, it.meaning)).map((p) => p.meaning)),
  }),
};
makers.grammar = sentence;
makers.usage = sentence;
makers.phrase = {
  meaning: (it, peers) => ({
    ask: '무슨 뜻일까요?', prompt: it.detail.label, lang: 'ja', big: true, audio: spoken(it.front),
    ...makeChoices(it.meaning, peers.filter((p) => !overlaps(p.meaning, it.meaning)).map((p) => p.meaning)),
  }),
  japanese: (it, peers) => ({
    ask: '이 말을 일본어로 하면?', prompt: it.meaning, sub: `말투: ${it.detail.tone}`, lang: 'ko', audio: null, choiceLang: 'ja',
    ...makeChoices(it.detail.label, peers.filter((p) => !overlaps(p.meaning, it.meaning)).map((p) => p.detail.label)),
  }),
  listen: (it, peers) => ({
    ask: '잘 듣고 뜻을 고르세요', prompt: '', lang: 'ja', audio: spoken(it.front), listen: true,
    ...makeChoices(it.meaning, peers.filter((p) => !overlaps(p.meaning, it.meaning)).map((p) => p.meaning)),
  }),
};
const makersOf = (item) => (item.type === 'grammar' && item.detail.topic ? pattern : makers[item.type]);

/** 길이가 비슷한 읽기를 앞에 두어 눈치로 맞히기 어렵게 한다. */
function similarLength(reading, others) {
  const near = [...new Set(others)].filter((r) => Math.abs(r.length - reading.length) <= 1);
  return near.length >= 3 ? near : others;
}
/** 이미 정답 순서로 나오지 않게 섞는다. */
function scramble(tokens) {
  let mixed = shuffle(tokens);
  for (let i = 0; i < 5 && mixed.join('') === tokens.join(''); i += 1) mixed = shuffle(tokens);
  return mixed;
}

/** 정답을 보여 줄 때 함께 나오는 해설 */
function explain(it) {
  switch (it.type) {
    case 'kana': return { title: `${it.front}  ${kanaLabel(it)}`, body: '' };
    case 'word': return { title: `${withRuby(it)}  ${it.meaning}`, body: it.detail.pos || '' };
    case 'kanji': return {
      title: `${it.front}  ${it.meaning}`,
      body: [it.detail.on && `음독 ${it.detail.on}`, it.detail.kun && `훈독 ${it.detail.kun}`,
        it.detail.ex && `${it.detail.ex.word}(${it.detail.ex.reading}) ${it.detail.ex.meaning}`].filter(Boolean).join(' / '),
    };
    case 'proverb': return { title: `${it.front}  ${it.meaning}`, body: `직역: ${it.detail.literal}. ${it.detail.when} 써요.` };
    case 'phrase': return { title: `${it.detail.label}  ${it.meaning}`, body: it.detail.explain };
    default: return { title: `${it.detail.full}  ${it.detail.ko}`, body: it.detail.explain };
  }
}
const speech = (it) => ({
  kana: it.front, word: soundOf(it), kanji: it.detail.ex?.reading || it.front, proverb: it.front, phrase: spoken(it.front),
}[it.type] ?? Ruby.toPlain(it.detail.full));

/**
 * @param {object} item 출제할 항목
 * @param {object[]} peers 같은 종류의 다른 항목
 * @param {{ kinds?: string[], tts?: boolean }} options tts: 브라우저에 일본어 음성이 있는지
 */
function makeQuestion(item, peers, { kinds, tts = false } = {}) {
  const available = Object.keys(makersOf(item))
    .filter((k) => (!kinds || kinds.includes(k)) && (k !== 'listen' || tts));
  const others = peers.filter((p) => p.id !== item.id);
  const candidates = item.type === 'word' ? samePos(item, others) : item.type === 'kanji' ? sameGrade(item, others) : others;
  for (const kind of shuffle(available)) {
    const q = makersOf(item)[kind](item, candidates, others);
    if (q) return { itemId: item.id, type: item.type, kind, ...q, explain: explain(item), speech: speech(item) };
  }
  return null;
}

/** 활용 문제. 단어 자체의 복습과는 상관없으므로 itemId를 비운다. */
function makeConjugation(word, form) {
  const w = { front: word.front, reading: word.reading, pos: word.detail.pos };
  if (!conjugator.canUse(w, form)) return null;
  const { label, ko } = conjugator.FORMS[form];
  const right = conjugator.conjugate(w, form);
  const wrongs = conjugator.mistakes(w, form).map((m) => (/^来/.test(m.plain) ? m.plain : m.text));
  return {
    itemId: null, type: 'grammar', kind: `conj:${form}`,
    ask: `${label}(으)로 바꾸면?`.replace('형(으)로', '형으로').replace('(으)로', '로'), prompt: withRuby(word), sub: `${word.meaning} / ${ko}`,
    lang: 'ja', big: true, audio: null, choiceLang: 'ja', ...makeChoices(/^来/.test(right.plain) ? right.plain : right.text, wrongs),
    explain: { title: `${withRuby(word)} → ${right.text}`, body: conjugator.why(w, form) }, speech: right.plain,
  };
}
/** 자주 하는 실수를 바로잡는 문제 */
function makeMistake({ wrong, right, ko, why }) {
  const clean = wrong.replace(/\(.*?\)$/, '');
  return {
    itemId: null, type: 'grammar', kind: 'mistake', ask: '맞는 문장은 어느 쪽일까요?', prompt: ko, lang: 'ko', audio: null, choiceLang: 'ja',
    ...makeChoices(right, [clean]), explain: { title: right, body: why }, speech: Ruby.toPlain(right),
  };
}

/** 답을 채점한다. 어순 문제는 허용하는 모든 순서를 인정한다. */
function isCorrect(question, answer) {
  if (question.input === 'choice') return Number.isInteger(answer) && answer === question.answer;
  if (!Array.isArray(answer) || answer.length !== question.choices.length) return false;
  if (new Set(answer).size !== answer.length) return false;
  const text = answer.map((i) => question.choices[i]).join('');
  return question.answer.includes(Ruby.toPlain(text));
}

/** 화면에 보낼 문제. 정답과 해설은 뺀다. */
const publicQuestion = ({ answer, explain: _e, speech: _s, itemId: _i, right: _r, ...q }) => q;

module.exports = { makeChoices, makeQuestion, makeConjugation, makeMistake, isCorrect, publicQuestion, shuffle, overlaps, withRuby };
