// 12/12: salidas al pasto en curvas cerradas → calcos DECAL_ apoyados fuera del camino (sin tocar la malla física).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');
const PTS = []; for (let d = 0; d <= 300; d += 20) PTS.push([d, 0]);
for (let a = 1; a <= 12; a++) { const t = -Math.PI / 2 + Math.PI * a / 12; PTS.push([300 + 30 * Math.cos(t), 30 + 30 * Math.sin(t)]); }
for (let d = 280; d >= 0; d -= 20) PTS.push([d, 60]);
for (let a = 1; a <= 12; a++) { const t = Math.PI / 2 + Math.PI * a / 12; PTS.push([30 * Math.cos(t), 30 + 30 * Math.sin(t) + 60]); }
const ruta = (key, seed) => Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false, reliefAt: () => 0, surfaceAt: () => key,
  rodadas: { on: true, seed, trafico: 2, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });

test('alguna semilla tiene salidas: calco fuera del borde, con material de tierra/nieve según el piso', () => {
  let vistas = 0;
  for (const [key, mat] of [['GRAVEL', 'fade_rodada_tierra'], ['SNOW', 'fade_rodada_nieve'], ['MUD', 'fade_rodada_barro']]) for (let seed = 1; seed <= 6; seed++) {
    const r = ruta(key, seed), S = r.meshes.filter(m => m.salida); if (!S.length) continue; vistas++;
    let fuera = 0; for (const m of S) { assert.equal(m.mat, mat); assert.ok(m.blend && /^DECAL_/.test(m.name));
      for (const v of m.v) { assert.ok(v.every(Number.isFinite)); assert.ok(Math.abs(v[2] - 100) < 0.6, `altura ${v[2]}`);
        let bd = 1e18, bi = 0; for (let i = 0; i < r.n; i++) { const d = (r.C[i][0] - v[0]) ** 2 + (r.C[i][1] - v[1]) ** 2; if (d < bd) { bd = d; bi = i; } } if (Math.sqrt(bd) > r.W[bi] / 2 + 0.05) fuera++; } }
    assert.ok(fuera > 0, `${key}/${seed}: el calco de la salida pasa el borde`); }
  assert.ok(vistas >= 3, `combinaciones con salidas: ${vistas}`);
});
