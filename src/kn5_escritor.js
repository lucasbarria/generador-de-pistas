// ---------- M6-A: escritor KN5 de un modelo leído (o armado) ----------
// Módulo puro (sin DOM), navegador (window.KN5ESCRITOR) y Node (require).
// Escribe EXACTAMENTE el mismo diseño binario que buildKN5/spawnKN5 de src/app.js y que el Kn5Writer de AcTools
// (ver docs/m6/INVESTIGACION_KN5.md). Recibe el modelo de KN5LECTOR.leer() o uno armado a mano (fixtures):
//   - textura: { nombre, activa, datos: Uint8Array }  ó  la del lector (offset/longitud dentro de modelo.fuente)
//   - malla sin cambios (vOff/iOff del lector): se copian los bytes originales → idéntico byte a byte
//   - malla con n.geometria = { pos, nor, uv, tan, idx[, pesos, huesos] }: se codifica; centro/radio se recalculan
// Un modelo leído y reescrito sin cambios da el MISMO archivo (prueba de ida y vuelta en tests/m6_kn5_lector.test.js).
(function (G) {
  'use strict';
  const enc = new TextEncoder();

  class Salida {
    constructor() { this.partes = []; this.buf = new Uint8Array(1 << 16); this.dv = new DataView(this.buf.buffer); this.p = 0; this.total = 0; }
    need(k) { if (this.p + k > this.buf.length) { this.flush(); if (k > this.buf.length) { this.buf = new Uint8Array(k); this.dv = new DataView(this.buf.buffer); } } }
    flush() { if (this.p) { this.partes.push(this.buf.slice(0, this.p)); this.total += this.p; this.p = 0; } }
    i32(v) { this.need(4); this.dv.setInt32(this.p, v, true); this.p += 4; }
    u32(v) { this.need(4); this.dv.setUint32(this.p, v >>> 0, true); this.p += 4; }
    u16(v) { this.need(2); this.dv.setUint16(this.p, v, true); this.p += 2; }
    u8(v) { this.need(1); this.buf[this.p++] = v & 255; }
    f32(v) { this.need(4); this.dv.setFloat32(this.p, v, true); this.p += 4; }
    fs(a, k) { for (let i = 0; i < k; i++) this.f32(a[i]); }
    bytes(u8) { if (u8.length < 4096) { this.need(u8.length); this.buf.set(u8, this.p); this.p += u8.length; } else { this.flush(); this.partes.push(u8); this.total += u8.length; } }
    // cadena: si el lector guardó los bytes originales (texto no UTF-8) y el texto no cambió, se escriben esos bytes
    str(o, campo) { const t = o[campo], cr = o.__crudo && o.__crudo[campo]; const b = cr && cr.texto === t ? cr.bytes : enc.encode(String(t)); this.i32(b.length); this.bytes(b); }
    resultado() { this.flush(); const out = new Uint8Array(this.total); let p = 0; for (const x of this.partes) { out.set(x, p); p += x.length; } this.partes = []; return out; }
  }
  const b01 = (v, def) => v === undefined || v === null ? def : typeof v === 'boolean' ? (v ? 1 : 0) : v & 255;

  function validarGeometria(n, g, nMat, permitir) {
    const nv = g.pos.length / 3;
    if (!Number.isInteger(nv)) throw new Error(`Malla «${n.nombre}»: posiciones no múltiplo de 3`);
    for (const [k, d] of [['nor', 3], ['uv', 2], ['tan', 3]]) if (g[k] && g[k].length !== nv * d) throw new Error(`Malla «${n.nombre}»: ${k} con ${g[k].length} valores para ${nv} vértices`);
    if (permitir) return nv;
    if (nv > 65535) throw new Error(`Malla «${n.nombre}»: ${nv} vértices (los índices del KN5 son de 16 bits)`);
    if (g.idx.length % 3) throw new Error(`Malla «${n.nombre}»: ${g.idx.length} índices (no múltiplo de 3)`);
    for (let i = 0; i < g.idx.length; i++) if (g.idx[i] >= nv) throw new Error(`Malla «${n.nombre}»: índice ${g.idx[i]} fuera de rango (${nv} vértices)`);
    for (let i = 0; i < g.pos.length; i++) if (!Number.isFinite(g.pos[i])) throw new Error(`Malla «${n.nombre}»: posición no finita en el vértice ${Math.floor(i / 3)}`);
    if (n.material >= nMat) throw new Error(`Malla «${n.nombre}»: material ${n.material} inexistente (${nMat} materiales)`);
    return nv;
  }
  // centro = centro de la caja, radio = distancia máxima al centro (lo mismo que calcula buildKN5)
  function esfera(pos) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { const v = pos[i + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
    if (!(mn[0] <= mx[0])) return { centro: [0, 0, 0], radio: 0 };
    const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]; let r = 0;
    for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]));
    return { centro: c, radio: r };
  }

  function escribirNodo(w, n, M, opts) {
    w.i32(n.clase); w.str(n, 'nombre'); w.i32((n.hijos || []).length); w.u8(b01(n.activo, 1));
    if (n.clase === 1) { w.fs(n.matriz || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 16); return; }
    if (n.clase !== 2 && n.clase !== 3) throw new Error(`Nodo «${n.nombre}»: clase ${n.clase} desconocida`);
    w.u8(b01(n.sombras, 1)); w.u8(b01(n.visible, 1)); w.u8(b01(n.transparente, 0));
    if (n.clase === 3) { const hs = n.huesos || []; w.u32(hs.length); for (const h of hs) { w.str(h, 'nombre'); w.fs(h.matriz, 16); } }
    const g = n.geometria, tam = n.clase === 3 ? 76 : 44;
    let esf = null;
    if (!g) { // sin cambios: bytes originales
      if (!M || !M.fuente || n.vOff == null) throw new Error(`Malla «${n.nombre}»: sin geometría`);
      w.u32(n.nv); w.bytes(M.fuente.subarray(n.vOff, n.vOff + n.nv * n.tamVertice)); w.u32(n.ni); w.bytes(M.fuente.subarray(n.iOff, n.iOff + n.ni * 2));
    } else {
      const nv = validarGeometria(n, g, (M && M.materiales ? M.materiales.length : Infinity), opts.permitirInvalido);
      w.u32(nv);
      for (let i = 0; i < nv; i++) {
        w.f32(g.pos[i * 3]); w.f32(g.pos[i * 3 + 1]); w.f32(g.pos[i * 3 + 2]);
        if (g.nor) { w.f32(g.nor[i * 3]); w.f32(g.nor[i * 3 + 1]); w.f32(g.nor[i * 3 + 2]); } else { w.f32(0); w.f32(1); w.f32(0); }
        if (g.uv) { w.f32(g.uv[i * 2]); w.f32(g.uv[i * 2 + 1]); } else { w.f32(0); w.f32(0); }
        if (g.tan) { w.f32(g.tan[i * 3]); w.f32(g.tan[i * 3 + 1]); w.f32(g.tan[i * 3 + 2]); } else { w.f32(1); w.f32(0); w.f32(0); }
        if (tam === 76) { for (let a = 0; a < 4; a++) w.f32(g.pesos ? g.pesos[i * 4 + a] : a === 0 ? 1 : 0); for (let a = 0; a < 4; a++) w.f32(g.huesos ? g.huesos[i * 4 + a] : 0); }
      }
      w.u32(g.idx.length); for (let i = 0; i < g.idx.length; i++) w.u16(g.idx[i]);
      if (opts.recalcularEsfera !== false) esf = esfera(g.pos);
    }
    w.u32(n.material); w.u32(n.capa || 0);
    if (n.clase === 2) { w.f32(n.lodIn || 0); w.f32(n.lodOut || 0); const c = esf ? esf.centro : n.centro || [0, 0, 0]; w.fs(c, 3); w.f32(esf ? esf.radio : n.radio || 0); w.u8(b01(n.renderizable, 1)); }
    else w.bytes(n.misterio && n.misterio.length === 8 ? n.misterio : new Uint8Array(8));
  }

  // opts: { permitirInvalido (fixtures corruptas), recalcularEsfera (def. true), conservarCola (def. true), signal }
  function escribir(M, opts) {
    const o = opts || {}, w = new Salida();
    const ver = M.version == null ? 5 : M.version;
    for (const ch of 'sc6969') w.u8(ch.charCodeAt(0));
    w.i32(ver); if (ver > 5) w.i32(M.extra || 0);
    w.i32(M.texturas.length);
    for (const t of M.texturas) {
      const datos = t.datos || (M.fuente && t.offset != null ? M.fuente.subarray(t.offset, t.offset + t.longitud) : null);
      if (!datos) throw new Error(`Textura «${t.nombre}»: sin datos`);
      w.i32(t.activa == null ? 1 : t.activa); w.str(t, 'nombre'); w.u32(datos.length); w.bytes(datos);
    }
    w.i32(M.materiales.length);
    for (const m of M.materiales) {
      w.str(m, 'nombre'); w.str(m, 'shader'); w.u8(m.blend || 0); w.u8(b01(m.alphaTest, 0)); w.i32(m.depth || 0);
      w.i32(m.props.length); for (const p of m.props) { w.str(p, 'nombre'); w.f32(p.a); w.fs(p.b || [0, 0], 2); w.fs(p.c || [0, 0, 0], 3); w.fs(p.d || [0, 0, 0, 0], 4); }
      w.i32(m.maps.length); for (const mp of m.maps) { w.str(mp, 'nombre'); w.i32(mp.slot); w.str(mp, 'textura'); }
    }
    // nodos: recorrido en preorden con pila explícita
    const pila = [M.raiz]; let k = 0;
    while (pila.length) {
      const n = pila.pop(); escribirNodo(w, n, M, o);
      const hs = n.hijos || []; for (let i = hs.length - 1; i >= 0; i--) pila.push(hs[i]);
      if ((++k & 1023) === 0 && o.signal && o.signal.aborted) throw new Error('Exportación cancelada');
    }
    if (M.cola && o.conservarCola !== false && M.fuente) w.bytes(M.fuente.subarray(M.cola.offset, M.cola.offset + M.cola.longitud));
    return w.resultado();
  }

  const API = { escribir, esfera };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.KN5ESCRITOR = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
