// UX M9: el recorrido en la página real (Chrome headless, index.html compilado; se saltea sin Chrome o sin compilar), con clics y toques de
// verdad. Las calles, la ruta OSRM y las fallas son SIMULADAS (tools/ux_m9/red.js): no son caminos reales ni depende de Internet.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const IDX = path.join(__dirname, '..', 'index.html'), CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const skip = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('W.M9 = {') ? 'index.html sin compilar con UX M9 (python3 build.py)' : false;
const { pagina } = require('../tools/ux_m9/pagina.js'), { redSimulada, ll } = require('../tools/ux_m9/red.js');
const EST = `const e = M9.estado(), t = id => document.getElementById(id).textContent; return { t: t('m9est'), d: t('m9det'), msg: t('m9msg'), prop: t('m9prop'), km: S.routeGeom && S.routeGeom.length > 1 ? routeLen() : 0, n: G.path.length, gen: document.getElementById('m9gen').disabled, gen2: document.getElementById('gen').disabled, mot: t('m9mot'), alts: e.alts.map(a => a.texto), letras: e.alts.map(a => a.letra), m: e.alts.map(a => a.m), p: e.propuesta, listo: e.listo, herr: e.herr, path: G.path.slice() };`;
async function abrir(op, x = {}) { const W = await pagina({ red: redSimulada(op), ...x }); W.est = () => W.ev(EST); W.ver = async (p, z = 14) => { await W.ev(`map.setView(${JSON.stringify(p)}, ${z}, { animate: false })`); await W.sleep(1800); }; return W; }
const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} ≠ ${b}`);

test('M9 recorrido a mano: largada, avance solo, cruces, llegada donde sea, deshacer y rehacer', { skip, timeout: 600000 }, async () => {
  const W = await abrir({}); try {
    let e = await W.est(); assert.equal(await W.ev(`return document.getElementById('m8ini').style.display`), 'none', 'nada tapa el mapa'); assert.equal(e.gen, true); assert.equal(e.gen2, true); assert.match(e.mot, /Falta el recorrido/);
    await W.ev(`document.getElementById('m9gen').click(); document.getElementById('gen').click(); await M9.generar();`); assert.equal(await W.ev(`return !!S.result || INICIO_M8.ui.estado().corriendo`), false, 'sin recorrido no genera nada'); assert.equal((await W.est()).n, 0, 'ni inventa un recorrido');
    await W.ver(ll(300, 200)); await W.clicMapa(ll(-250, 30)); e = await W.est(); assert.equal(e.n, 1); assert.equal(e.t, '¿Para qué lado arranca?'); assert.deepEqual(e.alts, ['Hacia el este', 'Hacia el oeste']); assert.match(e.mot, /por dónde sigue/);
    await W.clicMapa(ll(-120, 14)); e = await W.est(); cerca(e.km, 0.252, 0.01); assert.deepEqual(e.alts, ['Izquierda', 'Derecho', 'Derecha']); assert.deepEqual(e.letras, ['A', 'B', 'C']); assert.equal(e.gen, false);
    await W.clic('.m9alt:nth-child(2)'); e = await W.est(); cerca(e.km, 1.82, 0.02, 'sigue solo hasta el cruce (pasa el borde de una tesela y una curva sin preguntar)'); assert.equal(e.alts.length, 3); const tres = e.path;
    await W.clic('#m9des'); e = await W.est(); cerca(e.km, 0.252, 0.01); await W.clic('#m9reh'); assert.deepEqual((await W.est()).path, tres);
    // clic en la letra del mapa (no en el panel)
    const p = await W.ev(`const r = document.querySelectorAll('.m9pin')[2].getBoundingClientRect(); return [r.x + 22, r.y + 22];`); await W.clicXY(...p); e = await W.est(); cerca(e.km, 1.82 + 0.93, 0.03); assert.equal(e.t, 'Se terminó el camino'); assert.equal(e.alts.length, 0, 'no ofrece volver para atrás');
    // llegada en la mitad de una calle, sin Shift; después la largada
    await W.clicMapa(ll(800, 60)); await W.clic('.m9pop button:nth-child(1)'); e = await W.est(); assert.equal(e.listo, true); cerca(e.km, 1.09, 0.02); assert.equal(e.t, 'Recorrido listo'); assert.equal(e.alts.length, 0);
    await W.clicMapa(ll(200, 75)); await W.clic('.m9pop button:nth-child(2)'); e = await W.est(); cerca(e.km, 0.63, 0.03); assert.equal(e.listo, true);
    await W.ev(`document.activeElement.blur(); window.dispatchEvent(new Event('focus'));`); for (const [k, km] of [['z', 1.09], ['z', 2.75], ['y', 1.09]]) { await W.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', ctrlKey: true, bubbles: true }))`); cerca((await W.est()).km, km, 0.03, 'Ctrl+' + k); }
    // seguir marcando desde una llegada puesta en medio de la calle: se puede volver a elegir
    await W.ev(`[...document.querySelectorAll('#m9acc button')].find(b => /Seguir marcando/.test(b.textContent)).click()`); e = await W.est(); assert.deepEqual(e.alts, ['Seguir por este camino']); await W.clic('.m9alt'); cerca((await W.est()).km, 1.82, 0.02);
    // camino que no sale de la punta: propone cómo llegar, no lo toma solo
    const antes = (await W.est()).path; await W.clicMapa(ll(30, 950)); e = await W.est(); assert.equal(e.p && e.p.tipo, 'grafo', JSON.stringify(e)); assert.deepEqual(e.path, antes); assert.equal(e.gen, true); assert.match(e.mot, /propuesta/); await W.ev(`[...document.querySelectorAll('#m9prop button')].find(b => /Descartar/.test(b.textContent)).click()`); assert.deepEqual((await W.est()).path, antes);
    await W.clicMapa(ll(30, 950)); await W.clic('#m9prop .prim'); e = await W.est(); assert.ok(e.km > 3.3, String(e.km)); assert.equal(e.p, null);
    await W.clic('#m9bor'); assert.equal((await W.est()).n, 0); await W.clic('#m9des'); assert.ok((await W.est()).km > 3.3, 'borrar se puede deshacer');
    // clic en el vacío: dice qué hacer y no cambia nada
    const n = (await W.est()).n; await W.clicMapa(ll(-900, 900)); e = await W.est(); assert.equal(e.n, n); assert.notEqual(e.msg, ''); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});

test('M9 propuestas: OSRM se ve, se cambia y se acepta; si falla no hay recta; tramo por kilómetros solo como propuesta', { skip, timeout: 600000 }, async () => {
  const op = {}, W = await abrir(op); try {
    await W.ver(ll(300, 200)); await W.ev(`document.getElementById('m9ayu').open = true`); await W.clic('#m9osrm'); await W.clicMapa(ll(-250, 30)); await W.clicMapa(ll(1300, 215)); await W.sleep(500);
    let e = await W.est(); assert.equal(e.p.tipo, 'osrm'); assert.ok(e.p.hay); assert.equal(e.n, 0, 'todavía no es el recorrido'); assert.equal(e.gen, true); assert.match(e.prop, /Ruta sugerida/); const m1 = e.p.m;
    await W.clicMapa(ll(600, -500)); await W.sleep(500); e = await W.est(); assert.ok(e.p.m > m1 + 300, 'punto de paso'); assert.equal(op.pedidas.filter(u => /osrm/.test(u)).pop().split('driving/')[1].split('?')[0].split(';').length, 3);
    op.osrm = 'caido'; await W.clicMapa(ll(900, 700)); await W.sleep(800); e = await W.est(); assert.equal(e.p.hay, false, 'sin línea'); assert.match(e.prop, /No se dibujó nada/); assert.equal(e.n, 0); assert.equal(e.gen, true); assert.equal(await W.ev(`return document.querySelectorAll('#m9prop .prim').length && /Probar de nuevo/.test(document.querySelector('#m9prop .prim').textContent)`), true);
    op.osrm = 'lejos'; await W.clic('#m9prop .prim'); await W.sleep(800); e = await W.est(); assert.match(e.prop, /850 m/); op.osrm = 'ok'; await W.clic('#m9prop .prim'); await W.sleep(1200); e = await W.est(); assert.ok(e.n > 3); assert.equal(e.listo, true); assert.equal(e.gen, false);
    await W.clic('#m9des'); assert.equal((await W.est()).n, 0, 'deshacer saca la propuesta aceptada');
    // modo experto «Ruta automática» con el servicio caído: tampoco queda una recta
    op.osrm = 'sinruta'; const x = await W.ev(`M9.experto(true); $('#traceMode').value = 'auto'; $('#traceMode').onchange(); addWp({ lat: ${ll(0, 0)[0]}, lng: ${ll(0, 0)[1]} }); addWp({ lat: ${ll(900, 0)[0]}, lng: ${ll(900, 0)[1]} }); await new Promise(r => setTimeout(r, 1200)); const o = { n: S.routeGeom.length, info: $('#routeInfo').textContent, gen: $('#gen').disabled }; $('#clear').click(); $('#traceMode').value = 'pick'; $('#traceMode').onchange(); M9.experto(false); return o;`);
    assert.equal(x.n, 0); assert.match(x.info, /No se marcó ningún recorrido/); assert.equal(x.gen, true);
    // tramo por kilómetros: propuesta, otra propuesta, aceptar; deshacer
    await W.clic('#m9ayu [data-km="5"]'); await W.sleep(600); e = await W.est(); assert.equal(e.p.tipo, 'auto'); cerca(e.p.m, 5000, 5); assert.equal(e.n, 0); assert.match(e.prop, /no sigue caminos reales/); assert.equal(e.gen, true);
    await W.clic('#m9prop .prim'); e = await W.est(); cerca(e.km, 5, 0.01); assert.equal(e.gen, false); assert.ok(e.path.every(k => k.startsWith('f:'))); await W.clic('#m9des'); assert.equal((await W.est()).n, 0);
    await W.ev(`document.getElementById('m9kmIn').value = '61'`); await W.clic('#m9auto'); assert.match((await W.est()).msg, /máximo es 60/); assert.deepEqual(await W.ev(`return [...document.querySelectorAll('#m9ayu [data-km]')].map(b => b.dataset.km)`), ['5', '10', '20', '40', '50']); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});

test('M9 sin calles, con las teselas caídas y con el mapa lejos: dice qué pasa y deja dibujar', { skip, timeout: 600000 }, async () => {
  const op = { teselas: 'caidas' }, W = await abrir(op); try {
    await W.ver(ll(300, 200)); await W.sleep(3000); let e = await W.est(); assert.match(e.d, /No se pudieron bajar las calles/); op.teselas = 'ok'; await W.ev(`document.querySelector('#m9acc .prim').click()`); await W.sleep(1500); e = await W.est(); assert.match(e.d, /Tocá el camino donde empieza/);
    await W.ver(ll(300, 200), 10); await W.clicMapa(ll(300, 200)); await W.sleep(1800); e = await W.est(); assert.equal(await W.ev('return map.getZoom()'), 15, 'tocar de lejos acerca'); assert.equal(e.n, 0);
    await W.ver(ll(15000, 9000)); e = await W.est(); assert.match(e.d, /no tiene calles/); await W.ev(`[...document.querySelectorAll('#m9acc button')].find(b => /Dibujar sin calles/.test(b.textContent)).click()`);
    for (const p of [[14500, 9000], [14800, 9150], [15200, 9100]]) await W.clicMapa(ll(...p)); e = await W.est(); assert.equal(e.n, 3); cerca(e.km, 0.74, 0.02); assert.equal(e.gen, false); await W.clic('#m9des'); assert.equal((await W.est()).n, 2); assert.equal(await W.ev(`return $('#freePts').checked`), false, 'no deja prendido el control de Experto'); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});

test('M9 en el teléfono (390 × 844, táctil): se marca con toques y los botones se pueden tocar', { skip, timeout: 600000 }, async () => {
  const W = await abrir({}, { movil: [390, 844] }); try {
    await W.ver(ll(200, 100)); const r = await W.ev(`const m = map.getContainer().getBoundingClientRect(); return [m.width, m.height, document.documentElement.scrollWidth, getComputedStyle(document.getElementById('v2tabs')).display]`); assert.equal(r[0], 390); assert.ok(r[1] > 380, 'mapa: ' + r[1]); assert.ok(r[2] <= 390, 'sin scroll horizontal'); assert.equal(r[3], 'none');
    await W.clicMapa(ll(-250, 40)); let e = await W.est(); assert.equal(e.n, 1, JSON.stringify(e)); await W.clic('.m9alt'); e = await W.est(); assert.equal(e.alts.length, 3); await W.clicMapa(ll(-130, 15)); const h = await W.ev(`return [...document.querySelectorAll('.m9pop button, .m9alt, .m9pin, #m9gen')].map(b => b.getBoundingClientRect().height)`); assert.ok(h.length >= 9 && h.every(x => x >= 42), JSON.stringify(h)); await W.clic('.m9pop button'); assert.equal((await W.est()).listo, true); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});

test('M9 panel: un solo nombre, sin controles técnicos, GPS de referencia, Experto sin «Otros» y sin perder controles; proyectos abiertos sin tocar', { skip, timeout: 600000 }, async () => {
  const { proyecto } = require('../tools/m8/fixtures.js'), W = await abrir({}); try {
    const vis = `const vis = e => !!e && e.offsetParent !== null;`, TEC = ['traceMode', 'avoidMain', 'findAlt', 'stA', 'stB', 'goStage', 'loadNet', 'freePts', 'sideRoads', 'closed', 'drawRect', 'loadWays', 'pickSpawn', 'reconName', 'autoWidth', 'width', 'autobank', 'biome', 'density', 'agua_dens', 'saveProjArq2'];
    const s = await W.ev(`${vis} document.querySelectorAll('#m9 details').forEach(d => d.open = true); const v = [...document.querySelectorAll('aside input, aside select, aside textarea')].filter(vis).map(e => e.id || e.type); return { v, nombres: [...document.querySelectorAll('aside label')].filter(vis).filter(l => /nombre/i.test(l.textContent)).map(l => l.textContent.trim()), tec: ${JSON.stringify(TEC)}.filter(i => vis(document.getElementById(i))), gps: document.querySelector('#m9gps .mut').textContent };`);
    assert.deepEqual(s.tec, []); assert.deepEqual(s.nombres, ['Nombre de la pista']); assert.ok(s.v.length <= 4, JSON.stringify(s.v)); assert.match(s.gps, /No cambia el trazado/);
    // GPS: no cambia el recorrido y dice cuánto coincide
    await W.ver(ll(300, 200)); await W.clicMapa(ll(-250, 30)); await W.clicMapa(ll(-120, 14)); const a = await W.est(); const gpx = n => `<gpx><trk><trkseg>${Array.from({ length: 60 }, (_, i) => { const p = ll(-250 + i * 5, 30 - i * 0.6 + n); return `<trkpt lat="${p[0]}" lon="${p[1]}"><ele>${100 + i / 10}</ele></trkpt>`; }).join('')}</trkseg></trk></gpx>`;
    const g = async n => W.ev(`await $('#gpsRef').onchange({ target: { files: [new File([${JSON.stringify(gpx(n))}], 'prueba.gpx')], value: '' } }); await new Promise(r => setTimeout(r, 1300)); return document.getElementById('m9gpsT').textContent;`);
    assert.match(await g(0), /prueba\.gpx: coincide con el (9\d|100) %/); assert.match(await g(900), /no pasa cerca/); assert.deepEqual((await W.est()).path, a.path, 'el GPX no toca el recorrido');
    // ida y vuelta a Experto: los nodos vuelven a su lugar, el recorrido y los valores no cambian, no queda depósito
    const x = await W.ev(`${vis} const foto = () => JSON.stringify([...document.querySelectorAll('aside input[id], aside select[id], aside textarea[id]')].filter(e => e.type !== 'file').map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value]).sort()); const f0 = foto(), n0 = document.querySelectorAll('aside [id]').length, casa = () => { const p = $('#tname').closest('.v2step'); return p && p.id; };
      M9.experto(true); UIV2.irA('recorrido'); const o = { casa: casa(), panel: vis(document.getElementById('m9')), trace: vis($('#traceMode')), coord: vis($('#stA')), alt: vis($('#findAlt')) }; UIV2.setModo('diag'); o.coordD = vis($('#stA')); o.altD = vis($('#findAlt')); const T = [...document.querySelectorAll('.v2grupo > h3')].map(h => h.firstChild.textContent); o.otros = T.filter(t => /Otros|Sin clasificar/.test(t)); UIV2.irA('entorno'); o.fis = vis($('#fisBox')) && vis($('#hueBox'));
      o.sueltos = [...document.querySelectorAll('aside > section')].filter(s => s.id !== 'm9' && s.querySelector('input, select, button, textarea')).map(s => s.id || s.textContent.trim().slice(0, 30)); document.querySelector('#v2bar [data-m=simple]').click(); return { ...o, igual: foto() === f0, ids: document.querySelectorAll('aside [id]').length === n0, vuelve: vis(document.getElementById('m9')) && vis($('#tname')), n: G.path.length };`);
    assert.deepEqual(x, { casa: 'v2p-proyecto', panel: false, trace: true, coord: false, alt: false, coordD: true, altD: true, otros: [], fis: true, sueltos: [], igual: true, ids: true, vuelve: true, n: a.n });
    // proyecto abierto: el panel lo muestra y no escribe ningún control; elegir piso cambia solo lo del piso
    const P = proyecto({ tipo: 'recto', km: 0.3 }); P.inputs.surface = 'auto'; P.inputs.m7ext = 'larga'; P.inputs.agua_clima = 'lluvia';
    const y = await W.ev(`await loadProject(${JSON.stringify(P)}); await new Promise(r => setTimeout(r, 1200)); const st = projectState(), o = { sup: st.inputs.surface, ext: st.inputs.m7ext, agua: st.inputs.agua_clima, arq: 'arquitectura' in st, piso: document.querySelectorAll('#m9 [data-piso][aria-checked=true]').length, path: JSON.stringify(st.pick.path) === ${JSON.stringify(JSON.stringify(P.pick.path))}, gen: document.getElementById('m9gen').disabled }; document.querySelector('[data-piso=barro]').click(); const s2 = projectState().inputs; return { ...o, sup2: s2.surface, ext2: s2.m7ext, agua2: s2.agua_clima };`);
    assert.deepEqual(y, { sup: 'auto', ext: 'larga', agua: 'lluvia', arq: false, piso: 0, path: true, gen: false, sup2: 'barro', ext2: 'larga', agua2: 'lluvia' }); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});

test('M9 de punta a punta: marcar 0,5 km, generar, ver en 3D, revisar, cambiar el recorrido, guardar y reabrir = la misma pista', { skip, timeout: 1800000 }, async () => {
  const W = await abrir({}); try {
    await W.ver(ll(300, 200)); await W.clicMapa(ll(-250, 30)); await W.clicMapa(ll(-120, 14)); await W.clic('.m9alt:nth-child(2)'); await W.clicMapa(ll(300, 112)); await W.clic('.m9pop button'); const e = await W.est(); cerca(e.km, 0.57, 0.03); await W.clic('[data-piso=tierra]');
    const H = `const h = [S.result.ter.H.length, S.result.ter.H.reduce((a, b) => a + b, 0), S.result.meshes.length]; for (const m of S.result.meshes) { let s = 0; for (const v of m.v) s += v[0] * 3 + v[1] * 5 + v[2] * 7; h.push(m.name, m.mat, m.v.length, s); } return JSON.stringify(h);`;
    await W.clic('#m9gen'); for (let k = 0; k < 600; k++) { await W.sleep(1000); if (await W.ev(`return !INICIO_M8.ui.estado().corriendo`)) break; }
    const r = await W.ev(`await new Promise(r => setTimeout(r, 1500)); return { res: !!S.result, visor: $('#viewer').style.display, t: document.getElementById('m9resT').textContent, tres: ['m9edi', 'm9rev', 'm9baj'].every(i => { const b = document.getElementById(i); return b.offsetParent !== null && b.getBoundingClientRect().bottom < innerHeight; }), editor: ED.panelOn, nombre: $('#tname').value, sup: opt().surface, dens: [$('#density').value, $('#density').dataset.origen], arq: S.arq, prog: INICIO_M8.ui.estado().progreso.fin };`);
    assert.deepEqual(r, { res: true, visor: 'block', t: 'Tu tramo está generado.', tres: true, editor: false, nombre: 'Tramo 0,6 km tierra', sup: 'tierra', dens: ['0', 'zona'], arq: 2, prog: 'ok' });
    await W.clic('#m9rev'); assert.match(await W.ev(`return document.getElementById('m9revT').textContent`), /Correcto|para revisar|No se pudo/); const h1 = await W.ev(H);
    await W.ev(`window.__st = JSON.parse(JSON.stringify(projectState())); $('#closeViewer').click(); M9.deshacer(); await new Promise(r => setTimeout(r, 2300));`); assert.match(await W.ev(`return document.getElementById('m9resT').textContent`), /generá de nuevo/, 'avisa que la pista quedó vieja');
    await W.ev(`await loadProject(__st); await generate();`); assert.equal(await W.ev(H), h1, 'guardar y reabrir da la misma pista'); assert.deepEqual(W.excepciones, []);
  } finally { await W.cerrar(); }
});
