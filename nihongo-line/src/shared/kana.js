/* 가나 표와 한글 발음 변환 */
const ROWS = [
  ['あいうえお', ['a', 'i', 'u', 'e', 'o'], '아이우에오'],
  ['かきくけこ', ['ka', 'ki', 'ku', 'ke', 'ko'], '카키쿠케코'],
  ['さしすせそ', ['sa', 'shi', 'su', 'se', 'so'], '사시스세소'],
  ['たちつてと', ['ta', 'chi', 'tsu', 'te', 'to'], '타치츠테토'],
  ['なにぬねの', ['na', 'ni', 'nu', 'ne', 'no'], '나니누네노'],
  ['はひふへほ', ['ha', 'hi', 'fu', 'he', 'ho'], '하히후헤호'],
  ['まみむめも', ['ma', 'mi', 'mu', 'me', 'mo'], '마미무메모'],
  ['やゆよ', ['ya', 'yu', 'yo'], '야유요'],
  ['らりるれろ', ['ra', 'ri', 'ru', 're', 'ro'], '라리루레로'],
  ['わをん', ['wa', 'o', 'n'], '와오응'],
];
const VOICED = [
  ['がぎぐげご', ['ga', 'gi', 'gu', 'ge', 'go'], '가기구게고'],
  ['ざじずぜぞ', ['za', 'ji', 'zu', 'ze', 'zo'], '자지즈제조'],
  ['だぢづでど', ['da', 'ji', 'zu', 'de', 'do'], '다지즈데도'],
  ['ばびぶべぼ', ['ba', 'bi', 'bu', 'be', 'bo'], '바비부베보'],
  ['ぱぴぷぺぽ', ['pa', 'pi', 'pu', 'pe', 'po'], '파피푸페포'],
];
const CONTRACTED = [
  ['き', ['kya', 'kyu', 'kyo'], '캬큐쿄'], ['し', ['sha', 'shu', 'sho'], '샤슈쇼'],
  ['ち', ['cha', 'chu', 'cho'], '챠츄쵸'], ['に', ['nya', 'nyu', 'nyo'], '냐뉴뇨'],
  ['ひ', ['hya', 'hyu', 'hyo'], '햐휴효'], ['み', ['mya', 'myu', 'myo'], '먀뮤묘'],
  ['り', ['rya', 'ryu', 'ryo'], '랴류료'], ['ぎ', ['gya', 'gyu', 'gyo'], '갸규교'],
  ['じ', ['ja', 'ju', 'jo'], '쟈쥬죠'], ['び', ['bya', 'byu', 'byo'], '뱌뷰뵤'],
  ['ぴ', ['pya', 'pyu', 'pyo'], '퍄퓨표'],
];

const flat = (rows) => rows.flatMap(([kana, romaji, ko]) =>
  [...kana].map((k, i) => ({ kana: k, romaji: romaji[i], ko: [...ko][i] })));
const BASIC = flat(ROWS);
const DAKUTEN = flat(VOICED);
const YOON = CONTRACTED.flatMap(([base, romaji, ko]) =>
  [...'ゃゅょ'].map((s, i) => ({ kana: base + s, romaji: romaji[i], ko: [...ko][i] })));

const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const toHiragana = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const SOUND = new Map([...BASIC, ...DAKUTEN, ...YOON].map((x) => [x.kana, x.ko]));
// 외래어에만 쓰는 가나
for (const [kana, ko] of Object.entries({ ふぁ: '파', ふぃ: '피', ふぇ: '페', ふぉ: '포', てぃ: '티', でぃ: '디', とぅ: '투', どぅ: '두', うぃ: '위', うぇ: '웨', ちぇ: '체', しぇ: '셰', じぇ: '제', でゅ: '듀', つぁ: '차', つぇ: '체', つぉ: '초', ふゅ: '휴', てゅ: '튜', うぉ: '워', くぁ: '콰', くぃ: '퀴', くぇ: '퀘', くぉ: '쿼', ぐぁ: '과', いぇ: '예', すぃ: '시', ゔぁ: '바', ゔぃ: '비', ゔぇ: '베', ゔぉ: '보', ゔ: '부' })) SOUND.set(kana, ko);
const O_ROW = /[おこそとのほもよろをごぞどぼぽょ]/;

/** 받침이 없는 한글 글자에 받침을 붙인다. ㄴ=4, ㅅ=19 */
function addFinal(text, final) {
  const code = text.charCodeAt(text.length - 1);
  if (code < 0xac00 || code > 0xd7a3 || (code - 0xac00) % 28 !== 0) return null;
  return text.slice(0, -1) + String.fromCharCode(code + final);
}

/**
 * 가나를 한글 발음으로 바꾼다. 처음 배우는 사람을 위한 어림 표기다.
 * @param {string} reading 가나
 * @param {{ verb?: boolean }} [options] verb: 어미 う를 장음으로 보지 않는다 (おもう → 오모우)
 */
function toHangul(reading, { verb = false } = {}) {
  if (/^(こんにちは|こんばんは)$/.test(reading)) return toHangul(reading.slice(0, -1)) + '와';
  const s = toHiragana(reading);
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const two = s.slice(i, i + 2);
    if (two.length === 2 && SOUND.has(two)) { out += SOUND.get(two); i += 1; continue; }
    const c = s[i];
    if (c === 'ん') out = addFinal(out, 4) ?? `${out}응`;
    else if (c === 'っ') out = addFinal(out, 19) ?? out;
    else if (c === 'ー') out += 'ー';
    else if (c === 'う' && i > 0 && (O_ROW.test(s[i - 1]) || s[i - 1] === 'ゅ') && !(verb && i === s.length - 1)) out += 'ー';
    else out += SOUND.get(c) ?? c;
  }
  return out;
}

const ROMAJI = new Map([...BASIC, ...DAKUTEN, ...YOON].map((x) => [x.kana, x.romaji]));
/** 역 이름 아래에 적는 로마자. 장음은 Tōkyō처럼 줄표로 쓴다. */
function toRomaji(reading) {
  const s = toHiragana(reading);
  let out = '';
  let double = false;
  for (let i = 0; i < s.length; i += 1) {
    const two = s.slice(i, i + 2);
    const isYoon = two.length === 2 && ROMAJI.has(two);
    const c = s[i];
    if (c === 'っ') { double = true; continue; }
    if ((c === 'う' && /[ou]$/.test(out)) || (c === 'お' && out.endsWith('o')) || c === 'ー') { out = out.replace(/[aiueo]$/, (v) => 'āīūēō'['aiueo'.indexOf(v)]); continue; }
    let sound = ROMAJI.get(isYoon ? two : c) ?? c;
    if (isYoon) i += 1;
    if (double) { sound = (sound.startsWith('ch') ? 't' : sound[0]) + sound; double = false; }
    out += sound;
  }
  return out.charAt(0).toUpperCase() + out.slice(1);
}

module.exports = { BASIC, DAKUTEN, YOON, toKatakana, toHiragana, toHangul, toRomaji };
