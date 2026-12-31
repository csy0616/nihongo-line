/* 퀴즈 진행: 출제, 채점, 경험치, 복습 일정 갱신 */
const crypto = require('crypto');
const { pool, withTransaction } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { makeQuestion, makeConjugation, makeMistake, isCorrect, publicQuestion, shuffle } = require('./questions');
const { saveReview } = require('./reviews');
const { FORMS } = require('../shared/conjugate');
const courses = require('./courses');
const mysongs = require('./mysongs');
const lyrics = require('./lyrics');
const dojo = require('./dojo');
const easy = require('./easy');
const study = require('./study');
const { THEME_DAYS } = require('./content');
const notes = require('./notes');
const songflow = require('./songflow');
const flow = require('./flow');
const jlpt = require('./jlpt');
const { recordStudy } = require('./progress');
const { SEGMENTS, segmentItems, isDay } = require('./lessons');
const { levelName } = require('../shared/levels');
const { HttpError } = require('../middleware/errors');

const ALL_TYPES = ['kana', 'word', 'kanji', 'grammar', 'usage', 'proverb', 'phrase'];
const SPRINT_SECONDS = 60;
const EXAM_GRACE = 20;
const SPRINT_GRACE = 3; // 마지막 답이 네트워크를 타고 오는 시간
const XP = { base: 10, maxCombo: 10, sprint: 5, finish: 20, perfect: 30 };

const TEST_PLAN = [['kana', 4], ['word', 6], ['kanji', 5], ['grammar', 3], ['usage', 1], ['proverb', 1]];
/** 급수를 골라 보는 실력 측정 */
const LEVEL_TEST_PLAN = [['word', 8], ['kanji', 6], ['grammar', 6]];

const CONJ_COUNT = 12;
/** 활용 문제. 여러 활용을 고르면 고르게 섞는다. */
async function conjugations(forms, count = CONJ_COUNT) {
  const words = (await itemsRepo.sameType(['word'])).filter(courses.canDrill);
  const out = [];
  const queues = forms.map((form) => shuffle(words).map((w) => () => makeConjugation(w, form)));
  for (let turn = 0; out.length < count && queues.some((q) => q.length); turn += 1) {
    const q = queues[turn % queues.length].shift()?.();
    if (q) out.push(q);
  }
  return shuffle(out);
}

/**
 * 문제 묶음. source는 'topic:te', 'conj:te,ta', 'song:lemon', 'mysong:3', 'dojo:12:kun', 'book:star' 같은 이름이다.
 * @returns {Promise<{items: object[], extra: object[]}>} extra는 이미 만들어진 문제
 */
async function pickSet(user, source, tts) {
  const [kind, name = ''] = String(source || '').split(/:(.*)/);
  switch (kind) {
    case 'topic': {
      const t = await courses.topic(name);
      // 문형마다 빈칸과 어순을 한 번씩. 문형이 많은 과는 골라서 낸다
      const items = t.items.length <= 7 ? [...t.items, ...shuffle(t.items)] : shuffle(t.items).slice(0, 12);
      return { items, extra: [...t.mistakes.map(makeMistake), ...(t.forms.length ? await conjugations(t.forms, 5) : [])] };
    }
    case 'conj': {
      const forms = name.split(',').filter((f) => Object.hasOwn(FORMS, f));
      if (!forms.length) throw new HttpError(400, '연습할 활용을 골라 주세요.');
      return { items: [], extra: await conjugations(forms) };
    }
    case 'song': {
      const [, slug, part, no] = /^([\w-]+):(\w+):(\d+)$/.exec(name) || [];
      if (part) return songflow.pick(user, `song:${slug}`, part, Number(no));
      const s = await courses.song(name);
      return { items: [...shuffle(s.items).slice(0, 8), ...shuffle(s.kanji).slice(0, 8), ...shuffle(s.words.filter((w) => w.id)).slice(0, 8)], extra: [] };
    }
    case 'path': {
      const [no, n] = name.split(':').map(Number);
      return { items: [], extra: await dojo.lessonQuestions(no, n, tts), inOrder: true };
    }
    case 'hot': {
      const [, level, n] = /^n([1-5]):(\d{1,2}|test)$/.exec(name) || [];
      if (!level) throw new HttpError(404, '없는 묶음이에요.');
      return { items: [], extra: await dojo.hotQuestions(Number(level), n, tts), inOrder: n !== 'test' };
    }
    case 'drill': {
      const [where, drill] = name.split(':');
      return { items: [], extra: await dojo.drillQuestions(where, drill, tts) };
    }
    case 'jlpt': {
      const [level, section] = name.split(':');
      return { items: [], extra: await jlpt.questions(level, section), inOrder: true };
    }
    case 'notes': return { items: [], extra: await notes.questions(user, name) };
    case 'dojo': {
      const [no, gate] = name.split(':');
      return { items: [], extra: await dojo.gateQuestions(Number(no), gate) };
    }
    case 'spartan': return { items: [], extra: await dojo.spartan(user) };
    case 'kun': case 'on': return { items: [], extra: await dojo.levelWords(kind, Number(name)) };
    case 'reading': return { items: [], extra: await dojo.levelSentences(Number(name)) };
    case 'char': return { items: [], extra: await dojo.charQuestions(name) };
    case 'easy': {
      const list = easy.questions(name);
      if (list) return { items: [], extra: list };
    }
    // falls through
    case 'pack': return { items: shuffle((await courses.pack(name)).items), extra: [] };
    case 'phrase': return { items: shuffle((await courses.phrases(name)).items), extra: [] };
    case 'mysong': {
      const [, id, part, no] = /^(\d+):(\w+):(\d+)$/.exec(name) || [];
      if (part) return songflow.pick(user, `mysong:${id}`, part, Number(no));
      const s = await mysongs.find(user.id, name);
      // 앱에 있는 노래에 가사를 넣었으면 그 노래의 퀴즈와 겹치지 않게 가사 문제만 낸다
      return { items: s.slug ? [] : [...shuffle(s.items).slice(0, 4), ...shuffle(s.kanji).slice(0, 6)], extra: lyrics.questions(s, 20) };
    }
    case 'book': {
      const get = { __proto__: null, star: itemsRepo.starred, wrong: itemsRepo.weakest, today: itemsRepo.studiedToday }[name];
      if (get) return { items: await get(user.id, 20), extra: [] };
    }
    // falls through
    default: throw new HttpError(400, '없는 문제 묶음이에요.');
  }
}

/** 모드별로 출제할 항목을 고른다. */
async function pickItems(user, { mode, day, segment, types, deck, level }) {
  switch (mode) {
    case 'lesson': {
      if (!(await isDay(day)) || !SEGMENTS[segment]) throw new HttpError(400, '없는 구간이에요.');
      const items = await segmentItems(day, segment);
      const list = shuffle(items).slice(0, 20);
      // 항목이 적은 구간은 문제 형식을 바꿔 한 번 더 낸다
      return list.length <= 4 ? [...list, ...shuffle(list)] : list;
    }
    case 'review': return shuffle(await itemsRepo.due(user.id, 20));
    case 'weak': return shuffle(await itemsRepo.weakest(user.id, 15));
    case 'practice': return itemsRepo.random({ types, deck, maxDay: THEME_DAYS, limit: 15 });
    case 'sprint': {
      const known = await itemsRepo.studied(user.id, 60);
      const usable = known.filter((i) => ['kana', 'word', 'kanji'].includes(i.type));
      return usable.length >= 20 ? usable
        : itemsRepo.random({ types: ['kana', 'word'], maxDay: user.kana_level ? 10 : 3, limit: 60 });
    }
    case 'build': {
      const items = await itemsRepo.random({ types: ['grammar', 'usage'], maxDay: THEME_DAYS, limit: 40 });
      return items.filter((i) => i.detail.tokens).slice(0, 10);
    }
    case 'test': {
      if (level) return (await Promise.all(LEVEL_TEST_PLAN.map(([type, limit]) => itemsRepo.byLevel(type, level, limit)))).flat();
      const groups = await Promise.all(TEST_PLAN.map(([type, limit]) =>
        itemsRepo.random({ types: [type], maxDay: THEME_DAYS, limit })));
      return groups.flat();
    }
    default: throw new HttpError(400, '없는 퀴즈예요.');
  }
}

const levelOfExam = (source) => Number(/^jlpt:([1-5]):full$/.exec(source || '')?.[1]) || null;
const examEnd = (s) => new Date(s.created_at).getTime() + (jlpt.MINUTES[levelOfExam(s.segment)] * 60 + EXAM_GRACE) * 1000;
const isQuiet = (mode) => ['test', 'exam'].includes(mode); // 끝날 때까지 정답을 알려 주지 않는 퀴즈

async function start(user, options) {
  const { mode } = options;
  const exam = mode === 'exam' ? levelOfExam(options.source) : null;
  if (mode === 'exam' && !exam) throw new HttpError(400, '없는 시험이에요.');
  const { items, extra, inOrder } = ['set', 'exam'].includes(mode) ? await pickSet(user, options.source, options.tts) : { items: await pickItems(user, options), extra: [] };
  if (!items.length && !extra.length) {
    throw new HttpError(409, mode === 'review' ? '지금 복습할 것이 없어요.' : '아직 낼 문제가 없어요.');
  }
  const peersOf = {};
  for (const type of new Set(items.map((i) => i.type))) peersOf[type] = await itemsRepo.sameType([type]);

  const used = new Map(); // 같은 항목이 다시 나오면 다른 형식으로 낸다
  const made = items.map((item) => {
    const before = used.get(item.id);
    const kinds = { build: ['order'], sprint: ['read', 'meaning', 'name'] }[mode];
    const own = peersOf[item.type].filter((p) => p.deck === item.deck);
    const peers = own.length > 12 ? own : peersOf[item.type]; // 개인 자료가 몇 개뿐이면 보기가 모자라므로 기본 자료에서도 고른다
    // 익숙해진 한자는 복습에서 훈독 단어나 문장 속 글자로 묻는다
    if (item.type === 'kanji' && item.deck === 'core' && item.box >= 2 && ['review', 'weak', 'set'].includes(mode)) return dojo.adaptive(item, peers.filter((p) => p.level === item.level));
    let q = makeQuestion(item, peers, { kinds, tts: options.tts });
    for (let i = 0; i < 8 && before && q?.kind === before; i += 1) q = makeQuestion(item, peers, { kinds, tts: options.tts });
    if (q) used.set(item.id, q.kind);
    return q;
  }).filter(Boolean);
  const questions = inOrder ? extra : extra.length ? [...made.slice(0, 3), ...shuffle([...made.slice(3), ...extra])] : made;

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO quiz_sessions (id, user_id, mode, day, segment, questions, results, total, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?)`,
    [id, user.id, mode, mode === 'lesson' ? options.day : null, { lesson: options.segment, set: options.source, exam: options.source, test: options.level && levelName(options.level) }[mode] ?? null,
      JSON.stringify(questions), questions.length, new Date()],
  );
  if (exam) return { id, mode, seconds: null, limit: jlpt.MINUTES[exam] * 60, questions: questions.map((q) => jlpt.examPaper(publicQuestion(q), exam)) };
  return { id, mode, seconds: mode === 'sprint' ? SPRINT_SECONDS : null, limit: null, questions: questions.map((q) => ({ ...publicQuestion(q), sounds: study.choiceSounds(q), ask: study.askOf(q), said: study.promptSound(q) })) };
}

async function lockSession(conn, userId, id, allowFinished = false) {
  const [[s]] = await conn.query('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ? FOR UPDATE', [id, userId]);
  if (!s) throw new HttpError(404, '퀴즈를 찾을 수 없어요. 처음부터 다시 시작해 주세요.');
  if (s.finished_at && !allowFinished) throw new HttpError(409, '이미 끝난 퀴즈예요.');
  return s;
}

/** 한 문제를 채점한다. 처음 푼 결과만 점수와 복습 일정에 반영하고, 다시 푸는 것은 연습으로 본다. */
function answer(user, id, index, value) {
  return withTransaction(async (conn) => {
    const now = new Date();
    const s = await lockSession(conn, user.id, id);
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]); // 게임, 단어장과 같은 차례로 잠근다
    const q = s.questions[index];
    if (!q) throw new HttpError(400, '없는 문제예요.');
    if (s.mode === 'sprint' && now - s.created_at > (SPRINT_SECONDS + SPRINT_GRACE) * 1000) {
      throw new HttpError(409, '시간이 끝났어요.');
    }
    if (s.mode === 'exam' && now > examEnd(s)) throw new HttpError(409, '시험 시간이 끝났어요.');
    const prev = s.results[index];
    if (prev?.solved || (prev && ['test', 'exam', 'sprint'].includes(s.mode))) {
      // 채점한 뒤 답장이 끊기면 같은 답이 다시 온다. 점수는 그대로 두고 답장만 다시 보낸다
      if (isQuiet(s.mode)) return { recorded: true };
      return { correct: prev.solved, combo: s.combo, xp: 0, answer: q.answer, explain: study.dress(q), speech: q.speech, sound: study.soundOf(q.speech), note: await notes.stateOf(conn, user.id, q) };
    }

    const correct = isCorrect(q, value);
    const first = !prev;
    const combo = first ? (correct ? s.combo + 1 : 0) : s.combo;
    let xp = 0;
    if (first && correct) xp = s.mode === 'sprint' ? XP.sprint : XP.base + Math.min(combo - 1, XP.maxCombo);

    const results = { ...s.results, [index]: { first: first ? correct : prev.first, solved: correct } };
    await conn.query(
      `UPDATE quiz_sessions SET results = ?, combo = ?, max_combo = GREATEST(max_combo, ?),
         xp = xp + ?, correct = correct + ? WHERE id = ?`,
      [JSON.stringify(results), combo, combo, xp, first && correct ? 1 : 0, id],
    );
    if (first) {
      if (q.itemId) await saveReview(conn, user.id, q.itemId, correct, now);
      await recordStudy(conn, user.id, { xp, answers: 1, correct: correct ? 1 : 0 }, now);
    }
    const note = first ? await notes.record(conn, user.id, q, { correct, value, gaveUp: value === null, now }) : await notes.stateOf(conn, user.id, q);
    // 실력 측정과 모의시험에서는 끝날 때까지 정답을 알려 주지 않는다
    if (isQuiet(s.mode)) return { recorded: true };
    return { correct, combo, xp, answer: q.answer, explain: study.dress(q), speech: q.speech, sound: study.soundOf(q.speech), note };
  });
}

async function finish(user, id) {
  const result = await withTransaction(async (conn) => {
    const s = await lockSession(conn, user.id, id, true);
    const again = Boolean(s.finished_at); // 답장이 끊겨 다시 온 요청. 저장은 하지 않고 결과만 다시 보낸다
    const results = Object.values(s.results);
    const answered = results.length;
    const complete = answered === s.total && (isQuiet(s.mode) || results.every((r) => r.solved));
    // 모의시험은 시간이 끝나거나 먼저 그만두면 남은 문제를 틀린 것으로 본다
    if (!['sprint', 'exam'].includes(s.mode) && !complete) throw new HttpError(409, '아직 남은 문제가 있어요.');

    const perfect = answered > 0 && s.correct === answered && s.mode !== 'sprint' && complete;
    const bonus = again || answered === 0 || s.mode === 'sprint' ? 0 : XP.finish + (perfect ? XP.perfect : 0);
    if (!again) await conn.query('UPDATE quiz_sessions SET finished_at = ?, xp = xp + ? WHERE id = ?', [new Date(), bonus, id]);
    if (bonus) await recordStudy(conn, user.id, { xp: bonus });

    let best = null;
    if (s.mode === 'sprint') {
      // 다시 온 요청이면 이번 판의 기록은 빼고 견준다
      const before = new Date(again ? s.finished_at - 2000 : Date.now() + 60000);
      const [[row]] = await conn.query('SELECT MAX(score) AS best FROM game_records WHERE user_id = ? AND game = "sprint" AND created_at < ?', [user.id, before]);
      best = row.best;
      if (!again) await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, "sprint", ?, ?)',
        [user.id, s.correct, new Date()]);
    }
    if (s.mode === 'lesson') {
      await conn.query('INSERT IGNORE INTO segment_clears (user_id, day, segment, cleared_at) VALUES (?, ?, ?, ?)',
        [user.id, s.day, s.segment, new Date()]);
    }
    const exam = s.mode === 'exam' ? jlpt.score(levelOfExam(s.segment), s.questions, s.results) : null;
    if (exam && !again) await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, ?, ?, ?)', [user.id, `jlpt:${exam.level}`, exam.score, new Date()]);
    // 한자 도장은 정해진 비율을 넘겨야 통과한다
    const line = s.mode === 'set' ? dojo.passLine(s.segment) : null;
    const passed = line === null ? null : s.correct / s.total >= line;
    if (passed || (s.mode === 'set' && /^(topic|song|pack|phrase|path|hot|mysong):/.test(s.segment))) {
      await conn.query('INSERT IGNORE INTO segment_clears (user_id, day, segment, cleared_at) VALUES (?, 0, ?, ?)',
        [user.id, s.segment, new Date()]);
    }
    // 세 수업을 모두 마치면 훈음 관문을 지난 것으로 적는다
    const [, step] = (s.mode === 'set' && /^path:(\d+):\d$/.exec(s.segment)) || [];
    if (step) {
      const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM segment_clears WHERE user_id = ? AND day = 0 AND segment IN (?)', [user.id, Array.from({ length: dojo.LESSONS }, (_, i) => `path:${step}:${i + 1}`)]);
      if (n === dojo.LESSONS) {
        for (const name of [`dojo:${step}:meaning`, `learn:dojo:${step}:chars`]) await conn.query('INSERT IGNORE INTO segment_clears (user_id, day, segment, cleared_at) VALUES (?, 0, ?, ?)', [user.id, name, new Date()]);
      }
    }
    return {
      segment: s.segment,
      mode: s.mode, day: s.day, exam, answered, source: ['set', 'exam'].includes(s.mode) ? s.segment : null, total: s.mode === 'sprint' ? answered : s.total, correct: s.correct,
      maxCombo: s.max_combo, xp: s.xp + bonus, perfect, previousBest: best, passed, need: line === null ? null : Math.ceil(line * s.total),
      review: s.questions.map((q, i) => ({ q, r: s.results[i] })).filter(({ r }) => r && !r.first)
        .map(({ q }) => ({ ...study.dress(q), speech: q.speech, type: q.type })),
      byType: s.mode === 'test' ? scoreByType(s) : null,
    };
  });
  return { ...result, next: await flow.after(user, result).catch(() => null) }; // 푸는 사이 노래를 지웠어도 결과는 보여 준다
}

function scoreByType(s) {
  const map = {};
  s.questions.forEach((q, i) => {
    const row = (map[q.type] ??= { type: q.type, total: 0, correct: 0 });
    row.total += 1;
    if (s.results[i]?.first) row.correct += 1;
  });
  return Object.values(map);
}

module.exports = { start, answer, finish, ALL_TYPES, SPRINT_SECONDS };
