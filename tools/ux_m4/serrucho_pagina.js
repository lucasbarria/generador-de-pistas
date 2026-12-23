// UX M4: serruchos en la PÁGINA real (Chrome headless), con los botones y números de la interfaz. Mide cada operación y comprueba la salida: crear, cambiar
// amplitud / separación / largo / lado, tocar, quitar y restaurar un automático, deshacer, guardar → abrir → regenerar y (--exportar) el KN5 del ZIP.
// Proyecto sintético (tools/ux_m4/fixture.js, curvas cerradas, estepa al sur de Río Grande). No es una prueba en Assetto Corsa.
// Uso: flock /tmp/chrome.lock node tools/ux_m4/serrucho_pagina.js --html index.html [--root carpeta-con-texturas] --km 3 --arq 2 [--exportar] [--gpu] [--corto] --out carpeta
//   --corto: no regenera al final. Tiempos: msCamino = desde el botón hasta que el camino nuevo está puesto; msTotal = hasta que terminó de pintar.
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp'), { proyecto } = require('./fixture');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(o.root || path.join(__dirname, '..', '..')), OUT = path.resolve(o.out || '.'), log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x), leer = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const ZIP = `(async () => { try { window.showSaveFilePicker = undefined; } catch (e) { console.warn(e); } EXPORT.hasFSAccess = () => false; edConfirm(); await __EB.quieto(); { const v = document.querySelector('#dl'); if (v) v.removeAttribute('href'); window.__lastZipBlob = null; } await window.runExportZip({ reuseCheckpoint: false }); const el = document.querySelector('#dl'), b = window.__lastZipBlob || await (await fetch(el.href)).blob();
  const z = await JSZip.loadAsync(b); window.__arch = {}; for (const nm of Object.keys(z.files)) if (!z.files[nm].dir && /\\.kn5$|surfaces\\.ini$/.test(nm)) window.__arch[nm] = await z.files[nm].async('base64'); return Object.entries(window.__arch).map(([k, v]) => [k, v.length]); })()`;
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const P = proyecto({ tipo: o.tipo || 'cerrado', km: +o.km || 1 }); if (!o.viejo) { P.patrones = 2; P.ladosIndep = 1; } if (+o.arq === 2) P.arquitectura = 2;
  const B = await abrir({ html: path.resolve(o.html), root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: +o.heap || 4096, log, gpu: o.gpu ? (o.gpu === true ? 'headless' : o.gpu) : null }), res = { html: o.html, km: +o.km || 1, arq: +o.arq || 1, pasos: [] };
  const ev = async (js, t = 3600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, t, B.ev.caidaP); if (!r.ok) throw new Error(r.error + ' en ' + js.slice(0, 140)); return r.valor; };
  const guardar = () => fs.writeFileSync(path.join(OUT, 'serrucho_pagina.json'), JSON.stringify(res, null, 1));
  // js: la operación; ok: función de la diferencia (d) con la foto anterior
  const paso = async (op, js, ok) => { const r = await ev(`window.__A = window.__B || window.__F0; __t.listo = null; const t = performance.now(), v = await (async () => { ${js} })(); __t.fin = null; await edRouteIdle(); const tot = performance.now() - t; await __S4.quieto(); edPanel(); window.__B = await __S4.foto(); const M = ED_M8C2.stats || {}; return { msCamino: __t.listo && +(__t.listo - t).toFixed(0), msTotal: +tot.toFixed(0), msPrevia: __t.pv && +__t.pv.toFixed(1), bloques: M.bloques, deBloques: M.total, modo: M.modo, v, d: __S4.dif(__A, __B) };`);
    const q = { op, ok: !!ok(r.d, r.v), ...r, d: { ...r.d, tex: r.d.tex.length } }; res.pasos.push(q); log(q.ok ? 'OK ' : 'MAL', op, JSON.stringify(q).slice(0, 700)); guardar(); return r; };
  const bajar = async dir => { const L = await ev('return await ' + ZIP); fs.mkdirSync(path.join(OUT, dir), { recursive: true }); for (const [nm, n] of L) { let s = ''; for (let i = 0; i < n; i += 6e6) s += await ev(`return window.__arch[${JSON.stringify(nm)}].slice(${i}, ${i + 6e6})`); fs.writeFileSync(path.join(OUT, dir, path.basename(nm)), Buffer.from(s, 'base64')); }
    // puntos de la malla física de la calzada adentro de cada serrucho: [x, y, altura con serrucho, altura sin las ediciones laterales]
    fs.writeFileSync(path.join(OUT, dir, 'eje.json'), JSON.stringify(await ev(`const r = S.result.res, pts = []; for (const e of S.edits.filter(e => e.kind === 'serr' && !e.off)) for (const m of S.result.meshes) { if (!m.road || !m.ds || m.stones || m.pvHide) continue; for (let v = 0; v < m.v.length; v++) { const [d, s] = m.ds[v]; if (d <= e.d0 || d >= e.d1) continue; const z = LATERAL.z1(e, d, s, 0.5 * r.W[Math.floor(m.ri[v])], 0, r.ejeMuerto(m.ri[v])); pts.push([m.v[v][0], m.v[v][1], m.v[v][2], m.v[v][2] - z]); } }
      return { C: r.C.map(p => [p[0], p[1]]), T: r.T.map(p => [p[0], p[1]]), dist: [...r.dist], W: [...r.W], serruchos: S.edits.filter(e => e.kind === 'serr'), puntos: pts };`))); await ev('window.__arch = null'); log('exportado', dir, JSON.stringify(L)); };
  const captura = async nm => { await sleep(1500); const r = await B.S('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(path.join(OUT, nm + '.jpg'), Buffer.from(r.data, 'base64')); };
  const otro = l => l === 'L' ? 'R' : 'L', soloCalzada = d => d.eje && d.terreno && d.resto, unLado = l => d => soloCalzada(d) && !d['camino_' + otro(l)] && !d.camino_eje && d['camino_' + l] > 0 && !d.tex.length;
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, leer('../estabilidad/driver_pagina.js'), 30000); await evaluar(B.S, `(() => { const module = { exports: {} }; ${leer('../ux_m2/lados.js')}\nwindow.__LD = module.exports; })()`, 30000); await evaluar(B.S, leer('pagina.js'), 30000);
    const gen = p => `const t = performance.now(); await loadProject(${p}); await generate(); const ms = performance.now() - t; await __EB.quieto(); $('#viewer').style.display = 'block'; await __EB.OPS.abrirEditor(); window.dispatchEvent(new Event('resize')); return { ms: Math.round(ms), largo: S.lastTotal, serruchos: serrLista().length };`;
    // --dos-veces (arquitectura 1): la primera generación de la página sale sin los huellones automáticos y la primera edición, cualquiera, los descubre a los
    // dos lados (ya pasaba: tools/ux_m2/lado_contrario.js). Generando dos veces se compara contra el estado estable.
    if (o['dos-veces']) await ev(gen(JSON.stringify(P)));
    res.generar = await ev(gen(JSON.stringify(P))); log('generar', JSON.stringify(res.generar));
    res.gpu = await ev('try { const g = PV.renderer.getContext(), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); } catch (e) { return null; }');
    await ev(`window.__t = {}; const f = window.liveRouteApply; window.liveRouteApply = function () { const r = f.apply(this, arguments); __t.listo = performance.now(); return r; }; const g = window.edPreviaAplicar; window.edPreviaAplicar = function () { const t = performance.now(), r = g.apply(this, arguments); __t.pv = performance.now() - t; return r; }; ED.rb.msUlt = 1e6; return 1;`);
    if (o.exportar) await bajar('antes'); await ev('window.__F0 = await __S4.foto(); return 1;');
    res.listaMs = await ev('const t = performance.now(); for (let i = 0; i < 10; i++) { SERRV.res = null; serrLista(); } return +((performance.now() - t) / 10).toFixed(1);');
    // lugar libre (sin automático) cerca del 40 %
    const libre = await ev(`const L = serrLista(), T = edR().total; for (let k = 0; k < T; k += 5) for (const d of [T * 0.4 + k, T * 0.4 - k]) if (d > 60 && d < T - 60 && !L.some(q => d + 27 > q.d0 && d - 27 < q.d1)) return d; return T * 0.4;`);
    const elegir = `__S4.tool('serr'); __S4.elegir(${libre}, -1);`;
    await paso('crear a la derecha', `${elegir} __S4.boton('button[data-lado="R"]'); __S4.boton('#vpMake');`, unLado('R'));
    const num = (k, v) => `edFocusEdit(__m); edPanel(); const i = __S4.q('input[data-k="${k}"]'); i.dispatchEvent(new Event('focus')); i.value = '${v}'; i.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 420));`;
    await ev('window.__m = S.edits[S.edits.length - 1]; return 1;');
    await paso('amplitud 3 cm', num('h', 0.03), unLado('R')); await paso('separación 2,5 m', num('onda', 2.5), unLado('R')); await paso('largo 80 m', num('largo', 80), unLado('R'));
    if (o.exportar) await bajar('despues'); await captura('serrucho_derecha'); await ev('window.__B = await __S4.foto(); return 1;');
    await paso('los dos lados', `edFocusEdit(__m); edPanel(); __S4.boton('button[data-lado=""]');`, d => soloCalzada(d) && d.camino_L > 0);
    await paso('eliminar', `edFocusEdit(__m); edPanel(); __S4.boton('#vpDel');`, () => true); await paso('deshacer (eliminar)', 'edUndo(false);', d => soloCalzada(d) && d.camino_L > 0);
    const aut = `__S4.tool('serr'); { const L = serrLista().filter(q => q.tipo !== 'manual' && q.a), q = L[Math.floor(L.length * 0.6)]; ED.elegido = ED.active = null; S.sel = { d0: q.d0, d1: q.d1 }; edPanel(); }`;
    if (await ev('return serrLista().some(q => q.a);')) {
      await ev('window.__F1 = __B; return 1;');
      await paso('automático: amplitud 3 cm', `${aut} const i = __S4.q('input[data-svk="h"]'); i.value = '0.03'; i.dispatchEvent(new Event('change'));`, soloCalzada); await paso('automático: solo a la izquierda', `edPanel(); __S4.boton('button[data-lado="L"]');`, d => soloCalzada(d) && d.camino_R > 0);
      await paso('automático de la izquierda: amplitud 1,5 cm', `edPanel(); const i = __S4.q('input[data-k="h"]'); i.value = '0.015'; i.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 420));`, unLado('L'));
      await paso('automático: eliminar', `edPanel(); __S4.boton('#vpDel');`, soloCalzada); await paso('automático: restaurar', `edPanel(); __S4.boton('[data-svr]');`, soloCalzada);
      const v = await ev('const d = __S4.dif(__F1, __B); return d;'); res.restaurado = v; res.pasos.push({ op: 'restaurado = como estaba', ok: v.igual }); log(v.igual ? 'OK ' : 'MAL', 'restaurado = como estaba', JSON.stringify(v));
      await paso('automático: eliminar otra vez', `${aut} __S4.boton('[data-sva="quitar"]');`, soloCalzada); }
    // referencia con la misma página: un lomo de un lado (UX M2)
    await paso('referencia: crear un lomo a la derecha', `__S4.tool('bump'); __S4.elegir(${libre} + 200, -1); __S4.boton('button[data-lado="R"]'); __S4.boton('#vpMake');`, unLado('R'));
    const st = await ev('return JSON.stringify(projectState())'); fs.writeFileSync(path.join(OUT, 'editado.pista.json'), st);
    if (!o.corto) { await ev('window.__V = __B; return 1;'); res.regenerar = await ev(gen(st)); const d = await ev('window.__B = await __S4.foto(); return __S4.dif(__V, __B);'), ed = await ev(`return JSON.stringify(projectState().edits) === ${JSON.stringify(JSON.stringify(JSON.parse(st).edits))};`); res.pasos.push({ op: 'guardar, abrir y regenerar', ok: ed && d.igual, d }); log('guardar, abrir y regenerar', ed, JSON.stringify(d), JSON.stringify(res.regenerar)); if (o.exportar) await bajar('regenerado'); }
    res.excepciones = B.ev.excepciones; res.ok = res.pasos.every(p => p.ok !== false) && !res.excepciones.length;
  } catch (e) { res.error = String(e.stack || e); log('ERROR', res.error); }
  guardar(); log(res.ok ? 'RESULTADO: bien' : 'RESULTADO: HAY FALLAS ' + JSON.stringify(res.excepciones || [])); await B.cerrar(); process.exit(res.ok ? 0 : 1);
})();
