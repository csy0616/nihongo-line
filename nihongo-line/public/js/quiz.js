/* 퀴즈 화면. 채점은 서버가 하고, 여기서는 보여 주기만 한다. */
(() => {
  const { strokes = {}, ...options } = App.data();
  const { el } = App;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  let quiz; let queue; let solved = 0; let busy = false; let onKey = null; let timer = null; let ended = false;
  const shown = new Set(); // 이미 보여 준 한자 카드

  document.addEventListener('keydown', (e) => { if (onKey && !e.repeat && !e.ctrlKey && !e.metaKey) onKey(e); });

  function progress() {
    const p = Math.round((solved / quiz.questions.length) * 100);
    $('track').style.setProperty('--p', p);
    $('track').setAttribute('aria-valuenow', p);
  }
  function showCombo(n) {
    $('combo').hidden = n < 2;
    $('combo').textContent = `${n}연속!`;
  }

  async function start() {
    try {
      quiz = await App.post('/api/quiz', { ...options, tts: await App.voiceReady });
    } catch (err) { stage.replaceChildren(App.alertBox(err.message)); return; }
    queue = quiz.questions.map((q, i) => i);
    if (quiz.seconds) { $('track').hidden = true; startTimer(); }
    if (quiz.limit) startTimer();
    next();
  }
  function startTimer() {
    const end = Date.now() + (quiz.seconds || quiz.limit) * 1000;
    $('timer').hidden = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $('timer').textContent = quiz.limit ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `${left}초`;
      if (quiz.limit && left <= 300) $('timer').classList.add('is-short');
      if (left === 0) finish();
    };
    tick();
    timer = setInterval(tick, 200);
  }

  /** 새 한자가 처음 나오는 문제 앞에서 카드를 먼저 보여 준다. */
  async function intro(char) {
    onKey = null;
    const drawn = document.getElementById(`card-${char}`)?.content.cloneNode(true) || await window.cardOf?.(char);
    if (!drawn) { next(); return; }
    const card = el('div', { class: 'kanji-study' });
    card.append(drawn);
    const player = strokes[char] ? StrokeView.player(char, strokes[char]) : null;
    const all = quiz.questions.filter((q) => q.intro).map((q) => q.intro);
    const go = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => { player?.stop(); next(); } }, '외웠어요, 바로 풀기');
    stage.replaceChildren(el('section', { class: 'lesson-card', 'aria-label': `새 한자 ${char}` },
      el('p', { class: 'lesson-count' }, `새 한자 ${all.indexOf(char) + 1}/${all.length}`),
      el('div', { class: 'learn-strokes' }, player ? player.node : el('strong', { class: 'char-big', lang: 'ja' }, char), player ? el('button', { type: 'button', class: 'btn btn-light btn-sm', onclick: () => player.play() }, '획순 다시 보기') : null),
      card), el('div', { class: 'quiz-foot' }, go));
    player?.play();
    window.scrollTo(0, 0);
    go.focus({ preventScroll: true });
  }

  /** 독해 글. 연습에서는 한글 발음도 함께 보여 준다. */
  const passageOf = (lines, topic) => el('article', { class: 'passage', lang: 'ja' }, topic ? el('small', { lang: 'ko' }, topic) : null,
    ...lines.map(([jp, sound]) => el('div', {}, el('p', { ruby: jp }), sound ? el('span', { class: 'ko-sound', lang: 'ko' }, sound) : null)));
  const NAME = { 男: '남', 女: '여' };
  const scriptOf = (lines) => el('ol', { class: 'script' }, ...lines.map((l) => el('li', {}, el('b', {}, NAME[l.who] || ''),
    el('button', { type: 'button', class: 'say', lang: 'ja', 'data-say': l.jp, ruby: l.count ? `${l.jp}番` : l.jp }), l.sound ? el('span', { class: 'ko-sound' }, l.sound) : null)));
  /** 청해 듣기 단추. 모의시험에서는 실제 시험처럼 한 번만 들려주고, 음성이 없는 브라우저에서는 대본을 글로 보여 준다. */
  function listenBox(q) {
    const box = el('div', { class: 'listen' });
    const once = quiz.mode === 'exam';
    const rate = /:[12]:/.test(options.source) ? 1 : 0.88;
    const note = el('small', { role: 'status' }, once ? '한 번만 들려줘요. 보기를 먼저 읽어 두세요.' : '몇 번이든 다시 들을 수 있어요.');
    const play = el('button', { type: 'button', class: 'btn btn-primary btn-lg', id: 'listen', onclick: () => {
      play.disabled = true; play.textContent = '듣는 중';
      App.sayScript(q.script, { rate, onend: () => { if (!once) { play.disabled = false; play.textContent = '다시 듣기'; } else play.textContent = '다 들었어요'; } });
    } }, '듣기 시작');
    box.append(play, note);
    App.voiceReady.then((ok) => { if (!ok) box.replaceChildren(el('small', {}, '이 브라우저에는 일본어 음성이 없어서 글로 보여 드려요.'), scriptOf(q.script)); });
    return box;
  }

  function next() {
    App.hush();
    if (ended) return;
    if (!queue.length) { finish(); return; }
    App.settle(stage);
    const index = queue[0];
    const q = quiz.questions[index];
    if (q.intro && !shown.has(q.intro)) { shown.add(q.intro); intro(q.intro); return; }
    const text = q.listen || !q.prompt ? null : el('div', {
      class: `prompt-text ${q.big ? 'is-big' : ''} ${Ruby.toPlain(q.prompt).length > 3 ? 'is-wide' : ''}`, lang: q.lang, ruby: q.prompt,
    });
    const sound = q.audio ? el('button', { type: 'button', class: 'btn btn-light btn-sm', onclick: () => App.say(q.audio) }, q.listen ? '다시 듣기' : '소리 듣기') : null;
    const box = el('div', { class: `prompt ${q.passage || q.script ? 'is-long' : ''}` }, el('p', { class: 'ask', lang: q.askLang, ruby: q.ask }), q.passage ? passageOf(q.passage, q.topic) : null, q.script ? listenBox(q) : null, q.pic ? App.pic(q.pic, 'prompt-pic') : null, text, q.said ? el('p', { class: 'ko-sound', lang: 'ko' }, q.said) : null,
      q.sub ? el('div', { class: 'prompt-sub' }, q.sub) : null, sound);
    // 시간이나 점수를 재는 퀴즈가 아니면 모르는 문제를 바로 노트에 담고 답을 볼 수 있다
    const pass = quiz.seconds || quiz.mode === 'test' ? null : el('button', { type: 'button', class: 'btn btn-link quiz-pass', id: 'pass', onclick: () => submit(index, null) }, quiz.mode === 'exam' ? '모르겠어요, 넘어가기' : '모르겠어요');
    if (quiz.mode === 'exam') stage.dataset.section = q.section;
    stage.replaceChildren(box, ...(q.input === 'order' ? orderInput(index, q) : choiceInput(index, q)), ...(pass ? [pass] : []));
    window.scrollTo(0, 0);
    if (q.audio && !quiz.seconds) App.say(q.audio);
    App.voiceReady.then((ok) => { if (!ok && sound) sound.hidden = true; });
  }

  function choiceInput(index, q) {
    const buttons = q.choices.map((c, i) => el('button', {
      type: 'button', class: 'answer', lang: q.choiceLang, 'data-i': i, onclick: () => submit(index, i),
    }, el('span', { ruby: c }), q.sounds?.[i] ? el('span', { class: 'ko-sound', lang: 'ko' }, q.sounds[i]) : null));
    onKey = (e) => { const n = Number(e.key); if (n >= 1 && n <= buttons.length) buttons[n - 1].click(); };
    return [el('div', { class: 'answers' }, ...buttons)];
  }

  function orderInput(index, q) {
    const picked = [];
    const slots = el('div', { class: 'slots', 'aria-label': '만든 문장', 'aria-live': 'polite' });
    const tile = (i, onclick) => el('button', { type: 'button', class: 'tile', lang: 'ja', onclick }, el('span', { ruby: q.choices[i] }), q.sounds?.[i] ? el('span', { class: 'ko-sound', lang: 'ko' }, q.sounds[i]) : null);
    const tiles = q.choices.map((_, i) => tile(i, () => { picked.push(i); paint(); }));
    const check = el('button', {
      type: 'button', class: 'btn btn-primary btn-lg', id: 'check', disabled: true, onclick: () => submit(index, [...picked]),
    }, '정답 확인');
    function paint() {
      slots.replaceChildren(...picked.map((i, at) => tile(i, () => { picked.splice(at, 1); paint(); })));
      tiles.forEach((t, i) => { t.disabled = picked.includes(i); });
      check.disabled = picked.length !== q.choices.length;
    }
    onKey = (e) => { if (e.key === 'Backspace' && picked.length) { picked.pop(); paint(); } };
    return [slots, el('div', { class: 'tiles' }, ...tiles), check];
  }

  /** 답을 보여 준 뒤에는 더 고를 수 없게 하고 맞은 답과 고른 답을 칠한다. */
  function reveal(r, answer) {
    stage.querySelectorAll('.answer').forEach((b) => {
      b.disabled = true;
      if (Number(b.dataset.i) === r.answer) b.classList.add('is-right');
      else if (Number(b.dataset.i) === answer) b.classList.add('is-wrong');
    });
    stage.querySelectorAll('.tile').forEach((b) => { b.disabled = true; });
    $('check')?.remove(); $('pass')?.remove();
  }

  /** 정답 아래에 붙는 단추: 이해 안 되는 문제 담기, 즐겨찾기 */
  function keepTools(index, note) {
    const ask = el('button', { type: 'button', class: 'keep-ask', 'aria-pressed': String(note.unsure) });
    const paint = () => { ask.textContent = ask.getAttribute('aria-pressed') === 'true' ? '모르는 문제에 담았어요' : '이해 안 돼요, 담아 두기'; };
    paint();
    ask.addEventListener('click', async () => {
      const on = ask.getAttribute('aria-pressed') !== 'true';
      ask.setAttribute('aria-pressed', on); paint();
      try { await App.post('/api/notes', { quizId: quiz.id, index, on }); } catch { ask.setAttribute('aria-pressed', !on); paint(); }
    });
    return el('div', { class: 'keep' }, ask, note.itemId ? App.star(note.itemId, note.starred) : null);
  }

  async function submit(index, answer) {
    if (busy || ended) return;
    busy = true;
    stage.querySelector('[role=alert]')?.remove(); // 앞서 보내지 못했다는 안내
    let r;
    try {
      r = await App.post(`/api/quiz/${quiz.id}/answers`, { index, answer });
    } catch (err) {
      busy = false;
      if (ended) return;
      if (quiz.limit && err.status === 409) { finish(); return; }
      const box = el('p', { class: 'alert alert-danger mt-3', role: 'alert' }, err.message);
      stage.append(box); box.scrollIntoView({ block: 'nearest' }); // 작은 휴대폰에서는 화면 아래에 생긴다
      return;
    }
    busy = false;
    if (ended) return;
    queue.shift();
    if (r.recorded) { solved += 1; progress(); next(); return; } // 실력 측정: 정답은 마지막에

    reveal(r, answer);
    App.chime(r.correct ? 'right' : 'wrong');
    showCombo(r.combo);
    if (r.correct) solved += 1; else if (!quiz.seconds) queue.push(index);
    progress();
    if (quiz.seconds) { onKey = null; setTimeout(next, r.correct ? 150 : 700); return; }

    const go = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: next }, queue.length ? '계속하기' : '결과 보기');
    stage.append(el('div', { class: `feedback ${r.correct ? '' : 'is-wrong'}`, role: 'status' },
      App.nori(r.correct ? (r.combo >= 5 ? 'wow' : 'happy') : 'sad'),
      el('div', {},
        el('span', {}, r.correct ? `${r.combo >= 5 ? '대단해요!' : '맞았어요!'}${r.xp ? ` +${r.xp} XP` : ''}` : answer === null ? '괜찮아요, 답을 보고 다시 풀어 봐요' : '괜찮아요, 조금 뒤에 다시 나와요'),
        el('p', { class: 'feedback-title', ruby: r.explain.title }),
        r.sound ? el('p', { class: 'ko-sound' }, r.sound) : null,
        r.explain.body ? el('p', { ruby: r.explain.body }) : null,
        r.explain.script ? el('details', { class: 'more' }, el('summary', {}, '들은 말 보기'), scriptOf(r.explain.script)) : null,
        r.explain.ko ? el('details', { class: 'more' }, el('summary', {}, '우리말로 보기'), el('p', {}, r.explain.ko)) : null,
        r.note ? keepTools(index, r.note) : null),
      go));
    App.hush();
    if (!r.explain.script) App.say(r.speech);
    onKey = null;
    go.focus({ preventScroll: true });
  }

  async function finish() {
    if (ended) return;
    ended = true;
    App.hush();
    clearInterval(timer);
    onKey = null;
    $('combo').hidden = true;
    let r;
    try { r = await App.post(`/api/quiz/${quiz.id}/finish`); } catch (err) {
      const box = App.alertBox(err.message);
      // 연결이 잠깐 끊긴 것이면 푼 답은 서버에 남아 있으니 결과만 다시 받는다
      if (!err.status || err.status >= 500) box.append(el('button', { type: 'button', class: 'btn btn-primary btn-lg', id: 'finish-again', onclick: (e) => { e.currentTarget.disabled = true; ended = false; finish(); } }, '결과 다시 받기'));
      stage.replaceChildren(box);
      return;
    }
    App.chime('clear');
    stage.replaceChildren(resultView(r));
    window.scrollTo(0, 0);
    if (r.exam ? r.exam.pass : r.correct / Math.max(r.total, 1) >= 0.7) App.confetti();
  }

  const TYPE = { kana: '가나', word: '단어', kanji: '한자', grammar: '문법', usage: '어법', proverb: '속담', phrase: '표현', reading: '독해', listening: '청해' };
  const DONE = { topic: '이 과를 통과했어요!', pack: '이 묶음을 통과했어요!', phrase: '표현을 익혔어요! 소리 내어 말해 보세요.', path: '새 한자를 배웠어요!', hot: '시험 한자를 익혔어요!', song: '이제 노래를 들어 보세요!', mysong: '이제 따라 불러 볼까요?', spartan: '오늘도 한자가 늘었어요!', notes: '모아 둔 문제를 다시 풀었어요!', jlpt: '이 영역 연습을 마쳤어요!' };
  const LIST = { topic: '과 보기', conj: '활용 연습실', song: '노래 보기', mysong: '노래 보기', book: '단어장', pack: '묶음 고르기', phrase: '표현 보기', path: '한자 길 보기', hot: '시험 한자 보기', drill: '연습 고르기', dojo: '한자 길 보기', char: '한자 보기', easy: '한눈 문법', notes: '복습 노트', jlpt: 'JLPT 준비 화면' };
  function titleOf(r, kind) {
    if (r.mode === 'lesson') return r.perfect ? '한 번에 전부 맞혔어요!' : '구간을 통과했어요!';
    if (r.mode === 'sprint') return r.previousBest !== null && r.correct > r.previousBest ? '최고 기록이에요!' : '시간 끝!';
    if (r.exam) return r.exam.pass ? '합격선을 넘었어요!' : '아직 합격선 아래예요';
    if (r.mode === 'test') return '실력 측정 결과';
    if (r.passed === null || r.passed === undefined) return (/^(my)?song:[^:]+:/.test(r.source) && '노래에 나오는 말을 익혔어요!') || DONE[kind] || '다 풀었어요!';
    if (!r.passed) return `아깝네요! ${r.need}개를 맞히면 통과예요`;
    return r.source.endsWith(':exam') ? '승급했어요!' : '관문을 통과했어요!';
  }
  /** 모의시험 성적표 */
  function examReport({ parts, sections, line }) {
    return el('div', { class: 'report' },
      el('p', {}, `합격선은 ${line}점이고, 영역마다 정해진 점수도 넘어야 해요.`),
      ...parts.map((p) => el('div', { class: `report-part ${p.score >= p.min ? '' : 'is-low'}` }, el('strong', {}, p.name), el('span', {}, `${p.score}/${p.max}점`),
        el('div', { class: 'subject-bar exam-bar', style: `--line:${(p.min / p.max) * 100}%` }, el('i', { class: 'mastered', style: `width:${(p.score / p.max) * 100}%` })), p.score < p.min ? el('small', {}, `${p.min}점을 넘어야 해요`) : null)),
      el('p', { class: 'report-small' }, sections.map((s) => `${s.label} ${s.correct}/${s.total}`).join(', ')));
  }
  function resultView(r) {
    const score = Math.round((r.correct / Math.max(r.total, 1)) * 100);
    const kind = r.source?.split(':')[0];
    const main = r.exam ? [String(r.exam.score), `/${r.exam.max}점`] : r.mode === 'test' ? [String(score), '점'] : [String(r.correct), r.mode === 'sprint' ? '개' : `/${r.total}`];
    const out = r.mode === 'lesson' ? ['역 보기', `/day/${r.day}`] : ['set', 'exam'].includes(r.mode) ? [LIST[kind] || '한자 도장', options.back]
      : ['sprint', 'build'].includes(r.mode) ? ['다른 게임 하기', '/games'] : r.mode === 'test' ? ['내 기록 보기', '/stats'] : ['노선도로 가기', '/home'];
    const again = el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => window.location.reload() }, '한 번 더');
    const side = [r.next?.href === out[1] ? null : el('a', { class: 'btn btn-light btn-lg', href: out[1] }, out[0])];
    return el('section', { class: 'result' },
      App.nori((r.exam ? r.exam.pass : r.correct / Math.max(r.total, 1) >= 0.7) ? 'wow' : 'happy'),
      el('h2', {}, titleOf(r, kind)),
      el('p', { class: 'result-main' }, main[0], el('small', {}, main[1])),
      el('div', { class: 'result-facts' },
        el('span', {}, '경험치 ', el('strong', {}, `+${r.xp}`)),
        el('span', {}, '최고 연속 정답 ', el('strong', {}, String(r.maxCombo))),
        ...(r.byType || []).map((t) => el('span', {}, `${TYPE[t.type]} `, el('strong', {}, `${t.correct}/${t.total}`)))),
      r.exam ? examReport(r.exam) : null,
      r.review.length ? el('h3', { class: 'h5' }, '틀린 문제 ', el('small', {}, '복습 노트에 담았어요')) : null,
      r.review.length ? el('ul', { class: 'result-list' }, ...r.review.map((x) => el('li', {},
        el('button', { type: 'button', class: 'say', 'data-say': x.speech, ruby: x.title }), x.body ? el('small', { ruby: x.body }) : null))) : null,
      el('div', { class: `result-actions ${r.next ? 'has-next' : ''}` },
        r.next ? el('a', { class: 'btn btn-primary btn-lg result-next', id: 'go-next', href: r.next.href }, r.next.label, el('small', {}, r.next.note)) : null,
        again, ...side, r.next || r.mode === 'test' ? null : el('a', { class: 'btn btn-primary btn-lg', href: '/home' }, '오늘의 출발로')));
  }

  start();
})();
