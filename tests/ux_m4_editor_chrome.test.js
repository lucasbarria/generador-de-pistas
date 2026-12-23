// UX M4 (22/12/2026): serruchos en la página real (Chrome headless, index.html compilado; se saltea sin Chrome o sin compilar). Proyecto SINTÉTICO
// de 0,8 km con curvas (tools/ux_m4/fixture.js), arquitectura 2, modo «tramo lento». Todo con los botones y números de la interfaz: crear, tocar,
// quitar y restaurar un automático, un lado, vista previa, historial, guardar, reabrir y regenerar.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('G.SERRUCHO = API') ? 'index.html sin compilar con UX M4 (python3 build.py)' : false;

test('UX M4: serruchos a mano y automáticos con la interfaz: un lado, vista previa, historial, restaurar y proyecto', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js'), { proyecto } = require('../tools/ux_m4/fixture.js');
  const P = proyecto({ tipo: 'cerrado', km: 0.8 }); P.arquitectura = 2; P.ladosIndep = 1;
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    await evaluar(B.S, `(() => { const module = { exports: {} }; ${fs.readFileSync(path.join(ROOT, 'tools/ux_m2/lados.js'), 'utf8')}\nwindow.__LD = module.exports; })()`, 30000);
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/ux_m4/pagina.js'), 'utf8'), 30000);
    await ev(`await loadProject(${JSON.stringify(P)}); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor(); ED.rb.msUlt = 1e6; window.__F0 = await __S4.foto(); return true;`, 900000);

    // 1) la herramienta lista los automáticos; ◀ ▶ los recorre; no crea nada
    const li = await ev(`__S4.tool('serr'); __S4.elegir(5); const L = serrLista(), n0 = S.edits.length; __S4.boton('[data-svn="1"]'); edPanel(); const s = { ...S.sel }; return { n: L.length, tipos: [...new Set(L.map(q => q.tipo))], h: L.map(q => q.h), sel: L.some(q => q.d0 === s.d0 && q.d1 === s.d1), n0, n1: S.edits.length, campos: [...document.querySelectorAll('#vpParams input[data-svk]')].map(i => i.dataset.svk), quitar: !!__S4.q('[data-sva="quitar"]'), crear: !!__S4.q('#vpMake') };`);
    assert.ok(li.n >= 2, JSON.stringify(li)); assert.deepEqual(li.tipos, ['auto']); assert.ok(li.sel && li.quitar && li.crear && li.n1 === li.n0); assert.deepEqual(li.campos, ['h', 'onda', 'largo', 'ramp', 'd0', 'd1']); assert.ok(li.h.every(h => h >= 0.0005 && h < 0.06));

    // 2) quitar y restaurar un automático: exacto; un comando cada uno
    const qu = await ev(`const u0 = ED.undo.length; __S4.boton('[data-sva="quitar"]'); await __S4.quieto(); const A = await __S4.foto(), d1 = __S4.dif(__F0, A), u1 = ED.undo.length, e = { ...S.edits[S.edits.length - 1] }, modo = ED_M8C2.stats.modo, bl = ED_M8C2.stats.bloques; edPanel(); const sinCampos = !__S4.q('input[data-k]') && !__S4.q('#vpDel'); __S4.boton('[data-svr]'); await __S4.quieto(); const C = await __S4.foto();
      edUndo(false); await __S4.quieto(); const D = await __S4.foto(); edUndo(false); await __S4.quieto(); const E = await __S4.foto(); return { d1, u: [u1 - u0, ED.redo.length], e, modo, bl, sinCampos, rest: __S4.dif(__F0, C), des: __S4.dif(A, D), des2: __S4.dif(__F0, E) };`);
    assert.ok(qu.e.off && qu.e.auto === 'f' && qu.sinCampos, JSON.stringify(qu)); assert.deepEqual(qu.u, [1, 2]); assert.equal(qu.modo, 'rango'); assert.ok(qu.d1.camino_L > 0 && qu.d1.camino_R > 0 && qu.d1.eje && qu.d1.terreno, JSON.stringify(qu.d1));
    assert.ok(qu.rest.igual, 'restaurar: ' + JSON.stringify(qu.rest)); assert.ok(qu.des.igual, 'deshacer 1: ' + JSON.stringify(qu.des)); assert.ok(qu.des2.igual, 'deshacer 2: ' + JSON.stringify(qu.des2));

    // 3) tocar un automático: amplitud (un comando, queda elegido), después solo a la izquierda; desde ahí la derecha no se mueve
    const au = await ev(`__S4.tool('serr'); __S4.elegir(5); __S4.boton('[data-svn="1"]'); edPanel(); const u0 = ED.undo.length; await __S4.num('h', 0.03); const e = window.__a = ED.elegido, u1 = ED.undo.length, o = __S4.onda(e); __S4.boton('button[data-lado="L"]'); await __S4.quieto(); edPanel(); const A = await __S4.foto(true); await __S4.num('onda', 2.4); await __S4.num('h', 0.04); const B = await __S4.foto(true); return { e: { ...e }, u: u1 - u0, o, d: __S4.dif(A, B), o2: __S4.onda(e), txt: editTxtPlano(e) };`);
    assert.ok(au.e.auto === 'f' && au.e.lado === 'L' && au.u === 1, JSON.stringify(au)); assert.ok(au.o.max > 0.024 && au.o.max <= 0.0301 && au.o.n > 100); assert.ok(au.o2.max > 0.032); assert.equal(au.d.camino_R, 0); assert.equal(au.d.camino_eje, 0); assert.ok(au.d.camino_L > 0 && au.d.eje && au.d.terreno && au.d.resto, JSON.stringify(au.d));

    // 4) crear uno a mano solo a la derecha: la izquierda, el eje, el terreno, las texturas y lo demás no cambian; vista previa = fórmula, sin tocar el otro lado
    const cr = await ev(`__S4.tool('serr'); const r = edR(), L = serrLista().filter(q => q.tipo !== 'off'); let d = 60; for (; d < r.total - 60; d += 5) if (!L.some(q => d + 27 > q.d0 && d - 27 < q.d1)) break; window.__A = await __S4.foto(); __S4.elegir(d, -1); __S4.boton('button[data-lado="R"]'); const n0 = S.edits.length, u0 = ED.undo.length; __S4.boton('#vpMake'); await __S4.quieto(); edPanel(); const e = window.__m = S.edits[S.edits.length - 1], B = await __S4.foto();
      ED.rb.msUlt = 1e6; const pos = new Map(); for (const m of S.result.meshes) if (m.route && m.ri) pos.set(m, m.v.map(v => v[2])); const e0 = { ...e }, i = __S4.q('input[data-k="h"]'); i.value = '0.035'; i.dispatchEvent(new Event('input')); const previa = !!EDPV.mallas, rr = edR(), lp = (A, i, u) => A[i] * (1 - u) + A[Math.min(rr.n - 1, i + 1)] * u; let n = 0, otro = 0, err = 0;
      for (const [m, z0] of pos) for (let v = 0; v < m.v.length; v++) { const dz = m.v[v][2] - z0[v]; if (!dz) continue; n++; if (m.rs[v] >= 0) otro++; const i = Math.floor(m.ri[v]), u = m.ri[v] - i, q = [lp(rr.dist, i, u), m.rs[v], lp(rr.W, i, u) / 2, lp(rr.K, i, u), rr.ejeMuerto(m.ri[v])]; err = Math.max(err, Math.abs(dz - LATERAL.z1(e, ...q) + LATERAL.z1(e0, ...q))); }
      const msPrevia = EDPV.ms; await __S4.quieto(); const C = await __S4.foto(true); return { libre: d, e: { ...e }, n: S.edits.length - n0, u: ED.undo.length - u0, d: __S4.dif(__A, B), previa, nv: n, otro, err, msPrevia, d2: __S4.dif({ ...B, T: {} }, C) };`);
    assert.equal(cr.n, 1); assert.equal(cr.u, 2); assert.equal(cr.e.lado, 'R'); for (const d of [cr.d, cr.d2]) assert.ok(d.camino_L === 0 && d.camino_eje === 0 && d.camino_R > 0 && d.eje && d.terreno && d.resto && !d.tex.length, JSON.stringify(d));
    assert.ok(cr.previa && cr.nv > 50, JSON.stringify(cr)); assert.equal(cr.otro, 0); assert.ok(cr.err < 1e-9, 'vista previa = fórmula: ' + cr.err);

    // 5) largo, manijas (un arrastre = un comando), eliminar el automático tocado (lo saca), deshacer y rehacer todo
    const hi = await ev(`edFocusEdit(__m); edPanel(); await __S4.num('largo', 30); const L1 = __m.d1 - __m.d0; edRefresh(); const g = ED.gz.find(q => q.type === 'up'), u0 = ED.undo.length; if (!edStartDrag(g, '3d')) throw new Error('no arrancó'); for (let k = 1; k <= 5; k++) edApplyDrag(-0.02 * k, false); edEndDrag(); await __S4.quieto(); const u1 = ED.undo.length, h1 = __m.h; edFocusEdit(__a); edPanel(); __S4.boton('#vpDel'); await __S4.quieto(); const off = __a.off === true && S.edits.includes(__a), Z = await __S4.foto();
      let k = 0; while (ED.undo.length) { edUndo(false); k++; } await __S4.quieto(); const N = await __S4.foto(), ed0 = S.edits.filter(e => e.kind === 'serr').length; for (let i = 0; i < k; i++) edUndo(true); await __S4.quieto(); const M = await __S4.foto(); return { L1, u: u1 - u0, h1, off, k, ed0, nada: __S4.dif(__F0, N), todo: __S4.dif(Z, M) };`);
    assert.ok(Math.abs(hi.L1 - 30) < 1e-6); assert.equal(hi.u, 1); assert.ok(Math.abs(hi.h1 - 0.025) < 1e-9, 'manija: ' + hi.h1); assert.ok(hi.off && hi.ed0 === 0 && hi.k >= 7, JSON.stringify(hi)); assert.ok(hi.nada.igual, 'todo deshecho = como se generó: ' + JSON.stringify(hi.nada)); assert.ok(hi.todo.igual, 'todo rehecho: ' + JSON.stringify(hi.todo));

    // 6) guardar, reabrir y regenerar = lo editado en vivo (también las piedras, las texturas y las calcomanías de los pozos). Los charcos no: la edición en vivo nunca los rearma (gu.d.agua)
    const gu = await ev(`const st = JSON.parse(JSON.stringify(projectState())), A = await __S4.foto(), t = JSON.stringify(st.edits); await loadProject(st); await generate(); await __M8.quieto(); const C = await __S4.foto(); return { ok: JSON.stringify(S.edits) === t && JSON.stringify(projectState().edits) === t, n: st.edits.filter(e => e.kind === 'serr').length, d: __S4.dif(A, C) };`, 900000);
    assert.ok(gu.ok && gu.n === 2, JSON.stringify(gu)); assert.ok(gu.d.igual, 'en vivo = regenerado: ' + JSON.stringify(gu.d));
    assert.deepEqual(B.ev.excepciones, []);
  } finally { await B.cerrar(); }
});
