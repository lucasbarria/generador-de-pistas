// RODADAS — casos universales que faltaban (11/12/2026, complemento obligatorio §8): tramos de UNA superficie para
// cada material, corto/largo, recto/curvas abiertas/cerradas, angosto/ancho, transiciones cortas y que el motor de
// huellas no toque la física de las superficies. Recorridos sintéticos (ninguna pista concreta).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/rodadas.js');

function ruta(L, W, curvas) { const n = Math.floor(L / 2) + 1, dist = [], K = [], Wa = [];
  for (let i = 0; i < n; i++) { const d = i * 2; dist.push(d); Wa.push(W); let k = 0; for (const c of curvas || []) if (d >= c[0] && d < c[1]) k = c[2]; K.push(k); }
  return { dist, K, W: Wa }; }
const PERF = ['asfalto', 'asfalto_mojado', 'ripio', 'ripio_humedo', 'pedregoso', 'tierra', 'tierra_humeda', 'barro', 'nieve', 'hielo'];
const scan = (r, L, hw, f) => { for (let d = 1; d < L - 2; d += 2.7) for (let s = -hw; s <= hw; s += 0.04) f(d, s, r.dz(d, s), r.at(d, s)); };

test('cada superficie sola: huellas en todo el tramo, dentro del camino, con su perfil y sin NaN', () => {
  for (const pf of PERF) { const g = ruta(700, 7, [[200, 300, 1 / 35]]), r = R.build({ ...g, seed: 17, perfilAt: () => pf }), P = R.PERFIL[pf];
    assert.ok(r.passes.length >= 2, pf);
    let hund = 0, fuera = 0, nan = 0; scan(r, 700, 3.5, (d, s, dz, at) => { if (!isFinite(dz)) nan++; if (dz < -1e-6) hund++; if (Math.abs(s) > 3.49 && Math.abs(dz) > 1e-6) fuera++; /* la columna del borde la comparte la banquina */ });
    assert.equal(nan, 0, pf); assert.equal(fuera, 0, `${pf}: deformación en el borde del camino`);
    if (P.prof > 0) assert.ok(hund > 0, `${pf}: debería hundir`); else assert.equal(hund, 0, `${pf}: superficie rígida, no se talla`);
    let mn = 0; scan(r, 700, 3.5, (d, s, dz) => { mn = Math.min(mn, dz); }); assert.ok(mn >= -P.prof - 1e-9, `${pf}: nunca más hondo que su perfil`); } });

test('tramo corto (40 m) y largo (20 km): se arma, tiene principal y no rompe', () => {
  for (const L of [40, 20000]) { const r = R.build({ ...ruta(L, 7, [[10, 30, 1 / 30]]), seed: 4 }); assert.ok(r.passes.length >= 1, `L=${L}`);
    assert.equal(r.passes.filter(p => p.principal).length, 1); for (const P of r.passes) assert.ok(P.c.every(isFinite) && P.I.every(isFinite)); } });

test('curva cerrada (R 20 m) y abierta (R 200 m): el desplazamiento lateral crece con la curvatura', () => {
  const lateral = k => { const g = ruta(600, 8, [[200, 400, k]]), r = R.build({ ...g, seed: 31, trafico: 1.4, secundarias: 6 });
    return r.passes.reduce((a, P) => a + Math.abs(P.c[150] - P.c[40]), 0) / r.passes.length; };
  assert.ok(lateral(1 / 20) > lateral(1 / 200), `cerrada ${lateral(1 / 20)} vs abierta ${lateral(1 / 200)}`); });

test('camino ancho (12 m): hay pasadas repartidas, no todas en la misma línea', () => {
  const r = R.build({ ...ruta(2000, 12, []), seed: 6, trafico: 1.3 }), med = r.passes.map(P => P.c.reduce((a, b) => a + b, 0) / P.c.length);
  assert.ok(Math.max(...med) - Math.min(...med) > 0.8, `rango ${Math.max(...med) - Math.min(...med)}`); });

test('transición corta (4 m): no aparece un perfil intermedio que no es ninguno de los dos', () => {
  const g = ruta(400, 7, []), r = R.build({ ...g, seed: 2, perfilAt: d => d < 198 ? 'nieve' : d > 202 ? 'hielo' : { a: 'nieve', b: 'hielo', t: (d - 198) / 4 } });
  for (let d = 150; d < 250; d += 0.5) { const m = r.perfilMix(d); assert.ok(m.prof >= -1e-9 && m.prof <= R.PERFIL.nieve.prof + 1e-9, `d=${d}`); }
  assert.equal(r.perfilMix(260).prof, R.PERFIL.hielo.prof); assert.equal(r.perfilMix(140).prof, R.PERFIL.nieve.prof); });

test('las huellas no cambian la física de las superficies: solo rígidas sin tallar; el perfil no trae fricción', () => {
  for (const pf of PERF) { const P = R.PERFIL[pf]; for (const k of Object.keys(P)) assert.ok(!/fric|grip|damp/i.test(k), `${pf}.${k}`);
    if (!P.fis) assert.equal(P.prof, 0, `${pf}: sin efecto físico declarado, no hunde la malla`); } });

test('variedad: dos tramos distintos (otra geometría, misma semilla) no repiten el mismo patrón lateral', () => {
  const a = R.build({ ...ruta(1200, 7, [[300, 420, 1 / 40]]), seed: 9 }), b = R.build({ ...ruta(1200, 7, [[600, 760, -1 / 30]]), seed: 9 });
  let dif = 0; for (let i = 0; i < 600; i += 5) dif += Math.abs(a.passes[0].c[i] - b.passes[0].c[i]); assert.ok(dif > 1, `dif ${dif}`); });
