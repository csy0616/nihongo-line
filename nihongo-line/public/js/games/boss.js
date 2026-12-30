/* 보스전 */
Games.boss = (root, cards) => {
  const { el } = App;
  const queue = App.shuffle(cards);
  const HP = Math.max(4, cards.length - 2);
  const LIMIT = ['grammar', 'usage'].includes(cards[0].type) ? 20000 : 10000;
  let hp = HP; let timer;
  Play.setHearts(3); Play.hud('0점');
  const life = el('i');
  const monster = el('div', { class: 'boss-monster' }, App.pic(Play.data.boss, 'boss-pic'));
  const hero = App.nori('happy');
  const bar = el('div', { class: 'time-bar' }, el('i'));
  const area = el('div');
  root.append(el('div', { class: 'boss-scene' }, el('div', { class: 'boss-life', role: 'img', 'aria-label': '보스 체력' }, life), monster, hero), bar, area);
  Play.whenOver(() => clearTimeout(timer));
  const flash = (node, name) => { node.classList.remove(name); void node.getBoundingClientRect(); node.classList.add(name); };
  function next() {
    if (Play.isOver()) return;
    if (!queue.length) queue.push(...App.shuffle(cards));
    const card = queue.shift();
    let answered = false;
    const resolve = (ok) => {
      if (answered || Play.isOver()) return;
      answered = true; clearTimeout(timer);
      bar.firstChild.style.animationPlayState = 'paused';
      if (ok) {
        hp -= 1; life.style.width = `${(hp / HP) * 100}%`;
        const combo = Play.hit(card); App.say(card.speech);
        hero.dataset.mood = 'wow'; flash(hero, 'is-attack'); flash(monster, 'is-hurt'); Play.pop(combo > 2 ? `${combo}연속!` : '팡!', monster);
        if (hp <= 0) { monster.classList.add('is-down'); setTimeout(() => Play.finish(true), 900); return; }
      } else {
        hero.dataset.mood = 'sad'; flash(monster, 'is-attack'); flash(hero, 'is-hurt');
        queue.push(card);
        Play.miss(card);
      }
      setTimeout(next, ok ? 650 : 1500);
    };
    const options = Play.choices(card, resolve);
    area.replaceChildren(Play.face(card), options);
    hero.dataset.mood = 'happy';
    const fill = bar.firstChild;
    fill.style.animation = 'none'; void fill.offsetWidth; fill.style.animation = `drain ${LIMIT}ms linear forwards`;
    timer = setTimeout(() => {
      options.querySelectorAll('button').forEach((b) => { b.disabled = true; if (b.textContent === el('span', { ruby: card.answer }).textContent) b.classList.add('is-right'); });
      resolve(false);
    }, LIMIT);
  }
  next();
};
