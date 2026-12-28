/* Púa: grabaciones. Sube un MP3, lo manda a analizar, arma pistas tocables y mezcla. */
window.PuaRec = function (env) {
  'use strict';
  const S = window.PuaSongs, $ = s => document.querySelector(s), HOME = 'https://soycris1.github.io/pua/'; let w = null, on = {}, can = null, seq = 0;
  const FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  async function able() { if (can === null) try { const r = await fetch('lab-worker.js', { method: 'HEAD', cache: 'no-store' }); can = r.ok && typeof Worker !== 'undefined'; } catch { can = false; } return can; }
  const gpu = async () => { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { return false; } };
  function worker() { if (!w) { w = new Worker('lab-worker.js?v=23', { type: 'module' }); w.onmessage = e => on[e.data.type]?.(e.data); w.onerror = () => { w = null; on.err?.({ msg: 'No pude iniciar el análisis en este navegador. Prueba con Chrome' }); }; } return w; }
  const kill = () => { w?.terminate(); w = null; };
  const talk = (msg, tr, H = {}) => new Promise((ok, no) => { on = { ...H, err: d => { kill(); no(new Error(d.msg)); } }; const end = H.end; on[end] = d => ok(d); worker().postMessage(msg, tr || []); });
  async function decode(file) { let b; try { b = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('No pude leer ese audio. Prueba con un MP3 o WAV'); } const L = b.getChannelData(0).slice(), R = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : L.slice(); return { L, R, dur: b.duration }; }

  /* ---------- de lo detectado a pistas ---------- */
  function strums(rec) { const out = []; for (const [a, z, nm] of rec.chords) { const m = /^([A-G][b#]?)(m?)$/.exec(nm), sh = S.voicing((FLAT[m[1]] || m[1]) + m[2]); const hits = [a, ...rec.beats.filter((t, i) => { const k = rec.down.findIndex((d, j) => t >= d - 0.01 && t < (rec.down[j + 1] ?? 1e9) - 0.01), d0 = rec.down[k]; if (d0 === undefined) return false; const idx = rec.beats.filter(b => b >= d0 - 0.01 && b < t - 0.01).length; return idx % 2 === 0 && t > a + 0.1 && t < z - 0.1; })]; hits.forEach((t, i) => { const e = hits[i + 1] ?? z; sh.forEach((f, k) => { if (f >= 0) out.push({ t, d: (e - t) * 0.95, s: 6 - k, f, m: S.STD[5 - k] + f }); }); }); } return out; }
  // de los unos a compases: 4/4, 3/4 o 7/8 según lo que dure cada uno
  function barsFrom(rec) {
    const D = rec.down, B = rec.beats, E = rec.e8 || B.map(() => 2), L = []; if (D[0] > 0.25) L.push({ t: 0, n: Math.max(1, B.filter(b => b < D[0] - 0.01).length), d: 4, bpm: rec.bpm, sec: '' });
    D.forEach((t, i) => { const e = D[i + 1], k = B.findIndex(b => b > t - 0.01); let n8 = 0; if (e) for (let j = k; j < B.length && B[j] < e - 0.01; j++) n8 += E[j]; else n8 = 8; n8 = n8 || 8; const z = e ?? t + 240 / rec.bpm; L.push({ t, n: n8 % 2 ? n8 : n8 / 2, d: n8 % 2 ? 8 : 4, bpm: 30 * n8 / Math.max(0.2, z - t), sec: '' }); }); return L;
  }
  function build(rec, meta) {
    const bars = barsFrom(rec);
    const T = [{ name: 'Acordes', program: 27, tuning: S.STD, fing: true, guitar: true, notes: strums(rec), auto: 'ch' }]; if (rec.guitar.length > 7) T.push({ name: meta.sep ? 'Guitarra detectada' : 'Notas detectadas', program: 27, tuning: S.STD, fing: false, guitar: true, notes: rec.guitar, auto: 'gt' }); T.forEach(t => t.count = t.notes.length);
    return { title: meta.title, artist: '', bars, len: meta.dur, tracks: T, best: 0, rec: { v: rec.v, e8: rec.e8, beats: rec.beats, down: rec.down, chords: rec.chords, bajo: rec.bajo, bpm: rec.bpm, sep: meta.sep, bars0: bars, nudge: 0, scores: [], g: { guitar: 0.35 } } };
  }
  async function analyse(file, sep, ui) {
    ui('dec'); const a = await decode(file); if (a.dur > 540) throw new Error('La canción dura más de 9 minutos'); if (a.dur < 8) throw new Error('El audio es demasiado corto');
    const url = new URLSearchParams(location.search).get('modelo'), L = a.L.slice(), R = a.R.slice();
    const d = await talk({ cmd: 'run', L, R, sep, url: url && new URL(url, location.href).origin === location.origin ? new URL(url, location.href).href : undefined }, [L.buffer, R.buffer], { end: 'done', dl: x => ui('dl', x), step: x => ui(x.k, x), prog: x => ui(x.k, x) });
    const s = build(d.rec, { title: file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || 'Mi canción', dur: a.dur, sep }); s.aud = { file, stems: d.stems }; loaded = s; pcm = { L: a.L, R: a.R }; return s;
  }
  let loaded = null, pcm = null;
  async function load(s) { if (loaded === s && w && pcm) return; if (!s.aud) throw new Error('No encontré el audio de esta canción. Vuelve a subirla'); const a = await decode(s.aud.file); pcm = { L: a.L, R: a.R }; if (await able()) { const L = a.L.slice(), R = a.R.slice(); await talk({ cmd: 'load', L, R, stems: s.aud.stems, id: ++seq }, [L.buffer, R.buffer], { end: 'loaded' }); } loaded = s; }
  async function mix(s) { await load(s); const g = s.rec.g; if (!s.rec.sep || ['guitar', 'drums', 'bass', 'vocals', 'rest'].every(k => (g[k] ?? 1) === 1)) return pcm; const d = await talk({ cmd: 'mix', g, id: ++seq }, [], { end: 'mix' }); return { L: d.L, R: d.R }; }

  /* ---------- partitura encima de la grabación ---------- */
  async function score(s, sc, name, ui, forced) {
    await load(s); const T = [], q = t => T.push(t) - 1; const idx = sc.tracks.map(t => t.notes.map(n => [q(n.t), q(n.t + n.d)])), bi = sc.bars.map(b => q(b.t)), le = q(sc.len);
    const r = await talk({ cmd: 'align', rec: { ...s.rec, dur: s.len, gt: s.tracks.find(x => x.auto === 'gt')?.notes }, score: window.PuaLab.scoreOf(sc), times: T, forced }, [], { end: 'aligned', step: x => ui(x.k) }), X = r.times, id = Date.now();
    const keep = Math.abs(r.shift) <= 2, tr = sc.tracks.map((t, k) => { if (t.drum || t.count < 4) return null; const u = { name: `${t.name} · ${name}`, program: t.program, guitar: t.guitar, bass: t.bass, sc: id, tuning: keep ? t.tuning.map(m => m + r.shift) : S.STD, fing: t.fing && keep, notes: t.notes.map((n, i) => { const a = X[idx[k][i][0]]; return { ...n, t: a, d: Math.max(0.05, X[idx[k][i][1]] - a), m: n.m + r.shift }; }).filter(n => n.t >= 0 && n.t < s.len).sort((a, b) => a.t - b.t || (b.s || 0) - (a.s || 0)) }; u.count = u.notes.length; return u.count > 3 ? u : null; });
    const first = tr[sc.best] || tr.find(Boolean); if (!first) throw new Error('La partitura no trae una parte que se pueda tocar'); const good = r.how === 'beat';
    const chk = check(s, first); s.rec.scores.push({ id, name, va: 3, shift: r.shift, how: r.how, fit: chk.fit, off: chk.off, bars: good ? sc.bars.map((b, i) => { const t = X[bi[i]], e = i + 1 < bi.length ? X[bi[i + 1]] : X[le]; return { ...b, t, bpm: b.n * 60 / Math.max(0.2, e - t) * 4 / b.d }; }).filter(b => b.t < s.len) : null });
    s.tracks.push(...tr.filter(Boolean)); grid(s); s.track = s.tracks.indexOf(first); return s.rec.scores.at(-1);
  }
  // ¿las notas de la partitura se oyen en la grabación? por compás
  function check(s, t) { const G = s.tracks.find(x => x.auto === 'gt')?.notes; if (!G) return { fit: null, off: [] }; const D = s.rec.down, B = D.map(() => [0, 0]); let ok = 0, i0 = 0; for (const n of t.notes) { while (i0 < G.length && G[i0].t < n.t - 4) i0++; let h = false; for (let i = i0; i < G.length && G[i].t < n.t + 0.13; i++) if ((G[i].m - n.m) % 12 === 0 && G[i].t + G[i].d > n.t + 0.02) { h = true; break; } if (h) ok++; let k = 0; while (k + 1 < D.length && D[k + 1] <= n.t + 0.02) k++; B[k][0] += h; B[k][1]++; } const off = []; B.forEach(([a, b], i) => { if (b > 1 && a / b < 0.5) { const l = off.at(-1); if (l && l[1] === i) l[1] = i + 1; else off.push([i + 1, i + 1]); } }); return { fit: Math.round(100 * ok / t.notes.length), off: off.slice(0, 12) }; }
  function grid(s) { const b = [...s.rec.scores].filter(x => x.bars).sort((a, b) => (b.fit || 0) - (a.fit || 0))[0]; let G = b ? b.bars : s.rec.bars0; if (G[0].t > 0.25) G = [{ t: 0, n: 4, d: 4, bpm: s.rec.bpm, sec: '' }, ...G]; else G = G.map((x, i) => i ? x : { ...x, t: 0 }); s.bars = G; }
  function drop(s, id) { const cur = s.tracks[s.track ?? 0]; s.tracks = s.tracks.filter(t => t.sc !== id); s.rec.scores = s.rec.scores.filter(x => x.id !== id); grid(s); s.track = Math.max(0, s.tracks.indexOf(cur)); }
  // partituras que se acomodaron con una versión anterior: se vuelven a acomodar solas, sin pedir el archivo
  async function refit(s, ui) {
    const olds = s.rec.scores.filter(x => x.va !== 3), cur = s.tracks[s.track ?? 0], cn = cur?.sc ? cur.name : null, ck = cur?.auto; let n = 0;
    for (const x of olds) {
      const T = s.tracks.filter(t => t.sc === x.id); if (!x.bars || !T.length) { x.va = 3; continue; }
      const sc = { bars: x.bars.map(b => ({ ...b })), len: s.len, best: Math.max(0, T.findIndex(t => t.name === cn)), tracks: T.map(t => ({ ...t, sc: undefined, name: t.name.replace(' · ' + x.name, ''), notes: t.notes.map(o => ({ ...o })) })) };
      await score(s, sc, x.name, ui, 0); const nw = s.rec.scores.at(-1); nw.shift = x.shift; drop(s, x.id); n++;
    }
    if (n) { s.rec.nudge = 0; delete s.rec.undo; const i = s.tracks.findIndex(t => cn ? t.name === cn : t.auto === ck); if (i >= 0) s.track = i; } return n;
  }
  /* ---------- corregir el pulso ---------- */
  const rebuild = s => { const R = s.rec; R.bars0 = barsFrom(R); const c = s.tracks.find(t => t.auto === 'ch'); if (c) { c.notes = strums(R); c.count = c.notes.length; } grid(s); };
  // cómo estaba antes de moverlo: el pulso y también las partituras
  const keepOf = s => { const R = s.rec; return { beats: R.beats, down: R.down, e8: R.e8, chords: R.chords, tr: s.tracks.filter(t => t.sc).map(t => [t.sc, t.notes]), sb: R.scores.map(x => [x.id, x.bars]) }; };
  const back = (s, k) => { const { tr = [], sb = [], ...r } = k; Object.assign(s.rec, r); const L = s.tracks.filter(t => t.sc); tr.forEach(([id, n], i) => { if (L[i]?.sc === id) { L[i].notes = n; L[i].count = n.length; } }); for (const [id, b] of sb) { const x = s.rec.scores.find(z => z.id === id); if (x) x.bars = b; } rebuild(s); };
  // lo que marcó la persona contra el pulso que tiene la canción. taps: segundos de la canción. k: medios pulsos que hay que moverlo
  function heard(s, taps) {
    const R = s.rec, E = R.e8 || R.beats.map(() => 2), G = []; R.beats.forEach((b, i) => { const z = R.beats[i + 1]; if (z === undefined) return void G.push(b); for (let j = 0; j < E[i]; j++) G.push(b + (z - b) * j / E[i]); });
    const near = t => { let b = 0; G.forEach((g, i) => { if (Math.abs(g - t) < Math.abs(G[b] - t)) b = i; }); return b; }, I = taps.map(near), df = I.slice(1).map((v, i) => v - I[i]).sort((a, b) => a - b), step = df[df.length >> 1];
    if (step < 2) return { err: 'fast' }; if (step > 3) return { err: 'slow' }; if (df.filter(d => d === 2 || d === 3).length < df.length * 0.7) return { err: 'loose' };
    // el primer compás puede venir incompleto: ahí manda la lista de pulsos
    const D = s.bars.map(b => near(b.t)), bar = i => { let q = 0; while (q + 1 < D.length && D[q + 1] <= i) q++; return q; }, W = R.beats.map(near), off = i => { const q = bar(i); if (q) return (i - D[q]) % 2; let w = 0; while (w + 1 < W.length && W[w + 1] <= i) w++; return Math.abs(i - W[w]) % 2; };
    const odd = I.filter(off).length / I.length; if (odd > 0.3 && odd < 0.7) return { err: 'loose' }; const p = odd >= 0.7 ? 1 : 0;
    // el 1: solo donde los compases son de cuatro
    const four = I.filter(i => { const q = Math.max(1, bar(i)); return (D[q + 1] ?? D[q] + 8) - D[q] === 8; }).length > I.length * 0.7; if (!four) return { k: p, one: false };
    const v = {}; I.forEach((i, n) => { if (n % 4) return; let d = 99; for (const o of D.slice(1)) if (Math.abs(i - o) < Math.abs(d)) d = i - o; if (Math.abs(d) > 4) d = ((d + 4) % 8 + 8) % 8 - 4; if (d === -4) d = 4; v[d] = (v[d] || 0) + 1; }); const [d, c] = Object.entries(v).sort((a, b) => b[1] - a[1])[0], k = +d; return Math.abs(k) % 2 === p && c > 1 ? { k, one: true } : { k: p, one: false };
  }
  // k: cuántos medios pulsos se mueve (con signo), from: desde qué segundo
  function shift(s, k, from) {
    const R = s.rec, sc = s.tracks[s.track ?? s.best]?.sc ?? [...R.scores].filter(x => x.bars).sort((a, b) => (b.fit || 0) - (a.fit || 0))[0]?.id; R.undo ||= keepOf(s); const B0 = R.beats, E0 = R.e8 || B0.map(() => 2), G = []; B0.forEach((b, i) => { const z = B0[i + 1]; if (z === undefined) return void G.push(b); for (let j = 0; j < E0[i]; j++) G.push(b + (z - b) * j / E0[i]); });
    const iv = G[1] - G[0], ivz = G.at(-1) - G.at(-2), near = t => { let lo = 0, hi = G.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (G[m] < t) lo = m + 1; else hi = m; } return lo && Math.abs(G[lo - 1] - t) < Math.abs(G[lo] - t) ? lo - 1 : lo; }, at = j => j < 0 ? G[0] + j * iv : j >= G.length ? G.at(-1) + (j - G.length + 1) * ivz : G[j];
    const warp = t => { if (t < from - 0.02) return t; if (t <= G[0]) return t + k * iv; if (t >= G.at(-1)) return t + k * ivz; let j = near(t); if (G[j] > t) j--; const u = (t - G[j]) / (at(j + 1) - G[j]); return at(j + k) + u * (at(j + k + 1) - at(j + k)); };
    if (sc) { for (const t of s.tracks) if (t.sc === sc) { const o = t.notes.map(n => ({ ...n, t: warp(n.t), d: Math.max(0.05, warp(n.t + n.d) - warp(n.t)) })); t.notes = o.filter(n => n.t >= 0 && n.t < s.len).sort((a, b) => a.t - b.t || (b.s || 0) - (a.s || 0)); t.count = t.notes.length; } const x = R.scores.find(z => z.id === sc); if (x?.bars) x.bars = x.bars.map(b => ({ ...b, t: warp(b.t) })).filter((b, i, a) => b.t >= 0 && b.t < s.len && (!i || b.t > a[i - 1].t + 0.1)); grid(s); return 'score'; }
    const uniq = a => a.filter((t, i) => t >= 0 && t < s.len && (!i || t > a[i - 1] + 0.05)), nb = uniq(B0.map(warp)); while (nb.length && nb[0] - 2 * iv >= 0) nb.unshift(nb[0] - 2 * iv); while (nb.length && nb.at(-1) + 2 * ivz < s.len) nb.push(nb.at(-1) + 2 * ivz); R.beats = nb; R.e8 = nb.map((b, i) => i + 1 < nb.length ? b < G[0] - 0.02 || nb[i + 1] > G.at(-1) + 0.02 ? 2 : Math.max(1, Math.min(4, near(nb[i + 1]) - near(b))) : 2); R.down = uniq(R.down.map(warp)).filter(d => nb.some(b => Math.abs(b - d) < 0.03)); R.chords = R.chords.map(([a, z, ...r]) => [Math.max(0, warp(a)), Math.min(s.len, warp(z)), ...r]).filter(x => x[1] > x[0] + 0.05); rebuild(s); return 'pulse';
  }
  const undo = s => { if (!s.rec.undo) return; const k = s.rec.undo; delete s.rec.undo; back(s, k); };
  async function redo(s, ui) { await load(s); const d = await talk({ cmd: 'redo' }, [], { end: 'redone', step: x => ui(x.k), prog: x => ui(x.k, x.p) }), n = build(d.rec, { title: s.title, dur: s.len, sep: s.rec.sep }); s.tracks = n.tracks; s.bars = n.bars; s.best = 0; delete s.track; s.rec = { ...n.rec, g: s.rec.g }; }
  return { able, gpu, analyse, mix, score, drop, kill, HOME, shift, undo, redo, refit, heard, keep: keepOf, back };
};

/* Lee la mezcla a cualquier velocidad sin cambiar el tono, o a otro tono sin cambiar la velocidad (WSOLA) y a la frecuencia de la tarjeta de sonido */
window.PuaStretch = class {
  constructor(src, sr, out, start, speed, pitch = 1) { this.s = src; this.r = sr / out * pitch; this.z = pitch; const e = speed / pitch; this.same = speed === 1 && pitch === 1; this.r0 = sr / out; this.sr = sr; this.v = speed; this.H = Math.round(out * 0.022); this.W = this.H * 2; this.win = new Float32Array(this.W); for (let i = 0; i < this.W; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / this.W); this.tail = [new Float32Array(this.H), new Float32Array(this.H)]; this.q = [[], []]; this.n = 0; this.next = null; this.first = true; this.S = Math.round(sr * 0.008); // al bajar la velocidad los cuadros tienden a adelantarse: se compensa aquí
    this.p = start * sr - (this.same ? 0 : this.H * this.r * (1 - e) + 0.8 * this.S * Math.sign(1 - e) * Math.min(1, Math.abs(1 - e) * 5)); }
  rd(x, p) { const i = Math.floor(p), f = p - i, a = x[i - 1] || 0, b = x[i] || 0, c = x[i + 1] || 0, d = x[i + 2] || 0; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  frame() {
    const { L, R } = this.s, H = this.H; let c = this.p;
    if (this.next !== null) { let best = -1e9, bo = 0; const n0 = Math.round(this.next), c0 = Math.round(c), M = Math.round(this.sr * 0.018); const cor = (o, st) => { let a = 0, e = 1e-6; for (let i = 0; i < M; i += st) { const u = (L[n0 + i] || 0) + (R[n0 + i] || 0), v = (L[c0 + o + i] || 0) + (R[c0 + o + i] || 0); a += u * v; e += v * v; } return a / Math.sqrt(e); }; for (let o = -this.S; o <= this.S; o += 6) { const v = cor(o, 5); if (v > best) { best = v; bo = o; } } const b0 = bo; best = -1e9; for (let o = b0 - 5; o <= b0 + 5; o++) { const v = cor(o, 2); if (v > best) { best = v; bo = o; } } c = c0 + bo; }
    const out = [new Float32Array(H), new Float32Array(H)]; [L, R].forEach((x, ch) => { const t = this.tail[ch], o = out[ch]; for (let i = 0; i < H; i++) { o[i] = (this.first ? this.rd(x, c + i * this.r) * (1 - this.win[i + H]) : t[i]) + this.rd(x, c + i * this.r) * this.win[i]; } for (let i = 0; i < H; i++) t[i] = this.rd(x, c + (i + H) * this.r) * this.win[i + H]; if (this.first) for (let i = 0; i < H; i++) o[i] = this.rd(x, c + i * this.r); });
    this.first = false; this.next = c + H * this.r; this.p += H * this.r0 * this.v; this.q[0].push(out[0]); this.q[1].push(out[1]); this.n += H;
  }
  pull(n) {
    const o = [new Float32Array(n), new Float32Array(n)]; if (this.same) { for (const [ch, x] of [[0, this.s.L], [1, this.s.R]]) for (let i = 0; i < n; i++) o[ch][i] = this.rd(x, this.p + i * this.r); this.p += n * this.r; return o; }
    while (this.n < n) this.frame(); for (let ch = 0; ch < 2; ch++) { let k = 0; while (k < n) { const b = this.q[ch][0], m = Math.min(b.length, n - k); o[ch].set(b.subarray(0, m), k); k += m; if (m === b.length) this.q[ch].shift(); else this.q[ch][0] = b.subarray(m); } } this.n -= n; return o;
  }
};
