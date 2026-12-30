/* 후리가나 표기 변환. 서버(EJS)와 브라우저가 같은 파일을 쓴다.
   입력: "{私/わたし}は{学生/がくせい}です"
   ⟦⟧ 안은 형광펜으로 칠한다. ⟦neg:ない⟧처럼 색을 정할 수 있고, +가 붙으면(⟦neg+:ない⟧) 배우는 문형이라 밑줄도 긋는다.
   ⟪て|테⟫는 설명 글 속의 일본어와 그 한글 발음이다.  */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ruby = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** 후리가나가 붙은 안전한 HTML */
  const toHtml = (text) => escapeHtml(text)
    .replace(/\{([^/{}]+)\/([^/{}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>')
    .replace(/⟦(?:([a-z]+)(\+?):)?([^⟦⟧]+)⟧/g, (_, color, own, body) => `<mark${color ? ` class="hl-${color}${own ? ' is-own' : ''}"` : ''}>${body}</mark>`)
    .replace(/⟪([^|⟪⟫]+)\|([^|⟪⟫]*)⟫/g, '<span class="jp-in"><span lang="ja">$1</span><small class="ko-sound" lang="ko">$2</small></span>');

  /** 표기만 남긴 글자 (음성 합성, 정답 비교용) */
  const toPlain = (text) => String(text).replace(/⟪([^|⟪⟫]+)\|[^|⟪⟫]*⟫/g, '$1').replace(/\{([^/{}]+)\/([^/{}]+)\}/g, '$1').replace(/⟦(?:[a-z]+\+?:)?|⟧/g, '');

  return { toHtml, toPlain, escapeHtml };
});
