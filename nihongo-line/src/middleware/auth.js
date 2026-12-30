const crypto = require('crypto');
const users = require('../services/users');
const { levelOf, visibleStreak } = require('../services/progress');
const { HttpError } = require('./errors');

/** 로그인한 사용자를 req.user와 모든 화면(me)에 넣는다. */
async function loadUser(req, res, next) {
  req.user = req.session.userId ? await users.find(req.session.userId) : null;
  res.locals.me = req.user && { ...req.user, level: levelOf(req.user.xp), streakNow: visibleStreak(req.user) };
  res.locals.path = req.path;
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
    throw new HttpError(403, '화면이 오래됐어요. 새로고침한 뒤 다시 시도해 주세요.');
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
