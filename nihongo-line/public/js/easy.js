/* 한눈 문법: 정중한 말과 편한 말 바꿔 보기 */
document.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-style]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.style; });
}));
