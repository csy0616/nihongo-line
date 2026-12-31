/* 따라 부르기: 한글 발음, 히라가나, 원래 가사의 세 단계.
   부르기를 누르면 노래에 맞춰 글자가 차례로 칠해진다. 브라우저는 유튜브의 소리를 들을 수 없어서,
   첫 소절에 맞춰 한 번 누르면 나머지 줄은 글자 수로 어림하고, 어긋난 줄만 고치게 한다.
   유튜브 플레이어와는 메시지로만 이야기하므로 다른 회사의 스크립트를 넣지 않는다. */
(() => {
  const data = App.data();
  const { el } = App;
  const $ = (id) => document.getElementById(id);
  const HOST = 'https://www.youtube-nocookie.com';
  const { lines } = data;
  let step = Math.min(data.sung + 1, 3);
  let marks = data.marks;       // 줄마다 노래가 시작되는 초
  let fixed = new Set(data.fixed || (marks ? marks.map((_, i) => i) : [])); // 사람이 맞춘 줄. 나머지는 어림한 시각이다
  let tapping = null;           // 줄마다 맞추는 동안 모으는 시각
  let waiting = false;          // 부르기를 누르고 첫 소절을 기다리는 중
  let fixing = false;           // 줄을 누르면 그 줄의 시각을 고친다
  let silent = !data.video;     // 영상 없이 박자만 흐르게 한다
  let at = 0;
  let stuck = false;            // 재생을 눌러도 영상이 나오지 않은 적이 있는지
  let loop = false;
  let rate = 1;

  /* 유튜브 */
  const frame = $('player');
  const clock = { time: 0, seen: 0, playing: false, length: 0 };
  let linked = false; // 플레이어가 대답한 적이 있는지
  const now = () => clock.time + (clock.playing ? ((performance.now() - clock.seen) / 1000) * rate : 0);
  const send = (message) => frame?.contentWindow?.postMessage(JSON.stringify(message), HOST);
  const command = (func, ...args) => send({ event: 'command', func, args });
  if (frame) {
    let tries = 0;
    const hello = setInterval(() => { tries += 1; send({ event: 'listening', id: 1, channel: 'widget' }); if (linked || tries > 60) clearInterval(hello); }, 500);
    window.addEventListener('message', (e) => {
      if (e.origin !== HOST || e.source !== frame.contentWindow) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      const info = m.info;
      if (!info || typeof info !== 'object' || silent) return;
      linked = true;
      if (typeof info.currentTime === 'number') { clock.time = info.currentTime; clock.seen = performance.now(); }
      if (info.duration > 0) clock.length = info.duration;
      if (typeof info.playerState === 'number') { clock.time = now(); clock.seen = performance.now(); clock.playing = info.playerState === 1; }
    });
  }

  /** 재생, 멈춤, 옮기기. 영상이 없으면 시계만 움직인다. */
  const settle = (time, playing) => { clock.time = time; clock.seen = performance.now(); if (playing !== undefined) clock.playing = playing; };
  let watching;       // 재생이 시작되는지 지켜보는 타이머
  let nagged = false; // 영상을 눌러 달라고 적어 둔 상태. 노래가 나오면 원래 안내로 되돌린다
  const nag = (text) => { nagged = true; $('help').textContent = text; };
  function play(from) {
    if (from !== undefined) { if (!silent) command('seekTo', from, true); settle(from); }
    if (silent) settle(now(), true); else command('playVideo');
    paintTools();
    clearTimeout(watching);
    if (!silent) watching = setTimeout(() => { if (!clock.playing && !silent) { stuck = true; nag('노래가 안 나오면 영상을 한 번 눌러 주세요. 휴대폰은 첫 재생을 직접 눌러야 할 때가 있어요.'); paintTools(); } }, 2500);
  }
  function pause() { clearTimeout(watching); if (silent) settle(now(), false); else { command('pauseVideo'); settle(now(), false); } paintTools(); }

  /* 박자 어림하기 */
  const LINE_REST = 3; const VERSE_REST = 10; // 줄과 절 사이의 쉼을 글자 수로 친 것
  const beats = lines.map((l) => Math.max(2, l.chunks.reduce((n, c) => n + [...c.sound].filter((x) => x !== ' ').length, 0)));
  const weight = lines.map((l, i) => beats[i] + LINE_REST + (lines[i + 1]?.gap ? VERSE_REST : 0));
  const sum = (from, to) => weight.slice(from, to).reduce((a, b) => a + b, 0);
  const round = (t) => Math.round(Math.max(0, t) * 100) / 100;
  /** 사람이 맞춘 줄 사이를 글자 수에 비례해 나눈다. 맞춘 줄이 많을수록 정확해진다. */
  function spread(known) {
    const at0 = known[0][0];
    const guess = clock.length ? (clock.length * 0.94 - known[0][1]) / Math.max(1, sum(at0)) : 0.26;
    const span = known.length > 1 ? (known.at(-1)[1] - known[0][1]) / sum(at0, known.at(-1)[0]) : guess;
    const pace = Math.min(0.5, Math.max(0.12, span));
    return lines.map((_, i) => {
      const k = known.findLastIndex(([n]) => n <= i);
      if (k < 0) return round(known[0][1] - sum(i, at0) * pace);
      const [n, t] = known[k]; const next = known[k + 1];
      return round(t + sum(n, i) * (next ? (next[1] - t) / sum(n, next[0]) : pace));
    });
  }
  let saving;
  function save() {
    if (silent && frame) return; // 영상 없이 흐른 박자는 노래의 박자가 아니다
    clearTimeout(saving);
    const body = { marks, fixed: [...fixed].sort((a, b) => a - b) };
    saving = setTimeout(() => App.post(`/api/songs/${data.id}/singing`, body).catch((err) => { $('help').textContent = `박자를 저장하지 못했어요. ${err.message}`; }), 700);
  }
  /** i번째 줄이 t초에 시작한다고 정하고 나머지를 다시 어림한다. */
  function anchor(i, t) {
    const known = new Map([...fixed].filter((n) => n < i || marks[n] > t + 0.3).map((n) => [n, marks[n]]));
    known.set(i, round(t));
    for (const n of [...known.keys()]) if (n < i && known.get(n) >= t) known.delete(n);
    fixed = new Set(known.keys());
    marks = spread([...known].sort((a, b) => a[0] - b[0]));
    save();
  }

  /* 가사 */
  const plainOf = (l) => l.chunks.map((c) => c.plain).join('');
  function lineView(l, i) {
    const chunk = (c) => (c.sound
      ? el('span', { class: `sing-word ${c.tone ? `hl-${c.tone}` : ''}` }, step === 1 ? el('span', { class: 'fill', lang: 'ja' }, c.plain) : el('span', { class: 'fill', lang: 'ja', ruby: step === 2 ? c.text : c.plain }), step === 1 ? el('small', { class: 'fill' }, c.sound) : null)
      : el('span', { class: 'sing-mark', lang: 'ja' }, c.plain));
    return el('li', { class: l.gap ? 'has-gap' : '' }, el('button', { type: 'button', onclick: () => pick(i) },
      el('span', { class: 'sing-jp' }, ...l.chunks.map(chunk)), l.ko ? el('span', { class: 'sing-ko' }, l.ko) : null));
  }
  function paintLines() {
    $('lines').className = `sing-lines step-${step}`;
    $('lines').replaceChildren(...lines.map(lineView));
    focusLine(at, false);
  }
  function focusLine(i, scroll = true) {
    at = Math.max(0, Math.min(lines.length - 1, i));
    [...$('lines').children].forEach((li, n) => { li.classList.toggle('is-now', n === at); li.classList.toggle('is-past', n < at); if (n === at) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current'); });
    $('hud').textContent = `${at + 1}/${lines.length}줄`;
    if (!scroll) return;
    const [li, side] = [$('lines').children[at], document.querySelector('.sing-side')];
    // 휴대폰에서는 영상과 단추가 위에 붙어 있으므로 그 아래 남은 자리의 가운데에 둔다
    li.style.scrollMarginTop = `${side.getBoundingClientRect().right > li.getBoundingClientRect().left ? side.offsetHeight : 0}px`;
    li.scrollIntoView({ block: 'center', behavior: App.calm ? 'auto' : 'smooth' });
  }
  /** 지금 줄에서 노래한 만큼 글자를 칠한다. 줄이 길게 비면 끝까지 늘이지 않고 먼저 다 칠한다. */
  const quick = () => { const p = marks.slice(1).map((m, i) => (m - marks[i]) / beats[i]).filter((x) => x > 0).sort((a, b) => a - b); return p[Math.floor(p.length / 2)] || 0.3; };
  let median = 0.3;
  function paintFill(t) {
    const words = [...$('lines').children[at].querySelectorAll('.sing-word')];
    const sounds = lines[at].chunks.filter((c) => c.sound).map((c) => Math.max(1, [...c.sound].length));
    const total = sounds.reduce((a, b) => a + b, 0);
    const room = at + 1 < marks.length ? marks[at + 1] - marks[at] : beats[at] * median * 1.2;
    const passed = ((t - marks[at]) / Math.max(0.4, Math.min(room * 0.94, beats[at] * median * 1.5))) * total;
    let before = 0;
    words.forEach((w, i) => { w.style.setProperty('--p', `${Math.round(Math.min(1, Math.max(0, (passed - before) / sounds[i])) * 100)}%`); before += sounds[i]; });
  }
  /** 줄을 눌렀을 때: 고치는 중이면 지금 부르는 줄로 맞추고, 아니면 그 줄로 간다. */
  function pick(i) {
    if (fixing && marks && clock.playing) { anchor(i, now() - 0.15); median = quick(); focusLine(i, false); App.chime('tap'); return; }
    jump(i);
  }
  function jump(i) {
    if (tapping || waiting) return;
    focusLine(i);
    if (marks) play(marks[at]); else App.say(plainOf(lines[at]));
  }

  setInterval(() => {
    if (!marks || tapping || waiting || !clock.playing) return;
    const t = now() + 0.1;
    const stop = marks[at + 1] ?? marks[at] + beats[at] * median * 1.5; // 마지막 줄은 다음 줄이 없어 길이를 어림한다
    if (loop && t >= stop) { play(marks[at]); return; }
    const i = loop ? at : Math.max(0, marks.findLastIndex((m) => m <= t));
    if (i !== at) focusLine(i);
    paintFill(t);
    if (silent && t > marks.at(-1) + beats.at(-1) * median * 1.5 + 1) pause();
  }, 50);

  /* 부르기 */
  function sing() {
    if (clock.playing) { pause(); return; }
    loop = false;
    if (marks) { median = quick(); play(at === 0 || at === lines.length - 1 ? Math.max(0, marks[0] - 4) : Math.max(0, marks[at] - 1)); if (at === lines.length - 1) focusLine(0); help(); return; }
    if (silent) { marks = spread([[0, 3]]); median = quick(); focusLine(0); play(0); help(); return; }
    waiting = true; focusLine(0); play(0); help();
  }
  function firstLine() {
    if (!clock.playing) { nag('아직 노래가 나오지 않아요. 영상의 재생 단추를 먼저 누르고, 첫 줄이 시작될 때 노란 단추를 눌러 주세요.'); return; }
    waiting = false; marks = lines.map(() => 0); fixed = new Set();
    anchor(0, now() - 0.2); median = quick();
    App.chime('tap'); paintTools(); help();
  }
  /** 가사가 노래보다 늦거나 빠를 때 지금 줄부터 조금 옮긴다. */
  const nudge = (by) => { anchor(at, marks[at] + by); median = quick(); };

  /* 줄마다 정확히 맞추기: 노래를 들으며 줄이 시작될 때마다 누른다 */
  function tap() {
    if (!tapping) return;
    if (!clock.playing) { nag('아직 노래가 나오지 않아요. 영상의 재생 단추를 먼저 눌러 주세요.'); return; }
    tapping.push(round(now() - 0.1));
    App.chime('tap');
    if (tapping.length === lines.length) { finishTapping(); return; }
    focusLine(tapping.length);
    paintTools();
  }
  function finishTapping() {
    marks = tapping; tapping = null; fixed = new Set(marks.map((_, i) => i)); median = quick();
    focusLine(0); paintTools(); save();
    $('help').textContent = '박자를 저장했어요. 이제 부르기만 누르면 글자가 노래를 따라가요.';
  }
  function startTapping() {
    tapping = []; loop = false; fixing = false; waiting = false;
    play(0); focusLine(0); paintTools(); help();
  }

  const button = (text, onclick, props = {}) => el('button', { type: 'button', class: 'btn btn-light', onclick, ...props }, text);
  const big = (text, onclick, props = {}) => el('button', { type: 'button', class: 'btn btn-primary btn-lg is-wide', onclick, ...props }, text);
  const withoutVideo = () => button('영상 없이 부르기', () => { pause(); waiting = false; silent = true; settle(0, false); sing(); }, { id: 'silent' });
  function paintTools() {
    const tools = tapping ? [big(`지금! (${tapping.length + 1}/${lines.length})`, tap),
      button('한 줄 되돌리기', () => { tapping.pop(); focusLine(tapping.length); paintTools(); }, { disabled: !tapping.length }), button('그만두기', () => { tapping = null; pause(); focusLine(0); help(); })]
      : waiting ? [big('첫 줄 시작! 지금 누르기', firstLine, { id: 'first-line' }), button('그만두기', () => { waiting = false; pause(); help(); }), withoutVideo()]
        : [big(clock.playing ? '멈추기' : '부르기', sing, { id: 'sing-go' }),
          marks && clock.playing ? button('가사가 늦어요', () => nudge(-0.4)) : button('앞 줄', () => jump(at - 1)),
          marks && clock.playing ? button('가사가 빨라요', () => nudge(0.4)) : button('다음 줄', () => jump(at + 1)),
          marks && clock.playing ? button(fixing ? '다 고쳤어요' : '누른 줄로 맞추기', () => { fixing = !fixing; paintTools(); help(); }, { 'aria-pressed': String(fixing) }) : button('읽어 주기', () => { pause(); App.say(plainOf(lines[at])); }),
          marks ? button(loop ? '반복 끄기' : '이 줄 반복', () => { loop = !loop; if (loop) jump(at); paintTools(); }, { 'aria-pressed': String(loop) }) : null,
          button(rate === 1 ? '느리게' : '원래 빠르기', () => { settle(now()); rate = rate === 1 ? 0.75 : 1; if (!silent) command('setPlaybackRate', rate); paintTools(); }),
          stuck && !silent && !clock.playing ? withoutVideo() : null,
          frame && !clock.playing && !silent ? button('줄마다 맞추기', startTapping) : null,
          clock.playing ? null : button(step < 3 ? `${step}단계 다 불렀어요` : '원래 가사로 다 불렀어요', sang, { class: 'btn btn-light is-wide', id: 'sang' })];
    $('tools').replaceChildren(...tools.filter(Boolean));
  }
  function help() {
    nagged = false;
    $('help').textContent = waiting ? '첫 줄을 부르기 시작하는 순간 노란 단추를 한 번만 눌러 주세요. 나머지 줄은 저절로 맞춰요.'
      : tapping ? '한 줄이 시작될 때마다 "지금!"이나 스페이스 키를 눌러 주세요. 한 번만 하면 돼요.'
      : fixing ? '지금 부르고 있는 줄을 눌러 주세요. 그 줄에 맞춰 뒤쪽 가사가 모두 다시 맞춰져요.'
      : !marks ? (silent ? '부르기를 누르면 글자가 차례로 칠해져요. 소리 없이 박자만 따라가요.' : '부르기를 누르면 노래가 나오고 글자가 노래방처럼 칠해져요.')
        : fixed.size > lines.length / 2 ? '부르기를 누르면 글자가 노래를 따라 칠해져요. 줄을 누르면 그 부분부터 들려요.'
          : '박자는 글자 수로 어림했어요. 어긋나면 노래가 나올 때 "가사가 늦어요, 빨라요"나 "누른 줄로 맞추기"로 고쳐 주세요. 고친 것은 저장돼요.';
  }

  async function sang() {
    const done = step;
    try {
      const r = await App.post(`/api/songs/${data.id}/singing`, { sung: done });
      data.sung = r.sung;
      $('help').textContent = done < 3 ? `좋아요!${r.xp ? ` +${r.xp} XP.` : ''} 이번에는 ${done === 1 ? '한글 없이 히라가나만' : '원래 가사만'} 보고 불러 봐요.` : `원래 가사로 끝까지 불렀어요!${r.xp ? ` +${r.xp} XP` : ''}`;
    } catch (err) { $('help').textContent = err.message; return; }
    App.chime('clear');
    if (done === 3) App.confetti();
    setStep(Math.min(done + 1, 3));
    focusLine(0);
  }
  function setStep(n) {
    step = n;
    document.querySelectorAll('[data-step]').forEach((b) => { const k = Number(b.dataset.step); if (k === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); b.classList.toggle('is-done', k <= data.sung); });
    paintLines(); paintTools();
  }

  document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => setStep(Number(b.dataset.step))));
  $('show-ko').addEventListener('change', (e) => $('lines').parentElement.classList.toggle('no-ko', !e.target.checked));
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ' && (tapping || waiting)) { e.preventDefault(); if (!e.repeat) { if (tapping) tap(); else firstLine(); } }
    if (tapping || waiting || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); jump(at + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); jump(at - 1); }
  });
  if (!lines.some((l) => l.ko)) $('show-ko').closest('label').hidden = true;
  if (marks) median = quick();
  // 영상의 재생 단추를 직접 눌러도 단추 모양이 맞게 바뀐다
  let was = false;
  setInterval(() => { if (clock.playing !== was) { was = clock.playing; if (was && nagged) help(); paintTools(); } }, 300);
  setStep(step); help();
})();
