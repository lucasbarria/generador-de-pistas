// Harness headless del perfil de costado de core.js (sin juego ni pantalla).
// Uso: node harness_cuneta.js <dir_copia> <salida.json>
//   <dir_copia> = copia de solo lectura con src/core.js y config/parametros_fisicos.json
// No modifica ningún archivo fuente: carga core.js en un contexto vm con stubs mínimos.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = process.argv[2] || '/tmp/cun', OUT = process.argv[3] || '/tmp/cun/resultados.json';
const src = fs.readFileSync(path.join(ROOT, 'src/core.js'), 'utf8');
const PHYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/parametros_fisicos.json'), 'utf8'));
const ctx = { module: { exports: {} }, performance, setTimeout, console, Math, Float32Array, Map };
vm.createContext(ctx); vm.runInContext(src, ctx, { filename: 'core.js' });
const Core = ctx.module.exports;

// ---- réplica de PHYSG (app.js:3908) para armar routeArgs como lo hace app.js:4628 ----
const ent = k => (PHYS.geometria && PHYS.geometria[k]) || (PHYS.costados && PHYS.costados[k]) || {};
const on = k => ent(k).activo !== false, kk = k => on(k) ? (isFinite(+ent(k).intensidad) ? +ent(k).intensidad : 1) : 0;
const v = (k, f, d) => isFinite(+ent(k)[f]) ? +ent(k)[f] : d;
const ditchP = { k: kk('cunetas'), bmin: v('cunetas', 'profundidad_bosque_min_m', 0.38), bext: v('cunetas', 'profundidad_bosque_extra_m', 0.22),
  cmin: v('cunetas', 'profundidad_campo_min_m', 0.16), cext: v('cunetas', 'profundidad_campo_extra_m', 0.12) };

// ---- ruta sintética ~2 km: recta, curva R150 90°, recta, S de R80, recta, curva R60 ----
function makeRoute() {
  const P = []; let x = 0, y = 0, hd = 0; const ds = 1;
  const seg = (L, R) => { for (let s = 0; s < L; s += ds) { if (R) hd += ds / R; x += Math.cos(hd) * ds; y += Math.sin(hd) * ds; P.push([x, y]); } };
  P.push([0, 0]);
  seg(500, 0); seg(150 * Math.PI / 2, 150); seg(300, 0); seg(80 * Math.PI / 2.5, -80); seg(80 * Math.PI / 2.5, 80);
  seg(350, 0); seg(60 * Math.PI / 3, -60); seg(350, 0);
  return P;
}
const PTS = makeRoute();
// terreno: inclinación general + ladera lateral en un tramo + lomas y un bajo cerca del camino
const g = (x, y, cx, cy, s, a) => a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
const height = (x, y) => 100 + 0.012 * x
  + 0.22 * y * Math.max(0, Math.min(1, (x - 150) / 60)) * Math.max(0, Math.min(1, (480 - x) / 60))   // ladera: sube a la izquierda (y+)
  + g(x, y, 520, 160, 35, 6) + g(x, y, 700, 480, 40, -4) + g(x, y, 900, 430, 30, 5) + g(x, y, 200, -40, 25, -3);
// cobertura mezclada a lo largo
const forestAt = d => d < 450 ? 0.85 : d < 1050 ? 0.1 : d < 1550 ? 0.75 : 0.2;
const humAt = d => d < 1050 && d >= 450 ? 0.55 : 0.3;

function build(cfg, seed) {
  const vc = ent('variantes_cuneta');
  const o = { pts: PTS, closed: false, width: 7, hSmooth: 40, height, ditch: cfg.ditch, terrRes: 4,
    humAt, forestAt, ditchP, accesses: [], procAccess: true, profileOnly: true,
    cun5: cfg.cun5 && on('cunetas_v5') ? ent('cunetas_v5') : null,
    // K2 punto 2: variantes de cuneta (costados.variantes_cuneta) con los pesos del bioma,
    // igual que app.js las pone dentro de o.bordes
    bordes: cfg.bordes && on('bordes_rio_grande') ? { ...ent('bordes_rio_grande'), seed,
      variantes: vc && Object.keys(vc).length ? { ...vc, bioma: cfg.bioma || 'rio_grande' } : null } : null,
    tal: on('taludes') ? { ...ent('taludes'), k: kk('taludes'), fp: () => 0 } : null };
  return Core.buildRoute(o);
}

// ---------- métricas de un perfil (polilínea e,h relativa al borde de calzada) ----------
const deg = r => Math.atan(r) * 180 / Math.PI;
function interp(P, x) { if (x <= P[0][0]) return P[0][1]; for (let k = 1; k < P.length; k++) if (x <= P[k][0]) { const t = (x - P[k - 1][0]) / (P[k][0] - P[k - 1][0]); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } return P[P.length - 1][1]; }
function maxSlopeWin(P, base, x0, x1) { let m = 0, at = 0; for (let x = x0; x + base <= x1 + 1e-9; x += 0.01) { const a = Math.abs(deg((interp(P, x + base) - interp(P, x)) / base)); if (a > m) { m = a; at = x; } } return [m, at]; }
function steepRuns(P, lim) { // tramos contiguos de la polilínea con ángulo > lim; devuelve el más alto
  let best = { h: 0, ang: 0, e: null }, cur = null;
  for (let k = 1; k < P.length; k++) { const dx = P[k][0] - P[k - 1][0], dh = P[k][1] - P[k - 1][1], a = Math.abs(deg(dh / Math.max(1e-9, dx)));
    if (a > lim) { if (!cur) cur = { h: 0, ang: 0, e: P[k - 1][0] }; cur.h += Math.abs(dh); cur.ang = Math.max(cur.ang, a); if (cur.h > best.h) best = { ...cur }; } else cur = null; }
  return best;
}
function analyze(Pabs, kind) {
  const e0 = Pabs[0][1], P = Pabs.map(p => [p[0], p[1] - e0]);
  const xEnd = P[P.length - 1][0];
  const [s05, s05at] = maxSlopeWin(P, 0.5, 0, xEnd), [s02] = maxSlopeWin(P, 0.2, 0, xEnd);
  const st60 = steepRuns(P, 60);
  const segOf = e => { for (let k = 1; k < P.length; k++) if (e <= P[k][0]) return k; return P.length - 1; };
  const r = { kind, xEnd, maxSlope05: s05, maxSlope05_e: s05at, maxSlope05_seg: segOf(s05at + 0.25), maxSlope02: s02, steep60_h: st60.h, steep60_ang: st60.ang, steep60_seg: st60.e == null ? null : segOf(st60.e + 1e-6) };
  // zona de cuneta: entre el borde y la cresta (o el pie exterior si no hay cordón)
  let iCrest = -1, hC = -1e9;
  if (kind === 'A' || kind === 'C') { const xMax = P[4][0] + 2.2; for (let k = 4; k < P.length; k++) { if (P[k][0] > xMax) break; if (P[k][1] > hC) { hC = P[k][1]; iCrest = k; } } }
  const zEnd = iCrest > 0 ? P[iCrest][0] : (kind === 'B' || kind === 'C5') ? P[5][0] : kind === 'AUTO' ? P[5][0] : Math.min(xEnd, 3);
  let bot = 0, eb = 0; for (let x = 0; x <= zEnd; x += 0.01) { const h = interp(P, x); if (h < bot) { bot = h; eb = x; } }
  r.depth = -bot; r.bot_e = eb;
  // ancho del fondo casi plano (h < fondo + 0.02) y radio por ajuste de parábola en ±0.3 m alrededor del fondo
  let w = 0; for (let x = Math.max(0, eb - 2); x <= Math.min(zEnd, eb + 2); x += 0.01) if (interp(P, x) < bot + 0.02) w += 0.01;
  r.flatW = w;
  let sx2 = 0, sy = 0, sx4 = 0, sx2y = 0, nn = 0; for (let x = eb - 0.3; x <= eb + 0.3; x += 0.01) { if (x < 0 || x > xEnd) continue; const u = x - eb, h = interp(P, x) - bot; sx2 += u * u; sx4 += u ** 4; sx2y += u * u * h; nn++; }
  const a = sx4 > 0 ? sx2y / sx4 : 0; r.botRadius = a > 1e-6 ? 1 / (2 * a) : 99;
  // V: fondo de un solo vértice (sin tramo plano ≥0.1 m) con caras a los dos lados > 8°
  const sl = (x0, x1) => Math.abs(deg((interp(P, x1) - interp(P, x0)) / (x1 - x0)));
  r.isV = r.depth > 0.03 && w < 0.1 && sl(Math.max(0, eb - 0.25), eb) > 8 && sl(eb, eb + 0.25) > 8;
  r.innerWall05 = maxSlopeWin(P, 0.5, 0, Math.max(0.5, eb))[0]; // pared interior de la cuneta (borde → fondo)
  let foot = null, out = null;
  if (iCrest > 0) {
    r.crestH = hC; r.crestOverBot = hC - bot; r.crest_e = P[iCrest][0];
    foot = (() => { let bi = 3; for (let k = 3; k <= iCrest; k++) if (P[k][1] < P[bi][1]) bi = k; return P[bi]; })();
    const crL = P[Math.max(0, iCrest - 1)], crR = P[Math.min(P.length - 1, iCrest + 1)];
    const iOut = (() => { let bi = Math.min(P.length - 1, iCrest + 2); for (let k = iCrest + 2; k < P.length - 1; k++) if (P[k][1] < P[bi][1]) bi = k; return bi; })();
    out = P[iOut];
    r.innerFace = deg((crL[1] - foot[1]) / (crL[0] - foot[0]));
    r.outerFace = deg((crR[1] - out[1]) / (out[0] - crR[0]));
    // ventana de 0,5 m cuyo punto medio cae sobre la cara (la cara interior mide ~0,4 m de largo)
    r.innerFace05 = maxSlopeWin(P, 0.5, Math.max(0, foot[0] - 0.25), Math.max(foot[0] + 0.5, crL[0] + 0.25))[0];
    const xMidOut = (P[iCrest][0] + out[0]) / 2; r.outerFace05 = maxSlopeWin(P, 0.5, Math.max(0, xMidOut - 0.25), Math.min(xEnd, xMidOut + 0.25))[0];
    r.footJoin = deg(Math.abs(P[9][1] - P[8][1]) / (P[9][0] - P[8][0])); // k8→k9: pie exterior fundido con el terreno
    r.baseW = out[0] - foot[0]; r.campo = out[1];
  }
  if (kind === 'B' || kind === 'C5') { r.wallH = P[7 - (kind === 'C5' ? 2 : 0)][1] - bot; }
  // Tarea K2 punto 5: quiebre maximo de pendiente entre segmentos de 0.25 m (zona del monticulo)
  r.moundX0 = foot ? foot[0] : null;
  // punto 5: el quiebre se mide SOLO en el monticulo: desde el pie del cordon (P[5],
  // el primer punto del mound) hasta el pie exterior; el salto fijo borde->fondo
  // (P[3]->P[4], pared interior de la cuneta) es parte de la cuneta, no del cordon.
  const bx0 = (iCrest > 0 && P.length > 12) ? P[Math.min(5, P.length - 3)][0] : (foot ? foot[0] : 0);
  const bx1 = out ? out[0] : xEnd;
  let brk = 0;
  for (let x = bx0; x + 0.5 <= bx1 + 1e-9; x += 0.25) {
    const a1 = deg((interp(P, Math.min(x + 0.25, bx1)) - interp(P, x)) / Math.max(1e-6, Math.min(0.25, bx1 - x)));
    const a2 = deg((interp(P, Math.min(x + 0.5, bx1)) - interp(P, Math.min(x + 0.25, bx1))) / Math.max(1e-6, Math.min(0.25, bx1 - x - 0.25)));
    brk = Math.max(brk, Math.abs(a2 - a1));
  }
  r.break25 = brk;
  return r;
}

const CONFIGS = [
  { id: 'rio_grande_ABCD', desc: 'preset ripio_rio_grande: perfil_F + variantes K2 (bioma rio_grande: A 35 / A_cortado 15 / B_honda 10 / B_suave 15 / C 10 / D 15, tramos 20-150 m)', ditch: 'auto', bordes: true, cun5: true, bioma: 'rio_grande' },
  { id: 'parque_nacional_ABCD', desc: 'perfil_F + variantes K2 con pesos parque_nacional (A 35 / A_cortado 15 / B_honda 0 / B_suave 25 / C 0 / D 25): ejerce B_suave sin B_honda ni C', ditch: 'auto', bordes: true, cun5: true, bioma: 'parque_nacional' },
  { id: 'pn_cunetas_v5', desc: 'otro preset (bordes off), cunetas auto, cunetas_v5 activo (default del JSON) -> rama C5', ditch: 'auto', bordes: false, cun5: true },
  { id: 'pn_auto_organica', desc: 'otro preset, cunetas auto, cunetas_v5 apagado -> rama orgánica que usa autoD / geometria.cunetas', ditch: 'auto', bordes: false, cun5: false },
];
const SEEDS = [1, 7, 42];
const results = { generado: new Date().toISOString(), ruta_m: 0, ditchP, configs: {} };
for (const cfg of CONFIGS) {
  const seeds = cfg.bordes ? SEEDS : [1];
  const rows = [];
  for (const seed of seeds) {
    const R = build(cfg, seed); results.ruta_m = R.total;
    for (let i = 1; i < R.n - 1; i++) {
      for (const [si, sd] of [[0, 1], [1, -1]]) {
        const p = R.SP[i][si];
        let kind, wt = null, mix = false;
        if (cfg.bordes && p.Dd > 0.02) { wt = R.pesos[si][i]; const dom = R.tipos[si][i]; kind = dom; mix = wt[dom] <= 0.99; }
        else if (p.Dd > 0.02 && cfg.cun5) kind = 'C5'; else if (p.Dd > 0.02) kind = 'AUTO'; else kind = 'NONE';
        const vis = p.pts.slice(0, p.pts.length - 1); // sin el faldón que va debajo del terreno
        const m = analyze(vis.map(q => [q[0], q[1]]), kind); m.mix = mix;
        m.seed = seed; m.d = R.dist[i]; m.side = sd > 0 ? 'L' : 'R'; m.Dd = p.Dd; m.cf = R.CF[si][i]; m.ckh = p.ckh;
        if (wt && R.variantes) { m.vari = R.variantes[si][i]; m.frac = R.fracciones ? R.fracciones[si][i] : null; }
        m.forest = forestAt(R.dist[i]); m.slope = p.sl; m.E = p.E; if (wt) m.w = wt;
        m.pts = vis.map(q => [+q[0].toFixed(3), +(q[1] - vis[0][1]).toFixed(3)]);
        rows.push(m);
      }
    }
  }
  results.configs[cfg.id] = { desc: cfg.desc, seeds, rows };
}
fs.writeFileSync(OUT, JSON.stringify(results));
console.log('ok', OUT, Object.entries(results.configs).map(([k, c]) => k + ':' + c.rows.length).join(' '), 'ruta', results.ruta_m.toFixed(0), 'm');
