'use strict';
// GEO-11 + PROC-08: validador geométrico PURO sobre el resultado de Core.buildRoute (no toca src/).
// Mide, por escenario: caras invertidas (normal z < 0 en superficies que miran arriba), normales/vértices no finitos,
// caras degeneradas, desvío del eje contra el trazado de entrada (GEO-03), solape entre tramos no contiguos
// (vértices de costado dentro de la calzada de otro tramo y por encima de ella: GEO-02), autointersección del eje,
// separación mínima entre tramos no contiguos y radio geométrico mínimo del eje contra el costado (GEO-01).
//
// Uso como módulo: const { validar } = require('./geo_validador'); validar(r, ptsEntrada) → métricas.
// CLI: node tools/geo_validador.js [--semillas 50] [--md salida.md]   (corre escenarios.json + el barrido de semillas)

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
  M.ms = Date.now() - t0;
  return M;
}

// Defectos que el validador marca (la severidad la decide quien lo usa)
function defectos(M) {
  const d = [];
  if (M.verticesNoFinitos || M.normalesNoFinitas) d.push('NO_FINITO');
  if (M.carasDegeneradas) d.push('DEGENERADAS');
  if (M.carasInvertidas) d.push('INVERTIDAS');
  if (M.solapeEncima) d.push('SOLAPE');
  if (M.ejeAutointersecciones) d.push('EJE_SE_CRUZA');
  return d;
}

function cargarCore(src) {
  const p = src || require('path').join(__dirname, '..', 'src');
  globalThis.RODADAS = require(p + '/rodadas.js'); return require(p + '/core.js');
}

function correr(Core, esc) { const t = Date.now(); const r = Core.buildRoute(esc.args); const msBuild = Date.now() - t; const M = validar(r, esc.pts); M.msBuild = msBuild; return M; }

module.exports = { validar, defectos, cargarCore, correr, UP_MATS };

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

if (require.main === module) {
  const arg = (k, def) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : def; };
  const S = +arg('--semillas', 50), md = process.argv.includes('--md');
  const E = require('../tests/escenarios/construir.js'), Core = cargarCore();
  const filas = [];
  for (const e of E.escenarios()) filas.push({ e, M: correr(Core, e) });
  for (let s = 1; s <= S; s++) { const e = E.aleatorio(s); filas.push({ e, M: correr(Core, e) }); }
  if (md) console.log(tablaMd(filas));
  else console.log(JSON.stringify(filas.map(({ e, M }) => ({ id: e.id, conocido: e.conocido, params: e.params, defectos: defectos(M), ...M })), null, 1));
}
