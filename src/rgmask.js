// ---------- MÁSCARAS DEL CAMINO V3 (Etapa 4) ----------
// Dónde va cada parte del camino de tierra: huellas compactadas, lomo central, cordones de grava, manchones de grava
// media y canto grueso, banquina de tierra y pasto. Es la misma receta de las máscaras V3 de Blender
// (V3/mascaras_camino.py), pero calculada sobre la traza: s = metros desde el eje (+ izquierda), d = metros a lo largo,
// hw = medio ancho del camino en ese punto. No se repite (no hay período) y no usa ninguna imagen: sirve para
// cualquier camino. La pintura de la tira (RGLIB.color) y la deformación de la malla (RELIEF.at) leen de acá, así la
// huella pintada y la hundida son la misma.
// Todos los anchos/distancias salen de PHYS.mascaras (config/parametros_fisicos.json): son PROVISIONALES.
const RGMASK = (() => {
  const h32 = (x, y, s) => { let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnz = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h32(i, j, s), b = h32(i + 1, j, s), c = h32(i, j + 1, s), e = h32(i + 1, j + 1, s); return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy; };
  // ruido fractal crudo (0..1): `scale` = tamaño de la celda más grande en metros (como en el script de Blender)
  // M8-C3 (20/12/2026): vnz y h32 escritos adentro del lazo de octavas (la MISMA cuenta, operación por operación). Llamados como
  // funciones, V8 guardaba cada resultado decimal en el montón (~1 GB de basura por edición a 6 km: medio segundo de GC) y la máscara
  // es lo más caro de las franjas, del relieve y de la pintura de las tiras. Test: tests/m8c3_nucleo.test.js (mismo valor bit a bit).
  const fbmRaw = (x, y, scale, oct, rough, seed) => { let acc = 0, amp = 1, tot = 0, s = scale;
    for (let o = 0; o < oct; o++) { const X = x / s, Y = y / s, S3 = Math.imul((seed + o * 101) | 0, 0x9e3779b1);
      const i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const xi0 = Math.imul(i | 0, 0x27d4eb2d), xi1 = Math.imul((i + 1) | 0, 0x27d4eb2d), yj0 = Math.imul(j | 0, 0x165667b1), yj1 = Math.imul((j + 1) | 0, 0x165667b1);
      let h = (xi0 ^ yj0 ^ S3) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; const a = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      h = (xi1 ^ yj0 ^ S3) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; const b = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      h = (xi0 ^ yj1 ^ S3) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; const c = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      h = (xi1 ^ yj1 ^ S3) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; const e = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      acc += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy); tot += amp; amp *= rough; s /= 2; } return acc / tot; };
  // normalización como en numpy (media 0,5 y desvío 0,16): se mide una vez por combinación, con una muestra fija
  const NORM = new Map();
  // 14/12 (REN, generar 5 km): delante del Map, una lista corta comparada campo a campo. Armar la clave de texto en cada
  // píxel era ~10 % del tiempo de generar; con argumentos raros (NaN, textos) se sigue por el Map de siempre: mismo valor.
  const NORML = [];
  // M8-C5 (21/12/2026): índice por semilla delante de la lista (cada llamada de at() tiene su semilla: antes se recorría la lista entera,
  // ~1,2 s por edición en la pintura de las tiras). Devuelve el MISMO objeto que la lista o el Map: mismo valor bit a bit.
  const NSEM = new Map();
  const norm = (scale, oct, rough, warp, seed) => {
    const L = NSEM.get(seed); if (L) for (let i = 0; i < L.length; i++) { const e = L[i]; if (e[0] === scale && e[1] === oct && e[2] === rough && e[3] === warp) return e[5]; }
    for (let i = 0; i < NORML.length; i++) { const e = NORML[i]; if (e[0] === scale && e[1] === oct && e[2] === rough && e[3] === warp && e[4] === seed) return e[5]; }
    const v = normMap(scale, oct, rough, warp, seed); if (NORML.length < 64) { const e = [scale, oct, rough, warp, seed, v]; NORML.push(e); if (seed === seed && scale === scale && oct === oct && rough === rough && warp === warp) { if (L) L.push(e); else NSEM.set(seed, [e]); } } return v; };
  const normMap = (scale, oct, rough, warp, seed) => { const k = `${scale}|${oct}|${rough}|${warp}|${seed}`; let v = NORM.get(k); if (v) return v;
    let m = 0, m2 = 0; const N = 3000; for (let i = 0; i < N; i++) { const x = (h32(i, 1, 77) - 0.5) * 40, y = h32(i, 2, 77) * 400, z = raw(x, y, scale, oct, rough, warp, seed); m += z; m2 += z * z; }
    m /= N; v = { m, sd: Math.sqrt(Math.max(1e-9, m2 / N - m * m)) }; NORM.set(k, v); return v; };
  const raw = (x, y, scale, oct, rough, warp, seed) => { if (warp > 0) { const w1 = fbmRaw(x, y, scale * 1.7, 3, 0.5, seed + 7001), w2 = fbmRaw(x + 31.3, y, scale * 1.7, 3, 0.5, seed + 7002);
      x += warp * scale * (w1 - 0.5) * 2; y += warp * scale * (w2 - 0.5) * 2; } return fbmRaw(x, y, scale, oct, rough, seed); };
  const vnoiseG = (x, y, scale, oct, rough, warp, seed) => { const n = norm(scale, oct, rough, warp, seed); return 0.5 + (raw(x, y, scale, oct, rough, warp, seed) - n.m) / n.sd * 0.16; };
  const vnoiseGeo = (x, y, sc, oct, r, w, se) => vnoiseG(x, y, Math.max(sc, 1.2), Math.min(oct, 2), r, w * 0.3, se); // versión de la malla (geo) de at()
  // ruido 1D a lo largo (igual en todo el ancho), centrado, desvío ~1
  const NY = new Map();
  const vYf = (yy, scale, seed) => { let acc = 0, amp = 1, tot = 0, c = scale; for (let o = 0; o < 3; o++) { acc += amp * vnz(yy / c, 0.5, seed + o * 31); tot += amp; amp *= 0.5; c /= 2; } return acc / tot; };
  // M8-C (20/12): vY es función pura de (y, scale, seed). Cada combinación lleva su normalización y el último valor pedido:
  // at() la llama ~12 veces con el mismo y (una fila de la grilla o de la máscara = cientos de llamadas con el mismo d).
  // Antes se armaba la clave de texto en cada llamada. Mismo valor, bit a bit (misma cuenta, mismo orden).
  const NYL = [];
  const vY = (y, scale, seed) => { let e = null;
    for (let i = 0; i < NYL.length; i++) { const q = NYL[i]; if (q.scale === scale && q.seed === seed) { e = q; break; } }
    if (!e) { const k = scale + '|' + seed; let n = NY.get(k);
      if (!n) { let m = 0, m2 = 0; for (let i = 0; i < 2000; i++) { const z = vYf(i * 1.37, scale, seed); m += z; m2 += z * z; } m /= 2000; n = { m, sd: Math.sqrt(m2 / 2000 - m * m) }; NY.set(k, n); }
      e = { scale, seed, n, y: NaN, v: 0 }; if (NYL.length < 64 && scale === scale && seed === seed) NYL.push(e); }
    if (e.y === y) return e.v;
    const v = Math.max(-2, Math.min(2, (vYf(y, scale, seed) - e.n.m) / e.n.sd)); e.y = y; e.v = v; return v; }; // recortado a ±2 desvíos: sin anchos casi nulos
  const ss = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const c0 = n => (n - 0.5) / 0.16 * 0.5;
  const DEF = { separacion_huellas: 1.7, ancho_huella: 0.62, corrimiento_huella: 0.18, variacion_ancho: 0.4, intensidad_huellas: 1, grava_cruza_huella: 0.5, halo_tierra_m: 0.22,
    lomo_medio_ancho: 0.42, cordon_medio_ancho: 0.5, cordon_dist_borde: 0.6, canto_grueso: 0.9, grava_manchones: 0.8, banquina_ancho: 0.5, matas: 0.5,
    irregularidad_borde: 0.18, serpenteo_borde: 0.25, semilla: 7 };
  // ---------- TIPOS DE PISO (Etapa 5): pedregoso / ripio suelto ----------
  // FL.pts: cambios de piso ordenados [{ d, from, to, len, irr }]; FL.start: piso al principio; FL.ed: tramos editados a mano
  // [{ d0, d1, type, len, irr }] que mandan sobre lo automático. pBase(d) = peso del piso pedregoso (0–1) en el eje.
  const FL = { start: 'ripio', pts: [], ed: [], adv: 0.25, irr: 0.6, len: 120,
    // sin el bloque "pisos" del archivo de parámetros los dos pisos son neutros (igual que la V4: sin piedras grandes, factores 1)
    P: { pedregoso: { piedras_grandes: 0, grava_suelta: 1, canto_grueso: 1, relieve_irregular: 1, cordones: 1 },
         ripio: { piedras_grandes: 0, grava_suelta: 1, canto_grueso: 1, relieve_irregular: 1, cordones: 1 } } };
  const wOf = t => t === 'pedregoso' ? 1 : 0;
  const ramp = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / ((b - a) || 1e-9))); return t * t * (3 - 2 * t); };
  FL.pBase = d => { let w = wOf(FL.start), irr = FL.irr;
    for (const c of FL.pts) { const L = Math.max(1, c.len ?? FL.len), t = ramp(d, c.d - L / 2, c.d + L / 2); if (t > 0) { w = wOf(c.from) + (wOf(c.to) - wOf(c.from)) * t; if (t < 1) irr = c.irr ?? FL.irr; } }
    for (const e of FL.ed) { const L = Math.max(1, e.len ?? FL.len), t = Math.min(ramp(d, e.d0 - L / 2, e.d0 + L / 2), 1 - ramp(d, e.d1 - L / 2, e.d1 + L / 2)); if (t > 0) { w = w + (wOf(e.type) - w) * t; if (t < 1) irr = e.irr ?? FL.irr; } }
    return { w, irr }; };
  // curvas (Etapa 5): arrays cada 1 m que arma la app desde la curvatura del eje. b = banco de ripio afuera (0..1), bs = lado de
  // afuera (+1 izquierda, -1 derecha), cut = cuánto se corren las huellas hacia adentro y se marca el lomo (0..1), cs = lado de adentro
  const CV = { B: null, BS: null, CUT: null, CS: null, n: 0, shift: 0.35, ancho: 1.6 };
  const cvAt = d => { if (!CV.n) return null; const f = Math.max(0, Math.min(CV.n - 1.001, d)), i = Math.floor(f), u = f - i;
    return { b: CV.B[i] * (1 - u) + CV.B[i + 1] * u, bs: CV.BS[u < 0.5 ? i : i + 1], cut: CV.CUT[i] * (1 - u) + CV.CUT[i + 1] * u, cs: CV.CS[u < 0.5 ? i : i + 1] }; };
  const M = {
    P: { ...DEF }, CV,
    // UX M9-B (22/12/2026): las medidas del cordón (0,6 m del borde, ±0,5 m) y del banco de ripio de las curvas (1,6 m) son de una calzada de 7 m. En
    // una de 4 m pisaban la huella de afuera. angosto = true (proyectos nuevos): se achican con el ancho (4 m → ×0,57; de 7 m para arriba, igual).
    angosto: false, kAncho(hw) { return this.angosto ? Math.max(0.4, Math.min(1, hw / 3.5)) : 1; },
    setCurves(o) { if (!o) { CV.n = 0; return; } Object.assign(CV, o); CV.n = o.B ? o.B.length : 0; },
    cvAt,
    // ESTABILIDAD-LARGOS (integración 20/12): firma del estado que lee at() alrededor de d, para la caché de franjas del núcleo
    // (Core.buildRoute, o.bandClassFirma). at(d', s, hw) depende de sus argumentos, de los parámetros (versionBandas) y, a lo largo,
    // de las curvas (CV en los metros floor(d') y floor(d') + 1, como cvAt) y del piso base (FL.pBase(d')). bandClass muestrea
    // d' = d − 0,15, d y d + 0,15: la firma lleva esos valores. Si at() empieza a leer otro estado, hay que sumarlo acá.
    firmaBandas(d) {
      const out = []; for (const x of [d - 0.15, d, d + 0.15]) { const b = FL.pBase(x); out.push(b.w, b.irr); }
      if (CV.n) { const ix = x => Math.floor(Math.max(0, Math.min(CV.n - 1.001, x))), a = ix(d - 0.15), b = ix(d + 0.15) + 1;
        for (let i = a; i <= b; i++) out.push(CV.B[i], CV.BS[i], CV.CUT[i], CV.CS[i]); }
      return Float64Array.from(out);
    },
    versionBandas() { return JSON.stringify([this.P, FL.P, FL.adv, CV.n, CV.shift, CV.ancho, ...(this.angosto ? ['angosto'] : [])]); },
    // carga los valores del archivo de parámetros (cada entrada { valor, unidad, estado, ... } o un número)
    load(cfg) { if (!cfg) return this; for (const k in DEF) { const v = cfg[k]; const x = v && typeof v === 'object' ? v.valor : v; if (x != null && isFinite(+x)) this.P[k] = +x; } NORM.clear(); NORML.length = 0; NSEM.clear(); NY.clear(); NYL.length = 0; return this; },
    FL,
    // configuración de pisos: el bloque "pisos" del archivo de parámetros
    loadFloors(cfg) { if (!cfg) return this; const v = (o, def) => o && typeof o === 'object' && 'valor' in o ? o.valor : (o ?? def);
      FL.len = +v(cfg.transicion_m, 120); FL.irr = +v(cfg.irregularidad, 0.6); FL.adv = +v(cfg.avance_por_bordes, 0.25); FL.start = (cfg.auto_cambios && cfg.auto_cambios.inicio) || v(cfg.tipo_por_defecto, 'ripio');
      for (const t of ['pedregoso', 'ripio']) if (cfg[t]) for (const k in FL.P[t]) { const x = +v(cfg[t][k]); if (isFinite(x)) FL.P[t][k] = x; } return this; },
    setFloors(start, pts, ed) { FL.start = start || FL.start; FL.pts = (pts || []).slice().sort((a, b) => a.d - b.d); FL.ed = ed || []; },
    // peso del piso pedregoso en (d, s): transición orgánica (manchones), y el ripio entra primero por el lomo y los cordones
    floorP(d, s, m) { const { w, irr } = FL.pBase(d); if (w <= 0.001 || w >= 0.999) return w; const k = 4 * w * (1 - w);
      const n = 0.65 * vnoiseG(s, d, 7, 4, 0.55, 1.0, 9101) + 0.35 * vnoiseG(s, d, 2.2, 3, 0.5, 0.6, 9102) - 0.5;
      let p = w + k * (irr * n * 1.9 + FL.adv * ((m ? m.trk : 0) * 0.6 - (m ? Math.max(m.ridge, m.windrow) : 0)));
      p = Math.max(0, Math.min(1, p)); const sh = ss(p, 0.3, 0.7); return p * (1 - irr * 0.6) + sh * irr * 0.6; },
    floorParam(k, p) { return FL.P.ripio[k] + (FL.P.pedregoso[k] - FL.P.ripio[k]) * p; },
    // máscaras en (d, s) para un camino de medio ancho hw. Devuelve valores 0..1:
    //  trk huellas compactadas · loose grava media (manchones, lomo, cordón) · coarse canto grueso · ridge lomo · windrow cordón
    //  soil banquina de tierra (fuera de la calzada) · veg pasto y matas · inroad dentro de la calzada · tc centro de la huella (m)
    // geo = true: versión para la MALLA (detalle fino suavizado: la malla tiene una columna cada ~0,35 m y una sección cada 0,5 m;
    // los bordes de manchas de pocos cm, que en la pintura están bien, en la malla serían escalones)
    // centros laterales de las dos huellas principales en d (los mismos que usa at(): curva + corrimiento, sin el jitter fino).
    // 10/12: las RODADAS alinean su pasada principal (calco y charcos) con esta huella hundida y pintada.
    centros(d, hw) {
      const P = this.P, sd = (P.semilla | 0) * 1000, sep = Math.min(P.separacion_huellas, Math.max(0.6, hw * 2 - 1.2)), cv = cvAt(d), sh = cv ? cv.cut * CV.shift * cv.cs : 0;
      return [[1, 1], [2, -1]].map(([side, sg]) => sh + sg * (sep / 2 + vY(d, 11, sd + 10 + side) * 0.5 * P.corrimiento_huella)); },
    // M8-C5 (21/12/2026): sinVeg = true no calcula el pasto (veg sale NaN): para RELIEF.at/mat, que no lo leen. Lo demás es la misma cuenta.
    at(d, s, hw, geo, sinVeg) {
      const P = this.P, sd = (P.semilla | 0) * 1000, X = s, Y = d, kA = this.kAncho(hw) /* UX M9-B */, vnoise2 = geo ? vnoiseGeo : vnoiseG; // M8-C: sin crear la función en cada llamada (misma cuenta)
      // el ancho de la huella y su separación no pueden pasar el ancho del camino (caminos angostos)
      const sep = Math.min(P.separacion_huellas, Math.max(0.6, hw * 2 - 1.2)), hw0 = hw;
      const meander = vY(Y, 18, sd + 1) * 0.5 * P.serpenteo_borde;
      const rag = c0(vnoise2(X, Y, 0.45, 6, 0.55, 0.8, sd + 2)) * P.irregularidad_borde;
      const ax = Math.abs(X) + meander + rag, inroad = ss(ax, hw0 + 0.15, hw0 - 0.25);
      const cv = cvAt(d), cut = cv ? cv.cut : 0, sh = cv ? cv.cut * CV.shift * cv.cs : 0, XT = X - sh; // en curva las huellas se corren hacia adentro
      let trkMax = 0, haloMax = 0, wd0 = 0, wd1 = 0; // M8-C3: sin arreglos nuevos por llamada (misma cuenta)
      for (let side = 1; side <= 2; side++) { const sg = side === 1 ? 1 : -1;
        const wander = vY(Y, 11, sd + 10 + side) * 0.5 * P.corrimiento_huella, c = sep / 2 + wander;
        const jit = c0(vnoise2(X, Y, 0.22, 4, 0.55, 1.2, sd + 12 + side)) * 0.12, dd = Math.abs(XT * sg + jit - c);
        const hwT = P.ancho_huella / 2 * (1 + vY(Y, 21, sd + 14 + side) * 0.5 * P.variacion_ancho);
        const core = geo ? ss(dd, hwT + 0.3, Math.max(0, hwT - 0.1)) : ss(dd, hwT + 0.16, hwT), inten = Math.max(0.55, Math.min(1, 0.8 + vY(Y, 27, sd + 16 + side) * 0.12));
        haloMax = Math.max(haloMax, ss(dd, hwT + 0.16 + P.halo_tierra_m, hwT + 0.05)); trkMax = Math.max(trkMax, core * inten); if (side === 1) wd0 = wander; else wd1 = wander;
      }
      const holes = geo ? ss(vnoise2(X, Y, 1.1, 5, 0.55, 1.6, sd + 20), 0.45 - 0.08 * P.grava_cruza_huella, 0.95) : ss(vnoise2(X, Y, 1.1, 5, 0.55, 1.6, sd + 20), 0.62 - 0.08 * P.grava_cruza_huella, 0.67);
      let trk = Math.max(0, Math.min(1, trkMax * (1 - 0.9 * holes * (1 - 0.6 * cut)) * P.intensidad_huellas * (1 + 0.15 * cut) * inroad)); // en curva: huellas más limpias
      const mid = (wd0 - wd1) * 0.5, dr = Math.abs(XT + c0(vnoise2(X, Y, 0.3, 4, 0.55, 1.0, sd + 21)) * 0.12 - mid);
      const rw = P.lomo_medio_ancho * (1 + vY(Y, 14, sd + 22) * 0.25) * (0.8 + 0.45 * cut), ridge = Math.max(0, Math.min(1, ss(dr, geo ? rw + 0.1 : rw, geo ? Math.max(0, rw - 0.3) : rw * 0.25) * (0.35 + 0.9 * vnoise2(X, Y, 1.6, 4, 0.55, 0.8, sd + 23)) * (0.85 + 0.3 * cut))); // lomo más angosto en recta, más marcado en curva
      const wc = hw0 - (P.cordon_dist_borde + vY(Y, 9, sd + 24) * 0.12) * kA, ww = P.cordon_medio_ancho * (1 + vY(Y, 13, sd + 25) * 0.3) * kA;
      const windrow = Math.max(0, Math.min(1, ss(Math.abs(ax - wc), geo ? ww + 0.1 : ww, geo ? Math.max(0, ww - 0.3 * kA) : ww * 0.2) * (0.25 + 1.1 * vnoise2(X, Y, 1.3, 5, 0.55, 1.0, sd + 26))));
      // banco de ripio suelto afuera de la curva (foto 6885): pegado al borde de afuera, se pierde hacia el centro con borde irregular
      let bank = 0, bankH = 0; if (cv && cv.b > 0.02) { const e = hw0 - X * cv.bs, BW = CV.ancho * kA * (0.85 + 0.3 * vY(Y, 17, sd + 41)) * (0.35 + 0.65 * Math.min(1, cv.b * 1.5));
        bank = Math.max(0, Math.min(1, Math.min(1, 0.45 + 0.8 * cv.b) * ss(e + c0(vnoise2(X, Y, 0.8, 4, 0.55, 1.0, sd + 42)) * 0.35 * BW, BW, BW * 0.2) * (0.8 + 0.4 * vnoise2(X, Y, 1.4, 3, 0.55, 0.6, sd + 43)) * inroad)); }
      if (bank > 0) { trk *= 1 - 0.9 * bank; bankH = bank * Math.min(1, cv.b * 1.3); } // en curvas abiertas el banco es angosto y bajo
      const halo = Math.max(0, Math.min(1, haloMax * (0.35 + 0.9 * vnoise2(X, Y, 0.7, 4, 0.55, 0.5, sd + 33)) * inroad)), notrk = Math.max(0, 1 - Math.max(trk, 0.7 * halo));
      const fp = this.floorP(d, s, { trk, ridge, windrow }), fq = k => this.floorParam(k, fp); // peso del piso pedregoso y parámetros mezclados
      const gpatch = geo ? ss(vnoise2(X, Y, 2.6, 5, 0.55, 1.2, sd + 27), 0.5 - 0.2 * P.grava_manchones, 0.85) : ss(vnoise2(X, Y, 2.6, 5, 0.55, 1.2, sd + 27), 0.66 - 0.2 * P.grava_manchones, 0.68);
      const cpatch = geo ? ss(vnoise2(X, Y, 0.9, 5, 0.55, 1.5, sd + 28), 0.55 - 0.08 * P.canto_grueso, 0.95) : ss(vnoise2(X, Y, 0.9, 5, 0.55, 1.5, sd + 28), 0.70 - 0.08 * P.canto_grueso, 0.76);
      const loose = Math.max(0, Math.min(1, Math.max(Math.max(gpatch, 0.9 * ridge, 0.9 * windrow) * notrk * inroad * fq('grava_suelta'), 0.95 * bank)));
      const coreC = Math.max(ss(windrow, 0.2, 0.6) * P.canto_grueso, ss(ridge, 0.35, 0.75) * P.canto_grueso * 0.8);
      const coarse = Math.max(0, Math.min(1, Math.max(Math.max(coreC, cpatch * P.canto_grueso * 0.9) * notrk * inroad * fq('canto_grueso'), bank * 0.55 * fq('canto_grueso'))));
      // cantos grandes y rocas claras sueltas (piso pedregoso, foto 6902): manchas de 10–20 cm repartidas, menos en las huellas
      const rk = fq('piedras_grandes'), rocks = rk > 0.01 ? Math.max(0, Math.min(1, ss(vnoise2(X, Y, 0.32, 3, 0.5, 0.5, sd + 40), 0.80 - 0.14 * rk - (geo ? 0.1 : 0), 0.84 - 0.14 * rk + (geo ? 0.1 : 0)) * (1 - 0.7 * trk) * inroad * Math.min(1, rk / 0.5) * (1 + 0.8 * bank))) : 0; // en el pedregoso el banco tiene más piedras grandes
      const outside = 1 - inroad;
      if (sinVeg) return { trk, loose, coarse, rocks, fp, bank, bankH, cut, ridge: ridge * inroad, windrow: windrow * inroad, soil: outside, veg: NaN, inroad, tc: sep / 2 };
      const sb = P.banquina_ancho * (1 + vY(Y, 7, sd + 29) * 0.35);
      const grass0 = ss(ax + c0(vnoise2(X, Y, 0.9, 5, 0.55, 1.4, sd + 30)) * 0.3, hw0 + sb, hw0 + sb + 0.35);
      const tufts = ss(vnoise2(X, Y, 0.18, 3, 0.5, 0.6, sd + 31), 0.62 - 0.08 * P.matas, 0.66) * outside;
      const bald = ss(vnoise2(X, Y, 1.2, 5, 0.55, 1.0, sd + 32), 0.76, 0.80);
      const veg = Math.max(0, Math.min(1, Math.max(grass0 * (1 - 0.85 * bald), 0.95 * tufts) * outside));
      return { trk, loose, coarse, rocks, fp, bank, bankH, cut, ridge: ridge * inroad, windrow: windrow * inroad, soil: outside, veg, inroad, tc: sep / 2 };
    },
    // M8-C5 (21/12/2026): solo el `fp` de at(d, s, hw, geo) (peso del piso pedregoso). floorP devuelve el piso base sin mirar la máscara
    // cuando es puro (≤ 0,001 o ≥ 0,999): ahí no hace falta calcular at() entero. Mismo valor bit a bit (RGLIB.color lo pide del otro lado).
    fpAt(d, s, hw, geo) { const w = FL.pBase(d).w; if (w <= 0.001 || w >= 0.999) return w; return this.at(d, s, hw, geo).fp; },
    // grilla precalculada (para pintar millones de píxeles): canales a `res` m, lectura bilineal
    // M8-C (20/12): lazy = true calcula cada fila de la grilla la primera vez que se lee (misma cuenta por fila: mismos valores).
    // Al repintar solo algunas filas de una tira no se calcula la grilla entera.
    // M8-C4 (21/12/2026): `prev` = la grilla anterior de la MISMA tira (mismos d0, len, HW, res) y `vale(j)` = la fila j de la grilla vale
    // igual que en esa pintura (firma de la fila: d, hw(d) y RGMASK.firmaBandas(d), ver paintG): esas filas se toman de prev (los mismos
    // Float32 que calculó at(), sin recalcular); las demás se calculan como siempre. Misma salida bit a bit. La grilla devuelta lleva
    // `.estado` para guardarla. Sin prev, igual que antes.
    grid(d0, len, HW, hwAt, res = 0.08, lazy = false, prev = null, vale = null) {
      const nx = Math.ceil(2 * HW / res) + 2, ny = Math.ceil(len / res) + 2, K = ['trk', 'loose', 'coarse', 'rocks', 'fp', 'bank', 'ridge', 'windrow', 'soil', 'veg', 'inroad'];
      const usa = !!(prev && prev.nx === nx && prev.ny === ny && prev.d0 === d0 && prev.HW === HW && prev.res === res && prev.G && prev.G.length === K.length && vale);
      const G = usa ? prev.G : K.map(() => new Float32Array(nx * ny)), hecha = new Uint8Array(ny); let nUsadas = 0;
      if (usa) for (let j = 0; j < ny; j++) if (prev.hecha[j] && vale(j)) { hecha[j] = 1; nUsadas++; }
      const fila = j => { hecha[j] = 1; const d = d0 + j * res, hw = hwAt(d); for (let i = 0; i < nx; i++) { const s = -HW + i * res, m = this.at(d, s, hw); for (let k = 0; k < K.length; k++) G[k][j * nx + i] = m[K[k]]; } };
      if (!lazy) for (let j = 0; j < ny; j++) if (!hecha[j]) fila(j);
      const f = (d, s) => { const fx = Math.max(0, Math.min(nx - 1.001, (s + HW) / res)), fy = Math.max(0, Math.min(ny - 1.001, (d - d0) / res)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, o = {};
        if (!hecha[j]) fila(j); if (!hecha[j + 1]) fila(j + 1);
        for (let k = 0; k < K.length; k++) { const g = G[k], a = j * nx + i; o[K[k]] = (g[a] * (1 - u) + g[a + 1] * u) * (1 - v) + (g[a + nx] * (1 - u) + g[a + nx + 1] * u) * v; } return o; };
      // M8-C5: solo el canal trk (la misma interpolación que f(d, s).trk, sin armar el objeto con los 11 canales)
      const G0 = G[0]; f.trk = (d, s) => { const fx = Math.max(0, Math.min(nx - 1.001, (s + HW) / res)), fy = Math.max(0, Math.min(ny - 1.001, (d - d0) / res)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
        if (!hecha[j]) fila(j); if (!hecha[j + 1]) fila(j + 1); const a = j * nx + i; return (G0[a] * (1 - u) + G0[a + 1] * u) * (1 - v) + (G0[a + nx] * (1 - u) + G0[a + nx + 1] * u) * v; };
      f.estado = { d0, HW, res, nx, ny, G, hecha, usadas: nUsadas }; return f;
    },
    // cobertura media en un tramo recto de prueba (24 × 100 m como el de Blender): sirve para validar contra las máscaras V3
    stats(hw = 3.5, len = 100, res = 0.1) { const S = { trk: 0, loose: 0, coarse: 0, soil: 0, veg: 0 }; let n = 0;
      for (let d = res / 2; d < len; d += res) for (let s = -12 + res / 2; s < 12; s += res) { const m = this.at(d, s, hw); for (const k in S) S[k] += m[k]; n++; }
      for (const k in S) S[k] /= n; return S; },
  };
  return M;
})();
if (typeof module !== 'undefined') module.exports = RGMASK;
