// SUP-07 (13/12): calco de rodadas en un cambio de piso. Antes perfil(d) cambiaba de calco en t = 0,5 (línea recta) y, como cada
// estación tenía un solo dueño, quedaban ~2 m sin huella (ripio hasta 298 m, barro desde 300 m). calcoPesos(d, s) superpone los dos
// calcos con un fundido de unos metros y borde irregular. Se mide con la MISMA rampa que arma core.js (surfMix: smoothstep en 16 m).
const test = require('node:test');
const assert = require('node:assert/strict');
const RODADAS = require('../src/rodadas.js');

const STEP = 2, N = 301, LIM = 300; // estaciones cada 2 m, cambio de piso en d = 300 (GRAVEL → MUD)
const dist = Float32Array.from({ length: N }, (_, i) => i * STEP);
const rampa = (a, b) => d => { if (d < LIM - 8) return a; if (d > LIM + 8) return b; const t = (d - (LIM - 8)) / 16; return { a, b, t: t * t * (3 - 2 * t) }; };
const armar = (a, b, seed = 5) => RODADAS.build({ dist, K: new Float32Array(N), W: new Float32Array(N).fill(7), closed: false, seed, trafico: 1, perfilAt: rampa(a, b) });
const RIP = RODADAS.PERFIL.ripio.mat, BAR = RODADAS.PERFIL.barro.mat;
const LAT = [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4];

test('sin hueco: en todo el borde los pesos de los dos calcos suman 1 (cada 10 cm y a lo ancho)', () => {
  const R = armar('ripio', 'barro');
  for (let d = 280; d <= 320; d += 0.1) for (const s of LAT) { const P = R.calcoPesos(d, s), sum = (P[RIP] || 0) + (P[BAR] || 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `d=${d.toFixed(1)} s=${s}: suma ${sum}`); }
});

test('sin hueco entre estaciones: cada par de estaciones vecinas comparte al menos un calco con peso > 6 % (las cintas se pueden unir)', () => {
  const R = armar('ripio', 'barro');
  for (const s of LAT) for (let i = 130; i < 170; i++) { const A = R.calcoPesos(dist[i], s), B = R.calcoPesos(dist[i + 1], s);
    assert.ok([RIP, BAR].some(m => (A[m] || 0) > 0.06 && (B[m] || 0) > 0.06), `s=${s}: hueco entre ${dist[i]} y ${dist[i + 1]} m`); }
  // con el criterio viejo (un dueño por estación según perfil(d).mat) sí había hueco: el test detecta el defecto original
  const viejo = i => R.perfil(dist[i]).mat; let hueco = false;
  for (let i = 130; i < 170; i++) if (viejo(i) !== viejo(i + 1)) hueco = true;
  assert.ok(hueco, 'el criterio viejo debería mostrar el corte');
});

test('fundido gradual: superposición de varios metros y sin saltos bruscos de peso', () => {
  const R = armar('ripio', 'barro');
  for (const s of LAT) { let ov = 0, prev = null, maxJ = 0;
    for (let d = 285; d <= 315; d += 0.25) { const w = R.calcoPeso(BAR, d, s); if (w > 0.05 && w < 0.95) ov += 0.25; if (prev != null) maxJ = Math.max(maxJ, Math.abs(w - prev)); prev = w; }
    assert.ok(ov >= 2.5 && ov <= 9, `s=${s}: fundido de ${ov} m`);
    assert.ok(maxJ < 0.12, `s=${s}: salto de ${maxJ.toFixed(3)} en 25 cm`);
    assert.equal(R.calcoPeso(BAR, 285, s), 0); assert.equal(R.calcoPeso(BAR, 315, s), 1); }
});

test('borde irregular: el punto medio del fundido cambia a lo ancho (no es una línea recta) y depende de la semilla', () => {
  const medio = (R, s) => { for (let d = 285; d <= 315; d += 0.05) if (R.calcoPeso(BAR, d, s) >= 0.5) return d; return null; };
  const R = armar('ripio', 'barro'), M = [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3].map(s => medio(R, s));
  assert.ok(Math.max(...M) - Math.min(...M) > 0.6, `rango del borde ${(Math.max(...M) - Math.min(...M)).toFixed(2)} m`);
  assert.ok(Math.max(...M) - Math.min(...M) < 5, 'el borde no se va lejos del límite');
  const M2 = [-2, 0, 2].map(s => medio(armar('ripio', 'barro', 99), s));
  assert.notDeepEqual(M2, [-2, 0, 2].map(s => medio(R, s)));
});

test('piso sin calco (ninguno): la huella se desvanece de a poco, sin corte', () => {
  const R = armar('ripio', 'ninguno'); let prev = 1, ov = 0;
  for (let d = 285; d <= 315; d += 0.25) { const P = R.calcoPesos(d, 0.5), w = P[RIP] || 0; assert.ok(w <= prev + 1e-9 && prev - w < 0.12, `d=${d}: ${prev}→${w}`); if (w > 0.05 && w < 0.95) ov += 0.25; prev = w; assert.ok(!Object.keys(P).some(k => k !== RIP)); }
  assert.ok(ov >= 2.5);
});

test('fuera de la transición y con el mismo calco a los dos lados, peso 1 (compatibilidad)', () => {
  const R = armar('ripio', 'pedregoso'); // los dos usan fade_rodada
  for (let d = 280; d <= 320; d += 0.5) assert.deepEqual(R.calcoPesos(d, 0), { [RIP]: 1 });
  const R2 = armar('ripio', 'barro'); assert.deepEqual(R2.calcoPesos(100, 1), { [RIP]: 1 }); assert.deepEqual(R2.calcoPesos(500, 1), { [BAR]: 1 });
  assert.equal(R2.perfil(250).mat, RIP); assert.equal(R2.perfil(350).mat, BAR);
});
