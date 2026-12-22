// M7-F (16/12/2026): generación de las familias nieve y hielo (src/superficie_nieve.js) dentro del script de superficie
// (src/superficie_nucleo.js + src/efectos_agua.js). El comportamiento del Lua se prueba en LuaJIT: tests/test_m7f_nieve_lua.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const NV = require('../src/superficie_nieve.js');
const N = require('../src/superficie_nucleo.js');
const EFX = require('../src/efectos_agua.js');

const recta = (L = 600) => { const P = []; for (let x = -100; x <= L; x += 2) P.push([x, 0]); return P; };
const SEC = ['ROAD', 'GRAVEL', 'SNOW', 'POWDER', 'ICE'];
const sup = (familias, extra = {}) => ({ eje: N.ejeDesdeGenerador(recta(), { pre: 100 }), familias, secciones: SEC, ...extra });
const script = s => EFX.script([], { ...EFX.DEF, on: false }, s);

test('F config: valores por defecto, límites y claves del ext_config', () => {
  const d = NV.config();
  assert.deepEqual(d, { on: 1, intensidadNieve: 1, intensidadHielo: 1, pasadasCompacta: 16, pasadasRemovida: 8, pasadasPulido: 30,
    recuperacionNieve: 0, recuperacionHielo: 0, polvo: 1, sonido: 1, clavos: 0, clima: 1, huellas: 1, capa: 1 });
  const c = NV.config({ intensidadNieve: 9, pasadasCompacta: 1, recuperacionHielo: -1, clavos: true, polvo: 'x', sonido: false });
  assert.equal(c.intensidadNieve, 2); assert.equal(c.pasadasCompacta, 2); assert.equal(c.recuperacionHielo, 0);
  assert.equal(c.clavos, 1); assert.equal(c.polvo, 1); assert.equal(c.sonido, 0);
  assert.deepEqual(NV.extClaves(sup(['ripio'])), []);
  const L = NV.extClaves(sup(['nieve'], { nieve: { pasadasPulido: 12 } }));
  assert.ok(L[0].startsWith(';'));
  assert.ok(L.includes('hieloPasadas = 12') && L.includes('nieveDinamica = 1') && L.includes('nieveClima = 1'));
  assert.equal(L.length, 1 + Object.keys(NV.CLAVES).length);
});

test('F Lua: solo nieve/hielo activas; partes comunes una vez antes de la primera; sin marcadores sueltos; nums y claves del núcleo', () => {
  assert.equal(NV.lua('ripio', sup(['ripio', 'nieve'])), null);
  assert.equal(NV.lua('hielo', sup(['nieve'])), null);
  const s = sup(['hielo', 'ripio', 'nieve']);
  const h = NV.lua('hielo', s), n = NV.lua('nieve', s);
  assert.ok(h.includes('local NVH = (function()') && !n.includes('local NVH = (function()'), 'comunes con la primera (hielo)');
  assert.ok(h.includes('NVH.dibujar') && !n.includes('NVH.dibujar'), 'un solo dibujo para las dos');
  for (const t of [h, n]) assert.equal(/__\w+__/.test(t.replace(/__cfgSection__/g, '')), false);
  assert.ok(n.includes(`num = ${N.FAMILIAS.nieve.num}, claves = { 'SNOW', 'POWDER' }`));
  assert.ok(h.includes(`num = ${N.FAMILIAS.hielo.num}, claves = { 'ICE' }`));
  assert.ok(h.includes(`local NUMN, NUMH = ${N.FAMILIAS.nieve.num}, ${N.FAMILIAS.hielo.num}`));
  // la configuración del generador llega como valor por defecto de cfgv (el ext_config la puede cambiar)
  const c = NV.lua('nieve', sup(['nieve'], { nieve: { pasadasCompacta: 4, clavos: true } }));
  assert.ok(c.includes("cfgv('nievePasadas', 4)") && c.includes("cfgv('hieloClavos', 1)"));
  // nunca se escribe S en la familia nieve (la nieve no se vuelve hielo); no hay física
  const soloNieve = NV.LUA_NIEVE;
  assert.equal(/'S'/.test(soloNieve), false);
  for (const t of [h, n]) assert.equal(/setGripDecrease|addTrackSurface|physics\./.test(t), false);
});

test('F núcleo: con nieve/hielo usa las reglas de M7-F; las otras familias quedan como en E0', () => {
  const s = sup(['ripio', 'nieve', 'hielo']);
  const lua = N.luaFamilias(s);
  assert.ok(lua.includes(N.FAMILIA_LUA('ripio')), 'ripio: registro de E0 (más las reglas de M7-E)');
  assert.equal(lua.includes(N.FAMILIA_LUA('nieve')), false);
  assert.ok(lua.includes("registrarFamilia({ id = 'nieve'") && lua.includes("registrarFamilia({ id = 'hielo'"));
  assert.equal(N.luaFamilias(sup(['ripio'])).includes('NVH'), false, 'sin nieve/hielo, nada de M7-F');
  assert.equal(N.luaFamilias({ ...sup(['nieve']), eje: null }), '', 'sin eje el núcleo está inactivo');
  const txt = script(s);
  const i0 = txt.indexOf('local function registrarFamilia'), i1 = txt.indexOf('local NVH = (function()'), i2 = txt.indexOf('-- ---------- M7-E0 · carga, bucle');
  assert.ok(i0 > 0 && i0 < i1 && i1 < txt.indexOf("id = 'nieve'") && txt.indexOf("id = 'hielo'") < i2, 'después de la base del núcleo y antes del bucle');
  // sin núcleo (sin sup) el script de M4 no cambia
  assert.equal(EFX.script([[1, 50, -0.75, 100, 0.3, 0.06]], EFX.DEF).includes('NVH'), false);
});

test('F archivos: crujido de nieve en el ZIP solo con la familia nieve y el sonido activos', () => {
  const r = f => EFX.archivos([], { ...EFX.DEF, on: false }, f).map(a => a.ruta);
  assert.ok(r(sup(['nieve'])).includes('extension/sfx/nieve_crujido.wav'));
  assert.ok(r(sup(['nieve'])).includes('extension/charcos.lua'));
  assert.equal(r(sup(['hielo'])).includes('extension/sfx/nieve_crujido.wav'), false);
  assert.equal(r(sup(['nieve'], { nieve: { sonido: false } })).includes('extension/sfx/nieve_crujido.wav'), false);
  assert.deepEqual(r(null), []);
  // WAV PCM 16 bits mono 22 050 Hz, 2 s, pico ≤ 0,7, loop sin salto grande entre el final y el principio, determinista
  const w = NV.crujido(), v = new DataView(w.buffer);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); assert.equal(String.fromCharCode(...w.slice(8, 12)), 'WAVE');
  assert.equal(v.getUint16(22, true), 1); assert.equal(v.getUint32(24, true), 22050); assert.equal(v.getUint16(34, true), 16);
  const n = v.getUint32(40, true) / 2; assert.equal(n, 44100);
  let pico = 0; const m = i => v.getInt16(44 + 2 * i, true) / 32767;
  for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(m(i)));
  assert.ok(pico > 0.6 && pico <= 0.7 + 1e-4, pico);
  assert.ok(Math.abs(m(n - 1) - m(0)) < 0.25, 'loop');
  assert.deepEqual(NV.crujido(), w);
  assert.ok(w.length < 100 * 1024);
});

test('F tamaño: lo que suman nieve y hielo al script (referencia)', () => {
  const base = script(sup(['ripio'])).length, ambos = script(sup(['ripio', 'nieve', 'hielo'])).length;
  const extra = ambos - base;
  assert.ok(extra > 10000 && extra < 40000, extra);
});

test('F con M7-E: tierra, ripio, nieve y hielo en el mismo script, cada una una vez', () => {
  const lua = N.luaFamilias(sup(['tierra', 'ripio', 'nieve', 'hielo'], { secciones: ['ROAD', 'GRAVEL', 'CLAY', 'SNOW', 'ICE'] }));
  for (const f of ['tierra', 'ripio', 'nieve', 'hielo']) assert.equal(lua.split(`registrarFamilia({ id = '${f}', num =`).length - 1, 1, f);
  assert.equal(lua.split('local M7E = { fams = {} }').length - 1, 1);
  assert.equal(lua.split('local NVH = (function()').length - 1, 1);
  assert.ok(lua.indexOf("id = 'tierra'") < lua.indexOf('local NVH'));
});
