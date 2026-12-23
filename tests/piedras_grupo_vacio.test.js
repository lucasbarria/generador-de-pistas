// 23/12/2026: pruneStones saca las piedras de la huella; si un grupo queda sin ninguna, la malla vacía llegaba al KN5 con centro/radio NaN.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8'), i = src.indexOf('  function pruneStones(res) {'), prune = new Function(src.slice(i, src.indexOf('\n  }\n', i) + 4) + ' return pruneStones;')();
const malla = (name, s, stones = true) => ({ name, stones, v: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 1, 2]], ri: [0, 0, 0], rs: [s, s, s] });
test('un grupo de piedras vaciado se saca de la lista (mismo arreglo) y el resto queda', () => {
  const M = [malla('1GRAVEL', 0.75), malla('2GRAVEL', 2), { name: 'otra', f: [], v: [] }], r = { meshes: M, dist: [0] };
  assert.equal(prune(r), 1); assert.equal(r.meshes, M); assert.deepEqual(M.map(m => m.name), ['2GRAVEL', 'otra']);
});
