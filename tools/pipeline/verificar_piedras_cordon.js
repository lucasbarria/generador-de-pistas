// Verificacion sin AC del punto 6 (piedras del cordon) — Tarea K2.
// Uso: node verificar_piedras_cordon.js <dir_copia> <salida.json> [densidad 0-3]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = process.argv[2] || 'C:/Users/Lucas/generador-de-pistas';
const OUT = process.argv[3] || 'C:/Users/Lucas/generador-de-pistas/docs/cuneta/verificacion/v2/piedras_cordon.json';
const DENS = +(process.argv[4] || 1.2);
const src = fs.readFileSync(path.join(ROOT, 'src/core.js'), 'utf8');
const PHYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/parametros_fisicos.json'), 'utf8'));
const ctx = { module: { exports: {} }, performance, setTimeout, console, Math, Float32Array, Map };
vm.createContext(ctx); vm.runInContext(src, ctx, { filename: 'core.js' });
const Core = ctx.module.exports;

const ent = k => (PHYS.geometria && PHYS.geometria[k]) || (PHYS.costados && PHYS.costados[k]) || {};
const on = k => ent(k).activo !== false;
const kk = k => on(k) ? (isFinite(+ent(k).intensidad) ? +ent(k).intensidad : 1) : 0;
const v = (k, f, d) => isFinite(+ent(k)[f]) ? +ent(k)[f] : d;
const ditchP = { k: kk('cunetas'), bmin: v('cunetas', 'profundidad_bosque_min_m', 0.05), bext: v('cunetas', 'profundidad_bosque_extra_m', 0.25),
  cmin: v('cunetas', 'profundidad_campo_min_m', 0.03), cext: v('cunetas', 'profundidad_campo_extra_m', 0.12) };

function makeRoute() {
  const P = []; let x = 0, y = 0, hd = 0; const ds = 1;
  const seg = (L, R) => { for (let s = 0; s < L; s += ds) { if (R) hd += ds / R; x += Math.cos(hd) * ds; y += Math.sin(hd) * ds; P.push([x, y]); } };
  P.push([0, 0]);
  seg(500, 0); seg(150 * Math.PI / 2, 150); seg(300, 0); seg(80 * Math.PI / 2.5, -80); seg(80 * Math.PI / 2.5, 80);
  seg(350, 0); seg(60 * Math.PI / 3, -60); seg(350, 0);
  return P;
}
const PTS = makeRoute();
const g = (x, y, cx, cy, s, a) => a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
const height = (x, y) => 100 + 0.012 * x + 0.22 * y * Math.max(0, Math.min(1, (x - 150) / 60)) * Math.max(0, Math.min(1, (480 - x) / 60))
  + g(x, y, 520, 160, 35, 6) + g(x, y, 700, 480, 40, -4) + g(x, y, 900, 430, 30, 5) + g(x, y, 200, -40, 25, -3);
const forestAt = d => d < 450 ? 0.85 : d < 1050 ? 0.1 : d < 1550 ? 0.75 : 0.2;
const humAt = d => d < 1050 && d >= 450 ? 0.55 : 0.3;

const o = { pts: PTS, closed: false, width: 7, hSmooth: 40, height, ditch: 'auto', terrRes: 4,
  humAt, forestAt, ditchP, accesses: [], procAccess: true, profileOnly: true,
  cun5: true,
  bordes: { ...PHYS.costados.bordes_rio_grande, seed: 7 },
  tal: on('taludes') ? { ...PHYS.costados.taludes, k: kk('taludes'), fp: () => 0 } : null,
  cordonCuts: false };
const R = Core.buildRoute(o);

const wallCounter = { n: 0, next: () => ++this.n }.next.bind({ n: 0 });
// wallCounter as function:
const wc = () => { wc.n = (wc.n || 0) + 1; return wc.n; };
console.log('ter keys:', Object.keys(R.ter));
const rk = Core.buildRocks({
  r: R, ter: R.ter, bbox: R.bbox, res: R.res, wallCounter: wc,
  densityAt: i => 1.0,
  seed: 7, cordonPiedras: DENS,
});
const inst = (R.bibInstancias || []).concat(rk.bibInstancias || []);

// conteo
const byTipo = {}, bySize = { small: 0, mid: 0, big: 0 }, byCollision = { col: 0, vis: 0 };
let sumTam = 0;
const bins = new Array(20).fill(0); // 100 m bins over 2000 m
for (const i of inst) {
  if (i.tipo && i.tipo.startsWith('P')) {
    byTipo[i.tipo] = (byTipo[i.tipo] || 0) + 1;
    const t = i.tam_m || 0.1;
    if (t < 0.10) bySize.small++; else if (t < 0.25) bySize.mid++; else bySize.big++;
    if (i.colision) byCollision.col++; else byCollision.vis++;
    sumTam += t;
    const bin = Math.min(19, Math.floor((i.dr || 0) / 10));
    bins[bin]++;
  }
}
const total = Object.values(byTipo).reduce((a, b) => a + b, 0);
const densMedia = total / 20; // por 100 m
const manchones = bins.map((c, i) => ({ bin_m: i * 100, count: c }));
const result = {
  densidad_slider: DENS,
  total_piedras: total,
  por_tipo: byTipo,
  por_tamano: bySize,
  colisionales_ge25cm: byCollision.col,
  solo_visuales: byCollision.vis,
  tam_medio_m: +(sumTam / Math.max(1, total)).toFixed(3),
  densidad_media_por_100m: +densMedia.toFixed(2),
  bins_por_100m: manchones,
  bins_cero: bins.filter(c => c === 0).length,
  bins_pico: Math.max(...bins),
  bibInst_total: inst.length,
  bibInst_piedras: total,
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log('OK', OUT);
console.log(JSON.stringify(result, null, 2));