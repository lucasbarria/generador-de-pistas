// ---------- M6-D (mínimo): operaciones locales con previsualización, deshacer y rehacer ----------
// Módulo puro (navegador: window.M6EDICION; Node: require). Opera sobre el proyecto intermedio (m6_proyecto.js) y el
// modelo leído del KN5 (KN5LECTOR.leer), que NO se modifica: las ediciones quedan como overrides del proyecto y la
// geometría editada se calcula a pedido (geometriaEditada) a partir de la original + la lista de operaciones.
//
// Reglas:
//  - Un objeto «desconocido» no se modifica salvo que la llamada lo pida explícitamente (opts.incluirDesconocidos).
//  - Apariencia y física están separadas: cambiar material/textura no toca la KEY ni surfaces.ini; cambiar la superficie
//    física renombra la malla física (<n><KEY>) y/o edita surfaces.ini sin tocar el material.
//  - Una KEY compartida con objetos fuera de la selección no se edita en el lugar: se duplica (KEY nueva) y se avisa.
//  - Las deformaciones (elevar/bajar, profundizar cuneta, peralte) necesitan el eje; tienen transición suave a lo largo
//    del eje (y lateral en la cuneta) y avisan qué objetos vecinos quedan afectados o excluidos.
// Cada operación tiene previsualizar*(…) (no cambia nada) y la versión que aplica (una entrada del historial).
(function (G) {
  'use strict';
  const req = n => (typeof require === 'function' ? require(n) : null);
  const L = G.KN5LECTOR || req('./kn5_lector.js'), P = G.M6PROYECTO || req('./m6_proyecto.js'), EJE = G.M6EJE || req('./m6_eje.js');
  const APOYADOS = new Set(['arbol', 'vegetacion', 'piedra', 'cartel', 'guardarrail', 'edificio']);
  const SUELO = ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano'];
  const MAX_TEXTURA = 64 * 1048576;

  class EdicionError extends Error { constructor(codigo, msg) { super(msg); this.name = 'EdicionError'; this.codigo = codigo; } }

  // ---------- selección ----------
  function seleccion(proy, ids, opts) {
    const o = opts || {}, out = [], excluidos = [];
    for (const id of ids || []) {
      const ob = P.objeto(proy, id); if (!ob) throw new EdicionError('NO_EXISTE', `No existe el objeto «${id}»`);
      if (ob.overrides.eliminado) { excluidos.push({ id, motivo: 'eliminado' }); continue; }
      if (ob.categoria === 'desconocido' && !o.incluirDesconocidos) { excluidos.push({ id, motivo: 'categoría desconocida: no se modifica sin confirmación explícita' }); continue; }
      out.push(ob);
    }
    return { objetos: out, excluidos };
  }
  const todosMateriales = proy => proy.materiales.map(m => m.nombre).concat(proy.materialesNuevos.map(m => m.nombre));

  // ---------- material y textura (solo apariencia) ----------
  function previsualizarMaterial(proy, ids, material, opts) {
    if (!todosMateriales(proy).includes(material)) throw new EdicionError('MATERIAL', `El material «${material}» no existe en el proyecto`);
    const s = seleccion(proy, ids, opts), avisos = [];
    for (const ob of s.objetos) if (!ob.visible) avisos.push(`«${ob.nombre}» es invisible (solo física): cambiarle el material no se ve`);
    return { objetos: s.objetos.map(o => ({ id: o.id, de: o.overrides.material || o.material, a: material })), excluidos: s.excluidos, avisos };
  }
  function cambiarMaterial(proy, ids, material, opts) {
    const pv = previsualizarMaterial(proy, ids, material, opts);
    const e = P.transaccion(proy, 'cambiarMaterial', { ids, material }, `Material «${material}» en ${pv.objetos.length} objeto(s)`, set => {
      for (const x of pv.objetos) { const ob = P.objeto(proy, x.id); set(['objetos', { id: x.id }, 'overrides', 'material'], material === ob.material ? null : material); }
    }, opts);
    return Object.assign(pv, { entrada: e });
  }
  // textura nueva aportada por el usuario (DDS/PNG/JPG validado); los bytes quedan en el almacén, el proyecto guarda la referencia
  function agregarTextura(proy, nombre, bytes, opts) {
    const n = String(nombre || '');
    if (!/^[A-Za-z0-9_. -]{1,96}$/.test(n) || !/\.(dds|png|jpe?g)$/i.test(n)) throw new EdicionError('NOMBRE', `Nombre de textura inválido: «${nombre}» (letras, números, _ . - y extensión .dds/.png/.jpg)`);
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_TEXTURA) throw new EdicionError('TEXTURA', 'La textura tiene que ser un archivo de hasta 64 MB');
    const info = L.imagenInfo(bytes); if (!info.valida) throw new EdicionError('TEXTURA', `La textura «${n}» no es válida: ${info.problema}`);
    if (proy.texturas.some(t => t.nombre.toLowerCase() === n.toLowerCase() && t.origen === 'kn5')) throw new EdicionError('NOMBRE', `Ya hay una textura «${n}» en el KN5: elegí otro nombre`);
    const sha = P.sha256(bytes); P.almacen(proy).set(sha, bytes);
    const avisos = info.tipo !== 'DDS' ? [`«${n}» es ${info.tipo}: AC usa DDS; que cargue ${info.tipo} dentro del KN5 no está verificado`] : [];
    const e = P.transaccion(proy, 'agregarTextura', { nombre: n, sha256: sha }, `Textura «${n}»`, set => {
      const lista = proy.recursos.filter(r => !(r.tipo === 'textura' && r.nombre === n));
      lista.push({ tipo: 'textura', nombre: n, sha256: sha, bytes: bytes.length, formato: info.formato, ancho: info.ancho || null, alto: info.alto || null, origen: 'usuario', redistribuible: true });
      set(['recursos'], lista);
    }, opts);
    return { sha256: sha, info, avisos, entrada: e };
  }
  // cambia un mapa (txDiffuse, txNormal…) SOLO en los objetos elegidos: se crea un material derivado (los demás objetos
  // que usan el material original no cambian)
  function cambiarTextura(proy, ids, mapa, textura, opts) {
    const existe = proy.texturas.some(t => t.nombre === textura && t.estado !== 'faltante') || proy.recursos.some(r => r.tipo === 'textura' && r.nombre === textura);
    if (!existe) throw new EdicionError('TEXTURA', `La textura «${textura}» no está en el KN5 ni entre las agregadas`);
    const s = seleccion(proy, ids, opts), avisos = [], nuevos = [], asignar = [];
    const actuales = proy.materialesNuevos.slice();
    for (const ob of s.objetos) {
      const matAct = ob.overrides.material || ob.material, def = actuales.find(m => m.nombre === matAct);
      const base = def ? def.base : matAct, mapas = Object.assign({}, def ? def.mapas : {}, { [mapa]: textura });
      const mb = proy.materiales.find(m => m.nombre === base); if (!mb) { avisos.push(`«${ob.nombre}» no tiene material legible: se omite`); continue; }
      if (!mb.mapas.some(x => x.nombre === mapa)) avisos.push(`el material «${base}» no tiene el mapa ${mapa}: se agrega (el shader ${mb.shader} puede ignorarlo)`);
      let d = actuales.find(m => m.base === base && JSON.stringify(m.mapas) === JSON.stringify(mapas));
      if (!d) { let k = 1; while (todosMateriales(proy).concat(actuales.map(m => m.nombre)).includes(`${base}_m6_${k}`)) k++; d = { nombre: `${base}_m6_${k}`, base, mapas, origen: 'derivado' }; actuales.push(d); nuevos.push(d); }
      asignar.push({ id: ob.id, material: d.nombre });
    }
    const e = P.transaccion(proy, 'cambiarTextura', { ids, mapa, textura }, `Textura «${textura}» (${mapa}) en ${asignar.length} objeto(s)`, set => {
      if (nuevos.length) set(['materialesNuevos'], actuales);
      for (const a of asignar) set(['objetos', { id: a.id }, 'overrides', 'material'], a.material);
    }, opts);
    return { objetos: asignar, materialesNuevos: nuevos, excluidos: s.excluidos, avisos, entrada: e };
  }

  // ---------- superficie física (KEY y surfaces.ini; no toca la apariencia) ----------
  const nombreActual = ob => ob.overrides.nombre || ob.nombre;
  const keys = proy => proy.superficies.lista.map(s => s.key);
  function keyDe(proy, nombre) { const r = L.superficieDeNombre(nombre, keys(proy).length ? keys(proy) : null); return r && r.key ? r : null; }
  function previsualizarSuperficie(proy, ids, key, opts) {
    if (!keys(proy).includes(key)) throw new EdicionError('KEY', `La superficie «${key}» no está definida: definila primero (definirSuperficie)`);
    const s = seleccion(proy, ids, opts), cambios = [], avisos = [];
    const usados = new Set(proy.objetos.map(nombreActual));
    for (const ob of s.objetos) {
      const nom = nombreActual(ob), r = keyDe(proy, nom);
      if (!r) { avisos.push(`«${nom}» no es una malla física (su nombre no es <número><KEY>): no se cambia`); continue; }
      if (r.key === key) continue;
      let num = r.numero, nuevo = `${num}${key}`; while (usados.has(nuevo)) nuevo = `${++num}${key}`;
      usados.add(nuevo); cambios.push({ id: ob.id, de: nom, a: nuevo, keyAntes: r.key });
    }
    return { cambios, excluidos: s.excluidos, avisos };
  }
  function cambiarSuperficie(proy, ids, key, opts) {
    const pv = previsualizarSuperficie(proy, ids, key, opts);
    const e = P.transaccion(proy, 'cambiarSuperficie', { ids, key }, `Superficie física ${key} en ${pv.cambios.length} malla(s)`, set => {
      for (const c of pv.cambios) { const ob = P.objeto(proy, c.id); set(['objetos', { id: c.id }, 'overrides', 'nombre'], c.a === ob.nombre ? null : c.a); set(['objetos', { id: c.id }, 'superficie'], Object.assign({}, ob.superficie, { key, certeza: 'elegido' })); }
    }, opts);
    return Object.assign(pv, { entrada: e });
  }
  // KEY nueva que no choque por prefijo con ninguna existente (AC asocia por prefijo del nombre)
  function keyLibre(proy, base) {
    const ks = keys(proy), b = String(base || 'SUP').toUpperCase().replace(/[^A-Z]/g, '') || 'SUP';
    for (let i = 0; i < 26 * 26; i++) {
      const suf = String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String.fromCharCode(65 + Math.floor(i / 26) - 1) : '');
      const k = `M${suf}${b}`; if (!ks.concat(L.KEYS_SISTEMA_AC).some(x => x.startsWith(k) || k.startsWith(x))) return k;
    }
    throw new EdicionError('KEY', 'No hay KEY libre');
  }
  // define una superficie nueva copiando los valores de otra (no se inventan valores) y cambiando los indicados
  function definirSuperficie(proy, desde, cambios, opts) {
    const o = opts || {}, src = proy.superficies.lista.find(s => s.key === desde);
    if (!src) throw new EdicionError('KEY', `No existe la superficie «${desde}» para copiar sus valores`);
    const key = o.key ? String(o.key).toUpperCase() : keyLibre(proy, desde);
    if (!/^[A-Z][A-Z0-9]{0,31}$/.test(key)) throw new EdicionError('KEY', `KEY inválida «${key}» (mayúsculas y números, empieza con letra)`);
    if (keys(proy).concat(L.KEYS_SISTEMA_AC).some(x => x.startsWith(key) || key.startsWith(x))) throw new EdicionError('KEY', `La KEY «${key}» choca por prefijo con una existente o con una por defecto de AC (AC asocia por prefijo)`);
    const claves = Object.assign({}, src.claves, normalizarClaves(cambios), { KEY: key });
    const n = Math.max(-1, ...proy.superficies.lista.map(s => +((/^SURFACE_(\d+)$/i.exec(s.seccion) || [])[1] || -1))) + 1;
    const e = P.transaccion(proy, 'definirSuperficie', { desde, cambios, key }, `Superficie nueva ${key} (copia de ${desde})`, set => {
      set(['superficies', 'lista'], proy.superficies.lista.concat([{ seccion: `SURFACE_${n}`, key, claves, nuevo: true, desde }]));
    }, opts);
    return { key, entrada: e };
  }
  function normalizarClaves(c) {
    const out = {};
    for (const [k, v] of Object.entries(c || {})) {
      const K = String(k).toUpperCase(); if (!/^[A-Z_][A-Z0-9_]{0,63}$/.test(K) || K === 'KEY') throw new EdicionError('CLAVE', `Clave inválida «${k}»`);
      const s = String(v); if (/[\r\n;\[\]]/.test(s) || s.length > 256) throw new EdicionError('CLAVE', `Valor inválido para ${K}`);
      if (/^(FRICTION|DAMPING|SIN_HEIGHT|SIN_LENGTH|VIBRATION_GAIN|VIBRATION_LENGTH)$/.test(K) && !Number.isFinite(+s)) throw new EdicionError('CLAVE', `${K} tiene que ser un número`);
      out[K] = s;
    }
    return out;
  }
  // edita valores de una KEY. Si la usan objetos fuera de `ids`, NO se edita en el lugar: se crea una KEY nueva con los
  // valores cambiados y se pasan a ella solo los objetos elegidos (aviso «afecta a vecinos»).
  function previsualizarEditarSuperficie(proy, key, cambios, ids) {
    const s = proy.superficies.lista.find(x => x.key === key);
    if (!s && L.KEYS_SISTEMA_AC.includes(key)) throw new EdicionError('KEY', `«${key}» es una superficie por defecto de Assetto Corsa (system/data/surfaces.ini): sus valores no vienen con la pista y no se inventan. Para cambiar su agarre, definí una superficie nueva en surfaces.ini con los valores que quieras y asignala a las mallas.`);
    if (!s) throw new EdicionError('KEY', `No existe la superficie «${key}»`);
    normalizarClaves(cambios);
    const usan = proy.objetos.filter(o => !o.overrides.eliminado && (keyDe(proy, nombreActual(o)) || {}).key === key).map(o => o.id);
    const fuera = ids ? usan.filter(id => !ids.includes(id)) : [];
    return { key, usan, fuera, duplicar: fuera.length > 0, avisos: fuera.length ? [`La superficie ${key} la usan ${fuera.length} malla(s) fuera de la selección: se crea una KEY nueva para no cambiar el agarre del resto de la pista`] : (ids ? [] : [`Cambia el agarre de las ${usan.length} malla(s) con ${key} en toda la pista`]) };
  }
  function editarSuperficie(proy, key, cambios, opts) {
    const o = opts || {}, pv = previsualizarEditarSuperficie(proy, key, cambios, o.ids || null);
    if (pv.duplicar) {
      const d = definirSuperficie(proy, key, cambios, opts);
      const c = cambiarSuperficie(proy, o.ids.filter(id => pv.usan.includes(id)), d.key, opts);
      return Object.assign(pv, { keyNueva: d.key, cambios: c.cambios, entradas: [d.entrada, c.entrada] });
    }
    const i = proy.superficies.lista.findIndex(x => x.key === key), nuevas = Object.assign({}, proy.superficies.lista[i].claves, normalizarClaves(cambios));
    const e = P.transaccion(proy, 'editarSuperficie', { key, cambios }, `Valores de ${key}`, set => { set(['superficies', 'lista', i, 'claves'], nuevas); set(['superficies', 'lista', i, 'editado'], true); }, opts);
    return Object.assign(pv, { entrada: e });
  }

  // ---------- categoría manual ----------
  function cambiarCategoria(proy, ids, categoria, opts) {
    const CATS = ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano', 'terreno_lejano', 'vegetacion', 'arbol', 'piedra', 'edificio', 'cartel', 'guardarrail', 'auxiliar', 'colision', 'desconocido'];
    if (!CATS.includes(categoria)) throw new EdicionError('CATEGORIA', `Categoría inválida «${categoria}»`);
    return P.transaccion(proy, 'cambiarCategoria', { ids, categoria }, `Categoría ${categoria} (manual)`, set => {
      for (const id of ids) { if (!P.objeto(proy, id)) throw new EdicionError('NO_EXISTE', `No existe «${id}»`); set(['objetos', { id }, 'categoria'], categoria); set(['objetos', { id }, 'clasificadoPor'], 'manual'); set(['objetos', { id }, 'confianza'], 1); }
    }, opts);
  }

  // ---------- geometría ----------
  const suave = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  // peso a lo largo del eje: 1 en [d0, d1], rampa suave de `tr` metros afuera de cada extremo
  function pesoS(s, op) { const tr = Math.max(0, op.transicion); if (s >= op.d0 && s <= op.d1) return 1; if (s < op.d0) return tr ? suave(1 - (op.d0 - s) / tr) : 0; return tr ? suave(1 - (s - op.d1) / tr) : 0; }
  function ladoOk(off, lado) { return lado === 'izquierda' ? off > 0 : lado === 'derecha' ? off < 0 : true; }
  // desplazamiento vertical (m, mundo) de un vértice en (s, off) según la operación
  function dyOp(op, s, off) {
    const ws = pesoS(s, op); if (!ws) return 0;
    if (op.tipo === 'elevar') {
      if (!ladoOk(off, op.lado)) return 0;
      let wl = 1; if (op.lateral) { const a = Math.abs(off), t = op.lateral.transicion || 0; wl = a <= op.lateral.max ? 1 : t ? suave(1 - (a - op.lateral.max) / t) : 0; }
      return op.dy * ws * wl;
    }
    if (op.tipo === 'profundizarCuneta') {
      if (!ladoOk(off, op.lado)) return 0; const a = Math.abs(off), [x0, x1] = op.rango; if (a <= x0 || a >= x1) return 0;
      const m = (a - x0) / (x1 - x0), wl = Math.sin(Math.PI * m); // 0 en los bordes de la cuneta (continuidad), 1 en el fondo
      return -Math.abs(op.profundidad) * ws * Math.pow(wl, op.forma === 'V' ? 1 : 0.5);
    }
    if (op.tipo === 'peralte') {
      const borde = op.semiancho, a = Math.abs(off), sg = Math.sign(off), pend = Math.tan(op.grados * Math.PI / 180);
      if (a <= borde) return off * pend * ws;
      const fade = op.atenuacion > 0 ? suave(1 - (a - borde) / op.atenuacion) : 0; return sg * borde * pend * ws * fade;
    }
    return 0;
  }
  function inversa3(W) {
    const a = W[0], b = W[1], c = W[2], d = W[4], e = W[5], f = W[6], g = W[8], h = W[9], i = W[10];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); if (Math.abs(det) < 1e-12) return null;
    return [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  }
  // Geometría editada de un objeto: original + operaciones (en orden). null si no tiene operaciones.
  function geometriaEditada(proy, modelo, ob, opsExtra) {
    const ops = (ob.overrides.geometria || []).concat(opsExtra || []); if (!ops.length) return null;
    const n = modelo.mallas[ob.origen.indiceMalla]; if (!n || n.id !== ob.origen.id) throw new EdicionError('ORIGEN', `El objeto «${ob.id}» no coincide con el KN5 cargado`);
    if (n.clase === 3) throw new EdicionError('HUESOS', `«${ob.nombre}» es una malla animada: no se edita`);
    const eje = ejeDe(proy), g = L.mallaGeometria(modelo, n), W = n.mundo, inv = inversa3(W);
    if (!inv) throw new EdicionError('MATRIZ', `«${ob.nombre}»: transformación no invertible`);
    // Δlocal = Δmundo · R⁻¹ (vector fila); Δmundo = (0, dy, 0) → fila 2 de R⁻¹ (índices 3..5)
    const ly = [inv[3], inv[4], inv[5]], movidos = new Uint8Array(n.nv);
    const rigido = ops.some(op => op.rigido);
    let cx = 0, cz = 0; if (rigido) { const bb = ob.bbox; cx = (bb.min[0] + bb.max[0]) / 2; cz = (bb.min[2] + bb.max[2]) / 2; }
    const qc = rigido ? EJE.proyectar(eje, cx, cz) : null;
    for (let i = 0; i < n.nv; i++) {
      const w = L.punto(W, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]);
      let dy = 0;
      for (const op of ops) { const q = op.rigido ? qc : EJE.proyectar(eje, w[0], w[2]); dy += dyOp(op, q.s, q.off); }
      if (dy) { g.pos[i * 3] += dy * ly[0]; g.pos[i * 3 + 1] += dy * ly[1]; g.pos[i * 3 + 2] += dy * ly[2]; movidos[i] = 1; }
    }
    // normales: se recalculan SOLO en los vértices movidos (promedio de las caras), conservando su sentido
    const acc = new Float64Array(n.nv * 3), idx = g.idx, p = g.pos;
    for (let f = 0; f + 2 < idx.length; f += 3) {
      const a = idx[f], b = idx[f + 1], c = idx[f + 2]; if (!(movidos[a] || movidos[b] || movidos[c])) continue;
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
    }
    let cuenta = 0;
    for (let v = 0; v < n.nv; v++) {
      if (!movidos[v]) continue; cuenta++;
      const L2 = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]); if (!(L2 > 0)) continue;
      let nx = acc[v * 3] / L2, ny = acc[v * 3 + 1] / L2, nz = acc[v * 3 + 2] / L2;
      if (nx * g.nor[v * 3] + ny * g.nor[v * 3 + 1] + nz * g.nor[v * 3 + 2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      g.nor[v * 3] = nx; g.nor[v * 3 + 1] = ny; g.nor[v * 3 + 2] = nz;
    }
    g.movidos = cuenta; return g;
  }
  function ejeDe(proy) {
    const e = proy.eje; if (!e || !e.puntos || e.puntos.length < 2) throw new EdicionError('SIN_EJE', 'Esta operación necesita el eje del camino. Marcá qué mallas son calzada (o importá el proyecto original) para reconstruirlo.');
    if (!proy.__eje || proy.__eje.src !== e) { const x = EJE.crear(e.puntos); Object.defineProperty(proy, '__eje', { value: { src: e, eje: x }, enumerable: false, writable: true, configurable: true }); }
    return proy.__eje.eje;
  }
  function normalizarOp(proy, op) {
    const o = Object.assign({}, op); const eje = ejeDe(proy);
    for (const k of ['d0', 'd1']) if (!Number.isFinite(+o[k])) throw new EdicionError('PARAMETRO', `Falta ${k} (distancia sobre el eje, en m)`);
    o.d0 = +o.d0; o.d1 = +o.d1; if (o.d1 < o.d0) [o.d0, o.d1] = [o.d1, o.d0];
    if (o.d0 > eje.longitud || o.d1 < 0) throw new EdicionError('PARAMETRO', `La zona ${o.d0}–${o.d1} m está fuera del eje (0–${eje.longitud.toFixed(0)} m)`);
    o.transicion = Number.isFinite(+o.transicion) ? Math.max(0, +o.transicion) : 10;
    o.lado = ['izquierda', 'derecha'].includes(o.lado) ? o.lado : 'ambos';
    if (o.tipo === 'elevar') { if (!Number.isFinite(+o.dy) || Math.abs(o.dy) > 50) throw new EdicionError('PARAMETRO', 'dy tiene que ser un número de metros (±50)'); o.dy = +o.dy; }
    else if (o.tipo === 'profundizarCuneta') { if (!Number.isFinite(+o.profundidad) || Math.abs(o.profundidad) > 10) throw new EdicionError('PARAMETRO', 'profundidad: metros (hasta 10)'); o.forma = o.forma === 'V' ? 'V' : 'U'; }
    else if (o.tipo === 'peralte') { if (!Number.isFinite(+o.grados) || Math.abs(o.grados) > 20) throw new EdicionError('PARAMETRO', 'peralte: grados (±20)'); o.grados = +o.grados; o.semiancho = +o.semiancho > 0 ? +o.semiancho : ((proy.eje.ancho || 7) / 2); o.atenuacion = Number.isFinite(+o.atenuacion) ? Math.max(0, +o.atenuacion) : 6; }
    else throw new EdicionError('OPERACION', `Operación de geometría desconocida «${o.tipo}»`);
    return o;
  }
  // objetos candidatos de una operación de zona (por categoría o selección explícita) y vecinos que quedan afuera
  function previsualizarGeometria(proy, modelo, opIn, opts) {
    const o = opts || {}, op = normalizarOp(proy, opIn), eje = ejeDe(proy);
    const cats = new Set(o.ids ? [] : (op.categorias || (op.tipo === 'profundizarCuneta' ? ['cuneta'] : SUELO)));
    const sel = o.ids ? new Set(o.ids) : null, s0 = op.d0 - op.transicion, s1 = op.d1 + op.transicion;
    const afectados = [], excluidos = [], avisos = [];
    // rango lateral de la cuneta (unión de las cunetas del lado en la zona)
    if (op.tipo === 'profundizarCuneta' && !op.rango) {
      let a = Infinity, b = -Infinity;
      for (const ob of proy.objetos) if ((sel ? sel.has(ob.id) : ob.categoria === 'cuneta') && ob.tramo && ob.tramo.s1 >= s0 && ob.tramo.s0 <= s1) {
        const lo = op.lado === 'izquierda' ? Math.max(0, ob.tramo.offMin) : op.lado === 'derecha' ? Math.max(0, -ob.tramo.offMax) : Math.min(Math.abs(ob.tramo.offMin), Math.abs(ob.tramo.offMax));
        const hi = op.lado === 'izquierda' ? ob.tramo.offMax : op.lado === 'derecha' ? -ob.tramo.offMin : Math.max(Math.abs(ob.tramo.offMin), Math.abs(ob.tramo.offMax));
        if (hi > lo) { a = Math.min(a, lo); b = Math.max(b, hi); }
      }
      if (!(b > a)) throw new EdicionError('SIN_CUNETA', `No hay cunetas ${op.lado === 'ambos' ? '' : 'del lado ' + op.lado + ' '}en la zona ${op.d0}–${op.d1} m`);
      op.rango = [+a.toFixed(3), +b.toFixed(3)];
    }
    for (const ob of proy.objetos) {
      if (ob.overrides.eliminado || !ob.tramo || ob.tramo.s1 < s0 || ob.tramo.s0 > s1) continue;
      const elegido = sel ? sel.has(ob.id) : cats.has(ob.categoria);
      const apoyado = !sel && o.moverApoyados !== false && APOYADOS.has(ob.categoria) && op.tipo !== 'profundizarCuneta';
      if (!elegido && !apoyado) {
        // ¿quedaría un escalón? vecino en la zona que no se mueve
        if (ob.categoria === 'desconocido') excluidos.push({ id: ob.id, motivo: 'desconocido: no se modifica automáticamente' });
        else if (SUELO.includes(ob.categoria) || ob.categoria === 'colision') excluidos.push({ id: ob.id, motivo: `${ob.categoria} fuera de la selección` });
        continue;
      }
      if (ob.categoria === 'desconocido' && !o.incluirDesconocidos) { excluidos.push({ id: ob.id, motivo: 'desconocido: no se modifica sin confirmación' }); continue; }
      if (ob.clase === 'malla_huesos') { excluidos.push({ id: ob.id, motivo: 'malla animada: no se edita' }); continue; }
      const opx = apoyado && !elegido ? Object.assign({}, op, { rigido: true }) : op;
      const g = geometriaEditada(proy, modelo, ob, [opx]), g0 = ob.overrides.geometria.length ? geometriaEditada(proy, modelo, ob) : null;
      if (!g || !g.movidos) continue;
      let dmax = 0; const base = g0 ? g0.pos : L.mallaGeometria(modelo, modelo.mallas[ob.origen.indiceMalla]).pos;
      for (let i = 0; i < g.pos.length; i++) { const d = Math.abs(g.pos[i] - base[i]); if (d > dmax) dmax = d; }
      if (dmax < 1e-6) continue;
      afectados.push({ id: ob.id, nombre: ob.nombre, categoria: ob.categoria, verticesMovidos: g.movidos, desplazamientoMax: +dmax.toFixed(4), rigido: !!opx.rigido, sector: ob.sector });
    }
    const sectoresZona = proy.sectores.filter(x => x.d1 >= op.d0 && x.d0 <= op.d1).map(x => x.id);
    const sectoresVecinos = proy.sectores.filter(x => x.d1 >= s0 && x.d0 <= s1 && !sectoresZona.includes(x.id)).map(x => x.id);
    if (sectoresVecinos.length) avisos.push(`La transición de ${op.transicion} m entra en sector(es) vecino(s): ${sectoresVecinos.join(', ')}`);
    const escalones = excluidos.filter(x => !/animada/.test(x.motivo));
    if (escalones.length) avisos.push(`${escalones.length} objeto(s) en la zona no se mueven (${escalones.slice(0, 5).map(x => x.id.split('/').pop()).join(', ')}${escalones.length > 5 ? '…' : ''}): puede quedar un escalón con ellos`);
    if (!afectados.length) avisos.push('La operación no mueve ningún vértice');
    return { op, afectados, excluidos, sectoresZona, sectoresVecinos, avisos, ejeLongitud: eje.longitud };
  }
  function aplicarGeometria(proy, modelo, op, opts) {
    const pv = previsualizarGeometria(proy, modelo, op, opts);
    if (!pv.afectados.length) return Object.assign(pv, { entrada: null });
    const nOp = (proy.historial.siguiente || 1);
    const e = P.transaccion(proy, op.tipo, { op: pv.op, ids: (opts && opts.ids) || null }, descripcionOp(pv.op, pv.afectados.length), set => {
      for (const a of pv.afectados) { const ob = P.objeto(proy, a.id); set(['objetos', { id: a.id }, 'overrides', 'geometria'], ob.overrides.geometria.concat([Object.assign({}, pv.op, { n: nOp }, a.rigido ? { rigido: true } : {})])); }
    }, opts);
    return Object.assign(pv, { entrada: e });
  }
  function descripcionOp(op, n) {
    const z = `${op.d0}–${op.d1} m${op.lado !== 'ambos' ? ', lado ' + op.lado : ''}`;
    if (op.tipo === 'elevar') return `${op.dy >= 0 ? 'Elevar' : 'Bajar'} ${Math.abs(op.dy)} m la zona ${z} (${n} objeto(s))`;
    if (op.tipo === 'profundizarCuneta') return `Profundizar ${op.profundidad} m la cuneta en ${z}`;
    return `Peralte ${op.grados}° en ${z}`;
  }

  const API = { EdicionError, SUELO, APOYADOS, previsualizarMaterial, cambiarMaterial, agregarTextura, cambiarTextura, previsualizarSuperficie, cambiarSuperficie, definirSuperficie, previsualizarEditarSuperficie, editarSuperficie, keyLibre, cambiarCategoria, previsualizarGeometria, aplicarGeometria, geometriaEditada, dyOp, pesoS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6EDICION = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
