// ESTABILIDAD-LARGOS: se inyecta en la página (Runtime.evaluate) y expone window.__EB con las operaciones del editor de la
// misión §4, hechas por el MISMO camino que la interfaz (manijas: edStartDrag/edApplyDrag/edEndDrag con movimientos de mouse
// espaciados por cuadros; números: evento input del panel; botones: click). Cuenta reconstrucciones y mallas.
(() => {
  if (window.__EB) return;
  const C = { buildRoute: 0, buildRouteMs: 0, patch: 0, patchMs: 0, add: 0, rem: 0, regen: 0 };
  const envolver = (obj, k, nom) => { const f = obj[k]; if (typeof f !== 'function' || f.__eb) return; const g = function (...a) { const t = performance.now(); C[nom]++; const r = f.apply(this, a);
    if (r && typeof r.then === 'function') return r.then(v => { C[nom + 'Ms'] += performance.now() - t; return v; }); C[nom + 'Ms'] = (C[nom + 'Ms'] || 0) + performance.now() - t; return r; }; g.__eb = 1; obj[k] = g; };
  envolver(Core, 'buildRouteAsync', 'buildRoute'); envolver(Core, 'buildRoute', 'buildRoute'); envolver(Core, 'patchTerrain', 'patch');
  const pa = window.pvAdd, pr = window.pvRemove, ae = window.applyEdits;
  window.pvAdd = function (m) { C.add++; return pa.apply(this, arguments); }; window.pvRemove = function (m) { C.rem++; return pr.apply(this, arguments); };
  window.applyEdits = function () { C.regen++; return ae.apply(this, arguments); };
  // UX M1 (22/12/2026): vista previa medida. Cada llamada a edPreviaAplicar (vértices) o edPreviaZona (cinta aparte) que mostró algo deja
  // [momento, ms de la llamada, tipo]. op() informa cuántas hubo, cuándo terminó la primera desde que empezó la operación y la peor.
  const PREV = []; const previaEnvolver = () => { for (const [k, tipo] of [['edPreviaAplicar', 'vertices'], ['edPreviaZona', 'cinta']]) { const f = window[k]; if (typeof f !== 'function' || f.__ebm1) continue;
    const g = function () { const t = performance.now(), r = f.apply(this, arguments); if (r) PREV.push([performance.now(), performance.now() - t, tipo]); return r; }; g.__ebm1 = 1; window[k] = g; } };
  previaEnvolver();
  // consolidación separada del arrastre: desde que se suelta la manija hasta quedar quieto (quieto() suma ~1,6 s fijos de espera), y
  // cuadros dibujados de verdad por el visor en cada parte (con WebGL por CPU cada uno cuesta cientos de ms)
  let tFin = 0, cFin = 0, cuadros = 0; const contarCuadros = () => { const rr = typeof PV !== 'undefined' && PV.renderer; if (!rr || rr.render.__ebm1) return; const f = rr.render; rr.render = function () { cuadros++; return f.apply(this, arguments); }; rr.render.__ebm1 = 1; };
  const MOV = []; // ms de cada movimiento del arrastre (edApplyDrag, sincrónico: lo que el visor queda ocupado por movimiento)
  const cuadro = () => new Promise(r => requestAnimationFrame(() => r()));
  const espera = ms => new Promise(r => setTimeout(r, ms));
  async function quieto() { // hasta que no quede reconstrucción ni ajuste pendiente
    for (let k = 0; k < 4; k++) { await espera(400); if (typeof edRouteIdle === 'function') await edRouteIdle(); while (S.busy || (typeof ED !== 'undefined' && (ED.pending || ED.rb && ED.rb.run))) { await espera(100); if (typeof edRouteIdle === 'function') await edRouteIdle(); } }
  }
  function estado() {
    const R = S.result, info = PV.renderer && PV.renderer.info;
    let mallas = 0, tri = 0; if (PV.scene) PV.scene.traverse(o => { if (o.isMesh) { mallas++; const g = o.geometry; if (g) tri += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3; } });
    return { meshesModelo: R && R.meshes ? R.meshes.length : 0, mallasRuta: R && R.meshes ? R.meshes.filter(m => m.route).length : 0, mallasEscena: mallas, triangulos: Math.round(tri),
      geomGPU: info ? info.memory.geometries : null, texGPU: info ? info.memory.textures : null, n: R && R.res ? R.res.n : null, total: R && R.res ? Math.round(R.res.total) : null,
      ediciones: S.edits.length, edStats: typeof ED !== 'undefined' && ED.stats ? { ...ED.stats } : null, msRehacer: typeof ED !== 'undefined' && ED.rb ? Math.round(ED.rb.msUlt || 0) : null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, cont: { ...C } };
  }
  function dCurva() { const r = edR(); let best = 0, bi = 0; const a = Math.floor(r.n * 0.4), b = Math.floor(r.n * 0.6); for (let i = a; i < b; i++) if (Math.abs(r.K[i]) > best) { best = Math.abs(r.K[i]); bi = i; } return r.dist[bi]; }
  async function arrastrar(pred, valores) { // movimientos de mouse: uno por cuadro, como pointermove
    edRefresh(); const g = ED.gz.find(pred); if (!g) throw new Error('no hay manija ' + pred);
    if (!edStartDrag(g, '3d')) throw new Error('la manija no arrancó');
    for (const x of valores) { const t = performance.now(); edApplyDrag(x, false); MOV.push(performance.now() - t); await cuadro(); }
    tFin = performance.now(); cFin = cuadros; edEndDrag(); await quieto();
  }
  const pasos = 12, rampa = (fin) => Array.from({ length: pasos }, (_, k) => Array.isArray(fin) ? fin.map(v => v * (k + 1) / pasos) : fin * (k + 1) / pasos);
  const OPS = {
    async abrirEditor() { if (!ED.panelOn) $('#editCurves').click(); await quieto(); return ED.panelOn; },
    async seleccionarCurva() { ED.tool = 'curve'; const d = dCurva(); edSelect(d); await quieto(); window.__EB.d = d; return Math.round(d); },
    async moverPunto() { ED.tool = 'curve'; edSelect(window.__EB.d); await arrastrar(g => g.type === 'plane' && Math.abs(g.d - window.__EB.d) < 30, rampa([2.5, 1.5])); return S.edits.filter(e => e.kind === 'shape').length; },
    async radio() { ED.tool = 'curve'; const e = S.edits.filter(e => e.kind === 'shape').pop(); if (!e) throw new Error('sin curva editada'); edFocusEdit(e); edPanel();
      const inp = $('#vpParams').querySelector('input[data-k="r"]'); inp.dispatchEvent(new Event('focus')); for (let k = 1; k <= 4; k++) { inp.value = String(e.r + 5); inp.dispatchEvent(new Event('input')); await espera(60); }
      await quieto(); return e.r; },
    async ancho() { ED.tool = 'width'; edSelect(window.__EB.d + 120); await arrastrar(g => g.type === 'side' && g.lat > 0, rampa(0.6)); return S.edits.filter(e => e.kind === 'width').length; },
    async peralte() { ED.tool = 'bank'; edSelect(window.__EB.d - 150); await arrastrar(g => g.type === 'up' && g.lat > 0, rampa(0.25)); return S.edits.filter(e => e.kind === 'bank').length; },
    async deshacer() { const n = S.edits.length; edUndo(false); await quieto(); return [n, S.edits.length]; },
    async rehacer() { const n = S.edits.length; edUndo(true); await quieto(); return [n, S.edits.length]; },
    async superficie() { ED.tool = 'floor'; edSelect(window.__EB.d + 300); const op = [...$('#surfKey').options].map(o => o.value), k = op.find(v => v !== $('#surfKey').value) || op[0]; ED.pisoRoad = k; edRefresh(); edPanel();
      $('#vpMake').click(); await quieto(); return k; },
    async cuneta() { ED.tool = 'floor'; const e = S.edits.filter(e => e.kind === 'piso').pop(); edFocusEdit(e); edPanel(); const pc = $('#vpPisoC'); pc.value = 'piedras'; pc.dispatchEvent(new Event('change')); await quieto(); return e.cuneta; },
    async confirmarGuardar() { edConfirm(); await quieto(); const st = projectState(); window.__EB.guardado = JSON.stringify(st); return { bytes: window.__EB.guardado.length, ediciones: st.edits.length }; },
    async reabrir() { const st = JSON.parse(window.__EB.guardado); await loadProject(st); await generate(); await quieto(); if (!ED.panelOn) $('#editCurves').click(); await quieto();
      const ok = JSON.stringify(S.edits) === JSON.stringify(st.edits); return { edicionesIguales: ok, ediciones: S.edits.length }; },
    // M8-C4 (misión nocturna A): después de reabrir, editar → deshacer → rehacer → guardar y comparar con lo guardado antes de cerrar:
    // las ediciones de antes siguen todas (mismo orden, mismos valores), la nueva está UNA vez, y el resto del proyecto (entradas,
    // objetos, costados, entorno, recorrido, arquitectura…) no cambió. Lanza error si algo se perdió o se duplicó.
    async editarTrasReabrir() { const st0 = JSON.parse(window.__EB.guardado), n0 = S.edits.length; window.__EB.kR = S.edits.filter(e => e.kind === 'width').length; /* sigue después de recargar la página */ ED.tool = 'width'; { const T = S.result.res.total, W = S.edits.filter(e => e.kind === 'width'); let dL = null; for (let f = 0.1; f < 0.9 && dL == null; f += 0.07) { const d = T * f; if (!W.some(e => d > e.d0 - 120 && d < e.d1 + 120)) dL = d; } if (dL == null) throw new Error('no hay lugar libre para otra edición de ancho'); edSelect(dL); } await arrastrar(g => g.type === 'side' && g.lat > 0, rampa(0.5)); const n1 = S.edits.length;
      edUndo(false); await quieto(); const n2 = S.edits.length; edUndo(true); await quieto(); const n3 = S.edits.length;
      if (typeof edConfirm === 'function') { edConfirm(); await quieto(); } // lo que se guarda son las ediciones confirmadas
      const st = projectState(), txt = JSON.stringify(st), dif = [];
      const prev = st0.edits.map(e => JSON.stringify(e)), now = st.edits.map(e => JSON.stringify(e));
      for (let i = 0; i < prev.length; i++) if (prev[i] !== now[i]) dif.push('edición ' + i + ' cambió: ' + prev[i].slice(0, 160) + ' → ' + now[i].slice(0, 160));
      const nuevas = now.slice(prev.length); if (nuevas.length !== n1 - n0) dif.push(`ediciones nuevas ${nuevas.length} (esperadas ${n1 - n0})`);
      if (new Set(now).size !== now.length) dif.push('ediciones duplicadas');
      const VOL = new Set(['edits', 'ediciones', 'guardado', 'fecha', 'savedAt', 'saved', 'meta' /* versión del programa e id de la generación: cambian al regenerar */, 'version', 'build', 'camara', 'camera', 'ui']);
      for (const k of new Set([...Object.keys(st0), ...Object.keys(st)])) if (!VOL.has(k) && JSON.stringify(st0[k]) !== JSON.stringify(st[k])) dif.push('cambió ' + k);
      if (n2 !== n0 || n3 !== n1) dif.push(`deshacer/rehacer: ${n0} → ${n1} → ${n2} → ${n3}`);
      window.__EB.guardado = txt; if (dif.length) throw new Error('reabrir/editar: ' + dif.join(' · '));
      return { ediciones: [n0, n1, n2, n3], bytes: txt.length, objetos: (st.placed || []).length, costados: (st.side || []).length }; },
  };
  // sonda de retención: un WeakRef al resultado (S.result.res) de antes de cada operación; después de forzar GC se mira cuáles
  // siguen vivos y, para los vivos que ya no son el actual, quién los tiene (búsqueda superficial en los globales conocidos)
  const refs = [];
  // en una función aparte: dentro de op() (async) el eje podía quedar en un registro guardado mientras la operación espera
  function anotarRef(op) { if (S.result && S.result.res) refs.push({ op, ref: new WeakRef(S.result.res) }); }
  function vivos() {
    const out = []; const cur = S.result && S.result.res;
    for (const q of refs) { const r = q.ref.deref(); if (!r) continue; if (r === cur) { out.push(q.op + ': actual'); continue; }
      const quien = []; const mira = (nom, o, prof) => { if (!o || typeof o !== 'object' || prof > 2) return; if (o === r) { quien.push(nom); return; }
        for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch (e) { continue; } if (v === r) quien.push(nom + '.' + k); else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Node)) mira(nom + '.' + k, v, prof + 1); } };
      const G = { S, ED, PV }; for (const nm of ['TEX', 'RGMASK', 'PROF', 'PROF3', 'XSEC', 'OB', 'PHOTOMAT', 'RUTS', 'V10', 'RELIEF', 'SBKN5', 'EXPORT', 'LARGO', 'RGLIB', 'PVGRASS', 'REFS', 'MATLIB', 'DEM', 'UI_ASSETS', 'EXPORT_PERF', 'AB', 'SB_PREVIEW']) { try { const v = eval(nm); if (v) G[nm] = v; } catch (e) { /* no existe en esta versión */ } }
      for (const k of Object.keys(window)) { if (G[k] || k === '__EB') continue; let v; try { v = window[k]; } catch (e) { continue; } if (v && typeof v === 'object' && !(v instanceof Node)) G['window.' + k] = v; }
      for (const [nom, o] of Object.entries(G)) mira(nom, o, 0);
      out.push(q.op + ': VIVO (retenido por ' + (quien.slice(0, 6).join(', ') || '¿cierre?') + ')'); }
    return out;
  }
  window.__EB = { OPS, estado, quieto, C, vivos, async op(nombre) { anotarRef(nombre); previaEnvolver(); contarCuadros(); PREV.length = 0; MOV.length = 0; tFin = 0; const q0 = cuadros, t = performance.now(); const v = await OPS[nombre]();
    const ms = Math.round(performance.now() - t), r1 = x => Math.round(x * 10) / 10, mv = MOV.slice().sort((a, b) => a - b);
    const previa = PREV.length ? { n: PREV.length, msHastaPrimera: Math.round(PREV[0][0] - t), msPrimera: r1(PREV[0][1]), msMax: r1(Math.max(...PREV.map(q => q[1]))), tipos: [...new Set(PREV.map(q => q[2]))] } : null;
    const movs = mv.length ? { n: mv.length, msMediana: r1(mv[mv.length >> 1]), msMax: r1(mv[mv.length - 1]), msArrastre: Math.round(tFin - t), msSoltarAQuieto: Math.round(performance.now() - tFin), cuadrosArrastre: cFin - q0, cuadrosDespues: cuadros - cFin } : null;
    return { v, ms, previa, movs, estado: estado() }; } };
})();
