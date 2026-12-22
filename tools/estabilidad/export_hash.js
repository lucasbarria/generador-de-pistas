// ESTABILIDAD-LARGOS: identidad de la salida SIN ediciones. Carga un proyecto sintético corto, genera y exporta el ZIP en el
// navegador (sin selector de archivos) y devuelve el sha256 del ZIP y de cada archivo de adentro (JSZip, embebido en la página).
// Uso: flock /tmp/chrome.lock node tools/estabilidad/export_hash.js --html <index.html> --tipo mixto --km 1 --out res.json
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('./cdp');
const { proyecto } = require('./fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(__dirname, '..', '..');
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 1 }); if (o['sin-ediciones']) P.edits = [];
  const B = await abrir({ html: path.resolve(o.html), root: ROOT, terreno: P.estab_sintetico.terreno, log: console.log });
  let res = {};
  try {
    for (let t = 0; t < 120; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(1000); }
    const r = await evaluar(B.S, `(async () => {
      await loadProject(${JSON.stringify(P)}); await generate();
      try { window.showSaveFilePicker = undefined; } catch (e) {} try { EXPORT.hasFSAccess = () => false; } catch (e) {}
      await window.runExportZip({ reuseCheckpoint: false });
      const el = document.querySelector('#dl'), b = window.__lastZipBlob || await (await fetch(el.href)).blob();
      const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('');
      const z = await JSZip.loadAsync(b), arch = {};
      for (const nm of Object.keys(z.files).sort()) { if (z.files[nm].dir) continue; arch[nm] = (await hex(await z.files[nm].async('arraybuffer'))).slice(0, 16); }
      return { nombre: el.download, bytes: b.size, zip: await hex(await b.arrayBuffer()), archivos: arch, ediciones: S.edits.length };
    })()`, 3600000, B.ev.caidaP);
    res = { html: o.html, km: P.estab_sintetico.km, tipo: P.estab_sintetico.tipo, ...r, excepciones: B.ev.excepciones };
  } catch (e) { res = { error: String(e.stack || e) }; }
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res).slice(0, 400));
  await B.cerrar(); process.exit(0);
})();
