/* 원래 앱의 MySQL 자리를 대신한다. 폰 안의 SQLite(sql.js)에 묻고, 결과는 mysql2와 같은 모양으로 돌려준다. */
let db; let changed = () => {};
const JSON_COLS = new Set(['detail', 'turns', 'questions', 'results', 'marks', 'question']);
const isDateCol = (c) => /_at$/.test(c);

const ORDER = "instr('kana,kanji,word,grammar,usage,proverb,phrase', $1type)";
/** MySQL 문장을 SQLite 문장으로 바꾼다. 날짜는 모두 UTC ISO 글자로 저장하므로 글자끼리 비교할 수 있다. */
function translate(sql) {
  return sql
    .replace(/->\s*"(\$[^"]*)"/g, "->>'$1'")
    .replace(/"([^"]*)"/g, "'$1'")
    .replace(/UTC_TIMESTAMP\(\)\s*\+\s*INTERVAL\s+(\d+)\s+DAY/gi, "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+$1 day')")
    .replace(/UTC_TIMESTAMP\(\)/gi, "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
    .replace(/\s+FOR UPDATE/gi, '')
    .replace(/INSERT IGNORE/gi, 'INSERT OR IGNORE')
    .replace(/ON DUPLICATE KEY UPDATE/gi, 'ON CONFLICT DO UPDATE SET')
    .replace(/\bVALUES\((\w+)\)/g, 'excluded.$1')
    .replace(/\bIF\(/g, 'iif(').replace(/\bGREATEST\(/gi, 'max(').replace(/\bLEAST\(/gi, 'min(')
    .replace(/\bRAND\(\)/gi, 'random()').replace(/\bJSON_LENGTH\(/gi, 'json_array_length(')
    .replace(/CONCAT\(([^,()]+),\s*([^()]+)\)/gi, '($1 || $2)')
    .replace(/LIKE \?/gi, "LIKE ? ESCAPE '\\'")
    .replace(/(r\.wrong) \/ /g, '1.0 * $1 / ')
    .replace(/ORDER BY (i\.)?type\b/g, (_, t = '') => `ORDER BY ${ORDER.replace('$1', t)}`);
}
const cache = new Map();
const plain = (v) => (v === undefined || v === null ? null : v instanceof Date ? v.toISOString() : typeof v === 'boolean' ? Number(v) : v);
/** 물음표 하나에 배열이 오면 (?, ?, ?)로 펼친다. */
function bind(sql, params) {
  const out = []; let i = 0;
  const text = sql.replace(/'[^']*'|\?/g, (m) => {
    if (m !== '?') return m;
    const v = params[i]; i += 1;
    if (!Array.isArray(v)) { out.push(plain(v)); return '?'; }
    out.push(...v.map(plain)); return v.length ? v.map(() => '?').join(',') : 'NULL';
  });
  return [text, out];
}
function read(col, v) {
  if (v === null || typeof v !== 'string') return v;
  if (JSON_COLS.has(col)) return JSON.parse(v);
  return isDateCol(col) ? new Date(v) : v;
}
function run(sql, params = []) {
  if (!cache.has(sql)) cache.set(sql, translate(sql));
  const [text, values] = bind(cache.get(sql), params);
  const write = /^\s*(?:INSERT(?: OR \w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+(\w+)/i.exec(text);
  if (write) {
    db.run(text, values);
    const [[id, n]] = db.exec('SELECT last_insert_rowid(), changes()')[0].values;
    changed(write[1]);
    return [{ insertId: id, affectedRows: n }];
  }
  const st = db.prepare(text);
  try {
    st.bind(values); const rows = []; const cols = st.getColumnNames();
    while (st.step()) { const v = st.get(); rows.push(Object.fromEntries(cols.map((c, i) => [c, read(c, v[i])]))); }
    return [rows];
  } finally { st.free(); }
}

const pool = { query: async (sql, params) => run(sql, params) };
let line = Promise.resolve();
/** 묶음 작업은 한 번에 하나씩 한다. 실패하면 전부 되돌린다. */
function withTransaction(fn) {
  const job = line.then(async () => {
    db.run('BEGIN');
    try { const r = await fn(pool); db.run('COMMIT'); return r; } catch (err) { db.run('ROLLBACK'); throw err; }
  });
  line = job.catch(() => {});
  return job;
}
module.exports = { pool, withTransaction, run, open: (d, onChange) => { db = d; changed = onChange; }, raw: () => db };
