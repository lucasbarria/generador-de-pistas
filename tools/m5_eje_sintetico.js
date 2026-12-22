// M5 (15/12/2026): recorrido SINTÉTICO de prueba para el benchmark de escalabilidad (PLAN_BENCHMARK §1). NO es un camino real:
// es una polilínea de 50,4 km con curvas suaves, en Tierra del Fuego al sur de Río Grande (estepa/ecotono; lejos de Parque
// Nacional). Los proyectos de prueba son PREFIJOS del mismo eje (el km 0–2,4 es el mismo terreno en todas las longitudes) o el final.
// Uso: node tools/m5_eje_sintetico.js --km 2.4 [--desde-km 48] [--nombre m5sint_02] [--sectores] [--densidad 1] --out <x.pista.json>
'use strict';
const fs = require('fs');

const TOTAL_M = 50400, PASO_M = 25, LAT0 = -53.86, LON0 = -67.93, RUMBO0 = 200; // rumbo en grados (0 = norte, 90 = este)
// eje: rumbo que cambia suave (curvas de radio ≥ ~250 m) y dos rectas largas
function eje() {
  const out = []; let lat = LAT0, lon = LON0;
  for (let d = 0; d <= TOTAL_M; d += PASO_M) {
    out.push([+lat.toFixed(7), +lon.toFixed(7)]);
    const recta = (d > 12000 && d < 13500) || (d > 33000 && d < 34500);
    const rumbo = (RUMBO0 + (recta ? 0 : 35 * Math.sin(d / 900) + 20 * Math.sin(d / 2300 + 1) + 12 * Math.sin(d / 410))) * Math.PI / 180;
    lat += Math.cos(rumbo) * PASO_M / 111320; lon += Math.sin(rumbo) * PASO_M / (111320 * Math.cos(lat * Math.PI / 180));
  }
  return out;
}
function proyecto({ km, desdeKm = 0, nombre, sectores = false, densidad = '1' }) {
  const E = eje(), i0 = Math.round(desdeKm * 1000 / PASO_M), i1 = Math.min(E.length - 1, i0 + Math.round(km * 1000 / PASO_M));
  const pts = E.slice(i0, i1 + 1);
  return { v: 1, app: 'generador-de-pistas', saved: '2026-12-15T00:00:00.000Z', mode: 'route',
    inputs: { tname: nombre, closed: false, withSrc: false, withRBR: false, invertSpawn: false, valOk: false, mode: 'route', veg: true, density: String(densidad), expSectores: !!sectores },
    pick: { path: pts.map(([a, b]) => 'f:' + a + ',' + b), steps: [], virtual: [] }, wps: [], edits: [], gps: null, rect: null, spawn: null, side: [], placed: [], recon: null,
    view: [pts[0][0], pts[0][1], 14],
    m5_sintetico: { _: 'M5: recorrido SINTÉTICO (no es un camino real), prefijo del eje m5sint_eje50. Ver docs/misiones/mision5_2026_12_15/IMPLEMENTADO_I1_I3.md.', desde_km: desdeKm, km } };
}
if (require.main === module) {
  const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  const km = +o.km || 2.4, P = proyecto({ km, desdeKm: +o['desde-km'] || 0, nombre: o.nombre || 'm5sint_' + String(km).replace('.', '_'), sectores: !!o.sectores, densidad: o.densidad || '1' });
  fs.writeFileSync(o.out, JSON.stringify(P)); console.log(o.out, P.pick.path.length, 'puntos');
}
module.exports = { eje, proyecto, TOTAL_M };
