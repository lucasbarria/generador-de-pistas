// TER-01 + TER-10 (13/12): el campo lejano sigue el bioma del tramo (bosque / montaña / mar con datos) sin tocar alturas, y el
// sombreado horneado ilumina desde el sol del mediodía (norte en el hemisferio sur). Ejecuta las funciones reales de src/entorno.js
// (extraídas del fuente, como v10_horizonte_estepa) con un lienzo falso chico.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/../src/entorno.js', 'utf8');

function bloque(i) { let depth = 0, q = null, esc = false; for (let j = src.indexOf('{', i); j < src.length; j++) { const c = src[j];
  if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
  if (c === '"' || c === "'" || c === '`') { q = c; continue; } if (c === '{') depth++; else if (c === '}' && !--depth) return j + 1; } throw new Error('bloque'); }
const fn = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return src.slice(i, bloque(i)); };
const cst = name => { const i = src.indexOf('const ' + name + ' = '); assert.ok(i >= 0, name); let j = i, d = 0;
  for (; j < src.length; j++) { const c = src[j]; if ('{[('.includes(c)) d++; else if ('}])'.includes(c)) d--; else if (c === ';' && d <= 0) break; } return src.slice(i, j + 1); };

function vn2(x, y, sd) { const h = (a, b) => (((Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(sd | 0, 83492791)) >>> 0) / 4294967296);
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), e = h(i + 1, j + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy; }
const lienzo = () => { const cv = { width: 0, height: 0, data: null }; cv.getContext = () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData(im) { cv.data = im.data; }, getImageData: (x, y, w, h) => ({ data: cv.data || new Uint8ClampedArray(w * h * 4) }),
  beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {} }); return cv; };
const document = { createElement: () => lienzo() };
const E = new Function('vn2', 'document', 'log', [cst('HZ'), cst('HZ_BIO'), fn('hzSmooth'), fn('hzEdge'), fn('hzBioma'), fn('hzTinte'), fn('hzShade'), fn('paintFarland'),
  'return { HZ, HZ_BIO, hzBioma, hzTinte, hzShade, paintFarland };'].join('\n'))(vn2, document, () => {});
E.HZ.TEX = 128;
const bb = { minx: -50, maxx: 50, miny: -50, maxy: 50 }, ext = 4000;
function pinta(info, hAbs, hRel, lat0) { E.HZ.amb = { lat0, hAbs, info }; try { return E.paintFarland(ext, 0, 0, hRel || (() => 0), null, bb).data; } finally { E.HZ.amb = null; } }
const media = (d, f) => { let s = [0, 0, 0], n = 0; const N = E.HZ.TEX; for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { if (f && !f(px, py)) continue; const q = (py * N + px) * 4; s[0] += d[q]; s[1] += d[q + 1]; s[2] += d[q + 2]; n++; } return s.map(v => v / n); };
const lejos = (px, py) => { const N = E.HZ.TEX; return Math.hypot(px - N / 2, py - N / 2) > N * 0.2; }; // fuera del fundido del borde

test('hzBioma: bioma bosque/TdF → bosque; montaña; estepa sin datos queda estepa; auto usa la fracción de bosque del satélite', () => {
  assert.equal(E.hzBioma({ biome: 'tdf' }).tipo, 'bosque'); assert.ok(E.hzBioma({ biome: 'forest' }).bosque > 0.3);
  assert.equal(E.hzBioma({ biome: 'mountain', tl: 650 }).tipo, 'montana');
  assert.deepEqual([E.hzBioma({}).tipo, E.hzBioma({}).bosque], ['estepa', 0]);
  assert.equal(E.hzBioma({ biome: 'auto', forestFrac: 0.8 }).tipo, 'bosque'); assert.equal(E.hzBioma({ biome: 'steppe', forestFrac: 0.8 }).bosque, 0);
  assert.equal(E.hzBioma({ biome: 'auto', tl: 650, altMax: 900 }).tipo, 'montana', 'relieve real sobre el límite del bosque');
});

test('TER-01: un tramo de bosque oscurece y enverdece el campo lejano; la estepa (cota baja) queda igual que sin datos', () => {
  const llano = () => 200;
  const sin = media(pinta(null, null), lejos), est = media(pinta({ biome: 'steppe', tl: 650 }, llano), lejos), bos = media(pinta({ biome: 'tdf', tl: 650 }, llano), lejos);
  assert.deepEqual(est.map(Math.round), sin.map(Math.round), 'estepa a 200 m con límite 650 m no cambia');
  assert.ok(bos[0] + bos[1] + bos[2] < (est[0] + est[1] + est[2]) * 0.93, `bosque ${bos.map(Math.round)} vs estepa ${est.map(Math.round)}`);
  assert.ok(bos[1] - bos[0] > est[1] - est[0], 'el bosque lejano tiene que ser más verde que la estepa ocre');
});

test('TER-01: sobre el límite de los árboles → roca gris; nieve solo con «Nieve»; cota 0 → mar; las alturas no se tocan', () => {
  const alto = () => 1200, info = { biome: 'mountain', tl: 650 };
  const roca = media(pinta(info, alto), lejos), bajo = media(pinta(info, () => 300), lejos);
  const sat = c => Math.max(...c) - Math.min(...c);
  assert.ok(sat(roca) < sat(bajo), `roca ${roca.map(Math.round)} menos saturada que abajo ${bajo.map(Math.round)}`);
  const nieve = media(pinta({ ...info, snow: true, snowAlt: 1000 }, alto), lejos);
  assert.ok(nieve[0] + nieve[1] + nieve[2] > (roca[0] + roca[1] + roca[2]) * 1.15, 'con nieve activada y cota > snowAlt tiene que blanquear');
  const mar = media(pinta({ biome: 'steppe' }, () => 0), lejos); assert.ok(mar[2] > media(pinta({ biome: 'steppe' }, () => 50), lejos)[2], 'el mar es más azulado/gris que el campo');
  // hzTinte no recibe ni devuelve alturas: solo color (el relieve lo sigue dando hAt)
  assert.equal(E.hzTinte([100, 100, 100], { hAbs: 100, slope: 0, ruido: 0.5, ruido2: 0.5 }, E.hzBioma({})).length, 3);
});

test('TER-10: hemisferio sur → la ladera que mira al NORTE es la clara; hemisferio norte → la que mira al sur', () => {
  // gy = sube hacia el norte. Mirar al norte = el terreno baja hacia el norte (gy < 0).
  assert.ok(E.hzShade(0, -0.02, -54) > 1 && E.hzShade(0, 0.02, -54) < 1);
  assert.ok(E.hzShade(0, 0.02, 45) > 1 && E.hzShade(0, -0.02, 45) < 1);
  assert.equal(E.hzShade(0.05, 0, -54), 1, 'al mediodía las laderas este/oeste quedan iguales');
  assert.ok(Math.abs(E.hzShade(0, -1, -54) - 1.06) < 1e-9, 'amplitud ±6 % como antes');
  // en el lienzo: mitad norte del dominio con terreno que baja al norte vs mitad sur que sube al norte
  const hRel = (x, y) => (y > 0 ? -0.02 * y : 0.02 * y); // y > 0 (norte) mira al norte; y < 0 (sur) mira al sur
  const d = pinta(null, null, hRel, -54), N = E.HZ.TEX, L = p => p[0] + p[1] + p[2];
  const norte = media(d, (px, py) => py < N * 0.3), sur = media(d, (px, py) => py > N * 0.7);
  assert.ok(L(norte) > L(sur), `HS: ladera al norte ${L(norte).toFixed(0)} vs al sur ${L(sur).toFixed(0)}`);
});
