/* 목표 정하기: 코스나 날짜를 바꾸면 하루 분량을 바로 계산해 보여 준다 */
(() => {
  const { options, today, heavy, easy } = App.data();
  const { el } = App;
  const form = document.getElementById('plan-form');
  const target = document.getElementById('target');
  const day = 86400000;
  const add = (date, n) => new Date(Date.parse(date) + n * day).toISOString().slice(0, 10);

  function paint() {
    const course = form.elements.course.value;
    const grades = options[course];
    const single = Object.keys(grades).length === 1;
    document.getElementById('grade-field').hidden = single;
    const { left, minutes } = single ? Object.values(grades)[0] : grades[form.elements.gradeTo.value];
    const days = Math.round((Date.parse(target.value) - Date.parse(today)) / day) + 1;
    form.querySelectorAll('[data-date]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.date === target.value));
    const box = document.getElementById('preview');
    if (!(days > 0)) { box.replaceChildren(el('p', {}, '오늘이나 그 뒤의 날짜를 골라 주세요.')); return; }
    if (!left) { box.replaceChildren(App.nori('wow'), el('p', {}, '이 코스는 벌써 다 끝냈어요! 다른 코스를 골라 보세요.')); return; }
    const perDay = Math.ceil(minutes / days);
    const tooMuch = perDay > heavy;
    const relaxed = add(today, Math.max(1, Math.ceil(minutes / easy)) - 1);
    box.replaceChildren(App.nori(tooMuch ? 'sad' : 'happy'), el('div', {},
      el('p', { class: 'preview-main' }, `하루 ${Math.ceil(left / days)}걸음, 약 ${perDay}분`),
      el('p', {}, `${days}일 동안 모두 ${left}걸음을 가요. 복습 시간은 따로 조금 더 필요해요.`),
      tooMuch ? el('p', {}, '하루에 외우기에는 많은 양이에요. ', el('button', { type: 'button', class: 'chip-button', onclick: () => { target.value = relaxed; paint(); } }, `${Number(relaxed.slice(5, 7))}월 ${Number(relaxed.slice(8))}일로 늦추면 하루 ${easy}분`)) : null));
  }
  form.addEventListener('input', paint);
  form.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => { target.value = b.dataset.date; paint(); }));
  paint();
})();
