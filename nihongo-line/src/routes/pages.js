const express = require('express');
const { requireUser } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const lessons = require('../services/lessons');
const plans = require('../services/plans');
const courses = require('../services/courses');
const mysongs = require('../services/mysongs');
const songflow = require('../services/songflow');
const games = require('../services/games');
const stages = require('../services/stages');
const writing = require('../services/writing');
const answers = require('../services/answers');
const dojo = require('../services/dojo');
const notes = require('../services/notes');
const jlpt = require('../services/jlpt');
const study = require('../services/study');
const easy = require('../services/easy');
const wordbook = require('../services/wordbook');
const stats = require('../services/stats');
const progress = require('../services/progress');
const users = require('../services/users');
const itemsRepo = require('../repositories/items');
const conjugator = require('../shared/conjugate');
const { diff } = require('../shared/paint');
const { koreaDate, addDays } = require('../shared/dates');
const { LEVELS, levelName, gradeName } = require('../shared/levels');

const router = express.Router();
const LIBRARY = ['kana', 'kanji', 'word', 'grammar', 'usage', 'proverb', 'phrase'];
const MODES = ['review', 'weak', 'practice', 'sprint', 'build', 'test', 'lesson', 'set', 'exam'];
const wholeNumber = (v, fallback = null) => (/^\d{1,4}$/.test(String(v ?? '')) ? Number(v) : fallback);

router.get('/', (req, res) => {
  if (req.user) return res.redirect('/home');
  return res.render('pages/landing', { title: '게임처럼 타는 일본어 노선' });
});

router.use(requireUser);

/** 카드로 배우는 화면. 한자와 문형은 서버에서 그린 카드를, 나머지는 자료만 넘긴다. */
async function learnPage(res, { title, line, items, back, quiz, key }) {
  const chars = items.filter((i) => ['kana', 'kanji'].includes(i.type)).map((i) => i.front).join('');
  const starred = await itemsRepo.starredIds(res.locals.me.id, items.map((i) => i.id).filter(Boolean));
  const cards = items.map((i) => ({ ...i, starred: starred.has(i.id) })).map(({ words, box, wrongs, tokens, orders, ...i }) => {
    if (i.type === 'word') return { ...i, extra: study.word(i.front, i.reading) };
    if (i.type === 'phrase') return { ...i, sound: study.soundOf(i.detail.label), full: study.soundOf(i.detail.full) };
    if (i.type === 'proverb') return { ...i, sound: study.soundOf(i.front) };
    return i;
  });
  const drawn = items.map((i) => (i.type === 'kanji' ? { kanji: study.kanji(i) } : ['grammar', 'usage'].includes(i.type) ? { pattern: study.pattern(i) } : null));
  res.render('pages/learn', { title, line, cards, drawn, strokes: chars ? writing.strokesOf(chars) : {}, back, quiz, key });
}

/* 노선도와 계획 */
router.get('/home', async (req, res) => {
  const [trip, board, due, today] = await Promise.all([
    lessons.journey(req.user), plans.dashboard(req.user), stats.dueCount(req.user.id), stats.todayLog(req.user.id)]);
  res.render('pages/home', { title: '노선도', trip, board, due, today, regions: lessons.REGIONS });
});

router.get('/plan', async (req, res) => {
  const today = koreaDate();
  const plan = await plans.find(req.user.id);
  res.render('pages/plan', {
    title: '목표 정하기', plan, courses: plans.COURSES, goals: plans.GOALS, gradeTo: plan ? plans.goalOf(plan.grade_to) : plans.DEFAULT_GRADE, today, preset: [30, 60, 100, 180, 365].map((n) => ({ n, date: addDays(today, n - 1) })),
    data: { options: await plans.options(req.user), today, heavy: plans.HEAVY_MINUTES, easy: plans.EASY_MINUTES }, error: null,
  });
});
router.post('/plan', async (req, res) => {
  await users.setKanaLevel(req.user.id, req.body.start);
  await plans.save(req.user, req.body);
  res.redirect('/home');
});

router.get('/stamps', async (req, res) => {
  res.render('pages/stamps', { title: '스탬프북', trip: await lessons.journey(req.user), regions: lessons.REGIONS });
});

router.get('/day/:day', async (req, res) => {
  const day = wholeNumber(req.params.day);
  if (!(await lessons.isDay(day))) throw new HttpError(404, '없는 역이에요.');
  const trip = await lessons.journey(req.user);
  const station = trip.days[day - 1];
  const items = {};
  for (const s of station.segments) items[s.name] = await lessons.segmentItems(day, s.name);
  res.render('pages/day', {
    title: `${station.theme} 역`, station, items, prev: trip.days[day - 2], next: trip.days[day], region: lessons.REGIONS[station.grade - 1], canWrite: writing.canWrite,
  });
});

router.get('/learn/:day/:segment', async (req, res) => {
  const day = wholeNumber(req.params.day);
  const { segment } = req.params;
  if (!(await lessons.isDay(day)) || !Object.hasOwn(lessons.SEGMENTS, segment)) throw new HttpError(404, '없는 구간이에요.');
  const items = await lessons.segmentItems(day, segment);
  if (!items.length) throw new HttpError(404, '이 역에는 없는 구간이에요.');
  await learnPage(res, {
    title: `${lessons.SEGMENTS[segment].label} 배우기`, line: lessons.SEGMENTS[segment].line, items, back: `/day/${day}`, quiz: `/quiz?mode=lesson&day=${day}&segment=${segment}`, key: `${day}:learn:${segment}` });
});

router.get('/quiz', async (req, res) => {
  const { mode = 'review', day, segment, types, deck, source, level } = req.query;
  if (!MODES.includes(mode)) throw new HttpError(404, '없는 퀴즈예요.');
  const set = String(source || '');
  const [kind, name] = set.split(':');
  const back = mode === 'lesson' && wholeNumber(day) ? `/day/${wholeNumber(day)}` : mode === 'practice' ? '/library/kana' : mode === 'review' ? '/home'
    : { topic: `/grammar/${encodeURIComponent(name)}`, conj: '/conjugate', song: `/songs/${encodeURIComponent(name)}`, mysong: `/songs/mine/${encodeURIComponent(name)}`, book: '/wordbook', dojo: `/kanji/step/${wholeNumber(name) || 1}`, path: `/kanji/step/${wholeNumber(name) || 1}`, drill: /^\d/.test(name) ? `/kanji/step/${wholeNumber(name) || 1}` : /^h\d/.test(name) ? `/kanji/hot?level=${name[1]}` : '/kanji', hot: `/kanji/hot?level=${wholeNumber(String(name)[1]) || 5}`, notes: '/notes', spartan: '/kanji', kun: '/kanji', on: '/kanji', reading: '/kanji', char: `/kanji/${encodeURIComponent(name)}`, easy: '/grammar/easy', pack: `/words?level=${encodeURIComponent([...String(name)][0])}`, phrase: `/talk/phrases/${encodeURIComponent(name)}`, jlpt: `/jlpt?level=${wholeNumber(name) || 5}` }[['set', 'exam'].includes(mode) ? kind : ''] || '/games';
  const [, no, n] = (mode === 'set' && /^path:(\d{1,3}):(\d)$/.exec(set)) || [];
  const [, hotLevel, hotSet] = (mode === 'set' && /^hot:n([1-5]):(\d{1,2})$/.exec(set)) || [];
  const cards = no ? await dojo.lessonCards(Number(no), Number(n)) : hotLevel ? await dojo.hotCards(Number(hotLevel), Number(hotSet)) : [];
  res.render('pages/quiz', {
    title: '퀴즈', back, cards,
    options: { mode, day: wholeNumber(day), segment: segment || null, types: types ? String(types).split(',') : null, deck: deck || 'core', source: set, back, level: wholeNumber(level), strokes: writing.strokesOf(cards.map((c) => c.char).join('')) },
  });
});

/* JLPT 준비 */
router.get('/jlpt', async (req, res) => {
  res.render('pages/jlpt', { title: 'JLPT 준비', jlpt: await jlpt.page(req.user, req.query.level) });
});

/* 한자 도장 */
router.get('/kanji', async (req, res) => {
  res.render('pages/dojo', { title: '한자 도장', dojo: await dojo.overview(req.user, wholeNumber(req.query.level)), DRILLS: dojo.DRILLS });
});
/** 급수마다 시험에 잘 나오는 한자 */
router.get('/kanji/hot', async (req, res) => {
  res.render('pages/hot', { title: '시험에 잘 나오는 한자', hot: await dojo.hotPage(req.user, wholeNumber(req.query.level)), DRILLS: dojo.DRILLS });
});
router.get('/kanji/step/:no', async (req, res) => {
  res.render('pages/step', { title: '한자 도장', step: await dojo.stepPage(req.user, wholeNumber(req.params.no)), DRILLS: dojo.DRILLS });
});
/** 이 단에서 지금 할 것으로 바로 간다. */
router.get('/kanji/step/:no/go', async (req, res) => {
  const no = wholeNumber(req.params.no);
  const step = await dojo.stepPage(req.user, no);
  res.redirect(step.go ? step.go.href : `/kanji/step/${no}`);
});
router.get('/kanji/step/:no/:kind', async (req, res) => {
  const no = wholeNumber(req.params.no);
  const { kind } = req.params;
  const back = `/kanji/step/${no}`;
  const key = `0:learn:dojo:${no}:${kind}`;
  if (kind === 'chars') {
    const step = await dojo.stepPage(req.user, no);
    await learnPage(res, { title: `${step.name} 한자`, line: 'kanji', items: step.kanji, back, quiz: `/quiz?mode=set&source=dojo:${no}:meaning`, key });
    return;
  }
  if (kind === 'sentence') {
    await learnPage(res, { title: '문장 속 한자', line: 'kanji', items: dojo.stepSentences(no), back, quiz: `/quiz?mode=set&source=dojo:${no}:sentence`, key });
    return;
  }
  await learnPage(res, { title: `${kind === 'kun' ? '훈독' : '음독'} 단어`, line: 'word', items: dojo.stepWords(no, kind), back, quiz: `/quiz?mode=set&source=dojo:${no}:${kind}`, key });
});
router.get('/kanji/:char', async (req, res) => {
  const kanji = await dojo.charPage(req.user, [...String(req.params.char)][0]);
  res.render('pages/kanji', { title: `${kanji.front} ${kanji.meaning}`, kanji, canWrite: writing.canWrite });
});

/* 급수별 단어 묶음 */
router.get('/words', async (req, res) => {
  const [levels, clears] = await Promise.all([courses.packLevels(), lessons.clearsOf(req.user.id)]);
  const done = (level) => [...clears.keys()].filter((k) => k.startsWith(`0:pack:${level}-`)).length;
  const wanted = wholeNumber(req.query.level);
  const current = levels.find((l) => l.level === wanted) || levels.find((l) => done(l.level) < l.packs) || levels[0];
  const words = await courses.packWords(current.level);
  res.render('pages/words', {
    title: '급수별 단어', levels: levels.map((l) => ({ ...l, done: done(l.level) })).sort((a, b) => b.level - a.level), current,
    packs: Array.from({ length: current.packs }, (_, i) => ({ no: i + 1, slug: `${current.level}-${i + 1}`, words: words.filter((w) => w.detail.pack === i + 1), cleared: clears.has(`0:pack:${current.level}-${i + 1}`), learned: clears.has(`0:learn:pack:${current.level}-${i + 1}`) })),
  });
});
router.get('/words/:pack', async (req, res) => {
  const pack = await courses.pack(req.params.pack);
  await learnPage(res, { title: pack.title, line: 'word', items: pack.items, key: `0:learn:pack:${pack.slug}`, back: `/words?level=${pack.level}`, quiz: `/quiz?mode=set&source=pack:${pack.slug}` });
});

/* 문법 */
router.get('/grammar', async (req, res) => {
  const [clears, patterns] = await Promise.all([lessons.clearsOf(req.user.id), itemsRepo.sameType(['grammar', 'usage'])]);
  const starred = new Set(patterns.filter((p) => p.detail.star).map((p) => p.front));
  res.render('pages/grammar', {
    title: '문법 코스', topics: courses.TOPICS.map((t) => ({ ...t, cleared: clears.has(`0:topic:${t.slug}`), stars: t.fronts.filter((x) => starred.has(x)).length })) });
});
/** 긍정, 부정, 과거, 과거부정을 색으로 나눠 보는 쉬운 문법 */
router.get('/grammar/easy', (req, res) => res.render('pages/easy', { title: '한눈에 보는 문법', ...easy, topicOfFront: courses.topicOfFront }));
/** 중요한 문형만 급수별로 모아 보는 표 */
router.get('/grammar/important', async (req, res) => {
  const items = (await itemsRepo.sameType(['grammar', 'usage'])).filter((i) => i.detail.star);
  res.render('pages/important', { study: study.pattern, title: '꼭 알아야 할 문법', groups: LEVELS.map((level) => ({ level, items: items.filter((i) => i.level === level) })), topicOfFront: courses.topicOfFront });
});
router.get('/grammar/:slug', async (req, res) => {
  const [topic, clears] = await Promise.all([courses.topic(req.params.slug), lessons.clearsOf(req.user.id)]);
  res.render('pages/topic', { diff, title: `${topic.no}과 ${topic.title}`, topic, patterns: topic.items.map(study.pattern), learned: clears.has(`0:learn:topic:${topic.slug}`), forms: conjugator.FORMS });
});
router.get('/grammar/:slug/learn', async (req, res) => {
  const topic = await courses.topic(req.params.slug);
  await learnPage(res, { title: `${topic.title} 배우기`, line: 'grammar', items: topic.items, back: `/grammar/${topic.slug}`, quiz: `/quiz?mode=set&source=topic:${topic.slug}`, key: `0:learn:topic:${topic.slug}` });
});
router.get('/conjugate', async (req, res) => {
  const words = (await itemsRepo.sameType(['word']))
    .filter((w) => courses.canDrill(w) && conjugator.groupOf({ front: w.front, reading: w.reading, pos: w.detail.pos }))
    .map((w) => {
      const word = { front: w.front, reading: w.reading, pos: w.detail.pos };
      const group = conjugator.groupOf(word);
      return {
        front: conjugator.ruby(w.front, w.reading), said: study.soundOf(conjugator.ruby(w.front, w.reading)), meaning: w.meaning, group: conjugator.GROUP_NAME[group], kind: typeof group === 'string' ? 'adj' : 'verb',
        forms: Object.keys(conjugator.FORMS).filter((f) => conjugator.canUse(word, f)).map((f) => {
          const made = conjugator.conjugate(word, f);
          const base = conjugator.ruby(w.front, w.reading);
          return { f, text: study.bent(base, made.text, f), said: study.soundOf(made.text), why: study.talk(conjugator.why(word, f), { [made.plain]: [made.text, study.soundOf(made.text)] }) };
        }),
      };
    });
  res.render('pages/conjugate', { title: '활용 연습실', words, forms: Object.fromEntries(Object.entries(conjugator.FORMS).map(([k, f]) => [k, { ...f, name: study.talk(f.label) }])) });
});

/* 노래 */
async function songsPage(req, res, { error = null, values = {} } = {}) {
  const [mine, clears] = await Promise.all([mysongs.list(req.user.id), lessons.clearsOf(req.user.id)]);
  const mark = (s) => ({ ...s, cleared: clears.has(`0:song:${s.slug}`), sung: mine.find((m) => m.slug === s.slug)?.sung ?? null });
  res.render('pages/songs', {
    title: '노래로 외우기', artists: courses.songsByArtist().map((g) => ({ ...g, songs: g.songs.map(mark) })), mine: mine.filter((m) => !m.slug), error, values });
}
router.get('/songs', (req, res) => songsPage(req, res));
router.post('/songs', async (req, res) => {
  try {
    res.redirect(`/songs/mine/${await mysongs.add(req.user, req.body)}`);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    res.status(err.status);
    await songsPage(req, res, { error: err.message, values: req.body });
  }
});

async function songView(user, song) {
  const flow = await songflow.open(user, song.slug ? `song:${song.slug}` : `mysong:${song.id}`);
  return { flow, steps: songflow.stepsOf(flow, await lessons.clearsOf(user.id)) };
}
/** 노래의 단어, 한자, 문법을 몇 개씩 카드로 배운다. */
async function songLearn(req, res, ref) {
  const step = await songflow.step(req.user, ref, req.params.part, wholeNumber(req.params.no));
  await learnPage(res, { title: `${step.flow.title} ${step.name}`, line: step.part, items: songflow.cards(step), back: step.flow.href, quiz: `/quiz?mode=set&source=${step.source}`, key: `0:learn:${step.source}` });
}
/** 노래 화면. text는 사용자가 넣은 가사의 분석이고, 아직 없으면 null이다. */
const showSong = async (res, song, text, extra = {}) => res.render('pages/song', {
  title: song.title, song, text, ...await songView(res.locals.me, song), topicOfFront: courses.topicOfFront, error: null, draft: null, ...extra });
const ownSong = (text) => ({ ...text, slug: null, video: text.video_id, intro: '', tip: '', points: [], mine: true });
router.get('/songs/mine/:id', async (req, res) => {
  const text = await mysongs.find(req.user.id, req.params.id);
  if (text.slug) return res.redirect(`/songs/${text.slug}`);
  return showSong(res, ownSong(text), text);
});
router.get('/songs/mine/:id/sing', async (req, res) => {
  const text = await mysongs.find(req.user.id, req.params.id);
  if (!text.lines.length) throw new HttpError(404, '따라 부르려면 가사를 먼저 넣어 주세요.');
  res.render('pages/sing', {
    title: `${text.title} 따라 부르기`, back: text.slug ? `/songs/${text.slug}` : `/songs/mine/${text.id}`,
    data: { id: text.id, title: text.title, video: text.video_id, marks: text.marks, fixed: text.fixed, sung: text.sung, lines: text.lines.map((l) => ({ jp: l.jp, ko: l.ko, gap: l.gap, chunks: l.chunks.map((c) => ({ text: c.mark ?? c.text, plain: c.mark ?? c.plain, sound: c.sound || '', tone: c.tone || '' })) })) },
  });
});
// 가사 오류 화면의 주소. 다른 화면에 갔다 뒤로 오거나 주소를 다시 열면 노래 화면을 보여 준다
router.get('/songs/mine/:id/lyrics', (req, res) => res.redirect(`/songs/mine/${Number(req.params.id) || 0}#lyrics`));
router.get('/songs/:slug/lyrics', (req, res) => res.redirect(`/songs/${encodeURIComponent(req.params.slug)}#lyrics`));
router.post('/songs/mine/:id/lyrics', async (req, res) => {
  try {
    await mysongs.editLyrics(req.user, req.params.id, req.body.lyrics);
    res.redirect(`/songs/mine/${Number(req.params.id) || 0}#lyrics`);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    const text = await mysongs.find(req.user.id, req.params.id);
    res.status(err.status);
    await showSong(res, ownSong(text), text, { error: err.message, draft: String(req.body.lyrics || '') }); // 적은 가사를 잃지 않게 다시 보여 준다
  }
});
router.post('/songs/mine/:id/delete', async (req, res) => {
  await mysongs.remove(req.user.id, req.params.id);
  res.redirect('/songs');
});
router.get('/songs/mine/:id/learn/:part/:no', (req, res) => songLearn(req, res, `mysong:${wholeNumber(req.params.id) || 0}`));
router.get('/songs/:slug/learn/:part/:no', (req, res) => songLearn(req, res, `song:${req.params.slug}`));
router.get('/songs/:slug', async (req, res) => {
  const [song, text] = await Promise.all([courses.song(req.params.slug), mysongs.forSong(req.user.id, req.params.slug)]);
  await showSong(res, song, text);
});
router.post('/songs/:slug/lyrics', async (req, res) => {
  const song = await courses.song(req.params.slug);
  try {
    await mysongs.putLyrics(req.user, song, req.body.lyrics);
    res.redirect(`/songs/${song.slug}#lyrics`);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    res.status(err.status);
    await showSong(res, song, await mysongs.forSong(req.user.id, song.slug), { error: err.message, draft: req.body.lyrics });
  }
});

/* 한자와 가나 쓰기 */
router.get('/write', async (req, res) => {
  const tab = ['hiragana', 'katakana', ...lessons.REGIONS.map((r) => String(r.grade))].includes(req.query.tab) ? req.query.tab : '1';
  const isKana = Number.isNaN(Number(tab));
  const all = (await itemsRepo.sameType([isKana ? 'kana' : 'kanji']))
    .filter((i) => i.deck === 'core' && writing.canWrite(i) && (isKana ? i.detail.script === tab : i.detail.grade === Number(tab)))
    .sort((a, b) => a.day - b.day || a.id - b.id);
  res.render('pages/write', { title: '한자 쓰기', tab, isKana, units: [...Map.groupBy(all, (i) => i.day)], written: await writing.written(req.user.id) });
});
router.get('/write/day/:day', async (req, res) => {
  const day = wholeNumber(req.params.day);
  const type = req.query.type === 'kana' ? 'kana' : 'kanji';
  if (!(await lessons.isDay(day))) throw new HttpError(404, '없는 역이에요.');
  const sheet = await writing.sheet(await lessons.segmentItems(day, type));
  res.render('pages/trace', { title: '획순 따라 쓰기', sheet, back: `/write?tab=${type === 'kana' ? (day < 7 ? 'hiragana' : 'katakana') : (await lessons.network())[day - 1].grade}` });
});
router.get('/write/char/:char', async (req, res) => {
  const items = await itemsRepo.byFronts(['kanji', 'kana'], [String(req.params.char).slice(0, 2)]);
  res.render('pages/trace', { title: '획순 따라 쓰기', sheet: await writing.sheet(items), back: '/write' });
});
router.get('/chant/:day', async (req, res) => {
  const day = wholeNumber(req.params.day);
  const items = (await lessons.isDay(day)) ? await lessons.segmentItems(day, 'kanji') : [];
  if (!items.length) throw new HttpError(404, '이 역에는 한자가 없어요.');
  const stations = await lessons.network();
  res.render('pages/chant', { title: '리듬 암기', day, next: stations[day]?.segments.includes('kanji') ? day + 1 : null, items });
});

/* 단어장 */
router.get('/wordbook', async (req, res) => {
  const pick = (value, map, fallback) => (Object.hasOwn(map, String(value)) ? String(value) : fallback);
  const type = pick(req.query.type, wordbook.TYPES, 'word');
  const set = pick(req.query.set, wordbook.SETS, 'all');
  const group = /^(star|(day|level|grade)-\d{1,3})$/.test(req.query.group) ? req.query.group : '';
  const page = Math.max(1, wholeNumber(req.query.page, 1));
  const [book, stations] = await Promise.all([wordbook.list(req.user, { type, set, group, page }), lessons.network()]);
  res.render('pages/wordbook', {
    title: '단어장', type, set, group, page, book, TYPES: wordbook.TYPES, SETS: wordbook.SETS,
    groups: {
      word: [...[...LEVELS, 0].map((l) => [`level-${l}`, `${levelName(l)} 단어`]), ...stations.filter((s) => s.segments.includes('word')).map((s) => [`day-${s.day}`, `${s.day}번 역 ${s.theme}`])],
      kanji: [...LEVELS.map((l) => [`level-${l}`, `${levelName(l)} 한자`]), ...lessons.REGIONS.map((r) => [`grade-${r.grade}`, gradeName(r.grade)])],
      grammar: [['star', '중요한 문형만'], ...LEVELS.map((l) => [`level-${l}`, `${levelName(l)} 문형`])],
    }[type] || [],
  });
});

/* 복습 노트 */
router.get('/notes', async (req, res) => res.render('pages/notes', { title: '복습 노트', data: await notes.page(req.user) }));

/* 게임 */
router.get('/games', async (req, res) => {
  const [worlds, best] = await Promise.all([stages.worlds(req.user.id), games.bestScores(req.user.id)]);
  res.render('pages/games', { title: '게임', worlds, best, GAMES: stages.GAMES, DECKS: stages.DECKS, deck: String(req.query.deck || 'hiragana') });
});
router.get('/games/stage/:world/:n', async (req, res) => {
  const data = await stages.stage(req.user, req.params.world, wholeNumber(req.params.n));
  const more = data.n < stages.STAGES ? `/games/stage/${data.world.slug}/${data.n + 1}` : null;
  res.render('pages/play', {
    title: `${data.world.name} ${data.n}판`, name: stages.GAMES[data.game].label,
    data: { game: data.game, cards: data.cards, boss: data.boss, stage: { world: data.world.slug, n: data.n }, next: more, best: 0 },
  });
});
router.get('/games/shiritori', async (req, res) => {
  const best = await games.bestScores(req.user.id);
  res.render('pages/shiritori', { title: '끝말잇기', data: { words: await games.shiritoriWords(), best: best.shiritori || 0 } });
});
router.get('/games/play/:game', async (req, res) => {
  const { game } = req.params;
  if (!Object.hasOwn(stages.GAMES, game)) throw new HttpError(404, '없는 게임이에요.');
  const wanted = String(req.query.deck || 'hiragana').slice(0, 40);
  const found = stages.deckOf(wanted, game);
  const deck = found ? wanted : 'hiragana';
  const best = await games.bestScores(req.user.id);
  const count = { match: 6, memory: 6, boss: 12 }[game] || 40;
  res.render('pages/play', {
    title: found ? `${found.name} ${stages.GAMES[game].label}` : stages.GAMES[game].label, name: stages.GAMES[game].label, back: found?.back,
    data: { game, cards: await stages.freePlay(req.user, deck, count), boss: 'ogre', stage: null, next: null, back: found?.back || '/games', best: best[game] || 0 },
  });
});

/* 회화 */
router.get('/talk', async (req, res) => {
  const [list, clears] = await Promise.all([games.dialogues(req.user.id), lessons.clearsOf(req.user.id)]);
  res.render('pages/talk', { title: '회화', list, answering: await answers.overview(req.user.id), phrases: courses.PHRASES.map((g) => ({ ...g, cleared: clears.has(`0:phrase:${g.slug}`) })) });
});
router.get('/talk/phrases/:slug', async (req, res) => {
  const [group, clears] = await Promise.all([courses.phrases(req.params.slug), lessons.clearsOf(req.user.id)]);
  res.render('pages/phrases', { title: group.title, group, learned: clears.has(`0:learn:phrase:${group.slug}`) });
});
router.get('/talk/phrases/:slug/learn', async (req, res) => {
  const group = await courses.phrases(req.params.slug);
  await learnPage(res, { title: `${group.title} 배우기`, line: 'talk', items: group.items, back: `/talk/phrases/${group.slug}`, quiz: `/quiz?mode=set&source=phrase:${group.slug}`, key: `0:learn:phrase:${group.slug}` });
});
/* 대답 연습 */
router.get('/talk/answer', async (req, res) => res.render('pages/answers', { title: '대답 연습', board: await answers.overview(req.user.id) }));
router.get('/talk/answer/:group', async (req, res) => {
  const round = await answers.round(req.user.id, req.params.group);
  res.render('pages/answer', { title: round.title, data: round });
});
router.get('/talk/:slug', async (req, res) => {
  const dialogue = await games.dialogue(req.params.slug);
  res.render('pages/dialogue', { title: dialogue.title, dialogue });
});

/* 도감과 기록 */
router.get('/library', (req, res) => res.redirect('/library/kana'));
router.get('/library/:type', async (req, res) => {
  const { type } = req.params;
  if (!LIBRARY.includes(type)) throw new HttpError(404, '없는 도감이에요.');
  const q = String(req.query.q || '').trim().slice(0, 30);
  const personal = await itemsRepo.personalCounts();
  const deck = req.query.deck === 'personal' && personal[type] ? 'personal' : 'core';
  // 단어, 한자, 문법은 수가 많아서 찾을 때가 아니면 급수 하나씩 보여 준다
  const byLevel = ['word', 'kanji', 'grammar'].includes(type) && deck === 'core' && !q;
  const level = byLevel ? Math.min(5, Math.max(type === 'word' ? 0 : 1, wholeNumber(req.query.level, 5))) : null;
  const items = await itemsRepo.library({ userId: req.user.id, type, deck, q, level });
  res.render('pages/library', { title: '도감', type, deck, q, level, items, personal, canWrite: writing.canWrite });
});

router.get('/stats', async (req, res) => {
  res.render('pages/stats', { title: '내 기록', data: await stats.overview(req.user.id) });
});
router.get('/rank', async (req, res) => {
  res.render('pages/rank', { title: '이번 주 순위', rows: await progress.weeklyRanking() });
});

module.exports = router;
