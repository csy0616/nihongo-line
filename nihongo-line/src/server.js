const env = require('./config/env');
const { pool } = require('./config/db');
const { checkDb, explain } = require('./config/check');
const { app } = require('./app');

(async () => {
  if (env.port > 65535) throw new Error('.env의 PORT는 65535보다 클 수 없어요. 3000처럼 적어 주세요.');
  // DB 없이 켜지면 누르는 화면마다 오류가 나므로, 켜기 전에 확인하고 멈춘다
  await checkDb(pool);
  app.listen(env.port, env.host, (err) => {
    if (!err) return console.log(`니혼고선이 출발했습니다: http://localhost:${env.port}`);
    console.error({
      EADDRINUSE: `${env.port}번 포트를 이미 쓰고 있어요. 먼저 켜 둔 앱을 끄거나 .env의 PORT를 바꾸세요.`,
      EACCES: `${env.port}번 포트를 쓸 수 없어요. 윈도우가 따로 잡아 둔 번호일 수 있으니 .env의 PORT를 3100처럼 다른 번호로 바꾸세요.`,
    }[err.code] || err);
    return process.exit(1);
  });
})().catch((err) => {
  console.error(`앱을 켜지 못했어요. ${explain(err) || err.message}`);
  if (err.code) console.error(`(MySQL 오류: ${err.code})`);
  process.exit(1);
});
