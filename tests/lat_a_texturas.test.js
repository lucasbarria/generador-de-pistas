// LAT-A (16/12/2026, misión de laterales, agente A): texturas de los costados. Se EJECUTAN las funciones reales de src/app.js
// (extraídas por nombre) y del orquestador de sectores:
//   T7 · BGRA32 fijas → DXT1 (sin alfa) / DXT5 (con alfa); texturas compartidas por NOMBRE con la ventana (un proceso por sector);
//   T1 · bandas sb_ multicapa (opción): color macro chico, máscara DXT5 y detalles tileables a escala real.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function fuente(nombre, src = APP) {
  const m = new RegExp('^\\s*(?:async )?function ' + nombre + '\\(', 'm').exec(src); if (!m) throw new Error('no está ' + nombre);
  let i = src.indexOf('{', m.index), d = 0;
  for (let j = i; j < src.length; j++) { const c = src[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return src.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const lineaConst = n => { const m = new RegExp('^const ' + n + ' = .*$', 'm').exec(APP); if (!m) throw new Error('no está ' + n); return m[0]; };
// codificadores DDS reales (mismo código que exporta el KN5)
const DDS = new Function('S', [lineaConst('dxtRef'), ...['ddsInfo', 'ddsLevelSize', 'dxt1DecodeTop', 'dxt1Encode', 'dxt5Encode', 'bleedRGB', 'canvasToDDS', 'rgbaToDDS', 'ddsFijoDxt', 'sbmMaskDDS', 'sbmMacro'].map(n => fuente(n)),
  'return { ddsInfo, dxt1DecodeTop, canvasToDDS, rgbaToDDS, ddsFijoDxt, sbmMaskDDS, sbmMacro };'].join('\n'))
const H = (S0 = {}) => DDS(S0);
// SBM (constantes de la multicapa) para sbmMacro / sbmDetalle
const SBM_SRC = lineaConst('SBM');

function bgra(w, h, px) { // DDS BGRA32 con un solo nivel (como lo arma canvasToDDS sin dxt): px(x, y) → [r, g, b, a]
  const H0 = H().canvasToDDS({ width: w, height: h, __raw: (() => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(px(x, y), (y * w + x) * 4); return d; })() }, null, false);
  return H0;
}
// decodificador DXT5 mínimo (solo para controlar): nivel superior → RGBA
function dxt5Top(b, w, h) {
  const img = new Uint8ClampedArray(w * h * 4), c565 = c => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31]; let o = 128;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    const a0 = b[o], a1 = b[o + 1]; let bits = 0n; for (let k = 0; k < 6; k++) bits |= BigInt(b[o + 2 + k]) << BigInt(8 * k);
    const A = [a0, a1]; if (a0 > a1) for (let k = 1; k < 7; k++) A.push(((7 - k) * a0 + k * a1) / 7); else { for (let k = 1; k < 5; k++) A.push(((5 - k) * a0 + k * a1) / 5); A.push(0, 255); }
    const c0 = b[o + 8] | (b[o + 9] << 8), c1 = b[o + 10] | (b[o + 11] << 8), C0 = c565(c0), C1 = c565(c1), P = [C0, C1, C0.map((v, i) => (2 * v + C1[i]) / 3), C0.map((v, i) => (v + 2 * C1[i]) / 3)];
    const ib = b[o + 12] | (b[o + 13] << 8) | (b[o + 14] << 16) | (b[o + 15] << 24); o += 16;
    for (let k = 0; k < 16; k++) { const x = bx + (k & 3), y = by + (k >> 2), q = (y * w + x) * 4, s = (ib >>> (2 * k)) & 3, ai = Number((bits >> BigInt(3 * k)) & 7n);
      img[q] = P[s][0]; img[q + 1] = P[s][1]; img[q + 2] = P[s][2]; img[q + 3] = A[ai]; } }
  return img;
}

test('T7 · BGRA32 opaca → DXT1 (1/8 del nivel superior), mismo color dentro de la tolerancia de DXT1', () => {
  const T = H(), src = bgra(64, 64, (x, y) => [100 + x, 80 + y, 60, 255]), out = T.ddsFijoDxt(src), I = T.ddsInfo(out);
  assert.equal(T.ddsInfo(src).fmt, 'BGRA32'); assert.equal(I.fmt, 'DXT1'); assert.deepEqual([I.w, I.h], [64, 64]); assert.ok(I.mips >= 5);
  assert.ok(out.length < src.length / 5, `${out.length} vs ${src.length}`);
  const img = T.dxt1DecodeTop(out, 64, 64); let err = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const q = (y * 64 + x) * 4; err = Math.max(err, Math.abs(img[q] - (100 + x)), Math.abs(img[q + 1] - (80 + y)), Math.abs(img[q + 2] - 60)); }
  assert.ok(err <= 12, 'error máximo ' + err);
});

test('T7 · BGRA32 con alfa → DXT5: el fundido (calco) y el recorte al 0,5 (follaje) se conservan', () => {
  const T = H(), src = bgra(64, 64, (x, y) => [120, 110, 90, Math.round(x * 255 / 63)]), out = T.ddsFijoDxt(src), I = T.ddsInfo(out);
  assert.equal(String.fromCharCode(out[84], out[85], out[86], out[87]), 'DXT5'); assert.deepEqual([I.w, I.h], [64, 64]); assert.ok(out.length < src.length / 3);
  const img = dxt5Top(out, 64, 64); let ea = 0, cortes = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const q = (y * 64 + x) * 4, a = x * 255 / 63; ea = Math.max(ea, Math.abs(img[q + 3] - a)); if ((img[q + 3] >= 128) !== (a >= 128)) cortes++; }
  assert.ok(ea <= 6, 'error de alfa ' + ea); assert.equal(cortes, 0, 'el recorte al 0,5 cae en el mismo píxel');
});

test('T7 · no se tocan: DXT ya comprimidas, chicas, lados no múltiplo de 4, bytes que no son DDS, y con S.texOpt.bgra=false', () => {
  const T = H(), chica = bgra(16, 16, () => [1, 2, 3, 255]), rara = bgra(64, 62, () => [1, 2, 3, 255]);
  assert.equal(T.ddsFijoDxt(chica), chica); assert.equal(T.ddsFijoDxt(rara), rara);
  const dxt = T.ddsFijoDxt(bgra(64, 64, () => [5, 5, 5, 255])); assert.equal(T.ddsFijoDxt(dxt), dxt);
  const x = new Uint8Array(300); assert.equal(T.ddsFijoDxt(x), x);
  const off = H({ texOpt: { bgra: false } }), b = bgra(64, 64, () => [9, 9, 9, 255]); assert.equal(off.ddsFijoDxt(b), b);
});

test('T7 · texturas compartidas por nombre (ventana): bandas, teselas y tiras del camino quedan en su KN5; lo demás se comparte', () => {
  const F = new Function(fuente('kn5TexComun') + '\nreturn kn5TexComun;')();
  for (const n of ['sb_L_12.dds', 'sb_R_3.dds', 'mk_sb_L_12.dds', 'tc_3_4.dds', 'mk_tc_3_4.dds', 'rs_7.dds', 'mk_rs_7.dds']) assert.equal(F(n), false, n);
  for (const n of ['loose.dds', 'tree.dds', 'tuft.dds', 'ml_t_nm.dds', 'ml_det_v6_firme.dds', 'fade_road.dds', 'side_c.dds', 'sbm_det_r.dds', 'sbm_nm.dds', 'refl_maps_mud.dds']) assert.equal(F(n), true, n);
  assert.equal(F('loose.png'), false);
});

test('T7 · buildKN5 ya no rechaza «Texturas compartidas» con la ventana; m5ArmarSector la pasa solo con onTextura', () => {
  assert.doesNotMatch(fuente('buildKN5'), /throw new Error\('Generación por sector \(M5-I7\): las texturas compartidas/);
  assert.match(fuente('buildKN5'), /if \(R\.ventana\) Object\.assign\(TC, \{ porNombre: true/);
  const sec = fuente('m5ArmarSector'); assert.match(sec, /typeof o\.onTextura === 'function'/); assert.match(sec, /texCompartidas: tc/);
});

test('T7 · orquestador: --tex-compartidas la prende con la ventana; usos de todos los sectores sin repetir; sha distinto entre procesos frena', () => {
  const ORQ = require('../tools/pipeline/m5_orquestar_sectores.js'), os = require('os');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lat_a_')), f = path.join(d, 'x.pista.json'); fs.writeFileSync(f, JSON.stringify({ inputs: { tname: 'x', expTexComp: true }, pick: { path: [] } }));
  const op = ORQ.resolverOpciones({}); assert.equal(op.ventana, true);
  assert.equal(ORQ.resolverProyecto({ project: f }, op).inputs.expTexComp, true, 'el proyecto que la trae la conserva');
  assert.equal(ORQ.resolverProyecto({ 'largo-km': '2' }, ORQ.resolverOpciones({})).inputs.expTexComp, undefined);
  assert.equal(ORQ.resolverProyecto({ 'largo-km': '2', 'tex-compartidas': true }, ORQ.resolverOpciones({})).inputs.expTexComp, true);
  const fila = (k, usos, sha) => ({ k, r: { slug: 'x', n: 2, largo: 1200, keys: [], info: { texturas_compartidas: { por_nombre: true, lista_usos: usos, sha } } } });
  const a = fila(0, [['loose', 'txDiffuse', 'loose.dds'], ['tree', 'txDiffuse', 'tree.dds']], { 'loose.dds': 'aa', 'tree.dds': 'bb' }),
    b = fila(1, [['tree', 'txDiffuse', 'tree.dds'], ['bark', 'txDiffuse', 'bark.dds']], { 'tree.dds': 'bb', 'bark.dds': 'cc' });
  assert.deepEqual(ORQ.usosCompartidos([b, a, { k: -1, r: {} }]), [['bark', 'txDiffuse', 'bark.dds'], ['loose', 'txDiffuse', 'loose.dds'], ['tree', 'txDiffuse', 'tree.dds']]);
  assert.deepEqual(ORQ.consistencia([a, b]), [], 'mismo contenido: sin diferencias');
  const c = fila(1, [], { 'tree.dds': 'XX' }), dif = ORQ.consistencia([a, c]);
  assert.equal(dif.length, 1); assert.equal(dif[0].campo, 'textura compartida tree.dds'); assert.ok(!dif[0].aviso, 'frena (no es aviso)');
});

test('T7 · ext_config del principal (EXT.texUsos) con las secciones RESOURCE_FILE de los usos de los sectores', () => {
  assert.match(fuente('buildZip'), /EXT && EXT\.texUsos && EXT\.texUsos\.length \? '\\r\\n' \+ kn5TexCompartidasIni\(EXT\.texUsos\)/);
  const ini = new Function(fuente('kn5TexCompartidasIni') + '\nreturn kn5TexCompartidasIni;')()([['tree', 'txDiffuse', 'tree.dds'], ['bark', 'txDiffuse', 'bark.dds']]);
  assert.match(ini, /RESOURCE_FILE_0 = tree\.dds/); assert.match(ini, /RESOURCE_FILE_0 = bark\.dds/);
});

test('T1 · máscara de la banda → DXT5 sin sangrado: los 4 pesos (también A) se conservan; mips de promedio simple', () => {
  const T = H(), W = 64, Hh = 128, raw = new Uint8ClampedArray(W * Hh * 4);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const q = (y * W + x) * 4, t = x / (W - 1); raw[q] = 255 * (1 - t); raw[q + 1] = 0; raw[q + 2] = 255 * t * (y < 64 ? 1 : 0); raw[q + 3] = y < 64 ? 0 : 255 * t; }
  const out = T.sbmMaskDDS(raw, W, Hh), I = T.ddsInfo(out); assert.equal(String.fromCharCode(...out.slice(84, 88)), 'DXT5'); assert.deepEqual([I.w, I.h], [W, Hh]); assert.ok(I.mips >= 5);
  assert.ok(out.length < W * Hh * 4 / 2.5, 'DXT5 ≈ 1/4 de BGRA32 (con mips)');
  const img = dxt5Top(out, W, Hh); let e = 0; for (let i = 0; i < raw.length; i++) e = Math.max(e, Math.abs(img[i] - raw[i]));
  assert.ok(e <= 20, 'error máximo de un peso ' + e); // A = 0 con color: con sangrado (rgbaToDDS) el pasto (B) se perdía
  const q = (10 * W + 40) * 4; assert.ok(img[q + 2] > 100, 'B donde A = 0');
});

test('T1 · color macro de la banda: promedio por cajas a 128×1024 (tono conservado)', () => {
  const T = new Function('canvasPixels', SBM_SRC + '\n' + fuente('sbmMacro') + '\nreturn { sbmMacro };')(() => { throw new Error('usa __raw'); });
  const W = 256, Hh = 4096, raw = new Uint8ClampedArray(W * Hh * 4); for (let i = 0; i < raw.length; i += 4) { const x = (i / 4) % W; raw[i] = x % 2 ? 200 : 100; raw[i + 1] = 90; raw[i + 2] = 60; raw[i + 3] = 255; }
  const m = T.sbmMacro({ width: W, height: Hh, __raw: raw }); assert.deepEqual([m.width, m.height], [128, 1024]);
  for (let i = 0; i < m.__raw.length; i += 4) { assert.equal(m.__raw[i], 150); assert.equal(m.__raw[i + 1], 90); assert.equal(m.__raw[i + 3], 255); }
});

test('T1 · detalle tileable: 512×8192, centrado en 128, sin costura al repetirse en U y en V', () => {
  // foto sintética de «8 m» (ruido de grano + gradiente que NO es periódico: si el detalle no se funde, la costura se nota)
  const N0 = 256, foto = new Uint8ClampedArray(N0 * N0 * 4); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < N0; y++) for (let x = 0; x < N0; x++) { const q = (y * N0 + x) * 4, g = 60 + 120 * rnd() + 40 * x / N0; foto[q] = g; foto[q + 1] = g * 0.9; foto[q + 2] = g * 0.7; foto[q + 3] = 255; }
  const scaleCanvas = (cv, N) => { const d = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const sx = Math.floor(x * N0 / N), sy = Math.floor(y * N0 / N); d.set(foto.subarray((sy * N0 + sx) * 4, (sy * N0 + sx) * 4 + 4), (y * N + x) * 4); } return { width: N, height: N, __d: d }; };
  const hashU = (a, b, s2) => { const v = Math.sin(a * 127.1 + b * 311.7 + s2 * 74.7) * 43758.5453; return v - Math.floor(v); };
  const D = new Function('scaleCanvas', 'canvasPixels', 'hashU', 'PHOTO_TILE_M', SBM_SRC + '\n' + fuente('sbmDetalle') + '\nreturn sbmDetalle;')(scaleCanvas, c => c.__d, hashU, 8)({}, 9101, 1);
  const W = D.width, Hh = D.height, d = D.__raw; assert.deepEqual([W, Hh], [512, 8192]);
  let sum = 0; for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3; const media = sum / (W * Hh); assert.ok(Math.abs(media - 128) < 8, 'media ' + media);
  const Y = (x, y) => { const q = (y * W + x) * 4; return (d[q] + d[q + 1] + d[q + 2]) / 3; };
  // salto entre columnas vecinas: el de la costura (x = W−1 → 0) del orden del salto típico dentro de la textura
  let tip = 0, cos = 0; for (let y = 0; y < Hh; y += 7) { tip += Math.abs(Y(200, y) - Y(201, y)); cos += Math.abs(Y(W - 1, y) - Y(0, y)); }
  assert.ok(cos < tip * 1.35, `costura en U ${cos.toFixed(0)} vs típico ${tip.toFixed(0)}`);
  let tipV = 0, cosV = 0; for (let x = 0; x < W; x += 3) { tipV += Math.abs(Y(x, 3000) - Y(x, 3001)); cosV += Math.abs(Y(x, Hh - 1) - Y(x, 0)); }
  assert.ok(cosV < tipV * 1.35, `costura en V ${cosV.toFixed(0)} vs típico ${tipV.toFixed(0)}`);
});

test('T1 · la opción no cambia nada si está apagada: sbmDe solo en modo foto con #sbModo = multicapa y banda con máscara', () => {
  const mk = (modo, valor) => new Function('EXPORT_MATERIAL_MODE', '$', 'TEX', SBM_SRC + '\n' + fuente('sbMulticapa') + '\n' + fuente('sbmDe') + '\nreturn sbmDe;')(modo, () => valor == null ? null : { value: valor }, { mk_sb_L_3: { __raw: new Uint8ClampedArray(4) } });
  assert.equal(mk('photo', 'foto')('sb_L_3'), null); assert.equal(mk('photo', null)('sb_L_3'), null); assert.equal(mk('full', 'multicapa')('sb_L_3'), null);
  assert.equal(mk('photo', 'multicapa')('sb_R_3'), null, 'sin máscara'); assert.equal(mk('photo', 'multicapa')('loose'), null);
  const D = mk('photo', 'multicapa')('sb_L_3'); assert.equal(D.sbm, true); assert.equal(D.mult, 2); assert.equal(D.strip, true);
  // y el KN5 la usa solo a través de sbmDe (el ML de buildKN5): DETAIL.of no cambia (vista previa y paquete RBR iguales)
  assert.match(fuente('buildKN5'), /const D = DETAIL\.of\(m\) \|\| sbmDe\(m\)/);
});
