/* 예문의 읽기, 한글 발음, 단어 풀이를 미리 만들어 data/core/study.json에 저장한다. DB는 쓰지 않는다.
   data/core의 예문을 고쳤으면 npm run study를 다시 실행한다. */
const fs = require('fs');
const path = require('path');
const itemsRepo = require('../src/repositories/items');
const { lines, loadCore, loadSentences, loadSongs, loadTopics } = require('../src/services/content');
const { toHiragana, toHangul } = require('../src/shared/kana');
const { toPlain } = require('../src/shared/ruby');

const { items, dialogues } = loadCore();
itemsRepo.sameType = async (types) => items.filter((i) => types.includes(i.type)); // 단어 뜻은 파일에서 찾는다
const lyrics = require('../src/services/lyrics');
const { paint, runsOf } = require('../src/shared/paint');
const conjugator = require('../src/shared/conjugate');
const easy = require('../src/services/easy');

/** 설명에 홀로 나와서 형태소 사전이 잘못 읽는 말 */
const INLINE = Object.fromEntries('た後で=た後(あと)で|一分=一分(いっぷん)|一人=一人(ひとり)|端=端(はし)|ともあろう者が=ともあろう者(もの)が|が開く=が開(あ)く|二名様=二名様(にめいさま)|この間=この間(あいだ)|行いて=行(い)いて|お手数ですが=お手数(てすう)ですが|二度寝=二度寝(にどね)|二度寝しちゃった=二度寝(にどね)しちゃった|七時=七時(しちじ)|燃=燃(も)|沈=沈(しず)|明=明(あか)|輝=輝(かがや)|黄昏れる=黄昏(たそが)れる'.split('|').map((x) => x.split('=')));
/** 속담에서만 다르게 읽는 말 */
const PROVERBS = Object.fromEntries(['{時/とき}は{金/かね}なり', '{腹/はら}が{減/へ}っては{戦/いくさ}はできぬ', '{住/す}めば{都/みやこ}', '{千里/せんり}の{道/みち}も{一歩/いっぽ}から', '{雨降/あめふ}って{地固/じかた}まる',
  '{安物買/やすものが}いの{銭失/ぜにうしな}い', '{笑/わら}う{門/かど}には{福来/ふくきた}る', '{井/い}の{中/なか}の{蛙/かわず}{大海/たいかい}を{知/し}らず'].map((t) => [toPlain(t), t]));
const readingOf = (text) => toHiragana(text.replace(/[⟦⟧]/g, '').replace(/\{([^/{}]+)\/([^/{}]+)\}/g, '$2')).replace(/[^ぁ-んー]/g, '').replace(/ぢ/g, 'じ').replace(/づ/g, 'ず');
const withReadings = (text) => text.replace(/[⟦⟧]/g, '').replace(/\{([^/{}]+)\/([^/{}]+)\}/g, (_, a, b) => (/^[一-龯々]+$/.test(a) ? `${a}(${b})` : a));
/** 붙임표처럼 앞말에 붙는 부호는 띄우지 않고, 어절 사이만 띄운다. */
const soundOf = (chunks) => chunks.map((c) => (c.mark === undefined ? ` ${c.sound}` : c.latin ? ` ${c.mark}` : c.mark)).join('').replace(/\s+/g, ' ').replace(/([「『(（])\s/g, '$1').replace(/。/g, '.').replace(/、/g, ',').replace(/？/g, '?').replace(/！/g, '!').replace(/[〜…]/g, '').trim();
const rubyOf = (chunks) => chunks.map((c) => c.mark ?? c.text).join('');

(async () => {
  const dict = await lyrics.dictionary();
  // 𠮟는 형태소 사전에 없는 글자라 같은 글자인 叱로 나눈 뒤 되돌린다
  const split = async (jp) => {
    const { chunks } = await lyrics.analyzeLine({ jp: jp.replace(/𠮟/g, '叱') }, dict);
    return jp.includes('𠮟') ? chunks.map((c) => (c.text ? { ...c, text: c.text.replace(/叱/g, '𠮟') } : c)) : chunks;
  };
  /** 형태소 사전이 우리가 적은 읽기와 다르게 읽으면 적어 둔 읽기를 따르게 한다. */
  async function chunksOf(text) {
    const plain = await split(toPlain(text));
    return readingOf(rubyOf(plain)) === readingOf(text) ? plain : split(withReadings(text));
  }

  const sounds = {}; const reads = {}; const marks = {}; const words = {}; const patterns = {}; const names = { '〜た後で': '타 아토데', '〜という': '토이우', '동사 て형 + ください': '테쿠다사이', 'い형용사 부정 〜くない': '쿠나이', 'い형용사 과거 〜かった': '캇타', '동사 + のが好きです': '노가 스키데스', '高い의 반대말': '타카이', '美味しい의 과거': '오이시이', 'はし 세 가지': '하시', '開く / 開ける': '아쿠 / 아케루' }; // 이름만으로는 읽기를 잘못 짚는 것
  const add = async (text) => {
    const key = toPlain(text);
    if (!key || Object.hasOwn(sounds, key)) return null;
    const chunks = await chunksOf(text);
    sounds[key] = soundOf(chunks);
    if (paint(chunks) !== rubyOf(chunks)) marks[key] = paint(chunks);
    return chunks;
  };
  const examples = {};
  const studied = items.filter((i) => ['grammar', 'usage', 'phrase'].includes(i.type));
  for (const i of studied) {
    const chunks = await chunksOf(i.detail.full);
    sounds[toPlain(i.detail.full)] = soundOf(chunks);
    words[toPlain(i.detail.full)] = chunks.filter((c) => c.mark === undefined).map((c) => [c.text, c.sound, c.word?.meaning || '', c.word?.meaning && c.word.front !== c.plain ? c.word.label : '', c.tail.filter((t) => t.ko && t.jp !== '가능형').map((t) => [t.jp, t.ko]), paint([c]), c.word?.reading ? toHangul(c.word.reading, { verb: /う$/.test(c.word.reading) && c.word.pos === '동사' }) : '']);
    if (i.type !== 'phrase') examples[i.front] = paint(chunks, i.detail.label || i.front);
    // 문형 이름: 괄호 속 한국어 설명은 읽지 않는다
    const label = i.detail.label || i.front;
    const name = label.replace(/\((?=[^)]*[가-힣])[^)]*\)/g, '').replace(/[()]/g, '');
    if (!/[가-힣]/.test(name)) names[i.front] ??= soundOf(await chunksOf(name.replace(/ /g, ''))).replace(/ ?\/ ?/g, ' / ').replace(/ \?/g, '?');
  }
  for (const i of items.filter((x) => x.type === 'proverb')) await add(PROVERBS[i.front] || i.front);
  for (const t of loadTopics()) for (const text of [...t.compare.map((c) => c.jp), ...t.mistakes.flatMap((m) => [m.wrong, m.right])]) await add(text);
  for (const s of loadSentences()) await add(s.text);
  for (const t of dialogues.flatMap((d) => d.turns)) for (const x of [t, ...t.choices]) await add(x.jp);
  for (const text of [...easy.TABLE.flatMap((w) => [...w.plain, ...w.polite]), ...easy.groups.flatMap((g) => g.patterns.flatMap((p) => p.cells.filter(Boolean).map((c) => c.jp)))]) await add(text);

  for (const line of lines('patterns.txt')) {
    const [front, form, ...cells] = line.split('|');
    if (patterns[front]) throw new Error(`${front}이 두 번 나와요`);
    patterns[front] = { form: form === '-' ? '' : form, mark: examples[front], cells: [] };
    const label = studied.find((i) => i.front === front)?.detail.label || front;
    for (const cell of cells) {
      const parts = cell.split('=');
      if (parts.length < 2 || parts.length > 3) throw new Error(`${front}: ${cell}`);
      const [name, jp, ko] = parts.length === 3 ? parts : ['예문', ...parts];
      const chunks = await split(jp);
      const text = rubyOf(chunks);
      sounds[toPlain(text)] = soundOf(chunks);
      patterns[front].cells.push([name, text, ko, paint(chunks, label)]);
    }
  }
  // 설명 글 속에 섞인 일본어 토막
  const prose = [
    ...studied.flatMap((i) => [i.detail.explain, i.detail.form, i.detail.label || i.front, patterns[i.front]?.form]), ...Object.values(patterns).flatMap((p) => p.cells.flatMap(([name, , ko]) => [name, ko])),
    ...loadTopics().flatMap((t) => [t.title, t.intro, ...t.points, ...t.compare.flatMap((c) => [c.ko, c.note]), ...t.mistakes.flatMap((m) => [m.ko, m.why])]),
    ...easy.groups.flatMap((g) => [g.title, g.intro, ...g.patterns.flatMap((p) => [p.name, p.form, p.meaning, p.tip])]), ...Object.values(conjugator.FORMS).map((f) => f.label), ...loadSongs().flatMap((s) => [s.tip, ...s.points.flatMap((p) => [p.heard, p.base, p.why])]),
  ];
  for (const run of new Set(prose.filter(Boolean).flatMap(runsOf))) {
    const key = toPlain(run);
    if (!/[一-龯々]/.test(key)) continue;
    const chunks = await chunksOf(INLINE[key] || run);
    reads[key] = [rubyOf(chunks), soundOf(chunks)];
  }
  // 형태소 사전이 戦は를 동사 하나로 안다
  sounds['腹が減っては戦はできぬ'] = '하라가 헷테와 이쿠사와 데키누';
  marks['腹が減っては戦はできぬ'] = '{腹/はら}が{減/へ}⟦turn:って⟧は{戦/いくさ}はでき⟦neg:ぬ⟧';
  reads['狂えない'] = ['{狂/くる}えない', '쿠루에나이']; // 사전에 없는 가능형
  // 도감, 단어장, 노래에서도 문형 예문을 같은 색으로 보여 준다
  for (const p of Object.values(patterns)) if (p.mark) marks[toPlain(p.mark)] ??= p.mark;
  const lost = studied.filter((i) => i.type !== 'phrase' && !patterns[i.front]).map((i) => i.front);
  if (lost.length) throw new Error(`변형이 없는 문형: ${lost.join(', ')}`);
  fs.writeFileSync(path.join(__dirname, '../data/core/study.json'), `${JSON.stringify({ sounds, reads, marks, names, words, patterns }).replace(/("patterns":|"words":|"marks":|"reads":|\],")/g, '\n$1')}\n`);
  console.log(`발음 ${Object.keys(sounds).length}개, 단어 풀이 ${Object.keys(words).length}문장, 문형 ${Object.keys(patterns).length}개를 저장했습니다.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
