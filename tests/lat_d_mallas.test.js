// LAT-D T3 (16/12/2026): menos mallas en el KN5 sin cambiar la física. Código real de src/app.js (chunkMesh/partVisMesh/splitMesh/
// kn5Piezas, el bloque M5-I7 y el bloque LAT-D: kn5RsUnico, kn5FusClave, kn5FusPlan, kn5FusSalida, kn5Fundir, kn5PiezasF), con un
// recorrido SINTÉTICO (camino sinuoso de 2,4 km con bandas de costado + terreno de Core.buildTerrain), igual que m5_ventana_i7:
//   - las piezas físicas con la misma clave de superficie y material se unen por bloque de 200 m y sector: mismos triángulos por clave
//     (la colisión no cambia), mismas normales, ningún grupo > 65 000 vértices, muchas menos mallas;
//   - generación por sector (un «proceso» por sector, v7Recortar): mismos nombres de pieza en todos los procesos y las piezas del
//     sector k idénticas a las de la generación completa; ningún grupo mezcla piezas de dos sectores;
//   - apagada (S.fusionKN5 = false) = las piezas de siempre; modo foto: rs_* → rs_0 sin tocar la malla original;
//   - no se unen las mallas con LOD, con normales propias, las partidas por splitMesh, las visuales ni el horizonte.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

function fuente(nombre) {
  const m = new RegExp('^function\\*? ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let i = APP.indexOf('{', m.index), d = 0;
  for (let j = i; j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const ini = APP.indexOf('const V7_HALO_M'), fin = APP.indexOf('// FASE3 §10 (15/12/2026, memoria de exportar)');
const f0 = APP.indexOf('const FUS_BLOQUE_M'), f1 = APP.indexOf('// Normales planas (Float64Array');
assert.ok(ini > 0 && fin > ini && f0 > 0 && f1 > f0, 'bloques M5-I7 y LAT-D en app.js');
const ENT = { modo: 'photo' }, S = {};
const K = new Function('Core', 'ENT', 'S', ['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh', 'kn5ChunkCount', 'kn5Piezas'].map(fuente), APP.slice(ini, fin),
  APP.slice(f0, f1).replace(/EXPORT_MATERIAL_MODE/g, 'ENT.modo'),
  'return { splitMesh, kn5ChunkCount, kn5Piezas, v7Recortar, v7Guarda, kn5RsUnico, kn5FusClave, kn5FusPlan, kn5FusSalida, kn5PiezasF, FUS_BLOQUE_M, FUS_MAX_V };'].join('\n'))(Core, ENT, S);

// recorrido SINTÉTICO (no es geografía real), con bandas de costado (franjas físicas invisibles) como en la app
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
let ESC = null;
async function escenario() {
  if (ESC) return ESC;
  const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  const res = Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, sideVis: true, sbExactV: true, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 } });
  const xs = res.C.map(p => p[0]), ys = res.C.map(p => p[1]);
  const bbox = { minx: Math.min(...xs) - 80, miny: Math.min(...ys) - 80, maxx: Math.max(...xs) + 80, maxy: Math.max(...ys) + 80 };
  const ter = await Core.buildTerrain({ bbox, res: 4, margin: 60, segs: res.segs, height: h, heightS: h, edgeFix: true, flat: 3, blend: 12, depth: 0.15, surfAt: () => null });
  ESC = { res, json: JSON.stringify([...res.meshes, ...ter.meshes]) };
  return ESC;
}
const copia = e => JSON.parse(e.json); // otro «proceso»: mallas nuevas, mismo contenido
// la misma secuencia que buildKN5: primera pasada (claves y dueños de las piezas crudas), plan, salida
function exportar(src, plan) {
  const nChunk = K.kn5ChunkCount(src), pos = { gi: 0, k: 0 }, d = [], crudas = [], nombres = [], dueC = [], fueC = [];
  for (const m0 of K.kn5Piezas(src, null, nChunk, [], null, pos)) {
    const m = K.kn5RsUnico(m0); crudas.push(m); nombres.push(m.name); d.push(K.kn5FusClave(m, plan, pos.partida));
    dueC.push(m.fuera && m.fuera.v ? -2 : /^(far_|AC_)/.test(m.name) || m.far ? -1 : plan.dePieza(m)); fueC.push(pos.k);
  }
  const FZ = K.kn5FusPlan(d), sal = K.kn5FusSalida(FZ, nombres, dueC, fueC), todas = [];
  for (const [gi, m] of K.kn5PiezasF(src, null, nChunk, null, null, FZ)) { assert.equal(gi, todas.length, 'orden de salida'); todas.push(m); }
  return { crudas, todas, FZ, d, ...sal };
}
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, !!m.physOnly, m.v, m.uv, m.f, m.ds || null, m.lod || null])).digest('hex');
const clave = m => /^\d+(\D.*)$/.exec(m.name);
// triángulos (posiciones + UV) por clave de superficie | material | invisible, ordenados: la «colisión» de cada superficie
function triangulos(piezas) {
  const T = new Map();
  for (const m of piezas) { if (!m.v.length) continue; const c = clave(m), k = (c ? c[1] : m.name) + '|' + m.mat + '|' + (m.physOnly ? 1 : 0);
    const L = T.get(k) || T.set(k, []).get(k); for (const f of m.f) L.push(JSON.stringify(f.map(i => [m.v[i], m.uv[i]]))); }
  for (const L of T.values()) L.sort(); return T;
}

test('fusión: mismos triángulos por clave de superficie (la colisión no cambia), mismas normales y muchas menos mallas', async () => {
  const e = await escenario(), plan = Core.planSectores(e.res.C, e.res.dist, { largo: 1200 }), X = exportar(copia(e), plan);
  const antes = X.crudas.length, despues = X.todas.length, fisA = X.crudas.filter(clave).length, fisD = X.todas.filter(clave).length;
  console.log(`# 2,4 km sintético: ${antes} → ${despues} mallas (físicas ${fisA} → ${fisD}; invisibles ${X.crudas.filter(m => m.physOnly).length} → ${X.todas.filter(m => m.physOnly).length}); ${X.FZ.grupos.length} grupos`);
  assert.ok(X.crudas.some(m => m.physOnly), 'el escenario tiene franjas físicas invisibles');
  assert.ok(fisD < 0.6 * fisA && despues < 0.75 * antes, `menos mallas: físicas ${fisA} → ${fisD}, total ${antes} → ${despues}`);
  const A = triangulos(X.crudas), B = triangulos(X.todas);
  assert.deepEqual([...B.keys()].sort(), [...A.keys()].sort(), 'mismas claves de superficie');
  for (const [k, L] of A) assert.deepEqual(B.get(k), L, `mismos triángulos en ${k}`);
  for (const G of X.FZ.grupos) {
    const fus = X.todas[G.out], miembros = G.miembros.map(r => X.crudas[r]);
    assert.equal(fus.name, miembros[0].name, 'nombre de la primera pieza'); assert.equal(clave(fus)[1], clave(miembros[0])[1]);
    assert.ok(fus.v.length <= K.FUS_MAX_V, `${fus.name}: ${fus.v.length} vértices`);
    for (const m of miembros) { assert.equal(clave(m)[1], clave(fus)[1]); assert.equal(m.mat, fus.mat); assert.equal(!!m.physOnly, !!fus.physOnly); assert.equal(X.d[G.miembros[0]].dueno, plan.dePieza(m), 'mismo sector'); }
    // normales: las de la unión = las de cada pieza, en orden (no se sueldan vértices)
    assert.deepEqual(Core.computeNormals(fus), miembros.flatMap(m => Core.computeNormals(m)), `${fus.name}: normales`);
    // bloque: todos los centros en la misma celda de 200 m
    const celdas = new Set(miembros.map(m => { const xs = m.v.map(v => v[0]), ys = m.v.map(v => v[1]); return Math.floor((Math.min(...xs) + Math.max(...xs)) / 2 / K.FUS_BLOQUE_M) + ',' + Math.floor((Math.min(...ys) + Math.max(...ys)) / 2 / K.FUS_BLOQUE_M); }));
    assert.equal(celdas.size, 1, `${fus.name}: una sola celda`);
  }
  // las que no son físicas salen como estaban (mismo contenido, mismo orden relativo)
  assert.deepEqual(X.todas.filter(m => !clave(m)).map(firma), X.crudas.filter(m => !clave(m)).map(firma), 'mallas visuales intactas');
});

test('sectores (un proceso por sector): mismos nombres en todos los procesos y el KN5 del sector k = el de la generación completa', async () => {
  const e = await escenario(), largo = 600, plan = Core.planSectores(e.res.C, e.res.dist, { largo }), full = exportar(copia(e), plan);
  assert.ok(plan.n >= 4);
  for (let k = 0; k < plan.n; k++) {
    const src = copia(e), G = K.v7Guarda(Core.ventanaSector(e.res.C, e.res.dist, { largo, k })); for (const m of src) K.v7Recortar(m, G);
    const ven = exportar(src, plan);
    assert.ok(ven.crudas.some(m => m.fuera && m.fuera.v), `sector ${k + 1}: hay piezas fuera de la ventana`);
    assert.deepEqual(ven.nombres, full.nombres, `sector ${k + 1}: mismos nombres de pieza (salida)`);
    let nk = 0;
    full.todas.forEach((m, gi) => { if (full.dueno[gi] !== k) return; nk++;
      assert.equal(ven.dueno[gi], k, `${m.name}: del sector ${k + 1}`); assert.equal(firma(ven.todas[gi]), firma(m), `${m.name} distinta`); });
    ven.todas.forEach((w, gi) => { if (ven.dueno[gi] >= -1) assert.equal(ven.dueno[gi], full.dueno[gi], w.name); });
    assert.ok(nk > 10, `sector ${k + 1}: ${nk} piezas`);
  }
  // un grupo nunca mezcla piezas de dos sectores (el KN5 único es la suma de los de sector)
  for (const Gr of full.FZ.grupos) assert.equal(new Set(Gr.miembros.map(r => plan.dePieza(full.crudas[r]))).size, 1);
});

test('apagada (S.fusionKN5 = false): las mismas piezas de kn5Piezas, con su material rs_* (como antes)', async () => {
  const e = await escenario(), src = copia(e);
  src.find(m => /^\d+ROAD$/.test(m.name)).mat = 'rs_7';
  S.fusionKN5 = false;
  try { const n = K.kn5ChunkCount(src), a = [...K.kn5Piezas(src, null, n)].map(firma), b = [...K.kn5PiezasF(src, null, n, null, null, null)].map(([, m]) => firma(m));
    assert.deepEqual(b, a); assert.equal(K.kn5RsUnico({ name: '1ROAD', mat: 'rs_7' }).mat, 'rs_7'); }
  finally { delete S.fusionKN5; }
});

test('modo foto: rs_* → rs_0 (copia; la malla de la pista no cambia); otros modos y materiales, igual', () => {
  const m = { name: '9601ROAD', mat: 'rs_12', v: [[0, 0, 0]], uv: [[0, 0]], f: [] }, o = K.kn5RsUnico(m);
  assert.equal(o.mat, 'rs_0'); assert.equal(m.mat, 'rs_12', 'la original no cambia'); assert.equal(o.v, m.v);
  assert.equal(K.kn5RsUnico({ mat: 'rs_0' }).mat, 'rs_0'); assert.equal(K.kn5RsUnico({ mat: 'sb_L_3' }).mat, 'sb_L_3'); assert.equal(K.kn5RsUnico({ mat: 'rs_src' }).mat, 'rs_src');
  ENT.modo = 'full'; try { assert.equal(K.kn5RsUnico(m).mat, 'rs_12', 'fuera del modo foto cada tira tiene su máscara'); } finally { ENT.modo = 'photo'; }
});

test('no se unen: mallas con LOD, con normales propias, partidas por splitMesh, visuales, horizonte; y nunca más de 65 000 vértices', () => {
  const q = (name, x, extra) => Object.assign({ name, mat: 'loose', v: [[x, 0, 0], [x + 1, 0, 0], [x, 1, 0]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 1, 2]] }, extra || {});
  assert.ok(K.kn5FusClave(q('12BANQ', 5), null, false));
  assert.equal(K.kn5FusClave(q('12BANQ', 5, { lod: [0, 40] }), null, false), null, 'LOD');
  assert.equal(K.kn5FusClave(q('12BANQ', 5, { n: [[0, 0, 1], [0, 0, 1], [0, 0, 1]] }), null, false), null, 'normales propias');
  assert.equal(K.kn5FusClave(q('12BANQ', 5), null, true), null, 'partida por splitMesh');
  assert.equal(K.kn5FusClave(q('SIDEVIS_BLEND_I', 5), null, false), null, 'visual');
  assert.equal(K.kn5FusClave(q('12BANQ', 5, { far: true }), null, false), null, 'horizonte');
  assert.equal(K.kn5FusClave(q('12BANQ', 5, { v: [], uv: [], f: [], fuera: { v: 3, f: 1 } }), null, false), null, 'fuera sin centro');
  // misma clave y bloque: una sola malla; otra clave, otro material, invisible o no, otro bloque: separadas
  const piezas = [q('1BANQ', 5), q('2BANQ', 9), q('3DBOT', 7), q('4BANQ', 6, { mat: 'verge' }), q('5BANQ', 8, { physOnly: true }), q('6BANQ', 250)];
  const FZ = K.kn5FusPlan(piezas.map(m => K.kn5FusClave(m, null, false)));
  assert.equal(FZ.n, 5); assert.equal(FZ.grupos.length, 1); assert.deepEqual(FZ.grupos[0].miembros, [0, 1]); assert.equal(FZ.grupos[0].nombre, '1BANQ');
  // tope de vértices: se abre otro grupo en el orden de las piezas
  const big = n => ({ clave: 'x', dueno: 0, nv: n, fan: false, nombre: 'n' + n });
  const P2 = K.kn5FusPlan([big(30000), big(30000), big(30000), big(100)]);
  assert.deepEqual(P2.grupos.map(g => g.miembros), [[0, 1], [2, 3]]);
  assert.ok(P2.grupos.every(g => g.nv <= K.FUS_MAX_V));
});
