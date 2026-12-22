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
    d[o] = 200 * L; d[o + 1] = 170 * L; d[o + 2] = 130 * L; /* 13/12 (Lucas: "el agua no tiene que ser azul"): marrón turbio, café con leche como el agua del barro (antes gris azulado que con la clase 'agua' reflejaba el cielo azul) */ d[o + 3] = 255; }
  g.putImageData(im, 0, 0); cv.__obj = 1; return cv;
}
// 12/12 (test322 vs foto 2 de Lucas): el agua del barro salía azul grisácea (textura de 'puddle' + clase 'agua' muy especular).
// Agua MARRÓN TURBIA y opaca: ~[92,70,48] con sedimento suave; en AC va con la clase 'agua_barro' (poco especular, sin RAIN_FX).
function puddleBarroCanvas() {
  // 12/12 (test337, fotos de Lucas IMG_7134–7137): el agua del barro es OPACA, color café con leche (más clara que el barro),
  // pareja, con manchas de espuma crema y zonas apenas más oscuras donde es más honda; la orilla es una línea fina más oscura
  // (barro empapado), no una franja ancha (test331/333: con franja ancha y centro claro se leía como una tabla).
  // U cruza la tira (0 = orilla, 1 = otra orilla), V corre a lo largo (d/3) y es periódica.
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d'), im = g.createImageData(W, W), d = im.data;
  const hs = (a, b) => { const v = Math.sin(a * 91.3 + b * 289.1) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y, gr) => { const fx = x * gr, fy = y * gr, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (ii, jj) => hs(((ii % gr) + gr) % gr, ((jj % gr) + gr) % gr);
    return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  const mc = document.createElement('canvas'); mc.width = mc.height = W; const mg = mc.getContext('2d'), mi = mg.createImageData(W, W), md = mi.data;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const u = x / W, v = y / W, o = (y * W + x) * 4, e = Math.min(u, 1 - u);
    const orilla = 1 - ss(0.015, 0.06 + 0.03 * vn(0.5, v, 16), e);                       // línea fina de barro empapado
    const hondo = ss(0.45, 0.75, vn(u, v, 6) * 0.7 + vn(u, v, 12) * 0.3) * ss(0.1, 0.3, e);  // zonas algo más oscuras
    const fn = vn(u, v, 20) * 0.55 + vn(u, v, 40) * 0.3 + vn(u, v, 80) * 0.15, esp = 0.55 * ss(0.72, 0.78, fn) * ss(0.06, 0.16, e); // espuma (13/12 test361: se veían puntos blancos)
    let r = 88, gg = 71, b = 52; r -= 14 * hondo; gg -= 12 * hondo; b -= 9 * hondo; /* 13/12: test361 gris claro, test362 (66,54,41) se confundía con el barro → café con leche más cálido */
    r = r * (1 - esp) + 108 * esp; gg = gg * (1 - esp) + 94 * esp; b = b * (1 - esp) + 74 * esp;
    r = r * (1 - orilla) + 36 * orilla; gg = gg * (1 - orilla) + 27 * orilla; b = b * (1 - orilla) + 19 * orilla;
    const t = 3 * (vn(u, v, 64) - 0.5); d[o] = r + t; d[o + 1] = gg + t; d[o + 2] = b + t; d[o + 3] = 255;
    const q = (1 - esp) * (1 - orilla); md[o] = 60 + 160 * q; md[o + 1] = 90 + 140 * q; md[o + 2] = 20 + 180 * q; md[o + 3] = 255; }
  g.putImageData(im, 0, 0); cv.__obj = 1; mg.putImageData(mi, 0, 0); cv.__maps = mc; return cv;
}
function aguaMeshes(B, res) {
  const C = aguaCfg(); if (!res || !res.SP || !res.n || typeof TEX === 'undefined') return [];
  // 11/12 (fotos de Lucas): el BARRO es barro porque tiene agua → excepción explícita: con clima seco (hum 0) igual se llenan los
  // surcos del MUD (aguaBarro, más abajo). El resto del agua (cunetas, huellas de otros pisos, pozos) sigue cortándose con seco.
  const conAgua = C.hum > 0;
  if (!TEX.puddle) TEX.puddle = puddleCanvas();
  if (!TEX.puddle_barro) TEX.puddle_barro = puddleBarroCanvas(); // 12/12: agua del barro marrón turbia (material propio; 'puddle' no cambia)
  let st = (C.seed * 2654435761) >>> 0 || 1; const rn = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  // UX M2: en proyectos NUEVOS (S.ladosIndep, campo «ladosIndep: 1») cada charco sortea con su lugar (tipo, lado o rueda, estación) y no con una
  // secuencia única: cambiar la cuneta izquierda corría la secuencia y cambiaba los charcos de la derecha y de las huellas. Proyectos sin
  // el campo: la secuencia de siempre (mismos charcos).
  rn.lugar = typeof S !== 'undefined' && S && S.ladosIndep ? (t, a, b) => { let h = Math.imul(C.seed | 0, 0x9e3779b1) ^ Math.imul(t, 0x85ebca6b); for (const x of [a, b]) { h = Math.imul(h ^ x, 0xc2b2ae35); h ^= h >>> 15; } st = h >>> 0; } : () => {};
  const out = [], M = name => { const m = { name, mat: 'puddle', v: [], uv: [], f: [] }; out.push(m); return m; };
  const hum = i => (res.HUM && res.HUM[i] != null ? Math.max(0.2, Math.min(1.4, 0.5 + res.HUM[i])) : 1) * C.hum; // más agua en lo húmedo del tramo
  const W2 = i => res.W[i] / 2, nrm = i => [-res.T[i][1], res.T[i][0]];
  const add = (m, x, y, z) => { m.v.push([x, y, z]); m.uv.push([x / 3, y / 3]); return m.v.length - 1; };
  // UX M2: con ediciones de un solo lado, DÓNDE va cada charco (y cuántos números al azar se gastan) se decide con la altura sin ellas; después
  // el nivel sube o baja lo que la edición mueve ahí. Si no, un lomo a la derecha corría la secuencia al azar y cambiaba los charcos de la
  // izquierda (los de las huellas son físicos). Sin ediciones de un lado: la misma cuenta de siempre.
  const { mh: MHB, dz: DZL } = aguaAltura(res);
  let nCun = 0, nHue = 0, nPoz = 0;
  // M3-FX P2 (15/12/2026): descriptores de los charcos para el script de CSP (salpicadura y sonido): [tipo, x, y, nivel, radio, hondura]
  // en coordenadas del generador (z arriba). Solo se registran: no usan el azar (rn) ni cambian las mallas. Tipos: 1 surco del barro,
  // 2 huella, 3 cuneta, 4 pozo. Los blobs se describen con círculos cada 0,5 m a lo largo de su eje.
  const CH = [], chPt = (t, x, y, z, r, h) => { if (r > 0.01 && h > 0.001) CH.push([t, x, y, z, r, h]); };
  const chBlob = (t, cx, cy, z, ax, ay, ang, h) => { const ca = Math.cos(ang), sa = Math.sin(ang), L = Math.max(0, 0.85 * ax - ay), n = Math.max(1, Math.round(2 * L / 0.5) + 1);
    for (let k = 0; k < n; k++) { const a = n === 1 ? 0 : -L + 2 * L * k / (n - 1); chPt(t, cx + a * ca, cy + a * sa, z, Math.min(ax, ay) * 0.9, h); } };
  const barro = i => /^(MUD|SOFT)/.test(String(res.SURF && res.SURF[Math.max(0, Math.min(res.SURF.length - 1, i))] || '')); // 11/12: el agua del barro la arma aguaBarro (surcos)
  const frio = i => /^(SNOW|ICE|POWDER)/.test(String(res.SURF && res.SURF[Math.max(0, Math.min(res.SURF.length - 1, i))] || '')); // test290: charcos azules sobre la nieve: no hay agua líquida en nieve/hielo
  // ---- 1) charcos en las cunetas ----
  // M3-FIS 15/12 (B1, docs/misiones/mision3_2026_12_15/BARRO_FISICA_COMPARATIVA.md §4.3): el agua de la cuneta y de los pozos es SOLO
  // VISUAL (OBJECTS_: sin colisión, como el agua del barro). Antes era una lámina física al nivel del agua (9601POOL, 9603PUDDLE): la rueda
  // apoyaba en el agua y no caía al pozo. Ahora pisa el fondo real (cuneta DBOT/DITCH*, pozo de la malla del camino), que ya agarra menos
  // y frena más. Mismo material, misma forma y mismo nivel del agua. El agua de las huellas (9602PUDDLE) sigue física (está casi en el fondo).
  if (conAgua && C.cun) { const m = M('OBJECTS_AGUA_CUNETA'), mud = { name: 'OBJECTS_BARRO_CUNETA', mat: 'ditchbot', v: [], uv: [], f: [] }; out.push(mud);
    const hAtP = (P, e) => { for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / ((P[k][0] - P[k - 1][0]) || 1e-6); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } return P[P.length - 1][1]; };
    for (const si of [0, 1]) { const sd = si === 0 ? 1 : -1, DD = si === 0 ? res.DL : res.DR, bot = new Array(res.n).fill(null);
      for (let i = 0; i < res.n; i++) { const P = res.SP[i] && res.SP[i][si] && res.SP[i][si].pts; if (!P || !(DD && DD[i] > 0.12) || frio(i)) continue; /* CLI-02: sin agua líquida en nieve/hielo; con bot null el charco tampoco se extiende hacia ahí */ let lo = Infinity; for (let k = 1; k < P.length - 2; k++) lo = Math.min(lo, P[k][1]); if (isFinite(lo)) bot[i] = lo; }
      for (let i = 6; i < res.n - 6; i++) { if (bot[i] == null) continue; let isMin = true; for (let j = i - 6; j <= i + 6; j++) if (j !== i && bot[j] != null && bot[j] < bot[i]) { isMin = false; break; } if (!isMin) continue;
        rn.lugar(1, si, i); if (rn() > Math.min(0.9, 0.55 * hum(i) * C.dens)) continue; // test156: llenaba la cuneta entera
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
          if (prev) { const A0 = m.v[prev[0]], A1 = m.v[prev[1]], B0 = m.v[p0], B1 = m.v[p1], na = Math.max(1, Math.ceil(Math.hypot((A0[0] + A1[0] - B0[0] - B1[0]) / 2, (A0[1] + A1[1] - B0[1] - B1[1]) / 2) / 0.7)), nc = Math.max(1, Math.ceil(Math.max(Math.hypot(A1[0] - A0[0], A1[1] - A0[1]), e1 - e0) / 0.7));
            for (let ia = 1; ia <= na; ia++) for (let ic = 0; ic < nc; ic++) { const u = (ic + 0.5) / nc, t = ia / na, xa = A0[0] + (A1[0] - A0[0]) * u, ya = A0[1] + (A1[1] - A0[1]) * u, xb = B0[0] + (B1[0] - B0[0]) * u, yb = B0[1] + (B1[1] - B0[1]) * u;
              chPt(3, xa + (xb - xa) * t, ya + (yb - ya) * t, L, 0.4, L - P[km][1]); } } // M3-FX P2: la cuneta en círculos de 0,4 m (cubren la lámina sin pasarse al camino)
          prev = [p0, p1]; }
        nCun++; i = b; } } }
  // ---- 2) charcos en las huellas (bandas de rueda) y 3) en los pozos ----
  const blob = (m, cx, cy, z, ax, ay, ang, N) => { const c = add(m, cx, cy, z), ca = Math.cos(ang), sa = Math.sin(ang), r0 = rn() * 10, ids = [];
    for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, f = 0.7 + 0.3 * Math.sin(a * 3 + r0) * Math.cos(a * 2 + r0 * 1.7) + 0.15 * rn(), lu = Math.cos(a) * ax * f, lv = Math.sin(a) * ay * f;
      ids.push(add(m, cx + lu * ca - lv * sa, cy + lu * sa + lv * ca, z)); }
    for (let k = 0; k < N; k++) m.f.push([c, ids[k], ids[(k + 1) % N]]); };
  if (conAgua && C.hue && res.surfH) { const m = M('9602PUDDLE');
    // 10/12 (proyecto de realismo): los charcos siguen las RODADAS (cada rueda de cada pasada que se ve en ese punto) y se apoyan en la
    // malla REAL (res.meshH: con el hundimiento de las huellas y los baches). Antes iban a ±0,8 m fijos y a surfH + 1 cm, sin el relieve:
    // podían quedar flotando 1–4 cm como una franja gris plana. Ahora el agua es un nivel apenas sobre el fondo del surco y la malla
    // tapa los bordes (la orilla sale sola, como en la cuneta).
    const RD = res.rodadas, MH = (i, s) => res.meshH ? MHB(res.dist[i], i, s) : res.surfH(i, s);
    const tracks = RD ? RD.passes.flatMap(P => [-1, 1].map(w => ({ P, w }))) : [-0.8, 0.8].map(s0 => ({ s0 }));
    for (const [kT, T0] of tracks.entries()) { const sAt = i => T0.P ? T0.P.c[i] + T0.w * (RD.sepAt ? RD.sepAt(T0.P, i) : RD.sep) / 2 : T0.s0, vis = i => T0.P ? T0.P.I[i] : 1, h = []; for (let i = 0; i < res.n; i++) h.push(MH(i, sAt(i)));
      for (let i = 3; i < res.n - 3; i++) { if (vis(i) < 0.3 || frio(i) || barro(i)) continue; /* barro: aguaBarro */ if (!(h[i] <= h[i - 2] && h[i] <= h[i + 2] && h[i] <= h[i - 3] && h[i] <= h[i + 3])) continue; rn.lugar(2, kT, i); if (rn() > Math.min(0.9, 0.35 * hum(i) * C.dens * (T0.P ? (T0.P.principal ? 1 : 0.25) * (0.5 + 0.5 * vis(i)) : 1) /* las secundarias juntan menos agua: misma cantidad total aprox. que con 2 huellas */)) continue;
        const s = sAt(i), [nx, ny] = nrm(i), tx = res.T[i][0], ty = res.T[i][1], along = (rn() - 0.5) * 2, ds = (rn() - 0.5) * 0.12, cx = res.C[i][0] + nx * (s + ds) + tx * along, cy = res.C[i][1] + ny * (s + ds) + ty * along;
        const len = (0.35 + 5 * rn() ** 2.2) * C.tam * (0.7 + 0.5 * hum(i)), wid = (0.14 + 0.32 * rn() ** 1.5) * C.tam, /* 13/12: largos y anchos aleatorios con cola larga (muchos cortos, algunos largos) */ dzL = DZL(res.dist[i], i, s), nivel = h[i] + dzL + 0.004 + 0.008 * hum(i);
        const angH = Math.atan2(ty, tx) + (rn() - 0.5) * 0.15; blob(m, cx, cy, nivel, len, wid, angH, 14); chBlob(2, cx, cy, nivel, len, wid, angH, nivel - (h[i] + dzL)); nHue++; } } }
  let nBar = 0; if (C.hue && res.meshH) nBar = aguaBarro(res, C, barro, rn, add, () => { const m = { name: 'OBJECTS_AGUA_BARRO', mat: 'puddle_barro', v: [], uv: [], f: [] }; out.push(m); return m; }, chPt);
  if (conAgua && C.dep && typeof RELIEF !== 'undefined' && RELIEF.POZOS && res.surfH) { const m = M('OBJECTS_AGUA_POZO'); // M3-FIS B1: solo visual (ver arriba)
    for (const [kP, p] of RELIEF.POZOS.entries()) { rn.lugar(3, kP, 0); let i = Math.max(0, Math.min(res.n - 2, Math.round(p.d / 2))); while (i > 0 && res.dist[i] > p.d) i--; while (i < res.n - 2 && res.dist[i + 1] <= p.d) i++;
      if (frio(i)) continue; if (rn() > Math.min(0.95, 0.75 * hum(i) * C.dens)) continue; const hw = W2(i), ss = Math.max(-hw + 0.4, Math.min(hw - 0.4, p.s)), [nx, ny] = nrm(i), tx = res.T[i][0], ty = res.T[i][1];
      const cx = res.C[i][0] + tx * (p.d - res.dist[i]) + nx * ss, cy = res.C[i][1] + ty * (p.d - res.dist[i]) + ny * ss;
      const fiP = i + (p.d - res.dist[i]) / ((res.dist[i + 1] - res.dist[i]) || 2), dzP = DZL(p.d, fiP, ss), fondo = res.meshH ? MHB(p.d, i + (p.d - res.dist[i]) / ((res.dist[i + 1] - res.dist[i]) || 2), ss) : res.surfH(i, ss) - 0.02, borde = res.surfH(i, ss); // 10/12: el pozo se llena hasta ~60 % (antes tapa plana al nivel del camino)
      const zP = dzP + Math.min(borde + 0.008, fondo + Math.max(0.006, (borde - fondo) * 0.6)); blob(m, cx, cy, zP, p.r * p.el * 0.8 * C.tam, p.r * 0.8 * C.tam, Math.atan2(ty, tx) + p.rot, 12); chBlob(4, cx, cy, zP, p.r * p.el * 0.8 * C.tam, p.r * 0.8 * C.tam, Math.atan2(ty, tx) + p.rot, zP - dzP - fondo); nPoz++; } }
  if (typeof log === 'function') log(`Agua (${C.clima}): ${nCun} charcos en cunetas, ${nHue} en huellas, ${nPoz} en pozos, ${nBar} tramos en surcos del barro (semilla ${C.seed}).`);
  const res2 = out.filter(m => m.f.length); Object.defineProperty(res2, 'charcos', { value: CH, enumerable: false }); return res2; // M3-FX P2: no enumerable (no cambia el arreglo de mallas)
}

// ---------- agua en los SURCOS del barro (11/12, fotos de Lucas: agua marrón turbia dentro de las huellas del barro) ----------
// Antes el barro usaba los charcos de huella genéricos: solo en mínimos locales (h[i] ≤ h[i±2], h[i±3]: en un surco parejo casi
// no hay), con probabilidad, como óvalo de hasta 5 m con nivel = punto de la estación + 0,4–1,5 cm → el óvalo se metía bajo la
// malla al subir el fondo (tapado) y con seco ni se armaba (hum 0). Ahora: por cada rueda de cada pasada visible, tiras de agua que
// siguen el surco cada 0,25 m; nivel = fondo + una fracción de la profundidad del surco (suavizado a lo largo), siempre por debajo
// del labio; la orilla es donde ese nivel corta la malla real (meshH), como en la cuneta. Tramos discontinuos: cobertura objetivo
// ~35–45 % del largo con seco/húmedo y ~70 % con lluvia. Solo visual (OBJECTS_: sin colisión; la física del MUD no cambia).
// cov = fracción de tramos mojados que se sortea; la cobertura medida queda ~0,6× (puntas, surcos poco hondos, cruces de pasadas).
// 12/12 (barro con volumen): el surco VISIBLE ahora mide ~10–16 cm (piel de core.js; res.meshH es la altura visible). Con fill 0,42–0,7
// el agua llegaba casi al labio y se veía como una mancha pintada; ahora llena el FONDO (~⅓–½ de la hondura), bien adentro del surco,
// y la orilla corta la pared irregular (borde desmoronado) → orillas irregulares que el barro del borde tapa en parte.
const AGUA_BARRO = { seco: { cov: 0.58, fill: 0.5 }, humedo: { cov: 0.74, fill: 0.62 }, despues: { cov: 0.85, fill: 0.7 }, lluvia: { cov: 0.92, fill: 0.78 } }; // test337: más llenos (en las fotos el agua ocupa todo el fondo del surco)
// altura con la que se deciden los charcos (mh: sin las ediciones de un solo lado) y lo que esas ediciones suman en (d, fi, s) (dz)
function aguaAltura(res) { return res.lateral && res.meshH ? { mh: (d, fi, s) => res.meshH(d, fi, s, true), dz: (d, fi, s) => res.lateral.toca(d - 4, d + 4) ? res.meshH(d, fi, s) - res.meshH(d, fi, s, true) : 0 } : { mh: res.meshH, dz: () => 0 }; }
function aguaBarro(res, C, barro, rn, add, newMesh, chPt) {
  const { mh: MH, dz: DZL } = aguaAltura(res); // UX M2: ver aguaMeshes
  const cfg = AGUA_BARRO[C.clima] || AGUA_BARRO.humedo, RD = res.rodadas, n = res.n, dist = res.dist, DS = 0.25;
  const mi = []; for (let i = 0; i < n; i++) if (barro(i)) mi.push(i); if (!mi.length) return 0;
  const runs = []; for (const i of mi) { const r = runs[runs.length - 1]; if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); }
  // 13/12 (Lucas: "patrón muy visible"): con agua en TODAS las pasadas (hasta 8 + 6 de curva) quedaban decenas de lentes iguales en
  // filas. Ahora solo la principal y la secundaria más marcada (ni las de curva ni las salidas), con tramos de largo muy variable.
  const pm = P => { let s = 0; for (const v of P.I) s += v; return s / P.I.length; };
  const tracks = RD ? RD.passes.filter(P => !P.curva && !P.salida).map(P => [P, (P.principal ? 10 : 0) + pm(P)]).sort((a, b) => b[1] - a[1]).slice(0, 3).flatMap(([P], r) => [-1, 1].map(w => ({ P, w, r }))) /* 13/12 (Lucas: varios huellones): 3 pasadas; las secundarias con menos agua */ : [-0.8, 0.8].map(s0 => ({ s0 }));
  const at = d => { let i = Math.max(0, Math.min(n - 2, Math.floor(d / ((dist[n - 1] - dist[0]) / (n - 1) || 2)))); while (i > 0 && dist[i] > d) i--; while (i < n - 2 && dist[i + 1] <= d) i++; return { i, t: Math.max(0, Math.min(1, (d - dist[i]) / ((dist[i + 1] - dist[i]) || 1))) }; };
  const occ = new Map(); let m = null, nTr = 0; // malla nueva solo al empezar un tramo (no se corta una tira al medio)
  // ocupación lateral por muestra: dos pasadas que se cruzan no apilan dos láminas
  for (const [a, b] of runs) { const d0 = dist[a] + 0.3, d1 = Math.min(dist[n - 1], dist[b] + ((dist[b + 1] || dist[b]) - dist[b]) * 0.5) - 0.3; if (d1 - d0 < 1) continue;
    for (const [kT, T0] of tracks.entries()) { if (rn.lugar) rn.lugar(4, kT, a);
      const sAt = (i, t) => { if (!T0.P) return T0.s0; const sp = j => T0.P.c[j] + T0.w * (RD.sepAt ? RD.sepAt(T0.P, j) : RD.sep) / 2; return sp(i) * (1 - t) + sp(Math.min(n - 1, i + 1)) * t; };
      const vis = (i, t) => T0.P ? T0.P.I[i] * (1 - t) + T0.P.I[Math.min(n - 1, i + 1)] * t : 1;
      // 1) muestras del surco: fondo, labio y profundidad
      const S = []; for (let d = d0; d <= d1 + 1e-6; d += DS) { const { i, t } = at(d), fi = i + t, s = sAt(i, t), hw = (res.W[i] * (1 - t) + res.W[Math.min(n - 1, i + 1)] * t) / 2;
        if (vis(i, t) < 0.3 || Math.abs(s) > hw - 0.3) { S.push(null); continue; }
        let lo = Infinity, sb = s, hi = -Infinity; for (let e = -0.14; e <= 0.1401; e += 0.02) { const h = MH(d, fi, s + e); if (h < lo) { lo = h; sb = s + e; } }
        for (const e of [-0.36, -0.3, 0.3, 0.36]) hi = Math.max(hi, MH(d, fi, s + e));
        S.push(hi - lo >= 0.008 ? { d, i, t, fi, sb, lo, hi, hw } : null); }
      // 2) tramos mojados / secos alternados con la cobertura objetivo (semilla reproducible)
      const cov = Math.max(0.2, Math.min(0.95, cfg.cov * (T0.r ? 0.6 : 1) * (0.85 + 0.3 * rn()))), fph = rn() * 100, fv = d => 0.85 + 0.25 * (0.5 + 0.5 * Math.sin(d * 0.07 + fph) * Math.cos(d * 0.031 + fph * 0.7)) /* 13/12: nivel apenas variable (test362: con 0,4–1,15 se cortaba en cadenas de hojas) */, wet = new Uint8Array(S.length);
      for (let k = Math.floor(rn() * 8); k < S.length;) { const Lw = Math.round((2.5 + 11.5 * Math.pow(rn(), 1.5)) / DS), Ld = Math.max(Math.round(0.6 / DS), Math.round(Lw * (1 - cov) / cov * (0.4 + 2.2 * rn()))); /* 13/12 test365: tramos de 0,6–2 m con huecos chicos → cadena de hojas; ahora mínimo 2,5 m y huecos ≥ 0,6 m */ /* 13/12 test354: largos 2–14 m y huecos muy variables (con 0,8–7,8 m y 3 pasadas seguía el patrón de lentes) */
        for (let j = k; j < Math.min(S.length, k + Lw); j++) wet[j] = 1; k += Lw + Ld; }
      // 3) nivel: fondo + fracción de la profundidad, suavizado ±1 m, siempre entre fondo + 4 mm y labio − 6 mm
      const z = S.map((q, k) => { if (!q || !wet[k]) return null; let sw = 0, w = 0; for (let j = Math.max(0, k - 1); j <= Math.min(S.length - 1, k + 1); j++) /* 13/12 test363: con ±1 m el fondo ondulado (pasadas que se cruzan) cortaba el agua en cadenas de hojas; ±0,25 m sigue el fondo */ { const r = S[j]; if (!r) continue; sw += r.lo + Math.min(0.92, cfg.fill * fv(r.d)) * (r.hi - r.lo); w++; }
        return Math.max(q.lo + 0.004, Math.min(q.hi - 0.006, sw / w)); });
      // 4) tiras (12/12, test322: se veían láminas rectangulares con cortes en escalón). Primero se buscan los tramos continuos
      //    válidos; en cada extremo el NIVEL baja hasta el fondo y el ancho se cierra en redondo a lo largo de 0,5–1 m, así la
      //    orilla sigue cortando la malla real hasta la punta (sin borde recto ni escalón). Borde lateral irregular con ruido suave.
      const edges = (q, L) => { const ed = dir => { let e = 0; while (Math.abs(e) < 0.35 && MH(q.d, q.fi, q.sb + e + dir * 0.01) < L) e += dir * 0.01; return q.sb + e; }; return [ed(-1), ed(1)]; };
      const key = q => Math.round(q.d / DS), libre = (q, e0, e1) => !(occ.get(key(q)) || []).some(([u, v]) => e0 < v + 0.02 && e1 > u - 0.02);
      const ok = S.map((q, k) => { if (!q || z[k] == null) return false; const [e0, e1] = edges(q, z[k]); return e1 - e0 >= 0.07 /* 13/12 test367: en la horquilla quedaban hojitas finas de 3–6 cm */ && libre(q, e0, e1); });
      const ph = rn() * 100, ruido = (d, f) => 0.5 + 0.5 * Math.sin(d * f + ph) * Math.cos(d * f * 0.37 + ph * 1.7);
      for (let k0 = 0; k0 < S.length; k0++) { if (!ok[k0]) continue; let k1 = k0; while (k1 + 1 < S.length && ok[k1 + 1]) k1++;
        const len = (k1 - k0) * DS; if (len < 1.2) { k0 = k1; continue; } /* 13/12: sin charquitos sueltos de < 1,2 m */
        const Lt = Math.min(len / 3, 0.7 + 0.8 * rn()), Lt1 = Math.min(len / 3, 0.7 + 0.8 * rn()); /* 13/12 test366: con 0,25–0,6 m las puntas se veían rectas; con tramos ≥ 2,5 m ya no hacen hojas */ m = (!m || m.v.length > 30000) ? newMesh() : m; let prev = null;
        // nivel y orilla real por muestra (a lo sumo ±0,2 m del fondo: el surco del barro mide ~0,48 m) y orilla suavizada ±0,75 m;
        // se usa la más angosta de las dos → el borde no salta de muestra en muestra (test322) y nunca pasa sobre la malla.
        const R = []; for (let k = k0; k <= k1; k++) { const q = S[k], u = (k - k0) * DS, f = Math.max(0, Math.min(1, u / Lt, (len - u) / Lt1)), L = q.lo + 0.002 + (z[k] - q.lo - 0.002) * Math.pow(f, 0.6), [a, b] = edges(q, L);
          R.push({ q, f, L, a: Math.max(a, q.sb - 0.26), b: Math.min(b, q.sb + 0.26) }); }
        const sm = (j, key) => { let sw = 0, w = 0; for (let r = Math.max(0, j - 3); r <= Math.min(R.length - 1, j + 3); r++) { const ww = 4 - Math.abs(r - j); sw += (R[r][key] - R[r].q.sb) * ww; w += ww; } return R[j].q.sb + sw / w; };
        for (let k = k0; k <= k1; k++) { const j = k - k0, { q, f, L } = R[j], g = Math.pow(Math.max(0, 1 - (1 - f) * (1 - f)), 0.75); // punta redonda, algo más aguzada (13/12)
          let e0 = Math.max(R[j].a, sm(j, 'a')), e1 = Math.min(R[j].b, sm(j, 'b')); if (e1 < e0) e0 = e1 = (e0 + e1) / 2;
          const w = e1 - e0, c = (e0 + e1) / 2, ins = 0.004 + 0.016 * ruido(q.d, 2.3) * Math.min(1, w / 0.12), ins1 = 0.004 + 0.016 * ruido(q.d + 3.1, 1.9) * Math.min(1, w / 0.12);
          e0 = c - Math.max(0, (c - e0 - ins)) * g; e1 = c + Math.max(0, (e1 - c - ins1)) * g;
          if (f > 0) { const o = occ.get(key(q)) || []; o.push([e0, e1]); occ.set(key(q), o); }
          const { i, t } = q, i1 = Math.min(n - 1, i + 1), tx = res.T[i][0] * (1 - t) + res.T[i1][0] * t, ty = res.T[i][1] * (1 - t) + res.T[i1][1] * t, tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
          const cx = res.C[i][0] * (1 - t) + res.C[i1][0] * t, cy = res.C[i][1] * (1 - t) + res.C[i1][1] * t;
          const zL = L + DZL(q.d, q.fi, c), p0 = add(m, cx + nx * e0, cy + ny * e0, zL), p1 = add(m, cx + nx * e1, cy + ny * e1, zL);
          m.uv[p0] = [0, q.d / 3]; m.uv[p1] = [1, q.d / 3]; // test331: U cruza la tira (orilla oscura → centro claro, puddleBarroCanvas)
          if (chPt && (j & 1) === 0) chPt(1, cx + nx * (e0 + e1) / 2, cy + ny * (e0 + e1) / 2, zL, (e1 - e0) / 2, L - q.lo); // M3-FX P2: cada 0,5 m
          if (prev) { if (prev.w > 1e-4) m.f.push([prev.p0, p1, prev.p1]); if (e1 - e0 > 1e-4) m.f.push([prev.p0, p0, p1]); } /* caras hacia arriba; en las puntas (ancho 0) se omite la cara degenerada (test331: 362 caras degeneradas) */
          prev = { p0, p1, w: e1 - e0 }; }
        nTr++; k0 = k1; } } }
  return nTr;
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

if (typeof module !== 'undefined' && module.exports) module.exports = { aguaMeshes, aguaBarro, puddleBarroCanvas, aguaCfg, AGUA_BARRO };
