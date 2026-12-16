// M6 integración, modo A con un .pista.json REAL del generador (recorrido en lat/lon, sin eje en metros).
// El eje local se calcula con la MISMA proyección que app.js (Core.makeProj centrada en la caja del recorrido) y el
// importador lo toma como eje del proyecto. Validación estática: no hay Assetto Corsa acá.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../src/kn5_lector.js');
const E = require('../src/kn5_escritor.js');
const EJE = require('../src/m6_eje.js');
const I = require('../src/m6_importador.js');
const PJ = require('../src/m6_pistajson.js');
const Core = require('../src/core.js');

const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const POLI = JSON.parse(fs.readFileSync(path.join(FX, 'f10_proyecto', 'f10_proyecto.pista.json'), 'utf8')).m6_fixture.polilinea_local_m;
const ll2g = (lat, lon) => [(lon + 180) / 360 * PJ.WORLD, (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * PJ.WORLD];
const gkey = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);

// Un tramo real del generador tiene el origen local en el centro de la caja del recorrido (fetchBase). La polilínea de
// f09 no está centrada: se traslada el KN5 entero con la matriz del nodo raíz (equivale a lo que buildKN5 habría escrito
// con ese centro) y se arma el .pista.json en lat/lon.
function pistaReal(lat0, lon0) {
  const xs = POLI.map(p => p[0]), ys = POLI.map(p => p[1]);
  const xc = (Math.min(...xs) + Math.max(...xs)) / 2, yc = (Math.min(...ys) + Math.max(...ys)) / 2;
  const P = Core.makeProj(lat0, lon0), local = POLI.map(p => [p[0] - xc, p[1] - yc]), ll = local.map(p => P.inv(p[0], p[1]));
  // mitad de los puntos como clave de la grilla del mapa (como guarda el modo «calle por calle»), mitad como punto libre «f:lat,lon»
  const path_ = ll.map((p, i) => i % 2 ? gkey(...ll2g(p[0], p[1])) : 'f:' + p[0].toFixed(7) + ',' + p[1].toFixed(7));
  const M = L.leer(leerFx('f09_geometria_compleja.kn5')), raiz = M.raiz || M.nodos[0];
  assert.equal(raiz.clase, 1, 'la raíz del KN5 es un nodo base');
  raiz.matriz = raiz.matriz.slice(); raiz.matriz[12] += -xc; raiz.matriz[14] += yc; // AC: X = x, Z = −y
  const kn5 = E.escribir(M);
  const pj = { v: 1, app: 'generador-de-pistas', schema: 2, mode: 'route', inputs: { tname: 'tramo_real', traceMode: 'pick', closed: false, width: 7 }, pick: { path: path_, steps: [0], virtual: [] }, wps: [] };
  return { kn5, pj, local, xc, yc };
}

test('M6 modo A: la proyección de m6_pistajson es la de Core.makeProj (app.js)', () => {
  for (const [la, lo] of [[-54.6, -67.2], [-31.4, -64.2], [10, 20]]) {
    const a = PJ.makeProj(la, lo), b = Core.makeProj(la, lo);
    for (const p of [[la + 0.01, lo - 0.02], [la - 0.003, lo + 0.004]]) assert.deepEqual(a.fwd(...p), b.fwd(...p));
  }
  // clave de grilla → lat/lon igual que g2ll de app.js; clave libre tal cual
  assert.deepEqual(PJ.claveLL('f:-54.6262612,-67.2421884'), [-54.6262612, -67.2421884]);
  const g = ll2g(-54.6, -67.2), back = PJ.claveLL(gkey(...g));
  assert.ok(Math.abs(back[0] + 54.6) < 1e-7 && Math.abs(back[1] + 67.2) < 1e-7);
});

test('M6 modo A: .pista.json real (lat/lon) → eje en metros que coincide con el recorrido generado (±2 cm)', () => {
  const { pj, local } = pistaReal(-54.6262612, -67.2421884);
  const r = PJ.ejeLocal(pj, { makeProj: Core.makeProj });
  assert.ok(r.puntos, r.motivo); assert.equal(r.puntos.length, local.length); assert.equal(r.fuente, 'pick.path');
  r.puntos.forEach((p, i) => assert.ok(Math.hypot(p[0] - local[i][0], p[1] - local[i][1]) < 0.02, `punto ${i}: ${p} vs ${local[i]}`));
  // casos sin eje recuperable: mensaje claro, nunca un eje inventado
  assert.match(PJ.ejeLocal(Object.assign({}, pj, { inputs: { traceMode: 'auto' }, wps: [[-54.6, -67.2], [-54.61, -67.21]] })).motivo, /Ruta automática/);
  assert.match(PJ.ejeLocal(Object.assign({}, pj, { mode: 'area' })).motivo, /zona abierta/);
  assert.match(PJ.ejeLocal(Object.assign({}, pj, { pick: { path: ['f:1,2', 'basura'] } })).motivo, /ilegibles/);
  const cerr = PJ.ejeLocal(Object.assign({}, pj, { inputs: { traceMode: 'pick', closed: true } }));
  assert.deepEqual(cerr.puntos[cerr.puntos.length - 1], cerr.puntos[0], 'circuito cerrado: vuelve al primer punto');
});

test('M6 modo A: importar KN5 + .pista.json real usa el eje del proyecto (recuperado, confianza 1) y cae sobre la calzada', () => {
  const { kn5, pj } = pistaReal(-54.6262612, -67.2421884);
  const crudo = [{ ruta: 'tramo_real.kn5', bytes: kn5 }, { ruta: 'tramo_real.pista.json', texto: JSON.stringify(pj) }];
  // sin preparar: el importador no encuentra el eje en metros y lo reconstruye (inferido)
  const sin = I.importar({ archivos: crudo }); assert.ok(sin.ok);
  assert.equal(sin.proyecto.origen.modo, 'A'); assert.notEqual(sin.proyecto.eje.fuente, 'proyecto');
  // preparado con la proyección del generador: eje del proyecto
  const prep = PJ.prepararArchivos(crudo, { makeProj: Core.makeProj });
  assert.equal(prep.notas.length, 1); assert.match(prep.notas[0], /eje calculado desde pick\.path/);
  assert.equal(crudo[1].texto, JSON.stringify(pj), 'no modifica el archivo del usuario');
  const r = I.importar({ archivos: prep.archivos }); assert.ok(r.ok);
  assert.equal(r.proyecto.origen.modo, 'A'); assert.equal(r.proyecto.eje.fuente, 'proyecto'); assert.equal(r.proyecto.eje.confianza, 1);
  const c = r.informe.componentes.find(x => x.componente === 'Eje del camino'); assert.equal(c.nivel, 'recuperado');
  // el eje del proyecto está sobre la calzada: cerca del eje reconstruido desde el KN5 (independiente)
  const ep = EJE.crear(r.proyecto.eje.puntos), er = EJE.crear(sin.proyecto.eje.puntos);
  let max = 0; for (const p of er.puntos) { const q = EJE.proyectar(ep, p[0], p[2]); if (q.s > 5 && q.s < ep.longitud - 5) max = Math.max(max, q.dist); }
  assert.ok(max < 1.0, `eje del proyecto a ${max.toFixed(2)} m del reconstruido`);
  assert.ok(Math.abs(ep.longitud - er.longitud) < 10, `${ep.longitud} vs ${er.longitud}`);
  // la calzada del KN5 cae sobre el eje del proyecto (distancia lateral < medio ancho)
  const road = r.proyecto.objetos.filter(o => o.categoria === 'calzada' && o.tramo);
  assert.ok(road.length >= 2 && road.every(o => Math.max(Math.abs(o.tramo.offMin), Math.abs(o.tramo.offMax)) < 5), JSON.stringify(road.map(o => o.tramo)));
  // un proyecto con eje_local_m o polilínea de fixture no se toca
  const f10 = PJ.prepararArchivos([{ ruta: 'f10.pista.json', texto: fs.readFileSync(path.join(FX, 'f10_proyecto', 'f10_proyecto.pista.json'), 'utf8') }]);
  assert.equal(f10.notas.length, 0);
});
