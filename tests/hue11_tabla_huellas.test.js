// HUE-11 (14/12): la tabla de perfiles de huella de la documentación se genera desde RODADAS.PERFIL y tiene que coincidir.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tabla } = require('../tools/tabla_huellas.js');
const { PERFIL } = require('../src/rodadas.js');
const DOC = __dirname + '/../docs/auditorias/realismo_2026_12/02_RODADAS_Y_MATERIALES.md';

test('HUE-11: la tabla de 02_RODADAS_Y_MATERIALES.md es la que sale de RODADAS.PERFIL', () => {
  const d = fs.readFileSync(DOC, 'utf8');
  const a = d.indexOf('\n', d.indexOf('<!-- tabla_huellas:inicio')) + 1, b = d.indexOf('<!-- tabla_huellas:fin -->');
  assert.ok(a > 0 && b > a, 'faltan las marcas de la tabla');
  assert.equal(d.slice(a, b).trim(), tabla(), 'regenerar con: node tools/tabla_huellas.js');
});

test('HUE-11: la tabla muestra el físico del barro distinto del visual y sin físico en los perfiles que no tocan la malla', () => {
  const filas = Object.fromEntries(tabla().split('\n').slice(2).map(l => { const c = l.split('|').map(x => x.trim()); return [c[1].replace(/`/g, ''), c]; }));
  const n = s => +s.replace(',', '.');
  assert.equal(n(filas.barro[2]), PERFIL.barro.prof); assert.equal(n(filas.barro[3]), PERFIL.barro.profFis);
  assert.equal(n(filas.barro[4]), PERFIL.barro.labio); assert.equal(n(filas.barro[5]), PERFIL.barro.labioFis);
  assert.equal(n(filas.nieve[4]), PERFIL.nieve.labio);
  for (const [k, P] of Object.entries(PERFIL)) if (k !== 'ninguno' && !P.fis) { assert.equal(filas[k][3], '0'); assert.equal(filas[k][9], 'No'); }
});
