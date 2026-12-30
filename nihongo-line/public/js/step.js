/* 한자 단 화면: 읽기나 뜻을 가리고 외우기 */
(() => {
  const box = document.getElementById('cover');
  document.querySelectorAll('[data-cover]').forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    box.classList.toggle(`hide-${b.dataset.cover}`, on);
    box.querySelectorAll('.is-open').forEach((x) => x.classList.remove('is-open'));
  }));
  box.addEventListener('click', (e) => e.target.closest('[data-word]')?.classList.toggle('is-open'));
})();
