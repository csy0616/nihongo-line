/* 어떤 기기에서 열었는지. 설치 방법과 소리 설정 안내가 기기마다 다르다. */
const agent = navigator.userAgent;
// 아이패드의 Safari는 자기를 맥이라고 소개한다. 손가락으로 누를 수 있으면 아이패드다
const ipad = /iPad/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ios = ipad || /iPhone|iPod/.test(agent);
const android = !ios && /Android/.test(agent);
module.exports = { ipad, ios, android, kind: ipad ? 'ipad' : ios ? 'iphone' : android ? 'android' : 'pc' };
