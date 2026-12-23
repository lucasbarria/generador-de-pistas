// UX M4 (22/12/2026, aprobación UX M8 §4-M4): serruchos a mano y edición de los automáticos. Núcleo, editor por rango, relieve y validación REALES,
// sin navegador. Recorridos sintéticos (tools/m8c2/fixtures.js): no son caminos reales.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const F = require(path.join(ROOT, 'tools', 'm8c2', 'fixtures.js'))(SRC), L = require(path.join(SRC, 'lateral.js')), SR = require(path.join(SRC, 'serrucho.js')), Z7 = require(path.join(SRC, 'm7_zonas.js'));
const { porLado, comparar } = require(path.join(ROOT, 'tools', 'ux_m2', 'lados.js'));
const { contextoEditor } = require(path.join(ROOT, 'tools', 'estabilidad', 'nucleo_editor.js'));
const Core = () => F.Core, ESP = l => l === 'R' ? 'L' : 'R', SG = { L: 1, R: -1 };
const S1 = (x = {}) => ({ kind: 'serr', d0: 200.3, d1: 262.9, h: 0.02, onda: 2, ramp: 8, ...x });
const con = E => ({ lateral: () => L.crear(E), ...(SR.quitados(E) ? { serrAuto: SR.quitados(E) } : {}) });
// el caso «app» más el serrucho automático de frenada (la parte de RELIEF.at que lee c.BZs / c.BZ) y su firma por fila
const CURVAS = km => Array.from({ length: km * 50 + 1 }, (_, k) => [k * 20, 70 * Math.sin(k * 20 / 55) * (0.7 + 0.3 * Math.sin(k * 20 / 400))]); // radios de ~45 a 90 m
const conFrenada = (km, x = {}) => { const o = F.casos.app(km, { pts: CURVAS(km), ...x }), r0 = o.reliefAt, f0 = o.reliefFirma; return { ...o, reliefAt: (d, s, hw, c) => { const b = c.BZs !== undefined ? c.BZs : c.BZ; return r0(d, s, hw, c) + (b > 0.05 ? 0.011 * b * Math.sin(2 * Math.PI * d / 1.8) : 0); },
  reliefFirma: (d, c) => { const q = f0(d, c), k = Math.round((c.BZs !== undefined ? c.BZs : c.BZ) * 1e9); q[0] = (q[0] ^ Math.imul(k, 2654435761)) >>> 0; q[1] = (Math.imul(q[1], 31) + k) >>> 0; return q; } }; };

test('UX M4 fórmula: 0 exacto fuera del tramo, en el borde y, con lado, en el eje y del otro lado; amplitud y separación pedidas; continua', () => {
  for (const lado of [undefined, 'L', 'R']) { const e = S1(lado ? { lado } : {}), em = lado ? 0.35 : 0; let mx = 0;
    for (let d = 195; d < 268; d += 0.11) for (let k = -72; k <= 72; k++) { const s = k * 0.05, z = L.z1(e, d, s, 3.5, 0.01, em);
      if (d <= e.d0 || d >= e.d1 || Math.abs(s) >= 3.5 || (lado && s * SG[lado] <= em)) assert.ok(z === 0, `${lado} d=${d} s=${s}: ${z}`); mx = Math.max(mx, Math.abs(z));
      assert.ok(Math.abs(L.z1(e, d, s + 0.002, 3.5, 0.01, em) - z) < 0.001); assert.ok(Math.abs(L.z1(e, d + 0.002, s, 3.5, 0.01, em) - z) < 0.001); }
    assert.ok(mx > 0.0195 && mx <= 0.02, 'amplitud ' + mx); }
  for (const onda of [1.5, 2, 3.2]) { let n = 0, a = null; for (let d = 200.3; d < 262.9; d += 0.01) { const z = L.z1(S1({ onda }), d, 1.5, 3.5, 0, 0); if (a != null && a < 0 && z >= 0) n++; a = z; } assert.ok(Math.abs(62.6 / n - onda) < 0.1 * onda, `cada ${62.6 / n} m (pedido ${onda})`); }
  assert.equal(L.z1(S1({ off: true, auto: 'f', curva: 9 }), 230, 1, 3.5, 0, 0), 0); assert.equal(L.crear([S1({ off: true, auto: 'f', curva: 9 })]), null);
});

const CASOS = [['app', 2, {}], ['costados', 1, {}], ['pisos', 2, {}], ['mascara', 1, { reliefAt: null, bandClass: null, stones: 0, lines: true, surfaceAt: () => 'ROAD' }]];
for (const [caso, arq, x] of CASOS) test(`UX M4 núcleo, ${caso} arq. ${arq}${x.reliefAt === null ? ' camino liso' : ''}: de un lado no mueve NADA del otro; con los dos, solo la calzada del tramo; la malla física lleva la onda`, () => {
  const o = { ...F.casos[caso](0.35, x), ...F.edits([{ kind: 'bump', d: 60, h: 0.3, len: 9 }]), arq }, A = Core().buildRoute(o), a = porLado(A, A.meshes);
  assert.equal(F.huella(Core().buildRoute({ ...o, lateral: () => L.crear([]) })), F.huella(A), 'sin serruchos: idéntico');
  for (const l of ['L', 'R', null]) { const e = S1(l ? { lado: l } : {}), B = Core().buildRoute({ ...o, ...con([e]) }), b = porLado(B, B.meshes);
    if (l) { for (const k of [ESP(l), 'eje']) { const c = comparar(a[k], b[k]); assert.ok(c.iguales, `${l} ${k}: ${JSON.stringify(c)}`); } assert.ok(a[ESP(l)].length > 1000); assert.ok(comparar(a[l], b[l]).mas > 200); }
    else assert.ok(comparar(a.L, b.L).mas > 200 && comparar(a.R, b.R).mas > 200);
    for (const k of ['C', 'hs', 'W', 'SL', 'SURF', 'SP', 'DL', 'DR', 'EX']) assert.deepEqual(B[k], A[k], k);
    // malla física: la diferencia con la base es la fórmula, vértice por vértice (cada fila de 0,5 m)
    let mx = 0, n = 0; const S = A.SCR.filter(f => Math.abs(f) > 0.3 && Math.abs(f) < 0.8 && (!l || f * SG[l] > 0)).map(f => f * 3.5);
    for (let r = 4 * 101; r < 4 * 131; r++) { const fi = r / 4, i = r >> 2, d = A.dist[i] + (fi - i) * (A.dist[i + 1] - A.dist[i]); for (const s of S) { const dz = B.meshHFis(d, fi, s) - A.meshHFis(d, fi, s); n++; mx = Math.max(mx, Math.abs(dz)); assert.ok(Math.abs(dz - L.z1(e, d, s, 3.5, 0, A.ejeMuerto(fi))) < 1e-9, `d=${d} s=${s}: ${dz}`); } }
    assert.ok(n > 300 && mx > 0.018, `llega a ${mx}`); }
});
test('UX M4 precedencia: sobre un lomo, un bache y huellones (a mano, de los dos lados y de uno) el serrucho se SUMA y no los cambia', () => {
  const otras = [{ kind: 'pothole', lado: 'R', d: 225, h: 0.12, len: 4 }, { kind: 'bump', lado: 'L', d: 240, h: 0.2, len: 8 }, { kind: 'ruts', lado: 'R', d0: 235, d1: 262, D: 0.1 }], sr = S1({ lado: 'R' });
  const o = { ...F.casos.app(0.35), ...F.edits([{ kind: 'bump', d: 230, h: 0.3, len: 9 }]), arq: 2 }, A = Core().buildRoute({ ...o, ...con(otras) }), B = Core().buildRoute({ ...o, ...con([...otras, sr]) }), C = Core().buildRoute({ ...o, ...con([sr, ...otras]) });
  assert.deepEqual(B.hs, A.hs); assert.ok(comparar(porLado(A, A.meshes).L, porLado(B, B.meshes).L).iguales);
  for (let r = 4 * 100; r < 4 * 131; r++) { const d = r / 2, i = Math.floor(r / 4), fi = r / 4, hw = 3.5, X = L.crear(otras), Y = L.crear([...otras, sr]); for (const s of [-1.1, -2.2, -3]) { assert.ok(Math.abs(Y.z(d, s, hw, A.K[i], A.ejeMuerto(fi)) - X.z(d, s, hw, A.K[i], A.ejeMuerto(fi)) - L.z1(sr, d, s, hw, 0, A.ejeMuerto(fi))) < 1e-12); assert.ok(Math.abs(B.meshHFis(d, fi, s) - C.meshHFis(d, fi, s)) < 1e-9, 'el orden no importa'); } }
  // huellones a todo el ancho (columnas propias): el otro lado y las celdas del eje, idénticos
  const o2 = { ...F.casos.mascara(0.35), ...F.edits([]), arq: 2, rutAt: d => d > 180 && d < 300 ? { D: 0.1, tw: 0.78, rw: 0.23 } : null }, P = Core().buildRoute(o2), Q = Core().buildRoute({ ...o2, ...con([sr]) }), p = porLado(P, P.meshes), q = porLado(Q, Q.meshes); for (const k of ['L', 'eje']) assert.ok(comparar(p[k], q[k]).iguales, k); assert.ok(comparar(p.R, q.R).mas > 100);
});

test('UX M4 automáticos: Core.frenadas encuentra las curvas; quitar una deja las demás exactas; el resto del núcleo (BZ de clavos y hielo) no cambia', () => {
  const o = { ...conFrenada(0.6), ...F.edits([]), arq: 2 }, A = Core().buildRoute(o), FR = Core().frenadas(A.K, A.dist, 2), U = FR.filter(c => c.b - c.a > 10); assert.ok(U.length >= 3, 'curvas: ' + FR.length);
  for (const c of U) { assert.ok(c.a >= c.b0 - 1e-6 && c.b <= c.b1 + 1e-6); assert.ok(Math.abs(A.ctxAt(c.ref).BZ - c.pico) < 1e-3 || c.pico < A.ctxAt(c.ref).BZ); }
  const c = U[1], B = Core().buildRoute({ ...o, serrAuto: { f: [c.ref + 9] } }); let cambio = 0;
  for (let d = 0; d < A.total; d += 0.5) { const x = A.ctxAt(d), y = B.ctxAt(d); assert.equal(y.BZ, x.BZ); if (y.BZs !== undefined) { cambio++; assert.ok(d >= c.b0 - 2 && d <= c.b1 + 2, `fuera del alcance: ${d}`); assert.ok(y.BZs < x.BZ); } }
  assert.ok(cambio > 20); assert.equal(F.huella(Core().buildRoute({ ...o, serrAuto: { f: [c.ref + 400000] } })), F.huella(A), 'una referencia que ya no existe no hace nada'); assert.notEqual(F.huella(B), F.huella(A));
  assert.deepEqual(B.meshes.filter(m => !m.road && m.sideVis).length, A.meshes.filter(m => !m.road && m.sideVis).length);
  // reemplazado y solo a la derecha: lo que se le cambie después no toca la izquierda
  const e = { ...SR.deAuto({ ref: c.ref, d0: c.a, d1: c.b, b0: c.b0, b1: c.b1, h: 0.01, onda: 1.8, ramp: 5 }), lado: 'R' }, P = Core().buildRoute({ ...o, ...con([e]) }), Q = Core().buildRoute({ ...o, ...con([{ ...e, h: 0.03, onda: 2.5 }]) }); assert.ok(comparar(porLado(P, P.meshes).L, porLado(Q, Q.meshes).L).iguales); assert.ok(!comparar(porLado(P, P.meshes).R, porLado(Q, Q.meshes).R).iguales);
});

test('UX M4 editor (arquitectura 2): crear, cambiar, tocar / quitar / restaurar un automático por rango = rehacer todo; pocos bloques; los vecinos son los mismos objetos; deshacer vuelve exacto', async () => {
  const base = conFrenada(0.9, { arq: 2 }), c = contextoEditor(SRC, { ...base, width: 7 }), viejas = c.editFns, E = c.S.edits; c.LATERAL = L; c.SERRUCHO = SR;
  c.editFns = () => ({ ...viejas(), ...con(c.S.edits) }); c.edExtent = e => [e.d0, e.d1]; c.S.live.ed2 = '[]'; const h0 = F.huella(c.S.result.res, { sinStats: true });
  const r0 = c.S.result.res, a = Core().frenadas(r0.K, r0.dist, 2).filter(q => q.b - q.a > 10)[2], au = SR.deAuto({ ref: a.ref, d0: a.a, d1: a.b, b0: a.b0, b1: a.b1, h: 0.011, onda: 1.8, ramp: 6 });
  const pasos = [['crear', () => E.push(S1({ d0: 700.2, d1: 750 }))], ['amplitud', () => { E[0].h = 0.03; }], ['separación', () => { E[0].onda = 2.7; }], ['largo', () => { E[0].d1 = 780; }], ['lado', () => { E[0].lado = 'R'; }], ['tocar automático', () => E.push(au)], ['su lado', () => { au.lado = 'L'; }], ['quitarlo', () => { au.off = true; }], ['restaurarlo', () => E.splice(1, 1)], ['eliminar', () => { E.length = 0; }]];
  for (const [op, f] of pasos) { const antes = new Set(c.S.result.res.meshes); f(); await c.liveRoute(); await c.liveCommit(); const r = c.S.result.res, R = r.arq2.rango; assert.equal(R.modo, 'rango', op); assert.ok(R.bloques >= 1 && R.bloques <= 4, `${op}: ${R.bloques} de ${R.total} bloques`);
    assert.equal(F.huella(r, { sinStats: true }), F.huella(Core().buildRoute({ ...base, ...c.editFns(), arq: 2 }), { sinStats: true }), `${op}: = rehacer todo`);
    const SU = new Set(R.sucios); for (const m of r.meshes) if (!SU.has(m.blk)) assert.ok(antes.has(m), `${op}: ${m.name}`); }
  assert.equal(F.huella(c.S.result.res, { sinStats: true }), h0, 'sin ediciones: exactamente lo de antes');
});
test('UX M4 editor (arquitectura 1): un serrucho rehace la calzada y da lo mismo que rehacer todo', async () => {
  const base = F.casos.mascara(0.4), c = contextoEditor(SRC, { ...base, width: 7 }), v = c.editFns; c.LATERAL = L; c.SERRUCHO = SR; c.editFns = () => ({ ...v(), ...con(c.S.edits) }); const h0 = F.huella(c.S.result.res, { sinStats: true });
  c.S.edits.push(S1({ lado: 'R' })); await c.liveRoute(); await c.liveCommit(); assert.equal(F.huella(c.S.result.res, { sinStats: true }), F.huella(Core().buildRoute({ ...base, ...c.editFns() }), { sinStats: true })); assert.notEqual(F.huella(c.S.result.res, { sinStats: true }), h0);
  c.S.edits.length = 0; await c.liveRoute(); await c.liveCommit(); assert.equal(F.huella(c.S.result.res, { sinStats: true }), h0);
});

// ---- datos ----
test('UX M4 datos: valores siempre en rango, lista con automáticos (tal cual, modificado, quitado) y a mano, y a qué lado afecta cada cambio', () => {
  const e = SR.nuevo(300, 310); assert.deepEqual([e.d0, e.d1, e.h, e.onda], [300, 310, 0.012, 1.5]); SR.campo(e, 'h', 9); assert.equal(e.h, L.SERR.h[1]); SR.campo(e, 'onda', 0.7); assert.equal(e.onda, 1.5); SR.campo(e, 'largo', 40); assert.equal(e.d1, 340); SR.campo(e, 'd0', 500); assert.equal(e.d0, 336); SR.campo(e, 'd1', 1e9, 800); assert.equal(e.d1, 800); SR.campo(e, 'h', NaN); assert.equal(e.h, L.SERR.h[1]);
  const A = [{ ref: 100, d0: 60, d1: 120, b0: 30, b1: 140, h: 0.01, onda: 1.8, ramp: 9 }, { ref: 110, d0: 121, d1: 150, b0: 40, b1: 160, h: 0.006, onda: 1.7, ramp: 9 }, { ref: 900, d0: 860, d1: 930, b0: 830, b1: 940, h: 0.01, onda: 1.8, ramp: 9 }], m = { ...SR.deAuto(A[1]), h: 0.02 }, q = { ...SR.deAuto(A[2]), off: true };
  assert.deepEqual(SR.lista(A, [m, q, S1()]).map(x => [x.tipo, x.d0]), [['auto', 60], ['mod', 121], ['manual', 200.3], ['off', 860]]); assert.deepEqual(SR.quitados([m, q, S1()]), { f: [110, 900] }); assert.equal(SR.quitados([S1()]), null);
  const mL = { ...m, lado: 'L' }; assert.equal(SR.ladoCambio(mL, [m], [mL]), 'los dos'); assert.equal(SR.ladoCambio(mL, [mL], [{ ...mL, h: 0.03 }]), 'L'); assert.equal(SR.ladoCambio(mL, [], [mL]), 'los dos'); assert.equal(SR.ladoCambio(S1({ lado: 'R' }), [], []), 'R');
  assert.deepEqual(SR.autosCambio([m], [q]), [[40, 160], [830, 940]]); assert.deepEqual(SR.autosCambio([m], [{ ...m, h: 0.01 }]), []); assert.deepEqual(SR.suelta(q), { kind: 'serr', d0: 860, d1: 930, h: 0.01, onda: 1.8, ramp: 9 });
});
test('UX M4 proyecto: el serrucho pasa la validación al abrir, los datos dañados se descartan con aviso y al cambiar la extensión de largada se corre entero', () => {
  const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), i = app.indexOf('const PROYECTO_SCHEMA'), PV = new Function('LATERAL', app.slice(i, app.indexOf('</proyecto_valida>', i)).replace(/\/\/[^\n]*$/, '') + '\nreturn ProyectoValida;')(L);
  const au = SR.deAuto({ ref: 500, d0: 450, d1: 520, b0: 420, b1: 540, h: 0.01, onda: 1.8, ramp: 9 }), E = [S1(), S1({ lado: 'R' }), au, { ...au, off: true }], P = e => ({ app: 'generador-de-pistas', schema: 2, edits: e }), v = PV.validar(P(E)); assert.ok(v.ok, JSON.stringify(v.errores)); assert.deepEqual(v.proyecto.edits, E);
  const m = PV.validar(P([S1({ h: 3 }), S1({ onda: 0.2 }), S1({ onda: undefined }), S1({ lado: 'X' }), { ...au, auto: 'q' }, { ...au, curva: undefined }, E[1]])); assert.ok(m.ok); assert.deepEqual(m.proyecto.edits, [E[1]]); assert.ok(m.avisos.length >= 1);
  const X = JSON.parse(JSON.stringify(E)); assert.equal(Z7.correrEdiciones(X, 100), 4); assert.deepEqual([X[2].d0, X[2].d1, X[2].curva, X[2].b0, X[2].b1], [550, 620, 600, 520, 640]); assert.deepEqual(Z7.migrarEdiciones(E, 60, 160)[2], X[2]);
});
test('UX M4 relieve de la app: RELIEF.at usa BZs cuando está (y solo para el serrucho); la medida que muestra el panel es la del camino', () => {
  const t = fs.readFileSync(path.join(__dirname, 'ux08_geo_interruptores.test.js'), 'utf8'), corte = t.indexOf('\ntest('), cab = t.slice(0, corte), M = new Function('require', '__dirname', cab + '\nreturn { cargar, C };')(require, __dirname);
  const todo = M.cargar(new Set(['serrucho'])), R = todo.RELIEF, c = { ...M.C, BZ: 0.8, key: undefined }, z = (d, x) => R.at(d, 0.4, 3.5, { ...c, ...x }); let mx = 0, dif = 0;
  for (let d = 500; d < 560; d += 0.05) { assert.equal(z(d, { BZs: 0.8 }), z(d, {})); assert.equal(z(d, { BZs: 0 }), z(d, { BZ: 0 })); mx = Math.max(mx, Math.abs(z(d, {}) - z(d, { BZs: 0 }))); if (z(d, { BZs: 0.3 }) !== z(d, {})) dif++; }
  const m = R.serrFrenada(530, todo.GEO_DEF.corrug); assert.ok(dif > 100); assert.ok(Math.abs(m.amp * 0.8 - mx) < 0.15 * mx, `panel ${m.amp * 0.8} · camino ${mx}`); assert.ok(m.onda >= 1.6 && m.onda <= 2);
});
