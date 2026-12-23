// UX M5 (23/12/2026): árboles automáticos con el mouse, el teclado y el panel en la página real (Chrome headless, index.html compilado; se saltea sin
// Chrome o sin compilar). Recorrido y monte SINTÉTICOS de 0,4 km (tools/ux_m5/abrir.js).
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html'), CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('G.ARBED = API') ? 'index.html sin compilar con UX M5 (python3 build.py)' : false;

test('UX M5: elegir, arrastrar, borrar y devolver árboles; historial, Cancelar, goma, camino al lado, Variante y proyecto', { skip: salto, timeout: 1800000 }, async () => {
  const { pagina } = require('../tools/ux_m5/abrir.js'), W = await pagina({ km: 0.4, tierra: 'scrub', heapMB: 3000, chrome: CHROME }), { ev } = W, dif = 'const d = __A5.dif(window.__F0, __A5.foto()), v = __A5.visor();';
  const nada = d => assert.ok(!d.nArb && !d.otras.length && d.ter && !d.bibMenos && !d.bibMas, JSON.stringify(d)), uno = d => assert.ok(d.nArb === 1 && !d.otras.length && d.ter && d.bibMenos <= 1 && d.bibMas <= 1, JSON.stringify(d)), visor = v => assert.deepEqual(v, { mal: 0, sobran: 0 });
  try {
    await W.generar(); assert.equal(await ev('return "arboles" in projectState();'), false, 'sin cambios el proyecto no lleva el campo');

    // 1) tocar un árbol de verdad (3D simple) lo elige y abre «Entorno»; no cambia nada
    const px = await ev(`window.__F0 = __A5.foto(); const T = edR().total, q = window.__q = __A5.buscar(T * 0.5, 16, f => (f & 511) === 5); return await __A5.mirar(q.x, q.y, 24, 0);`); await W.clic(...px);
    const s = await ev(`${dif} return { d, v, sel: ARB.sel, g: EDM9.estado().grupo, n: ED.undo.length, t: document.getElementById('vpSel').textContent, p: document.getElementById('vpParams').innerText };`); nada(s.d); visor(s.v); assert.ok(s.sel, 'eligió un árbol'); assert.equal(s.g, 'entorno'); assert.equal(s.n, 0); assert.match(s.p, /Borrar[\s\S]*Giro[\s\S]*Distancia al medio del camino/);

    // 2) arrastrarlo: vista previa sin tocar el modelo; soltar = un comando; Esc en el medio = nada
    await ev('arbElegir(__q.k); edRefresh(); return 1;'); const a = await ev('return await __A5.mirar(__q.x, __q.y, 24, 0);'), b = [a[0] + 80, a[1] - 40];
    await W.arrastrar(a, b, { soltar: false }); const m = await ev(`${dif} return { d, f: !!(ARB.mov && ARB.mov.fant), a: S.arbolesEd, n: ED.undo.length, g: JSON.stringify(projectState().arboles || null) };`); assert.ok(m.f, 'hay vista previa'); nada(m.d); assert.equal(m.a, null); assert.equal(m.n, 0); assert.equal(m.g, 'null', 'un autoguardado en el medio no guarda el arrastre');
    await W.tecla('Escape', 27); await W.soltar(b); const e = await ev(`${dif} return { d, v, a: S.arbolesEd, n: ED.undo.length, mov: ARB.mov };`); nada(e.d); visor(e.v); assert.deepEqual([e.a, e.n, e.mov], [null, 0, null]);
    await ev('arbElegir(__q.k); edRefresh(); return 1;'); await W.arrastrar(a, b); const mv = await ev(`${dif} const q = arbInfo(__q.k), px = __A5.px(q.x, q.y); return { d, v, n: ED.undo.length, q: [q.x - __q.x, q.y - __q.y], px, u: ED.undo.length, h: document.getElementById('edState').textContent, sel: ARB.sel };`); uno(mv.d); visor(mv.v); assert.equal(mv.n, 1); assert.ok(Math.hypot(...mv.q) > 1, 'se movió'); assert.ok(Math.hypot(mv.px[0] - b[0], mv.px[1] - b[1]) < 14, `quedó donde se soltó: ${mv.px} / ${b}`); assert.match(mv.h, /sin confirmar/); assert.equal(mv.sel, await ev('return __q.k;'));
    assert.match(await ev(`document.getElementById('edHistB').click(); const t = document.getElementById('edHist').innerText; document.getElementById('edHistB').click(); return t;`), /Árbol movido/);

    // 3) deshacer y rehacer con los botones; Supr; Cancelar; Confirmar
    await ev(`window.__F1 = __A5.foto(); document.getElementById('edUndoB').click(); await __A5.quieto(); return 1;`); nada(await ev(`${dif} return d;`)); await ev(`document.getElementById('edRedoB').click(); await __A5.quieto(); return 1;`); nada(await ev('return __A5.dif(__F1, __A5.foto());'));
    await ev(`edConfirm(); arbElegir(__q.k); edRefresh(); document.activeElement.blur(); return 1;`); await W.tecla('Delete', 46); const su = await ev(`const d = __A5.dif(__F1, __A5.foto()); return { d, q: ARBED.grupo(S.arbolesEd, arbF()).q.length, t: document.getElementById('vpSum').textContent };`); uno(su.d); assert.equal(su.q, 2); assert.equal(su.t, 'Borrado');
    await ev(`document.getElementById('edCancel').click(); await __A5.quieto(); return 1;`); nada(await ev('return __A5.dif(__F1, __A5.foto());')); // vuelve a lo confirmado: movido
    const au = await ev(`await saveAutoNow(); return JSON.stringify(projectState().arboles) === JSON.stringify(S.arbolesEd) && projectState().arboles.g.length === 1;`); assert.ok(au);

    // 4) el lugar de un borrado se toca (cruz roja) y se vuelve a poner; giro
    const cr = await ev(`arbElegir(__q.k); edRefresh(); __A5.boton('#arbDel'); arbElegir(null); edRefresh(); return await __A5.mirar(__q.x, __q.y, 24, 0.5);`); await W.clic(...cr); assert.equal(await ev('return ARB.sel;'), await ev('return __q.k;')); await ev(`__A5.boton('#arbVuelve'); return 1;`); nada(await ev(`${dif} return d;`));
    const gi = await ev(`__A5.boton('[data-arbr="15"]'); __A5.boton('[data-arbr="15"]'); ${dif} return { d, r: arbInfo(__q.k).e.r, p: arbInfo(__q.k).e.p || null };`); uno(gi.d); assert.deepEqual([gi.r, gi.p], [30, null]);

    // 5) goma: saca enteros los de la zona (también los de la biblioteca) y ↶ los devuelve exactos
    const go = await ev(`__A5.entorno(); window.__F2 = __A5.foto(); const p = edAt(edR().total * 0.5, 14); edPushUndoPlaced(); OB.radius = 12; OB.type = 'erase'; OB.paint = { erase: true }; obPaintAt(p.x, p.y, true); OB.onUp({}, false); const d = __A5.dif(__F2, __A5.foto()), v = __A5.visor(); edUndo(false); await __A5.quieto(); return { d, v, f: __A5.dif(__F2, __A5.foto()) };`); assert.ok(go.d.nArb > 0 && go.d.bibMenos >= 1 && !go.d.otras.length, JSON.stringify(go.d)); visor(go.v); nada(go.f);

    // 6) el camino y el terreno al lado: el cambio sigue, apoyado en el suelo; los avisos
    const ca = await ev(`OB.type = 'select'; arbElegir(__q.k); edRefresh(); __A5.num('#arbLat', 14); const a0 = JSON.stringify(S.arbolesEd), q = arbInfo(__q.k), d0 = edNearestD(q.x, q.y).d, pie = () => { const h = arbEnv(S.result).suelo(q.x, q.y); let z = 1e9; for (const p of arbF().cache.get(__q.k).piezas) if (!p.physOnly) for (const v of p.v) z = Math.min(z, v[2]); return z - h; }, p0 = pie();
      edPushUndo(); S.edits.push({ kind: 'width', d0: d0 - 20, d1: d0 + 20, w: 7, ramp: 8 }); editsChanged(); await __A5.quieto(); const p1 = pie(), v1 = __A5.visor(); edPushUndo(); PT.op = 's'; PT.r = 20; PT.ks = 2; pincelConsolidar(pincelArmar([[q.x + 3, q.y + 3]])); await __A5.quieto(); const p2 = pie(), v2 = __A5.visor(); return { igual: JSON.stringify(S.arbolesEd) === a0, p0, p1, p2, v1, v2 };`);
    assert.ok(ca.igual); visor(ca.v1); visor(ca.v2); for (const p of [ca.p1, ca.p2]) assert.ok(Math.abs(p - ca.p0) < 0.02, JSON.stringify(ca));
    const av = await ev(`const z = () => VALID.run(S.result).zones.filter(z => z.type === 'árbol en el camino').length, z0 = z(), d = edNearestD(arbInfo(__q.k).x, arbInfo(__q.k).y).d; __A5.num('#arbLat', 0.5); const m1 = ARB.msg, z1 = z(); S.edits.push({ kind: 'barr', d0: d - 15, d1: d + 15, tipo: 'guard', side: 'both', off: 0.7 }); editsChanged(); await __A5.quieto(); const hw = edAt(d).hw; edPanel(); __A5.num('#arbLat', +(hw + 0.7).toFixed(1)); return { z0, m1, z1, m2: ARB.msg, z2: z() };`);
    assert.match(av.m1, /sobre el camino/); assert.match(av.m2, /encima de una barrera/); assert.deepEqual([av.z0, av.z1, av.z2], [0, 1, 1]);

    // 7) guardar, abrir y generar = lo editado; con otra Variante no se aplica a nadie y se avisa; un proyecto viejo abre igual
    await ev(`while (ED.undo.length) edUndo(false); await __A5.quieto(); arbElegir(__q.k); edRefresh(); __A5.num('#arbLat', 11); const p = edAt(edR().total * 0.6, 20); arbDespejar(p.x, p.y, 20); return 1;`);
    const st = await ev(`window.__V = __A5.foto(); return JSON.stringify(projectState());`), P = JSON.parse(st); assert.ok(P.arboles.g[0].q.length >= 4 && P.arboles.g[0].m.length === 1);
    // (el camino de antes del ensanche no vuelve a poner los árboles que tapó: se compara lo editado)
    await W.generar(P); const re = await ev(`const F = __A5.foto(), g = ARBED.grupo(S.arbolesEd, arbF()); return { g: JSON.stringify(S.arbolesEd), mov: F.A.get(__q.k) === __V.A.get(__q.k) && F.A.has(__q.k), q: g.q.length / 2, hay: Array.from({ length: g.q.length / 2 }, (_, i) => F.A.has(g.q[2 * i] + ',' + g.q[2 * i + 1])).some(x => x), v: __A5.visor(), n: ED.undo.length };`); assert.equal(re.g, JSON.stringify(P.arboles)); assert.ok(re.mov, 'el movido, idéntico'); assert.equal(re.hay, false); visor(re.v);
    const viejo = { ...P }; delete viejo.arboles; await W.generar(viejo); await ev('window.__F3 = __A5.foto(); return 1;'); const V2 = JSON.parse(st); V2.inputs.variante = '2'; await W.generar(V2); const va = await ev(`const F = __A5.foto(), q = { aj: ARBED.ajenos(S.arbolesEd, arbF()), l: __A5.log(/otro bosque/).length, act: ARBED.activo(S.result) }; __A5.entorno(); q.p = document.getElementById('vpParams').innerText; return q;`);
    assert.ok(va.aj >= 3 && va.l >= 1 && !va.act, JSON.stringify(va)); assert.match(va.p, /otro recorrido o Variante/);
    assert.deepEqual(W.B.ev.excepciones, []);
  } finally { await W.cerrar(); }
});
