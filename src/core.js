// ===== Núcleo geométrico: no depende del navegador =====
const Core = (() => {
  const R = 6378137, D2R = Math.PI / 180;

  // pausa cooperativa: los bucles pesados la consultan; si ya pasaron ms desde t0 devuelve una promesa
  // que le cede el hilo al navegador (la página se pinta, sigue respondiendo y no aparece
  // "el navegador no responde"); si no, devuelve null y el bucle sigue sin costo extra (solo un performance.now() por chequeo)
  const yieldIfOver = (t0, ms = 30) => performance.now() - t0 > ms ? new Promise(r => setTimeout(r, 0)) : null;

  function makeProj(lat0, lon0) {
    const kx = Math.cos(lat0 * D2R) * R * D2R, ky = R * D2R;
    return {
      fwd: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky],
      inv: (x, y) => [lat0 + y / ky, lon0 + x / kx],
    };
  }

  function resample(pts, step, closed) {
    const P = closed ? pts.concat([pts[0]]) : pts.slice();
    const out = [P[0].slice()];
    let acc = 0;
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 1e-6) continue;
      let d = step - acc;
      while (d <= L) { const t = d / L; out.push([ax + (bx - ax) * t, ay + (by - ay) * t]); d += step; }
      acc = L - (d - step);
    }
    if (!closed) {
      const last = P[P.length - 1], lo = out[out.length - 1];
      if (Math.hypot(last[0] - lo[0], last[1] - lo[1]) > step * 0.3) out.push(last.slice());
    } else {
      const lo = out[out.length - 1];
      if (out.length > 2 && Math.hypot(lo[0] - out[0][0], lo[1] - out[0][1]) < step * 0.5) out.pop();
    }
    return out;
  }

  function smooth1D(a, r, closed, keepEnds) {
    const n = a.length; if (r < 1 || n < 3) return a.slice();
    const o = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -r; k <= r; k++) {
        let j = i + k;
        if (closed) j = ((j % n) + n) % n;
        else if (j < 0 || j >= n) continue;
        s += a[j]; c++;
      }
      o[i] = s / c;
    }
    if (!closed && keepEnds) { o[0] = a[0]; o[n - 1] = a[n - 1]; }
    return o;
  }

  function smoothPts(C, r, closed, passes = 2) {
    let xs = C.map(p => p[0]), ys = C.map(p => p[1]);
    for (let p = 0; p < passes; p++) { xs = smooth1D(xs, r, closed, true); ys = smooth1D(ys, r, closed, true); }
    return xs.map((x, i) => [x, ys[i]]);
  }

  function tangents(C, closed) {
    const n = C.length, T = [];
    for (let i = 0; i < n; i++) {
      let a = i - 2, b = i + 2;
      if (closed) { a = (a + n) % n; b = b % n; } else { a = Math.max(0, a); b = Math.min(n - 1, b); }
      let dx = C[b][0] - C[a][0], dy = C[b][1] - C[a][1];
      const L = Math.hypot(dx, dy) || 1; T.push([dx / L, dy / L]);
    }
    return T;
  }

  function newMesh(name, mat) { return { name, mat, v: [], uv: [], f: [] }; }
  // v: [x(east), y(north), h(up)]

  // Malla en forma de cinta: secciones S[i] = array de columnas {x,y,h,u}
  function ribbonMeshes(sections, closed, baseName, mat, vScale, counter, chunk = 1500, keep = null) {
    const meshes = [], n = sections.length;
    const segCount = closed ? n : n - 1;
    for (let s0 = 0; s0 < segCount; s0 += chunk) {
      const s1 = Math.min(segCount, s0 + chunk);
      const m = newMesh(`${counter.next()}${baseName}`, mat);
      const idx = new Map();
      const vid = (i, k) => {
        const key = i * 64 + k;
        if (idx.has(key)) return idx.get(key);
        const ii = i % n, c = sections[ii].cols[k];
        const vv = sections[ii].d / vScale + (i >= n ? sections[n - 1].d / vScale + sections[n - 1].step / vScale - sections[0].d / vScale : 0);
        m.v.push([c.x, c.y, c.h]); m.uv.push([c.u, vv]); if (c.s !== undefined) (m.ds || (m.ds = [])).push([sections[ii].d, c.s]);
        if (c.i !== undefined) { (m.ri || (m.ri = [])).push(c.i); (m.rs || (m.rs = [])).push(c.sc); }
        idx.set(key, m.v.length - 1); return m.v.length - 1;
      };
      for (let i = s0; i < s1; i++) {
        const A = sections[i % n], B = sections[(i + 1) % n];
        if (A.skip || B.skip) continue;
        const nc = A.cols.length;
        for (let k = 0; k < nc - 1; k++) {
          if (keep && !keep(i, k)) continue;
          const a = vid(i, k), b = vid(i + 1, k), c = vid(i + 1, k + 1), d = vid(i, k + 1);
          m.f.push([a, b, c], [a, c, d]);
        }
      }
      if (m.f.length) meshes.push(m);
    }
    return meshes;
  }

  function counterFrom(start) { let i = start; return { next: () => i++ }; }
  const D2R_ = Math.PI / 180;
  function counters() { const c = {}; return k => { c[k] = (c[k] || 0) + 1; return c[k]; }; }
  const MAT = { STONY: 'gravel', STONYL: 'loose', STONYN: 'gravel', STONYB: 'loose', GRAVELN: 'gravel', BANK: 'loose', DITCH: 'ditch', ROAD: 'asphalt', GRAVEL: 'gravel', CLAY: 'clay', WET: 'wet', LOOSE: 'loose', MUD: 'mud', SNOW: 'snow', ICE: 'ice', GRASS: 'grass', POWDER: 'powder' };

  // ---------- Perfil por puntos de control ----------
  // pts: [{d, h, gin?, gout?}] ordenados por d. mode: 'linear' | 'pchip' (suave, sin pasarse) | 'spline' (curva) |
  // 'parabola' (rectas de pendiente unidas con curvas verticales parabólicas de largo vc, como en el diseño vial).
  // gin / gout: pendiente forzada (m/m) al llegar y al salir de cada punto (en los modos suaves); si difieren hay quiebre.
  function profileInterp(pts, mode, vc) {
    const n = pts.length; if (!n) return () => 0; if (n === 1) return () => pts[0].h;
    const D = pts.map(p => p.d), Hh = pts.map(p => p.h), G = [];
    for (let i = 0; i < n - 1; i++) G.push((Hh[i + 1] - Hh[i]) / Math.max(1e-6, D[i + 1] - D[i]));
    const seg = d => { let lo = 0, hi = n - 1; if (d <= D[0]) return 0; if (d >= D[n - 1]) return n - 2; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (D[m] <= d) lo = m; else hi = m; } return lo; };
    if (mode === 'linear') return d => { if (d <= D[0]) return Hh[0]; if (d >= D[n - 1]) return Hh[n - 1]; const i = seg(d); return Hh[i] + G[i] * (d - D[i]); };
    if (mode === 'parabola') {
      // largo de cada curva vertical: no más que el 90% del tramo recto más corto de los dos lados
      const Lv = pts.map((p, i) => i === 0 || i === n - 1 ? 0 : Math.min(vc || 30, 0.9 * (D[i] - D[i - 1]), 0.9 * (D[i + 1] - D[i])));
      return d => {
        if (d <= D[0]) return Hh[0]; if (d >= D[n - 1]) return Hh[n - 1];
        const i = seg(d);
        for (const k of [i, i + 1]) if (k > 0 && k < n - 1 && Lv[k] > 0 && Math.abs(d - D[k]) <= Lv[k] / 2) {
          const x = d - (D[k] - Lv[k] / 2); return Hh[k] - G[k - 1] * Lv[k] / 2 + G[k - 1] * x + (G[k] - G[k - 1]) * x * x / (2 * Lv[k]);
        }
        return Hh[i] + G[i] * (d - D[i]);
      };
    }
    // tangentes (Hermite cúbico): pchip = Fritsch-Carlson (no sobrepasa los puntos), spline = Catmull-Rom
    const Tin = new Array(n), Tout = new Array(n);
    for (let i = 0; i < n; i++) {
      let m;
      if (i === 0) m = G[0]; else if (i === n - 1) m = G[n - 2];
      else if (mode === 'spline') m = (Hh[i + 1] - Hh[i - 1]) / (D[i + 1] - D[i - 1]);
      else { const a = G[i - 1], b = G[i]; if (a * b <= 0) m = 0; else { const w1 = 2 * (D[i + 1] - D[i]) + (D[i] - D[i - 1]), w2 = (D[i + 1] - D[i]) + 2 * (D[i] - D[i - 1]); m = (w1 + w2) / (w1 / a + w2 / b); } }
      Tin[i] = pts[i].gin != null ? pts[i].gin : m; Tout[i] = pts[i].gout != null ? pts[i].gout : (pts[i].gin != null && pts[i].gout == null ? pts[i].gin : m);
    }
    return d => {
      if (d <= D[0]) return Hh[0]; if (d >= D[n - 1]) return Hh[n - 1];
      const i = seg(d), L = D[i + 1] - D[i], t = (d - D[i]) / L, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Hh[i] + (t3 - 2 * t2 + t) * L * Tout[i] + (-2 * t3 + 3 * t2) * Hh[i + 1] + (t3 - t2) * L * Tin[i + 1];
    };
  }

  // ---------- Modo RUTA (tramo / circuito) ----------
  // o: pts, closed, width, hSmooth, height(x,y), lines,
  //    widthAt(d), bankAt(d,k)->grados (con signo de la curva aplicado afuera), offsetAt(d), smoothSecs[{d0,d1}], surfaceAt(d,hLocal)->KEY
  function buildRoute(o) {
    const step = 2, closed = !!o.closed;
    // geometría en planta (no cambia al editar alturas, peralte o ancho): se puede reutilizar entre ediciones en vivo
    const geoKey = o.cache ? o.cache.keyFn() : null;
    let C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR;
    if (o.cache && o.cache.geo && o.cache.geo.key === geoKey) ({ C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR } = o.cache.geo);
    else {
    C = resample(o.pts, step, closed);
    C = smoothPts(C, 3, closed, 2);
    if (o.shapeAt) { // ajustes de forma hechos a mano (arrastrando en 3D)
      let d = 0;
      C = C.map((p, i) => { if (i) d += Math.hypot(p[0] - C[i - 1][0], p[1] - C[i - 1][1]); const [dx, dy] = o.shapeAt(d); return [p[0] + dx, p[1] + dy]; });
    }
    C = resample(C, step, closed);
    n = C.length;
    T = tangents(C, closed);
    dist = [0]; for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
    total = dist[n - 1] + (closed ? Math.hypot(C[0][0] - C[n - 1][0], C[0][1] - C[n - 1][1]) : 0);
    // curvatura (1/m, positiva = gira a la izquierda)
    K = [];
    for (let i = 0; i < n; i++) {
      let a = i - 1, b = i + 1;
      if (closed) { a = (a + n) % n; b = b % n; } else { a = Math.max(0, a); b = Math.min(n - 1, b); }
      const ta = T[a], tb = T[b], ang = Math.atan2(ta[0] * tb[1] - ta[1] * tb[0], ta[0] * tb[0] + ta[1] * tb[1]);
      K.push(ang / Math.max(step, (b - a) * step));
    }
    K = smooth1D(smooth1D(K, 3, closed), 3, closed);
    // alturas
    raw = C.map(p => { const g = o.roadH ? o.roadH(p[0], p[1]) : null; return g != null ? g : o.height(p[0], p[1]); }); // altura del GPS si la hay
    // pendiente lateral del terreno real (positiva = el lado izquierdo es más alto): detecta laderas de montaña
    CS = C.map((p, i) => {
      const nx = -T[i][1], ny = T[i][0], a = o.height(p[0] + nx * 15, p[1] + ny * 15), b = o.height(p[0] - nx * 15, p[1] - ny * 15);
      return (a - b) / 30;
    });
    CS = smooth1D(smooth1D(CS, 8, closed), 8, closed);
    // pendiente de cada lado por separado (+ = el terreno sube al alejarse del camino): camino entre cerros, ladera, terraplén.
    // Se mide entre 10 y 28 m del eje: las dos muestras caen en el mismo tipo de cobertura, así la altura de las copas se cancela.
    // off = cuánto se aparta el modelo de elevación de ese plano a 10 m (sesgo de las copas), para restarlo cerca del camino.
    SLL = []; SLR = []; OFL = []; OFR = [];
    for (let i = 0; i < n; i++) {
      const p = C[i], nx = -T[i][1], ny = T[i][0], h0 = raw[i];
      for (const sd of [1, -1]) {
        const a = o.height(p[0] + sd * nx * 10, p[1] + sd * ny * 10), b = o.height(p[0] + sd * nx * 28, p[1] + sd * ny * 28), sl = (b - a) / 18;
        (sd > 0 ? SLL : SLR).push(sl); (sd > 0 ? OFL : OFR).push(a - (h0 + sl * 10));
      }
    }
    const clampS = A => smooth1D(smooth1D(A, 8, closed), 8, closed).map(v => Math.max(-0.6, Math.min(0.6, v)));
    SLL = clampS(SLL); SLR = clampS(SLR); OFL = smooth1D(OFL, 8, closed); OFR = smooth1D(OFR, 8, closed);
    if (o.cache) o.cache.geo = { key: geoKey, C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR };
    }
    if (o.onCurv) o.onCurv(K, dist, step, closed, total); // Etapa 5: curvas detectadas (banco de ripio, huellas que cortan la curva)
    let hs = raw; const r = Math.max(1, Math.round((o.hSmooth || 0) / step / 2));
    for (let p = 0; p < 3; p++) hs = smooth1D(hs, r, closed, false);
    if (o.smoothSecs && o.smoothSecs.length) {
      let strong = hs; for (let p = 0; p < 4; p++) strong = smooth1D(strong, Math.max(8, r * 3), closed, false);
      const fe = 15;
      hs = hs.map((h, i) => {
        let wgt = 0; const d = dist[i];
        for (const s of o.smoothSecs) {
          const w = d < s.d0 ? 1 - (s.d0 - d) / fe : d > s.d1 ? 1 - (d - s.d1) / fe : 1;
          wgt = Math.max(wgt, Math.max(0, Math.min(1, w)));
        }
        return h * (1 - wgt) + strong[i] * wgt;
      });
    }
    if (o.profileApply) hs = hs.map((h, i) => o.profileApply(dist[i], h)); // perfiles por puntos de control
    if (o.offsetAt) hs = hs.map((h, i) => h + o.offsetAt(dist[i]));
    if (o.levelApply) hs = o.levelApply(dist, hs); // aplanar / pendiente constante (después de las demás ediciones de altura)
    if (o.raise) hs = hs.map((h, i) => h + o.raise(C[i][0], C[i][1])); // rampas de acceso a puentes
    // ancho, peralte, superficie
    let W = dist.map(d => o.widthAt ? o.widthAt(d) : o.width);
    W = smooth1D(smooth1D(W, 4, closed), 4, closed);
    let SL = dist.map((d, i) => {
      const deg = o.bankAt ? o.bankAt(d, K[i]) : 0;
      if (typeof deg === 'object') return Math.tan(deg.abs * D2R_); // inclinación fija (+ = lado izquierdo más alto), también en rectas
      const side = Math.max(-1, Math.min(1, K[i] * 150));
      return -Math.tan(deg * D2R_) * side;
    });
    SL = smooth1D(smooth1D(SL, 4, closed), 4, closed);
    const SURF = dist.map((d, i) => o.surfaceAt ? o.surfaceAt(d, hs[i]) : 'ROAD');
    const segCount = closed ? n : n - 1;
    const crown = 0.02;
    const surfH = (i, s) => hs[i] + crown * (W[i] / 2 - Math.abs(s)) + SL[i] * s;
    // cunetas: 'auto' = a los dos lados salvo donde el terreno cae fuerte (terraplén), más honda del lado del cerro;
    // 'both' = siempre a los dos lados; 'none' = sin cunetas
    const mode = o.ditch || 'none';
    // humedad (0 = firme y seco, 1 = barro) y bosque (0 = campo abierto, 1 = bosque cerrado) en cada punto del eje
    const HUM = dist.map(d => o.humAt ? Math.max(0, Math.min(1, o.humAt(d))) : 0.3), FOR = dist.map(d => o.forestAt ? Math.max(0, Math.min(1, o.forestAt(d))) : 0.5);
    // hondonadas: el camino pasa más bajo que su entorno (±60 m) → junta agua
    const HO = (() => { let a = hs; for (let p = 0; p < 3; p++) a = smooth1D(a, 30, closed, false); return hs.map((h, i) => Math.max(0, Math.min(1, (a[i] - h - 0.15) / 0.8))); })();
    const WETP = HUM.map((h, i) => Math.max(h, HO[i] * 0.8));                     // humedad efectiva del camino
    // ruido suave a lo largo (determinista) para que las cunetas no sean iguales en todo el tramo
    const hsh = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn1 = (x, sd) => { const i0 = Math.floor(x), f = x - i0, t = f * f * (3 - 2 * f); return hsh(i0, sd) * (1 - t) + hsh(i0 + 1, sd) * t; };
    // cuneta: en el bosque, zanja cavada (0,38–0,6 m) más honda del lado del cerro; en campo húmedo, baja y ancha con agua (0,16–0,28 m)
    const autoD = (sl, i, sd) => { if (sl < -0.15) return 0; const v = 0.75 + 0.5 * vn1(dist[i] / 70, sd * 3 + 1), open = (1 - FOR[i]) * Math.min(1, WETP[i] * 1.6);
      const DP = o.ditchP || {}, deep = ((DP.bmin ?? 0.38) + (DP.bext ?? 0.22) * Math.min(1, Math.max(0, (sl + 0.02) / 0.15))) * v, shallow = (DP.cmin ?? 0.16) + (DP.cext ?? 0.12) * vn1(dist[i] / 40, sd * 5 + 2);
      return (deep * (1 - open) + shallow * open) * (DP.k ?? 1); }; // medidas: config/parametros_fisicos.json → geometria.cunetas (PROVISIONALES)
    // accesos y entradas (OSM + procedurales): la cuneta se corta y queda un paso de tierra a nivel
    const ACC = [];
    if (mode !== 'none') {
      for (const a of (o.accesses || [])) ACC.push({ d: a.d, sd: a.sd, w: a.w || 4, osm: true });
      if (o.procAccess !== false) for (let k = 0; k * 260 < total; k++) { const d = k * 260 + hsh(k, 7) * 200 + 30, sd = hsh(k, 8) < 0.5 ? 1 : -1;
        if (d > total - 40 || hsh(k, 9) > 0.32) continue; const i = Math.min(n - 1, Math.round(d / step)), sl = sd > 0 ? SLL[i] : SLR[i];
        if (Math.abs(sl) > 0.12 || FOR[i] > 0.85 || ACC.some(q => Math.abs(q.d - d) < 120)) continue; ACC.push({ d, sd, w: 3.4 + hsh(k, 10) * 1.2 }); }
    }
    const accCut = (i, sd) => { let c = 0; for (const a of ACC) if (a.sd === sd) { const x = Math.abs(dist[i] - a.d) - a.w / 2; c = Math.max(c, x <= 0 ? 1 : Math.max(0, 1 - x / 3)); } return c; };
    let DLs = SLL.map((sl, i) => mode === 'both' ? 0.45 : mode === 'auto' ? autoD(sl, i, 1) : 0);
    let DRs = SLR.map((sl, i) => mode === 'both' ? 0.45 : mode === 'auto' ? autoD(sl, i, -1) : 0);
    // sectores casi sin cuneta y sectores con cuneta marcada, distinto a cada lado (ruido largo, transiciones suaves)
    const gate = (i, sd) => { const v = vn1(dist[i] / 110, sd * 59 + 4) * 0.7 + vn1(dist[i] / 37, sd * 61 + 8) * 0.3, t = Math.max(0, Math.min(1, (v - 0.2) / 0.25)); return 0.12 + 0.88 * t * t * (3 - 2 * t); };
    DLs = DLs.map((v, i) => v * gate(i, 1)); DRs = DRs.map((v, i) => v * gate(i, -1));
    DLs = smooth1D(DLs, 5, closed); DRs = smooth1D(DRs, 5, closed);
    if (ACC.length) { DLs = DLs.map((v, i) => v * (1 - accCut(i, 1))); DRs = DRs.map((v, i) => v * (1 - accCut(i, -1))); }
    // claros, playones y cruces: donde el satélite muestra suelo pelado ancho junto al camino no hay cuneta (es una explanada)
    if (o.clearAt) { const open = (i, sd) => { const b = o.clearAt(dist[i], sd); return b == null ? 0 : Math.max(0, Math.min(1, (b - 0.45) / 0.25)); };
      DLs = smooth1D(DLs.map((v, i) => v * (1 - open(i, 1))), 3, closed); DRs = smooth1D(DRs.map((v, i) => v * (1 - open(i, -1))), 3, closed); }
    // sección editada a mano (cuneta / banquina / talud por tramo y lado): manda sobre lo automático, con transición suave en los extremos
    const secOv = (i, sd) => { const q = o.sectionAt ? o.sectionAt(dist[i], sd) : null; return q && q.t > 0 ? q : null; };
    if (o.sectionAt) { const ap = (A, sd) => A.map((v, i) => { const q = secOv(i, sd); return q && q.ditch != null ? v + (q.ditch - v) * q.t : v; }); DLs = ap(DLs, 1); DRs = ap(DRs, -1); }
    // Etapa 5 · taludes: cuánto queda el terreno de cada lado por ARRIBA (encajonado / desmonte, > 0) o por DEBAJO (terraplén, < 0)
    // del plano del camino. Mezcla lo medido en el modelo de elevación (OFL/OFR, a 10 m) con lo típico de cada piso (fotos), y varía a lo largo.
    // Etapa 6 · BORDES DE RÍO GRANDE (fotos 6870-6899, ESTIMADO_DE_FOTOS): cuatro tipos de costado que cambian a lo largo y son
    // independientes de cada lado. A: franja de ripio suelto → canal de tierra → cordón de tierra removida → pasto. B: cuneta honda
    // asimétrica (6896). C: yuyos en el borde → banquina ancha compactada → cordón bajo cerca del alambrado. D: piedras sueltas →
    // pasto casi al nivel (a veces el camino pasa entre dos lomitas). Tramos de largo al azar (semilla de la pista) con transición suave.
    const BR = o.bordes || null, BTW = [[], []], BTT = [[], []], TIPOS = ['A', 'B', 'C', 'D'];
    if (BR) {
      const pr = BR.probabilidad || { A: 0.35, B: 0.2, C: 0.2, D: 0.25 }, Lmin = +BR.tramo_min_m || 50, Lmax = +BR.tramo_max_m || 300, TR = +BR.transicion_m || 20, sdB = +BR.seed || 1;
      const tot = TIPOS.reduce((a, t) => a + (+pr[t] || 0), 0) || 1;
      [1, -1].forEach((sd, si) => { let d0 = 0, k = 0; const segs = [];
        while (d0 < total + Lmax) { const r1 = hsh(k * 3.1 + sdB * 0.37, sd * 91 + 11), r2 = hsh(k * 5.7 + sdB * 0.53, sd * 97 + 13); const L = Lmin + (Lmax - Lmin) * r1;
          let acc = 0, ty = 'A'; for (const t of TIPOS) { acc += (+pr[t] || 0) / tot; if (r2 <= acc) { ty = t; break; } } segs.push({ d0, d1: d0 + L, ty }); d0 += L; k++; }
        for (let i = 0; i < n; i++) { const d = dist[i], w = { A: 0, B: 0, C: 0, D: 0 };
          let j = segs.findIndex(g => d < g.d1); if (j < 0) j = segs.length - 1; const g = segs[j];
          // mezcla con el tramo vecino en los últimos / primeros TR/2 metros (smoothstep)
          const a = Math.min(1, Math.max(0, (d - g.d0) / TR + 0.5)), b = Math.min(1, Math.max(0, (g.d1 - d) / TR + 0.5)), ss = x => x * x * (3 - 2 * x);
          w[g.ty] += 1; if (a < 1 && j > 0) { const t = 1 - ss(a); w[g.ty] -= t * 0.5; w[segs[j - 1].ty] += t * 0.5; } if (b < 1 && j < segs.length - 1) { const t = 1 - ss(b); w[g.ty] -= t * 0.5; w[segs[j + 1].ty] += t * 0.5; }
          BTW[si].push(w); BTT[si].push(TIPOS.reduce((m, t) => w[t] > w[m] ? t : m, 'A')); } });
      o.__bordesTipos = BTT;
      { const ac = typeof accCut === 'function' ? accCut : () => 0; DLs = DLs.map((v, i) => Math.max(v, 0.2 * (1 - ac(i, 1)))); DRs = DRs.map((v, i) => Math.max(v, 0.2 * (1 - ac(i, -1)))); }
    }
    const TAL = o.tal || null, encOf = (i, sd) => { if (!TAL) return 0; const fp = TAL.fp ? TAL.fp(dist[i]) : 0, ef = (+TAL.encajonado_ripio_m || 0) + ((+TAL.encajonado_pedregoso_m || 0) - (+TAL.encajonado_ripio_m || 0)) * fp;
      const md = Math.max(-1.2, Math.min(1.5, sd > 0 ? OFL[i] : OFR[i])), u = Math.max(0, Math.min(1, +TAL.uso_modelo || 0)), vv = 0.6 + 0.8 * vn1(dist[i] / Math.max(10, +TAL.variacion_m || 90), sd * 83 + 5);
      return (ef * (1 - u) + md * u) * vv * (TAL.k ?? 1); };
    let ENL = new Array(n).fill(0), ENR = new Array(n).fill(0);
    if (TAL) { ENL = smooth1D(ENL.map((_, i) => encOf(i, 1)), 6, closed); ENR = smooth1D(ENR.map((_, i) => encOf(i, -1)), 6, closed); }
    const C5 = o.cun5 || null;
    // perfil transversal de cada costado (distancias desde el borde del ripio):
    // berma de piedras → cuneta en V con fondo → contratalud que sube (o baja) hasta el terreno real de ese lado
    const sideProf = (i, sd, force) => {
      const sl = sd > 0 ? SLL[i] : SLR[i], Dd = force === true ? Math.max(0.13, sd > 0 ? DLs[i] : DRs[i]) : force === false ? 0 : sd > 0 ? DLs[i] : DRs[i], hw = W[i] / 2, edge = surfH(i, sd * hw);
      const ov = secOv(i, sd), ot = ov ? ov.t : 0, mix = (a, b) => b == null ? a : a + (b - a) * ot;
      const slF = (dh, fill, cut) => mix(dh < 0 ? fill : cut, ov ? ov.talud : null); // talud (horizontal : vertical)
      const bare = o.bareAt ? o.bareAt(dist[i], sd) : 1, bw = mix(Math.max(0.25, Math.min(1.0, 0.35 * bare + 0.15)), ov ? ov.berm : null);
      const E = sd > 0 ? ENL[i] : ENR[i], tg0 = e => hs[i] + sl * (hw + e) - 0.05, tg = e => tg0(e) + E;
      const slT = (dh, fill, cut) => TAL ? slF(dh, +TAL.pendiente_terraplen_hv || fill, +TAL.pendiente_desmonte_hv || cut) : slF(dh, fill, cut);
      let pts, xe, clear;
      if (Dd > 0.12 && BR) {
        // Etapa 6 · perfil de cada tipo con los MISMOS 10 puntos (así se mezclan sin saltos y la malla no cambia de forma):
        // 0 borde · 1-2 franja (ripio suelto / yuyos / piedras) · 3-4 canal o banquina · 5 cresta (cordón / pared) · 6 lomo de atrás · 7-9 campo
        const d = dist[i], si = sd > 0 ? 0 : 1, w = BTW[si][i], sdB = (+BR.seed || 1) * 0.1;
        const R = (r, sc, k) => { const a = r && r.length ? r : [r || 0, r || 0]; return a[0] + (a[1] - a[0]) * vn1(d / sc + sdB, sd * 131 + k); };
        const U = e => e / 1.5, prof = {};
        if (w.A > 0.001) { const P = BR.A || {}, sw = R(P.franja_ripio_suelto_m || [0.8, 1.5], 37, 1), dr = R(P.caida_franja_m || [0.03, 0.08], 23, 2), cw = R(P.canal_ancho_m || [0.5, 1.0], 29, 3),
            ch = R(P.canal_hondo_m || [0.08, 0.2], 19, 4), cb = R(P.cordon_base_m || [0.8, 1.5], 17, 5), fu = R(P.campo_sobre_camino_m || [0, 0.3], 61, 6);
          // cordón irregular: alto que cambia cada pocos metros, con cortes (partes bajas) y montículos más altos
          const cut = +P.cortes_cordon || 0.15, nzc = 0.55 * vn1(d / 4.3 + sdB, sd * 151 + 7) + 0.45 * vn1(d / 1.7 + sdB, sd * 157 + 8), gap = vn1(d / 9 + sdB, sd * 163 + 9) < cut ? 0.2 : 1;
          const ckh = R(P.cordon_alto_m || [0.25, 0.55], 11, 10) * (0.6 + 0.8 * nzc) * gap, bot = edge - dr - ch, field = tg0(sw + cw + cb) + E + fu;
          prof.A = [[0, edge], [sw * 0.5, edge - dr * 0.4], [sw, edge - dr], [sw + cw * 0.25, bot + 0.02], [sw + cw, bot], [sw + cw + cb * 0.45, Math.max(field, edge) + ckh], [sw + cw + cb, field + 0.03], [sw + cw + cb + 0.8, field], [sw + cw + cb + 1.8, tg0(sw + cw + cb + 1.8) + E + fu * 0.8], [sw + cw + cb + 3, tg0(sw + cw + cb + 3) + E + fu * 0.6]]; }
        if (w.B > 0.001) { const P = C5 || {}, VAR = Math.max(10, +P.variacion_m || 60), nv = vn1(d / VAR, sd * 29 + 7), up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2));
          const D = ((+P.profundidad_min_m || 0.22) + (+P.profundidad_extra_m || 0.25) * nv) * (1 - 0.4 * up), wsc = 0.85 + 0.3 * vn1(d / 17, sd * 43 + 5);
          const r0 = (+P.redondeo_borde_m || 0.35) * wsc, hvI = (+P.talud_interior_hv || 5) * wsc, fondo = (+P.fondo_m || 0.4) * (0.7 + 0.6 * vn1(d / 11, sd * 37 + 1)) * wsc;
          let hvE = (+P.talud_exterior_hv || 0.8) * (1.6 - 1.1 * nv), bot = edge - D; const top = tg0(Math.max(r0 + 0.5, D * hvI) + fondo + 0.5) + E;
          if (top - bot < 0.12) { bot = Math.min(bot, top - 0.06); hvE = Math.max(hvE, 2.2); }
          const eI = Math.max(r0 + 0.5, (edge - bot) * hvI), e4 = eI + fondo, e5 = e4 + Math.max(0.12, Math.max(0.05, top - bot) * hvE), lip = (+P.voladizo_pasto_m || 0.06) * (0.4 + 0.8 * vn1(d / 5, sd * 61 + 4));
          prof.B = [[0, edge], [r0, edge - Math.min(0.04, D * 0.15)], [eI * 0.7, edge - (edge - bot) * 0.72], [eI, bot + 0.015], [e4, bot], [e5, top], [e5 + 0.12, top + lip], [e5 + 0.6, tg0(e5 + 0.6) + E], [e5 + 1.4, tg0(e5 + 1.4) + E], [e5 + 2.4, tg0(e5 + 2.4) + E]]; }
        if (w.C > 0.001) { const P = BR.C || {}, yw = R(P.yuyos_borde_m || [0.2, 0.4], 13, 21), bq = R(P.banquina_m || [2, 3], 41, 22), dr = R(P.caida_banquina_m || [0.02, 0.08], 31, 23),
            cb = R(P.cordon_base_m || [1, 1.6], 19, 24), nzc = 0.6 * vn1(d / 5.1 + sdB, sd * 171 + 1) + 0.4 * vn1(d / 1.9 + sdB, sd * 173 + 2), ckh = R(P.cordon_alto_m || [0.15, 0.4], 13, 25) * (0.5 + nzc);
          const b0 = edge - dr, field = tg0(yw + bq + cb) + E;
          prof.C = [[0, edge], [yw * 0.5, edge + 0.01], [yw, edge - dr * 0.5], [yw + bq * 0.5, b0], [yw + bq, b0 + 0.01], [yw + bq + cb * 0.45, Math.max(field, b0) + ckh], [yw + bq + cb, field + 0.02], [yw + bq + cb + 0.8, field], [yw + bq + cb + 1.8, tg0(yw + bq + cb + 1.8) + E], [yw + bq + cb + 3, tg0(yw + bq + cb + 3) + E]]; }
        if (w.D > 0.001) { const P = BR.D || {}, pw = R(P.franja_piedras_m || [0.3, 0.7], 11, 31), dr = R(P.caida_m || [0, 0.04], 17, 32), su = R(P.pasto_sube_m || [0, 0.25], 47, 33);
          // lomitas a los dos lados (6871 / 6873): en algunos tramos el terreno sube a los dos costados
          const lom = vn1(d / 140 + sdB, 191) > 1 - (+P.lomitas_a_los_dos_lados || 0.3) ? R(P.lomita_alto_m || [0.4, 1.2], 90, 34) * Math.min(1, (vn1(d / 140 + sdB, 191) - (1 - (+P.lomitas_a_los_dos_lados || 0.3))) * 6) : 0;
          const g = e => tg0(e) + E + su * Math.min(1, e / 3) + lom * Math.min(1, Math.max(0, (e - 1) / 6));
          prof.D = [[0, edge], [pw * 0.5, edge - dr * 0.5], [pw, edge - dr], [pw + 0.3, Math.max(edge - dr, g(pw + 0.3)) ], [pw + 0.8, g(pw + 0.8)], [pw + 1.5, g(pw + 1.5)], [pw + 2.3, g(pw + 2.3)], [pw + 3.3, g(pw + 3.3)], [pw + 4.8, g(pw + 4.8)], [pw + 6.5, g(pw + 6.5)]]; }
        pts = []; let wsum = 0; for (const t of ['A', 'B', 'C', 'D']) wsum += prof[t] ? w[t] : 0;
        for (let k = 0; k < 10; k++) { let e = 0, h = 0; for (const t of ['A', 'B', 'C', 'D']) if (prof[t]) { e += prof[t][k][0] * w[t] / wsum; h += prof[t][k][1] * w[t] / wsum; } pts.push(k <= 5 ? [e, h, U(e)] : [e, h]); }
        for (let k = 1; k < 10; k++) if (pts[k][0] < pts[k - 1][0] + 0.05) pts[k][0] = pts[k - 1][0] + 0.05;
        // el campo se funde con el plano del terreno hacia afuera (sin escalón entre el costado y el pasto): lomitas y 'campo más alto' bajan de a poco
        for (const [k, wq] of [[7, 0.3], [8, 0.65], [9, 1]]) pts[k][1] = pts[k][1] * (1 - wq) + tg(pts[k][0]) * wq;
        xe = pts[9][0]; clear = pts[3][0];
      } else
      if (Dd > 0.12 && C5) {
        // Etapa 5 · cuneta de la foto IMG_6896 (ESTIMADO_DE_FOTOS): ASIMÉTRICA. Desde el borde, talud interior largo y suave cubierto
        // de ripio (empieza redondeado, como un peralte) → fondo angosto casi plano de tierra fina → talud exterior empinado de tierra
        // con terrones hasta el nivel del pasto (que a veces sobresale). Sin bordo. Si el campo queda más alto (encajonado) la pared
        // es más alta; si queda más bajo, la cuneta se achica y se redondea hasta casi desaparecer.
        const d = dist[i], up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2)), VAR = Math.max(10, +C5.variacion_m || 60), nv = vn1(d / VAR, sd * 29 + 7);
        let D = ((+C5.profundidad_min_m || 0.22) + (+C5.profundidad_extra_m || 0.25) * nv) * (1 - 0.4 * up);
        D = mix(D, ov && ov.ditch > 0.12 ? ov.ditch : null);
        const wsc = mix(0.85 + 0.3 * vn1(d / 17, sd * 43 + 5), ov ? ov.wf : null);
        const r0 = (+C5.redondeo_borde_m || 0.35) * wsc, hvI = (+C5.talud_interior_hv || 5) * wsc, fondo = (+C5.fondo_m || 0.4) * (0.7 + 0.6 * vn1(d / 11, sd * 37 + 1)) * wsc;
        // pared de afuera: más vertical donde la cuneta es honda (nv alto), más tendida y redondeada donde es baja
        let hvE = (+C5.talud_exterior_hv || 0.8) * (1.6 - 1.1 * nv) * (0.9 + 0.2 * vn1(d / 7, sd * 53 + 2));
        let bot = edge - D; const top = tg0(Math.max(r0 + 0.5, D * hvI) + fondo + 0.5) + E;   // nivel del campo (con el encajonado / terraplén)
        if (top - bot < 0.12) { bot = Math.min(bot, top - 0.06); hvE = Math.max(hvE, 2.2); } // campo bajo: la cuneta queda al pie, chata y redondeada
        const eI = Math.max(r0 + 0.5, (edge - bot) * hvI), e1 = r0, e2 = eI * 0.7, e3 = eI, e4 = e3 + fondo;
        const wallH = Math.max(0.05, top - bot), e5 = e4 + Math.max(0.12, wallH * hvE), lip = (+C5.voladizo_pasto_m || 0.06) * (0.4 + 0.8 * vn1(d / 5, sd * 61 + 4));
        const U = e => e / 1.5; // Etapa 5: misma escala a lo ancho y a lo largo (1,5 m por repetición): sin estirar
        pts = [[0, edge, U(0)], [e1, edge - Math.min(0.04, D * 0.15), U(e1)], [e2, edge - (edge - bot) * 0.72, U(e2)], [e3, bot + 0.015, U(e3)], [e4, bot, U(e4)], [e5, top, U(e5)],
          [e5 + 0.12, top + lip, U(e5 + 0.12)], [e5 + 0.6, tg0(e5 + 0.6) + E], [e5 + 1.4, tg0(e5 + 1.4) + E], [e5 + 2.4, tg0(e5 + 2.4) + E]];
        xe = e5 + 2.4; clear = e3;
      } else if (Dd > 0.12) {
        // cuneta orgánica, distinta a cada lado: se adapta al monte de ese costado.
        // · ladera que sube (sl > 0): casi no se cava; el fondo queda apenas bajo el borde y la pared de atrás sube con el terreno
        // · terreno que baja: cuneta baja, con la tierra sacada formando un bordo irregular
        // · la profundidad, el ancho y la posición del fondo cambian a lo largo (ruido en tres escalas, semilla propia de cada lado),
        //   así el fondo se corre en diagonal como si lo hubiera ido labrando el agua
        const d = dist[i], open = (1 - FOR[i]) * Math.min(1, WETP[i] * 1.6), wf = (0.85 + 0.35 * vn1(d / 45, sd * 7)) * (1 + 0.6 * open);
        const up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2)), down = Math.max(0, Math.min(1, -sl / 0.15));
        const nz = 0.5 + 0.3 * vn1(d / 17, sd * 29 + 7) + 0.25 * vn1(d / 5.5, sd * 31 + 9) + 0.15 * vn1(d / 2.3, sd * 47 + 2);
        const D = mix(Math.max(0.05, Dd * nz * (1 - 0.8 * up) * (1 - 0.4 * down)), ov && ov.ditch > 0.12 ? ov.ditch * (0.94 + 0.12 * vn1(d / 9, sd * 71 + 3)) : null);
        const ox = (vn1(d / 9, sd * 37 + 1) - 0.5) * 0.55 + (vn1(d / 27, sd * 41 + 3) - 0.5) * 1.0; // corrimiento del fondo (m)
        const ww = wf * (0.75 + 0.55 * vn1(d / 13, sd * 43 + 5)) * mix(1, ov ? ov.wf : null);                                // ancho que respira
        // tierra que sacaron al cavar, amontonada sin forma (en ladera que sube no hay bordo: está el talud)
        const outC = sd === -Math.sign(K[i] || 0) ? Math.min(1, Math.abs(K[i]) * 60) : 0;
        const nL = vn1(d / 7, sd * 11 + 3) * 0.6 + vn1(d / 2.2, sd * 13 + 5) * 0.4, lump = (0.03 + 0.34 * Math.pow(Math.max(0, nL - 0.25), 1.3)) * (1 - 0.75 * open) * (1 - up) * (1 + 1.4 * outC);
        const mw = 0.8 + 0.8 * vn1(d / 12, sd * 17 + 2);
        const a0 = mix(0.08 + 0.06 * vn1(d / 6, sd * 53 + 1), ov ? ov.berm : null), a2 = Math.max(a0 + 0.22, a0 + 0.42 * ww + ox), a1 = a0 + (a2 - a0) * 0.55, a3 = a2 + Math.max(0.2, 0.36 * ww * mw), a4 = a3 + 0.42 * ww * mw;
        const bot = edge - D, crest = Math.max(edge + 0.02, tg(a4)), mtop = (edge + Math.max(0.02, lump)) * (1 - up) + crest * up;
        xe = a4 + 0.8; for (let k = 0; k < 3; k++) { const dh = tg(xe) - mtop; xe = Math.min(ov && ov.talud != null ? 14 : 9, a4 + Math.max(0.8, Math.abs(dh) * slT(dh, 1.5, 1.1))); }
        const top = tg(xe), mid = mtop + (top - mtop) * 0.5 + lump * 0.3;
        // paredes redondeadas (labio, fondo cóncavo, hombro) para que se funda con la banquina y el terreno sin escalón
        const ero = (vn1(d / 3.1, sd * 67 + 2) - 0.5) * 0.06; // labio erosionado, desparejo
        pts = [[0, edge], [a0, edge - D * 0.16 + ero], [a1, bot + D * 0.2], [a2, bot], [a3, bot + (mtop - bot) * 0.58], [a4, mtop - 0.02 - lump * 0.15], [(a4 + xe) / 2, mid], [xe, top]];
        clear = a4 + 0.3;
      } else {
        const b0 = edge - 0.06; xe = bw + 1;
        for (let k = 0; k < 3; k++) { const dh = tg(xe) - b0; xe = Math.min(ov && ov.talud != null ? 14 : 9, bw + Math.max(1, Math.abs(dh) * slT(dh, 1.5, 1.2))); }
        const top = tg(xe), L = (f) => [bw + (xe - bw) * f, b0 + (top - b0) * f];
        pts = [[0, edge], [bw, b0], L(0.33), L(0.66), L(0.85), [xe, top]];
        clear = bw + 0.3;
      }
      // solapa sobre el plano del terreno (una celda de la grilla) y faldón que se mete debajo: sin rajas ni pozos en la unión
      const F = (o.terrRes || 4) * 1.1;
      const Rr = (o.terrRes || 4) * 0.95; pts.push([xe + F, tg(xe + F) + 0.02], [xe + F + Rr, tg(xe + F + Rr) - 0.12]);
      return { pts, xe: xe + F, clear, Dd, sl, E };
    };
    const SP = []; for (let i = 0; i < n; i++) SP.push([sideProf(i, 1), sideProf(i, -1)]);
    const routeSegs = () => {
      const segs = [];
      for (let i = 0; i < segCount; i++) {
        const j = (i + 1) % n, L = SP[i][0], R = SP[i][1], xL = Math.max(L.xe, SP[j][0].xe), xR = Math.max(R.xe, SP[j][1].xe);
        segs.push([C[i][0], C[i][1], C[j][0], C[j][1], hs[i], hs[j], W[i] / 2, SL[i], SL[j], Math.max(xL, xR) + 0.6, Math.max(DLs[i], DRs[i], DLs[j], DRs[j]), CS[i],
          SLL[i], SLR[i], xL, xR, Math.max(DLs[i], DLs[j]), Math.max(DRs[i], DRs[j]), OFL[i], OFR[i], L.clear, R.clear, L.E || 0, R.E || 0]);
      }
      return segs;
    };
    const EX = (() => { const a = SP.map(p => Math.max(p[0].xe, p[1].xe)).sort((p, q) => p - q); return a[Math.floor(a.length * 0.75)] + 0.6; })(); // ancho típico del costado (para ubicar carteles)
    // solo el perfil (alturas, peralte, ancho): para la edición en vivo, sin armar las mallas
    if (o.profileOnly) return { C, T, hs, raw, dist, total, n, K, W, SL, SURF, closed, CS, DL: DLs, DR: DRs, EX, segs: routeSegs() };

    // en horquillas cerradas, el borde interno no puede pasar el centro de la curva (evita que la malla se pliegue)
    const pos = (i, s) => { const nx = -T[i][1], ny = T[i][0], k = K[i]; if (s * k > 0) { const lim = 0.85 / Math.abs(k); if (Math.abs(s) > lim) s = Math.sign(s) * lim; } return [C[i][0] + nx * s, C[i][1] + ny * s]; };
    // huellones (o.rutAt): dos surcos con bordes de barro levantado, tallados en la malla del camino (física real)
    const rutOff = (r, s) => { const rw = r.rw || 0.23, x = Math.abs(Math.abs(s - (r.c || 0)) - r.tw);
      if (x <= rw) { const t = x / rw; return -r.D * (1 - t * t); }                    // canal del surco (fondo redondeado)
      if (x <= rw + 0.16) { const t = (x - rw) / 0.16; return r.D * 0.35 * Math.sin(t * Math.PI); } // labio de barro empujado
      return Math.abs(s - (r.c || 0)) < r.tw - rw - 0.16 ? r.D * (r.hump ?? 0.12) : 0; };                         // lomo central algo más alto
    // columnas de la calzada con relieve (Etapa 4: parámetro columnas_calzada, por defecto 21 = cada 0,1 del medio ancho; V3: 15)
    const SCR = (() => { const nC = o.roadCols && o.roadCols >= 15 ? o.roadCols | 1 : 15; if (nC === 15) return [-1, -0.86, -0.72, -0.58, -0.44, -0.3, -0.15, 0, 0.15, 0.3, 0.44, 0.58, 0.72, 0.86, 1];
      return Array.from({ length: nC }, (_, k) => -1 + 2 * k / (nC - 1)); })();
    // franjas de superficie física a lo ancho: suelto en el lomo central (|f| < 0,12) y en los cordones/bordes (|f| > 0,7), firme en las huellas
    const BANDS = key => { const LK = key === 'STONY' ? 'STONYL' : 'LOOSE', out = []; for (let j = 0; j + 1 < SCR.length; j++) { const f = Math.abs((SCR[j] + SCR[j + 1]) / 2), k = f < 0.12 || f > 0.7 ? LK : key;
      if (out.length && out[out.length - 1][2] === k) out[out.length - 1][1] = j + 1; else out.push([j, j + 1, k]); } return out; };
    const sec = (i, j, dOff, rutMode) => {
      const hw = W[i] / 2;
      if (rutMode) { // todas las secciones del tramo con la misma cantidad de columnas (la malla no se rompe)
        let r = o.rutAt(dist[i]) || { D: 0, tw: 0.78 }; r = { ...r }; if (hw < r.tw + 0.5) r = { D: 0, tw: Math.max(0.45, hw - 0.5) };
        // trayectoria de las ruedas: en curva el par de surcos se corre hacia afuera (hasta 0,3 m; R 50 m → 0,3 m) — PROVISIONAL
        if (r.D > 0 && r.follow !== false) r.c = (r.c || 0) - Math.sign(K[i]) * Math.min(0.3, Math.abs(K[i]) * 15);
        const rw = r.rw || 0.23, T0 = r.tw, c0 = r.c || 0, lim = Math.max(0, hw - T0 - rw - 0.2); r.c = Math.max(-lim, Math.min(lim, c0));
        const cl = v => Math.min(hw - 0.02, Math.max(-hw + 0.02, v)), side = [T0 + rw + 0.16, T0 + rw + 0.08, T0 + rw, T0 + rw / 2, T0, T0 - rw / 2, T0 - rw, T0 - rw - 0.08, T0 - rw - 0.16];
        const S2 = [-hw, ...side.map(v => cl(r.c - v)), cl(r.c), ...side.slice().reverse().map(v => cl(r.c + v)), hw];
        return { cols: S2.map(s => { const [x, y] = pos(i, s); return { x, y, h: surfH(i, s) + rutOff(r, s), u: (s + hw) / W[i], s, i, sc: s }; }), d: dist[i] + dOff, step };
      }
      const SC = o.reliefAt ? SCR : [-1, -0.5, 0, 0.5, 1];
      return { cols: SC.map(f => { const s = f * hw, [x, y] = pos(i, s); return { x, y, h: surfH(i, s), u: (s + hw) / W[i], s, i, sc: s }; }), d: dist[i] + dOff, step };
    };
    // relieve del piso (baches, surcos de agua, morros suaves): se suma a la malla del camino, que es la superficie física.
    // Es todo continuo (sin bordes verticales): la suspensión lo copia y no hay golpes fantasma.
    // contexto del desgaste en cada punto: curvatura, pendiente, y frenada/aceleración (antes y después de las curvas cerradas)
    const GR = smooth1D(hs.map((h, i) => (hs[Math.min(n - 1, i + 1)] - hs[Math.max(0, i - 1)]) / (2 * step)), 4, closed);
    const BZ = (() => { const sharp = K.map(k => Math.max(0, Math.min(1, (Math.abs(k) - 1 / 120) / (1 / 25 - 1 / 120)))), z = new Float32Array(n), W0 = Math.round(70 / step), W1 = Math.round(35 / step);
      for (let i = 0; i < n; i++) { let b = 0; for (let j = i; j <= Math.min(n - 1, i + W0); j++) b = Math.max(b, sharp[j] * (1 - (j - i) / W0)); for (let j = Math.max(0, i - W1); j < i; j++) b = Math.max(b, 0.7 * sharp[j] * (1 - (i - j) / W1)); z[i] = b; } return z; })();
    const keyAt = d => SURF[Math.max(0, Math.min(segCount - 1, Math.floor(d / step)))];
    const surfMix = d => { const a = keyAt(d - 8), b = keyAt(d + 8); if (a === b) return { a, b, t: 0 };
      let j = Math.max(0, Math.floor((d - 8) / step)); while (j < segCount - 1 && SURF[j] === a) j++; const t = Math.max(0, Math.min(1, (d - (j * step - 8)) / 16)); return { a, b, t: t * t * (3 - 2 * t) }; };
    const ctxAt = d => { const f = Math.max(0, Math.min(n - 1.001, d / step)), k = Math.floor(f), u = f - k; return { key: surfMix(d), hum: HUM[k] * (1 - u) + HUM[k + 1] * u, hollow: HO[k] * (1 - u) + HO[k + 1] * u, forest: FOR[k], K: K[k] * (1 - u) + K[k + 1] * u, G: GR[k] * (1 - u) + GR[k + 1] * u, BZ: BZ[k] * (1 - u) + BZ[k + 1] * u }; };
    const addRelief = sc => { if (!o.reliefAt) return sc; const c = ctxAt(sc.d), hw = W[sc.cols[0].i] / 2;
      for (const q of sc.cols) if (Math.abs(q.s) < hw - 0.01) q.h += o.reliefAt(sc.d, q.s, hw, c); return sc; };
    // secciones intermedias cada 0,5 m (entre los puntos del eje, que van cada 2 m): los baches necesitan esa resolución
    const subSecs = (A, B, parts) => { const out = []; for (let k = 1; k < parts; k++) { const t = k / parts;
      out.push({ cols: A.cols.map((a, j) => { const b = B.cols[j]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, u: a.u + (b.u - a.u) * t, s: a.s + (b.s - a.s) * t, i: b.i === a.i + 1 ? a.i + t : a.i, sc: a.sc + (b.sc - a.sc) * t }; }), /* índice fraccionario: el editor interpola el cambio de altura */ d: A.d + (B.d - A.d) * t, step: A.step / parts }); } return out; };
    // Etapa 5 · franjas físicas a lo ancho que siguen la máscara (o.bandClass): huella firme (T), ripio normal (N), lomo y
    // bordes sueltos (L) y banco de ripio afuera de las curvas (B). Cada rueda pisa la superficie de su franja.
    const FAM = { GRAVEL: 'R', LOOSE: 'R', STONY: 'P' }, BKEY = { R: { T: 'GRAVEL', N: 'GRAVELN', L: 'LOOSE', B: 'BANK' }, P: { T: 'STONY', N: 'STONYN', L: 'STONYL', B: 'STONYB' } };
    const PAT = null;
    // tramos consecutivos con la misma superficie (y el mismo patrón de franjas)
    const runs = [];
    for (let i = 0; i < segCount; i++) {
      const key = SURF[i], last = runs[runs.length - 1];
      const rt = !!(o.rutAt && o.rutAt(dist[i])); // huellones: tramo propio (malla de 21 columnas con surcos), el resto conserva sus franjas
      if (last && last.key === key && last.rt === rt) last.i1 = i; else runs.push({ key, i0: i, i1: i, rt });
    }
    const cnt = counters(), meshes = [];
    // ---------- Ripio físico: piedras 3D incrustadas en la calzada ----------
    // Las que sobresalen lo suficiente para mover la suspensión son mallas con nombre de superficie (1GRAVEL…):
    // en Assetto Corsa la malla visible ES la colisión, así que la piedra que se ve y la que toca la goma coinciden.
    // Forma de domo bajo (ancho ≥ 2,2 veces el alto), sin aristas verticales: el rayo de cada rueda sube y baja de a poco,
    // sin picos de colisión. La gravilla fina es sólo visual (sin colisión, se deja de dibujar a ~45 m).
    const STONY = { GRAVEL: 1, CLAY: 0.75, LOOSE: 1.3, STONY: 1.6, STONYL: 1.8, STONYN: 1.7, STONYB: 2.0, GRAVELN: 1.1, BANK: 1.5 }, stoneAmt = o.stones == null ? 1 : +o.stones, stoneGroups = new Map();
    const stats = { phys: 0, vis: 0, big: 0, physByZone: { huella: 0, centro: 0, entreHuellaYBorde: 0, banquina: 0, banco: 0 } };
    const stoneMesh = (key, d, phys) => { const c = Math.floor(d / 100), gk = (phys ? key : 'V') + '|' + c; let m = stoneGroups.get(gk);
      if (!m) { m = newMesh(phys ? `${cnt(key)}${key}` : `STONES_${c}`, 'stone'); m.ri = []; m.rs = []; m.stones = true; if (phys) m.physStones = true; else m.lod = [0, 25]; stoneGroups.set(gk, m); } return m; };
    // una piedra: centro + anillo medio + anillo exterior hundido (nc lados irregulares); p = cuánto sobresale, r = radio
    const putStone = (m, x, y, h, r, p, el, rot, sd, ri, rs, nc) => {
      const b = m.v.length, cr = Math.cos(rot), sr = Math.sin(rot), uo = (Math.floor(hash2(sd, 3, 501) * 4) + 0.5) / 4, vo = (Math.floor(hash2(sd, 4, 502) * 4) + 0.5) / 4, tilt = (hash2(sd, 5, 503) - 0.5) * 0.35 * p;
      const P = (lx, ly, z) => { lx *= el; const X = x + lx * cr - ly * sr, Y = y + lx * sr + ly * cr; m.v.push([X, Y, h + z + tilt * lx / r]); m.uv.push([uo + lx * 0.4, vo + ly * 0.4]); m.ri.push(ri); m.rs.push(rs); };
      const top = 0.85 + 0.3 * hash2(sd, 6, 504); P((hash2(sd, 7, 505) - 0.5) * r * 0.3, (hash2(sd, 8, 506) - 0.5) * r * 0.3, p * top);
      for (let k = 0; k < nc; k++) { const a = (k + 0.35 * (hash2(sd, k, 507) - 0.5)) / nc * 6.2832, q = 0.38 + 0.14 * hash2(sd, k, 508); P(Math.cos(a) * r * q, Math.sin(a) * r * q, p * (0.72 + 0.2 * hash2(sd, k, 509))); }
      for (let k = 0; k < nc; k++) { const a = (k + 0.5 + 0.4 * (hash2(sd, k, 510) - 0.5)) / nc * 6.2832, q = 0.9 + 0.25 * hash2(sd, k, 511); P(Math.cos(a) * r * q, Math.sin(a) * r * q, -0.006 - 0.006 * hash2(sd, k, 512)); }
      for (let k = 0; k < nc; k++) { const k1 = (k + 1) % nc; m.f.push([b, b + 1 + k, b + 1 + k1]); m.f.push([b + 1 + k, b + 1 + nc + k, b + 1 + k1]); m.f.push([b + 1 + k1, b + 1 + nc + k, b + 1 + nc + k1]); }
    };
    // gravilla visual: domo bajo de 5 lados (6 vértices), contorno irregular
    const putPebble = (m, x, y, h, r, p, rot, sd, ri, rs) => { // Etapa 5: canto rodado redondeado (domo de 2 anillos, 13 vértices)
      const b = m.v.length, uo = (Math.floor(hash2(sd, 1, 520) * 4) + 0.5) / 4, vo = (Math.floor(hash2(sd, 2, 521) * 4) + 0.5) / 4, el = 0.7 + 0.5 * hash2(sd, 3, 526), cr = Math.cos(rot), sr = Math.sin(rot);
      const P = (lx, ly, z) => { lx *= el; m.v.push([x + lx * cr - ly * sr, y + lx * sr + ly * cr, h + z]); m.uv.push([uo + lx * 1.0, vo + ly * 1.0]); m.ri.push(ri); m.rs.push(rs); };
      P(0, 0, p);
      for (let k = 0; k < 5; k++) { const a = (k + 0.3 * (hash2(sd, k, 522) - 0.5)) * 1.2566; P(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, p * (0.78 + 0.12 * hash2(sd, k, 527))); }
      for (let k = 0; k < 7; k++) { const a = (k + 0.5 + 0.3 * (hash2(sd, k, 528) - 0.5)) * 0.8976, q = r * (0.9 + 0.2 * hash2(sd, k, 523)); P(Math.cos(a) * q, Math.sin(a) * q, -0.004); }
      for (let k = 0; k < 5; k++) m.f.push([b, b + 1 + k, b + 1 + (k + 1) % 5]);
      for (let k = 0; k < 7; k++) { const j = Math.floor(k * 5 / 7), j2 = Math.floor((k + 1) * 5 / 7) % 5; m.f.push([b + 1 + j, b + 6 + k, b + 6 + (k + 1) % 7]); if (j2 !== j) m.f.push([b + 1 + j, b + 6 + (k + 1) % 7, b + 1 + j2]); }
    };
    const placeStones = (secs, key) => {
      const amt = STONY[key] * stoneAmt; if (!(amt > 0)) return;
      for (let k = 0; k + 1 < secs.length; k++) {
        const A = secs[k], B = secs[k + 1], dl = B.d - A.d; if (!(dl > 0.05) || A.cols.length !== B.cols.length) continue;
        const nC = A.cols.length, s0 = A.cols[0].s, s1 = A.cols[nC - 1].s, hw = (s1 - s0) / 2; if (!(hw > 1)) continue;
        const tw = Math.min(hw * 0.62, 0.78), di = Math.round(A.d * 2);
        // altura de la calzada (con relieve) en (t a lo largo, s a lo ancho), interpolada en la grilla de la cinta
        const at = (t, s) => { let j = 0; while (j < nC - 2 && A.cols[j + 1].s < s) j++; const a0 = A.cols[j], a1 = A.cols[j + 1], b0 = B.cols[j], b1 = B.cols[j + 1], u = Math.max(0, Math.min(1, (s - a0.s) / ((a1.s - a0.s) || 1)));
          const L = (p, q) => p + (q - p) * u, ia = L(a0.i, a1.i), ib = L(b0.i, b1.i);
          // el cuadrado se parte en dos triángulos (no sabemos cuál diagonal): la altura más alta de las dos maneras, así nada queda enterrado
          const h1 = u > t ? a0.h + (a1.h - a0.h) * u + (b1.h - a1.h) * t : a0.h + (b0.h - a0.h) * t + (b1.h - b0.h) * u, h2 = u + t < 1 ? a0.h + (a1.h - a0.h) * u + (b0.h - a0.h) * t : b1.h + (b0.h - b1.h) * (1 - u) + (a1.h - b1.h) * (1 - t);
          return { x: L(a0.x, a1.x) * (1 - t) + L(b0.x, b1.x) * t, y: L(a0.y, a1.y) * (1 - t) + L(b0.y, b1.y) * t, h: Math.max(h1, h2), i: ia * (1 - t) + ib * t }; };
        for (let c = 0, nc = Math.ceil((s1 - s0) / 0.5); c < nc; c++) {
          const sc0 = s0 + c * 0.5;
          for (let q = 0; q < 6; q++) {
            const sd = hash2(di, c * 16 + q, 530) * 1e9 | 0, s = sc0 + 0.5 * hash2(di, c * 16 + q, 531), a = Math.abs(s), f = a / hw; if (a > hw - 0.12) continue;
            const bk = o.bankAt ? o.bankAt(A.d + dl * 0.5, s, hw) : 0;   // Etapa 5: banco de ripio afuera de la curva (foto 6885): piedras sueltas encima y en el borde
            const zone = bk > 0.35 ? 'banco' : Math.abs(a - tw) < 0.3 ? 'huella' : f > 0.8 ? 'banquina' : a < tw ? 'centro' : 'entreHuellaYBorde';
            // densidad por m² — física / visual — según la zona (camino de camiones: huellas compactas, piedras sueltas a los costados)
            const D = { huella: [0.008, 0.6], centro: [0.06, 3.2], entreHuellaYBorde: [0.07, 2.0], banquina: [0.22, 6], banco: [0.35 * bk, 30 * bk] }[zone], cell = 0.5 * dl / 6; // 6 intentos por celda
            const r0 = hash2(sd, 9, 532), t = hash2(sd, 10, 533), P = at(t, s);
            if (r0 < D[0] * amt * cell) { // piedra que la goma toca
              const big = hash2(sd, 11, 534) < (zone === 'banquina' ? 0.07 : zone === 'banco' ? 0.06 * STONY[key] : zone === 'huella' ? 0 : 0.025);
              let r = big ? 0.12 + 0.08 * hash2(sd, 12, 535) : 0.035 + (zone === 'banquina' || zone === 'banco' ? 0.05 : 0.03) * hash2(sd, 12, 535) ** 1.4; // Etapa 5: más chicas (foto 6885: 1–5 cm, alguna de 10–20)
              let p = r * (big ? 0.24 + 0.06 * hash2(sd, 13, 536) : 0.16 + 0.12 * hash2(sd, 13, 536));
              if (zone === 'huella') p = Math.min(p, 0.02); // las ruedas de los camiones las aplastaron
              p = Math.min(p, r * 0.3); // ancho ≥ 3,3 × alto: laderas de ~35° como máximo (sin picos de colisión)
              putStone(stoneMesh(key, A.d, true), P.x, P.y, P.h, r, p, 0.75 + 0.5 * hash2(sd, 14, 537), hash2(sd, 15, 538) * 6.283, sd, P.i, s, big ? 8 : 6);
              stats.phys++; stats.physByZone[zone]++; if (big) stats.big++;
            } else if (r0 < (D[0] + D[1]) * amt * cell) { // gravilla visual
              const r = 0.011 + (zone === 'banquina' || zone === 'banco' ? 0.026 : 0.018) * hash2(sd, 16, 539) ** 1.5; /* cantos de 2–7 cm (foto 6885) */ putPebble(stoneMesh(key, A.d, false), P.x, P.y, P.h, r, r * (0.35 + 0.3 * hash2(sd, 17, 540)), hash2(sd, 18, 541) * 6.283, sd, P.i, s); stats.vis++;
            }
          }
        }
      }
    };
    for (const run of runs) {
      const secs = [];
      const rutMode = !!run.rt;
      let prev = null;
      for (let i = run.i0; i <= run.i1 + 1; i++) { const cur = sec(i % n, 0, i >= n ? total : 0, rutMode);
        if (prev && o.reliefAt) for (const q of subSecs(prev, cur, 4)) secs.push(addRelief(q));
        secs.push(prev = cur); }
      if (o.reliefAt) for (const q of secs) if (q.step === step) addRelief(q);
      // Etapa 5: cada celda de la malla (0,5 m × 1/20 del ancho) toma la superficie de su franja: huella, normal, lomo/bordes
      // o banco. Una malla por superficie con sólo sus celdas (vértices de borde repetidos en la misma posición: sin rajas).
      const cellOK = o.bandClass && FAM[run.key] && !rutMode && secs.length && secs[0].cols.length === SCR.length;
      if (cellOK) { const CL = [];
        for (let q = 0; q + 1 < secs.length; q++) { const A = secs[q], B2 = secs[q + 1], dm = (A.d + B2.d) / 2, hw = W[A.cols[0].i | 0] / 2, row = '';
          let r2 = ''; for (let k = 0; k + 1 < A.cols.length; k++) r2 += o.bandClass(dm, (A.cols[k].s + A.cols[k + 1].s) / 2, hw); CL.push(r2); }
        for (const X of ['T', 'N', 'L', 'B']) { const key = BKEY[FAM[run.key]][X]; if (!CL.some(r2 => r2.includes(X))) continue;
          for (const m of ribbonMeshes(secs, false, key, MAT[run.key], 7, { next: () => cnt(key) }, 1500, (i, k) => CL[i] && CL[i][k] === X)) { m.road = true; meshes.push(m); } }
        if (STONY[run.key]) placeStones(secs, run.key);
        continue; }
      const LKr = run.key === 'MUD' ? 'MUD' : run.key === 'STONY' ? 'STONYL' : 'LOOSE';
      const bands = rutMode && secs.length && secs[0].cols.length === 21 ? [[0, 3, LKr], [3, 7, run.key], [7, 13, LKr], [13, 17, run.key], [17, 20, LKr]] // huellones: lomo y labios con ripio suelto (menos agarre), fondo firme
        : o.reliefAt && !rutMode && (run.key === 'GRAVEL' || run.key === 'CLAY' || run.key === 'STONY') && secs.length && secs[0].cols.length === SCR.length
        ? BANDS(run.key) : [[0, secs.length ? secs[0].cols.length - 1 : 0, run.key]];
      for (const [a, b, key] of bands) { const part = bands.length > 1 ? secs.map(q => ({ ...q, cols: q.cols.slice(a, b + 1) })) : secs;
        for (const m of ribbonMeshes(part, false, key, MAT[run.key], 7, { next: () => cnt(key) })) { m.road = true; meshes.push(m); } }
      if (STONY[run.key] && !rutMode) placeStones(secs, run.key);
    }
    for (const m of stoneGroups.values()) if (m.f.length) meshes.push(m);
    // costados: berma, cuneta y contratalud (o banquina y terraplén donde no hay cuneta)
    // dos cintas por costado: la zanja (o la berma) con su textura a lo ancho, y el talud de pasto con textura
    // a escala real (u = metros / 5), así el pasto no queda estirado en rayas
    const UD = [0, 0.06, 0.28, 0.4, 0.55, 0.64], UV = [0, 0.25, 0.6], CUT_D = 5, CUT_V = 2;
    // Etapa 7 · banda visual de cada costado (borde → cresta del cordón): malla más fina que la física, con terrones en el cordón y
    // UV por distancia REAL sobre la superficie (u = metros de superficie / SB_W, v = metros a lo largo / tramo de 80 m): no se estira en
    // las pendientes. La textura (sb_L_n / sb_R_n) la pinta la app con las texturas de las fotos, sin bloques ni cortes rectos.
    const SB_W = 6.4, SB_P = 100, SB_M = 1.2, SUBK = [2, 2, 2, 2, 5], NSR = 4, sideBands = { L: [], R: [] };
    function sideBand(inner, side, viejo) {
      const tag = side > 0 ? 'L' : 'R', rowsInfo = sideBands[tag], si = side > 0 ? 0 : 1, rows = [];
      for (let q = 0; q < inner.length; q++) { const cs = side > 0 ? inner[q].cols : inner[q].cols.slice().reverse(), i = cs[0].i, w = BTW[si][i] || { A: 0, B: 1, C: 0, D: 0 };
        const P = []; for (let k = 0; k < 5; k++) for (let t = 0; t < SUBK[k]; t++) { const a = cs[k], b = cs[k + 1], u = t / SUBK[k]; P.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, h: a.h + (b.h - a.h) * u, z: k + u }); }
        P.push({ x: cs[5].x, y: cs[5].y, h: cs[5].h, z: 5 });
        rows.push({ d: inner[q].d, P, w, old: !!(viejo && viejo(q)) }); }
      const amp = r => (r.w.A * (r.old ? 0.04 : 0.1) + r.w.B * 0.05 + r.w.C * (r.old ? 0.03 : 0.07)); // alto de los terrones (m), ESTIMADO_DE_FOTOS (6895-6899)
      const pieces = new Map(), piece = p => { let m = pieces.get(p); if (!m) { m = newMesh(`SIDEVIS_${tag}_${p}`, `sb_${tag}_${p}`); m.sideVis = true; m.map = new Map(); pieces.set(p, m); } return m; };
      let prev = null;
      for (let q = 0; q < rows.length - 1; q++) { const A = rows[q], B = rows[q + 1]; if (B.d - A.d > 6) { prev = null; continue; }
        for (let r = 0; r < NSR; r++) { const u0 = r / NSR, u1 = (r + 1) / NSR, dm = A.d + (B.d - A.d) * (u0 + u1) / 2, p = Math.floor(dm / SB_P), m = piece(p), v0 = p * SB_P - SB_M;
          const row = uu => { const d = A.d + (B.d - A.d) * uu, ww = uu < 0.5 ? A : B, am = amp(A) * (1 - uu) + amp(B) * uu, out = []; let arc = 0, last = null;
            for (let c = 0; c < A.P.length; c++) { const a = A.P[c], b = B.P[c], x = a.x + (b.x - a.x) * uu, y = a.y + (b.y - a.y) * uu; let h = a.h + (b.h - a.h) * uu; const z = a.z;
              if (last) arc += Math.hypot(x - last[0], y - last[1], h - last[2]); last = [x, y, h];
              // terrones: en la cara del cordón (franja 4) y un poco en el fondo del canal; bajan a cero en el borde de la franja
              const zf = z >= 4 ? Math.sin(Math.min(1, (z - 4) / 0.95) * Math.PI * 0.92) : z >= 2 && z <= 4 ? 0.18 : 0;
              if (zf > 0 && am > 0) h += am * zf * (clodN(d, arc, side) - 0.45);
              out.push({ x, y, h, d, arc }); }
            return out; };
          const ra = row(u0), rb = row(u1), key = (uu, c) => Math.round((A.d + (B.d - A.d) * uu) * 1000) * 64 + c;
          const vid = (rr, uu, c) => { const k = key(uu, c); if (m.map.has(k)) return m.map.get(k); const pt = rr[c]; m.v.push([pt.x, pt.y, pt.h]); m.uv.push([Math.min(0.999, pt.arc / SB_W), (pt.d - v0) / (SB_P + 2 * SB_M)]); m.map.set(k, m.v.length - 1); return m.v.length - 1; };
          for (let c = 0; c < A.P.length - 1; c++) { const a = vid(ra, u0, c), b = vid(rb, u1, c), cc = vid(rb, u1, c + 1), dd = vid(ra, u0, c + 1); if (side > 0) m.f.push([a, b, cc], [a, cc, dd]); else m.f.push([a, cc, b], [a, dd, cc]); } } }
      for (const r of rows) { const arcK = [0]; let arc = 0; for (let c = 1; c < r.P.length; c++) { const a = r.P[c - 1], b = r.P[c]; arc += Math.hypot(b.x - a.x, b.y - a.y, b.h - a.h); if (Number.isInteger(b.z) || c === r.P.length - 1) arcK.push(arc); }
        rowsInfo.push({ d: r.d, arcK, w: r.w, old: r.old }); }
      for (const m of pieces.values()) { delete m.map; if (m.f.length) meshes.push(m); }
    }
    for (const side of [1, -1]) {
      const Dd = side > 0 ? DLs : DRs, SLs = side > 0 ? SLL : SLR, onBridge = i => o.bridge && o.bridge(C[i][0], C[i][1]);
      // cuneta con barro y agua donde el suelo es húmedo; con piedra donde corta la ladera en seco; normal en el resto
      // el costado toma el suelo del medio del camino (para el agarre de la cuneta y la banquina): un tramo nuevo cuando cambia
      const sideKey = i => onBridge(i) ? 'NONE' : (Dd[i] > 0.12 ? (WETP[i] > 0.55 ? 'DITCHMUD' : SLs[i] > 0.28 && WETP[i] < 0.4 ? 'DITCHROCK' : 'DITCH') : 'VERGE') + ':' + SURF[i], runs2 = [];
      for (let i = 0; i < segCount; i++) { const k = sideKey(i), last = runs2[runs2.length - 1]; if (last && last.key === k) last.i1 = i; else runs2.push({ key: k, i0: i, i1: i }); }
      for (const run of runs2) {
        if (run.key === 'NONE') continue; const roadK = run.key.split(':')[1]; run.key = run.key.split(':')[0]; // en los puentes no hay banquina: se ve el río abajo
        const isD = run.key.startsWith('DITCH'), cut = isD ? CUT_D : CUT_V, U = isD ? UD : UV, inner = [], outer = [], wall = [], bankP = [], BK = !!o.bankMat;
        for (let ii = run.i0; ii <= run.i1 + 1; ii++) {
          const i = ii % n, hw = W[i] / 2, sp0 = SP[i][side > 0 ? 0 : 1], P = (sp0.Dd > 0.12) === isD ? sp0.pts : sideProf(i, side, isD).pts;
          const col = ([e, h], u) => { const [x, y] = pos(i, side * (hw + e)); return { x, y, h, u, i, sc: side * hw }; }, d = dist[i] + (ii >= n ? total : 0);
          const A = P.slice(0, cut + 1).map((q, k) => col(q, q[2] != null ? q[2] : U[k])), Bc = P.slice(cut).map((q, k) => { const c = col(q, q[0] / 5);
            if (o.sideLumpAt && k > 0 && k < P.length - cut - 2) c.h += o.sideLumpAt(d, side, q[0]); return c; }); // montículos del talud (catálogo de costados)
          // tira de barranco (biblioteca): en la cuneta va en la pared de afuera (del fondo al borde); sin cuneta, en el primer tramo del talud. u = 0 abajo, 1 arriba, a escala real
          const rv = a => side > 0 ? a : a.slice().reverse(), nz = (arr, P0, k0) => { const e0 = P0[k0][0], e1 = P0[k0 + arr.length - 1][0]; return arr.map((c, k) => ({ ...c, u: (P0[k0 + k][0] - e0) / Math.max(0.3, e1 - e0) })); };
          let Ain = A, Bout = Bc;
          if (C5 && isD) { /* cuneta de 3 partes: sin pared aparte (la parte exterior es la última franja) */ }
          else if (BK && isD && A.length > 4) { wall.push({ cols: rv(nz(A.slice(3), P, 3)), d, step }); Ain = A.slice(0, 4); }
          else if (BK && !isD && Bc.length > 2) { const kb = Math.min(3, Bc.length - 1); bankP.push({ cols: rv(nz(Bc.slice(0, kb), P, cut)), d, step }); Bout = Bc.slice(kb - 1); }
          inner.push({ cols: rv(Ain), d, step, ty: BR ? BTT[side > 0 ? 0 : 1][i] : null }); outer.push({ cols: rv(Bout), d, step, mat: o.sideMatAt ? o.sideMatAt(d, side) : null });
        }
        // superficie física: cuneta / cuneta húmeda / banquina + suelo del camino (DITCHGRAVEL, SOFTCLAY, VERGEROAD…): agarre apenas menor que el camino
        const key = (run.key === 'DITCHMUD' ? 'SOFT' : isD ? 'DITCH' : 'VERGE') + roadK, mat = run.key === 'DITCHMUD' ? 'ditchmud' : run.key === 'DITCHROCK' ? 'ditchrock' : isD ? 'ditchside' : 'verge';
        if (BR && isD && inner.length > 1 && inner[0].cols.length === 6) {
          // Etapa 6 · materiales y física por tipo de borde y por franja (de adentro hacia afuera: 5 franjas)
          const hs3 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
          const viejo = q => hs3(Math.floor(inner[q].d / 40), side * 19 + 3) < ((inner[q].ty === 'C' ? +(BR.C || {}).cordon_viejo_con_pasto : +(BR.A || {}).cordon_viejo_con_pasto) || 0.4);
          const MAP = { A: ['BLOOSE|loose', 'BLOOSE|loose', 'DBOT|ditchbot', 'DBOT|ditchbot', 'CORDON|ditchwall'], B: ['DSLOPE|loose', 'DSLOPE|loose', 'DBOT|ditchbot', 'DBOT|ditchbot', 'DWALL|ditchwall'],
            C: ['GRASS|grass', 'BANQ|verge', 'BANQ|verge', 'BANQ|verge', 'CORDON|ditchwall'], D: ['BLOOSE|loose', 'BLOOSE|loose', 'GRASS|grass', 'GRASS|grass', 'GRASS|grass'] };
          const cell = (q, k) => { const kk = side > 0 ? k : 4 - k; let c = MAP[inner[q].ty || 'B'][kk]; if (kk === 4 && c.startsWith('CORDON') && viejo(q)) c = 'CORDON|grass'; return c; };
          const combos = new Set(); for (let q = 0; q < inner.length; q++) for (let k = 0; k < 5; k++) combos.add(cell(q, k));
          // física: las mismas franjas de siempre (nombre = superficie), pero invisibles: lo que se ve es la banda pintada de abajo
          for (const cb of combos) { const [k2, m2] = cb.split('|');
            for (const m of ribbonMeshes(inner, false, k2, m2, 1.5, { next: () => cnt(k2) }, 1500, (q, k) => cell(q, k) === cb)) { if (o.sideVis) m.physOnly = true; meshes.push(m); } }
          if (o.sideVis) sideBand(inner, side, viejo);
        } else
        if (C5 && isD && inner.length > 1 && inner[0].cols.length === 6) {
          // tres superficies a lo ancho (foto IMG_6896): talud interior de ripio suelto (DSLOPE), fondo blando (DBOT), talud exterior de
          // tierra firme (DWALL). El límite entre partes salta media franja al azar a lo largo: sin líneas rectas.
          const hs2 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
          const part = (q, k) => { const kk = side > 0 ? k : 4 - k, r = hs2(Math.floor(inner[q].d * 1.3), side * 7 + kk), r2 = hs2(Math.floor(inner[q].d * 0.7), side * 11 + kk);
            void r; void r2; if (kk <= 1) return 'S'; if (kk <= 3) return 'B'; return 'W'; }; // Etapa 5: sin saltos al azar (hacían placas rectangulares claras de ripio suelto dentro del fondo, km 0,26)
          for (const [P2, k2, m2] of [['S', 'DSLOPE', 'loose'], ['B', 'DBOT', run.key === 'DITCHMUD' ? 'ditchmud' : (o.ditchBotMat || 'ditch')], ['W', 'DWALL', o.ditchWallMat || o.bankMat || 'ditchrock']])
            for (const m of ribbonMeshes(inner, false, k2, m2, 1.5, { next: () => cnt(k2) }, 1500, (q, k) => part(q, k) === P2)) meshes.push(m);
        } else
        for (const m of ribbonMeshes(inner, false, key, mat, 7, { next: () => cnt(key) })) meshes.push(m);
        if (wall.length > 1) for (const m of ribbonMeshes(wall, false, key, o.ditchWallMat || o.bankMat, 1.5, { next: () => cnt(key) })) meshes.push(m);
        if (bankP.length > 1) for (const m of ribbonMeshes(bankP, false, key, o.bankMat, 2, { next: () => cnt(key) })) meshes.push(m);
        // el talud cambia de tipo a lo largo (pasto con flores, tierra con agujas de pino, pasto seco con piedras): una malla por tramo
        let a0 = 0; for (let k = 1; k <= outer.length; k++) { if (k < outer.length && (outer[k].mat || 'grass') === (outer[a0].mat || 'grass')) continue;
          const part = outer.slice(a0, Math.min(outer.length, k + 1)); if (part.length > 1) for (const m of ribbonMeshes(part, false, 'GRASS', outer[a0].mat || 'grass', 7, { next: () => 500 + cnt('GRASS') })) meshes.push(m); a0 = k; }
      }
    }
    // accesos: un tramo corto de tierra que sale del camino hacia la propiedad o el sendero (12 m), sin cuneta debajo
    const accessPts = [];
    for (const a of ACC) {
      const i = Math.max(0, Math.min(n - 1, Math.round(a.d / step))), hw = W[i] / 2, sd = a.sd, sl = sd > 0 ? SLL[i] : SLR[i], edge = surfH(i, sd * hw), secsA = [];
      const tx = T[i][0], ty = T[i][1], nx = -ty * sd, ny = tx * sd, x0 = C[i][0] + nx * hw, y0 = C[i][1] + ny * hw, wv = a.w / 2;
      for (let e = 0; e <= 12.001; e += 1.5) { const tgt = hs[i] + sl * (hw + e) - 0.05, t = Math.min(1, e / 5), h = edge * (1 - t * t * (3 - 2 * t)) + tgt * (t * t * (3 - 2 * t)) + 0.04;
        const cx = x0 + nx * e, cy = y0 + ny * e, ww = wv * (1 + 0.15 * Math.min(1, e / 12));
        secsA.push({ cols: [-1, 1].map(k => ({ x: cx + tx * ww * k, y: cy + ty * ww * k, h, u: (k + 1) / 2 * a.w / 5 })), d: e, step: 1.5 }); }
      for (const m of ribbonMeshes(secsA, false, 'GRAVEL', 'gravel', 5, { next: () => cnt('GRAVEL') })) { m.access = true; meshes.push(m); }
      accessPts.push({ x: x0 + nx * 6, y: y0 + ny * 6, r: 8, d: a.d, sd, osm: !!a.osm });
    }
    if (o.lines) {
      const lw = 0.06, lift = 0.02, painted = k => k === 'ROAD' || k === 'WET';
      const mk = (side, dashed) => {
        const secs = [];
        for (let i = 0; i < n; i++) {
          const hw = W[i] / 2, off = side * (hw - 0.3);
          const cols = [off - lw, off + lw].map((s, k) => { const [x, y] = pos(i, s); return { x, y, h: surfH(i, s) + lift, u: k, i, sc: s }; });
          const skip = !painted(SURF[i]) || (dashed && ((dist[i] % 12) > 4 || W[i] < 5.5));
          secs.push({ cols, d: dist[i], step, skip });
        }
        return secs;
      };
      const lc = counterFrom(0);
      for (const [side, dashed] of [[-1, false], [1, false], [0, true]])
        for (const m of ribbonMeshes(mk(side, dashed), closed, 'LINE', 'line', 1, lc)) { m.name = 'LINES_' + m.name.replace(/LINE$/, ''); meshes.push(m); }
    }
    const segs = routeSegs();
    for (const m of meshes) m.route = true;
    return { meshes, segs, C, T, hs, raw, dist, total, n, K, W, SL, SURF, PAT, SCR, closed, CS, DL: DLs, DR: DRs, EX, SP, HUM, HO, FOR, accessPts, ctxAt, stones: stats, sideBands: o.sideVis ? sideBands : null, SB: { W: SB_W, P: SB_P, M: SB_M } };
  }

  // ---------- Modo ZONA (mundo abierto) ----------
  function buildArea(o) {
    const step = o.step || 2, meshes = [], segs = [], cnt = counters(), allLines = [];
    for (const way of o.ways) {
      if (way.pts.length < 2) continue;
      let C = resample(way.pts, step, false);
      if (C.length < 2) continue;
      if (C.length > 6) C = smoothPts(C, 1, false, 1);
      const T = tangents(C, false), hw = way.width / 2, n = C.length;
      const dist = [0]; for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
      const secs = [];
      let hsum = 0;
      for (let i = 0; i < n; i++) {
        const nx = -T[i][1], ny = T[i][0];
        const cols = [-hw, hw].map(s => { const x = C[i][0] + nx * s, y = C[i][1] + ny * s; const h = o.heightS(x, y); hsum += h; return { x, y, h: h + way.lift, u: (s + hw) / way.width }; });
        secs.push({ cols, d: dist[i], step });
      }
      const key = o.keyFor ? o.keyFor(way, hsum / (2 * n)) : way.key;
      meshes.push(...ribbonMeshes(secs, false, key, MAT[key], 7, { next: () => cnt(key) }));
      for (let i = 0; i < n - 1; i++) segs.push([C[i][0], C[i][1], C[i + 1][0], C[i + 1][1], NaN, NaN, hw, 0, 0]);
      allLines.push(C);
    }
    return { meshes, segs, lines: allLines };
  }

  // ---------- Caminos laterales (modo RUTA) ----------
  // Calles que salen del tramo o lo cruzan. Se pegan al camino principal: en el cruce toman su altura
  // y en ~30 m pasan a seguir el terreno. Lo que queda debajo del camino principal se esconde unos cm abajo.
  // o: ways [{pts, width, key}], routeSegs (segs de buildRoute), heightS(x,y), maxDist (m desde el eje del tramo)
  function buildSideRoads(o) {
    const meshes = [], segs = [], lines = [], junctions = [], RS = o.routeSegs, cs = 30, cells = new Map();
    const BLEND = o.blend || 30, VW = 1.2, step = 2;
    let total = 0, k0 = 0, kv = 0;
    RS.forEach((s, si) => {
      const x0 = Math.floor(Math.min(s[0], s[2]) / cs), x1 = Math.floor(Math.max(s[0], s[2]) / cs), y0 = Math.floor(Math.min(s[1], s[3]) / cs), y1 = Math.floor(Math.max(s[1], s[3]) / cs);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = x + ',' + y; (cells.get(k) || cells.set(k, []).get(k)).push(si); }
    });
    const nearest = (x, y, R) => {
      const r = Math.ceil(R / cs), cx = Math.floor(x / cs), cy = Math.floor(y / cs); let best = null;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const list = cells.get((cx + dx) + ',' + (cy + dy)); if (!list) continue;
        for (const si of list) {
          const s = RS[si], vx = s[2] - s[0], vy = s[3] - s[1], L2 = vx * vx + vy * vy || 1e-9;
          let t = ((x - s[0]) * vx + (y - s[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(s[0] + vx * t - x, s[1] + vy * t - y);
          if (!best || d < best.d) best = { d, s, t, lat: (vx * (y - s[1]) - vy * (x - s[0])) / Math.sqrt(L2) };
        }
      }
      return best && best.d <= R ? best : null;
    };
    const routeH = q => { const s = q.s, hw = s[6], lat = Math.max(-hw, Math.min(hw, q.lat)); return s[4] + (s[5] - s[4]) * q.t + (s[7] + (s[8] - s[7]) * q.t) * lat + 0.02 * (hw - Math.abs(lat)); };
    // altura de la superficie del lateral en (x, y)
    const hAt = (x, y) => {
      const q = nearest(x, y, BLEND + 40);
      if (!q || isNaN(q.s[4])) return o.heightS(x, y);
      const e = q.d - q.s[6];
      if (e < 0.3) return routeH(q) - 0.04; // debajo del camino principal: queda tapado
      let w = Math.min(1, e / BLEND); w = w * w * (3 - 2 * w);
      return routeH(q) * (1 - w) + o.heightS(x, y) * w + 0.04 * Math.min(1, e / 1.5);
    };
    for (const way of o.ways) {
      if (way.pts.length < 2) continue;
      let C0 = resample(way.pts, step, false);
      if (C0.length > 6) C0 = smoothPts(C0, 1, false, 1);
      // partes dentro del margen de terreno
      const runs = []; let cur = null;
      for (const p of C0) { const q = nearest(p[0], p[1], o.maxDist); if (q) { if (!cur) runs.push(cur = []); cur.push(p); } else cur = null; }
      for (const C of runs) {
        if (C.length < 3) continue;
        const n = C.length, T = tangents(C, false), hw = way.width / 2;
        const dist = [0]; for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
        total += dist[n - 1];
        const road = [], vL = [], vR = [], HC = [], SLp = [];
        for (let i = 0; i < n; i++) {
          const nx = -T[i][1], ny = T[i][0], P = sg => [C[i][0] + nx * sg, C[i][1] + ny * sg];
          const [xl, yl] = P(-hw), [xr, yr] = P(hw), hl = hAt(xl, yl), hr = hAt(xr, yr);
          const q = nearest(C[i][0], C[i][1], o.maxDist + 50), inside = q && q.d < q.s[6] + (q.s[9] || 0) + 0.5;
          road.push({ cols: [{ x: xl, y: yl, h: hl, u: 0 }, { x: xr, y: yr, h: hr, u: 1 }], d: dist[i], step });
          const [xo, yo] = P(-hw - VW), [xo2, yo2] = P(hw + VW);
          vL.push({ cols: [{ x: xo, y: yo, h: hAt(xo, yo) - 0.12, u: 1 }, { x: xl, y: yl, h: hl - 0.01, u: 0 }], d: dist[i], step, skip: inside });
          vR.push({ cols: [{ x: xr, y: yr, h: hr - 0.01, u: 0 }, { x: xo2, y: yo2, h: hAt(xo2, yo2) - 0.12, u: 1 }], d: dist[i], step, skip: inside });
          HC.push((hl + hr) / 2 - 0.04); SLp.push((hl - hr) / (2 * hw));
        }
        for (const m of ribbonMeshes(road, false, way.key, MAT[way.key], 7, { next: () => 3000 + (k0++) })) meshes.push(m);
        for (const secs of [vL, vR]) for (const m of ribbonMeshes(secs, false, 'GRASS', 'verge', 7, { next: () => 3600 + (kv++) })) meshes.push(m);
        for (let i = 0; i < n - 1; i++) segs.push([C[i][0], C[i][1], C[i + 1][0], C[i + 1][1], HC[i], HC[i + 1], hw, SLp[i], SLp[i + 1], VW, 0, 0]);
        for (let i = 0; i < n; i++) { const q = nearest(C[i][0], C[i][1], 20); if (q && q.d < q.s[6] + 3 && !junctions.some(j => Math.hypot(j[0] - C[i][0], j[1] - C[i][1]) < 15)) junctions.push(C[i]); }
        lines.push(C);
      }
    }
    return { meshes, segs, lines, junctions, total };
  }

  // ---------- Terreno ----------
  // o.surfAt(hLocal, pendiente, x, y) -> [CLAVE_FISICA, material]
  const DEF_SURF = ['GRASS', 'grass'];
  // índice de segmentos del camino y parámetros para calcular la altura del terreno en cualquier punto
  function terrainCtx(o) {
    const { bbox } = o;
    const cs = 40, hx = Math.ceil((bbox.maxx - bbox.minx) / cs) + 1, hy = Math.ceil((bbox.maxy - bbox.miny) / cs) + 1;
    const cells = new Array(hx * hy);
    let maxHW = 0, maxEX = 0;
    o.segs.forEach((s, si) => {
      maxHW = Math.max(maxHW, s[6]); maxEX = Math.max(maxEX, s[9] || 0);
      const x0 = Math.floor((Math.min(s[0], s[2]) - bbox.minx) / cs), x1 = Math.floor((Math.max(s[0], s[2]) - bbox.minx) / cs);
      const y0 = Math.floor((Math.min(s[1], s[3]) - bbox.miny) / cs), y1 = Math.floor((Math.max(s[1], s[3]) - bbox.miny) / cs);
      for (let cy = Math.max(0, y0); cy <= Math.min(hy - 1, y1); cy++)
        for (let cx = Math.max(0, x0); cx <= Math.min(hx - 1, x1); cx++) { const k = cy * hx + cx; (cells[k] || (cells[k] = [])).push(si); }
    });
    const R1 = maxHW + Math.max(Math.max(o.flat, maxEX) + o.blend, o.edgeFix ? 55 : 0, maxEX + 20);
    return { o, cs, hx, hy, cells, R1, rr1: Math.ceil(R1 / cs) };
  }
  // altura del terreno en (x, y): el natural, aplanado y fundido bajo el camino
  function terrainPointH(ctx, x, y) {
    const { o, cs, hx, hy, cells, rr1 } = ctx, bbox = o.bbox, F = o.flat, B = o.blend, depth = o.depth;
    const cx = Math.floor((x - bbox.minx) / cs), cy = Math.floor((y - bbox.miny) / cs);
    let h = o.height(x, y); const hNat = h;
    let best = Infinity, bS = null, bT = 0, bLat = 0;
    for (let dy = -rr1; dy <= rr1; dy++) for (let dx = -rr1; dx <= rr1; dx++) {
      const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= hx || Y >= hy) continue;
      const list = cells[Y * hx + X]; if (!list) continue;
      for (const si of list) {
        const s = o.segs[si], vx = s[2] - s[0], vy = s[3] - s[1], L2 = vx * vx + vy * vy || 1e-9;
        let t = ((x - s[0]) * vx + (y - s[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = s[0] + vx * t - x, py = s[1] + vy * t - y, e = Math.sqrt(px * px + py * py) - s[6];
        if (e < best) { best = e; bS = s; bT = t; bLat = (vx * (y - s[1]) - vy * (x - s[0])) / Math.sqrt(L2); }
      }
    }
    // tramo con perfil transversal propio (cuneta + contratalud): el terreno sigue la ladera de ESE lado
    if (bS && bS[12] !== undefined && !isNaN(bS[4])) {
      const left = bLat > 0, sl = left ? bS[12] : bS[13], xe = left ? bS[14] : bS[15], Dd = left ? bS[16] : bS[17], off = left ? bS[18] : bS[19];
      const hc = bS[4] + (bS[5] - bS[4]) * bT, hw = bS[6], EE = (left ? bS[22] : bS[23]) || 0, tg = e => hc + sl * (hw + e) - 0.05 + EE;
      const slr = bS[7] + (bS[8] - bS[7]) * bT, edgeH = hc + slr * (left ? hw : -hw);
      if (best < 0) h = hc + slr * Math.max(-hw, Math.min(hw, bLat)) - depth - (bS[10] || 0);
      else if (best < xe + 0.1) h = Math.min(edgeH - Dd, tg(xe)) - 0.45 - 0.5 * Math.max(0, -sl) * (o.res || 4);
      else {
        const t = tg(best);
        if (o.edgeFix) {
          // el detalle natural del terreno se suma de a poco (sin el sesgo de las copas), y desde 30 m vuelve al natural
          const allow = 0.03 + 0.1 * Math.max(0, best - xe), hc2 = t + Math.max(-allow, Math.min(allow, h - off - t));
          if (best <= 30) h = hc2; else { let w = Math.min(1, (best - 30) / 25); w = w * w * (3 - 2 * w); h = hc2 * (1 - w) + h * w; }
        } else { let w = Math.min(1, (best - xe) / Math.max(6, B)); w = w * w * (3 - 2 * w); h = t * (1 - w) + h * w; }
      }
      if (o.carve) { const cv = o.carve(x, y); if (cv > 0) h = Math.min(h, hNat - 0.15) - cv; }
      if (o.lakes) h = lakeAdj(o.lakes, x, y, h);
      return h;
    }
    const Fz = bS ? Math.max(F, bS[9] || 0) : F, dd = bS ? (bS[10] || 0) : 0;
    // relieve junto al camino: la elevación del satélite incluye la altura de las copas de los árboles y arma
    // paredones falsos al lado del camino. Cerca del camino el terreno sigue el plano de la ladera real
    // (pendiente lateral medida a 15 m de cada lado) y solo se aparta de a poco; desde 30 m vuelve al natural.
    if (o.edgeFix && bS && !isNaN(bS[4]) && best < 55) {
      const target = bS[4] + (bS[5] - bS[4]) * bT + (bS[11] || 0) * bLat, allow = 0.4 + 0.08 * Math.max(0, best - Fz);
      const hc = target + Math.max(-allow, Math.min(allow, h - target));
      if (best <= 30) h = hc; else { let w = (best - 30) / 25; w = w * w * (3 - 2 * w); h = hc * (1 - w) + h * w; }
    }
    if (bS && best < Fz + B) {
      let bH;
      if (isNaN(bS[4])) bH = o.heightS(x, y);
      else {
        const sl = bS[7] + (bS[8] - bS[7]) * bT, lat = Math.max(-bS[6], Math.min(bS[6], bLat));
        bH = bS[4] + (bS[5] - bS[4]) * bT + sl * lat;
      }
      if (best < Fz) h = bH - depth - dd;
      else { let t = (best - Fz) / B; t = t * t * (3 - 2 * t); h = (bH - depth - dd) * (1 - t) + h * t; }
    }
    if (o.carve) { const cv = o.carve(x, y); if (cv > 0) h = Math.min(h, hNat - 0.15) - cv; } // el cauce sigue su nivel natural aunque el camino suba al puente
    if (o.lakes) h = lakeAdj(o.lakes, x, y, h);
    return h;
  }
  // lagos puestos a mano: lecho hundido adentro y orilla aplanada hasta el nivel del agua
  function lakeAdj(lakes, x, y, h) {
    for (const L of lakes) {
      const d = Math.hypot(x - L.x, y - L.y), bank = L.bank || 6; if (d >= L.r + bank) continue;
      if (d < L.r) { let t = Math.min(1, (L.r - d) / Math.max(1, L.r * 0.35)); t = t * t * (3 - 2 * t); h = Math.min(h, L.h - 0.35 - L.depth * t); }
      else { let t = 1 - (d - L.r) / bank; t = t * t * (3 - 2 * t); h = h * (1 - t) + Math.min(h, L.h + 0.05) * t; }
    }
    return h;
  }
  // recalcula el terreno solo dentro de un rectángulo (edición en vivo). Devuelve los puntos de la grilla que cambiaron.
  function patchTerrain(ter, o, rect) {
    const ctx = terrainCtx(o), { bbox, res } = o, { nx, ny, H, need } = ter, changed = [];
    const i0 = Math.max(0, Math.floor((rect.minx - bbox.minx) / res)), i1 = Math.min(nx - 1, Math.ceil((rect.maxx - bbox.minx) / res));
    const j0 = Math.max(0, Math.floor((rect.miny - bbox.miny) / res)), j1 = Math.min(ny - 1, Math.ceil((rect.maxy - bbox.miny) / res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i; if (!need[k]) continue;
      const h = terrainPointH(ctx, bbox.minx + i * res, bbox.miny + j * res);
      if (Math.abs(h - H[k]) > 1e-4) { changed.push(k, H[k]); H[k] = h; }
    }
    return { changed, i0, i1, j0, j1 };
  }

  async function buildTerrain(o, progress) {
    const { bbox, res } = o;
    const nx = Math.floor((bbox.maxx - bbox.minx) / res) + 1, ny = Math.floor((bbox.maxy - bbox.miny) / res) + 1;
    const ctx = terrainCtx(o), { cs, hx, hy, cells } = ctx;
    let near = null, t0y = performance.now(), pr = null;
    if (isFinite(o.margin)) {
      near = new Uint8Array(hx * hy);
      // margen por tramo (o.segMargin[si]): en bosque cerrado no hace falta generar tanto campo, no se ve
      for (let cy = 0; cy < hy; cy++) { for (let cx = 0; cx < hx; cx++) { const list = cells[cy * hx + cx]; if (!list) continue;
        const mg = o.segMargin ? Math.max(...list.map(si => o.segMargin[si] != null ? o.segMargin[si] : o.margin)) : o.margin, rr = Math.ceil(mg / cs);
        for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
          const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < hx && Y < hy && (dx * dx + dy * dy) * cs * cs <= (mg + cs * 1.5) ** 2) near[Y * hx + X] = 1;
        }
      }
      pr = yieldIfOver(t0y); if (pr) { await pr; t0y = performance.now(); } }
    }
    const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      const y = bbox.miny + j * res;
      for (let i = 0; i < nx; i++) {
        const x = bbox.minx + i * res, cx = Math.floor((x - bbox.minx) / cs), cy = Math.floor((y - bbox.miny) / cs);
        if (near && !near[cy * hx + cx]) continue;
        need[j * nx + i] = 1;
        H[j * nx + i] = terrainPointH(ctx, x, y);
      }
      if (progress && j % 50 === 0) progress(0.5 * j / ny);
      pr = yieldIfOver(t0y); if (pr) { await pr; t0y = performance.now(); }
    }
    const CH = 60, meshes = [], cnt = counters();
    // el armado de mallas también se hace por bloques y cede el hilo: para tramos largos recorre
    // toda la grilla (millones de celdas) y sin esto la página quedaría congelada varios minutos
    const nBlock = Math.ceil((ny - 1) / CH) * Math.ceil((nx - 1) / CH); let doneB = 0;
    for (let cj = 0; cj < ny - 1; cj += CH) for (let ci = 0; ci < nx - 1; ci += CH) {
      const parts = {};
      const get = ([key, mat]) => parts[key + '|' + mat] || (parts[key + '|' + mat] = { m: Object.assign(newMesh(`${cnt(key)}${key}`, mat), { terrain: true, chunk: [ci, cj] }), map: new Map() });
      const vid = (P, i, j) => {
        const k = j * nx + i; if (P.map.has(k)) return P.map.get(k);
        const x = bbox.minx + i * res, y = bbox.miny + j * res;
        P.m.v.push([x, y, H[k]]); P.m.uv.push([x / 5, y / 5]); (P.m.gk || (P.m.gk = [])).push(k); P.map.set(k, P.m.v.length - 1); return P.m.v.length - 1;
      };
      for (let j = cj; j < Math.min(ny - 1, cj + CH); j++) for (let i = ci; i < Math.min(nx - 1, ci + CH); i++) {
        const k00 = j * nx + i, k10 = k00 + 1, k01 = k00 + nx, k11 = k01 + 1;
        if (!(need[k00] && need[k10] && need[k01] && need[k11])) continue;
        let km = DEF_SURF;
        if (o.surfAt) {
          const hm = (H[k00] + H[k10] + H[k01] + H[k11]) / 4;
          const sx = (H[k10] + H[k11] - H[k00] - H[k01]) / (2 * res), sy = (H[k01] + H[k11] - H[k00] - H[k10]) / (2 * res);
          km = o.surfAt(hm, Math.hypot(sx, sy), bbox.minx + (i + 0.5) * res, bbox.miny + (j + 0.5) * res) || DEF_SURF;
        }
        const P = get(km);
        const a = vid(P, i, j), b = vid(P, i + 1, j), c = vid(P, i + 1, j + 1), d = vid(P, i, j + 1);
        P.m.f.push([a, b, c], [a, c, d]);
      }
      for (const k in parts) meshes.push(parts[k].m);
      if ((pr = yieldIfOver(t0y)) != null) { if (progress) progress(0.5 + 0.5 * ++doneB / nBlock); await pr; t0y = performance.now(); } else doneB++;
    }
    if (progress) progress(1);
    return { meshes, nx, ny, H, need, CH };
  }


  // ---------- Distancia al camino (para no plantar árboles encima) ----------
  function roadDistFn(segs, edgeOnly) {
    const cs = 30, cells = new Map();
    segs.forEach((s, si) => {
      const x0 = Math.floor(Math.min(s[0], s[2]) / cs), x1 = Math.floor(Math.max(s[0], s[2]) / cs), y0 = Math.floor(Math.min(s[1], s[3]) / cs), y1 = Math.floor(Math.max(s[1], s[3]) / cs);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = x + ',' + y; (cells.get(k) || cells.set(k, []).get(k)).push(si); }
    });
    return (x, y, maxD) => {
      const r = Math.ceil(maxD / cs), cx = Math.floor(x / cs), cy = Math.floor(y / cs); let best = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const list = cells.get((cx + dx) + ',' + (cy + dy)); if (!list) continue;
        for (const si of list) {
          const s = segs[si], vx = s[2] - s[0], vy = s[3] - s[1], L2 = vx * vx + vy * vy || 1e-9;
          let t = ((x - s[0]) * vx + (y - s[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          let clr = s[9] || 0;
          if (edgeOnly) clr = s[20] !== undefined ? ((vx * (y - s[1]) - vy * (x - s[0])) > 0 ? s[20] : s[21]) : ((s[10] || 0) > 0.12 ? 3.8 : 2.2);
          const e = Math.hypot(s[0] + vx * t - x, s[1] + vy * t - y) - s[6] - clr; if (e < best) best = e;
        }
      }
      return best;
    };
  }
  // número pseudoaleatorio estable según la posición (los árboles no cambian al regenerar)
  // ruido de terrones (0..1) en coordenadas (metros a lo largo, metros de superficie a lo ancho): lo usan la malla y la pintura
  function clodN(d, a, side) { const s = side > 0 ? 7 : 13; return 0.55 * vn2c(d / 0.45 + 3.1, a / 0.38, s) + 0.3 * vn2c(d / 0.21, a / 0.19 + 5.7, s + 1) + 0.15 * vn2c(d / 1.3, a / 1.1, s + 2); }
  function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // Fase 2 (PBR/vegetación): distribución de árboles. Parámetros opcionales de buildTrees:
  //   seed       = desplazamiento entero de las semillas (0 = semillas históricas; distinto = otro patrón, estable por tramo)
  //   jitter     = amplitud del desplazamiento dentro de cada celda (1 = grilla original, >1 = menos alineamientos)
  //   edgeBoost  = multiplicador de densidad junto al camino. Si se omite: 3,5 constante (comportamiento histórico).
  //                Si se pasa explícitamente (p. ej. 3), se activan manchones de ~24 m alrededor de ese valor.
  //   edgeShrub  = probabilidad de forzar arbusto en la franja inmediata (1 = valor histórico, <1 = claros entre arbustos)
  // Estas cuatro funciones son puras para poder probarlas sin navegador; con los valores por defecto reproducen el código anterior.
  function treeCell(gx, gy, base, seed, jitter) {
    const j = Math.max(0.5, Math.min(2, jitter == null ? 1 : jitter));
    return [(gx + 0.5 + (hash2(gx, gy, 2 + seed) - 0.5) * j) * base, (gy + 0.5 + (hash2(gx, gy, 3 + seed) - 0.5) * j) * base];
  }
  function treeEdgeFactor(edge, x, y, boost) {
    if (!edge) return 1;
    // Sin parámetros nuevos, se reproduce el multiplicador histórico: edge ? 3.5 : 1.
    if (boost == null) return 3.5;
    // Solicitud explícita (edgeBoost pasado por la app): manchones de ~24 m, media ≈ boost.
    return boost * (0.4 + 1.2 * vn2c(x / 24, y / 24, 405));
  }
  function treeEdgeShrub(gx, gy, seed, chance) { return hash2(gx, gy, 6 + seed) < (chance == null ? 1 : chance); }

  // ---------- Árboles: dos planos cruzados con textura recortada (como en los simuladores) ----------
  // o: ter (resultado de buildTerrain), bbox, res, segs, spacingAt(x,y,h,slope) -> metros entre árboles (0 = ninguno),
  //    kindAt(x,y,h) -> 0 pino, 1 árbol de hoja, 2 arbusto, maxTrees
  //    opcionales (Fase 2): seed, jitter, edgeBoost, edgeShrub — ver treeCell/treeEdgeFactor/treeEdgeShrub arriba.
  //    No cambian la firma ni el significado de spacingAt/kindAt; con sus valores por defecto el patrón es el histórico.
  function vn2c(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
  // objetos de una malla como [inicio, cantidad de vértices]: tamaño fijo (m.block) o variable (m.blocks)
  function blocksOf(m) {
    const out = [];
    if (m.blocks) { const B = m.blocks.filter((b, i, a) => b < m.v.length && (i === 0 || b > a[i - 1])); B.forEach((b, i) => { const e = i + 1 < B.length ? B[i + 1] : m.v.length; if (e - b > 1) out.push([b, e - b]); }); }
    else if (m.block) for (let b = 0; b + m.block <= m.v.length; b += m.block) out.push([b, m.block]);
    return out;
  }
  async function buildTrees(o, progress) {
    const { ter, bbox, res } = o, nx = ter.nx, ny = ter.ny, H = ter.H, need = ter.need;
    const hAt = (x, y) => {
      const fi = (x - bbox.minx) / res, fj = (y - bbox.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null;
      const k = j * nx + i; if (!(need[k] && need[k + 1] && need[k + nx] && need[k + nx + 1])) return null;
      const a = fi - i, b = fj - j;
      return { h: H[k] * (1 - a) * (1 - b) + H[k + 1] * a * (1 - b) + H[k + nx] * (1 - a) * b + H[k + nx + 1] * a * b, slope: Math.hypot(H[k + 1] - H[k], H[k + nx] - H[k]) / res };
    };
    const rd = roadDistFn(o.segs, true), base = o.base || 4, cand = [], CL = o.clear || 3;
    const seed = o.seed | 0; // Fase 2: semilla opcional por tramo; 0 conserva el patrón histórico
    // el barrido de candidatos recorre toda la zona en grilla; en tramos largos son millones de celdas,
    // así que cede el hilo cada tanto (si no, el navegador corta la página)
    let gyTot = Math.ceil(bbox.maxy / base) - Math.floor(bbox.miny / base), gyI = 0, t0v = performance.now(), prv = null;
    for (let gy = Math.floor(bbox.miny / base); gy <= Math.ceil(bbox.maxy / base); gy++) {
      gyI++;
      for (let gx = Math.floor(bbox.minx / base); gx <= Math.ceil(bbox.maxx / base); gx++) {
        const r0 = hash2(gx, gy, 1 + seed), [x, y] = treeCell(gx, gy, base, seed, o.jitter);
        const t = hAt(x, y); if (!t || t.slope > 1.3) continue;
        const sp = o.spacingAt(x, y, t.h, t.slope); if (!sp) continue;
        let kind = o.kindAt(x, y, t.h);
        const dr = rd(x, y, 120);
        // franja pegada al camino: monte bajo denso (como en los caminos de bosque reales)
        // dr = distancia desde la línea libre (fin de la cuneta, o la berma donde no hay cuneta)
        const edge = dr >= 0 && dr < CL + 5;
        // bosquecillos y claros: la densidad cambia por manchones (ruido de ~60 m y ~18 m), nunca una pared pareja
        const cl = vn2c(x / 60, y / 60, 11 + seed) * 0.7 + vn2c(x / 18, y / 18, 12 + seed) * 0.3;
        if (!edge && kind !== 2 && cl < 0.2) continue; // claro natural
        const dens = (base * base) / (sp * sp) * treeEdgeFactor(edge, x, y, o.edgeBoost) * (0.35 + 1.3 * Math.max(0, cl - 0.15));
        if (r0 > dens) continue;
        if (edge && dr < CL + 0.7 && treeEdgeShrub(gx, gy, seed, o.edgeShrub)) kind = 2; else if (dr < CL) continue;
        if (dr < 0) continue; // no dentro de la cuneta
        cand.push([x, y, t.h, kind, hash2(gx, gy, 4 + seed), hash2(gx, gy, 5 + seed), r0 * (1 + Math.max(0, Math.min(dr, 140) - 40) / 50), edge && kind === 2]);
      }
      if ((prv = yieldIfOver(t0v)) != null) { if (progress) progress(0.4 * gyI / gyTot); await prv; t0v = performance.now(); }
    }
    let list = cand;
    if (list.length > o.maxTrees) { list = cand.slice().sort((a, b) => a[6] - b[6]).slice(0, o.maxTrees); }
    // troncos con choque (objetos WALL) para los árboles cercanos al camino
    const walls = [];
    if (o.trunkDist) {
      let wm = null, tw = 0;
      for (const [x, y, h, kind, ra] of list) {
        if (kind === 2 || rd(x, y, o.trunkDist + 1) > o.trunkDist) continue;
        if (!wm || wm.v.length > 50000) { wm = newMesh(`${o.wallCounter()}WALL`, 'bark'); wm.block = 18; walls.push(wm); }
        const r = kind === 0 ? 0.14 + ra * 0.1 : 0.12 + ra * 0.12, top = 2.8, b = wm.v.length, N = 8;
        for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2; wm.v.push([x + Math.cos(a) * r, y + Math.sin(a) * r, h - 0.5], [x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, h + top]); wm.uv.push([k / N, 0], [k / N, 2]); }
        for (let k = 0; k < N; k++) { const a0 = b + k * 2, a1 = b + k * 2 + 2; wm.f.push([a0, a1, a1 + 1], [a0, a1 + 1, a0 + 1]); }
        if ((++tw & 2047) === 0 && (prv = yieldIfOver(t0v)) != null) { await prv; t0v = performance.now(); }
      }
    }
    const meshes = [...walls], PER = 3000;
    // ---------- vegetación 3D con niveles de detalle de Assetto Corsa (lodIn/lodOut por malla, agrupadas en celdas de 90 m) ----------
    // A (≤ 40 m del camino): 3D completo hasta 110 m · 3D simple 110–320 m · lámina más allá
    // B (≤ 200 m): 3D simple hasta 320 m · lámina más allá · C (lejos): lámina (no se distingue a esa distancia)
    const CELL = 90, LOD = { full: [0, 110], simple: [110, 320], simpleB: [0, 320], card: [320, 20000], cardC: [0, 20000] };
    const AMAX = o.max3d || 1800, BMAX = o.maxSimple || 9000, season = o.season || 'summer';
    const groups = new Map(); let n3d = 0, nSimple = 0, nCard = 0, nLogs = 0, nShrub = 0;
    const grp = (x, y, tag, mat, lod, show) => { const key = Math.floor(x / CELL) + ',' + Math.floor(y / CELL) + '|' + tag + '|' + mat + '|' + lod[1]; let g = groups.get(key);
      if (!g || g.v.length > 60000) { g = newMesh('TREES_' + tag + '_' + (meshes.length), mat); g.blocks = []; if (mat !== 'bark') g.n = []; g.lod = lod; g.pvHide = !show; groups.set(key, g); meshes.push(g); } return g; };
    const R = (x, y, k) => hash2(Math.round(x * 7.1), Math.round(y * 7.3), k);
    // tubo cónico a lo largo de una polilínea (tronco o rama), caras hacia afuera
    const tube = (M, pts, rads, sides, vS) => { const b0 = M.v.length; let acc = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], pr = pts[Math.max(0, i - 1)]; let tx = q[0] - pr[0], ty = q[1] - pr[1], tz = q[2] - pr[2]; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
        const ax = Math.abs(tz) < 0.9 ? 0 : 1, az = Math.abs(tz) < 0.9 ? 1 : 0; let ux = ty * az, uy = tz * ax - tx * az, uz = -ty * ax; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux; if (i) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
        for (let k = 0; k <= sides; k++) { const an = k / sides * Math.PI * 2, c = Math.cos(an) * rads[i], sn = Math.sin(an) * rads[i]; M.v.push([p[0] + ux * c + wx * sn, p[1] + uy * c + wy * sn, p[2] + uz * c + wz * sn]); M.uv.push([k / sides, acc / vS]); } }
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a0 = b0 + i * (sides + 1) + k, a1 = a0 + sides + 1; M.f.push([a0, a1 + 1, a1], [a0, a0 + 1, a1 + 1]); } };
    // racimo de hojas: lámina chica de dos caras, orientada al azar (no mira a la cámara), normales hacia afuera de la copa
    let G0 = 0; // piso del árbol que se está armando
    const clearOf = (x, y, need) => rd(x, y, need + 2) >= need; // rd: distancia a la línea libre (fin de la cuneta); negativo = camino o cuneta
    const leaf = (M, c, sz, yaw, pitch, slot, C, RC) => { { const gl = hAt(c[0], c[1]), g = Math.max(G0, gl ? gl.h : G0); if (c[2] - sz * 0.72 - g < 3.0 && !clearOf(c[0], c[1], sz * 0.72 + 0.35)) return; } /* altura sobre el piso que está debajo del racimo (puede ser el camino, más alto que el árbol) */ leaf0(M, c, sz, yaw, pitch, slot, C, RC); };
    const leaf0 = (M, c, sz, yaw, pitch, slot, C, RC) => { const e1 = [Math.cos(yaw), Math.sin(yaw), 0], e2 = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)], h = sz / 2;
      const P4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [c[0] + (e1[0] * i + e2[0] * j) * h, c[1] + (e1[1] * i + e2[1] * j) * h, c[2] + (e1[2] * i + e2[2] * j) * h]);
      const u0 = (slot & 1) * 0.5 + 0.005, v0 = (slot >> 1) * 0.5 + 0.005, UV = [[u0, v0], [u0 + 0.49, v0], [u0 + 0.49, v0 + 0.49], [u0, v0 + 0.49]];
      for (const back of [0, 1]) { const b = M.v.length; P4.forEach((p, k) => { M.v.push(p); M.uv.push(UV[k]); let ex = p[0] - C[0], ey = p[1] - C[1], ez = (p[2] - C[2]) + RC * 0.35; const L = Math.hypot(ex, ey, ez) || 1; M.n.push([ex / L, ey / L, ez / L]); });
        if (back) M.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]); else M.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); } };
    const leafSlot = (kind, r) => kind === 0 ? 3 : kind === 2 ? 2 : r < 0.5 ? 0 : 1;
    // lenga / ñire (latifoliada): tronco con base ensanchada, inclinación y curva; ramas principales en pisos; ramitas; racimos en las puntas
    const broadleaf = (t, full, BM, LM) => { G0 = t[2]; const [x, y, h, , ra, rb] = t, age = R(x, y, 21), Ht = age < 0.3 ? 4 + ra * 4 : age < 0.9 ? 11 + ra * 9 : 19 + ra * 6, z0 = h - 0.25;
      const r0 = 0.08 + Ht * (age > 0.9 ? 0.02 : 0.015), lx = (R(x, y, 22) - 0.5) * Ht * 0.07, ly = (R(x, y, 23) - 0.5) * Ht * 0.07, TT = Ht * 0.62, cb = Ht * (0.28 + 0.14 * rb), Wc = Ht * (0.6 + 0.3 * ra);
      const NS = full ? 6 : 3, spine = [], rad = []; for (let i = 0; i <= NS; i++) { const f = i / NS, bend = Math.sin(f * Math.PI) * 0.06 * Ht * (R(x, y, 24) - 0.5); spine.push([x + lx * f * f + bend, y + ly * f * f - bend * 0.5, z0 + TT * f]); rad.push(r0 * (i === 0 ? 1.35 : 1 - 0.55 * f)); }
      tube(BM, spine, rad, full ? 8 : 5, 2.5);
      const at = f => { const i = Math.min(NS - 1, Math.floor(f * NS)), u = f * NS - i, A = spine[i], B = spine[i + 1]; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]; };
      const C = [x + lx * 0.7, y + ly * 0.7, z0 + (cb + Ht) / 2], RC = Wc / 2, slot = leafSlot(1, ra), nb = full ? (Ht < 8 ? 4 : 5 + Math.floor(ra * 4)) : 3;
      const tips = [];
      for (let k = 0; k < nb; k++) { const f = cb / TT + (1 - cb / TT) * (k + 0.5) / nb * 1.05, s0 = at(Math.min(1, f)), az = k * 2.39996 + rb * 6 + (R(x, y, 30 + k) - 0.5) * 0.6, el = 0.25 + 0.5 * (k / nb) + (R(x, y, 40 + k) - 0.5) * 0.25;
        const L = RC * (0.75 + 0.35 * R(x, y, 50 + k)) * (1 - 0.3 * k / nb) + (k === nb - 1 ? Ht - TT : 0) * 0.6, dx = Math.cos(az) * Math.cos(el), dy = Math.sin(az) * Math.cos(el), dz = Math.sin(el);
        const pts = [], rr = [], NB = full ? 3 : 2, rb0 = Math.max(0.03, r0 * (0.55 - 0.25 * k / nb)); for (let i = 0; i <= NB; i++) { const u = i / NB; pts.push([s0[0] + dx * L * u, s0[1] + dy * L * u, s0[2] + dz * L * u + 0.12 * L * u * u]); rr.push(rb0 * (1 - 0.8 * u) + 0.01); }
        tube(BM, pts, rr, full ? 5 : 3, 1.5); tips.push([pts[NB], az, L, pts[Math.ceil(NB / 2)]]);
        if (full) for (const sg of [-1, 1]) { const m0 = pts[1], az2 = az + sg * (0.5 + 0.4 * R(x, y, 60 + k)), L2 = L * (0.35 + 0.2 * R(x, y, 70 + k)), e2 = [m0[0] + Math.cos(az2) * L2, m0[1] + Math.sin(az2) * L2, m0[2] + L2 * 0.35];
          tube(BM, [m0, e2], [rb0 * 0.45, 0.012], 3, 1.2); tips.push([e2, az2, L2, null]); } }
      // racimos: en cada punta y a lo largo de la mitad exterior; capas casi horizontales (la lenga arma pisos), algunos verticales
      const sz0 = Math.max(1.3, Ht / 7.5) * (full ? 1 : 1.6);
      for (const [p, az, L, mid] of tips) { const nc = full ? 4 + Math.floor(R(p[0], p[1], 81) * 3) : 4;
        for (let j = 0; j < nc; j++) { const q = R(p[0] + j, p[1], 82), rr2 = sz0 * (0.6 + 0.5 * q), c = [p[0] + (R(p[0], p[1] + j, 83) - 0.5) * rr2 * 1.6, p[1] + (R(p[0] + j, p[1] + j, 84) - 0.5) * rr2 * 1.6, p[2] + (R(p[0], p[1], 85 + j) - 0.3) * rr2];
          const pitch = R(p[0], j, 86) < 0.55 ? 0.55 + 0.45 * R(p[1], j, 87) : 0.15 + 0.4 * R(p[1], j, 88); /* oblicuos y casi verticales: de cualquier lado se ve masa, no discos de canto */ leaf(LM, c, sz0 * (0.75 + 0.6 * q), az + R(j, p[0], 89) * 3, pitch, slot, C, RC); }
        if (mid) for (let j = 0; j < (full ? 2 : 1); j++) leaf(LM, [mid[0] + (R(mid[0], j, 92) - 0.5) * sz0, mid[1] + (R(mid[1], j, 93) - 0.5) * sz0, mid[2] + 0.2 + R(j, mid[2], 94) * sz0 * 0.4], sz0 * 0.85, az + 1.3 + j * 1.7, 0.5 + 0.4 * R(j, mid[0], 95), slot, C, RC); }
      // relleno del centro de la copa (que no quede hueca)
      for (let j = 0; j < (full ? 5 : 2); j++) { const q = R(x, y, 150 + j), a = j * 2.4 + rb * 6, rr = RC * (0.15 + 0.35 * q); leaf(LM, [C[0] + Math.cos(a) * rr, C[1] + Math.sin(a) * rr, C[2] + (R(y, x, 160 + j) - 0.3) * (Ht - cb) * 0.4], sz0 * (1.1 + 0.4 * q), a + 1.2, 0.35 + 0.5 * R(x, j, 170), slot, C, RC); }
      return Ht; };
    // conífera (raras en Patagonia sur): tronco recto y verticilos de ramas que caen
    const conifer = (t, full, BM, LM) => { G0 = t[2]; const [x, y, h, , ra, rb] = t, Ht = 7 + ra * 11, z0 = h - 0.25, r0 = 0.1 + Ht * 0.013;
      tube(BM, [[x, y, z0], [x, y, z0 + Ht * 0.5], [x, y, z0 + Ht]], [r0 * 1.3, r0 * 0.7, 0.02], full ? 7 : 4, 2.5);
      const C = [x, y, z0 + Ht * 0.55], NW = full ? Math.round(Ht / 1.1) : 4;
      for (let k = 0; k < NW; k++) { const f = 0.25 + 0.72 * k / NW, z = z0 + Ht * f, Rr = Ht * 0.24 * (1 - f) + 0.4, nwh = full ? 5 : 3;
        for (let j = 0; j < nwh; j++) { const az = j / nwh * Math.PI * 2 + k * 0.7 + rb * 3, c = [x + Math.cos(az) * Rr * 0.55, y + Math.sin(az) * Rr * 0.55, z - Rr * 0.15]; leaf(LM, c, Rr * (full ? 1.15 : 1.6), az + Math.PI / 2, 1.05 + 0.25 * R(k, j, 91), 3, C, Ht * 0.3); } }
      return Ht; };
    // arbusto (ñire bajo, calafate, chaura): varios tallos desde el piso y racimos chicos
    const shrub = (t, BM, LM) => { const [x, y, h, , ra, rb, , edgeB] = t, Ht = edgeB ? 1.6 + ra * 2 : 0.8 + ra * 1.4, z0 = h - 0.1, ns = 3 + Math.floor(ra * 3), C = [x, y, z0 + Ht * 0.55]; G0 = h;
      const gx = rd(x + 0.5, y, 60) - rd(x - 0.5, y, 60), gy = rd(x, y + 0.5, 60) - rd(x, y - 0.5, 60), away = Math.atan2(gy, gx); // dirección que se aleja del camino
      for (let k = 0; k < ns; k++) { const az = away + (k / Math.max(1, ns - 1) - 0.5) * 2.6 + (R(x, y, 130 + k) - 0.5) * 0.5, lean = 0.25 + 0.35 * R(x, y, 100 + k), L = Ht * (0.75 + 0.3 * R(x, y, 110 + k)), e = [x + Math.cos(az) * L * lean, y + Math.sin(az) * L * lean, z0 + L];
        tube(BM, [[x + Math.cos(az) * 0.05, y + Math.sin(az) * 0.05, z0], e], [0.03, 0.008], 3, 1);
        for (let j = 0; j < 3; j++) { const u = 0.45 + 0.28 * j, c = [x + (e[0] - x) * u + (R(k, j, 120) - 0.5) * 0.4, y + (e[1] - y) * u + (R(j, k, 121) - 0.5) * 0.4, z0 + (e[2] - z0) * u]; leaf(LM, c, Ht * (0.45 + 0.25 * R(k, j, 122)), az + j, 0.5 + 0.9 * R(j, k, 123), 2, C, Ht * 0.5); } }
      return Ht; };
    // lámina cruzada para lo lejano (con normales de volumen, sin bordes negros)
    const card = (t, M) => { const [x, y, h, kind, ra, rb, , edgeB] = t, Ht = kind === 2 ? (edgeB ? 2.2 + ra * 2.4 : 1.2 + ra * 1.5) : kind === 0 ? 7 + ra * 9 : 6 + ra * 7, W = kind === 0 ? Ht * 0.68 : kind === 1 ? Ht * 0.85 : Ht * 1.3;
      const sl = kind === 1 ? (ra > 0.5 ? 3 : 1) : kind, u0 = sl / 4 + 0.006, u1 = (sl + 1) / 4 - 0.006, ang = rb * Math.PI, z0 = h - 0.3;
      for (const a of [ang, ang + Math.PI / 2]) { const dx = Math.cos(a) * W / 2, dy = Math.sin(a) * W / 2, b = M.v.length, nn = (px, py, pz) => { const ex = px - x, ey = py - y, ez = pz - (z0 + Ht * 0.55) + W * 0.3, L = Math.hypot(ex, ey, ez) || 1; return [ex / L, ey / L, ez / L]; };
        for (const back of [0, 1]) { const c = M.v.length; M.v.push([x - dx, y - dy, z0], [x + dx, y + dy, z0], [x + dx, y + dy, z0 + Ht], [x - dx, y - dy, z0 + Ht]); M.uv.push([u0, 0.004], [u1, 0.004], [u1, 0.992], [u0, 0.992]);
          if (back) M.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); else M.f.push([c, c + 1, c + 2], [c, c + 2, c + 3]); for (const q of M.v.slice(c)) M.n.push(nn(q[0], q[1], q[2])); } } };
    // reparto por distancia al camino (los más cercanos primero)
    const ranked = list.map(t => [t, rd(t[0], t[1], 260)]).sort((p, q) => p[1] - q[1]); let nA = 0, nB = 0, iRk = 0;
    for (const [t, dr] of ranked) {
      // cada árbol puede llevar cientos de triángulos: en tramos largos esto tarda minutos, se cede el hilo seguido
      if ((iRk++ & 511) === 511 && (prv = yieldIfOver(t0v)) != null) { if (progress) progress(0.4 + 0.6 * iRk / ranked.length); await prv; t0v = performance.now(); }
      const [x, y, h, kind, ra] = t, tier = dr <= 40 && nA < AMAX ? 'A' : dr <= 200 && nB < BMAX ? 'B' : 'C';
      const mark = M => { if (M.blocks) M.blocks.push(M.v.length); };
      // tronco caído en el suelo del bosque (cerca del camino, no pegado)
      if (tier === 'A' && kind === 1 && ra < 0.04 && dr > CL + 2 && dr < 30) { const BM = grp(x, y, 'A0b', 'bark', LOD.full, true), a2 = t[5] * Math.PI * 2, L = 3 + ra * 60, he = hAt(x + Math.cos(a2) * L, y + Math.sin(a2) * L); if (he) { mark(BM);
          tube(BM, [[x, y, h + 0.15], [x + Math.cos(a2) * L, y + Math.sin(a2) * L, he.h + 0.12]], [0.2 + t[5] * 0.15, 0.12], 6, 2); nLogs++; continue; } }
      if (tier === 'A') { nA++;
        if (kind === 2) { const BM = grp(x, y, 'A0b', 'bark', [0, 90], true), LM = grp(x, y, 'A0l', 'leaves', [0, 90], true); mark(BM); mark(LM); shrub(t, BM, LM); nShrub++; const CM = grp(x, y, 'A2', 'tree', [90, 20000], false); mark(CM); card(t, CM); continue; }
        for (const [tg, full, lod, show] of [['A0', true, LOD.full, true], ['A1', false, LOD.simple, false]]) { const BM = grp(x, y, tg + 'b', 'bark', lod, show), LM = grp(x, y, tg + 'l', 'leaves', lod, show); mark(BM); mark(LM); (kind === 0 ? conifer : broadleaf)(t, full, BM, LM); }
        const CM = grp(x, y, 'A2', 'tree', LOD.card, false); mark(CM); card(t, CM); n3d++; continue; }
      if (tier === 'B' && kind !== 2) { nB++; const BM = grp(x, y, 'B1b', 'bark', LOD.simpleB, true), LM = grp(x, y, 'B1l', 'leaves', LOD.simpleB, true); mark(BM); mark(LM); (kind === 0 ? conifer : broadleaf)(t, false, BM, LM);
        const CM = grp(x, y, 'B2', 'tree', LOD.card, false); mark(CM); card(t, CM); nSimple++; continue; }
      const CM = grp(x, y, 'C2', 'tree', LOD.cardC, true); mark(CM); card(t, CM); nCard++;
    }
    // control de calidad: dentro de 40 m del camino no debe quedar ningún árbol de láminas visible de cerca
    const planesNear = ranked.filter(([t, dr]) => dr <= 40).length - Math.min(AMAX, ranked.filter(([t, dr]) => dr <= 40).length);
    return { meshes, count: list.length, candidates: cand.length, trunks: walls.reduce((a, m) => a + m.f.length / 16, 0), n3d, nLogs, nSimple, nCard, nShrub, planesNear, season };
  }


  // ---------- Piedras a los costados del camino ----------
  // o: r (resultado de buildRoute), ter, bbox, res, densityAt(i) -> 0..1, wallCounter()
  const ICO_T = (1 + Math.sqrt(5)) / 2;
  const ICO_V = [[-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0], [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T], [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1]].map(v => { const L = Math.hypot(...v); return v.map(c => c / L); });
  const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  function terrainHeightFn(ter, bbox, res) {
    const { nx, ny, H, need } = ter;
    return (x, y) => {
      const fi = (x - bbox.minx) / res, fj = (y - bbox.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null;
      const k = j * nx + i; if (!(need[k] && need[k + 1] && need[k + nx] && need[k + nx + 1])) return null;
      const a = fi - i, b = fj - j;
      return H[k] * (1 - a) * (1 - b) + H[k + 1] * a * (1 - b) + H[k + nx] * (1 - a) * b + H[k + nx + 1] * a * b;
    };
  }
  function buildRocks(o) {
    const r = o.r, hAt = terrainHeightFn(o.ter, o.bbox, o.res), groups = { wall: [], vis: [] };
    let count = 0, big = 0;
    const meshFor = (isWall) => {
      const g = isWall ? groups.wall : groups.vis; let m = g[g.length - 1];
      if (!m || m.v.length > 50000) { m = newMesh(isWall ? `${o.wallCounter()}WALL` : 'ROCKS_' + g.length, 'boulder'); m.block = 12; g.push(m); }
      return m;
    };
    for (let i = 0; i < r.n; i++) for (const side of [1, -1]) {
      const dens = o.densityAt(i); if (dens <= 0) continue;
      if (hash2(i, side, 11) > dens * 0.13) continue;
      const size = 0.25 + Math.pow(hash2(i, side, 12), 2.2) * 1.6;
      const lat = side * (r.W[i] / 2 + r.EX + size + hash2(i, side, 13) * 5);
      const nx = -r.T[i][1], ny = r.T[i][0], x = r.C[i][0] + nx * lat, y = r.C[i][1] + ny * lat, h = hAt(x, y);
      if (h == null) continue;
      const isWall = size > 0.9, m = meshFor(isWall), b = m.v.length, rot = hash2(i, side, 14) * 6.283, cr = Math.cos(rot), sr = Math.sin(rot);
      ICO_V.forEach(([X, Y, Z], k) => {
        const f = size * (0.7 + 0.6 * hash2(i * 13 + k, side, 15));
        const lx = X * f * 1.2, ly = -Z * f, lz = Y * f * 0.75; // (X,Y,Z) Y-arriba -> (este, norte, arriba)
        m.v.push([x + lx * cr - ly * sr, y + lx * sr + ly * cr, h - size * 0.3 + lz]); m.uv.push([(X + 1) / 2, (Y + 1) / 2]);
      });
      ICO_F.forEach(([a, bb, cc]) => m.f.push([b + a, b + bb, b + cc]));
      count++; if (isWall) big++;
    }
    return { meshes: [...groups.wall, ...groups.vis], count, big };
  }

  function computeNormals(m) {
    if (m.n && m.n.length === m.v.length) return m.n; // normales propias (follaje: iluminado como un volumen, no como una lámina)
    const N = m.v.map(() => [0, 0, 0]);
    for (const [a, b, c] of m.f) {
      const A = m.v[a], B = m.v[b], Cc = m.v[c];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { N[k][0] += nx; N[k][1] += ny; N[k][2] += nz; }
    }
    return N.map(n => { const L = Math.hypot(...n) || 1; return [n[0] / L, n[1] / L, n[2] / L]; });
  }

  // OBJ en Y-arriba: X = este, Y = altura, Z = -norte
  function toOBJ(meshes, mtlName) {
    const out = [`# Generado por Generador de Pistas\nmtllib ${mtlName}\n`];
    let off = 1;
    for (const m of meshes) {
      const N = computeNormals(m), L = [`o ${m.name}`];
      for (const v of m.v) L.push(`v ${v[0].toFixed(3)} ${v[2].toFixed(3)} ${(-v[1]).toFixed(3)}`);
      for (const t of m.uv) L.push(`vt ${t[0].toFixed(4)} ${t[1].toFixed(4)}`);
      for (const n of N) L.push(`vn ${n[0].toFixed(4)} ${n[2].toFixed(4)} ${(-n[1]).toFixed(4)}`);
      L.push(`usemtl ${m.mat}`, 's 1');
      for (const f of m.f) { const a = f[0] + off, b = f[1] + off, c = f[2] + off; L.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`); }
      off += m.v.length; out.push(L.join('\n') + '\n');
    }
    return out.join('');
  }

  function toMTL(mats) {
    return mats.map(([name, tex, kd]) => `newmtl ${name}\nKa 1 1 1\nKd ${kd}\nKs 0 0 0\nd 1\nillum 1\nmap_Kd ${tex}\n`).join('\n');
  }

  return { MAT, profileInterp, blocksOf, buildTrees, buildRocks, roadDistFn, patchTerrain, terrainHeightFn, makeProj, resample, smooth1D, buildRoute, buildArea, buildSideRoads, buildTerrain, toOBJ, toMTL, computeNormals, clodN, yieldIfOver };
})();
if (typeof module !== 'undefined') module.exports = Core;
