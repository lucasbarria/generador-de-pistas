// REABRIR-40KM (22/12/2026): memoria VIVA (GC forzado) en los mismos puntos de la 1.ª generación y de cada reapertura EN LA MISMA PÁGINA.
// La página se frena (promesa pendiente, pila vacía) en cada punto y el GC se pide por CDP: un gc() llamado desde JS puede ver
// referencias viejas en la pila. Puntos: «abrir» (antes de loadProject), «elevación» (DEM.load), «generar» (rebuild, ya soltado el tramo
// anterior), «camino» (al terminar buildRouteAsync) y «fin». Anota qué objetos del tramo anterior siguen vivos (WeakRef).
// Uso: flock /tmp/chrome.lock node tools/m8c6/reabrir.js --html index.html [--root carpeta-con-texturas] --km 3 --arq 2 [--veces 2] [--boton]
//      [--ops abrirEditor,confirmarGuardar] [--como-km 40] [--heap-mb 4096] [--sin-pausas] [--instantanea h.heapsnapshot --en generar [--solo-foto: termina ahí]] --out r.json
//   --traza-gc archivo: líneas de --trace-gc de V8. --sin-guardia: sin el corte por memoria (solo para reproducir el ahogo).
//   --por-op: reabre con __EB.op('reabrir') de tools/estabilidad/driver_pagina.js, como bench_editor.
//   --driver archivo: otro driver de página (p. ej. el de una versión anterior). --pasos-camino: los tramos sin ceder el hilo de buildRouteAsync (> 60 ms).
//   --frenar-vista MS: cada malla que se agrega a la vista FUERA de generar tarda MS más: en un fixture corto, una vista previa rearmándose
//     dura lo que dura a 40 km (21 900 mallas contra 1 250 a 2 km).
//   --vaciar-viejo: antes de la instantánea borra las propiedades de los objetos del tramo viejo que sigan vivos y les deja una marca
//     (__MARCA_result, __MARCA_res…): la foto pesa poco y retenedores.js --marca __MARCA_res dice quién los tiene.
//   --tope-total-s N: termina sí o sí a los N s (2700).
//   --boton: la última vuelta es «Generar» otra vez (sin loadProject). --sin-pausas: solo tiempos y pico (para ver el ahogo con --heap-mb).
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp');
const { proyecto } = require('../estabilidad/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), HTML = path.resolve(o.html || path.join(ROOT, 'index.html'));
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x), MB = x => Math.round(x / 1e5) / 10;
const GANCHOS = `(() => { const Q = window.__R = { pausas: ${o['sin-pausas'] ? 'false' : 'true'}, en: null, seguir: null, viejos: null, pico: 0, etapas: [], t0: performance.now() };
  const alto = async et => { Q.etapas.push([et, Math.round(performance.now() - Q.t0)]); if (!Q.pausas) return; await new Promise(r => { Q.seguir = r; Q.en = et; }); };
  Q.alto = alto;
  const envolver = (obj, k, et, despues) => { const f = obj[k]; obj[k] = async function () { if (!despues) await alto(et); const r = await f.apply(this, arguments); if (despues) await alto(et); return r; }; };
  envolver(DEM, 'load', 'elevación'); { const f = rebuild; rebuild = async function () { await alto('generar'); return f.apply(this, arguments); }; } envolver(Core, 'buildRouteAsync', 'camino', true);
  if (${o['pasos-camino'] ? 'true' : 'false'}) { const f = Core.buildRouteAsync; Core.buildRouteAsync = function (ra, onY, ms) { let ant = 'inicio'; const L = Q.pasos = []; // tramos sincrónicos de la cuenta del camino: etiqueta de → a, ms y MB que subió la memoria
    return f.call(this, ra, onY, ms, g => { const t = performance.now(), u = performance.memory.usedJSHeapSize, r = g(), dt = performance.now() - t; if (dt > 60) L.push([ant + ' → ' + (r.done ? 'fin' : r.value), Math.round(dt), Math.round((performance.memory.usedJSHeapSize - u) / 1e6)]); ant = r.done ? 'fin' : r.value; return r; }); }; }
  setInterval(() => { const u = performance.memory.usedJSHeapSize; if (u > Q.pico) Q.pico = u; }, 100);
  Q.anotar = () => { const R = S.result, W = x => x && typeof x === 'object' ? new WeakRef(x) : null; Q.viejos = { result: W(R), res: W(R && R.res), ter: W(R && R.ter), base: W(S.base), live: W(S.live), cache: W(S.live && S.live.cache), stripCtx: W(S.stripCtx), meshes: ((R && R.meshes) || []).map(W), geo: (PV.group ? PV.group.children : []).map(c => W(c.geometry)) }; };
  Q.vivos = () => { const V = Q.viejos; if (!V) return null; const r = {}; for (const k in V) r[k] = Array.isArray(V[k]) ? V[k].filter(w => w && w.deref()).length + '/' + V[k].length : !!(V[k] && V[k].deref()); r.TEX = Object.keys(TEX).length; let raw = 0; for (const k in TEX) if (TEX[k] && TEX[k].__raw) raw += TEX[k].__raw.byteLength; r.rawMB = Math.round(raw / 1e6); return r; };
  return true; })()`;
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 2 }); if (+o.arq === 2) P.arquitectura = 2;
  const res = { html: HTML, km: +o.km || 2, arq: +o.arq || 1, heapMB: +o['heap-mb'] || 4096, vueltas: [], inicio: new Date().toISOString() };
  const guardar = () => { if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); };
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: res.heapMB, log, gpu: o.gpu ? 'headless' : null, jsExtra: o['traza-gc'] ? '--trace-gc' : '', salida: typeof o['traza-gc'] === 'string' ? o['traza-gc'] : null });
  // siempre termina: tope global propio, y si la página se cae los pedidos de CDP que quedaron sin respuesta (GC, instantánea) no esperan más.
  // (Una caída durante la instantánea dejaba el proceso vivo con el cerrojo de Chrome tomado.)
  const salir = async c => { guardar(); await Promise.race([B.cerrar().catch(e => log('cerrar:', e.message)), sleep(20000)]); process.exit(c); };
  setTimeout(() => { log('TOPE TOTAL'); res.error = 'tope total'; salir(3); }, (+o['tope-total-s'] || 2700) * 1000);
  { const S0 = B.S; B.S = (m, p) => Promise.race([S0(m, p), B.ev.caidaP.then(() => { throw new Error('la página se cayó (' + m + ')'); })]); }
  const ev = async (js, tope = 60000) => { const r = await evaluar(B.S, js, tope, B.ev.caidaP); if (!r.ok) throw new Error((r.error || (r.colgado ? 'tope' : 'caída')) + ' en ' + js.slice(0, 80)); return r.valor; };
  const vivo = async () => { for (let i = 0; i < 2; i++) { await Promise.race([B.S('HeapProfiler.collectGarbage'), sleep(90000)]); await sleep(200); } const h = await B.S('Runtime.getHeapUsage'); return { heapMB: MB(h.usedSize), abMB: MB(h.backingStorageSize || 0), totalMB: MB(h.usedSize + (h.backingStorageSize || 0)) }; };
  const foto = async file => { const fd = fs.openSync(file, 'w'), prev = B.ev.alEvento; B.ev.alEvento = m => { if (m.method === 'HeapProfiler.addHeapSnapshotChunk') fs.writeSync(fd, m.params.chunk); else if (prev) prev(m); };
    await B.S('HeapProfiler.enable'); await B.S('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false }); await sleep(2000); fs.closeSync(fd); B.ev.alEvento = prev; log('instantánea', file); };
  const vuelta = async (nom, js, conFoto) => { const v = { vuelta: nom, puntos: [] }; res.vueltas.push(v); const t0 = Date.now(); await ev('__R.pico = 0; __R.etapas.length = 0; __R.t0 = performance.now(); __R.anotar(); true');
    const mide = async et => { const p = { en: et, ...(await vivo()), viejos: await ev('__R.vivos()') }; v.puntos.push(p); log(nom, '·', et, JSON.stringify(p)); guardar(); if (conFoto && o.instantanea && et === (o.en || 'generar')) { if (o['vaciar-viejo']) log('viejo vaciado', JSON.stringify(await ev(`(() => { const V = __R.viejos, n = {}; for (const k of ['result', 'res', 'ter', 'base', 'cache']) { const x = V[k] && V[k].deref(); if (!x) continue; const ks = Object.keys(x); for (const q of ks) { try { delete x[q]; } catch (e) { n.err = String(e); } } x['__MARCA_' + k] = { marca: 1 }; n[k] = ks.length; } return n; })()`)), JSON.stringify(await vivo())); await foto(o.instantanea); if (o['solo-foto']) { res.fin = 'foto'; await salir(0); } } };
    if (!o['sin-pausas']) await mide('abrir');
    await ev(`window.__fin = null; (async () => { ${js}; await __EB.quieto(); })().then(() => { __fin = { ok: true }; }, e => { __fin = { error: String(e && e.message || e), memCorte: !!(e && e.memCorte) }; busy(false); }); true`);
    for (;;) { await sleep(300); const e = await evaluar(B.S, '({ en: __R.en, fin: __fin, pico: __R.pico })', 60000, B.ev.caidaP); if (e.caida) throw new Error('la página se cayó'); if (Date.now() - t0 > (+o['tope-s'] || 3600) * 1000) { v.tope = true; break; } if (!e.ok) continue;
      if (e.valor.en) { await mide(e.valor.en); await ev('__R.en = null; __R.seguir(); true'); continue; } if (e.valor.fin) { v.fin = e.valor.fin; v.picoMB = MB(e.valor.pico); break; } }
    v.ms = Date.now() - t0; const et = await evaluar(B.S, '__R.etapas.slice()', 30000); v.etapas = et.ok ? et.valor : null; if (o['pasos-camino']) { const q = await evaluar(B.S, '__R.pasos', 30000); v.pasosCamino = q.ok && q.valor ? q.valor.sort((x, y) => y[1] - x[1]).slice(0, 25) : null; log('tramos sincrónicos del camino', JSON.stringify(v.pasosCamino)); } if (!v.tope && !o['sin-pausas']) await mide('fin'); log(nom, v.tope ? 'NO TERMINÓ' : JSON.stringify(v.fin), v.ms + ' ms', 'pico', v.picoMB, JSON.stringify(v.etapas)); guardar(); return v; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(o.driver || path.join(__dirname, '..', 'estabilidad', 'driver_pagina.js'), 'utf8'), 30000);
    if (o['como-km']) await ev(`(() => { const f = perfilPeso; perfilPeso = (km, p, w) => f(${+o['como-km']}, p, w); return true; })()`);
    if (o['sin-guardia']) await ev('memGenCheck = memGenPaso = () => {}; true'); // solo para reproducir el ahogo con --heap-mb chico (en un fixture corto los ArrayBuffer fijos pesan de más en la cuenta del guardia)
    if (o['frenar-vista']) await ev(`(() => { const f = pvAdd; pvAdd = function (m) { if (!MEMGEN.activo) { const t = performance.now(); while (performance.now() - t < ${+o['frenar-vista']}); } return f.apply(this, arguments); }; return true; })()`);
    await ev(GANCHOS); await ev(`window.__P0 = ${JSON.stringify(JSON.stringify(P))}; true`);
    let v = await vuelta('primera', 'await loadProject(JSON.parse(__P0)); await generate()');
    const ops = o.ops === 'no' ? [] : String(o.ops || 'abrirEditor,confirmarGuardar').split(','), N = +o.veces || 1;
    for (let i = 1; i <= N && !v.tope && v.fin && v.fin.ok; i++) { for (const op of ops) { const r = await evaluar(B.S, `__EB.op(${JSON.stringify(op)})`, 900000, B.ev.caidaP); if (!r.ok) throw new Error(op + ': ' + (r.error || 'tope')); await evaluar(B.S, '__EB.estado(); __EB.vivos()', 60000); /* como bench_editor después de cada operación */ }
      const boton = o.boton && i === N; v = await vuelta(boton ? 'botón' : 'reabrir ' + i, boton ? 'await generate()' : o['por-op'] ? `await __EB.op('reabrir')` : `await loadProject(JSON.parse(__EB.guardado || __P0)); await generate()`, i === 1); }
  } catch (e) { res.error = String(e.stack || e); log('ERROR', res.error); }
  res.excepciones = B.ev.excepciones; res.fin = new Date().toISOString(); await salir(res.error ? 1 : 0);
})();
