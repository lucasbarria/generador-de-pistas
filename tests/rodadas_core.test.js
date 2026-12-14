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

// 11/12 PARCHES (transiciones irregulares y manchones): calcos de ancho completo, solo visuales, v de 0 a 1 por calco.
test('parches: transición en cada cambio de piso, manchones deterministas, sin NaN y dentro del camino', () => {
  const PTS = []; for (let d = 0; d <= 1200; d += 50) PTS.push([d, 40 * Math.sin(d / 150)]);
  const keys = ['GRAVEL', 'CLAY', 'MUD', 'SNOW', 'ICE', 'ROAD', 'WET', 'LOOSE'];
  const o = () => ({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt: () => 0,
    surfaceAt: d => keys[Math.min(keys.length - 1, Math.floor(d / 150))], parches: { L: 10, mats: new Set(['asphalt', 'wet', 'clay', 'snow', 'ice', 'mud', 'gravel', 'loose']) } });
  const r = Core.buildRoute(o()), P = r.meshes.filter(m => /PARCHE/.test(m.name)), tr = P.filter(m => /^fade_tr_/.test(m.mat)), mn = P.filter(m => /^fade_mancha_/.test(m.mat));
  // cambios: GRAVEL→CLAY, CLAY→MUD, MUD→SNOW, SNOW→ICE, ICE→ROAD, ROAD→WET, WET→LOOSE = 7 (LOOSE es ripio pero viene de WET)
  assert.equal(new Set(tr.map(m => m.mat)).size >= 6, true, [...new Set(tr.map(m => m.mat))].join());
  assert.ok(mn.length > 5, `manchones: ${mn.length}`);
  for (const m of P) { for (const v of m.v) assert.ok(v.every(Number.isFinite)); for (const q of m.uv) assert.ok(q[1] >= -1e-6 && q[1] <= 1 + 1e-6, `v ${q[1]}`); assert.ok(/^DECAL_/.test(m.name), 'sin clave física'); }
  // distancia al eje medida contra el TRAMO (los vértices caen entre estaciones, cada 0,5 m)
  for (const m of P.slice(0, 12)) for (let k = 0; k < m.v.length; k += 3) { const [x, y] = m.v[k]; let best = 1e9, bi = 0;
    for (let i = 0; i < r.n - 1; i++) { const [ax, ay] = r.C[i], [bx, by] = r.C[i + 1], vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy))), dd = (ax + vx * t - x) ** 2 + (ay + vy * t - y) ** 2; if (dd < best) { best = dd; bi = i; } }
    assert.ok(Math.sqrt(best) <= r.W[bi] / 2 + 0.02, `parche fuera del camino ${Math.sqrt(best).toFixed(2)}`); }
  const r2 = Core.buildRoute(o()); assert.deepEqual(r2.meshes.filter(m => /PARCHE/.test(m.name)).map(m => m.mat), P.map(m => m.mat), 'determinista');
  const sin = Core.buildRoute({ ...o(), parches: null }); assert.equal(sin.meshes.filter(m => /PARCHE/.test(m.name)).length, 0); });

// 11/12 límites irregulares entre pisos: cada celda de la malla del camino queda en UN solo piso (sin huecos ni dobles),
// el límite no es recto y los pisos de igual material no se tocan.
test('límites irregulares: misma superficie total, sin superposición, borde desparejo', () => {
  const PTS = []; for (let d = 0; d <= 900; d += 50) PTS.push([d, 30 * Math.sin(d / 120)]);
  const keys = ['GRAVEL', 'CLAY', 'SNOW', 'ICE', 'ROAD'];
  const o = j => ({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt: () => 0,
    surfaceAt: d => keys[Math.min(keys.length - 1, Math.floor(d / 180))], limitesIrregulares: j });
  const area = r => { let A = 0; for (const m of r.meshes.filter(q => q.road)) for (const f of m.f || m.faces || []) { const [a, b, c] = f.map(i => m.v[i]); A += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; } return A; };
  const r0 = Core.buildRoute(o(false)), r1 = Core.buildRoute(o(true)), A0 = area(r0), A1 = area(r1);
  assert.ok(A0 > 1000, `área ${A0}`); assert.ok(Math.abs(A1 - A0) / A0 < 0.002, `área recta ${A0.toFixed(1)} vs irregular ${A1.toFixed(1)}`);
  for (const m of r1.meshes.filter(q => q.road)) for (const v of m.v) assert.ok(v.every(Number.isFinite));
  // el CLAY ya no empieza en una sola fila: sus vértices cubren un rango de distancias al comienzo
  // dónde empieza la tierra en cada franja del ancho: varía más de 1,5 m (antes, una sola fila recta)
  const ini = {}; for (const m of r1.meshes.filter(q => q.road && q.mat === 'clay' && q.ds)) for (const [d, sc] of m.ds) if (d < 270) { const k = Math.round(sc * 2); ini[k] = Math.min(ini[k] ?? 1e9, d); }
  const v = Object.values(ini); assert.ok(Math.max(...v) - Math.min(...v) > 1.5, `rango del límite ${(Math.max(...v) - Math.min(...v)).toFixed(2)} m`); });
