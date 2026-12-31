/* 게임의 공통 부분: 점수판, 목숨, 결과 화면. 게임마다 Games에 함수를 하나씩 등록한다. */
const Games = {};
const Play = (() => {
  const data = App.data();
  const { el } = App;
  const $ = (id) => document.getElementById(id);
  const results = new Map(); // 처음 답한 결과만 남긴다
  let hearts = 0; let score = 0; let combo = 0; let over = false; let onOver = null;

  const hud = (text) => { $('hud').textContent = text; };
  const paintHearts = () => {
    $('hearts').hidden = !hearts && !over;
    $('hearts').setAttribute('aria-label', `남은 기회 ${hearts}번`);
    $('hearts').replaceChildren(...Array.from({ length: hearts }, () => App.pic('red-heart')));
  };
  const setHearts = (n) => { hearts = n; paintHearts(); };
  function hit(card) {
    if (!results.has(card.id)) results.set(card.id, true);
    combo += 1;
    score += 10 + Math.min(combo - 1, 10);
    App.chime('right');
    hud(`${score}점`);
    return combo;
  }
  function miss(card, { heart = true } = {}) {
    if (!results.has(card.id)) results.set(card.id, false);
    combo = 0;
    App.chime('wrong');
    if (heart && hearts) { hearts -= 1; paintHearts(); if (!hearts) finish(false); }
  }
  const pop = (text, node) => { const p = el('span', { class: 'pop', 'aria-hidden': 'true' }, text); node.append(p); setTimeout(() => p.remove(), 700); };

  async function finish(won) {
    if (over) return;
    over = true;
    onOver?.();
    let r; let problem;
    try {
      r = await App.post('/api/games', { game: data.game, stage: data.stage, won, score, results: [...results].map(([id, ok]) => ({ id, ok })) });
    } catch (err) { problem = err.message; }
    const missed = data.cards.filter((c) => results.get(c.id) === false);
    const best = !data.stage && score > data.best && score > 0;
    if (won) { App.chime('clear'); App.confetti(); }
    $('hearts').hidden = true;
    const title = data.stage ? (r?.stars ? '이 판을 깼어요!' : '아쉬워요, 한 번 더 해 볼까요?') : best ? '최고 기록이에요!' : won || score > 0 ? '잘했어요!' : '아쉬워요, 한 번 더 해 볼까요?';
    $('game').replaceChildren(el('section', { class: 'result' }, App.nori(won || best ? 'wow' : 'sad'), el('h2', {}, title),
      data.stage ? el('p', { class: 'big-stars', role: 'img', 'aria-label': `별 ${r?.stars || 0}개` }, ...[1, 2, 3].map((n) => el('i', { class: n <= (r?.stars || 0) ? 'on' : '' }))) : el('p', { class: 'result-main' }, String(score), el('small', {}, '점')),
      el('p', {}, problem || `${r.total}개 중 ${r.correct}개를 한 번에 맞혔어요. 경험치 +${r.xp}`),
      missed.length ? el('ul', { class: 'result-list' }, ...missed.slice(0, 12).map((c) => el('li', {}, el('button', { type: 'button', class: 'say', lang: 'ja', 'data-say': c.speech, ruby: c.front }), el('span', { ruby: c.answer })))) : null,
      el('div', { class: 'result-actions' }, el('button', { type: 'button', class: `btn btn-lg ${r?.stars && data.next ? 'btn-light' : 'btn-primary'}`, onclick: () => window.location.reload() }, '한 번 더'),
        r?.stars && data.next ? el('a', { class: 'btn btn-primary btn-lg', href: data.next }, '다음 판') : null,
        el('a', { class: 'btn btn-light btn-lg', href: data.back || '/games' }, data.back && data.back !== '/games' ? '돌아가기' : '게임 목록'))));
  }
  /** 보기 네 개. 정답을 고르면 done(true) */
  function choices(card, done, count = 4) {
    const options = App.shuffle([card.answer, ...card.wrongs.slice(0, count - 1)]);
    const jp = card.jp || card.type === 'grammar' || card.type === 'usage';
    const buttons = options.map((o) => el('button', { type: 'button', class: 'answer', lang: jp ? 'ja' : null, ruby: o, onclick: () => {
      buttons.forEach((b) => { b.disabled = true; });
      buttons[options.indexOf(card.answer)].classList.add('is-right');
      const ok = o === card.answer;
      if (!ok) buttons[options.indexOf(o)].classList.add('is-wrong');
      done(ok);
    } }));
    return el('div', { class: 'answers' }, ...buttons);
  }
  document.addEventListener('keydown', (e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 9 && !e.repeat && document.activeElement?.tagName !== 'INPUT') document.querySelectorAll('#game .answers button:not(:disabled)')[n - 1]?.click();
  });
  const face = (card) => el('div', { class: `game-face ${Ruby.toPlain(card.front).length > 4 ? 'is-long' : ''}` }, el('strong', { lang: 'ja', ruby: card.front }), card.sub ? el('small', {}, card.sub) : null);
  return { data, results, hud, setHearts, hit, miss, pop, finish, choices, face, isOver: () => over, whenOver: (fn) => { onOver = fn; }, score: () => score };
})();
