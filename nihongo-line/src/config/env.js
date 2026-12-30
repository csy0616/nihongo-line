require('dotenv').config({ quiet: true });

// MySQL 8의 기본 인증은 서버 공개키를 받아 와야 한다.
// 같은 컴퓨터 안의 연결일 때만 허용하고, 다른 서버의 DB라면 TLS로 접속한다.
const dbHost = process.env.DB_HOST || 'localhost';
const isLocalDb = ['localhost', '127.0.0.1', '::1'].includes(dbHost);

const env = {
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || undefined, // 서버에서는 127.0.0.1로 두어 Nginx를 거쳐서만 들어오게 한다
  isProduction: process.env.NODE_ENV === 'production',
  sessionSecret: process.env.SESSION_SECRET || '',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  db: {
    host: dbHost,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'nihongo_line',
    ...(isLocalDb ? { allowPublicKeyRetrieval: true } : { ssl: { rejectUnauthorized: true } }),
  },
};

if (!env.sessionSecret || (env.isProduction && env.sessionSecret === 'change-me')) {
  throw new Error('.env의 SESSION_SECRET을 설정하세요. .env.example을 참고하세요.');
}

module.exports = env;
