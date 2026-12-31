/* 학습 데이터를 DB에 넣는다. item_key로 덮어쓰므로 사용자의 학습 기록은 유지된다. */
const { pool, withTransaction } = require('../src/config/db');
const { loadCore, loadPersonal, RENAMED } = require('../src/services/content');

const CHUNK = 1000; // 한 번에 넣는 줄 수. 만 줄을 한꺼번에 보내면 작은 서버에서 거절될 수 있다

async function saveItems(conn, items, deck) {
  if (!items.length) return;
  for (let at = 0; at < items.length; at += CHUNK) {
    await conn.query(
      `INSERT INTO items (item_key, type, deck, day, level, sort, front, reading, meaning, detail) VALUES ?
       ON DUPLICATE KEY UPDATE day = VALUES(day), level = VALUES(level), sort = VALUES(sort), front = VALUES(front),
         reading = VALUES(reading), meaning = VALUES(meaning), detail = VALUES(detail)`,
      [items.slice(at, at + CHUNK).map((i) => [i.key, i.type, i.deck, i.day, i.level, i.sort, i.front, i.reading, i.meaning, JSON.stringify(i.detail)])],
    );
  }
  // 파일에서 사라진 항목은 DB에서도 지운다
  await conn.query('DELETE FROM items WHERE deck = ? AND item_key NOT IN (?)', [deck, items.map((i) => i.key)]);
}

async function seedCore() {
  const { stations, items, dialogues } = loadCore();
  await withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO stations (day, name, reading, romaji, theme, grade) VALUES ?
       ON DUPLICATE KEY UPDATE name = VALUES(name), reading = VALUES(reading), romaji = VALUES(romaji), theme = VALUES(theme), grade = VALUES(grade)`,
      [stations.map((s) => [s.day, s.name, s.reading, s.romaji, s.theme, s.grade])],
    );
    for (const [from, to] of Object.entries(RENAMED)) {
      await conn.query('UPDATE IGNORE items SET item_key = ? WHERE item_key = ?', [to, from]);
      await conn.query('UPDATE notes SET item_key = ? WHERE item_key = ?', [to, from]);
    }
    await saveItems(conn, items, 'core');
    await conn.query(
      `INSERT INTO dialogues (slug, day, title, place, intro, turns) VALUES ?
       ON DUPLICATE KEY UPDATE day = VALUES(day), title = VALUES(title), place = VALUES(place), intro = VALUES(intro), turns = VALUES(turns)`,
      [dialogues.map((d) => [d.slug, d.day, d.title, d.place, d.intro, JSON.stringify(d.turns)])],
    );
  });
  console.log(`역 ${stations.length}개, 학습 항목 ${items.length}개, 회화 ${dialogues.length}편을 넣었습니다.`);
}

async function seedPersonal() {
  const items = loadPersonal();
  if (!items.length) {
    console.log('data/personal에 JSON 파일이 없습니다. 바꾼 것이 없습니다.');
    return;
  }
  await withTransaction((conn) => saveItems(conn, items, 'personal'));
  console.log(`개인 자료 ${items.length}개를 이 컴퓨터의 DB에 넣었습니다.`);
}

if (require.main === module) {
  (process.argv.includes('--personal') ? seedPersonal() : seedCore())
    .then(() => pool.end())
    .catch((err) => { console.error('데이터 넣기 실패:', err.message); process.exit(1); });
}

module.exports = { seedCore, seedPersonal };
