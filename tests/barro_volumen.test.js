// 12/12 BARRO CON VOLUMEN (foto f104cbb4 de Lucas): surcos hondos con lomos irregulares. Visual y física separados:
// RODADAS.dz(d, s, sec, vis) y en core.js la piel visible OBJECTS_*BARRO_SURCO sobre la malla física invisible del MUD.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const R = globalThis.RODADAS;
const Core = require(path + 'core.js');

function ruta(L, W) { const n = Math.floor(L / 2) + 1, dist = [], K = [], Wa = []; for (let i = 0; i < n; i++) { dist.push(i * 2); K.push(0); Wa.push(W); } return { dist, K, W: Wa }; }

test('perfil barro: visual hondo (10–16 cm, labio 4–10 cm; 13/12 huellones como IMG_7140) y física (≤ 15 cm; 13/12 Lucas pidió que se noten)', () => {
  const P = R.PERFIL.barro;
  assert.ok(P.prof >= 0.10 && P.prof <= 0.18 && P.labio >= 0.04 && P.labio <= 0.10, `${P.prof} / ${P.labio}`);
  assert.ok(P.profFis <= 0.15 && P.profFis < P.prof && P.labioFis <= P.labio);
});

test('dz visual más hondo que el físico, ninguno pasa su perfil, irregular a lo largo y nada en los últimos 35 cm', () => {
  const g = ruta(600, 7), r = R.build({ ...g, seed: 5, perfilAt: () => 'barro' }), P = R.PERFIL.barro;
  let mnV = 0, mnF = 0, borde = 0; const lipV = [];
  for (let d = 20; d < 580; d += 0.5) for (let s = -3.5; s <= 3.5; s += 0.05) { const v = r.dz(d, s, false, true), f = r.dz(d, s, false, false);
    mnV = Math.min(mnV, v); mnF = Math.min(mnF, f); if (Math.abs(s) > 3.49 && (Math.abs(v) > 1e-9 || Math.abs(f) > 1e-9)) borde++; }
  assert.ok(mnV >= -P.prof - 1e-9 && mnF >= -P.profFis - 1e-9, `${mnV} ${mnF}`);
  assert.ok(mnV < mnF - 0.02, `visual ${mnV} vs física ${mnF}`); assert.equal(borde, 0);
  // labio de la principal (lado de afuera) a lo largo: varía (grumos/irregularidad) en lo visual, liso en lo físico
  const Pp = r.passes[0], at = (d, vis) => { const i = Math.floor(d / 2), s = Pp.c[i] + r.sepAt(Pp, i) / 2 + 0.46; return r.dz(d, s, true, vis); };
  for (let d = 100; d < 140; d += 0.25) lipV.push(at(d, true));
  const m = lipV.reduce((a, b) => a + b, 0) / lipV.length, sd = Math.sqrt(lipV.reduce((a, b) => a + (b - m) ** 2, 0) / lipV.length);
  assert.ok(sd > 0.15 * Math.abs(m), `labio visual parejo: media ${m}, desvío ${sd}`);
});

function rutaCore(conVis) { const PTS = []; for (let d = 0; d <= 500; d += 50) PTS.push([d, 25 * Math.sin(d / 140)]);
  const reliefAt = (d, s, hw, c) => { let z = 0.01 * Math.sin(d * 0.9) * Math.cos(s * 2); if (RODADAS.current) z += RODADAS.current.dz(d, s, true, conVis && !!(c && c.vis)); return z; };
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt, roadCols: 21,
    surfaceAt: d => (d >= 180 && d < 300 ? 'MUD' : 'GRAVEL'), rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } }); }
const fiDe = (r, d) => { let i = Math.min(r.n - 2, Math.max(0, Math.floor(d / 2))); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 2 && r.dist[i + 1] < d) i++; return i + (d - r.dist[i]) / ((r.dist[i + 1] - r.dist[i]) || 1); };

test('core: piel visible sin colisión sobre la malla física invisible del MUD; meshH = piel, meshHFis = física', () => {
  const r = rutaCore(true), piel = r.meshes.filter(m => m.pielBarro), fis = r.meshes.filter(m => m.physOnly && /^\d+MUD$/.test(m.name));
  assert.ok(piel.length > 0 && fis.length > 0, 'falta la piel o la física invisible');
  for (const m of piel) assert.ok(/^OBJECTS_/.test(m.name), `la piel no debe tener clave física: ${m.name}`);
  assert.ok(r.meshes.some(m => /^\d+MUD$/.test(m.name) && !m.physOnly), 'las puntas del MUD (junto al piso vecino) siguen visibles');
  let dP = 0, dF = 0, hondo = 0;
  for (const m of piel) for (let k = 0; k < m.v.length; k += 3) { const [d, s] = m.ds[k], fi = m.ri[k]; dP = Math.max(dP, Math.abs(r.meshH(d, fi, s) - m.v[k][2])); hondo = Math.max(hondo, r.meshHFis(d, fi, s) - m.v[k][2]); }
  for (const m of fis) for (let k = 0; k < m.v.length; k += 3) { const [d, s] = m.ds[k]; dF = Math.max(dF, Math.abs(r.meshHFis(d, fiDe(r, d), s) - m.v[k][2])); }
  assert.ok(dP < 0.002, `piel vs meshH ${dP}`); assert.ok(dF < 0.012, `física vs meshHFis ${dF}`); assert.ok(hondo > 0.02, `la piel no es más honda que la física: ${hondo}`);
});

test('core: si el relieve no distingue visual/física, el MUD queda como antes (sin piel ni física invisible)', () => {
  const r = rutaCore(false);
  assert.equal(r.meshes.filter(m => m.pielBarro).length, 0); assert.equal(r.meshes.filter(m => m.physOnly && /MUD/.test(m.name)).length, 0);
});
