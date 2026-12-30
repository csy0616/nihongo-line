/* 아이폰은 손가락으로 누른 순간에만 소리를 켤 수 있다. 첫 터치에 미리 켜 두고 같은 소리판을 계속 쓴다. */
(() => {
  const Real = window.AudioContext || window.webkitAudioContext;
  let shared = null;
  if (Real) window.AudioContext = function AudioContext() { shared ||= new Real(); return shared; };
  const synth = window.speechSynthesis;
  if (synth && !synth.addEventListener) synth.addEventListener = (type, fn) => { synth[`on${type}`] = fn; };
  // 목소리 목록이 늦게 오는 폰이 있어 몇 번 더 물어본다
  let asked = 0;
  const ask = synth && setInterval(() => { asked += 1; if (synth.getVoices().length) { if (synth.dispatchEvent) synth.dispatchEvent(new Event('voiceschanged')); else synth.onvoiceschanged?.(); clearInterval(ask); } else if (asked > 20) clearInterval(ask); }, 500);
  Map.groupBy ||= (list, key) => { const m = new Map(); let i = 0; for (const x of list) { const k = key(x, i); i += 1; if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; }; // iOS 17.4보다 낮은 폰
  let spoken = false;
  const wake = () => {
    if (Real) { shared ||= new Real(); if (shared.state !== 'running') shared.resume().catch(() => {}); }
    if (synth && !spoken) { spoken = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  };
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, wake, { capture: true, passive: true });
})();
