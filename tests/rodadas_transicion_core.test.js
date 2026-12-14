// 13/12 SUP-07 en core.js: en un cambio de piso (ripio → barro a los 300 m) las cintas de calco se funden y no queda hueco.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

test('core: calcos de rodada sin hueco en el cambio ripio → barro', () => {
  const PTS = []; for (let d = 0; d <= 600; d += 50) PTS.push([d, 0]);
  const r = Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false,
    reliefAt: (d, s) => (RODADAS.current ? RODADAS.current.dz(d, s, true) : 0), roadCols: 21,
    surfaceAt: d => (d >= 300 ? 'MUD' : 'GRAVEL'), rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });
  const cal = r.meshes.filter(m => /RODADA/.test(m.name) && !m.salida && m.v && m.v.length);
  assert.ok(cal.length > 0, 'no hay calcos');
  const xs = []; for (const m of cal) for (const v of m.v) xs.push(v[0]);
  xs.sort((a, b) => a - b);
  let hueco = 0; for (let k = 1; k < xs.length; k++) if (xs[k - 1] > 280 && xs[k] < 320) hueco = Math.max(hueco, xs[k] - xs[k - 1]);
  assert.ok(hueco < 0.8, `hueco máximo entre calcos cerca del cambio: ${hueco.toFixed(2)} m`);
  const mats = new Set(cal.filter(m => m.v.some(v => v[0] > 296 && v[0] < 304)).map(m => m.mat));
  assert.ok(mats.size >= 2, `en el fundido tienen que convivir los dos calcos: ${[...mats]}`);
});
