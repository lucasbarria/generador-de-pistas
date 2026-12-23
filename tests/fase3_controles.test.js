// FASE 3 (UX · controles): rango de los campos numéricos, sincronización al abrir un proyecto, ayuda y cobertura del
// guardado. Ejecuta la lógica real (UI_RANGOS de src/ui_v2.js; numCtl y sincronizarControlesCargados copiados tal cual de
// src/app.js y corridos con un DOM mínimo) y recorre src/template.html para buscar el uso de cada control.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { UI_RANGOS, UIV2_HUELLA } = require('../src/ui_v2.js');
const T = require('./helpers/controles_template.js');

const SRC = path.join(T.ROOT, 'src');
const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
const CTL = T.leerControles(), HELP = T.leerHELP();
const porId = Object.fromEntries(CTL.map(c => [c.id, c]));

// copia una función de nivel superior de app.js (por nombre) para correrla aislada
function funcionDeApp(nombre) {
  const i = APP.indexOf('function ' + nombre + '('); assert.ok(i >= 0, 'no está ' + nombre + ' en app.js');
  let d = 0; for (let k = APP.indexOf('{', i); k < APP.length; k++) {
    const ch = APP[k]; if (ch === "'" || ch === '"' || ch === '`') { for (k++; k < APP.length && APP[k] !== ch; k++) if (APP[k] === '\\') k++; continue; }
    if (ch === '{') d++; else if (ch === '}' && !--d) return APP.slice(i, k + 1); }
  throw new Error('sin cierre: ' + nombre);
}
// campo numérico falso con lo que lee numCtl (value, defaultValue, min, max), armado desde el template
function campo(id, value) { const a = porId[id].attrs; return { id, value: String(value), defaultValue: a.value || '', min: a.min || '', max: a.max || '' }; }

test('UI_RANGOS.acotar: vacío o ilegible = valor por defecto; fuera de rango = el límite; adentro = tal cual', () => {
  const r = { min: '3', max: '20', def: 7 };
  assert.deepEqual(UI_RANGOS.acotar('', r), { valor: 7, motivo: 'vacio' });
  assert.deepEqual(UI_RANGOS.acotar('7,5', r), { valor: 7, motivo: 'invalido' });
  assert.deepEqual(UI_RANGOS.acotar('0', r), { valor: 3, motivo: 'bajo' });
  assert.deepEqual(UI_RANGOS.acotar('-4', r), { valor: 3, motivo: 'bajo' });
  assert.deepEqual(UI_RANGOS.acotar('500', r), { valor: 20, motivo: 'alto' });
  assert.deepEqual(UI_RANGOS.acotar(' 8.5 ', r), { valor: 8.5, motivo: null });
  assert.deepEqual(UI_RANGOS.acotar('12', {}), { valor: 12, motivo: null }, 'sin min/max no se acota');
  assert.equal(UI_RANGOS.aviso('Ancho', '', r, UI_RANGOS.acotar('', r)), null, 'vacío = automático: sin aviso');
  assert.equal(UI_RANGOS.aviso('Ancho', '500', r, UI_RANGOS.acotar('500', r)), '«Ancho»: 500 está fuera del rango 3–20; se usa 20.');
  assert.match(UI_RANGOS.aviso('Tamaño', '0.1', { min: '0.3', max: '2.5' }, UI_RANGOS.acotar('0.1', { min: '0.3', max: '2.5' })), /0,1 está fuera del rango 0,3–2,5; se usa 0,3/);
});

test('numCtl (app.js): opt() ya no manda 0 ni valores absurdos a la generación', () => {
  const src = funcionDeApp('numCtl');
  const corre = (id, v, def) => { const el = campo(id, v); const numCtl = Function('$', 'UI_RANGOS', 'document', src + '; return numCtl;')(() => el, UI_RANGOS, {}); return numCtl(id, def); };
  assert.equal(corre('width', '', 7), 4, 'ancho vacío: antes 0 m; UX M9-B: el valor de la plantilla (4 m; en un proyecto guardado caminoDef() lo pone en 7)');
  assert.equal(corre('width', '0', 7), 3, 'ancho 0: al mínimo del template');
  assert.equal(corre('width', '80', 7), 20);
  assert.equal(corre('width', '6.5', 7), 6.5);
  assert.equal(corre('margin', '5000', 150), 1000, 'margen de 5000 m: antes pasaba y reventaba la memoria');
  assert.equal(corre('hsmooth', 'abc', 40), 40);
  assert.equal(corre('treeClear', '0', 0.8), 0.3, 'igual que el Math.max(0.3, …) de antes');
  assert.equal(corre('paisajeK', '0', 1), 0, 'intensidad 0: antes «+v || 1» la convertía en 1');
  assert.equal(corre('snowAlt', '0', 2500), 0, 'la nieve «en todo el tramo» de la V2 (0 m) se respeta');
  assert.equal(corre('snowAlt', '', 2500), 2500);
});

test('opt() y paisajeCfg() leen con numCtl los campos que sin rango rompían la generación', () => {
  const opt = funcionDeApp('opt'), pais = funcionDeApp('paisajeCfg');
  for (const [id, f] of [['width', opt], ['margin', opt], ['hsmooth', opt], ['treeClear', opt], ['snowAlt', opt], ['paisajeK', pais]]) {
    assert.ok(f.includes("numCtl('" + id + "'"), id + ' tiene que leerse con numCtl');
    if (id !== 'snowAlt') { const a = porId[id].attrs; assert.ok(a.min !== undefined && a.max !== undefined, id + ': el template tiene que tener min y max'); }
  }
});

test('sincronizarControlesCargados (app.js): al abrir un proyecto se avisa a los controles con estado propio', () => {
  const src = funcionDeApp('sincronizarControlesCargados'), ev = [];
  const el = (id, extra) => Object.assign({ id, dispatchEvent: e => ev.push(id + ':' + e.type), closest: () => null }, extra);
  const ranges = [el('wear'), el('stones'), el('rpGlobalBrightness', { closest: s => s === '#renderProfilesPanel' ? {} : null })];
  const doc = { getElementById: id => el(id), querySelectorAll: () => ranges };
  const corre = IN => { ev.length = 0; Function('document', 'Event', src + '; return sincronizarControlesCargados;')(doc, class { constructor(t) { this.type = t; } })(IN); return ev.slice(); };
  assert.deepEqual(corre({ packOn: true, rgTrans: '50', rpDestino: 'rbr', wear: '1.4', rpGlobalBrightness: '1.2' }),
    ['packOn:change', 'rgSect:change', 'rpDestino:change', 'wear:input'], 'el panel de luz no recibe «input» (crearía ajustes)');
  assert.deepEqual(corre({}), [], 'proyecto sin esos controles: no se toca nada');
});

test('loadProject llama a la sincronización y projectState guarda los textarea (sectores rg_*)', () => {
  assert.ok(funcionDeApp('loadProjectG').includes('sincronizarControlesCargados(st.inputs'));
  const ps = funcionDeApp('projectState'); assert.ok(ps.includes("aside textarea[id]") && ps.includes("'diagTexto'"));
  assert.ok(T.guardado(porId.rgSect), 'rgSect entra en el proyecto');
  assert.equal(UIV2_HUELLA.clase({ id: 'rgSect', type: 'textarea' }), 'gen', 'y cambiarlo deja la pista desactualizada en la V2');
  assert.equal(UIV2_HUELLA.clase({ id: 'diagTexto', type: 'textarea' }), null);
});

test('template: ids únicos (loadProject restaura por id) y valores por defecto dentro de su propio rango', () => {
  const vistos = new Set(); for (const c of CTL) { assert.ok(!vistos.has(c.id), 'id repetido: ' + c.id); vistos.add(c.id); }
  for (const c of CTL) { if (c.tag !== 'input' || !['number', 'range'].includes(c.type)) continue; const { value: v, min, max } = c.attrs; if (v == null || v === '') continue;
    if (min != null) assert.ok(+v >= +min, `${c.id}: valor ${v} < min ${min}`); if (max != null) assert.ok(+v <= +max, `${c.id}: valor ${v} > max ${max}`); }
  for (const c of CTL) if (c.tag === 'select' && c.id !== 'surfKey' /* lo llena app.js con las superficies */) assert.ok(c.opciones.length > 0, c.id + ' sin opciones');
});

// Uso de cada control en el código: el id literal o una familia que se arma con un prefijo (verificada aparte).
const JS = fs.readdirSync(SRC).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
const FAMILIAS = [[/^sup_/, 'Object.keys(M7INFRA.CTL)' /* M7-G: la tabla CTL de src/m7_infra.js; cada uno probado en tests/m7g_integracion.test.js */], [/^geo_/, "getElementById('geo_' + k)"], [/^envP[1-5]$/, "el('env' + PKEYS[i])"], [/^rp(Global|Class)/, "'[data-rp-"]];
test('cada control del template tiene código que lo usa (0 controles sin ningún uso)', () => {
  const sinUso = CTL.filter(c => { const fam = FAMILIAS.find(([re]) => re.test(c.id)); if (fam) return !JS.includes(fam[1]);
    return !new RegExp(`['"\`]#?${c.id}['"\`]|#${c.id}\\b`).test(JS); }).map(c => c.id);
  assert.deepEqual(sinUso, []);
});

// Desconectados conocidos (docs/auditorias/FASE3_UX_CONTROLES.md): tienen código de interfaz pero su valor no llega a la
// generación. Mientras sea así tienen que seguir ocultos; si alguien los muestra, primero hay que conectarlos (o quitarlos).
// 21/12/2026 (decisión de Lucas, UX-001): el panel «Entorno nuevo» se retiró (no llegaba a la generación); quedan solo los demás.
const DESCONECTADOS = ['gpsFile'];
const RETIRADOS = ['entornoPanel', 'envBosque', 'envDens', 'envSecas', 'envCaidos', 'envRamas', 'envRamasN', 'envRocasDens', 'envP1', 'envP2', 'envP3', 'envP4', 'envP5',
  'envMezclaRec', 'envCordAlto', 'envCordBase', 'envCordCortes', 'envSemRnd', 'envPreview', 'envSem', 'envSuma', 'envEstado', 'bordeSeed', 'bordeOtra'];
test('los controles desconectados conocidos siguen ocultos; los del panel «Entorno nuevo» ya no existen y nada usa ENTORNO_UI', () => {
  for (const id of DESCONECTADOS) assert.equal(T.visibilidad(porId[id]), 'oculto', id + ' se ve pero no hace nada');
  const TPL = fs.readFileSync(path.join(SRC, 'template.html'), 'utf8');
  for (const id of RETIRADOS) assert.ok(!porId[id] && !TPL.includes('id="' + id + '"'), id + ' sigue en el template');
  for (const f of fs.readdirSync(SRC).filter(f => /\.js$/.test(f))) assert.doesNotMatch(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\/\/.*$/gm, ''), /ENTORNO_UI\s*[.(]|typeof ENTORNO_UI/, f + ' usa ENTORNO_UI');
  assert.ok(!fs.existsSync(path.join(SRC, 'entorno_ui.js')), 'src/entorno_ui.js se retiró');
});

test('ayuda: todo control visible (Simple y Avanzado) tiene HELP o title', () => {
  const sin = CTL.filter(c => ['S', 'A', 'S-only'].includes(T.visibilidad(c)) && !T.ayuda(c, HELP)).map(c => c.id);
  assert.deepEqual(sin, []);
});
