/* 화면에 쓰는 전체 개수. 자료를 더하면 글도 저절로 맞는다. */
const { loadCore } = require('./content');
const { TOPICS, SONGS, PHRASES } = require('./courses');
const { ALL: ANSWERS } = require('./answers');
const { steps } = require('./kanjibook');
const { WORLDS, STAGES } = require('./stages');
const { GRADE_TO, LEVELS } = require('../shared/levels');

const { stations, items, dialogues } = loadCore();
const count = (...types) => items.filter((i) => types.includes(i.type)).length;

module.exports = {
  stations: stations.length, kanji: count('kanji'), words: count('word'), patterns: count('grammar', 'usage'), phrases: count('phrase'),
  topics: TOPICS.length, songs: SONGS.length, dojo: steps.length, answers: ANSWERS.length, phraseGroups: PHRASES.length, dialogues: dialogues.length, worlds: WORLDS.length, stages: WORLDS.length * STAGES,
  /** 급수마다 거기까지 배우는 한자 수 */
  kanjiTo: Object.fromEntries(LEVELS.map((l) => [l, items.filter((i) => i.type === 'kanji' && i.detail.grade <= GRADE_TO[l]).length])),
};
