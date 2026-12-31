/* 활용 연습실 */
(() => {
  const { words, forms } = App.data();
  const { el } = App;
  const $ = (id) => document.getElementById(id);
  let list = [];
  function pickKind(kind) {
    list = words.filter((w) => w.kind === kind);
    document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === kind));
    $('word').replaceChildren(...list.map((w, i) => el('option', { value: i }, `${Ruby.toPlain(w.front)}  ${w.meaning}`)));
    show(0);
  }
  function show(i) {
    const w = list[i];
    $('lab-word').replaceChildren(el('strong', { lang: 'ja', ruby: w.front }), el('span', { class: 'ko-sound' }, w.said), el('span', {}, `${w.meaning}, ${w.group}`));
    $('lab-why').textContent = '궁금한 모양을 눌러 보세요.';
    $('lab-forms').replaceChildren(...w.forms.map((f) => {
      const b = el('button', { type: 'button', onclick: () => {
        $('lab-forms').querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
        $('lab-why').innerHTML = Ruby.toHtml(f.why);
        App.say(Ruby.toPlain(f.text));
      } }, el('small', { ruby: `${forms[f.f].name}  ${forms[f.f].ko}` }), el('span', { lang: 'ja', ruby: f.text }), el('span', { class: 'ko-sound' }, f.said));
      return b;
    }));
  }
  document.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => pickKind(b.dataset.kind)));
  $('word').addEventListener('change', (e) => show(Number(e.target.value)));
  $('drill').addEventListener('submit', (e) => {
    e.preventDefault();
    const picked = [...e.target.querySelectorAll('input:checked')].map((x) => x.value);
    const old = e.target.querySelector('[role=alert]');
    old?.remove();
    if (!picked.length || picked.join(',').length > 34) {
      e.target.append(el('p', { role: 'alert', class: 'mt-2' }, picked.length ? '고른 모양이 너무 많아요. 몇 개만 빼 주세요.' : '하나 이상 골라 주세요.'));
      return;
    }
    window.location.href = `/quiz?mode=set&source=conj:${picked.join(',')}`;
  });
  pickKind('verb');
})();
