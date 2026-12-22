// UX M1 (22/12/2026, aprobación UX M8 §3 y §4-M1): base de edición en la página real (Chrome headless, index.html compilado; se saltea
// sin Chrome o sin compilar). Proyecto SINTÉTICO de 0,8 km en la estepa al sur de Río Grande (tools/m8/fixtures.js; no es un camino real
// ni Parque Nacional), arquitectura 2. Se fuerza el modo «tramo lento» (el de 3–40 km: vista previa mientras se arrastra y la cuenta al
// soltar) poniendo ED.rb.msUlt alto antes de cada operación. Comprueba, con el MISMO camino que la interfaz (botones, edSelect, manijas):
// - elegir un elemento no cambia la herramienta (antes: :1125/:1132) y apretar «Lomada» con un punto elegido no crea nada (antes: :1511);
// - un arrastre = un comando; la vista previa se muestra durante el arrastre (lomo, curva, peralte) y se saca al consolidar;
// - durante el arrastre lo guardable (projectState) es el estado de antes; al soltar se autoguarda lo nuevo;
// - OK no vacía el historial; deshacer/rehacer por comando; una operación con datos inválidos se descarta entera;
// - cámara, herramienta y selección quedan quietas al consolidar;
// - un proyecto viejo (fixture GEO-06) abre y se vuelve a guardar igual.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('edEstadoGuardable') ? 'index.html sin compilar con UX M1 (python3 build.py)' : false;

test('UX M1: selección, herramientas, historial por comando, vista previa, autoguardado y proyectos viejos', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.8 }); P.arquitectura = 2;
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor();
      window.__lento = () => { ED.rb.msUlt = 1e6; }; window.__cuadro = () => new Promise(r => requestAnimationFrame(() => r()));
      window.__drag = async (pred, xs, mitad) => { __lento(); edRefresh(); const g = ED.gz.find(pred); if (!g) throw new Error('sin manija'); if (!edStartDrag(g, '3d')) throw new Error('no arrancó'); let m = null;
        for (let k = 0; k < xs.length; k++) { edApplyDrag(xs[k], false); await __cuadro(); if (k === xs.length >> 1 && mitad) m = mitad(); }
        edEndDrag(); await __M8.quieto(); return m; };
      return true;`, 900000);

    // 1) elegir un elemento NO cambia la herramienta; apretar «Lomada» con un punto elegido NO crea una lomada
    const sel = await ev(`const r = edR(), d = r.dist[Math.floor(r.n * 0.45)];
      ED.tool = 'bump'; ED.elegido = null; ED.active = null; edSelect(d); edPanel(); const mk = $('#vpMake'); if (!mk) throw new Error('sin «Crear lomada acá»'); mk.click(); await __M8.quieto();
      const lomo = S.edits.filter(e => e.kind === 'bump').pop(); window.__lomo = lomo;
      document.querySelector('#vpTools button[data-tool="width"]').click(); edSelect(lomo.d); edPanel();
      const a = { tool: ED.tool, elegido: ED.elegido === lomo, campoH: !!$('#vpParams').querySelector('input[data-k="h"]'), manijaLomo: ED.gz.some(g => g.type === 'up' && Math.abs(g.d - lomo.d) < 1) };
      edSelect(r.dist[Math.floor(r.n * 0.75)]); const n0 = S.edits.length; document.querySelector('#vpTools button[data-tool="bump"]').click();
      return { ...a, n0, n1: S.edits.length, toolB: ED.tool, ofreceCrear: !!$('#vpMake'), armado: ED.armado };`);
    assert.equal(sel.tool, 'width', 'elegir la lomada no cambia la herramienta');
    assert.ok(sel.elegido && sel.campoH && sel.manijaLomo, 'la lomada queda elegida con su panel y sus manijas: ' + JSON.stringify(sel));
    assert.equal(sel.n1, sel.n0, 'apretar «Lomada» con un punto elegido no crea nada');
    assert.equal(sel.toolB, 'bump'); assert.ok(sel.ofreceCrear, 'ofrece «Crear lomada acá»'); assert.equal(sel.armado, 'bump');

    // 2) un arrastre = UN comando, con vista previa; durante el arrastre se guarda lo de antes; cámara, herramienta y selección quietas
    const dr = await ev(`const lomo = __lomo; edFocusEdit(lomo); const u0 = ED.undo.length, h0 = lomo.h, cam0 = PV.camera.position.toArray(), tg0 = PV.controls.target.toArray(), sel0 = JSON.stringify(S.sel), tool0 = ED.tool;
      const mitad = await __drag(g => g.type === 'up' && Math.abs(g.d - lomo.d) < 5, Array.from({ length: 12 }, (_, k) => 0.03 * (k + 1)), () => ({ previa: !!EDPV.mallas, kind: EDPV.kind, guardado: (projectState().edits.find(e => e.kind === 'bump' && Math.abs(e.d - lomo.d) < 0.01) || {}).h, ahora: lomo.h }));
      const escena = []; PV.scene.traverse(o => { if (o.name === 'M8C3_PREVIA') escena.push(o.name); });
      return { mitad, u0, u1: ED.undo.length, h0, h1: lomo.h, previaFin: EDPV.mallas, escena, cam: JSON.stringify(PV.camera.position.toArray()) === JSON.stringify(cam0) && JSON.stringify(PV.controls.target.toArray()) === JSON.stringify(tg0),
        sel: JSON.stringify(S.sel) === sel0, tool: ED.tool === tool0, elegido: ED.elegido === lomo, guardado: (projectState().edits.find(e => e.kind === 'bump' && Math.abs(e.d - lomo.d) < 0.01) || {}).h };`);
    assert.ok(dr.mitad.previa && dr.mitad.kind === 'bump', 'vista previa durante el arrastre: ' + JSON.stringify(dr.mitad));
    assert.equal(dr.mitad.guardado, dr.h0, 'durante el arrastre lo guardable es lo de antes'); assert.notEqual(dr.mitad.ahora, dr.h0);
    assert.equal(dr.u1, dr.u0 + 1, 'un arrastre de 12 movimientos = un comando'); assert.ok(dr.h1 > dr.h0 + 0.2, 'la lomada subió');
    assert.equal(dr.previaFin, null, 'la vista previa se sacó'); assert.deepEqual(dr.escena, [], 'sin cintas de vista previa en la escena');
    assert.ok(dr.cam && dr.sel && dr.tool && dr.elegido, 'cámara, selección, herramienta y elemento elegido quietos: ' + JSON.stringify(dr));
    assert.equal(dr.guardado, dr.h1, 'al soltar ya se guarda lo nuevo');
    // autoguardado después de consolidar (edAutoguardarPronto: 0,8 s)
    const ag = await ev(`await new Promise(r => setTimeout(r, 1600)); const t = AG.leer(S.autoSlot), st = typeof t === "string" ? JSON.parse(t) : t; return { ok: JSON.stringify(st.edits) === JSON.stringify(projectState().edits), n: st.edits.length };`);
    assert.ok(ag.ok && ag.n >= 1, 'el autoguardado tiene las ediciones consolidadas: ' + JSON.stringify(ag));

    // 3) deshacer / rehacer por comando; OK no vacía el historial
    const hi = await ev(`const lomo = __lomo, i = S.edits.indexOf(lomo), h1 = lomo.h; edUndo(false); await __M8.quieto(); const hU = S.edits[i].h; edUndo(true); await __M8.quieto(); const hR = S.edits[i].h;
      const n = ED.undo.length; edConfirm(); await __M8.quieto(); const nOk = ED.undo.length, ses = ED.session; edUndo(false); await __M8.quieto();
      const r = { h1, hU, hR, h0: __lomo.h, n, nOk, ses, pend: edPending(), hTrasOk: S.edits[i].h }; edUndo(true); await __M8.quieto(); r.hFin = S.edits[i].h; edConfirm(); await __M8.quieto(); return r;`);
    assert.ok(hi.hU < hi.h1 && hi.hR === hi.h1, 'deshacer y rehacer el arrastre: ' + JSON.stringify(hi));
    assert.ok(hi.n > 0 && hi.nOk === hi.n && hi.ses === null, 'OK no vacía el historial');
    assert.ok(hi.pend && hi.hTrasOk < hi.h1, 'después de OK se puede deshacer (y queda sin confirmar)'); assert.equal(hi.hFin, hi.h1);

    // 3b) tocar una manija sin moverla no crea nada ni borra lo que se podía rehacer
    const toque = await ev(`edUndo(false); await __M8.quieto(); const n = S.edits.length, u = ED.undo.length, re = ED.redo.length; ED.tool = 'width'; ED.elegido = null; ED.active = null; edSelect(edR().dist[Math.floor(edR().n * 0.8)]); edRefresh();
      const g = ED.gz.find(q => q.type === 'side'); const arr = edStartDrag(g, '3d'), nDur = S.edits.length; edEndDrag(); const r = { arr, nDur, n, n1: S.edits.length, u, u1: ED.undo.length, re, re1: ED.redo.length }; edUndo(true); await __M8.quieto(); return r;`);
    assert.ok(toque.arr && toque.nDur === toque.n + 1 && toque.re > 0, 'la manija arrancó: ' + JSON.stringify(toque));
    assert.deepEqual([toque.n1, toque.u1, toque.re1], [toque.n, toque.u, toque.re], 'soltar sin mover: ni edición, ni historial, ni rehacer cambian');

    // 4) una operación que deja datos inválidos se descarta entera (la lomada sigue con su altura)
    const inv = await ev(`const i = S.edits.findIndex(e => e.kind === 'bump'), h = S.edits[i].h, n = ED.undo.length; edPushUndo(); S.edits[i].h = NaN; editsChanged(); await __M8.quieto();
      return { h, ahora: S.edits[i].h, n, n2: ED.undo.length, aviso: [...document.querySelectorAll('#log div')].some(d => /datos inválidos/.test(d.textContent)) };`);
    assert.equal(inv.ahora, inv.h, 'volvió la altura de antes'); assert.equal(inv.n2, inv.n, 'sin entrada en el historial'); assert.ok(inv.aviso, 'avisa en el registro');

    // 5) vista previa de la curva (planta) y del peralte; consolidación igual que siempre
    const cu = await ev(`const r = edR(); ED.tool = 'curve'; ED.elegido = null; const d = r.dist[Math.floor(r.n * 0.3)]; edSelect(d); const n0 = S.edits.filter(e => e.kind === 'shape').length;
      const m = await __drag(g => g.type === 'plane' && Math.abs(g.d - d) < 20, Array.from({ length: 10 }, (_, k) => [0.25 * (k + 1), 0.12 * (k + 1)]), () => ({ previa: !!EDPV.mallas, kind: EDPV.kind, ms: EDPV.ms }));
      const c = { ...m, n1: S.edits.filter(e => e.kind === 'shape').length - n0, fin: EDPV.mallas };
      ED.tool = 'bank'; const d2 = r.dist[Math.floor(r.n * 0.6)]; edSelect(d2); const b0 = S.edits.filter(e => e.kind === 'bank').length;
      const mb = await __drag(g => g.type === 'up' && g.lat > 0, Array.from({ length: 10 }, (_, k) => 0.04 * (k + 1)), () => ({ previa: !!EDPV.mallas, kind: EDPV.kind }));
      return { curva: c, peralte: { ...mb, n1: S.edits.filter(e => e.kind === 'bank').length - b0, fin: EDPV.mallas } };`);
    assert.ok(cu.curva.previa && cu.curva.kind === 'shape' && cu.curva.n1 === 1 && cu.curva.fin === null, 'curva: ' + JSON.stringify(cu.curva));
    assert.ok(cu.peralte.previa && cu.peralte.kind === 'bank' && cu.peralte.n1 === 1 && cu.peralte.fin === null, 'peralte: ' + JSON.stringify(cu.peralte));

    // 6) proyectos viejos: un .pista.json de antes (GEO-06) abre y se vuelve a guardar con las mismas ediciones, objetos y huellones
    const viejo = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/geo06_lomo_viejo.pista.json'), 'utf8'));
    const pv = await ev(`await loadProject(${JSON.stringify(viejo)}); const a = projectState(); await loadProject(JSON.parse(JSON.stringify(a))); const b = projectState();
      const k = st => JSON.stringify({ e: st.edits, p: st.placed, h: st.huellones || null, i: st.inputs, pick: st.pick });
      return { igual: k(a) === k(b), n: a.edits.length, s: S.edits.length, hist: ED.undo.length, ses: ED.session, el: ED.elegido || null };`);
    assert.ok(pv.igual, 'abrir → guardar → abrir → guardar: lo mismo'); assert.equal(pv.n, pv.s, 'todas las ediciones del proyecto viejo se guardan');
    assert.ok(pv.n >= 1); assert.equal(pv.hist, 0, 'abrir un proyecto empieza un historial nuevo'); assert.equal(pv.ses, null); assert.equal(pv.el, null);
    assert.deepEqual(B.ev.excepciones, [], 'excepciones en la página');
  } finally { await B.cerrar(); }
});
