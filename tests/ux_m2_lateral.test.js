// UX M2 (22/12/2026, aprobación UX M8 §4-M2): lomos, baches y huellones de UN lado. Regla dura: el lado contrario queda idéntico bit a bit.
// Núcleo, editor por rango, agua y app reales, sin navegador. Recorridos sintéticos (tools/m8c2/fixtures.js): no son caminos reales.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const F = require(path.join(ROOT, 'tools', 'm8c2', 'fixtures.js'))(SRC), L = require(path.join(SRC, 'lateral.js')), HUE = require(path.join(SRC, 'huellones.js'));
const { porLado, comparar } = require(path.join(ROOT, 'tools', 'ux_m2', 'lados.js'));
const { contextoEditor } = require(path.join(ROOT, 'tools', 'estabilidad', 'nucleo_editor.js'));
const Core = () => F.Core, ESP = l => l === 'R' ? 'L' : 'R', SG = { L: 1, R: -1 };
// todas las formas nuevas del lado l
const EDS = l => [{ kind: 'bump', lado: l, d: 150.7, h: 0.3, len: 8 }, { kind: 'pothole', lado: l, d: 220.9, h: 0.15, len: 1.6, w: 1.2, lat: SG[l] * 1.4 }, { kind: 'bump', lado: l, d: 398, h: 0.2, len: 6, w: 1.6, rot: 25 },
  { kind: 'ruts', lado: l, d0: 290, d1: 350, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: 10 }, { kind: 'ruts', lado: l, d0: 480, d1: 540, D: 0.1, lat: SG[l] * 2 }];
const con = E => ({ lateral: () => L.crear(E) });

test('UX M2 fórmula: 0 exacto en el eje, del otro lado y fuera de la calzada; altura completa en su lado; continua', () => {
  for (const l of ['L', 'R']) for (const e of EDS(l)) { const [a, b] = L.ext(e); let mx = 0;
    for (let d = a - 3; d <= b + 3; d += 0.13) for (let k = -80; k <= 80; k++) { const s = k * 0.05, z = L.z1(e, d, s, 3.5, 0.012);
      if (s * SG[l] <= 0 || Math.abs(s) >= 3.5 || d <= a || d >= b) assert.ok(z === 0, `${e.kind} ${l} d=${d} s=${s}: ${z}`);
      mx = Math.max(mx, Math.abs(z)); const z2 = L.z1(e, d, s + 0.002, 3.5, 0.012); assert.ok(Math.abs(z2 - z) < 0.006, `escalón en s=${s}: ${z} → ${z2}`); }
    assert.ok(mx > 0.9 * (e.h || 0.09), `${e.kind}: llega a ${mx}`); }
  assert.ok(Math.abs(L.z1(EDS('R')[0], 150.7, -1.75, 3.5, 0) - 0.3) < 1e-9, 'altura exacta en el centro');
});
test('UX M2: sin campos nuevos no hay nada lateral (null) y rot / lat en 0 no cuentan', () => {
  assert.equal(L.crear([{ kind: 'bump', d: 10, h: 1, len: 5 }, { kind: 'ruts', d0: 1, d1: 50 }, { kind: 'pothole', d: 4, h: 1, len: 2, lat: 0, rot: 0 }, { kind: 'width', d0: 0, d1: 9, w: 7 }]), null);
  assert.equal(L.motivo({ lado: 'X' }) != null, true); assert.equal(L.motivo({ lado: 'L', rot: 90 }) != null, true); assert.equal(L.motivo({ lado: 'L', lat: 2, rot: -30 }), null);
  const e = L.ponerLado({ kind: 'bump', lado: 'L', lat: 1.2, w: 2 }, 'R'); assert.equal(e.lat, -1.2); assert.deepEqual(L.ponerLado(e, null), { kind: 'bump' });
});
test('UX M2 columnas: orden estricto, puntas, eje y sus vecinas fijos y las del otro lado con el mismo número', () => {
  const S0 = Array.from({ length: 21 }, (_, k) => (-1 + 2 * k / 20) * 3.5); S0[10] = 0;
  for (const l of ['L', 'R']) { const X = L.crear(EDS(l)); for (let d = 140; d < 545; d += 0.7) { const p = X.cols(d, 3.5, 0.01), S = L.columnas(S0, p); for (let k = 1; k < 21; k++) assert.ok(S[k] > S[k - 1], `d=${d}`);
    for (let k = 0; k < 21; k++) if (k === 0 || k === 20 || Math.abs(k - 10) < 2 || S0[k] * SG[l] <= 0) assert.ok(Object.is(S[k], S0[k]), `d=${d} k=${k}`); } }
});

// ---- salida real del núcleo: calzada, cunetas, banquinas, taludes, bandas pintadas, piedras, calcos, piel del barro ----
const CASOS = [['app', 2, {}], ['costados', 1, {}], ['pisos', 2, {}], ['pisos', 1, {}], ['mascara', 2, { rodadas: { on: true, seed: 4, trafico: 1.2 } }], ['mascara', 1, { reliefAt: null, bandClass: null, stones: 0, lines: true, surfaceAt: () => 'ROAD' }], ['app', 2, { reliefAt: null, reliefFirma: null, stones: 0 }]];
for (const [caso, arq, x] of CASOS) test(`UX M2 núcleo, ${caso} arq. ${arq}${x.reliefAt === null ? ' camino liso' : ''}: el lado contrario idéntico bit a bit (triángulos con posición, UV, clase física y material)`, () => {
  const o = { ...F.casos[caso](0.7, x), ...F.edits([{ kind: 'bump', d: 60, h: 0.3, len: 9 }]), arq }, A = Core().buildRoute(o), a = porLado(A, A.meshes);
  for (const l of ['R', 'L']) { const B = Core().buildRoute({ ...o, ...con(EDS(l)) }), b = porLado(B, B.meshes), c = comparar(a[ESP(l)], b[ESP(l)]), propio = comparar(a[l], b[l]);
    assert.ok(a[ESP(l)].length > 5000); assert.ok(c.iguales, `${l}: ${JSON.stringify(c)}`); assert.ok(propio.mas > 200, 'el lado editado cambió'); const e = comparar(a.eje, b.eje); assert.ok(e.iguales, `${l}, triángulos que cruzan el eje (calcos, líneas): ${JSON.stringify(e)}`);
    // eje, perfiles laterales y ancho: iguales de los DOS lados (la edición no sale de la calzada)
    for (const k of ['C', 'hs', 'W', 'SL', 'SURF', 'SP', 'DL', 'DR', 'EX']) assert.deepEqual(B[k], A[k], k);
    // altura que leen calcos y agua: igual del otro lado; del suyo, la forma pedida
    for (let d = 100; d < 560; d += 1.3) for (const m of [0, 0.4, 1.3, 2.7, 3.3]) { const s = -SG[l] * m; assert.ok(Object.is(B.meshH(d, d / 2, s), A.meshH(d, d / 2, s)), `meshH d=${d} s=${s}`); }
    const k = Math.round(150.7 / 2 * 4) / 4, dz = B.meshH(k * 2, k, SG[l] * 1.75) - A.meshH(k * 2, k, SG[l] * 1.75); assert.ok(Math.abs(dz - 0.3) < 0.01, `lomo de 0,30 m: ${dz}`); }
});
test('UX M2 sobre huellones a todo el ancho (columnas que cruzan el eje, también en curva): el otro lado y las celdas del eje idénticos', () => {
  const o = { ...F.casos.mascara(0.7), ...F.edits([]), arq: 2, rutAt: d => d > 120 && d < 420 ? { D: 0.1, tw: 0.78 + 0.05 * Math.sin(d / 9), rw: 0.23 } : null }, A = Core().buildRoute(o), a = porLado(A, A.meshes); assert.ok(a.eje.length > 500, 'hay celdas que cruzan el eje: ' + a.eje.length);
  assert.ok(A.ejeMuerto(130) > 0.5 && Math.abs(A.ejeMuerto(250) - 0.15 * 3.5) < 1e-5);
  for (const l of ['L', 'R']) { const B = Core().buildRoute({ ...o, ...con([{ kind: 'bump', lado: l, d: 122, h: 0.3, len: 14 }, { kind: 'ruts', lado: l, d0: 180, d1: 300, D: 0.12 }, { kind: 'pothole', lado: l, d: 418, h: 0.2, len: 9 }]) }), b = porLado(B, B.meshes);
    for (const k of [ESP(l), 'eje']) { const c = comparar(a[k], b[k]); assert.ok(c.iguales, `${l} ${k}: ${JSON.stringify(c)}`); } assert.ok(comparar(a[l], b[l]).mas > 200); }
});
test('UX M2 malla: la altura de los vértices es la fórmula (visual = física) y el huellón queda entero en la malla', () => {
  const E = EDS('R'), X = L.crear(E), o = { ...F.casos.app(0.7), ...F.edits([]), arq: 2 }, A = Core().buildRoute(o), B = Core().buildRoute({ ...o, ...con(E) }); let n = 0, hondo = 0;
  for (const m of B.meshes) { if (!m.road || !m.ds || m.stones) continue; for (let v = 0; v < m.v.length; v++) { const [d, s] = m.ds[v]; if (!X.toca(d - 0.01, d + 0.01)) continue; const fi = m.ri[v], i = Math.floor(fi), hw = (A.W[i] + (A.W[Math.min(A.n - 1, i + 1)] - A.W[i]) * (fi - i)) / 2, k = A.K[i] + (A.K[Math.min(A.n - 1, i + 1)] - A.K[i]) * (fi - i);
      const z = X.z(d, s, hw, k, A.ejeMuerto(fi)); if (Math.abs(s) > hw - 0.02) continue; const rel = o.reliefAt(d, s, hw, B.ctxAt(d)), base = A.surfH(i, s) + ((A.surfH(Math.min(A.n - 1, i + 1), s) - A.surfH(i, s)) * (fi - i)); assert.ok(Math.abs(m.v[v][2] - base - rel - z) < 1e-6, `d=${d} s=${s}`); if (d > 305 && d < 335) hondo = Math.min(hondo, z); n++; } }
  assert.ok(n > 1000); assert.ok(hondo < -0.1, 'fondo del huellón ' + hondo);
  const cls = porLado(B, B.meshes.filter(m => m.road && !m.stones)).R.length; assert.ok(cls > 0);
});
test('UX M2 editar cada lado por separado: con los dos editados, cambiar o borrar uno no mueve el otro', () => {
  const o = { ...F.casos.app(0.7), ...F.edits([]), arq: 2 }, I = EDS('L'), D = EDS('R'), dos = Core().buildRoute({ ...o, ...con([...I, ...D]) }), a = porLado(dos, dos.meshes);
  const D2 = D.map(e => ({ ...e, h: e.h && e.h * 1.5, D: e.D && e.D * 0.6 }));
  for (const E of [[...I, ...D2], I, [...D2.slice(1), ...I]]) { const B = Core().buildRoute({ ...o, ...con(E) }); assert.ok(comparar(a.L, porLado(B, B.meshes).L).iguales, 'cambió la izquierda'); }
});
test('UX M2 cuneta por lado (ya existía): cuneta, banquina y talud de la izquierda dejan la derecha y la calzada idénticas', () => {
  for (const [caso, arq] of [['app', 2], ['costados', 1], ['pisos', 2]]) { const o = { ...F.casos[caso](0.7), ...F.edits([]), arq }, A = Core().buildRoute(o), a = porLado(A, A.meshes, { uv: arq === 2 });
    // arquitectura 1: el ancho de textura de las bandas pintadas es el máximo acumulado de los DOS costados (SB_W): la geometría y la física del
    // otro lado no cambian, su UV sí. En la arquitectura 2 el ancho es por pieza y lado (M8-C2): idéntico también en UV.
    for (const l of ['L', 'R']) { const q = { t: 1, ditch: 0.55, wf: 1.4, berm: 0.8, talud: 1.2, alto: null, eros: null, suav: null }, B = Core().buildRoute({ ...o, sectionAt: (d, sd) => sd === SG[l] && d > 60 && d < 640 ? { ...q, t: Math.min(1, (d - 60) / 6, (640 - d) / 6) } /* largo: donde el borde es de tipo D (sin cuneta) la profundidad no hace nada, como siempre */ : null });
      const b = porLado(B, B.meshes, { uv: arq === 2 }), c = comparar(a[ESP(l)], b[ESP(l)]); assert.ok(c.iguales, `${caso} ${l}: ${JSON.stringify(c)}`); assert.ok(comparar(a[l], b[l]).mas > 50);
      const cal = m => m.road && !m.stones; assert.deepEqual(porLado(B, B.meshes, { filtro: cal }), porLado(A, A.meshes, { filtro: cal }), 'calzada'); } }
});

// ---- editor real: por rango = rehacer todo; deshacer = volver exacto ----
test('UX M2 editor (arquitectura 2): crear, cambiar, otro lado y borrar por rango = rehacer todo; el otro lado y los bloques vecinos no cambian; deshacer vuelve exacto', async () => {
  const base = F.casos.app(2, { arq: 2 }), c = contextoEditor(SRC, { ...base, width: 7 }); c.LATERAL = L; const viejas = c.editFns, E = c.S.edits;
  c.editFns = () => ({ ...viejas(), offsetAt: d => 0, ...(c.S.edits.some(L.es2D) ? con(c.S.edits) : {}) });
  c.edExtent = e => L.es2D(e) ? L.ext(e) : [e.d0 ?? e.d - e.len, e.d1 ?? e.d + e.len]; c.S.live.ed2 = JSON.stringify(E);
  const lado = (r, l) => porLado(r, c.S.result.meshes)[l], izq0 = lado(c.S.result.res, 'L'), h0 = F.huella(c.S.result.res, { sinStats: true });
  const pasos = [['crear', () => E.push({ kind: 'bump', lado: 'R', d: 901.1, h: 0.3, len: 1.6 })], ['altura', () => { E[0].h = 0.4; }], ['huellón', () => E.push({ kind: 'ruts', lado: 'R', d0: 1100, d1: 1180, D: 0.12 })], ['profundidad', () => { E[1].D = 0.2; }]];
  for (const [op, f] of pasos) { const antes = new Set(c.S.result.res.meshes); f(); await c.liveRoute(); await c.liveCommit(); const r = c.S.result.res, R = r.arq2.rango; assert.equal(R.modo, 'rango', op); assert.ok(R.bloques <= 2, `${op}: ${R.bloques} bloques`);
    const full = Core().buildRoute({ ...base, ...c.editFns(), arq: 2 }); assert.equal(F.huella(r, { sinStats: true }), F.huella(full, { sinStats: true }), `${op}: = rehacer todo`);
    assert.ok(comparar(izq0, lado(r, 'L')).iguales, `${op}: izquierda`); const S = new Set(R.sucios); for (const m of r.meshes) if (!S.has(m.blk)) assert.ok(antes.has(m), `${op}: ${m.name}`); }
  const der = lado(c.S.result.res, 'R'); E.push({ kind: 'bump', lado: 'L', d: 901.1, h: 0.2, len: 6 }); await c.liveRoute(); await c.liveCommit(); assert.ok(comparar(der, lado(c.S.result.res, 'R')).iguales, 'agregar a la izquierda no toca la derecha');
  E.length = 0; await c.liveRoute(); await c.liveCommit(); assert.equal(F.huella(c.S.result.res, { sinStats: true }), h0, 'sin ediciones: exactamente lo de antes');
});
test('UX M2 editor (arquitectura 1): una edición de un lado rehace la calzada (no se queda en el camino rápido de alturas)', async () => {
  const base = F.casos.mascara(0.8), c = contextoEditor(SRC, { ...base, width: 7 }); c.LATERAL = L; const v = c.editFns; c.editFns = () => ({ ...v(), ...(c.S.edits.some(L.es2D) ? con(c.S.edits) : {}) });
  const a = porLado(c.S.result.res, c.S.result.meshes); c.S.edits.push({ kind: 'bump', lado: 'R', d: 400, h: 0.3, len: 8 }); c.editFns = () => ({ ...v(), offsetAt: () => 0, ...con(c.S.edits) }); await c.liveRoute(); await c.liveCommit();
  const b = porLado(c.S.result.res, c.S.result.meshes); assert.ok(comparar(a.L, b.L).iguales); assert.ok(comparar(a.R, b.R).mas > 50, 'la derecha cambió');
});

// ---- agua ----
test('UX M2 agua: un lomo, bache o huellón a la derecha no cambia ningún charco de la izquierda (antes compartían la secuencia al azar) ni de las cunetas', () => {
  const { aguaMeshes } = require(path.join(SRC, 'agua.js')), prev = [globalThis.document, globalThis.TEX];
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: 'lluvia' } : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) }; globalThis.TEX = { puddle: {} };
  try { const o = { ...F.casos.pisos(1.2), rutAt: null }; const A = Core().buildRoute(o), wa = aguaMeshes({}, A);
    for (const l of ['R', 'L']) { const E = [...EDS(l), { kind: 'ruts', lado: l, d0: 680, d1: 960, D: 0.15 }, { kind: 'bump', lado: l, d: 800, h: 0.3, len: 30 }], B = Core().buildRoute({ ...o, ...con(E) }), wb = aguaMeshes({}, B);
      // cada charco (abanico o tira) es de un lado u otro: triángulos con todos los vértices de ese lado
      const a = porLado(A, wa), b = porLado(B, wb), c = comparar(a[ESP(l)], b[ESP(l)]); assert.ok(a[ESP(l)].length > 100, 'hay charcos: ' + a[ESP(l)].length); assert.ok(c.iguales, `${l}: ${JSON.stringify(c)}`); assert.equal(b[l].length, a[l].length, 'los del lado editado siguen siendo los mismos charcos'); assert.ok(!comparar(a[l], b[l]).iguales, 'y siguen a la malla'); }
  } finally { [globalThis.document, globalThis.TEX] = prev; }
});

test('UX M2 agua: en proyectos nuevos (ladosIndep: 1) cambiar la cuneta de un lado no cambia los charcos del otro ni los de las huellas; sin el campo, la secuencia de siempre', () => {
  const { aguaMeshes } = require(path.join(SRC, 'agua.js')), prev = [globalThis.document, globalThis.TEX, globalThis.S];
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: 'lluvia' } : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) }; globalThis.TEX = { puddle: {} };
  try { const o = { ...F.casos.pisos(1.2), rutAt: null }, A = Core().buildRoute(o); globalThis.S = { ladosIndep: false }; const v0 = JSON.stringify(aguaMeshes({}, A)); globalThis.S = {}; assert.equal(JSON.stringify(aguaMeshes({}, A)), v0);
    globalThis.S = { ladosIndep: true }; const a = porLado(A, aguaMeshes({}, A)); assert.ok(a.L.length > 100 && a.R.length > 100);
    for (const l of ['L', 'R']) { const B = Core().buildRoute({ ...o, sectionAt: (d, sd) => sd === SG[l] && d > 100 && d < 900 ? { t: 1, ditch: 0.6, wf: 1.3, berm: null, talud: null, alto: null, eros: null, suav: null } : null }), b = porLado(B, aguaMeshes({}, B)); assert.ok(comparar(a[ESP(l)], b[ESP(l)]).iguales, l); assert.ok(!comparar(a[l], b[l]).iguales); }
  } finally { [globalThis.document, globalThis.TEX, globalThis.S] = prev; }
});

// ---- app: editFns, huellones automáticos, proyecto ----
const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), grab = s => { const i = app.indexOf(s); let d = 0, j = app.indexOf('{', app.indexOf(')', i)); for (; j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) break; } return app.slice(i, j + 1); };
const H3 = require('./helpers/m3_huellones.js');
function fns(S, RUTS) { const f = new Function('S', 'Core', 'LATERAL', 'HUE', 'RUTS', `const ED_OFFSET = new Set(['raise', 'bump', 'pothole', 'jump', 'rasante', 'cattle']), SALTO_FORMAS = [];\n${grab('function latFn()')}\n${grab('function editFns(')}\nreturn editFns;`)(S, F.Core, L, HUE, RUTS); return f({ width: 7, autoBank: 0, surface: 'gravel' }, 3000, false); }
test('UX M2 app: editFns pasa «lateral» solo si hay ediciones de un lado; esas no mueven el eje y las demás quedan igual', () => {
  const uno = { kind: 'bump', d: 100, h: 0.5, len: 10 }, S = { edits: [uno] }, f0 = fns(S); assert.ok(!('lateral' in f0)); const v = f0.offsetAt(101);
  S.edits = [uno, { kind: 'bump', d: 101, h: 0.4, len: 10, lado: 'L' }]; const f1 = fns(S); assert.equal(f1.offsetAt(101), v); assert.equal(f1.lateral().n, 1);
});
test('UX M2 huellones: uno automático de un solo lado sale de RUTS.at y entra como lateral; los demás y los hechos a mano no cambian', () => {
  const mk = (huellones, edits = []) => { const S = { edits, lastTotal: 3000, ...(huellones ? { huellones } : {}) }; const g = globalThis.LATERAL; globalThis.LATERAL = L; const R = H3.ruts({ S, RELIEF: { SD: 4 }, PHOTOMAT: { rutAt: () => null }, HUE }); globalThis.LATERAL = g; return { S, R }; };
  globalThis.LATERAL = L; try { const { R: R0 } = mk(null), z = R0.zones(3000)[0], h = HUE.ponerLado(null, z.id, 'R'), { S, R } = mk(h); assert.equal(h.ovr[z.id].lado, 'R');
    let otros = 0; for (let d = 0; d < 3000; d += 1.7) { if (d >= z.a && d <= z.b) assert.equal(R.at(d), null); else { assert.deepEqual(R.at(d), R0.at(d)); if (R.at(d)) otros++; } } assert.ok(otros > 20);
    const X = fns(S, R).lateral(), m = (z.a + z.b) / 2; assert.ok(X.z(m, -0.78, 3.5, 0) < -0.02); assert.equal(X.z(m, 0.78, 3.5, 0), 0);
    assert.equal(HUE.esDefecto(HUE.ponerLado(h, z.id, null)), true, 'volver a los dos lados no deja rastro');
    // agregar o borrar una edición de un lado antes en la lista no cambia la irregularidad de un huellón de los de siempre
    const man = { kind: 'ruts', d0: 2450, d1: 2560, D: 0.14, irr: 0.4, ramp: 15 }, a = mk(null, [man]).R, b = mk(null, [{ kind: 'bump', lado: 'R', d: 10, h: 0.2, len: 4 }, man]).R; for (let d = 2440; d < 2570; d += 0.9) assert.deepEqual(b.at(d), a.at(d));
  } finally { delete globalThis.LATERAL; }
});
test('UX M2 huellones: normalizar conserva lado y lat, y descarta lo inválido con aviso', () => {
  const av = [], n = HUE.normalizar({ ovr: { 'az:4:1': { lado: 'R', lat: 1.1 }, 'az:4:2': { lado: 'X' }, 'az:4:3': { D: 0.1 } } }, av); assert.deepEqual(n.ovr['az:4:1'], { lado: 'R', lat: -1.1 }); assert.ok(!n.ovr['az:4:2']); assert.deepEqual(n.ovr['az:4:3'], { D: 0.1 }); assert.equal(av.length, 1);
});
test('UX M2 proyecto: los campos nuevos pasan la validación al abrir; un lado o un giro inválidos se descartan con aviso', () => {
  const i = app.indexOf('const PROYECTO_SCHEMA'), PV = new Function('LATERAL', app.slice(i, app.indexOf('</proyecto_valida>', i)).replace(/\/\/[^\n]*$/, '') + '\nreturn ProyectoValida;')(L);
  const E = [...EDS('L'), { kind: 'bump', d: 5, h: 0.1, len: 3 }], P = e => ({ app: 'generador-de-pistas', schema: 2, edits: e }), v = PV.validar(P(E)); assert.ok(v.ok, JSON.stringify(v.errores)); assert.deepEqual(v.proyecto.edits, E);
  const m = PV.validar(P([{ ...E[0], lado: 'derecha' }, { ...E[0], rot: 200 }, E[1]])); assert.ok(m.ok); assert.deepEqual(m.proyecto.edits, [E[1]]); assert.ok(m.avisos.length >= 1);
});
