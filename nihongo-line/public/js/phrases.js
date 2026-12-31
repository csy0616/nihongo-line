/* 말해 보기: 한국어를 보고 먼저 말한 다음 일본어를 확인한다 */
(() => {
  const { el } = App;
  const root = document.getElementById('speak');
  const lines = App.shuffle(App.data());
  let at = 0; let good = 0;

  function ask() {
    const line = lines[at];
    App.settle(root);
    const show = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => reveal(line) }, '말했어요, 확인하기');
    root.replaceChildren(el('p', { class: 'speak-count' }, `${at + 1}/${lines.length}`), el('p', { class: 'speak-ko' }, line.ko), show);
    if (at) show.focus();
  }
  function reveal(line) {
    App.say(line.jp); App.settle(root);
    const next = (ok) => { good += ok ? 1 : 0; at += 1; if (at < lines.length) ask(); else end(); };
    const yes = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => next(true) }, '비슷하게 말했어요');
    root.replaceChildren(el('p', { class: 'speak-count' }, `${at + 1}/${lines.length}`), el('p', { class: 'speak-ko' }, line.ko),
      el('p', { class: 'speak-jp', lang: 'ja', ruby: line.jp }),
      el('div', { class: 'result-actions' }, el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => App.say(line.jp) }, '다시 듣기'),
        el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => next(false) }, '아직 어려워요'), yes));
    yes.focus();
  }
  function end() {
    App.chime('clear'); if (good / lines.length >= 0.7) App.confetti();
    root.replaceChildren(App.nori('wow'), el('h2', {}, `${lines.length}문장 가운데 ${good}문장을 말했어요`),
      el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => { at = 0; good = 0; ask(); } }, '한 번 더'));
  }
  document.getElementById('speak-start').addEventListener('click', () => { root.classList.add('is-on'); ask(); });
})();
