/* 단어 위에 읽기를 다는 표기. 가운데나 끝의 가나는 건너뛰고 한자 위에만 단다: 思い出す → {思/おも}い{出/だ}す */
const { toHiragana } = require('./kana');

// 𠮟(\ud842\udf9f)는 두 칸짜리 글자라 一-龯에 들지 않아 따로 적는다
const KANJI = /[一-龯々\ud842\udf9f]/;
function furigana(front, reading) {
  if (!reading || front === reading || !KANJI.test(front)) return front;
  const parts = front.match(/[一-龯々\ud842\udf9f]+|[^一-龯々\ud842\udf9f]+/g);
  const shape = parts.map((p) => (KANJI.test(p) ? '(.+?)' : toHiragana(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  const found = new RegExp(`^${shape}$`).exec(toHiragana(reading));
  if (!found) return `{${front}/${reading}}`;
  let n = 0;
  return parts.map((p) => { if (!KANJI.test(p)) return p; n += 1; return `{${p}/${found[n]}}`; }).join('');
}

module.exports = { furigana };
