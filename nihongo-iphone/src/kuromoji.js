/* 가사 분석기의 자리를 대신한다. 큰 사전은 따로 떨어진 작업 공간(worker)에서 읽고, 다 쓰면 메모리를 비운다.
   한 번 나눈 줄은 폰에 저장해 두어 다음부터는 사전 없이 바로 열린다. */
const store = require('./store');

const KEEP = ['surface_form', 'pos', 'pos_detail_1', 'pos_detail_2', 'pos_detail_3', 'conjugated_type', 'conjugated_form', 'basic_form', 'reading', 'pronunciation'];
let worker = null; let waiting = new Map(); let no = 0; let rest;
function stop(err) {
  worker?.terminate(); worker = null;
  for (const [, w] of waiting) w.no(err); waiting = new Map();
}
function ask(text) {
  clearTimeout(rest);
  if (!worker) {
    worker = new Worker('tokenizer.js');
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id); waiting.delete(data.id);
      // 사전을 못 읽은 작업 공간은 계속 못 읽는다. 버려야 인터넷이 돌아온 뒤 다시 받는다
      if (data.error) { w?.no(new Error(data.error)); stop(new Error(data.error)); return; }
      w?.ok(data.tokens);
      if (!waiting.size) rest = setTimeout(() => { if (!waiting.size) stop(); }, 20000);
    };
    worker.onerror = () => stop(new Error('worker'));
  }
  no += 1; const id = no;
  return new Promise((ok, fail) => { waiting.set(id, { ok, no: fail }); worker.postMessage({ id, text }); });
}
async function tokenize(text) {
  const { HttpError } = require('@app/middleware/errors');
  const saved = await store.get(text, 'tokens');
  if (saved) return saved;
  let tokens;
  try { tokens = (await ask(text)).map((t) => Object.fromEntries(KEEP.map((k) => [k, t[k]]))); } catch {
    throw new HttpError(503, '가사 사전을 읽지 못했어요. 인터넷에 연결한 뒤 다시 열어 주세요. 사전은 한 번만 받으면 돼요.');
  }
  await store.put(text, tokens, 'tokens');
  return tokens;
}
module.exports = { builder: () => ({ build: (cb) => cb(null, { tokenize }) }) };
