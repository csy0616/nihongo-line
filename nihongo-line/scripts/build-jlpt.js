/* JLPT 연습 글과 대화의 읽기, 한글 발음을 미리 만들어 data/core/jlpt.json에 저장한다. DB는 쓰지 않는다.
   data/core/jlpt-*.txt를 고쳤으면 npm run jlpt를 다시 실행한다. */
const fs = require('fs');
const path = require('path');
const itemsRepo = require('../src/repositories/items');
const { loadCore, loadJlpt } = require('../src/services/content');
const { toPlain } = require('../src/shared/ruby');

const { items } = loadCore();
itemsRepo.sameType = async (types) => items.filter((i) => types.includes(i.type));
const lyrics = require('../src/services/lyrics');
const { runsOf } = require('../src/shared/paint');

/** 형태소 사전이 문맥과 다르게 읽는 말. 이어진 한자가 똑같을 때만 적어 둔 읽기를 따른다. */
const FIX = new Map(fs.readFileSync(path.join(__dirname, '../data/core/jlpt-readings.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split('=')));
const given = (text) => text.replace(/[一-龯々]+/g, (run) => (FIX.has(run) ? (FIX.get(run).includes('(') ? FIX.get(run) : `${run}(${FIX.get(run)})`) : run)).replace(/行って/g, '行(い)って').replace(/(?<!いつ)(の|い)間(?=[はに、怠])/g, '$1間(あいだ)').replace(/(希望の|管理職の|学生の|お持ちの|入会した)方(?=は)/g, '$1方(かた)').replace(/正しくない/g, '正(ただ)しくない').replace(/店に行/g, '店(みせ)に行').replace(/開(き|く)(?=ます|から)/g, '開(あ)$1');
const soundOf = (chunks) => chunks.map((c) => (c.mark === undefined ? ` ${c.sound}` : c.latin ? ` ${c.mark}` : c.mark)).join('').replace(/\s+/g, ' ').replace(/([「『(（])\s/g, '$1').replace(/。/g, '.').replace(/、/g, ',').replace(/？/g, '?').trim();

(async () => {
  const dict = await lyrics.dictionary();
  const { reading, listening, synonyms } = loadJlpt();
  const texts = [
    ...reading.flatMap((r) => [...r.lines, ...r.questions.flatMap((q) => [q.ask, ...q.choices])]),
    ...listening.flatMap((l) => [l.scene, ...l.lines.map((x) => x.jp), ...l.questions.flatMap((q) => [q.ask, ...q.choices])]),
    ...synonyms.flatMap((s) => [s.text, s.text.replace(/⟦(.+?)⟧/, '$1'), ...s.choices]),
    ...[...reading, ...listening].flatMap((r) => r.questions.map((q) => q.why)).flatMap(runsOf),
  ];
  const out = {};
  for (const text of new Set(texts.filter(Boolean))) {
    const key = toPlain(text);
    if (out[key]) continue;
    const { chunks } = await lyrics.analyzeLine({ jp: given(key) }, dict);
    const ruby = chunks.map((c) => c.mark ?? c.text).join('');
    if (toPlain(ruby).replace(/\s/g, '') !== key.replace(/\s/g, '')) console.warn(`글자가 달라졌습니다: ${key}\n  ${ruby}`);
    out[key] = [ruby, soundOf(chunks)];
  }
  fs.writeFileSync(path.join(__dirname, '../data/core/jlpt.json'), `${JSON.stringify(out).replace(/\],"/g, '],\n"')}\n`);
  console.log(`JLPT 글과 대화 ${Object.keys(out).length}개의 읽기를 저장했습니다.`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
