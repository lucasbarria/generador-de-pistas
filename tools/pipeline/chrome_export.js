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
// test34 (Claude 1/12): el catch de main() deja el Chrome headless vivo en cada fallo -> cada
// corrida fallida filtra ~1 GB de RAM y la siguiente falla mas facil. Se hoistea al modulo para
// que el catch lo mate SIEMPRE (el exit limpio ya lo hacia en su ruta normal).
let _chrome = null;
let _saliendo = false;
function finalizar(code) { if (_saliendo) return; _saliendo = true; try { if (_chrome) _chrome.kill(); } catch (e) {} setTimeout(() => process.exit(code), 1500); }
async function main() {
  const opt = args();
  const root = path.resolve(__dirname, '..', '..');
  const project = path.resolve(opt.project);
  const outputDir = path.resolve(opt['output-dir'] || opt.outputDir || '.');
  fs.mkdirSync(outputDir, { recursive: true });
  const server = await startServer(root, outputDir);
  const port = server.address().port;
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  // Puerto CDP propio (no 9222 fijo): nunca se engancha al Chrome del usuario ni choca con otra
  // instancia. Perfil temporal unico por corrida para no reusar bloqueos.
  const cdpPort = await freePort();
  const profileDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_export_profile_' + cdpPort);
  fs.mkdirSync(profileDir, { recursive: true });
  _chrome = spawn(chromePath, [`--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profileDir}`, `--no-first-run`, `--no-default-browser-check`, `--headless=new`, '--window-size=1600,1000', `http://127.0.0.1:${port}/index.html`], { detached: true, stdio: 'ignore' });
  _chrome.unref();
  await sleep(8000);
  // Use CDP via fetch
  const httpGet = (url) => new Promise((resolve, reject) => {
    http.get(url, (res) => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d))); }).on('error', reject);
  });
  const version = await httpGet(`http://127.0.0.1:${cdpPort}/json/version`);
  const wsUrl = version.webSocketDebuggerUrl;
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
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
  await S('Runtime.evaluate', { expression: 'window.generate()', awaitPromise: true });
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
  _chrome.kill();
  // Claude 7/12 (test210 colgado): sin ZIP o con conexiones abiertas el proceso no terminaba nunca
  const ok = !bad && fs.readdirSync(outputDir).some(n => n.endsWith('.zip'));
  setTimeout(() => process.exit(ok ? 0 : 2), 1500);
}
main().catch(e => { try { if (_chrome) _chrome.kill(); } catch (e2) {} console.error(String(e && e.stack || e)); process.exit(1); });