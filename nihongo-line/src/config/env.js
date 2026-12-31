const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const file = path.join(root, '.env');
function stop(message) {
  console.error(`앱을 켜지 못했어요. ${message}`);
  process.exit(1);
}

if (Object.keys(require('../../package.json').dependencies).some((name) => !fs.existsSync(path.join(root, 'node_modules', name)))) {
  stop('아직 설치하지 않은 패키지가 있어요. nihongo-line 폴더에서 npm install을 먼저 실행해 주세요.');
}
require('dotenv').config({ path: file, quiet: true }); // 다른 폴더에서 켜도 이 앱의 .env를 읽는다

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
  // 윈도우 메모장이 이름 뒤에 .txt를 붙이거나 다른 인코딩으로 저장하면 파일이 있어도 읽지 못한다
  if (!fs.existsSync(file) && fs.existsSync(`${file}.txt`)) stop('설정 파일 이름이 .env.txt로 되어 있어요. 파일 탐색기의 "보기"에서 파일 확장명을 켠 뒤, 끝의 .txt를 지워 .env로 바꿔 주세요.');
  if (fs.existsSync(file) && [0xff, 0xfe].includes(fs.readFileSync(file)[0])) stop('.env 파일이 UTF-16으로 저장되어 있어요. 메모장에서 "다른 이름으로 저장"을 눌러 인코딩을 UTF-8로 바꿔 주세요.');
  stop('.env 파일에 SESSION_SECRET을 적어 주세요.\n.env 파일이 없으면 .env.example을 복사해 만들고, 배포할 때는 change-me를 다른 값으로 바꾸세요.');
}

module.exports = env;
