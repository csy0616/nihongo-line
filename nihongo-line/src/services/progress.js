/* 경험치, 레벨, 연속 학습일 */
const { pool } = require('../config/db');
const { koreaDate, addDays } = require('../shared/dates');

/** n레벨에 도달하려면 50 × n × (n-1) 경험치가 필요하다. */
const xpForLevel = (level) => 50 * level * (level - 1);
function levelOf(xp) {
  const level = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, current: xp - from, needed: to - from, percent: Math.floor(((xp - from) / (to - from)) * 100) };
}

function nextStreak(lastDate, streak, today) {
  if (lastDate === today) return streak;
  return lastDate === addDays(today, -1) ? streak + 1 : 1;
}

/** 화면에 보여 줄 연속 학습일. 어제까지 이어졌으면 아직 끊기지 않은 것이다. */
const visibleStreak = (user, today = koreaDate()) =>
  (user.last_study_date && user.last_study_date >= addDays(today, -1) ? user.streak : 0);

/** 학습 결과를 오늘 기록과 사용자 정보에 더한다. 트랜잭션 안에서 부른다. */
async function recordStudy(conn, userId, { xp = 0, answers = 0, correct = 0 }, now = new Date()) {
  const today = koreaDate(now);
  const [[user]] = await conn.query('SELECT streak, last_study_date FROM users WHERE id = ? FOR UPDATE', [userId]);
  const streak = nextStreak(user.last_study_date, user.streak, today);
  await conn.query(
    'UPDATE users SET xp = xp + ?, streak = ?, best_streak = GREATEST(best_streak, ?), last_study_date = ? WHERE id = ?',
    [xp, streak, streak, today, userId],
  );
  await conn.query(
    `INSERT INTO daily_logs (user_id, study_date, xp, answers, correct) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE xp = xp + VALUES(xp), answers = answers + VALUES(answers), correct = correct + VALUES(correct)`,
    [userId, today, xp, answers, correct],
  );
}

async function weeklyRanking(limit = 20) {
  const today = koreaDate();
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // 월요일 = 0
  const [rows] = await pool.query(
    `SELECT u.id, u.nickname, SUM(d.xp) AS xp FROM daily_logs d JOIN users u ON u.id = d.user_id
     WHERE d.study_date >= ? GROUP BY u.id, u.nickname HAVING xp > 0 ORDER BY xp DESC, u.id LIMIT ?`,
    [addDays(today, -weekday), limit],
  );
  return rows.map((r) => ({ ...r, xp: Number(r.xp) }));
}

module.exports = { koreaDate, addDays, levelOf, xpForLevel, nextStreak, visibleStreak, recordStudy, weeklyRanking };
