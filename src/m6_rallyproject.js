// ---------- M6-E: formato compartible .rallyproject ----------
// Módulo puro (navegador: window.M6RALLY; Node: require). Formato: docs/m6/FORMATO_RALLYPROJECT.md.
//
// Un .rallyproject es un ZIP (método STORE, sin cifrado) con:
//   manifest.json      formato, versión, versión del generador, compatibilidad, lista de entradas con sha256,
//                      dependencias (KN5 original, archivos de la pista) y qué se excluyó por no ser redistribuible
//   proyecto.json      el proyecto intermedio de M6 (objetos, overrides, superficies, eje, sectores, historial…)
//   recursos/<sha256>.<ext>   recursos creados por el usuario (texturas agregadas): redistribuibles
//   originales/kn5/<sha256>.kn5, originales/carpeta/<ruta>   SOLO si el usuario autorizó redistribuirlos
// Los recursos se guardan una sola vez (por hash). La fecha de las entradas es fija (determinista: mismo proyecto →
// mismos bytes). Al abrir: límites, rutas seguras (path traversal), CRC y sha256 de cada entrada, versión y
// dependencias faltantes con mensaje claro. Nada de lo que trae el archivo se ejecuta.
(function (G) {
  'use strict';
  const req = n => (typeof require === 'function' ? require(n) : null);
  const L = G.KN5LECTOR || req('./kn5_lector.js'), P = G.M6PROYECTO || req('./m6_proyecto.js');
  const KIT = G.EXPORTKIT || req('./exportkit.js');
  const FORMATO = 'rallyproject', VERSION_MAYOR = 1, VERSION_MENOR = 0;
  const LIM = Object.freeze({ maxEntradas: 20000, maxTotal: 4 * 1024 * 1048576 - 1, maxEntrada: 2 * 1024 * 1048576, maxManifiesto: 16 * 1048576, maxNombre: 512 });
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8');
  class RallyError extends Error { constructor(codigo, msg) { super(msg); this.name = 'RallyError'; this.codigo = codigo; } }
  const crc32 = KIT && KIT.crc32 ? KIT.crc32 : (u8 => { let c = ~0; for (let i = 0; i < u8.length; i++) { c ^= u8[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return (~c) >>> 0; });

  // ---------- ZIP mínimo (STORE) ----------
  // partes del ZIP sin concatenar (los datos de cada entrada son las MISMAS vistas que se pasan, sin copiar): el
  // navegador arma el Blob de descarga directo desde acá y no hace falta otro bloque del tamaño de la pista en memoria.
  function zipPartes(entradas) {
    const partes = [], central = []; let off = 0;
    const DOS_T = 0, DOS_D = (0 << 9) | (1 << 5) | 1; // 1980-01-01 00:00 (fijo)
    for (const e of entradas) {
      const nb = enc.encode(e.ruta), d = e.bytes, crc = crc32(d);
      if (d.length > 0xFFFFFFFE || off > 0xFFFFFFFE) throw new RallyError('LIMITE', 'El proyecto supera 4 GB (ZIP64 no soportado)');
      const h = new Uint8Array(30 + nb.length), v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true); v.setUint16(10, DOS_T, true); v.setUint16(12, DOS_D, true);
      v.setUint32(14, crc, true); v.setUint32(18, d.length, true); v.setUint32(22, d.length, true); v.setUint16(26, nb.length, true); v.setUint16(28, 0, true); h.set(nb, 30);
      const c = new Uint8Array(46 + nb.length), w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true); w.setUint16(12, DOS_T, true); w.setUint16(14, DOS_D, true);
      w.setUint32(16, crc, true); w.setUint32(20, d.length, true); w.setUint32(24, d.length, true); w.setUint16(28, nb.length, true); w.setUint32(42, off, true); c.set(nb, 46);
      partes.push(h, d); central.push(c); off += h.length + d.length;
    }
    const tamC = central.reduce((a, c) => a + c.length, 0), fin = new Uint8Array(22), f = new DataView(fin.buffer);
    f.setUint32(0, 0x06054b50, true); f.setUint16(8, entradas.length, true); f.setUint16(10, entradas.length, true); f.setUint32(12, tamC, true); f.setUint32(16, off, true);
    return partes.concat(central, [fin]);
  }
  function zipEscribir(entradas) {
    const ps = zipPartes(entradas), out = new Uint8Array(ps.reduce((a, x) => a + x.length, 0)); let p = 0;
    for (const x of ps) { out.set(x, p); p += x.length; } return out;
  }
  // lee el directorio central; opts.inflarRaw(u8, tam) opcional para entradas DEFLATE (el formato escribe STORE)
  function zipLeer(u8, opts) {
    const o = opts || {}, lim = Object.assign({}, LIM, o.limites || {});
    if (!(u8 instanceof Uint8Array)) throw new RallyError('ENTRADA', 'El .rallyproject tiene que llegar como bytes');
    if (u8.length > lim.maxTotal) throw new RallyError('LIMITE', 'Archivo demasiado grande');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new RallyError('ZIP', 'No es un .rallyproject válido (no es un ZIP o está cortado)');
    const n = dv.getUint16(eocd + 10, true), tamC = dv.getUint32(eocd + 12, true), offC = dv.getUint32(eocd + 16, true);
    if (n > lim.maxEntradas) throw new RallyError('LIMITE', `Demasiadas entradas (${n})`);
    if (offC + tamC > eocd) throw new RallyError('ZIP', 'Directorio del ZIP inválido');
    const out = new Map(); let p = offC, total = 0;
    for (let k = 0; k < n; k++) {
      if (p + 46 > eocd || dv.getUint32(p, true) !== 0x02014b50) throw new RallyError('ZIP', 'Directorio del ZIP dañado');
      const flags = dv.getUint16(p + 8, true), met = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), tc = dv.getUint32(p + 20, true), tu = dv.getUint32(p + 24, true);
      const ln = dv.getUint16(p + 28, true), lx = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      if (ln > lim.maxNombre || p + 46 + ln > eocd) throw new RallyError('ZIP', 'Nombre de entrada inválido');
      const nombre = dec.decode(u8.subarray(p + 46, p + 46 + ln)); p += 46 + ln + lx + lc;
      if (nombre.endsWith('/')) continue;
      const ruta = L.rutaSegura(nombre);
      if (!ruta || ruta !== nombre) throw new RallyError('RUTA', `Ruta insegura dentro del proyecto: «${nombre.slice(0, 120)}» (se rechaza el archivo completo)`);
      if (out.has(ruta)) throw new RallyError('ZIP', `Entrada duplicada «${ruta}»`);
      if (flags & 1) throw new RallyError('ZIP', `«${ruta}» está cifrada (no soportado)`);
      if (tu > lim.maxEntrada) throw new RallyError('LIMITE', `«${ruta}» declara ${tu} bytes (límite ${lim.maxEntrada})`);
      total += tu; if (total > lim.maxTotal) throw new RallyError('LIMITE', 'El contenido descomprimido supera el límite');
      if (lo + 30 > u8.length || dv.getUint32(lo, true) !== 0x04034b50) throw new RallyError('ZIP', `Cabecera local inválida en «${ruta}»`);
      const ini = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      if (ini + tc > u8.length) throw new RallyError('ZIP', `«${ruta}» está cortada`);
      let datos = u8.subarray(ini, ini + tc);
      if (met === 8) { if (!o.inflarRaw) throw new RallyError('ZIP', `«${ruta}» está comprimida (DEFLATE): esta instalación abre .rallyproject sin compresión`); datos = o.inflarRaw(datos, tu); if (datos.length !== tu) throw new RallyError('ZIP', `«${ruta}»: tamaño descomprimido distinto del declarado`); }
      else if (met !== 0) throw new RallyError('ZIP', `«${ruta}»: método de compresión ${met} no soportado`);
      else if (tc !== tu) throw new RallyError('ZIP', `«${ruta}»: tamaños inconsistentes`);
      if (crc32(datos) !== crc) throw new RallyError('INTEGRIDAD', `«${ruta}» está dañada (CRC distinto)`);
      out.set(ruta, datos);
    }
    return out;
  }

  const ext = n => { const m = /\.([A-Za-z0-9]{1,8})$/.exec(n || ''); return m ? m[1].toLowerCase() : 'bin'; };

  // ---------- guardar ----------
  // opts: { kn5: Uint8Array (el original, para su hash y para incluirlo si se autoriza),
  //         carpeta: [{ ruta, bytes|texto }] (archivos originales de la pista),
  //         autorizarRedistribucion: false | true | [rutas] (KN5 y archivos originales que el usuario autoriza incluir),
  //         appVersion }
  function guardar(proy, opts) {
    const o = opts || {}, aut = o.autorizarRedistribucion, autoriza = r => aut === true || (Array.isArray(aut) && aut.includes(r));
    P.validar(proy);
    const entradas = [], manif = { formato: FORMATO, version: `${VERSION_MAYOR}.${VERSION_MENOR}`, versionMayor: VERSION_MAYOR, versionMenor: VERSION_MENOR,
      generador: { app: 'generador-de-pistas', version: o.appVersion || proy.appVersion || null }, compatibilidad: { proyectoM6: P.VERSION, leeDesde: '1.0' },
      entradas: [], dependencias: [], excluidos: [] };
    const agregar = (ruta, bytes, tipo, extra) => { entradas.push({ ruta, bytes }); manif.entradas.push(Object.assign({ ruta, tipo, bytes: bytes.length, sha256: P.sha256(bytes) }, extra || {})); };
    // proyecto (sin el texto de surfaces.ini si no se autoriza: es un archivo de la pista original)
    const pj = P.clon(proy), sup = proy.superficies;
    if (sup.texto && !autoriza(sup.origen)) {
      pj.superficies.texto = null; pj.superficies.textoRef = { ruta: sup.origen, sha256: P.sha256(sup.texto) };
      pj.superficies.lista = sup.lista.map(s => s.nuevo || s.editado ? s : { seccion: s.seccion, key: s.key, claves: { KEY: s.key }, ref: true });
      manif.excluidos.push({ ruta: sup.origen, motivo: 'archivo de la pista original (no redistribuible sin autorización): se guarda solo su hash; al abrir hay que aportarlo' });
    }
    // KN5 original
    for (const k of proy.origen.kn5) {
      const dep = { tipo: 'kn5', ruta: k.ruta, sha256: k.sha256, bytes: k.bytes, incluido: false };
      if (o.kn5 && P.sha256(o.kn5) === k.sha256 && autoriza(k.ruta)) { const r = `originales/kn5/${k.sha256}.kn5`; agregar(r, o.kn5, 'kn5-original'); dep.incluido = true; dep.entrada = r; }
      else manif.excluidos.push({ ruta: k.ruta, motivo: 'KN5 original: no se incluye sin autorización de redistribución; al abrir hay que aportarlo (se reconoce por sha256)' });
      manif.dependencias.push(dep);
    }
    // archivos originales de la carpeta (surfaces.ini, models.ini, ext_config, Lua, IA, texturas externas)
    for (const a of o.carpeta || []) {
      const ruta = L.rutaSegura(a.ruta); if (!ruta || /\.(kn5|pista\.json|rallyproject)$/i.test(ruta)) continue;
      const bytes = a.bytes || enc.encode(a.texto || ''), sha = P.sha256(bytes), dep = { tipo: 'archivo-pista', ruta, sha256: sha, bytes: bytes.length, incluido: false };
      if (autoriza(ruta)) { const r = `originales/carpeta/${ruta}`; agregar(r, bytes, 'archivo-pista', { lua: /\.lua$/i.test(ruta) ? 'desactivado' : undefined }); dep.incluido = true; dep.entrada = r; }
      else if (!manif.excluidos.some(x => x.ruta === ruta)) manif.excluidos.push({ ruta, motivo: 'archivo de la pista original: no se incluye sin autorización' });
      manif.dependencias.push(dep);
    }
    // recursos del usuario (por hash, una vez)
    const alm = P.almacen(proy), vistos = new Set();
    for (const r of proy.recursos) {
      if (vistos.has(r.sha256)) continue; vistos.add(r.sha256);
      const b = alm.get(r.sha256); if (!b) throw new RallyError('RECURSO', `Falta el archivo del recurso «${r.nombre}»`);
      if (r.redistribuible === false && !autoriza(r.nombre)) { manif.excluidos.push({ ruta: r.nombre, motivo: 'recurso marcado como no redistribuible' }); continue; }
      agregar(`recursos/${r.sha256}.${ext(r.nombre)}`, b, 'recurso', { nombre: r.nombre });
    }
    const pjBytes = enc.encode(P.serializar(pj)); agregar('proyecto.json', pjBytes, 'proyecto');
    manif.entradas.sort((a, b) => a.ruta < b.ruta ? -1 : 1);
    const mb = enc.encode(JSON.stringify(manif, null, 1));
    return zipEscribir([{ ruta: 'manifest.json', bytes: mb }].concat(entradas.sort((a, b) => a.ruta < b.ruta ? -1 : 1)));
  }

  // ---------- abrir ----------
  // opts: { disponibles: [{ ruta?, bytes|texto }] (KN5 y archivos originales que aporta quien abre; se reconocen por sha256),
  //         inflarRaw, limites }
  // → { proyecto, modelo (si el KN5 está), kn5 (bytes), carpeta (archivos originales recuperados), faltan, avisos, manifiesto }
  function abrir(bytes, opts) {
    const o = opts || {}, z = zipLeer(bytes, o), avisos = [], faltan = [];
    const mb = z.get('manifest.json'); if (!mb) throw new RallyError('FORMATO', 'Falta manifest.json: no es un .rallyproject');
    if (mb.length > LIM.maxManifiesto) throw new RallyError('LIMITE', 'manifest.json demasiado grande');
    let man; try { man = JSON.parse(dec.decode(mb)); } catch (e) { throw new RallyError('FORMATO', `manifest.json ilegible (${e.message})`); }
    if (!man || man.formato !== FORMATO) throw new RallyError('FORMATO', 'No es un .rallyproject del generador');
    if (!Number.isInteger(man.versionMayor) || man.versionMayor < 1) throw new RallyError('VERSION', 'Versión del formato inválida');
    if (man.versionMayor > VERSION_MAYOR) throw new RallyError('VERSION', `El proyecto usa el formato ${man.version}, más nuevo que el que lee esta instalación (${VERSION_MAYOR}.x). Actualizá el generador.`);
    if (man.versionMayor === VERSION_MAYOR && man.versionMenor > VERSION_MENOR) avisos.push(`Formato ${man.version} (más nuevo que ${VERSION_MAYOR}.${VERSION_MENOR}): se abre, pero los datos nuevos que no conozca esta versión se ignoran`);
    if (!Array.isArray(man.entradas) || !Array.isArray(man.dependencias)) throw new RallyError('FORMATO', 'manifest.json incompleto');
    // integridad: toda entrada declarada existe y su sha256 coincide; entradas no declaradas se ignoran
    for (const e of man.entradas) {
      const b = z.get(e.ruta); if (!b) throw new RallyError('INTEGRIDAD', `Falta «${e.ruta}», declarada en el manifiesto`);
      if (P.sha256(b) !== e.sha256) throw new RallyError('INTEGRIDAD', `«${e.ruta}» fue modificada o está dañada (sha256 distinto)`);
    }
    for (const r of z.keys()) if (r !== 'manifest.json' && !man.entradas.some(e => e.ruta === r)) avisos.push(`«${r}» no está en el manifiesto: se ignora`);
    const pb = z.get('proyecto.json'); if (!pb) throw new RallyError('FORMATO', 'Falta proyecto.json');
    let proy; try { proy = P.deserializar(dec.decode(pb)); } catch (e) { throw new RallyError('FORMATO', `proyecto.json: ${e.message}`); }
    // recursos del usuario → almacén
    const alm = P.almacen(proy);
    for (const e of man.entradas) if (e.tipo === 'recurso') alm.set(e.sha256, z.get(e.ruta).slice());
    for (const r of proy.recursos) if (!alm.has(r.sha256)) faltan.push({ tipo: 'recurso', ruta: r.nombre, sha256: r.sha256, motivo: 'recurso no incluido' });
    // disponibles aportados por quien abre, por hash
    const disp = new Map(); for (const d of o.disponibles || []) { const b = d.bytes || enc.encode(d.texto || ''); disp.set(P.sha256(b), { ruta: d.ruta, bytes: b }); }
    const resolver = dep => dep.incluido && dep.entrada && z.get(dep.entrada) ? z.get(dep.entrada) : (disp.get(dep.sha256) || {}).bytes || null;
    let kn5 = null, modelo = null; const carpeta = [];
    for (const dep of man.dependencias) {
      const b = resolver(dep);
      if (!b) { faltan.push({ tipo: dep.tipo, ruta: dep.ruta, sha256: dep.sha256, motivo: dep.tipo === 'kn5' ? 'Aportá el KN5 original de la pista (se reconoce por su contenido, no por el nombre)' : 'archivo original de la pista no incluido' }); continue; }
      if (dep.tipo === 'kn5') { if (!kn5) kn5 = b instanceof Uint8Array ? b.slice() : b; }
      else carpeta.push({ ruta: dep.ruta, bytes: b.slice(), texto: /\.(ini|json|lua)$/i.test(dep.ruta) ? dec.decode(b) : undefined });
    }
    // surfaces.ini excluido: restaurar desde el aportado
    const sup = proy.superficies;
    if (sup.textoRef) {
      const t = carpeta.find(c => c.ruta === sup.textoRef.ruta && P.sha256(c.bytes) === sup.textoRef.sha256) || [...disp.values()].find(d => P.sha256(d.bytes) === sup.textoRef.sha256);
      if (t) {
        const texto = dec.decode(t.bytes), propias = sup.lista.filter(s => !s.ref);
        sup.texto = texto; delete sup.textoRef;
        sup.lista = L.leerSurfaces(texto).map(s => propias.find(x => x.key === s.key && !x.nuevo) || { seccion: s.seccion, key: s.key, claves: s.claves }).concat(propias.filter(x => x.nuevo));
      } else { faltan.push({ tipo: 'archivo-pista', ruta: sup.textoRef.ruta, sha256: sup.textoRef.sha256, motivo: 'surfaces.ini original: sin él no se pueden reexportar sus valores' }); }
    }
    for (let i = faltan.length - 1; i >= 0; i--) if (faltan.findIndex(f => f.ruta === faltan[i].ruta && f.sha256 === faltan[i].sha256) < i) faltan.splice(i, 1);
    if (kn5) {
      const k0 = proy.origen.kn5[0]; if (k0 && P.sha256(kn5) !== k0.sha256) throw new RallyError('INTEGRIDAD', 'El KN5 aportado no es el del proyecto (sha256 distinto)');
      try { modelo = L.leer(kn5, { limites: o.limitesKN5 }); } catch (e) { throw new RallyError('KN5', `El KN5 del proyecto no se puede leer: ${e.message}`); }
      for (const ob of proy.objetos) { const n = modelo.mallas[ob.origen.indiceMalla]; if (!n || n.id !== ob.origen.id) throw new RallyError('INTEGRIDAD', `El objeto «${ob.id}» no coincide con el KN5`); }
    }
    return { proyecto: proy, modelo, kn5, carpeta, faltan, avisos, manifiesto: man, puedeExportar: !!modelo && !faltan.some(f => f.tipo === 'kn5' || f.tipo === 'recurso') };
  }

  const API = { FORMATO, VERSION_MAYOR, VERSION_MENOR, LIM, RallyError, guardar, abrir, zipEscribir, zipPartes, zipLeer };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6RALLY = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
