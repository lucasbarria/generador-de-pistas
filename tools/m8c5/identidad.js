// M8-C5 (21/12/2026): huella de la salida del editor para comparar DOS compilaciones (antes / después de una optimización).
// Abre la app en Chrome (proyecto sintético de tools/estabilidad/fixtures.js, estepa al sur de Río Grande, nunca Parque Nacional), genera,
// hace las ediciones del banco (mismo camino que la interfaz: tools/estabilidad/driver_pagina.js) y después de cada una guarda el sha256 de:
// cada textura del camino y de los costados (lienzos rs_*, mk_* con su __raw, sb_*), las mallas del modelo (nombre, material, vértices,
// caras, uv, en orden) y el terreno. Dos corridas con la misma huella = la misma salida, byte a byte.
// Uso: flock /tmp/chrome.lock node tools/m8c5/identidad.js --html A.html [--root carpeta-con-texturas] --km 1 --arq 2 [--regenerar 2] [--pack] [--material full] --out a.json
//      node tools/m8c5/identidad.js --comparar a.json b.json
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp');
const { proyecto } = require('../estabilidad/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
if (o.comparar) {
  const A = JSON.parse(fs.readFileSync(o.comparar, 'utf8')), B = JSON.parse(fs.readFileSync(a[a.indexOf('--comparar') + 2], 'utf8')); let dif = 0, n = 0;
  for (let i = 0; i < Math.max(A.pasos.length, B.pasos.length); i++) { const p = A.pasos[i] || {}, q = B.pasos[i] || {}; const ks = new Set([...Object.keys(p.h || {}), ...Object.keys(q.h || {})]);
    const d = [...ks].filter(k => (p.h || {})[k] !== (q.h || {})[k]); n += ks.size; dif += d.length; console.log(p.op || q.op, d.length ? 'DISTINTO: ' + d.slice(0, 12).join(', ') + (d.length > 12 ? ` (+${d.length - 12})` : '') : `igual (${ks.size} huellas)`); }
  console.log(dif ? `RESULTADO: ${dif} de ${n} huellas distintas` : `RESULTADO: idéntico (${n} huellas)`); process.exit(dif ? 1 : 0);
}
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), OPS = (o.ops || 'abrirEditor,seleccionarCurva,moverPunto,radio,ancho,peralte,superficie,cuneta,deshacer,rehacer').split(',');
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
const HUELLA = `(async () => {
  const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16), h = {};
  for (const k of Object.keys(TEX).filter(k => /^(rs_|mk_|sb_)/.test(k) || (window.__huellaTC && /^tc_/.test(k))).sort()) { const c = TEX[k]; if (!c || !c.getContext) continue;
    h['tex:' + k] = await hex(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer.slice(0)); if (c.__raw) h['raw:' + k] = await hex(c.__raw.buffer.slice(0)); if (c.__east != null) h['east:' + k] = String(c.__east); }
  const R = S.result; let F = [], txt = [];
  const vuelca = async (nom, L) => { F = []; txt = []; for (const m of L) { txt.push(m.name + '|' + m.mat + '|' + m.v.length + '|' + m.f.length); for (const v of m.v) F.push(v[0], v[1], v[2]); for (const f of m.f) F.push(...f); if (m.uv) for (const u of m.uv) F.push(u[0], u[1]); }
    h[nom] = await hex(Float64Array.from(F).buffer); h[nom + ':nombres'] = await hex(new TextEncoder().encode(txt.join('\\n')).buffer); };
  await vuelca('mallas:camino', R.meshes.filter(m => m.route)); await vuelca('mallas:resto', R.meshes.filter(m => !m.route));
  if (window.__huellaTC) h['terrMap'] = String(!!S.terrMap);
  if (R.ter && R.ter.H) h['terreno'] = await hex(Float64Array.from(R.ter.H).buffer);
  h['eje'] = await hex(Float64Array.from([].concat(...R.res.C, R.res.hs ? [...R.res.hs] : [])).buffer);
  return h; })()`;
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 1 }); if (+o.arq === 2) P.arquitectura = 2;
  if (o.material) P.exportMaterial = o.material; // M8-C6: --material full (proyectos viejos): con el pack, terreno por sectores y sideToTerrain
  const B = await abrir({ html: path.resolve(o.html), root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 4096, log });
  const res = { html: o.html, km: +o.km || 1, arq: +o.arq || 1, pasos: [] };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(__dirname, '..', 'estabilidad', 'driver_pagina.js'), 'utf8'), 30000);
    // --regenerar N: genera N veces seguidas en la misma página (la huella es la de la última): para comparar con la primera generación
    // M8-C6: --pack prende el pack sintético (tools/m8c6/pack_sintetico.js) antes de generar; la huella suma las texturas del terreno tc_
    if (o.pack) { await evaluar(B.S, 'window.__huellaTC = true', 5000); const r = await evaluar(B.S, require('../m8c6/pack_sintetico.js'), 30000); if (!r.ok) throw new Error('pack: ' + r.error); log('pack', JSON.stringify(r.valor)); res.pack = true; }
    let g = null; for (let vez = 0; vez < Math.max(1, +o.regenerar || 1); vez++) g = await evaluar(B.S, `(async()=>{const t=performance.now(); await loadProject(${JSON.stringify(P)}); await generate(); await __EB.quieto(); return Math.round(performance.now()-t);})()`, 3600000, B.ev.caidaP);
    log('generar', JSON.stringify(g).slice(0, 200)); const h0 = await evaluar(B.S, HUELLA, 600000); if (!h0.ok) throw new Error('huella: ' + h0.error); res.pasos.push({ op: 'generar', ms: g.valor, h: h0.valor });
    for (const op of OPS) { const r = await evaluar(B.S, `__EB.op(${JSON.stringify(op)})`, 1800000, B.ev.caidaP); if (!r.ok) throw new Error(op + ': ' + r.error);
      const h = await evaluar(B.S, HUELLA, 600000); if (!h.ok) throw new Error('huella: ' + h.error); res.pasos.push({ op, ms: r.valor.ms, h: h.valor }); log(op, r.valor.ms + ' ms', Object.keys(h.valor || {}).length + ' huellas'); }
    res.excepciones = B.ev.excepciones;
  } catch (e) { res.error = String(e.stack || e); log('ERROR', res.error); }
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1));
  await B.cerrar(); process.exit(res.error ? 1 : 0);
})();
