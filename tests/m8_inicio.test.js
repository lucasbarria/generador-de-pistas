// M8-B: lógica de la pantalla inicial (src/inicio_m8.js): solo tres decisiones, mapeo km/piso/nieve → controles de siempre (N8),
// validación de km (F8), progreso por etapas con los mensajes reales del registro (F9), lugar guardado sin Parque Nacional.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const I = require('../src/inicio_m8.js');
const T = require('../src/trazado_auto.js');
const TPL = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
const idsTemplate = new Set([...TPL.matchAll(/id="([^"]+)"/g)].map(m => m[1]));

test('M8-B F7: la pantalla pide solo km, piso y nieve; todo tiene valor por defecto (ninguna decisión extra obligatoria)', () => {
  assert.deepStrictEqual(I.DECISIONES, ['km', 'piso', 'nieve']);
  const m = I.mapearInicio({}); // sin tocar nada: 5 km, ripio, sin nieve
  assert.strictEqual(m.km, I.KM_DEFECTO); assert.strictEqual(m.piso, 'ripio'); assert.strictEqual(m.nieve, false);
  assert.deepStrictEqual(I.PISOS.map(p => p.nombre), ['Asfalto', 'Ripio', 'Tierra', 'Barro', 'Nieve', 'Hielo']);
  for (const P of I.PISOS) assert.ok(!Object.keys(P).some(k => /mu|fric|agarre/i.test(k)), 'el selector no lleva coeficientes');
});

test('M8-B N8: cada combinación piso × nieve fija EXACTAMENTE el mismo conjunto de controles, todos existentes en template.html', () => {
  let claves = null;
  for (const P of I.PISOS) for (const nieve of [false, true]) { const m = I.mapearInicio({ km: 5, piso: P.id, nieve });
    const k = Object.keys(m.controles).sort(); if (!claves) claves = k; assert.deepStrictEqual(k, claves, `${P.id}/${nieve}`);
    for (const id of k) assert.ok(idsTemplate.has(id), 'no existe el control #' + id);
    // el valor de #surface existe como opción del select
    assert.ok(new RegExp(`<select id="surface">[\\s\\S]*?<option value="${m.controles.surface}"`).test(TPL), 'sin opción ' + m.controles.surface); }
});

test('M8-B N8: piso → superficie base y clave de física (las de SURF, sin valores nuevos)', () => {
  const esperado = { asfalto: ['asphalt', 'ROAD'], ripio: ['gravel', 'GRAVEL'], tierra: ['tierra', 'CLAY'], barro: ['barro', 'MUD'], nieve: ['nieve', 'SNOW'], hielo: ['hielo', 'ICE'] };
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  for (const [id, [sup, clave]] of Object.entries(esperado)) { const m = I.mapearInicio({ km: 3, piso: id });
    assert.strictEqual(m.controles.surface, sup); assert.strictEqual(m.clave, clave);
    assert.ok(new RegExp(`\\n  ${clave}:\\s+\\{ name:`).test(app), 'SURF sin ' + clave); }
  const a = I.mapearInicio({ km: 3, piso: 'asfalto' }).controles; assert.strictEqual(a.pisoPreset, 'generico'); assert.strictEqual(a.traffic, '0.6'); assert.strictEqual(a.sup_on, false);
  const r = I.mapearInicio({ km: 3, piso: 'ripio' }).controles; assert.strictEqual(r.pisoPreset, 'auto'); assert.strictEqual(r.traffic, '1');
});

test('M8-B N8: la nieve es independiente del piso (paisaje sí, calzada solo con piso Nieve)', () => {
  for (const P of I.PISOS) { const con = I.mapearInicio({ km: 2, piso: P.id, nieve: true }).controles, sin = I.mapearInicio({ km: 2, piso: P.id, nieve: false }).controles;
    assert.strictEqual(con.snow, true); assert.strictEqual(con.snowAlt, '0'); assert.strictEqual(con.snowRoad, P.id === 'nieve');
    assert.strictEqual(sin.snow, false); assert.strictEqual(sin.snowRoad, false);
    assert.strictEqual(con.surface, sin.surface, 'la nieve no cambia el piso'); }
  // Hielo sin nieve y Asfalto con nieve son válidos
  assert.doesNotThrow(() => I.mapearInicio({ km: 2, piso: 'hielo', nieve: false })); assert.doesNotThrow(() => I.mapearInicio({ km: 2, piso: 'asfalto', nieve: true }));
});

test('M8-B N8: M7 en «actual» (extensión, señalización, cronómetros apagados); superficies dinámicas solo de la familia del piso', () => {
  for (const P of I.PISOS) { const c = I.mapearInicio({ km: 2, piso: P.id }).controles;
    assert.strictEqual(c.m7ext, 'actual'); assert.strictEqual(c.m7sen, 'actual'); assert.strictEqual(c.m7cronoOn, false); assert.strictEqual(c.rallyZones, true); assert.strictEqual(c.perfilPeso, 'auto');
    const on = I.SUP_FAMILIAS.filter(f => c[f]); assert.deepStrictEqual(on, P.sup ? [P.sup] : []); assert.strictEqual(c.sup_on, !!P.sup); }
});

test('M8-B F8: validación de km (0, −1, 61, «abc» → error; 60 y 10,5 → bien); perfil liviano arriba de 10 km', () => {
  for (const v of [0, -1, 61, 'abc']) { assert.strictEqual(I.validarKm(v).ok, false); assert.throws(() => I.mapearInicio({ km: v })); }
  assert.strictEqual(I.validarKm(60).ok, true); assert.strictEqual(I.validarKm('10,5').km, 10.5);
  assert.strictEqual(I.mapearInicio({ km: 10 }).perfilLiviano, false); assert.strictEqual(I.mapearInicio({ km: 20 }).perfilLiviano, true);
  assert.throws(() => I.mapearInicio({ piso: 'lava' }), /Piso desconocido/);
});

test('M8-B F9: los mensajes REALES de una generación (registro de 3 km de M8-A) llevan las 12 etapas a «lista», en el orden del pipeline', { skip: fs.existsSync(path.join(__dirname, '..', 'evidencias', 'm8', 'antes', 'bench_corto_3km.json')) ? false : 'falta el registro de M8-A (sin versionar)' }, () => {
  const B = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'evidencias', 'm8', 'antes', 'bench_corto_3km.json'), 'utf8'));
  let t = 0; const P = I.crearProgreso(() => t), orden = [];
  P.etapa(1);
  for (const [ms, msg] of B.generar.etapas) { t = Math.max(t, ms + 100); const n = P.mensaje(msg); if (n && orden[orden.length - 1] !== n) orden.push(n); }
  P.terminar(true); const st = P.estado();
  assert.ok(st.etapas.every(e => e.estado === 'lista' || e.estado === 'aviso'), JSON.stringify(st.etapas.map(e => [e.n, e.estado])));
  assert.ok(st.etapas.filter(e => !e.incluidaEn).every(e => e.ms >= 0));
  // el orden es el real (no 1..12): la textura del camino (5) va antes del terreno (4) y la validación (12) al final
  assert.strictEqual(orden[orden.length - 1], 12); assert.ok(orden.indexOf(5) < orden.indexOf(4)); assert.ok(orden.indexOf(2) < orden.indexOf(3));
  // tiempo medido: la textura del camino (~102 s en ese registro) es la etapa más larga
  const mx = st.etapas.reduce((a, e) => e.ms > a.ms ? e : a); assert.strictEqual(mx.n, 5);
});

test('M8-B F9: progreso — una sola etapa en curso, se reabre si vuelve, error marca la siguiente pendiente, sub «k de n»', () => {
  let t = 0; const P = I.crearProgreso(() => t);
  P.etapa(2); t = 50; P.mensaje('Construyendo el camino…'); P.sub('Construyendo el camino…');
  let s = P.estado(); assert.strictEqual(s.actual, 3); assert.strictEqual(s.etapas[1].estado, 'lista'); assert.strictEqual(s.etapas[1].ms, 50); assert.strictEqual(s.etapas[2].sub, 'Construyendo el camino…');
  P.sub('Textura del camino: tramo 3 de 39'); s = P.estado(); assert.strictEqual(s.actual, 5, 'el avance «k de n» también ubica la etapa'); assert.strictEqual(s.etapas[4].sub, 'Textura del camino: tramo 3 de 39');
  assert.strictEqual(s.etapas.filter(e => e.estado === 'en curso').length, 1);
  P.mensaje('Costados: banda 12'); P.mensaje('Mensaje que no es de ninguna etapa'); assert.strictEqual(P.estado().actual, 6);
  P.mensaje('Cunetas: 3.11 km de camino con cuneta'); P.mensaje('Algo falló', 'err'); assert.match(P.estado().etapas[5].aviso, /falló/);
  P.terminar(false, 'sin memoria'); s = P.estado();
  assert.strictEqual(s.etapas[5].estado, 'aviso'); const e = s.etapas.find(x => x.estado === 'error'); assert.ok(e); assert.strictEqual(e.error, 'sin memoria');
  assert.strictEqual(I.etapaDeMensaje('Chequeo automático: caras degeneradas 0'), 12); assert.strictEqual(I.etapaDeMensaje('Plantando vegetación…'), 7);
  assert.strictEqual(I.etapaDeMensaje('Terreno: 41 sectores pintados con materiales internos'), 8); assert.strictEqual(I.etapaDeMensaje('Camino: 1,686,951 vértices. Generando terreno…'), 4);
});

test('M8-B: lugar guardado — se usa el último, nunca uno del Parque Nacional', () => {
  const mem = new Map(), alm = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, v) };
  assert.strictEqual(I.lugarGuardado(alm), null);
  assert.strictEqual(I.guardarLugar(alm, -54.83, -68.4), false); assert.strictEqual(I.lugarGuardado(alm), null);
  assert.strictEqual(I.guardarLugar(alm, -53.7, -67.9), true); assert.deepStrictEqual(I.lugarGuardado(alm), [-53.7, -67.9]);
  mem.set(I.LUGAR_KEY, JSON.stringify([-54.83, -68.4])); assert.strictEqual(I.lugarGuardado(alm), null, 'uno viejo en el parque se ignora');
  mem.set(I.LUGAR_KEY, '{basura'); assert.strictEqual(I.lugarGuardado(alm), null);
});

test('M8-B: el proyecto nuevo es un recorrido de puntos libres con los controles del mapeo y sin ediciones', () => {
  const m = I.mapearInicio({ km: 5, piso: 'barro', nieve: true }), tz = T.trazadoAutomatico({ km: 5, semilla: 8 });
  const P = I.proyectoNuevo(m, tz, { density: '1', surface: 'auto', snow: false });
  assert.strictEqual(P.mode, 'route'); assert.deepStrictEqual(P.pick.path, tz.path); assert.deepStrictEqual(P.edits, []);
  assert.strictEqual(P.inputs.surface, 'barro'); assert.strictEqual(P.inputs.snow, true); assert.strictEqual(P.inputs.snowRoad, false); assert.strictEqual(P.inputs.density, '1');
  assert.match(P.inputs.tname, /^Tramo 5 km barro con nieve$/); assert.strictEqual(P.m8_inicio.semilla, 8);
});
