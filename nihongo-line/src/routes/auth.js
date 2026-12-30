const express = require('express');
const { rateLimit } = require('express-rate-limit');
const users = require('../services/users');
const { signInSession } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');

const router = express.Router();
const limit = (max, minutes) => rateLimit({
  windowMs: minutes * 60 * 1000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (req, res, next) => next(new HttpError(429, '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.')),
});

const form = (view, title) => (req, res) => {
  if (req.user && !req.user.is_guest) return res.redirect('/home');
  return res.render(view, { title, error: null, values: {} });
};
const submit = (view, title, action) => async (req, res) => {
  try {
    await signInSession(req, await action(req));
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    const { loginId = '', nickname = '' } = req.body;
    return res.status(err.status).render(view, { title, error: err.message, values: { loginId, nickname } });
  }
  return res.redirect('/home');
};

router.post('/guest', limit(20, 60), async (req, res) => {
  if (req.user) return res.redirect('/home');
  await signInSession(req, await users.createGuest(req.body.start));
  return res.redirect('/plan'); // 먼저 목표 날짜부터 정한다
});
router.get('/login', form('pages/login', '로그인'));
router.post('/login', limit(20, 15), submit('pages/login', '로그인', (req) => users.logIn(req.body.loginId, req.body.password)));
router.get('/signup', form('pages/signup', '회원가입'));
router.post('/signup', limit(20, 60), submit('pages/signup', '회원가입', (req) => users.signUp(req.body, req.user)));
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('nihongo.sid');
    return res.redirect('/');
  });
});

module.exports = router;
