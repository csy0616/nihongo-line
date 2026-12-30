/* 두더지 잡기 */
Games.mole = (root, cards) => {
  const { el } = App;
  const HOLES = 9;
  const sentence = ['grammar', 'usage'].includes(cards[0].type);
  const queue = App.shuffle(cards);
  const total = Math.min(queue.length, 20);
  let n = 0; let timer; let locked = false;
  Play.setHearts(3); Play.hud('0점');
  const sign = el('div', { class: 'mole-sign' });
  const bar = el('div', { class: 'time-bar' }, el('i'));
  const holes = Array.from({ length: HOLES }, () => el('div', { class: 'hole' }));
  root.append(sign, bar, el('div', { class: 'mole-field' }, ...holes));
  Play.whenOver(() => clearTimeout(timer));

  function next() {
    clearTimeout(timer);
    if (Play.isOver()) return;
    if (n >= total) { Play.finish(true); return; }
    const card = queue[n]; n += 1; locked = false;
    const right = sentence ? card.answer : card.front;
    const wrongs = sentence ? card.wrongs.slice(0, 3) : App.shuffle(cards.filter((c) => c.id !== card.id && c.answer !== card.answer)).slice(0, 4).map((c) => c.front);
    sign.replaceChildren(card.pic && !sentence ? App.pic(card.pic) : '', el('strong', { lang: sentence ? 'ja' : 'ko', ruby: sentence ? card.front : card.answer }), sentence ? el('small', {}, card.sub) : '');
    holes.forEach((h) => h.replaceChildren());
    const spots = App.shuffle(holes);
    App.shuffle([right, ...wrongs]).forEach((text, i) => {
      const b = el('button', { type: 'button', class: 'mole', lang: 'ja', style: `animation-delay:${i * 70}ms` }, App.pic('hamster'), el('span', { ruby: text }));
      b.addEventListener('click', () => {
        if (locked || Play.isOver()) return;
        if (text === right) { locked = true; b.classList.add('is-bonk'); Play.pop('+1', b); Play.hit(card); App.say(card.speech); setTimeout(next, 550); return; }
        b.disabled = true; b.classList.add('is-no'); Play.miss(card);
      });
      spots[i].append(b);
    });
    const ms = Math.max(3500, (sentence ? 14000 : 8000) - n * 150);
    const fill = bar.firstChild;
    fill.style.animation = 'none'; void fill.offsetWidth; fill.style.animation = `drain ${ms}ms linear forwards`;
    timer = setTimeout(() => {
      if (locked) return;
      locked = true;
      spots.flatMap((h) => [...h.children]).find((b) => b.textContent === el('span', { ruby: right }).textContent)?.classList.add('is-answer');
      Play.miss(card);
      if (!Play.isOver()) setTimeout(next, 1100);
    }, ms);
  }
  next();
};
