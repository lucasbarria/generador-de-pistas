// M6 validación con KN5 reales de terceros: variantes de formato encontradas en pistas reales (Kunos y mods), reproducidas
// con fixtures SINTÉTICAS armadas en memoria (nunca se usan ni se copian los archivos reales: tienen copyright).
// Ver evidencias/m6/prueba_kn5_reales.md.
//  1) Kunos: mallas físicas 1ROAD/1GRASS/1WALL con KEY que NO están en el surfaces.ini de la pista (son las de
//     system/data/surfaces.ini de AC); puntos AC_* guardados como nodo base + malla hija con el mismo nombre.
//  2) Mod: mallas con más de 65 535 vértices en el KN5 original (índices de 16 bits).
//  3) Eje corto con geometría a kilómetros (terreno lejano de un mod): proyectar() era cuadrático en la distancia.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/kn5_lector.js');
const E = require('../src/kn5_escritor.js');
const I = require('../src/m6_importador.js');
const ED = require('../src/m6_edicion.js');
const X = require('../src/m6_exportar.js');
const EJE = require('../src/m6_eje.js');

const enc = new TextEncoder();
const iguales = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const I16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mat = nombre => ({ nombre, shader: 'ksPerPixel', blend: 0, alphaTest: 0, depth: 0, props: [{ nombre: 'ksDiffuse', a: 0.6, b: [0, 0], c: [0, 0, 0], d: [0, 0, 0, 0] }], maps: [] });
function grilla(x0, z0, ancho, largo, nx, nz) {
  const pos = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + ancho * i / nx, 0, z0 + largo * j / nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}
const malla = (nombre, material, g, extra) => Object.assign({ clase: 2, nombre, activo: 1, sombras: 1, visible: 1, transparente: 0, material, capa: 0, renderizable: 1, geometria: g, hijos: [] }, extra || {});
const punto = (nombre, x, z) => ({ clase: 1, nombre, activo: 1, matriz: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, z, 1], hijos: [malla(nombre, 0, grilla(-0.5, -0.5, 1, 1, 1, 1), { visible: 0 })] });

// pista estilo Kunos: v6, calzada visible + mallas físicas con KEY del sistema, surfaces.ini con solo dos KEY propias
function kunos() {
  const hijos = [
    malla('asph-visible', 0, grilla(-6, 0, 12, 300, 4, 60)),
    malla('1ROAD', 0, grilla(-6, 0, 12, 300, 4, 60), { visible: 0 }),
    malla('1TARMAC-DRIFT', 0, grilla(-6, 300, 12, 100, 4, 20), { visible: 0 }),
    malla('1KERB', 1, grilla(6, 0, 1, 300, 1, 60), { visible: 0 }),
    malla('06GRASS001', 1, grilla(7, 0, 30, 300, 6, 60), { visible: 0 }),
    malla('01WALL105', 1, grilla(40, 0, 1, 300, 1, 60), { visible: 0 }),
    punto('AC_START_0', 0, 10), punto('AC_PIT_0', 3, 20), punto('AC_HOTLAP_START_0', 0, 5), punto('AC_TIME_0_L', -6, 50), punto('AC_TIME_0_R', 6, 50),
  ];
  return E.escribir({ version: 6, extra: 0, texturas: [], materiales: [mat('asfalto'), mat('pasto')], raiz: { clase: 1, nombre: 'FBX: pista.FBX', activo: 1, matriz: I16.slice(), hijos } });
}
const SURF = '[SURFACE_0]\nKEY=TARMAC-DRIFT\nFRICTION=0.98\nDAMPING=0\nIS_VALID_TRACK=1\n\n[SURFACE_1]\nKEY=KERB\nFRICTION=0.93\nDAMPING=0\nIS_VALID_TRACK=1\n';

test('M6 real (variante Kunos): KEY del sistema de AC sin definir en surfaces.ini no bloquean; puntos AC base+malla sin duplicar', () => {
  const kn5 = kunos();
  const archivos = [{ ruta: 'pista.kn5', bytes: kn5 }, { ruta: 'data/surfaces.ini', bytes: enc.encode(SURF) }, { ruta: 'models.ini', bytes: enc.encode('[MODEL_0]\nFILE=pista.kn5\n') }];
  const r = I.importar({ archivos }); assert.ok(r.ok, JSON.stringify(r.error));
  const sup = Object.fromEntries(r.inventario.mallas.filter(m => m.superficie).map(m => [m.nombre, m.superficie]));
  assert.deepEqual(sup['1ROAD'], { numero: 1, key: 'ROAD', certeza: 'sistema AC' });
  assert.equal(sup['06GRASS001'].key, 'GRASS'); assert.equal(sup['06GRASS001'].certeza, 'sistema AC');
  assert.equal(sup['01WALL105'].key, 'WALL');
  assert.deepEqual(sup['1KERB'], { numero: 1, key: 'KERB', certeza: 'recuperado' });
  assert.equal(sup['1TARMAC-DRIFT'].key, 'TARMAC-DRIFT', 'KEY con guion');
  // sin surfaces.ini la KEY con guion también se infiere completa
  assert.equal(L.superficieDeNombre('1TARMAC-DRIFT').key, 'TARMAC-DRIFT');
  assert.equal(L.superficieDeNombre('4DITCH', ['ROAD']).certeza, 'sin KEY en surfaces.ini', 'una KEY que no es del sistema sigue sin resolverse');
  // informe: puntos AC por nombre único, y las KEY del sistema explicadas
  const ac = r.informe.componentes.find(c => /Puntos de AC/.test(c.componente));
  assert.match(ac.detalle, /^5: /); assert.equal((ac.detalle.match(/AC_START_0/g) || []).length, 1, ac.detalle);
  assert.match(r.informe.componentes.find(c => /Mallas físicas/.test(c.componente)).detalle, /ROAD, GRASS, WALL no están en el surfaces\.ini de la pista/);
  // exportar sin cambios: idéntico y sin bloqueantes (antes: «malla física 1ROAD sin KEY en surfaces.ini» bloqueaba)
  const ex = X.exportar(r.proyecto, r.modelo, { nombre: 'pista_m6', carpeta: archivos });
  assert.ok(ex.informe.ok, JSON.stringify(ex.informe.verificacion.bloqueantes));
  assert.ok(iguales(ex.archivos[0].bytes, kn5));
  // una superficie del sistema no se edita en el lugar (sus valores no vienen con la pista: no se inventan)
  assert.throws(() => ED.editarSuperficie(r.proyecto, 'GRASS', { FRICTION: 0.5 }), /por defecto de Assetto Corsa/);
  // una KEY nueva no puede chocar por prefijo con una del sistema (AC asocia por prefijo del nombre)
  assert.throws(() => ED.definirSuperficie(r.proyecto, 'KERB', {}, { key: 'ROADX' }), /por defecto de AC/);
  assert.ok(!/^(ROAD|GRASS|KERB|SAND|WALL)/.test(ED.keyLibre(r.proyecto, 'KERB').replace(/^M[A-Z]/, 'X')));
  // la malla física con KEY del sistema se puede pasar a una KEY propia (cambio de agarre)
  const c = ED.cambiarSuperficie(r.proyecto, ['/FBX: pista.FBX/06GRASS001'], 'KERB', { incluirDesconocidos: true });
  assert.deepEqual(c.cambios.map(x => [x.de, x.a, x.keyAntes]), [['06GRASS001', '6KERB', 'GRASS']]);
  const ex2 = X.exportar(r.proyecto, r.modelo, { nombre: 'pista_m6', carpeta: archivos });
  assert.ok(ex2.informe.ok, JSON.stringify(ex2.informe.verificacion.bloqueantes));
  assert.ok(L.leer(ex2.archivos[0].bytes).mallas.some(n => n.nombre === '6KERB'));
});

test('M6 real (variante mod): mallas de más de 65 535 vértices YA presentes en el original no bloquean la exportación', () => {
  // 280 × 250 = 71 001 vértices; los índices de 16 bits solo llegan a los primeros 65 536 (así vienen en el mod real)
  const g = grilla(-100, -100, 200, 200, 280, 250), nv = g.pos.length / 3; assert.ok(nv > 65535);
  const idx = []; for (let k = 0; k + 2 < g.idx.length; k += 3) if (g.idx[k] < 65536 && g.idx[k + 1] < 65536 && g.idx[k + 2] < 65536) idx.push(g.idx[k], g.idx[k + 1], g.idx[k + 2]);
  const kn5 = E.escribir({ version: 5, texturas: [], materiales: [mat('a'), mat('b')], raiz: { clase: 1, nombre: 'raiz', activo: 1, matriz: I16.slice(), hijos: [
    malla('terreno_grande', 0, { pos: g.pos, idx: new Uint16Array(idx) }), malla('cartel', 1, grilla(0, 0, 2, 1, 1, 1)) ] } }, { permitirInvalido: true });
  const r = I.importar({ archivos: [{ ruta: 'mod.kn5', bytes: kn5 }] }); assert.ok(r.ok);
  assert.ok(r.modelo.avisos.some(a => a.tipo === 'malla > 65535 vértices'));
  const ex = X.exportar(r.proyecto, r.modelo, { nombre: 'mod_m6' });
  assert.ok(ex.informe.ok, JSON.stringify(ex.informe.verificacion.bloqueantes));
  assert.ok(iguales(ex.archivos[0].bytes, kn5), 'sin cambios: idéntico');
  assert.ok(ex.informe.verificacion.avisos.some(a => /malla > 65535 vértices.*ya estaba en el KN5 original/.test(a)));
  // editar otro objeto sigue exportando
  ED.cambiarMaterial(r.proyecto, ['/raiz/cartel'], 'a', { incluirDesconocidos: true });
  const ex2 = X.exportar(r.proyecto, r.modelo, { nombre: 'mod_m6' }); assert.ok(ex2.informe.ok, JSON.stringify(ex2.informe.verificacion.bloqueantes));
  // pero un problema NUEVO sí bloquea: la verificación compara contra el original
  const v = X.verificar(ex2.archivos[0].bytes, { modelo: L.leer(E.escribir({ version: 5, texturas: [], materiales: [mat('a')], raiz: { clase: 1, nombre: 'raiz', activo: 1, matriz: I16.slice(), hijos: [] } })) });
  assert.ok(!v.ok && v.bloqueantes.some(b => /> 65535/.test(b)));
});

test('M6 real: proyectar sobre un eje corto puntos a kilómetros es exacto y rápido (terreno lejano de un mod)', () => {
  const pts = []; for (let i = 0; i <= 60; i++) pts.push([i * 4, 0, 30 * Math.sin(i / 9)]);
  const eje = EJE.crear(pts), lejos = [];
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 20000; k++) lejos.push([(rnd() - 0.5) * 9000, (rnd() - 0.5) * 9000]);
  const t0 = Date.now();
  const q = lejos.map(([x, z]) => EJE.proyectar(eje, x, z));
  const ms = Date.now() - t0;
  for (let k = 0; k < lejos.length; k += 97) {
    const [x, z] = lejos[k]; let bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2]; let t = ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz); t = Math.max(0, Math.min(1, t)); bd = Math.min(bd, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t)); }
    assert.ok(Math.abs(q[k].dist - bd) < 1e-9, `punto ${k}: ${q[k].dist} vs ${bd}`);
  }
  // antes: cada punto lejano recorría 64 anillos de celdas (~16 000 celdas) y después todo el eje; 20 000 puntos tardaban decenas de s
  assert.ok(ms < 3000, `${ms} ms para 20 000 proyecciones lejanas`);
  // puntos cercanos: mismo resultado que antes (orden de visita de celdas igual)
  const c = EJE.proyectar(eje, 100, 3); assert.ok(c.dist < 40 && c.s > 80 && c.s < 140);
});

test('M6 real (memoria): el ZIP de descarga se arma por partes sin copiar el KN5 (una copia menos de la pista)', () => {
  const R = require('../src/m6_rallyproject.js');
  const kn5 = new Uint8Array(300000).map((_, i) => i & 255), ini = enc.encode('[MODEL_0]\nFILE=x.kn5\n');
  const ent = [{ ruta: 'x/x.kn5', bytes: kn5 }, { ruta: 'x/models.ini', bytes: ini }];
  const partes = R.zipPartes(ent);
  assert.ok(partes.includes(kn5), 'los bytes del KN5 van como la misma vista, sin copia');
  const unido = Buffer.concat(partes.map(p => Buffer.from(p.buffer, p.byteOffset, p.length)));
  assert.ok(iguales(unido, R.zipEscribir(ent)), 'mismo ZIP que zipEscribir');
  const z = R.zipLeer(new Uint8Array(unido)); assert.ok(iguales(z.get('x/x.kn5'), kn5) && iguales(z.get('x/models.ini'), ini));
});
