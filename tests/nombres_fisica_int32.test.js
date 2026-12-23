// 23/12/2026: AC se cierra al cargar (NKUtils::getSectorID) si el número de una malla física pasa de 2147483647. Las piezas por tira de la
// arquitectura 2 llevaban 11 cifras. Reporte: crash_20261223_155859 (pista phase41_antes).
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const fuente = n => { const i = src.search(new RegExp('^function ' + n + '\\(', 'm')); assert.ok(i >= 0, n); return src.slice(i, src.indexOf('\n}\n', i) < 0 ? undefined : src.indexOf('\n}\n', i) + 2); };
const linea = n => { const i = src.search(new RegExp('^function ' + n + '\\(', 'm')); return src.slice(i, src.indexOf('\n}', src.indexOf('fuera de esos topes', i)) < 0 ? undefined : src.indexOf('// fuera de esos topes', i)); };
const K = new Function(linea('numTira') + '\n' + fuente('kn5NodeNames') + '\nreturn { numTira, kn5NodeNames };')(), MAX = 2147483647;
test('numTira: entra en 32 bits y no se repite (60 km, bloques de 400 m, tiras de 80 m)', () => {
  const v = new Set(); let n = 0;
  for (let b = 0; b <= 150; b++) for (let j = 1; j <= 99; j += 7) for (let k = b * 5 - 1; k <= b * 5 + 5; k++) { if (k < 0) continue; const x = K.numTira(String(1000000 + 10000 * b + j), k); assert.ok(+x <= MAX, x); v.add(x); n++; }
  assert.equal(v.size, n);
});
test('kn5NodeNames: un número que no entra se renumera, sin repetir, y el resto queda igual', () => {
  const out = K.kn5NodeNames(['10000010001GRAVELN', '10000010002GRAVELN', '1000001BLOOSE', '12GRAVEL', 'AC_START_0', '99999999999WALL'].map(name => ({ name })), []);
  for (const q of out) { const m = /^\d+/.exec(q); if (m) assert.ok(+m[0] <= MAX, q); }
  assert.equal(new Set(out).size, out.length); assert.deepEqual(out.slice(2, 5), ['1000001BLOOSE', '12GRAVEL', 'AC_START_0']); assert.match(out[0], /^\d+GRAVELN$/); assert.match(out[5], /^\d+WALL$/);
});
