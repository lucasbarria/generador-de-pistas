'use strict';
// M3-FX (15/12/2026): camino sintético con barro, cunetas, huellas y pozos para los tests de efectos de agua (P2–P4).
const path = require('node:path');
const crypto = require('node:crypto');
const SRC = path.join(__dirname, '..', '..', 'src') + path.sep;
function ruta({ barro = true } = {}) {
  globalThis.RODADAS = require(SRC + 'rodadas.js'); const Core = require(SRC + 'core.js');
  const PTS = []; for (let d = 0; d <= 600; d += 50) PTS.push([d, 30 * Math.sin(d / 150)]);
  const reliefAt = (d, s) => { let z = 0.02 * Math.sin(d * 0.9) * Math.cos(s * 2) + 0.03 * Math.sin(d * 0.31); if (globalThis.RODADAS.current) z += globalThis.RODADAS.current.dz(d, s, true); return z; };
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x + 0.3 * Math.sin(x / 40), ditch: 'both', procAccess: false, reliefAt,
    surfaceAt: d => (barro && d >= 200 && d < 320 ? 'MUD' : 'GRAVEL'), rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });
}
// corre aguaMeshes con el clima pedido (DOM mínimo) y pozos sintéticos
function agua(aguaMeshes, r, clima = 'lluvia', extra = {}) {
  const prev = [globalThis.document, globalThis.TEX, globalThis.RELIEF];
  const V = { agua_clima: clima, ...extra };
  globalThis.document = { getElementById: id => (id in V ? (typeof V[id] === 'boolean' ? { checked: V[id], value: 'on' } : { value: String(V[id]) }) : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
  globalThis.TEX = { puddle: {}, puddle_barro: {} };
  globalThis.RELIEF = { POZOS: [80, 140, 400, 470, 520].map((d, k) => ({ d, s: k % 2 ? 1.2 : -1.1, r: 0.6, el: 1.4, rot: 0.3 * k })) };
  try { return aguaMeshes({}, r); } finally { [globalThis.document, globalThis.TEX, globalThis.RELIEF] = prev; }
}
function hashMallas(meshes) { const h = crypto.createHash('sha256'); for (const m of meshes) { h.update(m.name + '|' + m.mat + '\n'); h.update(JSON.stringify(m.v)); h.update(JSON.stringify(m.uv)); h.update(JSON.stringify(m.f)); } return h.digest('hex'); }
module.exports = { ruta, agua, hashMallas, SRC };
