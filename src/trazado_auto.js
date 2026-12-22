// M8-B (20/12/2026): trazado automático de un tramo de rally a partir de los kilómetros pedidos, SIN elegir el lugar en el mapa.
// No es otro motor: devuelve un recorrido de puntos libres (`pick.path` con 'f:lat,lon', el mismo formato que usan los puntos
// libres del mapa, el GPS y los proyectos de prueba) y el resto (elevación real, suelo, satélite, preset de la zona) sigue como
// siempre en app.js/core.js. Se cuelga de `Core` como `Core.trazadoAutomatico` (en el navegador) y se exporta con module.exports
// (en node, para los tests).
//
// Forma: rectas y curvas circulares encadenadas (rumbo continuo), radios 40–300 m según el estilo, con un rumbo general que el
// trazado no abandona más de ±110° (así avanza como un tramo y no da vueltas sobre sí mismo). Se rechaza cualquier tramo que pase
// a menos de `SEP_MIN` m de una parte anterior (sin autointersección), que salga de la zona permitida o que toque el Parque Nacional.
// Determinista: misma semilla + mismos parámetros = mismos puntos.
//
// Largo: la longitud pedida es la DISTANCIA DEPORTIVA (largada → llegada). La extensión de largada/llegada de M7-B se agrega por
// fuera del recorrido marcado (m7_zonas.js: «la distancia cronometrada es la del recorrido marcado»), así que el eje se corta en
// exactamente km·1000 m medidos con la misma fórmula que el mapa (haversine, `map.distance` de Leaflet).
'use strict';
(function (G) {
  const R_TIERRA = 6371000; // Leaflet (L.CRS.Earth.R)
  const D2R = Math.PI / 180;
  // Zona de estepa al sur/oeste de Río Grande (Tierra del Fuego), lejos de la costa atlántica y del Parque Nacional. Es la región
  // del preset «Ripio – Río Grande» (app.js PRESETS.list.ripio_rio_grande.zona: s −54,10 n −53,45 w −68,70 e −67,30) recortada:
  // al este se corta en −67,85 para no acercarse al mar (la costa queda hacia −67,7 a la altura de la ciudad) y al sur en −54,05.
  const ZONA_ESTEPA_RG = { nombre: 'Estepa de Río Grande (Tierra del Fuego)', s: -54.05, n: -53.55, w: -68.55, e: -67.85 };
  const CENTRO_ESTEPA_RG = [-53.83, -68.2];
  // Parque Nacional Tierra del Fuego: caja amplia (incluye Lapataia, Lago Roca y el sector norte hasta el Fagnano, con margen).
  // Nunca se traza adentro, ni con el lugar «último usado».
  const PARQUE_NACIONAL = { nombre: 'Parque Nacional Tierra del Fuego', s: -55.1, n: -54.5, w: -68.65, e: -68.0 };
  const LIMITES = { kmMin: 1, kmMax: 60 }; // app.js: MAX_KM = 60 (más largo, el navegador se queda sin memoria)
  const PASO_M = 10;    // separación de los puntos libres (con R = 40 m la cuerda de 10 m se aparta 0,3 m del arco)
  const SEP_MIN = 45;   // distancia mínima entre partes no vecinas del eje (m): ancho 7 m + cunetas + taludes, sin que se toquen
  const VECINO_M = 200; // partes a menos de esto (a lo largo del eje) se consideran vecinas
  const EXT = { pre: 60, post: 45 }; // extensión «actual» de M7-B: también se revisa que no se cruce
  const ESTILOS = {
    mixto: { pRecta: 0.35, recta: [40, 350], R: [40, 300], giro: [15, 100] },
    rapido: { pRecta: 0.45, recta: [80, 500], R: [90, 300], giro: [10, 70] },
    lento: { pRecta: 0.25, recta: [30, 200], R: [40, 150], giro: [20, 120] },
  };

  function mulberry32(a) { a = (a >>> 0) || 1; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const enCaja = (z, la, lo) => la >= z.s && la <= z.n && lo >= z.w && lo <= z.e;
  const enParqueNacional = (la, lo) => enCaja(PARQUE_NACIONAL, la, lo);
  function haversine(a, b) { const f1 = a[0] * D2R, f2 = b[0] * D2R, df = f2 - f1, dl = (b[1] - a[1]) * D2R;
    const h = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2; return 2 * R_TIERRA * Math.asin(Math.min(1, Math.sqrt(h))); }
  function largoLL(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]); return d; }

  // eje en metros (x este, y norte) a partir de elementos recta/arco; null si no se pudo sin acercarse a sí mismo
  function eje(L, est, rnd, rumbo0) {
    const pts = [[0, 0]], celda = SEP_MIN, grid = new Map(), idxD = [0];
    const key = (x, y) => Math.floor(x / celda) + ',' + Math.floor(y / celda);
    const meter = (i) => { const p = pts[i], k = key(p[0], p[1]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); };
    const choca = (x, y, dAqui) => { const cx = Math.floor(x / celda), cy = Math.floor(y / celda);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get((cx + i) + ',' + (cy + j)); if (!a) continue;
        for (const k of a) { if (dAqui - idxD[k] < VECINO_M) continue; if (Math.hypot(pts[k][0] - x, pts[k][1] - y) < SEP_MIN) return true; } } return false; };
    meter(0);
    let x = 0, y = 0, h = rumbo0, d = 0, fallos = 0;
    const uni = (a, b) => a + (b - a) * rnd(), logu = (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * rnd());
    while (d < L - 1e-6) {
      // un elemento: recta o arco; el signo del giro tiende a volver al rumbo general
      let largo, k = 0;
      if (rnd() < est.pRecta) largo = uni(est.recta[0], est.recta[1]);
      else { const R = logu(est.R[0], est.R[1]), giro = uni(est.giro[0], est.giro[1]) * D2R; let dev = h - rumbo0; dev = Math.atan2(Math.sin(dev), Math.cos(dev));
        let s = rnd() < 0.5 ? 1 : -1; if (Math.abs(dev) > 20 * D2R && rnd() < 0.75) s = dev > 0 ? -1 : 1;
        if (Math.abs(dev + s * giro) > 110 * D2R) s = -s; k = s / R; largo = giro * R; }
      largo = Math.min(largo, L - d);
      // se integra cada PASO_M (arco exacto: punto sobre la circunferencia)
      const n = Math.max(1, Math.ceil(largo / PASO_M)), ds = largo / n, nuevos = [];
      let xx = x, yy = y, hh = h, ok = true;
      for (let i = 1; i <= n; i++) {
        if (k) { const h2 = hh + k * ds; xx += (Math.sin(h2) - Math.sin(hh)) / k; yy += (Math.cos(hh) - Math.cos(h2)) / k; hh = h2; }
        else { xx += Math.cos(hh) * ds; yy += Math.sin(hh) * ds; }
        if (choca(xx, yy, d + i * ds)) { ok = false; break; }
        nuevos.push([xx, yy]);
      }
      if (!ok) { if (++fallos > 60) return null; continue; }
      fallos = 0;
      for (let i = 0; i < nuevos.length; i++) { pts.push(nuevos[i]); idxD.push(d + (i + 1) * ds); meter(pts.length - 1); }
      x = xx; y = yy; h = hh; d += largo;
    }
    // extensión de largada/llegada (recta en la tangente): tampoco puede tocar el eje
    const t0 = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]), n1 = pts.length - 1, t1 = Math.atan2(pts[n1][1] - pts[n1 - 1][1], pts[n1][0] - pts[n1 - 1][0]);
    for (let u = PASO_M; u <= EXT.pre; u += PASO_M) { const px = pts[0][0] - Math.cos(t0) * u, py = pts[0][1] - Math.sin(t0) * u; if (minDist(pts, px, py, VECINO_M, 0, idxD) < SEP_MIN) return null; }
    for (let u = PASO_M; u <= EXT.post; u += PASO_M) { const px = pts[n1][0] + Math.cos(t1) * u, py = pts[n1][1] + Math.sin(t1) * u; if (minDist(pts, px, py, VECINO_M, L, idxD) < SEP_MIN) return null; }
    return { pts, rumboFinal: h };
  }
  // distancia mínima de (px,py) a los puntos del eje que están a más de `vec` m (a lo largo) de la posición dRef
  function minDist(pts, px, py, vec, dRef, idxD) { let m = Infinity; for (let i = 0; i < pts.length; i++) { if (Math.abs(idxD[i] - dRef) < vec) continue; const v = Math.hypot(pts[i][0] - px, pts[i][1] - py); if (v < m) m = v; } return m; }

  // metros → lat/lon alrededor del centro (el centro de la caja del eje queda en `centro`)
  function aLatLon(pts, centro) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mLat = R_TIERRA * D2R, mLon = mLat * Math.cos(centro[0] * D2R);
    return pts.map(([x, y]) => [centro[0] + (y - cy) / mLat, centro[1] + (x - cx) / mLon]);
  }
  // corta/estira la última punta para que el largo (haversine) sea exactamente L
  function ajustarLargo(ll, L) {
    const out = [ll[0]]; let d = 0;
    for (let i = 1; i < ll.length; i++) { const s = haversine(ll[i - 1], ll[i]);
      if (d + s >= L - 1e-6) { const t = (L - d) / s; out.push([ll[i - 1][0] + (ll[i][0] - ll[i - 1][0]) * t, ll[i - 1][1] + (ll[i][1] - ll[i - 1][1]) * t]); return out; }
      d += s; out.push(ll[i]); }
    // faltó (la proyección encogió un poco): se prolonga en la última dirección
    const a = ll[ll.length - 2], b = ll[ll.length - 1], s = haversine(a, b) || 1, t = (L - d) / s; out.push([b[0] + (b[0] - a[0]) * t, b[1] + (b[1] - a[1]) * t]); return out;
  }

  function validarKm(km, lim) { const L = Object.assign({}, LIMITES, lim || {}); const v = typeof km === 'string' ? +km.replace(',', '.') : km;
    if (!Number.isFinite(v)) return { ok: false, error: 'Escribí un número de kilómetros.' };
    if (v < L.kmMin) return { ok: false, error: `El mínimo es ${L.kmMin} km.` };
    if (v > L.kmMax) return { ok: false, error: `El máximo es ${L.kmMax} km por tramo.` };
    return { ok: true, km: v }; }

  // { km, semilla, centro:[lat,lon], estilo, zona } → { path, pts, largoM, centro, semilla, rumbo, intentos, zona }
  function trazadoAutomatico(op) {
    op = op || {}; const vk = validarKm(op.km, op.limites); if (!vk.ok) throw new Error(vk.error);
    const L = vk.km * 1000, semilla = Number.isFinite(+op.semilla) ? (+op.semilla >>> 0) : 1, est = ESTILOS[op.estilo] || ESTILOS.mixto;
    let centro = Array.isArray(op.centro) && op.centro.length === 2 && op.centro.every(Number.isFinite) ? op.centro.slice() : null;
    let zona = op.zona === undefined ? null : op.zona;
    if (!centro || enParqueNacional(centro[0], centro[1])) { centro = CENTRO_ESTEPA_RG.slice(); zona = ZONA_ESTEPA_RG; }
    const rnd = mulberry32(semilla * 2654435761 + 12345);
    for (let intento = 1; intento <= 80; intento++) {
      // rumbo general: en la estepa, este–oeste (la zona es más ancha que alta); afuera, cualquiera
      const rumbo = zona === ZONA_ESTEPA_RG ? (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 50 * D2R : rnd() * 2 * Math.PI;
      const E = eje(L, est, rnd, rumbo); if (!E) continue;
      const ll = ajustarLargo(aLatLon(E.pts, centro), L);
      if (ll.some(p => enParqueNacional(p[0], p[1]))) continue;
      if (zona && ll.some(p => !enCaja(zona, p[0], p[1]))) continue;
      return { path: ll.map(p => 'f:' + p[0].toFixed(7) + ',' + p[1].toFixed(7)), pts: ll, km: vk.km, largoM: largoLL(ll), centro, semilla, estilo: ESTILOS[op.estilo] ? op.estilo : 'mixto', rumbo: +(rumbo / D2R).toFixed(1), intentos: intento, zona: zona ? zona.nombre || 'personalizada' : null };
    }
    throw new Error(`No se pudo trazar un tramo de ${vk.km} km en esa zona sin que se cruce consigo mismo. Probá con menos kilómetros o elegí el camino en el mapa.`);
  }

  // M8-B (Lucas 20/12): cambiar la UBICACIÓN de un tramo ya trazado (desde el editor 3D; la pantalla inicial no suma opciones).
  // `anterior` = resultado de trazadoAutomatico (o { km, semilla, estilo }); `centro` = [lat, lon] nuevo (p. ej. un clic en el mapa).
  // Conserva km, semilla y estilo: primero intenta la MISMA forma corrida al nuevo centro (mismo tramo, otro lugar); si ahí se sale
  // de la zona o toca el Parque Nacional, traza de nuevo alrededor del centro. Parque Nacional: error (nunca se ubica ahí).
  // Devuelve lo mismo que trazadoAutomatico + { reubicado: 'misma_forma' | 'retrazado' }.
  function reubicarTrazado(anterior, centro, op) {
    op = op || {}; if (!Array.isArray(centro) || centro.length !== 2 || !centro.every(Number.isFinite)) throw new Error('Ubicación inválida.');
    if (enParqueNacional(centro[0], centro[1])) throw new Error('No se puede ubicar un tramo en el Parque Nacional.');
    const a = anterior || {}, km = a.km != null ? a.km : (a.largoM ? a.largoM / 1000 : op.km), semilla = a.semilla != null ? a.semilla : op.semilla, estilo = a.estilo || op.estilo;
    if (Array.isArray(a.pts) && a.pts.length > 1 && Array.isArray(a.centro)) {
      const c0 = a.centro, k = Math.cos(centro[0] * D2R) ? Math.cos(c0[0] * D2R) / Math.cos(centro[0] * D2R) : 1;
      const ll = a.pts.map(p => [centro[0] + (p[0] - c0[0]), centro[1] + (p[1] - c0[1]) * k]); // mismos metros este/norte
      const zona = op.zona || null;
      if (!ll.some(p => enParqueNacional(p[0], p[1])) && (!zona || ll.every(p => enCaja(zona, p[0], p[1])))) {
        const L = (a.km != null ? a.km : a.largoM / 1000) * 1000, aj = ajustarLargo(ll, L);
        return { path: aj.map(p => 'f:' + p[0].toFixed(7) + ',' + p[1].toFixed(7)), pts: aj, km: L / 1000, largoM: largoLL(aj), centro: centro.slice(), semilla: a.semilla, estilo: a.estilo || 'mixto', rumbo: a.rumbo, intentos: 0, zona: zona ? zona.nombre || 'personalizada' : null, reubicado: 'misma_forma' };
      }
    }
    const r = trazadoAutomatico({ km, semilla, estilo, centro, zona: op.zona || null, limites: op.limites });
    return Object.assign(r, { reubicado: 'retrazado' });
  }

  const API = { trazadoAutomatico, reubicarTrazado, validarKm, enParqueNacional, largoLL, haversine, mulberry32, ZONA_ESTEPA_RG, CENTRO_ESTEPA_RG, PARQUE_NACIONAL, LIMITES, ESTILOS, PASO_M, SEP_MIN, EXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else { G.TRAZADO_AUTO = API; const C = G.Core || (typeof Core !== 'undefined' ? Core : null); if (C) { C.trazadoAutomatico = trazadoAutomatico; C.reubicarTrazado = reubicarTrazado; } }
})(typeof globalThis !== 'undefined' ? globalThis : this);
