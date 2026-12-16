// M6-B1/B3: proyecto intermedio, importador (modos A y B), eje, sectores, informe de recuperabilidad y clasificación.
// Fixtures propias de tests/fixtures/m6 (ninguna es Parque Nacional ni una pista de terceros). Todo en Node.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../src/kn5_lector.js');
const P = require('../src/m6_proyecto.js');
const EJE = require('../src/m6_eje.js');
const C = require('../src/m6_clasificador.js');
const I = require('../src/m6_importador.js');

const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
function carpetaF10() {
  const d = path.join(FX, 'f10_proyecto'), out = [];
  const walk = r => { for (const f of fs.readdirSync(path.join(d, r))) { const rr = r ? r + '/' + f : f, a = path.join(d, rr); if (fs.statSync(a).isDirectory()) walk(rr); else out.push({ ruta: rr, bytes: new Uint8Array(fs.readFileSync(a)) }); } };
  walk(''); out.push({ ruta: 'f10_proyecto.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }); return out;
}
// Verdad conocida por los nombres del generador (buildKN5): física <n><KEY> y prefijos de las bandas visuales.
const verdadGenerador = n => /^\d+VERGE/.test(n) ? 'banquina' : /^\d+(DITCH|SOFT)/.test(n) ? 'cuneta' : /^\d+(ROAD|GRAVEL)/.test(n) ? 'calzada' : /^\d+GRASS/.test(n) ? 'terreno_cercano' : /^SIDEVIS_.*DWALL/.test(n) ? 'talud' : /^STONES_/.test(n) ? 'piedra' : null;
function verdad(M, f) {
  const v = {};
  for (const n of M.mallas) {
    let c = verdadGenerador(n.nombre);
    if (f.startsWith('f05')) c = /ROAD/.test(n.nombre) ? 'calzada' : /TREE/.test(n.nombre) ? 'arbol' : /ROCK/.test(n.nombre) ? 'piedra' : 'auxiliar';
    if (f.startsWith('f06')) c = { '/Scene Root/Object001': 'calzada', '/Scene Root/polySurface12': 'terreno_cercano', '/Scene Root/mesh_0007': 'terreno_cercano' }[n.id] || 'desconocido';
    if (c) v[n.id] = c;
  }
  return v;
}
// nombres de mallas, materiales y texturas reemplazados por genéricos (como un KN5 convertido de otro juego)
function ofuscar(M) { M.mallas.forEach((n, i) => { n.nombre = 'Object' + String(i).padStart(3, '0'); }); M.materiales.forEach((m, i) => { m.nombre = 'Material.' + String(i).padStart(3, '0'); m.maps.forEach(p => { p.textura = `t${i}_${p.nombre}.dds`; }); }); }

test('M6 proyecto: sha256 puro = crypto; historial con deshacer/rehacer exacto; serializa y valida', () => {
  const c = require('crypto');
  for (const n of [0, 3, 55, 56, 64, 1000]) { const u = new Uint8Array(c.randomBytes(n)); assert.equal(P.sha256Puro(u), c.createHash('sha256').update(u).digest('hex'), `largo ${n}`); }
  const M = L.leer(leerFx('f02_carretera_terreno.kn5')), inv = L.inventario(M);
  const pr = P.crear({ modo: 'B', inventario: inv, kn5: [{ ruta: 'f02.kn5', sha256: 'x', bytes: 1, principal: true }] });
  assert.equal(pr.objetos.length, 4); assert.ok(pr.objetos.every(o => P.estado(o) === 'original'));
  const sinH = x => JSON.stringify(Object.assign({}, x, { historial: null }));
  const antes = sinH(pr), id = pr.objetos[0].id;
  P.transaccion(pr, 'prueba', {}, 'cambia material', set => { set(['objetos', { id }, 'overrides', 'material'], 'zz_pasto'); set(['objetos', { id }, 'nota'], 'nueva clave'); });
  assert.equal(P.estado(P.objeto(pr, id)), 'modificado');
  const despues = sinH(pr);
  P.deshacer(pr); assert.equal(sinH(pr), antes, 'deshacer vuelve exactamente al estado anterior (incluso borra claves nuevas)');
  P.rehacer(pr); assert.equal(sinH(pr), despues, 'rehacer reaplica exacto');
  assert.equal(P.transaccion(pr, 'nada', {}, 'sin cambios', () => {}), null, 'una operación sin cambios no ensucia el historial');
  P.deshacer(pr); P.transaccion(pr, 'otra', {}, 'x', set => set(['objetos', { id }, 'categoria'], 'calzada'));
  assert.equal(P.puedeRehacer(pr), false, 'una operación nueva descarta lo deshecho');
  // error dentro de la transacción: se revierte lo parcial
  assert.throws(() => P.transaccion(pr, 'mal', {}, 'x', set => { set(['objetos', { id }, 'categoria'], 'cuneta'); throw new Error('falla'); }), /falla/);
  assert.equal(P.objeto(pr, id).categoria, 'calzada');
  const re = P.deserializar(P.serializar(pr)); assert.equal(re.objetos.length, 4);
  assert.throws(() => P.deserializar(JSON.stringify(Object.assign({}, pr, { version: 99 }))), /más nueva/);
  assert.throws(() => P.deserializar('{"formato":"otro"}'), /No es un proyecto M6/);
  assert.throws(() => P.deserializar(JSON.stringify(Object.assign({}, pr, { objetos: [pr.objetos[0], pr.objetos[0]] }))), /repetido/);
});

test('M6 eje: reconstruido desde la calzada de f09 coincide con la polilínea del proyecto f10 (error medio < 0,5 m)', () => {
  const M = L.leer(leerFx('f09_geometria_compleja.kn5')), pts = [];
  for (const n of M.mallas) if (/^\d+(ROAD|GRAVEL)$/.test(n.nombre)) { const g = L.mallaGeometria(M, n), w = []; for (let i = 0; i < n.nv; i++) w.push(...L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2])); EJE.muestrearSuperficie(w, g.idx, 1, pts); }
  const e = EJE.reconstruir(pts), j = JSON.parse(fs.readFileSync(path.join(FX, 'f10_proyecto/f10_proyecto.pista.json'), 'utf8'));
  const ref = EJE.crear(j.m6_fixture.polilinea_local_m.map(p => [p[0], 0, -p[1]]));
  const d = EJE.comparar(e, ref);
  assert.ok(d.media < 0.5, `error medio ${d.media.toFixed(3)} m`); assert.ok(d.maxima < 1.5, `error máximo ${d.maxima.toFixed(3)} m`);
  assert.ok(Math.abs(e.ancho - j.inputs.width) < 0.5, `ancho ${e.ancho} vs ${j.inputs.width}`);
  assert.ok(e.longitud > 195 && e.longitud < 215, `largo ${e.longitud}`);
  // convención de lado: un punto a la izquierda del avance tiene off > 0
  const a = e.puntos[10], b = e.puntos[11], tx = b[0] - a[0], tz = b[2] - a[2], Ln = Math.hypot(tx, tz);
  const q = EJE.proyectar(e, a[0] + 3 * tz / Ln, a[2] - 3 * tx / Ln); assert.ok(Math.abs(q.off - 3) < 0.05, `off ${q.off}`);
});

test('M6 importador modo B (solo KN5 f09): proyecto, eje inferido, sectores, informe con niveles y sin texto de Lua ejecutado', () => {
  const r = I.importar({ archivos: [{ ruta: 'f09_geometria_compleja.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }] });
  assert.ok(r.ok); const pr = r.proyecto;
  assert.equal(pr.origen.modo, 'B'); assert.match(pr.origen.motivoModo, /solo KN5/);
  assert.equal(pr.objetos.length, 34); assert.ok(pr.objetos.every(o => o.origen.id === o.id && o.categoria && o.sector), 'todo objeto tiene origen, categoría y sector');
  assert.ok(pr.eje && pr.eje.fuente === 'reconstruido' && pr.eje.confianza > 0.6);
  assert.deepEqual(pr.sectores.map(s => s.id), ['s1', 's2', 's3']);
  const comp = Object.fromEntries(r.informe.componentes.map(c => [c.componente, c]));
  assert.equal(comp['Geometría (mallas, vértices, UV, normales)'].nivel, 'recuperado');
  assert.equal(comp['Eje del camino'].nivel, 'inferido', 'en modo B el eje es inferido, nunca «recuperado»');
  assert.equal(comp['Agarre y física (surfaces.ini)'].nivel, 'no_recuperable');
  assert.equal(comp['Mallas físicas y su KEY'].nivel, 'inferido');
  assert.equal(comp['Parámetros de generación (semillas, perfiles, DEM)'].nivel, 'no_recuperable');
  for (const c of r.informe.componentes) { assert.ok(I.NIVELES.includes(c.nivel), c.nivel); assert.ok(c.confianza >= 0 && c.confianza <= 1); }
  // el proyecto no guarda bytes pesados (texturas y geometría por referencia)
  const json = P.serializar(pr); assert.ok(json.length < 120000, `proyecto ${json.length} B`); assert.ok(!/"datos"/.test(json));
  assert.equal(pr.origen.kn5[0].sha256, P.sha256(leerFx('f09_geometria_compleja.kn5')));
});

test('M6 importador modo A (f10: KN5 + proyecto + surfaces + ext_config + Lua): parámetros y eje recuperados, Lua desactivado', () => {
  const r = I.importar({ archivos: carpetaF10() });
  assert.ok(r.ok); const pr = r.proyecto;
  assert.equal(pr.origen.modo, 'A'); assert.equal(pr.eje.fuente, 'proyecto'); assert.equal(pr.eje.ancho, 7);
  assert.ok(pr.origen.proyectoGenerador.inputs && pr.origen.proyectoGenerador.inputs.width === 7);
  const comp = Object.fromEntries(r.informe.componentes.map(c => [c.componente, c]));
  for (const k of ['Eje del camino', 'Agarre y física (surfaces.ini)', 'Mallas físicas y su KEY', 'Parámetros de generación (semillas, perfiles, DEM)', 'Ancho de calzada', 'Configuración CSP (ext_config.ini)']) assert.equal(comp[k].nivel, 'recuperado', k);
  assert.match(comp['Scripts Lua'].detalle, /DESACTIVADOS/);
  assert.equal(pr.origen.carpeta.lua[0].estado, 'desactivado (no se ejecuta)');
  assert.equal(pr.superficies.lista.length, 8); assert.ok(pr.objetos.filter(o => o.superficie).every(o => o.superficie.certeza === 'recuperado'));
  // el eje del proyecto tiene alturas de la calzada (no 0)
  assert.ok(pr.eje.puntos.every(p => p[1] > 199 && p[1] < 207));
  // mismo esquema que el modo B (un solo proyecto intermedio)
  const b = I.importar({ archivos: [{ ruta: 'f09.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }] }).proyecto;
  assert.deepEqual(Object.keys(pr).sort(), Object.keys(b).sort());
});

test('M6 importador: KN5 corrupto, sin KN5 y rutas peligrosas → error comprensible, nunca excepción', () => {
  const base = leerFx('f02_carretera_terreno.kn5');
  for (const [nom, b, cod] of [['truncado', base.slice(0, 500), 'TRUNCADO'], ['firma', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), 'FIRMA'], ['vacío', new Uint8Array(0), 'TRUNCADO']]) {
    const r = I.importar({ archivos: [{ ruta: 'x.kn5', bytes: b }] });
    assert.equal(r.ok, false, nom); assert.equal(r.error.codigo, cod, nom); assert.match(r.error.mensaje, /no se puede importar/);
  }
  const lim = I.importar({ archivos: [{ ruta: 'x.kn5', bytes: base }], opciones: { limites: { maxBytes: 1000 } } });
  assert.equal(lim.ok, false); assert.equal(lim.error.codigo, 'LIMITE');
  const sin = I.importar({ archivos: [{ ruta: 'surfaces.ini', texto: '[SURFACE_0]\nKEY=ROAD' }] }); assert.equal(sin.ok, false); assert.equal(sin.error.codigo, 'SIN_KN5');
  const tr = I.importar({ archivos: [{ ruta: '../../fuera.kn5', bytes: base }] }); assert.equal(tr.ok, false, 'un KN5 con ruta peligrosa no se usa');
  const ab = new AbortController(); ab.abort();
  const can = I.importar({ archivos: [{ ruta: 'x.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }], opciones: { signal: ab.signal } });
  assert.equal(can.ok, false); assert.equal(can.error.codigo, 'CANCELADO');
});

test('M6 clasificación: acierto contra la verdad conocida por nombre (f02, f05, f06, f09) y con nombres ofuscados', () => {
  const res = {};
  for (const f of ['f02_carretera_terreno', 'f05_objetos_vegetacion', 'f06_nombres_genericos', 'f09_geometria_compleja']) {
    const M = L.leer(leerFx(f + '.kn5')), v = verdad(M, f), r = C.clasificar(M), m = C.medir(r, v);
    res[f] = m.acierto;
    assert.ok(m.acierto >= 0.9, `${f}: acierto ${m.acierto} ${JSON.stringify(m.detalle)}`);
  }
  // f06 (nombres genéricos): la calzada y el terreno salen por geometría; los cuadrados sueltos quedan desconocidos
  const M6 = L.leer(leerFx('f06_nombres_genericos.kn5')), r6 = C.clasificar(M6);
  assert.equal(r6.porObjeto.get('/Scene Root/Object001').categoria, 'calzada');
  assert.equal(r6.porObjeto.get('/Scene Root/Box01').categoria, 'desconocido');
  assert.match(r6.eje.via, /geometría/);
  // ofuscados: sin nombres (mallas, materiales ni texturas); solo forma, posición, orientación y shader
  const ofu = {};
  for (const f of ['f02_carretera_terreno', 'f09_geometria_compleja']) {
    const M = L.leer(leerFx(f + '.kn5')), v = verdad(M, f); ofuscar(M);
    const r = C.clasificar(M), m = C.medir(r, v); ofu[f] = m;
    assert.ok(r.eje && r.eje.ancho > 6 && r.eje.ancho < 9, `${f} ofuscado: el eje se reconstruye por geometría (ancho ${r.eje && r.eje.ancho})`);
    const calz = Object.entries(v).filter(([, c]) => c === 'calzada').map(([id]) => id).filter(id => C.rasgos(M, M.mallas.find(n => n.id === id)).area > 50);
    assert.ok(calz.every(id => r.porObjeto.get(id).categoria === 'calzada'), `${f} ofuscado: las calzadas grandes se reconocen`);
  }
  assert.equal(ofu.f02_carretera_terreno.acierto, 1);
  assert.ok(ofu.f09_geometria_compleja.acierto >= 0.45, `f09 ofuscado ${ofu.f09_geometria_compleja.acierto}`);
  console.log(`# clasificación: con nombres ${Object.entries(res).map(([k, v]) => k.slice(0, 3) + ' ' + (v * 100).toFixed(0) + '%').join(', ')}; ofuscados f02 ${(ofu.f02_carretera_terreno.acierto * 100).toFixed(0)}%, f09 ${(ofu.f09_geometria_compleja.acierto * 100).toFixed(0)}% (${ofu.f09_geometria_compleja.desconocidos} desconocidos, ${ofu.f09_geometria_compleja.errores} errores)`);
});

test('M6 clasificación: no depende solo del nombre; la corrección manual no se pisa', () => {
  // una malla llamada ROAD pero vertical y lejos del eje no es calzada con confianza alta
  const M = L.leer(leerFx('f05_objetos_vegetacion.kn5'));
  const arbol = M.mallas.find(n => n.nombre === 'TREE_0'); arbol.nombre = 'ROAD_9';
  const r = C.clasificar(M); const x = r.porObjeto.get(arbol.id);
  assert.notEqual(x.categoria, 'calzada', `TREE_0 renombrado a ROAD_9 quedó ${x.categoria}`);
  assert.ok(x.motivos.some(m => /shader|transparencia/.test(m)), 'pesa el material/shader');
  const r2 = C.clasificar(L.leer(leerFx('f05_objetos_vegetacion.kn5')), { manual: { '/f05/1ROAD': 'cuneta' } });
  assert.equal(r2.porObjeto.get('/f05/1ROAD').categoria, 'cuneta'); assert.equal(r2.porObjeto.get('/f05/1ROAD').clasificadoPor, 'manual');
  // malla invisible = colisión
  const M3 = L.leer(leerFx('f02_carretera_terreno.kn5')); M3.mallas[3].visible = 0; M3.mallas[3].nombre = 'Object9';
  assert.equal(C.clasificar(M3).porObjeto.get(M3.mallas[3].id).categoria, 'colision');
});
