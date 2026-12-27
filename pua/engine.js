/* Púa: motor de escucha. JavaScript puro, sin DOM: se puede probar en Node.
   Entra audio limpio de guitarra por bloques; salen eventos de nota, afinación, bend, acorde y cuerda. */
(function (root) {
  'use strict';
  const OPEN = [64, 59, 55, 50, 45, 40];            // cuerda 1 (aguda) a 6 (grave)
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const midi = f => 69 + 12 * Math.log2(f / 440);
  const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
  // Inarmonicidad típica por cuerda al aire, solo para la guitarra simulada
  const SIM_B = [2.2e-5, 4.5e-5, 1.3e-4, 5e-5, 8e-5, 1.5e-4];

  /* ---------- FFT ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const h = len >> 1, wr = Math.cos(2 * Math.PI / len), wi = -Math.sin(2 * Math.PI / len);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < h; k++) {
          const a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function spectrum(x, size) {
    const re = new Float64Array(size), im = new Float64Array(size), n = x.length;
    for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    fft(re, im);
    const m = new Float64Array(size >> 1);
    for (let i = 0; i < m.length; i++) m[i] = Math.hypot(re[i], im[i]);
    return m;
  }
  // pico más alto cerca de una frecuencia, con interpolación
  function peakNear(m, binHz, f, cents) {
    const r = Math.pow(2, cents / 1200), lo = Math.max(1, Math.floor(f / r / binHz)), hi = Math.min(m.length - 2, Math.ceil(f * r / binHz));
    let b = -1, v = 0;
    for (let i = lo; i <= hi; i++) if (m[i] > v && m[i] >= m[i - 1] && m[i] >= m[i + 1]) { v = m[i]; b = i; }
    if (b < 0) return null;
    const a = Math.log(m[b - 1] + 1e-12), c = Math.log(m[b] + 1e-12), d = Math.log(m[b + 1] + 1e-12), q = a - 2 * c + d;
    return { f: (b + (q ? 0.5 * (a - d) / q : 0)) * binHz, a: v };
  }

  /* ---------- Afinación (McLeod / NSDF) ---------- */
  const nsdf = new Float64Array(1024);
  function pitchOf(buf, end, W, tauMax, fs) {
    const s = end - W - tauMax; if (s < 0) return null;
    let e0 = 0; for (let i = s; i < s + W; i++) e0 += buf[i] * buf[i];
    let eT = e0; const out = nsdf; out[0] = 1;
    for (let t = 1; t <= tauMax; t++) {
      eT += buf[s + W + t - 1] * buf[s + W + t - 1] - buf[s + t - 1] * buf[s + t - 1];
      let a = 0; for (let i = s, j = s + t, z = s + W; i < z; i++, j++) a += buf[i] * buf[j];
      out[t] = 2 * a / (e0 + eT + 1e-12);
    }
    // picos después del primer cruce por cero
    let t = 1; while (t < tauMax && out[t] > 0) t++;
    const pk = []; let best = 0;
    for (; t < tauMax; t++) if (out[t] > 0.3 && out[t] > out[t - 1] && out[t] >= out[t + 1]) { pk.push(t); if (out[t] > best) best = out[t]; }
    if (!pk.length) return null;
    const interp = k => { const a = out[k - 1], b = out[k], c = out[k + 1], q = a - 2 * b + c; return k + (q ? 0.5 * (a - c) / q : 0); };
    let T = 0, clar = 0;
    for (const p of pk) if (out[p] >= 0.92 * best) { T = interp(p); clar = out[p]; break; }
    if (T < 12) return null;
    // más precisión en agudos: medir varios periodos a la vez
    let per = T, k = 1;
    while (T * (k + 1) < tauMax - 2 && k < 6) {
      const g = Math.round(per * (k + 1)); let bi = g;
      for (let i = g - 2; i <= g + 2; i++) if (i < tauMax && out[i] > out[bi]) bi = i;
      if (out[bi] < 0.85 * clar || bi < 2 || bi >= tauMax) break;
      k++; per = interp(bi) / k;
    }
    return { f: fs / per, c: clar };
  }

  /* ---------- Detector en vivo ---------- */
  class Detector {
    constructor(sr, on) {
      this.dec = Math.max(1, Math.round(sr / 24000)); this.sr = sr; this.fs = sr / this.dec; this.on = on || (() => {});
      const n = this.dec > 1 ? 16 * this.dec + 1 : 1; this.h = new Float64Array(n); let s = 0;
      for (let i = 0; i < n; i++) { const x = i - (n - 1) / 2, c = 0.9 / this.dec; this.h[i] = n === 1 ? 1 : (x ? Math.sin(Math.PI * c * x) / (Math.PI * x) : c) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (n - 1))); s += this.h[i]; }
      for (let i = 0; i < n; i++) this.h[i] /= s;
      this.tail = new Float64Array(n - 1); this.phase = 0;
      this.N = 1 << 15; this.buf = new Float64Array(this.N * 2); this.w = 0; this.total = 0;
      this.HOP = 128; this.pend = 0; this.hpx = 0; this.hpy = 0; this.a = Math.exp(-2 * Math.PI * 45 / this.fs);
      this.W = Math.round(0.030 * this.fs); this.tauMax = Math.round(this.fs / 76);
      this.hist = []; this.gate = 0.0025; this.lastOn = -1; this.note = null; this.t0 = 0; this.chordMode = false; this.tuner = false;
      this.level = 0; this.peak = 0; this.floor = 1e-7;
    }
    // x: Float32Array mono; t: tiempo (s) del primer sample
    push(x, t) {
      if (t !== undefined && this.total === 0 && this.pend === 0) this.t0 = t;
      let pk = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; } this.peak = Math.max(pk, this.peak * 0.9);
      const L = this.h.length, all = new Float64Array(L - 1 + x.length); all.set(this.tail); all.set(x, L - 1);
      let i = this.phase;
      for (; i < x.length; i += this.dec) {
        let y = 0; for (let k = 0; k < L; k++) y += this.h[k] * all[i + k];
        const z = this.a * (this.hpy + y - this.hpx); this.hpx = y; this.hpy = z;
        const p = this.w; this.buf[p] = z; this.buf[p + this.N] = z; this.w = (p + 1) % this.N; this.total++;
        if (++this.pend === this.HOP) { this.pend = 0; this.hop(); }
      }
      this.phase = i - x.length; this.tail = all.slice(all.length - (L - 1));
    }
    now() { return this.t0 + this.total / this.fs - (this.h.length - 1) / 2 / this.sr; }
    // vista continua de los últimos n samples
    last(n) { const e = this.w + this.N; return this.buf.subarray(e - n, e); }
    hop() {
      const t = this.now(), H = this.HOP, b = this.last(H + 1);
      let e = 0, r = 0; for (let i = 1; i <= H; i++) { const d = b[i] - b[i - 1]; e += d * d; r += b[i] * b[i]; }
      e /= H; const rms = Math.sqrt(r / H); this.level = Math.max(rms, this.level * 0.93);
      const h = this.hist; let ref = 0; for (const v of h) if (v > ref) ref = v;
      h.push(e); if (h.length > 9) h.shift();
      const quiet = !this.note && rms > this.gate * 1.4; this.up = quiet ? (this.up || 0) + 1 : 0;
      const strong = (e > 1.8 * ref + 4e-8 || this.up > 5) && this.level > this.gate;
      if (strong && t - this.lastOn > 0.07) { this.close(t); this.lastOn = t - H / this.fs; this.note = { on: this.lastOn, pts: [], midi: null, vel: 0, jump: [] }; this.on('onset', { t: this.lastOn }); }
      const n = this.note;
      const tm = this.tuner ? Math.min(1000, Math.round(this.fs / 55)) : this.tauMax, W = this.tuner ? Math.round(0.05 * this.fs) : this.W;
      if (!n) return;
      const age = t - n.on, need = (W + tm) / this.fs;
      if (rms > n.vel) n.vel = rms; if (rms > Math.max(this.gate * 0.6, n.vel * 0.04)) n.last = t;
      // ¿la onda dejó de parecerse a su periodo anterior? puede ser la misma nota tocada otra vez, más suave
      if (n.T && age > 0.14) {
        const z = this.last(H + Math.ceil(n.T) + 2), o = z.length - H, k = Math.floor(n.T), fr = n.T - k; let a = 0, c = 1e-12;
        for (let i = 0; i < H; i++) { const y = z[o + i], v = y - (z[o + i - k] * (1 - fr) + z[o + i - k - 1] * fr); a += v * v; c += y * y; }
        const res = a / c; if (n.cand === undefined && n.res !== undefined && res > 0.7 && res > 6 * n.res) n.cand = t - H / this.fs;
        n.res = n.res === undefined ? res : n.res * 0.9 + res * 0.1;
      }
      const low = this.level < this.gate * 0.6; n.low = low ? (n.low || 0) + 1 : 0;
      if (n.low > 6) { this.close(t); return; }
      if (this.chordMode && !n.chord && age > 0.20) { n.chord = chordOf(this.last(Math.round(0.17 * this.fs)), this.fs); n.chord.t = n.on; n.chord.last = n.last || n.on; n.chord.mono = n.midi !== null; this.on('chord', n.chord); }
      if (!n.probed && age > 0.165) { n.probed = true; this.on('probe', n); }
      if (age < need * 0.92) return;
      const p = pitchOf(this.buf, this.w + this.N, W, tm, this.fs);
      if (!p || p.c < 0.8) { n.bad = (n.bad || 0) + 1; return; }
      const m = midi(p.f), q = { t: t - need / 2, m, c: p.c }; n.pts.push(q); if (n.pts.length > 1500) n.pts.shift();
      n.T = this.fs / p.f; this.on('pitch', { t: q.t, m, f: p.f, c: p.c, note: n });
      if (n.midi === null) {
        const k = n.pts.slice(-3); if (k.length === 3 && Math.max(...k.map(o => o.m)) - Math.min(...k.map(o => o.m)) < 0.35 && p.c > 0.86) this.start(n, median(k.map(o => o.m)), t, false);
        return;
      }
      if (!n.fine && age > 0.36) { n.fine = true; const f = stringPrint(this.last(Math.round(0.30 * this.fs)), this.fs, hz(m)); if (f) { n.B = f.B; n.Bq = f.q; } this.on('fine', n); }
      this.legato(n, t);
    }
    start(n, m, t, leg) { n.raw = m; n.midi = Math.round(m); n.cents = (m - n.midi) * 100; n.lat = t - n.on; n.legato = leg; n.held = m; n.id = (this.id = (this.id || 0) + 1); this.on('note', n); }
    // ¿cambio brusco (ligado) o continuo (bend / slide)?
    legato(n, t) {
      const P = n.pts, k = P.length; if (k < 8) return;
      const l4 = P.slice(-4).map(o => o.m), mx = Math.max(...l4), mn = Math.min(...l4), cur = median(l4);
      if (mx - mn > 0.22) return;
      const prev = n.held;
      if (n.cand !== undefined && t - n.cand > 0.075) {
        const c = n.cand; n.cand = undefined;
        if (Math.abs(cur - prev) < 0.3 && l4[0] && P[k - 4].t > c && n.midi === Math.round(cur)) { this.close(t); this.lastOn = c; this.note = { on: c, pts: P.slice(-4), vel: 0 }; this.start(this.note, cur, t, false); return; }
      }
      if (Math.abs(cur - prev) < 0.7) { n.held = cur; n.oct = 0; return; }
      if (Math.abs(prev - cur - 12) < 0.3 && (n.oct = (n.oct || 0) + 1) < 6) return;
      let i = k - 5, mid = 0; const lo = Math.min(cur, prev) + 0.25, hi = Math.max(cur, prev) - 0.25;
      for (; i >= 0 && Math.abs(P[i].m - prev) > 0.25; i--) if (P[i].m > lo && P[i].m < hi) mid++;
      // salto de octava sin ataque: casi siempre es un armónico, no otra nota
      if (mid <= 3 + (n.oct || 0) && Math.abs(cur - prev - 12) > 0.3 && Math.abs(cur - Math.round(cur)) < 0.4) {
        const on = P[Math.max(0, i + 1)].t; this.close(t);
        this.note = { on, pts: P.slice(-4), vel: 0 }; this.start(this.note, cur, t, true); this.note.lat = t - on;
      } else n.held = cur;
    }
    // ¿apareció esta nota con el último ataque, aunque sigan sonando otras cuerdas?
    rose(m) {
      const n = this.note; if (!n) return 0; const L = Math.round(0.15 * this.fs), back = Math.round((this.now() - n.on + 0.004) * this.fs), e = this.w + this.N;
      if (!n.spec) { const size = 1 << 14; n.spec = [spectrum(this.buf.subarray(e - back - L, e - back), size), spectrum(this.buf.subarray(e - L, e), size), this.fs / size]; }
      const [pre, post, bin] = n.spec, gain = q => { let g = 0; for (let h = 1; h <= 6; h++) { const f = hz(q) * h, a = peakNear(post, bin, f, 32); if (!a) continue; const i = Math.round(a.f / bin), b = Math.max(pre[i - 1], pre[i], pre[i + 1]); g += Math.sqrt(h) * Math.max(0, a.a - 1.1 * b); } return g; };
      let r = 0; for (const d of [-3, -2, -1, 1, 2, 3]) r = Math.max(r, gain(m + d)); let top = 0; for (let i = 20; i < post.length / 3; i++) top = Math.max(top, post[i] - 1.1 * pre[i]);
      const g = gain(m); return g < 0.35 * top ? 0 : g / (r + 1e-9);
    }
    close(t) { const n = this.note; if (n && n.midi !== null) { n.off = t; this.on('end', n); } this.note = null; }
  }

  /* ---------- Bends y vibrato ---------- */
  function bendOf(n) {
    const p = n.pts.filter(o => o.c > 0.85); if (p.length < 8) return null;
    const s = p.map((o, i) => ({ t: o.t, c: (median(p.slice(Math.max(0, i - 2), i + 3).map(q => q.m)) - n.midi) * 100 }));
    const c = s.map(o => o.c), top = [...c].sort((a, b) => b - a), peak = median(top.slice(0, Math.max(3, Math.round(top.length * 0.12))));
    const i0 = c.findIndex(v => v > c[0] + 25), i1 = c.findIndex(v => v > peak - 12);
    // vibrato: oscilación de la segunda mitad
    let vib = null; const h = s.slice(s.length >> 1), dt = h.length > 1 ? (h[h.length - 1].t - h[0].t) / (h.length - 1) : 0, w = Math.round(0.11 / (dt || 1));
    if (h.length > 40 && dt) {
      const d = h.map((o, i) => { const a = h.slice(Math.max(0, i - w), i + w + 1); return o.c - a.reduce((x, y) => x + y.c, 0) / a.length; });
      let z = 0; for (let i = 1; i < d.length; i++) if (d[i] * d[i - 1] < 0) z++;
      const rate = z / 2 / (h[h.length - 1].t - h[0].t), amp = Math.sqrt(2 * d.reduce((x, y) => x + y * y, 0) / d.length);
      if (rate > 3 && rate < 9.5 && amp > 8) vib = { rate, amp };
    }
    const hold = median(c.filter(v => v > peak - (vib ? 2.2 * vib.amp : 15)));
    return { start: c[0], peak, hold, rise: i0 >= 0 && i1 > i0 ? s[i1].t - s[i0].t : 0, curve: s, vib };
  }

  /* ---------- Huella de cuerda: qué tan "rígida" suena ---------- */
  function stringPrint(x, fs, f0) {
    const size = 1 << 15, m = spectrum(x, size), bin = fs / size, P = []; let B = 0, f = f0, top = 0;
    for (let k = 1; k <= 22; k++) {
      const g = k * f * Math.sqrt(1 + B * k * k); if (g > fs * 0.45) break;
      const p = peakNear(m, bin, g, Math.min(35, 500 / k)); if (!p) continue; if (p.a > top) top = p.a;
      if (p.a < top * 0.002) continue; P.push({ k, y: (p.f / k) ** 2, w: Math.sqrt(p.a) * k });
      if (P.length >= 4) { const r = fit(P); if (r.B > -1e-5 && r.B < 2e-3) { B = Math.max(0, r.B); f = r.f; } }
    }
    if (P.length < 6) return null;
    let r = fit(P); const ok = P.filter(o => Math.abs(Math.sqrt(o.y) / (r.f * Math.sqrt(1 + Math.max(0, r.B) * o.k * o.k)) - 1) < 0.0025);
    if (ok.length < 6) return null; r = fit(ok);
    return r.B > 1e-6 ? { B: r.B, q: ok.length } : null;
  }
  function fit(P) { let S = 0, X = 0, Y = 0, XX = 0, XY = 0; for (const p of P) { const x = p.k * p.k; S += p.w; X += p.w * x; Y += p.w * p.y; XX += p.w * x * x; XY += p.w * x * p.y; } const b = (S * XY - X * Y) / (S * XX - X * X || 1), a = (Y - b * X) / S; return { f: Math.sqrt(a), B: b / a }; }

  /* ---------- ¿En qué cuerda y traste? ---------- */
  const places = (m, maxFret = 21) => OPEN.map((o, i) => ({ s: i + 1, f: m - o })).filter(p => p.f >= 0 && p.f <= maxFret);
  // ctx: {B, prints:[6], tips:[{fret,str}], last:{f}}
  function locate(m, ctx = {}) {
    const c = places(m); if (!c.length) return [];
    for (const p of c) {
      let w = 1; const why = [];
      if (ctx.last && p.f > 0) w *= 0.45 + 0.55 * Math.exp(-((p.f - ctx.last.f) ** 2) / 18);
      if (p.f > 12) w *= 0.6;
      if (ctx.B && ctx.prints && ctx.prints[p.s - 1]) { const d = Math.log(ctx.B / (ctx.prints[p.s - 1] * Math.pow(2, p.f / 6))); w *= Math.exp(-d * d / (2 * 0.22 * 0.22)) + 0.01; why.push('huella'); }
      if (ctx.tips && ctx.tips.length) {
        let g = 0.35; if (p.f > 0) { g = 0; for (const k of ctx.tips) { const df = k.fret - (p.f - 0.35), ds = k.str - p.s; g = Math.max(g, Math.exp(-df * df / 1.1 - ds * ds / 1.6)); } }
        w *= g + 0.03; why.push('cámara');
      }
      p.w = w; p.why = why;
    }
    const s = c.reduce((a, p) => a + p.w, 0); c.forEach(p => p.p = p.w / s); return c.sort((a, b) => b.p - a.p);
  }

  /* ---------- Acordes ---------- */
  const PC = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'], PCE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const KIND = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], 5: [0, 7] };
  function chordOf(x, fs) {
    const size = 1 << 14, m = spectrum(x, size), bin = fs / size, sal = new Float64Array(90); let mx = 0;
    const mag = new Float64Array(m.length); for (let i = 0; i < m.length; i++) { mag[i] = m[i]; if (m[i] > mx) mx = m[i]; }
    // quita, de grave a agudo, lo que ya explican los armónicos de cada nota
    const found = [];
    for (let n = 39; n <= 80; n++) {
      const p = peakNear(mag, bin, hz(n), 38); if (!p || p.a < mx * 0.045) continue;
      let h = 0; for (let k = 2; k <= 4; k++) { const q = peakNear(m, bin, p.f * k, 25); if (q && q.a > p.a * 0.04) h++; } if (h < 1) continue;
      sal[n] = p.a; found.push(n);
      for (let k = 2; k <= 8; k++) { const c = Math.round(p.f * k / bin), cut = p.a * 0.95 / Math.pow(k, 0.75); for (let i = c - 9; i <= c + 9; i++) if (i > 0 && i < mag.length) mag[i] = Math.max(0, mag[i] - cut); }
    }
    const ch = new Float64Array(12); for (const n of found) ch[n % 12] += Math.sqrt(sal[n]);
    const norm = Math.hypot(...ch) || 1, bass = found.length ? found[0] % 12 : -1; let best = { score: -1 };
    for (let r = 0; r < 12; r++) for (const k in KIND) {
      let s = 0; for (const i of KIND[k]) s += ch[(r + i) % 12]; s /= norm * Math.sqrt(KIND[k].length); if (r === bass) s += 0.05; if (k === '7') s -= 0.02; if (k === '5') s -= 0.03;
      if (s > best.score) best = { score: s, root: r, kind: k };
    }
    const max = Math.max(...ch); return { name: best.root === undefined ? '' : PCE[best.root] + best.kind, root: best.root, kind: best.kind, score: best.score, pcs: [...ch.keys()].filter(i => ch[i] > max * 0.22), notes: found };
  }

  // nombre de un conjunto de notas, probando el bajo como raíz primero
  function chordName(ms) { const w = [...new Set(ms.map(m => m % 12))].sort((a, b) => a - b), k = w.join(), lo = Math.min(...ms) % 12; if (w.length < 2) return ''; for (const r of [lo, ...w]) for (const q in KIND) if (KIND[q].map(i => (r + i) % 12).sort((a, b) => a - b).join() === k) return PCE[r] + q; return ''; }
  // ¿lo que sonó corresponde a estas notas? Los armónicos agudos no cuentan como notas de más
  function fits(ms, c) {
    const w = [...new Set(ms.map(m => m % 12))], hi = Math.max(...ms), low = c.notes.filter(n => n <= hi), miss = w.filter(p => !c.pcs.includes(p)), extra = [...new Set(low.map(n => n % 12))].filter(p => !w.includes(p) && c.pcs.includes(p)), name = chordName(ms);
    return { ok: !!c.notes.length && (name && c.name === name || (!miss.length && !extra.length && low.length >= Math.min(2, w.length))), miss, extra };
  }

  /* ---------- Oído fino: cuerda por cuerda, a partir de lo que dice la red ---------- */
  // regla ajustada con golpes descuidados: roces, cuerdas apagadas, mano corrida, cuerdas que faltan. Niveles: suave, normal, estricta
  const FW = [1.624, 6.056, -0.083, -0.165, -0.716, -1.26, 1.61, -2.02, -0.819, 7.418, 2.212], FB = -6.293, TH = [[-2.2, 0.5, 0.35, 0.15], [-1.5, 0.35, 0.57, 0.3], [-0.7, 0.3, 0.66, 0.4]];
  const EW = [0.199, 4.476, 4.316, 6.449, 0.99, -2.322, 1.253, -0.749, -5.375], EB = -7.294;
  // sin oído fino: una sola nota nunca es un acorde, y cada nota propia del acorde tiene que estar
  function fitsHard(ns, c) { const f = fits(ns.map(n => n.m), c); if (f.ok && (c.mono || !ns.every((n, i) => ns.some((z, j) => j !== i && [12, 19, 24, 28, 31].includes(n.m - z.m)) || c.notes.includes(n.m) || c.notes.includes(n.m + 12)))) f.ok = false; return f; }
  // prepara el último segundo de audio a 22050 Hz, con el ataque ubicado
  function earInput(det, on) {
    const SR = 22050, W = 43844, len = Math.min(1.3, det.total / det.fs - 0.01), n = Math.floor(len * SR), src = det.last(Math.ceil(len * det.fs) + 2), k = det.fs / SR, x = new Float32Array(W); let pk = 1e-6;
    for (let i = 0; i < n; i++) { const p = src.length - 2 - (n - 1 - i) * k, a = Math.floor(p), f = p - a; const v = (src[a] || 0) * (1 - f) + (src[a + 1] || 0) * f; x[i] = v; pk = Math.max(pk, Math.abs(v)); } for (let i = 0; i < n; i++) x[i] *= 0.8 / pk;
    const age = det.now() - on; return { x, f0: Math.max(0, Math.round((n - age * SR) / 256)), f1: Math.floor(n / 256) };
  }
  // ns: [{s, m, f}] ; devuelve por cuerda si sonó, y si parece un traste de más o de menos
  function earChord(ns, on, fr, open = OPEN, lv = 1, pm = false, att = 1) {
    const g = m => [on[m - 21] || 0, fr[m - 21] || 0], v = ns.map(n => g(n.m)), mo = Math.max(...v.map(q => q[0]), 0.05), mf = Math.max(...v.map(q => q[1]), 0.05), all = new Set(ns.map(n => n.m));
    // con palma apagada la nota dura poco: ahí se usa la regla vieja, que no pide duración
    const th = pm ? -2.5 : TH[lv][0] - (att < 1 ? 0.6 : 0), str = ns.map((n, i) => { const [a, b] = v[i], L = g(n.m - 1), H = g(n.m + 1), hm = ns.some((z, j) => j !== i && [12, 19, 24, 28, 31].includes(n.m - z.m)) ? 1 : 0, x = [a, b, a / mo, b / mf, Math.max(L[0], H[0]) / (a + 0.05), Math.max(L[1], H[1]) / (b + 0.05), hm, hm * a, hm * b, Math.min(a, b), mf], sc = pm ? EW.reduce((s, w, k) => s + x[k] * w, EB) : FW.reduce((s, w, k) => s + x[k] * w, FB); const near = !all.has(n.m + 1) && H[0] > 0.4 && H[0] > a * 1.3 ? 1 : !all.has(n.m - 1) && n.f > 0 && L[0] > 0.4 && L[0] > a * 1.3 ? -1 : 0; const ok = sc > th && (pm || a >= TH[lv][hm ? 3 : 2] * att); return { s: n.s, f: n.f, m: n.m, sc, ok, weak: sc <= th + 0.8, off: ok ? 0 : near }; });
    // lo más fuerte que suena sin ser del acorde ni armónico suyo
    let bad = 0, w = 0; for (let m = 38; m < 80; m++) { if (ns.some(n => m === n.m || [12, 19, 24, 28, 31, 36].includes(m - n.m))) continue; const q = Math.min(...g(m)); if (q > w) { w = q; bad = m; } } if (w < TH[lv][1] + (pm || att < 1 ? 0.2 : 0)) bad = 0;
    const extra = [1, 2, 3, 4, 5, 6].filter(s => !ns.some(n => n.s === s)).filter(s => { const m = open[s - 1], q = g(m); return !all.has(m) && q[0] > 0.6 && q[1] > 0.45 && !ns.some(n => [12, 19, 24].includes(m - n.m)); });
    return { str, extra, rise: v.map(q => q[0]).sort((a, b) => b - a)[Math.floor(ns.length / 2)], bad, n: str.filter(q => q.ok).length, silent: pm ? mo < 0.3 && mf < 0.2 : mf < 0.15, ok: str.every(q => q.ok) && !bad };
  }

  /* ---------- Guitarra simulada ---------- */
  function pluck(sr, s, fret, o = {}) {
    const dur = o.dur || 2.2, n = Math.round(sr * dur), y = new Float32Array(n), B = SIM_B[s - 1] * Math.pow(2, fret / 6), f0 = hz(OPEN[s - 1] + fret + (o.cents || 0) / 100), rnd = o.rnd || Math.random;
    const vel = o.vel ?? 0.7, pp = 0.13 + 0.06 * rnd(), pk = o.pickup ?? 0.16, bend = o.bend;
    const ph = new Float64Array(n); if (bend) { let a = 0; for (let i = 0; i < n; i++) { a += Math.pow(2, bend(i / sr) / 1200); ph[i] = a; } }
    for (let k = 1; k <= 28; k++) {
      const f = k * f0 * Math.sqrt(1 + B * k * k); if (f > sr * 0.42 || f > 9000) break;
      const a = vel * 0.5 * Math.abs(Math.sin(Math.PI * k * pp) * Math.sin(Math.PI * k * pk)) / Math.pow(k, 0.9 + 0.5 * (1 - vel)) , d = 0.9 + 0.22 * k + f / 2500, w = 2 * Math.PI * f / sr, p0 = rnd() * 0.6;
      const kd = Math.exp(-d / sr); let g = a;
      if (bend) for (let i = 0; i < n; i++) { y[i] += g * Math.sin(w * ph[i] + p0); g *= kd; }
      else { let c = Math.cos(p0), z = Math.sin(p0); const cw = Math.cos(w), sw = Math.sin(w); for (let i = 0; i < n; i++) { y[i] += g * z; const t = c * cw - z * sw; z = z * cw + c * sw; c = t; g *= kd; } }
    }
    const at = Math.round(sr * 0.0015), nb = Math.round(sr * 0.006), rel = Math.round(sr * 0.02);
    for (let i = 0; i < nb; i++) y[i] = y[i] * Math.min(1, i / at) + (rnd() - 0.5) * 0.12 * vel * (1 - i / nb);
    for (let i = 0; i < rel; i++) y[n - 1 - i] *= i / rel;
    return y;
  }

  /* ---------- Cámara: del video al mástil ---------- */
  // 4 puntos: cejuela c6, cejuela c1, traste 12 c1, traste 12 c6
  function homography(p) {
    const q = [[0, 1], [0, 0], [0.5, 0], [0.5, 1]], A = [];
    p.forEach(([x, y], i) => { const [u, v] = q[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
    for (let c = 0; c < 8; c++) {
      let b = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
      if (Math.abs(A[b][c]) < 1e-12) return null; [A[c], A[b]] = [A[b], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]; }
    }
    const h = A.map((r, i) => r[8] / r[i]);
    return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  }
  const neckPos = (H, x, y) => { const [u, v] = H(x, y); return u >= 0.97 ? null : { fret: -12 * Math.log2(1 - u), str: 1 + 5 * v }; };

  root.Pua = { OPEN, SIM_B, PC, PCE, KIND, hz, midi, median, Detector, bendOf, stringPrint, places, locate, chordOf, chordName, fits, fitsHard, earInput, earChord, pluck, homography, neckPos };
})(typeof globalThis !== 'undefined' ? globalThis : this);
