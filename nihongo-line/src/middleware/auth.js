const crypto = require('crypto');
const users = require('../services/users');
const { levelOf, visibleStreak } = require('../services/progress');
const { HttpError } = require('./errors');

/** 로그인한 사용자를 req.user와 모든 화면(me)에 넣는다. */
async function loadUser(req, res, next) {
  req.user = req.session.userId ? await users.find(req.session.userId) : null;
  res.locals.me = req.user && { ...req.user, level: levelOf(req.user.xp), streakNow: visibleStreak(req.user) };
  res.locals.path = req.path;
  // 뒤로 가기로 예전 화면이 나오면 폼의 토큰이 맞지 않아 단추마다 오류가 난다. 늘 새로 받게 한다
  res.set('Cache-Control', 'no-store');
  next();
}

function requireUser(req, res, next) {
  if (req.user) return next();
  return res.redirect('/');
}

/** 다른 사이트가 사용자 몰래 요청을 보내는 것(CSRF)을 막는다. */
function csrf(req, res, next) {
  req.session.csrf ||= crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = Buffer.from(String(req.get('x-csrf-token') || req.body?._csrf || ''));
  const real = Buffer.from(req.session.csrf);
  if (sent.length !== real.length || !crypto.timingSafeEqual(sent, real)) {
    if (!req.headers.cookie) throw new HttpError(403, '브라우저에서 쿠키를 받지 못했어요. 쿠키를 허용했는지 확인하고 처음 화면에서 다시 들어와 주세요.');
    // 폼은 이 안내가 새 화면으로 떠서, 새로고침하면 예전 토큰을 또 보낸다
    throw new HttpError(403, `화면이 오래됐어요. ${req.originalUrl.startsWith('/api/') ? '새로고침한 뒤' : '이전 화면으로 돌아가'} 다시 시도해 주세요.`);
  }
  return next();
}

/** 로그인할 때 세션 번호를 새로 발급해 세션 고정 공격을 막는다. */
const signInSession = (req, userId) => new Promise((resolve, reject) => {
  req.session.regenerate((err) => {
    if (err) return reject(err);
    req.session.userId = userId;
    return req.session.save((e) => (e ? reject(e) : resolve()));
  });
});

module.exports = { loadUser, requireUser, csrf, signInSession };
