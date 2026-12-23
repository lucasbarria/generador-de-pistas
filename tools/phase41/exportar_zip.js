// PHASE41-B: genera un proyecto en la página real (Chrome headless) y guarda el ZIP exportado COMPLETO (KN5, surfaces.ini, charcos.lua, sfx…)
// para auditarlo sin AC. NO es una prueba de manejo. En la nube, siempre con flock /tmp/chrome.lock.
//   node tools/phase41/exportar_zip.js --html index.html --out carpeta [--proyecto x.pista.json | --recorrido muestrario] [--caso nuevo|guardado|viejo2] (guardado = de hoy, antes de PHASE41-B: sin «fisica: 2»)
//        [--inputs '{"agua_clima":"lluvia"}'] [--placed '[…]'] [--ediciones '[…]'] [--heap 5000]
'use strict';
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..', '..');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp.js');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
(async () => {
  const P = o.proyecto ? JSON.parse(fs.readFileSync(o.proyecto, 'utf8')) : require('../ux_m9b/recorridos.js').proyectoDe(o.recorrido || 'muestrario');
  if (!o.proyecto) Object.assign(P, { schema: 2, arquitectura: 2, semillaArboles: 1, ladosIndep: 1, patrones: 2, ediciones: 2 }, o.caso === 'viejo2' ? {} : o.caso === 'guardado' ? { camino: 2 } : { camino: 2, fisica: 2, relieve: 2 });
  if (o.inputs) Object.assign(P.inputs, JSON.parse(o.inputs)); if (o.ediciones) P.edits = JSON.parse(o.ediciones); if (o.placed) P.placed = JSON.parse(o.placed);
  const terreno = (P.estab_sintetico && P.estab_sintetico.terreno) || { amp: 12, onda: 600 }, out = path.resolve(o.out); fs.mkdirSync(out, { recursive: true });
  const B = await abrir({ html: path.resolve(o.html || path.join(ROOT, 'index.html')), root: ROOT, terreno, heapMB: +o.heap || 3500 });
  const ev = async (js, tope = 1800000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); if (!r.ok) throw new Error((r.error || 'colgado') + ' en ' + js.slice(0, 120)); return r.valor; };
  let cod = 0; const t0 = Date.now(), seg = () => Math.round((Date.now() - t0) / 1000) + ' s';
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await ev(`await loadProject(${JSON.stringify(P)}); await generate(); return true;`); console.log('generado', seg());
    fs.writeFileSync(path.join(out, 'guardado.pista.json'), await ev(`return JSON.stringify(projectState());`));
    fs.writeFileSync(path.join(out, 'eje.json'), await ev(`const r = S.result.res; return JSON.stringify({ C: r.C, T: r.T, dist: r.dist, W: r.W, SL: r.SL, hs: r.hs, SURF: r.SURF, POZOS: RELIEF.POZOS || [], charcos: S.result.charcos || [], stats: r.stats || null });`));
    const n = await ev(`try { window.showSaveFilePicker = undefined; } catch (e) {} try { EXPORT.hasFSAccess = () => false; } catch (e) {}
      await window.runExportZip({ reuseCheckpoint: false }); const el = document.querySelector('#dl'), b = window.__lastZipBlob || await (await fetch(el.href)).blob(); window.__zb = b; return b.size;`); console.log('zip', n, seg());
    const F = fs.openSync(path.join(out, 'pista.zip'), 'w');
    for (let p = 0; p < n; p += 6e6) fs.writeSync(F, Buffer.from(await ev(`const q = new Uint8Array(await __zb.slice(${p}, ${p + 6e6}).arrayBuffer()); let s = ''; for (let i = 0; i < q.length; i += 32768) s += String.fromCharCode.apply(null, q.subarray(i, i + 32768)); return btoa(s);`), 'base64'));
    fs.closeSync(F); console.log('guardado', seg());
  } catch (e) { console.error(String(e.stack || e)); cod = 1; }
  if (B.ev.excepciones && B.ev.excepciones.length) console.log('excepciones', JSON.stringify(B.ev.excepciones).slice(0, 600));
  await B.cerrar(); process.exit(cod);
})();
