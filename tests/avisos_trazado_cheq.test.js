// Fase 3 (calzadas que se pisan) + UX-09: el aviso de r.avisosTrazado llega a la validación visible (VALID.run de src/app.js y
// CHEQ de src/entorno.js) sin bloquear; el chequeo de calidad de sprites ya no se registra como error en cada generación.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();
const leer = f => fs.readFileSync(__dirname + '/../src/' + f, 'utf8');
function bloque(src, ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }

function cheq(g) {
  const nombres = ['S', 'TEX', 'PV', 'log', 'edExtent'];
  return new Function(...nombres, bloque(leer('entorno.js'), 'const CHEQ = {') + ';\nreturn CHEQ;')(...nombres.map(k => g[k]));
}
const quad = (mat, nanV) => ({ name: '1' + mat.toUpperCase(), mat, v: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, nanV ? NaN : 0]], f: [[0, 1, 2], [0, 2, 3]] });

test('UX-09: un sprite sin textura (calidad) es aviso, no error; NaN en la malla sigue siendo error', () => {
  const L = [], g = { S: { edits: [] }, TEX: {}, PV: {}, log: (m, c) => L.push([m, c]) };
  const C = cheq(g);
  const r = C.report({ meshes: [quad('road'), quad('tree')], res: { total: 100, avisosTrazado: [] } });
  assert.equal(r.sprites.length, 1); assert.equal(r.nivel, 'warn');
  assert.equal(L[0][1], 'warn', 'el log del chequeo no va como error (DIAG solo registra «err»)');
  L.length = 0; C.report({ meshes: [quad('road', true)], res: { total: 100 } }); assert.equal(L[0][1], 'err');
  L.length = 0; C.report({ meshes: [quad('road')], res: { total: 100 } }); assert.equal(L[0][1], 'ok');
});

test('Fase 3: CHEQ avisa las calzadas que se pisan (aviso, no error)', () => {
  const malo = E.construir({ id: 'z6', tipo: 'zigzag', params: { gap: 6, Rvuelta: 16, pendLat: 0.1 } }), res = Core.buildRoute(malo.args);
  assert.ok(res.avisosTrazado.length >= 1);
  const L = [], C = cheq({ S: { edits: [] }, TEX: {}, PV: {}, log: (m, c) => L.push([m, c]) });
  const r = C.report({ meshes: [quad('road')], res });
  assert.equal(r.nivel, 'warn'); assert.ok(r.ok, 'no cuenta como falla del chequeo');
  assert.ok(L.some(([m, c]) => c === 'warn' && /Las calzadas se pisan: km 0,000/.test(m)), JSON.stringify(L));
  assert.ok(!L.some(([, c]) => c === 'err'));
});

test('Fase 3: VALID.run lista las calzadas que se pisan como zona para revisar, con el texto del aviso', () => {
  const malo = E.construir({ id: 'z6', tipo: 'zigzag', params: { gap: 6, Rvuelta: 16, pendLat: 0.1 } }), res = Core.buildRoute(malo.args);
  const g = { S: { edits: [], base: { P: { inv: (x, y) => [-54 + y / 111000, -68 + x / 65000] } } }, DEM: { custom: [], sourceAt: () => 'Copernicus GLO-30' } };
  const VALID = new Function('S', 'DEM', '$', 'L', 'map', bloque(leer('app.js'), 'const VALID = {') + ';\nreturn VALID;')(g.S, g.DEM, () => null, undefined, {});
  const rep = VALID.run({ res });
  const z = rep.zones.filter(q => q.type === 'calzadas que se pisan');
  assert.equal(z.length, res.avisosTrazado.length);
  assert.equal(z[0].why, res.avisosTrazado[0].texto); assert.equal(z[0].d0, res.avisosTrazado[0].d0);
  assert.ok(Array.isArray(z[0].ll) && z[0].ll.every(Number.isFinite));
  assert.match(VALID.text(rep), /calzadas que se pisan/);
  // sin solape: ninguna zona de este tipo
  const bien = Core.buildRoute(E.escenarios().find(x => x.id === 'zigzag_20').args);
  assert.ok(!VALID.run({ res: bien }).zones.some(q => q.type === 'calzadas que se pisan'));
});
