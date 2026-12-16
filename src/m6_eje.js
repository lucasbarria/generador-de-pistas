// ---------- M6: eje del camino (recuperado de un proyecto o reconstruido desde la calzada del KN5) ----------
// Módulo puro (navegador: window.M6EJE; Node: require). Coordenadas AC (X, Y arriba, Z). Distancia lateral positiva a la
// IZQUIERDA del sentido de avance (vista desde arriba, con Y arriba: izquierda = rotar la tangente (tx, tz) a (tz, -tx)).
//
// reconstruir(): a partir de los vértices de la calzada (mallas clasificadas como calzada o físicas ROAD):
//   1. celdas de ~ancho estimado → centroides; cadena ordenada absorbiendo vecinos (no zigzaguea en bandas anchas);
//   2. suavizado y remuestreo cada `paso` m;
//   3. refinamiento por sección transversal: cada punto se corre al medio de los bordes de la calzada en su sección;
//      la sección da también el ancho y la pendiente transversal (peralte) local.
// Es una INFERENCIA: devuelve confianza y motivos; nunca se presenta como recuperada (MATRIZ_RECUPERABILIDAD.md).
(function (G) {
  'use strict';

  function acumular(puntos) { const s = [0]; for (let i = 1; i < puntos.length; i++) s.push(s[i - 1] + Math.hypot(puntos[i][0] - puntos[i - 1][0], puntos[i][2] - puntos[i - 1][2])); return s; }
  function crear(puntos, extra) {
    const p = puntos.map(q => [+q[0], q[1] == null ? 0 : +q[1], +q[2]]), s = acumular(p);
    const e = Object.assign({ puntos: p, s, longitud: s[s.length - 1] || 0 }, extra || {});
    return e;
  }
  function remuestrear(puntos, paso) {
    const s = acumular(puntos), L = s[s.length - 1], out = []; if (puntos.length < 2) return puntos.map(p => p.slice());
    const n = Math.max(1, Math.round(L / paso)); let j = 0;
    for (let k = 0; k <= n; k++) {
      const d = L * k / n; while (j < s.length - 2 && s[j + 1] < d) j++;
      const t = s[j + 1] > s[j] ? (d - s[j]) / (s[j + 1] - s[j]) : 0, a = puntos[j], b = puntos[j + 1];
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    return out;
  }
  function suavizar(puntos, r) {
    if (puntos.length < 3) return puntos.map(p => p.slice());
    return puntos.map((p, i) => { if (i === 0 || i === puntos.length - 1) return p.slice(); let x = 0, y = 0, z = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(puntos.length - 1, i + r); k++) { x += puntos[k][0]; y += puntos[k][1]; z += puntos[k][2]; c++; } return [x / c, y / c, z / c]; });
  }

  // índice espacial de segmentos (para proyectar muchos puntos)
  function indice(eje) {
    if (eje.__ix) return eje.__ix;
    const C = 25, m = new Map(), P = eje.puntos, bb = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < P.length - 1; i++) {
      const x0 = Math.floor(Math.min(P[i][0], P[i + 1][0]) / C), x1 = Math.floor(Math.max(P[i][0], P[i + 1][0]) / C), z0 = Math.floor(Math.min(P[i][2], P[i + 1][2]) / C), z1 = Math.floor(Math.max(P[i][2], P[i + 1][2]) / C);
      if (x0 < bb[0]) bb[0] = x0; if (x1 > bb[1]) bb[1] = x1; if (z0 < bb[2]) bb[2] = z0; if (z1 > bb[3]) bb[3] = z1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
    }
    const ix = { C, m, bb }; Object.defineProperty(eje, '__ix', { value: ix, enumerable: false, configurable: true }); return ix;
  }
  // proyección de (x, z) sobre el eje: s (distancia a lo largo), off (lateral, + izquierda), y (altura del eje en s)
  function proyectar(eje, x, z) {
    const P = eje.puntos, S = eje.s; if (P.length < 2) return null;
    const ix = indice(eje), cx = Math.floor(x / ix.C), cz = Math.floor(z / ix.C);
    let best = null;
    const probar = i => {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1e-12;
      let t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = a[0] + dx * t, pz = a[2] + dz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.dist) { const L = Math.sqrt(L2); best = { dist: d, i, t, s: S[i] + t * L, tx: dx / L, tz: dz / L, y: a[1] + (b[1] - a[1]) * t, px, pz }; }
    };
    // anillos de celdas alrededor del punto, RECORTADOS a la caja de celdas del eje: un punto lejano (terreno de
    // kilómetros en una pista real) no recorre miles de celdas vacías. Mismo orden de visita que el recorrido completo
    // (X creciente, Z creciente), así los empates de distancia se resuelven igual.
    const [bx0, bx1, bz0, bz1] = ix.bb, rMin = Math.max(0, bx0 - cx, cx - bx1, bz0 - cz, cz - bz1);
    const rMax = Math.max(cx - bx0, bx1 - cx, cz - bz0, bz1 - cz);
    const celda = (X, Z) => { const l = ix.m.get(X + ',' + Z); if (l) for (const i of l) probar(i); };
    for (let r = rMin; r <= rMax && r < rMin + 64 && (!best || best.dist > (r - 1) * ix.C); r++) {
      const xa = Math.max(cx - r, bx0), xb = Math.min(cx + r, bx1), za = Math.max(cz - r, bz0), zb = Math.min(cz + r, bz1);
      for (let X = xa; X <= xb; X++) {
        if (r === 0 || X === cx - r || X === cx + r) { for (let Z = za; Z <= zb; Z++) celda(X, Z); continue; }
        if (cz - r >= bz0) celda(X, cz - r);
        if (cz + r <= bz1) celda(X, cz + r);
      }
    }
    if (!best) for (let i = 0; i < P.length - 1; i++) probar(i); // muy lejos del eje: búsqueda completa
    // lateral + a la IZQUIERDA: AC tiene Z hacia el sur, así que izquierda de (tx, tz) es u = (tz, −tx); off = u·(p − pie)
    // lateral = distancia perpendicular a la RECTA del segmento (también más allá de los extremos del eje)
    const a0 = P[best.i]; best.off = best.tz * (x - a0[0]) - best.tx * (z - a0[2]);
    if (best.t > 0 && best.t < 1) best.off = Math.sign(best.off || 1) * best.dist;
    return best;
  }
  function alturaEn(eje, s) {
    const S = eje.s, P = eje.puntos; if (s <= 0) return P[0][1]; if (s >= eje.longitud) return P[P.length - 1][1];
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const t = (s - S[lo]) / ((S[hi] - S[lo]) || 1); return P[lo][1] + (P[hi][1] - P[lo][1]) * t;
  }

  // ---------- reconstrucción ----------
  // pts: Float32Array/Array plano [x, y, z, x, y, z, …] en coordenadas de mundo AC. opts: { paso (2 m), iteraciones (2) }
  function grilla(pts, C) {
    const m = new Map();
    for (let i = 0; i < pts.length; i += 3) { const k = Math.floor(pts[i] / C) + ',' + Math.floor(pts[i + 2] / C); let c = m.get(k); if (!c) m.set(k, c = [0, 0, 0, 0, []]); c[0] += pts[i]; c[1] += pts[i + 1]; c[2] += pts[i + 2]; c[3]++; c[4].push(i); }
    return m;
  }
  function cadena(cents, C) {
    if (!cents.length) return [];
    const lejano = (o) => { let b = 0, bd = -1; for (let i = 0; i < cents.length; i++) { const d = Math.hypot(cents[i][0] - o[0], cents[i][2] - o[2]); if (d > bd) { bd = d; b = i; } } return b; };
    const ini = lejano(cents[lejano(cents[0])]);
    const libre = new Uint8Array(cents.length).fill(1), out = []; let cur = ini, saltos = 0;
    for (;;) {
      out.push(cents[cur]); libre[cur] = 0;
      for (let i = 0; i < cents.length; i++) if (libre[i] && Math.hypot(cents[i][0] - cents[cur][0], cents[i][2] - cents[cur][2]) < 0.9 * C) libre[i] = 0; // absorbe la banda
      let b = -1, bd = Infinity; for (let i = 0; i < cents.length; i++) if (libre[i]) { const d = Math.hypot(cents[i][0] - cents[cur][0], cents[i][2] - cents[cur][2]); if (d < bd) { bd = d; b = i; } }
      if (b < 0 || bd > 4 * C) break; if (bd > 2 * C) saltos++;
      cur = b;
    }
    const sinVisitar = libre.reduce((a, v) => a + v, 0);
    out.saltos = saltos; out.sinVisitar = sinVisitar; return out;
  }
  function puntosCercanos(G2, C, x, z, r) {
    const out = [], R = Math.ceil(r / C), cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let X = cx - R; X <= cx + R; X++) for (let Z = cz - R; Z <= cz + R; Z++) { const c = G2.get(X + ',' + Z); if (c) for (const i of c[4]) out.push(i); }
    return out;
  }
  function reconstruir(pts, opts) {
    const o = opts || {}, paso = o.paso || 2, motivos = [];
    const n = Math.floor(pts.length / 3); if (n < 3) return null;
    // área ocupada (celdas de 1 m) y largo aproximado (cadena gruesa) → ancho medio
    const fina = grilla(pts, 1), area = fina.size;
    const cents0 = [...grilla(pts, 8).values()].map(c => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
    const c0 = cadena(cents0, 8), L0 = acumular(c0).pop() || 1;
    const ancho0 = Math.min(40, Math.max(2, area / L0));
    const C = Math.min(30, Math.max(3, ancho0 * 1.1));
    const cents = [...grilla(pts, C).values()].map(c => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
    const ch = cadena(cents, C);
    if (ch.length < 2) return null;
    let P = remuestrear(suavizar(ch, 1), paso);
    // refinamiento por secciones
    const G2 = grilla(pts, 2);
    let anchos = [], peraltes = [];
    for (let it = 0; it < (o.iteraciones || 3); it++) {
      anchos = []; peraltes = [];
      P = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, tx = dx / L, tz = dz / L;
        let mn = Infinity, mx = -Infinity, sy = 0, sc = 0, sxy = 0, sxx = 0, sx = 0;
        for (const k of puntosCercanos(G2, 2, p[0], p[2], C * 0.75 + 2)) {
          const qx = pts[k] - p[0], qz = pts[k + 2] - p[2], along = qx * tx + qz * tz; if (Math.abs(along) > Math.max(1.5, paso)) continue;
          const lat = tz * qx - tx * qz; // + izquierda (misma convención que proyectar)
          if (Math.abs(lat) > C * 0.75 + 2) continue;
          if (lat < mn) mn = lat; if (lat > mx) mx = lat; sy += pts[k + 1]; sc++; sx += lat; sxx += lat * lat; sxy += lat * pts[k + 1];
        }
        if (!sc || !(mx > mn)) return p;
        const c = (mn + mx) / 2, den = sc * sxx - sx * sx;
        anchos.push(mx - mn); peraltes.push(den > 1e-9 ? (sc * sxy - sx * sy) / den : 0);
        // el vector unitario lateral (+ izquierda) es u = (tz, −tx): lat = u·q
        return [p[0] + tz * c, sy / sc, p[2] - tx * c];
      });
      P = remuestrear(suavizar(P, 1), paso);
    }
    // extender los extremos hasta donde llega la calzada (los centroides de las celdas quedan ~C/2 adentro)
    for (const fin of [0, 1]) {
      const i0 = fin ? P.length - 1 : 0, i1 = fin ? P.length - 2 : 1, a = P[i0], b = P[i1], L = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1, ux = (a[0] - b[0]) / L, uz = (a[2] - b[2]) / L;
      let mas = 0; for (const k of puntosCercanos(G2, 2, a[0], a[2], C + 4)) { const qx = pts[k] - a[0], qz = pts[k + 2] - a[2], al = qx * ux + qz * uz, lat = Math.abs(qx * uz - qz * ux); if (al > mas && lat < C) mas = al; }
      if (mas > 0.2) { const q = [a[0] + ux * mas, a[1], a[2] + uz * mas]; if (fin) P.push(q); else P.unshift(q); }
    }
    const med = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
    const eje = crear(P, { fuente: 'reconstruido', paso });
    const ancho = med(anchos);
    let conf = 0.85;
    if (ch.saltos) { conf -= 0.15 * Math.min(3, ch.saltos); motivos.push(`${ch.saltos} hueco(s) en la calzada`); }
    if (ch.sinVisitar > 0.1 * cents.length) { conf -= 0.25; motivos.push(`${ch.sinVisitar} zonas de calzada fuera del eje (¿ramales o cruces?)`); }
    if (eje.longitud < 20) { conf -= 0.3; motivos.push('eje muy corto'); }
    motivos.unshift(`eje desde ${n} vértices de calzada; ancho mediano ${ancho != null ? ancho.toFixed(2) : '?'} m; largo ${eje.longitud.toFixed(1)} m`);
    eje.confianza = +Math.max(0.05, Math.min(0.95, conf)).toFixed(2); eje.motivos = motivos;
    eje.ancho = ancho; eje.anchos = anchos.map(v => +v.toFixed(3)); eje.pendienteTransversal = peraltes.map(v => +v.toFixed(4));
    return eje;
  }

  // puntos sobre la superficie de triángulos (cada ~paso m), para que una malla con vértices espaciados (tiras del
  // generador: un vértice cada varios metros) se vea como superficie continua. pos: [x, y, z…] de mundo; idx: índices.
  function muestrearSuperficie(pos, idx, paso, out, max) {
    const o = out || [], lim = max || 600000;
    for (let f = 0; f + 2 < idx.length; f += 3) {
      const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3;
      const lab = Math.hypot(pos[b] - pos[a], pos[b + 2] - pos[a + 2]), lac = Math.hypot(pos[c] - pos[a], pos[c + 2] - pos[a + 2]), lbc = Math.hypot(pos[c] - pos[b], pos[c + 2] - pos[b + 2]);
      const n = Math.min(64, Math.max(1, Math.ceil(Math.max(lab, lac, lbc) / paso)));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
        if (o.length >= lim * 3) return o;
        const u = i / n, v = j / n, w = 1 - u - v;
        o.push(pos[a] * w + pos[b] * u + pos[c] * v, pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v, pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v);
      }
    }
    return o;
  }

  // alturas de una polilínea sin altura (proyecto): la altura de los puntos de calzada más cercanos
  function completarAlturas(eje, pts) {
    const G2 = grilla(pts, 2);
    for (const p of eje.puntos) { let s = 0, c = 0; for (const k of puntosCercanos(G2, 2, p[0], p[2], 3)) { s += pts[k + 1]; c++; } if (c) p[1] = s / c; }
    return eje;
  }
  // ancho y pendiente transversal en cada punto de un eje dado (sin moverlo): para el eje recuperado de un proyecto
  function secciones(eje, pts, radio) {
    const G2 = grilla(pts, 2), P = eje.puntos, R = radio || 8, anchos = [], pend = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L, p = P[i];
      let mn = Infinity, mx = -Infinity, sc = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const k of puntosCercanos(G2, 2, p[0], p[2], R + 2)) { const qx = pts[k] - p[0], qz = pts[k + 2] - p[2]; if (Math.abs(qx * tx + qz * tz) > 1.5) continue; const lat = tz * qx - tx * qz; if (Math.abs(lat) > R) continue; if (lat < mn) mn = lat; if (lat > mx) mx = lat; sc++; sx += lat; sy += pts[k + 1]; sxx += lat * lat; sxy += lat * pts[k + 1]; }
      const den = sc * sxx - sx * sx; if (sc && mx > mn) { anchos.push(+(mx - mn).toFixed(3)); pend.push(+(den > 1e-9 ? (sc * sxy - sx * sy) / den : 0).toFixed(4)); }
    }
    eje.anchos = anchos; eje.pendienteTransversal = pend; return eje;
  }

  // distancia media y máxima de los puntos de A a la polilínea B
  function comparar(a, b) { let s = 0, mx = 0; for (const p of a.puntos) { const q = proyectar(b, p[0], p[2]); s += q.dist; if (q.dist > mx) mx = q.dist; } return { media: s / a.puntos.length, maxima: mx }; }
  function serializable(eje) { if (!eje) return null; const o = {}; for (const k of Object.keys(eje)) o[k] = eje[k]; return o; }

  const API = { secciones, muestrearSuperficie, crear, remuestrear, suavizar, proyectar, alturaEn, reconstruir, completarAlturas, comparar, serializable };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6EJE = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
