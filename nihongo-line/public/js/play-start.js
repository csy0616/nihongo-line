/* 시작 화면을 보여 준 뒤 게임을 연다 */
(() => {
  const { data } = Play;
  const { el } = App;
  const root = document.getElementById('game');
  const HOW = {
    rain: '글자가 땅에 닿기 전에 알맞은 답을 누르세요. 다섯 번 놓치면 끝나요.',
    mole: '위에 나온 말과 맞는 두더지를 잡으세요. 잘못 잡으면 기회가 줄어요.',
    match: '일본어와 뜻을 짝지어 없애세요.',
    memory: '카드를 뒤집어 일본어와 뜻의 짝을 찾으세요.',
    speed: '시간이 다 가기 전에 최대한 많이 맞히세요.',
    boss: '맞히면 공격하고, 틀리거나 늦으면 공격을 받아요. 보스를 쓰러뜨리세요!',
  };
  if (!data.cards.length) { root.replaceChildren(App.alertBox('낼 문제가 없어요.', '/games', '게임 목록으로')); return; }
  const go = (options) => { root.replaceChildren(); Games[data.game](root, data.cards, options); };
  const typed = data.game === 'rain' && data.cards.every((c) => c.typed);
  root.replaceChildren(el('section', { class: 'game-intro' }, data.game === 'boss' ? App.pic(data.boss, 'boss-pic') : App.nori('happy'), el('p', {}, HOW[data.game]),
    el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => go({}) }, '시작'),
    typed ? el('button', { type: 'button', class: 'btn btn-light btn-lg', onclick: () => go({ typing: true }) }, '로마자로 치면서 하기') : null));
})();
