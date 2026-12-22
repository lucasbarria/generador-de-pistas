// Tarea 21/12/2026 (Lucas, decisión definitiva): «Usar el pack». En superficies no asfálticas el pack de Río Grande es obligatorio, la
// casilla se ve tildada y bloqueada con el aviso, y ningún preset ni etapa de la generación la contradice.
// Corre el código REAL de src/app.js (PACK_REGLA entre sus marcas, packSincronizar, packUI, el manejador de #packOn y PRESETS completo
// con apply/loadTex) con controles y un PACK de mentira. La parte en Chrome (app entera, vista 3D y KN5) está en tests/pack_entorno.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
function bloque(ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }
function entre(a, b) { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, 'faltan las marcas ' + a); return src.slice(i + a.length, j); }
const linea = ini => { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); return src.slice(i, src.indexOf('\n', i)); };

// las superficies que ofrece la interfaz (#surface del template): asfalto y todas las demás
const SUPERFICIES = [...tpl.match(/<select id="surface">([\s\S]*?)<\/select>/)[1].matchAll(/value="([^"]+)"/g)].map(m => m[1]);
const RUTAS = { rio_grande: [[-53.8, -67.7], [-53.81, -67.71]], fuera: [[-45, -70], [-45.01, -70.01]] };

// app de mentira: controles, PACK con el contrato que usa app.js (items/on/pref/pre, changed, refrescar, classify) y PRESETS real
function app({ superficie = 'gravel', preset = 'auto', ruta = 'fuera', pref = false, edits = [], items = [], fallaDescarga = false } = {}) {
  const ctl = id => ({ id, value: '', checked: false, disabled: false, dataset: {}, style: {}, textContent: '', listeners: {}, closest: () => ({ style: {} }), addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); } });
  const H = { surface: Object.assign(ctl('surface'), { value: superficie }), pisoPreset: Object.assign(ctl('pisoPreset'), { value: preset }), packOn: ctl('packOn'), packAviso: ctl('packAviso'), density: Object.assign(ctl('density'), { value: '1' }) };
  const $ = sel => H[String(sel).replace(/^#/, '')] || null, logs = [];
  const PACK = { items: items.slice(), on: pref, pref, pre: null, guardados: 0, refrescos: 0,
    changed() { this.guardados++; this.refrescos++; }, refrescar() { this.refrescos++; }, classify: it => /track/.test(it.name) ? 'det_track' : /west_dry\.dds$/.test(it.name) ? 'det_road' : 'none' };
  const S = { routeGeom: RUTAS[ruta], edits };
  const code = `${bloque('const PRESETS = {')};\n${entre('/* PACK_REGLA:INICIO */', '/* PACK_REGLA:FIN */')}\n${bloque('function packSincronizar()')}\n${bloque('function packUI(R)')}\n`
    + `const onchange = () => { ${linea("$('#packOn').onchange = () => {").replace("$('#packOn').onchange = () => {", '').replace(/};\s*$/, '')} };\n`
    + 'return { PRESETS, PACK_REGLA, packSincronizar, packUI, onchange };';
  const A = new Function('$', 'S', 'PACK', 'log', 'LOCAL', 'location', 'fetch', 'fileToCanvas', 'reportAoRoughH', 'zonaBanner', 'SURF', 'document', 'console', code)(
    $, S, PACK, (m, c) => logs.push([m, c]), { fetchBlob: async () => { if (fallaDescarga) throw new Error('sin conexión'); return { size: 5000, type: 'image/png' }; } }, { protocol: 'file:', hostname: '' },
    async () => { throw new Error('sin red'); }, async () => ({ w: 1 }), () => {}, () => {}, { GRAVEL: { name: 'Ripio' }, CLAY: { name: 'Tierra arcillosa' } }, {}, { warn() {} });
  return Object.assign(A, { H, PACK, S, logs });
}
// la regla de antes (PRESETS.apply hasta el 20/12) para comparar: texturas del preset = zona o (preset automático y piso no asfalto)
const viejo = (superficie, preset, zona) => zona || (preset === 'auto' && superficie !== 'asphalt' ? 'ripio_rio_grande' : null);

test('pack 1–4: asfalto no lo obliga; ripio, tierra y todas las demás superficies sí (con el aviso pedido)', () => {
  assert.deepEqual(SUPERFICIES, ['auto', 'asphalt', 'gravel', 'tierra', 'barro', 'nieve', 'hielo'], 'superficies del template');
  const { PACK_REGLA: R } = app();
  const asf = R.estado({ superficie: 'asphalt', zona: null, edits: [] });
  assert.equal(asf.obligatorio, false, 'asfalto fuera de la zona: manda la casilla'); assert.equal(asf.texId, null); assert.equal(asf.motivo, null);
  for (const s of SUPERFICIES.filter(s => s !== 'asphalt')) { const e = R.estado({ superficie: s, zona: null, edits: [] });
    assert.equal(e.obligatorio, true, s); assert.equal(e.texId, 'ripio_rio_grande', s); assert.equal(e.motivo, 'El pack de Río Grande es obligatorio para superficies no asfálticas.', s); }
  assert.equal(R.estado({ superficie: 'gravel', zona: null }).obligatorio, true, 'ripio'); assert.equal(R.estado({ superficie: 'tierra', zona: null }).obligatorio, true, 'tierra');
  // asfalto dentro de la zona del preset de Río Grande: ya lo prendía siempre (se conserva; motivo distinto)
  const az = R.estado({ superficie: 'asphalt', zona: 'ripio_rio_grande', edits: [] }); assert.equal(az.obligatorio, true); assert.equal(az.motivo, R.AVISO_ZONA);
});

test('pack: misma decisión que antes en todas las combinaciones, salvo «Genérico» con piso no asfáltico (ahora obliga)', () => {
  const { PACK_REGLA: R } = app(); const distintas = [];
  for (const s of SUPERFICIES) for (const preset of ['auto', 'ripio_rio_grande', 'generico']) for (const enZona of [false, true]) {
    const zona = preset === 'ripio_rio_grande' || (preset === 'auto' && enZona) ? 'ripio_rio_grande' : null; // lo que devuelve PRESETS.pick()
    const n = R.estado({ superficie: s, zona, edits: [] }).texId, v = viejo(s, preset, zona); if (n !== v) distintas.push(`${s}/${preset}/${enZona ? 'zona' : 'fuera'}: ${v} → ${n}`); }
  assert.deepEqual(distintas, SUPERFICIES.filter(s => s !== 'asphalt').flatMap(s => [`${s}/generico/fuera: null → ripio_rio_grande`, `${s}/generico/zona: null → ripio_rio_grande`]));
});

test('pack: pista con varias superficies — un tramo no asfáltico elegido en el editor obliga al pack aunque «Superficie» sea asfalto', () => {
  const { PACK_REGLA: R } = app();
  const e1 = R.estado({ superficie: 'asphalt', zona: null, edits: [{ kind: 'surface', key: 'GRAVEL', d0: 0, d1: 100 }, { kind: 'width', w: 7 }] });
  assert.equal(e1.obligatorio, true); assert.deepEqual(e1.tramos, ['GRAVEL']); assert.equal(e1.motivo, R.AVISO);
  assert.equal(R.estado({ superficie: 'asphalt', zona: null, edits: [{ kind: 'piso', road: 'CLAY' }] }).obligatorio, true, 'editor «Piso» con calzada');
  for (const ed of [[{ kind: 'surface', key: 'ROAD' }], [{ kind: 'surface', key: 'WET' }], [{ kind: 'piso', road: 'keep' }], [{ kind: 'piso' }], [{ kind: 'bank', deg: 3 }]])
    assert.equal(R.estado({ superficie: 'asphalt', zona: null, edits: ed }).obligatorio, false, JSON.stringify(ed));
  assert.deepEqual(R.tramosNoAsfalto([{ kind: 'surface', key: 'MUD' }, { kind: 'surface', key: 'MUD' }, { kind: 'piso', road: 'SNOW' }]), ['MUD', 'SNOW']);
  // ripio global con un tramo de asfalto: sigue obligatorio (hay piso no asfáltico)
  assert.equal(R.estado({ superficie: 'gravel', zona: null, edits: [{ kind: 'surface', key: 'ROAD' }] }).obligatorio, true);
});

test('pack 5–6: la casilla muestra el estado efectivo y no deja apagar el pack cuando es obligatorio', () => {
  const A = app({ superficie: 'gravel', pref: false });
  A.packSincronizar();
  assert.equal(A.PACK.on, true, 'efectivo: prendido'); assert.equal(A.PACK.pref, false, 'la elección del usuario no se pisa');
  assert.equal(A.H.packOn.checked, true, 'tildada'); assert.equal(A.H.packOn.disabled, true, 'bloqueada');
  assert.equal(A.H.packAviso.textContent, 'El pack de Río Grande es obligatorio para superficies no asfálticas.'); assert.equal(A.H.packAviso.style.display, '');
  // intento de apagarla (un evento de cambio con la casilla destildada, por ejemplo desde un script o un proyecto viejo)
  A.H.packOn.checked = false; A.onchange(); A.packUI();
  assert.equal(A.PACK.on, true, 'sigue prendido'); assert.equal(A.H.packOn.checked, true, 'vuelve a mostrarse tildada');
  // asfalto: la casilla manda y refleja lo elegido
  const B = app({ superficie: 'asphalt', pref: true }); B.packSincronizar();
  assert.equal(B.H.packOn.disabled, false); assert.equal(B.H.packOn.checked, true); assert.equal(B.H.packAviso.textContent, ''); assert.equal(B.H.packAviso.style.display, 'none');
  B.H.packOn.checked = false; B.onchange(); assert.equal(B.PACK.on, false); assert.equal(B.PACK.pref, false); assert.equal(B.PACK.guardados, 1, 'se guarda la elección');
  B.packUI(); assert.equal(B.H.packOn.checked, false);
});

test('pack 7: un preset (de zona, automático o «Genérico») no contradice la regla al generar', async () => {
  for (const [preset, ruta] of [['auto', 'rio_grande'], ['auto', 'fuera'], ['ripio_rio_grande', 'fuera'], ['generico', 'fuera'], ['generico', 'rio_grande']]) {
    const A = app({ superficie: 'gravel', preset, ruta, pref: false }); await A.PRESETS.apply();
    assert.equal(A.PACK.on, true, `${preset}/${ruta}: pack prendido`); assert.ok(A.PACK.items.some(i => i.pre), `${preset}/${ruta}: texturas del preset cargadas`);
    assert.equal(A.PACK.items.filter(i => i.pre).length, A.PRESETS.list.ripio_rio_grande.texturas.length, 'todas las del preset, sin cambiar la lista');
    assert.equal(A.PACK.pref, false, 'la elección guardada queda'); assert.equal(A.H.packOn.checked, true); assert.equal(A.H.packOn.disabled, true);
    assert.equal(A.PRESETS.cur, preset === 'generico' || (preset === 'auto' && ruta === 'fuera') ? null : 'ripio_rio_grande', 'las reglas de bordes de Río Grande solo en su zona/preset (sin cambios)'); }
  // asfalto fuera de la zona con la casilla apagada: el preset NO prende el pack y saca sus texturas
  const B = app({ superficie: 'gravel', pref: false }); await B.PRESETS.apply(); B.H.surface.value = 'asphalt'; await B.PRESETS.apply();
  assert.equal(B.PACK.on, false); assert.ok(!B.PACK.items.some(i => i.pre)); assert.equal(B.H.packOn.disabled, false); assert.equal(B.H.packOn.checked, false);
  // con tu biblioteca rg_* (no se cargan las del preset) y piso no asfáltico: también obligatorio
  const C = app({ superficie: 'tierra', pref: false, items: [{ name: 'rg_west_dry.dds', role: 'det_road' }] }); await C.PRESETS.apply();
  assert.equal(C.PACK.on, true); assert.ok(!C.PACK.items.some(i => i.pre), 'manda tu biblioteca'); assert.equal(C.H.packOn.checked, true);
  // sin conexión: obligatorio pero sin texturas → la casilla no miente (aviso del fallo)
  const D = app({ superficie: 'gravel', pref: false, fallaDescarga: true }); await D.PRESETS.apply();
  assert.match(D.H.packAviso.textContent, /^El pack de Río Grande es obligatorio para superficies no asfálticas\. No se pudieron cargar/);
});

test('pack 8: cambiar la superficie actualiza la casilla y el estado efectivo (sin perder la elección del usuario)', () => {
  const A = app({ superficie: 'asphalt', pref: false }); A.packSincronizar();
  assert.deepEqual([A.PACK.on, A.H.packOn.checked, A.H.packOn.disabled], [false, false, false]);
  for (const [s, on] of [['gravel', true], ['asphalt', false], ['nieve', true], ['hielo', true], ['asphalt', false], ['auto', true]]) {
    A.H.surface.value = s; A.packSincronizar();
    assert.deepEqual([A.PACK.on, A.H.packOn.checked, A.H.packOn.disabled], [on, on, on], s); assert.equal(A.PACK.pref, false, s); }
  assert.equal(A.PACK.guardados, 0, 'cambiar el piso no reescribe la biblioteca ni la elección guardada');
  const B = app({ superficie: 'asphalt', pref: true }); B.packSincronizar(); B.H.surface.value = 'gravel'; B.packSincronizar(); B.H.surface.value = 'asphalt'; B.packSincronizar();
  assert.equal(B.PACK.on, true, 'al volver al asfalto queda lo que eligió el usuario');
  // un tramo de ripio agregado en el editor sobre una pista de asfalto
  B.PACK.pref = false; B.packSincronizar(); assert.equal(B.PACK.on, false); B.S.edits.push({ kind: 'surface', key: 'GRAVEL' }); B.packSincronizar(); assert.equal(B.PACK.on, true);
  // que el cambio de #surface en la app real dispare esto se prueba en Chrome (tests/pack_entorno.test.js)
});

test('pack 14: las texturas del pack y su lista no cambiaron (archivos de git, preset.json y PRESETS de app.js)', () => {
  const { execFileSync } = require('child_process'), ROOT = path.join(__dirname, '..');
  const { PRESETS } = app(), lista = PRESETS.list.ripio_rio_grande.texturas;
  const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets/pisos/ripio_rio_grande/preset.json'), 'utf8'));
  assert.deepEqual([...lista].sort(), pj.texturas.map(n => n.replace(/\.png$/, '')).sort(), 'PRESETS de app.js = preset.json');
  const dir = path.join(ROOT, 'presets/pisos/ripio_rio_grande/texturas');
  assert.deepEqual(fs.readdirSync(dir).filter(n => /\.png$/.test(n)).map(n => n.replace(/\.png$/, '')).sort(), [...lista].sort(), 'mismos archivos en la carpeta');
  // contra la base de esta tarea (2117849): ni los PNG del preset (punteros LFS) ni el preset.json cambiaron. Sin git (copia suelta): salteado.
  let git = null; try { git = execFileSync('git', ['-C', ROOT, 'diff', '--name-only', '2117849', '--', 'presets/', 'assets/', 'assets_ui/'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { git = null; }
  if (git !== null) assert.equal(git.trim(), '', 'archivos del pack modificados: ' + git);
});
