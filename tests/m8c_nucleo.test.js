// M8-C (20/12): núcleo de edición incremental — lo que se aceleró da EXACTAMENTE lo mismo que antes.
// 1) RGMASK.at con la memoria de vY y la grilla a pedido: huella fija = la de la máscara de 133e27a (antes de M8-C) con las
//    mismas entradas; orden de llamadas indistinto; grilla a pedido = grilla entera.
// 2) V10.lines sin las exponenciales que dan 0: igual bit a bit a la fórmula de antes.
// 3) Vista previa liviana de lomos (editor3d.js): mueve los vértices del tramo y al terminar los deja EXACTAMENTE como estaban.
// 4) obGroundVis (objetos.js) sin recorrer las mallas lejanas: misma altura en cada punto que la versión de antes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const nuevaMascara = () => { const c = { module: { exports: null } }; vm.createContext(c); vm.runInContext(SRC('rgmask.js'), c); return c.module.exports; };
function preparar(R) {
  R.setFloors('ripio', [{ d: 40, from: 'ripio', to: 'pedregoso', len: 60 }], []);
  const n = 400, B = new Float64Array(n), BS = new Float64Array(n), CUT = new Float64Array(n), CS = new Float64Array(n);
  for (let i = 0; i < n; i++) { B[i] = Math.max(0, Math.sin(i / 30)); BS[i] = i % 60 < 30 ? 1 : -1; CUT[i] = Math.abs(Math.sin(i / 20)); CS[i] = -BS[i]; }
  R.setCurves({ B, BS, CUT, CS }); return R;
}
const K = ['trk', 'loose', 'coarse', 'rocks', 'fp', 'bank', 'bankH', 'cut', 'ridge', 'windrow', 'soil', 'veg', 'inroad', 'tc'];
function huella(R, filas = 802, paso = 1) {
  const h = crypto.createHash('sha256'), buf = new Float64Array(K.length);
  for (const geo of [false, true]) for (let j = 0; j < filas; j += paso) { const d = j * 0.1 + 0.03, hw = 3.4 + 0.3 * Math.sin(d / 7);
    for (let i = 0; i < 84; i++) { const m = R.at(d, -4.1 + i * 0.1, hw, geo); for (let k = 0; k < K.length; k++) buf[k] = m[K[k]]; h.update(Buffer.from(buf.buffer)); } }
  const g = R.grid(0, 80, 4.1, d => 3.4 + 0.3 * Math.sin(d / 7), 0.1); for (let j = 0; j < 200; j++) { const o = g(j * 0.4, -3 + j * 0.03); buf[0] = o.trk; buf[1] = o.veg; h.update(Buffer.from(buf.buffer)); }
  for (let j = 0; j < 200; j++) { const c = R.centros(j * 1.3, 3.5); buf[0] = c[0]; buf[1] = c[1]; h.update(Buffer.from(buf.buffer)); }
  return h.digest('hex').slice(0, 16);
}
test('RGMASK.at y grid: misma salida bit a bit que antes de M8-C (huella fija de 133e27a)', () => {
  assert.equal(huella(preparar(nuevaMascara())), '7725f0ea7c6a07dc');
});
test('RGMASK.at: la memoria de vY no depende del orden de las llamadas', () => {
  const A = preparar(nuevaMascara()), B = preparar(nuevaMascara());
  const pts = []; for (let k = 0; k < 3000; k++) pts.push([(k * 7.31) % 80, ((k * 1.7) % 8) - 4, 3 + (k % 5) * 0.2, k % 3 === 0]);
  const va = pts.map(p => A.at(...p)); const orden = pts.map((_, i) => i).sort((x, y) => ((x * 2654435761) >>> 0) % 997 - ((y * 2654435761) >>> 0) % 997);
  const vb = []; for (const i of orden) vb[i] = B.at(...pts[i]);
  for (let i = 0; i < pts.length; i++) for (const k of K) assert.ok(Object.is(va[i][k], vb[i][k]), `punto ${i} canal ${k}`);
});
test('RGMASK.grid a pedido (lazy) = grilla entera, en cualquier orden de lectura', () => {
  const R = preparar(nuevaMascara()), hw = d => 3.4 + 0.3 * Math.sin(d / 7), G0 = R.grid(80, 80, 4.2, hw, 0.1), G1 = R.grid(80, 80, 4.2, hw, 0.1, true);
  for (let k = 0; k < 4000; k++) { const d = 80 + ((k * 37.7) % 80), s = ((k * 3.3) % 8.4) - 4.2, a = G0(d, s), b = G1(d, s); for (const q of Object.keys(a)) assert.ok(Object.is(a[q], b[q]), q); }
});
test('V10.lines (app.js) = la fórmula de antes, bit a bit', () => {
  const app = SRC('app.js'), i = app.indexOf('  function lines(s, cs, footprint) {'), j = app.indexOf('\n  }\n', i); assert.ok(i > 0 && j > i);
  const c = {}; vm.createContext(c); vm.runInContext('const cl = (v, a, b) => Math.max(a, Math.min(b, v));\n' + app.slice(i, j + 4) + '\nthis.lines = lines;', c);
  const ref = (s, cs, footprint) => { const cl = (v, a, b) => Math.max(a, Math.min(b, v)), OFF = [-0.17, -0.055, 0.055, 0.17], WD = [0.014, 0.011, 0.011, 0.014];
    const one = q => { let v = 0; for (let i = 0; i < OFF.length; i++) { const z = (q - OFF[i]) / WD[i]; v = Math.max(v, Math.exp(-z * z)); } const zw = (Math.abs(q) - 0.29) / 0.035; return Math.max(v, 0.42 * Math.exp(-zw * zw)); };
    const F = footprint > 0 ? footprint : 0, N = F > 0 ? 9 : 1; let v = 0; for (const cc of cs) { let a = 0; for (let k = 0; k < N; k++) a += one(s + (N === 1 ? 0 : (k / (N - 1) - 0.5) * F) - cc); v = Math.max(v, a / N); } return cl(v, 0, 1); };
  let x = 12345; const rnd = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let k = 0; k < 200000; k++) { const s = (rnd() - 0.5) * 9, cs = [0.7 + rnd() * 0.3, -0.7 - rnd() * 0.3], f = k % 2 ? 2 * 4.2 / 128 : 0; assert.ok(Object.is(c.lines(s, cs, f), ref(s, cs, f)), `s=${s}`); }
});
// --- vista previa liviana (editor3d.js) ---
const ED_SRC = SRC('editor3d.js');
const grab = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, 'no encuentro ' + start); let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
test('vista previa de un lomo: mueve solo el tramo y al terminar todo queda EXACTAMENTE como estaba', () => {
  const linea = (a) => { const i = ED_SRC.indexOf(a); return ED_SRC.slice(i, ED_SRC.indexOf('\n', i)); };
  const code = [linea('const EDPV = '), linea('const ED_PREVIA_KINDS'), grab(ED_SRC, 'function edPreviaPerfil('), grab(ED_SRC, 'function edPreviaFin('), grab(ED_SRC, 'function edPreviaAplicar(')].join('\n');
  // camino sintético: 501 estaciones cada 2 m, dos mallas de calzada con 5 columnas (vértices con ri fraccionario)
  const n = 501, dist = Float64Array.from({ length: n }, (_, i) => i * 2), meshes = [];
  const geom = (m) => { const pos = new Float32Array(m.v.length * 3), nor = new Float32Array(m.v.length * 3); m.v.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[2]; pos[i * 3 + 2] = -v[1]; nor[i * 3 + 1] = 1; });
    return { attributes: { position: { array: pos, needsUpdate: false }, normal: { array: nor, needsUpdate: false } }, computeVertexNormals() { this.attributes.normal.array.fill(0.5); }, computeBoundingSphere() {} }; };
  for (const [a, b] of [[0, 250], [250, 500]]) { const m = { route: true, v: [], ri: [], rs: [] }; for (let r = a * 2; r <= b * 2; r++) for (let c = -2; c <= 2; c++) { m.v.push([r, c * 1.7, 100 + Math.sin(r / 9) * 0.37]); m.ri.push(r / 2); m.rs.push(c * 1.7); } meshes.push(m); }
  const byMesh = new Map(meshes.map(m => [m, { geometry: geom(m) }]));
  const c = { Math, Map, Set, Float64Array, Float32Array, Int32Array, Infinity, performance, S: { result: { res: { n, dist }, meshes } }, ED: { rb: {} }, PV: { byMesh } };
  vm.createContext(c); vm.runInContext(code + '\nthis.EDPV = EDPV;', c);
  const foto = () => JSON.stringify(meshes.map(m => [m.v, [...byMesh.get(m).geometry.attributes.position.array], [...byMesh.get(m).geometry.attributes.normal.array]]));
  const antes = foto();
  const e0 = { kind: 'bump', d: 300, h: 0.3, len: 10 }, e = { ...e0, h: 0.8 };
  assert.equal(c.edPreviaAplicar(e, e0), true);
  // vértice en el centro del lomo (ri = 150): sube 0,5 m; lejos (ri = 50) no cambia
  const m0 = meshes[0], iC = m0.ri.findIndex((r, k) => r === 150 && m0.rs[k] === 0), iL = m0.ri.findIndex(r => r === 50);
  const z0 = JSON.parse(antes)[0][0];
  assert.ok(Math.abs(m0.v[iC][2] - z0[iC][2] - 0.5) < 1e-9, 'el centro sube 0,5 m');
  assert.equal(m0.v[iL][2], z0[iL][2], 'lejos del lomo no se toca');
  assert.equal(c.EDPV.mallas.size, 1, 'solo la malla del tramo');
  c.edPreviaAplicar({ ...e0, h: 1.2, d: 302 }, e0); // otro movimiento: se rehace desde el original
  assert.ok(Math.abs(m0.v[iC][2] - z0[iC][2] - (1.2 * 0.5 * (1 + Math.cos(Math.PI * -2 / 5)) - 0.3)) < 1e-9, 'el segundo movimiento parte del original (no se acumula)');
  assert.equal(c.edPreviaFin(), true);
  assert.equal(foto(), antes, 'posiciones del modelo, del visor y normales exactamente como antes');
  assert.equal(c.edPreviaFin(), false);
});
// --- obGroundVis (objetos.js) ---
test('obGroundVis sin recorrer las mallas lejanas: la misma altura que antes en cada punto', () => {
  const ob = SRC('objetos.js'), code = [ob.slice(ob.indexOf('const OB_BB = new WeakMap();'), ob.indexOf('function obGroundVis(')), grab(ob, 'function obGroundVis(')].join('\n');
  const REF = function obGroundVisRef(base, meshes) { // versión de 133e27a, copiada tal cual
    if (!meshes || !meshes.length || !S.placed.length) return base;
    const P = S.placed.map(o => { const [x, y] = obXY(o), r = (o.len || o.w || o.r || 10) + 8; return [x, y, r]; });
    const near = (x, y) => P.some(([px, py, r]) => Math.abs(x - px) < r && Math.abs(y - py) < r), G = new Map();
    for (const m of meshes) { if (m.placed || m.physOnly || m.pvHide || !/^(grass|side_|sb_|ditch|verge|bank|weed|tc_|loose|dirt|gravel|cordon|wall|canal|rs_|asphalt|road)/.test(String(m.mat || '')) && !m.terrain) continue;
      for (const v of m.v) { if (!near(v[0], v[1])) continue; const k = Math.round(v[0]) + ',' + Math.round(v[1]), g = G.get(k); if (g == null || v[2] > g) G.set(k, v[2]); } }
    if (!G.size) return base;
    return (x, y) => { const h0 = base(x, y); let hv = -Infinity; const ix = Math.round(x), iy = Math.round(y);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const g = G.get((ix + dx) + ',' + (iy + dy)); if (g != null && g > hv) hv = g; }
      return hv > h0 ? hv : h0; };
  };
  let x = 7; const rnd = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296;
  const meshes = []; for (let k = 0; k < 60; k++) { const cx = rnd() * 2000, cy = rnd() * 2000, m = { mat: ['grass', 'rs_1', 'ditchbot', 'tree', 'sb_L_3'][k % 5], v: [] }; for (let q = 0; q < 400; q++) m.v.push([cx + rnd() * 60, cy + rnd() * 60, rnd() * 5]); meshes.push(m); }
  meshes.push({ terrain: true, mat: 'terr', v: Array.from({ length: 3000 }, () => [rnd() * 2000, rnd() * 2000, rnd() * 3]) });
  const placed = Array.from({ length: 12 }, () => ({ xy: [rnd() * 2000, rnd() * 2000], len: rnd() < 0.3 ? 20 : 0 }));
  const c = { Math, Map, WeakMap, Infinity, String, S: { placed }, obXY: o => o.xy }; vm.createContext(c); vm.runInContext(code + '\nthis.REF = ' + REF.toString(), c);
  const base = (px, py) => Math.sin(px / 50) + Math.cos(py / 70);
  const A = c.obGroundVis(base, meshes), B = c.REF(base, meshes);
  for (const o of placed) for (let k = 0; k < 200; k++) { const px = o.xy[0] + (rnd() - 0.5) * 50, py = o.xy[1] + (rnd() - 0.5) * 50; assert.ok(Object.is(A(px, py), B(px, py))); }
});
// --- caché del relieve por fila (core.js addRelief) ---
test('caché del relieve por fila: con caché = sin caché (lomada, ancho, relieve que cambia en una zona) y fuera de la zona se reusa', () => {
  const V = require('../tools/geo_validador.js'), E = require('./escenarios/construir.js'), Core = V.cargarCore();
  const esc = E.escenarios().find(x => x.id === 'horquilla_R8');
  let zona = null; // «estado de la app» que lee el relieve: un sector con relieve extra (como un huellón); va en la firma
  const reliefAt = (d, s, hw, c) => 0.01 * Math.sin(d / 1.3 + s * 2.1) * (1 + (c.K || 0) * 30) + (zona && d > zona[0] && d < zona[1] ? 0.02 * Math.cos(s) : 0);
  const reliefFirma = (d) => { const z = zona && d > zona[0] && d < zona[1] ? 1 : 0; return [Math.round(d * 1000) >>> 0, z]; }; // reliefAt depende de d (y c, s, hw, que el núcleo compara aparte) y de la zona
  const hash = r => crypto.createHash('sha256').update(JSON.stringify(r.meshes.map(m => [m.name, m.mat, m.v, m.f]))).digest('hex');
  const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
  const edits = [], fns = () => ({ offsetAt: d => { let s = 0; for (const e of edits) if (e.kind === 'bump') s += e.h * bell(d - e.d, e.len / 2); return s; }, offsetBreaks: [],
    widthAt: d => { let w = esc.args.width; for (const e of edits) if (e.kind === 'width' && d >= e.d0 && d <= e.d1) w = e.w; return w; } });
  const cache = { keyFn: () => '' }, con = () => Core.buildRoute({ ...esc.args, ...fns(), reliefAt, reliefFirma, reliefVer: () => 'v1', cache }), sin = () => Core.buildRoute({ ...esc.args, ...fns(), reliefAt });
  assert.equal(hash(con()), hash(sin()), 'generar');
  for (const [nombre, f] of [['lomada', () => edits.push({ kind: 'bump', d: 150, h: 0.4, len: 12 })], ['ancho', () => edits.push({ kind: 'width', d0: 60, d1: 120, w: 9 })], ['zona de relieve', () => { zona = [200, 240]; }], ['sin zona', () => { zona = null; }]]) {
    f(); const a = con(), C = cache.relieve; assert.equal(hash(a), hash(sin()), nombre); assert.ok(C.usadas > C.hechas, `${nombre}: reusadas ${C.usadas} calculadas ${C.hechas}`); }
});
