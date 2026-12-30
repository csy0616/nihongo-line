/* 문법과 노래 화면: 틀린 문장 고치기, 들은 문형 표시하기 */
document.querySelectorAll('[data-fix]').forEach((b) => b.addEventListener('click', () => {
  const answer = b.querySelector('.fix-right');
  answer.hidden = !answer.hidden;
  b.setAttribute('aria-expanded', !answer.hidden);
  if (!answer.hidden) App.chime('tap');
}));
document.querySelectorAll('[data-heard]').forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', on);
  if (!on) return;
  App.chime('right');
  if (![...document.querySelectorAll('[data-heard]')].some((x) => x.getAttribute('aria-pressed') !== 'true')) App.confetti();
}));
