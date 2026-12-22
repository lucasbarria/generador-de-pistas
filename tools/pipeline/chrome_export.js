// chrome_export.js — exportador headless del generador via CDP.
// Recreado (versión mínima) tras sobrescritura accidental el 25/11.
// Uso: node chrome_export.js --project <pista.json> --output-dir <dir> --expect-name <zip> --timeout-ms <ms>
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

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
async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
function startServer(root, zipDir) {
  const server = http.createServer((req, res) => {
    // Recibidor de ZIP en disco: la pagina hace POST del Blob y el servidor escribe el archivo.
    // Evita el selector de guardado y la descarga del navegador (CDP headless no siempre la completa).
    if (req.method === 'POST' && req.url.startsWith('/__zip')) {
      const q = req.url.split('?')[1] || '';
      const m = /(?:^|&)name=([^&]*)/.exec(q);
      const name = decodeURIComponent(m ? m[1] : 'export.zip').replace(/[^\w.\-]/g, '_');
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          const buf = Buffer.concat(chunks);
          // Claude 1/12: subida en partes (off=) — un POST de ~250 MB daba 'Failed to fetch'
          const mo = /(?:^|&)off=(\d+)/.exec(q), off = mo ? Number(mo[1]) : 0, fin = /(?:^|&)fin=1/.test(q) || !mo;
          const tmp = path.join(zipDir, name + (fin && !mo ? '' : '.part'));
          if (off === 0) fs.writeFileSync(tmp, buf); else fs.appendFileSync(tmp, buf);
          if (mo && fin) fs.renameSync(tmp, path.join(zipDir, name));
          console.log(`POST ZIP ${name} ${buf.length} bytes`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, name, size: buf.length }));
        } catch (e) { res.writeHead(500).end(String(e)); }
      });
      return;
    }
    // M5-I8: POST /__archivo?ruta=<ruta relativa>&off=&fin= escribe un archivo suelto (con sus carpetas) dentro de outputDir: la
    // exportación «a carpeta» (CarpetaPostWriter de la app) y los .kn5 de sector. Nunca fuera de outputDir (sin .., sin rutas absolutas).
    if (req.method === 'POST' && req.url.startsWith('/__archivo')) {
      const q = new URLSearchParams(req.url.split('?')[1] || ''), dest = rutaSegura(zipDir, q.get('ruta'));
      const chunks = []; req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          if (!dest) { res.writeHead(400).end('ruta inválida: ' + q.get('ruta')); return; }
          const buf = Buffer.concat(chunks), off = Number(q.get('off') || 0), fin = q.get('fin') !== '0', tmp = dest + '.part';
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          if (off === 0) fs.writeFileSync(tmp, buf); else { if (!fs.existsSync(tmp) || fs.statSync(tmp).size !== off) { res.writeHead(409).end('parte fuera de orden: ' + q.get('ruta')); return; } fs.appendFileSync(tmp, buf); }
          if (fin) fs.renameSync(tmp, dest);
          res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, size: buf.length }));
        } catch (e) { res.writeHead(500).end(String(e)); }
      });
      return;
    }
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
// M5-I8: ruta relativa (con / o \) dentro de base; null si sale de base, es absoluta o tiene caracteres que Windows no acepta
function rutaSegura(base, rel) {
  if (!rel || typeof rel !== 'string' || /^[\\/]|^[a-zA-Z]:|[<>:"|?*\x00-\x1f]/.test(rel)) return null;
  const partes = rel.split(/[\\/]+/).filter(Boolean); if (!partes.length || partes.some(p => p === '..' || p === '.')) return null;
  const dest = path.resolve(base, ...partes), b = path.resolve(base);
  return dest.startsWith(b + path.sep) ? dest : null;
}
// M5-I8: Chrome por defecto: CHROME_PATH, o el instalado en Windows (Program Files, Program Files (x86), LOCALAPPDATA); en Linux google-chrome
function chromePorDefecto() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === 'win32') {
    const cands = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    return cands.find(f => fs.existsSync(f)) || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(f => fs.existsSync(f)) || 'google-chrome';
}
// M5-I8: en Windows kill() corta solo el proceso principal de Chrome; taskkill /T se lleva también los procesos hijos (pestañas, GPU)
function matarChrome(ch) {
  if (!ch || ch.exitCode != null) return;
  if (process.platform === 'win32' && ch.pid) { try { require('child_process').spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); return; } catch (e) { console.log('taskkill: ' + e.message); } }
  try { ch.kill(); } catch (e) { console.log('no se pudo cerrar Chrome: ' + e.message); }
}
// test34 (Claude 1/12): el catch de main() deja el Chrome headless vivo en cada fallo -> cada
// corrida fallida filtra ~1 GB de RAM y la siguiente falla mas facil. Se hoistea al modulo para
// que el catch lo mate SIEMPRE (el exit limpio ya lo hacia en su ruta normal).
let _chrome = null;
let _saliendo = false;
function finalizar(code) { if (_saliendo) return; _saliendo = true; matarChrome(_chrome); setTimeout(() => process.exit(code), 1500); }
async function main() {
  const opt = args();
  const root = path.resolve(__dirname, '..', '..');
  const project = path.resolve(opt.project);
  const outputDir = path.resolve(opt['output-dir'] || opt.outputDir || '.');
  fs.mkdirSync(outputDir, { recursive: true });
  const server = await startServer(root, outputDir);
  const port = server.address().port;
  // M5: --chrome <ruta> o CHROME_PATH (Linux/nube); por defecto el Chrome de la PC de Lucas
  const chromePath = opt.chrome || chromePorDefecto();
  // Puerto CDP propio (no 9222 fijo): nunca se engancha al Chrome del usuario ni choca con otra
  // instancia. Perfil temporal unico por corrida para no reusar bloqueos.
  const cdpPort = await freePort();
  // M5-I3: --perfil <dir> reutiliza un perfil (la caché IndexedDB de la app: elevación, mapas, fotos) entre corridas = entradas congeladas
  const profileDir = opt.perfil ? path.resolve(opt.perfil) : path.join(process.env.TEMP || require('os').tmpdir(), 'chrome_export_profile_' + cdpPort);
  fs.mkdirSync(profileDir, { recursive: true });
  _chrome = spawn(chromePath, [`--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profileDir}`, `--no-first-run`, `--no-default-browser-check`, `--headless=new`, '--window-size=1600,1000', ...(process.platform === 'linux' && process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []), `http://127.0.0.1:${port}/index.html`], { detached: true, stdio: 'ignore' });
  _chrome.unref();
  _chrome.on('error', (e) => { console.log('NO SE PUDO ABRIR CHROME (' + chromePath + '): ' + e.message + ' — usá --chrome <ruta> o CHROME_PATH'); finalizar(5); });
  console.log('CHROME_PID ' + _chrome.pid); // M5-I8: el orquestador mide la memoria de este árbol de procesos (y no la del Chrome del usuario)
  await sleep(8000);
  // Use CDP via fetch
  const httpGet = (url) => new Promise((resolve, reject) => {
    http.get(url, (res) => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d))); }).on('error', reject);
  });
  let version = null; // M5: reintenta (Chrome puede tardar más de 8 s en abrir el puerto CDP)
  for (let k = 0; k < 30 && !version; k++) { try { version = await httpGet(`http://127.0.0.1:${cdpPort}/json/version`); } catch (e) { if (k === 29) throw e; await sleep(2000); } }
  const wsUrl = version.webSocketDebuggerUrl;
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  // M5-I8: si Chrome se cierra (lo mató el sistema por memoria, o se cayó) la conexión CDP se corta: salir con error en vez de esperar el tope
  ws.addEventListener('close', () => { if (!_saliendo) { console.log('PAGINA CAIDA (Chrome cerró la conexión CDP): probablemente sin memoria'); finalizar(4); } });
  let msgId = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => { const data = ev.data;
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
    // 15/12 (20 km colgado): si la página se cae (sin memoria) Runtime.evaluate no responde nunca → salir con error
    if (msg.method === 'Inspector.targetCrashed' || msg.method === 'Target.targetCrashed' || (msg.method === 'Target.detachedFromTarget' && !_saliendo)) {
      console.log('PAGINA CAIDA (' + msg.method + '): probablemente sin memoria'); finalizar(4);
    }
  });
  const send = (method, params, sid) => new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    const msg = { id, method, params: params || {} };
    if (sid) msg.sessionId = sid;
    ws.send(JSON.stringify(msg));
  });
  // find the page target
  const targets = await httpGet(`http://127.0.0.1:${cdpPort}/json`);
  const page = targets.find(t => t.type === 'page');
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.id, flatten: true });
  const S = (method, params) => send(method, params || {}, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Inspector.enable').catch(() => {});
  // 15/12: tope total (timeout-ms + 10 min para cargar y generar) y latido cada 60 s con la última línea del log y la memoria
  const topeTotal = (Number(opt['timeout-ms']) || 1200000) + 600000, t0 = Date.now();
  setTimeout(() => { console.log('TIEMPO AGOTADO: ' + Math.round(topeTotal / 60000) + ' min sin terminar'); finalizar(3); }, topeTotal).unref();
  setInterval(async () => {
    const r = await Promise.race([S('Runtime.evaluate', { expression: "(() => { const l = document.getElementById('log'); const t = l ? l.textContent.trim().split('\\n').pop() : ''; const m = performance.memory; return (m ? Math.round(m.usedJSHeapSize / 1e6) + '/' + Math.round(m.jsHeapSizeLimit / 1e6) + ' MB · ' : '') + t.slice(-160); })()", returnByValue: true }).catch(e => ({ e })), sleep(20000).then(() => null)]);
    console.log('LATIDO ' + Math.round((Date.now() - t0) / 60000) + ' min · ' + (r === null ? 'la página no responde (20 s)' : r.e ? 'error ' + r.e.message : r.result && r.result.value));
  }, 60000).unref();
  // test32 (Claude 1/12): esperar a que la APP este lista en vez de un sleep fijo de 8 s.
  // La pagina pesa ~22 MB: en maquinas cargadas (o con la red lenta para los <script> externos)
  // el boot tardaba mas que el sleep y loadProject/generate/runExportZip evaluaban contra una
  // pagina a medio cargar ("is not a function" / POST abortivo "Failed to fetch").
  let ready = false;
  for (let t = 0; t < 90; t++) {
    try {
      const pr = await S('Runtime.evaluate', { expression: 'typeof window.loadProject', returnByValue: true });
      if (pr && pr.result && pr.result.value === 'function') { ready = true; break; }
    } catch (e) { /* la sesion puede tardar un instante */ }
    await sleep(2000);
  }
  if (!ready) throw new Error('la pagina no expongo window.loadProject en 180 s');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: outputDir, eventsEnabled: true });
  const proj = JSON.parse(fs.readFileSync(project, 'utf-8'));
  await S('Runtime.evaluate', { expression: `window.loadProject(${JSON.stringify(proj)})`, awaitPromise: true });
  // M5-I5: --pre-eval <archivo.js> se evalúa después de cargar el proyecto y ANTES de generar (p. ej. window.M5_VENTANA)
  if (opt['pre-eval']) { const r0 = await S('Runtime.evaluate', { expression: fs.readFileSync(path.resolve(opt['pre-eval']), 'utf8'), awaitPromise: true, returnByValue: true }); console.log('PRE-EVAL ' + JSON.stringify(r0.exceptionDetails ? { error: r0.exceptionDetails.text } : r0.result.value)); }
  // M5-I7: --muestreo-heap <archivo.json>: muestreo del montículo de JS (HeapProfiler) durante «Generar»; al terminar (después de un
  // recolector de basura) anota qué funciones asignaron lo que sigue vivo (bytes por función y línea). Solo medición.
  if (opt['muestreo-heap']) { await S('HeapProfiler.enable'); await S('HeapProfiler.startSampling', { samplingInterval: 131072 }); }
  const tGen = Date.now();
  await S('Runtime.evaluate', { expression: 'window.generate()', awaitPromise: true });
  console.log('GENERAR ' + ((Date.now() - tGen) / 60000).toFixed(2) + ' min');
  if (opt['muestreo-heap']) { await S('HeapProfiler.collectGarbage'); const { profile } = await S('HeapProfiler.getSamplingProfile'); await S('HeapProfiler.stopSampling');
    const por = new Map(), tot = { b: 0 }; const pasar = (n, pila) => { const f = n.callFrame, k = (f.functionName || '(anónima)') + ':' + (f.lineNumber + 1);
      const p2 = pila.concat(k); if (n.selfSize) { tot.b += n.selfSize; const c = p2.slice(-3).join(' < '); por.set(c, (por.get(c) || 0) + n.selfSize); } for (const h of n.children || []) pasar(h, p2); };
    pasar(profile.head, []);
    const top = [...por].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, b]) => ({ MB: +(b / 1e6).toFixed(1), pila: k }));
    fs.writeFileSync(path.resolve(opt['muestreo-heap']), JSON.stringify({ vivoMB: +(tot.b / 1e6).toFixed(1), top }, null, 1)); console.log('MUESTREO HEAP ' + (tot.b / 1e6).toFixed(1) + ' MB vivos'); }
  // M5: --eval <archivo.js> evalúa una expresión (async) en la página después de generar e imprime su resultado (mediciones,
  // controles); --sin-zip termina ahí sin exportar el ZIP.
  if (opt.eval) {
    const ex = fs.readFileSync(path.resolve(opt.eval), 'utf8').replace(/__PUERTO__/g, String(port));
    const r = await S('Runtime.evaluate', { expression: ex, awaitPromise: true, returnByValue: true });
    console.log('EVAL ' + JSON.stringify(r.exceptionDetails ? { error: r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text } : r.result.value));
    if (opt['sin-zip']) { _saliendo = true; ws.close(); server.close(); matarChrome(_chrome); setTimeout(() => process.exit(r.exceptionDetails ? 2 : 0), 1500); return; }
  }
  // Exportacion sin selector ni descarga: forzar el fallback en memoria y subir el Blob al
  // servidor local (POST /__zip), que lo escribe en outputDir. Antes el ZIP quedaba en el
  // <a id="dl"> pero nunca se descargaba.
  const expr = `(async () => {
    try { window.showSaveFilePicker = undefined; } catch (e) {}
    try { EXPORT.hasFSAccess = () => false; } catch (e) {}
    let paso = 'runExportZip';
    try {
    await window.runExportZip({ reuseCheckpoint: false });
    paso = 'blob';
    const a = document.querySelector('#dl');
    if (!a || !a.href || !a.href.startsWith('blob:')) throw new Error('sin blob de descarga: ' + (a && a.href));
    const b = window.__lastZipBlob || await (await fetch(a.href)).blob();
    const CH = 24 * 1024 * 1024; let r = null;
    for (let off = 0; off < b.size; off += CH) {
      const fin = off + CH >= b.size ? 1 : 0; paso = 'POST off=' + off + ' de ' + b.size;
      for (let k = 0; k < 4; k++) { try { r = await fetch('http://127.0.0.1:${port}/__zip?name=' + encodeURIComponent(a.download) + '&off=' + off + '&fin=' + fin, { method: 'POST', body: b.slice(off, off + CH) }); break; } catch (e) { if (k === 3) throw e; await new Promise(z => setTimeout(z, 3000)); } } // Claude 7/12: reintento por parte
    }
    return { name: a.download, size: b.size, status: r.status, body: await r.text() };
    } catch (e) { throw new Error('[' + paso + '] ' + (e && e.message || e)); }
  })()`;
  const res = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) console.log('runExportZip exception:', JSON.stringify(res.exceptionDetails).slice(0, 1500));
  if (res.exceptionDetails) { // 15/12: mostrar las últimas líneas del log de la página (p. ej. el corte por memoria) para saber por qué no hubo ZIP
    const u = await S('Runtime.evaluate', { expression: "(() => { const l = document.getElementById('log'); return l ? l.textContent.trim().split('\\n').slice(-6).join(' | ').slice(-1500) : '' })()", returnByValue: true }).catch(() => null);
    console.log('LOG DE LA PAGINA: ' + (u && u.result ? u.result.value : '(no se pudo leer)'));
  }
  console.log('runExportZip result:', JSON.stringify(res.result?.value || res).slice(0, 800));
  // wait for zip
  const bad = res.exceptionDetails || (res.result && res.result.value && res.result.value.status && res.result.value.status !== 200); // Claude 8/12: POST con error (ej. ENOSPC) = fallo inmediato
  const deadline = Date.now() + (bad ? 5000 : (Number(opt['timeout-ms']) || 1200000)); // Claude 7/12: con excepcion no esperar 25 min
  while (Date.now() < deadline) {
    const names = fs.readdirSync(outputDir).filter(n => n.endsWith('.zip') && !n.endsWith('.crdownload'));
    if (names.length) { console.log('ZIP:', path.join(outputDir, names[names.length - 1])); break; }
    await sleep(2000);
  }
  _saliendo = true;
  ws.close();
  server.close();
  matarChrome(_chrome);
  // Claude 7/12 (test210 colgado): sin ZIP o con conexiones abiertas el proceso no terminaba nunca
  const ok = !bad && fs.readdirSync(outputDir).some(n => n.endsWith('.zip'));
  setTimeout(() => process.exit(ok ? 0 : 2), 1500);
}
if (require.main === module) main().catch(e => { matarChrome(_chrome); console.error(String(e && e.stack || e)); process.exit(1); });
module.exports = { rutaSegura, chromePorDefecto, startServer };
