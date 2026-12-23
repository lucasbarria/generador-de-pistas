// UX M9: lógica pura de la pantalla principal (src/mapa_m9.js), sin navegador. El recorrido completo en la página: tests/ux_m9_chrome.test.js.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const M = require('../src/mapa_m9.js');
const LA = -53.8, LO = -68.2, MLO = 111320 * Math.cos(LA * Math.PI / 180), ll = (x, y) => [LA + y / 111320, LO + x / MLO];
// grafo mínimo con la forma de G (app.js buildGraph): O —a— X con dos calles más; b sigue por un nodo sin cruce (c) hasta el fin
function grafo() {
  const nodes = new Map(), edges = new Map(), adj = new Map(), N = { O: [-300, 0], X: [0, 0], M: [200, 0], F: [400, 0], S: [0, -300], B: [0, 300] };
  for (const [k, p] of Object.entries(N)) { nodes.set(k, { ll: ll(...p) }); adj.set(k, []); } nodes.set('9.5,1', { ll: ll(0, 300) }); adj.set('9.5,1', []);
  const e = (id, a, b, pts, unpaved) => { const keys = [a, ...pts.slice(1, -1).map((_, i) => id + i), b]; edges.set(id, { id, a, b, keys, pts: pts.map(p => ll(...p)), info: { unpaved } }); adj.get(a).push(id); if (a !== b) adj.get(b).push(id); };
  e('a', 'O', 'X', [[-300, 0], [-100, 0], [0, 0]], true); e('b', 'X', 'M', [[0, 0], [200, 0]], true); e('c', 'F', 'M', [[400, 0], [200, 0]], true); e('s', 'X', 'S', [[0, 0], [0, -300]], false); e('n', 'X', '9.5,1', [[0, 0], [0, 300]], false);
  return { nodes, edges, adj };
}
test('previa: sigue sola donde no hay cruce y para en el cruce, el fin o el borde de lo descargado', () => {
  const g = grafo(), b = M.previa(g, 'X', 'b', 'O'); assert.equal(b.fin, 'fin'); assert.deepEqual(b.keys, ['X', 'M', 'F']); assert.ok(Math.abs(b.m - 400) < 2, String(b.m)); assert.ok(b.tierra > 399);
  assert.equal(M.previa(g, 'O', 'a', null).fin, 'cruce'); assert.equal(M.previa(g, 'X', 'n', 'O').fin, 'sigue'); assert.equal(M.previa(g, 'X', 'a', 'O').fin, 'largada');
});
test('alternativas: de izquierda a derecha, con dirección, distancia y tipo de camino', () => {
  const g = grafo(), r = M.alternativas(g, ['s', 'b', 'n'], 'X', 'O', [ll(-300, 0), ll(-100, 0), ll(0, 0)]);
  assert.deepEqual(r.map(a => [a.letra, a.texto, a.piso]), [['A', 'Izquierda', 'piso sin dato'], ['B', 'Derecho', 'tierra'], ['C', 'Derecha', 'piso sin dato']]);
  assert.deepEqual(M.alternativas(g, ['s', 'n'], 'X', 'X', [ll(0, 0)]).map(a => a.texto), ['Hacia el norte', 'Hacia el sur'], 'al arrancar, por rumbo');
  assert.deepEqual(M.alternativas(g, ['a', 'b'], 'X', 'Z', [ll(-300, 5), ll(0, 0)]).map(a => a.texto), ['Seguir por este camino'], 'no ofrece volver por donde se vino');
});
test('recortar: llegada y largada en cualquier punto, sin perder los pasos para deshacer', () => {
  const p = ['a', 'b', 'c', 'd', 'e'], s = [0, 1, 3];
  assert.deepEqual(M.recortar(p, s, 2, 'K', 'llegada'), { path: ['a', 'b', 'c', 'K'], steps: [0, 1, 3] }); assert.deepEqual(M.recortar(p, s, 2, 'c', 'llegada').path, ['a', 'b', 'c']);
  assert.deepEqual(M.recortar(p, s, 2, 'K', 'largada'), { path: ['K', 'd', 'e'], steps: [0, 1] }); assert.deepEqual(M.recortar(p, s, 0, 'b', 'largada'), { path: ['b', 'c', 'd', 'e'], steps: [0, 2] });
  assert.equal(p.length, 5, 'no toca el original');
});
test('Generar: nunca sin recorrido ni con una propuesta sin aceptar, y siempre dice el motivo', () => {
  const b = { hay: true, puntos: 5, km: 8, maxKm: 60, avisoKm: 10 }; assert.deepEqual(M.estadoGenerar(b), { ok: true, motivo: '' });
  for (const [x, re] of [[{ hay: false, puntos: 0, km: 0 }, /Falta el recorrido/], [{ hay: false, puntos: 1, km: 0 }, /por dónde sigue/], [{ propuesta: true }, /propuesta/], [{ km: 61.2 }, /61,2 km y el máximo es 60/], [{ ocupado: true }, /Esperá/]]) { const e = M.estadoGenerar({ ...b, ...x }); assert.equal(e.ok, false); assert.match(e.motivo, re); }
  assert.match(M.estadoGenerar({ ...b, km: 20 }).motivo, /menos detalle/); assert.equal(M.estadoGenerar({ ...b, km: 50 }).ok, true);
});
test('GPS de referencia: misma regla que la generación (más de 20 alturas, a menos de 25 m)', () => {
  const linea = (y, h, n = 41) => Array.from({ length: n }, (_, i) => [...ll(i * 25, y), h]), ruta = [ll(0, 0), ll(2000, 0)];
  assert.ok(Math.abs(M.coberturaGPS(ruta, linea(5, 100)).parte - 0.5) < 0.03); assert.equal(M.coberturaGPS(ruta, linea(60, 100)).parte, 0); assert.equal(M.coberturaGPS(ruta, linea(5, 0)).alturas, 0, 'sin alturas no aporta'); assert.equal(M.coberturaGPS(ruta, linea(5, 100, 20)).parte, 0);
  const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8'); assert.match(app, /length > 20\) \{\n\s+const T0 = GTR/); assert.match(app, /let best = null, bd = 25;/);
});
test('textos: distancia, giros, nombre automático; el GPX no promete definir el trazado', () => {
  assert.equal(M.textoDist(347), '350 m'); assert.equal(M.textoDist(8240), '8,24 km'); assert.equal(M.textoDist(20400), '20,4 km'); assert.equal(M.giro(350, 20), 30); assert.equal(M.giro(10, 280), -90);
  assert.equal(M.nombreAuto(5, 'Ripio', false), 'Tramo 5 km ripio'); assert.equal(M.nombreAuto(8.24, null, true), 'Tramo 8,2 km con nieve');
  const T = fs.readFileSync(path.join(__dirname, '../src/template.html'), 'utf8'); assert.match(M.TEXTO_GPS, /No cambia el trazado/); assert.match(T, /GPS de referencia \(opcional\): aporta alturas medidas cuando el recorrido coincide con el tramo\. No cambia el trazado/);
});
test('OSRM: si falla no hay recta en lugar de la ruta (panel y modo experto)', () => {
  const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8'); assert.ok(!/uso línea recta/.test(app)); assert.match(app, /setRouteGeom\(\[\], ''\); setInfo\('Buscando la ruta por calles…'\)/);
});
