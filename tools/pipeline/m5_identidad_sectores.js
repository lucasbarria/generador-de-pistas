// M5-I2: arma la expresión para `chrome_export.js --eval` que, en la página ya generada, controla:
//   1) el KN5 único con el código nuevo es IDÉNTICO (sha256) al del código de antes (buildKN5/kn5Piezas de <commit>, inyectados);
//   2) exporta por sectores (Core.planSectores, largo dado) y sube al servidor local el KN5 único, el principal y los de sector
//      para compararlos en disco (tools/m5_comparar_sectores.py).
// Uso: node tools/pipeline/m5_identidad_sectores.js --commit ec3ef35 --largo 1200 --out /tmp/x.js
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1];
const ROOT = path.join(__dirname, '..', '..');
const viejo = execSync(`git show ${o.commit || 'ec3ef35'}:src/app.js`, { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
function fuente(src, nombre) {
  const m = new RegExp('^(async )?function\\*? ' + nombre + '\\(', 'm').exec(src); if (!m) throw new Error('no está ' + nombre);
  let d = 0; for (let j = src.indexOf('{', m.index); j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) return src.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const vb = fuente(viejo, 'buildKN5').replace('async function buildKN5(', 'async function buildKN5_viejo(').replace(/kn5Piezas\(/g, 'kn5Piezas_viejo(');
const vp = fuente(viejo, 'kn5Piezas').replace('function* kn5Piezas(', 'function* kn5Piezas_viejo(');
const pagina = `(async () => {
  ${vp}
  ${vb}
  const R = S.result, slug = slugify(R.o.name), t = {};
  const post = async (name, b) => { const CH = 24 << 20; for (let off = 0; off < b.size || off === 0; off += CH) { const fin = off + CH >= b.size ? 1 : 0;
    await fetch('http://127.0.0.1:__PUERTO__/__zip?name=' + encodeURIComponent(name) + '&off=' + off + '&fin=' + fin, { method: 'POST', body: b.slice(off, off + CH) }); if (fin) break; } };
  const mem = () => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null;
  let t0 = performance.now();
  // de a un KN5 vivo por vez (la nube tiene 7 GB: con el único, el viejo y los sectores a la vez la página se caía).
  // modo 'sectores': solo los sectores (para comparar con el único de otra corrida con las MISMAS entradas: prueba también el determinismo)
  const MODO = '${o.modo || 'ambos'}';
  let shaA = null, shaB = null, bytesA = null, bytesB = null, bytesM = null, M = null;
  const SEC = { plan: Core.planSectores(R.res.C, R.res.dist, { largo: ${+o.largo || 1200} }), onKN5: async (k, nombre, blob) => { await post(nombre, blob); } };
  if (MODO !== 'sectores') {
  let A = await buildKN5(R, slug, false, { noEmpties: true }); t.unico_s = (performance.now() - t0) / 1000; shaA = await EXPORT.sha256(A); bytesA = A.size;
  await post(slug + '_unico.kn5', A); A = null;
  t0 = performance.now(); let B = await buildKN5_viejo(R, slug, false, { noEmpties: true }); t.viejo_s = (performance.now() - t0) / 1000; shaB = await EXPORT.sha256(B); bytesB = B.size; B = null;
  await new Promise(r => setTimeout(r, 3000)); }
  if (MODO !== 'identidad') {
  t0 = performance.now(); M = await buildKN5(R, slug, false, { noEmpties: true, sectores: SEC }); t.sectores_s = (performance.now() - t0) / 1000;
  await post(slug + '.kn5', M); bytesM = M.size; M = null; }
  return { bytesM, slug, km: +(R.res.dist[R.res.dist.length - 1] / 1000).toFixed(3), mallasOrigen: R.meshes.length, identico_al_viejo: shaA != null && shaA === shaB, modo: MODO, shaA, shaB, bytesA, bytesB,
    plan: { n: SEC.plan.n, largo: SEC.plan.largo }, info: SEC.info, t, heapMB: mem() };
})()`;
fs.writeFileSync(o.out, pagina);
console.log(o.out, pagina.length);
