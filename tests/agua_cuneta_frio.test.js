// CLI-02: los charcos de las CUNETAS no aparecen sobre nieve/hielo (igual que huellas y pozos con frio(i)).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');
const { aguaMeshes } = require(path + 'agua.js');

function ruta(surfaceAt) { const PTS = []; for (let d = 0; d <= 1200; d += 50) PTS.push([d, 40 * Math.sin(d / 170)]);
  const reliefAt = (d, s) => 0.01 * Math.sin(d * 0.9) * Math.cos(s * 2);
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 2 * Math.sin(x / 60), ditch: 'both', procAccess: false, reliefAt, surfaceAt }); }
function conClima(clima, fn) { const prev = [globalThis.document, globalThis.TEX];
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: clima } : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
  globalThis.TEX = { puddle: {} }; try { return fn(); } finally { [globalThis.document, globalThis.TEX] = prev; } }
// distancia a lo largo del tramo del punto más cercano del eje a cada triángulo de agua de cuneta
function distCharcos(r, out) { const ds = [];
  for (const x of out.filter(o => o.name === 'OBJECTS_AGUA_CUNETA' /* M3-FIS B1: antes 9601POOL (física) */)) for (const f of x.f) { const P = f.map(k => x.v[k]), cx = (P[0][0] + P[1][0] + P[2][0]) / 3, cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
    let bi = 0, bd = 1e18; for (let i = 0; i < r.n; i++) { const d = (r.C[i][0] - cx) ** 2 + (r.C[i][1] - cy) ** 2; if (d < bd) { bd = d; bi = i; } } ds.push(r.dist[bi]); }
  return ds; }

test('control: con ripio y lluvia hay charcos en las cunetas', () => {
  const r = ruta(() => 'GRAVEL'), ds = distCharcos(r, conClima('lluvia', () => aguaMeshes({}, r)));
  assert.ok(ds.length > 0, 'sin charcos de cuneta en el control: el test no prueba nada');
});

for (const key of ['SNOW', 'ICE', 'POWDER']) test(`${key} en todo el tramo: ningún charco de cuneta`, () => {
  const r = ruta(() => key), out = conClima('lluvia', () => aguaMeshes({}, r));
  assert.equal(distCharcos(r, out).length, 0);
  assert.equal(out.filter(o => o.name === 'OBJECTS_BARRO_CUNETA').reduce((a, o) => a + o.f.length, 0), 0, 'tampoco el barro de la orilla');
});

test('tramo mixto: charcos solo donde no hay nieve', () => {
  const r = ruta(d => (d < 600 ? 'SNOW' : 'GRAVEL')), ds = distCharcos(r, conClima('lluvia', () => aguaMeshes({}, r)));
  assert.ok(ds.length > 0, 'en la mitad de ripio tiene que haber charcos');
  const enNieve = ds.filter(d => d < 590);
  assert.equal(enNieve.length, 0, `charcos de cuneta sobre nieve en d = ${enNieve.slice(0, 5).map(Math.round).join(', ')}`);
});
