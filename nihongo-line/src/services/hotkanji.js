/* 급수마다 시험에 나올 만한 한자를 고른다. 공식 출제 목록이 없어서, 그 급수까지의 단어에 많이 쓰이고 신문에도 자주 나오는 순서로 어림한다. */
const { lines } = require('./content');
const { steps, pageOf } = require('./kanjibook');
const { LEVELS } = require('../shared/levels');

const HOW_MANY = { 5: 60, 4: 100, 3: 120, 2: 120, 1: 160 }; // 급수마다 고르는 글자 수
const SET_SIZE = 4; // 한 묶음에서 배우는 글자 수
const WORD_WEIGHT = 0.7; // 단어 수를 신문 빈도보다 무겁게 본다

const rankInPapers = new Map([...lines('kanji-frequency.txt').join('')].map((c, i) => [c, i + 1]));

/** 그 급수까지의 단어 가운데 이 한자가 든 것 */
const wordsWithin = (char, level) => { const p = pageOf(char); return [...p.kun, ...p.on, ...p.special].filter((w) => w.isItem && w.level >= level); };

/** 값이 클수록 0에 가까운 순위(0~1). 값이 같으면 같은 순위로 본다. */
function placeBy(list, value) {
  const sorted = list.map(value).sort((a, b) => b - a);
  return (x) => sorted.indexOf(value(x)) / list.length;
}

function choose(level) {
  const all = steps.filter((s) => s.level === level).flatMap((s) => s.chars)
    .map((char) => ({ char, words: wordsWithin(char, level).length, paper: rankInPapers.get(char) ?? null }));
  const byWords = placeBy(all, (k) => k.words);
  const byPaper = placeBy(all, (k) => -(k.paper ?? Infinity));
  const score = (k) => WORD_WEIGHT * byWords(k) + (1 - WORD_WEIGHT) * byPaper(k);
  return all.map((k) => ({ ...k, score: score(k) })).sort((a, b) => a.score - b.score).slice(0, HOW_MANY[level]);
}

const hot = new Map(LEVELS.map((level) => [level, choose(level)]));
const hotOf = (level) => hot.get(level) || [];
const setCount = (level) => Math.ceil(hotOf(level).length / SET_SIZE);
/** 급수의 n번째 묶음(1부터)에서 배우는 한자. 없는 묶음이면 빈 배열 */
const setOf = (level, n) => (Number.isInteger(n) && n >= 1 ? hotOf(level).slice((n - 1) * SET_SIZE, n * SET_SIZE) : []);

module.exports = { hotOf, setOf, setCount, wordsWithin };
