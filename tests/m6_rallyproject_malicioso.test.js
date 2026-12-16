// M6 seguridad: .rallyproject armado por un tercero (el sha256 del manifiesto se puede recalcular, así que la
// integridad no alcanza). Contaminación de prototipo por el historial, campos con tipos inválidos o categorías
// desconocidas y objetos sin origen: siempre RallyError con mensaje, nunca TypeError ni Object.prototype tocado.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I = require('../src/m6_importador.js');
const C = require('../src/m6_clasificador.js');
const R = require('../src/m6_rallyproject.js');
const P = require('../src/m6_proyecto.js');
const ED = require('../src/m6_edicion.js');

const KN5 = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'm6', 'f09_geometria_compleja.kn5')));
const enc = new TextEncoder(), dec = new TextDecoder();
function base() {
  const r = I.importar({ archivos: [{ ruta: 'f09.kn5', bytes: KN5 }] });
  ED.cambiarCategoria(r.proyecto, [r.proyecto.objetos[0].id], 'auxiliar');
  return r.proyecto;
}
// guarda, deja que `mut` cambie proyecto.json y rearma el ZIP con el sha256 recalculado (como haría un atacante)
function malicioso(mut) {
  const z = R.zipLeer(R.guardar(base(), { kn5: KN5, autorizarRedistribucion: true }));
  const pj = JSON.parse(dec.decode(z.get('proyecto.json'))); mut(pj);
  const pb = enc.encode(JSON.stringify(pj)), man = JSON.parse(dec.decode(z.get('manifest.json')));
  const e = man.entradas.find(x => x.ruta === 'proyecto.json'); e.sha256 = P.sha256(pb); e.bytes = pb.length;
  const ent = [{ ruta: 'manifest.json', bytes: enc.encode(JSON.stringify(man)) }];
  for (const [k, v] of z) if (k !== 'manifest.json') ent.push({ ruta: k, bytes: k === 'proyecto.json' ? pb : v });
  return R.zipEscribir(ent);
}
const limpio = () => { for (const k of ['contaminado', 'x', 'polucion']) assert.equal(({})[k], undefined, `Object.prototype.${k} quedó definido`); };

test('M6 .rallyproject malicioso: rutas __proto__/constructor/prototype en el historial se rechazan al abrir; el prototipo queda limpio', () => {
  const rutas = [['__proto__', 'contaminado'], ['constructor', 'prototype', 'polucion'], ['objetos', 0, '__proto__', 'x'], ['prototype', 'x'], [{ id: 'a', extra: 1 }, 'x'], [], 'texto', [{ id: 'a' }]];
  for (const ruta of rutas) {
    for (const donde of ['entrada nueva', 'cambio existente']) {
      const b = malicioso(pj => {
        if (donde === 'entrada nueva') { pj.historial.entradas.push({ n: 99, op: 'x', descripcion: 'x', cambios: [{ ruta, antes: null, despues: 'SI' }] }); }
        else pj.historial.entradas[0].cambios.push({ ruta, antes: 'SI', despues: 'SI' });
      });
      assert.throws(() => R.abrir(b, {}), e => e instanceof R.RallyError && /ruta inválida o peligrosa/.test(e.message), JSON.stringify(ruta));
      limpio();
    }
  }
  // un proyecto válido: abrir, deshacer, rehacer (como Ctrl+Z / Ctrl+Y en la interfaz) no toca el prototipo
  const ab = R.abrir(malicioso(() => {}), {});
  assert.ok(P.puedeDeshacer(ab.proyecto)); P.deshacer(ab.proyecto); P.rehacer(ab.proyecto); limpio();
  // y las funciones de bajo nivel también se niegan (defensa en profundidad)
  const pr = base();
  assert.throws(() => P.ponerRuta(pr, ['__proto__', 'contaminado'], 'SI'), /Ruta inválida/);
  assert.throws(() => P.ponerRuta(pr, ['objetos', 0, 'constructor', 'prototype', 'x'], 1), /Ruta inválida/);
  assert.throws(() => P.leerRuta(pr, ['__proto__']), /Ruta inválida/);
  assert.throws(() => P.transaccion(pr, 'x', {}, 'x', set => set(['__proto__', 'contaminado'], 'SI')), /Ruta inválida/);
  // una entrada de historial inyectada en memoria (sin pasar por abrir) tampoco contamina al rehacer
  pr.historial.entradas.push({ n: 1, op: 'x', descripcion: 'x', cambios: [{ ruta: ['__proto__', 'contaminado'], antes: null, despues: 'SI' }] });
  assert.throws(() => P.rehacer(pr), /Ruta inválida/); limpio();
});

test('M6 .rallyproject malicioso: tipos inválidos, categorías desconocidas y objetos sin origen dan RallyError (no TypeError)', () => {
  const casos = {
    'objeto sin origen': pj => { delete pj.objetos[0].origen; },
    'origen sin índice': pj => { pj.objetos[0].origen = { id: 'x' }; },
    'objeto sin overrides': pj => { delete pj.objetos[1].overrides; },
    'geometria no lista': pj => { pj.objetos[1].overrides.geometria = 'x'; },
    'categoría desconocida': pj => { pj.objetos[0].categoria = '<img src=x onerror=alert(1)>'; },
    'categoría de Object.prototype': pj => { pj.objetos[0].categoria = 'toString'; },
    'sector no texto': pj => { pj.objetos[0].sector = { html: '<b>' }; },
    'sectores sin id': pj => { pj.sectores[0] = { d0: 0, d1: 1 }; },
    'sector con d0 texto': pj => { pj.sectores[0].d0 = '<b>'; },
    'resumen con HTML': pj => { pj.recuperabilidad.resumen = { recuperado: '<img src=x onerror=alert(1)>' }; },
    'resumen con nivel inventado': pj => { pj.recuperabilidad.resumen = { '<b>': 1 }; },
    'componente con nivel inventado': pj => { pj.recuperabilidad.componentes[0].nivel = 'x'; },
    'confianza texto': pj => { pj.objetos[0].confianza = '<b>'; },
    'motivos no texto': pj => { pj.objetos[0].motivos = [{}]; },
    'tramo raro': pj => { pj.objetos.find(o => o.tramo).tramo = { s0: 'a' }; },
    'entrada sin cambios': pj => { pj.historial.entradas[0].cambios = null; },
  };
  for (const [n, mut] of Object.entries(casos)) {
    let err = null; try { R.abrir(malicioso(mut), {}); } catch (e) { err = e; }
    assert.ok(err instanceof R.RallyError, `${n}: ${err && err.name} ${err && err.message}`);
    assert.match(err.message, /^proyecto\.json: /, n);
  }
  limpio();
});

test('M6: las listas de categorías y niveles que valida el proyecto son las del clasificador y del importador', () => {
  assert.deepEqual(P.CATEGORIAS, C.CATEGORIAS);
  assert.deepEqual(P.NIVELES, I.NIVELES);
});
