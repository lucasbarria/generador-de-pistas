// REABRIR-40KM (22/12/2026): reabrir (o volver a generar) en la misma página arranca con la memoria de la primera generación, y una
// generación que falla deja el proyecto entero. En Chrome headless con el index.html compilado (se saltea sin Chrome o sin compilar),
// proyecto SINTÉTICO de 0,8 km en la estepa al sur de Río Grande (no es un camino real ni Parque Nacional), arquitectura 2:
// - al empezar a bajar la elevación el tramo anterior ya no vive (WeakRef) y la memoria viva es la de ese mismo punto la 1.ª vez;
// - lo mismo con «Generar» (sin abrir nada), también con una vista previa del tramo viejo a medio armar, y repetido: no se acumula;
// - abrir sin generar conserva el tramo que estaba y rearma su vista una sola vez;
// - sin recorrido, generar avisa y NO suelta lo que había;
// - si falla la elevación, o corta el guardia de memoria a mitad de camino: el recorrido y las ediciones siguen, el autoguardado los tiene,
//   no queda nada a medio armar y el siguiente intento termina;
// - el driver del banco (op async) no retiene el tramo viejo.
// En node: la cuenta del camino cede el hilo adentro de costados, cordón y huellas (ahí mira el guardia).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('TEX_TRAMO') ? 'index.html sin compilar con REABRIR-40KM (python3 build.py)' : false;

test('reabrir y generar de nuevo sueltan el tramo anterior antes de la elevación; una falla deja el proyecto entero', { skip: salto, timeout: 1800000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.8 }); P.arquitectura = 2;
  const B = await abrir({ html: IDX, root: process.env.GP_ROOT_TEXTURAS || ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 900000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 120)); return r.valor; };
  const vivoMB = async () => { for (let i = 0; i < 2; i++) { await B.S('HeapProfiler.collectGarbage'); await sleep(300); } const h = await B.S('Runtime.getHeapUsage'); return (h.usedSize + (h.backingStorageSize || 0)) / 1e6; };
  // corre js (sin esperar) y se frena en DEM.load, con la pila vacía, para medir con GC pedido por CDP
  const hastaElevacion = async js => {
    await ev(`window.__fin = null; window.__alto = false; const f = DEM.load; DEM.load = async function () { DEM.load = f; window.__alto = true; await new Promise(r => { window.__seguir = r; }); return f.apply(this, arguments); };
      (async () => { ${js} })().then(() => { __fin = 'ok'; }, e => { __fin = String(e && e.message || e); }); return true;`);
    for (let t = 0; t < 600; t++) { if (await ev('return window.__alto || window.__fin;')) break; await sleep(300); }
    assert.equal(await ev('return window.__alto;'), true, 'no llegó a la elevación: ' + await ev('return window.__fin;'));
    const r = { mb: await vivoMB(), viejo: await ev('return window.__W ? __W.filter(w => w.deref()).length : 0;') };
    await ev('__seguir(); return true;'); for (let t = 0; t < 3000; t++) { if (await ev('return window.__fin;')) break; await sleep(300); }
    assert.equal(await ev('return window.__fin;'), 'ok'); return r; };
  const anotar = `const R = S.result; window.__W = [R, R.res, R.ter, S.live, S.stripCtx, ...R.meshes, ...R.res.meshes].map(x => new WeakRef(x)); return __W.length;`;
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/estabilidad/driver_pagina.js'), 'utf8'), 30000);
    await ev(`window.__P = ${JSON.stringify(P)}; return true;`);
    const m1 = await hastaElevacion('await loadProject(__P); await generate(); await __EB.quieto();');
    await ev(`await __EB.op('abrirEditor'); await __EB.op('confirmarGuardar'); return true;`);
    const fin1 = await vivoMB();
    assert.ok(await ev(anotar) > 100);
    const m2 = await hastaElevacion(`await __EB.op('reabrir');`); // como el banco
    assert.equal(m2.viejo, 0, 'objetos del tramo anterior vivos al bajar la elevación (reabrir)');
    const nEd = await ev(`return S.edits.length;`); assert.ok(nEd > 0);
    await ev(anotar);
    // con una vista del tramo viejo a medio armar (textura nueva; a 40 km tarda minutos): antes, al terminar, volvía a retener el tramo
    const m3 = await hastaElevacion(`const f = pvAdd; let n = 0; pvAdd = function () { if (!MEMGEN.activo) { n++; const t = performance.now(); while (performance.now() - t < 20); } return f.apply(this, arguments); };
      refreshPreviewTextures(); await new Promise(r => setTimeout(r, 200)); S.base = null; await generate(); await __EB.quieto(); pvAdd = f; window.__nVieja = n;`);
    assert.equal(await ev(`return PVGRASS.R === S.result && PV.group.children.length === S.result.meshes.length;`), true, 'la vista no es la del tramo nuevo');
    const nVieja = await ev('return __nVieja;'); assert.ok(nVieja > 0 && nVieja < 300, 'mallas de la vista vieja armadas: ' + nVieja);
    // abrir sin generar: el tramo que estaba se conserva y su vista se rearma UNA vez
    const una = await ev(`const f = pvAdd, R = S.result; let n = 0; pvAdd = function () { n++; return f.apply(this, arguments); }; await loadProject(JSON.parse(__EB.guardado)); await PV.vista; pvAdd = f; return { n, m: R.meshes.length, igual: S.result === R, g: PV.group.children.length };`);
    assert.ok(una.igual && una.n === una.m && una.g === una.m, 'abrir sin generar: ' + JSON.stringify(una)); // «Generar» otra vez, bajando la elevación
    assert.equal(m3.viejo, 0, 'objetos del tramo anterior vivos al bajar la elevación (Generar)');
    const fin3 = await vivoMB();
    console.log('# memoria viva (MB) en la elevación:', m1.mb.toFixed(0), m2.mb.toFixed(0), m3.mb.toFixed(0), '· al terminar:', fin1.toFixed(0), fin3.toFixed(0));
    // las texturas comunes (no del tramo) que la 1.ª generación dejó cargadas siguen: margen fijo, que no crece con el largo ni con las vueltas
    assert.ok(m2.mb < fin1 * 0.75, `reabrir empieza con ${m2.mb} MB (al terminar había ${fin1})`);
    assert.ok(m3.mb < m2.mb + 15, `se acumula: ${m2.mb} → ${m3.mb} MB`); assert.ok(fin3 < fin1 * 1.1 + 15, `al terminar ${fin1} → ${fin3} MB`);

    // sin recorrido: avisa y no suelta nada
    const sin = await ev(`const g = S.routeGeom, R = S.result; S.routeGeom = null; let e = null; try { await generate(); } catch (x) { e = x.message; busy(false); } S.routeGeom = g; return { e, igual: S.result === R, mallas: R.meshes.length };`);
    assert.match(sin.e, /dos puntos/); assert.ok(sin.igual && sin.mallas > 100, 'sin recorrido soltó el tramo: ' + JSON.stringify(sin));

    const estado = `const st = projectState(); return JSON.stringify([st.edits, st.pick, st.placed, st.inputs]);`, antes = await ev(estado);
    const limpio = `return { r: S.result, l: S.live, c: S.stripCtx, tex: Object.keys(TEX).filter(k => TEX_TRAMO.test(k)).length, g: PV.group.children.length, gen: $('#gen').disabled, activo: MEMGEN.activo, base: !!S.base };`;
    // falla la elevación
    const f1 = await ev(`localStorage.clear(); lastAuto = ''; const f = DEM.load; DEM.load = async () => { throw new Error('sin red'); }; S.base = null; let e = null; $('#gen').onclick(); for (let i = 0; i < 400 && !/sin red/.test($('#log').textContent); i++) await new Promise(r => setTimeout(r, 100)); DEM.load = f;
      return { log: $('#log').textContent, auto: Object.keys(localStorage).filter(k => { try { return JSON.parse(localStorage.getItem(k)).edits.length === S.edits.length; } catch (x) { return false; } }).length };`);
    assert.match(f1.log, /sin red/); assert.match(f1.log, /El proyecto sigue cargado/); assert.ok(f1.auto >= 1, 'el autoguardado no tiene el proyecto con sus ediciones');
    assert.deepEqual(await ev(limpio), { r: null, l: null, c: null, tex: 0, g: 0, gen: false, activo: 0, base: false });
    assert.equal(await ev(estado), antes, 'el proyecto cambió con la falla de la elevación');
    // corta el guardia a mitad del camino (error marcado, como el de verdad)
    const f2 = await ev(`await generate(); await __EB.quieto(); const p = memGenPaso; let n = 0; memGenPaso = function (et) { if (et === 'camino' && ++n === 5) { const e = new Error('corte de prueba'); e.memCorte = true; throw e; } return p.apply(this, arguments); };
      let e = null; try { await generate(); } catch (x) { e = x.message; busy(false); } memGenPaso = p; return { e, n };`);
    assert.equal(f2.e, 'corte de prueba'); assert.deepEqual(await ev(limpio), { r: null, l: null, c: null, tex: 0, g: 0, gen: false, activo: 0, base: true });
    assert.equal(await ev(estado), antes, 'el proyecto cambió con el corte de memoria');
    const ult = await ev(`await generate(); await __EB.quieto(); return S.result.meshes.length;`); assert.ok(ult > 100, 'después de un corte se puede generar');
    assert.deepEqual(B.ev.excepciones, [], 'excepciones en la página');
  } finally { await B.cerrar(); }
});

test('la cuenta del camino cede el hilo adentro de cordón, costados y huellas, y da lo mismo que entera', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'core.js'), 'utf8'), Core = new Function(src + '\nreturn Core;')();
  const pts = []; for (let i = 0; i <= 300; i++) pts.push([i * 4, 40 * Math.sin(i / 40)]);
  const h = (x, y) => 5 * Math.sin(x / 90) + 2 * Math.cos(y / 30), o = () => ({ pts, closed: false, width: 6, hSmooth: 20, height: h, heightS: h, lines: false, surface: 'gravel', surfaceAt: () => 'GRAVEL', ditch: 0.4, arq: 2 });
  let et = {}; const a = Core.buildRoute(o()), b = await Core.buildRouteAsync(o(), e => { et[e] = (et[e] || 0) + 1; }, -1);
  const huella = r => JSON.stringify(r.meshes.map(m => [m.name, m.mat, m.v, m.f, m.uv]));
  assert.ok(a.meshes.length > 5); assert.equal(huella(b), huella(a)); assert.ok(et['costados'] >= 4 && et['cordón'] >= 4, JSON.stringify(et));
});

test('vigiaAhogo: corta con mensaje claro solo si varias pruebas seguidas tardan, y nunca con memoria de sobra', () => {
  const { vigiaAhogo } = require('../src/exportkit.js'), m = f => ({ km: 40, limiteMB: 4192, usadoMB: f * 4192 });
  const corre = (ms, f = 1.02, pasos = 200) => { let k = 0, t = 0, n = 0; const v = vigiaAhogo({ sonda: () => { n++; const x = ms(k++); t += x; return x; } }); for (let i = 0; i < pasos; i++) { t += 100; const e = v(m(f), 'camino', t); if (e) return { e, n, t }; } return { e: null, n, t }; };
  const c = corre(() => 3000); assert.ok(c.e && c.e.memCorte && c.e.ahogo); assert.equal(c.n, 4); assert.ok(c.t < 60000);
  assert.match(c.e.message, /sin memoria libre \(4,2 de 4,1 GB\).*se cortó la generación.*Guardá el proyecto.*\(etapa: camino\)/);
  assert.equal(corre(() => 5).e, null); assert.ok(corre(() => 5).n <= 5, 'una prueba cada 5 s');
  assert.equal(corre(k => (k % 4 === 3 ? 5 : 3000), 1.02, 2000).e, null, 'lentas sueltas (una recolección que tocó justo) no cortan');
  const libre = corre(() => 3000, 0.8); assert.equal(libre.e, null); assert.equal(libre.n, 0, 'con memoria de sobra ni prueba');
});
