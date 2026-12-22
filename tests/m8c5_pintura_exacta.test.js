// M8-C5 (21/12/2026): atajos de la pintura de las tiras (RGMASK) que deben dar EXACTAMENTE lo mismo que la cuenta entera.
// - RGMASK.at(d, s, hw, geo, true) (sin pasto) = RGMASK.at(d, s, hw, geo) en todos los campos menos veg.
// - RGMASK.fpAt(d, s, hw, geo) = RGMASK.at(d, s, hw, geo).fp (también en las transiciones de piso, donde mira la máscara).
// - grid(...).trk(d, s) = grid(...)(d, s).trk.
// - el índice por semilla de la normalización: los valores de at() no cambian (huella de M8-C3) aunque se recargue la configuración.
// Comparación con Object.is (bit a bit, -0 y NaN incluidos). Datos sintéticos (no son caminos reales).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), crypto = require('crypto');
const SRC = path.join(__dirname, '..', 'src');
const fresco = () => { delete require.cache[require.resolve(path.join(SRC, 'rgmask.js'))]; return require(path.join(SRC, 'rgmask.js')); };
const estado = R => { R.setFloors('ripio', [{ d: 300, from: 'ripio', to: 'pedregoso', len: 80, irr: 0.5 }, { d: 800, from: 'pedregoso', to: 'ripio', len: 60, irr: 0.4 }], [{ d0: 500, d1: 620, type: 'pedregoso', len: 40, irr: 0.3 }]);
  const K = new Float32Array(1200), z = new Int8Array(1200); for (let i = 0; i < 1200; i++) { K[i] = Math.abs(Math.sin(i / 90)); z[i] = i % 200 < 100 ? 1 : -1; }
  R.setCurves({ B: K, BS: z, CUT: K, CS: z, shift: 0.35, ancho: 1.6 }); };

test('M8-C5 RGMASK.at sin pasto y fpAt: mismos valores bit a bit que at() entero', () => {
  const R = fresco(); estado(R); let enTransicion = 0;
  for (let q = 0; q < 30000; q++) { const d = (q * 0.137) % 1100, s = ((q * 7919) % 2400) / 100 - 12, hw = 3 + (q % 9) * 0.3, geo = q % 3 === 0;
    const m = R.at(d, s, hw, geo), r = R.at(d, s, hw, geo, true);
    for (const k of Object.keys(m)) if (k !== 'veg') assert.ok(Object.is(m[k], r[k]), `${k} en d=${d} s=${s}`);
    assert.ok(Number.isNaN(r.veg));
    assert.ok(Object.is(R.fpAt(d, s, hw, geo), m.fp), `fp en d=${d} s=${s}`); if (m.fp > 0.001 && m.fp < 0.999) enTransicion++; }
  assert.ok(enTransicion > 1000, 'la prueba pasa por transiciones de piso (donde fp mira la máscara): ' + enTransicion);
});

test('M8-C5 grid.trk = grid(d, s).trk (y con filas reusadas)', () => {
  const R = fresco(); estado(R); const hwAt = d => 3.4 + 0.3 * Math.sin(d / 40);
  const g = R.grid(400, 80, 4.2, hwAt, 0.1, true), g2 = R.grid(400, 80, 4.2, hwAt, 0.1, true, g.estado, j => j % 3 !== 0);
  for (let q = 0; q < 20000; q++) { const d = 400 + (q * 0.0371) % 80, s = ((q * 613) % 840) / 100 - 4.2;
    assert.ok(Object.is(g.trk(d, s), g(d, s).trk)); assert.ok(Object.is(g2.trk(d, s), g2(d, s).trk)); assert.ok(Object.is(g2.trk(d, s), g.trk(d, s))); }
});

test('M8-C5 normalización por semilla: huella de at() = la de M8-C3, también después de load()', () => {
  const R = fresco(), huella = () => { const h = crypto.createHash('sha256'), X = new Float64Array(1), B = new Uint8Array(X.buffer);
    R.setFloors('ripio', [{ d: 300, from: 'ripio', to: 'pedregoso', len: 80, irr: 0.5 }], []);
    const K = new Float32Array(1200), z = new Int8Array(1200); for (let i = 0; i < 1200; i++) { K[i] = Math.abs(Math.sin(i / 90)); z[i] = i % 200 < 100 ? 1 : -1; }
    R.setCurves({ B: K, BS: z, CUT: K, CS: z, shift: 0.35, ancho: 1.6 });
    for (let q = 0; q < 20000; q++) { const d = (q * 0.137) % 1100, s = ((q * 7919) % 2400) / 100 - 12, hw = 3 + (q % 9) * 0.3, m = R.at(d, s, hw, q % 3 === 0);
      for (const k of Object.keys(m).sort()) { const v = m[k]; if (typeof v === 'number') { X[0] = v; h.update(k); h.update(B); } } }
    R.setFloors('ripio', [], []); R.setCurves(null); return h.digest('hex'); };
  const H0 = 'c40874e3613b8a9e26d309a47b5e8ab7bc0f1404cc3f9d3586c81a870b349d8d';
  assert.equal(huella(), H0);
  const P0 = { ...R.P }; R.load({ semilla: 11 }); const h11 = huella(); assert.notEqual(h11, H0, 'otra semilla, otra máscara');
  R.load({ semilla: P0.semilla }); assert.equal(huella(), H0, 'volver a la semilla original da lo mismo (el índice se vacía con load)');
});
