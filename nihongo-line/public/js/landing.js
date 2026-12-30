/* 가입 전에 바로 풀어 보는 맛보기 문제 */
(() => {
  const words = [
    { kana: 'ねこ', hint: 'ね는 네, こ는 코', answer: '고양이', wrong: ['강아지', '물고기'] },
    { kana: 'すし', hint: 'す는 스, し는 시', answer: '초밥', wrong: ['라면', '우동'] },
    { kana: 'そら', hint: 'そ는 소, ら는 라', answer: '하늘', wrong: ['바다', '산'] },
  ];
  const $ = (id) => document.getElementById(id);
  let at = 0;
  function show() {
    const w = words[at];
    $('try-kana').textContent = w.kana;
    $('try-sub').textContent = w.hint;
    $('try-choices').replaceChildren(...App.shuffle([w.answer, ...w.wrong]).map((c) =>
      App.el('button', { type: 'button', class: 'answer', onclick: (e) => pick(e.target, c) }, c)));
  }
  function pick(btn, choice) {
    const w = words[at];
    if (choice !== w.answer) { btn.classList.add('is-wrong'); btn.disabled = true; App.chime('wrong'); return; }
    App.chime('right');
    btn.classList.add('is-right');
    $('try-choices').querySelectorAll('button').forEach((b) => { b.disabled = true; });
    at += 1;
    if (at === words.length) {
      $('try-ask').textContent = '벌써 세 단어를 읽었어요. 이제 출발해 볼까요?';
      App.confetti();
      return;
    }
    $('try-ask').textContent = `${w.kana}는 ${w.answer}. 이건요?`;
    setTimeout(show, 900);
  }
  show();
})();
