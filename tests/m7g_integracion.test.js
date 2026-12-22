// M7-G (16/12/2026): integración de «Superficies dinámicas» con el núcleo, tierra/ripio, nieve/hielo y la exportación de M4.
// Tests de comportamiento: se arma `sup` con src/m7_infra.js desde controles simulados y se mira la salida real
// (extension/charcos.lua, ext_config.ini y archivos del ZIP) que arma src/efectos_agua.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const INFRA = require('../src/m7_infra.js');
const N = require('../src/superficie_nucleo.js');
const E = require('../src/efectos_agua.js');
const TI = require('../src/superficie_tierra.js');
const NV = require('../src/superficie_nieve.js');

// controles simulados: { id: valor } → get(id) con la forma de un elemento (checked / value)
function controles(v) {
  const el = {}; for (const [id, c] of Object.entries(INFRA.CTL)) { const x = id in v ? v[id] : c[2]; el[id] = c[1] === 'b' ? { type: 'checkbox', checked: !!x } : { type: c[1] === 's' ? 'select' : 'number', value: String(x) }; }
  return id => el[id] || null;
}
// recorrido sintético: recta de 600 m con largada a 100 m (zona previa), en coordenadas del generador, cada 2 m
function resRecta(largo = 600, start = 100) { const C = []; for (let d = 0; d <= largo; d += 2) C.push([d, 0]); return { C, zone: { start, finish: largo - 50 } }; }
const SECC = ['ROAD', 'GRASS', 'KERB', 'SAND', 'CLAY', 'GRAVEL', 'MUD', 'SNOW', 'ICE'];
// salida completa de la exportación de superficies para una configuración de controles
function salida(v, secc = SECC, o = {}) {
  const cfg = INFRA.supCfg(controles(v), o), r = INFRA.sup(resRecta(), secc, cfg, o.edits), c = { ...E.DEF, on: false };
  const A = E.archivos([], c, r.sup || undefined);
  return { r, ini: A.length ? E.extSeccion(c, r.sup || undefined) : '', lua: A.length ? new TextDecoder().decode(typeof A[0].datos === 'string' ? Buffer.from(A[0].datos) : A[0].datos) : '', archivos: A.map(a => a.ruta) };
}

test('M7-G: por defecto todo apagado → sin sup, sin archivos y sección de M4 idéntica', () => {
  const cfg = INFRA.supCfg(controles({}));
  assert.strictEqual(cfg.on, false);
  const r = INFRA.sup(resRecta(), SECC, cfg);
  assert.strictEqual(r.sup, null);
  // sin controles (proyecto viejo / sin DOM): también apagado
  assert.strictEqual(INFRA.supCfg(() => null).on, false);
  const c = { ...E.DEF };
  assert.deepStrictEqual(E.archivos([], c, undefined), []);
  assert.strictEqual(E.extSeccion(c, undefined), E.extSeccion(c));
  const ch = [[1, 10, 0, 100, 2, 0.1]];
  assert.deepStrictEqual(E.archivos(ch, c, r.sup || undefined).map(a => a.ruta), E.archivos(ch, c).map(a => a.ruta));
});

test('M7-G: valores por defecto de los controles = los de SUP_TIERRA.DEF y SUP_NIEVE.DEF, y el template los trae', () => {
  const cfg = INFRA.supCfg(controles({ sup_on: true }));
  for (const f of ['tierra', 'ripio']) for (const k of Object.keys(TI.DEF[f])) assert.strictEqual(+cfg[f][k], +TI.DEF[f][k], `${f}.${k}`);
  const n = NV.config(cfg.nieve), d = NV.config(NV.DEF);
  assert.deepStrictEqual(n, d);
  // template: cada control existe una sola vez y con el valor por defecto de CTL
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  for (const [id, c] of Object.entries(INFRA.CTL)) {
    const m = tpl.match(new RegExp(`<(input|select)[^>]*id="${id}"[^>]*>`, 'g')); assert.ok(m && m.length === 1, id);
    if (c[1] === 'b') assert.strictEqual(/\schecked/.test(m[0]), c[2], id);
    else if (c[1] === 'n') assert.ok(m[0].includes(`value="${c[2]}"`), id);
    else { const sel = tpl.slice(tpl.indexOf(m[0])).split('</select>')[0]; assert.ok(sel.includes(`value="${c[2]}" selected`), id); }
  }
});

test('M7-G: sup con eje desde res.C (largada = s 0), familias presentes en el orden de surfaces.ini y firmas por sector', () => {
  const cfg = INFRA.supCfg(controles({ sup_on: true }));
  const r = INFRA.sup(resRecta(), ['ROAD', 'GRASS', 'KERB', 'SAND', 'SNOW', 'GRAVEL', 'CLAY'], cfg, [{ kind: 'surface', key: 'SNOW', d0: 300, d1: 400 }]);
  assert.deepStrictEqual(r.sup.familias, ['nieve', 'ripio', 'tierra']);
  assert.strictEqual(r.sup.eje.s0, -100); // 100 m de zona previa: la largada (d = 100) es s = 0
  assert.strictEqual(r.sup.eje.x[r.sup.eje.x.indexOf(100)], 100);
  assert.ok(N.activo(r.sup));
  const q = N.clave(200, 0).sector; assert.ok(r.sup.superficies[q].includes('SNOW@200-300'));
  // una superficie destildada no entra; ninguna presente → aviso y sin sup
  assert.deepStrictEqual(INFRA.sup(resRecta(), SECC, INFRA.supCfg(controles({ sup_on: true, sup_nieve: false }))).sup.familias, ['tierra', 'ripio', 'barro', 'hielo']);
  const sola = INFRA.sup(resRecta(), ['ROAD', 'GRASS', 'KERB', 'SAND'], cfg);
  assert.strictEqual(sola.sup, null); assert.match(sola.aviso, /no tiene tierra/);
});

test('M7-G: prendido → charcos.lua con el núcleo y las 5 familias, claves de E/F en el ext_config y los WAV de tierra, ripio y nieve', () => {
  const s = salida({ sup_on: true });
  assert.deepStrictEqual(s.archivos, ['extension/charcos.lua', 'extension/sfx/nieve_crujido.wav', 'extension/sfx/tierra_rodado.wav', 'extension/sfx/ripio_crujido.wav']);
  for (const k of ['superficies = 1', 'perfilSuperficie = 2', 'persistenciaSuperficie = 0', 'tierraIntensidad = 1', 'ripioPasadasHuella = 4', 'nieveDinamica = 1', 'hieloPasadas = 30']) assert.ok(s.ini.includes(k), k);
  assert.ok(s.ini.includes('SCRIPT = charcos.lua'));
  for (const f of ['tierra', 'ripio', 'barro', 'nieve', 'hielo']) assert.ok(s.lua.includes(`id = '${f}'`), f);
  assert.ok(s.lua.includes('M7E.instalar') && s.lua.includes('M7-F'), 'reglas de E y F en el script');
  assert.ok(s.lua.includes("local SUP_DATOS = { nsec"), 'eje exportado');
});

test('M7-G: cada control de «Superficies dinámicas» cambia la salida real (ningún control decorativo)', () => {
  const base = salida({ sup_on: true }), txt = s => s.ini + '\n' + s.lua + '\n' + s.archivos.join(',');
  const cambio = { sup_on: false, sup_tierra: false, sup_ripio: false, sup_barro: false, sup_nieve: false, sup_hielo: false, sup_desgaste: 1.5, sup_efectos: 0.5,
    sup_persist: 'persistente', sup_reset: true, sup_perfil: 'alto', sup_caducidad: 48, sup_t_huella: 9, sup_t_compacta: 20, sup_t_desp: 0.5, sup_t_rec: 0.2,
    sup_t_humedad: 0.5, sup_t_capa: false, sup_r_huella: 7, sup_r_compacta: 30, sup_r_desp: 1.5, sup_r_rec: 0.1, sup_r_capa: false, sup_n_compacta: 20,
    sup_n_removida: 12, sup_n_rec: 0.05, sup_n_clima: false, sup_n_capa: false, sup_h_pulido: 40, sup_h_rec: 0.02, sup_h_clavos: 'si' };
  assert.deepStrictEqual(Object.keys(cambio).sort(), Object.keys(INFRA.CTL).sort(), 'todos los controles probados');
  for (const [id, v] of Object.entries(cambio)) assert.notStrictEqual(txt(salida({ sup_on: true, [id]: v })), txt(base), id);
  // clavos «automático» sigue a «Neumáticos con clavos» del generador
  assert.notStrictEqual(txt(salida({ sup_on: true }, SECC, { clavosGen: true })), txt(base));
  assert.ok(salida({ sup_on: true, sup_h_clavos: 'si' }).ini.includes('hieloClavos = 1'));
  assert.ok(salida({ sup_on: true, sup_persist: 'persistente' }).ini.includes('persistenciaSuperficie = 1'));
});

test('M7-G: botones «Recomendado» y «Como antes» escriben los controles y avisan con change', () => {
  const el = {}; for (const [id, c] of Object.entries(INFRA.CTL)) el[id] = c[1] === 'b' ? { type: 'checkbox', checked: false } : { type: 'x', value: 'basura' };
  const vistos = [], get = id => el[id] || null;
  const n = INFRA.aplicar(get, INFRA.recomendadosSup(), e => vistos.push(e));
  assert.strictEqual(n.length, vistos.length); assert.ok(n.length > 20);
  const cfg = INFRA.supCfg(get); assert.strictEqual(cfg.on, true); assert.strictEqual(cfg.perfil, 'medio');
  assert.deepStrictEqual(INFRA.aplicar(get, INFRA.recomendadosSup()), [], 'idempotente');
  const inf = { m7ext: { value: 'actual' }, m7sen: { value: 'actual' }, m7cronoOn: { type: 'checkbox', checked: false }, rallyZones: { type: 'checkbox', checked: true } };
  assert.deepStrictEqual(INFRA.aplicar(id => inf[id], INFRA.INFRA_RECOM).sort(), ['m7cronoOn', 'm7ext', 'm7sen']);
  assert.strictEqual(inf.m7ext.value, 'larga'); assert.strictEqual(inf.m7sen.value, 'fia');
  INFRA.aplicar(id => inf[id], INFRA.INFRA_ACTUAL); assert.strictEqual(inf.m7ext.value, 'actual'); assert.strictEqual(inf.m7cronoOn.checked, false);
});

test('M7-G: build.py incluye los módulos de E, F y G (en el navegador G.SUP_TIERRA, G.SUP_NIEVE, G.M7INFRA)', () => {
  const b = fs.readFileSync(path.join(__dirname, '..', 'build.py'), 'utf8');
  for (const [f, g] of [['superficie_tierra.js', 'SUP_TIERRA'], ['superficie_nieve.js', 'SUP_NIEVE'], ['m7_infra.js', 'M7INFRA']]) {
    assert.ok(b.includes(`(s / '${f}')`), f);
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    assert.ok(src.includes(`if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.${g} = API;`), `${f}: la línea que reemplaza build.py existe tal cual`);
  }
});
