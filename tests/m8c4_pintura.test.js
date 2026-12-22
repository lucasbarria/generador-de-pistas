// M8-C4 (21/12/2026): pintura de la zona del editor por FILAS con memoria por tira (M8C4_TIRAS), vista previa juntada por cuadro y
// reabrir sin el tramo anterior vivo. En Chrome headless con el index.html compilado (se saltea sin Chrome o sin compilar), proyecto
// SINTÉTICO de 0,8 km en la estepa al sur de Río Grande (tools/m8/fixtures.js; no es un camino real ni Parque Nacional), arquitectura 2.
// - Identidad píxel a píxel: después de cada edición del editor (lomo nuevo, dos cambios de altura del mismo lomo —el 2.º usa la
//   memoria—, ancho, superficie, cuneta, deshacer), cada tira rs_* (color del lienzo, máscara __raw y su lienzo, __east) es IGUAL
//   byte a byte a pintarla entera de cero (paint(k) sin parcial, la misma pintura que al generar).
// - La memoria se usa: en el 2.º cambio de altura, filas de la máscara con lo fijo reusado y filas de la grilla reusadas > 0.
// - Vista previa de arrastre: 50 pedidos en el mismo cuadro → una sola cinta.
// - Reabrir (Generar de nuevo): el resultado anterior no queda vivo (WeakRef después del GC) y el heap vivo no pasa el de la 1.ª generación + 25 %.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('M8C4_TIRAS') ? 'index.html sin compilar con M8-C4 (python3 build.py)' : false;

test('M8-C4: pintura por filas con memoria = pintura completa (píxel a píxel), vista previa por cuadro y reabrir sin el tramo viejo', { skip: salto, timeout: 1500000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.8 }); P.arquitectura = 2;
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 120)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor(); return true;`, 900000);
    // compara cada tira con pintarla entera de cero; deja todo como estaba
    await ev(`window.__cmp = async () => {
      const hex = async u8 => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map(x => x.toString(16).padStart(2, '0')).slice(0, 12).join('');
      const C = S.stripCtx, malas = []; let n = 0;
      for (let k = 0; k < C.strips.length; k++) { const st = C.strips[k], cv = TEX[st.name], mk = TEX['mk_' + st.name]; if (!cv || !mk) continue; n++;
        const a = { c: await hex(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data), m: await hex(mk.__raw), mi: await hex(mk.getContext('2d').getImageData(0, 0, mk.width, mk.height).data), e: cv.__east };
        const nv = document.createElement('canvas'); nv.width = STRIP_W; nv.height = STRIP_H; C.paint(k, nv); const mk2 = TEX['mk_' + st.name]; TEX['mk_' + st.name] = mk;
        const b = { c: await hex(nv.getContext('2d').getImageData(0, 0, nv.width, nv.height).data), m: await hex(mk2.__raw), mi: await hex(mk2.getContext('2d').getImageData(0, 0, mk2.width, mk2.height).data), e: nv.__east };
        if (a.c !== b.c || a.m !== b.m || a.mi !== b.mi || a.e !== b.e) malas.push({ k, a, b }); }
      return { n, malas }; }; return true;`);
    const filas = {};
    for (const op of ['lomoCrear', 'lomoAltura', 'lomoAltura', 'ancho', 'superficie', 'cuneta', 'deshacer']) {
      const r = await ev(`for (const k in M8C_PINT.stats) M8C_PINT.stats[k] = 0; await __M8.OPS[${JSON.stringify(op)}](); await __M8.quieto(); const st = { ...M8C_PINT.stats }; return { st, cmp: await __cmp() };`);
      assert.ok(r.cmp.n >= 8, `${op}: tiras comparadas ${r.cmp.n}`);
      assert.deepEqual(r.cmp.malas, [], `${op}: tiras distintas de la pintura completa`);
      (filas[op] = filas[op] || []).push(r.st);
    }
    const alt2 = filas.lomoAltura[1];
    assert.ok(alt2.tiras >= 1 && (alt2.filasEstaticas || 0) > 0, '2.º cambio de altura: no reusó lo fijo de la máscara ' + JSON.stringify(alt2));
    assert.ok((alt2.gridFilasReusadas || 0) > 0, '2.º cambio de altura: no reusó la grilla ' + JSON.stringify(alt2));
    // vista previa de arrastre: muchos pedidos en el mismo cuadro → una sola cinta
    const pz = await ev(`const D0 = ED.drag; let n = 0; const f = edPreviaZona; edPreviaZona = function () { n++; return false; };
      try { ED.drag = { e: { kind: 'width' } }; EDPZ.t = 0; for (let i = 0; i < 50; i++) edPreviaZonaPronto(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise(r => setTimeout(r, 50)); }
      finally { edPreviaZona = f; ED.drag = D0; } return n;`);
    assert.equal(pz, 1, 'pedidos de vista previa en un cuadro');
    // reabrir: el resultado anterior se suelta antes de generar de nuevo
    const h1 = await ev(`await __M8.OPS.guardar(); window.__W = new WeakRef(S.result.res); return Math.round(performance.memory.usedJSHeapSize / 1e6);`);
    // al empezar la generación nueva (rebuild) se pausa; desde acá se fuerza el GC por CDP (pila de la página vacía: un gc() llamado
    // desde JS puede ver referencias viejas en la pila, que V8 escanea de forma conservadora) y se mira si el resultado anterior vive
    await ev(`const rb = rebuild; rebuild = async function () { rebuild = rb; window.__enPausa = true; await new Promise(r => { window.__seguir = r; }); return rb.apply(this, arguments); };
      window.__reab = (async () => { const st = JSON.parse(__M8.guardado); await loadProject(st); await generate(); await __M8.quieto(); return true; })(); return true;`);
    for (let t = 0; t < 600; t++) { const r = await evaluar(B.S, 'window.__enPausa === true', 5000); if (r.ok && r.valor) break; await sleep(500); }
    await B.S('HeapProfiler.collectGarbage'); await sleep(300); await B.S('HeapProfiler.collectGarbage');
    const alGen = await ev(`return { vivo: !!__W.deref(), heap: Math.round(performance.memory.usedJSHeapSize / 1e6) };`);
    { await ev(`window.__vivoAlGenerar = ${alGen.vivo}; window.__heapAlGenerar = ${alGen.heap}; window.__seguir(); await window.__reab; return true;`, 900000); }
    await B.S('HeapProfiler.collectGarbage'); await sleep(500); await B.S('HeapProfiler.collectGarbage');
    const r2 = await ev(`return { vivoAlGenerar: window.__vivoAlGenerar, heapAlGenerar: window.__heapAlGenerar, viejo: !!__W.deref(), heap: Math.round(performance.memory.usedJSHeapSize / 1e6), mallas: S.result.meshes.length };`);
    assert.equal(r2.vivoAlGenerar, false, 'el resultado anterior sigue vivo al empezar a generar de nuevo');
    assert.equal(r2.viejo, false, 'el resultado anterior sigue vivo después de reabrir');
    assert.ok(r2.heap <= h1 * 1.25 + 60, `heap después de reabrir ${r2.heap} MB (antes ${h1} MB)`);
    assert.deepEqual(B.ev.excepciones, [], 'excepciones en la página');
    console.log('# filas', JSON.stringify(filas), '· heap', h1, '→ al generar', r2.heapAlGenerar, '→ final', r2.heap);
  } finally { await B.cerrar(); }
});
