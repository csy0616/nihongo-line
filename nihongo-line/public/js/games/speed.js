/* 스피드 */
Games.speed = (root, cards) => {
  const { el } = App;
  const stage = Boolean(Play.data.stage);
  const seconds = ['grammar', 'usage'].includes(cards[0].type) ? 90 : stage ? 45 : 60;
  let queue = App.shuffle(cards); let n = 0;
  const end = Date.now() + seconds * 1000;
  const clock = el('p', { class: 'speed-clock' });
  const area = el('div');
  root.append(clock, area);
  Play.hud('0점');
  const timer = setInterval(() => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    clock.textContent = `${left}초`; clock.classList.toggle('is-hurry', left <= 10);
    if (!left) Play.finish(!stage || n >= cards.length * 0.6);
  }, 200);
  Play.whenOver(() => clearInterval(timer));
  function next() {
    if (Play.isOver()) return;
    if (!queue.length) { if (stage) { Play.finish(true); return; } queue = App.shuffle(cards); }
    const card = queue.pop();
    App.settle(area);
    area.replaceChildren(Play.face(card), Play.choices(card, (ok) => {
      n += 1;
      if (ok) Play.hit(card); else Play.miss(card, { heart: false });
      setTimeout(next, ok ? 180 : 900);
    }));
  }
  next();
};
