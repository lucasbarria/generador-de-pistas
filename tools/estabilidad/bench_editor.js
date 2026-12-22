// ESTABILIDAD-LARGOS: reproduce y mide las operaciones del editor de la misión §4 sobre un proyecto sintético.
// M8-C2 (20/12/2026): --arq 2 abre el proyecto como NUEVO (arquitectura 2: el editor rehace solo los bloques tocados); sin --arq, como
// un proyecto de siempre. En la PC de Lucas (Windows, sin flock; index.html compilado con build.py y Chrome instalado):
//   set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
//   node tools\estabilidad\bench_editor.js --tipo mixto --km 20 --out antes_20.json --tope-s 1800
//   node tools\estabilidad\bench_editor.js --tipo mixto --km 20 --arq 2 --out despues_20.json --tope-s 1800
//   (lo mismo con --km 40; comparar con python tools\estabilidad\tabla.py antes_20.json despues_20.json)
// Uso (en esta máquina SIEMPRE con flock: un solo Chrome en la máquina):
//   flock /tmp/chrome.lock node tools/estabilidad/bench_editor.js --html <index.html> --tipo mixto --km 6 --out res.json [--tope-s 600] [--perfil-cpu]
// M8-C4 (21/12/2026): --gpu mide con la placa de video (headless con aceleración por hardware; en Windows ANGLE/Direct3D 11, sin
// --disable-gpu ni SwiftShader); --gpu ventana abre Chrome con ventana (si headless no toma la placa). El json guarda en «gpu» el
// renderer que informó WebGL (WEBGL_debug_renderer_info): si dice SwiftShader/llvmpipe/Basic Render, NO usó la placa. Ej. (PC de Lucas):
//   node tools\estabilidad\bench_editor.js --tipo mixto --km 20 --arq 2 --gpu --out gpu_20.json --tope-s 1800
// --tope-gen-s N: tope propio de cargar+generar (por defecto 1800 s; a 40 km usar 5400). --tope-total-s sube el tope global (3600 s).
// --sondeo-gpu: registra el renderer de WebGL en los 4 modos (defecto, swiftshader, headless con placa, ventana) en «sondeoGPU».
// Cada paso guarda además «picoHeapMB»: el máximo de usedJSHeapSize muestreado cada 250 ms en la página (para ver picos como el de reabrir).
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('./cdp');
const { proyecto } = require('./fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
// M8-C5: --root <carpeta> sirve los archivos de la página (texturas del preset, etc.) desde otra copia del repo (p. ej. una con las
// texturas de Git LFS bajadas); por defecto, este mismo repo
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), HTML = path.resolve(o.html || path.join(ROOT, 'index.html')), TOPE = (+o['tope-s'] || 600) * 1000;
// M8-C4: --ciclo-reabrir agrega guardar → cerrar la página → reabrir → editar/deshacer/rehacer/guardar (con verificación) dos veces
const OPS = (o.ops || 'abrirEditor,seleccionarCurva,moverPunto,radio,ancho,peralte,deshacer,rehacer,superficie,cuneta,confirmarGuardar,reabrir' + (o['ciclo-reabrir'] ? ',editarTrasReabrir,confirmarGuardar,cerrarPagina,reabrir,seleccionarCurva,editarTrasReabrir,confirmarGuardar,cerrarPagina,reabrir' : '')).split(',');
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
async function metricas(S, gc) {
  const m = {}; if (gc) { const t = Date.now(); try { await Promise.race([S('HeapProfiler.collectGarbage'), sleep(60000)]); } catch (e) { m.errorGC = String(e.message); } m.gcMs = Date.now() - t; } // heap VIVO (sin basura): para ver fugas entre ediciones try { const r = await Promise.race([S('Performance.getMetrics'), sleep(15000).then(() => null)]); if (r) for (const q of r.metrics) if (/JSHeap|Nodes|TaskDuration|ScriptDuration|LayoutCount|RecalcStyleCount/.test(q.name)) m[q.name] = q.value; } catch (e) { m.error = String(e.message); }
  try { const h = await Promise.race([S('Runtime.getHeapUsage'), sleep(15000).then(() => null)]); if (h) { m.heapUsedMB = Math.round(h.usedSize / 1e6); m.heapTotalMB = Math.round(h.totalSize / 1e6); if (h.backingStorageSize != null) m.arrayBuffersMB = Math.round(h.backingStorageSize / 1e6); if (h.embedderHeapUsedSize != null) m.embedderMB = Math.round(h.embedderHeapUsedSize / 1e6); } } catch (e) { m.errorHeap = String(e.message); }
  return m;
}
async function perfilCpu(S, nombre, fn) { // CPU profile resumido: top 15 funciones por tiempo propio
  await S('Profiler.enable'); await S('Profiler.setSamplingInterval', { interval: 1000 }); await S('Profiler.start');
  const r = await fn(); let top = null; if (r.caida) return { r, perfil: null };
  try { const { profile: p } = await Promise.race([S('Profiler.stop'), sleep(120000).then(() => ({ profile: null }))]); if (p) {
    const self = new Map(), byId = new Map(p.nodes.map(n => [n.id, n])), dt = p.timeDeltas, total = (p.endTime - p.startTime) / 1000;
    for (let i = 0; i < p.samples.length; i++) { const n = byId.get(p.samples[i]), f = n.callFrame, k = `${f.functionName || '(anónima)'} @${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); }
    // tiempo INCLUSIVO de las funciones de entrada del flujo de edición (la primera que aparece subiendo por la pila)
    const parent = new Map(); for (const nd of p.nodes) for (const ch of (nd.children || [])) parent.set(ch, nd.id);
    const ENTRADAS = ['buildRouteG', 'paintSideBandsG', 'paintG', 'paint', 'patchTerrain', 'liveCommitNow', 'liveRouteApply', 'pvAdd', 'pvRemove', 'pvSync', 'buildRoadStrips', 'sideToTerrain', 'buildSideRoads', 'gripAnalysis', 'paceNotes', 'routeEmpties', 'drawProfile', 'renderEdits', 'edRefresh', 'edReusar', 'render', 'applyEdits', 'rebuild', 'saveAutoNow', 'projectState', 'loadProject', 'generate', 'stripsRefresh', 'computeVertexNormals', 'edPintar'];
    const incl = new Map(), cache = new Map();
    const raiz = id => { if (cache.has(id)) return cache.get(id); let q = id, r = '(otro)'; const pila = [];
      while (q != null) { const f = byId.get(q).callFrame; pila.push(f.functionName); q = parent.get(q); }
      for (let i = pila.length - 1; i >= 0; i--) if (ENTRADAS.includes(pila[i])) { r = pila[i]; break; } // la más externa
      const interna = pila.find(nm => ENTRADAS.includes(nm)) || '(otro)';
      if (r === '(otro)') { const nom = pila.filter(nm => nm && !/^\((root|program|idle|garbage collector)\)$/.test(nm)); const v = nom.length ? '(otro: ' + nom.slice(-3).reverse().join(' > ') + ')' : '(' + (pila[0] || 'otro') + ')'; cache.set(id, v); return v; }
      const v = r === interna ? r : r + ' > ' + interna; cache.set(id, v); return v; };
    for (let i = 0; i < p.samples.length; i++) { const k = raiz(p.samples[i]); incl.set(k, (incl.get(k) || 0) + (dt[i] || 0) / 1000); }
    top = { totalMs: Math.round(total), top: [...self].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]), inclusivo: [...incl].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]) }; } } catch (e) { top = { error: String(e.message) }; }
  return { r, perfil: top };
}
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 2 }), res = { html: HTML, tipo: o.tipo || 'mixto', km: +o.km || 2, puntos: P.pick.path.length, pasos: [], inicio: new Date().toISOString() };
  if (+o.arq === 2) P.arquitectura = 2; // M8-C2: proyecto NUEVO (arquitectura 2, edición por bloques); sin --arq: proyecto de siempre
  const guardar = () => { if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); };
  // M8-C4: --sondeo-gpu: antes de medir abre Chrome un momento en cada modo (defecto de Chrome, SwiftShader, placa headless, placa con
  // ventana) y guarda en res.sondeoGPU el renderer que informa WebGL en cada uno (para saber si la aceleración existe y cuál se usa)
  const SONDA = `(()=>{const c=document.createElement('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return {webgl:false};const x=gl.getExtension('WEBGL_debug_renderer_info');
      const r={webgl:true,version:gl.getParameter(gl.VERSION),vendor:x?gl.getParameter(x.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),renderer:x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
      r.porCPU=/swiftshader|llvmpipe|softpipe|basic render|microsoft basic/i.test(r.renderer+' '+r.vendor);const l=gl.getExtension('WEBGL_lose_context');if(l)l.loseContext();return r;})()`;
  if (o['sondeo-gpu']) { res.sondeoGPU = {};
    for (const modo of ['defecto', null, 'headless', 'ventana']) { const nom = modo || 'swiftshader'; let Bq = null;
      try { Bq = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 1024, log, gpu: modo }); await sleep(3000); const g = await evaluar(Bq.S, SONDA, 30000); res.sondeoGPU[nom] = g.ok ? g.valor : { error: g.error }; }
      catch (e) { res.sondeoGPU[nom] = { error: String(e.message || e) }; } finally { if (Bq) await Bq.cerrar().catch(() => {}); }
      log('sondeo GPU', nom, JSON.stringify(res.sondeoGPU[nom])); guardar(); } }
  const GPU = o.gpu ? (o.gpu === 'ventana' ? 'ventana' : 'headless') : null; res.modoGPU = GPU || 'swiftshader';
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: +o['heap-mb'] || 4096, log, gpu: GPU });
  const fin = async c => { res.fin = new Date().toISOString(); res.consola = B.ev.consola.slice(-40); res.excepciones = B.ev.excepciones.slice(-20); res.caida = B.ev.caida; guardar(); try { await B.cerrar(); } catch (e) { res.errorCerrar = String(e.message || e); } res.chromeCerrados = B.cerrados; guardar(); process.exit(c); }; // M8-C4: qué procesos de Chrome se cerraron
  setTimeout(() => { log('TOPE GLOBAL'); res.topeGlobal = true; fin(3); }, (+o['tope-total-s'] || Math.max(3600, (+o['tope-gen-s'] || 1800) + 1800)) * 1000).unref();
  try {
    for (let t = 0; t < 120; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(1000); }
    await evaluar(B.S, fs.readFileSync(path.join(__dirname, 'driver_pagina.js'), 'utf8'), 30000);
    { const g = await evaluar(B.S, `(()=>{const c=document.createElement('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return {webgl:false};const x=gl.getExtension('WEBGL_debug_renderer_info');
      const r={webgl:true,version:gl.getParameter(gl.VERSION),vendor:x?gl.getParameter(x.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),renderer:x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
      r.porCPU=/swiftshader|llvmpipe|softpipe|basic render|microsoft basic/i.test(r.renderer+' '+r.vendor);const l=gl.getExtension('WEBGL_lose_context');if(l)l.loseContext();return r;})()`, 15000);
      res.gpu = g.ok ? g.valor : { error: g.error }; log('WebGL:', JSON.stringify(res.gpu)); if (GPU && res.gpu && res.gpu.porCPU) log('AVISO: se pidió --gpu pero WebGL corre por CPU (' + res.gpu.renderer + ')'); }
    await evaluar(B.S, 'window.__picoH=0;window.__picoT||(window.__picoT=setInterval(()=>{const m=performance.memory;if(m&&m.usedJSHeapSize>window.__picoH)window.__picoH=m.usedJSHeapSize;},250));', 5000);
    const paso = async (nombre, expr, tope = TOPE) => {
      const m0 = await metricas(B.S); await evaluar(B.S, 'window.__lt.length=0;window.__picoH=0', 5000); B.pico();
      const cpu = o['perfil-cpu'] && nombre !== 'cargarGenerar';
      const run = () => evaluar(B.S, expr, tope, B.ev.caidaP);
      const { r, perfil } = cpu ? await perfilCpu(B.S, nombre, run) : { r: await run(), perfil: null };
      const lt = r.colgado || r.caida ? null : await evaluar(B.S, 'window.__lt.slice()', 15000);
      const m1 = r.colgado || r.caida ? null : await metricas(B.S, true);
      const L = lt && lt.ok ? lt.valor : null; const ph = await evaluar(B.S, 'Math.round((window.__picoH||0)/1e6)', 15000);
      const vv = r.colgado || r.caida ? null : await evaluar(B.S, 'window.__EB && __EB.vivos ? __EB.vivos() : null', 60000); if (vv && vv.ok && vv.valor) log('  retención:', vv.valor.join(' | '));
      const picoMB = B.pico();
      const p = { picoRSSMB: picoMB, picoHeapMB: ph && ph.ok ? ph.valor : null, op: nombre, ok: r.ok, ms: r.ms, colgado: !!r.colgado, caidaPagina: !!r.caida, error: r.error, valor: r.valor && r.valor.v, estado: r.valor && r.valor.estado, previa: r.valor && r.valor.previa, movs: r.valor && r.valor.movs, /* UX M1: vista previa y movimientos del arrastre */
        longTasks: L ? { n: L.length, maxMs: Math.max(0, ...L.map(x => x[1])), totalMs: L.reduce((s, x) => s + x[1], 0) } : null, metricasAntes: m0, metricasDespues: m1, perfil, caida: B.ev.caida, retencion: vv && vv.ok ? vv.valor : null };
      res.pasos.push(p); guardar(); log(nombre, r.ok ? 'OK' : (r.colgado ? 'COLGADO' : r.caida ? 'CAÍDA' : 'ERROR'), r.ms + ' ms', p.longTasks ? `LT max ${p.longTasks.maxMs} total ${p.longTasks.totalMs}` : '', m1 ? `heap ${m1.heapUsedMB} MB AB ${m1.arrayBuffersMB}` : '', `pico RSS ${picoMB} MB`, r.error ? r.error.slice(0, 200) : '');
      return p;
    };
    // M8-C4 (misión B, 40 km): línea de tiempo de la generación: mensajes del registro y del progreso con su tiempo (etapas y tramos) en
    // la página; desde acá, cada 15 s, RSS de Chrome, heap y CPU del hilo de la página (Δ TaskDuration / Δ reloj de Performance.getMetrics)
    await evaluar(B.S, `(()=>{ window.__ETAPAS = []; const t0 = performance.now(); if (typeof log === 'function' && !log.__c4) { const f = log; log = function (m) { try { window.__ETAPAS.push([Math.round(performance.now() - t0), String(m).slice(0, 200)]); } catch (e) {} return f.apply(this, arguments); }; log.__c4 = 1; }
      const pr = document.getElementById('prog'); if (pr) { let ult = ''; new MutationObserver(() => { const t = pr.textContent; const k = t.replace(/\\d+ de \\d+|\\d+\\/\\d+/g, ''); if (k !== ult) { ult = k; window.__ETAPAS.push([Math.round(performance.now() - t0), 'prog: ' + t.slice(0, 160)]); } }).observe(pr, { childList: true, characterData: true, subtree: true }); } return true; })()`, 15000);
    res.lineaGenerar = []; let mPrev = null; let linea = res.lineaGenerar, tLinea = Date.now();
    const muestra = async () => { try { const r = await Promise.race([B.S('Performance.getMetrics'), sleep(10000).then(() => null)]); const M = {}; if (r) for (const q of r.metrics) M[q.name] = q.value;
        const cpu = mPrev && M.TaskDuration != null ? Math.round(100 * (M.TaskDuration - mPrev.TaskDuration) / Math.max(1e-3, (M.Timestamp - mPrev.Timestamp))) : null; if (M.Timestamp) mPrev = M;
        linea.push({ s: Math.round((Date.now() - tLinea) / 1000), rssMB: B.pico(), heapMB: M.JSHeapUsedSize ? Math.round(M.JSHeapUsedSize / 1e6) : null, cpuHiloPct: cpu }); } catch (e) { /* la página puede estar ocupada */ } };
    const tmLinea = setInterval(() => { muestra(); }, 15000);
    const ini = await paso('cargarGenerar', `(async()=>{const t=performance.now(); await loadProject(${JSON.stringify(P)}); await generate(); await __EB.quieto(); return {v:{log:[...document.querySelectorAll('#log div')].slice(-4).map(d=>d.textContent.slice(0,160))}, ms:Math.round(performance.now()-t), estado: __EB.estado()};})()`, Math.max(TOPE, (+o['tope-gen-s'] || 1800) * 1000)); // M8-C4: --tope-gen-s (40 km: p. ej. 5400)
    clearInterval(tmLinea); { const e = await evaluar(B.S, 'window.__ETAPAS || []', 30000); res.etapasGenerar = e.ok ? e.valor : null; guardar(); }
    if (!ini.ok || B.ev.caida) return fin(2);
    for (const op of OPS) {
      if (op === 'cerrarPagina') { // M8-C4: «cerrar» de verdad: se recarga la página (todo el estado JS se pierde) y se conserva solo el archivo guardado
        const g = await evaluar(B.S, 'window.__EB && window.__EB.guardado', 30000); if (!g.ok || !g.valor) throw new Error('cerrarPagina: no hay proyecto guardado (correr confirmarGuardar antes)');
        const t0 = Date.now(); await B.S('Page.reload', { ignoreCache: false });
        for (let t = 0; t < 240; t++) { await sleep(500); const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; }
        await evaluar(B.S, fs.readFileSync(path.join(__dirname, 'driver_pagina.js'), 'utf8'), 30000); await evaluar(B.S, `window.__EB.guardado = ${JSON.stringify(g.valor)}; window.__picoH = 0; window.__picoT = setInterval(() => { const m = performance.memory; if (m && m.usedJSHeapSize > window.__picoH) window.__picoH = m.usedJSHeapSize; }, 250); true`, 30000);
        res.pasos.push({ op, ok: true, ms: Date.now() - t0, bytes: g.valor.length }); guardar(); log(op, 'OK', (Date.now() - t0) + ' ms'); continue; }
      // reabrir vuelve a generar: misma línea de tiempo que la generación (heap y CPU cada 15 s, etapas), y si no termina, en qué función está
      let rec = null, tmR = null;
      if (op === 'reabrir') { rec = { linea: [], etapas: null }; (res.lineasReabrir = res.lineasReabrir || []).push(rec); linea = rec.linea; tLinea = Date.now(); mPrev = null; await evaluar(B.S, 'if(window.__ETAPAS)window.__ETAPAS.length=0', 5000);
        let nM = 0; tmR = setInterval(() => { muestra(); if (++nM % 4 === 0) evaluar(B.S, '(window.__ETAPAS||[]).slice()', 14000).then(e => { if (e.ok) { rec.etapas = e.valor; guardar(); } }, () => {}); }, 15000); }
      const p = await paso(op, `__EB.op(${JSON.stringify(op)})`);
      if (rec) { clearInterval(tmR); const e = await evaluar(B.S, '(window.__ETAPAS||[]).slice()', 30000); if (e.ok) rec.etapas = e.valor;
        if (p.colgado) { try { rec.perfilColgado = (await Promise.race([perfilCpu(B.S, op, () => sleep(20000).then(() => ({}))), sleep(120000).then(() => ({ perfil: { error: 'sin respuesta en 120 s' } }))])).perfil; } catch (err) { rec.perfilColgado = { error: String(err.message || err) }; } }
        guardar(); }
       if (p.colgado || B.ev.caida) { res.bloqueo = { op, ms: p.ms, caida: B.ev.caida }; return fin(4); } }
    fin(0);
  } catch (e) { res.errorHarness = String(e.stack || e); fin(1); }
})();
