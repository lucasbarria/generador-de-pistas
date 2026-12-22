'use strict';
// M7-B (16/12/2026): extensiones de largada y llegada integradas en la generación (src/m7_zonas.js + rebuildGen/routeEmpties/
// reversedRoute/ui_track.json de src/app.js). Tests de COMPORTAMIENTO con recorridos SINTÉTICOS (no es geografía real) y el código
// real de src/core.js y de las funciones de app.js (extraídas del fuente, como tests/m5_ventana_i7.test.js):
//   1. «actual» (por defecto) = la salida de antes: mismos puntos del eje, mismas mallas (SHA-256), mismos AC_* y misma zona;
//   2. continuidad: sin escalones de altura ni de pendiente (también con la altura del GPS distinta del modelo), rumbo, ancho, cunetas,
//      talud, material y terreno continuos en la unión;
//   3. distancia deportiva: la misma con todos los presets; AC_AB_* y AC_START en el mismo lugar del recorrido; ui_track = L;
//   4. layout vuelta coherente; 5. migración de ediciones; 6. sectores M5 (ventana = un proceso) con la extensión.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
const SRC = path.join(__dirname, '..', 'src');
const Core = require(path.join(SRC, 'core.js'));
const Z = require(path.join(SRC, 'm7_zonas.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^function ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let d = 0; for (let j = APP.indexOf('{', m.index); j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const A = new Function('M7ZONAS', [fuente('routeEmpties'), fuente('reversedRoute'), fuente('m7LargoDeportivo'), 'return { routeEmpties, reversedRoute, m7LargoDeportivo };'].join('\n'))(Z);

// la prolongación de ANTES de M7-B, copiada tal cual de rebuildGen (HEAD 4e3f469, `extend`), y la zona de antes
const ZPRE = 60, ZPOST = 45;
const extendViejo = (pts) => {
  const dirAt = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(p[0] - q[0]) / L, (p[1] - q[1]) / L]; };
  const far = (arr, d) => { let acc = 0; for (let i = 1; i < arr.length; i++) { acc += Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]); if (acc >= d) return arr[i]; } return arr[arr.length - 1]; };
  const a0 = pts[0], da = dirAt(a0, far(pts, 15)), rp = pts.slice().reverse(), b0 = rp[0], db = dirAt(b0, far(rp, 15));
  const pre = [], post = [];
  for (let s = ZPRE; s > 0; s -= 5) pre.push([a0[0] + da[0] * s, a0[1] + da[1] * s]);
  for (let s = 5; s <= ZPOST; s += 5) post.push([b0[0] + db[0] * s, b0[1] + db[1] * s]);
  return [...pre, ...pts, ...post];
};
const zonaVieja = total => ({ pres: ZPRE - 30, start: ZPRE, finish: total - ZPOST, stop: total - ZPOST + 30 });
const reversedViejo = R => { const r = R.res, T = r.total; return { ...A.reversedRoute(R), res: { ...A.reversedRoute(R).res, zone: r.zone ? { ...r.zone, start: T - r.zone.finish, finish: T - r.zone.start } : r.zone } }; };

// recorrido SINTÉTICO que ARRANCA en curva (R 90 m) y en pendiente (6 %) y TERMINA en curva: el peor caso para la recta de antes
function recorrido() {
  const P = [[0, 0]], ds = 2; let x = 0, y = 0, th = 0.3;
  const tramo = (largo, k) => { for (let s = 0; s < largo - 1e-9; s += ds) { th += k * ds / 2; x += Math.cos(th) * ds; y += Math.sin(th) * ds; th += k * ds / 2; P.push([x, y]); } };
  tramo(94.2, 1 / 90); tramo(420, 0); tramo(80, -1 / 90);
  return P;
}
const P = recorrido();
const height = (x, y) => 40 + 0.06 * x - 0.02 * y + 1.2 * Math.sin(x / 70) * Math.cos(y / 90); // «modelo de elevación» suave
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.lod || null, !!m.physOnly])).digest('hex');
const ruta = (pts, extra) => Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', ...extra });
const PRESETS = [['actual', {}], ['corta', {}], ['media', {}], ['larga', {}], ['personalizada', { pre: 120, post: 230 }]];
const generar = (preset, extra) => { const ext = Z.extension({ preset, ...(PRESETS.find(p => p[0] === preset) || [0, {}])[1] }), E = Z.ejeRuta(P, ext, preset), r = ruta(E.pts, extra);
  r.zone = Z.zonaRes(r.total, ext, { modo: 'fia', metodo: E.metodo }); return { ext, E, r }; };
const CACHE = new Map(), gen = p => CACHE.get(p) || CACHE.set(p, generar(p)).get(p);
const O = { pits: 4 };
const emp = (L, nm) => L.find(e => e[0] === nm);
const dAng = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

test('«actual» (por defecto) = salida de antes: eje, mallas (SHA-256), zona y AC_* idénticos, también en el layout vuelta', () => {
  assert.deepEqual(Z.extension(undefined), { pre: 60, post: 45 });
  const E = Z.ejeRuta(P, Z.extension({ preset: 'actual' }), 'actual'), V = extendViejo(P);
  assert.equal(E.metodo, 'recta'); assert.deepEqual(E.pts, V, 'mismos puntos (bit a bit)');
  const rN = ruta(E.pts), rV = ruta(V);
  assert.equal(rN.meshes.length, rV.meshes.length);
  rN.meshes.forEach((m, i) => assert.equal(firma(m), firma(rV.meshes[i]), `malla ${m.name}`));
  const zN = Z.zonaRes(rN.total, Z.extension({ preset: 'actual' }), { modo: 'fia', metodo: 'recta' }), zV = zonaVieja(rV.total);
  for (const k of Object.keys(zV)) assert.ok(Object.is(zN[k], zV[k]), `zona.${k}: ${zN[k]} vs ${zV[k]}`);
  assert.equal(zN.cerco0, undefined, '«actual»: los alambrados se cortan como siempre (pres − 5, stop + 5)');
  const RN = { res: { ...rN, zone: zN }, closed: false }, RV = { res: { ...rV, zone: zV }, closed: false };
  assert.deepEqual(A.routeEmpties(RN.res, O, false), A.routeEmpties(RV.res, O, false), 'AC_* ida idénticos');
  assert.deepEqual(A.routeEmpties(A.reversedRoute(RN).res, O, false), A.routeEmpties(reversedViejo(RV).res, O, false), 'AC_* vuelta idénticos');
});

test('distancia deportiva igual con todos los presets; AC_AB_*, AC_START y AC_HOTLAP en el mismo lugar del recorrido', () => {
  const ref = gen('actual'), Lref = ref.r.zone.distanciaCronometrada, Lgps = Z.largo(P), EA = A.routeEmpties(ref.r, O, false);
  for (const [preset] of PRESETS) {
    const { ext, r } = gen(preset), z = r.zone, L = z.distanciaCronometrada;
    assert.equal(z.start, ext.pre); assert.ok(Math.abs(z.finish - (r.total - ext.post)) < 1e-9);
    assert.ok(Math.abs(L - Lref) < 0.3, `${preset}: L ${L.toFixed(2)} vs actual ${Lref.toFixed(2)}`);
    assert.ok(Math.abs(L - Lgps) / Lgps < 0.005, `${preset}: L ${L.toFixed(2)} vs recorrido marcado ${Lgps.toFixed(2)}`);
    assert.equal(A.m7LargoDeportivo({ res: r, length: r.total }), L, 'ui_track.json: length = distancia cronometrada');
    const EM = A.routeEmpties(r, O, false);
    for (const nm of ['AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R']) {
      const a = emp(EM, nm), b = emp(EA, nm); assert.ok(a, nm);
      const e = Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1]); assert.ok(e < 0.6, `${preset}: ${nm} a ${e.toFixed(2)} m del de «actual»`);
    }
    // la largada y la llegada caen en los extremos del recorrido marcado (routeEmpties toma la estación de 2 m anterior: ≤ 2 m, como siempre)
    const sA = emp(EM, 'AC_AB_START_L')[1], sB = emp(EM, 'AC_AB_START_R')[1], fA = emp(EM, 'AC_AB_FINISH_L')[1], fB = emp(EM, 'AC_AB_FINISH_R')[1];
    assert.ok(Math.hypot((sA[0] + sB[0]) / 2 - P[0][0], (sA[1] + sB[1]) / 2 - P[0][1]) < 2.1, `${preset}: línea de largada en el comienzo del recorrido`);
    assert.ok(Math.hypot((fA[0] + fB[0]) / 2 - P.at(-1)[0], (fA[1] + fB[1]) / 2 - P.at(-1)[1]) < 2.1, `${preset}: llegada en el final del recorrido`);
    // los autos esperan en la extensión, 5 m antes de la largada (AC_START_k cada 8 m) y la vuelta rápida arranca 5 m antes
    const dEn = q => { let bi = 0, bd = Infinity; r.C.forEach((c, i) => { const e = Math.hypot(c[0] - q[0], c[1] - q[1]); if (e < bd) { bd = e; bi = i; } }); return r.dist[bi]; };
    assert.ok(Math.abs(z.start - dEn(emp(EM, 'AC_START_0')[1]) - 5) <= 2.01, `${preset}: AC_START_0 5 m antes de la largada`);
    assert.ok(Math.abs(z.start - dEn(emp(EM, 'AC_HOTLAP_START_0')[1]) - 5) <= 2.01, `${preset}: AC_HOTLAP_START_0`);
    assert.ok(z.start - 5 - 8 * (O.pits - 1) > 0 || preset === 'actual', `${preset}: entran los ${O.pits} autos detrás de la largada`);
  }
});

test('continuidad (modelo de elevación): sin escalones de altura ni de pendiente; rumbo, ancho, cunetas, talud y material continuos', () => {
  for (const [preset] of PRESETS.slice(1)) {
    // la extensión sin sus 30 m de más afuera: ahí termina la geometría y el suavizado del perfil (smooth1D, core.js) deja el mismo
    // quiebre de pendiente con cualquier preset, también con «actual» (ver docs/m7/LIMITACIONES.md); con la extensión queda lejos de la largada
    const { r, ext } = gen(preset), z = r.zone, n = r.n, enExt = i => (r.dist[i] < z.start - 2 && r.dist[i] > 30) || (r.dist[i] > z.finish + 2 && r.dist[i] < r.total - 30);
    let dhE = 0, dhI = 0, ggE = 0, ggI = 0, rbE = 0, rbI = 0;
    for (let i = 2; i < n; i++) { const dh = Math.abs(r.hs[i] - r.hs[i - 1]), gg = Math.abs((r.hs[i] - r.hs[i - 1]) - (r.hs[i - 1] - r.hs[i - 2])), rb = Math.abs(dAng(Math.atan2(r.T[i][1], r.T[i][0]) - Math.atan2(r.T[i - 1][1], r.T[i - 1][0])));
      if (enExt(i)) { dhE = Math.max(dhE, dh); ggE = Math.max(ggE, gg); rbE = Math.max(rbE, rb); } else { dhI = Math.max(dhI, dh); ggI = Math.max(ggI, gg); rbI = Math.max(rbI, rb); } }
    assert.ok(dhE <= Math.max(dhI * 1.3, 0.05), `${preset}: escalón de altura ${dhE.toFixed(3)} m / 2 m (interior ${dhI.toFixed(3)})`);
    assert.ok(ggE <= Math.max(ggI * 1.5, 0.004), `${preset}: quiebre de pendiente ${ggE.toFixed(4)} (interior ${ggI.toFixed(4)})`);
    assert.ok(rbE <= rbI * 1.05 + 1e-4, `${preset}: rumbo ${(rbE * 57.3).toFixed(2)}° (interior ${(rbI * 57.3).toFixed(2)}°)`);
    for (const dj of [z.start, z.finish]) { const i = Math.round(dj / 2), a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
      assert.ok(Math.abs(r.W[a] - r.W[b]) < 1e-6, `${preset}: ancho continuo en la unión`);
      for (const D of [r.DL, r.DR]) assert.ok(Math.abs(D[a] - D[b]) < 0.15, `${preset}: cuneta continua en d=${dj.toFixed(0)} (${D[a].toFixed(2)} → ${D[b].toFixed(2)})`);
      assert.equal(r.SURF[a], r.SURF[b], 'mismo material/superficie física a los dos lados de la unión');
      const hsAt = d => { const k = Math.min(n - 2, Math.floor(d / 2)), u = (d - r.dist[k]) / (r.dist[k + 1] - r.dist[k]); return r.hs[k] + (r.hs[k + 1] - r.hs[k]) * u; };
      for (const sd of [1, -1]) { const t0 = r.taludAt(dj - 3, 4, sd), t1 = r.taludAt(dj + 3, 4, sd), a0 = t0 && t0.h - hsAt(dj - 3), a1 = t1 && t1.h - hsAt(dj + 3);
        assert.ok(t0 && t1 && Number.isFinite(a0) && Math.abs(a0 - a1) < 0.3, `${preset}: talud continuo (sobre el camino ${a0 && a0.toFixed(2)} → ${a1 && a1.toFixed(2)} m)`); } }
    // cunetas y banquinas también en la extensión (no se cortan en la largada)
    const ext0 = r.dist.map((d, i) => i).filter(i => r.dist[i] > 10 && r.dist[i] < z.start - 10);
    if (ext.pre > 40) assert.ok(ext0.some(i => r.DL[i] > 0.05 || r.DR[i] > 0.05), `${preset}: hay cuneta en la extensión previa`);
  }
});

test('continuidad con altura del GPS distinta del modelo (+2,5 m): la extensión empalma sin escalón (la recta de antes no)', () => {
  // GPS sintético: puntos del recorrido cada 2 m con la altura del modelo + 2,5 m; roadH = el más cercano a < 25 m (como app.js)
  const G = P.map(p => [p[0], p[1], height(p[0], p[1]) + 2.5]);
  const roadH = (x, y) => { let bd = 25, h = null; for (const g of G) { const d = Math.hypot(g[0] - x, g[1] - y); if (d < bd) { bd = d; h = g[2]; } } return h; };
  const medir = (preset, envolver) => { const ext = Z.extension({ preset }), E = Z.ejeRuta(P, ext, preset), rh = envolver ? Z.alturaExtension(E, roadH, height) : roadH;
    const r = Core.buildRoute({ pts: E.pts, closed: false, width: 7, hSmooth: 0, height, roadH: rh, ditch: 'none', procAccess: false });
    const z = Z.zonaRes(r.total, ext, { metodo: E.metodo }); let dh = 0; for (let i = 1; i < r.n; i++) if (r.dist[i] < z.start + 4 || r.dist[i] > z.finish - 4) dh = Math.max(dh, Math.abs(r.hs[i] - r.hs[i - 1]));
    let dhI = 0; for (let i = 1; i < r.n; i++) if (r.dist[i] > z.start + 30 && r.dist[i] < z.finish - 30) dhI = Math.max(dhI, Math.abs(r.hs[i] - r.hs[i - 1]));
    return { dh, dhI, r, z }; };
  const viejo = medir('actual', false), nuevo = medir('media', true), sinEnvolver = medir('media', false);
  assert.ok(viejo.dh > 1.0, `la recta de antes tiene un escalón de ${viejo.dh.toFixed(2)} m (el caso existe)`);
  assert.ok(sinEnvolver.dh > 1.0, `sin el empalme también (${sinEnvolver.dh.toFixed(2)} m)`);
  assert.ok(nuevo.dh <= Math.max(nuevo.dhI * 1.6, 0.25), `con el empalme: ${nuevo.dh.toFixed(3)} m cada 2 m (interior ${nuevo.dhI.toFixed(3)})`);
  // lejos de la unión la extensión apoya en el terreno (sigue su pendiente)
  const r = nuevo.r, i = 5; assert.ok(Math.abs(r.hs[i] - height(r.C[i][0], r.C[i][1])) < 0.05, 'a 150 m de la largada: sobre el modelo');
  // en el recorrido, la altura sigue siendo la del GPS
  const k = Math.round((nuevo.z.start + 200) / 2); assert.ok(Math.abs(r.hs[k] - (height(r.C[k][0], r.C[k][1]) + 2.5)) < 0.3, 'en el tramo: altura del GPS');
});

test('terreno: cubre la extensión y el borde del camino apoya en él', async () => {
  const { r, E } = gen('larga'), xs = r.C.map(p => p[0]), ys = r.C.map(p => p[1]);
  const bbox = { minx: Math.min(...xs) - 60, miny: Math.min(...ys) - 60, maxx: Math.max(...xs) + 60, maxy: Math.max(...ys) + 60 };
  const ter = await Core.buildTerrain({ bbox, res: 4, margin: 40, segs: r.segs, height, heightS: height, edgeFix: true, flat: 3, blend: 12, depth: 0.15, surfAt: () => null });
  const V = ter.meshes.flatMap(m => m.v);
  for (const p of [E.pts[0], E.pts.at(-1)]) { const cerca = V.filter(v => Math.hypot(v[0] - p[0], v[1] - p[1]) < 30);
    assert.ok(cerca.length > 10, `terreno alrededor del extremo de la extensión (${cerca.length} vértices)`); }
});

test('distribución FIA (solo posiciones): avisa cuando la extensión no alcanza; puntos dentro de la geometría', () => {
  for (const [preset] of PRESETS) { const { r } = gen(preset), z = r.zone, D = z.distribucion;
    for (const [id, d] of Object.entries(z.puntos)) assert.ok(d >= 0 && d <= r.total + 1e-6, `${preset}: ${id} en d=${d}`);
    assert.equal(z.puntos.largada, z.start); assert.ok(Math.abs(z.puntos.llegada - z.finish) < 1e-9);
    if (preset === 'larga') assert.equal(D.reglamentario, true, JSON.stringify(D.avisos));
    if (preset === 'media') assert.ok(D.avisos.some(a => a.cod === 'stop_corto' && /200 m/.test(a.txt)), 'media: el STOP a 200 m no entra');
    if (preset === 'actual') assert.ok(D.avisos.some(a => a.cod === 'ch_fuera') && D.reglamentario === false); }
});

test('layout vuelta: largada = llegada de la ida, misma distancia cronometrada, AC_AB_* en los mismos puntos deportivos', () => {
  for (const preset of ['media', 'personalizada']) { const { r } = gen(preset), R = { res: r, closed: false, length: r.total }, RV = A.reversedRoute(R), zv = RV.res.zone;
    assert.equal(zv.distanciaCronometrada, r.zone.distanciaCronometrada); assert.ok(Math.abs((zv.finish - zv.start) - zv.distanciaCronometrada) < 1e-6);
    assert.equal(zv.pre, r.zone.post); assert.equal(zv.post, r.zone.pre);
    assert.ok(zv.pres < zv.start && zv.stop > zv.finish, 'presentación antes de la largada y STOP después de la llegada');
    const ida = A.routeEmpties(r, O, false), vu = A.routeEmpties(RV.res, O, false), p = nm => emp(vu, nm)[1], q = nm => emp(ida, nm)[1];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    assert.ok(dd(mid(p('AC_AB_START_L'), p('AC_AB_START_R')), mid(q('AC_AB_FINISH_L'), q('AC_AB_FINISH_R'))) < 2.1, `${preset}: la largada de la vuelta es la llegada de la ida`);
    assert.ok(dd(mid(p('AC_AB_FINISH_L'), p('AC_AB_FINISH_R')), mid(q('AC_AB_START_L'), q('AC_AB_START_R'))) < 2.1, `${preset}: y al revés`);
    if (preset === 'personalizada') assert.ok(Object.values(zv.puntos).every(d => d >= 0 && d <= r.total + 1e-6)); }
});

test('migración: las ediciones quedan en el mismo lugar deportivo al cambiar la extensión (y al volver)', () => {
  const S = { edits: [{ kind: 'bump', d: 500, h: 0.4 }, { kind: 'surface', d0: 100, d1: 180, key: 'MUD' }, { kind: 'profile', pts: [{ d: 300, h: 1 }, { d: 340, h: 2 }], d0: 300, d1: 340 }, { kind: 'otro' }],
    huellones: { auto: true, barro: { k: 1, sect: [{ d0: 200, d1: 260, k: 0.5 }] }, ovr: { 'az:1:0': { d0: 400, d1: 450 }, 'az:1:1': { off: true } }, defs: {} }, userNotes: [{ d: 90, txt: 'cuidado' }] };
  const el = { value: '' }, logs = [], ED = { undo: [JSON.stringify({ e: [{ kind: 'bump', d: 500 }] })], redo: [], session: { base: JSON.stringify({ e: [{ kind: 'bump', d: 500 }], h: S.huellones }) } };
  const ref = S.edits[0];
  const M = new Function('M7ZONAS', 'S', 'ED', '$', 'log', 'document', fuente('m7MigrarProyecto') + '\nreturn m7MigrarProyecto;')(Z, S, ED, () => el, (t) => logs.push(t), {});
  assert.equal(M(60), 0, 'proyecto sin el dato: no se corre nada'); assert.equal(el.value, '60'); assert.equal(S.edits[0].d, 500);
  assert.equal(M(160), 3, 'actual → media: 3 ediciones con posición'); assert.equal(el.value, '160');
  assert.equal(S.edits[0], ref, 'misma referencia (el editor la guarda)'); assert.equal(S.edits[0].d, 600);
  assert.deepEqual([S.edits[1].d0, S.edits[1].d1], [200, 280]); assert.deepEqual(S.edits[2].pts.map(p => p.d), [400, 440]); assert.deepEqual([S.edits[2].d0, S.edits[2].d1], [400, 440]);
  assert.deepEqual(S.huellones.barro.sect[0], { d0: 300, d1: 360, k: 0.5 }); assert.deepEqual(S.huellones.ovr['az:1:0'], { d0: 500, d1: 550 }); assert.deepEqual(S.huellones.ovr['az:1:1'], { off: true });
  assert.equal(S.userNotes[0].d, 190); assert.equal(JSON.parse(ED.undo[0]).e[0].d, 600); assert.equal(JSON.parse(ED.session.base).h.barro.sect[0].d0, 300);
  assert.equal(Z.aDeportiva(600, { pre: 160 }), Z.aDeportiva(500, { pre: 60 }), 'misma coordenada deportiva');
  assert.equal(M(160), 0, 'misma extensión: nada'); M(60); assert.equal(S.edits[0].d, 500, 'vuelta a «actual»: donde estaba');
  assert.ok(logs.some(t => /corridos \+100 m/.test(t)));
});

test('sectores M5 (ventana = un proceso) con la extensión: las mallas de cada sector son las de la generación completa', () => {
  const { E } = gen('media'), todo = ruta(E.pts), plan = Core.planSectores(todo.C, todo.dist, { largo: 300 });
  assert.ok(plan.n >= 3, 'hay sectores');
  for (const k of [0, plan.n - 1, -1]) { // los dos sectores con extensión y el principal
    const ven = ruta(E.pts, { ventana: { largo: 300, k } }); assert.deepEqual(ven.dist, todo.dist, 'mismo eje y estaciones');
    assert.deepEqual(ven.hs, todo.hs, 'mismas alturas'); assert.equal(ven.meshes.length, todo.meshes.length);
    todo.meshes.forEach((m, i) => { const w = ven.meshes[i]; assert.equal(w.name, m.name); if (!w.fuera) assert.equal(firma(w), firma(m), `${m.name} (sector ${k + 1})`); });
  }
});

test('choques: avisa si la extensión pasa encima del propio recorrido', () => {
  // tramo en «U» cerrada: la extensión de la llegada vuelve sobre la largada
  const U = []; for (let d = 0; d <= 300; d += 5) U.push([d, 0]); for (let a = 0; a <= Math.PI; a += 0.05) U.push([300 + 5 * Math.sin(a), 5 - 5 * Math.cos(a)]); for (let d = 300; d >= 150; d -= 5) U.push([d, 10]);
  const E = Z.ejeRuta(U, Z.extension({ preset: 'personalizada', pre: 50, post: 300 }), 'personalizada');
  assert.ok(Z.choques(E, 13).some(c => c.lado === 'despues'), 'la llegada extendida pisa la largada');
  assert.deepEqual(Z.choques(gen('larga').E, 13), [], 'el recorrido de prueba no choca');
});
