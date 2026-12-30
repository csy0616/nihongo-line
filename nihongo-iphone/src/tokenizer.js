/* 일본어 형태소 분석 (kuromoji.js, Apache-2.0). 화면이 멈추지 않게 따로 돈다. */
importScripts('kuromoji.js');
const ready = new Promise((ok, no) => { kuromoji.builder({ dicPath: 'dict/' }).build((err, t) => (err ? no(err) : ok(t))); });
onmessage = async ({ data: { id, text } }) => {
  try { postMessage({ id, tokens: (await ready).tokenize(text) }); } catch (err) { postMessage({ id, error: String(err?.message || err || 'dict') }); }
};
