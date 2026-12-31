/* 질문에 대답하는 연습. 질문마다 네 단계를 오르내리며, 잊을 때쯤 다시 나온다. */
const { pool, withTransaction } = require('../config/db');
const { loadBlocks } = require('./content');
const { recordStudy } = require('./progress');
const { shuffle } = require('./questions');
const { HttpError } = require('../middleware/errors');

const STAGES = [
  { n: 1, name: '고르기', intro: '자연스러운 대답 고르기' },
  { n: 2, name: '순서 맞추기', intro: '답, 한마디 더, 되묻기 순서로 놓기' },
  { n: 3, name: '보고 말하기', intro: '대답을 보면서 소리 내어 말하기' },
  { n: 4, name: '안 보고 말하기', intro: '뜻만 보고 3초 안에 입 떼기' },
];
const LAST = STAGES.length + 1; // 네 단계를 모두 지나면 5
const DAY = 24 * 60 * 60 * 1000;
const WAIT = { 1: 0, 2: 0, 3: 0, 4: DAY, 5: 4 * DAY }; // 이 단계에 오른 뒤 다시 나오기까지
const ROUND = 6;
const XP = 5;

const part = (raw) => { const at = raw.lastIndexOf('='); return { jp: raw.slice(0, at), ko: raw.slice(at + 1) }; };
/** 한 묶음 안에서 Q가 나올 때마다 새 질문이 시작된다. */
function load() {
  const list = [];
  for (const g of loadBlocks('answers.txt', ([slug, title, intro, icon]) => ({ slug, title, intro, icon, order: [] }))) {
    const { rows, order: _o, ...group } = g;
    const questions = rows.Q.map((row, i) => {
      const [jp, ko, tip] = row.split('|');
      return {
        id: `${group.slug}-${i + 1}`, group: group.slug, jp, ko, tip,
        answers: [rows.A[i], rows.B[i]].map((r) => r.split('|').map(part)),
        wrongs: rows.X.slice(i * 2, i * 2 + 2).map((r) => { const [text, why] = r.split('|'); return { jp: text, why }; }),
      };
    });
    list.push({ ...group, questions });
  }
  return list;
}
const GROUPS = load();
const ALL = GROUPS.flatMap((g) => g.questions);

/** 질문마다 지금 단계와 마지막으로 연습한 때. 가장 최근 기록이 지금 단계다. */
async function state(userId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT g.game, g.score, g.created_at FROM game_records g
     JOIN (SELECT game, MAX(id) AS id FROM game_records WHERE user_id = ? AND game LIKE 'answer:%' GROUP BY game) last ON last.id = g.id`, [userId]);
  return new Map(rows.map((r) => [r.game.slice(7), { stage: r.score, at: r.created_at }]));
}
const isDue = (s, now) => !s || now - s.at >= WAIT[s.stage];

async function overview(userId) {
  const seen = await state(userId);
  const now = new Date();
  return {
    stages: STAGES, total: ALL.length, sure: ALL.filter((q) => seen.get(q.id)?.stage === LAST).length, started: seen.size,
    due: ALL.filter((q) => seen.has(q.id) && isDue(seen.get(q.id), now)).length,
    groups: GROUPS.map((g) => ({ ...g, questions: undefined, count: g.questions.length, sure: g.questions.filter((q) => seen.get(q.id)?.stage === LAST).length })),
  };
}

/** 연습할 질문. 묶음을 고르지 않으면 다시 할 때가 된 것부터, 그다음 새 질문을 낸다. */
async function round(userId, slug) {
  const group = GROUPS.find((g) => g.slug === slug);
  if (!group && slug !== 'today') throw new HttpError(404, '없는 묶음이에요.');
  const seen = await state(userId);
  const now = new Date();
  const list = group ? group.questions : ALL;
  const again = shuffle(list.filter((q) => seen.has(q.id) && isDue(seen.get(q.id), now)));
  const fresh = list.filter((q) => !seen.has(q.id));
  const rest = shuffle(list.filter((q) => seen.has(q.id) && !isDue(seen.get(q.id), now)));
  const picked = (group ? [...again, ...fresh, ...rest] : [...again.slice(0, 4), ...fresh, ...again.slice(4), ...rest]).slice(0, ROUND);
  return { title: group ? group.title : '오늘의 대답 연습', stages: STAGES, questions: picked.map((q) => ({ ...q, stage: Math.min(seen.get(q.id)?.stage || 1, STAGES.length) })) };
}

/** 자신 있게 했으면 한 단계 오르고, 막혔으면 한 단계 내려간다. */
async function save(user, { id, stage, ok }) {
  if (!ALL.some((q) => q.id === id) || !STAGES.some((s) => s.n === stage) || typeof ok !== 'boolean') throw new HttpError(400, '기록할 수 없는 대답이에요.');
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const before = Math.min((await state(user.id, conn)).get(id)?.stage || 1, STAGES.length);
    // 화면이 보낸 단계가 서버의 단계보다 앞서면 믿지 않는다
    const from = Math.min(stage, before);
    const next = ok ? from + 1 : Math.max(1, from - 1);
    const now = new Date();
    await conn.query('INSERT INTO game_records (user_id, game, score, created_at) VALUES (?, ?, ?, ?)', [user.id, `answer:${id}`, next, now]);
    const xp = ok ? XP : 0;
    await recordStudy(conn, user.id, { xp, answers: 1, correct: ok ? 1 : 0 }, now);
    return { stage: next, sure: next === LAST, xp };
  });
}

module.exports = { STAGES, GROUPS, ALL, overview, round, save };
