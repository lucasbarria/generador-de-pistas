// M3-FX (15/12/2026): datos de charcos (P2), script de CSP y sonido (P3/P4). Corre aguaMeshes real (src/agua.js) sobre un
// camino sintético con barro, cunetas, huellas y pozos, y EFX_AGUA real (src/efectos_agua.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const H = require('./helpers/m3_efectos.js');
const { aguaMeshes } = require(H.SRC + 'agua.js');
const EFX = require(H.SRC + 'efectos_agua.js');
const ORO = JSON.parse(fs.readFileSync(__dirname + '/fixtures/m3fx_agua_mallas_81b1552.json', 'utf8'));
const CLIMAS = ['seco', 'humedo', 'lluvia', 'despues'];
// cada camino se arma justo antes de usarlo: buildRoute deja RODADAS.current (global) con las rodadas del último camino
const conRuta = (barro, fn) => fn(H.ruta({ barro }));

test('P2: registrar los charcos NO cambia las mallas de agua (hash igual a 81b1552 en los 4 climas, con y sin barro)', () => {
  for (const [nom, b] of [['barro', true], ['sinBarro', false]]) conRuta(b, r => { for (const c of CLIMAS) {
    const out = H.agua(aguaMeshes, r, c); assert.equal(H.hashMallas(out), ORO[nom + '_' + c], `${nom} ${c}`);
    assert.ok(!Object.keys(out).includes('charcos') && !JSON.stringify(out).includes('charcos'), 'los descriptores no son enumerables');
  } });
});

// punto (x, y) dentro de algún triángulo de la malla, y altura del agua ahí
function sobreMalla(ms, x, y) { for (const m of ms) for (const f of m.f) { const [a, b, c] = f.map(k => m.v[k]);
  const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-12) continue;
  const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, l3 = 1 - l1 - l2;
  if (l1 >= -0.02 && l2 >= -0.02 && l3 >= -0.02) return l1 * a[2] + l2 * b[2] + l3 * c[2]; } return null; }

test('P2: hay descriptores de los 4 tipos, con hondura > 0, y cada uno cae sobre su malla de agua al nivel del agua (±2 cm)', () => {
  const RB = H.ruta({ barro: true }), out = H.agua(aguaMeshes, RB, 'lluvia'), ch = out.charcos, MALLA = { 1: 'OBJECTS_AGUA_BARRO', 2: '9602PUDDLE', 3: 'OBJECTS_AGUA_CUNETA', 4: 'OBJECTS_AGUA_POZO' };
  for (const t of [1, 2, 3, 4]) assert.ok(ch.some(c => c[0] === t), `falta el tipo ${t}`);
  let fuera = 0;
  for (const [t, x, y, z, r, h] of ch) { assert.ok(h > 0.001 && h < 0.5 && r > 0.01 && r < 3, `valores raros ${[t, r, h]}`);
    const zm = sobreMalla(out.filter(m => m.name === MALLA[t]), x, y); if (zm == null || Math.abs(zm - z) > 0.02) fuera++; }
  assert.ok(fuera / ch.length < 0.05, `${fuera}/${ch.length} puntos fuera de su malla de agua`);
  const barro = ch.filter(c => c[0] === 1), hu = ch.filter(c => c[0] === 2);
  assert.ok(Math.max(...barro.map(c => c[5])) > Math.max(...hu.map(c => c[5])), 'el agua del surco del barro es más honda que la de una huella');
  // seco: solo el agua del barro (como las mallas)
  const s = H.agua(aguaMeshes, RB, 'seco').charcos; assert.ok(s.length > 0 && s.every(c => c[0] === 1));
  assert.equal(H.agua(aguaMeshes, H.ruta({ barro: false }), 'seco').charcos.length, 0, 'sin barro y seco: no hay charcos');
});

test('P2: la tabla Lua está en coordenadas de AC (X = x, Y = nivel, Z = −y) y es determinista', () => {
  const txt = EFX.datosLua([[1, 10.123, -20.5, 101.2345, 0.2, 0.05], [4, -3, 4, 99, 0.5, 0.123456]]);
  const nums = txt.replace(/^local DATOS = \{|\}\s*$/g, '').split(/[,\s]+/).filter(Boolean).map(Number);
  assert.deepEqual(nums, [1, 10.12, 101.235, 20.5, 0.2, 0.05, 4, -3, 99, -4, 0.5, 0.123]);
  const RB = H.ruta({ barro: true }), a = H.agua(aguaMeshes, RB, 'humedo').charcos, b = H.agua(aguaMeshes, RB, 'humedo').charcos; assert.equal(EFX.datosLua(a), EFX.datosLua(b));
  assert.equal(EFX.datosLua([]), 'local DATOS = {\n}\n');
});

const ON = { ...EFX.DEF };
test('M4: archivos del ZIP — apagado o sin charcos no agrega nada; prendido: script + 12 WAV; sin sonido: solo el script; solo transformación: script', () => {
  const ch = H.agua(aguaMeshes, H.ruta({ barro: true }), 'lluvia').charcos;
  assert.deepEqual(EFX.archivos(ch, { ...ON, on: false }), [], 'apagado: ZIP como antes');
  assert.deepEqual(EFX.archivos([], ON), []); assert.deepEqual(EFX.archivos(null, ON), []);
  assert.deepEqual(EFX.archivos(ch, { ...ON, salp: false, son: false, deg: false }), [], 'sin salpicaduras, sonido ni transformación no hace falta el script');
  assert.deepEqual(EFX.archivos(ch, { ...ON, salp: false, son: false }).map(f => f.ruta), ['extension/charcos.lua'], 'solo la transformación');
  const A = EFX.archivos(ch, ON); assert.deepEqual(A.map(f => f.ruta), ['extension/charcos.lua', ...['agua_fina', 'agua_honda', ...[1, 2, 3, 4].map(k => `agua_leve_${k}`), ...[1, 2, 3, 4].map(k => `agua_hondo_${k}`), 'agua_salida_1', 'agua_salida_2'].map(n => `extension/sfx/${n}.wav`)]);
  assert.deepEqual(EFX.archivos(ch, { ...ON, son: false }).map(f => f.ruta), ['extension/charcos.lua']);
  const lua = A[0].datos; assert.ok(lua.length < 400000, `charcos.lua ${lua.length} B`); assert.match(lua, /^-- charcos\.lua/); assert.ok(lua.includes(EFX.LUA));
  assert.ok(lua.includes(`local HASH = '${EFX.hash(ch)}'`), 'el hash de la tabla va en el script');
});

test('M4: hash de la tabla de charcos — 8 hex, determinista, cambia si cambia un charco', () => {
  const a = [[1, 10, -2, 100, 0.5, 0.06], [2, 11, -2, 100, 0.3, 0.01]];
  assert.match(EFX.hash(a), /^[0-9a-f]{8}$/); assert.equal(EFX.hash(a), EFX.hash(JSON.parse(JSON.stringify(a))));
  assert.notEqual(EFX.hash(a), EFX.hash([[1, 10, -2, 100, 0.5, 0.061], a[1]])); assert.notEqual(EFX.hash(a), EFX.hash([a[1], a[0]]));
});

test('M4: sección del ext_config — [SCRIPT_...] con todas las opciones conectadas al script; sin sintaxis de regex', () => {
  const c = { ...ON, salp: false, k: 1.5, vol: 0.5, lat: 1.25, disp: 0.5, alt: 2, cant: 0.75, sensV: 1.5, sensP: 0.25, audP: 0, deg: true, degK: 0.5, pasadas: 4, desp: 2, huellas: 0.5, persist: 'persistente', reset: true, red: true };
  const s = EFX.extSeccion(c), L = s.split('\r\n');
  assert.ok(L.includes('[SCRIPT_...]') && L.includes('SCRIPT = charcos.lua'));
  const kv = ['diagnostico = 1', 'salpicaduras = 0', 'sonido = 1', 'intensidad = 1.5', 'volumen = 0.5', 'lateral = 1.25', 'dispersion = 0.5', 'altura = 2', 'cantidad = 0.75',
    'sensVel = 1.5', 'sensProf = 0.25', 'audioProf = 0', 'degradacion = 1', 'intensidadDeg = 0.5', 'pasadasPlenas = 4', 'desplazamiento = 2', 'huellas = 0.5', 'persistencia = 1', 'restablecer = 1', 'red = 1'];
  for (const x of kv) assert.ok(L.includes(x), x);
  // cada clave que se exporta la lee el script (cfgv('clave', …)); ninguna sobra
  const claves = L.filter(l => / = /.test(l) && !l.startsWith(';') && !l.startsWith('SCRIPT')).map(l => l.split(' = ')[0]);
  for (const k of claves) assert.ok(EFX.LUA.includes(`cfgv('${k}'`), `el script lee ${k}`);
  const d = EFX.extSeccion(EFX.DEF).split('\r\n'); for (const x of ['persistencia = 0', 'restablecer = 0', 'red = 0', 'degradacion = 1', 'pasadasPlenas = 10']) assert.ok(d.includes(x), x);
  assert.ok(!L.filter(l => !l.startsWith(';')).some(l => /[\^$|(){}]/.test(l)), 'sin ^ $ | ( ) { }');
});

test('M4: controles — por defecto los recomendados; los valores se leen y se acotan; «Valores recomendados» los restablece', () => {
  assert.deepEqual(EFX.cfg({ getElementById: () => null }), EFX.DEF);
  const V = { fx_agua: { checked: false }, fx_salp: { checked: true }, fx_sonido: { checked: false }, fx_diag: { checked: false }, fx_int: { value: '7' }, fx_vol: { value: 'x' },
    fx_lat: { value: '0.1' }, fx_pasadas: { value: '99' }, fx_persist: { value: 'persistente' }, fx_reset: { checked: true }, fx_red: { checked: true }, fx_deg: { checked: false }, fx_degk: { value: '0.5' } };
  const c = EFX.cfg({ getElementById: id => V[id] || null });
  assert.deepEqual([c.on, c.salp, c.son, c.diag, c.k, c.vol, c.lat, c.pasadas, c.persist, c.reset, c.red, c.deg, c.degK], [false, true, false, false, 2, 1, 0.25, 50, 'persistente', true, true, false, 0.5]);
  assert.equal(EFX.cfg({ getElementById: id => (id === 'fx_persist' ? { value: 'otra' } : null) }).persist, 'etapa', 'opción desconocida → recomendada');
  const n = EFX.recomendados({ getElementById: id => V[id] || null });
  assert.ok(n >= 10); const r = EFX.cfg({ getElementById: id => V[id] || null });
  assert.deepEqual({ ...r, on: EFX.DEF.on, diag: EFX.DEF.diag }, EFX.DEF); assert.equal(r.on, false, 'no toca el interruptor general');
  // el valor recomendado de cada control coincide con el valor inicial del template (sin proyecto)
  const C = require('./helpers/controles_template.js').leerControles(), por = Object.fromEntries(C.map(x => [x.id, x]));
  for (const [id, [k, t]] of Object.entries(EFX.CTL)) { const x = por[id]; assert.ok(x, `falta #${id} en el template`);
    if (t === 'b') assert.equal('checked' in x.attrs, EFX.DEF[k], id); else if (t === 's') assert.equal(x.opciones.find(o => o.selected).value, EFX.DEF[k], id); else assert.equal(Number(x.attrs.value), EFX.DEF[k], id); }
});

function leerWav(u8) { const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), s = o => String.fromCharCode(...u8.slice(o, o + 4));
  assert.equal(s(0), 'RIFF'); assert.equal(s(8), 'WAVE'); assert.equal(s(12), 'fmt '); assert.equal(s(36), 'data');
  assert.equal(v.getUint16(20, true), 1, 'PCM'); assert.equal(v.getUint16(22, true), 1, 'mono'); assert.equal(v.getUint32(24, true), EFX.SRA); assert.equal(v.getUint16(34, true), 16);
  const n = v.getUint32(40, true) / 2; assert.equal(u8.length, 44 + 2 * n); const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = v.getInt16(44 + 2 * i, true) / 32768; return x; }
test('PHASE41-B: WAV del agua válidos, chicos y deterministas; lo hondo es más grave que lo leve; los golpes se apagan y los loops cierran sin clic', () => {
  const A = new Map(EFX.sonidos()), B = new Map(EFX.sonidos()); assert.equal(A.size, 12); let total = 0;
  for (const [n, w] of A) { total += w.length; assert.deepEqual(w, B.get(n), n + ' determinista'); } assert.ok(total < 1.3e6, `total ${total} B`);
  const X = Object.fromEntries([...A].map(([n, w]) => [n.replace('.wav', ''), leerWav(w)]));
  // energía por debajo de 1 kHz (pasa-bajos de un polo): reparto grave/agudo sin FFT
  const grave = x => { const a = 1 - Math.exp(-2 * Math.PI * 1000 / EFX.SRA); let y = 0, g = 0, t = 0; for (const v of x) { y += a * (v - y); g += y * y; t += v * v; } return g / t; };
  const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
  assert.ok(grave(X.agua_honda) > 4 * grave(X.agua_fina), 'empujar agua suena grave; la película, aguda');
  const largos = new Set(); for (const k of [1, 2, 3, 4]) { const l = X['agua_leve_' + k], h = X['agua_hondo_' + k]; largos.add(l.length).add(h.length); assert.ok(grave(h) > 1.8 * grave(l), 'hondo ' + k); assert.ok(h.length > 1.8 * l.length, 'el hondo dura más');
    for (const x of [l, h]) { const q = Math.floor(x.length / 4); assert.ok(rms(x, 0, q) > 4 * rms(x, 3 * q, x.length), 'el golpe decae'); assert.ok(Math.abs(x[x.length - 1]) < 0.01, 'termina en silencio'); } } assert.equal(largos.size, 8, 'ocho golpes distintos');
  for (const n of ['agua_fina', 'agua_honda']) { const S = X[n], m = S.length >> 1; let d = 0; for (let i = 1; i < S.length; i++) d = Math.max(d, Math.abs(S[i] - S[i - 1])); assert.ok(Math.abs(S[0] - S[S.length - 1]) <= d, n + ': salto en la vuelta'); const q = rms(S, 0, m) / rms(S, m, 2 * m); assert.ok(q > 0.7 && q < 1.4, n + ' parejo'); assert.ok(S.length > 4 * EFX.SRA, 'más de 4 s'); }
});

test('P2–P4: cableado en la app — rebuild guarda los charcos, buildZip agrega el script solo si hay archivos, controles en el panel y proyectos viejos con los valores por defecto', () => {
  const app = fs.readFileSync(H.SRC + 'app.js', 'utf8'), tpl = fs.readFileSync(H.SRC + 'template.html', 'utf8'), b = fs.readFileSync(__dirname + '/../build.py', 'utf8');
  assert.match(app, /const am = aguaMeshes\(B, res\); charcos = am\.charcos \|\| null; meshes\.push\(\.\.\.am\);/);
  assert.match(app, /S\.result = \{ o, meshes, charcos,/);
  assert.match(app, /\+ \(fxA\.length \? '\\r\\n' \+ EFX_AGUA\.extSeccion\(fxC, sup7 \|\| undefined\) : ''\)/); // M7-G: sup7 = null con las superficies dinámicas apagadas (sección de M4 tal cual)
  for (const id of Object.keys(EFX.CTL)) { assert.ok(tpl.includes(`id="${id}"`), id); assert.ok(app.includes(`${id}: `), `valor por defecto de ${id} para proyectos viejos`); }
  assert.ok(b.includes("(s / 'efectos_agua.js')"), 'build.py incluye el módulo');
});
