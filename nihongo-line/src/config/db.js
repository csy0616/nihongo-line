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
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };
