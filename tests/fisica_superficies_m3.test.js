// M3-FIS (Misión 3, 15/12/2026): barro superficial/profundo, charcos, hielo y controles de «Superficies: física».
// Tests de comportamiento: ejecutan el código real de src/app.js (SURF + override del json + surfacesIni + fisCfg), src/core.js
// (Core.buildRoute) y src/agua.js. Línea base fc300d2: tests/fixtures/m3_surfaces_sin_barro_fc300d2.ini y los hashes de abajo,
// capturados con tests/helpers/m3_superficies.js ANTES de tocar el código.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/m3_superficies.js');
globalThis.RODADAS = require('../src/rodadas.js');
const Core = require('../src/core.js');
const { aguaMeshes } = require('../src/agua.js');
const { leerControles } = require('./helpers/controles_template.js');

const parse = ini => Object.fromEntries(ini.split('[SURFACE_').slice(1).map(sec => { const o = {}; for (const m of sec.matchAll(/^([A-Z_]+)=(.*)$/gm)) o[m[1]] = m[2]; return [o.KEY, o]; }));
const iniDe = (S, keys) => { const AK = S.acKeyMap(keys); const P = parse(S.surfacesIni(keys, AK)); return k => P[AK[k] || k]; };
const JSONF = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'config', 'parametros_fisicos.json'), 'utf8')).superficies;
const BASE = { // fc300d2 (antes de M3-FIS)
  // 16/12/2026 (pedido de Lucas: «bajá un 15 % el freno de la tierra seca»): DAMPING ×0,85 en los pisos secos que frenan (banco, banquina,
  // bordes, cordón, cuneta, CLAY) y SIN_HEIGHT ×0,85 en la calzada de tierra/ripio (su DAMPING ya era 0). El texto nuevo está en
  // tests/fixtures/m3_surfaces_sin_barro_lucas_16_12.ini; el de fc300d2 queda como referencia. Diferencia verificada: solo esas claves.
  // Hashes de fc300d2: 0/0.45 b8fd71da…, 0.7 1480ce68…, 1 6cc461cc….
  // Post-M5 superficies (16/12/2026): SNOW 0,50 → 0,55 (+10 %, Fase C) y DAMPING extra de las franjas DITCH*/VERGE* ×0,85 (completa el −15 % de la
  // tierra seca). Texto nuevo: tests/fixtures/post_m5_surfaces_sin_barro_16_12.ini; diferencia con m3_surfaces_sin_barro_lucas_16_12.ini verificada
  // con diff: SOLO esas líneas. Hashes anteriores (3a6d164): 0/0.45 555f6258…, 0.7 789dc1b4…, 1 883ef862….
  ini: { 0: 'b23a229b8ddbc0d4f05435106543d9d808b1e946f490d67a30656c1464228c1c', 0.45: 'b23a229b8ddbc0d4f05435106543d9d808b1e946f490d67a30656c1464228c1c',
    0.7: 'ac0300e161548e28ec552efcacdcffb43e2d87f5a00b42419e4f825848bb9247', 1: '9f56872f18711a5594f7117775b07ac8eace09e312ccef72332847f90c6630f1' },
  mallasSinBarro: '6b613abdadcb34619579e0add52c2dcdab3c81d34eddd53c5ed938b449de474b',
  // LAT-B (16/12/2026): mallasBarroSinProf = el hash nuevo SOLO por la gravilla visual STONES_* (bloques de 25/50 m, variantes); sin STONES_* las mallas son
  // idénticas a las de la línea base anterior (verificado corriendo este archivo con core.js de aff4d7b y filtrando STONES_*).
  mallasBarroSinProf: '62b2d371b9780cb1eeb35006356e5d352b2b18698d6ad51f683e256189958828',
};

// ---------- 1. Regla dura: pista sin barro, hielo ni charcos = igual que fc300d2 ----------
test('sin barro/hielo/charcos: surfaces.ini idéntico byte a byte a fc300d2 (seco, húmedo, después de la lluvia, lluvia)', () => {
  const fx = fs.readFileSync(path.join(H.ROOT, 'tests', 'fixtures', 'post_m5_surfaces_sin_barro_16_12.ini'), 'utf8');
  for (const hum of [0, 0.45, 0.7, 1]) { const S = H.superficies({ hum }), ini = S.surfacesIni(H.CLAVES_SIN_BARRO.filter(k => S.surfDef(k)));
    if (hum === 0) assert.equal(ini, fx, 'texto completo'); assert.equal(H.sha(ini), BASE.ini[hum], 'hum ' + hum); }
});
test('sin barro/hielo/charcos: surfaces.ini igual aunque se toquen TODOS los controles de Superficies', () => {
  const S = H.superficies({ hum: 1, controles: { fis_barro_agarre: 0.4, fis_barro_resist: 0.07, fis_barro_prof: 0.3, fis_charco_agarre: 1.5, fis_hielo_agarre: 0.35 } });
  assert.equal(H.sha(S.surfacesIni(H.CLAVES_SIN_BARRO.filter(k => S.surfDef(k)))), BASE.ini[1]);
});
test('sin barro: las mallas del camino (lo que va al KN5) son idénticas a fc300d2, con y sin barroProf', () => {
  assert.equal(H.hashMallas(H.camino(Core).meshes), BASE.mallasSinBarro);
  assert.equal(H.hashMallas(H.camino(Core, { barroProf: 1, barroRampa: 8 }).meshes), BASE.mallasSinBarro);
});
test('barro con profundidad 0 (o sin la opción): mallas idénticas a fc300d2 (no se crea MUDDEEP)', () => {
  assert.equal(H.hashMallas(H.camino(Core, { barro: true }).meshes), BASE.mallasBarroSinProf);
  const r = H.camino(Core, { barro: true, barroProf: 0 }); assert.equal(H.hashMallas(r.meshes), BASE.mallasBarroSinProf);
  assert.equal(r.meshes.filter(m => /MUDDEEP/.test(m.name)).length, 0);
});

// ---------- 2. Barro profundo en el fondo de las huellas del barro ----------
test('MUDDEEP en el fondo de las huellas del barro (bandas de rueda), con entrada y salida progresivas de 8 m', () => {
  // M3-HUE 15/12: el barro SIN tramo de huellones (400–500 y 700–800 m) ahora también lleva MUDDEEP en el fondo de las rodadas del barro
  // (test en huellones_editor_m3.test.js); acá se miran solo las mallas del tramo de huellones (500–702 m).
  const r = H.camino(Core, { barro: true, barroProf: 1, barroRampa: 8 }), enRut = m => m.ds.every(([d]) => d >= 480 && d <= 720), deep = r.meshes.filter(m => /^\d+MUDDEEP$/.test(m.name) && enRut(m));
  assert.ok(deep.length > 0, 'hay mallas MUDDEEP'); assert.ok(deep.every(m => m.mat === 'mud' && m.road && !m.physOnly), 'misma textura del barro, visibles como el resto del huellón');
  let dmin = Infinity, dmax = -Infinity; const sAbs = [];
  for (const m of deep) for (const [d, s] of m.ds) { dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); sAbs.push(Math.abs(s)); }
  // huellones de 500 a 700 m: MUDDEEP desde ≥ 508 m y hasta ≤ 702 − 8 m (el tramo termina en la estación siguiente)
  assert.ok(dmin >= 508 - 1e-3 && dmin < 512, `entrada ${dmin}`); assert.ok(dmax <= 702 - 8 + 1e-3 && dmax > 690, `salida ${dmax}`);
  // solo en el fondo de los surcos (centro del surco ≈ ±0,78 m, ancho 2·0,23): nunca en el lomo central ni en los bordes
  assert.ok(Math.max(...sAbs) < 1.3 && Math.min(...sAbs) > 0.3, `|s| ${Math.min(...sAbs).toFixed(2)}–${Math.max(...sAbs).toFixed(2)}`);
  // mismas caras en total: MUD + MUDDEEP con profundidad = MUD sin profundidad (se reparte, no se agrega malla)
  const caras = (rr, re) => rr.meshes.filter(m => re.test(m.name)).reduce((a, m) => a + m.f.length, 0);
  const r0 = H.camino(Core, { barro: true });
  assert.equal(caras(r, /^\d+MUD$/) + caras(r, /^\d+MUDDEEP$/), caras(r0, /^\d+MUD$/));
  assert.ok(r.meshes.some(m => /^\d+MUD$/.test(m.name)), 'el lomo, los labios y la rampa siguen MUD');
});

// ---------- 3. Valores recomendados (con los valores por defecto el barro, el hielo y los charcos cambian a propósito) ----------
test('valores recomendados exportados: MUD 0,52/0,03 · MUDDEEP 0,45/0,045 (SIN 0,016/1,2) · ICE 0,308 · PUDDLE 0,72/0,015 · POOL 0,60/0,06', () => {
  const S = H.superficies(), g = iniDe(S, ['MUD', 'MUDDEEP', 'ICE', 'PUDDLE', 'POOL']);
  assert.deepEqual([g('MUD').FRICTION, g('MUD').DAMPING], ['0.520', '0.03']);
  assert.deepEqual([g('MUDDEEP').FRICTION, g('MUDDEEP').DAMPING, g('MUDDEEP').SIN_HEIGHT, g('MUDDEEP').SIN_LENGTH, g('MUDDEEP').DIRT_ADDITIVE], ['0.450', '0.045', '0.016', '1.2', '0']);
  assert.equal(g('MUDDEEP')._EXT_SURFACE_TYPE, undefined, 'CSP no tiene tipo MUD');
  assert.deepEqual([g('ICE').FRICTION, g('ICE').DAMPING, g('ICE')._EXT_SURFACE_TYPE], ['0.308', '0', 'ICE']); // post-M5 Fase C: 0,28 × 1,10
  assert.deepEqual([g('PUDDLE').FRICTION, g('PUDDLE').DAMPING], ['0.720', '0.015']);
  assert.deepEqual([g('POOL').FRICTION, g('POOL').DAMPING], ['0.600', '0.06']);
  // la fórmula del barro profundo con p = 1 da lo mismo que el json
  const C = S.fisCfg(); assert.equal(C.MUDDEEP.mu, JSONF.MUDDEEP.friction); assert.equal(C.MUDDEEP.damp, JSONF.MUDDEEP.damping);
  assert.equal(H.superficies({ hum: 1 }).surfacesIni(['ICE']).match(/KEY=ICE\nFRICTION=([\d.]+)/)[1], '0.277', 'hielo con lluvia'); // 0,308 × 0,90
});
test('orden de agarre: seco ripio > suelto > nieve > barro > barro profundo > hielo (post-M5: la nieve +10 % pasa por encima del barro 0,52); resistencia: profundo > barro > ripio', () => {
  for (const hum of [0, 1]) { const S = H.superficies({ hum }), m = k => S.surfDef(k).mu * S.wetFriction(k, S.surfDef(k));
    const orden = ['GRAVEL', 'LOOSE', 'SNOW', 'MUD', 'MUDDEEP', 'ICE']; // post-M5 Fase C: nieve 0,55 > barro 0,52 (antes 0,50 < 0,52)
    const o = orden.map(m); for (let i = 1; i < o.length; i++) assert.ok(o[i - 1] > o[i], `hum ${hum}: ${o.join(' > ')}`);
    assert.ok(m('SNOW') > m('MUDDEEP'), 'la nieve agarra más que el barro profundo'); }
  // con lluvia: nieve 0,495 > barro 0,426 > barro profundo > hielo 0,277
  const S = H.superficies(); assert.ok(S.SURF.MUDDEEP.damp > S.SURF.MUD.damp && S.SURF.MUD.damp > S.SURF.GRAVEL.damp);
});
test('acKeyMap: MUD, MUDDEEP y los costados del barro no se confunden (ninguna clave contiene a otra)', () => {
  const S = H.superficies(), keys = ['MUD', 'MUDDEEP', 'DITCHMUD', 'SOFTMUD', 'VERGEMUD', 'GRAVEL', 'LOOSE', 'PUDDLE', 'POOL', 'ICE'], M = S.acKeyMap(keys), v = Object.values(M);
  assert.equal(M.MUDDEEP, 'MU_DD_EE_P'); assert.deepEqual(v.filter(a => v.some(b => b !== a && b.includes(a))), []);
});

// ---------- 4. Control → cambia surfaces.ini ----------
test('control «Barro: agarre» y «resistencia» → FRICTION/DAMPING de MUD, del barro profundo y de los costados del barro', () => {
  const S = H.superficies({ controles: { fis_barro_agarre: '0.45', fis_barro_resist: '0.05' } }), g = iniDe(S, ['MUD', 'MUDDEEP', 'DITCHMUD', 'VERGEMUD']);
  assert.deepEqual([g('MUD').FRICTION, g('MUD').DAMPING], ['0.450', '0.05']);
  assert.deepEqual([g('MUDDEEP').FRICTION, g('MUDDEEP').DAMPING], ['0.380', '0.075']);
  assert.deepEqual([g('DITCHMUD').FRICTION, g('DITCHMUD').DAMPING], [(0.45 * 0.85).toFixed(3), '0.084']); // 0,05 + 0,034 (DITCH ×0,85, post-M5)
  assert.match(S.surfacesIni(['MUD']), /; ajustado en el generador \(Superficies\): FRICTION 0\.45 \/ DAMPING 0\.05 \(recomendado 0\.52 \/ 0\.03\)\n; Barro:[^\n]*\n\[SURFACE_4\]\nKEY=MUD/);
});
test('control «Barro profundo: intensidad» → valores de MUDDEEP; 0 = sin barro profundo (la malla no lo crea)', () => {
  const g = iniDe(H.superficies({ controles: { fis_barro_prof: '0.5' } }), ['MUDDEEP']);
  assert.deepEqual([g('MUDDEEP').FRICTION, g('MUDDEEP').DAMPING], ['0.485', '0.0375']);
  assert.equal(H.superficies({ controles: { fis_barro_prof: '0' } }).fisCfg().prof, 0);
});
test('control «Charcos: influencia sobre el agarre» → FRICTION de PUDDLE y POOL (0 = sin efecto, 1,5 = más resbaladizo)', () => {
  let g = iniDe(H.superficies({ controles: { fis_charco_agarre: '0' } }), ['PUDDLE', 'POOL']); assert.deepEqual([g('PUDDLE').FRICTION, g('POOL').FRICTION], ['0.900', '0.900']);
  g = iniDe(H.superficies({ controles: { fis_charco_agarre: '1.5' } }), ['PUDDLE', 'POOL']); assert.deepEqual([g('PUDDLE').FRICTION, g('POOL').FRICTION], ['0.630', '0.450']);
  assert.deepEqual([g('PUDDLE').DAMPING, g('POOL').DAMPING], ['0.015', '0.06'], 'la resistencia del agua no cambia');
});
test('control «Hielo: agarre»: cambia FRICTION de ICE, tope 0,40 (nunca nieve ni ripio), piso 0,18; vacío o inválido = recomendado', () => {
  const ice = c => iniDe(H.superficies({ controles: { fis_hielo_agarre: c } }), ['ICE'])('ICE').FRICTION;
  assert.equal(ice('0.32'), '0.320'); assert.equal(ice('0.95'), '0.400'); assert.equal(ice('0.05'), '0.180'); assert.equal(ice(''), '0.308'); assert.equal(ice('abc'), '0.308');
  const S = H.superficies({ controles: { fis_hielo_agarre: '0.4', fis_barro_agarre: '0.35', fis_barro_prof: '1' } });
  assert.ok(S.fisCfg().MUDDEEP.mu > S.fisCfg().ICE.mu, 'el barro profundo nunca agarra menos que el hielo');
});
test('textos de ayuda calculados con la fórmula de AC (4·D·v): barro 0,03 → ≈ 0,20 g a 60 km/h y −43 km/h cada 100 m', () => {
  const T = H.superficies().fisTextos(); assert.match(T.barro_resist, /0,20 g .* 43 km\/h/); assert.match(T.barro_prof, /0,450/); assert.match(T.hielo_agarre, /≈ 44 m/); /* post-M5 Fase C: hielo 0,308 (antes 0,28 → 48 m) */
});

// ---------- 5. Interfaz: controles, valores por defecto, persistencia ----------
const CTL = leerControles(), porId = Object.fromEntries(CTL.map(c => [c.id, c]));
test('template: los 5 controles fis_* existen, con ayuda, rango igual al del motor y valor por defecto = recomendado del json', () => {
  const S = H.superficies(), R = S.fisRecomendados();
  for (const [id, L] of Object.entries(S.FIS_CTL)) { const c = porId[id]; assert.ok(c, id); const ay = c.attrs.title || (c.ancestros.find(a => a.tag === 'label') || { attrs: {} }).attrs.title; assert.ok(ay && ay.length > 20, id + ' ayuda');
    assert.equal(+c.attrs.min, L.min, id); assert.equal(+c.attrs.max, L.max, id); assert.equal(+c.attrs.value, R[id], id + ' defecto'); }
  for (const id of ['fis_hielo_reset', 'fis_restablecer']) assert.ok(porId[id] && porId[id].attrs.title, id);
  assert.ok(porId.fis_barro_agarre.ancestros.some(a => a.tag === 'aside'), 'dentro del panel: entra en el .pista.json (projectState)');
});
function domFis(valores) { const els = {}; for (const [id, v] of Object.entries(valores)) els[id] = { id, type: 'number', value: String(v), dataset: {}, dispatchEvent() {} };
  return { els, document: { getElementById: id => els[id] || null } }; }
const appSrc = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8');
function bloque(ini) { const i = appSrc.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = appSrc.indexOf('{', i + ini.length - 1); j < appSrc.length; j++) { if (appSrc[j] === '{') p++; else if (appSrc[j] === '}' && --p === 0) return appSrc.slice(i, j + 1); } }
// loadProject real: el bucle que restaura st.inputs y la lista de valores por defecto de Superficies
const restaurarInputs = new Function('document', 'SECRET_INPUT', 'st', bloque('for (const [id, v] of Object.entries(st.inputs || {}))'));
const defectosFis = (S, document, st) => new Function('document', 'fisRestablecer', 'FIS_CTL', 'st', bloque("if (typeof fisRestablecer === 'function') {"))(document, S.fisRestablecer, S.FIS_CTL, st);
test('guardar → cargar: el valor de cada control vuelve igual y llega al surfaces.ini', () => {
  const guardados = { fis_barro_agarre: '0.47', fis_barro_resist: '0.045', fis_barro_prof: '0.6', fis_charco_agarre: '1.2', fis_hielo_agarre: '0.33' };
  const st = JSON.parse(JSON.stringify({ inputs: { ...guardados, tname: 'x' } })); // .pista.json: ida y vuelta por JSON
  const D = domFis({ fis_barro_agarre: 0.52, fis_barro_resist: 0.03, fis_barro_prof: 1, fis_charco_agarre: 1, fis_hielo_agarre: 0.308 }), S = H.superficies({ documento: D.document });
  restaurarInputs(D.document, () => false, st); defectosFis(S, D.document, st);
  for (const [id, v] of Object.entries(guardados)) assert.equal(D.els[id].value, v, id);
  const g = iniDe(S, ['MUD', 'MUDDEEP', 'ICE', 'PUDDLE']);
  assert.deepEqual([g('MUD').FRICTION, g('MUD').DAMPING, g('ICE').FRICTION], ['0.470', '0.045', '0.330']);
  assert.equal(g('MUDDEEP').FRICTION, (0.47 - 0.07 * 0.6).toFixed(3)); assert.equal(g('PUDDLE').FRICTION, (0.9 - 1.2 * 0.18).toFixed(3));
});
test('proyecto viejo (sin los controles de Superficies): vuelven los recomendados, no los de la sesión anterior', () => {
  const D = domFis({ fis_barro_agarre: 0.4, fis_barro_resist: 0.07, fis_barro_prof: 0.2, fis_charco_agarre: 1.5, fis_hielo_agarre: 0.38 }), S = H.superficies({ documento: D.document });
  const viejo = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'tests', 'fixtures', 'proyecto_legado_pisos.pista.json'), 'utf8'));
  assert.ok(!Object.keys(viejo.inputs || {}).some(id => /^fis_/.test(id)), 'el fixture es anterior a M3');
  restaurarInputs(D.document, () => false, viejo); defectosFis(S, D.document, viejo);
  assert.deepEqual(Object.fromEntries(Object.keys(S.FIS_CTL).map(id => [id, +D.els[id].value])), S.fisRecomendados());
  const g = iniDe(S, ['MUD', 'ICE']); assert.deepEqual([g('MUD').FRICTION, g('MUD').DAMPING, g('ICE').FRICTION], ['0.520', '0.03', '0.308']);
  // un proyecto que SÍ trae un control lo conserva y los demás vuelven al recomendado
  const D2 = domFis({ fis_barro_agarre: 0.4, fis_barro_resist: 0.07, fis_barro_prof: 0.2, fis_charco_agarre: 1.5, fis_hielo_agarre: 0.38 }), S2 = H.superficies({ documento: D2.document });
  const st = { inputs: { fis_hielo_agarre: '0.3' } }; restaurarInputs(D2.document, () => false, st); defectosFis(S2, D2.document, st);
  assert.equal(D2.els.fis_hielo_agarre.value, '0.3'); assert.equal(D2.els.fis_barro_agarre.value, '0.52');
});
test('«↺ recomendado» del hielo y «Restablecer valores recomendados»', () => {
  const D = domFis({ fis_barro_agarre: 0.4, fis_barro_resist: 0.07, fis_barro_prof: 0.2, fis_charco_agarre: 1.5, fis_hielo_agarre: 0.38 }), S = H.superficies({ documento: D.document });
  assert.deepEqual(S.fisRestablecer(['fis_hielo_agarre']), ['fis_hielo_agarre']); assert.equal(D.els.fis_hielo_agarre.value, '0.308'); assert.equal(D.els.fis_barro_agarre.value, '0.4', 'solo el hielo');
  S.fisRestablecer(Object.keys(S.FIS_CTL)); assert.equal(S.fisCfg().ajustados.length, 0);
  assert.equal(iniDe(S, ['MUD'])('MUD').FRICTION, '0.520');
});
test('la interfaz está cableada: generar usa fisAplicar y pasa la profundidad al núcleo; el LEEME y surfaces.ini aplican los controles', () => {
  // (comprobación del cableado; el comportamiento de cada pieza lo prueban los tests de arriba)
  assert.match(appSrc, /const FIS_GEN = fisAplicar\(\);[^\n]*\n\s*const routeArgs = \{ lat0: B\.lat0, barroProf: FIS_GEN\.prof, barroRampa: 8,/);
  assert.match(bloque('function readme('), /fisAplicar\(\)/);
});

// ---------- 6. Charcos B1: el agua de cuneta y pozos es solo visual; la rueda cae al fondo real ----------
function conClima(clima, fn) { const prev = [globalThis.document, globalThis.TEX];
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: clima } : null) }; globalThis.TEX = { puddle: {}, puddle_barro: {} };
  try { return fn(); } finally { [globalThis.document, globalThis.TEX] = prev; } }
test('B1: con lluvia, el agua de cuneta sale como OBJECTS_AGUA_CUNETA (sin colisión) y debajo está el fondo físico de la cuneta', () => {
  const PTS = []; for (let d = 0; d <= 1200; d += 50) PTS.push([d, 40 * Math.sin(d / 170)]);
  const r = Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 2 * Math.sin(x / 60), ditch: 'both', procAccess: false, reliefAt: (d, s) => 0.01 * Math.sin(d * 0.9) * Math.cos(s * 2), surfaceAt: () => 'GRAVEL' });
  const out = conClima('lluvia', () => aguaMeshes({}, r));
  assert.equal(out.filter(m => /^\d+POOL$/.test(m.name) || m.name === '9603PUDDLE').length, 0, 'ninguna lámina física en cunetas ni pozos');
  const agua = out.find(m => m.name === 'OBJECTS_AGUA_CUNETA'); assert.ok(agua && agua.f.length > 0, 'hay charcos de cuneta');
  assert.equal(agua.mat, 'puddle', 'mismo material');
  // por cada triángulo de agua (centro, entre las dos orillas): hay malla FÍSICA (nombre con número) debajo del nivel del agua, a menos
  // de 0,35 m: sin la lámina física la rueda apoya en el fondo real de la cuneta
  const fis = r.meshes.filter(m => /^\d+[A-Z]+$/.test(m.name)); let ok = 0, n = 0, hondo = 0;
  const alturaFisica = (x, y) => { let best = null; // altura de la malla física en (x, y): triángulo que contiene el punto (baricéntricas)
    for (const m of fis) for (const f of m.f) { const [A, B, C] = f.map(i => m.v[i]), d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (!d) continue;
      const a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d, c = 1 - a - b;
      if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) { const z = a * A[2] + b * B[2] + c * C[2]; if (best == null || z > best) best = z; } }
    return best; };
  for (let q = 0; q < agua.f.length; q += 7) { const P = agua.f[q].map(i => agua.v[i]), x = (P[0][0] + P[1][0] + P[2][0]) / 3, y = (P[0][1] + P[1][1] + P[2][1]) / 3, z = P[0][2]; n++;
    const zb = alturaFisica(x, y); if (zb != null && zb <= z + 0.005 && zb > z - 0.35) { ok++; hondo = Math.max(hondo, z - zb); } }
  assert.ok(n > 5 && ok / n > 0.9, `fondo físico bajo el agua en ${ok}/${n}`); assert.ok(hondo > 0.03, `el agua tiene hondura sobre el fondo físico: ${hondo.toFixed(3)} m`);
});
