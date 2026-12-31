const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');

const KANA_LEVELS = Object.assign(Object.create(null), { first: 0, hiragana: 1, kana: 2 });
const HASH_ROUNDS = 12;
// 없는 아이디로 로그인해도 응답 시간이 같도록 비교에 쓰는 해시
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', HASH_ROUNDS);

async function find(id) {
  const [[user]] = await pool.query(
    'SELECT id, login_id, nickname, is_guest, kana_level, xp, streak, best_streak, last_study_date FROM users WHERE id = ?', [id]);
  return user || null;
}

async function createGuest(startKey) {
  const [r] = await pool.query('INSERT INTO users (nickname, is_guest, kana_level) VALUES (?, TRUE, ?)',
    [`손님 ${1000 + Math.floor(Math.random() * 9000)}`, KANA_LEVELS[startKey] ?? 0]);
  return r.insertId;
}

function validate({ loginId, password, nickname }) {
  if (!/^[a-zA-Z0-9_]{4,20}$/.test(loginId || '')) return '아이디는 영문, 숫자, 밑줄로 4~20자를 입력하세요.';
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) return '비밀번호는 8자 이상, 72바이트 이하로 입력하세요.';
  if (!nickname || nickname.length > 12) return '닉네임은 1~12자로 입력하세요.';
  return null;
}

/** 새로 가입한다. 손님으로 공부하던 중이면 그 기록을 그대로 이어받는다. */
async function signUp({ loginId, password, nickname, start }, guest) {
  const name = String(nickname || '').trim();
  const problem = validate({ loginId, password, nickname: name });
  if (problem) throw new HttpError(400, problem);
  const hash = await bcrypt.hash(password, HASH_ROUNDS);
  try {
    if (guest?.is_guest) {
      await pool.query('UPDATE users SET login_id = ?, password_hash = ?, nickname = ?, is_guest = FALSE WHERE id = ? AND is_guest = TRUE',
        [loginId, hash, name, guest.id]);
      return guest.id;
    }
    const [r] = await pool.query('INSERT INTO users (login_id, password_hash, nickname, kana_level) VALUES (?, ?, ?, ?)',
      [loginId, hash, name, KANA_LEVELS[start] ?? 0]);
    return r.insertId;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, '이미 쓰고 있는 아이디예요. 다른 아이디를 입력하세요.');
    throw err;
  }
}

async function logIn(loginId, password) {
  const [[user]] = await pool.query('SELECT id, password_hash FROM users WHERE login_id = ?', [String(loginId || '')]);
  const ok = await bcrypt.compare(String(password || ''), user?.password_hash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, '아이디나 비밀번호가 맞지 않아요.');
  return user.id;
}

async function setKanaLevel(userId, key) {
  if (!Object.hasOwn(KANA_LEVELS, String(key))) return;
  await pool.query('UPDATE users SET kana_level = ? WHERE id = ?', [KANA_LEVELS[key], userId]);
}

module.exports = { KANA_LEVELS, setKanaLevel, find, createGuest, signUp, logIn };
