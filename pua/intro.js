/* Púa: lo primero que se ve. Qué es, cómo funciona, qué hace, y dos preguntas: cuánto has tocado y dónde guardar. */
window.PuaIntro = function (app) {
  'use strict';
  const el = document.createElement('div'), $ = s => el.querySelector(s), ic = app.ic, COL = app.COL; el.id = 'hola'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Bienvenida a Púa'); document.body.append(el);
  const PICK = '<svg width="26" height="28" viewBox="0 0 24 26" aria-hidden="true"><path d="M12 25C7 21 1 11 1 6 1 2.500 6 1 12 1s11 1.500 11 5c0 5-6 15-11 19z" fill="#dc1430"/><path d="M5 6c1-2 4-2.500 7-2.500" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round" opacity=".8"/></svg>';
  const STEPS = [
    ['Conecta tu guitarra', 'Con cable y una interfaz de audio, o acercándola al micrófono. ¿No la tienes a la mano? Usa el mástil de la pantalla.', `<svg viewBox="0 0 240 90" aria-hidden="true"><path d="M8 58c26 0 22-34 48-34s22 40 50 40h22" fill="none" stroke="#0d0d0d" stroke-width="5" stroke-linecap="round"/><rect x="126" y="52" width="30" height="24" rx="5" fill="#dc1430"/><path d="M156 59h14M156 69h14" stroke="#0d0d0d" stroke-width="5"/><rect x="176" y="40" width="56" height="48" rx="8" fill="none" stroke="#0d0d0d" stroke-width="5"/><path d="M190 64v0M204 54v20M218 60v8" stroke="#0d0d0d" stroke-width="5" stroke-linecap="round"/></svg>`],
    ['Elige qué tocar', 'Una lección, o tu propia canción: MP3, Guitar Pro o MIDI. Púa la prepara, la parte en pedazos y le pone cuatro niveles.', `<svg viewBox="0 0 240 90" aria-hidden="true">${[['#0d0d0d', 14, 62], ['#ffcb05', 34, 90], ['#dc1430', 54, 40], ['#0d0d0d', 74, 70]].map(([c, y, w], k) => `<path d="M4 ${y}h232" stroke="#e2e2de" stroke-width="2"/>${[0, 1, 2].map(i => `<rect x="${6 + i * 78 + k * 7}" y="${y - 6}" width="${Math.min(66, w - i * 9)}" height="12" rx="3" fill="${c}"/>`).join('')}`).join('')}</svg>`],
    ['Toca y te corrige', 'Las notas bajan hacia el mástil. Púa te oye, espera a que des la correcta y te dice qué ajustar.', `<svg viewBox="0 0 240 90" aria-hidden="true"><rect x="4" y="14" width="232" height="62" fill="#ecc68e"/>${[62, 120, 178].map(x => `<path d="M${x} 14v62" stroke="#8a8a86" stroke-width="3"/>`).join('')}${[26, 45, 64].map(y => `<path d="M4 ${y}h232" stroke="#6b6b66" stroke-width="2.500"/>`).join('')}<circle cx="149" cy="45" r="15" fill="#128a50"/><path d="M142 45l5 6 9-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`]];
  const FEAT = [
    ['Te oye de verdad', 'Distingue nota, cuerda, acorde y bends. Lo mal puesto o apagado no cuenta.'],
    ['Me espera', 'La canción se detiene hasta que das la nota. Sin prisa y sin perderte.'],
    ['Cuatro niveles', 'Fácil, Medio, Difícil y Pro, siempre en los mismos trastes: al subir solo agregas notas.'],
    ['Practica por partes', 'Repite el pedazo que no sale, más lento, y mira cómo avanza cada uno.'],
    ['Separa los instrumentos', 'De un MP3 saca guitarra, voz, bajo y batería. Baja la guitarra original y toca tú.'],
    ['Partitura sobre la rola', 'Agrega un Guitar Pro o MIDI y Púa lo acomoda con la grabación.'],
    ['Lecciones desde cero', `${app.lessons} lecciones, de la primera cuerda a tu primer solo de blues, con banda.`],
    ['Suena a amplificador', 'Limpio, blues, rock y metal, sin comprar nada más.'],
    ['Afinador, notas y acordes', 'Para calentar o resolver una duda en un minuto.'],
    ['Lo tuyo se queda contigo', 'Sin cuenta. Tus canciones no salen de tu computadora.']];
  let done = null, raf = 0, ret = null;
  const close = () => { cancelAnimationFrame(raf); el.hidden = true; document.body.classList.remove('hola'); ret?.focus?.(); };
  const show = html => { cancelAnimationFrame(raf); if (el.hidden) ret = document.activeElement; el.innerHTML = html; el.hidden = false; el.scrollTop = 0; document.body.classList.add('hola'); };
  const top = x => `<header><span class="lg0">${PICK}Púa</span><span class="row">${app.langUrl ? `<a class="lang" href="${app.langUrl}" hreflang="en" lang="en">English</a>` : ''}${x ? `<button data-h="x">${ic('x')}Cerrar</button>` : ''}</span></header>`;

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
    show(`${top(known)}<section class="h1"><div><h2>Aprende guitarra tocando canciones</h2><p>Púa escucha tu guitarra y te dice, nota por nota, si vas bien. Funciona en el navegador, sin instalar nada.</p><div class="row"><button class="main lg" data-h="go">${ic('play')}${known ? 'Ir a Púa' : 'Empezar'}</button><button class="lg gh" data-h="how">Cómo funciona</button></div></div><canvas role="img" aria-label="Las notas bajan por la pista hasta la línea roja, donde se tocan"></canvas></section>
      <section class="h2" id="hhow"><h3>Cómo funciona</h3><ol>${STEPS.map(([t, p, s]) => `<li>${s}<h4>${t}</h4><p>${p}</p></li>`).join('')}</ol></section>
      <section class="h3"><h3>Todo lo que hace</h3><dl>${FEAT.map(([t, p]) => `<div><dt>${t}</dt><dd>${p}</dd></div>`).join('')}</dl></section>
      <section class="h4"><div><h3>${known ? 'Sigue donde te quedaste' : 'Tu primera rola dura menos de un minuto'}</h3><p>Va mejor en Chrome, en una computadora y con audífonos.</p></div><button class="main lg" data-h="go">${ic('play')}${known ? 'Ir a Púa' : 'Empezar'}</button></section>`);
    demo(); el.focus({ preventScroll: true });
  }
  const level = () => { show(`${top()}<section class="q"><h2>¿Qué tanto has tocado?</h2><p>Para empezar en el lugar correcto. No es un examen.</p><div class="who"><button data-who="nuevo"><b>Nunca he tocado</b><span>Empiezas desde cómo sostener la primera nota.</span></button><button data-who="medio"><b>Me sé algunos acordes</b><span>Empiezas con ritmo y cambios de acorde.</span></button><button data-who="toco"><b>Ya toco</b><span>Vas directo a tus canciones y a los solos.</span></button></div></section>`); $('.who button').focus(); };
  const where = () => { show(`${top()}<section class="q"><h2>¿Dónde guardo tus canciones?</h2><p>También tu avance. Lo puedes cambiar después en Ajustes.</p><div class="who two"><button data-w="dir" ${app.canDir ? '' : 'disabled'}><b>En una carpeta de mi computadora</b><span>${app.canDir ? 'Tú eliges cuál. Puedes verla, moverla y respaldarla.' : 'Este navegador no lo permite. Abre Púa en Chrome si la quieres así.'}</span></button><button data-w="web"><b>En este navegador</b><span>No tienes que hacer nada. Si borras los datos del navegador, se pierden.</span></button></div><p id="hw" role="status"></p></section>`); $('.who button:not(:disabled)').focus(); };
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
