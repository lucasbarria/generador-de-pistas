// M8-C3 (20/12/2026): perfil de CPU del núcleo por edición (arquitectura 2), sin navegador. Mismo camino que tools/m8c2/nucleo_c2.js
// (liveRoute → Core.buildRouteAsync → liveRouteApply) y además: tiempo por etapa de la cuenta (las marcas `yield` de buildRouteG) y
// las funciones con más tiempo propio (inspector de V8). Recorridos sintéticos (tools/m8c2/fixtures.js; nunca Parque Nacional).
// Uso: node --expose-gc --max-old-space-size=4000 tools/m8c3/perfil_nucleo.js --km 6 [--arq 2] [--caso costados] [--ops lomo,ancho] [--top 25]
'use strict';
const path = require('path'), inspector = require('inspector');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const src = path.resolve(o.src || path.join(__dirname, '..', '..', 'src'));
const F = require('../m8c2/fixtures.js')(src), { contextoEditor } = require('../estabilidad/nucleo_editor.js');
const ses = new inspector.Session(); ses.connect(); const post = (m, p) => new Promise((r, j) => ses.post(m, p || {}, (e, x) => e ? j(e) : r(x)));
(async () => {
  const km = +o.km || 6, arq = +o.arq === 1 ? 1 : 2, caso = o.caso || 'costados', TOP = +o.top || 25;
  const base = F.casos[caso](km, arq === 2 ? { arq: 2 } : {}), s0 = base.surfaceAt, r0 = base.rutAt || (() => null);
  const HE = { c: null }, E = () => HE.c ? HE.c.S.edits : [];
  const extra = {
    surfaceAt: (d, h) => { for (let i = E().length - 1; i >= 0; i--) { const e = E()[i]; if (e.kind === 'piso' && d >= e.d0 && d <= e.d1) return e.sup; } return s0(d, h); },
    rutAt: d => { for (const e of E()) if (e.kind === 'ruts' && d >= e.d0 && d <= e.d1) return { D: e.D, tw: 0.8 }; return r0(d); },
    sectionAt: (d, sd) => { for (const e of E()) if (e.kind === 'section' && d >= e.d0 && d <= e.d1) return { t: 1, ditch: e.ditch }; return null; } };
  const c = contextoEditor(src, { ...base, width: 7, ...extra }), orig = c.editFns; HE.c = c; c.editFns = () => ({ ...orig(), ...extra });
  c.edExtent = e => e.d !== undefined ? (e.kind === 'shape' ? [e.d - e.r, e.d + e.r] : [e.d - e.len, e.d + e.len]) : [e.d0, e.d1];
  c.edRutSig = Ed => JSON.stringify({ r: Ed.filter(e => e.kind === 'ruts').map(e => [e.d0, e.d1, e.D]) });
  c.edRutDif = (x, y) => { const A = JSON.parse(x).r, B = JSON.parse(y).r, k = q => JSON.stringify(q), sA = new Set(A.map(k)), sB = new Set(B.map(k)); return [...A.filter(q => !sB.has(k(q))), ...B.filter(q => !sA.has(k(q)))]; };
  c.S.live.ed2 = JSON.stringify(c.S.edits); c.S.live.rutSig = c.edRutSig(c.S.edits);
  // etapas: envuelve buildRouteAsync para medir cada paso del generador por su marca
  const Core = c.Core, BRA = Core.buildRouteAsync; let ET = null;
  c.Core = { ...Core, buildRouteAsync: (args, onY, ms, paso) => BRA(args, onY, ms, f => { const t = performance.now(), r = paso ? paso(f) : f(); const k = r.done ? 'final' : r.value; if (ET) ET[ET._ult || 'inicio'] = (ET[ET._ult || 'inicio'] || 0) + performance.now() - t; ET._ult = k; return r; }) };
  const r0g = c.S.result.res, mid = r0g.total / 2, gc = () => { if (global.gc) global.gc(); return Math.round(process.memoryUsage().heapUsed / 1e6); };
  const ops = { lomo: () => E().push({ kind: 'bump', d: mid + 700, h: 0.4, len: 12 }), curva: () => E().push({ kind: 'shape', d: mid, dx: 2.5, dy: 1.5, r: 60 }),
    ancho: () => E().push({ kind: 'width', d0: mid + 300, d1: mid + 400, w: 8.2 }), superficie: () => E().push({ kind: 'piso', d0: mid - 500, d1: mid - 440, sup: 'MUD' }),
    cuneta: () => E().push({ kind: 'section', d0: mid - 900, d1: mid - 820, ditch: 0.45 }), huellones: () => E().push({ kind: 'ruts', d0: mid + 1100, d1: mid + 1180, D: 0.07 }), deshacer: () => E().pop() };
  const lista = (o.ops || 'lomo,curva,ancho,superficie,cuneta,huellones,deshacer').split(',');
  await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 200 });
  const out = { km, arq, caso, msGenerar: c.msGenerar, ops: [] };
  for (const nom of lista) {
    ops[nom](); gc(); ET = {}; if (o.alloc) await post('HeapProfiler.startSampling', { samplingInterval: 65536, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); await post('Profiler.start'); const t = performance.now(); let tg = 0;
    const gcObs = new (require('perf_hooks').PerformanceObserver)(l => { for (const e of l.getEntries()) tg += e.duration; }); gcObs.observe({ entryTypes: ['gc'] });
    await c.liveRoute(); await c.liveCommit(); const ms = performance.now() - t; const { profile } = await post('Profiler.stop'); gcObs.disconnect();
    let ALLOC = null; if (o.alloc) { const { profile: hp } = await post('HeapProfiler.stopSampling'); const m = new Map(); let totA = 0;
      const walk = (n, top) => { const cf = n.callFrame, k = (cf.url || '').match(/core\.js|rgmask\.js|rodadas\.js|evalmachine/) ? `${cf.functionName || '(anón)'} ${path.basename(cf.url)}:${cf.lineNumber + 1}` : top; if (n.selfSize) { m.set(k || '(otro)', (m.get(k || '(otro)') || 0) + n.selfSize); totA += n.selfSize; } for (const c of n.children || []) walk(c, k); };
      walk(hp.head, null); ALLOC = { totalMB: Math.round(totA / 1e6), top: [...m].sort((x, y) => y[1] - x[1]).slice(0, 20).map(([k, v]) => [k, Math.round(v / 1e6)]) }; }
    const self = new Map(), dt = profile.timeDeltas, byId = new Map(profile.nodes.map(n => [n.id, n])); const cnt = new Map(); for (const s of profile.samples) cnt.set(s, (cnt.get(s) || 0) + 1);
    const tot = profile.samples.length;
    for (const [id, k] of cnt) { const n = byId.get(id), cf = n.callFrame, key = `${cf.functionName || '(anón)'} ${path.basename(cf.url || '')}:${cf.lineNumber + 1}`; self.set(key, (self.get(key) || 0) + k); }
    const lin = new Map(); if (o.lineas) for (const n of profile.nodes) if ((n.callFrame.url || '').endsWith('core.js') && n.positionTicks) for (const t of n.positionTicks) lin.set(t.line, (lin.get(t.line) || 0) + t.ticks);
    const topL = [...lin].sort((x, y) => y[1] - x[1]).slice(0, +o.lineas || 0).map(([k, v]) => ['core.js:' + k, Math.round(v / tot * ms)]);
    const top = [...self].sort((x, y) => y[1] - x[1]).slice(0, TOP).map(([k, v]) => [k, Math.round(v / tot * ms)]);
    const r = c.S.result.res; delete ET._ult;
    const q = { op: nom, ms: Math.round(ms), gcMs: Math.round(tg), bloques: r.arq2 && r.arq2.rango ? r.arq2.rango.bloques : null, modo: r.arq2 && r.arq2.rango ? r.arq2.rango.modo : 'completo', etapas: Object.fromEntries(Object.entries(ET).map(([k, v]) => [k, Math.round(v)])), heapMB: gc(), top, alloc: ALLOC };
    out.ops.push(q); if (!o.json) { console.log(`== ${nom} ${q.ms} ms (gc ${q.gcMs}) bl ${q.bloques} ${q.modo} heap ${q.heapMB}`); console.log('  etapas', JSON.stringify(q.etapas)); for (const [k, v] of top) console.log('   ', String(v).padStart(5), k); if (ALLOC) { console.log('  asignado MB', ALLOC.totalMB); for (const [k, v] of ALLOC.top) console.log('  A', String(v).padStart(5), k); } for (const [k, v] of topL) console.log('  L', String(v).padStart(5), k); }
  }
  if (o.json) console.log(JSON.stringify(out));
})();
