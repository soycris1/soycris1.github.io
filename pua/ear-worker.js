/* Púa: oído fino. Una red (Basic Pitch, de Spotify) escucha lo último que tocaste y dice qué notas hay. */
import * as ort from './ort/ort.webgpu.bundle.min.mjs';
ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const N = 43844; let ses = null;
const run = async x => { const r = await ses.run({ [ses.inputNames[0]]: new ort.Tensor('float32', x, [1, N, 1]) }); return [r['StatefulPartitionedCall:2'].data, r['StatefulPartitionedCall:1'].data]; };
self.onmessage = async e => {
  const m = e.data; try {
    if (m.cmd === 'load') { ses = await ort.InferenceSession.create(await (await fetch(new URL('./models/basic-pitch.onnx', import.meta.url))).arrayBuffer(), { executionProviders: ['wasm'] }); await run(new Float32Array(N)); return self.postMessage({ ready: true }); }
    const [on, fr] = await run(m.x), O = new Float32Array(88), F = new Float32Array(88);
    for (let k = 0; k < 88; k++) { for (let f = Math.max(0, m.f0 - 2); f <= Math.min(m.f0 + 8, m.f1); f++) O[k] = Math.max(O[k], on[f * 88 + k]); let s = 0, c = 0; for (let f = m.f0 + 4; f < m.f1; f++) { s += fr[f * 88 + k]; c++; } F[k] = s / (c || 1); }
    self.postMessage({ id: m.id, on: O, fr: F });
  } catch (x) { self.postMessage({ id: m.id, err: String(x && x.message || x) }); }
};
