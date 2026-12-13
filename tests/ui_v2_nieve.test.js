// CLI-01: elegir «Nieve» en la UI simple deja nieve coherente (en el camino y desde 0 m s.n.m.)
// sin pisar lo que el usuario cargó a mano en Avanzado. Ejecuta la lógica real de src/ui_v2.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { UIV2_NIEVE } = require('../src/ui_v2.js');

const chk = (checked, manual) => ({ type: 'checkbox', checked, dataset: manual ? { manual: '1', origen: 'usuario' } : {} });
const num = (value, manual) => ({ type: 'number', value, dataset: manual ? { manual: '1', origen: 'usuario' } : {} });
const ctl = () => ({ snow: chk(false), snowRoad: chk(false), snowAlt: num('2500') });

test('Nieve: prende snow y snowRoad y baja snowAlt a 0 (nieva todo el tramo)', () => {
  const c = ctl();
  const cambiados = UIV2_NIEVE.aplicar(c, true);
  assert.equal(c.snow.checked, true);
  assert.equal(c.snowRoad.checked, true);
  assert.equal(+c.snowAlt.value, 0);
  assert.equal(UIV2_NIEVE.ALT_TODO_EL_TRAMO, 0);
  assert.deepEqual(cambiados, [c.snow, c.snowRoad, c.snowAlt]);
  // misma condición que usa app.js para el camino: o.snow && o.snowRoad && h + h0 >= o.snowAlt
  const o = { snow: c.snow.checked, snowRoad: c.snowRoad.checked, snowAlt: +c.snowAlt.value };
  for (const hAbs of [5, 120, 650]) assert.ok(o.snow && o.snowRoad && hAbs >= o.snowAlt, 'a ' + hAbs + ' m tiene que nevar');
});

test('Nieve: no pisa snowAlt ni snowRoad cargados a mano en Avanzado', () => {
  const c = { snow: chk(false), snowRoad: chk(false, true), snowAlt: num('800', true) };
  const cambiados = UIV2_NIEVE.aplicar(c, true);
  assert.equal(c.snow.checked, true);
  assert.equal(c.snowRoad.checked, false);
  assert.equal(c.snowAlt.value, '800');
  assert.deepEqual(cambiados, [c.snow]);
});

test('Otra condición: apaga la nieve y deja cota y camino como estaban', () => {
  const c = ctl(); c.snow.checked = true;
  const cambiados = UIV2_NIEVE.aplicar(c, false);
  assert.equal(c.snow.checked, false);
  assert.equal(c.snowAlt.value, '2500');
  assert.equal(c.snowRoad.checked, false);
  assert.deepEqual(cambiados, [c.snow]);
});

test('los valores derivados quedan marcados como elección del usuario', () => {
  const c = ctl();
  UIV2_NIEVE.aplicar(c, true);
  for (const e of [c.snow, c.snowRoad, c.snowAlt]) assert.deepEqual(e.dataset, { manual: '1', origen: 'usuario' });
});
