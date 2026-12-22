// M8-C2 (20/12/2026): banco SIN navegador del camino de edición real del editor (src/editor3d.js: liveRoute → Core.buildRouteAsync →
// liveRouteApply, con tools/estabilidad/nucleo_editor.js) sobre recorridos sintéticos con la máscara real, costados de Río Grande y
// rodadas (tools/m8c2/fixtures.js, caso «costados»; no son caminos reales ni Parque Nacional). Mide por operación: tiempo, bloques
// rehechos, mallas nuevas/quitadas/reusadas y heap. --arq 1 = proyectos de siempre (antes), --arq 2 = proyectos nuevos (después).
// --verificar: después de cada operación compara con una cuenta completa (arquitectura 2) y cuenta las mallas distintas.
// Uso: node --expose-gc --max-old-space-size=6000 tools/m8c2/nucleo_c2.js --km 20 --arq 2 [--verificar] [--json]
'use strict';
const path = require('path');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const src = path.resolve(o.src || path.join(__dirname, '..', '..', 'src'));
const F = require('./fixtures.js')(src), { contextoEditor } = require('../estabilidad/nucleo_editor.js');
(async () => {
  const km = +o.km || 3, arq = +o.arq === 2 ? 2 : 1, caso = o.caso || 'costados';
  const base = F.casos[caso](km, arq === 2 ? { arq: 2 } : {}), s0 = base.surfaceAt, r0 = base.rutAt || (() => null);
  const HE = { c: null }, E = () => HE.c ? HE.c.S.edits : [];
  const extra = {
    surfaceAt: (d, h) => { for (let i = E().length - 1; i >= 0; i--) { const e = E()[i]; if (e.kind === 'piso' && d >= e.d0 && d <= e.d1) return e.sup; } return s0(d, h); },
    rutAt: d => { for (const e of E()) if (e.kind === 'ruts' && d >= e.d0 && d <= e.d1) return { D: e.D, tw: 0.8 }; return r0(d); },
    sectionAt: (d, sd) => { for (const e of E()) if (e.kind === 'section' && d >= e.d0 && d <= e.d1) return { t: 1, ditch: e.ditch }; return null; } };
  // las mismas funciones al generar y al editar (como routeArgs + editFns de la app)
  const c = contextoEditor(src, { ...base, width: 7, ...extra }), orig = c.editFns; HE.c = c; c.editFns = () => ({ ...orig(), ...extra });
  c.edExtent = e => e.d !== undefined ? (e.kind === 'shape' ? [e.d - e.r, e.d + e.r] : [e.d - e.len, e.d + e.len]) : [e.d0, e.d1];
  c.edRutSig = Ed => JSON.stringify({ r: Ed.filter(e => e.kind === 'ruts').map(e => [e.d0, e.d1, e.D]) }); // como el editor de huellones de la app
  c.edRutDif = (x, y) => { const A = JSON.parse(x).r, B = JSON.parse(y).r, k = q => JSON.stringify(q), sA = new Set(A.map(k)), sB = new Set(B.map(k)); return [...A.filter(q => !sB.has(k(q))), ...B.filter(q => !sA.has(k(q)))]; };
  c.S.live.ed2 = JSON.stringify(c.S.edits); c.S.live.rutSig = c.edRutSig(c.S.edits); // como app.js al generar
  const r0g = c.S.result.res, mid = r0g.total / 2, gc = () => { if (global.gc) global.gc(); return Math.round(process.memoryUsage().heapUsed / 1e6); };
  const out = { km, arq, caso, n: r0g.n, mallas: r0g.meshes.length, msGenerar: c.msGenerar, heapGenerarMB: gc(), ops: [] };
  const ops = [['lomo', () => E().push({ kind: 'bump', d: mid + 700, h: 0.4, len: 12 })], ['curva', () => E().push({ kind: 'shape', d: mid, dx: 2.5, dy: 1.5, r: 60 })],
    ['ancho', () => E().push({ kind: 'width', d0: mid + 300, d1: mid + 400, w: 8.2 })], ['superficie', () => E().push({ kind: 'piso', d0: mid - 500, d1: mid - 440, sup: 'MUD' })],
    ['cuneta', () => E().push({ kind: 'section', d0: mid - 900, d1: mid - 820, ditch: 0.45 })], ['huellones', () => E().push({ kind: 'ruts', d0: mid + 1100, d1: mid + 1180, D: 0.07 })],
    ['deshacer', () => E().pop()]];
  for (const [nom, f] of ops) {
    f(); c.cont.add = c.cont.rem = 0; const t = Date.now(); await c.liveRoute(); await c.liveCommit(); const ms = Date.now() - t, r = c.S.result.res;
    const q = { op: nom, ms, mallasNuevas: c.cont.add, mallasQuitadas: c.cont.rem, mallasReusadas: c.ED.stats ? c.ED.stats.mallasReusadas : null, mallas: r.meshes.length,
      bloques: r.arq2 && r.arq2.rango ? r.arq2.rango.bloques : null, bloquesTotal: r.arq2 && r.arq2.rango ? r.arq2.rango.total : null, modo: r.arq2 && r.arq2.rango ? r.arq2.rango.modo : 'completo', heapMB: gc() };
    if (o.verificar && arq === 2) { const full = F.Core.buildRoute({ ...base, ...c.editFns(), arq: 2 }); const A = r.meshes.map(F.huellaMalla), B = full.meshes.map(F.huellaMalla); let d = 0; for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) { if (!d && o.debug) { const x = r.meshes[i], y = full.meshes[i]; console.log('primera distinta', i, x && x.name, y && y.name, Object.keys(x || {}).filter(k => JSON.stringify(x[k]) !== JSON.stringify((y || {})[k]))); } d++; } q.distintasDelCompleto = d; q.huellaIgual = F.huella(r, { sinStats: 1 }) === F.huella(full, { sinStats: 1 }); }
    out.ops.push(q); if (!o.json) console.log(JSON.stringify(q));
  }
  if (o.json) console.log(JSON.stringify(out)); else console.log(`${km} km arq ${arq}: generar ${out.msGenerar} ms, ${out.mallas} mallas`);
})();
