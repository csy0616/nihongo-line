/* 획순 그림. 배우기 화면과 쓰기 화면이 함께 쓴다. */
const StrokeView = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, props = {}) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
    return node;
  };
  /** 가운데 점선이 있는 원고지 칸 */
  function board(label) {
    const root = svg('svg', { viewBox: '0 0 109 109', class: 'stroke-board', role: 'img', 'aria-label': label });
    root.append(svg('path', { d: 'M54.5 3v103M3 54.5h103', class: 'cross' }));
    return root;
  }
  const line = (d, className) => svg('path', { d, class: className });

  /** 한 획을 붓이 지나가듯 그린다. */
  function draw(path, ms) {
    const length = path.getTotalLength();
    if (App.calm) return Promise.resolve();
    path.style.strokeDasharray = `${length} ${length}`;
    const anim = path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration: ms, easing: 'ease-in-out', fill: 'backwards' });
    return anim.finished.then(() => { path.style.strokeDasharray = ''; }).catch(() => {});
  }
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  /**
   * 획순을 처음부터 끝까지 보여 준다.
   * @returns {{ node: SVGElement, play: () => Promise<void>, stop: () => void }}
   */
  function player(char, paths) {
    const node = board(`${char} 획순, 모두 ${paths.length}획`);
    const guide = svg('g');
    paths.forEach((d) => guide.append(line(d, 'guide')));
    const ink = svg('g');
    node.append(guide, ink);
    let run = 0;
    async function play() {
      run += 1;
      const mine = run;
      ink.replaceChildren();
      for (const [i, d] of paths.entries()) {
        const p = line(d, 'ink is-now');
        const [x, y] = Strokes.toPoints(d, 3)[0];
        const number = svg('text', { x: Math.max(5, x - 5), y: Math.max(8, y - 1), class: 'stroke-number' });
        number.textContent = i + 1;
        ink.append(p, number);
        await draw(p, 280 + Math.min(p.getTotalLength() * 5, 520));
        if (mine !== run) return;
        p.classList.remove('is-now');
        await wait(App.calm ? 350 : 110);
        if (mine !== run) return;
      }
    }
    return { node, play, stop: () => { run += 1; } };
  }
  return { svg, board, line, draw, player, wait };
})();
