/* Púa: lo primero que se ve. Qué es, cómo funciona, qué hace, y dos preguntas: cuánto has tocado y dónde guardar. */
window.PuaIntro = function (app) {
  'use strict';
  const el = document.createElement('div'), $ = s => el.querySelector(s), ic = app.ic, COL = app.COL; el.id = 'hola'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Welcome to Púa'); document.body.append(el);
  const PICK = '<svg width="26" height="28" viewBox="0 0 24 26" aria-hidden="true"><path d="M12 25C7 21 1 11 1 6 1 2.500 6 1 12 1s11 1.500 11 5c0 5-6 15-11 19z" fill="#dc1430"/><path d="M5 6c1-2 4-2.500 7-2.500" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round" opacity=".8"/></svg>';
  const STEPS = [
    ['Plug in your guitar', 'Use a cable and an audio interface, or play near your microphone. No guitar handy? Use the neck on screen.', `<svg viewBox="0 0 240 90" aria-hidden="true"><path d="M8 58c26 0 22-34 48-34s22 40 50 40h22" fill="none" stroke="#0d0d0d" stroke-width="5" stroke-linecap="round"/><rect x="126" y="52" width="30" height="24" rx="5" fill="#dc1430"/><path d="M156 59h14M156 69h14" stroke="#0d0d0d" stroke-width="5"/><rect x="176" y="40" width="56" height="48" rx="8" fill="none" stroke="#0d0d0d" stroke-width="5"/><path d="M190 64v0M204 54v20M218 60v8" stroke="#0d0d0d" stroke-width="5" stroke-linecap="round"/></svg>`],
    ['Choose what to play', 'A lesson, or your own song: MP3, Guitar Pro or MIDI. Púa gets it ready, splits it into parts and gives it four levels.', `<svg viewBox="0 0 240 90" aria-hidden="true">${[['#0d0d0d', 14, 62], ['#ffcb05', 34, 90], ['#dc1430', 54, 40], ['#0d0d0d', 74, 70]].map(([c, y, w], k) => `<path d="M4 ${y}h232" stroke="#e2e2de" stroke-width="2"/>${[0, 1, 2].map(i => `<rect x="${6 + i * 78 + k * 7}" y="${y - 6}" width="${Math.min(66, w - i * 9)}" height="12" rx="3" fill="${c}"/>`).join('')}`).join('')}</svg>`],
    ['Play and get feedback', 'Notes come down toward the neck. Púa listens, waits for the right one and tells you what to adjust.', `<svg viewBox="0 0 240 90" aria-hidden="true"><rect x="4" y="14" width="232" height="62" fill="#ecc68e"/>${[62, 120, 178].map(x => `<path d="M${x} 14v62" stroke="#8a8a86" stroke-width="3"/>`).join('')}${[26, 45, 64].map(y => `<path d="M4 ${y}h232" stroke="#6b6b66" stroke-width="2.500"/>`).join('')}<circle cx="149" cy="45" r="15" fill="#128a50"/><path d="M142 45l5 6 9-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`]];
  const FEAT = [
    ['It really listens', 'It can tell notes, strings, chords and bends apart. Sloppy or muted ones don\'t count.'],
    ['Waits for me', 'The song pauses until you hit the note. No rush, no getting lost.'],
    ['Four levels', 'Easy, Medium, Hard and Pro, always on the same frets: moving up just adds notes.'],
    ['Practice in parts', 'Loop the bit you can\'t get, slow it down, and watch each part improve.'],
    ['Splits the instruments', 'It pulls guitar, vocals, bass and drums out of an MP3. Turn the original guitar down and take its place.'],
    ['Tabs over the recording', 'Add a Guitar Pro or MIDI file and Púa lines it up with the song.'],
    ['Lessons from zero', `${app.lessons} lessons, from your first string to your first blues solo, with a band.`],
    ['Sounds like an amp', 'Clean, blues, rock and metal, with nothing else to buy.'],
    ['Tuner, notes and chords', 'For warming up or checking something in a minute.'],
    ['What\'s yours stays yours', 'No account. Your songs never leave your computer.']];
  let done = null, raf = 0, ret = null;
  const close = () => { cancelAnimationFrame(raf); el.hidden = true; document.body.classList.remove('hola'); ret?.focus?.(); };
  const show = html => { cancelAnimationFrame(raf); if (el.hidden) ret = document.activeElement; el.innerHTML = html; el.hidden = false; el.scrollTop = 0; document.body.classList.add('hola'); };
  const top = x => `<header><span class="lg0">${PICK}Púa</span><span class="row">${app.langUrl ? `<a class="lang" href="${app.langUrl}" hreflang="es" lang="es">Español</a>` : ''}${x ? `<button data-h="x">${ic('x')}Close</button>` : ''}</span></header>`;

  /* la autopista de muestra: un riff propio que baja solo */
  function demo() {
    const c = $('canvas'), g = c.getContext('2d'), R = [[0, 5, 3], [.5, 5, 3], [1, 4, 5], [1.5, 3, 5], [2, 4, 5], [2.5, 5, 3], [3, 6, 5], [3.5, 5, 3], [4, 3, 5], [4.5, 2, 6], [5, 2, 8], [5.5, 2, 6], [6, 3, 5], [6.5, 4, 5], [7, 5, 3], [7.5, 4, 3]], L = 8, still = matchMedia('(prefers-reduced-motion:reduce)').matches, t0 = performance.now();
    const draw = now => {
      const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), W = r.width, H = r.height; if (!W) return; if (c.width !== Math.round(W * d)) { c.width = W * d; c.height = H * d; } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
      const t = still ? 1.2 : (now - t0) / 1000 * .95, yb = H - 58, yt = 24, k = z => 1 / (1 + 2.6 * z), km = k(1), Y = z => yt + (yb - yt) * (k(z) - km) / (1 - km), cx = W / 2, X = (f, z) => cx + (((f - 2) / 7) * W * .94 - W * .47) * (.34 + .66 * (k(z) - km) / (1 - km));
      g.fillStyle = '#1b1b1b'; g.beginPath(); g.moveTo(X(2, 1), yt); g.lineTo(X(9, 1), yt); g.lineTo(X(9, 0), yb); g.lineTo(X(2, 0), yb); g.fill(); g.strokeStyle = '#ffffff1c'; g.lineWidth = 1; for (let f = 2; f <= 9; f++) { g.beginPath(); g.moveTo(X(f, 1), yt); g.lineTo(X(f, 0), yb); g.stroke(); }
      const N = []; for (let q = 0; q < 2; q++) for (const [b, s, f] of R) { const z = (b + q * L - t % L) / 4.4; if (z > -.09 && z < 1) N.push([z, s, f]); } N.sort((a, b) => b[0] - a[0]);
      for (const [z, s, f] of N) { const u = (k(Math.max(0, z)) - km) / (1 - km), w = (18 + 46 * u), x = (X(f - 1, Math.max(0, z)) + X(f, Math.max(0, z))) / 2, y = Y(Math.max(0, z)); if (z < 0) { const a = 1 + z / .09; g.globalAlpha = a; g.strokeStyle = '#3ddc84'; g.lineWidth = 4; g.beginPath(); g.arc(x, yb, 26 + 34 * (1 - a), 0, 7); g.stroke(); g.globalAlpha = 1; continue; } g.globalAlpha = Math.min(1, (1 - z) * 5); g.fillStyle = COL[s - 1]; g.beginPath(); g.roundRect(x - w / 2, y - w * .34, w, w * .68, w * .14); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1 + 2 * u; g.stroke(); g.fillStyle = s === 2 || s === 3 ? '#0d0d0d' : '#fff'; g.font = `750 ${w * .46}px Archivo,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f, x, y + 1); g.globalAlpha = 1; }
      g.strokeStyle = '#ff2b46'; g.lineWidth = 4; g.shadowColor = '#ff2b46'; g.shadowBlur = 14; g.beginPath(); g.moveTo(X(2, 0), yb); g.lineTo(X(9, 0), yb); g.stroke(); g.shadowBlur = 0; g.fillStyle = '#9a9a94'; g.font = '500 14px Archivo,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (const f of [3, 5, 7, 9]) g.fillText(f, (X(f - 1, 0) + X(f, 0)) / 2, yb + 34);
      if (!still) raf = requestAnimationFrame(draw);
    }; raf = requestAnimationFrame(draw);
  }

  function welcome(known) {
    show(`${top(known)}<section class="h1"><div><h2>Learn guitar by playing songs</h2><p>Púa listens to your guitar and tells you, note by note, how you're doing. It runs in your browser, nothing to install.</p><div class="row"><button class="main lg" data-h="go">${ic('play')}${known ? 'Go to Púa' : 'Start'}</button><button class="lg gh" data-h="how">How it works</button></div></div><canvas role="img" aria-label="Notes travel down the highway to the red line, where you play them"></canvas></section>
      <section class="h2" id="hhow"><h3>How it works</h3><ol>${STEPS.map(([t, p, s]) => `<li>${s}<h4>${t}</h4><p>${p}</p></li>`).join('')}</ol></section>
      <section class="h3"><h3>Everything it does</h3><dl>${FEAT.map(([t, p]) => `<div><dt>${t}</dt><dd>${p}</dd></div>`).join('')}</dl></section>
      <section class="h4"><div><h3>${known ? 'Pick up where you left off' : 'Your first song takes less than a minute'}</h3><p>Works best in Chrome, on a computer, with headphones.</p></div><button class="main lg" data-h="go">${ic('play')}${known ? 'Go to Púa' : 'Start'}</button></section>`);
    demo(); el.focus({ preventScroll: true });
  }
  const level = () => { show(`${top()}<section class="q"><h2>How much have you played?</h2><p>So you start in the right place. It's not a test.</p><div class="who"><button data-who="nuevo"><b>I've never played</b><span>Start with how to hold your first note.</span></button><button data-who="medio"><b>I know a few chords</b><span>Start with rhythm and chord changes.</span></button><button data-who="toco"><b>I already play</b><span>Go straight to your songs and solos.</span></button></div></section>`); $('.who button').focus(); };
  const where = () => { show(`${top()}<section class="q"><h2>Where should I save your songs?</h2><p>Your progress too. You can change this later in Settings.</p><div class="who two"><button data-w="dir" ${app.canDir ? '' : 'disabled'}><b>In a folder on my computer</b><span>${app.canDir ? 'You choose which one. You can see it, move it and back it up.' : 'This browser doesn\'t allow it. Open Púa in Chrome if you want this.'}</span></button><button data-w="web"><b>In this browser</b><span>Nothing to set up. If you clear your browser data, they're gone.</span></button></div><p id="hw" role="status"></p></section>`); $('.who button:not(:disabled)').focus(); };
  const finish = () => { close(); app.start(); };
  const next = () => !app.who() ? level() : app.asks() ? where() : finish();
  el.addEventListener('click', async e => {
    const h = e.target.closest('[data-h]')?.dataset.h, w = e.target.closest('[data-who]'), d = e.target.closest('[data-w]');
    if (h === 'x') return close(); if (h === 'how') return $('#hhow').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); if (h === 'go') return app.who() && !app.asks() ? close() : next();
    if (w) { app.setWho(w.dataset.who); return next(); }
    if (d && d.dataset.w === 'web') { app.setWhere('web'); return finish(); }
    if (d) { d.disabled = true; const ok = await app.useDir(t => { $('#hw').textContent = t; }); d.disabled = false; if (ok) { app.setWhere('dir'); finish(); } }
  });
  // mientras está abierta, el teclado es suyo
  addEventListener('keydown', e => { if (el.hidden) return; e.stopPropagation(); if (e.key === 'Escape' && $('[data-h="x"]')) close(); }, true);
  return { welcome, first() { if (!app.who()) welcome(false); else if (app.asks()) where(); }, get on() { return !el.hidden; } };
};
