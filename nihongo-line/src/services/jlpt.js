/* JLPT 준비: 영역별 연습과 모의시험. 문제는 모두 직접 지은 것이고, 점수는 실제 시험의 배점과 합격선에 맞춰 어림한다. */
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { loadJlpt } = require('./content');
const { makeChoices, makeQuestion, shuffle } = require('./questions');
const dojo = require('./dojo');
const { pageOf } = require('./kanjibook');
const study = require('./study');
const Ruby = require('../shared/ruby');
const { LEVELS } = require('../shared/levels');
const { HttpError } = require('../middleware/errors');

const TEXTS = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/core/jlpt.json'), 'utf8')); // 글: [읽기를 단 글, 한글 발음]
study.addSounds(TEXTS);
const POOL = loadJlpt();

const SECTIONS = {
  vocab: { name: '문자·어휘', icon: 'books', note: '한자 읽기, 표기, 바꿔 말하기' },
  grammar: { name: '문법', icon: 'puzzle-piece', note: '빈칸 채우기, 문장 만들기' },
  reading: { name: '독해', icon: 'open-book', note: '짧은 글, 긴 글, 안내문에서 찾기' },
  listening: { name: '청해', icon: 'headphone', note: '대화 듣고 답하기, 바로 대답하기' },
};
const MINUTES = { 5: 30, 4: 35, 3: 40, 2: 45, 1: 50 };
/** 실제 시험의 배점과 합격선. 영역마다 넘어야 하는 점수도 따로 있다. */
const SPLIT = [{ name: '언어지식', of: ['vocab', 'grammar'], max: 60, min: 19 }, { name: '독해', of: ['reading'], max: 60, min: 19 }, { name: '청해', of: ['listening'], max: 60, min: 19 }];
const JOINED = [{ name: '언어지식·독해', of: ['vocab', 'grammar', 'reading'], max: 120, min: 38 }, { name: '청해', of: ['listening'], max: 60, min: 19 }];
const PARTS = { 5: JOINED, 4: JOINED, 3: SPLIT, 2: SPLIT, 1: SPLIT };
const PASS = { 5: 80, 4: 90, 3: 95, 2: 90, 1: 100 };

const rubyOf = (text) => TEXTS[Ruby.toPlain(text)]?.[0] || text;
const levelOf = (value) => { const n = Number(value); if (!LEVELS.includes(n)) throw new HttpError(404, '없는 급수예요.'); return n; };

/** 바꿔 말하기 */
const synonym = (s) => ({
  itemId: null, type: 'word', kind: `synonym:${Ruby.toPlain(s.text)}`, ask: '표시된 말과 뜻이 가장 가까운 것은?', prompt: s.text, said: study.soundOf(Ruby.toPlain(s.text)), lang: 'ja', audio: null, choiceLang: 'ja',
  ...makeChoices(rubyOf(s.choices[0]), s.choices.slice(1).map(rubyOf)),
  explain: { title: `${/⟦(.+?)⟧/.exec(s.text)[1]}  ${rubyOf(s.choices[0])}`, body: s.ko }, speech: Ruby.toPlain(s.text),
});
const explained = (q, right) => ({ title: `${q.ask ? `${rubyOf(q.ask)}  ` : ''}${rubyOf(right)}`, body: study.talk(q.why, TEXTS) });

/** 독해. 글 하나에 딸린 물음은 이어서 나온다. */
const readingQuestions = (r) => r.questions.map((q, i) => ({
  itemId: null, type: 'reading', kind: `read:${r.id}:${i}`, topic: r.topic, ask: rubyOf(q.ask), askLang: 'ja', prompt: '', lang: 'ja', audio: null, choiceLang: 'ja', passage: r.lines.map((l) => [rubyOf(l), TEXTS[Ruby.toPlain(l)]?.[1] || '']),
  ...makeChoices(rubyOf(q.choices[0]), q.choices.slice(1).map(rubyOf)),
  explain: { ...explained(q, q.choices[0]), ko: r.ko }, speech: Ruby.toPlain(q.choices[0]),
}));

const heard = (who, jp) => ({ who, jp: rubyOf(jp), sound: TEXTS[Ruby.toPlain(jp)]?.[1] || '' });
/** 청해. 상황과 물음, 대화, 다시 물음 순서로 들려준다. 즉시 응답은 보기도 소리로만 들려준다. */
const listeningQuestions = (l) => l.questions.map((q, i) => {
  const base = { itemId: null, type: 'listening', kind: `listen:${l.id}:${i}`, topic: l.kind, prompt: '', lang: 'ja', audio: null };
  if (l.kind === '즉시 응답') {
    const choices = shuffle(q.choices);
    const answer = choices.indexOf(q.choices[0]);
    const other = l.lines[0].who === '男' ? '女' : '男';
    const script = [...l.lines.map((x) => heard(x.who, x.jp)), ...choices.flatMap((c, n) => [{ who: '放', jp: `${n + 1}`, count: true }, heard(other, c)])];
    return { ...base, ask: '잘 듣고 알맞은 대답을 고르세요', input: 'choice', choices: choices.map((_, n) => `${n + 1}번`), choiceLang: 'ko', answer, fixed: true, script, right: rubyOf(q.choices[0]), explain: { ...explained(q, q.choices[0]), script }, speech: q.choices[0] };
  }
  // 개요 이해는 실제 시험처럼 물음을 대화가 끝난 뒤에만 알려 준다
  const ask = heard('放', q.ask);
  const script = [heard('放', l.scene), ...(l.kind === '개요 이해' ? [] : [ask]), ...l.lines.map((x) => heard(x.who, x.jp)), ask];
  return { ...base, ask: rubyOf(q.ask), askLang: 'ja', choiceLang: 'ja', ...makeChoices(rubyOf(q.choices[0]), q.choices.slice(1).map(rubyOf)), script, explain: { ...explained(q, q.choices[0]), script, ko: l.ko }, speech: Ruby.toPlain(q.choices[0]) };
});

const some = (list, n) => shuffle(list).slice(0, n);
async function vocabQuestions(level, read, pick, similar) {
  const all = (await itemsRepo.sameType(['kanji'])).filter((k) => k.deck === 'core');
  const peers = all.filter((k) => k.level === level);
  // 아직 배우지 않은 급수의 한자가 물음에 섞이면 그 급수의 시험이 되지 않는다. 글에는 한 급수 위까지만 둔다
  const levels = new Map(all.map((k) => [k.front, k.level]));
  const within = (text, limit) => [...text].every((c) => !levels.has(c) || levels.get(c) >= limit);
  const fits = (k) => pageOf(k.front).sentences.filter((s) => within(s.word, level) && within(Ruby.toPlain(s.whole), level - 1)).slice(0, 6);
  const list = shuffle(peers.filter((k) => fits(k).length));
  const seen = new Set();
  const make = (form, n) => {
    const out = [];
    while (out.length < n && list.length) {
      const k = list.pop();
      const q = dojo.sentenceQuestion(k, peers, { form, sentence: shuffle(fits(k))[0] });
      // 한 시험에 같은 문장이 두 번 나오지 않게 한다. 실제 시험에는 우리말 뜻이 없다
      if (q?.choices.length === 4 && !seen.has(q.speech)) { seen.add(q.speech); out.push({ ...q, sub: '' }); }
    }
    return out;
  };
  return [...make('read', read), ...make('pick', pick), ...some(POOL.synonyms.filter((s) => s.level === level), similar).map(synonym)];
}
async function grammarQuestions(level, n) {
  const peers = await itemsRepo.sameType(['grammar']);
  return (await itemsRepo.byLevel('grammar', level, n * 2)).map((i) => makeQuestion(i, peers, { kinds: ['cloze', 'order'] })).filter(Boolean).slice(0, n);
}
const passages = (level, n) => some(POOL.reading.filter((r) => r.level === level), n).sort((a, b) => a.id.localeCompare(b.id)).flatMap(readingQuestions);
function talks(level, long, quick) {
  const mine = POOL.listening.filter((l) => l.level === level);
  const isQuick = (l) => l.kind === '즉시 응답';
  return [...some(mine.filter((l) => !isQuick(l)), long), ...some(mine.filter(isQuick), quick)].flatMap(listeningQuestions);
}

/** 영역 하나를 연습하거나(vocab, grammar, reading, listening) 모두 이어 시험 본다(full). */
async function questions(levelText, section) {
  const level = levelOf(levelText);
  const full = section === 'full';
  const made = {
    vocab: () => vocabQuestions(level, ...(full ? [5, 5, 3] : [4, 4, 4])), grammar: () => grammarQuestions(level, full ? 8 : 12),
    reading: () => passages(level, full ? 5 : 4), listening: () => talks(level, full ? 4 : 3, full ? 4 : 3),
  };
  if (!full && !Object.hasOwn(SECTIONS, section)) throw new HttpError(404, '없는 영역이에요.');
  const out = [];
  for (const name of full ? Object.keys(SECTIONS) : [section]) out.push(...(await made[name]()).map((q) => ({ ...q, section: name })));
  return out;
}

const LANGS = /[{}⟦⟧]/;
/** 시험지에 보일 모양. 한글 발음은 모두 빼고, N1과 N2는 실제 시험처럼 후리가나도 뺀다. */
function examPaper(q, level) {
  const bare = (t) => (level <= 2 && LANGS.test(t) ? t.replace(/\{([^/{}]+)\/[^/{}]+\}/g, '$1') : t);
  const { said, script, ...rest } = q;
  return { ...rest, ask: bare(q.ask), prompt: bare(q.prompt), choices: q.choices.map(bare), ...(q.passage && { passage: q.passage.map(([jp]) => [bare(jp), '']) }), ...(script && { script: script.map(({ who, jp, count }) => ({ who, jp: bare(jp), count })) }) };
}

/** 맞힌 비율을 실제 배점으로 바꾼 어림 점수 */
function score(level, list, results) {
  const sections = Object.entries(SECTIONS).map(([name, s]) => {
    const mine = list.map((q, i) => ({ q, r: results[i] })).filter(({ q }) => q.section === name);
    return { name, label: s.name, total: mine.length, correct: mine.filter(({ r }) => r?.first).length };
  });
  const parts = PARTS[level].map(({ of, ...p }) => {
    const mine = sections.filter((s) => of.includes(s.name));
    const rate = mine.reduce((n, s) => n + s.correct, 0) / Math.max(1, mine.reduce((n, s) => n + s.total, 0));
    return { ...p, score: Math.round(rate * p.max) };
  });
  const total = parts.reduce((n, p) => n + p.score, 0);
  const weakest = [...sections].sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
  return { level, sections, parts, score: total, max: 180, line: PASS[level], pass: total >= PASS[level] && parts.every((p) => p.score >= p.min), weakest: weakest.name };
}

/** JLPT 화면의 자료 */
async function page(user, wanted) {
  const [rows] = await pool.query("SELECT game, score, created_at FROM game_records WHERE user_id = ? AND game LIKE 'jlpt:%' ORDER BY id DESC LIMIT 200", [user.id]);
  const best = (level) => Math.max(-1, ...rows.filter((r) => r.game === `jlpt:${level}`).map((r) => r.score));
  const level = LEVELS.includes(Number(wanted)) ? Number(wanted) : Number(rows[0]?.game.split(':')[1]) || 5;
  const count = (list) => list.filter((x) => x.level === level).length;
  return {
    level, levels: LEVELS.map((l) => ({ level: l, best: best(l), line: PASS[l] })), minutes: MINUTES[level], line: PASS[level], parts: PARTS[level], sections: SECTIONS,
    history: rows.filter((r) => r.game === `jlpt:${level}`).slice(0, 6), pool: { reading: count(POOL.reading), listening: count(POOL.listening) },
  };
}

module.exports = { SECTIONS, MINUTES, PASS, PARTS, POOL, questions, examPaper, score, page, listeningQuestions, readingQuestions };
