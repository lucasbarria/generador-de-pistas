// GEO-06 · compatibilidad (Fase 3). Las ediciones puntuales pasaron de muestrearse cada 2 m (estaciones del eje) a la
// malla física de 0,5 m. Eso cambia la colisión de pistas YA guardadas (hasta 7 cm, el lomo de 0,50 m pasa de 0,452 a 0,50 m
// y se corre 1 m, el guardaganado pasa de un pozo de 5 m a uno de 3 m). Decisión: los proyectos guardados sin el campo
// `ediciones: 2` conservan el muestreo viejo (migrarEdits marca sus ediciones con muestreo: 'estaciones'); lo nuevo va fino.
// Los hashes de referencia son de la malla de la calzada construida con el código ANTERIOR a GEO-06 (core.js y editFns
// de 0e1fd76, padre de 7158da0) sobre los mismos fixtures: tests/fixtures/geo06_*_viejo.pista.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();

const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const grab = start => { const i = app.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); let d = 0, j = app.indexOf('{', i);
  for (; j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) break; } return app.slice(i, j + 1); };
const consts = [/const SALTO_KMAX = [\d.]+;/, /const SALTO_FORMAS = \[[^\]]*\];/, /const ED_OFFSET = new Set\(\[[^\]]*\]\);/].map(r => app.match(r)[0]).join('\n');
const fuente = [consts, grab('function saltoGeo(e)'), grab('function saltoAt(e, g, x)'), grab('function raiseSection('), grab('function rasEase('), grab('function rasanteAt('), grab('function editFns('), grab('function migrarEdits(ed, edicionesV)')].join('\n');
const logs = [];
const appDe = edits => new Function('S', 'Core', 'log', fuente + '\nreturn { editFns, migrarEdits };')({ edits, base: { h0: 0 } }, Core, m => logs.push(m));
const migrar = (edits, v) => appDe([]).migrarEdits(edits, v);
const fns = edits => appDe(edits).editFns({ width: 7 }, 400, false);
const fixture = k => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `geo06_${k}_viejo.pista.json`), 'utf8'));

const ruta = f => { const e = E.construir({ id: 'x', tipo: 'recta', params: { largo: 400 } }); return Core.buildRoute({ ...e.args, offsetAt: f.offsetAt, offsetBreaks: f.offsetBreaks, offsetFinoAt: f.offsetFinoAt, levelApply: f.levelApply || null }); };
const hashCalzada = r => { const h = crypto.createHash('sha256'); for (const m of r.meshes) { if (!m.road) continue; h.update(m.name + m.mat);
  for (const v of m.v) h.update(v.map(x => Math.round(x * 1000)).join(',')); for (const f of m.f) h.update(f.join(',')); } return h.digest('hex').slice(0, 16); };
const perfil = r => { const P = new Map(); for (const m of r.meshes) { if (!m.road || m.pielBarro) continue; for (const v of m.v) if (Math.abs(v[1]) < 0.02) P.set(v[0].toFixed(3), v[2] - 100); }
  return [...P].map(([x, z]) => [+x, z]).sort((a, b) => a[0] - b[0]); };

// malla de la calzada con el código de antes de GEO-06 (0e1fd76) para cada fixture
const ANTES = { guardaganado: '1759375c92931008', bache: '8ef2e853da7526b3', lomo: '6df800d3b4c215c6', salto: 'f8ead7657d43b6bf' };

test('GEO-06 compat: un proyecto guardado antes de GEO-06 se construye IGUAL que antes (misma malla de la calzada)', () => {
  for (const k of Object.keys(ANTES)) {
    const st = fixture(k); assert.equal(st.ediciones, undefined, `${k}: el fixture tiene que ser de antes de GEO-06`);
    const ed = migrar(st.edits, st.ediciones);
    assert.equal(ed[0].muestreo, 'estaciones', `${k}: la edición vieja queda marcada`);
    assert.equal(st.edits[0].muestreo, undefined, `${k}: migrarEdits no modifica el proyecto que recibe`);
    const r = ruta(fns(ed));
    assert.equal(hashCalzada(r), ANTES[k], `${k}: la calzada cambió respecto de la versión anterior a GEO-06`);
    assert.equal(V.validar(r, null).rajasBorde, 0, `${k}: costura calzada/costado`);
  }
  assert.ok(logs.some(m => /conservan el muestreo anterior/.test(m)), 'avisa en el registro que se conservó el muestreo viejo');
});

test('GEO-06 compat: sin la compatibilidad el mismo proyecto SÍ cambiaría (la prueba de arriba mide algo)', () => {
  for (const k of Object.keys(ANTES)) assert.notEqual(hashCalzada(ruta(fns(fixture(k).edits))), ANTES[k], `${k}: sin marca debería ir a la malla fina`);
  // lomo de 0,50 m: antes quedaba en 0,452 m (sobre la estación de 200 m); fino, 0,50 m en su centro (201 m)
  const viejo = perfil(ruta(fns(migrar(fixture('lomo').edits)))), fino = perfil(ruta(fns(fixture('lomo').edits)));
  const max = P => P.reduce((a, p) => (p[1] > a[1] ? p : a), [0, -1]);
  assert.ok(Math.abs(max(viejo)[1] - 0.452) < 0.002 && Math.abs(max(viejo)[0] - 200) < 0.01, JSON.stringify(max(viejo)));
  assert.ok(Math.abs(max(fino)[1] - 0.5) < 0.002 && Math.abs(max(fino)[0] - 201) < 0.01, JSON.stringify(max(fino)));
});

test('GEO-06 compat: en un proyecto viejo, lo que se agrega después va a la malla fina y lo viejo queda como estaba', () => {
  const viejo = migrar(fixture('guardaganado').edits); // guardaganado viejo en 201,3 m
  const nuevo = { kind: 'pothole', d: 300.77, h: 0.3, len: 6 }; // bache agregado ahora (sin marca)
  const f = fns([...viejo, nuevo]), P = perfil(ruta(f));
  assert.ok(typeof f.offsetFinoAt === 'function', 'con ediciones viejas se pasa offsetFinoAt');
  assert.ok(f.offsetBreaks.every(b => b > 290), 'el guardaganado viejo no agrega filas en sus quiebres');
  const prof = Math.min(...P.filter(p => p[0] > 290 && p[0] < 310).map(p => p[1]));
  assert.ok(Math.abs(prof + 0.3) < 0.01, `bache nuevo con su profundidad real (fino): ${prof}`);
  // el guardaganado viejo: mismo perfil que solo
  const solo = perfil(ruta(fns(migrar(fixture('guardaganado').edits)))).filter(p => p[0] > 190 && p[0] < 212);
  const junto = P.filter(p => p[0] > 190 && p[0] < 212);
  assert.deepEqual(junto.map(p => [p[0], +p[1].toFixed(5)]), solo.map(p => [p[0], +p[1].toFixed(5)]));
});

test('GEO-06 compat: proyectos guardados con `ediciones: 2` (y proyectos nuevos) no se marcan', () => {
  const st = { ...fixture('salto'), ediciones: 2 };
  const ed = migrar(st.edits, st.ediciones);
  assert.equal(ed[0].muestreo, undefined);
  assert.equal(fns(ed).offsetFinoAt, undefined, 'sin ediciones viejas no hace falta offsetFinoAt: todo fino');
  // tramos (raise de más de 1 m) y otros tipos no se tocan: no pasan por offsetAt
  const otros = migrar([{ kind: 'raise', d0: 10, d1: 90, h: 1, h1: 1, lv: 2 }, { kind: 'surface', d0: 0, d1: 50, key: 'GRAVEL' }, { kind: 'raise', d0: 120, d1: 120, h: 1, r: 30 }]);
  assert.deepEqual(otros.map(e => e.muestreo), [undefined, undefined, 'estaciones']);
});

test('GEO-06 compat: el proyecto marcado pasa la validación de proyectos y conserva la marca al volver a guardarse', () => {
  const bloque = (code, a, b) => code.slice(code.indexOf(a), code.indexOf(b));
  const PV = new Function(bloque(app, '// <proyecto_valida>', '// </proyecto_valida>') + '\nreturn ProyectoValida;')();
  const st = fixture('salto'), ed = migrar(st.edits, st.ediciones);
  const guardado = JSON.parse(JSON.stringify({ ...st, schema: 2, ediciones: 2, edits: ed }));
  const v = PV.validar(guardado);
  assert.ok(v.ok, JSON.stringify(v.errores));
  const otraVez = migrar(v.proyecto.edits, v.proyecto.ediciones);
  assert.equal(otraVez[0].muestreo, 'estaciones', 'al recargar sigue con el muestreo viejo');
  assert.equal(hashCalzada(ruta(fns(otraVez))), ANTES.salto);
});
