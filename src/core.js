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
  // UX M9-B (22/12/2026): PERALTE AUTOMÁTICO de los proyectos nuevos. K: curvatura con signo (1/m, + = izquierda), SURF: clave de piso por
  // estación. Devuelve grados CON SIGNO de la pendiente transversal (+ = lado izquierdo más alto): curva a la izquierda → negativo (el borde
  // de afuera, el derecho, queda más alto). cfg.max = grados en curva cerrada sobre ripio.
  //   1. k = media de K en SUAV m (un quiebre suelto del mapa no es una curva)
  //   2. objetivo = −signo(k) · max · PISO[clave] · limitar((|k| − 1/R0) / (1/RF − 1/R0), 0, 1)   (0 si el radio es mayor que R0; todo si es ≤ RF)
  //   3. transición = media del objetivo en TRANS m, y otra de REDON m para que arranque y termine redondeada
  // La media en una ventana fija acota el cambio por metro sin lazos ni memoria: |cambio| ≤ (máximo − mínimo) / TRANS, o sea max/40 °/m al entrar
  // o salir de una curva y 2·max/40 °/m en el peor caso (S cerrada, de un lado al otro pasando por 0). Con max = 4: 0,1 y 0,2 °/m.
  // Cada estación depende solo de su zona (± ALCANCE m): editar una curva no cambia el peralte del resto.
  const PERALTE = { SUAV: 24, R0: 600, RF: 60, TRANS: 40, REDON: 8, ALCANCE: 40,
    PISO: { MUD: 0.5, MUDDEEP: 0.5, SOFT: 0.5, SNOW: 0.6, POWDER: 0.5, ICE: 0.35, CLAY: 0.85 } }; // el resto (asfalto, ripio, piedra): 1
  function perfilPeralte(K, SURF, step, closed, cfg) {
    const mx = Math.max(0, Math.min(20, +(cfg && cfg.max) || 0)), n = K.length, md = m => Math.max(1, Math.round(m / step / 2)), k0 = 1 / PERALTE.R0, k1 = 1 / PERALTE.RF;
    if (!(mx > 0)) return new Array(n).fill(0);
    const obj = smooth1D(K, md(PERALTE.SUAV), closed).map((k, i) => { const f = Math.max(0, Math.min(1, (Math.abs(k) - k0) / (k1 - k0))); return f ? -Math.sign(k) * f * mx * (PERALTE.PISO[SURF[i]] ?? 1) : 0; });
    return smooth1D(smooth1D(obj, md(PERALTE.TRANS), closed), md(PERALTE.REDON), closed);
  }
  // M3-ALT fase D: suavizado que conserva rasantes. Polinomio de grado 2 por mínimos cuadrados en ±hw m (pesos de Epanechnikov):
  // un pico o un valle redondo de más de ~2·hw de largo queda casi entero (la caja de 3 pasadas lo achata). hw: número o por estación.
  function suavRasantes(a, step, closed, hw) {
    const n = a.length, out = new Array(n); if (n < 3) return a.slice();
    for (let i = 0; i < n; i++) {
      const h = typeof hw === 'number' ? hw : hw[i], r = Math.max(1, Math.round(h / step));
      let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
      for (let k = -r; k <= r; k++) { let j = i + k; if (closed) j = ((j % n) + n) % n; else if (j < 0 || j >= n) continue;
        const x = k * step, w = 1 - (k / (r + 1)) ** 2, y = a[j], x2 = x * x;
        S0 += w; S1 += w * x; S2 += w * x2; S3 += w * x2 * x; S4 += w * x2 * x2; T0 += w * y; T1 += w * x * y; T2 += w * x2 * y; }
      const det = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S3 * S2) + S2 * (S1 * S3 - S2 * S2);
      out[i] = Math.abs(det) > 1e-9 * Math.max(1, S0 * S2 * S4) ? (T0 * (S2 * S4 - S3 * S3) - S1 * (T1 * S4 - S3 * T2) + S2 * (T1 * S3 - S2 * T2)) / det : T0 / S0;
    }
    return out;
  }
  // semiventana (m) según la resolución del dato: 30 m → 30 m (solo saca las terrazas del remuestreo), 5 m → 5 m, 0,5 m → 2 estaciones
  function radioPorResolucion(resM, step) { return Math.max(2 * (step || 2), Math.min(30, Number.isFinite(resM) ? resM : 30)); }

  // ===== M3-ALT-C · TERRENO SEPARADO DEL CAMINO: corte, terraplén, ladera, llano (opción «Adaptar el terreno al camino», APAGADA) =====
  // Terreno (A) = el modelo de elevación a los costados; rasante (B) = altura de rodamiento del camino (hs, después de suavizado,
  // GPS y ediciones). Por estación se mide el desnivel D = terreno a d2 (28 m) del eje − rasante, de cada lado, y se compara con el
  // ruido de la capa: τ = k·σ (k = 1,5 como en PROPUESTA_IMPLEMENTACION.md §Fase C; σ = incertidumbre 1σ de la capa en los puntos
  // usados, combinada con la del GPS si la rasante sale del GPS). |D| < τ → «llano» de ese lado: no se toca nada (no se inventa).
  // Sin σ conocida, con la altura estimada (hueco interpolado / 0 m), con píxel más grande que d2/0,9 (la muestra a 28 m caería en
  // el mismo píxel o el vecino del eje: es interpolación, no medición), en puentes o en bosque con una capa de superficie (MDS: las
  // copas parecen un corte) → «sin_dato»: tampoco se toca nada.
  // cfg: { infoAt(x, y) → { sigma, resM, estimado, mds }, k, d2, resMax, sigmaGPS }. Devuelve por estación la clase, el desnivel
  // de cada lado (suavizado), τ, el peso (0–1) de cada lado para la geometría y los tramos para mostrar.
  const CLASES_TERRENO = ['llano', 'corte', 'terraplen', 'ladera', 'sin_dato'];
  function clasificarTerreno({ C, T, hs, step = 2, closed = false, height, cfg = {}, roadIsGPS = null, forest = null, bridge = null }) {
    const n = C.length, k = Number.isFinite(+cfg.k) && +cfg.k > 0 ? +cfg.k : 1.5, d2 = Number.isFinite(+cfg.d2) && +cfg.d2 > 0 ? +cfg.d2 : 28;
    const resMax = Number.isFinite(+cfg.resMax) ? +cfg.resMax : d2 / 0.9, sGPS = Number.isFinite(+cfg.sigmaGPS) ? +cfg.sigmaGPS : 3;
    const info = typeof cfg.infoAt === 'function' ? cfg.infoAt : null;
    const hT = new Array(n), hL = new Array(n), hR = new Array(n), sig = new Array(n), motivo = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const p = C[i], nx = -T[i][1], ny = T[i][0], q = [[p[0], p[1]], [p[0] + nx * d2, p[1] + ny * d2], [p[0] - nx * d2, p[1] - ny * d2]];
      hT[i] = height(p[0], p[1]); hL[i] = height(q[1][0], q[1][1]); hR[i] = height(q[2][0], q[2][1]);
      if (!info) { motivo[i] = 'incertidumbre desconocida'; sig[i] = NaN; continue; }
      let s = 0, r = 0, est = false, mds = false;
      for (const [x, y] of q) { const I = info(x, y) || {}, si = +I.sigma, ri = +I.resM;
        s = I.sigma == null || !Number.isFinite(si) ? NaN : Math.max(s, si);
        r = I.resM == null || !Number.isFinite(ri) ? NaN : Math.max(r, ri);
        est = est || !!I.estimado; mds = mds || !!I.mds;
        if (Number.isNaN(s) && Number.isNaN(r)) break; }
      if (roadIsGPS && roadIsGPS(i)) s = Math.hypot(s, sGPS);
      sig[i] = s;
      if (est) motivo[i] = 'altura estimada (sin dato)';
      else if (!Number.isFinite(s)) motivo[i] = 'incertidumbre desconocida';
      else if (!Number.isFinite(r) || r > resMax) motivo[i] = 'resolución insuficiente';
      else if (bridge && bridge(i)) motivo[i] = 'puente';
      else if (mds && forest && forest[i] > 0.5) motivo[i] = 'bosque (el modelo mide las copas)';
    }
    const sm = A => smooth1D(smooth1D(A, 8, closed), 8, closed);
    const hLs = sm(hL), hRs = sm(hR), DL = hLs.map((v, i) => v - hs[i]), DR = hRs.map((v, i) => v - hs[i]);
    const tau = sig.map(s => Number.isFinite(s) ? k * s : NaN);
    const lado = (D, i) => motivo[i] ? null : D >= tau[i] ? 1 : D <= -tau[i] ? -1 : 0;
    const peso = (D, i) => { if (motivo[i]) return 0; const u = Math.max(0, Math.min(1, (Math.abs(D) - tau[i]) / (0.5 * tau[i]))); return u * u * (3 - 2 * u); };
    const sideL = DL.map(lado), sideR = DR.map(lado);
    const wL = smooth1D(DL.map(peso), 4, closed).map((v, i) => motivo[i] ? 0 : v), wR = smooth1D(DR.map(peso), 4, closed).map((v, i) => motivo[i] ? 0 : v);
    const clase = sideL.map((a, i) => { const b = sideR[i]; if (a == null || b == null) return 'sin_dato';
      if (a === 0 && b === 0) return 'llano'; if (a >= 0 && b >= 0) return 'corte'; if (a <= 0 && b <= 0) return 'terraplen'; return 'ladera'; });
    // tramos continuos de la misma clase (los de menos de 20 m se pegan al anterior: son transiciones, no un tramo)
    const tramos = [];
    for (let i = 0; i < n; i++) { const d = i * step, c = clase[i], last = tramos[tramos.length - 1];
      if (last && last.clase === c) last.d1 = d + step; else tramos.push({ d0: d, d1: d + step, clase: c, motivo: motivo[i] }); }
    for (let j = 1; j < tramos.length; j++) if (tramos[j].d1 - tramos[j].d0 < 20) { tramos[j - 1].d1 = tramos[j].d1; tramos.splice(j, 1); j--; }
    for (let j = 1; j < tramos.length; j++) if (tramos[j].clase === tramos[j - 1].clase) { tramos[j - 1].d1 = tramos[j].d1; tramos.splice(j, 1); j--; }
    const resumen = {}; for (const c of CLASES_TERRENO) resumen[c] = 0; for (const c of clase) resumen[c] += step;
    return { clase, sideL, sideR, DL, DR, tau, sigma: sig, wL, wR, hT, CT: hs.map((h, i) => h - hT[i]), hL: hLs, hR: hRs, motivo, tramos, resumen, d2, k };
  }
  // talud con extremos redondeados (20 % de cada punta en parábola): la pendiente máxima es 1,25 × la media, por eso el ancho del
  // talud se calcula con hv·1,25 y la cara más empinada queda exactamente en la pendiente pedida (H:V).
  function rampaTalud(u) { const a = 0.2; if (u <= 0) return 0; if (u >= 1) return 1; if (u < a) return u * u / (2 * a * (1 - a)); if (u > 1 - a) return 1 - (1 - u) * (1 - u) / (2 * a * (1 - a)); return (u - a / 2) / (1 - a); }

  // ESTABILIDAD-LARGOS (16/12/2026): ajustes de forma LOCALES (tramo abierto). Cs = eje ya suavizado (antes de los ajustes).
  // B = resample(Cs) es exactamente el eje sin ajustes. Cada tramo donde shapeAt mueve algo (campana de alcance finito) es una
  // ventana [ka, kb] de B; adentro se pone el eje movido con la MISMA cantidad de puntos, repartidos parejo por su largo real,
  // y las puntas B[ka] y B[kb] no se mueven. Afuera de las ventanas: los puntos de B tal cual. La distancia (dist) es la de B en
  // todo el camino: el kilometraje no cambia al mover una curva (las ediciones de más adelante no se corren de lugar; adentro
  // de la ventana el paso real es largo_nuevo / cantidad, normalmente 2 m ± unos cm). Devuelve null si no hay nada que mover.
  function formaLocal(Cs, shapeAt, step) {
    const N = Cs.length, ds = new Float64Array(N), D = new Array(N); let mov = false;
    for (let j = 0; j < N; j++) { if (j) ds[j] = ds[j - 1] + Math.hypot(Cs[j][0] - Cs[j - 1][0], Cs[j][1] - Cs[j - 1][1]); const v = shapeAt(ds[j]); D[j] = v; if (v[0] || v[1]) mov = true; }
    if (!mov) return null;
    const B = resample(Cs, step, false), nB = B.length;
    const dist = [0]; for (let i = 1; i < nB; i++) dist.push(dist[i - 1] + Math.hypot(B[i][0] - B[i - 1][0], B[i][1] - B[i - 1][1]));
    // ventanas en índices de B (el punto k de B está a k·step del inicio, medido sobre Cs)
    const win = [];
    for (let j = 0; j < N; j++) { if (!(D[j][0] || D[j][1])) continue; let q = j; while (q + 1 < N && (D[q + 1][0] || D[q + 1][1])) q++;
      const a = j > 0 ? ds[j - 1] : 0, b = q < N - 1 ? ds[q + 1] : Infinity;
      const ka = j > 0 ? Math.max(0, Math.floor(a / step + 1e-9)) : 0, kb = q < N - 1 ? Math.min(nB - 1, Math.ceil(b / step - 1e-9)) : nB - 1;
      if (win.length && ka <= win[win.length - 1][1]) win[win.length - 1][1] = Math.max(win[win.length - 1][1], kb); else win.push([ka, kb]);
      j = q; }
    const C = B.map(p => p.slice());
    for (const [ka, kb] of win) {
      const m = kb - ka; if (m < 1) continue;
      // eje movido de la ventana: punta inicial, puntos de Cs (movidos) estrictamente adentro, punta final
      const s0 = ka * step, s1 = kb === nB - 1 ? Infinity : kb * step, P = [];
      P.push(ka === 0 ? [Cs[0][0] + D[0][0], Cs[0][1] + D[0][1]] : B[ka].slice());
      for (let j = 0; j < N; j++) if (ds[j] > s0 + 1e-9 && ds[j] < s1 - 1e-9 && !(ka === 0 && j === 0) && !(kb === nB - 1 && j === N - 1)) P.push([Cs[j][0] + D[j][0], Cs[j][1] + D[j][1]]);
      P.push(kb === nB - 1 ? [Cs[N - 1][0] + D[N - 1][0], Cs[N - 1][1] + D[N - 1][1]] : B[kb].slice());
      const acc = [0]; for (let k = 1; k < P.length; k++) acc.push(acc[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
      const L = acc[acc.length - 1]; let seg = 0;
      C[ka] = P[0]; C[kb] = P[P.length - 1];
      for (let k = 1; k < m; k++) { const t = L * k / m; while (seg < P.length - 2 && acc[seg + 1] < t) seg++;
        const l = acc[seg + 1] - acc[seg], u = l > 1e-12 ? (t - acc[seg]) / l : 0; C[ka + k] = [P[seg][0] + (P[seg + 1][0] - P[seg][0]) * u, P[seg][1] + (P[seg + 1][1] - P[seg][1]) * u]; }
    }
    return { C, dist, ventanas: win };
  }
  function smoothPts(C, r, closed, passes = 2) {
    let xs = C.map(p => p[0]), ys = C.map(p => p[1]);
    for (let p = 0; p < passes; p++) { xs = smooth1D(xs, r, closed, true); ys = smooth1D(ys, r, closed, true); }
    return xs.map((x, i) => [x, ys[i]]);
  }

  // GEO-03: el suavizado del eje (caja ±6 m, 2 pasadas) mete la horquilla hacia adentro (R 5 m → 2,7 m de desvío y radio
  // geométrico 4 m). Donde el desvío respecto del trazado remuestreado pasa la rodilla, se lo comprime suave hacia el techo
  // (misma curva que el límite lateral) y la corrección se suaviza igual que el eje, así no aparecen quiebres. Donde el
  // desvío está por debajo de la rodilla (todas las curvas normales) la corrección es exactamente cero.
  const DESVIO = { rodilla: 0.8, techo: 1.2, pasadas: 3 };
  function limitaDesvio(C0, Cs, closed) {
    const n = Cs.length; if (C0.length !== n || !(DESVIO.techo > DESVIO.rodilla)) return Cs;
    const a = DESVIO.rodilla, L = DESVIO.techo, T0 = tangents(C0, closed);
    for (let it = 0; it < DESVIO.pasadas; it++) { // la corrección suavizada pierde pico: unas pasadas más la acercan al techo
      let cx = new Array(n).fill(0), cy = new Array(n).fill(0), any = false;
      // solo la componente LATERAL (normal del trazado remuestreado): el corrimiento a lo largo (p. ej. en las puntas de un
      // recorrido abierto, donde la ventana del suavizado queda truncada) no aparta el eje del trazado y no se toca
      for (let i = 0; i < n; i++) { const nx = -T0[i][1], ny = T0[i][0], dn = (Cs[i][0] - C0[i][0]) * nx + (Cs[i][1] - C0[i][1]) * ny, m = Math.abs(dn); if (m <= a) continue;
        const u = (m - a) / (L - a), m2 = a + (L - a) * u / (1 + u), f = Math.sign(dn) * (m2 - m); cx[i] = nx * f; cy[i] = ny * f; any = true; }
      if (!any) break;
      for (let p = 0; p < 2; p++) { cx = smooth1D(cx, 3, closed, true); cy = smooth1D(cy, 3, closed, true); }
      Cs = Cs.map((q, i) => [q[0] + cx[i], q[1] + cy[i]]);
    }
    return Cs;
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

  // v11: corrección de aspecto de textura para las cintas con UV normalizada (sin uvTile).
  // El camino (textura 256x2048) llevaba v = d/7 con u normalizada 0..1 sobre ~7 m: 276 px/m a lo
  // largo contra 36,6 px/m a lo ancho (contenido comprimido 8x: se veía estirado/rayado). Con el
  // factor 256/2048 = 0,125 el tile físico pasa a 7 m x 56 m y queda 36,6 px/m en las dos direcciones.
  const UV_ASPECT = { asphalt: 0.125, rs_0: 0.125, rs_1: 0.125, rs_2: 0.125, rs_3: 0.125, rs_4: 0.125, rs_5: 0.125 };
  // v11: pasto/coirón 2048x256. Tile físico 64 m x 8 m (misma relación 8:1 que la textura) → 32 px/m
  // en U y en V. Antes: u = arco/1,5 → 1365 px/m a lo ancho contra 170 px/m a lo largo (8x estirado).
  // test33 (Lucas: "pasto cercano borroso/manchado y de baja resolución"): 32 px/m se veía blando de
  // cerca en cuneta_borde_120 → tile físico 32 m x 4 m = 64 px/m (la repetición cada 4 m no se nota
  // en el pasto ralo de las fotos 7040/7016).
  const GRASS_TILE = [32, 4];
  // v11: pasto/coirón en franjas angostas (cordón viejo con pasto, 1,5–2 m de ancho): un tile de
  // 64 m dejaría ver el 2 % de la textura (color plano). 8 m x 1 m → 256 px/m en U y en V.
  const GRASS_NARROW = [8, 1];

  // Malla en forma de cinta: secciones S[i] = array de columnas {x,y,h,u}
  // uvTile > 0: UV en metros de mundo sobre la superficie (u = arco acumulado del perfil / tile,
  // v = distancia sobre la traza / tile) en vez de u normalizado 0..1 y v = d / vScale. Es lo que
  // evita el pasto/cordón estirado en rayas: el tile tiene el mismo tamaño en las dos direcciones.
  // v11: uvTile puede ser [tileU_m, tileV_m] para texturas no cuadradas (pasto 2048x256): así el
  //      tile físico conserva la relación de aspecto de la textura y px/m queda igual en U y en V.
  // M8-C2 (arquitectura 2, proyectos nuevos): blq(d) → bloque de distancia (ARQ2_BL m). Con blq las cintas se cortan además donde
  // cambia el bloque del punto medio de cada cuadro (la fila del borde queda en las dos mallas: mismos vértices, sin costura) y cada
  // malla lleva m.blk. Sin blq (arquitectura 1): exactamente lo de siempre.
  function ribbonMeshes(sections, closed, baseName, mat, vScale, counter, chunk = 1500, keep = null, uvTile = 0, blq = null) {
    const tU = Array.isArray(uvTile) ? uvTile[0] : uvTile, tV = Array.isArray(uvTile) ? uvTile[1] : uvTile;
    const meshes = [], n = sections.length;
    const segCount = closed ? n : n - 1;
    const qBlk = blq ? i => { const A = sections[i % n], B = sections[(i + 1) % n], dA = A.d, dB = i + 1 >= n ? sections[n - 1].d + sections[n - 1].step : B.d; return blq((dA + dB) / 2); } : null;
    for (let s0 = 0; s0 < segCount; ) {
      let s1 = Math.min(segCount, s0 + chunk), bk = null;
      if (qBlk) { bk = qBlk(s0); for (let i = s0 + 1; i < s1; i++) if (qBlk(i) !== bk) { s1 = i; break; } }
      const m = newMesh(`${counter.next()}${baseName}`, mat); if (qBlk) m.blk = bk;
      const idx = new Map();
      const vid = (i, k) => {
        const key = i * 64 + k;
        if (idx.has(key)) return idx.get(key);
        const ii = i % n, _cols = sections[ii].cols, c = (_cols && _cols[k] != null ? _cols[k] : (_cols && _cols.length ? _cols[_cols.length - 1] : {}));
        let uu = (c.u != null ? c.u : 0), vv = sections[ii].d / vScale + (i >= n ? sections[n - 1].d / vScale + sections[n - 1].step / vScale - sections[0].d / vScale : 0);
        if (tU > 0) {
          const cs = sections[ii].cols; uu = 0;
          for (let q = 1; q <= k; q++) { const a = cs[q - 1] || {}, b = cs[q] || {}; uu += Math.hypot((b.x||0)-(a.x||0), (b.y||0)-(a.y||0), (b.h||0)-(a.h||0)); }
          uu /= tU;
          const wrap = i >= n ? sections[n - 1].d + sections[n - 1].step - sections[0].d : 0;
          vv = (sections[ii].d + wrap) / tV;
        } else vv *= (UV_ASPECT[mat] || 1);
        m.v.push([c.x, c.y, c.h]); m.uv.push([uu, vv]); if (c.s !== undefined) (m.ds || (m.ds = [])).push([sections[ii].d, c.s]);
        if (c.i !== undefined) { (m.ri || (m.ri = [])).push(c.i); (m.rs || (m.rs = [])).push(c.sc); }
        idx.set(key, m.v.length - 1); return m.v.length - 1;
      };
      for (let i = s0; i < s1; i++) {
        const A = sections[i % n], B = sections[(i + 1) % n];
        if (A.skip || B.skip) continue;
        const nc = A.cols.length;
        for (let k = 0; k < nc - 1; k++) {
          if (keep && !keep(i, k)) continue;
          // Claude 1/12: si la sección siguiente tiene OTRA cantidad de columnas (cambio de perfil), antes se unía la
          // columna k con la última de la otra → triángulos largos en diagonal (franja clara en cuneta_dentro). Mapeo proporcional.
          const nb = B.cols.length, mk = q => nb === nc ? q : Math.round(q * (nb - 1) / Math.max(1, nc - 1));
          const a = vid(i, k), b = vid(i + 1, mk(k)), c = vid(i + 1, mk(k + 1)), d = vid(i, k + 1);
          if (b !== c) m.f.push([a, b, c]); m.f.push([a, c, d]);
        }
      }
      if (m.f.length) meshes.push(m);
      s0 = s1;
    }
    return meshes;
  }

  // v15 (Claude 30/11, pedido de Lucas: transicion piso -> cuneta -> pasto): franja de fundido SOLO
  // VISUAL apoyada sobre la superficie de afuera, desde el limite hacia afuera `w` m, con la textura de
  // la superficie de ADENTRO (material fade_<mat>: alfa con ruido, opaca en el limite y deshilachada
  // hacia afuera). Sin fisica (SIDEVIS_*, sin sombra). kOf(q, cols) -> [k0, dir] (columna del limite,
  // sentido hacia afuera) o null.
  // spec3: ruido suave 1D para anchos de fundido variables a lo largo (sin franjas rectas)
  const fnz = (x, sd) => { const h = i => { const v = Math.sin(i * 127.1 + sd * 311.7) * 43758.5453; return v - Math.floor(v); }, i0 = Math.floor(x), f = x - i0, t = f * f * (3 - 2 * f); return h(i0) * (1 - t) + h(i0 + 1) * t; };
  // LAT-C T4: hAdd(d, e) opcional = relieve visual del suelo de abajo (banda / talud fino): el fundido lo sigue y no queda tapado.
  function fadeStrips(sections, kOf, texMat, w, baseName, counter, lift = 0.012, tileV = /^(road|loose|ditchwall|ditchbot|grass|side_c)$/.test(texMat) ? 8 : 1.5, hAdd = null, blq = null) {
    // Claude 1/12 (Lucas: 'el pasto aparece de golpe, una línea'): w puede ser función de d → ancho de fundido variable
    const out = [], n = sections.length;
    const row = q => {
      const S = sections[q]; if (!S || S.skip || !S.cols || S.cols.length < 2) return null;
      const kd = kOf(q, S.cols); if (!kd) return null; const [k0, dir] = kd, cs = S.cols;
      // test179: si la franja vecina es más angosta que el fundido, el fundido se acorta (antes se descartaba: en Río Grande casi no había fundidos)
      let Lav = 0; for (let k = k0; cs[k] && cs[k + dir]; k += dir) Lav += Math.hypot(cs[k + dir].x - cs[k].x, cs[k + dir].y - cs[k].y, cs[k + dir].h - cs[k].h);
      const wq = Math.min(typeof w === 'function' ? w(S.d || 0) : w, Lav * 0.97), TS = [0, wq / 3, 2 * wq / 3, wq]; if (wq < 0.12) return null;
      const pts = []; let acc = 0, k = k0, j = 0, guard = 0;
      while (j < TS.length && guard++ < 200) {
        const a = cs[k], b = cs[k + dir]; if (!a) return null;
        if (TS[j] <= acc + 1e-6) { pts.push([a.x, a.y, a.h, a.e]); j++; continue; }
        if (!b) return null; // el tramo es mas angosto que w: sin franja en esta seccion
        const L = Math.hypot(b.x - a.x, b.y - a.y, b.h - a.h);
        if (acc + L >= TS[j]) { const t = L > 1e-6 ? (TS[j] - acc) / L : 0; pts.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.h + (b.h - a.h) * t, a.e != null && b.e != null ? a.e + (b.e - a.e) * t : null]); j++; continue; }
        acc += L; k += dir;
      }
      if (pts.length !== TS.length) return null; pts.k0 = dir > 0 ? k0 : cs.length - 1 - k0; pts.dir = dir; return pts;
    };
    const R = sections.map((_, q) => row(q));
    const qBlk = blq ? q => blq(((sections[q].d || 0) + (sections[q + 1].d || 0)) / 2) : null; // M8-C2: como ribbonMeshes
    for (let s0 = 0, s1; s0 < n - 1; s0 = s1) {
      s1 = Math.min(n - 1, s0 + 1500); let bk = null;
      if (qBlk) { bk = qBlk(s0); for (let q = s0 + 1; q < s1; q++) if (qBlk(q) !== bk) { s1 = q; break; } }
      const m = newMesh(`SIDEVIS_BLEND_${baseName}_${counter.next()}`, 'fade_' + texMat); m.sideVis = true; m.blend = true; if (qBlk) m.blk = bk;
      const vid = new Map(), V = (q, j) => { const key = q * 8 + j; if (vid.has(key)) return vid.get(key); const p = R[q][j];
        m.v.push([p[0], p[1], p[2] + lift + (hAdd && p[3] != null ? hAdd(sections[q].d, p[3]) : 0)]); m.uv.push([j / 3, sections[q].d / tileV]); vid.set(key, m.v.length - 1); return m.v.length - 1; };
      for (let q = s0; q < s1; q++) {
        if (!R[q] || !R[q + 1]) continue;
        // v18: si el límite salta de columna entre secciones, la franja cruzaría en diagonal por encima del talud
        // (triángulo claro dentro de la cuneta en test24): no se une ese par.
        if (R[q].k0 !== R[q + 1].k0 || R[q].dir !== R[q + 1].dir || Math.abs(R[q][0][2] - R[q + 1][0][2]) > 0.25) continue;
        for (let j = 0; j < 3; j++) {
          const P = R[q][j], Q = R[q + 1][j], U = R[q + 1][j + 1], Z = R[q][j + 1];
          const area = (Q[0] - P[0]) * (U[1] - P[1]) - (Q[1] - P[1]) * (U[0] - P[0]);
          const area2 = (U[0] - P[0]) * (Z[1] - P[1]) - (U[1] - P[1]) * (Z[0] - P[0]);
          if (Math.abs(area) < 1e-6 || Math.abs(area2) < 1e-6) continue;
          const a = V(q, j), b = V(q + 1, j), c = V(q + 1, j + 1), d = V(q, j + 1);
          if (area > 0) m.f.push([a, b, c], [a, c, d]); else m.f.push([a, c, b], [a, d, c]); // siempre hacia arriba
        }
      }
      if (m.f.length) out.push(m);
    }
    return out;
  }

  function counterFrom(start) { let i = start; return { next: () => i++ }; }
  // M8-C2 · arquitectura 2: cada malla del camino queda en un bloque de ARQ2_BL m (m.blk, por el punto medio de sus cuadros o por el
  // grupo de distancia de las piedras / bandas / talud). Orden y nombres CANÓNICOS por bloque: no dependen de en qué orden se armaron
  // (así rehacer solo un bloque da lo mismo que rehacer todo). Física: «<1000000 + 10000·bloque + j><CLAVE>» (j por clave y bloque, en el
  // orden canónico; nunca choca con el terreno ni con los caminos laterales, que cuentan desde 1); el resto: «#» → «<bloque>_<j>».
  function arq2Bloque(m, dist, n) {
    if (Number.isInteger(m.blk)) return m.blk;
    if (m.ri && m.ri.length) { let a = Infinity; for (const i of m.ri) if (i < a) a = i; const i0 = Math.max(0, Math.min(n - 1, Math.floor(a))); return Math.floor(dist[i0] / ARQ2_BL); }
    return 0;
  }
  const arq2Orden = (a, b) => a.blk - b.blk || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.mat < b.mat ? -1 : a.mat > b.mat ? 1 : 0)
    || arq2V0(a, 0) - arq2V0(b, 0) || arq2V0(a, 1) - arq2V0(b, 1) || arq2V0(a, 2) - arq2V0(b, 2) || a.v.length - b.v.length || a.f.length - b.f.length;
  const arq2V0 = (m, k) => m.v.length && m.v[0] && m.v[0].length ? +m.v[0][k] || 0 : 0;
  function arq2Finalizar(meshes, dist, n) {
    let sinBloque = 0; for (const m of meshes) { if (!Number.isInteger(m.blk)) sinBloque++; m.blk = arq2Bloque(m, dist, n); }
    meshes.sort(arq2Orden); arq2Renombrar(meshes);
    return { BL: ARQ2_BL, sinBloque };
  }
  // claves de o que no van en la firma global (las ve la firma por estación, son del editor o son listas cuyo efecto es local)
  const ARQ2_SIN_FIRMA = new Set(['pts', 'cache', 'rango', 'onPerfil', 'v7Temprano', 'ventana', 'reliefVerificar', 'accesses', 'cuts', 'tranqueras', 'alcantarillas', 'smoothSecs', 'offsetBreaks', 'arq', 'lateral', 'serrAuto']);
  // funciones que el editor pone o saca según haya ediciones de ese tipo; su efecto está entero en la firma por estación (eje, perfil, SP)
  const ARQ2_FN_LOCAL = new Set(['shapeAt', 'sectionAt', 'levelApply', 'profileApply', 'raise', 'onPerfil', 'reliefVer', 'bandClassVer', 'reliefFirma', 'bandClassFirma', 'lateral']);
  // M8-C3: Object.keys(x).sort() con memoria de las últimas listas (los objetos de la misma forma dan las mismas claves en el mismo
  // orden): mismo resultado sin ordenar de nuevo en cada estación (la firma por estación recorre todo el camino en cada edición)
  const KORD = [];
  const clavesOrden = x => { const k = Object.keys(x);
    for (let q = 0; q < KORD.length; q++) { const e = KORD[q][0]; if (e.length !== k.length) continue; let ok = true; for (let i = 0; i < k.length; i++) if (e[i] !== k[i]) { ok = false; break; } if (ok) return KORD[q][1]; }
    const r = k.slice().sort(); if (KORD.length >= 16) KORD.shift(); KORD.push([k, r]); return r; };
  function arq2Hash() {
    const F = new Float64Array(1), U = new Uint32Array(F.buffer); let h1 = 0, h2 = 0;
    const w = (a, b) => { h1 = Math.imul(h1 ^ a, 16777619); h1 = Math.imul(h1 ^ b, 16777619); h2 = Math.imul(h2 ^ b, 0x5bd1e995) ^ a; h2 = Math.imul(h2 ^ (h2 >>> 15), 0x2c1b3c6d); };
    const n = x => { F[0] = +x; w(U[0], U[1]); };
    const s = t => { t = String(t); w(t.length, 0x5bd1); for (let i = 0; i < t.length; i++) w(t.charCodeAt(i), i); };
    const any = (x, dep = 0) => { if (x == null) w(0x7e7e, 0); else if (typeof x === 'number') n(x); else if (typeof x === 'string') s(x); else if (typeof x === 'boolean') w(x ? 0xb1 : 0xb0, 1);
      else if (Array.isArray(x) || ArrayBuffer.isView(x)) { w(0xa1, x.length); for (let i = 0; i < x.length; i++) any(x[i], dep + 1); }
      else if (typeof x === 'object' && dep < 8) { const ks = clavesOrden(x); w(0x0b, ks.length); for (const k of ks) { const v = x[k]; if (typeof v === 'function') continue; s(k); any(v, dep + 1); } } };
    return { ini: () => { h1 = 0x811c9dc5 | 0; h2 = 7; }, n, s, any, fin: out => { const r = out || [0, 0]; r[0] = h1 >>> 0; r[1] = h2 >>> 0; return r; } };
  }
  // une el resultado por rango: bloque por bloque en orden, los sucios con lo recién armado (orden canónico) y los demás con las
  // mallas de la cuenta anterior tal cual (mismos objetos, mismo orden)
  function arq2Unir(nuevas, previas, DIRTY, dist, n) {
    // una malla anterior sin bloque (armada por la app a partir de otra sin copiarlo) va al bloque de sus índices del eje: nunca queda para siempre
    const out = [], P = new Map(); for (const m of previas) { const b = Number.isInteger(m.blk) ? m.blk : arq2Bloque(m, dist, n); if (DIRTY.has(b)) continue; let L = P.get(b); if (!L) P.set(b, L = []); L.push(m); }
    const N = new Map(); for (const m of nuevas) { let L = N.get(m.blk); if (!L) N.set(m.blk, L = []); L.push(m); }
    const ks = [...new Set([...P.keys(), ...N.keys()])].sort((a, b) => a - b);
    for (const k of ks) { const L = DIRTY.has(k) ? N.get(k) : P.get(k); if (L) for (const m of L) out.push(m); }
    return out;
  }
  function arq2Renombrar(meshes) {
    const J = new Map(), j = k => { const v = (J.get(k) || 0) + 1; J.set(k, v); return v; };
    for (const m of meshes) { const nm = m.name; if (nm.indexOf('#') < 0) continue; const f = /^\d*#([A-Z_]+)$/.exec(nm);
      if (f) { m.name = `${1000000 + 10000 * m.blk + j(m.blk + '|' + f[1])}${f[1]}`; continue; }
      const q = j(m.blk + '|' + nm); m.name = nm.replace('#', `${m.blk}_${q}`); }
  }
  // M8-C2: alias de las funciones del módulo (adentro de buildRouteG los mismos nombres pasan por los bloques de la arquitectura 2)
  const RIBBON0 = ribbonMeshes, FADE0 = fadeStrips, ARQ2_BL = 400;
  const D2R_ = Math.PI / 180;
  // ESTABILIDAD-LARGOS (integración 20/12): caché de las franjas físicas de la calzada (o.bandClass) entre reconstrucciones del
  // editor, guardada en o.cache (la misma caché del eje que la app conserva en S.live). bandClass(d, s, hw) es una función de sus
  // argumentos y del estado de la máscara (RGMASK): o.bandClassVer() resume lo global (parámetros) y o.bandClassFirma(d) lo que
  // cambia a lo largo (curvas y pisos alrededor de d). Una fila se reusa solo si todo eso es igual: el resultado es el mismo que
  // calcularla. Las filas que no se usaron en la reconstrucción anterior se descartan (la caché no crece con las ediciones).
  // M8-C3: guarda(d) (arquitectura 2 por rango) = la fila es de un bloque que esta cuenta no rehace: se conserva aunque no se use (antes
  // se descartaba y la siguiente edición en otro bloque recalculaba todas sus filas). Igual se valida entera al usarla: mismo resultado.
  function bandasCache(o, guarda) {
    const ver = typeof o.bandClassVer === 'function' ? String(o.bandClassVer()) : '';
    let C = o.cache.bandas; if (!C || C.ver !== ver) C = o.cache.bandas = { ver, filas: new Map(), gen: 0, usadas: 0, hechas: 0 };
    if (C.gen > 0) for (const [k, e] of C.filas) if (e.g < C.gen && !(guarda && guarda(k))) C.filas.delete(k);
    C.gen++; C.usadas = 0; C.hechas = 0; return C;
  }
  // M8-C: caché del relieve por fila (ver addRelief). Misma política que bandasCache: lo que no se usó en la reconstrucción anterior se descarta.
  function reliefCache(o, diferir) {
    const ver = typeof o.reliefVer === 'function' ? String(o.reliefVer()) : '';
    let C = o.cache.relieve; if (!C || C.ver !== ver) C = o.cache.relieve = { ver, filas: new Map(), gen: 0, usadas: 0, hechas: 0 };
    if (C.gen > 0 && !diferir) for (const [k, e] of C.filas) if (e.g < C.gen) C.filas.delete(k);
    C.gen++; C.usadas = 0; C.hechas = 0; return C;
  }
  // M8-C3: poda diferida de reliefCache (arquitectura 2): se hace cuando ya se sabe qué bloques se rehacen (ver bandasCache)
  const podarCache = (C, guarda) => { if (C && C.gen > 1) for (const [k, e] of C.filas) if (e.g < C.gen - 1 && !(guarda && guarda(k))) C.filas.delete(k); };
  const mismosNum = (a, b) => { if (a === b) return true; if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false; return true; };
  // UX M4 · serrucho de frenada y aceleración, curva por curva. «sharp» (0..1) = cuán cerrada es la curva en cada estación; cada una empuja una zona de
  // 70 m antes a 35 m después (BZ, en buildRoute). Una curva = estaciones seguidas con sharp > 0 y el mismo sentido de giro. ref = m del punto más cerrado
  // (la identifica); a, b = tramo donde manda ella; b0, b1 = todo lo que alcanza.
  const frenadaSharp = K => K.map(k => Math.max(0, Math.min(1, (Math.abs(k) - 1 / 120) / (1 / 25 - 1 / 120))));
  function frenadas(K, dist, step) { const sh = frenadaSharp(K), n = sh.length, out = [];
    for (let i = 0; i < n; i++) { if (!(sh[i] > 0)) continue; let j = i, p = i; while (j + 1 < n && sh[j + 1] > 0 && Math.sign(K[j + 1]) === Math.sign(K[i])) { j++; if (sh[j] > sh[p]) p = j; }
      out.push({ i0: i, i1: j, ref: dist[p], pico: sh[p], b0: Math.max(0, dist[i] - 70), b1: Math.min(dist[n - 1], dist[j] + 35), a: Infinity, b: -Infinity }); i = j; }
    const W0 = Math.round(70 / step), W1 = Math.round(35 / step), mx = new Float64Array(n), due = new Int32Array(n).fill(-1);
    out.forEach((c, q) => { for (let i = Math.max(0, c.i0 - W0); i <= Math.min(n - 1, c.i1 + W1); i++) { let v = 0; for (let j = Math.max(i, c.i0); j <= Math.min(c.i1, i + W0); j++) v = Math.max(v, sh[j] * (1 - (j - i) / W0)); for (let j = Math.max(c.i0, i - W1); j <= Math.min(c.i1, i - 1); j++) v = Math.max(v, 0.7 * sh[j] * (1 - (i - j) / W1)); if (v > mx[i]) { mx[i] = v; due[i] = q; } } });
    for (let i = 0; i < n; i++) if (due[i] >= 0 && mx[i] > 0.05) { const c = out[due[i]]; c.a = Math.min(c.a, dist[i]); c.b = Math.max(c.b, dist[i]); }
    return out; }
  // la curva que corresponde a una referencia guardada: la más cercana a menos de 15 m (el mismo margen que el banco de ripio)
  function frenadaDe(L, ref) { let r = null, m = 15; for (const c of L) { const q = Math.abs(c.ref - ref); if (q < m) { m = q; r = c; } } return r; }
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
  // 14/12 (Lucas: «más de 5 km se queda freezado»): buildRoute es la misma cuenta, cortada en pasos (buildRouteG cede en los
  // lazos largos). buildRoute la corre entera de una (editor, tests: igual que antes); buildRouteAsync suelta el hilo cada ~ms
  // para que la pestaña no se congele (a 5 km eran ~10–15 s seguidos). El resultado es el mismo objeto con los mismos valores.
  function buildRoute(o) { const g = buildRouteG(o); let r; while (!(r = g.next()).done); return cerrarVentana(r.value); }
  // paso (opcional, 15/12, editor 3D): envuelve cada tramo sincrónico (paso(() => g.next())); el editor lo usa para que la cuenta
  // vea siempre la misma copia de las ediciones aunque el usuario siga editando mientras tanto. No cambia la cuenta.
  async function buildRouteAsync(o, onYield, ms = 40, paso) {
    const g = buildRouteG(o), next = paso ? () => paso(() => g.next()) : () => g.next(); let r, t0 = performance.now();
    while (!(r = next()).done) if (performance.now() - t0 > ms) { if (onYield) onYield(r.value); await new Promise(res => setTimeout(res, 0)); t0 = performance.now(); }
    return cerrarVentana(r.value);
  }
  function* buildRouteG(o) {
    const step = 2, closed = !!o.closed;
    // M8-C2 (20/12/2026, aprobado por Lucas para proyectos NUEVOS): o.arq === 2 = arquitectura por bloques fijos de distancia
    // (ARQ2_BL m): cada malla pertenece a un bloque (m.blk), las cintas se cortan en los bordes de bloque en d global, los nombres se
    // ponen al final por bloque (arq2Nombres) y lo que antes dependía de todo lo anterior (ancho de textura de las bandas SB_W,
    // salidas de las rodadas, contadores de nombres, semillas de los bordes irregulares por índice de tramo) depende solo de su zona.
    // Así o.rango (editor) puede rehacer solo los bloques tocados. Sin o.arq (proyectos de siempre) NADA cambia.
    const A2 = o.arq === 2, BLQ = A2 ? d => Math.floor(d / ARQ2_BL) : null;
    const ribbonMeshes = A2 ? (S, c, b, m, v, ctr, ch = 1500, k = null, u = 0) => RIBBON0(S, c, b, m, v, ctr, ch, k, u, (ctr && ctr.blq) || BKD) : RIBBON0;
    const fadeStrips = A2 ? (S, kOf, t, w, b, ctr, lift, tileV, hAdd) => FADE0(S, kOf, t, w, b, ctr, lift, tileV, hAdd, BKD) : FADE0;
    // geometría en planta (no cambia al editar alturas, peralte o ancho): se puede reutilizar entre ediciones en vivo
    const geoKey = o.cache ? o.cache.keyFn() : null;
    let C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR, MID0 = null; // MID0: M8-C2, punto del medio del eje SIN ajustes de forma
    if (o.cache && o.cache.geo && o.cache.geo.key === geoKey) ({ C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR, MID0 } = o.cache.geo);
    else {
    C = resample(o.pts, step, closed);
    C = limitaDesvio(C, smoothPts(C, 3, closed, 2), closed);
    // ESTABILIDAD-LARGOS (16/12/2026): con ajustes de forma, el trazado se rehace SOLO en las ventanas que mueve cada ajuste
    // (formaLocal): afuera queda punto por punto igual que sin ajustes y con la misma distancia (kilometraje estable). Antes se
    // remuestreaba todo el camino desde el inicio: un cambio de largo de 1 cm corría todos los puntos de ahí al final y el
    // editor tenía que rehacer terreno, costados y texturas hasta el final del tramo (a 6–50 km no terminaba nunca).
    const FL = o.shapeAt && !closed ? formaLocal(C, o.shapeAt, step) : null;
    if (A2) { const B0 = resample(C, step, closed); MID0 = B0[B0.length >> 1]; } // M8-C2: la marca de la pista no cambia al mover una curva
    if (FL) { C = FL.C; dist = FL.dist; n = C.length; T = tangents(C, closed); }
    else {
    if (o.shapeAt) { // ajustes de forma hechos a mano (arrastrando en 3D); circuitos cerrados: como antes (todo el camino)
      let d = 0;
      C = C.map((p, i) => { if (i) d += Math.hypot(p[0] - C[i - 1][0], p[1] - C[i - 1][1]); const [dx, dy] = o.shapeAt(d); return [p[0] + dx, p[1] + dy]; });
    }
    C = resample(C, step, closed);
    n = C.length;
    T = tangents(C, closed);
    dist = [0]; for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
    }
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
    yield 'perfil'; // 15/12: el perfil (también el de profileOnly del editor) cede el hilo entre pasos; la cuenta no cambia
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
      if ((i & 255) === 255) yield 'perfil';
    }
    const clampS = A => smooth1D(smooth1D(A, 8, closed), 8, closed).map(v => Math.max(-0.6, Math.min(0.6, v)));
    SLL = clampS(SLL); SLR = clampS(SLR); OFL = smooth1D(OFL, 8, closed); OFR = smooth1D(OFR, 8, closed);
    if (o.cache) o.cache.geo = { key: geoKey, C, T, dist, total, K, raw, CS, n, SLL, SLR, OFL, OFR, MID0 };
    }
    // M8-C5 (21/12/2026, solo arquitectura 2): el largo de ESTE recorrido se avisa antes de cualquier o.rutAt. La app ubica con él los
    // huellones automáticos (RUTS.zones): antes leía el largo de la generación anterior (S.lastTotal) y la primera generación de la
    // página salía sin ellos, que recién aparecían al editar (y rehacían esos bloques) o al regenerar.
    if (A2 && typeof o.alTotal === 'function') o.alTotal(total);
    if (o.onCurv) o.onCurv(K, dist, step, closed, total); // Etapa 5: curvas detectadas (banco de ripio, huellas que cortan la curva)
    let hs = raw; const r = Math.max(1, Math.round((o.hSmooth || 0) / step / 2));
    // M3-ALT fase D: o.perfilModo === 'rasantes' (opción; por defecto NO): en vez de 3 pasadas de caja de hSmooth (borra lomas de
    // 50–100 m), un ajuste cuadrático local con semiventana según la resolución del dato en cada estación (o.perfilResAt(x, y) → m):
    // 30 m → 30 m, 5 m → 5 m, 0,5 m → 4 m (2 estaciones). Donde la altura sale del GPS (o.roadH) se usa hSmooth como semiventana.
    let perfilInfo = null;
    if (o.perfilModo === 'rasantes') {
      const hw = C.map(p => { if (o.roadH && o.roadH(p[0], p[1]) != null) return Math.max(2 * step, o.hSmooth || 0);
        const rm = o.perfilResAt ? o.perfilResAt(p[0], p[1]) : null; return radioPorResolucion(rm, step); });
      hs = suavRasantes(raw, step, closed, hw); perfilInfo = { modo: 'rasantes', semiventanaMin: Math.min(...hw), semiventanaMax: Math.max(...hw) };
    } else for (let p = 0; p < 3; p++) hs = smooth1D(hs, r, closed, false);
    yield 'perfil';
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
    // GEO-06: las ediciones puntuales (offsetAt) se muestrean en las estaciones (cada 2 m) para el eje y los costados, y
    // en las filas de 0,5 m de la calzada se suma el RESTO (valor exacto − interpolación lineal entre estaciones), ver edRes.
    const OFF = o.offsetAt ? dist.map(d => o.offsetAt(d)) : null, hs0 = hs;
    // Fase 3 (compatibilidad GEO-06): o.offsetFinoAt = solo las ediciones que van a la malla fina. Las de proyectos guardados
    // antes de GEO-06 (muestreo: 'estaciones', ver migrarEdits en app.js) entran en offsetAt pero no acá: quedan como antes
    // (valor en las estaciones e interpolación lineal cada 2 m). Sin offsetFinoAt, todas van a la malla fina.
    const offF = typeof o.offsetFinoAt === 'function' ? o.offsetFinoAt : o.offsetAt;
    const OFFF = !offF ? null : offF === o.offsetAt ? OFF : dist.map(d => offF(d)), hayFino = !!(OFFF && OFFF.some(v => Math.abs(v) > 1e-6));
    if (OFF) hs = hs.map((h, i) => h + OFF[i]);
    yield 'perfil';
    // LAM[i] = cuánto de la edición puntual sobrevive en la estación i después de aplanar / pendiente / tramo elevado (0–1)
    let LAM = null;
    if (o.levelApply) { const hsOff = hs; hs = o.levelApply(dist, hsOff); // aplanar / pendiente constante (después de las demás ediciones de altura)
      if (hayFino) {
        const B = o.levelApply(dist, hs0); o.levelApply(dist, hsOff); // la 3.ª llamada repone los datos auxiliares (_fa, _fz) de la 1.ª
        const ok = i => Math.abs(OFF[i]) > 1e-4;
        LAM = new Float32Array(n);
        for (let i = 0; i < n; i++) if (ok(i)) LAM[i] = Math.max(0, Math.min(1, (hs[i] - B[i]) / OFF[i]));
        for (let i = 0; i < n; i++) if (!ok(i)) { let v = NaN; // sin edición en la estación: el valor de la vecina con edición más cercana
          for (let k = 1; k <= 2 && Number.isNaN(v); k++) { if (i - k >= 0 && ok(i - k)) v = LAM[i - k]; else if (i + k < n && ok(i + k)) v = LAM[i + k]; }
          LAM[i] = Number.isNaN(v) ? (Math.abs(B[i] - hs0[i]) < 1e-6 ? 1 : 0) : v; } } }
    if (o.raise) hs = hs.map((h, i) => h + o.raise(C[i][0], C[i][1])); // rampas de acceso a puentes
    // ancho, peralte, superficie
    let W = dist.map(d => o.widthAt ? o.widthAt(d) : o.width);
    W = smooth1D(smooth1D(W, 4, closed), 4, closed);
    // UX M9-B: con o.peralteAuto (proyectos nuevos) bankAt devuelve null donde no hay un peralte hecho a mano: ahí va el automático
    const PA = o.peralteAuto ? perfilPeralte(K, dist.map((d, i) => o.surfaceAt ? o.surfaceAt(d, hs[i]) : 'ROAD'), step, closed, o.peralteAuto) : null;
    let SL = dist.map((d, i) => {
      const deg = o.bankAt ? o.bankAt(d, K[i]) : PA ? null : 0;
      if (deg === null) return PA ? Math.tan(PA[i] * D2R_) : 0;
      if (typeof deg === 'object') return Math.tan(deg.abs * D2R_); // inclinación fija (+ = lado izquierdo más alto), también en rectas
      const side = Math.max(-1, Math.min(1, K[i] * 150));
      return -Math.tan(deg * D2R_) * side;
    });
    SL = smooth1D(smooth1D(SL, 4, closed), 4, closed);
    const SURF = dist.map((d, i) => o.surfaceAt ? o.surfaceAt(d, hs[i]) : 'ROAD');
    yield 'perfil';
    const segCount = closed ? n : n - 1;
    // ===== TAREA F1 · BOMBEO REAL 2–4 % (por tramo, con semilla) =====
    // El eje (C) y el ancho (W) NO cambian: cambia la altura transversal. El centro queda en hs[i];
    // el borde cae crown[i]×(W/2) y el peralte SL sigue mandando en curva. En rectas largas el
    // bombeo se aplana (~2,1 %); en curvas cerradas llega a 4 %. Todo es continuo y reproducible.
    const PF0 = (o.bordes || {}).perfil_F || o.perfil_F || {};
    const CB0 = PF0.bombeo || (o.bordes || {}).bombeo || {};
    const cnum = (v, d, lo, hi) => { const x = +v; return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
    const CMB = {
      min: cnum(CB0.min_m_por_m ?? CB0.min, 0.02, 0.01, 0.06),
      max: cnum(CB0.max_m_por_m ?? CB0.max, 0.04, 0.02, 0.08),
      tramo: cnum(CB0.tramo_m, 90, 20, 400),
      recta: cnum(CB0.recta_larga_m, 160, 40, 600),
      curva: cnum(CB0.radio_curva_m, 150, 30, 500),
      seed: cnum(CB0.seed ?? (o.bordes || {}).seed, 7, -1e6, 1e6),
    };
    if (CMB.max < CMB.min) CMB.max = CMB.min;
    const hshF = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vnF = (x, sd) => { const i0 = Math.floor(x), f = x - i0, t = f * f * (3 - 2 * f); return hshF(i0, sd) * (1 - t) + hshF(i0 + 1, sd) * t; };
    // curvatura promediada en ~160 m: detecta rectas largas sin escalones (K ya viene suavizado)
    const kAbs = smooth1D(K.map(k => Math.abs(k)), Math.max(2, Math.round(CMB.recta / step / 2)), closed);
    const CROWN = dist.map((d, i) => {
      const curva = Math.max(0, Math.min(1, kAbs[i] / (1 / CMB.curva)));
      const ruido = vnF(d / CMB.tramo, CMB.seed * 0.13 + 17);
      const v = Math.max(0, Math.min(1, 0.12 + 0.88 * Math.max(curva, 0.35 * ruido) * (1 - 0.72 * (1 - curva))));
      return 0 * (CMB.min + (CMB.max - CMB.min) * v); // test45 (Claude 1/12): sin bombeo; con sol bajo la mitad izquierda quedaba en sombra (dos tonos)
    });
    const crownAt = d => { const f = Math.max(0, Math.min(n - 1.001, d / step)), i = Math.floor(f), u = f - i; return CROWN[i] * (1 - u) + CROWN[i + 1] * u; };
    const surfH = (i, s) => hs[i] - CROWN[i] * Math.abs(s) + SL[i] * s;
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
    // PROC-02 + PROC-04 (13/12) · PATRONES CON SEMILLA. Antes los accesos procedurales (hsh(k,7..10)), la profundidad de la cuneta
    // automática (autoD) y los sectores con/sin cuneta (gate) no tenían semilla: caían en los MISMOS d en todas las pistas y variantes, y
    // el tipo de borde (A/B/C/D) se sorteaba sin mirar el terreno. Con o.semillaPatrones (número) se usan: la semilla del proyecto + un
    // hash de la pista (largo, cota del inicio, punto medio) con un hash entero portable (Math.imul, sin seno), y los pesos de cada tipo
    // de borde se multiplican por factores del terreno (ver pesoTerreno). REPRODUCIBILIDAD: sin o.semillaPatrones (proyectos viejos,
    // o la app sin la marca nueva) TODO queda exactamente como antes. La app debe pasar semillaPatrones solo en proyectos nuevos
    // (p. ej. schema ≥ 3 o inputs.semillaPatrones guardado) para que un proyecto guardado no cambie de aspecto al reabrirlo.
    const PS = (v => v == null || v === '' || !Number.isFinite(+v) ? null : (() => {
      const ih = (...a) => { let h = 0x9e3779b9 | 0; for (const x of a) { h = Math.imul(h ^ (x | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; } return (h >>> 0) / 4294967296; };
      const mid = (A2 && MID0) || C[n >> 1] || [0, 0] /* M8-C2: el del eje sin ajustes de forma (sin ajustes es el mismo punto: misma marca que la arquitectura 1) */, seed = Math.round(+v), th = Math.floor(ih(Math.round(total * 10), Math.round((raw[0] || 0) * 100), Math.round(mid[0] * 10), Math.round(mid[1] * 10)) * 2147483647);
      return { seed, th, u: (k, c) => ih(seed, th, k, c), off: 1 + Math.floor(ih(seed, th, 77) * 997) };
    })())(o.semillaPatrones);
    const hA = PS ? PS.u : hsh, sOff = PS ? PS.off : 0; // sin marca: hsh(k, c) y semillas de ruido de siempre
    // cuneta: bajo suave de ripio claro (Parque Nacional, CUNETA_ESPEC_v1): 0,05–0,30 m en bosque, 0,03–0,15 m en campo húmedo; nunca zanja profunda
    const autoD = (sl, i, sd) => { if (sl < -0.15) return 0; const v = 0.75 + 0.5 * vn1(dist[i] / 70, sd * 3 + 1 + sOff), open = (1 - FOR[i]) * Math.min(1, WETP[i] * 1.6);
      const DP = o.ditchP || {}, deep = ((DP.bmin ?? 0.05) + (DP.bext ?? 0.25) * Math.min(1, Math.max(0, (sl + 0.02) / 0.15))) * v, shallow = (DP.cmin ?? 0.03) + (DP.cext ?? 0.12) * vn1(dist[i] / 40, sd * 5 + 2 + sOff);
      return (deep * (1 - open) + shallow * open) * (DP.k ?? 1); }; // medidas: CUNETA_ESPEC_v1 (Parque Nacional)
    // accesos y entradas (OSM + procedurales): la cuneta se corta y queda un paso de tierra a nivel
    const ACC = [];
    if (mode !== 'none') {
      for (const a of (o.accesses || [])) ACC.push({ d: a.d, sd: a.sd, w: a.w || 4, osm: true });
      if (o.procAccess !== false) { const accMinD = Math.min(400, total * 0.25); // test31: sin accesos en la zona de largada; test33 (Lucas: el acceso seguia cayendo en la cuneta de la vista): 160 -> 400, la franja de captura queda limpia
        for (let k = 0; k * 260 < total; k++) { const d = k * 260 + hA(k, 7) * 200 + 70, sd = hA(k, 8) < 0.5 ? 1 : -1;
        if (d < accMinD || d > total - 40 || hA(k, 9) > 0.32) continue; const i = Math.min(n - 1, Math.round(d / step)), sl = sd > 0 ? SLL[i] : SLR[i];
        if (Math.abs(sl) > 0.12 || FOR[i] > 0.85 || ACC.some(q => Math.abs(q.d - d) < 120)) continue; ACC.push({ d, sd, w: 3.4 + hA(k, 10) * 1.2 }); } }
    }
    const accCut = (i, sd) => { let c = 0; for (const a of ACC) if (a.sd === sd) { const x = Math.abs(dist[i] - a.d) - a.w / 2; c = Math.max(c, x <= 0 ? 1 : Math.max(0, 1 - x / 3)); } return c; };
    let DLs = SLL.map((sl, i) => mode === 'both' ? 0.20 : mode === 'auto' ? autoD(sl, i, 1) : 0);
    let DRs = SLR.map((sl, i) => mode === 'both' ? 0.20 : mode === 'auto' ? autoD(sl, i, -1) : 0);
    // sectores casi sin cuneta y sectores con cuneta marcada, distinto a cada lado (ruido largo, transiciones suaves)
    const gate = (i, sd) => { const v = vn1(dist[i] / 110, sd * 59 + 4 + sOff) * 0.7 + vn1(dist[i] / 37, sd * 61 + 8 + sOff) * 0.3, t = Math.max(0, Math.min(1, (v - 0.2) / 0.25)); return 0.12 + 0.88 * t * t * (3 - 2 * t); };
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
    // K2 (semilla de bordes propia, Tarea K2 punto 2): fallback a la semilla de la pista
    const SEMB = (v => v != null && v !== '' && Number.isFinite(+v) ? +v : (BR && +BR.seed) || 1)(o.semillaBordes ?? (BR ? BR.semilla_bordes : null));
    // TAREA K2 punto 2 · variantes de cuneta: 6 variantes (A_cortado y B_suave se dibujan con los
    // perfiles A y B ya existentes), variante dominante por punto/lado (VTT) y fracción de cada
    // variante dentro de su tipo base (VFR: ac = A_cortado dentro de A, bs = B_suave dentro de B).
    const VARN = ['A', 'A_cortado', 'B_honda', 'B_suave', 'C', 'D'], VTT = [[], []], VFR = [[], []];
    // ===== P0 CUNETAS · régimen de cordón por lado y cortes reales (reutilizable, sin casos especiales por pista) =====
    // Parámetros nuevos (conservadores), leídos de o.bordes para poder ajustarlos desde la configuración
    // existente sin tocar la app: sin_cordon_pct=0.28 (nunca > 0.40), transicion_sin_cordon_m=9 (5–15),
    // ancho_corte_m=4, transicion_corte_m=5 (3–8). o.cordonCuts === false desactiva TODO el régimen
    // y reproduce exactamente el código anterior (se usa en los tests de invariancia).
    const numP0 = (v, d, lo, hi) => { const x = +v; return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
    const COR = {
      on: o.cordonCuts !== false,
      pct: numP0((o.bordes || {}).sin_cordon_pct, 0.28, 0, 0.4),
      trans: numP0((o.bordes || {}).transicion_sin_cordon_m, 9, 5, 15),
      cutW: numP0((o.bordes || {}).ancho_corte_m, 4, 1, 20),
      cutTrans: numP0((o.bordes || {}).transicion_corte_m, 5, 3, 8),
    };
    // cuts[]: cortes reales disponibles en la geometría de entrada, { d, sd, w, tipo }.
    // ACC ya trae accesos OSM y procedurales (core.js:254–268). Además se consumen o.cuts,
    // o.tranqueras y o.alcantarillas SI llegan en routeArgs; hoy la app no los pasa: PENDING
    // documentado en OC_V3_V4_SIDE_PROFILES.md (no se inventan).
    const cuts = [];
    if (COR.on) {
      const addCut = (d, sd, w, tipo) => { if (!Number.isFinite(+d)) return;
        cuts.push({ d: +d, sd: sd === -1 || sd === 1 ? sd : 0, w: Math.max(1, +w || COR.cutW), tipo }); };
      for (const a of (o.accesses || [])) addCut(a.d, a.sd, a.w, 'acceso');
      for (const a of ACC) if (!a.osm) addCut(a.d, a.sd, a.w, 'acceso_procedural');
      for (const c of (o.cuts || [])) addCut(c.d, c.sd, c.w, c.tipo || 'corte');
      for (const c of (o.tranqueras || [])) addCut(c.d, c.sd, c.w, 'tranquera');
      for (const c of (o.alcantarillas || [])) addCut(c.d, c.sd, c.w, 'alcantarilla');
    }
    // factor de corte: 0 dentro del corte, smoothstep de 3–8 m hacia afuera (misma geometría física y visual).
    const cutFactor = (d, sd) => { let f = 1;
      for (const q of cuts) { if (q.sd !== 0 && q.sd !== sd) continue;
        const x = Math.abs(d - q.d) - q.w / 2;
        if (x <= 0) return 0;
        const t = Math.min(1, x / COR.cutTrans), s = t * t * (3 - 2 * t);
        if (s < f) f = s;
      } return f; };
    // sectores casi sin cordón de baja frecuencia: una serie por lado, derivada de las semillas
    // ya existentes (sd*91+11 / sd*97+13) y de BR.seed. Islas espaciadas ~220 m con transición suave.
    const NOC = [[], []], CF = [new Array(n).fill(1), new Array(n).fill(1)];
    if (BR && COR.on && COR.pct > 0) {
      const seedB = SEMB, base = total / Math.max(1, Math.round(total / 220));
      const nb = Math.max(1, Math.round(total / base)), len = base * COR.pct;
      [1, -1].forEach((sd, si) => {
        const arr = new Array(n).fill(1), sA = sd * 91 + 11, sB = sd * 97 + 13;
        for (let k = 0; k < nb; k++) {
          const center = (k + 0.15 + 0.5 * hsh(k * 4.3 + seedB * 0.17, sA) + 0.2 * hsh(k * 1.9 + seedB * 0.07, sB)) * base;
          // M8-C2 (rendimiento, mismo resultado): en un tramo abierto solo las estaciones a menos de len/2 + transición del centro (afuera f = 1: no cambia nada)
          let i0 = 0, i1 = n - 1; if (!closed) { const R = len / 2 + COR.trans + 1e-6; let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (dist[m] < center - R) a = m + 1; else b = m; } i0 = a; i1 = i0; while (i1 + 1 < n && dist[i1 + 1] <= center + R) i1++; if (i0 >= n) continue; }
          for (let i = i0; i <= i1; i++) {
            let x = Math.abs(dist[i] - center); if (closed) x = Math.min(x, total - x);
            const f = x <= len / 2 ? 0 : x >= len / 2 + COR.trans ? 1 : (t => t * t * (3 - 2 * t))((x - len / 2) / COR.trans);
            if (f < arr[i]) arr[i] = f;
          }
        }
        NOC[si] = arr;
      });
    }
    if (BR) {
      // ===== TAREA K2 punto 2 · VARIANTES ALEATORIAS DE CUNETA =====
      // o.bordes.variantes (config costados.variantes_cuneta): cada lado sortea por tramos de
      // tramo_min_m..tramo_max_m (20-150 m) una de 6 variantes con los pesos del bioma y la
      // semilla de bordes (misma semilla = mismo camino); la transición de cada límite se sortea
      // en transicion_m (5-15 m). A_cortado y B_suave SE DIBUJAN con los perfiles A y B existentes
      // (cresta cortada / profundidad y pared suaves): llegan a sideProf como fracción VFR, así que
      // los 4 tipos, la malla y las bandas visuales siguen siendo los mismos. Sin config de
      // variantes o sin pesos del bioma: sorteo anterior (probabilidad A/B/C/D, 50-300 m).
      const VC = BR.variantes || null;
      const pesosV = VC && VC.pesos ? (VC.pesos[VC.bioma || 'rio_grande'] || null) : null;
      const usarV = !!(VC && pesosV);
      const NOM = usarV ? VARN : TIPOS;
      // v18 (UI P1-5): variante de cuneta forzada desde la pantalla (todo el tramo, ambos lados)
      const forz = BR.forzar && (usarV ? VARN : TIPOS).includes(BR.forzar) ? BR.forzar : (BR.forzar && !usarV && TIPOS.includes(String(BR.forzar)[0]) ? String(BR.forzar)[0] : null);
      const pr = forz ? { [forz]: 1 } : usarV ? pesosV : (BR.probabilidad || { A: 0.35, B: 0.2, C: 0.2, D: 0.25 });
      const Lmin = usarV ? Math.max(5, +VC.tramo_min_m || 20) : (+BR.tramo_min_m || 50);
      const Lmax = usarV ? Math.max(Lmin, +VC.tramo_max_m || 150) : (+BR.tramo_max_m || 300);
      const TRf = +BR.transicion_m || 20;
      const TRr = usarV && Array.isArray(VC.transicion_m) && VC.transicion_m.length === 2 ? VC.transicion_m : null;
      const sdB = SEMB;
      const tot = NOM.reduce((a, t) => a + (+pr[t] || 0), 0) || 1;
      // PROC-04 (solo con o.semillaPatrones): el tipo de borde responde al lugar. Factores ESTIMADOS (sin medición; coherencia con las
      // fotos de Río Grande: cuneta honda B en desmonte 6896, pasto casi a nivel D / banquina C en terraplén, ripio suelto A del lado de
      // afuera de las curvas cerradas). desmonte/terraplén salen de OFL/OFR (terreno a 10 m sobre/bajo el plano) y SLL/SLR (pendiente
      // lateral); curva cerrada = |K| de 1/150 a 1/60 1/m, lado de afuera = sd·K < 0. Se mantiene el sorteo con la semilla de bordes.
      const pesoTerreno = (P0, NM, d, sd) => { const i = Math.max(0, Math.min(n - 1, Math.round(d / step))), of = sd > 0 ? OFL[i] : OFR[i], sl = sd > 0 ? SLL[i] : SLR[i];
        const c01 = x => Math.max(0, Math.min(1, x)), corte = c01(Math.max(of / 0.6, sl / 0.15)), terr = c01(Math.max(-of / 0.6, -sl / 0.15));
        const curva = c01((Math.abs(K[i]) - 1 / 150) / (1 / 60 - 1 / 150)), afuera = sd * K[i] < 0 ? 1 : 0, out = {};
        for (const t of NM) { const b = t[0], f = b === 'A' ? 1 + 0.6 * curva * afuera + 0.3 * corte : b === 'B' ? 1 + (t === 'B_suave' ? 0.4 : 0.8) * corte - 0.6 * terr
          : b === 'C' ? 1 + 0.4 * terr - 0.3 * corte : 1 + 0.8 * terr - 0.6 * corte; out[t] = (+P0[t] || 0) * Math.max(0.05, f); }
        return out; };
      [1, -1].forEach((sd, si) => { let d0 = 0, k = 0; const segs = [];
        while (d0 < total + Lmax) { const r1 = hsh(k * 3.1 + sdB * 0.37, sd * 91 + 11), r2 = hsh(k * 5.7 + sdB * 0.53, sd * 97 + 13); const L = Lmin + (Lmax - Lmin) * r1;
          const pw = PS && !forz ? pesoTerreno(pr, NOM, d0 + L / 2, sd) : pr, tw = PS && !forz ? NOM.reduce((a, t) => a + (+pw[t] || 0), 0) || 1 : tot;
          let acc = 0, ty = NOM[0]; for (const t of NOM) { acc += (+pw[t] || 0) / tw; if (r2 <= acc) { ty = t; break; } }
          const tr = TRr ? Math.max(2, Math.min(30, +TRr[0] + (+TRr[1] - +TRr[0]) * hsh(k * 7.3 + sdB * 0.21, sd * 89 + 5))) : TRf;
          segs.push({ d0, d1: d0 + L, ty, tr }); d0 += L; k++; }
        // test56 (Claude, Lucas: "elegir la forma de la cuneta por tramo"): el editor fija la variante en [d0,d1] por lado.
        if (typeof o.ditchTypeAt === 'function') { const out = []; for (const g of segs) { let a = g.d0, cur = o.ditchTypeAt(g.d0 + 0.01, sd) || g.ty;
            for (let x = g.d0 + 5; x < g.d1; x += 5) { const t = o.ditchTypeAt(x, sd) || g.ty; if (t !== cur) { out.push({ ...g, d0: a, d1: x, ty: cur }); a = x; cur = t; } }
            out.push({ ...g, d0: a, ty: cur }); } segs.length = 0; segs.push(...out); }
        const NOMX = [...new Set([...NOM, 'A', 'A_cortado', 'B', 'B_honda', 'B_suave', 'C', 'D'])];
        // M8-C2 (rendimiento, mismo resultado): d crece con i → el tramo y los límites cercanos se buscan con punteros (antes: todos los tramos por estación)
        let jp = 0, ka = 0; const trMax = segs.reduce((m, q) => Math.max(m, q.tr || TRf), TRf) / 2 + 1e-6;
        for (let i = 0; i < n; i++) { const d = dist[i], w = {}; for (const t of NOMX) w[t] = 0;
          while (jp < segs.length && !(d < segs[jp].d1)) jp++; let j = jp < segs.length ? jp : -1; if (j < 0) j = segs.length - 1; const g = segs[j];
          // F1: transición simétrica centrada en el límite (tr/2 a cada lado, tr del límite).
          // 0 → tramo anterior, 0,5 justo en el límite, 1 → tramo siguiente. El código anterior
          // daba 0,75/0,25 a cada lado del límite → salto de 0,5 en el peso y escalón en la malla.
          const ss = x => x * x * (3 - 2 * x);
          let cruce = -1, cerca = Infinity;
          while (ka + 1 < segs.length && segs[ka].d1 < d - trMax) ka++;
          for (let k = ka; k + 1 < segs.length && segs[k].d1 <= d + trMax; k++) { const trk = segs[k].tr || TRf, dd = Math.abs(d - segs[k].d1); if (dd <= trk / 2 && dd < cerca) { cerca = dd; cruce = k; } }
          if (cruce >= 0) { const trk = segs[cruce].tr || TRf, u = Math.max(0, Math.min(1, (d - (segs[cruce].d1 - trk / 2)) / trk)), s = ss(u);
            w[segs[cruce].ty] += 1 - s; w[segs[cruce + 1].ty] += s;
          } else w[g.ty] += 1;
          // pesos por tipo base (A_cortado entra en A; B_honda/B_suave en B). VFR guarda la
          // fracción de variante dentro de su tipo: gobierna la cresta cortada (A) y el fondo
          // suave (B) en sideProf, con la misma transición suave del sorteo (sin escalones).
          // Punto 3 (FIX): sin variantes el tipo B acumula en `w.B`, no en `w.B_honda`/`w.B_suave`.
          // Antes `wB.B = (w.B_honda||0)+(w.B_suave||0)` dejaba `wB.B=0` SIEMPRE sin variantes →
          // `pesos` no sumaban 1, `prof.B` nunca se agregaba (`act=[]`, `wsum=0`) y el perfil B salía
          // corrupto (escalón k4/k5 ~100 m, `profundidad` 111, `xe` inflado, h→0). Sumar `w.B`.
          const wB = { A: (w.A || 0) + (w.A_cortado || 0), B: (w.B || 0) + (w.B_honda || 0) + (w.B_suave || 0), C: w.C || 0, D: w.D || 0 };
          // UX M6: en los costados sin cuneta (C y D) la profundidad pedida a mano no llegaba al perfil. Proyectos nuevos: ahí pasan a B, con la transición de la sección
          let aB = false; { const q = o.relieve2 ? secOv(BTW[si].length, si ? -1 : 1) : null; if (q && q.ditch > 0.02 && wB.C + wB.D > 0) { aB = (wB.C + wB.D) * q.t + wB.B > 0.5; wB.B += (wB.C + wB.D) * q.t; wB.C *= 1 - q.t; wB.D *= 1 - q.t; } }
          VFR[si].push({ ac: wB.A > 0.001 ? (w.A_cortado || 0) / wB.A : 0, bs: wB.B > 0.001 ? (w.B_suave || 0) / wB.B : 0 });
          { const v = NOM.reduce((m, t) => w[t] > w[m] ? t : m, NOM[0]); VTT[si].push(aB && /^[CD]/.test(v) ? NOM.find(t => /^B/.test(t)) || v : v); }
          BTW[si].push(wB); BTT[si].push(TIPOS.reduce((m, t) => wB[t] > wB[m] ? t : m, 'A')); } });
      o.__bordesTipos = BTT;
      o.__bordesVariantes = VTT;
      { const ac = typeof accCut === 'function' ? accCut : () => 0;
        // F1: el factor CF baja SOLAMENTE el cordón/cresta (ckh). Multiplicar la profundidad de la
        // cuneta por CF hacía que el perfil cambiara de rama en el umbral 0,12 m: escalón de ~0,3 m
        // (S2, d≈138 m). Se mantiene una profundidad mínima continua mientras el tipo de borde esté activo.
        const floorD = mode !== 'none' ? 0.16 : 0;
        if (COR.on) for (let i = 0; i < n; i++) {
          const fL = (NOC[0][i] ?? 1) * cutFactor(dist[i], 1), fR = (NOC[1][i] ?? 1) * cutFactor(dist[i], -1);
          DLs[i] = Math.max(DLs[i], floorD * (1 - ac(i, 1)));
          DRs[i] = Math.max(DRs[i], floorD * (1 - ac(i, -1)));
          CF[0][i] = fL; CF[1][i] = fR;
        } else {
          DLs = DLs.map((v, i) => Math.max(v, floorD * (1 - ac(i, 1))));
          DRs = DRs.map((v, i) => Math.max(v, floorD * (1 - ac(i, -1))));
        } }
    }
    const TAL = o.tal || null, encOf = (i, sd) => { if (!TAL) { const ov = secOv(i, sd); return ov && ov.alto != null ? ov.alto * ov.t : 0; } const fp = TAL.fp ? TAL.fp(dist[i]) : 0, ef = (+TAL.encajonado_ripio_m || 0) + ((+TAL.encajonado_pedregoso_m || 0) - (+TAL.encajonado_ripio_m || 0)) * fp;
      const md = Math.max(-1.2, Math.min(1.5, sd > 0 ? OFL[i] : OFR[i])), u = Math.max(0, Math.min(1, +TAL.uso_modelo || 0)), vv = 0.6 + 0.8 * vn1(dist[i] / Math.max(10, +TAL.variacion_m || 90), sd * 83 + 5);
      const base = (ef * (1 - u) + md * u) * vv * (TAL.k ?? 1), ov = secOv(i, sd); // 06/12 fase B: alto de talud editable por tramo
      return ov && ov.alto != null ? base + (ov.alto - base) * ov.t : base; };
    let ENL = new Array(n).fill(0), ENR = new Array(n).fill(0);
    if (TAL || o.sectionAt) { ENL = smooth1D(ENL.map((_, i) => encOf(i, 1)), 6, closed); ENR = smooth1D(ENR.map((_, i) => encOf(i, -1)), 6, closed); }
    const C5 = o.cun5 || null;
    // ===== LAT-C T4 · talud natural, baja frecuencia (física + visual) =====
    // P = puntos [e, h] del perfil SIN las colas (el último es el pie del terreno: queda fijo, el terreno de afuera no cambia).
    // Todo es función de (d global, e, lado): la generación por sectores M5 da exactamente lo mismo que un proceso (sin costuras).
    // Región: desde el pie blando de la cara exterior (promedio de e pesado por cercanía al punto más bajo; con cordón, el de
    // afuera del cordón) y nunca antes de clear + 0,5 m. Envolvente sin(π·u): cero en el pie y en el terreno → sin escalones.
    // El fondo de la cuneta (mínimo del perfil, lo usa src/agua.js) no se toca y ningún punto baja por debajo de él + 2 cm.
    // o.taludNatural === false reproduce exactamente el perfil anterior.
    const TALF = o.taludFino !== false && !!o.sideVis; // LAT-C T4: relieve visual fino (banda + malla SIDEVIS_TALUD)
    const TALN = o.taludNatural !== false, TALP = { cresta: true, lomas: true, reparto: true, ...(o.taludNaturalPartes || {}) };
    // Devuelve eF (inicio de la cara del talud, m desde el borde): lo usan la banda visual y la malla fina para el relieve visual.
    // soloInicio: calcula eF sin tocar el perfil. eFdado: inicio ya suavizado a lo largo (2ª pasada, ver SPr): sin saltos entre estaciones
    // cuando cambia el tipo de borde (A/B/C/D) o el pie de la cara.
    const taludLF = (P, d, sd, clear, kCrd, soloInicio, cwCrd = 0, eFdado = null) => {
      const last = P.length - 1; if (last < 3) return null;
      let lo = Infinity, kLo = 1; for (let k = 1; k < last; k++) if (P[k][1] < lo) { lo = P[k][1]; kLo = k; }
      const pie = k0 => { let l2 = Infinity; for (let k = k0; k < last; k++) l2 = Math.min(l2, P[k][1]);
        let sw = 0, se = 0; for (let k = k0; k < last; k++) { const w = Math.exp(-(P[k][1] - l2) / 0.03); sw += w; se += w * P[k][0]; } return [sw > 0 ? se / sw : P[k0][0], l2]; };
      const [pA, lA] = pie(1), [pC, lC] = kCrd > 0 && kCrd < last && cwCrd > 0 ? pie(kCrd) : [pA, lA], lo2 = lA + (lC - lA) * cwCrd;
      const eF = eFdado != null ? Math.max((clear || 0) + 0.8, eFdado) : Math.max((clear || 0) + 0.8, pA + (pC - pA) * cwCrd), eL = P[last][0], WD = eL - eF;
      if (soloInicio || !(WD > 0.6)) return eF;
      const R = []; for (let k = 1; k < last; k++) if (P[k][0] > eF) R.push(k);
      if (!R.length) return eF;
      let hi = -Infinity, sMax = 0;
      for (const k of R) { hi = Math.max(hi, P[k][1]); sMax = Math.max(sMax, Math.abs(P[k][1] - P[k - 1][1]) / Math.max(1e-3, P[k][0] - P[k - 1][0])); }
      sMax = Math.max(sMax, Math.abs(P[last][1] - P[last - 1][1]) / Math.max(1e-3, P[last][0] - P[last - 1][0]));
      const Hf = Math.max(0, Math.max(hi, P[last][1]) - lo2), so = sOff;
      const P00 = P.map(q => [q[0], q[1]]);
      const sst = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
      // 1) redondeo de la cresta (0,15–0,65 de lo que sobresale del promedio de sus vecinos), pesado por cercanía a la cima: continuo
      const rr = 0.15 + 0.5 * vn1(d / 23 + 0.71, sd * 337 + 7 + so), H0 = P.map(q => q[1]);
      if (TALP.cresta) for (const k of R) { const w = Math.exp(-(hi - H0[k]) / 0.05), av = (H0[k - 1] + H0[k + 1]) / 2; P[k][1] -= rr * w * Math.max(0, H0[k] - av); }
      // 2) lomas y hondonadas suaves (±0,05–0,30 m según el alto de la cara; ondas de ~12–27 m a lo largo y 2,6–4 m a lo ancho).
      //    Cerca del fondo (< 0,20 m sobre él) se apagan: el fondo de la cuneta de esta estación y de las vecinas (el suavizado a lo
      //    largo promedia por índice) no cambia.
      const A = Math.min(0.30, 0.05 + 0.22 * Hf, 0.10 * WD) * sst(Hf / 0.25) * (0.55 + 0.45 * vn1(d / 47 + 0.13, sd * 347 + 3 + so));
      if (TALP.lomas && A > 1e-4) { const DH = P.map(() => 0);
        for (const k of R) { const e = P[k][0], u = (e - eF) / WD, env = Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
          const nz = 0.6 * vn2c(d / 12 + 0.31, e / 2.6, (sd > 0 ? 411 : 419) + so) + 0.4 * vn2c(d / 27 + 0.57, e / 4.1, (sd > 0 ? 421 : 431) + so);
          DH[k] = A * env * Math.max(-1, Math.min(1, (2 * nz - 1) * 1.4)) * sst((P[k][1] - lo - 0.05) / 0.15); }
        for (const k of R) P[k][1] += DH[k]; }
      // 3) reparto de la pendiente (ancho de la parte empinada): e' = eF + W·(u + a·u·(1−u)), extremos fijos. |a| ≤ 0,35 y se
      //    apaga de a poco si la cara ya es empinada (sMax 0,35 → 0,55): nunca la lleva cerca del tope de 38°.
      const a = 0.35 * (2 * vn1(d / 31 + 0.37, sd * 331 + 5 + so) - 1) * Math.max(0, Math.min(1, (0.55 - sMax) / 0.2));
      if (TALP.reparto && Math.abs(a) > 1e-4) for (const k of R) { const u = (P[k][0] - eF) / WD; P[k][0] = eF + WD * (u + a * u * (1 - u)); }
      // 4) tope: ningún tramo puede quedar más empinado que max(lo que ya tenía, 35°) → el limitador de 38° no se dispara y xe no cambia.
      //    Un solo factor por perfil (bisección: continuo en d) para todo lo anterior.
      const SM5 = Math.tan(35 * D2R_), okF = f => { for (let k = 1; k <= last; k++) {
          const ex0 = P00[k][0] - P00[k - 1][0], s0 = Math.abs(P00[k][1] - P00[k - 1][1]) / Math.max(1e-4, ex0);
          const e1 = P00[k][0] + (P[k][0] - P00[k][0]) * f, e0 = P00[k - 1][0] + (P[k - 1][0] - P00[k - 1][0]) * f;
          const h1 = P00[k][1] + (P[k][1] - P00[k][1]) * f, h0 = P00[k - 1][1] + (P[k - 1][1] - P00[k - 1][1]) * f;
          if (e1 - e0 < Math.min(ex0, 0.06) - 1e-6) return false; // nunca achica una cara por debajo de 6 cm de ancho (tests K2: ≥ 5 cm)
          if (Math.abs(h1 - h0) / Math.max(1e-4, e1 - e0) > Math.max(s0, SM5) + 1e-6) return false; } return true; };
      let fF = 1; if (!okF(1)) { let lo3 = 0, hi3 = 1; for (let it = 0; it < 14; it++) { const m3 = (lo3 + hi3) / 2; if (okF(m3)) lo3 = m3; else hi3 = m3; } fF = lo3; }
      if (fF < 1) for (let k = 1; k < last; k++) { P[k][0] = P00[k][0] + (P[k][0] - P00[k][0]) * fF; P[k][1] = P00[k][1] + (P[k][1] - P00[k][1]) * fF; }
      return eF;
    };
    // perfil transversal de cada costado (distancias desde el borde del ripio):
    // berma de piedras → cuneta en V con fondo → contratalud que sube (o baja) hasta el terreno real de ese lado
    const sideProf = (i, sd, force) => {
      const sl = sd > 0 ? SLL[i] : SLR[i], Dd = force === true ? Math.max(0.13, sd > 0 ? DLs[i] : DRs[i]) : force === false ? 0 : sd > 0 ? DLs[i] : DRs[i], hw = W[i] / 2, edge = surfH(i, sd * hw);
      const ov = secOv(i, sd), ot = ov ? ov.t : 0, mix = (a, b) => b == null ? a : a + (b - a) * ot;
      const slF = (dh, fill, cut) => mix(dh < 0 ? fill : cut, ov ? ov.talud : null); // talud (horizontal : vertical)
      const bare = o.bareAt ? o.bareAt(dist[i], sd) : 1, bw = mix(Math.max(0.25, Math.min(1.0, 0.35 * bare + 0.15)), ov ? ov.berm : null);
      const E = sd > 0 ? ENL[i] : ENR[i], tg0 = e => hs[i] + sl * (hw + e) - 0.05, tg = e => tg0(e) + E;
      const slT = (dh, fill, cut) => TAL ? slF(dh, +TAL.pendiente_terraplen_hv || fill, +TAL.pendiente_desmonte_hv || cut) : slF(dh, fill, cut);
      // factor de cordón de este lado (1 = normal, 0 = sin cordón / corte). El mismo valor rige
      // la malla física (physOnly) y la visual: ambas salen de estos mismos pts.
      const cf = BR ? (CF[sd > 0 ? 0 : 1][i] ?? 1) : 1;
      let pts, xe, clear, ckh = 0, pedB = null, isB = false, kCrd = -1, cwCrd = 0, eTr = 0, eTT = {}; // LAT-C: kCrd = cresta del cordón (A/C), el talud natural va afuera de él
      if (Dd > 0.02 && BR) {
        // v10 · perfil F con los MISMOS 10 puntos por tipo (A/B/C/D se mezclan vértice a vértice).
        // 0 borde · 1-2 franja de ripio/yuyos · 3 canal · 4 pie interior del cordón · 5 cara interior ·
        // 6-7 cresta redondeada (2 puntos juntos, sin arista viva) · 8 cara exterior · 9 pie exterior.
        // En B: 3-4 fondo de la cuneta · 5-6 pared con contratalud · 7 labio · 8-9 campo.
        // Así la banda texturizada (SIDEVIS/sb_*) y la malla física cubren el triángulo COMPLETO:
        // antes el corte 4→5→6 dejaba la cara de bajada y la cresta en la malla de pasto (corte marrón|verde).
        const d = dist[i], si = sd > 0 ? 0 : 1, w = BTW[si][i], sdB = SEMB * 0.1; isB = w.B > 0.5;
        // K2 punto 2: fracción de variante en este punto/lado (0 = tipo base puro) y parámetros
        // por variante (config costados.variantes_cuneta.variantes). Sin variantes: todo 0.
        const vf = (VFR[si] && VFR[si][i]) || { ac: 0, bs: 0 }, VVP = (BR.variantes && BR.variantes.variantes) || {};
        const R = (r, sc, k) => { const a = r && r.length ? r : [r || 0, r || 0]; return a[0] + (a[1] - a[0]) * vn1(d / sc + sdB, sd * 131 + k); };
        const U = e => e / 1.5, prof = {}, CD = PF0.cordon || {}, PB = PF0.B || {};
        // ss ya no se usa acá: las caras del cordón van rectas (ver mound); el redondeo es solo la cresta.
        // Cordón de motoniveladora: base 0,8–1,5 m, alto 0,25–0,5 m, crestasdobles muy juntas y caras con pendiente suave.
        // Tarea K2 punto 5 (montA�culo, pedido de Lucas 23:46): el cordA3n NO es un triA¡ngulo
        // que cae directo; es un montA�culo con transiciones suaves. Cresta redondeada
        // 0,15-0,35 m, pies cA3ncavos (curva tipo S al fondo de la cuneta y al pasto),
        // 16 puntos por cara con smoothstep cA�bico (pendiente 0 en el pie y en la cresta).
        // El limitador global de 38 grados corrige cualquier cara que quede empinada.
        const mound = (xI, b0, cb, alto, xEnd, jit, campo, sk, hMin = 0.15) => {
          // Tarea K2 punto 5 (monticulo, Lucas 23:46): cresta redondeada, pies concavos
          // (curva tipo S al fondo y al pasto) y quiebre maximo <= 15 grados por 0,25 m.
          // Cara = rampa TRIANGULAR de pendiente (sube linealmente de 0 en el pie al
          // pico en el centro de la cara y baja a 0 en la cresta/pasto): el quiebre es
          // uniforme y vale pico*0,25/(L/2). Si la cresta pedida no cabe con ese
          // tope, se recorta la altura (geometria manda: base 1,1-1,8 m admite
          // ~0,13-0,23 m de cresta con quiebre <= 15 grados).
          const xC = xI + (xEnd - xI) * 0.5 + jit; // centro de la cresta (arista viva corrida)
          // Tarea K2 punto 5 (fix cresta): las DOS caras deben cerrar en la MISMA cresta.
          // El cap de quiebre (<=15 grados/0,25 m) limita cuanto puede subir cada cara;
          // la cresta efectiva es el minimo entre la pedida y la que cada cara admite
          // (si no, la cara interior capada y la exterior sin capar dejaban un salto
          // de hasta 0,38 m justo en la cresta: medicion d=1962, 76,8 grados).
          // cap por G1 (pendiente pico <= 38 grados, criterio DURO de la espec): el
          // quiebre resultante (pico*0,25/(L/2)) queda en ~12-29 grados segun base;
          // cresta 0,15-0,35 y quiebre <=15 son geometricamente incompatibles en
          // base 1,1-1,8 (maqueta: 35,5 grados => quiebre ~27), se reporta el trade-off.
          const _capQ = L => Math.tan(38 * Math.PI / 180) * L / 2;
          // hMin (K2 punto 2): piso de cresta. 0,15 como en el punto 5; en A_cortado baja hasta
          // 0,03 para que la cresta cortada (0,03-0,10) no quede levantada por el piso.
          const top = Math.min(Math.max(b0, campo) + Math.max(hMin, Math.min(0.35, alto)),
                               b0 + _capQ(Math.max(1e-6, xC - xI)),
                               campo + _capQ(Math.max(1e-6, xEnd - xC)));
          const face = (x0, h0, x1, h1) => {
            const L = Math.max(1e-6, x1 - x0);
            let dh = h1 - h0;
            // tope de dh para quiebre <= 15 grados / 0,25 m con rampa triangular
            const picoMax = Math.tan(15 * Math.PI / 180) * (L / 2) / 0.25;
            const dhCap = picoMax * L / 2;
            dh = Math.sign(dh || 1) * Math.min(Math.abs(dh), dhCap);
            return u => { u = Math.max(0, Math.min(1, u)); const s = u <= 0.5 ? u * u : 0.5 - (1 - u) * (1 - u); return h0 + dh * 2 * s; };
          };
          const fIn = face(xI, b0, xC, top), fOut = face(xC, top, xEnd, campo);
          const NP = 16, out = [];
          for (let k = 0; k <= NP; k++) {
            const x = xI + (xEnd - xI) * (k / NP);
            out.push([x, x <= xC ? fIn((x - xI) / Math.max(1e-6, xC - xI)) : fOut((x - xC) / Math.max(1e-6, xEnd - xC))]);
          }
          return out;
        };

        if (w.A > 0.001) { const P = BR.A || {}, sw = R(P.franja_ripio_suelto_m || [0.8, 1.5], 37, 1), dr = R(P.caida_franja_m || [0.03, 0.08], 23, 2), cw = R(P.canal_ancho_m || [0.5, 1.0], 29, 3) * mix(1, ov && ov.wf != null ? Math.max(0.4, Math.min(3, ov.wf)) : null),
            ch = mix(R(P.canal_hondo_m || [0.08, 0.2], 19, 4), ov && ov.ditch != null ? Math.max(0.05, Math.min(1.2, ov.ditch)) : null), cb = Math.max(0.8, Math.min(1.8, R(P.cordon_base_m || [0.8, 1.5], 17, 5))), fu = R(P.campo_sobre_camino_m || [0, 0.3], 61, 6);
          // cordón irregular: alto 0,25–0,5 m medido con la funda (6970/6972), base 0,8–1,5 m,
          // cortes (partes bajas) y cresta redondeada quebrada cada pocos metros. La cuneta honda sigue siendo B.
          const cut = +P.cortes_cordon || 0.15, nzc = 0.55 * vn1(d / 4.3 + sdB, sd * 151 + 7) + 0.45 * vn1(d / 1.7 + sdB, sd * 157 + 8);
          // vn1 es ruido suavizado (smoothstep entre celdas): la cola baja es angosta y el umbral
          // directo (< cut) dejaba ~9% de la longitud con cortes en vez del 15% pedido
          // (percentiles medidos de vn1: p0,15 ≈ 0,21 con semillas 172..12345). Umbral recalibrado:
          // la fracción de longitud con cortes queda ≈ cut.
          const gCorte = Math.min(0.45, cut + 0.06), gap = vn1(d / 9 + sdB, sd * 163 + 9) < gCorte ? 0.2 : 1;
          const alto = Math.max(0.25, Math.min(0.5, R(P.cordon_alto_m || [0.25, 0.5], 11, 10) * (0.78 + 0.36 * nzc)));
          // K2 punto 2 · A_cortado: la cresta baja a 0,03-0,10 m (cordón bajo/roto); el canal, la
          // base y el campo quedan como en A. vf.ac (fracción del tramo) mezcla las dos crestas,
          // así que la transición A→A_cortado es el mismo límite suave del sorteo, sin escalón.
          // Ruido a ~8,5 m: la cresta cortada sigue quebrada, no una línea recta.
          ckh = Math.min(0.40, alto * 0.75 * gap * cf);
          if (vf.ac > 0.001) { const rc = VVP.A_cortado && VVP.A_cortado.cresta_m;
            ckh = ckh * (1 - vf.ac) + Math.max(0.015, R(rc || [0.03, 0.1], 8.5, 43)) * gap * cf * vf.ac; }
          bot = edge - dr - ch;
          const jit = (vn1(d / 1.6 + sdB, sd * 181 + 11) - 0.5) * 0.10; // arista viva: nunca una línea recta
          const xI = sw + cw; eTT.A = xI;
          const xO = Math.min(xI + 1.8, Math.max(xI + 0.8, xI + cb + (vn1(d / 2.3 + sdB, sd * 183 + 12) - 0.5) * 0.12));
          const campo = Math.max(bot - 0.04, Math.min(bot + 0.14 + Math.max(0, E) * 1.2 /* 06/12 fase B: el campo sube con el talud junto al cordón (antes tope +0,14 m) */, tg0(xO) + Math.max(0, E) * 1.2 + E * 0 + 0.2 * fu - 0.12));
          // v18 (Lucas 30/11): bajada calzada→canal más tendida; antes caía todo el canal en cw·0,25 (~40°).
          const dq = Math.max(0, edge - dr - bot);
          // 06/12 etapa 1 (regla U): el canal baja en parábola (fondo redondeado, sin arista) hasta el pie del cordón
          prof.A = [[0, edge], [sw * 0.5, edge - dr * 0.4], [sw, edge - dr], [sw + cw * 0.3, bot + dq * 0.36], [sw + cw * 0.6, bot + dq * 0.04],
            ...mound(xI, bot, cb, ckh, xO, jit, campo, 191, 0.15 - 0.12 * vf.ac)]; }
        if (w.B > 0.001) { const P = C5 || {}, VAR = Math.max(10, +P.variacion_m || 60), nv = vn1(d / VAR, sd * 29 + 7), up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2));
          // F1: rango revisado con escala (IMG_6896 + 6895/6897): de casi nada a 0,8 m donde el canal está encajonado.
          const dB0 = PB.profundidad_m ? PB.profundidad_m : [(+P.profundidad_min_m || 0.22), (+P.profundidad_min_m || 0.22) + (+P.profundidad_extra_m || 0.25)];
          // K2 punto 2 · B_honda/B_suave (foto 6896 / bajo de ripio del Parque Nacional):
          // B_honda = 0,15-0,55 m con COLA LARGA (nv^3 concentra la mayoría abajo: pocos tramos
          // > 0,40) y pared exterior de 25-40° desde la horizontal (cot 2,14-1,19: nunca vertical).
          // B_suave = 0,03-0,30 m, fondo redondeado (radio >= 0,3 m) y pared más tendida (~20-28°).
          // vf.bs mezcla B_suave dentro de la masa de B, con la transición suave del sorteo.
          const VB = VVP.B_honda || {}, VS = VVP.B_suave || {};
          const prH = Array.isArray(VB.profundidad_m) && VB.profundidad_m.length === 2 ? VB.profundidad_m : null;
          const prS = Array.isArray(VS.profundidad_m) && VS.profundidad_m.length === 2 ? VS.profundidad_m : null;
          const nvc = Math.max(0, Math.min(1, nv));
          let D = (dB0[0] + (dB0[1] - dB0[0]) * nv) * (1 - 0.25 * up);
          if (prH) { const dH = (prH[0] + (prH[1] - prH[0]) * Math.pow(nvc, 3)) * (1 - 0.25 * up);
            const dS = prS ? prS[0] + (prS[1] - prS[0]) * nvc : dH;
            D = dH * (1 - vf.bs) + dS * vf.bs; }
          if (ov && ov.ditch != null) D = mix(D, Math.max(0.05, Math.min(1.5, ov.ditch))); // 06/12 etapa 1: profundidad editable (sección por tramo)
          const wsc = (0.85 + 0.3 * vn1(d / 17, sd * 43 + 5)) * mix(1, ov && ov.wf != null ? Math.max(0.4, Math.min(3, ov.wf)) : null); // ancho editable
          const r0 = (+P.redondeo_borde_m || 0.35) * wsc, hvI = (+P.talud_interior_hv || 5) * wsc;
          const rF = +VS.radio_fondo_m || 0;
          let fondo = (+P.fondo_m || 0.4) * (0.7 + 0.6 * vn1(d / 11, sd * 37 + 1)) * wsc;
          if (rF > 0 && vf.bs > 0.001) fondo = fondo * (1 - vf.bs) + Math.max(fondo, rF) * vf.bs; // B_suave: fondo >= radio pedido
          const bot = edge - D, top = tg0(Math.max(r0 + 0.5, D * hvI) + fondo + 0.5) + E;
          // v10: contratalud de 0,8–1,5 H:V (antes casi vertical). El fondo queda con pendiente suave entre k3 y k4.
          // K2: con variantes, la pared de B_honda se sortea en 25-40° (cotangente: nunca vertical)
          // y la de B_suave más tendida todavía; sin variantes queda en 0,8-1,5 H:V como antes.
          const cot = g => 1 / Math.tan(Math.max(5, Math.min(80, +g || 30)) * D2R_);
          let hvE;
          if (Array.isArray(VB.pared_exterior_deg) && VB.pared_exterior_deg.length === 2) {
            const gLo = Math.min(+VB.pared_exterior_deg[0], +VB.pared_exterior_deg[1]), gHi = Math.max(+VB.pared_exterior_deg[0], +VB.pared_exterior_deg[1]);
            const hvH = R([cot(gHi), cot(gLo)], 23, 41), hvS = R([cot(28), cot(20)], 23, 42);
            hvE = Math.max(cot(gHi), Math.min(cot(gLo), hvH * (1 - vf.bs) + hvS * vf.bs));
          } else hvE = Math.max(0.8, Math.min(1.5, R(PB.contratalud_hv || [0.8, 1.5], 23, 41)));
          if (ov && ov.talud != null) hvE = mix(hvE, ov.talud);
          hvE = Math.max(1.7, hvE); /* test186 (Lucas: 'curvatura no marcada, como la foto'): pared más tendida */ // 06/12 etapa 1 (regla U): la pared nunca pasa de 45° -> nunca zanja vertical
          // Punto 3 (paredes verticales): la altura de la pared es SIGNED. En un terraplén el nivel del
          // campo queda por DEBAJO del fondo de la cuneta; antes `max(0, top-bot)` daba 0 y el ancho se
          // quedaba en 0,18 m: la caída de ~1 m se hacía en 6 cm (87° medido en la malla exportada, d≈200-240).
          // Con |top-bot| el ancho se reparte a la pendiente pedida (hvE) y la interpolación baja en vez de subir.
          const wallH = top - bot;
          const wallW = Math.max(0.18, Math.abs(wallH) * hvE);
          const eI = Math.max(r0 + 0.5, (edge - bot) * hvI), e4 = eI + fondo; eTT.B = eI;
          const lip = wallH < 0 ? 0 : (+P.voladizo_pasto_m || 0.06) * (0.4 + 0.8 * vn1(d / 5, sd * 61 + 4));
          const x5 = e4 + wallW * 0.3, x6 = e4 + wallW * 0.68, x7 = e4 + wallW, x8 = x7 + Math.max(0.12, lip * 1.5 + 0.1), x9 = x8 + 0.9;
          ckh = Math.max(0, wallH) * cf; // pared exterior del tipo B: mismo criterio de cresta que el cordón
          // v10: altura LINEAL en el contratalud. Un smoothstep aquí metía un tramo central
          // con pendiente ~1,7 (H:V 0,6) aunque el promedio fuera 0,8–1,5; el muro seguía
          // vertical en la vista de frente. Interpolación lineal = contratalud real en todo el tramo.
          // K2: en B_suave las dos esquinas del fondo se redondean (k2 baja antes, k3/k5 suben un poco).
          // 06/12 (Lucas: "cunetas redondeadas", foto de referencia): sección en U. Fondo redondeado (parábola) entre el
          // borde de la calzada y la cresta, sin aristas en el fondo ni al pie de la pared. Mismos 10 puntos (S/B/W).
          const xL = r0, hL = edge - Math.min(0.04, D * 0.15), xc = (eI + e4) / 2, hTop = top + Math.max(0, (vn1(d / 4.3 + sdB, sd * 217 + 7) - 0.55)) * 0.35;
          const UL = t => [xL + (xc - xL) * t, bot + (hL - bot) * Math.pow(1 - t, 2)], UR = t => [xc + (x7 - xc) * t, bot + (hTop - bot) * Math.pow(t, 2) + (t > 0.3 && t < 0.95 ? (vn1(d / 3.1 + sdB, sd * 211 + 3) - 0.5) * 0.06 * wallH : 0)];
          if (o.relieve2 && ov && ov.ditch > 0.02 && w.B > 0.5) pedB = { D, xc, x7 }; // UX M6: la hondura pedida a mano, para reponerla después de los suavizados
          prof.B = [[0, edge], [xL, hL], UL(0.5), UL(0.85), [xc, bot], UR(0.35), UR(0.7), [x7, hTop], [x8, hTop + lip], [x9, tg0(x9) + E]]; }
        if (w.C > 0.001) { const P = BR.C || {}, yw = R(P.yuyos_borde_m || [0.2, 0.4], 13, 21), bq = R(P.banquina_m || [2, 3], 41, 22), dr = R(P.caida_banquina_m || [0.02, 0.08], 31, 23),
            cb = Math.max(0.8, Math.min(1.5, R(P.cordon_base_m || [1, 1.6], 19, 24))), nzc = 0.6 * vn1(d / 5.1 + sdB, sd * 171 + 1) + 0.4 * vn1(d / 1.9 + sdB, sd * 173 + 2);
          // mismo triángulo que A, más bajo y a menudo viejo/con pasto (6975/6983/7032)
          ckh = Math.max(0.12, Math.min(0.35, R(P.cordon_alto_m || [0.15, 0.4], 13, 25) * (0.62 + 0.62 * nzc))) * cf;
          const jit = (vn1(d / 1.8 + sdB, sd * 185 + 13) - 0.5) * 0.09;
          const b0 = edge - dr, xI = yw + bq; eTT.C = xI; // LAT-C: la banquina de C es transitable hasta el pie del cordón
          const xO = Math.min(xI + 1.5, Math.max(xI + 0.8, xI + cb + (vn1(d / 2.6 + sdB, sd * 187 + 14) - 0.5) * 0.11));
          const campo = Math.max(b0 - 0.04, Math.min(b0 + 0.14 + Math.max(0, E) * 1.2, tg0(xO) + Math.max(0, E) * 1.2 - 0.06));
          prof.C = [[0, edge], [yw * 0.5, edge + 0.01], [yw, edge - dr * 0.5], [yw + bq * 0.5, b0],
            ...mound(xI, b0 + 0.01, cb, ckh, xO, jit, campo, 193)]; }
        if (w.D > 0.001) { const P = BR.D || {}, pw = R(P.franja_piedras_m || [0.3, 0.7], 11, 31), dr = R(P.caida_m || [0, 0.04], 17, 32), su = R(P.pasto_sube_m || [0, 0.25], 47, 33);
          // lomitas a los dos lados (6871 / 6873): en algunos tramos el terreno sube a los dos costados
          const lom = vn1(d / 140 + sdB, 191) > 1 - (+P.lomitas_a_los_dos_lados || 0.3) ? R(P.lomita_alto_m || [0.4, 1.2], 90, 34) * Math.min(1, (vn1(d / 140 + sdB, 191) - (1 - (+P.lomitas_a_los_dos_lados || 0.3))) * 6) : 0;
          eTT.D = pw + 1.5; ckh = lom * cf; // LAT-C: en D el pasto al nivel junto a las piedras es transitable (1,5 m); tipo D: sólo las lomitas sobresalen; el resto queda casi al nivel
          const g = e => tg0(e) + E + su * Math.min(1, e / 3) + lom * Math.min(1, Math.max(0, (e - 1) / 6));
          prof.D = [[0, edge], [pw * 0.5, edge - dr * 0.5], [pw, edge - dr], [pw + 0.3, Math.max(edge - dr, g(pw + 0.3)) ], [pw + 0.8, g(pw + 0.8)], [pw + 1.5, g(pw + 1.5)], [pw + 2.3, g(pw + 2.3)], [pw + 3.3, g(pw + 3.3)], [pw + 4.8, g(pw + 4.8)], [pw + 6.5, g(pw + 6.5)]]; }
        // Tarea K2 punto 5: si un SOLO tipo manda en este tramo, su perfil denso (monticulo
        // de 16-20 puntos) se usa tal cual; en mezclas reales se re-muestrea a las 10 zonas
        // de la Etapa 6 para que las zonas de A/B/C/D sigan comparables (como antes).
        const act = ['A', 'B', 'C', 'D'].filter(t => prof[t] && w[t] > 0.001);
        { let ws = 0, es = 0; for (const t of act) if (eTT[t] != null) { ws += w[t]; es += w[t] * eTT[t]; } eTr = ws > 0 ? es / ws : 0; }
        if (act.length === 1) {
          pts = prof[act[0]].map(q => q.slice(0, 2));
          for (let k = 1; k < pts.length; k++) if (pts[k][0] < pts[k - 1][0] + 0.05) pts[k][0] = pts[k - 1][0] + 0.05;
        } else {
          pts = []; let wsum = 0; for (const t of act) wsum += w[t];
          for (let k = 0; k < 10; k++) { let e = 0, h = 0; for (const t of act) { const P0 = prof[t], q = P0[Math.min(P0.length - 1, Math.round(k / 9 * (P0.length - 1)))]; e += q[0] * w[t] / wsum; h += q[1] * w[t] / wsum; } pts.push(k === 0 ? [0, edge, U(0)] : k <= 5 ? [e, h, U(e)] : [e, h]); }
          for (let k = 1; k < 10; k++) if (pts[k][0] < pts[k - 1][0] + 0.05) pts[k][0] = pts[k - 1][0] + 0.05;
          pts[9][1] = pts[9][1] * 0.7 + tg(pts[9][0]) * 0.3;
        }
        // 06/12 fase B (Lucas, 1ª imagen): después del cordón/cuneta el terreno sube al nivel del talud en ~1 m
        // (antes subía recién 4–5 m más afuera, rampa casi plana). Siempre 2 puntos más: mismas columnas en todo el tramo.
        { const L0 = pts[pts.length - 1], up = Math.max(0, tg(L0[0] + 1) - L0[1]), x2 = L0[0] + Math.max(0.5, Math.min(2.2, 1.15 * up + 0.3)), y2 = Math.max(L0[1], tg(x2));
          pts.push([L0[0] + (x2 - L0[0]) * 0.45, L0[1] + (y2 - L0[1]) * 0.55], [x2, y2]); }
        // test178 (Lucas: "curva redondeada, sin cantos a la vista", foto modelo): en cunetas sin cordón (B/D) se suaviza
        // la sección (2 pasadas 1-2-1 sobre las alturas, sin tocar el borde de la calzada ni el último punto): sin aristas.
        { // test187 (Lucas: "todas deberían tener suavizado, editable"): general (o.suavizado, 0–1) y por tramo (sección: suav); el cordón (A/C) la mitad
          const S0 = Math.max(0, Math.min(1, o.suavizado ?? 0.6)), SV = ov && ov.suav != null ? S0 + (ov.suav - S0) * ot : S0, NP = Math.round(SV * 18 * (w.A + w.C > 0.5 ? 0.5 : 1)); /* test216 (Lucas: corte en V, debe ser U suave) */
          const CRD = w.A + w.C > 0.5, kC = CRD ? pts.reduce((b, q, k) => k >= 2 && q[1] > pts[b][1] ? k : b, 2) : -1, hC = kC >= 0 ? pts[kC][1] : 0; // el cordón conserva su cresta
          for (let it = 0; it < NP; it++) { const H0 = pts.map(q => q[1]);
          for (let k = 2; k < pts.length - 1; k++) pts[k][1] = 0.25 * H0[k - 1] + 0.5 * H0[k] + 0.25 * H0[k + 1]; }
          if (kC >= 0) pts[kC][1] = hC;
          // LAT-C: cresta del CORDÓN = el punto más alto antes de los 2 puntos de subida al talud (kC puede caer en el talud si el campo
          // queda más alto que el cordón): el talud natural empieza afuera de esta cresta.
          // Peso continuo del cordón (w.A + w.C): el inicio del talud pasa de a poco de «después del canal» a «después del cordón».
          kCrd = 2; for (let k = 3; k <= pts.length - 3; k++) if (pts[k][1] > pts[kCrd][1]) kCrd = k;
          { const x = Math.max(0, Math.min(1, ((w.A || 0) + (w.C || 0) - 0.35) / 0.3)); cwCrd = x * x * (3 - 2 * x); } }
        xe = pts[pts.length - 1][0]; clear = pts[3][0];
      } else
      if (Dd > 0.02 && C5) {
        // Etapa 5 · cuneta de la foto IMG_6896 (ESTIMADO_DE_FOTOS): ASIMÉTRICA. Desde el borde, talud interior largo y suave cubierto
        // de ripio (empieza redondeado, como un peralte) → fondo angosto casi plano de tierra fina → talud exterior empinado de tierra
        // con terrones hasta el nivel del pasto (que a veces sobresale). Sin bordo. Si el campo queda más alto (encajonado) la pared
        // es más alta; si queda más bajo, la cuneta se achica y se redondea hasta casi desaparecer.
        const d = dist[i], up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2)), VAR = Math.max(10, +C5.variacion_m || 60), nv = vn1(d / VAR, sd * 29 + 7);
        let D = ((+C5.profundidad_min_m || 0.22) + (+C5.profundidad_extra_m || 0.25) * nv) * (1 - 0.4 * up);
        D = mix(D, ov && ov.ditch > 0.02 ? ov.ditch : null);
        const wsc = mix(0.85 + 0.3 * vn1(d / 17, sd * 43 + 5), ov ? ov.wf : null);
        const r0 = (+C5.redondeo_borde_m || 0.35) * wsc, hvI = (+C5.talud_interior_hv || 5) * wsc, fondo = (+C5.fondo_m || 0.4) * (0.7 + 0.6 * vn1(d / 11, sd * 37 + 1)) * wsc;
        // pared de afuera: más vertical donde la cuneta es honda (nv alto), más tendida y redondeada donde es baja
        let hvE = (+C5.talud_exterior_hv || 0.8) * (1.6 - 1.1 * nv) * (0.9 + 0.2 * vn1(d / 7, sd * 53 + 2));
        let bot = edge - D; const top = tg0(Math.max(r0 + 0.5, D * hvI) + fondo + 0.5) + E;   // nivel del campo (con el encajonado / terraplén)
        if (top - bot < 0.12) { bot = Math.min(bot, top - 0.06); hvE = Math.max(hvE, 2.2); } // campo bajo: la cuneta queda al pie, chata y redondeada
        const eI = Math.max(r0 + 0.5, (edge - bot) * hvI), e1 = r0, e2 = eI * 0.7, e3 = eI, e4 = e3 + fondo;
        const wallH = Math.max(0.05, Math.abs(top - bot)), e5 = e4 + Math.max(0.12, wallH * hvE), lip = top < bot ? 0 : (+C5.voladizo_pasto_m || 0.06) * (0.4 + 0.8 * vn1(d / 5, sd * 61 + 4));
        const U = e => e / 1.5; // Etapa 5: misma escala a lo ancho y a lo largo (1,5 m por repetición): sin estirar
        pts = [[0, edge, U(0)], [e1, edge - Math.min(0.04, D * 0.15), U(e1)], [e2, edge - (edge - bot) * 0.72, U(e2)], [e3, bot + 0.015, U(e3)], [e4, bot, U(e4)], [e5, top, U(e5)],
          [e5 + 0.12, top + lip, U(e5 + 0.12)], [e5 + 0.6, tg0(e5 + 0.6) + E], [e5 + 1.4, tg0(e5 + 1.4) + E], [e5 + 2.4, tg0(e5 + 2.4) + E]];
        xe = e5 + 2.4; clear = e3;
      } else if (Dd > 0.02) {
        // cuneta orgánica, distinta a cada lado: se adapta al monte de ese costado.
        // · ladera que sube (sl > 0): casi no se cava; el fondo queda apenas bajo el borde y la pared de atrás sube con el terreno
        // · terreno que baja: cuneta baja, con la tierra sacada formando un bordo irregular
        // · la profundidad, el ancho y la posición del fondo cambian a lo largo (ruido en tres escalas, semilla propia de cada lado),
        //   así el fondo se corre en diagonal como si lo hubiera ido labrando el agua
        const d = dist[i], open = (1 - FOR[i]) * Math.min(1, WETP[i] * 1.6), wf = (0.85 + 0.35 * vn1(d / 45, sd * 7)) * (1 + 0.6 * open);
        const up = Math.max(0, Math.min(1, (sl - 0.03) / 0.2)), down = Math.max(0, Math.min(1, -sl / 0.15));
        const nz = 0.5 + 0.3 * vn1(d / 17, sd * 29 + 7) + 0.25 * vn1(d / 5.5, sd * 31 + 9) + 0.15 * vn1(d / 2.3, sd * 47 + 2);
        const D = mix(Math.max(0.05, Dd * nz * (1 - 0.8 * up) * (1 - 0.4 * down)), ov && ov.ditch > 0.02 ? ov.ditch * (0.94 + 0.12 * vn1(d / 9, sd * 71 + 3)) : null);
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
        // Punto 3: mismo número de columnas que la familia de cuneta (10 + 2 colas). Antes eran 6
        // (8 con colas): en un tramo DITCH una fila plana dejaba `outer` vacío y la cinta siguiente
        // generaba vértices NaN (medido: 509GRASS/514GRASS, 6 no finitos). Además permite suavizar
        // longitudinalmente la transición cuneta/banquina.
        const P0 = [[0, edge], [bw, b0], L(0.33), L(0.66), L(0.85), [xe, top]];
        const sl2 = []; let tot2 = 0;
        for (let k = 1; k < P0.length; k++) { const L2 = Math.hypot(P0[k][0] - P0[k - 1][0], P0[k][1] - P0[k - 1][1]); sl2.push(L2); tot2 += L2; }
        pts = []; let acc2 = 0, seg2 = 0, rem2 = sl2[0] || 1;
        for (let k = 0; k < 10; k++) {
          const tgt = tot2 * k / 9;
          while (seg2 < P0.length - 2 && tgt > acc2 + rem2) { acc2 += rem2; seg2++; rem2 = sl2[seg2] || 1e-6; }
          const u = Math.max(0, Math.min(1, (tgt - acc2) / Math.max(1e-6, rem2)));
          pts.push([P0[seg2][0] + (P0[seg2 + 1][0] - P0[seg2][0]) * u, P0[seg2][1] + (P0[seg2 + 1][1] - P0[seg2][1]) * u]);
        }
        clear = bw + 0.3;
      }
      // 06/12 fase E (Lucas: microrrelieve en 3 escalas, sin ruido uniforme): solo DESPUÉS de la cuneta (x > clear + 0,8 m),
      // creciendo con la distancia al borde; macro (~30 m a lo largo), medio (~5 m, ondulación/erosión), micro (~1,2 m).
      if (pts && pts.length > 4) { const d0 = dist[i], cx = (clear || 0) + 0.8, oE = secOv(i, sd), MR = (o.microRelieve ?? 1) * (oE && oE.eros != null ? 1 + (oE.eros - 1) * oE.t : 1);
        if (MR > 0) for (let k = 1; k < pts.length - 1; k++) { const e = pts[k][0]; if (e <= cx) continue; const g = Math.min(1, (e - cx) / 2.5);
          const z = 0.16 * (vn1(d0 / 30 + e * 0.05, sd * 301 + 1) - 0.5) + 0.07 * (vn1(d0 / 5 + e * 0.3, sd * 303 + 2) - 0.5) + 0.025 * (vn1(d0 / 1.2 + e * 0.9, sd * 307 + 3) - 0.5);
          pts[k][1] += z * g * MR; } }
      // Claude 1/12 (Lucas: "más redondeados los cortes, todo más smooth"): suavizado de alturas del perfil (x fijo,
      // misma cantidad de puntos, extremos fijos): redondea quiebres borde→banquina→cuneta→talud→campo.
      { const SM = 0.45; for (let it = 0; it < 3; it++) { const H = pts.map(p => p[1]);
          for (let k = 1; k < pts.length - 1; k++) { const dx0 = Math.max(0.01, pts[k][0] - pts[k - 1][0]), dx1 = Math.max(0.01, pts[k + 1][0] - pts[k][0]);
            if (H[k] >= H[k - 1] && H[k] >= H[k + 1] && !isB) continue; // crestas del cordón A/C quedan; 06/12 fase B: la cresta del talud de B se redondea
            pts[k][1] = H[k] * (1 - SM) + ((H[k - 1] * dx1 + H[k + 1] * dx0) / (dx0 + dx1)) * SM; } } }
      // solapa sobre el plano del terreno (una celda de la grilla) y faldón que se mete debajo: sin rajas ni pozos en la unión
      // Punto 3: limitador de pendiente (CUNETA_ESPEC_v1 G1/G2) para TODOS los perfiles: si un tramo
      // supera 38 grados, se ensancha (corre hacia afuera los puntos siguientes) en vez de bajar alturas.
      // Antes se salteaba en B (contratalud 0,8-1,5 H:V ≈ 34-51°): esa pared podía quedar sobre 40° y,
      // con el campo por debajo del fondo (terraplén), se comprimía a 87° (medido en test01, d≈200-240).
      // UX M6 (proyectos nuevos): los suavizados del perfil se comían la profundidad pedida a mano (0,9 m quedaba en 0,2). Se repone lo que falta con
      // una curva suave (0 en el borde de la calzada y en lo alto de la pared, máximo en el fondo): sigue siendo una U y queda lo pedido.
      if (pedB) { let kb = 1; for (let k = 2; k < pts.length - 2; k++) if (Math.abs(pts[k][0] - pedB.xc) < Math.abs(pts[kb][0] - pedB.xc)) kb = k;
        const xb = pts[kb][0], xf = Math.max(pedB.x7, xb + 0.6), falta = (pedB.D - (edge - pts[kb][1])) * ot; if (falta > 0) for (let k = 1; k < pts.length - 1; k++) { const x = pts[k][0], u = x <= xb ? x / xb : 1 - (x - xb) / (xf - xb); if (u > 0) pts[k][1] -= falta * u * u * (3 - 2 * u); } }
      { const LIM = Math.tan(38 * D2R_);
        for (let pass = 0; pass < 3; pass++) { let moved = false;
          for (let k = 1; k < pts.length; k++) { const dx = pts[k][0] - pts[k - 1][0], need = Math.abs(pts[k][1] - pts[k - 1][1]) / LIM;
            if (dx < need - 1e-4) { const sh = need - dx; for (let j = k; j < pts.length; j++) pts[j][0] += sh; moved = true; } }
          if (!moved) break; } // 2da pasada cierra quiebres que deja el desplazamiento de la 1ra
        xe = pts[pts.length - 1][0]; }
      // LAT-C T4 (16/12/2026): talud natural de BAJA frecuencia (física + visual), después del suavizado transversal y del limitador de
      // 38°: reparto de la pendiente en la cara (más cóncava / más convexa), redondeo variable de la cresta y lomas / hondonadas suaves.
      // Solo afuera de la cuneta y del cordón (nunca en calzada, franja ni canal), con ruido en d GLOBAL. No mueve el último punto (xe).
      const talQ = (TALN || TALF) && pts && pts.length > 4 ? { clear: Math.max(clear || 0, eTr - 0.5), kCrd, cwCrd } : null; // se aplica en la 2ª pasada (SPr)
      const F = (o.terrRes || 4) * 1.1;
      const Rr = (o.terrRes || 4) * 0.95; pts.push([xe + F, tg(xe + F) + 0.02], [xe + F + Rr, tg(xe + F + Rr) - 0.12]);
      return { pts, xe: xe + F, clear, Dd, sl, E, ckh, ...(talQ ? { talQ } : {}) };
    };
    yield 'perfil';
    // M8-C3 (20/12/2026): memoria del perfil lateral por estación entre cuentas del editor (solo arquitectura 2 con o.cache; nunca en
    // la arquitectura 1 ni en la generación por sector de M5). sideProf(i, sd) es una función pura de lo que la estación i tiene en los
    // arreglos de abajo, de o.sectionAt / o.bareAt en (dist[i], sd) y de opciones globales (firma `ver`). Si la clave de 64 bits de esas
    // entradas es la misma que en la cuenta anterior, se usa una COPIA del resultado anterior (mismo valor); si no, se calcula. Lo mismo
    // para la 2ª pasada del talud (depende además de eS, el inicio suavizado de la cara). Era ~40 % de una edición y ~25 % de lo asignado.
    const SPM = A2 && o.cache && !o.ventana && o.perfilMemo !== false ? (() => { const H = arq2Hash(), g = {};
      for (const k of Object.keys(o).sort()) { const v = o[k]; if (v == null || typeof v === 'function' || ARQ2_SIN_FIRMA.has(k)) continue; g[k] = v instanceof Set ? [...v].sort() : v; }
      H.ini(); H.s(JSON.stringify(g)); H.n(sOff); H.n(closed ? 1 : 0); H.s(Object.keys(o).filter(k => typeof o[k] === 'function' && !ARQ2_FN_LOCAL.has(k)).sort().join(','));
      const ver = H.fin().join('.'); // sin reliefVer/bandClassVer: el perfil lateral no lee el relieve ni la máscara (y cambian con las rodadas)
      let M = o.cache.perfilSP; if (!M || M.ver !== ver || M.n !== n) M = o.cache.perfilSP = { ver, n, E: [new Array(n).fill(null), new Array(n).fill(null)] };
      M.usadas = 0; M.hechas = 0; return { M, H, k: new Uint32Array(2), IG: [new Uint8Array(n), new Uint8Array(n)] }; })() : null;
    const spClon = p => { const c = { ...p, pts: p.pts.map(q => q.slice()) }; if (p.talQ) c.talQ = { ...p.talQ }; return c; };
    const spMemo = (i, sd) => { const si = sd > 0 ? 0 : 1, H = SPM.H; H.ini(); H.n(dist[i]); H.n(sd > 0 ? SLL[i] : SLR[i]); H.n(sd > 0 ? DLs[i] : DRs[i]); H.n(W[i]); H.n(hs[i]);
      H.n(CROWN[i]); H.n(SL[i]); H.n(sd > 0 ? ENL[i] : ENR[i]); H.n(CF[si][i] ?? 1); H.n(FOR[i]); H.n(WETP[i]); H.n(K[i]); H.any(BTW[si][i]); H.any(VFR[si] ? VFR[si][i] : null);
      H.any(o.sectionAt ? o.sectionAt(dist[i], sd) : null); H.n(o.bareAt ? o.bareAt(dist[i], sd) : 1); const k = H.fin(SPM.k), E = SPM.M.E[si], e = E[i];
      if (e && e.k0 === k[0] && e.k1 === k[1]) { SPM.M.usadas++; SPM.IG[si][i] = 1; if (o.perfilVerificar) { const f = sideProf(i, sd); if (JSON.stringify(f) !== JSON.stringify(e.pre)) SPM.M.malas = (SPM.M.malas || 0) + 1; } return e.pre; }
      const p = sideProf(i, sd); E[i] = { k0: k[0], k1: k[1], pre: spClon(p), sin: undefined, eS: undefined, post: null, sp: null }; SPM.M.hechas++; return p; };
    const SPr = []; for (let i = 0; i < n; i++) { SPr.push(SPM ? [spMemo(i, 1), spMemo(i, -1)] : [sideProf(i, 1), sideProf(i, -1)]); if ((i & 63) === 63) yield 'perfil'; }
    // LAT-C T4 · 2ª pasada: inicio de la cara del talud por estación (sin las 2 colas), suavizado a lo largo (±10 m) y recién ahí el talud
    // natural de baja frecuencia. Todo sale del perfil completo (cada proceso M5 lo calcula entero): idéntico por sectores.
    // M8-C3: con la memoria (SPM), SPr[i][si] puede ser el objeto guardado (e.pre): nunca se modifica; se copia antes de tocarlo (abajo)
    const spE = SPM ? (si, i) => { const e = SPM.M.E[si][i]; return e && (SPr[i][si] === e.pre || SPr[i][si] === e.post) ? e : null; } : () => null;
    const sinDe = (p, si, sd, i) => { const e = spE(si, i); if (e && e.sin !== undefined) return e.sin; const v = p.talQ ? taludLF(p.pts.slice(0, -2), dist[0], sd, p.talQ.clear, p.talQ.kCrd, true, p.talQ.cwCrd) : null;
      if (SPM) SPM.M.E[si][i].sin = v; return v; };
    if (TALN || TALF) for (const si of [0, 1]) { const sd = si === 0 ? 1 : -1, sin = SPr.map((p, i) => sinDe(p[si], si, sd, i));
      const okI = sin.map(v => v != null), base = sin.map((v, i) => v != null ? v : 0), wgt = smooth1D(okI.map(v => v ? 1 : 0), 5, closed), sm = smooth1D(base, 5, closed);
      for (let i = 0; i < n; i++) { let p = SPr[i][si]; const q = p.talQ; if (!q) continue; const eS = wgt[i] > 1e-6 ? Math.max(sin[i] - 0.6, sm[i] / wgt[i]) : sin[i];
        const e = spE(si, i); if (e && e.post && Object.is(e.eS, eS)) { SPr[i][si] = e.post; continue; } if (SPM) SPM.IG[si][i] = 0; if (e) SPr[i][si] = p = spClon(p);
        delete p.talQ; p.eTal = taludLF(p.pts.slice(0, -2), dist[i], sd, q.clear, q.kCrd, !TALN, q.cwCrd, eS);
        if (SPM) { const E = SPM.M.E[si][i]; E.eS = eS; E.post = p; E.sp = null; } } }
    // M8-C3: SPr[i][si] puede quedar compartido con la memoria (e.pre / e.post): no se modifica más abajo; se copia donde el suavizado lo devuelve
    // F1: suavizado longitudinal de los 10 puntos del perfil (binomial 1-2-1, ±2 m). Quita el
    // aliasing del ruido del cordón y de los límites A/B/C/D sin tocar el borde [0, edge] ni
    // los factores de corte CF (la física sigue basada en los mismos puntos que se dibujan).
    // M8-C3: si las 5 estaciones que promedia el suavizado salieron iguales de la memoria (IG), el resultado es el de la cuenta anterior (e.sp)
    const spIgual = SPM ? (i, si) => { const I = SPM.IG[si]; for (let j = i - 2; j <= i + 2; j++) if (!I[closed ? (j + n) % n : Math.max(0, Math.min(n - 1, j))]) return false; return true; } : () => false;
    const SP = SPr.map((pair, i) => pair.map((p, si) => { const eM = SPM ? SPM.M.E[si][i] : null;
      if (eM && eM.sp && spIgual(i, si)) return eM.sp;
      if (spE(si, i)) p = spClon(p); // compartido con la memoria: el resultado no lo comparte
      const r = spSuave(p, i, si); if (eM) eM.sp = r; return r; }));
    function spSuave(p, i, si) {
      if (i === 0 || (i === n - 1 && !closed)) return p;
      const vec = j => SPr[closed ? (j + n) % n : Math.max(0, Math.min(n - 1, j))][si].pts;
      const V = [-2, -1, 0, 1, 2].map(off => vec(i + off)), PESO = [1, 4, 6, 4, 1];
      const out = p.pts.map((q, k) => {
        if (k === 0) return q;
        // K2: el suavizado promedia por INDICE, así que sólo vale entre perfiles de la misma
        // familia (los de 10 zonas entre sí, o dos densos entre sí). Promediar el montículo denso
        // (punto 5, 21+ puntos) con un perfil de 10/12 zonas mezcla la cresta de uno con la
        // pared de otro y genera paredes fantasma de hasta ~86 grados (medido sin variantes:
        // G1 de A caía a 58-76 %). Los límites A/B/C/D ya vienen suavizados por los pesos.
        const denso = p.pts.length > 12;
        if (V.some(v => k >= v.length || (v.length > 12) !== denso)) return q; // ramas con distinta cantidad de puntos (cuneta / banquina)
        if (denso && k >= 5) return q; // Tarea K2 punto 5: el monticulo denso NO se suaviza por indice (el jit de la cresta moveria el punto k entre celdas y crearia saltos); su suavidad es propia
        let e = 0, h = 0; for (let m = 0; m < 5; m++) { e += V[m][k][0] * PESO[m]; h += V[m][k][1] * PESO[m]; }
        return [e / 16, h / 16, ...q.slice(2)];
      });
      // Punto 3: tras promediar, el perfil puede quedar con un punto corrido hacia adentro (mezcla de
      // familias A/B/C/D). Antes sólo se forzaba 0,04 m de ancho, lo que dejaba caras casi verticales
      // entre filas. Se re-aplica el limitador de 38° corriendo los puntos hacia afuera.
      { const LIM = Math.tan(38 * D2R_);
        for (let pass = 0; pass < 3; pass++) { let moved = false;
          for (let k = 1; k < out.length; k++) { const dx = out[k][0] - out[k - 1][0], need = Math.abs(out[k][1] - out[k - 1][1]) / LIM;
            if (dx < need - 1e-4) { const sh = need - dx; for (let j = k; j < out.length; j++) out[j][0] += sh; moved = true; } }
          if (!moved) break; }
      }
      for (let k = 1; k < out.length; k++) if (out[k][0] < out[k - 1][0] + 0.04) out[k][0] = out[k - 1][0] + 0.04;
      return { ...p, pts: out, xe: out[out.length - 1][0], clear: out[3][0] };
    }
    yield 'perfil';
    const CKL = SP.map(p => p[0].ckh), CKR = SP.map(p => p[1].ckh);
    // M3-ALT-C: solo con o.terrenoClases (opción «Adaptar el terreno al camino»). Sin ella no se calcula nada y los segs quedan como
    // antes (24 valores). Con ella: clase y peso (0–1) de cada lado por estación (clasificarTerreno) y los taludes (H:V) de config.
    // El camino, las cunetas, las banquinas, los huellones, el barro y los charcos no cambian (son mallas propias que salen de hs y SP):
    // la fase C solo cambia el terreno de AFUERA del costado, en terrainPointH (ver «daylight» allí).
    let TERR = null;
    if (o.terrenoClases) {
      const TC = o.terrenoClases;
      TERR = clasificarTerreno({ C, T, hs, step, closed, height: o.height, cfg: TC, forest: FOR,
        roadIsGPS: o.roadH ? i => o.roadH(C[i][0], C[i][1]) != null : null, bridge: o.bridge ? i => !!o.bridge(C[i][0], C[i][1]) : null });
      TERR.hvCorte = Number.isFinite(+TC.hvCorte) && +TC.hvCorte > 0 ? +TC.hvCorte : 1.6;
      TERR.hvTerraplen = Number.isFinite(+TC.hvTerraplen) && +TC.hvTerraplen > 0 ? +TC.hvTerraplen : 2.5;
    }
    const routeSegs = () => {
      const segs = [];
      for (let i = 0; i < segCount; i++) {
        const j = (i + 1) % n, L = SP[i][0], R = SP[i][1], xL = Math.max(L.xe, SP[j][0].xe), xR = Math.max(R.xe, SP[j][1].xe);
        segs.push([C[i][0], C[i][1], C[j][0], C[j][1], hs[i], hs[j], W[i] / 2, SL[i], SL[j], Math.max(xL, xR) + 0.6, Math.max(DLs[i], DRs[i], DLs[j], DRs[j]), CS[i],
          SLL[i], SLR[i], xL, xR, Math.max(DLs[i], DLs[j]), Math.max(DRs[i], DRs[j]), OFL[i], OFR[i], L.clear, R.clear, L.E || 0, R.E || 0]);
        if (TERR) segs[i].push(TERR.wL[i], TERR.wL[j], TERR.wR[i], TERR.wR[j], TERR.hvCorte, TERR.hvTerraplen); // [24..29] M3-ALT-C: peso izq./der. y taludes H:V
      }
      return segs;
    };
    const EX = (() => { const a = SP.map(p => Math.max(p[0].xe, p[1].xe)).sort((p, q) => p - q); return a[Math.floor(a.length * 0.75)] + 0.6; })(); // ancho típico del costado (para ubicar carteles)
    const EXs = o.ladosIndep ? [0, 1].map(si => { const a = SP.map(p => p[si].xe).sort((p, q) => p - q); return a[Math.floor(a.length * 0.75)] + 0.6; }) : null; // UX M2 (proyectos nuevos): el de cada lado; con uno solo, una cuneta ancha a la izquierda corría las piedras y el alambrado de la derecha
    // solo el perfil (alturas, peralte, ancho): para la edición en vivo, sin armar las mallas
    const perfil = () => ({ perfilInfo, C, T, hs, raw, dist, total, n, K, W, SL, SURF, closed, CS, DL: DLs, DR: DRs, EX, surfH, SP, CKL, CKR, CF, cuts, CROWN, crownAt, tipos: BTT, pesos: BTW, variantes: VTT, fracciones: VFR, segs: routeSegs(), ...(TERR ? { terreno: TERR } : {}) });
    if (o.profileOnly) return perfil();
    // ESTABILIDAD-LARGOS (16/12): una sola pasada para el editor. onPerfil recibe el MISMO perfil que profileOnly; si devuelve false
    // la cuenta termina ahí (null): alcanzaba con el perfil (solo alturas / peralte). Si no, sigue con las mallas sin rehacer el perfil.
    if (o.onPerfil && o.onPerfil(perfil()) === false) return null;
    // M8-C2 · bloques de la arquitectura 2: cada TRAMO entre estaciones (i, i+1) es de un bloque (el de su punto medio: BI[i]); un d
    // cualquiera es del bloque de su tramo (BKD). Todo lo que se agrupa por distancia (piedras, bandas, talud, calcos) usa CLB(d):
    // d llevado adentro del rango de su bloque, así ningún grupo cruza el borde de un bloque.
    const BI = A2 ? new Int32Array(Math.max(1, n)) : null;
    if (A2) for (let i = 0; i < n; i++) { const dB = i + 1 < n ? dist[i + 1] : dist[i] + (closed ? total - dist[i] : step); BI[i] = Math.floor((dist[i] + dB) / 2 / ARQ2_BL); }
    const tramoDe = d => { if (!(d > dist[0])) return 0; if (d >= dist[n - 1]) return n - 1; let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (dist[m] <= d) a = m; else b = m; } return a; };
    const BKD = A2 ? d => BI[tramoDe(d)] : null;
    const CLB = A2 ? d => { const k = BKD(d); return Math.min(Math.max(d, k * ARQ2_BL), (k + 1) * ARQ2_BL - 1e-6); } : d => d;

    // ===== GEO-01 / GEO-02 · límite lateral de cada costado (LAT[0] = izquierda, s > 0; LAT[1] = derecha, s < 0) =====
    // GEO-01: en horquillas cerradas el costado interno no puede pasar el centro de la curva. Antes se limitaba con K, que
    // viene suavizado dos veces (R 5 m → 1/K ≈ 6–7 m) y el talud interno se plegaba (caras invertidas en R ≤ 8 m). Ahora el
    // límite sale TAMBIÉN de la geometría discreta real: entre dos estaciones seguidas la fila a distancia s se invierte
    // cuando (C[i+1] − C[i])·t + s·(N[i+1] − N[i])·t ≤ 0 (t = tangente media); se toma el 85 % de ese s.
    // GEO-02: si por la normal de un costado aparece la calzada de OTRO tramo del recorrido (zigzag, caracol, horquilla
    // apretada), el costado termina 0,5 m antes de su borde (índice espacial de estaciones, celdas de 8 m) y, cerca de ese
    // tramo, no puede quedar por encima de su calzada (ver hCapLat). Sin tramos cercanos ni curvas cerradas no cambia nada.
    const LAT = [new Float64Array(n).fill(Infinity), new Float64Array(n).fill(Infinity)], LNB = [new Float64Array(n).fill(Infinity), new Float64Array(n).fill(Infinity)], HNB = [new Float64Array(n).fill(NaN), new Float64Array(n).fill(NaN)];
    for (let i = 0; i < n; i++) { const k = K[i]; if (k) LAT[k > 0 ? 0 : 1][i] = 0.85 / Math.abs(k); }
    for (let i = 0; i < segCount; i++) { const j = (i + 1) % n, Ni = [-T[i][1], T[i][0]], Nj = [-T[j][1], T[j][0]];
      let tx = T[i][0] + T[j][0], ty = T[i][1] + T[j][1]; const tl = Math.hypot(tx, ty); if (tl < 1e-9) continue; tx /= tl; ty /= tl;
      const a = (C[j][0] - C[i][0]) * tx + (C[j][1] - C[i][1]) * ty, b = (Nj[0] - Ni[0]) * tx + (Nj[1] - Ni[1]) * ty;
      if (Math.abs(b) < 1e-9 || a <= 0) continue;
      const L = 0.85 * a / Math.abs(b), si = b < 0 ? 0 : 1; // b < 0: la fila se cierra hacia la izquierda (s > 0)
      if (L < LAT[si][i]) LAT[si][i] = L; if (L < LAT[si][j]) LAT[si][j] = L; }
    { // tramos cercanos (GEO-02)
      const CEL = 8, G = new Map(), gkn = (cx, cy) => (cx + 1048576) * 2097152 + (cy + 1048576), gk = (x, y) => gkn(Math.floor(x / CEL), Math.floor(y / CEL)); // M8-C3: clave numérica (antes texto por celda y estación: misma grilla, mismo orden)
      for (let j = 0; j < n; j++) { const q = gk(C[j][0], C[j][1]); let a = G.get(q); if (!a) G.set(q, a = []); a.push(j); }
      const Wm = Math.max(...W), Lnc = Wm + 2 * EX, sepD = (i, j) => { let d = Math.abs(dist[i] - dist[j]); if (closed) d = Math.min(d, total - d); return d; };
      const reach = Wm / 2 + Math.max(...SP.map(p => Math.max(p[0].xe, p[1].xe))) + 1, ht = step * 0.6, MARG = 0.5;
      const onBr = i => !!(o.bridge && o.bridge(C[i][0], C[i][1]));
      for (let i = 0; i < n; i++) {
        const r = Math.ceil(reach / CEL), cx = Math.floor(C[i][0] / CEL), cy = Math.floor(C[i][1] / CEL), Nx = -T[i][1], Ny = T[i][0], hw = W[i] / 2; let brI = null;
        for (let gx = -r; gx <= r; gx++) for (let gy = -r; gy <= r; gy++) { const A = G.get(gkn(cx + gx, cy + gy)); if (!A) continue;
          for (const j of A) { if (sepD(i, j) <= Lnc) continue;
            const dx = C[i][0] - C[j][0], dy = C[i][1] - C[j][1]; if (dx * dx + dy * dy > (reach + W[j] / 2 + ht) ** 2) continue;
            if (brI === null) brI = onBr(i); if (brI || onBr(j)) continue; // puentes: el otro tramo pasa por arriba / abajo
            const tj0 = dx * T[j][0] + dy * T[j][1], nj0 = dx * -T[j][1] + dy * T[j][0], hwj = W[j] / 2 + MARG;
            for (let si = 0; si < 2; si++) { const sd = si ? -1 : 1, tv = sd * (Nx * T[j][0] + Ny * T[j][1]), nv = sd * (Nx * -T[j][1] + Ny * T[j][0]);
              let s0 = 0, s1 = Infinity, ok = true;
              for (const [p0, v, h] of [[tj0, tv, ht], [nj0, nv, hwj]]) { if (Math.abs(v) < 1e-9) { if (Math.abs(p0) > h) ok = false; continue; }
                let a = (-h - p0) / v, b = (h - p0) / v; if (a > b) [a, b] = [b, a]; s0 = Math.max(s0, a); s1 = Math.min(s1, b); }
              if (!ok || s0 > s1 || s0 >= LNB[si][i]) continue;
              const sl = s0 + MARG; // lateral sobre la calzada j donde entra el rayo (para la altura de esa calzada)
              const pnj = Math.max(-W[j] / 2, Math.min(W[j] / 2, nj0 + nv * sl));
              LNB[si][i] = s0; HNB[si][i] = surfH(j, pnj); } } }
      }
      for (let si = 0; si < 2; si++) { const raw = LNB[si]; if (!raw.some(Number.isFinite)) continue;
        const ER = 6, mn = new Float64Array(n), hn = new Float64Array(n).fill(NaN);
        for (let i = 0; i < n; i++) { let m = Infinity, h = NaN; for (let d = -ER; d <= ER; d++) { let j = i + d; if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue; if (raw[j] < m) { m = raw[j]; h = HNB[si][j]; } } mn[i] = m; hn[i] = h; }
        const CAP = reach + 5, fin = Array.from(mn, v => Math.min(CAP, v)), sm = smooth1D(fin, 3, closed); // CAP: más allá de todo costado
        for (let i = 0; i < n; i++) { const v = Math.min(sm[i], raw[i]); LNB[si][i] = v >= CAP - 1e-6 ? Infinity : Math.max(W[i] / 2 + 0.3, v); HNB[si][i] = hn[i];
        } }
    }
    { // el límite de curvatura vale en ±2 estaciones (la fila de la estación vecina usa la misma vecindad)
      for (let si = 0; si < 2; si++) { const a = LAT[si], b = Float64Array.from(a);
        for (let i = 0; i < n; i++) for (let d = -2; d <= 2; d++) { let j = i + d; if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue; if (b[j] < a[i]) a[i] = b[j]; } }
    }
    // compresión suave más allá de una rodilla a: monótona (las columnas no se cruzan ni colapsan en un punto), pendiente 1
    // en la rodilla y asíntota L. Curvatura: a = máx(0,7·L, L − 3). Tramo vecino: a = máx(W/2, L − 5) (nunca toca la calzada
    // propia). Con los límites lejos del costado (caso normal) la posición no cambia.
    const cmp = (x, L, a) => { if (x <= a) return x; const u = (x - a) / (L - a); return a + (L - a) * u / (1 + u); };
    const latS = (i, s) => { const si = s > 0 ? 0 : 1, Lc = LAT[si][i], Ln = LNB[si][i]; let x = Math.abs(s);
      if (Lc < Infinity) x = cmp(x, Lc, Math.max(0.7 * Lc, Lc - 3));
      if (Ln < Infinity) x = cmp(x, Ln, Math.max(W[i] / 2, Ln - 5));
      return s < 0 ? -x : x; };
    const pos = (i, s) => { const nx = -T[i][1], ny = T[i][0]; s = latS(i, s); return [C[i][0] + nx * s, C[i][1] + ny * s]; };
    // GEO-02 "bajar": cerca de otro tramo, el costado no puede quedar por encima de esa calzada. Techo = altura de la calzada
    // vecina − 0,25 m junto a su borde, subiendo 0,6 m por metro al alejarse (el costado se entierra bajo la cuneta/talud
    // del otro tramo en vez de quedar como un alero sobre la calzada). Solo actúa donde hay tramo cercano.
    // Fase 3 (validador de costuras): el techo no vale junto al borde de la calzada PROPIA. Antes, con la calzada propia
    // mucho más alta que la vecina (ladera fuerte + horquilla), la primera columna del costado (e = 0, la que comparte el
    // borde con la calzada) bajaba hasta 1,9 m: raja vertical entre calzada y costado (semillas 9, 19, 30, 48…). Ahora el
    // costado puede bajar desde el borde propio a lo sumo 1:1 (CAP_TALUD m por metro) hasta llegar al techo.
    const CAP_TALUD = 1;
    const hCapLat = (i, s, h) => { const si = s > 0 ? 0 : 1, L = LNB[si][i]; if (!(L < Infinity)) return h; const hn = HNB[si][i]; if (!Number.isFinite(hn)) return h;
      const sp = Math.abs(latS(i, s)), gap = Math.max(0, L + 0.5 - sp), hw = W[i] / 2, e = Math.max(0, Math.abs(s) - hw);
      return Math.min(h, Math.max(hn - 0.25 + 0.6 * gap, surfH(i, s > 0 ? hw : -hw) - CAP_TALUD * e)); };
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
    // ===== UX M2 · ediciones de un solo lado (o.lateral, src/lateral.js; null = no hay: todo sigue igual byte a byte) =====
    // Su aporte z(d, s) se suma a las columnas de la calzada DESPUÉS de todo lo demás, en cada fila: no pasa por hs (el eje), así que
    // costados, terreno y el otro lado no se enteran. latEst(i) = posiciones a lo ancho de las columnas en la estación i, corridas dentro
    // de su lado para que la forma quede en la malla (LATERAL.columnas); las del otro lado son las MISMAS cuentas (f · hw).
    const LAT2 = (typeof o.lateral === 'function' ? o.lateral() : o.lateral) || null /* función: los huellones automáticos se ubican con el largo de ESTA cuenta (alTotal) */, latK = fi => { const a = Math.max(0, Math.min(n - 1, Math.floor(fi))), b = Math.min(n - 1, a + 1), t = Math.max(0, Math.min(1, fi - a)); return K[a] * (1 - t) + K[b] * t; };
    // En un tramo con huellones a todo el ancho las columnas siguen a los surcos y ninguna cae justo en el eje: hay celdas que lo cruzan. Ahí el
    // aporte de un lado empieza más afuera (ejeMuerto = hasta dónde llegan esas celdas, con 10 m de entrada y salida), así no se mueve ninguna.
    // En el resto, la primera celda a cada lado del eje queda quieta (columnas SCR vecinas del eje): ni las normales del eje cambian.
    let EJM = null; const SC1 = SCR.find(f => f > 1e-9) || 0.1, ejeMuerto = fi => { if (!EJM) { EJM = Float64Array.from(W, w => SC1 * w / 2 + 1e-6); if (typeof o.rutAt === 'function') { const RT = dist.map(d => !!o.rutAt(d)), M = Math.ceil(10 / step);
        for (let i = 0; i + 1 < n; i++) { if (!RT[i]) continue; let b = i, mx = 0, A = rutCols(i).S2; while (b + 1 < n && RT[b]) { const B = rutCols(b + 1).S2; for (let k = 0; k < 20; k++) { const q = [A[k], A[k + 1], B[k], B[k + 1]]; if (Math.min(...q) < 0 && Math.max(...q) > 0) mx = Math.max(mx, ...q.map(Math.abs)); } A = B; b++; }
          for (let j = Math.max(0, i - M); j <= Math.min(n - 1, b + M); j++) EJM[j] = Math.max(EJM[j], (mx + 1e-6) * Math.max(0, Math.min(1, (j < i ? 1 - (i - j) / M : j > b ? 1 - (j - b) / M : 1)))); i = b; } } }
      const a = Math.max(0, Math.min(n - 1, Math.floor(fi))), b = Math.min(n - 1, a + 1), t = Math.max(0, Math.min(1, fi - a)); return EJM[a] * (1 - t) + EJM[b] * t; };
    const LEST = new Map(), latEst = i => { let c = LEST.get(i); if (c === undefined) { const hw = W[i] / 2, base = SCR.map(f => f * hw), p = LAT2.cols(dist[i], hw, K[i], ejeMuerto(i)); c = p ? LAT2.columnas(base, p) : base; LEST.set(i, c); } return c; };
    const sumaLat = q => { if (!LAT2.toca(q.d - 1e-6, q.d + 1e-6)) return q; const hw = Math.abs(q.cols[q.cols.length - 1].s), k = latK(q.cols[0].i), em = ejeMuerto(q.cols[0].i); for (const c of q.cols) { const z = LAT2.z(q.d, c.s, hw, k, em); if (z) c.h += z; } return q; };
    // huellones a todo el ancho (rutMode): surcos y sus 21 columnas en la estación i (antes adentro de sec: misma cuenta)
    const rutCols = i => { const hw = W[i] / 2;
        let r = o.rutAt(dist[i]) || { D: 0, tw: 0.78 }; r = { ...r }; if (hw < r.tw + 0.5) r = { D: 0, tw: Math.max(0.45, hw - 0.5) };
        // trayectoria de las ruedas: en curva el par de surcos se corre hacia afuera (hasta 0,3 m; R 50 m → 0,3 m) — PROVISIONAL
        if (r.D > 0 && r.follow !== false) r.c = (r.c || 0) - Math.sign(K[i]) * Math.min(0.3, Math.abs(K[i]) * 15);
        const rw = r.rw || 0.23, T0 = r.tw, c0 = r.c || 0, lim = Math.max(0, hw - T0 - rw - 0.2); r.c = Math.max(-lim, Math.min(lim, c0));
        const cl = v => Math.min(hw - 0.02, Math.max(-hw + 0.02, v)), side = [T0 + rw + 0.16, T0 + rw + 0.08, T0 + rw, T0 + rw / 2, T0, T0 - rw / 2, T0 - rw, T0 - rw - 0.08, T0 - rw - 0.16];
        const S2 = [-hw, ...side.map(v => cl(r.c - v)), cl(r.c), ...side.slice().reverse().map(v => cl(r.c + v)), hw];
        return { r, S2 }; };
    const sec = (i, j, dOff, rutMode, fino) => {
      const hw = W[i] / 2;
      if (rutMode) { // todas las secciones del tramo con la misma cantidad de columnas (la malla no se rompe)
        const { r, S2 } = rutCols(i);
        return { cols: S2.map(s => { const [x, y] = pos(i, s); return { x, y, h: surfH(i, s) + rutOff(r, s), u: (s + hw) / W[i], s, i, sc: s }; }), d: dist[i] + dOff, step };
      }
      if (LAT2 && (o.reliefAt || fino)) return { cols: latEst(i).map((s, k) => { const [x, y] = pos(i, s); return { x, y, h: surfH(i, s), u: (s + hw) / W[i], s, i, sc: s, s0: SCR[k] * hw /* sin correr: la piel del barro sin la edición (ver E0) */ }; }), d: dist[i] + dOff, step };
      const SC = o.reliefAt ? SCR : [-1, -0.5, 0, 0.5, 1];
      return { cols: SC.map(f => { const s = f * hw, [x, y] = pos(i, s); return { x, y, h: surfH(i, s), u: (s + hw) / W[i], s, i, sc: s }; }), d: dist[i] + dOff, step };
    };
    // relieve del piso (baches, surcos de agua, morros suaves): se suma a la malla del camino, que es la superficie física.
    // Es todo continuo (sin bordes verticales): la suspensión lo copia y no hay golpes fantasma.
    // contexto del desgaste en cada punto: curvatura, pendiente, y frenada/aceleración (antes y después de las curvas cerradas)
    const GR = smooth1D(hs.map((h, i) => (hs[Math.min(n - 1, i + 1)] - hs[Math.max(0, i - 1)]) / (2 * step)), 4, closed);
    const bzDe = sharp => { const z = new Float32Array(n), W0 = Math.round(70 / step), W1 = Math.round(35 / step);
      for (let i = 0; i < n; i++) { let b = 0; for (let j = i; j <= Math.min(n - 1, i + W0); j++) b = Math.max(b, sharp[j] * (1 - (j - i) / W0)); for (let j = Math.max(0, i - W1); j < i; j++) b = Math.max(b, 0.7 * sharp[j] * (1 - (i - j) / W1)); z[i] = b; } return z; }, BZ = bzDe(frenadaSharp(K));
    // UX M4 · serruchos automáticos quitados o reemplazados por una edición (o.serrAuto = { f: [ref de cada curva] }; null = ninguno: nada cambia).
    // BZs = las frenadas sin esas curvas: SOLO lo lee el serrucho (los clavos y el hielo siguen con BZ).
    const SAU = o.serrAuto && (o.serrAuto.f || []).length ? o.serrAuto : null;
    const BZs = SAU ? (() => { const sh = frenadaSharp(K), L = frenadas(K, dist, step); let t = false; for (const ref of SAU.f) { const c = frenadaDe(L, ref); if (c) { t = true; for (let i = c.i0; i <= c.i1; i++) sh[i] = 0; } } return t ? bzDe(sh) : null; })() : null;
    const keyAt = d => SURF[Math.max(0, Math.min(segCount - 1, Math.floor(d / step)))];
    const surfMix = d => { const a = keyAt(d - 8), b = keyAt(d + 8); if (a === b) return { a, b, t: 0 };
      let j = Math.max(0, Math.floor((d - 8) / step)); while (j < segCount - 1 && SURF[j] === a) j++; const t = Math.max(0, Math.min(1, (d - (j * step - 8)) / 16)); return { a, b, t: t * t * (3 - 2 * t) }; };
    const ctxBase = d => { const f = Math.max(0, Math.min(n - 1.001, d / step)), k = Math.floor(f), u = f - k; return { key: surfMix(d), hum: HUM[k] * (1 - u) + HUM[k + 1] * u, hollow: HO[k] * (1 - u) + HO[k + 1] * u, forest: FOR[k], K: K[k] * (1 - u) + K[k + 1] * u, G: GR[k] * (1 - u) + GR[k + 1] * u, BZ: BZ[k] * (1 - u) + BZ[k + 1] * u }; };
    // UX M4: el contexto lleva BZs solo donde cambia (en el resto las firmas por fila no se enteran)
    const ctxAt = !BZs ? ctxBase : d => { const c = ctxBase(d), f = Math.max(0, Math.min(n - 1.001, d / step)), k = Math.floor(f), u = f - k, b = BZs[k] * (1 - u) + BZs[k + 1] * u; if (b !== c.BZ) c.BZs = b; return c; };
    // RODADAS (10/12, proyecto de realismo): muchas pasadas de vehículos con su propia línea (src/rodadas.js).
    // Se arman ANTES de la malla porque RELIEF.at les suma su hundimiento y el material desplazado (RODADAS.current).
    const RODA = typeof RODADAS !== 'undefined' ? RODADAS : null, rodCfg = o.rodadas || null;
    // hielo fase 2: neumáticos con clavos (o.rodadas.clavos, o si no o.hielo.clavos; sin nada = sin clavos). Piso ICE por perfil; sobre la capa fade_hielo de otros pisos, ver RODADAS más abajo (hieloAt).
    const CLAVOS = !!(rodCfg && rodCfg.clavos != null ? rodCfg.clavos : o.hielo && o.hielo.clavos);
    // 12/12 SALIDAS al pasto (rodadas.js): altura del perfil lateral (banquina/cuneta/talud, SP) a e m del borde, y cuánto puede
    // salir la rueda de afuera sin bajar a la cuneta ni trepar el cordón (desnivel ≤ 22 cm y pendiente ≤ 35 % desde el borde;
    // se descuenta medio ancho de rueda). Solo decide dónde se dibuja el calco: no cambia el perfil.
    const spH = (P, e) => { if (e <= P[0][0]) return P[0][1]; for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / ((P[k][0] - P[k - 1][0]) || 1e-6); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } return P[P.length - 1][1]; };
    const fueraMaxAt = (i, lado) => { const P = SP[Math.max(0, Math.min(n - 1, i))][lado > 0 ? 0 : 1].pts, h0 = spH(P, 0); let ok = 0;
      for (let e = 0.1; e <= 2.0001; e += 0.1) { const h = spH(P, e), hp = spH(P, e - 0.1); if (Math.abs(h - h0) > 0.35 || Math.abs(h - hp) > 0.06) break; ok = e; } /* test345: con 0,22 / 0,035 la salida casi no pasaba el borde (cuneta pegada) */
      return Math.max(0, ok - 0.3); };
    const ROD = RODA && rodCfg && rodCfg.on !== false && o.reliefAt ? RODA.build({ dist, K, W, closed, ...(A2 ? { salidasLocales: true } : {}) /* M8-C2 */, seed: rodCfg.seed, trafico: rodCfg.trafico, sep: rodCfg.sep, secundarias: rodCfg.secundarias, dispersion: rodCfg.dispersion, ancho: rodCfg.ancho, centrosAt: rodCfg.centrosAt || null, fueraMax: (i, lado) => fueraMaxAt(i, lado), curvas: rodCfg.curvas, salidas: rodCfg.salidas,
      perfilAt: d => { const f = Math.max(0, Math.min(n - 1, Math.round(d / step))), h = Math.max(HUM[f] || 0, (rodCfg.humClima || 0) * 0.9), m = surfMix(d); return m.t ? { a: RODA.perfilDeClave(m.a, h, CLAVOS), b: RODA.perfilDeClave(m.b, h, CLAVOS), t: m.t } : RODA.perfilDeClave(m.a, h, CLAVOS); } }) : null;
    if (RODA && rodCfg) RODA.current = ROD; // solo el camino principal (los caminos laterales no pisan las rodadas)
    // 10/12 (revisión independiente): en las filas intermedias cada 0,5 m el índice es fraccionario y W[2.25] no existe → hw NaN →
    // esas filas quedaban SIN relieve (la malla era un peine: baches y huellas solo en las filas cada 2 m). Ahora el ancho se interpola.
    const Wat = fi => { const a = Math.max(0, Math.min(n - 1, Math.floor(fi))), b = Math.min(n - 1, a + 1), t = Math.max(0, Math.min(1, fi - a)); return W[a] * (1 - t) + W[b] * t; };
    // GEO-06: resto de las ediciones puntuales entre las estaciones a y b (t ∈ [0, 1]); vale 0 en las estaciones. Así un
    // guardaganado de 2,6 m o un bache de 6 m quedan en la malla física de 0,5 m con su largo y su profundidad (antes la
    // interpolación cada 2 m los convertía en un pozo de 4–6 m o les cambiaba la profundidad hasta un 25 % según dónde caían).
    // Se apaga en los últimos ED_BORDE m de la calzada: el borde sigue la interpolación de las estaciones, igual que los
    // costados (sin rajas entre la calzada y la banquina).
    const ED_BORDE = 0.35;
    const edRes = hayFino ? (d, a, b, t) => (offF(d) - (OFFF[a] * (1 - t) + OFFF[b] * t)) * (LAM ? LAM[a] * (1 - t) + LAM[b] * t : 1) : null;
    const edTaper = (s, hw) => Math.max(0, Math.min(1, (hw - Math.abs(s)) / ED_BORDE));
    // filas intermedias de la calzada: cada 0,5 m y además en los quiebres de las ediciones (o.offsetBreaks: bordes del
    // guardaganado, labio y pie del salto), así la forma lineal por tramos queda exacta. Una fila de la grilla a menos de
    // 0,1 m de un quiebre se corre al quiebre (sin filas casi pegadas).
    const BRK = edRes && Array.isArray(o.offsetBreaks) ? o.offsetBreaks.filter(Number.isFinite).sort((a, b) => a - b) : [];
    // PHASE41 (proyectos nuevos, o.filasRelieve): filas de más, cada 0,25 m, solo donde hay un pozo o un bache corto. masFilas = estación → fracciones
    // agregadas. meshHAt usa las mismas filas, así el agua y los calcos siguen apoyados en la malla.
    if (typeof o.charcosGeo === 'function') o.charcosGeo({ C, T, dist, W, n }); // PHASE41-B: charcos a mano sobre la calzada (agua.js CHARCOS)
    const masFilas = new Map(); { const L = o.reliefAt && typeof o.filasRelieve === 'function' && !closed ? o.filasRelieve() : null; if (L) { let i = 0; for (const d of L) { if (!(d > dist[0] && d < dist[n - 1])) continue; while (i < n - 2 && dist[i + 1] <= d) i++; while (i > 0 && dist[i] > d) i--; for (const t of [0.125, 0.375, 0.625, 0.875]) if (Math.abs(dist[i] + (dist[i + 1] - dist[i]) * t - d) <= 0.13) { let q = masFilas.get(i); if (!q) masFilas.set(i, q = []); if (!q.includes(t)) q.push(t); } } for (const [i2, q] of masFilas) masFilas.set(i2, [0, 0.25, 0.5, 0.75, 1, ...q].sort((a, b) => a - b)); } }
    const filaDe = d => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (dist[m] <= d + 1e-9) a = m; else b = m; } return a; };
    const edRows = (dA, dB) => { const L = dB - dA, F0 = masFilas.size ? masFilas.get(filaDe(dA)) : null, ts = F0 ? F0.slice(1, -1) : [0.25, 0.5, 0.75], fijo = ts.map(() => false); if (!BRK.length || !(L > 0)) return ts;
      for (const b0 of BRK) for (const b of closed ? [b0, b0 + total] : [b0]) { if (b <= dA + 0.05 || b >= dB - 0.05) continue; const t = (b - dA) / L;
        let k = -1, m = 0.1 / L; for (let j = 0; j < fijo.length; j++) { const g = Math.abs(ts[j] - t); if (!fijo[j] && g < m) { m = g; k = j; } }
        if (k >= 0) { ts[k] = t; fijo[k] = true; } else if (ts.every(x => Math.abs(x - t) * L > 0.01)) ts.push(t); }
      return ts.sort((a, b) => a - b); };
    const addEd = (q, A, B) => { if (!edRes) return q; const t = Math.max(0, Math.min(1, (q.d - A.d) / ((B.d - A.d) || 1))), r = edRes(q.d, A.cols[0].i, B.cols[0].i, t);
      if (Math.abs(r) < 1e-7) return q; q.edR = Math.abs(r) > 1e-4; const hw = Math.abs(q.cols[q.cols.length - 1].s);
      for (const c of q.cols) c.h += r * edTaper(c.s, hw); return q; };
    // M8-C (20/12): caché EXACTA del relieve por fila entre reconstrucciones del editor (como la de franjas). o.reliefFirma(d, c, dist, W)
    // resume TODO lo que lee o.reliefAt en la fila d (máscara, contexto del núcleo, rodadas, huellones del barro, banco de curva) y
    // o.reliefVer() lo global; una fila se reusa solo si d, medio ancho, columnas y las dos firmas son iguales: mismo resultado que calcular.
    const RLC = o.reliefAt && o.cache && typeof o.reliefFirma === 'function' ? reliefCache(o, A2) : null;
    const addRelief = sc => { if (!o.reliefAt) return sc; const c = ctxAt(sc.d), hw = Wat(sc.cols[0].i) / 2;
      if (RLC) { const F = o.reliefFirma(sc.d, c, dist, W), cs = sc.cols, e = RLC.filas.get(sc.d);
        let ok = !!e && e.hw === hw && e.f0 === F[0] && e.f1 === F[1] && e.s.length === cs.length; if (ok) for (let k = 0; k < cs.length; k++) if (e.s[k] !== cs[k].s) { ok = false; break; }
        if (ok && o.reliefVerificar) for (let k = 0; k < cs.length; k++) { const x = Math.abs(cs[k].s) < hw - 0.01 ? o.reliefAt(sc.d, cs[k].s, hw, c) : 0; if (!Object.is(x, e.v[k])) { RLC.malas = (RLC.malas || 0) + 1; ok = false; break; } } // prueba: reusar = calcular
        if (ok) { for (let k = 0; k < cs.length; k++) cs[k].h += e.v[k]; e.g = RLC.gen; RLC.usadas++; return sc; }
        const v = new Float64Array(cs.length), sv = new Float64Array(cs.length); for (let k = 0; k < cs.length; k++) { const q = cs[k]; sv[k] = q.s; if (Math.abs(q.s) < hw - 0.01) { v[k] = o.reliefAt(sc.d, q.s, hw, c); q.h += v[k]; } }
        RLC.filas.set(sc.d, { hw, f0: F[0], f1: F[1], s: sv, v, g: RLC.gen }); RLC.hechas++; return sc; }
      for (const q of sc.cols) if (Math.abs(q.s) < hw - 0.01) q.h += o.reliefAt(sc.d, q.s, hw, c); return sc; };
    // altura REAL de la calzada (eje + bombeo + peralte + relieve) en (d, índice fraccionario fi, s), interpolada entre columnas como la malla.
    // La usan los calcos de rodadas y los charcos de las huellas para apoyarse en la malla (antes usaban surfH sin el relieve:
    // quedaban flotando o enterrados hasta 3–4 cm según los baches y huellas hundidas).
    // OJO (revisión del 10/12): addRelief solo aplica relieve en las filas de las estaciones (cada 2 m); en las filas intermedias
    // (subSecs) el ancho W[i fraccionario] no existe y el relieve queda en 0. Para apoyarse en la malla REAL, esta función reproduce
    // eso: relieve en las columnas de cada estación (cacheado) e interpolación lineal entre estaciones y entre columnas.
    const RCACHE = new Map();
    // UX M2: igual que meshHFis donde hay ediciones de un lado: las columnas de cada fila son las de la malla (corridas) y se suma su aporte
    const LCACHE = new Map(), latFila = r => { let q = LCACHE.get(r); if (q) return q; const fr = r / 4, a = Math.max(0, Math.min(n - 1, Math.floor(fr))), b = Math.min(n - 1, a + 1), u = fr - a, A = latEst(a), B = latEst(b);
      q = { d: dist[a] * (1 - u) + dist[b] * u, hw: Wat(fr) / 2, k: latK(fr), em: ejeMuerto(fr), S: u ? A.map((x, j) => x + (B[j] - x) * u) : A, v: new Map() }; LCACHE.set(r, q); return q; };
    const latV = (q, j) => { let v = q.v.get(j); if (v === undefined) { const s = q.S[j]; v = (o.reliefAt && Math.abs(s) < q.hw - 0.01 ? o.reliefAt(q.d, s, q.hw, ctxAt(q.d)) : 0) + LAT2.z(q.d, s, q.hw, q.k, q.em); q.v.set(j, v); } return v; };
    const latCol = (S, s) => { let j = 0; while (j < S.length - 2 && S[j + 1] <= s) j++; return j; };
    // filas de la malla (en cuartos de estación) que encierran al índice fi: [fila de atrás, fila de adelante, fracción]
    const entreFilas = fi => { const q = fi * 4, F = masFilas.size ? masFilas.get(Math.floor(fi + 1e-9)) : null; if (!F) { const r0 = Math.floor(q + 1e-9); return [r0, r0 + 1, q - r0]; }
      const i0 = Math.floor(fi + 1e-9), t = fi - i0; let k = 0; while (k < F.length - 2 && F[k + 1] <= t + 1e-9) k++; return [(i0 + F[k]) * 4, (i0 + F[k + 1]) * 4, (t - F[k]) / (F[k + 1] - F[k])]; };
    const meshHLat = (d, fi, s, base, i0, i1, t, hw) => { const [r0, r1, tr0] = entreFilas(fi), tr = Math.max(0, tr0), A = latFila(r0), B = tr > 1e-9 ? latFila(r1) : A, S = tr > 1e-9 ? A.S.map((x, j) => x + (B.S[j] - x) * tr) : A.S;
      const j = latCol(S, s), u = Math.max(0, Math.min(1, (s - S[j]) / ((S[j + 1] - S[j]) || 1))), f = Q => latV(Q, j) + (latV(Q, j + 1) - latV(Q, j)) * u, h0 = f(A); let out = base + h0 + (f(B) - h0) * tr;
      if (edRes && i1 > i0) out += edRes(dist[i0] * (1 - t) + dist[i1] * t, i0, i1, t) * (edTaper(S[j], hw) * (1 - u) + edTaper(S[j + 1], hw) * u); return out; };
    // ¿la fila tiene algo cambiado del lado de s? Del otro lado (y en el eje) la cuenta es la de siempre: mismos números
    const latCambia = (i0, i1, s) => { const d0 = dist[Math.max(0, i0)] - step, d1 = dist[i1] + step; return s !== 0 && !!(LAT2.lados(d0, d1) & (s > 0 ? 1 : 2)); };
    const latCerca = d => LAT2.toca(d - step, d + step); // las filas vecinas también tienen las columnas corridas
    const meshHFis = (d, fi, s, sinLat) => { const i0 = Math.max(0, Math.min(n - 1, Math.floor(fi))), i1 = Math.min(n - 1, i0 + 1), t = Math.max(0, Math.min(1, fi - i0)), hw = Wat(fi) / 2;
      const base = surfH(i0, s) * (1 - t) + surfH(i1, s) * t; if (LAT2 && !sinLat && Math.abs(s) < hw - 0.01 && latCerca(d) && latCambia(i0, i1, s)) return meshHLat(d, fi, s, base, i0, i1, t, hw); if ((!o.reliefAt && !edRes) || Math.abs(s) >= hw - 0.01) return base;
      // la malla tiene filas cada 0,5 m (4 por estación) y columnas SCR·hw: relieve exacto en esa grilla e interpolación bilineal
      const [r0, r1, tr] = entreFilas(fi), f = s / hw; let j = 0; while (j < SCR.length - 2 && SCR[j + 1] < f) j++;
      const sa = SCR[j] * hw, sb = SCR[j + 1] * hw, u = Math.max(0, Math.min(1, (s - sa) / ((sb - sa) || 1)));
      let out = base;
      if (o.reliefAt) {
        const relRC = (r, jj) => { const key = r * 64 + jj; let v = RCACHE.get(key); if (v === undefined) { const fr = r / 4, a = Math.max(0, Math.min(n - 1, Math.floor(fr))), b = Math.min(n - 1, a + 1), u = fr - a, dd = dist[a] * (1 - u) + dist[b] * u, hr = Wat(fr) / 2, sc = SCR[jj] * hr;
          v = Math.abs(sc) < hr - 0.01 ? o.reliefAt(dd, sc, hr, ctxAt(dd)) : 0; RCACHE.set(key, v); } return v; };
        const R0 = relRC(r0, j) + (relRC(r0, j + 1) - relRC(r0, j)) * u, R1 = relRC(r1, j) + (relRC(r1, j + 1) - relRC(r1, j)) * u;
        out += R0 + (R1 - R0) * tr; }
      // GEO-06: la edición puntual se evalúa en la distancia exacta (la malla tiene filas en sus quiebres, ver edRows) y se
      // apaga hacia el borde con la misma interpolación entre columnas que la malla
      if (edRes && i1 > i0) out += edRes(dist[i0] * (1 - t) + dist[i1] * t, i0, i1, t) * (edTaper(sa, hw) * (1 - u) + edTaper(sb, hw) * u);
      return out; };
    if (typeof o.charcosResolver === 'function') o.charcosResolver({ dist, n, altura: meshHFis, limpiar: () => { RCACHE.clear(); LCACHE.clear(); } }); // PHASE41-B: hondura de cada hueco con la altura real de la malla
    // 12/12 BARRO CON VOLUMEN (foto f104cbb4 de Lucas): en el MUD la malla FÍSICA queda invisible (physOnly) y lo que se ve es una
    // PIEL fina (OBJECTS_BARRO_SURCO, sin colisión) = malla física + extra visual (surco más hondo, lomos con grumos; RODADAS.dz con
    // c.vis). SKINS guarda ese extra en la grilla fina de cada piel; meshHAt (calcos, agua) devuelve la altura VISIBLE y meshHFis la
    // física. Fuera de las pieles las dos son iguales. El extra se apaga a 3 m de cada punta de la piel (sin rajas con el piso vecino).
    const SKINS = [];
    const visX = (fi, s, SUB) => { const f = s / (Wat(fi) / 2); let j = 0; while (j < SCR.length - 2 && SCR[j + 1] < f) j++; return Math.max(0, Math.min(SUB * (SCR.length - 1), SUB * j + SUB * (f - SCR[j]) / ((SCR[j + 1] - SCR[j]) || 1))); };
    const latX = (fi, s, SUB) => { const a = Math.max(0, Math.min(n - 1, Math.floor(fi))), b = Math.min(n - 1, a + 1), t = Math.max(0, Math.min(1, fi - a)); if (!latCambia(a, b, s)) return visX(fi, s, SUB); // UX M2: columnas corridas de su lado
      const A = latEst(a), B = latEst(b), S = A.map((x, j) => x + (B[j] - x) * t), j = latCol(S, s); return Math.max(0, Math.min(SUB * (S.length - 1), SUB * (j + (s - S[j]) / ((S[j + 1] - S[j]) || 1)))); };
    const visExtra = (fi, s, sinLat) => { for (const K of SKINS) { if (fi < K.R[0] || fi > K.R[K.R.length - 1]) continue;
        let a = 0, b = K.R.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (K.R[m] <= fi) a = m; else b = m; } const tr = Math.max(0, Math.min(1, (fi - K.R[a]) / ((K.R[b] - K.R[a]) || 1)));
        const x = LAT2 && !sinLat && latCerca(dist[Math.max(0, Math.min(n - 1, Math.floor(fi)))]) ? latX(fi, s, K.SUB) : visX(fi, s, K.SUB);
        const c0 = Math.min(K.NC - 2, Math.floor(x)), u = x - c0, E = sinLat && K.E0 || K.E, g = (r, c) => E[r * K.NC + c];
        const e0 = g(a, c0) * (1 - u) + g(a, c0 + 1) * u, e1 = g(b, c0) * (1 - u) + g(b, c0 + 1) * u; return e0 + (e1 - e0) * tr; } return 0; };
    const meshHAt = (d, fi, s, sinLat) => meshHFis(d, fi, s, sinLat) + (SKINS.length ? visExtra(fi, s, sinLat) : 0);
    // secciones intermedias cada 0,5 m (entre los puntos del eje, que van cada 2 m): los baches necesitan esa resolución
    const subSecs = (A, B, parts) => { const out = [], TS = Array.isArray(parts) ? parts : Array.from({ length: parts - 1 }, (_, k) => (k + 1) / parts); if (Array.isArray(parts)) parts = parts.length + 1;
      for (const t of TS) {
      out.push({ cols: A.cols.map((a, j) => { const b = B.cols[j]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, u: a.u + (b.u - a.u) * t, s: a.s + (b.s - a.s) * t, i: b.i === a.i + 1 ? a.i + t : a.i, sc: a.sc + (b.sc - a.sc) * t, ...(a.s0 !== undefined ? { s0: a.s0 + (b.s0 - a.s0) * t } : {}) }; }), /* índice fraccionario: el editor interpola el cambio de altura */ d: A.d + (B.d - A.d) * t, step: A.step / parts }); } return out; };
    // Etapa 5 · franjas físicas a lo ancho que siguen la máscara (o.bandClass): huella firme (T), ripio normal (N), lomo y
    // bordes sueltos (L) y banco de ripio afuera de las curvas (B). Cada rueda pisa la superficie de su franja.
    const FAM = { GRAVEL: 'R', LOOSE: 'R', STONY: 'P' }, BKEY = { R: { T: 'GRAVEL', N: 'GRAVELN', L: 'LOOSE', B: 'BANK' }, P: { T: 'STONY', N: 'STONYN', L: 'STONYL', B: 'STONYB' } };
    const PAT = null;
    // tramos consecutivos con la misma superficie (y el mismo patrón de franjas)
    yield 'eje';
    // ===== M8-C2 · firma por estación y rehacer por rango (solo arquitectura 2) =====
    // SIG[2i, 2i+1] resume TODO lo que la parte de las mallas lee de la estación i (eje, perfil, costados SP, tipos de borde, cortes,
    // humedad, límites laterales, ediciones puntuales, huellones, rodadas…). o.rango = { previo, sucio: [[d0, d1]…] } (editor): se
    // rehacen solo los bloques donde cambió alguna firma o lo que avisa la app (máscara, pisos a mano… en `sucio`), con HALO m de margen;
    // el resto sale de `previo` (los MISMOS objetos). Sin previo válido, circuito cerrado, hielo o ventana de M5: se rehace todo.
    let SIG = null, GSIG = null, DIRTY = null, RANGO = null; const HF_ON = !!(o.hielo && o.hielo.cobertura > 0);
    if (A2) {
      const H = arq2Hash();
      { const g = {}; for (const k of Object.keys(o).sort()) { const v = o[k]; if (v == null || typeof v === 'function' || ARQ2_SIN_FIRMA.has(k)) continue; g[k] = v instanceof Set ? [...v].sort() : v; } H.ini(); H.s(JSON.stringify(g)); H.n(n); H.n(total); for (const f of [o.reliefVer, o.bandClassVer]) H.s(typeof f === 'function' ? String(f()) : '-'); H.s(Object.keys(o).filter(k => typeof o[k] === 'function' && !ARQ2_FN_LOCAL.has(k)).sort().join(',')); /* qué funciones hay (rutAt prende las huellas de todo el camino) */ GSIG = H.fin().join('.'); } // + lo global de la máscara y del relieve de la app
      SIG = new Uint32Array(2 * n); const out2 = new Uint32Array(2);
      const sideW = si => [BTT[si], BTW[si], VTT[si], VFR[si], CF[si], LAT[si], LNB[si], HNB[si]];
      const AR = [T, hs, W, SL, SURF, K, CS, SLL, SLR, OFL, OFR, DLs, DRs, CROWN, HUM, HO, FOR, WETP, GR, BZ, CKL, CKR, ENL, ENR, OFF, OFFF, LAM, ...sideW(0), ...sideW(1), TERR ? TERR.wL : null, TERR ? TERR.wR : null];
      const PZ = ROD ? ROD.passes : [];
      for (let i = 0; i < n; i++) { H.ini(); H.n(dist[i]); H.n(C[i][0]); H.n(C[i][1]); for (const A of AR) H.any(A ? A[i] : null);
        H.any(SP[i]); H.any(o.rutAt ? o.rutAt(dist[i]) : null); { const fl = LAT2 ? LAT2.firma(dist[i], 2 * step) : null; H.any(fl ? [fl, ejeMuerto(i)] : null); } /* UX M2 */; if (BZs && BZs[i] !== BZ[i]) { H.n(-77); H.n(BZs[i]); } /* UX M4 */; H.n(o.bridge ? (o.bridge(C[i][0], C[i][1]) ? 1 : 0) : -1);
        for (const P of PZ) if (P.I[i] !== 0 || P.principal || (!P.salida && !P.curva)) { H.n(P.c[i]); H.n(P.I[i]); if (P.sepArr) H.n(P.sepArr[i]); }
        H.fin(out2); SIG[2 * i] = out2[0]; SIG[2 * i + 1] = out2[1]; }
      const R0 = o.rango, P0 = R0 && R0.previo, PA = P0 && P0.arq2;
      const motivo = !R0 ? null : !P0 || P0.arq !== 2 || !PA || !PA.sig || !PA.est ? 'sin camino anterior de arquitectura 2' : closed ? 'circuito cerrado' : HF_ON ? 'hielo (umbral global)' : o.ventana ? 'ventana de M5'
        : PA.BL !== ARQ2_BL || P0.n !== n || PA.sig.length !== SIG.length ? 'cambió la cantidad de estaciones' : PA.gsig !== GSIG ? 'cambió una opción global' : null;
      if (R0) RANGO = { modo: motivo ? 'completo' : 'rango', motivo, bloques: 0, total: BI[n - 1] + 1 };
      if (R0 && !motivo) {
        const HALO = Number.isFinite(+R0.halo) ? +R0.halo : 20, HK = Number.isFinite(+R0.haloCurvas) ? +R0.haloCurvas : HALO, Kp = P0.K;
        DIRTY = new Set(); const marca = (d0, d1) => { for (let k = BKD(Math.max(0, d0)); k <= BKD(Math.min(total, d1)); k++) DIRTY.add(k); };
        for (let i = 0; i < n; i++) if (SIG[2 * i] !== PA.sig[2 * i] || SIG[2 * i + 1] !== PA.sig[2 * i + 1]) { const h = Kp && Kp[i] !== K[i] ? Math.max(HALO, HK) : HALO; marca(dist[i] - h, dist[i] + h); }
        for (const q of (R0.sucio || [])) if (q && isFinite(q[0]) && isFinite(q[1])) marca(Math.min(q[0], q[1]) - HALO, Math.max(q[0], q[1]) + HALO);
        RANGO.bloques = DIRTY.size; RANGO.sucios = [...DIRTY].sort((a, b) => a - b);
        // estado de la cuenta anterior que leen las funciones del resultado (taludAt, meshH): lo de los bloques que no se rehacen
        for (const K2 of PA.est.SKINS) if (!DIRTY.has(K2.blk)) SKINS.push(K2);
      }
    }
    const enBloque = A2 && DIRTY ? i => DIRTY.has(BI[Math.max(0, Math.min(n - 1, i))]) : () => true; // tramo i (i, i+1) a rehacer
    const filaRehacer = A2 && DIRTY ? i => enBloque(i) || (i > 0 && enBloque(i - 1)) : () => true; // la fila de la estación i la usa algún tramo a rehacer
    const UNID = (L, rg) => { const out = []; for (const r of L) { const [a, b] = rg(r); if (!A2) { out.push([r, null, null]); continue; }
        // M8-C2: un tramo de superficie se arma por bloques (filas a..b del bloque; la última fila es la primera del bloque siguiente)
        let u = a; for (let i = a; i < b; i++) { const kb = BI[Math.min(i, n - 1)]; if (i + 1 === b || BI[Math.min(i + 1, n - 1)] !== kb) { if (!DIRTY || DIRTY.has(kb)) out.push([r, u, i + 1, kb]); u = i + 1; } } }
      return out; };
    const runs = [];
    for (let i = 0; i < segCount; i++) {
      const key = SURF[i], last = runs[runs.length - 1];
      const rt = !!(o.rutAt && o.rutAt(dist[i])); // huellones: tramo propio (malla de 21 columnas con surcos), el resto conserva sus franjas
      if (last && last.key === key && last.rt === rt) last.i1 = i; else runs.push({ key, i0: i, i1: i, rt });
    }
    const cnt = A2 ? () => '#' : counters(), meshes = []; // M8-C2: en la arquitectura 2 los números se ponen al final (arq2Nombres)
    const CF0 = () => A2 ? { next: () => '#' } : counterFrom(0);
    if (o.v7Temprano) Object.assign(o.v7Temprano, { lista: meshes, C, dist }); // M5-I7: la app recorta a la ventana las mallas ya terminadas mientras se arma el resto
    // ---------- Ripio físico: piedras 3D incrustadas en la calzada ----------
    // Las que sobresalen lo suficiente para mover la suspensión son mallas con nombre de superficie (1GRAVEL…):
    // en Assetto Corsa la malla visible ES la colisión, así que la piedra que se ve y la que toca la goma coinciden.
    // Forma de domo bajo (ancho ≥ 2,2 veces el alto), sin aristas verticales: el rayo de cada rueda sube y baja de a poco,
    // sin picos de colisión. La gravilla fina es sólo visual (sin colisión, se deja de dibujar a ~45 m).
    const STONY = { GRAVEL: 1, CLAY: 0.75, LOOSE: 1.3, STONY: 1.6, STONYL: 1.8, STONYN: 1.7, STONYB: 2.0, GRAVELN: 1.1, BANK: 1.5 }, stoneAmt = o.stones == null ? 1 : +o.stones, stoneGroups = new Map();
    const stats = { phys: 0, vis: 0, big: 0, physByZone: { huella: 0, centro: 0, entreHuellaYBorde: 0, banquina: 0, banco: 0 },
      cordon: { phys: 0, vis: 0, debris: 0, roots: 0, secs: 0, cuts: 0, crestMin: Infinity, crestMax: 0, baseMin: Infinity, baseMax: 0 } };
    // M5-I5: generación por sector (o.ventana): la gravilla VISUAL de un grupo de 100 m que no puede caer en el sector (ni en su halo)
    // se cuenta pero no se guarda (Contador): mismos grupos, nombres y orden que generando todo; la física no se toca.
    const VEN = o.ventana ? ventanaSector(C, dist, o.ventana) : null, fueraGrupo = (c, B = 100) => VEN && VEN.fueraD(c * B + B / 2, B / 2 + 30);
    const stoneMesh = (key, d) => { const c = Math.floor(CLB(d) / 100), gk = key + '|' + c; let m = stoneGroups.get(gk); // piedras FÍSICAS: grupos de 100 m (sin cambios)
      if (!m) { m = newMesh(`${cnt(key)}${key}`, 'stone'); m.ri = []; m.rs = []; m.stones = true; m.physStones = true; if (A2) m.blk = BLQ(c * 100); stoneGroups.set(gk, m); } return m; };
    // LAT-B T2 (16/12/2026): gravilla VISUAL por anillos. AC compara lodOut con la distancia al CENTRO de la malla: con grupos de 100 m
    // un grupo de lodOut 40 desaparecía entero con el auto encima de su punta. Ahora: piedritas < 4 cm en bloques de 25 m
    // (STONES_<c>, lodOut 24–32 m alternado por bloque para que no corten en línea, SIN sombra) y cantos ≥ 4 cm en bloques de 50 m
    // (STONES_G<c>, lodOut 45–55 m, con sombra). Más lejos una piedra de 2–4 cm mide < 1 px en 1080p: la textura del camino alcanza.
    const pebbleMesh = (d, r, pref = '', B0) => { const g = r >= PIEDRA.SOMBRA_R && !pref, B = B0 || (g ? PIEDRA.BLQ_GRANDE : PIEDRA.BLQ_FINA), c = Math.floor(CLB(d) / B), name = g ? `STONES_G${c}` : `STONES_${pref}${c}`, gk = 'V|' + name;
      let m = stoneGroups.get(gk);
      if (!m) { m = newMesh(name, 'stone'); m.ri = []; m.rs = []; m.stones = true; if (pref) m.cordonDetail = true; if (A2) m.blk = BLQ(c * B);
        m.lod = [0, g ? 45 + Math.round(20 * hash2(c, 1, 551)) / 2 : (pref ? 20 : 24) + Math.round(16 * hash2(c, pref ? 3 : 2, 552)) / 2]; if (!g) m.noShadow = true;
        if (fueraGrupo(c, B)) aContador(m); stoneGroups.set(gk, m); }
      return m; };
    // una piedra: centro + anillo medio + anillo exterior hundido (nc lados irregulares); p = cuánto sobresale, r = radio
    const putStone = (m, x, y, h, r, p, el, rot, sd, ri, rs, nc, inc) => { // inc(dx, dy) = cuánto sube el piso ahí (PHASE41, proyectos nuevos)
      const b = m.v.length, cr = Math.cos(rot), sr = Math.sin(rot), uo = (Math.floor(hash2(sd, 3, 501) * 4) + 0.5) / 4, vo = (Math.floor(hash2(sd, 4, 502) * 4) + 0.5) / 4, tilt = (hash2(sd, 5, 503) - 0.5) * 0.35 * p;
      const P = (lx, ly, z) => { lx *= el; const X = x + lx * cr - ly * sr, Y = y + lx * sr + ly * cr; m.v.push([X, Y, h + (inc ? inc(X - x, Y - y) : 0) + z + tilt * lx / Math.max(r, 1e-4)]); m.uv.push([uo + lx * 0.4, vo + ly * 0.4]); m.ri.push(ri); m.rs.push(rs); };
      const top = 0.85 + 0.3 * hash2(sd, 6, 504); P((hash2(sd, 7, 505) - 0.5) * r * 0.3, (hash2(sd, 8, 506) - 0.5) * r * 0.3, p * top);
      for (let k = 0; k < nc; k++) { const a = (k + 0.35 * (hash2(sd, k, 507) - 0.5)) / nc * 6.2832, q = 0.38 + 0.14 * hash2(sd, k, 508); P(Math.cos(a) * r * q, Math.sin(a) * r * q, p * (0.72 + 0.2 * hash2(sd, k, 509))); }
      for (let k = 0; k < nc; k++) { const a = (k + 0.5 + 0.4 * (hash2(sd, k, 510) - 0.5)) / nc * 6.2832, q = 0.9 + 0.25 * hash2(sd, k, 511); P(Math.cos(a) * r * q, Math.sin(a) * r * q, -0.006 - 0.006 * hash2(sd, k, 512)); }
      for (let k = 0; k < nc; k++) { const k1 = (k + 1) % nc; m.f.push([b, b + 1 + k, b + 1 + k1]); m.f.push([b + 1 + k, b + 1 + nc + k, b + 1 + k1]); m.f.push([b + 1 + k1, b + 1 + nc + k, b + 1 + nc + k1]); }
    };
    // gravilla visual (LAT-B T2): una de las PIEDRA.NVAR variantes reutilizadas (Core.varPiedra): < 3 cm 'fina' (7 vért./6 tri),
    // ≥ 3 cm 'canto' (13 vért./17 tri, la forma de la Etapa 5). Celda de textura, alargue y giro siguen saliendo del hash de cada piedra.
    const putPebble = (m, x, y, h, r, p, rot, sd, ri, rs, inc) => {
      const uo = (Math.floor(hash2(sd, 1, 520) * 4) + 0.5) / 4, vo = (Math.floor(hash2(sd, 2, 521) * 4) + 0.5) / 4, el = 0.7 + 0.5 * hash2(sd, 3, 526);
      ponerVarPiedra(m, varPiedra(r < PIEDRA.FINA_R ? 'fina' : 'canto', Math.floor(hash2(sd, 19, 542) * PIEDRA.NVAR)), x, y, h, r, p, el, rot, uo, vo, ri, rs, inc ? p * (0.25 + 0.3 * hash2(sd, 20, 543)) /* PHASE41: enterrada 25–55 % */ : 0, inc ? (dx, dy) => h + inc(dx, dy) : null);
    };
    const placeStones = (secs, key) => {
      const amt = STONY[key] * stoneAmt; if (!(amt > 0)) return;
      for (let k = 0; k + 1 < secs.length; k++) {
        const A = secs[k], B = secs[k + 1], dl = B.d - A.d; if (!(dl > 0.05) || A.cols.length !== B.cols.length) continue;
        const nC = A.cols.length, s0 = A.cols[0].s, s1 = A.cols[nC - 1].s, hw = (s1 - s0) / 2; if (!(hw > 1)) continue;
        const tw = Math.min(hw * 0.62, 0.78), di = o.relieve2 ? Math.round(A.d * 8) : Math.round(A.d * 2) /* PHASE41: hay filas cada 0,25 m en los pozos */;
        // PHASE41 (proyectos nuevos): cada piedra copia la inclinación del piso donde está. Con el borde a la altura del centro, en huellas, pozos y cordones
        // la mitad de abajo quedaba en el aire. inclinación = plano de la celda (dirección del camino y a lo ancho).
        const inc0 = !o.relieve2 ? null : (P, t, s) => { const e = 0.12, q = (a, b) => { const x = at(a, b); return x.h; }, t0 = Math.max(0, t - e / dl), t1 = Math.min(1, t + e / dl), sa = Math.max(s0, s - e), sb = Math.min(s1, s + e), gl = (q(t1, s) - q(t0, s)) / Math.max(0.02, (t1 - t0) * dl), gs = (q(t, sb) - q(t, sa)) / Math.max(0.02, sb - sa);
          const A0 = A.cols[0], A9 = A.cols[nC - 1], L = Math.hypot(A9.x - A0.x, A9.y - A0.y) || 1, nx = (A9.x - A0.x) / L, ny = (A9.y - A0.y) / L; return (dx, dy) => gs * (dx * nx + dy * ny) + gl * (dx * ny - dy * nx); };
        // altura de la calzada (con relieve) en (t a lo largo, s a lo ancho), interpolada en la grilla de la cinta
        const at = (t, s) => { let j = 0; while (j < nC - 2 && A.cols[j + 1].s < s) j++; const a0 = A.cols[j], a1 = A.cols[j + 1], b0 = B.cols[j], b1 = B.cols[j + 1], u = Math.max(0, Math.min(1, (s - a0.s) / ((a1.s - a0.s) || 1)));
          const L = (p, q) => p + (q - p) * u, ia = L(a0.i, a1.i), ib = L(b0.i, b1.i);
          // el cuadrado se parte en dos triángulos (no sabemos cuál diagonal): la altura más alta de las dos maneras, así nada queda enterrado
          const h1 = u > t ? a0.h + (a1.h - a0.h) * u + (b1.h - a1.h) * t : a0.h + (b0.h - a0.h) * t + (b1.h - b0.h) * u, h2 = u + t < 1 ? a0.h + (a1.h - a0.h) * u + (b0.h - a0.h) * t : b1.h + (b0.h - b1.h) * (1 - u) + (a1.h - b1.h) * (1 - t);
          return { x: L(a0.x, a1.x) * (1 - t) + L(b0.x, b1.x) * t, y: L(a0.y, a1.y) * (1 - t) + L(b0.y, b1.y) * t, h: o.relieve2 ? (h1 + h2) / 2 : Math.max(h1, h2), i: ia * (1 - t) + ib * t }; };
        for (let c = 0, nc = Math.ceil((s1 - s0) / 0.5); c < nc; c++) {
          const sc0 = s0 + c * 0.5;
          for (let q = 0; q < 6; q++) {
            const sd = hash2(di, c * 16 + q, 530) * 1e9 | 0, s = sc0 + 0.5 * hash2(di, c * 16 + q, 531), a = Math.abs(s), f = a / hw; if (a > hw - 0.12) continue;
            const bk = o.bankAt && !o.peralteAuto /* UX M9-B: acá bankAt es el peralte (la app lo pisa), no el banco de ripio */ ? o.bankAt(A.d + dl * 0.5, s, hw) : 0;   // Etapa 5: banco de ripio afuera de la curva (foto 6885): piedras sueltas encima y en el borde
            const zone = bk > 0.35 ? 'banco' : Math.abs(a - tw) < 0.3 ? 'huella' : f > 0.8 ? 'banquina' : a < tw ? 'centro' : 'entreHuellaYBorde';
            // densidad por m² — física / visual — según la zona (camino de camiones: huellas compactas, piedras sueltas a los costados)
            const D = { huella: [0.008, 0.5], centro: [0.06, 3.2] /* test233: el tránsito acumula ripio suelto entre las huellas */, entreHuellaYBorde: [0.07, 3.5], banquina: [0.22, 10], banco: [0.35 * bk, 30 * bk] }[zone], cell = 0.5 * dl / 6; // 6 intentos por celda
            const r0 = hash2(sd, 9, 532), t = hash2(sd, 10, 533), P = at(t, s); if (!P || !isFinite(P.h)) continue;
            // RODADAS (10/12): la gravilla VISUAL sale de las bandas que pisan las pasadas y se junta a sus costados (material desplazado,
            // en manchones: el labio varía a lo largo). Las piedras físicas no cambian (no se toca la física por un efecto visual).
            if (ROD && zone !== 'banco' && zone !== 'banquina') { const q = ROD.at(A.d + dl * t, s); D[1] = D[1] * (1 - 0.85 * q.comp) * (1 + 1.6 * q.lip); }
            if (r0 < D[0] * amt * cell) { // piedra que la goma toca
              const big = hash2(sd, 11, 534) < (zone === 'banquina' ? 0.07 : zone === 'banco' ? 0.06 * STONY[key] : zone === 'huella' ? 0 : 0.025);
              let r = Math.max(0.02, big ? 0.12 + 0.08 * hash2(sd, 12, 535) : 0.035 + (zone === 'banquina' || zone === 'banco' ? 0.05 : 0.03) * hash2(sd, 12, 535) ** 1.4); // Etapa 5: más chicas (foto 6885: 1–5 cm, alguna de 10–20)
              let p = r * (big ? 0.24 + 0.06 * hash2(sd, 13, 536) : 0.16 + 0.12 * hash2(sd, 13, 536));
              if (zone === 'huella') p = Math.min(p, 0.02); // las ruedas de los camiones las aplastaron
              p = Math.min(p, r * 0.3); // ancho ≥ 3,3 × alto: laderas de ~35° como máximo (sin picos de colisión)
              putStone(stoneMesh(key, A.d), P.x, P.y, P.h, r, p, 0.75 + 0.5 * hash2(sd, 14, 537), hash2(sd, 15, 538) * 6.283, sd, P.i, s, big ? 8 : 6, inc0 && inc0(P, t, s));
              stats.phys++; stats.physByZone[zone]++; if (big) stats.big++;
            } else if (r0 < (D[0] + D[1]) * amt * cell) { // gravilla visual
              if (o.stonesVis != null && o.stonesVis < 1 && hash2(sd, 17, 540) > o.stonesVis) continue; // tramo largo: menos gravilla VISUAL (la física, que siente la suspensión, no cambia)
              const r = 0.016 + (zone === 'banquina' || zone === 'banco' ? 0.044 : 0.026) * hash2(sd, 16, 539) ** 1.5; /* v16 (Claude 30/11, Lucas: 'las piedras son planas'): cantos de 3–12 cm, más en el borde (foto 7040) */ /* cantos de 2–7 cm (foto 6885) */ putPebble(pebbleMesh(A.d, r), P.x, P.y, P.h, r, r * (0.5 + 0.3 * hash2(sd, 17, 540)), hash2(sd, 18, 541) * 6.283, sd, P.i, s, inc0 && inc0(P, t, s)); stats.vis++;
            }
          }
        }
      }
    };
    // 11/12 (Lucas: «cortes de superficie rectos»): donde cambia el MATERIAL del camino, el límite ya no es una fila recta de lado a
    // lado: cada tramo se alarga unas filas y cada celda (0,5 m × 1/20 del ancho) queda del lado que le toca según una línea
    // desparejada (±hasta 3 m, nunca más de 1/3 del tramo más corto). Es la malla real de cada piso (misma foto, mismo relieve,
    // misma física): el borde físico también es irregular, como en un camino de verdad. Filas compartidas = mismos vértices (sin rajas).
    const JAG = o.limitesIrregulares !== false && !closed;
    const jagB = []; // jagB[r] = límite entre runs[r] y runs[r+1]
    if (JAG) for (let r = 0; r + 1 < runs.length; r++) { const A = runs[r], B = runs[r + 1];
      if (A.rt || B.rt || MAT[A.key] === MAT[B.key]) { jagB.push(null); continue; }
      const lenA = dist[A.i1 + 1] - dist[A.i0], lenB = dist[Math.min(n - 1, B.i1 + 1)] - dist[B.i0], amp = Math.min(3, lenA / 3, lenB / 3);
      if (amp < 0.6) { jagB.push(null); continue; }
      const d0 = dist[B.i0], sJ = A2 ? 1 + Math.round(d0 * 2) * 0.0137 : r + 1 /* M8-C2: semilla del borde por su distancia, no por el número de tramo */, h = k => { const v = Math.sin(sJ * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, p1 = 6.28 * h(1), p2 = 6.28 * h(2), p3 = 6.28 * h(3);
      // test301: con un término de 5,7 rad/m el borde salía en dientes de sierra. Ondas suaves (≈ 4–11 m) + ruido suave de ~1,5 m, poca amplitud
      const vn = x => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return h(10 + i) * (1 - t) + h(11 + i) * t; };
      jagB.push({ amp, at: sc => d0 + amp * (0.6 * Math.sin(0.55 * sc + p1) + 0.25 * Math.sin(1.4 * sc + p2) + 0.3 * (vn(sc / 1.5 + 7 * p3) - 0.5)) }); }
    for (let r = 0; r < runs.length; r++) { const run = runs[r];
      const pB = r > 0 ? jagB[r - 1] : null, nB = jagB[r] || null, ext = J => J ? Math.ceil(J.amp / step) + 1 : 0;
      run.j0 = Math.max(0, run.i0 - ext(pB)); run.j1 = Math.min(segCount - 1, run.i1 + ext(nB));
      run.own = (pB || nB) ? (dm, sc) => Math.min(pB ? dm - pB.at(sc) : 1e9, nB ? nB.at(sc) - dm : 1e9) : null; // ≥ 0: la celda es de este tramo
      run.dA = dist[run.i0]; run.dB = dist[Math.min(n - 1, run.i1 + 1)]; }
    // 12/12 piel visible del barro (ver SKINS arriba). Filas del tramo a ≥ (borde irregular + 0,5 m) de los tramos vecinos; cada fila
    // de 0,5 m se parte en 2 (0,25 m) y cada columna en 3 (~12 cm con 21 columnas): alcanza para el borde desmoronado y los grumos.
    // Si el relieve visual no difiere del físico (perfil sin profFis, o reliefAt que ignora c.vis) no se arma: el MUD queda como antes.
    let nPiel = 0, UK = null; // UK: M8-C2, bloque de la unidad que se arma
    const pielBarro = (run, secs, r) => { if (!o.reliefAt || !secs.length || secs[0].cols.length !== SCR.length) return null;
      const pB = r > 0 ? jagB[r - 1] : null, nB = jagB[r] || null, hayA = closed || r > 0, hayB = closed || r < runs.length - 1;
      const dS0 = run.dA + (hayA ? (pB ? pB.amp : 0) + 0.5 : 0), dS1 = run.dB - (hayB ? (nB ? nB.amp : 0) + 0.5 : 0);
      const okQ = q => secs[q] && !secs[q].skip && secs[q].cols.length === SCR.length && secs[q].d <= dS1 + 1e-6;
      let qa = 0; while (qa < secs.length && !(secs[qa].d >= dS0 - 1e-6 && okQ(qa))) qa++; let qb = qa; while (okQ(qb + 1)) qb++;
      if (qa >= secs.length || qb - qa < (A2 ? 1 : 16)) return null; for (let q = qa + 1; q <= qb; q++) if (secs[q].cols[0].i < secs[q - 1].cols[0].i) return null; // vuelta del circuito: sin piel
      const SUB = Math.max(1, Math.floor(63 / (SCR.length - 1))), RS = 2, NC = SUB * (SCR.length - 1) + 1, /* ribbonMeshes: ≤ 64 columnas */ dA = secs[qa].d, dB = secs[qb].d, FADE = 3;
      const fila = (A, B, t) => { const cols = []; for (let k = 0; k < NC; k++) { const j = Math.min(SCR.length - 2, Math.floor(k / SUB)), v = k / SUB - j, L = (P, f) => (P.cols[j][f] * (1 - v) + P.cols[j + 1][f] * v);
          const g = f => L(A, f) * (1 - t) + L(B, f) * t; cols.push({ x: g('x'), y: g('y'), u: g('u'), s: g('s'), sc: g('sc'), i: A.cols[0].i * (1 - t) + B.cols[0].i * t, ...(LAT2 ? { s0: g('s0') } : {}) }); }
        return { cols, d: A.d * (1 - t) + B.d * t, step: A.step / RS }; };
      const F = []; for (let q = qa; q < qb; q++) for (let r2 = 0; r2 < RS; r2++) F.push(fila(secs[q], secs[q + 1], r2 / RS)); F.push(fila(secs[qb], secs[qb], 0));
      const E = new Float32Array(F.length * NC), E0 = LAT2 && LAT2.toca(dA - step, dB + step) ? new Float32Array(F.length * NC) : null /* UX M2: el extra sin las ediciones de un lado (deciden con él los charcos) */; let mx = 0;
      for (let r2 = 0; r2 < F.length; r2++) { const q = F[r2], fi = q.cols[0].i, hw = Wat(fi) / 2, w0 = Math.max(0, Math.min(1, (q.d - dA) / FADE, (dB - q.d) / FADE)), w = w0 * w0 * (3 - 2 * w0); if (!w) continue;
        const c = ctxAt(q.d), cv = { ...c, vis: true };
        for (let k = 0; k < NC; k++) { const sc = q.cols[k].s; if (Math.abs(sc) >= hw - 0.01) continue; const e = (o.reliefAt(q.d, sc, hw, cv) - o.reliefAt(q.d, sc, hw, c)) * w; E[r2 * NC + k] = e; mx = Math.max(mx, Math.abs(e)); }
        if (E0) for (let k = 0; k < NC; k++) { const sc = q.cols[k].s0; if (Math.abs(sc) < hw - 0.01) E0[r2 * NC + k] = (o.reliefAt(q.d, sc, hw, cv) - o.reliefAt(q.d, sc, hw, c)) * w; } }
      if (mx < 1e-4) return null;
      const K = { R: Float64Array.from(F, q => q.cols[0].i), E, NC, SUB }; if (E0) K.E0 = E0; if (A2) K.blk = UK; SKINS.push(K);
      for (const q of F) for (const c of q.cols) c.h = meshHAt(q.d, c.i, c.s);
      const pc = { next: () => A2 ? 'OBJECTS_#_' : `OBJECTS_${++nPiel}_` };
      for (const m of ribbonMeshes(F, false, 'BARRO_SURCO', MAT[run.key], 7, pc, 300)) { m.road = true; m.pielBarro = true; meshes.push(m); }
      return { qa, qb }; };
    // M8-C3: por rango no se poda al empezar (las filas de los bloques a rehacer son justo las que se van a reusar); al terminar los
    // tramos se sacan solo las filas de los bloques rehechos que esta cuenta no usó (podarBloques)
    const guardaFila = A2 && DIRTY ? () => true : null; if (A2 && RLC) podarCache(RLC, guardaFila);
    const BCC = o.bandClass && o.cache && typeof o.bandClassFirma === 'function' ? bandasCache(o, guardaFila) : null; // ESTABILIDAD-LARGOS: ver bandasCache
    for (const [run, uA, uB, uK] of UNID(runs, r => [r.j0 != null ? r.j0 : r.i0, (r.j1 != null ? r.j1 : r.i1) + 1])) {
      yield 'tramos';
      let secs = [];
      const rutMode = !!run.rt;
      let prev = null;
      for (let i = uA != null ? uA : run.j0 != null ? run.j0 : run.i0; i <= (uB != null ? uB : (run.j1 != null ? run.j1 : run.i1) + 1); i++) { const cur = sec(i % n, 0, i >= n ? total : 0, rutMode);
        // GEO-06: sin relieve, las filas de 0,5 m se agregan solo entre las estaciones donde cae una edición puntual
        if (prev && (o.reliefAt || edRes)) { const sub = subSecs(prev, cur, edRows(prev.d, cur.d)).map(q => addEd(q, prev, cur)); if (o.reliefAt || sub.some(q => q.edR)) for (const q of sub) secs.push(addRelief(q)); }
        secs.push(prev = cur); if ((i & 63) === 63) yield 'secciones'; }
      if (o.reliefAt) { let nq = 0; for (const q of secs) { if (q.step === step) addRelief(q); if ((++nq & 255) === 0) yield 'relieve'; } }
      if (LAT2 && (o.reliefAt || rutMode)) for (const q of secs) sumaLat(q); // UX M2
      // Etapa 5: cada celda de la malla (0,5 m × 1/20 del ancho) toma la superficie de su franja: huella, normal, lomo/bordes
      // o banco. Una malla por superficie con sólo sus celdas (vértices de borde repetidos en la misma posición: sin rajas).
      // celdas enteras del tramo (las 4 esquinas adentro); las que corta el límite se recortan EXACTO por la línea (test300: con celdas
      // enteras el borde salía en escalones de 0,5 m). Mismo interpolado bilineal de la celda a los dos lados → sin rajas.
      const sOf = c => (c.s != null ? c.s : c.sc != null ? c.sc : 0), fC = (d, c) => run.own(d, sOf(c));
      const OWN = run.own ? (q, k, a0 = 0) => { const A = secs[q], B2 = secs[q + 1]; if (!A || !B2) return false; const K = k + a0, a1 = A.cols[K], a2 = A.cols[K + 1], b1 = B2.cols[K], b2 = B2.cols[K + 1];
        return !!(a1 && a2 && b1 && b2) && fC(A.d, a1) >= 0 && fC(A.d, a2) >= 0 && fC(B2.d, b1) >= 0 && fC(B2.d, b2) >= 0; } : null;
      const CLIP = (sel, matN) => { if (!run.own) return; const byKey = new Map();
        for (let q = 0; q + 1 < secs.length; q++) { const A = secs[q], B2 = secs[q + 1]; if (A.skip || B2.skip || A.cols.length !== B2.cols.length) continue;
          for (let k = 0; k + 1 < A.cols.length; k++) { const key = sel(q, k); if (!key) continue;
            const C4 = [A.cols[k], B2.cols[k], B2.cols[k + 1], A.cols[k + 1]], D4 = [A.d, B2.d, B2.d, A.d], F = C4.map((c, j) => fC(D4[j], c));
            if (F.every(x => x >= 0) || F.every(x => x < 0)) continue;
            const P = [[0, 0], [1, 0], [1, 1], [0, 1]], out = []; // (a a lo largo, b a lo ancho)
            for (let j = 0; j < 4; j++) { const j2 = (j + 1) % 4, f1 = F[j], f2 = F[j2]; if (f1 >= 0) out.push(P[j]); if ((f1 >= 0) !== (f2 >= 0)) { const t = f1 / (f1 - f2); out.push([P[j][0] + (P[j2][0] - P[j][0]) * t, P[j][1] + (P[j2][1] - P[j][1]) * t]); } }
            if (out.length < 3) continue; const bkC = A2 ? BKD((A.d + B2.d) / 2) : null, kC = A2 ? key + '|' + bkC : key; /* M8-C2: una malla por bloque */ let m = byKey.get(kC); if (!m) { m = newMesh(`${cnt(key)}${key}`, matN); m.ds = []; m.ri = []; m.rs = []; m.road = true; m.vk = new Map(); if (A2) m.blk = bkC; byKey.set(kC, m); }
            const bil = (a, b, f) => { const g = c => (c[f] != null ? c[f] : 0); return (g(C4[0]) * (1 - b) + g(C4[3]) * b) * (1 - a) + (g(C4[1]) * (1 - b) + g(C4[2]) * b) * a; };
            // Auditoría 14/12: los polígonos vecinos comparten vértice (antes cada polígono repetía los suyos: costuras sin
            // soldar dentro de la malla y el doble de vértices). Misma posición y mismo UV → mismo índice; no cambia la forma.
            const id = out.map(([a, b]) => { const d = A.d + (B2.d - A.d) * a, sc = sOf(C4[0]) * (1 - b) + sOf(C4[3]) * b;
              const p = [bil(a, b, 'x'), bil(a, b, 'y'), bil(a, b, 'h')], uv = [bil(a, b, 'u'), d / 7 * (UV_ASPECT[matN] || 1)];
              const kk = p.concat(uv).map(x => Math.round(x * 1e5)).join(','); let ix = m.vk.get(kk);
              if (ix == null) { ix = m.v.length; m.vk.set(kk, ix); m.v.push(p); m.uv.push(uv); m.ds.push([d, sc]); m.ri.push(bil(a, b, 'i')); m.rs.push(sc); }
              return ix; });
            for (let j = 1; j + 1 < id.length; j++) if (id[0] !== id[j] && id[j] !== id[j + 1] && id[0] !== id[j + 1]) m.f.push([id[0], id[j], id[j + 1]]); } }
        for (const m of byKey.values()) delete m.vk;
        for (const m of byKey.values()) if (m.f.length) meshes.push(m); };
      // UX M2 · camino liso (sin relieve: 5 columnas y una fila cada 2 m) con ediciones de un lado: la mitad tocada se arma con las columnas
      // y filas finas y la otra con las de siempre (mismos vértices). Se tocan en el eje, que es recto entre estaciones: sin rajas.
      const latM = LAT2 && !o.reliefAt && !rutMode && secs.length > 1 ? LAT2.lados(secs[0].d, secs[secs.length - 1].d) : 0;
      if (latM) { const lisas = secs, finas = []; let pv = null;
        for (const q of lisas) { if (q.step !== step) continue; const i = q.cols[0].i, cur = sec(i, 0, q.d - dist[i], false, true);
          if (pv) { const sub = subSecs(pv, cur, edRows(pv.d, cur.d)).map(r => addEd(r, pv, cur)); if (sub.some(r => r.edR) || LAT2.toca(pv.d, cur.d)) finas.push(...sub); } finas.push(pv = cur); }
        for (const q of finas) sumaLat(q);
        for (const bit of [2, 1]) { secs = latM & bit ? finas : lisas; const m2 = (secs[0].cols.length - 1) / 2, a = bit === 2 ? 0 : m2, b = a + m2;
          for (const m of ribbonMeshes(secs.map(q => ({ ...q, cols: q.cols.slice(a, b + 1) })), false, run.key, MAT[run.key], 7, { next: () => cnt(run.key) }, 1500, OWN ? (i, k) => OWN(i, k, a) : null)) { m.road = true; meshes.push(m); }
          CLIP((q, k) => k >= a && k < b ? run.key : null, MAT[run.key]); }
        secs = lisas; if (STONY[run.key]) placeStones(run.own ? secs.filter(q => q.d >= run.dA - 1e-6 && q.d <= run.dB + 1e-6) : secs, run.key);
        continue; }
      const core = run.own ? secs.filter(q => q.d >= run.dA - 1e-6 && q.d <= run.dB + 1e-6) : secs; // piedras: solo en el tramo propio
      const cellOK = o.bandClass && o.reliefAt /* sin relieve nunca se cumplía (5 columnas) */ && FAM[run.key] && !rutMode && secs.length && secs[0].cols.length === SCR.length;
      if (cellOK) { const CL = [];
        for (let q = 0; q + 1 < secs.length; q++) { const A = secs[q], B2 = secs[q + 1], dm = (A.d + B2.d) / 2, hw = W[A.cols[0].i | 0] / 2, row = '';
          // ESTABILIDAD-LARGOS (integración 20/12): con la caché de franjas (BCC) una fila cuyas entradas son IGUALES a las de la
          // reconstrucción anterior (mismo d, mismo medio ancho, mismas columnas y misma firma del estado que lee bandClass en d)
          // reusa sus clases: es el mismo resultado sin volver a evaluar la máscara (5 muestras por celda). Distinta: se calcula.
          let r2 = null, sm = null, fr = null;
          if (BCC) { sm = new Float64Array(A.cols.length - 1); for (let k = 0; k + 1 < A.cols.length; k++) sm[k] = (A.cols[k].s + A.cols[k + 1].s) / 2; fr = o.bandClassFirma(dm);
            const e = BCC.filas.get(dm); if (e && e.hw === hw && mismosNum(e.sm, sm) && mismosNum(e.fr, fr)) { r2 = e.r2; e.g = BCC.gen; BCC.usadas++; } }
          if (r2 == null) { r2 = ''; for (let k = 0; k + 1 < A.cols.length; k++) r2 += o.bandClass(dm, sm ? sm[k] : (A.cols[k].s + A.cols[k + 1].s) / 2, hw);
            if (BCC) { BCC.filas.set(dm, { hw, sm, fr, r2, g: BCC.gen }); BCC.hechas++; } }
          if (LAT2 && LAT2.toca(dm - 1e-6, dm + 1e-6)) { const k2 = latK(A.cols[0].i), em = ejeMuerto(A.cols[0].i); let r3 = ''; for (let k = 0; k + 1 < A.cols.length; k++) r3 += LAT2.clase(dm, (A.cols[k].s + A.cols[k + 1].s) / 2, hw, k2, em) || r2[k]; r2 = r3; } // UX M2: fondo firme y labio suelto del huellón de un lado (solo sus celdas)
          CL.push(r2); if ((q & 63) === 63) yield 'franjas'; }
        for (const X of ['T', 'N', 'L', 'B']) { const key = BKEY[FAM[run.key]][X]; if (!CL.some(r2 => r2.includes(X))) continue;
          for (const m of ribbonMeshes(secs, false, key, MAT[run.key], 7, { next: () => cnt(key) }, 1500, (i, k) => CL[i] && CL[i][k] === X && (!OWN || OWN(i, k)))) { m.road = true; meshes.push(m); } }
        CLIP((q, k) => CL[q] && CL[q][k] ? BKEY[FAM[run.key]][CL[q][k]] : null, MAT[run.key]);
        if (STONY[run.key]) placeStones(core, run.key);
        continue; }
      const LKr = run.key === 'MUD' ? 'MUD' : run.key === 'STONY' ? 'STONYL' : 'LOOSE';
      const bands = rutMode && secs.length && secs[0].cols.length === 21 ? [[0, 3, LKr], [3, 7, run.key], [7, 13, LKr], [13, 17, run.key], [17, 20, LKr]] // huellones: lomo y labios con ripio suelto (menos agarre), fondo firme
        : o.reliefAt && !rutMode && (run.key === 'GRAVEL' || run.key === 'CLAY' || run.key === 'STONY') && secs.length && secs[0].cols.length === SCR.length
        ? BANDS(run.key) : [[0, secs.length ? secs[0].cols.length - 1 : 0, run.key]];
      UK = uK; const SK = run.key === 'MUD' && !rutMode && bands.length === 1 ? pielBarro(run, secs, runs.indexOf(run)) : null; // filas [qa, qb) con piel visible
      // M3-FIS 15/12 (barro profundo): con o.barroProf > 0, el FONDO de las huellas del barro (bandas 3–7 y 13–17 de los huellones) pasa a
      // MUDDEEP (más resistencia, menos agarre: solo física, misma malla y textura 'mud'). Entrada y salida progresivas: las filas a menos
      // de o.barroRampa m (8) del borde del tramo siguen MUD → ripio → barro → barro profundo. Lomo y labios quedan MUD. Sin barroProf: igual que antes.
      const DEEP = run.key === 'MUD' && rutMode && bands.length === 5 && +o.barroProf > 0 ? Math.max(0, isFinite(+o.barroRampa) ? +o.barroRampa : 8) : -1;
      const enDeep = DEEP < 0 ? null : i => secs[i] && secs[i + 1] && secs[i].d - run.dA >= DEEP - 1e-6 && run.dB - secs[i + 1].d >= DEEP - 1e-6;
      // M3-HUE 15/12 (pedido de la PC: superficies_barro24 exportaba MUD sin MUDDEEP): los huellones que se ven en el barro casi siempre
      // NO son tramos con rutMode (esos salen solo con huellones al azar en pistas > 400 m, a mano o de Aguas Blancas) sino las rodadas
      // con perfil «barro» (rodadas.js) sobre la malla de una sola franja. Ahí el fondo de las huellas es la celda cuyo hundimiento FÍSICO
      // de las rodadas (ROD.dz, malla física) llega a BARRO_HONDO_M: esa celda pasa a MUDDEEP, con la misma rampa de o.barroRampa m en las
      // puntas del tramo. o.barroDeepK(d) (opcional, editor de huellones): intensidad del barro en d (0 = sin huellas → sin barro profundo).
      const BARRO_HONDO_M = 0.035, DEEPA = run.key === 'MUD' && !rutMode && bands.length === 1 && +o.barroProf > 0 && ROD && secs.length && secs[0].cols.length === SCR.length ? Math.max(0, isFinite(+o.barroRampa) ? +o.barroRampa : 8) : -1;
      const hondoC = new Map(), hondo = DEEPA < 0 ? null : (i, k) => { const key = i * 4096 + k; let v = hondoC.get(key); if (v !== undefined) return v;
        const A = secs[i], B2 = secs[i + 1]; v = false;
        if (A && B2 && A.cols[k + 1] && B2.cols[k + 1] && A.d - run.dA >= DEEPA - 1e-6 && run.dB - B2.d >= DEEPA - 1e-6) { const dm = (A.d + B2.d) / 2, sm = (A.cols[k].s + A.cols[k + 1].s + B2.cols[k].s + B2.cols[k + 1].s) / 4;
          const kb = typeof o.barroDeepK === 'function' ? o.barroDeepK(dm) : 1; v = kb > 0 && ROD.dz(dm, sm, true, false) * Math.min(1, kb) <= -BARRO_HONDO_M;
          if (!v && LAT2 && kb > 0 && LAT2.toca(dm - 1e-6, dm + 1e-6)) v = LAT2.clase(dm, sm, W[A.cols[0].i | 0] / 2, latK(A.cols[0].i), ejeMuerto(A.cols[0].i)) === 'T'; } // UX M2: fondo del huellón de un lado en el barro
        hondoC.set(key, v); return v; };
      for (const [a, b, key] of bands) { const part = bands.length > 1 ? secs.map(q => ({ ...q, cols: q.cols.slice(a, b + 1) })) : secs;
        const kp = OWN ? (i, k) => OWN(i, k, a) : null, enSK = i => SK && i >= SK.qa && i < SK.qb;
        if (hondo && key === run.key) { for (const [kk, sel] of [[key, (i, k) => !hondo(i, k)], ['MUDDEEP', hondo]]) {
            for (const m of ribbonMeshes(part, false, kk, MAT[run.key], 7, { next: () => cnt(kk) }, 1500, (i, k) => !enSK(i) && sel(i, k) && (!kp || kp(i, k)))) { m.road = true; meshes.push(m); }
            if (SK) for (const m of ribbonMeshes(part, false, kk, MAT[run.key], 7, { next: () => cnt(kk) }, 1500, (i, k) => enSK(i) && sel(i, k) && (!kp || kp(i, k)))) { m.road = true; m.physOnly = true; meshes.push(m); } }
          continue; }
        if (enDeep && key === run.key && (a === 3 || a === 13)) { for (const [kk, sel] of [[key, i => !enDeep(i)], ['MUDDEEP', enDeep]]) for (const m of ribbonMeshes(part, false, kk, MAT[run.key], 7, { next: () => cnt(kk) }, 1500, (i, k) => sel(i) && (!kp || kp(i, k)))) { m.road = true; meshes.push(m); } continue; }
        for (const m of ribbonMeshes(part, false, key, MAT[run.key], 7, { next: () => cnt(key) }, 1500, SK ? (i, k) => !enSK(i) && (!kp || kp(i, k)) : kp)) { m.road = true; meshes.push(m); }
        if (SK) for (const m of ribbonMeshes(part, false, key, MAT[run.key], 7, { next: () => cnt(key) }, 1500, (i, k) => enSK(i) && (!kp || kp(i, k)))) { m.road = true; m.physOnly = true; meshes.push(m); } }
      if (run.own) CLIP((q, k) => { for (const [a, b, key] of bands) if (k >= a && k < b) return (enDeep && key === run.key && (a === 3 || a === 13) && enDeep(q)) || (hondo && key === run.key && hondo(q, k)) ? 'MUDDEEP' : key; return null; }, MAT[run.key]);
      if (STONY[run.key] && !rutMode) placeStones(core, run.key);
    }
    for (const m of stoneGroups.values()) if (m.f.length) meshes.push(m);
    // costados: berma, cuneta y contratalud (o banquina y terraplén donde no hay cuneta)
    // dos cintas por costado: la zanja (o la berma) con su textura a lo ancho, y el talud de pasto con textura
    // a escala real (u = metros / 5), así el pasto no queda estirado en rayas
    const UD = [0, 0.06, 0.28, 0.4, 0.55, 0.64, 0.72, 0.82, 0.88, 0.95], UV = [0, 0.25, 0.6], CUT_D = 9, CUT_V = 2;
    // Etapa 7 · banda visual de cada costado (borde → cresta del cordón): malla más fina que la física, con terrones en el cordón y
    // UV por distancia REAL sobre la superficie (u = metros de superficie / SB_W, v = metros a lo largo / tramo de 80 m): no se estira en
    // las pendientes. La textura (sb_L_n / sb_R_n) la pinta la app con las texturas de las fotos, sin bloques ni cortes rectos.
    // v10: tile real de 1,5 m para TODAS las mallas de borde (cordón, cuneta, talud, banquina).
    // Antes el talud iba con u normalizada y v = d/7 → textura estirada en rayas largas.
    const EDGE_TILE = 1.5;
    // test28b (Claude 30/11, rechazo test27): las cintas de SUELO (ripio, canal, pared, banquina,
    // accesos) usan la MISMA foto del camino que la calzada (rbrPhotoBytes en app.js), que es un tile
    // de 8 m: sus UV tienen que repetir cada 8 m (no cada 1,5) para que el grano quede a la misma
    // escala y la cuneta continúe el piso sin salto de tamaño. El pasto sigue con sus tiles propios.
    const ROAD_TILE_M = 8;
    // v11: las bandas visibles sb_* usan textura 256x2048 (relación 8:1) y llevaban u = arco/bandW
    // pero v = 1 por tramo de 102 m → 40 px/m a lo ancho contra 20 px/m a lo largo (2x estirado, era
    // el "cordón estirado" que se ve en AC). Con v = d/(8*bandW) el tile físico es 8:1 como la textura
    // y queda 256/bandW px/m en las dos direcciones. v pasa de 1 a ~1,95 por tramo: el KN5 guarda UV
    // float32 y AC repite (no hay clamp), igual que loose/ditchwall que ya van con V hasta 315.
    const SB_ASPECT = 8;
    // v10: la banda visual cubre los 10 puntos del perfil (9 tramos): pie interior → cara → cresta doble → cara → pie exterior.
    // arcK sigue teniendo 6 umbrales ([0,1,2,3,4,9]) porque el pintado de sb_* y GrassFX espera exactamente 5 franjas.
    let SB_W = 6.4; const SB_P = 100, SB_M = 1.2, SUBK = [2, 2, 2, 2, 2, 2, 2, 2, 2], NSR = 4, sideBands = { L: [], R: [] }, SBWP = {}; // SBWP: M8-C2, arco máx. por pieza
    // M8-C2: UV final de las piezas de banda con su ancho propio (redondeado hacia arriba a 0,5 m, ≥ 6,4 m): la pintura (app) usa SB.Wp[pieza]
    const sbAnchoPieza = mat => Math.max(SB_W, Math.ceil(((SBWP[mat] || 0) * 1.02) / 0.5 - 1e-9) * 0.5);
    const sbUVArq2 = m => { const W = sbAnchoPieza(m.mat), v0 = m.__sbp * SB_P - SB_M, A = m.__a2uv; for (let k = 0, j = 0; k < A.length; k += 2, j++) m.uv[j] = [Math.min(0.999, A[k] / W), o.sbExactV ? (A[k + 1] - v0) / (SB_P + 2 * SB_M) : (A[k + 1] - v0) / (SB_ASPECT * W)]; delete m.__a2uv; delete m.__sbp; };
    function sideBand(inner, side, viejo) {
      const tag = side > 0 ? 'L' : 'R', rowsInfo = sideBands[tag], si = side > 0 ? 0 : 1, rows = [];
      const zEnd = inner.length ? Math.min(SUBK.length, inner[0].cols.length - 1) : SUBK.length; // = 9 con 10 columnas del perfil F
      for (let q = 0; q < inner.length; q++) { const cs = side > 0 ? inner[q].cols : inner[q].cols.slice().reverse(), i = cs[0].i, w = BTW[si][i] || { A: 0, B: 1, C: 0, D: 0 };
        const P = []; for (let k = 0; k < SUBK.length && k + 1 < cs.length; k++) for (let t = 0; t < SUBK[k]; t++) { const a = cs[k], b = cs[k + 1], u = t / SUBK[k]; P.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, h: a.h + (b.h - a.h) * u, z: k + u, e: a.e != null && b.e != null ? a.e + (b.e - a.e) * u : null }); }
        const cEnd = cs[zEnd];
        P.push({ x: cEnd.x, y: cEnd.y, h: cEnd.h, z: zEnd, e: cEnd.e != null ? cEnd.e : null });
        rows.push({ d: inner[q].d, P, w, old: !!(viejo && viejo(q)) }); }
      // Punto 3: el terrón visible no puede separarse más de ~5 cm de la malla física (antes 0,10-0,16 m);
      // con más amplitud, dos filas seguidas quedaban a >0,10 m con <0,3 m de separación lateral y la
      // auditoría por eje las cuenta como escalón >60°. El montículo y las piedras 3D no cambian.
      const amp = r => Math.min(0.05, r.w.A * (r.old ? 0.04 : 0.1) + r.w.B * 0.05 + r.w.C * (r.old ? 0.03 : 0.07)); // alto de los terrones (m), ESTIMADO_DE_FOTOS (6895-6899)
      // v10: la banda se pinta con ancho real = arco máximo del perfil. Antes se fijaba en 6,4 m y
      // el 4,5 % de los vértices con arco mayor quedaba clampado en u=0,999 → franja lisa/estirada.
      const rowArc = r => { let a = 0; for (let c = 1; c < r.P.length; c++) { const p = r.P[c - 1], q = r.P[c]; a += Math.hypot(q.x - p.x, q.y - p.y, q.h - p.h); } return a; };
      // margen del 2 %: el vértice más externo de la fila más ancha nunca debe clampase a u=0,999
      // (era una línea lisa/estirada justo en el borde de la franja).
      const bandW = A2 ? SB_W : Math.max(SB_W, Math.max(...rows.map(rowArc)) * 1.02); if (!A2) SB_W = Math.max(SB_W, bandW);
      const ARC = A2 ? rows.map(rowArc) : null; // M8-C2: ancho de textura POR PIEZA de 100 m (SBWP), no el máximo de todo lo anterior
      const pieces = new Map(), piece = p => { let m = pieces.get(p); if (!m) { m = newMesh(`SIDEVIS_${tag}_${p}`, `sb_${tag}_${p}`); m.sideVis = true; m.map = new Map(); if (A2) { m.blk = BLQ(p * SB_P); m.__sbp = p; m.__a2uv = []; } pieces.set(p, m); } return m; };
      let prev = null;
      // PHASE41 (proyectos nuevos) · fundido cuneta → talud: las caras de afuera de la banda se repiten con el pasto del talud (material fade_i_<tipo>, mezcla real)
      // y se apagan hacia el camino en 0,9–1,9 m (ancho variable). Mismos vértices + 8 mm: apoya siempre en la banda. Antes el corte banda/talud era una
      // línea recta: el fundido GBAND se arma pero el KN5 no lo lleva (app.js, filtro del modo foto).
      const FUN = new Map(), fund = (d, mt) => { const k = Math.floor(CLB(d) / SB_P) + '|' + mt; let m = FUN.get(k); if (!m) { m = newMesh(`SIDEVIS_BLEND_BT${tag}_${mt}_${Math.floor(CLB(d) / SB_P)}_${Math.round(inner[0].d)}`, 'fade_i_' + mt); m.sideVis = true; m.blend = true; m.map = new Map(); if (A2) m.blk = BLQ(Math.floor(CLB(d) / SB_P) * SB_P); FUN.set(k, m); } return m; }, fundR = d => { const k = 'R|' + Math.floor(CLB(d) / SB_P); let m = FUN.get(k); if (!m) { m = newMesh(`SIDEVIS_BLEND_RB${side > 0 ? 'R' : 'L'}_${Math.floor(CLB(d) / SB_P)}_${Math.round(inner[0].d)}`, 'fade_i_road'); m.sideVis = true; m.blend = true; m.map = new Map(); if (A2) m.blk = BLQ(Math.floor(CLB(d) / SB_P) * SB_P); FUN.set(k, m); } return m; }, anchoR = d => 0.9 + 1.1 * fnz(d / 9.1, side * 431 + 11), anchoF = d => 0.9 + 1.0 * (0.6 * fnz(d / 7.1, side * 521 + 3) + 0.4 * fnz(d / 2.3, side * 527 + 9));
      for (let q = 0; q < rows.length - 1; q++) { const A = rows[q], B = rows[q + 1]; if (B.d - A.d > 6) { prev = null; continue; }
        for (let r = 0; r < NSR; r++) { const u0 = r / NSR, u1 = (r + 1) / NSR, dm = A.d + (B.d - A.d) * (u0 + u1) / 2, p = Math.floor(CLB(dm) / SB_P), m = piece(p), v0 = p * SB_P - SB_M;
          if (A2) { const kW = m.mat; SBWP[kW] = Math.max(SBWP[kW] || 0, ARC[q], ARC[q + 1]); }
          const row = uu => { const d = A.d + (B.d - A.d) * uu, ww = uu < 0.5 ? A : B, am = amp(A) * (1 - uu) + amp(B) * uu, out = []; let arc = 0, last = null;
            for (let c = 0; c < A.P.length; c++) { const a = A.P[c], b = B.P[c], x = a.x + (b.x - a.x) * uu, y = a.y + (b.y - a.y) * uu; let h = a.h + (b.h - a.h) * uu; const z = a.z;
              if (last) arc += Math.hypot(x - last[0], y - last[1], h - last[2]); last = [x, y, h];
              // terrones: en ambas caras del cordón (z 4..9, antes sólo z 4..5) y un poco en el canal; bajan a cero en el pie exterior
              const zf = z >= 4 && z <= zEnd ? Math.sin(Math.min(1, (z - 4) / 2) * Math.PI * 0.92) * Math.max(0, Math.min(1, (zEnd - z) / 1.2))
                : z >= 2 && z < 4 ? 0.15 : 0;
              if (zf > 0 && am > 0) h += am * zf * (clodN(d, arc, side) - 0.45);
              // LAT-C T4: relieve del talud (solo visual, ≥ 0) en la cara exterior que cae dentro de la banda (pared de B, pasto de D, subida
              // después del cordón): misma función que la malla SIDEVIS_TALUD y que taludAt; cero hasta el inicio de la cara y en el pie exterior.
              if (TALF && a.e != null && b.e != null) h += relieveAt(d, a.e + (b.e - a.e) * uu, side);
              // S2: separa el proxy visual de la calzada 1,2 cm en los primeros 30 cm; la colisión
              // (ribbon physOnly) queda en la altura real. Así no compiten dos mallas casi coplanarias.
              if (arc < 0.3 && !o.relieve2 /* PHASE41: sin el escalón de 1,2 cm en el borde de la calzada; la física es invisible y no compite */) h += 0.012 * (1 - arc / 0.3);
              out.push({ x, y, h, d, arc }); }
            return out; };
          const ra = row(u0), rb = row(u1), key = (uu, c) => Math.round((A.d + (B.d - A.d) * uu) * 1000) * 64 + c;
          const vid = (rr, uu, c) => { const k = key(uu, c); if (m.map.has(k)) return m.map.get(k); const pt = rr[c]; m.v.push([pt.x, pt.y, pt.h]); m.uv.push([Math.min(0.999, pt.arc / bandW), o.sbExactV ? (pt.d - v0) / (SB_P + 2 * SB_M) : (pt.d - v0) / (SB_ASPECT * bandW)]); if (A2) m.__a2uv.push(pt.arc, pt.d); /* test203: con sbExactV la V coincide con el pintado (antes 2× y repetida) */ m.map.set(k, m.v.length - 1); return m.v.length - 1; };
          for (let c = 0; c < A.P.length - 1; c++) { const a = vid(ra, u0, c), b = vid(rb, u1, c), cc = vid(rb, u1, c + 1), dd = vid(ra, u0, c + 1); if (side > 0) m.f.push([a, b, cc], [a, cc, dd]); else m.f.push([a, cc, b], [a, dd, cc]); }
          if (o.relieve2 && o.fade !== false) { const M = fund(dm, (o.sideMatAt && o.sideMatAt(A.d, side)) || 'grass'), fa = ra[ra.length - 1].arc, fb = rb[rb.length - 1].arc, wa = Math.min(anchoF(ra[0].d), 0.7 * fa), wb = Math.min(anchoF(rb[0].d), 0.7 * fb);
            const V = (rr, uu, c, ft, w) => { const k = key(uu, c); if (M.map.has(k)) return M.map.get(k); const pt = rr[c]; M.v.push([pt.x, pt.y, pt.h + 0.008]); M.uv.push([0.03 + 0.89 * Math.min(1, (ft - pt.arc) / Math.max(0.2, w)) /* lejos de los bordes: AC repite la textura y en los mips se colaba el otro lado */, pt.d / 6]); M.map.set(k, M.v.length - 1); return M.v.length - 1; };
            // y del otro lado, el ripio de la calzada sobre la banquina (antes una franja aparte: la banda asomaba 1–2 mm a 10 cm del borde y quedaba una línea recta)
            { const R = fundR(dm), wra = Math.min(anchoR(ra[0].d), 0.6 * fa), wrb = Math.min(anchoR(rb[0].d), 0.6 * fb), Vr = (rr, uu, c, w) => { const k = key(uu, c); if (R.map.has(k)) return R.map.get(k); const pt = rr[c]; R.v.push([pt.x, pt.y, pt.h + 0.01]); R.uv.push([0.03 + 0.89 * Math.min(1, pt.arc / Math.max(0.2, w)), pt.d / 8]); R.map.set(k, R.v.length - 1); return R.v.length - 1; };
              for (let c = 0; c < A.P.length - 1; c++) { if (ra[c].arc >= wra && rb[c].arc >= wrb) break; const a = Vr(ra, u0, c, wra), b = Vr(rb, u1, c, wrb), cc = Vr(rb, u1, c + 1, wrb), dd = Vr(ra, u0, c + 1, wra); if (side > 0) R.f.push([a, b, cc], [a, cc, dd]); else R.f.push([a, cc, b], [a, dd, cc]); } }
            for (let c = 0; c < A.P.length - 1; c++) { if (fa - ra[c + 1].arc >= wa && fb - rb[c + 1].arc >= wb) continue; const a = V(ra, u0, c, fa, wa), b = V(rb, u1, c, fb, wb), cc = V(rb, u1, c + 1, fb, wb), dd = V(ra, u0, c + 1, fa, wa); if (side > 0) M.f.push([a, b, cc], [a, cc, dd]); else M.f.push([a, cc, b], [a, dd, cc]); } } } }
      for (const m of FUN.values()) { delete m.map; if (m.f.length) meshes.push(m); }
      // 6 umbrales para las 5 franjas que esperan sb_* y GrassFX: 0, ripio, ripio, canal, canal y PIE EXTERIOR del cordón (z=9).
      // Para perfiles heredados con menos puntos se usan sus puntos finales, pero el conteo sigue siendo 6.
      const AK_Z = [1, 2, 3, 4, zEnd];
      for (const r of rows) { const arcK = [0]; let arc = 0; for (let c = 1; c < r.P.length; c++) { const a = r.P[c - 1], b = r.P[c]; arc += Math.hypot(b.x - a.x, b.y - a.y, b.h - a.h); if (AK_Z.indexOf(b.z) >= 0 || c === r.P.length - 1) arcK.push(arc); }
        rowsInfo.push(A2 ? { d: r.d, arcK, w: r.w, old: r.old, b: UK } : { d: r.d, arcK, w: r.w, old: r.old }); }
      for (const m of pieces.values()) { delete m.map; if (m.f.length) meshes.push(m); }
    }

    // ===== TAREA F2 · detalle del CORDÓN TRIANGULAR (fotos 6970/6972 + captura 6940) =====
    // La forma (camino → ripio suelto → cordón → baja al monte) ya está en SP y en la colisión.
    // Lo que faltaba era el DETALLE: cara lisa/oscura/estirada y arista recta. Se agregan
    // piedras y terrones 3D al pie y en la cara (visibles y con colisión, como el ripio de la
    // calzada), ramas/hojas/raíces y rastreras del lado del monte (proxy liviano) y una cresta
    // quebrada. Todo se calcula sobre los MISMOS puntos SP: no hay detalle flotante ni una
    // colisión distinta de lo que se dibuja. La cuneta honda (B) sigue siendo otro tipo A/B/C/D.
    const CD = PF0.cordon || {};
    const CDET = {
      piePorM: cnum(CD.piedras_al_pie_por_m ?? 0.55, 0.55, 0, 4),
      rMin: cnum((CD.piedras_radio_m || [0.04, 0.14])[0], 0.04, 0.01, 0.3),
      rMax: cnum((CD.piedras_radio_m || [0.04, 0.14])[1], 0.14, 0.02, 0.4),
      ramasPorM: cnum(CD.ramas_por_m ?? 0.35, 0.35, 0, 2),
    };
    const CDET_ST = stats.cordon;
    const cordonMesh = (key, d, phys) => { // mallas propias: no mezclar con las piedras de la calzada
      const c = Math.floor(CLB(d) / 100), gk = 'C' + (phys ? key : 'V') + '|' + c;
      let m = stoneGroups.get(gk);
      if (!m) { const mat = phys && key === 'ditchwall' ? 'ditchwall' : 'stone';
        // el nombre va en MAYÚSCULAS porque AC lo usa como clave de superficie en surfaces.ini
        const surf = phys && key === 'ditchwall' ? 'DITCH' : key;
        m = newMesh(phys ? `${cnt(surf)}${surf}` : `STONES_C${c}`, mat);
        m.ri = []; m.rs = []; m.stones = true; m.cordonDetail = true;
        if (phys) m.physStones = true; else m.lod = [0, 25]; if (A2) m.blk = BLQ(c * 100);
        if (!phys && fueraGrupo(c)) aContador(m); // M5-I5
        stoneGroups.set(gk, m); }
      return m;
    };
    const debris = new Map();
    const debrisMesh = (side, pz) => { const tag = side > 0 ? 'L' : 'R', k = tag + '|' + pz;
      // LAT-D T8 (16/12/2026): bloques de 25 m (antes 100 m con lodOut 30: AC mide al CENTRO de la malla, así que con el auto en la
      // punta de un bloque las hojas de al lado no se dibujaban y aparecían de golpe a 30 m del centro). Mismo anillo que la gravilla
      // del cordón (STONES_C, 25 m, 20–28 m): lodOut 24–32 m alternado por bloque para que no corten en línea.
      let m = debris.get(k); if (!m) { m = newMesh(`SIDEVIS_CORDON_${tag}_${pz}`, 'grass'); if (A2) m.blk = BLQ(pz * PIEDRA.BLQ_FINA); m.sideVis = true; m.lod = [0, 24 + Math.round(16 * hash2(pz, side > 0 ? 1 : 2, 553)) / 2]; m.cordonDetail = true; debris.set(k, m); } return m; };
    if (A2 && DIRTY) for (const CC of [RLC, BCC]) if (CC) for (const [k, e] of CC.filas) if (e.g < CC.gen && DIRTY.has(BKD(k))) CC.filas.delete(k); // M8-C3 (ver guardaFila)
    yield 'cordón';
    // REABRIR-40KM (22/12): cede el hilo cada 128 estaciones (acá, en los costados y en las huellas corrían varios segundos seguidos: con la
    // memoria al límite el guardia de la página no llegaba a mirar). La cuenta no cambia.
    for (let i = 0; i < n; i++) if (((i & 127) !== 127 || (yield 'cordón', true)) && enBloque(i)) for (const side of [1, -1]) { // M8-C2: con o.rango solo las estaciones de los bloques a rehacer
      const si = side > 0 ? 0 : 1, sp = SP[i][si], P = sp.pts, w = BTW[si][i] || {};
      // El detalle nuevo usa k4/k6/k9 del perfil F. Las ramas heredadas (sin cuneta, o con un
      // corte que la anula) tienen solo 8 puntos: no tienen cresta indexable y se omiten.
      const peso = (w.A || 0) + (w.C || 0); if (!BR || peso < 0.35 || P.length < 10) continue;
      const cf = CF[si][i] ?? 1;
      if (cf < 0.15) { CDET_ST.cuts++; continue; }       // corte real: el triángulo desaparece
      // v10: pie interior k4, cresta redondeada k6/k7, pie exterior k9 (antes 4/5/6)
      // Fase 3 (CDET, regresión): con el perfil denso K2 (25/26 puntos) k4/k6/k9 caen en la primera cara. Se buscan por
      // geometría: cresta = punto más alto antes del faldón de 2 puntos; pies = lo más bajo a cada lado.
      const Lc = P.length - 2; let kC = 2; for (let k = 2; k < Lc; k++) if (P[k][1] > P[kC][1]) kC = k;
      let kI = kC; while (kI > 1 && P[kI - 1][1] <= P[kI][1]) kI--;
      let kO = kC; while (kO + 1 < Lc && P[kO + 1][1] <= P[kO][1]) kO++;
      const pI = P[kI], pC = P[kC], pO = P[kO], base = pO[0] - pI[0], crest = pC[1] - Math.max(pI[1], pO[1]);
      if (!(base > 0.4) || crest < 0.08) continue;
      CDET_ST.secs++;
      if (cf > 0.9 && crest > 0.12) { // descarta los cortes (gap=0,2): el triángulo aplanado no es un cordón medible
        CDET_ST.crestMin = Math.min(CDET_ST.crestMin, crest); CDET_ST.crestMax = Math.max(CDET_ST.crestMax, crest);
        CDET_ST.baseMin = Math.min(CDET_ST.baseMin, base); CDET_ST.baseMax = Math.max(CDET_ST.baseMax, base);
      }
      const d = dist[i], hw = W[i] / 2, tx = T[i][0], ty = T[i][1], ang = Math.atan2(ty, tx);
      const xy = e => pos(i, side * (hw + e));
      const hAt = e => { if (e <= P[0][0]) return P[0][1];
        for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / Math.max(1e-6, P[k][0] - P[k - 1][0]); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; }
        return P[P.length - 1][1]; };
      const place = (e, q, sal) => {
        const sd = hash2(i * 17 + q, side * 137 + q, 733) * 1e9 | 0;
        if (hash2(sd, 1, 734) > Math.min(1, peso * cf * sal)) return null;
        const [x, y] = xy(e), h = hAt(e) - 0.012;
        return { sd, x, y, h, ri: i + hash2(sd, 2, 735), rs: side * (hw + e) };
      };
      // piedras/terrones en la cara y al pie: los grandes son colisión real (AC: malla visible = colisión)
      for (let q = 0; q < 3; q++) {
        const u = 0.12 + 0.78 * hash2(i * 17 + q, side * 139, 741);
        const pl = place(pI[0] + u * (pO[0] - pI[0]), q, q === 2 ? 0.55 : 0.85); if (!pl) continue;
        const r = CDET.rMin + (CDET.rMax - CDET.rMin) * hash2(pl.sd, 3, 742) ** 1.7;
        const p = Math.min(r * 0.3, r * (0.16 + 0.12 * hash2(pl.sd, 4, 743)));
        putStone(cordonMesh('STONYL', d, true), pl.x, pl.y, pl.h, r, p, 0.72 + 0.5 * hash2(pl.sd, 5, 744), ang + (hash2(pl.sd, 6, 745) - 0.5) * 1.6, pl.sd, pl.ri, pl.rs, 5 + (hash2(pl.sd, 7, 746) > 0.5 ? 1 : 0));
        CDET_ST.phys++;
      }
      const nf = Math.round(CDET.piePorM * step * peso * cf);
      for (let q = 0; q < nf; q++) {
        const outer = hash2(i * 19 + q, side * 149, 751) < 0.45;
        const e = (outer ? pO[0] : pI[0]) + (hash2(i * 19 + q, side * 151, 752) - 0.5) * 0.55;
        const pl = place(e, 10 + q, 1); if (!pl) continue;
        const r = CDET.rMin + (CDET.rMax - CDET.rMin) * hash2(pl.sd, 3, 753) ** 1.4;
        const p = Math.min(r * 0.3, r * (0.15 + 0.1 * hash2(pl.sd, 4, 754)));
        putStone(cordonMesh('STONYL', d, true), pl.x, pl.y, pl.h, r, p, 0.8 + 0.5 * hash2(pl.sd, 5, 755), hash2(pl.sd, 6, 756) * 6.283, pl.sd, pl.ri, pl.rs, 6);
        CDET_ST.phys++;
      }
      // gravilla fina (sólo visual) para que la cara no quede lisa entre piedras grandes
      for (let q = 0; q < 4; q++) {
        const u = hash2(i * 23 + q, side * 157, 761);
        const pl = place(pI[0] + u * (pO[0] - pI[0]), 20 + q, 0.8); if (!pl) continue;
        const r = 0.012 + 0.018 * hash2(pl.sd, 3, 762);
        putPebble(pebbleMesh(d, r, 'C', PIEDRA.BLQ_FINA), pl.x, pl.y, pl.h, r, r * (0.3 + 0.25 * hash2(pl.sd, 4, 763)), hash2(pl.sd, 5, 764) * 6.283, pl.sd, pl.ri, pl.rs);
        CDET_ST.vis++;
      }
      // lado del monte: raíces/rastreras alargadas (también tocan la goma) y hojas/ramitas livianas
      const nr = Math.round(CDET.ramasPorM * step * peso * cf);
      for (let q = 0; q < nr + 1; q++) {
        const sd = hash2(i * 29 + q, side * 163, 771) * 1e9 | 0;
        if (hash2(sd, 1, 772) > Math.min(1, CDET.ramasPorM * step * peso * cf)) continue;
        const e = pO[0] + 0.15 + 1.35 * hash2(sd, 2, 773), [x, y] = xy(e), r = 0.055 + 0.075 * hash2(sd, 3, 774);
        putStone(cordonMesh('ditchwall', d, true), x, y, hAt(e) - 0.01, r, Math.min(0.035, r * (0.18 + 0.1 * hash2(sd, 4, 775))),
          2.5 + 2.5 * hash2(sd, 5, 776), ang + (hash2(sd, 6, 777) - 0.5) * 1.2, sd, i + 0.5, side * (hw + e), 5);
        CDET_ST.roots++;
      }
      for (let q = 0; q < 2; q++) {
        const sd = hash2(i * 31 + q, side * 167, 781) * 1e9 | 0;
        if (hash2(sd, 1, 782) > Math.min(1, 0.8 * peso * cf)) continue;
        const e = pO[0] + 0.2 + 1.5 * hash2(sd, 2, 783), len = 0.16 + 0.55 * hash2(sd, 3, 784), wid = 0.02 + 0.07 * hash2(sd, 4, 785);
        const m = debrisMesh(side, Math.floor(CLB(d) / PIEDRA.BLQ_FINA));
        const card = (eeCenter, lw, ll, lift) => { const b = m.v.length;
          for (const [a, c2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const ee = eeCenter + c2 * lw / 2, [x0, y0] = xy(ee);
            m.v.push([x0 + tx * a * ll / 2, y0 + ty * a * ll / 2, hAt(ee) + lift]);
            m.uv.push([a < 0 ? 0 : 1, c2 < 0 ? 0 : 1]);
          }
          m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); CDET_ST.debris++; };
        card(e, wid, len, 0.008);                                                      // rama/hoja angosta
        card(e + 0.1 + 0.12 * hash2(sd, 5, 786), 0.12 + 0.18 * hash2(sd, 6, 787),
          0.1 + 0.14 * hash2(sd, 7, 788), 0.006);                                       // rastrera de hoja redonda sobre el polvo
      }
    }
    for (const m of stoneGroups.values()) if (m.cordonDetail && m.f.length && meshes.indexOf(m) < 0) meshes.push(m);
    for (const m of debris.values()) if (m.f.length) meshes.push(m);

    // ===== LAT-C T4 · talud natural, ALTA frecuencia (solo visual) =====
    // Malla SIDEVIS_TALUD_<L|R>_<bloque de 40 m>[_<mat>] (visual, sin sombra como toda SIDEVIS: la sombra del talud la sigue tirando
    // la cinta física, que queda debajo y visible) sobre la cinta exterior del costado (pie exterior de la banda → pie del terreno):
    // columnas cada 0,3 m a lo ancho y filas cada ~0,33 m a lo largo, relieve de terrones/matas de tierra SIEMPRE por encima de la
    // superficie física (+0,6–1,6 cm de separación + 0–5 cm cerca del pie, hasta 15 cm pasada la cresta). Cero en los dos bordes (se
    // cose con la banda y con el terreno). Sin colisión (nombre sin número, como toda SIDEVIS). lodOut 70–85 m (alternado por bloque): más lejos se ve la
    // cinta física de siempre (nivel intermedio). UV = metros / tile de la cinta (mismo material y misma escala que
    // la cinta: si cambia GRASS_TILE cambian las dos). o.taludFino === false no la genera.
    const TALROW = [[], []], TALB = TALUD_FINO.BLQ, talMeshes = new Map();
    const sst2 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const rowAt = (R, e) => { const c = R.cols; if (e <= c[0].e) return { ...c[0], k: 0, t: 0 }; for (let k = 1; k < c.length; k++) if (e <= c[k].e) { const t = (e - c[k - 1].e) / Math.max(1e-6, c[k].e - c[k - 1].e), a = c[k - 1], b = c[k];
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, e, k, t, sl: (b.h - a.h) / Math.max(1e-6, b.e - a.e) }; } const z = c[c.length - 1]; return { ...z, k: c.length - 1, t: 1 }; };
    const arcAt = (R, e) => { const c = R.cols; let A = R.arcC; if (!A) { A = R.arcC = [0]; for (let k = 1; k < c.length; k++) A.push(A[k - 1] + Math.hypot(c[k].x - c[k - 1].x, c[k].y - c[k - 1].y, c[k].h - c[k - 1].h)); }
      for (let k = 1; k < c.length; k++) if (e <= c[k].e) { const t = Math.max(0, (e - c[k - 1].e) / Math.max(1e-6, c[k].e - c[k - 1].e)); return A[k - 1] + (A[k] - A[k - 1]) * t; } return A[A.length - 1]; };
    const crestE = R => { let b = 0; for (let k = 1; k < R.cols.length; k++) if (R.cols[k].h > R.cols[b].h) b = k; return R.cols[b].e; };
    // relieve visual (m, ≥ 0) en (d global, e, lado) dentro de una fila [e0, e1] con cresta en eC
    const taludRelieve = (d, e, side, e0, e1, eC) => {
      const env = sst2((e - e0) / 0.4) * sst2((e1 - e) / 0.4); if (env <= 0) return 0;
      const s = side > 0 ? 611 : 617, nz = 0.5 * vn2c(d / 0.95 + 0.17, e / 0.8, s) + 0.3 * vn2c(d / 2.4 + 0.41, e / 1.9, s + 1) + 0.2 * vn2c(d / 5.5, e / 3.7 + 0.29, s + 2);
      const amp = 0.05 + 0.10 * sst2((e - eC + 0.2) / 1.0); // 5 cm junto a la cuneta / banquina, 15 cm pasada la cresta
      // terrones / champas: lomitas de 0,7–2 m separadas por suelo plano (no un ondulado parejo); el ruido grande (5 m) agrupa
      return (0.006 * Math.min(1, env * 5) + 0.010 * env) + amp * env * sst2((nz - 0.36) / 0.38);
    };
    // relieveAt(d, e, lado): relieve visual (m, ≥ 0) del costado en (d global, e). Dos zonas con la MISMA función taludRelieve:
    //  · talud de afuera de la banda (malla SIDEVIS_TALUD, filas TALROW): [e0, e1] = pie exterior de la banda → pie del terreno;
    //  · cara del talud DENTRO de la banda visual (pared de B, pasto de D, subida tras el cordón): [eTal, e0], solo donde hay banda.
    // Cero en la calzada, la franja, el canal y el cordón (e ≤ eTal) y en las costuras (e0, e1). Lo usan la banda, la malla fina,
    // los fundidos que van encima y taludAt.
    const BANDROW = [[], []], crestC = [[], []];
    const crestTal = (si, i) => { let c = crestC[si][i]; if (c !== undefined) return c; const sp = SP[i][si], eT = sp.eTal; c = null;
      if (eT != null) { let hb = -Infinity; for (const q of sp.pts) if (q[0] >= eT && q[1] > hb) { hb = q[1]; c = q[0]; } } crestC[si][i] = c; return c; };
    const talIdx = d => { if (!(d >= dist[0]) || !(d <= dist[n - 1] + (closed ? step : 0))) return null;
      let lo = 0, hi = n - 1; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (dist[md] <= d) lo = md; else hi = md; }
      const i = lo, j = closed ? (i + 1) % n : Math.min(n - 1, i + 1), dj = j === 0 && closed ? total : dist[j];
      return { i, j, t: dj > dist[i] ? Math.max(0, Math.min(1, (d - dist[i]) / (dj - dist[i]))) : 0 }; };
    const relieveAt = (d, e, lado) => {
      if (!TALF) return 0; const I = talIdx(d); if (!I) return 0; const si = lado > 0 ? 0 : 1, { i, t } = I, j = A2 && t === 0 ? i : I.j /* M8-C2: en la estación misma no hace falta la fila siguiente (que el bloque de al lado todavía no armó): mismo valor */, A = TALROW[si][i], B = TALROW[si][j]; if (!A || !B) return 0;
      const e0 = A.cols[0].e + (B.cols[0].e - A.cols[0].e) * t, eA1 = A.cols[A.cols.length - 1].e, e1 = eA1 + (B.cols[B.cols.length - 1].e - eA1) * t;
      if (e >= e0) return e > e1 ? 0 : taludRelieve(d, e, lado, e0, e1, crestE(A) + (crestE(B) - crestE(A)) * t);
      if (!BANDROW[si][i] || !BANDROW[si][j]) return 0;
      const tA = SP[i][si].eTal, tB = SP[j][si].eTal; if (tA == null || tB == null) return 0; const eT = tA + (tB - tA) * t; if (!(e > eT) || !(e0 - eT > 0.3)) return 0;
      const cA = crestTal(si, i), cB = crestTal(si, j); return taludRelieve(d, e, lado, eT, e0, cA == null || cB == null ? eT : Math.min(e0, cA + (cB - cA) * t)); };
    const TALH = side => TALF ? (d, e) => relieveAt(d, e, side) : null;
    const tileOf = mat => /^(grass|tuft)$/.test(mat || 'grass') ? GRASS_TILE : [EDGE_TILE, EDGE_TILE];
    function taludFino(rows, side) {
      const tag = side > 0 ? 'L' : 'R', DE = 0.3;
      for (let q = 0; q + 1 < rows.length; q++) { const A = rows[q], B = rows[q + 1]; if (!A || !B || B.d - A.d > 6 || B.d <= A.d) continue;
        const NS = Math.max(1, Math.round((B.d - A.d) / 0.34)), eCA = crestE(A), eCB = crestE(B);
        const mkRow = t => { const d = A.d + (B.d - A.d) * t, e0 = A.cols[0].e + (B.cols[0].e - A.cols[0].e) * t, eA1 = A.cols[A.cols.length - 1].e, e1 = eA1 + (B.cols[B.cols.length - 1].e - eA1) * t;
          const eC = eCA + (eCB - eCA) * t, W = e1 - e0; if (!(W > 0.25)) return null;
          const nc = Math.max(1, Math.round(W / DE)), out = [];
          for (let j = 0; j <= nc; j++) { const e = e0 + W * j / nc, pa = rowAt(A, Math.min(e, A.cols[A.cols.length - 1].e)), pb = rowAt(B, Math.min(e, B.cols[B.cols.length - 1].e));
            const h = pa.h + (pb.h - pa.h) * t, rl = relieveAt(d, e, side);
            const arc = side > 0 ? arcAt(A, e) + (arcAt(B, e) - arcAt(A, e)) * t : (A.arcTot - arcAt(A, e)) + ((B.arcTot - arcAt(B, e)) - (A.arcTot - arcAt(A, e))) * t;
            out.push({ x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t, h: h + rl, d, arc }); }
          return out; };
        let ra = mkRow(0);
        for (let r = 1; r <= NS; r++) { const rb = mkRow(r / NS); if (!ra || !rb) { ra = rb; continue; }
          const dm = (ra[0].d + rb[0].d) / 2, blk = Math.floor(CLB(dm) / TALB), mat = A.mat || 'grass', key = tag + '|' + blk + '|' + mat;
          let m = talMeshes.get(key);
          if (!m) { m = newMesh(`SIDEVIS_TALUD_${tag}_${blk}${mat === 'grass' ? '' : '_' + mat}`, mat); m.sideVis = true; m.taludFino = true; if (A2) m.blk = BLQ(blk * TALB); m.lod = [0, TALUD_FINO.lodOut(blk, side)]; m.map = new Map(); talMeshes.set(key, m); }
          const [tU, tV] = tileOf(mat);
          const vid = (rw, j) => { const p = rw[Math.min(j, rw.length - 1)], jj = Math.min(j, rw.length - 1), k = Math.round(p.d * 1000) * 256 + jj; if (m.map.has(k)) return m.map.get(k);
            m.v.push([p.x, p.y, p.h]); m.uv.push([p.arc / tU, p.d / tV]); m.map.set(k, m.v.length - 1); return m.v.length - 1; };
          const tri = (a, b, c) => { if (a === b || b === c || a === c) return; const P0 = m.v[a], P1 = m.v[b], P2 = m.v[c];
            const nz = (P1[0] - P0[0]) * (P2[1] - P0[1]) - (P1[1] - P0[1]) * (P2[0] - P0[0]); m.f.push(nz >= 0 ? [a, b, c] : [a, c, b]); }; // siempre hacia arriba
          const nmax = Math.max(ra.length, rb.length) - 1;
          for (let j = 0; j < nmax; j++) { const a = vid(ra, j), b = vid(rb, j), c = vid(rb, j + 1), dd = vid(ra, j + 1); tri(a, b, c); tri(a, c, dd); }
          ra = rb; } }
    }
    // PHASE41 (proyectos nuevos) · donde el talud cambia de tipo (sideMatAt) había una línea recta atravesada. El tipo de atrás sigue 5 m sobre el nuevo y se apaga
    // (fade_i_<tipo>, mezcla real), con el borde desparejo a lo alto del talud. Grilla de ~0,5 × 0,35 m con el mismo relieve que la malla fina.
    function parcheTalud(rows, side, run) { const LP = 5, tag = side > 0 ? 'L' : 'R';
      for (let k = 0; k + 1 < rows.length; k++) { const A = rows[k]; if (!A) continue; const ant = k > 0 ? rows[k - 1] && rows[k - 1].mat : run.i0 > 0 ? o.sideMatAt(dist[run.i0 - 1], side) : null; if (!ant || ant === A.mat) continue;
        let z = k; while (z + 1 < rows.length && rows[z + 1] && rows[z + 1].d - A.d <= LP + 0.01 && rows[z + 1].d - rows[z].d <= 6) z++; const L = rows[z].d - A.d; if (L < 1.5) continue;
        const m = newMesh(`SIDEVIS_BLEND_TT${tag}_${Math.round(A.d)}`, 'fade_i_' + ant); m.sideVis = true; m.blend = true; if (A2) m.blk = BKD(A.d + 0.01); let pr = null; const ds = []; for (let q = k; q < z; q++) for (let t = 0; t < 4; t++) ds.push([q, t / 4]); ds.push([z - 1, 1]);
        for (const [q, t] of ds) { const P = rows[q], Q = rows[q + 1], d = P.d + (Q.d - P.d) * t, e0 = P.cols[0].e + (Q.cols[0].e - P.cols[0].e) * t, pe = P.cols[P.cols.length - 1].e, e1 = pe + (Q.cols[Q.cols.length - 1].e - pe) * t, NE = 14, fila = []; if (!(e1 - e0 > 0.25)) { pr = null; continue; }
          for (let j = 0; j <= NE; j++) { const e = e0 + (e1 - e0) * j / NE, a = rowAt(P, Math.min(e, pe)), b = rowAt(Q, Math.min(e, Q.cols[Q.cols.length - 1].e)), w = L * (0.62 + 0.38 * fnz(e / 0.9, side * 613 + Math.round(A.d))); fila.push(m.v.length); m.v.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.h + (b.h - a.h) * t + (TALF ? relieveAt(d, e, side) : 0) + 0.02]); m.uv.push([0.03 + 0.89 * Math.min(1, (d - A.d) / w), e / 6]); }
          if (pr) for (let j = 0; j < NE; j++) { const [a, b, c, e] = [pr[j], fila[j], fila[j + 1], pr[j + 1]]; for (const T of [[a, b, c], [a, c, e]]) { const [P0, P1, P2] = T.map(i => m.v[i]); m.f.push((P1[0] - P0[0]) * (P2[1] - P0[1]) - (P1[1] - P0[1]) * (P2[0] - P0[0]) >= 0 ? T : [T[0], T[2], T[1]]); } } pr = fila; }
        if (m.f.length) meshes.push(m); } }
    for (const side of [1, -1]) {
      const Dd = side > 0 ? DLs : DRs, SLs = side > 0 ? SLL : SLR, onBridge = i => o.bridge && o.bridge(C[i][0], C[i][1]);
      // cuneta con barro y agua donde el suelo es húmedo; con piedra donde corta la ladera en seco; normal en el resto
      // el costado toma el suelo del medio del camino (para el agarre de la cuneta y la banquina): un tramo nuevo cuando cambia
      const sideKey = i => onBridge(i) ? 'NONE' : (Dd[i] > 0.12 ? (WETP[i] > 0.55 ? 'DITCHMUD' : SLs[i] > 0.28 && WETP[i] < 0.4 ? 'DITCHROCK' : 'DITCH') : 'VERGE') + ':' + SURF[i], runs2 = [];
      for (let i = 0; i < segCount; i++) { const k = sideKey(i), last = runs2[runs2.length - 1]; if (last && last.key === k) last.i1 = i; else runs2.push({ key: k, i0: i, i1: i }); }
      for (const [run0, uA, uB, uK] of UNID(runs2, r => [r.i0, r.i1 + 1])) { yield 'costados'; // REABRIR-40KM
        if (run0.key === 'NONE') continue; const roadK = run0.key.split(':')[1]; const run = A2 ? { key: run0.key.split(':')[0], i0: uA, i1: uB - 1 } : run0; if (!A2) run.key = run.key.split(':')[0]; // en los puentes no hay banquina: se ve el río abajo
        UK = A2 ? uK : null;
        const isD = run.key.startsWith('DITCH'), cut = isD ? CUT_D : CUT_V, U = isD ? UD : UV, inner = [], outer = [], wall = [], bankP = [], BK = !!o.bankMat;
        const talRows = []; // LAT-C T4
        for (let ii = run.i0; ii <= run.i1 + 1; ii++) {
          // Punto 3: el perfil SIEMPRE es el de la sección (SP), no se recalcula con otra rama. Antes,
          // en la fila compartida por dos tramos (i1+1) cada tramo podía forzar un perfil distinto
          // (cuneta honda vs banquina plana): dos superficies separadas hasta 0,5 m en el mismo d
          // (medido en test01: cortes d≈880-890 con 44,8° y paredes). Con SP las dos usan la MISMA fila.
          const i = ii % n, hw = W[i] / 2, sp0 = SP[i][side > 0 ? 0 : 1], P = sp0.pts;
          const col = ([e, h], u) => { const [x, y] = pos(i, side * (hw + e)); return { x, y, h: hCapLat(i, side * (hw + e), h), u, i, sc: side * hw, e }; }, d = dist[i] + (ii >= n ? total : 0);
          const A = P.slice(0, cut + 1).map((q, k) => col(q, q[2] != null ? q[2] : U[k])), Bc = P.slice(cut).map((q, k) => { const c = col(q, q[2] != null ? q[2] : q[0] / 5);
            if (o.sideLumpAt && k > 0 && k < P.length - cut - 2) c.h += o.sideLumpAt(d, side, q[0]) * (o.relieve2 ? (x => x * x * (3 - 2 * x))(Math.max(0, Math.min(1, (q[0] - P[cut][0]) / 0.9))) : 1); /* PHASE41: el montículo crece desde el borde de la cuneta; entero desde el 2.º punto (a veces a 5 cm) hacía una pared de hasta 18 cm */ return c; }); // montículos del talud (catálogo de costados)
          // tira de barranco (biblioteca): en la cuneta va en la pared de afuera (del fondo al borde); sin cuneta, en el primer tramo del talud. u = 0 abajo, 1 arriba, a escala real
          const rv = a => side > 0 ? a : a.slice().reverse(), nz = (arr, P0, k0) => { const e0 = P0[k0][0], e1 = P0[k0 + arr.length - 1][0]; return arr.map((c, k) => ({ ...c, u: (P0[k0 + k][0] - e0) / Math.max(0.3, e1 - e0) })); };
          let Ain = A, Bout = Bc;
          if (C5 && isD) { /* cuneta de 3 partes: sin pared aparte (la parte exterior es la última franja) */ }
          else if (BK && isD && A.length > 4 && !(o.sideVis && BR)) { wall.push({ cols: rv(nz(A.slice(3), P, 3)), d, step }); Ain = A.slice(0, 4); }
          else if (BK && !isD && Bc.length > 2) { const kb = Math.min(3, Bc.length - 1); bankP.push({ cols: rv(nz(Bc.slice(0, kb), P, cut)), d, step }); Bout = Bc.slice(kb - 1); }
          inner.push({ cols: rv(Ain), d, step, ty: BR ? BTT[side > 0 ? 0 : 1][i] : null }); outer.push({ cols: rv(Bout), d, step, mat: o.sideMatAt ? o.sideMatAt(d, side) : null });
          // LAT-C T4: fila del talud (sin invertir, sin las 2 colas) para la malla fina y taludAt; e = distancia al borde de la calzada
          { const eB = P.slice(cut).map(q => q[0]), eO = Bout === Bc ? eB : eB.slice(eB.length - Bout.length), nT = Bout.length - 2;
            let arcTot = 0; for (let k = 1; k < Bout.length; k++) arcTot += Math.hypot(Bout[k].x - Bout[k - 1].x, Bout[k].y - Bout[k - 1].y, Bout[k].h - Bout[k - 1].h);
            const row = nT >= 2 ? { d, i, cols: Bout.slice(0, nT).map((c, k) => ({ x: c.x, y: c.y, h: c.h, e: eO[k] })), arcTot, mat: outer[outer.length - 1].mat || 'grass' } : null;
            talRows.push(row); if (row && ii < n) TALROW[side > 0 ? 0 : 1][i] = row; }
        }
        // superficie física: cuneta / cuneta húmeda / banquina + suelo del camino (DITCHGRAVEL, SOFTCLAY, VERGEROAD…): agarre apenas menor que el camino
        const key = (run.key === 'DITCHMUD' ? 'SOFT' : isD ? 'DITCH' : 'VERGE') + roadK, mat = run.key === 'DITCHMUD' ? 'ditchmud' : run.key === 'DITCHROCK' ? 'ditchrock' : isD ? 'ditchside' : 'verge';
        // v4b: la banda visual debe cubrir TAMBIÉN los tramos sin cuneta (VERGE/C/D).
        // Antes sólo se creaba en DITCH con 6 columnas; S2 caía en un hueco de SIDEVIS_R.
        // v4a rellenó las columnas repitiendo la última → quads de ancho cero → 12.155
        // normales nulos → franja negra con manchas especulares. v4b extrapola la última
        // columna hacia afuera con ancho real ≥0,12 m: mismas posiciones de conducción,
        // normales unitarios.
        if (BR && inner.length > 1 && inner.every(row => row.cols.length > 0)) {
          // Punto 3: la banda visible sólo puede construirse sobre el perfil completo (10 columnas).
          // En tramos VERGE el perfil plano tiene 3 columnas y el relleno (PAD 0,12 m) generaba una
          // losa horizontal de ~0,84 m sobre el talud real. Ahí se dejan visibles las mallas físicas.
          const bandOK = inner.every(row => row.cols.length >= 9);
          if (bandOK) {
            const PAD_W = 0.12;
            for (const row of inner) {
              while (row.cols.length < 10) {
                const cs = row.cols, last = cs[cs.length - 1], prev = cs.length > 1 ? cs[cs.length - 2] : null;
                let dx = 0, dy = 0;
                if (prev) { dx = last.x - prev.x; dy = last.y - prev.y; const L = Math.hypot(dx, dy); if (L > 1e-6) { dx /= L; dy /= L; } else { dx = 0; dy = 0; } }
                if (dx === 0 && dy === 0) { const [x0, y0] = pos(last.i, side * (W[last.i] / 2 + PAD_W)); dx = x0 - last.x; dy = y0 - last.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; }
                cs.push({ ...last, x: last.x + dx * PAD_W, y: last.y + dy * PAD_W, u: (last.u || 0) + 0.05 });
              }
            }
          }
          // Etapa 6 · materiales y física por tipo de borde y por franja (de adentro hacia afuera: 5 franjas)
          const hs3 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
          const viejo = q => hs3(Math.floor(inner[q].d / 40), side * 19 + 3) < ((inner[q].ty === 'C' ? +(BR.C || {}).cordon_viejo_con_pasto : +(BR.A || {}).cordon_viejo_con_pasto) || 0.4);
          // 03/12: piso de la cuneta elegido a mano por tramo (editor 'Piso y cuneta'): cambia la física de las franjas 1-4
          const DFLOOR_PHYS = { igual: 'BLOOSE|loose', piedras: 'BLOOSE|loose', tierra: 'DBOT|ditchbot', barro: 'DBOT|ditchbot', pasto: 'DWALL|grass' };
          const MAP = { A: ['BLOOSE|loose', 'BLOOSE|loose', 'DBOT|ditchbot', 'DBOT|ditchbot', 'CORDON|ditchwall'], B: ['DSLOPE|loose', 'DSLOPE|loose', 'DBOT|ditchbot', 'DBOT|ditchbot', 'DWALL|grass'] /* test74: talud exterior con pasto (3D CSP) */,
            C: ['BANQ|verge', 'BANQ|verge', 'BANQ|verge', 'BANQ|verge', 'CORDON|ditchwall'], D: ['BLOOSE|loose', 'BLOOSE|loose', 'BLOOSE|loose', 'BANQ|verge', 'BANQ|verge'] /* test62: sin franja de pasto suelta al lado del camino (Lucas) */ };
          // v10: 10 columnas → 9 tramos, pero SIGUEN siendo 5 franjas materiales ( igual que arcK/sb_* ):
          // 0 = borde→ripio, 1 = ripio, 2 = canal, 3 = pie del cordón, 4 = cara+cresta+cara hasta el pie exterior.
          // Antes cada tramo era una franja; con el cordón partido en 6 vértices eso dejaba la cresta
          // y la cara de bajada SIN colisión (sólo en el proxy visual). Ahora la física cubre todo.
          const bandOf = k => k <= 0 ? 0 : k === 1 ? 1 : k === 2 ? 2 : k === 3 ? 3 : 4;
          const cell = (q, k) => { const kk = side > 0 ? bandOf(k) : 4 - bandOf(k); let c = MAP[inner[q].ty || 'B'][kk]; { const ov = kk >= 1 && typeof o.ditchFloorAt === 'function' ? o.ditchFloorAt(inner[q].d, side) : null; if (ov) c = DFLOOR_PHYS[ov] || c; } if (kk === 4 && c.startsWith('CORDON') && viejo(q)) c = 'CORDON|loose'; /* test52 (Claude): el cordón 'viejo' iba con material grass (marrón oscuro): franja/línea distinta al piso; ahora sigue el piso principal */ return c; };
          const combos = new Set(); for (let q = 0; q < inner.length; q++) for (let k = 0; k < 9; k++) combos.add(cell(q, k));
          // física: las mismas franjas de siempre (nombre = superficie), pero invisibles: lo que se ve es la banda pintada de abajo
          for (const cb of combos) { const [k2, m2] = cb.split('|');
            const tl = /^(grass|tuft)$/.test(m2) ? GRASS_NARROW : ROAD_TILE_M; // test28b: suelo = foto del camino a 8 m
            for (const m of ribbonMeshes(inner, false, k2, m2, 1.5, { next: () => cnt(k2) }, 1500, (q, k) => cell(q, k) === cb, tl)) { if (o.sideVis && bandOK) m.physOnly = true; meshes.push(m); } }
          if (o.sideVis && bandOK) { for (const r of inner) BANDROW[side > 0 ? 0 : 1][r.cols[0].i] = true; sideBand(inner, side, viejo); }
          // test200 (Lucas: "tiene que venir difuminado desde el piso principal"): tierra de la cuneta que entra en manchas sobre el borde del camino
          // (1,0–2,0 m hacia adentro). Secciones auxiliares: borde de calzada → punto hacia el centro, a la altura del camino.
          if (o.sideVis && bandOK && o.fade !== false) {
            const RD = inner.map(r => { const cs = side > 0 ? r.cols : r.cols.slice().reverse(), a = cs[0], b = cs[1]; if (!a || !b) return { skip: true, d: r.d };
              const dx = a.x - b.x, dy = a.y - b.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, P = k => ({ x: a.x + ux * k, y: a.y + uy * k, h: a.h + 0.025 * k });
              return { d: r.d, cols: [a, P(0.7), P(1.4), P(2.1)] }; });
            // test203: el ripio del camino también cubre el borde HACIA ADENTRO (0,5–0,9 m) con manchas: sin línea recta en el borde de calzada
            for (const m of fadeStrips(RD, (q, cs) => [0, 1], o.relieve2 ? 'i_road' : 'road', d => 0.5 + 0.4 * fnz(d / 6.3, side * 509 + 2), 'RBIN' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, o.relieve2 ? 0.01 : 0.018, 8)) meshes.push(m);
            // test203: el pasto del talud entra en manchas sobre el final de la banda (1,0–2,0 m): sin corte banda→pasto
            if (!o.relieve2) /* PHASE41: en proyectos nuevos lo hace sideBand (fade_i_*) */ for (const m of fadeStrips(inner, (q, cs) => side > 0 ? [cs.length - 1, -1] : [0, 1], (outer[0] && outer[0].mat) || 'grass', d => 1.0 + 1.0 * fnz(d / 7.1, side * 521 + 3), 'GBAND' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.012, undefined, TALH(side))) meshes.push(m);
            void RD; // test201 (Lucas: "no deben ir manchas de la cuneta hacia el piso principal"): al revés, el ripio del CAMINO se derrama sobre la banda
            if (!o.relieve2) for (const m of fadeStrips(inner, (q, cs) => side > 0 ? [0, 1] : [cs.length - 1, -1], 'road', d => 0.9 + 1.0 * fnz(d / 9.1, side * 431 + 11), 'RB' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.014, 8, TALH(side))) meshes.push(m);
          }
          // v15b: fundidos entre franjas (ripio suelto -> fondo -> pared, pasto -> banquina, etc.). Por fila se
          // recorren las franjas de adentro hacia afuera; en cada cambio de material va una franja con la
          // textura de ADENTRO apoyada sobre la de afuera. Se agrupa por (orden del cambio, material de adentro).
          if (o.fade !== false && !(o.sideVis && bandOK)) { // test183: con la banda pintada no hacen falta franjas de fundido
            const segMat = (q, k) => cell(q, k).split('|')[1];
            const bnds = q => { const nc = inner[q].cols.length, out = []; let prev = null;
              for (let t = 0; t < nc - 1; t++) { const k = side > 0 ? t : nc - 2 - t, m = segMat(q, k);
                if (prev !== null && m !== prev) out.push({ col: side > 0 ? k : k + 1, dir: side > 0 ? 1 : -1, mat: prev, next: m }); prev = m; }
              return out; };
            const BN = inner.map((_, q) => bnds(q)), combosF = new Set();
            BN.forEach(L => L.forEach((b, j) => combosF.add(j + '|' + b.mat)));
            // calzada -> primera franja: ripio del camino (foto de 8 m) deshilachado sobre el borde
            for (const m of fadeStrips(inner, (q, cs) => side > 0 ? [0, 1] : [cs.length - 1, -1], o.relieve2 ? 'i_road' : 'road', d => 0.8 + 1.0 * fnz(d / 9.1, side * 431 + 11) /* test178 (Lucas: 'no veo transición'): 0,8–1,8 m variable */, 'R' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.012, 8, TALH(side))) meshes.push(m);
            for (const cf of combosF) { const [js, fm] = cf.split('|'), j = +js;
              for (const m of fadeStrips(inner, q => { const b = BN[q][j]; return b && b.mat === fm ? [b.col, b.dir] : null; }, fm, d => 0.6 + 0.8 * fnz(d / 7.3, side * 401 + 3 + j * 17), 'B' + j + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, undefined, undefined, TALH(side))) meshes.push(m); }
            // test178: también hacia ADENTRO (el material de afuera se derrama sobre el de adentro): mezcla a los dos lados del límite
            const combosR = new Set(); BN.forEach(L => L.forEach((b, j) => combosR.add(j + '|' + b.next)));
            for (const cf of combosR) { const [js, fm] = cf.split('|'), j = +js;
              for (const m of fadeStrips(inner, q => { const b = BN[q][j]; return b && b.next === fm ? [b.col, -b.dir] : null; }, fm, d => 0.4 + 0.6 * fnz(d / 6.1, side * 463 + 9 + j * 13), 'I' + j + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.010, undefined, TALH(side))) meshes.push(m); }
          }
        } else
        if (C5 && isD && inner.length > 1 && inner[0].cols.length >= 6) {
          // tres superficies a lo ancho (foto IMG_6896): talud interior de ripio suelto (DSLOPE), fondo blando (DBOT), talud exterior de
          // tierra firme (DWALL). El límite entre partes salta media franja al azar a lo largo: sin líneas rectas.
          const hs2 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
          const part = (q, k) => { const kk = side > 0 ? k : inner[q].cols.length - 1 - k;
            if (kk <= 1) return 'S'; if (kk <= 4) return 'B'; return 'W'; }; // Etapa 5: sin saltos al azar (hacían placas rectangulares claras de ripio suelto dentro del fondo, km 0,26); v10 adapta el corte a 10 columnas
          for (const [P2, k2, m2] of [['S', 'DSLOPE', 'loose'], ['B', 'DBOT', run.key === 'DITCHMUD' ? 'ditchmud' : (o.ditchBotMat || 'ditch')], ['W', 'DWALL', o.ditchWallMat || o.bankMat || 'grass'] /* test74: talud exterior con pasto */])
            for (const m of ribbonMeshes(inner, false, k2, m2, 1.5, { next: () => cnt(k2) }, 1500, (q, k) => part(q, k) === P2, ROAD_TILE_M)) meshes.push(m); // test28b
          // v15: fundidos ripio suelto -> fondo y fondo -> pared (columna kk=2 y kk=5, hacia afuera)
          if (o.fade !== false) {
            const kAt = kk => (q, cs) => cs.length > 6 ? (side > 0 ? [kk, 1] : [cs.length - 1 - kk, -1]) : null;
            // sesión 2 (difuminado irregular): el ripio del CAMINO también se derrama sobre la banquina de la cuneta (antes solo en tramos sin cuneta): sin línea en el borde de la calzada
            for (const m of fadeStrips(inner, kAt(0), o.relieve2 ? 'i_road' : 'road', d => 0.7 + 1.0 * fnz(d / 9.1, side * 431 + 11), 'R' + (side > 0 ? 'R' : 'L') + 'D', { next: () => cnt('BLEND') }, 0.014, 8, TALH(side))) meshes.push(m);
            for (const m of fadeStrips(inner, kAt(2), 'loose', d => 0.8 + 1.2 * fnz(d / 7.3, side * 401 + 3) /* spec3: ancho variable 0,45–1,65 m, sin franja recta */, 'DBOT' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.012, 8, TALH(side))) meshes.push(m);
            for (const m of fadeStrips(inner, kAt(5), run.key === 'DITCHMUD' ? 'ditchmud' : (o.ditchBotMat || 'ditch'), d => 0.3 + 0.9 * fnz(d / 5.9, side * 409 + 5), 'DWALL' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, undefined, undefined, TALH(side))) meshes.push(m);
          }
        } else
        // test35 (Lucas 1/12: "la franja/triángulo CLARO diagonal a la derecha SIGUE... Que la parte alta
        // del talud use el material de pasto (como el terreno de al lado) con transición, y solo el
        // fondo/cara baja quede de tierra"). Identificado por raycast + KN5: es ESTA cinta (key -> la
        // safe key DI_TC_HG_RA_VE_L, material ditchwall; `wall` no se usa sin bankMat), un talud exterior
        // liso exportado con la foto del piso pelado -> banda clara plana. En las fotos ese talud es PASTO.
        // Split por columna `u` (0=adentro/road, 1=afuera/campo): la parte BAJA (u<0,5) queda tierra;
        // la parte ALTA (u>=0,5) sale con material pasto `grass` (mismo terreno del al lado); columna
        // límite COMPARTIDA (sin huecos); TRANSICIÓN: fundido fade_grass de 0,3 m en el límite.
        if (true) {
          const eps = 1e-4;
          const hasOuter = inner.every(r => { const mx = r.cols.reduce((m, c) => Math.max(m, c.u || 0), 0), mn = r.cols.reduce((m, c) => Math.min(m, c.u == null ? 0 : c.u), 1); return mx - mn > 0.01; }) && inner.length > 1;
          const boundaryIdx = cs => { let bi = 0; for (let k = 1; k < cs.length; k++) if (Math.abs((cs[k].u || 0) - 0.5) < Math.abs((cs[bi].u || 0) - 0.5)) bi = k; return bi; };
          if (hasOuter) {
            const lowU = inner.map(r => { const cs = r.cols, bi = boundaryIdx(cs); return { ...r, cols: cs.slice(0, bi + 1) }; });
            const highU = inner.map(r => { const cs = r.cols, bi = boundaryIdx(cs); return { ...r, cols: cs.slice(Math.max(0, bi - 1)) }; });
            const tlT = /^(grass|tuft)$/.test(mat) ? EDGE_TILE : ROAD_TILE_M;
            // fondo/cara baja: tierra (como antes)
            for (const m of ribbonMeshes(lowU, false, key, mat, 7, { next: () => cnt(key) }, 1500, null, tlT)) meshes.push(m);
            // parte alta del talud: pasto, mismo terreno de al lado (tile de pasto real)
            for (const m of ribbonMeshes(highU, false, key, (o.ditchWallGrassMat || 'grass'), 7, { next: () => cnt(key) }, 1500, null, GRASS_TILE)) meshes.push(m);
            // transición: fundido suave pasto↔tierra en el límite (usa el tile del terreno de pasto con alfa)
            for (const m of fadeStrips(inner, (q, cs) => side > 0 ? [boundaryIdx(cs), 1] : [boundaryIdx(cs), -1], 'grass', d => 0.25 + 0.9 * fnz(d / 8.7, side * 419 + 7), 'DWALLG' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, undefined, undefined, TALH(side))) meshes.push(m);
          } else
            for (const m of ribbonMeshes(inner, false, key, mat, 7, { next: () => cnt(key) }, 1500, null, /^(grass|tuft)$/.test(mat) ? EDGE_TILE : ROAD_TILE_M)) meshes.push(m);
        }
        // test28b
        if (wall.length > 1) for (const m of ribbonMeshes(wall, false, key, o.ditchWallMat || o.bankMat, 1.5, { next: () => cnt(key) }, 1500, null, /^(grass|tuft|bank)$/.test(o.ditchWallMat || o.bankMat || '') ? EDGE_TILE : ROAD_TILE_M)) meshes.push(m);
        if (bankP.length > 1) for (const m of ribbonMeshes(bankP, false, key, o.bankMat, 2, { next: () => cnt(key) }, 1500, null, /^(grass|tuft|bank)$/.test(o.bankMat || '') ? EDGE_TILE : ROAD_TILE_M)) meshes.push(m); // test28b
        // el talud cambia de tipo a lo largo (pasto con flores, tierra con agujas de pino, pasto seco con piedras): una malla por tramo
        if (o.relieve2 && o.fade !== false && o.sideMatAt) parcheTalud(talRows, side, run); // PHASE41
        if (TALF) taludFino(talRows, side); // LAT-C T4: malla visual fina del talud (cercana), la cinta de arriba queda como nivel intermedio
        let a0 = 0; for (let k = 1; k <= outer.length; k++) { if (k < outer.length && (outer[k].mat || 'grass') === (outer[a0].mat || 'grass')) continue;
          const part = outer.slice(a0, Math.min(outer.length, k + 1)); if (part.length > 1) for (const m of ribbonMeshes(part, false, 'GRASS', outer[a0].mat || 'grass', 7, { next: () => 500 + cnt('GRASS') }, 1500, null, /^(grass|tuft)$/.test(outer[a0].mat || 'grass') ? GRASS_TILE : EDGE_TILE)) meshes.push(m); a0 = k; }
        // v15: fundido pared de la cuneta -> pasto (borde interior del talud, hacia afuera)
        if (o.fade !== false && isD && outer.length > 1)
          for (const m of fadeStrips(outer, (q, cs) => side > 0 ? [0, 1] : [cs.length - 1, -1], o.ditchWallMat || 'ditchrock', d => 1.4 + 1.6 * fnz(d / 5.3, side * 433 + 5) * fnz(d / 1.9, side * 77 + 1) /* test207: más ancho e irregular */, 'GRASS' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, undefined, undefined, TALH(side))) meshes.push(m);
        // test178: y el pasto baja sobre la pared de la cuneta (mezcla a los dos lados del pie del talud)
        if (o.fade !== false && isD) { const WR = wall.length > 1 ? wall : inner, gm = (outer[0] && outer[0].mat) || 'grass', wm = o.ditchWallMat || o.bankMat || 'ditchwall';
          const last = (q, cs) => side > 0 ? [cs.length - 1, -1] : [0, 1], first = (q, cs) => side > 0 ? [0, 1] : [cs.length - 1, -1];
          if (WR.length > 1 && WR[0].cols.length >= 3)
            for (const m of fadeStrips(WR, last, gm, d => 0.5 + 0.8 * fnz(d / 6.7, side * 487 + 2), 'GRASSI' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.010, undefined, TALH(side))) meshes.push(m);
          if (wall.length > 1 && inner.length > 1) { // test179: banquina/ripio suelto <-> fondo y pared de la cuneta, a los dos lados del límite
            for (const m of fadeStrips(wall, first, 'loose', d => 0.5 + 0.9 * fnz(d / 7.7, side * 491 + 4), 'WIN' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.012, undefined, TALH(side))) meshes.push(m);
            for (const m of fadeStrips(inner, last, wm, d => 0.4 + 0.6 * fnz(d / 5.3, side * 499 + 6), 'WOUT' + (side > 0 ? 'R' : 'L'), { next: () => cnt('BLEND') }, 0.010, undefined, TALH(side))) meshes.push(m); } }
      }
    }
    // LAT-C T4: sin caras de área nula ni vértices sueltos (buildKN5 corta si una SIDEVIS tiene normales nulos)
    for (const m of talMeshes.values()) { delete m.map;
      const F = m.f.filter(([a, b, c]) => { const A = m.v[a], B = m.v[b], C = m.v[c], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-6; });
      const re = new Map(), V = [], UVs = []; m.f = F.map(f => f.map(k => { if (!re.has(k)) { re.set(k, V.length); V.push(m.v[k]); UVs.push(m.uv[k]); } return re.get(k); })); m.v = V; m.uv = UVs;
      if (m.f.length) meshes.push(m); }
    // accesos: un tramo corto de tierra que sale del camino hacia la propiedad o el sendero (12 m), sin cuneta debajo
    const accessPts = [];
    for (const a of ACC) {
      const i = Math.max(0, Math.min(n - 1, Math.round(a.d / step))), hw = W[i] / 2, sd = a.sd, sl = sd > 0 ? SLL[i] : SLR[i], edge = surfH(i, sd * hw), secsA = [];
      const tx = T[i][0], ty = T[i][1], nx = -ty * sd, ny = tx * sd, x0 = C[i][0] + nx * hw, y0 = C[i][1] + ny * hw, wv = a.w / 2;
      for (let e = 0; e <= 12.001; e += 1.5) { const tgt = hs[i] + sl * (hw + e) - 0.05, t = Math.min(1, e / 9), h = edge * (1 - t * t * (3 - 2 * t)) + tgt * (t * t * (3 - 2 * t)) + 0.02; // v27 (Lucas: rampa más suave)
        const cx = x0 + nx * e, cy = y0 + ny * e, ww = wv * (1 + 0.25 * Math.min(1, e / 12)) * (0.85 + 0.3 * vn1(e / 2.5 + a.d, 41));
        secsA.push({ cols: [-1, 1].map(k => ({ x: cx + tx * ww * k, y: cy + ty * ww * k, h, u: (k + 1) / 2 * a.w / 5 })), d: e, step: 1.5 }); }
      if (!DIRTY || DIRTY.has(BKD(a.d))) for (const m of ribbonMeshes(secsA, false, 'LOOSE', 'loose', 5, { next: () => cnt('GRAVEL'), blq: A2 ? () => BKD(a.d) : null }, 1500, null, ROAD_TILE_M)) { m.access = true; meshes.push(m); } // test28b: acceso = piso del camino
      accessPts.push({ x: x0 + nx * 6, y: y0 + ny * 6, r: 8, d: a.d, sd, osm: !!a.osm });
    }
    if (o.lines) {
      const lw = 0.06, lift = 0.02, painted = k => k === 'ROAD' || k === 'WET';
      const mk = (side, dashed) => {
        const secs = [];
        for (let i = 0; i < n; i++) {
          if (!filaRehacer(i)) { secs.push({ cols: [], d: dist[i], step, skip: true }); continue; } // M8-C2
          const hw = W[i] / 2, off = side * (hw - 0.3);
          const cols = [off - lw, off + lw].map((s, k) => { const [x, y] = pos(i, s); return { x, y, h: surfH(i, s) + lift, u: k, i, sc: s }; });
          const skip = !painted(SURF[i]) || (dashed && ((dist[i] % 12) > 4 || W[i] < 5.5));
          secs.push({ cols, d: dist[i], step, skip });
        }
        if (LAT2 && side) { const out = []; let ant = null; // UX M2: la línea del borde sigue al lomo o al huellón de su lado (filas cada 0,5 m ahí); la del medio y la del otro lado no cambian
          const z = q => { for (const c of q.cols) c.h += LAT2.z(q.d, c.sc, Wat(c.i) / 2, latK(c.i), ejeMuerto(c.i)); return q; };
          for (const q of secs) { if (ant && !ant.skip && !q.skip && (LAT2.lados(ant.d, q.d) & (side > 0 ? 1 : 2))) for (const r of subSecs(ant, q, 4)) out.push(z({ ...r, skip: false })); out.push(q); ant = q; }
          for (const q of secs) if (!q.skip) z(q); return out; }
        return secs;
      };
      const lc = CF0();
      for (const [side, dashed] of [[-1, false], [1, false], [0, true]])
        for (const m of ribbonMeshes(mk(side, dashed), closed, 'LINE', 'line', 1, lc)) { m.name = 'LINES_' + m.name.replace(/LINE$/, ''); meshes.push(m); }
    }
    // HIELO (campo, 12/12): el ruido y el umbral de la capa fade_hielo se calculan ANTES de las rodadas para que las pasadas puedan
    // consultar la cobertura local (hieloAt) y emitir las marcas de clavos encima de la capa en cualquier piso. Mismo cálculo que
    // antes (grilla de 0,5 m, fbm con semilla, umbral = cuantil (1 − cobertura) de los vértices válidos): la malla no cambia.
    // CLI-04: propensión a hielo por estación (0..1), ver comentario en HF. Solo usa datos ya calculados del tramo.
    const hieloSitio = HI => {
      const latH = Number.isFinite(+o.lat0) ? +o.lat0 : Number.isFinite(+HI.lat) ? +HI.lat : -1, hem = latH > 0 ? -1 : 1; // +1: el sol viene del norte
      const kk = Math.max(1, Math.round(16 / step)), P = new Array(n);
      // 13/12 CLI-04: en un recorrido abierto HO (hondonada) promedia con una ventana que se corta en los extremos: en una subida
      // o bajada constante el promedio queda por encima de la altura del extremo bajo y lo marca como hondonada (~180 m). Acá se
      // recalcula con la misma ventana (3 pasadas de radio 30) pero SIMÉTRICA y truncada: igual a HO en el interior, sin sesgo en los extremos.
      const HOS = closed ? HO : (() => { let a = hs; for (let p = 0; p < 3; p++) { const b = new Array(n);
        for (let i = 0; i < n; i++) { const r = Math.min(30, i, n - 1 - i); let s = 0; for (let j = i - r; j <= i + r; j++) s += a[j]; b[i] = s / (2 * r + 1); } a = b; }
        return hs.map((h, i) => Math.max(0, Math.min(1, (a[i] - h - 0.15) / 0.8))); })();
      for (let i = 0; i < n; i++) {
        // 13/12 CLI-04: ventana SIEMPRE simétrica. Antes, en los primeros/últimos kk puntos de un recorrido abierto a o b caía sobre i
        // y (hs[a] + hs[b] − 2·hs[i]) medía la pendiente, no la concavidad: un arranque en subida o un final en bajada quedaban como
        // «bajo». Ahora en los extremos se usa la concavidad del primer/último punto con la ventana completa (una ventana achicada
        // a 1–2 puntos divide por L² chico y amplifica cualquier quiebre de centímetros).
        const ic = closed || n <= 2 * kk ? i : Math.min(n - 1 - kk, Math.max(kk, i)), k = closed ? kk : Math.min(kk, ic, n - 1 - ic);
        const a = closed ? (ic - k + n) % n : ic - k, b = closed ? (ic + k) % n : ic + k, L = Math.max(1, k) * step;
        const cv = k > 0 ? (hs[a] + hs[b] - 2 * hs[ic]) / (L * L) : 0;                                // > 0 = cóncavo (bajo)
        const bajo = Math.max(HOS[i], Math.max(0, Math.min(1, cv / 0.0012)));
        const nN = T[i][0] * hem;                                                                     // componente «hacia la sombra» de la normal izquierda
        const lat = Math.max(0, SLL[i]) * Math.max(0, nN) + Math.max(0, SLR[i]) * Math.max(0, -nN); // el costado que sube del lado del sol tapa
        const i0 = closed ? (i - 1 + n) % n : Math.max(0, i - 1), i1 = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
        const along = (hs[i1] - hs[i0]) / ((closed ? 2 : Math.max(1, i1 - i0)) * step) * T[i][1] * hem;  // > 0: la calzada mira al lado de la sombra
        const umb = Math.max(Math.min(1, lat / 0.2) * 0.75 + Math.min(1, Math.max(0, along) / 0.05) * 0.25, o.forestAt ? Math.max(0, FOR[i] - 0.5) * 1.6 : 0);
        const pte = o.bridge && o.bridge(C[i][0], C[i][1]) ? 1 : 0;
        P[i] = Math.max(0, Math.min(1, Math.max(pte, 0.55 * bajo + 0.55 * Math.min(1, umb))));
      }
      const Q = smooth1D(P, 4, closed);
      return fi => { const i = Math.max(0, Math.min(n - 1, Math.floor(fi))), j = Math.min(n - 1, i + 1), t = fi - i; return Q[i] * (1 - t) + Q[j] * t; };
    };
    const HF = (o.hielo && o.hielo.cobertura > 0) ? (() => {
      const HI = o.hielo, cob = Math.max(0, Math.min(1, +HI.cobertura)), sd = (+HI.semilla | 0) * 13 + 101, CEL = 0.5;
      const HV = ['transparente', 'blanquecino', 'negro', 'escarcha', 'compacto', 'fragmentado', 'semiderretido', 'nieve'], fixV = HV.indexOf(HI.variante);
      const fiAt = d => { let a = 0, b = n - 1; if (d <= dist[0]) return 0; if (d >= dist[n - 1]) return n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (dist[m] <= d) a = m; else b = m; } return a + (d - dist[a]) / ((dist[b] - dist[a]) || 1); };
      let Hm = 0; for (let i = 0; i < n; i++) Hm = Math.max(Hm, W[i] / 2); const J = Math.min(40, Math.ceil(Hm / CEL)), NC = 2 * J + 1;
      const L = dist[n - 1] - dist[0], nr = Math.max(1, Math.ceil(L / CEL)), NR = closed ? nr : nr + 1, secs = [];
      const fbm0 = (d, s) => 0.55 * pnoise(d / 7, s / 2.6, sd) + 0.3 * pnoise(d / 2.3 + 5.1, s / 1.2 - 3.3, sd + 1) + 0.15 * pnoise(d / 0.8 - 1.7, s / 0.7 + 2.9, sd + 2)
        + 0.08 * pnoise(d / 0.9 + 11.3, s / 0.9 - 4.1, sd + 3); // octava fina: borde irregular
      // CLI-04 (13/12): DÓNDE se forma el hielo. Antes la cobertura era ruido puro (un tramo soleado y abierto tenía el mismo hielo que
      // una hondonada en sombra). Ahora el ruido con semilla se SUMA a un campo de propensión 0..1 por estación (hieloSitio) antes del
      // cuantil: la FRACCIÓN cubierta no cambia (mismo umbral por cuantil = misma cobertura pedida), pero el hielo se junta en
      // (a) bajos: hondonada HO (camino más bajo que su entorno) o curvatura vertical cóncava (sag) en ~±16 m;
      // (b) umbría: terreno que sube hacia el polo-opuesto-al-sol al costado (SLL/SLR proyectado al norte en el hemisferio sur, al sur en
      //     el norte; o.lat0 o hielo.lat; sin latitud = hemisferio sur) o calzada en bajada mirando al sur (HS); bosque cerrado (o.forestAt);
      // (c) puentes (o.bridge). Peso SITIO_K = 0,3 sobre un fbm de amplitud ~1: sigue habiendo hielo suelto fuera de esos lugares.
      // La malla, hieloAt, las variantes y la física (ICE / fade_hielo) no cambian. hielo.sitio === false → ruido puro (lo anterior).
      const SITIO_K = HI.sitio === false ? 0 : 0.3, HSITIO = SITIO_K ? hieloSitio(HI) : null;
      const fbm = HSITIO ? (d, s) => fbm0(d, s) + SITIO_K * HSITIO(fiAt(d)) : fbm0;
      for (let k = 0; k < NR; k++) { const d = dist[0] + L * k / nr, fi = fiAt(d), i = Math.min(n - 2, Math.floor(fi)), t = fi - i, hw = Math.max(0, Wat(fi) / 2 - 0.04), cols = [];
        for (let j = -J; j <= J; j++) { const sc = Math.max(-hw, Math.min(hw, j * CEL)), pa = pos(i, sc), pb = pos(i + 1, sc);
          cols.push({ x: pa[0] * (1 - t) + pb[0] * t, y: pa[1] * (1 - t) + pb[1] * t, h: meshHAt(d, fi, sc) + 0.003, sc, z: fbm(d, sc) }); }
        secs.push({ cols, d: d - dist[0], step: L / nr, dd: d, hw }); }
      const nseg = closed ? NR : NR - 1, NC1 = NC - 1, VA = new Int8Array(nseg * NC1).fill(-1), vals = [];
      for (let r = 0; r < nseg; r++) { const A = secs[r], B = secs[(r + 1) % NR];
        for (let c = 0; c < NC1; c++) { const w0 = Math.abs(A.cols[c + 1].sc - A.cols[c].sc), w1 = Math.abs(B.cols[c + 1].sc - B.cols[c].sc); if (w0 < 0.05 && w1 < 0.05) continue;
          const dc = A.dd + CEL / 2, sc = (A.cols[c].sc + A.cols[c + 1].sc) / 2;
          let vi = fixV; if (vi < 0) { const big = 0.75 * pnoise(dc / 160, 0.37, sd + 11) + 0.25 * pnoise(dc / 30, sc / 6, sd + 12); vi = Math.max(0, Math.min(7, Math.floor(((big - 0.5) * 2.4 + 0.5) * 8)));
            // test318: el sesgo a variantes oscuras sobre ripio (test316) se quitó: el ripio tapado era un problema de orden de dibujo, no de variante
          }
          VA[r * NC1 + c] = vi; } }
      // umbral: cuantil sobre los vértices de las celdas válidas (cada vértice una vez)
      for (let r = 0; r < NR; r++) for (let c = 0; c < NC; c++) { const rA = r < nseg ? r : -1, rB = r > 0 ? r - 1 : closed ? nseg - 1 : -1;
        if ((rA >= 0 && ((c < NC1 && VA[rA * NC1 + c] >= 0) || (c > 0 && VA[rA * NC1 + c - 1] >= 0))) || (rB >= 0 && ((c < NC1 && VA[rB * NC1 + c] >= 0) || (c > 0 && VA[rB * NC1 + c - 1] >= 0)))) vals.push(secs[r].cols[c].z); }
      let thr = Infinity; if (vals.length) { const sv = vals.slice().sort((a, b) => a - b), q = Math.min(sv.length - 1, Math.floor((1 - cob) * sv.length)); thr = cob >= 1 ? -Infinity : sv[q]; }
      // hieloAt(d, s) → 0..1: cobertura local de la capa. Interpola el ruido de los vértices de la grilla igual que el marching
      // squares de la malla (bilineal en la celda), así que > 0 exactamente donde hay calco fade_hielo; sube suave (BANDA de ruido,
      // ~0,4–1 m hacia adentro del borde) para que lo que dependa de ella se desvanezca con el borde curvo del hielo.
      const BANDA = 0.08;
      const at = (d, s) => { if (!vals.length || !(L > 0)) return 0; let fr = (d - dist[0]) / L * nr;
        if (closed) fr = ((fr % nr) + nr) % nr; else if (fr < -1e-9 || fr > nr + 1e-9) return 0;
        const r0 = Math.max(0, Math.min(nseg - 1, Math.floor(fr))), r1 = (r0 + 1) % NR, a = Math.max(0, Math.min(1, fr - r0)), A = secs[r0], B = secs[r1];
        const hw = A.hw * (1 - a) + B.hw * a; if (!(Math.abs(s) <= hw)) return 0; if (thr === -Infinity) return 1;
        const zr = S => { const cs = S.cols; let c = Math.max(0, Math.min(NC1 - 1, Math.floor(s / CEL) + J)); while (c > 0 && cs[c].sc > s) c--; while (c < NC1 - 1 && cs[c + 1].sc < s) c++;
          const w = cs[c + 1].sc - cs[c].sc, b = w > 1e-6 ? Math.max(0, Math.min(1, (s - cs[c].sc) / w)) : 0; return cs[c].z * (1 - b) + cs[c + 1].z * b; };
        const z = zr(A) * (1 - a) + zr(B) * a, t = (z - thr) / BANDA; if (t <= 0) return 0; if (t >= 1) return 1; return t * t * (3 - 2 * t); };
      return { secs, VA, vals, thr, nseg, NC1, NR, CEL, at };
    })() : null;
    const hieloAt = (d, s) => HF ? HF.at(d, s) : 0;
    // test55 (Claude 1/12, Lucas: "dos huellas compactas, más oscuras y lisas, menos lineales"): calco alfa sobre cada surco.
    // RODADAS: un calco alfa angosto por rueda y por pasada, apoyado sobre la malla REAL (mismo relieve, interpolado entre
    // columnas como la malla) para que no quede enterrado ni flotando. Nivel de transparencia por antigüedad de la pasada
    // (atlas de 8 columnas en fade_rodada) y ancho que se afina donde la pasada se borra.
    // 12/12 (CLAVOS sobre la CAPA de hielo): con clavos activos y capa fade_hielo, las MISMAS pasadas (mismas trazadas, mismas ruedas)
    // emiten además una cinta fade_rodada_clavos sobre cualquier piso donde hieloAt(d, s) > 0, y la huella propia del piso se atenúa
    // donde hay hielo (quedaría flotando ENCIMA del hielo: va a +8 mm y el hielo a +3 mm). Sin clavos la huella del piso queda como
    // estaba (es la única marca sobre la capa). La cobertura local recorta el ANCHO de la cinta alrededor de su centro (geometría y
    // u juntas: las rayas del atlas no se comprimen, las de afuera terminan primero) → se desvanece con el borde curvo del hielo y
    // sigue continua cuando cambia el piso de abajo. KN5 no tiene color por vértice: el «alfa» es este recorte.
    // ALTURAS: piso +0 · capa fade_hielo +3 mm · huellas del piso +8 mm · clavos +10 mm (encima de las dos, también sobre ICE).
    yield 'huellas';
    if (o.huellas !== false && ROD) {
      const meshH = meshHAt, enHuellaLat = (i, s) => LAT2.toca(dist[i] - 1e-6, dist[i] + 1e-6) && LAT2.clase(dist[i], s, W[i] / 2, K[i], ejeMuerto(i)) != null;
      const rc = CF0(), mats = new Set(), CLV = 'fade_rodada_clavos', capaOn = CLAVOS && !!HF && HF.vals.length > 0, PCLV = RODA.PERFIL.hielo_clavos;
      for (let i = 0; i < n; i++) { const M = ROD.perfil(dist[i]).mat; if (M) mats.add(M); }
      if (capaOn) mats.add(CLV);
      const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
      for (let p = 0; p < ROD.passes.length; p++) { yield 'huellas'; /* REABRIR-40KM */ const P = ROD.passes[p], lvl = Math.max(1, Math.min(7, Math.round(P.edad * 7))), u0 = lvl / 8, u1 = (lvl + 1) / 8;
        // 12/12 SALIDAS: el tramo donde la rueda sale del camino es un calco aparte apoyado en el perfil lateral (spH) + 3 cm,
        // con el material de tierra arrastrada al pasto (barro sobre barro, nieve sobre nieve/hielo). Empieza 0,1 m antes del borde
        // (test341: con 0,6 m dentro del camino el calco de nieve quedaba como una barra blanca sobre el hielo) y se corta donde la pasada se apaga.
        if (P.salida) for (const ws of [-1, 1]) { const secs = [], matOff = m => /barro/.test(m || '') ? 'fade_rodada_barro' : /nieve|hielo|clavos/.test(m || '') ? 'fade_rodada_nieve' : 'fade_salida'; let MO = null;
          for (let i = 0; i < n; i++) { if (!filaRehacer(i)) { secs.push({ cols: [], d: dist[i], step, skip: true }); continue; } const I = P.I[i], half = 0.27 * (P.ancho / 0.2) * (0.9 + 0.7 * Math.min(1, I / Math.max(0.05, P.edad))) /* test345: más ancha (pasto aplastado + tierra arrastrada) */, sw = P.c[i] + ws * ROD.sepAt(P, i) / 2, hwI = W[i] / 2;
            if (I < 0.06 || Math.abs(sw) < hwI - half - 0.12) { secs.push({ cols: [0, 1, 2].map(() => ({ x: C[i][0], y: C[i][1], h: hs[i], u: u0 })), d: dist[i], step, skip: true }); continue; }
            if (!MO) MO = matOff(ROD.perfil(dist[i]).mat);
            secs.push({ cols: [-1, 0, 1].map(f => { const sc = sw + f * half, [x, y] = pos(i, sc); return { x, y, h: 0, u: u0 + (u1 - u0) * (f + 1) / 2, i, sc, s: sc }; }), d: dist[i], step, skip: false }); }
          if (!MO) continue;
          const fine = []; for (let k = 0; k < secs.length; k++) { const A = secs[k], B = secs[k + 1]; fine.push(A); if (B && !A.skip && !B.skip) for (const q of subSecs(A, B, 4)) { q.skip = false; fine.push(q); } }
          for (const q of fine) if (!q.skip) for (const c of q.cols) { const hw = Wat(c.i) / 2, e = Math.abs(c.s) - hw;
            if (e < -0.02) { c.h = meshH(q.d, c.i, c.s) + 0.008; continue; }
            const i0 = Math.max(0, Math.min(n - 1, Math.floor(c.i))), i1 = Math.min(n - 1, i0 + 1), t = Math.max(0, Math.min(1, c.i - i0)), si = c.s > 0 ? 0 : 1;
            c.h = spH(SP[i0][si].pts, Math.max(0, e)) * (1 - t) + spH(SP[i1][si].pts, Math.max(0, e)) * t + 0.07; /* test347: con +3 cm quedaba a 0–4 cm de la banda sb_ y la banquina (LOOSE) y AC la tapaba */ }
          for (const m of ribbonMeshes(fine, closed, 'RODADA', MO, 6, rc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; m.salida = true; meshes.push(m); } }
        const PERF_MAT = {}; { const PR = (typeof RODADAS !== 'undefined' && RODADAS.PERFIL) || {}; for (const k in PR) if (PR[k] && PR[k].mat && !PERF_MAT[PR[k].mat]) PERF_MAT[PR[k].mat] = PR[k]; } // SUP-07: perfil de cada calco
        // UX M2: un calco que pisa el eje (o su vecino) es de los dos lados: queda apoyado en la malla sin las ediciones de un lado. lejos(i) =
        // la rueda en i−1, i, i+1 está de un mismo lado y más lejos del eje que lo más ancho que puede ser su calco.
        const HB = LAT2 ? Math.max(0.2, ...Object.values(RODA.PERFIL || {}).map(q => (q && q.ancho || 0) * (q && q.calco || 1))) * (P.ancho / 0.2) * 1.6 + 0.01 : 0;
        for (const ws of [-1, 1]) for (const MAT of mats) { const sR = i => P.c[i] + ws * ROD.sepAt(P, i) / 2, lejos = i => { const s0 = sR(i), g = Math.sign(s0); for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) if (!(sR(j) * g > HB)) return false; return true; };
          const secs = [], BARRO9 = MAT === 'fade_rodada_barro' && !capaOn && SKINS.length > 0; // 12/12: sobre la piel honda del barro, 9 columnas y filas de 0,25 m (con 3 el calco quedaba plano sobre el surco)
          // una cinta por material de calco: donde cambia la superficie, la pasada sigue con el calco del piso nuevo
          for (let i = 0; i < n; i++) { if (!filaRehacer(i)) { secs.push({ cols: [], d: dist[i], step, skip: true }); continue; } const PF = ROD.perfil(dist[i]), wC = ROD.calcoPeso ? ROD.calcoPeso(MAT, dist[i], P.c[i]) : (PF.mat === MAT ? 1 : 0) /* SUP-07: peso del calco en el fundido entre pisos */, propio = wC > 0.02, capa = capaOn && MAT === CLV && !propio, PX = propio ? (PF.mat === MAT ? PF : (PERF_MAT[MAT] || PF)) : PCLV, I = P.I[i] * (P.principal ? 1 : PX.sec), rt = !!(o.rutAt && o.rutAt(dist[i]));
            if (P.salida && Math.abs(P.c[i] + ws * ROD.sepAt(P, i) / 2) > W[i] / 2 - PX.ancho * (P.ancho / 0.2) - 0.05) { secs.push({ cols: [0, 1, 2].map(() => ({ x: C[i][0], y: C[i][1], h: hs[i], u: u0 })), d: dist[i], step, skip: true }); continue; } // la parte fuera del camino la dibuja el bloque SALIDAS
            if ((!propio && !capa) || I < 0.06 || rt || (LAT2 && lejos(i) && enHuellaLat(i, sR(i))) /* UX M2: como en los huellones de siempre, pero solo la rueda de ese lado */) { secs.push({ cols: [0, 1, 2].map(() => ({ x: C[i][0], y: C[i][1], h: hs[i], u: u0 })), d: dist[i], step, skip: true }); continue; }
            const half = PX.ancho * (P.ancho / 0.2) * (0.9 + 0.7 * Math.min(1, I / Math.max(0.05, P.edad))) * (PX.calco || 1) /* 12/12: nieve, lugar para los grumos */ * (propio && !capa ? Math.max(0.15, wC) : 1) /* SUP-07: la cinta se angosta en el fundido */, hwI = W[i] / 2, cs = Math.max(-hwI + half + 0.05, Math.min(hwI - half - 0.05, P.c[i] + ws * ROD.sepAt(P, i) / 2)); // nunca fuera del camino
            const cols = (BARRO9 ? [-4, -3, -2, -1, 0, 1, 2, 3, 4] : [-1, 0, 1]).map(f => { const o2 = f * half / (BARRO9 ? 4 : 1), sc = cs + o2, [x, y] = pos(i, sc); return { x, y, h: 0, u: u0 + (u1 - u0) * (o2 / half + 1) / 2, i, sc, s: sc }; });
            secs.push({ cols, d: dist[i], step, skip: false }); }
          if (!secs.some(q => !q.skip)) continue;
          // filas intermedias cada 0,5 m como la malla, y altura sobre la malla real + 8 mm (clavos + 10 mm)
          // (con capa de hielo: filas cada 0,25 m, para que el recorte por cobertura siga el borde curvo y termine en punta)
          const parts = Math.max(1, (rodCfg && rodCfg.filas) || 4) * (capaOn || BARRO9 ? 2 : 1);
          const fine = []; for (let k = 0; k < secs.length; k++) { const A = secs[k], B = secs[k + 1]; fine.push(A); const XF = masFilas.size && parts === 4 ? masFilas.get(A.cols[0] ? A.cols[0].i : -1) : null; /* PHASE41: en un pozo, las mismas filas que la malla */ if (B && !A.skip && !B.skip) for (const q of subSecs(A, B, XF ? XF.slice(1, -1) : parts)) { q.skip = false; if (XF) q.pozo = true; fine.push(q); } }
          // cobertura de hielo por fila y por LADO de la rueda: cada mitad de la cinta se recorta hacia el centro según la cobertura
          // en el centro, a media mitad y en el borde de esa mitad (la menor manda) → la cinta no sale del borde curvo del hielo.
          // Clavos: f = cobertura; huella del piso: f = 1 − cobertura (con el máximo de los tres puntos). Fila con f < 6 %: se saltea
          // (la punta queda de ~1 cm: sin triángulos degenerados ni corte visible).
          if (capaOn) { const FMIN = 0.06;
            for (let k = 0; k < fine.length; k++) { const q = fine[k]; if (q.skip) continue; if (MAT === CLV && ROD.perfil(q.d).mat === MAT) continue; // ICE: clavos propios
              const c1 = q.cols[1], sC = c1.s != null ? c1.s : c1.sc, cvC = hieloAt(q.d, sC);
              const fs = q.cols.map((c, j) => { if (j === 1) return 1; const sE = c.s != null ? c.s : c.sc, cvs = [cvC, hieloAt(q.d, (sC + sE) / 2), hieloAt(q.d, sE)];
                return MAT === CLV ? sm(Math.min(...cvs)) : 1 - sm(Math.max(...cvs)); });
              const fC = MAT === CLV ? sm(cvC) : 1 - sm(cvC);
              if (fs[0] >= 1 && fs[2] >= 1) continue;
              if (fC < FMIN || Math.max(fs[0], fs[2]) < FMIN) { fine[k] = { ...q, skip: true }; continue; }
              fine[k] = { ...q, cols: q.cols.map((c, j) => { const f = j === 1 ? 1 : Math.max(FMIN, fs[j]); return { ...c, x: c1.x + (c.x - c1.x) * f, y: c1.y + (c.y - c1.y) * f, sc: c1.sc + (c.sc - c1.sc) * f, s: c1.s + (c.s - c1.s) * f, u: c1.u + (c.u - c1.u) * f }; }) }; } }
          const lift = MAT === CLV ? 0.010 : 0.008;
          for (const q of fine) if (!q.skip) { const sinL = !!LAT2 && !(lejos(Math.floor(q.cols[0].i)) && lejos(Math.min(n - 1, Math.ceil(q.cols[0].i)))); for (const c of q.cols) c.h = meshH(q.d, c.i, c.s, sinL) + lift + (q.pozo ? 0.006 : 0); }
          if (MAT === CLV) {
            // CLAVOS (hielo fase 2): el atlas tiene 8 columnas = 4 estados de maniobra (recta, curva leve, curva fuerte, frenada)
            // × 2 edades (fresca: pasada con edad ≥ 0,6; vieja: el resto). Cambiar de columna entre dos filas estiraría la textura
            // de un estado al otro, así que la cinta se parte en tramos por estado; cada tramo se extiende ~1 m sobre el siguiente
            // (filas d−1 … d+0,5) para que no quede un corte. El estado sale de |K| y BZ de ctxAt (determinista).
            // fu = posición a lo ancho dentro de la columna (0..1), recortada por la cobertura del hielo alrededor del centro.
            const age = P.edad >= 0.6 ? 0 : 1, EC = new Map(), est = d => { const key = Math.round(d * 2); let e = EC.get(key); if (e === undefined) { const c = ctxAt(Math.max(0, Math.min(dist[n - 1], key / 2))); e = RODA.estadoClavos(c.K, c.BZ); EC.set(key, e); } return e; };
            const fu = c => (c.u - u0) / (u1 - u0);
            for (let e = 0; e < 4; e++) { const col = e * 2 + age;
              const F = fine.map(q => q.skip ? q : [-1, -0.5, 0, 0.5].some(o2 => est(q.d + o2) === e) ? { ...q, cols: q.cols.map(c => ({ ...c, u: (col + fu(c)) / 8 })) } : { ...q, skip: true });
              if (!F.some(q => !q.skip)) continue;
              // curva fuerte: los desconchados del atlas están en u alto = borde EXTERIOR. Afuera tiene signo opuesto a K (convención
              // del núcleo): con K > 0 el exterior queda en s negativo → u invertida en todo ese tramo continuo.
              if (e === 2) for (let a = 0; a < F.length;) { if (F[a].skip) { a++; continue; } let b = a, sK = 0; while (b < F.length && !F[b].skip) sK += ctxAt(F[b++].d).K;
                if (sK > 0) for (let j = a; j < b; j++) F[j] = { ...F[j], cols: F[j].cols.map(c => ({ ...c, u: (2 * col + 1) / 8 - c.u })) }; a = b; }
              for (const m of ribbonMeshes(F, closed, 'RODADA', MAT, 6, rc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; m.clavos = e; meshes.push(m); } }
            continue; }
          // 12/12 NIEVE: la principal en zona de frenada (ctxAt BZ ≥ 0,45) usa la columna 0 del atlas (= columna 7 + manchones de hielo
          // expuesto). Se parte la cinta en tramos por estado que comparten la fila de corte (sin superposición: con mezcla real se
          // oscurecería el solape); la columna 0 tiene el mismo surco que la 7, así que el cambio solo agrega o quita el hielo.
          if (MAT === 'fade_rodada_nieve' && P.principal && lvl === 7) {
            const fz = q => { const c = ctxAt(Math.max(0, Math.min(dist[n - 1], q.d))); return c.BZ >= 0.45 ? 1 : 0; }, Z = fine.map(q => q.skip ? -1 : fz(q));
            if (Z.some(z => z === 1)) { const fu = c => (c.u - u0) / (u1 - u0);
              for (const z of [0, 1]) { const F = fine.map((q, k) => q.skip || !(Z[k] === z || (k > 0 && Z[k - 1] === z)) ? { ...q, skip: true } : z ? { ...q, cols: q.cols.map(c => ({ ...c, u: fu(c) / 8 })) } : q);
                if (!F.some(q => !q.skip)) continue;
                for (const m of ribbonMeshes(F, closed, 'RODADA', MAT, 6, rc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; if (z) m.nieveHielo = true; meshes.push(m); } }
              continue; } }
          for (const m of ribbonMeshes(fine, closed, 'RODADA', MAT, 6, rc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; meshes.push(m); } } }
    } else if (o.huellas !== false && typeof o.rutAt === 'function') {
      const hsh = x => { const v = Math.sin(x * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
      const vn = x => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return hsh(i) * (1 - t) + hsh(i + 1) * t; };
      const mk = side => {
        const secs = [];
        for (let i = 0; i < n; i++) {
          if (!filaRehacer(i)) { secs.push({ cols: [], d: dist[i], step, skip: true }); continue; } // M8-C2
          const hw = W[i] / 2; let r = o.rutAt(dist[i]); r = r ? { ...r } : { D: 0, tw: 0.78 + 0.1 * Math.sin(dist[i] / 37 + 1) }; // test60: huellas en todo el camino (antes solo en zonas de surco)
          if (hw < r.tw + 0.5) { secs.push({ cols: [0, 1, 2, 3, 4].map(() => ({ x: C[i][0], y: C[i][1], h: hs[i], u: 0 })), d: dist[i], step, skip: true }); continue; }
          if (r.follow !== false) r.c = (r.c || 0) - Math.sign(K[i]) * Math.min(0.3, Math.abs(K[i]) * 15);
          const rw = r.rw || 0.23, lim = Math.max(0, hw - r.tw - rw - 0.2); r.c = Math.max(-lim, Math.min(lim, r.c || 0));
          const d = dist[i], wob = (vn(d / 17 + side * 5) - 0.5) * 0.12, half = rw + 0.22 + (vn(d / 9 + side * 11) - 0.5) * 0.14; // test232: ~0,9 m de calco (la zona compactada por ruedas de 185–205 mm que no pisan siempre igual); test61
          const ctr = r.c + side * r.tw + wob;
          const cols = [-1, -0.5, 0, 0.5, 1].map((f, k) => { const sc = ctr + f * half, [x, y] = pos(i, sc); return { x, y, h: surfH(i, sc) + rutOff(r, sc) + 0.012, u: k / 4, i, sc }; });
          secs.push({ cols, d, step, skip: false });
        }
        return secs;
      };
      const hc = CF0();
      for (const side of [-1, 1])
        for (const m of ribbonMeshes(mk(side), closed, 'HUELLA', 'fade_huella', 8, hc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; meshes.push(m); }
    }
    // 11/12 (Lucas: "no me gustan los pisos": cortes rectos, plano/repetido). PARCHES: calcos de foto del piso, apoyados en la malla
    // real, SOLO visuales (sin física: el nombre DECAL_ no es una clave de superficie de AC).
    //  · Transición: donde cambia el material del camino (cualquier par), el piso que viene se mete sobre los últimos L m del
    //    anterior con un borde irregular (manchones que crecen hasta cubrirlo todo en el límite) → no queda un corte recto.
    //  · Manchas: cada 18–48 m (determinista) un manchón grande más oscuro o más claro del mismo piso → rompe la repetición.
    // Calcos de ancho completo: u métrico (8 m) + desplazamiento; v de 0 a 1 a lo largo del calco (la textura la arma app.js).
    if (o.parches && o.parches.mats) {
      const PC = o.parches, has = k => PC.mats.has(MAT[k]), pc = CF0(), Lt = PC.L || 10;
      const hsh = x => { const v = Math.sin(x * 91.3458 + 47.853) * 43758.5453; return v - Math.floor(v); };
      const fiAt = d => { let a = 0, b = n - 1; if (d <= dist[0]) return 0; if (d >= dist[n - 1]) return n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (dist[m] <= d) a = m; else b = m; } return a + (d - dist[a]) / ((dist[b] - dist[a]) || 1); };
      const decal = (dA, dB, mat, u0, z) => { // filas cada 0,5 m de dA a dB, 9 columnas de borde a borde
        const L = dB - dA; if (L < 2) return; if (DIRTY && !DIRTY.has(BKD(dA))) return; const secs = [];
        for (let k = 0, nr = Math.ceil(L / 0.5); k <= nr; k++) { const d = dA + L * k / nr, fi = fiAt(d), i = Math.min(n - 2, Math.floor(fi)), t = fi - i, hw = Wat(fi) / 2 - 0.04;
          const cols = []; for (let c = 0; c < 9; c++) { const sc = -hw + 2 * hw * c / 8, pa = pos(i, sc), pb = pos(i + 1, sc);
            cols.push({ x: pa[0] * (1 - t) + pb[0] * t, y: pa[1] * (1 - t) + pb[1] * t, h: meshHAt(d, fi, sc) + z, u: u0 + (sc + 4) / 8 }); }
          secs.push({ cols, d: d - dA, step: L / nr }); }
        for (const m of ribbonMeshes(secs, false, 'PARCHE', mat, L, A2 ? { next: pc.next, blq: () => BKD(dA) } : pc)) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; meshes.push(m); } };
      for (let i = 1; i < n; i++) { const A = SURF[i - 1], B = SURF[i], fam = m => (m === 'gravel' || m === 'loose' ? 'ripio' : m); if (fam(MAT[A]) === fam(MAT[B]) || !has(B)) continue; // entre ripios la foto es la misma
        let i0 = i - 1; while (i0 > 0 && SURF[i0 - 1] === A && dist[i] - dist[i0 - 1] < Lt) i0--;
        const L = Math.min(Lt, (dist[i] - dist[i0]) * 0.9); decal(dist[i] - L, dist[i], 'fade_tr_' + MAT[B], hsh(i), 0.005); }
      if (PC.manchas !== false) for (let d = 10 + 20 * hsh(o.semillaBordes || 1), k = 0; d < dist[n - 1] - 15; k++) {
        const len = 6 + 8 * hsh(d * 0.37 + k), i0 = Math.floor(fiAt(d)), i1 = Math.ceil(fiAt(d + len)), key = SURF[i0];
        let ok = has(key); for (let j = i0; ok && j <= i1; j++) ok = SURF[j] === key;
        if (ok) decal(d, d + len, 'fade_mancha_' + MAT[key] + (hsh(d + 3.1) < 0.55 ? '_o' : '_c'), hsh(d * 1.7), 0.004);
        d += len + 18 + 30 * hsh(d * 0.11 + k * 7.7); } }
    // HIELO universal (fase 1): UNA capa calco `fade_hielo` encima de cualquier piso (un solo material, sin texturas por piso).
    // Grilla de 0,5 m (filas cada 0,5 m, columnas cada 0,5 m desde el eje), apoyada en la malla real + 3 mm (las rodadas van
    // a +8 mm: el hielo queda DEBAJO). Cobertura: campo de ruido determinista con semilla muestreado en los VÉRTICES; el umbral
    // es el cuantil (1 − cobertura) de todos los vértices → más cobertura = superconjunto. test310 (bordes en escalera de 0,5 m):
    // el borde ahora sigue la isolínea del ruido (marching squares: en las celdas cortadas se interpola lineal sobre las aristas,
    // mismo recorte que CLIP en los límites entre pisos), con una octava fina (~0,9 m) que lo hace irregular.
    // UV: u dentro de la columna del atlas (8 variantes, espejo cada 2 m), v = metros / 2. Solo visual (DECAL_).
    if (HF && HF.vals.length) {
      const { secs, VA, thr, nseg, NC1, NR } = HF, hc = CF0(), CEL = HF.CEL; {
        const tri = s => { let x = ((s / 2) % 2 + 2) % 2; return x < 1 ? x : 2 - x; }, used = [...new Set([...VA].filter(v => v >= 0))].sort((a, b) => a - b);
        const P4 = [[0, 0], [1, 0], [1, 1], [0, 1]]; // (a a lo largo, b a lo ancho): esquinas A[c], B[c], B[c+1], A[c+1]
        for (const vi of used) { let m = null, idx = null;
          // test311: el marching squares dejaba triángulos de área ~0 (cruces sobre una esquina, columnas recortadas al borde) y vértices
          // sin caras → normales nulos → la exportación abortaba (SIDEVIS). Se limpian antes de guardar la malla.
          const limpia = q => { const ok = q.f.filter(([i, j, k]) => { const A = q.v[i], B = q.v[j], C = q.v[k], ux = B[0] - A[0], uy = B[1] - A[1], vx = C[0] - A[0], vy = C[1] - A[1]; return Math.abs(ux * vy - uy * vx) > 1e-6; });
            const map = new Map(), v = [], uv = []; const id = i => { if (!map.has(i)) { map.set(i, v.length); v.push(q.v[i]); uv.push(q.uv[i]); } return map.get(i); };
            q.f = ok.map(([i, j, k]) => [id(i), id(j), id(k)]); q.v = v; q.uv = uv; return q; };
          const nuevo = () => { if (m && m.f.length) limpia(m); if (m && m.f.length) { m.name = 'DECAL_' + m.name; m.sideVis = true; m.blend = true; m.hielo = vi; meshes.push(m); } m = newMesh(`${hc.next()}HIELO`, 'fade_hielo'); idx = new Map(); };
          nuevo();
          for (let r = 0; r < nseg; r++) { const A = secs[r], B = secs[(r + 1) % NR], dA = A.d, dB = r + 1 < NR ? B.d : A.d + A.step;
            if (m.v.length > 60000) nuevo();
            if (A2) { const bk = BKD(A.dd + A.step / 2); if (m.blk !== undefined && m.blk !== bk) nuevo(); m.blk = bk; } // M8-C2: una malla por bloque
            for (let c = 0; c < NC1; c++) { if (VA[r * NC1 + c] !== vi) continue;
              const C4 = [A.cols[c], B.cols[c], B.cols[c + 1], A.cols[c + 1]], F = C4.map(p => p.z - thr);
              if (F.every(x => x < 0)) continue; const out = [];
              // clave de vértice compartido: esquina (fila, col) o cruce sobre la arista (fila, col, dir)
              const K = [[r, c], [r + 1, c], [r + 1, c + 1], [r, c + 1]];
              for (let j = 0; j < 4; j++) { const j2 = (j + 1) % 4, f1 = F[j], f2 = F[j2]; if (f1 >= 0) out.push([P4[j], 'p' + K[j]]);
                if ((f1 >= 0) !== (f2 >= 0)) { const t = f1 / (f1 - f2), ka = K[j] + '', kb = K[j2] + '', key = ka < kb ? 'e' + ka + '|' + kb : 'e' + kb + '|' + ka;
                  out.push([[P4[j][0] + (P4[j2][0] - P4[j][0]) * t, P4[j][1] + (P4[j2][1] - P4[j][1]) * t], key]); } }
              if (out.length < 3) continue;
              const vid = ([a, b], key) => { if (idx.has(key)) return idx.get(key);
                const g = f => (C4[0][f] * (1 - b) + C4[3][f] * b) * (1 - a) + (C4[1][f] * (1 - b) + C4[2][f] * b) * a, sc = g('sc');
                m.v.push([g('x'), g('y'), g('h')]); m.uv.push([(vi + 0.04 + 0.92 * tri(sc)) / 8, (dA + (dB - dA) * a) / 2]); idx.set(key, m.v.length - 1); return m.v.length - 1; };
              const ids = out.map(([p, key]) => vid(p, key));
              for (let j = 1; j + 1 < ids.length; j++) m.f.push([ids[0], ids[j], ids[j + 1]]); } }
          nuevo(); } } }
    // M8-C2: arquitectura 2 → UV de las bandas con el ancho de su pieza, bloque de cada malla, orden y nombres por bloque
    let A2INFO = null;
    if (A2) { for (const m of meshes) if (m.__a2uv) sbUVArq2(m); A2INFO = arq2Finalizar(meshes, dist, n);
      const P0 = DIRTY ? o.rango.previo : null;
      if (DIRTY) { const U = arq2Unir(meshes, P0.meshes, DIRTY, dist, n); meshes.length = 0; for (const m of U) meshes.push(m);
        // estado por estación que leen taludAt / relieveAt: lo de las estaciones de bloques que no se rehicieron, de la cuenta anterior
        const E0 = P0.arq2.est; for (let si = 0; si < 2; si++) for (let i = 0; i < n; i++) if (!DIRTY.has(BI[i])) { TALROW[si][i] = E0.TALROW[si][i]; BANDROW[si][i] = E0.BANDROW[si][i]; }
        if (o.sideVis && P0.sideBands) for (const t of ['L', 'R']) { const keep = P0.sideBands[t].filter(r => !DIRTY.has(r.b)); sideBands[t] = keep.concat(sideBands[t]); }
        for (const k of Object.keys(P0.SB && P0.SB.Wp || {})) if (!(k in SBWP)) { const p = +k.split('_').pop(); if (!DIRTY.has(BLQ(p * SB_P))) SBWP[k] = P0.arq2.sbwp[k]; } }
      if (o.sideVis) for (const t of ['L', 'R']) sideBands[t].sort((a, b) => a.d - b.d || a.b - b.b);
      A2INFO.sig = SIG; A2INFO.gsig = GSIG; A2INFO.rango = RANGO; A2INFO.est = { TALROW, BANDROW, SKINS }; A2INFO.sbwp = { ...SBWP };
      if (DIRTY && P0.stones) { A2INFO.statsAprox = true; A2INFO.st0 = [P0.stones, P0.cordonDetalle]; }
      // las funciones del resultado (taludAt, meshH, ctxAt…) guardan el contexto de esta cuenta: sin soltar el camino anterior quedaría
      // retenida la cadena entera de resultados de todas las ediciones (memoria que crece). Lo que hacía falta de él ya se copió.
      if (o.rango) o.rango = { ...o.rango, previo: null }; }
    yield 'cierre';
    const segs = routeSegs();
    for (const m of meshes) m.route = true;
    // LAT-C T4 · taludAt(d, e, lado): superficie del costado en (d global, e = m desde el borde de la calzada, lado +1 izq / −1 der).
    // Devuelve { x, y, h (visual = física + relieve; no incluye los terrones de ≤ 5 cm de la banda), hFis (física), relieve, sobreCanal
    // (m sobre el fondo de la cuneta / pie del perfil), pendiente (dh/de física, en la zona 'talud'), eTal (inicio de la cara del talud),
    // e0, e1 (bordes de la malla fina), eCresta, zona: 'talud' (malla fina, afuera de la banda) | 'cara' (cara del talud dentro de la
    // banda) | 'banda' (calzada, franja, canal, cordón: sin relieve) | 'campo' (afuera) } o null fuera del recorrido. Es la MISMA
    // función que usa la malla SIDEVIS_TALUD_*: la vegetación (T5) debe consumirla en vez de rehacer el ruido.
    // LAT-ITER2 (17/12/2026): afuera de la malla fina (zonas cara/banda/campo) x, y se interpolan entre las dos estaciones como h; antes
    // quedaban en la estación i (saltos de ~2 m a lo largo): los calcos de tierra de las matas de la cara salían estirados hasta 2,5 m
    // (los «huevos fritos» de las capturas de lat_v1 en AC) y las matas de la cara/campo se alineaban en filas por estación.
    const posT = (i, j, t, lado, e) => { const a = pos(i, lado * (W[i] / 2 + e)); if (j === i || !(t > 0)) return a; const b = pos(j, lado * (W[j] / 2 + e)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const taludAt = (d, e, lado) => {
      const I = talIdx(d); if (!I) return null; const si = lado > 0 ? 0 : 1, { i, j, t } = I;
      const P0 = SP[i][si].pts, P1 = SP[j][si].pts; let fo0 = Infinity, fo1 = Infinity;
      for (let k = 1; k < P0.length - 2; k++) fo0 = Math.min(fo0, P0[k][1]); for (let k = 1; k < P1.length - 2; k++) fo1 = Math.min(fo1, P1[k][1]);
      const fondo = fo0 + (fo1 - fo0) * t, A = TALROW[si][i], B = TALROW[si][j], rl = relieveAt(d, e, lado);
      const tA = SP[i][si].eTal, tB = SP[j][si].eTal, eTal = tA != null && tB != null ? tA + (tB - tA) * t : null;
      if (A && B) { const e0 = A.cols[0].e + (B.cols[0].e - A.cols[0].e) * t, eA1 = A.cols[A.cols.length - 1].e, e1 = eA1 + (B.cols[B.cols.length - 1].e - eA1) * t;
        if (e >= e0 && e <= e1) { const pa = rowAt(A, Math.min(e, eA1)), pb = rowAt(B, Math.min(e, B.cols[B.cols.length - 1].e)), hF = pa.h + (pb.h - pa.h) * t;
          return { x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t, h: hF + rl, hFis: hF, relieve: rl, sobreCanal: hF - fondo, pendiente: (pa.sl || 0) + ((pb.sl || 0) - (pa.sl || 0)) * t, eTal, e0, e1, eCresta: crestE(A) + (crestE(B) - crestE(A)) * t, zona: 'talud' }; }
        const hF = spH(P0, e) + (spH(P1, e) - spH(P0, e)) * t, [x, y] = posT(i, j, t, lado, e);
        return { x, y, h: hF + rl, hFis: hF, relieve: rl, sobreCanal: hF - fondo, pendiente: null, eTal, e0, e1, eCresta: null, zona: e < e0 ? (eTal != null && e > eTal ? 'cara' : 'banda') : 'campo' }; }
      const hF = spH(P0, e) + (spH(P1, e) - spH(P0, e)) * t, [x, y] = posT(i, j, t, lado, e);
      return { x, y, h: hF, hFis: hF, relieve: 0, sobreCanal: hF - fondo, pendiente: null, eTal, e0: null, e1: null, eCresta: null, zona: 'banda' };
    };
    const RES = { taludAt, perfilInfo, rodadas: ROD, meshH: meshHAt, meshHFis, ejeMuerto, ...(LAT2 ? { lateral: LAT2 } : {}), hieloAt, meshes, segs, C, T, hs, raw, dist, total, n, K, W, SL, SURF, PAT, SCR, closed, CS, DL: DLs, DR: DRs, EX, ...(EXs ? { EXs } : {}), surfH, SP, CKL, CKR, CF, cuts, CROWN, crownAt, tipos: BTT, pesos: BTW, variantes: VTT, patrones: PS ? { semilla: PS.seed, pista: PS.th, version: 2 } : null, HUM, HO, FOR, accessPts, ctxAt, stones: stats, cordonDetalle: stats.cordon, sideBands: o.sideVis ? sideBands : null, ...(A2INFO && A2INFO.st0 ? { stones: A2INFO.st0[0], cordonDetalle: A2INFO.st0[1] } : {}), SB: { W: SB_W, P: SB_P, M: SB_M, ...(A2 ? { Wp: Object.fromEntries(Object.keys(SBWP).sort().map(k => [k, sbAnchoPieza(k)])) } : {}) }, ...(A2 ? { arq: 2, arq2: A2INFO } : {}), ...(TERR ? { terreno: TERR } : {}) };
    if (A2INFO) delete A2INFO.st0;
    RES.avisosTrazado = calzadasSePisan(RES); // Fase 3: zonas donde las calzadas se pisan (aviso, no bloquea)
    return RES;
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
        for (const secs of [vL, vR]) for (const m of ribbonMeshes(secs, false, 'GRASS', 'verge', 7, { next: () => 3600 + (kv++) }, 1500, null, EDGE_TILE)) meshes.push(m);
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
  // ---------- PAISAJE REGIONAL (sesión 2, 07/12): relieve procedural de formas GRANDES sobre el terreno natural ----------
  // No es ruido de alta frecuencia: lomas/colinas (ondas largas), montículos sueltos de distinto tamaño, cañadones (crestas
  // negativas estrechas) y vegas (fondos aplanados). Crece desde 0 junto al camino (después del talud) hasta 100 % a ~45 m.
  //  rio_grande: estepa abierta, lomas bajas redondeadas 1–3 m, montículos 0,2–1,8 m, cañadones de ~1,5 m.
  //  tolhuin: ecotono, colinas 6–12 m, laderas, valles y vegas.  Mismo `seed` = mismo paisaje.
  const PAIS = { rio_grande: { oct: [[260, 7], [90, 2.6], [30, 0.7], [10, 0.12]], mont: [0.9, 30, 0.3, 2.8, 6, 28], can: [300, 2.6, 0.06], vega: 0.35 } /* test161: 1–3 m no se veía desde el camino */,
    tolhuin: { oct: [[520, 22], [170, 7], [50, 2], [15, 0.4]], mont: [0.5, 40, 0.5, 2.5, 8, 30], can: [380, 3.0, 0.05], vega: 0.5 } };
  const phash = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const pnoise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b);
    return (phash(i, j, s) * (1 - u) + phash(i + 1, j, s) * u) * (1 - w) + (phash(i, j + 1, s) * (1 - u) + phash(i + 1, j + 1, s) * u) * w; };
  function reliefAt(pz, x, y) { const P = PAIS[pz && pz.tipo]; if (!P) return 0; const sd = pz.seed || 1, K = pz.k ?? 1; let h = 0;
    P.oct.forEach(([L, A], q) => { h += (pnoise(x / L + q * 17.3, y / L - q * 9.1, sd + q) - 0.5) * 2 * A; });
    const [dens, cell, h0, h1, r0, r1] = P.mont, ci = Math.floor(x / cell), cj = Math.floor(y / cell); // montículos: uno o ninguno por celda, sin repetir forma
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const I = ci + di, J = cj + dj; if (phash(I, J, sd + 91) > dens) continue;
      const mx = (I + phash(I, J, sd + 92)) * cell, my = (J + phash(I, J, sd + 93)) * cell, r = r0 + (r1 - r0) * phash(I, J, sd + 94), hh = h0 + (h1 - h0) * Math.pow(phash(I, J, sd + 95), 2), el = 0.6 + 0.8 * phash(I, J, sd + 96), an = phash(I, J, sd + 97) * 6.283;
      const dx = x - mx, dy = y - my, lx = (dx * Math.cos(an) + dy * Math.sin(an)) / el, ly = -dx * Math.sin(an) + dy * Math.cos(an), d = Math.sqrt(lx * lx + ly * ly) / r; if (d < 1) h += hh * Math.pow(Math.cos(d * Math.PI / 2), 2); }
    const [cl, cd, cw] = P.can, n = pnoise(x / cl + 3.1, y / cl - 7.7, sd + 50) - 0.5; if (Math.abs(n) < cw) { const t = 1 - Math.abs(n) / cw; h -= cd * t * t * (3 - 2 * t); } // cañadón
    if (h < 0) h *= 1 - P.vega * Math.min(1, -h / 2); // vegas: los bajos se aplanan
    if (h < 0) h *= 0.4; // test162 (KN5 medido): los bajos dejaban el camino sobre un terraplén de 4 m → predominan lomas y montículos
    return h * K; }
  const reliefRamp = (best, xe) => { let w = (best - (xe || 6) - 3) / 42; w = w < 0 ? 0 : w > 1 ? 1 : w; return w * w * (3 - 2 * w); };
  function terrainPointH(ctx, x, y, sinLagos /* UX M3: la altura antes del pincel (los lagos van después) */) {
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
      if (best < 0) h = hc + slr * Math.max(-hw, Math.min(hw, bLat)) - depth - ((o.ladosIndep /* UX M2, proyectos nuevos: la hondura de la cuneta de ESE lado (antes la mayor de las dos bajaba también la otra mitad) */ ? left ? bS[16] : bS[17] : bS[10]) || 0);
      else if (best < xe + 0.1) h = Math.min(edgeH - Dd, tg(xe)) - 0.45 - 0.5 * Math.max(0, -sl) * (o.res || 4);
      else {
        const t = tg(best);
        if (o.edgeFix) {
          // el detalle natural del terreno se suma de a poco (sin el sesgo de las copas), y desde 30 m vuelve al natural
          const allow = 0.03 + 0.1 * Math.max(0, best - xe), hc2 = t + Math.max(-allow, Math.min(allow, h - off - t));
          if (best <= 30) h = hc2; else { let w = Math.min(1, (best - 30) / 25); w = w * w * (3 - 2 * w); h = hc2 * (1 - w) + h * w; }
        } else { let w = Math.min(1, (best - xe) / Math.max(6, B)); w = w * w * (3 - 2 * w); h = t * (1 - w) + h * w; }
        // M3-ALT-C (solo si el camino se armó con «Adaptar el terreno al camino»: bS[24..29]). Del lado con desnivel MEDIDO (peso wc > 0)
        // el terreno es el natural del modelo (hNat, no la rasante) recortado por los dos taludes que salen del borde del costado (tg(xe)):
        // sube como mucho 1/H:V de desmonte (corte) y baja como mucho 1/H:V de terraplén hasta encontrar el terreno («daylight» de
        // diseño vial). Se mezcla con lo de siempre según wc, y de 30 a 55 m del borde vuelve a lo de siempre (que ahí ya es el natural).
        if (bS.length > 24) { const wc0 = left ? bS[24] + (bS[25] - bS[24]) * bT : bS[26] + (bS[27] - bS[26]) * bT;
          if (wc0 > 0) { let f = Math.min(1, Math.max(0, (best - 30) / 25)); f = f * f * (3 - 2 * f); const wc = wc0 * (1 - f);
            if (wc > 0) { const h0 = tg(xe), dx = best - xe, dl = Math.max(h0 - dx / bS[29], Math.min(h0 + dx / bS[28], hNat)); h = h * (1 - wc) + dl * wc; } } }
        if (o.paisaje) h += reliefAt(o.paisaje, x, y) * reliefRamp(best, xe);
      }
      if (o.carve) { const cv = o.carve(x, y); if (cv > 0) h = Math.min(h, hNat - 0.15) - cv; }
      if (o.lakes && !sinLagos) h = lakeAdj(o.lakes, x, y, h);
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
    if (o.paisaje && bS) h += reliefAt(o.paisaje, x, y) * reliefRamp(best, Fz + 4);
    if (o.carve) { const cv = o.carve(x, y); if (cv > 0) h = Math.min(h, hNat - 0.15) - cv; } // el cauce sigue su nivel natural aunque el camino suba al puente
    if (o.lakes && !sinLagos) h = lakeAdj(o.lakes, x, y, h);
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
  // UX M3 · m desde lo que ocupa el camino (≤ 0 = calzada, cordón, cuneta, banquina o talud, o el camino lateral aplanado); Infinity = lejos.
  // Es el mínimo entre TODOS los tramos cercanos, cada uno con el ancho de su costado de ESE lado (terrainPointH usa solo el más cercano)
  function caminoFn(ctx) {
    const { o, cs, hx, hy, cells } = ctx, bbox = o.bbox, libre = s => s[12] !== undefined && !isNaN(s[4]) ? null : Math.max(o.flat, s[9] || 0);
    let mx = 0; for (const s of o.segs) { const f = libre(s); mx = Math.max(mx, s[6] + (f == null ? Math.max(s[14], s[15]) : f)); } const rr = Math.ceil((mx + 2 * o.res + 62) / cs);
    return (x, y) => { const cx = Math.floor((x - bbox.minx) / cs), cy = Math.floor((y - bbox.miny) / cs); let m = Infinity;
      for (let Y = Math.max(0, cy - rr); Y <= Math.min(hy - 1, cy + rr); Y++) for (let X = Math.max(0, cx - rr); X <= Math.min(hx - 1, cx + rr); X++) { const list = cells[Y * hx + X]; if (!list) continue;
        for (const si of list) { const s = o.segs[si], vx = s[2] - s[0], vy = s[3] - s[1], L2 = vx * vx + vy * vy || 1e-9; let t = ((x - s[0]) * vx + (y - s[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = s[0] + vx * t - x, dy = s[1] + vy * t - y, f = libre(s), e = Math.sqrt(dx * dx + dy * dy) - s[6] - (f != null ? f : vx * (y - s[1]) - vy * (x - s[0]) > 0 ? s[14] : s[15]); if (e < m) m = e; } }
      return m; };
  }
  // UX M3 · pincel de terreno (src/pincel.js, o.pincel): evaluador sobre la grilla del terreno. null sin pinceladas (la altura de siempre)
  const pincelGrilla = (ctx, nx, ny, hay) => { const { o } = ctx; return o.pincel ? o.pincel.grilla({ nx, ny, res: o.res, minx: o.bbox.minx, miny: o.bbox.miny, hay, base: (x, y) => terrainPointH(ctx, x, y, true), camino: caminoFn(ctx) }) : null; };
  const conLagos = (o, x, y, h) => o.lakes ? lakeAdj(o.lakes, x, y, h) : h;
  // altura de cada punto editado SIN el pincel (ter.sinPincel): el horizonte, que pasa por debajo del borde del terreno, usa la menor de las dos
  const anotaSin = (ter, k, h, s) => { if (s !== h) (ter.sinPincel || (ter.sinPincel = new Map())).set(k, Math.fround(s)); else if (ter.sinPincel) ter.sinPincel.delete(k); };
  function terrenoMenorFn(ter, bbox, res) { const f = terrainHeightFn(ter, bbox, res); if (!ter.sinPincel || !ter.sinPincel.size) return f; const { nx, H, sinPincel: M } = ter, h0 = k => M.has(k) ? M.get(k) : H[k];
    return (x, y) => { const t = f(x, y); if (t == null) return t; const fi = (x - bbox.minx) / res, fj = (y - bbox.miny) / res, i = Math.floor(fi), j = Math.floor(fj), k = j * nx + i, a = fi - i, b = fj - j; return Math.min(t, h0(k) * (1 - a) * (1 - b) + h0(k + 1) * a * (1 - b) + h0(k + nx) * (1 - a) * b + h0(k + nx + 1) * a * b); }; }
  const terrenoPincel = (ter, o) => pincelGrilla(terrainCtx(o), ter.nx, ter.ny, (i, j) => ter.need[j * ter.nx + i] === 1); // para la vista previa
  // recalcula el terreno solo dentro de un rectángulo (edición en vivo). Devuelve los puntos de la grilla que cambiaron.
  // solo (UX M3) = 'pincel' (cambiaron pinceladas con el camino protegido) | 'libre': exacto (sin la tolerancia de 0,1 mm: deshacer vuelve al
  // mismo número) y, protegido, sin mirar siquiera los puntos que el pincel no puede tocar: el camino y lo enterrado quedan bit a bit
  function patchTerrain(ter, o, rect, solo) {
    const ctx = terrainCtx(o), { bbox, res } = o, { nx, ny, H, need } = ter, changed = [], PZ = pincelGrilla(ctx, nx, ny, (i, j) => need[j * nx + i] === 1);
    const i0 = Math.max(0, Math.floor((rect.minx - bbox.minx) / res)), i1 = Math.min(nx - 1, Math.ceil((rect.maxx - bbox.minx) / res));
    const j0 = Math.max(0, Math.floor((rect.miny - bbox.miny) / res)), j1 = Math.min(ny - 1, Math.ceil((rect.maxy - bbox.miny) / res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i; if (!need[k]) continue; if (solo && !(solo === 'libre' ? PZ.libreDeBorde(i, j) : PZ.libreDeCamino(i, j))) continue;
      const x = bbox.minx + i * res, y = bbox.miny + j * res, toca = PZ && PZ.toca(i, j), h = toca ? conLagos(o, x, y, PZ.altura(i, j)) : terrainPointH(ctx, x, y); if (PZ) anotaSin(ter, k, h, toca ? conLagos(o, x, y, PZ.base(i, j)) : h);
      if (solo ? Math.fround(h) !== H[k] : Math.abs(h - H[k]) > 1e-4) { changed.push(k, H[k]); H[k] = h; }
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
    const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny), PIN = {}, PZ = pincelGrilla(ctx, nx, ny, (i, j) => !near || !!near[Math.floor((bbox.miny + j * res - bbox.miny) / cs) * hx + Math.floor((bbox.minx + i * res - bbox.minx) / cs)] /* la misma cuenta que need, abajo */);
    for (let j = 0; j < ny; j++) {
      const y = bbox.miny + j * res;
      for (let i = 0; i < nx; i++) {
        const x = bbox.minx + i * res, cx = Math.floor((x - bbox.minx) / cs), cy = Math.floor((y - bbox.miny) / cs);
        if (near && !near[cy * hx + cx]) continue;
        need[j * nx + i] = 1;
        if (PZ && PZ.toca(i, j)) { const h = H[j * nx + i] = conLagos(o, x, y, PZ.altura(i, j)); anotaSin(PIN, j * nx + i, h, conLagos(o, x, y, PZ.base(i, j))); } else H[j * nx + i] = terrainPointH(ctx, x, y);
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
    return { meshes, nx, ny, H, need, CH, ...PIN };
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
  // UX M5 (23/12/2026): la forma de un árbol, aparte del reparto. La usan buildTrees (todo el bosque) y arbolSuelto (uno solo, editor):
  // misma cuenta, así un árbol movido es el mismo árbol.
  function treeTools(o) {
    const { ter, bbox, res } = o, nx = ter.nx, ny = ter.ny, H = ter.H, need = ter.need;
    const hAt = (x, y) => {
      const fi = (x - bbox.minx) / res, fj = (y - bbox.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null;
      const k = j * nx + i; if (!(need[k] && need[k + 1] && need[k + nx] && need[k + nx + 1])) return null;
      const a = fi - i, b = fj - j;
      return { h: H[k] * (1 - a) * (1 - b) + H[k + 1] * a * (1 - b) + H[k + nx] * (1 - a) * b + H[k + nx + 1] * a * b, slope: Math.hypot(H[k + 1] - H[k], H[k + nx] - H[k]) / res };
    };
    const rd = roadDistFn(o.segs, true), LOD = { full: [0, 110], simple: [110, 320], simpleB: [0, 320], card: [320, 20000], cardC: [0, 20000] };
    const hash01 = (a, b, k) => { const v = Math.sin(a * 12.9898 + b * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
    const LVAR = (x, y) => o.leafVar ? ['leaves', 'leavesb', 'leavesc'][Math.floor(hash01(x, y, 991) * 3)] : 'leaves';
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
      const UV = leafUV(slot), N4 = P4.map(p => { const ex = p[0] - C[0], ey = p[1] - C[1], ez = (p[2] - C[2]) + RC * 0.35, L = Math.hypot(ex, ey, ez) || 1; return [ex / L, ey / L, ez / L]; });
      for (const back of [0, 1]) { const b = M.v.length; P4.forEach((p, k) => { M.v.push(p); M.uv.push(UV[k]); M.n.push(N4[k]); });
        if (back) M.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]); else M.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); } };
    const leafSlot = (kind, r) => kind === 0 ? 3 : kind === 2 ? 2 : r < 0.5 ? 0 : 1;
    // FASE3 §9 (memoria, «Plantando vegetación»): las hojas y láminas son la mayor parte de los vértices de un bosque. La cara de atrás
    // repetía la normal de la de adelante en un arreglo nuevo (mismos valores) y cada racimo armaba sus 4 UV aunque solo hay 4 juegos
    // (uno por casillero del atlas). Se comparten esos arreglos: mismos valores, el KN5 no cambia. Las posiciones NO se comparten
    // (el editor sube o baja cada vértice de los árboles en el lugar). Nadie escribe normales ni UV de los árboles en el lugar.
    const LEAF_UV = [], leafUV = slot => LEAF_UV[slot] || (LEAF_UV[slot] = (() => { const u0 = (slot & 1) * 0.5 + 0.005, v0 = (slot >> 1) * 0.5 + 0.005; return [[u0, v0], [u0 + 0.49, v0], [u0 + 0.49, v0 + 0.49], [u0, v0 + 0.49]]; })());
    const CARD_UV = [], cardUV = sl => CARD_UV[sl] || (CARD_UV[sl] = (() => { const u0 = sl / 4 + 0.006, u1 = (sl + 1) / 4 - 0.006; return [[u0, 0.004], [u1, 0.004], [u1, 0.992], [u0, 0.992]]; })());
    // lenga / ñire (latifoliada): tronco con base ensanchada, inclinación y curva; ramas principales en pisos; ramitas; racimos en las puntas
    const broadleaf = (t, full, BM, LM) => { G0 = t[2]; const [x, y, h, , ra, rb] = t, age = R(x, y, 21), Ht = (age < 0.3 ? 4 + ra * 4 : age < 0.9 ? 11 + ra * 9 : 19 + ra * 6) * (t[8] || 1), z0 = h - 0.25;
      const r0 = 0.08 + Ht * (age > 0.9 ? 0.02 : 0.015), lx = (R(x, y, 22) - 0.5) * Ht * 0.07, ly = (R(x, y, 23) - 0.5) * Ht * 0.07, TT = Ht * 0.62, cb = Ht * (0.28 + 0.14 * rb), Wc = Ht * (0.6 + 0.3 * ra);
      const NS = full ? 6 : 3, spine = [], rad = []; for (let i = 0; i <= NS; i++) { const f = i / NS, bend = Math.sin(f * Math.PI) * 0.06 * Ht * (R(x, y, 24) - 0.5); spine.push([x + lx * f * f + bend, y + ly * f * f - bend * 0.5, z0 + TT * f]); rad.push(r0 * (i === 0 ? 1.35 : 1 - 0.55 * f)); }
      tube(BM, spine, rad, full ? 8 : 5, 2.5);
      const at = f => { const i = Math.min(NS - 1, Math.floor(f * NS)), u = f * NS - i, A = spine[i], B = spine[i + 1]; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]; };
      const C = [x + lx * 0.7, y + ly * 0.7, z0 + (cb + Ht) / 2], RC = Wc / 2, slot = leafSlot(1, ra), nb = full ? (Ht < 8 ? 5 : 6 + Math.floor(ra * 4)) : 5; // 03/12: más ramas con hojas (copa llena)
      const tips = [];
      for (let k = 0; k < nb; k++) { const f = cb / TT + (1 - cb / TT) * (k + 0.5) / nb * 1.05, s0 = at(Math.min(1, f)), az = k * 2.39996 + rb * 6 + (R(x, y, 30 + k) - 0.5) * 0.6, el = 0.25 + 0.5 * (k / nb) + (R(x, y, 40 + k) - 0.5) * 0.25;
        const L = RC * (0.75 + 0.35 * R(x, y, 50 + k)) * (1 - 0.3 * k / nb) + (k === nb - 1 ? Ht - TT : 0) * 0.6, dx = Math.cos(az) * Math.cos(el), dy = Math.sin(az) * Math.cos(el), dz = Math.sin(el);
        const pts = [], rr = [], NB = full ? 3 : 2, rb0 = Math.max(0.03, r0 * (0.55 - 0.25 * k / nb)); for (let i = 0; i <= NB; i++) { const u = i / NB; pts.push([s0[0] + dx * L * u, s0[1] + dy * L * u, s0[2] + dz * L * u + 0.12 * L * u * u]); rr.push(rb0 * (1 - 0.8 * u) + 0.01); }
        tube(BM, pts, rr, full ? 5 : 3, 1.5); tips.push([pts[NB], az, L, pts[Math.ceil(NB / 2)]]);
        if (full) for (const sg of [-1, 1]) { const m0 = pts[1], az2 = az + sg * (0.5 + 0.4 * R(x, y, 60 + k)), L2 = L * (0.35 + 0.2 * R(x, y, 70 + k)), e2 = [m0[0] + Math.cos(az2) * L2, m0[1] + Math.sin(az2) * L2, m0[2] + L2 * 0.35];
          tube(BM, [m0, e2], [rb0 * 0.45, 0.012], 3, 1.2); tips.push([e2, az2, L2, null]); } }
      // racimos: en cada punta y a lo largo de la mitad exterior; capas casi horizontales (la lenga arma pisos), algunos verticales
      const sz0 = Math.max(1.5, Ht / 6.5) * (full ? 1.15 : 1.9);
      for (const [p, az, L, mid] of tips) { const nc = full ? 6 + Math.floor(R(p[0], p[1], 81) * 3) : 6;
        for (let j = 0; j < nc; j++) { const q = R(p[0] + j, p[1], 82), rr2 = sz0 * (0.6 + 0.5 * q), c = [p[0] + (R(p[0], p[1] + j, 83) - 0.5) * rr2 * 1.6, p[1] + (R(p[0] + j, p[1] + j, 84) - 0.5) * rr2 * 1.6, p[2] + (R(p[0], p[1], 85 + j) - 0.3) * rr2];
          const pitch = R(p[0], j, 86) < 0.55 ? 0.55 + 0.45 * R(p[1], j, 87) : 0.15 + 0.4 * R(p[1], j, 88); /* oblicuos y casi verticales: de cualquier lado se ve masa, no discos de canto */ leaf(LM, c, sz0 * (0.75 + 0.6 * q), az + R(j, p[0], 89) * 3, pitch, slot, C, RC); }
        if (mid) for (let j = 0; j < (full ? 2 : 1); j++) leaf(LM, [mid[0] + (R(mid[0], j, 92) - 0.5) * sz0, mid[1] + (R(mid[1], j, 93) - 0.5) * sz0, mid[2] + 0.2 + R(j, mid[2], 94) * sz0 * 0.4], sz0 * 0.85, az + 1.3 + j * 1.7, 0.5 + 0.4 * R(j, mid[0], 95), slot, C, RC); }
      // relleno del centro de la copa (que no quede hueca)
      for (let j = 0; j < (full ? 9 : 6); j++) { const q = R(x, y, 150 + j), a = j * 2.4 + rb * 6, rr = RC * (0.15 + 0.35 * q); leaf(LM, [C[0] + Math.cos(a) * rr, C[1] + Math.sin(a) * rr, C[2] + (R(y, x, 160 + j) - 0.3) * (Ht - cb) * 0.4], sz0 * (1.1 + 0.4 * q), a + 1.2, 0.35 + 0.5 * R(x, j, 170), slot, C, RC); }
      return Ht; };
    // conífera (raras en Patagonia sur): tronco recto y verticilos de ramas que caen
    const conifer = (t, full, BM, LM) => { G0 = t[2]; const [x, y, h, , ra, rb] = t, Ht = (7 + ra * 11) * (t[8] || 1), z0 = h - 0.25, r0 = 0.1 + Ht * 0.013;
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
    const card = (t, M) => { const [x, y, h, kind, ra, rb, , edgeB] = t, Ht = kind === 2 ? (edgeB ? 2.2 + ra * 2.4 : 1.2 + ra * 1.5) : (kind === 0 ? 7 + ra * 9 : 6 + ra * 7) * (t[8] || 1), W = kind === 0 ? Ht * 0.68 : kind === 1 ? Ht * 0.85 : Ht * 1.3;
      const sl = kind === 1 ? (ra > 0.5 ? 3 : 1) : kind, UV = cardUV(sl), ang = rb * Math.PI, z0 = h - 0.3;
      for (const a of [ang, ang + Math.PI / 2]) { const dx = Math.cos(a) * W / 2, dy = Math.sin(a) * W / 2, nn = (px, py, pz) => { const ex = px - x, ey = py - y, ez = pz - (z0 + Ht * 0.55) + W * 0.3, L = Math.hypot(ex, ey, ez) || 1; return [ex / L, ey / L, ez / L]; };
        let N4 = null; // la cara de atrás tiene las mismas 4 normales que la de adelante (mismas posiciones): se comparten
        for (const back of [0, 1]) { const c = M.v.length; M.v.push([x - dx, y - dy, z0], [x + dx, y + dy, z0], [x + dx, y + dy, z0 + Ht], [x - dx, y - dy, z0 + Ht]); M.uv.push(UV[0], UV[1], UV[2], UV[3]);
          if (back) M.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); else M.f.push([c, c + 1, c + 2], [c, c + 2, c + 3]); if (!N4) N4 = M.v.slice(c).map(q => nn(q[0], q[1], q[2])); M.n.push(N4[0], N4[1], N4[2], N4[3]); } } };
    // 09/12 (Lucas): árboles inclinados por el viento dominante (oeste → la copa se corre al este)
    const LEAN = Math.max(0, Math.min(1.5, +o.lean || 0)), WAZ = o.windAz != null ? +o.windAz : 0;
    const leanTree = (t, ms) => { if (!LEAN || !ms.length || t[3] === 2) return; const k = LEAN * (0.55 + 0.9 * t[5]), a = WAZ + (t[4] - 0.5) * 0.5, cx = Math.cos(a), cy = Math.sin(a), seen = new Set();
      for (const [M, b] of ms) { if (seen.has(M.v)) continue; seen.add(M.v); const hecho = new Map(); /* FASE3 §9: un vértice compartido (cara de adelante y de atrás de un racimo) sigue compartido después de inclinar */ for (let i = b; i < M.v.length; i++) { const v = M.v[i], z = v[2] - t[2]; if (z <= 0) continue; const w = hecho.get(v); if (w) { M.v[i] = w; continue; } const d = 0.18 * k * z * z / (z + 6); hecho.set(v, M.v[i] = [v[0] + d * cx, v[1] + d * cy, v[2]]); } } };
    const tronco = (M, x, y, h, kind, ra) => {
      const r = kind === 0 ? 0.14 + ra * 0.1 : 0.12 + ra * 0.12, top = 2.8, b = M.v.length, N = 8;
      for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2; M.v.push([x + Math.cos(a) * r, y + Math.sin(a) * r, h - 0.5], [x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, h + top]); M.uv.push([k / N, 0], [k / N, 2]); }
      for (let k = 0; k < N; k++) { const a0 = b + k * 2, a1 = b + k * 2 + 2; M.f.push([a0, a1, a1 + 1], [a0, a1 + 1, a0 + 1]); } };
    // dibuja un árbol en las mallas que da grp(x, y, etiqueta, material, lod, se ve). ramasDe(): ramas hacia el camino [[azimut, largo, alto]…] o null
    const plantar = (t, tier, dead, grp, mark, ramasDe) => { const [x, y, h, kind] = t, LMde = (tag, lod, show) => dead ? { v: [], uv: [], n: [], f: [] } : grp(x, y, tag, LVAR(x, y), lod, show);
      if (tier === 'A') {
        if (kind === 2) { const BM = grp(x, y, 'A0b', 'bark', [0, 90], true), LM = grp(x, y, 'A0l', 'leaves', [0, 90], true); mark(BM); mark(LM); shrub(t, BM, LM); const CM = grp(x, y, 'A2', 'tree', [90, 20000], false); mark(CM); card(t, CM); return 'shrub'; }
        for (const [tg, full, lod, show] of [['A0', true, LOD.full, true], ['A1', false, LOD.simple, false]]) { const BM = grp(x, y, tg + 'b', 'bark', lod, show), LM = LMde(tg + 'l', lod, show); mark(BM); mark(LM); (kind === 0 ? conifer : broadleaf)(t, full, BM, LM); }
        if (ramasDe) { try { const L = ramasDe(); if (L && L.length) { const BM = grp(x, y, 'A0b', 'bark', LOD.full, true); mark(BM);
          for (const [az, La, al] of L) { const zr = h + al; tube(BM, [[x, y, zr], [x + Math.cos(az) * La, y + Math.sin(az) * La, zr + 0.12 * La]], [0.05, 0.015], 4, 1.5); } } } catch (e) { /* sin catálogo no se dibujan ramas extra */ } }
        if (!dead) { const CM = grp(x, y, 'A2', 'tree', LOD.card, false); mark(CM); card(t, CM); } return 'A'; }
      if (tier === 'B' && kind !== 2) { const BM = grp(x, y, 'B1b', 'bark', LOD.simpleB, true), LM = LMde('B1l', LOD.simpleB, true); mark(BM); mark(LM); (kind === 0 ? conifer : broadleaf)(t, false, BM, LM);
        if (!dead) { const CM = grp(x, y, 'B2', 'tree', LOD.card, false); mark(CM); card(t, CM); } return 'B'; }
      const CM = grp(x, y, 'C2', 'tree', LOD.cardC, true); mark(CM); card(t, CM); return 'C'; };
    return { hAt, rd, LOD, LEAN, hash01, tube, leanTree, tronco, plantar };
  }
  async function buildTrees(o, progress) {
    const { bbox } = o, T = treeTools(o), { hAt, rd, leanTree, hash01, LOD, LEAN, tube, plantar, tronco } = T; // UX M5: la forma de cada árbol sale de treeTools (también la usa el editor)
    const base = o.base || 4, cand = [], CL = o.clear || 3;
    const seed = o.seed | 0; // Fase 2: semilla opcional por tramo; 0 conserva el patrón histórico
    // VEG-01 (13/12/2026): límite del bosque. o.treeline = { tl: altura del límite (m s. n. m., SIDECAT.treeline), h0: altura
    // del origen local }. Arriba de tl ± 60 m (ruido de ~150 m, el borde no es una curva de nivel) no hay árboles; en la franja
    // de 80 m por debajo quedan cada vez menos y más bajos (hasta 0,4 de la altura) y, pegado al límite, achaparrados (forma
    // de arbusto, como la lenga achaparrada del límite en Tierra del Fuego). Sin o.treeline (proyectos guardados antes) no cambia nada.
    const TL = o.treeline && Number.isFinite(+o.treeline.tl) ? { tl: +o.treeline.tl, h0: +o.treeline.h0 || 0, franja: o.treeline.franja > 0 ? +o.treeline.franja : 80, ruido: o.treeline.ruido >= 0 ? +o.treeline.ruido : 60 } : null;
    let nSobreLimite = 0, nFranja = 0;
    // Tarea B (24/11/2026): Biblioteca claude_v1. La DISTRIBUCIÓN no cambia: se sortea la
    // variante/escala/giro de cada árbol colocado y se registra SOLO la instancia
    // (posición/tipo/variante/escala/giro, regla de peso del catálogo); las mallas OBJ se
    // copian al ZIP al exportar. El visor sigue dibujando la versión simple (lámina/3D).
    const bib = (typeof window !== 'undefined' && window.BIBLIOTECA && window.BIBLIOTECA.listo) ? window.BIBLIOTECA : null;
    const bibRng = bib ? bib.rngDe((seed ^ 0x4142) | 0) : null; // misma semilla del tramo ⇒ mismo bosque
    const bibInst = [];
    if (typeof window !== 'undefined') window.__bibDebug = { bib: !!bib, listo: bib ? bib.listo() : null, rng: !!bibRng, placed: 0, pushed: 0, errors: [] };
    // el barrido de candidatos recorre toda la zona en grilla; en tramos largos son millones de celdas,
    // así que cede el hilo cada tanto (si no, el navegador corta la página)
    let gyTot = Math.ceil(bbox.maxy / base) - Math.floor(bbox.miny / base), gyI = 0, t0v = performance.now(), prv = null;
    for (let gy = Math.floor(bbox.miny / base); gy <= Math.ceil(bbox.maxy / base); gy++) {
      gyI++;
      for (let gx = Math.floor(bbox.minx / base); gx <= Math.ceil(bbox.maxx / base); gx++) {
        const r0 = hash2(gx, gy, 1 + seed), [x, y] = treeCell(gx, gy, base, seed, o.jitter);
        const t = hAt(x, y); if (!t || t.slope > 1.3) continue;
        const sp = o.spacingAt(x, y, t.h, t.slope); if (!sp) continue;
        let kind = o.kindAt(x, y, t.h), hs = 1;
        if (TL) { // VEG-01
          const lim = TL.tl + (vn2c(x / 150, y / 150, 31 + seed) - 0.5) * 2 * TL.ruido, f = (t.h + TL.h0 - (lim - TL.franja)) / TL.franja;
          if (f >= 1) { nSobreLimite++; continue; }
          if (f > 0) { if (hash2(gx, gy, 7 + seed) < 0.75 * f) continue; hs = 1 - 0.6 * f; if (f > 0.6 && hash2(gx, gy, 8 + seed) < (f - 0.6) / 0.4) kind = 2; nFranja++; }
        }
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
        cand.push([x, y, t.h, kind, hash2(gx, gy, 4 + seed), hash2(gx, gy, 5 + seed), r0 * (1 + Math.max(0, Math.min(dr, 140) - 40) / 50), edge && kind === 2, hs, gx, gy]);
      }
      if ((prv = yieldIfOver(t0v)) != null) { if (progress) progress(0.4 * gyI / gyTot); await prv; t0v = performance.now(); }
    }
    let list = cand;
    if (list.length > o.maxTrees) { list = cand.slice().sort((a, b) => a[6] - b[6]).slice(0, o.maxTrees); }
    // troncos con choque (objetos WALL) para los árboles cercanos al camino
    const walls = [];
    if (o.trunkDist) {
      let wm = null, tw = 0;
      let iL = -1;
      for (const [x, y, h, kind, ra] of list) { iL++;
        if (kind === 2 || rd(x, y, o.trunkDist + 1) > o.trunkDist) continue;
        if (!wm || wm.v.length > 50000) { wm = newMesh(`${o.wallCounter()}WALL`, 'bark'); wm.block = 18; wm.arb = []; wm.physOnly = true; /* test242: el cilindro de choque se veía como un tronco grueso recto al lado del árbol inclinado; el tronco visible lo pone el árbol */ walls.push(wm); }
        wm.arb.push(iL); tronco(wm, x, y, h, kind, ra);
        if ((++tw & 2047) === 0 && (prv = yieldIfOver(t0v)) != null) { await prv; t0v = performance.now(); }
      }
    }
    const meshes = [...walls], PER = 3000;
    // ---------- vegetación 3D con niveles de detalle de Assetto Corsa (lodIn/lodOut por malla, agrupadas en celdas de 90 m) ----------
    // A (≤ 40 m del camino): 3D completo hasta 110 m · 3D simple 110–320 m · lámina más allá
    // B (≤ 200 m): 3D simple hasta 320 m · lámina más allá · C (lejos): lámina (no se distingue a esa distancia)
    const CELL = 90;
    // M5-I1: topes por km (topePorKm): hasta KM_REF (8 km) son los de siempre (1800 / 9000 / 400); más largo crecen con el largo, para que
    // un tramo largo tenga los mismos árboles completos por km que uno de 8 km (antes 1800 para todo el recorrido: 36 por km a 50 km).
    const AMAX = topePorKm(o.max3d || 1800, o.km), BMAX = topePorKm(o.maxSimple || 9000, o.km), BIBMAX = topePorKm(o.bibFullMax || 400, o.km), season = o.season || 'summer';
    const groups = new Map(); let n3d = 0, nSimple = 0, nCard = 0, nLogs = 0, nShrub = 0;
    // M5-I5: generación por sector (o.ventana): un grupo de una celda que no puede caer en el sector (ni en su halo) se arma igual (mismas
    // cuentas, topes, nombres y orden) pero sus vértices se sueltan al terminar cada árbol (ver finally): g._off guarda cuántos había.
    const VEN = o.ventana && o.C && o.dist ? ventanaSector(o.C, o.dist, o.ventana) : null, celdaFuera = new Map(), tocadas = new Set();
    const fueraCelda = (x, y) => { const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), k = cx + ',' + cy; let f = celdaFuera.get(k);
      if (f === undefined) celdaFuera.set(k, f = VEN.fueraRect(cx * CELL - 15, cy * CELL - 15, (cx + 1) * CELL + 15, (cy + 1) * CELL + 15)); return f; }; // ±15 m: copas y láminas salen de la celda
    const grp = (x, y, tag, mat, lod, show) => { const key = Math.floor(x / CELL) + ',' + Math.floor(y / CELL) + '|' + tag + '|' + mat + '|' + lod[1]; let g = groups.get(key);
      if (!g || g.v.length + (g._off || 0) > 60000) { g = newMesh('TREES_' + tag + '_' + (meshes.length), mat); g.blocks = []; g.arb = []; if (mat !== 'bark') g.n = []; g.lod = lod; g.pvHide = !show; if (VEN && fueraCelda(x, y)) { g.fuera = true; g._off = 0; g._offF = 0; } groups.set(key, g); meshes.push(g); }
      if (g.fuera) tocadas.add(g); return g; };
    // reparto por distancia al camino (los más cercanos primero)
    const ranked = list.map((t, i) => [t, rd(t[0], t[1], 260), i]).sort((p, q) => p[1] - q[1]); let nA = 0, nB = 0, iRk = 0, nBibFull = 0, nCastor = 0;
    // UX M5: qué árbol es cada uno (celda de la grilla: la identidad estable) y qué bloques lo dibujan (m.arb, un número por bloque).
    // fl: tipo (0–2) · 0/4/8 = nivel A/B/C · 16 lo dibuja la biblioteca · 32 seco (castores) · 64 arbusto de borde · 128 tronco caído · 256 claro, no se dibuja
    const nA5 = list.length, B5 = { v: 1, seed, base, jitter: o.jitter == null ? 1 : o.jitter, n: nA5, gx: new Int32Array(nA5), gy: new Int32Array(nA5), fl: new Uint16Array(nA5), bib: new Int32Array(nA5).fill(-1), hs: new Map(), rm: new Map() }, deL = new Int32Array(nA5); let iA = -1;
    for (const [t, dr, iL] of ranked) { const leanMs = []; iA++; deL[iL] = iA; B5.gx[iA] = t[9]; B5.gy[iA] = t[10]; if (t[8] !== 1) B5.hs.set(iA, t[8]); try {
      // cada árbol puede llevar cientos de triángulos: en tramos largos esto tarda minutos, se cede el hilo seguido
      if ((iRk++ & 511) === 511 && (prv = yieldIfOver(t0v)) != null) { if (progress) progress(0.4 + 0.6 * iRk / ranked.length); await prv; t0v = performance.now(); }
      const [x, y, h, kind, ra] = t, tier = dr <= 40 && nA < AMAX ? 'A' : dr <= 200 && nB < BMAX ? 'B' : 'C';
      // 09/12 (Lucas): bosque afectado por castores — solo junto a agua/mallín (castorAt lo decide la app con el mapa), nunca pegado al camino
      const cz = o.castorAt && kind === 1 && dr > 45 /* test245: un seco pelado a 25 m del camino desentonaba; Lucas no quiere pelados cerca */ ? +o.castorAt(x, y) || 0 : 0, dead = cz > 0 && hash01(x, y, 777) < cz;
      if (dead && tier === 'C' && hash01(x, y, 778) < 0.6) { nCastor++; B5.fl[iA] = kind | 256; continue; } // claro abierto en el bosque roído
      B5.fl[iA] = kind | (tier === 'A' ? 0 : tier === 'B' ? 4 : 8) | (dead ? 32 : 0) | (t[7] ? 64 : 0);
      const mark = M => { if (M.blocks) { M.blocks.push(M.v.length); M.arb.push(iA); } if (LEAN) leanMs.push([M, M.v.length]); }; let bibFull = false;
      // Biblioteca claude_v1 (Tarea B): registro de instancia por árbol colocado.
      // kind 1 (latifoliada) → L_REN · kind 0 (conífera, rara) → L_ADU · kind 2 (arbusto de borde) → NIRE.
      if (bib && bibRng) {
        try {
          let sw = bib.sortearArbol(kind === 2 || (!dead && bibRng() < 0.5) ? 'NIRE' : 'L_REN', bibRng); /* 10/12: ñire arreglado (UV de hojas y pie centrado): mitad ñire tupido, mitad lenga cerca del camino */ if (sw.tipo === 'L_REN' && !dead) sw.escala = +(sw.escala * 0.8).toFixed(3); if (dead) sw = bib.sortearArbol('L_REN', bibRng, { seca: true }); /* 08/12 (Lucas: árbol pelado feo): L_ADU sale ralo y espinoso, va L_REN tupido */ for (let k = 0; k < 6 && sw.seca && dr < 45 && !dead; k++) sw = bib.sortearArbol('L_REN', bibRng); // 03/12 (Lucas): nada de árboles secos pelados cerca del camino
          if (t[8] < 1) sw.escala = +(sw.escala * t[8]).toFixed(3); // VEG-01: más bajos cerca del límite del bosque
          const ins = { x: +x.toFixed(2), y: +y.toFixed(2), z: +h.toFixed(2), tipo: sw.tipo, variante: sw.variante, escala: sw.escala, giro: sw.giro, dr: +dr.toFixed(1) };
          B5.bib[iA] = bibInst.length; bibInst.push(ins);
          // v17 (Claude 30/11, Lucas: "los árboles no son los que hiciste"): dentro de 40 m (y hasta 400, mismo criterio que
          // BIBLIOTECA.instanciasAMallas) el árbol lo pone la biblioteca; no se dibuja ADEMÁS el procedural encima.
          // VEG-05: la instancia queda marcada (full) y la fusión toma exactamente esas, con un tope aparte para rocas y troncos.
          if (dr <= 40 && nBibFull < BIBMAX) { bibFull = true; nBibFull++; ins.full = 1; B5.fl[iA] |= 16; } else ins.full = 0;
          if (typeof window !== 'undefined' && window.__bibDebug) window.__bibDebug.pushed++; // dr: distancia al camino, para el LOD de la fusi?n
        } catch (e) { if (typeof window !== 'undefined' && window.__bibDebug) { window.__bibDebug.errors.push(String(e && e.message || e)); } }
      }
      if (typeof window !== 'undefined' && window.__bibDebug) window.__bibDebug.placed++;
      // tronco caído en el suelo del bosque (cerca del camino, no pegado)
      if (o.logs !== false && tier === 'A' && kind === 1 && ra < (dead ? 0.35 : 0.04) && dr > CL + 2 && dr < (dead ? 40 : 30)) { const BM = grp(x, y, 'A0b', 'bark', LOD.full, true), a2 = t[5] * Math.PI * 2, L = 3 + ra * 60, he = hAt(x + Math.cos(a2) * L, y + Math.sin(a2) * L); if (he) { mark(BM); B5.fl[iA] |= 128;
          tube(BM, [[x, y, h + 0.15], [x + Math.cos(a2) * L, y + Math.sin(a2) * L, he.h + 0.12]], [0.2 + t[5] * 0.15, 0.12], 6, 2); nLogs++;
          if (bib && bibRng) { try { const sc = bib.sortearArbol('L_CAI', bibRng); bibInst.push({ x: +x.toFixed(2), y: +y.toFixed(2), z: +h.toFixed(2), tipo: 'L_CAI', variante: sc.variante, escala: sc.escala, giro: sc.giro, dr: +dr.toFixed(1) }); } catch (e) { } }
          continue; } }
      if (tier === 'A') { nA++; if (bibFull) { n3d++; continue; } } // v17: la geometría es la de la biblioteca (tronco con colisión sigue en WALL)
      else if (tier === 'B' && kind !== 2) { nB++; if (dead) nCastor++; }
      // Ramas hacia el camino (Tarea B, decisión de Lucas 16:53): 0..3 ramas de 1,5–3,2 m a
      // 1–3 m de alto, dibujadas como tubos de corteza hacia el eje del camino. SIN colisión:
      // van a la malla visual 'bark', jamás a walls/WALL. Devuelve [[azimut, largo, alto]…]
      const ramasDe = bib && bibRng && kind === 1 && dr >= 0 && dr < CL + 5 ? () => { const ramas = bib.sortearRamas(bibRng); if (!ramas.length) return null;
        const gx = rd(x + 0.5, y, 60) - rd(x - 0.5, y, 60), gy = rd(x, y + 0.5, 60) - rd(x, y - 0.5, 60), hacia = Math.atan2(gy, gx) + Math.PI; // dirección hacia el eje del camino
        const L = ramas.map(r => [hacia + (r.azimut_deg - 180) * Math.PI / 180, r.largo_m, r.altura_m]); B5.rm.set(iA, L); return L; } : null;
      const q = plantar(t, tier, dead, grp, mark, ramasDe); if (q === 'shrub') nShrub++; else if (q === 'A') n3d++; else if (q === 'B') nSimple++; else nCard++;
    } finally { leanTree(t, leanMs);
      if (tocadas.size) { for (const g of tocadas) { g._off += g.v.length; g._offF += g.f.length; g.v = []; g.uv = []; g.f = []; if (g.n) g.n = []; g.blocks = []; } tocadas.clear(); } } } // M5-I5
    // control de calidad: dentro de 40 m del camino no debe quedar ningún árbol de láminas visible de cerca
    const planesNear = ranked.filter(([t, dr]) => dr <= 40).length - Math.min(AMAX, ranked.filter(([t, dr]) => dr <= 40).length);
for (const w of walls) for (let i = 0; i < w.arb.length; i++) w.arb[i] = deL[w.arb[i]]; for (const g of meshes) if (g.arb) g.arb = Int32Array.from(g.arb); // UX M5: número de árbol = lugar en el orden por distancia (gx, gy…)
    for (const g of meshes) if (g.fuera) g.fuera = { v: g._off, f: g._offF }; // M5-I5: vacías, con lo que habrían tenido
    return { meshes, count: list.length, candidates: cand.length, trunks: walls.reduce((a, m) => a + m.f.length / 16, 0), nSobreLimite, nFranja, n3d, nLogs, nSimple, nCard, nShrub, planesNear, season, nCastor,
      bibInstancias: bibInst.length ? bibInst : undefined, bosque: B5 }; // Tarea B: SOLO posición/tipo/variante/escala/giro
  }


  // ---------- Piedras a los costados del camino ----------
  // o: r (resultado de buildRoute), ter, bbox, res, densityAt(i) -> 0..1, wallCounter()
  const ICO_T = (1 + Math.sqrt(5)) / 2;
  const ICO_V = [[-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0], [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T], [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1]].map(v => { const L = Math.hypot(...v); return v.map(c => c / L); });
  const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  // UX M5: un árbol solo, con la misma forma que le dio buildTrees. T = treeTools(o); q = { gx, gy, fl (como bosque.fl), hs, rm } y F = { seed, base, jitter }.
  // Devuelve { x, y, h, kind, ra, rb, piezas: [malla suelta con tag, mat, lod, pvHide] }; h null = ahí no hay terreno generado.
  function arbolCelda(F, gx, gy) { const [x, y] = treeCell(gx, gy, F.base, F.seed, F.jitter); return { x, y, ra: hash2(gx, gy, 4 + F.seed), rb: hash2(gx, gy, 5 + F.seed) }; }
  function arbolSuelto(T, F, q) {
    const c = arbolCelda(F, q.gx, q.gy), g = T.hAt(c.x, c.y), kind = q.fl & 3, piezas = [], out = { ...c, h: g ? g.h : null, kind, piezas }; if (!g || (q.fl & (16 | 128 | 256))) return out; // de la biblioteca, caído o claro: sin mallas propias
    const t = [c.x, c.y, g.h, kind, c.ra, c.rb, 0, !!(q.fl & 64), q.hs == null ? 1 : q.hs], ms = [], M = new Map();
    T.plantar(t, (q.fl & 12) === 0 ? 'A' : (q.fl & 12) === 4 ? 'B' : 'C', !!(q.fl & 32), (x, y, tag, mat, lod, show) => { const k = tag + '|' + mat; let m = M.get(k); if (!m) { m = newMesh(tag, mat); m.tag = tag; if (mat !== 'bark') m.n = []; m.lod = lod; m.pvHide = !show; M.set(k, m); piezas.push(m); } return m; },
      m => { if (T.LEAN && m.tag) ms.push([m, m.v.length]); }, q.rm && q.rm.length ? () => q.rm : null);
    T.leanTree(t, ms); return out;
  }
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
  // PHASE41 (23/12/2026): UNA roca apoyada en el suelo. Esfera de 42 puntos deformada con ruido suave (sin puntas), achatada, inclinada con la pendiente y con
  // la base enterrada: hund = parte del alto bajo el suelo. zAt(x, y) = altura del suelo. Las caras que quedan enteras bajo tierra no se guardan.
  // Devuelve cuánto sobresale (m).
  let ROCA42 = null; function roca42() { if (ROCA42) return ROCA42; const V = ICO_V.map(v => v.slice()), F = [], M = new Map(), med = (a, b) => { const k = a < b ? a + '|' + b : b + '|' + a; if (M.has(k)) return M.get(k); const v = V[a].map((x, i) => x + V[b][i]), L = Math.hypot(...v); V.push(v.map(x => x / L)); M.set(k, V.length - 1); return V.length - 1; };
    for (const [a, b, c] of ICO_F) { const p = med(a, b), q = med(b, c), r = med(c, a); F.push([a, p, r], [p, b, q], [r, q, c], [p, q, r]); } return ROCA42 = { V, F }; }
  function rocaSuelo(m, x, y, zAt, r, q) { const R = roca42(), sd = q.sd | 0, sx = q.sx || 1.2, sz = q.sz || 0.8, ca = Math.cos(q.ang || 0), sa = Math.sin(q.ang || 0), hund = q.hund ?? 0.4, h0 = zAt(x, y); if (h0 == null || !isFinite(h0)) return 0;
    const e = r * 0.8, gx = ((zAt(x + e, y) ?? h0) - (zAt(x - e, y) ?? h0)) / (2 * e), gy = ((zAt(x, y + e) ?? h0) - (zAt(x, y - e) ?? h0)) / (2 * e), lim = v => Math.max(-0.7, Math.min(0.7, v)) * 0.8, tx = lim(gx), ty = lim(gy);
    const f1 = 6.283 * hash2(sd, 1, 801), f2 = 6.283 * hash2(sd, 2, 801), f3 = 6.283 * hash2(sd, 3, 801), P = R.V.map(([X, Y, Z], k) => { const f = 1 + 0.16 * Math.sin(2.1 * X + f1) + 0.13 * Math.sin(2.6 * Z + 1.3 * Y + f2) + 0.09 * Math.sin(4.3 * X - 3.7 * Z + f3) + 0.1 * (hash2(sd, k, 802) - 0.5), lx = X * f * r * sx, ly = -Z * f * r, lz = (Y > 0 ? Math.pow(Y, 0.8) : Y) * f * r * sz; return [lx * ca - ly * sa, lx * sa + ly * ca, lz]; });
    let lo = Infinity, hi = -Infinity; for (const p of P) { p[2] += p[0] * tx + p[1] * ty; } for (const p of P) { const d = p[2] - p[0] * tx - p[1] * ty; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    let zc = h0 - lo - (hi - lo) * hund; const G = P.map(p => zAt(x + p[0], y + p[1]) ?? h0); { let ex = -Infinity; R.V.forEach((v, k) => { if (v[1] < -0.45) ex = Math.max(ex, zc + P[k][2] - G[k]); }); if (ex > -0.03) zc -= ex + 0.03; } // ningún punto de la base asoma
    const b = m.v.length; let sobre = 0; const usa = new Map(), id = k => { if (!usa.has(k)) { usa.set(k, m.v.length); m.v.push([x + P[k][0], y + P[k][1], zc + P[k][2]]); m.uv.push([0.5 + (P[k][0] * ca + P[k][1] * sa) / 1.6 + hash2(sd, 5, 803), 0.5 + (P[k][2] + 0.5 * (P[k][1] * ca - P[k][0] * sa)) / 1.6 + hash2(sd, 6, 803)]); } return usa.get(k); };
    P.forEach((p, k) => { sobre = Math.max(sobre, zc + p[2] - G[k]); }); if (sobre < 0.01) return 0;
    for (const [a, c, d] of R.F) if (Math.max(zc + P[a][2] - G[a], zc + P[c][2] - G[c], zc + P[d][2] - G[d]) > -0.06) m.f.push([id(a), id(c), id(d)]); void b; return sobre; }

  function buildRocks(o) {
    const r = o.r, hAt = terrainHeightFn(o.ter, o.bbox, o.res), groups = { wall: [], vis: [] };
    let count = 0, big = 0;
    const seed = (o.seed || 0) | 0;
    const bib = (typeof window !== 'undefined' && window.BIBLIOTECA && window.BIBLIOTECA.listo) ? window.BIBLIOTECA : null;
    const bibRng = bib ? bib.rngDe((seed ^ 0x524F434B) | 0) : null; // seed derivado para rocas (no colisiona con el rng de A?rboles)
    const bibInst = [];
    const hsh = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn1 = (x, sd) => { const i0 = Math.floor(x), f = x - i0, t = f * f * (3 - 2 * f); return hsh(i0, sd) * (1 - t) + hsh(i0 + 1, sd) * t; };
    if (typeof window !== 'undefined') window.__rkDebug = { called: true, bib: !!bib, bibRng: !!bibRng, nRocks: 0, registered: 0, latAbsMax: 0, latAbsMin: 999, densZero: 0, hashSkip: 0, hNull: 0, bins: new Array(20).fill(0), colision: 0, enterradoMin: 999, enterradoMax: 0, manchonMin: 999, manchonMax: 0 };
    const meshFor = (isWall) => {
      const g = isWall ? groups.wall : groups.vis; let m = g[g.length - 1];
      if (!m || m.v.length > 50000) { m = newMesh(isWall ? `${o.wallCounter()}WALL` : 'ROCKS_' + g.length, 'boulder'); m.block = 12; g.push(m); }
      return m;
    };
    for (let i = 0; i < r.n; i++) for (const side of [1, -1]) {
      const dens = o.densityAt(i); if (dens <= 0) { if (typeof window !== 'undefined' && window.__rkDebug) window.__rkDebug.densZero++; continue; }
      // Tarea K2 punto 6: manchones de 5-30 m (densidad 0 a ~3 piedras/m) con semilla del tramo.
      const _escalaManchon = 5 + 25 * hsh(i + 97, side + 11);
      const manchon = 0.5 + 0.5 * vn1((r.dist ? r.dist[i] : i) / _escalaManchon, side + 31); // 0..1
      const _pico = typeof o.cordonPiedrasAt === 'function' ? +o.cordonPiedrasAt(r.dist ? r.dist[i] : i, side) : (o.cordonPiedras != null ? +o.cordonPiedras : 1.2); // test56: morro por tramo
      if (hash2(i, side, 11) > dens * 0.13 * manchon * _pico) { if (typeof window !== 'undefined' && window.__rkDebug) window.__rkDebug.hashSkip++; continue; }
      const size = 0.25 + Math.pow(hash2(i, side, 12), 2.2) * 1.6;
      const EXl = r.EXs ? r.EXs[side > 0 ? 0 : 1] : r.EX, lat = side * (r.W[i] / 2 + EXl + size + hash2(i, side, 13) * 5);
      const nx = -r.T[i][1], ny = r.T[i][0], x = r.C[i][0] + nx * lat, y = r.C[i][1] + ny * lat, h = hAt(x, y);
      if (typeof window !== 'undefined' && window.__rkDebug) { window.__rkDebug.nRocks++; window.__rkDebug.latAbsMax = Math.max(window.__rkDebug.latAbsMax, Math.abs(lat)); window.__rkDebug.latAbsMin = Math.min(window.__rkDebug.latAbsMin, Math.abs(lat)); }
      if (h == null) { if (typeof window !== 'undefined' && window.__rkDebug) window.__rkDebug.hNull++; continue; }
      if (bib && bibRng && Math.abs(lat) <= 40) {
        try {
          const zona = Math.abs(lat) <= 6 ? 'cordon' : 'cuneta';
          const sr2 = bib.sortearRoca(bibRng, zona);
          // Tarea K2 punto 6: piedra mas al PIE que en la cresta (distribucion U sobre
          // la banda del cordon: 0 en la cresta, 1 en los pies), hundida 20-40 %,
          // inclinada segun la pendiente, colision solo >= 25 cm.
          const _u = hsh(i + 7, side + 3);
          const _off = (_u < 0.5 ? _u * 2 : (1 - _u) * 2); // 0 cresta, 1 pies
          const _latRoca = side * (r.W[i] / 2 + EXl + 0.9 + 1.8 * _off);
          const _xR = r.C[i][0] + (-r.T[i][1]) * _latRoca;
          const _yR = r.C[i][1] + (r.T[i][0]) * _latRoca;
          const _hR = hAt(_xR, _yR);
          if (_hR != null) {
            const _enterrado = 0.20 + 0.20 * hsh(i + 11, side + 5); // 20-40 %
            const _tam = sr2.tam_m;
            const _zR = _hR - _tam * _enterrado;
            const _inclin = (side > 0 ? -1 : 1) * (5 + 15 * hsh(i + 13, side + 7)); // limitacion: solo Y en la fusion
            bibInst.push({ x: +_xR.toFixed(2), y: +_yR.toFixed(2), z: +_zR.toFixed(2), tipo: sr2.tipo, variante: sr2.variante, escala: sr2.escala, giro: sr2.giro, dr: +Math.abs(_latRoca).toFixed(1), enterrado_pct: Math.round(_enterrado * 100), inclin_deg: +_inclin.toFixed(1), colision: _tam >= 0.25 });
            if (typeof window !== 'undefined' && window.__rkDebug) {
              window.__rkDebug.registered++;
              const _bin = Math.min(19, Math.floor(Math.abs(_latRoca) / 10));
              window.__rkDebug.bins[_bin]++;
              if (_tam >= 0.25) window.__rkDebug.colision++;
              window.__rkDebug.enterradoMin = Math.min(window.__rkDebug.enterradoMin, Math.round(_enterrado * 100));
              window.__rkDebug.enterradoMax = Math.max(window.__rkDebug.enterradoMax, Math.round(_enterrado * 100));
              window.__rkDebug.manchonMin = Math.min(window.__rkDebug.manchonMin, +manchon.toFixed(3));
              window.__rkDebug.manchonMax = Math.max(window.__rkDebug.manchonMax, +manchon.toFixed(3));
            }
          }
        } catch (e) { if (typeof window !== 'undefined' && window.__bibDebug) { window.__bibDebug.errors = window.__bibDebug.errors || []; window.__bibDebug.errors.push(String(e && e.message || e)); } }
      }
      if (o.relieve2) { // PHASE41 (proyectos nuevos): 10–60 cm de radio (casi todas chicas) en lugar de hasta 2,9 m; choca lo que sobresale más de 15 cm
        const r1 = 0.1 + 0.5 * Math.pow(hash2(i, side, 12), 3.2), zAt = o.sueloVis || hAt, T = { v: [], uv: [], f: [] }, sobre = rocaSuelo(T, x, y, zAt, r1, { sx: 1 + 0.5 * hash2(i, side, 16), sz: 0.65 + 0.25 * hash2(i, side, 17), ang: hash2(i, side, 14) * 6.283, sd: i * 2 + (side > 0 ? 1 : 0), hund: 0.35 + 0.2 * hash2(i, side, 18) }); if (!(sobre > 0)) continue;
        const wall = sobre > 0.15, m = meshFor(wall), b = m.v.length; for (const v of T.v) m.v.push(v); for (const v of T.uv) m.uv.push(v); for (const f of T.f) m.f.push(f.map(k => b + k)); if (!m.blocks) { m.blocks = []; delete m.block; } m.blocks.push(b); count++; if (wall) big++; continue; }
      const isWall = size > 0.9, m = meshFor(isWall), b = m.v.length, rot = hash2(i, side, 14) * 6.283, cr = Math.cos(rot), sr = Math.sin(rot);
      ICO_V.forEach(([X, Y, Z], k) => {
        const f = size * (0.7 + 0.6 * hash2(i * 13 + k, side, 15));
        const lx = X * f * 1.2, ly = -Z * f, lz = Y * f * 0.75; // (X,Y,Z) Y-arriba -> (este, norte, arriba)
        m.v.push([x + lx * cr - ly * sr, y + lx * sr + ly * cr, h - size * 0.3 + lz]); m.uv.push([(X + 1) / 2, (Y + 1) / 2]);
      });
      ICO_F.forEach(([a, bb, cc]) => m.f.push([b + a, b + bb, b + cc]));
      count++; if (isWall) big++;
    }
    return { meshes: [...groups.wall, ...groups.vis], count, big, bibInstancias: bibInst };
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
  // toOBJParts devuelve el mismo texto que toOBJ pero en trozos de a lo sumo `lines` líneas: con
  // tramos grandes (millones de vértices) un único string supera el máximo de V8 y la exportación falla.
  // new Blob(parts) arma el archivo sin juntar los trozos en memoria como string.
  // sink (opcional): recibe cada trozo en orden en vez de juntarlos en el arreglo (toOBJBlob lo usa para no tener el texto entero).
  function toOBJParts(meshes, mtlName, lines = 65536, sink) {
    const out = sink ? { push: sink } : [];
    out.push(`# Generado por Generador de Pistas\nmtllib ${mtlName}\n`);
    let off = 1;
    for (const m of meshes) {
      const N = computeNormals(m); let L = [`o ${m.name}`];
      const push = (s) => { L.push(s); if (L.length >= lines) { out.push(L.join('\n') + '\n'); L = []; } };
      for (const v of m.v) push(`v ${v[0].toFixed(3)} ${v[2].toFixed(3)} ${(-v[1]).toFixed(3)}`);
      for (const t of m.uv) push(`vt ${t[0].toFixed(4)} ${t[1].toFixed(4)}`);
      for (const n of N) push(`vn ${n[0].toFixed(4)} ${n[2].toFixed(4)} ${(-n[1]).toFixed(4)}`);
      push(`usemtl ${m.mat}`); push('s 1');
      for (const f of m.f) { const a = f[0] + off, b = f[1] + off, c = f[2] + off; push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`); }
      off += m.v.length; if (L.length) out.push(L.join('\n') + '\n');
    }
    return out;
  }
  function toOBJ(meshes, mtlName) { return toOBJParts(meshes, mtlName).join(''); }
  // Mismo texto que toOBJ, como Blob armado por partes: cada ~`spill` caracteres lo acumulado pasa a un Blob y se suelta.
  // 14/12 (memoria): antes el modelo RBR se armaba como un string entero (+ su copia UTF-8 + la del Blob).
  function toOBJBlob(meshes, mtlName, spill = 32 * 1048576) {
    const blobs = []; let acc = [], n = 0;
    toOBJParts(meshes, mtlName, 65536, (str) => { acc.push(str); n += str.length; if (n >= spill) { blobs.push(new Blob(acc)); acc = []; n = 0; } });
    return new Blob(blobs.concat(acc));
  }

  function toMTL(mats) {
    return mats.map(([name, tex, kd]) => `newmtl ${name}\nKa 1 1 1\nKd ${kd}\nKs 0 0 0\nd 1\nillum 1\nmap_Kd ${tex}\n`).join('\n');
  }

  // ===== 11.2 · ÍNDICE DE DIFICULTAD DEL TRAMO POR KILÓMETRO (función pura, determinista) =====
  // Entrada: el resultado de buildRoute (dist, K, W y, si están, hs y SURF) y opciones:
  //   friccion: { CLAVE: agarre } (FRICTION de la app, con la baja por mojado ya incluida). Si falta, se usa
  //             AGARRE_REL_DIF por familia de MAT: es un ORDEN relativo estimado SOLO para este índice, no física.
  //   clima:    { lluvia, nieve, hielo } → multiplica el agarre (estimado). No pasarlo si `friccion` ya lo incluye.
  //   eventos:  [{ d, tipo: 'jump'|'rasante'|'bump'|'pothole'|'cattle', h }] saltos y ediciones puntuales.
  // Por estación (cada ~2 m) se calculan severidades 0–1:
  //   curva  fc  = clamp((ln 150 − ln R) / (ln 150 − ln 10)), R = 1/|K| (R ≥ 150 m → 0, R ≤ 10 m → 1)
  //   comb   = min(máx fc en los 60 m anteriores, máx fc en los 60 m siguientes) (curva pegada a otra curva)
  //   cresta fcr = clamp((ln 1000 − ln Rv) / (ln 1000 − ln 100)), Rv = radio vertical de la cresta (solo convexas)
  //   ciega  = máx fcr en [−30, +20] m × máx fc en los 80 m siguientes (curva escondida detrás de una cresta)
  //   pendiente = |Δh| en 20 m; ancho = W; superficie fs = clamp((1 − agarre) / 0,8)
  // Por km: curvas = 0,6·p90(fc) + 0,4·media(fc); combinaciones = clamp(1,5·media(comb)); visibilidad = 0,5·p90(fcr) + 0,5·p90(ciega);
  //   pendiente = clamp((p90(pend) − 0,03) / 0,12); ancho = clamp((7 − media(W)) / 4); superficie = media(fs);
  //   condiciones = 1 − multiplicador del clima (informativo: ya entra en superficie, no suma aparte); eventos = clamp(Σ pesos / 3).
  // base = Σ PESOS·factor + 0,25·superficie·máx(curvas, combinaciones) (poco agarre agrava las curvas)
  // índice = 1 + 9·clamp(base / 0,8), con un decimal. Global = 0,6·media ponderada por largo + 0,4·máximo.
  // Todos los pesos y umbrales son ESTIMADOS (criterio de diseño), NO calibrados con pilotos ni con tiempos reales.
  // Cada factor crece (o queda igual) cuando crece su causa: más curvatura nunca baja el índice.
  const DIF_PESOS = { curvas: 0.30, combinaciones: 0.15, visibilidad: 0.15, pendiente: 0.08, ancho: 0.10, superficie: 0.12, eventos: 0.10 };
  const AGARRE_REL_DIF = { asphalt: 1, gravel: 0.85, loose: 0.75, clay: 0.75, wet: 0.7, grass: 0.65, ditch: 0.6, mud: 0.55, snow: 0.45, powder: 0.4, ice: 0.25 };
  const CLIMA_DIF = { lluvia: 0.85, nieve: 0.6, hielo: 0.35 };
  const EVENTO_DIF = { jump: 1, rasante: 0.7, bump: 0.3, pothole: 0.3, cattle: 0.2 };
  // Fase 3 · trazado imposible: dos partes NO contiguas del recorrido (más lejos que W + 2·EX por el eje) que en planta
  // quedan a menos de (W_i + W_j) / 2 entre ejes: las calzadas se pisan. Ningún costado entra entre las dos y el solape que
  // queda no lo puede arreglar el generador (zigzag o caracol dibujado más cerrado que el ancho del camino). No bloquea:
  // devuelve las zonas para avisar. r = resultado de buildRoute (C, W, dist, total, n, closed, EX).
  function calzadasSePisan(r) {
    const { C, W, dist, n, closed, total } = r; if (!C || !W || n < 3) return [];
    const Wm = Math.max(...W), Lnc = Wm + 2 * (r.EX || 15), CEL = Math.max(4, Wm), G = new Map(), gk = (x, y) => Math.floor(x / CEL) + ',' + Math.floor(y / CEL);
    for (let j = 0; j < n; j++) { const q = gk(C[j][0], C[j][1]); let a = G.get(q); if (!a) G.set(q, a = []); a.push(j); }
    const sep = (i, j) => { let d = Math.abs(dist[i] - dist[j]); if (closed) d = Math.min(d, total - d); return d; }, pares = [];
    for (let i = 0; i < n; i++) { const cx = Math.floor(C[i][0] / CEL), cy = Math.floor(C[i][1] / CEL);
      for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const j of G.get((cx + gx) + ',' + (cy + gy)) || []) {
        if (j <= i || sep(i, j) <= Lnc) continue; const d = Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1]), lim = (W[i] + W[j]) / 2;
        if (d < lim) pares.push([i, j, lim - d]); } }
    // zonas: pares seguidos (a ≤ 12 m por los dos ejes) van juntos
    pares.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const zonas = [];
    for (const [i, j, m] of pares) { const z = zonas.find(q => dist[i] - q.d1 <= 12 && Math.min(Math.abs(dist[j] - q.e0), Math.abs(dist[j] - q.e1)) <= 12 + (q.e1 - q.e0));
      if (z) { z.d1 = Math.max(z.d1, dist[i]); z.e0 = Math.min(z.e0, dist[j]); z.e1 = Math.max(z.e1, dist[j]); z.solape = Math.max(z.solape, m); }
      else zonas.push({ d0: dist[i], d1: dist[i], e0: dist[j], e1: dist[j], solape: m }); }
    const km = d => (d / 1000).toFixed(3).replace('.', ',');
    return zonas.map(z => ({ d0: +z.d0.toFixed(1), d1: +z.d1.toFixed(1), otroD0: +z.e0.toFixed(1), otroD1: +z.e1.toFixed(1), solape: +z.solape.toFixed(2),
      texto: `Las calzadas se pisan: km ${km(z.d0)}–${km(z.d1)} con km ${km(z.e0)}–${km(z.e1)} (hasta ${z.solape.toFixed(2).replace('.', ',')} m). El recorrido vuelve a pasar más cerca que el ancho del camino: separá los tramos o achicá el ancho ahí.` }));
  }
  function dificultadTramo(res, opt = {}) {
    const cl = x => Math.max(0, Math.min(1, x)), r2 = x => Math.round(x * 100) / 100;
    const dist = res && res.dist, n = dist ? dist.length : 0;
    if (!n) return { km: [], global: null, pesos: DIF_PESOS, estimado: true };
    const K = res.K || [], W = res.W || [], hs = res.hs || null, SURF = res.SURF || null, fr = opt.friccion || null;
    const lnR = (v, a, b) => cl((Math.log(a) - Math.log(v)) / (Math.log(a) - Math.log(b)));
    const fc = dist.map((_, i) => { const k = Math.abs(K[i] || 0); return k > 0 ? lnR(1 / k, 150, 10) : 0; });
    // ventanas por distancia (índices de inicio/fin con dos punteros)
    const winMax = (A, back, fwd) => { const out = new Array(n); let a = 0, b = 0; const dq = [];
      for (let i = 0; i < n; i++) { while (b < n && dist[b] <= dist[i] + fwd) { while (dq.length && A[dq[dq.length - 1]] <= A[b]) dq.pop(); dq.push(b); b++; }
        while (dist[a] < dist[i] - back) a++; while (dq[0] < a) dq.shift(); out[i] = dq.length ? A[dq[0]] : 0; } return out; };
    const prevMax = (A, L) => { const s = [0, ...A.slice(0, n - 1)]; return winMax(s, L, 0).map((v, i) => i ? v : 0); }; // máx en (d−L, d)
    const nextMax = (A, L) => { const s = [...A.slice(1), 0]; return winMax(s, 0, L); };
    const pv = prevMax(fc, 60), nx = nextMax(fc, 60), comb = fc.map((_, i) => Math.min(pv[i], nx[i]));
    let fcr = new Array(n).fill(0), pend = new Array(n).fill(0);
    if (hs) {
      const at = (A, d) => { let lo = 0, hi = n - 1; if (d <= dist[0]) return A[0]; if (d >= dist[hi]) return A[hi];
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (dist[m] <= d) lo = m; else hi = m; } const t = (d - dist[lo]) / Math.max(1e-9, dist[hi] - dist[lo]); return A[lo] + (A[hi] - A[lo]) * t; };
      const H = 15; // medio paso para la curvatura vertical (m)
      for (let i = 0; i < n; i++) { const d = dist[i];
        const kv = (at(hs, d + H) - 2 * at(hs, d) + at(hs, d - H)) / (H * H); // < 0 = cresta
        fcr[i] = kv < 0 ? lnR(1 / -kv, 1000, 100) : 0;
        pend[i] = Math.abs(at(hs, d + 10) - at(hs, d - 10)) / Math.max(1e-9, Math.min(dist[n - 1], d + 10) - Math.max(0, d - 10)); }
    }
    const crAround = winMax(fcr, 30, 20), cvAhead = nextMax(fc, 80), ciega = fcr.map((_, i) => crAround[i] * cvAhead[i]);
    const climaMul = ['lluvia', 'nieve', 'hielo'].reduce((m, c) => opt.clima && opt.clima[c] ? Math.min(m, CLIMA_DIF[c]) : m, 1);
    const agarre = i => { const k = SURF ? SURF[i] : 'ROAD'; let mu = fr && fr[k] != null ? +fr[k] : AGARRE_REL_DIF[MAT[k]];
      if (!(mu >= 0)) mu = AGARRE_REL_DIF.gravel; return mu * climaMul; };
    const fs = dist.map((_, i) => cl((1 - agarre(i)) / 0.8));
    const ev = (opt.eventos || []).filter(e => e && isFinite(e.d) && EVENTO_DIF[e.tipo]);
    const total = Math.max(dist[n - 1], res.total || 0), nKm = Math.max(1, Math.ceil(total / 1000 - 1e-9)), out = [];
    const p90 = A => { if (!A.length) return 0; const s = A.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]; };
    const mean = A => A.length ? A.reduce((a, b) => a + b, 0) / A.length : 0;
    for (let k = 0; k < nKm; k++) {
      const d0 = k * 1000, d1 = Math.min(total, (k + 1) * 1000), I = [];
      for (let i = 0; i < n; i++) if (dist[i] >= d0 && (dist[i] < d1 || (k === nKm - 1 && dist[i] <= d1))) I.push(i);
      if (!I.length) continue;
      const g = A => I.map(i => A[i]);
      const evs = ev.filter(e => e.d >= d0 && (e.d < d1 || k === nKm - 1 && e.d <= d1));
      const f = {
        curvas: cl(0.6 * p90(g(fc)) + 0.4 * mean(g(fc))),
        combinaciones: cl(1.5 * mean(g(comb))),
        visibilidad: cl(0.5 * p90(g(fcr)) + 0.5 * p90(g(ciega))),
        pendiente: cl((p90(g(pend)) - 0.03) / 0.12),
        ancho: cl((7 - mean(I.map(i => W[i] || 0))) / 4),
        superficie: cl(mean(g(fs))),
        condiciones: cl(1 - climaMul),
        eventos: cl(evs.reduce((s, e) => s + EVENTO_DIF[e.tipo] * (e.tipo === 'jump' ? Math.min(1.5, 0.5 + Math.abs(+e.h || 0)) : 1), 0) / 3),
      };
      let base = 0; for (const c in DIF_PESOS) base += DIF_PESOS[c] * f[c];
      base += 0.25 * f.superficie * Math.max(f.curvas, f.combinaciones);
      const indice = Math.round((1 + 9 * cl(base / 0.8)) * 10) / 10;
      const kmax = Math.max(...I.map(i => Math.abs(K[i] || 0)));
      out.push({ km: k + 1, desde_m: Math.round(d0), hasta_m: Math.round(d1), indice,
        factores: Object.fromEntries(Object.entries(f).map(([c, v]) => [c, r2(v)])),
        radio_min_m: kmax > 1e-6 ? Math.round(1 / kmax) : null, pendiente_max_pct: hs ? Math.round(Math.max(...g(pend)) * 1000) / 10 : null,
        ancho_min_m: Math.round(Math.min(...I.map(i => W[i] || 0)) * 10) / 10 });
    }
    const L = out.map(o => o.hasta_m - o.desde_m), Lt = L.reduce((a, b) => a + b, 0) || 1;
    const media = out.reduce((s, o, j) => s + o.indice * L[j], 0) / Lt, max = Math.max(...out.map(o => o.indice));
    const peor = out.find(o => o.indice === max);
    return { km: out, global: { indice: Math.round((0.6 * media + 0.4 * max) * 10) / 10, media: Math.round(media * 10) / 10, maximo: max, km_mas_dificil: peor ? peor.km : null },
      pesos: DIF_PESOS, estimado: true };
  }

  // ---------- M5 (15/12/2026): escala por largo y sectores ----------
  // topePorKm: un tope que antes era para todo el recorrido pasa a ser por km a partir de KM_REF. Hasta KM_REF km devuelve el
  // tope de siempre (las pistas de ≤ 8 km salen idénticas, incluso donde el tope ya actuaba); más largo, base × km / KM_REF.
  const KM_REF = 8;
  function topePorKm(base, km, ref = KM_REF) { return Number.isFinite(km) && km > ref ? Math.round(base * km / ref) : base; }
  // teselasCorredor: teselas (x,y de mosaico web a zoom z) que tocan el corredor del eje (± bufM metros) más un anillo de una
  // tesela (el suavizado del modelo cruza los bordes). ll = [[lat, lon], …]. Devuelve un Set de 'x,y'.
  function teselasCorredor(ll, z, bufM) {
    const out = new Set(), N = 256 * 2 ** z, D2R = Math.PI / 180;
    const px = (lat, lon) => [(lon + 180) / 360 * N, (1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * N];
    const marcar = (lat, lon) => { const [X, Y] = px(lat, lon), b = bufM / (156543.03 * Math.cos(lat * D2R) / 2 ** z);
      for (let ty = Math.floor((Y - b) / 256) - 1; ty <= Math.floor((Y + b) / 256) + 1; ty++) for (let tx = Math.floor((X - b) / 256) - 1; tx <= Math.floor((X + b) / 256) + 1; tx++) out.add(tx + ',' + ty); };
    for (let i = 0; i < ll.length; i++) { const a = ll[i], b = ll[Math.min(ll.length - 1, i + 1)], L = Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * Math.cos(a[0] * D2R));
      const n = Math.max(1, Math.ceil(L / 50)); for (let k = 0; k < n; k++) marcar(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); }
    return out;
  }
  // zoomDEM: zoom del modelo de elevación. Como siempre: se baja el zoom mientras el rectángulo pase de 500 teselas. M5-I1: si es un
  // recorrido (corr = z → Set de teselas del corredor) y el rectángulo pasa el tope, se piden solo las del corredor con tope por km
  // (topePorKm(500, km)) y el zoom baja solo si ni así entra. Con el rectángulo ≤ 500 teselas da lo mismo que antes (corredor null).
  function zoomDEM(z0, km, cuentaCaja, corr) {
    let z = z0;
    if (corr && cuentaCaja(z) > 500) { const tope = topePorKm(500, km); let c; for (;;) { c = corr(z); if (c.size <= tope || z <= 10) break; z--; } return { z, corredor: c }; }
    while (z > 10 && cuentaCaja(z) > 500) z--;
    return { z, corredor: null };
  }
  // planSectores (M5-I2): reparte el recorrido en sectores de 'largo' m a lo largo del eje (el último absorbe el resto: entre
  // largo/2 y 1,5·largo). El dueño de cualquier punto (celda, pieza u objeto) es el sector de la ESTACIÓN MÁS CERCANA del eje
  // (empates: la de menor índice). C = estaciones [[x,y],…], dist = distancia acumulada de cada una.
  // ---------- LAT-B (16/12/2026): piedras con VARIANTES limitadas y reutilizadas ----------
  // En el KN5 estático no hay instancing: cada piedra es geometría horneada. En vez de una forma distinta por piedra, las formas
  // salen de pocas variantes armadas UNA vez (NVAR por tipo) y cada piedra es una variante escalada (radio, alto, alargue) y girada.
  // Punto de una variante: [x, y, kAlto, zFijo] (x, y en radios; z = kAlto · alto + zFijo).
  //   fina  (< FINA_R = 3 cm, gravilla visual): domo de 1 anillo, 7 vértices / 6 triángulos (a ≥ 2 m mide pocos píxeles)
  //   canto (≥ 3 cm, gravilla visual): domo de 2 anillos, 13 vértices / 17 triángulos (la forma de la Etapa 5)
  //   roca  (piedras del talud y la cuneta, T6): cima + hombro de 6 + cintura de 8 que queda enterrada, 15 vértices / 20 triángulos
  const PIEDRA = { NVAR: 8, FINA_R: 0.03, SOMBRA_R: 0.04, BLQ_FINA: 25, BLQ_GRANDE: 50 }, PIEDRA_VARS = new Map();
  // LAT-C T4 / LAT-D T8: malla fina del talud (SIDEVIS_TALUD_<L|R>_<blk>): bloques de 40 m por lado, lodOut 70–85 m sorteado por bloque.
  // Exportado para que lo apoyado sobre ella (calcos de las matas, app.js) se agrupe por el MISMO bloque y se apague antes (sin flotar).
  const TALUD_FINO = { BLQ: 40, lodOut: (blk, side) => 70 + Math.round(30 * hash2(blk, side > 0 ? 1 : 2, 661)) / 2 };
  function varPiedra(tipo, k) {
    const key = tipo + '|' + k; let V = PIEDRA_VARS.get(key); if (V) return V;
    // banda entre un anillo interior de nA puntos (desde i0) y uno exterior de nB (desde i1): se cosen por ángulo (nA + nB triángulos)
    // y cada triángulo se orienta hacia arriba. (La banda de putPebble de la Etapa 5 dejaba 4–5 de sus 17 caras al revés: AC no
    // dibuja la cara de atrás, así que eran agujeros en cada piedrita.)
    const p = [], f = [], s = 7919 * (k + 1), anillo = (i0, nA, i1, nB) => {
      const ang = i => Math.atan2(p[i][1], p[i][0]), t0 = ang(i0), rel = i => { let a = ang(i) - t0; while (a < 0) a += 6.283185307179586; while (a >= 6.283185307179586) a -= 6.283185307179586; return a; };
      const A = Array.from({ length: nA }, (_, j) => i0 + j).sort((x, y) => rel(x) - rel(y)), B = Array.from({ length: nB }, (_, j) => i1 + j).sort((x, y) => rel(x) - rel(y));
      const tri = (a, b, c) => { const z = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); f.push(z >= 0 ? [a, b, c] : [a, c, b]); };
      let ia = 0, ib = 0; const angA = j => j < nA ? rel(A[j]) : 6.283185307179586, angB = j => j < nB ? rel(B[j]) : 6.283185307179586 + rel(B[0]);
      while (ia < nA || ib < nB) { const nxA = ia < nA ? angA(ia + 1) : Infinity, nxB = ib < nB ? angB(ib + 1) : Infinity;
        if (nxA <= nxB) { tri(A[ia], B[ib % nB], A[(ia + 1) % nA]); ia++; } else { tri(A[ia % nA], B[ib], B[(ib + 1) % nB]); ib++; } } };
    if (tipo === 'fina') {
      p.push([0, 0, 1, 0]);
      for (let j = 0; j < 6; j++) { const a = (j + 0.35 * (hash2(s, j, 561) - 0.5)) * 1.0472, q = 0.85 + 0.25 * hash2(s, j, 562); p.push([Math.cos(a) * q, Math.sin(a) * q, 0, -0.004]); }
      for (let j = 0; j < 6; j++) f.push([0, 1 + j, 1 + (j + 1) % 6]);
    } else if (tipo === 'canto') {
      p.push([0, 0, 1, 0]);
      for (let j = 0; j < 5; j++) { const a = (j + 0.3 * (hash2(s, j, 522) - 0.5)) * 1.2566; p.push([Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.78 + 0.12 * hash2(s, j, 527), 0]); }
      for (let j = 0; j < 7; j++) { const a = (j + 0.5 + 0.3 * (hash2(s, j, 528) - 0.5)) * 0.8976, q = 0.9 + 0.2 * hash2(s, j, 523); p.push([Math.cos(a) * q, Math.sin(a) * q, 0, -0.004]); }
      for (let j = 0; j < 5; j++) f.push([0, 1 + j, 1 + (j + 1) % 5]);
      anillo(1, 5, 6, 7);
    } else if (tipo === 'roca') {
      p.push([0.1 * (hash2(s, 0, 571) - 0.5), 0.1 * (hash2(s, 1, 571) - 0.5), 1, 0]);
      for (let j = 0; j < 6; j++) { const a = (j + 0.3 * (hash2(s, j, 572) - 0.5)) * 1.0472, q = 0.5 + 0.15 * hash2(s, j, 573); p.push([Math.cos(a) * q, Math.sin(a) * q, 0.76 + 0.16 * hash2(s, j, 574), 0]); }
      for (let j = 0; j < 8; j++) { const a = (j + 0.5 + 0.35 * (hash2(s, j, 575) - 0.5)) * 0.7854, q = 0.88 + 0.22 * hash2(s, j, 576); p.push([Math.cos(a) * q, Math.sin(a) * q, 0.12 + 0.15 * hash2(s, j, 577), 0]); }
      for (let j = 0; j < 6; j++) f.push([0, 1 + j, 1 + (j + 1) % 6]);
      anillo(1, 6, 7, 8);
    } else throw new Error('varPiedra: tipo desconocido ' + tipo);
    V = { tipo, k, p, f }; PIEDRA_VARS.set(key, V); return V;
  }
  // pone una variante en (x, y): r = radio, p = alto, el = alargue (x local), rot = giro, (uo, vo) = celda de la textura,
  // sink = cuánto se hunde, zAt(dx, dy) = altura del suelo bajo cada punto (null: suelo plano a la altura h)
  function ponerVarPiedra(m, V, x, y, h, r, p, el, rot, uo, vo, ri, rs, sink, zAt) {
    const b = m.v.length, cr = Math.cos(rot), sr = Math.sin(rot), sk = sink || 0;
    for (const q of V.p) { const lx = q[0] * r * el, ly = q[1] * r, dx = lx * cr - ly * sr, dy = lx * sr + ly * cr, g = zAt ? zAt(dx, dy) : h;
      m.v.push([x + dx, y + dy, (g == null ? h : g) + q[2] * p + q[3] - sk]); m.uv.push([uo + lx, vo + ly]); if (m.ri) m.ri.push(ri); if (m.rs) m.rs.push(rs); }
    for (const t of V.f) m.f.push([b + t[0], b + t[1], b + t[2]]);
  }
  // T6 (LAT-B): piedras del costado redondeadas y semienterradas, EN GRUPOS de 2–6 al pie del talud y en el fondo de la cuneta
  // (reemplazan los octaedros claros `boulder` de app.js: las «pirámides blancas»). Solo visuales (nombre ROCKS_: sin colisión).
  // R = resultado de buildRoute (n, dist, W, C, T, K, SP). o.rocasAt(i, sd) = cantidad del tipo de costado (side_c = 1; 0 = nada),
  // o.sueloAt(i, sd, e, x, y) = altura del suelo a e m del borde del camino (por defecto: el perfil SP), o.k = factor de tamaño,
  // o.mat = material (por defecto 'stone', la textura de las piedras del ripio: tonos de canto rodado, no la placa clara).
  function rocasCostado(R, o = {}) {
    const m = { name: 'ROCKS_side', mat: o.mat || 'stone', v: [], uv: [], f: [] }, kz = o.k || 1; let n = 0, grupos = 0;
    const perfil = (i, sd, e) => { const P = R.SP && R.SP[i] && R.SP[i][sd > 0 ? 0 : 1], q = P && P.pts; if (!q || !q.length) return null;
      if (e <= q[0][0]) return q[0][1]; for (let k = 1; k < q.length; k++) if (e <= q[k][0]) { const u = (e - q[k - 1][0]) / Math.max(1e-6, q[k][0] - q[k - 1][0]); return q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u; } return q[q.length - 1][1]; };
    const suelo = o.sueloAt || ((i, sd, e) => perfil(i, sd, e));
    for (let i = 0; i < R.n; i++) for (const sd of [1, -1]) {
      const rk = o.rocasAt ? +o.rocasAt(i, sd) : 1; if (!(rk > 0)) continue;
      const P = R.SP && R.SP[i] && R.SP[i][sd > 0 ? 0 : 1], q = P && P.pts, cun = !!(P && P.Dd > 0.12 && q && q.length >= 6);
      const ds = Math.max(0.5, Math.min(6, Math.abs((R.dist[Math.min(R.n - 1, i + 1)] - R.dist[Math.max(0, i - 1)]) / (i > 0 && i < R.n - 1 ? 2 : 1)) || 2));
      const out = cun && R.K ? (sd === -Math.sign(R.K[i] || 0) ? Math.min(1, Math.abs(R.K[i]) * 60) : 0) : 0; // afuera de la curva: más piedra
      const porM = (cun ? 1 / 14 : 1 / 26) * Math.min(1.6, 0.25 + 0.75 * rk) * (1 + 0.8 * out + (P && P.sl > 0.1 ? 0.5 : 0)); // grupos por metro y costado
      if (hash2(i, sd, 581) > porM * ds) continue;
      // centro del grupo: fondo de la cuneta (o un poco subido en sus caras), o el pie de la banquina si no hay cuneta
      let e;
      if (cun) { let kB = 1; for (let k = 1; k < q.length - 2; k++) if (q[k][1] < q[kB][1]) kB = k;
        const u = hash2(i, sd, 582); e = q[kB][0] + (u < 0.6 ? (hash2(i, sd, 583) - 0.5) * 0.5 : (hash2(i, sd, 583) < 0.5 ? -1 : 1) * (0.3 + 0.9 * hash2(i, sd, 584) ** 2)); }
      else e = 0.3 + 2.2 * hash2(i, sd, 582) ** 2;
      e = Math.max(0.25, e);
      const tx = R.T[i][0], ty = R.T[i][1], nx = -ty, ny = tx, lat = sd * (R.W[i] / 2 + e), cx = R.C[i][0] + nx * lat, cy = R.C[i][1] + ny * lat;
      const nG = rk < 0.5 ? 1 + Math.floor(hash2(i, sd, 585) * 3) : 2 + Math.floor(hash2(i, sd, 585) * 5); grupos++;
      for (let j = 0; j < nG; j++) {
        const sdj = hash2(i * 8 + j, sd, 586) * 1e9 | 0, main = j === 0;
        const al = main ? 0 : (hash2(sdj, 1, 587) - 0.5) * 1.6, ac = main ? 0 : (hash2(sdj, 2, 588) - 0.5) * 0.7; // a lo largo / a lo ancho
        const ej = Math.max(0.2, e + ac), x = cx + tx * al + nx * sd * ac, y = cy + ty * al + ny * sd * ac;
        const h0 = suelo(i, sd, ej, x, y); if (h0 == null || !isFinite(h0)) continue;
        const r = Math.min(0.25, kz * (main ? 0.07 + 0.15 * hash2(sdj, 3, 589) ** 2 : 0.03 + 0.07 * hash2(sdj, 3, 589) ** 1.5));
        const p = r * (0.5 + 0.25 * hash2(sdj, 4, 590)), sink = p * (0.3 + 0.2 * hash2(sdj, 5, 591)); // alto 50–75 % del radio, hundida 30–50 % del alto
        const V = varPiedra('roca', Math.floor(hash2(sdj, 6, 592) * PIEDRA.NVAR)), uo = (Math.floor(hash2(sdj, 7, 593) * 4) + 0.5) / 4, vo = (Math.floor(hash2(sdj, 8, 594) * 4) + 0.5) / 4;
        // cada punto apoya en el suelo que tiene debajo: la piedra queda inclinada con la pendiente del talud
        const zAt = (dx, dy) => { const de = (dx * nx + dy * ny) * sd; const g = suelo(i, sd, Math.max(0, ej + de), x + dx, y + dy); return g == null || !isFinite(g) ? h0 : g; };
        ponerVarPiedra(m, V, x, y, h0, r, p, 0.8 + 0.45 * hash2(sdj, 9, 595), hash2(sdj, 10, 596) * 6.283, uo, vo, 0, 0, sink, zAt); n++;
      }
    }
    return { mesh: m, n, grupos };
  }
  // M5-I5 (generación por sector + halo): ventana = { largo, k } (k = sector; -1 = el principal, que no lleva árboles ni gravilla).
  // fuera(x, y, r): true si NINGÚN punto a ≤ r de (x, y) puede tener su estación más cercana en el sector k (el dueño de una pieza es
  // la estación más cercana a su centro: planSectores). Si p está a ≤ r de q y s (del sector k) es la más cercana a p:
  // |q − s| ≤ |p − s| + r ≤ dmin(p) + r ≤ dmin(q) + 2r. Por eso basta mirar el centro de la celda o del grupo con 2r de margen (halo).
  function ventanaSector(C, dist, v) {
    const P = planSectores(C, dist, { largo: v.largo }), k = v.k, est = [];
    for (let i = 0; i < C.length; i++) if (P.deD(dist[i]) === k) est.push(i);
    const fuera = (x, y, r) => { if (k < 0 || !est.length) return true; const q = P.cercana(x, y), dmin = Math.hypot(C[q][0] - x, C[q][1] - y);
      for (const i of est) if (Math.hypot(C[i][0] - x, C[i][1] - y) <= dmin + 2 * r) return false; return true; };
    // fueraRect: lo mismo para cualquier punto del rectángulo [x0,x1]×[y0,y1] (celda de un grupo): para p en el rectángulo,
    // dmin(p) ≤ dmin(centro) + media diagonal; si toda estación del sector está más lejos que eso del rectángulo, ninguna p es suya.
    const fueraRect = (x0, y0, x1, y1) => { if (k < 0 || !est.length) return true; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, q = P.cercana(cx, cy);
      const lim = Math.hypot(C[q][0] - cx, C[q][1] - cy) + Math.hypot(x1 - x0, y1 - y0) / 2;
      for (const i of est) { const dx = Math.max(x0 - C[i][0], 0, C[i][0] - x1), dy = Math.max(y0 - C[i][1], 0, C[i][1] - y1); if (Math.hypot(dx, dy) <= lim) return false; } return true; };
    const enD = d => { let lo = 0, hi = dist.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (dist[m] < d) lo = m + 1; else hi = m; } return C[lo]; };
    return { k, plan: P, fuera, fueraRect, fueraD: (d, r) => { const p = enD(d); return fuera(p[0], p[1], r); } };
  }
  // Contador: arreglo que solo cuenta (push y length). Una malla «fuera» de la ventana sigue el mismo camino de cálculo sin guardar nada.
  class Contador { constructor() { this.length = 0; } push() { this.length += arguments.length; return this.length; } }
  function aContador(m) { m.v = new Contador(); m.uv = new Contador(); m.f = new Contador(); if (m.ri) m.ri = new Contador(); if (m.rs) m.rs = new Contador(); if (m.n) m.n = new Contador(); m.fuera = true; return m; }
  // al terminar: las mallas con Contador quedan vacías (arreglos de verdad) y marcadas fuera = { v, f } (lo que habrían tenido)
  function cerrarVentana(r) { if (r && r.meshes) for (const m of r.meshes) if (m.v instanceof Contador) {
    m.fuera = { v: m.v.length, f: m.f.length }; m.v = []; m.uv = []; m.f = []; if (m.ri) m.ri = []; if (m.rs) m.rs = []; if (m.n) m.n = []; }
    return r; }
  function planSectores(C, dist, opt) {
    const largo = (opt && opt.largo) || 1200, total = dist[dist.length - 1] || 0, n = Math.max(1, Math.round(total / largo));
    const bordes = []; for (let k = 0; k < n; k++) bordes.push([k * largo, k === n - 1 ? total : (k + 1) * largo]);
    const deD = d => Math.max(0, Math.min(n - 1, Math.floor(d / largo)));
    const CEL = 50, G = new Map(); for (let i = 0; i < C.length; i++) { const k = Math.floor(C[i][0] / CEL) + ',' + Math.floor(C[i][1] / CEL); (G.get(k) || G.set(k, []).get(k)).push(i); }
    const cercana = (x, y) => { const cx = Math.floor(x / CEL), cy = Math.floor(y / CEL); let best = -1, bd = Infinity;
      for (let r = 0; r <= 200; r++) { // anillos de celdas: se corta cuando ninguna celda más lejana puede tener algo más cerca
        if (best >= 0 && (r - 1) * CEL > Math.sqrt(bd)) break;
        for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) { if (r && j !== cy - r && j !== cy + r && i !== cx - r && i !== cx + r) continue;
          const L = G.get(i + ',' + j); if (!L) continue; for (const q of L) { const d2 = (C[q][0] - x) ** 2 + (C[q][1] - y) ** 2; if (d2 < bd || (d2 === bd && q < best)) { bd = d2; best = q; } } } }
      if (best < 0) for (let q = 0; q < C.length; q++) { const d2 = (C[q][0] - x) ** 2 + (C[q][1] - y) ** 2; if (d2 < bd) { bd = d2; best = q; } } // muy lejos del eje
      return best; };
    const de = (x, y) => { const q = cercana(x, y); return q < 0 ? 0 : deD(dist[q]); };
    // pieza (malla): sector del centro de su caja; sin vértices → -1 (va al KN5 principal)
    const dePieza = m => { if (!m || !m.v || !m.v.length) return -1; let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity;
      for (const v of m.v) { if (v[0] < a) a = v[0]; if (v[0] > c) c = v[0]; if (v[1] < b) b = v[1]; if (v[1] > e) e = v[1]; } return de((a + c) / 2, (b + e) / 2); };
    return { n, largo, total, bordes, deD, de, dePieza, cercana };
  }

  return { rocaSuelo, frenadas, frenadaDe, terrenoPincel, terrenoMenorFn, terrenoLagos: conLagos, formaLocal, TALUD_FINO, KM_REF, topePorKm, teselasCorredor, zoomDEM, planSectores, ventanaSector, suavRasantes, perfilPeralte, PERALTE, radioPorResolucion, tangents, clasificarTerreno, rampaTalud, CLASES_TERRENO, reliefAt, MAT, profileInterp, blocksOf, buildTrees, treeTools, arbolSuelto, arbolCelda, buildRocks, roadDistFn, patchTerrain, terrainHeightFn, makeProj, resample, smooth1D, buildRoute, buildRouteAsync, buildArea, buildSideRoads, buildTerrain, toOBJ, toOBJParts, toOBJBlob, toMTL, computeNormals, clodN, yieldIfOver, GEO03: DESVIO, dificultadTramo, calzadasSePisan, PIEDRA, varPiedra, rocasCostado };
})();
if (typeof module !== 'undefined') module.exports = Core;
