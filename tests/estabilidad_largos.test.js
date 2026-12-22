// ESTABILIDAD-LARGOS (16/12/2026, misión «el editor se cuelga con recorridos de más de 5 km»).
// Causa raíz (docs/ESTABILIDAD_LARGOS/DIAGNOSTICO_CAUSA_RAIZ.md): mover una curva remuestreaba TODO el eje desde el inicio; un
// cambio de largo de 1 cm corría todos los puntos hasta el final y el editor rehacía terreno, costados y texturas de ahí al final
// (y el peralte, sin `d`, marcaba NaN: repintaba todas las tiras). Estos tests corren el código REAL (src/core.js y el camino de
// edición de src/editor3d.js en un contexto aislado, igual que editor_ruta_async.test.js) y comprueban que:
// 1) sin ajustes de forma, buildRoute da EXACTAMENTE lo mismo que antes de la corrección (8035eb9, hashes fijados);
// 2) un ajuste de forma cambia solo su ventana: afuera los puntos y la distancia quedan iguales, y el eje sigue continuo;
// 3) editar una curva en 12 km invalida un solo sector chico, reusa casi todas las mallas y no regenera;
// 4) en 20 km cada edición termina en tiempo acotado; 5) deshacer vuelve exactamente al camino original; 6) sin acumulación
// de mallas entre ediciones; 7) rangos de tiras: NaN no repinta todo y dos cambios lejos no repintan lo del medio.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), crypto = require('crypto');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const { contextoEditor, correr } = require('../tools/estabilidad/nucleo_editor.js');
const { eje } = require('../tools/estabilidad/fixtures.js');
const Core = V.cargarCore();
const SRC = path.join(__dirname, '..', 'src');

const hashRuta = r => { const h = crypto.createHash('sha256'); h.update(JSON.stringify(r.meshes.map(m => [m.name, m.mat, m.v, m.f, m.uv])));
  for (const k of ['n', 'total', 'C', 'hs', 'SL', 'W', 'SURF', 'dist']) h.update(JSON.stringify(r[k])); return h.digest('hex').slice(0, 16); };
// hashes de Core.buildRoute con el núcleo de la INTEGRACIÓN antes de portar la estabilidad (8035eb9; en la rama publicada cd8e33f
// zigzag_14 y las dos laderas daban otro valor: lo cambiaron M3/M5) para los 17 escenarios de geometría
const PUBLICADO = { horquilla_R5: '6be8e806da21e065', horquilla_R8: '96f38d0942ffbc87', horquilla_R12: '46e15b120e436df5', zigzag_14: '3da55225442c3c6a', zigzag_20: '157ba76be161e0b4', zigzag_20_ladera25: '6d4f7c9bec79f710', zigzag_24_ladera25: '8f437a01ca3c2224', cresta: 'aaebf27556a036c0', cambio_piso: 'cb518f4a7961c773', cuneta: '8281ae8a69d64c78', bache: '10c700bdbdd84e17', lomo: '3e07cf3ef22ec19f', salto: '4a4bccbb8cc653c7', salto_rampa: '691231ff74845eea', guardaganado: '68fed79c4934ab1f', nieve_tierra: 'd5fe62c441bbbaea', barro_ripio: '91edfe5f6a858459' };

test('sin ajustes de forma: buildRoute idéntico a la integración sin la corrección (8035eb9, 17 escenarios)', () => {
  for (const esc of E.escenarios()) assert.equal(hashRuta(Core.buildRoute(esc.args)), PUBLICADO[esc.id], esc.id);
});

const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
function ejeMetros(tipo, km) { const P = eje(tipo, km), la0 = P[0][0], k = 111320; return P.map(([la, lo]) => [(lo - P[0][1]) * k * Math.cos(la0 * Math.PI / 180), (la - la0) * k]); }
const ARGS = km => ({ closed: false, width: 7, hSmooth: 20, ditch: 'both', procAccess: false, stones: 0, pts: ejeMetros('sinuoso', km), height: (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170) });

test('ajuste de forma local: afuera de la ventana el eje y la distancia no cambian; adentro es continuo', () => {
  const args = ARGS(4), r0 = Core.buildRoute(args);
  for (const [d, dx, dy, rr] of [[2000, 3, -2, 60], [30, 2, 2, 40], [r0.total - 20, -2, 1, 50]]) { // en el medio, pegado al inicio y al final
    const r1 = Core.buildRoute({ ...args, shapeAt: x => { const w = bell(x - d, rr); return [dx * w, dy * w]; } });
    assert.equal(r1.n, r0.n, 'misma cantidad de puntos'); assert.deepEqual(r1.dist, r0.dist, 'kilometraje estable');
    const dif = []; for (let i = 0; i < r0.n; i++) if (r0.C[i][0] !== r1.C[i][0] || r0.C[i][1] !== r1.C[i][1]) dif.push(i);
    assert.ok(dif.length > 0, 'se movió algo');
    const a = dif[0], b = dif[dif.length - 1]; assert.ok((b - a) * 2 <= 2 * rr + 12, `ventana chica: ${a}..${b}`);
    assert.ok(r0.dist[a] >= d - rr - 6 && r0.dist[b] <= d + rr + 6, 'la ventana es la del alcance');
    for (let i = Math.max(1, a - 2); i <= Math.min(r1.n - 1, b + 2); i++) { const L = Math.hypot(r1.C[i][0] - r1.C[i - 1][0], r1.C[i][1] - r1.C[i - 1][1]); assert.ok(L > 1.6 && L < 2.4, `paso ${L} en ${i}`); }
    for (let i = Math.max(1, a - 2); i < Math.min(r1.n - 1, b + 2); i++) { const t0 = r1.T[i - 1], t1 = r1.T[i + 1]; assert.ok(Math.acos(Math.max(-1, Math.min(1, t0[0] * t1[0] + t0[1] * t1[1]))) < 0.2, 'sin quiebres en ' + i); }
  }
});

test('editar una curva en 12 km: un solo sector chico, mallas reusadas, sin regenerar', async () => {
  const R = await correr({ src: SRC, km: 12, tipo: 'sinuoso' });
  const curva = R.ediciones[0]; // curva (mover punto) en el medio del tramo
  assert.equal(curva.sectores, 1); assert.equal(curva.zonas, 1); assert.equal(curva.regenerado, 0);
  assert.ok(curva.terrenoKm2 < 0.2, 'terreno a recalcular: ' + curva.terrenoKm2 + ' km² (antes: la mitad del tramo)');
  assert.ok(curva.bandasCostado <= 12, 'bandas de costado: ' + curva.bandasCostado);
  assert.ok(curva.mallasReusadas >= 0.9 * R.mallasCamino, `reusadas ${curva.mallasReusadas} de ${R.mallasCamino}`);
  assert.equal(curva.mallasNuevas, curva.mallasQuitadas, 'se saca una vieja por cada nueva');
  for (const e of R.ediciones) { assert.ok(e.sectores <= 1, e.op + ': ' + e.sectores + ' sectores'); assert.ok(e.terrenoKm2 < 0.2, e.op); }
});

test('20 km: cada edición termina en tiempo acotado (núcleo, sin visor)', async () => {
  const R = await correr({ src: SRC, km: 20, tipo: 'sinuoso' });
  for (const e of R.ediciones) assert.ok(e.ms < 30000, `${e.op}: ${e.ms} ms`);
  assert.ok(R.ediciones.every(e => e.regenerado === 0));
});

test('deshacer un ajuste de forma vuelve exactamente al camino original; sin acumulación de mallas', async () => {
  const args = ARGS(5), c = contextoEditor(SRC, args), h0 = hashRuta(c.S.result.res), m0 = c.S.result.meshes.length;
  let altas = 0, bajas = 0; c.pvAdd = () => altas++; c.pvRemove = () => bajas++;
  for (let k = 0; k < 6; k++) {
    c.S.edits.push({ kind: 'shape', d: 2500 + 40 * k, dx: 1 + k * 0.3, dy: -1, r: 50 }); await c.liveRoute(); await c.liveCommit();
    c.S.edits.pop(); await c.liveRoute(); await c.liveCommit();
    assert.equal(c.S.result.meshes.length, m0, 'misma cantidad de mallas después de deshacer');
  }
  assert.equal(altas, bajas, 'cada malla agregada al visor tiene su baja (dispose)');
  const r = c.S.result.res, b = Core.buildRoute({ ...args, ...c.editFns() }); assert.deepEqual(r.C, b.C); assert.deepEqual(r.hs, b.hs);
  assert.equal(hashRuta({ ...r, meshes: c.S.result.meshes.filter(m => m.route) }), hashRuta({ ...b, meshes: b.meshes }), 'mismo camino que generar de cero');
  assert.equal(hashRuta(b), h0);
});

// Integración (20/12): la edición en términos de los SECTORES de M5 (Core.planSectores) y la continuidad exacta: lo que cambia entre
// el camino anterior y el rehecho está solo en el/los sector(es) tocado(s) y su vecino (halo: una pieza es del sector de la estación
// más cercana a su centro), y el resultado del editor es EXACTAMENTE el de regenerar todo con la misma edición.
test('curva en 12 km: cambia solo el sector de M5 tocado (+ halo) y el resultado es igual a regenerar todo', async () => {
  const args = ARGS(12), c = contextoEditor(SRC, args), viejas = c.S.result.meshes.filter(m => m.route).slice(), mid = c.S.result.res.total / 2;
  c.S.edits.push({ kind: 'shape', d: mid, dx: 2.5, dy: 1.5, r: 60 }); await c.liveRoute(); await c.liveCommit();
  const nr = c.S.result.res, M5 = c.ED.stats.m5, P = Core.planSectores(nr.C, nr.dist, { largo: 1200 });
  assert.ok(M5 && M5.n === P.n && M5.k.length >= 1 && M5.k.length <= 2, 'sectores de M5: ' + JSON.stringify(M5));
  assert.ok(M5.k.includes(P.deD(mid)), 'el sector de la curva está entre los tocados');
  const nuevas = c.S.result.meshes.filter(m => m.route), re = c.edReusar(viejas, nuevas);
  assert.ok(re.nuevas.length > 0, 'algo cambió');
  for (const m of re.nuevas) { const k = P.dePieza(m); assert.ok(k < 0 || M5.k.some(q => Math.abs(q - k) <= 1), `${m.name}: sector ${k} fuera de ${M5.k} ± 1`); }
  assert.ok(re.reusadas >= 0.9 * viejas.length, `reusadas ${re.reusadas} de ${viejas.length}`);
  const b = Core.buildRoute({ ...args, ...c.editFns() });
  assert.equal(hashRuta({ ...nr, meshes: nuevas }), hashRuta(b), 'mismo camino (mallas, nombres, eje, perfil) que regenerar todo');
});

test('el camino de la generación se suelta al rehacer el camino (app.js: S.live.soltarGen)', async () => {
  const c = contextoEditor(SRC, ARGS(2)), llamadas = [];
  c.S.live.soltarGen = (r, lista) => llamadas.push([r, lista]);
  c.S.edits.push({ kind: 'width', d0: 800, d1: 900, w: 8.2 }); await c.liveRoute(); await c.liveCommit();
  assert.equal(llamadas.length, 1, 'una vez por camino reemplazado');
  assert.equal(llamadas[0][0], c.S.result.res, 'apunta al camino vigente'); assert.equal(llamadas[0][1], c.S.result.meshes, 'y a su lista de mallas');
  c.S.edits.push({ kind: 'bump', d: 1200, h: 0.3, len: 10 }); await c.liveRoute(); await c.liveCommit();
  assert.equal(llamadas.length, 1, 'solo alturas (camino rápido): no se reemplaza el camino');
});

// Integración (20/12): caché de franjas físicas (bandClass) entre reconstrucciones. Con la máscara REAL (src/rgmask.js) y una
// bandClass igual a la de la app (CURVAS.bandClass: mayoría de 5 muestras de RGMASK.at), rehacer el camino con la caché da
// EXACTAMENTE lo mismo que sin caché, también cuando la edición cambia las curvas (CV) o los pisos (FL) solo en una zona, y fuera
// de esa zona las filas se reusan.
test('caché de franjas: con la máscara real, rehacer con caché = sin caché (curva, piso) y fuera de la zona se reusa', () => {
  const RG = require('../src/rgmask.js');
  const cls = m => m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N';
  const bandClass = (d, s, hw) => { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [a, b] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const k = cls(RG.at(d + a, s + b, hw)); c[k] = (c[k] || 0) + 1; }
    let best = 'N', bn = -1; for (const k of ['B', 'T', 'L', 'N']) if ((c[k] || 0) > bn) { bn = c[k] || 0; best = k; } return best; };
  const onCurv = (K, dist, step, closed, total) => { const N = Math.ceil(total) + 2, B = new Float32Array(N), BS = new Int8Array(N), CUT = new Float32Array(N), CS = new Int8Array(N);
    for (let d = 0, i = 0; d < N; d++) { while (i < K.length - 2 && dist[i + 1] < d) i++; const k = K[Math.min(i, K.length - 1)]; B[d] = Math.min(1, Math.abs(k) * 40); BS[d] = k >= 0 ? -1 : 1; CUT[d] = Math.min(1, Math.abs(k) * 30); CS[d] = k >= 0 ? 1 : -1; }
    RG.setCurves({ B, BS, CUT, CS, shift: 0.35, ancho: 1.6 }); };
  const base = { ...ARGS(2), surfaceAt: () => 'GRAVEL', reliefAt: (d, s, hw) => 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7), bandClass, onCurv, bandClassFirma: d => RG.firmaBandas(d), bandClassVer: () => RG.versionBandas() };
  RG.setFloors('ripio', [], []);
  const cache = { keyFn: () => 'k' + JSON.stringify(cache.ed || []) }, shapeAt = e => x => { const w = bell(x - e.d, e.r); return [e.dx * w, e.dy * w]; };
  const conCache = extra => Core.buildRoute({ ...base, ...extra, cache }), sinCache = extra => { const { bandClassFirma, ...b } = base; return Core.buildRoute({ ...b, ...extra }); };
  const r0 = conCache({}); assert.ok(cache.bandas && cache.bandas.hechas > 1000, 'la generación llena la caché: ' + (cache.bandas && cache.bandas.hechas));
  assert.equal(hashRuta(r0), hashRuta(sinCache({})), 'generar con caché = sin caché');
  const ed = { d: 1000, dx: 2.5, dy: -1.5, r: 60 }; cache.ed = [ed];
  const r1 = conCache({ shapeAt: shapeAt(ed) }), B1 = cache.bandas;
  assert.equal(hashRuta(r1), hashRuta(sinCache({ shapeAt: shapeAt(ed) })), 'curva: con caché = sin caché');
  assert.ok(B1.usadas > 0.9 * (B1.usadas + B1.hechas) && B1.hechas > 0, `curva: reusadas ${B1.usadas}, calculadas ${B1.hechas}`);
  RG.setFloors('ripio', [], [{ d0: 400, d1: 560, type: 'pedregoso', len: 40 }]);
  try {
    const r2 = conCache({ shapeAt: shapeAt(ed) }), B2 = cache.bandas;
    assert.equal(hashRuta(r2), hashRuta(sinCache({ shapeAt: shapeAt(ed) })), 'piso editado: con caché = sin caché');
    assert.ok(B2.hechas > 0 && B2.usadas > 0.8 * (B2.usadas + B2.hechas), `piso: reusadas ${B2.usadas}, calculadas ${B2.hechas}`);
    RG.load({ separacion_huellas: 1.6 }); const r3 = conCache({ shapeAt: shapeAt(ed) });
    assert.equal(cache.bandas.usadas, 0, 'otros parámetros de la máscara: no se reusa nada');
    assert.equal(hashRuta(r3), hashRuta(sinCache({ shapeAt: shapeAt(ed) })), 'parámetros cambiados: con caché = sin caché');
  } finally { RG.setFloors('ripio', [], []); RG.load({ separacion_huellas: 1.7 }); RG.setCurves(null); }
});

// Integración (20/12, PC de Lucas: una edición de 10–20 km llamaba buildRoute 5 veces): en un tramo largo, ya desde la PRIMERA
// edición (sin reconstrucción medida todavía) el arrastre se aplica al soltar, y si llega otro pedido mientras se arman las mallas
// la cuenta en curso se corta (no se termina para tirarla).
test('tramo largo: si llega otro pedido mientras se arman las mallas, la cuenta en curso se corta', async () => {
  const c = contextoEditor(SRC, ARGS(4));
  let completas = 0; const orig = c.Core.buildRouteAsync; c.Core = { ...c.Core, buildRouteAsync: async (...a) => { const r = await orig(...a); completas++; return r; } };
  c.ED.rb.ms = 5; c.S.edits.push({ kind: 'width', d0: 1000, d1: 1100, w: 8 }); const p = c.liveRoute();
  await new Promise(r => setTimeout(r, 30)); c.S.edits[0].w = 8.4; c.liveRoute(); await p; await c.liveCommit();
  assert.equal(completas, 1, 'una sola cuenta completa'); const b = Core.buildRoute({ ...ARGS(4), ...c.editFns() });
  assert.deepEqual(c.S.result.res.W, b.W, 'queda la última edición');
});

test('rangos de tiras: NaN no marca todo, dos cambios lejos quedan separados, diferencia de listas', () => {
  const c = contextoEditor(SRC, ARGS(1)), L = {};
  c.edRango(L, NaN, NaN); assert.equal(L.stripRange, undefined, 'NaN se ignora (antes: repintaba todas las tiras)');
  c.edRango(L, 100, 200); c.edRango(L, 5000, 5100); c.edRango(L, 150, 260);
  assert.deepEqual(JSON.parse(JSON.stringify(L.stripRange)), [[100, 260], [5000, 5100]]);
  const A = [{ kind: 'bank', d0: 10, d1: 20, deg: 3 }, { kind: 'bank', d0: 900, d1: 950, deg: 2 }], B = [A[0], { kind: 'bank', d0: 900, d1: 950, deg: 5 }];
  assert.deepEqual(JSON.parse(JSON.stringify(c.edDifLista(A, B))).map(e => e.deg), [2, 5], 'solo el peralte que cambió (viejo y nuevo)');
  assert.deepEqual(JSON.parse(JSON.stringify(c.edRuns(100, i => i === 3 || i === 10 || i === 80))), [[3, 10], [80, 80]]);
});
