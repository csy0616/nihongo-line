/* 노래 화면: 가사 분석에서 발음이나 뜻 가리기 */
document.querySelectorAll('[data-hide]').forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', on);
  document.getElementById('lyric-lines').classList.toggle(`hide-${b.dataset.hide}`, on);
}));
