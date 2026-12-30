/* 문장에서 모양이 바뀐 부분을 찾아 색을 정한다. scripts/build-study.js가 형태소 분석 결과(chunks)를 넣어 쓴다.
   now 현재·정중, neg 부정, past 과거, pastneg 과거부정, turn 그 밖의 활용(て형, 가능형 등), own 배우는 문형 */
const Ruby = require('./ruby');

/** 활용이라고 볼 수 있는 말끝. 조사 から, が 등이 나오면 거기서 멈춘다. */
const BENDS = new RegExp(`^(${[
  'た|だ|て|で|ば|う|よう|ん|ぬ|き|く|え|げ|な', '[てで](い|る|た|く|し|み|お|あ|も|は|ほ|ご|ください|から).*', 'とく|とい.*|とき|ちゃ.*|じゃ.*',
  'な(い|かっ|く|けれ|きゃ|さ).*', 'ず.*|ざる|まし.*|ま(す|せ|い).*', 'た(い|く|かっ|がっ|が|がる|そう).*|みた.*', '[ただ]ら|[ただ]り', 'れ.*|られ.*|せ(る|ら|れ|ず|ない|た|て)?|させ.*',
  'でし.*|です|だっ.*|だろ.*', 'そう|すぎ.*|過ぎ.*|つつ|ながら|やす.*|にく.*|づら.*', '[出込合直切続始終過抜得][ぁ-ん]*', 'し|する|すれ|さ|し(た|て|ま|な|よ|ろ).*|でき.*',
  'い(る|た|ます|ない)?', 'ください|くださ.*|しま.*|み(る|た|ます|て)?|おき?.*|あり?.*', '(いき|いく|いっ|行|来).*|き(る|れ|っ|り|ら|た|て|まし)?|くる|くれ.*|もら.*|あげ.*|いただ.*|ほし.*', 'かっ.*|がる|よ(い|かっ|く|さ).*|いい.*',
].join('|')})$`);
const COPULA = /^(です|だ|でし.*|だっ.*|じゃ.*|だろ.*|な|に|なら|で)$/;
const SAHEN = /^(し|する|すれ|さ|され.*|させ.*|し(た|て|ま|な|よ|ろ).*|でき.*)$/;
const PLAIN_END = /^(し?ます|です|だ)$/;

/** 표기를 글자 단위로 나눈다. 후리가나 묶음은 한 덩어리다. */
const atoms = (text) => (text.match(/\{[^{}]+\}|[^{}]/gu) || []).map((raw) => ({ raw, plain: Ruby.toPlain(raw) }));

const common = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n += 1; return n; };

const toneOf = (tails) => {
  const neg = tails.some((t) => /neg/.test(t.tone)); const past = tails.some((t) => /past/.test(t.tone));
  return neg && past ? 'pastneg' : neg ? 'neg' : past ? 'past' : '';
};
/** 한 덩어리의 색. ~하면(たら), ~하기도(たり), ~해야 한다(なければならない)는 과거나 부정으로 칠하지 않는다. */
function colorOf(tails, changed) {
  const text = tails.map((t) => t.jp).join('');
  if (/^[ただ][らり]$/.test(tails.at(-1)?.jp || '') && !/neg/.test(toneOf(tails.slice(0, -1)))) return 'turn';
  if (/な(ければ|くては|くちゃ|きゃ).*(な[らり]|いけ|だめ)|な(きゃ|くちゃ)$/.test(text)) return 'turn';
  return toneOf(tails) || (PLAIN_END.test(text) && !changed ? 'now' : 'turn');
}

/** 토막 하나에서 바뀐 곳들. { from, to, color }는 plain 글자의 위치다. */
function bend(c) {
  const can = c.tail.some((t) => t.jp === '가능형');
  const tails = c.tail.filter((t) => t.jp !== '가능형');
  const headEnd = c.plain.length - tails.reduce((n, t) => n + t.jp.length, 0);
  if (headEnd < 0) return [];
  const first = tails[0]?.jp || '';
  const verbal = ['動詞', '形容詞', '助動詞'].includes(c.pos);
  const na = c.word?.pos === 'な형용사';
  let from = headEnd;
  if (verbal && c.word?.front) {
    from = common(c.plain, c.word.front);
    // 分かる를 わかる로 적은 때처럼 표기가 다르면 읽기로 견준다
    if (!from && !/[一-龯々]/.test(c.plain) && c.word.reading) from = common(c.plain, c.word.reading);
    if (c.plain.startsWith(c.word.front)) from = headEnd;
    from = Math.min(from, headEnd);
  }
  let used = [];
  if (verbal || SAHEN.test(first) || na || COPULA.test(first)) {
    const loose = /^(な|に|で|なら)$/.test(first); // 명사 뒤의 で, に는 조사다
    const denied = /^(は|も)?(ない|なく|なかっ|あり)/.test(tails.slice(1).map((t) => t.jp).join(''));
    if (!verbal && !na && loose && !denied) return [];
    let k = 0;
    while (k < tails.length && (BENDS.test(tails[k].jp) || (!verbal && k === 0 && loose) || (denied && k === 1 && /^[はも]$/.test(tails[k].jp)))) { k += 1; if (/から$/.test(tails[k - 1].jp)) break; }
    used = tails.slice(0, k);
    // 手伝っていただけませんか: いただけ를 いた와 だけ로 잘못 나눈 것
    if (/いた$/.test(used.at(-1)?.jp || '') && tails[k]?.jp === 'だけ' && /^ませ/.test(tails[k + 1]?.jp || '')) used = [...used.slice(0, -1), { ...used.at(-1), tone: '' }, ...tails.slice(k, k + 2)];
  }
  if (used.length === 1 && used[0].jp === 'する') return [];
  // て와 よかった처럼 뜻이 갈리는 곳에서는 색도 나눈다
  const runs = []; let run = [];
  used.forEach((t, i) => {
    run.push(t);
    const next = used[i + 1]?.jp || '';
    if (!next || /(ば|たら|だら|ながら)$/.test(t.jp) || (/(て|で|ても|でも)$/.test(t.jp) && /^(よ|いい|行|来)/.test(next))) { runs.push(run); run = []; }
  });
  if (!runs.length) return from < headEnd ? [{ from, to: headEnd, color: 'turn' }] : [];
  let pos = headEnd;
  return runs.map((r, i) => {
    const start = i ? pos : from;
    pos += r.reduce((n, t) => n + t.jp.length, 0);
    return { from: start, to: pos, color: colorOf(r, i > 0 || can) };
  });
}

/** 문형 이름에서 문장에 그대로 나올 만한 조각을 뽑는다: '〜てもいいですか' → てもいいですか */
const piecesOf = (name) => name.replace('(よ)う', 'よう').replace(/\{([^/{}]+)\/[^{}]+\}/g, '$1').replace(/\([^)]*\)/g, ' ').split(/[^ぁ-んァ-ヶー一-龯々]+/).filter(Boolean);

/** 토막들을 색이 든 표기로 바꾼다. name을 주면 그 문형이 나온 자리도 표시한다. */
function paint(chunks, name = '') {
  const cells = [];
  for (const c of chunks) {
    const at = cells.length;
    const list = atoms(c.mark ?? c.text);
    const hits = c.mark === undefined ? bend(c) : [];
    let pos = 0;
    list.forEach((a, i) => {
      cells.push({ ...a, color: hits.find((h) => pos >= h.from && pos < h.to)?.color || '', own: false, first: i === 0, chunk: c });
      pos += a.plain.length;
    });
    // 한 글자 조사는 토막 끝에 붙은 것만 찾는다
    if (c.mark === undefined) {
      const ends = c.tail.map((t) => t.jp);
      for (const p of piecesOf(name).filter((x) => x.length === 1)) if (ends.includes(p)) { const i = c.plain.lastIndexOf(p); let n = 0; for (let j = at; j < cells.length; j += 1) { if (n === i) cells[j].own = true; n += cells[j].plain.length; } }
    }
  }
  const whole = cells.map((x) => x.plain).join('');
  const starts = []; cells.reduce((n, x) => { starts.push(n); return n + x.plain.length; }, 0);
  for (const p of piecesOf(name).filter((x) => x.length > 1)) {
    // すぎる가 すぎた로 바뀐 때처럼 끝이 달라도 찾는다
    const found = [p, p.replace(/^よう/, 'う'), p.replace(/(ます|です|ません)$/, ''), p.slice(0, -1)].find((x) => x.length > 1 && whole.includes(x) && !(/で$/.test(x) && whole.includes(`${x}す`)));
    if (!found) continue;
    const i = whole.indexOf(found);
    const mine = cells.filter((_, k) => starts[k] >= i && starts[k] < i + found.length);
    // 문형 안에서 시작하는 토막(に代わって의 代わって)은 통째로 외우는 말이라 활용 색을 칠하지 않는다
    const inside = new Set(mine.filter((x) => x.first).map((x) => x.chunk));
    mine.forEach((x) => { x.own = true; if (inside.has(x.chunk)) x.color = ''; });
    cells.forEach((x) => { if (inside.has(x.chunk) && x.plain === 'に') x.color = ''; });
  }
  if (/んがため/.test(name)) cells.forEach((x) => { if (x.color === 'neg') x.color = 'turn'; }); // 이 ん은 부정이 아니라 '하고자'라는 뜻이다
  let out = '';
  for (let i = 0; i < cells.length;) {
    let j = i;
    while (j < cells.length && cells[j].color === cells[i].color && cells[j].own === cells[i].own) j += 1;
    const body = cells.slice(i, j).map((x) => x.raw).join('');
    out += cells[i].color || cells[i].own ? `⟦${cells[i].color || 'own'}${cells[i].color && cells[i].own ? '+' : ''}:${body}⟧` : body;
    i = j;
  }
  return out;
}
/** 틀린 문장과 맞는 문장에서 서로 다른 곳만 표시한다. */
function diff(wrong, right) {
  const [a, b] = [atoms(wrong), atoms(right)];
  let head = 0; while (head < a.length && head < b.length && a[head].raw === b[head].raw) head += 1;
  let tail = 0; while (tail < a.length - head && tail < b.length - head && a.at(-1 - tail).raw === b.at(-1 - tail).raw) tail += 1;
  const wrap = (list, color) => {
    // 글자를 빼기만 한 문장은 표시할 곳이 없으므로 앞 글자까지 넓힌다
    const from = head === list.length - tail && head ? head - 1 : head; const s = (x) => x.map((y) => y.raw).join('');
    return `${s(list.slice(0, from))}⟦${color}:${s(list.slice(from, list.length - tail))}⟧${s(list.slice(list.length - tail))}`;
  };
  return [wrap(a, 'bad'), wrap(b, 'good')];
}

/** 한국어 설명 속의 일본어 토막. 후리가나 묶음과 앞의 물결표까지 한 덩어리로 본다. */
const RUN = /(?:\{[^{}]+\}|[ぁ-ゖァ-ヺー一-龯々])+/g;
const runsOf = (text) => (text.match(RUN) || []);
/** 설명 속의 일본어마다 읽기와 한글 발음을 붙인다. look(토막)은 [읽기를 단 표기, 한글 발음]을 준다. */
const annotate = (text, look) => text.replace(RUN, (run) => { const [jp, sound] = look(run); return sound ? `⟪${jp}|${sound}⟫` : run; });

module.exports = { paint, bend, diff, annotate, runsOf, piecesOf };
