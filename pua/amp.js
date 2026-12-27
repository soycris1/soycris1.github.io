/* Púa: amplificador y banda. Todo se calcula aquí, sin grabaciones ni muestras.
   PuaAmp.core(sr) es el amplificador muestra por muestra: corre igual en vivo (AudioWorklet) y al preparar la banda. */
(root => {
  function core(sr) {
    // filtros de segundo orden (fórmulas RBJ)
    const bq = (t, f, q, db) => {
      const w = 2 * Math.PI * Math.min(f, sr * 0.45 * (t[1] === '4' ? 4 : 1)) / (sr * (t[1] === '4' ? 4 : 1)), c = Math.cos(w), a = Math.sin(w) / (2 * q), A = Math.pow(10, (db || 0) / 40); let b0, b1, b2, a0, a1, a2;
      if (t[0] === 'l') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; } else if (t[0] === 'h') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; } else { b0 = 1 + a * A; b1 = a1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a2 = 1 - a / A; }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let z1 = 0, z2 = 0; return x => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y + 1e-24; return y; };
    };
    let P, inH, up1, up2, dn1, dn2, mid, body, pres, lp1, lp2, tight, env = 0, open = 0, g = 0, dc = 0, dy = 0, off;
    const api = {
      set(p) {
        P = p; off = Math.tanh(p.bias || 0); inH = bq('h', p.hp, 0.7); up1 = bq('l4', sr * 0.4, 0.54); up2 = bq('l4', sr * 0.4, 1.3); dn1 = bq('l4', sr * 0.4, 0.54); dn2 = bq('l4', sr * 0.4, 1.3);
        mid = bq('p', p.mid[0], 0.8, p.mid[1]); body = bq('p', 120, 0.9, p.body); pres = bq('p', 2600, 1.1, p.pres); lp1 = bq('l', p.lp, 0.75); lp2 = bq('l', p.lp * 1.25, 0.6); tight = bq('h', 72, 0.7); return api;
      },
      run(x, y) {
        const at = 1 - Math.exp(-1 / (sr * 0.002)), re = 1 - Math.exp(-1 / (sr * 0.09)), fo = 1 - Math.exp(-1 / (sr * 0.0015));
        for (let i = 0; i < x.length; i++) {
          // compuerta: calla el zumbido de las pastillas cuando no tocas
          const v = inH(x[i]), m = Math.abs(v); env += (m - env) * (m > env ? fo : re); if (env > P.gate) open = 1; else if (env < P.gate * 0.45) open = 0; g += (open - g) * (open ? at : re);
          let o = 0; for (let k = 0; k < 4; k++) { let u = up2(up1(k ? 0 : v * 4)); u = Math.tanh(u * P.g1 + (P.bias || 0)) - off; if (P.g2) u = Math.tanh(u * P.g2); u = dn2(dn1(u)); if (!k) o = u; }
          dy = o - dc + 0.9985 * dy; dc = o; y[i] = lp2(lp1(pres(mid(body(tight(dy)))))) * P.level * g;
        }
        return y;
      }
    };
    return api;
  }
  // rev y eco: cuánto cuarto y cuánta repetición lleva cada sonido
  const TONES = {
    limpio: { name: 'Limpio', hp: 70, g1: 1.1, g2: 0, gate: 0.0004, mid: [500, -2], body: 1.5, pres: 3, lp: 6200, level: 0.95, rev: 0.16, eco: 0 },
    blues: { name: 'Blues', hp: 95, g1: 7, g2: 1.2, bias: 0.25, gate: 0.002, mid: [800, 3], body: 2, pres: 2, lp: 4600, level: 0.3, rev: 0.2, eco: 0.05 },
    rock: { name: 'Rock', hp: 115, g1: 20, g2: 2.6, bias: 0.18, gate: 0.003, mid: [750, 2.5], body: 2.5, pres: 4, lp: 4700, level: 0.16, rev: 0.17, eco: 0.1 },
    metal: { name: 'Metal', hp: 150, g1: 55, g2: 5, bias: 0.1, gate: 0.006, mid: [520, -5], body: 4.5, pres: 5.5, lp: 5200, level: 0.14, rev: 0.1, eco: 0.04 }
  };
  const worklet = `const core=${core.toString()};registerProcessor('ampli',class extends AudioWorkletProcessor{constructor(){super();this.a=null;this.m=new Float32Array(128);this.port.onmessage=e=>{this.a=(this.a||core(sampleRate)).set(e.data)}}process(i,o){const y=o[0][0],c=i[0];if(!y)return true;const m=this.m;m.fill(0);for(let j=0;j<c.length;j++)for(let k=0;k<128;k++)m[k]+=c[j][k];if(this.a)this.a.run(m,y);else y.set(m);return true}})`;

  /* ---------- Instrumentos de la banda ---------- */
  const hz = m => 440 * Math.pow(2, (m - 69) / 12), rel = (y, sr, s) => { const n = Math.min(y.length, Math.round(sr * s)); for (let i = 0; i < n; i++) y[y.length - 1 - i] *= i / n; return y; };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, noise = n => Float32Array.from({ length: n }, () => rnd() * 2 - 1);
  const hiss = (n, a) => { const w = noise(n); let l = 0, l2 = 0; return w.map(v => { l += a * (v - l); const h = v - l; l2 += a * (h - l2); return h - l2; }); };
  function bass(sr, m, d) { const n = Math.round(sr * (d + 0.03)), y = new Float32Array(n), w = 2 * Math.PI * hz(m) / sr; for (let k = 1; k <= 9; k++) { const a = Math.sin(Math.PI * k * 0.19) / Math.pow(k, 0.85), q = Math.exp(-(0.7 + 0.75 * k) / sr); let g = a; for (let i = 0; i < n; i++) { y[i] += g * Math.sin(w * k * i); g *= q; } } for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] * 1.5) * 0.62 * Math.min(1, i / (sr * 0.004)); return rel(y, sr, 0.03); }
  function pad(sr, m, d) { const n = Math.round(sr * (d + 0.35)), y = new Float32Array(n); for (const det of [-0.07, 0, 0.08]) { const f = hz(m + det), p = rnd() * 6; for (let k = 1; k <= 7; k++) { const w = 2 * Math.PI * f * k / sr, a = 0.055 / Math.pow(k, 1.5); for (let i = 0; i < n; i++) y[i] += a * Math.sin(w * i + p * k); } } const at = sr * 0.12; for (let i = 0; i < at; i++) y[i] *= i / at; return rel(y, sr, 0.35); }
  // guitarra de la banda: las mismas cuerdas simuladas, pasadas por el amplificador
  function gtr(sr, ms, d, tone, pluck, OPEN) { const n = Math.round(sr * (d + 0.06)), x = new Float32Array(n + 1), y = new Float32Array(n + 1), c = (rnd() - 0.5) * 9; ms.forEach((m, k) => { let s = 6; for (let i = 6; i >= 1; i--) if (m >= OPEN[i - 1]) { s = i; } const z = pluck(sr, s, m - OPEN[s - 1], { dur: d + 0.05, vel: 0.75, cents: c, rnd }), o = Math.round(k * 0.006 * sr); for (let i = 0; i < z.length && i + o < n; i++) x[i + o] += z[i] * 0.75; }); core(sr).set({ ...TONES[tone], gate: 0 }).run(x, y); return rel(y, sr, 0.06); }
  const DR = {
    kick(sr) { const n = Math.round(sr * 0.34), y = new Float32Array(n), c = hiss(n, 0.4); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += 2 * Math.PI * (47 + 115 * Math.exp(-t * 42)) / sr; y[i] = Math.tanh(1.7 * Math.sin(p) * Math.exp(-t * 11)) * 0.95 + c[i] * 0.35 * Math.exp(-t * 260); } return rel(y, sr, 0.02); },
    snare(sr) { const n = Math.round(sr * 0.3), y = new Float32Array(n), h = hiss(n, 0.22); for (let i = 0; i < n; i++) { const t = i / sr; y[i] = Math.tanh(1.4 * (0.62 * Math.sin(2 * Math.PI * (186 + 60 * Math.exp(-t * 60)) * t) * Math.exp(-t * 24) + 0.28 * Math.sin(2 * Math.PI * 331 * t) * Math.exp(-t * 32) + h[i] * 0.95 * Math.exp(-t * 15))) * 0.72; } return rel(y, sr, 0.02); },
    hat(sr, o) { const n = Math.round(sr * (o ? 0.42 : 0.07)), y = hiss(n, 0.62); for (let i = 0; i < n; i++) y[i] *= 0.5 * Math.exp(-i / sr * (o ? 9 : 62)); return rel(y, sr, 0.01); },
    crash(sr) { const n = Math.round(sr * 1.9), y = hiss(n, 0.5), F = [2093, 3137, 3911, 4733, 5881, 7103]; for (let i = 0; i < n; i++) { const t = i / sr; let r = 0; for (const f of F) r += Math.sin(2 * Math.PI * f * t); y[i] = (y[i] * 0.62 + r * 0.035) * Math.exp(-t * 2.5); } return rel(y, sr, 0.1); },
    tom(sr, f) { const n = Math.round(sr * 0.38), y = new Float32Array(n), h = hiss(n, 0.3); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr; p += 2 * Math.PI * f * (1 + 0.55 * Math.exp(-t * 26)) / sr; y[i] = Math.tanh(1.3 * Math.sin(p) * Math.exp(-t * 9)) * 0.8 + h[i] * 0.14 * Math.exp(-t * 45); } return rel(y, sr, 0.02); }
  };
  const drum = (sr, m) => m === 35 || m === 36 ? DR.kick(sr) : m >= 37 && m <= 40 ? DR.snare(sr) : m === 42 || m === 44 ? DR.hat(sr) : m === 46 ? DR.hat(sr, 1) : [41, 43, 45, 47, 48, 50].includes(m) ? DR.tom(sr, { 41: 78, 43: 92, 45: 110, 47: 132, 48: 150, 50: 172 }[m]) : DR.crash(sr);

  // un sonido de la banda a partir de su ficha { snd, m, ms, d }
  const SR = 48000, render = (j, P) => j.snd === 'dr' ? drum(SR, j.m) : j.snd === 'bass' ? bass(SR, j.m, j.d) : j.snd === 'pad' ? pad(SR, j.m, j.d) : gtr(SR, j.ms || [j.m], j.d, j.snd === 'lead' ? 'blues' : 'rock', P.pluck, P.OPEN);

  // la cadena en vivo: entrada → amplificador → cuarto y eco → salida
  function room(ctx) { const n = Math.round(ctx.sampleRate * 1.3), b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const y = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; l += (0.5 - 0.32 * t) * ((rnd() * 2 - 1) - l); y[i] = i < ctx.sampleRate * 0.009 ? 0 : l * Math.exp(-t * 4.6); } } return b; }
  function chain(ctx) {
    const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; }, inp = G(1), out = G(1), rev = G(0), eco = G(0), fb = G(0.32), dl = ctx.createDelay(1), cv = ctx.createConvolver(), lp = ctx.createBiquadFilter(); let node = null;
    dl.delayTime.value = 0.34; lp.type = 'lowpass'; lp.frequency.value = 2600; cv.buffer = room(ctx); try { node = new AudioWorkletNode(ctx, 'ampli', { outputChannelCount: [1] }); inp.connect(node); } catch { node = null; } const a = node || inp;
    a.connect(out); a.connect(rev); rev.connect(cv); cv.connect(out); a.connect(eco); eco.connect(dl); dl.connect(lp); lp.connect(out); lp.connect(fb); fb.connect(dl);
    return { in: inp, out, ok: !!node, tone(k) { const t = TONES[k] || TONES.limpio; if (!node) return; node.port.postMessage(t); rev.gain.setTargetAtTime(t.rev * 3, ctx.currentTime, 0.02); eco.gain.setTargetAtTime(t.eco * 2.2, ctx.currentTime, 0.02); } };
  }
  root.PuaAmp = { core, TONES, worklet, chain, bass, drum, render, SR };
})(typeof globalThis !== 'undefined' ? globalThis : this);
