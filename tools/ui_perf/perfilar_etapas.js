// D — Tarea D paso 1: perfilado de generate() por etapas (SOLO LECTURA sobre el producto).
// No modifica src/, index.html ni ningún archivo del producto: instrumenta la página vía CDP
// (wrappers de funciones globales + Profiler de V8 + timeline de log()/progreso).
// No usa/lanza Assetto Corsa, no toca el perfil ac_v2_profile ni tools/pipeline/AC_EN_USO.lock.
// Crea y borra su propio perfil temporal de Chrome dentro de %TEMP%\opencode.
//
// Uso:
//   node tools/ui_perf/perfilar_etapas.js [--project _tmp_e2e/rio_grande.pista.json] \
//     [--index index.html] [--out docs/ui/perfil_generate_base.json] \
//     [--timeout-ms 1500000] [--sample-us 2000]
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const val = (i + 1 < argv.length && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
    out[key] = val;
  }
  return out;
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};
function startServer(root) {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    if (rel === '/') rel = '/index.html';
    const file = path.join(root, path.normalize(rel).replace(/^([.][.][\\/])+/, ''));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404).end('no encontrado'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.waiters = []; this.events = []; }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && c.pending.has(msg.id)) {
        const { resolve, reject } = c.pending.get(msg.id); c.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        return;
      }
      c.events.push(msg);
      for (let i = c.waiters.length - 1; i >= 0; i--) {
        if (c.waiters[i].predicate(msg)) { const w = c.waiters.splice(i, 1)[0]; clearTimeout(w.timer); w.resolve(msg); }
      }
    };
    return c;
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  wait(predicate, timeoutMs) {
    return new Promise((resolve, reject) => {
      const w = { predicate, resolve, timer: null };
      w.timer = setTimeout(() => { this.waiters = this.waiters.filter(x => x !== w); reject(new Error('timeout esperando evento CDP')); }, timeoutMs);
      this.waiters.push(w);
    });
  }
}
async function waitFor(fn, timeoutMs, label, interval = 250) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) { last = await fn(); if (last) return last; await sleep(interval); }
  throw new Error('timeout: ' + label);
}

// Funciones a envolver (todas globales del bundle clásico; Core es const lexical pero
// accesible desde Runtime.evaluate en el mismo scope global; se envuelven sus métodos).
const FN_GLOBALS = [
  'generate', 'rebuild', 'fetchBase',
  'satVegMask', 'autoWidthProfile', 'surfaceProfile', 'marginProfile',
  'collectWaterways', 'findCrossings', 'applyAutoBiome', 'paintSideBands',
  'buildRoadStrips', 'bakeInternalTerrain', 'buildObjects', 'buildHorizon',
  'showPreview', 'drawProfile', 'drawHeat', 'renderCrit', 'renderEdits', 'drawSel', 'renderNotes',
];
const FN_CORE = ['buildRoute', 'buildTerrain', 'buildTrees', 'buildRocks', 'buildSideRoads', 'buildArea'];

async function main() {
  const opt = args();
  const projectPath = path.resolve(opt.project || path.join(ROOT, '_tmp_e2e', 'rio_grande.pista.json'));
  const index = path.resolve(opt.index || path.join(ROOT, 'index.html'));
  let outPath = path.resolve(opt.out || path.join(ROOT, 'docs', 'ui', 'perfil_generate_base.json'));
  const chrome = opt.chrome || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const timeout = Number(opt.timeoutMs || 1500000);
  const sampleUs = Number(opt.sampleUs || 2000);
  const tempRoot = path.join(process.env.TEMP || os.tmpdir(), 'opencode');
  const profile = opt.profileDir ? path.resolve(opt.profileDir) : path.join(tempRoot, 'ui_perf_profile_' + Date.now());
  if (!fs.existsSync(projectPath)) throw new Error('No existe el proyecto: ' + projectPath);
  if (!fs.existsSync(index)) throw new Error('No existe index.html: ' + index);
  if (!fs.existsSync(chrome)) throw new Error('No se encontró Chrome: ' + chrome);
  if (!path.resolve(profile).startsWith(path.resolve(tempRoot))) throw new Error('El perfil debe estar dentro de ' + tempRoot);
  const project = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const root = path.dirname(index);
  // Regla de no sobrescritura (igual que medir.js).
  if (fs.existsSync(outPath)) {
    const ext = path.extname(outPath), base = outPath.slice(0, -ext.length);
    let candidate = base + '_nuevo' + ext, n = 2;
    while (fs.existsSync(candidate)) candidate = base + '_nuevo' + (n++) + ext;
    outPath = candidate;
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.mkdirSync(profile, { recursive: true });

  const server = await startServer(root);
  const httpPort = server.address().port;
  const cdpPort = await freePort();
  const chromeProc = spawn(chrome, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking',
    '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + profile,
    '--enable-unsafe-swiftshader', '--window-size=1280,720', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let chromeLog = '';
  chromeProc.stdout.on('data', d => { chromeLog += d.toString(); });
  chromeProc.stderr.on('data', d => { chromeLog += d.toString(); });

  let cdp;
  const eventLog = [];
  const metricSamples = [];
  const result = {
    fecha: new Date().toISOString(),
    repo: ROOT,
    rama: 'integration/phase-2-final',
    comando: process.argv.slice(1).join(' '),
    tipo: 'perfilado de generate() por etapas — solo lectura (instrumentación CDP, sin cambios en src/ ni index.html)',
    navegador: { chrome, headless: true, swiftshader: true, perfil_temporal: profile, ac: 'no involucrado', lock_ac: 'no tocado' },
    proyecto: {
      archivo: path.relative(ROOT, projectPath), bytes: fs.statSync(projectPath).size,
      app: project.app, mode: project.mode, wps: (project.wps || []).length,
      pick_path: (project.pick && project.pick.path || []).length,
      recon: !!project.recon, inputs: project.inputs || {},
    },
    definiciones: {
      wall_ms_por_funcion: 'performance.now() antes/después de cada función envuelta (wrappers instalados por CDP antes de generate). depth=0 es llamada de nivel superior; las anidadas se suman dentro de su padre.',
      cpu_por_etapa: 'Profiler de V8 (sampling interval ' + sampleUs + ' µs): cada muestra se atribuye a la función envuelta más interna activa en ese instante (timeline de wrappers). Los µs fuera de toda función envuelta van a "resto".',
      cpu_self_por_funcion: 'hitCount × sampling interval del profiler, agregado por functionName (incluye funciones no envueltas: three.js, vendor, DOM).',
      log_timeline: 'Cada llamada a log() de la app con timestamp relativo al inicio de generate(); marca los límites de etapa visibles para el usuario.',
      progreso: 'Cambios de #prog (Terreno x%, Vegetación x%) observados con MutationObserver.',
      nota_comparabilidad: 'Mismas condiciones que medicion_base_nuevo.json: Chrome headless + SwiftShader (render por software), mismo proyecto. Los tiempos absolutos pueden ser menores en la PC con GPU.',
    },
    mediciones: {},
  };
  try {
    const version = await waitFor(async () => {
      try { const r = await fetch('http://127.0.0.1:' + cdpPort + '/json/version'); return await r.json(); }
      catch (e) { return null; }
    }, 60000, 'Chrome CDP no respondió');
    cdp = await CDP.connect(version.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (method, params) => cdp.send(method, params || {}, sessionId);
    await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable'); await S('Performance.enable');
    const originalOnMessage = cdp.ws.onmessage;
    cdp.ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (['Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Log.entryAdded'].includes(msg.method)) {
        eventLog.push({ t: Date.now(), method: msg.method, params: msg.params });
      }
      originalOnMessage(ev);
    };
    const call = async (fn, argsList = []) => {
      const expression = '(' + fn + ')(' + argsList.map(v => JSON.stringify(v)).join(',') + ')';
      const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const metricsNow = async () => {
      const m = await S('Performance.getMetrics');
      const o = { t_wall: Date.now() };
      for (const x of m.metrics) o[x.name] = x.value;
      return o;
    };

    await S('Page.navigate', { url: 'http://127.0.0.1:' + httpPort + '/index.html' });
    await cdp.wait(m => m.method === 'Page.loadEventFired' && m.sessionId === sessionId, timeout);
    await waitFor(async () => {
      const r = await S('Runtime.evaluate', {
        expression: "typeof window.loadProject === 'function' && typeof window.generate === 'function'",
        returnByValue: true,
      });
      return r.result.value === true ? true : null;
    }, 120000, 'la app no expuso loadProject/generate');
    const cargaMetrics = await metricsNow();

    await call(`async function (project) {
      window.showSaveFilePicker = async function () { var e = new Error('perfilado CDP: picker desactivado'); e.name = 'NotSupportedError'; throw e; };
      await window.loadProject(project);
      return true;
    }`, [project]);

    // Instrumentación page-side: NO modifica archivos del producto.
    const inst = await call(`function (fnGlobals, fnCore) {
      var P = { calls: [], logs: [], prog: [], depth: 0, t0: null, missing: [] };
      window.__prof = P;
      function wrap(get, set, label) {
        var orig;
        try { orig = get(); } catch (e) { P.missing.push(label); return; }
        if (typeof orig !== 'function') { P.missing.push(label); return; }
        var w = function () {
          var t = performance.now(), d = P.depth; P.depth++;
          var rec = { label: label, start: t, end: null, ms: null, depth: d, async: false };
          P.calls.push(rec);
          var out;
          try { out = orig.apply(this, arguments); }
          catch (e) { rec.end = performance.now(); rec.ms = rec.end - rec.start; rec.error = String(e); P.depth--; throw e; }
          if (out && typeof out.then === 'function') {
            rec.async = true;
            return out.then(function (v) { rec.end = performance.now(); rec.ms = rec.end - rec.start; P.depth--; return v; },
                            function (e) { rec.end = performance.now(); rec.ms = rec.end - rec.start; rec.error = String(e); P.depth--; throw e; });
          }
          rec.end = performance.now(); rec.ms = rec.end - rec.start; P.depth--;
          return out;
        };
        try { set(w); } catch (e) { P.missing.push(label + ':set'); }
      }
      fnGlobals.forEach(function (name) {
        wrap(function () { return window[name]; }, function (w) { window[name] = w; }, name);
      });
      if (typeof Core !== 'undefined') {
        fnCore.forEach(function (name) {
          wrap(function () { return Core[name]; }, function (w) { Core[name] = w; }, 'Core.' + name);
        });
      } else { P.missing.push('Core'); }
      var origLog = window.log;
      if (typeof origLog === 'function') {
        window.log = function (msg, cls) { P.logs.push({ t: performance.now(), msg: String(msg), cls: cls || null }); return origLog.apply(this, arguments); };
      } else { P.missing.push('log'); }
      var prog = document.getElementById('prog');
      if (prog) {
        new MutationObserver(function () { P.prog.push({ t: performance.now(), text: prog.textContent }); }).observe(prog, { childList: true, characterData: true, subtree: true });
      }
      return { wrapped: P.calls.length, missing: P.missing };
    }`, [FN_GLOBALS, FN_CORE]);
    result.mediciones.instrumentacion = inst;

    // Muestreo de métricas CDP mientras genera (cada 5 s).
    let sampling = true;
    const sampler = (async () => {
      while (sampling) {
        try { metricSamples.push(await metricsNow()); } catch (e) { }
        await sleep(5000);
      }
    })();

    await S('Profiler.enable');
    await S('Profiler.setSamplingInterval', { interval: sampleUs });
    const p0 = await call(`function () { return performance.now(); }`);
    await S('Profiler.start');
    const tGenWall0 = Date.now();
    const gen = await call(`async function () {
      window.__prof.t0 = performance.now();
      var t0 = performance.now();
      await window.generate();
      return {
        generar_ms: performance.now() - t0,
        nombre: window.S && window.S.result ? window.S.result.o.name : null,
        vertices: window.S && window.S.result && window.S.result.meshes ? window.S.result.meshes.reduce(function (a, m) { return a + m.v.length; }, 0) : null,
        triangulos: window.S && window.S.result && window.S.result.meshes ? window.S.result.meshes.reduce(function (a, m) { return a + m.f.length; }, 0) : null,
        km: window.S && window.S.result ? window.S.result.length / 1000 : null,
      };
    }`);
    const cpuProfile = await S('Profiler.stop');
    const p1 = await call(`function () { return performance.now(); }`);
    sampling = false; await sampler;
    const tGenWall = Date.now() - tGenWall0;
    const postMetrics = await metricsNow();

    const page = await call(`function () {
      var P = window.__prof, t0 = P.t0;
      var r = (window.__uiPerf && window.__uiPerf.renderers && window.__uiPerf.renderers[0]) || null;
      var renderers = [];
      // buscar el renderer activo vía THREE si el hook de medir no está instalado
      return {
        calls: P.calls.map(function (c) { return { label: c.label, start: +(c.start - t0).toFixed(1), end: c.end == null ? null : +(c.end - t0).toFixed(1), ms: c.ms == null ? null : +c.ms.toFixed(1), depth: c.depth, async: c.async, error: c.error || null }; }),
        logs: P.logs.map(function (l) { return { t: +(l.t - t0).toFixed(1), msg: l.msg, cls: l.cls }; }),
        prog: P.prog.map(function (p) { return { t: +(p.t - t0).toFixed(1), text: p.text }; }),
        renderer_info: null,
      };
    }`);
    // renderer.info del visor (three r128): se busca por el canvas del visor
    const rinfo = await call(`function () {
      try {
        var out = null;
        // PV es el estado del visor en app.js
        if (typeof PV !== 'undefined' && PV.renderer && PV.renderer.info) {
          var i = PV.renderer.info;
          out = { geometries: i.memory.geometries, textures: i.memory.textures, calls: i.render.calls, triangles: i.render.triangles, programs: i.programs ? i.programs.length : null };
        }
        return out;
      } catch (e) { return { error: String(e) }; }
    }`);

    // ---- Agregación del profiler ----
    const prof = cpuProfile.profile;
    const nodesById = new Map(prof.nodes.map(n => [n.id, n]));
    const selfUs = new Map(); // functionName -> µs
    let totalSamplesUs = 0;
    for (const n of prof.nodes) {
      const us = (n.hitCount || 0) * sampleUs;
      if (!us) continue;
      const cf = n.callFrame;
      const key = (cf.functionName || '(anonymous)') + ' @ ' + (cf.url || '').split('/').pop() + ':' + cf.lineNumber;
      selfUs.set(key, (selfUs.get(key) || 0) + us);
      totalSamplesUs += us;
    }
    // Timeline de muestras: startTime + deltas acumulados.
    const sampleTimes = [];
    let acc = prof.startTime;
    for (const d of prof.timeDeltas) { acc += d; sampleTimes.push(acc); }
    // El reloj del profiler de V8 (µs) y performance.now() (ms) son el mismo reloj monotónico
    // con distinta base. Se calibra el offset con los extremos: Profiler.start≈p0 y Profiler.stop≈p1
    // (el promedio cancela la latencia de los round-trips CDP). Se informa la deriva como control.
    const off0 = prof.startTime - p0 * 1000;
    const off1 = prof.endTime - p1 * 1000;
    const baseUs = (off0 + off1) / 2;
    result.mediciones.calibracion_reloj = { off0_us: off0, off1_us: off1, deriva_ms: +((off1 - off0) / 1000).toFixed(1) };
    const intervals = page.calls.filter(c => c.end != null).map(c => ({
      label: c.label, depth: c.depth, a: baseUs + c.start * 1000, b: baseUs + c.end * 1000,
    })).sort((x, y) => x.a - y.a || y.depth - x.depth);
    const cpuByLabel = new Map();
    let restoUs = 0, si = 0;
    // puntero simple: intervals ordenados por inicio; para cada muestra buscar la más interna activa
    const byStart = intervals.slice();
    for (let k = 0; k < sampleTimes.length; k++) {
      const t = sampleTimes[k];
      const dt = prof.timeDeltas[k] || 0;
      let best = null;
      // búsqueda lineal con cache de ventana (las muestras son cronológicas)
      while (si < byStart.length && byStart[si].b <= t) si++;
      for (let j = si; j < byStart.length && byStart[j].a <= t; j++) {
        const iv = byStart[j];
        if (iv.b > t && (!best || iv.depth > best.depth)) best = iv;
      }
      if (best) cpuByLabel.set(best.label, (cpuByLabel.get(best.label) || 0) + dt);
      else restoUs += dt;
    }
    const topSelf = [...selfUs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)
      .map(([k, us]) => ({ funcion: k, self_ms: +(us / 1000).toFixed(1), pct: +(100 * us / Math.max(1, totalSamplesUs)).toFixed(2) }));
    // El denominador de cpu_por_etapa es la suma de timeDeltas (wall del profile, incluye idle);
    // totalSamplesUs (hitCount) es solo CPU ocupado y daría porcentajes que suman >100.
    const wallProfileUs = prof.timeDeltas.reduce((a, d) => a + d, 0);
    const cpuEtapas = [...cpuByLabel.entries()].sort((a, b) => b[1] - a[1])
      .map(([k, us]) => ({ etapa: k, cpu_ms: +(us / 1000).toFixed(1), pct: +(100 * us / Math.max(1, wallProfileUs)).toFixed(2) }));
    cpuEtapas.push({ etapa: 'resto (fuera de funciones envueltas)', cpu_ms: +(restoUs / 1000).toFixed(1), pct: +(100 * restoUs / Math.max(1, wallProfileUs)).toFixed(2) });

    // Timeline de etapas: generate (depth 0) contiene fetchBase/rebuild (depth 1) y rebuild
    // contiene las etapas reales (depth 2). Se muestran depth 1-2 sin generate/rebuild; los huecos
    // son trabajo no envuelto (MATLIB, PRESETS, bucles sueltos de rebuild, DOM, etc.).
    const top = page.calls.filter(c => c.depth >= 1 && c.depth <= 2 && c.end != null && c.label !== 'rebuild').sort((a, b) => a.start - b.start);
    const timeline = [];
    let cursor = 0;
    for (const c of top) {
      if (c.start > cursor + 50) timeline.push({ etapa: '(hueco: trabajo no envuelto)', start_ms: +cursor.toFixed(0), ms: +(c.start - cursor).toFixed(0) });
      timeline.push({ etapa: c.label, start_ms: +c.start.toFixed(0), ms: +c.ms.toFixed(0) });
      cursor = Math.max(cursor, c.end);
    }
    if (gen.generar_ms > cursor + 50) timeline.push({ etapa: '(hueco final)', start_ms: +cursor.toFixed(0), ms: +(gen.generar_ms - cursor).toFixed(0) });

    result.mediciones.generacion = {
      status: 'OK', generar_ms: Math.round(gen.generar_ms), wall_clock_ms: tGenWall,
      nombre: gen.nombre, km: gen.km, vertices: gen.vertices, triangulos: gen.triangulos,
    };
    result.mediciones.heap_js = {
      carga: { usado: cargaMetrics.JSHeapUsedSize || null, total: cargaMetrics.JSHeapTotalSize || null },
      despues_de_generar: { usado: postMetrics.JSHeapUsedSize || null, total: postMetrics.JSHeapTotalSize || null },
    };
    result.mediciones.renderer_info = rinfo;
    result.mediciones.timeline_nivel_superior = timeline;
    result.mediciones.cpu_por_etapa = cpuEtapas;
    result.mediciones.cpu_self_top40 = topSelf;
    result.mediciones.total_cpu_muestreado_ms = +(totalSamplesUs / 1000).toFixed(0);
    result.mediciones.llamadas = page.calls;
    result.mediciones.log_timeline = page.logs;
    result.mediciones.progreso_timeline = page.prog;
    result.mediciones.metricas_cdp_muestreo = metricSamples;
    result.errores_pagina = eventLog.slice(-40);
    result.chrome_log_tail = chromeLog.slice(-2000);
    result.ok = true;
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
    console.log(JSON.stringify({
      ok: true, out: path.relative(ROOT, outPath),
      generar_ms: result.mediciones.generacion.generar_ms,
      cpu_total_ms: result.mediciones.total_cpu_muestreado_ms,
      top_etapas: cpuEtapas.slice(0, 10),
      instrumentacion: inst,
    }, null, 2));
  } catch (e) {
    result.ok = false;
    result.error = String(e && e.stack || e);
    result.errores_pagina = eventLog.slice(-40);
    result.chrome_log_tail = chromeLog.slice(-2000);
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
    console.error(String(e && e.stack || e));
    process.exitCode = 2;
  } finally {
    try { if (cdp) cdp.ws.close(); } catch (_) {}
    try { chromeProc.kill(); } catch (_) {}
    try { server.close(); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  }
}
main().catch(e => { console.error(e); process.exit(2); });
