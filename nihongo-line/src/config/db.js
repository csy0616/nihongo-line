const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: 'Z', // DB에는 항상 UTC로 저장한다
  dateStrings: ['DATE'],
  charset: 'utf8mb4',
});

/** 여러 쿼리를 하나의 트랜잭션으로 묶는다. fn이 실패하면 전부 되돌린다. */
async function once(fn) {
  const conn = await pool.getConnection();
  try {
    // 아직 없는 줄을 잠글 때 서로 기다리다 멈추는 일을 줄인다
    await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {}); // 연결이 끊겼으면 되돌릴 수 없다. 처음 오류를 그대로 알린다
    throw err;
  } finally {
    conn.release();
  }
}
/** 동시에 저장하다 서로 막히면(교착) MySQL이 한쪽을 취소한다. 취소된 쪽은 처음부터 다시 한다. */
async function withTransaction(fn, tries = 5) {
  try {
    return await once(fn);
  } catch (err) {
    if (err.code !== 'ER_LOCK_DEADLOCK' || tries <= 1) throw err;
    return withTransaction(fn, tries - 1);
  }
}

module.exports = { pool, withTransaction };
