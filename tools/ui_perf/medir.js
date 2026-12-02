// D2 — medición base de la UI con Chrome headless vía CDP.
// No usa/lanza Assetto Corsa, no toca C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile
// ni tools/pipeline/AC_EN_USO.lock. Crea y borra su propio perfil temporal.
//
// Uso:
//   node tools/ui_perf/medir.js [--project _tmp_e2e/rio_grande.pista.json] \
//     [--index index.html] [--out docs/ui/medicion_base.json] \
//     [--fps-ms 3000] [--timeout-ms 900000] [--profile-dir <dir>]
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
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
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
const NO_MEDIDO = motivo => ({ status: 'NO_MEDIDO', motivo });

async function main() {
  const opt = args();
  const projectPath = path.resolve(opt.project || path.join(ROOT, '_tmp_e2e', 'rio_grande.pista.json'));
  const index = path.resolve(opt.index || path.join(ROOT, 'index.html'));
  let outPath = path.resolve(opt.out || path.join(ROOT, 'docs', 'ui', 'medicion_base.json'));
  const chrome = opt.chrome || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const timeout = Number(opt.timeoutMs || 900000);
  const fpsMs = Number(opt.fpsMs || 3000);
  const tempRoot = path.join(process.env.TEMP || os.tmpdir(), 'opencode');
  const profile = opt.profileDir ? path.resolve(opt.profileDir) : path.join(tempRoot, 'ui_perf_profile_' + Date.now());
  if (!fs.existsSync(projectPath)) throw new Error('No existe el proyecto: ' + projectPath);
  if (!fs.existsSync(index)) throw new Error('No existe index.html: ' + index);
  if (!fs.existsSync(chrome)) throw new Error('No se encontró Chrome: ' + chrome);
  if (!path.resolve(profile).startsWith(path.resolve(tempRoot))) throw new Error('El perfil debe estar dentro de ' + tempRoot);
  const project = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const root = path.dirname(index);
  // Regla de no sobrescritura: si el destino ya existe, agregar _nuevo.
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
  const metrics = { stages: {} };
  const result = {
    fecha: new Date().toISOString(),
    repo: ROOT,
    rama: 'integration/phase-2-final',
    comando: 'node tools/ui_perf/medir.js --project ' + path.relative(ROOT, projectPath) + ' --index ' + path.relative(ROOT, index) + ' --out ' + path.relative(ROOT, outPath) + ' --fps-ms ' + fpsMs,
    navegador: { chrome, headless: true, swiftshader: true, perfil_temporal: profile, ac: 'no involucrado', lock_ac: 'no tocado' },
    proyecto: {
      archivo: path.relative(ROOT, projectPath), bytes: fs.statSync(projectPath).size,
      app: project.app, mode: project.mode, wps: (project.wps || []).length,
      pick_path: (project.pick && project.pick.path || []).length,
      recon: !!project.recon, inputs: project.inputs || {},
    },
    definiciones: {
      tiempo_hasta_interactivo: 'domInteractive de Navigation Timing y, además, momento en que la app expone loadProject/generate/runExportZip (app_ready_ms, medido dentro de la página).',
      heap_js: 'Performance.getMetrics de CDP: JSHeapUsedSize / JSHeapTotalSize / Nodes / Documents / Frames.',
      memoria_gpu_aproximada: 'Bytes de backing store de todos los <canvas> (ancho*alto*4) + three.js renderer.info.memory (geometrías/texturas). El tamaño real en VRAM de las texturas NO es observable desde CDP.',
      fps_visor: 'Llamadas reales a WebGLRenderer.render contadas por un wrapper instalado antes de cargar la página. Durante la ventana se llama a PV.invalidate() a 60 Hz si existe (render bajo demanda): mide capacidad de render, no el ahorro en reposo. Tambien se informa la cadencia de requestAnimationFrame.',
      tiempo_export_zip: 'performance.now() antes/después de await window.runExportZip({reuseCheckpoint:false}); el picker nativo se desactiva igual que en tools/pipeline/chrome_export.js.',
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
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile, eventsEnabled: true });
    const originalOnMessage = cdp.ws.onmessage;
    cdp.ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (['Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Log.entryAdded'].includes(msg.method)) {
        eventLog.push({ t: Date.now(), method: msg.method, params: msg.params });
      }
      originalOnMessage(ev);
    };
    // Instrumentación page-side: NO modifica archivos del producto.
    await S('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        window.__uiPerf = { rafCount: 0, renderCount: 0, renderers: [], t0: 0 };
        (function () {
          var raf = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = function (cb) {
            return raf(function (t) { window.__uiPerf.rafCount++; return cb(t); });
          };
        })();
        Object.defineProperty(window, 'THREE', {
          configurable: true,
          get: function () { return undefined; },
          set: function (v) {
            Object.defineProperty(window, 'THREE', { value: v, writable: true, configurable: true });
            // three.js r128 inicializa THREE como {} y después asigna THREE.WebGLRenderer,
            // por eso se intercepta la propiedad, no solo el objeto global.
            try {
              var Original = null, Wrapped = null;
              Object.defineProperty(v, 'WebGLRenderer', {
                configurable: true,
                get: function () { return Wrapped || Original; },
                set: function (ctor) {
                  if (!ctor || Wrapped) { Original = ctor; return; }
                  Original = ctor;
                  Wrapped = function () {
                    var args = Array.prototype.slice.call(arguments);
                    var r = new Original(...args);
                    var origRender = r.render.bind(r);
                    r.render = function () { window.__uiPerf.renderCount++; return origRender.apply(r, arguments); };
                    window.__uiPerf.renderers.push(r);
                    return r;
                  };
                  Wrapped.prototype = Original.prototype;
                }
              });
            } catch (e) { window.__uiPerf.hookError = String(e); }
          }
        });
      `,
    });

    const call = async (fn, argsList = []) => {
      const expression = '(' + fn + ')(' + argsList.map(v => JSON.stringify(v)).join(',') + ')';
      const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const metricsNow = async () => {
      const m = await S('Performance.getMetrics');
      const o = {};
      for (const x of m.metrics) o[x.name] = x.value;
      return o;
    };

    const tLoadStart = Date.now();
    await S('Page.navigate', { url: 'http://127.0.0.1:' + httpPort + '/index.html' });
    await cdp.wait(m => m.method === 'Page.loadEventFired' && m.sessionId === sessionId, timeout);
    const tLoaded = Date.now();
    const ready = await waitFor(async () => {
      const r = await S('Runtime.evaluate', {
        expression: "({ ok: typeof window.loadProject === 'function' && typeof window.generate === 'function' && typeof window.runExportZip === 'function', now: performance.now(), nav: performance.getEntriesByType('navigation')[0] ? { start: performance.getEntriesByType('navigation')[0].startTime, responseEnd: performance.getEntriesByType('navigation')[0].responseEnd, domInteractive: performance.getEntriesByType('navigation')[0].domInteractive, domComplete: performance.getEntriesByType('navigation')[0].domComplete, loadEventEnd: performance.getEntriesByType('navigation')[0].loadEventEnd } : null })",
        returnByValue: true,
      });
      return r.result.value && r.result.value.ok ? r.result.value : null;
    }, 120000, 'la app no expuso loadProject/generate/runExportZip');
    metrics.stages.carga = await metricsNow();

    result.mediciones.tiempo_hasta_interactivo = {
      status: 'OK',
      app_ready_ms: Math.round(ready.now),
      navegacion: {
        response_end_ms: Math.round(ready.nav.responseEnd),
        dom_interactive_ms: Math.round(ready.nav.domInteractive),
        dom_complete_ms: Math.round(ready.nav.domComplete),
        load_event_end_ms: Math.round(ready.nav.loadEventEnd),
      },
      wall_clock_load_ms: tLoaded - tLoadStart,
      nota: 'domInteractive y app_ready_ms son tiempos relativos al inicio de la navegación dentro de la página.',
    };
    result.mediciones.heap_js = {
      status: 'OK',
      unidades: 'bytes',
      carga: { usado: metrics.stages.carga.JSHeapUsedSize || null, total: metrics.stages.carga.JSHeapTotalSize || null },
      nodos_carga: metrics.stages.carga.Nodes || null,
      documentos_carga: metrics.stages.carga.Documents || null,
      frames_carga: metrics.stages.carga.Frames || null,
    };

    // Cargar el proyecto real y generar: deja el visor con Río Grande.
    const gen = await call(`async function (project) {
      window.showSaveFilePicker = async function () { var e = new Error('medicion CDP: picker desactivado'); e.name = 'NotSupportedError'; throw e; };
      await window.loadProject(project);
      var t0 = performance.now();
      await window.generate();
      return {
        generar_ms: performance.now() - t0,
        nombre: window.S && window.S.result ? window.S.result.o.name : (typeof S !== 'undefined' && S.result ? S.result.o.name : null),
        vertices: typeof S !== 'undefined' && S.result && S.result.stats ? S.result.stats.vertices : null,
        visor_visible: !!(document.getElementById('viewer') && document.getElementById('viewer').style.display !== 'none'),
        canvas_count: document.querySelectorAll('canvas').length,
      };
    }`, [project]);
    await sleep(1200);
    metrics.stages.visor_rio_grande = await metricsNow();
    result.mediciones.heap_js.carga_rio_grande = {
      usado: metrics.stages.visor_rio_grande.JSHeapUsedSize || null,
      total: metrics.stages.visor_rio_grande.JSHeapTotalSize || null,
      nodos: metrics.stages.visor_rio_grande.Nodes || null,
    };
    result.mediciones.generacion = { status: 'OK', generar_ms: Math.round(gen.generar_ms), nombre: gen.nombre, vertices: gen.vertices, visor_visible: gen.visor_visible };

    // FPS: contador real de renderer.render durante fpsMs.
    // El visor con render bajo demanda (Nivel 1 punto 2) no llama a render si no hay cambios.
    // Para que fps_render siga siendo comparable con la base (loop continuo), se invalida
    // el visor a 60 Hz SOLO durante esta ventana. En bundles sin PV.invalidate no hace nada
    // y el loop continuo de la base mide igual que antes.
    const beforeFps = await call(`function () {
      var p = window.__uiPerf || {}; p.renderCount = 0; p.rafCount = 0; p.t0 = performance.now();
      p.forceRenderTimer = null;
      var pv = (typeof PV !== 'undefined' && PV) || window.PV || null;
      if (pv && typeof pv.invalidate === 'function') {
        p.forceRenderTimer = setInterval(function () { try { pv.invalidate(); } catch (e) {} }, 16);
      }
      return { t0: p.t0, renderers: (p.renderers || []).length, hookError: p.hookError || null,
               invalidateForzada: p.forceRenderTimer !== null };
    }`);
    await sleep(fpsMs);
    const fps = await call(`function () {
      var p = window.__uiPerf || {}, r = p.renderers && p.renderers[0];
      if (p.forceRenderTimer) { clearInterval(p.forceRenderTimer); p.forceRenderTimer = null; }
      return {
        elapsed_ms: performance.now() - p.t0,
        render_count: p.renderCount || 0,
        raf_count: p.rafCount || 0,
        renderer_info: r && r.info ? {
          geometries: r.info.memory && r.info.memory.geometries,
          textures: r.info.memory && r.info.memory.textures,
          calls: r.info.render && r.info.render.calls,
          triangles: r.info.render && r.info.render.triangles,
          programs: r.info.programs ? r.info.programs.length : null,
        } : null,
        drawing_buffer: r && r.domElement ? { width: r.domElement.width, height: r.domElement.height } : null,
        pixel_ratio: r && r.getPixelRatio ? r.getPixelRatio() : null,
      };
    }`);
    const secs = fps.elapsed_ms / 1000;
    result.mediciones.fps_visor_rio_grande = {
      status: fps.render_count > 0 ? 'OK' : 'NO_MEDIDO',
      motivo: fps.render_count > 0 ? undefined : 'WebGLRenderer.render no fue llamado durante la ventana de medición; se informa solo la cadencia rAF.',
      ventana_ms: Math.round(fps.elapsed_ms),
      frames_renderizadas: fps.render_count,
      fps_render: fps.render_count > 0 ? +(fps.render_count / secs).toFixed(2) : null,
      frames_raf: fps.raf_count,
      fps_raf: fps.raf_count > 0 ? +(fps.raf_count / secs).toFixed(2) : null,
      renderers_detectados: beforeFps.renderers,
      hook_error: beforeFps.hookError,
      invalidate_forzada: beforeFps.invalidateForzada,
      renderer_info: fps.renderer_info,
    };
    const gpu = await call(`function () {
      var cs = Array.prototype.slice.call(document.querySelectorAll('canvas')).map(function (c) {
        return { id: c.id || null, width: c.width, height: c.height, backing_bytes: c.width * c.height * 4 };
      });
      return { canvases: cs, total_backing_bytes: cs.reduce(function (a, c) { return a + c.backing_bytes; }, 0) };
    }`);
    result.mediciones.memoria_gpu_aproximada = {
      status: 'PARCIAL',
      backing_store_canvas_bytes: { status: 'OK', valor: gpu.total_backing_bytes, detalle: gpu.canvases },
      three_renderer: {
        status: fps.renderer_info ? 'OK' : 'NO_MEDIDO',
        motivo: fps.renderer_info ? undefined : 'No se pudo interceptar THREE.WebGLRenderer.',
        geometrias: fps.renderer_info ? fps.renderer_info.geometries : null,
        texturas: fps.renderer_info ? fps.renderer_info.textures : null,
        draw_calls_por_frame: fps.renderer_info ? fps.renderer_info.calls : null,
        triangulos_por_frame: fps.renderer_info ? fps.renderer_info.triangles : null,
        drawing_buffer: fps.drawing_buffer,
        pixel_ratio: fps.pixel_ratio,
      },
      bytes_reales_texturas_vram: NO_MEDIDO('CDP no expone el tamaño de las texturas en VRAM; solo se puede contar su número con renderer.info.memory.textures.'),
      total_vram_bytes: NO_MEDIDO('Chrome DevTools Protocol no entrega memoria GPU por proceso; no se inventa un valor.'),
    };

    // Export ZIP real (mismo código que el pipeline), sin descargar el archivo.
    const tExport0 = Date.now();
    const exp = await call(`async function () {
      var a = document.getElementById('dl');
      if (a && a.href) a.href = '#';
      var t0 = performance.now();
      await window.runExportZip({ reuseCheckpoint: false });
      a = document.getElementById('dl');
      return {
        ms: performance.now() - t0,
        blob_listo: !!(a && a.href && a.href.indexOf('blob:') === 0),
        nombre_sugerido: a ? a.download : null,
        progreso: (document.getElementById('prog') || {}).textContent || '',
      };
    }`);
    metrics.stages.exportacion = await metricsNow();
    result.mediciones.tiempo_export_zip_ms = {
      status: 'OK',
      valor: Math.round(exp.ms),
      wall_clock_ms: Date.now() - tExport0,
      blob_listo: exp.blob_listo,
      nombre_sugerido: exp.nombre_sugerido,
      progreso_final: exp.progreso,
      nota: 'No se hizo clic en #dl para no escribir un ZIP; el pipeline chrome_export.js sí lo hace.',
    };
    result.mediciones.heap_js.después_de_exportar = {
      usado: metrics.stages.exportacion.JSHeapUsedSize || null,
      total: metrics.stages.exportacion.JSHeapTotalSize || null,
      nodos: metrics.stages.exportacion.Nodes || null,
    };

    result.mediciones.metricas_crudas_cdp = metrics.stages;
    result.errores_pagina = eventLog.slice(-40);
    result.chrome_log_tail = chromeLog.slice(-2000);
    result.ok = true;
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
    console.log(JSON.stringify({
      ok: true, out: path.relative(ROOT, outPath),
      app_ready_ms: result.mediciones.tiempo_hasta_interactivo.app_ready_ms,
      heap_usado_carga: result.mediciones.heap_js.carga.usado,
      fps_render: result.mediciones.fps_visor_rio_grande.fps_render,
      fps_raf: result.mediciones.fps_visor_rio_grande.fps_raf,
      export_ms: result.mediciones.tiempo_export_zip_ms.valor,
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
