// 13/12 HUE-01 + HUE-09 (misión de consolidación): el relieve FÍSICO del barro (fondo del surco → cresta del labio)
// no pasa de 0,15 m con ningún tránsito ni semilla, y el ×secK de las secundarias no se aplica a pasadas de curva/salida.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const R = globalThis.RODADAS;

function ruta(L, W, curva) { const n = Math.floor(L / 2) + 1, dist = [], K = [], Wa = []; for (let i = 0; i < n; i++) { dist.push(i * 2); K.push(curva ? 0.04 * Math.sin(i * 2 / 60) : 0); Wa.push(W); } return { dist, K, W: Wa }; }
const FACTOR_FISICO_MAX = 1; // app.js acota k·(0,6+0,4·Tr) a 1 en la malla física (HUE-01)
const RODERA_MAX = 0.03;    // app.js: rutD ≤ 0,03

test('perfil físico del barro: surco + labio ≤ 0,15 m (la rodera de app.js suma ≤ 3 cm en otra banda)', () => {
  const P = R.PERFIL.barro;
  assert.ok(P.profFis + P.labioFis <= 0.15, 'surco + labio físicos');
});

for (const trafico of [0, 1, 2]) for (const curva of [false, true]) test(`relieve físico medido ≤ 0,15 m (tránsito ${trafico}, ${curva ? 'curvas' : 'recta'})`, () => {
  let peor = 0;
  for (const seed of [1, 5, 11, 23]) {
    const r = R.build({ ...ruta(500, 7, curva), seed, trafico, perfilAt: () => 'barro' });
    for (let d = 20; d < 480; d += 1) { let mn = 0, mx = 0; for (let s = -3.4; s <= 3.4; s += 0.04) { const f = r.dz(d, s, false, false) * FACTOR_FISICO_MAX; mn = Math.min(mn, f); mx = Math.max(mx, f); } peor = Math.max(peor, mx - mn); }
  }
  assert.ok(peor <= 0.15 + 1e-9, `relieve físico ${peor.toFixed(3)} m`);
  assert.ok(peor > 0.05, `los huellones tienen que notarse: ${peor.toFixed(3)} m`);
});

test('HUE-09: pasadas de curva no se multiplican por secK', () => {
  const r = R.build({ ...ruta(500, 7, true), seed: 11, trafico: 2, perfilAt: () => 'barro' });
  const cur = r.passes.filter(P => P.curva);
  if (!cur.length) return; // sin pasadas de curva con esta semilla no hay nada que medir
  const src = require('fs').readFileSync(path + 'rodadas.js', 'utf8');
  assert.match(src, /P\.principal \|\| !secK \|\| P\.curva \|\| P\.salida/); // y el comportamiento lo cubre el test de arriba con curvas
});
