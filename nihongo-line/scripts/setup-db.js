/* 표를 만들고 기본 학습 데이터를 넣는다. 여러 번 실행해도 안전하고, 1.x와 2.x의 기록도 이어받는다. */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const mysql = require('mysql2/promise');
const { explain } = require('../src/config/check');

/** 2.x의 표를 3.x 모양으로 바꾼다. 역이 255개를 넘고, 급수와 표현이 생겼다. */
async function upgradeToV3(conn) {
  const [rows] = await conn.query(`SELECT table_name AS t, column_name AS c, data_type AS d, is_nullable AS n
    FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name IN ('stations','items','dialogues','quiz_sessions','segment_clears')`);
  for (const r of rows.filter((x) => x.c === 'day' && x.d === 'tinyint')) {
    await conn.query(`ALTER TABLE ${r.t} MODIFY day SMALLINT UNSIGNED ${r.n === 'YES' ? 'NULL' : 'NOT NULL'}`);
  }
  if (rows.some((r) => r.t === 'items') && !rows.some((r) => r.t === 'items' && r.c === 'level')) {
    await conn.query(`ALTER TABLE items MODIFY type ENUM('kana','kanji','word','grammar','usage','proverb','phrase') NOT NULL,
      ADD COLUMN level TINYINT UNSIGNED NULL COMMENT 'JLPT 급수 어림 (5~1), 0은 생활 단어' AFTER day, ADD KEY idx_items_level (type, level, sort)`);
  }
}

/** 3.0의 내 노래 표에 따라 부르기에 쓰는 칸을 더한다. */
async function upgradeSongs(conn) {
  const [rows] = await conn.query("SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'my_songs'");
  if (!rows.length || rows.some((r) => r.c === 'slug')) return;
  await conn.query(`ALTER TABLE my_songs ADD COLUMN slug VARCHAR(40) NULL COMMENT '앱에 있는 노래에 가사를 넣은 경우 그 노래' AFTER video_id,
    ADD COLUMN marks JSON NULL COMMENT '줄마다 노래가 시작되는 초' AFTER lyrics, ADD COLUMN sung TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '따라 부르기를 마친 단계 (0~3)' AFTER marks,
    ADD UNIQUE KEY uk_songs_slug (user_id, slug)`);
}

/** 1.x에서 만든 표를 2.x 모양으로 바꾼다. 바꿀 것이 없으면 아무 일도 하지 않는다. */
async function upgrade(conn) {
  const [rows] = await conn.query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()');
  const has = (table, column) => rows.some((r) => r.t === table && r.c === column);
  if (has('stations', 'day') && !has('stations', 'grade')) {
    await conn.query('ALTER TABLE stations ADD COLUMN grade TINYINT UNSIGNED NOT NULL DEFAULT 1, MODIFY romaji VARCHAR(40) NOT NULL');
  }
  if (!has('users', 'start_day')) return false;
  await conn.query('ALTER TABLE quiz_sessions MODIFY segment VARCHAR(40) NULL');
  await conn.query('ALTER TABLE segment_clears MODIFY segment VARCHAR(40) NOT NULL');
  if (!has('users', 'kana_level')) await conn.query('ALTER TABLE users ADD COLUMN kana_level TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER is_guest');
  await conn.query('UPDATE users SET kana_level = CASE WHEN start_day >= 11 THEN 2 WHEN start_day >= 7 THEN 1 ELSE 0 END');
  return true;
}

/** 메인에 보여 줄 걸음 수를 고르는 칸을 더한다. 비워 두면 목표에 맞춘 자동 값이다. */
async function addTasksPerDay(conn) {
  const [rows] = await conn.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'plans' AND column_name = 'tasks_per_day'`);
  if (!rows.length) await conn.query('ALTER TABLE plans ADD COLUMN tasks_per_day TINYINT UNSIGNED NULL AFTER target_date');
}

/** 한자 구간의 나눔이 바뀌었으므로, 여덟 자를 모두 맞힌 적이 있는 구간만 통과로 다시 적는다. */
async function moveKanjiClears(conn) {
  await conn.query('DELETE FROM segment_clears WHERE segment = "kanji"');
  await conn.query(
    `INSERT INTO segment_clears (user_id, day, segment, cleared_at)
     SELECT r.user_id, i.day, 'kanji', MAX(r.last_at) FROM reviews r JOIN items i ON i.id = r.item_id
     WHERE i.type = 'kanji' AND i.deck = 'core' AND r.correct > 0 GROUP BY r.user_id, i.day
     HAVING COUNT(*) = (SELECT COUNT(*) FROM items x WHERE x.type = 'kanji' AND x.deck = 'core' AND x.day = i.day)`);
  await conn.query('ALTER TABLE users DROP COLUMN start_day');
}

(async () => {
  const conn = await mysql.createConnection({ ...env.db, multipleStatements: true });
  const upgraded = await upgrade(conn);
  await upgradeToV3(conn);
  await upgradeSongs(conn);
  await conn.query(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
  await addTasksPerDay(conn);
  console.log(upgraded ? '이전 버전의 표를 새 버전에 맞게 바꿨습니다.' : '표를 만들었습니다.');
  await require('./seed').seedCore();
  if (upgraded) await moveKanjiClears(conn);
  await conn.end();
  await require('../src/config/db').pool.end();
})().catch((err) => {
  console.error(`DB 설정 실패: ${explain(err) || ''}\n${err.message}`);
  process.exit(1);
});
