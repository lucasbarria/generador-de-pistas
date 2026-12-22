// M3-HUE (Misión 3, §6.4 y §7 HUELLONES, 15/12/2026): editor de huellones (automáticos y a mano).
// Tests de COMPORTAMIENTO: ejecutan el código real de src/huellones.js, el bloque RUTS de src/entorno.js, PHOTOMAT (zonas de Aguas
// Blancas) y las funciones de proyecto de src/app.js, src/rodadas.js y Core.buildRoute (src/core.js).
// Línea base 52e904e (ANTES de tocar el código), capturada con tests/helpers/m3_huellones.js: camino de 3 km, variante 4
// (huellones automáticos az:4:0 1298–1380, az:4:1 1589–1686 —los dos sobre el barro de 1200–1800— y az:4:3 250–364).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const H = require('./helpers/m3_huellones.js');
const M = require('./helpers/m3_superficies.js');
globalThis.RODADAS = require('../src/rodadas.js');
const Core = require('../src/core.js');
const HUE = require('../src/huellones.js');

// mallas*: «Barro profundo» 0 (hashMallas, todo igual: nombres, materiales, vértices, caras). geoBarro: «Barro profundo» 1 (recomendado):
// el FONDO de las rodadas del barro pasa a MUDDEEP desde M3-HUE (antes solo en tramos de huellones): la geometría (vértices únicos por
// material y cantidad de caras) tiene que seguir idéntica a 52e904e; cambia solo la superficie física de esas celdas.
const BASE = { // 52e904e
  // LAT-B (16/12/2026): mallas, mallasManual y geoBarro = el hash nuevo SOLO por la gravilla visual STONES_* (bloques de 25/50 m, variantes); sin STONES_* las mallas son
  // idénticas a las de la línea base anterior (verificado corriendo este archivo con core.js de aff4d7b y filtrando STONES_*).
  muestras: '657f116164c49861efeb36aba6b6b48f2f282451a16508aa0fce6731e44bafe0', mallas: '1df2330695aa5c7cf0b604f76c9f3776315139931980ecdeff51ed6fb8ef2b9d',
  muestrasManual: 'f6b5db61db59a22913918c63a8018d7b3a208bffceac9d56f78974f19b93d982', mallasManual: '41fc4f9e1a673b57635b0e296b22fffb6fa0c1937b6dec540d1f6827f925c68c',
  geoBarro: 'ab4755be4427235ec063dffbb38f9e983065b9eae7572ac7eff3d7182fafaca5',
};
const geo = ms => { const L = []; let f = 0; for (const m of ms) { f += m.f.length; for (const v of m.v) L.push(m.mat + (m.physOnly ? '!' : '') + '|' + v.map(x => x.toFixed(5)).join(',')); } return crypto.createHash('sha256').update(f + '\n' + [...new Set(L)].sort().join('\n')).digest('hex'); };
const MANUAL = { kind: 'ruts', d0: 2450, d1: 2560, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: 15 };
const SD = 4, TOT = 3000;
const ctx = (huellones, edits = []) => { const S = { edits, lastTotal: TOT, ...(huellones !== undefined ? { huellones } : {}) }; return { S, R: H.ruts({ S, RELIEF: { SD }, PHOTOMAT: { rutAt: () => null }, HUE }) }; };
const muestras = R => { const o = []; for (let d = 0; d <= 3000; d += 0.5) { const r = R.at(d); o.push(r ? [r.D, r.tw, r.rw, r.man] : 0); } return o; };
const shaM = R => crypto.createHash('sha256').update(JSON.stringify(muestras(R))).digest('hex');
// relieve como RELIEF.at: Roderas prendido (k = 1), tránsito 1, con HUE.rodadasZ (lo que usa la app desde M3-HUE)
const relieve = S => (d, s, hw, c) => 0.03 * Math.sin(d * 1.3) * Math.cos(s * 2) + HUE.rodadasZ(globalThis.RODADAS.current, d, s, !!(c && c.vis), 1, 1, HUE.efectivo(S.huellones));
const construir = ({ S, R }, barroProf = 1) => H.camino(Core, { rutAt: d => R.at(d), reliefAt: relieve(S), barroProf });
// vértices (material + posición) que están en una malla y no en la otra, con su distancia d a lo largo del camino
function vertices(res) { const Mp = new Map(), di = ri => { const i = Math.floor(ri), u = ri - i, n = res.n - 1; return res.dist[Math.min(n, i)] * (1 - u) + res.dist[Math.min(n, i + 1)] * u; };
  for (const m of res.meshes) m.v.forEach((v, i) => { const k = m.mat + '|' + v.map(x => x.toFixed(4)).join(','); if (!Mp.has(k)) Mp.set(k, m.ds ? m.ds[i][0] : m.ri ? di(m.ri[i]) : NaN); }); return Mp; }
function distinto(a, b) { const A = vertices(a), B = vertices(b), out = []; for (const [k, d] of A) if (!B.has(k)) out.push(d); for (const [k, d] of B) if (!A.has(k)) out.push(d); return out; }
// el borde irregular entre dos pisos (core.js jagB, ±3 m) se siembra con el NÚMERO de tramo de piso: agregar o quitar un tramo de huellones
// renumera los tramos siguientes y cambia el dibujo de ese borde (también pasaba antes con los huellones a mano). Cambios de piso: 1200 y 1800 m.
const enBordePiso = d => Math.abs(d - 1200) <= 6 || Math.abs(d - 1800) <= 6;
// el tramo de malla de huellones termina en la estación siguiente (~2 m) y las piedras/calcos de la punta llegan un poco más: ±4 m
const MARGEN = 4;
const soloEn = (ds, a, b, msg) => { const fuera = ds.filter(d => !(d >= a - MARGEN && d <= b + MARGEN) && !enBordePiso(d)); assert.equal(fuera.length, 0, `${msg}: ${fuera.length} vértices cambiaron fuera de ${a}–${b} m (p. ej. ${[...fuera].sort((p, q) => p - q).filter((x, i, A) => i % Math.max(1, Math.floor(A.length / 12)) === 0).map(x => x.toFixed(1))})`); };

let mallasBase = null; const base = () => mallasBase || (mallasBase = construir(ctx(undefined)));

// ---------- 1. Regla dura: automático por defecto y sin ediciones = 52e904e ----------
test('por defecto (proyecto sin «huellones»): RUTS y las mallas del camino son idénticos a 52e904e', () => {
  const c = ctx(undefined); assert.equal(shaM(c.R), BASE.muestras); assert.equal(M.hashMallas(construir(c, 0).meshes), BASE.mallas);
  assert.equal(geo(base().meshes), BASE.geoBarro, 'con barro profundo: misma geometría que 52e904e');
});
test('por defecto explícito (auto, sin ajustes, barro 1) y solo «valores para los nuevos» cambiados: idéntico a 52e904e', () => {
  for (const h of [HUE.porDefecto(), { auto: true, ovr: {}, barro: { k: 1, sect: [] } }, { ...HUE.porDefecto(), defs: { D: 0.3, rw: 0.4, sep: 1.9, irr: 0.9, k: 2 } }]) {
    assert.equal(HUE.efectivo(h), null); assert.equal(shaM(ctx(h).R), BASE.muestras); }
  assert.equal(M.hashMallas(construir(ctx({ ...HUE.porDefecto(), defs: { D: 0.3, rw: 0.4, sep: 1.9, irr: 0.9, k: 2 } }), 0).meshes), BASE.mallas);
});
test('huellón a mano como antes (sin intensidad): idéntico a 52e904e', () => {
  const c = ctx(undefined, [{ ...MANUAL }]); assert.equal(shaM(c.R), BASE.muestrasManual); assert.equal(M.hashMallas(construir(c, 0).meshes), BASE.mallasManual);
});

// ---------- 2. Ids estables ----------
test('ids estables de los automáticos: mismos ids generando dos veces; dependen de la variante, no del resto', () => {
  const a = ctx(undefined).R.zones(TOT).map(z => z.id), b = ctx(undefined).R.zones(TOT).map(z => z.id);
  assert.deepEqual(a, b); assert.deepEqual(a, ['az:4:0', 'az:4:1', 'az:4:3']);
  assert.ok(ctx(undefined).R.zones(TOT).every((z, i) => z.a === ctx(undefined).R.zones(TOT)[i].a));
});

// ---------- 3. Crear / modificar / eliminar: cambia donde corresponde y solo ahí ----------
test('crear a mano: las mallas cambian solo en el tramo nuevo (2450–2560 m)', () => {
  soloEn(distinto(base(), construir(ctx(undefined, [{ ...MANUAL }]))), 2450, 2560, 'crear');
});
test('quitar un automático (az:4:3, 250–364 m): ese tramo sin surcos, el resto igual', () => {
  const z = ctx(undefined).R.zones(TOT).find(q => q.id === 'az:4:3'), h = HUE.quitar(null, 'az:4:3'), c = ctx(h), b = ctx(undefined);
  for (let d = 0; d <= 3000; d += 0.5) { const r = c.R.at(d), r0 = b.R.at(d);
    if (d >= z.a && d <= z.b) assert.equal(r, null, `d ${d}`); else assert.deepEqual(r, r0, `d ${d}`); }
  soloEn(distinto(base(), construir(c)), z.a, z.b, 'quitar');
  // volver a poner = automático otra vez (sin ajustes = por defecto)
  assert.equal(HUE.efectivo(HUE.reponer(h, 'az:4:3')), null);
});
test('modificar un automático: profundidad, separación, ancho e intensidad cambian SOLO ese huellón', () => {
  const z = ctx(undefined).R.zones(TOT).find(q => q.id === 'az:4:3');
  const h = HUE.ajustar(null, 'az:4:3', { D: 0.08, sep: 1.8, rw: 0.3 }), c = ctx(h), b = ctx(undefined);
  let n = 0; for (let d = 0; d <= 3000; d += 0.5) { const r = c.R.at(d), r0 = b.R.at(d);
    if (d > z.a && d < z.b && r0) { n++; assert.ok(Math.abs(r.D / r0.D - 0.08 / z.D) < 1e-9, `profundidad en ${d}`); assert.ok(Math.abs((r.tw - r0.tw) - (1.8 - z.sep) / 2) < 1e-9, `separación en ${d}`); assert.ok(Math.abs(r.rw / r0.rw - 0.3 / z.rw) < 1e-9, `ancho en ${d}`); }
    else assert.deepEqual(r, r0, `d ${d}`); }
  assert.ok(n > 100);
  // intensidad 2 = profundidad ×2 (tope 0,40 m)
  const c2 = ctx(HUE.ajustar(h, 'az:4:3', { k: 2 })); for (let d = z.a + 20; d < z.b - 20; d += 1) assert.ok(Math.abs(c2.R.at(d).D / c.R.at(d).D - 2) < 1e-9);
  soloEn(distinto(base(), construir(c)), z.a, z.b, 'modificar');
});
test('mover un automático (ubicación y longitud): queda en el lugar nuevo y no en el viejo', () => {
  const h = HUE.ajustar(null, 'az:4:3', { d0: 500, d1: 620 }), c = ctx(h);
  assert.equal(c.R.at(300), null); assert.ok(c.R.at(560).D > 0); assert.equal(c.R.at(640), null);
  const f = HUE.lista(c.R.zones(TOT), [], [], HUE.normalizar(h)).filas.find(r => r.id === 'az:4:3'); assert.deepEqual([f.d0, f.d1, f.mod], [500, 620, true]);
});
test('a mano con intensidad: profundidad × k (y sin k exactamente como antes); eliminar = vuelve a la salida sin él', () => {
  const a = ctx(undefined, [{ ...MANUAL }]), b = ctx(undefined, [{ ...MANUAL, k: 1.5 }]);
  for (let d = 2470; d < 2540; d += 1) assert.ok(Math.abs(b.R.at(d).D / a.R.at(d).D - 1.5) < 1e-9);
  assert.equal(shaM(ctx(undefined, []).R), BASE.muestras);
});
test('«Huellones automáticos» apagado: ningún automático, los hechos a mano siguen', () => {
  const c = ctx({ auto: false }, [{ ...MANUAL }]); assert.deepEqual(c.R.zones(TOT), []);
  for (let d = 0; d <= 3000; d += 2) { const r = c.R.at(d); if (d < 2450 || d > 2560) assert.equal(r, null, `d ${d}`); }
  assert.ok(c.R.at(2500).D > 0);
});
test('restablecer automático: después de quitar, mover, cambiar y apagar, vuelve a la salida de 52e904e (no toca los hechos a mano)', () => {
  let h = HUE.quitar(null, 'az:4:0'); h = HUE.ajustar(h, 'az:4:3', { D: 0.3, d0: 100, d1: 200 }); h = HUE.normalizar({ ...h, auto: false, barro: { k: 0.2, sect: [{ d0: 1300, d1: 1400, k: 0 }] } });
  const r = HUE.restablecer(h); assert.equal(HUE.efectivo(r), null);
  const c = ctx(r); assert.equal(shaM(c.R), BASE.muestras); assert.equal(M.hashMallas(construir(c, 0).meshes), BASE.mallas);
  assert.equal(shaM(ctx(r, [{ ...MANUAL }]).R), BASE.muestrasManual);
});

// ---------- 4. Huellones del barro: separados de «Roderas», intensidad global y por sector ----------
function rodadasBarro() { const n = 601, dist = Float64Array.from({ length: n }, (_, i) => i), K = new Float64Array(n), W = new Float64Array(n).fill(7);
  const perfilAt = d => (d < 190 ? 'ripio' : d < 210 ? { a: 'ripio', b: 'barro', t: (d - 190) / 20 } : d < 400 ? 'barro' : 'ripio');
  return globalThis.RODADAS.build({ dist, K, W, closed: false, seed: 10, trafico: 1, sep: 1.5, perfilAt }); }
const viejo = (R, d, s, vis, k, Tr) => { if (!k) return 0; const fK = k * (0.6 + 0.4 * Math.min(1.5, Tr)); return R.dz(d, s, true, vis) * (vis ? fK : Math.min(1, fK)); }; // = RELIEF.at en 52e904e
test('rodadas por defecto con Roderas prendido: exactamente la cuenta de antes (bit a bit), ripio y barro, visible y física', () => {
  const R = rodadasBarro(); for (const Tr of [0.5, 1, 1.5]) for (let d = 0; d < 600; d += 1.7) for (let s = -3.4; s <= 3.4; s += 0.17) for (const vis of [false, true])
    assert.equal(HUE.rodadasZ(R, d, s, vis, 1, Tr, null), viejo(R, d, s, vis, 1, Tr));
});
test('Roderas apagado ya NO apaga los huellones del barro (antes sí): en el barro igual que prendido, en el ripio nada', () => {
  const R = rodadasBarro(); let barro = 0;
  for (let d = 0; d < 600; d += 1.3) for (let s = -3.4; s <= 3.4; s += 0.2) { const z = HUE.rodadasZ(R, d, s, false, 0, 1, null);
    if (d >= 210 && d < 400) { assert.equal(z, viejo(R, d, s, false, 1, 1)); if (Math.abs(z) > 0.01) barro++; } else if (d < 190 || d >= 400) assert.equal(z, 0); }
  assert.ok(barro > 50, 'hay huellones en el barro con Roderas apagado');
});
test('intensidad del barro: 0 los saca (solo en el barro), 1,5 los marca más a la vista sin hundir más la malla física (≤ 0,15 m)', () => {
  const R = rodadasBarro(), h0 = HUE.efectivo({ barro: { k: 0 } }), h15 = HUE.efectivo({ barro: { k: 1.5 } }); let maxF = 0;
  for (let d = 0; d < 600; d += 1.3) for (let s = -3.4; s <= 3.4; s += 0.2) {
    const v1 = viejo(R, d, s, true, 1, 1), f1 = viejo(R, d, s, false, 1, 1);
    if (d >= 210 && d < 400) { assert.ok(HUE.rodadasZ(R, d, s, false, 1, 1, h0) === 0); assert.ok(Math.abs(HUE.rodadasZ(R, d, s, true, 1, 1, h15) - 1.5 * v1) < 1e-12);
      const f15 = HUE.rodadasZ(R, d, s, false, 1, 1, h15); assert.ok(Math.abs(f15) <= Math.abs(f1) + 1e-12); maxF = Math.max(maxF, -f15); }
    else if (d < 190 || d >= 400) { assert.equal(HUE.rodadasZ(R, d, s, false, 1, 1, h0), f1); assert.equal(HUE.rodadasZ(R, d, s, true, 1, 1, h15), v1); } }
  assert.ok(maxF > 0.02 && maxF <= 0.15, `hundimiento físico máximo ${maxF}`);
});
test('barro por sector: la intensidad cambia solo dentro del sector', () => {
  const R = rodadasBarro(), h = HUE.efectivo({ barro: { k: 1, sect: [{ d0: 250, d1: 300, k: 0 }] } });
  for (let d = 0; d < 600; d += 1.1) for (let s = -3.4; s <= 3.4; s += 0.3) { const z = HUE.rodadasZ(R, d, s, true, 1, 1, h);
    if (d >= 250 && d <= 300) assert.ok(z === 0); else assert.equal(z, viejo(R, d, s, true, 1, 1)); }
});

// ---------- 5. Aguas Blancas (PHOTOMAT): quitar, cambiar y apagar las zonas automáticas ----------
const app = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8');
function photomat(S) { const a = app.indexOf('  zonasEf() {'), b = app.indexOf('  // los dos materiales principales en d'); assert.ok(a > 0 && b > a);
  const P = new Function('S', 'HUE', 'hashU', 'return {' + app.slice(a, b) + '};')(S, HUE, H.hashU);
  P.st = { huellon: 'auto', p: { rutDepth: 0.1 } }; P.zones = [{ a: 400, b: 600 }, { a: 1000, b: 1100, hand: true }]; return P; }
test('Aguas Blancas: por defecto las mismas zonas; quitar saca surcos y barro; cambiar profundidad/separación; apagar automáticos deja las de AB_05', () => {
  const S = {}, P = photomat(S); assert.equal(P.zonasEf(), P.zones);
  const r0 = []; for (let d = 380; d < 620; d += 1) r0.push(P.rutAt(d));
  S.huellones = HUE.ajustar(null, 'ab:400', { D: 0.05, sep: 1.7 }); let i = 0;
  for (let d = 380; d < 620; d += 1, i++) { const r = P.rutAt(d), q = r0[i]; if (!q) { assert.equal(r, null); continue; } assert.ok(Math.abs(r.D / q.D - 0.5) < 1e-9); assert.equal(r.tw, 0.85); }
  S.huellones = HUE.quitar(null, 'ab:400'); assert.equal(P.rutZoneAt(500), null); assert.equal(P.rutAt(500), null); assert.ok(P.rutZoneAt(1050));
  S.huellones = { auto: false }; assert.equal(P.rutZoneAt(500), null); assert.ok(P.rutZoneAt(1050), 'la marcada a mano (AB_05) sigue');
});

// ---------- 6. Proyecto: guardar → abrir = mismo estado; proyecto viejo → valores por defecto ----------
const grab = (code, start) => { const i = code.indexOf(start); assert.ok(i >= 0, 'no encuentro ' + start); let d = 0, j = code.indexOf('{', i); for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; } return code.slice(i, j + 1); };
function proyecto(S, PHOTOMAT, inputsDOM = {}) {
  const ab = app.slice(app.indexOf('const HUE_AB_DEF'), app.indexOf('function projectState() {'));
  const stubs = { document: { querySelectorAll: () => Object.entries(inputsDOM).map(([id, value]) => ({ id, value, type: 'text' })), getElementById: () => null, querySelector: () => null },
    ProyectoValida: { metadatos: () => ({}) }, PROYECTO_SCHEMA: 2, BUILD: null, idGeneracionActual: () => 'x', ED: { session: null }, origenes: () => ({}), EXPORT_MATERIAL_MODE: 'photo', G: {}, editsParaGuardar: E => E, Recon: {}, map: {}, log: () => {}, huePanel: () => {} };
  const f = new Function('S', 'HUE', 'PHOTOMAT', ...Object.keys(stubs), ab + grab(app, 'function projectState() {') + '\nreturn { projectState, hueCargar, hueABEstado };');
  return f(S, HUE, PHOTOMAT, ...Object.values(stubs)); }
const SBASE = () => ({ edits: [], wps: [], side: [], placed: [], mode: 'route' });
test('guardar → abrir: S.huellones y los huellones de Aguas Blancas vuelven iguales y la generación da lo mismo', () => {
  let h = HUE.quitar(null, 'az:4:0'); h = HUE.ajustar(h, 'az:4:3', { D: 0.09, k: 1.3, d0: 260, d1: 380 }); h = HUE.normalizar({ ...h, barro: { k: 0.7, sect: [{ d0: 1300, d1: 1500, k: 1.4 }] }, defs: { ...h.defs, D: 0.2 } });
  const S1 = { ...SBASE(), huellones: h, edits: [{ ...MANUAL, k: 1.2 }] }, P1 = { st: { huellon: 'off', p: { rutDepth: 0.17 } } };
  const st = JSON.parse(JSON.stringify(proyecto(S1, P1).projectState())); // como un .pista.json
  assert.deepEqual(st.huellonAB, { modo: 'off', prof: 0.17 });
  const S2 = { ...SBASE(), huellones: { auto: false } }, P2 = { st: { huellon: 'auto', p: { rutDepth: 0.1 } }, save() {} };
  proyecto(S2, P2).hueCargar(st); S2.edits = st.edits;
  assert.deepEqual(S2.huellones, h); assert.deepEqual([P2.st.huellon, P2.st.p.rutDepth], ['off', 0.17]);
  assert.deepEqual(muestras(ctx(S2.huellones, S2.edits).R), muestras(ctx(h, [{ ...MANUAL, k: 1.2 }]).R));
  // el validador del proyecto acepta el campo; uno roto no abre
  const V = new Function(app.slice(app.indexOf('// <proyecto_valida>'), app.indexOf('// </proyecto_valida>')) + '\nreturn ProyectoValida;')();
  assert.equal(V.validar({ ...st, app: 'generador-de-pistas' }).ok, true);
  assert.equal(V.validar({ app: 'generador-de-pistas', huellones: [1, 2] }).ok, false);
  assert.equal(V.validar({ app: 'generador-de-pistas', huellones: JSON.parse('{"ovr":{"__proto__":{"off":true}}}') }).ok, false);
});
test('proyecto viejo (sin «huellones» ni «huellonAB»): automático por defecto y Aguas Blancas en auto / 0,10 m, no lo del proyecto anterior ni del navegador', () => {
  const S = { ...SBASE(), huellones: HUE.quitar(null, 'az:4:0') }, P = { st: { huellon: 'off', p: { rutDepth: 0.19 } }, save() { this.guardado = true; } };
  proyecto(S, P).hueCargar({ app: 'generador-de-pistas', inputs: {} });
  assert.equal(S.huellones, null); assert.equal(HUE.efectivo(S.huellones), null); assert.deepEqual([P.st.huellon, P.st.p.rutDepth], ['auto', 0.1]); assert.ok(P.guardado);
  // viejo que sí guardó el control #huellon (estaba en el panel): se respeta su valor
  const P2 = { st: { huellon: 'auto', p: { rutDepth: 0.1 } }, save() {} }; proyecto({ ...SBASE() }, P2).hueCargar({ inputs: { huellon: 'off' } }); assert.equal(P2.st.huellon, 'off');
});
test('normalizar: valores fuera de rango se acotan, lo inválido se descarta con aviso, ida y vuelta por JSON sin cambios', () => {
  const av = [], n = HUE.normalizar({ auto: 'si', barro: { k: 9, sect: [{ d0: 10, d1: 5, k: 1 }, { d0: 1, d1: 'x', k: 1 }] }, ovr: { 'az:4:0': { D: 5, sep: 0.2, k: -1 }, 'malo id': { off: true }, 'ab:400': { d0: 10, d1: 12 } }, defs: { D: NaN } }, av);
  assert.equal(n.auto, true); assert.equal(n.barro.k, 1.5); assert.deepEqual(n.barro.sect, [{ d0: 5, d1: 10, k: 1 }]);
  assert.deepEqual(n.ovr, { 'az:4:0': { D: 0.4, sep: 1.1, k: 0 } }); assert.equal(n.defs.D, 0.14); assert.ok(av.length >= 5, av.join(' | '));
  assert.deepEqual(HUE.normalizar(JSON.parse(JSON.stringify(n))), n);
});
test('lista del panel: automáticos (con quitado/modificado), a mano, sectores de barro y ajustes huérfanos', () => {
  const zs = ctx(undefined).R.zones(TOT); let h = HUE.quitar(null, 'az:4:1'); h = HUE.ajustar(h, 'az:4:0', { D: 0.1 }); h = HUE.ajustar(h, 'az:9:9', { D: 0.1 }); h = HUE.normalizar({ ...h, barro: { k: 1, sect: [{ d0: 1250, d1: 1260, k: 0.5 }] } });
  const L = HUE.lista(zs, [], [{ kind: 'raise', d0: 1, d1: 2 }, { ...MANUAL }], h);
  assert.deepEqual(L.filas.map(f => [f.tipo, f.id || f.idx, f.off || false, f.mod || false]), [['auto', 'az:4:3', false, false], ['barro', 0, false, false], ['auto', 'az:4:0', false, true], ['auto', 'az:4:1', true, false], ['manual', 1, false, false]]);
  assert.deepEqual(L.huerfanos, ['az:9:9']);
  const e = HUE.nuevoManual({ defs: { D: 0.2, rw: 0.3, sep: 1.7, irr: 0.1, k: 1.5 } }, 900, 950); assert.deepEqual([e.kind, e.d0, e.d1, e.D, e.rw, e.sep, e.k], ['ruts', 900, 950, 0.2, 0.3, 1.7, 1.5]);
});

// ---------- 7. Barro profundo en las huellas del BARRO (pedido de la PC: superficies_barro24 exportaba MUD sin MUDDEEP) ----------
// Esa pista (425 m, recta) tiene barro de 250 a 285 m y NINGÚN tramo de huellones con rutMode (al azar solo con > 400 m y ~1 cada 1,5 km:
// acá 0; ni a mano ni Aguas Blancas): sus huellones son las rodadas con perfil «barro». En 52e904e MUDDEEP solo se armaba en las
// bandas 3–7/13–17 de los tramos rutMode, así que en esa pista no aparecía. Recorte: el mismo recorrido, pisos y clima del .pista.json.
function barro24(barroProf, extra = {}) {
  const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'm3_superficies_barro24.pista.json'), 'utf8'));
  const ll = st.pick.path.map(p => p.slice(2).split(',').map(Number)), lat0 = ll[0][0], kx = 111320 * Math.cos(lat0 * Math.PI / 180);
  const PTS = ll.map(([la, lo]) => [(lo - ll[0][1]) * kx, (la - lat0) * 111320]);
  const E = st.edits.filter(e => e.kind === 'surface'), surfaceAt = d => { for (let i = E.length - 1; i >= 0; i--) if (d >= E[i].d0 && d <= E[i].d1) return E[i].key; return 'GRAVEL'; };
  const S = { edits: [], lastTotal: 425 }, R = H.ruts({ S, RELIEF: { SD: 1 }, PHOTOMAT: { rutAt: () => null }, HUE });
  return { st, R, res: Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.002 * x, ditch: 'both', procAccess: false, surfaceAt, rutAt: d => R.at(d), reliefAt: relieve(S),
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0.45 /* agua_clima «humedo» */ }, barroProf, barroRampa: 8, ...extra }) };
}
test('superficies_barro24 (barro sin tramo de huellones): MUDDEEP en el fondo de las rodadas del barro, con rampa de 8 m y misma geometría', () => {
  const { st, R, res } = barro24(1), b0 = barro24(0).res;
  assert.equal(st.edits.filter(e => e.kind === 'ruts').length, 0); assert.deepEqual(R.zones(425), [], 'sin huellones al azar');
  const deep = res.meshes.filter(m => /^\d+MUDDEEP$/.test(m.name)); assert.ok(deep.length > 0, 'aparece MUDDEEP');
  let dmin = Infinity, dmax = -Infinity; for (const m of deep) for (const [d] of m.ds) { dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); }
  assert.ok(dmin >= 250 + 8 - 1e-3 && dmax <= 285 - 8 + 2 + 1e-3, `MUDDEEP de ${dmin} a ${dmax} (barro 250–285, rampa 8 m)`);
  // solo el fondo de las huellas: en cada celda MUDDEEP el hundimiento físico de las rodadas llega a 3,5 cm; en el resto del barro no
  // (la celda se clasifica por su centro; los triángulos se miran por el más hondo de sus vértices). Y lo hondo fuera de MUDDEEP es poco.
  const ROD = globalThis.RODADAS.current; let n = 0, ok = 0; for (const m of deep) for (const f of m.f) { n++; if (Math.min(...f.map(i => ROD.dz(m.ds[i][0], m.ds[i][1], true, false))) < -0.02) ok++; }
  assert.ok(ok / n > 0.97, `triángulos MUDDEEP en el fondo de una huella: ${ok}/${n}`);
  assert.ok(res.meshes.some(m => /^\d+MUD$/.test(m.name)), 'lomo y costados siguen MUD');
  assert.ok(deep.every(m => m.mat === 'mud'), 'misma textura');
  assert.equal(b0.meshes.filter(m => /MUDDEEP/.test(m.name)).length, 0, '«Barro profundo» 0: sin MUDDEEP');
  assert.equal(geo(res.meshes), geo(b0.meshes), 'misma geometría con y sin barro profundo (solo cambia la superficie física)');
  // surfaces.ini de la exportación: aparece la clave MUDDEEP
  const keys = [...new Set(res.meshes.filter(m => /^\d+[A-Z]/.test(m.name)).map(m => m.name.replace(/^\d+/, '')))], S = M.superficies({ hum: 0.45 }), AK = S.acKeyMap(keys);
  assert.match(S.surfacesIni(keys.filter(k => S.surfDef(k)), AK), new RegExp('KEY=' + (AK.MUDDEEP || 'MUDDEEP') + '\\nFRICTION=0\\.450'));
  // intensidad 0 del barro (editor de huellones) → sin huellas → sin barro profundo
  assert.equal(barro24(1, { barroDeepK: () => 0 }).res.meshes.filter(m => /MUDDEEP/.test(m.name)).length, 0);
});
