// RODADAS (10/12/2026): pruebas universales del motor de huellas (sin pista concreta: recorridos sintéticos).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/rodadas.js');

// recorrido sintético: largo L (m) cada 2 m, ancho W, curvatura por tramo
function ruta(L, W, curvas) { const n = Math.floor(L / 2) + 1, dist = [], K = [], Wa = [];
  for (let i = 0; i < n; i++) { const d = i * 2; dist.push(d); Wa.push(typeof W === 'function' ? W(d) : W); let k = 0; for (const c of curvas || []) if (d >= c[0] && d < c[1]) k = c[2]; K.push(k); }
  return { dist, K, W: Wa }; }
const sample = (r, L, hwFn) => { const out = []; for (let d = 0; d < L - 2; d += 7.3) { const hw = hwFn(d); for (let s = -hw; s <= hw; s += 0.1) out.push(r.at(d, s)); } return out; };

test('determinista: misma semilla → mismas rodadas; otra semilla → otro patrón', () => {
  const g = ruta(800, 7, [[200, 320, 1 / 40]]), a = R.build({ ...g, seed: 11 }), b = R.build({ ...g, seed: 11 }), c = R.build({ ...g, seed: 12 });
  assert.deepEqual(sample(a, 800, () => 3.5), sample(b, 800, () => 3.5));
  assert.notDeepEqual(sample(a, 800, () => 3.5), sample(c, 800, () => 3.5)); });

test('hay trayectoria principal y secundarias; ninguna rueda sale del ancho transitable', () => {
  for (const W of [4.5, 7, 10]) { const g = ruta(1000, W, [[100, 200, 1 / 25], [400, 520, -1 / 60]]), r = R.build({ ...g, seed: 3, trafico: 1 });
    assert.ok(r.passes.length >= 3, 'secundarias'); assert.equal(r.passes.filter(p => p.principal).length, 1);
    for (const P of r.passes.filter(p => !p.salida)) for (let i = 0; i < g.dist.length; i++) { const hw = g.W[i] / 2, ext = Math.abs(P.c[i]) + r.sep / 2 + P.ancho; /* 12/12: las SALIDAS al pasto (solo visuales) sí salen: rodadas_curvas.test.js */
      assert.ok(ext <= hw + 0.02, `W=${W} pasada sale del camino en d=${g.dist[i]}: ${ext.toFixed(2)} > ${hw}`); assert.ok(isFinite(P.c[i]) && isFinite(P.I[i])); } } });

test('las pasadas no son paralelas fijas: la posición lateral cambia a lo largo y entre pasadas', () => {
  const g = ruta(3000, 8, []), r = R.build({ ...g, seed: 5, trafico: 1.2 });
  for (const P of r.passes.filter(p => !p.principal)) { let mn = 1e9, mx = -1e9; for (const v of P.c) { mn = Math.min(mn, v); mx = Math.max(mx, v); } assert.ok(mx - mn > 0.15, 'cada secundaria se mueve a lo largo'); }
  const medias = r.passes.map(P => P.c.reduce((a, b) => a + b, 0) / P.c.length); assert.ok(Math.max(...medias) - Math.min(...medias) > 0.4, 'pasadas en distintas posiciones'); });

test('curvas: unas pasadas cortan por adentro y otras abren (respuesta según su línea)', () => {
  const g = ruta(600, 8, [[200, 360, 1 / 30]]), r = R.build({ ...g, seed: 21, trafico: 1.5, secundarias: 6 }); const iC = 140, iR = 40; // estación en la curva y en la recta
  const adentro = r.passes.filter(P => P.linea > 0.3), afuera = r.passes.filter(P => P.linea < -0.3); assert.ok(adentro.length && afuera.length, 'hay líneas de los dos tipos con esta semilla');
  for (const P of adentro) assert.ok(P.c[iC] - P.c[iR] > 0 || Math.abs(P.c[iC]) > 0.9 * (8 / 2 - r.sep / 2 - 0.15 - 0.2), 'la que corta se corre hacia el lado de K (adentro)');
  for (const P of afuera) assert.ok(P.c[iC] - P.c[iR] < 0 || Math.abs(P.c[iC]) > 0.9 * (8 / 2 - r.sep / 2 - 0.15 - 0.2), 'la abierta se corre hacia afuera'); });

test('camino angosto: las pasadas se concentran', () => {
  const ancho = R.build({ ...ruta(1500, 9, []), seed: 8 }), angosto = R.build({ ...ruta(1500, 4.2, []), seed: 8 });
  const sp = r => { const m = r.passes.map(P => P.c.reduce((a, b) => a + Math.abs(b), 0) / P.c.length); return Math.max(...m); };
  assert.ok(sp(angosto) < sp(ancho) * 0.5, `${sp(angosto)} vs ${sp(ancho)}`); });

test('continuidad: las secundarias se borran por tramos y vuelven; la principal casi siempre se ve', () => {
  const g = ruta(4000, 7, []), r = R.build({ ...g, seed: 9 }); const vis = P => P.I.filter(v => v > 0.06).length / P.I.length;
  assert.ok(vis(r.passes[0]) > 0.85); for (const P of r.passes.slice(1).filter(p => !p.curva && !p.salida)) { const v = vis(P); /* 12/12: las de curva y las salidas son locales (rodadas_curvas.test.js) */ assert.ok(v > 0.05 && v < 0.98, `visibilidad ${v}`); } });

test('perfiles por superficie: el material elige el perfil; asfalto y hielo no se hunden; barro más hondo que ripio', () => {
  const P = k => R.PERFIL[R.perfilDeClave(k, 0)];
  assert.equal(R.perfilDeClave('ROAD', 0), 'asfalto'); assert.equal(R.perfilDeClave('ROAD', 1), 'asfalto_mojado'); assert.equal(R.perfilDeClave('WET', 0), 'asfalto_mojado');
  assert.equal(R.perfilDeClave('ICE', 0), 'hielo'); assert.equal(R.perfilDeClave('SNOW', 0), 'nieve'); assert.equal(R.perfilDeClave('MUD', 0), 'barro');
  assert.equal(R.perfilDeClave('CLAY', 0), 'tierra'); assert.equal(R.perfilDeClave('CLAY', 0.8), 'tierra_humeda'); assert.equal(R.perfilDeClave('GRAVEL', 0), 'ripio'); assert.equal(R.perfilDeClave('GRAVEL', 0.9), 'ripio_humedo');
  assert.equal(R.perfilDeClave('STONY', 0), 'pedregoso'); assert.equal(R.perfilDeClave('GRASS', 0), 'ninguno');
  for (const k of ['ROAD', 'WET', 'ICE']) { assert.equal(P(k).prof, 0, k); assert.equal(P(k).labio, 0, k); assert.equal(P(k).fis, false, k); assert.ok(P(k).mat, k); }
  assert.ok(P('MUD').prof > P('CLAY').prof && P('CLAY').prof > P('GRAVEL').prof && P('GRAVEL').prof > P('STONY').prof);
  assert.notEqual(P('SNOW').mat, P('MUD').mat, 'la nieve no usa el perfil de barro'); assert.notEqual(P('ICE').mat, P('SNOW').mat, 'hielo ≠ nieve compactada');
  const mats = new Set(Object.values(R.PERFIL).map(p => p.mat).filter(Boolean)); assert.ok(mats.size >= 6, 'calcos distintos por familia'); });

test('dz: asfalto no deforma; en ripio hunde poco y nunca más que el perfil; transición mezcla de a poco', () => {
  const g = ruta(600, 7, []);
  const asf = R.build({ ...g, seed: 2, perfilAt: () => 'asfalto' }), rip = R.build({ ...g, seed: 2, perfilAt: () => 'ripio' });
  const mix = R.build({ ...g, seed: 2, perfilAt: d => d < 290 ? 'ripio' : d > 310 ? 'barro' : { a: 'ripio', b: 'barro', t: (d - 290) / 20 } });
  let maxA = 0, minR = 0; for (let d = 0; d < 590; d += 3.1) for (let s = -3.4; s <= 3.4; s += 0.05) { maxA = Math.max(maxA, Math.abs(asf.dz(d, s))); minR = Math.min(minR, rip.dz(d, s)); }
  assert.equal(maxA, 0); assert.ok(minR < 0 && minR >= -R.PERFIL.ripio.prof - 1e-9);
  const p = d => mix.perfilMix(d).prof; assert.ok(p(295) > p(285) && p(305) > p(295) && p(315) >= p(305), 'sube de a poco'); });

test('tramo largo (50 km): se arma rápido y sin NaN', () => {
  const g = ruta(50000, 7, [[10000, 10300, 1 / 40], [30000, 30500, -1 / 80]]); const t0 = Date.now(), r = R.build({ ...g, seed: 4, trafico: 1 }); const tb = Date.now() - t0;
  let q = 0; const t1 = Date.now(); for (let d = 0; d < 49990; d += 50) for (let s = -3.4; s <= 3.4; s += 0.35) { const a = r.at(d, s); assert.ok(isFinite(a.comp) && isFinite(a.lip)); q++; }
  const tq = (Date.now() - t1) / q; assert.ok(tb < 3000, `build ${tb} ms`); assert.ok(tq < 0.05, `consulta ${tq} ms`); });
