// LAT-ITER2 (17/12/2026): ajustes después de las primeras capturas de lat_v1 en Assetto Corsa (evidencias/optimizacion_laterales/
// ITERACION_2.md). Corre el código REAL extraído de src/app.js (sin regex sobre el fuente para decidir nada): calcos de tierra de las
// matas (textura y tamaño), tono de las matas al exportar, normales del pie, tono de las piedras grandes (boulder/rock) en kn5MatTexData.
// Lo que se ve en AC no se prueba acá. Recorrido SINTÉTICO de tests/m5_ventana_i5 (no es un camino real).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

function bloque(TXT, cabeza) {
  const i0 = TXT.indexOf(cabeza); if (i0 < 0) throw new Error('no está ' + cabeza);
  let i = TXT.indexOf('{', i0), d = 0;
  for (let j = i; j < TXT.length; j++) { const c = TXT[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return TXT.slice(i0, j + 1); }
  throw new Error('sin cierre ' + cabeza);
}
const linea = (TXT, cabeza) => { const i = TXT.indexOf(cabeza); if (i < 0) throw new Error('no está ' + cabeza); return TXT.slice(i, TXT.indexOf('\n', i)); };

// canvas 2D mínimo (node no tiene): guarda la ImageData; los trazos (grumos, palitos) no pintan nada
function lienzo(w, h) { let data = new Uint8ClampedArray(w * h * 4);
  const ctx = { createImageData: (W, H) => ({ width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }), putImageData: im => { data = new Uint8ClampedArray(im.data); },
    getImageData: () => ({ width: w, height: h, data: new Uint8ClampedArray(data) }), save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, ellipse() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {} };
  return { width: w, height: h, getContext: () => ctx }; }
const documento = { createElement: () => { const c = { width: 0, height: 0 }; c.getContext = () => (c._l || (c._l = lienzo(c.width, c.height))).getContext(); return c; } };

const FN = [linea(APP, 'function rngOf('), bloque(APP, 'function bleedRGB('), linea(APP, 'const MATA_SUELO = '), bloque(APP, 'function makeMataSueloTex('),
  linea(APP, 'const TUFT_TONOS = '), bloque(APP, 'function tuftMuted('), linea(APP, 'const ROCA_TONO = '), bloque(APP, 'function rocaTono('),
  bloque(APP, 'function canvasPixels(')].join('\n');
const F = new Function('document', FN + '\nreturn { makeMataSueloTex, tuftMuted, rocaTono, MATA_SUELO, TUFT_TONOS, ROCA_TONO };')(documento);
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

test('LAT-ITER2: calco de tierra de las matas oscuro, translúcido, con borde lobulado y huecos (no «huevo frito»)', () => {
  const c = F.makeMataSueloTex(), D = c.__raw, W = c.width, S0 = c.height; assert.equal(W, 4 * S0);
  let aMax = 0, sL = 0, n = 0; for (let i = 0; i < D.length; i += 4) { aMax = Math.max(aMax, D[i + 3]); if (D[i + 3] > 40) { sL += lum(D[i], D[i + 1], D[i + 2]); n++; } }
  assert.ok(aMax <= Math.round(255 * F.MATA_SUELO.aMax) && aMax > 100, `opacidad máxima ${aMax}`);
  assert.ok(sL / n < 50, `tierra oscura: luminancia media ${(sL / n).toFixed(1)} (antes ~75)`);
  for (let k = 0; k < 4; k++) {
    // borde: radio donde se apaga el alfa en 64 direcciones → lobulado (dispersión ≥ 10 %), nunca toca el borde de la celda
    const rad = []; for (let q = 0; q < 64; q++) { const a = q / 64 * 2 * Math.PI; let r = 0;
      for (let t = 0; t < S0 / 2; t++) { const x = Math.round(S0 / 2 + Math.cos(a) * t), y = Math.round(S0 / 2 + Math.sin(a) * t); if (x < 0 || y < 0 || x >= S0 || y >= S0) break; if (D[(y * W + k * S0 + x) * 4 + 3] > 8) r = t; }
      rad.push(r); }
    const m = rad.reduce((a, b) => a + b) / rad.length, sd = Math.sqrt(rad.reduce((a, b) => a + (b - m) ** 2, 0) / rad.length);
    assert.ok(sd / m > 0.1 && Math.max(...rad) < S0 / 2 - 1, `mancha ${k}: radio medio ${m.toFixed(0)} px, dispersión ${(sd / m * 100).toFixed(0)} %`);
    // adentro (r < 40 % del radio medio) hay claros: no es un disco lleno
    let bajos = 0, tot = 0; for (let y = 0; y < S0; y++) for (let x = 0; x < S0; x++) { if (Math.hypot(x - S0 / 2, y - S0 / 2) > 0.4 * m) continue; tot++; if (D[(y * W + k * S0 + x) * 4 + 3] < 0.6 * aMax) bajos++; }
    assert.ok(bajos / tot > 0.15, `mancha ${k}: ${(bajos / tot * 100).toFixed(0)} % del centro translúcido`);
  }
});

test('LAT-ITER2: matas exportadas con un tono por variante del atlas, más oscuras y con el pie oscuro', () => {
  const N = 8, w = 256 * N, h = 64, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, v = 60 + 80 * (1 - y / h); d[o] = v; d[o + 1] = v * 1.1; d[o + 2] = v * 0.7; d[o + 3] = 255; } // arriba claro, pie oscuro
  const out = F.tuftMuted({ width: w, height: h, __raw: d }).__raw, med = [];
  for (let s = 0; s < N; s++) { const m = [0, 0, 0]; let n = 0; for (let y = 0; y < h; y++) for (let x = s * 256; x < (s + 1) * 256; x++) { const o = (y * w + x) * 4; m[0] += out[o]; m[1] += out[o + 1]; m[2] += out[o + 2]; n++; } med.push(m.map(v => v / n)); }
  const tonos = new Set(med.map(m => (m[0] / m[1]).toFixed(2))); assert.ok(tonos.size >= 4, `variación de tono entre variantes: ${[...tonos]}`);
  const L = med.map(m => lum(...m)), Lm = L.reduce((a, b) => a + b) / N;
  assert.ok(Lm < 0.8 * lum(44, 47, 32), `más oscuras que el tono único anterior: ${Lm.toFixed(1)}`);
  assert.ok(Math.max(...L) / Math.min(...L) > 1.15, 'variantes más claras y más oscuras');
  const fila = y => { let s = 0; for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; s += lum(out[o], out[o + 1], out[o + 2]); } return s / w; };
  assert.ok(fila(h - 1) < 0.62 * fila(0), `pie ${fila(h - 1).toFixed(1)} contra punta ${fila(0).toFixed(1)}`);
});

test('LAT-ITER2: piedras grandes (boulder/rock) más oscuras y con menos contraste al exportar; el resto de los materiales igual', () => {
  const w = 64, h = 64, d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const v = i % 2 ? 60 : 110; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v - 9; d[i * 4 + 3] = 255; }
  const media = a => { const m = [0, 0, 0]; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) m[c] += a[i + c]; return m.map(v => v / (a.length / 4)); };
  // kn5MatTexData REAL con dobles de lo que es del navegador: canvasToDDS devuelve lo que recibe
  const K = new Function('EXPORT_MATERIAL_MODE', 'TEX', 'canvasToDDS', 'tfMatExportBytes', 'SURFGEN', 'RODADA_VAR', 'taludBytes', 'banqBytes', 'cunetaBytes', 'rbrPhotoBytes', 'SOIL_GRADE', 'rocaTono',
    bloque(APP, 'function kn5MatTexData(') + '\nreturn kn5MatTexData;');
  for (const modo of ['photo', 'proc']) {
    const TEX = { boulder: { width: w, height: h, __raw: d }, rock: { width: w, height: h, __raw: d, __dxt: true }, stone: { width: w, height: h, __raw: d } };
    const f = K(modo, TEX, cv => cv, () => null, {}, {}, () => null, () => null, () => null, () => null, [1, 1, 1], F.rocaTono);
    for (const m of ['boulder', 'rock']) { const o = f(m);
      if (modo === 'photo') { const a = media(d), b = media(o.__raw);
        for (let c = 0; c < 3; c++) assert.ok(Math.abs(b[c] - a[c] * F.ROCA_TONO.k[c]) < 1, `${m}: canal ${c} ${b[c].toFixed(1)}`);
        assert.ok(Math.abs(o.__raw[4] - o.__raw[0]) < 0.85 * 50 * F.ROCA_TONO.k[0] + 1, `${m}: menos contraste`);
        assert.equal(!!o.__dxt, m === 'rock', `${m}: conserva el formato (DXT o no)`); }
      else assert.equal(o, TEX[m], `${m}: fuera del modo foto no cambia`); }
    assert.equal(f('stone'), TEX.stone, 'stone (gravilla y ROCKS_side) no cambia');
  }
});

// matas: recorrido sintético con bandas y talud fino (como lat_e_vegetacion), código real de matasCostado
const BASE = [bloque(APP, 'function hashU('), linea(APP, 'const vn2 = '), linea(APP, 'const MATAS_LOD = '), linea(APP, 'const MATA_CALCO = '), bloque(APP, 'function matasCostado('), bloque(APP, 'const SIDECAT = {') + ';'].join('\n');
const L = new Function('RELIEF', 'S', '$', 'Core', BASE + '\nreturn { matasCostado, SIDECAT, MATA_CALCO, MATA_TAM };')({}, {}, () => null, Core);
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const RES = (() => { let r = null; return () => r || (r = (() => { const pts = []; for (let d = 0; d <= 1600; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  return Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true }); })()); })();
const correr = (res, registro) => { const mc = L.matasCostado(res, { at: (i, sd, d, e) => res.taludAt(d, e, sd), tipo: (d, sd) => { const key = L.SIDECAT.typeAt(d, sd); return { key, tuft: L.SIDECAT.TYPES[key].tuft, slots: [0, 1, 2, 3, 4, 5, 6, 7] }; },
  seg: () => null, salta: () => false, pisada: null, cuneta: (i, sd) => sd > 0 ? res.DL[i] : res.DR[i], f: 1, cap: Infinity, tuftN: 8, registro });
  for (let i = 0; i < res.n; i += 256) mc.paso(i, i + 256); return { mallas: mc.fin(), st: mc.st }; };

test('LAT-ITER2: calcos de tierra más chicos y más raros; matas con más dispersión de tamaño y el pie con la normal más acostada', () => {
  const res = RES(), reg = [], r = correr(res, reg);
  const calcos = r.mallas.filter(m => m.mat === 'fade_mata'); assert.ok(calcos.length > 0 && r.st.calcos > 20);
  let rmax = 0; for (const m of calcos) for (let b = 0; b < m.v.length; b += 17) { const c = m.v[b]; for (let k = 1; k < 17; k++) rmax = Math.max(rmax, Math.hypot(m.v[b + k][0] - c[0], m.v[b + k][1] - c[1])); }
  assert.ok(rmax < 1.05, `radio máximo de un calco ${rmax.toFixed(2)} m (antes hasta ~1,5 m)`);
  // LAT-ITER3: sin los calcos alargados del pie del talud (transición talud–banquina, otro elemento; se prueban en lat_iter3_banquinas)
  assert.ok(r.st.calcos - (r.st.calcosPie || 0) < 0.15 * r.st.racimos, `calcos ${r.st.calcos} (${r.st.calcosPie || 0} del pie) para ${r.st.racimos} racimos`);
  const sz = reg.map(q => q.sz).sort((a, b) => a - b), p = f => sz[Math.floor(f * (sz.length - 1))];
  assert.ok(p(0.95) / p(0.05) > 2.5, `tamaño p5 ${p(0.05).toFixed(2)} m, p95 ${p(0.95).toFixed(2)} m`);
  let pie = 0, arriba = 0, n = 0;
  for (const m of r.mallas) if (m.mat === 'tuft') for (let b = 0; b < m.n.length; b += 4) { pie += m.n[b][2] + m.n[b + 1][2]; arriba += m.n[b + 2][2] + m.n[b + 3][2]; n += 2;
    for (const q of m.n.slice(b, b + 4)) assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6 && q[2] > 0.15); }
  assert.ok(pie / n < arriba / n - 0.15, `normal media del pie ${(pie / n).toFixed(2)} contra ${(arriba / n).toFixed(2)} arriba`);
  // solo mallas visuales (sin colisión): nombres TREES_, nunca <número><CLAVE>
  assert.ok(r.mallas.every(m => /^TREES_tufts/.test(m.name)));
});

test('LAT-ITER2: montículos del costado de tierra (no ripio blanco), menos y más chicos; solo visuales', () => {
  const res = RES(), meshes = [], logs = [];
  const sideH = (i, sd, e) => { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1]; if (!P) return null; const q = P.pts;
    for (let k = 1; k < q.length; k++) if (e <= q[k][0]) { const u = (e - q[k - 1][0]) / Math.max(1e-6, q[k][0] - q[k - 1][0]); return q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u; } return q[q.length - 1][1]; };
  const hashU = new Function(bloque(APP, 'function hashU(') + '\nreturn hashU;')();
  new Function('res', 'hashU', 'sideH', 'meshes', 'log', 'RELIEF', linea(APP, 'const MONTICULOS = ') + '\n' + bloque(APP, "{ const mo = { name: 'OBJECTS_monticulos'"))(res, hashU, sideH, meshes, (t) => logs.push(t), { POZOS: [] });
  assert.equal(meshes.length, 1); const m = meshes[0];
  assert.equal(m.name, 'OBJECTS_monticulos'); assert.equal(m.mat, 'ditchbot', 'tierra de la cuneta, no el ripio del camino (loose)');
  const n = m.v.length / 49, est = Math.floor((res.n - 20) / 3) * 2; assert.ok(n > 3 && n < 0.09 * est, `${n} montículos en ${est} estaciones posibles`);
  for (let b = 0; b < m.v.length; b += 49) { const V = m.v.slice(b, b + 49); let L = 0, hmax = -1e9; for (const p of V) { L = Math.max(L, Math.hypot(p[0] - V[0][0], p[1] - V[0][1])); }
    const anillo = V.slice(37), base = anillo.reduce((a, p) => a + p[2], 0) / anillo.length; hmax = V[0][2] - base; // centro contra el borde (promedio: en la ladera se compensa)
    assert.ok(L < 3.6 && hmax < 0.55, `montículo de ${L.toFixed(2)} m de radio y ${hmax.toFixed(2)} m de alto (antes hasta 5,7 m y 0,9 m)`); }
});
