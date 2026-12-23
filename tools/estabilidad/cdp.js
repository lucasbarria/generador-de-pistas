// ESTABILIDAD-LARGOS (16/12/2026): Chrome headless por CDP, sin red: sirve el index.html pedido y la carpeta del repo, y
// contesta las pedidas externas desde el harness (Fetch): elevación Terrarium SINTÉTICA (fixtures.alturaSintetica), Overpass
// vacío, el resto 404. Así la reproducción no depende de Internet ni de datos reales. Basado en tools/pipeline/chrome_export.js.
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net'), zlib = require('zlib'), os = require('os');
const { spawn } = require('child_process');
const { alturaSintetica } = require('./fixtures');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css', '.webp': 'image/webp' };
// ---- PNG RGB mínimo (Terrarium) ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(tipo, data) { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(tipo), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
function pngRGB(w, h, rgb) { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
function teselaTerrarium(terreno, z, x, y) { const b = Buffer.alloc(256 * 256 * 3);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const v = alturaSintetica(terreno, z, x * 256 + i, y * 256 + j) + 32768, r = Math.floor(v / 256), g = Math.floor(v - r * 256), bb = Math.round((v - Math.floor(v)) * 256) & 255, k = (j * 256 + i) * 3; b[k] = r; b[k + 1] = g; b[k + 2] = bb; }
  return pngRGB(256, 256, b); }
async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
function servidor(root, htmlFile) {
  const srv = http.createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]); if (rel === '/' || rel === '/index.html') { res.writeHead(200, { 'Content-Type': MIME['.html'] }); fs.createReadStream(htmlFile).pipe(res); return; }
    const file = path.join(root, path.normalize(rel).replace(/^([.][.][\\/])+/, '')); if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404).end('no encontrado'); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(buf); });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}
// M8-C4 (misión nocturna C): limpieza SEGURA de Chrome. Solo se cierran procesos cuya línea de comandos tiene el perfil temporal
// propio de esta corrida (--user-data-dir=<tmp>/estab_chrome_XXXX): el Chrome personal de Lucas y otras sesiones usan otro perfil y
// nunca coinciden. Cubre los hijos (renderer, GPU, utilidades: todos llevan el mismo --user-data-dir) y los huérfanos que quedan si el
// proceso principal ya murió. Devuelve la lista de lo cerrado [{pid, tipo, motivo}] para registrarlo.
const PREFIJO_PERFIL = 'estab_chrome_';
function procesosConPerfil(perfil) {
  const { execFileSync } = require('child_process'), out = [];
  try {
    if (process.platform === 'win32') {
      const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ForEach-Object { "$($_.ProcessId)\t$($_.CommandLine)" }`;
      const txt = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 });
      for (const l of txt.split(/\r?\n/)) { const i = l.indexOf('\t'); if (i < 0) continue; const pid = +l.slice(0, i), cmd = l.slice(i + 1); if (pid && cmd.includes(perfil)) out.push({ pid, tipo: (/--type=(\S+)/.exec(cmd) || [0, 'principal'])[1] }); }
    } else {
      const txt = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 });
      for (const l of txt.split('\n')) { const m = /^\s*(\d+)\s+(.*)$/.exec(l); if (m && m[2].includes(perfil) && /chrom/i.test(m[2])) out.push({ pid: +m[1], tipo: (/--type=(\S+)/.exec(m[2]) || [0, 'principal'])[1] }); }
    }
  } catch (e) { /* sin powershell/ps: no se cierra nada a ciegas */ }
  return out;
}
function cerrarProcesosDePerfil(perfil, motivo) {
  if (!perfil || !path.basename(perfil).startsWith(PREFIJO_PERFIL)) return []; // nunca un perfil que no sea de las pruebas
  const lista = procesosConPerfil(perfil), cerrados = [];
  for (const q of lista) { try { if (process.platform === 'win32') require('child_process').execFileSync('taskkill', ['/PID', String(q.pid), '/T', '/F'], { stdio: 'ignore', timeout: 15000 }); else process.kill(q.pid, 'SIGKILL'); cerrados.push({ ...q, motivo }); } catch (e) { /* ya terminó */ } }
  return cerrados;
}
// perfiles abiertos por este proceso: si el script termina por un error, Ctrl+C o una excepción, se limpian igual
const PERFILES_VIVOS = new Set(); let ganchosSalida = false;
function ganchoSalida() { if (ganchosSalida) return; ganchosSalida = true;
  const limpiar = motivo => { for (const pf of PERFILES_VIVOS) { const c = cerrarProcesosDePerfil(pf, motivo); if (c.length) console.error(`[cdp] cerrados ${c.length} procesos de Chrome del perfil ${path.basename(pf)} (${motivo}): ${c.map(q => q.pid + ':' + q.tipo).join(', ')}`);
    try { fs.rmSync(pf, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) { console.error('[cdp] no se pudo borrar ' + pf + ' (' + e.code + ')'); } } PERFILES_VIVOS.clear(); };
  process.on('exit', () => limpiar('fin del proceso'));
  for (const sg of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) { try { process.on(sg, () => { limpiar('señal ' + sg); process.exit(130); }); } catch (e) { /* señal no disponible en esta plataforma */ } }
  process.on('uncaughtException', e => { console.error(e); limpiar('excepción'); process.exit(1); });
}
// abre Chrome con el html dado. Devuelve { S (CDP de la página), ev (eventos), cerrar(), url }
// M8-C4: gpu = null (por defecto: headless con SwiftShader, WebGL por CPU, como siempre), 'headless' (headless con aceleración por
// hardware) o 'ventana' (Chrome con ventana y la placa de video). Con gpu no se pasa --disable-gpu ni SwiftShader; en Windows se pide
// ANGLE sobre Direct3D 11 (en Linux/Mac, ANGLE por defecto del sistema). La página informa qué renderer usó (bench_editor: «gpu»).
function banderasGPU(gpu, plataforma = process.platform) {
  if (!gpu) return ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  if (gpu === 'defecto') return ['--headless=new']; // M8-C4: lo que elija Chrome solo (sin forzar SwiftShader ni la placa)
  const b = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-webgl'];
  // M8 cierre: en la PC de Lucas (Radeon integrada + GTX 1650) Chrome elegía la Radeon; se pide la placa de alto rendimiento.
  if (plataforma === 'win32') b.push('--use-angle=d3d11', '--force_high_performance_gpu'); else if (plataforma === 'darwin') b.push('--use-angle=metal');
  if (gpu !== 'ventana') b.unshift('--headless=new');
  return b;
}
async function abrir({ html, root, terreno, chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome', heapMB = 4096, log = () => {}, gpu = null, jsExtra = '', salida = null, red = null, consulta = '', ventana = '1400,900' }) { // UX M9: red(url) → { status, tipo, cuerpo } | null (null = lo de siempre); consulta: «?…» de la página // jsExtra: más banderas de V8 (p. ej. --trace-gc); salida: archivo para lo que Chrome escribe (las líneas de --trace-gc)
  const srv = await servidor(root, html), port = srv.address().port, cdpPort = await freePort();
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), PREFIJO_PERFIL)); PERFILES_VIVOS.add(perfil); ganchoSalida(); try { fs.writeFileSync(path.join(perfil, '.harness_pid'), String(process.pid)); } catch (e) { /* solo informativo */ }
  const ch = spawn(chrome, [`--remote-debugging-port=${cdpPort}`, `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', `--window-size=${ventana}`,
    ...banderasGPU(gpu), '--no-sandbox', '--disable-dev-shm-usage', `--js-flags=--max-old-space-size=${heapMB} --expose-gc${jsExtra ? ' ' + jsExtra : ''}`, 'about:blank'], { stdio: salida ? ['ignore', fs.openSync(salida, 'w'), 'ignore'] : 'ignore' });
  let muerto = false; ch.on('exit', () => { muerto = true; });
  const get = u => new Promise((res, rej) => http.get(u, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
  let ver = null; for (let t = 0; t < 60 && !ver; t++) { try { ver = await get(`http://127.0.0.1:${cdpPort}/json/version`); } catch (e) { await sleep(500); } }
  if (!ver) throw new Error('Chrome no abrió el puerto CDP');
  const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map(), ev = { caida: null, consola: [], excepciones: [] }; ev.caidaP = new Promise(r => { ev._caer = r; });
  const send = (method, params, sid) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); const m = { id: i, method, params: params || {} }; if (sid) m.sessionId = sid; ws.send(JSON.stringify(m)); });
  let S = null; const tiles = new Map();
  ws.addEventListener('message', async e => { const m = JSON.parse(e.data); if (ev.alEvento && m.method) ev.alEvento(m); // M8-C6: eventos de CDP para quien los pida (p. ej. los trozos de una instantánea del heap)
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Inspector.targetCrashed' || m.method === 'Target.targetCrashed') { ev.caida = m.method; log('PÁGINA CAÍDA ' + m.method); ev._caer(m.method); }
    if (m.method === 'Runtime.exceptionThrown') ev.excepciones.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text || '').slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) ev.consola.push(m.params.type + ': ' + m.params.args.map(a => a.value != null ? String(a.value) : (a.description || '')).join(' ').slice(0, 300));
    if (m.method === 'Fetch.requestPaused') { const q = m.params, u = q.request.url;
      try {
        if (u.startsWith(`http://127.0.0.1:${port}/`)) return void await S('Fetch.continueRequest', { requestId: q.requestId });
        const rr = red ? await red(u) : null;
        if (rr) return void await S('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: rr.status || 200, responseHeaders: [{ name: 'Content-Type', value: rr.tipo || 'application/octet-stream' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(rr.cuerpo || '').toString('base64') });
        const t = /terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(u);
        if (t) { const k = t.slice(1).join('/'); let b = tiles.get(k); if (!b) { b = teselaTerrarium(terreno, +t[1], +t[2], +t[3]); tiles.set(k, b); }
          return void await S('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/png' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: b.toString('base64') }); }
        if (/overpass|interpreter/.test(u)) return void await S('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from('{"elements":[]}').toString('base64') });
        await S('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: 404, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }], body: '' });
      } catch (err) { /* la página pudo cerrarse mientras tanto */ }
    }
  });
  const tg = await get(`http://127.0.0.1:${cdpPort}/json`), pg = tg.find(t => t.type === 'page');
  const { sessionId } = await send('Target.attachToTarget', { targetId: pg.id, flatten: true });
  S = (method, params) => send(method, params || {}, sessionId);
  await S('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await S('Page.enable'); await S('Runtime.enable'); await S('Performance.enable'); await S('Inspector.enable').catch(() => {});
  await S('Page.addScriptToEvaluateOnNewDocument', { source: "window.__lt=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({entryTypes:['longtask']})}catch(e){}" });
  await S('Page.navigate', { url: `http://127.0.0.1:${port}/index.html${consulta}` });
  // M8-C4 (PC de Lucas, Windows): matar el árbol de procesos de Chrome (taskkill /T) y esperar a que suelte el perfil antes de borrarlo;
  // el borrado se reintenta y si igual falla (EPERM/EBUSY) se avisa sin tirar excepción (antes cerrar() rompía y Chrome quedaba vivo).
  const cerrados = []; // registro de lo que se cerró (pid, tipo, motivo)
  const cerrar = async () => { try { ws.close(); } catch (e) {} if (srv.closeAllConnections) srv.closeAllConnections(); srv.close(); clearInterval(tm);
    if (process.platform === 'win32' && ch.pid) { try { require('child_process').execFileSync('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); cerrados.push({ pid: ch.pid, tipo: 'principal (árbol)', motivo: 'cerrar' }); } catch (e) { /* ya terminó */ } }
    try { if (!muerto) { ch.kill('SIGKILL'); if (process.platform !== 'win32') cerrados.push({ pid: ch.pid, tipo: 'principal', motivo: 'cerrar' }); } } catch (e) {}
    for (let t = 0; t < 40 && !muerto; t++) await sleep(250);
    await sleep(300); for (const q of cerrarProcesosDePerfil(perfil, 'huérfano al cerrar')) cerrados.push(q); // hijos que sobrevivieron al principal
    if (cerrados.length) log('Chrome cerrado: ' + cerrados.map(q => `${q.pid} ${q.tipo} (${q.motivo})`).join(', '));
    for (let t = 0; t < 10; t++) { try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); PERFILES_VIVOS.delete(perfil); break; } catch (e) { if (t === 9) log('aviso: no se pudo borrar el perfil temporal ' + perfil + ' (' + e.code + ')'); else await sleep(500); } } };
  // memoria del proceso: suma de RSS de Chrome y sus hijos (renderer, GPU…), muestreada cada 2 s; pico() devuelve y reinicia el máximo
  const { execFileSync } = require('child_process'); let picoRSS = 0;
  const rssArbol = () => { try { const out = execFileSync('ps', ['-eo', 'pid=,ppid=,rss='], { encoding: 'utf8' }); const P = new Map(); for (const l of out.trim().split('\n')) { const [a, b, c] = l.trim().split(/\s+/).map(Number); P.set(a, [b, c]); }
    let t = 0; for (const [pid, [pp, rss]] of P) { let q = pid; for (let k = 0; k < 6 && q; k++) { if (q === ch.pid) { t += rss; break; } q = (P.get(q) || [0])[0]; } } return Math.round(t / 1024); } catch (e) { return 0; } };
  const tm = setInterval(() => { const v = rssArbol(); if (v > picoRSS) picoRSS = v; }, 2000); tm.unref();
  const pico = () => { const v = Math.max(picoRSS, rssArbol()); picoRSS = 0; return v; };
  return { S, ev, cerrar, port, muerto: () => muerto, pico, perfil, cerrados };
}
// evalúa con tope de tiempo: { ok, valor, ms, colgado }
async function evaluar(S, expr, topeMs = 600000, caidaP = null) {
  const t0 = Date.now(); let r;
  let tmTope = null; // M8-C4: el temporizador del tope se cancela al terminar (antes quedaba vivo hasta topeMs y el proceso no terminaba)
  try { r = await Promise.race([S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }), new Promise(res => { tmTope = setTimeout(() => res('TOPE'), topeMs); }), ...(caidaP ? [caidaP.then(() => 'CAIDA')] : [])]); }
  catch (e) { return { ok: false, error: String(e.message || e).slice(0, 400), ms: Date.now() - t0 }; }
  finally { clearTimeout(tmTope); }
  if (r === 'TOPE') return { ok: false, colgado: true, ms: Date.now() - t0 };
  if (r === 'CAIDA') return { ok: false, caida: true, error: 'la página se cayó (sin memoria)', ms: Date.now() - t0 };
  if (r.exceptionDetails) return { ok: false, error: (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text || '').slice(0, 600), ms: Date.now() - t0 };
  return { ok: true, valor: r.result && r.result.value, ms: Date.now() - t0 };
}
module.exports = { abrir, evaluar, sleep, teselaTerrarium, pngRGB, banderasGPU, procesosConPerfil, cerrarProcesosDePerfil, PREFIJO_PERFIL };
