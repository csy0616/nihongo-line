/* 앱을 켜기 전에 DB가 준비됐는지 확인하고, 안 됐으면 무엇을 해야 하는지 알려 준다. */
const env = require('./env');

const { user, database, host, port } = env.db;
const SETUP = 'npm run db:setup 을 먼저 실행하세요. 학습 기록은 그대로 남습니다.';

/** DB 오류를 고치는 방법으로 바꾼다. 아는 오류가 아니면 null */
function explain(err) {
  const code = err.code || err.errors?.[0]?.code; // localhost는 주소가 둘이라 오류가 묶여 올 때가 있다
  switch (code) {
    case 'ER_ACCESS_DENIED_ERROR':
    case 'ER_DBACCESS_DENIED_ERROR':
    case 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR':
      return `MySQL이 '${user}' 계정의 접속을 거절했어요.\n.env의 DB_USER, DB_PASSWORD, DB_NAME이 MySQL에 만든 계정과 같은지 확인하세요. 비밀번호에 #이 있으면 DB_PASSWORD="비밀번호"처럼 따옴표로 감싸야 합니다. 계정 만드는 법은 README의 "실행 방법" 1번에 있습니다.`;
    case 'ER_BAD_DB_ERROR':
      return `MySQL에 '${database}' 데이터베이스가 없어요.\nREADME의 "실행 방법" 1번대로 만든 뒤 ${SETUP}`;
    case 'ECONNREFUSED': case 'ENOTFOUND': case 'ETIMEDOUT': case 'EHOSTUNREACH':
      return `MySQL(${host}:${port})에 연결할 수 없어요.\nMySQL이 켜져 있는지, .env의 DB_HOST와 DB_PORT가 맞는지 확인하세요.`;
    case 'ER_NO_SUCH_TABLE':
    case 'ER_BAD_FIELD_ERROR':
      return `DB의 표가 없거나 예전 버전이에요.\n${SETUP}`;
    default:
      return null;
  }
}

/** 접속, 가장 나중에 더한 표와 칸, 학습 자료를 차례로 확인한다. 문제가 있으면 오류를 던진다. */
async function checkDb(pool) {
  await pool.query('SELECT session_id FROM sessions LIMIT 0');
  await pool.query('SELECT note_key FROM notes LIMIT 0');
  await pool.query('SELECT tasks_per_day FROM plans LIMIT 0');
  await pool.query('SELECT slug, marks, sung FROM my_songs LIMIT 0');
  const [items] = await pool.query("SELECT id FROM items WHERE deck = 'core' LIMIT 1");
  if (!items.length) throw new Error(`학습 자료가 아직 없어요.\n${SETUP}`);
}

module.exports = { checkDb, explain };
