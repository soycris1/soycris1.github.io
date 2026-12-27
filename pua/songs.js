/* Púa: canciones. Lee Guitar Pro / MusicXML (con alphaTab) y MIDI, elige digitación y trae riffs propios.
   Formato interno: { title, artist, bars:[{t,n,d,bpm}], len, tracks:[{name,program,drum,tuning,fing,notes:[{t,d,s,f,m,...técnicas}]}] }, con tiempos en segundos. */
(function (root) {
  'use strict';
  const STD = [64, 59, 55, 50, 45, 40];
  const GM = ['Piano', 'Percusión melódica', 'Órgano', 'Guitarra', 'Bajo', 'Cuerdas', 'Ensamble', 'Metales', 'Saxofón', 'Flauta', 'Sintetizador', 'Pad', 'Efectos', 'Étnico', 'Percusión', 'Efectos'];

  /* ---------- Digitación: la posición más cómoda, viendo toda la frase ---------- */
  function shapes(ms, tun) {
    const out = [], n = ms.length, used = new Set(), cur = [];
    const rec = i => {
      if (out.length > 400) return;
      if (i === n) { const fr = cur.filter(c => c.f), lo = fr.length ? Math.min(...fr.map(c => c.f)) : 0, hi = fr.length ? Math.max(...fr.map(c => c.f)) : 0; if (hi - lo > (lo > 7 ? 5 : 4) || new Set(fr.map(c => c.f)).size > 4) return; out.push({ c: cur.map(c => ({ ...c })), lo, cost: (hi - lo) * 0.7 + (lo > 12 ? (lo - 12) * 0.8 : lo * 0.06) + (fr.length > 4 ? (fr.filter(c => c.f === lo).length > 1 ? 0.6 : 4) : 0) }); return; }
      for (let s = 1; s <= 6; s++) { const f = ms[i] - tun[s - 1]; if (used.has(s) || f < 0 || f > 20) continue; used.add(s); cur.push({ s, f }); rec(i + 1); cur.pop(); used.delete(s); }
    };
    rec(0); return out.sort((a, b) => a.cost - b.cost).slice(0, 40);
  }
  function finger(notes, tun = STD) {
    notes.sort((a, b) => a.t - b.t || a.m - b.m); const G = [];
    for (const n of notes) { const g = G[G.length - 1]; if (g && n.t - g.t < 0.03) { if (!g.n.some(x => x.m === n.m)) g.n.push(n); } else G.push({ t: n.t, n: [n] }); }
    for (const g of G) { while (g.n.length > 6) g.n.splice(1 + (g.n.length >> 1), 1); g.o = shapes(g.n.map(n => n.m), tun); while (!g.o.length && g.n.length > 1) { g.n.splice(g.n.length > 2 ? 1 : 0, 1); g.o = shapes(g.n.map(n => n.m), tun); } }
    const P = G.filter(g => g.o.length); let prev = null;
    for (const g of P) {
      for (const o of g.o) { o.pos = o.lo; o.sum = o.cost; o.from = null; if (prev) { let b = Infinity; const gap = Math.min(1, (g.t - prev.t) / 0.6); for (const q of prev.o) { const p = q.pos || o.lo, mv = o.lo ? Math.abs(o.lo - p) : 0, same = o.c.length === 1 && q.c.length === 1 ? Math.abs(o.c[0].s - q.c[0].s) * 0.12 : 0, c = q.sum + mv * (1.1 - 0.5 * gap) + (mv > 4 ? 1.5 : 0) + same; if (c < b) { b = c; o.from = q; } } o.sum = b + o.cost; if (!o.lo) o.pos = o.from.pos; } }
      prev = g;
    }
    const res = []; if (prev) { let o = prev.o.reduce((a, b) => a.sum < b.sum ? a : b); for (let i = P.length - 1; i >= 0; i--) { P[i].n.forEach((n, k) => { n.s = o.c[k].s; n.f = o.c[k].f; res.push(n); }); o = o.from; } }
    return res.sort((a, b) => a.t - b.t || b.s - a.s);
  }
  // si la pista queda fuera de la guitarra, muévela por octavas completas
  function intoRange(notes) { if (!notes.length) return 0; let best = 0, bs = -1; for (const o of [0, 12, -12, 24, -24]) { const k = notes.filter(n => n.m + o >= 40 && n.m + o <= 84).length - Math.abs(o) * 0.001; if (k > bs) { bs = k; best = o; } } if (best) notes.forEach(n => n.m += best); return best; }

  /* ---------- MIDI ---------- */
  function readMidi(buf, name) {
    const d = new DataView(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf); let p = 0; const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p++)); return s; }, u32 = () => (p += 4, d.getUint32(p - 4)), u16 = () => (p += 2, d.getUint16(p - 2));
    if (str(4) === 'RIFF') { p = 20; if (str(4) !== 'MThd') throw new Error('No es un MIDI válido'); } else { p = 0; if (str(4) !== 'MThd') throw new Error('No es un MIDI válido'); }
    const hl = u32(), h0 = p, fmt = u16(), nt = u16(), div = u16(); p = h0 + hl; if (div & 0x8000) throw new Error('Este MIDI usa un tiempo (SMPTE) que no manejo');
    const tempo = [], sig = [], parts = new Map(); let end = 0, title = '';
    for (let k = 0; k < nt && p + 8 <= d.byteLength; k++) {
      const id = str(4), len = u32(), stop = Math.min(d.byteLength, p + len); if (id !== 'MTrk') { p = stop; continue; }
      let t = 0, run = 0, nm = ''; const prog = {}, on = {}, v = () => { let x = 0, b; do { b = d.getUint8(p++); x = x * 128 + (b & 127); } while (b & 128 && p < stop); return x; };
      const part = c => { const key = k + ':' + c; if (!parts.has(key)) parts.set(key, { ch: c, prog: prog[c] || 0, notes: [], get name() { return nm; } }); return parts.get(key); };
      while (p < stop) {
        t += v(); let s = d.getUint8(p); if (s & 128) { p++; if (s < 0xF0) run = s; } else s = run; const c = s & 15, ty = s >> 4;
        if (s === 0xFF) { const mt = d.getUint8(p++), l = v(), q = p; if (mt === 0x51) tempo.push({ t, us: (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2) }); else if (mt === 0x58) sig.push({ t, n: d.getUint8(p), d: 1 << d.getUint8(p + 1) }); else if (mt === 3) { const b = new Uint8Array(d.buffer, p, l); nm = new TextDecoder().decode(b).replace(/[\u0000-\u001f\ufffd]/g, '').trim(); if (k === 0) title = nm; } p = q + l; if (mt === 0x2F) break; }
        else if (s === 0xF0 || s === 0xF7) { const l = v(); p += l; }
        else if (ty === 8 || ty === 9) { const key = d.getUint8(p++), vel = d.getUint8(p++), q = c + ':' + key; if (on[q]) { const n = on[q]; n.d = t - n.t; delete on[q]; } if (ty === 9 && vel) { const n = on[q] = { t, d: div / 4, m: key, v: vel / 127 }; part(c).notes.push(n); } }
        else if (ty === 12) { prog[c] = d.getUint8(p++); const e = parts.get(k + ':' + c); if (e && !e.notes.length) e.prog = prog[c]; } else if (ty === 13) p++; else p += 2;
        if (t > end) end = t;
      }
      p = stop;
    }
    tempo.sort((a, b) => a.t - b.t); sig.sort((a, b) => a.t - b.t); if (!tempo.length || tempo[0].t > 0) tempo.unshift({ t: 0, us: 500000 }); if (!sig.length || sig[0].t > 0) sig.unshift({ t: 0, n: 4, d: 4 });
    let acc = 0; tempo.forEach((x, i) => { if (i) acc += (x.t - tempo[i - 1].t) / div * tempo[i - 1].us / 1e6; x.s = acc; }); const at = t => { let i = tempo.length - 1; while (i && tempo[i].t > t) i--; return tempo[i].s + (t - tempo[i].t) / div * tempo[i].us / 1e6; }, bpm = t => { let i = tempo.length - 1; while (i && tempo[i].t > t) i--; return 6e7 / tempo[i].us; };
    const bars = []; for (let t = 0, i = 0; t < end;) { while (i + 1 < sig.length && sig[i + 1].t <= t) i++; bars.push({ t: at(t), n: sig[i].n, d: sig[i].d, bpm: bpm(t) }); t += Math.max(1, div * 4 * sig[i].n / sig[i].d); }
    const tracks = [...parts.values()].filter(x => x.notes.length).map(x => ({ name: x.name || (x.ch === 9 ? 'Batería' : GM[x.prog >> 3]), program: x.prog, drum: x.ch === 9, tuning: STD, fing: false, notes: x.notes.map(n => { const a = at(n.t); return { t: a, d: Math.max(0.05, at(n.t + n.d) - a), m: n.m, v: n.v }; }).sort((a, b) => a.t - b.t) }));
    if (!tracks.length) throw new Error('Este MIDI no trae notas');
    return done({ title: title && tracks.length > 1 && title.length > 2 ? title : name, artist: '', bars, len: at(end), tracks });
  }

  /* ---------- Guitar Pro y MusicXML ---------- */
  function readScore(A, bytes, name) {
    const set = new A.Settings(); let sc; const lv = A.Logger.logLevel; A.Logger.logLevel = A.LogLevel.None;
    try { sc = A.importer.ScoreLoader.loadScoreFromBytes(bytes, set); } catch (e) { throw new Error('No pude leer este archivo. Puede estar dañado o tener contraseña'); } finally { A.Logger.logLevel = lv; }
    const mf = new A.midi.MidiFile(), g = new A.midi.MidiFileGenerator(sc, set, new A.midi.AlphaSynthMidiFileHandler(mf, true)); g.generate();
    const MB = g.tickLookup.masterBars, T = []; for (const b of MB) for (const c of b.tempoChanges) if (!T.length || T[T.length - 1].bpm !== c.tempo) T.push({ t: c.tick, bpm: c.tempo }); if (!T.length) T.push({ t: 0, bpm: sc.tempo || 120 });
    T.sort((a, b) => a.t - b.t); let acc = 0; T.forEach((x, i) => { if (i) acc += (x.t - T[i - 1].t) / 960 * 60 / T[i - 1].bpm; x.s = acc; }); const at = t => { let i = T.length - 1; while (i && T[i].t > t) i--; return T[i].s + (t - T[i].t) / 960 * 60 / T[i].bpm; };
    const bars = MB.map(b => ({ t: at(b.start), n: b.masterBar.timeSignatureNumerator, d: b.masterBar.timeSignatureDenominator, bpm: b.tempo, sec: b.masterBar.section?.text || '' })), len = at(MB[MB.length - 1].end), tracks = [];
    const drums = {}; for (const e of mf.events || mf.tracks?.flatMap(t => t.events) || []) if (e.noteKey !== undefined && e.noteVelocity > 0 && e.channel === 9 && (e.type === undefined || e.type === A.midi.MidiEventType.NoteOn)) (drums[e.track] ||= []).push({ t: at(e.tick), d: 0.1, m: e.noteKey, v: e.noteVelocity / 127 });
    sc.tracks.forEach((tr, ti) => tr.staves.forEach((st, si) => {
      if (st.isPercussion || tr.playbackInfo.primaryChannel === 9) { if (!si && drums[ti]) tracks.push({ name: tr.name || 'Batería', program: 0, drum: true, tuning: STD, fing: true, notes: drums[ti] }); return; }
      const tun = st.tuning || [], six = tun.length === 6, notes = [];
      for (const mb of MB) { const bar = st.bars[mb.masterBar.index]; if (!bar) continue; for (const vo of bar.voices) for (const be of vo.beats) for (const n of be.notes) {
        const a = at(mb.start + be.playbackStart), e = at(mb.start + be.playbackStart + be.playbackDuration);
        if (n.isTieDestination) { for (let i = notes.length - 1; i >= 0 && i > notes.length - 14; i--) if (notes[i].m === n.realValue || notes[i].f === n.fret && notes[i].k === n.string) { notes[i].d = e - notes[i].t; if (n.vibrato || be.vibrato) notes[i].vib = 1; addBend(notes[i], n); break; } continue; }
        const o = { t: a, d: Math.max(0.05, e - a), m: n.realValue, v: 0.7 }; if (n.isStringed) { o.k = n.string; o.f = n.fret; if (six) o.s = 7 - n.string; }
        addBend(o, n); if (n.vibrato || be.vibrato) o.vib = 1; if (n.isPalmMute) o.pm = 1; if (n.isDead) o.x = 1; if (n.harmonicType) o.hm = 1; if (n.hammerPullOrigin) o.hp = 1; if (n.slideOrigin) o.sl = 1; if (be.graceType) o.gr = 1; notes.push(o);
      } }
      if (notes.length) tracks.push({ name: (tr.name || GM[tr.playbackInfo.program >> 3]) + (tr.staves.length > 1 ? ` (${si + 1})` : ''), program: tr.playbackInfo.program, drum: false, tuning: six ? tun.map(x => x + (st.capo || 0)) : STD, capo: st.capo || 0, fing: six && notes.every(n => n.s), notes: notes.sort((a, b) => a.t - b.t || (b.s || 0) - (a.s || 0)) });
    }));
    if (!tracks.length) throw new Error('El archivo no trae notas');
    return done({ title: sc.title || name, artist: sc.artist || '', bars, len, tracks });
  }
  function addBend(o, n) { const p = n.bendPoints; if (!n.bendType || !p || !p.length) return; const mx = Math.max(...p.map(q => q.value)); if (mx > 0) { o.b = Math.max(o.b || 0, mx * 50); if (p[0].value > 0) o.pre = p[0].value * 50; } }
  function done(s) { s.tracks.forEach(t => { t.guitar = !t.drum && (t.program >= 24 && t.program <= 31); t.bass = !t.drum && t.program >= 32 && t.program <= 39; t.count = t.notes.length; }); s.best = pick(s); return s; }
  function pick(s) { const v = t => t.drum ? -1 : (t.guitar ? 1e6 : 0) + (t.fing ? 5e5 : 0) - (t.bass ? 4e5 : 0) + (/solo|lead|principal/i.test(t.name) ? 200 : 0) + Math.min(t.count, 4000); let b = 0; s.tracks.forEach((t, i) => { if (v(t) > v(s.tracks[b])) b = i; }); return b; }
  // qué dedo va en cada nota: 1 índice, 2 medio, 3 anular, 4 meñique, 0 al aire
  function fingers(ns, hand) {
    const F = ns.filter(n => n.f).sort((a, b) => a.f - b.f || b.s - a.s); ns.forEach(n => n.g = 0); if (!F.length) return; const lo = F[0].f, hi = F[F.length - 1].f;
    if (ns.length === 1) { F[0].g = Math.max(1, Math.min(4, lo - hand + 1)); return; }
    if (F.length === 2 && ns.length === 6 && lo === 2 && hi === 2) { F[0].g = 2; F[1].g = 3; return; }
    let k = 0, prev = 0; const low = F.filter(n => n.f === lo); if (F.length > 4 && low.length > 1) { low.forEach(n => n.g = 1); k = low.length; prev = 1; }
    for (; k < F.length; k++) { prev = Math.min(4, Math.max(prev + 1, F[k].f - lo + 1)); if (F.length - k > 4 - prev + 1) prev = Math.max(1, 4 - (F.length - k) + 1); F[k].g = prev; }
  }
  // cuatro versiones de lo mismo. Cada nivel contiene al anterior, en los mismos trastes, así que nada de lo aprendido se desaprende.
  // 1 Fácil: la nota que sostiene cada momento. 2 Medio: más ritmo y acordes de tres cuerdas. 3 Difícil: acordes completos y bends. 4 Pro: tal cual.
  const LV = ['', 'Fácil', 'Medio', 'Difícil', 'Pro'];
  function weigh(ev, bars) {
    ev.forEach((e, i) => {
      const b = bars[e.bar], end = bars[e.bar + 1]?.t ?? b.t + 60 / b.bpm * b.n * 4 / b.d, q = (end - b.t) / b.n, x = (e.t - b.t) / q, k = Math.round(x), on = Math.abs(x - k) < 0.12, half = Math.abs(x * 2 - Math.round(x * 2)) < 0.2, mid = b.d === 8 && b.n % 3 === 0 ? 3 : b.n % 2 ? 0 : b.n / 2, p = ev[i - 1], nx = ev[i + 1], key = y => y.n.map(n => n.m).join(), hi = y => Math.max(...y.n.map(n => n.m));
      let w = on ? (k % b.n === 0 ? 4 : mid && k % mid === 0 ? 3 : 2) : half ? 0.9 : 0; w += Math.min(1.5, (nx ? nx.t - e.t : e.d) / q * 0.8) + Math.min(1, e.d / q * 0.4);
      if (!p || key(p) !== key(e)) w += e.n.length > 2 ? 2 : 0.5; if (p && nx && e.n.length === 1 && (hi(e) > hi(p) && hi(e) > hi(nx) || hi(e) < hi(p) && hi(e) < hi(nx))) w += 0.5; if (e.n.some(n => n.b)) w += 1;
      if (e.n.every(n => n.x)) w -= 4; if (e.n[0].gr) w -= 5; if (e.n[0].hp || e.n[0].sl) w -= 0.4; const c = e.n[0].c; if (c) w += (c - 80) / 25; e.w = w; e.q = q;
    });
  }
  function grades(ev, bars) {
    weigh(ev, bars); const keep = new Set(), out = [null], ord = ev.map((e, i) => i).sort((a, b) => ev[b].w - ev[a].w || a - b);
    // [separación mínima en segundos, en pulsos]
    for (const [lv, sec, bt] of [[1, 0.8, 1], [2, 0.4, 0.5], [3, 0.19, 0.25]]) {
      for (const i of ord) { if (keep.has(i) || ev[i].w < (lv < 3 ? -1 : -3)) continue; const gap = Math.max(sec, bt * ev[i].q) * 0.88; let ok = true; for (let j = i - 1; j >= 0 && ev[i].t - ev[j].t < gap && ok; j--) ok = !keep.has(j); for (let j = i + 1; j < ev.length && ev[j].t - ev[i].t < gap && ok; j++) ok = !keep.has(j); if (ok) keep.add(i); }
      const E = [...keep].sort((a, b) => a - b).map(i => ({ ...ev[i], src: i, n: slim(ev[i], lv, ev[i - 1], keep.has(i - 1)) })); for (const e of E) { const f = e.n.filter(n => n.f).map(n => n.f); e.lo = f.length ? Math.min(...f) : 0; if (f.length && Math.max(...f) > e.hand + 3) { e.hand = Math.max(1, Math.max(...f) - 3); fingers(e.n, e.hand); } if (e.n.length < ev[e.src].n.length) e.sub = 1; e.d = Math.max(...e.n.map(n => n.d)); }
      strokes(E, bars); out.push(E);
    }
    out.push(ev); const sig = E => E.map(e => e.t.toFixed(3) + e.n.map(n => `${n.s}.${n.f}${n.b || ''}${n.vib || ''}${n.hp || ''}`)).join(' '), S = out.map((E, i) => i ? sig(E) : ''), have = [1, 2, 3, 4].filter(l => l === 4 || S[l] !== S[l + 1]);
    return { ev: out, have };
  }
  function slim(e, lv, prev, linked) {
    let ns = [...e.n].sort((a, b) => a.m - b.m); if (lv < 3 && ns.some(n => !n.x)) ns = ns.filter(n => !n.x); if (lv === 1) ns = [ns.length === 2 && ns[1].m - ns[0].m !== 7 ? ns[1] : ns[0]]; else if (lv === 2 && ns.length > 3) ns = ns.slice(0, 3);
    return ns.map(n => { const o = { ...n }; delete o.vib; delete o.gr; if (lv < 3) { delete o.pm; if (o.b) { const u = Math.round(o.b / 100); if (o.f + u <= 22) { o.f += u; o.m += u; } delete o.b; delete o.pre; } } if (lv < 3 || !linked) { delete o.hp; delete o.sl; } return o; });
  }
  // partes para aprender: secciones del archivo o de 2 a 4 compases; las que se repiten igual se estudian una sola vez
  function parts(ev, bars, len) {
    const cnt = bars.map(() => 0); ev.forEach(e => cnt[e.bar]++); const out = [], every = [], sig = new Map(), end = i => bars[i]?.t ?? len; let i = 0, rep = 0;
    while (i < bars.length) { if (!cnt[i]) { i++; continue; } let j = i + 1, n = cnt[i]; while (j < bars.length && j - i < 4 && n + cnt[j] <= 26 && !bars[j].sec) n += cnt[j++]; if (j === bars.length - 1 && cnt[j]) j++; while (j - 1 > i && !cnt[j - 1]) j--; const a = bars[i].t, b = end(j), q = (b - a) / (j - i), k = ev.filter(e => e.t >= a - 0.01 && e.t < b - 0.01).map(e => Math.round((e.t - a) / q * 16) + ':' + e.n.map(x => x.s + '.' + x.f).join('+')).join(' ') + '|' + (j - i); if (sig.has(k)) rep++; else { sig.set(k, out.length); out.push({ i, j: j - 1, a, b, n, sec: bars[i].sec || '' }); } every.push({ a, b, ref: sig.get(k) }); i = j; }
    return { list: out, rep, every };
  }
  // deja una pista lista para tocar: digitación, octava y grupos
  function prepare(song, i, easy) {
    const tr = song.tracks[i]; let notes = tr.notes.map(n => ({ ...n })), moved = 0, guessed = false; if (!tr.fing) { moved = intoRange(notes); notes = finger(notes, STD); guessed = true; }
    const ev = []; for (const n of notes) { const e = ev[ev.length - 1]; if (e && n.t - e.t < 0.025) { if (!e.n.some(x => x.s === n.s)) e.n.push(n); } else ev.push({ t: n.t, n: [n] }); }
    if (easy) ev.forEach(e => { if (e.n.length > 1) e.n = [e.n.reduce((a, b) => a.m < b.m ? a : b)]; });
    let bi = 0, last = 1; ev.forEach((e, k) => { while (bi + 1 < song.bars.length && song.bars[bi + 1].t <= e.t + 0.01) bi++; e.bar = bi; e.i = k; e.d = Math.max(...e.n.map(n => n.d)); const f = e.n.filter(n => n.f).map(n => n.f); e.lo = f.length ? Math.min(...f) : 0; });
    // la mano se queda mientras alcance; cuando no, mira lo que viene y se coloca para tocar más notas sin moverse
    last = 0; ev.forEach((e, k) => { const F = x => x.n.filter(n => n.f).map(n => n.f), f = F(e), far = f.length && (!last || Math.min(...f) < last || Math.max(...f) > last + 3); if (far || !last) { let lo = 99, hi = 0; for (const x of ev.slice(k, k + 16)) { const y = F(x); if (!y.length) continue; const a = Math.min(lo, ...y), b = Math.max(hi, ...y); if (b - a > 3 && hi) break; lo = a; hi = b; } last = !hi ? last || 1 : hi <= 4 ? 1 : lo; } e.hand = last; fingers(e.n, e.hand); }); strokes(ev, song.bars);
    return { ev, moved, guessed, tuning: guessed ? STD : tr.tuning, maxFret: Math.max(0, ...notes.map(n => n.f)) };
  }

  /* ---------- Riffs propios ---------- */
  // "cuerda.traste" + técnicas (b2 bend de un tono, b1 medio, ~ vibrato, h ligado, m apagado) : pulsos
  // rolas con banda completa: aquí la música no se detiene y la banda llena todo
  const JAM = [
    { id: 'j1', title: 'Tu primera rola', lv: 1, jam: 1, what: 'Una sola cuerda, con banda completa', bpm: 92, chords: 'Em G C A', parts: 'iiaaaabbbbccccccccz', bars: ['r:4', 'r:4', ...Array(4).fill('6.0:2 6.0:2'), ...Array(4).fill('6.0 6.0 6.0:2'), ...Array(8).fill('6.0 6.0 6.0 6.0'), '6.0:4'], tip: 'Toca solo la cuerda 6, la más gruesa, sin pisar nada. La banda hace lo demás.' },
    { id: 'j2', title: 'Cuatro acordes con banda', lv: 2, jam: 2, what: 'E5, G5, C5 y A5: tú eres la guitarra', bpm: 96, chords: 'Em G C A', parts: 'iiaaaabbbbccccccccz', bars: ['r:4', 'r:4', 'E5:4', 'G5:4', 'C5:4', 'A5:4', 'E5:2 E5:2', 'G5:2 G5:2', 'C5:2 C5:2', 'A5:2 A5:2', ...Array(2).fill(['E5 E5 E5:2', 'G5 G5 G5:2', 'C5 C5 C5:2', 'A5 A5 A5:2']).flat(), 'E5:4'], tip: 'Es la misma forma de la mano: solo la mueves por el mástil. Deja sonar cada acorde.' }
  ];
  const OWN = [...JAM,
    { id: 'a1', title: 'Cambia de cuerda', lv: 1, what: 'Cuerdas 6 y 5, sin pisar nada', bpm: 66, roots: 'E A E A', bars: ['6.0 6.0 6.0 6.0', '5.0 5.0 5.0 5.0', '6.0 6.0 5.0 5.0', '6.0 5.0 6.0:2', '5.0 5.0 6.0 6.0', '6.0 5.0 6.0 5.0', '6.0:4'], tip: 'Toca hacia abajo con la púa, cerca de la pastilla de en medio. Todavía no pises nada.' },
    { id: 'o1', title: 'Las seis cuerdas', lv: 1, what: 'Cuerdas al aire, una por una', bpm: 76, roots: 'E A D G E A G E', bars: ['6.0 6.0 5.0 5.0', '5.0 5.0 4.0 4.0', '4.0 4.0 3.0 3.0', '3.0 2.0 1.0:2', '6.0 5.0 6.0 5.0', '5.0 4.0 3.0 4.0', '3.0 2.0 3.0 2.0', '1.0 3.0 6.0:2'], tip: 'Recorre las seis cuerdas, de la gruesa a la delgada. Mira el color: es el mismo del mástil.' },
    { id: 'a2', title: 'Cuatro dedos', lv: 1, what: 'Un dedo por traste', bpm: 66, roots: 'E A D G', bars: ['6.1 6.2 6.3 6.4', '5.1 5.2 5.3 5.4', '4.1 4.2 4.3 4.4', '3.1 3.2 3.3 3.4', '3.4 3.3 3.2 3.1', '4.4 4.3 4.2 4.1', '5.4 5.3 5.2 5.1', '6.4 6.3 6.2 6.1'], tip: 'Índice en el traste 1, medio en el 2, anular en el 3 y meñique en el 4. Pisa junto al metal, no encima.' },
    { id: 'a3', title: 'Escalera corta', lv: 1, what: 'Subir y bajar con cuerdas al aire', bpm: 70, roots: 'E E G E', bars: ['6.0 6.3 5.0 5.2', '4.0 4.2 3.0 3.2', '2.0 2.3 1.0 1.3', '1.3 1.0 2.3 2.0', '3.2 3.0 4.2 4.0', '5.2 5.0 6.3 6.0', '6.0:4'], tip: 'Es la escala con la que se hacen muchísimos riffs. Apréndela de memoria.' },
    { id: 'o2', title: 'Paso de gato', lv: 1, what: 'Tu primer riff, en las cuerdas gruesas', bpm: 84, roots: 'E E A E', bars: ['6.0 6.0:.5 6.3:.5 5.2 5.0', '6.0 6.0:.5 6.3:.5 6.2 6.0', '5.0 5.0:.5 5.3:.5 4.2 4.0', '6.3 6.2 6.0:2', '6.0 6.0:.5 6.3:.5 5.2 5.0', '6.0 6.0:.5 6.3:.5 6.2 6.0', '5.3 5.2 5.0 6.3', '6.0:4'], loop: 1, tip: 'Solo usas los trastes 2 y 3. Deja la mano quieta y mueve los dedos.' },
    { id: 'b1', title: 'Tu primer acorde', lv: 1, what: 'Mi menor, con dos dedos', bpm: 66, roots: 'E', bars: ['Em:4', 'Em:4', 'Em:2 Em:2', 'Em:2 Em:2', 'Em Em Em Em', 'Em:4'], tip: 'Medio y anular en el traste 2, cuerdas 5 y 4. Las demás suenan al aire: que tus dedos no las toquen.' },
    { id: 'b2', title: 'Ida y vuelta', lv: 1, what: 'De Em a Am', bpm: 66, roots: 'E A E A', bars: ['Em:4', 'Am:4', 'Em:4', 'Am:4', 'Em:2 Am:2', 'Em:2 Am:2', 'Em:4'], tip: 'En Am no toques la cuerda 6. Mueve los dedos juntos, no uno por uno.' },
    { id: 'b3', title: 'Sol y Re', lv: 1, what: 'Dos acordes brillantes', bpm: 66, roots: 'G D G D', bars: ['G:4', 'D:4', 'G:4', 'D:4', 'G:2 D:2', 'G:2 D:2', 'G:4'], tip: 'En D toca solo las cuatro cuerdas delgadas.' },
    { id: 'b4', title: 'Do sin miedo', lv: 1, what: 'El que más cuesta al principio', bpm: 66, roots: 'A C A C', bars: ['Am:4', 'C:4', 'Am:4', 'C:4', 'Am:2 C:2', 'Am:2 C:2', 'C:4'], tip: 'De Am a C solo se mueve el anular: los otros dos dedos se quedan en su lugar.' },
    { id: 'o3', title: 'Cuatro puertas', lv: 2, what: 'Cambios de acorde sin prisa: Em, G, D y Am', bpm: 72, roots: 'E G D A', bars: ['Em:2 Em:2', 'G:2 G:2', 'D:2 D:2', 'Am:2 Am:2', 'Em:2 Em Em', 'G:2 G G', 'D:2 D D', 'Am:2 Am:2', 'Em:4'], tip: 'Cambia de acorde en el último golpe, no después. Si se atora, usa Aprender paso a paso.' },
    { id: 'c1', title: 'Abajo, abajo, arriba', lv: 2, what: 'Rasgueo con corcheas', bpm: 72, roots: 'E E A E', bars: ['Em Em Em Em', 'Em Em Em:.5 Em:.5 Em', 'Em Em:.5 Em:.5 Em Em', 'Em Em:.5 Em:.5 Em:.5 Em:.5 Em', 'Am Am:.5 Am:.5 Am Am', 'Em Em:.5 Em:.5 Em Em', 'Em:4'], tip: 'La mano derecha no se detiene: baja en cada pulso y sube en medio.' },
    { id: 'c2', title: 'Dos dedos, mucho ruido', lv: 2, what: 'E5, A5 y G5', bpm: 80, roots: 'E A G A', bars: ['E5:2 E5:2', 'A5:2 A5:2', 'G5:2 G5:2', 'A5:2 A5:2', 'E5 E5 A5 A5', 'G5 G5 A5 A5', 'E5:4'], tip: 'Toca solo las cuerdas marcadas. Aquí la distorsión suena muy bien.' },
    { id: 'o4', title: 'Motor frío', lv: 2, what: 'Acordes de poder y notas apagadas', bpm: 100, roots: 'A A F G', bars: ['A5 5.0m:.5 5.0m:.5 5.0m:.5 5.0m:.5 A5', 'A5 5.0m:.5 5.0m:.5 5.3:.5 5.2:.5 5.0', 'F5 6.1m:.5 6.1m:.5 6.1m:.5 6.1m:.5 F5', 'G5 6.3m:.5 6.3m:.5 G5:2', 'A5 5.0m:.5 5.0m:.5 5.0m:.5 5.0m:.5 A5', 'A5 5.0m:.5 5.0m:.5 5.3:.5 5.2:.5 5.0', 'F5:2 G5:2', 'A5:4'], tip: 'En las notas apagadas, apoya apenas el canto de la mano derecha junto al puente.' },
    { id: 'd1', title: 'Una por una', lv: 2, what: 'El acorde Am cuerda por cuerda', bpm: 66, roots: 'A', bars: ['5.0 4.2 3.2 2.1', '1.0 2.1 3.2 4.2', '5.0 4.2 3.2 2.1', '1.0 2.1 3.2 4.2', '5.0 3.2 2.1 1.0', '5.0:4'], tip: 'Forma el Am completo antes de empezar y no lo sueltes.' },
    { id: 'd2', title: 'Am que se vuelve Do', lv: 2, what: 'Arpegio con un cambio', bpm: 70, roots: 'A C A C', bars: ['5.0 4.2 3.2 2.1', '5.3 4.2 3.0 2.1', '5.0:.5 4.2:.5 3.2:.5 2.1:.5 1.0 2.1', '5.3:.5 4.2:.5 3.0:.5 2.1:.5 1.0 2.1', '5.0:4'], tip: 'Cambia de acorde mientras suena la última nota.' },
    { id: 'o5', title: 'Lluvia en teja', lv: 3, what: 'Arpegios que se dejan sonar', bpm: 80, roots: 'A C D E', bars: ['5.0:.5 4.2:.5 3.2:.5 2.1:.5 1.0:.5 2.1:.5 3.2:.5 4.2:.5', '5.3:.5 4.2:.5 3.0:.5 2.1:.5 1.0:.5 2.1:.5 3.0:.5 4.2:.5', '4.0 3.2:.5 2.3:.5 1.1 2.3:.5 3.2:.5', '6.0:.5 5.2:.5 4.2:.5 3.1:.5 2.0:.5 3.1:.5 4.2', '5.0:.5 4.2:.5 3.2:.5 2.1:.5 1.0:2', '5.3:.5 4.2:.5 3.0:.5 2.1:.5 1.0:2', '4.0 3.2 2.3 1.1', '5.0:4'], tip: 'Deja los dedos puestos en el acorde y que las cuerdas sigan sonando juntas.' },
    { id: 'e1', title: 'La caja', lv: 3, what: 'Pentatónica de La, en el traste 5', bpm: 70, roots: 'A A D A', bars: ['6.5 6.8 5.5 5.7', '4.5 4.7 3.5 3.7', '2.5 2.8 1.5 1.8', '1.8 1.5 2.8 2.5', '3.7 3.5 4.7 4.5', '5.7 5.5 6.8 6.5', '6.5:4'], tip: 'El índice vive en el traste 5. Con estas doce notas se hacen la mayoría de los solos de rock y blues.' },
    { id: 'e2', title: 'Sin púa', lv: 3, what: 'Ligados: dos notas, un solo golpe', bpm: 66, roots: 'A A D A', bars: ['3.5 3.7h 3.5 3.7h', '3.7 3.5h 3.7 3.5h', '4.5 4.7h 4.5 4.7h', '2.5 2.8h 2.5 2.8h', '3.5:.5 3.7h:.5 3.5h 4.7:2'], tip: 'Toca la primera con la púa y martilla la segunda con el dedo, sin volver a tocar.' },
    { id: 'e3', title: 'Empuja la nota', lv: 3, what: 'Bends y vibrato', bpm: 60, roots: 'A A D A', bars: ['3.7b1:2 3.5:2', '3.7b1:2 3.5:2', '3.7b2:2 3.5:2', '2.8b2:2 2.5:2', '3.7~:4'], tip: 'Empuja con dos o tres dedos juntos. En «Practicar bends», aquí abajo en la misma unidad, ves si llegaste.' },
    { id: 'o6', title: 'Azul de martes', lv: 3, what: 'Solo de blues con bends, ligados y vibrato', bpm: 70, roots: 'A A D A E D A A', bars: ['3.5 3.7b2:2 3.5', '4.7:.5 3.5h:.5 3.7:1 4.7~:2', '2.8b2:2 2.5 3.7', '3.5:.5 3.7h:.5 3.5h:.5 4.7:.5 4.7~:2', '1.5 2.8 2.5 3.7', '3.7b1:2 3.5 4.7', '4.5:.5 4.7h:.5 3.5 4.7 5.7', '4.7~:4'], tip: 'Aquí juntas todo: caja, ligados, bends y vibrato. Ve por partes.' }
  ];
  // técnica diaria: una secuencia pareja que se puede tocar a 1, 2, 3 o 4 notas por pulso
  const up = [6, 5, 4, 3, 2, 1], dn = [...up].reverse(), box = { 6: [5, 8], 5: [5, 7], 4: [5, 7], 3: [5, 7], 2: [5, 8], 1: [5, 8] };
  const EX = [
    { id: 't1', title: 'Cromático', what: 'Un dedo por traste, ida y vuelta', bpm: 60, roots: 'E', seq: [...up.flatMap(c => [1, 2, 3, 4].map(f => c + '.' + f)), ...dn.flatMap(c => [4, 3, 2, 1].map(f => c + '.' + f))], tip: 'Deja cada dedo puesto hasta que tengas que moverlo. Sin apretar de más.' },
    { id: 't2', title: 'La araña', what: 'Dedos 1 y 3, luego 2 y 4, brincando de cuerda', bpm: 56, roots: 'E', seq: [...[6, 5, 4, 3, 2].flatMap(c => [c + '.1', c + '.3', c - 1 + '.2', c - 1 + '.4']), ...[1, 2, 3, 4, 5].flatMap(c => [c + '.4', c + '.2', c + 1 + '.3', c + 1 + '.1'])], tip: 'Empieza muy lento: el reto es que los dedos no se levanten todos a la vez.' },
    { id: 't3', title: 'Escala de Do', what: 'En los primeros trastes', bpm: 66, roots: 'C G', seq: ['5.3', '4.0', '4.2', '4.3', '3.0', '3.2', '2.0', '2.1', '2.3', '1.0', '1.1', '1.3', '1.1', '1.0', '2.3', '2.1', '2.0', '3.2', '3.0', '4.3', '4.2', '4.0', '5.3'], tip: 'Di las notas en voz alta mientras tocas.' },
    { id: 't4', title: 'Pentatónica completa', what: 'La caja del traste 5, subir y bajar', bpm: 66, roots: 'A', seq: [...up.flatMap(c => box[c].map(f => c + '.' + f)), ...dn.flatMap(c => [...box[c]].reverse().map(f => c + '.' + f))], tip: 'Púa abajo, púa arriba, sin parar, aunque cambies de cuerda.' },
    { id: 't5', title: 'Arpegio de Do', what: 'Cuerda por cuerda, con el acorde puesto', bpm: 66, roots: 'C', seq: Array(3).fill(['5.3', '4.2', '3.0', '2.1', '1.0', '2.1', '3.0', '4.2']).flat().concat('5.3'), tip: 'Forma el acorde antes de empezar y no lo sueltes.' }
  ];
  function split(seq, div) { const out = []; for (let i = 0; i < seq.length; i += div * 4) { const c = seq.slice(i, i + div * 4), left = 4 - (c.length - 1) / div; out.push(c.map((n, k) => n + ':' + (k === c.length - 1 ? left : 1 / div)).join(' ')); } return out; }
  // púa: abajo en el pulso, arriba en medio
  function strokes(ev, bars) { ev.forEach((e, k) => { if (e.n.length === 1 && (e.n[0].hp || e.n[0].sl)) return void (e.st = ''); const b = bars[e.bar], end = bars[e.bar + 1]?.t ?? b.t + 60 / b.bpm * b.n * 4 / b.d, q = (end - b.t) / b.n, x = (e.t - b.t) / q, gap = Math.min(ev[k + 1] ? ev[k + 1].t - e.t : 9, k ? e.t - ev[k - 1].t : 9) / q, g = gap < 0.3 ? 4 : gap < 0.4 ? 3 : 2, i = Math.round(x * g); e.st = i % 2 ? '↑' : '↓'; }); }
  const PATH = [['Primeras notas', ['j1', 'a1', 'o1', 'a2', 'a3', 'o2']], ['Acordes abiertos', ['b1', 'b2', 'b3', 'b4', 'o3']], ['Ritmo y acordes de poder', ['c1', 'c2', 'j2', 'o4']], ['Arpegios', ['d1', 'd2', 'o5']], ['Tu primer solo', ['e1', 'e2', 'e3', 'o6']]];
  const SH = { E: [0, 2, 2, 1, 0, 0], A: [-1, 0, 2, 2, 2, 0], C: [-1, 3, 2, 0, 1, 0], E5: [0, 2, 2, -1, -1, -1], Em: [0, 2, 2, 0, 0, 0], G: [3, 2, 0, 0, 0, 3], D: [-1, -1, 0, 2, 3, 2], Am: [-1, 0, 2, 2, 1, 0], A5: [-1, 0, 2, 2, -1, -1], F5: [1, 3, 3, -1, -1, -1], G5: [3, 5, 5, -1, -1, -1], C5: [-1, 3, 5, 5, -1, -1] };
  // forma de un acorde: abierta si existe; si no, cejilla en la posición más baja
  const OPENCH = { C: [-1, 3, 2, 0, 1, 0], D: [-1, -1, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3], A: [-1, 0, 2, 2, 2, 0], Dm: [-1, -1, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0], Am: [-1, 0, 2, 2, 1, 0] }, NT = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function voicing(nm) { if (OPENCH[nm]) return OPENCH[nm]; const m = nm.endsWith('m'), r = NT.indexOf(m ? nm.slice(0, -1) : nm), e = (r - 4 + 12) % 12, a = (r - 9 + 12) % 12; return a && a < e || !e ? (m ? [-1, a, a + 2, a + 2, a + 1, a] : [-1, a, a + 2, a + 2, a + 2, a]) : (m ? [e, e + 2, e + 2, e, e, e] : [e, e + 2, e + 2, e + 1, e, e]); }
  // arreglo de la banda, compás por compás: i entrada, a y b estrofa, c coro, z final
  const TRI = { Em: [52, 55, 59], G: [50, 55, 59], C: [52, 55, 60], A: [52, 57, 61] }, PW = { Em: [40, 47, 52], G: [43, 50, 55], C: [48, 55, 60], A: [45, 52, 57] }, ROOT = { Em: 28, G: 31, C: 36, A: 33 };
  const HOOK = { Em: [[0, 1.5, 76], [1.5, 0.5, 74], [2, 2, 71]], G: [[0, 1.5, 74], [1.5, 0.5, 71], [2, 2, 67]], C: [[0, 1.5, 72], [1.5, 0.5, 71], [2, 2, 67]], A: [[0, 1, 69], [1, 1, 71], [2, 2, 73]] };
  function band(o, t0, q) {
    const T = { bass: [], pad: [], rit: [], lead: [], dr: [] }, ch = o.chords.split(' '), P = o.parts; let k0 = 0;
    [...P].forEach((p, k) => { const t = t0[k], c = ch[(p === 'i' ? k : (k - 2)) % 4], add = (w, b, d, m, v = 1) => T[w].push({ t: t + b * q, d: d * q, m, v }), last = P[k + 1] !== p, hits = (m, L, v) => L.forEach(b => add('dr', b, 0.1, m, v));
      if (p === 'z') { hits(36, [0], 1); hits(49, [0], 0.9); add('bass', 0, 4, ROOT.Em); TRI.Em.forEach(m => add('pad', 0, 4, m)); T.rit.push({ t, d: 4 * q, m: 40, ms: PW.Em, v: 1 }); add('lead', 0, 4, 76, 0.8); return; }
      TRI[c].forEach(m => add('pad', 0, 4, m, p === 'c' ? 0.8 : 1));
      if (p === 'i') { hits(42, [0, 1, 2, 3], 0.7); hits(36, k ? [0, 2] : [0], 0.8); if (last) { hits(38, [2, 2.5, 3], 0.7); hits(45, [3.5], 0.8); } add('bass', 0, 4, ROOT[c], 0.8); return; }
      const r = ROOT[c];
      if (p === 'a') { hits(36, [0, 2], 1); hits(38, [1, 3], 0.85); hits(42, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], 0.55); [0, 1.5, 2, 3.5].forEach((b, i) => add('bass', b, [1.4, 0.4, 1.4, 0.4][i], r)); }
      if (p === 'b') { hits(36, [0, 1.5, 2], 1); hits(38, [1, 3], 0.95); hits(42, [0, 0.5, 1, 1.5, 2, 2.5, 3], 0.65); hits(46, [3.5], 0.6); for (let b = 0; b < 4; b += 0.5) add('bass', b, 0.45, r); if (o.jam < 2) T.rit.push({ t, d: 3.9 * q, m: PW[c][0], ms: PW[c], v: 0.7 }); }
      if (p === 'c') { if (!(k % 4 - P.indexOf('c') % 4)) hits(49, [0], 0.85); hits(36, [0, 1.5, 2, 2.5], 1); hits(38, [1, 3], 1); hits(46, [0, 1, 2, 3], 0.5); hits(42, [0.5, 1.5, 2.5, 3.5], 0.5); for (let b = 0; b < 4; b += 0.5) add('bass', b, 0.45, r + (b === 3.5 ? 12 : 0)); if (o.jam < 2) [[0, 1.95], [2, 1.95]].forEach(([b, d]) => T.rit.push({ t: t + b * q, d: d * q, m: PW[c][0], ms: PW[c], v: 1 })); HOOK[c].forEach(([b, d, m]) => add('lead', b, d, m)); }
      if (last && p !== 'i') { T.dr = T.dr.filter(n => n.t < t + 2.9 * q || n.m === 36); [[3, 50], [3.25, 47], [3.5, 45], [3.75, 41]].forEach(([b, m]) => hits(m, [b], 0.9)); }
    });
    const tr = (name, snd, notes, vol, pan = 0) => ({ name, snd, program: 0, tuning: STD, fing: false, notes, vol, pan });
    return [tr('Bajo', 'bass', T.bass, 0.52), tr('Teclado', 'pad', T.pad, 0.5), ...(T.rit.length > 1 && o.jam < 2 ? [tr('Guitarra izquierda', 'rit', T.rit, 0.5, -0.75), tr('Guitarra derecha', 'rit', T.rit.map(n => ({ ...n, alt: 1 })), 0.5, 0.75)] : []), tr('Melodía', 'lead', T.lead, 0.62, 0.15), { ...tr('Batería', 'dr', T.dr, 0.62), drum: true }];
  }
  function own(o, div = 2) {
    if (o.seq) o = { ...o, lv: 2, div, bars: split(o.seq, div) };
    const q = 60 / o.bpm, notes = [], bass = [], dr = [], roots = (o.roots || 'E').split(' '), LOW = { E: 28, F: 29, G: 31, A: 33, C: 36, D: 38 }, bars = []; let t = 0;
    o.bars.forEach((b, k) => { bars.push({ t, n: 4, d: 4, bpm: o.bpm, sec: '' }); let u = t; for (const w of b.split(' ')) { const [h, du = '1'] = w.split(':'), d = +du * q; if (h === 'r') { u += d; continue; } if (SH[h]) SH[h].forEach((f, i) => { if (f >= 0) notes.push({ t: u, d: d * 0.95, s: 6 - i, f, m: STD[5 - i] + f }); }); else { const [, s, f, x] = /^(\d)\.(\d+)(.*)$/.exec(h), n = { t: u, d: d * 0.95, s: +s, f: +f, m: STD[s - 1] + +f }; if (x.includes('b')) n.b = +x[x.indexOf('b') + 1] * 100; if (x.includes('~')) n.vib = 1; if (x.includes('h')) n.hp = 1; if (x.includes('m')) n.pm = 1; notes.push(n); } u += d; }
      if (o.jam) { t += 4 * q; return; } const r = LOW[roots[k % roots.length]]; for (let j = 0; j < 4; j++) { if (o.lv > 1 || j % 2 === 0) bass.push({ t: t + j * q, d: q * 0.8, m: r, v: 0.6 }); dr.push({ t: t + j * q, d: 0.1, m: j % 2 ? 38 : 36, v: 0.6 }); for (const e of [0, 0.5]) dr.push({ t: t + (j + e) * q, d: 0.1, m: 42, v: e ? 0.25 : 0.4 }); } t += 4 * q; });
    if (o.jam) return done({ id: o.id, title: o.title, artist: '', own: o, bars, len: t, tracks: [{ name: 'Guitarra', program: 27, tuning: STD, fing: true, notes }, ...band(o, bars.map(b => b.t), q)] });
    return done({ id: o.id, title: o.title, artist: '', own: o, bars, len: t, tracks: [{ name: 'Guitarra', program: 27, tuning: STD, fing: true, notes }, { name: 'Bajo', program: 33, tuning: STD, fing: false, notes: bass }, { name: 'Batería', program: 0, drum: true, tuning: STD, fing: true, notes: dr }] });
  }
  root.PuaSongs = { STD, voicing, finger, readMidi, readScore, prepare, own, OWN, EX, PATH, LV, grades, parts, fingers, intoRange };
})(typeof globalThis !== 'undefined' ? globalThis : this);
