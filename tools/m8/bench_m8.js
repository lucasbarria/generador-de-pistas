// M8-A (20/12/2026): auditoría de rendimiento reproducible del generador ACTUAL (antes de M8) sobre un proyecto sintético.
// Mide: carga inicial, generación (con las etapas que la app escribe en el registro), visor (mallas, triángulos, draw calls,
// geometrías/texturas en GPU, ms por cuadro, FPS girando la cámara), memoria (heap vivo tras GC, ArrayBuffers, RSS de Chrome)
// y, por cada control del editor (lomo, ancho, superficie, cuneta, huellones, árboles/objetos, densidad de vegetación,
// deshacer/rehacer, guardar): tiempo hasta el primer cambio visible y hasta quedar quieto, long tasks, y QUÉ se reconstruyó
// (cuentas completas del camino, parches de terreno, mallas del visor, bandas/tiras repintadas, regeneraciones completas,
// eventos disparados). Opcional: perfil de CPU por operación (--perfil-cpu).
// Uso (SIEMPRE con flock: un solo Chrome en la máquina):
//   flock /tmp/chrome.lock node tools/m8/bench_m8.js --tipo mixto --km 3 --out /tmp/m8a/corto.json [--perfil-cpu] [--ops a,b,c] [--tope-s 900]
'use strict';
const fs = require('fs'), path = require('path');
const { proyecto } = require('./fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
// UX M1 (22/12/2026): --gpu [ventana] mide con la placa de video (el Chrome de tools/estabilidad/cdp.js, el mismo de bench_editor --gpu; el
// json guarda en «gpu» el renderer de WebGL) y --root <carpeta> sirve las texturas desde otra copia del repo (como bench_editor --root)
const { abrir, evaluar, sleep } = o.gpu ? require('../estabilidad/cdp') : require('./cdp');
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), HTML = path.resolve(o.html || path.join(ROOT, 'index.html')), TOPE = (+o['tope-s'] || 900) * 1000;
const OPS_DEF = 'abrirEditor,seleccionar,lomoCrear,lomoAltura,lomoTecleo,lomoArrastre,ancho,superficie,cuneta,huellones,deshacer,rehacer,arbolPoner,arbolMover,objetos30,arbolMoverCon30,vegetacionDensidad,guardar';
const OPS = o.ops === 'ninguna' ? [] : (o.ops || OPS_DEF).split(',');
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
async function memoria(S, gc) {
  const m = {}; if (gc) { try { await Promise.race([S('HeapProfiler.collectGarbage'), sleep(60000)]); } catch (e) { m.errorGC = String(e.message); } }
  try { const h = await Promise.race([S('Runtime.getHeapUsage'), sleep(15000).then(() => null)]); if (h) { m.heapUsadoMB = Math.round(h.usedSize / 1e6); m.heapTotalMB = Math.round(h.totalSize / 1e6); if (h.backingStorageSize != null) m.arrayBuffersMB = Math.round(h.backingStorageSize / 1e6); } } catch (e) { m.errorHeap = String(e.message); }
  try { const r = await Promise.race([S('Performance.getMetrics'), sleep(15000).then(() => null)]); if (r) for (const q of r.metrics) if (/^(Nodes|JSEventListeners|Documents)$/.test(q.name)) m[q.name] = q.value; } catch (e) { m.errorMetricas = String(e.message); }
  return m;
}
async function perfilCpu(S, fn) { // top de funciones por tiempo propio (muestreo 1 ms)
  await S('Profiler.enable'); await S('Profiler.setSamplingInterval', { interval: 1000 }); await S('Profiler.start');
  const r = await fn(); if (r.caida || r.colgado) return { r, perfil: null };
  try { const { profile: p } = await Promise.race([S('Profiler.stop'), sleep(120000).then(() => ({ profile: null }))]); if (!p) return { r, perfil: null };
    const self = new Map(), byId = new Map(p.nodes.map(n => [n.id, n])), dt = p.timeDeltas;
    for (let i = 0; i < p.samples.length; i++) { const f = byId.get(p.samples[i]).callFrame, k = `${f.functionName || '(anónima)'} @${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); }
    // M8-C4: tiempo INCLUSIVO por función (cada función cuenta una vez por muestra aunque esté varias veces en la pila)
    const par = new Map(); for (const nd of p.nodes) for (const ch of (nd.children || [])) par.set(ch, nd.id);
    const inc = new Map(), pila = new Map(); const pilaDe = id => { if (pila.has(id)) return pila.get(id); const s = new Set(); let q = id; while (q != null) { const f = byId.get(q).callFrame; if (f.functionName) s.add(f.functionName); q = par.get(q); } const a = [...s]; pila.set(id, a); return a; };
    for (let i = 0; i < p.samples.length; i++) for (const k of pilaDe(p.samples[i])) inc.set(k, (inc.get(k) || 0) + (dt[i] || 0) / 1000);
    if (o['perfil-crudo']) { try { fs.mkdirSync(o['perfil-crudo'], { recursive: true }); fs.writeFileSync(path.join(o['perfil-crudo'], `${perfilCpu.n = (perfilCpu.n || 0) + 1}.cpuprofile`), JSON.stringify(p)); } catch (e) { console.warn('perfil crudo', e.message); } }
    return { r, perfil: { totalMs: Math.round((p.endTime - p.startTime) / 1000), top: [...self].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]), inclusivo: [...inc].sort((x, y) => y[1] - x[1]).slice(0, 40).map(([k, v]) => [k, Math.round(v)]) } };
  } catch (e) { return { r, perfil: { error: String(e.message) } }; }
}
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 3 });
  if (+o.arq === 2) P.arquitectura = 2; // M8-C2: proyecto NUEVO (arquitectura 2, edición por bloques); sin --arq: proyecto de siempre
  const res = { herramienta: 'tools/m8/bench_m8.js', arq: +o.arq === 2 ? 2 : 1, html: HTML, htmlBytes: fs.statSync(HTML).size, tipo: o.tipo || 'mixto', km: +o.km || 3, puntos: P.pick.path.length, inicio: new Date().toISOString(), maquina: { cpus: require('os').cpus().length, memGB: +(require('os').totalmem() / 2 ** 30).toFixed(1), gl: o.gpu ? 'placa de video (ver «gpu»)' : 'SwiftShader (CPU)' }, pasos: [] };
  const guardar = () => { if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); };
  const tAbrir = Date.now();
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: +o['heap-mb'] || 4096, log, ...(o.gpu ? { gpu: o.gpu === 'ventana' ? 'ventana' : 'headless' } : {}) });
  const fin = async c => { res.fin = new Date().toISOString(); res.consola = B.ev.consola.slice(-30); res.excepciones = B.ev.excepciones.slice(-20); res.caida = B.ev.caida; guardar(); await B.cerrar(); process.exit(c); };
  setTimeout(() => { log('TOPE GLOBAL'); res.topeGlobal = true; fin(3); }, (+o['tope-total-s'] || 5400) * 1000).unref();
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    const nav = await evaluar(B.S, `(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { domContentLoadedMs: Math.round(n.domContentLoadedEventEnd), loadMs: Math.round(n.loadEventEnd), transferBytes: n.transferSize || n.encodedBodySize } : null; })()`, 10000);
    res.carga = { msHastaLoadProject: Date.now() - tAbrir, navegacion: nav.valor, memoria: await memoria(B.S, true), picoRSSMB: B.pico() }; log('carga', JSON.stringify(res.carga));
    await evaluar(B.S, fs.readFileSync(path.join(__dirname, 'driver_m8.js'), 'utf8'), 30000);
    { const g = await evaluar(B.S, `(()=>{const c=document.createElement('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return {webgl:false};const x=gl.getExtension('WEBGL_debug_renderer_info');const r={webgl:true,renderer:x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};r.porCPU=/swiftshader|llvmpipe|softpipe|basic render|microsoft basic/i.test(r.renderer);const l=gl.getExtension('WEBGL_lose_context');if(l)l.loseContext();return r;})()`, 15000); res.gpu = g.ok ? g.valor : { error: g.error }; log('WebGL:', JSON.stringify(res.gpu)); } // UX M1
    // generar: tiempo total y etapas (mensajes del registro con su tiempo)
    const tg = await evaluar(B.S, `(async()=>{ __M8LOG.length = 0; const t = performance.now(); await loadProject(${JSON.stringify(P)}); const t1 = performance.now(); await generate(); const t2 = performance.now(); await __M8.quieto(); __M8.vigilar();
      return { msCargarProyecto: Math.round(t1 - t), msGenerar: Math.round(t2 - t1), msHastaQuieto: Math.round(performance.now() - t1), etapas: __M8LOG.map(([tt, m]) => [Math.round(tt - t1), m]).slice(0, 200), estado: __M8.estado() }; })()`, Math.max(TOPE, 3600000), B.ev.caidaP);
    res.generar = { ...(tg.valor || {}), ok: tg.ok, error: tg.error, longTasks: null, memoria: tg.ok ? await memoria(B.S, true) : null, picoRSSMB: B.pico() };
    const lt0 = await evaluar(B.S, '(() => { const L = window.__lt || []; const r = { n: L.length, maxMs: Math.max(0, ...L.map(x => x[1])), totalMs: L.reduce((s, x) => s + x[1], 0) }; L.length = 0; return r; })()', 10000); res.generar.longTasks = lt0.valor;
    guardar(); log('generar', tg.ok ? 'OK' : 'ERROR', res.generar.msGenerar, 'ms', tg.error || '');
    if (!tg.ok || B.ev.caida) return fin(2);
    await evaluar(B.S, `$('#viewer').style.display = 'block'; PV.invalidate(3);`, 10000); await sleep(1500);
    const v0 = await evaluar(B.S, '__M8.visor()', 120000); const f0 = await evaluar(B.S, '__M8.fps(4000)', 120000);
    res.visorDespuesDeGenerar = { ...(v0.valor || {}), fpsGirando: f0.valor }; log('visor', JSON.stringify(res.visorDespuesDeGenerar));
    guardar();
    for (const op of OPS) {
      await evaluar(B.S, 'window.__lt.length = 0', 5000); B.pico();
      const run = () => evaluar(B.S, `__M8.op(${JSON.stringify(op)})`, TOPE, B.ev.caidaP);
      const { r, perfil } = o['perfil-cpu'] ? await perfilCpu(B.S, run) : { r: await run(), perfil: null };
      const lt = r.colgado || r.caida ? null : await evaluar(B.S, '(() => { const L = window.__lt || []; return { n: L.length, maxMs: Math.max(0, ...L.map(x => x[1])), totalMs: L.reduce((s, x) => s + x[1], 0) }; })()', 15000);
      const mem = r.colgado || r.caida ? null : await memoria(B.S, true);
      const p = { op, ok: r.ok, msEvaluar: r.ms, colgado: !!r.colgado, caida: !!r.caida, error: r.error, ...(r.valor || {}), longTasks: lt && lt.valor, memoria: mem, picoRSSMB: B.pico(), perfil };
      res.pasos.push(p); guardar();
      log(op, r.ok ? 'OK' : (r.colgado ? 'COLGADO' : r.caida ? 'CAÍDA' : 'ERROR'), (r.valor && r.valor.ms) + ' ms', 'visible ' + (r.valor && r.valor.msPrimerCambioVisible), JSON.stringify(r.valor && r.valor.cuentas || {}).slice(0, 300), lt && lt.valor ? `LT max ${lt.valor.maxMs}` : '', mem ? `heap ${mem.heapUsadoMB} MB` : '', r.error ? r.error.slice(0, 200) : '');
      if (r.colgado || B.ev.caida) { res.bloqueo = { op, caida: B.ev.caida }; return fin(4); }
    }
    const v1 = await evaluar(B.S, '__M8.visor()', 120000); const f1 = await evaluar(B.S, '__M8.fps(4000)', 120000);
    res.visorAlFinal = { ...(v1.valor || {}), fpsGirando: f1.valor }; res.memoriaFinal = await memoria(B.S, true);
    fin(0);
  } catch (e) { res.errorHarness = String(e.stack || e); fin(1); }
})();
