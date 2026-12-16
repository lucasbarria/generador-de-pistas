// ---------- M6-B1: proyecto intermedio común (modos A y B) ----------
// Módulo puro (sin DOM): navegador (window.M6PROYECTO) y Node (require). Esquema: docs/m6/ARQUITECTURA.md §3.
//
// El proyecto es JSON plano. NO guarda bytes pesados: el KN5 original se referencia por sha256 y las texturas por
// nombre (las del KN5) o por sha256 (las que agrega el usuario, cuyos bytes viven en el almacén no enumerable
// `proy.__almacen`, Map sha256 → Uint8Array, que el .rallyproject guarda aparte).
//
// Coordenadas: las del KN5 (AC: X, Y arriba, Z). El eje es una polilínea [x, y, z] con distancias acumuladas.
// Desplazamiento lateral: positivo a la IZQUIERDA del sentido de avance del eje.
//
// Historial: cada operación es una transacción de cambios por ruta ({ ruta, antes, despues }), así deshacer y
// rehacer son exactos y el historial se puede guardar y reabrir. Las ediciones de geometría se guardan como
// PARÁMETROS (overrides.geometria), no como vértices: la geometría editada se recalcula al exportar.
(function (G) {
  'use strict';
  const FORMATO = 'generador-m6-proyecto', VERSION = 1;
  const LIM = Object.freeze({ maxJson: 256 * 1048576, maxObjetos: 2000000, maxHistorial: 5000 });

  // ---------- sha256 (Node crypto si existe; si no, implementación pura sincrónica) ----------
  let nodeCrypto = null;
  try { if (typeof require === 'function' && typeof process !== 'undefined' && process.versions && process.versions.node) nodeCrypto = require('crypto'); } catch (e) { nodeCrypto = null; }
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Puro(u8) {
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const n = u8.length, tot = Math.ceil((n + 9) / 64) * 64, cola = new Uint8Array(tot - Math.floor(n / 64) * 64);
    cola.set(u8.subarray(Math.floor(n / 64) * 64)); cola[n % 64] = 0x80;
    const dvc = new DataView(cola.buffer); dvc.setUint32(cola.length - 8, Math.floor(n / 0x20000000), false); dvc.setUint32(cola.length - 4, (n * 8) % 4294967296, false);
    const W = new Uint32Array(64), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const bloque = (d, o) => {
      for (let i = 0; i < 16; i++) W[i] = d.getUint32(o + i * 4, false);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ (a >>> 3)) + W[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ (b >>> 10)) + W[i - 16]) >>> 0; }
      let [a, b, c, e, f, g, h, k] = [H[0], H[1], H[2], H[4], H[5], H[6], H[7], H[3]];
      for (let i = 0; i < 64; i++) {
        const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (k + t1) >>> 0; k = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += k; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    };
    for (let o = 0; o + 64 <= n; o += 64) bloque(dv, o);
    for (let o = 0; o < cola.length; o += 64) bloque(dvc, o);
    return Array.from(H, x => x.toString(16).padStart(8, '0')).join('');
  }
  function sha256(u8) {
    if (typeof u8 === 'string') u8 = new TextEncoder().encode(u8);
    if (nodeCrypto) return nodeCrypto.createHash('sha256').update(u8).digest('hex');
    return sha256Puro(u8);
  }

  // ---------- utilidades ----------
  const clon = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  function almacen(proy) {
    if (!proy.__almacen) Object.defineProperty(proy, '__almacen', { value: new Map(), enumerable: false, writable: true });
    return proy.__almacen;
  }
  function indiceObjetos(proy) {
    if (!proy.__idx || proy.__idx.n !== proy.objetos.length) {
      const m = new Map(proy.objetos.map((o, i) => [o.id, i])); m.n = proy.objetos.length;
      Object.defineProperty(proy, '__idx', { value: m, enumerable: false, writable: true, configurable: true });
    }
    return proy.__idx;
  }
  function objeto(proy, id) { const i = indiceObjetos(proy).get(id); return i == null ? null : proy.objetos[i]; }

  // mismas listas que m6_clasificador.CATEGORIAS y m6_importador.NIVELES (un test lo comprueba)
  const CATEGORIAS = ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano', 'terreno_lejano', 'vegetacion', 'arbol', 'piedra', 'edificio', 'cartel', 'guardarrail', 'auxiliar', 'colision', 'desconocido'];
  const NIVELES = ['recuperado', 'reconstruido', 'inferido', 'manual', 'no_recuperable'];
  // Ruta: lista de claves; un segmento { id } busca en un arreglo por id (objetos) o { nombre } por nombre.
  // Seguridad: las rutas pueden venir de un .rallyproject ajeno (historial). Nunca se navega por el prototipo.
  const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
  function segmentoValido(seg) {
    if (typeof seg === 'string') return seg.length > 0 && seg.length <= 128 && !PROHIBIDAS.has(seg);
    if (typeof seg === 'number') return Number.isInteger(seg) && seg >= 0 && seg <= 1e7;
    if (seg && typeof seg === 'object' && !Array.isArray(seg)) {
      const ks = Object.keys(seg); if (ks.length !== 1 || !['id', 'nombre', 'key'].includes(ks[0])) return false;
      const v = seg[ks[0]]; return (typeof v === 'string' && v.length <= 4096) || (typeof v === 'number' && Number.isFinite(v));
    }
    return false;
  }
  function rutaValida(r) { return Array.isArray(r) && r.length > 0 && r.length <= 16 && r.every(segmentoValido) && (typeof r[r.length - 1] !== 'object'); }
  function paso(cont, seg, crear) {
    if (!segmentoValido(seg)) throw new Error('Ruta inválida (segmento no permitido)');
    if (cont === null || typeof cont !== 'object') throw new Error('Ruta inválida: no se puede entrar en un valor simple');
    if (seg && typeof seg === 'object') {
      if (!Array.isArray(cont)) throw new Error('Ruta inválida: se esperaba una lista');
      const k = 'id' in seg ? 'id' : 'nombre' in seg ? 'nombre' : 'key' in seg ? 'key' : null;
      if (!k) throw new Error('Ruta inválida');
      const x = cont.find(o => o && o[k] === seg[k]); if (!x) throw new Error(`No existe ${k} «${seg[k]}»`); return x;
    }
    if (!Object.prototype.hasOwnProperty.call(cont, seg)) { if (!crear) return undefined; cont[seg] = {}; }
    return cont[seg];
  }
  function leerRuta(proy, ruta) { if (!rutaValida(ruta)) throw new Error('Ruta inválida'); let c = proy; for (const s of ruta) { if (c == null) return undefined; c = paso(c, s, false); } return c; }
  function ponerRuta(proy, ruta, valor) {
    if (!rutaValida(ruta)) throw new Error('Ruta inválida');
    let c = proy; for (let i = 0; i < ruta.length - 1; i++) c = paso(c, ruta[i], true);
    const u = ruta[ruta.length - 1];
    if (u && typeof u === 'object') throw new Error('La última clave de una ruta no puede ser un selector');
    if (valor === undefined) { if (Array.isArray(c)) c.splice(u, 1); else delete c[u]; } else c[u] = valor;
  }

  // ---------- historial ----------
  // fn(set) aplica los cambios con set(ruta, valor). Devuelve la entrada (o null si no cambió nada).
  function transaccion(proy, op, args, descripcion, fn, opts) {
    const cambios = [];
    const set = (ruta, valor) => {
      const antes = leerRuta(proy, ruta);
      if (JSON.stringify(antes) === JSON.stringify(valor)) return;
      const c = { ruta: clon(ruta), antes: antes === undefined ? null : clon(antes), despues: valor === undefined ? null : clon(valor) };
      if (antes === undefined) c.antesAusente = true; if (valor === undefined) c.despuesAusente = true;
      ponerRuta(proy, ruta, clon(valor)); cambios.push(c);
    };
    try { fn(set); } catch (e) { for (let i = cambios.length - 1; i >= 0; i--) ponerRuta(proy, cambios[i].ruta, cambios[i].antesAusente ? undefined : clon(cambios[i].antes)); throw e; }
    if (!cambios.length) return null;
    const H = proy.historial;
    H.entradas.length = H.puntero; // una operación nueva descarta lo deshecho
    const e = { n: H.siguiente++, t: (opts && opts.reloj ? opts.reloj() : new Date().toISOString()), op, args: clon(args || {}), descripcion: String(descripcion || op), cambios };
    H.entradas.push(e); H.puntero = H.entradas.length;
    if (H.entradas.length > LIM.maxHistorial) { const q = H.entradas.length - LIM.maxHistorial; H.entradas.splice(0, q); H.puntero -= q; H.recortadas = (H.recortadas || 0) + q; }
    return e;
  }
  function puedeDeshacer(proy) { return proy.historial.puntero > 0; }
  function puedeRehacer(proy) { return proy.historial.puntero < proy.historial.entradas.length; }
  function deshacer(proy) {
    const H = proy.historial; if (!H.puntero) return null;
    const e = H.entradas[H.puntero - 1];
    for (let i = e.cambios.length - 1; i >= 0; i--) { const c = e.cambios[i]; ponerRuta(proy, c.ruta, c.antesAusente ? undefined : clon(c.antes)); }
    H.puntero--; return e;
  }
  function rehacer(proy) {
    const H = proy.historial; if (H.puntero >= H.entradas.length) return null;
    const e = H.entradas[H.puntero];
    for (const c of e.cambios) ponerRuta(proy, c.ruta, c.despuesAusente ? undefined : clon(c.despues));
    H.puntero++; return e;
  }

  // ---------- estado de un objeto ----------
  function overridesVacios() { return { material: null, nombre: null, visible: null, eliminado: false, geometria: [] }; }
  function estado(o) {
    const v = o.overrides || {};
    if (v.eliminado) return 'eliminado';
    if (o.origen && o.origen.nuevo) return 'nuevo';
    if (v.visible === false) return 'oculto';
    if ((v.geometria && v.geometria.length) || v.material != null || v.nombre != null || v.visible === true) return 'modificado';
    return 'original';
  }

  // ---------- creación ----------
  // datos: { modo, motivoModo, kn5: [{ ruta, sha256, bytes, principal }], carpeta (analizarCarpeta), inventario (KN5LECTOR.inventario),
  //          superficies: { texto, origen }, proyectoGenerador, eje, app: { version } }
  function crear(datos) {
    const d = datos || {}, inv = d.inventario;
    if (!inv || !Array.isArray(inv.mallas)) throw new Error('crear(): falta el inventario del KN5');
    if (inv.mallas.length > LIM.maxObjetos) throw new Error(`Demasiados objetos (${inv.mallas.length})`);
    const objetos = inv.mallas.map((m, i) => ({
      id: m.id, kn5: 0, nombre: m.nombre, clase: m.clase, material: m.material, visible: m.visible,
      vertices: m.vertices, triangulos: m.triangulos, bbox: m.bboxMundo,
      origen: { kn5: 0, id: m.id, indiceMalla: i },
      categoria: null, confianza: 0, clasificadoPor: null, motivos: [],
      sector: null, tramo: null,
      superficie: m.superficie ? { key: m.superficie.key, numero: m.superficie.numero, certeza: m.superficie.certeza } : null,
      overrides: overridesVacios(),
    }));
    const proy = {
      formato: FORMATO, version: VERSION, app: 'generador-de-pistas', appVersion: (d.app && d.app.version) || null,
      creado: d.creado || new Date().toISOString(),
      origen: {
        modo: d.modo === 'A' ? 'A' : 'B', motivoModo: d.motivoModo || '',
        kn5: (d.kn5 || []).map(k => ({ ruta: k.ruta, sha256: k.sha256, bytes: k.bytes, principal: !!k.principal })),
        carpeta: d.carpeta ? resumenCarpeta(d.carpeta) : null,
        proyectoGenerador: d.proyectoGenerador || null,
        nombrePista: d.nombrePista || null,
      },
      inventario: { version: inv.version, conteos: inv.conteos, bbox: inv.bbox, avisos: (inv.avisos || []).slice(0, 500), nodosAC: inv.nodos.filter(n => n.especialAC).map(n => ({ id: n.id, nombre: n.nombre })) },
      objetos,
      materiales: inv.materiales.map(m => ({ nombre: m.nombre, shader: m.shader, origen: 'kn5', mapas: m.mapas.map(x => ({ nombre: x.nombre, textura: x.textura, existe: x.existe })) })),
      materialesNuevos: [],
      texturas: inv.texturas.map(t => ({ nombre: t.nombre, origen: 'kn5', estado: 'embebida', bytes: t.bytes, formato: t.formato, ancho: t.ancho, alto: t.alto })),
      recursos: [],
      superficies: d.superficies ? { origen: d.superficies.origen, texto: d.superficies.texto || null, lista: d.superficies.lista || [] } : { origen: null, texto: null, lista: [] },
      eje: d.eje || null,
      reconstruccion: d.reconstruccion || null,
      sectores: [],
      clasificacion: null,
      recuperabilidad: null,
      historial: { entradas: [], puntero: 0, siguiente: 1 },
    };
    if (d.texturasExternas) for (const t of d.texturasExternas) if (!proy.texturas.some(x => x.nombre === t.textura)) proy.texturas.push({ nombre: t.textura, origen: 'carpeta', estado: t.estado, ruta: t.ruta || null });
    return proy;
  }
  function resumenCarpeta(c) {
    const r = x => x.map(e => ({ ruta: e.ruta, bytes: e.bytes }));
    return { principal: c.principal, adicionales: c.adicionales, modo: c.modo, texturas: r(c.texturas), surfaces: r(c.surfaces), models: r(c.models), extConfig: r(c.extConfig),
      lua: c.lua.map(e => ({ ruta: e.ruta, estado: e.estado })), proyecto: c.proyecto.map(p => ({ ruta: p.ruta, delGenerador: p.delGenerador })), recorridos: r(c.recorridos), ai: r(c.ai), rechazados: c.rechazados.slice(), avisos: c.avisos.slice() };
  }

  // ---------- sectores mínimos por distancia a lo largo del eje (interfaz M5: { id, d0, d1, lado, parametros }) ----------
  function crearSectores(longitud, paso) {
    const p = Math.max(10, +paso || 100), out = [];
    for (let d = 0, k = 1; d < longitud - 1e-6; d += p, k++) out.push({ id: `s${k}`, d0: +d.toFixed(3), d1: +Math.min(longitud, d + p).toFixed(3), lado: 'ambos', parametros: {} });
    return out;
  }
  function sectorDe(sectores, s) { if (s == null) return null; for (const x of sectores) if (s >= x.d0 - 1e-6 && s <= x.d1 + 1e-6) return x.id; return null; }

  // ---------- serialización ----------
  function serializar(proy) { return JSON.stringify(proy); }
  function deserializar(texto) {
    if (typeof texto !== 'string') throw new Error('El proyecto tiene que ser texto JSON');
    if (texto.length > LIM.maxJson) throw new Error('Proyecto demasiado grande');
    let p; try { p = JSON.parse(texto); } catch (e) { throw new Error(`El proyecto no es JSON válido (${e.message})`); }
    validar(p); return p;
  }
  function validar(p) {
    if (!p || typeof p !== 'object' || p.formato !== FORMATO) throw new Error('No es un proyecto M6 del generador');
    if (!Number.isInteger(p.version) || p.version < 1) throw new Error('Versión de proyecto inválida');
    if (p.version > VERSION) throw new Error(`El proyecto es de una versión más nueva (${p.version}); esta instalación lee hasta la ${VERSION}. Actualizá el generador.`);
    if (!Array.isArray(p.objetos) || !Array.isArray(p.materiales) || !p.historial || !Array.isArray(p.historial.entradas)) throw new Error('Proyecto M6 incompleto');
    if (p.objetos.length > LIM.maxObjetos) throw new Error('Demasiados objetos');
    const ids = new Set(); for (const o of p.objetos) { if (!o || typeof o.id !== 'string' || ids.has(o.id)) throw new Error('Objeto con id inválido o repetido'); ids.add(o.id); }
    const H = p.historial; if (!Number.isInteger(H.puntero) || H.puntero < 0 || H.puntero > H.entradas.length) throw new Error('Historial inválido');
    // Todo lo que la interfaz muestra o recorre se valida en tipo (el archivo puede venir de otra persona).
    const txt = (v, max) => typeof v === 'string' && v.length <= (max || 4096), txtN = (v, max) => v == null || txt(v, max), num = v => typeof v === 'number' && Number.isFinite(v), obj = v => v && typeof v === 'object' && !Array.isArray(v);
    for (const o of p.objetos) {
      if (!obj(o.origen) || !Number.isInteger(o.origen.indiceMalla) || o.origen.indiceMalla < 0 || !txt(o.origen.id)) throw new Error(`Objeto «${String(o.id).slice(0, 80)}» sin origen válido`);
      if (!obj(o.overrides) || !Array.isArray(o.overrides.geometria)) throw new Error(`Objeto «${String(o.id).slice(0, 80)}» sin overrides válidos`);
      if (o.categoria != null && !CATEGORIAS.includes(o.categoria)) throw new Error(`Objeto «${String(o.id).slice(0, 80)}»: categoría desconocida`);
      if (!txtN(o.sector, 256) || !txtN(o.nombre) || !txtN(o.material) || !txtN(o.clasificadoPor, 32) || !txtN(o.alternativa, 64) || (o.alternativa != null && !CATEGORIAS.includes(o.alternativa))) throw new Error(`Objeto «${String(o.id).slice(0, 80)}» con campos inválidos`);
      if (o.confianza != null && !num(o.confianza)) throw new Error('Confianza inválida');
      if (o.motivos != null && (!Array.isArray(o.motivos) || !o.motivos.every(m => txt(m)))) throw new Error('Motivos inválidos');
      if (o.tramo != null && (!obj(o.tramo) || !['s0', 's1', 'offMin', 'offMax'].every(k => num(o.tramo[k])))) throw new Error('Tramo inválido');
      for (const k of ['material', 'nombre']) if (!txtN(o.overrides[k])) throw new Error('Override inválido');
    }
    if (p.sectores != null) { if (!Array.isArray(p.sectores) || !p.sectores.every(x => obj(x) && txt(x.id, 256) && num(x.d0) && num(x.d1))) throw new Error('Sectores inválidos'); }
    const R = p.recuperabilidad;
    if (R != null) {
      if (!obj(R)) throw new Error('Informe de recuperabilidad inválido');
      if (R.resumen != null && (!obj(R.resumen) || !Object.entries(R.resumen).every(([k, v]) => NIVELES.includes(k) && Number.isInteger(v) && v >= 0))) throw new Error('Resumen de recuperabilidad inválido');
      if (R.componentes != null && (!Array.isArray(R.componentes) || !R.componentes.every(c => obj(c) && txt(c.componente) && NIVELES.includes(c.nivel) && num(c.confianza) && txtN(c.detalle) && txtN(c.falta)))) throw new Error('Componentes de recuperabilidad inválidos');
      if (R.avisos != null && (!Array.isArray(R.avisos) || !R.avisos.every(a => txt(a)))) throw new Error('Avisos inválidos');
    }
    for (const e of H.entradas) {
      if (!obj(e) || !Array.isArray(e.cambios) || !txtN(e.descripcion) || !txtN(e.op, 64)) throw new Error('Entrada de historial inválida');
      for (const c of e.cambios) if (!obj(c) || !rutaValida(c.ruta)) throw new Error('Historial con una ruta inválida o peligrosa');
    }
    return true;
  }

  const API = { CATEGORIAS, NIVELES, rutaValida, FORMATO, VERSION, LIM, sha256, sha256Puro, crear, estado, objeto, indiceObjetos, almacen, leerRuta, ponerRuta, transaccion, deshacer, rehacer, puedeDeshacer, puedeRehacer, crearSectores, sectorDe, serializar, deserializar, validar, clon, overridesVacios };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6PROYECTO = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
