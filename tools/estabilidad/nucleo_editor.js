// ESTABILIDAD-LARGOS (16/12/2026): banco SIN navegador del camino de edición en vivo (src/editor3d.js: liveRoute →
// liveRouteCalc → Core.buildRouteAsync → liveRouteApply) con el núcleo real (src/core.js) sobre un eje sintético largo.
// Mide por edición: tiempo, tramos (sectores) invalidados, zona de terreno a recalcular (m²), metros de tiras a repintar,
// bandas de costado a repintar y mallas del camino nuevas / reusadas. El ajuste al soltar (liveCommitNow) no se corre (necesita
// el visor): se miden las zonas que le quedan anotadas, que son las que determinan su trabajo.
// Uso: node tools/estabilidad/nucleo_editor.js --src <carpeta con core.js, editor3d.js, rodadas.js> --km 20 [--tipo sinuoso] [--mascara] [--json]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { eje } = require('./fixtures');
function contextoEditor(src, args) {
  src = path.resolve(src);
  globalThis.RODADAS = require(path.join(src, 'rodadas.js')); delete require.cache[require.resolve(path.join(src, 'core.js'))];
  const Core = require(path.join(src, 'core.js'));
  const ed = fs.readFileSync(path.join(src, 'editor3d.js'), 'utf8');
  const desde = (a, b) => { const i = ed.indexOf(a), j = ed.indexOf(b, i); if (i < 0 || j < 0) throw new Error('no encuentro ' + a); return ed.slice(i, j); };
  const grab = start => { const i = ed.indexOf(start); let d = 0, j = ed.indexOf('{', i); for (; j < ed.length; j++) { if (ed[j] === '{') d++; else if (ed[j] === '}' && --d === 0) break; } return ed.slice(i, j + 1); };
  const CODIGO = [desde('ED.rb = {', '\n// al soltar: laterales'), grab('function liveCommit()')].join('\n');
  const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
  const c = { Core, console, setTimeout, clearTimeout, Promise, JSON, Math, Set, Map, Float64Array, Infinity, isFinite, performance, Array, Object, Number,
    ED: { pending: false }, PV: {}, log: () => {}, edHint: () => {}, $: () => null, applyEdits: () => { c.regenerado++; }, STRIP_LEN: 80,
    pvAdd: () => { c.cont.add++; }, pvRemove: () => { c.cont.rem++; }, cattleMeshes: () => [], barrierMeshes: () => [], tunnelMeshes: () => [], cont: { add: 0, rem: 0 }, regenerado: 0,
    editFns: () => ({
      widthAt: d => { let w = args.width; for (const e of c.S.edits) if (e.kind === 'width' && d >= e.d0 && d <= e.d1) w = e.w; return w; },
      bankAt: (d, k) => { for (let i = c.S.edits.length - 1; i >= 0; i--) { const e = c.S.edits[i]; if (e.kind === 'bank' && d >= e.d0 && d <= e.d1) return { abs: e.deg }; } return 0; },
      offsetAt: d => { let s = 0; for (const e of c.S.edits) if (e.kind === 'bump') s += e.h * bell(d - e.d, e.len / 2); return s; },
      offsetBreaks: [],
      shapeAt: c.S.edits.some(e => e.kind === 'shape') ? d => { let x = 0, y = 0; for (const e of c.S.edits) if (e.kind === 'shape') { const w = bell(d - e.d, e.r); x += e.dx * w; y += e.dy * w; } return [x, y]; } : null,
    }),
  };
  c.liveCommitNow = () => { const L = c.S.live, q = L.dirty; L.dirty = null; c.ultimoAjuste = { dirty: q, strips: L.stripRange }; L.stripRange = null; };
  vm.createContext(c); vm.runInContext(CODIGO, c); c.ED.rb.ms = 40;
  const cache = { keyFn: () => JSON.stringify(c.S.edits.filter(e => e.kind === 'shape' || e.kind === 'segc' || e.kind === 'piso')) };
  c.S = { edits: [], lastTotal: 0, base: { closed: false, P: { inv: (x, y) => [x, y] } } };
  const t0 = Date.now(), res = Core.buildRoute({ ...args, ...c.editFns(), cache }); c.msGenerar = Date.now() - t0;
  c.S.lastTotal = res.total; c.S.result = { mode: 'route', o: {}, res, meshes: [...res.meshes], info: {} };
  c.S.live = { routeArgs: { ...args }, cache, sideSegs: [] };
  return c;
}
function medidaAjuste(c) {
  const A = c.ultimoAjuste || {}, q = A.dirty, pad = 40; let area = 0, rects = 0, bandas = 0, tiras = 0;
  if (q) { const Z = q.rects && typeof c.edZonas === 'function' ? c.edZonas(q, pad) : [q]; rects = Z.length; for (const z of Z) { area += (z.maxx - z.minx + 2 * pad) * (z.maxy - z.miny + 2 * pad); bandas += 2 * (Math.floor((z.d1 + 10) / 100) - Math.floor((z.d0 - 10) / 100) + 1); } }
  const R = !A.strips ? [] : Array.isArray(A.strips[0]) ? A.strips : [A.strips]; for (const [a, b] of R) tiras += isFinite(a) && isFinite(b) ? Math.max(0, b - a) : Infinity;
  return { zonas: rects, terrenoKm2: +(area / 1e6).toFixed(3), bandasCostado: bandas, tirasM: Math.round(tiras) };
}
// --mascara (integración 20/12): además, la franja física de la calzada con la máscara REAL (src/rgmask.js) y una bandClass igual a
// CURVAS.bandClass de la app (mayoría de 5 muestras de RGMASK.at por celda), piso ripio y curvas para la máscara (sintéticas, desde
// la curvatura). Es la parte más cara de rehacer el camino en la app (≈50 % de Core.buildRoute en el perfil de Chrome).
function argsMascara(src) {
  const RG = require(path.join(path.resolve(src), 'rgmask.js')); RG.setFloors('ripio', [], []);
  const cls = m => m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N';
  const bandClass = (d, s, hw) => { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [a, b] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const k = cls(RG.at(d + a, s + b, hw)); c[k] = (c[k] || 0) + 1; }
    let best = 'N', bn = -1; for (const k of ['B', 'T', 'L', 'N']) if ((c[k] || 0) > bn) { bn = c[k] || 0; best = k; } return best; };
  const onCurv = (K, dist, step, closed, total) => { const N = Math.ceil(total) + 2, B = new Float32Array(N), BS = new Int8Array(N), CUT = new Float32Array(N), CS = new Int8Array(N);
    for (let d = 0, i = 0; d < N; d++) { while (i < K.length - 2 && dist[i + 1] < d) i++; const k = K[Math.min(i, K.length - 1)]; B[d] = Math.min(1, Math.abs(k) * 40); BS[d] = k >= 0 ? -1 : 1; CUT[d] = Math.min(1, Math.abs(k) * 30); CS[d] = k >= 0 ? 1 : -1; }
    RG.setCurves({ B, BS, CUT, CS, shift: 0.35, ancho: 1.6 }); };
  return { surfaceAt: () => 'GRAVEL', reliefAt: (d, s) => 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7), bandClass, onCurv,
    bandClassFirma: typeof RG.firmaBandas === 'function' ? d => RG.firmaBandas(d) : undefined, bandClassVer: typeof RG.versionBandas === 'function' ? () => RG.versionBandas() : undefined };
}
async function correr({ src, km, tipo = 'sinuoso', mascara = false }) {
  // eje sintético en metros (mismo generador que los proyectos de prueba), cada 25 m; terreno ondulado suave
  const P = eje(tipo, km), lat0 = P[0][0], k = 111320, pts = P.map(([la, lo]) => [(lo - P[0][1]) * k * Math.cos(lat0 * Math.PI / 180), (la - lat0) * k]);
  const args = { closed: false, width: 7, hSmooth: 20, ditch: 'both', procAccess: false, stones: 0, pts, height: (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170), ...(mascara ? argsMascara(src) : {}) };
  const c = contextoEditor(src, args), r0 = c.S.result.res, mid = r0.total / 2, out = { km, tipo, mascara, n: r0.n, mallasCamino: r0.meshes.length, msGenerar: c.msGenerar, ediciones: [] };
  const ops = [
    ['curva (mover punto)', () => c.S.edits.push({ kind: 'shape', d: mid, dx: 2.5, dy: 1.5, r: 60 })],
    ['curva (radio/alcance)', () => { c.S.edits.find(e => e.kind === 'shape').r = 80; }],
    ['ancho', () => c.S.edits.push({ kind: 'width', d0: mid + 300, d1: mid + 400, w: 8.2 })],
    ['peralte', () => c.S.edits.push({ kind: 'bank', d0: mid - 400, d1: mid - 300, abs: true, deg: 4 })],
    ['lomada (solo alturas)', () => c.S.edits.push({ kind: 'bump', d: mid + 700, h: 0.4, len: 12 })],
    ['deshacer (sacar lomada)', () => c.S.edits.pop()],
  ];
  for (const [nombre, f] of ops) {
    f(); c.cont.add = c.cont.rem = 0; c.ultimoAjuste = null; const t = Date.now();
    await c.liveRoute(); await c.liveCommit();
    const BC = c.S.live.cache && c.S.live.cache.bandas;
    out.ediciones.push({ op: nombre, ms: Date.now() - t, filasFranjas: BC ? { reusadas: BC.usadas, calculadas: BC.hechas } : null, sectores: c.ED.stats ? c.ED.stats.sectores : null, mallasNuevas: c.cont.add, mallasQuitadas: c.cont.rem, mallasReusadas: c.ED.stats ? c.ED.stats.mallasReusadas : 0, ...medidaAjuste(c), regenerado: c.regenerado });
  }
  return out;
}
if (require.main === module) {
  const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  correr({ src: path.resolve(o.src || path.join(__dirname, '..', '..', 'src')), km: +o.km || 10, tipo: o.tipo || 'sinuoso', mascara: !!o.mascara }).then(r => {
    if (o.json) { console.log(JSON.stringify(r)); return; }
    console.log(`${r.km} km ${r.tipo}${r.mascara ? ' (máscara real)' : ''}: ${r.n} puntos, ${r.mallasCamino} mallas del camino, generar ${r.msGenerar} ms`);
    for (const e of r.ediciones) console.log(`  ${e.op.padEnd(24)} ${String(e.ms).padStart(6)} ms  sectores ${e.sectores}  mallas +${e.mallasNuevas} −${e.mallasQuitadas} =${e.mallasReusadas}  zonas ${e.zonas} terreno ${e.terrenoKm2} km²  bandas ${e.bandasCostado}  tiras ${e.tirasM} m`);
  });
}
module.exports = { correr, contextoEditor };
