/* 퀴즈 전에 한 장씩 배우는 화면. 끝까지 보면 배웠다고 남기고 퀴즈로 이어 준다 */
(() => {
  const { quiz, back, key, items, strokes } = App.data();
  const { el } = App;
  const $ = (id) => document.getElementById(id);
  const hasKanji = (s) => /[一-龯々]/.test(s);
  let at = 0;
  let player = null;

  const sound = (text) => (text ? el('p', { class: 'ko-sound' }, text) : null);
  const example = (s) => el('button', { type: 'button', class: 'line-say', 'data-say': s.jp.replace(/\{([^/{}]+)\/[^{}]+\}/g, '$1').replace(/[⟦⟧]/g, '') },
    el('span', { lang: 'ja', ruby: s.jp }), s.sound ? el('span', { class: 'ko-sound' }, s.sound) : null, el('span', { class: 'line-ko' }, s.ko));

  const faces = {
    kana: (i) => ({
      front: i.front, meaning: i.meaning, meta: i.reading, say: i.front,
      more: i.front.length > 1 ? [el('p', {}, `${i.front[0]} 뒤에 작은 ${i.front[1]}가 붙어 한 박자로 읽어요.`)] : [],
    }),
    word: (i) => ({
      front: i.label || (hasKanji(i.front) ? `{${i.front}/${i.reading}}` : i.front), size: 'is-word', sound: i.detail.ko, meaning: i.meaning, meta: i.detail.pos, say: i.reading,
      more: [
        i.extra?.chars.length ? el('div', { class: 'word-chars' }, ...i.extra.chars.map((c) => el('a', { href: `/kanji/${encodeURIComponent(c.front)}` }, el('strong', { lang: 'ja' }, c.front), el('small', {}, c.meaning)))) : null,
        i.extra?.sentence ? example(i.extra.sentence) : null],
    }),
    phrase: (i) => ({
      front: i.detail.label, size: 'is-long', sound: i.sound, meaning: i.meaning, meta: `말투: ${i.detail.tone}`, say: i.front,
      more: [el('p', { ruby: i.detail.explain }), example({ jp: i.detail.full, sound: i.full, ko: i.detail.ko })],
    }),
    proverb: (i) => ({
      front: i.front, size: 'is-long', sound: i.sound, meaning: i.meaning, meta: i.reading, say: i.front,
      more: [el('p', {}, `직역하면 "${i.detail.literal}"`), el('p', {}, `${i.detail.when} 써요.`)],
    }),
    sentence: (i) => ({ front: i.jp, size: 'is-sentence', sound: i.sound, meaning: i.meaning, meta: `표시한 곳에 ${i.char}가 들어 있어요.`, say: i.front, more: [] }),
  };
  /** 한자와 문형은 서버가 그려 둔 카드를 쓴다. */
  const sayOf = { kanji: (i) => i.detail.ex.reading, grammar: (i) => i.detail.full, usage: (i) => i.detail.full };

  function show() {
    const item = items[at];
    const drawn = $(`card-${at}`);
    player?.stop();
    player = strokes[item.front] ? StrokeView.player(item.front, strokes[item.front]) : null;
    const board = player ? el('div', { class: 'learn-strokes' }, player.node, el('button', { type: 'button', class: 'btn btn-light btn-sm', onclick: () => player.play() }, '획순 다시 보기')) : null;
    const card = $('card');
    card.classList.remove('is-in'); void card.offsetWidth; card.classList.add('is-in');
    card.classList.toggle('is-study', Boolean(drawn));
    let say;
    if (drawn) {
      say = sayOf[item.type](item);
      const box = el('div', { class: item.type === 'kanji' ? 'kanji-study' : 'pattern-study' });
      box.append(drawn.content.cloneNode(true));
      card.replaceChildren(...[board, box].filter(Boolean));
    } else {
      const face = faces[item.type](item);
      const more = face.more.filter(Boolean);
      say = face.say;
      card.replaceChildren(...[
        board, item.detail.pic ? App.pic(item.detail.pic, 'learn-pic') : null,
        player ? null : el('div', { class: `learn-front ${face.size || ''}`, lang: 'ja', ruby: face.front }),
        sound(face.sound), el('p', { class: 'learn-meaning' }, face.meaning),
        face.meta ? el('p', { class: 'learn-meta' }, face.meta) : null, more.length ? el('div', { class: 'learn-more' }, ...more) : null].filter(Boolean));
    }
    if (item.id) card.append(App.star(item.id, item.starred));
    player?.play();
    $('learn-count').textContent = `${at + 1}/${items.length}`;
    $('track').style.setProperty('--p', ((at + 1) / items.length) * 100);
    $('prev').disabled = at === 0;
    $('next').textContent = at === items.length - 1 ? '다 배웠어요' : '다음';
    $('speak').onclick = () => App.say(say);
    window.scrollTo(0, 0);
    App.say(say);
  }

  /** 마지막 장 다음: 바로 퀴즈로 넘기지 않고 다시 볼지 고르게 한다. */
  function end() {
    player?.stop(); player = null;
    $('learn-nav').hidden = true; $('learn-skip').hidden = true;
    const gain = el('p', { class: 'learn-meta' });
    $('card').classList.remove('is-study');
    $('card').replaceChildren(App.nori('wow'), el('h2', {}, `${items.length}장을 다 배웠어요!`), gain, el('p', {}, '바로 풀어 보면 훨씬 오래 남아요.'),
      el('div', { class: 'result-actions has-next' },
        el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => { at = 0; $('learn-nav').hidden = false; $('learn-skip').hidden = false; show(); } }, '처음부터 다시 보기'),
        el('a', { class: 'btn btn-light btn-lg', href: back }, '나중에 풀기'), el('a', { class: 'btn btn-primary btn-lg result-next', href: quiz }, '계속하기', el('small', {}, '배운 것 바로 풀기'))));
    window.scrollTo(0, 0);
    App.chime('clear');
    App.post('/api/learned', { key }).then((r) => { if (r.xp) gain.textContent = `경험치 +${r.xp}`; }).catch((err) => { gain.textContent = err.message; });
  }
  function go(step) {
    if ($('learn-nav').hidden) return;
    if (at + step >= items.length) { end(); return; }
    at = Math.max(0, at + step);
    show();
  }
  $('prev').addEventListener('click', () => go(-1));
  $('next').addEventListener('click', () => go(1));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });
  App.voiceReady.then((ok) => { if (!ok && $('speak')) $('speak').disabled = true; });
  show();
})();
