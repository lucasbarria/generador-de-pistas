// ---------- PINCEL DE TERRENO (UX M3, 22/12/2026) ----------
// NO es otro motor de terreno: es un término más de la altura que calculan Core.buildTerrain y Core.patchTerrain (o.pincel), sobre la misma
// grilla (S.base / ter.H). Una sola fórmula para la generación, la edición en vivo y la vista previa.
//
// Datos (campo OPCIONAL del proyecto `pincelTerreno`; sin él la altura es la de siempre, bit a bit):
//   { v: 1, t: [pincelada, …] } en orden. Pincelada (compacta: ~60–150 bytes, no guarda alturas de la grilla):
//     o: 's' subir | 'b' bajar | 'z' suavizar | 'a' aplanar     r: radio (m)     k: intensidad (subir/bajar: metros; suavizar/aplanar: 0…1)
//     ll: [lat, lon] del primer punto     p: [dx, dy, dx, dy, …] puntos siguientes, cada uno respecto del anterior, en decímetros (este, norte)
//     a: solo 'a': altura pedida (m s. n. m.)     libre: 1 = sin «Proteger el camino»
//     n, c: altura natural del primer punto (m s. n. m.) y distancia al eje (m) al hacerla: para avisar si la elevación o el trazado cambian después
// Están ancladas al LUGAR (lat/lon), no al km: mover el trazado o la elevación no las corre (docs/UX_M8_REBUILD/IMPLEMENTADO_UX_M3.md §2).
//
// REGLA DURA («Proteger el camino», por defecto): el cambio es EXACTAMENTE 0 en todo punto de la grilla a menos de xe + 2 celdas del borde de
// la calzada, con xe = lo que ocupa de ese lado el costado (cordón, cuneta, banquina y talud). Así no cambia ningún triángulo del terreno que
// toque el camino ni lo enterrado bajo él. Afuera el cambio está limitado por tope(e) = e²/(e+6) (e = m desde la zona protegida; pendiente
// agregada ≤ 45°, arranca en 0 y con pendiente 0) y deja de limitar a 60 m. Lo mismo hacia el borde del terreno generado (el horizonte no se mueve).
(function (G) {
  'use strict';
  const RANGO = { r: [5, 150], ks: [0.05, 30], kz: [0.05, 1], pts: 120, max: 3000 }, OPS = { s: 'Subir', b: 'Bajar', z: 'Suavizar', a: 'Aplanar' };
  const CELDAS = 2, E1 = 60, FUERA = 0.1, NB = 8; // NB: celdas hasta el borde del terreno en que el cambio se apaga
  const fin = x => typeof x === 'number' && Number.isFinite(x), cl = (v, a, b) => Math.max(a, Math.min(b, v)), ss = t => { t = t <= 0 ? 0 : t >= 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const metros = o => o === 's' || o === 'b';
  // ---- datos ----
  function motivo(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return 'no es una pincelada'; if (!Object.prototype.hasOwnProperty.call(OPS, s.o)) return 'tipo desconocido';
    if (!fin(s.r) || s.r < RANGO.r[0] || s.r > RANGO.r[1]) return 'radio fuera de rango'; const K = metros(s.o) ? RANGO.ks : RANGO.kz; if (!fin(s.k) || s.k < K[0] || s.k > K[1]) return 'intensidad fuera de rango';
    if (!Array.isArray(s.ll) || !fin(s.ll[0]) || !fin(s.ll[1]) || Math.abs(s.ll[0]) > 90 || Math.abs(s.ll[1]) > 180) return 'posición inválida';
    if (s.p != null && (!Array.isArray(s.p) || s.p.length % 2 || s.p.length > 2 * RANGO.pts || !s.p.every(x => Number.isInteger(x) && Math.abs(x) < 1e5))) return 'recorrido inválido';
    if (s.n != null && !fin(s.n)) return 'altura inválida';
    if (s.o === 'a' && (!fin(s.a) || !fin(s.n) || Math.abs(s.a) > 9000 || Math.abs(s.n) > 9000)) return 'altura inválida'; return null;
  }
  const limpia = s => ({ o: s.o, r: s.r, k: s.k, ll: [s.ll[0], s.ll[1]], ...(s.p && s.p.length ? { p: s.p.slice() } : {}), ...(s.o === 'a' ? { a: s.a } : {}), ...(fin(s.n) ? { n: s.n } : {}), ...(Number.isInteger(s.c) ? { c: s.c } : {}), ...(s.libre ? { libre: 1 } : {}) });
  // dato del proyecto → { v: 1, t } válido o null (sin pinceladas = null: el campo no se guarda). av: avisos de lo descartado
  function normalizar(x, av) {
    if (x == null) return null; const t = x && Array.isArray(x.t) ? x.t : null; if (!t) { if (av) av.push('datos ilegibles'); return null; } const out = [];
    t.forEach((s, i) => { const m = motivo(s) || (out.length >= RANGO.max ? 'demasiadas' : null); if (m) { if (av) av.push(`pincelada ${i + 1}: ${m}`); } else out.push(limpia(s)); });
    return out.length ? { v: 1, t: out } : null;
  }
  // recorrido (m del modelo) → pincelada compacta. Se simplifica (tolerancia: 4 % del radio) y se redondea a 1 dm; TODO lo que se calcula sale
  // de la compacta (también la vista previa), así guardar y reabrir da la misma altura
  function simplificar(P, tol) {
    if (P.length < 3) return P.slice(); const usa = new Uint8Array(P.length); usa[0] = usa[P.length - 1] = 1; const pila = [[0, P.length - 1]];
    while (pila.length) { const [a, b] = pila.pop(); let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const d = distSeg(P[i][0], P[i][1], P[a], P[b]); if (d > m) { m = d; k = i; } } if (m > tol) { usa[k] = 1; pila.push([a, k], [k, b]); } }
    return P.filter((_, i) => usa[i]);
  }
  function distSeg(x, y, A, B) { const vx = B[0] - A[0], vy = B[1] - A[1], L2 = vx * vx + vy * vy; let t = L2 > 0 ? ((x - A[0]) * vx + (y - A[1]) * vy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = A[0] + vx * t - x, dy = A[1] + vy * t - y; return Math.sqrt(dx * dx + dy * dy); }
  function codificar(op, puntos, P) {
    let tol = op.r * 0.04, Q = simplificar(puntos, tol); while (Q.length > RANGO.pts) { tol *= 1.6; Q = simplificar(puntos, tol); }
    const [la, lo] = P.inv(Q[0][0], Q[0][1]), ll = [+la.toFixed(7), +lo.toFixed(7)], [x0, y0] = P.fwd(ll[0], ll[1]), p = []; let cx = 0, cy = 0;
    for (let i = 1; i < Q.length; i++) { const x = Math.round((Q[i][0] - x0) * 10), y = Math.round((Q[i][1] - y0) * 10); if (x === cx && y === cy) continue; p.push(x - cx, y - cy); cx = x; cy = y; }
    return limpia({ ...op, ll, p });
  }
  const puntos = (s, P) => { const [x, y] = P.fwd(s.ll[0], s.ll[1]), out = [[x, y]]; let cx = 0, cy = 0; for (let i = 0; s.p && i < s.p.length; i += 2) { cx += s.p[i]; cy += s.p[i + 1]; out.push([x + cx / 10, y + cy / 10]); } return out; };
  const caja = (pts, r) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of pts) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; } return { minx: a - r, miny: b - r, maxx: c + r, maxy: d + r }; };
  // ---- límites del cambio ----
  const topeE = (e, fin1) => e <= 0 ? 0 : e >= fin1 ? Infinity : e * e / (e + 6) / (1 - e / fin1);
  const limita = (u, c) => { if (c === Infinity || u === 0) return u; if (c <= 0) return 0; const q = Math.abs(u) / c; return u / Math.cbrt(1 + q * q * q); }; // monótona: |salida| < c
  const deslimita = (d, c) => { if (c === Infinity || d === 0) return d; if (c <= 0) return 0; const q = Math.min(0.999, Math.abs(d) / c); return Math.sign(d) * q * c / Math.cbrt(1 - q * q * q); };
  /* K = crear(dato, { P: proyección, h0: altura base del modelo, natural: (x, y) → altura natural del modelo })
       K.grilla(g) → evaluador sobre una grilla (lo llama core.js)     K.extender(rect) → lo que puede cambiar si cambia el terreno en rect     K.corridos: aplanados corridos con la elevación */
  function crear(dato, B) {
    const N = dato && dato.t ? dato.t : []; if (!N.length && !(B && B.vacio)) return null; const corridos = [];
    const arma = s => { const pts = puntos(s, B.P), q = { o: s.o, r: s.r, k: s.k, pts, libre: !!s.libre, bb: caja(pts, s.r), ks: 0, alt: 0 };
      if (s.o === 'a') { const nat = B.natural(pts[0][0], pts[0][1]), dz = nat + B.h0 - s.n, corre = Math.abs(dz) > 0.05; q.alt = s.a - B.h0 + (corre ? dz : 0); if (corre) q.corre = dz; } return q; };
    const T = N.map(arma); T.forEach((q, i) => { if (q.corre) corridos.push({ i, dz: q.corre }); });
    const alcance = (q, res) => q.o === 'z' ? cl(q.r / 2, 1.6 * res, 8 * res) : 0; // radio del promedio de «Suavizar»
    const cruza = (a, b, m) => a.maxx + m >= b.minx && b.maxx + m >= a.minx && a.maxy + m >= b.miny && b.maxy + m >= a.miny;
    // «Suavizar» lee a los vecinos: un cambio en rect puede llegar un poco más allá
    const extender = (rect, res, desde = 0) => { let R = { minx: rect.minx, miny: rect.miny, maxx: rect.maxx, maxy: rect.maxy };
      for (let i = desde; i < T.length; i++) { const q = T[i], ks = alcance(q, res); if (!ks || !cruza(R, q.bb, ks)) continue; const c = q.bb;
        R = { minx: Math.min(R.minx, Math.max(c.minx, R.minx - ks)), miny: Math.min(R.miny, Math.max(c.miny, R.miny - ks)), maxx: Math.max(R.maxx, Math.min(c.maxx, R.maxx + ks)), maxy: Math.max(R.maxy, Math.min(c.maxy, R.maxy + ks)) }; }
      return R; };
    const peso = (q, x, y) => { const b = q.bb; if (x <= b.minx || x >= b.maxx || y <= b.miny || y >= b.maxy) return 0; const P = q.pts; let d = Infinity;
      if (P.length === 1) d = Math.hypot(x - P[0][0], y - P[0][1]); else for (let i = 0; i + 1 < P.length; i++) { const e = distSeg(x, y, P[i], P[i + 1]); if (e < d) d = e; }
      const s = d / q.r; if (s >= 1) return 0; if (metros(q.o)) { const u = 1 - s * s; return u * u; } return ss((1 - s) / 0.5); }; // subir/bajar: loma; suavizar/aplanar: parejo hasta medio radio
    /* g = { nx, ny, res, minx, miny, hay(i, j) = ese punto tiene terreno, base(x, y) = altura sin pincel ni lagos, camino(x, y) = m desde el costado del camino (≤ 0 = encima o enterrado) }
       altura(i, j) = la final (sin lagos); toca(i, j) = alguna pincelada llega; libreDeCamino(i, j) = se puede tocar con el camino protegido; con(pincelada) = altura con una más al final (vista previa) */
    function grilla(g) {
      const { nx, ny, res, minx, miny } = g, NODO = new Map(), CEL = 64, idx = new Map(); // pinceladas por celda de 64 m
      T.forEach((q, i) => { for (let a = Math.floor(q.bb.minx / CEL); a <= Math.floor(q.bb.maxx / CEL); a++) for (let b = Math.floor(q.bb.miny / CEL); b <= Math.floor(q.bb.maxy / CEL); b++) { const k = a * 1e6 + b; (idx.get(k) || idx.set(k, []).get(k)).push(i); } }); const celda = (x, y) => idx.get(Math.floor(x / CEL) * 1e6 + Math.floor(y / CEL));
      const borde = (i, j) => { let m = NB; for (let b = -NB + 1; b < NB; b++) for (let a = -NB + 1; a < NB; a++) { const d = Math.max(Math.abs(a), Math.abs(b)); if (d >= m) continue; const I = i + a, J = j + b; if (I < 0 || J < 0 || I >= nx || J >= ny || !g.hay(I, J)) m = d; } return (m - 1) * res; };
      const nodo = (i, j) => { const k = j * nx + i; let q = NODO.get(k); if (q) return q; const x = minx + i * res, y = miny + j * res, L = [], W = [];
        for (const n of celda(x, y) || []) { const w = peso(T[n], x, y); if (w > 0) { L.push(n); W.push(w); } }
        q = { x, y, i, j, L, W, S: L.length ? new Float64Array(2 * L.length) : null, n: 0, h: NaN, e: NaN, c: NaN, b: NaN }; NODO.set(k, q); return q; };
      const base = q => q.h === q.h ? q.h : (q.h = g.base(q.x, q.y)), cam = q => q.e === q.e ? q.e : (q.e = g.camino(q.x, q.y));
      const topeB = q => q.b === q.b ? q.b : (q.b = topeE(borde(q.i, q.j), (NB - 1) * res)), tope = q => q.c === q.c ? q.c : (q.c = Math.min(topeB(q), topeE(cam(q) - CELDAS * res, E1)));
      // estado del nodo después de las pinceladas < n: [cambio protegido, cambio libre]
      const E0 = [0, 0], estado = (q, n) => { let m = q.L.length; while (m > 0 && q.L[m - 1] >= n) m--; if (!m) return E0;
        while (q.n < m) { const a = q.n, t = T[q.L[a]], pr = a ? [q.S[2 * a - 2], q.S[2 * a - 1]] : E0, r = aplicar(t, q.W[a], q, pr, q.L[a]); q.S[2 * a] = r[0]; q.S[2 * a + 1] = r[1]; q.n = a + 1; }
        return [q.S[2 * m - 2], q.S[2 * m - 1]]; };
      function aplicar(t, w, q, pr, n) {
        const c = t.libre ? topeB(q) : tope(q); if (c <= 0) return pr; const v = t.libre ? pr[1] : pr[0], otro = t.libre ? pr[0] : pr[1]; let nv;
        if (metros(t.o)) nv = limita(deslimita(v, c) + (t.o === 's' ? 1 : -1) * t.k * w, c);
        else { let meta; if (t.o === 'a') meta = t.alt; else { if (cam(q) < FUERA) return pr; meta = plano(t, q, n); } // lo enterrado bajo el camino no se suaviza
          const d = cl(meta - base(q) - otro, -0.98 * c, 0.98 * c); nv = v + (d - v) * t.k * w; if (t.o === 'z' && Math.abs(nv - v) < 1e-7) nv = v; }
        return t.libre ? [pr[0], nv] : [nv, pr[1]];
      }
      // altura del plano que mejor ajusta a los vecinos (mínimos cuadrados con peso): una ladera pareja queda igual aunque falten vecinos (camino, borde)
      function plano(t, q, n) {
        const R = alcance(t, res), m = Math.floor(R / res); let s = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, sh = 0, shx = 0, shy = 0; const h0 = base(q);
        for (let b = -m; b <= m; b++) for (let a = -m; a <= m; a++) { const u = (a * a + b * b) * res * res / (R * R); if (u >= 1) continue; const I = q.i + a, J = q.j + b; if (I < 0 || J < 0 || I >= nx || J >= ny || !g.hay(I, J)) continue;
          const p = nodo(I, J); if (cam(p) < FUERA) continue; const e = estado(p, n), h = base(p) - h0 + e[0] + e[1], w = (1 - u) * (1 - u); s += w; sx += w * a; sy += w * b; sxx += w * a * a; sxy += w * a * b; syy += w * b * b; sh += w * h; shx += w * h * a; shy += w * h * b; }
        const A = sxx * syy - sxy * sxy, B1 = sx * syy - sxy * sy, C1 = sx * sxy - sxx * sy, D = s * A - sx * B1 + sy * C1; // determinante de [[s,sx,sy],[sx,sxx,sxy],[sy,sxy,syy]]
        if (!(Math.abs(D) > 1e-6 * s * s * s)) return h0 + sh / s;
        return h0 + (sh * A - sx * (shx * syy - sxy * shy) + sy * (shx * sxy - sxx * shy)) / D;
      }
      const suma = (q, e) => { const d = e[0] + e[1]; return d === 0 ? base(q) : base(q) + d; };
      return { toca: (i, j) => !!celda(minx + i * res, miny + j * res) /* sin armar el nodo: se pregunta por toda la grilla */ && nodo(i, j).L.length > 0, altura: (i, j) => { const q = nodo(i, j); return suma(q, estado(q, Infinity)); }, base: (i, j) => base(nodo(i, j)), libreDeCamino: (i, j) => tope(nodo(i, j)) > 0, libreDeBorde: (i, j) => topeB(nodo(i, j)) > 0,
        con: s => { const t = arma(s), pasa = t.libre ? topeB : tope; return { t, altura: (i, j) => { const q = nodo(i, j), e = estado(q, Infinity), w = peso(t, q.x, q.y); return suma(q, w > 0 && pasa(q) > 0 ? aplicar(t, w, q, e, Infinity) : e); } }; }, nodos: () => NODO.size };
    }
    return { n: T.length, T, corridos, extender, grilla, alcance, libre: T.some(q => q.libre) };
  }
  const NOMBRE = s => `${OPS[s.o]} · radio ${String(s.r).replace('.', ',')} m · ${metros(s.o) ? String(s.k).replace('.', ',') + ' m' : Math.round(s.k * 100) + ' %'}${s.libre ? ' · sin proteger el camino' : ''}`;
  // zonas que cambian entre dos listas: cajas de las pinceladas que aparecieron, cambiaron o se borraron, y lo que arrastran (Suavizar) las que siguen
  function diferencia(A, B, base, res) {
    const a = A && A.t || [], b = B && B.t || [], ja = a.map(x => JSON.stringify(x)), jb = b.map(x => JSON.stringify(x)); let i = 0; while (i < ja.length && i < jb.length && ja[i] === jb[i]) i++;
    let fa = ja.length, fb = jb.length; while (fa > i && fb > i && ja[fa - 1] === jb[fb - 1]) { fa--; fb--; } if (fa === i && fb === i) return { zonas: [], libre: false };
    const Z = [], sale = a.slice(i, fa), entra = b.slice(i, fb); for (const [L, D] of [[sale, A], [entra, B]]) { if (!L.length) continue; for (const s of L) Z.push(caja(puntos(s, base.P), s.r)); }
    const K1 = crear(A, base), K2 = crear(B, base); const zonas = Z.map(z => { let q = z; if (K1) q = K1.extender(q, res, i); if (K2) q = K2.extender(q, res, i); return q; });
    return { zonas, libre: [...sale, ...entra].some(s => s.libre) };
  }
  // el tramo entero se corre a otro lugar (pantalla inicial: «Cambiar ubicación», misma forma)
  const correr = (D, dLa, dLo) => ({ v: 1, t: D.t.map(s => ({ ...s, ll: [+(s.ll[0] + dLa).toFixed(7), +(s.ll[1] + dLo).toFixed(7)] })) });
  const API = { correr, RANGO, OPS, CELDAS, metros, motivo, normalizar, codificar, puntos, caja, crear, diferencia, nombre: NOMBRE, topeE, limita, deslimita };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.PINCEL = API;
})(typeof window !== 'undefined' ? window : globalThis);
