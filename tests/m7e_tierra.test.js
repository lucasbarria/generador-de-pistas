// M7-E (16/12/2026): familias «tierra» y «ripio» (src/superficie_tierra.js). Generación del Lua (registro en el núcleo, código común
// una sola vez, configuración con rangos), claves de ext_config, reglas por pasada (espejo en JS) y sonidos sintetizados.
// El comportamiento del Lua se prueba en LuaJIT: tests/test_m7e_tierra_lua.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../src/superficie_nucleo.js');
const T = require('../src/superficie_tierra.js');
const EFX = require('../src/efectos_agua.js');

const pts = []; for (let x = -300; x <= 2000; x += 2) pts.push([x, 0]);
const eje = N.ejeDesdeGenerador(pts, { pre: 300 });
const sup = (familias, extra = {}) => ({ eje, familias, secciones: ['ROAD', 'GRAVEL', 'CLAY', 'WET'], ...extra });
const cuenta = (s, sub) => s.split(sub).length - 1;

test('M7-E registro: el núcleo completa tierra y ripio con sus reglas; el código común va una sola vez', () => {
  const dos = N.luaFamilias(sup(['tierra', 'ripio']));
  assert.equal(cuenta(dos, 'local M7E = { fams = {} }'), 1);
  assert.equal(cuenta(dos, "M7E.instalar(F, 'tierra'"), 1);
  assert.equal(cuenta(dos, "M7E.instalar(F, 'ripio'"), 1);
  // el código común va antes de la primera familia que lo usa, y después del registro vacío del núcleo
  assert.ok(dos.indexOf("registrarFamilia({ id = 'tierra', num = 3") < dos.indexOf('local M7E = { fams = {} }'));
  assert.ok(dos.indexOf('local M7E = { fams = {} }') < dos.indexOf("M7E.instalar(F, 'tierra'"));
  // en el otro orden, el común va con ripio
  const inv = N.luaFamilias(sup(['ripio', 'tierra']));
  assert.ok(inv.indexOf('local M7E') < inv.indexOf("M7E.instalar(F, 'ripio'") && inv.indexOf("M7E.instalar(F, 'ripio'") < inv.indexOf("M7E.instalar(F, 'tierra'"));
  // sin tierra ni ripio: nada de M7-E (nieve/hielo quedan como en E0)
  const otras = N.luaFamilias(sup(['nieve', 'hielo']));
  assert.ok(!otras.includes('M7E'));
  assert.ok(otras.includes("registrarFamilia({ id = 'nieve'") && otras.includes("registrarFamilia({ id = 'hielo'")); // M7-F: reglas propias (src/superficie_nieve.js)
  // núcleo inactivo (sin eje): nada
  assert.equal(N.luaFamilias({ familias: ['tierra'] }), '');
  // el script completo (agua apagada) lleva todo, y el agua sola no cambia
  const s = EFX.script([], { ...EFX.DEF, on: false }, sup(['tierra']));
  assert.ok(s.includes("M7E.instalar(F, 'tierra'") && s.includes('M7TIERRA = M7E') && !s.includes("M7E.instalar(F, 'ripio'"));
  assert.ok(!EFX.script([], EFX.DEF).includes('M7E'));
});

test('M7-E configuración: valores por defecto, rangos y claves de ext_config', () => {
  assert.deepEqual(T.cfg('tierra'), T.DEF.tierra);
  const c = T.cfg('ripio', { intensidad: 7, pasadasHuella: 0, humedad: -1, sonido: 'x', capa: 0.4 });
  assert.equal(c.intensidad, 2); assert.equal(c.pasadasHuella, 1); assert.equal(c.humedad, 0); assert.equal(c.sonido, T.DEF.ripio.sonido); assert.equal(c.capa, 1);
  // los valores del generador llegan al Lua como defectos de cfgv (ext_config los puede cambiar sin regenerar)
  const L = T.lua('tierra', sup(['tierra'], { tierra: { pasadasHuella: 3, recuperacion: 0.25 } }));
  assert.match(L, /pasadasHuella = 3,/); assert.match(L, /recuperacion = 0\.25,/);
  assert.equal(T.lua('nieve', sup(['nieve'])), '');
  const ext = T.extClaves(sup(['tierra', 'ripio'], { ripio: { polvo: 0.5 } }));
  assert.ok(ext[0].startsWith('; M7-E'));
  assert.ok(ext.includes('tierraIntensidad = 1') && ext.includes('ripioPolvo = 0.5') && ext.includes('ripioPasadasCompacta = 18'));
  assert.equal(ext.length, 1 + 2 * Object.keys(T.DEF.tierra).length);
  // cada clave de ext_config que se escribe es una que el Lua lee
  for (const k of Object.values(T.CLAVE)) assert.ok(T.LUA_COMUN.includes(`g('${k}'`), k);
  assert.deepEqual(T.extClaves(sup(['nieve'])), []);
});

test('M7-E reglas: primera, segunda y varias pasadas (espejo en JS de la regla del Lua)', () => {
  // con intensidad plena, «pasadasHuella» pasadas de auto llevan la huella al 90 % y «pasadasCompacta» la compactación
  const q = T.cfg('tierra');
  const h = n => T.curva('tierra', n, 1).H, c = n => T.curva('tierra', n, 1).C;
  assert.ok(Math.abs(h(q.pasadasHuella) - 0.9) < 1e-9 && Math.abs(c(q.pasadasCompacta) - 0.9) < 1e-9);
  assert.ok(h(1) > 0 && h(1) < h(2) && h(2) < h(5) && h(5) < 1);
  assert.ok(h(2) - h(1) < h(1), 'cada pasada suma menos que la anterior');
  assert.equal(T.curva('tierra', 0, 1).estado, 0);
  assert.equal(T.curva('tierra', 1, 1).estado, 1);
  assert.equal(T.curva('tierra', q.pasadasHuella, 1).estado, 2);
  assert.equal(T.curva('tierra', q.pasadasCompacta, 1).estado, 3);
  assert.deepEqual(T.ESTADOS, ['intacta', 'marcada', 'huella', 'compactada']);
  // a menos intensidad (despacio) hacen falta más pasadas; húmedo: más huella y menos compactación
  assert.ok(T.curva('tierra', 3, 0.3).H < T.curva('tierra', 3, 1).H);
  assert.ok(T.curva('tierra', 3, 1, null, 1).H > h(3) && T.curva('tierra', 3, 1, null, 1).C < c(3));
  // el ripio marca huella antes (las piedras se corren) y compacta más despacio
  assert.ok(T.curva('ripio', 2, 1).H > h(2) && T.curva('ripio', 2, 1).C < c(2));
  assert.equal(T.tasa(1), 1 - Math.sqrt(0.1));
});

test('M7-E sonido: WAV válidos, loops sin salto, deterministas y solo para familias con sonido', () => {
  for (const f of [T.crujido, T.rodado]) {
    const w = f(), v = new DataView(w.buffer);
    assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); assert.equal(String.fromCharCode(...w.slice(8, 12)), 'WAVE');
    assert.equal(v.getUint32(24, true), 22050); assert.equal(v.getUint16(34, true), 16);
    const n = v.getUint32(40, true) / 2; assert.equal(n, Math.round(22050 * 1.2)); assert.ok(w.length < 80000);
    let pico = 0; for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(v.getInt16(44 + 2 * i, true)));
    assert.ok(pico > 15000 && pico < 32767);
    assert.deepEqual(f(), w, 'determinista');
  }
  const r = T.rodado(), v = new DataView(r.buffer), n = (r.length - 44) / 2;
  assert.ok(Math.abs(v.getInt16(44, true) - v.getInt16(44 + 2 * (n - 1), true)) < 2500, 'el rodado empalma sin salto');
  const A = T.archivos(sup(['tierra', 'ripio', 'nieve'], { tierra: { sonido: 0 } }));
  assert.deepEqual(A.map(a => a.ruta), ['extension/sfx/ripio_crujido.wav']);
  assert.deepEqual(T.archivos(sup(['nieve'])), []);
  assert.deepEqual(T.archivos(sup(['ripio'], { ripio: { activa: 0 } })), []);
});

test('M7-E perfiles de la capa: coherentes con el Lua y crecientes', () => {
  const P = T.PERFIL_CAPA;
  assert.ok(P.bajo.parches < P.medio.parches && P.medio.parches < P.alto.parches && P.bajo.radio < P.medio.radio && P.medio.radio < P.alto.radio);
  for (const [n, p] of Object.entries(P)) assert.ok(T.LUA_COMUN.includes(`${n} = { parches = ${p.parches}, radio = ${p.radio}, part = ${p.part} }`), n);
  // la capa nunca se dibuja más lejos que las marcas del núcleo (LOD de parches del perfil)
  for (const n of ['bajo', 'medio', 'alto']) assert.ok(P[n].radio <= N.PERFILES[n].lodParches);
});
