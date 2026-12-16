// ---------- M6-A: lector KN5 seguro (archivos NO confiables) ----------
// Módulo puro (sin DOM): funciona en el navegador (window.KN5LECTOR) y en Node (require).
// Formato según el escritor del propio generador (src/app.js buildKN5 / spawnKN5) y el Kn5Writer de AcTools
// (Content Manager, Ms-PL). Ver docs/m6/INVESTIGACION_KN5.md.
//
//   'sc6969' · i32 versión (5|6) · [i32 extra si versión > 5]
//   i32 nTex · nTex × { i32 activa · str nombre · u32 largo · bytes }
//   i32 nMat · nMat × { str nombre · str shader · u8 blend · u8 alphaTest · i32 depth ·
//                       i32 nProp × { str · f32 A · f32×2 B · f32×3 C · f32×4 D } · i32 nMap × { str · i32 slot · str textura } }
//   nodo raíz (recursivo): i32 clase · str nombre · i32 nHijos · u8 activo ·
//       clase 1 (base):  f32×16 matriz (fila mayor, traslación en la 4ª fila)
//       clase 2 (malla): u8 sombras · u8 visible · u8 transparente · u32 nv · nv×44 B · u32 ni · ni×u16 ·
//                        u32 material · u32 capa · f32 lodIn · f32 lodOut · f32×3 centro · f32 radio · u8 renderizable
//       clase 3 (malla con huesos): u8×3 · u32 nHuesos × { str · f32×16 } · u32 nv · nv×76 B (44 + pesos f32×4 + índices f32×4) ·
//                        u32 ni · ni×u16 · u32 material · u32 capa · 8 bytes sin documentar (se conservan tal cual)
//   cadenas: i32 largo + bytes UTF-8 (sin terminador)
//
// Seguridad: límites de tamaño y de conteos, toda longitud se valida contra lo que queda del archivo ANTES de reservar
// memoria, índices y material validados, profundidad máxima, cancelación (opts.signal) y errores con código, posición y
// ruta del nodo. Las texturas NO se copian ni se decodifican: se guarda su posición y solo se lee la cabecera DDS/PNG/JPG.
// La geometría tampoco se copia: mallaGeometria() la decodifica a pedido.
(function (G) {
  'use strict';
  const FIRMA = 'sc6969';
  const LIMITES = Object.freeze({
    maxBytes: 2 ** 31 - 1,          // el formato guarda longitudes en i32/u32; AC no carga más de 2 GB
    maxTexturas: 20000, maxMateriales: 20000, maxPropiedades: 256, maxMapas: 64,
    maxNodos: 2000000, maxHijos: 1000000, maxProfundidad: 256, maxHuesos: 1024,
    maxVerticesMalla: 4000000,      // 16 bits de índice: AC usa ≤ 65 535; se acepta más para diagnosticar, no para cargar
    maxVerticesTotal: 200000000, maxIndicesMalla: 60000000,
    maxCadena: 65536, maxTexturaBytes: 1024 * 1048576,
    cederCadaMs: 16,                // leerAsync: cada cuánto se devuelve el hilo (cancelación y UI)
  });
  const TAM_VERTICE = 44, TAM_VERTICE_HUESOS = 76;
  const CLASES = { 1: 'base', 2: 'malla', 3: 'malla_huesos' };

  class KN5Error extends Error {
    constructor(codigo, mensaje, info) {
      super(mensaje); this.name = 'KN5Error'; this.codigo = codigo;
      if (info) { if (info.offset != null) this.offset = info.offset; if (info.ruta) this.ruta = info.ruta; }
    }
  }
  const aU8 = b => {
    if (b instanceof Uint8Array) return b;
    if (b instanceof ArrayBuffer) return new Uint8Array(b);
    if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    throw new KN5Error('ENTRADA', 'El KN5 tiene que llegar como bytes (ArrayBuffer/Uint8Array/Buffer).');
  };
  const decUtf8 = new TextDecoder('utf-8', { fatal: true }), decLoose = new TextDecoder('utf-8');

  // ---------- lectura binaria con límites ----------
  class Cursor {
    constructor(u8, lim, signal) { this.buf = u8; this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); this.p = 0; this.n = u8.length; this.lim = lim; this.signal = signal; this.ruta = ''; this.avisos = []; this.pasos = 0; }
    err(codigo, msg) { return new KN5Error(codigo, `${msg} (byte ${this.p}${this.ruta ? ', ' + this.ruta : ''})`, { offset: this.p, ruta: this.ruta }); }
    quedan() { return this.n - this.p; }
    need(k, que) { if (k < 0 || this.p + k > this.n) throw this.err('TRUNCADO', `Archivo cortado: faltan ${this.p + k - this.n} bytes para ${que}`); }
    i32(q) { this.need(4, q || 'un entero'); const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
    u32(q) { this.need(4, q || 'un entero'); const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
    u8(q) { this.need(1, q || 'un byte'); return this.buf[this.p++]; }
    f32(q) { this.need(4, q || 'un número'); const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
    fs(k, q) { this.need(4 * k, q); const o = new Array(k); for (let i = 0; i < k; i++) { o[i] = this.dv.getFloat32(this.p, true); this.p += 4; } return o; }
    // conteo: entero ≥ 0, ≤ límite y que entre en lo que queda del archivo con el tamaño mínimo de cada elemento
    cuenta(q, max, minTam) {
      const v = this.i32(q);
      if (v < 0) throw this.err('ESTRUCTURA', `Cantidad negativa de ${q} (${v})`);
      if (v > max) throw this.err('LIMITE', `Demasiados ${q}: ${v} (límite ${max})`);
      if (minTam && v * minTam > this.quedan()) throw this.err('TRUNCADO', `${v} ${q} no entran en los ${this.quedan()} bytes que quedan`);
      return v;
    }
    str(q, dueño, campo) {
      const n = this.i32('el largo de ' + q);
      if (n < 0 || n > this.lim.maxCadena) throw this.err('ESTRUCTURA', `Texto de ${q} con largo inválido (${n})`);
      this.need(n, q);
      const b = this.buf.subarray(this.p, this.p + n); this.p += n;
      try { return decUtf8.decode(b); } catch (_) {
        const t = decLoose.decode(b);
        if (dueño) { (dueño.__crudo || (Object.defineProperty(dueño, '__crudo', { value: {}, enumerable: false }), dueño.__crudo))[campo] = { texto: t, bytes: b.slice() }; }
        this.avisos.push({ tipo: 'texto no UTF-8', detalle: `${q}: «${t}» (se conserva el original al reescribir)` });
        return t;
      }
    }
    abortar() { if (this.signal && this.signal.aborted) throw new KN5Error('CANCELADO', 'Importación cancelada.'); }
  }

  // ---------- cabeceras de imagen (sin decodificar píxeles) ----------
  const FOURCC = new Set(['DXT1', 'DXT2', 'DXT3', 'DXT4', 'DXT5', 'ATI1', 'ATI2', 'BC4U', 'BC4S', 'BC5U', 'BC5S', 'DX10']);
  const DXGI = { 28: 'RGBA8', 29: 'RGBA8_SRGB', 71: 'BC1', 72: 'BC1_SRGB', 74: 'BC2', 77: 'BC3', 78: 'BC3_SRGB', 80: 'BC4', 83: 'BC5', 87: 'BGRA8', 91: 'BGRA8_SRGB', 95: 'BC6H_UF16', 98: 'BC7', 99: 'BC7_SRGB', 10: 'RGBA16F', 2: 'RGBA32F' };
  function imagenInfo(u8) {
    const n = u8.length, dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (n >= 4 && u8[0] === 0x44 && u8[1] === 0x44 && u8[2] === 0x53 && u8[3] === 0x20) { // 'DDS '
      if (n < 128) return { tipo: 'DDS', valida: false, problema: 'cabecera DDS cortada' };
      const alto = dv.getUint32(12, true), ancho = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true));
      const pfFlags = dv.getUint32(80, true), cc = String.fromCharCode(u8[84], u8[85], u8[86], u8[87]);
      let formato, bpb = 0, bpp = 0;
      if (pfFlags & 4 && FOURCC.has(cc)) {
        formato = cc;
        if (cc === 'DX10') { if (n < 148) return { tipo: 'DDS', valida: false, problema: 'cabecera DX10 cortada', ancho, alto }; const f = dv.getUint32(128, true); formato = 'DX10:' + (DXGI[f] || f); bpb = /BC1|BC4/.test(formato) ? 8 : /BC/.test(formato) ? 16 : 0; if (!bpb) bpp = /32F/.test(formato) ? 16 : /16F/.test(formato) ? 8 : 4; }
        else bpb = /DXT1|ATI1|BC4/.test(cc) ? 8 : 16;
      } else if (pfFlags & 4) formato = 'FOURCC:' + cc.replace(/[^\x20-\x7e]/g, '?');
      else { const bits = dv.getUint32(88, true), rm = dv.getUint32(92, true), am = dv.getUint32(104, true); bpp = bits >> 3; formato = bits === 32 ? (rm === 0xff ? 'RGBA8' : 'BGRA8') + (am ? '' : 'X') : bits === 24 ? 'RGB8' : bits === 8 ? 'L8' : 'SIN_COMPRIMIR_' + bits; }
      const cab = formato.startsWith('DX10') ? 148 : 128;
      const esperado = bpb ? Math.max(1, Math.ceil(ancho / 4)) * Math.max(1, Math.ceil(alto / 4)) * bpb : ancho * alto * bpp;
      const r = { tipo: 'DDS', formato, ancho, alto, mipmaps: mips, valida: true };
      if (!ancho || !alto || ancho > 32768 || alto > 32768) { r.valida = false; r.problema = `dimensiones inválidas ${ancho}×${alto}`; }
      else if (esperado && n - cab < esperado) { r.valida = false; r.problema = `datos cortados (${n - cab} de ${esperado} bytes del primer nivel)`; }
      return r;
    }
    if (n >= 24 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return { tipo: 'PNG', formato: 'PNG', ancho: dv.getUint32(16), alto: dv.getUint32(20), mipmaps: 1, valida: true };
    if (n >= 4 && u8[0] === 0xff && u8[1] === 0xd8) { // JPEG: buscar SOF0..SOF15 (salvo DHT/JPG/DAC)
      let p = 2; const fin = Math.min(n, 1 << 20); // la SOF va al principio: no se recorre una imagen enorme
      while (p + 9 < fin) { if (u8[p] !== 0xff) { p++; continue; } const m = u8[p + 1]; const L = dv.getUint16(p + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { tipo: 'JPG', formato: 'JPG', alto: dv.getUint16(p + 5), ancho: dv.getUint16(p + 7), mipmaps: 1, valida: true };
        p += 2 + L; }
      return { tipo: 'JPG', formato: 'JPG', valida: false, problema: 'sin cabecera SOF' };
    }
    return { tipo: 'desconocido', formato: '?', valida: false, problema: 'no es DDS, PNG ni JPG' };
  }

  // ---------- matrices (fila mayor, vector fila: p' = p · M; traslación en M[12..14]) ----------
  const IDENT = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function mul(a, b) { const r = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]; r[i * 4 + j] = s; } return r; }
  const punto = (m, x, y, z) => [x * m[0] + y * m[4] + z * m[8] + m[12], x * m[1] + y * m[5] + z * m[9] + m[13], x * m[2] + y * m[6] + z * m[10] + m[14]];
  function bboxPorMatriz(bb, m) {
    if (!bb) return null; const o = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let k = 0; k < 8; k++) { const p = punto(m, k & 1 ? bb.max[0] : bb.min[0], k & 2 ? bb.max[1] : bb.min[1], k & 4 ? bb.max[2] : bb.min[2]); for (let a = 0; a < 3; a++) { if (p[a] < o.min[a]) o.min[a] = p[a]; if (p[a] > o.max[a]) o.max[a] = p[a]; } }
    return o;
  }
  // AC (Y arriba, Z sur) → generador (X este, Y norte, Z arriba). Inversa exacta de lo que escribe buildKN5 (X=x, Y=z, Z=-y).
  const aGenerador = p => [p[0], -p[2], p[1]];
  const desdeGenerador = p => [p[0], p[2], -p[1]];

  // ---------- lectura ----------
  function opciones(opts) { const o = opts || {}; return { lim: Object.assign({}, LIMITES, o.limites || {}), signal: o.signal || null, permitirVersion: !!o.permitirVersionDesconocida }; }

  function* pasos(u8, opts) {
    const { lim, signal, permitirVersion } = opciones(opts);
    if (u8.length > lim.maxBytes) throw new KN5Error('LIMITE', `El archivo pesa ${u8.length} bytes; el límite es ${lim.maxBytes}.`);
    if (u8.length < 10) throw new KN5Error('TRUNCADO', `El archivo es demasiado chico para ser un KN5 (${u8.length} bytes).`, { offset: 0 });
    for (let i = 0; i < 6; i++) if (u8[i] !== FIRMA.charCodeAt(i)) throw new KN5Error('FIRMA', 'No es un KN5: falta la firma «sc6969» al principio del archivo.', { offset: 0 });
    const c = new Cursor(u8, lim, signal); c.p = 6;
    const version = c.i32('la versión');
    if (version !== 5 && version !== 6 && !(permitirVersion && version > 6 && version < 100)) throw new KN5Error('VERSION', `Versión de KN5 no soportada: ${version} (se leen 5 y 6).`, { offset: 6 });
    const extra = version > 5 ? c.i32('el campo extra de la cabecera') : null;
    const M = { version, extra, bytes: u8.length, texturas: [], materiales: [], raiz: null, nodos: [], mallas: [], avisos: c.avisos };
    Object.defineProperty(M, 'fuente', { value: u8, enumerable: false });
    // texturas: solo posición y cabecera
    const nTex = c.cuenta('texturas', lim.maxTexturas, 12);
    const porNombre = new Map();
    for (let i = 0; i < nTex; i++) {
      c.ruta = `textura ${i}`; const t = { activa: c.i32('textura activa') };
      t.nombre = c.str('nombre de textura', t, 'nombre'); c.ruta = `textura «${t.nombre}»`;
      const L = c.u32('el largo de la textura');
      if (L > lim.maxTexturaBytes) throw c.err('LIMITE', `Textura de ${L} bytes (límite ${lim.maxTexturaBytes})`);
      c.need(L, 'los datos de la textura');
      t.offset = c.p; t.longitud = L; c.p += L;
      t.imagen = imagenInfo(u8.subarray(t.offset, t.offset + L)); // vista sin copia: solo se lee la cabecera
      if (!t.imagen.valida) c.avisos.push({ tipo: 'textura ilegible', detalle: `${t.nombre}: ${t.imagen.problema}` });
      if (porNombre.has(t.nombre)) c.avisos.push({ tipo: 'textura duplicada', detalle: t.nombre });
      else porNombre.set(t.nombre, i);
      M.texturas.push(t); c.abortar();
      if ((i & 255) === 255) yield;
    }
    // materiales
    const nMat = c.cuenta('materiales', lim.maxMateriales, 22);
    for (let i = 0; i < nMat; i++) {
      c.ruta = `material ${i}`; const m = {};
      m.nombre = c.str('nombre de material', m, 'nombre'); c.ruta = `material «${m.nombre}»`;
      m.shader = c.str('shader', m, 'shader'); m.blend = c.u8('blend'); m.alphaTest = c.u8('alphaTest'); m.depth = c.i32('depth');
      const nP = c.cuenta('propiedades', lim.maxPropiedades, 44); m.props = [];
      for (let k = 0; k < nP; k++) { const p = {}; p.nombre = c.str('nombre de propiedad', p, 'nombre'); p.a = c.f32(); p.b = c.fs(2); p.c = c.fs(3); p.d = c.fs(4); m.props.push(p); }
      const nM = c.cuenta('mapas de textura', lim.maxMapas, 12); m.maps = [];
      for (let k = 0; k < nM; k++) { const t = {}; t.nombre = c.str('nombre de mapa', t, 'nombre'); t.slot = c.i32('slot'); t.textura = c.str('textura del mapa', t, 'textura'); m.maps.push(t); }
      M.materiales.push(m); c.abortar();
    }
    // nodos (iterativo con pila explícita: un archivo malicioso no puede agotar la pila de JS)
    let totalV = 0;
    const leerNodo = (padre, prof) => {
      const n = { id: null, clase: c.i32('la clase de nodo') };
      if (!CLASES[n.clase]) throw c.err('ESTRUCTURA', `Clase de nodo desconocida: ${n.clase}`);
      n.nombre = c.str('nombre de nodo', n, 'nombre');
      c.ruta = (padre ? padre.ruta + '/' : '') + n.nombre;
      const nh = c.i32('cantidad de hijos');
      if (nh < 0 || nh > lim.maxHijos) throw c.err('ESTRUCTURA', `Cantidad de hijos inválida: ${nh}`);
      if (nh > 0 && n.clase !== 1) throw c.err('ESTRUCTURA', `La malla «${n.nombre}» declara ${nh} hijos (solo los nodos base pueden tener)`);
      if (nh * 10 > c.quedan()) throw c.err('TRUNCADO', `${nh} hijos no entran en los ${c.quedan()} bytes que quedan`);
      n.activo = c.u8('activo'); n.hijos = []; n.nHijos = nh; n.profundidad = prof;
      Object.defineProperty(n, 'padre', { value: padre, enumerable: false, writable: true });
      Object.defineProperty(n, 'ruta', { value: c.ruta, enumerable: false, writable: true });
      if (n.clase === 1) { n.matriz = c.fs(16, 'la matriz'); n.mundo = padre ? mul(n.matriz, padre.mundo) : n.matriz.slice(); if (!n.matriz.every(Number.isFinite)) c.avisos.push({ tipo: 'matriz no finita', detalle: c.ruta }); }
      else {
        n.mundo = padre ? padre.mundo : IDENT.slice();
        n.sombras = c.u8(); n.visible = c.u8(); n.transparente = c.u8();
        if (n.clase === 3) { const nb = c.cuenta('huesos', lim.maxHuesos, 68); n.huesos = []; for (let k = 0; k < nb; k++) { const h = {}; h.nombre = c.str('nombre de hueso', h, 'nombre'); h.matriz = c.fs(16, 'la matriz del hueso'); n.huesos.push(h); } }
        const tam = n.clase === 3 ? TAM_VERTICE_HUESOS : TAM_VERTICE;
        const nv = c.u32('la cantidad de vértices');
        if (nv > lim.maxVerticesMalla) throw c.err('LIMITE', `Malla con ${nv} vértices (límite ${lim.maxVerticesMalla})`);
        totalV += nv; if (totalV > lim.maxVerticesTotal) throw c.err('LIMITE', `Más de ${lim.maxVerticesTotal} vértices en total`);
        c.need(nv * tam, `${nv} vértices`); n.vOff = c.p; n.nv = nv; n.tamVertice = tam; c.p += nv * tam;
        const ni = c.u32('la cantidad de índices');
        if (ni > lim.maxIndicesMalla) throw c.err('LIMITE', `Malla con ${ni} índices (límite ${lim.maxIndicesMalla})`);
        c.need(ni * 2, `${ni} índices`); n.iOff = c.p; n.ni = ni; c.p += ni * 2;
        n.material = c.u32('el material'); n.capa = c.u32('la capa');
        if (n.clase === 2) { n.lodIn = c.f32(); n.lodOut = c.f32(); n.centro = c.fs(3); n.radio = c.f32(); n.renderizable = c.u8(); }
        else { c.need(8, 'los 8 bytes finales de la malla con huesos'); n.misterio = u8.slice(c.p, c.p + 8); c.p += 8; }
        // validaciones de contenido (avisos: el archivo se puede inventariar igual)
        if (n.material >= M.materiales.length) c.avisos.push({ tipo: 'material inválido', detalle: `${c.ruta}: material ${n.material} de ${M.materiales.length}` });
        if (ni % 3) c.avisos.push({ tipo: 'índices no múltiplo de 3', detalle: c.ruta });
        if (nv > 65535) c.avisos.push({ tipo: 'malla > 65535 vértices', detalle: `${c.ruta} (${nv})` });
        const dv = c.dv; let maxI = 0;
        for (let k = 0, q = n.iOff; k < ni; k++, q += 2) { const v = dv.getUint16(q, true); if (v > maxI) maxI = v; }
        if (ni && maxI >= nv) c.avisos.push({ tipo: 'índice fuera de rango', detalle: `${c.ruta}: índice ${maxI} con ${nv} vértices` });
        n.indicesValidos = !(ni && maxI >= nv) && ni % 3 === 0;
        // bbox local en una pasada, sin copiar
        let mn0 = Infinity, mn1 = Infinity, mn2 = Infinity, mx0 = -Infinity, mx1 = -Infinity, mx2 = -Infinity, malos = 0;
        for (let k = 0, q = n.vOff; k < nv; k++, q += tam) {
          const x = dv.getFloat32(q, true), y = dv.getFloat32(q + 4, true), z = dv.getFloat32(q + 8, true);
          if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) { malos++; continue; }
          if (x < mn0) mn0 = x; if (x > mx0) mx0 = x; if (y < mn1) mn1 = y; if (y > mx1) mx1 = y; if (z < mn2) mn2 = z; if (z > mx2) mx2 = z;
        }
        if (malos) c.avisos.push({ tipo: 'valores NaN/inf', detalle: `${c.ruta}: ${malos} vértices` });
        n.bboxLocal = mn0 <= mx0 ? { min: [mn0, mn1, mn2], max: [mx0, mx1, mx2] } : null;
        n.bboxMundo = bboxPorMatriz(n.bboxLocal, n.mundo);
        if (!nv || !ni) c.avisos.push({ tipo: 'malla vacía', detalle: c.ruta });
      }
      return n;
    };
    // pila: [nodo, hijosPendientes]
    c.ruta = 'nodo raíz'; c.need(4, 'el nodo raíz');
    const raiz = leerNodo(null, 0); M.raiz = raiz;
    const pila = [[raiz, raiz.nHijos]], hermanos = new Map();
    const registrar = n => {
      // ID estable: ruta de nombres + n.º de aparición entre hermanos con el mismo nombre (no depende del orden global)
      const k = (n.padre ? n.padre.id : '') + '/' + n.nombre, rep = hermanos.get(k) || 0; hermanos.set(k, rep + 1);
      n.id = rep ? `${k}#${rep}` : k; n.indice = M.nodos.length; M.nodos.push(n); if (n.clase !== 1) M.mallas.push(n);
    };
    registrar(raiz);
    let t0 = Date.now();
    while (pila.length) {
      const top = pila[pila.length - 1];
      if (top[1] === 0) { pila.pop(); continue; }
      top[1]--;
      if (pila.length > lim.maxProfundidad) throw c.err('LIMITE', `Jerarquía de más de ${lim.maxProfundidad} niveles`);
      if (M.nodos.length >= lim.maxNodos) throw c.err('LIMITE', `Más de ${lim.maxNodos} nodos`);
      const h = leerNodo(top[0], pila.length); top[0].hijos.push(h); registrar(h);
      if (h.nHijos) pila.push([h, h.nHijos]);
      if ((++c.pasos & 63) === 0) { c.abortar(); if (Date.now() - t0 >= lim.cederCadaMs) { yield; t0 = Date.now(); } }
    }
    for (const n of M.nodos) delete n.nHijos;
    c.ruta = '';
    if (c.p !== u8.length) c.avisos.push({ tipo: 'bytes sobrantes', detalle: `${u8.length - c.p} bytes después del último nodo (se conservan al reescribir)` });
    Object.defineProperty(M, 'cola', { value: c.p < u8.length ? { offset: c.p, longitud: u8.length - c.p } : null, enumerable: false });
    // referencias de texturas
    const sinMayus = new Map(M.texturas.map((t, i) => [t.nombre.toLowerCase(), i]));
    for (const m of M.materiales) for (const mp of m.maps) {
      if (porNombre.has(mp.textura)) mp.indiceTextura = porNombre.get(mp.textura);
      else if (sinMayus.has(mp.textura.toLowerCase())) { mp.indiceTextura = sinMayus.get(mp.textura.toLowerCase()); c.avisos.push({ tipo: 'textura con otras mayúsculas', detalle: `${m.nombre}.${mp.nombre} → ${mp.textura}` }); }
      else { mp.indiceTextura = -1; c.avisos.push({ tipo: 'textura faltante', detalle: `${m.nombre}.${mp.nombre} → ${mp.textura}` }); }
    }
    return M;
  }

  function leer(bytes, opts) { const it = pasos(aU8(bytes), opts); for (;;) { const r = it.next(); if (r.done) return r.value; } }
  // Igual que leer() pero devuelve el hilo cada ~16 ms (UI fluida y cancelación con opts.signal mientras lee).
  async function leerAsync(bytes, opts) {
    const it = pasos(aU8(bytes), opts), ceder = typeof setImmediate === 'function' ? () => new Promise(r => setImmediate(r)) : () => new Promise(r => setTimeout(r, 0));
    for (;;) { const r = it.next(); if (r.done) return r.value; await ceder(); if (opts && opts.signal && opts.signal.aborted) throw new KN5Error('CANCELADO', 'Importación cancelada.'); }
  }

  // ---------- acceso diferido ----------
  // Bytes de una textura (vista, sin copiar). Solo cuando se va a mostrar o exportar.
  function textura(M, t) { const x = typeof t === 'number' ? M.texturas[t] : typeof t === 'string' ? M.texturas.find(y => y.nombre === t) : t; return x ? M.fuente.subarray(x.offset, x.offset + x.longitud) : null; }
  // Geometría de una malla decodificada a arreglos tipados (posiciones, normales, UV, tangentes, índices; pesos/huesos en clase 3).
  function mallaGeometria(M, n) {
    const dv = new DataView(M.fuente.buffer, M.fuente.byteOffset, M.fuente.byteLength), nv = n.nv, tam = n.tamVertice;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), tan = new Float32Array(nv * 3);
    const pesos = n.clase === 3 ? new Float32Array(nv * 4) : null, huesos = n.clase === 3 ? new Float32Array(nv * 4) : null;
    for (let i = 0, q = n.vOff; i < nv; i++, q += tam) {
      for (let a = 0; a < 3; a++) { pos[i * 3 + a] = dv.getFloat32(q + a * 4, true); nor[i * 3 + a] = dv.getFloat32(q + 12 + a * 4, true); tan[i * 3 + a] = dv.getFloat32(q + 32 + a * 4, true); }
      uv[i * 2] = dv.getFloat32(q + 24, true); uv[i * 2 + 1] = dv.getFloat32(q + 28, true);
      if (pesos) for (let a = 0; a < 4; a++) { pesos[i * 4 + a] = dv.getFloat32(q + 44 + a * 4, true); huesos[i * 4 + a] = dv.getFloat32(q + 60 + a * 4, true); }
    }
    const idx = new Uint16Array(n.ni); for (let k = 0; k < n.ni; k++) idx[k] = dv.getUint16(n.iOff + k * 2, true);
    return { pos, nor, uv, tan, idx, pesos, huesos };
  }

  // ---------- puente al generador ----------
  // Mallas del KN5 → formato de malla del generador ({ name, mat, v, f, uv }, coordenadas X este / Y norte / Z arriba), con la
  // transformación de mundo ya aplicada (la jerarquía se aplana). Es lo que necesita buildKN5 o el editor para regenerar.
  // Inverso exacto de lo que escribe buildKN5: posición (x, y, z)_AC → (x, -z, y); UV (u, 1 - v). El cambio de ejes es una
  // rotación (determinante +1): el orden de los vértices de cada cara se conserva. Se pierden normales/tangentes (el
  // generador las recalcula), la jerarquía y los pesos de huesos: las mallas con huesos se OMITEN y se informan.
  function mallasParaGenerador(M, opts) {
    const o = opts || {}, mallas = [], omitidas = [], vacios = [];
    for (const n of M.mallas) {
      if (n.clase === 3 && !o.incluirHuesos) { omitidas.push({ id: n.id, motivo: 'malla con huesos (animada): el generador no la representa' }); continue; }
      if (!n.indicesValidos) { omitidas.push({ id: n.id, motivo: 'índices inválidos' }); continue; }
      const g = mallaGeometria(M, n), W = n.mundo, v = new Array(n.nv), uv = new Array(n.nv), f = new Array(n.ni / 3);
      for (let i = 0; i < n.nv; i++) { v[i] = aGenerador(punto(W, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2])); uv[i] = [g.uv[i * 2], 1 - g.uv[i * 2 + 1]]; }
      for (let k = 0; k < f.length; k++) f[k] = [g.idx[k * 3], g.idx[k * 3 + 1], g.idx[k * 3 + 2]];
      const mat = M.materiales[n.material];
      const x = { name: n.nombre, mat: mat ? mat.nombre : null, v, f, uv, origen: n.id };
      if (n.clase === 2 && (n.lodIn || n.lodOut)) x.lod = [n.lodIn, n.lodOut];
      if (n.visible === 0) x.physOnly = true;
      mallas.push(x);
    }
    for (const n of M.nodos) if (n.clase === 1 && /^AC_/.test(n.nombre)) { const W = n.mundo; vacios.push([n.nombre, aGenerador([W[12], W[13], W[14]]), [W[8], -W[10]]]); }
    return { mallas, omitidas, vacios };
  }

  // ---------- superficies físicas (surfaces.ini) ----------
  function leerIni(texto) {
    const out = []; let cur = null;
    for (const linea of String(texto || '').split(/\r?\n/)) {
      const l = linea.replace(/[;].*$/, '').trim(); if (!l) continue;
      const s = /^\[([^\]]{1,128})\]$/.exec(l); if (s) { cur = { seccion: s[1].trim(), claves: {} }; out.push(cur); continue; }
      const kv = /^([^=]{1,128})=(.*)$/.exec(l); if (kv && cur) cur.claves[kv[1].trim().toUpperCase()] = kv[2].trim().slice(0, 4096);
    }
    return out;
  }
  function leerSurfaces(texto) { return leerIni(texto).filter(s => /^SURFACE_\d+$/i.test(s.seccion) && s.claves.KEY).map(s => ({ seccion: s.seccion, key: s.claves.KEY, friction: s.claves.FRICTION != null ? +s.claves.FRICTION : null, damping: s.claves.DAMPING != null ? +s.claves.DAMPING : null, valida: s.claves.IS_VALID_TRACK, claves: s.claves })); }
  // Nombre de malla → superficie física. AC asocia una malla a la física si el nombre empieza con dígitos y sigue con la KEY
  // de surfaces.ini (ej. 1ROAD, 10002GRASS). Con surfaces.ini se elige la KEY más larga que coincida (recuperado);
  // sin surfaces.ini solo se puede INFERIR la clave por las mayúsculas que siguen a los dígitos.
  // AC trae superficies por defecto en system/data/surfaces.ini (ROAD, GRASS, KERB, SAND) y WALL es especial (colisión):
  // una pista real (ej. drift de Kunos) puede nombrar 1ROAD/1GRASS/1WALL sin definirlas en su propio surfaces.ini.
  const KEYS_SISTEMA_AC = Object.freeze(['ROAD', 'GRASS', 'KERB', 'SAND', 'WALL']);
  function superficieDeNombre(nombre, keys) {
    const m = /^(\d+)(.*)$/.exec(String(nombre)); if (!m) return null;
    const resto = m[2], mejorDe = ks => { let mejor = null; for (const k of ks) if (resto.startsWith(k) && (!mejor || k.length > mejor.length)) mejor = k; return mejor; };
    if (keys && keys.length) {
      const k = mejorDe(keys); if (k) return { numero: +m[1], key: k, certeza: 'recuperado' };
      const s = mejorDe(KEYS_SISTEMA_AC); if (s) return { numero: +m[1], key: s, certeza: 'sistema AC' };
      return { numero: +m[1], key: null, certeza: 'sin KEY en surfaces.ini' };
    }
    const k = /^[A-Z][A-Z_-]*?(?=_\d+$|$)|^[A-Z][A-Z-]*/.exec(resto); return k ? { numero: +m[1], key: k[0].replace(/-+$/, ''), certeza: 'inferido' } : null;
  }
  const NODOS_AC = /^AC_(START|PIT|HOTLAP_START|TIME|AB_START|AB_FINISH|CREW|POBJECT|AUDIO|OBJECT)/;

  // ---------- inventario (JSON plano, apto para guardar y mostrar) ----------
  function inventario(M, opts) {
    const o = opts || {}, keys = o.surfaces ? leerSurfaces(o.surfaces).map(s => s.key) : null;
    const usos = M.texturas.map(() => []);
    M.materiales.forEach(m => m.maps.forEach(mp => { if (mp.indiceTextura >= 0) usos[mp.indiceTextura].push(`${m.nombre}.${mp.nombre}`); }));
    const bb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    let tris = 0, verts = 0;
    const mallas = M.mallas.map(n => {
      verts += n.nv; tris += Math.floor(n.ni / 3);
      if (n.bboxMundo) for (let a = 0; a < 3; a++) { bb.min[a] = Math.min(bb.min[a], n.bboxMundo.min[a]); bb.max[a] = Math.max(bb.max[a], n.bboxMundo.max[a]); }
      const mat = M.materiales[n.material];
      return { id: n.id, nombre: n.nombre, clase: CLASES[n.clase], material: mat ? mat.nombre : null, vertices: n.nv, triangulos: Math.floor(n.ni / 3),
        visible: !!n.visible, sombras: !!n.sombras, transparente: !!n.transparente, activo: !!n.activo,
        lod: n.clase === 2 ? [n.lodIn, n.lodOut] : null, esfera: n.clase === 2 ? { centro: n.centro, radio: n.radio } : null,
        bboxLocal: n.bboxLocal, bboxMundo: n.bboxMundo, superficie: superficieDeNombre(n.nombre, keys), huesos: n.huesos ? n.huesos.length : 0, indicesValidos: n.indicesValidos };
    });
    return {
      formato: 'kn5', version: M.version, extra: M.extra, bytes: M.bytes,
      conteos: { texturas: M.texturas.length, materiales: M.materiales.length, nodos: M.nodos.length, mallas: M.mallas.length, mallasConHuesos: M.mallas.filter(n => n.clase === 3).length, vertices: verts, triangulos: tris },
      bbox: verts ? bb : null,
      texturas: M.texturas.map((t, i) => ({ nombre: t.nombre, bytes: t.longitud, tipo: t.imagen.tipo, formato: t.imagen.formato, ancho: t.imagen.ancho || null, alto: t.imagen.alto || null, mipmaps: t.imagen.mipmaps || null, valida: t.imagen.valida, usadaPor: usos[i] })),
      materiales: M.materiales.map(m => ({ nombre: m.nombre, shader: m.shader, blend: m.blend, alphaTest: !!m.alphaTest, depth: m.depth, propiedades: Object.fromEntries(m.props.map(p => [p.nombre, p.a])), mapas: m.maps.map(mp => ({ nombre: mp.nombre, slot: mp.slot, textura: mp.textura, existe: mp.indiceTextura >= 0 })) })),
      nodos: M.nodos.map(n => ({ id: n.id, nombre: n.nombre, clase: CLASES[n.clase], padre: n.padre ? n.padre.id : null, hijos: n.hijos.length, matriz: n.matriz || null, mundo: n.clase === 1 ? n.mundo : null, especialAC: NODOS_AC.test(n.nombre) })),
      mallas, avisos: M.avisos.slice(),
    };
  }

  // ---------- carpeta de la pista: archivos asociados y modo de importación ----------
  // entradas: [{ ruta, bytes?, texto? }] (ruta relativa a la carpeta elegida; texto solo para .ini/.json chicos).
  // Rutas absolutas, con '..', unidades de Windows o caracteres de control se RECHAZAN (path traversal).
  function rutaSegura(r) {
    const s = String(r == null ? '' : r).replace(/\\/g, '/');
    if (!s || s.length > 1024 || /[\x00-\x1f]/.test(s) || /^\//.test(s) || /^[A-Za-z]:/.test(s) || s.split('/').some(x => x === '..')) return null;
    return s.split('/').filter(x => x && x !== '.').join('/');
  }
  function analizarCarpeta(entradas) {
    const r = { kn5: [], texturas: [], surfaces: [], models: [], extConfig: [], lua: [], proyecto: [], recorridos: [], ai: [], datos: [], otros: [], rechazados: [], avisos: [] };
    for (const e of entradas || []) {
      const ruta = rutaSegura(e && e.ruta); if (!ruta) { r.rechazados.push(String(e && e.ruta).slice(0, 200)); continue; }
      const low = ruta.toLowerCase(), base = low.split('/').pop(), x = { ruta, bytes: e.bytes != null ? e.bytes : null };
      if (base.endsWith('.kn5')) r.kn5.push(x);
      else if (/\.(dds|png|jpe?g)$/.test(base)) r.texturas.push(x);
      else if (base === 'surfaces.ini') r.surfaces.push(Object.assign(x, { superficies: e.texto != null ? leerSurfaces(e.texto).map(s => s.key) : null }));
      else if (/^models(_[^/]+)?\.ini$/.test(base)) r.models.push(Object.assign(x, { archivos: e.texto != null ? leerIni(e.texto).map(s => s.claves.FILE).filter(Boolean) : null }));
      else if (base === 'ext_config.ini') r.extConfig.push(x);
      else if (base.endsWith('.lua')) r.lua.push(Object.assign(x, { estado: 'desactivado (no se ejecuta)' }));
      else if (base.endsWith('.pista.json') || base.endsWith('.rallyproject')) {
        let app = null; if (e.texto != null) { try { const j = JSON.parse(e.texto); app = j && typeof j === 'object' ? j.app || null : null; } catch (er) { r.avisos.push(`${ruta}: JSON ilegible (${er.message})`); } }
        r.proyecto.push(Object.assign(x, { app, delGenerador: app === 'generador-de-pistas' }));
      }
      else if (/\.(gpx|kml|kmz|geojson)$/.test(base)) r.recorridos.push(x);
      else if (/\.ai$/.test(base)) r.ai.push(x);
      else if (/\.(ini|json|rc-notes)$/.test(base)) r.datos.push(x);
      else r.otros.push(x);
    }
    // KN5 principal: el que nombran los models*.ini; si no hay, el más grande
    const nombrados = new Set(r.models.flatMap(m => m.archivos || []).map(f => f.replace(/\\/g, '/').toLowerCase().split('/').pop()));
    const cand = r.kn5.filter(k => nombrados.has(k.ruta.toLowerCase().split('/').pop()));
    const principal = (cand.length ? cand : r.kn5).slice().sort((a, b) => (b.bytes || 0) - (a.bytes || 0))[0] || null;
    r.principal = principal ? principal.ruta : null;
    r.adicionales = r.kn5.filter(k => k !== principal).map(k => k.ruta);
    const proy = r.proyecto.find(p => p.delGenerador);
    r.modo = proy ? 'A' : 'B';
    r.motivoModo = proy ? `Se encontró el proyecto del generador «${proy.ruta}»: se recuperan sus parámetros.` : r.proyecto.length ? 'Hay un archivo de proyecto pero no es del generador: se reconstruye desde el KN5.' : 'No hay proyecto original: se reconstruye desde el KN5 (modo solo KN5).';
    if (!r.kn5.length) r.avisos.push('No hay ningún .kn5 en la carpeta.');
    if (r.lua.length) r.avisos.push(`${r.lua.length} script(s) Lua: se analizan como texto y quedan desactivados.`);
    if (r.rechazados.length) r.avisos.push(`${r.rechazados.length} ruta(s) rechazadas por inseguras.`);
    return r;
  }

  // Estado de cada textura que usan los materiales: embebida en el KN5, externa (archivo de la carpeta con el mismo nombre)
  // o faltante. inv = inventario(M); carpeta = analizarCarpeta(...) (opcional).
  function resolverTexturas(inv, carpeta) {
    const ext = new Map(); for (const t of (carpeta && carpeta.texturas) || []) { const b = t.ruta.split('/').pop().toLowerCase(); if (!ext.has(b)) ext.set(b, t.ruta); }
    const out = [];
    for (const m of inv.materiales) for (const mp of m.mapas) {
      const r = { material: m.nombre, mapa: mp.nombre, textura: mp.textura };
      if (mp.existe) r.estado = 'embebida';
      else { const k = mp.textura.replace(/\\/g, '/').split('/').pop().toLowerCase(); if (ext.has(k)) { r.estado = 'externa'; r.ruta = ext.get(k); } else r.estado = 'faltante'; }
      out.push(r);
    }
    return out;
  }

  const API = { KEYS_SISTEMA_AC, resolverTexturas, FIRMA, LIMITES, KN5Error, leer, leerAsync, inventario, textura, mallaGeometria, imagenInfo, leerIni, leerSurfaces, superficieDeNombre, analizarCarpeta, mallasParaGenerador, rutaSegura, mul, punto, IDENT, aGenerador, desdeGenerador, TAM_VERTICE, TAM_VERTICE_HUESOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.KN5LECTOR = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
