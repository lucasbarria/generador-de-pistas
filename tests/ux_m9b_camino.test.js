// UX M9-B (22/12/2026): camino de los proyectos nuevos: 4 m fijos y peralte automático, medidos sobre la MALLA (no sobre el control), y salida
// idéntica bit a bit para los proyectos guardados. Recorridos sintéticos (tools/ux_m9b/recorridos.js): no son caminos reales.
// Son pruebas de GEOMETRÍA en node: no son una prueba de manejo en Assetto Corsa.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const F = require(path.join(ROOT, 'tools', 'm8c2', 'fixtures.js'))(SRC), Q = require(path.join(ROOT, 'tools', 'ux_m9b', 'recorridos.js'));
const { contextoEditor } = require(path.join(ROOT, 'tools', 'estabilidad', 'nucleo_editor.js'));
const { costuras, terrenoDe } = require(path.join(ROOT, 'tools', 'geo_validador.js'));
const Core = F.Core, app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
const grab = s => { const i = app.indexOf(s); assert.ok(i >= 0, 'no encuentro ' + s); let d = 0, j = app.indexOf('{', i + s.length - 1); for (; j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) break; } return app.slice(i, j + 1); };
// bankAt / widthAt / peralteAuto REALES de la app (editFns de app.js con S inyectado)
const editFns = (edits, o, camV2) => new Function('S', 'PHOTOMAT', 'latFn', 'SALTO_FORMAS', 'ED_OFFSET', grab('function editFns(') + '\nreturn editFns;')({ edits, camV2, base: { h0: 0 } }, { rutAt: () => null, rutZoneAt: () => null }, () => null, [], new Set())(o, 1000, false);
const NUEVO = { width: 4, autoBank: 4, surface: 'gravel' };
const deApp = (edits, o = NUEVO, camV2 = true) => { const { widthAt, bankAt, peralteAuto } = editFns(edits, o, camV2); return { widthAt, bankAt, ...(peralteAuto ? { peralteAuto } : {}) }; };
const liso = { height: () => 0, hSmooth: 0, reliefAt: null, stones: 0 };
const ruta = (n, edits = [], x = {}, o = NUEVO) => Core.buildRoute({ ...F.casos.mascara(1), ...liso, pts: Q.puntos(Q.PLANOS[n]), width: o.width, arq: 2, ...deApp(edits, o), ...x });
const mx = a => a.reduce((p, q) => Math.max(p, q), -Infinity), mn = a => a.reduce((p, q) => Math.min(p, q), Infinity);
const cambio = L => mx(L.slice(1).map((q, k) => Math.abs(q.grados - L[k].grados) / (q.d - L[k].d)));

test('ancho: 4 m en cada fila de la malla de la calzada, en recta y en curva', () => {
  for (const n of Object.keys(Q.PLANOS)) { const L = Q.filas(ruta(n)); assert.ok(L.length > 150, n + ' ' + L.length);
    for (const q of L) assert.ok(Math.abs(q.ancho - 4) < 0.005, `${n} d=${q.d}: ${q.ancho}`); }
});
test('ancho cambiado a mano (6 m en un tramo): llega a la malla y el resto sigue en 4 m', () => {
  const L = Q.filas(ruta('recta', [{ kind: 'width', d0: 200, d1: 300, w: 6 }]));
  for (const q of L) { if (q.d > 220 && q.d < 280) assert.ok(Math.abs(q.ancho - 6) < 0.005, q.d + ': ' + q.ancho); if (q.d < 180 || q.d > 320) assert.ok(Math.abs(q.ancho - 4) < 0.005, q.d + ': ' + q.ancho); }
});
test('peralte: izquierda baja el borde izquierdo, derecha el derecho, son espejo; recta = 0 exacto', () => {
  const I = Q.filas(ruta('izquierda')), D = Q.filas(ruta('derecha'));
  assert.ok(mn(I.map(q => q.grados)) < -3 && mx(I.map(q => q.grados)) < 1e-9, 'izquierda'); assert.ok(mx(D.map(q => q.grados)) > 3 && mn(D.map(q => q.grados)) > -1e-9, 'derecha');
  for (let k = 0; k < I.length; k++) assert.ok(Math.abs(I[k].grados + D[k].grados) < 1e-6);
  for (const q of Q.filas(ruta('recta'))) assert.equal(q.izq[2] - q.der[2], 0);
  for (const L of [I, D]) for (const q of L) if (q.d < 130 || q.d > 390) assert.ok(Math.abs(q.grados) < 1e-9, 'lejos de la curva: ' + q.d);
});
test('peralte: nunca pasa el máximo, crece con la curvatura y cambia de a poco', () => {
  const pico = {}; for (const n of Object.keys(Q.PLANOS)) { const L = Q.filas(ruta(n)); pico[n] = mx(L.map(q => Math.abs(q.grados))); assert.ok(pico[n] <= 4 + 1e-6, n + ' ' + pico[n]);
    assert.ok(cambio(L) <= (/enlazadas|muestrario/.test(n) ? 0.2 : 0.1) + 1e-6, `${n}: ${cambio(L)} °/m`); }
  assert.ok(pico.recta === 0 && pico.recta_curva > 0.7 && pico.recta_curva < pico.izquierda && pico.izquierda < pico.horquilla, JSON.stringify(pico)); assert.ok(pico.horquilla > 3.8);
});
test('peralte en curvas enlazadas: pasa por cero una sola vez en cada cambio de sentido, sin rebotes', () => {
  const L = Q.filas(ruta('enlazadas')).filter(q => Math.abs(q.grados) > 1e-6); let cruces = 0, giros = 0;
  for (let k = 1; k < L.length; k++) if (Math.sign(L[k].grados) !== Math.sign(L[k - 1].grados)) cruces++;
  for (let k = 2; k < L.length; k++) { const a = L[k - 1].grados - L[k - 2].grados, b = L[k].grados - L[k - 1].grados; if (Math.abs(a) > 1e-6 && Math.abs(b) > 1e-6 && Math.sign(a) !== Math.sign(b)) giros++; }
  assert.equal(cruces, 2); assert.equal(giros, 3, 'un pico por curva');
});
test('peralte por piso: menos en tierra, barro, nieve e hielo; el cambio de piso adentro de una curva no hace un escalón', () => {
  const p = k => mx(Q.filas(ruta('horquilla', [], { surfaceAt: () => k })).map(q => Math.abs(q.grados))), v = ['GRAVEL', 'ROAD', 'CLAY', 'SNOW', 'MUD', 'ICE'].map(p);
  assert.ok(Math.abs(v[0] - v[1]) < 1e-6 && v[1] > v[2] && v[2] > v[3] && v[3] > v[4] && v[4] > v[5] && v[5] < 1.5, v.join());
  assert.ok(cambio(Q.filas(ruta('izquierda', [], { surfaceAt: d => d > 250 ? 'ICE' : 'GRAVEL' }))) <= 0.1 + 1e-6);
});
test('un quiebre suelto del trazado del mapa (5°) casi no peralta', () => {
  const P = []; for (let d = 0; d <= 200; d += 20) P.push([d, 0]); for (let d = 20; d <= 200; d += 20) P.push([200 + d * Math.cos(5 * Math.PI / 180), d * Math.sin(5 * Math.PI / 180)]);
  assert.ok(mx(Q.filas(ruta('recta', [], { pts: P })).map(q => Math.abs(q.grados))) < 0.8);
});
test('el peralte hecho a mano manda (también 0° y en contra) y afuera sigue el automático', () => {
  const auto = Q.filas(ruta('izquierda'));
  for (const deg of [0, 6, -8]) { const L = Q.filas(ruta('izquierda', [{ kind: 'bank', d0: 235, d1: 275, abs: true, deg }]));
    for (let k = 0; k < L.length; k++) { if (L[k].d > 253 && L[k].d < 257) assert.ok(Math.abs(L[k].grados - deg) < 0.02, `${deg}: ${L[k].grados}`); if (L[k].d < 215 || L[k].d > 295) assert.equal(L[k].grados, auto[k].grados); } }
});
test('bordes: la calzada peraltada cierra con la banquina, la cuneta y el terreno (mismas costuras que sin peralte)', async () => {
  for (const n of ['enlazadas', 'horquilla']) { const x = { ...F.casos.app(1), ...liso, height: (x, y) => 1.5 * Math.sin(x / 60) * Math.cos(y / 70), pts: Q.puntos(Q.PLANOS[n]), width: 4, arq: 2 };
    const A = Core.buildRoute({ ...x, ...deApp([]) }), B = Core.buildRoute({ ...x, bankAt: () => 0 }), sep = (i, j) => Math.abs(A.dist[i] - A.dist[j]);
    assert.ok(mx(A.SL.map(Math.abs)) > 0.06 && mx(B.SL.map(Math.abs)) === 0);
    for (let i = 0; i < A.n; i++) for (const sd of [1, -1]) { const p = A.SP[i][sd > 0 ? 0 : 1].pts[0]; assert.ok(Math.abs(p[0]) < 1e-9 && Math.abs(p[1] - A.surfH(i, sd * A.W[i] / 2)) < 1e-9, `borde ${i}`); }
    const a = costuras(A, sep, 40), b = costuras(B, sep, 40); for (const k of Object.keys(a)) if (typeof a[k] === 'number') assert.ok(a[k] <= b[k] * 1.1 + 0.02 * (Math.abs(b[k]) > 5 ? 100 : 1), `${n} ${k}: ${a[k]} con peralte, ${b[k]} sin`);
    const esc = { args: x }, ta = await terrenoDe(Core, esc, A), tb = await terrenoDe(Core, esc, B); assert.ok(ta.bordes > 100);
    assert.ok(ta.terrenoMenosBordeMin >= tb.terrenoMenosBordeMin - 0.15 && Math.abs(ta.terrenoMenosBordeMed - tb.terrenoMenosBordeMed) < 0.05 && ta.separados5cm <= tb.separados5cm + 3, `${n}: ${JSON.stringify([ta, tb])}`); }
});
test('edición local = regeneración, y mover una curva no cambia el peralte del resto', async () => {
  const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 60 * Math.sin(d / 90)]);
  const base = { ...F.casos.mascara(1, { arq: 2 }), pts, width: 4, surfaceAt: () => 'GRAVEL' }, c = contextoEditor(SRC, { ...base }), viejas = c.editFns; c.edRutSig = () => '[]';
  c.editFns = () => ({ ...viejas(), ...deApp(c.S.edits) }); c.edExtent = e => e.d !== undefined ? [e.d - (e.r || e.len), e.d + (e.r || e.len)] : [e.d0, e.d1];
  const r0 = Core.buildRoute({ ...base, ...c.editFns(), cache: c.S.live.cache }); c.S.result.res = r0; c.S.result.meshes = [...r0.meshes]; c.S.live.ed2 = '[]'; const SL0 = r0.SL.slice(), D0 = r0.dist.slice();
  const E = c.S.edits, mid = r0.total / 2;
  for (const [op, f] of [['curva', () => E.push({ kind: 'shape', d: mid, dx: 3, dy: 6, r: 60 })], ['peralte', () => E.push({ kind: 'bank', d0: mid - 300, d1: mid - 240, abs: true, deg: 5 })], ['ancho', () => E.push({ kind: 'width', d0: mid + 200, d1: mid + 260, w: 5 })], ['borrar', () => E.splice(1, 1)]]) {
    f(); await c.liveRoute(); await c.liveCommit(); const r = c.S.result.res; assert.equal(r.arq2.rango.modo, 'rango', op + ' ' + r.arq2.rango.motivo);
    assert.equal(F.huella(r, { sinStats: true }), F.huella(Core.buildRoute({ ...base, ...c.editFns() }), { sinStats: true }), op);
    if (op === 'curva') { let otros = 0; for (let i = 0; i < r.n; i++) if (Math.abs(D0[i] - mid) > 60 + Core.PERALTE.ALCANCE + 30) assert.equal(r.SL[i], SL0[i], 'estación ' + D0[i]); else if (r.SL[i] !== SL0[i]) otros++; assert.ok(otros > 10); } }
});

// ---- proyectos guardados: huellas (sha256 de toda la salida del núcleo) tomadas con el código de e21bbfc ----
const HUELLAS = [
  ['mascara', 1, '81dc37d4ad21f3a4348579cbd1bd0e10ca8d54b3dba3cacdc7a7f7d1acc924bc'],
  ['mascara', 2, 'd1641bfa16ea853e2f2873c59721a8510d34f6aefa24c18924cf5c08ce6edacc'],
  ['app', 2, '7ee3596ce9a6ec1d5dc038a18aa8dc387b7f71ca3c7f00004e2474918d87c66f'],
  ['costados', 1, 'bda90953964dec6ed0a0e069ee0d8da01b7fd1561f69d36c4d29cc3f08414eb2'],
  ['pisos', 2, '2e3ca3b4bd9862da8ff97a2c07beba90cb75a04dcbffce3b0cb6071bbd86d4cb'],
];
for (const [caso, arq, h] of HUELLAS) test(`proyecto guardado, ${caso} arq. ${arq}: salida del núcleo idéntica bit a bit a e21bbfc (7 m, 4° con la fórmula vieja y un tramo a mano)`, () => {
  const { widthAt } = { widthAt: F.edits([{ kind: 'width', d0: 300, d1: 380, w: 8.4 }]).widthAt }, fn = editFns([{ kind: 'width', d0: 300, d1: 380, w: 8.4 }, { kind: 'bank', d0: 500, d1: 560, abs: true, deg: -3 }], { width: 7, autoBank: 4 }, false);
  assert.equal(fn.peralteAuto, undefined); for (let d = 0; d < 700; d += 7) assert.equal(fn.widthAt(d), widthAt(d));
  const o = { ...F.casos[caso](0.7, { ...F.edits([{ kind: 'width', d0: 300, d1: 380, w: 8.4 }, { kind: 'bump', d: 200, h: 0.4, len: 12 }]), arq }), widthAt: fn.widthAt, bankAt: (d, k, hw) => hw === undefined ? fn.bankAt(d, k) : fn.bankAt(d, k) };
  assert.equal(F.huella(Core.buildRoute(o)), h);
});
test('proyecto guardado con 0°: peralte cero; máscara del piso igual', () => {
  const fn = editFns([], { width: 7, autoBank: 0 }, false); for (const k of [0, 0.01, -0.05]) assert.equal(fn.bankAt(10, k), 0); assert.equal(fn.peralteAuto, undefined);
  const RG = F.RG, v0 = RG.versionBandas(), a = []; for (let d = 0; d < 40; d += 3.1) for (let s = -3.4; s < 3.5; s += 0.4) a.push(RG.at(d, s, 3.5)); RG.angosto = true;
  try { let k = 0; for (let d = 0; d < 40; d += 3.1) for (let s = -3.4; s < 3.5; s += 0.4) assert.deepEqual(RG.at(d, s, 3.5), a[k++], '7 m: nada cambia'); assert.notEqual(RG.versionBandas(), v0); } finally { RG.angosto = false; } assert.equal(RG.versionBandas(), v0);
});
test('calzada de 4 m (máscara): el cordón y el banco de ripio no tapan la huella de afuera', () => {
  const RG = F.RG; RG.setCurves(null); const pisa = () => { let t = 0, n = 0; for (let d = 0; d < 400; d += 0.5) for (const s of [-0.85, 0.85, -1.05, 1.05]) { t += RG.at(d, s, 2).windrow; n++; } return t / n; };
  const antes = pisa(); RG.angosto = true; try { const q = pisa(); assert.ok(q < 0.5 * antes, `${q} contra ${antes}`); } finally { RG.angosto = false; }
});

// ---- estado del proyecto (funciones reales de app.js con un DOM mínimo) ----
function pagina() { const el = (type, value) => ({ type, value, checked: value === true, dataset: {}, style: {} }), els = { width: el('number', '4'), autoWidth: el('checkbox', false), autobank: el('number', '4') }, S = {};
  const i = app.indexOf('const CAMINO_NUEVO'), j = app.indexOf('function opt()', i), api = new Function('S', 'document', app.slice(i, j) + '\nreturn { caminoV2, caminoEstado, caminoVolver, caminoNuevo, caminoCargar };')(S, { getElementById: id => els[id] || null });
  const abrir = st => { for (const [k, v] of Object.entries(st.inputs)) if (els[k]) { if (els[k].type === 'checkbox') els[k].checked = v; else els[k].value = v; delete els[k].dataset.manual; } api.caminoCargar(st); };
  return { S, els, abrir, ...api, ver: () => [els.width.value, els.autoWidth.checked, els.autobank.value, api.caminoV2()] }; }
test('estado: página nueva y recorrido nuevo = 4 m, sin satélite, peralte 4°; lo escrito a mano se respeta y deshacer vuelve atrás', () => {
  const p = pagina(); assert.deepEqual(p.ver(), ['4', false, '4', true]);
  p.abrir({ inputs: { width: '7', autoWidth: true, autobank: '0' } }); assert.deepEqual(p.ver(), ['7', true, '0', false]);
  const q = p.caminoEstado(); p.caminoNuevo(); assert.deepEqual(p.ver(), ['4', false, '4', true]); p.caminoVolver(q); assert.deepEqual(p.ver(), ['7', true, '0', false]);
  p.els.width.value = '5.5'; p.els.width.dataset.manual = '1'; p.caminoNuevo(); assert.deepEqual(p.ver(), ['5.5', false, '4', true]);
});
test('estado: proyecto guardado sin el campo conserva lo suyo aunque le falten datos; el nuevo se reabre igual', () => {
  const p = pagina(); p.abrir({ inputs: {} }); assert.deepEqual(p.ver(), ['7', true, '0', false]); p.abrir({ inputs: { width: '', autobank: '3', autoWidth: false } }); assert.deepEqual(p.ver(), ['7', false, '3', false]);
  assert.deepEqual([p.els.width.defaultValue, p.els.autoWidth.defaultChecked, p.els.autobank.defaultValue], ['7', true, '0'], 'campo vacío o reset: los de su época');
  p.abrir({ camino: 2, inputs: { width: '5', autoWidth: false, autobank: '2.5' } }); assert.deepEqual(p.ver(), ['5', false, '2.5', true]); p.abrir({ __nuevoM8: true, inputs: {} }); assert.deepEqual(p.ver(), ['4', false, '4', true]);
});
test('pantalla inicial y plantilla: los mismos valores de proyecto nuevo', () => {
  const c = require(path.join(SRC, 'inicio_m8.js')).mapearInicio({ km: 5 }).controles; assert.deepEqual([c.width, c.autoWidth, c.autobank], ['4', false, '4']);
  const t = fs.readFileSync(path.join(SRC, 'template.html'), 'utf8'); assert.match(t, /id="width" type="number" value="4"/); assert.match(t, /id="autobank" type="number" value="4"/); assert.match(t, /id="autoWidth">/);
});
