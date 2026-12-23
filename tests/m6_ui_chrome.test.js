// M6 integración: la sección «Pistas existentes» en Chrome headless, MANEJADA POR LA INTERFAZ (inputs de archivo,
// botones, clics en el visor). Flujo: importar f09 (solo KN5) → revisar → corregir una identificación (con deshacer y
// rehacer) → elegir una malla con clic en el visor 3D → editar una zona (previsualizar + aplicar) → sección transversal →
// comparar → validar → exportar el ZIP (descarga real) → tools/kn5_preflight.py → guardar .rallyproject → reabrirlo
// aportando el KN5 → reexportar idéntico. Además: la generación normal sigue igual (Core del bundle = src/core.js, sin
// errores de página, projectState no levanta controles de M6) y el modo A usa la misma proyección que app.js.
// Validación ESTÁTICA: no hay Assetto Corsa en este entorno.
// Capturas: M6_CAPTURAS=<carpeta> guarda capturas JPEG livianas de cada paso.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const L = require('../src/kn5_lector.js');
const EJE = require('../src/m6_eje.js');
const R = require('../src/m6_rallyproject.js');
const Core = require('../src/core.js');

const ROOT = path.join(__dirname, '..');
const F09 = path.join(ROOT, 'tests', 'fixtures', 'm6', 'f09_geometria_compleja.kn5');
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const INDEX = path.join(ROOT, 'index.html');
const conM6 = fs.existsSync(INDEX) && fs.readFileSync(INDEX, 'utf8').includes('G.M6UI = {');
const salteo = !chromium || !CHROME ? 'sin Playwright/Chrome' : !conM6 ? 'index.html sin M6: correr python3 build.py --permitir-faltantes' : false;
const CAPT = process.env.M6_CAPTURAS || null;

function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
const preflight = f => { try { return execFileSync('python3', [path.join(ROOT, 'tools/kn5_preflight.py'), f], { encoding: 'utf8' }); } catch (e) { return String(e.stdout) + String(e.stderr); } };
const crudo = (M, n) => Buffer.from(M.fuente.subarray(n.vOff, n.iOff + n.ni * 2));
function hashRuta(C) {
  const pts = []; for (let i = 0; i <= 30; i++) pts.push([i * 10, 20 * Math.sin(i / 5)]);
  const r = C.buildRoute({ pts, closed: false, width: 7, height: (x, y) => 0.02 * x + Math.sin(y / 30), hSmooth: 5, lines: false, ditch: true, terrRes: 4, shoulder: 2 });
  return r.meshes.map(m => m.name + '|' + m.mat + '|' + m.v.length + '|' + m.f.length + '|' + m.v.reduce((a, v) => a + v[0] * 0.37 + v[1] * 0.11 + v[2], 0).toFixed(6)).join(';');
}

test('M6 UI (Chrome): importar f09 por la interfaz, clasificar, corregir, editar una zona, exportar + preflight, .rallyproject ida y vuelta; la generación normal no cambia', { skip: salteo, timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6ui_'));
  const srv = await servidor();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, acceptDownloads: true });
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    let nCap = 0; const captura = async n => { if (CAPT) { fs.mkdirSync(CAPT, { recursive: true }); await page.screenshot({ path: path.join(CAPT, `${String(++nCap).padStart(2, '0')}_${n}.jpg`), type: 'jpeg', quality: 55 }); } };
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.M6UI && typeof Core !== 'undefined', null, { timeout: 60000 });
    await page.click('#m9kn5'); // panel del mapa (UX M9; antes, inicio M8) → «Modificar una pista existente»

    // ---- la generación normal sigue igual ----
    const gen = await page.evaluate(src => {
      const C = (0, eval)('Core'), f = new Function('C', src.replace(/^function hashRuta\(C\) \{|\}$/g, ''));
      const st = projectState();
      return { hash: f(C), botonGenerar: !!document.getElementById('gen'), buildKN5: typeof buildKN5, showPreview: typeof showPreview,
        inputsM6: Object.keys(st.inputs).filter(k => /^m6/.test(k)), seccion: !!document.getElementById('m6Seccion') };
    }, hashRuta.toString());
    assert.equal(gen.hash, hashRuta(Core), 'Core.buildRoute del bundle = src/core.js');
    assert.ok(gen.botonGenerar && gen.buildKN5 === 'function' && gen.showPreview === 'function');
    assert.deepEqual(gen.inputsM6, [], 'el proyecto del generador no guarda controles de M6');
    assert.ok(gen.seccion, 'sección «Pistas existentes» en el panel');
    // modo A en el navegador: misma proyección y claves que app.js (keyLL + Core.makeProj)
    const mA = await page.evaluate(() => {
      const pj = { app: 'generador-de-pistas', mode: 'route', inputs: { traceMode: 'pick' }, pick: { path: ['f:-54.6262612,-67.2421884', '43520512.25,87064191.50', 'f:-54.6300000,-67.2300000'] } };
      const a = M6PISTAJSON.ejeLocal(pj, { keyLL, makeProj: Core.makeProj }), b = M6PISTAJSON.ejeLocal(pj);
      return { a: a.puntos, b: b.puntos };
    });
    assert.ok(mA.a && mA.a.length === 3); mA.a.forEach((p, i) => assert.ok(Math.hypot(p[0] - mA.b[i][0], p[1] - mA.b[i][1]) < 0.01));

    // ---- 1 · Importar solamente KN5 (desde el botón del panel) ----
    await page.evaluate(() => { HTMLInputElement.prototype.__click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return this.__click(); }; });
    await page.click('#m6EntradaKn5');
    assert.ok(await page.isVisible('#m6'), 'se abre la sección');
    await captura('importar');
    await page.setInputFiles('#m6inKn5', F09);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.pr && v.total > 0 && v.cargando >= v.total; }, null, { timeout: 60000 });
    const an = await page.evaluate(() => ({ paso: M6UI.estado().paso, txt: document.getElementById('m6pan').innerText, modo: M6UI.estado().pr.origen.modo, mallas: M6UI.visor().porId.size, objetos: M6UI.estado().pr.objetos.length, visibles: M6UI.estado().pr.objetos.filter(o => o.visible).length }));
    assert.equal(an.paso, 'analizar'); assert.equal(an.modo, 'B');
    assert.match(an.txt, /Modo B — solamente KN5/); assert.match(an.txt, /34 mallas|mallas/);
    assert.equal(an.mallas, an.visibles, 'carga diferida: solo las mallas visibles se arman en el visor');
    await captura('analizar');

    // ---- 3 · Revisar ----
    await page.click('#m6aRevisar');
    const rev = await page.evaluate(() => ({ cats: document.querySelectorAll('#m6cats details').length, filas: document.querySelectorAll('#m6pan table tr').length - 1, txt: document.getElementById('m6pan').innerText }));
    assert.ok(rev.cats >= 3, `categorías: ${rev.cats}`); assert.ok(rev.filas >= 8, 'informe de recuperabilidad'); assert.match(rev.txt, /Inferido|Recuperado/);
    // resaltar una categoría y alambre: controles conectados al visor
    await page.selectOption('#m6vres', 'calzada'); await page.click('#m6vwire');
    const vis = await page.evaluate(() => { const S = M6UI.estado(), V = M6UI.visor(); const o = S.pr.objetos.find(x => x.categoria !== 'calzada' && V.porId.get(x.id)); const c = S.pr.objetos.find(x => x.categoria === 'calzada' && V.porId.get(x.id)); return { atenuado: V.porId.get(o.id).material.opacity, calzada: V.porId.get(c.id).material.opacity, wire: V.porId.get(c.id).material.wireframe }; });
    assert.ok(vis.atenuado < 0.2 && vis.calzada === 1 && vis.wire);
    await captura('revisar_resaltar_calzada');
    await page.click('#m6vwire'); await page.selectOption('#m6vres', '');
    // clic en el visor elige la malla que está debajo del cursor
    const pt = await page.evaluate(() => {
      const V = M6UI.visor(), S = M6UI.estado(), ob = S.pr.objetos.find(o => o.categoria === 'calzada' && V.porId.get(o.id));
      M6UI.encuadrar([ob.id]);
      const m = V.porId.get(ob.id); m.geometry.computeBoundingSphere(); const c = m.geometry.boundingSphere.center.clone().project(V.camera), r = V.renderer.domElement.getBoundingClientRect();
      return { x: r.left + (c.x + 1) / 2 * r.width, y: r.top + (1 - c.y) / 2 * r.height };
    });
    await page.waitForTimeout(100);
    await page.mouse.click(pt.x, pt.y);
    const sel1 = await page.evaluate(([x, y]) => ({ sel: [...M6UI.estado().sel], bajo: M6UI.elegirEn(x, y) }), [pt.x, pt.y]);
    assert.equal(sel1.sel.length, 1, 'un clic elige una malla'); assert.equal(sel1.sel[0], sel1.bajo);
    await page.click('#m6vtodo'); await page.evaluate(() => M6UI.encuadrar(null));

    // ---- 4 · Corregir una identificación (deshacer y rehacer desde la barra) ----
    await page.click('#m6pasos button[data-paso="corregir"]');
    const dud = await page.evaluate(() => { const d = document.querySelector('#m6dud .obj'); return d ? d.dataset.id : null; });
    const idCorr = dud || await page.evaluate(() => M6UI.estado().pr.objetos.find(o => o.categoria === 'talud').id);
    await page.evaluate(id => M6UI.elegir([id]), idCorr);
    const catAntes = await page.evaluate(id => M6UI.estado().pr.objetos.find(o => o.id === id).categoria, idCorr);
    const catNueva = catAntes === 'auxiliar' ? 'edificio' : 'auxiliar';
    await page.selectOption('#m6cat', catNueva); await page.click('#m6catAplicar');
    const corr = () => page.evaluate(id => { const o = M6UI.estado().pr.objetos.find(x => x.id === id); return [o.categoria, o.clasificadoPor]; }, idCorr);
    assert.deepEqual(await corr(), [catNueva, 'manual']);
    await page.click('#m6undo'); assert.equal((await corr())[0], catAntes, 'deshacer');
    await page.click('#m6redo'); assert.deepEqual(await corr(), [catNueva, 'manual'], 'rehacer');
    await captura('corregir');

    // ---- 5 · Editar una zona: elevar 0,5 m entre 60 y 90 m (previsualizar, aplicar) ----
    await page.click('#m6pasos button[data-paso="editar"]');
    await page.fill('#m6d0', '60'); await page.fill('#m6d1', '90'); await page.dispatchEvent('#m6d1', 'change');
    await page.selectOption('#m6gtipo', 'elevar'); await page.fill('#m6dy', '0.5');
    const antesHist = await page.evaluate(() => M6UI.estado().pr.historial.entradas.length);
    await page.click('#m6gPrev');
    const pv = await page.evaluate(() => { const S = M6UI.estado(); return { ids: S.pv.afectados.map(a => a.id), previa: [...M6UI.visor().porId.values()].filter(m => m.userData.previa).length, txt: document.getElementById('m6pvInfo').innerText, hist: S.pr.historial.entradas.length }; });
    assert.ok(pv.ids.length >= 3 && pv.previa === pv.ids.length && pv.hist === antesHist, 'la vista previa no cambia el proyecto');
    assert.match(pv.txt, /objeto\(s\) cambian/);
    const sec = await page.evaluate(() => M6UI.seccion(75)); assert.ok(sec.segmentos > 5, 'sección transversal con la vista previa');
    await captura('editar_previa_y_seccion');
    await page.click('#m6gAplicar');
    const ap = await page.evaluate(() => { const S = M6UI.estado(); return { hist: S.pr.historial.entradas.length, mod: S.pr.objetos.filter(o => o.overrides.geometria.length).map(o => o.id), previa: [...M6UI.visor().porId.values()].filter(m => m.userData.previa).length }; });
    assert.equal(ap.hist, antesHist + 1); assert.deepEqual(ap.mod.sort(), pv.ids.slice().sort()); assert.equal(ap.previa, 0);
    // el visor muestra la geometría editada: un vértice de la zona subió 0,5 m
    const dyVisor = await page.evaluate(id => {
      const S = M6UI.estado(), V = M6UI.visor(), ob = S.pr.objetos.find(o => o.id === id), n = S.M.mallas[ob.origen.indiceMalla], g = KN5LECTOR.mallaGeometria(S.M, n), pa = V.porId.get(id).geometry.attributes.position.array;
      const eje = M6EJE.crear(S.pr.eje.puntos); let best = null;
      for (let i = 0; i < n.nv; i++) { const w = KN5LECTOR.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]), q = M6EJE.proyectar(eje, w[0], w[2]); if (q.s > 65 && q.s < 85) { best = pa[i * 3 + 1] - w[1]; break; } }
      return best;
    }, pv.ids.find(id => /ROAD/.test(id)) || pv.ids[0]);
    assert.ok(Math.abs(dyVisor - 0.5) < 1e-3, `el visor no refleja la edición (dy ${dyVisor})`);

    // ---- 6 · Comparar ----
    await page.click('#m6aComparar');
    await page.click('#m6verOrig');
    const orig = await page.evaluate(id => { const S = M6UI.estado(), V = M6UI.visor(), ob = S.pr.objetos.find(o => o.id === id), n = S.M.mallas[ob.origen.indiceMalla], g = KN5LECTOR.mallaGeometria(S.M, n), pa = V.porId.get(id).geometry.attributes.position.array; let d = 0; for (let i = 0; i < n.nv; i++) d = Math.max(d, Math.abs(pa[i * 3 + 1] - KN5LECTOR.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2])[1])); return d; }, pv.ids[0]);
    assert.ok(orig < 1e-4, 'ver el original muestra la geometría sin editar');
    await page.click('#m6verOrig'); await page.click('#m6verCambios');
    await captura('comparar_cambios');

    // ---- 7 · Validar (nombre nuevo obligatorio) ----
    await page.click('#m6aValidar');
    await page.fill('#m6nombre', 'f09_geometria_compleja');
    assert.match(await page.innerText('#m6nombreInfo'), /nombre de la pista original/);
    await page.fill('#m6nombre', 'f09_m6_ui');
    await page.click('#m6validar');
    const val = await page.innerText('#m6valInfo');
    assert.match(val, /Validación estática OK/); assert.match(val, /No reemplaza probar la pista en Assetto Corsa/);
    await captura('validar');

    // ---- 8 · Exportar (descarga real) + preflight ----
    await page.click('#m6aExportar');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#m6zip')]);
    const zipPath = path.join(dir, 'f09_m6_ui.zip'); await dl.saveAs(zipPath);
    assert.equal(dl.suggestedFilename(), 'f09_m6_ui.zip');
    const z = R.zipLeer(new Uint8Array(fs.readFileSync(zipPath)));
    assert.ok(z.has('f09_m6_ui/f09_m6_ui.kn5') && z.has('f09_m6_ui/m6_informe_validacion.txt') && z.has('f09_m6_ui/models.ini'));
    assert.match(Buffer.from(z.get('f09_m6_ui/m6_informe_validacion.txt')).toString(), /NO se probó en Assetto Corsa/);
    const pf = preflight(zipPath); assert.match(pf, /PREFLIGHT: OK/, pf);
    const O = L.leer(new Uint8Array(fs.readFileSync(F09))), K = L.leer(z.get('f09_m6_ui/f09_m6_ui.kn5')), tocados = new Set(pv.ids);
    assert.equal(K.mallas.length, O.mallas.length);
    for (const n of O.mallas) { const k = K.mallas.find(x => x.id === n.id); assert.ok(k, n.id); assert.equal(crudo(O, n).equals(crudo(K, k)), !tocados.has(n.id), `${n.id}: ${tocados.has(n.id) ? 'tenía que cambiar' : 'no se tocó y cambió'}`); }
    await captura('exportar');

    // ---- .rallyproject: guardar (sin redistribuir el KN5) y reabrir aportando el KN5 ----
    const [dr] = await Promise.all([page.waitForEvent('download'), page.click('#m6rally')]);
    const rpPath = path.join(dir, 'f09.rallyproject'); await dr.saveAs(rpPath);
    const man = JSON.parse(Buffer.from(R.zipLeer(new Uint8Array(fs.readFileSync(rpPath))).get('manifest.json')).toString());
    assert.ok(!man.entradas.some(e => e.tipo === 'kn5-original') && man.excluidos.some(e => /KN5 original/.test(e.motivo)), 'sin autorización el KN5 no viaja');
    const histAntes = await page.evaluate(() => JSON.stringify(M6UI.estado().pr.historial));
    await page.click('#m6pasos button[data-paso="importar"]');
    await page.setInputFiles('#m6inRally', rpPath);
    await page.waitForFunction(() => M6UI.estado().analisis && M6UI.estado().analisis.fase === 'error', null, { timeout: 30000 });
    assert.match(await page.innerText('#m6pan'), /no incluye el KN5 original/);
    await page.click('#m6volver');
    await page.setInputFiles('#m6inAporte', F09);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.analisis && s.analisis.fase === 'listo' && s.entrada === 'rally' && v.cargando >= v.total; }, null, { timeout: 60000 });
    assert.equal(await page.evaluate(() => JSON.stringify(M6UI.estado().pr.historial)), histAntes, 'el historial vuelve completo');
    await page.click('#m6pasos button[data-paso="validar"]');
    await page.fill('#m6nombre', 'f09_m6_ui'); await page.click('#m6validar');
    assert.match(await page.innerText('#m6valInfo'), /Validación estática OK/);
    const kn5b = await page.evaluate(() => Array.from(M6UI.estado().validacion.ex.archivos[0].bytes));
    assert.ok(Buffer.from(kn5b).equals(Buffer.from(z.get('f09_m6_ui/f09_m6_ui.kn5'))), 'reabierto y reexportado: KN5 idéntico');
    // se sigue editando después de reabrir: deshacer la zona vuelve al KN5 original
    await page.click('#m6undo'); await page.click('#m6undo');
    await page.evaluate(() => M6UI.irA('validar')); await page.fill('#m6nombre', 'f09_sin_cambios'); await page.click('#m6validar');
    const kn5c = await page.evaluate(() => Array.from(M6UI.estado().validacion.ex.archivos[0].bytes));
    assert.ok(Buffer.from(kn5c).equals(fs.readFileSync(F09)), 'deshecho todo, el KN5 exportado es idéntico al original');

    // ---- cerrar libera el visor ----
    await page.click('#m6cerrar');
    assert.equal(await page.evaluate(() => M6UI.visor().renderer), null);
    assert.deepEqual(errores, [], 'errores de página');
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('M6 UI (Chrome): «Importar con proyecto original» con la carpeta f10 (webkitdirectory): modo A, eje del proyecto, textura y agarre por separado (modo avanzado), Lua fuera, preflight OK', { skip: salteo, timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6uiA_')), carpeta = path.join(dir, 'f10_proyecto');
  fs.cpSync(path.join(ROOT, 'tests', 'fixtures', 'm6', 'f10_proyecto'), carpeta, { recursive: true });
  fs.copyFileSync(F09, path.join(carpeta, 'f10_proyecto.kn5'));
  const srv = await servidor();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, acceptDownloads: true });
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.M6UI, null, { timeout: 60000 });
    await page.click('#m9kn5'); // panel del mapa (UX M9; antes, inicio M8) → «Modificar una pista existente»
    await page.evaluate(() => { const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return c.call(this); }; });
    await page.click('#m6EntradaProyecto');
    await page.setInputFiles('#m6inDir', carpeta);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.pr && v.total > 0 && v.cargando >= v.total; }, null, { timeout: 60000 });
    const txt = await page.innerText('#m6pan');
    assert.match(txt, /Modo A — KN5 \+ proyecto original/); assert.match(txt, /surfaces\.ini/); assert.match(txt, /Lua \(desactivados/);
    const st = await page.evaluate(() => { const p = M6UI.estado().pr; return { modo: p.origen.modo, eje: p.eje.fuente, keys: p.superficies.lista.length, rutas: M6UI.estado().archivos.map(a => a.ruta).sort() }; });
    assert.equal(st.modo, 'A'); assert.equal(st.eje, 'proyecto'); assert.ok(st.keys >= 5);
    assert.ok(st.rutas.includes('data/surfaces.ini') && st.rutas.includes('f10_proyecto.kn5'), 'rutas relativas a la carpeta elegida: ' + st.rutas.join(','));
    // modo avanzado: aparecen los valores de surfaces.ini
    await page.click('#m6pasos button[data-paso="editar"]');
    assert.equal(await page.isVisible('#m6fr'), false, 'en modo simple no se muestran los valores físicos');
    await page.check('#m6adv');
    assert.equal(await page.isVisible('#m6fr'), true);
    assert.equal(await page.isVisible('#m6'), true, 'el modo avanzado de M6 no choca con el modo simple del generador');
    const ids = ['/f09_geometria_compleja/10002ROAD', '/f09_geometria_compleja/10004ROAD'];
    await page.evaluate(x => M6UI.elegir(x), ids);
    // apariencia: textura de ripio en la selección (material derivado; no toca el agarre)
    await page.selectOption('#m6tex', 'zz_gravel.dds'); await page.click('#m6texAplicar');
    // física: FRICTION 0,75 solo para la selección → KEY nueva (la ROAD la usan otras mallas)
    await page.selectOption('#m6key', 'ROAD'); await page.fill('#m6fr', '0.75'); await page.click('#m6frPrev');
    assert.match(await page.innerText('#m6frInfo'), /KEY nueva/);
    await page.click('#m6frAplicar');
    const ed = await page.evaluate(() => { const p = M6UI.estado().pr; return { hist: p.historial.entradas.map(e => e.op), nueva: p.superficies.lista.find(s => s.nuevo), mats: p.objetos.filter(o => o.overrides.material).map(o => o.id) }; });
    assert.deepEqual(ed.hist, ['cambiarTextura', 'definirSuperficie', 'cambiarSuperficie']);
    assert.equal(ed.nueva.claves.FRICTION, '0.75'); assert.deepEqual(ed.mats.sort(), ids.slice().sort());
    // validar y exportar (Lua sin activar)
    await page.click('#m6pasos button[data-paso="validar"]');
    assert.equal(await page.isChecked('#m6lua'), false);
    await page.fill('#m6nombre', 'f10_m6_ui'); await page.click('#m6validar');
    assert.match(await page.innerText('#m6valInfo'), /Validación estática OK/);
    await page.click('#m6aExportar');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#m6zip')]);
    const zipPath = path.join(dir, 'f10_m6_ui.zip'); await dl.saveAs(zipPath);
    const z = R.zipLeer(new Uint8Array(fs.readFileSync(zipPath)));
    assert.ok(![...z.keys()].some(k => /\.lua$|ext_config/.test(k)), 'el Lua y ext_config no viajan sin activarlos');
    const surf = L.leerSurfaces(Buffer.from(z.get('f10_m6_ui/data/surfaces.ini')).toString());
    assert.equal(surf.find(s => s.key === ed.nueva.key).friction, 0.75); assert.equal(surf.find(s => s.key === 'ROAD').friction, 0.9, 'la KEY original no cambia');
    assert.match(Buffer.from(z.get('f10_m6_ui/models.ini')).toString(), /^FILE=f10_m6_ui\.kn5$/m);
    const K = L.leer(z.get('f10_m6_ui/f10_m6_ui.kn5'));
    assert.ok(K.mallas.some(n => n.nombre === '10002' + ed.nueva.key), 'la malla física elegida usa la KEY nueva');
    assert.equal(K.materiales[K.mallas.find(n => n.nombre === '10001ROAD').material].nombre, 'zz_asphalt', 'lo no elegido conserva su material');
    const pf = preflight(zipPath); assert.match(pf, /PREFLIGHT: OK/, pf);
    assert.deepEqual(errores, [], 'errores de página');
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('M6 UI (Chrome): un .rallyproject con HTML en sus textos se muestra escapado (sin XSS) y uno con historial __proto__ se rechaza sin contaminar', { skip: salteo, timeout: 300000 }, async () => {
  const I = require('../src/m6_importador.js'), P = require('../src/m6_proyecto.js'), ED = require('../src/m6_edicion.js');
  const kn5 = new Uint8Array(fs.readFileSync(F09)), enc = new TextEncoder(), dec = new TextDecoder();
  const X = n => `<img src=x onerror="window.__xss=(window.__xss||0)+1;window.__xssDe='${n}'">`;
  const armar = mut => {
    const r = I.importar({ archivos: [{ ruta: 'f09.kn5', bytes: kn5 }] }); ED.cambiarCategoria(r.proyecto, [r.proyecto.objetos[0].id], 'auxiliar');
    const z = R.zipLeer(R.guardar(r.proyecto, { kn5, autorizarRedistribucion: true }));
    const pj = JSON.parse(dec.decode(z.get('proyecto.json'))); mut(pj);
    const pb = enc.encode(JSON.stringify(pj)), man = JSON.parse(dec.decode(z.get('manifest.json')));
    const e = man.entradas.find(x => x.ruta === 'proyecto.json'); e.sha256 = P.sha256(pb); e.bytes = pb.length;
    const ent = [{ ruta: 'manifest.json', bytes: enc.encode(JSON.stringify(man)) }]; for (const [k, v] of z) if (k !== 'manifest.json') ent.push({ ruta: k, bytes: k === 'proyecto.json' ? pb : v });
    return R.zipEscribir(ent);
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6uiX_'));
  const conHtml = path.join(dir, 'html.rallyproject'), conProto = path.join(dir, 'proto.rallyproject');
  fs.writeFileSync(conHtml, armar(pj => {
    // textos que el formato admite (strings) pero que llegan a la pantalla: sector, ids de sector, informe, historial, nombre
    const id = pj.sectores[0].id; pj.sectores[0].id = X('sectores.id');
    for (const o of pj.objetos) if (o.sector === id) o.sector = X('objetos.sector');
    pj.recuperabilidad.componentes[0].componente = X('componente'); pj.recuperabilidad.componentes[0].detalle = X('detalle'); pj.recuperabilidad.componentes[0].falta = X('falta');
    pj.recuperabilidad.avisos = [X('aviso')]; pj.historial.entradas[0].descripcion = X('historial'); pj.origen.nombrePista = 'p"><img src=x onerror=window.__xss=9>';
    pj.objetos[0].motivos = [X('motivo')];
  }));
  fs.writeFileSync(conProto, armar(pj => { pj.historial.entradas.push({ n: 9, op: 'x', descripcion: 'x', cambios: [{ ruta: ['__proto__', 'contaminado'], antes: null, despues: 'SI' }] }); }));
  const srv = await servidor();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.M6UI, null, { timeout: 60000 });
    await page.click('#m9kn5'); // panel del mapa (UX M9; antes, inicio M8) → «Modificar una pista existente»
    await page.evaluate(() => M6UI.abrir('kn5'));
    // historial con __proto__: se rechaza con mensaje y el prototipo queda limpio
    await page.setInputFiles('#m6inRally', conProto);
    await page.waitForFunction(() => M6UI.estado().analisis && M6UI.estado().analisis.fase === 'error', null, { timeout: 30000 });
    assert.match(await page.innerText('#m6pan'), /ruta inválida o peligrosa/);
    assert.equal(await page.evaluate(() => ({}).contaminado), undefined);
    await page.click('#m6volver');
    // HTML en los textos: se abre y se ve como texto en todos los pasos
    await page.setInputFiles('#m6inRally', conHtml);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.analisis && s.analisis.fase === 'listo' && v.cargando >= v.total; }, null, { timeout: 60000 });
    await page.check('#m6adv');
    const textos = [];
    for (const paso of ['analizar', 'revisar', 'corregir', 'editar', 'comparar', 'validar', 'exportar']) {
      await page.evaluate(p => M6UI.irA(p), paso);
      if (paso === 'revisar') await page.evaluate(() => document.querySelectorAll('#m6pan details').forEach(d => { d.open = true; }));
      if (paso === 'corregir') await page.evaluate(() => M6UI.elegir([M6UI.estado().pr.objetos[0].id]));
      if (paso === 'editar') { await page.selectOption('#m6sector', { index: 1 }); await page.fill('#m6d0', '0'); await page.fill('#m6d1', '60'); await page.click('#m6gPrev'); }
      await page.waitForTimeout(150);
      textos.push(await page.innerText('#m6pan'));
    }
    const todo = textos.join('\n');
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'se ejecutó HTML del archivo: ' + await page.evaluate(() => window.__xssDe));
    assert.equal(await page.evaluate(() => document.querySelectorAll('#m6 img').length), 0, 'ningún <img> inyectado en la sección');
    for (const n of ['componente', 'detalle', 'falta', 'objetos.sector', 'sectores.id', 'historial']) assert.ok(todo.includes(`window.__xssDe='${n}'`), `«${n}» se ve como texto`);
    assert.equal(await page.evaluate(() => ({}).contaminado), undefined);
    assert.deepEqual(errores, [], 'errores de página');
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
