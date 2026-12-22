// UX M2: parte la salida del camino en triángulos del lado izquierdo y del derecho (sentido de marcha: s > 0 = izquierda) para comprobar que una
// edición de un lado deja el otro idéntico BIT A BIT. Cada triángulo se guarda con todo lo suyo: clase física (nombre sin números), material,
// posición y UV de sus tres vértices (los bits del float64), resumido en 53 bits (dos mezclas de 32): dos listas iguales = misma malla, sin
// depender de los índices ni guardar textos (con textos, 300 000 triángulos no entraban en memoria).
'use strict';
// s de un punto (x, y) respecto del eje: la estación más cercana (con búsqueda alrededor de la última)
function lateral(r) {
  const C = r.C, T = r.T, n = r.n || C.length, B = 25, G = new Map(); for (let i = 0; i < n; i++) { const k = Math.floor(C[i][0] / B) + ',' + Math.floor(C[i][1] / B); (G.get(k) || G.set(k, []).get(k)).push(i); }
  const cerca = (x, y) => { const a = Math.floor(x / B), b = Math.floor(y / B); let bd = Infinity, bi = -1; for (let R = 1; R <= 3 && bi < 0; R++) for (let p = a - R; p <= a + R; p++) for (let q = b - R; q <= b + R; q++) for (const i of G.get(p + ',' + q) || []) { const d = (C[i][0] - x) ** 2 + (C[i][1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
  return (x, y) => { const i = cerca(x, y); if (i < 0) return null; return { s: -(x - C[i][0]) * T[i][1] + (y - C[i][1]) * T[i][0], d: r.dist[i] + (x - C[i][0]) * T[i][0] + (y - C[i][1]) * T[i][1] }; };
}
const clase = nm => String(nm).replace(/[\d_]+/g, '#');
const F64 = new Float64Array(1), U = new Uint32Array(F64.buffer); let h1 = 0, h2 = 0;
const num = x => { F64[0] = x === 0 ? 0 : x; for (const u of [U[0], U[1]]) { h1 = Math.imul(h1 ^ u, 0x85ebca6b); h1 ^= h1 >>> 13; h2 = Math.imul(h2 ^ u, 0xc2b2ae35); h2 = (h2 << 15) | (h2 >>> 17); } };
const PRE = new Map(), pre = t => { let q = PRE.get(t); if (!q) { h1 = 0x9e3779b9 | 0; h2 = 0x7f4a7c15 | 0; for (let i = 0; i < t.length; i++) num(t.charCodeAt(i)); PRE.set(t, q = [h1, h2]); } return q; };
// { L, R, eje: Float64Array ordenados } triángulos de cada lado; 'eje' = los que cruzan el eje (calcos, líneas)
function porLado(r, meshes, { uv = true, filtro = null } = {}) {
  const lat = lateral(r), out = { L: [], R: [], eje: [] };
  for (const m of meshes) { if (!m.f || !m.f.length || (filtro && !filtro(m))) continue; const conRs = !!(m.rs && m.rs.length === m.v.length), E = conRs ? 1e-9 : 0.02 /* sin rs, s sale de proyectar sobre la estación: en curva, la columna del eje da hasta ~1 cm */, S = conRs ? m.rs : m.v.map(v => { const q = lat(v[0], v[1]); return q ? q.s : NaN; });
    const P = pre(clase(m.name) + '|' + String(m.mat).replace(/\d+/g, '#') + (m.physOnly ? '!' : ''));
    for (const f of m.f) { const a = S[f[0]], b = S[f[1]], c = S[f[2]]; h1 = P[0]; h2 = P[1]; for (const i of f) { const v = m.v[i], t = uv && m.uv && m.uv[i]; num(v[0]); num(v[1]); num(v[2]); if (t) { num(t[0]); num(t[1]); } }
      (a >= -E && b >= -E && c >= -E ? out.L : a <= E && b <= E && c <= E ? out.R : out.eje).push((h1 >>> 0) * 2097152 + ((h2 ^ (h2 >>> 11)) & 2097151)); } }
  for (const k in out) out[k] = Float64Array.from(out[k]).sort(); return out;
}
function comparar(A, B) { let i = 0, j = 0, menos = 0, mas = 0; while (i < A.length || j < B.length) { if (j >= B.length || A[i] < B[j]) { menos++; i++; } else if (i >= A.length || A[i] > B[j]) { mas++; j++; } else { i++; j++; } } return { antes: A.length, despues: B.length, menos, mas, iguales: !menos && !mas }; }
module.exports = { lateral, porLado, comparar, clase };
