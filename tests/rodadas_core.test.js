// RODADAS integradas al núcleo (10/12/2026, después de la revisión independiente): ruta sintética con Core.buildRoute.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');
function ruta(L, ancho, rod, closed) { const PTS = []; for (let d = 0; d <= L; d += 50) PTS.push([d, 40 * Math.sin(d / 150)]);
  let calls = 0; const reliefAt = (d, s) => { calls++; let z = 0.03 * Math.sin(d * 1.3) * Math.cos(s * 2); if (RODADAS.current) z += RODADAS.current.dz(d, s, true); return z; };
  const o = { pts: PTS, closed: !!closed, width: ancho, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt,
    rodadas: rod === false ? null : { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } };
  const t0 = Date.now(), r = Core.buildRoute(o); return { r, ms: Date.now() - t0, calls: () => calls }; }

test('ruta con rodadas: calcos sin NaN, dentro del camino y apoyados en la malla real', () => {
  const { r } = ruta(1500, 7); assert.ok(r.rodadas, 'ROD en el resultado'); const dec = r.meshes.filter(m => /^DECAL_.*RODADA/.test(m.name)); assert.ok(dec.length > 0);
  for (const m of dec) for (const v of m.v) assert.ok(v.every(Number.isFinite));
  // cada vértice de calco cae dentro del ancho del camino (medido contra el eje más cercano)
  for (const m of dec.slice(0, 6)) for (let k = 0; k < m.v.length; k += 7) { const [x, y] = m.v[k]; let best = 1e9, bi = 0; for (let i = 0; i < r.n; i++) { const dd = (r.C[i][0] - x) ** 2 + (r.C[i][1] - y) ** 2; if (dd < best) { best = dd; bi = i; } }
    assert.ok(Math.sqrt(best) <= r.W[bi] / 2 + 0.05, `calco fuera del camino: ${Math.sqrt(best).toFixed(2)} > ${(r.W[bi] / 2).toFixed(2)}`); } });

test('meshH reproduce la malla del camino (filas de estación y filas intermedias)', () => {
  const { r } = ruta(800, 7); const road = r.meshes.filter(m => m.road && m.ds); let n = 0, maxd = 0;
  for (const m of road) for (let k = 0; k < m.v.length; k += 5) { const [d, s] = m.ds[k]; let i = Math.min(r.n - 2, Math.max(0, Math.floor(d / 2))); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 2 && r.dist[i + 1] < d) i++; const fi = i + (d - r.dist[i]) / ((r.dist[i + 1] - r.dist[i]) || 1); const h = r.meshH(d, fi, s); const dz = Math.abs(h - m.v[k][2]); maxd = Math.max(maxd, dz); n++; }
  assert.ok(n > 100); assert.ok(maxd < 0.012, `diferencia máx ${maxd.toFixed(4)} m`); });

test('sin configuración de rodadas el núcleo arma la ruta como antes (sin calcos de rodadas)', () => {
  const { r } = ruta(600, 7, false); assert.equal(r.rodadas, null); assert.equal(r.meshes.filter(m => /RODADA/.test(m.name)).length, 0); });

test('rendimiento: 3 km con rodadas no multiplica las llamadas de relieve', () => {
  const a = ruta(3000, 7, false), b = ruta(3000, 7); assert.ok(b.calls() < a.calls() * 2.5, `${b.calls()} vs ${a.calls()}`); assert.ok(b.ms < a.ms * 3 + 2000, `${b.ms} ms vs ${a.ms} ms`); });
