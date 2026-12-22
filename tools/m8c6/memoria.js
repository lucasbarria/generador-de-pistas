// M8-C6 (21/12/2026): memoria de GENERAR por etapa y qué la retiene, en fixtures chicos (estepa al sur de Río Grande, nunca Parque Nacional).
// Abre la app en Chrome, genera el proyecto sintético de tools/estabilidad/fixtures.js y mide:
//  · durante la generación, cada 100 ms en la página: performance.memory.usedJSHeapSize (lo que mira el guardia de memoria de la pestaña,
//    que incluye los ArrayBuffer) y el máximo por etapa (etapa = el último texto de #prog / del registro);
//  · al terminar, con GC forzado (CDP): heap vivo, ArrayBuffers y el inventario de lo grande que queda (mallas, geometrías del visor,
//    texturas, memorias del editor);
//  · con --ablacion: suelta en orden cada estructura candidata (copia de la página, la corrida ya terminó) y vuelve a medir con GC:
//    la caída es lo que esa estructura retenía SOLA (lo compartido con lo que se suelta después aparece en lo último).
// Uso: flock /tmp/chrome.lock node tools/m8c6/memoria.js --html index.html [--root carpeta-con-texturas] --km 2 --arq 2 [--como-km 40] [--pack] [--vivo-cada 5] [--ablacion | --ablacion-campos] [--muestreo] [--rastrear-ab] [--raices] [--instantanea h.heapsnapshot [--instantanea-en 'vista previa' --instantanea-n 3]] --out m.json
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp');
const { proyecto } = require('../estabilidad/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), HTML = path.resolve(o.html || path.join(ROOT, 'index.html'));
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
const MB = x => Math.round(x / 1e5) / 10;
async function vivo(S) { // heap vivo tras GC (dos pasadas: la primera puede dejar cosas con finalizadores)
  for (let i = 0; i < 2; i++) await Promise.race([S('HeapProfiler.collectGarbage'), sleep(90000)]);
  const h = await S('Runtime.getHeapUsage');
  // pmMB: performance.memory.usedJSHeapSize después del GC (la medida del guardia de memoria; --vivo-cada usa la misma)
  let pm = null; try { const r = await S('Runtime.evaluate', { expression: 'performance.memory.usedJSHeapSize', returnByValue: true }); pm = r && r.result ? MB(r.result.value) : null; } catch (e) { pm = null; }
  return { heapMB: MB(h.usedSize), abMB: h.backingStorageSize != null ? MB(h.backingStorageSize) : null, totalMB: MB(h.usedSize + (h.backingStorageSize || 0)), pmMB: pm };
}
// inventario aproximado de lo grande que queda vivo después de generar (bytes de los buffers; las mallas de JS se estiman)
const INVENTARIO = `(() => {
  const r = {}, R = S.result || {}, M = R.meshes || [];
  let v = 0, f = 0, uv = 0, ex = 0, n = 0; const campos = {};
  for (const m of M) { n++; v += (m.v || []).length; f += (m.f || []).length; uv += (m.uv || []).length; for (const k of Object.keys(m)) { const x = m[k]; if (Array.isArray(x) || ArrayBuffer.isView(x)) campos[k] = (campos[k] || 0) + x.length; } }
  r.mallas = { n, vertices: v, caras: f, uv, campos };
  const cat = {}; for (const m of M) { const k = (m.route ? 'camino:' : m.terrain ? 'terreno:' : '') + (m.mat || '?'); const c = cat[k] || (cat[k] = [0, 0, 0]); c[0]++; c[1] += (m.v || []).length; c[2] += (m.f || []).length; }
  r.porMaterial = Object.entries(cat).sort((x, y) => y[1][1] - x[1][1]).slice(0, 30).map(([k, c]) => [k, ...c]);
  let g = 0, gb = 0; if (typeof PV !== 'undefined' && PV.group) PV.group.traverse(q => { if (q.geometry && q.geometry.attributes) { g++; for (const k in q.geometry.attributes) gb += q.geometry.attributes[k].array.byteLength; if (q.geometry.index) gb += q.geometry.index.array.byteLength; } });
  r.visor = { objetos: g, MB: Math.round(gb / 1e5) / 10 };
  const tx = {}; for (const k of Object.keys(TEX)) { const c = TEX[k]; if (!c) continue; const p = (/^[a-z]+_/.exec(k) || ['otras'])[0]; const t = tx[p] || (tx[p] = { n: 0, pxMB: 0, rawMB: 0, extraMB: 0 });
    t.n++; if (c.width) t.pxMB += c.width * c.height * 4 / 1e6; if (c.__raw) t.rawMB += c.__raw.byteLength / 1e6;
    for (const q of Object.keys(c)) { const z = c[q]; if (q !== '__raw' && z && typeof z === 'object') for (const w of Object.values(z)) if (w && w.byteLength) t.extraMB += w.byteLength / 1e6; } }
  for (const p in tx) for (const q of ['pxMB', 'rawMB', 'extraMB']) tx[p][q] = Math.round(tx[p][q] * 10) / 10; r.texturas = tx;
  r.tirasEditor = typeof M8C4_TIRAS !== 'undefined' ? M8C4_TIRAS.size : null;
  const res = R.res || {}; r.res = Object.fromEntries(Object.keys(res).filter(k => res[k] && (Array.isArray(res[k]) || ArrayBuffer.isView(res[k]))).map(k => [k, res[k].length]).sort((x, y) => y[1] - x[1]).slice(0, 25));
  r.live = S.live ? Object.keys(S.live) : null;
  r.cache = S.live && S.live.cache ? Object.fromEntries(Object.keys(S.live.cache).map(k => { const z = S.live.cache[k]; return [k, z && z.length != null ? z.length : z && z.size != null ? z.size : typeof z]; })) : null;
  return r; })()`;
// --raices: tamaño ESTIMADO de lo que cuelga de cada raíz (recorre el grafo de objetos desde la página con un conjunto de vistos común:
// cada raíz cuenta solo lo que las anteriores no alcanzaron). Arreglo 16 B + 4 B/elemento (8 B si tiene números no enteros), objeto
// 12 B + 4 B/propiedad, número suelto 12 B, texto 12 B + largo; arreglos tipados: su ArrayBuffer aparte. No entra en los cierres.
const RAICES = `(() => {
  const vistos = new Set(), out = [];
  const tam = (raiz, lim) => { let h = 0, ab = 0, n = 0; const pila = [raiz];
    while (pila.length) { const x = pila.pop(); if (x === null || typeof x !== 'object' && typeof x !== 'function') continue; if (vistos.has(x)) continue; vistos.add(x); n++;
      if (ArrayBuffer.isView(x)) { if (!vistos.has(x.buffer)) { vistos.add(x.buffer); ab += x.buffer.byteLength; } h += 40; continue; }
      if (x instanceof ArrayBuffer) { ab += x.byteLength; continue; }
      if (typeof x === 'function' || x === window) continue;
      if (x instanceof Node) { for (const k of Object.keys(x)) pila.push(x[k]); continue; } // lienzos: solo sus propiedades propias (__raw, __m8c…)
      if (Array.isArray(x)) { let dbl = false; for (let i = 0; i < x.length; i++) { const v = x[i]; if (typeof v === 'number') { if (!dbl && !Number.isInteger(v)) dbl = true; } else if (typeof v === 'string') h += 12 + v.length; else if (v && typeof v === 'object') pila.push(v); } h += 16 + (dbl ? 8 : 4) * x.length; continue; }
      if (x instanceof Map) { h += 16 + 12 * x.size; for (const [k, v] of x) { pila.push(k); pila.push(v); } continue; }
      if (x instanceof Set) { h += 16 + 8 * x.size; for (const v of x) pila.push(v); continue; }
      let ks; try { ks = Object.keys(x); } catch (e) { continue; } h += 12 + 4 * ks.length;
      for (const k of ks) { let v; try { v = x[k]; } catch (e) { continue; } if (typeof v === 'number') { if (!Number.isInteger(v)) h += 12; } else if (typeof v === 'string') h += 12 + v.length; else pila.push(v); }
      if (n > (lim || 5e7)) break; }
    return { heapMB: Math.round(h / 1e5) / 10, abMB: Math.round(ab / 1e5) / 10, objetos: n }; };
  const R = S.result || {};
  const L = [['S.result.meshes', () => R.meshes], ['S.result.res', () => R.res], ['S.result.ter', () => R.ter], ['S.result (resto)', () => R],
    ['S.live.cache.bandas', () => S.live && S.live.cache && S.live.cache.bandas], ['S.live.cache.relieve', () => S.live && S.live.cache && S.live.cache.relieve],
    ['S.live.cache.perfilSP', () => S.live && S.live.cache && S.live.cache.perfilSP], ['S.live.cache.geo', () => S.live && S.live.cache && S.live.cache.geo], ['S.live (resto)', () => S.live],
    ['S.stripCtx', () => S.stripCtx], ['M8C4_TIRAS', () => typeof M8C4_TIRAS !== 'undefined' ? M8C4_TIRAS : null], ['TEX', () => TEX], ['PV', () => typeof PV !== 'undefined' ? PV : null],
    ['ED', () => typeof ED !== 'undefined' ? ED : null], ['RGMASK', () => typeof RGMASK !== 'undefined' ? RGMASK : null], ['RELIEF', () => typeof RELIEF !== 'undefined' ? RELIEF : null],
    ['RODADAS', () => typeof RODADAS !== 'undefined' ? RODADAS : null], ['CURVAS', () => typeof CURVAS !== 'undefined' ? CURVAS : null], ['PVGRASS', () => typeof PVGRASS !== 'undefined' ? PVGRASS : null],
    ['DEM', () => typeof DEM !== 'undefined' ? DEM : null], ['S (resto)', () => S]];
  for (const [nom, f] of L) { let r; try { r = f(); } catch (e) { r = null; } out.push([nom, r ? tam(r) : null]); }
  return out; })()`;
// estructuras que se sueltan en orden con --ablacion (cada una: nombre, código)
const ABLACION = [
  ['M8C4_TIRAS (memoria de tiras del editor)', 'M8C4_TIRAS.clear()'],
  ['visor: geometrías THREE', 'while (PV.group.children.length) { const c = PV.group.children.pop(); if (c.geometry) c.geometry.dispose(); } PV.byMesh = new Map(); PV.terrain = []; if (typeof PVGRASS !== "undefined" && PVGRASS.clear) PVGRASS.clear(); if (PV.renderer) PV.renderer.renderLists.dispose();'],
  ['historial / deshacer', 'if (typeof ED !== "undefined") { for (const k of ["undo", "redo", "hist", "stack"]) if (Array.isArray(ED[k])) ED[k].length = 0; }'],
  ['S.stripCtx (pintor de tiras)', 'S.stripCtx = null'],
  ['S.live (núcleo incremental: caché, args)', 'S.live = null'],
  ['texturas de tiras rs_/mk_ (__raw, __m8c, lienzos)', 'for (const k of Object.keys(TEX)) if (/^(rs_|mk_)/.test(k)) { const c = TEX[k]; if (c) { c.__raw = null; c.__m8c = null; c.width = c.height = 1; } delete TEX[k]; }'],
  ['texturas de costados sb_', 'for (const k of Object.keys(TEX)) if (/^sb_/.test(k)) { const c = TEX[k]; if (c) { c.__raw = null; c.width = c.height = 1; } delete TEX[k]; }'],
  ['funciones de S.result.res (contexto del núcleo: taludAt, meshH, ctxAt…)', 'if (S.result && S.result.res) { const r = S.result.res; for (const k of Object.keys(r)) if (typeof r[k] === "function") delete r[k]; }'],
  ['S.result.res (eje y perfiles)', 'if (S.result) S.result.res = null'],
  ['S.result.ter (terreno)', 'if (S.result) S.result.ter = null'],
  ['S.result.meshes (mallas de exportación)', 'if (S.result) S.result.meshes = []'],
  ['S.result entero', 'S.result = null'],
];
// --ablacion-campos: en vez de soltar estructuras, se sacan en orden el visor, los bytes de las máscaras y, de TODAS las mallas (las de
// S.result.meshes y las de cualquier otra lista que las comparta: es el mismo objeto), cada campo por separado: lo que baja es lo que
// ocupa ese campo (cuánto pesa cada cosa por km, comparando dos largos)
const ABLACION_CAMPOS = [
  ['visor: geometrías THREE', ABLACION[1][1]],
  ['máscaras del camino mk_ (lienzos, __raw) y materiales del visor', 'for (const k of Object.keys(TEX)) if (/^mk_/.test(k)) { if (TEX[k]) TEX[k].__raw = null; delete TEX[k]; } PV.mats = {};'],
  ['S.stripCtx', 'S.stripCtx = null'],
  ['mallas: uv', 'for (const m of S.result.meshes) m.uv = null'],
  ['mallas: f (caras)', 'for (const m of S.result.meshes) m.f = null'],
  ['mallas: v (vértices)', 'for (const m of S.result.meshes) m.v = null'],
  ['mallas: n (normales)', 'for (const m of S.result.meshes) m.n = null'],
  ['mallas: ri, rs, ds', 'for (const m of S.result.meshes) { m.ri = m.rs = m.ds = null; }'],
  ['mallas: resto de campos', 'for (const m of S.result.meshes) for (const k of Object.keys(m)) if (!["name", "mat"].includes(k)) m[k] = null'],
  ['S.result.res + S.live', 'S.result.res = null; S.live = null'],
  ['TEX (lienzos y bytes)', 'for (const k of Object.keys(TEX)) { const c = TEX[k]; if (c) { c.__raw = null; c.__m8c = null; if (c.width) c.width = c.height = 1; } delete TEX[k]; }'],
];
const RASTREO_AB = `(() => { const V = window.__AB = { vivos: new Map(), n: 0 }; let id = 0;
  const FR = new FinalizationRegistry(k => V.vivos.delete(k));
  const pila = () => { const s = (new Error().stack || '').split('\\n').slice(4, 7).map(l => (/at (\\S+)/.exec(l) || [0, '?'])[1] + (/:(\\d+):\\d+\\)?$/.exec(l) || [0, ''])[1].replace(/^/, ':')); return s.join(' < '); };
  const anota = (x, buf) => { if (!buf || buf.byteLength < 65536) return; const k = ++id; V.vivos.set(k, [buf.byteLength, pila()]); FR.register(buf, k); V.n++; };
  for (const nom of ['Float32Array', 'Float64Array', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Int8Array']) {
    const T = window[nom]; window[nom] = new Proxy(T, { construct(t, args, nt) { const r = Reflect.construct(t, args, nt === window[nom] ? t : nt); if (!(args[0] instanceof ArrayBuffer)) anota(r, r.buffer); return r; } }); }
  { const T = ArrayBuffer; window.ArrayBuffer = new Proxy(T, { construct(t, args, nt) { const r = Reflect.construct(t, args, nt === window.ArrayBuffer ? t : nt); anota(r, r); return r; } }); }
  for (const P of [CanvasRenderingContext2D.prototype, typeof OffscreenCanvasRenderingContext2D !== 'undefined' ? OffscreenCanvasRenderingContext2D.prototype : null]) if (P) for (const f of ['getImageData', 'createImageData']) { const g = P[f]; P[f] = function () { const r = g.apply(this, arguments); anota(r, r.data.buffer); return r; }; }
  V.resumen = () => { const m = new Map(); let t = 0; for (const [b, k] of V.vivos.values()) { m.set(k, (m.get(k) || 0) + b); t += b; } return { totalMB: Math.round(t / 1e5) / 10, top: [...m].sort((x, y) => y[1] - x[1]).slice(0, 40).map(([k, b]) => [Math.round(b / 1e5) / 10, k]) }; };
})();`;
async function fotoCon(B, file) { // foto del heap (HeapProfiler) a disco, por trozos
  const fd = fs.openSync(file, 'w'); let n = 0; const prev = B.ev.alEvento;
  B.ev.alEvento = m => { if (m.method === 'HeapProfiler.addHeapSnapshotChunk') { fs.writeSync(fd, m.params.chunk); n += m.params.chunk.length; } else if (prev) prev(m); };
  await B.S('HeapProfiler.enable'); await B.S('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false }); await sleep(2000);
  fs.closeSync(fd); B.ev.alEvento = prev; log('instantánea', file, Math.round(n / 1e6), 'MB'); }
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 2 }); if (+o.arq === 2) P.arquitectura = 2;
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: +o['heap-mb'] || 4096, log, gpu: o.gpu ? 'headless' : null });
  const foto = file => fotoCon(B, file);
  const res = { html: HTML, km: +o.km || 2, arq: +o.arq || 1, inicio: new Date().toISOString() };
  const guardar = () => { if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); };
  try {
    // --rastrear-ab: registra quién crea cada ArrayBuffer grande (≥ 64 KB: constructores de arreglos tipados y getImageData/createImageData)
    // y, con FinalizationRegistry, cuáles siguen vivos; al final se suman por pila (3 funciones). Se instala antes del código de la página.
    if (o['rastrear-ab']) { await B.S('Page.addScriptToEvaluateOnNewDocument', { source: RASTREO_AB }); await B.S('Page.reload', {}); await sleep(3000); }
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(__dirname, '..', 'estabilidad', 'driver_pagina.js'), 'utf8'), 30000);
    // --pack: pack de texturas sintético prendido (como la app con pack obligatorio): terreno por sectores y sideToTerrain
    if (o.pack) { const r = await evaluar(B.S, require('./pack_sintetico.js'), 30000); if (!r.ok) throw new Error('pack: ' + r.error); res.pack = true; }
    res.base = await vivo(B.S); log('base', JSON.stringify(res.base));
    // muestreo en la página: etapa actual (texto de #prog o del registro, sin números) y máximo de usedJSHeapSize por etapa
    await evaluar(B.S, `(() => { const E = window.__M6 = { etapa: 'inicio', por: {}, serie: [], t0: performance.now(), orden: [] };
      const norm = t => String(t).replace(/\\d+([.,]\\d+)?/g, '#').slice(0, 60);
      const pon = t => { const k = norm(t); if (!k.trim()) return; E.etapa = k; if (!E.por[k]) { E.por[k] = { max: 0, ms0: Math.round(performance.now() - E.t0) }; E.orden.push(k); } };
      if (typeof log === 'function' && !log.__m6) { const f = log; log = function (m) { try { pon(m); } catch (e) { console.warn(e); } return f.apply(this, arguments); }; log.__m6 = 1; }
      const pr = document.getElementById('prog'); if (pr) new MutationObserver(() => pon(pr.textContent)).observe(pr, { childList: true, characterData: true, subtree: true });
      let ult = 0; E.tm = setInterval(() => { const u = performance.memory.usedJSHeapSize, e = E.por[E.etapa]; if (e && u > e.max) e.max = u; const t = performance.now() - E.t0; if (t - ult > 2000) { ult = t; E.serie.push([Math.round(t / 1000), Math.round(u / 1e6)]); } }, 100); return true; })()`, 15000);
    // --como-km N: el perfil de peso (perfilPeso: densidad de piedras y matas 3D, bandas de los costados) se elige como si el tramo
    // midiera N km (p. ej. 40): así 3–6 km miden la memoria POR KM de un tramo de N km (arriba de 10 km la densidad baja con el largo)
    // --vivo-cada S: memoria VIVA durante la generación (lo que el guardia no puede soltar): en los chequeos del guardia (memGenCheck al
    // cerrar cada etapa, memGenPaso adentro, como mucho uno cada S segundos) se fuerza un GC (gc() de --expose-gc) y se anota
    // usedJSHeapSize; queda el máximo por etapa del guardia. Agrega tiempo (un GC por chequeo): no comparar tiempos con esta opción.
    if (o['vivo-cada']) { const r = await evaluar(B.S, `(() => { const V = window.__VIVO = { por: {}, orden: [], n: 0, ult: -1e9 }, cada = ${+o['vivo-cada'] * 1000};
      const mide = (et, forzar) => { const t = performance.now(); if (!forzar && t - V.ult < cada) return; gc(); V.ult = performance.now(); V.n++; const u = performance.memory.usedJSHeapSize, k = String(et || '?');
        const e = V.por[k] || (V.por[k] = (V.orden.push(k), { max: 0, n: 0 })); e.n++; if (u > e.max) e.max = u; };
      const c = memGenCheck, p = memGenPaso; memGenCheck = function (et) { mide('fin de ' + et, true); return c.apply(this, arguments); };
      memGenPaso = function (et) { if (MEMGEN.activo) mide(et, false); return p.apply(this, arguments); }; return typeof gc; })()`, 15000); if (!r.ok || r.valor !== 'function') throw new Error('vivo-cada: ' + (r.error || r.valor)); }
    if (o['como-km']) { const r = await evaluar(B.S, `(() => { const f = perfilPeso; perfilPeso = (km, p, w) => f(${+o['como-km']}, p, w); return typeof perfilPeso; })()`, 15000); if (!r.ok) throw new Error('como-km: ' + r.error); res.comoKm = +o['como-km']; }
    // --muestreo: perfil de asignaciones por muestreo (HeapProfiler.startSampling): al final, de lo que sigue VIVO, qué función lo asignó
    if (o.muestreo) { await B.S('HeapProfiler.enable'); await B.S('HeapProfiler.startSampling', { samplingInterval: 65536 }); }
    // --instantanea-en ETAPA [--instantanea-n K]: la foto se toma DURANTE la generación, en la K-ésima llamada de memGenPaso(ETAPA) (p. ej.
    // «vista previa»): la página se frena en un `debugger` (Debugger.paused), se toma la foto y sigue.
    if (o['instantanea-en'] && o.instantanea) { await B.S('Debugger.enable'); const K = +o['instantanea-n'] || 1;
      const r = await evaluar(B.S, `(() => { let n = 0; const p = memGenPaso; memGenPaso = function (et) { if (et === ${JSON.stringify(o['instantanea-en'])} && ++n === ${K}) { gc(); debugger; } return p.apply(this, arguments); }; return true; })()`, 15000);
      if (!r.ok) throw new Error('instantanea-en: ' + r.error);
      const prev = B.ev.alEvento; B.ev.alEvento = m => { if (prev) prev(m); if (m.method === 'Debugger.paused') (async () => { log('pausa en', o['instantanea-en'], '#' + K); await foto(o.instantanea); await B.S('Debugger.resume'); await B.S('Debugger.disable'); })().catch(e => log('foto en pausa', e)); }; }
    const g = await evaluar(B.S, `(async()=>{const t=performance.now(); await loadProject(${JSON.stringify(P)}); await generate(); await __EB.quieto(); return Math.round(performance.now()-t);})()`, (+o['tope-s'] || 3600) * 1000, B.ev.caidaP);
    if (!g.ok) throw new Error('generar: ' + (g.error || (g.colgado ? 'tope' : 'caída')));
    res.generarMs = g.valor; log('generar', g.valor, 'ms');
    const e = await evaluar(B.S, `(() => { const E = window.__M6; clearInterval(E.tm); let pico = 0; const et = E.orden.map(k => { const x = E.por[k]; pico = Math.max(pico, x.max); return [k, x.ms0, Math.round(x.max / 1e6)]; }); return { etapas: et, picoMB: Math.round(pico / 1e6), serie: E.serie }; })()`, 30000);
    Object.assign(res, e.valor); log('pico usedJSHeapSize', res.picoMB, 'MB');
    if (o['vivo-cada']) { const r = await evaluar(B.S, `(() => { const V = window.__VIVO; let max = 0; const et = V.orden.map(k => { max = Math.max(max, V.por[k].max); return [k, V.por[k].n, Math.round(V.por[k].max / 1e6)]; }); return { etapas: et, maxMB: Math.round(max / 1e6), gcs: V.n }; })()`, 30000);
      res.vivoEtapas = r.ok ? r.valor : { error: r.error }; log('vivo por etapa (GC forzado)', JSON.stringify(res.vivoEtapas)); }
    res.vivo = await vivo(B.S); log('vivo tras GC', JSON.stringify(res.vivo));
    if (o['rastrear-ab']) { const r = await evaluar(B.S, 'window.__AB ? window.__AB.resumen() : null', 60000); res.abVivos = r.ok ? r.valor : { error: r.error }; log('AB vivos rastreados', JSON.stringify(res.abVivos).slice(0, 1200)); }
    if (o.raices) { const r = await evaluar(B.S, RAICES, 300000); res.raices = r.ok ? r.valor : { error: r.error }; log('raíces', JSON.stringify(res.raices).slice(0, 2500)); }
    const inv = await evaluar(B.S, INVENTARIO, 60000); res.inventario = inv.ok ? inv.valor : { error: inv.error }; log('inventario', JSON.stringify(res.inventario).slice(0, 1500));
    if (o.muestreo) { const { profile: pf } = await B.S('HeapProfiler.getSamplingProfile'); await B.S('HeapProfiler.stopSampling');
      // tamaño vivo por función que asignó (propio) y por la función de entrada de la pila (inclusivo: la primera de ENTRADAS subiendo)
      const propio = new Map(), incl = new Map(); const ENTRADAS = (o.entradas || 'rebuildGen,showPreview,pvAdd,buildRoadStrips,paintSideBandsAsync,buildRouteAsync,buildTerrain,paintTerrain,generate,loadProject').split(',');
      const rec = (n, pila) => { const f = n.callFrame, k = `${f.functionName || '(anónima)'} @${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; const p2 = pila.concat(k);
        if (n.selfSize) { propio.set(k, (propio.get(k) || 0) + n.selfSize); const cad = p2.filter(x => ENTRADAS.includes(x.split(' @')[0])).slice(-2).map(x => x.split(' @')[0]).join(' > ') + ' · ' + p2.slice(-3).map(x => x.split(' @')[0]).join(' > '); incl.set(cad, (incl.get(cad) || 0) + n.selfSize); }
        for (const c of n.children || []) rec(c, p2); };
      rec(pf.head, []); const top = (M, n) => [...M].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => [k, MB(v)]);
      res.muestreo = { propio: top(propio, 40), porCamino: top(incl, 60) }; log('muestreo (propio)', JSON.stringify(res.muestreo.propio.slice(0, 15))); }
    guardar();
    if (o.instantanea && !o['instantanea-en']) await foto(o.instantanea); // --instantanea archivo.heapsnapshot: foto del heap vivo al terminar
    if (o.ablacion || o['ablacion-campos']) { res.ablacion = []; let prev = res.vivo;
      for (const [nom, js] of o['ablacion-campos'] ? ABLACION_CAMPOS : ABLACION) { const r = await evaluar(B.S, `(() => { ${js}; return true; })()`, 60000); const m = await vivo(B.S);
        const x = { nom, ok: r.ok, error: r.error, heapMB: m.heapMB, abMB: m.abMB, liberaMB: Math.round((prev.totalMB - m.totalMB) * 10) / 10, liberaHeapMB: Math.round((prev.heapMB - m.heapMB) * 10) / 10, liberaABMB: Math.round((prev.abMB - m.abMB) * 10) / 10 };
        res.ablacion.push(x); prev = m; log('suelta', nom, '→', x.liberaMB, 'MB (heap', x.liberaHeapMB, '· AB', x.liberaABMB, ')', r.ok ? '' : r.error); guardar(); } }
    res.excepciones = B.ev.excepciones;
  } catch (err) { res.error = String(err.stack || err); log('ERROR', res.error); }
  guardar(); await B.cerrar(); process.exit(res.error ? 1 : 0);
})();
