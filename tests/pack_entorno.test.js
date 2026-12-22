// Tarea 21/12/2026 («Usar el pack» y retiro de «Entorno nuevo»), en Chrome con la app compilada (index.html):
//  A) sin generar: la casilla en cada superficie (cambiando #surface como la interfaz), el clic sobre la casilla bloqueada, proyectos viejos
//     (con packOn:false en ripio y con los datos del panel retirado) que abren, muestran el estado efectivo y se vuelven a guardar sin
//     perder nada, y que no quedan referencias al panel (ni errores de página);
//  B) generando (necesita las texturas REALES del preset, PNG de LFS): el pack queda forzado en un proyecto viejo con la casilla apagada,
//     la vista 3D (TEX) y el KN5 que escribe el export real (buildZip) llevan las texturas del pack, el KN5 es el mismo con la casilla
//     prendida o apagada, y la Variante sigue sorteando igual (semillas y bordes).
// Las texturas se sirven desde PACK_TEX_ROOT (por defecto, la raíz del repo; en la PC están en LFS). Sin ellas B se saltea con aviso.
// Proyecto SINTÉTICO de 0,3 km (tools/m8/fixtures.js): estepa al sur de Río Grande, no es un camino real ni Parque Nacional.
// Correr con el candado de Chrome: flock /tmp/chrome.lock node --test tests/pack_entorno.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), idx = path.join(ROOT, 'index.html');
const TEXR = path.resolve(process.env.PACK_TEX_ROOT || ROOT);
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const pngReal = f => { try { const b = fs.readFileSync(f); return b.length > 2000 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e; } catch (e) { return false; } };
const sinApp = !CHROME ? 'sin Chrome: salteado' : !fs.existsSync(idx) || !fs.readFileSync(idx, 'latin1').includes('PACK_REGLA') ? 'index.html sin compilar con esta tarea (python3 build.py): salteado' : false;
const sinTex = sinApp || (pngReal(path.join(TEXR, 'presets/pisos/ripio_rio_grande/texturas/rg_west_dry.png')) ? false : `sin las texturas reales del preset en ${TEXR} (LFS; PACK_TEX_ROOT=otra copia): salteado`);
const { abrir, evaluar, sleep } = require(path.join(ROOT, 'tools/estabilidad/cdp.js'));
const { proyecto } = require(path.join(ROOT, 'tools/m8/fixtures.js'));
// el script de huellas no está versionado: sin él corre A y se saltea B
const HUELLA_F = path.join(ROOT, 'docs/PACK_ENTORNO_2026_12_21/huella_pack.js'), HUELLA = fs.existsSync(HUELLA_F) ? fs.readFileSync(HUELLA_F, 'utf8') : '';
const AVISO = 'El pack de Río Grande es obligatorio para superficies no asfálticas.';
const P0 = proyecto({ tipo: 'recto', km: 0.3 });
const corrido = (P, dlat, dlon) => ({ ...P, pick: { ...P.pick, path: P.pick.path.map(s => { const [la, lo] = s.slice(2).split(',').map(Number); return 'f:' + (la + dlat).toFixed(7) + ',' + (lo + dlon).toFixed(7); }) }, view: [P.view[0] + dlat, P.view[1] + dlon, P.view[2]] });
const PF = corrido(P0, 8.86, -2.07); // Patagonia (-45°), fuera de la zona del preset de Río Grande
const con = (P, inputs, extra) => ({ ...P, inputs: { ...P.inputs, ...inputs }, ...(extra || {}) });
// proyecto guardado con la versión anterior: casilla apagada en ripio y los datos del panel «Entorno nuevo»
const VIEJO = con(P0, { surface: 'gravel', packOn: false, variante: '1', envBosque: 'renoval', envDens: '70', envCordBase: '1.10', envRamas: false, envSem: '5', bordeSeed: '9' },
  { entorno: { bosque: 'renoval', densidad: 70, cordon_base: 1.1, ramas: false, semilla: 5, mezcla: { P1: 5, P2: 12, P3: 8, P4: 25, P5: 50 } } });

async function sesion(fn) {
  const B = await abrir({ html: idx, root: TEXR, terreno: P0.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async js => { const r = await evaluar(B.S, `(async()=>{${js}})()`, 900000, B.ev.caidaP); if (!r.ok) throw new Error((r.error || 'colgado') + ' en ' + js.slice(0, 120)); return r.valor; };
  try { for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject === "function" && !!document.getElementById("m8ini")', 5000); if (r.ok && r.valor) break; await sleep(500); } await sleep(1200);
    await ev(HUELLA); return await fn(ev, B); } finally { await B.cerrar(); }
}
const ESTADO = `const cb = $('#packOn'), av = $('#packAviso'); return { checked: cb.checked, disabled: cb.disabled, aviso: av.textContent, visible: av.style.display !== 'none', on: PACK.on, pref: PACK.pref };`;

test('pack/entorno A: casilla por superficie, clic bloqueado, proyectos viejos y sin referencias al panel retirado', { skip: sinApp, timeout: 600000 }, async () => {
  await sesion(async (ev, B) => {
    // 13: el panel y su módulo no están; ningún control suyo quedó en la página
    const ref = await ev(`return { panel: !!document.getElementById('entornoPanel'), modulo: typeof ENTORNO_UI, ids: ['envBosque','envDens','envSem','envSemRnd','envPreview','bordeSeed','bordeOtra','envCordBase','envP1'].filter(id => document.getElementById(id)),
      textoPanel: document.body.innerHTML.includes('Entorno nuevo: bosque, rocas y cordón') };`);
    assert.deepEqual(ref, { panel: false, modulo: 'undefined', ids: [], textoPanel: false });
    // 5: al abrir la app (superficie «Automática») la casilla ya muestra el estado efectivo
    assert.deepEqual(await ev(ESTADO), { checked: true, disabled: true, aviso: AVISO, visible: true, on: true, pref: false });
    // 1–4 y 8: cambiar la superficie como lo hace la interfaz (evento change del select) actualiza la casilla
    const por = await ev(`const out = {}; for (const s of [...$('#surface').options].map(o => o.value)) { $('#surface').value = s; $('#surface').dispatchEvent(new Event('change', { bubbles: true })); ${ESTADO.replace('return ', 'out[s] = ')} } return out;`);
    assert.deepEqual(Object.keys(por), ['auto', 'asphalt', 'gravel', 'tierra', 'barro', 'nieve', 'hielo']);
    for (const [s, e] of Object.entries(por)) assert.deepEqual(e, s === 'asphalt' ? { checked: false, disabled: false, aviso: '', visible: false, on: false, pref: false } : { checked: true, disabled: true, aviso: AVISO, visible: true, on: true, pref: false }, s);
    // 6: con asfalto el clic prende/apaga; con ripio la casilla bloqueada no deja apagarlo (clic real del navegador sobre un input deshabilitado)
    const clic = await ev(`const sel = v => { $('#surface').value = v; $('#surface').dispatchEvent(new Event('change', { bubbles: true })); }, est = () => { ${ESTADO} };
      sel('asphalt'); $('#packOn').click(); const a1 = est(); $('#packOn').click(); const a2 = est(); sel('gravel'); $('#packOn').click(); const g = est(); sel('asphalt'); const a3 = est(); return { a1, a2, g, a3 };`);
    assert.equal(clic.a1.checked, true); assert.equal(clic.a1.on, true); assert.equal(clic.a1.pref, true);
    assert.equal(clic.a2.checked, false); assert.equal(clic.a2.on, false);
    assert.deepEqual(clic.g, { checked: true, disabled: true, aviso: AVISO, visible: true, on: true, pref: false }, 'el clic sobre la casilla bloqueada no la apaga');
    assert.equal(clic.a3.on, false, 'al volver al asfalto queda lo que eligió el usuario');
    // 11 y 4.§compatibilidad: proyecto viejo (ripio, casilla apagada, datos del panel retirado) abre, muestra el estado efectivo y se guarda igual
    const viejo = await ev(`await loadProject(${JSON.stringify(VIEJO)}); const e = (() => { ${ESTADO} })(); const st = projectState(); const re = JSON.parse(JSON.stringify(st));
      await loadProject(re); const st2 = projectState(); return { e, inputs: st.inputs, entorno: st.entorno, inputs2: st2.inputs, entorno2: st2.entorno, variante: $('#variante').value };`);
    assert.deepEqual(viejo.e, { checked: true, disabled: true, aviso: AVISO, visible: true, on: true, pref: false });
    assert.equal(viejo.inputs.packOn, false, 'se guarda la elección del proyecto (no el estado bloqueado)');
    for (const [k, v] of Object.entries({ envBosque: 'renoval', envDens: '70', envCordBase: '1.10', envRamas: false, envSem: '5', bordeSeed: '9' })) { assert.equal(viejo.inputs[k], v, k); assert.equal(viejo.inputs2[k], v, k + ' (segunda vuelta)'); }
    assert.deepEqual(viejo.entorno, VIEJO.entorno); assert.deepEqual(viejo.entorno2, VIEJO.entorno);
    assert.equal(viejo.variante, '1'); assert.equal(viejo.inputs2.packOn, false);
    // asfalto fuera de la zona: la casilla vuelve a mandar con el valor del proyecto; un proyecto muy viejo sin packOn abre igual
    const asf = await ev(`await loadProject(${JSON.stringify(con(PF, { surface: 'asphalt', packOn: true }))}); const a = (() => { ${ESTADO} })();
      await loadProject(${JSON.stringify(con(PF, { surface: 'asphalt', packOn: false }))}); const b = (() => { ${ESTADO} })();
      const sinCampo = ${JSON.stringify(con(PF, { surface: 'tierra' }))}; delete sinCampo.inputs.packOn; await loadProject(sinCampo); const c = (() => { ${ESTADO} })();
      await loadProject(${JSON.stringify(con(PF, { surface: 'asphalt', packOn: false }, { edits: [{ kind: 'surface', key: 'GRAVEL', d0: 80, d1: 200 }] }))}); const d = (() => { ${ESTADO} })(); return { a, b, c, d };`);
    assert.deepEqual(asf.a, { checked: true, disabled: false, aviso: '', visible: false, on: true, pref: true });
    assert.deepEqual(asf.b, { checked: false, disabled: false, aviso: '', visible: false, on: false, pref: false });
    assert.equal(asf.c.on, true); assert.equal(asf.c.disabled, true);
    assert.deepEqual(asf.d, { checked: true, disabled: true, aviso: AVISO, visible: true, on: true, pref: false }, 'asfalto con un tramo de ripio elegido en el editor');
    assert.deepEqual(B.ev.excepciones, [], 'errores de página');
  });
});

test('pack/entorno B: generando, el pack forzado llega a la vista 3D y al KN5 exportado; la Variante sigue igual', { skip: sinTex || (HUELLA ? false : 'falta huella_pack.js (sin versionar)'), timeout: 1800000 }, async () => {
  await sesion(async (ev, B) => {
    const gen = async (P, js = '') => ev(`await loadProject(${JSON.stringify(P)}); await generate(); const h = await __huellaPack(); ${js} return h;`);
    // 2, 7 y 9–10: proyecto viejo con la casilla apagada en ripio dentro de la zona del preset
    const h = await gen(VIEJO, `h.texPack = { bank: !!(TEX.bank && PACK.items.some(i => i.cv === TEX.bank.__src && /rg_bank_soil/.test(i.name))), ditch: !!(TEX.ditchcrack && PACK.items.some(i => i.cv === TEX.ditchcrack && /rg_ditch_cracked/.test(i.name))) };
      // trazabilidad: si las imágenes del pack cambian, cambian estas texturas de la vista 3D y del KN5 (se restauran después)
      const orig = PACK.items.map(i => i.cv); for (const it of PACK.items) { if (!it.cv) continue; const c = document.createElement('canvas'); c.width = it.cv.width; c.height = it.cv.height; const x = c.getContext('2d'); x.drawImage(it.cv, 0, 0); x.globalCompositeOperation = 'difference'; x.fillStyle = 'rgb(255,0,128)'; x.fillRect(0, 0, c.width, c.height); it.cv = c; }
      PACK.refrescar(); const t = await __huellaPack(); PACK.items.forEach((it, k) => { it.cv = orig[k]; }); PACK.refrescar();
      h.kn5DelPack = Object.keys(h.kn5.tex).filter(k => h.kn5.tex[k] !== t.kn5.tex[k]); h.vistaDelPack = Object.keys(h.tex).filter(k => h.tex[k] !== t.tex[k]);`);
    assert.equal(h.pack.on, true, 'pack prendido aunque el proyecto lo traía apagado'); assert.equal(h.pack.pre, 29, 'las 29 texturas del preset'); assert.equal(h.pack.preId, 'ripio_rio_grande');
    assert.deepEqual(h.casilla, { checked: true, disabled: true }); assert.equal(h.aviso, AVISO);
    assert.equal(h.vista.rg, true, 'la vista usa la biblioteca de suelo rg_* (RGLIB)'); assert.deepEqual(h.texPack, { bank: true, ditch: true }, 'talud y cuneta de la vista 3D salen del pack');
    for (const n of ['bank.dds', 'ml_det_v6_firme.dds', 'rs_0.dds']) assert.ok(h.kn5.nombres.includes(n), `el KN5 lleva ${n} (${h.kn5.nombres.join(', ')})`);
    for (const n of ['bank.dds', 'ml_det_v6_firme.dds', 'ml_det_v6_firme_nm.dds']) assert.ok(h.kn5DelPack.includes(n), `${n} del KN5 sale de las imágenes del pack (${h.kn5DelPack.join(', ')})`);
    for (const n of ['bank', 'ditchcrack']) assert.ok(h.vistaDelPack.includes(n), `${n} de la vista sale del pack (${h.vistaDelPack.join(', ')})`);
    // la casilla del proyecto no cambia la salida: el mismo tramo con «Usar el pack» prendido da la misma vista 3D y el mismo KN5
    const on = await gen(con(P0, { surface: 'gravel', packOn: true, variante: '1' }));
    assert.deepEqual(on.tex, h.tex, 'vista 3D: mismas texturas'); assert.deepEqual(on.kn5.tex, h.kn5.tex, 'KN5: mismas texturas'); assert.equal(on.kn5.resto, h.kn5.resto, 'KN5: mismo resto'); assert.deepEqual(on.fp, h.fp, 'mismas mallas');
    // 12: la Variante: otra variante = otras semillas y otro sorteo; volver a la 1 = lo mismo que antes
    const v2 = await gen(con(P0, { surface: 'gravel', packOn: false, variante: '2' }));
    assert.deepEqual(h.semillas, { variante: '1', SD: 1, bordes: 1, resBordes: 1 }); assert.deepEqual(v2.semillas, { variante: '2', SD: 2, bordes: 2, resBordes: 2 });
    assert.notEqual(v2.fp['@pozos'], h.fp['@pozos'], 'la variante 2 sortea otros pozos');
    const v1 = await gen(con(P0, { surface: 'gravel', packOn: false, variante: '1' }));
    assert.deepEqual(v1.fp, h.fp, 'variante 1 otra vez: mismas mallas'); assert.deepEqual(v1.kn5.tex, h.kn5.tex, 'variante 1 otra vez: mismo KN5');
    assert.deepEqual(B.ev.excepciones, [], 'errores de página');
  });
});
