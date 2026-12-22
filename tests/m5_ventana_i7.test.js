// M5-I7 (16/12/2026): generación por sector + halo para TODAS las mallas (camino, cunetas, costados, calcos, terreno, objetos).
// Con window.M5_VENTANA cada malla se recorta a las piezas del KN5 que pueden ser del sector o de su halo (v7Recortar en src/app.js).
// Se prueba con un recorrido SINTÉTICO (camino sinuoso de ~2,7 km + terreno de Core.buildTerrain + una malla visual larga) y el código
// real de app.js (chunkMesh/partVisMesh/splitMesh/kn5Piezas/kn5NodeNames y el bloque M5-I7, extraídos del fuente):
//   - las piezas que van al KN5 del sector k son IGUALES (nombre, material, vértices, UV, caras) a las de la generación completa;
//   - la lista de nombres de TODAS las piezas (y los nombres de nodo únicos) es la misma: los números de chunkMesh/splitMesh no cambian;
//   - las normales de las uniones de las piezas del sector son las mismas (el halo tiene todas las piezas vecinas);
//   - en la frontera entre dos sectores contiguos, armados en «procesos» distintos, los vértices y normales coinciden;
//   - se guarda bastante menos, y lo guardado no crece con el largo del recorrido (mismo sector, recorrido de 2,4 y 4,8 km);
//   - determinismo: dos recortes del mismo sector dan exactamente lo mismo.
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
assert.ok(ini > 0 && fin > ini, 'bloque M5-I7 en app.js');
const K = new Function('Core', ['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh', 'kn5ChunkCount', 'kn5Piezas', 'kn5SumaUniones', 'kn5NormalesUnion', 'kn5NodeNames'].map(fuente),
  APP.slice(ini, fin), 'return { splitMesh, chunkMesh, partVisMesh, kn5ChunkCount, kn5Piezas, kn5SumaUniones, kn5NormalesUnion, kn5NodeNames, v7Recortar, v7Guarda, V7_HALO_M };'].join('\n'))(Core);
const GROUND = m => !/^(TREES|OBJECTS|ROCKS|STONES|BIB|SIDEVIS|DECAL|far)/.test(m.name) && !/^(tuft|tree|leaves|leavesb|leavesc|usnea|bark|boulder|stone|fpost|brail|bsign|line)$/.test(m.mat) && !String(m.mat).startsWith('fade_');

// recorrido SINTÉTICO (no es geografía real)
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const ESC = new Map();
async function escenario(largo) {
  if (ESC.has(largo)) return ESC.get(largo);
  const pts = []; for (let d = 0; d <= largo; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  const res = Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 } });
  const xs = res.C.map(p => p[0]), ys = res.C.map(p => p[1]);
  const bbox = { minx: Math.min(...xs) - 80, miny: Math.min(...ys) - 80, maxx: Math.max(...xs) + 80, maxy: Math.max(...ys) + 80 };
  const ter = await Core.buildTerrain({ bbox, res: 4, margin: 60, segs: res.segs, height: h, heightS: h, edgeFix: true, flat: 3, blend: 12, depth: 0.15, surfAt: () => null });
  // malla visual de objetos a lo largo de todo el recorrido (como OBJECTS_monticulos: objetos sueltos, una malla para todo el tramo)
  const ob = { name: 'OBJECTS_prueba', mat: 'loose', v: [], uv: [], f: [] };
  for (let i = 0; i < res.n; i += 9) { const [x, y] = res.C[i], b = ob.v.length; ob.v.push([x + 6, y, 1], [x + 7, y, 1], [x + 6.5, y + 1, 1.5]); ob.uv.push([0, 0], [1, 0], [0, 1]); ob.f.push([b, b + 1, b + 2]); }
  // horizonte (far_): una malla de todo el recorrido que va siempre al KN5 principal
  const far = { name: 'far_prueba', mat: 'farland', far: true, v: [], uv: [], f: [] };
  for (let i = 0; i < res.n; i += 25) { const [x, y] = res.C[i], b = far.v.length; far.v.push([x + 900, y, 40], [x + 925, y, 40], [x + 912, y + 30, 60]); far.uv.push([0, 0], [1, 0], [0, 1]); far.f.push([b, b + 1, b + 2]); }
  const src = [...res.meshes, ...ter.meshes, ob, far];
  const e = { res, src, json: JSON.stringify(src) };
  ESC.set(largo, e); return e;
}
const copia = e => JSON.parse(e.json); // otro «proceso»: mallas nuevas, mismo contenido
function partir(src, plan) {
  const nChunk = K.kn5ChunkCount(src), pos = { gi: 0, k: 0 }, todas = [], dueno = [];
  for (const m of K.kn5Piezas(src, null, nChunk, [], null, pos)) { todas.push(m); dueno.push(m.fuera && m.fuera.v ? -2 : /^(far_|AC_)/.test(m.name) || m.far ? -1 : plan.dePieza(m)); } // como buildKN5
  return { todas, dueno };
}
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, !!m.physOnly, m.v, m.uv, m.f, m.ds || null, m.lod || null])).digest('hex');
const suma = piezas => { const U = K.kn5SumaUniones(0); for (const m of piezas) if (GROUND(m) && m.v.length) { const N = Core.computeNormals(m); for (let i = 0; i < m.v.length; i++) U.sumar(m.v[i], N[i][0], N[i][1], N[i][2]); } return U; };
const nv = ms => ms.reduce((a, m) => a + m.v.length, 0);
function recortar(e, largo, k) {
  const src = copia(e), V = Core.ventanaSector(e.res.C, e.res.dist, { largo, k }), G = K.v7Guarda(V);
  for (const m of src) K.v7Recortar(m, G);
  return src;
}

test('v7Recortar: el KN5 del sector sale de las mismas piezas (nombres, vértices, UV, caras) y con las mismas normales de unión', async () => {
  const e = await escenario(2400), plan = Core.planSectores(e.res.C, e.res.dist, { largo: 600 }), full = partir(copia(e), plan);
  const nombres = K.kn5NodeNames(full.todas.map(m => ({ name: m.name })), []), Ufull = suma(full.todas);
  assert.ok(plan.n >= 4);
  for (let k = 0; k < plan.n; k++) {
    const src = recortar(e, 600, k), ven = partir(src, plan);
    assert.equal(ven.todas.length, full.todas.length, `sector ${k + 1}: misma cantidad de piezas`);
    assert.deepEqual(ven.todas.map(m => m.name), full.todas.map(m => m.name), `sector ${k + 1}: mismos nombres de pieza`);
    assert.deepEqual(K.kn5NodeNames(ven.todas.map(m => ({ name: m.name })), []), nombres, 'mismos nombres de nodo');
    const Uven = suma(ven.todas); let nk = 0, comp = 0;
    full.todas.forEach((m, gi) => { if (full.dueno[gi] !== k) return; nk++; const w = ven.todas[gi];
      assert.equal(ven.dueno[gi], k, `${m.name}: del sector ${k + 1} y no se guardó`);
      assert.equal(firma(w), firma(m), `${m.name} distinta`);
      if (GROUND(m) && m.v.length) { const N = Core.computeNormals(m), A = K.kn5NormalesUnion(m, N, Ufull, { n: 0 }), B = K.kn5NormalesUnion(w, Core.computeNormals(w), Uven, { n: 0 });
        for (let i = 0; i < A.length; i++) { assert.ok(A[i] === B[i], `${m.name}: normal de unión ${i}`); comp++; } } });
    // ninguna pieza guardada cambió de dueño (las de otros sectores que quedaron son halo: el KN5 del sector no las lleva)
    ven.todas.forEach((w, gi) => { if (ven.dueno[gi] >= -1) assert.equal(ven.dueno[gi], full.dueno[gi], w.name); });
    assert.ok(nk > 20 && comp > 1000, `sector ${k + 1}: ${nk} piezas, ${comp} normales comparadas`);
    assert.ok(nv(src) < 0.8 * nv(JSON.parse(e.json)), `sector ${k + 1}: guarda menos vértices (${nv(src)})`);
  }
});

test('principal (k = -1): solo el horizonte far_, entero; en un sector el horizonte no se guarda', async () => {
  const e = await escenario(2400), plan = Core.planSectores(e.res.C, e.res.dist, { largo: 600 }), full = partir(copia(e), plan);
  const pr = partir(recortar(e, 600, -1), plan), s1 = partir(recortar(e, 600, 0), plan);
  assert.deepEqual(pr.todas.map(m => m.name), full.todas.map(m => m.name));
  full.todas.forEach((m, gi) => { if (full.dueno[gi] === -1) { assert.equal(pr.dueno[gi], -1); assert.equal(firma(pr.todas[gi]), firma(m), m.name); assert.equal(s1.dueno[gi], -2, 'el sector no guarda ' + m.name); }
    else assert.equal(pr.dueno[gi], -2, `${m.name} no va al principal`); });
  assert.ok(full.dueno.includes(-1), 'hay horizonte');
});

test('frontera entre sectores contiguos armados por separado: mismos vértices y normales en la costura', async () => {
  const e = await escenario(2400), plan = Core.planSectores(e.res.C, e.res.dist, { largo: 600 });
  const key = v => Math.round(v[0] * 1e4) + ',' + Math.round(v[1] * 1e4) + ',' + Math.round(v[2] * 1e4);
  const sector = k => { const src = recortar(e, 600, k), p = partir(src, plan), U = suma(p.todas), M = new Map();
    p.todas.forEach((m, gi) => { if (p.dueno[gi] !== k || !GROUND(m) || !m.v.length) return; const N = K.kn5NormalesUnion(m, Core.computeNormals(m), U, { n: 0 });
      m.v.forEach((v, i) => M.set(key(v), [N[3 * i], N[3 * i + 1], N[3 * i + 2]])); });
    return M; };
  let costura = 0;
  for (let k = 0; k + 1 < plan.n; k++) { const A = sector(k), B = sector(k + 1);
    for (const [p, na] of A) { const nb = B.get(p); if (!nb) continue; costura++; // vértice compartido por piezas de los dos sectores
      assert.ok(Math.hypot(na[0] - nb[0], na[1] - nb[1], na[2] - nb[2]) < 1e-9, `normal distinta en la costura ${k + 1}|${k + 2}: ${p}`); } }
  assert.ok(costura > 50, `hay vértices en las costuras (${costura})`);
});

test('lo guardado por sector no crece con el largo del recorrido; recortar dos veces da lo mismo', async () => {
  const corto = await escenario(2400), largo = await escenario(4800);
  const a = recortar(corto, 600, 1), b = recortar(largo, 600, 1);
  const va = nv(a), vb = nv(b), tot = nv(JSON.parse(largo.json));
  assert.ok(vb < 1.1 * va, `sector 2 con 2,4 km: ${va} vértices; con 4,8 km: ${vb}`);
  assert.ok(vb < 0.45 * tot, `con 4,8 km guarda ${vb} de ${tot}`);
  assert.equal(JSON.stringify(recortar(largo, 600, 1)), JSON.stringify(b), 'determinismo');
});

// Sin ventana nada cambia: las piezas del KN5 único de una pista corta salen idénticas con las funciones de antes de M5-I7
// (src/app.js de 8afea0a, leído con git) y con las de ahora. Sin git (copia suelta del repo) se saltea.
test('sin ventana: mismas piezas del KN5 que antes de M5-I7 (8afea0a), byte a byte', async (t) => {
  let viejo = null;
  try { viejo = require('child_process').execFileSync('git', ['-C', path.join(__dirname, '..'), 'show', '8afea0a:src/app.js'], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { t.skip('sin git o sin el commit 8afea0a: ' + e.message.split('\n')[0]); return; }
  const piezas = TXT => { const f = n => { const m = new RegExp('^function\\*? ' + n + '\\(', 'm').exec(TXT); let i = TXT.indexOf('{', m.index), d = 0;
      for (let j = i; j < TXT.length; j++) { const c = TXT[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return TXT.slice(m.index, j + 1); } };
    const a = TXT.indexOf('const V7_HALO_M'), b = TXT.indexOf('// FASE3 §10 (15/12/2026, memoria de exportar)');
    return new Function(['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh', 'kn5ChunkCount', 'kn5Piezas'].map(f), a > 0 ? TXT.slice(a, b) : '', 'return { kn5ChunkCount, kn5Piezas };'].join('\n'))(); };
  const e = await escenario(2400), hash = P => { const src = copia(e), H = crypto.createHash('sha256'); let n = 0;
    for (const m of P.kn5Piezas(src, null, P.kn5ChunkCount(src))) { H.update(firma(m)); n++; } return n + ':' + H.digest('hex'); };
  const antes = hash(piezas(viejo)), ahora = hash(piezas(APP));
  assert.equal(ahora, antes);
  assert.ok(+antes.split(':')[0] > 300, 'muchas piezas comparadas');
});

// Recorte temprano: con o.v7Temprano, Core.buildRouteAsync expone la lista de mallas mientras arma el camino y la app recorta las ya
// terminadas cada vez que cede el hilo (acá: en cada paso). El KN5 del sector sale igual que recortando al final.
test('recorte temprano dentro de buildRouteAsync: mismas piezas del sector que generando todo', async () => {
  const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  const args = () => ({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 } });
  const full = Core.buildRoute(args()), plan = Core.planSectores(full.C, full.dist, { largo: 600 }), P0 = partir(full.meshes, plan), k = 2;
  const T = { lista: null, C: null }, temprana = m => !m.stones && !(m.mat === 'grass' || /^side_[a-d]$/.test(m.mat));
  let G = null, pasadas = 0, antesDelFinal = 0;
  const res = await Core.buildRouteAsync({ ...args(), v7Temprano: T }, () => { if (!T.lista || !T.C) return; if (!G) G = K.v7Guarda(Core.ventanaSector(T.C, T.dist, { largo: 600, k }));
    pasadas++; for (const m of T.lista) if (temprana(m) && K.v7Recortar(m, G)) antesDelFinal++; }, 0);
  for (const m of res.meshes) K.v7Recortar(m, G);
  assert.ok(pasadas > 5 && antesDelFinal > 10, `se recortó mientras se armaba (${pasadas} pasadas, ${antesDelFinal} mallas)`);
  const P1 = partir(res.meshes, plan);
  assert.deepEqual(P1.todas.map(m => m.name), P0.todas.map(m => m.name));
  P0.todas.forEach((m, gi) => { if (P0.dueno[gi] === k) { assert.equal(P1.dueno[gi], k, m.name); assert.equal(firma(P1.todas[gi]), firma(m), m.name); } });
});
