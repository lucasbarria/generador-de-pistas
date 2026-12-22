// LAT-ITER3 (20/12/2026): última mejora visual sobre lat_v2 (aprobada como base). Vegetación baja menos uniforme: régimen de baja
// frecuencia a lo largo del tramo (densidad, umbral de manchones, tierra expuesta), altura por manchón, tierra expuesta irregular,
// transición talud–banquina (matas bajas del pie y calcos alargados) y sin sumar peso. Corre el código REAL de matasCostado
// (src/app.js) sobre el recorrido SINTÉTICO de tests/lat_e_vegetacion (no es un camino real). Lo que se ve en AC no se prueba acá.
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
const BASE = [bloque(APP, 'function hashU('), linea(APP, 'const vn2 = '), linea(APP, 'const MATAS_LOD = '), linea(APP, 'const MATA_CALCO = '), bloque(APP, 'function matasCostado('), bloque(APP, 'const SIDECAT = {') + ';'].join('\n');
// OV: cambia MATA_VAR para comparar (sin régimen = densidad y umbral constantes, como lat_v2)
const cargar = OV => new Function('RELIEF', 'S', '$', 'Core', 'OV', BASE + '\nif (OV) for (const k in OV) MATA_VAR[k] = OV[k];\nreturn { matasCostado, SIDECAT, MATA_VAR, MATA_CALCO };')({}, {}, () => null, Core, OV);
const L = cargar(null);
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
let _res = null; const RES = () => _res || (_res = (() => { const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  return Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true }); })());
const correr = (Lx, res, registro, f = 1) => { const mc = Lx.matasCostado(res, { at: (i, sd, d, e) => res.taludAt(d, e, sd), tipo: (d, sd) => { const key = Lx.SIDECAT.typeAt(d, sd); return { key, tuft: Lx.SIDECAT.TYPES[key].tuft, slots: [0, 1, 2, 3, 4, 5, 6, 7] }; },
  seg: () => null, salta: () => false, pisada: null, cuneta: (i, sd) => sd > 0 ? res.DL[i] : res.DR[i], f, cap: Infinity, tuftN: 8, registro });
  for (let i = 0; i < res.n; i += 256) mc.paso(i, i + 256); return { mallas: mc.fin(), st: mc.st }; };
let _a = null; const ACT = () => _a || (_a = (() => { const R = []; return Object.assign(correr(L, RES(), R), { R }); })());
const tri = r => r.mallas.reduce((s, m) => s + m.f.length, 0);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const cv = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) / m; };
const porVentana = (R, W, total) => { const b = { 1: new Array(Math.floor(total / W)).fill(0), '-1': new Array(Math.floor(total / W)).fill(0) }; for (const q of R) { const k = Math.floor(q.d / W); if (k < b[1].length) b[q.sd][k]++; } return [...b[1], ...b['-1']]; };

test('LAT-ITER3: densidad con régimen de baja frecuencia — tramos tupidos y ralos de decenas de metros (no uniforme), sin sumar triángulos', () => {
  const res = RES(), a = ACT(), Rp = [], plano = correr(cargar({ dens: [1, 1], umbral: 0, kCalcoRac: [1, 0], calva: { p: [1, 0], r: [0.4, 0.5], n: 1 }, pie: { ...L.MATA_VAR.pie, umbral: 9, calco: 0 } }), res, Rp);
  const v100 = porVentana(a.R, 100, res.total), p100 = porVentana(Rp, 100, res.total);
  assert.ok(cv(v100) > 1.25 * cv(p100), `CV de la densidad en ventanas de 100 m: ${cv(v100).toFixed(2)} contra ${cv(p100).toFixed(2)} sin régimen`);
  const v50 = porVentana(a.R, 50, res.total); assert.ok(pct(v50, 0.9) > 4 * pct(v50, 0.1), `ventanas de 50 m: p10 ${pct(v50, 0.1)}, p90 ${pct(v50, 0.9)} matas`);
  // peso: matas + calcos no suben (se redistribuye: lo que se agrega en el pie y en la tierra expuesta sale de bajar la media)
  assert.ok(tri(a) <= tri(plano), `triángulos ${tri(a)} contra ${tri(plano)} sin régimen`);
  assert.ok(a.mallas.length <= plano.mallas.length + 4, `mallas ${a.mallas.length} contra ${plano.mallas.length}`);
});

test('LAT-ITER3: el régimen no se repite — sin período a lo largo del tramo y distinto en cada lado', () => {
  // autocorrelación de la cantidad de matas cada 10 m (campos vn2 de 67/173/431 m: escalas no conmensurables, sin período)
  const a = ACT(), res = RES(), W = 10, n = Math.floor(res.total / W);
  for (const sd of [1, -1]) { const b = new Array(n).fill(0); for (const q of a.R) if (q.sd === sd) { const k = Math.floor(q.d / W); if (k < n) b[k]++; }
    const m = b.reduce((x, y) => x + y, 0) / n, v = b.reduce((x, y) => x + (y - m) ** 2, 0);
    let rmax = -1, lmax = 0; for (let lag = 30; lag < n / 2; lag++) { let s = 0; for (let k = 0; k + lag < n; k++) s += (b[k] - m) * (b[k + lag] - m); const r = s / v * n / (n - lag); if (r > rmax) { rmax = r; lmax = lag * W; } }
    assert.ok(rmax < 0.5, `lado ${sd}: autocorrelación máxima ${rmax.toFixed(2)} a ${lmax} m (sin repetición a ≥ 300 m)`); }
  const iz = porVentana(a.R.filter(q => q.sd > 0), 50, res.total).slice(0, Math.floor(res.total / 50)), de = porVentana(a.R.filter(q => q.sd < 0), 50, res.total).slice(Math.floor(res.total / 50));
  const mi = iz.reduce((x, y) => x + y) / iz.length, md = de.reduce((x, y) => x + y) / de.length; let s = 0, si = 0, sdd = 0; iz.forEach((x, k) => { s += (x - mi) * (de[k] - md); si += (x - mi) ** 2; sdd += (de[k] - md) ** 2; });
  assert.ok(s / Math.sqrt(si * sdd) < 0.8, `los dos lados no son copia: correlación ${(s / Math.sqrt(si * sdd)).toFixed(2)}`);
});

test('LAT-ITER3: altura por manchón — grupos de matas altas y de matas bajas (no altura al azar mata por mata)', () => {
  const a = ACT(), Rp = [], plano = correr(cargar({ alt: [1, 1] }), RES(), Rp); void plano;
  const medias = R => { const M = new Map(); for (const q of R) { if (q.pie) continue; const k = q.sd + ':' + Math.floor(q.d / 10); const o = M.get(k) || [0, 0]; o[0] += q.sz; o[1]++; M.set(k, o); } return [...M.values()].filter(o => o[1] >= 8).map(o => o[0] / o[1]); };
  const A = medias(a.R), P = medias(Rp), ra = pct(A, 0.9) / pct(A, 0.1), rp = pct(P, 0.9) / pct(P, 0.1);
  assert.ok(ra > rp + 0.1, `altura media en ventanas de 10 m: p90/p10 ${ra.toFixed(2)} contra ${rp.toFixed(2)} sin el campo de altura`);
  const sz = a.R.map(q => q.sz); assert.ok(pct(sz, 0.95) < 0.62 && pct(sz, 0.05) > 0.06, `tamaños p5 ${pct(sz, 0.05).toFixed(2)} m, p95 ${pct(sz, 0.95).toFixed(2)} m (dentro de lo aprobado)`);
});

test('LAT-ITER3: tierra expuesta en manchas chicas e irregulares (calcos encadenados) sobre la cara del talud, más en los tramos ralos', () => {
  const res = RES(), a = ACT(), calcos = a.mallas.filter(m => m.mat === 'fade_mata');
  assert.ok(a.st.claros > 60, `zonas de tierra expuesta: ${a.st.claros}`);
  let rmax = 0, n = 0; const cen = [];
  for (const m of calcos) for (let b = 0; b < m.v.length; b += 17) { const c = m.v[b]; n++; cen.push(c); for (let k = 1; k < 17; k++) rmax = Math.max(rmax, Math.hypot(m.v[b + k][0] - c[0], m.v[b + k][1] - c[1])); }
  assert.ok(rmax < 1.05, `radio máximo de un calco ${rmax.toFixed(2)} m`);
  // encadenados: hay calcos con un vecino a < 0,9 m (la mancha compuesta), sin formar discos grandes
  let pares = 0; const G = new Map(), key = (x, y) => Math.floor(x) + ':' + Math.floor(y);
  for (const c of cen) { const k = key(c[0], c[1]); (G.get(k) || G.set(k, []).get(k)).push(c); }
  for (const c of cen) { let v = false; for (let dx = -1; dx <= 1 && !v; dx++) for (let dy = -1; dy <= 1 && !v; dy++) for (const o of G.get(key(c[0] + dx, c[1] + dy)) || []) if (o !== c && Math.hypot(o[0] - c[0], o[1] - c[1]) < 0.9) { v = true; break; } if (v) pares++; }
  assert.ok(pares > 0.1 * n, `calcos encadenados ${pares} de ${n}`);
  assert.ok(a.st.calcos - a.st.calcosPie < 0.15 * a.st.racimos, `calcos ${a.st.calcos - a.st.calcosPie} (sin los del pie) para ${a.st.racimos} racimos (no vuelven las manchas de lat_v1)`);
  assert.ok(a.st.calcosPie > 50 && a.st.calcosPie < 0.1 * a.st.racimos, `calcos del pie ${a.st.calcosPie}`);
});

test('LAT-ITER3: transición talud–banquina — matas bajas en el pie del talud, cortadas a lo largo, nunca en la franja ni en el canal', () => {
  const res = RES(), a = ACT(), pie = a.R.filter(q => q.pie);
  assert.ok(pie.length > 300 && a.st.pie === pie.length, `matas del pie: ${pie.length}`);
  for (const q of pie) { const A = res.taludAt(q.d, q.e, q.sd); assert.ok(A.zona === 'talud' || A.zona === 'cara', `zona ${A.zona}`); assert.ok(q.e - A.e0 < 0.7 && q.e >= A.e0 - 0.02, `a ${(q.e - A.e0).toFixed(2)} m del pie`); assert.ok(q.sz < 0.4, `baja: ${q.sz.toFixed(2)} m`); }
  const med = A => pct(A.map(q => q.sz), 0.5); assert.ok(med(pie) < 0.8 * med(a.R.filter(q => !q.pie)), `pie: mediana ${med(pie).toFixed(2)} m contra ${med(a.R.filter(q => !q.pie)).toFixed(2)} m del resto`);
  assert.equal(a.R.filter(m => m.zona === 'banda' && (m.sd > 0 ? res.DL : res.DR)[m.i] > 0.12).length, 0, 'ninguna mata en canal, cordón o franja con cuneta');
  // cortada: tramos de 10 m con y sin matas en el pie (no una hilera continua)
  for (const sd of [1, -1]) { const n = Math.floor(res.total / 10), b = new Array(n).fill(0); for (const q of pie) if (q.sd === sd) b[Math.min(n - 1, Math.floor(q.d / 10))]++;
    const con = b.filter(x => x > 0).length / n; assert.ok(con > 0.15 && con < 0.85, `lado ${sd}: ${(100 * con).toFixed(0)} % de los tramos de 10 m con matas en el pie`); }
  // perfil «optimizada» (f = 0,4): también se recortan
  const R4 = []; correr(L, res, R4, 0.4); const p4 = R4.filter(q => q.pie).length; assert.ok(p4 < 0.6 * pie.length, `optimizada: ${p4} de ${pie.length}`);
});

test('LAT-ITER3: tono por tramo — familias de variantes secas y verdes del atlas alternan a lo largo (≥ 150 m), en mallas solo visuales', () => {
  const a = ACT(), res = RES(), V = L.MATA_VAR, W = 100, n = Math.floor(res.total / W), sec = new Array(n).fill(0), tot = new Array(n).fill(0);
  for (const m of a.mallas) { if (m.mat !== 'tuft') continue; for (let b = 0; b < m.uv.length; b += 4) { const slot = Math.floor(Math.min(m.uv[b][0], m.uv[b + 1][0]) * 8 + 1e-6), v = m.v[b];
    let k = 0, best = 1e18; for (let i = 0; i < res.n; i += 5) { const dd = (res.C[i][0] - v[0]) ** 2 + (res.C[i][1] - v[1]) ** 2; if (dd < best) { best = dd; k = i; } }
    const w = Math.min(n - 1, Math.floor(res.dist[k] / W)); tot[w]++; if (V.secas.includes(slot)) sec[w]++; } }
  const fr = sec.map((s, w) => s / Math.max(1, tot[w])); assert.ok(pct(fr, 0.9) - pct(fr, 0.1) > 0.15, `fracción de variantes secas por tramo de 100 m: p10 ${pct(fr, 0.1).toFixed(2)}, p90 ${pct(fr, 0.9).toFixed(2)}`);
  assert.ok(a.mallas.every(m => /^TREES_tufts/.test(m.name)), 'solo mallas TREES_ (sin colisión)');
});
