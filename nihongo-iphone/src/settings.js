/* 백업과 설정 화면 */
(() => {
  const $ = (id) => document.getElementById(id);
  const fail = (err) => Phone.toast(err.message || '하지 못했어요. 다시 해 주세요.');
  $('install').hidden = Phone.standalone();
  const paintInstall = () => { $('install-now').hidden = !Phone.canInstall(); };
  $('install-now').addEventListener('click', () => Phone.install().catch(fail));
  document.addEventListener('install-state', paintInstall); paintInstall();
  let ready = null; // 공유 창은 누른 순간에만 열 수 있어서 파일을 미리 만들어 둔다
  Phone.makeBackup().then((f) => { ready = f; }, fail);
  const saved = (where) => { Phone.saved(); $('last-backup').textContent = `방금 백업했어요. ${where} 잘 저장됐는지 확인하세요.`; };
  $('export').addEventListener('click', async () => {
    if (!ready) { Phone.toast('파일을 만들고 있어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    if (navigator.canShare?.({ files: [ready] })) {
      try { await navigator.share({ files: [ready] }); saved('"파일" 앱이나 메일에'); } catch (err) { if (err.name !== 'AbortError') fail(err); }
      return;
    }
    const a = App.el('a', { href: URL.createObjectURL(ready), download: ready.name }); a.click(); saved('"다운로드" 폴더에');
  });
  let picked = null;
  $('import').addEventListener('change', async (e) => {
    try {
      picked = await Phone.restore(e.target);
      $('import-ask').firstElementChild.textContent = `${new Date(picked.at).toLocaleString('ko-KR')}에 만든 백업이에요. 경험치 ${picked.xp.toLocaleString()}. 지금 이 기기에 있는 기록은 이 백업으로 바뀌어요.`;
      $('import-ask').hidden = false;
    } catch (err) { fail(err); }
    e.target.value = '';
  });
  $('import-yes').addEventListener('click', () => picked?.apply().catch(fail));
  $('import-no').addEventListener('click', () => { picked = null; $('import-ask').hidden = true; });
  $('personal').addEventListener('change', (e) => Phone.personal(e.target).catch(fail));
  $('wipe').addEventListener('click', () => { $('wipe-ask').hidden = false; });
  $('wipe-no').addEventListener('click', () => { $('wipe-ask').hidden = true; });
  $('wipe-yes').addEventListener('click', () => Phone.wipe().catch(fail));
  const paint = (s) => {
    if (s.app) { $('offline-app').textContent = '앱을 모두 받았어요. 인터넷 없이도 열려요.'; $('offline-app').className = 'is-ok'; }
    if (s.dict) { $('offline-dict').textContent = '가사 사전도 받았어요.'; $('offline-dict').className = 'is-ok mb-0'; }
  };
  // http://192.168.…처럼 https가 아닌 주소에서는 앱을 받아 둘 수 없다
  if (!('serviceWorker' in navigator)) { $('offline-app').textContent = '이 주소에서는 인터넷 없이 열 수 없어요. https로 시작하는 주소에서 열어 주세요.'; $('offline-dict').hidden = true; }
  paint(Phone.offline()); document.addEventListener('offline-state', (e) => paint(e.detail));
})();
