// HIELO fase 2 (12/12): marcas de CLAVOS también sobre la CAPA de hielo (fade_hielo) encima de cualquier piso. Las emiten las
// mismas pasadas del sistema de rodadas donde hieloAt(d, s) > 0 (core.js). Ruta sintética como hielo_capa.test.js / clavos.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

const PTS = []; for (let d = 0; d <= 600; d += 40) PTS.push([d, 30 * Math.sin(d / 120)]);
const ROD = extra => ({ on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0, ...(extra || {}) });
const ruta = (key, rod, hielo) => Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false,
  reliefAt: (d, s) => 0.02 * Math.sin(d * 1.3) * Math.cos(s * 2), surfaceAt: typeof key === 'function' ? key : () => key, rodadas: rod, hielo });
const HIELO = { cobertura: 0.6, variante: 'auto', semilla: 4 };
const clavos = r => r.meshes.filter(m => m.mat === 'fade_rodada_clavos');
// (x, y) → (d, s) contra los segmentos del eje
const ds = (r, x, y) => { let best = 1e18, out = null;
  for (let i = 0; i < r.n - 1; i++) { const A = r.C[i], B = r.C[i + 1], ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey) || 1, t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / (L * L)));
    const px = A[0] + ex * t, py = A[1] + ey * t, dd = (px - x) ** 2 + (py - y) ** 2; if (dd < best) { best = dd; out = [r.dist[i] + (r.dist[i + 1] - r.dist[i]) * t, (-(x - px) * ey + (y - py) * ex) / L]; } }
  return out; };

test('capa de hielo sobre GRAVEL + clavos → mallas fade_rodada_clavos solo dentro de las zonas con hielo', () => {
  const r = ruta('GRAVEL', ROD({ clavos: true }), HIELO), M = clavos(r);
  assert.ok(M.length > 0, 'no hay mallas de clavos');
  assert.equal(typeof r.hieloAt, 'function');
  let n = 0, dentro = 0;
  for (const m of M) { assert.ok(/^DECAL_\d+RODADA$/.test(m.name) && m.blend && m.sideVis, m.name);
    for (const v of m.v) assert.ok(v.every(Number.isFinite));
    for (const [a, b, c] of m.f) { const x = (m.v[a][0] + m.v[b][0] + m.v[c][0]) / 3, y = (m.v[a][1] + m.v[b][1] + m.v[c][1]) / 3, [d, s] = ds(r, x, y); n++; if (r.hieloAt(d, s) > 0) dentro++; } }
  assert.ok(dentro / n > 0.97, `triángulos de clavos dentro del hielo: ${(100 * dentro / n).toFixed(1)} %`);
  // u dentro de la columna del estado (como en ICE)
  for (const m of M) { const col = Math.floor(m.uv[0][0] * 8 + 1e-6); for (const [u] of m.uv) assert.ok(u >= col / 8 - 1e-9 && u <= (col + 1) / 8 + 1e-9); }
});

test('clavos ENCIMA del hielo (+10 mm sobre la malla) y la huella del ripio se atenúa donde hay hielo', () => {
  const r = ruta('GRAVEL', ROD({ clavos: true }), HIELO);
  const off = m => { const o = []; for (let k = 0; k < m.v.length; k += 5) { const [d, s] = ds(r, m.v[k][0], m.v[k][1]), fi = Math.max(0, Math.min(r.n - 1, d / (r.dist[1] - r.dist[0]))); o.push(m.v[k][2] - r.meshH(d, fi, s)); } return o; };
  const oc = clavos(r).flatMap(off), mean = oc.reduce((a, b) => a + b, 0) / oc.length; assert.ok(mean > 0.008 && mean < 0.012, `clavos a ${mean.toFixed(4)} m`);
  const area = ms => { let A = 0; for (const m of ms) for (const [a, b, c] of m.f) { const p = m.v[a], q = m.v[b], s = m.v[c]; A += Math.abs((q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1])) / 2; } return A; };
  const rip = x => x.meshes.filter(m => m.mat === 'fade_rodada'), sinClavos = ruta('GRAVEL', ROD({ clavos: false }), HIELO);
  assert.ok(area(rip(r)) < 0.75 * area(rip(sinClavos)), 'la huella del ripio no se atenuó');
  assert.ok(area(rip(sinClavos)) > 0, 'sin clavos la huella del ripio sigue sobre la capa');
});

test('sin capa de hielo → ninguna malla de clavos (aunque los clavos estén activos)', () => {
  assert.equal(clavos(ruta('GRAVEL', ROD({ clavos: true }), null)).length, 0);
  assert.equal(clavos(ruta('GRAVEL', ROD({ clavos: true }), { ...HIELO, cobertura: 0 })).length, 0);
});

test('clavos desactivados → ninguna malla de clavos sobre la capa', () => {
  for (const rod of [ROD({ clavos: false }), ROD()]) assert.equal(clavos(ruta('GRAVEL', rod, HIELO)).length, 0);
});

test('determinista; continuo al cambiar el piso de abajo', () => {
  const k = d => (d < 300 ? 'GRAVEL' : 'CLAY');
  const a = clavos(ruta(k, ROD({ clavos: true }), { ...HIELO, cobertura: 1 })), b = clavos(ruta(k, ROD({ clavos: true }), { ...HIELO, cobertura: 1 }));
  assert.ok(a.length > 0);
  assert.equal(JSON.stringify(a.map(m => [m.name, m.clavos, m.v, m.uv, m.f])), JSON.stringify(b.map(m => [m.name, m.clavos, m.v, m.uv, m.f])));
  // con cobertura total la pasada principal no se corta en el cambio de piso (300 m): hay clavos a ±6 m del límite
  const r = ruta(k, ROD({ clavos: true }), { ...HIELO, cobertura: 1 }), dd = clavos(r).flatMap(m => m.v.map(v => ds(r, v[0], v[1])[0]));
  for (const d0 of [294, 298, 302, 306]) assert.ok(dd.some(d => Math.abs(d - d0) < 1.5), `hueco de clavos cerca de ${d0} m`);
});

test('hieloAt coincide con las zonas con malla fade_hielo', () => {
  const r = ruta('GRAVEL', ROD({ clavos: true }), HIELO), H = r.meshes.filter(m => m.mat === 'fade_hielo'); assert.ok(H.length > 0);
  // a) centroides de los triángulos de hielo → hieloAt > 0 (casi todos: tolerancia por la proyección al eje)
  let n = 0, ok = 0; for (const m of H) for (let t = 0; t < m.f.length; t += 3) { const [a, b, c] = m.f[t];
    const [d, s] = ds(r, (m.v[a][0] + m.v[b][0] + m.v[c][0]) / 3, (m.v[a][1] + m.v[b][1] + m.v[c][1]) / 3); n++; if (r.hieloAt(d, s) > 0) ok++; }
  assert.ok(ok / n > 0.97, `centroides con hieloAt > 0: ${(100 * ok / n).toFixed(1)} %`);
  // b) puntos de la calzada: hieloAt > 0,5 → adentro de un triángulo de hielo; hieloAt = 0 → afuera
  const tris = []; for (const m of H) for (const [a, b, c] of m.f) tris.push([m.v[a], m.v[b], m.v[c]]);
  const cell = new Map(), CS = 2, key = (x, y) => Math.floor(x / CS) + ',' + Math.floor(y / CS);
  for (const T of tris) { const xs = T.map(p => p[0]), ys = T.map(p => p[1]);
    for (let gx = Math.floor(Math.min(...xs) / CS); gx <= Math.floor(Math.max(...xs) / CS); gx++) for (let gy = Math.floor(Math.min(...ys) / CS); gy <= Math.floor(Math.max(...ys) / CS); gy++) { const k = gx + ',' + gy; (cell.get(k) || cell.set(k, []).get(k)).push(T); } }
  const inside = (x, y) => (cell.get(key(x, y)) || []).some(([A, B, C]) => { const s1 = (B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0]), s2 = (C[0] - B[0]) * (y - B[1]) - (C[1] - B[1]) * (x - B[0]), s3 = (A[0] - C[0]) * (y - C[1]) - (A[1] - C[1]) * (x - C[0]);
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0); });
  let a1 = 0, b1 = 0, a0 = 0, b0 = 0;
  for (let i = 2; i < r.n - 2; i += 3) for (let s = -3.2; s <= 3.2; s += 0.37) { const T = r.T[i], x = r.C[i][0] - T[1] * s, y = r.C[i][1] + T[0] * s, [d, s2] = ds(r, x, y), h = r.hieloAt(d, s2);
    if (h > 0.5) { a1++; if (inside(x, y)) b1++; } else if (h === 0) { a0++; if (!inside(x, y)) b0++; } }
  assert.ok(a1 > 50 && a0 > 50, `muestras ${a1}/${a0}`);
  assert.ok(b1 / a1 > 0.97, `hieloAt>0,5 adentro: ${(100 * b1 / a1).toFixed(1)} %`);
  assert.ok(b0 / a0 > 0.97, `hieloAt=0 afuera: ${(100 * b0 / a0).toFixed(1)} %`);
  // sin capa: siempre 0
  const r0 = ruta('GRAVEL', ROD({ clavos: true }), null); assert.equal(r0.hieloAt(100, 0), 0);
});
