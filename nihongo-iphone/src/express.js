/* 원래 앱의 라우터를 그대로 쓰기 위한 아주 작은 Express. 필요한 것만 있다. */
const compile = (path) => {
  const names = [];
  const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; })}/?$`);
  return (url) => { const m = re.exec(url); return m && Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])); };
};
function Router() {
  const stack = [];
  const add = (method) => (path, ...handlers) => { const match = compile(path); stack.push({ method, match, handlers }); };
  return {
    get: add('GET'), post: add('POST'), use: (...handlers) => stack.push({ handlers }),
    async handle(req, res) {
      for (const { method, match, handlers } of stack) {
        if (method && method !== req.method) continue;
        const params = match ? match(req.path) : {};
        if (!params) continue;
        req.params = params;
        for (const h of handlers) {
          let next = false; let error = null;
          await h(req, res, (e) => { next = true; error = e; });
          if (error) throw error;
          if (res.done) return true;
          if (!next) return true;
        }
      }
      return false;
    },
  };
}
module.exports = Object.assign(() => { throw new Error('app은 server.js가 만든다'); }, { Router });
