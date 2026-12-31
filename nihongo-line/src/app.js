const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const { default: helmet } = require('helmet');
const env = require('./config/env');
const { pool } = require('./config/db');
const Ruby = require('./shared/ruby');
const { furigana } = require('./shared/furigana');
const { LEVELS, levelName, gradeName } = require('./shared/levels');
const facts = require('./services/facts');
const study = require('./services/study');
const { loadUser, csrf } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();
const root = path.join(__dirname, '..');
const DAY = 24 * 60 * 60 * 1000;

app.set('view engine', 'ejs');
app.set('views', path.join(root, 'views'));
app.set('trust proxy', 'loopback'); // 같은 서버의 Nginx만 믿는다
app.locals.version = require('../package.json').version; // 새 버전을 올리면 브라우저가 CSS와 JS를 다시 받는다
app.locals.ruby = Ruby.toHtml;
app.locals.wordRuby = (w) => Ruby.toHtml(furigana(w.front, w.reading)); // 단어 위에 읽기 달기
app.locals.soundOf = study.soundOf; // 한글 발음
app.locals.nameSound = study.nameSound; // 문형 이름의 발음
app.locals.talk = (text) => Ruby.toHtml(study.talk(text)); // 설명 글: 일본어마다 읽기와 한글 발음
app.locals.paint = (text) => Ruby.toHtml(study.paint(text)); // 활용한 곳에 색을 칠한 문장
app.locals.wordText = (w) => furigana(w.front, w.reading);
app.locals.facts = facts;
Object.assign(app.locals, { LEVELS, levelName, gradeName });
/** 화면 스크립트에 넘길 데이터. </script>로 태그를 닫을 수 없게 <를 바꾼다. */
app.locals.json = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'style-src': ["'self'", "'unsafe-inline'"],
      'font-src': ["'self'"],
      'frame-src': ['https://www.youtube-nocookie.com'],
      'upgrade-insecure-requests': env.cookieSecure ? [] : null,
    },
  },
  // 유튜브 플레이어는 어느 사이트에서 틀었는지(출처)를 받아야 재생된다
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  strictTransportSecurity: env.cookieSecure,
}));

const cache = { maxAge: env.isProduction ? '7d' : 0 };
for (const file of ['ruby', 'strokes']) app.use(`/js/${file}.js`, express.static(path.join(__dirname, `shared/${file}.js`), cache));
app.use(express.static(path.join(root, 'public'), cache));
app.use('/vendor/bootstrap', express.static(path.join(root, 'node_modules/bootstrap/dist'), cache));
app.use('/vendor/fonts', express.static(path.join(root, 'node_modules/@fontsource'), cache));

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '60kb' })); // 내 노래의 가사를 담을 만큼
app.use((req, res, next) => { req.body ??= {}; next(); }); // 내용 없이 온 요청
const store = new MySQLStore({ createDatabaseTable: false, expiration: 30 * DAY }, pool);
// 15분마다 지난 세션을 지우는데, 그때 DB가 꺼져 있으면 잡히지 않은 오류로 서버까지 꺼진다. 적어 두고 다음에 다시 지운다
const { clearExpiredSessions } = store;
store.clearExpiredSessions = () => clearExpiredSessions.call(store).catch((err) => console.error('지난 세션을 지우지 못했습니다:', err.code || err.message));
app.use(session({
  name: 'nihongo.sid',
  secret: env.sessionSecret,
  store,
  resave: false,
  rolling: true, // 쓸 때마다 30일을 새로 센다. 손님은 쿠키가 끝나면 기록을 찾을 수 없다
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: env.cookieSecure, maxAge: 30 * DAY },
}));
app.use(loadUser);
app.use(csrf);

app.use(require('./routes/auth'));
app.use('/api', require('./routes/api'));
app.use(require('./routes/pages'));
app.use(notFound);
app.use(errorHandler);

module.exports = { app, store };
