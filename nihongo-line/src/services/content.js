/* data/core의 텍스트 파일을 학습 항목으로 바꾼다. */
const fs = require('fs');
const path = require('path');
const { BASIC, DAKUTEN, YOON, toKatakana, toHangul, toRomaji } = require('../shared/kana');
const { toPlain } = require('../shared/ruby');
const { PACK_SIZE } = require('../shared/levels');

const CORE = path.join(__dirname, '../../data/core');
const lines = (file) => fs.readFileSync(path.join(CORE, file), 'utf8')
  .split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));

const THEME_DAYS = 30; // 주제가 있는 역. 그다음부터는 한자 역이다
const KANJI_PER_DAY = 8;

function loadKana() {
  const hira = [
    [1, BASIC.slice(0, 10)], [2, BASIC.slice(10, 20)], [3, BASIC.slice(20, 30)],
    [4, BASIC.slice(30)], [5, DAKUTEN], [6, YOON],
  ];
  const kata = [[7, BASIC.slice(0, 20)], [8, BASIC.slice(20)], [9, DAKUTEN], [10, YOON]];
  const build = (plan, script, convert) => plan.flatMap(([day, list]) => list.map((k) => ({
    type: 'kana', day, front: convert(k.kana), reading: k.romaji, meaning: k.ko,
    detail: { script },
  })));
  return [...build(hira, 'hiragana', (s) => s), ...build(kata, 'katakana', toKatakana)];
}

function loadKanji() {
  const levelOf = new Map(lines('kanji-levels.txt').flatMap((line) => {
    const [level, chars] = line.split('|');
    return [...chars].map((c) => [c, Number(level)]);
  }));
  let grade = 1;
  const list = [];
  for (const line of lines('kanji.txt')) {
    if (line.startsWith('@')) { grade = Number(line.slice(1)); continue; }
    const [front, meaning, on, kun, word, reading, wordMeaning, hint] = line.split('|');
    list.push({
      type: 'kanji', front, reading: '', meaning, level: levelOf.get(front) ?? 1,
      detail: {
        grade, on: on === '-' ? '' : on, kun: kun === '-' ? '' : kun, hint: hint || '',
        ex: { word, reading, meaning: wordMeaning },
      },
    });
  }
  // 학년이 바뀌면 새 역에서 시작하도록 학년마다 여덟 자씩 나눈다
  let day = 0; let count = 0; let last = 0;
  return list.map((item) => {
    if (item.detail.grade !== last || count === KANJI_PER_DAY) { day += 1; count = 0; last = item.detail.grade; }
    count += 1;
    return { ...item, day };
  });
}

/** 한자 역 이름은 그 역에서 배우는 예시 단어에서 가져온다. */
function kanjiStations(kanji, taken) {
  const used = new Set(taken);
  const byDay = Map.groupBy(kanji.filter((k) => k.day > THEME_DAYS), (k) => k.day);
  const count = {};
  return [...byDay].map(([day, list]) => {
    const { grade } = list[0].detail;
    count[grade] = (count[grade] || 0) + 1;
    const free = list.filter((k) => k.detail.ex.word.length <= 4 && !used.has(k.detail.ex.word));
    const { ex } = (free.find((k) => k.detail.ex.word.length === 2) || free[0] || list[0]).detail;
    used.add(ex.word);
    return { day, name: ex.word, reading: ex.reading, romaji: toRomaji(ex.reading), theme: ex.meaning, grade };
  });
}

function loadWords() {
  const stations = [];
  const items = [];
  for (const line of lines('words.txt')) {
    if (line.startsWith('@')) {
      const [day, name, reading, romaji, theme] = line.slice(1).split('|');
      stations.push({ day: Number(day), name, reading, romaji, theme });
      continue;
    }
    const [front, reading, meaning, pos] = line.split('|');
    items.push({
      type: 'word', day: stations.at(-1).day, front, reading, meaning,
      detail: { pos, ko: toHangul(reading, { verb: pos === '동사' }) },
    });
  }
  return { stations, items };
}

/** 역에 속하지 않는 단어. 급수마다 스무 개씩 묶음으로 나눠 배운다. */
function loadVocab() {
  let level = 5;
  let n = 0;
  const items = [];
  for (const line of lines('vocab.txt')) {
    if (line.startsWith('@')) { level = Number(line.slice(1)); n = 0; continue; }
    const [front, reading, meaning, pos] = line.split('|');
    n += 1;
    items.push({
      type: 'word', day: null, level, front, reading, meaning,
      detail: { pos, ko: toHangul(reading, { verb: pos === '동사' }), pack: Math.ceil(n / PACK_SIZE) },
    });
  }
  return items;
}

/** 훈독 단어. 단어장과 급수 묶음의 끝에 이어 붙인다. */
function loadKunWords(kanji, vocab) {
  const levelOf = new Map(kanji.map((k) => [k.front, k.level]));
  const count = {};
  vocab.forEach((w) => { count[w.level] = (count[w.level] || 0) + 1; });
  return lines('kun.txt').map((line) => {
    const [front, reading, meaning, pos] = line.split('|');
    const level = levelOf.get(front[0]);
    count[level] += 1;
    return {
      type: 'word', day: null, level, front, reading, meaning,
      detail: { pos, ko: toHangul(reading, { verb: pos === '동사' }), pack: Math.ceil(count[level] / PACK_SIZE) },
    };
  });
}

/** 한자를 문장 속에서 읽는 연습에 쓰는 문장 */
const loadSentences = () => lines('sentences.txt').map((line) => {
  const [text, ko] = line.split('|');
  return { text, ko };
});

/** "これ は [の] ..." 형태의 예문을 빈칸 문제와 어순 문제로 함께 쓴다. */
function parseSentence(raw) {
  const blank = raw.match(/\[(.+?)\]/)[1];
  const tokens = raw.replace(/[[\]]/g, '').split(' ');
  return { blank, cloze: raw.replace(/\[.+?\]/, '＿＿').replace(/ /g, ''), tokens, full: tokens.join('') };
}

function loadExamples(file, type) {
  return lines(file).map((line) => {
    const [day, front, meaning, explain, sentence, ko, wrongs, ...alts] = line.split('|');
    const s = parseSentence(sentence);
    return {
      type, day: day ? Number(day) : null, front, reading: '', meaning,
      detail: {
        explain, ...s, ko, wrongs: wrongs.split(','),
        orders: alts.map((order) => order.split(' ').map((n) => s.tokens[Number(n)]).join('')),
      },
    };
  });
}

/** 레벨별 문법 과(T, P 줄)와 표현(P 줄)이 함께 쓰는 읽기 */
const cut = (row) => row.split('|').map((s) => s.trim());
const front = (raw) => toPlain(raw);

/** N4~N1 문형. 과 안에 문형이 함께 적혀 있다. */
function loadLevelGrammar() {
  const topics = loadBlocks('grammar-levels.txt', ([slug, level, title, intro, icon]) => ({ slug, level: Number(level), title, intro, icon }))
    .map(({ rows, ...topic }) => ({ ...topic, points: rows.T || [], patterns: rows.P.map(cut) }));
  const items = topics.flatMap((t) => t.patterns.map(([name, form, meaning, explain, sentence, ko, wrongs]) => {
    const label = name.replace(/^\*/, '');
    const { blank, cloze, full } = parseSentence(sentence);
    return {
      type: 'grammar', day: null, level: t.level, front: front(label), reading: '', meaning,
      detail: { topic: t.slug, label, form, star: name.startsWith('*'), explain, blank, cloze, full, ko, wrongs: wrongs.split(',') },
    };
  }));
  return { topics: topics.map(({ patterns, ...t }) => ({ ...t, fronts: patterns.map(([name]) => front(name.replace(/^\*/, ''))) })), items };
}

/** 현지인이 쓰는 표현 */
function loadPhrases() {
  return loadBlocks('phrases.txt', ([slug, title, intro, icon]) => ({ slug, title, intro, icon }))
    .map(({ rows, ...group }) => ({ ...group, items: rows.P.map(cut) }));
}
const phraseItems = () => loadPhrases().flatMap((g) => g.items.map(([label, meaning, tone, explain, full, ko]) => ({
  type: 'phrase', day: null, front: front(label), reading: '', meaning, detail: { label, tone, explain, full, ko, group: g.slug },
})));

function loadProverbs() {
  return lines('proverbs.txt').map((line) => {
    const [day, raw, reading, meaning, literal, when] = line.split('|');
    return {
      type: 'proverb', day: Number(day), front: raw.replace(/[[\]]/g, ''), reading, meaning,
      detail: { literal, when, blank: raw.match(/\[(.+?)\]/)[1], cloze: raw.replace(/\[.+?\]/, '＿＿') },
    };
  });
}

function loadDialogues() {
  const list = [];
  for (const line of lines('dialogues.txt')) {
    if (line.startsWith('== ')) {
      const [slug, day, title, place, intro] = line.slice(3).split('|');
      list.push({ slug, day: Number(day), title, place, intro, turns: [] });
      continue;
    }
    const kind = line[0];
    const [jp, ko, why] = line.slice(2).split(' | ').map((s) => s.trim());
    const { turns } = list.at(-1);
    if (kind === 'N') turns.push({ jp, ko, choices: [] });
    else turns.at(-1).choices.push({ jp, ko, why, ok: kind === 'O' });
  }
  return list;
}

/** '== 머리글' 다음에 'T: 내용' 줄이 이어지는 파일을 읽는다. */
function loadBlocks(file, head, keep = () => true) {
  const list = [];
  for (const line of lines(file).filter(keep)) {
    if (line.startsWith('== ')) { list.push({ ...head(line.slice(3).split('|')), rows: {} }); continue; }
    (list.at(-1).rows[line[0]] ??= []).push(line.slice(3).trim());
  }
  return list;
}
const names = (rows) => (rows || []).flatMap((row) => row.split(';')).map((s) => s.trim()).filter(Boolean);
const cells = (rows) => (rows || []).map((row) => row.split(' | ').map((s) => s.trim()));

/** topics.txt의 과: 한국어와 견주는 설명이 있는 기초 문법 */
const baseTopics = () => loadBlocks('topics.txt', ([slug, level, title, intro, icon]) => ({ slug, level: Number(level), title, intro, icon }))
  .map(({ rows, ...topic }) => ({
    ...topic, points: rows.T || [],
    compare: cells(rows.C).map(([ko, jp, note]) => ({ ko, jp, note })),
    mistakes: cells(rows.W).map(([wrong, right, ko, why]) => ({ wrong, right, ko, why })),
    fronts: names(rows.G), forms: names(rows.D),
  }));

/** 문법 코스의 과. 쉬운 급수부터 차례로 번호를 붙인다. */
const loadTopics = () => [...baseTopics(), ...loadLevelGrammar().topics.map((t) => ({ compare: [], mistakes: [], forms: [], ...t }))]
  .sort((a, b) => b.level - a.level).map((t, i) => ({ ...t, no: i + 1 }));

/** 기초 문형에 급수와 별표를 붙인다. 여러 과에 나오면 처음 배우는 과의 급수를 따른다. */
function withLevel(items) {
  const important = new Set(lines('important.txt'));
  const topics = baseTopics();
  return items.map((i) => ({
    ...i, level: topics.find((t) => t.fronts.includes(i.front))?.level ?? 4, detail: { ...i.detail, star: important.has(i.front) },
  }));
}

const loadSongs = () => loadBlocks('songs.txt', ([slug, title, reading, artist, intro, level, video]) => ({
  slug, title, reading, artist, intro, level: Number(level), video: video || '',
})).map(({ rows, ...song }) => ({ ...song, points: cells(rows.A).map(([heard, base, front, why]) => ({ heard, base, front, why })),
  fronts: [...new Set([...names(rows.G), ...cells(rows.A).map((r) => r[2]).filter(Boolean)])],
  words: names(rows.W).map((w) => { const [word, reading, meaning] = w.split('/'); return { front: word, reading, meaning }; }),
  kanji: [...new Set((rows.K || []).join(''))], ...Object.fromEntries((cells(rows.T)[0] || ['', '']).map((v, i) => [['titleKo', 'story'][i], v])), tip: (rows.N || []).join(' '),
}));

/** JLPT 연습: 직접 지은 독해 글, 청해 대화, 바꿔 말하기. 정답은 보기의 맨 앞에 적혀 있다. */
function loadJlpt() {
  const questions = (rows) => cells((rows || []).map((r) => (r.startsWith('|') ? ` ${r}` : r))).map(([ask, ...rest]) => ({ ask, choices: rest.slice(0, -1), why: rest.at(-1) }));
  const head = ([name, level, kind, topic]) => ({ id: name, level: Number(level), kind, topic: topic || '' });
  const reading = loadBlocks('jlpt-reading.txt', head).map(({ rows, ...r }) => ({ ...r, lines: rows.P, ko: rows.K.join(' '), questions: questions(rows.Q) }));
  const listening = [];
  for (const line of lines('jlpt-listening.txt')) {
    if (line.startsWith('== ')) { const { topic, ...h } = head(line.slice(3).split('|')); listening.push({ ...h, scene: topic, lines: [], ko: '', rows: [] }); continue; }
    const at = line.indexOf(':'); const [who, text] = [line.slice(0, at), line.slice(at + 1).trim()]; const last = listening.at(-1);
    if (who === 'K') last.ko = text; else if (who === 'Q') last.rows.push(text); else last.lines.push({ who, jp: text });
  }
  const synonyms = lines('jlpt-synonyms.txt').map((l) => l.split(' | ')).map(([level, text, ...rest]) => ({ level: Number(level), text, choices: rest.slice(0, 4), ko: rest[4] }));
  return { reading, listening: listening.map(({ rows, ...l }) => ({ ...l, questions: questions(rows) })), synonyms };
}

const loadPictures = () => Object.fromEntries(lines('pictures.txt').map((line) => line.split('|')));

function loadCore() {
  const { stations, items: words } = loadWords();
  const kanji = loadKanji();
  const pictures = loadPictures();
  const base = loadVocab();
  const vocab = [...base, ...loadKunWords(kanji, base)];
  words.forEach((w) => { w.level = w.day <= 15 ? 5 : 4; });
  [...words, ...vocab].forEach((w) => { if (pictures[w.front]) w.detail.pic = pictures[w.front]; });
  const gradeOf = new Map(kanji.map((k) => [k.day, k.detail.grade]));
  const allStations = [
    ...stations.map((s) => ({ ...s, grade: gradeOf.get(s.day) })),
    ...kanjiStations(kanji, stations.map((s) => s.name)),
  ];
  const groups = [
    loadKana(), [...words, ...vocab], kanji,
    [...withLevel([...loadExamples('grammar.txt', 'grammar'), ...loadExamples('grammar-more.txt', 'grammar')]), ...loadLevelGrammar().items],
    withLevel(loadExamples('usage.txt', 'usage')), loadProverbs(), phraseItems(),
  ];
  const items = groups.flatMap((group) => group.map((item, i) => ({
    level: null, ...item, sort: i, deck: 'core',
    key: `core:${item.type}:${item.front}:${item.type === 'word' ? item.reading : ''}`,
  })));
  return { stations: allStations, items, dialogues: loadDialogues() };
}

const PERSONAL = path.join(__dirname, '../../data/personal');
function loadPersonal() {
  const files = fs.existsSync(PERSONAL)
    ? fs.readdirSync(PERSONAL).filter((f) => f.endsWith('.json')).sort() : [];
  const seen = new Set();
  return files.flatMap((f) => JSON.parse(fs.readFileSync(path.join(PERSONAL, f), 'utf8')))
    .map((row, i) => ({
      type: row.type, day: null, level: null, deck: 'personal', sort: i,
      front: row.front, reading: row.type === 'word' ? row.reading || '' : '', meaning: row.meaning,
      detail: row.type === 'kanji'
        ? { grade: row.group || '개인', on: row.on || '', kun: row.kun || '', hint: '', ex: row.ex || null }
        : { pos: row.group || '개인', ko: toHangul(row.reading || '') },
      key: `personal:${row.type}:${row.front}:${row.type === 'word' ? row.reading : ''}`,
    }))
    .filter((item) => ['word', 'kanji'].includes(item.type) && !seen.has(item.key) && seen.add(item.key));
}

// 표기를 고친 단어의 옛 열쇠와 새 열쇠. 열쇠를 먼저 바꿔야 지웠다 새로 넣지 않아 학습 기록이 이어진다
const RENAMED = { 'core:word:レクリェーション:レクリェーション': 'core:word:レクリエーション:レクリエーション' };

module.exports = { lines, loadBlocks, loadCore, loadPersonal, loadSentences, loadTopics, loadSongs, loadJlpt, loadPhrases, THEME_DAYS, RENAMED };
