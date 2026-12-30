CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login_id      VARCHAR(30)  NULL UNIQUE,
  password_hash VARCHAR(100) NULL,
  nickname      VARCHAR(20)  NOT NULL,
  is_guest      BOOLEAN      NOT NULL DEFAULT FALSE,
  kana_level    TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0 처음, 1 히라가나를 읽음, 2 가타카나도 읽음',
  xp            INT UNSIGNED NOT NULL DEFAULT 0,
  streak        INT UNSIGNED NOT NULL DEFAULT 0,
  best_streak   INT UNSIGNED NOT NULL DEFAULT 0,
  last_study_date DATE       NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS stations (
  day     SMALLINT UNSIGNED PRIMARY KEY,
  name    VARCHAR(20) NOT NULL,
  reading VARCHAR(30) NOT NULL,
  romaji  VARCHAR(40) NOT NULL,
  theme   VARCHAR(30) NOT NULL,
  grade   TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '이 역에서 배우는 한자의 단계 (1~6 초등학교 학년, 7~9 나머지 상용한자)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 가나·한자·단어·문법·어법·속담을 한 표에 담아 복습 로직을 공유한다.
-- 종류마다 다른 정보(음독/훈독, 예문 등)는 detail(JSON)에 둔다.
CREATE TABLE IF NOT EXISTS items (
  id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_key VARCHAR(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  type     ENUM('kana','kanji','word','grammar','usage','proverb','phrase') NOT NULL,
  deck     ENUM('core','personal') NOT NULL DEFAULT 'core',
  day      SMALLINT UNSIGNED NULL,
  level    TINYINT UNSIGNED NULL COMMENT 'JLPT 급수 어림 (5~1), 0은 생활 단어',
  sort     INT UNSIGNED NOT NULL DEFAULT 0,
  front    VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  reading  VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  meaning  VARCHAR(200) NOT NULL,
  detail   JSON NOT NULL,
  KEY idx_items_day (day, type),
  KEY idx_items_type (type, deck, sort),
  KEY idx_items_level (type, level, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dialogues (
  slug  VARCHAR(30) PRIMARY KEY,
  day   SMALLINT UNSIGNED NOT NULL,
  title VARCHAR(50)  NOT NULL,
  place VARCHAR(50)  NOT NULL,
  intro VARCHAR(200) NOT NULL,
  turns JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 간격 반복 상태 (라이트너 상자 0~6)
CREATE TABLE IF NOT EXISTS reviews (
  user_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  box     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  due_at  DATETIME NOT NULL,
  correct INT UNSIGNED NOT NULL DEFAULT 0,
  wrong   INT UNSIGNED NOT NULL DEFAULT 0,
  last_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, item_id),
  KEY idx_reviews_due (user_id, due_at),
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 정답은 서버에만 둔다. questions에 정답을 포함해 저장하고 화면에는 빼고 보낸다.
CREATE TABLE IF NOT EXISTS quiz_sessions (
  id          CHAR(36) PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  mode        VARCHAR(20) NOT NULL,
  day         SMALLINT UNSIGNED NULL,
  segment     VARCHAR(40) NULL COMMENT '구간 이름이나 문제 묶음 (예: kanji, topic:te)',
  questions   JSON NOT NULL,
  results     JSON NOT NULL,
  combo       INT UNSIGNED NOT NULL DEFAULT 0,
  max_combo   INT UNSIGNED NOT NULL DEFAULT 0,
  xp          INT UNSIGNED NOT NULL DEFAULT 0,
  total       INT UNSIGNED NOT NULL,
  correct     INT UNSIGNED NOT NULL DEFAULT 0,
  created_at  DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  KEY idx_quiz_user (user_id, mode, finished_at),
  CONSTRAINT fk_quiz_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- day가 0이면 역에 속하지 않는 과다. 이때 segment는 'topic:te'처럼 쓴다.
CREATE TABLE IF NOT EXISTS segment_clears (
  user_id    INT UNSIGNED NOT NULL,
  day        SMALLINT UNSIGNED NOT NULL,
  segment    VARCHAR(40) NOT NULL,
  cleared_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, day, segment),
  CONSTRAINT fk_clear_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS daily_logs (
  user_id    INT UNSIGNED NOT NULL,
  study_date DATE NOT NULL,
  xp         INT UNSIGNED NOT NULL DEFAULT 0,
  answers    INT UNSIGNED NOT NULL DEFAULT 0,
  correct    INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, study_date),
  KEY idx_logs_date (study_date, xp),
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS game_records (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  game       VARCHAR(40) NOT NULL,
  score      INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  KEY idx_game_best (user_id, game, score),
  CONSTRAINT fk_game_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 코스와 목표 날짜. 사람마다 하나씩 둔다.
CREATE TABLE IF NOT EXISTS plans (
  user_id     INT UNSIGNED PRIMARY KEY,
  course      VARCHAR(20) NOT NULL,
  grade_to    TINYINT UNSIGNED NOT NULL,
  start_date  DATE NOT NULL,
  target_date DATE NOT NULL,
  tasks_per_day TINYINT UNSIGNED NULL COMMENT '메인에 보여 줄 걸음 수, 비우면 자동',
  CONSTRAINT fk_plan_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    INT UNSIGNED NOT NULL,
  item_id    INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, item_id),
  CONSTRAINT fk_mark_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_mark_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 복습 노트. 틀렸거나 이해가 안 된 문제를 문제 그대로 적어 둔다. 데이터를 다시 넣어도 이어지도록 항목은 번호 대신 이름으로 적는다.
CREATE TABLE IF NOT EXISTS notes (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  note_key   VARCHAR(190) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '같은 문제인지 가리는 이름',
  item_key   VARCHAR(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  question   JSON NOT NULL,
  picked     VARCHAR(300) NOT NULL DEFAULT '' COMMENT '마지막으로 고른 틀린 답',
  unsure     BOOLEAN NOT NULL DEFAULT FALSE COMMENT '모르겠다고 표시함',
  wrong      INT UNSIGNED NOT NULL DEFAULT 0,
  streak     TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '틀린 뒤 이어서 맞힌 횟수. 두 번이면 오답에서 빠진다',
  memo       VARCHAR(300) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uk_notes (user_id, note_key),
  KEY idx_notes_user (user_id, updated_at),
  CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 손으로 써 본 기록. best_misses가 0이면 한 번도 틀리지 않고 외워 쓴 글자다.
CREATE TABLE IF NOT EXISTS writings (
  user_id     INT UNSIGNED NOT NULL,
  item_id     INT UNSIGNED NOT NULL,
  times       INT UNSIGNED NOT NULL DEFAULT 1,
  best_misses INT UNSIGNED NOT NULL,
  last_date   DATE NOT NULL,
  PRIMARY KEY (user_id, item_id),
  CONSTRAINT fk_write_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_write_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 사용자가 직접 넣은 노래. 가사는 넣은 본인에게만 보인다.
CREATE TABLE IF NOT EXISTS my_songs (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  title      VARCHAR(80) NOT NULL,
  artist     VARCHAR(80) NOT NULL DEFAULT '',
  video_id   VARCHAR(20) NOT NULL DEFAULT '',
  slug       VARCHAR(40) NULL COMMENT '앱에 있는 노래에 가사를 넣은 경우 그 노래',
  lyrics     TEXT NOT NULL,
  marks      JSON NULL COMMENT '줄마다 노래가 시작되는 초',
  sung       TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '따라 부르기를 마친 단계 (0~3)',
  created_at DATETIME NOT NULL,
  KEY idx_songs_user (user_id, id),
  UNIQUE KEY uk_songs_slug (user_id, slug),
  CONSTRAINT fk_song_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 로그인 세션 (express-mysql-session). 첫 요청 전에 표가 있어야 하므로 여기서 미리 만든다.
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  expires    INT UNSIGNED NOT NULL,
  data       MEDIUMTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
