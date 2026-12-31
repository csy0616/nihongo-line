/* 학습 기록을 폰의 IndexedDB에 저장하고 백업 파일로 내보낸다. 어디로도 보내지 않는다. */
const { run, raw } = require('./db');

const APP = 'nihongo-line';
const FORMAT = 1;
/** 저장할 표. 학습 항목은 번호 대신 이름(item_key)으로 적어 앱의 자료가 늘어도 기록이 이어진다. */
const TABLES = {
  users: ['id', 'nickname', 'is_guest', 'kana_level', 'xp', 'streak', 'best_streak', 'last_study_date'],
  plans: ['user_id', 'course', 'grade_to', 'start_date', 'target_date', 'tasks_per_day'],
  reviews: ['user_id', 'item_id', 'box', 'due_at', 'correct', 'wrong', 'last_at'],
  bookmarks: ['user_id', 'item_id', 'created_at'],
  writings: ['user_id', 'item_id', 'times', 'best_misses', 'last_date'],
  segment_clears: ['user_id', 'day', 'segment', 'cleared_at'],
  daily_logs: ['user_id', 'study_date', 'xp', 'answers', 'correct'],
  game_records: ['id', 'user_id', 'game', 'score', 'created_at'],
  my_songs: ['id', 'user_id', 'title', 'artist', 'video_id', 'slug', 'lyrics', 'marks', 'sung', 'created_at'],
  notes: ['id', 'user_id', 'note_key', 'item_key', 'question', 'picked', 'unsure', 'wrong', 'streak', 'memo', 'updated_at'],
  quiz_sessions: ['id', 'user_id', 'mode', 'day', 'segment', 'questions', 'results', 'total', 'correct', 'created_at', 'finished_at'],
};

const LATER = ['notes']; // 나중에 더한 표. 그 전에 만든 백업에는 없다

let idb;
const done = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
async function connect() {
  const req = indexedDB.open(APP, 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('data'); req.result.createObjectStore('tokens'); };
  idb = await done(req);
  // 아이폰이 앱을 오래 재우면 연결이 끊긴다. 다음에 쓸 때 다시 연다
  idb.onclose = () => { idb = null; };
  idb.onversionchange = () => { idb?.close(); idb = null; };
}
async function tx(name, mode, fn) {
  for (let turn = 0; ; turn += 1) {
    try {
      if (!idb) await connect();
      const t = idb.transaction(name, mode);
      const result = fn(t.objectStore(name));
      return await new Promise((ok, no) => { t.oncomplete = () => ok(result?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('저장이 멈췄어요.')); });
    } catch (err) { idb = null; if (turn) throw err; }
  }
}
const get = (key, name = 'data') => tx(name, 'readonly', (s) => s.get(key));
const put = (key, value, name = 'data') => tx(name, 'readwrite', (s) => s.put(value, key));

/** 표 하나를 저장할 모양으로 꺼낸다. */
function dump(table) {
  const cols = TABLES[table];
  if (table === 'quiz_sessions') {
    return rows(`SELECT id, user_id, mode, day, segment, '[]' AS questions, '{}' AS results, total, correct, created_at, finished_at FROM quiz_sessions WHERE mode = 'test' AND finished_at IS NOT NULL`);
  }
  if (!cols.includes('item_id')) return rows(`SELECT ${cols.join(', ')} FROM ${table}`);
  return rows(`SELECT i.item_key AS item, ${cols.filter((c) => c !== 'item_id').map((c) => `t.${c}`).join(', ')} FROM ${table} t JOIN items i ON i.id = t.item_id`);
}
/** 값을 바꾸지 않고 글자 그대로 읽는다. */
function rows(sql) {
  const [r] = raw().exec(sql);
  return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : [];
}
function fill(table, list) {
  const { RENAMED } = require('@app/services/content');
  const cols = TABLES[table]; const db = raw();
  const id = new Map(cols.includes('item_id') ? db.exec('SELECT item_key, id FROM items')[0].values : []);
  const st = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
  let lost = 0;
  for (const row of list) {
    const item = 'item' in row ? id.get(RENAMED[row.item] || row.item) : null;
    if ('item' in row && !item) { lost += 1; continue; }
    st.run(cols.map((c) => (c === 'item_id' ? item : (c === 'item_key' && RENAMED[row[c]]) || (row[c] ?? null))));
  }
  st.free();
  return lost;
}

const dirty = new Set(); let timer = null; let writing = Promise.resolve(); let frozen = false; let failed = () => {};
function touch(table) {
  if (!TABLES[table] || frozen) return;
  dirty.add(table);
  timer ??= setTimeout(flush, 350);
}
function flush() {
  clearTimeout(timer); timer = null;
  if (!dirty.size || frozen) return writing;
  const batch = [...dirty].map((t) => [t, dump(t)]); dirty.clear();
  // 새로 고치거나 닫는 순간에는 끝나기를 기다려 주지 않는다. 바로 적으라고 해야 마지막 기록이 남는다
  writing = writing.then(() => tx('data', 'readwrite', (s) => { for (const [t, v] of batch) s.put(v, `table:${t}`); s.transaction.commit?.(); }))
    .catch((err) => { batch.forEach(([t]) => dirty.add(t)); failed(err); });
  return writing;
}

function addPersonal(list) {
  const { loadPersonal } = require('@app/services/content');
  globalThis.__files.personal = list;
  const db = raw(); db.run("DELETE FROM items WHERE deck = 'personal'");
  const items = loadPersonal();
  const st = db.prepare('INSERT INTO items (item_key, type, deck, day, level, sort, front, reading, meaning, detail) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const i of items) st.run([i.key, i.type, i.deck, i.day, i.level, i.sort, i.front, i.reading, i.meaning, JSON.stringify(i.detail)]);
  st.free();
  return items.length;
}

/** 저장해 둔 기록을 모두 불러온다. */
async function restore() {
  const saved = Object.fromEntries(await Promise.all(Object.keys(TABLES).map(async (t) => [t, await get(`table:${t}`)])));
  const personal = await get('personal');
  raw().run('BEGIN');
  try { if (personal?.length) addPersonal(personal); } catch (err) { globalThis.__files.personal = []; console.error(err); } // 단어 파일이 잘못됐어도 앱은 열린다
  for (const [t, list] of Object.entries(saved)) if (list) fill(t, list);
  raw().run('COMMIT');
}

async function backup() {
  await flush();
  return { app: APP, format: FORMAT, savedAt: new Date().toISOString(), personal: (await get('personal')) || [], tables: Object.fromEntries(Object.keys(TABLES).map((t) => [t, dump(t)])) };
}
/** 백업 파일을 확인하고, 문제가 없으면 지금 기록을 통째로 바꾼다. */
function check(file) {
  if (file?.app !== APP || typeof file.tables !== 'object' || !file.tables) throw new Error('니혼고선 백업 파일이 아니에요.');
  if (file.format > FORMAT) throw new Error('더 새로운 버전에서 만든 백업이에요. 앱을 먼저 새 버전으로 바꿔 주세요.');
  for (const t of LATER) file.tables[t] ??= [];
  for (const [t, cols] of Object.entries(TABLES)) {
    const list = file.tables[t];
    if (!Array.isArray(list)) throw new Error('백업 파일이 망가졌어요. 다른 백업을 골라 주세요.');
    const known = new Set([...cols, 'item']);
    if (list.some((r) => !r || typeof r !== 'object' || Object.entries(r).some(([k, v]) => !known.has(k) || (v !== null && typeof v === 'object')))) throw new Error('백업 파일이 망가졌어요. 다른 백업을 골라 주세요.');
  }
  if (file.tables.users.length !== 1) throw new Error('백업 파일에 기록이 없어요.');
  if (!fits(file)) throw new Error('백업 파일이 망가졌어요. 다른 백업을 골라 주세요.');
  return file;
}
/** 불러올 수 있는지 미리 넣어 보고 되돌린다. 넣지 못할 기록을 저장하면 앱이 다시는 열리지 않는다. */
function fits({ tables }) {
  if (!Number.isInteger(tables.users[0].xp)) return false;
  raw().run('SAVEPOINT trial');
  try {
    for (const t of Object.keys(TABLES)) {
      fill(t, tables[t]);
      for (const c of ['question', 'questions', 'results', 'marks']) if (TABLES[t].includes(c)) for (const r of tables[t]) JSON.parse(r[c] ?? null);
    }
    return true;
  } catch { return false; } finally { raw().run('ROLLBACK TO trial'); raw().run('RELEASE trial'); }
}
async function load(file) {
  check(file);
  await flush(); frozen = true;
  try {
    await tx('data', 'readwrite', (s) => { for (const t of Object.keys(TABLES)) s.put(file.tables[t], `table:${t}`); s.put(Array.isArray(file.personal) ? file.personal : [], 'personal'); });
  } catch (err) { frozen = false; throw err; }
}
async function wipe() {
  await flush(); frozen = true;
  try { await tx('data', 'readwrite', (s) => s.clear()); await tx('tokens', 'readwrite', (s) => s.clear()); } catch (err) { frozen = false; throw err; }
}

module.exports = { get, put, touch, flush, restore, backup, check, load, wipe, addPersonal, freeze: () => { frozen = true; }, onFail: (fn) => { failed = fn; }, run };
