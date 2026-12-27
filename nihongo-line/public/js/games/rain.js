/* 글자 비 */
Games.rain = (root, cards, { typing = false }) => {
  const { el } = App;
  const stage = Boolean(Play.data.stage);
  // 로마자는 헵번식과 훈령식을 모두 받는다
  const ALIAS = { shi: ['si'], chi: ['ti'], tsu: ['tu'], fu: ['hu'], ji: ['zi', 'di'], zu: ['du'], n: ['nn'], o: ['wo'],
    sha: ['sya'], shu: ['syu'], sho: ['syo'], cha: ['tya'], chu: ['tyu'], cho: ['tyo'], ja: ['zya', 'jya'], ju: ['zyu', 'jyu'], jo: ['zyo', 'jyo'] };
  const field = el('div', { class: 'rain-field' });
  const controls = el('div', { class: 'rain-controls' });
  const input = typing ? el('input', { class: 'form-control form-control-lg text-center', 'aria-label': '로마자로 입력', placeholder: '예: ka', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) : null;
  if (input) controls.append(input);
  root.append(field, controls);
  let queue = App.shuffle(cards); let drops = []; let hits = 0; let wait = 0; let last = performance.now(); let frame;
  Play.setHearts(5); Play.hud('0점');
  const slow = cards[0].type === 'kana' ? 1 : 0.62; // 글자가 긴 문제는 천천히 떨어진다
  const speed = () => (34 + Math.min(hits, 60) * 1.1) * slow;
  const interval = () => Math.max(900, 2400 - hits * 28) / slow;

  function spawn() {
    if (!queue.length) { if (stage) return; queue = App.shuffle(cards); }
    const i = queue.findIndex((c) => !drops.some((d) => d.c.id === c.id || d.c.answer === c.answer));
    if (i < 0) return;
    const [c] = queue.splice(i, 1);
    const node = el('span', { class: 'drop', lang: 'ja', ruby: c.front });
    field.append(node);
    drops.push({ c, node, x: 10 + Math.random() * Math.max(0, field.clientWidth - node.offsetWidth - 20), y: -60 });
    target();
  }
  function target() {
    drops.forEach((d, i) => d.node.classList.toggle('is-target', !typing && i === 0));
    if (typing) return;
    const d = drops[0];
    if (!d) { controls.replaceChildren(); return; }
    if (d.shown) return;
    d.shown = true;
    controls.replaceChildren(Play.choices(d.c, (ok) => {
      if (Play.isOver() || drops[0] !== d) return;
      if (ok) catchDrop(d); else { Play.miss(d.c); if (!Play.isOver()) remove(d); }
    }));
  }
  function remove(d) { d.node.remove(); drops = drops.filter((x) => x !== d); target(); }
  function catchDrop(d) { hits += 1; Play.hit(d.c); App.say(d.c.speech); remove(d); }
  function loop(now) {
    if (Play.isOver()) return;
    const dt = Math.min(now - last, 100); last = now; // 다른 탭에 다녀와도 한꺼번에 떨어지지 않게
    wait -= dt;
    if (wait <= 0 || !drops.length) { spawn(); wait = interval(); }
    for (const d of [...drops]) {
      d.y += (speed() * dt) / 1000;
      d.node.style.transform = `translate(${d.x}px, ${d.y}px)`;
      if (d.y > field.clientHeight - 46) {
        field.classList.add('is-hit'); setTimeout(() => field.classList.remove('is-hit'), 250);
        Play.miss(d.c);
        if (Play.isOver()) return;
        remove(d);
      }
    }
    if (stage && !queue.length && !drops.length) { Play.finish(true); return; }
    frame = requestAnimationFrame(loop);
  }
  input?.addEventListener('input', () => {
    const v = input.value.trim().toLowerCase();
    const d = drops.find(({ c }) => c.typed === v || ALIAS[c.typed]?.includes(v));
    // n을 치는 중일 수 있으므로 na, ni 같은 글자가 화면에 있으면 ん은 nn으로 받는다
    if (d && !(v === 'n' && drops.some(({ c }) => c.typed.length > 1 && c.typed.startsWith('n')))) { catchDrop(d); input.value = ''; }
  });
  input?.focus();
  Play.whenOver(() => cancelAnimationFrame(frame));
  frame = requestAnimationFrame(loop);
};
