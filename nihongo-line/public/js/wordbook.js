/* 단어장: 가리기, 별표, 그 자리에서 맞히기 */
(() => {
  const { el } = App;
  const book = document.getElementById('book');
  const score = document.getElementById('score');
  document.getElementById('group')?.addEventListener('change', (e) => e.target.form.submit());
  let tried = 0; let right = 0;

  function checker(row) {
    const box = row.querySelector('.book-check');
    if (box.childElementCount) return;
    JSON.parse(row.dataset.choices).forEach((c) => box.append(el('button', { type: 'button', onclick: async (e) => {
      const b = e.currentTarget;
      const all = [...box.children];
      all.forEach((x) => { x.disabled = true; });
      let r;
      try { r = await App.post('/api/wordbook/check', { itemId: Number(row.dataset.id), choice: c }); } catch (err) {
        all.forEach((x) => { x.disabled = false; });
        score.hidden = false; score.textContent = err.message; return;
      }
      all.forEach((x) => { if (x.textContent === r.answer) x.classList.add('is-right'); });
      if (!r.correct) b.classList.add('is-wrong');
      App.chime(r.correct ? 'right' : 'wrong');
      App.say(row.querySelector('[data-say]')?.dataset.say);
      row.classList.add('is-checked');
      tried += 1; if (r.correct) right += 1;
      score.hidden = false; score.textContent = `${tried}개 중 ${right}개 맞혔어요.`;
      if (tried === book.children.length && right / tried >= 0.8) App.confetti();
    } }, c)));
  }
  document.getElementById('modes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    const mode = b.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    book.dataset.view = mode;
    book.querySelectorAll('.is-open').forEach((x) => x.classList.remove('is-open'));
    if (mode === 'check') [...book.children].forEach(checker);
  });
  book.addEventListener('click', async (e) => {
    const row = e.target.closest('li');
    if (!row) return;
    if (e.target.closest('.book-jp, .book-ko')) row.classList.toggle('is-open');
    const star = e.target.closest('.star');
    if (!star) return;
    const on = star.getAttribute('aria-pressed') !== 'true';
    star.setAttribute('aria-pressed', on);
    try { await App.post('/api/wordbook/star', { itemId: Number(row.dataset.id), on }); } catch { star.setAttribute('aria-pressed', !on); }
  });
})();
