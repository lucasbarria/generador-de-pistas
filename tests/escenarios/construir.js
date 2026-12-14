'use strict';
// PROC-09: construye los argumentos de Core.buildRoute a partir de las definiciones de escenarios.json
// (y genera trazados aleatorios con semilla para el barrido de PROC-08). Todo es determinista.
const DEF = require('./escenarios.json');

// PRNG con semilla (mulberry32): mismo número de semilla → mismo trazado
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Horquilla igual a la que midió la auditoría (/tmp/audit_geo/hair.js): tramos rectos de 200 m a y = 0 y a y = 2R
function horquilla(R) {
  const P = []; for (let d = -200; d <= 0; d += 20) P.push([d, 0]);
  for (let a = 1; a < 12; a++) { const t = -Math.PI / 2 + Math.PI * a / 12; P.push([R * Math.cos(t), R + R * Math.sin(t)]); }
  for (let d = 0; d >= -200; d -= 20) P.push([d, 2 * R]); return P;
}

const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// Vuelta "bulbo": dos tramos paralelos separados `gap` (entre ejes) unidos por una vuelta de radio Rt >= gap/2.
// Si Rt > gap/2 cada tramo se abre hacia afuera en los últimos 2,5·Rt m antes de la vuelta (caracol típico de montaña).
// x0 = donde arranca el tramo de ida, xe = x de la vuelta, y0 = y del tramo de ida, dir = +1 (la vuelta queda en +x) o -1,
// lado = +1 (el tramo de vuelta queda en y0 + gap) o -1. Puntos cada ~4 m.
function vuelta(P, { x0, xe, y0, gap, Rt, dir, lado }) {
  Rt = Math.max(Rt, gap / 2); const off = Rt - gap / 2, Ltr = Math.min(2.5 * Rt, Math.abs(xe - x0) * 0.8), yc = y0 + lado * gap / 2;
  const L = Math.abs(xe - x0), N = Math.max(2, Math.round(L / 4));
  for (let k = 0; k <= N; k++) { const x = x0 + dir * L * k / N, u = 1 - Math.abs(xe - x) / Ltr; P.push([x, y0 - lado * off * ss(u)]); }
  const M = Math.max(6, Math.round(Math.PI * Rt / 3));
  for (let k = 1; k < M; k++) { const t = -Math.PI / 2 + Math.PI * k / M; P.push([xe + dir * Rt * Math.cos(t), yc + lado * Rt * Math.sin(t)]); }
  for (let k = N; k >= 0; k--) { const x = x0 + dir * L * k / N, u = 1 - Math.abs(xe - x) / Ltr; P.push([x, y0 + lado * gap + lado * off * ss(u)]); }
  return P;
}

// GEO-07: réplica de saltoGeo / saltoAt (src/app.js): loma por defecto (sin forma) y formas opcionales 'rampa', 'meseta'
// y 'progresiva'. geo06_ediciones_puntuales.test.js comprueba que coincide con el fuente real.
const SALTO_KMAX = 0.035, SALTO_FORMAS = ['rampa', 'meseta', 'progresiva'];
function saltoGeo(e) {
  const prog = e.forma === 'progresiva';
  const h = Math.max(0, +e.h || 0), len0 = Math.max(1, +e.len || 24);
  let sLip = e.lip != null ? Math.max(0, +e.lip / 100) : 3 * h / len0; sLip = Math.max(sLip, 1.5 * h / len0);
  const len = Math.max(0.5, Math.min(len0, 3 * h / Math.max(1e-6, sLip)));
  const q5 = (L, sL) => { const a1 = -sL * L; return [a1, -10 * h - 6 * a1, 15 * h + 8 * a1, -6 * h - 3 * a1]; };
  const kRec = prog ? (L, sL) => { const [, a3, a4, a5] = q5(L, sL); let m = 0; for (let k = 0; k <= 40; k++) { const u = k / 40; m = Math.max(m, Math.abs(6 * a3 * u + 12 * a4 * u * u + 20 * a5 * u * u * u)); } return m / (L * L); }
    : (L, sL) => Math.max(Math.abs(-6 * h + 4 * sL * L), Math.abs(6 * h - 2 * sL * L)) / (L * L);
  const sMax = prog ? 1.5 : 3;
  const sRec = L => { const v = e.rec != null ? Math.abs(+e.rec) / 100 : 1.5 * h / L; return prog ? Math.max(0, Math.min(sMax * h / L, v)) : Math.max(1.5 * h / L, Math.min(3 * h / L, v)); };
  let land = Math.max(0.5, e.land != null ? +e.land : len0 * 0.3), sL = sRec(land);
  for (let k = 0; k < 200 && h > 0 && kRec(land, sL) > SALTO_KMAX; k++) { land *= 1.05; sL = sRec(land); }
  const top = e.forma === 'meseta' ? Math.max(0, e.top != null ? +e.top : len0 / 4) : 0;
  return { h, len, sLip, land, sL, top, prog, q: prog ? q5(land, sL) : null };
}
function saltoAt(e, g, x) {
  if (!g) { const land = e.land != null ? e.land : e.len * 0.3;
    if (x <= 0 && x > -e.len) return e.h * ss(1 + x / e.len); if (x > 0 && x < land) return e.h * ss(1 - x / land); return 0; }
  if (x <= 0 && x > -g.len) { const t = 1 + x / g.len; return g.h * t * t * (3 - 2 * t) + g.sLip * g.len * t * t * (t - 1); }
  if (x > 0 && x <= g.top) return g.h;
  const xr = x - g.top;
  if (xr > 0 && xr < g.land) { const u = xr / g.land;
    if (g.prog) { const [a1, a3, a4, a5] = g.q; return g.h + u * (a1 + u * u * (a3 + u * (a4 + u * a5))); }
    return g.h * (2 * u * u * u - 3 * u * u + 1) - g.sL * g.land * u * (u - 1) * (u - 1); }
  return 0;
}

// Réplica mínima de editFns (src/app.js) para bump / pothole / jump / cattle / surface / section (con offsetBreaks, GEO-06).
// app.js depende del estado global S y no se puede cargar en Node: ver el hook propuesto en RESULTADOS_VALIDADOR_GEOMETRICO.md.
function editFns(edits, base = 'GRAVEL') {
  const bell = (x, half) => (Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half)));
  const inSec = (d, e) => d >= e.d0 && d <= e.d1;
  const JG = new Map(edits.filter(e => e.kind === 'jump').map(e => [e, SALTO_FORMAS.includes(e.forma) ? saltoGeo(e) : null])), brk = [];
  const viejo = e => e.muestreo === 'estaciones'; // GEO-06: edición de un proyecto guardado antes de la malla fina
  for (const e of edits) { if (viejo(e)) continue;
    if (e.kind === 'cattle') { const half = (e.len || 2.6) / 2; for (const x of [-half - 0.6, -half, half, half + 0.6]) brk.push(e.d + x); }
    else if (e.kind === 'jump' && JG.get(e)) { const g = JG.get(e); for (const x of [-g.len, 0, ...(g.top > 0 ? [g.top] : []), g.top + g.land]) brk.push(e.d + x); }
  }
  const offset = (d, soloFino) => { let s = 0;
      for (const e of edits) { if (soloFino && viejo(e)) continue;
        if (e.kind === 'bump') s += e.h * bell(d - e.d, e.len / 2);
        else if (e.kind === 'pothole') s -= e.h * bell(d - e.d, e.len / 2);
        else if (e.kind === 'jump') s += saltoAt(e, JG.get(e), d - e.d);
        else if (e.kind === 'cattle') { const x = Math.abs(d - e.d), half = (e.len || 2.6) / 2; if (x < half + 0.6) s -= (e.h != null ? e.h : 0.08) * Math.min(1, (half + 0.6 - x) / 0.6); }
      }
      return s; };
  const out = {
    offsetBreaks: brk,
    offsetAt: d => offset(d, false),
    ...(edits.some(viejo) ? { offsetFinoAt: d => offset(d, true) } : {}),
    surfaceAt: d => { for (let i = edits.length - 1; i >= 0; i--) { const e = edits[i]; if (e.kind === 'surface' && inSec(d, e)) return e.key; } return base; },
  };
  if (edits.some(e => e.kind === 'section')) out.sectionAt = (d, sd) => { let r = null;
    for (const e of edits) { if (e.kind !== 'section' || (e.side === 'L' && sd < 0) || (e.side === 'R' && sd > 0)) continue;
      const x = d < e.d0 ? e.d0 - d : d > e.d1 ? d - e.d1 : 0; if (x >= 6) continue;
      r = { t: ss(1 - x / 6), ditch: e.ditch ?? null, wf: e.wf ?? null, berm: e.berm ?? null, talud: e.talud ?? null, alto: null, eros: null, suav: null }; }
    return r; };
  return out;
}

function argsBase(extra) {
  const c = DEF.comunes;
  return { closed: false, width: c.width, hSmooth: c.hSmooth, ditch: c.ditch, procAccess: c.procAccess, stones: c.stones, reliefAt: () => 0, surfaceAt: () => 'GRAVEL', ...extra };
}

// Devuelve { id, pts, args, conocido } listo para Core.buildRoute(args)
function construir(e) {
  const p = e.params || {}, h0 = DEF.comunes.h0;
  let pts, extra = {};
  if (e.tipo === 'horquilla') { pts = horquilla(p.R); extra.height = () => h0; }
  else if (e.tipo === 'zigzag') { pts = vuelta([], { x0: -200, xe: 0, y0: 0, gap: p.gap, Rt: p.Rvuelta, dir: 1, lado: 1 }); const g = p.pendLat || 0; extra.height = (x, y) => h0 + g * y; }
  else if (e.tipo === 'recta') {
    pts = []; for (let d = 0; d <= p.largo; d += 50) pts.push([d, 0]);
    const cr = p.cresta; extra.height = cr ? x => h0 + cr.h * Math.exp(-((x - cr.d) ** 2) / (2 * cr.sigma ** 2)) : () => h0;
    if (p.edits) Object.assign(extra, editFns(p.edits));
  } else throw new Error('tipo de escenario desconocido: ' + e.tipo);
  if (p.width) extra.width = p.width;
  return { id: e.id, tipo: e.tipo, params: p, pts, args: argsBase({ pts, ...extra }), conocido: e.conocido || {}, desvioEjeMax: e.desvioEjeMax };
}

const escenarios = () => DEF.escenarios.map(construir);

// PROC-08: trazado de montaña aleatorio con semilla. Serpentina de 2–3 vueltas (3–4 tramos paralelos entre x = 0 y x = L)
// con radio de vuelta 5–40 m, separación entre ejes 10–40 m (y ≥ ancho + 2 m), ancho 3–12 m, ondulación lateral 0–6 m y pendientes de
// terreno; la mitad de las semillas lleva una edición de perfil (lomo, bache o salto) cerca del inicio.
// Cada vuelta k (radio Rt >= gap/2) abre sus dos tramos hacia afuera off_k = Rt − gap/2 en los últimos Ltr m.
function aleatorio(seed) {
  const rnd = prng(seed * 9973 + 17), U = (a, b) => a + (b - a) * rnd(), r2 = x => +x.toFixed(2);
  const V = 2 + Math.floor(rnd() * 2), width = r2(U(3, 12)), pendLat = +U(0, 0.3).toFixed(3), pendLon = +U(-0.08, 0.08).toFixed(3);
  const L = +U(120, 220).toFixed(1), lam = +U(40, 100).toFixed(1), fase = U(0, 6.28);
  const gap = [], off = [], Rt = [], Ltr = [], yL = [0];
  // Fase 3: la separación entre ejes nunca baja de ancho + 2 m. Antes salía 10–40 m sin mirar el ancho y las semillas 28 y 49
  // (ancho 11,5 / 11,8 m con 10,4 / 11,05 m entre ejes) traían calzadas que se pisaban: trazado de entrada imposible, no un
  // defecto de buildRoute (el validador lo marca como CALZADAS_SE_PISAN; ver geo_fase3_costuras.test.js). Cambian 27, 28 y 49.
  for (let k = 0; k < V; k++) { const g = U(10, 40); gap.push(r2(Math.max(g, width + 2))); off.push(Math.max(0, U(5, 40) - gap[k] / 2)); }
  // la ondulación no puede juntar dos calzadas vecinas: queda ≥ ancho + 2 m entre ejes
  const amp = r2(Math.max(0, Math.min(U(0, 6), (Math.min(...gap) - width - 2) / 2)));
  // la vuelta k acerca los tramos k−1/k y k+1/k+2 en su extremo (junto con la vuelta k±2): el eje de entrada nunca se cruza
  for (let j = 0; j < V; j++) { const a = j > 0 ? off[j - 1] : 0, b = j + 1 < V ? off[j + 1] : 0, lim = Math.max(0, gap[j] - width - 2 - 2 * amp);
    if (a + b > lim) { const f = lim / (a + b); if (j > 0) off[j - 1] *= f; if (j + 1 < V) off[j + 1] *= f; } }
  for (let k = 0; k < V; k++) { off[k] = r2(off[k]); Rt.push(r2(gap[k] / 2 + off[k])); Ltr.push(Math.min(2.5 * Rt[k], 0.45 * L)); yL.push(yL[k] + gap[k]); }
  const P = [], N = Math.round(L / 4);
  for (let k = 0; k <= V; k++) {
    const dir = k % 2 ? -1 : 1, xs = dir > 0 ? 0 : L, xe = dir > 0 ? L : 0;
    for (let j = (k ? 1 : 0); j <= N; j++) {
      const x = xs + dir * L * j / N; let y = yL[k] + amp * Math.sin(x / lam * 2 * Math.PI + fase + 1.3 * k) * ss(Math.min(1, Math.abs(x - xs) / 30, Math.abs(x - xe) / 30));
      if (k < V) y -= off[k] * ss(1 - Math.abs(xe - x) / Ltr[k]); // abre hacia afuera antes de la vuelta k
      if (k > 0) y += off[k - 1] * ss(1 - Math.abs(xs - x) / Ltr[k - 1]); // y después de la vuelta k−1
      P.push([x, y]);
    }
    if (k < V) { const yc = (yL[k] + yL[k + 1]) / 2, M = Math.max(6, Math.round(Math.PI * Rt[k] / 3));
      for (let j = 1; j < M; j++) { const t = -Math.PI / 2 + Math.PI * j / M; P.push([xe + dir * Rt[k] * Math.cos(t), yc + Rt[k] * Math.sin(t)]); } }
  }
  const edits = rnd() < 0.5 ? [{ kind: ['bump', 'pothole', 'jump'][Math.floor(rnd() * 3)], d: r2(U(30, 60)), h: r2(U(0.2, 1.0)), len: +U(6, 24).toFixed(1) }] : [];
  const args = argsBase({ pts: P, width, height: (x, y) => 100 + pendLat * y + pendLon * x, ...(edits.length ? editFns(edits) : {}) });
  return { id: 'semilla_' + seed, tipo: 'aleatorio', params: { seed, width, pendLat, pendLon, L, amp, lam, gap, Rt, edits }, pts: P, args, conocido: null };
}

module.exports = { DEF, prng, horquilla, vuelta, editFns, saltoGeo, construir, escenarios, aleatorio };
