// PHASE41-B (23/12/2026): charcos puestos a mano en proyectos nuevos (fisica 2 + relieve 2): el agua nunca pasa del nivel de desborde, y sobre la calzada
// el piso (malla visual = física) tiene un hueco con la forma de los pozos y la hondura pedida. Núcleo y editor reales sobre recorridos SINTÉTICOS. No es AC.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src'), F = require('../tools/m8c2/fixtures.js')(SRC), AG = require('../src/agua.js'), { CHARCOS } = AG;
const { contextoEditor } = require('../tools/estabilidad/nucleo_editor.js');
const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), ED3 = fs.readFileSync(path.join(SRC, 'editor3d.js'), 'utf8');
const bloque = (T, t) => { const i = T.indexOf(t); assert.ok(i >= 0, t); let n = 0; for (let j = T.indexOf('{', i); ; j++) { if (T[j] === '{') n++; else if (T[j] === '}' && --n === 0) return T.slice(i, j + 1); } };
globalThis.pozoZ = new Function(bloque(APP, 'function pozoZ(') + '\nreturn pozoZ;')();
globalThis.relieveV2 = () => globalThis.S.relV2 !== false; globalThis.RELIEF = { A: 1, POZOS: [] };
const filas = new Function(bloque(APP, 'function filasRelieve(').replace(/typeof CHARCOS/, 'typeof globalThis.CHARCOS').replace('CHARCOS.P)', 'globalThis.CHARCOS.P)') + '\nreturn filasRelieve;')(); globalThis.CHARCOS = CHARCOS;
const P = { fwd: (a, b) => [a, b], inv: (x, y) => [x, y] }, N = (ll, prof, x = {}) => ({ k: 'nat', t: 'charco', ll, sd: 7, prof, ...x });
const estado = (placed, x = {}) => (globalThis.S = { fisV2: true, relV2: true, edits: [], placed, base: { P, closed: false }, ...x });
const pozos = (d, s, hw) => RELIEF.POZOS.reduce((a, p) => a + pozoZ(p, d, s, hw), 0);
// el mismo armado que RELIEF.at: relieve − el más hondo entre pozo y hueco
const caso = (km = 1.2, x = {}) => { const o = F.casos.mascara(km); return { ...o, arq: 2, bankAt: () => 0, reliefVer: () => F.RG.versionBandas(),
  reliefAt: (d, s, hw, c) => o.reliefAt(d, s, hw, c) - Math.max(pozos(d, s, hw), CHARCOS.L.length ? CHARCOS.z(d, s, hw) : 0) * Math.min(1, (hw - Math.abs(s)) / 0.5),
  relieve2: true, filasRelieve: filas, charcosGeo: r => CHARCOS.geo(r), charcosResolver: r => CHARCOS.resolver(r), ...x }; };
const enD = (r, d, s) => { let i = 0; while (i < r.n - 2 && r.dist[i + 1] <= d) i++; const u = d - r.dist[i]; return [r.C[i][0] + r.T[i][0] * u - r.T[i][1] * s, r.C[i][1] + r.T[i][1] * u + r.T[i][0] * s]; };
const poner = (r, o) => { const m = { v: [], uv: [], f: [] }, g = AG.aguaGround(r, () => NaN, true), q = AG.aguaFillV2(m, o.ll[0], o.ll[1], CHARCOS.radioAgua(o), o.prof / 100, g); return { m, g, ...q }; };
// borde de la lámina: aristas de una sola cara. Ninguna puede quedar sobre el piso (más que los 4 mm del dibujo)
const colgado = ({ m, g }) => { const B = new Map(); for (const f of m.f) for (let j = 0; j < 3; j++) { const a = f[j], b = f[(j + 1) % 3], k = Math.min(a, b) + ',' + Math.max(a, b); B.set(k, (B.get(k) || 0) + 1); }
  let mx = -Infinity; for (const [k, c] of B) if (c === 1) for (const i of k.split(',')) { const v = m.v[i]; mx = Math.max(mx, v[2] - g(v[0], v[1])); } return mx; };

test('aguaFillV2: en llano o ladera no hay lámina; en un pozo sube hasta lo pedido o hasta el desborde, sin borde en el aire', () => {
  const m = () => ({ v: [], uv: [], f: [] }); for (const g of [() => 5, (x, y) => 5 + 0.08 * x, () => NaN]) { const q = m(); assert.equal(AG.aguaFillV2(q, 0, 0, 2, 0.09, g).n, 0); assert.equal(q.f.length, 0); }
  const v = m(); AG.aguaFill(v, 0, 0, 2, 0.09, () => 5); assert.ok(v.v.every(p => Math.abs(p[2] - 5.094) < 1e-9), 'proyecto guardado: el borde a 9 cm de siempre');
  const pozo = (x, y) => 5 + 0.05 * x - 0.15 * Math.max(0, 1 - (x * x + y * y) / 0.8); let q = m(), r = AG.aguaFillV2(q, 0.1, 0, 2, 0.05, pozo); assert.ok(Math.abs(r.hondura - 0.05) < 1e-9); assert.ok(colgado({ m: q, g: pozo }) <= 0.0041);
  q = m(); r = AG.aguaFillV2(q, 0.1, 0, 2, 0.4, pozo); assert.ok(r.hondura > 0.08 && r.hondura < 0.13, 'se corta en el desborde: ' + r.hondura); assert.ok(colgado({ m: q, g: pozo }) <= 0.0041);
  q = m(); r = AG.aguaFillV2(q, 1.35, 0, 2.6, 0.05, pozo); assert.ok(r.n > 0 && q.v.every(p => Math.hypot(p[0], p[1]) < 1.2), 'clic al lado: el agua corre al pozo');
});
test('sobre la calzada: hueco con la hondura pedida, malla dibujada = física, pared pasable y nada fuera del hueco', () => {
  estado([]); const r0 = F.Core.buildRoute(caso()), L = [[101.3, 0.2, 3], [151.7, -1.1, 9], [210.4, 1.3, 15], [320.9, 0, 6]].map(([d, s, p], i) => N(enD(r0, d, s), p, { sd: 3 + i * 5 }));
  estado(L); const r = F.Core.buildRoute(caso()); assert.equal(CHARCOS.L.length, 4);
  for (const [i, o] of L.entries()) { const q = poner(r, o); assert.ok(q.n > 20, 'con agua ' + i); assert.ok(Math.abs(q.hondura * 100 - o.prof) < 0.25 + 0.05 * o.prof, `pedido ${o.prof}, quedó ${q.hondura * 100}`); assert.ok(colgado(q) <= 0.0045, `borde ${colgado(q)}`);
    const c = CHARCOS.L.find(p => p.k === CHARCOS.clave(o)); assert.ok(c.dep <= 0.02 + 0.2 * c.r + 1e-9); }
  for (const m of r.meshes) if (m.road && m.rs && !m.stones && !m.blend) for (let k = 0; k < m.v.length; k += 3) { const f = m.ri[k], a = Math.floor(f), t = f - a, d = r.dist[a] + (t ? (r.dist[a + 1] - r.dist[a]) * t : 0); assert.ok(Math.abs(r.meshHFis(d, f, m.rs[k]) - m.v[k][2]) < 1e-6, 'altura = malla'); if (Math.abs(d - 60) < 30) assert.ok(Math.abs(r0.meshHFis(d, f, m.rs[k]) - m.v[k][2]) < 1e-9, 'lejos: igual'); }
  // física debajo del agua: PUDDLE en los de poca hondura, POOL en el de 15 cm; y repetible
  const lam = L.map(o => ({ name: 'OBJECTS_AGUA_MANO_1', ...poner(r, o).m })), A = AG.aguaFisica(r.meshes, lam, k => ({ PUDDLE: { mu: .72, damp: .015 }, POOL: { mu: .6, damp: .06 } })[k] || { mu: .9, damp: 0 }); assert.ok(A.st.m2.PUDDLE > 1 && A.st.m2.POOL > 0.3, JSON.stringify(A.st)); assert.ok(A.st.hMax > 0.13 && A.st.hMax < 0.17);
  assert.equal(F.huella(F.Core.buildRoute(caso())), F.huella(r), 'determinista');
});
test('sobre un pozo o un bache hecho a mano llena ese pozo (sin hueco de más); fuera de la calzada y en proyectos guardados no toca la malla', () => {
  estado([]); RELIEF.POZOS = [{ d: 151.3, s: 0.8, r: 0.8, el: 1.5, dep: 0.12, rot: 0.2, v2: 11 }]; try {
    const r0 = F.Core.buildRoute(caso()), h0 = F.huella(r0), o = N(enD(r0, 151.4, 0.7), 20); estado([o]); const r = F.Core.buildRoute(caso()); assert.equal(CHARCOS.L.length, 0); const q = poner(r, o); assert.ok(q.hondura > 0.05 && q.hondura < 0.125, 'llena el pozo: ' + q.hondura); assert.ok(colgado(q) <= 0.0045);
    const fuera = [N(enD(r0, 200, 3.4), 9), N(enD(r0, 240, 9), 9)]; estado(fuera); assert.equal(F.huella(F.Core.buildRoute(caso())), h0, 'cuneta y terreno: el camino no cambia');
    estado([N(enD(r0, 300, 0), 9)]); const con = F.huella(F.Core.buildRoute(caso())); assert.notEqual(con, h0); for (const x of [{ fisV2: false }, { relV2: false }]) { estado([N(enD(r0, 300, 0), 9)], x); globalThis.relieveV2 = () => true; const f = F.huella(F.Core.buildRoute(caso())); globalThis.relieveV2 = () => globalThis.S.relV2 !== false; if (x.fisV2 === false) assert.equal(f, h0, 'sin fisica 2'); else { assert.equal(CHARCOS.on(), false); } }
    estado([N(enD(r0, 400, 0), 9)], { edits: [{ kind: 'pothole', d: 400, len: 5, h: 0.2 }] }); F.Core.buildRoute(caso()); assert.equal(CHARCOS.L.length, 0, 'bache a mano');
  } finally { RELIEF.POZOS = []; }
});
test('edición en vivo: agregar, cambiar, mover y borrar un charco = generar de nuevo; solo se rehace su bloque; mientras se arrastra, no', async () => {
  estado([]); const base = caso(2.4), c = contextoEditor(SRC, { ...base }); c.edExtent = e => [e.d - e.len, e.d + e.len]; c.S.live.ed2 = '[]'; c.CHARCOS = CHARCOS; c.PV.byMesh = new Map(); c.S.live.charR = [];
  Object.assign(c.S, { placed: [], fisV2: true, relV2: true }); c.S.base.P = P; globalThis.S = c.S; const pide = () => c.edCharcosVivo(), r0 = c.S.result.res;
  const o = N(enD(r0, 1203, 0.3), 8); for (const [op, f] of [['agregar', () => c.S.placed.push(o)], ['profundidad', () => { o.prof = 12; }], ['mover', () => { o.ll = enD(r0, 1420, -0.8); }], ['a la cuneta', () => { o.ll = enD(r0, 1420, 6); }], ['volver', () => { o.ll = enD(r0, 600, 0); }], ['borrar', () => c.S.placed.pop()]]) {
    f(); c.OB = { move: {} }; assert.equal(pide(), null, 'arrastrando'); c.OB = {}; const p = pide(); assert.ok(p, op + ' pide rehacer'); await p; const r = c.S.result.res; assert.equal(r.arq2.rango.modo, 'rango', r.arq2.rango.motivo); assert.ok(r.arq2.rango.bloques <= 4, `${op}: ${r.arq2.rango.bloques}`);
    const L1 = JSON.stringify(CHARCOS.L), h = F.huella(r, { sinStats: true }); assert.equal(h, F.huella(F.Core.buildRoute({ ...base, ...c.editFns(), arq: 2 }), { sinStats: true }), op + ' = generar'); assert.equal(JSON.stringify(CHARCOS.L), L1); assert.equal(pide(), null, op + ': sin pedidos de más'); assert.equal(c.S.result.aguaVieja, true); assert.equal(c.regenerado, 0); }
  assert.equal(CHARCOS.L.length, 0);
});
test('app: el agua y su física se hacen de nuevo antes de exportar si hubo ediciones; deshacer y los costados usan el mismo camino', () => {
  assert.match(APP, /await ED\.regen; \} aguaAlDia\(S\.result\)/); assert.match(ED3, /R\.aguaVieja = true; if \(c\.charR\)/); assert.match(bloque(fs.readFileSync(path.join(SRC, 'objetos.js'), 'utf8'), 'function obRefresh('), /edCharcosVivo\(\)/); assert.match(bloque(ED3, 'function edRestore('), /else obRefresh\(\)/);
  const M = n => ({ name: n, v: [], f: [], ...(/^\d+PU|^\d+POOL/.test(n) ? { physOnly: true } : {}) }), R = { mode: 'route', aguaVieja: true, res: {}, charcos: [[4, 0, 0, 0, 1, 1]], meshes: ['1GRAVEL', '9610PUDDLE', '9650POOL', 'OBJECTS_AGUA_POZO', 'OBJECTS_AGUA_MANO_1', 'OBJECTS_BARRO_CUNETA', 'OBJECTS_BARRO_SURCO'].map(M) };
  const f = new Function('aguaFisV2', 'aguaMeshes', 'aguaFisica', 'aguaPuntos', 'aguaGround', 'surfDef', 'pvRemove', 'pvAdd', 'S', 'log', bloque(APP, 'function aguaFondo(') + bloque(APP, 'function aguaAlDia(') + '; return aguaAlDia;');
  const g = v => f(() => v, () => Object.assign([M('OBJECTS_AGUA_POZO')], { charcos: [[1, 5], [4, 6]] }), () => [M('9610PUDDLE')], () => [[4, 7]], () => 0, 0, () => { }, () => { }, {}, () => { }); assert.equal(g(false)(R), false, 'guardado: nada'); assert.equal(g(true)(R), true);
  assert.deepEqual(R.meshes.map(m => m.name), ['1GRAVEL', 'OBJECTS_AGUA_MANO_1', 'OBJECTS_BARRO_SURCO', 'OBJECTS_AGUA_POZO', '9610PUDDLE']); assert.deepEqual(R.charcos, [[1, 5], [4, 7]]); assert.equal(g(true)(R), false, 'una sola vez');
});
