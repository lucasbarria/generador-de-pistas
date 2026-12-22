// M8-A (20/12/2026): copia de tools/estabilidad/cdp.js (rama estabilidad-largos) con ?query y tamaño de ventana opcionales.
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
// abre Chrome con el html dado. Devuelve { S (CDP de la página), ev (eventos), cerrar(), url }
async function abrir({ html, root, terreno, query = '', ancho = 1400, alto = 900, chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome', heapMB = 4096, log = () => {} }) {
  const srv = await servidor(root, html), port = srv.address().port, cdpPort = await freePort();
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'm8_chrome_'));
  const ch = spawn(chrome, [`--remote-debugging-port=${cdpPort}`, `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', '--headless=new', `--window-size=${ancho},${alto}`,
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', `--js-flags=--max-old-space-size=${heapMB} --expose-gc`, 'about:blank'], { stdio: 'ignore' });
  let muerto = false; ch.on('exit', () => { muerto = true; });
  const get = u => new Promise((res, rej) => http.get(u, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
  let ver = null; for (let t = 0; t < 60 && !ver; t++) { try { ver = await get(`http://127.0.0.1:${cdpPort}/json/version`); } catch (e) { await sleep(500); } }
  if (!ver) throw new Error('Chrome no abrió el puerto CDP');
  const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map(), ev = { caida: null, consola: [], excepciones: [] }; ev.caidaP = new Promise(r => { ev._caer = r; });
  const send = (method, params, sid) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); const m = { id: i, method, params: params || {} }; if (sid) m.sessionId = sid; ws.send(JSON.stringify(m)); });
  let S = null; const tiles = new Map();
  ws.addEventListener('message', async e => { const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Inspector.targetCrashed' || m.method === 'Target.targetCrashed') { ev.caida = m.method; log('PÁGINA CAÍDA ' + m.method); ev._caer(m.method); }
    if (m.method === 'Runtime.exceptionThrown') ev.excepciones.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text || '').slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) ev.consola.push(m.params.type + ': ' + m.params.args.map(a => a.value != null ? String(a.value) : (a.description || '')).join(' ').slice(0, 300));
    if (m.method === 'Fetch.requestPaused') { const q = m.params, u = q.request.url;
      try {
        if (u.startsWith(`http://127.0.0.1:${port}/`)) return void await S('Fetch.continueRequest', { requestId: q.requestId });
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
  await S('Page.navigate', { url: `http://127.0.0.1:${port}/index.html${query}` });
  const cerrar = async () => { try { ws.close(); } catch (e) {} try { ch.kill('SIGKILL'); } catch (e) {} srv.close(); await sleep(500); fs.rmSync(perfil, { recursive: true, force: true }); };
  // memoria del proceso: suma de RSS de Chrome y sus hijos (renderer, GPU…), muestreada cada 2 s; pico() devuelve y reinicia el máximo
  const { execFileSync } = require('child_process'); let picoRSS = 0;
  const rssArbol = () => { try { const out = execFileSync('ps', ['-eo', 'pid=,ppid=,rss='], { encoding: 'utf8' }); const P = new Map(); for (const l of out.trim().split('\n')) { const [a, b, c] = l.trim().split(/\s+/).map(Number); P.set(a, [b, c]); }
    let t = 0; for (const [pid, [pp, rss]] of P) { let q = pid; for (let k = 0; k < 6 && q; k++) { if (q === ch.pid) { t += rss; break; } q = (P.get(q) || [0])[0]; } } return Math.round(t / 1024); } catch (e) { return 0; } };
  const tm = setInterval(() => { const v = rssArbol(); if (v > picoRSS) picoRSS = v; }, 2000); tm.unref();
  const pico = () => { const v = Math.max(picoRSS, rssArbol()); picoRSS = 0; return v; };
  return { S, ev, cerrar, port, muerto: () => muerto, pico };
}
// evalúa con tope de tiempo: { ok, valor, ms, colgado }
async function evaluar(S, expr, topeMs = 600000, caidaP = null) {
  const t0 = Date.now(); let r;
  try { r = await Promise.race([S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }), sleep(topeMs).then(() => 'TOPE'), ...(caidaP ? [caidaP.then(() => 'CAIDA')] : [])]); }
  catch (e) { return { ok: false, error: String(e.message || e).slice(0, 400), ms: Date.now() - t0 }; }
  if (r === 'TOPE') return { ok: false, colgado: true, ms: Date.now() - t0 };
  if (r === 'CAIDA') return { ok: false, caida: true, error: 'la página se cayó (sin memoria)', ms: Date.now() - t0 };
  if (r.exceptionDetails) return { ok: false, error: (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text || '').slice(0, 600), ms: Date.now() - t0 };
  return { ok: true, valor: r.result && r.result.value, ms: Date.now() - t0 };
}
module.exports = { abrir, evaluar, sleep, teselaTerrarium, pngRGB };
