// UX M3 (22/12/2026, aprobación UX M8 §4-M3): pincel de terreno. Núcleo real (Core.buildRoute, buildTerrain, patchTerrain) sin navegador.
// Regla dura: con «Proteger el camino», ningún punto del terreno que toque el camino cambia, bit a bit. Recorridos sintéticos (tools/m8c2/fixtures.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const SRC = path.join(__dirname, '..', 'src'), F = require(path.join(__dirname, '..', 'tools', 'm8c2', 'fixtures.js'))(SRC), PZ = require(path.join(SRC, 'pincel.js')), Core = F.Core;
const LAT0 = -53.8, LON0 = -67.9, KY = 111194.9266, KX = KY * Math.cos(LAT0 * Math.PI / 180), P = { fwd: (la, lo) => [(lo - LON0) * KX, (la - LAT0) * KY], inv: (x, y) => [LAT0 + y / KY, LON0 + x / KX] };
const NAT = (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170) + 0.002 * x, BASE = { P, h0: 100, natural: NAT };
const R = Core.buildRoute({ ...F.casos.app(0.7), ...F.edits([]), arq: 2 });
const bbox = { minx: -200, miny: -200, maxx: 900, maxy: 560 };
const OPT = (x = {}) => ({ bbox, res: 4, margin: 150, segs: R.segs, height: NAT, heightS: NAT, flat: 6, blend: 12, depth: 0.15, edgeFix: true, ladosIndep: true, ...x });
const eje = (d, lat) => { let i = 0; while (i < R.n - 2 && R.dist[i + 1] <= d) i++; const u = d - R.dist[i]; return [R.C[i][0] + R.T[i][0] * u - R.T[i][1] * lat, R.C[i][1] + R.T[i][1] * u + R.T[i][0] * lat]; };
const trazo = (o, r, k, pts, x = {}) => { const s = PZ.codificar({ o, r, k, ...x }, pts, P); if (o === 'a' && x.a == null) { const q = PZ.puntos(s, P)[0]; s.n = +(NAT(q[0], q[1]) + 100).toFixed(3); s.a = s.n; } return s; };
const K = t => PZ.crear({ v: 1, t }, BASE);
const nodo = (T, x, y) => Math.round((y - bbox.miny) / 4) * T.nx + Math.round((x - bbox.minx) / 4);
// puntos de la grilla de algún triángulo que pisa lo que ocupa el camino (borde de la calzada + costado de ese lado), con su proyección exacta
function delCamino(T) { const S = new Set(), res = 4; for (const s of R.segs) { const vx = s[2] - s[0], vy = s[3] - s[1], L = Math.hypot(vx, vy) || 1; for (let u = 0; u <= 1; u += 0.5) for (const [g, xe] of [[1, s[14]], [-1, s[15]]]) for (let e = 0; e <= s[6] + xe; e += 0.8) { const x = s[0] + vx * u - vy / L * g * e, y = s[1] + vy * u + vx / L * g * e, i = Math.floor((x - bbox.minx) / res), j = Math.floor((y - bbox.miny) / res); for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) S.add((j + b) * T.nx + i + a); } } return S; }
const TRAZOS = () => [trazo('s', 25, 6, [eje(150, 30), eje(200, 26), eje(260, 34)]), trazo('b', 18, 4, [eje(330, -28)]), trazo('s', 30, 9, [eje(400, 0), eje(470, 5)]), trazo('z', 40, 1, [eje(180, 30), eje(260, 25)]), trazo('a', 25, 1, [eje(560, -35), eje(600, -30)])];

test('datos: compactos, redondeados una sola vez, validados; un dato malo se descarta con aviso y no rompe', () => {
  const s = trazo('s', 20, 1.5, Array.from({ length: 400 }, (_, i) => [i * 0.7, 30 * Math.sin(i / 60)])); assert.ok(JSON.stringify(s).length < 260, JSON.stringify(s)); assert.equal(PZ.motivo(s), null);
  const q = PZ.puntos(s, P); assert.ok(Math.hypot(q.at(-1)[0] - 279.3, q.at(-1)[1] - 30 * Math.sin(399 / 60)) < 0.1, 'el último punto queda donde se soltó'); assert.deepEqual(PZ.puntos(JSON.parse(JSON.stringify(s)), P), q);
  const av = [], n = PZ.normalizar({ v: 1, t: [s, { ...s, r: 1e9 }, { ...s, o: 'constructor' }, { ...s, k: NaN }, { ...s, p: [1.5, 2] }, null, { ...s, extra: 1 }] }, av); assert.equal(n.t.length, 2); assert.equal(av.length, 5); assert.deepEqual(n.t[1], s, 'sin campos desconocidos');
  assert.equal(PZ.normalizar(null), null); assert.equal(PZ.normalizar({ v: 1, t: [] }), null); assert.equal(PZ.crear(null, BASE), null);
});

test('camino protegido: los triángulos que tocan el camino y lo enterrado, bit a bit; afuera cambia, sin escalones', async () => {
  const A = await Core.buildTerrain(OPT()), B = await Core.buildTerrain(OPT({ pincel: K(TRAZOS()) })), C = delCamino(A); let n = 0, mx = 0, esc = 0;
  for (const k of C) if (A.need[k]) { assert.ok(Object.is(A.H[k], B.H[k]), 'nodo ' + k); n++; } assert.ok(n > 1500, 'nodos del camino: ' + n);
  const D = k => B.H[k] - A.H[k]; for (let j = 0; j < A.ny - 1; j++) for (let i = 0; i < A.nx - 1; i++) { const k = j * A.nx + i; if (!A.need[k]) continue; mx = Math.max(mx, Math.abs(D(k))); for (const q of [k + 1, k + A.nx]) if (A.need[q]) esc = Math.max(esc, Math.abs(D(k) - D(q)) / 4); }
  assert.ok(mx > 3, 'cambio máximo ' + mx); assert.ok(esc < 1.25, 'pendiente agregada máxima ' + esc.toFixed(2)); assert.deepEqual(A.need, B.need, 'sin agujeros');
  // sin costuras: el mismo punto de la grilla tiene la misma altura en todas las mallas (sectores) que lo usan
  const Z = new Map(); let rep = 0; for (const m of B.meshes) m.gk.forEach((k, v) => { const z = m.v[v][2]; if (Z.has(k)) { rep++; assert.ok(Object.is(Z.get(k), z)); } else Z.set(k, z); assert.ok(Object.is(z, B.H[k])); }); assert.ok(rep > 100);
  // sin el campo (o una lista vacía): el terreno de siempre
  assert.deepEqual((await Core.buildTerrain(OPT({ pincel: K([]) }))).H, A.H);
});

test('subir y bajar: la intensidad son metros en el centro; dos pasadas se suman; aplanar llega a la altura pedida', async () => {
  const c = eje(300, 90), T = async t => Core.buildTerrain(OPT({ pincel: K(t) })), A = await Core.buildTerrain(OPT()), k = nodo(A, ...c), x = bbox.minx + (k % A.nx) * 4, y = bbox.miny + Math.floor(k / A.nx) * 4, p = [[x, y]];
  const d = async t => (await T(t)).H[k] - A.H[k];
  assert.ok(Math.abs(await d([trazo('s', 20, 2, p)]) - 2) < 0.02); assert.ok(Math.abs(await d([trazo('b', 20, 2, p)]) + 2) < 0.02); assert.ok(Math.abs(await d([trazo('s', 20, 2, p), trazo('s', 20, 2, p)]) - 4) < 0.05); assert.ok(Math.abs(await d([trazo('s', 20, 2, p), trazo('b', 20, 2, p)])) < 1e-4);
  const n = +(NAT(x, y) + 100).toFixed(3), B = await T([trazo('s', 25, 3, p), trazo('a', 30, 1, p, { n, a: n + 1 })]); for (const [a, b] of [[0, 0], [8, 0], [0, -8]]) assert.ok(Math.abs(B.H[nodo(B, x + a, y + b)] - (n + 1 - 100)) < 0.03);
  // pasar dos veces por el mismo lugar SIN soltar no se suma (una pincelada = un cambio)
  assert.ok(Math.abs(await d([trazo('s', 20, 2, [[x, y], [x + 40, y], [x, y]])]) - 2) < 0.02);
});

test('tarea completa: elevar y suavizar una zona junto al camino', async () => {
  const A = await Core.buildTerrain(OPT()), sube = [trazo('s', 22, 5, [eje(200, 40), eje(260, 40)])], B = await Core.buildTerrain(OPT({ pincel: K(sube) })), Z = [...sube, trazo('z', 45, 1, [eje(190, 40), eje(270, 40)]), trazo('z', 45, 1, [eje(190, 40), eje(270, 40)])], C = await Core.buildTerrain(OPT({ pincel: K(Z) }));
  const rug = T => { let s = 0, n = 0; for (let j = 1; j < A.ny - 1; j++) for (let i = 1; i < A.nx - 1; i++) { const k = j * A.nx + i; if (Math.abs(B.H[k] - A.H[k]) < 0.05) continue; const l = T.H[k - 1] + T.H[k + 1] + T.H[k - A.nx] + T.H[k + A.nx] - 4 * T.H[k]; s += l * l; n++; } return Math.sqrt(s / n); };
  const c = nodo(A, ...eje(230, 40)); assert.ok(B.H[c] - A.H[c] > 4); assert.ok(C.H[c] - A.H[c] > 2, 'suavizar no borra la loma: ' + (C.H[c] - A.H[c])); const r0 = rug(A), r1 = rug(B), r2 = rug(C); assert.ok(r2 < 0.7 * r1, `curvatura: antes ${r0}, elevada ${r1}, suavizada ${r2}`);
  for (const k of delCamino(A)) if (A.need[k]) assert.ok(Object.is(A.H[k], C.H[k]));
  // una ladera pareja no se mueve al suavizar, tampoco junto al camino (donde faltan vecinos) ni contra el borde del terreno
  const rampa = (x, y) => 0.07 * x - 0.04 * y, O = OPT({ height: rampa, heightS: rampa, edgeFix: false, segs: [[-5000, -5000, -4998, -5000, 0, 0, 3.5, 0, 0, 0, 0]], margin: Infinity }), q = PZ.codificar({ o: 'z', r: 80, k: 1 }, [[-150, 100], [100, 100]], P), S0 = await Core.buildTerrain(O), S1 = await Core.buildTerrain({ ...O, pincel: PZ.crear({ v: 1, t: [q] }, { ...BASE, natural: rampa }) }); let mx = 0; S0.H.forEach((h, k) => { mx = Math.max(mx, Math.abs(h - S1.H[k])); }); assert.ok(mx < 1e-4, 'ladera: ' + mx);
});

test('en vivo = generar: agregar, quitar del medio, deshacer (el mismo número) y vista previa con la misma fórmula', async () => {
  const L = TRAZOS(), T = await Core.buildTerrain(OPT()), H0 = T.H.slice(), o = OPT(); let act = null;
  const poner = t => { const nu = t.length ? { v: 1, t } : null, D = PZ.diferencia(act, nu, BASE, 4); o.pincel = PZ.crear(nu || { v: 1, t: [] }, { ...BASE, vacio: true }); let n = 0; for (const z of D.zonas) n += Core.patchTerrain(T, o, z, D.libre ? 'libre' : 'pincel').changed.length / 2; act = nu; return n; };
  for (let i = 1; i <= L.length; i++) { // vista previa de la pincelada i antes de consolidarla
    const G = Core.terrenoPincel(T, { ...o, pincel: PZ.crear(act || { v: 1, t: [] }, { ...BASE, vacio: true }) }).con(L[i - 1]), prev = T.H.slice(); for (let j = 0; j < T.ny; j++) for (let k = 0; k < T.nx; k++) if (T.need[j * T.nx + k]) prev[j * T.nx + k] = G.altura(k, j);
    assert.ok(poner(L.slice(0, i)) > 0); assert.deepEqual(T.H, (await Core.buildTerrain(OPT({ pincel: K(L.slice(0, i)) }))).H, 'en vivo = generar, ' + i); let d = 0; for (let k = 0; k < prev.length; k++) if (prev[k] !== T.H[k]) d++; assert.equal(d, 0, 'vista previa = consolidado, ' + i); }
  const sin2 = [L[0], L[2], L[3], L[4]]; poner(sin2); assert.deepEqual(T.H, (await Core.buildTerrain(OPT({ pincel: K(sin2) }))).H, 'quitar una del medio');
  poner(L); poner([]); assert.deepEqual(T.H, H0, 'deshacer todo: exactamente el terreno de antes');
  const zona = PZ.diferencia(null, { t: [L[1]] }, BASE, 4).zonas; assert.equal(zona.length, 1); assert.ok(zona[0].maxx - zona[0].minx < 40, 'solo la zona de la pincelada');
});

test('sin proteger: puede tapar el camino (lo pide el usuario); el borde del terreno generado no se mueve nunca', async () => {
  const c = eje(300, 0), A = await Core.buildTerrain(OPT()), k = nodo(A, ...c), B = await Core.buildTerrain(OPT({ pincel: K([trazo('s', 20, 3, [c], { libre: 1 })]) })), C = await Core.buildTerrain(OPT({ pincel: K([trazo('s', 20, 3, [c])]) }));
  assert.ok(B.H[k] - A.H[k] > 2.5); assert.ok(Object.is(C.H[k], A.H[k]));
  const borde = []; for (let j = 0; j < A.ny; j++) for (let i = 0; i < A.nx; i++) { const q = j * A.nx + i; if (A.need[q] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const I = i + a, J = j + b; return I < 0 || J < 0 || I >= A.nx || J >= A.ny || !A.need[J * A.nx + I]; })) borde.push(q); }
  const L = [150, 250, 350, 450].map(d => trazo('b', 90, 8, [eje(d, 150), eje(d, -150)], { libre: 1 })), D = await Core.buildTerrain(OPT({ pincel: K(L) })); let mv = 0; D.H.forEach((h, q) => { if (h !== A.H[q]) mv++; }); assert.ok(mv > 1000); assert.ok(borde.every(q => Object.is(A.H[q], D.H[q])));
});

test('el trazado se mueve o cambia la elevación: la pincelada queda en su lugar, el camino nuevo queda protegido y «Aplanar» avisa el corrimiento', async () => {
  const L = [trazo('s', 25, 6, [eje(200, 45), eje(260, 45)])], R2 = Core.buildRoute({ ...F.casos.app(0.7), ...F.edits([{ kind: 'shape', d: 230, r: 120, dx: -R.T[115][1] * 40, dy: R.T[115][0] * 40 }]), arq: 2 }), o = OPT({ segs: R2.segs });
  const A = await Core.buildTerrain(o), B = await Core.buildTerrain({ ...o, pincel: K(L) }); const a = R2.segs, T = { ...A }; const i0 = R.segs; let n = 0; R.segs = a; for (const k of delCamino(T)) if (A.need[k]) { assert.ok(Object.is(A.H[k], B.H[k])); n++; } R.segs = i0; assert.ok(n > 1500);
  let mx = 0; B.H.forEach((h, k) => { mx = Math.max(mx, h - A.H[k]); }); assert.ok(mx > 1, 'la loma sigue ahí, al lado del camino nuevo: ' + mx);
  const s = trazo('a', 25, 1, [eje(300, 80)]), K2 = PZ.crear({ v: 1, t: [s] }, { ...BASE, natural: (x, y) => NAT(x, y) + 7 }); assert.equal(K2.corridos.length, 1); assert.ok(Math.abs(K2.corridos[0].dz - 7) < 0.01); assert.ok(Math.abs(K2.T[0].alt - (s.a - 100 + 7)) < 0.01); assert.equal(K([s]).corridos.length, 0);
  assert.ok(Math.abs(PZ.crear({ v: 1, t: [s] }, { ...BASE, h0: 90, natural: (x, y) => NAT(x, y) + 10 }).T[0].alt - (s.a - 90)) < 1e-9, 'otra altura base del modelo: misma altura sobre el mar');
});

test('tamaño y costo con muchas pinceladas: 1000 en un tramo ocupan menos de 150 KB', () => {
  const t = Array.from({ length: 1000 }, (_, i) => trazo('sbza'[i % 4], 20, i % 4 < 2 ? 1.5 : 0.8, Array.from({ length: 25 }, (_, j) => [i * 40 + j * 3, 40 + 12 * Math.sin(j / 4 + i)]))), kb = JSON.stringify({ v: 1, t }).length / 1024; assert.ok(kb < 150, kb.toFixed(0) + ' KB'); assert.equal(PZ.normalizar({ v: 1, t }).t.length, 1000);
});

test('horizonte: sin pincel, la altura del terreno de siempre; con pincel, nunca por encima del terreno ni del de antes', async () => {
  const A = await Core.buildTerrain(OPT()), B = await Core.buildTerrain(OPT({ pincel: K(TRAZOS()) })), hA = Core.terrainHeightFn(A, bbox, 4), hB = Core.terrainHeightFn(B, bbox, 4), mA = Core.terrenoMenorFn(A, bbox, 4), mB = Core.terrenoMenorFn(B, bbox, 4); let sube = 0, baja = 0, n = 0;
  for (let y = bbox.miny + 1.3; y < bbox.maxy; y += 5.7) for (let x = bbox.minx + 1.7; x < bbox.maxx; x += 5.3) { const a = hA(x, y), b = hB(x, y), m = mB(x, y); assert.ok(Object.is(mA(x, y), a)); if (a == null) { assert.equal(m, null); continue; } n++;
    assert.ok(m <= b + 1e-9 && m <= a + 1e-6 && Math.abs(m - Math.min(a, b)) < 1e-6 + Math.abs(a - b), `x=${x} y=${y}`); if (b > a + 0.5) { sube++; assert.ok(Math.abs(m - a) < 1e-6, 'bajo la loma: la altura de antes'); } if (b < a - 0.5) { baja++; assert.ok(Math.abs(m - b) < 1e-6, 'en el hueco: baja con él'); } }
  assert.ok(n > 5000 && sube > 20 && baja > 5, `${n} ${sube} ${baja}`);
});
