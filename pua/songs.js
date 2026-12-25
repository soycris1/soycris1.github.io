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
  // deja una pista lista para tocar: digitación, octava y grupos
  function prepare(song, i, easy) {
    const tr = song.tracks[i]; let notes = tr.notes.map(n => ({ ...n })), moved = 0, guessed = false; if (!tr.fing) { moved = intoRange(notes); notes = finger(notes, STD); guessed = true; }
    const ev = []; for (const n of notes) { const e = ev[ev.length - 1]; if (e && n.t - e.t < 0.025) { if (!e.n.some(x => x.s === n.s)) e.n.push(n); } else ev.push({ t: n.t, n: [n] }); }
    if (easy) ev.forEach(e => { if (e.n.length > 1) e.n = [e.n.reduce((a, b) => a.m < b.m ? a : b)]; });
    let bi = 0, last = 1; ev.forEach((e, k) => { while (bi + 1 < song.bars.length && song.bars[bi + 1].t <= e.t + 0.01) bi++; e.bar = bi; e.i = k; e.d = Math.max(...e.n.map(n => n.d)); const f = e.n.filter(n => n.f).map(n => n.f); e.lo = f.length ? Math.min(...f) : 0; });
    ev.forEach((e, k) => { if (e.lo) { if (e.lo < last || Math.max(...e.n.map(n => n.f)) > last + 3) last = e.lo < last ? e.lo : Math.max(1, Math.max(...e.n.map(n => n.f)) - 3); } else { const q = ev.slice(k, k + 6).find(x => x.lo); if (q && !ev.slice(Math.max(0, k - 3), k).some(x => x.lo)) last = q.lo; } e.hand = last; });
    return { ev, moved, guessed, tuning: guessed ? STD : tr.tuning, maxFret: Math.max(0, ...notes.map(n => n.f)) };
  }

  /* ---------- Riffs propios ---------- */
  // "cuerda.traste" + técnicas (b2 bend de un tono, b1 medio, ~ vibrato, h ligado, m apagado) : pulsos
  const OWN = [
    { id: 'o1', title: 'Seis ventanas', lv: 1, what: 'Cuerdas al aire, una por una', bpm: 76, roots: 'E A D G E A G E', bars: ['6.0 6.0 5.0 5.0', '5.0 5.0 4.0 4.0', '4.0 4.0 3.0 3.0', '3.0 2.0 1.0:2', '6.0 5.0 6.0 5.0', '5.0 4.0 3.0 4.0', '3.0 2.0 3.0 2.0', '1.0 3.0 6.0:2'] },
    { id: 'o2', title: 'Paso de gato', lv: 1, what: 'Tu primer riff, en las cuerdas gruesas', bpm: 84, roots: 'E E A E', bars: ['6.0 6.0:.5 6.3:.5 5.2 5.0', '6.0 6.0:.5 6.3:.5 6.2 6.0', '5.0 5.0:.5 5.3:.5 4.2 4.0', '6.3 6.2 6.0:2', '6.0 6.0:.5 6.3:.5 5.2 5.0', '6.0 6.0:.5 6.3:.5 6.2 6.0', '5.3 5.2 5.0 6.3', '6.0:4'], loop: 1 },
    { id: 'o3', title: 'Cuatro puertas', lv: 2, what: 'Cambios de acorde sin prisa: Em, G, D y Am', bpm: 72, roots: 'E G D A', bars: ['Em:2 Em:2', 'G:2 G:2', 'D:2 D:2', 'Am:2 Am:2', 'Em:2 Em Em', 'G:2 G G', 'D:2 D D', 'Am:2 Am:2', 'Em:4'] },
    { id: 'o4', title: 'Motor frío', lv: 2, what: 'Acordes de poder y notas apagadas', bpm: 100, roots: 'A A F G', bars: ['A5 5.0m:.5 5.0m:.5 5.0m:.5 5.0m:.5 A5', 'A5 5.0m:.5 5.0m:.5 5.3:.5 5.2:.5 5.0', 'F5 6.1m:.5 6.1m:.5 6.1m:.5 6.1m:.5 F5', 'G5 6.3m:.5 6.3m:.5 G5:2', 'A5 5.0m:.5 5.0m:.5 5.0m:.5 5.0m:.5 A5', 'A5 5.0m:.5 5.0m:.5 5.3:.5 5.2:.5 5.0', 'F5:2 G5:2', 'A5:4'] },
    { id: 'o5', title: 'Lluvia en teja', lv: 3, what: 'Arpegios que se dejan sonar', bpm: 80, roots: 'A C D E', bars: ['5.0:.5 4.2:.5 3.2:.5 2.1:.5 1.0:.5 2.1:.5 3.2:.5 4.2:.5', '5.3:.5 4.2:.5 3.0:.5 2.1:.5 1.0:.5 2.1:.5 3.0:.5 4.2:.5', '4.0 3.2:.5 2.3:.5 1.1 2.3:.5 3.2:.5', '6.0:.5 5.2:.5 4.2:.5 3.1:.5 2.0:.5 3.1:.5 4.2', '5.0:.5 4.2:.5 3.2:.5 2.1:.5 1.0:2', '5.3:.5 4.2:.5 3.0:.5 2.1:.5 1.0:2', '4.0 3.2 2.3 1.1', '5.0:4'] },
    { id: 'o6', title: 'Azul de martes', lv: 3, what: 'Solo de blues con bends, ligados y vibrato', bpm: 70, roots: 'A A D A E D A A', bars: ['3.5 3.7b2:2 3.5', '4.7:.5 3.5h:.5 3.7:1 4.7~:2', '2.8b2:2 2.5 3.7', '3.5:.5 3.7h:.5 3.5h:.5 4.7:.5 4.7~:2', '1.5 2.8 2.5 3.7', '3.7b1:2 3.5 4.7', '4.5:.5 4.7h:.5 3.5 4.7 5.7', '4.7~:4'] }
  ];
  const SH = { Em: [0, 2, 2, 0, 0, 0], G: [3, 2, 0, 0, 0, 3], D: [-1, -1, 0, 2, 3, 2], Am: [-1, 0, 2, 2, 1, 0], A5: [-1, 0, 2, 2, -1, -1], F5: [1, 3, 3, -1, -1, -1], G5: [3, 5, 5, -1, -1, -1] };
  // forma de un acorde: abierta si existe; si no, cejilla en la posición más baja
  const OPENCH = { C: [-1, 3, 2, 0, 1, 0], D: [-1, -1, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3], A: [-1, 0, 2, 2, 2, 0], Dm: [-1, -1, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0], Am: [-1, 0, 2, 2, 1, 0] }, NT = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function voicing(nm) { if (OPENCH[nm]) return OPENCH[nm]; const m = nm.endsWith('m'), r = NT.indexOf(m ? nm.slice(0, -1) : nm), e = (r - 4 + 12) % 12, a = (r - 9 + 12) % 12; return a && a < e || !e ? (m ? [-1, a, a + 2, a + 2, a + 1, a] : [-1, a, a + 2, a + 2, a + 2, a]) : (m ? [e, e + 2, e + 2, e, e, e] : [e, e + 2, e + 2, e + 1, e, e]); }
  function own(o) {
    const q = 60 / o.bpm, notes = [], bass = [], dr = [], roots = o.roots.split(' '), LOW = { E: 28, F: 29, G: 31, A: 33, C: 36, D: 38 }, bars = []; let t = 0;
    o.bars.forEach((b, k) => { bars.push({ t, n: 4, d: 4, bpm: o.bpm, sec: '' }); let u = t; for (const w of b.split(' ')) { const [h, du = '1'] = w.split(':'), d = +du * q; if (SH[h]) SH[h].forEach((f, i) => { if (f >= 0) notes.push({ t: u, d: d * 0.95, s: 6 - i, f, m: STD[5 - i] + f }); }); else { const [, s, f, x] = /^(\d)\.(\d+)(.*)$/.exec(h), n = { t: u, d: d * 0.95, s: +s, f: +f, m: STD[s - 1] + +f }; if (x.includes('b')) n.b = +x[x.indexOf('b') + 1] * 100; if (x.includes('~')) n.vib = 1; if (x.includes('h')) n.hp = 1; if (x.includes('m')) n.pm = 1; notes.push(n); } u += d; }
      const r = LOW[roots[k % roots.length]]; for (let j = 0; j < 4; j++) { if (o.lv > 1 || j % 2 === 0) bass.push({ t: t + j * q, d: q * 0.8, m: r, v: 0.6 }); dr.push({ t: t + j * q, d: 0.1, m: j % 2 ? 38 : 36, v: 0.6 }); for (const e of [0, 0.5]) dr.push({ t: t + (j + e) * q, d: 0.1, m: 42, v: e ? 0.25 : 0.4 }); } t += 4 * q; });
    return done({ id: o.id, title: o.title, artist: '', own: o, bars, len: t, tracks: [{ name: 'Guitarra', program: 27, tuning: STD, fing: true, notes }, { name: 'Bajo', program: 33, tuning: STD, fing: false, notes: bass }, { name: 'Batería', program: 0, drum: true, tuning: STD, fing: true, notes: dr }] });
  }
  root.PuaSongs = { STD, voicing, finger, readMidi, readScore, prepare, own, OWN, intoRange };
})(typeof globalThis !== 'undefined' ? globalThis : this);
