// Fase 3 (preflight perf3_5km / perf3_8km en la PC): «nodo duplicado 38LOOSE ×2 / 10015GRAVEL ×2 / 100xxLOOSE ×2» y
// «mallas visibles muy extendidas: OBJECTS_ramas / OBJECTS_pozos / OBJECTS_monticulos / ROCKS_side r ≈ 1,8–3,3 km».
// Prueba con las funciones REALES de src/app.js (kn5NodeNames, chunkMesh, partVisMesh, splitMesh: el mismo orden que buildKN5)
// y mallas reales de Core.buildRoute. Sin navegador.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^(async )?function ' + nombre + '\\(', 'm').exec(src); assert.ok(m, 'falta ' + nombre);
  const fin = src.indexOf('\n}\n', m.index); assert.ok(fin > 0, 'sin cierre ' + nombre);
  return src.slice(m.index, fin + 2);
}
const umbral = /^function partVisMesh\(m, size = (\d+), rMin = (\d+)\)/m.exec(src); assert.ok(umbral, 'falta partVisMesh(m, size, rMin)');
const K = new Function(`let SPLIT_N = 0; const VIS_PART_M = ${umbral[1]}, VIS_PART_R = ${umbral[2]};\n${fuente('kn5NodeNames')}${fuente('chunkMesh')}${fuente('splitMesh')}${fuente('partVisMesh')}
  return { kn5NodeNames, chunkMesh, splitMesh, partVisMesh, VIS_PART_M, VIS_PART_R, reset: () => { SPLIT_N = 0; } };`)();
// kn5NodeNames tal como estaba en 285dfa1 (referencia: sin repetidos físicos el resultado nuevo debe ser idéntico)
function kn5NodeNamesViejo(meshes, reservados) {
  const usados = new Set(reservados || []), visto = new Set(), out = [];
  for (const m of meshes) usados.add(m.name);
  for (const m of meshes) {
    let nom = m.name;
    if (visto.has(nom) && !/^\d/.test(nom) && !/^AC_/.test(nom)) { let k = 2; while (usados.has(`${m.name}__${k}`)) k++; nom = `${m.name}__${k}`; usados.add(nom); }
    visto.add(nom); out.push(nom);
  }
  return out;
}
const Core = require('../src/core.js');
const PF = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/parametros_fisicos.json'), 'utf8')).costados.bordes_rio_grande.perfil_F;
const EMP = ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0'];
const CLAVES = ['GRAVEL', 'LOOSE', 'STONY', 'CLAY', 'ROAD'];
function ruta(L) {
  const LINE = []; for (let d = 0; d <= L; d += 50) LINE.push([d, 300 * Math.sin(d / 700)]);
  return Core.buildRoute({ pts: LINE, closed: false, width: 8, hSmooth: 0, height: (x, y) => 100 + 0.01 * x + 0.002 * y, ditch: 'both', profileOnly: false, sideVis: true,
    surfaceAt: d => CLAVES[Math.floor(d / 370) % CLAVES.length],
    bordes: { seed: 7, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad: { A: 0.35, B: 0.2, C: 0.2, D: 0.25 }, A: { cortes_cordon: 0 }, perfil_F: PF } });
}
// objetos visuales sueltos a lo largo del camino, como OBJECTS_ramas / ROCKS_side de app.js (una malla para todo el tramo)
function objetosALoLargo(r, nombre, cada = 6) {
  const m = { name: nombre, mat: 'boulder', v: [], uv: [], f: [], n: [] };
  for (let i = 0; i < r.n; i += cada) {
    const x = r.C[i][0] + 6, y = r.C[i][1] + 2, z = r.hs[i], b = m.v.length;
    m.v.push([x, y, z], [x + 0.4, y, z], [x, y + 0.4, z], [x, y, z + 0.3]); m.uv.push([0, 0], [1, 0], [0, 1], [0.5, 0.5]); m.n.push([0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
    m.f.push([b, b + 1, b + 3], [b + 1, b + 2, b + 3], [b + 2, b, b + 3], [b, b + 2, b + 1]);
  }
  return m;
}
const tuberia = meshes => { K.reset(); return meshes.flatMap(m => K.chunkMesh(m)).flatMap(m => K.partVisMesh(m)).flatMap(m => K.splitMesh(m)); };
const tuberiaVieja = meshes => { K.reset(); return meshes.flatMap(m => K.chunkMesh(m)).flatMap(m => K.splitMesh(m)); };
const radio = m => { const lo = [0, 1, 2].map(k => Math.min(...m.v.map(v => v[k]))), hi = [0, 1, 2].map(k => Math.max(...m.v.map(v => v[k]))), c = lo.map((a, k) => (a + hi[k]) / 2);
  return Math.max(...m.v.map(v => Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]))); };
const tri = (m, f) => f.map(i => [...m.v[i], ...m.uv[i]].map(x => x.toFixed(4)).join(',')).join('|');

test('tramo corto (0,47 km, como ux01): mismos nodos, nombres y geometría que el código anterior', () => {
  const r = ruta(470), ramas = objetosALoLargo(r, 'OBJECTS_ramas');
  assert.ok(radio(ramas) < K.VIS_PART_R, 'el objeto de prueba debe quedar bajo el umbral');
  const nuevo = tuberia([...r.meshes, ramas]), viejo = tuberiaVieja([...r.meshes, ramas]);
  assert.deepEqual(nuevo.map(m => m.name), viejo.map(m => m.name));
  nuevo.forEach((m, i) => { assert.deepEqual(m.v, viejo[i].v); assert.deepEqual(m.f, viejo[i].f); });
  assert.deepEqual(K.kn5NodeNames(nuevo, EMP), kn5NodeNamesViejo(viejo, EMP), 'nombres de nodo distintos sin colisión');
  const p = K.partVisMesh(ramas); assert.equal(p.length, 1); assert.equal(p[0], ramas, 'bajo el umbral devuelve la misma malla');
});

test('5 km: el acceso LOOSE numerado con el contador de GRAVEL repite un nombre físico; el nodo queda único y con la misma clave', () => {
  const r = ruta(5000), cuenta = new Map(); for (const m of r.meshes) cuenta.set(m.name, (cuenta.get(m.name) || 0) + 1);
  const rep = [...cuenta].filter(([n, c]) => c > 1 && /^\d/.test(n)).map(([n]) => n);
  assert.ok(rep.length > 0 && rep.every(n => /^\d+LOOSE$/.test(n)), `el fixture debe reproducir el LOOSE repetido de core.js: ${rep}`);
  const noms = K.kn5NodeNames(r.meshes, EMP), viejos = kn5NodeNamesViejo(r.meshes, EMP);
  assert.equal(new Set([...noms, ...EMP]).size, noms.length + EMP.length, 'quedan nodos repetidos');
  const visto = new Set(); let renombrados = 0;
  r.meshes.forEach((m, i) => {
    const clave = n => (/^\d+(\D.*)$/.exec(n) || [])[1];
    if (/^\d/.test(m.name)) assert.equal(clave(noms[i]), clave(m.name), `cambió la clave de superficie: ${m.name} → ${noms[i]}`);
    if (!visto.has(m.name)) assert.equal(noms[i], viejos[i], `la 1ª aparición de ${m.name} conserva el nombre`);
    else if (/^\d/.test(m.name)) { renombrados++; assert.match(noms[i], /^9\d{4}LOOSE$/); }
    visto.add(m.name);
  });
  assert.equal(renombrados, rep.reduce((s, n) => s + cuenta.get(n) - 1, 0));
  console.log(`# 5 km: ${rep.join(', ')} → ${noms.filter(n => /^9\d{4}/.test(n)).join(', ')}`);
});

test('8 km: rangos que se pisan (franjas del camino 9600+nn, chunkMesh 10000+n, huella 7000+i, sideToTerrain 8000+k) → nombres únicos', () => {
  const quad = (name, o) => ({ name, mat: 'gravel', v: [[o, 0, 0], [o + 1, 0, 0], [o + 1, 1, 0], [o, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], f: [[0, 1, 2], [0, 2, 3]] });
  const ms = [quad('10015GRAVEL', 0), quad('10015GRAVEL', 5), quad('10023LOOSE', 9), quad('90001LOOSE', 12), quad('10023LOOSE', 20), quad('SIDEVIS_L_1', 30), quad('SIDEVIS_L_1', 31)];
  assert.deepEqual(K.kn5NodeNames(ms, EMP), ['10015GRAVEL', '90001GRAVEL', '10023LOOSE', '90001LOOSE', '90002LOOSE', 'SIDEVIS_L_1', 'SIDEVIS_L_1__2']);
  assert.deepEqual(K.kn5NodeNames([quad('AC_START_0', 0), quad('AC_START_0', 1)]), ['AC_START_0', 'AC_START_0'], 'los puntos AC_* no se tocan');
});

test('partVisMesh: malla visual de 5 km repartida en nodos de ≤ 400 m sin cambiar vértices, triángulos, UV ni normales', () => {
  const r = ruta(5000), ramas = objetosALoLargo(r, 'OBJECTS_ramas'), r0 = radio(ramas);
  assert.ok(r0 > 1500, `fixture extendido: r=${r0.toFixed(0)} m`);
  const partes = K.partVisMesh(ramas);
  assert.ok(partes.length >= 10, `piezas: ${partes.length}`);
  assert.equal(partes[0].name, 'OBJECTS_ramas'); partes.slice(1).forEach((p, k) => assert.equal(p.name, `OBJECTS_ramas_T${k + 1}`));
  assert.equal(partes.reduce((s, p) => s + p.v.length, 0), ramas.v.length, 'vértices');
  assert.equal(partes.reduce((s, p) => s + p.f.length, 0), ramas.f.length, 'triángulos');
  for (const p of partes) { assert.equal(p.mat, ramas.mat); assert.equal(p.uv.length, p.v.length); assert.equal(p.n.length, p.v.length); assert.ok(radio(p) <= K.VIS_PART_M * Math.SQRT1_2 + 2, `${p.name} r=${radio(p).toFixed(0)}`); }
  const A = ramas.f.map(f => tri(ramas, f)).sort(), B = partes.flatMap(p => p.f.map(f => tri(p, f))).sort();
  assert.deepEqual(B, A, 'los triángulos (posición + UV) son los mismos');
  // normales: las que calcula buildKN5 (Core.computeNormals) por vértice, iguales antes y después
  const sinN = m => ({ v: m.v, f: m.f }), N0 = Core.computeNormals(sinN(ramas)), clave = v => v.join(',');
  const porPos = new Map(ramas.v.map((v, i) => [clave(v), N0[i]]));
  for (const p of partes) Core.computeNormals(sinN(p)).forEach((n, i) => assert.deepEqual(n, porPos.get(clave(p.v[i]))));
  // las mallas físicas (número + clave) y el horizonte no se parten aunque sean grandes
  for (const nm of ['7GRAVEL', 'far_terreno']) assert.equal(K.partVisMesh(Object.assign({}, ramas, { name: nm })).length, 1, nm);
  // un vértice suelto (sin triángulo) se perdería al partir: no se toca
  const suelto = Object.assign({}, ramas, { v: [...ramas.v, [0, 0, 0]], uv: [...ramas.uv, [0, 0]], n: [...ramas.n, [0, 0, 1]] });
  assert.equal(K.partVisMesh(suelto).length, 1);
  // en la tubería de buildKN5 los nodos siguen únicos
  const todo = tuberia([...r.meshes, ramas, objetosALoLargo(r, 'ROCKS_side', 4)]), noms = K.kn5NodeNames(todo, EMP);
  assert.equal(new Set(noms).size, noms.length);
  console.log(`# OBJECTS_ramas r=${r0.toFixed(0)} m → ${partes.length} nodos (r máx ${Math.max(...partes.map(radio)).toFixed(0)} m)`);
});
