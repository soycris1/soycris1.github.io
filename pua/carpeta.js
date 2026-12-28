/* Púa: las canciones viven en una carpeta de la computadora. Carpeta/Canciones/<canción>/ : audio original, pistas en WAV y pua.json */
window.PuaDir = function (tx) {
  'use strict';
  const can = typeof window.showDirectoryPicker === 'function' && window.top === window, SR = 22050, NM = { guitar: 'Guitarra', vocals: 'Voz', drums: 'Batería', bass: 'Bajo' }, PRE = 'Pista - ';
  let root = null, name = '';
  const clean = s => (s || 'Canción').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 90) || 'Canción';
  const hash = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b instanceof Blob ? await b.arrayBuffer() : b)), x => x.toString(16).padStart(2, '0')).join('');
  async function init() { if (!can) return; try { const r = await tx('readonly', o => o.get('__dir'), 'audio'); if (r?.h) { root = r.h; name = r.h.name; } } catch {} }
  const state = async () => { if (!root) return 'none'; try { return await root.queryPermission({ mode: 'readwrite' }); } catch { return 'prompt'; } };
  // ask: solo desde un clic, el navegador lo exige
  async function ready(ask) { if (!root) return false; let s = await state(); if (s !== 'granted' && ask) try { s = await root.requestPermission({ mode: 'readwrite' }); } catch {} return s === 'granted'; }
  async function choose() { let h = await window.showDirectoryPicker({ id: 'pua', mode: 'readwrite', startIn: 'documents' }); if (!/^p[uú]a/i.test(h.name.normalize('NFC'))) for await (const d of h.values()) if (d.kind === 'directory' && /^p[uú]a$/i.test(d.name.normalize('NFC'))) { h = d; break; } if (h.name === 'Canciones') throw new Error('Elige la carpeta «Púa», no la de «Canciones» que está adentro'); let has = false; try { await h.getDirectoryHandle('Canciones'); has = true; } catch {} if (!has && !/^p[uú]a/i.test(h.name.normalize('NFC'))) throw new Error('Esa no parece ser tu carpeta «Púa». Está en Documentos'); root = h; name = h.name; await tx('readwrite', o => o.put({ id: '__dir', h }), 'audio'); }
  const songsDir = () => root.getDirectoryHandle('Canciones', { create: true });
  const put = async (d, n, data) => { const f = await d.getFileHandle(n, { create: true }), w = await f.createWritable(); try { await w.write(data); await w.close(); } catch (e) { try { await w.abort(); } catch {} throw e; } return f.getFile(); };
  function wav([L, R]) { const n = L.length, b = new ArrayBuffer(44 + n * 4), v = new DataView(b), t = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); t(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, n * 4, true); const a = new Int16Array(b, 44); for (let i = 0; i < n; i++) { a[2 * i] = L[i]; a[2 * i + 1] = R[i]; } return b; }
  function unwav(b) { const a = new Int16Array(b, 44), n = a.length >> 1, L = new Int16Array(n), R = new Int16Array(n); for (let i = 0; i < n; i++) { L[i] = a[2 * i]; R[i] = a[2 * i + 1]; } return [L, R]; }
  // si el audio ya está en la carpeta (el mismo archivo, aunque tenga otro nombre) se usa ese y no se duplica
  async function find(file, h) { const C = await songsDir(); for await (const d of C.values()) if (d.kind === 'directory') { for await (const f of d.values()) if (f.kind === 'file') { const x = await f.getFile(); if (x.size === file.size && await hash(x) === h) return { dir: d.name, audio: f.name }; } } return null; }
  const free = async (C, n, id) => { for (let k = 1; ; k++) { const x = k > 1 ? `${n} (${k})` : n; let d; try { d = await C.getDirectoryHandle(x); } catch { return x; } try { const j = JSON.parse(await (await (await d.getFileHandle('pua.json')).getFile()).text()); if (j.song.id === id) return x; } catch { return x; } } };
  const lean = s => { const { aud, dir, home, ...o } = s; return o; };
  /* guarda la canción completa, la vuelve a leer y solo entonces dice que quedó */
  async function store(s, aud) {
    const C = await songsDir(); let at = null, h = '';
    if (aud) { h = await hash(aud.file); at = await find(aud.file, h); if (at) { const d = await C.getDirectoryHandle(at.dir); let j = null; try { j = JSON.parse(await (await (await d.getFileHandle('pua.json')).getFile()).text()); } catch {} if (j && j.song.id !== s.id) at = null; } }
    const dn = at?.dir || s.home || await free(C, clean(s.title), s.id), d = await C.getDirectoryHandle(dn, { create: true }), m = { v: 1, song: lean(s) };
    if (aud) {
      m.audio = at?.audio || clean(aud.file.name || s.title + '.mp3'); if (!at) { const f = await put(d, m.audio, aud.file); if (f.size !== aud.file.size || await hash(f) !== h) throw new Error('La copia del audio no quedó igual'); }
      if (aud.stems) { m.stems = {}; for (const k in aud.stems) { const b = wav(aud.stems[k]), n = `${PRE}${NM[k] || k}.wav`, f = await put(d, n, b); if (f.size !== b.byteLength || await hash(f) !== await hash(b)) throw new Error('Una pista no quedó igual'); m.stems[k] = n; } }
    }
    const t = JSON.stringify(m), f = await put(d, 'pua.json', t); if (await f.text() !== t) throw new Error('Los datos no quedaron igual'); return dn;
  }
  async function sync(s, dn) { const d = await (await songsDir()).getDirectoryHandle(dn); let m = { v: 1 }; try { m = JSON.parse(await (await (await d.getFileHandle('pua.json')).getFile()).text()); } catch {} m.song = lean(s); await put(d, 'pua.json', JSON.stringify(m)); }
  async function audio(dn) { const d = await (await songsDir()).getDirectoryHandle(dn), m = JSON.parse(await (await (await d.getFileHandle('pua.json')).getFile()).text()); if (!m.audio) throw new Error('Falta el audio'); const file = await (await d.getFileHandle(m.audio)).getFile(); let stems = null; if (m.stems) { stems = {}; for (const k in m.stems) stems[k] = unwav(await (await (await d.getFileHandle(m.stems[k])).getFile()).arrayBuffer()); } return { file, stems }; }
  // quita lo que hizo Púa; el audio y las partituras de la persona se quedan
  async function drop(dn) { const C = await songsDir(), d = await C.getDirectoryHandle(dn); let m = {}; try { m = JSON.parse(await (await (await d.getFileHandle('pua.json')).getFile()).text()); } catch {} for (const n of [...Object.values(m.stems || {}), 'pua.json']) try { await d.removeEntry(n); } catch {} let left = 0; for await (const _ of d.values()) left++; if (!left) await C.removeEntry(dn); }
  async function list() { const o = []; for await (const d of (await songsDir()).values()) if (d.kind === 'directory') { let size = 0, m = null; for await (const f of d.values()) if (f.kind === 'file') { const x = await f.getFile(); size += x.size; if (f.name === 'pua.json') try { m = JSON.parse(await x.text()); } catch {} } o.push({ dir: d.name, size, song: m?.song, rec: !!m?.audio }); } return o; }
  // lo que hay en la carpeta y todavía no es una canción de Púa: una entrada por subcarpeta, o por archivo si está suelto
  const AU = /\.(mp3|wav|m4a|ogg|flac|aac)$/i, TB = /\.(gp|gp3|gp4|gp5|gpx|mid|midi|kar|xml|musicxml|mxl)$/i, ALT = /letra|lyric|karaoke|en vivo|\blive\b|epic|cover|instrumental/i, KIND = n => /\.gp/i.test(n) ? 0 : /xml$|mxl$/i.test(n) ? 1 : 2;
  const maker = o => async (dn, title, L) => { const a = L.filter(f => AU.test(f.name)).sort((x, y) => ALT.test(x.name) - ALT.test(y.name)), t = L.filter(f => TB.test(f.name)).sort((x, y) => KIND(x.name) - KIND(y.name) || ALT.test(x.name) - ALT.test(y.name)); if (a.length + t.length) o.push({ dir: dn, title, audio: a[0], tab: t[0], size: (await Promise.all(L.map(async f => (await f.getFile()).size))).reduce((p, q) => p + q, 0) }); };
  // navegadores sin acceso a carpetas: la persona la elige y solo se lee
  async function peek(list) { const o = [], mk = maker(o), G = new Map(); for (const f of list) { const p = f.webkitRelativePath.normalize('NFC').split('/'), i = p.lastIndexOf('Canciones'), q = i >= 0 ? p.slice(i + 1) : p.slice(1); if (f.name.startsWith('.') || f.name.normalize('NFC').startsWith(PRE) || q.length > 2 || q.some(x => x.startsWith('.'))) continue; const k = q.length === 2 ? q[0] : '/' + f.name; if (!G.has(k)) G.set(k, []); G.get(k).push({ name: f.name, getFile: async () => f }); } for (const [k, L] of G) await mk(k[0] === '/' ? null : k, k[0] === '/' ? k.slice(1).replace(/\.[^.]+$/, '') : k, L); return o.sort((a, b) => a.title.localeCompare(b.title, 'es')); }
  async function loose() {
    const C = await songsDir(), o = [], mk = maker(o);
    for await (const d of C.values()) { if (d.name.startsWith('.')) continue; if (d.kind === 'file') { await mk(null, d.name.replace(/\.[^.]+$/, ''), [d]); continue; } const L = []; let mine = false; for await (const f of d.values()) if (f.kind === 'file' && !f.name.startsWith('.')) { if (f.name === 'pua.json') mine = true; L.push(f); } if (!mine) await mk(d.name, d.name, L); }
    return o.sort((a, b) => a.title.localeCompare(b.title, 'es'));
  }
  const unloose = async n => { await (await songsDir()).removeEntry(n); };
  const prog = { async put(v) { await put(root, 'avance.json', JSON.stringify(v)); }, async get() { try { return JSON.parse(await (await (await root.getFileHandle('avance.json')).getFile()).text()); } catch { return null; } } };
  return { home: songsDir, where: async h => { const p = await root.resolve(h); return p && p[0] === 'Canciones' ? p : null; }, peek, loose, unloose, can, init, state, ready, choose, store, sync, audio, drop, list, prog, get name() { return name; }, get on() { return !!root; } };
};
