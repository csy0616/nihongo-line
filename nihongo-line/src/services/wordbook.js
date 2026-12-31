/* 단어장: 가리고 외우고, 그 자리에서 바로 맞혀 본다. */
const { pool, withTransaction } = require('../config/db');
const itemsRepo = require('../repositories/items');
const { recordStudy } = require('./progress');
const { saveReview } = require('./reviews');
const { shuffle, overlaps } = require('./questions');
const { HttpError } = require('../middleware/errors');

const PAGE = 40;
const CHECK_XP = 2;
const TYPES = { word: '단어', kanji: '한자', grammar: '문법', phrase: '표현' };
const SETS = { all: '전체', star: '별표', wrong: '틀린 것', today: '오늘 배운 것', new: '아직 안 본 것' };

/** 범위 이름을 조건으로 바꾼다. 'day-3'은 3번 역, 'level-2'는 N2, 'grade-7'은 한자 7단계, 'star'는 중요한 문형 */
function rangeOf(group) {
  if (group === 'star') return { star: true };
  const [, kind, n] = /^(day|level|grade)-(\d{1,3})$/.exec(group) || [];
  return kind ? { [kind]: Number(n) } : {};
}

/** 뜻이 겹치지 않는 다른 항목의 뜻을 두 개 고른다. 전체를 다 견주지 않고 찾는 대로 멈춘다. */
function otherMeanings(item, peers) {
  const out = new Set();
  for (let i = 0; i < 60 && out.size < 2; i += 1) {
    const p = peers[Math.floor(Math.random() * peers.length)];
    if (p.deck === item.deck && p.id !== item.id && !overlaps(p.meaning, item.meaning)) out.add(p.meaning);
  }
  return [...out];
}

async function list(user, { type, set, group, page }) {
  const { items, total } = await itemsRepo.wordbook({ userId: user.id, type, set, ...rangeOf(group), limit: PAGE, offset: (page - 1) * PAGE });
  const peers = await itemsRepo.sameType([type]);
  return {
    pages: Math.max(1, Math.ceil(total / PAGE)), total,
    items: items.map((item) => ({ ...item, choices: shuffle([item.meaning, ...otherMeanings(item, peers)]) })),
  };
}

/** 단어장에서 바로 맞히기. 복습할 때가 된 것을 맞혔을 때만 경험치를 준다. */
async function check(user, itemId, choice) {
  const [item] = Number.isInteger(itemId) ? await itemsRepo.byIds([itemId]) : [];
  if (!item || typeof choice !== 'string') throw new HttpError(404, '없는 항목이에요.');
  const correct = choice === item.meaning;
  return withTransaction(async (conn) => {
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [user.id]);
    const due = await saveReview(conn, user.id, item.id, correct);
    const xp = correct && due ? CHECK_XP : 0;
    await recordStudy(conn, user.id, { xp, answers: 1, correct: correct ? 1 : 0 });
    return { correct, answer: item.meaning, xp };
  });
}

async function star(user, itemId, on) {
  if (!Number.isInteger(itemId) || typeof on !== 'boolean') throw new HttpError(400, '별표를 바꿀 수 없어요.');
  if (!on) await pool.query('DELETE FROM bookmarks WHERE user_id = ? AND item_id = ?', [user.id, itemId]);
  else {
    if (!(await itemsRepo.byIds([itemId])).length) throw new HttpError(404, '없는 항목이에요.');
    await pool.query('INSERT IGNORE INTO bookmarks (user_id, item_id, created_at) VALUES (?, ?, ?)', [user.id, itemId, new Date()]);
  }
  return { on };
}

module.exports = { TYPES, SETS, list, check, star };
