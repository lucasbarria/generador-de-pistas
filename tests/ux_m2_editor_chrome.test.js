// UX M2 (22/12/2026): edición lateral en la página real (Chrome headless, index.html compilado; se saltea sin Chrome o sin compilar). Proyecto
// SINTÉTICO de 0,8 km (tools/m8/fixtures.js), arquitectura 2, con el modo «tramo lento» forzado (como en ux_m1_editor_chrome). Con los botones,
// números y manijas de la interfaz: crear de un lado = un comando; la vista previa mueve cada vértice lo mismo que la fórmula de la malla
// final y no toca los del otro lado; el otro lado idéntico bit a bit después de consolidar; deshacer / rehacer; guardar y reabrir.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('G.LATERAL = API') ? 'index.html sin compilar con UX M2 (python3 build.py)' : false;

test('UX M2: lado de lomos, baches y huellones con la interfaz: vista previa, otro lado idéntico, historial y proyecto', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js'), { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.8 }); P.arquitectura = 2;
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    await evaluar(B.S, `(() => { const module = { exports: {} }; ${fs.readFileSync(path.join(ROOT, 'tools/ux_m2/lados.js'), 'utf8')}\nwindow.__LD = module.exports; })()`, 30000);
    await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor();
      window.__q = s => document.querySelector('#vpParams ' + s); window.__tool = t => document.querySelector('#vpTools button[data-tool="' + t + '"]').click(); window.__cuadro = () => new Promise(r => requestAnimationFrame(() => r()));
      window.__lados = sinP => __LD.porLado(S.result.res, S.result.meshes.filter(m => m.route && !(sinP && m.stones))); window.__ig = (a, b) => __LD.comparar(a, b).iguales; window.__num = async (k, v) => { ED.rb.msUlt = 1e6; const i = __q('input[data-k="' + k + '"]'); i.value = String(v); i.dispatchEvent(new Event('input')); await __M8.quieto(); edPanel(); };
      window.__A = __lados(); return true;`, 900000);

    // 1) botones de lado solo donde el motor los usa; crear a la derecha = un comando
    const cr = await ev(`const d = edR().dist[Math.floor(edR().n * 0.45)]; __tool('jump'); edSelect(d); edPanel(); const enSalto = !!__q('button[data-lado]'); __tool('bump'); edSelect(d); edPanel();
      const L = [...document.querySelectorAll('#vpParams button[data-lado]')].map(b => b.dataset.lado), n0 = S.edits.length; __q('button[data-lado="R"]').click(); const n1 = S.edits.length, u0 = ED.undo.length; __q('#vpMake').click(); await __M8.quieto(); edPanel();
      const e = window.__e = ED.active, B = __lados(); return { enSalto, L, n0, n1, u: ED.undo.length - u0, e: { ...e }, campos: [...document.querySelectorAll('#vpParams input[data-k]')].map(i => i.dataset.k), izq: __ig(__A.L, B.L), der: __ig(__A.R, B.R), modo: ED_M8C2.stats && ED_M8C2.stats.modo };`);
    assert.equal(cr.enSalto, false, 'el salto no muestra lado'); assert.deepEqual(cr.L, ['', 'L', 'R']); assert.equal(cr.n1, cr.n0, 'elegir el lado no crea nada'); assert.equal(cr.u, 1);
    assert.equal(cr.e.lado, 'R'); assert.ok(['w', 'lat', 'rot'].every(k => cr.campos.includes(k)), cr.campos.join()); assert.ok(cr.izq && !cr.der, JSON.stringify(cr)); assert.equal(cr.modo, 'rango');

    // 2) números: el corrimiento se escribe en positivo y queda de su lado
    const nu = await ev(`await __num('w', 1.6); await __num('lat', 1.8); const B = __lados(); return { e: { ...__e }, izq: __ig(__A.L, B.L) };`);
    assert.equal(nu.e.lat, -1.8); assert.equal(nu.e.w, 1.6); assert.ok(nu.izq);

    // 3) arrastre: la vista previa = la misma fórmula, vértice por vértice; nada del otro lado; un comando; vuelve exacta y consolida
    const dr = await ev(`ED.rb.msUlt = 1e6; edFocusEdit(__e); edRefresh(); const u0 = ED.undo.length, e0 = JSON.parse(JSON.stringify(__e)), r = edR(), g = ED.gz.find(q => q.type === 'up'), gl = ED.gz.find(q => q.type === 'side'); if (!g || !gl) throw new Error('sin manijas');
      const pos = new Map(); for (const m of S.result.meshes) if (m.route && m.ri) pos.set(m, m.v.map(v => v[2])); if (!edStartDrag(g, '3d')) throw new Error('no arrancó'); for (let k = 1; k <= 8; k++) { edApplyDrag(0.04 * k, false); await __cuadro(); } edPreviaAplicar(__e, e0);
      let n = 0, err = 0, otro = 0; const lp = (A, i, u) => A[i] * (1 - u) + A[Math.min(r.n - 1, i + 1)] * u;
      for (const [m, z0] of pos) for (let v = 0; v < m.v.length; v++) { const dz = m.v[v][2] - z0[v]; if (!dz) continue; n++; if (m.rs[v] >= 0) otro++; const i = Math.floor(m.ri[v]), u = m.ri[v] - i, q = [lp(r.dist, i, u), m.rs[v], lp(r.W, i, u) / 2, lp(r.K, i, u), r.ejeMuerto(m.ri[v])]; err = Math.max(err, Math.abs(dz - (LATERAL.z1(__e, ...q) - LATERAL.z1(e0, ...q)))); }
      const previa = !!EDPV.mallas; edEndDrag(); const quedo = EDPV.mallas; await __M8.quieto(); const B = __lados(), k = Math.floor(edR().n * 0.45), z = edR().meshH(__e.d, k, __e.lat) - edR().meshH(__e.d, k, __e.lat, true);
      return { n, err, otro, previa, quedo: !!quedo, u: ED.undo.length - u0, h0: e0.h, h1: __e.h, z, izq: __ig(__A.L, B.L), latManija: gl.lat };`);
    assert.ok(dr.previa && dr.n > 10, 'hubo vista previa: ' + JSON.stringify(dr)); assert.equal(dr.otro, 0, 'la vista previa no toca el otro lado'); assert.ok(dr.err < 1e-9, 'misma fórmula: ' + dr.err);
    assert.equal(dr.u, 1); assert.ok(dr.h1 > dr.h0 + 0.2); assert.ok(Math.abs(dr.z - dr.h1) < 0.03, `la malla consolidada tiene ${dr.z} de ${dr.h1}`); assert.ok(dr.izq); assert.ok(dr.latManija < 0);

    // 4) otro igual a la izquierda, clic por lado, borrar el derecho: el izquierdo no se mueve; deshacer / rehacer de a uno
    const ot = await ev(`__q('#vpOtroLado').click(); await __M8.quieto(); const i = ED.active, B = __lados(); edSelect(__e.d, false, -1); const a = ED.elegido === __e; edSelect(__e.d, false, 1); const b = ED.elegido === i; const n = S.edits.length; edDelete(__e); await __M8.quieto(); const C = __lados(), n2 = S.edits.length;
      edUndo(false); await __M8.quieto(); const D = __lados(), n3 = S.edits.length; edUndo(true); await __M8.quieto(); const E = __lados(); edUndo(false); await __M8.quieto(); return { lado: i.lado, lat: i.lat, a, b, n, n2, n3, izqBorrar: __ig(B.L, C.L), derVuelve: __ig(__A.R, C.R), deshacer: __ig(B.L, D.L) && __ig(B.R, D.R), rehacer: __ig(C.L, E.L) && __ig(C.R, E.R) };`);
    assert.deepEqual([ot.lado, ot.lat], ['L', 1.8]); assert.ok(ot.a && ot.b, 'el clic elige el de su lado'); assert.deepEqual([ot.n2, ot.n3], [ot.n - 1, ot.n]); assert.ok(ot.izqBorrar && ot.derVuelve && ot.deshacer && ot.rehacer, JSON.stringify(ot));

    // 5) huellones: separar en izquierda y derecha, y cambiar uno solo; cinta de vista previa solo de ese lado
    const hu = await ev(`ED.lado = null; const d = edR().dist[Math.floor(edR().n * 0.7)]; __tool('ruts'); ED.active = ED.elegido = null; edSelect(d); edPanel(); __q('#vpMake').click(); await __M8.quieto(); edPanel(); const sep = !!__q('input[data-k="sep"]'); __q('#vpSeparar').click(); await __M8.quieto(); edPanel();
      const R = S.edits.filter(e => e.kind === 'ruts'), B = __lados(); edFocusEdit(R[1]); edPanel(); const campos = [...document.querySelectorAll('#vpParams input[data-k]')].map(i => i.dataset.k); ED.rb.msUlt = 1e6; R[1].D = 0.2; const cinta = edPreviaZona(), s = []; if (cinta) { const lat = __LD.lateral(edR()); EDPZ.grupo.traverse(q => { if (q.geometry) { const a = q.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) s.push(lat(a[i], -a[i + 2]).s); } }); } edPreviaZonaFin(); R[1].D = 0.14; await __num('D', 0.2); const C = __lados();
      return { sep, lados: R.map(e => e.lado), campos, cinta, smax: Math.max(...s), izq: __ig(B.L, C.L), der: __ig(B.R, C.R) };`);
    assert.ok(hu.sep); assert.deepEqual(hu.lados, ['L', 'R']); assert.ok(hu.campos.includes('lat') && !hu.campos.includes('sep')); assert.ok(hu.cinta && hu.smax < 0.01, 'cinta solo a la derecha: ' + hu.smax); assert.ok(hu.izq && !hu.der);

    // 6) guardar y reabrir: mismos campos y misma malla que regenerando todo. Sin las piedras: «Crear huellones» a los dos lados (paso 5) es una
    // edición de las de siempre y su bloque queda con las piedras sin podar hasta regenerar (ya pasaba; IMPLEMENTADO_UX_M2 §6)
    const gu = await ev(`const st = JSON.parse(JSON.stringify(projectState())), B = __lados(true), t = JSON.stringify(st.edits); await loadProject(st); await generate(); await __M8.quieto(); const C = __lados(true); return { ok: JSON.stringify(S.edits) === t && JSON.stringify(projectState().edits) === t, n: st.edits.filter(e => e.lado).length, L: __LD.comparar(B.L, C.L), R: __LD.comparar(B.R, C.R) };`, 900000);
    assert.ok(gu.ok && gu.n === 4, JSON.stringify(gu)); assert.ok(gu.L.iguales && gu.R.iguales, 'editar por rango = regenerar: ' + JSON.stringify(gu));
    assert.deepEqual(B.ev.excepciones, []);
  } finally { await B.cerrar(); }
});
