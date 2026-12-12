// 11/12 agua en los SURCOS del barro (fotos de Lucas): el MUD tiene agua en las huellas aunque el clima sea seco.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');
const { aguaMeshes } = require(path + 'agua.js');
function ruta() { const PTS = []; for (let d = 0; d <= 600; d += 50) PTS.push([d, 30 * Math.sin(d / 150)]);
  const reliefAt = (d, s) => { let z = 0.01 * Math.sin(d * 0.9) * Math.cos(s * 2); if (RODADAS.current) z += RODADAS.current.dz(d, s, true); return z; };
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt,
    surfaceAt: d => (d >= 200 && d < 320 ? 'MUD' : 'GRAVEL'), rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } }); }
function conClima(clima, fn) { const prev = [globalThis.document, globalThis.TEX];
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: clima } : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
  globalThis.TEX = { puddle: {} }; try { return fn(); } finally { [globalThis.document, globalThis.TEX] = prev; } }
function medir(r, out) { const m = out.filter(x => x.name === 'OBJECTS_AGUA_BARRO'); let tri = 0, mal = 0, fuera = 0, area = 0; const ds = new Set();
  for (const x of m) for (const f of x.f) { const P = f.map(k => x.v[k]), cx = (P[0][0] + P[1][0] + P[2][0]) / 3, cy = (P[0][1] + P[1][1] + P[2][1]) / 3, z = (P[0][2] + P[1][2] + P[2][2]) / 3;
    let bi = 0, bd = 1e18; for (let i = 0; i < r.n; i++) { const d = (r.C[i][0] - cx) ** 2 + (r.C[i][1] - cy) ** 2; if (d < bd) { bd = d; bi = i; } }
    const tx = r.T[bi][0], ty = r.T[bi][1], al = (cx - r.C[bi][0]) * tx + (cy - r.C[bi][1]) * ty, s = -(cx - r.C[bi][0]) * ty + (cy - r.C[bi][1]) * tx, d = r.dist[bi] + al;
    area += 0.5 * Math.abs((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1])); if (d < 198 || d > 322) fuera++; ds.add(Math.round(d)); tri++;
    // el nivel queda dentro del surco: sobre la malla en el centro (no tapado) y por debajo del labio a ±0,36 m (no flota)
    const fi = bi + al / 2, hc = r.meshH(d, fi, s); let hi = -1e9; for (const e of [-0.36, 0.36]) hi = Math.max(hi, r.meshH(d, fi, s + e)); if (!(z > hc - 0.003 && z < hi)) mal++; }
  return { tri, mal, fuera, metros: ds.size, area: +area.toFixed(3) }; }

test('barro con clima SECO: hay agua en los surcos del MUD (y nada fuera del MUD)', () => {
  const r = ruta(), out = conClima('seco', () => aguaMeshes({}, r)), q = medir(r, out);
  assert.ok(q.tri > 20, `triángulos de agua en el barro: ${q.tri}`);
  assert.equal(q.fuera, 0, 'agua de barro fuera del tramo MUD');
  assert.ok(q.mal / q.tri < 0.05, `nivel fuera del surco en ${q.mal}/${q.tri}`);
  assert.equal(out.filter(x => /PUDDLE|POOL/.test(x.name)).length, 0, 'con seco no aparecen charcos en otros pisos');
});

test('barro: con lluvia hay más agua que con seco, y es determinista', () => {
  const r = ruta(), a = medir(r, conClima('seco', () => aguaMeshes({}, r))), b = medir(r, conClima('lluvia', () => aguaMeshes({}, r))), a2 = medir(r, conClima('seco', () => aguaMeshes({}, r)));
  assert.ok(b.area > a.area * 1.15, `área lluvia ${b.area} vs seco ${a.area} m²`); assert.deepEqual(a, a2);
});
