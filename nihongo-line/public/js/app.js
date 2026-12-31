/* 모든 화면이 함께 쓰는 기능: 서버 요청, 소리, 화면 설정 */
const App = (() => {
  const data = () => JSON.parse(document.getElementById('data').textContent);

  async function post(url, body = {}) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name=csrf-token]').content },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('서버에 연결할 수 없어요. 앱이 켜져 있는지, 인터넷이 되는지 확인해 주세요.');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.error || '요청을 처리하지 못했어요.'), { status: res.status });
    return json;
  }

  /** 태그를 만든다. html은 Ruby.toHtml을 거친 값만 넣는다. */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'ruby') node.innerHTML = Ruby.toHtml(v);
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, v);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  }

  /* 화면 설정 */
  const pref = {
    read: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    write: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
    get: (k) => (k === 'hangul-all' ? pref.read(k) === 'on' : pref.read(k) !== 'off'),
    set: (k, on) => pref.write(k, on ? 'on' : 'off'),
  };
  /** 한글 발음을 얼마나 보여 줄지 정하는 난이도 */
  const LEVELS = {
    easy: '일본어마다 한글 발음을 전부 보여 줘요.',
    mid: '한글 발음은 접어 둬요. 막힐 때만 발음 단추나 일본어를 누르면 보여요.',
    hard: '한글 발음 없이 일본어만 보고 읽어요.',
  };
  const levelNow = () => (LEVELS[pref.read('level')] ? pref.read('level') : pref.read('hangul') === 'off' ? 'mid' : 'easy');
  const applyFurigana = () => {
    document.documentElement.classList.toggle('no-furigana', !pref.get('furigana'));
    const level = levelNow();
    document.documentElement.classList.toggle('no-hangul', level === 'hard');
    document.documentElement.classList.toggle('hangul-tap', level === 'mid' && !pref.get('hangul-all'));
  };
  applyFurigana();
  const paintPrefs = () => { paintLevel(); document.querySelectorAll('[data-toggle-pref]').forEach((btn) => {
    btn.dataset.label ||= btn.textContent;
    const on = pref.get(btn.dataset.togglePref);
    btn.setAttribute('aria-pressed', on);
    btn.textContent = `${btn.dataset.label} ${on ? '끄기' : '켜기'}`;
  }); };
  function paintLevel() {
    const level = levelNow();
    document.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.level === level));
    document.querySelectorAll('[data-level-note]').forEach((p) => { p.textContent = LEVELS[level]; });
    document.querySelectorAll('[data-level-only]').forEach((x) => { x.hidden = x.dataset.levelOnly !== level; });
  }
  paintPrefs();
  const closeSounds = () => document.querySelectorAll('.ko-sound.is-open').forEach((x) => x.classList.remove('is-open'));
  document.addEventListener('click', (e) => {
    const level = e.target.closest('[data-level]')?.dataset.level;
    if (!level) return;
    pref.write('level', level); closeSounds(); paintPrefs(); applyFurigana();
  });
  // 중간 난이도: 접힌 발음을 누르면 그 자리만 편다. 단추 안에 있어도 답을 고르거나 화면을 옮기지 않는다
  document.addEventListener('click', (e) => {
    if (!document.documentElement.classList.contains('hangul-tap')) return;
    const inline = e.target.closest('.jp-in');
    const sound = e.target.closest('.ko-sound') || (inline && !inline.closest('button, a') ? inline.querySelector('.ko-sound') : null);
    if (!sound || sound.classList.contains('is-open')) return;
    sound.classList.add('is-open');
    e.preventDefault(); e.stopPropagation();
  }, true);
  document.addEventListener('click', (e) => {
    const key = e.target.closest('[data-toggle-pref]')?.dataset.togglePref;
    if (!key) return;
    pref.set(key, !pref.get(key)); paintPrefs(); applyFurigana();
  });

  /* 일본어 음성: 브라우저에 들어 있는 음성 합성을 쓴다 */
  const synth = window.speechSynthesis;
  let voice = null;
  const findVoice = () => { voice = synth?.getVoices().find((v) => /^ja/i.test(v.lang)) || null; return voice; };
  const voiceReady = new Promise((resolve) => {
    if (!synth) return resolve(false);
    if (findVoice()) return resolve(true);
    const timer = setTimeout(() => resolve(Boolean(findVoice())), 800);
    synth.addEventListener?.('voiceschanged', () => { if (findVoice()) { clearTimeout(timer); resolve(true); } });
    return undefined;
  });
  function say(text) {
    if (!text || !voice) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(Ruby.toPlain(text).replace(/[〜…]/g, ''));
    u.lang = 'ja-JP'; u.voice = voice; u.rate = 0.9;
    synth.speak(u);
  }
  /* 청해 대화: 사람마다 목소리나 높이를 다르게 해서 차례로 읽는다 */
  const MAN = /otoya|hattori|ichiro|keita|daichi|naoki/i;
  const WOMAN = /kyoko|o-?ren|haruka|ayumi|sayaka|nanami|aoi|mayu/i;
  const hush = () => synth?.cancel();
  function sayScript(lines, { rate = 0.9, onend } = {}) {
    if (!voice) return;
    synth.cancel();
    const all = synth.getVoices().filter((v) => /^ja/i.test(v.lang));
    const [man, woman] = [all.find((v) => MAN.test(v.name)), all.find((v) => WOMAN.test(v.name))];
    // 긴 말은 문장마다 끊어 읽는다. 한 번에 읽히면 중간에 멈추는 브라우저가 있다
    const parts = lines.flatMap(({ who, jp }) => (Ruby.toPlain(jp).match(/[^。？！]+[。？！]*[」』]?/g) || []).map((text) => ({ who, text })));
    parts.forEach(({ who, text }, i) => {
      const u = new SpeechSynthesisUtterance(text);
      const own = who === '男' ? man : woman;
      u.lang = 'ja-JP'; u.voice = own || voice; u.rate = rate;
      u.pitch = own ? (who === '放' ? 0.9 : 1) : { 男: 0.7, 女: 1.25 }[who] || 1;
      if (i === parts.length - 1 && onend) { u.onend = onend; u.onerror = onend; }
      synth.speak(u);
    });
  }
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-say]');
    if (target) say(target.dataset.say);
  });

  /* 별표: 어느 화면에서나 즐겨찾기에 담고 뺀다 */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-star]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    try { await App.post('/api/wordbook/star', { itemId: Number(b.dataset.star), on }); } catch { b.setAttribute('aria-pressed', !on); }
  });
  const star = (itemId, on, label = '즐겨찾기') => el('button', { type: 'button', class: 'star', 'data-star': itemId, 'aria-pressed': String(Boolean(on)), 'aria-label': label });

  /* 보낸 뒤 화면이 바뀌기 전에 또 누르면 두 번 저장된다(가사 분석은 처음에 몇 초 걸린다). 한 번만 보낸다 */
  const sent = new WeakSet();
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (e.defaultPrevented || form.method !== 'post') return;
    if (sent.has(form)) { e.preventDefault(); return; }
    sent.add(form);
    setTimeout(() => sent.delete(form), 10000);
  });

  /* 효과음: 역 안내음 같은 짧은 음 */
  let audio;
  function chime(kind) {
    if (!pref.get('sound')) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio ||= new Ctx();
    const notes = { right: [659, 988], wrong: [220, 196], clear: [523, 659, 784, 1047], tap: [740] }[kind];
    notes.forEach((freq, i) => {
      const at = audio.currentTime + i * 0.11;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      osc.connect(gain).connect(audio.destination);
      osc.start(at); osc.stop(at + 0.26);
    });
  }

  const shuffle = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  /** 마스코트 노리. 기분은 happy, sad, wow */
  function nori(mood = 'happy') {
    const node = document.getElementById('nori-template').content.firstElementChild.cloneNode(true);
    node.dataset.mood = mood;
    return node;
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 색종이를 뿌린다. 움직임 줄이기를 켠 사람에게는 보여 주지 않는다. */
  function confetti(count = 70) {
    if (calm) return;
    const box = el('div', { class: 'confetti', 'aria-hidden': 'true' });
    const colors = ['#ffd23f', '#ff6b57', '#2369d8', '#1fb67a', '#f0559a', '#fff'];
    for (let i = 0; i < count; i += 1) {
      const p = el('i');
      p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--x:${(Math.random() - 0.5) * 240}px;--r:${Math.random() * 1080}deg;animation-delay:${Math.random() * 0.35}s;animation-duration:${1.6 + Math.random() * 1.4}s`;
      box.append(p);
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 3800);
  }
  const pic = (name, className = '') => el('img', { src: `/img/pic/${name}.svg`, alt: '', class: className });

  const alertBox = (message, href = '/home', label = '노선도로 가기') => el('div', { class: 'result' }, nori('sad'),
    el('p', { role: 'alert' }, message), el('a', { class: 'btn btn-primary', href }, label));

  /** 새로 그린 화면을 잠깐 못 누르게 한다. 빠르게 두 번 누를 때 두 번째가 다음 문제의 답이 되지 않게 한다. */
  const settle = (node) => { node.style.pointerEvents = 'none'; setTimeout(() => { node.style.pointerEvents = ''; }, 300); };

  return { settle, star, paintPrefs, data, post, el, say, sayScript, hush, voiceReady, chime, shuffle, alertBox, nori, confetti, pic, calm };
})();
