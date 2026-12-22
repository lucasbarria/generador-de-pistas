// M8-B: Core.trazadoAutomatico (src/trazado_auto.js) — prueba N7 de PLAN_PRUEBAS: largo pedido, sin autointersección, radios dentro
// del rango, determinista por semilla; lugar por defecto en la estepa de Río Grande y NUNCA en el Parque Nacional.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/trazado_auto.js');

// metros locales para medir (equirrectangular alrededor del primer punto: error < 0,1 % en 50 km)
function aMetros(pts) { const la0 = pts[0][0] * Math.PI / 180, m = 6371000 * Math.PI / 180; return pts.map(([la, lo]) => [(lo - pts[0][1]) * m * Math.cos(la0), (la - pts[0][0]) * m]); }
function distMinNoVecinos(P, paso, vecino) { // distancia mínima entre puntos a más de `vecino` m a lo largo del eje
  let mn = Infinity; const k = Math.ceil(vecino / paso), cel = 50, g = new Map();
  P.forEach(([x, y], i) => { const c = Math.floor(x / cel) + ',' + Math.floor(y / cel); (g.get(c) || g.set(c, []).get(c)).push(i); });
  P.forEach(([x, y], i) => { const cx = Math.floor(x / cel), cy = Math.floor(y / cel); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of g.get((cx + a) + ',' + (cy + b)) || []) if (j > i + k) mn = Math.min(mn, Math.hypot(P[j][0] - x, P[j][1] - y)); });
  return mn; }
function radioMin(P, base) { // radio de la circunferencia por tres puntos separados `base` puntos (~base·10 m)
  let mn = Infinity; for (let i = base; i + base < P.length - 1; i++) { const [a, b, c] = [P[i - base], P[i], P[i + base]];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const ar = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; if (ar > 1e-6) mn = Math.min(mn, ab * bc * ca / (4 * ar)); } return mn; }

test('M8-B N7: el largo del recorrido (haversine, como map.distance) es exactamente el pedido', () => {
  for (const km of [1, 5, 10.5, 20, 40, 50, 60]) { const r = T.trazadoAutomatico({ km, semilla: 11 });
    assert.ok(Math.abs(r.largoM - km * 1000) < 0.5, `${km} km → ${r.largoM} m`);
    assert.strictEqual(T.largoLL(r.pts).toFixed(1), r.largoM.toFixed(1));
    assert.strictEqual(r.path.length, r.pts.length); assert.ok(r.path.every(k => /^f:-?\d+\.\d{7},-?\d+\.\d{7}$/.test(k))); }
});

test('M8-B N7: sin autointersección (partes no vecinas a ≥ 45 m) y radios ≥ 38 m, en varias semillas y largos', () => {
  for (const [km, s] of [[5, 1], [5, 2], [5, 3], [20, 4], [50, 5]]) { const r = T.trazadoAutomatico({ km, semilla: s }), P = aMetros(r.pts);
    const d = distMinNoVecinos(P, T.PASO_M, 220); assert.ok(d >= T.SEP_MIN - 1, `${km} km semilla ${s}: ${d.toFixed(1)} m`);
    const rm = radioMin(P, 2); assert.ok(rm >= 38, `${km} km semilla ${s}: radio mínimo ${rm.toFixed(1)} m`);
    // tiene curvas de verdad (no es una recta): radio mínimo < 300 m en algún lado
    assert.ok(rm < 300); }
});

test('M8-B N7: determinista por semilla; otra semilla da otro trazado', () => {
  const a = T.trazadoAutomatico({ km: 5, semilla: 42 }), b = T.trazadoAutomatico({ km: 5, semilla: 42 }), c = T.trazadoAutomatico({ km: 5, semilla: 43 });
  assert.deepStrictEqual(a.path, b.path); assert.notDeepStrictEqual(a.path, c.path);
});

test('M8-B: lugar por defecto = estepa de Río Grande, dentro de la zona y lejos del Parque Nacional (también 60 km)', () => {
  for (const km of [5, 60]) { const r = T.trazadoAutomatico({ km, semilla: 9 }); const Z = T.ZONA_ESTEPA_RG;
    assert.deepStrictEqual(r.centro, T.CENTRO_ESTEPA_RG);
    assert.ok(r.pts.every(([la, lo]) => la >= Z.s && la <= Z.n && lo >= Z.w && lo <= Z.e), 'fuera de la estepa');
    assert.ok(r.pts.every(([la, lo]) => !T.enParqueNacional(la, lo))); }
  assert.ok(!T.enParqueNacional(T.CENTRO_ESTEPA_RG[0], T.CENTRO_ESTEPA_RG[1]));
});

test('M8-B: Parque Nacional excluido: un centro adentro cae a la estepa; con centro al lado, ningún punto entra', () => {
  const pn = [-54.83, -68.4]; assert.ok(T.enParqueNacional(pn[0], pn[1])); // Lapataia / Lago Roca
  const r = T.trazadoAutomatico({ km: 5, semilla: 3, centro: pn });
  assert.deepStrictEqual(r.centro, T.CENTRO_ESTEPA_RG); assert.ok(r.pts.every(([la, lo]) => !T.enParqueNacional(la, lo)));
  const borde = [-54.47, -68.3]; // Ushuaia norte / Fagnano: fuera de la caja pero pegado
  for (const s of [1, 2, 3]) { const q = T.trazadoAutomatico({ km: 10, semilla: s, centro: borde }); assert.ok(q.pts.every(([la, lo]) => !T.enParqueNacional(la, lo)), 'semilla ' + s); }
});

test('M8-B: validación de km con los límites del motor (1–60; coma decimal)', () => {
  for (const v of [0, -1, 61, 'abc', '', NaN, '60,5']) assert.strictEqual(T.validarKm(v).ok, false, String(v));
  assert.deepStrictEqual(T.validarKm(60), { ok: true, km: 60 }); assert.deepStrictEqual(T.validarKm('10,5'), { ok: true, km: 10.5 }); assert.deepStrictEqual(T.validarKm('1'), { ok: true, km: 1 });
  assert.throws(() => T.trazadoAutomatico({ km: 61 }), /máximo/); assert.throws(() => T.trazadoAutomatico({ km: 'x' }), /número/);
  assert.strictEqual(T.validarKm(70, { kmMax: 80 }).ok, true); // el límite real se pasa desde app.js (MAX_KM)
});

test('M8-B: reubicarTrazado (cambiar la ubicación desde el editor): misma forma y largo en otro lugar; Parque Nacional rechazado', () => {
  const a = T.trazadoAutomatico({ km: 5, semilla: 3 }), b = T.reubicarTrazado(a, [-53.7, -68.0]);
  assert.strictEqual(b.reubicado, 'misma_forma'); assert.ok(Math.abs(b.largoM - 5000) < 0.5); assert.strictEqual(b.semilla, 3);
  const A = aMetros(a.pts), Bm = aMetros(b.pts); let dmax = 0; for (let i = 0; i < A.length; i += 25) dmax = Math.max(dmax, Math.hypot(A[i][0] - Bm[i][0], A[i][1] - Bm[i][1]));
  assert.ok(dmax < 5, 'la forma cambió ' + dmax.toFixed(2) + ' m');
  assert.throws(() => T.reubicarTrazado(a, [-54.83, -68.4]), /Parque Nacional/);
  // pegado al parque: la forma corrida entraría → se traza de nuevo, afuera
  const c = T.reubicarTrazado(a, [-54.49, -68.3]); assert.ok(c.pts.every(([la, lo]) => !T.enParqueNacional(la, lo)));
  assert.throws(() => T.reubicarTrazado(a, [NaN, 1]), /inválida/);
});
