// Fase 1 «Que no mienta» (21/12/2026): pruebas de COMPORTAMIENTO en Chrome headless con el index.html compilado (se saltean sin
// Chrome o sin compilar). Proyecto SINTÉTICO de 0,3 km en la estepa al sur de Río Grande (tools/m8/fixtures.js; no es un camino real
// ni Parque Nacional), red bloqueada (elevación sintética, Overpass vacío). Informe: docs/UX_FASE1_NO_MIENTA_2026_12_21/INFORME_FASE1.md.
// 1) Sin generar: UX-010 (botones sin resultado), UX-004 (token fuera del proyecto y del autoguardado), UX-005 (dependencias y valor
//    que recibe el motor), guardar → recargar la página → reabrir de TODOS los controles de la barra lateral (con sus eventos, como el
//    usuario), cambio Simple/Avanzado sin pérdidas, UX-011 (Borrar todo + deshacer), UX-012 (oferta de recuperar visible también en la
//    pantalla inicial de M8, Descartar de verdad), UX-014/015 (ícono de capas y controles del mapa con el visor), proyecto de la pantalla
//    inicial = proyecto nuevo (arquitectura 2, patrones 2, semillaArboles 1).
// 2) Generando: semilla (Variante) reproducible, con variación real, conservada al reabrir; árboles con la variante solo en proyectos
//    nuevos; «Sin alambrados» sin alambrados aunque OpenStreetMap los traiga.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('vegSemilla') ? 'index.html sin compilar con la Fase 1 (python3 build.py)' : false;

async function pagina(P) {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 2500, chrome: CHROME });
  const ev = async (js, tope = 900000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 160)); return r.valor; };
  const listo = async () => { for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject === "function" && !!document.getElementById("m8ini")', 5000); if (r.ok && r.valor) break; await sleep(500); } await sleep(1200); };
  await listo();
  return { B, ev, listo, recargar: async () => { await B.S('Page.reload'); await listo(); } };
}
// cambia cada control de la barra lateral a otro valor válido y dispara sus eventos (como el usuario); __foto = valores visibles
const HERRAMIENTAS = `
window.__ids = () => [...document.querySelectorAll('aside input[id], aside select[id], aside textarea[id]')].filter(el => !(el.id === 'diagTexto' || el.type === 'file' || el.type === 'password' || el.id === 'mlyToken' || el.type === 'button'));
window.__foto = () => { const o = {}; for (const el of __ids()) o[el.id] = el.type === 'checkbox' ? el.checked : el.value; return o; };
window.__cambiar = () => { let n = 0; for (const el of __ids()) {
    if (el.type === 'checkbox') el.checked = !el.checked;
    else if (el.tagName === 'SELECT') { const ops = [...el.options].filter(o => !o.disabled); if (ops.length < 2) continue; const i = ops.findIndex(o => o.value === el.value); el.value = ops[(i + 1) % ops.length].value; }
    else if (el.type === 'number' || el.type === 'range') { const mn = el.min !== '' ? +el.min : null, mx = el.max !== '' ? +el.max : null, st = el.step && el.step !== 'any' ? +el.step : 1, cur = el.value === '' ? (mn != null ? mn : 1) : +el.value;
      let v = cur + st; if (mx != null && v > mx) v = cur - st; if (mn != null && v < mn) v = mn; el.value = String(+v.toFixed(6)); }
    else if (el.id === 'tname') el.value = 'prueba_fase1'; else continue;
    n++; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } return n; };
window.__espera = ms => new Promise(r => setTimeout(r, ms));`;

test('Fase 1 «Que no mienta»: controles, persistencia, recuperar y proyecto nuevo (sin generar)', { skip: salto, timeout: 900000 }, async () => {
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'recto', km: 0.3 });
  const W = await pagina(P), { ev } = W;
  try {
    await ev(HERRAMIENTAS);
    // UX-010: sin resultado, «Ver en 3D», «Validar» y «Ver selección en 3D» deshabilitados y con el motivo
    const b = await ev(`return ['openViewer', 'valBtn', 'viewSel'].map(id => { const e = document.getElementById(id); return e ? [e.disabled, e.title] : null; });`);
    for (const x of b.filter(Boolean)) { assert.equal(x[0], true); assert.match(x[1], /Primero generá/); }
    // UX-014: el ícono de capas de Leaflet existe (sin 404)
    const capa = await ev(`const a = document.querySelector('.leaflet-control-layers-toggle'); const u = a ? (getComputedStyle(a).backgroundImage.match(/url\\("?([^")]+)/) || [])[1] : 'assets_ui/images/layers.png'; const r = await fetch(u); return [u, r.status];`);
    assert.equal(capa[1], 200, 'ícono de capas ' + capa[0]);
    // UX-004: el token no entra al proyecto ni al autoguardado; abrir un proyecto con token no pisa el del navegador
    const tk = await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); $('#mlyToken').value = 'MLY|secreto_fase1'; const st = projectState(); saveAutoNow();
      const ls = Object.keys(localStorage).filter(k => String(localStorage.getItem(k)).includes('secreto_fase1'));
      await loadProject({ ...st, inputs: { ...st.inputs, mlyToken: 'MLY|otro' } }); return { enProyecto: JSON.stringify(st).includes('secreto_fase1'), ls, tras: $('#mlyToken').value };`);
    assert.equal(tk.enProyecto, false); assert.deepEqual(tk.ls, []); assert.equal(tk.tras, 'MLY|secreto_fase1');
    // UX-005: sin «Objetos automáticos», objetos reales y alambrados quedan deshabilitados (valor guardado) y el motor recibe «no»
    const ao = await ev(`const a = $('#autoObj'); $('#objects').checked = true; $('#fences').value = 'always';
      a.checked = false; a.dispatchEvent(new Event('change', { bubbles: true })); await __espera(700);
      const off = { obj: $('#objects').disabled, fen: $('#fences').disabled, val: [$('#objects').checked, $('#fences').value], motor: [opt().objects, opt().fences] };
      a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); await __espera(700);
      const on = { obj: $('#objects').disabled, fen: $('#fences').disabled, motor: [opt().objects, opt().fences] }; return { off, on };`);
    assert.deepEqual(ao.off, { obj: true, fen: true, val: [true, 'always'], motor: [false, 'none'] });
    assert.deepEqual(ao.on, { obj: false, fen: false, motor: [true, 'always'] });
    // UX-011: «Borrar todo» y «Deshacer punto» devuelve el recorrido
    const bo = await ev(`await loadProject(__P); const n0 = G.path.length; $('#clear').click(); const n1 = G.path.length; $('#undo').click(); return [n0, n1, G.path.length];`);
    assert.ok(bo[0] > 2); assert.equal(bo[1], 0); assert.equal(bo[2], bo[0]);
    // persistencia: todos los controles cambiados → guardar → RECARGAR la página → abrir → mismos valores; Simple/Avanzado no pierde nada
    const r1 = await ev(`await loadProject(__P); const n = __cambiar(); await __espera(1500); const f = __foto(); setModo('simple'); await __espera(100); const fs = __foto(); setModo('adv'); await __espera(100);
      return { n, f, igualModo: JSON.stringify(fs) === JSON.stringify(f) && JSON.stringify(__foto()) === JSON.stringify(f), st: JSON.stringify(projectState()) };`);
    assert.ok(r1.n > 200, 'controles cambiados: ' + r1.n); assert.equal(r1.igualModo, true, 'cambiar Simple/Avanzado cambió valores');
    await W.recargar(); await ev(HERRAMIENTAS);
    const perd = await ev(`await loadProject(JSON.parse(${JSON.stringify(r1.st)})); await __espera(1500); const f = __foto(), g = ${JSON.stringify(r1.f)}, out = {};
      for (const k of Object.keys(g)) if (String(f[k]) !== String(g[k])) out[k] = [g[k], f[k]]; return out;`);
    assert.deepEqual(perd, {}, 'controles que no vuelven al reabrir');
    // UX-012: el autoguardado de la recarga anterior se ofrece a la vista en la pantalla principal (UX M9: panel del mapa; en M8, la pantalla inicial)
    await ev(`window.__P = ${JSON.stringify(P)}; await loadProject(__P); saveAutoNow(); return true;`);
    await W.recargar(); await ev(HERRAMIENTAS);
    const rec = await ev(`const m = $('#recover'); return { barra: m.style.display !== 'none', inicio: !!m.closest('#m9') && m.offsetParent !== null, aviso: m.textContent };`);
    assert.equal(rec.barra, true); assert.equal(rec.inicio, true); assert.match(rec.aviso || '', /trabajo sin guardar/i);
    const des = await ev(`$('#recoverNo').click(); await __espera(200); return { quedan: AG.ofrecibles().length, aviso: document.getElementById('v2toast').offsetParent !== null || getComputedStyle(document.getElementById('v2toast')).display === 'block' ? document.getElementById('v2toast').textContent : '', descartado: !!localStorage.getItem(AUTOGUARDADO.DESCARTADO), boton: [...document.querySelectorAll('button')].some(x => x.textContent === 'Recuperar lo descartado') };`);
    assert.equal(des.quedan, 0); assert.match(des.aviso, /descartó/); assert.equal(des.descartado, true); assert.equal(des.boton, true);
    // UX-015: con el visor abierto no se ven los controles del mapa; al cerrarlo vuelven
    const v3 = await ev(`$('#viewer').style.display = 'block'; await __espera(700); const a = getComputedStyle(document.querySelector('.leaflet-control-container')).display;
      $('#viewer').style.display = 'none'; await __espera(700); return [a, getComputedStyle(document.querySelector('.leaflet-control-container')).display];`);
    assert.equal(v3[0], 'none'); assert.notEqual(v3[1], 'none');
    // pantalla inicial de M8: su proyecto es NUEVO (antes la validación le ponía schema y quedaba en arquitectura 1 y patrones viejos)
    const m8 = await ev(`const m = INICIO_M8.mapearInicio({ km: 1, piso: 'ripio', nieve: false }); const t = Core.trazadoAutomatico({ km: 1, semilla: 7, centro: null, limites: { kmMax: MAX_KM } });
      await loadProject(INICIO_M8.proyectoNuevo(m, t, projectState().inputs)); const st = projectState(); const a = { arq: S.arq, pat: S.patronesV2, arb: S.semArbV2, g: [st.arquitectura, st.patrones, st.semillaArboles] };
      await loadProject(JSON.parse(JSON.stringify(st))); a.reabierto = [S.arq, S.patronesV2, S.semArbV2];
      const viejo = { ...st }; delete viejo.arquitectura; delete viejo.patrones; delete viejo.semillaArboles; await loadProject(viejo); a.viejo = [S.arq, S.patronesV2, S.semArbV2]; return a;`);
    assert.deepEqual(m8, { arq: 2, pat: true, arb: true, g: [2, 2, 1], reabierto: [2, true, true], viejo: [1, false, false] });
    assert.deepEqual(W.B.ev.excepciones, []);
  } finally { await W.B.cerrar(); }
});

const HUELLA = `window.__fp = () => { const R = S.result, h = a => { let x = 2166136261 >>> 0; for (let i = 0; i < a.length; i++) { x ^= Math.round(a[i] * 100) | 0; x = Math.imul(x, 16777619) >>> 0; } return x.toString(16); };
  const cat = {}; for (const m of R.meshes) { const k = String(m.name).replace(/\\d+/g, '#'), V = m.v || [], arr = []; for (const p of V) Array.isArray(p) ? arr.push(p[0], p[1], p[2]) : arr.push(+p); (cat[k] = cat[k] || []).push(h(arr) + ':' + V.length); }
  const s = t => h(String(t).split('').map(c => c.charCodeAt(0))), out = {};
  for (const k of Object.keys(cat).sort()) out[k] = s(cat[k].join('|'));
  out['@bordes'] = R.res.bordes ? s(Array.from(R.res.bordes.izq).join('') + Array.from(R.res.bordes.der).join('')) : 'sin';
  out['@pozos'] = s(JSON.stringify(RELIEF.POZOS || [])); out['@alambres'] = R.meshes.filter(m => m.mat === 'fwire').reduce((q, m) => q + (m.v || []).length, 0); return out; };
window.__arboles = f => Object.keys(f).filter(k => /^TREES_[BC]/.test(k)).map(k => k + '=' + f[k]).join(' ');
window.__variante = v => { const e = $('#variante'); e.value = String(v); e.dispatchEvent(new Event('change', { bubbles: true })); };`;

test('Fase 1 «Que no mienta»: la Variante (semilla) es reproducible, varía de verdad, vuelve al reabrir; «Sin alambrados» con OSM', { skip: salto, timeout: 1800000 }, async () => {
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'recto', km: 0.3 });
  const W = await pagina(P), { ev } = W;
  try {
    await ev(HUELLA);
    // proyecto nuevo (como «Borrar todo» → recorrido nuevo): patrones 2 y semillaArboles 1
    const Pn = { ...P, patrones: 2, semillaArboles: 1 };
    const f1 = await ev(`window.__P = ${JSON.stringify(Pn)}; await loadProject(__P); __variante(1); await generate(); return __fp();`);
    const f2 = await ev(`__variante(2); await generate(); return __fp();`);
    const f1b = await ev(`__variante(1); await generate(); return __fp();`);
    assert.deepEqual(f1b, f1, 'misma variante = mismo resultado');
    const dif = Object.keys(f1).filter(k => f1[k] !== f2[k]);
    for (const k of ['@bordes', '@pozos', '#GRAVEL', '#CORDON', 'STONES_#', 'ROCKS_side', 'TREES_tufts_#', 'DECAL_#RODADA', 'far_terreno']) assert.ok(dif.includes(k), 'la variante no cambió ' + k + ' (cambió: ' + dif.join(',') + ')');
    assert.ok(dif.some(k => /^TREES_[BC]/.test(k)), 'proyecto nuevo: la variante tiene que mover los árboles');
    // guardar con variante 2 → recargar la página → abrir → generar = el mismo resultado de la variante 2
    const st = await ev(`__variante(2); await generate(); return JSON.stringify(projectState());`);
    await W.recargar(); await ev(HUELLA);
    const f2r = await ev(`await loadProject(JSON.parse(${JSON.stringify(st)})); const v = $('#variante').value; await generate(); return { v, f: __fp() };`);
    assert.equal(f2r.v, '2'); assert.deepEqual(f2r.f, f2, 'reabrir con la variante 2 tiene que dar lo mismo');
    // proyecto guardado antes (sin semillaArboles): los árboles NO cambian con la variante (no se alteran pistas ya aprobadas)
    const viejo = await ev(`const st = JSON.parse(${JSON.stringify(st)}); delete st.semillaArboles; await loadProject(st); __variante(1); await generate(); const a = __arboles(__fp()); __variante(2); await generate(); return [a, __arboles(__fp())];`);
    assert.ok(viejo[0].length > 0, 'hay árboles'); assert.equal(viejo[1], viejo[0]);
    assert.equal(__arbolesDe(f1), viejo[0], 'variante 1 = el bosque de siempre');
    // «Sin alambrados» con un alambrado de OpenStreetMap pegado al camino: no se dibuja; con «Automático» sí
    const al = await ev(`const o0 = overpassObjects; overpassObjects = async B => { const r = S.routeGeom, pts = r.slice(0, 40).map(([la, lo]) => { const p = B.P.fwd(la, lo); return [p[0] + 12, p[1] + 12]; }); return { fences: [pts], gates: [], blds: [] }; };
      try { $('#autoObj').checked = true; $('#objects').checked = true; $('#fences').value = 'none'; await generate(); const n0 = __fp()['@alambres']; $('#fences').value = 'auto'; await generate(); return [n0, __fp()['@alambres']]; } finally { overpassObjects = o0; }`);
    assert.equal(al[0], 0, '«Sin alambrados» dibujó alambrados de OSM'); assert.ok(al[1] > 0, 'con «Automático» el alambrado de OSM tiene que estar');
    assert.deepEqual(W.B.ev.excepciones, []);
  } finally { await W.B.cerrar(); }
});
function __arbolesDe(f) { return Object.keys(f).filter(k => /^TREES_[BC]/.test(k)).map(k => k + '=' + f[k]).join(' '); }
