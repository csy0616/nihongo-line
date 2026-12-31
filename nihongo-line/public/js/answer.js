/* 대답 연습: 고르기, 순서 맞추기, 보고 말하기, 안 보고 말하기를 차례로 올라간다 */
(() => {
  const { questions, stages } = App.data();
  const { el } = App;
  const stage = document.getElementById('answer');
  const count = document.getElementById('count');
  const PARTS = ['바로 답하기', '한마디 더', '되묻기'];
  const MAX_TURNS = 24;
  const queue = questions.map((q) => ({ q, at: q.stage }));
  const reached = new Map(questions.map((q) => [q.id, q.stage]));
  let current = null; let turns = 0; let xp = 0; let sure = 0; let timer = null; let heardStop = null;

  const joined = (parts) => parts.map((p) => p.jp).join('');
  const partBlocks = (parts, { hide = false } = {}) => el('ol', { class: 'parts' }, ...parts.map((p, i) => el('li', { class: `part-${i + 1}` },
    el('small', {}, PARTS[i]), hide ? null : el('strong', { lang: 'ja', ruby: p.jp }), el('span', {}, p.ko))));
  const ask = (q) => el('div', { class: 'ask-bubble' }, App.nori('happy'), el('div', {},
    el('p', { class: 'ask-jp', lang: 'ja', ruby: q.jp }), el('p', { class: 'ask-ko' }, q.ko),
    el('button', { type: 'button', class: 'btn btn-light btn-sm', 'data-say': q.jp }, '질문 다시 듣기')));
  const steps = (n) => el('ol', { class: 'stage-dots', 'aria-label': `네 단계 중 ${n}단계` }, ...stages.map((s) => el('li', { class: s.n === n ? 'is-on' : s.n < n ? 'is-past' : '' }, s.name)));

  function next() {
    clearInterval(timer); heardStop?.();
    if (!queue.length || turns >= MAX_TURNS) { finish(); return; }
    turns += 1;
    App.settle(stage);
    const { q, at } = queue.shift();
    count.textContent = `${turns}번째`;
    const parts = q.answers[Math.floor(Math.random() * q.answers.length)];
    current = parts;
    stage.replaceChildren(steps(at), ask(q), ...[choose, order, readAloud, fromMemory][at - 1](q, parts, at));
    App.say(q.jp);
  }

  /** 결과를 저장하고 다음 단계로 이어 간다. */
  async function done(q, at, ok, extra) {
    let r = { stage: ok ? at + 1 : Math.max(1, at - 1), xp: 0, sure: ok && at === stages.length };
    let problem = null;
    try { r = await App.post('/api/answers', { id: q.id, stage: at, ok }); } catch (err) { problem = err.message; }
    xp += r.xp; if (r.sure) sure += 1;
    reached.set(q.id, r.stage);
    if (r.stage <= stages.length) queue.splice(Math.min(queue.length, 2 + Math.floor(Math.random() * 3)), 0, { q, at: r.stage });
    App.chime(ok ? 'right' : 'wrong');
    const go = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: next }, '다음 질문');
    stage.append(el('div', { class: `feedback ${ok ? '' : 'is-wrong'}`, role: 'status' }, App.nori(ok ? 'wow' : 'sad'), el('div', {},
      el('p', { class: 'feedback-title' }, ok ? (r.sure ? '이 질문은 이제 자신 있어요!' : `좋아요! 다음엔 "${stages[r.stage - 1]?.name}"로 나와요`) : '괜찮아요, 한 단계 쉽게 다시 나와요'),
      extra ? el('p', { ruby: extra }) : null, el('p', {}, q.tip), el('div', { class: 'speak-tools' }, el('button', { type: 'button', class: 'btn btn-light', 'data-say': joined(current) }, '대답 다시 듣기')), problem ? el('p', { role: 'alert' }, `기록하지 못했어요. ${problem}`) : null), go));
    go.focus(); go.scrollIntoView({ block: 'nearest' });
  }

  function choose(q, parts, at) {
    const options = App.shuffle([{ jp: joined(parts), ok: true }, ...q.wrongs.map((w) => ({ ...w, ok: false }))]);
    const buttons = options.map((o) => el('button', { type: 'button', class: 'answer', lang: 'ja', ruby: o.jp, onclick: () => {
      buttons.forEach((b, i) => { b.disabled = true; if (options[i].ok) b.classList.add('is-right'); else if (options[i] === o) b.classList.add('is-wrong'); });
      App.say(joined(parts));
      stage.append(partBlocks(parts));
      done(q, at, o.ok, o.ok ? null : o.why);
    } }));
    return [el('p', { class: 'ask' }, '자연스러운 대답은?'), el('div', { class: 'answers is-one' }, ...buttons)];
  }

  function order(q, parts, at) {
    const picked = [];
    const slots = el('ol', { class: 'parts is-slots' });
    const paint = () => slots.replaceChildren(...PARTS.map((name, i) => el('li', { class: `part-${i + 1}` }, el('small', {}, name), picked[i] ? el('strong', { lang: 'ja', ruby: picked[i].jp }) : el('span', {}, '여기에 들어갈 말은?'))));
    const buttons = App.shuffle(parts).map((p) => { const b = el('button', { type: 'button', class: 'answer', lang: 'ja', ruby: p.jp, onclick: () => {
      picked.push(p); b.disabled = true; paint();
      if (picked.length < parts.length) return;
      const ok = picked.every((x, i) => x === parts[i]);
      if (!ok) stage.append(partBlocks(parts));
      App.say(joined(parts));
      done(q, at, ok, ok ? null : '답을 먼저 짧게 말하고, 한마디를 붙인 다음 되물어요.');
    } }); return b; });
    paint();
    return [el('p', { class: 'ask' }, '답, 한마디 더, 되묻기 순서로 눌러 주세요'), slots, el('div', { class: 'answers is-one' }, ...buttons)];
  }

  function readAloud(q, parts, at) {
    return [el('p', { class: 'ask' }, '대답을 보면서 소리 내어 말해 보세요'), partBlocks(parts),
      el('div', { class: 'speak-tools' }, el('button', { type: 'button', class: 'btn btn-light', 'data-say': joined(parts) }, '먼저 들어 보기'), ...mic(q)), rate(q, at)];
  }

  function fromMemory(q, parts, at) {
    let left = 3;
    const clock = el('p', { class: 'count-down', 'aria-live': 'polite' }, `${left}`);
    const answerBox = el('div', { hidden: true }, partBlocks(parts));
    const reveal = el('button', { type: 'button', class: 'btn btn-light', onclick: () => { answerBox.hidden = false; reveal.remove(); App.say(joined(parts)); } }, '예시 대답 보기');
    timer = setInterval(() => { left -= 1; clock.textContent = left > 0 ? String(left) : '지금 말해요!'; if (left <= 0) { clearInterval(timer); App.chime('tap'); } }, 1000);
    return [el('p', { class: 'ask' }, '3초 안에 입을 떼 보세요. 내 이야기로 바꿔도 좋아요'), clock, partBlocks(parts, { hide: true }), el('div', { class: 'speak-tools' }, ...mic(q), reveal), answerBox, rate(q, at)];
  }

  function rate(q, at) {
    const box = el('div', { class: 'result-actions' },
      el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => { box.remove(); done(q, at, false); } }, '막혔어요'),
      el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => { box.remove(); done(q, at, true); } }, '자신 있게 말했어요'));
    return box;
  }

  /* 말한 것을 글로 보여 준다. 브라우저의 음성 인식을 쓰므로 되는 브라우저에서만 나온다 */
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const clean = (t) => Ruby.toPlain(t).replace(/[\s。、！？!?.,「」]/g, '');
  function likeness(a, b) {
    const row = new Array(b.length + 1).fill(0);
    for (const c of a) { let prev = 0; for (let j = 1; j <= b.length; j += 1) { const keep = row[j]; row[j] = c === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]); prev = keep; } }
    return (2 * row[b.length]) / Math.max(1, a.length + b.length);
  }
  function mic(q) {
    if (!Recognition) return [];
    const out = el('p', { class: 'heard-text', 'aria-live': 'polite' });
    const b = el('button', { type: 'button', class: 'btn btn-light', onclick: () => {
      heardStop?.();
      const r = new Recognition();
      r.lang = 'ja-JP'; r.interimResults = true;
      let text = '';
      b.textContent = '듣고 있어요'; out.textContent = '';
      window.speechSynthesis?.cancel();
      r.onresult = (e) => { text = [...e.results].map((x) => x[0].transcript).join(''); out.replaceChildren('이렇게 들렸어요: ', el('span', { lang: 'ja' }, text)); };
      r.onerror = (e) => { out.textContent = e.error === 'not-allowed' ? '마이크를 허용하면 말한 것이 글로 보여요.' : '잘 안 들렸어요. 한 번 더 말해 보세요.'; };
      r.onend = () => {
        heardStop = null; b.textContent = '다시 말하기';
        if (!text) return;
        const best = Math.max(...q.answers.flatMap((parts) => [joined(parts), parts[0].jp, parts[0].jp + parts[1].jp]).map((t) => likeness(clean(text), clean(t))));
        out.append(best >= 0.6 ? el('b', {}, ' 예시와 거의 같아요!') : el('b', {}, ' 예시와 달라도 뜻이 통하면 돼요.'));
      };
      heardStop = () => { r.onend = null; r.abort(); heardStop = null; };
      r.start();
    } }, '마이크로 말하기');
    return [b, out];
  }

  function finish() {
    clearInterval(timer);
    App.chime('clear');
    count.textContent = '';
    stage.replaceChildren(el('section', { class: 'result' }, App.nori('wow'), el('h2', {}, sure ? `${sure}개는 안 보고 대답했어요!` : '오늘도 입을 뗐어요!'),
      el('div', { class: 'result-facts' }, el('span', {}, '경험치 ', el('strong', {}, `+${xp}`))),
      el('ul', { class: 'result-list' }, ...questions.map((q) => el('li', {}, el('button', { type: 'button', class: 'say', lang: 'ja', 'data-say': q.jp, ruby: q.jp }), el('span', {}, stages[reached.get(q.id) - 1]?.name || '자신 있어요'), el('small', {}, q.ko)))),
      el('div', { class: 'result-actions' }, el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => window.location.reload() }, '한 번 더'), el('a', { class: 'btn btn-primary btn-lg', href: '/talk/answer' }, '대답 연습으로'))));
    if (sure) App.confetti();
  }
  window.addEventListener('pagehide', () => heardStop?.());
  App.voiceReady.then(next);
})();
