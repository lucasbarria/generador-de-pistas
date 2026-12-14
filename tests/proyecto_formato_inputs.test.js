// ERR-E2E-04 (13/12): envCordBase se guardaba «1.10» y al cargar quedaba «1.1» (ENTORNO_UI.restaurar lo reescribe como número).
// Corre ENTORNO_UI.restaurar real (src/entorno_ui.js) sobre controles simulados y después conservarTextoNumerico real de src/app.js.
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

test('ERR-E2E-04: con el ENTORNO_UI real, guardar → cargar deja el mismo texto', () => {
  // DOM mínimo para entorno_ui.js: getElementById sobre un mapa de controles
  const els = {}; const el = (id, v) => (els[id] = { id, type: 'number', value: v, checked: false, dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {}, dispatchEvent() {}, setAttribute() {}, querySelectorAll: () => [], appendChild() {}, textContent: '' });
  const doc = { getElementById: id => els[id] || (/^env/.test(id) ? el(id, '1') : null), querySelector: () => null, querySelectorAll: () => [], createElement: () => el('_tmp', ''), addEventListener() {}, readyState: 'complete', body: { classList: { toggle() {} } } };
  const g = { document: doc, addEventListener() {} };
  const code = fs.readFileSync(__dirname + '/../src/entorno_ui.js', 'utf8');
  new Function('window', 'document', 'globalThis', code)(g, doc, g);
  const E = g.ENTORNO_UI; assert.ok(E && E.restaurar, 'ENTORNO_UI');
  el('envCordBase', '1.10');
  const st = { inputs: { envCordBase: '1.10' }, entorno: { cordon_base: 1.1 } }; // projectState guarda los dos
  E.restaurar(st);
  const tras = els.envCordBase.value;
  conservar(st.inputs, id => els[id]);
  assert.notEqual(tras, '1.10', 'el escenario reproduce el cambio de formato de restaurar'); assert.equal(+tras, 1.1);
  assert.equal(els.envCordBase.value, '1.10', `restaurar lo dejó en ${tras}`);
});
