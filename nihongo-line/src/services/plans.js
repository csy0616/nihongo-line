/* 맞춤 커리큘럼: 코스와 목표 날짜를 정하면 오늘 할 만큼을 계산한다. */
const { pool } = require('../config/db');
const lessons = require('./lessons');
const stages = require('./stages');
const dojo = require('./dojo');
const { TOPICS, PHRASES, packLevels } = require('./courses');
const { LEVELS, GRADE_TO, levelName, levelOfGrade } = require('../shared/levels');
const { koreaDate, addDays } = require('./progress');
const { HttpError } = require('../middleware/errors');

const TOPIC_MINUTES = 15;
const PACK_MINUTES = 10;
const PHRASE_MINUTES = 8;
const STAGE_MINUTES = 3;
const HEAVY_MINUTES = 90; // 하루에 이보다 많으면 날짜를 늦추라고 권한다
const EASY_MINUTES = 40;
const MAX_DAYS = 1095;

const COURSES = {
  all: { name: '종합 코스', intro: '문자, 단어, 문법, 한자를 섞어 골고루', icon: 'high-speed-train', grades: true },
  base: { name: '기초 코스', intro: '문자와 기초 단어, 문장부터', icon: 'seedling', grades: false },
  kanji: { name: '한자 코스', intro: '열 자씩 한 단, 훈음부터 문장까지 스파르타로', icon: 'writing-hand', grades: true },
  grammar: { name: '문법 코스', intro: '헷갈리는 문법만 과별로 정리', icon: 'puzzle-piece', grades: true },
  word: { name: '단어 코스', intro: '주제별 단어부터 급수별 묶음까지', icon: 'books', grades: true },
  game: { name: '게임 코스', intro: '세계를 돌며 한 판씩 깨기', icon: 'video-game', grades: true },
};

/** 목표로 고를 수 있는 한자 범위. N5부터 N1까지에 하나씩 짝지었다. */
const GOALS = LEVELS.map((level) => ({ level, name: levelName(level), grade: GRADE_TO[level] }));
/** 예전에 학년으로 정한 목표도 가장 가까운 급수로 올려 쓴다. */
const goalOf = (grade) => GRADE_TO[levelOfGrade(grade)];
const DEFAULT_GRADE = GRADE_TO[1];

const topicStep = (t) => ({
  key: `0:topic:${t.slug}`, kind: 'topic', level: t.level, title: `문법 ${t.no}과 ${t.title}`, sub: t.intro, icon: t.icon, href: `/grammar/${t.slug}`, minutes: TOPIC_MINUTES,
});
const phraseStep = (g) => ({
  key: `0:phrase:${g.slug}`, kind: 'phrase', level: 4, title: `현지인 표현 ${g.title}`, sub: g.intro, icon: g.icon, href: `/talk/phrases/${g.slug}`, minutes: PHRASE_MINUTES,
});
const packSteps = async () => (await packLevels()).flatMap(({ level, name, packs }) => Array.from({ length: packs }, (_, i) => ({
  key: `0:pack:${level}-${i + 1}`, kind: 'pack', level, title: `${name} 단어 ${i + 1}묶음`, sub: '새 단어 20개', icon: 'books', href: `/words/${level}-${i + 1}`, minutes: PACK_MINUTES,
})));
/** 생활 단어(0)는 N3까지 마친 다음에 배운다. */
const within = (level, goal) => (level || 3) >= goal;

/** 문법, 단어 묶음, 표현을 끼워 넣을 역의 범위. 처음에는 글자를 배우느라 바쁘므로 5번 역부터 넣는다. */
const SPREAD = { 5: [5, 14], 4: [15, 30], 3: [31, 80], 2: [81, 175], 1: [176, 269] };
/** 역마다 무엇을 끼워 넣을지 정한다. 종류마다 범위 안에 고르게 흩는다. */
function spread(groups) {
  const at = new Map();
  for (const steps of groups) {
    for (const level of LEVELS) {
      const list = steps.filter((s) => (s.level || 3) === level);
      const [from, to] = SPREAD[level];
      list.forEach((s, i) => {
        const day = from + Math.floor((i * (to - from + 1)) / list.length);
        at.set(day, [...(at.get(day) || []), s]);
      });
    }
  }
  return at;
}

/** 코스에 들어 있는 모든 걸음을 배우는 순서대로 늘어놓는다. */
async function stepsOf(user, course, gradeTo) {
  const goal = levelOfGrade(gradeTo);
  if (course === 'game') {
    return stages.WORLDS.filter((w) => within(w.level ?? 5, goal)).flatMap((w) => Array.from({ length: stages.STAGES }, (_, i) => ({
      key: `${w.slug}:${i + 1}`, kind: 'stage', title: `${w.name} ${i + 1}판`, sub: stages.GAMES[stages.gameOf(w, i + 1)].label,
      icon: w.icon, href: `/games/stage/${w.slug}/${i + 1}`, minutes: STAGE_MINUTES,
    })));
  }
  if (course === 'kanji') return dojo.planSteps().filter((s) => within(s.level, goal));
  const inGoal = (list) => list.filter((s) => within(s.level, goal));
  const topics = inGoal(TOPICS.map(topicStep));
  const packs = ['all', 'word'].includes(course) ? inGoal(await packSteps()) : [];
  const wanted = { all: ['kana', 'word', 'kanji', 'sentence'], base: ['kana', 'word', 'sentence'], kanji: ['kanji'], grammar: ['sentence'], word: ['word'] }[course];
  const extra = course === 'all' ? spread([topics, packs, inGoal(PHRASES.map(phraseStep))]) : new Map();
  const steps = course === 'grammar' ? [...topics] : [];
  for (const s of await lessons.network()) {
    for (const name of s.segments) {
      if (!wanted.includes(name)) continue;
      if (name === 'kanji' && s.grade > gradeTo) continue;
      if (name === 'kana' && lessons.knowsKana(user, s.day)) continue;
      steps.push({
        key: `${s.day}:${name}`, kind: name, title: `${s.day}번 역 ${lessons.SEGMENTS[name].label}`, sub: s.theme, station: s.name,
        icon: { kana: 'pencil', word: 'speech-balloon', kanji: 'writing-hand', sentence: 'open-book' }[name],
        href: `/learn/${s.day}/${name}`, minutes: lessons.SEGMENTS[name].minutes,
      });
    }
    steps.push(...(extra.get(s.day) || []));
  }
  return course === 'word' ? [...steps, ...packs] : steps;
}

async function withProgress(user, course, gradeTo) {
  const [steps, clears, stars] = await Promise.all([
    stepsOf(user, course, gradeTo), lessons.clearsOf(user.id), course === 'game' ? stages.starsOf(user.id) : null]);
  return steps.map((s) => {
    const at = course === 'game' ? stars.get(s.key)?.firstAt : clears.get(s.key);
    return { ...s, clearedAt: at || null };
  });
}

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/**
 * 오늘 몫을 정한다. 밀리면 남은 날에 고르게 다시 나누므로 따로 고칠 필요가 없다.
 * @returns {{ goal: number, doneToday: number, daysLeft: number, left: number, minutes: number, heavy: boolean, suggested: string }}
 */
function pace(steps, targetDate, today = koreaDate()) {
  const left = steps.filter((s) => !s.clearedAt);
  const doneToday = steps.filter((s) => s.clearedAt && koreaDate(s.clearedAt) === today).length;
  const daysLeft = Math.max(1, daysBetween(today, targetDate) + 1);
  const goal = Math.ceil((left.length + doneToday) / daysLeft);
  const total = left.reduce((sum, s) => sum + s.minutes, 0);
  const minutes = Math.ceil(total / daysLeft);
  return {
    goal, doneToday, daysLeft, left: left.length, minutes, heavy: minutes > HEAVY_MINUTES, late: targetDate < today && left.length > 0,
    suggested: addDays(today, Math.max(1, Math.ceil(total / EASY_MINUTES)) - 1),
  };
}

async function find(userId) {
  const [[row]] = await pool.query('SELECT course, grade_to, start_date, target_date, tasks_per_day FROM plans WHERE user_id = ?', [userId]);
  return row || null;
}

/** 첫 화면에 필요한 모든 것 */
async function dashboard(user) {
  const plan = await find(user.id);
  const course = plan?.course || 'all';
  const steps = await withProgress(user, course, plan ? goalOf(plan.grade_to) : DEFAULT_GRADE);
  const next = steps.filter((s) => !s.clearedAt);
  const p = plan && pace(steps, plan.target_date);
  // 사용자가 고른 개수가 있으면 그대로, 없으면 목표에 맞춘 자동 값(최대 4개)
  const count = plan?.tasks_per_day || (p ? Math.max(1, Math.min(p.goal - p.doneToday, 4)) : 3);
  return {
    plan, course: { key: course, ...COURSES[course] }, pace: p, total: steps.length, done: steps.length - next.length,
    percent: Math.floor(((steps.length - next.length) / steps.length) * 100), tasks: next.slice(0, count), next: next[0] || null, goalName: COURSES[course].grades ? levelName(plan ? levelOfGrade(plan.grade_to) : 1) : '',
  };
}

/** 계획을 짜는 화면에서 날짜를 바꿀 때마다 바로 계산해 보여 주기 위한 자료 */
async function options(user) {
  const out = {};
  for (const [key, c] of Object.entries(COURSES)) {
    out[key] = {};
    for (const grade of c.grades ? GOALS.map((g) => g.grade) : [DEFAULT_GRADE]) {
      const left = (await withProgress(user, key, grade)).filter((s) => !s.clearedAt);
      out[key][grade] = { left: left.length, minutes: left.reduce((sum, s) => sum + s.minutes, 0) };
    }
  }
  return out;
}

/** 메인에 보여 줄 걸음 수. 빈 값이나 auto면 자동(null), 아니면 1~8 */
const TASK_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8];
function tasksOf(value) {
  if (value === undefined || value === null || value === '' || value === 'auto') return null;
  const n = Number(value);
  if (!TASK_CHOICES.includes(n)) throw new HttpError(400, '하루에 보여 줄 걸음 수를 다시 골라 주세요.');
  return n;
}

async function save(user, { course, gradeTo, targetDate, tasksPerDay }) {
  const grade = Number(gradeTo) || DEFAULT_GRADE;
  const today = koreaDate();
  if (!Object.hasOwn(COURSES, String(course))) throw new HttpError(400, '코스를 골라 주세요.');
  if (!GOALS.some((g) => g.grade === grade)) throw new HttpError(400, '목표 급수를 다시 골라 주세요.');
  const date = String(targetDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || addDays(date, 0) !== date) throw new HttpError(400, '목표 날짜를 입력해 주세요.');
  if (date < today) throw new HttpError(400, '목표 날짜는 오늘이나 그 뒤로 정해 주세요.');
  if (daysBetween(today, date) > MAX_DAYS) throw new HttpError(400, '목표 날짜는 3년 안으로 정해 주세요.');
  const tasks = tasksOf(tasksPerDay);
  await pool.query(
    `INSERT INTO plans (user_id, course, grade_to, start_date, target_date, tasks_per_day) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE start_date = IF(course = VALUES(course), start_date, VALUES(start_date)),
       course = VALUES(course), grade_to = VALUES(grade_to), target_date = VALUES(target_date), tasks_per_day = VALUES(tasks_per_day)`,
    [user.id, course, COURSES[course].grades ? grade : DEFAULT_GRADE, today, date, tasks]);
}

module.exports = { COURSES, GOALS, DEFAULT_GRADE, goalOf, HEAVY_MINUTES, EASY_MINUTES, stepsOf, withProgress, pace, find, dashboard, options, save };
