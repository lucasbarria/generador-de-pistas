// ERR-E2E-04 (13/12): envCordBase se guardaba «1.10» y al cargar quedaba «1.1» (ENTORNO_UI.restaurar lo reescribe como número).
// Corre conservarTextoNumerico real de src/app.js sobre controles simulados. (El panel y src/entorno_ui.js se retiraron el 21/12/2026:
// la segunda prueba verifica que sus datos se conservan al abrir y guardar.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
function bloque(ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }
const conservar = new Function(bloque('function conservarTextoNumerico(') + '; return conservarTextoNumerico;')();

test('ERR-E2E-04: el texto «1.10» de un control numérico se conserva al cargar; un número distinto no se pisa', () => {
  const C = { envCordBase: { type: 'number', value: '1.1' }, envCordAlto: { type: 'number', value: '0.25' }, tname: { type: 'text', value: 'x' }, snow: { type: 'checkbox', checked: true, value: 'on' } };
  conservar({ envCordBase: '1.10', envCordAlto: '0.30', tname: 'x', snow: true }, id => C[id]);
  assert.equal(C.envCordBase.value, '1.10');
  assert.equal(C.envCordAlto.value, '0.25', 'valor realmente distinto: queda el del control');
});

// 21/12/2026: el panel «Entorno nuevo» (src/entorno_ui.js) se retiró. Lo que un proyecto guardado traía de él no se pierde: entornoLegadoCargar
// (código real de app.js) lo guarda al abrir y projectState lo vuelve a escribir tal cual (eso último se prueba en Chrome: tests/pack_entorno.test.js).
test('21/12: los datos del panel retirado de un proyecto viejo se conservan tal cual (texto «1.10» incluido)', () => {
  const ini = src.indexOf('var ENTORNO_IDS'), fin = src.indexOf('\n', src.indexOf('function entornoLegadoCargar(')); assert.ok(ini > 0 && fin > ini);
  const cuerpo = src.slice(ini, src.indexOf('}', src.indexOf('ENTORNO_LEGADO.entorno = st', ini)) + 1);
  const doc = { getElementById: id => id === 'variante' ? { id } : null };
  const { ENTORNO_LEGADO: L, entornoLegadoCargar: cargar, ENTORNO_IDS } = new Function('document', cuerpo + '; return { ENTORNO_LEGADO, entornoLegadoCargar, ENTORNO_IDS };')(doc);
  const st = { inputs: { envCordBase: '1.10', envBosque: 'renoval', bordeSeed: '7', envSem: '3', envRamas: false, variante: '2', density: '1' }, entorno: { cordon_base: 1.1, densidad: 55, mezcla: { P1: 5 } } };
  cargar(st);
  assert.deepEqual(L.inputs, { envCordBase: '1.10', envBosque: 'renoval', bordeSeed: '7', envSem: '3', envRamas: false }, 'solo los del panel, con el mismo texto');
  assert.deepEqual(L.entorno, st.entorno); st.entorno.mezcla.P1 = 99; assert.equal(L.entorno.mezcla.P1, 5, 'copia, no referencia');
  for (const id of ['bordeSeed', 'envSem', 'envDens', 'envCordBase']) assert.ok(ENTORNO_IDS.includes(id), id);
  cargar({ inputs: { variante: '1' } }); assert.deepEqual(L.inputs, {}, 'abrir otro proyecto sin el panel no arrastra los datos del anterior'); assert.equal(L.entorno, null);
});
