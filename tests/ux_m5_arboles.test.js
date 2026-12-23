// UX M5 (23/12/2026): árboles automáticos editables — núcleo y datos, sin navegador. Bosque SINTÉTICO (tests/helpers/bosque_m5.js).
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const root = path.join(__dirname, '..'), H = require('./helpers/bosque_m5.js'), Core = require(path.join(root, 'src/core.js')), A = require(path.join(root, 'src/arboles.js'));
const F0 = { seed: 7, o: H.O }, igual = (a, b, m) => assert.equal(H.firma(a), H.firma(b), m), J = JSON.stringify;
let base = null; const gen = async (D, x) => H.generar(Core, A, D, x), limpio = async () => base || (base = await gen(null));
// un árbol del bosque que cumpla: num(R, (fl, dr, x, y) => bool)
const num = (R, f, desde = 0) => { const F = R.bosque; for (let i = desde; i < F.n; i++) { const c = Core.arbolCelda(F, F.gx[i], F.gy[i]); if (f(F.fl[i], c.x, c.y, i)) return i; } throw new Error('no hay'); };
const ficha = (R, i) => A.ficha(R.bosque, R.bosque.bib0, i), celda = (R, i) => [R.bosque.gx[i], R.bosque.gy[i]], k = c => A.clave(c[0], c[1]);
const CASOS = { completo3D: f => (f & 511) === 1, conifera: f => (f & 511) === 0, simple: f => (f & 511) === 5, lamina: f => (f & 511) === 9, biblioteca: f => (f & 16) && !(f & 128), arbusto: f => (f & 12) === 0 && (f & 3) === 2 && !(f & 16), seco: f => (f & 32) && !(f & 256), caido: f => (f & 128) !== 0 };

test('sin cambios: el bosque es el de antes de UX M5, bit a bit (también por sectores, sin viento y con límite del bosque)', async () => {
  assert.deepEqual(await H.firmaBosque(Core), ['2b77148fa43568cc', 'b9ecaf285552fa06', 'c4574e1dec018847', 'be87a069856d9e25']); // medido con 904b68f
  const R = await gen(null), m0 = R.meshes.map(m => m.v), b0 = R.bibInstancias; H.aplicar(Core, A, R, null); assert.ok(R.meshes.every((m, i) => m.v === m0[i])); assert.equal(R.bibInstancias, b0); assert.equal(A.activo(R), false);
});

test('un árbol suelto se arma idéntico a como lo dibujó el bosque', async () => {
  const R = await limpio(), F = R.bosque, P = H.porArbol(R, A), T = Core.treeTools({ ...R.t, leafVar: true, lean: H.OP.lean, windAz: 0 }); let n = 0;
  for (let i = 0; i < F.n; i += 7) { const f = ficha(R, i); if (f.f & (16 | 128 | 256)) continue; const s = Core.arbolSuelto(T, F, { gx: f.c[0], gy: f.c[1], fl: f.f, hs: f.h, rm: f.a }), q = JSON.parse(P.get(k(f.c))).filter(x => !/WALL$/.test(x[0])), a = new Map(), b = new Map(); for (const [nm, mat, v] of q) { const kk = nm.split('_')[1] + mat; a.set(kk, (a.get(kk) || []).concat(v)); } for (const p of s.piezas) b.set(p.tag + p.mat, p.v); assert.equal(J([...a].sort()), J([...b].sort())); n++; }
  assert.ok(n > 1000);
});

for (const [nombre, f] of Object.entries(CASOS)) test(`borrar, mover y girar un árbol (${nombre}): los demás no cambian ni un bit; volver es exacto`, async () => {
  const B = await limpio(), P0 = H.porArbol(B, A), i = num(B, f, 3), c = celda(B, i), fi = ficha(B, i), O = Core.arbolCelda(B.bosque, c[0], c[1]), R = await gen(null), tr0 = JSON.parse(P0.get(k(c)) || '[]').some(x => /WALL$/.test(x[0])), nb0 = B.bibInstancias.length;
  const resto = (P, L) => { let n = 0; for (const [kk, t] of P0) { if (L.includes(kk)) continue; assert.equal(P.get(kk), t, 'cambió otro árbol: ' + kk); n++; } assert.equal(n, P0.size - L.filter(x => P0.has(x)).length); };
  // borrar
  let D = A.quitar(null, F0, [c]); let q = H.aplicar(Core, A, R, D); assert.equal(q.quitados, 1); let P = H.porArbol(R, A); assert.ok(!P.has(k(c))); resto(P, [k(c)]); assert.equal(R.bibInstancias.length, nb0 - (fi.f & 256 ? 0 : fi.f & 128 ? 2 : 1)); igual(R, await gen(D), 'en vivo = generar (borrar)');
  assert.ok(R.meshes.every(m => m.v.length && m.f.every(t => t.every(x => x >= 0 && x < m.v.length)) || !m.arb), 'caras válidas');
  // mover cerca del camino, con giro
  const x1 = 451.25, y1 = 14.5; D = A.mover(D, F0, fi, [x1, y1], 30); q = H.aplicar(Core, A, R, D); assert.equal(q.movidos, 1); assert.equal(q.quitados, 0); P = H.porArbol(R, A); resto(P, [k(c)]); igual(R, await gen(D), 'en vivo = generar (mover)');
  const L = JSON.parse(P.get(k(c)) || '[]'), tr = L.filter(x => x[0] === '#WALL'), bib = R.bibInstancias.filter(b => b.hx != null), comp = bib.some(b => b.full === 1); assert.equal(tr.length, (fi.f & 3) === 2 ? 0 : 1, 'tronco con choque en el lugar nuevo');
  if (tr.length) { const v = tr[0][2]; assert.ok(Math.abs(v.slice(0, 16).reduce((a, p) => a + p[0], 0) / 16 - x1) < 1e-6 && Math.abs(v.slice(0, 16).reduce((a, p) => a + p[1], 0) / 16 - y1) < 1e-6); }
  assert.equal(comp, !!(fi.f & 16) || (fi.f & 12) === 8, 'completo de la biblioteca'); assert.ok(bib.length && bib[0].x === x1 && bib[0].y === y1 && bib[0].tipo === fi.b[0] && bib[0].variante === fi.b[1] && Math.abs(bib[0].giro - fi.b[3] - 30) < 1e-9);
  // misma forma: distancias al pie iguales (cuerpo rígido)
  if (!comp && !(fi.f & 128)) { const a = JSON.parse(P0.get(k(c))).filter(x => !/WALL$/.test(x[0])).flatMap(x => x[2]), b = L.filter(x => x[0] !== '#WALL').flatMap(x => x[2]), d = (V, x, y) => V.map(v => Math.hypot(v[0] - x, v[1] - y)).sort((p, r) => p - r); assert.equal(a.length, b.length); const da = d(a, O.x, O.y), db = d(b, x1, y1); assert.ok(da.every((v, j) => Math.abs(v - db[j]) < 1e-6)); }
  // volver
  D = A.restaurar(D, F0, [c]); assert.equal(D, null); H.aplicar(Core, A, R, D); igual(R, B, 'volver = como estaba'); assert.equal(A.activo(R), false);
});

test('una serie de cambios en vivo da lo mismo que generar con el resultado; deshacer hacia atrás es exacto; zona entera y vuelta', async () => {
  const B = await limpio(), R = await gen(null), F = R.bosque, pasos = [[null, H.firma(R)]]; let D = null; const paso = async d => { D = d; H.aplicar(Core, A, R, D); const f = H.firma(R); assert.equal(f, H.firma(await gen(D))); pasos.push([D, f]); };
  const a = num(R, CASOS.completo3D, 5), b = num(R, CASOS.completo3D, a + 1), c = num(R, CASOS.biblioteca, 5), zona = []; for (let i = 0; i < F.n; i++) { const q = Core.arbolCelda(F, F.gx[i], F.gy[i]); if (Math.hypot(q.x - 300, q.y - 60) < 45) zona.push(celda(R, i)); }
  await paso(A.mover(D, F0, ficha(R, a), [200, 20], 0)); await paso(A.mover(D, F0, ficha(R, b), [203, 21], 90)); await paso(A.mover(D, F0, D.g[0].m[0], [500, -30], 10)); await paso(A.mover(D, F0, ficha(R, c), [210, 25], 0)); await paso(A.quitar(D, F0, zona)); assert.ok(zona.length > 150, 'zona: ' + zona.length); await paso(A.quitar(D, F0, [celda(R, b)])); await paso(A.restaurar(D, F0, zona.slice(0, 40)));
  for (const [d, f] of pasos.slice().reverse()) { H.aplicar(Core, A, R, d); assert.equal(H.firma(R), f); } igual(R, B);
  // original(): lo que usa el editor antes de mover el terreno
  H.aplicar(Core, A, R, D); A.original(R); igual(R, B); H.aplicar(Core, A, R, D); assert.equal(H.firma(R), pasos.at(-1)[1]);
});

test('todos los árboles de una celda borrados: la malla sale de la lista (no queda ninguna vacía) y vuelve a su mismo lugar', async () => {
  const B = await limpio(), R = await gen(null), F = R.bosque, todos = []; for (let i = 0; i < F.n; i++) { const c = Core.arbolCelda(F, F.gx[i], F.gy[i]); if (c.x < 180) todos.push(celda(R, i)); }
  const D = A.quitar(null, F0, todos), n0 = R.meshes.length; H.aplicar(Core, A, R, D); assert.ok(R.meshes.length < n0); assert.ok(R.meshes.every(m => m.v.length)); igual(R, await gen(D)); H.aplicar(Core, A, R, null); igual(R, B);
});

test('identidad: otra Variante u otro recorrido no aplican el cambio a nadie y lo informan; al volver, se aplica', async () => {
  const B = await limpio(), i = num(B, CASOS.completo3D), D = A.quitar(A.mover(null, F0, ficha(B, i), [300, 20], 0), F0, [celda(B, i + 1)]);
  const otra = await gen(D, { extra: { seed: 8 } }), otraL = await gen(null, { extra: { seed: 8 } }); igual(otra, otraL); assert.deepEqual([otra.res.ajenos, otra.res.movidos, otra.res.quitados], [2, 0, 0]);
  const lugar = await gen(D, { origen: [-53.9001, -67.9] }); igual(lugar, B); assert.equal(lugar.res.ajenos, 2);
  const D2 = A.quitar(D, { seed: 8, o: H.O }, [celda(otraL, 0)]); assert.equal(D2.g.length, 2); assert.equal((await gen(D2)).res.movidos, 1); assert.equal(A.ajenos(D2, F0), 1); assert.equal(J(A.soloDe(D2, F0)), J(D)); assert.equal(A.sinDe(D2, { seed: 8, o: H.O }).g.length, 1);
});

test('el camino pasa después por el lugar original: el árbol movido sigue, con la misma forma; menos densidad tampoco lo pierde', async () => {
  const B = await limpio(), i = num(B, (f, x, y) => f === 1 && y > 4.5 && x > 100), c = celda(B, i), O = Core.arbolCelda(B.bosque, c[0], c[1]), D = A.mover(null, F0, ficha(B, i), [O.x, O.y + 40], 0), t = H.terreno({ y0: O.y });
  const R = await gen(D, { t }), L = await gen(null, { t }); assert.ok(!H.porArbol(L, A).has(k(c)), 'ahí ya no nace un árbol'); assert.equal(R.res.movidos, 1); const P = H.porArbol(R, A), Q = H.porArbol(L, A); assert.ok(P.has(k(c))); for (const [kk, v] of Q) assert.equal(P.get(kk), v);
  const ralo = await gen(D, { extra: { spacingAt: () => 30 } }); assert.ok(H.porArbol(ralo, A).has(k(c)));
  const nada = await gen(D, { extra: { maxTrees: 0 } }); assert.equal(nada.res.movidos, 0); // estepa: sin árboles
});

test('por sectores: cada sector da las mismas mallas que generando todo (con cambios)', async () => {
  const B = await limpio(), i = num(B, (f, x) => f === 1 && x < 250), j = num(B, (f, x, y) => f === 5 && x > 700 && y > 0), zona = []; for (let n = 0; n < B.bosque.n; n++) { const c = Core.arbolCelda(B.bosque, B.bosque.gx[n], B.bosque.gy[n]); if (c.x > 720 && c.x < 812 && c.y > -92 && c.y < 2) zona.push(celda(B, n)); }
  const D = A.quitar(A.mover(A.mover(null, F0, ficha(B, i), [650, 22], 5), F0, ficha(B, j), [100, -20], 0), F0, zona), T = await gen(D); for (const kS of [0, 1, 2]) { const S = await gen(D, { extra: { ventana: { largo: 300, k: kS } } }); assert.deepEqual(S.meshes.map(m => m.name), T.meshes.map(m => m.name)); S.meshes.forEach((m, n) => { if (!m.fuera) assert.equal(J(H.datos(m)), J(H.datos(T.meshes[n]))); }); assert.equal(J(S.bibInstancias), J(T.bibInstancias)); }
});

test('biblioteca (KN5): al borrar o mover un árbol completo los demás salen iguales; el movido conserva forma, color y variante', async () => {
  const B = await limpio(), i = num(B, CASOS.biblioteca, 4), D = A.mover(null, F0, ficha(B, i), [450, 18], 0), op = { fullDist: 40, fullMax: 100, lean: 1, usnea: 1, leafVar: true, windAz: 0 }, fus = async R => (await H.Bib.instanciasAMallas(R, op));
  const f0 = await fus(B), fM = await fus(await gen(D)), fQ = await fus(await gen(A.quitar(null, F0, [celda(B, i)]))); assert.equal(fM.fusionadas, f0.fusionadas); assert.equal(fQ.fusionadas, f0.fusionadas - 1);
  const V = f => f.meshes.flatMap(m => m.v.map(v => m.mat + v.join())), S0 = new Map(); for (const v of V(f0)) S0.set(v, (S0.get(v) || 0) + 1); let falta = 0; for (const v of V(fQ)) { assert.ok(S0.get(v) > 0, 'vértice que no estaba'); S0.set(v, S0.get(v) - 1); } for (const n of S0.values()) falta += n; assert.ok(falta > 0);
  const b0 = B.bibInstancias[B.bosque.bib[i]], nuevos = V(fM).filter(v => !new Set(V(f0)).has(v)); assert.equal(nuevos.length, falta, 'los mismos vértices y materiales, corridos'); const d = nuevos.map(v => v.replace(/^[a-z]+/, '').split(',').map(Number)); assert.ok(d.every(v => Math.hypot(v[0] - 450, v[1] - 18) < 6), J(b0));
});

test('datos: ida y vuelta, compatibilidad y datos dañados', async () => {
  const B = await limpio(), D = A.quitar(A.mover(null, F0, ficha(B, num(B, CASOS.caido)), [300, 20], 400), F0, [[1, 2], [3, 4]]), av = [], N = A.normalizar(JSON.parse(J(D)), av); assert.deepEqual(N, JSON.parse(J(D))); assert.deepEqual(av, []); assert.equal(D.g[0].m[0].r, 40);
  assert.equal(A.normalizar(undefined), null); assert.equal(A.normalizar(null), null); for (const x of [5, 'x', [], {}, { g: 3 }]) { const a = []; assert.equal(A.normalizar(x, a), null); assert.equal(a.length, 1); }
  const a2 = [], mal = A.normalizar({ v: 1, g: [null, { s: 1.5, o: [0, 0] }, { s: 7, o: [1, 2], q: [1, 2, 1, 2, 3, 'x', 5], m: [{ c: [1, 2], f: 1, r: 5 }, { c: [9, 9], f: 1, p: [NaN, 0] }, { c: [8, 8], f: 9999, r: 1 }, { c: [7, 7], f: 1 }] }] }, a2); assert.equal(a2.length, 1); assert.deepEqual(mal.g, [{ s: 7, o: [1, 2], q: [], m: [{ c: [1, 2], f: 1, r: 5 }] }]);
  assert.equal(A.mover(null, F0, ficha(B, 3), null, 360), null, 'sin mover ni girar no queda nada guardado'); assert.equal(A.etiqueta(null, A.quitar(null, F0, [[1, 2]])), 'Árbol borrado'); assert.equal(A.etiqueta(A.quitar(null, F0, [[1, 2], [3, 4]]), null), '2 árboles devueltos'); assert.equal(A.etiqueta(null, null), null);
  const m1 = A.mover(null, F0, ficha(B, 3), [1, 1], 0); assert.equal(A.etiqueta(null, m1), 'Árbol movido'); assert.equal(A.etiqueta(m1, A.mover(m1, F0, m1.g[0].m[0], [1, 1], 15)), 'Árbol girado'); assert.equal(A.etiqueta(m1, null), 'Árbol devuelto a su lugar'); assert.ok(J(m1).length < 260, 'bytes por árbol movido: ' + J(m1).length);
});
