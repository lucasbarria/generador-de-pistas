// FASE3 §9 (15/12/2026, Lucas: con más de 5 km la pestaña «se queda freezada» en «Plantando vegetación…», 3,7 GB de 4,4 GB).
// 1) Core.buildTrees comparte arreglos de normales y UV que antes repetía (cara de atrás de cada racimo y lámina, UV por casillero
//    del atlas) y la inclinación por viento ya no rompe el vértice compartido de adelante/atrás. Los VALORES no cambian: la firma
//    de las mallas es la misma que con el código de dbcfc33 (medida con ese core.js, con y sin inclinación).
// 2) El control de memoria actúa DENTRO de las etapas largas: si el aviso de progreso de buildTrees / buildTerrain corta (error de
//    memoria), la etapa se detiene ahí con ese error (no sigue ni se cuelga). EXPORTKIT.cortePorMemoria arma ese error.
// Ver docs/auditorias/FASE3_RENDIMIENTO_ESCALABILIDAD.md §9.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const { cortePorMemoria, vigiaMemoria, MEM_GEN } = require(path.join(__dirname, '..', 'src', 'exportkit.js'));

// bosque sintético de 240 × 240 m sobre un terreno ondulado: mitad bosque cerrado (3,6 m), mitad matorral; lengas, coníferas y arbustos
function bosque(largo) {
  const res = 2, bbox = { minx: 0, miny: -120, maxx: largo, maxy: 120 }, nx = largo / res + 1, ny = 240 / res + 1;
  const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = Math.sin(i * 0.05) * 3 + j * 0.1;
  const segs = []; for (let x = 0; x < largo; x += 10) segs.push([x, 0, x + 10, 0, 0, 0, 3, 0, 0, 0, 0]);
  return { ter: { nx, ny, H, need }, bbox, res, segs };
}
const arboles = (lean, progress) => Core.buildTrees({ ...bosque(240), base: 3, maxTrees: 100000, logs: true, leafVar: true, lean, windAz: 0, seed: 7, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55,
  spacingAt: x => (x < 120 ? 3.6 : 11) / Math.sqrt(1.8),
  kindAt: (x, y) => { const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; return r < 0.2 ? 0 : r > 0.8 ? 2 : 1; } }, progress || (() => {}));
const firma = tr => { const h = crypto.createHash('sha256'); for (const m of tr.meshes) h.update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.lod || null, m.blocks || null, !!m.pvHide])); return h.digest('hex'); };
// firmas medidas con src/core.js de dbcfc33 (antes de compartir arreglos), mismo escenario
const FIRMA_ANTES = { 0: '5da88b55033e6bae74feda4a5eb24383ce64a69a93ce7fb8672d58312bd02d99', 1: 'dde966700df355003523112872fda641ba7f7b4b539e0fce9de86b4782fa9748' };

for (const lean of [0, 1]) {
  test(`buildTrees (${lean ? 'con' : 'sin'} inclinación por viento): mismos valores que antes y menos arreglos`, async () => {
    const tr = await arboles(lean);
    const V = tr.meshes.reduce((a, m) => a + m.v.length, 0);
    assert.ok(V > 1e6 && tr.count > 2000, `el bosque de prueba es grande (${V} vértices, ${tr.count} árboles)`);
    assert.equal(firma(tr), FIRMA_ANTES[lean], 'cambió la geometría de los árboles (posiciones, UV, caras o normales)');
    // racimos y láminas: la cara de atrás usa los MISMOS arreglos de posición y normal que la de adelante
    const hojas = tr.meshes.filter(m => m.n && m.mat !== 'bark');
    let nV = 0, nU = new Set(), nN = new Set(), nUV = new Set();
    for (const m of hojas) { nV += m.v.length; for (const v of m.v) nU.add(v); for (const q of m.n) nN.add(q); for (const t of m.uv) nUV.add(t); }
    assert.ok(nV > 5e5, 'hay hojas y láminas: ' + nV);
    assert.ok(nN.size <= 0.55 * nV, `normales: ${nN.size} arreglos para ${nV} vértices (adelante y atrás comparten)`);
    assert.ok(nU.size <= 0.6 * nV, `posiciones: ${nU.size} arreglos para ${nV} vértices (también con inclinación)`);
    assert.ok(nUV.size < 64, `UV de hojas y láminas: ${nUV.size} arreglos (uno por esquina y casillero del atlas)`);
  });
}

test('cortePorMemoria: null debajo del corte; arriba, un error marcado con la etapa', () => {
  const lim = 4396;
  assert.equal(cortePorMemoria({ km: 5, limiteMB: lim, usadoMB: 0.5 * lim }, 'vegetación'), null);
  assert.equal(cortePorMemoria({ km: 5, limiteMB: undefined, usadoMB: 1e9 }, 'vegetación'), null, 'sin dato del navegador no corta');
  const e = cortePorMemoria({ km: 5, limiteMB: lim, usadoMB: (MEM_GEN.corte + 0.01) * lim }, 'vegetación');
  assert.ok(e instanceof Error); assert.equal(e.memCorte, true); assert.equal(e.etapa, 'vegetación');
  assert.match(e.message, /se cortó la generación/); assert.match(e.message, /etapa: vegetación/); assert.match(e.message, /dividilo/);
});

test('vigiaMemoria: una pasada arriba del corte (basura antes del GC) no corta; si sigue arriba 3 s o pasa el 125 %, sí', () => {
  const lim = 4396, m = f => ({ km: 5, limiteMB: lim, usadoMB: f * lim });
  let v = vigiaMemoria();
  assert.equal(v(m(0.5), 'matas', 0), null);
  assert.equal(v(m(1.18), 'matas', 100), null, 'la primera pasada arriba espera');
  assert.equal(v(m(0.6), 'matas', 400), null, 'el GC bajó lo usado: se olvida');
  assert.equal(v(m(1.18), 'matas', 500), null);
  assert.equal(v(m(1.18), 'matas', 3000), null, 'arriba hace 2,5 s: todavía no');
  const e = v(m(1.18), 'matas', 3600); assert.ok(e && e.memCorte, 'arriba hace 3,1 s: corta'); assert.equal(e.etapa, 'matas');
  v = vigiaMemoria(); const d = v(m(1.27), 'vegetación', 0); assert.ok(d && d.memCorte, 'al 125 % corta enseguida');
  v = vigiaMemoria(); assert.equal(v({ km: 5, limiteMB: undefined, usadoMB: 1e9 }, 'x', 0), null, 'sin dato del navegador no corta');
});

test('el corte por memoria dentro de la vegetación detiene buildTrees con ese error', async () => {
  let avisos = 0, despues = 0, cortado = false;
  const e = cortePorMemoria({ km: 5, limiteMB: 4000, usadoMB: 4900 }, 'vegetación');
  await assert.rejects(arboles(1, () => { if (cortado) { despues++; return; } if (++avisos === 2) { cortado = true; throw e; } }), err => err === e);
  assert.equal(avisos, 2); assert.equal(despues, 0, 'después del corte no siguió avisando progreso');
});

test('el corte por memoria dentro del terreno detiene buildTerrain con ese error', async () => {
  const segs = []; for (let x = 0; x < 1000; x += 10) segs.push([x, 0, x + 10, 0, 0, 0, 3, 0, 0, 0, 0]);
  const o = { bbox: { minx: 0, miny: -300, maxx: 1000, maxy: 300 }, res: 2, segs, height: x => Math.sin(x * 0.01) * 5, flat: 3, blend: 10 };
  let n = 0; await Core.buildTerrain(o, () => { n++; }); assert.ok(n >= 3, 'el terreno avisa progreso varias veces: ' + n);
  const e = cortePorMemoria({ km: 5, limiteMB: 4000, usadoMB: 4900 }, 'terreno'); let k = 0;
  await assert.rejects(Core.buildTerrain(o, () => { if (++k === 2) throw e; }), err => err === e && err.memCorte === true);
});
