// UX-08 (14/12): los interruptores #geo_<clave> de «Física del camino» se conectan por PHYSG.on(k) y no había ninguna
// prueba de su efecto. Se corren PHYSG, RELIEF.at y microAt REALES de src/app.js (con config/parametros_fisicos.json y una
// máscara fija) y se comprueba, para cada interruptor: prendido ⇒ su irregularidad aparece; apagado ⇒ su aporte es 0 y el
// resto no cambia. No se toca ningún valor: solo se lee el código y el archivo de parámetros.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
const PHYS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'parametros_fisicos.json'), 'utf8'));
const TPL = fs.readFileSync(path.join(ROOT, 'src', 'template.html'), 'utf8');

function bloque(ini) { // desde `ini` hasta la llave que cierra la primera llave abierta (saltea cadenas)
  const i = app.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini);
  let d = 0; for (let k = app.indexOf('{', i); k < app.length; k++) {
    const ch = app[k]; if (ch === "'" || ch === '"' || ch === '`') { for (k++; k < app.length && app[k] !== ch; k++) if (app[k] === '\\') k++; continue; }
    if (ch === '{') d++; else if (ch === '}' && !--d) return app.slice(i, k + 1);
  }
  throw new Error('sin cierre ' + ini);
}
const linea = ini => { const i = app.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); return app.slice(i, app.indexOf('\n', i)); };
const CODIGO = [linea('const GEO_DEF = '), bloque('function hashU('), bloque('function hashUm(') /* M8-C5: hashU/vn2 con memoria (RELIEF.at) */, linea('const vn2 = '), bloque('function vn2m('), bloque('function rngOf('),
  bloque('const PHYSG = {') + ';', bloque('const RELIEF = {') + ';', bloque('function microAt(')].join('\n');

// todos los interruptores geo_* del template; el valor de cada uno lo decide `prendidos`
const GEO = [...new Set([...TPL.matchAll(/id="geo_([a-z_]+)"/g)].map(m => m[1]))].sort();
function cargar(prendidos) {
  const document = { getElementById: id => id.startsWith('geo_') ? { type: 'checkbox', checked: prendidos.has(id.slice(4)) } : null };
  const RGMASK = { at: () => ({ tc: 0.78, trk: 1, ridge: 1, windrow: 1, loose: 1, coarse: 1, rocks: 0.5, bankH: 0.1, bank: 0, fp: null }), floorParam: () => 1 };
  const f = new Function('document', 'PHYS', 'RGMASK', '$', 'S', 'PHOTOMAT', 'CURVAS', 'RODADAS', 'geoMix_',
    CODIGO + '; const geoMix = geoMix_ || (() => GEO_DEF); return { PHYSG, RELIEF, microAt, GEO_DEF };');
  const M = f(document, PHYS, RGMASK, () => null, {}, { zones: [] }, { H: 0.1 }, undefined, null);
  Object.assign(M.RELIEF, { A: 1, W: 1, T: 1.4, SD: 3, total: 3000, SZ: null, POZOS: [] });
  return M;
}
// muestreo: 3 km, todo el ancho; tramo húmedo, en pendiente, en curva y en frenada para que cada irregularidad pueda aparecer
const C = { hum: 0.6, hollow: 0, K: 0.02, G: 0.12, BZ: 1, key: null }, HW = 3.5;
const PUNTOS = []; for (let d = 1; d < 3000; d += 0.37) for (const s of [-2.6, -1.4, -0.78, 0, 0.78, 1.4, 2.6]) PUNTOS.push([d, s]);
const perfil = M => Float64Array.from(PUNTOS, ([d, s]) => M.RELIEF.at(d, s, HW, C));
const RELIEVE = ['baches', 'baches_sueltos', 'cordones', 'curvas', 'deformaciones_locales', 'erosion', 'lomo_central', 'montoncitos', 'morros',
  'ondulacion_general', 'ondulacion_longitudinal', 'pozos_hondos', 'roderas', 'serrucho', 'serrucho_zonas', 'surcos_agua'];

test('UX-08: el template tiene los 19 interruptores geo_* y cada uno tiene su entrada en parametros_fisicos.json', () => {
  assert.equal(GEO.length, 19);
  const P = cargar(new Set());
  for (const k of GEO) assert.ok(Object.keys(P.PHYSG.ent(k)).length > 0, `geo_${k} sin entrada en el config`);
  for (const k of GEO) assert.equal(P.PHYSG.on(k), false, `geo_${k}: PHYSG.on lee la casilla`);
  assert.deepEqual([...RELIEVE, 'cunetas', 'taludes', 'terreno'].sort(), GEO);
});

test('UX-08: todos los interruptores de relieve apagados ⇒ la calzada queda sin irregularidades', () => {
  const z = perfil(cargar(new Set(GEO.filter(k => !RELIEVE.includes(k)))));
  assert.equal(Math.max(...z.map(Math.abs)), 0);
});

const TODOS = perfil(cargar(new Set(GEO)));
// HALLAZGO (14/12, al escribir este test): RELIEF.at hace `const zs = this.serr(d); if (zs > 0) …`, pero serr() devuelve un
// objeto { w, onda, amp } dentro de una zona (y 0 fuera): `objeto > 0` es false, así que las zonas de serrucho al azar NUNCA
// se aplicaron (desde 65063f3) y geo_serrucho_zonas no tiene efecto. Arreglarlo agrega serrucho a la malla física de todas
// las pistas: cambia el KN5 de las existentes ⇒ queda para decisión de Lucas. Se deja como todo con la expectativa.
const TODO = { serrucho_zonas: 'RELIEF.at compara el objeto de serr() con > 0: las zonas de serrucho nunca se aplican (decisión de Lucas: arreglarlo cambia el KN5)' };
for (const k of RELIEVE) test(`UX-08: geo_${k} prendido aporta relieve y apagado lo saca sin tocar lo demás`, { todo: TODO[k] }, () => {
  const solo = perfil(cargar(new Set([k])));
  const sin = perfil(cargar(new Set(GEO.filter(x => x !== k))));
  const maxSolo = Math.max(...solo.map(Math.abs));
  assert.ok(maxSolo > 1e-4, `geo_${k} prendido solo no cambia la calzada (máx. ${maxSolo})`);
  // apagarlo saca su aporte: lo que cambia entre «todos» y «todos menos k» tiene que estar donde k aporta
  let difFuera = 0, difDentro = 0;
  for (let i = 0; i < TODOS.length; i++) { const dlt = Math.abs(TODOS[i] - sin[i]); if (solo[i] === 0) difFuera = Math.max(difFuera, dlt); else difDentro = Math.max(difDentro, dlt); }
  assert.ok(difDentro > 1e-4, `apagar geo_${k} no cambia nada`);
  if (k !== 'roderas' /* lomo_central usa la profundidad de la rodera (rutD) aunque roderas esté apagada: no depende de su interruptor */)
    assert.ok(difFuera < 1e-12, `apagar geo_${k} cambia la calzada donde ${k} no aporta (${difFuera})`);
});

test('UX-08: geo_terreno apagado ⇒ sin microrrelieve del terreno; prendido ⇒ microrrelieve de hasta 1,3 × microrrelieve_m', () => {
  const on = cargar(new Set(['terreno'])), off = cargar(new Set());
  const xs = []; for (let x = 0; x < 400; x += 3.1) for (let y = 0; y < 60; y += 7.3) xs.push([x, y]);
  const zOn = xs.map(([x, y]) => on.microAt(x, y)), zOff = xs.map(([x, y]) => off.microAt(x, y));
  assert.ok(zOff.every(v => v === 0));
  const a = +PHYS.costados.terreno.microrrelieve_m;
  const mx = Math.max(...zOn.map(Math.abs)); assert.ok(mx > 0.1 * a && mx <= 1.3 * a + 1e-9, `máx. ${mx}`); // dos octavas: 0,7·a + 0,6·a
});

test('UX-08: geo_cunetas y geo_taludes apagados ⇒ intensidad 0 y talud nulo en lo que se le pasa al núcleo', () => {
  const on = cargar(new Set(['cunetas', 'taludes'])), off = cargar(new Set());
  assert.equal(on.PHYSG.k('cunetas'), 1); assert.equal(off.PHYSG.k('cunetas'), 0);
  assert.equal(on.PHYSG.on('taludes'), true); assert.equal(off.PHYSG.on('taludes'), false);
});
