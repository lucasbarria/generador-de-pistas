'use strict';
// GEO-11 + PROC-08: validador geométrico PURO sobre el resultado de Core.buildRoute (no toca src/).
// Mide, por escenario: caras invertidas (normal z < 0 en superficies que miran arriba), normales/vértices no finitos,
// caras degeneradas, desvío del eje contra el trazado de entrada (GEO-03), solape entre tramos no contiguos
// (vértices de costado dentro de la calzada de otro tramo y por encima de ella: GEO-02), autointersección del eje,
// separación mínima entre tramos no contiguos y radio geométrico mínimo del eje contra el costado (GEO-01).
// Fase 3: calzadas que se pisan (trazado imposible), costuras entre mallas (rajas, huecos, capas), triángulos aguja y,
// aparte (bordeTerreno / terrenoDe, async), la separación entre el borde de los costados y el terreno.
//
// Uso como módulo: const { validar } = require('./geo_validador'); validar(r, ptsEntrada) → métricas.
// CLI: node tools/geo_validador.js [--semillas 50] [--md] [--terreno]   (corre escenarios.json + el barrido de semillas)
// Auditoría 14/12/2026: `integridad(r)` (índices, bordes abiertos, duplicados, z-fighting, precisión, eje, quiebres).

// Materiales cuya cara visible tiene que mirar hacia arriba (+Z). Las piedras (stones/physStones) y las mallas de mezcla
// visual (blend) se excluyen: las piedras son sólidos cerrados y las mezclas copian la malla de abajo.
const UP_MATS = /^(gravel|loose|asphalt|clay|wet|mud|snow|ice|powder|grass|verge|ditch|ditchside|ditchbot|fade_.*|rs_.*|bank)$/;
const esRoad = m => !!m.road;
const esPiedra = m => !!(m.stones || m.physStones);

function distPuntoSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy; let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function distPolilinea(p, P) { let m = Infinity; for (let i = 0; i + 1 < P.length; i++) m = Math.min(m, distPuntoSeg(p[0], p[1], P[i][0], P[i][1], P[i + 1][0], P[i + 1][1])); return m; }
function segCruza(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

// Grilla espacial de estaciones del eje (celda de `cel` m)
function grilla(C, cel) {
  const G = new Map(), k = (x, y) => Math.floor(x / cel) + ',' + Math.floor(y / cel);
  C.forEach((p, i) => { const q = k(p[0], p[1]); let a = G.get(q); if (!a) G.set(q, a = []); a.push(i); });
  return { cerca(x, y, rad) { const out = [], r = Math.ceil(rad / cel), cx = Math.floor(x / cel), cy = Math.floor(y / cel);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const a = G.get((cx + i) + ',' + (cy + j)); if (a) for (const s of a) out.push(s); } return out; } };
}

function validar(r, ptsEntrada, opc = {}) {
  const t0 = Date.now(), n = r.n, C = r.C, T = r.T, W = r.W, dist = r.dist, closed = !!r.closed, total = r.total;
  const sep = (i, j) => { let d = Math.abs(dist[i] - dist[j]); if (closed) d = Math.min(d, total - d); return d; };
  const EX = r.EX || 15, Wmax = Math.max(...W);
  // estaciones "no contiguas": más lejos que W + 2·EX por el eje (criterio de la auditoría, GEO-02 (b))
  const Lnc = opc.Lnc != null ? opc.Lnc : Wmax + 2 * EX;
  const M = { n, largo: +total.toFixed(1), Wmax: +Wmax.toFixed(2), EX: +EX.toFixed(2), Lnc: +Lnc.toFixed(1) };

  // --- radio geométrico mínimo del eje (circunradio a ±3 estaciones) y 1/max|K|
  let Rgeo = Infinity, iR = -1;
  for (let i = 3; i < n - 3; i++) { const a = C[i - 3], b = C[i], c = C[i + 3];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const ar = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; if (ar > 1e-9) { const R = ab * bc * ca / (4 * ar); if (R < Rgeo) { Rgeo = R; iR = i; } } }
  const kmax = Math.max(...r.K.map(Math.abs));
  M.RminGeo = isFinite(Rgeo) ? +Rgeo.toFixed(2) : null; M.RminK = kmax > 0 ? +(1 / kmax).toFixed(2) : null;
  if (r.SP && iR >= 0) { const xe = Math.max(r.SP[iR][0].xe || 0, r.SP[iR][1].xe || 0); M.xeEnRmin = +xe.toFixed(2); M.costadoSuperaRadio = W[iR] / 2 + xe > 0.85 * Rgeo; }

  // --- desvío del eje respecto del trazado de entrada (Hausdorff simétrico, GEO-03)
  if (ptsEntrada && ptsEntrada.length > 1) {
    let a = 0, b = 0; for (const p of C) a = Math.max(a, distPolilinea(p, ptsEntrada));
    for (const p of ptsEntrada) b = Math.max(b, distPolilinea(p, C));
    M.desvioEje = +Math.max(a, b).toFixed(3); M.desvioEjeAEntrada = +a.toFixed(3); M.desvioEntradaAEje = +b.toFixed(3);
  }

  // --- autointersección del eje y separación mínima entre estaciones no contiguas
  const G = grilla(C, 10); let cruces = 0, gapMin = Infinity, gapPar = null;
  for (let i = 0; i + 1 < n; i++) {
    for (const j of G.cerca(C[i][0], C[i][1], 12)) { if (j <= i + 1 || j + 1 >= n) continue; if (closed && i === 0 && j === n - 2) continue; if (segCruza(C[i], C[i + 1], C[j], C[j + 1])) cruces++; }
  }
  // solo cuenta si el eje vuelve sobre sí mismo: distancia en planta < Lnc y < 0,7 × separación por el eje (en una recta no hay)
  for (let i = 0; i < n; i++) for (const j of G.cerca(C[i][0], C[i][1], Lnc)) { if (j <= i || sep(i, j) <= Lnc) continue;
    const d = Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1]); if (d >= Lnc || d >= 0.7 * sep(i, j)) continue; if (d < gapMin) { gapMin = d; gapPar = [+dist[i].toFixed(0), +dist[j].toFixed(0)]; } }
  M.ejeAutointersecciones = cruces; M.gapMinNoContiguo = isFinite(gapMin) ? +gapMin.toFixed(2) : null; M.gapPar = gapPar;

  // --- mallas: no finitos, degeneradas, invertidas
  let vNoFin = 0, nNoFin = 0, degen = 0, caras = 0, carasUp = 0; const inv = {}, invPts = [];
  const meshes = r.meshes || [];
  for (const m of meshes) {
    if (!m.v || !m.f) continue;
    for (const v of m.v) if (!(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]))) vNoFin++;
    const up = !esPiedra(m) && !m.blend && UP_MATS.test(m.mat || '');
    for (const f of m.f) { caras++;
      const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]];
      if (!a || !b || !c || f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) { degen++; continue; }
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, L = Math.hypot(nx, ny, nz);
      if (!Number.isFinite(L)) { nNoFin++; continue; }
      if (L / 2 < 1e-6) { degen++; continue; }
      if (up) { carasUp++; if (nz / L < -0.05) { inv[m.mat] = (inv[m.mat] || 0) + 1; if (invPts.length < 6) invPts.push([+a[0].toFixed(1), +a[1].toFixed(1)]); } }
    }
  }
  M.caras = caras; M.carasArriba = carasUp; M.verticesNoFinitos = vNoFin; M.normalesNoFinitas = nNoFin; M.carasDegeneradas = degen;
  M.carasInvertidas = Object.values(inv).reduce((s, x) => s + x, 0); M.invertidasPorMat = inv; M.invertidasEjemplo = invPts;

  // --- solape entre tramos: vértices de costado (mallas con `ri`, no calzada, no piedras) que caen dentro de la calzada de
  // una estación NO contigua; se cuentan los que quedan por encima de esa calzada (escalón / golpe fantasma, GEO-02)
  let dentro = 0, encima = 0, dzMax = -Infinity; const solMat = {};
  const radio = Wmax / 2 + 2.5;
  for (const m of meshes) {
    if (!m.v || !m.ri || esRoad(m) || esPiedra(m) || m.blend) continue;
    m.v.forEach((v, k) => { const i = m.ri[k]; if (i == null || !Number.isFinite(v[0])) return;
      let best = null, bt = Infinity;
      for (const j of G.cerca(v[0], v[1], radio)) { if (sep(i, j) <= Lnc) continue;
        const dx = v[0] - C[j][0], dy = v[1] - C[j][1], t = dx * T[j][0] + dy * T[j][1], s = dx * -T[j][1] + dy * T[j][0];
        if (Math.abs(s) <= W[j] / 2 && Math.abs(t) < bt) { bt = Math.abs(t); best = [j, s]; } }
      if (!best || bt > 1.25) return;
      dentro++; const dz = v[2] - r.surfH(best[0], best[1]); if (dz > dzMax) dzMax = dz;
      if (dz > -0.01) { encima++; solMat[m.mat] = (solMat[m.mat] || 0) + 1; } });
  }
  M.solapeDentro = dentro; M.solapeEncima = encima; M.solapeDzMax = dentro ? +dzMax.toFixed(3) : null; M.solapePorMat = solMat;

  // --- Fase 3: calzadas que se pisan (trazado de entrada imposible): dos estaciones NO contiguas que en planta quedan a
  // menos de (W_i + W_j) / 2. Ningún costado entra entre las dos calzadas y el solape que queda no es del generador.
  let pisan = 0, pisanMax = 0, pisanPar = null;
  for (let i = 0; i < n; i++) for (const j of G.cerca(C[i][0], C[i][1], Wmax)) { if (j <= i || sep(i, j) <= Lnc) continue;
    const d = Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1]), lim = (W[i] + W[j]) / 2; if (d >= lim) continue;
    pisan++; if (lim - d > pisanMax) { pisanMax = lim - d; pisanPar = [+dist[i].toFixed(0), +dist[j].toFixed(0)]; } }
  M.calzadasSePisan = pisan; M.calzadasPisanM = pisan ? +pisanMax.toFixed(2) : 0; M.calzadasPisanEn = pisanPar;

  if (opc.costuras !== false) Object.assign(M, costuras(r, sep, Lnc));
  if (opc.integridad !== false) Object.assign(M, integridad(r, opc));
  M.ms = Date.now() - t0;
  return M;
}

// Mallas que forman la superficie física continua: calzada y costados (banquina, cuneta, talud, pasto). Sin piedras,
// mezclas visuales ni la piel visible del barro (la superficie física de ese tramo es la malla physOnly de abajo).
const esSuperficie = m => m.v && m.f && (m.road || m.ri) && !m.blend && !esPiedra(m) && !m.pielBarro;

// --- Fase 3: costuras entre calzada, banquina, cuneta y talud (las mallas no comparten vértices: se buscan en planta)
//  * rajas: un borde libre de una malla que en planta cae sobre el borde libre de OTRA malla de la misma zona (estaciones a ≤ 4 m por el eje; a < 3 mm en planta,
//    también en uniones en T) pero a distinta altura (> 1 cm): escalón o raja por la que se ve el terreno de abajo.
//  * huecos: puntos entre el eje y el borde exterior de los costados (cada estación y a mitad de camino, cada 0,25 m)
//    que no tapa ningún triángulo y quedan a más de 10 cm de todo borde libre: agujero en la superficie.
//  * capas: el mismo punto tapado dos veces por el MISMO tramo con más de 1 cm de diferencia (pliegue en planta).
//  * agujas: triángulos con un ángulo < 0,5° (no son degenerados, pero dan normales y colisión malas).
function costuras(r, sep, Lnc) {
  const meshes = (r.meshes || []).filter(esSuperficie), n = r.n, C = r.C, T = r.T;
  const out = { rajasBorde: 0, rajaDzMax: 0, rajaEjemplo: null, huecos: 0, huecoEjemplo: null, capas: 0, capaDzMax: 0, carasAguja: 0 };
  // bordes libres de cada malla y grilla de 1 m
  const BE = [], GB = new Map(), celda = (x, y) => Math.floor(x) + ',' + Math.floor(y);
  const enGrilla = (Gm, k, xs, ys) => { for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) for (let j = Math.floor(Math.min(...ys)); j <= Math.floor(Math.max(...ys)); j++) { const q = i + ',' + j; let a = Gm.get(q); if (!a) Gm.set(q, a = []); a.push(k); } };
  const tris = [], GT = new Map();
  meshes.forEach((m, mi) => { const cnt = new Map();
    for (const f of m.f) { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]]; if (!a || !b || !c) continue;
      for (let k = 0; k < 3; k++) { const p = f[k], q = f[(k + 1) % 3], key = p < q ? p * 4194304 + q : q * 4194304 + p; cnt.set(key, (cnt.get(key) || 0) + 1); }
      // agujas: ángulo mínimo
      const L = [Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2])];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      const A2 = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx), Lm = Math.max(...L);
      if (A2 / 2 >= 1e-6 && Lm > 0 && Math.asin(Math.min(1, A2 / (Lm * Lm))) * 180 / Math.PI < 0.5) out.carasAguja++;
      // triángulo en planta para la cobertura (las paredes verticales no tapan nada)
      const Axy = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(Axy) > 1e-8) { const k = tris.length; tris.push([a, b, c, Axy, m.ri ? m.ri[f[0]] : null]); enGrilla(GT, k, [a[0], b[0], c[0]], [a[1], b[1], c[1]]); } }
    for (const [key, c] of cnt) if (c === 1) { const p = Math.floor(key / 4194304), q = key % 4194304, k = BE.length; BE.push([mi, m.v[p], m.v[q], m.ri ? m.ri[p] : null]); enGrilla(GB, k, [m.v[p][0], m.v[q][0]], [m.v[p][1], m.v[q][1]]); } });
  const TOL = 0.003;
  const zSobre = (p, e) => { const a = e[1], b = e[2], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    if (t < -1e-6 || t > 1 + 1e-6) return null; t = Math.max(0, Math.min(1, t)); if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) > TOL) return null; return a[2] + t * (b[2] - a[2]); };
  BE.forEach((e, k) => { for (const p of [e[1], e[2], [(e[1][0] + e[2][0]) / 2, (e[1][1] + e[2][1]) / 2, (e[1][2] + e[2][2]) / 2]]) {
    for (const c of GB.get(celda(p[0], p[1])) || []) { if (c === k || BE[c][0] === e[0]) continue;
      if (e[3] != null && BE[c][3] != null && sep(Math.round(e[3]), Math.round(BE[c][3])) > 4.01) continue; // bordes de estaciones lejanas (otro tramo, o la otra pierna de una horquilla) que se cruzan: es solape, no costura
      const z = zSobre(p, BE[c]); if (z == null) continue;
      const dz = Math.abs(z - p[2]); if (dz > 0.01) { out.rajasBorde++; if (dz > out.rajaDzMax) { out.rajaDzMax = +dz.toFixed(3); out.rajaEjemplo = [meshes[e[0]].mat, meshes[BE[c][0]].mat, +p[0].toFixed(2), +p[1].toFixed(2)]; } } } } });
  // cobertura: extensión lateral real de cada estación (vértices con ri a ±1,5 m por el eje)
  const ext = C.map(() => [0, 0]);
  for (const m of meshes) { if (!m.ri) continue; m.v.forEach((v, k) => { let i = m.ri[k]; if (i == null) return; i = Math.round(i); if (!(i >= 0 && i < n)) return;
    const dx = v[0] - C[i][0], dy = v[1] - C[i][1]; if (Math.abs(dx * T[i][0] + dy * T[i][1]) > 1.5) return; const s = dx * -T[i][1] + dy * T[i][0];
    if (s < ext[i][0]) ext[i][0] = s; if (s > ext[i][1]) ext[i][1] = s; }); }
  // un punto sin tapar a menos de 10 cm de un borde libre es el contorno exterior (o el muestreo en curva), no un agujero
  const cercaDeBorde = (x, y) => (GB.get(celda(x, y)) || []).some(k => { const a = BE[k][1], b = BE[k][2], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y) < 0.1; });
  const tapan = (x, y) => { const z = []; for (const k of GT.get(celda(x, y)) || []) { const [a, b, c, A, ri] = tris[k];
    const w1 = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / A, w2 = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / A, w3 = 1 - w1 - w2;
    if (w1 >= -1e-6 && w2 >= -1e-6 && w3 >= -1e-6) z.push([w1 * a[2] + w2 * b[2] + w3 * c[2], ri]); } return z; };
  for (let i = 1; i < n - 2; i++) for (const tt of [0, 0.5]) {
    const x0 = C[i][0] + (C[i + 1][0] - C[i][0]) * tt, y0 = C[i][1] + (C[i + 1][1] - C[i][1]) * tt, lo = Math.max(ext[i][0], ext[i + 1][0]) + 0.15, hi = Math.min(ext[i][1], ext[i + 1][1]) - 0.15;
    for (let s = lo; s <= hi; s += 0.25) { const x = x0 - T[i][1] * s, y = y0 + T[i][0] * s, z = tapan(x, y);
      if (!z.length && !cercaDeBorde(x, y)) { out.huecos++; if (!out.huecoEjemplo) out.huecoEjemplo = [+r.dist[i].toFixed(1), +s.toFixed(2)]; continue; }
      if (!z.length) continue;
      for (let a = 0; a < z.length; a++) for (let b = a + 1; b < z.length; b++) { if (z[a][1] == null || z[b][1] == null || sep(Math.round(z[a][1]), Math.round(z[b][1])) > Lnc) continue;
        const dz = Math.abs(z[a][0] - z[b][0]); if (dz > 0.01) { out.capas++; if (dz > out.capaDzMax) out.capaDzMax = +dz.toFixed(3); } } } }
  return out;
}

// --- Fase 3: separación entre el borde exterior de los costados y el TERRENO (Core.buildTerrain, malla aparte que no
// comparte vértices con el camino). Para cada estación y lado se toma el vértice de costado más alejado del eje y el punto
// 0,3 m más afuera; si ese punto no lo tapa otro tramo, se compara la altura del terreno (triángulos de la grilla) con la
// del borde. terreno − borde < 0 = el borde queda colgado sobre el terreno (zanja o raja visible desde arriba).
function bordeTerreno(r, ter, bbox, res) {
  const meshes = (r.meshes || []).filter(esSuperficie), n = r.n, C = r.C, T = r.T, nx = ter.nx;
  const tz = (x, y) => { const fi = (x - bbox.minx) / res, fj = (y - bbox.miny) / res, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j, k = j * nx + i;
    if (i < 0 || j < 0 || i >= nx - 1 || j >= ter.ny - 1 || !ter.need[k] || !ter.need[k + 1] || !ter.need[k + nx] || !ter.need[k + nx + 1]) return null;
    const H = ter.H, a = H[k], b = H[k + 1], c = H[k + 1 + nx], d = H[k + nx]; return u >= w ? a + (b - a) * u + (c - b) * w : a + (c - d) * u + (d - a) * w; };
  const tris = [], GT = new Map();
  for (const m of meshes) for (const f of m.f) { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]]; if (!a || !b || !c) continue; const A = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(A) < 1e-8) continue;
    const k = tris.length; tris.push([a, b, c, A]); for (let i = Math.floor(Math.min(a[0], b[0], c[0])); i <= Math.floor(Math.max(a[0], b[0], c[0])); i++) for (let j = Math.floor(Math.min(a[1], b[1], c[1])); j <= Math.floor(Math.max(a[1], b[1], c[1])); j++) { const q = i + ',' + j; let L = GT.get(q); if (!L) GT.set(q, L = []); L.push(k); } }
  const tapado = (x, y) => (GT.get(Math.floor(x) + ',' + Math.floor(y)) || []).some(k => { const [a, b, c, A] = tris[k];
    const w1 = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / A, w2 = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / A; return w1 >= -1e-6 && w2 >= -1e-6 && 1 - w1 - w2 >= -1e-6; });
  const ext = new Map();
  for (const m of meshes) { if (!m.ri || m.road) continue; m.v.forEach((v, k) => { let i = m.ri[k]; if (i == null) return; i = Math.round(i); if (!(i >= 2 && i < n - 2)) return;
    const s = (v[0] - C[i][0]) * -T[i][1] + (v[1] - C[i][1]) * T[i][0], key = i * 2 + (s > 0 ? 1 : 0), o = ext.get(key); if (!o || Math.abs(s) > Math.abs(o[0])) ext.set(key, [s, v, i]); }); }
  const dzs = []; let tapados = 0, peor = null;
  for (const [, [s, v, i]] of ext) { const sg = Math.sign(s) || 1, x = v[0] - T[i][1] * 0.3 * sg, y = v[1] + T[i][0] * 0.3 * sg;
    if (tapado(x, y)) { tapados++; continue; } const z = tz(x, y); if (z == null) continue; const dz = z - v[2]; dzs.push(dz); if (!peor || dz < peor[0]) peor = [+dz.toFixed(3), +r.dist[i].toFixed(0), sg > 0 ? 'izq' : 'der']; }
  dzs.sort((a, b) => a - b); const q = p => (dzs.length ? +dzs[Math.floor(p * (dzs.length - 1))].toFixed(3) : null);
  return { bordes: dzs.length, tapadosPorOtroTramo: tapados, terrenoMenosBordeMin: q(0), terrenoMenosBordeMed: q(0.5), separados5cm: dzs.filter(d => d < -0.05).length, separados20cm: dzs.filter(d => d < -0.2).length, peor };
}

// --- Integridad de mallas y del eje (auditoría 14/12/2026). Todo en Node, sin tocar la ruta.
//  * índices fuera de rango (no enteros, < 0 o ≥ cantidad de vértices) y aristas usadas por más de 2 caras (no variedad)
//  * bordes abiertos inesperados DENTRO de una malla: aristas usadas por 1 cara que forman un lazo que no es el borde de la
//    malla (agujero: por componente conexa el lazo más largo es el borde; en un anillo cerrado, también el segundo si mide
//    > 50 % del primero) o que coinciden en posición con otra arista abierta de la misma malla (costura sin soldar; si los UV
//    difieren es una costura de textura a propósito y se cuenta aparte)
//  * vértices duplicados (misma posición a 0,1 mm en la misma malla, mismo UV), caras duplicadas (mismos índices o mismas
//    posiciones) y mallas duplicadas (mismo nombre, o misma geometría: vértices a 1 mm + caras)
//  * superficies coplanares superpuestas con DISTINTO material entre mallas visibles que no son calcomanía (sin blend,
//    DECAL_, LINES_, physOnly ni piedras): el centro de un triángulo cae dentro de otro de otra malla, con separación
//    vertical < 2 mm y normales paralelas → z-fighting. Con el mismo material se informa aparte (métrica).
//  * precisión: coordenada máxima (> 1e5 m = defecto), error al pasar a float32 (> 1 mm) y saltos del eje (paso entre
//    estaciones > 3 × la mediana o `dist` que no coincide con la distancia en planta)
//  * segmentos cortos: pasos del eje < 5 cm (sin contar el cierre) y aristas de malla < 1 mm en caras no degeneradas
//  * cambios de pendiente bruscos: quiebre de la rasante en el eje (diferencia de pendiente entre pasos seguidos, con
//    cuerda ≥ 0,4 m) > QUIEBRE_MAX. Las ediciones puntuales (bache, lomo, salto, guardaganado) lo hacen a propósito:
//    se informan con el km y quien usa el validador decide.
const QUIEBRE_MAX = 0.15;
const esCalco = m => !!(m.blend || m.physOnly || esPiedra(m) || /^(DECAL_|LINES_)/.test(m.name || ''));
function integridad(r, opc = {}) {
  const meshes = r.meshes || [], out = { indicesFueraRango: 0, aristasNoVariedad: 0, bordesAbiertosInesperados: 0, agujeros: 0, bordesAbiertosEjemplo: null,
    costurasSinSoldar: 0, costurasUV: 0, verticesDuplicados: 0, carasDuplicadas: 0, mallasNombreRepetido: 0, mallasGeometriaRepetida: 0, mallasRepetidasEjemplo: null,
    zfightDistintoMat: 0, zfightTaludPartido: 0, zfightPorPar: {}, zfightEjemplo: null, zfightMismoMat: 0, coordMax: 0, coordGrandes: 0, errorFloat32Max: 0,
    saltosEje: 0, saltoEjeEjemplo: null, pasosCortosEje: 0, aristasCortas: 0, quiebreMax: 0, quiebreMaxEn: null, quiebresBruscos: 0, quiebresEn: [] };
  const q4 = x => Math.round(x * 1e4), clave = v => q4(v[0]) + ',' + q4(v[1]) + ',' + q4(v[2]);
  const nombres = new Map(), geos = new Map();
  meshes.forEach((m, mi) => {
    if (!m.v || !m.f) return; const nv = m.v.length;
    nombres.set(m.name, (nombres.get(m.name) || 0) + 1);
    // precisión
    for (const v of m.v) for (let k = 0; k < 3; k++) { const x = v[k]; if (!Number.isFinite(x)) continue; const a = Math.abs(x);
      if (a > out.coordMax) out.coordMax = a; if (a > 1e5) out.coordGrandes++; const e = Math.abs(Math.fround(x) - x); if (e > out.errorFloat32Max) out.errorFloat32Max = e; }
    // vértices duplicados (misma posición y mismo UV)
    const K = m.v.map(clave), vk = new Set(), pv = new Map(), can = K.map((k, i) => { const j = pv.get(k); if (j != null) return j; pv.set(k, i); return i; }); m.v.forEach((v, k) => { const key = K[k] + (m.uv && m.uv[k] ? ',' + q4(m.uv[k][0]) + ',' + q4(m.uv[k][1]) : ''); if (vk.has(key)) out.verticesDuplicados++; else vk.add(key); });
    // caras: índices, duplicadas, aristas
    const fk = new Set(), ar = new Map(); let h1 = nv | 0, h2 = (nv * 7919) | 0; const mez = x => { h1 = Math.imul(h1 ^ x, 0x01000193); h2 = Math.imul(h2 + x, 0x5bd1e995) ^ (h2 >>> 13); };
    for (const f of m.f) {
      if (!f || f.length !== 3 || f.some(i => !Number.isInteger(i) || i < 0 || i >= nv)) { out.indicesFueraRango++; continue; }
      // misma terna de vértices (por índice o por posición: `can` = primer vértice en esa posición)
      if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) { let x = can[f[0]], y = can[f[1]], z = can[f[2]], t;
        if (x > y) { t = x; x = y; y = t; } if (y > z) { t = y; y = z; z = t; } if (x > y) { t = x; x = y; y = t; }
        const sk = (x * nv + y) * nv + z; if (fk.has(sk)) out.carasDuplicadas++; else fk.add(sk); }
      if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) continue;
      const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]];
      const A2 = Math.hypot((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      for (let k = 0; k < 3; k++) { const p = f[k], q = f[(k + 1) % 3], key = p < q ? p * 4194304 + q : q * 4194304 + p; ar.set(key, (ar.get(key) || 0) + 1);
        if (A2 / 2 >= 1e-6) { const P = m.v[p], Q = m.v[q]; if (Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) < 1e-3) out.aristasCortas++; } }
    }
    // geometría para mallas repetidas (vértices a 1 mm + caras)
    for (const v of m.v) { mez(Math.round(v[0] * 1e3) | 0); mez(Math.round(v[1] * 1e3) | 0); mez(Math.round(v[2] * 1e3) | 0); }
    for (const f of m.f) if (f) { mez(-1); for (const i of f) mez(i | 0); }
    const geo = nv + ':' + m.f.length + ':' + (h1 >>> 0) + ':' + (h2 >>> 0);
    if (m.f.length) { const g = geos.get(geo); if (g) { out.mallasGeometriaRepetida++; if (!out.mallasRepetidasEjemplo) out.mallasRepetidasEjemplo = [g, m.name]; } else geos.set(geo, m.name); }
    // bordes abiertos: lazos de aristas con 1 cara, por componente conexa de la malla
    const bord = []; for (const [key, c] of ar) { if (c > 2) out.aristasNoVariedad++; if (c === 1) bord.push([Math.floor(key / 4194304), key % 4194304]); }
    if (!bord.length) return;
    const uf = new Int32Array(nv).map((_, i) => i), fnd = i => { while (uf[i] !== i) i = uf[i] = uf[uf[i]]; return i; }, uni = (a, b) => { a = fnd(a); b = fnd(b); if (a !== b) uf[a] = b; };
    for (const f of m.f) if (f && f.length === 3 && f.every(i => Number.isInteger(i) && i >= 0 && i < nv)) { uni(f[0], f[1]); uni(f[1], f[2]); }
    const comp = bord.map(([p]) => fnd(p));
    const ub = new Map(), fb = i => { let x = i; while (ub.has(x) && ub.get(x) !== x) x = ub.get(x); let y = i; while (y !== x) { const z = ub.get(y); ub.set(y, x); y = z; } return x; };
    for (const [p, q] of bord) { if (!ub.has(p)) ub.set(p, p); if (!ub.has(q)) ub.set(q, q); const a = fb(p), b = fb(q); if (a !== b) ub.set(a, b); }
    const lazos = new Map(); bord.forEach(([p, q], k) => { const L = fb(p); let o = lazos.get(L); if (!o) lazos.set(L, o = { comp: comp[k], largo: 0, aristas: [] });
      const P = m.v[p], Q = m.v[q]; o.largo += Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]); o.aristas.push([p, q]); });
    const porComp = new Map(); for (const o of lazos.values()) { let a = porComp.get(o.comp); if (!a) porComp.set(o.comp, a = []); a.push(o); }
    const inesperadas = new Set();
    // Euler por componente: χ = V − A + C = 2 − lazos (superficie abierta sin asas). Un agujero que toca el borde en un
    // vértice no forma un lazo aparte por vértices, pero sí baja χ.
    const eul = new Map(), ec = c => { let o = eul.get(c); if (!o) eul.set(c, o = { v: new Set(), a: 0, f: 0 }); return o; };
    for (const f of m.f) if (f && f.length === 3 && f.every(i => Number.isInteger(i) && i >= 0 && i < nv) && f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) { const o = ec(fnd(f[0])); o.f++; for (const i of f) o.v.add(i); }
    for (const [key, c] of ar) { const o = eul.get(fnd(Math.floor(key / 4194304))); if (o) o.a++; }
    for (const L of porComp.values()) { L.sort((a, b) => b.largo - a.largo);
      const anillo = L.length > 1 && L[1].largo > 0.5 * L[0].largo, o = eul.get(L[0].comp);
      const lazosTopo = o ? 2 - (o.v.size - o.a + o.f) : L.length, extra = lazosTopo - (anillo ? 2 : 1);
      L.forEach((o, k) => { if (k === 0 || (k === 1 && anillo)) return; for (const [p, q] of o.aristas) inesperadas.add(p + ',' + q); });
      if (extra > 0) { out.agujeros += extra; if (L.length - (anillo ? 2 : 1) < extra) for (const [p, q] of L[0].aristas.slice(0, 3 * extra)) inesperadas.add(p + ',' + q); } }
    // costuras sin soldar: arista abierta que coincide (a 0,1 mm) con otra arista abierta de la misma malla
    const pos = new Map(); bord.forEach(([p, q], k) => { const a = K[p], b = K[q], key = a < b ? a + '|' + b : b + '|' + a; let l = pos.get(key); if (!l) pos.set(key, l = []); l.push(k); });
    for (const l of pos.values()) if (l.length > 1) for (const k of l) { const [p, q] = bord[k];
      const uvOtro = l.some(j => j !== k && bord[j].some(i => m.uv && m.uv[i] && [p, q].some(x => K[x] === K[i] && (q4(m.uv[x][0]) !== q4(m.uv[i][0]) || q4(m.uv[x][1]) !== q4(m.uv[i][1])))));
      if (uvOtro) out.costurasUV++; else { out.costurasSinSoldar++; inesperadas.add(p + ',' + q); } }
    out.bordesAbiertosInesperados += inesperadas.size;
    if (inesperadas.size && !out.bordesAbiertosEjemplo) { const [p] = [...inesperadas][0].split(',').map(Number); out.bordesAbiertosEjemplo = [m.name, m.v[p].map(x => +x.toFixed(2))]; }
  });
  for (const c of nombres.values()) if (c > 1) out.mallasNombreRepetido += c - 1;
  if (out.mallasNombreRepetido && !out.mallasRepetidasEjemplo) out.mallasRepetidasEjemplo = [...nombres].filter(([, c]) => c > 1)[0];
  out.coordMax = +out.coordMax.toFixed(1); out.errorFloat32Max = +out.errorFloat32Max.toExponential(2);

  // z-fighting: triángulos visibles no calcomanía, casi horizontales o inclinados (|nz| > 0,2), en grilla de 1 m
  const vis = meshes.filter(m => m.v && m.f && !esCalco(m)), tri = [], G = new Map();
  vis.forEach((m, mi) => { for (const f of m.f) { if (!f || f.length !== 3 || f.some(i => !(i >= 0 && i < m.v.length))) continue; const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, L = Math.hypot(nx, ny, nz); if (!(L > 2e-6) || Math.abs(nz) / L < 0.2) continue;
    const k = tri.length; tri.push({ a, b, c, A: nz, n: [nx / L, ny / L, nz / L], mi, mat: m.mat, ri: m.ri ? +m.ri[f[0]].toFixed(1) : null });
    for (let i = Math.floor(Math.min(a[0], b[0], c[0])); i <= Math.floor(Math.max(a[0], b[0], c[0])); i++) for (let j = Math.floor(Math.min(a[1], b[1], c[1])); j <= Math.floor(Math.max(a[1], b[1], c[1])); j++) { const q = i + ',' + j; let l = G.get(q); if (!l) G.set(q, l = []); l.push(k); } } });
  const EPS = 1e-3, base = nm => String(nm || '').replace(/^\d+/, '');
  for (const t of tri) { const x = (t.a[0] + t.b[0] + t.c[0]) / 3, y = (t.a[1] + t.b[1] + t.c[1]) / 3, z = (t.a[2] + t.b[2] + t.c[2]) / 3;
    let mismo = false, distinto = null, cruce = 0;
    for (const k of G.get(Math.floor(x) + ',' + Math.floor(y)) || []) { const u = tri[k]; if (u.mi === t.mi) continue;
      const { a, b, c, A } = u, w1 = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / A, w2 = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / A, w3 = 1 - w1 - w2;
      if (w1 < EPS || w2 < EPS || w3 < EPS) continue;
      const zu = w1 * a[2] + w2 * b[2] + w3 * c[2]; if (Math.abs(zu - z) >= 0.002) continue;
      // coplanar de verdad: los 3 vértices a < 2 mm del plano del otro (si no, son dos superficies que se cruzan)
      const zp = p => a[2] - (u.n[0] * (p[0] - a[0]) + u.n[1] * (p[1] - a[1])) / u.n[2]; if ([t.a, t.b, t.c].some(p => Math.abs(p[2] - zp(p)) >= 0.002)) { cruce++; continue; }
      if (t.n[0] * u.n[0] + t.n[1] * u.n[1] + t.n[2] * u.n[2] < 0.99) continue;
      if (u.mat === t.mat) mismo = true; else distinto = u; }
    if (distinto) { const par = [t.mat, distinto.mat].sort().join('/');
      // talud partido (core.js, `lowU`/`highU`: la parte alta arranca una columna antes del límite) → mismas mallas `<n>KEY`
      if (base(vis[t.mi].name) === base(vis[distinto.mi].name)) { out.zfightTaludPartido++; continue; }
      out.zfightDistintoMat++; out.zfightPorPar[par] = (out.zfightPorPar[par] || 0) + 1;
      if (!out.zfightEjemplo) out.zfightEjemplo = [vis[t.mi].name, vis[distinto.mi].name, +x.toFixed(2), +y.toFixed(2), t.ri, distinto.ri]; }
    else if (mismo) out.zfightMismoMat++; }

  // eje: saltos, pasos cortos y quiebres de rasante
  const C = r.C, n = r.n, dist = r.dist; if (C && n > 2) {
    const ds = []; for (let i = 0; i + 1 < n; i++) ds.push(Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]));
    const med = [...ds].sort((a, b) => a - b)[Math.floor(ds.length / 2)];
    ds.forEach((d, i) => { const dd = dist ? Math.abs((dist[i + 1] - dist[i]) - d) : 0;
      if (d > 3 * med || dd > 0.05 * Math.max(med, d) + 0.01) { out.saltosEje++; if (!out.saltoEjeEjemplo) out.saltoEjeEjemplo = [i, +d.toFixed(3), +(dist ? dist[i + 1] - dist[i] : d).toFixed(3)]; }
      if (d < 0.05 && !(r.closed && i === n - 2)) out.pasosCortosEje++; });
    if (r.surfH) { // rasante en el eje, en pasos de ≥ 0,4 m (evita dividir por pasos mínimos)
      const P = []; let last = -1; for (let i = 0; i < n; i++) { const d = dist ? dist[i] : i; if (last < 0 || d - dist[last] >= 0.4 || i === n - 1) { P.push([d, r.surfH(i, 0), i]); last = i; } }
      for (let k = 1; k + 1 < P.length; k++) { const g1 = (P[k][1] - P[k - 1][1]) / (P[k][0] - P[k - 1][0]), g2 = (P[k + 1][1] - P[k][1]) / (P[k + 1][0] - P[k][0]), dg = Math.abs(g2 - g1);
        if (!Number.isFinite(dg)) continue; if (dg > out.quiebreMax) { out.quiebreMax = dg; out.quiebreMaxEn = +P[k][0].toFixed(1); }
        if (dg > QUIEBRE_MAX) { out.quiebresBruscos++; if (out.quiebresEn.length < 8) out.quiebresEn.push(+P[k][0].toFixed(1)); } }
      out.quiebreMax = +out.quiebreMax.toFixed(4);
    }
  }
  return out;
}

// Defectos que el validador marca (la severidad la decide quien lo usa)
function defectos(M) {
  const d = [];
  if (M.verticesNoFinitos || M.normalesNoFinitas) d.push('NO_FINITO');
  if (M.carasDegeneradas) d.push('DEGENERADAS');
  if (M.carasInvertidas) d.push('INVERTIDAS');
  if (M.solapeEncima) d.push('SOLAPE');
  if (M.ejeAutointersecciones) d.push('EJE_SE_CRUZA');
  if (M.calzadasSePisan) d.push('CALZADAS_SE_PISAN');
  if (M.rajasBorde) d.push('RAJA');
  if (M.huecos) d.push('HUECO');
  if (M.indicesFueraRango) d.push('INDICE_FUERA_RANGO');
  if (M.bordesAbiertosInesperados || M.agujeros) d.push('BORDE_ABIERTO');
  if (M.verticesDuplicados || M.carasDuplicadas) d.push('DUPLICADOS');
  if (M.mallasNombreRepetido || M.mallasGeometriaRepetida) d.push('MALLA_REPETIDA');
  if (M.zfightDistintoMat) d.push('ZFIGHT');
  if (M.coordGrandes || M.saltosEje) d.push('PRECISION');
  if (M.pasosCortosEje) d.push('PASO_CORTO');
  return d;
}

function cargarCore(src) {
  const p = src || require('path').join(__dirname, '..', 'src');
  globalThis.RODADAS = require(p + '/rodadas.js'); return require(p + '/core.js');
}

function correr(Core, esc, opc) { const t = Date.now(); const r = Core.buildRoute(esc.args); const msBuild = Date.now() - t; const M = validar(r, esc.pts, opc); M.msBuild = msBuild; return M; }

// terreno de Core.buildTerrain alrededor del escenario (mismas opciones que la app: borde según la altura real, 1,5·res plano)
async function terrenoDe(Core, esc, r, res = 4, margen = 60) {
  globalThis.performance = globalThis.performance || require('perf_hooks').performance;
  const xs = r.C.map(p => p[0]), ys = r.C.map(p => p[1]), bbox = { minx: Math.min(...xs) - margen, maxx: Math.max(...xs) + margen, miny: Math.min(...ys) - margen, maxy: Math.max(...ys) + margen };
  const ter = await Core.buildTerrain({ bbox, res, margin: margen, segs: r.segs, height: esc.args.height, heightS: esc.args.height, flat: res * 1.5, blend: Math.max(12, res * 3), depth: 0.15, edgeFix: true });
  return bordeTerreno(r, ter, bbox, res);
}

module.exports = { validar, defectos, cargarCore, correr, UP_MATS, costuras, integridad, QUIEBRE_MAX, bordeTerreno, terrenoDe };

// Tabla markdown (una fila por escenario) para RESULTADOS_VALIDADOR_GEOMETRICO.md
function tablaMd(filas) {
  const f = x => (x == null ? '—' : typeof x === 'number' ? String(x).replace('.', ',') : x), o = x => Object.entries(x || {}).map(([k, v]) => k + ' ' + v).join(', ') || '0';
  const L = ['| escenario | parámetros | R geo / 1/Kmax (m) | desvío eje (m) | sep. mín. tramos (m) | invertidas (por mat) | solape: dentro / encima / dz máx (m) | degen. | no finitos | defectos |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const { e, M } of filas) {
    const p = e.tipo === 'aleatorio' ? `W ${e.params.width}, sep ${e.params.gap.join('/')}, Rt ${e.params.Rt.join('/')}, ladera ${e.params.pendLat}` + (e.params.edits.length ? ', ' + e.params.edits[0].kind : '') : Object.entries(e.params).map(([k, v]) => (k === 'edits' ? v.map(x => x.kind === 'surface' ? `${x.key} ${x.d0}–${x.d1} m` : `${x.kind} ${x.d != null ? x.d : x.d0} m`).join(', ') : k === 'cresta' ? `cresta ${v.h} m` : `${k} ${v}`)).join(', ');
    const d = defectos(M), con = e.conocido ? Object.keys(e.conocido) : null;
    L.push(`| ${e.id} | ${p} | ${f(M.RminGeo)} / ${f(M.RminK)} | ${f(M.desvioEje)} | ${f(M.gapMinNoContiguo)} | ${M.carasInvertidas} (${o(M.invertidasPorMat)}) | ${M.solapeDentro} / ${M.solapeEncima} / ${f(M.solapeDzMax)} | ${M.carasDegeneradas} | ${M.verticesNoFinitos + M.normalesNoFinitas} | ${d.map(x => (con && con.includes(x) ? x + ' (conocido ' + e.conocido[x] + ')' : x)).join(', ') || 'limpio'} |`);
  }
  return L.join('\n');
}

module.exports.tablaMd = tablaMd;

// Tabla de integridad (auditoría 14/12/2026): una fila por escenario
function tablaIntegridadMd(filas) {
  const f = x => (x == null ? '—' : typeof x === 'number' ? String(x).replace('.', ',') : x);
  const L = ['| escenario | índices fuera | bordes abiertos / agujeros / costuras sin soldar (UV) | vért. / caras dup. | mallas repetidas | z-fight distinto mat (talud partido) / mismo mat | coord. máx (m) / err. float32 | saltos / pasos cortos eje | quiebre máx (en m) / > 15 % | defectos |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const { e, M } of filas) { const d = defectos(M).filter(x => ['INDICE_FUERA_RANGO', 'BORDE_ABIERTO', 'DUPLICADOS', 'MALLA_REPETIDA', 'ZFIGHT', 'PRECISION', 'PASO_CORTO'].includes(x));
    L.push(`| ${e.id} | ${M.indicesFueraRango} | ${M.bordesAbiertosInesperados} / ${M.agujeros} / ${M.costurasSinSoldar} (${M.costurasUV}) | ${M.verticesDuplicados} / ${M.carasDuplicadas} | ${M.mallasNombreRepetido + M.mallasGeometriaRepetida} | ${M.zfightDistintoMat} (${M.zfightTaludPartido}) / ${M.zfightMismoMat} | ${f(M.coordMax)} / ${M.errorFloat32Max.toExponential(1)} | ${M.saltosEje} / ${M.pasosCortosEje} | ${f(M.quiebreMax)} (${f(M.quiebreMaxEn)}) / ${M.quiebresBruscos} | ${d.join(', ') || 'limpio'} |`); }
  return L.join('\n');
}
module.exports.tablaIntegridadMd = tablaIntegridadMd;

if (require.main === module) {
  const arg = (k, def) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : def; };
  const S = +arg('--semillas', 50), md = process.argv.includes('--md');
  const E = require('../tests/escenarios/construir.js'), Core = cargarCore();
  const filas = [];
  for (const e of E.escenarios()) filas.push({ e, M: correr(Core, e) });
  for (let s = 1; s <= S; s++) { const e = E.aleatorio(s); filas.push({ e, M: correr(Core, e) }); }
  if (md) { console.log(tablaMd(filas)); console.log('\n' + tablaIntegridadMd(filas)); }
  else console.log(JSON.stringify(filas.map(({ e, M }) => ({ id: e.id, conocido: e.conocido, params: e.params, defectos: defectos(M), ...M })), null, 1));
  // --terreno: separación entre el borde exterior de los costados y el terreno (Core.buildTerrain, grilla de 4 m), solo escenarios
  if (process.argv.includes('--terreno')) (async () => { for (const e of E.escenarios()) { const T = await terrenoDe(Core, e, Core.buildRoute(e.args)); console.log(e.id, JSON.stringify(T)); } })();
}
