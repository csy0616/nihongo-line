/* 복습 상자를 갱신한다. 퀴즈, 게임, 쓰기, 단어장이 함께 쓴다. */
const { nextReview } = require('./srs');

/** 트랜잭션 안에서 부른다. 복습할 때가 된 항목(또는 처음 만난 항목)이었으면 true */
async function saveReview(conn, userId, itemId, correct, now = new Date()) {
  const [[row]] = await conn.query('SELECT box, due_at FROM reviews WHERE user_id = ? AND item_id = ? FOR UPDATE', [userId, itemId]);
  const next = nextReview(row ? { box: row.box, dueAt: row.due_at } : null, correct, now);
  await conn.query(
    `INSERT INTO reviews (user_id, item_id, box, due_at, correct, wrong, last_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE box = VALUES(box), due_at = VALUES(due_at),
       correct = correct + VALUES(correct), wrong = wrong + VALUES(wrong), last_at = VALUES(last_at)`,
    [userId, itemId, next.box, next.dueAt, correct ? 1 : 0, correct ? 0 : 1, now],
  );
  return !row || row.due_at <= now;
}

module.exports = { saveReview };
