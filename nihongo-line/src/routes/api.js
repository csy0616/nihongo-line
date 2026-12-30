const express = require('express');
const { HttpError } = require('../middleware/errors');
const lessons = require('../services/lessons');
const quiz = require('../services/quiz');
const games = require('../services/games');
const stages = require('../services/stages');
const writing = require('../services/writing');
const answers = require('../services/answers');
const mysongs = require('../services/mysongs');
const wordbook = require('../services/wordbook');

const notes = require('../services/notes');

const { LEVELS } = require('../shared/levels');

const router = express.Router();
router.use((req, res, next) => (req.user ? next() : next(new HttpError(401, '접속이 끊겼어요. 처음 화면에서 다시 들어와 주세요.'))));

const body = (req) => req.body || {};

router.post('/learned', async (req, res) => res.status(201).json(await lessons.markLearned(req.user, body(req).key)));

router.post('/quiz', async (req, res) => {
  const { mode, day, segment, types, deck, source, tts, level } = body(req);
  const picked = Array.isArray(types) ? types.filter((t) => quiz.ALL_TYPES.includes(t)) : [];
  res.status(201).json(await quiz.start(req.user, {
    mode, day, segment, types: picked.length ? picked : quiz.ALL_TYPES,
    source: typeof source === 'string' ? source.slice(0, 40) : '',
    deck: deck === 'personal' ? 'personal' : 'core', tts: tts === true, level: LEVELS.includes(level) ? level : null,
  }));
});
router.post('/quiz/:id/answers', async (req, res) => {
  const { index, answer } = body(req);
  if (!Number.isInteger(index)) throw new HttpError(400, '없는 문제예요.');
  res.json(await quiz.answer(req.user, req.params.id, index, answer));
});
router.post('/quiz/:id/finish', async (req, res) => res.json(await quiz.finish(req.user, req.params.id)));

router.post('/games/shiritori', async (req, res) => res.status(201).json(await games.finishShiritori(req.user, body(req).score)));
router.post('/games', async (req, res) => res.status(201).json(await stages.finish(req.user, body(req))));
router.post('/answers', async (req, res) => res.status(201).json(await answers.save(req.user, body(req))));
router.post('/talk/:slug/records', async (req, res) => res.status(201).json(await games.finishDialogue(req.user, req.params.slug, body(req).score)));

router.post('/songs/:id/singing', async (req, res) => res.json(await mysongs.saveSinging(req.user, req.params.id, body(req))));

router.get('/strokes', (req, res) => {
  res.set('Cache-Control', 'private, max-age=86400').json(writing.strokesOf(String(req.query.chars || '').slice(0, 60)));
});
router.post('/writings', async (req, res) => res.status(201).json(await writing.record(req.user, body(req))));

router.post('/wordbook/check', async (req, res) => res.json(await wordbook.check(req.user, body(req).itemId, body(req).choice)));
router.post('/wordbook/star', async (req, res) => res.json(await wordbook.star(req.user, body(req).itemId, body(req).on)));

router.post('/notes', async (req, res) => res.json(await notes.mark(req.user, body(req).quizId, body(req).index, body(req).on)));
router.post('/notes/:id', async (req, res) => res.json(await notes.edit(req.user, req.params.id, body(req))));

module.exports = router;
