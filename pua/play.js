/* Púa: autopista. Reproduce una canción, espera o avanza, compara con lo que se oye y califica.
   app = puente con la página: audio, mástil y guitarra simulada. */
window.PuaPlay = function (app) {
  'use strict';
  const S = window.PuaSongs, P = window.Pua, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], { COL, nm, store } = app, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const ALL = [...S.OWN, ...S.EX], opt = Object.assign({ hand: true, ramp: true, wait: true, speed: 0.7, view: 'road', back: 0.5, guide: false, metro: false, easy: false, unsure: false }, store.get('play', {})), lat = () => store.get('lat', 0.02);
  let song = null, part = null, ti = 0, ev = [], on = false, anchorC = 0, anchorS = 0, froze = false, loop = null, cur = 0, sched = {}, robot = false, timer = 0, flash = null, sel = null, wrongs = 0, C = null, lvl = 4, mine = false, prep = true, askR = null, leaving = false, G4 = null, PT = null, only = null, frozeAt = 0, startS = 0, base = 0, vis = null, hold = false, bendWait = null, W = 0, H = 0;
  const ctx = () => app.ctx(), pos = (c = ctx().currentTime) => froze ? anchorS : anchorS + (c - anchorC) * opt.speed, beat = i => { const b = song.bars[Math.max(0, i)]; return song.rec ? (barEnd(Math.max(0, i)) - b.t) / b.n : 60 / b.bpm * 4 / b.d; }, barEnd = i => song.bars[i + 1]?.t ?? song.len;

  /* ---------- Biblioteca ---------- */
  const mem = new Map(); let dbp; const db = () => dbp ||= new Promise((r, x) => { const q = indexedDB.open('pua', 2); q.onupgradeneeded = () => { for (const k of ['songs', 'audio']) if (!q.result.objectStoreNames.contains(k)) q.result.createObjectStore(k, { keyPath: 'id' }); }; q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); });
  const tx = async (m, f, st = 'songs') => { const d = await db(); return new Promise((r, x) => { const q = f(d.transaction(st, m).objectStore(st)); q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); }); };
  const all = async () => { try { return await tx('readonly', s => s.getAll()); } catch { return [...mem.values()]; } }, save = async s => { try { const { aud, ...o2 } = s; await tx('readwrite', o => o.put(o2)); return true; } catch { mem.set(s.id, s); return false; } }, del = async id => { mem.delete(id); try { await tx('readwrite', o => o.delete(id)); await tx('readwrite', o => o.delete(id), 'audio'); } catch {} };
  const rec = window.PuaRec({}); let mixd = null, au = null, mixT = 0;
  const stars = n => `<span class="stars" aria-label="${n} de 3 estrellas">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`, best = () => store.get('best', {});
  async function library() {
    const cs = store.get('course', {}), prog = id => { const c = Object.entries(cs).filter(([k]) => k.startsWith(id + ':')).map(x => x[1]).pop(); return c && c.pc > 0 && c.pc < 100 ? `<span class="soft">Vas al ${c.pc}%</span>` : ''; };
    const b = best(), row = (id, t, sub, mine, now) => `<li${now ? ' class="now"' : ''}><button class="song" data-id="${esc(id)}"><b>${esc(t)}</b><span class="soft">${esc(sub)}</span></button>${prog(id)}${b[id]?.lv ? `<span class="soft">${Object.entries(b[id].lv).map(([l, v]) => `${S.LV[l]} ${v}%`).join(', ')}</span>` : b[id]?.st !== undefined ? `<span class="soft">${b[id].pc}%</span>${stars(b[id].st)}` : ''}${mine ? `<button class="del" data-del="${esc(id)}" aria-label="Borrar ${esc(t)}">Borrar</button>` : ''}</li>`;
const nextId = S.PATH.flatMap(u => u[1]).find(id => !(b[id]?.pc >= 80)), O = Object.fromEntries(S.OWN.map(o => [o.id, o]));
    $('#own').innerHTML = S.PATH.map(([t, ids], k) => { const done = ids.filter(id => b[id]?.pc >= 80).length; return `<details class="unit" ${ids.includes(nextId) || !nextId && !k ? 'open' : ''}><summary><b>${k + 1}. ${esc(t)}</b><span class="soft">${done === ids.length ? 'Completa' : `${done} de ${ids.length}`}</span></summary><ul>${ids.map(id => row(id, O[id].title, O[id].what, 0, id === nextId)).join('')}</ul></details>`; }).join('');
    $('#own').innerHTML += `<details class="unit"><summary><b>Técnica diaria</b><span class="soft">5 minutos antes de tocar</span></summary><ul>${S.EX.map(o => row(o.id, o.title, o.what)).join('')}</ul></details>`;
    $('#go-next').hidden = !nextId; if (nextId) { $('#go-next').dataset.id = nextId; $('#go-next').textContent = `${Object.keys(b).some(k => O[k]) ? 'Seguir' : 'Empezar'}: ${O[nextId].title}`; }
    const m = (await all()).sort((a, b) => b.added - a.added); $('#empty').hidden = !!m.length; $('#mine').innerHTML = m.map(s => row(s.id, s.title, [s.rec ? 'Grabación' : '', s.artist, `${Math.floor(s.len / 60)}:${String(Math.round(s.len % 60)).padStart(2, '0')}`].filter(Boolean).join(', '), 1)).join('');
    const lid = store.get('lastSong', ''), l = m.find(s => s.id === lid) || O[lid], g1 = $('#go-last'); g1.hidden = !l; if (l) { g1.dataset.id = lid; g1.textContent = `Seguir con ${l.title}`; } $('#addl').className = 'file ' + (m.length ? 'line' : 'main'); g1.className = m.length ? 'main' : '';
  }
  let atp; const alpha = () => atp ||= new Promise((r, x) => { const s = document.createElement('script'); s.src = 'alphaTab.min.js'; s.onload = () => r(window.alphaTab); s.onerror = () => { atp = null; x(new Error('No cargó el lector de Guitar Pro. Revisa tu conexión')); }; document.head.append(s); });
  async function parse(f) { const b = new Uint8Array(await f.arrayBuffer()), name = f.name.replace(/\.[^.]+$/, ''), h = String.fromCharCode(...b.slice(0, 4)); return h === 'MThd' || h === 'RIFF' ? S.readMidi(b, name) : S.readScore(await alpha(), b, name); }
  /* ---------- Grabaciones ---------- */
  const STEP = [['dec', 'Leyendo la canción'], ['dl', 'Descargando el separador', 1], ['init', 'Preparando el separador', 1], ['sep', 'Separando guitarra, voz, bajo y batería', 1], ['beat', 'Buscando el pulso'], ['notes', 'Reconociendo notas'], ['chords', 'Sacando los acordes'], ['save', 'Guardando']]; let busy = false;
  const clock = s => s > 90 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`;
  function steps(L) { $('#steps').innerHTML = L.map(([k, t]) => `<li data-k="${k}"><span>${t}</span><b></b><i></i></li>`).join(''); let cur = '', t0 = 0; return (k, d = {}) => { const i = L.findIndex(x => x[0] === k); if (i < 0) return; if (k !== cur) { cur = k; t0 = performance.now(); L.forEach((x, j) => { const li = $(`#steps [data-k="${x[0]}"]`); li.className = j < i ? 'ok' : j === i ? 'now' : ''; if (j < i) li.querySelector('b').textContent = 'Listo'; }); } const li = $(`#steps [data-k="${k}"]`), b = li.querySelector('b'), el = (performance.now() - t0) / 1000; if (d.p !== undefined) { li.querySelector('i').style.width = d.p * 100 + '%'; b.textContent = d.cached ? 'Ya lo tenías' : d.mb ? `${d.mb} de ${d.of} MB` : d.p > 0.02 && d.p < 1 && el > 2 ? `Faltan ${clock(el / d.p - el)}` : ''; } if (d.ep === 'wasm') b.textContent = 'Sin tarjeta gráfica: puede tardar bastante'; }; }
  async function record(f) {
    if (busy) return; const m = $('#addmsg'); if (!await rec.able()) { m.innerHTML = `Esta versión no puede trabajar grabaciones. Súbela en tu página: <a href="${rec.HOME}" target="_blank" rel="noopener">${rec.HOME.replace('https://', '').replace(/\/$/, '')}</a>`; return; }
    m.textContent = ''; const sep = await choose(f); if (sep === null) { $('#lib').hidden = false; return; } busy = true; $('#lib').hidden = true; $('#work').hidden = false; $('#wtitle').textContent = f.name.replace(/\.[^.]+$/, ''); $('#wmsg').textContent = 'Deja esta pestaña abierta y a la vista. Tu canción no sale de esta computadora.'; const ui = steps(STEP.filter(x => sep || !x[2])); let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    try { const s = await rec.analyse(f, sep, ui); if (!busy) return; ui('save'); s.id = 'g' + Date.now(); s.added = Date.now(); let kept = await save(s); try { await tx('readwrite', o => o.put({ id: s.id, ...s.aud }), 'audio'); } catch { kept = false; } $('#work').hidden = true; m.textContent = kept ? '' : 'No hubo espacio para guardarla: estará solo hasta que cierres la página.'; if (!kept) mem.set(s.id, s); await open(s); }
    catch (e) { if (busy) { $('#wmsg').textContent = (e.message || 'Algo falló') + '.'; $('#wstop').textContent = 'Volver'; } } finally { busy = false; lock?.release?.().catch(() => {}); }
  }
  // una grabación se puede separar o dejar completa: se pregunta en el momento, con lo que implica cada una
  const choose = f => new Promise(r => { askR = r; $('#askt').textContent = f.name.replace(/\.[^.]+$/, ''); $('#lib').hidden = true; $('#ask').hidden = false; }).finally(() => { askR = null; $('#ask').hidden = true; });
  $('#askb').onclick = e => { const b = e.target.closest('button'); if (b) askR?.(b.dataset.v === '1'); }; $('#askno').onclick = () => askR?.(null);
  $('#wstop').onclick = () => { busy = false; rec.kill(); $('#wstop').textContent = 'Cancelar'; $('#work').hidden = true; $('#lib').hidden = false; library(); };
  rec.able().then(async a => { if (a && !await rec.gpu()) $('#sephint').textContent = 'Este navegador no usa la tarjeta gráfica y tardaría mucho. Mejor en Chrome, en tu Mac.'; });
  async function remix() { const s = song; $('#mixst').textContent = 'Mezclando…'; try { const d = await rec.mix(s); if (song !== s) return; mixd = d; au = null; if (on) app.hush(); $('#mixst').textContent = ''; ui(); } catch (e) { $('#mixst').textContent = e.message + '.'; } }
  function feed(c, lim) {
    if (!mixd) return; const sr = ctx().sampleRate, A = t => anchorC + (t - anchorS) / opt.speed; if (!au) { const c0 = Math.max(c + 0.03, A(Math.max(0, loop ? loop.a : startS))), s0 = pos(c0); if (s0 >= lim - 0.01 || c0 > c + 0.4) return; au = { st: new window.PuaStretch(mixd, 44100, sr, s0, opt.speed), c: Math.ceil(c0 * sr) / sr, s: s0, up: true }; }
    while (au.c < c + 0.35 && au.s < Math.min(lim, song.len) - 0.002) { const n = Math.round(Math.min(0.12, (Math.min(lim, song.len) - au.s) / opt.speed) * sr); if (n < 32) break; const y = au.st.pull(n), F = Math.min(n, Math.round(sr * 0.006)); if (au.up) for (const x of y) for (let i = 0; i < F; i++) x[i] *= i / F; au.up = false; au.s += n / sr * opt.speed; if (au.s >= lim - 0.003) { for (const x of y) for (let i = 0; i < F; i++) x[n - 1 - i] *= i / F; au.up = true; } app.chunk(y, au.c, 0.85); au.c += n / sr; }
  }
  // panel de la grabación: mezcla, partituras y sincronía
  function panel() {
    const R = song.rec; $('#bmix').hidden = !R; $('#recbox').hidden = true; if (!R) return; $('#mixer').innerHTML = R.sep ? [['guitar', 'Guitarra original'], ['vocals', 'Voz'], ['drums', 'Batería'], ['bass', 'Bajo'], ['rest', 'Lo demás']].map(([k, t]) => `<label>${t}<input type="range" id="g-${k}" min="0" max="100" step="5" value="${Math.round((R.g[k] ?? 1) * 100)}"></label>`).join('') : '<p class="soft">Sin instrumentos separados no se puede bajar la guitarra original.</p>';
    $('#scores').innerHTML = R.scores.map(x => `<li><div><b>${esc(x.name)}</b><span class="soft">${x.how === 'beat' ? 'Cuadrada pulso a pulso' : 'Cuadre aproximado'}${x.fit === null ? '' : `. Coincide ${x.fit}% con lo que oí`}${x.shift ? `. Estaba ${Math.abs(x.shift)} ${Math.abs(x.shift) === 1 ? 'semitono' : 'semitonos'} más ${x.shift > 0 ? 'abajo' : 'arriba'}` : ''}.${x.off?.length ? ` No coincide en ${x.off.map(([a, b]) => a === b ? `el compás ${a}` : `los compases ${a} a ${b}`).join(', ')}.` : ''}</span></div><button data-x="${x.id}">Quitar</button></li>`).join(''); $('#nudget').textContent = R.nudge ? `${R.nudge > 0 ? '+' : ''}${Math.round(R.nudge * 1000)} ms` : 'Sin ajuste';
  }
  $('#mixer').oninput = e => { song.rec.g[e.target.id.slice(2)] = e.target.value / 100; clearTimeout(mixT); mixT = setTimeout(() => { remix(); save(song); }, 350); };
  $('#scores').onclick = e => { const b = e.target.closest('[data-x]'); if (!b) return; stop(); rec.drop(song, +b.dataset.x); save(song); tracks(); load(); panel(); };
  $('#sfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; stop(); const m = $('#scmsg'), s = song; m.textContent = 'Leyendo la partitura…'; try { const sc = await parse(f), x = await rec.score(s, sc, f.name.replace(/\.[^.]+$/, ''), k => m.textContent = { 'al-key': 'Buscando el tono…', 'al-align': 'Cuadrándola con la grabación…', 'al-cmp': 'Comparando…' }[k] || m.textContent); await save(s); if (song !== s) return; m.textContent = x.fit !== null && x.fit < 45 ? 'La cuadré, pero coincide poco: puede ser de otra versión de la canción.' : 'Lista: ya puedes tocarla encima de la grabación.'; ti = s.track; loop = null; tracks(); load(); panel(); } catch (x) { m.textContent = (x.message || 'No pude cuadrarla') + '.'; } };
  const nudge = d => { stop(); song.rec.nudge = Math.max(-0.5, Math.min(0.5, Math.round((song.rec.nudge + d) * 1000) / 1000)); save(song); load(); panel(); }; $('#nminus').onclick = () => nudge(-0.02); $('#nplus').onclick = () => nudge(0.02);

  async function add(f) {
    if (/\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(f.name) || /^audio\//.test(f.type) && !/midi?$/i.test(f.type)) return record(f);
    const m = $('#addmsg'); m.textContent = `Leyendo ${f.name}…`; await new Promise(r => setTimeout(r, 30));
    try {
      if (f.size > 12e6) throw new Error('Ese archivo es demasiado grande para ser una partitura');
      const s = await parse(f);
      s.id = 'm' + Date.now(); s.added = Date.now(); const kept = await save(s); m.textContent = kept ? '' : 'Tu navegador no me dejó guardarla: estará solo hasta que cierres la página.'; open(s);
    } catch (e) { m.textContent = (e.message || 'No pude leer ese archivo') + '.'; }
  }
  $('#file').onchange = e => { const f = e.target.files[0]; if (f) add(f); e.target.value = ''; };
  const drop = $('#t-canciones'); drop.ondragover = e => e.preventDefault(); drop.ondrop = e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) add(f); };
    $('#lib').onclick = async e => {
    const d = e.target.closest('[data-del]'), b = e.target.closest('[data-id]');
    if (d) { if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = '¿Seguro?'; setTimeout(() => { delete d.dataset.sure; d.textContent = 'Borrar'; }, 3000); return; } await del(d.dataset.del); return library(); }
    if (b) { const id = b.dataset.id, o = ALL.find(x => x.id === id); open(o ? S.own(o) : (await all()).find(x => x.id === id)); }
  };

  /* ---------- Abrir ---------- */
  async function open(s) {
    song = s; prep = true; store.set('lastSong', s.id); try { if (!history.state?.s) history.pushState({ s: 1 }, ''); } catch {} mixd = null; au = null; ti = s.track ?? s.best; loop = null; $('#lib').hidden = true; $('#stage').hidden = false; $('#report').hidden = true; $('#stitle').textContent = s.title;
    tracks(); panel(); load(); layout(); if (s.rec) { if (!s.aud) try { s.aud = await tx('readonly', o => o.get(s.id), 'audio'); } catch {} await remix(); }
  }
  function tracks() { const T = $('#strack'), s = song; T.replaceChildren(...s.tracks.map((t, i) => t.drum ? null : new Option(t.auto === 'ch' ? 'Acordes' : `${t.name} (${t.count} notas)`, i)).filter(Boolean)); T.value = ti = Math.min(ti, s.tracks.length - 1); T.hidden = T.options.length < 2 || !!s.own; }
  function load() {
    const tk = song.tracks[ti], view = tk.auto === 'gt' && !opt.unsure ? { ...song, tracks: song.tracks.map((t, i) => i === ti ? { ...t, notes: t.notes.filter(n => n.c >= 68) } : t) } : song; $('#unsure').hidden = tk.auto !== 'gt'; part = S.prepare(view, ti); C = null; ev = part.ev; if (song.rec?.nudge) for (const e of ev) { e.t += song.rec.nudge; for (const n of e.n) n.t += song.rec.nudge; } G4 = S.grades(part.ev, song.bars); PT = S.parts(part.ev, song.bars, song.len); lvl = song.own ? 4 : song.lv ?? G4.have[0]; if (lvl && !G4.have.includes(lvl)) lvl = G4.have.find(l => l > lvl) || 4; ev = evAt(lvl); app.neckTo(Math.max(12, part.maxFret + 1)); const w = [];
    if (part.moved) w.push(`Subí o bajé esta pista ${Math.abs(part.moved / 12)} ${Math.abs(part.moved) === 12 ? 'octava' : 'octavas'} para que quepa en la guitarra.`); if (part.guessed) w.push(tk.auto ? 'Notas detectadas de oído: puede haber errores. Con una partitura quedan exactas.' : 'El archivo no dice en qué cuerda va cada nota: elegí la posición más cómoda.');
    if (song.own?.tip) w.push(song.own.tip); const tn = part.tuning, off = tn.map((m, i) => m - S.STD[i]); if (off.some(Boolean)) w.push(off.every(x => x === off[0]) ? `Va ${Math.abs(off[0])} ${Math.abs(off[0]) === 1 ? 'semitono' : 'semitonos'} ${off[0] < 0 ? 'abajo' : 'arriba'}: ${off[0] > 0 ? 'usa capo en el traste ' + off[0] : 'baja todas las cuerdas'}.` : 'Usa otra afinación: ' + tn.map((m, i) => off[i] ? `cuerda ${i + 1} a ${nm(m)}` : '').filter(Boolean).join(', ') + '.');
    app.tuning(tn); $('#snote').textContent = w.join(' '); $('#snote').hidden = !w.length; clear(0); seek(0); if (song.own?.seq) { loop = { i: 0, j: song.bars.length - 1, a: 0, b: song.len }; } $('#divbox').hidden = !song.own?.seq; if (song.own?.seq) $('#o-div').value = song.own.div; ui();
  }
  /* ---------- Niveles y avance por partes ---------- */
  const mk = () => song.id + ':' + ti, mast = () => store.get('mast', {})[mk()] || {}, autoL = () => store.get('auto', {})[mk()] || {}, put = (k, v) => { const a = store.get(k, {}); a[mk()] = v; store.set(k, a); }, inA = (E, x) => E.filter(e => e.t >= x.a - 0.01 && e.t < x.b - 0.01);
  // en "A mi nivel" cada parte va en el suyo
  function evAt(l) { return l ? G4.ev[l] : PT.every.flatMap(x => inA(G4.ev[lvOf2(x.ref)], x)); }
  const lvOf2 = ref => { const l = autoL()[ref] || G4.have[0]; return G4.have.includes(l) ? l : 4; };
  function setLv(l) { const was = on, t = on ? 0 : anchorS; if (was) stop(); if (C) leaveC(); lvl = l; song.lv = l; if (!song.own) save(song); ev = evAt(l); clear(0); seek(loop ? loop.a : t); ui(); }
  const nextLv = l => G4.have.find(x => x > l), prevLv = l => [...G4.have].reverse().find(x => x < l);
  // guarda lo logrado en cada parte que se tocó entera; en "A mi nivel", la sube o la baja
  function credit(a, b) {
    if (robot && !mine || only || !PT) return []; const m = mast(), al = autoL(), full = !opt.wait && opt.speed >= 0.79, news = new Map();
    for (const x of PT.every) { if (x.a < a - 0.01 || x.b > b + 0.01) continue; const s = stat(x.a, x.b); if (!s.n) continue; const l = lvl || lvOf2(x.ref), q = m[x.ref] ||= {}; q[l] = Math.max(q[l] || 0, full ? s.pc : Math.min(84, s.pc)); if (!lvl && !C && !news.has(x.ref)) { const to = s.pc >= 90 ? nextLv(l) : s.pc < 55 ? prevLv(l) : 0; if (to) { al[x.ref] = to; news.set(x.ref, to); } } }
    put('mast', m); if (news.size) put('auto', al); map(); return [...news].map(([k, l]) => ({ k, l }));
  }
  function map() {
    const box = $('#map'), show = !!song && !song.own?.seq && PT.list.length > 0 && G4.have.length > 1; $('#mapc').hidden = !show; if (!show) return; const m = mast(), L = [...G4.have].reverse(), done = l => PT.list.filter((x, k) => m[k]?.[l] >= 85).length;
    box.style.gridTemplateColumns = `72px repeat(${PT.list.length},minmax(32px,1fr))`;
    box.innerHTML = '<span></span>' + PT.list.map((x, k) => `<span class="mh" title="${esc(x.sec)}">${k + 1}</span>`).join('') + L.map(l => `<span class="ml">${S.LV[l]}</span>` + PT.list.map((x, k) => { const v = m[k]?.[l], cu = (lvl || lvOf2(k)) === l; return `<button data-k="${k}" data-l="${l}" class="${v >= 85 ? 'ok' : v ? 'mid' : ''}${cu ? ' cu' : ''}" aria-label="Parte ${k + 1}${x.sec ? ', ' + esc(x.sec) : ''}, ${S.LV[l]}, ${v >= 85 ? 'dominada' : v ? v + '%' : 'sin tocar'}">${v >= 85 ? '✓' : v || ''}</button>`; }).join('')).join('');
    const l = lvl || 0, n = l ? done(l) : 0; $('#mapt').textContent = l ? `${n} de ${PT.list.length} ${PT.list.length === 1 ? 'parte dominada' : 'partes dominadas'} en ${S.LV[l]}. Toca un cuadro para practicar esa parte, o arrastra sobre la canción para repetir un pedazo.` : 'Con 90% o más, una parte sube de nivel. Con menos de 55%, baja.';
  }
  $('#map').onclick = e => { const b = e.target.closest('button'); if (!b) return; const x = PT.list[+b.dataset.k], l = +b.dataset.l; if (on) stop(); if (C) leaveC(); loop = { i: x.i, j: x.j, a: x.a, b: x.b }; setLv(l); };
  const ABOUT = ['Cada parte sube o baja según cómo la toques', 'Una sola nota a la vez, la que sostiene la canción', 'Más ritmo y acordes de tres cuerdas', 'Acordes completos y bends', 'Tal como es la canción'];
  function levels() { const seq = !!song.own?.seq || G4.have.length < 2; $('#lvs').hidden = seq; $('#lvs').innerHTML = `<span>Dificultad</span><div class="seg">${[...G4.have, 0].map(l => `<button data-l="${l}" class="${l === lvl ? 'on' : ''}" aria-pressed="${l === lvl}">${l ? S.LV[l] : 'Automática'}</button>`).join('')}</div><span class="soft">${ABOUT[lvl]}. ${ev.length === part.ev.length ? `${ev.length} golpes` : `${ev.length} de ${part.ev.length} golpes`}.</span>`; }
  $('#lvs').onclick = e => { const b = e.target.closest('button'); if (b) setLv(+b.dataset.l); };
  function clear(from, to = Infinity) { for (const e of ev) if (e.t >= from - 0.01 && e.t < to) { e.hit = null; e.dt = null; e.bend = null; e.bad = 0; e.got = null; e.judged = 0; e.asked = 0; e.swept = 0; e.near = null; e.why = ''; e.held = null; e.vel = null; e.strum = undefined; e.sdt = undefined; e.last = 0; e.x = null; } }
  function seek(t) { vis = null; anchorS = t; if (ctx()) anchorC = ctx().currentTime; cur = ev.findIndex(e => e.t >= t - 0.02); if (cur < 0) cur = ev.length; sched = {}; next(); }
function next() { while (cur < ev.length && ev[cur].hit !== null) cur++; const e = ev[cur], show = e && (on || !loop || e.t < loop.b); app.goal(show ? e.n.map(n => ({ s: n.s, f: n.f, g: n.g })) : [], show && e.n.length > 2 ? [1, 2, 3, 4, 5, 6].filter(s => !e.n.some(n => n.s === s)) : []); hint(show ? e : null); app.hand(opt.hand ? (show ? e.n : ev.length && !e ? [] : []) : null, (e || ev[ev.length - 1])?.hand || 1); }
  const after = e => { const x = ev[ev.indexOf(e) + 1]; if (!x) return ''; const same = x.n.length === e.n.length && x.n.every((n, i) => n.m === e.n[i].m); return '. Sigue ' + (same ? 'igual' : x.n.length > 1 ? name(x) || 'otro acorde' : x.n[0].f ? `cuerda ${x.n[0].s}, traste ${x.n[0].f}` : `cuerda ${x.n[0].s} al aire`); };
  // qué pisar, en palabras
  function hint(e) {
    const h = $('#hint'); if (!e) return void (h.textContent = ''); const F = e.n.filter(n => n.f).sort((a, b) => a.g - b.g), D = ['', 'índice', 'medio', 'anular', 'meñique'], pl = n => `cuerda ${n.s}, traste ${n.f}`;
    if (e.n.length === 1) { const n = e.n[0]; const nx = after(e); h.textContent = (e.st ? (e.st === '↓' ? '↓ ' : '↑ ') : '') + (n.x ? `Cuerda ${n.s} apagada` : n.f ? `${pl(n)[0].toUpperCase() + pl(n).slice(1)}, con el ${D[n.g]}${n.b ? '. Empújala' : n.vib ? '. Con vibrato' : n.hp ? '. Ligada, sin púa' : n.pm ? '. Apagada' : ''}` : `Cuerda ${n.s} al aire${n.pm ? ', apagada' : ''}`) + nx; return; }
    const by = {}; F.forEach(n => (by[n.g] ||= []).push(n)); const mute = e.n.length > 2 ? [6, 5, 4, 3, 2, 1].filter(s => !e.n.some(n => n.s === s)) : []; let t = Object.entries(by).map(([k, v]) => v.length > 1 ? `${D[k]}: cejilla en el traste ${v[0].f}` : `${D[k]}: ${pl(v[0])}`).join('; '); if (!t) t = 'Todas al aire'; if (mute.length) t += `. No toques la ${mute.join(' ni la ')}`; h.textContent = (e.st || '') + ' ' + t[0].toUpperCase() + t.slice(1) + after(e);
  }

  /* ---------- Reproducir ---------- */
  async function play(rob) {
    if (on) return stop(); const oir = rob === 'oir'; if (oir) rob = false; if (song.rec && !mixd) return void ($('#feed').textContent = 'Preparando el audio…'); await app.audio(); robot = !!rob; if (!ev.length) return; only = oir ? { wait: opt.wait, prep } : null; prep = false; if (only) opt.wait = false; $('#report').hidden = true;
    const a = loop ? anchorS > loop.a + 0.05 && anchorS < loop.b - 0.15 && cur < ev.length && ev[cur].t < loop.b - 0.01 ? anchorS : loop.a : anchorS >= song.len - 0.1 || cur >= ev.length ? 0 : anchorS; startS = a; hold = a > 0.05 && a !== loop?.a; clear(a, loop ? loop.b : Infinity); if (!loop && a === 0) wrongs = 0;
    prerender(); app.listen(!only); on = true; froze = false; count(a); timer = setInterval(tick, 25); ui();
  }
  function count(a) { const bi = Math.max(0, song.bars.findIndex((b, i) => barEnd(i) > a + 0.01)), q = beat(bi) / opt.speed, n = song.bars[bi].d === 8 && song.bars[bi].n > 4 ? 6 : Math.min(4, song.bars[bi].n), c0 = ctx().currentTime + 0.12; for (let k = 0; k < n; k++) app.click(c0 + k * q, !k); base = a; cur = 0; seek(a); au = null; anchorC = c0 + n * q; cur = ev.findIndex(e => e.t >= a - 0.02); if (cur < 0) cur = ev.length; next(); }
  function stop() { if (!on) return; const p = only ? startS : Math.max(base, Math.min(song.len, pos())); on = false; if (only) { opt.wait = only.wait; prep = only.prep; only = null; clear(0); } clearInterval(timer); app.hush(); au = null; app.listen(false); froze = false; seek(p); ui(); }
  // instrumentos de fondo
  const cache = new Map(); function buf(key, f) { let b = cache.get(key); if (!b) { const y = f(ctx().sampleRate); b = ctx().createBuffer(1, y.length, ctx().sampleRate); b.copyToChannel(y, 0); if (cache.size > 220) cache.delete(cache.keys().next().value); cache.set(key, b); } return b; }
  const noise = (d, k, f) => sr => { const y = new Float32Array(sr * d); let l = 0; for (let i = 0; i < y.length; i++) { const w = Math.random() * 2 - 1; l = l * k + w * (1 - k); y[i] = (f > 0 ? w - l : l) * Math.exp(-i / sr / (d * 0.25)) * 0.5; } return y; };
  const kick = sr => { const y = new Float32Array(sr * 0.25); let p = 0; for (let i = 0; i < y.length; i++) { const t = i / sr; p += 2 * Math.PI * (48 + 90 * Math.exp(-t * 38)) / sr; y[i] = Math.sin(p) * Math.exp(-t * 16) * 0.9; } return y; };
  const drum = m => m === 35 || m === 36 ? buf('k', kick) : m === 38 || m === 40 || m === 37 || m === 39 ? buf('s', noise(0.2, 0.55, 1)) : m >= 42 && m <= 46 && m % 2 === 0 ? buf('h' + (m === 46), noise(m === 46 ? 0.35 : 0.07, 0.2, 1)) : m >= 41 && m <= 50 && m !== 49 ? buf('t', kick) : buf('c', noise(0.9, 0.25, 1));
  const string = m => { let s = 6; for (let i = 6; i >= 1; i--) if (m >= P.OPEN[i - 1]) s = i; const b = `g${m}`; return buf(b, sr => P.pluck(sr, s, m - P.OPEN[s - 1], { dur: 1.6, vel: 0.6 })); };
  const key = m => buf('p' + m, sr => { const y = new Float32Array(sr * 1.4), w = 2 * Math.PI * P.hz(m) / sr; for (let i = 0; i < y.length; i++) y[i] = (Math.sin(w * i) + 0.35 * Math.sin(2 * w * i) + 0.12 * Math.sin(3 * w * i)) * Math.min(1, i / (sr * 0.006)) * Math.exp(-i / sr * 2.4) * 0.22; return y; });
  function prerender() { if (opt.guide || only) for (const m of new Set(ev.flatMap(e => e.n.map(n => n.m)).slice(0, 400))) string(m); }
  function tick() {
    if (!on) return; const c = ctx().currentTime, G = 0.11 * opt.speed; let p = pos(c);
    if (only) { if (loop ? p >= loop.b : p > song.len + 0.2) return stop(); let k = cur; while (k < ev.length && ev[k].t <= p + 0.01) { const e = ev[k++]; e.hit = 1; e.at = performance.now(); } if (k !== cur) next(); }
    if (opt.wait && !froze) { const e = ev[cur]; if (e && inRange(e) && p > e.t + G) { anchorS = e.t + G; froze = true; frozeAt = performance.now(); p = anchorS; } }
    if (robot && froze && performance.now() - frozeAt > 1100) { frozeAt = performance.now(); ev[cur].n.forEach((n, k) => app.sim(n.s, n.f, c + 0.02 + k * 0.006, { dur: 0.6, vel: 0.8, cents: (part.tuning[n.s - 1] - P.OPEN[n.s - 1]) * 100 }, ev[cur].n.length)); }
    if (!opt.wait) { const win = 0.16 * opt.speed; while (cur < ev.length && inRange(ev[cur]) && ev[cur].t + win < pos(c - lat()) - 0.06 * opt.speed) { const e = ev[cur]; if (e.hit === null) { e.hit = e.strum !== undefined ? judgeStrum(e) : 0; if (!e.hit && !app.ear.ready) say('Se fue', 'miss'); } next(); } sweep(pos(c - lat())); }
    if (!froze) { const lim = opt.wait && ev[cur] && inRange(ev[cur]) ? ev[cur].t + G : Infinity, hz = Math.min(p + 0.16 * opt.speed, lim, loop ? loop.b : Infinity), at = t => anchorC + (t - anchorS) / opt.speed;
      if (song.rec) feed(c, Math.min(lim, loop ? loop.b : Infinity)); else song.tracks.forEach((t, i) => { if (i === ti) return; run('t' + i, t.notes, hz, p, n => { const v = (n.v || 0.6) * 0.5; t.drum ? app.out(drum(n.m), at(n.t), v * 0.8) : app.out(t.guitar || t.bass ? string(n.m) : key(n.m), at(n.t), v * (t.bass ? 0.9 : 0.4), n.d / opt.speed); }); });
      if (opt.guide || only) run('g', part.ev, hz, p, e => e.n.forEach(n => app.out(string(n.m), at(n.t), 0.5, n.d / opt.speed, true)));
      if (opt.metro) { sched.b ??= beats(); run('m', sched.b, hz, p, b => app.click(at(b.t), b.one)); }
      if (robot) run('r', ev, hz, p, e => { if (robotSkip && ev.indexOf(e) % robotSkip) return; const late = (Math.random() - 0.5) * 0.03, off = Math.random() < robotMiss; e.n.forEach((n, k) => app.sim(n.s, n.f + (off && (e.n.length === 1 || k === 1) ? 1 : 0), Math.max(c + 0.005, at(e.t) + late + k * 0.006), { dur: Math.min(2.2, n.d / opt.speed + 0.15), vel: 0.5 + Math.random() * 0.3, cents: (part.tuning[n.s - 1] - P.OPEN[n.s - 1]) * 100, bend: n.b ? x => n.b * Math.min(1, Math.max(0, (x - 0.15) / 0.2)) : n.vib ? x => x < 0.25 ? 0 : 20 * Math.sin(34 * x) : undefined }, e.n.length)); });
    }
    if (loop ? p >= loop.b : p > song.len + 0.4 || (opt.wait && cur >= ev.length && p > song.len - 0.05)) { if (loop) { lapse(); const nw = credit(loop.a, loop.b); if (!C && !lvl && nw.length) { ev = evAt(0); say(`Parte ${nw[0].k + 1}: ${nw[0].l > 1 ? 'pasa' : 'baja'} a ${S.LV[nw[0].l]}`, 'good'); } if (C) { if (turn() === 'end') return; } else if (opt.ramp && !$('#rampbox').hidden) { const s = stat(loop.a, loop.b); if (s.pc >= 85 && opt.speed < 1.5) { opt.speed = Math.round((opt.speed + 0.05) * 100) / 100; keep(); ui(); $('#lap').textContent += '. Subo 5%'; } } clear(loop.a, loop.b); app.hush(); froze = false; startS = loop.a; hold = false; if (!C) say(`Otra vez: compás ${loop.i + 1}`, 'good'); count(loop.a); } else end(); }
  }
  let robotMiss = 0.04, robotSkip = 0;
  const inRange = e => !loop || (e.t >= loop.a - 0.01 && e.t < loop.b - 0.01), beats = () => song.bars.flatMap((b, i) => Array.from({ length: b.n }, (_, k) => ({ t: b.t + k * beat(i), one: !k })));
  function run(k, list, hz, p, f) { let i = sched[k]; if (i === undefined) { i = list.findIndex(n => n.t >= p - 0.02); if (i < 0) i = list.length; } while (i < list.length && list[i].t <= hz) f(list[i++]); sched[k] = i; }

  /* ---------- Comparar con lo que tocas ---------- */
  // dónde cae una nota: donde se espera o, si no, lo más cerca de la mano
  function spot(m) { const e = ev[Math.min(cur, ev.length - 1)], g = e?.n.find(n => n.m === m); if (g) return { s: g.s, f: g.f }; let b = null, bd = 1e9; part.tuning.forEach((o, i) => { const f = m - o; if (f < 0 || f > 24) return; const d = f ? Math.abs(f - (e?.hand || 1) - 1) : 2; if (d < bd) { bd = d; b = { s: i + 1, f }; } }); return b; }
  // con el ratón o el dedo en el mástil: un acorde se arma nota por nota
  function touch(s, f) {
    if (!on) return app.played([{ s, f }], null); const e = ev[cur], c = ctx().currentTime, m = part.tuning[s - 1] + f, k = e && inRange(e) && (froze || Math.abs(pos(c) - e.t) < 0.3 * opt.speed) ? e.n.findIndex(n => n.m === m && (e.n.length === 1 || n.s === s)) : -1;
    if (k < 0) return app.played([{ s, f }], e && froze ? false : null); if (e.n.length === 1) return app.played([{ s, f }], true); (e.got ||= new Set()).add(k); app.played(e.n.filter((n, i) => e.got.has(i)).map(n => ({ s: n.s, f: n.f })), true, 1e5); if (e.got.size === e.n.length) { hit(e, c); app.played(e.n.map(n => ({ s: n.s, f: n.f })), true, 700); } else say(`Van ${e.got.size} de ${e.n.length}`, 'good');
  }
  function hear(kind, e) {
    if (!on || only || !ev.length) return; const clicking = app.sim_() && !robot, L = robot || app.sim_() ? 0 : lat();
    if (kind === 'onset') { const x = near(e.t - L, 1); e.x = x; if (x) x.near = e.t; if (x && x.n.length > 1 && x.strum === undefined) { x.strum = null; x.sdt = dt(x, e.t - L); } if (x && x.n.length === 1 && x.n[0].x) hit(x, e.t - L); return; }
    const tt = e.on ?? e.t; if (tt === undefined) return; const T = tt - L;
    if (kind === 'note') {
      const x = near(T, 0, y => y.n.length === 1 ? y.n[0].m === e.midi || Math.abs((y.n[0].pre || 0) / 100 + y.n[0].m - e.midi) < 0.1 || (y.n[0].hm && (e.midi - y.n[0].m) % 12 === 0) : false);
      const at1 = spot(e.midi); if (x) { e.hitEv = x; if (!clicking) app.played([at1], opt.wait && app.strict() ? null : true, 0, e); const n0 = x.n[0]; if (!opt.wait || clicking || !app.strict() || n0.pm || n0.hp) return hit(x, T, e); return void steady(x, T, e); } if (clicking && ev[cur]?.n.length > 1) return; if (at1 && !clicking && !(ev[cur]?.n.length > 1 && near(T))) app.played([at1], null, 0, e); const y = near(T); if (y && y.n.length === 1 && app.firm(e)) e.doubt = y;
    }
    if (kind === 'probe' && e.midi === null) { const x = near(T, 0, y => y.n.length === 1); if (x && !(app.strict() && !x.n[0].pm && app.dead(e)) && app.det().rose(x.n[0].m) > 1.6) { app.played([spot(x.n[0].m)], true, 500); hit(x, T); } }
    // antes de decir que fallaste, revisa si tu nota sí sonó mezclada con otras cuerdas
    if ((kind === 'probe' || kind === 'end') && e.doubt) { const y = e.doubt; e.doubt = null; if (y.hit === null) { if (kind === 'probe' && app.det().rose(y.n[0].m) > 1.6) hit(y, T); else if (app.ear.ready && !clicking) second(y, tt, T, () => wrong(y, e.midi)); else if (kind === 'probe') wrong(y, e.midi); else setTimeout(() => { if (on && y.hit === null) wrong(y, e.midi); }, 90); } }
    if (kind === 'chord') { if (clicking) return; const x = near(T, 0, y => y.n.length > 1) || (e.x2 = ev.slice(Math.max(0, cur - 3), cur).find(y => y.n.length > 1 && !y.judged && Math.abs(y.t - at(T)) < 0.2 * opt.speed)); if (x) judge(x, e, T); }
    if (kind === 'end' && e.hitEv && !clicking && !opt.wait && app.strict() && app.dead(e) && e.off - (e.last || e.on) > 0.05) { const y = e.hitEv, n0 = y.n[0]; if (y.hit && !n0.pm && !n0.x && y.n.length === 1 && n0.d / opt.speed > 0.18) { y.hit = 0; y.why = 'Sonó apagada'; say('Sonó apagada: pisa firme', 'late'); } }
    if (kind === 'end' && e.hitEv && !clicking) { const y = e.hitEv; y.vel = e.vel; const w = y.n[0].d, nx = ev.find(z => z.t > y.t + 0.01), L = w / opt.speed; if (!opt.wait && !y.n[0].pm && L > 0.35 && L < 1.6 && (!nx || nx.t - y.t > w * 0.95)) y.held = ((e.last || e.off) - e.on) / L; }
    if (kind === 'end' && e.hitEv?.n[0].b && !e.hitEv.bend) { const b = P.bendOf(e), v = app.verdict(e.hitEv.n[0].b, b); e.hitEv.bend = v; say(v.text, v.ok ? 'good' : 'late'); }
  }
  // esperándote: la nota tiene que tocarse de verdad y seguir sonando un instante; un roce mientras acomodas la mano no avanza
  async function steady(x, T, e) {
    while (on && !e.off && ctx().currentTime < e.on + 0.17) await new Promise(r => setTimeout(r, 12)); if (!on || x !== ev[cur] || x.hit) return;
    if (!app.firm(e)) return say('Muy suave: tócala con más fuerza', 'late'); if (app.dead(e)) return say('Sonó apagada: pisa firme, pegado al traste', 'late'); app.played([spot(x.n[0].m)], true, 500); hit(x, T, e);
  }
  // acorde: decide el oído fino, cuerda por cuerda; si no está, el método general
  async function judge(x, c, T, late) {
    x.judged = 1; const sd = x.sdt, pm = x.n.some(n => n.pm), died = app.strict() && !pm && c.last !== undefined && c.last - c.t < 0.11, k = died ? { ok: false, touch: true, str: [], rise: 0, text: 'Sonó apagado: pisa firme, pegado al traste' } : await app.checkChord(x.n, c.t, pm, opt.wait ? 1 : 0.65); if (late && (!k || x.near == null && k.rise < 0.55)) return void (!x.hit && on && say('Se fue', 'miss')); if (!on || !ev.includes(x)) return; if (k && x.sub && k.ok) k.text = ''; let ok, text;
    if (k) { ok = k.ok; text = k.text; app.played(k.str.map(q => ({ s: q.s, f: q.f, ok: q.ok })), ok, 1000); } else { const r = app.strict() && !pm ? P.fitsHard(x.n, c) : P.fits(ms(x), c); ok = r.ok; text = missing(r); app.played(x.n.map(n => ({ s: n.s, f: n.f, ok: ok || !r.miss.includes(pc(n.m)) })), ok, 900); }
    if (x.hit === null) { x.strum = ok; if (ok) { hit(x, T); if (text) say(text, 'late'); } else if (opt.wait) { x.strum = undefined; x.judged = 0; if (!k?.touch) { x.bad++; wrongs++; } x.why = text; say(text, 'bad'); } else { x.why = text; say(text, 'bad'); } }
    else if (ok && !x.hit && !opt.wait) { x.hit = 1; x.dt = x.near != null ? sd ?? dt(x, T) : null; x.at = performance.now(); x.why = ''; next(); }
    else if (!ok && x.hit && !opt.wait) { x.hit = 0; x.why = text; say(text, 'bad'); }
  }
  // ¿sonó la nota m en ese momento, aunque sigan sonando otras cuerdas? null si el oído fino no está
  async function heard(m, when) { const d = await app.ear.hear(when); if (!d) return null; const q = i => d.on[i - 21] || 0, o = q(m); return o > 0.45 && d.fr[m - 21] > 0.35 && o > Math.max(q(m - 1), q(m + 1), q(m - 2), q(m + 2)); }
  // una nota sola que no quedó clara: se pregunta al oído fino antes de darla por mala
  async function second(x, when, T, no) {
    if (x.asked > 1) return no?.(); x.asked = (x.asked || 0) + 1; const dts = dt(x, T), m = x.n[0].m, y = await heard(m, when); if (!on || !ev.includes(x) || x.hit) return; if (!y) return no?.();
    app.played([spot(m)], true, 500); if (opt.wait) { if (x === ev[cur]) hit(x, T); } else { x.hit = 1; x.dt = dts; x.at = performance.now(); x.why = ''; next(); }
  }
  // notas que ya pasaron sin que nadie las reconociera
  function sweep(p) {
    if (opt.wait || !app.ear.ready || (app.sim_() && !robot)) return; const c = ctx().currentTime;
    for (let i = Math.max(0, cur - 4); i < ev.length && ev[i].t < p; i++) { const x = ev[i], late = (p - x.t) / opt.speed; if (x.hit || x.swept || x.judged || x.n[0].x || !inRange(x) || late < 0.2 || late > 0.6) continue; x.swept = 1; const L = robot ? 0 : lat(), t0 = c - lat() - late; if (x.n.length > 1) { judge(x, { t: x.near ?? t0 + L }, x.near != null ? x.near - L : t0, true); continue; } second(x, x.near ?? t0 + L, x.near != null ? x.near - L : t0, () => { if (!x.bad) say('Se fue', 'miss'); }); }
  }
  // tiempo de canción que corresponde a un instante; el evento pendiente más cercano
  const at = c => froze ? anchorS : pos(c), dt = (e, c) => (at(c) - e.t) / opt.speed;
  function near(c, any, ok = () => true) {
    const p = at(c); if (opt.wait) { const e = ev[cur]; return e && inRange(e) && (froze || p > e.t - 0.22 * opt.speed) && ok(e) ? e : null; }
    let b = null, bd = 0.16 * opt.speed; for (let i = Math.max(0, cur - 3); i < ev.length && ev[i].t < p + bd + 0.01; i++) { const d = Math.abs(ev[i].t - p); if (ev[i].hit === null && inRange(ev[i]) && d < bd && ok(ev[i])) { b = ev[i]; bd = d; } } return b;
  }
  const pc = m => ((m % 12) + 12) % 12, ms = x => x.n.map(n => n.m);
  const missing = r => r.miss.length ? `Falta ${r.miss.map(p => P.PC[p]).join(' y ')}` : r.extra.length ? `Se coló ${P.PC[r.extra[0]]}` : 'Ese no es el acorde';
  const judgeStrum = e => e.strum === false ? 0 : 1;
  function hit(x, c, n) {
    x.dt = opt.wait ? null : x.sdt ?? dt(x, c); x.sdt = undefined; x.hit = opt.wait ? (x.bad ? 0.5 : 1) : 1; const a = Math.abs(x.dt || 0); x.at = performance.now();
    if (opt.wait) say(x.n.length > 1 ? name(x) || 'Bien' : 'Bien', 'good'); else say(a < 0.03 ? 'Justo' : `${x.dt > 0 ? 'Tarde' : 'Temprano'}, ${Math.round(a * 1000)} ms`, a < 0.05 ? 'good' : 'late');
    if (froze) { froze = false; au = null; anchorC = ctx().currentTime; anchorS = Math.max(anchorS, x.t); } next();
  }
  function wrong(x, m) { if (x.last && performance.now() - x.last < 150) return; x.last = performance.now(); const w = spot(m); if (w) app.played([w], false, 700); x.bad++; wrongs++; say(`Tocaste ${nm(m)}, va ${nm(x.n[0].m)}`, 'bad'); }
  function say(t, k) { flash = { t, k, at: performance.now() }; const f = $('#feed'); f.textContent = t; f.dataset.k = k; }
const names = new Map(); function name(x) { if (x.n.length < 2) return ''; const o = x.sub ? part.ev[x.src] : x, k = ms(o).join(); if (!names.has(k)) names.set(k, P.chordName(ms(o))); return names.get(k); }

  /* ---------- Final ---------- */
  function stat(a, b) { const E = ev.filter(e => e.t >= a - 0.01 && e.t < b); const got = E.reduce((s, e) => s + (e.hit || 0), 0), d = E.filter(e => e.dt != null).map(e => e.dt * 1000); return { n: E.length, pc: E.length ? Math.round(100 * got / E.length) : 0, off: d.length > 3 ? Math.round(P.median(d)) : null }; }
  function lapse() { const s = stat(loop.a, loop.b); $('#lap').textContent = `Última vuelta: ${s.pc}%`; }
  function end(title) {
    const A = startS, s = stat(A, Infinity), whole = A < 0.05, st = s.pc >= 95 ? 3 : s.pc >= 80 ? 2 : s.pc >= 60 ? 1 : 0, demo = robot && !mine, news = title ? [] : credit(A, song.len), was = lvl; on = false; clearInterval(timer); app.hush(); app.listen(false); froze = false;
    const B = song.bars.map((b, i) => ({ i, ...stat(b.t, barEnd(i)) })).filter(b => b.n && song.bars[b.i].t >= A - 0.01), w = B.length ? B.reduce((a, b) => b.pc < a.pc ? b : a) : null, bends = ev.filter(e => e.bend);
    if (!demo && whole && !song.own) { const b = best(), z = b[song.id] ||= {}; z.lv ||= {}; if (lvl) z.lv[lvl] = Math.max(z.lv[lvl] || 0, s.pc); store.set('best', b); } if (!demo && whole && song.own && lvl === 4) { const b = best(), id = song.id; if (!b[id] || s.pc > b[id].pc) { b[id] = { pc: s.pc, st }; store.set('best', b); } }
    $('#rtitle').textContent = title && !demo ? title : demo ? `Demostración: ${s.pc}%` : s.pc >= 95 ? 'La tienes' : s.pc >= 80 ? 'Muy bien' : s.pc >= 60 ? 'Va saliendo' : 'Hay que ir más lento';
    const L = [`${was && (was < 4 || !song.own) ? S.LV[was] + ': a' : 'A'}certaste ${s.pc}% de ${s.n} golpes${opt.wait ? ', con la canción esperándote' : ` al ${Math.round(opt.speed * 100)}% de velocidad`}.`]; if (s.off !== null) L.push(Math.abs(s.off) < 25 ? 'Tu ritmo va centrado.' : `Vas unos ${Math.abs(s.off)} ms ${s.off > 0 ? 'tarde' : 'temprano'}.`); const hd = ev.filter(e => e.held != null), cut = hd.filter(e => e.held < 0.6).length; if (hd.length > 3) L.push(cut ? `Cortaste antes de tiempo ${cut} de ${hd.length} notas largas.` : 'Dejaste sonar completas las notas largas.'); const vl = ev.filter(e => e.vel).map(e => 20 * Math.log10(e.vel)).sort((a, b) => a - b); if (vl.length > 7) { const sprd = vl[Math.floor(vl.length * 0.9)] - vl[Math.floor(vl.length * 0.1)]; L.push(sprd > 11 ? 'Tu fuerza varía mucho de una nota a otra.' : 'Tu fuerza va pareja.'); } const why = {}; ev.forEach(e => { if (e.why && !e.hit) why[e.why] = (why[e.why] || 0) + 1; }); const w1 = Object.entries(why).sort((a, b) => b[1] - a[1])[0]; if (w1) L.push(`Lo que más falló: ${w1[0][0].toLowerCase() + w1[0].slice(1)}.`); if (bends.length) L.push(`Bends afinados: ${bends.filter(e => e.bend.ok).length} de ${bends.length}.`); if (w && w.pc < 100) L.push(`Tu compás más débil es el ${w.i + 1}, con ${w.pc}%.`); if (demo) L.push('La tocó la guitarra simulada, a propósito con algún error.');
    if (news.length) L.unshift(news.length > 1 && news.every(x => x.l === news[0].l) ? `${news.length === PT.list.length ? 'Todas las partes van' : `Las partes ${news.map(x => x.k + 1).join(', ')} van`} ahora en ${S.LV[news[0].l]}.` : news.slice(0, 4).map(x => `La parte ${x.k + 1} va ahora en ${S.LV[x.l]}.`).join(' ')); $('#rtext').textContent = L.join(' '); $('#rstars').innerHTML = stars(st); const weak = $('#rweak'); weak.hidden = !w || w.pc === 100; weak.onclick = () => { loop = { a: song.bars[w.i].t, b: barEnd(w.i), i: w.i, j: w.i }; opt.speed = Math.max(0.4, Math.min(opt.speed, 0.6)); keep(); $('#report').hidden = true; seek(loop.a); play(); };
    const P1 = S.PATH.flatMap(u => u[1]), ni = song.own ? P1[P1.indexOf(song.id) + 1] : null, nx = $('#rnext'); nx.hidden = !ni || demo || s.pc < 80; nx.textContent = 'Siguiente lección'; nx.onclick = () => open(S.own(ALL.find(o => o.id === ni)));
    if (!demo && was && (!song.own || was < 4)) { const up = s.pc >= 85 ? nextLv(was) : 0, dn = s.pc < 55 ? prevLv(was) : 0, to = up || dn; nx.hidden = !to; if (to) { nx.textContent = up ? `Subir a ${S.LV[to]}` : `Probar en ${S.LV[to]}`; nx.onclick = () => { $('#report').hidden = true; loop = null; anchorS = 0; prep = true; setLv(to); }; } }
    if (news.length) { ev = evAt(0); clear(0); } $('#ragain').className = nx.hidden ? 'main' : ''; const fix = $('#rfix'); fix.hidden = demo || app.sim_() || s.off === null || Math.abs(s.off) < 35; fix.onclick = () => { store.set('lat', Math.max(-0.05, Math.min(0.35, lat() + s.off / 1000))); fix.hidden = true; $('#rtext').textContent += ' Listo: ya descuento ese retraso.'; };
    $('#report').hidden = false; map(); seek(A); app.goal([]); ui(); $('#rtitle').focus();
  }

  /* ---------- Controles ---------- */
  /* ---------- Paso a paso: sube o baja de nivel según aciertas ---------- */
  function course() {
    stop(); $('#report').hidden = true; const list = PT.list, goal = lvl || G4.have[0], T = [], cnt = (l, x) => inA(G4.ev[l], x).length, key = song.id + ':' + ti + ':n' + goal, sv = store.get('course', {})[key] || {};
    // en las lecciones propias se empieza con menos notas; en tus canciones el nivel ya hace eso
    list.forEach((x, k) => { const st = []; if (song.own) for (const l of G4.have) if (l < goal && cnt(l, x) < cnt(goal, x) * 0.85) st.push({ lv: l, wait: 1, sp: 0.7, say: `Primero en ${S.LV[l]}. Te espero` }); st.push({ lv: goal, wait: 1, sp: 0.7, say: 'Encuentra las notas. Te espero' }, { lv: goal, wait: 0, sp: 0.6, say: 'Sin que te espere, lento' }, { lv: goal, wait: 0, sp: 0.8, say: 'Un poco más rápido' }); if (goal > 2) st.push({ lv: goal, wait: 0, sp: 1, say: 'A velocidad real' }); st.forEach((q, i) => T.push({ ...q, part: k + 1, of: list.length, i: x.i, j: x.j, a: x.a, b: x.b, no: i + 1, tot: st.length })); if (k) T.push({ lv: goal, wait: 0, sp: 0.8, say: 'Júntala con la parte anterior', part: k + 1, of: list.length, i: list[k - 1].i, j: x.j, a: list[k - 1].a, b: x.b, join: 1 }); });
    if (list.length > 1) for (const sp of [0.8, 1]) T.push({ lv: goal, wait: 0, sp, say: sp < 1 ? 'Toda, un poco lenta' : 'Toda, a velocidad real', all: 1, i: 0, j: song.bars.length - 1, a: 0, b: song.len });
    C = { T, key, k: Math.min(sv.k || 0, T.length - 1), fails: 0, goal, back: lvl }; if (sv.pc === 100) C.k = 0; stepIn(); ui(); play();
  }
  function stepIn() { const x = C.T[C.k]; lvl = x.lv; ev = evAt(lvl); opt.wait = !!x.wait; opt.speed = x.sp; loop = { a: x.a, b: x.b, i: x.i, j: x.j }; clear(0); C.fails = 0; $('#ctext').innerHTML = `<b>${x.all ? 'Toda la canción' : `Parte ${x.part} de ${x.of}`}, en ${S.LV[C.goal]}</b><span>${esc(x.say)}${x.all || x.join ? '' : ` (${x.no} de ${x.tot})`}</span>`; $('#cbar i').style.width = 100 * C.k / C.T.length + '%'; ui(); }
  function saveC(pc) { const a = store.get('course', {}); a[C.key] = { k: C.k, pc: pc ?? Math.round(100 * C.k / C.T.length) }; store.set('course', a); }
  function turn() {
    const s = stat(loop.a, loop.b), x = C.T[C.k], need = x.wait ? 80 : 85;
    if (s.pc >= need) { if (C.k === C.T.length - 1) { saveC(100); const gl = C.goal; C = null; loop = null; startS = 0; lvl = gl; end(gl < 4 ? `Ya la tocas en ${S.LV[gl]}` : 'La aprendiste completa'); Object.assign(opt, store.get('play', {})); ui(); return 'end'; } C.k++; if (!robot) saveC(); stepIn(); coach(`Bien, ${s.pc}%. Ahora: ${C.T[C.k].say[0].toLowerCase() + C.T[C.k].say.slice(1)}`, 'good'); }
    else { C.fails++; if (C.fails > 1 && s.pc < 60 && C.k > 0 && !C.T[C.k - 1].join) { C.k--; if (!robot) saveC(); stepIn(); coach(`Fue ${s.pc}%. Volvamos un paso atrás, sin prisa`, 'late'); } else coach(`Fue ${s.pc}%. Con ${need}% pasas al siguiente. Otra vez`, 'late'); }
  }
  function coach(t, k) { const c = $('#cmsg3'); c.textContent = t; c.dataset.k = k; }
  function leaveC() { const was = on; stop(); lvl = C.back; C = null; ev = evAt(lvl); loop = null; Object.assign(opt, store.get('play', {})); clear(0); prep = true; seek(0); ui(); return was; }
  $('#bcourse').onclick = () => course(); $('#cexit').onclick = leaveC;
  $('#cskip').onclick = () => { if (!C) return; const was = on, rb = robot; stop(); if (C.k < C.T.length - 1) C.k++; saveC(); stepIn(); seek(loop.a); coach('', ''); if (was) play(rb); };
  $('#cback').onclick = () => { if (!C) return; const was = on, rb = robot; stop(); if (C.k) C.k--; saveC(); stepIn(); seek(loop.a); coach('', ''); if (was) play(rb); };
  const keep = () => { if (!C && !only) store.set('play', opt); };
  const pct = () => Math.round(opt.speed * 100) + '%';
  const IC = { play: '<svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1.500v13l12-6.500z" fill="currentColor"/></svg>', pause: '<svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path d="M1 1h4v14H1zM9 1h4v14H9z" fill="currentColor"/></svg>' };
  // dos momentos: preparar (dificultad, partes) y tocar (solo lo que se usa con la guitarra en las manos)
  function ui() {
    if (!song) return; const live = !prep, mid = anchorS > 0.1 && !on, seq = !!song.own?.seq; $('#stage').classList.toggle('live', live); $('#stage').classList.toggle('playing', on); $('#cbox').hidden = !C;
    $('#bplay').innerHTML = (on ? IC.pause : IC.play) + (only ? 'Detener' : on ? 'Pausa' : C || live ? 'Seguir' : seq ? 'Tocar' : loop ? 'Tocar esta parte' : mid ? 'Tocar desde aquí' : 'Tocar'); $('#btop').hidden = on || !!C || seq || !(mid && !(loop && anchorS <= loop.a + 0.05)); $('#bprep').hidden = on || !!C || prep; $('#bcourse').hidden = $('#bdemo').hidden = live;
    $('#sets').hidden = !!only; $('#bwait').hidden = !!C; $('#bwait').setAttribute('aria-pressed', opt.wait); $('#bloop').hidden = !!C || !!loop || prep; $('#loopx').hidden = !loop || !!C; $('#lout').hidden = seq; if (loop) $('#loopt').textContent = loop.i === loop.j ? `Repites el compás ${loop.i + 1}` : `Repites los compases ${loop.i + 1} a ${loop.j + 1}`; else $('#lap').textContent = ''; $('#tl').hidden = seq && prep; $('#lless').hidden = $('#lmore').hidden = seq;
    levels(); map(); $('#speed').value = Math.round(opt.speed * 100); $('#speedt').textContent = pct(); $('#snote').hidden = !$('#snote').textContent; $('#rampbox').hidden = !loop || !!C || opt.wait; $('#o-ramp').checked = opt.ramp; $('#o-hand').checked = opt.hand; $$('#bview button').forEach(b => { const o = b.dataset.v === opt.view; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); }); $('#o-unsure').checked = opt.unsure; for (const k of ['guide', 'metro']) $('#o-' + k).checked = opt[k]; layout();
  }
  const again = f => { const was = on, r = robot; if (was) stop(); f(); keep(); ui(); if (was) play(r); };
  $('#bplay').onclick = () => on ? stop() : play(); $('#bdemo').onclick = () => play('oir'); $('#bback').onclick = () => close();
  $('#bwait').onclick = () => again(() => opt.wait = !opt.wait); $('#speed').oninput = e => { const p = on ? pos() : 0; opt.speed = +e.target.value / 100; $('#speedt').textContent = pct(); if (on && !froze) { anchorS = p; anchorC = ctx().currentTime; if (song.rec) { app.hush(); au = null; } } keep(); };
  $('#bview').onclick = e => { const v = e.target.dataset.v; if (v) { opt.view = v; keep(); ui(); } };
  $('#bprep').onclick = () => { prep = true; ui(); }; $('#btop').onclick = () => { loop = null; clear(0); seek(0); ui(); play(); };
  const setLoop = (i, j) => { i = Math.max(0, i); j = Math.min(song.bars.length - 1, Math.max(i, j)); loop = { i, j, a: song.bars[i].t, b: barEnd(j) }; }, barAt = t => { let i = 0; while (i + 1 < song.bars.length && song.bars[i + 1].t <= t + 0.01) i++; return i; };
  $('#bloop').onclick = () => again(() => { if (loop) loop = null; else { const i = barAt(anchorS); setLoop(i, i + 1); seek(loop.a); } });
  $('#lout').onclick = () => again(() => { const t = loop.a; loop = null; seek(on ? t : Math.max(t, anchorS)); }); $('#lless').onclick = () => again(() => { setLoop(loop.i, Math.max(loop.i, loop.j - 1)); seek(loop.a); }); $('#lmore').onclick = () => again(() => { setLoop(loop.i, loop.j + 1); seek(loop.a); });
  $('#o-ramp').onchange = e => { opt.ramp = e.target.checked; keep(); }; $('#o-hand').onchange = e => { opt.hand = e.target.checked; keep(); next(); }; $('#o-div').onchange = e => { stop(); const o = ALL.find(x => x.id === song.id), d = +e.target.value; open(S.own(o, d)); };
  $('#o-guide').onchange = e => again(() => opt.guide = e.target.checked); $('#o-metro').onchange = e => again(() => opt.metro = e.target.checked); $('#o-unsure').onchange = e => { stop(); opt.unsure = e.target.checked; keep(); load(); };
  $('#strack').onchange = e => { stop(); ti = +e.target.value; song.track = ti; loop = null; load(); if (!song.own) save(song); }; $('#ragain').onclick = () => { $('#report').hidden = true; loop = null; seek(0); play(); }; $('#rclose').onclick = () => { $('#report').hidden = true; prep = true; seek(0); ui(); };
  const strip = $('#strip'); strip.onpointerdown = e => { if (C) return; strip.setPointerCapture(e.pointerId); const f = v => barAt(Math.max(0, Math.min(1, (v.clientX - strip.getBoundingClientRect().left) / strip.clientWidth)) * song.len), a = f(e); sel = { a, b: a }; strip.onpointermove = v => { const b = f(v); sel = { a, b }; }; strip.onpointerup = () => { strip.onpointermove = strip.onpointerup = null; const s = sel; sel = null; again(() => { if (s.a !== s.b) setLoop(Math.min(s.a, s.b), Math.max(s.a, s.b)); else if (loop) loop = null; seek(song.bars[Math.min(s.a, s.b)].t); }); }; };
  strip.onkeydown = e => { if (C) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); again(() => seek(song.bars[Math.max(0, Math.min(song.bars.length - 1, barAt(anchorS) + d))].t)); } };
  addEventListener('keydown', e => { if (e.code === 'Space' && song && app.tab() === 'canciones' && !/INPUT|SELECT|BUTTON|SUMMARY/.test(document.activeElement.tagName)) { e.preventDefault(); on ? stop() : play(); } });
  // el botón "atrás" del navegador también regresa a la lista
  try { history.replaceState(null, ''); } catch {} addEventListener('popstate', e => { if (leaving) return void (leaving = false); if (song && !e.state?.s) close(true); });
  function close(pop) { stop(); if (C) leaveC(); $('#report').hidden = true; if (pop !== true) try { if (history.state?.s) { leaving = true; history.back(); } } catch { leaving = false; } $('#opts').hidden = $('#recbox').hidden = true; song = null; hint(null); app.hand(null); mixd = null; app.goal([]); app.tuning(S.STD); app.neckTo(0); $('#stage').hidden = true; $('#lib').hidden = false; library(); }

  /* ---------- Dibujo ---------- */
  const cv = $('#road'), g = cv.getContext('2d'), sc = strip.getContext('2d');
  function layout() { if (!song) return; const n = $('#neck'), w = n.clientWidth, st = cv.parentElement; st.style.width = w + 'px'; st.style.marginLeft = -st.parentElement.getBoundingClientRect().left + 'px'; const foot = document.querySelector('footer').offsetHeight, tight = prep || !$('#report').hidden; st.style.display = tight ? 'none' : ''; $('#hint').hidden = $('#feed').hidden = tight; if (!tight) cv.style.height = Math.max(200, Math.round(innerHeight - foot - (st.getBoundingClientRect().top + scrollY))) + 'px'; const h = cv.clientHeight || 200, r = Math.min(2, devicePixelRatio || 1); W = w; H = h; cv.width = w * r; cv.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); strip.width = strip.clientWidth * r; strip.height = strip.clientHeight * r; sc.setTransform(r, 0, 0, r, 0, 0); }
  new ResizeObserver(layout).observe($('#neck')); new ResizeObserver(layout).observe($('#stage')); addEventListener('resize', layout);
  const LAB = b => ({ 50: '¼', 100: '½', 150: '¾', 200: '1', 300: '1½', 400: '2' })[Math.round(b / 50) * 50] || '';
  function gem(x, y, r, n, e, a) {
    g.globalAlpha = a; g.fillStyle = COL[n.s - 1]; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, r * 0.14); g.beginPath(); g.roundRect(x - r * 1.18, y - r * 0.86, r * 2.36, r * 1.72, n.hp || n.sl ? r * 0.86 : r * 0.35); g.fill(); g.stroke();
    if (r > 6) { g.fillStyle = '#fff'; g.font = `600 ${Math.round(r * 1.12)}px Lexend,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.x ? '×' : n.f, x, y + r * 0.06); const t = n.b ? '↑' + LAB(n.b) : n.vib ? '∿' : n.hp ? 'lig.' : n.sl ? 'desl.' : n.pm ? 'apag.' : ''; if (t && r > 9) { g.fillStyle = '#1d2430'; g.font = `500 ${Math.round(Math.max(11, r * 0.82))}px Lexend,sans-serif`; g.fillText(t, x, y - r * 1.5); } }
    g.globalAlpha = 1;
  }
  function road(p) {
    const q = app.geo(), LEAD = 3.4 * opt.speed, SP = Math.max(14, Math.min(30, H * 0.072)), yb = H - 34, yt = 16 + SP * 2, km = 1 / 3.4, cx = q.x0 + (W - q.x0) / 2, kz = z => (1 / (1 + 2.4 * z) - km) / (1 - km), Y = z => yt + (yb - yt) * kz(z), X = (x, z) => cx + (x - cx) * (0.4 + 0.6 * kz(z)), mid = f => f ? (q.X(f) + q.X(f - 1)) / 2 : q.x0;
    const quad = (x0, x1, z0, z1, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(X(x0, z0), Y(z0)); g.lineTo(X(x1, z0), Y(z0)); g.lineTo(X(x1, z1), Y(z1)); g.lineTo(X(x0, z1), Y(z1)); g.fill(); };
    quad(q.x0, W, -0.06, 1, '#f4f6f8'); const e0 = ev[Math.min(cur, ev.length - 1)], hand = e0?.hand || 1; quad(q.X(hand - 1), q.X(Math.min(q.N, hand + 3)), -0.06, 1, '#fff3c4');
    for (let f = 0; f <= q.N; f++) { g.strokeStyle = f ? '#d3d8de' : '#98a1ab'; g.lineWidth = f ? 1 : 3; g.beginPath(); g.moveTo(X(q.X(f), -0.06), Y(-0.06)); g.lineTo(X(q.X(f), 1), Y(1)); g.stroke(); }
    for (let i = barAt(Math.max(0, p)); i < song.bars.length && song.bars[i].t < p + LEAD; i++) { const z = (song.bars[i].t - p) / LEAD; if (z < 0) continue; g.strokeStyle = '#98a1ab'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(q.x0, z), Y(z)); g.lineTo(X(W, z), Y(z)); g.stroke(); if (z < 0.8) { g.fillStyle = '#5d6675'; g.font = '13px Lexend,sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(i + 1, X(q.x0, z) - 6, Y(z)); } }
    g.strokeStyle = '#c4172c'; g.lineWidth = 4; g.beginPath(); g.moveTo(q.x0, yb); g.lineTo(W, yb); g.stroke();
    // un acorde es una ficha con sus seis cuerdas, en el mismo orden que el mástil
    const card = (e, z) => {
      const i0 = ev.indexOf(e), prev = ev[i0 - 1], zc = Math.max(0, z), s = 0.4 + 0.6 * kz(zc), x0 = X(q.X(e.hand - 1), zc), x1 = X(q.X(Math.min(q.N, e.hand + 3)), zc), y0 = Y(zc), al = e.hit === 0 ? 0.3 : 1, nmx = name(e) || 'acorde';
      if (e.hit) { const k = (performance.now() - (e.at || 0)) / 320; if (k < 1) { g.globalAlpha = 1 - k; g.strokeStyle = '#177a4b'; g.lineWidth = 6; g.beginPath(); g.roundRect(x0, yb - SP * 6, x1 - x0, SP * 6, 10); g.stroke(); g.globalAlpha = 1; } return; }
      if (z < -0.08) return; const same = prev && prev.hit === null && i0 !== cur && prev.n.length === e.n.length && prev.n.every((n, k) => n.s === e.n[k].s && n.f === e.n[k].f), h = (same ? 1.15 : 6) * SP * s, top = y0 - h; g.globalAlpha = al; g.fillStyle = '#fff'; g.strokeStyle = '#5d6675'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x0, top, x1 - x0, h, 8 * s); g.fill(); g.stroke();
      g.fillStyle = '#1d2430'; g.textBaseline = 'middle'; if (same) { g.font = `600 ${Math.round(Math.max(11, SP * 0.8 * s))}px Lexend,sans-serif`; g.textAlign = 'center'; g.fillText(nmx + ' otra vez', (x0 + x1) / 2, top + h / 2); g.globalAlpha = 1; return; }
      const rh = SP * s, by = Object.fromEntries(e.n.map(n => [n.s, n])), big = rh > 9.5;
      for (let c = 1; c <= 6; c++) { const n = by[c], y = top + rh * (c - 0.5); g.fillStyle = n ? COL[c - 1] : '#c3cad2'; g.fillRect(x0 + 2, y - (n ? 1.3 : 0.5) * s, x1 - x0 - 4, (n ? 2.6 : 1) * s); if (!n || !n.f) { const w = rh * 1.5, a = x0 - w * 0.5; g.fillStyle = n ? COL[c - 1] : '#fff'; g.beginPath(); g.roundRect(a, y - rh * 0.44, w, rh * 0.88, rh * 0.44); g.fill(); if (!n) { g.strokeStyle = '#c3cad2'; g.lineWidth = 1; g.stroke(); } if (big) { g.fillStyle = n ? '#fff' : '#5d6675'; g.font = `600 ${Math.round(rh * 0.68)}px Lexend,sans-serif`; g.textAlign = 'center'; g.fillText(n ? '0' : '×', a + w / 2, y + rh * 0.04); } } }
      for (const n of e.n) if (n.f) { const x = X(mid(n.f), zc), y = top + rh * (n.s - 0.5), w = Math.max(rh * 1.6, R * 1.9 * s); g.fillStyle = COL[n.s - 1]; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x - w / 2, y - rh * 0.48, w, rh * 0.96, rh * 0.3); g.fill(); g.stroke(); if (big) { g.fillStyle = '#fff'; g.font = `600 ${Math.round(rh * 0.74)}px Lexend,sans-serif`; g.textAlign = 'center'; g.fillText(n.x ? '×' : n.f, x, y + rh * 0.04); } }
      g.fillStyle = '#1d2430'; g.font = `600 ${Math.round(13 + 15 * s)}px Lexend,sans-serif`; g.textAlign = 'left'; g.fillText(nmx + (e.st ? ' ' + e.st : ''), x1 + 10, top + h / 2); g.globalAlpha = 1;
    };
    const vis = ev.filter(e => e.t + e.d > p - 0.3 && e.t < p + LEAD).reverse(), R = Math.max(10, Math.min(19, (q.X(5) - q.X(4)) * 0.34));
    for (const e of vis) {
      const z = (e.t - p) / LEAD; if (e.n.length > 1) { card(e, z); continue; } if (e.hit) { const k = (performance.now() - (e.at || 0)) / 260; if (k < 1) for (const n of e.n) { g.globalAlpha = 1 - k; g.strokeStyle = COL[n.s - 1]; g.lineWidth = 4; g.beginPath(); g.arc(n.f ? mid(n.f) : (q.X(e.hand - 1) + q.X(Math.min(q.N, e.hand + 3))) / 2, yb - (6 - n.s) * 7, R * (1 + k * 1.6), 0, 7); g.stroke(); g.globalAlpha = 1; } }
      if (z < -0.08 && !(e.hit && e.t + e.d > p)) continue; const zc = Math.max(0, z), s = 0.4 + 0.6 * kz(zc), ze = Math.min(1, (e.t + e.d - p) / LEAD), al = e.hit === 0 ? 0.25 : 1;
      for (const n of e.n) { const x = n.f ? mid(n.f) : 0, up = zz => (6 - n.s) * 7 * (0.4 + 0.6 * kz(zz)); if (n.f && ze > zc + 0.05 && !n.pm) { g.globalAlpha = 0.35 * al; g.fillStyle = COL[n.s - 1]; const w = R * 0.42; g.beginPath(); g.moveTo(X(x, zc) - w * s, Y(zc) - up(zc)); g.lineTo(X(x, zc) + w * s, Y(zc) - up(zc)); const s2 = 0.4 + 0.6 * kz(ze); g.lineTo(X(x, ze) + w * s2, Y(ze) - up(ze)); g.lineTo(X(x, ze) - w * s2, Y(ze) - up(ze)); g.fill(); g.globalAlpha = 1; } }
      if (e.hit) continue;
      for (const n of [...e.n].sort((a, b) => a.s - b.s)) { const y = Y(zc) - (6 - n.s) * 7 * s; if (n.f) { const x = X(mid(n.f), zc); gem(x, y, R * s, n, e, al); } else { const a = X(q.X(e.hand - 1), zc), b = X(q.X(Math.min(q.N, e.hand + 3)), zc), h = Math.max(4, R * 0.62 * s); g.globalAlpha = al; g.fillStyle = COL[n.s - 1]; g.beginPath(); g.roundRect(a, y - h / 2, b - a, h, h / 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(); if (e.n.length === 1 && s > 0.5) gem((a + b) / 2, y, R * s * 0.9, n, e, al); g.globalAlpha = 1; } }
      const c = name(e); if (c && zc < 0.75) { g.fillStyle = '#1d2430'; g.font = `600 ${Math.round(12 + 12 * s)}px Lexend,sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(c, X(q.X(Math.min(q.N, e.hand + 3)), zc) + 8, Y(zc) - 16 * s); }
    }
  }
  // tus últimos golpes: a la izquierda temprano, a la derecha tarde
  function tempoBar() { const L = ev.filter(e => e.hit && e.dt != null).slice(-14); if (!L.length) return; const w = Math.min(210, W * 0.4), x0 = W - w - 18, y = 26, X = d => x0 + w / 2 + Math.max(-1, Math.min(1, d / 0.15)) * w / 2; g.fillStyle = '#edf0f3'; g.beginPath(); g.roundRect(x0, y - 9, w, 18, 9); g.fill(); g.fillStyle = '#d5f0e1'; g.fillRect(X(-0.03), y - 9, X(0.03) - X(-0.03), 18); L.forEach((e, i) => { g.globalAlpha = 0.25 + 0.75 * (i + 1) / L.length; g.fillStyle = Math.abs(e.dt) < 0.03 ? '#177a4b' : '#d9620f'; g.fillRect(X(e.dt) - 1.5, y - 9, 3, 18); }); g.globalAlpha = 1; g.fillStyle = '#5d6675'; g.font = '13px Lexend,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('temprano', x0, y + 20); g.textAlign = 'right'; g.fillText('tarde', x0 + w, y + 20); }
  function tabs(p) {
    const x0 = Math.max(54, W * 0.18), sp = Math.min(38, (H - 74) / 6), y0 = (H - sp * 5) / 2 + 6, pps = 150 / opt.speed * 1, X = t => x0 + (t - p) * pps, R = Math.min(15, sp * 0.44);
    for (let s = 1; s <= 6; s++) { const y = y0 + (s - 1) * sp; g.fillStyle = '#c3cad2'; g.fillRect(0, y - (0.4 + s * 0.2), W, 0.8 + s * 0.4); }
    for (let i = Math.max(0, barAt(Math.max(0, p)) - 1); i < song.bars.length && X(song.bars[i].t) < W; i++) { const x = X(song.bars[i].t) - R * 1.6; g.fillStyle = '#5d6675'; g.fillRect(x, y0, 1.5, sp * 5); g.font = '13px Lexend,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(i + 1, x + 4, y0 - 12); }
    g.fillStyle = '#c4172c'; g.fillRect(x0 - 2, y0 - 22, 4, sp * 5 + 44);
    for (const e of ev) { const x = X(e.t); if (x > W + 30) break; if (X(e.t + e.d) < -20) continue; const al = e.hit === 0 ? 0.25 : e.hit ? 0.3 : 1; for (const n of e.n) { const y = y0 + (n.s - 1) * sp; if (!n.pm && n.d * pps > R * 2.6) { g.globalAlpha = 0.3 * al; g.fillStyle = COL[n.s - 1]; g.fillRect(x, y - 4, n.d * pps - R, 8); g.globalAlpha = 1; } } for (const n of e.n) gem(x, y0 + (n.s - 1) * sp, R, n, e, al); if (e.st && e.n.length === 1) { g.globalAlpha = al; g.fillStyle = '#5d6675'; g.font = '500 16px Lexend,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.st, x, y0 + sp * 5 + 24); g.globalAlpha = 1; } const c = name(e); if (c) { g.globalAlpha = al; g.fillStyle = '#1d2430'; g.font = '600 18px Lexend,sans-serif'; g.textAlign = 'center'; g.fillText(c, x, y0 - 24); g.globalAlpha = 1; } }
  }
  function bars(p) {
    const w = strip.clientWidth, h = strip.clientHeight, X = t => t / song.len * w; sc.clearRect(0, 0, w, h); sc.fillStyle = '#edf0f3'; sc.fillRect(0, 0, w, h);
    const L = sel ? { a: song.bars[Math.min(sel.a, sel.b)].t, b: barEnd(Math.max(sel.a, sel.b)) } : loop; if (L) { sc.fillStyle = '#ffd23f'; sc.fillRect(X(L.a), 0, X(L.b) - X(L.a), h); }
    let k = 0; song.bars.forEach((b, i) => { let n = 0, ok = 0, done = 0; while (k < ev.length && ev[k].bar === i) { const e = ev[k++]; n++; if (e.hit !== null) { done++; ok += e.hit; } } if (!n) return; const v = Math.min(1, n / 10), a = X(b.t), bw = Math.max(1, X(barEnd(i)) - a - 1.5); sc.fillStyle = done === n ? (ok / n > 0.9 ? '#177a4b' : ok / n > 0.6 ? '#d9620f' : '#c4172c') : '#98a1ab'; sc.fillRect(a, h - 4 - v * (h - 10), bw, v * (h - 10) + 4); });
    sc.fillStyle = '#1d2430'; sc.fillRect(X(Math.max(0, p)) - 1, 0, 3, h);
  }
  // posición que se ve: avanza pareja y no pasa de la nota que te espera. El audio sale un poco después de su reloj, y eso no debe notarse
  let visAt = 0;
  function glide(raw) {
    const now = performance.now(), d = Math.min(0.1, (now - visAt) / 1000); visAt = now; if (!on) { vis = null; return raw; } if (hold && raw < base) return vis = base;
    const e = ev[cur]; if (opt.wait && e && inRange(e)) raw = Math.min(raw, e.t + 0.11 * opt.speed); if (vis !== null) raw = raw < vis ? vis : Math.min(raw, vis + d * opt.speed * 2.5); return vis = raw;
  }
  (function draw() { requestAnimationFrame(draw); if (!song || app.tab() !== 'canciones' || !W) return; const c = ctx(), raw = on ? pos(c.currentTime - (c.outputLatency || 0)) : anchorS, p = glide(raw); g.clearRect(0, 0, W, H); opt.view === 'road' ? road(p) : tabs(p); bars(p); if (!opt.wait) tempoBar(); if (on && raw < base - 0.02) { const n = Math.ceil((base - raw) / beat(barAt(base))); g.fillStyle = '#1d2430'; g.font = '600 72px Lexend,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, W / 2, H * 0.4); } if (flash && performance.now() - flash.at > 1500) { flash = null; const e = ev[cur]; $('#feed').textContent = on && froze && e ? 'Te espero: ' + (e.n.length > 1 ? name(e) || 'acorde' : nm(e.n[0].m)) : ''; $('#feed').dataset.k = ''; } else if (!flash && on && froze && !$('#feed').textContent) flash = { at: 0 }; })();
  library();
  return { hear, stop, rec, touch, home() { askR?.(null); if (song) close(); }, leave() { stop(); }, enter() { if (song) { app.neckTo(Math.max(12, part.maxFret + 1)); app.tuning(part.tuning); layout(); next(); } else library(); }, get on() { return on; }, layout, _: { state: () => ({ on, froze, cur, n: ev.length, p: song && ctx() ? pos() : 0, hits: ev.map(e => e.hit), dt: ev.map(e => e.dt) }), opt, ev: () => ev, course: () => C && { k: C.k, n: C.T.length, T: C.T }, ctx, ear: () => app.ear.ready, vis: () => vis, anchor: () => ({ s: anchorS, c: anchorC }), miss: v => robotMiss = v, demo: () => play(true), prep: () => { prep = true; ui(); }, lv: setLv, grades: () => G4, parts: () => PT, skip: v => robotSkip = v, auto: autoL, count: v => { mine = v; } } };
};
