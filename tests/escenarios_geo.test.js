// GEO-11 + PROC-08 + PROC-09: escenarios sintéticos deterministas → Core.buildRoute → validador geométrico puro.
// Los defectos conocidos (GEO-01 en horquillas R5/R8, GEO-02 en zigzag de 14 m y de 20 m con ladera del 25 %) tienen que
// DETECTARSE (si el validador deja de verlos sin que E4 los haya arreglado, el validador se rompió): se registran como `todo`.
// Un defecto distinto en esos escenarios, o cualquier defecto en los escenarios hoy limpios, hace fallar el test.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../tools/geo_validador.js');
const E = require('../tests/escenarios/construir.js');
const Core = V.cargarCore();

const ESC = E.escenarios(), RES = new Map();
const medir = e => { if (!RES.has(e.id)) RES.set(e.id, V.correr(Core, e)); return RES.get(e.id); };

for (const e of ESC) {
  const conocidos = Object.keys(e.conocido);
  test(`escenario ${e.id}: el validador mide y no aparecen defectos nuevos`, () => {
    const M = medir(e);
    for (const k of ['caras', 'carasInvertidas', 'carasDegeneradas', 'verticesNoFinitos', 'normalesNoFinitas', 'desvioEje', 'solapeEncima', 'ejeAutointersecciones'])
      assert.ok(Number.isFinite(M[k]), `${k} = ${M[k]}`);
    assert.ok(M.caras > 1000, `mallas armadas (${M.caras} caras)`);
    const nuevos = V.defectos(M).filter(d => !conocidos.includes(d));
    assert.deepEqual(nuevos, [], `defectos nuevos en ${e.id}: ${JSON.stringify({ inv: M.invertidasPorMat, sol: M.solapePorMat, dz: M.solapeDzMax, deg: M.carasDegeneradas, nf: M.verticesNoFinitos })}`);
    assert.ok(M.desvioEje <= e.desvioEjeMax, `GEO-03: desvío del eje ${M.desvioEje} m > techo ${e.desvioEjeMax} m`);
  });
  for (const d of conocidos)
    test(`escenario ${e.id}: el validador detecta ${d} (${e.conocido[d]}, conocido hasta E4)`, { todo: `${e.conocido[d]} sin arreglar` }, () => {
      assert.ok(V.defectos(medir(e)).includes(d), `${d} ya no aparece en ${e.id}: si E4 lo arregló, sacarlo de 'conocido' en escenarios.json`);
    });
}

// Que el validador ve los defectos conocidos se comprueba también sin `todo` (si esto falla, el validador quedó ciego):
// las cifras son las que midió la auditoría (/tmp/audit_geo/hair.js, flip.js, ov2.js).
test('el validador reproduce las mediciones de la auditoría (GEO-01 / GEO-02 / GEO-03)', () => {
  const m = id => medir(ESC.find(e => e.id === id));
  const R5 = m('horquilla_R5'), R8 = m('horquilla_R8'), R12 = m('horquilla_R12'), Z14 = m('zigzag_14');
  // mientras GEO-01 no esté arreglado: con R = 5 hay caras invertidas en grass y ditchside; con R = 8, en grass
  if (R5.carasInvertidas) assert.ok(R5.invertidasPorMat.grass > 0, JSON.stringify(R5.invertidasPorMat));
  if (R8.carasInvertidas) assert.ok(R8.invertidasPorMat.grass > 0, JSON.stringify(R8.invertidasPorMat));
  assert.equal(R12.carasInvertidas, 0);
  // GEO-03: el eje se mete hacia adentro en la horquilla, más cuanto más cerrada
  assert.ok(R5.desvioEje > R8.desvioEje && R8.desvioEje > R12.desvioEje, `${R5.desvioEje} / ${R8.desvioEje} / ${R12.desvioEje}`);
  assert.ok(R5.RminGeo < 5 && R12.RminGeo > 9, `radio geométrico ${R5.RminGeo} / ${R12.RminGeo}`);
  // GEO-02: pasto de un tramo por encima de la calzada del otro
  if (Z14.solapeEncima) assert.ok(Z14.solapePorMat.grass > 0 && Z14.solapeDzMax > 0.1, JSON.stringify(Z14.solapePorMat) + ' dz ' + Z14.solapeDzMax);
  assert.ok(Z14.gapMinNoContiguo > 13 && Z14.gapMinNoContiguo < 15, `separación entre tramos ${Z14.gapMinNoContiguo}`);
});

test('el validador es puro y determinista (mismo resultado dos veces, no muta la ruta)', () => {
  const e = ESC.find(x => x.id === 'horquilla_R8'), r = Core.buildRoute(e.args);
  const firma = JSON.stringify(r.meshes.map(m => m.v.length + ':' + m.f.length));
  const a = V.validar(r, e.pts), b = V.validar(r, e.pts); delete a.ms; delete b.ms;
  assert.deepEqual(a, b); assert.equal(JSON.stringify(r.meshes.map(m => m.v.length + ':' + m.f.length)), firma);
});

test('el validador detecta defectos inyectados: vértice NaN, cara degenerada, cara invertida, solape', () => {
  const e = ESC.find(x => x.id === 'lomo'), r = Core.buildRoute(e.args);
  const m = r.meshes.find(x => x.mat === 'grass' && x.f.length > 10);
  const f0 = m.f[0].slice(); m.f[0] = [f0[0], f0[2], f0[1]]; // invertida
  m.f[1] = [m.f[1][0], m.f[1][0], m.f[1][2]]; // degenerada
  m.v.push([NaN, 0, 0]);
  const M = V.validar(r, e.pts);
  assert.ok(M.carasInvertidas >= 1 && M.carasDegeneradas >= 1 && M.verticesNoFinitos === 1, JSON.stringify(V.defectos(M)));
  // solape: un vértice de pasto del tramo de ida, puesto 0,2 m por encima de la calzada del tramo de vuelta (escenario limpio)
  const z = ESC.find(x => x.id === 'zigzag_24_ladera25'), rz = Core.buildRoute(z.args);
  assert.equal(V.validar(rz, z.pts).solapeEncima, 0);
  const g = rz.meshes.find(x => x.mat === 'grass' && x.ri && x.ri[0] < rz.n / 4), j = rz.n - 20;
  g.v[0] = [rz.C[j][0], rz.C[j][1], rz.surfH(j, 0) + 0.2];
  const Mz = V.validar(rz, z.pts);
  assert.ok(Mz.solapeEncima === 1 && Math.abs(Mz.solapeDzMax - 0.2) < 1e-6, JSON.stringify([Mz.solapeEncima, Mz.solapeDzMax]));
});

// PROC-08: barrido de 50 semillas (serpentinas con R 5–40 m, separación 10–40 m, ancho 3–12 m, ladera 0–30 %).
// Hoy casi todas tienen solape o pliegue: se permiten SOLO donde la geometría los explica (clases GEO-01 / GEO-02).
test('barrido de 50 semillas: sin no finitos ni degeneradas; pliegues y solapes solo donde los explica GEO-01 / GEO-02', () => {
  const t0 = Date.now(), raros = [];
  for (let s = 1; s <= 50; s++) {
    const e = E.aleatorio(s), M = V.correr(Core, e, { integridad: false }), d = V.defectos(M); // integridad: geo_integridad.test.js
    assert.equal(M.ejeAutointersecciones, 0, `semilla ${s}: el generador cruzó el eje de entrada`);
    if (d.includes('NO_FINITO') || d.includes('DEGENERADAS')) raros.push([s, d, M.verticesNoFinitos, M.carasDegeneradas]);
    if (d.includes('INVERTIDAS') && !(M.RminGeo < M.Wmax / 2 + M.EX)) raros.push([s, 'INVERTIDAS sin curva cerrada', M.RminGeo, M.invertidasPorMat]);
    if (d.includes('SOLAPE') && M.gapMinNoContiguo == null) raros.push([s, 'SOLAPE sin tramos cercanos', M.solapePorMat]);
  }
  assert.deepEqual(raros, []);
  assert.deepEqual(E.aleatorio(7).pts, E.aleatorio(7).pts, 'misma semilla → mismo trazado');
  assert.ok(Date.now() - t0 < 45000, `barrido en ${Date.now() - t0} ms`);
});
