/* 회화: 상대의 말에 알맞은 대답을 고르며 대화를 이어 간다 */
(() => {
  const { slug, turns } = App.data();
  const { el } = App;
  const log = document.getElementById('log');
  const choices = document.getElementById('choices');
  let at = 0; let score = 0;

  const say = (text) => { if (!text.startsWith('（')) App.say(text); };
  const bubble = (line, mine) => el('div', { class: `bubble ${mine ? 'is-me' : ''}` },
    el('p', { class: 'jp', lang: 'ja', ruby: line.jp }), el('p', { class: 'ko' }, line.ko));

  function turn() {
    const t = turns[at];
    App.settle(choices);
    let missed = false;
    log.append(bubble(t));
    App.voiceReady.then(() => say(t.jp));
    choices.replaceChildren(...t.choices.map((c) => {
      const b = el('button', { type: 'button', class: 'answer', lang: 'ja', ruby: c.jp, onclick: () => {
        log.querySelector('.note.is-wrong')?.remove();
        if (!c.ok) {
          missed = true; b.disabled = true; b.classList.add('is-wrong');
          App.chime('wrong');
          log.append(el('p', { class: 'note is-wrong' }, `"${c.ko}" ${c.why}`));
          return;
        }
        if (!missed) score += 1;
        App.chime('right'); say(c.jp);
        log.append(bubble(c, true), el('p', { class: 'note' }, c.why));
        at += 1;
        const go = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => (at < turns.length ? turn() : end()) }, at < turns.length ? '계속' : '결과 보기');
        App.settle(choices); choices.replaceChildren(go); go.focus();
        go.scrollIntoView({ block: 'end' });
      } });
      return b;
    }));
    choices.scrollIntoView({ block: 'end' });
  }
  async function end() {
    let note;
    try { const r = await App.post(`/api/talk/${slug}/records`, { score }); note = r.xp ? `경험치 +${r.xp}` : '경험치는 최고 점수를 넘기면 받아요.'; } catch (err) { note = err.message; }
    App.chime('clear');
    choices.replaceChildren(el('section', { class: 'result' }, App.nori('wow'), el('h2', {}, '대화를 마쳤어요!'),
      el('p', { class: 'result-main' }, String(score), el('small', {}, `/${turns.length}`)), el('p', {}, '한 번에 고른 대답 수'), el('p', {}, note),
      el('div', { class: 'result-actions' },
        el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => window.location.reload() }, '한 번 더'),
        el('a', { class: 'btn btn-primary btn-lg', href: '/talk' }, '다른 대화 하기'))));
    choices.scrollIntoView({ block: 'end' });
  }
  turn();
})();
