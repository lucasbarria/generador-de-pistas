'use strict';
// M3-HUE (15/12/2026): arma en Node el bloque RUTS REAL de src/entorno.js (huellones al azar + a mano) y un camino sintético de
// 3 km con Core.buildRoute (huellones automáticos, uno a mano y un tramo de barro con las rodadas del perfil «barro").
// Lo usan tests/huellones_editor_m3.test.js y la captura de la línea base (52e904e, antes de tocar el código).
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');

function hashU(a, b, s) { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); } // = src/app.js

// evalúa «const RUTS = {...};» de entorno.js con los globales que usa (S, RELIEF, PHOTOMAT, HUE)
function ruts(ctx, src) {
  const L = (src || fs.readFileSync(path.join(ROOT, 'src', 'entorno.js'), 'utf8')).split('\n');
  const a = L.findIndex(l => l.startsWith('const RUTS = {')), b = L.findIndex((l, i) => i > a && /^};\s*$/.test(l));
  if (a < 0 || b < 0) throw new Error('no se encontró RUTS en entorno.js');
  const f = new Function('S', 'RELIEF', 'PHOTOMAT', 'HUE', 'hashU', L.slice(a, b + 1).join('\n') + '\nreturn RUTS;');
  return f(ctx.S, ctx.RELIEF, ctx.PHOTOMAT, ctx.HUE, hashU);
}

const PTS = (() => { const P = []; for (let d = 0; d <= 3000; d += 50) P.push([d, 60 * Math.sin(d / 180)]); return P; })();
// reliefAt de referencia = la fórmula de RELIEF.at (app.js) para las rodadas, con «Roderas» prendido (k = 1) y tránsito Tr = 1,
// igual que en 52e904e: z += RODADAS.current.dz(d, s, true, vis) · (vis ? fK : min(1, fK))
function reliefViejo(R) { return (d, s, hw, c) => { let z = 0.03 * Math.sin(d * 1.3) * Math.cos(s * 2); const k = 1, Tr = 1, vis = !!(c && c.vis);
  if (k && R.current) { const fK = k * (0.6 + 0.4 * Math.min(1.5, Tr)); z += R.current.dz(d, s, true, vis) * (vis ? fK : Math.min(1, fK)); } return z; }; }
// camino de 3 km: barro (MUD) de 1200 a 1800 m (barroProf: «Barro profundo», 1 = recomendado); rutAt = la función que se pase (RUTS.at); reliefAt = la que se pase
function camino(Core, { rutAt, reliefAt, barro = true, barroProf = 1, barroDeepK } = {}) {
  const o = { pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt, rutAt,
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 }, barroProf, barroRampa: 8, ...(barroDeepK ? { barroDeepK } : {}) };
  if (barro) o.surfaceAt = d => (d >= 1200 && d < 1800 ? 'MUD' : 'GRAVEL');
  return Core.buildRoute(o);
}
module.exports = { ruts, hashU, camino, reliefViejo, PTS, ROOT };
