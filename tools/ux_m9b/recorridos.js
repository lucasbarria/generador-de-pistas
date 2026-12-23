// UX M9-B: recorridos SINTÉTICOS para medir ancho y peralte (no son caminos reales). Cada uno: puntos cada 4 m desde tramos [largo m, radio m]
// (radio > 0 = izquierda, < 0 = derecha, 0 = recta). `zonas(nombre)` devuelve los límites de cada tramo.
'use strict';
const PLANOS = {
  izquierda: [[200, 0], [110, 70], [200, 0]],
  derecha: [[200, 0], [110, -70], [200, 0]],
  enlazadas: [[150, 0], [90, 60], [80, -60], [90, 60], [150, 0]],
  recta_curva: [[260, 0], [140, 180], [260, 0]],
  horquilla: [[200, 0], [Math.PI * 14, 14], [200, 0]],
  recta: [[500, 0]],
  // pista de prueba corta (~1,2 km) con todo: recta, izquierda, derecha, enlazadas, curva abierta y horquilla
  muestrario: [[160, 0], [70, 55], [90, 0], [75, -55], [80, 0], [55, 45], [55, -45], [55, 45], [110, 0], [120, -170], [70, 0], [Math.PI * 16, 16], [220, 0]],
};
function puntos(plano, paso = 4) { const P = [[0, 0]]; let x = 0, y = 0, a = 0; const h = 0.1; let ac = 0;
  for (const [L, R] of plano) for (let d = 0; d < L - 1e-9; d += h) { a += R ? h / R : 0; x += Math.cos(a) * h; y += Math.sin(a) * h; ac += h; if (ac >= paso - 1e-9) { P.push([x, y]); ac = 0; } }
  return P; }
const zonas = n => { let d = 0; return PLANOS[n].map(([L, R]) => { const q = { d0: d, d1: d + L, R }; d += L; return q; }); };
// medidas sobre la MALLA de la calzada (vértices con ri/rs): por fila de estación entera, el ancho entre los dos bordes y la pendiente transversal
function filas(r) { const F = new Map();
  for (const m of r.meshes) { if (!m.road || !m.ri || m.physStones) continue;
    for (let k = 0; k < m.v.length; k++) { const i = m.ri[k]; if (Math.abs(i - Math.round(i)) > 1e-9) continue; let f = F.get(i); if (!f) F.set(i, f = { i, a: null, b: null, sa: Infinity, sb: -Infinity }); const s = m.rs[k]; if (s < f.sa) { f.sa = s; f.a = m.v[k]; } if (s > f.sb) { f.sb = s; f.b = m.v[k]; } } }
  return [...F.values()].sort((p, q) => p.i - q.i).map(f => { const w = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]); return { d: r.dist[f.i], i: f.i, ancho: w, grados: Math.atan((f.b[2] - f.a[2]) / w) * 180 / Math.PI, izq: f.b, der: f.a }; }); }
// proyecto (.pista.json) de puntos libres con uno de los recorridos, en la estepa al sur de Río Grande (lejos del Parque Nacional)
function proyectoDe(n, extra = {}) { const LA = -53.86, LO = -67.93, k = 111320, ll = puntos(PLANOS[n]).map(([x, y]) => [+(LA + y / k).toFixed(7), +(LO + x / (k * Math.cos(LA * Math.PI / 180))).toFixed(7)]);
  return { v: 1, app: 'generador-de-pistas', saved: '2026-12-22T00:00:00.000Z', mode: 'route', inputs: { tname: 'm9b_' + n, closed: false, mode: 'route', veg: true, density: '1', surface: 'gravel' }, pick: { path: ll.map(([a, b]) => 'f:' + a + ',' + b), steps: [0], virtual: [] }, wps: [], edits: [], gps: null, rect: null, spawn: null, side: [], placed: [], recon: null, view: [...ll[0], 15],
    estab_sintetico: { _: 'UX M9-B: recorrido SINTÉTICO (no es un camino real)', tipo: n, km: +(PLANOS[n].reduce((a, q) => a + q[0], 0) / 1000).toFixed(2), terreno: { amp: 6, onda: 500 } }, ...extra }; }
const NUEVO = { schema: 2, arquitectura: 2, semillaArboles: 1, ladosIndep: 1, patrones: 2, camino: 2, ediciones: 2 };
module.exports = { PLANOS, puntos, zonas, filas, proyectoDe, NUEVO };
// node tools/ux_m9b/recorridos.js muestrario pista.pista.json → proyecto para abrir en la app
if (require.main === module) { require('fs').writeFileSync(process.argv[3], JSON.stringify(proyectoDe(process.argv[2], NUEVO))); console.log(process.argv[3]); }
