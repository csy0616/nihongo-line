/* 리듬 암기: 네 박자에 한 글자씩. 첫 바퀴는 보면서, 그다음은 훈음을 늦게 보여 준다 */
(() => {
  const { day, next, items } = App.data();
  const { el } = App;
  const root = document.getElementById('chant');
  const ROUNDS = [
    { title: '첫 바퀴: 따라 말하기', order: items, at: 1, tip: '글자, 뜻, 소리, 그리고 한 번 더' },
    { title: '둘째 바퀴: 먼저 말하기', order: items, at: 3, tip: '답이 나오기 전에 말해 보세요' },
    { title: '셋째 바퀴: 섞어서 말하기', order: null, at: 3, tip: '순서를 바꿨어요. 더 빨리 떠올려 보세요' }];
  let audio; let timer; let bpm = 88;
  const parts = (m) => { const i = m.lastIndexOf(' '); return i < 0 ? [m, m] : [m.slice(0, i), m.slice(i + 1)]; };

  function beat(kind) {
    if (!audio) return;
    const t = audio.currentTime;
    const o = audio.createOscillator(); const g = audio.createGain();
    o.type = kind === 'kick' ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(kind === 'kick' ? 150 : kind === 'wood' ? 880 : 520, t);
    if (kind === 'kick') o.frequency.exponentialRampToValueAtTime(50, t + 0.12);
    g.gain.setValueAtTime(kind === 'kick' ? 0.5 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'kick' ? 0.2 : 0.08));
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.22);
  }

  function intro() {
    const label = el('output', { for: 'bpm' }, `${bpm}`);
    root.replaceChildren(App.nori('happy'), el('h2', {}, `${items.length}글자를 박자에 실어 외워요`),
      el('p', {}, '화면에 맞춰 소리 내어 말하세요. 세 바퀴를 돌면 끝나요.'),
      el('p', { class: 'chant-preview', lang: 'ja' }, items.map((i) => i.char).join(' ')),
      el('label', { class: 'chant-speed' }, '빠르기 ', el('input', { type: 'range', id: 'bpm', min: 60, max: 150, step: 2, value: bpm, oninput: (e) => { bpm = Number(e.target.value); label.textContent = bpm; } }), label),
      el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: start }, '시작'));
  }
  function start() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) { audio ||= new Ctx(); audio.resume?.(); }
    round(0);
  }
  function round(r) {
    const conf = ROUNDS[r];
    const order = conf.order || App.shuffle(items);
    const char = el('div', { class: 'chant-char', lang: 'ja' });
    const a = el('span'); const b = el('span');
    const dots = [0, 1, 2, 3].map(() => el('i'));
    const pad = el('div', { class: 'chant-pad' }, char, el('p', { class: 'chant-name' }, a, b), el('div', { class: 'chant-dots', 'aria-hidden': 'true' }, ...dots));
    root.replaceChildren(el('h2', {}, conf.title), el('p', {}, conf.tip), pad,
      el('button', { type: 'button', class: 'btn btn-light', onclick: () => { clearTimeout(timer); intro(); } }, '멈추기'));
    let n = -4; // 네 박자 세고 들어간다
    let due = performance.now();
    const tick = () => {
      const step = ((n % 4) + 4) % 4;
      dots.forEach((d, i) => d.classList.toggle('on', i === step));
      beat(step === 0 ? 'kick' : step === 3 ? 'wood' : 'hat');
      if (n < 0) { char.textContent = 4 - (n + 4); a.textContent = '준비'; } else {
        const item = order[Math.floor(n / 4)];
        if (!item) { if (r + 1 < ROUNDS.length) round(r + 1); else end(); return; }
        const [mean, sound] = parts(item.meaning);
        if (step === 0) {
          char.textContent = item.char; a.textContent = ''; b.textContent = '';
          char.classList.remove('is-pop'); void char.offsetWidth; char.classList.add('is-pop');
          document.getElementById('count').textContent = `${Math.floor(n / 4) + 1}/${order.length}`;
        }
        if (step === conf.at || (conf.at === 1 && step === 1)) a.textContent = mean;
        if (step === Math.max(conf.at, 2)) b.textContent = sound;
      }
      n += 1;
      due += 60000 / bpm;
      timer = setTimeout(tick, Math.max(0, due - performance.now()));
    };
    tick();
  }
  function end() {
    App.chime('clear'); App.confetti();
    document.getElementById('count').textContent = '';
    root.replaceChildren(App.nori('wow'), el('h2', {}, '세 바퀴 완주!'), el('p', {}, '리듬이 남아 있을 때 바로 퀴즈를 풀면 가장 잘 외워져요.'),
      el('div', { class: 'result-actions' }, el('a', { class: 'btn btn-primary btn-lg', href: `/quiz?mode=lesson&day=${day}&segment=kanji` }, '바로 퀴즈 풀기'),
        el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: intro }, '더 빠르게 한 번 더'),
        next ? el('a', { class: 'btn btn-light btn-lg', href: `/chant/${next}` }, '다음 여덟 글자') : null));
  }
  intro();
})();
