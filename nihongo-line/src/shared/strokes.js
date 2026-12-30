/* 획 비교. KanjiVG의 경로를 점으로 바꾸고, 손으로 그은 획과 견준다. 서버(시험)와 브라우저가 함께 쓴다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Strokes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const SIZE = 109; // KanjiVG 좌표계의 한 변
  const N = 24;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lengthOf = (pts) => pts.slice(1).reduce((sum, p, i) => sum + dist(p, pts[i]), 0);

  /** 점 사이의 간격이 같도록 n개로 다시 나눈다. */
  function resample(pts, n = N) {
    const total = lengthOf(pts);
    if (total === 0) return Array.from({ length: n }, () => [...pts[0]]);
    const out = [pts[0]];
    let walked = 0;
    let i = 1;
    for (let k = 1; k < n - 1; k += 1) {
      const goal = (total * k) / (n - 1);
      while (i < pts.length - 1 && walked + dist(pts[i - 1], pts[i]) < goal) { walked += dist(pts[i - 1], pts[i]); i += 1; }
      const step = dist(pts[i - 1], pts[i]) || 1;
      const t = (goal - walked) / step;
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  /** SVG 경로(M, C, S, L, Q, Z)를 점으로 바꾼다. */
  function toPoints(d, n = N) {
    const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
    const pts = [];
    let at = [0, 0]; let ctrl = null; let cmd = ''; let i = 0;
    const num = () => Number(tokens[i++]);
    const pair = (rel) => { const x = num(); const y = num(); return rel ? [at[0] + x, at[1] + y] : [x, y]; };
    const curve = (a, b, c, e) => {
      for (let k = 1; k <= 12; k += 1) {
        const t = k / 12; const u = 1 - t;
        pts.push([0, 1].map((j) => u ** 3 * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t ** 3 * e[j]));
      }
    };
    while (i < tokens.length) {
      if (/[a-zA-Z]/.test(tokens[i])) { cmd = tokens[i]; i += 1; if (/z/i.test(cmd)) continue; }
      const rel = cmd === cmd.toLowerCase();
      const kind = cmd.toUpperCase();
      if (kind === 'M') { at = pair(rel); pts.push(at); ctrl = null; cmd = rel ? 'l' : 'L'; }
      else if (kind === 'L') { at = pair(rel); pts.push(at); ctrl = null; }
      else if (kind === 'C' || kind === 'S') {
        const c1 = kind === 'C' ? pair(rel) : ctrl ? [2 * at[0] - ctrl[0], 2 * at[1] - ctrl[1]] : at;
        const c2 = pair(rel); const end = pair(rel);
        curve(at, c1, c2, end); ctrl = c2; at = end;
      } else i += 1;
    }
    return resample(pts, n);
  }

  const average = (a, b) => a.reduce((sum, p, i) => sum + dist(p, b[i]), 0) / a.length;
  /** 두 획이 얼마나 다른지. 시작점과 끝점이 어긋나면 더 크게 본다. */
  const gap = (a, b) => average(a, b) * 0.6 + (dist(a[0], b[0]) + dist(a[N - 1], b[N - 1])) * 0.2;
  const TOLERANCE = 17;

  /**
   * 그은 획을 채점한다.
   * @param {number[][]} drawn 그은 점들 (0~109 좌표)
   * @param {number[][][]} targets 모든 획의 점들
   * @param {number} index 지금 그을 차례인 획
   * @returns {{ok: boolean, reason?: 'short'|'direction'|'order'|'place'}}
   */
  function judge(drawn, targets, index) {
    if (!drawn.length) return { ok: false, reason: 'short' };
    const target = targets[index];
    const want = lengthOf(target);
    const have = lengthOf(drawn);
    if (have < want * 0.4 && want > 12) return { ok: false, reason: 'short' };
    const mine = resample(drawn);
    const back = [...mine].reverse();
    const forward = gap(mine, target);
    const reverse = gap(back, target);
    // 나란한 획이 많은 글자에서는 다음 획과 훨씬 더 닮았는지도 본다
    const nearest = Math.min(Infinity, ...targets.slice(index + 1).map((t) => Math.min(gap(mine, t), gap(back, t))));
    if (nearest < 12 && nearest + 4 < Math.min(forward, reverse)) return { ok: false, reason: 'order' };
    if (forward <= TOLERANCE && (forward <= reverse || want < 12)) return { ok: true };
    if (reverse <= TOLERANCE && reverse < forward) return { ok: false, reason: 'direction' };
    return { ok: false, reason: 'place' };
  }

  return { SIZE, toPoints, resample, judge };
});
