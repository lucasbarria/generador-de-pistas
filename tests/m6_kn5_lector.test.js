// M6-A: lector KN5 seguro (src/kn5_lector.js) + escritor (src/kn5_escritor.js) sobre las fixtures propias de
// tests/fixtures/m6 (generadas con tools/m6/generar_fixtures_kn5.js; ninguna es Parque Nacional ni una pista real).
// Todo corre en Node, sin navegador. La ida y vuelta con el buildKN5 real está en m6_kn5_buildkn5_ida_vuelta.test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../src/kn5_lector.js');
const E = require('../src/kn5_escritor.js');

const ROOT = path.join(__dirname, '..');
const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const KN5S = ['f01_simple.kn5', 'f02_carretera_terreno.kn5', 'f03_multimaterial_v6.kn5', 'f04_texturas_externas.kn5', 'f05_objetos_vegetacion.kn5', 'f06_nombres_genericos.kn5', 'f07_recursos_faltantes.kn5', 'f09_geometria_compleja.kn5'];
const iguales = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const malla = (M, nombre) => M.mallas.find(n => n.nombre === nombre);
const crudo = (M, n) => M.fuente.subarray(n.vOff, n.iOff + n.ni * 2);

// lectura de referencia: tools/kn5_auditoria.py (la que usa el preflight), para no validar el lector contra sí mismo
function auditoriaPy(f) {
  const code = 'import sys,json; sys.path.insert(0, sys.argv[1]); from kn5_auditoria import auditar; i,p=auditar(open(sys.argv[2],"rb").read()); print(json.dumps({"i":i,"p":p}))';
  return JSON.parse(execFileSync('python3', ['-c', code, path.join(ROOT, 'tools'), f], { encoding: 'utf8' }));
}

test('M6-A: las 8 fixtures KN5 se leen y los conteos coinciden con la auditoría Python del repo', () => {
  for (const f of KN5S) {
    const M = L.leer(leerFx(f)), I = L.inventario(M), py = auditoriaPy(path.join(FX, f)).i;
    assert.equal(I.conteos.mallas, py.mallas, `${f}: mallas`);
    assert.equal(I.conteos.materiales, py.materiales, `${f}: materiales`);
    assert.equal(I.conteos.texturas, py.texturas, `${f}: texturas`);
    assert.equal(I.conteos.triangulos, py.triangulos, `${f}: triángulos`);
    assert.equal(I.conteos.vertices, py.vertices, `${f}: vértices`);
    assert.equal(I.version, py.version, `${f}: versión`);
    assert.equal(py.lectura, 'completa', `${f}: la auditoría Python lee el archivo entero`);
    assert.ok(I.mallas.every(m => m.id && typeof m.id === 'string'), `${f}: ids`);
    assert.equal(new Set(I.nodos.map(n => n.id)).size, I.nodos.length, `${f}: ids de nodo únicos`);
  }
});

test('M6-A: ida y vuelta lector → escritor sin cambios da el MISMO archivo byte a byte (8 fixtures, v5 y v6)', () => {
  for (const f of KN5S) { const b = leerFx(f); assert.ok(iguales(E.escribir(L.leer(b)), b), `${f}: la reescritura cambió bytes`); }
});

test('M6-A f01 (buildKN5 real): inventario, coordenadas, nodos de AC y texturas DDS sin copiar', () => {
  const b = leerFx('f01_simple.kn5'), M = L.leer(b), I = L.inventario(M);
  assert.equal(I.version, 5); assert.equal(I.conteos.mallas, 2);
  assert.deepEqual(I.nodos.filter(n => n.especialAC).map(n => n.nombre).sort(), ['AC_HOTLAP_START_0', 'AC_PIT_0', 'AC_START_0']);
  // buildKN5 escribe (x, y, z)_gen como (x, z, -y)_AC: el quad ZZA_1 (0..4 × 0..4 en el plano del generador) queda en z ∈ [-4, 0]
  const a = I.mallas.find(m => m.nombre === 'ZZA_1');
  assert.deepEqual(a.bboxMundo, { min: [0, 0, -4], max: [4, 0, 0] });
  assert.equal(a.material, 'zz_a');
  for (const t of I.texturas) { assert.equal(t.tipo, 'DDS'); assert.equal(t.ancho, 16); assert.equal(t.alto, 16); assert.ok(t.valida); assert.equal(t.usadaPor.length, 1); }
  // diferida: la textura es una vista sobre el mismo buffer (no se copió ni decodificó)
  const v = L.textura(M, 'zz_a.dds'); assert.equal(v.buffer, M.fuente.buffer); assert.equal(String.fromCharCode(...v.subarray(0, 4)), 'DDS ');
  assert.ok(M.texturas.every(t => !('datos' in t)), 'el lector no guarda copias de las texturas');
  const { mallas, vacios } = L.mallasParaGenerador(M);
  assert.deepEqual(mallas.find(m => m.name === 'ZZA_1').v.map(p => p.map(x => +x.toFixed(5))), [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]], 'vuelve a coordenadas del generador');
  const st = vacios.find(e => e[0] === 'AC_START_0'); assert.deepEqual(st[1].map(x => +x.toFixed(4)), [0, 2, 0.5]); assert.deepEqual(st[2].map(x => +x.toFixed(4)), [0, 1]);
});

test('M6-A f02/f09: superficie física por nombre — recuperada con surfaces.ini, inferida sin él', () => {
  const M = L.leer(leerFx('f02_carretera_terreno.kn5'));
  const sin = L.inventario(M), con = L.inventario(M, { surfaces: '[SURFACE_0]\nKEY=ROAD\n[SURFACE_1]\nKEY=GRASS\n' });
  assert.deepEqual(sin.mallas.find(m => m.nombre === '1ROAD').superficie, { numero: 1, key: 'ROAD', certeza: 'inferido' });
  assert.deepEqual(con.mallas.find(m => m.nombre === '2GRASS').superficie, { numero: 2, key: 'GRASS', certeza: 'recuperado' });
  assert.equal(con.mallas.find(m => m.nombre === '4DITCH').superficie.certeza, 'sin KEY en surfaces.ini');
  // claves largas: con surfaces.ini gana la KEY más larga que coincide (DITCHGRAVEL y no GRAVEL/DITCH)
  assert.equal(L.superficieDeNombre('10016DITCHGRAVEL', ['DITCH', 'GRAVEL', 'DITCHGRAVEL']).key, 'DITCHGRAVEL');
  assert.equal(L.superficieDeNombre('SIDEVIS_BLEND_DWALLGR_3', ['ROAD']), null, 'sin dígitos al principio no es física');
  const I9 = L.inventario(L.leer(leerFx('f09_geometria_compleja.kn5')));
  const keys = new Set(I9.mallas.map(m => m.superficie && m.superficie.key).filter(Boolean));
  for (const k of ['ROAD', 'GRAVEL', 'GRASS']) assert.ok(keys.has(k), `f09 debería tener física ${k}: ${[...keys]}`);
});

test('M6-A f03: versión 6, shaders de Kunos, blend/alphaTest/depth y propiedades', () => {
  const I = L.inventario(L.leer(leerFx('f03_multimaterial_v6.kn5')));
  assert.equal(I.version, 6); assert.equal(I.extra, 0);
  const m = Object.fromEntries(I.materiales.map(x => [x.nombre, x]));
  assert.equal(m.pasto_ml.shader, 'ksMultilayer_fresnel_nm'); assert.equal(m.pasto_ml.mapas.length, 7);
  assert.equal(m.arbol.alphaTest, true); assert.equal(m.fundido.blend, 1); assert.equal(m.fundido.depth, 1); assert.equal(m.pasto_ks.blend, 2);
  assert.ok(Math.abs(m.cordon.propiedades.fresnelC - 0.04) < 1e-6);
  assert.deepEqual(I.texturas.find(t => t.nombre === 'detalle.dds').usadaPor.sort(), ['pasto_ml.txDetailA', 'pasto_ml.txDetailB', 'pasto_ml.txDetailG', 'pasto_ml.txDetailR']);
});

test('M6-A f04 + f07: texturas externas (en la carpeta) vs faltantes (en ningún lado)', () => {
  const ext = fs.readdirSync(path.join(FX, 'f04_externas')).map(f => ({ ruta: 'f04_externas/' + f, bytes: 1 }));
  const C = L.analizarCarpeta([{ ruta: 'f04_texturas_externas.kn5', bytes: 3975 }, ...ext]);
  const r4 = L.resolverTexturas(L.inventario(L.leer(leerFx('f04_texturas_externas.kn5'))), C);
  assert.deepEqual(r4.map(x => x.estado), ['embebida', 'externa', 'externa', 'externa']);
  assert.equal(r4.find(x => x.textura === 'valla_nm.dds').ruta, 'f04_externas/valla_nm.dds');
  const M7 = L.leer(leerFx('f07_recursos_faltantes.kn5')), I7 = L.inventario(M7);
  assert.deepEqual(L.resolverTexturas(I7, L.analizarCarpeta([])).filter(x => x.estado === 'faltante').map(x => x.textura), ['road_nm_FALTA.dds', 'grass_FALTA.dds']);
  assert.ok(I7.avisos.some(a => a.tipo === 'material inválido' && /OBJ_SIN_MATERIAL/.test(a.detalle)));
  assert.equal(I7.mallas.find(m => m.nombre === 'OBJ_SIN_MATERIAL').material, null);
});

test('M6-A f05: jerarquía con transformaciones de mundo, malla con huesos e IDs estables', () => {
  const M = L.leer(leerFx('f05_objetos_vegetacion.kn5')), I = L.inventario(M);
  // TREE_3 está dentro de VEGETACION/TREE_GRP_3, trasladado a (21, 0.5, 26) y rotado 1,2 rad: su caja de mundo se mueve con él
  const t3 = I.mallas.find(m => m.nombre === 'TREE_3');
  assert.equal(t3.id, '/f05/VEGETACION/TREE_GRP_3/TREE_3');
  assert.ok(t3.bboxMundo.min[0] > 19 && t3.bboxMundo.max[0] < 23 && t3.bboxMundo.min[2] > 24 && t3.bboxMundo.max[2] < 28, JSON.stringify(t3.bboxMundo));
  assert.ok(Math.abs(t3.bboxMundo.min[1] - 0.5) < 1e-6 && Math.abs(t3.bboxMundo.max[1] - 8.5) < 1e-6, 'altura 0,5 + 8 m');
  assert.deepEqual(t3.lod, [0, 400]); assert.equal(t3.transparente, true);
  const flag = malla(M, 'FLAG_SKIN');
  assert.equal(flag.clase, 3); assert.equal(flag.huesos.length, 2); assert.deepEqual([...flag.misterio], [1, 2, 3, 4, 5, 6, 7, 8]);
  const g = L.mallaGeometria(M, flag); assert.equal(g.pesos.length, flag.nv * 4); assert.equal(g.pesos[0], 1);
  const { mallas, omitidas } = L.mallasParaGenerador(M);
  assert.deepEqual(omitidas.map(o => o.id), ['/f05/FLAG_SKIN']); assert.equal(mallas.length, I.conteos.mallas - 1);
  // misma posición de mundo que el inventario (la jerarquía se aplanó bien)
  const tg = mallas.find(m => m.name === 'TREE_3'), zs = tg.v.map(p => p[2]); assert.ok(Math.abs(Math.min(...zs) - 0.5) < 1e-6);
  // IDs: estables entre dos lecturas
  assert.deepEqual(L.inventario(L.leer(leerFx('f05_objetos_vegetacion.kn5'))).nodos.map(n => n.id), I.nodos.map(n => n.id));
});

test('M6-A f06: nombres genéricos y repetidos → IDs distintos, sin superficie inventada', () => {
  const I = L.inventario(L.leer(leerFx('f06_nombres_genericos.kn5')));
  const ids = I.mallas.filter(m => m.nombre === 'Object001').map(m => m.id);
  assert.deepEqual(ids, ['/Scene Root/Object001', '/Scene Root/Object001#1']);
  assert.ok(I.mallas.every(m => m.superficie === null), 'ningún nombre empieza con dígitos: no hay física que recuperar');
});

// ---------- f08: archivos corruptos o maliciosos ----------
const CODIGOS = new Set(['FIRMA', 'VERSION', 'TRUNCADO', 'ESTRUCTURA', 'LIMITE', 'CANCELADO', 'ENTRADA']);
function soloKN5Error(fn, msg) { try { fn(); return null; } catch (e) { assert.ok(e instanceof L.KN5Error, `${msg}: ${e && e.name}: ${e && e.message}`); assert.ok(CODIGOS.has(e.codigo), e.codigo); assert.ok(e.message.length > 10); return e; } }

test('M6-A f08 (corrupto): truncado en CUALQUIER byte → KN5Error claro (nunca otra excepción)', () => {
  const b = leerFx('f02_carretera_terreno.kn5');
  for (let n = 0; n < b.length; n += n < 400 ? 1 : 37) { const e = soloKN5Error(() => L.leer(b.subarray(0, n)), `corte en ${n}`); assert.ok(e, `corte en ${n} no dio error`); }
  const e = soloKN5Error(() => L.leer(b.subarray(0, b.length - 3)), 'corte final'); assert.equal(e.codigo, 'TRUNCADO'); assert.match(e.message, /byte \d+/);
});

test('M6-A f08 (corrupto): firma, versión, conteos gigantes, clase de nodo, cadenas e índices', () => {
  const b = leerFx('f01_simple.kn5'), mod = (f) => { const c = new Uint8Array(b); f(new DataView(c.buffer)); return c; };
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setUint8(0, 0x53))), 'firma').codigo, 'FIRMA');
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(6, 7, true))), 'versión').codigo, 'VERSION');
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(10, 0x7fffffff, true))), 'nTex').codigo, 'LIMITE');
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(10, 15000, true))), 'nTex que no entra').codigo, 'TRUNCADO');
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(10, -1, true))), 'nTex negativo').codigo, 'ESTRUCTURA');
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(18, 1e9, true))), 'cadena enorme').codigo, 'ESTRUCTURA');
  // clase de nodo inválida en la raíz
  const M = L.leer(b), raizOff = Buffer.from(b).lastIndexOf(Buffer.from('f01_simple')) - 8; // i32 clase · i32 largo · «f01_simple»
  assert.equal(soloKN5Error(() => L.leer(mod(d => d.setInt32(raizOff, 9, true))), 'clase').codigo, 'ESTRUCTURA');
  // índice fuera de rango: se lee (para diagnosticar) pero se marca y no pasa al generador
  const n = M.mallas[0], c = mod(d => d.setUint16(n.iOff, 999, true)), M2 = L.leer(c);
  assert.ok(M2.avisos.some(a => a.tipo === 'índice fuera de rango'));
  assert.equal(M2.mallas[0].indicesValidos, false);
  assert.ok(L.mallasParaGenerador(M2).omitidas.some(o => o.motivo === 'índices inválidos'));
  // el escritor se niega a escribir esa geometría si se la quiere regenerar
  M2.mallas[0].geometria = L.mallaGeometria(M2, M2.mallas[0]);
  assert.throws(() => E.escribir(M2), /índice 999 fuera de rango/);
  // NaN en vértices: aviso
  const c3 = mod(d => d.setFloat32(n.vOff, NaN, true)); assert.ok(L.leer(c3).avisos.some(a => a.tipo === 'valores NaN/inf'));
  assert.equal(soloKN5Error(() => L.leer('no soy bytes'), 'entrada').codigo, 'ENTRADA');
});

test('M6-A f08 (corrupto): 400 mutaciones aleatorias de bytes → resultado o KN5Error, nunca cuelgue ni excepción cruda', () => {
  const b = leerFx('f05_objetos_vegetacion.kn5'); let semilla = 12345; const rnd = () => (semilla = (semilla * 1103515245 + 12345) >>> 0) / 4294967296;
  let errores = 0; const t0 = Date.now();
  for (let k = 0; k < 400; k++) {
    const c = new Uint8Array(b); for (let j = 0; j < 1 + (k % 6); j++) c[Math.floor(rnd() * c.length)] = Math.floor(rnd() * 256);
    if (soloKN5Error(() => { const M = L.leer(c); L.inventario(M); }, `mutación ${k}`)) errores++;
  }
  assert.ok(Date.now() - t0 < 20000, 'tardó demasiado');
  console.log(`# mutaciones: ${errores}/400 rechazadas con KN5Error, el resto se leyó (con avisos si corresponde)`);
});

test('M6-A límites configurables y cancelación (síncrona y asíncrona)', async () => {
  const b = leerFx('f09_geometria_compleja.kn5');
  assert.equal(soloKN5Error(() => L.leer(b, { limites: { maxBytes: 1000 } }), 'maxBytes').codigo, 'LIMITE');
  assert.equal(soloKN5Error(() => L.leer(b, { limites: { maxVerticesMalla: 100 } }), 'maxVerticesMalla').codigo, 'LIMITE');
  assert.equal(soloKN5Error(() => L.leer(b, { limites: { maxNodos: 5 } }), 'maxNodos').codigo, 'LIMITE');
  const f5 = leerFx('f05_objetos_vegetacion.kn5');
  assert.equal(soloKN5Error(() => L.leer(f5, { limites: { maxProfundidad: 2 } }), 'profundidad').codigo, 'LIMITE');
  assert.equal(soloKN5Error(() => L.leer(b, { signal: { aborted: true } }), 'cancelado').codigo, 'CANCELADO');
  // asíncrona: se cancela DESPUÉS de empezar (el lector cede el hilo y mira la señal)
  // (KN5 sintético con 5000 nodos para que haya varias pausas durante la lectura)
  const hijos = []; for (let k = 0; k < 5000; k++) hijos.push({ clase: 1, nombre: 'n' + k, activo: 1, hijos: [] });
  const muchos = E.escribir({ version: 5, texturas: [], materiales: [], raiz: { clase: 1, nombre: 'r', activo: 1, hijos } });
  const ctl = new AbortController(); let pausas = 0; const p = L.leerAsync(muchos, { signal: ctl.signal, limites: { cederCadaMs: 0 } }); setImmediate(() => { pausas++; ctl.abort(); });
  await assert.rejects(p, e => e instanceof L.KN5Error && e.codigo === 'CANCELADO');
  assert.equal(pausas, 1);
  assert.equal((await L.leerAsync(muchos)).nodos.length, 5001);
  const M = await L.leerAsync(b); assert.equal(M.mallas.length, L.leer(b).mallas.length);
});

// ---------- prueba fundamental (a nivel formato): modificar UNA zona y conservar el resto ----------
test('M6-A: editar solo la malla 10002ROAD de f09 → cambia esa malla; el resto, materiales y texturas quedan idénticos', () => {
  const b = leerFx('f09_geometria_compleja.kn5'), M = L.leer(b), n = malla(M, '10002ROAD');
  assert.ok(n, 'f09 debe tener 10002ROAD');
  const g = L.mallaGeometria(M, n); for (let i = 1; i < g.pos.length; i += 3) g.pos[i] += 0.5; // sube la calzada 50 cm (Y es arriba en AC)
  n.geometria = g;
  const out = E.escribir(M), M2 = L.leer(out), n2 = malla(M2, '10002ROAD');
  assert.ok(Math.abs(n2.bboxLocal.min[1] - (n.bboxLocal.min[1] + 0.5)) < 1e-4 && Math.abs(n2.bboxLocal.max[1] - (n.bboxLocal.max[1] + 0.5)) < 1e-4, 'la zona modificada subió 0,5 m');
  assert.ok(Math.abs(n2.centro[1] - (n.centro[1] + 0.5)) < 1e-3, 'el centro de la esfera se recalculó');
  assert.equal(M2.mallas.length, M.mallas.length, 'no se perdió ni duplicó ninguna malla');
  for (const a of M.mallas) { if (a === n) continue; const z = M2.mallas.find(x => x.id === a.id); assert.ok(z, `falta ${a.id}`); assert.ok(iguales(crudo(M, a), crudo(M2, z)), `${a.id} cambió`); assert.equal(z.material, a.material); }
  assert.deepEqual(L.inventario(M2).materiales, L.inventario(L.leer(b)).materiales, 'materiales sin cambios');
  for (const t of M.texturas) assert.ok(iguales(L.textura(M, t), L.textura(M2, t.nombre)), `textura ${t.nombre} cambió`);
  // y el resultado pasa la compuerta del repo (tools/kn5_preflight.py)
  const tmp = path.join(require('os').tmpdir(), `m6_editado_${process.pid}.kn5`); fs.writeFileSync(tmp, out);
  try { const r = execFileSync('python3', [path.join(ROOT, 'tools/kn5_preflight.py'), tmp], { encoding: 'utf8' }); assert.match(r, /PREFLIGHT: OK/); } finally { fs.rmSync(tmp, { force: true }); }
});

test('M6-A f10: carpeta con proyecto del generador → modo A; sin proyecto → modo B; rutas peligrosas rechazadas', () => {
  const d = path.join(FX, 'f10_proyecto'), ent = [];
  const walk = (rel) => { for (const f of fs.readdirSync(path.join(d, rel))) { const r = rel ? rel + '/' + f : f, abs = path.join(d, r), st = fs.statSync(abs); if (st.isDirectory()) walk(r); else ent.push({ ruta: r, bytes: st.size, texto: /\.(ini|json)$/.test(f) ? fs.readFileSync(abs, 'utf8') : undefined }); } };
  walk('');
  ent.push({ ruta: 'f10_proyecto.kn5', bytes: fs.statSync(path.join(FX, 'f09_geometria_compleja.kn5')).size }, { ruta: 'ui/otro_layout.kn5', bytes: 10 });
  const A = L.analizarCarpeta([...ent, { ruta: '../../etc/passwd' }, { ruta: 'C:/Windows/x.dll' }, { ruta: '/abs/x.kn5' }, { ruta: 'a\u0000b.ini' }]);
  assert.equal(A.modo, 'A'); assert.match(A.motivoModo, /f10_proyecto\.pista\.json/);
  assert.equal(A.principal, 'f10_proyecto.kn5', 'el principal es el que nombra models.ini'); assert.deepEqual(A.adicionales, ['ui/otro_layout.kn5']);
  for (const k of ['ROAD', 'GRAVEL', 'GRASS', 'DITCHROAD']) assert.ok(A.surfaces[0].superficies.includes(k), k);
  assert.equal(A.lua.length, 1); assert.match(A.lua[0].estado, /desactivado/); assert.equal(A.extConfig.length, 1);
  assert.equal(A.rechazados.length, 4);
  const B = L.analizarCarpeta(ent.filter(e => !e.ruta.endsWith('.pista.json'))); assert.equal(B.modo, 'B');
  const otro = L.analizarCarpeta([...ent.filter(e => !e.ruta.endsWith('.pista.json')), { ruta: 'x.pista.json', texto: '{"app":"otra-app"}' }]); assert.equal(otro.modo, 'B');
  // modo A con la física recuperada: el KN5 de la carpeta + su surfaces.ini → superficies 'recuperado'
  const I = L.inventario(L.leer(leerFx('f09_geometria_compleja.kn5')), { surfaces: ent.find(e => e.ruta === 'data/surfaces.ini').texto });
  const fis = I.mallas.filter(m => /^\d/.test(m.nombre));
  assert.ok(fis.length > 20 && fis.every(m => m.superficie.certeza === 'recuperado'), fis.filter(m => m.superficie.certeza !== 'recuperado').map(m => m.nombre).join(','));
});

test('M6-A rendimiento: KN5 sintético de ~18 MB (200 mallas × 2000 vértices) se inventaría sin copiar geometría', () => {
  const pos = new Float32Array(2000 * 3).map((_, i) => (i % 3 === 1 ? 0 : i * 0.01)), idx = new Uint16Array(3 * 1990).map((_, i) => Math.floor(i / 3) + (i % 3));
  const hijos = []; for (let k = 0; k < 200; k++) hijos.push({ clase: 2, nombre: `${k + 1}ROAD`, activo: 1, sombras: 1, visible: 1, transparente: 0, material: 0, capa: 0, renderizable: 1, geometria: { pos, idx }, hijos: [] });
  const bytes = E.escribir({ version: 5, texturas: [], materiales: [{ nombre: 'm', shader: 'ksPerPixel', blend: 0, alphaTest: 0, depth: 0, props: [], maps: [] }], raiz: { clase: 1, nombre: 'r', activo: 1, hijos } });
  global.gc && global.gc(); const h0 = process.memoryUsage().heapUsed, t0 = process.hrtime.bigint();
  const M = L.leer(bytes), I = L.inventario(M);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6, dh = (process.memoryUsage().heapUsed - h0) / 1048576;
  assert.equal(I.conteos.vertices, 400000); assert.equal(I.conteos.mallas, 200);
  assert.ok(ms < 5000, `${ms} ms`);
  console.log(`# rendimiento: ${(bytes.length / 1048576).toFixed(1)} MB leídos + inventario en ${ms.toFixed(0)} ms; heap +${dh.toFixed(1)} MB (la geometría no se copia)`);
});
