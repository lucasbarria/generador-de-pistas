// ---------- AGUA (sesión nocturna 07/12, Claude) ----------
// Charcos que dependen de la geometría real del tramo (no una lámina pegada encima):
//  · CUNETA: en los puntos bajos del fondo (mínimos locales a lo largo) el agua tiene un NIVEL plano; la orilla es
//    donde ese nivel corta la sección en U de cada perfil → sigue el fondo redondeado y la pendiente, termina sola.
//  · HUELLAS: en las dos bandas de rueda (±0,8 m), solo en depresiones locales de la calzada, cortados e irregulares.
//  · POZOS: agua dentro de los pozos del camino (RELIEF.POZOS), según la humedad del tramo.
// Todo con semilla reproducible. Material 'puddle' (agua turbia con sedimento, clase 'wet' en config/render/ac.json).
// Estático: la humedad se elige al generar (seco / húmedo / lluvia / después de la lluvia); ver NIGHT_SESSION_STATUS.md.
const AGUA_PRESET = { seco: 0, humedo: 0.45, lluvia: 1, despues: 0.7 };
function aguaCfg() {
  const g = id => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const n = (id, d) => { const e = g(id); const v = e ? parseFloat(e.value) : NaN; return isFinite(v) ? v : d; };
  const c = (id, d) => { const e = g(id); return e ? !!e.checked : d; };
  const pre = g('agua_clima') ? g('agua_clima').value : 'humedo';
  return { hum: AGUA_PRESET[pre] ?? 0.45, clima: pre, dens: n('agua_dens', 1), tam: n('agua_tam', 1), seed: Math.round(n('agua_seed', 7)), cun: c('agua_cun', true), hue: c('agua_hue', true), dep: c('agua_dep', true) };
}
function puddleCanvas() { // agua turbia: marrón-gris oscuro, sedimento y ondas suaves (sin plástico ni azul)
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d'), im = g.createImageData(W, W), d = im.data;
  const hs = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y, gr) => { const fx = x * gr, fy = y * gr, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (ii, jj) => hs(((ii % gr) + gr) % gr, ((jj % gr) + gr) % gr);
    return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const u = x / W, v = y / W, sed = vn(u, v, 4) * 0.6 + vn(u, v, 16) * 0.4, rip = vn(u, v, 32), L = 0.42 + 0.1 * sed + 0.05 * rip, o = (y * W + x) * 4;
    d[o] = 255 * L * 0.9; d[o + 1] = 255 * L * 0.95; d[o + 2] = 255 * L * 1.02; /* turbia, refleja el cielo gris (test156: salía negra) */ d[o + 3] = 255; }
  g.putImageData(im, 0, 0); cv.__obj = 1; return cv;
}
function aguaMeshes(B, res) {
  const C = aguaCfg(); if (!res || !res.SP || !res.n || C.hum <= 0 || typeof TEX === 'undefined') return [];
  if (!TEX.puddle) TEX.puddle = puddleCanvas();
  let st = (C.seed * 2654435761) >>> 0 || 1; const rn = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const out = [], M = name => { const m = { name, mat: 'puddle', v: [], uv: [], f: [] }; out.push(m); return m; };
  const hum = i => (res.HUM && res.HUM[i] != null ? Math.max(0.2, Math.min(1.4, 0.5 + res.HUM[i])) : 1) * C.hum; // más agua en lo húmedo del tramo
  const W2 = i => res.W[i] / 2, nrm = i => [-res.T[i][1], res.T[i][0]];
  const add = (m, x, y, z) => { m.v.push([x, y, z]); m.uv.push([x / 3, y / 3]); return m.v.length - 1; };
  let nCun = 0, nHue = 0, nPoz = 0;
  const barro = i => /^(MUD|SOFT)/.test(String(res.SURF && res.SURF[Math.max(0, Math.min(res.SURF.length - 1, i))] || '')); // 11/12 (refs. de Lucas: el barro siempre tiene agua en los surcos)
  const humR = i => barro(i) ? Math.max(1.1, hum(i)) : hum(i);
  const frio = i => /^(SNOW|ICE|POWDER)/.test(String(res.SURF && res.SURF[Math.max(0, Math.min(res.SURF.length - 1, i))] || '')); // test290: charcos azules sobre la nieve: no hay agua líquida en nieve/hielo
  // ---- 1) charcos en las cunetas ----
  if (C.cun) { const m = M('9601POOL'), mud = { name: 'OBJECTS_BARRO_CUNETA', mat: 'ditchbot', v: [], uv: [], f: [] }; out.push(mud);
    const hAtP = (P, e) => { for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / ((P[k][0] - P[k - 1][0]) || 1e-6); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } return P[P.length - 1][1]; };
    for (const si of [0, 1]) { const sd = si === 0 ? 1 : -1, DD = si === 0 ? res.DL : res.DR, bot = new Array(res.n).fill(null);
      for (let i = 0; i < res.n; i++) { const P = res.SP[i] && res.SP[i][si] && res.SP[i][si].pts; if (!P || !(DD && DD[i] > 0.12)) continue; let lo = Infinity; for (let k = 1; k < P.length - 2; k++) lo = Math.min(lo, P[k][1]); if (isFinite(lo)) bot[i] = lo; }
      for (let i = 6; i < res.n - 6; i++) { if (bot[i] == null) continue; let isMin = true; for (let j = i - 6; j <= i + 6; j++) if (j !== i && bot[j] != null && bot[j] < bot[i]) { isMin = false; break; } if (!isMin) continue;
        if (rn() > Math.min(0.9, 0.55 * hum(i) * C.dens)) continue; // test156: llenaba la cuneta entera
        const L = bot[i] + (0.05 + 0.08 * rn()) /* sesión 2: con 1,5–6,5 cm el agua era una tira de pocos cm junto al fondo, invisible */ * Math.min(1.3, 0.5 + hum(i)) * C.tam, maxR = 3 + Math.floor(9 * rn() * C.tam); /* charco corto: 4–28 m */ let a = i, b = i;
        while (a > 0 && bot[a - 1] != null && bot[a - 1] < L && i - a < maxR) a--; while (b < res.n - 1 && bot[b + 1] != null && bot[b + 1] < L && b - i < maxR) b++;
        let prev = null, prevM = null;
        for (let j = a; j <= b; j++) { const P = res.SP[j][si].pts; let km = 1; for (let k = 1; k < P.length - 2; k++) if (P[k][1] < P[km][1]) km = k;
          if (P[km][1] >= L) { prev = null; prevM = null; continue; }
          const cross = dir => { let k = km; while (k + dir >= 0 && k + dir < P.length && P[k + dir][1] < L) k += dir; const q = P[k + dir]; if (!q) return P[k][0]; const t = (L - P[k][1]) / ((q[1] - P[k][1]) || 1e-6); return P[k][0] + (q[0] - P[k][0]) * t; };
          const sh = 0.08 * rn(); let e0 = cross(-1) + sh, e1 = cross(1) - 0.08 * rn(); if (e1 - e0 < 0.04) { prev = null; prevM = null; continue; }
          const [nx, ny] = nrm(j), base = W2(j), c0 = res.C[j];
          const p0 = add(m, c0[0] + nx * sd * (base + e0), c0[1] + ny * sd * (base + e0), L), p1 = add(m, c0[0] + nx * sd * (base + e1), c0[1] + ny * sd * (base + e1), L);
          if (prev) { if (sd < 0) m.f.push([prev[0], prev[1], p1], [prev[0], p1, p0]); else m.f.push([prev[0], p1, prev[1]], [prev[0], p0, p1]); } // caras hacia arriba
          { const bw = 0.2 + 0.25 * rn(), pts = [e0 - bw, e0, e1, e1 + bw], ids = pts.map(e => add(mud, c0[0] + nx * sd * (base + e), c0[1] + ny * sd * (base + e), Math.max(L - 0.004, hAtP(P, e) + 0.012)));
            if (prevM) for (const [u, w] of [[0, 1], [2, 3]]) { if (sd < 0) mud.f.push([prevM[u], prevM[w], ids[w]], [prevM[u], ids[w], ids[u]]); else mud.f.push([prevM[u], ids[w], prevM[w]], [prevM[u], ids[u], ids[w]]); }
            prevM = ids; } // barro: orilla húmeda alrededor del charco (noche, tarea 8)
          prev = [p0, p1]; }
        nCun++; i = b; } } }
  // ---- 2) charcos en las huellas (bandas de rueda) y 3) en los pozos ----
  const blob = (m, cx, cy, z, ax, ay, ang, N) => { const c = add(m, cx, cy, z), ca = Math.cos(ang), sa = Math.sin(ang), r0 = rn() * 10, ids = [];
    for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, f = 0.7 + 0.3 * Math.sin(a * 3 + r0) * Math.cos(a * 2 + r0 * 1.7) + 0.15 * rn(), lu = Math.cos(a) * ax * f, lv = Math.sin(a) * ay * f;
      ids.push(add(m, cx + lu * ca - lv * sa, cy + lu * sa + lv * ca, z)); }
    for (let k = 0; k < N; k++) m.f.push([c, ids[k], ids[(k + 1) % N]]); };
  if (C.hue && res.surfH) { const m = M('9602PUDDLE');
    // 10/12 (proyecto de realismo): los charcos siguen las RODADAS (cada rueda de cada pasada que se ve en ese punto) y se apoyan en la
    // malla REAL (res.meshH: con el hundimiento de las huellas y los baches). Antes iban a ±0,8 m fijos y a surfH + 1 cm, sin el relieve:
    // podían quedar flotando 1–4 cm como una franja gris plana. Ahora el agua es un nivel apenas sobre el fondo del surco y la malla
    // tapa los bordes (la orilla sale sola, como en la cuneta).
    const RD = res.rodadas, MH = (i, s) => res.meshH ? res.meshH(res.dist[i], i, s) : res.surfH(i, s);
    const tracks = RD ? RD.passes.flatMap(P => [-1, 1].map(w => ({ P, w }))) : [-0.8, 0.8].map(s0 => ({ s0 }));
    for (const T0 of tracks) { const sAt = i => T0.P ? T0.P.c[i] + T0.w * (RD.sepAt ? RD.sepAt(T0.P, i) : RD.sep) / 2 : T0.s0, vis = i => T0.P ? T0.P.I[i] : 1, h = []; for (let i = 0; i < res.n; i++) h.push(MH(i, sAt(i)));
      for (let i = 3; i < res.n - 3; i++) { if (vis(i) < 0.3 || frio(i)) continue; if (!(h[i] <= h[i - 2] && h[i] <= h[i + 2] && h[i] <= h[i - 3] && h[i] <= h[i + 3])) continue; if (rn() > Math.min(0.9, 0.35 * humR(i) * C.dens * (T0.P ? (T0.P.principal ? 1 : 0.25) * (0.5 + 0.5 * vis(i)) : 1) /* las secundarias juntan menos agua: misma cantidad total aprox. que con 2 huellas */)) continue;
        const s = sAt(i), [nx, ny] = nrm(i), tx = res.T[i][0], ty = res.T[i][1], along = (rn() - 0.5) * 2, ds = (rn() - 0.5) * 0.12, cx = res.C[i][0] + nx * (s + ds) + tx * along, cy = res.C[i][1] + ny * (s + ds) + ty * along;
        const len = (0.8 + 2.2 * rn()) * C.tam * (0.7 + 0.5 * humR(i)) * (barro(i) ? 1.8 : 1), wid = (0.2 + 0.18 * rn()) * C.tam, nivel = h[i] + 0.004 + 0.008 * humR(i);
        blob(m, cx, cy, nivel, len, wid, Math.atan2(ty, tx) + (rn() - 0.5) * 0.15, 14); nHue++; } } }
  if (C.dep && typeof RELIEF !== 'undefined' && RELIEF.POZOS && res.surfH) { const m = M('9603PUDDLE');
    for (const p of RELIEF.POZOS) { let i = Math.max(0, Math.min(res.n - 2, Math.round(p.d / 2))); while (i > 0 && res.dist[i] > p.d) i--; while (i < res.n - 2 && res.dist[i + 1] <= p.d) i++;
      if (frio(i)) continue; if (rn() > Math.min(0.95, 0.75 * hum(i) * C.dens)) continue; const hw = W2(i), ss = Math.max(-hw + 0.4, Math.min(hw - 0.4, p.s)), [nx, ny] = nrm(i), tx = res.T[i][0], ty = res.T[i][1];
      const cx = res.C[i][0] + tx * (p.d - res.dist[i]) + nx * ss, cy = res.C[i][1] + ty * (p.d - res.dist[i]) + ny * ss;
      const fondo = res.meshH ? res.meshH(p.d, i + (p.d - res.dist[i]) / ((res.dist[i + 1] - res.dist[i]) || 2), ss) : res.surfH(i, ss) - 0.02, borde = res.surfH(i, ss); // 10/12: el pozo se llena hasta ~60 % (antes tapa plana al nivel del camino)
      blob(m, cx, cy, Math.min(borde + 0.008, fondo + Math.max(0.006, (borde - fondo) * 0.6)), p.r * p.el * 0.8 * C.tam, p.r * 0.8 * C.tam, Math.atan2(ty, tx) + p.rot, 12); nPoz++; } }
  if (typeof log === 'function') log(`Agua (${C.clima}): ${nCun} charcos en cunetas, ${nHue} en huellas, ${nPoz} en pozos (semilla ${C.seed}).`);
  return out.filter(m => m.f.length);
}

// ---------- charco puesto a mano (Lucas 07/12: "poner agua y que se amolde a los pozos del piso") ----------
// Altura de la superficie REAL en (x, y): calzada (surfH), perfil de banquina/cuneta/talud (SP) o terreno. El agua toma
// un NIVEL (el punto más bajo cerca del clic + la profundidad pedida) y cubre solo lo que queda por debajo y conectado
// al punto bajo: se llena el pozo, la huella o la cuneta como lo haría el agua de verdad (nunca cuelga sobre una pendiente).
function aguaGround(res, hT) {
  if (!res || !res.n) return hT;
  const near = (x, y) => { let b = 0, bd = Infinity; for (let i = 0; i < res.n; i += 4) { const d = (res.C[i][0] - x) ** 2 + (res.C[i][1] - y) ** 2; if (d < bd) { bd = d; b = i; } }
    for (let i = Math.max(0, b - 4); i <= Math.min(res.n - 1, b + 4); i++) { const d = (res.C[i][0] - x) ** 2 + (res.C[i][1] - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  return (x, y) => { const i = near(x, y), nx = -res.T[i][1], ny = res.T[i][0], s = (x - res.C[i][0]) * nx + (y - res.C[i][1]) * ny, hw = res.W[i] / 2;
    if (Math.abs(s) <= hw && res.surfH) return res.surfH(i, s);
    const P = res.SP && res.SP[i] && res.SP[i][s > 0 ? 0 : 1] && res.SP[i][s > 0 ? 0 : 1].pts, e = Math.abs(s) - hw;
    if (P && e <= P[P.length - 1][0]) { for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / ((P[k][0] - P[k - 1][0]) || 1e-6); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } }
    return hT(x, y); };
}
function aguaFill(m, cx, cy, R, prof, gAt) {
  const g = 0.12, N = Math.ceil(R / g), S = 2 * N + 1, H = new Float32Array(S * S); let lo = Infinity, li = 0;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = cx + (i - N) * g, y = cy + (j - N) * g, h = (i - N) ** 2 + (j - N) ** 2 <= N * N ? gAt(x, y) : Infinity; H[j * S + i] = h;
    if ((i - N) ** 2 + (j - N) ** 2 <= (N * 0.35) ** 2 && h < lo) { lo = h; li = j * S + i; } } // punto bajo cerca del clic
  if (!isFinite(lo)) return 0; const L = lo + prof, wet = new Uint8Array(S * S), st = [li]; wet[li] = 1;
  while (st.length) { const c = st.pop(), ci = c % S, cj = (c - ci) / S; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= S || j >= S) continue; const k = j * S + i; if (!wet[k] && H[k] < L) { wet[k] = 1; st.push(k); } } }
  const vid = new Int32Array(S * S).fill(-1), V = (i, j) => { const k = j * S + i; if (vid[k] < 0) { vid[k] = m.v.length; const x = cx + (i - N) * g, y = cy + (j - N) * g; m.v.push([x, y, L + 0.004]); m.uv.push([x / 3, y / 3]); } return vid[k]; };
  let n = 0; for (let j = 0; j < S - 1; j++) for (let i = 0; i < S - 1; i++) { const c = wet[j * S + i] + wet[j * S + i + 1] + wet[(j + 1) * S + i] + wet[(j + 1) * S + i + 1]; if (c < 3) continue;
    const a = V(i, j), b = V(i + 1, j), cc = V(i + 1, j + 1), d = V(i, j + 1); m.f.push([a, b, cc], [a, cc, d]); n++; }
  return n;
}
