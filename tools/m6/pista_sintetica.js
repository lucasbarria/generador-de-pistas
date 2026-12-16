// M6: pista sintética grande para medir rendimiento (no se guarda en el repo: se arma en memoria).
// Tramo con curvas de `largo` m, partido en bloques de 100 m como chunkMesh del generador: por bloque una calzada
// (nROAD), dos banquinas (nVERGEROAD), dos cunetas (nDITCHROAD) y dos terrenos (nGRASS), más árboles cada 50 m.
'use strict';
const E = require('../../src/kn5_escritor.js');

function pistaSintetica(largo, opts) {
  const o = opts || {}, paso = o.paso || 2, anchoC = 7, B = 100;
  const eje = []; for (let s = 0; s <= largo; s += paso) { const x = s, z = -40 * Math.sin(s / 300) - 15 * Math.sin(s / 77); eje.push([x, 200 + 8 * Math.sin(s / 500), z]); }
  const lat = (i, off, dy) => { const a = eje[Math.max(0, i - 1)], b = eje[Math.min(eje.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]), tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L, p = eje[i]; return [p[0] + tz * off, p[1] + dy, p[2] - tx * off]; };
  // banda entre offsets o0→o1 (con alturas d0→d1) en los índices [i0, i1]
  const banda = (i0, i1, perfil) => {
    const pos = [], idx = [], k = perfil.length;
    for (let i = i0; i <= i1; i++) for (const [off, dy] of perfil) pos.push(...lat(i, off, dy));
    for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < k - 1; j++) { const a = i * k + j, b = a + 1, c = a + k, d = c + 1; idx.push(a, c, b, b, c, d); }
    const nv = pos.length / 3, uv = new Float32Array(nv * 2), nor = new Float32Array(nv * 3); for (let v = 0; v < nv; v++) { uv[v * 2] = pos[v * 3] / 4; uv[v * 2 + 1] = pos[v * 3 + 2] / 4; nor[v * 3 + 1] = 1; }
    return { pos: new Float32Array(pos), nor, uv, idx: new Uint16Array(idx) };
  };
  const h = anchoC / 2, mats = ['road', 'verge', 'ditch', 'grass', 'tree'];
  const malla = (nombre, mat, g) => ({ clase: 2, nombre, activo: 1, sombras: 1, visible: 1, transparente: 0, material: mats.indexOf(mat), capa: 0, renderizable: 1, lodIn: 0, lodOut: 0, geometria: g, hijos: [] });
  const hijos = []; let n = 1;
  const porBloque = Math.round(B / paso);
  for (let i0 = 0, k = 0; i0 < eje.length - 1; i0 += porBloque, k++) {
    const i1 = Math.min(eje.length - 1, i0 + porBloque);
    hijos.push(malla(`${n++}ROAD`, 'road', banda(i0, i1, [[-h, 0], [-h / 2, 0], [0, 0], [h / 2, 0], [h, 0]])));
    for (const sg of [1, -1]) {
      hijos.push(malla(`${n++}VERGEROAD`, 'verge', banda(i0, i1, sg > 0 ? [[h, 0], [h + 1, -0.02]] : [[-h - 1, -0.02], [-h, 0]])));
      hijos.push(malla(`${n++}DITCHROAD`, 'ditch', banda(i0, i1, sg > 0 ? [[h + 1, -0.02], [h + 2, -0.6], [h + 3, -0.02]] : [[-h - 3, -0.02], [-h - 2, -0.6], [-h - 1, -0.02]])));
      hijos.push(malla(`${n++}GRASS`, 'grass', banda(i0, i1, sg > 0 ? [[h + 3, -0.02], [h + 12, 0.5], [h + 30, 1.5]] : [[-h - 30, 1.5], [-h - 12, 0.5], [-h - 3, -0.02]])));
    }
  }
  // árboles: cruz de dos planos verticales
  const arboles = [];
  for (let i = 10; i < eje.length; i += Math.round(50 / paso)) {
    const p = lat(i, (i % 2 ? 1 : -1) * (h + 8), 0), H = 9, R = 2;
    const pos = new Float32Array([p[0] - R, p[1], p[2], p[0] + R, p[1], p[2], p[0] - R, p[1] + H, p[2], p[0] + R, p[1] + H, p[2], p[0], p[1], p[2] - R, p[0], p[1], p[2] + R, p[0], p[1] + H, p[2] - R, p[0], p[1] + H, p[2] + R]);
    arboles.push(malla(`TREES_${arboles.length}`, 'tree', { pos, uv: new Float32Array(16), idx: new Uint16Array([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]) }));
  }
  const dds = (() => { const b = new Uint8Array(128 + 64); const v = new DataView(b.buffer); b.set([0x44, 0x44, 0x53, 0x20]); v.setUint32(4, 124, true); v.setUint32(12, 4, true); v.setUint32(16, 4, true); v.setUint32(28, 1, true); v.setUint32(76, 32, true); v.setUint32(80, 0x41, true); v.setUint32(88, 32, true); v.setUint32(92, 0xff0000, true); v.setUint32(96, 0xff00, true); v.setUint32(100, 0xff, true); v.setUint32(104, 0xff000000, true); return b; })();
  const M = {
    version: 5,
    texturas: mats.map(m => ({ nombre: `${m}.dds`, activa: 1, datos: dds })),
    materiales: mats.map(m => ({ nombre: m, shader: m === 'tree' ? 'ksPerPixelAT' : 'ksPerPixel', blend: 0, alphaTest: m === 'tree' ? 1 : 0, depth: 0, props: [{ nombre: 'ksDiffuse', a: 0.4, b: [0, 0], c: [0, 0, 0], d: [0, 0, 0, 0] }], maps: [{ nombre: 'txDiffuse', slot: 0, textura: `${m}.dds` }] })),
    raiz: { clase: 1, nombre: 'sintetica', activo: 1, matriz: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], hijos: [{ clase: 1, nombre: 'camino', activo: 1, matriz: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], hijos }, { clase: 1, nombre: 'arboles', activo: 1, matriz: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], hijos: arboles }] },
  };
  return { bytes: E.escribir(M), eje };
}
module.exports = { pistaSintetica };
