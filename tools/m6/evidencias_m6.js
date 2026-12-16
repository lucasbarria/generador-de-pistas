// M6: genera las evidencias livianas de evidencias/m6/ (inventarios, informes de recuperabilidad, clasificación,
// prueba fundamental y métricas de tiempo/memoria). Uso: node --expose-gc tools/m6/evidencias_m6.js
// Todo sale de las fixtures propias (tests/fixtures/m6) y de una pista sintética armada en memoria. Sin Parque Nacional.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'src/kn5_lector.js'));
const C = require(path.join(ROOT, 'src/m6_clasificador.js'));
const I = require(path.join(ROOT, 'src/m6_importador.js'));
const ED = require(path.join(ROOT, 'src/m6_edicion.js'));
const X = require(path.join(ROOT, 'src/m6_exportar.js'));
const R = require(path.join(ROOT, 'src/m6_rallyproject.js'));
const { pistaSintetica } = require('./pista_sintetica.js');

const FX = path.join(ROOT, 'tests/fixtures/m6'), OUT = path.join(ROOT, 'evidencias/m6');
fs.mkdirSync(OUT, { recursive: true });
const escribir = (f, o) => { fs.writeFileSync(path.join(OUT, f), JSON.stringify(o, null, 1) + '\n'); console.log('  ' + f); };
const leerFx = f => new Uint8Array(fs.readFileSync(path.join(FX, f)));
function carpetaF10() {
  const d = path.join(FX, 'f10_proyecto'), out = [];
  const walk = r => { for (const f of fs.readdirSync(path.join(d, r))) { const rr = r ? r + '/' + f : f, a = path.join(d, rr); if (fs.statSync(a).isDirectory()) walk(rr); else out.push({ ruta: rr, bytes: new Uint8Array(fs.readFileSync(a)) }); } };
  walk(''); out.push({ ruta: 'f10_proyecto.kn5', bytes: leerFx('f09_geometria_compleja.kn5') }); return out;
}
const fecha = new Date().toISOString().slice(0, 10);
const nota = 'Validación ESTÁTICA (lectura, verificación JS y tools/kn5_preflight.py). Nada de esto se probó dentro de Assetto Corsa.';

// 1) inventario + recuperabilidad por fixture
const fixtures = ['f01_simple', 'f02_carretera_terreno', 'f03_multimaterial_v6', 'f04_texturas_externas', 'f05_objetos_vegetacion', 'f06_nombres_genericos', 'f07_recursos_faltantes', 'f09_geometria_compleja'];
const resumen = [];
for (const f of fixtures.concat(['f10_proyecto'])) {
  let archivos;
  if (f === 'f10_proyecto') archivos = carpetaF10();
  else { archivos = [{ ruta: f + '.kn5', bytes: leerFx(f + '.kn5') }]; if (f === 'f04_texturas_externas') for (const t of fs.readdirSync(path.join(FX, 'f04_externas'))) archivos.push({ ruta: 'f04_externas/' + t, bytes: new Uint8Array(fs.readFileSync(path.join(FX, 'f04_externas', t))) }); }
  const r = I.importar({ archivos });
  if (!r.ok) { escribir(`recuperabilidad_${f}.json`, { fixture: f, fecha, ok: false, error: r.error, informe: r.informe }); resumen.push({ fixture: f, ok: false, error: r.error.codigo }); continue; }
  const pr = r.proyecto;
  escribir(`inventario_${f}.json`, { fixture: f, fecha, modo: pr.origen.modo, conteos: pr.inventario.conteos, eje: pr.eje ? { fuente: pr.eje.fuente, longitud: +pr.eje.longitud.toFixed(2), ancho: pr.eje.ancho != null ? +(+pr.eje.ancho).toFixed(2) : null, confianza: pr.eje.confianza } : null, sectores: pr.sectores, texturas: pr.texturas, materiales: pr.materiales.map(m => ({ nombre: m.nombre, shader: m.shader, mapas: m.mapas.map(x => x.textura) })),
    objetos: pr.objetos.map(o => ({ id: o.id, clase: o.clase, material: o.material, vertices: o.vertices, categoria: o.categoria, confianza: o.confianza, motivos: o.motivos.slice(0, 3), sector: o.sector, superficie: o.superficie })) });
  escribir(`recuperabilidad_${f}.json`, Object.assign({ fixture: f, fecha, nota }, pr.recuperabilidad));
  resumen.push({ fixture: f, ok: true, modo: pr.origen.modo, niveles: pr.recuperabilidad.resumen, clasificacion: pr.clasificacion && pr.clasificacion.resumen });
}
// f08 (corrupto): derivado como en los tests
const f08 = leerFx('f02_carretera_terreno.kn5').slice(0, 700), r08 = I.importar({ archivos: [{ ruta: 'f08_corrupto.kn5', bytes: f08 }] });
escribir('recuperabilidad_f08_corrupto.json', { fixture: 'f08 (f02 truncado a 700 bytes)', fecha, ok: r08.ok, error: r08.error, informe: r08.informe });
resumen.push({ fixture: 'f08_corrupto', ok: r08.ok, error: r08.error && r08.error.codigo });

// 2) clasificación: acierto con nombres y con nombres ofuscados
const verdadGen = n => /^\d+VERGE/.test(n) ? 'banquina' : /^\d+(DITCH|SOFT)/.test(n) ? 'cuneta' : /^\d+(ROAD|GRAVEL)/.test(n) ? 'calzada' : /^\d+GRASS/.test(n) ? 'terreno_cercano' : /^SIDEVIS_.*DWALL/.test(n) ? 'talud' : /^STONES_/.test(n) ? 'piedra' : null;
const verdad = (M, f) => { const v = {}; for (const n of M.mallas) { let c = verdadGen(n.nombre); if (f.startsWith('f05')) c = /ROAD/.test(n.nombre) ? 'calzada' : /TREE/.test(n.nombre) ? 'arbol' : /ROCK/.test(n.nombre) ? 'piedra' : 'auxiliar'; if (f.startsWith('f06')) c = { '/Scene Root/Object001': 'calzada', '/Scene Root/polySurface12': 'terreno_cercano', '/Scene Root/mesh_0007': 'terreno_cercano' }[n.id] || 'desconocido'; if (c) v[n.id] = c; } return v; };
const ofuscar = M => { M.mallas.forEach((n, i) => { n.nombre = 'Object' + String(i).padStart(3, '0'); }); M.materiales.forEach((m, i) => { m.nombre = 'Material.' + String(i).padStart(3, '0'); m.maps.forEach(p => { p.textura = `t${i}_${p.nombre}.dds`; }); }); };
const clas = [];
for (const [f, ofu] of [['f02_carretera_terreno', 0], ['f05_objetos_vegetacion', 0], ['f06_nombres_genericos', 0], ['f09_geometria_compleja', 0], ['f02_carretera_terreno', 1], ['f09_geometria_compleja', 1]]) {
  const M = L.leer(leerFx(f + '.kn5')), v = verdad(M, f), nombres = new Map(M.mallas.map(n => [n.id, n.nombre])); if (ofu) ofuscar(M);
  const r = C.clasificar(M), m = C.medir(r, v);
  clas.push({ fixture: f, nombres: ofu ? 'ofuscados (mallas, materiales y texturas)' : 'originales', total: m.total, aciertos: m.aciertos, desconocidos: m.desconocidos, errores: m.errores, acierto: +m.acierto.toFixed(3), eje: r.eje ? { via: r.eje.via, ancho: +r.eje.ancho.toFixed(2), longitud: +r.eje.longitud.toFixed(1) } : null, ms: r.ms, detalle: m.detalle.map(d => Object.assign(d, { nombreOriginal: nombres.get(d.id) })) });
}
escribir('clasificacion_metricas.json', { fecha, verdad: 'f02/f09: nombres físicos y prefijos del generador (<n>ROAD/GRAVEL=calzada, VERGE=banquina, DITCH/SOFT=cuneta, GRASS=terreno_cercano, SIDEVIS_*DWALL=talud, STONES_=piedra); f05/f06: por construcción de la fixture', resultados: clas });

// 3) prueba fundamental en los dos modos
const fundamental = [];
for (const modo of ['B', 'A']) {
  const kn5 = leerFx('f09_geometria_compleja.kn5'), archivos = modo === 'A' ? carpetaF10() : [{ ruta: 'f09_geometria_compleja.kn5', bytes: kn5 }];
  const t0 = Date.now(), r = I.importar({ archivos }), pr = r.proyecto, M = r.modelo;
  const op = { tipo: 'elevar', d0: 60, d1: 90, transicion: 10, dy: 0.5 }, pv = ED.previsualizarGeometria(pr, M, op); ED.aplicarGeometria(pr, M, op);
  const ex = X.exportar(pr, M, { nombre: `f09_m6_${modo}`, carpeta: archivos });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm6ev_')), zip = path.join(dir, 'p.zip'); fs.writeFileSync(zip, R.zipEscribir(ex.archivos));
  let pf; try { pf = execFileSync('python3', [path.join(ROOT, 'tools/kn5_preflight.py'), zip], { encoding: 'utf8' }); } catch (e) { pf = String(e.stdout || e.message); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const rp = R.guardar(pr, { kn5, carpeta: archivos.filter(a => !a.ruta.endsWith('.kn5')) }), ab = R.abrir(rp, { disponibles: archivos });
  const ex2 = X.exportar(ab.proyecto, ab.modelo, { nombre: `f09_m6_${modo}`, carpeta: ab.carpeta });
  const identico = ex.archivos.every((a, i) => Buffer.compare(Buffer.from(a.bytes), Buffer.from(ex2.archivos[i].bytes)) === 0);
  fundamental.push({ modo, operacion: op, afectados: pv.afectados.map(a => ({ id: a.id, categoria: a.categoria, verticesMovidos: a.verticesMovidos, desplazamientoMax: a.desplazamientoMax })), avisos: pv.avisos, excluidos: pv.excluidos.length,
    exportados: ex.archivos.map(a => ({ ruta: a.ruta, bytes: a.bytes.length })), verificacion: { ok: ex.informe.verificacion.ok, identicos: ex.informe.verificacion.identicos, modificados: ex.informe.verificacion.modificados, bloqueantes: ex.informe.verificacion.bloqueantes },
    avisosExportacion: ex.informe.avisos, preflight: pf.trim().split('\n').slice(-2), rallyproject: { bytes: rp.length, faltanAlAbrir: ab.faltan, reexportIdentico: identico }, ms: Date.now() - t0 });
}
escribir('prueba_fundamental.json', { fecha, nota, resultados: fundamental });

// 4) rendimiento: pistas sintéticas
const rend = [];
for (const largo of [2000, 5000, 10000]) {
  global.gc && global.gc();
  const { bytes } = pistaSintetica(largo), h0 = process.memoryUsage().heapUsed, t0 = Date.now();
  const r = I.importar({ archivos: [{ ruta: 's.kn5', bytes }] }), t1 = Date.now(), hImp = process.memoryUsage().heapUsed;
  const a = ED.aplicarGeometria(r.proyecto, r.modelo, { tipo: 'elevar', d0: largo / 2, d1: largo / 2 + 80, transicion: 10, dy: 0.4 }), t2 = Date.now();
  const e = X.exportar(r.proyecto, r.modelo, { nombre: 's2' }), t3 = Date.now();
  const rp = R.guardar(r.proyecto, { kn5: bytes }), t4 = Date.now();
  const res = {}; for (const o of r.proyecto.objetos) res[o.categoria] = (res[o.categoria] || 0) + 1;
  rend.push({ largo_m: largo, kn5_MB: +(bytes.length / 1048576).toFixed(2), objetos: r.proyecto.objetos.length, vertices: r.proyecto.inventario.conteos.vertices, clasificacion: res, ms: { importar_y_clasificar: t1 - t0, editar_zona: t2 - t1, exportar_y_verificar: t3 - t2, guardar_rallyproject: t4 - t3 }, heap_MB_tras_importar: +((hImp - h0) / 1048576).toFixed(1), afectados: a.afectados.length, exportOk: e.informe.ok, proyectoJson_KB: +(JSON.stringify(r.proyecto).length / 1024).toFixed(0), rallyproject_KB_sin_kn5: +(rp.length / 1024).toFixed(0) });
}
escribir('rendimiento.json', { fecha, entorno: `${os.cpus()[0].model} ×${os.cpus().length}, Node ${process.version}, ${(os.totalmem() / 1073741824).toFixed(0)} GB`, nota: 'pista sintética (tools/m6/pista_sintetica.js): bloques de 100 m con calzada, banquinas, cunetas y terreno, árboles cada 50 m; se arma en memoria y no se guarda', resultados: rend });
escribir('resumen.json', { fecha, nota, fixtures: resumen });
