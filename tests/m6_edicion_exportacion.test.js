// M6-D/F: edición local (material, textura, superficie física, geometría de una zona, peralte, cuneta) con
// previsualización y deshacer/rehacer, y exportación por injerto con verificación + tools/kn5_preflight.py.
// Incluye la PRUEBA FUNDAMENTAL (misión §16) en los dos modos. Validación estática: no hay Assetto Corsa acá.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../src/kn5_lector.js');
const P = require('../src/m6_proyecto.js');
const EJE = require('../src/m6_eje.js');
const I = require('../src/m6_importador.js');
const ED = require('../src/m6_edicion.js');
const X = require('../src/m6_exportar.js');
const R = require('../src/m6_rallyproject.js');

const ROOT = path.join(__dirname, '..');
const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const iguales = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const crudo = (M, n) => M.fuente.subarray(n.vOff, n.iOff + n.ni * 2);
const sinH = x => JSON.stringify(Object.assign({}, x, { historial: null }));
function carpetaF10() {
  const d = path.join(FX, 'f10_proyecto'), out = [];
  const walk = r => { for (const f of fs.readdirSync(path.join(d, r))) { const rr = r ? r + '/' + f : f, a = path.join(d, rr); if (fs.statSync(a).isDirectory()) walk(rr); else out.push({ ruta: rr, bytes: new Uint8Array(fs.readFileSync(a)) }); } };
  walk(''); out.push({ ruta: 'f10_proyecto.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }); return out;
}
function preflight(archivos, nombre) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6pf_'));
  try {
    const zip = path.join(dir, nombre + '.zip'); fs.writeFileSync(zip, R.zipEscribir(archivos.map(a => ({ ruta: a.ruta, bytes: a.bytes }))));
    let out; try { out = execFileSync('python3', [path.join(ROOT, 'tools/kn5_preflight.py'), zip], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
    return out;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// posiciones de mundo de una malla (AC)
function mundo(M, n) { const g = L.mallaGeometria(M, n), w = []; for (let i = 0; i < n.nv; i++) w.push(L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2])); return w; }

// ---------- PRUEBA FUNDAMENTAL ----------
function pruebaFundamental(t, modo) {
  const kn5 = leerFx('f09_geometria_compleja.kn5'), hashOrig = P.sha256(kn5);
  const archivos = modo === 'A' ? carpetaF10() : [{ ruta: 'f09_geometria_compleja.kn5', bytes: kn5 }];
  const r = I.importar({ archivos }); assert.ok(r.ok); const pr = r.proyecto, M = r.modelo;
  assert.equal(pr.origen.modo, modo);
  // 1) modificar SOLO una zona: subir 0,5 m el suelo entre 60 y 90 m del eje, con 10 m de transición
  const op = { tipo: 'elevar', d0: 60, d1: 90, transicion: 10, dy: 0.5 };
  const antesPv = sinH(pr), pv = ED.previsualizarGeometria(pr, M, op);
  assert.ok(pv.afectados.length >= 3 && pv.afectados.every(a => ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano'].includes(a.categoria)));
  assert.ok(sinH(pr) === antesPv && pr.historial.entradas.length === 0, 'previsualizar no cambia el proyecto');
  const ap = ED.aplicarGeometria(pr, M, op); assert.ok(ap.entrada);
  const tocados = new Set(ap.afectados.map(a => a.id));
  // 2) exportar con nombre nuevo
  const ex = X.exportar(pr, M, { nombre: `f09_m6_${modo}`, carpeta: archivos });
  assert.ok(ex.informe.ok, JSON.stringify(ex.informe.verificacion.bloqueantes));
  assert.equal(P.sha256(kn5), hashOrig, 'el KN5 original queda intacto');
  const kOut = ex.archivos.find(a => a.ruta.endsWith('.kn5')); assert.equal(kOut.ruta, `f09_m6_${modo}/f09_m6_${modo}.kn5`);
  const M2 = L.leer(kOut.bytes), O = L.leer(kn5);
  assert.equal(M2.mallas.length, O.mallas.length, 'ningún objeto se perdió ni se duplicó');
  const eje = EJE.crear(pr.eje.puntos);
  for (const n of O.mallas) {
    const z = M2.mallas.find(x => x.id === n.id); assert.ok(z, `falta ${n.id}`);
    assert.equal(M2.materiales[z.material].nombre, O.materiales[n.material].nombre, `${n.id}: material`);
    if (!tocados.has(n.id)) { assert.ok(iguales(crudo(O, n), crudo(M2, z)), `${n.id} no se tocó y cambió`); continue; }
    // la zona cambió: dentro de [60, 90] sube 0,5 m; fuera de [50, 100] no se mueve
    const a = mundo(O, n), b = mundo(M2, z); let dentro = 0;
    for (let i = 0; i < a.length; i++) {
      assert.ok(Math.abs(a[i][0] - b[i][0]) < 1e-4 && Math.abs(a[i][2] - b[i][2]) < 1e-4, 'solo se mueve en vertical');
      const q = EJE.proyectar(eje, a[i][0], a[i][2]), dy = b[i][1] - a[i][1];
      if (q.s >= 60 && q.s <= 90) { assert.ok(Math.abs(dy - 0.5) < 1e-3, `${n.id} v${i} s=${q.s.toFixed(1)} dy=${dy}`); dentro++; }
      else if (q.s < 50 || q.s > 100) assert.ok(Math.abs(dy) < 1e-6, `${n.id} v${i} fuera de la zona (s=${q.s.toFixed(1)}) se movió ${dy}`);
      else assert.ok(dy >= -1e-6 && dy <= 0.5 + 1e-4, 'transición suave entre 0 y 0,5');
    }
    assert.ok(dentro > 0, `${n.id}: tiene vértices en la zona`);
  }
  assert.ok(ex.informe.verificacion.identicos === O.mallas.length - tocados.size);
  // texturas y materiales originales intactos; sin referencias rotas; preflight del repo OK
  for (const tx of O.texturas) assert.ok(iguales(L.textura(O, tx), L.textura(M2, tx.nombre)));
  assert.ok(!M2.avisos.some(a => /faltante/.test(a.tipo)), 'sin texturas faltantes');
  const pf = preflight(ex.archivos, `f09_m6_${modo}`); assert.match(pf, /PREFLIGHT: OK/, pf);
  // 3) guardar .rallyproject, reabrir en «otra instalación» y reexportar idéntico; seguir editando
  const rp = R.guardar(pr, { kn5, carpeta: archivos.filter(a => !a.ruta.endsWith('.kn5')) });
  const ab = R.abrir(rp, { disponibles: archivos }); assert.ok(ab.puedeExportar, JSON.stringify(ab.faltan));
  const ex2 = X.exportar(ab.proyecto, ab.modelo, { nombre: `f09_m6_${modo}`, carpeta: ab.carpeta.concat(archivos.filter(a => /models\.ini$/.test(a.ruta) && !ab.carpeta.some(c => c.ruta === a.ruta))) });
  assert.equal(ex2.archivos.length, ex.archivos.length);
  ex.archivos.forEach((a, i) => { assert.equal(ex2.archivos[i].ruta, a.ruta); assert.ok(iguales(a.bytes, ex2.archivos[i].bytes), `${a.ruta} reexportado distinto`); });
  assert.ok(P.puedeDeshacer(ab.proyecto)); P.deshacer(ab.proyecto);
  const ex3 = X.exportar(ab.proyecto, ab.modelo, { nombre: 'f09_sin_cambios' });
  assert.ok(iguales(ex3.archivos[0].bytes, kn5), 'deshecho todo, el KN5 exportado es idéntico al original');
  P.rehacer(ab.proyecto); ED.aplicarGeometria(ab.proyecto, ab.modelo, { tipo: 'elevar', d0: 150, d1: 170, transicion: 5, dy: -0.3 });
  assert.ok(X.exportar(ab.proyecto, ab.modelo, { nombre: 'f09_v3' }).informe.ok, 'se sigue editando después de reabrir');
  return { pr, ex };
}

test('M6 PRUEBA FUNDAMENTAL modo B (solo KN5 f09): una zona cambia, el resto queda idéntico en bytes, preflight OK, .rallyproject ida y vuelta', t => { pruebaFundamental(t, 'B'); });
test('M6 PRUEBA FUNDAMENTAL modo A (f10: KN5 + proyecto): ídem, con surfaces.ini y models.ini coherentes', t => {
  const { ex } = pruebaFundamental(t, 'A');
  const s = ex.archivos.find(a => /data\/surfaces\.ini$/.test(a.ruta)), m = ex.archivos.find(a => /models\.ini$/.test(a.ruta));
  assert.ok(iguales(s.bytes, fs.readFileSync(path.join(FX, 'f10_proyecto/data/surfaces.ini'))), 'surfaces.ini sin ediciones = el original byte a byte');
  assert.match(Buffer.from(m.bytes).toString(), /^FILE=f09_m6_A\.kn5$/m);
  assert.ok(!ex.archivos.some(a => /\.lua$|ext_config/.test(a.ruta)), 'Lua y ext_config no se incluyen sin activarlos');
  assert.ok(ex.informe.avisos.some(a => /Lua no incluido/.test(a)));
});

test('M6 edición: material/textura (apariencia) y superficie (física) son independientes; deshacer/rehacer exactos', () => {
  const arch = carpetaF10(), r = I.importar({ archivos: arch }), pr = r.proyecto, M = r.modelo;
  const s0 = sinH(pr), ids = ['/f09_geometria_compleja/10002ROAD', '/f09_geometria_compleja/10004ROAD'];
  // textura: crea un material derivado solo para esos objetos; KEY y surfaces.ini intactos
  const t = ED.cambiarTextura(pr, ids, 'txDiffuse', 'zz_gravel.dds');
  assert.equal(t.materialesNuevos.length, 1); assert.equal(t.materialesNuevos[0].base, 'zz_asphalt');
  assert.ok(pr.objetos.every(o => o.overrides.nombre == null), 'un cambio visual no renombra mallas físicas');
  assert.equal(JSON.stringify(pr.superficies), JSON.stringify(JSON.parse(s0).superficies), 'ni toca surfaces.ini');
  const ex = X.exportar(pr, M, { nombre: 'tex', carpeta: arch }); assert.ok(ex.informe.ok);
  const K = L.leer(ex.archivos[0].bytes);
  assert.equal(K.materiales[K.mallas.find(n => n.nombre === '10002ROAD').material].maps[0].textura, 'zz_gravel.dds');
  assert.equal(K.materiales[K.mallas.find(n => n.nombre === '10001ROAD').material].nombre, 'zz_asphalt', 'otros objetos con el mismo material no cambian');
  assert.ok(iguales(ex.archivos.find(a => /surfaces/.test(a.ruta)).bytes, fs.readFileSync(path.join(FX, 'f10_proyecto/data/surfaces.ini'))));
  // superficie: renombra la malla física, no cambia el material; la KEY compartida se duplica (aviso)
  const pv = ED.previsualizarEditarSuperficie(pr, 'ROAD', { FRICTION: 0.75 }, ids);
  assert.ok(pv.duplicar && pv.fuera.length >= 1 && /fuera de la selección/.test(pv.avisos[0]));
  const matsAntes = pr.objetos.map(o => o.overrides.material);
  const es = ED.editarSuperficie(pr, 'ROAD', { FRICTION: 0.75 }, { ids });
  assert.ok(/^M[A-Z]+ROAD$/.test(es.keyNueva), es.keyNueva);
  assert.deepEqual(pr.objetos.map(o => o.overrides.material), matsAntes, 'un cambio físico no toca materiales');
  const ex2 = X.exportar(pr, M, { nombre: 'fis', carpeta: arch }); assert.ok(ex2.informe.ok, JSON.stringify(ex2.informe.verificacion.bloqueantes));
  const sIni = Buffer.from(ex2.archivos.find(a => /surfaces/.test(a.ruta)).bytes).toString(), surf = L.leerSurfaces(sIni);
  assert.equal(surf.find(x => x.key === es.keyNueva).friction, 0.75); assert.equal(surf.find(x => x.key === 'ROAD').friction, 0.9, 'la KEY original no cambia');
  const K2 = L.leer(ex2.archivos[0].bytes), keys = surf.map(x => x.key);
  for (const n of K2.mallas) if (/^\d+[A-Z]/.test(n.nombre)) assert.ok(L.superficieDeNombre(n.nombre, keys).key, `${n.nombre} sin KEY`);
  assert.ok(K2.mallas.some(n => n.nombre === `10002${es.keyNueva}`));
  assert.match(preflight(ex2.archivos, 'fis'), /PREFLIGHT: OK/);
  // editar en el lugar cuando la selección es todo lo que usa la KEY
  const todos = pr.objetos.filter(o => /^\d+DITCHGRAVEL$/.test(o.overrides.nombre || o.nombre)).map(o => o.id);
  const e2 = ED.editarSuperficie(pr, 'DITCHGRAVEL', { FRICTION: 0.6 }, { ids: todos }); assert.equal(e2.duplicar, false);
  // deshacer todo → proyecto idéntico y KN5 idéntico al original
  while (P.puedeDeshacer(pr)) P.deshacer(pr);
  assert.ok(sinH(pr) === s0, 'deshacer todo vuelve al proyecto importado');
  assert.ok(iguales(X.exportar(pr, M, { nombre: 'nada' }).archivos[0].bytes, leerFx('f09_geometria_compleja.kn5')));
  while (P.puedeRehacer(pr)) P.rehacer(pr);
  const ex4 = X.exportar(pr, M, { nombre: 'fis', carpeta: arch }); assert.ok(ex4.informe.ok, 'rehacer todo vuelve a exportar bien');
  assert.ok(L.leer(ex4.archivos[0].bytes).mallas.some(n => n.nombre === `10002${es.keyNueva}`));
});

test('M6 edición: peralte y cuneta con transición suave; avisos de vecinos; desconocidos nunca se tocan solos', () => {
  const r = I.importar({ archivos: [{ ruta: 'f09.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }] }), pr = r.proyecto, M = r.modelo;
  // peralte 4°: a +3 m del eje sube 3·tan(4°), a −3 m baja lo mismo (lado izquierdo más alto = positivo)
  const p = ED.aplicarGeometria(pr, M, { tipo: 'peralte', d0: 20, d1: 40, transicion: 10, grados: 4 });
  assert.ok(p.afectados.some(a => a.categoria === 'calzada'));
  const ob = P.objeto(pr, '/f09_geometria_compleja/10002ROAD'), g = ED.geometriaEditada(pr, M, ob), n = M.mallas[ob.origen.indiceMalla], g0 = L.mallaGeometria(M, n), eje = EJE.crear(pr.eje.puntos);
  let vistos = 0;
  for (let i = 0; i < n.nv; i++) {
    const w = L.punto(n.mundo, g0.pos[i * 3], g0.pos[i * 3 + 1], g0.pos[i * 3 + 2]), q = EJE.proyectar(eje, w[0], w[2]);
    if (q.s < 22 || q.s > 38 || Math.abs(q.off) < 1) continue; vistos++;
    const esperado = q.off * Math.tan(4 * Math.PI / 180); assert.ok(Math.abs((g.pos[i * 3 + 1] - g0.pos[i * 3 + 1]) - esperado) < 2e-3, `off ${q.off.toFixed(2)}`);
  }
  assert.ok(vistos >= 4);
  // la pendiente es continua: el peso a lo largo del eje sube suave (0 → 1) en la transición
  const ws = [0, 2.5, 5, 7.5, 10].map(d => ED.pesoS(20 - d, { d0: 20, d1: 40, transicion: 10 })); assert.deepEqual(ws.map(x => +x.toFixed(3)), [1, 0.844, 0.5, 0.156, 0]);
  // cuneta derecha: los bordes no se mueven (continuidad con banquina y talud), el fondo baja
  const c = ED.aplicarGeometria(pr, M, { tipo: 'profundizarCuneta', d0: 120, d1: 140, transicion: 8, profundidad: 0.4, lado: 'derecha' });
  assert.ok(c.afectados.length && c.afectados.every(a => a.categoria === 'cuneta'));
  const [x0, x1] = c.op.rango; assert.equal(ED.dyOp(c.op, 130, -x0), 0); assert.equal(ED.dyOp(c.op, 130, -x1), 0); assert.ok(ED.dyOp(c.op, 130, -(x0 + x1) / 2) < -0.39); assert.equal(ED.dyOp(c.op, 130, (x0 + x1) / 2), 0, 'el otro lado no cambia');
  // una zona que cruza sectores avisa los vecinos
  const v = ED.previsualizarGeometria(pr, M, { tipo: 'elevar', d0: 92, d1: 98, transicion: 10, dy: 0.2 });
  assert.ok(v.sectoresVecinos.length && v.avisos.some(a => /sector\(es\) vecino/.test(a)));
  // desconocidos: f06 (Box01 queda desconocido) → excluido aunque esté en la selección, salvo confirmación explícita
  const r6 = I.importar({ archivos: [{ ruta: 'f06.kn5', bytes: leerFx('f06_nombres_genericos.kn5') }] }), box = '/Scene Root/Box01';
  assert.equal(P.objeto(r6.proyecto, box).categoria, 'desconocido');
  const e6 = ED.previsualizarGeometria(r6.proyecto, r6.modelo, { tipo: 'elevar', d0: 0, d1: 80, transicion: 0, dy: 1 });
  assert.ok(!e6.afectados.some(a => a.id === box) && e6.excluidos.some(x => x.id === box && /desconocido/.test(x.motivo)));
  const m6 = ED.cambiarMaterial(r6.proyecto, [box], 'Material.001'); assert.equal(m6.objetos.length, 0); assert.match(m6.excluidos[0].motivo, /desconocida/);
  const m6b = ED.cambiarMaterial(r6.proyecto, [box], 'Material.001', { incluirDesconocidos: true }); assert.equal(m6b.objetos.length, 1);
  // sin eje no hay operaciones de zona (mensaje claro)
  const sin = I.importar({ archivos: [{ ruta: 'f05.kn5', bytes: leerFx('f05_objetos_vegetacion.kn5') }] }).proyecto; sin.eje = null;
  assert.throws(() => ED.previsualizarGeometria(sin, null, { tipo: 'elevar', d0: 0, d1: 10, dy: 1 }), /necesita el eje/);
  // parámetros inválidos
  assert.throws(() => ED.aplicarGeometria(pr, M, { tipo: 'elevar', d0: 0, d1: 10, dy: 999 }), /dy/);
  assert.throws(() => ED.aplicarGeometria(pr, M, { tipo: 'peralte', d0: 0, d1: 10, grados: 45 }), /grados/);
  assert.throws(() => ED.aplicarGeometria(pr, M, { tipo: 'elevar', d0: 5000, d1: 6000, dy: 1 }), /fuera del eje/);
});

test('M6 edición: textura agregada por el usuario (validada, por referencia) y nombres de exportación seguros', () => {
  const r = I.importar({ archivos: [{ ruta: 'f02_carretera_terreno.kn5', bytes: leerFx('f02_carretera_terreno.kn5') }] }), pr = r.proyecto, M = r.modelo;
  const dds = L.textura(M, 0).slice();
  assert.throws(() => ED.agregarTextura(pr, '../x.dds', dds), /Nombre de textura inválido|inválido/);
  assert.throws(() => ED.agregarTextura(pr, 'barro.dds', new Uint8Array([1, 2, 3])), /no es válida/);
  assert.throws(() => ED.agregarTextura(pr, 'zz_asfalto.dds', dds), /Ya hay/);
  const a = ED.agregarTextura(pr, 'barro_m6.dds', dds); assert.equal(pr.recursos.length, 1); assert.ok(!JSON.stringify(pr).includes('"datos"'));
  ED.cambiarTextura(pr, ['/f02_carretera_terreno/1ROAD'], 'txDiffuse', 'barro_m6.dds');
  const ex = X.exportar(pr, M, { nombre: 'f02_barro' }); assert.ok(ex.informe.ok);
  const K = L.leer(ex.archivos[0].bytes); assert.ok(K.texturas.some(t => t.nombre === 'barro_m6.dds')); assert.equal(K.texturas.length, M.texturas.length + 1);
  assert.equal(a.sha256, P.sha256(dds));
  for (const malo of ['f02_carretera_terreno', 'F02_CARRETERA_TERRENO', '../x', 'con espacio', '', 'a'.repeat(65)]) assert.throws(() => X.exportar(pr, M, { nombre: malo }), X.ExportError, malo);
  // un KN5 distinto del del proyecto se rechaza
  assert.throws(() => X.exportar(pr, L.leer(leerFx('f01_simple.kn5')), { nombre: 'otra' }), /sha256 distinto/);
});

test('M6 rendimiento: pista sintética de 5 km (450 objetos) importar + clasificar + editar + exportar', () => {
  const { pistaSintetica } = require('../tools/m6/pista_sintetica.js');
  const { bytes } = pistaSintetica(5000);
  global.gc && global.gc(); const h0 = process.memoryUsage().heapUsed, t0 = Date.now();
  const r = I.importar({ archivos: [{ ruta: 's.kn5', bytes }] }); const t1 = Date.now();
  const a = ED.aplicarGeometria(r.proyecto, r.modelo, { tipo: 'elevar', d0: 2500, d1: 2580, transicion: 10, dy: 0.4 }); const t2 = Date.now();
  const e = X.exportar(r.proyecto, r.modelo, { nombre: 's2' }); const t3 = Date.now();
  const res = {}; for (const o of r.proyecto.objetos) res[o.categoria] = (res[o.categoria] || 0) + 1;
  assert.ok(e.informe.ok); assert.equal(res.desconocido || 0, 0); assert.ok(a.afectados.length >= 5 && a.afectados.length <= 30, `${a.afectados.length}`);
  assert.equal(e.informe.verificacion.identicos, r.proyecto.objetos.length - a.afectados.length);
  assert.ok(t3 - t0 < 20000, `${t3 - t0} ms`);
  console.log(`# rendimiento M6: ${(bytes.length / 1048576).toFixed(1)} MB, ${r.proyecto.objetos.length} objetos: importar+clasificar ${t1 - t0} ms, editar ${t2 - t1} ms, exportar+verificar ${t3 - t2} ms, heap +${((process.memoryUsage().heapUsed - h0) / 1048576).toFixed(0)} MB`);
});
