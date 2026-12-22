// ETAPA 3 (21/12/2026): precedencia explícita de configuración usuario > bioma > zona > automático.
// Corre el código REAL de src/app.js (PRECEDENCIA, applyBiome, autoRegion, zonaDelTramo y BIOMES) con controles de mentira, y prueba:
//  1) el orden de las fuentes (resolver, puede, efectiva);
//  2) que applyBiome y autoRegion escriben EXACTAMENTE los mismos controles que antes de la Etapa 3 (regla vieja: «si no es manual»),
//     en todas las combinaciones de manual/etiqueta de origen, para todos los paisajes y las tres zonas → los proyectos guardados dan lo
//     mismo (la generación lee esos valores con opt());
//  3) lo único que cambia: al dejar «Montaña» la nieve que prendió el usuario ya no se apaga, y la zona deja su etiqueta («zona»).
// 4) En Chrome (si hay y el index.html está compilado): lo mismo dentro de la app, guardar y reabrir conserva la etiqueta «zona», y abrir
//    otro proyecto no arrastra la etiqueta de origen del anterior (P-7).
// Informe: docs/UX_PRECEDENCIA_2026_12_21/INFORME_ETAPA3.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function bloque(ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }
function entre(a, b) { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, 'faltan las marcas ' + a); return src.slice(i + a.length, j); }

const CTL_BIOMA = ['forest', 'season', 'density', 'gravelStyle', 'grassType', 'rocks', 'ditch', 'relief', 'fences', 'treeLean', 'usnea', 'snow'];
const CTL_ZONA = ['castor', 'usnea', 'treeLean'];
const ORIGENES = [undefined, 'usuario', 'bioma', 'zona', 'auto'];
function control(id, manual, origen, valor) { const el = { id, type: id === 'snow' ? 'checkbox' : 'select-one', value: String(valor), checked: !!valor, dataset: {}, eventos: 0, closest: () => null, dispatchEvent() { this.eventos++; } };
  if (manual) el.dataset.manual = '1'; if (origen) el.dataset.origen = origen; return el; }
function app(controles, biome, ruta) {
  const H = Object.assign({}, controles, { biome: { id: 'biome', value: biome, dataset: {} } }), logs = [];
  const $ = sel => H[String(sel).replace(/^#/, '')] || null, S = { routeGeom: ruta || [] };
  const code = `${entre('/* PRECEDENCIA:INICIO */', '/* PRECEDENCIA:FIN */')}\n${bloque('function nombreCtl(id)')}\n${bloque('function zonaDelTramo()')}\n${bloque('function autoRegion()')}\n${bloque('const BIOMES = {')};\n${bloque('function applyBiome(v, quiet)')}\nreturn { PRECEDENCIA, BIOMES, applyBiome, autoRegion, zonaDelTramo };`;
  const A = new Function('$', 'S', 'log', 'Event', code)($, S, (m, c) => logs.push([m, c]), function Event(t) { this.type = t; });
  return Object.assign(A, { H, logs });
}
const RUTAS = { tdf: [[-54.5, -67.2], [-54.51, -67.21]], pat: [[-45, -70], [-45.01, -70.01]], otra: [[-34.6, -58.4], [-34.61, -58.41]] };
const foto = H => Object.fromEntries(Object.entries(H).map(([k, e]) => [k, { v: e.value, c: e.checked, o: e.dataset.origen, m: e.dataset.manual }]));

test('ETAPA 3: el orden de las fuentes es usuario > bioma > zona > automático', () => {
  const { PRECEDENCIA: P } = app({}, 'auto');
  assert.deepEqual(P.ORDEN, ['usuario', 'bioma', 'zona', 'auto']);
  assert.deepEqual(P.resolver({ auto: 1, zona: 2, bioma: 3, usuario: 4 }), { valor: 4, fuente: 'usuario' });
  assert.deepEqual(P.resolver({ auto: 1, zona: 2, bioma: 3 }), { valor: 3, fuente: 'bioma' });
  assert.deepEqual(P.resolver({ auto: 1, zona: 2 }), { valor: 2, fuente: 'zona' });
  assert.deepEqual(P.resolver({ auto: 0 }), { valor: 0, fuente: 'auto' }, 'un 0 también es un valor');
  assert.deepEqual(P.resolver({ usuario: null, auto: 'x' }), { valor: 'x', fuente: 'auto' });
  assert.deepEqual(P.resolver({}), { valor: undefined, fuente: null });
  const F = P.ORDEN; for (const a of F) for (const b of F) assert.equal(P.puede(a, b), F.indexOf(a) <= F.indexOf(b), `${a} sobre ${b}`);
  // fuente efectiva: lo manual es del usuario aunque la etiqueta diga «zona» (aviso «Usar estepa»); un «bioma» que no corresponde = auto
  assert.equal(P.efectiva(control('density', true, 'zona', 0), {}), 'usuario');
  assert.equal(P.efectiva(control('usnea', false, 'bioma', 1), { usnea: '1' }), 'bioma');
  assert.equal(P.efectiva(control('usnea', false, 'bioma', 1), { density: '1' }), 'auto');
  assert.equal(P.efectiva(control('castor', false, 'zona', 1), {}), 'zona');
  assert.equal(P.efectiva(control('castor', false, 'usuario', 1), {}), 'auto', 'etiqueta «usuario» sin la marca manual (no pasa en la app) = como antes: se puede pisar');
  assert.equal(P.efectiva(null, {}), 'auto');
});

test('ETAPA 3: applyBiome escribe los mismos controles que antes en todas las combinaciones (solo cambia la nieve manual)', () => {
  const { BIOMES } = app({}, 'auto');
  let casos = 0;
  for (const v of Object.keys(BIOMES)) for (const quiet of [false, true]) for (let k = 0; k < 2 * ORIGENES.length; k++) {
    const manual = k % 2 === 1, origen = ORIGENES[k >> 1];
    const C = {}; for (const id of CTL_BIOMA) C[id] = control(id, manual, origen, id === 'snow' ? true : 'previo');
    const A = app(C, v); A.applyBiome(v, quiet); casos++;
    const set = BIOMES[v].set;
    for (const id of CTL_BIOMA) { const el = A.H[id];
      if (id === 'snow') { // regla vieja: con cualquier paisaje que no sea Montaña (y sin quiet) se apagaba SIEMPRE; ahora solo si no es tuya
        const esperado = 'snow' in set ? (manual ? true : !!set.snow) : (v !== 'mountain' && !quiet ? manual : true);
        assert.equal(el.checked, esperado, `nieve con ${v} manual=${manual} quiet=${quiet}`); continue; }
      if (!(id in set)) { assert.equal(el.value, 'previo', `${v} no fija ${id}`); assert.equal(el.dataset.origen, origen); continue; }
      if (manual) { assert.equal(el.value, 'previo', `lo manual no se pisa (${v}/${id})`); assert.equal(el.eventos, 0); }
      else { assert.equal(el.value, String(set[id]), `${v}/${id}`); assert.equal(el.dataset.origen, v === 'auto' ? 'auto' : 'bioma'); assert.equal(el.eventos, 1); }
      assert.equal(A.PRECEDENCIA.registro.get(id).fuente, manual ? 'usuario' : v === 'auto' ? 'auto' : 'bioma'); }
    const aviso = A.logs.find(l => /se mantuvieron tus valores manuales/.test(l[0]));
    assert.equal(!!aviso, manual && !quiet, `aviso de lo manual (${v})`);
  }
  assert.equal(casos, Object.keys(BIOMES).length * 2 * 10);
});

test('ETAPA 3: con «Montaña» → otro paisaje, la nieve que prendiste vos queda (y se avisa); la del paisaje se apaga como antes', () => {
  const tuya = app({ snow: control('snow', true, 'usuario', true) }, 'steppe'); tuya.applyBiome('steppe');
  assert.equal(tuya.H.snow.checked, true); assert.match(tuya.logs.map(l => l[0]).join(' '), /se mantuvieron tus valores manuales en snow/);
  const delPaisaje = app({ snow: control('snow', false, 'bioma', true) }, 'steppe'); delPaisaje.applyBiome('steppe');
  assert.equal(delPaisaje.H.snow.checked, false); assert.equal(delPaisaje.H.snow.eventos, 1);
});

test('ETAPA 3: autoRegion (zona) escribe los mismos valores que antes en todas las combinaciones; ahora deja la etiqueta «zona»', () => {
  const esperado = { tdf: { castor: '1', usnea: '1', treeLean: '1' }, pat: { castor: '0', usnea: '1', treeLean: '1' }, otra: { castor: '0', usnea: '0', treeLean: '0' } };
  for (const [z, ruta] of Object.entries(RUTAS)) for (const biome of ['auto', 'tdf', 'steppe']) for (let k = 0; k < 2 * ORIGENES.length; k++) {
    const manual = k % 2 === 1, origen = ORIGENES[k >> 1];
    const C = {}; for (const id of CTL_ZONA) C[id] = control(id, manual, origen, 'previo');
    const A = app(C, biome, ruta), antes = foto(A.H); A.autoRegion();
    for (const id of CTL_ZONA) { const el = A.H[id];
      if (biome !== 'auto' || manual) { assert.deepEqual(foto(A.H)[id], antes[id], `${z}/${biome}/${id}: no se toca`); continue; }
      assert.equal(el.value, esperado[z][id], `${z}/${id}`); assert.equal(el.dataset.origen, 'zona'); assert.equal(el.eventos, 0, 'como antes: sin evento change'); }
  }
  // sin recorrido no hace nada
  const A = app({ castor: control('castor', false, undefined, 'previo') }, 'auto', []); A.autoRegion(); assert.equal(A.H.castor.value, 'previo');
});

test('ETAPA 3: la etiqueta «zona» guardada no cambia lo que sale al reabrir (la zona la vuelve a escribir igual, el paisaje la puede pisar)', () => {
  // proyecto guardado después de la Etapa 3: origenes { castor:'zona', usnea:'zona' }, paisaje automático, en Tierra del Fuego
  const A = app({ castor: control('castor', false, 'zona', '1'), usnea: control('usnea', false, 'zona', '1'), treeLean: control('treeLean', false, 'zona', '1') }, 'auto', RUTAS.tdf);
  A.autoRegion(); assert.deepEqual(CTL_ZONA.map(id => A.H[id].value), ['1', '1', '1']);
  // elegir «Estepa» después: bioma > zona, la barba de viejo pasa a 0 (antes igual: no era manual)
  A.H.biome.value = 'steppe'; A.applyBiome('steppe'); assert.equal(A.H.usnea.value, '0'); assert.equal(A.H.usnea.dataset.origen, 'bioma');
  // un «bioma» que quedó colgado (paisaje Automático otra vez) lo pisa la zona, como antes
  A.H.biome.value = 'auto'; A.autoRegion(); assert.equal(A.H.usnea.value, '1'); assert.equal(A.H.usnea.dataset.origen, 'zona');
});

// ---------- 4) dentro de la app compilada (Chrome headless, sin generar) ----------
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('PRECEDENCIA:INICIO') ? 'index.html sin compilar con la Etapa 3 (python3 build.py)' : false;
test('ETAPA 3 en la app: nieve tuya sobrevive al paisaje, la zona deja «zona» y se conserva al guardar y reabrir', { skip: salto, timeout: 600000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'recto', km: 0.3 });
  const B = await abrir({ html: IDX, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 1500, chrome: CHROME });
  const ev = async js => { const r = await evaluar(B.S, `(async()=>{${js}})()`, 120000, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 120)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject === "function" && typeof PRECEDENCIA === "object"', 5000); if (r.ok && r.valor) break; await sleep(500); }
    const r = await ev(`await loadProject(${JSON.stringify(P)}); const bi = $('#biome'), sn = $('#snow');
      bi.value = 'mountain'; applyBiome('mountain'); const conMontana = sn.checked;
      sn.dataset.manual = '1'; sn.dataset.origen = 'usuario'; bi.value = 'steppe'; applyBiome('steppe'); const tuya = sn.checked;
      delete sn.dataset.manual; sn.dataset.origen = 'bioma'; bi.value = 'mountain'; applyBiome('mountain'); bi.value = 'auto'; applyBiome('auto'); const delPaisaje = sn.checked;
      autoRegion(); const st = projectState(); const og = ['castor', 'usnea', 'treeLean'].map(id => st.origenes[id]);
      const vals = ['castor', 'usnea', 'treeLean'].map(id => $('#' + id).value);
      await loadProject(JSON.parse(JSON.stringify(st))); const og2 = ['castor', 'usnea', 'treeLean'].map(id => $('#' + id).dataset.origen);
      const man = ['castor', 'usnea', 'treeLean'].map(id => !!$('#' + id).dataset.manual); autoRegion();
      const vals2 = ['castor', 'usnea', 'treeLean'].map(id => $('#' + id).value), reg = PRECEDENCIA.resumen();
      // P-7: abrir otro proyecto sin «origenes» no deja la etiqueta del anterior (antes quedaba «usuario» sin la marca manual)
      await loadProject({ ...JSON.parse(JSON.stringify(st)), origenes: { castor: 'usuario' } }); const conU = [$('#castor').dataset.origen, !!$('#castor').dataset.manual];
      const sinOg = JSON.parse(JSON.stringify(st)); delete sinOg.origenes; await loadProject(sinOg);
      return { conMontana, tuya, delPaisaje, og, og2, man, vals, vals2, reg, conU, despues: [$('#castor').dataset.origen || null, !!$('#castor').dataset.manual] };`);
    assert.equal(r.conMontana, true); assert.equal(r.tuya, true, 'la nieve que prendiste vos no se apaga al cambiar de paisaje'); assert.equal(r.delPaisaje, false);
    assert.deepEqual(r.og, ['zona', 'zona', 'zona']); assert.deepEqual(r.og2, ['zona', 'zona', 'zona']); assert.deepEqual(r.man, [false, false, false]);
    assert.deepEqual(r.vals2, r.vals, 'reabrir da los mismos valores');
    assert.equal(r.reg.castor, 'zona'); assert.equal(r.reg.forest, 'auto');
    assert.deepEqual(r.conU, ['usuario', true]); assert.deepEqual(r.despues, [null, false], 'quedó la etiqueta del proyecto anterior');
    assert.deepEqual(B.ev.excepciones, []);
  } finally { await B.cerrar(); }
});
