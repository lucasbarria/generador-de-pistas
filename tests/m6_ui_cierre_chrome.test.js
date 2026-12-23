// M6 cierre en Chrome headless, por la interfaz: (1) corregir identificaciones — marcar «Sin identificar» y cambiar la
// categoría, sin tocar la geometría ni los bytes exportados; guardar .rallyproject y reabrirlo con las categorías;
// (2) cancelar la importación A MITAD de la clasificación (por tandas): la página sigue respondiendo, no queda proyecto
// presentado como válido, se sueltan el modelo y las mallas del visor, y la siguiente importación funciona.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const R = require('../src/m6_rallyproject.js');

const ROOT = path.join(__dirname, '..');
const F09 = path.join(ROOT, 'tests', 'fixtures', 'm6', 'f09_geometria_compleja.kn5');
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const INDEX = path.join(ROOT, 'index.html');
const conM6 = fs.existsSync(INDEX) && fs.readFileSync(INDEX, 'utf8').includes('M6CLASIFICADOR') && fs.readFileSync(INDEX, 'utf8').includes('importarAsync');
const salteo = !chromium || !CHROME ? 'sin Playwright/Chrome' : !conM6 ? 'index.html sin la importación por tandas: correr python3 build.py --permitir-faltantes' : false;

function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

test('M6 UI cierre (Chrome): corregir identificaciones (también «Sin identificar») sin tocar bytes, persistencia en .rallyproject, y cancelar la clasificación a mitad', { skip: salteo, timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6uic_'));
  const srv = await servidor();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, acceptDownloads: true });
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.M6UI && typeof Core !== 'undefined', null, { timeout: 60000 });
    await page.click('#m9kn5'); // panel del mapa (UX M9; antes, inicio M8) → «Modificar una pista existente»
    await page.evaluate(() => { HTMLInputElement.prototype.__click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return this.__click(); }; });
    await page.click('#m6EntradaKn5');
    await page.setInputFiles('#m6inKn5', F09);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.pr && s.analisis.fase === 'listo' && v.total > 0 && v.cargando >= v.total; }, null, { timeout: 60000 });

    // ---- (1) corregir: una calzada → «Sin identificar», una cuneta → «Edificios» ----
    await page.click('#m6pasos button[data-paso="corregir"]');
    const ids = await page.evaluate(() => { const o = M6UI.estado().pr.objetos; return { road: o.find(x => x.categoria === 'calzada').id, cun: o.find(x => x.categoria === 'cuneta').id, geo: JSON.stringify(o.map(x => x.overrides)) }; });
    const asignar = async (id, cat) => { await page.evaluate(i => M6UI.elegir([i]), id); await page.selectOption('#m6cat', cat); await page.click('#m6catAplicar'); };
    await asignar(ids.road, 'desconocido');
    await asignar(ids.cun, 'edificio');
    const est = () => page.evaluate(([a, b]) => { const P = M6UI.estado().pr; const o = i => P.objetos.find(x => x.id === i); return { a: [o(a).categoria, o(a).clasificadoPor], b: [o(b).categoria, o(b).clasificadoPor], geo: JSON.stringify(P.objetos.map(x => x.overrides)) }; }, [ids.road, ids.cun]);
    let e1 = await est();
    assert.deepEqual(e1.a, ['desconocido', 'manual']); assert.deepEqual(e1.b, ['edificio', 'manual']);
    assert.equal(e1.geo, ids.geo, 'cambiar la categoría no agrega cambios de geometría');
    // aparece en «Para revisar» (desconocido) y la lista de revisión lo muestra como «Sin identificar»
    assert.ok(await page.evaluate(i => !!document.querySelector(`#m6dud .obj[data-id="${CSS.escape(i)}"]`), ids.road), 'el marcado a mano como desconocido queda para revisar');
    // validar: el KN5 exportado es idéntico al original (solo cambiaron categorías)
    await page.click('#m6pasos button[data-paso="validar"]');
    await page.fill('#m6nombre', 'f09_cat'); await page.click('#m6validar');
    assert.match(await page.innerText('#m6valInfo'), /Validación estática OK/);
    const kn5v = await page.evaluate(() => Array.from(M6UI.estado().validacion.ex.archivos[0].bytes));
    assert.ok(Buffer.from(kn5v).equals(fs.readFileSync(F09)), 'solo categorías: KN5 byte-idéntico al original');
    // guardar el .rallyproject (descarga real) y reabrirlo aportando el KN5
    await page.click('#m6pasos button[data-paso="exportar"]');
    const [dr] = await Promise.all([page.waitForEvent('download'), page.click('#m6rally')]);
    const rp = path.join(dir, 'f09_cat.rallyproject'); await dr.saveAs(rp);
    const pj = JSON.parse(Buffer.from(R.zipLeer(new Uint8Array(fs.readFileSync(rp))).get('proyecto.json')).toString());
    assert.equal(pj.objetos.find(o => o.id === ids.road).categoria, 'desconocido'); assert.equal(pj.objetos.find(o => o.id === ids.cun).clasificadoPor, 'manual');
    await page.click('#m6pasos button[data-paso="importar"]');
    await page.setInputFiles('#m6inAporte', F09);
    await page.setInputFiles('#m6inRally', rp);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.analisis && s.analisis.fase === 'listo' && s.entrada === 'rally' && s.pr && v.cargando >= v.total; }, null, { timeout: 60000 });
    e1 = await est();
    assert.deepEqual(e1.a, ['desconocido', 'manual'], 'persiste al reabrir'); assert.deepEqual(e1.b, ['edificio', 'manual']);
    await page.click('#m6undo');
    assert.deepEqual((await est()).b, ['cuneta', 'auto'], 'deshacer después de reabrir');
    await page.click('#m6redo');

    // ---- (2) cancelar la importación a mitad de la clasificación ----
    const { pistaSintetica } = require('../tools/m6/pista_sintetica.js');
    const grande = path.join(dir, 'sintetica_10km.kn5'); fs.writeFileSync(grande, pistaSintetica(10000).bytes);
    await page.click('#m6pasos button[data-paso="importar"]');
    await page.setInputFiles('#m6inKn5', grande);
    // proyecto anterior soltado al empezar; esperamos a estar DENTRO de la clasificación (con progreso por tandas)
    await page.waitForFunction(() => { const a = M6UI.estado().analisis; return a && a.fase === 'clasificando' && a.paso && a.paso.hecho > 0; }, null, { timeout: 60000 });
    const t0 = Date.now(); const durante = await page.evaluate(() => ({ pr: !!M6UI.estado().pr, txt: document.getElementById('m6progT').textContent, paso: M6UI.estado().analisis.paso }));
    assert.ok(Date.now() - t0 < 1000, 'la página responde mientras clasifica');
    assert.equal(durante.pr, false, 'durante la importación nueva no se presenta el proyecto anterior');
    assert.match(durante.txt, /clasificando componentes/);
    await page.click('#m6cancelar');
    await page.waitForFunction(() => M6UI.estado().analisis && M6UI.estado().analisis.fase === 'error', null, { timeout: 30000 });
    const fin = await page.evaluate(() => {
      const S = M6UI.estado(), V = M6UI.visor();
      return { pr: S.pr, M: S.M, res: S.res, kn5: S.kn5, archivos: S.archivos, ctrl: S.ctrl, sel: S.sel.size, mallas: V.porId.size, renderer: !!V.renderer, codigo: S.analisis.error.codigo,
        txt: document.getElementById('m6pan').innerText, deshabilitados: [...document.querySelectorAll('#m6pasos button')].filter(b => b.disabled).map(b => b.dataset.paso), guardar: document.getElementById('m6guardar').disabled };
    });
    assert.equal(fin.codigo, 'CANCELADO');
    assert.deepEqual([fin.pr, fin.M, fin.res, fin.kn5, fin.archivos, fin.ctrl, fin.sel, fin.mallas, fin.renderer], [null, null, null, null, null, null, 0, 0, false], 'estado limpio: sin proyecto ni referencias');
    assert.match(fin.txt, /Importación cancelada/);
    assert.deepEqual(fin.deshabilitados.sort(), ['comparar', 'corregir', 'editar', 'exportar', 'revisar', 'validar'], 'los pasos que necesitan proyecto quedan deshabilitados');
    assert.equal(fin.guardar, true);
    // la siguiente importación funciona igual que siempre
    await page.click('#m6volver');
    await page.setInputFiles('#m6inKn5', F09);
    await page.waitForFunction(() => { const s = M6UI.estado(), v = M6UI.visor(); return s.pr && s.analisis.fase === 'listo' && v.total > 0 && v.cargando >= v.total; }, null, { timeout: 60000 });
    assert.equal(await page.evaluate(() => M6UI.estado().pr.objetos.length), 34);
    assert.deepEqual(errores, [], 'errores de página');
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
