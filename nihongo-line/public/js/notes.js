/* 복습 노트: 모르는 문제, 오답 정리, 즐겨찾기를 한 화면에서 보고 다시 푼다 */
(() => {
  const data = App.data();
  const { el } = App;
  const root = document.getElementById('notes');
  const TYPE = { kana: '가나', word: '단어', kanji: '한자', grammar: '문법', usage: '어법', proverb: '속담', phrase: '표현', reading: '독해', listening: '청해' };
  const TABS = {
    wrong: { name: '오답 정리', list: () => data.notes.filter((n) => n.open), quiz: '/quiz?mode=set&source=notes:wrong', empty: '정리할 오답이 없어요. 문제를 풀다 틀리면 저절로 담겨요.' },
    unsure: { name: '모르는 문제', list: () => data.notes.filter((n) => n.unsure), quiz: '/quiz?mode=set&source=notes:unsure', empty: '문제를 풀 때 "모르겠어요"나 "이해 안 돼요"를 누르면 여기에 담겨요.' },
    star: { name: '즐겨찾기', list: () => data.stars, quiz: '/quiz?mode=set&source=book:star', empty: '카드나 정답 화면의 별을 누르면 여기에 담겨요.' },
  };
  let tab = Object.keys(TABS).find((t) => TABS[t].list().length) || 'wrong';
  let type = '';

  const change = async (note, body) => { if ('memo' in body) note.memo = body.memo; if (note.id) await App.post(`/api/notes/${note.id}`, body); if (body.solved) data.solved += 1; Object.assign(note, 'known' in body ? { unsure: !body.known } : {}, 'solved' in body ? { open: !body.solved } : {}); };
  /** 단추를 눌러 고친다. 저장하지 못하면 카드를 그대로 두고 까닭을 적는다. */
  const press = (card, note, body) => change(note, body).then(paint, (err) => { card.querySelector('[role=alert]')?.remove(); card.append(el('p', { role: 'alert', class: 'mt-2' }, err.message)); });
  const small = (text, onclick) => el('button', { type: 'button', class: 'btn btn-light btn-sm', onclick }, text);

  function memoBox(note) {
    const input = el('textarea', { class: 'form-control', rows: 2, maxlength: 300, placeholder: '왜 틀렸는지, 어떻게 외울지 적어 두세요', 'aria-label': '메모' });
    input.value = note.memo;
    const state = el('small', { role: 'status' });
    input.addEventListener('change', async () => { try { await change(note, { memo: input.value }); state.textContent = '저장했어요'; } catch (err) { state.textContent = err.message; } });
    return el('details', { class: 'note-memo', open: Boolean(note.memo) }, el('summary', {}, note.memo ? '메모' : '메모 적기'), input, state);
  }
  function noteCard(n) {
    const card = el('li', { class: 'note' },
      el('div', { class: 'note-top' }, el('span', { class: 'note-type' }, TYPE[n.type] || '문제'), el('span', {}, n.wrong ? `${n.wrong}번 틀림` : '담아 둠'),
        n.open ? el('span', { class: 'note-dots', title: '두 번 맞히면 정리돼요', 'aria-label': `두 번 가운데 ${n.streak}번 맞힘` }, ...[0, 1].map((i) => el('i', { class: i < n.streak ? 'on' : '' }))) : null),
      el('p', { class: 'note-ask', lang: n.askLang, ruby: n.ask }),
      n.passage ? el('details', { class: 'more' }, el('summary', {}, '글 보기'), ...n.passage.map(([jp, sound]) => el('div', { class: 'passage', lang: 'ja' }, el('p', { ruby: jp }), sound ? el('span', { class: 'ko-sound', lang: 'ko' }, sound) : null))) : null,
      n.script ? el('details', { class: 'more' }, el('summary', {}, '들은 말 보기'), el('ol', { class: 'script' }, ...n.script.map((l) => el('li', {}, el('b', {}, { 男: '남', 女: '여' }[l.who] || ''), el('button', { type: 'button', class: 'say', lang: 'ja', 'data-say': l.jp, ruby: l.count ? `${l.jp}番` : l.jp }), l.sound ? el('span', { class: 'ko-sound' }, l.sound) : null)))) : null,
      n.prompt ? el('p', { class: 'note-prompt', lang: n.lang, ruby: n.prompt }) : null, n.said ? el('p', { class: 'ko-sound' }, n.said) : null, n.sub ? el('p', { class: 'note-sub' }, n.sub) : null,
      n.picked ? el('p', { class: 'note-mine' }, el('b', {}, '내 답'), el('s', { ruby: n.picked })) : null,
      n.right ? el('p', { class: 'note-right' }, el('b', {}, '정답'), el('span', { lang: n.rightLang, ruby: n.right }), n.rightSaid ? el('span', { class: 'ko-sound' }, n.rightSaid) : null) : null,
      el('div', { class: 'note-why' }, el('button', { type: 'button', class: 'say', 'data-say': n.speech, ruby: n.title }), n.body ? el('p', { ruby: n.body }) : null, n.ko ? el('details', { class: 'more' }, el('summary', {}, '우리말로 보기'), el('p', {}, n.ko)) : null),
      memoBox(n),
      el('div', { class: 'note-tools' }, n.unsure ? small('이제 알아요', () => press(card, n, { known: true })) : null, n.open ? small('정리 끝', () => press(card, n, { solved: true })) : null));
    return card;
  }
  const itemCard = (i, starred) => el('li', { class: 'note is-item' },
    el('div', { class: 'note-top' }, el('span', { class: 'note-type' }, TYPE[i.type]), i.wrong ? el('span', {}, `${i.wrong}번 틀림`) : null, App.star(i.itemId, starred)),
    el('button', { type: 'button', class: 'note-prompt say', 'data-say': i.speech, lang: 'ja', ruby: i.front }), i.sound ? el('p', { class: 'ko-sound' }, i.sound) : null,
    el('p', { class: 'note-mean' }, i.meaning), i.sub ? el('p', { class: 'note-sub', lang: 'ja', ruby: i.sub }) : null, i.href ? el('a', { href: i.href }, '자세히 보기') : null);

  function paint() {
    const all = TABS[tab].list();
    const kinds = [...new Set(all.map((n) => n.type))];
    if (!kinds.includes(type)) type = '';
    const list = all.filter((n) => !type || n.type === type);
    const weak = tab === 'wrong' ? data.weak.filter((n) => !type || n.type === type) : [];
    root.replaceChildren(
      el('div', { class: 'note-tabs', role: 'group', 'aria-label': '무엇을 볼까요' }, ...Object.entries(TABS).map(([key, t]) => el('button', { type: 'button', 'data-tab': key, 'aria-pressed': String(key === tab), onclick: () => { tab = key; type = ''; paint(); } }, el('strong', {}, String(t.list().length)), t.name))),
      kinds.length > 1 ? el('div', { class: 'chips mb-3' }, ...['', ...kinds].map((k) => el('button', { type: 'button', class: 'chip-button is-small', 'aria-pressed': String(k === type), onclick: () => { type = k; paint(); } }, k ? TYPE[k] : '전부'))) : '',
      list.length ? el('ul', { class: 'note-list' }, ...list.map((n) => (tab === 'star' ? itemCard(n, true) : noteCard(n)))) : el('p', { class: 'empty' }, TABS[tab].empty),
      weak.length ? el('section', {}, el('h2', {}, '예전부터 자주 틀린 것'), el('ul', { class: 'note-list' }, ...weak.map((n) => itemCard(n, false))), el('p', {}, el('a', { href: '/quiz?mode=weak' }, '이것만 퀴즈로 풀기'))) : '',
      data.solved && tab === 'wrong' ? el('p', { class: 'note-solved' }, `지금까지 오답 ${data.solved}개를 정리했어요.`) : '',
      el('div', { class: 'sticky-go' },
        data.notes.length ? el('a', { class: 'btn btn-light btn-lg', href: '/quiz?mode=set&source=notes:all' }, '섞어서 풀기') : '',
        list.length ? el('a', { class: 'btn btn-primary btn-lg', id: 'again', href: TABS[tab].quiz }, `${TABS[tab].name} 다시 풀기`) : ''));
    App.paintPrefs();
  }
  paint();
})();
