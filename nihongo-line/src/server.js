const env = require('./config/env');
const { app } = require('./app');

app.listen(env.port, env.host, () => {
  console.log(`니혼고선이 출발했습니다: http://localhost:${env.port}`);
});
