// ---------- M6-B1: asistente de importación (sin UI) ----------
// Módulo puro (navegador: window.M6IMPORTADOR; Node: require). Usa KN5LECTOR, M6PROYECTO, M6EJE y M6CLASIFICADOR.
//
// importar({ archivos, opciones }) → { ok, proyecto, modelo, carpeta, inventario, informe, clasificacion } | { ok: false, error, informe }
//   archivos: [{ ruta, bytes?: Uint8Array, texto?: string }] — ruta relativa a la carpeta elegida (o solo el .kn5).
//   Modo A: hay un .pista.json del generador → se recuperan sus parámetros. Modo B: cualquier otro caso (nunca se
//   exige el proyecto original). Los dos modos arman el MISMO proyecto intermedio (m6_proyecto.js).
// Seguridad: los archivos son NO confiables: límites del lector, rutas seguras (analizarCarpeta), JSON con tope de
// tamaño, Lua y ext_config solo como texto (nunca se ejecutan), errores con código y mensaje comprensible.
(function (G) {
  'use strict';
  const req = n => (typeof require === 'function' ? require(n) : null);
  const L = G.KN5LECTOR || req('./kn5_lector.js'), P = G.M6PROYECTO || req('./m6_proyecto.js');
  const EJE = G.M6EJE || req('./m6_eje.js'), C = G.M6CLASIFICADOR || req('./m6_clasificador.js');
  const LIM = Object.freeze({ maxJsonProyecto: 64 * 1048576, maxTextoIni: 4 * 1048576, maxArchivos: 20000 });
  const NIVELES = ['recuperado', 'reconstruido', 'inferido', 'manual', 'no_recuperable'];
  const dec = new TextDecoder('utf-8');

  function texto(e) {
    if (e.texto != null) return String(e.texto);
    if (e.bytes && e.bytes.length <= LIM.maxTextoIni) return dec.decode(e.bytes);
    return null;
  }
  const baseNombre = r => String(r).split('/').pop();

  // eje de un proyecto del generador en coordenadas locales (metros, X este / Y norte) → AC (x, ?, −y)
  function ejeDeProyecto(j) {
    const pl = (j && j.m6_fixture && Array.isArray(j.m6_fixture.polilinea_local_m) && j.m6_fixture.polilinea_local_m) || (j && Array.isArray(j.eje_local_m) && j.eje_local_m) || null;
    if (!pl || pl.length < 2 || pl.length > 1e6 || !pl.every(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))) return null;
    return EJE.crear(pl.map(p => [+p[0], p.length > 2 && Number.isFinite(+p[2]) ? +p[2] : 0, -(+p[1])]), { fuente: 'proyecto' });
  }

  function* importarPasos(params) {
    const p = params || {}, o = p.opciones || {}, t0 = Date.now(), archivos = p.archivos || [];
    const reloj = o.reloj || (() => new Date().toISOString());
    if (archivos.length > LIM.maxArchivos) return fallo('LIMITE', `Demasiados archivos (${archivos.length}).`);
    // 1) carpeta y modo
    const entradas = archivos.map(e => ({ ruta: e.ruta, bytes: e.bytes ? e.bytes.length : (e.tam || null), texto: /\.(ini|json)$/i.test(String(e.ruta)) ? texto(e) : undefined }));
    const carpeta = L.analizarCarpeta(entradas);
    const porRuta = new Map(); for (const e of archivos) { const r = L.rutaSegura(e.ruta); if (r) porRuta.set(r, e); }
    const elegido = o.kn5Principal ? L.rutaSegura(o.kn5Principal) : carpeta.principal;
    if (!elegido || !porRuta.get(elegido) || !porRuta.get(elegido).bytes) return fallo('SIN_KN5', 'No se encontró el archivo .kn5 de la pista. Elegí el .kn5 (y, si la tenés, la carpeta de la pista).', carpeta);
    const kn5 = porRuta.get(elegido).bytes;
    // 2) lectura segura
    let M;
    try { M = L.leer(kn5, { limites: o.limites, signal: o.signal }); } catch (e) {
      if (e && e.name === 'KN5Error') return fallo(e.codigo, `El KN5 «${baseNombre(elegido)}» no se puede importar: ${e.message}`, carpeta);
      throw e;
    }
    // 3) superficies (surfaces.ini de la carpeta, si hay)
    const surf = carpeta.surfaces.slice().sort((a, b) => (/^data\//i.test(b.ruta) ? 1 : 0) - (/^data\//i.test(a.ruta) ? 1 : 0))[0];
    const surfTexto = surf ? texto(porRuta.get(surf.ruta)) : null;
    const inventario = L.inventario(M, { surfaces: surfTexto });
    // 4) modo A: proyecto del generador
    let proyGen = null, ejeProy = null; const avisos = carpeta.avisos.slice();
    const pj = carpeta.proyecto.find(x => x.delGenerador);
    if (pj) {
      const t = texto(porRuta.get(pj.ruta) || {});
      if (t != null && t.length <= LIM.maxJsonProyecto) {
        try {
          const j = JSON.parse(t);
          proyGen = { ruta: pj.ruta, schema: j.schema || null, v: j.v || null, mode: j.mode || null, inputs: j.inputs && typeof j.inputs === 'object' ? j.inputs : null, claves: Object.keys(j).slice(0, 200) };
          ejeProy = ejeDeProyecto(j);
          if (!ejeProy) avisos.push('El proyecto del generador no trae el eje en coordenadas locales: el eje se reconstruye desde el KN5 (inferido). La interfaz puede regenerarlo con el generador desde el proyecto.');
        } catch (e) { avisos.push(`${pj.ruta}: JSON ilegible (${e.message}); se importa como solo KN5.`); }
      } else avisos.push(`${pj.ruta}: demasiado grande o ilegible; se importa como solo KN5.`);
    }
    const modo = proyGen ? 'A' : 'B';
    // 5) eje del proyecto con alturas de la calzada
    if (ejeProy) {
      const pts = [];
      for (const n of M.mallas) if (/^\d+(ROAD|GRAVEL|ASPH|TARMAC|DIRT)/.test(n.nombre) && n.indicesValidos) { yield { fase: 'eje del proyecto' }; const g = L.mallaGeometria(M, n), w = []; for (let i = 0; i < n.nv; i++) w.push(...L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2])); EJE.muestrearSuperficie(w, g.idx, 2, pts, 200000); }
      if (pts.length) { EJE.completarAlturas(ejeProy, pts); EJE.secciones(ejeProy, pts, (+(proyGen.inputs && proyGen.inputs.width) || 7) / 2 + 1); }
      ejeProy.confianza = 1; ejeProy.motivos = ['polilínea del proyecto del generador; alturas tomadas de la calzada del KN5'];
      if (proyGen.inputs && +proyGen.inputs.width > 0) ejeProy.ancho = +proyGen.inputs.width;
    }
    // 6) clasificación (y eje reconstruido si no vino del proyecto)
    const clasificacion = o.clasificar === false ? null : yield* C.clasificarPasos(M, { eje: ejeProy, inventario, usarNombres: o.usarNombres, manual: o.manual, reglasPistasAC: o.reglasPistasAC });
    const eje = ejeProy || (clasificacion && clasificacion.eje) || null;
    // 7) proyecto intermedio
    const texturasEstado = L.resolverTexturas(inventario, carpeta);
    const proyecto = P.crear({
      modo, motivoModo: proyGen ? carpeta.motivoModo : (pj ? 'El proyecto del generador no se pudo leer: se reconstruye desde el KN5.' : carpeta.motivoModo),
      kn5: [{ ruta: elegido, sha256: P.sha256(kn5), bytes: kn5.length, principal: true }], carpeta, inventario,
      superficies: { origen: surfTexto ? surf.ruta : null, texto: surfTexto, lista: surfTexto ? L.leerSurfaces(surfTexto).map(s => ({ seccion: s.seccion, key: s.key, claves: s.claves })) : [] },
      proyectoGenerador: proyGen, nombrePista: baseNombre(elegido).replace(/\.kn5$/i, ''),
      eje: eje ? EJE.serializable(eje) : null, creado: reloj(),
      texturasExternas: texturasEstado.filter(t => t.estado !== 'embebida'),
    });
    if (clasificacion) {
      for (const ob of proyecto.objetos) {
        const r = clasificacion.porObjeto.get(ob.id); if (!r) continue;
        Object.assign(ob, { categoria: r.categoria, confianza: r.confianza, clasificadoPor: r.clasificadoPor, motivos: r.motivos.slice(0, 12), alternativa: r.alternativa || null });
        if (r.ejeRel) ob.tramo = { s0: r.ejeRel.sMin, s1: r.ejeRel.sMax, offMin: r.ejeRel.offMin, offMax: r.ejeRel.offMax, lado: r.ejeRel.lado };
      }
      proyecto.clasificacion = { resumen: clasificacion.resumen, fuenteEje: clasificacion.fuenteEje, ms: clasificacion.ms, usarNombres: o.usarNombres !== false };
    }
    // 8) sectores mínimos sobre el eje
    if (eje && eje.longitud > 0) {
      proyecto.sectores = P.crearSectores(eje.longitud, o.pasoSectores || 100);
      for (const ob of proyecto.objetos) if (ob.tramo) ob.sector = P.sectorDe(proyecto.sectores, (ob.tramo.s0 + ob.tramo.s1) / 2);
    }
    // 9) informe de recuperabilidad
    const informe = informeRecuperabilidad({ modo, carpeta, inventario, M, surfTexto, eje, ejeProy, proyGen, clasificacion, texturasEstado, avisos });
    proyecto.recuperabilidad = informe;
    informe.ms = Date.now() - t0;
    return { ok: true, proyecto, modelo: M, carpeta, inventario, informe, clasificacion };
  }

  // síncrono (como siempre) y por tandas cancelable: el MISMO generador, la misma salida.
  function importar(params) { return C.correr(importarPasos(params)); }
  // opciones.signal cancela en cualquier tanda (lectura, inventario, rasgos, eje, clasificación); al cancelar devuelve
  // { ok: false, error: { codigo: 'CANCELADO' } } y no queda nada a medio armar (los rasgos se liberan).
  async function importarAsync(params) {
    const o = (params && params.opciones) || {};
    try { return await C.correrAsync(importarPasos(params), { signal: o.signal, msPorTanda: o.msPorTanda, onProgreso: o.onProgreso }); } catch (e) {
      if (e && e.codigo === 'CANCELADO') return fallo('CANCELADO', 'Importación cancelada.');
      throw e;
    }
  }

  function fallo(codigo, mensaje, carpeta) {
    return { ok: false, error: { codigo, mensaje }, informe: { modo: carpeta ? carpeta.modo : null, componentes: [{ componente: 'KN5', nivel: 'no_recuperable', confianza: 0, detalle: mensaje }], avisos: carpeta ? carpeta.avisos : [] } };
  }

  function informeRecuperabilidad(x) {
    const { modo, carpeta, inventario: I, M, surfTexto, eje, ejeProy, proyGen, clasificacion, texturasEstado } = x, comp = [];
    const add = (componente, nivel, confianza, detalle, falta) => comp.push({ componente, nivel, confianza: +(+confianza).toFixed(2), detalle, falta: falta || null });
    const indMal = I.avisos.filter(a => /índice fuera de rango|índices no múltiplo|material inválido/.test(a.tipo)).length;
    add('Geometría (mallas, vértices, UV, normales)', 'recuperado', 1, `${I.conteos.mallas} mallas, ${I.conteos.triangulos} triángulos, ${I.conteos.vertices} vértices`);
    if (indMal) add('Mallas con datos inválidos', 'manual', 0, `${indMal} malla(s) con índices o material inválidos: se conservan tal cual y no se editan`, 'Revisarlas en el editor o reemplazarlas');
    add('Jerarquía y transformaciones', 'recuperado', 1, `${I.conteos.nodos} nodos`);
    if (I.conteos.mallasConHuesos) add('Mallas animadas (con huesos)', 'recuperado', 1, `${I.conteos.mallasConHuesos}: se conservan intactas; no se editan`);
    add('Materiales, shaders y propiedades', 'recuperado', 1, `${I.conteos.materiales} materiales`);
    const emb = texturasEstado.filter(t => t.estado === 'embebida').length, ext = texturasEstado.filter(t => t.estado === 'externa'), fal = texturasEstado.filter(t => t.estado === 'faltante');
    add('Texturas embebidas', 'recuperado', 1, `${I.conteos.texturas} texturas en el KN5 (${emb} usos)`);
    if (ext.length) add('Texturas externas', 'inferido', 0.6, `${ext.length} referencia(s) resueltas con archivos de la carpeta (${[...new Set(ext.map(t => t.textura))].slice(0, 8).join(', ')}); que AC las cargue desde ahí no está verificado`);
    if (fal.length) add('Texturas faltantes', 'no_recuperable', 0, `${fal.length} referencia(s) sin archivo: ${[...new Set(fal.map(t => t.textura))].slice(0, 8).join(', ')}`, 'Aportar los archivos de textura (o elegir otra textura al editar)');
    // Kunos guarda cada punto como nodo base AC_* con una malla hija del mismo nombre: se cuentan nombres únicos
    const ac = [...new Set(I.nodos.filter(n => n.especialAC).map(n => n.nombre))];
    if (ac.length) add('Puntos de AC (salida, boxes, cronometraje)', 'recuperado', 1, `${ac.length}: ${ac.slice(0, 12).join(', ')}${ac.length > 12 ? '…' : ''}`); else add('Puntos de AC (salida, boxes, cronometraje)', 'manual', 0, 'El KN5 no trae nodos AC_*', 'Ubicarlos a mano o tomarlos de otro KN5 de la pista');
    const fis = I.mallas.filter(m => m.superficie && m.superficie.key);
    const sis = [...new Set(fis.filter(m => m.superficie.certeza === 'sistema AC').map(m => m.superficie.key))];
    add('Mallas físicas y su KEY', surfTexto ? 'recuperado' : 'inferido', surfTexto ? 1 : 0.7, `${fis.length} mallas físicas (${[...new Set(fis.map(m => m.superficie.key))].join(', ') || 'ninguna'})${surfTexto ? '' : '; KEY deducida del nombre, sin surfaces.ini'}${sis.length ? `; ${sis.join(', ')} no están en el surfaces.ini de la pista: son superficies por defecto de AC (system/data/surfaces.ini, valores no incluidos)` : ''}`);
    if (surfTexto) add('Agarre y física (surfaces.ini)', 'recuperado', 1, `${L.leerSurfaces(surfTexto).length} superficies`);
    else add('Agarre y física (surfaces.ini)', 'no_recuperable', 0, 'No está en el KN5', 'Aportar data/surfaces.ini de la pista o elegir superficies del catálogo (quedan como «elegidas», no recuperadas)');
    if (ejeProy) add('Eje del camino', 'recuperado', 1, `polilínea del proyecto (${ejeProy.longitud.toFixed(1)} m)`);
    else if (eje) add('Eje del camino', 'inferido', eje.confianza, `reconstruido desde ${clasificacion && clasificacion.eje && clasificacion.eje.via || 'la calzada'}: ${eje.longitud.toFixed(1)} m. ${(eje.motivos || []).slice(1).join('; ')}`.trim(), eje.confianza < 0.6 ? 'Revisar el eje y corregir a mano las zonas dudosas' : null);
    else add('Eje del camino', 'manual', 0, 'No se encontró una calzada reconocible', 'Marcar a mano qué mallas son calzada');
    if (proyGen && proyGen.inputs && +proyGen.inputs.width > 0) add('Ancho de calzada', 'recuperado', 1, `${+proyGen.inputs.width} m (proyecto)`);
    else if (eje && eje.ancho) add('Ancho de calzada', 'inferido', Math.min(0.9, eje.confianza || 0.5), `${eje.ancho.toFixed(2)} m (mediana de las secciones)`);
    if (eje) add('Altimetría del eje', 'reconstruido', 0.9, 'alturas de la malla de la calzada; no se conoce la fuente original ni su precisión');
    if (eje && eje.pendienteTransversal && eje.pendienteTransversal.length) { const v = eje.pendienteTransversal.map(Math.abs), mx = Math.max(...v); add('Peralte', 'inferido', 0.6, `pendiente transversal máxima ${(mx * 100).toFixed(1)} % (medida en las secciones de la calzada)${proyGen ? '; los parámetros que lo generaron están en el proyecto' : ''}`); }
    else add('Peralte', 'no_recuperable', 0, 'sin eje no se puede medir', 'Reconstruir o marcar la calzada');
    if (clasificacion) {
      const r = clasificacion.resumen, desc = r.desconocido || 0;
      add('Clasificación de componentes', 'inferido', 0.7, Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(', '));
      if (desc) add('Objetos sin identificar', 'manual', 0, `${desc} objeto(s) quedan «desconocido»: no se modifican automáticamente`, 'Asignarles una categoría a mano');
    }
    if (eje) add('Sectores', 'reconstruido', eje.confianza || 0.8, 'tramos por distancia a lo largo del eje (interfaz mínima, M5 los reemplazará)');
    add('Parámetros de generación (semillas, perfiles, DEM)', proyGen ? 'recuperado' : 'no_recuperable', proyGen ? 1 : 0, proyGen ? `${proyGen.claves.length} claves del proyecto (${proyGen.claves.slice(0, 6).join(', ')}…)` : 'no quedan en el KN5', proyGen ? null : 'Solo con el .pista.json original');
    add('Línea de IA, cámaras y mapa', carpeta.ai.length ? 'recuperado' : 'no_recuperable', carpeta.ai.length ? 0.5 : 0, carpeta.ai.length ? `${carpeta.ai.length} archivo(s) detectados (se copian, no se interpretan)` : 'no están en el KN5');
    add('Configuración CSP (ext_config.ini)', carpeta.extConfig.length ? 'recuperado' : 'no_recuperable', carpeta.extConfig.length ? 1 : 0, carpeta.extConfig.length ? 'como texto; desactivado hasta que el usuario decida' : 'no está en el KN5');
    if (carpeta.lua.length) add('Scripts Lua', 'recuperado', 1, `${carpeta.lua.length}: como texto, DESACTIVADOS (nunca se ejecutan)`);
    add('Historial de cambios', 'no_recuperable', 0, 'el KN5 no guarda historial; empieza vacío');
    const resumen = {}; for (const c of comp) resumen[c.nivel] = (resumen[c.nivel] || 0) + 1;
    return { modo, motivoModo: carpeta.motivoModo, componentes: comp, resumen, avisos: x.avisos.concat((M.avisos || []).slice(0, 50).map(a => `${a.tipo}: ${a.detalle}`)) };
  }

  const API = { LIM, NIVELES, importar, importarAsync, importarPasos, informeRecuperabilidad, ejeDeProyecto };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6IMPORTADOR = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
