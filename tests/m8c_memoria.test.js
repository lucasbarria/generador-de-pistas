// M8-C (20/12): memoria estable en 20 ediciones seguidas. Camino REAL del editor (src/editor3d.js: liveRoute → buildRouteAsync →
// liveRouteApply → liveCommit) con el núcleo real y la máscara real (tools/estabilidad/nucleo_editor.js --mascara), 3 km.
// Se alternan lomadas (camino rápido), anchos y curvas (camino lento) y deshacer. Después de forzar el GC:
// - ningún resultado viejo queda vivo (WeakRef): solo el actual;
// - el heap vivo después de 20 ediciones no crece más de un 15 % (+40 MB) respecto del de la 5.ª (lo de la 1.ª a la 5.ª es la caché
//   de franjas y el arranque); la cantidad de mallas del modelo no crece.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), v8 = require('v8'), vm = require('vm');
v8.setFlagsFromString('--expose_gc'); const gc = vm.runInNewContext('gc');
const { contextoEditor } = require('../tools/estabilidad/nucleo_editor.js');
const { eje } = require('../tools/estabilidad/fixtures.js');
test('20 ediciones seguidas: sin resultados viejos vivos y heap estable', { timeout: 900000 }, async () => {
  const src = path.join(__dirname, '..', 'src'), P = eje('sinuoso', 3), lat0 = P[0][0], k = 111320, pts = P.map(([la, lo]) => [(lo - P[0][1]) * k * Math.cos(lat0 * Math.PI / 180), (la - lat0) * k]);
  const RG = require(path.join(src, 'rgmask.js')); RG.setFloors('ripio', [], []);
  const cls = m => m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N';
  const bandClass = (d, s, hw) => { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [a, b] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const q = cls(RG.at(d + a, s + b, hw)); c[q] = (c[q] || 0) + 1; }
    let best = 'N', bn = -1; for (const q of ['B', 'T', 'L', 'N']) if ((c[q] || 0) > bn) { bn = c[q] || 0; best = q; } return best; };
  const args = { closed: false, width: 7, hSmooth: 20, ditch: 'both', procAccess: false, stones: 0, pts, height: (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170),
    surfaceAt: () => 'GRAVEL', reliefAt: (d, s) => 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7), bandClass, bandClassFirma: d => RG.firmaBandas(d), bandClassVer: () => RG.versionBandas() };
  const c = contextoEditor(src, args), mid = c.S.result.res.total / 2, refs = [], heap = [], mallas = [];
  const ops = [
    () => c.S.edits.push({ kind: 'bump', d: mid + 200, h: 0.4, len: 12 }),
    () => { c.S.edits.find(e => e.kind === 'bump').h = 0.6; },
    () => c.S.edits.push({ kind: 'width', d0: mid - 300, d1: mid - 200, w: 8.2 }),
    () => { c.S.edits.find(e => e.kind === 'width').w = 7.6; },
    () => c.S.edits.push({ kind: 'shape', d: mid, dx: 2, dy: 1, r: 60 }),
    () => { c.S.edits.find(e => e.kind === 'shape').dx = 3; },
    () => c.S.edits.pop(),
  ];
  for (let i = 0; i < 20; i++) {
    refs.push(new WeakRef(c.S.result.res)); ops[i % ops.length]();
    await c.liveRoute(); await c.liveCommit();
    gc(); gc(); heap.push(process.memoryUsage().heapUsed); mallas.push(c.S.result.meshes.length);
  }
  await new Promise(r => setTimeout(r, 0)); gc(); gc();
  const vivos = refs.filter(r => { const x = r.deref(); return x && x !== c.S.result.res; }).length;
  assert.equal(vivos, 0, 'resultados viejos retenidos');
  const h5 = heap[4], h20 = heap[19];
  assert.ok(h20 <= h5 * 1.15 + 40e6, `heap 5.ª ${(h5 / 1e6).toFixed(0)} MB → 20.ª ${(h20 / 1e6).toFixed(0)} MB`);
  assert.ok(Math.max(...mallas.slice(5)) <= Math.max(...mallas.slice(0, 7)) + 5, 'las mallas del modelo no crecen: ' + mallas.join(','));
  console.log('# heap MB por edición:', heap.map(h => Math.round(h / 1e6)).join(' '), '· mallas:', mallas.join(' '));
});
