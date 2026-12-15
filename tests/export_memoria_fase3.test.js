// FASE3 §10 (15/12/2026, Lucas: la exportación de 20 km dejó la pestaña colgada con 5,3 GB; la de 8 km llegó a 4,3–4,6 GB).
// 1) buildKN5 ya no arma todas las piezas (chunkMesh/partVisMesh/splitMesh) juntas: kn5Piezas las da de a una malla de origen.
//    Tienen que salir las MISMAS piezas, en el mismo orden y con los mismos nombres que la cadena de antes.
// 2) La suma de normales de las uniones pasó de un Map con clave de texto a una tabla en arreglos tipados (kn5SumaUniones +
//    kn5NormalesUnion): mismas normales, bit a bit, que el cálculo anterior (copiado abajo como referencia).
// 3) kn5MeshFinite acepta normales planas (Float64Array) con el mismo corte.
// 4) Perfil liviano arriba de 10 km (largoSet): matas y piedras 3D escalonadas; hasta 10 km no cambia.
// Todo con las funciones reales de src/app.js y src/exportkit.js, sin navegador.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
// toma la función por llaves balanceadas (sirve para function* y funciones de una línea)
function fuente(nombre) {
  const m = new RegExp('^(async )?function\\*? ' + nombre + '\\(', 'm').exec(src); assert.ok(m, 'falta ' + nombre);
  let d = 0, k = src.indexOf('{', src.indexOf(')', m.index));
  for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) break; }
  return src.slice(m.index, k + 1) + '\n';
}
const umbral = /^function partVisMesh\(m, size = (\d+), rMin = (\d+)\)/m.exec(src);
const K = new Function(`let SPLIT_N = 0;\n${['chunkMesh', 'splitMesh', 'partVisMesh', 'surfGenUVT', 'kn5ChunkCount', 'kn5Piezas', 'kn5SumaUniones', 'kn5NormalesUnion', 'kn5NormalesPlanas', 'kn5MeshFinite'].map(fuente).join('')}
  return { chunkMesh, splitMesh, partVisMesh, surfGenUVT, kn5ChunkCount, kn5Piezas, kn5SumaUniones, kn5NormalesUnion, kn5NormalesPlanas, kn5MeshFinite, reset: () => { SPLIT_N = 0; }, get n() { return SPLIT_N; } };`)();
const Core = require('../src/core.js');

// mallas de prueba: físicas largas (chunkMesh), una visual extendida (partVisMesh), una enorme (splitMesh), con ds (UV generada)
function cinta(name, mat, L, ancho, nx, conDs) {
  const m = { name, mat, v: [], uv: [], f: [], road: conDs || undefined, ds: conDs ? [] : undefined };
  const filas = Math.round(L / 4);
  for (let j = 0; j <= filas; j++) for (let i = 0; i <= nx; i++) {
    const d = j * 4, s = -ancho / 2 + ancho * i / nx, x = d, y = s + 40 * Math.sin(d / 300), z = 0.02 * d + 0.3 * Math.sin(i + j);
    m.v.push([x, y, z]); m.uv.push([i / nx, d / 8]); if (conDs) m.ds.push([d, s]);
  }
  for (let j = 0; j < filas; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; m.f.push([a, c, b], [b, c, e]); }
  return m;
}
function sueltos(name, mat, L) { // objetos chicos a lo largo (componentes separadas): partVisMesh los reparte
  const m = { name, mat, v: [], uv: [], f: [], n: [] };
  for (let d = 0; d < L; d += 9) { const b = m.v.length, x = d, y = 7 + 40 * Math.sin(d / 300);
    m.v.push([x, y, 0], [x + 0.4, y, 0], [x, y + 0.4, 0], [x, y, 0.3]); m.uv.push([0, 0], [1, 0], [0, 1], [0.5, 0.5]); m.n.push([0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
    m.f.push([b, b + 1, b + 3], [b + 1, b + 2, b + 3], [b + 2, b, b + 3], [b, b + 2, b + 1]); }
  return m;
}
const escena = () => [cinta('1GRAVEL', 'rs_0', 1600, 8, 6), cinta('2LOOSE', 'loose', 900, 3, 3), sueltos('OBJECTS_ramas', 'boulder', 1800),
  cinta('TERRAIN_A', 'grass', 2000, 120, 140, false), cinta('3ROAD', 'asphalt', 700, 7, 4, true), cinta('4GRAVEL', 'rs_1', 120, 8, 2)];
const firma = ms => ms.map(m => [m.name, m.mat, m.v.length, m.f.length, JSON.stringify(m.v), JSON.stringify(m.f), JSON.stringify(m.uv), JSON.stringify(m.ds || null), JSON.stringify(m.n || null)].join('#'));

test('kn5Piezas da las mismas piezas, en el mismo orden y con los mismos nombres que la cadena de antes', () => {
  const ms = escena(), uvT = ms.map(m => (m.ds ? 3 : 0));
  K.reset();
  const viejo = ms.map((m, k) => K.surfGenUVT(m, uvT[k])).flatMap(m => K.chunkMesh(m)).flatMap(m => K.partVisMesh(m)).flatMap(m => K.splitMesh(m));
  const finViejo = K.n;
  assert.ok(viejo.length > 20, 'la escena tiene que partirse en muchas piezas: ' + viejo.length);
  assert.ok(viejo.some(m => /^1\d{4}GRAVEL$/.test(m.name)), 'hay piezas renumeradas por chunkMesh');
  assert.ok(viejo.some(m => /^OBJECTS_ramas_T\d+$/.test(m.name)), 'hay piezas de partVisMesh');
  assert.ok(viejo.some(m => /^TERRAIN_A_\d+$/.test(m.name)), 'hay piezas de splitMesh (malla de más de 65 000 vértices)');
  K.reset(); const nChunk = K.kn5ChunkCount(ms);
  K.reset(); const nuevo = [...K.kn5Piezas(ms, uvT, nChunk)];
  assert.equal(K.n, finViejo, 'el contador queda igual que con la cadena');
  assert.deepEqual(nuevo.map(m => m.name), viejo.map(m => m.name));
  assert.deepEqual(firma(nuevo), firma(viejo));
  // dos pasadas seguidas (como buildKN5: una para nombres y controles, otra para escribir) dan lo mismo
  assert.deepEqual(firma([...K.kn5Piezas(ms, uvT, nChunk)]), firma(viejo));
  // la UV generada sale de surfGenUVT solo donde uvT lo pide
  const r3 = nuevo.find(m => m.mat === 'asphalt'); assert.ok(Math.abs(r3.uv[1][0] - r3.ds[1][1] / 3) < 1e-12);
});

// referencia: el cálculo de las normales de unión tal como estaba en buildKN5 (831ff57)
function unionesViejo(G) {
  const key = v => Math.round(v[0] * 50) + ',' + Math.round(v[1] * 50) + ',' + Math.round(v[2] * 50), acc = new Map(), own = new Map(), seamN = new Map();
  for (const m of G) { const N = Core.computeNormals(m); own.set(m, N); m.v.forEach((v, i) => { const k = key(v), q = acc.get(k); if (q) { q[0] += N[i][0]; q[1] += N[i][1]; q[2] += N[i][2]; q[3]++; } else acc.set(k, [N[i][0], N[i][1], N[i][2], 1]); }); }
  let seams = 0; for (const m of G) { const N = own.get(m); seamN.set(m, m.v.map((v, i) => { const q = acc.get(key(v)); if (!q || q[3] < 2) return N[i]; const L = Math.hypot(q[0], q[1], q[2]) || 1, a = [q[0] / L, q[1] / L, q[2] / L];
    if (a[0] * N[i][0] + a[1] * N[i][1] + a[2] * N[i][2] < 0.5) return N[i]; seams++; return a; })); }
  return { seamN, seams };
}

test('kn5SumaUniones + kn5NormalesUnion: las mismas normales (bit a bit) que el Map con clave de texto', () => {
  const ms = escena(); K.reset(); const piezas = [...K.kn5Piezas(ms, null, K.kn5ChunkCount(ms))];
  // uniones a propósito: una malla pegada al borde de otra, una vertical que comparte posiciones (descarta por ángulo) y -0
  const borde = cinta('5BANK', 'verge', 600, 2, 2); borde.v.forEach(v => { v[1] -= 5; }); piezas.push(borde);
  const pared = { name: '6WALL', mat: 'ditchwall', v: ms[0].v.slice(0, 40).map(v => [v[0], v[1], v[2]]).concat(ms[0].v.slice(0, 40).map(v => [v[0], v[1], v[2] - 1])), uv: [], f: [] };
  for (let i = 0; i < 39; i++) pared.f.push([i, i + 1, i + 40], [i + 1, i + 41, i + 40]); pared.uv = pared.v.map(() => [0, 0]); piezas.push(pared);
  piezas.push({ name: '7CERO', mat: 'loose', v: [[-0.001, -0.004, 0], [0.001, 0.004, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 1, 2]] }, { name: '8CERO', mat: 'loose', v: [[0.004, 0.001, 0], [-0.004, -0.001, 0], [1, 0, 0]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 2, 1]] });
  for (const m of piezas) for (const f of m.f) for (const i of f) assert.ok(m.v[i], m.name + ' índice ' + i);
  const ref = unionesViejo(piezas);
  assert.ok(ref.seams > 100, 'la escena tiene uniones: ' + ref.seams);
  for (const cap0 of [0, 10, 1e6]) { // con tabla chica crece varias veces: tiene que dar lo mismo
    const U = K.kn5SumaUniones(cap0);
    for (const m of piezas) { const N = Core.computeNormals(m); for (let i = 0; i < m.v.length; i++) U.sumar(m.v[i], N[i][0], N[i][1], N[i][2]); }
    const cuenta = { n: 0 };
    for (const m of piezas) {
      const F = K.kn5NormalesUnion(m, Core.computeNormals(m), U, cuenta), R = ref.seamN.get(m);
      assert.ok(F instanceof Float64Array && F.length === 3 * m.v.length);
      for (let i = 0; i < R.length; i++) for (let c = 0; c < 3; c++) if (!Object.is(F[3 * i + c], R[i][c])) assert.fail(`${m.name}[${i}][${c}]: ${F[3 * i + c]} ≠ ${R[i][c]} (cap0 ${cap0})`);
    }
    assert.equal(cuenta.n, ref.seams, 'misma cantidad de vértices de unión suavizados');
  }
});

test('kn5NormalesPlanas y kn5MeshFinite con normales planas: mismo corte que con arreglos', () => {
  const quad = { name: 'TREES_4', mat: 'tree', v: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], f: [[0, 1, 2], [0, 2, 3]] };
  const N = [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]];
  assert.deepEqual([...K.kn5NormalesPlanas(N)], N.flat());
  assert.equal(K.kn5MeshFinite(quad, K.kn5NormalesPlanas(N), true), true);
  assert.throws(() => K.kn5MeshFinite(quad, K.kn5NormalesPlanas([[0, 0, 1], [0, 0, 1], [0, Infinity, 1], [0, 0, 1]]), false), /TREES_4.*normal no finita en el vértice 2/);
  assert.throws(() => K.kn5MeshFinite(quad, K.kn5NormalesPlanas([[0, 0, 1], null, [0, 0, 1], [0, 0, 1]]), false), /TREES_4.*normal no finita en el vértice 1/);
});

test('perfil liviano: hasta 10 km no cambia nada; arriba, matas y piedras 3D al 40 % × 10/km (total como 10 km) y se avisa', () => {
  const ini = src.indexOf('const MAX_KM = 60, WARN_KM = 10;'), fin = src.indexOf('function kmCheck(km)');
  assert.ok(ini > 0 && fin > ini, 'falta el bloque del perfil liviano');
  const P = new Function(src.slice(ini, fin) + '\nreturn { LARGO, largoSet, largoTexto, WARN_KM };')();
  for (const km of [0, 0.47, 1, 5, 8, 10]) {
    const L = P.largoSet(km); assert.equal(L.on, false); assert.equal(L.tuft, 1); assert.equal(L.stones, 1); assert.equal(P.largoTexto(L), '', km + ' km no avisa');
  }
  for (const km of [10.01, 12, 20, 30, 60]) {
    const L = P.largoSet(km); assert.equal(L.on, true);
    assert.ok(L.tuft <= 0.4 && L.tuft > 0, km + ' km: ' + L.tuft); assert.equal(L.stones, L.tuft);
    assert.ok(Math.abs(L.tuft * km - 0.4 * P.WARN_KM) < 1e-9, 'la cantidad total queda como la de 10 km');
    const t = P.largoTexto(L); assert.match(t, /Perfil liviano/); assert.match(t, new RegExp(Math.round(L.tuft * 100) + ' %'));
  }
  assert.equal(P.largoSet(20).tuft, 0.2);
});
