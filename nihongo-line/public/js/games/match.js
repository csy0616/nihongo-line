/* 짝 맞추기 */
Games.match = (root, cards) => {
  const { el } = App;
  const boards = [];
  for (let i = 0; i < cards.length; i += 6) boards.push(cards.slice(i, i + 6));
  if (boards.length > 1 && boards.at(-1).length < 3) boards.pop();
  const area = el('div', { class: 'match-board' });
  root.append(area);
  Play.hud('0점');
  let at = 0;
  function show() {
    const list = boards[at];
    let picked = null; let left = list.length;
    const make = (c, side) => {
      const b = el('button', { type: 'button', class: 'answer', lang: side === 'jp' ? 'ja' : null, ruby: side === 'jp' ? c.front : c.answer });
      b.addEventListener('click', () => {
        if (side === 'jp') App.say(c.speech);
        if (!picked || picked.side === side) { picked?.b.classList.remove('is-picked'); picked = { b, c, side }; b.classList.add('is-picked'); return; }
        const first = picked; picked = null;
        first.b.classList.remove('is-picked');
        if (first.c.id === c.id) {
          Play.hit(c);
          [first.b, b].forEach((x) => { x.classList.add('is-gone'); x.disabled = true; });
          left -= 1;
          if (!left) { at += 1; setTimeout(() => (at < boards.length ? show() : Play.finish(true)), 400); }
          return;
        }
        Play.miss(side === 'jp' ? c : first.c);
        [first.b, b].forEach((x) => { x.classList.add('is-miss'); setTimeout(() => x.classList.remove('is-miss'), 500); });
      });
      return b;
    };
    const jp = App.shuffle(list).map((c) => make(c, 'jp'));
    const ko = App.shuffle(list).map((c) => make(c, 'ko'));
    area.replaceChildren(...jp.flatMap((c, i) => [c, ko[i]]));
  }
  show();
};
