// 15/12 (FASE3 §6 pendiente: «el editor 3D sigue usando buildRoute sincrónica: ~10 s trabado a 5 km»).
// El editor rehace el camino con Core.buildRouteAsync sobre una copia de las ediciones. Se corre el código REAL de
// src/editor3d.js (liveRoute, liveRouteCalc, liveRouteApply, liveCommit) en un contexto aislado con el núcleo real:
// 1) cediendo el hilo en cada paso da EXACTAMENTE el mismo camino que de una sola vez (sincrónico), por el camino rápido
//    (solo alturas: se mueven vértices) y por el lento (ancho: se rehacen las mallas);
// 2) dos ediciones seguidas mientras la primera se rehace: gana la última, se aplica una sola vez y nada queda mezclado;
// 3) si el resultado se reemplaza mientras tanto (regenerar), no se aplica nada encima;
// 4) liveCommit espera al camino rehecho y corre una sola vez aunque lo pidan varios;
// 5) la pintura de bandas y tiras que deja el ajuste se hace en la misma cola, cediendo; si llega otra edición se corta y lo
//    que faltaba queda anotado para el próximo ajuste.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();

const ed = fs.readFileSync(path.join(__dirname, '..', 'src', 'editor3d.js'), 'utf8');
const desde = (a, b) => { const i = ed.indexOf(a), j = ed.indexOf(b, i); assert.ok(i >= 0 && j > i, 'no encuentro ' + a); return ed.slice(i, j); };
const grab = start => { const i = ed.indexOf(start); assert.ok(i >= 0, 'no encuentro ' + start); let d = 0, j = ed.indexOf('{', i);
  for (; j < ed.length; j++) { if (ed[j] === '{') d++; else if (ed[j] === '}' && --d === 0) break; } return ed.slice(i, j + 1); };
const CODIGO = [desde('ED.rb = {', '\n// zona a recalcular al soltar'), grab('function edDirty('), grab('function liveCommit()')].join('\n');

const esc = E.escenarios().find(x => x.id === 'horquilla_R8');
// contexto con lo mínimo que usa el editor; editFns lee S.edits EN CADA LLAMADA (como el de app.js)
function contexto(ms) {
  const c = {
    Core, console, setTimeout, clearTimeout, Promise, JSON, Math, Set, Map, Float64Array, Infinity, isFinite, performance,
    ED: { pending: false }, PV: {}, log: () => {}, edHint: () => {}, $: () => null, applyEdits: () => { c.regenerado++; },
    pvAdd: () => {}, pvRemove: () => {}, cattleMeshes: () => [], barrierMeshes: () => [], tunnelMeshes: () => [],
    commits: [], regenerado: 0,
    editFns: () => ({
      offsetAt: d => { let s = 0; for (const e of c.S.edits) if (e.kind === 'bump') { const x = d - e.d; if (Math.abs(x) < e.len / 2) s += e.h * 0.5 * (1 + Math.cos(2 * Math.PI * x / e.len)); } return s; },
      widthAt: d => { let w = esc.args.width; for (const e of c.S.edits) if (e.kind === 'width' && d >= e.d0 && d <= e.d1) w = e.w; return w; },
      offsetBreaks: [],
    }),
  };
  c.liveCommitNow = () => c.commits.push(c.S.result.res);
  vm.createContext(c); vm.runInContext(CODIGO, c); c.ED.rb.ms = ms;
  // estado como después de generar: el camino sin ediciones
  const cache = { keyFn: () => JSON.stringify(c.S.edits.filter(e => e.kind === 'shape' || e.kind === 'segc' || e.kind === 'piso')) };
  c.S = { edits: [], lastTotal: 0, base: { closed: false, P: { inv: (x, y) => [x, y] } } };
  const res = Core.buildRoute({ ...esc.args, ...c.editFns(), cache });
  c.S.lastTotal = res.total;
  c.S.result = { mode: 'route', o: {}, res, meshes: [...res.meshes], info: {} };
  c.S.live = { routeArgs: { ...esc.args }, cache, sideSegs: [] };
  return c;
}
const rep = (k, v) => typeof v === 'function' ? 'fn' : v instanceof Map ? [...v] : v instanceof Float64Array ? [...v] : v;
const firma = c => { const h = crypto.createHash('sha256'), r = c.S.result.res;
  h.update(JSON.stringify(c.S.result.meshes.map(m => [m.name, m.mat, m.v, m.f, m.uv]), rep));
  for (const k of ['n', 'total', 'C', 'hs', 'SL', 'W', 'SURF', 'DL', 'DR', 'dist']) h.update(k + JSON.stringify(r[k], rep));
  return h.digest('hex'); };
const BUMP = h => ({ kind: 'bump', d: 120, h, len: 30 }), ANCHO = w => ({ kind: 'width', d0: 60, d1: 160, w });

for (const [nombre, edits] of [['camino rápido (lomada: solo alturas)', [BUMP(0.8)]], ['camino lento (ancho: mallas nuevas)', [ANCHO(9.5)]], ['los dos', [BUMP(0.8), ANCHO(9.5)]]]) {
  test(`editor: rehacer cediendo el hilo = de una sola vez (${nombre})`, async () => {
    const sinc = contexto(1e12), asinc = contexto(0);
    for (const c of [sinc, asinc]) c.S.edits.push(...JSON.parse(JSON.stringify(edits)));
    const antes = firma(asinc);
    let ticks = 0, etapas = 0; const iv = setInterval(() => ticks++, 0);
    const prog = asinc.edRbProg; asinc.edRbProg = et => { etapas++; prog(et); };
    let r1, r2; try { r1 = await sinc.liveRoute(); r2 = await asinc.liveRoute(); } finally { clearInterval(iv); }
    assert.equal(r1, true); assert.equal(r2, true, 'cambió el camino');
    assert.notEqual(firma(asinc), antes, 'la edición se aplicó');
    assert.equal(firma(asinc), firma(sinc), 'cediendo el hilo el camino sale distinto');
    assert.ok(etapas >= 2 && ticks > 0, `no soltó el hilo (pausas ${etapas}, temporizadores ${ticks})`);
    if (edits.some(e => e.kind === 'width')) { // el lento tiene que dar el mismo camino que Core.buildRoute con esas ediciones
      const ref = Core.buildRoute({ ...esc.args, ...asinc.editFns(), cache: asinc.S.live.cache });
      for (const k of ['hs', 'W', 'C', 'SURF']) assert.deepEqual(asinc.S.result.res[k], ref[k], k);
    }
    assert.equal(asinc.ED.rb.run, null); assert.equal(asinc.ED.rb.aplicadas, 1);
  });
}

for (const [nombre, A, B] of [['alturas', BUMP(0.5), BUMP(1.6)], ['ancho', ANCHO(8.5), ANCHO(11)]]) {
  test(`editor: dos ediciones seguidas mientras se rehace (${nombre}): gana la última, sin estados mezclados`, async () => {
    const ref = contexto(1e12); ref.S.edits.push({ ...B }); await ref.liveRoute();
    const c = contexto(0), vivo = c.S.edits; vivo.push({ ...A });
    let cambiada = false, vistasEnPaso = 0;
    const prog = c.edRbProg; c.edRbProg = et => { prog(et);
      if (c.S.edits !== vivo) vistasEnPaso++; // entre pasos el usuario ve SU lista, no la copia
      if (!cambiada) { cambiada = true; Object.assign(vivo[0], B); c.liveRoute(); } }; // la 2.ª edición llega en medio de la 1.ª
    const p = c.liveRoute(); await p; await c.edRouteIdle();
    assert.ok(cambiada, 'la segunda edición llegó mientras se rehacía');
    assert.equal(vistasEnPaso, 0, 'S.edits quedó cambiada por la copia fuera de un paso');
    assert.equal(c.S.edits, vivo, 'S.edits sigue siendo la lista del usuario');
    assert.deepEqual(c.S.edits, [B], 'las ediciones del usuario no se tocaron');
    assert.equal(c.ED.rb.aplicadas, 1, 'la primera, ya vieja, no se aplica');
    assert.equal(firma(c), firma(ref), 'el camino final es el de la última edición');
  });
}

test('editor: si el resultado se reemplaza mientras se rehace (regenerar), no se aplica nada encima', async () => {
  const c = contexto(0); c.S.edits.push(ANCHO(10));
  const viejo = c.S.result; let cambiado = false;
  const prog = c.edRbProg; c.edRbProg = et => { prog(et); if (!cambiado) { cambiado = true; c.S.result = { ...viejo, res: viejo.res, meshes: [...viejo.meshes] }; } };
  const nuevo = () => c.S.result; const r = await c.liveRoute();
  assert.ok(cambiado); assert.equal(r, false); assert.equal(c.ED.rb.aplicadas, 0);
  assert.equal(nuevo().res, viejo.res, 'no tocó el resultado nuevo');
});

test('editor: liveCommit espera al camino rehecho y corre una sola vez', async () => {
  const c = contexto(0); c.S.edits.push(BUMP(1));
  c.liveRoute(); const p1 = c.liveCommit(), p2 = c.liveCommit();
  assert.equal(c.commits.length, 0, 'no ajusta terreno ni paneles con el camino viejo');
  await Promise.all([p1, p2]);
  assert.equal(c.commits.length, 1); assert.equal(c.commits[0], c.S.result.res);
  // sin nada en curso corre en el momento (como antes)
  await c.liveCommit(); assert.equal(c.commits.length, 2);
  // pendiente de un arrastre (ED.pending): rehace y después ajusta
  c.S.edits[0].h = 2; c.ED.pending = true; const h0 = c.S.result.res.hs.slice();
  await c.liveCommit(); assert.equal(c.ED.pending, false); assert.equal(c.commits.length, 3);
  assert.notDeepEqual(c.S.result.res.hs, h0, 'el arrastre pendiente se aplicó antes de ajustar');
});

test('editor: un error al rehacer regenera todo (como antes) y no deja la cola trabada', async () => {
  const c = contexto(0); c.S.edits.push(BUMP(1));
  const fns = c.editFns; c.editFns = () => ({ ...fns(), offsetAt: () => { throw new Error('altura rota'); } });
  const r = await c.liveRoute();
  assert.equal(r, false); assert.equal(c.regenerado, 1); assert.equal(c.ED.rb.run, null);
});

// pintura con dobles: paintSideBandsAsync y paintG anotan lo que pintan (paintG cede varias veces por tira, como el real)
function conPintura(c) {
  const hecho = { bandas: [], tiras: [], refresh: [] }, espera = ms => { const t = performance.now(); while (performance.now() - t < ms); };
  c.STRIP_LEN = 80; c.TEX = {}; for (let k = 0; k < 6; k++) c.TEX['rs_' + k] = { k };
  c.paintSideBandsAsync = async (r, only) => { await null; hecho.bandas.push(...only); };
  c.stripsRefresh = names => hecho.refresh.push(...names);
  c.S.stripCtx = { strips: [0, 1, 2, 3, 4, 5].map(k => ({ name: 'rs_' + k, d0: k * 80 })), paintG: function* (k) { for (let i = 0; i < 4; i++) { espera(2); yield; } hecho.tiras.push(k); } };
  c.S.result.res.sideBands = true;
  return hecho;
}
test('editor: la pintura del ajuste (bandas y tiras) va en la cola, cediendo, y termina todo', async () => {
  const c = contexto(1), hecho = conPintura(c);
  c.ED.rb.pint = { R: c.S.result, L: c.S.live, r: c.S.result.res, only: new Set(['sb_L_1', 'sb_R_1']), range: [85, 230] };
  let ticks = 0; const iv = setInterval(() => ticks++, 0);
  try { await c.edRbStart(); } finally { clearInterval(iv); }
  assert.deepEqual(hecho.bandas, ['sb_L_1', 'sb_R_1']); assert.deepEqual(hecho.tiras, [1, 2]); assert.deepEqual(hecho.refresh, ['rs_1', 'rs_2']);
  assert.ok(ticks > 0, 'no cedió el hilo al pintar'); assert.equal(c.ED.rb.pint, null); assert.equal(c.S.live.stripRange, undefined);
});
test('editor: una edición en medio de la pintura la corta; lo que faltaba queda anotado y lo pinta el ajuste siguiente', async () => {
  const c = contexto(1), hecho = conPintura(c), L = c.S.live;
  c.ED.rb.pint = { R: c.S.result, L, r: c.S.result.res, only: new Set(['sb_L_0']), range: [5, 390] }; // tiras 0..4
  const pg = c.S.stripCtx.paintG; let n = 0;
  c.S.stripCtx.paintG = function* (k) { for (const x of pg(k)) { if (k === 1 && ++n === 2) { c.S.edits.push(BUMP(0.4)); c.liveRoute(); } yield x; } }; // llega una lomada pintando la tira 1
  const commits0 = c.commits.length; await c.edRbStart();
  assert.deepEqual(hecho.tiras, [0], 'la tira cortada no se da por pintada'); assert.deepEqual(hecho.refresh, ['rs_0']);
  assert.equal(c.ED.rb.aplicadas, 1, 'la edición se atendió'); assert.equal(c.commits.length, commits0, 'sin ajuste no se pinta lo anotado');
  // ESTABILIDAD-LARGOS: stripRange es una lista de rangos [a, b] (antes uno solo)
  const RG = L.stripRange && (Array.isArray(L.stripRange[0]) ? L.stripRange : [L.stripRange]);
  assert.ok(RG && RG[0][0] <= 81 && RG[RG.length - 1][1] >= 4 * 80 + 1, 'quedan anotadas las tiras 1 a 4: ' + JSON.stringify(L.stripRange));
  assert.ok(!RG.some(q => q[0] <= 79), 'la tira 0 ya pintada no se vuelve a anotar');
  // el ajuste siguiente (al soltar) las vuelve a mandar a pintar
  c.liveCommitNow = () => { c.commits.push(c.S.result.res); const range = L.stripRange; L.stripRange = null; c.ED.rb.pint = { R: c.S.result, L, r: c.S.result.res, only: new Set(), range }; };
  await c.liveCommit(); assert.deepEqual(hecho.tiras, [0, 1, 2, 3, 4]); assert.equal(L.stripRange, null);
});
