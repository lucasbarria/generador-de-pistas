// PHASE41-B: física del agua en el fondo real (proyectos nuevos) y proyectos guardados sin cambios.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const F = require('../tools/m8c2/fixtures.js')(path.join(__dirname, '..', 'src'));
globalThis.document = undefined;
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() { } };
const conDoc = f => { const d = globalThis.document; globalThis.document = { getElementById: id => ({ agua_clima: { value: 'lluvia' }, agua_dens: { value: '3' } })[id] || null, createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }; try { return f(); } finally { globalThis.document = d; } };
globalThis.TEX = globalThis.TEX || {};
const AG = require('../src/agua.js');
const SUP = { GRAVEL: { mu: .9, damp: 0 }, LOOSE: { mu: .78, damp: 0 }, GRAVELN: { mu: .82, damp: 0 }, DBOT: { mu: .62, damp: .068 }, PUDDLE: { mu: .72, damp: .015 }, POOL: { mu: .6, damp: .06 }, MUD: { mu: .52, damp: .03 } }, sup = k => SUP[k] || null;
// piso de prueba: grilla con un pozo de 14 cm (coseno) en el medio, agua plana a 1 cm del borde
function piso(nombre, prof = 0.14, R = 1.2) { const m = { name: nombre, mat: 'rs_0', v: [], uv: [], f: [] }, N = 24, L = 4; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = -L / 2 + L * i / N, y = -L / 2 + L * j / N, r = Math.hypot(x, y) / R; m.v.push([x, y, 10 - (r < 1 ? prof * .5 * (1 + Math.cos(Math.PI * r)) : 0)]); m.uv.push([0, 0]); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; m.f.push([a, a + 1, a + N + 2], [a, a + N + 2, a + N + 1]); } return m; }
const agua = (z, r = 1.1) => { const m = { name: 'OBJECTS_AGUA_POZO', mat: 'puddle', v: [[0, 0, z]], uv: [[0, 0]], f: [] }; for (let k = 0; k < 24; k++) { m.v.push([r * Math.cos(k / 24 * 2 * Math.PI), r * Math.sin(k / 24 * 2 * Math.PI), z]); m.uv.push([0, 0]); } for (let k = 0; k < 24; k++) m.f.push([0, 1 + k, 1 + (k + 1) % 24]); return m; };
const altura = (M, x, y) => { let z = -Infinity; for (const m of M) for (const f of m.f) { const [a, b, c] = f.map(i => m.v[i]), d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]), u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d; if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) z = Math.max(z, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])); } return z; };

test('PHASE41-B: el agua física copia el FONDO (3 mm arriba, invisible), PUDDLE en la orilla y POOL desde 8 cm; la rueda baja al pozo', () => {
  const P = piso('1GRAVEL'), W = agua(9.99), A = AG.aguaFisica([P, W], [W], sup); assert.ok(A.length >= 2); assert.deepEqual([...new Set(A.map(m => m.name.replace(/^\d+/, '')))].sort(), ['POOL', 'PUDDLE']);
  for (const m of A) { assert.ok(m.physOnly, 'no se dibuja'); assert.match(m.name, /^96\d\d(PUDDLE|POOL)$/); assert.ok(parseInt(m.name, 10) <= 2147483647, 'AC lee el número como int32'); }
  for (const [x, y] of [[0.03, 0.02], [0.3, 0.2], [-0.5, 0.31], [0.6, -0.2]]) { const f = altura([P], x, y), q = altura(A, x, y); assert.ok(Math.abs(q - f - 0.003) < 1e-9, `en (${x}, ${y}) sigue el piso exacto + 3 mm: ${q - f}`); }
  const pool = A.filter(m => /POOL/.test(m.name)), pud = A.filter(m => /PUDDLE/.test(m.name));
  assert.ok(altura(pool, 0.03, 0.02) > 0 && altura(pud, 0.03, 0.02) === -Infinity, 'el centro (13 cm) es charco hondo'); assert.ok(altura(pud, 0.8, 0.05) > 0 && altura(pool, 0.8, 0.05) === -Infinity, 'la orilla, poco hondo');
  for (const m of A) for (const v of m.v) assert.ok(Math.abs(v[2] - altura([P], v[0], v[1]) - 0.003) < 1e-6, 'todos los vértices sobre el piso, ninguno a la altura del agua por su cuenta'); assert.equal(altura(A, 1.5, 1.5), -Infinity, 'fuera del agua no hay nada');
  assert.ok(A.st.m2.PUDDLE + A.st.m2.POOL > 1.5 && A.st.m2.PUDDLE + A.st.m2.POOL < Math.PI * 1.21);
  let t = 0; for (const m of A) t += m.f.length; assert.ok(t < 2500, t + ' triángulos');
  // mismos datos para el script de CSP: cada punto cae en el agua visible, con el nivel del agua y la hondura del piso
  const Q = AG.aguaPuntos([W], (x, y) => altura([P], x, y)); assert.ok(Q.length > 40); for (const [tp, x, y, z, r, h] of Q) { assert.equal(tp, 4); assert.equal(z, 9.99); assert.ok(Math.hypot(x, y) < 1.1 && r <= 0.1501); assert.ok(Math.abs(h - (9.99 - altura([P], x, y))) < 1e-9); }
});
test('PHASE41-B: el terreno que sigue debajo de la calzada no junta agua', () => {
  const alto = piso('1GRAVEL', 0), bajo = piso('2GRASS', 0); for (const v of bajo.v) v[2] -= 0.25; const A = AG.aguaFisica([alto, bajo], [agua(9.9)], sup); // agua 10 cm bajo la calzada y 15 cm sobre el terreno
  assert.equal(A.length, 0); assert.ok(AG.aguaFisica([bajo], [agua(9.9)], sup).length > 0, 'sin calzada encima, sí'); assert.equal(AG.aguaPuntos([agua(9.9)], () => 10).length, 0, 'agua enterrada: sin puntos');
});
test('PHASE41-B: nunca mejora el piso (fondo de cuneta, barro), no toca WALL, piedras ni láminas viejas; agua enterrada o película: nada', () => {
  const W = agua(9.99); for (const n of ['3DBOT', '1MUD', '4WALL', '9602PUDDLE']) assert.equal(AG.aguaFisica([piso(n)], [W], sup).length, 0, n);
  const st = piso('2GRAVEL'); st.mat = 'stone'; assert.equal(AG.aguaFisica([st], [W], sup).length, 0);
  assert.equal(AG.aguaFisica([piso('1GRAVEL')], [agua(9.8)], sup).length, 0, 'agua enterrada bajo el piso'); assert.equal(AG.aguaFisica([piso('1GRAVEL', 0)], [agua(10.002)], sup).length, 0, 'película de 2 mm'); assert.equal(AG.aguaFisica([piso('1GRAVEL')], [], sup).length, 0);
  assert.equal(AG.aguaFisica([piso('1GRAVEL')], [W], k => k === 'PUDDLE' || k === 'POOL' ? { mu: .95, damp: 0 } : sup(k)).length, 0, 'control «charco: agarre» en 0: el agua no cambia el agarre');
});
test('PHASE41-B: proyecto nuevo → huellas sólo visuales (mismos charcos y descriptores); proyecto guardado → 9602PUDDLE igual que siempre', () => {
  const o = { ...F.casos.pisos(1.2), rutAt: null }, R = F.Core.buildRoute(o), S0 = globalThis.S;
  try { globalThis.S = { ladosIndep: true }; const v = conDoc(() => AG.aguaMeshes({}, R)); globalThis.S = { ladosIndep: true, fisV2: true }; const n = conDoc(() => AG.aguaMeshes({}, R));
    assert.ok(v.some(m => m.name === '9602PUDDLE') && !n.some(m => /PUDDLE|POOL/.test(m.name))); const h = L => L.map(m => [m.name.replace('9602PUDDLE', 'OBJECTS_AGUA_HUELLA'), m.v.length, JSON.stringify(m.v)]); assert.deepEqual(h(n), h(v)); assert.deepEqual(n.charcos, v.charcos);
    const A = AG.aguaFisica(R.meshes, n.filter(m => /^OBJECTS_AGUA/.test(m.name)), sup); assert.ok(A.length && A.st.triangulos > 50); const L2 = n.filter(m => /^OBJECTS_AGUA/.test(m.name)), PF = AG.aguaPuntos(L2, AG.aguaGround(R, () => NaN, 'fis')), de = t => PF.filter(c => c[0] === t);
    assert.ok(de(2).length > 20 && de(3).length > 50, 'huella y cuneta: ' + [de(2).length, de(3).length]); let mal = 0; const piso_ = R.meshes.filter(m => /^\d/.test(m.name) && !/WALL/.test(m.name) && m.mat !== 'stone'); for (const c of de(2).filter((_, k) => k % 9 === 0)) if (Math.abs(altura(piso_, c[1], c[2]) - (c[3] - c[5])) > 0.02) mal++;
    assert.ok(mal <= de(2).length / 9 * 0.1 + 1, 'hondura declarada = malla física (±2 cm): ' + mal);; assert.ok(A.every(m => m.v.length <= 30003)); const B2 = AG.aguaFisica(R.meshes, n.filter(m => /^OBJECTS_AGUA/.test(m.name)), sup); assert.deepEqual(A.map(m => m.v), B2.map(m => m.v), 'determinista');
  } finally { globalThis.S = S0; }
});
test('PHASE41-B: marca del proyecto — sin «fisica: 2» no cambia nada; nuevo la guarda; surfaces.ini nuevo sin KEY=WALL', () => {
  const app = require('node:fs').readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.match(app, /S\.fisV2 = st\.fisica === 2 \|\| \(st\.fisica == null && !!st\.__nuevoM8\)/); assert.match(app, /S\.fisV2 === true \? \{ fisica: 2 \}/); assert.match(app, /S\.ladosIndep = true; S\.fisV2 = true;/);
  const src = /function surfacesLista\(keys\) \{.*\}/.exec(app)[0], f = v => new Function('aguaFisV2', src + '; return surfacesLista(["GRAVEL", "WALL", "PUDDLE"]);')(() => v);
  assert.deepEqual(f(false), ['ROAD', 'GRASS', 'KERB', 'SAND', 'GRAVEL', 'WALL', 'PUDDLE']); assert.deepEqual(f(true), ['ROAD', 'GRASS', 'KERB', 'SAND', 'GRAVEL', 'PUDDLE']);
});
