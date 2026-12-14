// AC-06 (14/12): sin contorno (R.outline vacío: mundo abierto o trazado vacío) map.png hacía caer la exportación
// (mp.c / mp.sc / drawOutline(...).c sobre null). Se corren las funciones reales de src/app.js, sin navegador.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');

function bloque(ini) {
  const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini);
  let k = src.indexOf('{', i + ini.length - 1), prof = 0;
  for (let j = k; j < src.length; j++) { if (src[j] === '{') prof++; else if (src[j] === '}' && --prof === 0) return src.slice(i, j + 1); }
  throw new Error('sin cierre ' + ini);
}
const CODIGO = [bloque('function mapIniTexto('), bloque('function drawOutline('), bloque('function alignmentDiag(')].join('\n');
const ctx2d = () => ({ beginPath() {}, lineTo() {}, moveTo() {}, closePath() {}, stroke() {} });
const document = { createElement: () => ({ getContext: ctx2d }) };
const cargar = S => new Function('document', 'S', CODIGO + '; return { mapIniTexto, drawOutline, alignmentDiag };')(document, S);
const A = cargar({ base: null });

test('AC-06: sin contorno drawOutline da null y map.ini sale igual con valores neutros', () => {
  for (const R of [{ outline: [] }, { outline: null }, {}]) assert.equal(A.drawOutline(R, 1600, 20, 6), null);
  const t = A.mapIniTexto(null);
  assert.match(t, /^\[PARAMETERS\]\nWIDTH=140\nHEIGHT=140\nMARGIN=20\nSCALE_FACTOR=1\.0000\nX_OFFSET=20\.00\nZ_OFFSET=20\.00\n/);
});

test('AC-06: con contorno map.ini es el mismo texto que antes (mismas fórmulas, Z_OFFSET con la escala real)', () => {
  const R = { outline: [[[0, 0], [3000, 500], [3500, -800]]], closed: false };
  const mp = A.drawOutline(R, 1600, 20, 6);
  assert.ok(mp && mp.sc > 1);
  const viejo = `[PARAMETERS]\nWIDTH=${mp.W + 40}\nHEIGHT=${mp.H + 40}\nMARGIN=20\nSCALE_FACTOR=${mp.sc.toFixed(4)}\nX_OFFSET=${(-mp.mnx + 20 * mp.sc).toFixed(2)}\nZ_OFFSET=${(mp.mxy + 20 * mp.sc).toFixed(2)}\nDRAWING_SIZE=10\nMAX_SIZE=1600\n`;
  assert.equal(A.mapIniTexto(mp), viejo);
});

test('AC-06: el diagnóstico de alineación no se cae sin minimapa', () => {
  const C = [[0, 0], [10, 0], [20, 0]];
  const R = { res: { n: 3, C, total: 20 }, meshes: [] };
  const t = A.alignmentDiag(R, null, 20);
  assert.match(t, /sin contorno del trazado, no se exportó map\.png/);
  assert.match(t, /Línea de IA/);
});

test('AC-06: el bloque de exportación ya no lee .c ni .sc de un minimapa que puede ser null', () => {
  // comportamiento: se ejecuta el tramo real de la exportación que arma map.png / map.ini / outline.png con R sin contorno
  const i = src.indexOf("  const mp = (typeof drawOutline === 'function') ? drawOutline(R, 1600, 20, 6) : null;");
  const j = src.indexOf("  if (R.mode === 'route' && R.res) {", i);
  const k = src.indexOf("  { const ol = drawOutline(R, 512, 16, 8);", j);
  assert.ok(i > 0 && j > i && k > j);
  const tramo = src.slice(i, j) + src.slice(k, src.indexOf('\n', k));
  const f = new Function('document', 'S', 'R', 'add', 'canvasBlob', 'log', 'trPrefix', CODIGO + '; return (async () => {\n' + tramo + '\n})();');
  const archivos = [], avisos = [];
  return f(document, { base: null }, { outline: [], mode: 'world' }, async (n, d) => archivos.push([n, d]), async c => c, (m, c) => avisos.push([m, c]), 'T/').then(() => {
    assert.deepEqual(archivos.map(a => a[0]), ['T/data/map.ini']);
    assert.equal(avisos.length, 1); assert.equal(avisos[0][1], 'warn');
  });
});
