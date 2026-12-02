// Sonda CDP: carga index.html + loadProject (SIN generate) y reporta el estado
// de BIBLIOTECA, TEX y las opciones de vegetación del proyecto. Diagnóstico de
// por qué la fusión no registró instancias en el e2e (Tarea J).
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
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
async function waitFor(fn, timeoutMs, label, interval = 400) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) { last = await fn(); if (last) return last; await sleep(interval); }
  throw new Error('timeout: ' + label);
}
async function main() {
  const opt = args();
  const root = path.resolve(opt.index ? path.dirname(opt.index) : path.join(__dirname, '..', '..'));
  const indexPath = path.resolve(opt.index || path.join(root, 'index.html'));
  const projectPath = path.resolve(opt.project);
  const project = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const outDir = path.resolve(opt.outputDir || path.join(root, '_tmp_e2e', 'tarea_j', 'sonda'));
  fs.mkdirSync(outDir, { recursive: true });
  const server = await startServer(root);
  const port = server.address().port;
  const cdpPort = await freePort();
  const profile = path.join(outDir, '_chrome_profile');
  const chrome = spawn(opt.chrome || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--no-first-run', '--disable-extensions',
    '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + profile,
    '--enable-unsafe-swiftshader', '--window-size=1280,720', 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const version = await waitFor(async () => {
      try { const r = await fetch(`http://127.0.0.1:${cdpPort}/json/version`); return await r.json(); } catch (e) { return null; }
    }, 60000, 'CDP no respondió');
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    let id = 0; const pending = new Map();
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const i = ++id; pending.set(i, { resolve, reject });
      const payload = { id: i, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
    });
    await new Promise(r => ws.onopen = r);
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p || {}, sessionId);
    await S('Page.enable'); await S('Runtime.enable');
    await S('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    await waitFor(async () => {
      const r = await S('Runtime.evaluate', { expression: "window.__APP_READY__ === true", returnByValue: true });
      return r.result.value === true;
    }, 60000, 'app no cargó');
    const call = async (expr) => {
      const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const estado0 = await call(`(function() {
      const b = window.BIBLIOTECA;
      return { bib: !!b, listo: b ? b.listo() : null, fuente: b ? b.fuente() : null,
               version: b ? b.version : null, tex: (typeof window.TEX !== 'undefined') };
    })()`);
    console.log('ANTES de loadProject:', JSON.stringify(estado0));
    await call(`(async function(project) { await window.loadProject(project); })(${JSON.stringify(project)})`);
    const estado1 = await call(`(function() {
      const b = window.BIBLIOTECA;
      const o = (typeof S !== 'undefined' && S.o) || null;
      const dd = document.getElementById('density');
      return { listo: b ? b.listo() : null, fuente: b ? b.fuente() : null,
               o_veg: o ? o.veg : 'S.o ausente', density: o ? o.density : null,
               density_dom: dd ? dd.value : 'NO_ELEM', density_dataset_manual: dd ? dd.dataset.manual : 'NO_ELEM',
               forest: o ? o.forest : null, name: o ? o.name : null };
    })()`);
    console.log('DESPUÉS de loadProject:', JSON.stringify(estado1));
    let estadoGen = null;
    if (opt.generate === true || opt.generate === 'true') {
      // comprobar que el DOM sigue con density 1.8 antes de generate
      const pre0 = await call(`(function(){ const rr = document.getElementById('rocks'); if (!rr) return 'NONE'; return 'opts=' + Array.from(rr.options).map(o=>o.value).join(','); })()`);
      console.log('pre0:', pre0);
      await call(`(function(){ const rr = document.getElementById('rocks'); if (rr) rr.value = rr.options[rr.options.length-1].value; })()`);
      const pre = await call(`(function(){ const dd = document.getElementById('density'); const rr = document.getElementById('rocks'); return 'density=' + (dd?dd.value:'NO') + ' manual=' + (dd?dd.dataset.manual:'NO') + ' rocks=' + (rr?rr.value:'NO_ELEM'); })()`);
      console.log('density DOM justo antes de generate:', pre);
      const t0 = Date.now();
      estadoGen = await call(`(async function() {
        await window.generate();
        const R = S.result, b = window.BIBLIOTECA;
        const logEl = document.getElementById('log');
        return { ok: !!R, total: R && R.res ? R.res.total : null,
                 count: R && R.count != null ? R.count : null,
                 bibInst: R && R.bibInstancias ? R.bibInstancias.length : 0,
                 fusion: R && R.__bibFusion ? { f: R.__bibFusion.fusionadas, m: R.__bibFusion.meshes.length } : null,
                 o_veg: R && R.o ? R.o.veg : null, density: R && R.o ? R.o.density : null,
                 mode: R ? R.mode : null,
                 rocks: (R && R.o) ? R.o.rocks : null,
                 listo: b ? b.listo() : null,
                 bibDebug: (typeof window !== 'undefined' && window.__bibDebug) ? window.__bibDebug : null,
                 rkDebug: (typeof window !== 'undefined' && window.__rkDebug) ? window.__rkDebug : null,
                 logTail: logEl ? (logEl.textContent || '').slice(-900) : '' };
      })()`);
      console.log('TRAS generate (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s):', JSON.stringify(estadoGen));
      try { await call('window.runExportZip({ reuseCheckpoint: false })'); console.log('EXPORT OK'); }
      catch (e) { console.log('EXPORT ERR:', String(e && e.stack || e)); }
    }
    let estadoDiag = null;
    if (estadoGen && (estadoGen.ok === true)) {
      try {
        estadoDiag = await call(`(async function() {
          const b = window.BIBLIOTECA;
          const R = (typeof S !== 'undefined') ? S.result : null;
          const bytes = await b.bytesDe('L_REN_v5_10variantes.obj');
          const am = await b.instanciasAMallas(R, { fullDist: 40, fullMax: 400 });
          const meshes = (am.meshes || []).map(function(m){ return { name: m.name, faces: (m.f || []).length }; });
          return { listo: b.listo(), bibInst: R && R.bibInstancias ? R.bibInstancias.length : 0,
                   bytesDe_ok: !!bytes, bytesDe_len: bytes ? bytes.length : 0,
                   fusionadas: am.fusionadas, lejos: am.lejos, faltantes: am.faltantes,
                   meshes: meshes,
                   hasBIB_BARK: meshes.some(function(m){ return m.name.indexOf('BIB_BARK') === 0 && m.faces > 0; }),
                   hasBIB_LEAVES: meshes.some(function(m){ return m.name.indexOf('BIB_LEAVES') === 0 && m.faces > 0; }),
                   hasBIB_ROCK: meshes.some(function(m){ return m.name.indexOf('BIB_ROCK') === 0 && m.faces > 0; }) };
        })()`);
        console.log('DIAG:', JSON.stringify(estadoDiag));
      } catch (e) {
        estadoDiag = { error: String(e && e.stack || e) };
        console.log('DIAG ERROR:', estadoDiag.error);
      }
    }
    fs.writeFileSync(path.join(outDir, 'sonda.json'), JSON.stringify({ antes: estado0, despues: estado1, gen: estadoGen, diag: estadoDiag }, null, 2));
  } finally {
    chrome.kill();
    server.close();
  }
}
main().catch(e => { console.error(String(e && e.stack || e)); process.exit(1); });
