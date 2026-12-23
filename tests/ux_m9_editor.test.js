// UX M9 fase 7, parte pura: qué herramientas corresponden a lo que se toca y cómo se cuenta la revisión.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), M = require('../src/editor_m9.js');
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('M9 editor: lo que se toca decide el grupo', () => {
  const t = (que, lat, radio) => M.grupoDe({ que, lat, hw: 2, borde: 4, radio });
  assert.equal(t('suelo', 0, 60), 'curva'); assert.equal(t('suelo', 1.9, 0), 'camino'); assert.equal(t('suelo', -1, 400), 'camino'); assert.equal(t('suelo', -3, 60), 'borde'); assert.equal(t('suelo', 5.9, 0), 'borde'); assert.equal(t('suelo', 6.1, 60), 'terreno'); assert.equal(t('objeto', 0, 60), 'entorno'); assert.equal(t('agua', 30, 0), 'agua');
  const e = (kind, x, g) => M.grupoDeEdicion({ kind, ...x }, g); assert.equal(e('shape'), 'curva'); assert.equal(e('bank'), 'curva'); assert.equal(e('barr'), 'borde'); assert.equal(e('piso', { road: 'keep' }), 'borde'); assert.equal(e('piso', { road: 'MUD' }), 'camino'); assert.equal(e('pothole'), 'camino'); assert.equal(e('pothole', {}, 'agua'), 'agua'); assert.equal(e('serr'), 'camino'); assert.equal(M.grupoDeEdicion(null), null);
});

test('M9 editor: los grupos usan herramientas que existen y «Todas» no deja ninguna afuera', () => {
  const ed = SRC('editor3d.js'), T = ed.slice(ed.indexOf('const ED_TOOLS = ['), ed.indexOf('// parámetros editables con número')), ids = [...T.matchAll(/^  \['(\w+)', /gm)].map(m => m[1]); assert.equal(ids.length, 18);
  for (const [g, x] of Object.entries(M.GRUPOS)) for (const [k] of x.t || []) if (!k.includes(':')) assert.ok(ids.includes(k), g + ' ' + k);
  assert.equal(M.GRUPOS.todas.t, null); assert.deepEqual(M.GRUPOS.camino.t.map(q => q[0]), ['width', 'floor', 'height', 'jump', 'bump', 'pothole', 'ruts', 'serr']); assert.deepEqual(M.GRUPOS.curva.t.map(q => q[0]), ['curve', 'bank']);
  assert.match(ed, /ED_TOOLS\.map\(\(\[k, name, tip\]\) => `<button/); const pt = require('../src/pincel.js'); for (const [k] of M.GRUPOS.terreno.t) assert.ok(pt.OPS[k.slice(3)], k); assert.match(SRC('objetos.js'), /charco: \['Charco'/); assert.match(SRC('objetos.js'), /\['lake', /);
});

test('M9 revisión: cada tipo de zona de VALID tiene un texto simple y una herramienta', () => {
  const app = SRC('app.js'), V = app.slice(app.indexOf('const VALID = {'), app.indexOf('  text(rep) {')), tipos = new Set([...V.matchAll(/add\(i, '([^']+)'/g)].map(m => m[1])); for (const m of V.matchAll(/'(quiebre de \w+)'/g)) tipos.add(m[1]); tipos.add('calzadas que se pisan'); assert.equal(tipos.size, 9, [...tipos].join());
  for (const t of tipos) { const x = M.explicar({ type: t, val: 0.2, cls: 'desconocido' }); assert.notEqual(x.texto, t); assert.ok(x.herr && x.herrN, t); assert.doesNotMatch(x.texto, /VALID|undefined|NaN|perfil|DEM/); }
  assert.match(M.explicar({ type: 'pendiente fuerte', val: -0.19, cls: 'medición confirmada' }).texto, /Bajada muy fuerte \(19 %\)/); assert.match(M.explicar({ type: 'pendiente fuerte', val: 0.2, cls: 'medición confirmada' }).nota, /también es así/); assert.equal(M.explicar({ type: 'algo nuevo', val: 1 }).texto, 'algo nuevo');
});

test('M9 revisión: zonas que se tocan = un sector; ninguna se pierde; los tres estados', () => {
  const z = (d0, d1, type = 'pendiente fuerte') => ({ d0, d1, type, val: 0.2, cls: 'desconocido' }), S = M.sectores([z(500, 520), z(100, 110), z(105, 130, 'peralte fuerte'), z(140, 141, 'cambio brusco de ancho')]);
  assert.deepEqual(S.map(s => [s.d0, s.d1, s.zonas.length]), [[100, 141, 3], [500, 520, 1]]); assert.equal(S[0].texto, 'El ancho cambia de golpe'); assert.equal(S[0].motivos.length, 3);
  const L = M.sectores(Array.from({ length: 50 }, (_, i) => z(i * 20, i * 20 + 12))); assert.ok(L.every(s => s.d1 - s.d0 <= 200)); assert.equal(L.reduce((a, s) => a + s.zonas.length, 0), 50); assert.deepEqual(M.sectores(null), []);
  const R = x => ({ n: 100, nan: 0, src: { 'Copernicus GLO-30': 100 }, zones: [], ...x });
  assert.deepEqual([M.estadoRevision(R()).estado, M.estadoRevision(R()).texto], ['bien', 'Correcto']); assert.equal(M.estadoRevision(R({ zones: [z(1, 2)] })).texto, 'Hay 1 sector para revisar'); assert.equal(M.estadoRevision(R({ zones: [z(1, 2), z(90, 95)] })).texto, 'Hay 2 sectores para revisar');
  const n = M.estadoRevision(null, 'x'); assert.deepEqual([n.estado, n.texto, n.nota], ['nose', 'No se pudo comprobar', 'x']); assert.equal(M.estadoRevision(R({ nan: 80 })).estado, 'nose'); assert.equal(M.estadoRevision(R({ src: { 'Sin dato (estimado)': 60, a: 40 } })).estado, 'nose'); assert.match(M.estadoRevision(R({ nan: 10 })).nota, /10 % .* no se comprobó/);
});
