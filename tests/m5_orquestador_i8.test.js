// M5-I8 (16/12/2026): pista instalable completa desde el orquestador por sectores (tools/pipeline/m5_orquestar_sectores.js).
// Se prueba el código real:
//   - opciones (--perfil de calidad, compatibilidad con --perfil <carpeta>, --largo-km sobre el eje SINTÉTICO, «texturas compartidas»
//     apagadas con ventana), firma y reanudación (un .kn5 cambiado o de otra firma no se reutiliza), consistencia entre procesos;
//   - memoria: solo el árbol de procesos de NUESTRO Chrome (no el Chrome del usuario);
//   - el servidor de chrome_export.js (/__archivo) + CarpetaPostWriter de src/app.js: escritura «a carpeta» por partes, rutas seguras;
//   - charcos/efectos de agua M4: los descriptores salen de TODO el recorrido aunque las mallas estén recortadas a la ventana de un
//     sector (aguaMeshes real), así el principal los escribe una sola vez, con coordenadas globales, sin duplicar entre sectores.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
global.window = global.window || {};
const ORQ = require(path.join(__dirname, '..', 'tools', 'pipeline', 'm5_orquestar_sectores.js'));
const CE = require(path.join(__dirname, '..', 'tools', 'pipeline', 'chrome_export.js'));
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'm5i8_'));

function bloque(re) { const m = re.exec(APP); if (!m) throw new Error('no está ' + re); let i = APP.indexOf('{', m.index), d = 0;
  for (let j = i; j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); } throw new Error('sin cierre'); }

test('opciones: --perfil de calidad, --perfil <carpeta> (compatibilidad), --largo múltiplo de 400, --carpeta y --como-i7', () => {
  const op = ORQ.resolverOpciones({ perfil: 'Optimizada' });
  assert.equal(op.calidad, 'optimizada'); assert.equal(op.completo, true); assert.equal(op.ventana, true, 'pista completa: ventana por defecto'); assert.equal(op.zip, true); assert.equal(op.reintentos, 2);
  assert.equal(ORQ.resolverOpciones({ perfil: 'máxima' }).calidad, 'maxima');
  const d = tmp(), vieja = ORQ.resolverOpciones({ perfil: d, solo: '1', ventana: true });
  assert.equal(vieja.perfilChrome, d); assert.equal(vieja.calidad, undefined); assert.ok(vieja.avisos.length, 'avisa el cambio a --perfil-chrome');
  assert.deepEqual(vieja.solo, [1]); assert.equal(vieja.completo, false); assert.equal(vieja.ventana, true);
  assert.throws(() => ORQ.resolverOpciones({ perfil: 'ultra' }), /tiene que ser/);
  assert.throws(() => ORQ.resolverOpciones({ largo: '1000' }), /múltiplo de 400/);
  assert.equal(ORQ.resolverOpciones({ carpeta: true }).zip, false);
  assert.throws(() => ORQ.resolverOpciones({ 'como-i7': true }), /solo para medir/);
  assert.equal(ORQ.resolverOpciones({ solo: '-1', 'como-i7': true }).comoI7, true);
});

test('proyecto: --largo-km sobre el eje sintético con el perfil en inputs.perfilPeso; «texturas compartidas» se apaga con ventana', () => {
  const op = ORQ.resolverOpciones({ perfil: 'optimizada' }), P = ORQ.resolverProyecto({ 'largo-km': '5' }, op);
  assert.equal(P.inputs.perfilPeso, 'optimizada'); assert.equal(P.inputs.tname, 'm5sint_5_opt'); assert.ok(P.m5_sintetico, 'marcado como SINTÉTICO');
  assert.equal(P.pick.path.length, 5000 / 25 + 1, 'prefijo de 5 km del eje (un punto cada 25 m)');
  const P10 = ORQ.resolverProyecto({ 'largo-km': '10' }, ORQ.resolverOpciones({ perfil: 'optimizada' }));
  assert.deepEqual(P10.pick.path.slice(0, P.pick.path.length), P.pick.path, '10 km empieza igual que 5 km');
  const d = tmp(), f = path.join(d, 'x.pista.json'); fs.writeFileSync(f, JSON.stringify({ inputs: { tname: 'Río Ñandú', expTexComp: true, perfilPeso: 'maxima' }, pick: { path: [] } }));
  const op2 = ORQ.resolverOpciones({}), P2 = ORQ.resolverProyecto({ project: f }, op2);
  assert.equal(P2.inputs.perfilPeso, 'maxima', 'sin --perfil queda el del proyecto'); assert.equal(P2.inputs.expTexComp, true, 'LAT-A T7: «Texturas compartidas» ya anda con la ventana (por nombre)'); assert.ok(!op2.avisos.some(a => /compartidas/.test(a)));
  assert.equal(ORQ.slugify(P2.inputs.tname), 'rio_nandu'); assert.equal(ORQ.nombreSector('rio_nandu', 9), 'rio_nandu_s10.kn5');
  assert.throws(() => ORQ.resolverProyecto({ 'largo-km': '80' }, ORQ.resolverOpciones({})), /largo-km/);
  assert.throws(() => ORQ.resolverProyecto({}, ORQ.resolverOpciones({})), /falta --project/);
});

test('reanudación: la firma cambia con proyecto, perfil, largo o app; un .kn5 distinto (tamaño o contenido) no se reutiliza', () => {
  const op = ORQ.resolverOpciones({ perfil: 'optimizada' }), P = ORQ.resolverProyecto({ 'largo-km': '2' }, op), html = Buffer.from('<html>app</html>');
  const f0 = ORQ.firmaDe(P, op, html);
  assert.equal(ORQ.firmaDe(JSON.parse(JSON.stringify(P)), op, html), f0, 'determinista');
  assert.notEqual(ORQ.firmaDe(ORQ.resolverProyecto({ 'largo-km': '2' }, ORQ.resolverOpciones({ perfil: 'maxima' })), op, html), f0, 'otro perfil');
  assert.notEqual(ORQ.firmaDe(P, ORQ.resolverOpciones({ perfil: 'optimizada', largo: '800' }), html), f0, 'otro largo de sector');
  assert.notEqual(ORQ.firmaDe(P, op, Buffer.from('<html>app nueva</html>')), f0, 'otra versión de la app');
  const d = tmp(), k = path.join(d, 'a_s01.kn5'); fs.writeFileSync(k, Buffer.alloc(1000, 7));
  const crypto = require('crypto'), est = { ok: true, firma: f0, bytes: 1000, sha256: crypto.createHash('sha256').update(fs.readFileSync(k)).digest('hex') };
  assert.equal(ORQ.reutilizable(est, f0, k), true);
  assert.equal(ORQ.reutilizable(est, 'otra', k), false, 'otra firma');
  assert.equal(ORQ.reutilizable(Object.assign({}, est, { ok: false }), f0, k), false);
  fs.writeFileSync(k, Buffer.alloc(1000, 8)); assert.equal(ORQ.reutilizable(est, f0, k), false, 'mismo tamaño, otro contenido');
  fs.writeFileSync(k, Buffer.alloc(999, 7)); assert.equal(ORQ.reutilizable(est, f0, k), false, 'cortado');
  fs.unlinkSync(k); assert.equal(ORQ.reutilizable(est, f0, k), false, 'borrado');
});

test('consistencia: todos los procesos tienen que ver las mismas claves, charcos, Biblioteca y plan', () => {
  const base = { slug: 'p', n: 4, largo: 1200, keys: ['ROAD', 'GR_AV_EL_N'], charcos: { n: 900, hash: 'ab12cd34' }, bib: { fusionadas: 30, mallas: ['BIB_BARK_1:10:5'] }, bibHash: '30:ff', layouts: true, mallas: '1499:9f' };
  const filas = [0, 1, 2, 3, -1].map(k => ({ k, r: Object.assign({}, base, { k }) }));
  assert.deepEqual(ORQ.consistencia(filas), []);
  filas[2].r = Object.assign({}, base, { charcos: { n: 899, hash: '00000000' } });
  filas[4].r = Object.assign({}, base, { keys: ['ROAD'] });
  const d = ORQ.consistencia(filas);
  assert.deepEqual(d.map(x => x.campo).sort(), ['charcos', 'claves']);
  assert.deepEqual(d.find(x => x.campo === 'charcos').valores.map(v => v.procesos), [[0, 1, 3, -1], [2]]);
  for (const f of filas) f.r.familias = { 'ROAD/loose': 10, 'OBJECTS_casas/wall': 2 };
  filas[3].r = Object.assign({}, base, { mallas: '1500:abc', familias: { 'ROAD/loose': 10, 'OBJECTS_casas/wall': 4, 'OBJECTS_techos/roof': 1 } });
  const dm = ORQ.consistencia(filas).find(x => x.campo === 'mallas'); assert.ok(dm, 'otras entradas (p. ej. Overpass) en un proceso');
  assert.deepEqual(dm.valores.find(v => v.procesos.includes(3)).familias, { 'OBJECTS_casas/wall': [2, 4], 'OBJECTS_techos/roof': [0, 1] }, 'dice qué mallas cambian');
  const lej = [0, 1, 2, -1].map(k => ({ k, r: Object.assign({}, base, { familias: { 'ROAD/loose': 10, ...(k === 2 ? { 'far_obj_bwall_0/bwall': 1 } : {}) } }) }));
  const dl = ORQ.consistencia(lej); assert.deepEqual(dl.map(d => [d.campo, !!d.aviso]), [['horizonte', true]], 'mallas lejanas (solo van al principal): aviso, no frena');
  filas[1].r = Object.assign({}, base, { bib: { error: 'sin OBJ' } });
  assert.ok(ORQ.consistencia(filas).some(x => x.campo === 'biblioteca'));
  assert.deepEqual(ORQ.consistencia([{ k: 0, error: 'falló' }, { k: 1, r: base }]), [], 'las filas fallidas no cuentan');
});

test('memoria: suma solo el árbol de NUESTRO Chrome (el Chrome del usuario y otros procesos no cuentan)', () => {
  // [pid, ppid, kB]: 100 = nuestro Chrome (hijos 101, 102; nieto 103 del zygote); 200 = Chrome del usuario; 1 = init
  const L = [[1, 0, 10], [100, 1, 300000], [101, 100, 2500000], [102, 100, 150000], [103, 102, 900000], [200, 1, 400000], [201, 200, 3000000]];
  assert.deepEqual(ORQ.arbolMemoria(L, 100), { maxKB: 2500000, totKB: 3850000, n: 4 });
  assert.equal(ORQ.arbolMemoria(L, 999), null, 'si el proceso ya no existe no se inventa');
  assert.deepEqual(ORQ.arbolMemoria([[5, 5, 7]], 5), { maxKB: 7, totKB: 7, n: 1 }, 'sin ciclos infinitos');
});

test('chrome_export /__archivo + CarpetaPostWriter (app.js): escribe cada archivo suelto, por partes, con sus carpetas; nunca fuera de la carpeta', async () => {
  assert.equal(CE.rutaSegura('/b', '../x'), null); assert.equal(CE.rutaSegura('/b', '/etc/x'), null); assert.equal(CE.rutaSegura('/b', 'C:\\x'), null);
  assert.equal(CE.rutaSegura('/b', 'a/b:c'), null); assert.equal(CE.rutaSegura('/b', 'a/./b'), null);
  assert.equal(CE.rutaSegura(path.resolve('/b'), 'content\\tracks\\p\\p.kn5'), path.resolve('/b', 'content', 'tracks', 'p', 'p.kn5'));
  const W = new Function(bloque(/^class CarpetaPostWriter /m) + '\nreturn CarpetaPostWriter;')();
  const d = tmp(), srv = await CE.startServer(path.resolve(__dirname, '..'), d), url = `http://127.0.0.1:${srv.address().port}/__archivo`;
  try {
    const w = new W(url, 10), grande = new Uint8Array(37).map((_, i) => i * 7);
    await w.init(); await w.writeEntry('content/tracks/p/data/surfaces.ini', '[SURFACE_0]\r\nKEY=ROAD\r\n');
    await w.writeEntry('content/tracks/p/p_s01.kn5', new Blob([grande])); await w.writeEntry('LEEME.txt', grande.buffer.slice(0, 3));
    assert.equal(fs.readFileSync(path.join(d, 'content', 'tracks', 'p', 'data', 'surfaces.ini'), 'utf8'), '[SURFACE_0]\r\nKEY=ROAD\r\n');
    assert.deepEqual([...fs.readFileSync(path.join(d, 'content', 'tracks', 'p', 'p_s01.kn5'))], [...grande], '4 partes de 10 B, en orden');
    assert.equal(fs.readFileSync(path.join(d, 'LEEME.txt')).length, 3);
    assert.ok(!fs.readdirSync(path.join(d, 'content', 'tracks', 'p')).some(n => n.endsWith('.part')), 'sin restos .part');
    assert.deepEqual(w.entries.map(e => new TextDecoder().decode(e.nameBytes)), ['content/tracks/p/data/surfaces.ini', 'content/tracks/p/p_s01.kn5', 'LEEME.txt'], 'LEEME lista lo escrito');
    assert.equal(w.offset, 23 + 37 + 3); assert.deepEqual(await w.close(), { size: 63, streamed: true, entries: 3 });
    await assert.rejects(new W(url).writeEntry('../fuera.txt', 'x'), /HTTP 400/); assert.ok(!fs.existsSync(path.join(d, '..', 'fuera.txt')));
    const r = await fetch(url + '?ruta=x/y.bin&off=10&fin=1', { method: 'POST', body: 'zz' }); assert.equal(r.status, 409, 'una parte fuera de orden no corrompe el archivo');
  } finally { srv.close(); }
});

test('charcos M4 con ventana: los descriptores son los de TODO el recorrido (coordenadas globales) aunque las mallas estén recortadas al sector', () => {
  const H = require('./helpers/m3_efectos.js'), { aguaMeshes } = require(H.SRC + 'agua.js'), EFX = require(H.SRC + 'efectos_agua.js'), Core = require(H.SRC + 'core.js');
  const fuente = n => bloque(new RegExp('^function ' + n + '\\(', 'm')), ini = APP.indexOf('const V7_HALO_M'), fin = APP.indexOf('// FASE3 §10 (15/12/2026, memoria de exportar)');
  const K = new Function('Core', ['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh'].map(fuente), APP.slice(ini, fin), 'return { v7Recortar, v7Guarda };'].join('\n'))(Core);
  const LARGO = 200, completo = H.agua(aguaMeshes, H.ruta({ barro: true }), 'lluvia').charcos, rf = H.ruta({ barro: true }), plan = Core.planSectores(rf.C, rf.dist, { largo: LARGO });
  assert.ok(plan.n >= 3 && completo.length > 50);
  const lua = EFX.datosLua(completo), clave = c => c.map(v => +v.toFixed(4)).join(',');
  const porSector = new Array(plan.n).fill(0); for (const c of completo) porSector[plan.de(c[1], c[2])]++;
  assert.ok(porSector.every(x => x > 0), 'hay charcos en todos los sectores: ' + porSector);
  assert.equal(new Set(completo.map(clave)).size, completo.length, 'ningún descriptor repetido');
  for (let k = -1; k < plan.n; k++) {
    const r = H.ruta({ barro: true }), G = K.v7Guarda(Core.ventanaSector(r.C, r.dist, { largo: LARGO, k })); let antes = 0, despues = 0;
    for (const m of r.meshes) { antes += m.v.length; K.v7Recortar(m, G); despues += m.v.length; }
    if (k === -1 || k === 0 || k === plan.n - 1) assert.ok(despues < antes, `ventana ${k}: se recortaron las mallas (${antes} → ${despues})`); // (la del medio, con el halo de 150 m, abarca casi todo)
    const ch = H.agua(aguaMeshes, r, 'lluvia').charcos;
    assert.deepEqual(ch, completo, `ventana ${k}: mismos descriptores (los ${completo.length} de todo el recorrido)`);
    assert.equal(EFX.hash(ch), EFX.hash(completo)); assert.equal(EFX.datosLua(ch), lua);
  }
  // en charcos.lua cada descriptor va en coordenadas de AC (X = x, Y = altura, Z = −y) del recorrido entero, no relativas a un sector
  const filas = lua.split('\n').filter(l => /^\s+\d/.test(l)).flatMap(l => l.trim().replace(/,$/, '').split(/,\s+(?=\d,)/).map(t => t.split(',').map(Number)));
  assert.equal(filas.length, completo.length);
  filas.forEach(([t, X, Y, Z], i) => { const c = completo[i]; assert.ok(t === c[0] && Math.abs(X - c[1]) < 0.006 && Math.abs(Y - c[3]) < 0.0006 && Math.abs(Z + c[2]) < 0.006, `descriptor ${i}: ${[t, X, Y, Z]} ≠ ${c}`); });
  const lejos = filas.filter(([t, X, , Z]) => { let b = Infinity; for (const p of rf.C) b = Math.min(b, Math.hypot(p[0] - X, p[1] + Z)); return b > 30; });
  assert.equal(lejos.length, 0, 'todos junto al camino (cuneta incluida) en coordenadas globales');
  assert.ok(Math.max(...filas.map(f => f[1])) - Math.min(...filas.map(f => f[1])) > 400, 'cubren el recorrido de punta a punta');
});

test('expresiones de página: la del sector y la del principal corren con una página simulada y devuelven lo que controla la consistencia', async () => {
  const llamadas = [], escritos = [];
  const R = { o: { name: 'P' }, mode: 'route', closed: false, res: { dist: [0, 600, 1500], C: [] }, meshes: [{ name: '1ROAD', mat: 'loose', v: [[0, 0, 0]] }, { name: 'TREES_A', mat: 'tree', v: [], fuera: { v: 3 } }], bibInstancias: [{ x: 1, tipo: 'L_REN' }], charcos: [[2, 1, 2, 3, 0.4, 0.02]] };
  const pagina = { S: { result: R, lastZip: null }, slugify: ORQ.slugify, performance: { now: () => 0, memory: { usedJSHeapSize: 5e8 } }, PV: undefined,
    CarpetaPostWriter: class { constructor(u) { this.url = u; this.entries = []; this.offset = 0; } async writeEntry(n, b) { escritos.push([this.url, n]); this.entries.push(n); this.offset += 1; } },
    m5ArmarSector: async (R2, k, o) => { llamadas.push(['sector', k, o.largo, o.comoI7]); await o.onKN5('P_s02.kn5', {}); return { k, slug: 'p', n: 2, largo: o.largo, keys: ['ROAD'], info: { sectores: [{ k }] }, bib: null, layouts: true, charcos: { n: 1, hash: 'h' } }; },
    runExportZip: async (o) => { llamadas.push(['principal', o.sectoresExternos.largo, o.writer.url]); pagina.S.lastZip = { seq: 1 }; },
    Core: { planSectores: () => ({ n: 2 }) }, zipClavesFisicas: () => ['ROAD'], EFX_AGUA: { hash: () => 'h' }, document: { getElementById: () => null } };
  const correr = ex => new Function(...Object.keys(pagina), 'return ' + ex.replace(/__PUERTO__/g, '9'))(...Object.values(pagina));
  const rs = await correr(ORQ.exprSector(1, { largo: 1200, comoI7: false }, null));
  assert.deepEqual(llamadas[0], ['sector', 1, 1200, false]); assert.deepEqual(escritos[0], ['http://127.0.0.1:9/__archivo', 'content/tracks/p/P_s02.kn5']);
  assert.match(rs.mallas, /^2:[0-9a-f]+$/, 'huella de las mallas (también las vacías fuera de la ventana)'); assert.match(rs.bibHash, /^1:[0-9a-f]+$/); assert.equal(rs.vertices, 1); assert.equal(rs.fuera, 1); assert.deepEqual(rs.familias, { 'ROAD/loose': 1, 'TREES_A/tree': 1 }); assert.equal(rs.previa, null);
  const rp = await correr(ORQ.exprPrincipal({ largo: 1200 }, { largo: 1200, sectores: [{ k: 0 }] }));
  assert.deepEqual(llamadas[1], ['principal', 1200, 'http://127.0.0.1:9/__archivo']);
  assert.equal(rp.error, undefined); assert.equal(rp.mallas, rs.mallas, 'misma huella en los dos procesos'); assert.equal(rp.bibHash, rs.bibHash); assert.deepEqual(rp.charcos, { n: 1, hash: 'h' }); assert.equal(rp.layouts, true);
  pagina.runExportZip = async () => {}; const rf = await correr(ORQ.exprPrincipal({ largo: 1200 }, { largo: 1200, sectores: [] }));
  assert.match(rf.error, /no terminó/, 'si la exportación no termina, el principal es un error');
});
