// M3-FX P1 (15/12/2026): el mapa normal del barro sale de una ALTURA propia (barroMixData → alt, en metros), no del color.
// Se corren las funciones reales de src/app.js (extraídas del fuente) con la foto sintética de tests/barro.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const crypto = require('crypto');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
function extraer(nombre) {
  const i = src.indexOf('function ' + nombre + '('); assert.ok(i >= 0, 'falta ' + nombre);
  let k = src.indexOf('{', i), prof = 0;
  for (let j = k; j < src.length; j++) { if (src[j] === '{') prof++; else if (src[j] === '}' && --prof === 0) return src.slice(i, j + 1); }
  throw new Error('sin cierre');
}
const barroMixData = new Function(extraer('barroMixData') + '; return barroMixData;')();
const barroNormalData = new Function(extraer('barroNormalData') + '; return barroNormalData;')();
function foto(N) { const d = new Uint8ClampedArray(N * N * 4); let s = 7;
  for (let i = 0; i < N * N; i++) { s = (s * 1664525 + 1013904223) >>> 0; const n = (s / 4294967296 - 0.5) * 40; d[i * 4] = 94 + n; d[i * 4 + 1] = 54 + n * 0.9; d[i * 4 + 2] = 47 + n * 0.9; d[i * 4 + 3] = 255; }
  return d; }
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const N = 256, M = N >> 1;
// sha256 del color (d) y del brillo (maps) que daba barroMixData en 81b1552 (antes de M3-FX), N = 256 con foto(256)
const ORO = {
  0: ['c0959568165f448d7722a7522fac6bc348a891a71a30e6533c18f326108778cb', '30b52763a7d5f5809a16786309f7cc1b6465efe4cc3290cb7c0de893f64a6c1e'],
  0.45: ['5ce8114a8407236fe4b07ee9773267dda8ae86694eed8e3a6fdde799858a9f5e', '03f8ffa5d00f944adb2b9ab0cb79a8f954858d83d0954c9a3714a103f4b06c66'],
  0.7: ['f0c9fb2845b46f0ce53c76cafabe04119f62d0a43c802bc4e898ff68e7cf29c0', 'daf6f384bf43eb806a55ea1d20a3a5374103665c36ed0db0708b601f85e894f5'],
  1: ['42b2079ac1e39c0af4f248b1156e6609a4393deb36349df3910df240dde61bb7', 'd009e64e45ab5635253baae281861809940f1238029684453f24e0702b8bddb2'] };

test('P1: el color (albedo) y el brillo del barro quedan byte a byte iguales a 81b1552, con y sin la altura', () => {
  for (const [h, [oc, om]] of Object.entries(ORO)) {
    const d = foto(N), m = barroMixData(d, N, +h); assert.equal(sha(d), oc, `color hum ${h}`); assert.equal(sha(m), om, `brillo hum ${h}`);
    const d2 = foto(N), alt = new Float32Array(M * M), m2 = barroMixData(d2, N, +h, alt); assert.equal(sha(d2), oc, `color con altura, hum ${h}`); assert.equal(sha(m2), om, `brillo con altura, hum ${h}`);
  }
});

test('P1: la altura existe, tiene relieve de centímetros y no es pareja; sin `alt` (o de otro tamaño) no se toca', () => {
  for (const h of [0, 1]) { const alt = new Float32Array(M * M); barroMixData(foto(N), N, h, alt);
    let mn = Infinity, mx = -Infinity, s = 0; for (const v of alt) { mn = Math.min(mn, v); mx = Math.max(mx, v); s += v; }
    assert.ok(alt.every(Number.isFinite), 'alturas finitas');
    assert.ok(mx - mn > 0.02 && mx - mn < 0.12, `rango ${(100 * (mx - mn)).toFixed(1)} cm (esperado 2–12 cm)`);
    let dev = 0; const mu = s / alt.length; for (const v of alt) dev += (v - mu) ** 2; assert.ok(Math.sqrt(dev / alt.length) > 0.004, 'desvío > 4 mm'); }
  const otro = new Float32Array(10).fill(3); barroMixData(foto(N), N, 0, otro); assert.ok(otro.every(v => v === 3), 'un `alt` de otro tamaño se ignora');
});

test('P1: el normal ya no sale del color (correlación baja con el gradiente de luminancia) y tiene relieve', () => {
  const d = foto(N), alt = new Float32Array(M * M); barroMixData(d, N, 0.45, alt);
  const nm = barroNormalData(alt, M, 4 * M / 1024 /* mismo tamaño de píxel que el tile de 4 m a 1024 px */, 2);
  const L = new Float32Array(M * M); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { let a = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((2 * y + j) * N + 2 * x + i) * 4; a += 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; } L[y * M + x] = a / 4; }
  const gx = [], nx = []; for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { gx.push(L[y * M + (x + 1) % M] - L[y * M + (x - 1 + M) % M]); nx.push(-(nm[(y * M + x) * 4] - 127.5)); }
  const corr = (a, b) => { const n = a.length, ma = a.reduce((p, v) => p + v, 0) / n, mb = b.reduce((p, v) => p + v, 0) / n; let sab = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb); };
  const r = corr(gx, nx); assert.ok(Math.abs(r) < 0.5, `correlación normal.x ↔ ∂luminancia = ${r.toFixed(2)} (con el método viejo es ~1 por construcción)`);
  let inc = 0; for (let i = 0; i < M * M; i++) inc += nm[i * 4 + 2] < 250 ? 1 : 0; assert.ok(inc / (M * M) > 0.2, `píxeles con inclinación visible: ${(100 * inc / (M * M)).toFixed(0)} %`);
  for (let i = 0; i < M * M; i++) { const x = nm[i * 4] / 127.5 - 1, y = nm[i * 4 + 1] / 127.5 - 1, z = nm[i * 4 + 2] / 127.5 - 1; if (Math.abs(Math.hypot(x, y, z) - 1) > 0.03 || z <= 0) assert.fail(`normal inválido en ${i}`); }
});

test('P1: la altura es periódica en el tile (sin costura en el borde) y más exageración = más inclinación', () => {
  const alt = new Float32Array(M * M); barroMixData(foto(N), N, 0, alt);
  let borde = 0, interior = 0; for (let y = 0; y < M; y++) { borde += Math.abs(alt[y * M] - alt[y * M + M - 1]); interior += Math.abs(alt[y * M + M / 2] - alt[y * M + M / 2 - 1]); }
  assert.ok(borde < interior * 3, `salto en el borde ${borde.toFixed(4)} vs interior ${interior.toFixed(4)}`);
  const z = e => { const n = barroNormalData(alt, M, 4, e); let s = 0; for (let i = 0; i < M * M; i++) s += n[i * 4 + 2]; return s / (M * M); };
  assert.ok(z(4) < z(1), 'con más exageración el normal se inclina más');
});

test('P1: cableado — barroMix guarda la altura y normalOf(mud) la usa (los demás materiales siguen igual)', () => {
  const bm = extraer('barroMix'); assert.match(bm, /barroMixData\(im\.data, N, w, alt\)/); assert.match(bm, /cv\.__alt = alt/);
  const no = src.slice(src.indexOf('const NMAP = {}; const normalOf'), src.indexOf('\n', src.indexOf('const NMAP = {}; const normalOf')));
  assert.match(no, /m === 'mud' && !pisoFoto\(m\) && surfGenCanvas\('mud'\) && surfGenCanvas\('mud'\)\.__alt \? normalFromHeight/);
  const viejo = fs.readFileSync(__dirname + '/fixtures/m3fx_normalOf_81b1552.txt', 'utf8').trim();
  assert.equal(no.replace(/m === 'mud' && !pisoFoto\(m\) && surfGenCanvas\('mud'\) && surfGenCanvas\('mud'\)\.__alt \? normalFromHeight\(surfGenCanvas\('mud'\)\.__alt, SURFGEN_N >> 1, SURFGEN_TILE_M, BARRO_NM_EXAG\) \/\* [^*]*\*\/ : /, ''), viejo, 'fuera del barro, normalOf es el de 81b1552');
});
