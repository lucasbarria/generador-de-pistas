// M5-I2 (15/12/2026): «Exportar por sectores». El esqueleto (eje, alturas, semillas) es el de siempre, calculado una vez para todo
// el recorrido; las piezas del KN5 (chunkMesh/partVisMesh/splitMesh de src/app.js) son las MISMAS que en el KN5 único y cada una va
// al sector de la estación del eje más cercana a su centro (Core.planSectores). Se prueba con un recorrido SINTÉTICO de ~2,7 km
// (camino sinuoso + terreno de Core.buildTerrain) con el código real de app.js (se extraen las funciones por nombre):
//   - la suma de las piezas de todos los sectores es igual a la del KN5 único (nombres, vértices, UV, caras, superficies físicas);
//   - en las uniones entre sectores los vértices coinciden (≤ 1 mm) en camino, cunetas y terreno;
//   - las normales de las uniones salen iguales al KN5 único solo si la suma es de todo el recorrido (halo), como hace buildKN5.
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

// fuente de una función de nivel superior de app.js (hasta la llave que cierra la de apertura)
function fuente(nombre) {
  const m = new RegExp('^function\\*? ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let i = APP.indexOf('{', m.index), d = 0;
  for (let j = i; j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const K = new Function('Core', ['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh', 'kn5ChunkCount', 'kn5Piezas', 'kn5SumaUniones', 'kn5NormalesUnion', 'kn5NodeNames'].map(fuente),
  'return { splitMesh, chunkMesh, partVisMesh, kn5ChunkCount, kn5Piezas, kn5SumaUniones, kn5NormalesUnion, kn5NodeNames };'].join('\n'))(Core);
// mismo criterio de «malla de suelo» que buildKN5 (GROUND)
const GROUND = m => !/^(TREES|OBJECTS|ROCKS|STONES|BIB|SIDEVIS|DECAL|far)/.test(m.name) && !/^(tuft|tree|leaves|leavesb|leavesc|usnea|bark|boulder|stone|fpost|brail|bsign|line)$/.test(m.mat) && !String(m.mat).startsWith('fade_');

// recorrido SINTÉTICO (no es geografía real): eje sinuoso de ~2,7 km con relieve suave
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
let ESC = null;
async function escenario() {
  if (ESC) return ESC;
  const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  const res = Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 } });
  const xs = res.C.map(p => p[0]), ys = res.C.map(p => p[1]);
  const bbox = { minx: Math.min(...xs) - 80, miny: Math.min(...ys) - 80, maxx: Math.max(...xs) + 80, maxy: Math.max(...ys) + 80 };
  const ter = await Core.buildTerrain({ bbox, res: 4, margin: 60, segs: res.segs, height: h, heightS: h, edgeFix: true, flat: 3, blend: 12, depth: 0.15, surfAt: () => null });
  const src = [...res.meshes, ...ter.meshes];
  return (ESC = { res, src });
}
// piezas del KN5 único (pasada completa) y, por sector, las que arma kn5Piezas con 'solo' (como buildKN5 en modo sectores)
function partir(src, plan) {
  const nChunk = K.kn5ChunkCount(src), marcas = [], pos = { gi: 0, k: 0 }, todas = [], dueno = [], fuenteDe = [];
  for (const m of K.kn5Piezas(src, null, nChunk, marcas, null, pos)) { todas.push(m); dueno.push(plan.dePieza(m)); fuenteDe.push(pos.k); }
  const sectores = Array.from({ length: plan.n + 1 }, () => ({ gi: new Set(), src: new Set(), piezas: [] }));
  dueno.forEach((s, gi) => { sectores[s + 1].gi.add(gi); sectores[s + 1].src.add(fuenteDe[gi]); });
  for (const q of sectores) { const p2 = { gi: 0, k: 0 }; for (const m of K.kn5Piezas(src, null, nChunk, marcas, q.src, p2)) if (q.gi.has(p2.gi)) q.piezas.push([p2.gi, m]); }
  return { todas, dueno, sectores };
}
const firmaPieza = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, !!m.physOnly, m.v, m.uv, m.f, m.lod || null])).digest('hex');

test('planSectores: sectores de 1,2 km a lo largo del eje; el dueño es la estación más cercana', async () => {
  const { res } = await escenario();
  const P = Core.planSectores(res.C, res.dist, { largo: 1200 });
  assert.equal(P.n, Math.round(res.dist[res.dist.length - 1] / 1200));
  assert.deepEqual(P.bordes[0], [0, 1200]); assert.equal(P.bordes[P.n - 1][1], res.dist[res.dist.length - 1]);
  // cada estación es dueña de su propio lugar (la más cercana es ella misma o una a la misma distancia)
  for (let i = 0; i < res.C.length; i += 7) assert.equal(P.de(res.C[i][0], res.C[i][1]), P.deD(res.dist[i]), `estación ${i}`);
  // un punto a 30 m del eje pertenece al sector de la estación más cercana (búsqueda por fuerza bruta)
  for (let i = 3; i < res.C.length; i += 41) { const x = res.C[i][0] + 21, y = res.C[i][1] - 21; let b = -1, bd = Infinity;
    res.C.forEach((c, q) => { const d2 = (c[0] - x) ** 2 + (c[1] - y) ** 2; if (d2 < bd) { bd = d2; b = q; } });
    assert.equal(P.de(x, y), P.deD(res.dist[b])); }
});

for (const largo of [1200, 800]) test(`sectores de ${largo} m: la suma de las piezas de los sectores es el KN5 único (nombres, vértices, UV, caras, superficies)`, async () => {
  const { src, res } = await escenario();
  const P = Core.planSectores(res.C, res.dist, { largo });
  const { todas, sectores } = partir(src, P);
  assert.ok(P.n >= 2, 'hay al menos dos sectores');
  const vistos = new Map();
  for (const q of sectores) for (const [gi, m] of q.piezas) { assert.ok(!vistos.has(gi), `pieza ${gi} en dos sectores`); vistos.set(gi, firmaPieza(m)); }
  assert.equal(vistos.size, todas.length, 'todas las piezas están en algún KN5');
  todas.forEach((m, gi) => assert.equal(vistos.get(gi), firmaPieza(m), `pieza ${gi} (${m.name}) distinta`));
  for (let k = 0; k < P.n; k++) assert.ok(sectores[k + 1].piezas.length > 0, `el sector ${k + 1} tiene piezas`);
  // nombres de nodo únicos entre TODOS los KN5 (los calcula una vez buildKN5 sobre las piezas globales)
  const nombres = K.kn5NodeNames(todas.map(m => ({ name: m.name })), []); assert.equal(new Set(nombres).size, nombres.length);
  // superficies físicas: las mismas claves (número + CLAVE) en el total
  const claves = ms => [...new Set(ms.filter(m => /^\d+[A-Z]/.test(m.name)).map(m => m.name.replace(/^\d+/, '')))].sort();
  assert.deepEqual(claves(sectores.flatMap(q => q.piezas.map(p => p[1]))), claves(todas));
  // las piezas físicas no pasan de una celda de 100 m (chunkMesh): ninguna se parte entre sectores
  for (const q of sectores) for (const [, m] of q.piezas) if (/^\d+[A-Z]/.test(m.name) && m.f.length >= 400) {
    const xs = m.v.map(v => v[0]), ys = m.v.map(v => v[1]); assert.ok(Math.max(...xs) - Math.min(...xs) < 150 && Math.max(...ys) - Math.min(...ys) < 150, m.name); }
});

test('uniones entre sectores: camino, cunetas y terreno con vértices coincidentes (≤ 1 mm), sin huecos', async () => {
  const { src, res } = await escenario();
  const P = Core.planSectores(res.C, res.dist, { largo: 800 }), { sectores } = partir(src, P);
  const key = v => Math.round(v[0] * 1e4) + ',' + Math.round(v[1] * 1e4) + ',' + Math.round(v[2] * 1e4); // 0,1 mm
  const aristas = piezas => { const E = new Map(); for (const [, m] of piezas) if (GROUND(m)) for (const f of m.f) for (let e = 0; e < 3; e++) {
    const a = key(m.v[f[e]]), b = key(m.v[f[(e + 1) % 3]]), k = a < b ? a + '|' + b : b + '|' + a; E.set(k, (E.get(k) || 0) + 1); } return E; };
  const global = aristas(sectores.flatMap(q => q.piezas));
  const verts = sectores.map(q => { const S = []; for (const [, m] of q.piezas) if (GROUND(m)) for (const v of m.v) S.push(v); return S; });
  let costura = 0, peor = 0, familias = new Set();
  for (let s = 1; s < sectores.length; s++) {
    const E = aristas(sectores[s].piezas), otros = new Map();
    verts.forEach((S, t) => { if (t !== s) for (const v of S) otros.set(key(v), v); });
    for (const [k, c] of E) if (c === 1 && global.get(k) >= 2) { // borde en el sector, interior en el recorrido entero = costura
      costura++; for (const p of k.split('|')) { const w = otros.get(p); assert.ok(w, `vértice de costura sin pareja en otro sector: ${p}`);
        const v = p.split(',').map(Number).map(x => x / 1e4); peor = Math.max(peor, Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2])); } }
    for (const [, m] of sectores[s].piezas) if (GROUND(m)) familias.add(m.name.replace(/^\d+/, '').replace(/_\d+$/, ''));
  }
  assert.ok(costura > 50, `hay costuras entre sectores para revisar (${costura} aristas)`);
  assert.ok(peor <= 0.001, `diferencia máxima en las uniones: ${peor} m`);
  for (const f of ['ROAD', 'GRASS']) assert.ok([...familias].some(x => x.includes(f)), `se revisaron mallas ${f}`);
});

test('normales de las uniones: sumadas en todo el recorrido (halo) = KN5 único; solo con el sector, cambian en el borde', async () => {
  const { src, res } = await escenario();
  const P = Core.planSectores(res.C, res.dist, { largo: 800 }), { todas, dueno } = partir(src, P);
  const suma = piezas => { const U = K.kn5SumaUniones(0); for (const m of piezas) if (GROUND(m)) { const N = Core.computeNormals(m); for (let i = 0; i < m.v.length; i++) U.sumar(m.v[i], N[i][0], N[i][1], N[i][2]); } return U; };
  const Ug = suma(todas), porSector = new Map();
  let iguales = 0, distintas = 0;
  todas.forEach((m, gi) => { if (!GROUND(m)) return; const N0 = Core.computeNormals(m);
    const A = K.kn5NormalesUnion(m, N0, Ug, { n: 0 }); // así lo hace buildKN5 en los dos modos
    if (!porSector.has(dueno[gi])) porSector.set(dueno[gi], suma(todas.filter((x, j) => dueno[j] === dueno[gi])));
    const B = K.kn5NormalesUnion(m, N0, porSector.get(dueno[gi]), { n: 0 });
    for (let i = 0; i < A.length; i++) if (Math.abs(A[i] - B[i]) > 1e-9) distintas++; else iguales++; });
  assert.ok(distintas > 0, 'sin el halo, las normales del borde de un sector cambian (corte de luz en la unión)');
  assert.ok(iguales > 20 * distintas, `solo cambian en los bordes (${distintas} de ${iguales + distintas})`);
});

test('models_<layout>.ini: sin sectores, el mismo texto de antes; con sectores lista el principal, los sectores y el de salida', () => {
  const modelsIni = new Function(fuente('modelsIni') + '; return modelsIni;')();
  const antes = (slug, id) => `[MODEL_0]\r\nFILE=${slug}.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n\r\n[MODEL_1]\r\nFILE=${slug}_${id}.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n`;
  assert.equal(modelsIni(['pista.kn5', 'pista_ida.kn5']), antes('pista', 'ida'));
  const t = modelsIni(['pista.kn5', 'pista_s01.kn5', 'pista_s02.kn5', 'pista_vuelta.kn5']);
  assert.deepEqual([...t.matchAll(/^\[MODEL_(\d+)\]\r\nFILE=(.+)\r$/gm)].map(m => [+m[1], m[2]]), [[0, 'pista.kn5'], [1, 'pista_s01.kn5'], [2, 'pista_s02.kn5'], [3, 'pista_vuelta.kn5']]);
  const SECTOR_M = +/const SECTOR_M = (\d+)/.exec(APP)[1]; assert.equal(SECTOR_M % 400, 0, 'el sector cierra con las texturas del camino (80 m) y de los costados (100 m)');
});
