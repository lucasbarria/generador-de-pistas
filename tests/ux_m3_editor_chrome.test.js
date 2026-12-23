// UX M3 (22/12/2026): pincel de terreno en la página real (Chrome headless, index.html compilado; se saltea sin Chrome o sin compilar). Proyecto
// SINTÉTICO de 0,5 km (tools/m8/fixtures.js), arquitectura 2. La corrida larga (más herramientas, tiempos y KN5) es tools/ux_m3/pincel_pagina.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('G.PINCEL = API') ? 'index.html sin compilar con UX M3 (python3 build.py)' : false;

test('UX M3: elevar y suavizar una zona con el mouse y con números: vista previa, camino idéntico, historial y proyecto', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js'), { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.5 }); P.arquitectura = 2; P.ladosIndep = 1;
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  const mouse = (type, p, x = {}) => B.S('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...x });
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    for (const f of ['tools/m8/driver_m8.js', 'tools/ux_m3/pagina.js']) await evaluar(B.S, fs.readFileSync(path.join(ROOT, f), 'utf8'), 30000);
    // 1) sin usar el pincel, el proyecto no lleva el campo
    const ini = await ev(`await loadProject(${JSON.stringify(P)}); await generate(); await __M8.quieto(); $('#viewer').style.display = 'block'; await __M8.OPS.abrirEditor(); const T = edR().total; for (const [k, f, lat] of [['tree', 0.5, 34], ['house', 0.55, 38]]) { const p = edAt(T * f, lat); S.placed.push(obNew(k, { x: p.x, y: p.y, h: p.h })); } obRefresh();
      const n0 = ED.undo.length; document.querySelector('#vpTools button[data-tool="terreno"]').click(); return { campo: 'pincelTerreno' in projectState(), terOpts: 'pincel' in S.live.terOpts, sel: S.sel, ops: [...document.querySelectorAll('#vpParams button[data-pt]')].map(b => b.textContent), prot: $('#ptProt').checked, undo: ED.undo.length - n0 };`, 900000);
    assert.equal(ini.campo, false); assert.equal(ini.terOpts, false); assert.deepEqual(ini.ops, ['Subir', 'Bajar', 'Suavizar', 'Aplanar']); assert.equal(ini.prot, true, 'proteger el camino viene activado'); assert.equal(ini.undo, 0, 'elegir la herramienta no hace nada');

    // 2) elevar arrastrando con el mouse: vista previa sin tocar el modelo; soltar = un comando; camino, texturas, cámara y selección iguales; lo apoyado sigue
    const px = await ev(`__P3.op('s'); __P3.panel('ptR', 18); __P3.panel('ptK', 3); __P3.mirar(edR().total * 0.52, 26); await new Promise(r => setTimeout(r, 900)); window.__A = await __P3.foto(true); window.__u0 = ED.undo.length; return [[-10, 34], [10, 34]].map(([dx, l]) => __P3.pixel(edR().total * 0.52 + dx, l));`);
    assert.ok(px.every(p => p && p.dentro && p.arriba === 'CANVAS'), JSON.stringify(px)); await mouse('mousePressed', px[0]); for (let q = 1; q <= 8; q++) { await mouse('mouseMoved', { x: px[0].x + (px[1].x - px[0].x) * q / 8, y: px[0].y + (px[1].y - px[0].y) * q / 8 }); await sleep(40); } await sleep(1500);
    const aire = await ev(`const V = __P3.vistaH(); let n = 0; for (const [k, h] of V) if (h !== __A.H[k]) n++; window.__pvH = [...V]; return { n, modelo: S.result.ter.H.every((h, k) => h === __A.H[k]), undo: ED.undo.length - __u0, guardado: 'pincelTerreno' in projectState() };`);
    assert.ok(aire.n > 20, 'se ve mientras se arrastra: ' + aire.n); assert.ok(aire.modelo, 'la vista previa no toca el modelo'); assert.equal(aire.undo, 0); assert.equal(aire.guardado, false, 'una pincelada a medio hacer no se guarda');
    await mouse('mouseReleased', px[1]); const s1 = await ev(`await __M8.quieto(); window.__B = await __P3.foto(true); let dif = 0; for (const [k, h] of __pvH) if (h !== __B.H[k]) dif++; window.__N = []; __B.H.forEach((h, k) => { if (h !== __A.H[k]) __N.push(k); }); return { d: __P3.dif(__A, __B), dif, q: __P3.costuras(), undo: ED.undo.length - __u0, t: S.pincelTerreno.t, hist: edOpLabel(ED.undo[ED.undo.length - 1], edSnap()), rug: __P3.rugosidad(__N) };`);
    assert.ok(s1.d.ok && s1.d.camara && s1.d.sel, JSON.stringify(s1.d)); assert.ok(s1.d.max > 2.5 && s1.d.max < 3.05, 'sube lo pedido: ' + s1.d.max); assert.ok(s1.d.puestosAlDia && s1.d.puestos.some(p => p[1] > 1), 'el árbol y la casa se apoyan en la loma: ' + JSON.stringify(s1.d.puestos)); assert.equal(s1.dif, 0, 'vista previa = consolidado'); assert.deepEqual(s1.q, { mal: 0, vista: 0 }); assert.equal(s1.undo, 1); assert.equal(s1.t.length, 1); assert.match(s1.hist, /Terreno: Subir/);

    // 3) suavizar la misma zona con números (sin mouse): vista previa, Aplicar = un comando
    const s2 = await ev(`__P3.op('z'); __P3.panel('ptR', 45); __P3.panel('ptK', 100); __P3.panel('ptKm', edR().total * 0.52 / 1000); __P3.panel('ptLado', 'L'); __P3.panel('ptLat', 34); __P3.panel('ptLargo', 60); $('#ptVer').click(); const pv = !!PT.pv && PT.stats.nodos, msg = $('#ptMsg').textContent; $('#ptGo').click(); await __M8.quieto(); const C = await __P3.foto(true); return { pv, msg, d: __P3.dif(__B, C), q: __P3.costuras(), undo: ED.undo.length - __u0, rug: __P3.rugosidad(__N), alto: Math.max(...__N.map(k => C.H[k] - __A.H[k])) };`);
    assert.ok(s2.pv > 20, 'vista previa con números'); assert.match(s2.msg, /Vista previa/); assert.ok(s2.d.ok, JSON.stringify(s2.d)); assert.deepEqual(s2.q, { mal: 0, vista: 0 }); assert.equal(s2.undo, 2); assert.ok(s2.rug < 0.8 * s1.rug, `más suave: ${s1.rug} → ${s2.rug}`); assert.ok(s2.alto > 1, 'sigue elevada: ' + s2.alto);

    // 4) sobre el camino protegido no hace nada (ni agrega un comando); Esc cancela un trazo a medias
    const s3 = await ev(`__P3.op('b'); __P3.panel('ptR', 8); __P3.panel('ptLat', 0); __P3.panel('ptLargo', 0); $('#ptGo').click(); await __M8.quieto(); return { undo: ED.undo.length - __u0, msg: $('#ptMsg').textContent };`); assert.equal(s3.undo, 2); assert.match(s3.msg, /protegida/);
    await ev(`__P3.panel('ptR', 18); window.__C = await __P3.foto(); document.activeElement.blur();`); await mouse('mousePressed', px[0]); await mouse('mouseMoved', px[1]); await sleep(1200); const es = await ev(`const antes = !!PT.trazo && !!PT.pv; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); const V = __P3.vistaH(); let n = 0; for (const [k, h] of V) if (h !== __C.H[k]) n++; return { antes, n, trazo: PT.trazo };`); await mouse('mouseReleased', px[1]); const es2 = await ev('await __M8.quieto(); return ED.undo.length - __u0'); assert.ok(es.antes); assert.equal(es.n, 0, 'la vista vuelve exacta'); assert.equal(es.trazo, null); assert.equal(es2, 2);

    // 5) deshacer y rehacer de a una; al volver al principio, el terreno es exactamente el de antes
    const h = await ev(`edUndo(false); await __M8.quieto(); const a = S.result.ter.H.every((x, k) => x === __B.H[k]); edUndo(false); await __M8.quieto(); const b = S.result.ter.H.every((x, k) => x === __A.H[k]), sin = S.pincelTerreno === null && !('pincel' in S.live.terOpts) && !('pincelTerreno' in projectState()); edUndo(true); edUndo(true); await __M8.quieto(); const c = S.result.ter.H.every((x, k) => x === __C.H[k]); return { a, b, sin, c, q: __P3.costuras() };`); assert.deepEqual(h, { a: true, b: true, sin: true, c: true, q: { mal: 0, vista: 0 } });

    // 6) guardar, abrir y regenerar = lo editado en vivo; mover el camino después: lo editado queda en su lugar, el camino nuevo queda libre y se avisa
    const g = await ev(`const st = JSON.parse(JSON.stringify(projectState())), H = S.result.ter.H.slice(); await loadProject(st); const cargado = JSON.stringify(S.pincelTerreno) === JSON.stringify(st.pincelTerreno); await generate(); await __M8.quieto(); return { cargado, dif: S.result.ter.H.reduce((n, x, k) => n + (x !== H[k] ? 1 : 0), 0), igual: JSON.stringify(projectState().pincelTerreno) === JSON.stringify(st.pincelTerreno), bytes: JSON.stringify(st.pincelTerreno).length };`, 900000);
    assert.ok(g.cargado && g.igual); assert.equal(g.dif, 0, 'en vivo = regenerar'); assert.ok(g.bytes < 400);
    const m = await ev(`const ll = JSON.stringify(S.pincelTerreno.t.map(s => [s.ll, s.p, s.r, s.k])), r = edR(), i = Math.floor(r.n * 0.52), L = []; const f0 = window.log; window.log = (t, c) => { L.push(String(t)); return f0(t, c); }; edPushUndo(); S.edits.push({ kind: 'shape', d: r.dist[i], r: 90, dx: +(-r.T[i][1] * 12).toFixed(2), dy: +(r.T[i][0] * 12).toFixed(2) }); editsChanged(); await __M8.quieto(); window.log = f0;
      const H = S.result.ter.H.slice(), q = __P3.costuras(), st = JSON.parse(JSON.stringify(projectState())); await loadProject(st); await generate(); await __M8.quieto(); let mx = 0; S.result.ter.H.forEach((x, k) => { mx = Math.max(mx, Math.abs(x - H[k])); }); return { queda: JSON.stringify(S.pincelTerreno.t.map(s => [s.ll, s.p, s.r, s.k])) === ll, aviso: L.filter(t => /pincel/.test(t)), mx, q };`, 900000);
    assert.ok(m.queda, 'las pinceladas no se corren'); assert.equal(m.aviso.length, 1, JSON.stringify(m.aviso)); assert.ok(m.mx < 0.002, 'mover el camino en vivo = regenerar: ' + m.mx); assert.deepEqual(m.q, { mal: 0, vista: 0 });
    assert.deepEqual(B.ev.excepciones, []);
  } finally { await B.cerrar(); }
});
