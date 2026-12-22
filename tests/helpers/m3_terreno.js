'use strict';
// M3-ALT-C (15/12/2026): escenario SINTÉTICO para la fase C (terreno separado del camino: corte, terraplén, ladera).
// Camino recto de 800 m sobre el eje x (y = 0, izquierda = +y). El terreno (DEM sintético, «height») tiene tramos con forma conocida
// y la rasante del camino sale de «roadH» (como el GPS): así el camino puede ir por debajo (corte) o por encima (terraplén) del terreno.
//   0–150 m llano · 150–300 m corte (terreno +6 m a los dos lados) · 300–450 m terraplén (terreno −6 m) · 450–600 m ladera (30 % de
//   pendiente transversal, sube a la izquierda) · 600–800 m desnivel chico (+1 m a los dos lados: por debajo del ruido de la capa).
// Transiciones de 30 m (smoothstep). No es geografía real.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..', '..');
const ss = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const ventana = (x, a, b, tr = 30) => ss((x - a + tr / 2) / tr) * (1 - ss((x - b + tr / 2) / tr));
// distancia lateral al eje a partir de la cual el terreno toma el desnivel del tramo (la «trinchera» o el «terraplén» tienen 12 m de ancho)
const lado = y => ss((Math.abs(y) - 6) / 8);
function terreno(x, y) {
  return 0.004 * x
    + 6 * ventana(x, 150, 300) * lado(y)
    - 6 * ventana(x, 300, 450) * lado(y)
    + 0.3 * y * ventana(x, 450, 600)
    + 1 * ventana(x, 600, 800) * lado(y);
}
const rasante = x => 0.004 * x; // el camino no sigue el relieve local (como un GPS sobre un camino con cortes y terraplenes)
const PHYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'parametros_fisicos.json'), 'utf8'));
function args(extra = {}) {
  const pts = []; for (let d = 0; d <= 800; d += 20) pts.push([d, 0]);
  return { pts, closed: false, width: 7, hSmooth: 40, height: terreno, ditch: 'auto', procAccess: false,
    bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 },
    surfaceAt: d => (d >= 520 && d < 560 ? 'MUD' : 'GRAVEL'), rutAt: d => (d >= 525 && d < 555 ? { D: 0.12, tw: 0.78, rw: 0.23 } : null), ...extra };
}
function terrenoOpts(res, extra = {}) {
  return { bbox: { minx: -20, miny: -70, maxx: 820, maxy: 70 }, res: 2, margin: 60, segs: res.segs, height: terreno, heightS: terreno, edgeFix: true,
    flat: 3, blend: 12, depth: 0.15, surfAt: () => null, ...extra };
}
const hashF = a => crypto.createHash('sha256').update(Buffer.from(Float64Array.from(a).buffer)).digest('hex');
function hashMallas(meshes) {
  const h = crypto.createHash('sha256');
  for (const m of meshes) { h.update(m.name + '|' + m.mat + '|' + (m.physOnly ? 1 : 0) + '\n'); h.update(JSON.stringify(m.v)); h.update(JSON.stringify(m.uv)); h.update(JSON.stringify(m.f)); }
  return h.digest('hex');
}
// altura del terreno generado (grilla de buildTerrain) en (x, y), por vecino más cercano de la grilla
function hTer(ter, o, x, y) { const i = Math.round((x - o.bbox.minx) / o.res), j = Math.round((y - o.bbox.miny) / o.res); return ter.H[j * ter.nx + i]; }
module.exports = { terreno, rasante, args, terrenoOpts, hashF, hashMallas, hTer, PHYS, ss };
