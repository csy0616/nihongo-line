/* 획순 따라 쓰기: 보기 → 따라 쓰기 → 안 보고 쓰기 → 훈음 맞히기 */
(() => {
  const { sheet, back } = App.data();
  const { el } = App;
  const { SIZE, toPoints, judge } = Strokes;
  const root = document.getElementById('trace');
  const REASON = { short: '획이 너무 짧아요. 끝까지 그어 보세요.', direction: '방향이 반대예요. 시작하는 쪽을 바꿔 보세요.', order: '순서가 달라요. 다른 획이 먼저예요.', place: '자리가 조금 달라요. 다시 그어 보세요.' };
  const STEPS = ['보기', '따라 쓰기', '안 보고 쓰기', '훈음 맞히기'];
  const done = [];
  let at = 0;
  let pen = false; // 펜을 쓰기 시작하면 화면에 닿은 손바닥은 획으로 보지 않는다

  function frame(step, item, ...children) {
    const p = ((at + step / STEPS.length) / sheet.length) * 100;
    document.getElementById('track').style.setProperty('--p', p);
    document.getElementById('count').textContent = `${at + 1}/${sheet.length}`;
    root.replaceChildren(
      el('ol', { class: 'trace-steps' }, ...STEPS.map((s, i) => el('li', { class: i === step ? 'is-on' : i < step ? 'is-past' : '', 'aria-current': i === step ? 'step' : null }, item.type === 'kana' && i === 3 ? '소리 맞히기' : s))),
      ...children.filter(Boolean));
  }
  const info = (item, showName = true) => el('div', { class: 'trace-info' },
    el('p', { class: 'trace-name' }, showName ? item.name : '무슨 글자였을까요?'),
    showName && (item.on || item.kun) ? el('p', { lang: 'ja' }, [item.on && `음 ${item.on}`, item.kun && `훈 ${item.kun}`].filter(Boolean).join('　')) : null,
    showName && item.hint ? el('p', { class: 'trace-hint' }, item.hint) : null);

  function watch() {
    const item = sheet[at];
    item.misses = 0;
    const view = StrokeView.player(item.char, item.strokes);
    frame(0, item, info(item), view.node, el('div', { class: 'trace-actions' },
      el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => view.play() }, '다시 보기'),
      el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => { view.stop(); write(true); } }, '따라 써 볼게요')));
    view.play();
    App.say(item.speech);
  }

  /** @param {boolean} guided 흐린 글자를 깔아 줄지 */
  function write(guided) {
    const item = sheet[at];
    const targets = item.strokes.map((d) => toPoints(d));
    const node = StrokeView.board(`${item.char} 쓰는 칸`);
    const guide = StrokeView.svg('g');
    const ink = StrokeView.svg('g');
    if (guided) item.strokes.forEach((d) => guide.append(StrokeView.line(d, 'guide')));
    const live = StrokeView.svg('polyline', { class: 'live', points: '' });
    node.append(guide, ink, live);
    node.classList.add('is-writing');
    const message = el('p', { class: 'trace-message', role: 'status' }, guided ? '흐린 선을 따라 첫 획부터 그어 보세요.' : `이제 안 보고 써 볼까요? 모두 ${targets.length}획이에요.`);
    let index = 0; let missesHere = 0; let points = null; let finger = null;

    function hint() {
      const p = StrokeView.line(item.strokes[index], 'hint');
      ink.append(p);
      StrokeView.draw(p, 600).then(() => StrokeView.wait(350)).then(() => p.remove());
    }
    const place = (e) => {
      const r = node.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
    };
    const drawLive = () => live.setAttribute('points', points.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' '));
    node.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'pen' && !pen) { pen = true; points = null; } // 먼저 닿은 손바닥이 그은 것은 버린다
      if (index >= targets.length || points || (pen && e.pointerType === 'touch')) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId); finger = e.pointerId;
      points = [place(e)]; drawLive();
    });
    node.addEventListener('pointermove', (e) => {
      if (!points || e.pointerId !== finger) return;
      for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) points.push(place(m));
      drawLive();
    });
    const release = (e) => {
      if (!points || e.pointerId !== finger) return;
      const mine = points; points = null;
      live.setAttribute('points', '');
      const r = judge(mine, targets, index);
      if (!r.ok) {
        missesHere += 1;
        if (!guided) item.misses += 1;
        message.textContent = REASON[r.reason]; message.classList.add('is-wrong');
        node.classList.remove('is-shake'); void node.getBoundingClientRect(); node.classList.add('is-shake');
        App.chime('wrong');
        if (missesHere >= 2) hint();
        return;
      }
      ink.append(StrokeView.line(item.strokes[index], 'ink'));
      index += 1; missesHere = 0;
      message.classList.remove('is-wrong');
      App.chime('tap');
      if (index < targets.length) { message.textContent = `좋아요! 다음은 ${index + 1}번째 획이에요.`; return; }
      message.textContent = '다 썼어요!';
      node.classList.add('is-complete');
      App.chime('right');
      setTimeout(() => { if (node.isConnected) (guided ? write(false) : ask()); }, 800); // 그 사이 다른 단계로 갔으면 그대로 둔다
    };
    node.addEventListener('pointerup', release);
    node.addEventListener('pointercancel', (e) => { if (e.pointerId !== finger) return; points = null; live.setAttribute('points', ''); });
    frame(guided ? 1 : 2, item, info(item), node, message, el('div', { class: 'trace-actions' },
      el('button', { type: 'button', class: 'btn btn-light', onclick: () => { if (index < targets.length) { if (!guided) item.misses += 1; hint(); } } }, '이번 획 힌트'),
      guided ? el('button', { type: 'button', class: 'btn btn-light', onclick: () => write(false) }, '바로 안 보고 쓰기') : el('button', { type: 'button', class: 'btn btn-light', onclick: watch }, '획순 다시 보기')));
  }

  function ask() {
    const item = sheet[at];
    const box = el('div', { class: 'answers' });
    let first = true; let named = true;
    item.choices.forEach((c) => box.append(el('button', { type: 'button', class: 'answer', onclick: async (e) => {
      const b = e.currentTarget;
      if (c !== item.name) { if (first) named = false; first = false; b.classList.add('is-wrong'); b.disabled = true; App.chime('wrong'); return; }
      box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      b.classList.add('is-right'); App.chime('right'); App.say(item.speech);
      let note = '';
      try {
        const r = await App.post('/api/writings', { itemId: item.id, misses: item.misses, named });
        note = r.xp ? `+${r.xp} XP` : '';
      } catch (err) { note = err.message; }
      done.push({ item, named });
      const go = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => { at += 1; if (at < sheet.length) watch(); else end(); } }, at + 1 < sheet.length ? '다음 글자' : '결과 보기');
      root.append(el('div', { class: 'feedback', role: 'status' }, App.nori(item.misses === 0 && named ? 'wow' : 'happy'), el('div', {},
        el('span', {}, `${item.misses === 0 ? '한 번도 안 틀렸어요!' : `쓰면서 ${item.misses}번 틀렸어요.`} ${note}`),
        el('p', { class: 'feedback-title' }, `${item.char}  ${item.name}`),
        item.ex ? el('p', {}, `${item.ex.word}(${item.ex.reading}) ${item.ex.meaning}`) : null), go));
      go.focus(); go.scrollIntoView({ block: 'nearest' });
    } }, c)));
    frame(3, item, el('p', { class: 'trace-big', lang: 'ja' }, item.char), box);
  }

  function end() {
    document.getElementById('track').style.setProperty('--p', 100);
    const perfect = done.filter((d) => d.item.misses === 0 && d.named).length;
    App.chime('clear'); App.confetti();
    root.replaceChildren(el('section', { class: 'result' }, App.nori('wow'), el('h2', {}, `${done.length}글자를 손으로 익혔어요!`),
      el('p', {}, perfect ? `그중 ${perfect}글자는 안 보고도 완벽했어요.` : '내일 한 번 더 쓰면 훨씬 오래 남아요.'),
      el('div', { class: 'trace-done', lang: 'ja' }, ...done.map((d) => el('span', { class: d.item.misses === 0 && d.named ? 'is-perfect' : '' }, d.item.char, el('small', {}, d.item.name)))),
      el('div', { class: 'result-actions' }, el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => window.location.reload() }, '한 번 더'),
        el('a', { class: 'btn btn-primary btn-lg', href: back }, '다른 글자 쓰기'))));
  }
  watch();
})();
