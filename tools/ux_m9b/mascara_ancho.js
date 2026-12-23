// UX M9-B: cuánto de la calzada (y de las huellas) ocupa cada parte de la máscara del piso según el ancho. node tools/ux_m9b/mascara_ancho.js
'use strict';
const path = require('path'), R = path.join(__dirname, '..', '..'), RG = require(path.join(R, 'src', 'rgmask.js')), PHYS = require(path.join(R, 'config', 'parametros_fisicos.json'));
RG.load(PHYS.mascaras); if (PHYS.pisos) RG.loadFloors(PHYS.pisos); RG.setFloors('ripio', [], []);
const cls = m => m.bank > 0.4 ? 'banco' : m.trk > 0.4 ? 'huella' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'suelto' : 'firme';
const curva = on => { const N = 1002, F = v => new Float32Array(N).fill(v), I = v => new Int8Array(N).fill(v); RG.setCurves(on ? { B: F(0.8), BS: I(1), CUT: F(1), CS: I(-1), shift: 0.35, ancho: 1.6 } : null); };
const T = [];
for (const [w, ang] of [[7, false], [4, false], [4, true]]) for (const c of [false, true]) { RG.angosto = ang; curva(c); const n = {}, h = { n: 0, cordon: 0, huella: 0, suelto: 0 }; let t = 0;
  for (let d = 0.25; d < 1000; d += 0.7) for (let s = -w / 2 + 0.05; s < w / 2; s += 0.1) { const m = RG.at(d, s, w / 2), k = cls(m); n[k] = (n[k] || 0) + 1; t++; const x = Math.abs(s - (c ? -0.35 : 0)); if (x > 0.6 && x < 1.1) { h.n++; h.cordon += m.windrow > 0.4 ? 1 : 0; h.huella += k === 'huella' ? 1 : 0; h.suelto += k === 'suelto' || k === 'banco' ? 1 : 0; } }
  const p = v => +(100 * (v || 0) / t).toFixed(1), q = v => +(100 * v / h.n).toFixed(1);
  T.push({ ancho: w, medidas: ang ? 'proporcionadas (nuevo)' : 'de 7 m (antes)', zona: c ? 'curva' : 'recta', huella: p(n.huella), firme: p(n.firme), suelto: p(n.suelto), banco: p(n.banco), 'rueda: en huella': q(h.huella), 'rueda: en suelto': q(h.suelto), 'rueda: cordón': q(h.cordon) }); }
console.table(T);
