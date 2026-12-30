/* 카드 뒤집기 */
Games.memory = (root, cards) => {
  const { el } = App;
  const list = cards.slice(0, 6);
  const area = el('div', { class: 'memory-board' });
  const tries = new Map();
  let open = []; let left = list.length; let busy = false; let turns = 0;
  const tiles = App.shuffle(list.flatMap((c) => [{ c, side: 'jp' }, { c, side: 'ko' }]));
  Play.hud('0점');
  tiles.forEach((t) => {
    const b = el('button', { type: 'button', class: 'flip', 'aria-label': '뒤집힌 카드' }, el('span', { class: 'flip-back' }, App.pic('flower-playing-cards')),
      el('span', { class: `flip-front is-${t.side}`, lang: t.side === 'jp' ? 'ja' : null, ruby: t.side === 'jp' ? t.c.front : t.c.answer }));
    t.b = b;
    b.addEventListener('click', () => {
      if (busy || open.includes(t) || t.done) return;
      b.classList.add('is-open'); b.setAttribute('aria-label', t.side === 'jp' ? Ruby.toPlain(t.c.front) : t.c.answer);
      if (t.side === 'jp') App.say(t.c.speech); else App.chime('tap');
      open.push(t);
      if (open.length < 2) return;
      const [x, y] = open; open = []; turns += 1;
      if (x.c.id === y.c.id && x.side !== y.side) {
        x.done = true; y.done = true;
        [x, y].forEach((k) => k.b.classList.add('is-done'));
        Play.hit(x.c); left -= 1;
        if (!left) setTimeout(() => Play.finish(true), 700);
        return;
      }
      busy = true;
      // 처음 몇 번은 자리를 찾는 중이므로, 같은 카드를 네 번 넘게 헛짚었을 때만 틀린 것으로 본다
      [x, y].forEach((k) => { const n = (tries.get(k.c.id) || 0) + 1; tries.set(k.c.id, n); if (n > 4 && !Play.results.has(k.c.id)) Play.miss(k.c, { heart: false }); });
      setTimeout(() => { [x, y].forEach((k) => { k.b.classList.remove('is-open'); k.b.setAttribute('aria-label', '뒤집힌 카드'); }); busy = false; }, 950);
    });
    area.append(b);
  });
  root.append(area);
};
