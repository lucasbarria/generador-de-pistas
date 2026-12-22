// ---------- ALTIMETRÍA: capas de elevación, datum, huecos, costuras y perfil (Misión 3 · M3-ALT, 15/12/2026) ----------
// Puro (sin DOM): lo usan DEM (src/app.js), el panel «Datos de elevación y fuentes» y los tests (tests/altimetria_m3.test.js).
// Diseño y evidencia: docs/misiones/mision3_2026_12_15/altimetria/PROPUESTA_IMPLEMENTACION.md e IMPLEMENTADO.md.
// Reglas: no se inventan alturas (un hueco interpolado queda marcado «estimado» con su incertidumbre), no se mezclan datums sin
// transformarlos o alinearlos, y no se promedian capas: la de mejor calidad manda y solo en su borde hay una transición.
(function (G) {
  'use strict';
  const fin = x => typeof x === 'number' && Number.isFinite(x);
  const sstep = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

  // ---- Fuentes: resolución nominal del DATO (no del píxel de la tesela), tipo de superficie e incertidumbre vertical (1σ, m) ----
  // sigmaOrigen: 'publicada' (documentación del producto), 'medida' (Agente 1, Río Grande) o 'supuesta' (sin dato: se dice).
  const FUENTES = {
    cop:  { nombre: 'Copernicus GLO-30', resM: 30, tipo: 'MDS', datum: 'EGM2008', sigma: 2, sigmaOrigen: 'publicada (precisión relativa < 2 m)' },
    ter:  { nombre: 'Terrarium (SRTM y otras)', resM: 30, tipo: 'MDS', datum: 'EGM96', sigma: 2, sigmaOrigen: 'supuesta como GLO-30 (sin dato publicado para la zona; en Río Grande difiere 0,71 m RMS del consenso de 6 modelos)' },
    hueco: { nombre: 'Sin dato (interpolado)', resM: 30, tipo: '?', datum: 'EGM2008', sigma: 2, sigmaOrigen: 'estimada: crece con la distancia al dato medido' },
    cero: { nombre: 'Sin dato (0 m, como antes)', resM: 30, tipo: '?', datum: '?', sigma: Infinity, sigmaOrigen: 'sin dato: el valor 0 m no es una medición' },
  };
  // capas propias: ficha por tipo elegido en la interfaz (no se adivina por el nombre del archivo)
  const TIPOS_CAPA = {
    ign_mdt_05: { nombre: 'IGN MDT 0,5 m', tipo: 'MDT', datum: 'SRVN16', sigma: 0.2, sigmaOrigen: 'supuesta (el IGN no publica la precisión de este producto en lo revisado)', prioridad: 1 },
    ign_mde_05: { nombre: 'IGN MDE 0,5 m', tipo: 'MDS', datum: 'SRVN16', sigma: 0.2, sigmaOrigen: 'supuesta (el IGN no publica la precisión de este producto en lo revisado)', prioridad: 2 },
    ign_mdt_5: { nombre: 'IGN MDT 5 m', tipo: 'MDT', datum: 'SRVN16', sigma: 1, sigmaOrigen: 'publicada como «submétrica» (IGN)', prioridad: 1 },
    ign_mde_5: { nombre: 'IGN MDE 5 m', tipo: 'MDS', datum: 'SRVN16', sigma: 1, sigmaOrigen: 'publicada como «submétrica» (IGN)', prioridad: 2 },
    mdear: { nombre: 'IGN MDE-Ar v2.1 (30 m)', tipo: 'MDS', datum: 'SRVN16', sigma: 2, sigmaOrigen: 'publicada (≈2 m, IGN)', prioridad: 3 },
    cop30: { nombre: 'Copernicus GLO-30 (archivo)', tipo: 'MDS', datum: 'EGM2008', sigma: 2, sigmaOrigen: 'publicada (< 2 m relativa)', prioridad: 4 },
    fabdem: { nombre: 'FABDEM (sin árboles ni edificios; uso NO comercial)', tipo: 'MDT', datum: 'EGM2008', sigma: 2, sigmaOrigen: 'supuesta como GLO-30 (FABDEM no publica una cifra única)', prioridad: 5 },
    otro: { nombre: 'Archivo propio', tipo: '?', datum: 'desconocido', sigma: null, sigmaOrigen: 'desconocida', prioridad: 3 },
  };
  const DATUMS = { EGM2008: 'EGM2008 (geoide)', EGM96: 'EGM96 (geoide)', SRVN16: 'SRVN16 (Argentina, GEOIDE-Ar16)', elipsoide: 'altura elipsoidal (WGS84)', desconocido: 'desconocido' };

  // ---- Geoide en Tierra del Fuego (grilla 0,25°, lat −55,25…−52,25, lon −69…−65), muestreada BILINEAL de las grillas de PROJ
  // us_nga_egm08_25.tif y us_nga_egm96_15.tif (NGA, dominio público) por el Agente 3 (15/12/2026). N08 = ondulación EGM2008 (m);
  // d96 = N_EGM96 − N_EGM2008 (m): H_EGM2008 = H_EGM96 + d96. Interpolar la grilla de 0,25° agrega un error de decímetros (σ 0,3 m).
  // Fuera de esta caja no hay grilla embebida: no se transforma (se avisa) y manda el desfase empírico contra la capa base.
  const GEOIDE = {"lat0":-55.25,"lon0":-69.0,"paso":0.25,"nlat":13,"nlon":17,"N08":[[13.92,14.01,14.18,14.18,14.35,14.61,14.87,15.08,14.98,14.82,14.75,14.21,13.45,12.75,12.56,12.38,12.05],[13.9,13.79,13.61,13.34,13.63,14.02,14.3,14.21,13.95,13.9,13.94,13.55,12.94,12.66,12.51,12.22,12.17],[14.4,14.01,13.9,13.3,13.16,13.05,13.11,13.05,12.97,12.96,12.78,12.4,11.85,11.43,11.26,11.17,11.03],[13.65,13.53,13.36,13.02,12.57,12.01,12.0,11.93,11.85,11.58,11.18,10.76,10.35,10.03,9.86,9.83,9.83],[12.86,12.68,12.34,12.25,12.21,11.96,11.97,11.92,11.83,11.49,11.24,11.1,10.88,10.68,10.46,10.2,9.88],[11.88,12.01,12.05,12.09,12.18,12.25,12.29,12.25,12.11,11.99,11.96,11.95,11.9,11.72,11.45,11.11,10.76],[11.81,12.14,12.35,12.52,12.58,12.59,12.53,12.46,12.44,12.44,12.4,12.45,12.49,12.37,12.08,11.83,11.58],[11.82,12.27,12.52,12.73,12.74,12.6,12.54,12.53,12.56,12.55,12.6,12.64,12.67,12.63,12.47,12.3,12.14],[11.26,11.72,12.22,12.48,12.55,12.5,12.45,12.37,12.37,12.41,12.45,12.5,12.56,12.57,12.49,12.47,12.44],[10.9,11.35,11.81,12.03,12.18,12.18,12.1,12.05,12.03,12.1,12.12,12.13,12.21,12.29,12.38,12.45,12.53],[10.64,11.04,11.33,11.55,11.77,11.75,11.76,11.76,11.76,11.75,11.78,11.77,11.89,12.03,12.18,12.36,12.53],[10.47,10.79,11.08,11.23,11.33,11.32,11.26,11.27,11.31,11.38,11.37,11.5,11.63,11.77,11.99,12.26,12.46],[10.34,10.75,10.94,10.91,10.91,10.82,10.81,10.8,10.84,10.92,11.01,11.2,11.39,11.62,11.92,12.2,12.42]],"d96":[[-0.328,-0.272,-0.229,0.067,0.224,0.292,0.29,0.221,0.311,0.316,0.091,0.236,0.557,0.813,0.575,0.387,0.403],[-0.27,-0.182,-0.006,0.32,0.154,-0.072,-0.203,-0.036,0.204,0.166,-0.024,0.191,0.596,0.641,0.495,0.427,0.082],[-0.93,-0.738,-0.845,-0.405,-0.292,-0.118,-0.064,0.074,0.165,0.119,0.205,0.475,0.905,1.154,1.062,0.798,0.527],[-0.732,-0.813,-0.896,-0.754,-0.358,0.257,0.379,0.533,0.604,0.779,1.03,1.285,1.512,1.629,1.533,1.225,0.86],[-0.668,-0.504,-0.263,-0.245,-0.202,0.114,0.202,0.301,0.364,0.578,0.647,0.583,0.599,0.572,0.547,0.513,0.515],[-0.201,-0.105,-0.002,0.033,0.01,-0.002,0.01,0.081,0.213,0.277,0.208,0.109,0.02,0.025,0.09,0.173,0.23],[-0.277,-0.191,-0.099,-0.094,-0.071,-0.054,0.018,0.101,0.166,0.232,0.326,0.301,0.237,0.258,0.377,0.395,0.363],[-0.304,-0.273,-0.173,-0.164,-0.09,0.053,0.104,0.131,0.177,0.303,0.383,0.444,0.444,0.431,0.468,0.464,0.411],[0.018,0.012,-0.127,-0.15,-0.089,0.0,0.051,0.146,0.197,0.241,0.284,0.307,0.277,0.267,0.311,0.275,0.228],[-0.103,-0.143,-0.24,-0.177,-0.143,-0.051,0.078,0.155,0.203,0.148,0.148,0.162,0.128,0.103,0.092,0.102,0.094],[-0.25,-0.269,-0.216,-0.174,-0.208,-0.075,-0.005,0.044,0.072,0.096,0.065,0.108,0.079,0.076,0.099,0.096,0.08],[-0.236,-0.231,-0.254,-0.229,-0.22,-0.149,-0.033,0.026,0.045,0.034,0.104,0.056,0.073,0.135,0.156,0.107,0.094],[-0.209,-0.346,-0.355,-0.247,-0.242,-0.17,-0.148,-0.083,-0.028,-0.008,0.023,-0.003,0.016,0.055,0.039,0.022,0.014]]};
  function geoide(campo, lat, lon) {
    const g = GEOIDE, fy = (lat - g.lat0) / g.paso, fx = (lon - g.lon0) / g.paso;
    if (!(fy >= 0 && fx >= 0 && fy <= g.nlat - 1 && fx <= g.nlon - 1)) return null;
    const j = Math.min(g.nlat - 2, Math.floor(fy)), i = Math.min(g.nlon - 2, Math.floor(fx)), a = fx - i, b = fy - j, M = g[campo];
    return M[j][i] * (1 - a) * (1 - b) + M[j][i + 1] * a * (1 - b) + M[j + 1][i] * (1 - a) * b + M[j + 1][i + 1] * a * b;
  }
  // corrección a sumar para llevar una altura en `datum` a EGM2008 (la referencia de la capa base). ok=false: no hay transformación
  // embebida para ese datum o lugar; no se corrige y queda solo el desfase empírico (que se mide y se muestra).
  function aEGM2008(datum, lat, lon) {
    if (datum === 'EGM2008') return { dz: 0, sigma: 0, ok: true, nota: 'misma referencia que la capa base' };
    if (datum === 'EGM96') { const d = geoide('d96', lat, lon); return d == null ? { dz: 0, sigma: 1, ok: false, nota: 'EGM96 → EGM2008: sin grilla embebida fuera de Tierra del Fuego (diferencia típica < 1 m); se corrige con el desfase medido' } : { dz: d, sigma: 0.3, ok: true, nota: `EGM96 → EGM2008: ${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2).replace('.', ',')} m (grilla NGA embebida)` }; }
    if (datum === 'elipsoide') { const N = geoide('N08', lat, lon); return N == null ? { dz: 0, sigma: 30, ok: false, nota: 'altura elipsoidal: sin grilla del geoide fuera de Tierra del Fuego; se corrige con el desfase medido' } : { dz: -N, sigma: 0.3, ok: true, nota: `elipsoide → EGM2008: −${N.toFixed(2).replace('.', ',')} m (ondulación EGM2008 embebida)` }; }
    if (datum === 'SRVN16') return { dz: 0, sigma: 0.3, ok: false, nota: 'SRVN16 → EGM2008: sin modelo embebido (GEOIDE-Ar16 no se puede bajar al navegador); en Río Grande difieren ~0,3 m. Se corrige con el desfase medido' };
    return { dz: 0, sigma: null, ok: false, nota: 'datum desconocido: se corrige solo con el desfase medido contra la capa base' };
  }

  // ---- Teselas de 256×256 de la capa base (Copernicus HOT + Terrarium) ----
  const MEDIANA = a => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); const m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };
  // desfase de Terrarium contra Copernicus: mediana de (cop − ter) en los píxeles donde están los dos
  function desfase(cop, ter) {
    const d = []; for (let i = 0; i < cop.length; i += 3) if (!isNaN(cop[i]) && !isNaN(ter[i])) d.push(cop[i] - ter[i]);
    return { m: d.length >= 50 ? MEDIANA(d) : NaN, n: d.length };
  }
  // distancia (en píxeles, tope 255) de cada píxel al más cercano con `es(i)` verdadero (chaflán 3-4, dos pasadas)
  function distancia(W, H, es) {
    const D = new Uint16Array(W * H), INF = 65535;
    for (let i = 0; i < W * H; i++) D[i] = es(i) ? 0 : INF;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; let v = D[k]; if (!v) continue;
      if (x > 0) v = Math.min(v, D[k - 1] + 3); if (y > 0) { v = Math.min(v, D[k - W] + 3); if (x > 0) v = Math.min(v, D[k - W - 1] + 4); if (x < W - 1) v = Math.min(v, D[k - W + 1] + 4); } D[k] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const k = y * W + x; let v = D[k]; if (!v) continue;
      if (x < W - 1) v = Math.min(v, D[k + 1] + 3); if (y < H - 1) { v = Math.min(v, D[k + W] + 3); if (x < W - 1) v = Math.min(v, D[k + W + 1] + 4); if (x > 0) v = Math.min(v, D[k + W - 1] + 4); } D[k] = v; }
    const out = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) out[i] = D[i] === INF ? 255 : Math.min(255, Math.round(D[i] / 3)); return out;
  }
  // rellena los NaN por anillos desde el borde del dato (promedio de los vecinos ya conocidos). Devuelve la distancia (px) al dato.
  function rellenar(a, W, H) {
    const dist = distancia(W, H, i => !isNaN(a[i])); let hay = false; for (let i = 0; i < a.length; i++) if (!isNaN(a[i])) { hay = true; break; }
    if (!hay) return { dist, todo: true };
    const orden = []; for (let i = 0; i < a.length; i++) if (isNaN(a[i])) orden.push(i); orden.sort((p, q) => dist[p] - dist[q]);
    for (let pasada = 0; pasada < 3 && orden.some(i => isNaN(a[i])); pasada++) for (const k of orden) { if (!isNaN(a[k])) continue;
      const x = k % W, y = (k / W) | 0; let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const v = a[Y * W + X]; if (!isNaN(v)) { s += v; c++; } }
      if (c) a[k] = s / c; }
    return { dist, todo: false };
  }
  // limpieza de picos: la MISMA cuenta que tenía DEM.load hasta f58a8e5 (no cambiar: la geometría de los proyectos depende de esto)
  function quitarPicos(a) {
    const fix = new Float32Array(a); let nfix = 0;
    for (let yy = 1; yy < 255; yy++) for (let xx = 1; xx < 255; xx++) {
      const nb = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) nb.push(a[(yy + dy) * 256 + xx + dx]);
      nb.sort((p, q) => p - q); const med = (nb[3] + nb[4]) / 2, v = a[yy * 256 + xx];
      if (Math.abs(v - med) > 25 && Math.abs(v - med) > 3 * (nb[6] - nb[1] + 1)) { fix[yy * 256 + xx] = med; nfix++; }
    }
    for (let yy = 0; yy < 256; yy += 255) for (let xx = 0; xx < 256; xx++) { const k = yy * 256 + xx, k2 = (yy ? 254 : 1) * 256 + xx; if (Math.abs(a[k] - fix[k2]) > 60) { fix[k] = fix[k2]; nfix++; } }
    for (let xx = 0; xx < 256; xx += 255) for (let yy = 0; yy < 256; yy++) { const k = yy * 256 + xx, k2 = yy * 256 + (xx ? 254 : 1); if (Math.abs(a[k] - fix[k2]) > 60) { fix[k] = fix[k2]; nfix++; } }
    a.set(fix); return nfix;
  }
  // Códigos de procedencia por píxel (mapa Uint8 de la tesela): 0 Copernicus · 1 Terrarium · 2 interpolado (hueco) · 3 transición
  // Copernicus→Terrarium · 4 sin dato puesto en 0 m (comportamiento de f58a8e5, solo con «Unir fuentes» apagado).
  const SRC = { COP: 0, TER: 1, INTERP: 2, TRANS: 3, CERO: 4 };
  // cop: Float32Array con NaN en los huecos, o null; ter: Float32Array o null (solo se pide si hay huecos).
  // opts.costura = false → exactamente lo de f58a8e5 (Terrarium tal cual en los huecos, el resto en 0 m) + el mapa de procedencia.
  // opts.costura = true → Terrarium alineado al nivel de Copernicus (mediana en los píxeles comunes), transición de opts.transPx
  // píxeles del lado de Copernicus, y lo que sigue sin dato se interpola desde el borde (marcado, con su distancia al dato).
  function procesarTesela(cop, ter, opts) {
    const o = opts || {}, info = { ter: false, desfase: null, desfaseN: 0, huecos: 0, interp: 0, cero: 0, picos: 0, pura: !cop };
    let a = cop ? cop : null, mapa = null, dist = null;
    const huecosCop = a ? a.reduce((c, v) => c + (isNaN(v) ? 1 : 0), 0) : 65536;
    if (huecosCop && ter) {
      info.ter = true; mapa = new Uint8Array(65536);
      if (!o.costura) { if (!a) { a = ter; mapa.fill(SRC.TER); } else for (let i = 0; i < 65536; i++) if (isNaN(a[i])) { a[i] = ter[i]; mapa[i] = SRC.TER; } }
      else {
        const t = new Float32Array(ter);
        if (a) { const df = desfase(a, t); info.desfaseN = df.n; if (fin(df.m)) { info.desfase = df.m; for (let i = 0; i < 65536; i++) t[i] += df.m; } }
        if (!a) { a = t; mapa.fill(SRC.TER); }
        else {
          const dH = distancia(256, 256, i => isNaN(a[i])), T = Math.max(1, o.transPx || 6);
          for (let i = 0; i < 65536; i++) {
            if (isNaN(a[i])) { a[i] = t[i]; mapa[i] = SRC.TER; }
            else if (dH[i] <= T && !isNaN(t[i])) { const w = sstep(dH[i] / (T + 1)); a[i] = a[i] * w + t[i] * (1 - w); mapa[i] = SRC.TRANS; }
          }
        }
      }
    }
    if (!a) { a = new Float32Array(65536).fill(NaN); mapa = new Uint8Array(65536); }
    let quedan = 0; for (let i = 0; i < 65536; i++) if (isNaN(a[i])) quedan++;
    info.huecos = quedan;
    if (quedan) {
      if (!mapa) mapa = new Uint8Array(65536);
      if (o.costura) { const nan = Uint8Array.from(a, v => isNaN(v) ? 1 : 0), r = rellenar(a, 256, 256); dist = r.dist;
        for (let i = 0; i < 65536; i++) if (nan[i]) { if (isNaN(a[i])) { a[i] = 0; mapa[i] = SRC.CERO; info.cero++; } else { mapa[i] = SRC.INTERP; info.interp++; } } }
      else for (let i = 0; i < 65536; i++) if (isNaN(a[i])) { a[i] = 0; mapa[i] = SRC.CERO; info.cero++; }
    }
    info.picos = quitarPicos(a);
    return { a, mapa, dist, info };
  }

  // ---- Capas propias (GeoTIFF importado): ficha, datum, desfase y borde de cobertura ----
  // R: lo que devuelve readGeoTIFF (grid, W, H, sample, resM, toPix). opts: { tipo, datum, alinear, transicionM }
  function prepararCapa(R, opts) {
    const o = opts || {}, F = TIPOS_CAPA[o.tipo] || TIPOS_CAPA.otro, datum = o.datum && DATUMS[o.datum] ? o.datum : F.datum;
    const lat = fin(R.latC) ? R.latC : null, lon = fin(R.lonC) ? R.lonC : null, conv = lat == null ? aEGM2008('desconocido') : aEGM2008(datum, lat, lon);
    const resM = fin(R.resMax) ? R.resMax : R.resM, transM = fin(o.transicionM) ? o.transicionM : 40, transPx = Math.max(1, Math.min(250, Math.round(transM / Math.max(0.05, Math.min(R.resM || 30, resM)))));
    const borde = R.grid ? distancia(R.W, R.H, i => { const x = i % R.W, y = (i / R.W) | 0; return isNaN(R.grid[i]) || x === 0 || y === 0 || x === R.W - 1 || y === R.H - 1; }) : null;
    R.capa = { id: o.tipo || 'otro', nombre: F.nombre, tipo: F.tipo, datum, resM, sigma: F.sigma, sigmaOrigen: F.sigmaOrigen, prioridad: F.prioridad,
      dz: conv.dz, datumOk: conv.ok, datumNota: conv.nota, sigmaDatum: conv.sigma, alinear: o.alinear !== false, desfase: 0, desfaseN: 0, transPx, transM, borde };
    return R.capa;
  }
  // peso de la capa en (lat, lon): 1 adentro, baja a 0 en los últimos transPx píxeles antes del borde o de un hueco
  function pesoCapa(R, lat, lon) {
    const C = R.capa; if (!C || !C.borde) return 1;
    const [fx, fy] = R.toPix(lat, lon), i = Math.round(fx), j = Math.round(fy);
    if (i < 0 || j < 0 || i >= R.W || j >= R.H) return 0;
    return sstep((C.borde[j * R.W + i] - 1) / C.transPx);
  }
  // valor de la capa llevado a la referencia de la base (datum + desfase medido); NaN fuera de cobertura
  function valorCapa(R, lat, lon) { const v = R.sample(lat, lon); if (!fin(v)) return NaN; const C = R.capa; return C ? v + C.dz + (C.alinear ? C.desfase : 0) : v; }
  // desfase empírico: mediana de (base − capa con datum corregido) en una grilla de puntos dentro de la capa
  function medirDesfase(R, base, caja, n) {
    const C = R.capa; if (!C) return null; const N = n || 40, d = [];
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) { const la = caja.s + (caja.n - caja.s) * a / N, lo = caja.w + (caja.e - caja.w) * b / N;
      const v = R.sample(la, lo), bv = base(la, lo); if (fin(v) && fin(bv)) d.push(bv - (v + C.dz)); }
    C.desfaseN = d.length; C.desfase = d.length >= 20 ? MEDIANA(d) : 0; C.desfaseOk = d.length >= 20; return C.desfase;
  }

  // ---- Perfil longitudinal ----
  // Suavizado que conserva rasantes y radio según la resolución: viven en src/core.js (Core.suavRasantes / Core.radioPorResolucion),
  // porque buildRoute los usa sin depender de este módulo. Acá se reexportan para el perfil previo del panel y los tests.
  const CORE = () => (typeof Core !== 'undefined' ? Core : typeof require === 'function' ? require('./core.js') : null);
  function suavRasantes(a, step, closed, hw) { return CORE().suavRasantes(a, step, closed, hw); }
  function radioPorResolucion(resM, step) { return CORE().radioPorResolucion(resM, step); }
  // saltos: |h − mediana(±10 m)| > 3σ. Se registran; no se borran.
  function anomalias(h, step, sigma) {
    const n = h.length, w = Math.max(1, Math.round(10 / step)), out = [];
    for (let i = 0; i < n; i++) { const v = []; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (j !== i) v.push(h[j]);
      const m = MEDIANA(v), s = Array.isArray(sigma) ? sigma[i] : sigma, lim = 3 * (fin(s) ? s : 2); if (fin(m) && Math.abs(h[i] - m) > lim) out.push({ i, d: i * step, dz: h[i] - m }); }
    return out;
  }
  // picos con prominencia ≥ p (como scipy.signal.find_peaks): cantidad de crestas
  function crestas(h, p) {
    const n = h.length; let c = 0;
    for (let i = 1; i < n - 1; i++) { if (!(h[i] > h[i - 1] && h[i] >= h[i + 1])) continue;
      let j = i + 1; while (j < n - 1 && h[j] === h[i]) j++; if (j < n && h[j] > h[i]) continue;
      let mi = h[i], izq = h[i]; for (let k = i - 1; k >= 0; k--) { if (h[k] > h[i]) break; mi = Math.min(mi, h[k]); } izq = mi;
      let md = h[i]; for (let k = i + 1; k < n; k++) { if (h[k] > h[i]) break; md = Math.min(md, h[k]); }
      if (h[i] - Math.max(izq, md) >= p) c++; }
    return c;
  }
  // métricas del informe del Agente 1 (mismas definiciones): así la interfaz, la validación y los documentos hablan igual
  function perfilStats(h, step) {
    const n = h.length; if (n < 12) return null; let mn = Infinity, mx = -Infinity, up = 0, dn = 0, ref = h[0], gMax = 0, gSum = 0, gN = 0;
    for (let i = 0; i < n; i++) { mn = Math.min(mn, h[i]); mx = Math.max(mx, h[i]); if (h[i] - ref >= 1) { up += h[i] - ref; ref = h[i]; } else if (ref - h[i] >= 1) { dn += ref - h[i]; ref = h[i]; } }
    const b = Math.max(1, Math.round(20 / step)); for (let i = b; i < n; i++) { const g = Math.abs(h[i] - h[i - b]) / (b * step) * 100; gMax = Math.max(gMax, g); gSum += g; gN++; }
    return { min: mn, max: mx, subida: up, bajada: dn, pendMax: gMax, pendMedia: gN ? gSum / gN : 0, crestas: crestas(h, 1), hondonadas: crestas(h.map(v => -v), 1) };
  }
  // fracción de la altura de una loma de largo L (coseno elevado) que sobrevive a un suavizado (función f(perfil) → perfil)
  function respuestaLoma(f, L, step) {
    const n = Math.round((L * 6) / step), a = []; for (let i = 0; i < n; i++) { const x = i * step - n * step / 2; a.push(Math.abs(x) < L / 2 ? 0.5 * (1 + Math.cos(2 * Math.PI * x / L)) : 0); }
    return Math.max(...f(a));
  }
  // incertidumbre combinada (1σ, m): capa ⊕ datum ⊕ interpolación (crece con la distancia al dato medido)
  function sigmaTotal({ sigmaCapa, sigmaDatum = 0, distM = 0, resM = 30 }) {
    if (!fin(sigmaCapa)) return null; const si = distM > 0 ? sigmaCapa * Math.hypot(1, distM / resM) - sigmaCapa : 0;
    return Math.hypot(sigmaCapa + si, sigmaDatum || 0);
  }

  const API = { FUENTES, TIPOS_CAPA, DATUMS, SRC, GEOIDE, geoide, aEGM2008, desfase, distancia, rellenar, quitarPicos, procesarTesela,
    prepararCapa, pesoCapa, valorCapa, medirDesfase, suavRasantes, radioPorResolucion, anomalias, crestas, perfilStats, respuestaLoma, sigmaTotal, smoothstep: sstep };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.ALT = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
