// prepara los sonidos de la banda sin trabar la pantalla
importScripts('engine.js?v=12', 'amp.js?v=12');
onmessage = e => { for (const j of e.data) { const y = PuaAmp.render(j, Pua); postMessage({ k: j.k, y }, [y.buffer]); } };
