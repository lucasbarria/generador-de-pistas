// M8-C: vista previa liviana de un lomo en un tramo largo (Chrome, proyecto sintético de tools/m8/fixtures.js).
// Genera, crea una lomada y la arrastra (manija de altura, 12 movimientos, uno por cuadro) y tipea su altura; mide por movimiento
// el tiempo hasta ver el cambio en el visor (edApplyDrag + vista previa + cuadro dibujado y leído) y la consolidación al soltar.
// Uso: flock /tmp/chrome.lock node tools/m8c/previa.js --html index.html --km 4 [--out r.json]
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar } = require('../m8/cdp');
const { proyecto } = require('../m8/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(__dirname, '..', '..'), HTML = path.resolve(o.html || path.join(ROOT, 'index.html'));
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
const MEDIR = `(async () => {
  const cuadro = () => new Promise(r => requestAnimationFrame(() => r())), gl = PV.renderer.getContext(), px = new Uint8Array(4);
  const visto = () => { PV.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const e = S.edits.filter(q => q.kind === 'bump').pop(); edFocusEdit(e); edRefresh(); const g = ED.gz.find(q => q.type === 'up' && Math.abs(q.d - e.d) < 5); if (!g) throw new Error('sin manija');
  const lento = edLento(); if (!edStartDrag(g, '3d')) throw new Error('no arrancó'); const mov = [];
  for (let k = 1; k <= 12; k++) { const t = performance.now(); edApplyDrag(0.03 * k, false); const t1 = performance.now(); visto(); mov.push([+(t1 - t).toFixed(1), +(performance.now() - t).toFixed(1), +(EDPV.ms || 0).toFixed(1), EDPV.mallas ? EDPV.mallas.size : 0]); await cuadro(); }
  const h1 = e.h, t2 = performance.now(); edEndDrag(); await __M8.quieto(); const consol = performance.now() - t2;
  // tecleo: 4 cambios del número de la altura
  edFocusEdit(e); edPanel(); const inp = $('#vpParams').querySelector('input[data-k="h"]'); inp.dispatchEvent(new Event('focus')); const tec = [];
  for (let k = 1; k <= 4; k++) { const t = performance.now(); inp.value = String(+(h1 + 0.05 * k).toFixed(2)); inp.dispatchEvent(new Event('input')); visto(); tec.push(+(performance.now() - t).toFixed(1)); await new Promise(r => setTimeout(r, 80)); }
  const t3 = performance.now(); await __M8.quieto(); const consolT = performance.now() - t3;
  return { lento, msUltCuenta: Math.round(ED.rb.msUlt || 0), movimientos: mov, consolidacionMs: Math.round(consol), tecleoMs: tec, consolidacionTecleoMs: Math.round(consolT), previas: EDPV.n }; })()`;
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 4 }), res = { html: HTML, km: +o.km || 4 };
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 4096, log }); let code = 0;
  try {
    for (let t = 0; t < 120; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await new Promise(r => setTimeout(r, 1000)); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    const g = await evaluar(B.S, `(async()=>{await loadProject(${JSON.stringify(P)}); await generate(); await __M8.quieto(); return S.result.res.total;})()`, 1800000); log('generar', JSON.stringify(g.valor || g.error));
    for (const op of ['abrirEditor', 'seleccionar', 'lomoCrear', 'lomoAltura']) { const r = await evaluar(B.S, `__M8.op(${JSON.stringify(op)})`, 900000); log(op, r.ok ? r.valor.ms + ' ms' : r.error); }
    const m = await evaluar(B.S, MEDIR, 900000); res.previa = m.valor || m.error; log('previa', JSON.stringify(res.previa));
  } catch (e) { res.error = String(e.stack || e); code = 1; }
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); await B.cerrar(); process.exit(code);
})();
