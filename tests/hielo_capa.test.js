// HIELO universal (fase 1): capa calco fade_hielo sobre cualquier piso (core.js), ruta sintética como rodadas_core.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

const PTS = []; for (let d = 0; d <= 800; d += 50) PTS.push([d, 40 * Math.sin(d / 150)]);
const KEYS = ['GRAVEL', 'ROAD', 'SNOW', 'CLAY'];
function ruta(hielo, extra) {
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false,
    reliefAt: (d, s) => 0.03 * Math.sin(d * 1.3) * Math.cos(s * 2), surfaceAt: d => KEYS[Math.min(KEYS.length - 1, Math.floor(d / 200))], hielo, ...(extra || {}) });
}
const hielo = r => r.meshes.filter(m => m.mat === 'fade_hielo');
const area = ms => { let A = 0; for (const m of ms) for (const [a, b, c] of m.f) { const p = m.v[a], q = m.v[b], s = m.v[c];
  A += Math.abs((q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1])) / 2; } return A; };

test('cobertura 0 o sin config → ninguna malla fade_hielo', () => {
  assert.equal(hielo(ruta(null)).length, 0);
  assert.equal(hielo(ruta({ cobertura: 0, variante: 'auto', semilla: 1 })).length, 0);
});

test('misma semilla → mismo resultado; otra semilla → otro', () => {
  const H = { cobertura: 0.4, variante: 'auto', semilla: 5 }, a = hielo(ruta(H)), b = hielo(ruta({ ...H }));
  assert.ok(a.length > 0); assert.equal(JSON.stringify(a.map(m => [m.name, m.v, m.uv, m.f])), JSON.stringify(b.map(m => [m.name, m.v, m.uv, m.f])));
  const c = hielo(ruta({ ...H, semilla: 6 })); assert.notEqual(JSON.stringify(c.map(m => m.f)), JSON.stringify(a.map(m => m.f)));
});

test('más cobertura → más área; cobertura 1 ≈ toda la calzada', () => {
  const A = [0.15, 0.4, 0.75, 1].map(c => area(hielo(ruta({ cobertura: c, variante: 'compacto', semilla: 2 }))));
  for (let i = 1; i < A.length; i++) assert.ok(A[i] > A[i - 1], A.join(' < '));
  const tot = 800 * 7; assert.ok(A[3] > tot * 0.85 && A[3] < tot * 1.1, `área total ${A[3].toFixed(0)} vs ${tot}`);
  assert.ok(Math.abs(A[1] / A[3] - 0.4) < 0.1, `fracción ${(A[1] / A[3]).toFixed(2)}`);
});

test('un solo material fade_hielo con varios pisos; calco DECAL_ con mezcla; u dentro de la columna del atlas', () => {
  const r = ruta({ cobertura: 0.6, variante: 'auto', semilla: 3 }), H = hielo(r);
  assert.ok(new Set(r.SURF).size >= 3, 'la ruta tiene varios pisos');
  assert.deepEqual([...new Set(H.map(m => m.mat))], ['fade_hielo']);
  for (const m of H) { assert.ok(/^DECAL_\d+HIELO$/.test(m.name), m.name); assert.ok(m.blend && m.sideVis);
    const col = Math.floor(m.uv[0][0] * 8); for (const [u] of m.uv) { assert.ok(u >= col / 8 && u <= (col + 1) / 8 + 1e-9, `u ${u} fuera de la columna ${col}`); } }
  const f = hielo(ruta({ cobertura: 0.6, variante: 'negro', semilla: 3 })); for (const m of f) for (const [u] of m.uv) assert.ok(u >= 2 / 8 && u <= 3 / 8);
});

test('el hielo queda DEBAJO de las rodadas y apoyado en la malla (+3 mm)', () => {
  const r = ruta({ cobertura: 1, variante: 'auto', semilla: 1 }, { rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });
  const H = hielo(r), R = r.meshes.filter(m => /^DECAL_.*RODADA/.test(m.name)); assert.ok(H.length && R.length);
  // rodadas: offset sobre la malla real (con ri/rs) ; hielo: mismo cálculo con su (d, s)
  let maxH = -1, minR = 1;
  for (const m of R) for (let k = 0; k < m.v.length; k += 3) { if (!m.ds) break; const [d, s] = m.ds[k], fi = m.ri[k]; minR = Math.min(minR, m.v[k][2] - r.meshH(d, fi, s)); }
  // hielo: busca el índice fraccionario por distancia
  const fiAt = d => { let a = 0, b = r.n - 1; while (b - a > 1) { const q = (a + b) >> 1; if (r.dist[q] <= d) a = q; else b = q; } return a + (d - r.dist[a]) / ((r.dist[b] - r.dist[a]) || 1); };
  for (const m of H.slice(0, 4)) for (let k = 0; k < m.v.length; k += 11) { const [x, y, h] = m.v[k]; let best = 1e9, bi = 0;
    for (let i = 0; i < r.n; i++) { const dd = (r.C[i][0] - x) ** 2 + (r.C[i][1] - y) ** 2; if (dd < best) { best = dd; bi = i; } }
    const T = r.T[bi], s = -(x - r.C[bi][0]) * T[1] + (y - r.C[bi][1]) * T[0], d = r.dist[bi] + (x - r.C[bi][0]) * T[0] + (y - r.C[bi][1]) * T[1];
    maxH = Math.max(maxH, h - r.meshH(d, fiAt(d), s)); }
  assert.ok(minR > 0.006, `rodadas a ${minR.toFixed(4)} m`); assert.ok(maxH < 0.006 && maxH > 0, `hielo a ${maxH.toFixed(4)} m`); assert.ok(maxH < minR);
});

test('dentro de la calzada y sin NaN', () => {
  const r = ruta({ cobertura: 1, variante: 'auto', semilla: 9 }), H = hielo(r); assert.ok(H.length);
  for (const m of H) for (const v of m.v) assert.ok(v.every(Number.isFinite));
  // distancia al eje medida contra los SEGMENTOS (los vértices del hielo caen cada 0,5 m, entre estaciones)
  for (const m of H) for (let k = 0; k < m.v.length; k += 7) { const [x, y] = m.v[k]; let best = 1e9, hw = 0;
    for (let i = 0; i < r.n - 1; i++) { const A = r.C[i], B = r.C[i + 1], ex = B[0] - A[0], ey = B[1] - A[1], L2 = ex * ex + ey * ey || 1, t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / L2));
      const dd = Math.hypot(A[0] + ex * t - x, A[1] + ey * t - y); if (dd < best) { best = dd; hw = (r.W[i] * (1 - t) + r.W[i + 1] * t) / 2; } }
    assert.ok(best <= hw + 0.02, `fuera: ${best.toFixed(3)} > ${hw.toFixed(3)}`); }
});
