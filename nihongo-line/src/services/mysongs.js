/* 내 노래: 유튜브 주소와 가사를 넣으면 배울 한자, 단어, 문형을 찾아 준다. 가사는 넣은 사람만 볼 수 있다. */
const { pool, withTransaction } = require('../config/db');
const { recordStudy } = require('./progress');
const lyrics = require('./lyrics');
const { HttpError } = require('../middleware/errors');

const MAX = { title: 80, artist: 80, lyrics: 5000, songs: 100 };
const SING_XP = 20;
const idOf = (id) => (Number.isSafeInteger(Number(id)) ? Number(id) : 0);
/** 브라우저는 줄바꿈을 두 글자로 보낸다. 한 글자로 바꿔야 입력 칸의 글자 수와 맞는다. */
const tidy = (text) => String(text || '').replace(/\r\n?/g, '\n').trim();
/** 가사에서 문형을 찾는 규칙. 왼쪽은 문형 이름이다. */
const PATTERNS = [
  ['〜たいです', /[いきしちにびみりえけせてねべめれ]た(い|く|かった)/], ['〜ように / 〜ような', /(の|る|た|い)よう(に|な)/],
  ['〜ように(목적) / 〜ないように', /ないように/], ['〜なければなりません', /な(ければ|きゃ|くちゃ)/], ['〜てしまう', /[てで]しま|ちゃ[うっい]|じゃ[うっい]/],
  ['〜ています', /[てで](い[るたなま]|る|た(?![いくか]))/], ['〜てくれる', /[てで]くれ/], ['〜てもらう', /[てで]もら/], ['동사 て형 + ください', /[てで]ください/],
  ['〜たら', /[ただ]ら(?!し)/], ['〜なら', /なら(?![なん])/], ['〜ば', /[えけせてねべめれげ]ば/], ['〜だけ', /だけ/], ['〜しか 〜ない', /しか[^し]{0,12}な/],
  ['〜から(이유)', /[いただるう]から/], ['〜のに', /のに/], ['〜けど / 〜が(역접)', /けど|けれど/], ['〜ながら', /ながら/], ['〜さえ', /さえ/], ['〜ほど', /ほど/],
  ['〜みたいです', /みたい/], ['〜かもしれません', /かも(?!め)/], ['〜でしょう', /でしょう|だろう/], ['〜ていく / 〜てくる', /[てで](い[くけこ]|ゆ[くけ]|く[るれ](?!た)|きた)/],
  ['〜なくなる', /なくな[っるり]/], ['〜気がする', /気がし|気がする/], ['〜んです', /[るたいな]ん(だ|です)/], ['〜(よ)うと思います', /(?!向こう)[一-龯][おこそとのもろごぼ]う|(いこう|[一-龯えけせてねべめれげぎじみしちにびりき]よう(?![になでだ]))/],
  ['가능형', /(られ|[えけせてねべめれげ])ない/], ['〜ても', /[てで]も/],
];

function videoIdOf(url) {
  const text = String(url || '').trim();
  if (!text) return '';
  let u;
  try { u = new URL(text); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1] : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** 저장한 노래 한 곡과 가사 분석 */
async function open(row) {
  const found = await lyrics.analyze(row.lyrics, PATTERNS);
  // 가사를 고치면 박자도 다시 맞춘다. fixed는 사람이 맞춘 줄이고, 나머지는 어림한 시각이다
  const saved = Array.isArray(row.marks) ? { at: row.marks, fixed: null } : row.marks;
  const timed = found.lines.length && found.lines.every((l) => l.time !== undefined) ? found.lines.map((l) => l.time) : null;
  const same = saved?.at?.length === found.lines.length;
  return { ...row, ...found, marks: same ? saved.at : timed, fixed: same ? saved.fixed : null, items: found.grammar };
}

async function add(user, { title, artist, url, lyrics }) {
  const t = String(title || '').trim();
  const a = String(artist || '').trim();
  const text = tidy(lyrics);
  const video = videoIdOf(url);
  if (!t || t.length > MAX.title) throw new HttpError(400, '노래 제목을 80자 안으로 적어 주세요.');
  if (a.length > MAX.artist) throw new HttpError(400, '가수 이름을 80자 안으로 적어 주세요.');
  if (video === null) throw new HttpError(400, '유튜브 영상 주소를 확인해 주세요. 예: https://youtu.be/영상번호');
  if (text.length > MAX.lyrics) throw new HttpError(400, '가사는 5,000자까지 넣을 수 있어요.');
  if (!video && !text) throw new HttpError(400, '유튜브 주소나 가사 중 하나는 넣어 주세요.');
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM my_songs WHERE user_id = ?', [user.id]);
  if (n >= MAX.songs) throw new HttpError(409, '노래는 100곡까지 넣을 수 있어요. 안 듣는 노래를 지워 주세요.');
  const [r] = await pool.query('INSERT INTO my_songs (user_id, title, artist, video_id, lyrics, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [user.id, t, a, video, text, new Date()]);
  // 아이폰판은 지운 노래의 번호를 다시 쓴다. 지운 노래의 진도가 새 노래에 붙지 않게 비운다
  await pool.query('DELETE FROM segment_clears WHERE user_id = ? AND day = 0 AND (segment = ? OR segment LIKE ? OR segment LIKE ?)',
    [user.id, `mysong:${r.insertId}`, `mysong:${r.insertId}:%`, `learn:mysong:${r.insertId}:%`]);
  return r.insertId;
}
async function list(userId) {
  return (await pool.query('SELECT id, title, artist, video_id, slug, sung FROM my_songs WHERE user_id = ? ORDER BY id DESC', [userId]))[0];
}
async function find(userId, id) {
  const [[row]] = await pool.query('SELECT * FROM my_songs WHERE id = ? AND user_id = ?', [idOf(id), userId]);
  if (!row) throw new HttpError(404, '없는 노래예요.');
  return open(row);
}
/** 앱에 있는 노래에 내가 넣은 가사. 없으면 null */
async function forSong(userId, slug) {
  const [[row]] = await pool.query('SELECT * FROM my_songs WHERE user_id = ? AND slug = ?', [userId, slug]);
  return row ? open(row) : null;
}
/** 앱에 있는 노래에 가사를 넣거나 고친다. */
async function putLyrics(user, song, text) {
  const value = cleanLyrics(text);
  await pool.query(
    `INSERT INTO my_songs (user_id, title, artist, video_id, slug, lyrics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE marks = IF(REPLACE(lyrics, '\r', '') = VALUES(lyrics), marks, NULL), lyrics = VALUES(lyrics)`,
    [user.id, song.title, song.artist, song.video || '', song.slug, value, new Date()]);
}
async function editLyrics(user, id, text) {
  const value = cleanLyrics(text);
  // 예전에는 줄바꿈을 두 글자로 저장했다. 그 차이만 있으면 맞춘 박자를 지우지 않는다
  await pool.query("UPDATE my_songs SET marks = IF(REPLACE(lyrics, '\r', '') = ?, marks, NULL), lyrics = ? WHERE id = ? AND user_id = ?", [value, value, idOf(id), user.id]);
}
function cleanLyrics(text) {
  const value = tidy(text);
  if (!value) throw new HttpError(400, '가사를 붙여 넣어 주세요.');
  if (value.length > MAX.lyrics) throw new HttpError(400, '가사는 5,000자까지 넣을 수 있어요.');
  if (!/[ぁ-んァ-ヶ一-龯]/.test(value)) throw new HttpError(400, '일본어 가사가 보이지 않아요. 원래 일본어 가사를 넣어 주세요.');
  return value;
}

/** 따라 부르기 기록: 줄마다의 박자(초)와 마친 단계 */
async function saveSinging(user, id, { marks, sung, fixed }) {
  const okMarks = marks === undefined || marks === null || (Array.isArray(marks) && marks.length <= 300 && marks.every((n) => Number.isFinite(n) && n >= 0 && n < 7200));
  const okSung = sung === undefined || [1, 2, 3].includes(sung);
  const okFixed = fixed === undefined || (Array.isArray(marks) && Array.isArray(fixed) && fixed.length <= marks.length && fixed.every((n) => Number.isInteger(n) && n >= 0 && n < marks.length));
  if (!okFixed || !okMarks || !okSung || (marks === undefined && sung === undefined)) throw new HttpError(400, '저장할 수 없는 기록이에요.');
  return withTransaction(async (conn) => {
    const [[row]] = await conn.query('SELECT id, sung FROM my_songs WHERE id = ? AND user_id = ? FOR UPDATE', [idOf(id), user.id]);
    if (!row) throw new HttpError(404, '없는 노래예요.');
    if (marks !== undefined) await conn.query('UPDATE my_songs SET marks = ? WHERE id = ?', [marks && JSON.stringify(fixed ? { at: marks, fixed } : marks), row.id]);
    // 같은 단계를 다시 불러도 경험치는 한 번만 준다
    const fresh = sung > row.sung;
    if (fresh) {
      await conn.query('UPDATE my_songs SET sung = ? WHERE id = ?', [sung, row.id]);
      await recordStudy(conn, user.id, { xp: SING_XP });
    }
    return { sung: Math.max(row.sung, sung || 0), xp: fresh ? SING_XP : 0 };
  });
}
const remove = (userId, id) => pool.query('DELETE FROM my_songs WHERE id = ? AND user_id = ?', [idOf(id), userId]);

module.exports = { PATTERNS, videoIdOf, forSong, putLyrics, editLyrics, saveSinging, add, list, find, remove };
