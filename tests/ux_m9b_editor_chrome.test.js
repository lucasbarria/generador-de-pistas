// UX M9-B (22/12/2026): proyecto nuevo en la página real (Chrome headless, index.html compilado; se saltea sin Chrome o sin compilar), recorrido
// sintético. El ancho de 4 m y el peralte automático llegan a la malla; la herramienta «Peralte» arranca del valor automático, lo que se cambia manda,
// se guarda y se reabre; borrarlo vuelve al automático; la edición en vivo = regenerar. No es una prueba de manejo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('CAMINO_NUEVO') ? 'index.html sin compilar con UX M9-B (python3 build.py)' : false;

test('UX M9-B: 4 m y peralte automático en la malla, herramienta Peralte y Ancho, guardar y reabrir', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js'), { proyectoDe, NUEVO } = require('../tools/ux_m9b/recorridos.js'), P = proyectoDe('enlazadas', NUEVO);
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 900000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    // página recién abierta = proyecto nuevo; «Borrar todo» después de un proyecto viejo también
    const ini = await ev(`window.__c = () => { const o = opt(); return [o.width, o.autoWidth, o.autoBank, projectState().camino ?? null]; }; const a = __c(); const V = ${JSON.stringify(proyectoDe('recta'))}; await loadProject(V); const b = __c(); $('#clear').click(); const c = __c(); $('#undo').click(); return { a, b, c, d: __c() };`);
    assert.deepEqual(ini, { a: [4, false, 4, 2], b: [7, true, 0, null], c: [4, false, 4, 2], d: [7, true, 0, null] });
    const g = await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor();
      // calzada en la estación i, borde a borde, en las mallas
      window.__fila = d => { const r = S.result.res; let i = 0; while (r.dist[i] < d) i++; let a = null, b = null; for (const m of S.result.meshes) { if (!m.road || !m.ri || m.stones) continue; for (let k = 0; k < m.v.length; k++) { if (Math.abs(m.ri[k] - i) > 1e-6) continue; if (!a || m.rs[k] < a[1]) a = [m.v[k], m.rs[k]]; if (!b || m.rs[k] > b[1]) b = [m.v[k], m.rs[k]]; } }
        const w = Math.hypot(b[0][0] - a[0][0], b[0][1] - a[0][1]); return [+w.toFixed(3), +(Math.atan((b[0][2] - a[0][2]) / w) * 180 / Math.PI).toFixed(3)]; };
      window.__Z = S.result.res.zone ? S.result.res.zone.start : 0; window.__pts = [60, 195, 280, 365].map(x => x + __Z); return { sat: !!S.autoW, ang: RGMASK.angosto, f: __pts.map(__fila) };`);
    assert.equal(g.sat, false); assert.equal(g.ang, true); for (const [w] of g.f) assert.ok(Math.abs(w - 4) < 0.01, JSON.stringify(g)); assert.ok(Math.abs(g.f[0][1]) < 0.05 && g.f[1][1] < -3 && g.f[2][1] > 3 && g.f[3][1] < -3, JSON.stringify(g));
    // herramienta «Peralte»: la propuesta es el valor automático de ese lugar; el número escrito manda ahí y no toca las otras curvas
    const h = await ev(`const bt = document.querySelector('#vpTools button[data-tool="bank"]'), visible = !!bt && !bt.classList.contains('adv'); bt.click(); edSelect(__pts[1]); S.sel = { d0: __pts[1] - 25, d1: __pts[1] + 25 }; edRefresh(); edPanel(); const prop = edMake('bank'), u0 = ED.undo.length;
      const g = ED.gz.find(q => q.type === 'up'); if (!g || !edStartDrag(g, '3d')) throw new Error('sin manija de peralte'); edApplyDrag(0.05, false); edEndDrag(); await __M8.quieto(); edPanel(); const n1 = S.edits.filter(q => q.kind === 'bank').length, u1 = ED.undo.length - u0;
      const inp = document.querySelector('#vpParams input[data-k="deg"]'); if (!inp) throw new Error('sin número de grados'); inp.value = '1'; inp.dispatchEvent(new Event('input')); await __M8.quieto(); edPanel(); const f = __pts.map(__fila), st = projectState(); window.__st = st; return { visible, prop, n1, u1, f, guardado: st.edits.filter(q => q.kind === 'bank'), modo: ED_M8C2.stats && ED_M8C2.stats.modo };`);
    assert.ok(h.visible, 'la herramienta se ve en modo Simple'); assert.deepEqual([h.n1, h.u1], [1, 1], 'arrastrar un borde = un cambio');
    assert.equal(h.prop.kind, 'bank'); assert.equal(h.prop.abs, true); assert.ok(Math.abs(h.prop.deg - g.f[1][1]) < 0.3, JSON.stringify(h.prop)); assert.ok(Math.abs(h.f[1][1] - 1) < 0.05, JSON.stringify(h)); assert.deepEqual([h.f[0], h.f[2], h.f[3]], [g.f[0], g.f[2], g.f[3]]); assert.equal(h.guardado.length, 1); assert.equal(h.modo, 'rango');
    // guardar, reabrir y regenerar: la misma calzada que quedó editada en vivo
    const r = await ev(`window.__H = R => { const F = new Float64Array(3), U = new Uint32Array(F.buffer), V = new Set(); /* vértices distintos de la calzada, sin importar el orden de las mallas */ for (const m of R.meshes) if (m.road && !m.stones) for (const v of m.v) V.add(v.join()); let h = 0; for (const t of V) { const v = t.split(','); F[0] = +v[0]; F[1] = +v[1]; F[2] = +v[2]; let q = 7; for (const u of U) { q = Math.imul(q ^ u, 0x85ebca6b); q ^= q >>> 13; } h = h + q | 0; } return [h, V.size]; }; const vivo = __H(S.result); const t = JSON.parse(JSON.stringify(__st)); await loadProject(t); await generate(); await __M8.quieto(); return { c: __c(), f: __pts.map(__fila), vivo, nuevo: __H(S.result) };`);
    assert.deepEqual(r.c, [4, false, 4, 2]); assert.deepEqual(r.f, h.f); assert.deepEqual(r.nuevo, r.vivo);
    // borrar la edición: vuelve el automático. Ancho a mano: 5,5 m en la malla
    const b = await ev(`await __M8.OPS.abrirEditor(); S.edits = S.edits.filter(e => e.kind !== 'bank'); editsChanged(); await __M8.quieto(); const f = __pts.map(__fila); S.edits.push({ kind: 'width', d0: __pts[2] - 20, d1: __pts[2] + 20, w: 5.5 }); editsChanged(); await __M8.quieto(); return { f, w: __pts.map(__fila) };`);
    assert.deepEqual(b.f, g.f); assert.ok(Math.abs(b.w[2][0] - 5.5) < 0.01, JSON.stringify(b)); assert.ok(Math.abs(b.w[1][0] - 4) < 0.01); assert.deepEqual(B.ev.excepciones, []);
  } finally { await B.cerrar(); }
});
