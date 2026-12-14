// 12/12 (Lucas): varias pasadas aleatorias; más en las curvas; en las cerradas alguna sale al pasto y vuelve.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/rodadas.js');
function ruta(L, W, curvas) { const n = Math.floor(L / 2) + 1, dist = [], K = [], Wa = [];
  for (let i = 0; i < n; i++) { const d = i * 2; dist.push(d); Wa.push(W); let k = 0; for (const c of curvas) if (d >= c[0] && d < c[1]) k = c[2]; K.push(k); }
  return { dist, K, W: Wa }; }
const activas = (r, i) => r.passes.filter(P => P.I[i] > 0.06).length;
const curvas = []; for (let d = 150; d < 4000; d += 260) curvas.push([d, d + 60, (curvas.length % 2 ? -1 : 1) / 30]); // cerradas, radio 30 m

test('en curva hay más pasadas que en recta', () => {
  const g = ruta(4000, 7, curvas), r = R.build({ ...g, seed: 21, trafico: 1 }); let enC = 0, nC = 0, enR = 0, nR = 0;
  for (let i = 0; i < g.dist.length; i++) { const d = g.dist[i], c = curvas.some(([a, b]) => d >= a && d < b), rr = curvas.every(([a, b]) => d < a - 60 || d > b + 60);
    if (c) { enC += activas(r, i); nC++; } else if (rr) { enR += activas(r, i); nR++; } }
  assert.ok(r.passes.some(P => P.curva), 'pasadas de curva'); assert.ok(enC / nC > enR / nR + 1, `curva ${(enC / nC).toFixed(2)} vs recta ${(enR / nR).toFixed(2)}`);
  for (const P of r.passes.filter(p => p.curva)) for (let i = 0; i < g.dist.length; i++) assert.ok(Math.abs(P.c[i]) + r.sep / 2 + P.ancho <= 3.52, 'las de curva no salen del camino');
});

test('salidas: en curvas cerradas algunas pasadas salen del borde (≤ 1,7 m) y vuelven; solo visuales; respetan fueraMax', () => {
  const g = ruta(4000, 7, curvas), r = R.build({ ...g, seed: 21, trafico: 1 }), S = r.passes.filter(p => p.salida);
  assert.ok(S.length >= 3 && S.length < curvas.length, `salidas ${S.length} de ${curvas.length} curvas`);
  for (const P of S) { assert.ok(P.soloVisual); let mx = 0; const n = g.dist.length;
    for (let i = 0; i < n; i++) if (P.I[i] > 0.06) mx = Math.max(mx, Math.abs(P.c[i]) + r.sep / 2 - 3.5);
    assert.ok(mx > 0.2 && mx < 1.75, `sale ${mx.toFixed(2)} m`);
    assert.ok(P.I[0] < 0.01 && P.I[n - 1] < 0.01, 'es local (vuelve y se apaga)'); }
  // no hunde la malla: at() igual con y sin salidas
  const a = R.build({ ...g, seed: 21, trafico: 1 }), b = R.build({ ...g, seed: 21, trafico: 1, salidas: false });
  for (let d = 100; d < 3900; d += 13.7) for (let s = -3.4; s <= 3.4; s += 0.3) assert.deepEqual(a.at(d, s, false, true), b.at(d, s, false, true));
  const c = R.build({ ...g, seed: 21, trafico: 1, fueraMax: () => 0.4 });
  for (const P of c.passes.filter(p => p.salida)) for (let i = 0; i < g.dist.length; i++) assert.ok(Math.abs(P.c[i]) + c.sep / 2 <= 3.5 + 0.41, 'fueraMax');
});

test('aleatorio y determinista: otra semilla, otras salidas', () => {
  const g = ruta(4000, 7, curvas), sig = r => r.passes.filter(p => p.salida).map(P => P.lado + ':' + P.I.findIndex(v => v > 0.06)).join(',');
  assert.equal(sig(R.build({ ...g, seed: 5 })), sig(R.build({ ...g, seed: 5 })));
  assert.notEqual(sig(R.build({ ...g, seed: 5 })), sig(R.build({ ...g, seed: 6 })));
});
