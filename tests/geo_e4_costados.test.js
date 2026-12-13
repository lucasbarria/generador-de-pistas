// E4 · GEO-01 / GEO-02 / GEO-03 (src/core.js): límite lateral del costado con la curvatura geométrica real, recorte/bajada
// del costado junto a otro tramo del recorrido y techo suave del desvío del eje. Tests de comportamiento: arman rutas con
// Core.buildRoute y miden la malla (validador geométrico de tools/ + chequeo de "calzada tapada" propio de este archivo).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const V = require('../tools/geo_validador.js');
const E = require('../tests/escenarios/construir.js');
const Core = V.cargarCore();

// Puntos de calzada de un tramo NO contiguo (separación por el eje > W + 2·EX, como el validador) tapados en planta por una
// cara de costado que queda por encima (+1 cm). Es más estricto que el conteo por vértices del validador: mira las caras.
function calzadaTapada(r) {
  const n = r.n, C = r.C, T = r.T, W = r.W, dist = r.dist, Lnc = Math.max(...W) + 2 * (r.EX || 15);
  const sep = (i, j) => { let d = Math.abs(dist[i] - dist[j]); if (r.closed) d = Math.min(d, r.total - d); return d; };
  const CEL = 2, G = new Map(), key = (x, y) => Math.floor(x / CEL) + ',' + Math.floor(y / CEL);
  for (let j = 0; j < n; j++) { const hw = W[j] / 2; for (let s = -hw; s <= hw + 1e-9; s += 0.5) {
    const x = C[j][0] - T[j][1] * s, y = C[j][1] + T[j][0] * s, k = key(x, y); let a = G.get(k); if (!a) G.set(k, a = []); a.push([x, y, r.surfH(j, s), j]); } }
  let tap = 0, dzMax = 0;
  for (const m of r.meshes) { if (!m.v || !m.f || !m.ri || m.road || m.stones || m.physStones || m.blend) continue;
    for (const f of m.f) { const A = m.v[f[0]], B = m.v[f[1]], Q = m.v[f[2]], i = m.ri[f[0]]; if (i == null) continue;
      const den = (B[1] - Q[1]) * (A[0] - Q[0]) + (Q[0] - B[0]) * (A[1] - Q[1]); if (Math.abs(den) < 1e-12) continue;
      const gx0 = Math.floor(Math.min(A[0], B[0], Q[0]) / CEL), gx1 = Math.floor(Math.max(A[0], B[0], Q[0]) / CEL), gy0 = Math.floor(Math.min(A[1], B[1], Q[1]) / CEL), gy1 = Math.floor(Math.max(A[1], B[1], Q[1]) / CEL);
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const P = G.get(gx + ',' + gy); if (!P) continue;
        for (const [x, y, z, j] of P) { if (sep(i, j) <= Lnc) continue;
          const l1 = ((B[1] - Q[1]) * (x - Q[0]) + (Q[0] - B[0]) * (y - Q[1])) / den, l2 = ((Q[1] - A[1]) * (x - Q[0]) + (A[0] - Q[0]) * (y - Q[1])) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
          const zt = l1 * A[2] + l2 * B[2] + l3 * Q[2]; if (zt > z + 0.01) { tap++; dzMax = Math.max(dzMax, zt - z); } } } } }
  return { tap, dzMax };
}

const esc = id => E.escenarios().find(e => e.id === id);

test('GEO-01: horquillas R 4–14 m (ancho 5/7/9, llano y ladera 25 %) sin caras invertidas', () => {
  const malos = [];
  for (const R of [4, 5, 6, 8, 10, 12, 14]) for (const width of [5, 7, 9]) for (const g of [0, 0.25]) {
    const e = E.construir({ id: 'h', tipo: 'horquilla', params: { R, width } }); if (g) e.args.height = (x, y) => 100 + g * y;
    const M = V.correr(Core, e);
    if (M.carasInvertidas || M.carasDegeneradas || M.verticesNoFinitos || M.normalesNoFinitas) malos.push([R, width, g, M.invertidasPorMat, M.carasDegeneradas]);
  }
  assert.deepEqual(malos, []);
});

test('GEO-01: en R5 / R8 / R12 el costado interno queda del lado de afuera del centro de la curva (sin caras > 80°)', () => {
  for (const id of ['horquilla_R5', 'horquilla_R8', 'horquilla_R12']) {
    const r = Core.buildRoute(esc(id).args); let n80 = 0;
    for (const m of r.meshes) { if (!m.ri || m.road || m.stones || m.physStones || m.blend || !V.UP_MATS.test(m.mat || '')) continue;
      for (const f of m.f) { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const nz = u[0] * w[1] - u[1] * w[0], L = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], nz);
        if (L > 1e-12 && Math.abs(nz) / L < Math.cos(80 * Math.PI / 180)) n80++; } }
    assert.equal(n80, 0, `${id}: ${n80} caras de costado casi verticales (antes del arreglo: 16–32 por plegado)`);
  }
});

test('GEO-02: el costado de un tramo no tapa la calzada del tramo vecino (zigzag 14 / 20 con ladera 25 %, horquilla R5)', () => {
  for (const id of ['zigzag_14', 'zigzag_20', 'zigzag_20_ladera25', 'zigzag_24_ladera25', 'horquilla_R5', 'horquilla_R8']) {
    const r = Core.buildRoute(esc(id).args), t = calzadaTapada(r);
    assert.equal(t.tap, 0, `${id}: ${t.tap} puntos de calzada tapados (dz máx ${t.dzMax} m)`);
    assert.equal(V.validar(r, esc(id).pts).solapeEncima, 0, id);
  }
});

test('GEO-02: zigzag de 12–20 m entre ejes (ancho 5/7/9, ladera 0–30 %) sin solape cuando las calzadas no se pisan', () => {
  const malos = [];
  for (const gap of [12, 14, 16, 20]) for (const width of [5, 7, 9]) for (const pendLat of [0, 0.15, 0.3]) {
    const e = E.construir({ id: 'z', tipo: 'zigzag', params: { gap, Rvuelta: 16, pendLat, width } }), M = V.correr(Core, e);
    if (gap - width > 0.5 && V.defectos(M).length) malos.push([gap, width, pendLat, V.defectos(M), M.solapePorMat]);
  }
  assert.deepEqual(malos, []);
});

test('GEO-03: el desvío del eje en horquillas baja (R5 ≤ 1,6 m, R8 ≤ 1,35 m, R12 ≤ 1,25 m) sin perder suavidad de la curvatura', () => {
  const lim = { horquilla_R5: 1.6, horquilla_R8: 1.35, horquilla_R12: 1.25 };
  for (const [id, L] of Object.entries(lim)) {
    const r = Core.buildRoute(esc(id).args), M = V.validar(r, esc(id).pts);
    let dK = 0; for (let i = 1; i < r.n; i++) dK = Math.max(dK, Math.abs(r.K[i] - r.K[i - 1]));
    assert.ok(M.desvioEje <= L, `${id}: desvío ${M.desvioEje} m > ${L} m`);
    assert.ok(dK < 0.025, `${id}: salto de curvatura entre estaciones ${dK} 1/m (antes del techo: R5 0,0233)`);
  }
  // el techo es configurable y con rodilla enorme vuelve exactamente al suavizado anterior (2,7 m en R5)
  const viejo = { ...Core.GEO03 }; Core.GEO03.rodilla = 1e6; Core.GEO03.techo = 1e6 + 1;
  try { assert.ok(V.correr(Core, esc('horquilla_R5')).desvioEje > 2.5); } finally { Object.assign(Core.GEO03, viejo); }
});

// No regresión: una ruta normal (curvas R ≥ 40 m, sin tramos cercanos) tiene que dar EXACTAMENTE la misma malla que antes de E4
// (hash de todos los vértices a 1 mm, caras y nombres/materiales de las mallas). Los hashes se tomaron con HEAD 505e5bc.
// Si un cambio futuro de core.js los mueve a propósito, regenerarlos con este mismo armado y justificarlo en el commit.
function hashRuta(A, L) {
  const P = []; for (let x = 0; x <= 900; x += 10) P.push([x, A * Math.sin(x / L) + 15 * Math.sin(x / 53)]);
  const r = Core.buildRoute({ closed: false, width: 6, hSmooth: 0, ditch: 'both', procAccess: false, stones: 0, reliefAt: () => 0, surfaceAt: () => 'GRAVEL', pts: P,
    height: (x, y) => 100 + 0.12 * y + 0.02 * x + 2 * Math.sin(x / 90) });
  const h = crypto.createHash('sha256'); let nv = 0, nf = 0;
  for (const m of r.meshes) { h.update((m.name || '') + '|' + m.mat + '|'); for (const v of m.v) { h.update(v.map(c => c.toFixed(3)).join(',') + ';'); nv++; } for (const f of m.f) { h.update(f.join(',') + ';'); nf++; } }
  const M = V.validar(r, P);
  return { hash: h.digest('hex').slice(0, 16), nv, nf, meshes: r.meshes.length, RminGeo: M.RminGeo, desvioEje: M.desvioEje };
}
test('no regresión: rutas normales (R ≈ 140 m, R ≈ 40 m y casi recta) dan la misma geometría que antes de E4', () => {
  assert.deepEqual(hashRuta(40, 140), { hash: 'e2ee42b3644d6b35', nv: 51788, nf: 77838, meshes: 65, RminGeo: 140.62, desvioEje: 0.168 });
  assert.deepEqual(hashRuta(22, 32), { hash: 'af5a86d3fac36f68', nv: 56193, nf: 84188, meshes: 109, RminGeo: 39.73, desvioEje: 0.628 });
  assert.deepEqual(hashRuta(0, 1), { hash: '936e6a4baf29eb6f', nv: 51072, nf: 76648, meshes: 79, RminGeo: 184.66, desvioEje: 0.132 });
});

// Barrido de 50 semillas: antes de E4 había 89 caras invertidas en 10 semillas y solape en 38; ahora 0 invertidas y solape
// solo en las semillas cuyas calzadas se pisan (separación entre ejes < ancho: no hay lugar para ningún costado).
test('barrido de 50 semillas: sin caras invertidas; solape solo donde las calzadas se pisan', () => {
  const raros = []; let inv = 0;
  for (let s = 1; s <= 50; s++) { const e = E.aleatorio(s), M = V.correr(Core, e); inv += M.carasInvertidas;
    if (M.solapeEncima && !(M.gapMinNoContiguo != null && M.gapMinNoContiguo < M.Wmax)) raros.push([s, M.solapePorMat, M.gapMinNoContiguo, M.Wmax]); }
  assert.equal(inv, 0);
  assert.deepEqual(raros, []);
});
