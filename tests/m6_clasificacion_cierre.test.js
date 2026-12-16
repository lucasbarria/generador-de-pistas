// M6 cierre: (1) clasificación manual — marcar «desconocido» o cambiar la categoría no toca geometría ni bytes
// exportados, se guarda en el .rallyproject y persiste al reabrir; (2) reglas de nombres de pistas de AC (Kunos y mods)
// sobre fixtures SINTÉTICAS que imitan esos nombres (no se usa ningún archivo de terceros) sin pisar lo seguro ni lo
// manual; (3) clasificación/importación por tandas cancelable con AbortSignal, con la MISMA salida que la síncrona.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../src/kn5_lector.js');
const E = require('../src/kn5_escritor.js');
const P = require('../src/m6_proyecto.js');
const C = require('../src/m6_clasificador.js');
const I = require('../src/m6_importador.js');
const ED = require('../src/m6_edicion.js');
const X = require('../src/m6_exportar.js');
const R = require('../src/m6_rallyproject.js');

const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const iguales = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const I16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ---------- (1) clasificación manual ----------
test('M6 clasificación manual: marcar «desconocido» y cambiar categoría no toca geometría ni bytes; se guarda en el .rallyproject y persiste al reabrir', () => {
  const kn5 = leerFx('f09_geometria_compleja.kn5');
  const r = I.importar({ archivos: [{ ruta: 'f09.kn5', bytes: kn5 }] }), pr = r.proyecto, M = r.modelo;
  const geo0 = JSON.stringify(pr.objetos.map(o => o.overrides));
  const ids = pr.objetos.filter(o => o.categoria === 'calzada').map(o => o.id), road = ids[0], cun = pr.objetos.find(o => o.categoria === 'cuneta').id;
  ED.cambiarCategoria(pr, [road], 'desconocido');
  ED.cambiarCategoria(pr, [cun], 'edificio');
  const ob = id => P.objeto(pr, id);
  assert.deepEqual([ob(road).categoria, ob(road).clasificadoPor, ob(road).confianza], ['desconocido', 'manual', 1]);
  assert.deepEqual([ob(cun).categoria, ob(cun).clasificadoPor], ['edificio', 'manual']);
  assert.equal(JSON.stringify(pr.objetos.map(o => o.overrides)), geo0, 'la categoría no agrega cambios de geometría');
  // exportar: el KN5 sale idéntico al original (la categoría no viaja al KN5)
  const ex = X.exportar(pr, M, { nombre: 'f09_cat' }); assert.ok(ex.informe.ok);
  assert.ok(iguales(ex.archivos.find(a => /\.kn5$/.test(a.ruta)).bytes, kn5), 'solo categorías: KN5 byte-idéntico');
  // un desconocido marcado a mano queda fuera de las ediciones por zona (salvo confirmación explícita)
  const pv = ED.previsualizarGeometria(pr, M, { tipo: 'elevar', d0: 0, d1: 400, transicion: 5, dy: 0.3 });
  assert.ok(!pv.afectados.some(a => a.id === road) && pv.excluidos.some(x => x.id === road && /desconocido/.test(x.motivo)));
  // .rallyproject: guardar, reabrir, las categorías manuales siguen; reexporta idéntico; deshacer funciona tras reabrir
  const rp = R.guardar(pr, { kn5 });
  const ab = R.abrir(rp, { disponibles: [{ ruta: 'otra/f09.kn5', bytes: kn5 }] });
  assert.ok(ab.puedeExportar);
  const ob2 = id => P.objeto(ab.proyecto, id);
  assert.deepEqual([ob2(road).categoria, ob2(road).clasificadoPor], ['desconocido', 'manual']);
  assert.deepEqual([ob2(cun).categoria, ob2(cun).clasificadoPor], ['edificio', 'manual']);
  assert.ok(iguales(X.exportar(ab.proyecto, ab.modelo, { nombre: 'f09_cat' }).archivos.find(a => /\.kn5$/.test(a.ruta)).bytes, kn5));
  P.deshacer(ab.proyecto); assert.equal(ob2(cun).categoria, 'cuneta'); assert.equal(ob2(cun).clasificadoPor, 'auto');
  P.rehacer(ab.proyecto); assert.equal(ob2(cun).categoria, 'edificio');
  // una categoría que no existe se rechaza (no se escribe basura en el proyecto)
  assert.throws(() => ED.cambiarCategoria(pr, [road], 'tribuna_inventada'), /Categoría inválida/);
  // reclasificar con las correcciones como `manual` no las pisa
  const man = Object.fromEntries(pr.objetos.filter(o => o.clasificadoPor === 'manual').map(o => [o.id, o.categoria]));
  const rc = C.clasificar(L.leer(kn5), { manual: man });
  assert.equal(rc.porObjeto.get(road).categoria, 'desconocido'); assert.equal(rc.porObjeto.get(cun).categoria, 'edificio');
});

// ---------- (2) reglas de nombres de pistas de AC (fixture sintética estilo Kunos) ----------
function caja(cx, cz, ax, ay, az, y0) {
  const x0 = cx - ax / 2, x1 = cx + ax / 2, z0 = cz - az / 2, z1 = cz + az / 2, b = y0 || 0, t = b + ay;
  const pos = new Float32Array([x0, b, z0, x1, b, z0, x1, b, z1, x0, b, z1, x0, t, z0, x1, t, z0, x1, t, z1, x0, t, z1]);
  const idx = new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  return { pos, idx };
}
function grilla(x0, z0, ancho, largo, nx, nz) {
  const pos = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + ancho * i / nx, 0, z0 + largo * j / nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}
const mat = (nombre, shader) => ({ nombre, shader: shader || 'ksPerPixel', blend: 0, alphaTest: 0, depth: 0, props: [{ nombre: 'ksDiffuse', a: 0.6, b: [0, 0], c: [0, 0, 0], d: [0, 0, 0, 0] }], maps: [] });
const malla = (nombre, material, g, extra) => Object.assign({ clase: 2, nombre, activo: 1, sombras: 1, visible: 1, transparente: 0, material, capa: 0, renderizable: 1, geometria: g, hijos: [] }, extra || {});
const MATS = ['asph', 'grass', 'generic', 'tyres_black', 'flag_mat', 'crowd_mat'];
function kunosSintetica() {
  const hijos = [
    malla('asph-visible', 0, grilla(-6, 0, 12, 300, 4, 60)),
    malla('1ROAD', 0, grilla(-6, 0, 12, 300, 4, 60), { visible: 0 }),
    malla('06GRASS001', 1, grilla(7, 0, 30, 300, 6, 60), { visible: 0 }),
    malla('KSBB_Grandstand01_KSLAYER1', 2, caja(-30, 100, 40, 8, 12)), // tribuna por palabra
    malla('KSBB_0045_KSLAYER2', 2, caja(-12, 150, 6, 2.5, 0.2, 0.5)), // KSBB sin palabra, panel chico → cartel
    malla('KSBB_0099_KSLAYER1', 2, caja(-40, 220, 30, 10, 15)), // KSBB sin palabra, volumen grande → edificio
    malla('tyres_wall_03', 2, caja(8, 60, 0.6, 1.2, 10)),
    malla('TYRESTACK_12', 2, caja(8, 80, 0.6, 0.6, 0.6)),
    malla('Car_Parked_01', 2, caja(25, 40, 1.8, 1.4, 4.4)),
    malla('crowd_A_KSLAYER1', 2, caja(-30, 100, 30, 1.8, 2, 8)),
    malla('Object512', 3, caja(9, 120, 0.6, 1, 8)), // sin nombre útil; material «tyres_black»
    malla('Box17', 2, caja(60, 10, 1, 1, 1)), // sin pistas: queda desconocido
    malla('flag_post_01', 4, caja(-8, 30, 0.05, 1, 1.5, 3)),
    malla('Object900', 4, caja(-8, 35, 0.05, 1, 1.5, 3)), // material con shader ksFlags
    malla('AC_POBJECT_cone_1', 2, caja(3, 70, 0.3, 0.5, 0.3)),
  ];
  return E.escribir({ version: 6, extra: 0, texturas: [], materiales: MATS.map(n => mat(n, n === 'flag_mat' ? 'ksFlags' : n === 'crowd_mat' ? 'ksPerPixelAT' : 'ksPerPixel')), raiz: { clase: 1, nombre: 'FBX: pista.FBX', activo: 1, matriz: I16.slice(), hijos } });
}

test('M6 clasificación: reglas de nombres de pistas de AC (KSBB_, neumáticos, vehículos, público, banderas) sobre una fixture sintética', () => {
  const M = L.leer(kunosSintetica()), r = C.clasificar(M), sin = C.clasificar(L.leer(kunosSintetica()), { reglasPistasAC: false });
  const cat = n => r.porObjeto.get(M.mallas.find(m => m.nombre === n).id);
  const esperado = {
    KSBB_Grandstand01_KSLAYER1: 'edificio', KSBB_0045_KSLAYER2: 'cartel', KSBB_0099_KSLAYER1: 'edificio', tyres_wall_03: 'guardarrail', TYRESTACK_12: 'guardarrail',
    Car_Parked_01: 'auxiliar', crowd_A_KSLAYER1: 'auxiliar', Object512: 'guardarrail', flag_post_01: 'cartel', Object900: 'cartel', Box17: 'desconocido',
  };
  for (const [n, c] of Object.entries(esperado)) assert.equal(cat(n).categoria, c, `${n}: ${cat(n).categoria} (${cat(n).motivos[0]})`);
  // confianza y motivo: siempre informados, menores a «alta» y con la regla al frente
  for (const n of Object.keys(esperado).filter(n => n !== 'Box17')) {
    const x = cat(n);
    if (x.reglaNombre) { assert.ok(x.confianza >= 0.5 && x.confianza <= 0.7, `${n} ${x.confianza}`); assert.match(x.motivos[0], /regla de pistas de AC/); }
  }
  assert.match(cat('Object512').motivos[0], /material «tyres_black»/);
  assert.match(cat('Object900').motivos[0], /ksFlags/);
  // nada de lo que ya estaba bien clasificado cambia: física, puntos AC y todo lo de confianza alta
  for (const n of M.mallas) {
    const a = sin.porObjeto.get(n.id), b = r.porObjeto.get(n.id);
    if (a.categoria === 'desconocido' || a.confianza < C.CONF_ALTA) continue;
    assert.deepEqual([b.categoria, b.confianza], [a.categoria, a.confianza], `${n.nombre}: tenía confianza alta y cambió`);
  }
  for (const n of ['1ROAD', '06GRASS001', 'AC_POBJECT_cone_1']) assert.equal(cat(n).categoria, sin.porObjeto.get(M.mallas.find(m => m.nombre === n).id).categoria, n);
  assert.ok(r.porReglaNombre >= 8, `por regla: ${r.porReglaNombre}`);
  const desc = x => Object.values(x.resumen).length && (x.resumen.desconocido || 0);
  assert.ok(desc(r) < desc(sin), `desconocidos ${desc(sin)} → ${desc(r)}`);
  // la corrección manual gana siempre
  const id = M.mallas.find(m => m.nombre === 'tyres_wall_03').id;
  assert.equal(C.clasificar(L.leer(kunosSintetica()), { manual: { [id]: 'desconocido' } }).porObjeto.get(id).categoria, 'desconocido');
  // sin nombres (usarNombres: false) no se aplica ninguna regla de nombres
  assert.equal(C.clasificar(L.leer(kunosSintetica()), { usarNombres: false }).porReglaNombre, 0);
  // la exportación sin cambios sigue byte-idéntica (la clasificación no toca bytes)
  const kn5 = kunosSintetica(), imp = I.importar({ archivos: [{ ruta: 'k.kn5', bytes: kn5 }] });
  assert.ok(iguales(X.exportar(imp.proyecto, imp.modelo, { nombre: 'k2' }).archivos.find(a => /\.kn5$/.test(a.ruta)).bytes, kn5));
  console.log(`# reglas AC (sintética Kunos): desconocidos ${desc(sin)} → ${desc(r)}; ${r.porReglaNombre} por regla de nombre`);
});

test('M6 clasificación: las reglas de AC no cambian las fixtures del generador (f02, f05, f06, f09)', () => {
  for (const f of ['f02_carretera_terreno', 'f05_objetos_vegetacion', 'f06_nombres_genericos', 'f09_geometria_compleja']) {
    const a = C.clasificar(L.leer(leerFx(f + '.kn5')), { reglasPistasAC: false }), b = C.clasificar(L.leer(leerFx(f + '.kn5')));
    for (const [id, x] of a.porObjeto) assert.equal(b.porObjeto.get(id).categoria, x.categoria, `${f} ${id}`);
  }
  // nombres reconocidos y no reconocidos
  const tk = C.tokensAC('KSBB_GrandStand01_KSLAYER1'); assert.ok(tk.includes('grand') || tk.includes('grandstand') || tk.includes('stand'), tk.join(','));
  assert.equal(C.reglaPistaAC({ nombre: 'carpet_01', visible: 1 }, null, null), null, '«carpet» no es «car»');
  assert.equal(C.reglaPistaAC({ nombre: '10TYRES', visible: 1 }, null, null), null, 'una malla física <n><KEY> no se toca');
  assert.equal(C.reglaPistaAC({ nombre: 'tyres_1', visible: 0 }, null, null), null, 'una malla invisible no se toca');
});

// ---------- (3) por tandas y cancelable ----------
const limpiar = x => JSON.parse(JSON.stringify(x, (k, v) => (k === 'ms' ? undefined : v instanceof Map ? [...v] : v)));

test('M6 clasificación por tandas: misma salida que la síncrona (f09, sintética Kunos, pista de 2 km); cede al event loop', async () => {
  const { pistaSintetica } = require('../tools/m6/pista_sintetica.js');
  const casos = [['f09', leerFx('f09_geometria_compleja.kn5')], ['kunos', kunosSintetica()], ['2km', pistaSintetica(2000).bytes]];
  for (const [n, b] of casos) {
    const s = C.clasificar(L.leer(b)), a = await C.clasificarAsync(L.leer(b), { msPorTanda: 1 });
    assert.deepEqual(limpiar(a), limpiar(s), `${n}: clasificación async ≠ sync`);
    const is = I.importar({ archivos: [{ ruta: n + '.kn5', bytes: b }], opciones: { reloj: () => 'fijo' } });
    const ia = await I.importarAsync({ archivos: [{ ruta: n + '.kn5', bytes: b }], opciones: { reloj: () => 'fijo', msPorTanda: 1 } });
    assert.ok(ia.ok); assert.deepEqual(limpiar(ia.proyecto), limpiar(is.proyecto), `${n}: proyecto async ≠ sync`);
    assert.deepEqual(limpiar(ia.informe), limpiar(is.informe));
  }
  // cede: un temporizador corre MIENTRAS se clasifica
  let ticks = 0; const iv = setInterval(() => ticks++, 0);
  const progreso = [];
  await I.importarAsync({ archivos: [{ ruta: 's.kn5', bytes: pistaSintetica(2000).bytes }], opciones: { msPorTanda: 2, onProgreso: p => progreso.push(p) } });
  clearInterval(iv);
  assert.ok(ticks > 0, 'el event loop atendió temporizadores durante la clasificación');
  assert.ok(progreso.length > 3 && progreso.every(p => p.fase && p.total > 0), 'informa progreso');
});

test('M6 clasificación por tandas: se cancela con AbortController a mitad, sin proyecto válido, y la siguiente corrida da lo mismo', async () => {
  const { pistaSintetica } = require('../tools/m6/pista_sintetica.js');
  const b = pistaSintetica(3000).bytes, ref = I.importar({ archivos: [{ ruta: 's.kn5', bytes: b }], opciones: { reloj: () => 'fijo' } });
  // abortado a mitad (tras varias tandas)
  const ctrl = new AbortController(); let tandas = 0;
  const r = await I.importarAsync({ archivos: [{ ruta: 's.kn5', bytes: b }], opciones: { signal: ctrl.signal, msPorTanda: 1, onProgreso: () => { if (++tandas === 5) ctrl.abort(); } } });
  assert.equal(tandas, 5, 'se canceló en la tanda en que se pidió');
  assert.equal(r.ok, false); assert.equal(r.error.codigo, 'CANCELADO'); assert.equal(r.proyecto, undefined); assert.equal(r.modelo, undefined);
  // ya abortado antes de empezar
  const ya = new AbortController(); ya.abort();
  const r0 = await I.importarAsync({ archivos: [{ ruta: 's.kn5', bytes: b }], opciones: { signal: ya.signal } });
  assert.equal(r0.ok, false); assert.equal(r0.error.codigo, 'CANCELADO');
  // clasificarAsync rechaza con CANCELADO y corre el finally del generador (libera los rasgos)
  const c2 = new AbortController(); let k = 0;
  await assert.rejects(C.clasificarAsync(L.leer(b), { signal: c2.signal, msPorTanda: 1, onProgreso: () => { if (++k === 3) c2.abort(); } }), e => e.codigo === 'CANCELADO');
  // generador: return() a mitad libera (no queda nada a medio armar) y no lanza
  const M = L.leer(b), g = C.clasificarPasos(M); for (let i = 0; i < 10; i++) g.next(); assert.deepEqual(g.return(undefined), { value: undefined, done: true });
  // la próxima importación completa da exactamente lo mismo que la síncrona
  const ok = await I.importarAsync({ archivos: [{ ruta: 's.kn5', bytes: b }], opciones: { reloj: () => 'fijo', msPorTanda: 1 } });
  assert.deepEqual(limpiar(ok.proyecto), limpiar(ref.proyecto));
});
