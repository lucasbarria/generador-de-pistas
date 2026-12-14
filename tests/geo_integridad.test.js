// Auditoría 14/12/2026: integridad de mallas y del eje en tools/geo_validador.js (`integridad`): índices fuera de rango,
// bordes abiertos dentro de una malla (agujeros y costuras sin soldar), vértices/caras/mallas duplicadas, superficies
// coplanares con distinto material (z-fighting), precisión, pasos cortos del eje y quiebres de rasante.
// Corrección en core.js: las mallas de transición entre pisos (`CLIP`, recorte exacto por la línea del cambio) repetían
// los vértices de cada polígono → costuras sin soldar. Ahora comparten vértices y la forma (triángulos) es la misma.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();

const ESC = E.escenarios(), esc = id => ESC.find(e => e.id === id);
const INTEG = ['INDICE_FUERA_RANGO', 'BORDE_ABIERTO', 'DUPLICADOS', 'MALLA_REPETIDA', 'ZFIGHT', 'PRECISION', 'PASO_CORTO'];
const integ = M => V.defectos(M).filter(d => INTEG.includes(d));
// cerca de una edición puntual (bache, lomo, salto, guardaganado): ahí el quiebre de rasante es a propósito
const cercaDeEdicion = (e, d) => (e.params.edits || []).some(x => x.d != null && Math.abs(d - x.d) <= 20);

// Firma de FORMA: cada triángulo como terna de posiciones (1 mm), sin importar índices ni orden de vértices.
function firmaForma(r) {
  const h = crypto.createHash('sha256');
  for (const m of r.meshes) {
    const T = m.f.map(f => { const P = f.map(i => m.v[i].map(x => Math.round(x * 1e3)).join(',')); let k = 0; for (let j = 1; j < 3; j++) if (P[j] < P[k]) k = j; return [P[k], P[(k + 1) % 3], P[(k + 2) % 3]].join('|'); }).sort();
    h.update(m.name + '/' + m.mat + ':' + T.join(';') + '\n');
  }
  return h.digest('hex').slice(0, 16);
}

test('integridad: los defectos inyectados se detectan (y lo limpio da 0)', () => {
  const e = esc('lomo'), r = Core.buildRoute(e.args), M0 = V.integridad(r);
  assert.deepEqual(integ(M0), []);
  for (const k of ['indicesFueraRango', 'aristasNoVariedad', 'bordesAbiertosInesperados', 'agujeros', 'costurasSinSoldar', 'verticesDuplicados', 'carasDuplicadas', 'mallasNombreRepetido', 'mallasGeometriaRepetida', 'zfightDistintoMat', 'coordGrandes', 'saltosEje', 'pasosCortosEje', 'aristasCortas'])
    assert.equal(M0[k], 0, k);
  const g = () => r.meshes.find(m => m.mat === 'grass' && m.f.length > 200 && !m.blend);
  const medir = mut => { const r2 = Core.buildRoute(e.args); mut(r2); return V.integridad(r2); };
  // índice fuera de rango
  let M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); m.f.push([0, 1, m.v.length + 5]); });
  assert.ok(M.indicesFueraRango === 1 && integ(M).includes('INDICE_FUERA_RANGO'), JSON.stringify(integ(M)));
  // agujero: se sacan dos caras del medio de una malla de pasto (un cuadrilátero interior)
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); const ar = new Map();
    for (const f of m.f) for (let k = 0; k < 3; k++) { const a = Math.min(f[k], f[(k + 1) % 3]), b = Math.max(f[k], f[(k + 1) % 3]); ar.set(a + ',' + b, (ar.get(a + ',' + b) || 0) + 1); }
    const interior = f => [0, 1, 2].every(k => ar.get(Math.min(f[k], f[(k + 1) % 3]) + ',' + Math.max(f[k], f[(k + 1) % 3])) === 2);
    const k = m.f.findIndex((f, i) => i > m.f.length / 2 && interior(f)); m.f.splice(k, 1); });
  assert.ok(M.agujeros === 1 && M.bordesAbiertosInesperados >= 3 && integ(M).includes('BORDE_ABIERTO'), JSON.stringify([M.agujeros, M.bordesAbiertosInesperados, M.bordesAbiertosEjemplo]));
  // costura sin soldar: un vértice interior se duplica y la mitad de sus caras pasa a usar la copia
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); const cnt = new Map(); for (const f of m.f) for (const i of f) cnt.set(i, (cnt.get(i) || 0) + 1);
    const p = [...cnt].find(([i, c]) => c === 6 && i > m.v.length / 2)[0], fs = m.f.filter(f => f.includes(p)), np = m.v.length; m.v.push(m.v[p].slice()); m.uv.push(m.uv[p].slice());
    if (m.ri) m.ri.push(m.ri[p]); if (m.rs) m.rs.push(m.rs[p]); if (m.ds) m.ds.push(m.ds[p]);
    for (const f of fs.slice(0, 3)) f[f.indexOf(p)] = np; });
  assert.ok(M.costurasSinSoldar >= 2 && M.verticesDuplicados >= 1 && integ(M).includes('BORDE_ABIERTO'), JSON.stringify([M.costurasSinSoldar, M.verticesDuplicados]));
  // la misma costura con OTRO UV es una costura de textura (a propósito): no es borde abierto inesperado
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); const cnt = new Map(); for (const f of m.f) for (const i of f) cnt.set(i, (cnt.get(i) || 0) + 1);
    const p = [...cnt].find(([i, c]) => c === 6 && i > m.v.length / 2)[0], fs = m.f.filter(f => f.includes(p)), np = m.v.length; m.v.push(m.v[p].slice()); m.uv.push([m.uv[p][0] + 0.5, m.uv[p][1]]);
    for (const f of fs.slice(0, 3)) f[f.indexOf(p)] = np; });
  assert.ok(M.costurasUV >= 1 && M.verticesDuplicados === 0, JSON.stringify([M.costurasUV, M.costurasSinSoldar, M.verticesDuplicados]));
  // cara duplicada (además deja aristas usadas por 3 caras) y malla repetida
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); m.f.push(m.f[10].slice().reverse()); });
  assert.ok(M.carasDuplicadas === 1 && M.aristasNoVariedad >= 1 && integ(M).includes('DUPLICADOS'), JSON.stringify([M.carasDuplicadas, M.aristasNoVariedad]));
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); q.meshes.push({ ...m, name: m.name + '_copia' }); });
  assert.ok(M.mallasGeometriaRepetida === 1 && M.mallasNombreRepetido === 0 && integ(M).includes('MALLA_REPETIDA'), JSON.stringify(M.mallasRepetidasEjemplo));
  M = medir(q => { const m = q.meshes.find(x => x.mat === 'grass' && x.f.length > 200); q.meshes.push({ ...m, v: m.v.map(v => [v[0], v[1], v[2] - 1]) }); });
  assert.equal(M.mallasNombreRepetido, 1);
  assert.ok(g());
});

test('integridad: z-fighting solo entre mallas visibles no calcomanía, con < 2 mm y distinto material', () => {
  const e = esc('lomo');
  const conCopia = (dz, extra) => { const r = Core.buildRoute(e.args), m = r.meshes.find(x => x.road && x.mat === 'gravel' && !x.physOnly && x.f.length > 100);
    r.meshes.push({ name: 'ZTEST', mat: 'grass', v: m.v.map(v => [v[0], v[1], v[2] + dz]), uv: m.uv, f: m.f, ...extra }); return V.integridad(r); };
  const M1 = conCopia(0.001);
  assert.ok(M1.zfightDistintoMat > 100 && M1.zfightPorPar['grass/gravel'] > 0, JSON.stringify(M1.zfightPorPar));
  assert.equal(conCopia(0.005).zfightDistintoMat, 0, 'a 5 mm ya no es z-fighting');
  assert.equal(conCopia(0.001, { name: 'DECAL_ZTEST' }).zfightDistintoMat, 0, 'calcomanía');
  assert.equal(conCopia(0.001, { blend: true }).zfightDistintoMat, 0, 'mezcla visual');
  assert.equal(conCopia(0.001, { physOnly: true }).zfightDistintoMat, 0, 'solo física (no se ve)');
  // mismo material: se informa aparte, no es defecto
  const r = Core.buildRoute(e.args), m = r.meshes.find(x => x.road && x.mat === 'gravel' && !x.physOnly && x.f.length > 100);
  r.meshes.push({ name: 'ZTEST2', mat: 'gravel', v: m.v.map(v => [v[0], v[1], v[2] + 0.001]), uv: m.uv, f: m.f });
  const M2 = V.integridad(r); assert.ok(M2.zfightMismoMat > 100 && M2.zfightDistintoMat === 0, JSON.stringify([M2.zfightMismoMat, M2.zfightDistintoMat]));
});

test('integridad: precisión (coordenadas > 1e5 m), saltos y pasos cortos del eje, quiebres de rasante', () => {
  const e = esc('cresta'), r = Core.buildRoute(e.args);
  const lejos = { ...r, meshes: r.meshes.map(m => ({ ...m, v: m.v.map(v => [v[0] + 200000.3, v[1], v[2]]) })) };
  const Mp = V.integridad(lejos);
  assert.ok(Mp.coordGrandes > 0 && Mp.errorFloat32Max > 1e-3 && integ(Mp).includes('PRECISION'), JSON.stringify([Mp.coordMax, Mp.errorFloat32Max]));
  assert.ok(V.integridad(r).errorFloat32Max < 1e-4);
  const i = Math.floor(r.n / 2), C2 = r.C.map(p => p.slice()); C2[i] = [C2[i][0], C2[i][1] + 5];
  const Ms = V.integridad({ ...r, C: C2 }); assert.ok(Ms.saltosEje >= 1 && integ(Ms).includes('PRECISION'), JSON.stringify(Ms.saltoEjeEjemplo));
  const C3 = r.C.map(p => p.slice()); C3[i + 1] = [C3[i][0] + 0.01, C3[i][1]];
  assert.ok(V.integridad({ ...r, C: C3 }).pasosCortosEje >= 1);
  // quiebre: la rasante pasa de 0 a 30 % en el medio
  const d0 = r.dist[i], Mq = V.integridad({ ...r, surfH: (j, s) => (r.dist[j] > d0 ? 0.3 * (r.dist[j] - d0) : 0) });
  assert.ok(Mq.quiebresBruscos >= 1 && Math.abs(Mq.quiebreMax - 0.3) < 0.02 && Math.abs(Mq.quiebreMaxEn - d0) < 1, JSON.stringify([Mq.quiebreMax, Mq.quiebreMaxEn, d0]));
});

test('escenarios: sin defectos de integridad; z-fighting solo el conocido del talud partido; quiebres solo en ediciones', () => {
  const quiebres = [];
  for (const e of ESC) {
    const r = Core.buildRoute(e.args), M = V.integridad(r);
    assert.deepEqual(integ(M), [], `${e.id}: ${JSON.stringify({ b: M.bordesAbiertosEjemplo, z: M.zfightEjemplo, m: M.mallasRepetidasEjemplo, s: M.saltoEjeEjemplo })}`);
    assert.equal(M.aristasNoVariedad, 0, e.id); assert.equal(M.aristasCortas, 0, e.id);
    // conocido (no se corrige: cambia la malla de todas las pistas): la parte alta del talud (`highU`, pasto) arranca una
    // columna ANTES del límite y repite la última franja de la parte baja (`lowU`) con otro material. Si se arregla, sacar esto.
    assert.ok(M.zfightTaludPartido > 0, `${e.id}: el talud partido ya no se superpone (¿se corrigió? actualizar el test y el informe)`);
    for (const d of M.quiebresEn) if (!cercaDeEdicion(e, d)) quiebres.push([e.id, d, M.quiebreMax]);
  }
  assert.deepEqual(quiebres, []);
  for (const id of ['bache', 'lomo', 'salto_rampa']) { const M = V.integridad(Core.buildRoute(esc(id).args)); assert.ok(M.quiebresBruscos >= 1, id); }
});

test('barrido de 50 semillas: sin defectos de integridad ni z-fighting nuevo; quiebres solo junto a ediciones', () => {
  const t0 = Date.now(), raros = [];
  for (let s = 1; s <= 50; s++) {
    const e = E.aleatorio(s), r = Core.buildRoute(e.args), M = V.integridad(r);
    if (integ(M).length) raros.push([s, integ(M), M.bordesAbiertosEjemplo, M.zfightEjemplo]);
    for (const d of M.quiebresEn) if (!cercaDeEdicion(e, d)) raros.push([s, 'quiebre', d, M.quiebreMax]);
  }
  assert.deepEqual(raros, []);
  assert.ok(Date.now() - t0 < 90000, `barrido en ${Date.now() - t0} ms`);
});

test('core.js: la transición entre pisos comparte vértices (antes: costuras sin soldar) y la forma no cambia', () => {
  // firmas de forma tomadas con el core.js de 7a8a8e2 (antes de soldar): mismos triángulos
  const antes = { cambio_piso: '708b09d4cd803f3e', nieve_tierra: '73930b668ace0e39', barro_ripio: 'f63edb306f60708e' };
  for (const id of Object.keys(antes)) {
    const r = Core.buildRoute(esc(id).args), M = V.integridad(r);
    assert.equal(M.verticesDuplicados, 0, `${id}: vértices repetidos`); assert.equal(M.costurasSinSoldar, 0, `${id}: costuras sin soldar`);
    assert.equal(M.bordesAbiertosInesperados, 0, id);
    assert.equal(firmaForma(r), antes[id], `${id}: cambió la forma`);
    for (const m of r.meshes) if (m.ri) { assert.equal(m.ri.length, m.v.length, m.name); assert.equal(m.uv.length, m.v.length, m.name); }
  }
});
