// ERR-E2E-03 (13/12): el ZIP tenía entradas repetidas (texturas de biblioteca/ pedidas una vez por cada tipo de roca/lenga).
// Corre el filtroNombresZip real de src/app.js con la misma secuencia de pedidos que hace exportarMallasZIP.
const test = require('node:test');
const assert = require('node:assert/strict');
const src = require('fs').readFileSync(__dirname + '/../src/app.js', 'utf8');
function bloque(ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }
const filtro = () => new Function(bloque('function filtroNombresZip(') + '; return filtroNombresZip;')()();

test('ERR-E2E-03: cada nombre entra una sola vez al ZIP; los repetidos quedan anotados (igual / distinto)', async () => {
  const F = filtro(), escritos = [];
  const add = async (n, d) => { if (!F.nuevo(n, d)) return; escritos.push(n); };
  const tex = { size: 4096 }, malla = { size: 900 };
  for (const tipo of ['roca_a', 'roca_b', 'roca_c']) { await add(`biblioteca/${tipo}.obj`, malla); await add('biblioteca/roca_gris_7013_albedo.png', tex); await add('biblioteca/roca_gris_7013_normal.png', tex); }
  await add('LEEME.txt', 'abc'); await add('LEEME.txt', 'abcd');
  assert.equal(escritos.length, new Set(escritos).size, 'sin nombres repetidos');
  assert.equal(escritos.length, 6);
  assert.equal(F.repetidos.length, 5);
  assert.deepEqual(F.repetidos.filter(x => !x.igual).map(x => x.nombre), ['LEEME.txt']);
});

