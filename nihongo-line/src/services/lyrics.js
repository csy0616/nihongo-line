/* 가사 분석: 사용자가 직접 넣은 가사를 줄마다 읽기, 한글 발음, 단어, 문법으로 나눈다.
   가사는 프로그램에 들어 있지 않고 외부로 보내지도 않는다. 형태소 사전도 서버 안에 있는 것을 쓴다. */
const path = require('path');
const itemsRepo = require('../repositories/items');
const { furigana } = require('../shared/furigana');
const { toHiragana, toHangul } = require('../shared/kana');
const { pageOf, isKanji } = require('./kanjibook');
const { makeChoices, shuffle, overlaps } = require('./questions');

const KANJI = /[一-龯々]/;
const JAPANESE = /[ぁ-んァ-ヶ一-龯々]/;
const HANGUL = /[가-힣]/;

let loading;
/** 형태소 사전은 200MB쯤 되므로 처음 쓸 때 한 번만 읽는다. */
function tokenizer() {
  loading ||= new Promise((resolve, reject) => {
    const kuromoji = require('kuromoji');
    kuromoji.builder({ dicPath: path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict') })
      .build((err, t) => (err ? reject(err) : resolve(t)));
  }).catch((err) => { loading = null; throw err; });
  return loading;
}

const STAMP = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
/** [00:12.34]처럼 시각이 적힌 가사(LRC)면 시각을 떼어 낸다. 한 줄에 시각이 여럿이면 그만큼 되풀이한다. */
function takeTimes(text) {
  const rows = String(text || '').split(/\r?\n/);
  if (!rows.some((r) => r.search(STAMP) === 0)) return rows.map((line) => ({ line, time: null }));
  const out = [];
  for (const row of rows) {
    if (/^\s*\[[a-z#]+:.*\]\s*$/i.test(row)) continue; // 제목, 가수 같은 머리말
    const times = [...row.matchAll(STAMP)].map(([, m, s, f = '0']) => Number(m) * 60 + Number(s) + Number(`0.${f}`));
    const line = row.replace(STAMP, '').replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '');
    if (times.length) times.forEach((time) => out.push({ line, time })); else out.push({ line, time: null });
  }
  return rows.some((r) => (r.match(STAMP) || []).length > 1) ? out.filter((r) => r.time !== null).sort((a, b) => a.time - b.time) : out;
}

/**
 * 붙여 넣은 글을 줄로 나눈다. 일본어 줄 아래의 한글 줄은 해석으로 본다.
 * 한글 줄이 둘이면 앞의 것은 발음, 뒤의 것은 해석이다. 빈 줄은 절이 바뀌는 곳이다.
 */
function parse(text) {
  const out = [];
  let gap = false;
  let hangul = [];
  const close = () => { if (out.length && hangul.length) out.at(-1).ko = hangul.at(-1); hangul = []; };
  for (const { line: raw, time } of takeTimes(text)) {
    const line = raw.trim().replace(/\s+/g, ' ');
    if (!line) { gap = true; continue; }
    if (HANGUL.test(line) && !JAPANESE.test(line)) { if (out.length) hangul.push(line); continue; }
    close();
    out.push({ jp: line, ko: '', gap: gap && out.length > 0, ...(time === null ? {} : { time }) });
    gap = false;
  }
  close();
  return out;
}

/** 運命(さだめ)처럼 읽기를 적어 둔 곳은 그 읽기를 따른다. */
function takeReadings(line) {
  const given = [];
  let text = '';
  let from = 0;
  for (const m of line.matchAll(/([一-龯々]+)[(（《]([ぁ-んァ-ヶー]+)[)）》]/g)) {
    text += line.slice(from, m.index);
    given.push({ at: text.length, word: m[1], reading: toHiragana(m[2]) });
    text += m[1];
    from = m.index + m[0].length;
  }
  return { text: text + line.slice(from), given };
}

const PARTICLES = {
  は: '은/는', が: '이/가', を: '을/를', に: '에, 에게', で: '에서, (으)로', と: '와/과, ~라고', も: '도', の: '의, 것', へ: '(으)로', から: '부터, ~니까', まで: '까지', より: '보다',
  か: '일까, ~인가', ね: '~네', よ: '~요, ~야', だけ: '만, 뿐', しか: '밖에', さえ: '조차', でも: '라도', や: '(이)랑', ほど: '만큼', など: '같은 것', ばかり: '만, 뿐', くらい: '정도', ぐらい: '정도', な: '~지 마, ~구나', ぞ: '~거야', ぜ: '~자고', さ: '~지', って: '라는, 라고', わ: '~네', こそ: '야말로', かな: '일까', のに: '~인데도', ので: '~라서', けど: '~지만', けれど: '~지만', ながら: '~하면서', ば: '~하면', て: '~하고, 해서', たり: '~하기도 하고', し: '~하고', とも: '~하더라도', ても: '~해도', なら: '~라면', なんて: '따위, 하다니', だって: '도, 라도', には: '에는', では: '에서는', とは: '(이)란', ずつ: '씩',
};
/** 말끝에 붙는 말. 사전형으로 찾는다. */
const TAILS = {
  た: ['past', '과거, ~했다'], だ: ['', '~이다'], です: ['', '정중하게, ~입니다'], ます: ['', '정중하게, ~합니다'], ない: ['neg', '부정, ~하지 않다'], ぬ: ['neg', '부정, ~하지 않다'], ん: ['neg', '부정, ~하지 않다'], まい: ['neg', '~하지 않겠다'],
  たい: ['', '~하고 싶다'], う: ['', '~하자, ~하겠지'], よう: ['', '~하자, ~하겠지'], れる: ['', '~되다, ~할 수 있다'], られる: ['', '~되다, ~할 수 있다'], せる: ['', '~하게 하다'], させる: ['', '~하게 하다'],
  いる: ['', '~하고 있다'], てる: ['', '~하고 있다 (ている의 줄임)'], でる: ['', '~하고 있다 (でいる의 줄임)'], く: ['', '~해 가다'], とく: ['', '~해 두다 (ておく의 줄임)'], しまう: ['', '~해 버리다'], ちゃう: ['', '~해 버리다 (てしまう의 줄임)'], じゃう: ['', '~해 버리다 (でしまう의 줄임)'],
  いく: ['', '~해 가다'], ゆく: ['', '~해 가다'], 行く: ['', '~해 가다'], くる: ['', '~해 오다'], 来る: ['', '~해 오다'], くれる: ['', '(나에게) ~해 주다'], もらう: ['', '~해 받다'], あげる: ['', '~해 주다'], くださる: ['', '~해 주시다'], みる: ['', '~해 보다'], おく: ['', '~해 두다'], ある: ['', '~해 있다'], なる: ['', '~하게 되다'],
  らしい: ['', '~인 것 같다'], みたい: ['', '~인 것 같다'], そう: ['', '~할 것 같다'], すぎる: ['', '너무 ~하다'], つづける: ['', '계속 ~하다'], 続ける: ['', '계속 ~하다'], 始める: ['', '~하기 시작하다'], いい: ['', '~해도 좋다'], ほしい: ['', '~하면 좋겠다'], する: ['', '~하다'], の: ['', '것'], ん_: ['', '~인 것이다 (강조)'], こと: ['', '것, 일'], もの: ['', '것'], よう_: ['', '처럼, 같은'], まま: ['', '~한 채로'], ため: ['', '~을 위해, ~때문에'], さん: ['', '~씨'], 達: ['', '~들'], たち: ['', '~들'], さ: ['', '~함 (명사로)'],
};
const COLORS = { neg: '부정', past: '과거', pastneg: '과거부정' };

const reads = (t) => (t.given || (t.reading && t.reading !== '*' ? toHiragana(t.reading) : ''));
const isTail = (t) => t.pos === '助詞' || t.pos === '助動詞' || (t.pos === '動詞' && ['非自立', '接尾'].includes(t.pos_detail_1)) || (t.pos === '形容詞' && t.pos_detail_1 !== '自立')
  || (t.pos === '名詞' && (t.pos_detail_1 === '接尾' || (t.pos_detail_1 === '非自立' && !KANJI.test(t.surface_form))));

/** 형태소 사전이 늘 틀리게 읽는 말. 가사에 자주 나오고 앞뒤 글자로 읽기가 정해지는 것만 적는다. */
const NUM = '[一二三四五六七八九十百千万数何\\d０-９]';
const USUAL = [
  [/二人組/g, 'ふたりぐみ'], [/唯一人/g, 'ただひとり'], [new RegExp(`(?<!${NUM}|第|世界|日本)一人(?![前称者])`, 'g'), 'ひとり'], [new RegExp(`(?<!${NUM})二人(?![前称三])`, 'g'), 'ふたり'],
  [new RegExp(`(?<!${NUM})二十歳`, 'g'), 'はたち'], [new RegExp(`(?<!${NUM})二十日`, 'g'), 'はつか'], [/一日中/g, 'いちにちじゅう'],
  [/何(?=の|で(?!き)|だ|て|と[言いか])/g, 'なん'], [/(?<=^|[、\s]|(?<!右|左|反対|向こう|敵|味方|相手|こちら|そちら|あちら|どちら|こっち|そっち|あっち|どっち|[内外裏表両逆東西南北])の|すぐ|ずっと|もっと|いつも|いつでも)側(?=[にで])/g, 'そば'], [/傍(?=[にで])/g, 'そば'],
  [/我等/g, 'われら'], [/(?<=[僕俺君])等/g, 'ら'], [/一途(?=[にな])/g, 'いちず'], [/愛(?=し[てた])/g, 'あい'],
];
/** 一人暮らし, 恋愛, 如何처럼 사전이 한 낱말로 아는 말은 건드리지 않게, 토막의 경계와 맞는 것만 고친다. */
function usual(text, tokens, given) {
  const edges = new Set([0]); let at = 0;
  for (const t of tokens) edges.add(at += t.surface_form.length);
  return USUAL.flatMap(([re, reading]) => [...text.matchAll(re)].map((m) => ({ word: m[0], reading, at: m.index, end: m.index + m[0].length })))
    .filter((u, i, all) => edges.has(u.at) && edges.has(u.end) && ![...given, ...all.slice(0, i)].some((g) => g.at < u.end && u.at < g.at + g.word.length));
}

const cut = async (text) => (await tokenizer()).tokenize(text);
/** 읽기를 적어 둔 곳에 걸친 토막은 하나로 합친다. */
async function applyReadings(tokens, given) {
  const out = [];
  let at = 0;
  for (let i = 0; i < tokens.length;) {
    // その間(あいだ)처럼 앞에 가나가 붙거나 一目惚(ひとめぼ)れ처럼 토막 여럿에 걸쳐도 글자를 빠뜨리지 않는다
    const first = tokens[i];
    const from = at; const used = [];
    let to = from + first.surface_form.length; let next = i + 1;
    for (let g; (g = given.find((x) => !used.includes(x) && x.at < to && x.at + x.word.length > from));) {
      used.push(g);
      while (to < g.at + g.word.length) { to += tokens[next].surface_form.length; next += 1; }
    }
    const list = tokens.slice(i, next);
    const surface = list.map((t) => t.surface_form).join('');
    i = next; at = to;
    if (!used.length) { out.push(first); continue; }
    const parts = []; let rest = '';
    const flush = () => { if (rest) parts.push({ text: rest, reading: KANJI.test(rest) ? null : toHiragana(rest) }); rest = ''; };
    for (let p = from; p < to;) {
      const g = used.find((x) => x.at === p);
      if (g) { flush(); parts.push({ text: g.word, reading: g.reading }); p += g.word.length; } else { rest += surface[p - from]; p += 1; }
    }
    flush();
    if (parts.some((p) => p.reading === null)) {
      for (const p of parts) out.push(...(p.reading === null ? await cut(p.text) : [{ ...first, surface_form: p.text, basic_form: p.text, given: p.reading, pronunciation: null }]));
      continue;
    }
    const reading = parts.map((p) => p.reading).join('');
    if (used[0].at > from && list.length === 1 && reads(first) === reading) { out.push(first); continue; }
    out.push({ ...first, surface_form: surface, basic_form: list.length === 1 && surface !== used[0].word ? first.basic_form : surface, given: reading, pronunciation: null });
  }
  return out;
}

/** 단어장에 있는 단어를 표기와 읽기로 찾는 표 */
async function dictionary() {
  const byKey = new Map(); const byFront = new Map(); const byReading = new Map();
  const add = (w) => {
    if (!byKey.has(`${w.front}:${w.reading}`)) byKey.set(`${w.front}:${w.reading}`, w);
    if (!byFront.has(w.front)) byFront.set(w.front, w);
    if (!byReading.has(w.reading)) byReading.set(w.reading, w);
  };
  (await itemsRepo.sameType(['word'])).filter((w) => w.deck === 'core').forEach(add);
  return { byKey, byFront, byReading };
}
const kanjiOf = (text) => [...new Set([...text].filter(isKanji))];

/** 가나로만 쓰는 흔한 말. 단어장에서 소리가 같은 엉뚱한 한자 단어(五日, 個々, 欲)를 찾아오지 않게 뜻을 정해 둔다. */
const KANA_WORDS = { いつか: '언젠가', ここ: '여기', そこ: '거기', そう: '그렇게', うん: '응', ほら: '자, 봐', たとえ: '비록, 설령', なら: '~라면', よく: '잘, 자주', どの: '어느', え: '어?, 뭐?', おい: '이봐' };
const KANA_KANJI = { やさしい: '優しい' };

/** 토막의 원래 단어를 찾는다. */
function lookUp(dict, t, next) {
  const base = t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form;
  const reading = base === t.surface_form ? reads(t) : '';
  // 형태소 사전이 揺られる를 揺る의 활용으로 나누는 일이 있어 れる를 붙인 꼴도 찾아본다
  const forms = [next?.basic_form === 'れる' && !dict.byFront.has(base) ? `${base.slice(0, -1)}れる` : '', base, t.pos_detail_1 === 'サ変接続' ? `${base}する` : ''].filter(Boolean);
  if (t.given === 'そば' && /[側傍]/.test(base)) return { id: null, front: base, reading: 'そば', meaning: '곁, 옆', pos: '', level: 3 };
  if (Object.hasOwn(KANA_WORDS, base)) return { id: null, front: base, reading: base, meaning: base === 'そう' && t.pos_detail_1 === '特殊' ? '~라고 한다(전해 들음)' : KANA_WORDS[base], pos: '', level: 5 };
  for (const f of forms) {
    const found = dict.byFront.get(KANA_KANJI[f]) || dict.byKey.get(`${f}:${reading}`) || dict.byFront.get(f) || (KANJI.test(f) ? null : dict.byReading.get(toHiragana(f)));
    if (found) return { id: found.id, front: found.front, reading: found.reading, meaning: found.meaning, pos: found.detail.pos, level: found.level };
  }
  for (const c of kanjiOf(base)) {
    const { kun, on } = pageOf(c);
    const found = [...kun, ...on].find((w) => forms.includes(w.front));
    if (found) return { id: null, front: found.front, reading: found.reading, meaning: found.meaning, pos: '', level: found.level };
  }
  // 笑える처럼 '할 수 있다' 꼴이 따로 나온 동사는 원래 동사를 찾는다
  const E_ROW = 'えけげせてねべめれ'; const U_ROW = 'うくぐすつぬぶむる';
  const row = E_ROW.indexOf(base.at(-2));
  if (t.pos === '動詞' && base.endsWith('る') && row >= 0) {
    const plain = base.slice(0, -2) + U_ROW[row];
    const w = dict.byFront.get(plain);
    if (w) return { id: w.id, front: w.front, reading: w.reading, meaning: w.meaning, pos: w.detail.pos, level: w.level, can: true };
  }
  return { id: null, front: base, reading: reading || (KANJI.test(base) ? '' : base), meaning: '', pos: '', level: null };
}

/** 말끝이 부정인지 과거인지. 형광펜 색을 고르는 이름이다. */
function toneOf(tail) {
  const has = (key) => tail.some((t) => t.tone === key);
  const neg = has('neg'); const past = has('past');
  return neg && past ? 'pastneg' : neg ? 'neg' : past ? 'past' : '';
}
function tailOf(t, before) {
  const base = t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form;
  const key = t.pos === '助動詞' && base === 'だ' && t.surface_form === 'な' ? null : t.pos === '名詞' && ['ん', 'よう'].includes(base) ? `${base}_` : base;
  const verbal = t.pos === '助詞' ? null : TAILS[key];
  const particle = { neg: null, text: PARTICLES[t.surface_form] || PARTICLES[base] };
  const te = t.pos === '助詞' && t.surface_form === 'で' && ['動詞', '助動詞'].includes(before?.pos) ? PARTICLES.て : null;
  const text = verbal ? verbal[1] : te || (t.pos === '助詞' ? particle.text : t.surface_form === 'な' ? '(뒤의 말을 꾸밈)' : '');
  return { jp: t.surface_form, base: verbal && base !== t.surface_form ? base : '', ko: text || '', tone: verbal ? verbal[0] : '' };
}

/** 여러 토막이 모여 한 뜻이 되는 말끝은 하나로 보여 준다. */
const JOINED = [
  [/^[てで]から$/, '~하고 나서'], [/^[てで]ください$/, '~해 주세요'], [/^[てで]も$/, '~해도'], [/^なければなりません$|^なければならない$/, '~해야 한다'], [/^でしょう$|^でしょ$/, '~이겠지요'], [/^だった$/, '~였다'], [/^でした$/, '~였습니다'], [/^ましょう$/, '~합시다'], [/^[てで]い(た|ました)$/, '~하고 있었다'], [/^でいる$/, '~하고 있다'], [/^[てで]います$/, '~하고 있습니다'], [/^たいです$/, '~하고 싶습니다'],
  [/^なきゃ(いけない|ならない)?$|^なければ(いけない|ならない)?$|^なくちゃ(いけない)?$/, '~해야 한다'], [/^なかった$/, '과거부정, ~하지 않았다'], [/^ずに$|^ないで$/, '부정, ~하지 않고'], [/^んだ$|^のだ$|^んです$/, '~인 거야 (강조)'],
  [/^だろう$/, '~이겠지'], [/^でしょう$/, '~이겠지요'], [/^ように$/, '~처럼, ~하도록'], [/^ような$/, '~같은'], [/^ていた$/, '과거, ~하고 있었다'], [/^ている$/, '~하고 있다'], [/^てしまった$/, '과거, ~해 버렸다'], [/^ません$/, '부정, ~하지 않습니다'], [/^ました$/, '과거, ~했습니다'], [/^ませんでした$/, '과거부정, ~하지 않았습니다'], [/^たら$/, '~하면, ~했더니'], [/^ても$/, '~해도'],
];
function joinTail(tail) {
  const out = [];
  for (let i = 0; i < tail.length;) {
    let size = 1; let ko = null;
    for (let n = Math.min(5, tail.length - i); n > 1; n -= 1) {
      const hit = JOINED.find(([re]) => re.test(tail.slice(i, i + n).map((t) => t.jp).join('')));
      if (hit) { size = n; ko = hit[1]; break; }
    }
    const part = tail.slice(i, i + size);
    out.push(ko ? { jp: part.map((t) => t.jp).join(''), base: '', ko, tone: toneOf(part) } : tail[i]);
    i += size;
  }
  return out;
}

/** 한 줄을 어절로 나눈다. */
async function analyzeLine(line, dict) {
  const { text, given } = takeReadings(line.jp);
  const plain = await cut(text);
  const tokens = await applyReadings(plain, [...given, ...usual(text, plain, given)]);
  const groups = [];
  let open = null;
  tokens.forEach((t, i) => {
    const before = tokens[i - 1];
    const blank = !JAPANESE.test(t.surface_form);
    if (t.pos === '記号' || !t.surface_form.trim()) { groups.push({ mark: t.surface_form }); open = null; return; }
    const suru = t.basic_form === 'する' && open && !open.tail.length && open.head.pos_detail_1 === 'サ変接続';
    if (open && !blank && (isTail(t) || suru || before?.pos === '接頭詞')) {
      if (before?.pos === '接頭詞' && open.head === before) { open.prefix = before; open.head = t; } else open.tail.push(t);
      return;
    }
    open = { head: t, tail: [], next: tokens[i + 1] };
    groups.push(open);
  });
  const chunks = groups.map((g) => {
    if (g.mark !== undefined) return { mark: g.mark };
    const all = [g.prefix, g.head, ...g.tail].filter(Boolean);
    const surface = all.map((t) => t.surface_form).join('');
    if (!JAPANESE.test(surface)) return { mark: surface, latin: true };
    const label = all.map((t) => (KANJI.test(t.surface_form) && reads(t) ? furigana(t.surface_form, reads(t)) : t.surface_form)).join('');
    const spoken = all.map((t) => (!t.given && t.pronunciation && t.pronunciation !== '*' ? toHiragana(t.pronunciation) : reads(t) || toHiragana(t.surface_form))).join('');
    const tail = g.tail.map((t, i) => tailOf(t, g.tail[i - 1] || g.head));
    const word = isTail(g.head) ? null : lookUp(dict, g.head, g.next);
    // なきゃ는 모양은 부정이지만 '해야 한다'는 뜻이라 부정 색을 칠하지 않는다
    const must = /なきゃ|なければ|なくちゃ/.test(surface);
    const own = isTail(g.head) ? tailOf(g.head) : null;
    return {
      text: label, plain: surface, sound: toHangul(spoken), say: all.map((t) => reads(t) || t.surface_form).join(''),
      head: g.head.surface_form, headReading: reads(g.head), pos: g.head.pos,
      word: word && { ...word, label: word.reading ? furigana(word.front, word.reading) : word.front, kanji: kanjiOf(word.front) },
      tail: [...(own ? [own] : []), ...(word?.can ? [{ jp: '가능형', base: '', ko: '~할 수 있다', tone: '' }] : []), ...joinTail(tail)], tone: must ? '' : toneOf(tail),
    };
  });
  return { ...line, jp: text, chunks };
}

const cache = new Map(); // 같은 가사를 볼 때마다 다시 나누지 않는다
/** 가사 전체를 분석한다. patterns는 [문형 이름, 정규식] 목록이다. */
async function analyze(text, patterns) {
  if (cache.has(text)) return cache.get(text);
  const dict = await dictionary();
  const lines = [];
  for (const raw of parse(text)) lines.push(JAPANESE.test(raw.jp) ? await analyzeLine(raw, dict) : { ...raw, chunks: [{ mark: raw.jp, latin: true }] });
  const joined = lines.map((l) => l.jp).join('\n');
  const kanjiItems = await itemsRepo.byFronts(['kanji'], kanjiOf(joined));
  const grammar = await itemsRepo.byFronts(['grammar'], patterns.filter(([, re]) => re.test(joined)).map(([front]) => front));

  lines.forEach((l, i) => {
    l.no = i + 1;
    l.patterns = patterns.filter(([front, re]) => re.test(l.jp) && grammar.some((g) => g.front === front)).map(([front]) => front);
    l.kanji = kanjiOf(l.jp);
  });
  const words = new Map();
  for (const l of lines) {
    for (const c of l.chunks) {
      if (!c.word?.meaning || (!KANJI.test(c.word.front) && c.word.front.length < 2)) continue;
      const key = `${c.word.front}:${c.word.reading}`;
      const w = words.get(key) || { ...c.word, count: 0, lines: [] };
      w.count += 1;
      if (!w.lines.includes(l.no)) w.lines.push(l.no);
      words.set(key, w);
    }
  }
  const times = (c) => [...joined].filter((x) => x === c).length;
  const result = {
    lines, joined,
    words: [...words.values()].sort((a, b) => b.count - a.count),
    kanji: kanjiItems.filter((k) => k.deck === 'core').map((k) => ({ ...k, count: times(k.front) })).sort((a, b) => b.count - a.count),
    others: kanjiOf(joined).filter((c) => !kanjiItems.some((k) => k.front === c)),
    grammar: grammar.map((g) => ({ ...g, lines: lines.filter((l) => l.patterns.includes(g.front)).map((l) => l.no) })).sort((a, b) => b.lines.length - a.lines.length),
    tones: Object.entries(COLORS).map(([key, name]) => ({ key, name, lines: lines.filter((l) => l.chunks.some((c) => c.tone === key)).map((l) => l.no), examples: [...new Set(lines.flatMap((l) => l.chunks.filter((c) => c.tone === key).map((c) => c.text)))].slice(0, 6) })).filter((t) => t.lines.length),
  };
  if (cache.size >= 60) cache.delete(cache.keys().next().value);
  cache.set(text, result);
  return result;
}

const lineText = (l, swap) => l.chunks.map((c) => (c === swap?.chunk ? swap.text : c.mark ?? c.plain)).join('');
const showLine = (l) => l.chunks.map((c) => c.mark ?? c.text).join('');
const labelOf = (w) => (w.reading ? furigana(w.front, w.reading) : w.front);

/** 가사로 내는 문제: 줄 속 단어의 뜻, 한자 읽기, 빈칸, 어순 */
function questions(song, count = 24) {
  const lines = [...new Map(song.lines.map((l) => [l.jp, l])).values()];
  const words = song.words;
  const made = { meaning: [], reading: [], blank: [], order: [] };
  const readings = [...new Set(lines.flatMap((l) => l.chunks.filter((c) => c.word && KANJI.test(c.head) && c.headReading).map((c) => c.headReading)))];
  const plains = [...new Set(lines.flatMap((l) => l.chunks.filter((c) => c.word?.meaning).map((c) => c.plain)))];
  for (const l of lines) {
    const base = { type: 'word', audio: null, lang: 'ja', speech: l.jp, explain: { title: showLine(l), body: '' } };
    for (const c of l.chunks) {
      if (!c.word?.meaning) continue;
      const w = c.word;
      const about = `${labelOf(w)}  ${w.meaning}${c.tail.some((t) => t.ko) ? ` / ${c.tail.filter((t) => t.ko).map((t) => `${t.jp}: ${t.ko}`).join(' / ')}` : ''}`;
      const q = { ...base, itemId: w.id, explain: { title: base.explain.title, body: [l.ko, about].filter(Boolean).join(' / ') } };
      const mark = `⟦${c.plain}⟧`;
      const others = words.filter((x) => x.front !== w.front && !overlaps(x.meaning, w.meaning)).map((x) => x.meaning);
      if (others.length >= 3) made.meaning.push({ ...q, kind: 'lyric-meaning', ask: '표시된 말의 원래 단어는 무슨 뜻일까요?', prompt: lineText(l, { chunk: c, text: mark }), ...makeChoices(w.meaning, others) });
      if (KANJI.test(c.head) && c.headReading && readings.length > 3) {
        const tail = /[ぁ-ん]*$/.exec(c.head)[0];
        const same = readings.filter((r) => r !== c.headReading && r.endsWith(tail));
        made.reading.push({ ...q, kind: 'lyric-reading', ask: '표시된 말은 어떻게 읽을까요?', prompt: lineText(l, { chunk: c, text: `⟦${c.head}⟧${c.plain.slice(c.plain.indexOf(c.head) + c.head.length)}` }), choiceLang: 'ja', ...makeChoices(c.headReading, same.length >= 3 ? same : readings) });
      }
      const wrongs = plains.filter((p) => p !== c.plain && !l.jp.includes(p));
      if (wrongs.length >= 3) made.blank.push({ ...q, kind: 'lyric-blank', ask: '빈칸에 들어갈 가사는?', prompt: lineText(l, { chunk: c, text: '◯◯' }), sub: l.ko || `${w.meaning}`, choiceLang: 'ja', ...makeChoices(c.plain, wrongs) });
    }
    const tiles = l.chunks.filter((c) => !c.mark).map((c) => c.text);
    if (tiles.length >= 3 && tiles.length <= 7 && new Set(tiles).size === tiles.length && !l.chunks.some((c) => c.latin)) {
      const answer = l.chunks.filter((c) => !c.mark).map((c) => c.plain).join('');
      made.order.push({ ...base, itemId: null, type: 'grammar', kind: 'lyric-order', ask: '가사 순서대로 눌러 주세요', prompt: l.ko || l.chunks.filter((c) => c.word?.meaning).map((c) => c.word.meaning.split(/[,、]/)[0]).join(' / '), lang: 'ko', input: 'order', choiceLang: 'ja', choices: scramble(tiles), answer: [answer], explain: { title: showLine(l), body: l.ko } });
    }
  }
  // 네 가지를 고르게 섞고, 같은 단어를 되풀이해 묻지 않는다
  const queues = Object.values(made).map(shuffle);
  const out = []; const used = new Set();
  while (out.length < count && queues.some((q) => q.length)) {
    for (const queue of queues) {
      while (queue.length) {
        const q = queue.shift();
        const key = `${q.kind}:${q.prompt}`; const word = `${q.kind}:${q.explain.body}`;
        if (used.has(key) || used.has(word)) continue;
        used.add(key).add(word); out.push(q);
        break;
      }
    }
  }
  return out.slice(0, count);
}
function scramble(tiles) {
  for (let i = 0; i < 9; i += 1) { const s = shuffle(tiles); if (s.join() !== tiles.join()) return s; }
  return [...tiles].reverse();
}

module.exports = { parse, takeReadings, analyze, analyzeLine, dictionary, questions, showLine, tokenizer };
