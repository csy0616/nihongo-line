const { pool } = require('../config/db');
const { koreaDate, addDays } = require('./progress');
const { MASTERED_BOX } = require('./srs');

async function dueCount(userId) {
  const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND due_at <= UTC_TIMESTAMP()', [userId]);
  return row.n;
}

async function todayLog(userId) {
  const [[row]] = await pool.query('SELECT xp, answers, correct FROM daily_logs WHERE user_id = ? AND study_date = ?', [userId, koreaDate()]);
  return row || { xp: 0, answers: 0, correct: 0 };
}

async function overview(userId) {
  const today = koreaDate();
  const from = addDays(today, -34);
  const [[logs], [types], [weak], [tests], [upcoming]] = await Promise.all([
    pool.query('SELECT study_date, xp, answers, correct FROM daily_logs WHERE user_id = ? AND study_date >= ?', [userId, from]),
    pool.query(
      `SELECT i.type, COUNT(*) AS total, COUNT(r.item_id) AS seen, COALESCE(SUM(r.box >= ?), 0) AS mastered,
         COALESCE(SUM(r.correct), 0) AS correct, COALESCE(SUM(r.wrong), 0) AS wrong
       FROM items i LEFT JOIN reviews r ON r.item_id = i.id AND r.user_id = ?
       WHERE i.deck = 'core' GROUP BY i.type ORDER BY i.type`, [MASTERED_BOX, userId]),
    pool.query(
      `SELECT i.type, i.front, i.reading, i.meaning, r.correct, r.wrong FROM reviews r JOIN items i ON i.id = r.item_id
       WHERE r.user_id = ? AND r.wrong > 0 AND r.box < ? ORDER BY r.wrong / (r.wrong + r.correct) DESC, r.wrong DESC LIMIT 10`,
      [userId, MASTERED_BOX]),
    pool.query(
      `SELECT correct, total, segment, finished_at FROM quiz_sessions
       WHERE user_id = ? AND mode = 'test' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 8`, [userId]),
    pool.query(
      `SELECT COALESCE(SUM(due_at <= UTC_TIMESTAMP()), 0) AS now_due,
         COALESCE(SUM(due_at > UTC_TIMESTAMP() AND due_at <= UTC_TIMESTAMP() + INTERVAL 1 DAY), 0) AS day_due,
         COALESCE(SUM(due_at > UTC_TIMESTAMP() + INTERVAL 1 DAY AND due_at <= UTC_TIMESTAMP() + INTERVAL 7 DAY), 0) AS week_due
       FROM reviews WHERE user_id = ?`, [userId]),
  ]);
  const byDate = new Map(logs.map((l) => [l.study_date, l]));
  const calendar = Array.from({ length: 35 }, (_, i) => {
    const date = addDays(from, i);
    return { date, ...(byDate.get(date) || { xp: 0, answers: 0, correct: 0 }) };
  });
  const num = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k === 'type' ? v : Number(v)]));
  return { calendar, types: types.map(num), weak, tests: tests.reverse(), upcoming: num(upcoming[0]) };
}

module.exports = { dueCount, todayLog, overview };
