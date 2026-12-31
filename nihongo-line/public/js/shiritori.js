/* 끝말잇기: 노리가 낸 낱말의 마지막 글자로 시작하는 낱말을 고른다. ん으로 끝나면 진다. */
(() => {
  const { words, best } = App.data();
  const { el } = App;
  const chain = document.getElementById('chain');
  const choices = document.getElementById('choices');
  const used = new Set();
  let turns = 0;
  const SMALL = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お' };
  /** 다음 낱말이 시작할 글자. 작은 글자는 큰 글자로, 장음은 앞 글자로 본다. */
  const tail = (r) => { const s = r.replace(/ー+$/, ''); return SMALL[s.at(-1)] || s.at(-1); };
  const starts = new Map();
  words.forEach((w) => { const k = w.reading[0]; if (!starts.has(k)) starts.set(k, []); starts.get(k).push(w); });
  const free = (kana) => (starts.get(kana) || []).filter((w) => !used.has(w.reading));
  const safe = (w) => !w.reading.endsWith('ん');
  /** 상대가 이을 수 있는 낱말만 고른다. 막다른 길로 끝나지 않게 한다. */
  const alive = (w) => safe(w) && free(tail(w.reading)).some((x) => x !== w && safe(x));

  const bubble = (w, mine) => {
    chain.append(el('div', { class: `bubble ${mine ? 'is-me' : ''}` }, el('p', { class: 'jp', lang: 'ja', ruby: w.front === w.reading ? w.front : `{${w.front}/${w.reading}}` }), el('p', { class: 'ko' }, w.meaning)));
    App.say(w.reading);
  };
  function computer(kana) {
    const list = kana ? free(kana) : words;
    const pick = App.shuffle(list).find(alive);
    if (!pick) { end('노리가 이을 말을 못 찾았어요. 이겼어요!', true); return; }
    used.add(pick.reading); bubble(pick, false);
    ask(tail(pick.reading));
  }
  function ask(kana) {
    const good = App.shuffle(free(kana).filter(alive)).concat(App.shuffle(free(kana).filter((w) => safe(w) && !alive(w))))[0];
    const trap = App.shuffle(free(kana).filter((w) => !safe(w)))[0];
    const others = App.shuffle(words.filter((w) => w.reading[0] !== kana && !used.has(w.reading))).slice(0, trap ? 2 : 3);
    choices.replaceChildren(el('p', { class: 'shiri-ask' }, el('b', { lang: 'ja' }, kana), '(으)로 시작하는 말은?'), ...App.shuffle([good, trap, ...others].filter(Boolean)).map((w) =>
      el('button', { type: 'button', class: 'answer', lang: 'ja', onclick: () => {
        if (w.reading[0] !== kana) { end(`'${w.reading}'는 ${kana}로 시작하지 않아요.`, false); return; }
        used.add(w.reading); bubble(w, true);
        if (!safe(w)) { end('ん으로 끝나는 말을 하면 져요. 일본 끝말잇기의 규칙이에요.', false); return; }
        turns += 1; document.getElementById('hud').textContent = `${turns}번`;
        App.chime('right'); choices.replaceChildren();
        setTimeout(() => computer(tail(w.reading)), 800);
      } }, el('span', { ruby: w.front === w.reading ? w.front : `{${w.front}/${w.reading}}` }))));
    choices.scrollIntoView({ block: 'end' });
  }
  async function end(message, won) {
    choices.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    App.chime(won ? 'clear' : 'wrong');
    let note;
    try { const r = await App.post('/api/games/shiritori', { score: turns }); note = `경험치 +${r.xp}`; } catch (err) { note = err.message; }
    if (won || turns > best) App.confetti();
    choices.replaceChildren(el('section', { class: 'result' }, App.nori(won || turns > best ? 'wow' : 'sad'), el('p', { role: 'status' }, message),
      el('p', { class: 'result-main' }, String(turns), el('small', {}, '번 이었어요')), el('p', {}, `${turns > best ? '최고 기록이에요! ' : ''}${note}`),
      el('div', { class: 'result-actions' }, el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => window.location.reload() }, '한 번 더'), el('a', { class: 'btn btn-light btn-lg', href: '/games' }, '게임 목록'))));
    choices.scrollIntoView({ block: 'end' });
  }
  computer(null);
})();
