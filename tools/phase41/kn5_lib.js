// PHASE41 · lectura de KN5 y consultas de suelo (altura, material y color bajo un punto) para medir pistas exportadas. Solo lectura, sin dependencias.
'use strict';
const fs = require('fs');
function leerKN5(file) {
  const b = fs.readFileSync(file); let p = 6; if (b.toString('latin1', 0, 6) !== 'sc6969') throw new Error('no es un KN5');
  const i32 = () => { const v = b.readInt32LE(p); p += 4; return v; }, f32 = () => { const v = b.readFloatLE(p); p += 4; return v; }, s = () => { const n = i32(), v = b.toString('utf8', p, p + n); p += n; return v; };
  if (i32() > 5) i32(); const tex = new Map(), mats = [], mallas = [], nodos = {};
  for (let n = i32(); n > 0; n--) { i32(); const nm = s(), L = i32(); tex.set(nm, b.subarray(p, p + L)); p += L; }
  for (let n = i32(); n > 0; n--) { const nombre = s(), shader = s(), blend = b[p], atest = b[p + 1]; p += 2; i32(); const props = {}, vprops = {}, slots = {};
    for (let k = i32(); k > 0; k--) { const q = s(); props[q] = f32(); vprops[q] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(() => f32()); } for (let k = i32(); k > 0; k--) { const q = s(); i32(); slots[q] = s(); } mats.push({ nombre, shader, blend, atest, props, vprops, slots }); }
  const nodo = () => { const t = i32(), nombre = s(), nh = i32(); p += 1;
    if (t === 1) { nodos[nombre] = Array.from({ length: 16 }, f32); }
    else if (t === 2) { const vis = b[p + 1], transp = b[p + 2]; p += 3; const nv = i32(), V = new Float32Array(nv * 11); for (let k = 0; k < nv * 11; k++) V[k] = b.readFloatLE(p + k * 4); p += nv * 44; const ni = i32(), F = new Uint16Array(ni); for (let k = 0; k < ni; k++) F[k] = b.readUInt16LE(p + k * 2); p += ni * 2;
      const mat = i32(); i32(); const lod = [f32(), f32()]; p += 17; mallas.push({ nombre, vis, transp, V, F, mat: mats[mat], lod, nv }); }
    else throw new Error('nodo tipo ' + t); for (let k = 0; k < nh; k++) nodo(); };
  nodo(); return { tex, mats, mallas, nodos };
}
// en el generador x = este, y = norte, z = alto; en el KN5 [x, alto, −y]
const esFisica = m => /^\d+[A-Z]/.test(m.nombre), esMuro = m => /^\d+WALL/.test(m.nombre), esAgua = m => /^\d+(PUDDLE|POOL|WATER)/.test(m.nombre) || /AGUA/.test(m.nombre);
const esPiedra = m => m.mat && /^(stone|boulder)$/.test(m.mat.nombre.replace(/_v\d+$/, '')) && !/ramas/.test(m.nombre) || /^STONES_|^ROCKS_|NAT_PIEDRAS/.test(m.nombre);
const esCalco = m => /^DECAL_|_DECAL|BLEND|pozos$|tufts_suelo|^LINES_/.test(m.nombre) || (m.mat && /^fade_/.test(m.mat.nombre));
const esSuelo = m => !esPiedra(m) && !esCalco(m) && !esAgua(m) && !esMuro(m) && (esFisica(m) || /^SIDEVIS_|BARRO_SURCO$/.test(m.nombre));
class Suelo { // índice de triángulos en celdas de 1 m; hits(x, y) = cortes con la vertical, de arriba hacia abajo
  constructor(mallas, C = 1, cerca = null) { // cerca = [x, y, radio]: solo los triángulos de esa zona
     this.C = C; this.M = mallas; this.H = new Map(); mallas.forEach((m, im) => { const V = m.V, F = m.F;
      for (let t = 0; t < F.length; t += 3) { const a = F[t] * 11, b = F[t + 1] * 11, c = F[t + 2] * 11, x0 = Math.min(V[a], V[b], V[c]), x1 = Math.max(V[a], V[b], V[c]), y0 = -Math.max(V[a + 2], V[b + 2], V[c + 2]), y1 = -Math.min(V[a + 2], V[b + 2], V[c + 2]);
        if (x1 - x0 > 60 || y1 - y0 > 60 || (cerca && (x0 > cerca[0] + cerca[2] || x1 < cerca[0] - cerca[2] || y0 > cerca[1] + cerca[2] || y1 < cerca[1] - cerca[2]))) continue; for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++) { const k = i * 1e6 + j; let L = this.H.get(k); if (!L) this.H.set(k, L = []); L.push(im, t); } } }); }
  hits(x, y) { const L = this.H.get(Math.floor(x / this.C) * 1e6 + Math.floor(y / this.C)), out = []; if (!L) return out;
    for (let q = 0; q < L.length; q += 2) { const m = this.M[L[q]], V = m.V, F = m.F, t = L[q + 1], a = F[t] * 11, b = F[t + 1] * 11, c = F[t + 2] * 11, ax = V[a], ay = -V[a + 2], bx = V[b] - ax, by = -V[b + 2] - ay, cx = V[c] - ax, cy = -V[c + 2] - ay, D = bx * cy - by * cx; if (Math.abs(D) < 1e-10) continue;
      const px = x - ax, py = y - ay, u = (px * cy - py * cx) / D, v = (bx * py - by * px) / D; if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) continue;
      out.push({ z: V[a + 1] + u * (V[b + 1] - V[a + 1]) + v * (V[c + 1] - V[a + 1]), m, t, u, v }); }
    return out.sort((p, q) => q.z - p.z); }
  z(x, y) { const h = this.hits(x, y); return h.length ? h[0].z : null; }
}
// textura DDS → color medio por píxel en un nivel chico (≤ lado px). BC1/BC3 y RGBA de 32 bits.
function leerDDS(buf, lado = 256) { if (!buf || buf.toString('latin1', 0, 4) !== 'DDS ') return null; let h = buf.readUInt32LE(12), w = buf.readUInt32LE(16), mips = Math.max(1, buf.readUInt32LE(28)); const cc = buf.toString('latin1', 84, 88), bpp = buf.readUInt32LE(88), dx = cc.startsWith('DXT'), bs = cc === 'DXT1' ? 8 : 16; if (!dx && bpp !== 32) return null;
  const rm = buf.readUInt32LE(92); let p = 128; const tam = () => dx ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * bs : w * h * 4; while (mips > 1 && Math.max(w, h) > lado) { p += tam(); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); mips--; }
  const P = new Uint8Array(w * h * 4); if (!dx) { const rojo = rm === 0xff ? 0 : 2; for (let i = 0; i < w * h; i++) { P[i * 4] = buf[p + i * 4 + rojo]; P[i * 4 + 1] = buf[p + i * 4 + 1]; P[i * 4 + 2] = buf[p + i * 4 + 2 - rojo]; P[i * 4 + 3] = buf[p + i * 4 + 3]; } return { w, h, P }; }
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { let al = null; if (bs === 16) { al = []; if (cc === 'DXT5') { const a0 = buf[p], a1 = buf[p + 1], A = [a0, a1]; for (let k = 1; k < 7; k++) A.push(a0 > a1 ? ((7 - k) * a0 + k * a1) / 7 : k < 5 ? ((5 - k) * a0 + k * a1) / 5 : k === 5 ? 0 : 255); let bits = 0n; for (let k = 5; k >= 0; k--) bits = (bits << 8n) | BigInt(buf[p + 2 + k]); for (let k = 0; k < 16; k++) al.push(A[Number((bits >> BigInt(3 * k)) & 7n)]); } else for (let k = 0; k < 16; k++) al.push(((buf[p + (k >> 1)] >> (k & 1 ? 4 : 0)) & 15) * 17); p += 8; }
    const c0 = buf.readUInt16LE(p), c1 = buf.readUInt16LE(p + 2), ix = buf.readUInt32LE(p + 4), e = c => [(c >> 11) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31], A = e(c0), B = e(c1), T = [A, B, A.map((v, k) => c0 > c1 || bs === 16 ? (2 * v + B[k]) / 3 : (v + B[k]) / 2), A.map((v, k) => c0 > c1 || bs === 16 ? (v + 2 * B[k]) / 3 : 0)]; p += 8;
    for (let k = 0; k < 16; k++) { const X = x + (k & 3), Y = y + (k >> 2); if (X >= w || Y >= h) continue; const c = T[(ix >>> (2 * k)) & 3], o = (Y * w + X) * 4; P[o] = c[0]; P[o + 1] = c[1]; P[o + 2] = c[2]; P[o + 3] = al ? al[k] : 255; } }
  return { w, h, P }; }
class Color { constructor(K, lado) { this.K = K; this.lado = lado || 256; this.T = new Map(); } tex(n) { if (!this.T.has(n)) this.T.set(n, leerDDS(this.K.tex.get(n), this.lado)); return this.T.get(n); }
  muestra(n, u, v) { const t = this.tex(n); if (!t) return null; const x = Math.floor((u - Math.floor(u)) * t.w) % t.w, y = Math.floor((v - Math.floor(v)) * t.h) % t.h, o = (y * t.w + x) * 4; return [t.P[o], t.P[o + 1], t.P[o + 2], t.P[o + 3]]; }
  media(n) { const t = this.tex(n); if (!t) return null; if (!t.med) { const s = [0, 0, 0]; for (let i = 0; i < t.P.length; i += 4) for (let c = 0; c < 3; c++) s[c] += t.P[i + c]; t.med = s.map(q => q / (t.P.length / 4)); } return t.med; }
  // color de lo que se ve en un corte: textura base × detalle (según el material) × luz pareja (ambiente + difusa del material)
  en(h) { const m = h.m, V = m.V, F = m.F, a = F[h.t] * 11, b = F[h.t + 1] * 11, c = F[h.t + 2] * 11, u = V[a + 6] + h.u * (V[b + 6] - V[a + 6]) + h.v * (V[c + 6] - V[a + 6]), v = V[a + 7] + h.u * (V[b + 7] - V[a + 7]) + h.v * (V[c + 7] - V[a + 7]), M = m.mat, base = this.muestra(M.slots.txDiffuse, u, v); if (!base) return null; let q = base.slice(0, 3), al = base[3] / 255;
    if (M.slots.txMask && M.slots.txDetailR) { const k = this.muestra(M.slots.txMask, u, v), w = k[0] + k[1] + k[2] + k[3] || 1, d = [0, 0, 0]; ['R', 'G', 'B', 'A'].forEach((n, i) => { const x = this.media(M.slots['txDetail' + n]) || [128, 128, 128]; for (let c = 0; c < 3; c++) d[c] += x[c] * k[i] / w; }); const mg = M.props.magicMult || 1; q = q.map((x, i) => x * d[i] / 255 * mg * 2); } // × 2: lo que rinde la multicapa frente a ksPerPixel (con el fundido fade_road × 1,2 igualado a la calzada en AC, test98); aproximado
    const L = 0.5 * (M.props.ksAmbient ?? 0.4) + 0.5 * (M.props.ksDiffuse ?? 0.4); return { c: q.map(x => x * L), al }; } }
class Eje { constructor(file) { Object.assign(this, JSON.parse(fs.readFileSync(file, 'utf8'))); this.n = this.dist.length; this.G = new Map(); this.C.forEach((c, i) => { const k = Math.floor(c[0] / 20) * 1e5 + Math.floor(c[1] / 20); let L = this.G.get(k); if (!L) this.G.set(k, L = []); L.push(i); }); }
  i(d) { let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.dist[m] <= d) a = m; else b = m; } return a; }
  xy(d, s) { const i = this.i(d), j = Math.min(this.n - 1, i + 1), t = Math.max(0, Math.min(1, (d - this.dist[i]) / ((this.dist[j] - this.dist[i]) || 1))), T = this.T[i], U = this.T[j], tx = T[0] + (U[0] - T[0]) * t, ty = T[1] + (U[1] - T[1]) * t, L = Math.hypot(tx, ty); return [this.C[i][0] + (this.C[j][0] - this.C[i][0]) * t - ty / L * s, this.C[i][1] + (this.C[j][1] - this.C[i][1]) * t + tx / L * s]; }
  ds(x, y) { let b = 1e9, q = null; const gx = Math.floor(x / 20), gy = Math.floor(y / 20); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) for (const i of this.G.get((gx + a) * 1e5 + gy + c) || []) { const X = x - this.C[i][0], Y = y - this.C[i][1], r = X * X + Y * Y; if (r < b) { b = r; const T = this.T[i]; q = [this.dist[i] + X * T[0] + Y * T[1], -X * T[1] + Y * T[0]]; } } return q; } }
module.exports = { leerKN5, Suelo, leerDDS, Color, Eje, esFisica, esMuro, esAgua, esPiedra, esCalco, esSuelo };
