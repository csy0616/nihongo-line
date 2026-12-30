/* 게임 목록: 고른 묶음을 게임 주소에 넣는다 */
(() => {
  const deck = document.getElementById('deck');
  const paint = () => document.querySelectorAll('[data-game]').forEach((a) => { a.href = `/games/play/${a.dataset.game}?deck=${deck.value}`; a.hidden = deck.value.startsWith('reading') && ['rain', 'match', 'memory'].includes(a.dataset.game); });
  deck.addEventListener('change', paint);
  paint();
})();
