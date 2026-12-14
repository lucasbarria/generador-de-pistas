// REN-05 (14/12/2026, Lucas: «al intentar hacer una pista de más de 5 km se queda freezado»).
// 1) Core.buildRouteAsync arma EXACTAMENTE lo mismo que Core.buildRoute (mallas y todos los arreglos del resultado) y, mientras
//    arma, suelta el hilo: un temporizador alcanza a correr y onYield avisa el progreso.
// 2) EXPORTKIT.memoriaGenerar: estimación de memoria de generar + exportar contra el tope de la pestaña (aviso antes de generar,
//    corte con mensaje claro entre etapas). Ver docs/auditorias/FASE3_RENDIMIENTO_ESCALABILIDAD.md §6.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();
const { memoriaGenerar, MEM_GEN } = require('../src/exportkit.js');

const firma = r => { const h = crypto.createHash('sha256'), rep = (k, v) => typeof v === 'function' ? 'fn' : v instanceof Map ? [...v] : v;
  h.update(JSON.stringify(r.meshes, rep)); for (const k of Object.keys(r).sort()) if (k !== 'meshes') h.update(k + JSON.stringify(r[k], rep)); return h.digest('hex'); };
const franjas = (d, s, hw) => Math.abs(s) < hw * 0.3 ? 'T' : Math.abs(s) > hw * 0.8 ? 'L' : 'N';

for (const id of ['horquilla_R8', 'cambio_piso', 'barro_ripio', 'salto']) for (const conFranjas of [false, true]) {
  test(`buildRouteAsync = buildRoute (${id}${conFranjas ? ', franjas físicas' : ''}) y suelta el hilo`, async () => {
    const e = E.escenarios().find(x => x.id === id), args = () => ({ ...e.args, ...(conFranjas ? { bandClass: franjas } : {}) });
    const sinc = Core.buildRoute(args());
    let avisos = 0, ticks = 0; const etapas = new Set(), iv = setInterval(() => ticks++, 0);
    let asinc; try { asinc = await Core.buildRouteAsync(args(), et => { avisos++; etapas.add(et); }, 0); } finally { clearInterval(iv); }
    assert.ok(sinc.meshes.length > 5, 'el escenario arma mallas');
    assert.equal(firma(asinc), firma(sinc), 'el resultado asincrónico difiere del sincrónico');
    assert.ok(avisos >= 8, `pocas pausas (${avisos})`); assert.ok(ticks > 0, 'ningún temporizador corrió mientras armaba');
    for (const et of ['eje', 'tramos', 'cordón', 'huellas', 'cierre']) assert.ok(etapas.has(et), 'falta la etapa ' + et);
    if (conFranjas) assert.ok(etapas.has('franjas'), 'con franjas físicas también cede dentro del tramo');
  });
}

test('buildRouteAsync con el umbral por defecto (40 ms) da el mismo resultado', async () => {
  const e = E.escenarios().find(x => x.id === 'zigzag_20');
  assert.equal(firma(await Core.buildRouteAsync(e.args)), firma(Core.buildRoute(e.args)));
});

test('memoriaGenerar: ok, aviso y corte según el largo y lo usado', () => {
  const lim = 4096;
  const ok = memoriaGenerar({ km: 1, limiteMB: lim });
  assert.equal(ok.nivel, 'ok'); assert.equal(ok.estimadoMB, MEM_GEN.baseMB + MEM_GEN.mbPorKm); assert.equal(ok.texto, '');
  const kmMax = ok.kmMax; assert.ok(kmMax > 1 && kmMax < 60, 'km máximos razonables: ' + kmMax);
  assert.equal(memoriaGenerar({ km: kmMax, limiteMB: lim }).nivel, 'ok', 'justo en el máximo no avisa');
  const av = memoriaGenerar({ km: kmMax + 1, limiteMB: lim });
  assert.equal(av.nivel, 'aviso'); assert.match(av.texto, /km/); assert.match(av.texto, /GB/); assert.match(av.texto, /dividilo/);
  assert.ok(av.texto.includes(String(kmMax).replace('.', ',')), 'el aviso dice cuántos km entran');
  // el corte depende de lo USADO, no del largo
  assert.equal(memoriaGenerar({ km: 1, limiteMB: lim, usadoMB: 0.9 * lim }).nivel, 'ok');
  const co = memoriaGenerar({ km: 1, limiteMB: lim, usadoMB: 0.95 * lim });
  assert.equal(co.nivel, 'corte'); assert.match(co.texto, /sin memoria/); assert.match(co.texto, /se cortó/);
  // un tope más chico deja menos km
  assert.ok(memoriaGenerar({ km: 1, limiteMB: 2048 }).kmMax < kmMax);
});

test('memoriaGenerar: sin dato del navegador (Firefox/Safari) no avisa ni corta', () => {
  for (const lim of [undefined, 0, NaN, null]) {
    const r = memoriaGenerar({ km: 50, limiteMB: lim, usadoMB: 1e9 });
    assert.equal(r.nivel, 'sin_dato'); assert.equal(r.texto, ''); assert.equal(r.kmMax, null);
  }
  assert.equal(memoriaGenerar().nivel, 'sin_dato');
  assert.equal(memoriaGenerar({ km: -3, limiteMB: 4096 }).estimadoMB, MEM_GEN.baseMB, 'largo negativo = 0');
});
