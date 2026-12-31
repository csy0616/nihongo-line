/* 동사와 형용사 활용. DB나 화면에 기대지 않는 순수 함수다. */
const ROW = {
  う: 'わいうえお', く: 'かきくけこ', ぐ: 'がぎぐげご', す: 'さしすせそ', つ: 'たちつてと',
  ぬ: 'なにぬねの', ぶ: 'ばびぶべぼ', む: 'まみむめも', る: 'らりるれろ',
};
const [A, I, , E, O] = [0, 1, 2, 3, 4];
const TE = { う: 'って', つ: 'って', る: 'って', む: 'んで', ぶ: 'んで', ぬ: 'んで', く: 'いて', ぐ: 'いで', す: 'して' };
// 2그룹처럼 생겼지만 1그룹인 동사
const GODAN_LOOKALIKE = new Set(['帰る', '入る', '走る', '知る', '切る', '要る', '減る', '滑る', '参る', '気に入る', '握る', '散る', '照る', '限る', '練る', '茂る', '湿る', '焦る', '蹴る',
  '混じる', '仕切る', '区切る', '横切る', '裏切る', '張り切る', '締め切る', '打ち切る', '押し切る', '噛み切る', '振り返る', '引っ繰り返る', '反る', '斬る', '煎る', '蘇る', '遮る', '罵る', '恐れ入る', '湿気る',
  'しゃべる', 'いじる', 'かじる', 'ねじる', 'ひねる', 'つねる', 'ちぎる', 'むしる', 'なじる', 'ふける', 'しくじる']);
// 활용이 조금씩 어긋나서 연습에 내지 않는 동사 (ある의 부정은 ない, いらっしゃる의 ます형은 いらっしゃいます)
const IRREGULAR = /(する|ずる|くる|来る|ある|在る|有る|さる|下さる|しゃる|ござる|問う|請う|乞う|行く|逝く|いく|くれる)$/;
const REGULAR = new Set(['する', '来る', 'ある', '行く', 'くれる', '去る']);
// 뜻으로 볼 때 가능·희망·사역 등으로 잘 바꾸지 않는 동사
const NON_VOLITIONAL = new Set(['分かる', '始まる', '終わる', '生まれる', '起こる', '変わる', 'くれる', '死ぬ', 'ある',
  'できる', '見える', '聞こえる', '要る', '足りる', '似る', '過ぎる', '暮れる', '明ける', '晴れる', '曇る', '降る', '咲く', '光る', '鳴る', '沸く', '乾く', '空く', '込む', '済む', '違う', 'かかる',
  '増える', '壊れる', '割れる', '焼ける', '折れる', '濡れる', '汚れる', '冷える', '揺れる', '治る', '直る', '見つかる', '決まる', '閉まる', '無くなる', '止む', '明るむ', '明らむ']);
const I_E = /[いきしちにひみりぎじびぴえけせてねへめれげぜでべぺ]る$/;

const FORMS = {
  masu: { label: 'ます형', ko: '~합니다', of: 'verb' },
  masen: { label: 'ません', ko: '~하지 않습니다', of: 'verb' },
  mashita: { label: 'ました', ko: '~했습니다', of: 'verb' },
  masendeshita: { label: 'ませんでした', ko: '~하지 않았습니다', of: 'verb' },
  te: { label: 'て형', ko: '~하고, ~해서', of: 'verb' },
  ta: { label: 'た형', ko: '~했다', of: 'verb' },
  nai: { label: 'ない형', ko: '~하지 않다', of: 'verb' },
  nakatta: { label: 'なかった', ko: '~하지 않았다', of: 'verb' },
  tai: { label: 'たい', ko: '~하고 싶다', of: 'verb', will: true },
  you: { label: '의지형', ko: '~하자, ~해야지', of: 'verb', will: true },
  ba: { label: 'ば형', ko: '~하면', of: 'verb' },
  tara: { label: 'たら', ko: '~하면, ~했더니', of: 'verb' },
  potential: { label: '가능형', ko: '~할 수 있다', of: 'verb', will: true },
  passive: { label: '수동형', ko: '~되다, ~당하다', of: 'verb', will: true },
  causative: { label: '사역형', ko: '~하게 하다', of: 'verb', will: true },
  'adj-nai': { label: '부정', ko: '~하지 않다', of: 'adj' },
  'adj-ta': { label: '과거', ko: '~했다', of: 'adj' },
  'adj-te': { label: '연결', ko: '~하고, ~해서', of: 'adj' },
  'adj-ku': { label: '부사', ko: '~하게', of: 'adj' },
};

/** 활용 그룹. 1·2·3은 동사, 'i'와 'na'는 형용사 */
function groupOf({ front, reading, pos }) {
  if (pos === 'い형용사') return 'i';
  if (pos === 'な형용사') return 'na';
  if (pos !== '동사' || (IRREGULAR.test(front) && !REGULAR.has(front))) return null;
  if (reading === 'する' || front === '来る') return 3;
  if (I_E.test(reading) && !GODAN_LOOKALIKE.has(front)) return 2;
  return 1;
}

const MASU_TAIL = { masu: 'ます', masen: 'ません', mashita: 'ました', masendeshita: 'ませんでした', tai: 'たい' };

function godan(last, form, row = ROW[last]) {
  if (MASU_TAIL[form]) return row[I] + MASU_TAIL[form];
  switch (form) {
    case 'te': return TE[last];
    case 'ta': return TE[last].replace('て', 'た').replace('で', 'だ');
    case 'tara': return `${godan(last, 'ta')}ら`;
    case 'nai': return `${row[A]}ない`;
    case 'nakatta': return `${row[A]}なかった`;
    case 'you': return `${row[O]}う`;
    case 'ba': return `${row[E]}ば`;
    case 'potential': return `${row[E]}る`;
    case 'passive': return `${row[A]}れる`;
    default: return `${row[A]}せる`;
  }
}
const ICHIDAN = {
  masu: 'ます', masen: 'ません', mashita: 'ました', masendeshita: 'ませんでした', tai: 'たい', te: 'て', ta: 'た',
  tara: 'たら', nai: 'ない', nakatta: 'なかった', you: 'よう', ba: 'れば', potential: 'られる', passive: 'られる', causative: 'させる',
};
const SURU = {
  masu: 'します', masen: 'しません', mashita: 'しました', masendeshita: 'しませんでした', tai: 'したい', te: 'して', ta: 'した',
  tara: 'したら', nai: 'しない', nakatta: 'しなかった', you: 'しよう', ba: 'すれば', potential: 'できる', passive: 'される', causative: 'させる',
};
const kuruSound = (form) => (form === 'ba' ? 'く' : ['nai', 'nakatta', 'you', 'potential', 'passive', 'causative'].includes(form) ? 'こ' : 'き');
const ADJ = {
  i: { 'adj-nai': 'くない', 'adj-ta': 'かった', 'adj-te': 'くて', 'adj-ku': 'く' },
  na: { 'adj-nai': 'じゃない', 'adj-ta': 'だった', 'adj-te': 'で', 'adj-ku': 'に' },
};

/** 한자 뒤에 붙은 가나를 떼어 {食/た}べ처럼 후리가나를 붙인다. */
function ruby(front, reading) {
  if (front === reading || !/[一-龯々]/.test(front)) return front;
  let tail = 0;
  while (tail < front.length && tail < reading.length && front.at(-1 - tail) === reading.at(-1 - tail)) tail += 1;
  const cut = (s) => s.slice(0, s.length - tail);
  return cut(reading) ? `{${cut(front)}/${cut(reading)}}${front.slice(front.length - tail)}` : front;
}

const result = (front, reading) => ({ text: ruby(front, reading), plain: front, reading });
const attach = (word, drop, tail) => result(word.front.slice(0, word.front.length - drop) + tail, word.reading.slice(0, word.reading.length - drop) + tail);

const isIi = (word) => word.reading === 'いい'; // いい는 よい로 바뀐 뒤 활용한다
const isAruNai = (word, form) => word.front === 'ある' && ['nai', 'nakatta'].includes(form); // ある의 부정은 あらない가 아니라 ない

/** @param {{front:string, reading:string, pos:string}} word */
function conjugate(word, form) {
  const group = groupOf(word);
  if (!group || !FORMS[form] || (FORMS[form].of === 'adj') !== (typeof group === 'string')) return null;
  if (isAruNai(word, form)) return attach(word, 2, ICHIDAN[form]);
  if (typeof group === 'string') return attach(isIi(word) ? { front: word.front.replace(/^い/, 'よ'), reading: 'よい' } : word, group === 'i' ? 1 : 0, ADJ[group][form]);
  if (group === 1) return attach(word, 1, word.front === '行く' && ['te', 'ta', 'tara'].includes(form)
    ? { te: 'って', ta: 'った', tara: 'ったら' }[form] : godan(word.reading.at(-1), form));
  if (group === 2) return attach(word, 1, ICHIDAN[form]);
  if (word.front === '来る') return result(`来${ICHIDAN[form]}`, kuruSound(form) + ICHIDAN[form]);
  return result(SURU[form], SURU[form]);
}

/** 자주 하는 실수를 본뜬 오답. 규칙을 잘못 적용한 모양이라 규칙을 알아야만 고를 수 있다. */
function mistakes(word, form) {
  const right = conjugate(word, form);
  const group = groupOf(word);
  const out = [];
  if (typeof group === 'string') {
    if (isIi(word)) out.push(attach(word, 1, ADJ.i[form]));
    const other = ADJ[group === 'i' ? 'na' : 'i'][form];
    out.push(attach(word, 0, other), attach(word, group === 'i' ? 1 : 0, other));
    out.push(attach(word, 0, group === 'i' ? ADJ.i[form] : `い${ADJ.i[form]}`));
    out.push(attach(word, 0, { 'adj-nai': 'ません', 'adj-ta': 'た', 'adj-te': 'って', 'adj-ku': 'の' }[form]));
  } else if (group === 3) {
    const base = word.front === '来る' ? '来' : 'す';
    const stem = word.front === '来る' ? 'く' : 'す';
    for (const tail of [godan('る', form), ICHIDAN[form], godan('く', form), godan('む', form), godan('う', form)]) out.push(result(base + tail, stem + tail));
  } else {
    const last = word.reading.at(-1);
    const isTe = ['te', 'ta', 'tara'].includes(form);
    if (isTe) {
      for (const k of 'うむくぐす') out.push(attach(word, 1, godan(k, form)));
      if (group === 1) out.push(attach(word, 1, ROW[last][I] + ICHIDAN[form]));
    } else {
      out.push(attach(word, 1, group === 1 ? ICHIDAN[form] : godan('る', form)));
      if (last === 'う' && ['nai', 'nakatta', 'passive', 'causative'].includes(form)) out.push(attach(word, 1, `あ${godan(last, form).slice(1)}`));
      for (const n of [I, A, E, O]) out.push(attach(word, 1, ROW[last][n] + godan(last, form).slice(1)));
      out.push(attach(word, 0, ICHIDAN[form]));
    }
  }
  // '먹을 수 있다'의 食べれる는 틀렸다고 하기 어려운 입말이라 보기에서 뺀다
  const spoken = (group === 2 || word.front === '来る') && form === 'potential' ? word.front.slice(0, -1) + 'れる' : null;
  const seen = new Set([right.plain, spoken]);
  return out.filter((x) => !seen.has(x.plain) && seen.add(x.plain));
}

const GROUP_NAME = { 1: '1그룹', 2: '2그룹', 3: '3그룹(불규칙)', i: 'い형용사', na: 'な형용사' };
const VOWEL = { masu: 'い', masen: 'い', mashita: 'い', masendeshita: 'い', tai: 'い', nai: 'あ', nakatta: 'あ', passive: 'あ', causative: 'あ', potential: 'え', ba: 'え', you: 'お' };

/** 왜 그 모양이 되는지 한 줄로 설명한다. */
function why(word, form) {
  const group = groupOf(word);
  const last = word.reading.at(-1);
  const made = conjugate(word, form).plain;
  if (isIi(word)) return `いい만 예외예요. い가 아니라 よ로 바뀌어 ${made}가 돼요.`;
  if (isAruNai(word, form)) return `ある만 예외예요. あら${made}가 아니라 ${made}가 돼요.`;
  if (group === 'i') return `${GROUP_NAME.i}는 끝의 い를 ${ADJ.i[form]}(으)로 바꿔요.`;
  if (group === 'na') return `${GROUP_NAME.na}는 명사처럼 뒤에 ${ADJ.na[form]}를 붙여요.`;
  if (group === 3) return `불규칙 동사예요. ${made}를 통째로 외워요.`;
  if (group === 2) return `2그룹은 る를 떼고 ${ICHIDAN[form]}를 붙여요.`;
  if (['te', 'ta', 'tara'].includes(form)) {
    if (word.front === '行く') return '行く만 예외예요. いて가 아니라 って가 돼요.';
    return `1그룹이고 ${last}로 끝나서 ${godan(last, form)}가 돼요.`;
  }
  const extra = GODAN_LOOKALIKE.has(word.front) ? '2그룹처럼 보이지만 1그룹이에요. ' : '1그룹이에요. ';
  const change = last === 'う' && VOWEL[form] === 'あ' ? 'う는 わ로 바꾸고' : `${last}를 ${VOWEL[form]}단으로 바꾸고`;
  return `${extra}${change} ${godan(last, form).slice(1)}를 붙여요.`;
}

const canUse = (word, form) => Boolean(conjugate(word, form)) && !(FORMS[form].will && NON_VOLITIONAL.has(word.front));

module.exports = { FORMS, GROUP_NAME, groupOf, conjugate, mistakes, why, canUse, ruby };
