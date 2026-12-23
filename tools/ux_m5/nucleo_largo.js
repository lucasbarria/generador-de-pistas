// UX M5: solo el núcleo, sin navegador: cuánto cuesta un cambio en un bosque largo y cuánto ocupa la identidad de los árboles. Recorrido recto SINTÉTICO; las
// mallas de los demás sectores se sueltan (generación por sector) para que entre en memoria.
// Uso: flock /tmp/chrome.lock node --max-old-space-size=6000 tools/ux_m5/nucleo_largo.js --km 40
'use strict';
const path = require('path'), H = require('../../tests/helpers/bosque_m5.js'), Core = require('../../src/core.js'), A = require('../../src/arboles.js'), km = +(process.argv[process.argv.indexOf('--km') + 1]) || 20;
(async () => {
  const t = H.terreno({ largo: Math.round(km * 1000 / 3) * 3 }), F0 = { seed: 7, o: H.O }, ms = f => { const a = performance.now(); f(); return +(performance.now() - a).toFixed(1); }; let a = performance.now(), w = 0;
  const T = await Core.buildTrees({ ...t, ...H.OP, max3d: undefined, maxSimple: undefined, bibFullMax: undefined, km, spacingAt: () => 4, maxTrees: Core.topePorKm(60000, km), wallCounter: () => ++w, ventana: { largo: 1000, k: 2 } }), gen = Math.round(performance.now() - a);
  const R = { meshes: T.meshes, bosque: T.bosque, bibInstancias: T.bibInstancias, t }, F = R.bosque; A.preparar(R, H.O, 0); const bytes = F.gx.byteLength + F.gy.byteLength + F.fl.byteLength + F.bib.byteLength + R.meshes.reduce((s, m) => s + (m.arb ? m.arb.byteLength : 0), 0);
  let i = 0; for (; i < F.n; i++) { const c = Core.arbolCelda(F, F.gx[i], F.gy[i]); if (F.fl[i] === 1 && c.x > 2300 && c.x < 2700) break; } const c = Core.arbolCelda(F, F.gx[i], F.gy[i]), fi = A.ficha(F, F.bib0, i), zona = []; for (let j = 0; j < F.n; j++) { const q = Core.arbolCelda(F, F.gx[j], F.gy[j]); if (Math.hypot(q.x - 2500, q.y - 60) < 50) zona.push([F.gx[j], F.gy[j]]); }
  const D1 = A.mover(null, F0, fi, [c.x + 3, c.y + 2], 20), D2 = A.quitar(D1, F0, zona), r = { km, arboles: F.n, msGenerar: gen, MBidentidad: +(bytes / 1e6).toFixed(1), msCuentas: ms(() => { R.T = Core.treeTools({ ...t, leafVar: true, lean: H.OP.lean, windAz: 0 }); }), msMover: ms(() => H.aplicar(Core, A, R, D1)), zona: zona.length, msZona: ms(() => H.aplicar(Core, A, R, D2)), msDeshacer: ms(() => H.aplicar(Core, A, R, D1)), msVolver: ms(() => H.aplicar(Core, A, R, null)), bytesDato: JSON.stringify(D2).length };
  console.log(JSON.stringify(r)); })();
