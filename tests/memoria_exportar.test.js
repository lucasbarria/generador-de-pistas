// FASE3 §10 (15/12/2026): memoria de EXPORTAR (Lucas: la exportación de 20 km dejó la pestaña colgada con 5,3 GB de heap; la de
// 8 km llegó a 4,3–4,6 GB contra un tope de 4,4 GB). EXPORTKIT.memoriaExportar estima el pico antes de exportar y avisa si no entra;
// cortePorMemoria / vigiaMemoria con fase 'exportar' cortan durante la exportación con la etapa en el mensaje (mismo criterio que generar).
const test = require('node:test');
const assert = require('node:assert/strict');
const { memoriaExportar, cortePorMemoria, vigiaMemoria, memoriaGenerar, MEM_EXP } = require('../src/exportkit.js');

test('memoriaExportar: estima el pico con lo ya usado + lo que agrega exportar por km, y avisa si no entra', () => {
  const lim = 4396;
  const ok = memoriaExportar({ km: 1, limiteMB: lim, usadoMB: 800 });
  assert.equal(ok.nivel, 'ok'); assert.equal(ok.estimadoMB, Math.round(800 + MEM_EXP.baseMB + MEM_EXP.mbPorKm)); assert.equal(ok.texto, '');
  // más largo o más memoria ya usada → aviso; el texto dice cuánto necesita, cuánto hay y qué hacer
  const av = memoriaExportar({ km: 20, limiteMB: lim, usadoMB: 3500 });
  assert.equal(av.nivel, 'aviso'); assert.match(av.texto, /20 km/); assert.match(av.texto, /GB/); assert.match(av.texto, /dividí el tramo/);
  assert.ok(memoriaExportar({ km: 2, limiteMB: lim, usadoMB: 4000 }).nivel === 'aviso', 'con la pestaña ya casi llena avisa aunque el tramo sea corto');
  assert.ok(memoriaExportar({ km: 8, limiteMB: lim, usadoMB: 900 }).estimadoMB > memoriaExportar({ km: 2, limiteMB: lim, usadoMB: 900 }).estimadoMB);
  for (const lim2 of [undefined, 0, NaN]) assert.equal(memoriaExportar({ km: 50, limiteMB: lim2, usadoMB: 1e9 }).nivel, 'sin_dato', 'sin performance.memory no avisa');
});

test('corte por memoria al EXPORTAR: texto propio con la etapa; generar no cambia', () => {
  const m = { km: 8, limiteMB: 4396, usadoMB: 0.95 * 4396 };
  const e = cortePorMemoria({ ...m, fase: 'exportar' }, 'KN5: mallas');
  assert.ok(e && e.memCorte); assert.equal(e.etapa, 'KN5: mallas');
  assert.match(e.message, /se cortó la exportación/); assert.match(e.message, /etapa: KN5: mallas/); assert.match(e.message, /dividilo en dos/);
  const g = cortePorMemoria(m, 'vegetación'); assert.match(g.message, /se cortó la generación/); assert.equal(g.message, memoriaGenerar(m).texto + ' (etapa: vegetación)');
  // vigía: 92 % sostenido 1,5 s o 97 % enseguida, también con fase exportar
  const v = vigiaMemoria(), alto = { ...m, fase: 'exportar', usadoMB: 0.93 * 4396 };
  assert.equal(v(alto, 'RBR: texturas', 0), null); assert.equal(v(alto, 'RBR: texturas', 1000), null);
  const c = v(alto, 'RBR: texturas', 1600); assert.ok(c && /exportación/.test(c.message) && /RBR: texturas/.test(c.message));
  assert.ok(vigiaMemoria()({ ...m, fase: 'exportar', usadoMB: 0.98 * 4396 }, 'ZIP: escribir', 0), 'al 97 % corta enseguida');
  assert.equal(vigiaMemoria()({ ...m, fase: 'exportar', usadoMB: 0.5 * 4396 }, 'ZIP', 0), null);
});
