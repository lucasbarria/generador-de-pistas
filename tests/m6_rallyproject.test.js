// M6-E: formato .rallyproject — guardar, cerrar, abrir en otra «instalación», seguir editando, reexportar; integridad,
// versiones, dependencias, recursos no redistribuibles y seguridad (path traversal, límites, ZIP dañado).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const P = require('../src/m6_proyecto.js');
const I = require('../src/m6_importador.js');
const ED = require('../src/m6_edicion.js');
const X = require('../src/m6_exportar.js');
const R = require('../src/m6_rallyproject.js');
const L = require('../src/kn5_lector.js');

const FX = path.join(__dirname, 'fixtures', 'm6');
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
const iguales = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const enc = new TextEncoder();
function carpetaF10() {
  const d = path.join(FX, 'f10_proyecto'), out = [];
  const walk = r => { for (const f of fs.readdirSync(path.join(d, r))) { const rr = r ? r + '/' + f : f, a = path.join(d, rr); if (fs.statSync(a).isDirectory()) walk(rr); else out.push({ ruta: rr, bytes: new Uint8Array(fs.readFileSync(a)) }); } };
  walk(''); out.push({ ruta: 'f10_proyecto.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }); return out;
}
function proyectoEditado() {
  const arch = carpetaF10(), r = I.importar({ archivos: arch }), pr = r.proyecto, M = r.modelo;
  ED.aplicarGeometria(pr, M, { tipo: 'peralte', d0: 100, d1: 130, transicion: 15, grados: 5 });
  ED.editarSuperficie(pr, 'ROAD', { FRICTION: 0.7 }, { ids: ['/f09_geometria_compleja/10004ROAD'] });
  ED.agregarTextura(pr, 'barro_m6.dds', L.textura(M, 0).slice());
  ED.cambiarTextura(pr, ['/f09_geometria_compleja/10002ROAD'], 'txDiffuse', 'barro_m6.dds');
  return { arch, pr, M, kn5: arch.find(a => a.ruta.endsWith('.kn5')).bytes };
}
const entradasZip = u8 => R.zipLeer(u8);

test('M6 .rallyproject: sin autorización NO incluye el KN5 ni archivos de la pista; abre con ellos aportados y reexporta idéntico', () => {
  const { arch, pr, M, kn5 } = proyectoEditado();
  const ex = X.exportar(pr, M, { nombre: 'f10_v2', carpeta: arch }); assert.ok(ex.informe.ok);
  const rp = R.guardar(pr, { kn5, carpeta: arch.filter(a => !a.ruta.endsWith('.kn5')) });
  assert.ok(iguales(rp, R.guardar(pr, { kn5, carpeta: arch.filter(a => !a.ruta.endsWith('.kn5')) })), 'guardar es determinista');
  const z = entradasZip(rp), man = JSON.parse(Buffer.from(z.get('manifest.json')).toString());
  assert.ok(![...z.keys()].some(k => k.startsWith('originales/')), 'nada de la pista original sin autorización');
  assert.ok(man.excluidos.some(e => e.ruta === 'f10_proyecto.kn5') && man.excluidos.some(e => e.ruta === 'data/surfaces.ini'));
  assert.ok(!Buffer.from(z.get('proyecto.json')).toString().includes('[SURFACE_0]'), 'el texto de surfaces.ini no viaja sin autorización');
  assert.equal([...z.keys()].filter(k => k.startsWith('recursos/')).length, 1, 'la textura agregada viaja una vez, por hash');
  assert.ok(rp.length < 80000, `${rp.length} B: no duplica recursos pesados`);
  // otra «instalación»: sin nada aportado → abre, pero dice qué falta y no deja exportar
  const sin = R.abrir(rp);
  assert.equal(sin.puedeExportar, false); assert.ok(sin.faltan.some(f => f.tipo === 'kn5' && /Aportá el KN5/.test(f.motivo)));
  assert.equal(new Set(sin.faltan.map(f => f.ruta + f.sha256)).size, sin.faltan.length, 'faltantes sin repetir');
  // con los archivos aportados (reconocidos por hash, aunque tengan otro nombre)
  const disp = arch.map(a => ({ ruta: 'otra_carpeta/' + a.ruta.replace(/\//g, '_'), bytes: a.bytes }));
  const ab = R.abrir(rp, { disponibles: disp });
  assert.ok(ab.puedeExportar, JSON.stringify(ab.faltan)); assert.equal(ab.proyecto.historial.entradas.length, pr.historial.entradas.length);
  assert.equal(ab.proyecto.superficies.texto, pr.superficies.texto, 'surfaces.ini restaurado desde el aportado');
  const ex2 = X.exportar(ab.proyecto, ab.modelo, { nombre: 'f10_v2', carpeta: ab.carpeta });
  ex.archivos.forEach((a, i) => assert.ok(iguales(a.bytes, ex2.archivos[i].bytes), `${a.ruta} reexportado distinto`));
  // seguir editando y deshacer después de reabrir
  P.deshacer(ab.proyecto); P.rehacer(ab.proyecto);
  ED.aplicarGeometria(ab.proyecto, ab.modelo, { tipo: 'elevar', d0: 10, d1: 30, transicion: 5, dy: 0.2 });
  assert.ok(X.exportar(ab.proyecto, ab.modelo, { nombre: 'f10_v3', carpeta: ab.carpeta }).informe.ok);
});

test('M6 .rallyproject: con autorización explícita incluye KN5 y archivos (Lua marcado desactivado) y abre sin aportar nada', () => {
  const { arch, pr, M, kn5 } = proyectoEditado();
  const rp = R.guardar(pr, { kn5, carpeta: arch.filter(a => !a.ruta.endsWith('.kn5')), autorizarRedistribucion: true });
  const z = entradasZip(rp), man = JSON.parse(Buffer.from(z.get('manifest.json')).toString());
  assert.ok(z.has(`originales/kn5/${pr.origen.kn5[0].sha256}.kn5`)); assert.equal(man.excluidos.length, 0);
  assert.equal(man.entradas.find(e => /script\.lua$/.test(e.ruta)).lua, 'desactivado');
  const ab = R.abrir(rp); assert.ok(ab.puedeExportar); assert.equal(ab.faltan.length, 0);
  const a = X.exportar(pr, M, { nombre: 'x1', carpeta: arch }), b = X.exportar(ab.proyecto, ab.modelo, { nombre: 'x1', carpeta: ab.carpeta });
  a.archivos.forEach((f, i) => assert.ok(iguales(f.bytes, b.archivos[i].bytes)));
  // autorización parcial: solo el KN5
  const parcial = entradasZip(R.guardar(pr, { kn5, carpeta: arch.filter(a => !a.ruta.endsWith('.kn5')), autorizarRedistribucion: ['f10_proyecto.kn5'] }));
  assert.ok([...parcial.keys()].some(k => k.startsWith('originales/kn5/')) && ![...parcial.keys()].some(k => k.startsWith('originales/carpeta/')));
});

test('M6 .rallyproject seguridad: path traversal, integridad, versiones, límites y ZIP dañado → error claro', () => {
  const { pr, kn5 } = proyectoEditado();
  const rp = R.guardar(pr, { kn5 }), z = entradasZip(rp);
  const rearmar = (cambiar) => { const e = [...z.entries()].map(([ruta, bytes]) => ({ ruta, bytes })); cambiar(e); return R.zipEscribir(e); };
  // path traversal y rutas absolutas dentro del ZIP: se rechaza el archivo completo
  for (const malo of ['../fuera.txt', '/etc/passwd', 'C:/Windows/x.dll', 'a/../../b', 'recursos\\..\\..\\x', 'x\u0000y']) {
    assert.throws(() => R.abrir(rearmar(e => e.push({ ruta: malo, bytes: enc.encode('x') }))), e => e.codigo === 'RUTA', malo);
  }
  // integridad: proyecto.json alterado (con CRC recalculado) → sha256 distinto
  assert.throws(() => R.abrir(rearmar(e => { const p = e.find(x => x.ruta === 'proyecto.json'); p.bytes = enc.encode(Buffer.from(p.bytes).toString().replace('"modo":"A"', '"modo":"B"')); })), /modificada o está dañada/);
  // bytes cambiados sin recalcular CRC → CRC distinto
  const roto = rp.slice(); const i = Buffer.from(roto).indexOf('"formato"'); roto[i + 3] ^= 1;
  assert.throws(() => R.abrir(roto), e => ['INTEGRIDAD', 'FORMATO'].includes(e.codigo));
  // versiones
  const conManifiesto = f => rearmar(e => { const m = e.find(x => x.ruta === 'manifest.json'); const j = JSON.parse(Buffer.from(m.bytes).toString()); f(j); m.bytes = enc.encode(JSON.stringify(j)); });
  assert.throws(() => R.abrir(conManifiesto(j => { j.versionMayor = 2; j.version = '2.0'; })), /más nuevo/);
  const menor = R.abrir(conManifiesto(j => { j.versionMenor = 7; j.version = '1.7'; }), { disponibles: [{ bytes: kn5 }] }); assert.ok(menor.avisos.some(a => /más nuevo/.test(a)));
  assert.throws(() => R.abrir(conManifiesto(j => { j.formato = 'otro'; })), /No es un .rallyproject/);
  assert.throws(() => R.abrir(rearmar(e => { e.splice(e.findIndex(x => x.ruta === 'proyecto.json'), 1); })), /Falta «proyecto.json»/);
  // proyecto de una versión futura
  assert.throws(() => R.abrir(rearmar(e => { const p = e.find(x => x.ruta === 'proyecto.json'); const j = JSON.parse(Buffer.from(p.bytes).toString()); j.version = 9; p.bytes = enc.encode(JSON.stringify(j)); const m = e.find(x => x.ruta === 'manifest.json'), mj = JSON.parse(Buffer.from(m.bytes).toString()); mj.entradas.find(x => x.ruta === 'proyecto.json').sha256 = P.sha256(p.bytes); m.bytes = enc.encode(JSON.stringify(mj)); })), /versión más nueva/);
  // entradas no declaradas: se ignoran con aviso
  const extra = R.abrir(rearmar(e => e.push({ ruta: 'notas/leeme.txt', bytes: enc.encode('hola') })), { disponibles: [{ bytes: kn5 }] }); assert.ok(extra.avisos.some(a => /no está en el manifiesto/.test(a)));
  // KN5 aportado que no es el del proyecto: no se acepta (se reconoce por sha256, no por el nombre)
  const otro = R.abrir(rp, { disponibles: [{ ruta: 'f10_proyecto.kn5', bytes: leerFx('f01_simple.kn5') }] });
  assert.equal(otro.puedeExportar, false); assert.ok(otro.faltan.some(f => f.tipo === 'kn5'));
  // límites: demasiadas entradas, entrada gigante declarada, no ZIP, ZIP cortado
  assert.throws(() => R.abrir(rp, { limites: { maxEntradas: 2 } }), e => e.codigo === 'LIMITE');
  assert.throws(() => R.abrir(rp, { limites: { maxEntrada: 100 } }), e => e.codigo === 'LIMITE');
  assert.throws(() => R.abrir(enc.encode('no soy un zip')), e => e.codigo === 'ZIP');
  assert.throws(() => R.abrir(rp.slice(0, rp.length - 30)), e => e.codigo === 'ZIP');
  let semilla = 12345; const azar = () => (semilla = (Math.imul(semilla, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let k = 0; k < 300; k++) { const m = rp.slice(); const p = Math.floor(azar() * m.length); m[p] ^= 1 + Math.floor(azar() * 255); try { R.abrir(m, { disponibles: [{ bytes: kn5 }] }); } catch (e) { assert.ok(e instanceof R.RallyError, `mutación en el byte ${p}: ${e.name} ${e.message}`); } }
  // DEFLATE: solo si quien abre aporta un descompresor
  const def = (() => { const datos = enc.encode('{"a":1}'), comp = zlib.deflateRawSync(datos), zz = R.zipEscribir([{ ruta: 'x.json', bytes: comp }]); const dv = new DataView(zz.buffer); dv.setUint16(8, 8, true); dv.setUint32(14, require('../src/exportkit.js').crc32(datos), true); dv.setUint32(22, datos.length, true); const c = zz.length - 22 - 46 - 6; dv.setUint16(c + 10, 8, true); dv.setUint32(c + 16, require('../src/exportkit.js').crc32(datos), true); dv.setUint32(c + 24, datos.length, true); return zz; })();
  assert.throws(() => R.zipLeer(def), /DEFLATE/);
  assert.equal(Buffer.from(R.zipLeer(def, { inflarRaw: u => new Uint8Array(zlib.inflateRawSync(u)) }).get('x.json')).toString(), '{"a":1}');
});
