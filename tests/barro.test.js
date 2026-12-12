// 12/12 BARRO (capturas AC test324/326): el MUD salía ripio gris oliva (det_dirt con piedras ×0,5 → [57,51,41]).
// barroMixData (src/app.js) es pura: se extrae del fuente y se corre con una foto sintética del color de PISOS_CV.tierra.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');

function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '('); assert.ok(i >= 0, 'falta ' + nombre);
  let k = src.indexOf('{', i), prof = 0;
  for (let j = k; j < src.length; j++) { if (src[j] === '{') prof++; else if (src[j] === '}' && --prof === 0) return src.slice(i, j + 1); }
  throw new Error('sin cierre');
}
const barroMixData = new Function(extraer('barroMixData') + '; return barroMixData;')();

function foto(N) { // laterita de la foto CC0 (media medida [94,54,47], desvío ~12) con grano pseudoaleatorio
  const d = new Uint8ClampedArray(N * N * 4); let s = 7;
  for (let i = 0; i < N * N; i++) { s = (s * 1664525 + 1013904223) >>> 0; const n = (s / 4294967296 - 0.5) * 40; d[i * 4] = 94 + n; d[i * 4 + 1] = 54 + n * 0.9; d[i * 4 + 2] = 47 + n * 0.9; d[i * 4 + 3] = 255; }
  return d;
}
const media = (d, paso = 4) => { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += paso) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; n++; } return m.map(v => v / n); };
const N = 256;
const correr = hum => { const d = foto(N), maps = barroMixData(d, N, hum); return { c: media(d), b: media(maps) }; };

test('barro: color medio marrón (R > G > B, R−B > 20, no oliva) en seco', () => {
  const { c } = correr(0);
  assert.ok(c[0] > c[1] && c[1] > c[2], `orden RGB ${c.map(Math.round)}`);
  assert.ok(c[0] - c[2] > 20, `R−B ${Math.round(c[0] - c[2])}`);
  assert.ok(c[1] / c[0] < 0.8, `G/R ${(c[1] / c[0]).toFixed(2)} (oliva ≈ 0,89)`);
  assert.ok(c[0] > 70 && c[0] < 105, `brillo seco ${Math.round(c[0])} (AC ×2)`);
});

test('barro: más oscuro con lluvia que en seco, y brilla más (mapa por píxel, no parejo)', () => {
  const s = correr(0), h = correr(0.45), l = correr(1);
  const L = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  assert.ok(L(l.c) < L(h.c) && L(h.c) < L(s.c), `luminancia seco ${L(s.c).toFixed(0)} / húmedo ${L(h.c).toFixed(0)} / lluvia ${L(l.c).toFixed(0)}`);
  assert.ok(l.b[0] > s.b[0] * 3, `especular medio seco ${s.b[0].toFixed(0)} vs lluvia ${l.b[0].toFixed(0)}`);
  const d = foto(N), maps = barroMixData(d, N, 1); let mn = 255, mx = 0; for (let i = 0; i < maps.length; i += 4) { mn = Math.min(mn, maps[i]); mx = Math.max(mx, maps[i]); }
  assert.ok(mx - mn > 120, `brillo localizado: rango ${mn}–${mx}`);
});

test('barro: sin la foto de ripio y con su UV de 4 m y brillo por píxel en el KN5', () => {
  const mud = /\n\s*mud:\s*\{[^\n]*\}/.exec(src.slice(src.indexOf('const SURFGEN = {')))[0];
  assert.ok(!/soil:\s*true/.test(mud), 'SURFGEN.mud no debe mezclar det_dirt (tierra con piedras)');
  assert.match(src, /if \(m === 'mud' && !sinFoto\) \{ const BM = barroMix\(\)/);
  assert.match(src, /TF_SOIL_EXPORT\.has\(m\.mat\) && !\(m\.mat === 'mud' && m\.ds/);
  assert.match(src, /refl_maps_\$\{m\}\.dds`, \(BM && BM\.__maps\)/);
});
