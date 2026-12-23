// UX M3, paso 0: reproduce A PROPÓSITO la intermitencia de «pack/entorno B». Las texturas de la biblioteca (assets/biblioteca) se cargan
// solas al abrir la página; acá se demoran (--demora ms) para que lleguen antes o después de las del preset, y se compara la huella de TEX
// (lo que va a la vista 3D y al KN5) de dos generaciones seguidas de la misma página.
// Uso: flock /tmp/chrome.lock node tools/ux_m3/carrera_texturas.js --html index.html --root carpeta-con-texturas [--demora 0] [--espera 0] --out a.json
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp'), { proyecto } = require('../m8/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const HUELLA = `(async () => { const h = {}; for (const k of Object.keys(TEX).sort()) { const c = TEX[k]; if (!c || typeof c.getContext !== 'function' || !c.width || !c.height) continue; const x = c.getContext('2d'); if (!x) continue;
  h[k] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', x.getImageData(0, 0, c.width, c.height).data.buffer.slice(0)))].slice(0, 8).map(q => q.toString(16).padStart(2, '0')).join(''); } return { h, suelo: window.__suelo || null, t: Math.round(performance.now()) }; })()`;
(async () => {
  const P = proyecto({ tipo: 'recto', km: 0.3 }); P.inputs.surface = 'gravel';
  const B = await abrir({ html: path.resolve(o.html), root: path.resolve(o.root), terreno: P.estab_sintetico.terreno, heapMB: 3000 });
  // la demora se pone sobre Image.src antes de que cargue la app; el instante en que termina cada textura queda en __suelo
  await B.S('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { window.__suelo = []; const D = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'), ms = ${+o.demora || 0};
    Object.defineProperty(HTMLImageElement.prototype, 'src', { ...D, set(v) { if (/biblioteca|claude_v1/.test(String(v))) { this.addEventListener('load', () => window.__suelo.push([String(v).split('/').pop(), Math.round(performance.now())])); if (ms) { setTimeout(() => D.set.call(this, v), ms); return; } } D.set.call(this, v); } }); })();` });
  await B.S('Page.reload'); await sleep(1500);
  const ev = async js => { const r = await evaluar(B.S, js, 900000, B.ev.caidaP); if (!r.ok) throw new Error(r.error || 'colgado'); return r.valor; }, R = [];
  try { for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject === "function"', 5000); if (r.ok && r.valor) break; await sleep(500); }
    await sleep(+o.espera || 0); // --espera ms: el proyecto se abre con la página ya cargada (el caso normal de un usuario)
    for (let i = 0; i < 2; i++) { const t0 = await ev(`(async()=>{const t=Math.round(performance.now()); await loadProject(${JSON.stringify(P)}); await generate(); return t;})()`); R.push({ t0, ...(await ev(HUELLA)) }); await ev('PACK.refrescar(), 1'); }
    const ks = [...new Set([...Object.keys(R[0].h), ...Object.keys(R[1].h)])], dif = ks.filter(k => R[0].h[k] !== R[1].h[k]);
    console.log('empieza a generar', R[0].t0, 'ms; termina', R[0].t, 'ms; texturas de la biblioteca:', JSON.stringify(R[1].suelo)); console.log(dif.length ? 'DISTINTAS: ' + dif.join(', ') : `iguales (${ks.length})`);
    if (o.out) fs.writeFileSync(o.out, JSON.stringify({ demora: +o.demora || 0, dif, R }, null, 1));
  } catch (e) { console.log('ERROR', e.stack); process.exitCode = 1; }
  await B.cerrar(); process.exit();
})();
