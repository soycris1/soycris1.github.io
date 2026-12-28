/* Púa: trabaja una grabación fuera de la pantalla: separa, analiza, mezcla y cuadra partituras. */
import '../analysis.js?v=27';
import * as ort from '../ort/ort.webgpu.bundle.min.mjs';
const A = self.PuaLab, MODEL = 'https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx/resolve/main/htdemucs_6s.onnx', N = 343980, KEYS = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
ort.env.wasm.wasmPaths = new URL('../ort/', import.meta.url).href; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const post = (m, t) => self.postMessage(m, t || []); let sep = null, bp = null, cur = null;

async function fetchModel(url) {
  let c = null; try { c = await caches.open('pua-modelos-v1'); const h = await c.match(url); if (h) { post({ type: 'dl', p: 1, cached: true }); return await h.arrayBuffer(); } } catch {}
  const r = await fetch(url).catch(() => { throw new Error('I couldn\'t download the separation model. Check your connection'); }); if (!r.ok) throw new Error('I couldn\'t download the separation model (' + r.status + ')');
  const total = +r.headers.get('Content-Length') || 285e6, rd = r.body.getReader(), parts = []; let n = 0, last = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n - last > 2e6) { last = n; post({ type: 'dl', p: Math.min(1, n / total), mb: Math.round(n / 1e6), of: Math.round(total / 1e6) }); } }
  const b = new Blob(parts); if (c) try { await c.put(url, new Response(b)); } catch {} post({ type: 'dl', p: 1 }); return await b.arrayBuffer();
}
async function openSep(url) {
  if (sep) return sep; let gpu = false; try { gpu = !!(self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch {}
  const m = await fetchModel(url); post({ type: 'step', k: 'init' }); const mk = ep => ort.InferenceSession.create(m, { executionProviders: ep, graphOptimizationLevel: ep[0] === 'webgpu' ? 'basic' : 'all' });
  if (gpu) try { sep = { s: await mk(['webgpu', 'wasm']), ep: 'webgpu' }; } catch { gpu = false; } if (!sep) sep = { s: await mk(['wasm']), ep: 'wasm' }; sep.bytes = m; return sep;
}
const i16 = x => { const o = new Int16Array(x.length); for (let i = 0; i < x.length; i++) o[i] = Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))); return o; }, f32 = a => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / 32767; return o; };
async function separate(L, R, url) {
  let S = await openSep(url); const len = L.length, ov = N >> 2, st = N - ov, nc = Math.max(1, Math.ceil(Math.max(0, len - ov) / st)), win = new Float32Array(N).fill(1), out = KEYS.map(() => [new Float32Array(len), new Float32Array(len)]), W = new Float32Array(len);
  for (let i = 0; i < ov; i++) { win[i] = (i + 1) / ov; win[N - 1 - i] = (i + 1) / ov; } post({ type: 'step', k: 'sep', ep: S.ep });
  for (let c = 0; c < nc; c++) {
    const s = c * st, b = new Float32Array(2 * N), n = Math.min(N, len - s); b.set(L.subarray(s, s + n), 0); b.set(R.subarray(s, s + n), N);
    let r; try { r = await S.s.run({ [S.s.inputNames[0]]: new ort.Tensor('float32', b, [1, 2, N]) }); } catch (e) { if (S.ep !== 'webgpu') throw e; S = sep = { s: await ort.InferenceSession.create(S.bytes, { executionProviders: ['wasm'] }), ep: 'wasm', bytes: S.bytes }; post({ type: 'step', k: 'sep', ep: 'wasm' }); r = await S.s.run({ [S.s.inputNames[0]]: new ort.Tensor('float32', b, [1, 2, N]) }); }
    const t = r[S.s.outputNames[0]], d = t.data || await t.getData(); if (!c) { let z = 0; for (let i = 0; i < d.length; i += 997) z += Math.abs(d[i]); if (!isFinite(z)) throw new Error('Separation failed on this graphics card'); }
    for (let k = 0; k < 6; k++) for (let ch = 0; ch < 2; ch++) { const o = out[k][ch], q = (k * 2 + ch) * N; for (let i = 0; i < n; i++) o[s + i] += d[q + i] * win[i]; } for (let i = 0; i < n; i++) W[s + i] += win[i]; post({ type: 'prog', k: 'sep', p: (c + 1) / nc });
  }
  for (const k of out) for (const o of k) for (let i = 0; i < len; i++) if (W[i] > 0) o[i] /= W[i]; const g = k => out[KEYS.indexOf(k)].map(x => A.half(x)); return { drums: g('drums'), bass: g('bass'), vocals: g('vocals'), guitar: g('guitar') };
}
async function pitch() { if (!bp) { const s = await ort.InferenceSession.create(await (await fetch(new URL('../models/basic-pitch.onnx', import.meta.url))).arrayBuffer(), { executionProviders: ['wasm'] }); bp = async b => { const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', b, [1, 43844, 1]) }); return { onset: r['StatefulPartitionedCall:2'].data, note: r['StatefulPartitionedCall:1'].data }; }; } return bp; }
// lo demás = original menos lo separado. La mezcla se arma sobre el original para conservar su calidad
function mix(g) { const { L, R, st } = cur, r = g.rest ?? 1, o = [L, R].map(x => { const y = new Float32Array(x.length); for (let i = 0; i < y.length; i++) y[i] = x[i] * r; return y; }); if (st) for (const k in st) { const d = (g[k] ?? 1) - r; if (Math.abs(d) < 1e-3) continue; for (let c = 0; c < 2; c++) { const u = A.dbl(f32(st[k][c])), y = o[c], n = Math.min(u.length, y.length); for (let i = 0; i < n; i++) y[i] += u[i] * d; } } return o; }
self.onmessage = async e => {
  const m = e.data; try {
    if (m.cmd === 'run') {
      const hl = A.half(m.L), hr = A.half(m.R), full = A.mono(hl, hr); let st = null, src = { full };
      if (m.sep) { const s = await separate(m.L, m.R, m.url || MODEL), M = {}; for (const k in s) M[k] = A.mono(...s[k]); const rest = full.slice(); for (const k in M) for (let i = 0; i < rest.length; i++) rest[i] -= M[k][i] || 0; src = { full, ...M, rest }; st = {}; for (const k in s) st[k] = s[k].map(i16); }
      const run = await pitch(), rec = await A.analyse(src, run, (k, v) => k === 'notes%' ? post({ type: 'prog', k: 'notes', p: v }) : post({ type: 'step', k, v })); cur = { L: m.L, R: m.R, st }; post({ type: 'done', rec, stems: st });
    } else if (m.cmd === 'redo') {
      const hl = A.half(cur.L), hr = A.half(cur.R), full = A.mono(hl, hr); let src = { full }; if (cur.st) { const M = {}; for (const k in cur.st) M[k] = A.mono(...cur.st[k].map(f32)); const rest = full.slice(); for (const k in M) for (let i = 0; i < rest.length; i++) rest[i] -= M[k][i] || 0; src = { full, ...M, rest }; }
      post({ type: 'redone', rec: await A.analyse(src, await pitch(), (k, v) => k === 'notes%' ? post({ type: 'prog', k: 'notes', p: v }) : post({ type: 'step', k, v })) });
    } else if (m.cmd === 'load') { cur = { L: m.L, R: m.R, st: m.stems }; post({ type: 'loaded', id: m.id }); }
    else if (m.cmd === 'mix') { const [L, R] = mix(m.g); post({ type: 'mix', id: m.id, L, R }, [L.buffer, R.buffer]); }
    else if (m.cmd === 'align') { const full = A.half(A.mono(A.half(cur.L), A.half(cur.R))), r = await A.alignScore({ ...m.rec, voz: [] }, m.score, full, k => post({ type: 'step', k: 'al-' + k }), m.forced); const T = Float64Array.from(m.times, t => r.at(t)); post({ type: 'aligned', shift: r.shift, quality: r.quality, how: r.report.how, chords: r.report.chords, diffs: r.report.diffs, times: T }, [T.buffer]); }
  } catch (x) { post({ type: 'err', cmd: m.cmd, msg: String(x && x.message || x) }); }
};
