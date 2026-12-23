// M7-E0 (16/12/2026): núcleo de superficie (src/superficie_nucleo.js) y el agua de M4 migrada como familia (src/efectos_agua.js).
// Comportamiento del JS: claves estables, eje remuestreado, hash por sector, proyección, tamaños para 5 y 50 km, y que la salida
// del agua sea la de M4 (mismas tablas, mismos parámetros, mismos archivos). El comportamiento del Lua se prueba en LuaJIT:
// tests/test_m7e0_nucleo_lua.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../src/superficie_nucleo.js');
const EFX = require('../src/efectos_agua.js');
const REF = require('./fixtures/m4_efectos_agua_ref.js'); // M4 congelado (4e3f469)

// recorrido sintético en coordenadas del generador (x, y): rectas y curvas, largo ≈ L m
function recorrido(L, semilla = 1) {
  // rumbo acotado (curvas a los dos lados, sin que el camino se cruce consigo mismo)
  const P = [[0, 0]]; let x = 0, y = 0;
  for (let d = 2; d <= L; d += 2) { const th = 0.6 * Math.sin(d / (250 + 30 * semilla)) + 0.15 * Math.sin(d / 41); x += 2 * Math.cos(th); y += 2 * Math.sin(th); P.push([x, y]); }
  return P;
}
const CHARCOS = [[1, 50, -0.75, 100, 0.3, 0.06], [2, 51, -0.75, 100, 0.25, 0.012], [3, 52.5, 3, 99.8, 0.4, 0.05], [4, 60, 1, 100.2, 0.32, 0.2]];

test('E0 claves: (sector, estación, carril) ida y vuelta; ±8 m; < 2^25 hasta 50 km; inválidas fuera de rango', () => {
  for (const [s, t] of [[-1000, -7.99], [-0.1, 0], [0, 0.3], [123.456, -2.6], [1199.9, 7.9], [49999.7, -0.01]]) {
    const k = N.clave(s, t); assert.ok(k, `${s},${t}`);
    const c = N.centro(k.clave);
    assert.ok(Math.abs(c.s - s) <= N.CEL / 2 + 1e-9 && Math.abs(c.t - t) <= N.CEL / 2 + 1e-9, `${s},${t} → ${c.s},${c.t}`);
    assert.equal(c.sector, k.sector); assert.ok(k.i >= 0 && k.i < 4800 && k.j >= 0 && k.j < 64);
  }
  assert.ok(N.clave(50000, 7.9).clave < 2 ** 25);
  assert.equal(N.clave(0, 8), null); assert.equal(N.clave(0, -8.01), null); assert.equal(N.clave(-1000.1, 0), null);
  // celdas vecinas a lo largo y a lo ancho tienen claves distintas
  const a = N.clave(10, 0).clave; assert.notEqual(a, N.clave(10.25, 0).clave); assert.notEqual(a, N.clave(10, 0.25).clave);
});

test('E0 eje: grilla absoluta de s cada 5 m; con otra extensión de largada los puntos comunes y sus claves no cambian', () => {
  const base = recorrido(3000), pre = 137.3;
  // la misma geometría con 263 m más de zona previa (recta hacia atrás) y la largada en el mismo punto físico
  const extra = []; for (let d = 263; d > 0; d -= 1) extra.push([-d, 0]);
  const e1 = N.ejeDesdeGenerador(base, { pre }), e2 = N.ejeDesdeGenerador(extra.concat(base), { pre: pre + 263 });
  assert.ok(e1.s0 % 5 === 0 && e2.s0 % 5 === 0); assert.ok(e2.s0 < e1.s0);
  const off = (e1.s0 - e2.s0) / 5; let comunes = 0;
  for (let k = 0; k < e1.x.length; k++) {
    if (Math.abs(e1.x[k] - e2.x[k + off]) <= 0.011 && Math.abs(e1.z[k] - e2.z[k + off]) <= 0.011) comunes++;
  }
  assert.ok(comunes >= e1.x.length - 1, `${comunes}/${e1.x.length}`);
  // la misma posición física (al costado del camino) da la misma clave en las dos generaciones
  for (const k of [40, 200, 555]) {
    const x = e1.x[k] + 0.6, z = e1.z[k] - 1.1, p1 = N.proyectar(e1, x, z), p2 = N.proyectar(e2, x, z);
    assert.equal(N.clave(p1.s, p1.t).clave, N.clave(p2.s, p2.t).clave);
  }
  // hash por sector: solo el sector 0 (que contiene la zona previa) cambia
  const h1 = N.hashSectores(e1), h2 = N.hashSectores(e2);
  assert.notEqual(h1[0], h2[0]); assert.deepEqual(h1.slice(1), h2.slice(1));
});

test('E0 hash por sector: editar un sector (o su firma de superficies) cambia solo ese sector', () => {
  const P = recorrido(5200), e = N.ejeDesdeGenerador(P, { pre: 100 }), h = N.hashSectores(e);
  assert.equal(h.length, N.nSectores(e)); assert.equal(new Set(h).size, h.length);
  const Q = P.map(p => p.slice()); for (let i = 1500; i < 1520; i++) Q[i][1] += 0.4; // ~3 km: sector 3
  const h2 = N.hashSectores(N.ejeDesdeGenerador(Q, { pre: 100 }));
  // la edición (~3 km, sector 3) cambia su sector y, como alarga el recorrido, corre s en los siguientes; los anteriores no cambian
  const dist = h.map((x, i) => x !== h2[i] ? i : -1).filter(i => i >= 0);
  assert.ok(dist.length >= 1 && Math.min(...dist) === 3, String(dist));
  assert.deepEqual(h.slice(0, 3), h2.slice(0, 3));
  const sup = h.map(() => 'GRAVEL'); const h3 = N.hashSectores(e, sup); sup[2] = 'SNOW'; const h4 = N.hashSectores(e, sup);
  assert.deepEqual(h3.map((x, i) => x !== h4[i]), h3.map((_, i) => i === 2));
});

test('E0 proyección: s crece a lo largo, |t| es la distancia al eje y el signo es estable de un lado', () => {
  const e = N.ejeDesdeGenerador(recorrido(2000), { pre: 50 });
  let prev = -Infinity;
  for (let k = 3; k < e.x.length - 3; k += 7) {
    const dx = e.x[k + 1] - e.x[k], dz = e.z[k + 1] - e.z[k], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
    const p = N.proyectar(e, e.x[k] + nx * 2.5, e.z[k] + nz * 2.5), q = N.proyectar(e, e.x[k] - nx * 3, e.z[k] - nz * 3);
    assert.ok(Math.abs(p.s - (e.s0 + 5 * k)) < 0.3 && Math.abs(p.t - 2.5) < 0.05, JSON.stringify(p));
    assert.ok(Math.abs(q.t + 3) < 0.05); assert.ok(p.s > prev); prev = p.s;
  }
  assert.equal(N.proyectar(e, e.x[10] + 500, e.z[10] + 500), null, 'lejos del camino: sin celda');
});

test('E0 datos Lua para 5 y 50 km: crecen con el largo de forma acotada (eje en cm con diferencias) y el script compila el eje', () => {
  const med = {};
  for (const km of [5, 50]) {
    const e = N.ejeDesdeGenerador(recorrido(km * 1000), { pre: 300 });
    const sup = { eje: e, familias: ['ripio', 'nieve'], secciones: ['ROAD', 'GRAVEL', 'SNOW'] };
    const lua = EFX.archivos([], { ...EFX.DEF, on: false }, sup)[0].datos, datos = N.luaDatos(sup);
    med[km] = { puntos: e.x.length, sectores: N.nSectores(e), datos: datos.length, lua: lua.length };
    assert.ok(lua.includes('local SUP_DATOS = { nsec = ' + N.nSectores(e)));
  }
  // 50 km: ≤ ~12 B por metro de eje y el resto del script no depende del largo
  assert.ok(med[50].datos < 50000 * 12, JSON.stringify(med));
  assert.ok(Math.abs((med[50].lua - med[50].datos) - (med[5].lua - med[5].datos)) < 200, JSON.stringify(med));
  assert.ok(med[50].puntos > 9900 && med[50].sectores >= 42 && med[50].sectores <= 43, JSON.stringify(med));
});

test('E0 agua: sin núcleo, mismo script + sonidos (rehechos en PHASE41-B), misma sección del ext_config y mismas tablas/parámetros en el Lua', () => {
  const c = { ...EFX.DEF, son: true };
  const A = EFX.archivos(CHARCOS, c), B = REF.archivos(CHARCOS, c);
  assert.equal(A[0].ruta, B[0].ruta); assert.deepEqual(A.slice(1).map(f => f.ruta), EFX.sonidos().map(([n]) => 'extension/sfx/' + n)); // PHASE41-B: los WAV del agua son otros
  assert.equal(EFX.extSeccion(c), REF.extSeccion(c));
  assert.equal(EFX.hash(CHARCOS), REF.hash(CHARCOS)); assert.equal(EFX.datosLua(CHARCOS), REF.datosLua(CHARCOS));
  assert.deepEqual(EFX.archivos(CHARCOS, { ...c, on: false }), []); assert.deepEqual(EFX.archivos([], c), []);
  // cada línea del Lua de M4 sigue en el script nuevo, salvo las que se movieron al núcleo con un equivalente (lista cerrada)
  // PHASE41-B: el audio del agua se rehízo (dos bloques enteros) y procesarAuto mide la hondura en el contacto: esas líneas de M4 ya no están
  const sinBloque = (t, x, y) => { const i = t.indexOf(x), j = t.indexOf(y, i); assert.ok(i > 0 && j > i, x); return t.slice(0, i) + t.slice(j); };
  const M4txt = sinBloque(sinBloque(B[0].datos, '-- ---------- 6) audio', '-- ---------- 7b) red'), 'local function audio(dt)', 'local function aguaPorCharco()');
  const viejo = M4txt.split('\n'), nuevo = A[0].datos.split('\n'), m = new Map();
  for (const l of nuevo) m.set(l, (m.get(l) || 0) + 1);
  const faltan = []; for (const l of viejo) { const n = m.get(l) || 0; if (n) m.set(l, n - 1); else faltan.push(l.trim()); }
  const MOVIDAS = [/^-- ===== M4: agua dinámica =====$/, /^local GOTA_BARRO = /, /^local rocio, chispas = nil, nil$/, /^-- -+ diagnóstico publicado -+$/,
    /^local D = \{ v = 'm4-charcos-1', hash = HASH, puntos = N \}$/, /^D\.t, D\.fps, D\.autos, D\.celdas, D\.parches, D\.vivas, D\.pool, D\.modoGotas = /, /^-- -+ carga -+$/,
    /^if CFG\.gotasPropias == 0 then activarChispas/, /^cargar\(\)$/, /^local function sesionNueva\(\)$/, /^if CFG\.persist == 0 then reiniciarEstado\(\)/,
    /^pcall\(function\(\) ac\.onSessionStart/, /^pcall\(function\(\) ac\.onRelease/, /^log\('cargado: /, /^\.\. \(DEMO and/, /^\.\. ' · persistencia '/,
    /^local ultPub, ultGuardado = -10, 0$/, /^rocioFichas = min\(ROCIO_TOPE/, /^local presupuesto = fps < 45 and 24 or 48/, /^local ok, r = pcall\(procesarAuto/,
    /^if ok then presupuesto = r elseif primera/, /^audio\(dt\)$/, /^redEnviar\(T, online\)$/, /^if CFG\.persist ~= 0 and cambios > 0/, /^-- -+ 2\/3\) dibujo: gotas propias/,
    /* PHASE41-B */ /^local MEDIA_CUBIERTA = 0\.08$/, /^local GR = 4$/, /^if CFG\.diag ~= 0 and T - ultPub >= 0\.5/, /^local mojadas, I, ax, ay, az, entra, matDom/, /^local id, mat, barro = nil, 1, 0$/, /^if idx >= 0 then$/, /^if id then h = hEf\(id\) barro/, /^if h > hDom then hDom, matDom = h, mat golpeVar/, /^if R\.entra and h > 0\.004/,
    /^-- un solo golpe por auto al entrar/, /^if entra and v > 2\.2/, /^if golpe\(Au\.mx/, /^D\.charcos, D\.charcosTocados = /, /^D\.audio = /, /^M4 = \{/, /loops = LOOPS, golpes = golpes,/,
    /^local gotaP, capaV, capaP = nil, nil, nil$/, /^if not ok then gotaP, capaP = nil, nil/, /^if CFG\.salp == 0 and CFG\.deg == 0 then return end$/];
  assert.deepEqual(faltan.filter(l => !MOVIDAS.some(r => r.test(l))), [], 'líneas de M4 que desaparecieron sin equivalente');
  assert.ok(faltan.length <= MOVIDAS.length + 2, faltan.join('\n'));
  // MAT, CLS, curvas, topes y claves del ini: el texto de M4 está tal cual
  for (const t of ["local MAT = {", "local CLS = {", "local CEL, MAXCEL, LAT_MAX = 0.25, 20000, 0.025", "local MAXG = clamp(floor(160 * CFG.cant + 0.5), 32, 320)",
    "local ROCIO_V, ROCIO_TOPE, ROCIO_ALFA = 28, 4, 0.05", "local MAXGUARDAR = 8000", "local MAXCAPAS = 96"]) assert.ok(A[0].datos.includes(t), t);
  assert.ok(A[0].datos.includes('local SUP_DATOS = nil\n'), 'núcleo inactivo por defecto');
});

test('E0 núcleo: activo solo con eje + familias con claves; agrega sus claves al ext_config y no los WAV del agua', () => {
  const e = N.ejeDesdeGenerador(recorrido(1500), { pre: 100 });
  assert.equal(N.activo(null), false); assert.equal(N.activo({ eje: e, familias: [] }), false); assert.equal(N.activo({ eje: e, familias: ['agua'] }), false);
  const sup = { eje: e, familias: ['tierra', 'ripio', 'barro', 'nieve', 'hielo'], secciones: ['ROAD', 'GRAVEL'], perfil: 'alto', persist: 'persistente' };
  assert.equal(N.activo(sup), true);
  const A = EFX.archivos([], { ...EFX.DEF, on: false }, sup);
  assert.deepEqual(A.map(f => f.ruta), ['extension/charcos.lua', 'extension/sfx/nieve_crujido.wav', 'extension/sfx/tierra_rodado.wav', 'extension/sfx/ripio_crujido.wav']); // M7-F: crujido de la familia nieve; M7-G: loops de tierra y ripio; no los WAV del agua
  const lua = A[0].datos;
  for (const f of sup.familias) assert.ok(lua.includes(`registrarFamilia({ id = '${f}', num = ${N.FAMILIAS[f].num}`), f);
  assert.ok(!lua.includes('local LOOPS, golpes'), 'sin el agua cuando el efecto de agua está apagado');
  const s = EFX.extSeccion(EFX.DEF, sup);
  assert.ok(s.startsWith(EFX.extSeccion(EFX.DEF).replace(/\r\n$/, '')));
  for (const k of ['superficies = 1', 'perfilSuperficie = 3', 'persistenciaSuperficie = 1', 'redSuperficie = 0', 'fisicaExperimental = 0']) assert.ok(s.includes(k), k);
  // agua + núcleo: el script contiene las dos cosas, y la parte del agua es la misma
  const B = EFX.archivos(CHARCOS, EFX.DEF, sup);
  assert.ok(B[0].datos.includes(EFX.LUA_AGUA) && B[0].datos.includes("registrarFamilia({ id = 'nieve'"));
  // nombres de secciones saneados (el Lua no puede romperse con una KEY rara)
  assert.ok(N.luaDatos({ ...sup, secciones: ["RO'AD", 'X]]'] }).includes("{ [0] = 'ROAD', 'X' }"));
});
