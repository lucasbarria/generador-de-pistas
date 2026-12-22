// M5 · Orquestador de la exportación por sectores: UN PROCESO DE CHROME POR SECTOR (de a uno, nunca dos a la vez).
//
// M5-I8 (16/12/2026) — modo COMPLETO (por defecto): genera e instala una pista entera sin intervención.
//   1. Un proceso por sector k = 0…n−1: genera SOLO su sector + halo (window.M5_VENTANA, I5/I7) y arma su .kn5 con m5ArmarSector
//      (src/app.js): Biblioteca fusionada y recortada, claves de superficie de AC, igual que «Exportar por sectores» en un solo proceso.
//   2. Un proceso del principal (k = −1, ventana del principal): runExportZip con un escritor «a carpeta» (CarpetaPostWriter) y
//      sectoresExternos: arma el .kn5 principal y TODO lo demás de la exportación normal (models_<layout>.ini con los .kn5 de sector,
//      data/surfaces.ini, data/sectores.json, mapa, IA, cámaras, extension/ext_config.ini con los charcos/efectos de agua M4, ui/,
//      layouts, biblioteca/, referencias, LEEME…), con las mismas rutas que dentro del ZIP.
//   3. Controla que todos los procesos vieron lo mismo (claves de superficie, charcos, Biblioteca, plan), y después (Python,
//      m5_empaquetar.py): ZIP (o carpeta, --carpeta), preflight (tools/kn5_preflight.py) e instalación (--instalar <tracks>).
//   Reanuda: un sector (o el principal) ya hecho con la MISMA firma (proyecto + largo + app) no se repite. Reintenta cada proceso
//   (--reintentos, 2 por defecto). Log con tiempos y pico de memoria por sector en <out>/orquestador.log y orquestador.json.
//
// Modo MEDICIÓN (I3–I7, con --solo): corre solo esos sectores y deja sus .kn5 en <out>/pista/content/tracks/<pista>/ (sin
//   ensamblar). --ventana, --inventario, --borrar-kn5, --muestreo-heap como antes; --como-i7 arma el .kn5 como I3–I7 (sin Biblioteca
//   ni claves de superficie de AC), solo para comparar con esas mediciones.
//
// Uso (ver docs/misiones/mision5_2026_12_15/IMPLEMENTADO_I8.md):
//   node tools/pipeline/m5_orquestar_sectores.js (--project x.pista.json | --largo-km 10 [--desde-km 0] [--nombre m5_10])
//        --out <dir> [--perfil maxima|equilibrada|optimizada|automatica] [--carpeta] [--instalar <content/tracks>]
//        [--instalar-modo copiar|mover] [--perfil-chrome <dir>] [--chrome <ruta>] [--largo 1200] [--reintentos 2]
//        [--timeout-ms 3600000] [--sin-preflight] [--python <exe>] [--tex-compartidas]
//   --tex-compartidas (LAT-A T7): las texturas comunes van una sola vez a extension/ (CSP, RESOURCE_FILE) y cada .kn5 de sector lleva un DDS de 4×4
'use strict';
const { spawn, spawnSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PERFILES = ['automatica', 'maxima', 'equilibrada', 'optimizada'];
const RAIZ = path.resolve(__dirname, '..', '..');

function leerArgs(argv) { const o = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1] != null && !argv[i + 1].startsWith('--') ? argv[++i] : true; return o; }
// el mismo slugify que la app (src/app.js): nombre de la carpeta de la pista y de los .kn5
const slugify = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'pista';
const nombreSector = (slug, k) => `${slug}_s${String(k + 1).padStart(2, '0')}.kn5`;
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
function sha256Archivo(f) { const h = crypto.createHash('sha256'), fd = fs.openSync(f, 'r'), b = Buffer.alloc(8 << 20); try { for (;;) { const n = fs.readSync(fd, b, 0, b.length, null); if (!n) break; h.update(b.subarray(0, n)); } } finally { fs.closeSync(fd); } return h.digest('hex'); }

// --perfil: perfil de CALIDAD (maxima/equilibrada/optimizada/automatica). Compatibilidad con I3–I7: si no es un perfil y parece una
// ruta, es la carpeta del perfil de Chrome (hoy --perfil-chrome).
function resolverOpciones(o) {
  const r = { avisos: [] };
  if (o.perfil != null && o.perfil !== true) {
    const p = String(o.perfil).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (PERFILES.includes(p)) r.calidad = p;
    else if (/[\\/]/.test(String(o.perfil)) || fs.existsSync(String(o.perfil))) { r.perfilChrome = String(o.perfil); r.avisos.push('--perfil con una carpeta: se usa como perfil de Chrome (ahora es --perfil-chrome).'); }
    else throw new Error(`--perfil «${o.perfil}»: tiene que ser ${PERFILES.join(', ')}`);
  }
  if (o['perfil-chrome']) r.perfilChrome = String(o['perfil-chrome']);
  r.largo = +o.largo || 1200; if (!(r.largo >= 400) || r.largo % 400) throw new Error('--largo: múltiplo de 400 m (las texturas del camino y de los costados cierran juntas)');
  r.reintentos = o.reintentos != null ? Math.max(0, +o.reintentos | 0) : 2;
  r.solo = o.solo != null && o.solo !== true ? String(o.solo).split(',').map(Number) : null;
  r.completo = !r.solo;
  r.ventana = r.completo ? !o['sin-ventana'] : !!o.ventana;
  r.zip = !(o.carpeta || o['sin-zip']);
  r.comoI7 = !!o['como-i7'];
  if (r.comoI7 && r.completo) throw new Error('--como-i7 es solo para medir (con --solo): no arma una pista instalable');
  return r;
}
// proyecto: --project o el eje SINTÉTICO (tools/m5_eje_sintetico.js) con --largo-km. El perfil de calidad va en inputs.perfilPeso.
// «Texturas compartidas» (I4) necesita ver todo el recorrido: con generación por sector se apaga (aviso).
function resolverProyecto(o, op) {
  let P;
  if (o.project) P = JSON.parse(fs.readFileSync(path.resolve(String(o.project)), 'utf8'));
  else if (o['largo-km']) { const E = require(path.join(RAIZ, 'tools', 'm5_eje_sintetico.js')), km = +o['largo-km'];
    if (!(km > 0 && km * 1000 <= E.TOTAL_M)) throw new Error(`--largo-km entre 0 y ${E.TOTAL_M / 1000}`);
    P = E.proyecto({ km, desdeKm: +o['desde-km'] || 0, nombre: o.nombre ? String(o.nombre) : 'm5sint_' + String(km).replace('.', '_') + (op.calidad ? '_' + op.calidad.slice(0, 3) : ''), sectores: true, densidad: o.densidad || '1' }); }
  else throw new Error('falta --project <x.pista.json> o --largo-km <km>');
  P.inputs = Object.assign({}, P.inputs);
  if (op.calidad) P.inputs.perfilPeso = op.calidad;
  // LAT-A T7 (16/12/2026): «Texturas compartidas» anda con la ventana (cada proceso decide por nombre, ver kn5TexComun en src/app.js).
  // --tex-compartidas la prende (sin la opción el proyecto queda como venía).
  if (o['tex-compartidas']) P.inputs.expTexComp = true;
  return P;
}
// firma de un resultado: proyecto + largo + modo + la app (index.html). Un .kn5 hecho con otra firma no se reutiliza.
function firmaDe(P, op, indexHtml) { return sha256(JSON.stringify([P, op.largo, op.ventana, op.comoI7, indexHtml ? sha256(indexHtml) : null])).slice(0, 16); }
// ¿se puede reutilizar lo hecho? estado = JSON guardado al terminar ese proceso; archivo = el .kn5 (mismo tamaño y sha256)
function reutilizable(estado, firma, archivo) {
  if (!estado || estado.firma !== firma || !estado.ok) return false;
  if (!archivo) return true;
  try { const st = fs.statSync(archivo); return st.size === estado.bytes && (!estado.sha256 || sha256Archivo(archivo) === estado.sha256); } catch (e) { return false; }
}
// todos los procesos tienen que haber visto lo mismo; devuelve la lista de diferencias (vacía = OK). Las mallas lejanas (far_, AC_)
// van solo al .kn5 principal: si difieren en un proceso de sector es un AVISO (aviso: true; su .kn5 no las lleva), no frena la pista.
const LEJOS = /^(far_|AC_)/;
function consistencia(filas) {
  const ok = filas.filter(f => f && f.r && !f.r.error), dif = [], campos = { slug: r => r.slug, n: r => r.n, largo: r => r.largo, claves: r => JSON.stringify(r.keys),
    charcos: r => JSON.stringify(r.charcos), biblioteca: r => JSON.stringify(r.bib && { fusionadas: r.bib.fusionadas, mallas: r.bib.mallas, error: r.bib.error }), instancias: r => r.bibHash, layouts: r => r.layouts, mallas: r => r.familias ? JSON.stringify(Object.entries(r.familias).filter(([k]) => !LEJOS.test(k)).sort()) : r.mallas,
    horizonte: r => r.familias ? JSON.stringify(Object.entries(r.familias).filter(([k]) => LEJOS.test(k)).sort()) : undefined };
  for (const [c, f] of Object.entries(campos)) { const vals = new Map(); for (const x of ok) { const v = f(x.r); if (v === undefined) continue; (vals.get(v) || vals.set(v, []).get(v)).push(x.k); }
    if (vals.size > 1) dif.push({ campo: c, valores: [...vals].map(([v, ks]) => ({ valor: String(v).slice(0, 200), procesos: ks })) }); }
  const dm = dif.find(d => d.campo === 'mallas');
  if (dm) { const may = dm.valores.reduce((a, b) => b.procesos.length > a.procesos.length ? b : a), ref = ok.find(x => may.procesos.includes(x.k));
    for (const v of dm.valores) if (v !== may && ref && ref.r.familias) for (const k of v.procesos) { const x = ok.find(y => y.k === k); if (!x || !x.r.familias) continue;
      const A = ref.r.familias, B = x.r.familias; v.familias = Object.fromEntries([...new Set([...Object.keys(A), ...Object.keys(B)])].filter(f => A[f] !== B[f]).map(f => [f, [A[f] || 0, B[f] || 0]])); } }
  for (const d of dif) if (d.campo === 'horizonte') d.aviso = true;
  for (const x of ok) if (x.r.bib && x.r.bib.error) dif.push({ campo: 'biblioteca', valores: [{ valor: x.r.bib.error, procesos: [x.k] }] });
  // LAT-A T7: una textura compartida (extension/<nombre>) la escribe cada proceso de sector que la usa: tiene que ser la MISMA en todos
  const tex = new Map(); for (const x of ok) { const T = x.r.info && x.r.info.texturas_compartidas; if (!T || !T.sha) continue;
    for (const [nm, h] of Object.entries(T.sha)) { const q = tex.get(nm) || tex.set(nm, new Map()).get(nm); (q.get(h) || q.set(h, []).get(h)).push(x.k); } }
  for (const [nm, q] of tex) if (q.size > 1) dif.push({ campo: 'textura compartida ' + nm, valores: [...q].map(([h, ks]) => ({ valor: h, procesos: ks })) });
  return dif;
}
// LAT-A T7: usos [material, ranura, archivo] de las texturas compartidas de todos los sectores, sin repetir y en orden estable
function usosCompartidos(filas) {
  const vistos = new Set(), out = [];
  for (const f of filas) { const T = f && f.r && f.r.info && f.r.info.texturas_compartidas; if (!T || !Array.isArray(T.lista_usos)) continue;
    for (const u of T.lista_usos) { if (!Array.isArray(u) || u.length < 3) continue; const k = u.slice(0, 3).join('|'); if (!vistos.has(k)) { vistos.add(k); out.push(u.slice(0, 3)); } } }
  return out.sort((a, b) => { const x = a.join('|'), y = b.join('|'); return x < y ? -1 : x > y ? 1 : 0; });
}
// memoria del árbol de procesos de NUESTRO Chrome (no el del usuario): lista [pid, ppid, kB] → { maxKB, totKB, n }
function arbolMemoria(lista, raiz) {
  const hijos = new Map(), kb = new Map(); for (const [p, pp, k] of lista) { kb.set(p, k); (hijos.get(pp) || hijos.set(pp, []).get(pp)).push(p); }
  if (!kb.has(raiz)) return null;
  let max = 0, tot = 0, n = 0; const pila = [raiz], visto = new Set();
  while (pila.length) { const p = pila.pop(); if (visto.has(p)) continue; visto.add(p); const k = kb.get(p) || 0; max = Math.max(max, k); tot += k; n++; for (const h of hijos.get(p) || []) pila.push(h); }
  return { maxKB: max, totKB: tot, n };
}
// Medidor: muestrea la memoria del árbol de NUESTRO Chrome (Linux: ps cada `cada` ms; Windows: un PowerShell que queda abierto y
// lista los chrome.exe con su padre y WorkingSetSize ≈ RSS; el árbol se arma en node desde el pid que imprime chrome_export.js).
class Medidor {
  constructor(cada) { this.cada = cada; this.raiz = null; this.serie = []; this.pico = 0; this.picoProc = 0; this.ps = null; this.buf = ''; this.error = null; }
  iniciar() {
    if (process.platform === 'win32') {
      const scr = `$ErrorActionPreference='SilentlyContinue'; while ($true) { $l = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$([math]::Round($_.WorkingSetSize/1024))" }; Write-Output ("M " + ($l -join ';')); Start-Sleep -Milliseconds ${Math.max(1000, this.cada)} }`;
      this.ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', scr], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      this.ps.on('error', e => { this.error = 'PowerShell: ' + e.message; });
      this.ps.stdout.on('data', d => { this.buf += d; let i; while ((i = this.buf.indexOf('\n')) >= 0) { const L = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); if (L.startsWith('M ')) this.anotar(L.slice(2).split(';').filter(Boolean).map(x => x.split(',').map(Number))); } });
    } else this.iv = setInterval(() => { let out = ''; try { out = execSync('ps -e -o pid=,ppid=,rss=', { encoding: 'utf8' }); } catch (e) { this.error = 'ps: ' + e.message; return; } this.anotar(out.split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(x => x.length === 3 && x.every(Number.isFinite))); }, this.cada);
  }
  anotar(lista) { if (!this.raiz) return; const a = arbolMemoria(lista, this.raiz); if (!a) return; this.pico = Math.max(this.pico, a.totKB); this.picoProc = Math.max(this.picoProc, a.maxKB); this.serie.push([Date.now(), Math.round(a.maxKB / 1024), Math.round(a.totKB / 1024)]); }
  parar() { if (this.iv) clearInterval(this.iv); if (this.ps) { try { this.ps.kill(); } catch (e) { this.error = 'PowerShell: ' + e.message; } } }
}
function vivo(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// espera a que el Chrome del proceso termine (un solo Chrome a la vez: el siguiente sector no arranca con este vivo); si no, lo cierra
async function esperarFin(pid, ms) {
  const t = Date.now(); while (pid && vivo(pid) && Date.now() - t < ms) await new Promise(r => setTimeout(r, 500));
  if (!pid || !vivo(pid)) return true;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); else { try { process.kill(pid, 'SIGKILL'); } catch (e) { return !vivo(pid); } }
  return false;
}
// huella de las entradas: lista de mallas (nombre y material, también las vacías fuera de la ventana) — si un proceso recibió otros datos
// (p. ej. Overpass respondió en uno y en otro no) cambia y la pista no se arma
const HASH_MALLAS = `const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); }; const mallasHash = () => R.meshes.length + ':' + fnv(R.meshes.map(m => m.name + '/' + m.mat).join('|')); const familias = () => { const F = {}; for (const m of R.meshes) { const k = String(m.name).replace(/^\\d+/, '').replace(/_T\\d+$/, '') + '/' + m.mat; F[k] = (F[k] || 0) + 1; } return F; };`;
const HASH_BIB = `let bibHash = null; if (R.bibInstancias && R.bibInstancias.length) { const s = JSON.stringify(R.bibInstancias); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } bibHash = R.bibInstancias.length + ':' + h.toString(16); }`;
// expresiones que se evalúan en la página (chrome_export.js --eval, después de «Generar»)
function exprSector(k, op, INV) {
  return `(async () => {
  const R = S.result, slug = slugify(R.o.name), t0 = performance.now(), tKN5 = Date.now(), inv = ${INV ? INV.INVENTARIO : 'null'};
  const W = new CarpetaPostWriter('http://127.0.0.1:__PUERTO__/__archivo'), pre = 'content/tracks/' + slug + '/';
  ${HASH_BIB} ${HASH_MALLAS}
  let previa = null; // M5-I8: la vista previa de Content Manager (ui/preview.png) sale del sector 1, que tiene las mallas del comienzo
  if (${k} === 0 && typeof PV !== 'undefined' && PV.renderer) { PV.render(); const b = await new Promise(z => PV.renderer.domElement.toBlob(z, 'image/png')); if (b) { await W.writeEntry(pre + 'ui/preview.png', b); previa = b.size; } }
  const r = await m5ArmarSector(R, ${k}, { largo: ${op.largo}, comoI7: ${!!op.comoI7}, onKN5: async (nombre, blob) => { await W.writeEntry(pre + nombre, blob); }, onTextura: async (nm, data) => { await W.writeEntry(pre + 'extension/' + nm, data); } });
  const pm = performance.memory;
  return Object.assign(r, { bibHash, fuera: R.meshes.filter(m => m.fuera).length, vertices: R.meshes.reduce((a, m) => a + m.v.length, 0), km: +(R.res.dist[R.res.dist.length - 1] / 1000).toFixed(3), exportar_s: +((performance.now() - t0) / 1000).toFixed(1), heapMB: pm ? Math.round(pm.usedJSHeapSize / 1e6) : null, tKN5, inv, previa, mallas: mallasHash(), familias: familias(), archivos: W.entries.length });
})()`;
}
function exprPrincipal(op, ext) {
  return `(async () => {
  const R = S.result, t0 = performance.now(), tKN5 = Date.now(), antes = S.lastZip ? S.lastZip.seq : 0;
  const W = new CarpetaPostWriter('http://127.0.0.1:__PUERTO__/__archivo');
  ${HASH_BIB} ${HASH_MALLAS}
  await runExportZip({ writer: W, sectoresExternos: ${JSON.stringify(ext)} });
  const ok = !!S.lastZip && S.lastZip.seq > antes, l = document.getElementById('log'), pm = performance.memory;
  const r = { k: -1, slug: slugify(R.o.name), n: Core.planSectores(R.res.C, R.res.dist, { largo: ${op.largo} }).n, largo: ${op.largo}, keys: zipClavesFisicas(R), bib: R.__bibFusion ? R.__bibFusion.resumen : null, bibHash,
    layouts: !R.closed && (!document.getElementById('layouts') || document.getElementById('layouts').checked), charcos: typeof EFX_AGUA !== 'undefined' && R.charcos ? { n: R.charcos.length, hash: EFX_AGUA.hash(R.charcos) } : null,
    mallas: mallasHash(), familias: familias(), archivos: W.entries.length, bytes_carpeta: W.offset, exportar_s: +((performance.now() - t0) / 1000).toFixed(1), heapMB: pm ? Math.round(pm.usedJSHeapSize / 1e6) : null, tKN5 };
  if (!ok) r.error = 'la exportación no terminó: ' + (l ? l.textContent.trim().split('\\n').slice(-4).join(' | ').slice(-800) : '');
  return r;
})()`;
}
function pythonCmd(o) {
  const c = o.python ? [[String(o.python)]] : process.env.PYTHON ? [[process.env.PYTHON]] : process.platform === 'win32' ? [['python'], ['py', '-3'], ['python3']] : [['python3'], ['python']];
  for (const x of c) { const r = spawnSync(x[0], [...x.slice(1), '--version'], { encoding: 'utf8', windowsHide: true }); if (r.status === 0) return x; }
  return null;
}

function main() {
  const o = leerArgs(process.argv.slice(2)), op = resolverOpciones(o);
  if (!o.out) throw new Error('falta --out <carpeta de trabajo>');
  const out = path.resolve(String(o.out)), dPista = path.join(out, 'pista'), dEstado = path.join(out, 'estado'), dProc = path.join(out, 'procesos');
  for (const d of [out, dPista, dEstado, dProc]) fs.mkdirSync(d, { recursive: true });
  const P = resolverProyecto(o, op), proyecto = path.join(out, 'proyecto.pista.json'); fs.writeFileSync(proyecto, JSON.stringify(P));
  const slug = slugify(P.inputs && P.inputs.tname || 'pista'), dTrack = path.join(dPista, 'content', 'tracks', slug);
  const indexHtml = fs.existsSync(path.join(RAIZ, 'index.html')) ? fs.readFileSync(path.join(RAIZ, 'index.html')) : null;
  if (!indexHtml) throw new Error('falta index.html: corré «python build.py» en la carpeta del generador');
  const firma = firmaDe(P, op, indexHtml), perfilChrome = path.resolve(op.perfilChrome || path.join(out, 'perfil_chrome'));
  const INV = o.inventario ? require('./m5_inventario_memoria.js') : null;
  const logF = path.join(out, 'orquestador.log'), log = (t) => { const L = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' ' + t; console.log(L); fs.appendFileSync(logF, L + '\n'); };
  // otra firma (otro proyecto, otro perfil, otra app): lo hecho antes no sirve; se borran SOLO las carpetas que arma el orquestador
  const fFirma = path.join(dEstado, 'firma.json'), prev = fs.existsSync(fFirma) ? JSON.parse(fs.readFileSync(fFirma, 'utf8')) : null;
  if (op.completo && prev && prev.firma !== firma) { log(`Otra firma (${prev.firma} → ${firma}): se descarta lo hecho antes en ${dPista} y ${dEstado}.`); fs.rmSync(dPista, { recursive: true, force: true }); fs.rmSync(dEstado, { recursive: true, force: true }); fs.mkdirSync(dPista, { recursive: true }); fs.mkdirSync(dEstado, { recursive: true }); }
  if (op.completo) fs.writeFileSync(fFirma, JSON.stringify({ firma, slug, perfil: P.inputs.perfilPeso || 'automatica', largo: op.largo, ventana: op.ventana }));
  for (const a of op.avisos) log('AVISO: ' + a);
  log(`Inicio: ${slug} · perfil ${P.inputs.perfilPeso || 'automatica'} · sectores de ${op.largo} m · ${op.completo ? 'pista completa ' + (op.zip ? '(ZIP)' : '(carpeta, sin ZIP)') : 'medición de los sectores ' + op.solo.join(',')} · firma ${firma} · ${process.platform}`);

  function correr(k, intento, ext) {
    return new Promise((res) => {
      const tag = k < 0 ? 'principal' : 's' + String(k + 1).padStart(2, '0'), ev = path.join(dProc, `eval_${tag}.js`);
      fs.writeFileSync(ev, k < 0 && ext ? exprPrincipal(op, ext) : exprSector(k, op, INV));
      const args = [path.join(__dirname, 'chrome_export.js'), '--project', proyecto, '--output-dir', dPista, '--eval', ev, '--sin-zip', '--timeout-ms', String(o['timeout-ms'] || 3600000), '--perfil', perfilChrome];
      if (op.ventana || INV) { const pe = path.join(dProc, `pre_${tag}.js`); fs.writeFileSync(pe, `(() => { ${INV ? INV.PRE_ETAPAS : ''} ${op.ventana ? `window.M5_VENTANA = { largo: ${op.largo}, k: ${k} };` : ''} return window.M5_VENTANA || null; })()`); args.push('--pre-eval', pe); }
      if (o.chrome) args.push('--chrome', String(o.chrome));
      if (o['muestreo-heap']) args.push('--muestreo-heap', path.join(dProc, `heap_${tag}.json`));
      const t0 = Date.now(), med = new Medidor(o.muestreo ? +o.muestreo : 1000), p = spawn(process.execPath, args, { cwd: RAIZ, windowsHide: true }); let txt = '', pid = null;
      med.iniciar();
      const leer = d => { txt += d; if (!pid) { const m = /^CHROME_PID (\d+)/m.exec(txt); if (m) med.raiz = pid = +m[1]; } };
      p.stdout.on('data', leer); p.stderr.on('data', leer);
      p.on('close', async code => { med.parar(); const fin = await esperarFin(pid, 30000);
        const m = /^EVAL (.*)/m.exec(txt), g = /GENERAR ([\d.]+) min/.exec(txt), caida = /PAGINA CAIDA[^\n]*/.exec(txt) || /TIEMPO AGOTADO[^\n]*/.exec(txt) || /NO SE PUDO ABRIR CHROME[^\n]*/.exec(txt);
        let r = null; try { r = m && JSON.parse(m[1]); } catch (e) { r = { error: 'EVAL ilegible: ' + e.message }; }
        fs.writeFileSync(path.join(dProc, `log_${tag}_${intento}.txt`), txt); fs.writeFileSync(path.join(dProc, `rss_${tag}_${intento}.json`), JSON.stringify(med.serie));
        const picoDe = (a, b) => med.serie.filter(q => q[0] >= a && q[0] < b).reduce((x, q) => Math.max(x, q[1]), 0);
        const picos = r && r.tKN5 ? { generar_MB: picoDe(0, r.tKN5), kn5_MB: picoDe(r.tKN5, Infinity) } : null;
        let error = code !== 0 ? `código ${code}${caida ? ' · ' + caida[0] : ''}` : !r ? 'sin resultado (EVAL)' : r.error || null;
        if (!error && k >= 0) { const f = path.join(dTrack, nombreSector(r.slug || slug, k)); if (fs.existsSync(f)) { r.kn5 = path.basename(f); r.bytes = fs.statSync(f).size; r.sha256 = sha256Archivo(f); if (o['borrar-kn5']) fs.unlinkSync(f); } else if (r.info && r.info.sectores && r.info.sectores.length) error = 'falta el .kn5 ' + path.basename(f); }
        if (!error && k < 0 && ext) { const f = path.join(dTrack, slug + '.kn5'); if (fs.existsSync(f)) { r.kn5 = path.basename(f); r.bytes = fs.statSync(f).size; r.sha256 = sha256Archivo(f); } else error = 'falta el .kn5 principal'; }
        if (!fin) error = (error ? error + ' · ' : '') + 'Chrome no terminó solo (se cerró a la fuerza)';
        res({ k, intento, code, error, min: +((Date.now() - t0) / 60000).toFixed(2), generar_min: g ? +g[1] : null, rss_pico_total_MB: Math.round(med.pico / 1024), rss_pico_proceso_MB: Math.round(med.picoProc / 1024), medidor: med.error, picos, r }); });
    });
  }
  async function conReintentos(k, ext) {
    for (let i = 0; i <= op.reintentos; i++) { const f = await correr(k, i + 1, ext);
      log(`${k < 0 ? 'principal' : 'sector ' + (k + 1)} · intento ${i + 1}: ${f.error ? 'FALLÓ (' + f.error + ')' : 'OK'} · ${f.min} min (generar ${f.generar_min} min) · pico ${f.rss_pico_proceso_MB} MB (proceso) / ${f.rss_pico_total_MB} MB (Chrome)` + (f.r && f.r.bytes ? ` · ${f.r.kn5} ${(f.r.bytes / 1e6).toFixed(1)} MB ${f.r.sha256.slice(0, 12)}` : '') + (f.medidor ? ' · medidor: ' + f.medidor : ''));
      if (!f.error) return f; }
    return null;
  }
  return (async () => {
    const filas = [], escribir = () => fs.writeFileSync(path.join(out, 'orquestador.json'), JSON.stringify({ firma, slug, opciones: op, filas }, null, 1));
    if (!op.completo) { for (const k of op.solo) { const f = await conReintentos(k, null); filas.push(f || { k, error: 'falló' }); escribir(); } return filas.every(f => !f.error) ? 0 : 1; }
    const estadoDe = tag => { const f = path.join(dEstado, tag + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
    // sector 1 primero (da la cantidad de sectores), después el resto; cada uno se salta si ya está hecho con esta firma
    let n = null, fallas = 0;
    for (let k = 0; n == null || k < n; k++) {
      const tag = 's' + String(k + 1).padStart(2, '0'), e = estadoDe(tag);
      if (reutilizable(e, firma, e && e.archivo ? path.join(dTrack, e.archivo) : null)) { log(`sector ${k + 1}: ya estaba hecho (misma firma) → se reutiliza ${e.archivo || '(sector sin piezas)'}`); filas.push(Object.assign({}, e.fila, { reutilizado: true })); if (n == null) n = e.fila.r.n; continue; }
      const f = await conReintentos(k, null);
      if (!f) { fallas++; filas.push({ k, error: 'falló después de ' + (op.reintentos + 1) + ' intentos' }); escribir(); if (n == null) { log('El sector 1 no se pudo generar: sin la cantidad de sectores no se sigue.'); return 1; } continue; }
      if (n == null) n = f.r.n;
      fs.writeFileSync(path.join(dEstado, tag + '.json'), JSON.stringify({ ok: true, firma, k, archivo: f.r.kn5 || null, bytes: f.r.bytes, sha256: f.r.sha256, fila: f }, null, 1));
      filas.push(f); escribir();
    }
    if (fallas) { log(`${fallas} sector(es) fallaron: volvé a correr el mismo comando (reanuda) o mirá ${dProc}/log_*.txt.`); return 1; }
    const sec = filas.filter(f => f.k >= 0 && f.r && f.r.info && f.r.info.sectores && f.r.info.sectores.length).sort((a, b) => a.k - b.k);
    const fPrev = path.join(dTrack, 'ui', 'preview.png'), previa = fs.existsSync(fPrev) || fs.existsSync(path.join(dTrack, 'ui', 'ida', 'preview.png'));
    const ext = { largo: op.largo, firma, previa, piezas: (filas.find(f => f.r && f.r.info) || {}).r.info.piezas, sectores: sec.map(f => f.r.info.sectores[0]), piezas_por_sector: Array.from({ length: n }, (_, k) => { const f = filas.find(x => x.k === k); return f && f.r && f.r.info ? f.r.info.piezas_por_sector[k] : null; }) };
    const texUsos = usosCompartidos(filas); if (texUsos.length) ext.texUsos = texUsos; // LAT-A T7: el principal escribe el ext_config.ini con todos
    // principal (y todo lo demás de la exportación) al final, con la lista de .kn5 de sector
    const ep = estadoDe('principal'), firmaP = firma + ':' + sha256(JSON.stringify(ext)).slice(0, 8);
    let fp = null;
    if (reutilizable(ep, firmaP, path.join(dTrack, slug + '.kn5'))) { log('principal: ya estaba hecho (misma firma y mismos sectores) → se reutiliza'); fp = Object.assign({}, ep.fila, { reutilizado: true }); }
    else { fp = await conReintentos(-1, ext); if (!fp) { filas.push({ k: -1, error: 'falló' }); escribir(); log('El principal no se pudo armar.'); return 1; }
      fs.writeFileSync(path.join(dEstado, 'principal.json'), JSON.stringify({ ok: true, firma: firmaP, k: -1, archivo: fp.r.kn5, bytes: fp.r.bytes, sha256: fp.r.sha256, fila: fp }, null, 1)); }
    filas.push(fp); escribir();
    // vista previa del sector 1: con layouts va en ui/<layout>/preview.png (como en la exportación normal, sin la de la raíz)
    if (fs.existsSync(fPrev) && fp.r.layouts) { const lays = fs.readdirSync(path.join(dTrack, 'ui')).filter(d => fs.statSync(path.join(dTrack, 'ui', d)).isDirectory());
      for (const d of lays) fs.copyFileSync(fPrev, path.join(dTrack, 'ui', d, 'preview.png')); if (lays.length) fs.unlinkSync(fPrev); }
    const todas = consistencia(filas), dif = todas.filter(d => !d.aviso);
    for (const d of todas.filter(d => d.aviso)) log('AVISO: mallas lejanas (horizonte) distintas en algún proceso de sector; van solo en el principal, no cambian los .kn5 de sector: ' + JSON.stringify(d.valores.map(v => v.procesos)));
    if (dif.length) { log('INCONSISTENCIA entre procesos (no se arma el ZIP): ' + JSON.stringify(dif).slice(0, 1500)); fs.writeFileSync(path.join(out, 'inconsistencias.json'), JSON.stringify(dif, null, 1)); if (!o.forzar) return 1; }
    else log(`Consistencia: los ${filas.length} procesos vieron las mismas claves de superficie, charcos (${fp.r.charcos ? fp.r.charcos.n : 0}), Biblioteca (${fp.r.bib ? fp.r.bib.fusionadas : 0} instancias) y plan (${n} sectores).`);
    const faltan = sec.map(f => f.r.kn5 || nombreSector(slug, f.k)).filter(x => !fs.existsSync(path.join(dTrack, x)));
    if (faltan.length) { log('Faltan .kn5 de sector en la carpeta: ' + faltan.join(', ')); return 1; }
    const tot = filas.filter(f => f.r && f.r.bytes).reduce((a, f) => a + f.r.bytes, 0);
    log(`Pista armada en ${dPista}: ${sec.length} .kn5 de sector + principal (${(tot / 1e9).toFixed(2)} GB de KN5). Tiempo de Chrome: ${filas.reduce((a, f) => a + (f.reutilizado ? 0 : f.min || 0), 0).toFixed(1)} min; pico máximo por proceso ${Math.max(...filas.map(f => f.rss_pico_proceso_MB || 0))} MB.`);
    // Python: ZIP / preflight / instalación (tools/pipeline/m5_empaquetar.py)
    const py = pythonCmd(o); if (!py) { log('No se encontró Python (python / python3 / py): la carpeta quedó armada; empaquetá/instalá con m5_empaquetar.py.'); return 1; }
    const pargs = [path.join(__dirname, 'm5_empaquetar.py'), '--carpeta', dPista, '--json', path.join(out, 'empaquetado.json')];
    if (op.zip) pargs.push('--zip', path.join(out, slug + '.zip'));
    if (!o['sin-preflight']) pargs.push('--preflight');
    if (o.instalar) pargs.push('--instalar', String(o.instalar), '--instalar-modo', String(o['instalar-modo'] || 'copiar'));
    log('Python: ' + [...py, ...pargs].map(a => /\s/.test(a) ? `"${a}"` : a).join(' '));
    const t0 = Date.now(), r = spawnSync(py[0], [...py.slice(1), ...pargs], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
    fs.writeFileSync(path.join(out, 'empaquetado.txt'), (r.stdout || '') + (r.stderr || ''));
    for (const L of String(r.stdout || '').split('\n').filter(l => /^(ZIP|PREFLIGHT|INSTALADA|ERROR|CARPETA)/.test(l))) log(L);
    log(`Empaquetado: código ${r.status} en ${((Date.now() - t0) / 60000).toFixed(1)} min${r.error ? ' · ' + r.error.message : ''}${r.status ? ' (detalle en empaquetado.txt)' : ''}`);
    return r.status === 0 ? 0 : 1;
  })();
}
if (require.main === module) {
  let pr; try { pr = main(); } catch (e) { console.error('ERROR: ' + e.message); process.exit(2); }
  pr.then(c => process.exit(c), e => { console.error(String(e && e.stack || e)); process.exit(1); });
}
module.exports = { leerArgs, resolverOpciones, resolverProyecto, firmaDe, reutilizable, consistencia, usosCompartidos, arbolMemoria, slugify, nombreSector, exprSector, exprPrincipal, PERFILES };
