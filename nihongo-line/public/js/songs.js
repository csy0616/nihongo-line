/* 노래 목록: 가사 분석을 바로 해 볼 수 있게, 직접 쓴 연습용 가사를 채워 준다 */
document.getElementById('sample').addEventListener('click', () => {
  const fill = { title: '朝の電車', artist: '니혼고선', url: '', lyrics: `朝の電車に揺られながら
아침 전철에 흔들리면서
昨日の夢を思い出していた
어제 꾼 꿈을 떠올리고 있었어
言えなかった言葉がまだ
하지 못한 말이 아직
胸の中で光っている
가슴 속에서 빛나고 있어

君に会いたい 会いに行こう
너를 만나고 싶어, 만나러 가자
もう迷わない 泣かないよ
이제 헤매지 않아, 울지 않을 거야
この線路が続く限り
이 선로가 이어지는 한
歌いながら歩いていける
노래하며 걸어갈 수 있어` };
  for (const [id, value] of Object.entries(fill)) document.getElementById(id).value = value;
  document.querySelector('.song-form .btn').focus();
});
