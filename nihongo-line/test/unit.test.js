const test = require('node:test');
const assert = require('node:assert/strict');
const { nextReview, INTERVALS, MAX_BOX } = require('../src/services/srs');
const { toHangul } = require('../src/shared/kana');
const Ruby = require('../src/shared/ruby');
const { makeQuestion, isCorrect, publicQuestion, overlaps } = require('../src/services/questions');
const { loadCore, loadTopics, loadSongs } = require('../src/services/content');
const conjugator = require('../src/shared/conjugate');
const Strokes = require('../src/shared/strokes');
const { pace } = require('../src/services/plans');
const { PATTERNS, videoIdOf } = require('../src/services/mysongs');
const lyrics = require('../src/services/lyrics');
const kanjibook = require('../src/services/kanjibook');
const easy = require('../src/services/easy');
const study = require('../src/services/study');
const { furigana } = require('../src/shared/furigana');
const STROKES = require('../data/strokes/strokes.json');

const now = new Date('2026-01-10T00:00:00Z');

test('간격 반복: 맞히면 간격이 늘고 틀리면 처음으로 돌아간다', () => {
  const first = nextReview(null, true, now);
  assert.equal(first.box, 1);
  assert.equal(first.dueAt - now, INTERVALS[1]);
  assert.equal(nextReview({ box: 3, dueAt: now }, true, now).box, 4);
  assert.equal(nextReview({ box: MAX_BOX, dueAt: now }, true, now).box, MAX_BOX);
  assert.deepEqual(nextReview({ box: 5, dueAt: now }, false, now), { box: 0, dueAt: new Date(+now + INTERVALS[0]) });
});

test('간격 반복: 복습할 때가 되기 전에 맞히면 일정이 그대로다', () => {
  const dueAt = new Date(+now + 1000);
  assert.deepEqual(nextReview({ box: 2, dueAt }, true, now), { box: 2, dueAt });
});

test('한글 발음: 촉음, 발음, 장음', () => {
  assert.equal(toHangul('がっこう'), '갓코ー');
  assert.equal(toHangul('しんぶん'), '신분');
  assert.equal(toHangul('コーヒー'), '코ー히ー');
  assert.equal(toHangul('おもう', { verb: true }), '오모우');
  assert.equal(toHangul('こんにちは'), '콘니치와');
});

test('후리가나 변환은 HTML을 안전하게 바꾼다', () => {
  assert.equal(Ruby.toHtml('{水/みず}<b>'), '<ruby>水<rt>みず</rt></ruby>&lt;b&gt;');
  assert.equal(Ruby.toPlain('{水/みず}を'), '水を');
});

test('뜻이 겹치는 낱말을 찾아낸다', () => {
  assert.ok(overlaps('늦다, 느리다', '느리다'));
  assert.ok(!overlaps('크다', '작다'));
});

test('학습 데이터: 키가 겹치지 않고 모든 항목으로 올바른 문제를 만들 수 있다', () => {
  const { items, stations, dialogues } = loadCore();
  assert.equal(stations.length, 269);
  assert.ok(stations.length <= 65535 && stations.every((s) => s.name.length <= 20 && s.romaji.length <= 40 && s.theme.length <= 30));
  assert.equal(items.filter((i) => i.type === 'kanji').length, 2136);
  assert.equal(new Set(items.map((i) => i.key)).size, items.length);
  for (const d of dialogues) {
    for (const t of d.turns) assert.equal(t.choices.filter((c) => c.ok).length, 1, `${d.slug}: ${t.jp}`);
  }
  items.forEach((item, i) => { item.id = i + 1; });
  const byType = Map.groupBy(items, (i) => i.type);
  for (const item of items) {
    const peers = byType.get(item.type);
    const rounds = item.type === 'word' && item.day === null ? 1 : 6; // 역 밖의 단어는 7천 개가 넘어 한 번씩만 본다
    for (let n = 0; n < rounds; n += 1) {
      const q = makeQuestion(item, peers, { tts: true });
      assert.ok(q, item.key);
      if (q.input === 'choice') {
        assert.equal(q.choices.length, 4, `${item.key} ${q.kind}`);
        assert.equal(new Set(q.choices).size, 4, item.key);
        assert.ok(isCorrect(q, q.answer));
        assert.ok(!isCorrect(q, (q.answer + 1) % 4));
      } else {
        const left = q.choices.map((t, i) => [t, i]);
        const answer = item.detail.tokens.map((t) => left.splice(left.findIndex(([x]) => x === t), 1)[0][1]);
        assert.ok(isCorrect(q, answer), item.key);
        assert.ok(!isCorrect(q, answer.slice(1)));
      }
      const sent = publicQuestion(q);
      for (const secret of ['answer', 'explain', 'speech', 'itemId']) assert.ok(!(secret in sent));
    }
  }
});

test('연속 학습일과 레벨', () => {
  const { nextStreak, levelOf, koreaDate, visibleStreak } = require('../src/services/progress');
  assert.equal(nextStreak('2026-01-09', 3, '2026-01-10'), 4);
  assert.equal(nextStreak('2026-01-10', 3, '2026-01-10'), 3);
  assert.equal(nextStreak('2026-01-08', 3, '2026-01-10'), 1);
  assert.equal(nextStreak(null, 0, '2026-01-10'), 1);
  assert.equal(visibleStreak({ streak: 5, last_study_date: '2026-01-08' }, '2026-01-10'), 0);
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(99).level, 1);
  assert.equal(levelOf(100).level, 2);
  assert.equal(koreaDate(new Date('2026-01-09T15:00:00Z')), '2026-01-10');
});

test('활용: 그룹마다 올바르게 바뀐다', () => {
  const word = (front, reading, pos = '동사') => ({ front, reading, pos });
  const cases = [
    ['書く', 'かく', 'te', '書いて'], ['行く', 'いく', 'te', '行って'], ['泳ぐ', 'およぐ', 'te', '泳いで'], ['読む', 'よむ', 'ta', '読んだ'], ['話す', 'はなす', 'te', '話して'],
    ['買う', 'かう', 'nai', '買わない'], ['帰る', 'かえる', 'te', '帰って'], ['食べる', 'たべる', 'te', '食べて'], ['見る', 'みる', 'potential', '見られる'], ['来る', 'くる', 'nai', '来ない'],
    ['待つ', 'まつ', 'causative', '待たせる'], ['飲む', 'のむ', 'you', '飲もう'], ['書く', 'かく', 'ba', '書けば'], ['言う', 'いう', 'passive', '言われる'],
  ];
  for (const [front, reading, form, want] of cases) assert.equal(conjugator.conjugate(word(front, reading), form).plain, want, `${front} ${form}`);
  assert.equal(conjugator.conjugate(word('良い', 'よい', 'い형용사'), 'adj-ta').plain, '良かった');
  assert.equal(conjugator.conjugate(word('高い', 'たかい', 'い형용사'), 'adj-nai').plain.slice(0, 3), '高くな');
});

test('활용: 배우는 모든 낱말에서 오답 보기가 세 개 이상이고 정답과 겹치지 않는다', () => {
  let checked = 0;
  for (const item of loadCore().items.filter((i) => i.type === 'word')) {
    const word = { front: item.front, reading: item.reading, pos: item.detail.pos };
    if (!conjugator.groupOf(word)) continue;
    for (const form of Object.keys(conjugator.FORMS).filter((f) => conjugator.canUse(word, f))) {
      const right = conjugator.conjugate(word, form).plain;
      const wrong = conjugator.mistakes(word, form).map((m) => m.plain);
      assert.ok(wrong.length >= 3 && !wrong.includes(right), `${item.front} ${form}`);
      assert.ok(conjugator.why(word, form));
      checked += 1;
    }
  }
  assert.ok(checked > 500);
});

test('단어: 급수마다 스무 개씩 묶이고, 묶음 번호가 자료 순서와 맞는다', () => {
  const vocab = loadCore().items.filter((i) => i.type === 'word' && i.day === null);
  for (const level of [5, 4, 3, 2, 1, 0]) {
    const list = vocab.filter((i) => i.level === level);
    assert.ok(list.length > 100, `N${level}`);
    list.forEach((w, i) => assert.equal(w.detail.pack, Math.floor(i / 20) + 1));
  }
  assert.ok(vocab.every((w) => w.meaning && w.detail.pos && /^[ぁ-んァ-ヶー・、]+$/.test(w.reading)));
});

test('급수별 문형: 빈칸 정답이 보기와 겹치지 않고, 급수마다 중요한 문형이 있다', () => {
  const list = loadCore().items.filter((i) => ['grammar', 'usage'].includes(i.type));
  for (const i of list) assert.ok(i.detail.wrongs.length === 3 && !i.detail.wrongs.includes(i.detail.blank), i.front);
  for (const level of [5, 4, 3, 2, 1]) assert.ok(list.filter((i) => i.level === level && i.detail.star).length >= 20, `N${level}`);
});

test('획순: 상용한자와 가나 모두 자료가 있다', () => {
  for (const i of loadCore().items.filter((x) => x.type === 'kanji')) assert.ok(STROKES[i.front]?.length, i.front);
  for (const c of 'あいうえおアイウエオんン') assert.ok(STROKES[c]?.length, c);
});

test('획순 채점: 맞는 획, 거꾸로 그은 획, 순서가 틀린 획, 짧은 획을 구별한다', () => {
  const targets = STROKES['三'].map((d) => Strokes.toPoints(d));
  assert.deepEqual(Strokes.judge(targets[0], targets, 0), { ok: true });
  assert.equal(Strokes.judge([...targets[0]].reverse(), targets, 0).reason, 'direction');
  assert.equal(Strokes.judge(targets[2], targets, 0).reason, 'order');
  assert.equal(Strokes.judge(targets[0].slice(0, 3), targets, 0).reason, 'short');
  assert.equal(Strokes.judge([], targets, 0).ok, false);
  // 손이 조금 떨려도 받아 준다
  assert.equal(Strokes.judge(targets[1].map(([x, y], i) => [x + (i % 2 ? 3 : -3), y + 3]), targets, 1).ok, true);
});

test('문법 과와 노래가 가리키는 문형과 한자는 모두 학습 항목에 있다', () => {
  const { items } = loadCore();
  const sentences = new Set(items.filter((i) => ['grammar', 'usage'].includes(i.type)).map((i) => i.front));
  const kanji = new Set(items.filter((i) => i.type === 'kanji').map((i) => i.front));
  const topics = loadTopics(); const songs = loadSongs();
  assert.equal(topics.length, 46);
  assert.ok(topics.every((t, i) => t.no === i + 1 && (i === 0 || topics[i - 1].level >= t.level)));
  assert.ok(songs.every((s) => s.fronts.length >= 3 && s.kanji.length >= 10));
  for (const x of [...topics, ...songs]) for (const f of x.fronts) assert.ok(sentences.has(f), `${x.slug}: ${f}`);
  for (const song of songs) for (const k of song.kanji) assert.ok(kanji.has(k), `${song.slug}: ${k}`);
  for (const [front] of PATTERNS) assert.ok(sentences.has(front), front);
  const covered = new Set([...topics, ...songs].flatMap((x) => x.fronts));
  for (const i of items.filter((x) => x.type === 'grammar')) assert.ok(covered.has(i.front), `배우는 과가 없음: ${i.front}`);
});

test('가사에서 문형 찾기: 닮은 말을 잘못 고르지 않는다', () => {
  const found = (text) => PATTERNS.filter(([, re]) => re.test(text)).map(([front]) => front);
  assert.ok(found('一緒に行こう').includes('〜(よ)うと思います'));
  assert.ok(!found('そんな日もあるだろう').includes('〜(よ)うと思います'));
  assert.ok(!found('もう一度ありがとう').includes('〜(よ)うと思います'));
  assert.ok(found('会いたいけど').includes('〜たいです'));
});

test('유튜브 주소에서 영상 번호를 꺼내고 다른 주소는 거절한다', () => {
  for (const url of ['https://youtu.be/abcdefghijk?t=3', 'https://www.youtube.com/watch?v=abcdefghijk&list=x', 'https://m.youtube.com/shorts/abcdefghijk']) assert.equal(videoIdOf(url), 'abcdefghijk');
  for (const url of ['https://evil.example/watch?v=abcdefghijk', 'javascript:alert(1)', 'https://youtu.be/<script>', '아무 말']) assert.equal(videoIdOf(url), null);
  assert.equal(videoIdOf(''), '');
});

test('목표 날짜: 남은 양을 남은 날로 나누고, 밀리면 저절로 다시 나눈다', () => {
  const steps = (done) => Array.from({ length: 20 }, (_, i) => ({ minutes: 10, clearedAt: i < done ? new Date('2026-01-01T03:00:00Z') : null }));
  assert.deepEqual([pace(steps(0), '2026-01-10', '2026-01-01').goal, pace(steps(0), '2026-01-10', '2026-01-01').daysLeft], [2, 10]);
  assert.equal(pace(steps(0), '2026-01-10', '2026-01-06').goal, 4);
  const today = pace(steps(2), '2026-01-10', '2026-01-01');
  assert.deepEqual([today.goal, today.doneToday], [2, 2]);
  const tight = pace(steps(0), '2026-01-02', '2026-01-01');
  assert.ok(tight.heavy);
  assert.equal(tight.suggested, '2026-01-05');
  assert.ok(pace(steps(0), '2026-01-01', '2026-01-03').late);
});

test.after(() => require('../src/config/db').pool.end());

test('읽기 달기: 한자 위에만 붙는다', () => {
  assert.equal(furigana('思い出す', 'おもいだす'), '{思/おも}い{出/だ}す');
  assert.equal(furigana('食べ物', 'たべもの'), '{食/た}べ{物/もの}');
  assert.equal(furigana('今日', 'きょう'), '{今日/きょう}');
  assert.equal(furigana('ひと', 'ひと'), 'ひと');
});

test('가사 나누기: 한글 줄은 해석으로 붙고, 괄호 속 읽기를 따른다', () => {
  assert.deepEqual(lyrics.parse('空が\n하늘이\n\n夢を\n유메오\n꿈을\nLa la'), [
    { jp: '空が', ko: '하늘이', gap: false }, { jp: '夢を', ko: '꿈을', gap: true }, { jp: 'La la', ko: '', gap: false }]);
  assert.deepEqual(lyrics.takeReadings('その運命(さだめ)を'), { text: 'その運命を', given: [{ at: 2, word: '運命', reading: 'さだめ' }] });
});

test('흔히 틀리는 읽기만 바로잡고, 다른 말에 섞인 글자는 건드리지 않는다', async () => {
  const dict = await lyrics.dictionary();
  const read = async (jp) => (await lyrics.analyzeLine({ jp }, dict)).chunks.map((c) => c.mark ?? c.text).join('').replace(/⟦\w+:|⟧/g, '');
  for (const [jp, marked] of [
    ['二人だけ', '{二人/ふたり}だけ'], ['君の側に', '{君/きみ}の{側/そば}に'], ['右の側に', '{右/みぎ}の{側/がわ}に'],
    ['一人暮らし', '{一人暮/ひとりぐ}らし'], ['二人組', '{二人組/ふたりぐみ}'], ['如何ですか', '{如何/いかが}ですか'], ['その間(あいだ)に', 'その{間/あいだ}に'],
  ]) assert.equal(await read(jp), marked, jp);
});

test('한자 도장: 모든 한자가 한 단에만 들어가고 단어나 문장이 있다', () => {
  const chars = kanjibook.steps.flatMap((s) => s.chars);
  assert.equal(chars.length, 2136);
  assert.equal(new Set(chars).size, 2136);
  for (const c of chars) {
    const { kun, on, special, sentences } = kanjibook.pageOf(c);
    assert.ok(sentences.length, `${c} 문장`);
    assert.ok(kun.length + on.length + special.length, `${c} 단어`);
  }
});

test('한눈 문법: 네 칸이 활용 규칙과 같고 문제의 정답은 하나다', () => {
  const go = easy.words.find((w) => w.front === '行く');
  assert.deepEqual(go.plain, ['{行/い}⟦く⟧', '{行/い}⟦かない⟧', '{行/い}⟦った⟧', '{行/い}⟦かなかった⟧']);
  for (const name of ['tense', 'all', ...easy.groups.map((g) => g.slug)]) {
    for (const q of easy.questions(name, 60)) { assert.equal(q.choices.length, 4, q.prompt); assert.equal(new Set(q.choices).size, 4, q.prompt); }
  }
});

test('배우기: 모든 문형에 뜻과 예문이 있고 일본어마다 한글 발음이 붙는다', () => {
  for (const item of loadCore().items.filter((i) => ['grammar', 'usage'].includes(i.type))) {
    const p = study.pattern(item);
    assert.ok(p.meaning && p.explain && p.example.jp && p.cells.length >= 2, item.front);
    for (const line of [p.example, ...p.cells, ...p.words]) { assert.match(line.sound, /[가-힣]/, `${item.front} ${line.jp}`); assert.doesNotMatch(line.sound, /[ぁ-んァ-ヶ一-龯]/, line.jp); }
  }
});

test('배우기: 모든 한자에 훈과 음, 단어, 문장이 있고 단어마다 한글 발음이 붙는다', () => {
  for (const item of loadCore().items.filter((i) => i.type === 'kanji')) {
    const k = study.kanji(item);
    assert.ok(k.names.length && k.names.every((n) => n.hun && n.eum) && k.count && k.sentences.length, item.front);
    for (const w of [...k.on, ...k.kun].flatMap((r) => r.words).concat(k.others)) assert.match(w.sound, /^[가-힣ー\s,./~]+$/, w.front);
  }
});

test('문법 설명과 문형: 일본어마다 한글 발음이 있고, 색을 지우면 원래 문장이 된다', () => {
  const { runsOf } = require('../src/shared/paint');
  const kanji = /[一-龯々]/;
  const bare = [];
  const check = (text) => runsOf(text || '').forEach((run) => { const said = study.talk(run); if (!said.includes('|') || kanji.test(said.split('|')[1])) bare.push(run); });
  for (const t of loadTopics()) [t.title, t.intro, ...t.points, ...t.mistakes.map((m) => m.why), ...t.compare.map((c) => c.note)].forEach(check);
  for (const item of loadCore().items.filter((i) => ['grammar', 'usage'].includes(i.type))) {
    const p = study.pattern(item);
    check(p.explain); check(p.form);
    for (const line of [p.example, ...p.cells]) {
      assert.equal(Ruby.toPlain(line.mark), Ruby.toPlain(line.jp), `${item.front}: ${line.mark}`);
      assert.ok(line.sound && !kanji.test(line.sound), `${item.front}: 발음이 없는 문장 ${line.jp}`);
    }
  }
  assert.deepEqual([...new Set(bare)], []);
});

test('바뀐 부분의 색: 부정은 neg, 과거는 past, 틀린 곳과 고친 곳은 따로 칠한다', () => {
  const { bent } = study;
  const { diff } = require('../src/shared/paint');
  assert.equal(bent('{飲/の}む', '{飲/の}まない', 'nai'), '{飲/の}⟦neg:まない⟧');
  assert.equal(bent('{飲/の}む', '{飲/の}んだ', 'ta'), '{飲/の}⟦past:んだ⟧');
  assert.equal(bent('{飲/の}む', '{飲/の}んで', 'te'), '{飲/の}⟦turn:んで⟧');
  assert.equal(bent('{乗/の}り{換/か}える', '{乗り換/のりか}えて', 'te'), '{乗り換/のりか}え⟦turn:て⟧');
  assert.equal(bent('{来/く}る', '{来/こ}ない', 'nai'), '⟦neg:{来/こ}ない⟧');
  assert.match(Ruby.toHtml('⟦neg:ない⟧'), /class="hl-neg"/);
  const [wrong, right] = diff('{高/たか}いじゃない', '{高/たか}くない');
  assert.ok(wrong.includes('⟦bad:') && right.includes('⟦good:'));
  assert.equal(Ruby.toPlain(right), '高くない');
});

test('JLPT 자료: 급수마다 영역이 채워져 있고, 보기가 겹치지 않으며, 모든 글에 읽기와 발음이 있다', () => {
  const jlpt = require('../src/services/jlpt');
  const table = require('../data/core/jlpt.json');
  const kanji = /[一-龯]/;
  for (const level of [5, 4, 3, 2, 1]) {
    assert.ok(jlpt.POOL.reading.filter((r) => r.level === level).length >= 6);
    assert.ok(jlpt.POOL.listening.filter((l) => l.level === level).length >= 10);
  }
  const made = [...jlpt.POOL.reading.flatMap(jlpt.readingQuestions), ...jlpt.POOL.listening.flatMap(jlpt.listeningQuestions)];
  for (const q of made) {
    assert.equal(new Set(q.choices).size, q.choices.length, q.kind);
    assert.ok(q.answer >= 0 && q.explain.body, q.kind);
    for (const [jp, sound] of q.passage || []) assert.ok(sound && !kanji.test(sound), jp);
    for (const line of q.script || []) assert.ok(line.count || line.sound, line.jp);
  }
  for (const [text, [ruby, sound]] of Object.entries(table)) {
    assert.equal(Ruby.toPlain(ruby).replace(/\s/g, ''), text.replace(/\s/g, ''));
    assert.ok(!kanji.test(ruby.replace(/\{[^{}]+\}/g, '')) && !kanji.test(sound), text);
  }
});

test('즉시 응답: 들려주는 순서와 보기 번호가 맞는다', () => {
  const { POOL, listeningQuestions } = require('../src/services/jlpt');
  for (const l of POOL.listening.filter((x) => x.kind === '즉시 응답')) {
    const [q] = listeningQuestions(l);
    const spoken = q.script.slice(l.lines.length).filter((s) => !s.count);
    assert.equal(spoken[q.answer].jp, q.right);
  }
});

test('시험 한자는 급수마다 겹치지 않고 그 급수의 한자에서 고른다', () => {
  const { hotOf, setOf, setCount } = require('../src/services/hotkanji');
  const { steps } = require('../src/services/kanjibook');
  for (const [level, count] of [[5, 60], [4, 100], [3, 120], [2, 120], [1, 160]]) {
    const chars = hotOf(level).map((k) => k.char);
    const all = steps.filter((s) => s.level === level).flatMap((s) => s.chars);
    assert.equal(new Set(chars).size, count);
    assert.ok(chars.every((c) => all.includes(c)));
    assert.equal(setOf(level, setCount(level)).length, 4);
    assert.ok(hotOf(level).every((k) => k.words > 0));
  }
  assert.deepEqual(setOf(5, 0), []);
});

test('DB가 준비되지 않으면 무엇을 해야 하는지 알려 준다', () => {
  const { explain } = require('../src/config/check');
  assert.match(explain({ code: 'ER_ACCESS_DENIED_ERROR' }), /DB_PASSWORD/);
  assert.match(explain({ code: 'ER_NO_SUCH_TABLE' }), /npm run db:setup/);
  assert.match(explain({ errors: [{ code: 'ECONNREFUSED' }] }), /MySQL이 켜져 있는지/);
  assert.equal(explain(new Error('다른 오류')), null);
});

test('화면을 보낸 뒤에 난 오류로 서버가 꺼지지 않는다', () => {
  const { errorHandler } = require('../src/middleware/errors');
  const log = console.error; console.error = () => {};
  let cut = 0;
  const sent = (ended) => ({ headersSent: true, writableEnded: ended, destroy: () => { cut += 1; }, status: () => assert.fail('이미 보낸 화면에 또 답했다') });
  try {
    errorHandler(new Error('세션 저장 실패'), { originalUrl: '/' }, sent(true)); assert.equal(cut, 0);
    errorHandler(new Error('도중에 난 오류'), { originalUrl: '/' }, sent(false)); assert.equal(cut, 1);
  } finally { console.error = log; }
});

test('켜진 뒤 DB가 끊기면 DB에 연결하지 못했다고 알린다', (t) => {
  const { errorHandler } = require('../src/middleware/errors');
  t.mock.method(console, 'error', () => {});
  const say = (code) => { let said; errorHandler(Object.assign(new Error('x'), { code }), { originalUrl: '/api/quiz' }, { status: () => ({ json: (b) => { said = b.error; } }) }); return said; };
  for (const code of ['ECONNREFUSED', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'ER_CON_COUNT_ERROR']) assert.match(say(code), /DB에 연결하지 못했어요/, code);
  assert.match(say('ER_NO_SUCH_TABLE'), /서버에서 문제가/);
});

test('.env를 읽지 못하면 까닭에 맞게 알려 주고, 다른 폴더에서 켜도 앱의 .env를 읽는다', () => {
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const { spawnSync } = require('child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nihongo-'));
  const { SESSION_SECRET, PORT, ...rest } = process.env; // eslint-disable-line no-unused-vars
  const run = () => spawnSync(process.execPath, ['-e', `console.log(require(${JSON.stringify(path.join(root, 'src/config/env.js'))}).port)`],
    { cwd: os.tmpdir(), encoding: 'utf8', env: { ...rest, NODE_PATH: path.join(__dirname, '../node_modules') } });
  const pack = (dependencies) => fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies }));
  const file = path.join(root, '.env'); const good = 'SESSION_SECRET=abc\r\nPORT=3210\r\n';
  try {
    fs.mkdirSync(path.join(root, 'src/config'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '../src/config/env.js'), path.join(root, 'src/config/env.js'));
    pack({ express: '5' }); assert.match(run().stderr, /npm install/);
    pack({}); assert.match(run().stderr, /\.env\.example을 복사해/);
    fs.writeFileSync(`${file}.txt`, good); assert.match(run().stderr, /\.env\.txt로 되어 있어요/);
    fs.writeFileSync(file, `\ufeff${good}`, 'utf16le'); assert.match(run().stderr, /UTF-16/);
    fs.writeFileSync(file, `\ufeff${good}`); assert.equal(run().stdout.trim(), '3210');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('소리나 표기가 같은 단어 때문에 정답이 둘이 되지 않고, 읽기가 없는 개인 단어도 문제가 된다', () => {
  const words = loadCore().items.filter((i) => i.type === 'word').map((x, i) => ({ ...x, id: i + 1 }));
  for (const it of words.filter((w) => ['つく', 'うつる', 'ぬし'].includes(w.reading))) {
    for (let n = 0; n < 60; n += 1) {
      const heard = makeQuestion(it, words, { kinds: ['listen'], tts: true });
      const same = words.filter((w) => w.reading === it.reading && w.id !== it.id);
      assert.ok(heard.choices.every((c, i) => i === heard.answer || !same.some((w) => overlaps(w.meaning, c))), it.front);
      const read = makeQuestion(it, words, { kinds: ['reading'] });
      assert.ok(!read || read.choices.every((c, i) => i === read.answer || !words.some((w) => w.front === it.front && w.reading === c)), it.front);
    }
  }
  const own = { ...words[0], id: 0, front: '推し活', reading: '', meaning: '덕질' };
  assert.equal(makeQuestion(own, words, { kinds: ['listen'], tts: true }).audio, '推し活');
  for (let n = 0; n < 40; n += 1) assert.notEqual(makeQuestion(own, words, { tts: true }).kind, 'reading');
});
