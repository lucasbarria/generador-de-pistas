// M8-A (20/12/2026): se inyecta en la página (Runtime.evaluate) y expone window.__M8 con las operaciones de la auditoría de
// rendimiento, hechas por el MISMO camino que la interfaz actual (manijas edStartDrag/edApplyDrag/edEndDrag espaciadas por
// cuadros, números del panel con «input», botones con click, objetos con obRefresh como el mouse). Basado en
// tools/estabilidad/driver_pagina.js (rama estabilidad-largos). Cuenta qué se reconstruye en cada operación:
// cuentas del camino, parches de terreno, mallas agregadas/quitadas del visor, bandas y tiras repintadas, regeneraciones
// completas, y cuántas veces se dispararon los eventos de edición (para ver eventos duplicados).
(() => {
  if (window.__M8) return;
  const ahora = () => performance.now();
  const C = {}; const sumar = (k, v = 1) => { C[k] = (C[k] || 0) + v; };
  const marcas = []; // [t, nombre] de las funciones vigiladas (primer cambio visible, último pintado…)
  const envolver = (obj, k, nom, opt = {}) => { const f = obj && obj[k]; if (typeof f !== 'function' || f.__m8) return false;
    const g = function (...a) { const t = ahora(); sumar(nom); if (opt.marca) marcas.push([t, nom]); let r;
      try { r = f.apply(this, a); } catch (e) { sumar(nom + 'Ms', ahora() - t); throw e; }
      if (r && typeof r.then === 'function') return r.then(v => { sumar(nom + 'Ms', ahora() - t); if (opt.marcaFin) marcas.push([ahora(), nom + ':fin']); return v; });
      sumar(nom + 'Ms', ahora() - t); if (opt.marcaFin && (!opt.siVerdad || r)) marcas.push([ahora(), nom + ':fin']); return r; };
    g.__m8 = 1; obj[k] = g; return true; };
  const vigilar = () => {
    envolver(Core, 'buildRouteAsync', 'cuentaCamino'); envolver(Core, 'buildRoute', 'cuentaCamino'); envolver(Core, 'patchTerrain', 'parcheTerreno');
    for (const [k, nom, op] of [['pvAdd', 'mallaAgregada'], ['pvRemove', 'mallaQuitada'], ['applyEdits', 'regeneracionCompleta', { marca: 1 }], ['editsChanged', 'ev_editsChanged'],
      ['liveRoute', 'ev_liveRoute'], ['liveCommit', 'ev_liveCommit'], ['liveCommitNow', 'commitAhora'], ['edSchedule', 'ev_edSchedule'], ['liveRouteApply', 'aplicarCamino', { marcaFin: 1 }],
      ['paintSideBandsAsync', 'bandaPintada'], ['stripsRefresh', 'tiraSubida', { marcaFin: 1 }], ['obRefresh', 'objetosRehechos', { marcaFin: 1 }], ['saveSoon', 'ev_saveSoon'], ['renderEdits', 'listaCambios'],
      ['drawProfile', 'perfilDibujado'], ['edPreviaZona', 'vistaPreviaZona', { marcaFin: 1, siVerdad: 1 }], ['edPreviaAplicar', 'vistaPreviaLomo', { marcaFin: 1, siVerdad: 1 }], /* M8-C3 */ ['edRefresh', 'ev_edRefresh'], ['edPanel', 'ev_edPanel']]) envolver(window, k, nom, op);
    // cuadros dibujados de verdad: se cuenta en renderer.render (el bucle del visor lo llama directo)
    if (window.PV && PV.renderer && !PV.renderer.render.__m8) { const rr = PV.renderer, r = rr.render; rr.render = function () { sumar('cuadros'); return r.apply(this, arguments); }; rr.render.__m8 = 1; }
  };
  vigilar();
  const ganchoLog = () => { if (typeof window.log !== 'function' || window.log.__m8) return; const f = window.log; window.__M8LOG = [];
    window.log = function (m, ...r) { try { window.__M8LOG.push([Math.round(ahora()), String(m).slice(0, 140)]); } catch (e) { /* mensaje no convertible */ } return f.call(this, m, ...r); }; window.log.__m8 = 1; };
  ganchoLog();
  const cuadro = () => new Promise(r => requestAnimationFrame(() => r()));
  const espera = ms => new Promise(r => setTimeout(r, ms));
  async function quieto() { // hasta que no quede reconstrucción, ajuste ni pintura pendiente (mismo criterio que la estabilidad)
    for (let k = 0; k < 4; k++) { await espera(400); if (typeof edRouteIdle === 'function') await edRouteIdle(); while (S.busy || (typeof ED !== 'undefined' && (ED.pending || ED.rb && ED.rb.run))) { await espera(100); if (typeof edRouteIdle === 'function') await edRouteIdle(); } }
  }
  // estadísticas del visor: mallas, triángulos, draw calls (renderer.info de un cuadro), geometrías/texturas en la GPU, programas
  function visor() {
    const R = S.result, rr = PV.renderer; if (!rr) return null;
    let mallas = 0, visibles = 0, tri = 0, inst = 0, mats = new Set(); PV.scene.traverse(q => { if (q.isMesh) { mallas++; if (q.visible) visibles++; if (q.isInstancedMesh) inst++; const g = q.geometry; if (g) tri += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3; (Array.isArray(q.material) ? q.material : [q.material]).forEach(m => m && mats.add(m.uuid)); } });
    // render SINCRONIZADO: renderer.render solo encola comandos (con SwiftShader el dibujo corre en el proceso de GPU); leer 1 píxel
    // obliga a terminar el cuadro, así el tiempo medido es el del cuadro completo y no solo el del envío
    const gl = rr.getContext(), px = new Uint8Array(4), sinc = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ar = rr.info.autoReset; rr.info.autoReset = true; sinc(); const t0 = ahora(); rr.render(PV.scene, PV.camera); const msEnvio = ahora() - t0; sinc(); const ms1 = ahora() - t0; const inf = { calls: rr.info.render.calls, triangles: rr.info.render.triangles, points: rr.info.render.points, lines: rr.info.render.lines }; rr.info.autoReset = ar;
    const tiempos = []; for (let k = 0; k < 8; k++) { const t = ahora(); rr.render(PV.scene, PV.camera); sinc(); tiempos.push(ahora() - t); } tiempos.sort((a, b) => a - b);
    const sombras = rr.shadowMap.enabled;
    return { mallasEscena: mallas, mallasVisibles: visibles, instanciadas: inst, materiales: mats.size, triangulosEscena: Math.round(tri), drawCalls: inf.calls, triangulosDibujados: inf.triangles, puntos: inf.points, lineas: inf.lines,
      geomGPU: rr.info.memory.geometries, texGPU: rr.info.memory.textures, programas: rr.info.programs ? rr.info.programs.length : null, sombras,
      msEnvioPrimero: +msEnvio.toFixed(1), msRenderPrimero: +ms1.toFixed(1), msRenderMediana: +tiempos[4].toFixed(1), msRenderMin: +tiempos[0].toFixed(1), msRenderMax: +tiempos[7].toFixed(1),
      lienzo: [rr.domElement.width, rr.domElement.height], pixelRatio: rr.getPixelRatio(), mallasModelo: R && R.meshes ? R.meshes.length : null, msAvgApp: PV.msAvg ? +PV.msAvg.toFixed(1) : null };
  }
  // FPS real del bucle del visor (requestAnimationFrame + render a pedido) girando la cámara durante `ms`
  async function fps(ms = 4000) {
    const c0 = C.cuadros || 0, t0 = ahora(); let rafs = 0, peor = 0, ult = t0; const tgt = PV.controls.target.clone(), pos = PV.camera.position.clone(), r = Math.hypot(pos.x - tgt.x, pos.z - tgt.z) || 60;
    while (ahora() - t0 < ms) { await cuadro(); const t = ahora(); peor = Math.max(peor, t - ult); ult = t; rafs++; const a = (t - t0) / ms * Math.PI * 0.5; PV.camera.position.set(tgt.x + r * Math.cos(a), pos.y, tgt.z + r * Math.sin(a)); PV.controls.update(); PV.invalidate(2); }
    PV.camera.position.copy(pos); PV.controls.update(); PV.invalidate(2);
    const dt = (ahora() - t0) / 1000, cu = (C.cuadros || 0) - c0; return { segundos: +dt.toFixed(2), cuadrosDibujados: cu, fps: +(cu / dt).toFixed(1), rafPorSegundo: +(rafs / dt).toFixed(1), peorCuadroMs: Math.round(peor) };
  }
  function estado() {
    const R = S.result; return { mallasModelo: R && R.meshes ? R.meshes.length : 0, mallasRuta: R && R.meshes ? R.meshes.filter(m => m.route).length : 0, n: R && R.res ? R.res.n : null, total: R && R.res ? Math.round(R.res.total) : null,
      ediciones: S.edits.length, colocados: (S.placed || []).length, msRehacer: typeof ED !== 'undefined' && ED.rb ? Math.round(ED.rb.msUlt || 0) : null, arq2: typeof ED_M8C2 !== 'undefined' && ED_M8C2.stats ? { ...ED_M8C2.stats } : null, arq: typeof S !== 'undefined' ? S.arq || 1 : null, /* M8-C2 */ heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
      camara: PV.camera ? PV.camera.position.toArray().map(v => +v.toFixed(2)) : null, sel: S.sel ? [Math.round(S.sel.d0), Math.round(S.sel.d1)] : null, herramienta: typeof ED !== 'undefined' ? ED.tool : null, panel: !!(typeof ED !== 'undefined' && ED.panelOn) };
  }
  const D = () => { const r = edR(); return { r, d: f => r.dist[Math.max(0, Math.min(r.n - 1, Math.floor(r.n * f)))] }; };
  const progresos = []; if (typeof window.edRbProg === 'function' && !window.edRbProg.__m8) { const f = window.edRbProg; window.edRbProg = function (tipo, k, n) { progresos.push([tipo, k, n]); return f.apply(this, arguments); }; window.edRbProg.__m8 = 1; }
  async function arrastrar(pred, valores) { // un movimiento de mouse por cuadro, como pointermove; mide cada edApplyDrag
    edRefresh(); const g = ED.gz.find(pred); if (!g) throw new Error('no hay manija');
    if (!edStartDrag(g, '3d')) throw new Error('la manija no arrancó');
    const ms = []; for (const x of valores) { const t = ahora(); edApplyDrag(x, false); ms.push(ahora() - t); await cuadro(); }
    const t = ahora(); edEndDrag(); const fin = ahora() - t; await quieto();
    ms.sort((a, b) => a - b); return { movimientos: ms.length, msMovMediana: +ms[ms.length >> 1].toFixed(1), msMovMax: +ms[ms.length - 1].toFixed(1), msSoltar: +fin.toFixed(1) };
  }
  const rampa = (fin, pasos = 12) => Array.from({ length: pasos }, (_, k) => Array.isArray(fin) ? fin.map(v => v * (k + 1) / pasos) : fin * (k + 1) / pasos);
  const M = {};
  const OPS = {
    async abrirEditor() { if (!ED.panelOn) $('#editCurves').click(); await quieto(); return ED.panelOn; },
    async seleccionar() { const { d } = D(); const t = ahora(); edSelect(d(0.45)); const ms = ahora() - t; await cuadro(); const ms2 = ahora() - t; await quieto(); return { msSincronico: +ms.toFixed(1), msHastaCuadro: +ms2.toFixed(1) }; },
    async lomoCrear() { const { d } = D(); ED.tool = 'bump'; ED.active = null; edSelect(d(0.45)); edPanel(); const b = $('#vpMake'); if (!b) throw new Error('sin botón Crear'); b.click(); await quieto(); M.lomo = S.edits.filter(e => e.kind === 'bump').pop(); return M.lomo && { d: Math.round(M.lomo.d), h: M.lomo.h, len: M.lomo.len }; },
    async lomoAltura() { const e = M.lomo; if (!e) throw new Error('sin lomo'); edFocusEdit(e); edPanel(); const inp = $('#vpParams').querySelector('input[data-k="h"]'); if (!inp) throw new Error('sin campo h');
      inp.dispatchEvent(new Event('focus')); inp.value = String(+(e.h + 0.3).toFixed(2)); inp.dispatchEvent(new Event('input')); await quieto(); return e.h; },
    async lomoTecleo() { // cuatro cambios seguidos del número (como tipear o usar las flechitas): ¿cuántas cuentas dispara?
      const e = M.lomo; edFocusEdit(e); edPanel(); const inp = $('#vpParams').querySelector('input[data-k="len"]'); inp.dispatchEvent(new Event('focus'));
      for (let k = 1; k <= 4; k++) { inp.value = String(e.len + k * 0.5); inp.dispatchEvent(new Event('input')); await espera(80); } await quieto(); return e.len; },
    async lomoArrastre() { const e = M.lomo; edFocusEdit(e); return await arrastrar(g => g.type === 'up' && Math.abs(g.d - e.d) < 5, rampa(0.2)); },
    async ancho() { const { d } = D(); ED.tool = 'width'; ED.active = null; edSelect(d(0.55)); return await arrastrar(g => g.type === 'side' && g.lat > 0, rampa(0.6)); },
    async superficie() { const { d } = D(); ED.tool = 'floor'; ED.active = null; edSelect(d(0.65)); const op = [...$('#surfKey').options].map(o => o.value), k = op.find(v => v !== $('#surfKey').value) || op[0]; ED.pisoRoad = k; edRefresh(); edPanel();
      $('#vpMake').click(); await quieto(); M.piso = S.edits.filter(e => e.kind === 'piso').pop(); return k; },
    // UX M2: lo mismo de un solo lado (derecha), con los botones de lado del panel; lomoLado* se comparan con lomoCrear / lomoAltura / lomoArrastre
    async lomoLadoCrear() { const { d } = D(); document.querySelector('#vpTools button[data-tool="bump"]').click(); ED.active = ED.elegido = null; edSelect(d(0.45) + 30, false, -1); edPanel(); const l = $('#vpParams').querySelector('button[data-lado="R"]'); if (!l) throw new Error('sin botones de lado'); l.click(); $('#vpMake').click(); await quieto(); M.lomoL = ED.active; if (!M.lomoL || M.lomoL.lado !== 'R') throw new Error('no quedó a la derecha'); return M.lomoL.lado; },
    async lomoLadoAltura() { const e = M.lomoL; edFocusEdit(e); edPanel(); const inp = $('#vpParams').querySelector('input[data-k="h"]'); inp.dispatchEvent(new Event('focus')); inp.value = String(+(e.h + 0.1).toFixed(2)); inp.dispatchEvent(new Event('input')); await quieto(); return e.h; },
    async lomoLadoArrastre() { const e = M.lomoL; edFocusEdit(e); return await arrastrar(g => g.type === 'up' && Math.abs(g.d - e.d) < 5, rampa(0.2)); },
    async huellonLado() { const { d } = D(); document.querySelector('#vpTools button[data-tool="ruts"]').click(); ED.active = ED.elegido = null; edSelect(d(0.25), false, -1); S.sel = { d0: d(0.25), d1: d(0.25) + 60 }; ED.anchor = S.sel.d0; edRefresh(); edPanel(); $('#vpParams').querySelector('button[data-lado="R"]').click(); $('#vpMake').click(); await quieto(); const e = ED.active; ED.lado = null; if (!e || e.lado !== 'R') throw new Error('no quedó a la derecha'); return e.lado; },
    async cuneta() { const e = M.piso || S.edits.filter(e => e.kind === 'piso').pop(); if (!e) throw new Error('sin piso'); edFocusEdit(e); edPanel(); const pc = $('#vpPisoC'); if (!pc) throw new Error('sin selector de cuneta'); pc.value = 'piedras'; pc.dispatchEvent(new Event('change')); await quieto(); return e.cuneta; },
    async huellones() { const { d } = D(); ED.tool = 'ruts'; ED.active = null; edSelect(d(0.35)); S.sel = { d0: d(0.35), d1: d(0.35) + 60 }; ED.anchor = S.sel.d0; edRefresh(); edPanel(); const b = $('#vpMake'); if (!b) throw new Error('sin botón huellones');
      b.click(); await quieto(); return S.edits.filter(e => e.kind === 'ruts').length; },
    async arbolPoner() { const { r } = D(); ED.tool = 'place'; const i = Math.floor(r.n * 0.5), [x, y] = r.C[i], T = r.T[i], N = [-T[1], T[0]];
      if (!S.placed) S.placed = []; const t = ahora(); const o = obNew('tree', { x: x + N[0] * 14, y: y + N[1] * 14 }); edPushUndoPlaced(); S.placed.push(o); OB.sel = o; obRefresh(); const ms = ahora() - t; await quieto(); M.arbol = o; return { msObRefresh: +ms.toFixed(1), colocados: S.placed.length }; },
    async arbolMover() { const o = M.arbol; if (!o) throw new Error('sin árbol'); const [x0, y0] = obXY(o); const ms = [];
      for (let k = 1; k <= 12; k++) { o.ll = obLL(x0 + k * 0.25, y0); const t = ahora(); obRefresh(); ms.push(ahora() - t); await cuadro(); } ms.sort((a, b) => a - b); await quieto();
      return { movimientos: 12, msObRefreshMediana: +ms[6].toFixed(1), msObRefreshMax: +ms[11].toFixed(1), colocados: S.placed.length }; },
    async objetos30() { const { r } = D(); for (let k = 0; k < 30; k++) { const i = Math.floor(r.n * (0.2 + k * 0.02)), [x, y] = r.C[i], T = r.T[i]; S.placed.push(obNew(k % 3 ? 'tree' : 'rock', { x: x - T[1] * 12, y: y + T[0] * 12 })); }
      const t = ahora(); obRefresh(); const ms = ahora() - t; await quieto(); return { msObRefresh: +ms.toFixed(1), colocados: S.placed.length }; },
    async arbolMoverCon30() { return OPS.arbolMover(); },
    async vegetacionDensidad() { const el = $('#density'); if (!el) return 'sin control'; const v0 = el.value, ops = [...el.options].map(q => q.value); el.value = ops.find(q => q !== v0) || v0; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); await quieto();
      const aviso = [...document.querySelectorAll('#log div')].slice(-2).map(dv => dv.textContent.slice(0, 140)); return { antes: v0, despues: el.value, aviso, regenerar: (C.regeneracionCompleta || 0) }; },
    async deshacer() { const n = S.edits.length; edUndo(false); await quieto(); return [n, S.edits.length]; },
    async rehacer() { const n = S.edits.length; edUndo(true); await quieto(); return [n, S.edits.length]; },
    async guardar() { const t = ahora(); const st = projectState(); const txt = JSON.stringify(st); const ms = ahora() - t; window.__M8.guardado = txt; return { msProjectState: +ms.toFixed(1), bytes: txt.length, ediciones: st.edits.length, colocados: (st.placed || []).length }; },
  };
  window.__M8 = { OPS, estado, quieto, visor, fps, C, marcas, progresos, vigilar, ganchoLog,
    async op(nombre) { vigilar(); const c0 = { ...C }, m0 = marcas.length, p0 = progresos.length, cam0 = estado().camara, t = ahora(); const v = await OPS[nombre](); const ms = ahora() - t;
      const dif = {}; for (const k of Object.keys(C)) { const x = (C[k] || 0) - (c0[k] || 0); if (x) dif[k] = /Ms$/.test(k) ? Math.round(x) : x; }
      const mk = marcas.slice(m0).map(([tt, nm]) => [Math.round(tt - t), nm]); const pr = progresos.slice(p0); const maxN = tipo => Math.max(0, ...pr.filter(p => p[0] === tipo).map(p => p[2]));
      const primerVisible = mk.find(x => /aplicarCamino:fin|objetosRehechos:fin|tiraSubida:fin/.test(x[1])), ultimoPintado = mk.filter(x => /tiraSubida:fin/.test(x[1])).pop();
      const est = estado();
      return { v, ms: Math.round(ms), msPrimerCambioVisible: primerVisible ? primerVisible[0] : null, msUltimaTiraPintada: ultimoPintado ? ultimoPintado[0] : null, msVistaPrevia: (mk.find(x => /vistaPrevia(Zona|Lomo):fin/.test(x[1])) || [null])[0], /* M8-C3 */ nucleo: (() => { const CA = S.live && S.live.cache, q = x => x ? { usadas: x.usadas, hechas: x.hechas } : null; return CA ? { perfil: q(CA.perfilSP), franjas: q(CA.bandas), relieve: q(CA.relieve), arq2: typeof ED_M8C2 !== 'undefined' ? ED_M8C2.stats : null } : null; })(), /* M8-C3 */ cuentas: dif, bandasAnotadas: maxN('bandas'), tirasAnotadas: maxN('tiras'), camaraIgual: JSON.stringify(cam0) === JSON.stringify(est.camara), estado: est }; } };
})();
