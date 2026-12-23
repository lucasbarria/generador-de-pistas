// ---------- M7-B · ZONAS DE LARGADA Y LLEGADA (prototipo M7-A; integrado por M7-B, 16/12/2026) ----------
// Módulo puro (sin DOM). build.py lo incluye (G.M7ZONAS) y app.js lo usa en rebuildGen (eje extendido, res.zone, altura de la
// extensión), fetchBase (zona de datos), la migración de ediciones y la sección «Extensión de largada y llegada» de la UI.
// Preset «actual» (por defecto) = la salida de siempre byte a byte: 60 m / 45 m con la prolongación RECTA de antes.
//
// Separa cuatro cosas que hoy están mezcladas en `res.zone`:
//   1. geometría física adicional (metros de camino antes de la largada y después de la llegada: pre / post),
//   2. posición real de la largada (s = 0 en coordenadas DEPORTIVAS),
//   3. posición real de la llegada lanzada (s = L),
//   4. distancia cronometrada L = largo del recorrido original. No depende de pre ni de post.
// Coordenada deportiva s = d − pre (d = distancia a lo largo del camino generado, `res.dist`). Las ediciones del usuario guardadas en d
// se corren con `migrarEdiciones` cuando cambia pre, para que no se muevan de lugar.
//
// Distancias de carteles: Reglamento Deportivo WRC 2026 y Reglamento de Rallies Regionales FIA 2026, Apéndice I, y art. 44.3/48/49
// (ver docs/m7/INVESTIGACION_FIA.md). Lo que no sale de ahí está marcado como «propio» (decisión de diseño, no reglamento).
(function (G) {
  // Presets de extensión (metros TOTALES antes de la largada / después de la llegada).
  //  actual: lo de hoy (app.js). corta/media/larga: propuestos por M7-A. media = +100 m / +100 m (valor inicial de la misión §3).
  //  larga: entra la distribución FIA completa con CH a 50 m, STOP a 200 m (art. 49.1) y cartel beige a 25 m, con margen.
  const PRESETS = { actual: { pre: 60, post: 45 }, corta: { pre: 110, post: 95 }, media: { pre: 160, post: 145 }, larga: { pre: 260, post: 295 } };
  const LIM = { min: 0, max: 1000 };
  // Reglamento (FIA, Apéndice I; idéntico en Rally Argentino 2026, Anexo I):
  const FIA = {
    avisoCH: 25,            // amarillo (reloj) → rojo (reloj): «25 m min»
    chLargada: [50, 200],   // rojo (reloj) → rojo (bandera): «50–200 m»
    finZona: 25,            // último rojo → beige (3 franjas): 25 m
    avisoLlegada: 100,      // amarillo (bandera a cuadros) → rojo (bandera a cuadros): 100 m
    stop: [200, 300],       // llegada lanzada → STOP: art. 49.1 «al menos 200 m»; la tabla del Apéndice I WRC 2026 dice 100–300 m
  };
  const MARGEN = { antes: 20, despues: 20 }; // propio: lugar para el auto antes del primer cartel y para estacionar después del beige
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const num = (x, d) => (Number.isFinite(+x) ? +x : d);

  // opciones → { pre, post } (metros, enteros a 0,1 m). preset desconocido = 'actual'.
  function extension(o) {
    o = o || {}; const p = PRESETS[o.preset] || (o.preset === 'personalizada' ? null : PRESETS.actual);
    const pre = p ? p.pre : num(o.pre, PRESETS.actual.pre), post = p ? p.post : num(o.post, PRESETS.actual.post);
    return { pre: Math.round(clamp(pre, LIM.min, LIM.max) * 10) / 10, post: Math.round(clamp(post, LIM.min, LIM.max) * 10) / 10 };
  }

  // Distribución de carteles y puntos de control en coordenadas DEPORTIVAS (s = 0 largada, s = L llegada lanzada).
  // modo 'fia': distancias del Apéndice I; si no entran en la geometría, se acortan y se avisa (no se presenta como reglamentario).
  // modo 'regional': mismas posiciones relativas pero acepta distancias cortas sin aviso de error (es una elección del usuario).
  function distribucion(L, ext, o) {
    o = o || {}; const modo = o.modo === 'regional' ? 'regional' : 'fia', avisos = [];
    const pre = ext.pre, post = ext.post;
    let dCH = clamp(num(o.dCH, FIA.chLargada[0]), 0, 1000), dStop = clamp(num(o.dStop, FIA.stop[0]), 0, 1000);
    const dAvisoCH = clamp(num(o.dAvisoCH, FIA.avisoCH), 0, 1000), dAvisoLleg = clamp(num(o.dAvisoLlegada, FIA.avisoLlegada), 0, 1000);
    // lo que entra en la geometría (el primer cartel queda MARGEN.antes después del comienzo del camino)
    const maxAntes = Math.max(0, pre - MARGEN.antes), maxDespues = Math.max(0, post - MARGEN.despues);
    if (dCH + dAvisoCH > maxAntes) { const k = maxAntes / Math.max(1e-9, dCH + dAvisoCH); dCH *= k; avisos.push({ cod: 'pre_corta', txt: `La zona previa (${pre} m) no alcanza: control horario a ${dCH.toFixed(0)} m de la largada.` }); }
    let fz = FIA.finZona;
    if (dStop + fz > maxDespues) { const k = maxDespues / Math.max(1e-9, dStop + fz); dStop *= k; fz *= k; avisos.push({ cod: 'post_corta', txt: `La zona posterior (${post} m) no alcanza: STOP a ${dStop.toFixed(0)} m de la llegada.` }); }
    if (modo === 'fia') {
      if (dCH < FIA.chLargada[0] || dCH > FIA.chLargada[1]) avisos.push({ cod: 'ch_fuera', reglamentario: false, txt: `Control horario a ${dCH.toFixed(0)} m de la largada: el Apéndice I FIA pide 50–200 m.` });
      if (dAvisoCH < FIA.avisoCH) avisos.push({ cod: 'aviso_ch', reglamentario: false, txt: `Aviso amarillo a ${dAvisoCH.toFixed(0)} m del control: el Apéndice I pide 25 m como mínimo.` });
      if (dStop < FIA.stop[0]) avisos.push({ cod: 'stop_corto', reglamentario: false, txt: `STOP a ${dStop.toFixed(0)} m de la llegada lanzada: el art. 49.1 pide al menos 200 m.` });
      if (L < dAvisoLleg) avisos.push({ cod: 'tramo_corto', reglamentario: false, txt: `Tramo de ${L.toFixed(0)} m: no entra el aviso de llegada a ${dAvisoLleg} m.` });
    }
    const P = [
      { id: 'aviso_ch', tipo: 'amarillo_reloj', s: -(dCH + dAvisoCH) },
      { id: 'ch', tipo: 'rojo_reloj', s: -dCH },
      { id: 'largada', tipo: 'rojo_bandera', s: 0 },
      { id: 'fin_zona_largada', tipo: 'beige', s: Math.min(FIA.finZona, L) },
      { id: 'aviso_llegada', tipo: 'amarillo_cuadros', s: Math.max(0, L - dAvisoLleg) },
      { id: 'llegada', tipo: 'rojo_cuadros', s: L },
      { id: 'stop', tipo: 'rojo_stop', s: L + dStop },
      { id: 'fin_zona_llegada', tipo: 'beige', s: L + dStop + fz },
    ];
    const reglamentario = modo === 'fia' && !avisos.some(a => a.reglamentario === false || a.cod === 'pre_corta' || a.cod === 'post_corta');
    return { modo, L, pre, post, puntos: P, avisos, reglamentario };
  }

  // Coordenadas: d (camino generado, 0 = comienzo de la zona previa) ↔ s (deportiva, 0 = largada).
  const aDeportiva = (d, ext) => d - ext.pre, aCamino = (s, ext) => s + ext.pre;

  // Zona compatible con `res.zone` de hoy (pres/start/finish/stop en d) + la distancia cronometrada.
  function zona(L, ext, o) {
    const D = distribucion(L, ext, o), at = id => aCamino(D.puntos.find(p => p.id === id).s, ext);
    return { pres: at('ch'), start: ext.pre, finish: ext.pre + L, stop: at('stop'), distanciaCronometrada: L, distribucion: D };
  }

  // Ediciones del proyecto guardadas en d (S.edits: d, d0, d1): al cambiar pre se corren lo mismo para quedar en el mismo lugar del
  // recorrido deportivo. Devuelve copias; no toca las que no tienen d.
  const claves = e => e && e.kind === 'serr' ? ['d0', 'd1', 'curva', 'b0', 'b1'] : ['d', 'd0', 'd1']; // UX M4: el serrucho guarda además dónde estaba el automático
  function migrarEdiciones(edits, preViejo, preNuevo) {
    const dd = preNuevo - preViejo; if (!dd) return (edits || []).map(e => ({ ...e }));
    return (edits || []).map(e => { const c = { ...e }; for (const k of claves(c)) if (Number.isFinite(c[k])) c[k] = c[k] + dd; return c; });
  }

  // ---------- geometría: prolongar el eje sin quiebre ----------
  // Hoy (app.js) la prolongación es una RECTA en la dirección de la cuerda punta → punto a 15 m: si el tramo arranca en curva, hay un
  // quiebre de rumbo en la unión. Acá se sigue la tangente LOCAL del extremo y la curvatura del extremo se apaga de a poco
  // (θ(u) = θ0 + κ0·τ·(1 − e^(−u/τ)), τ = 20 m, |κ0| ≤ 1/80 m⁻¹, giro total ≤ 25°): rumbo continuo y curvatura continua en la unión.
  // Propio (no reglamento): τ, el tope de κ y el giro máximo.
  const TAU = 20, KMAX = 1 / 80, GIRO_MAX = 25 * Math.PI / 180;
  function largo(pts) { let a = 0; for (let i = 1; i < pts.length; i++) a += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return a; }
  // punto a distancia d desde pts[0] (interpolado)
  function puntoA(pts, d) { let acc = 0; for (let i = 1; i < pts.length; i++) { const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (acc + L >= d && L > 0) { const t = (d - acc) / L; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; } acc += L; }
    return pts[pts.length - 1].slice(); }
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const dAng = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  // rumbo y curvatura del extremo pts[0] mirando HACIA AFUERA (alejándose del recorrido)
  function extremo(pts) {
    const Lt = largo(pts), h = Math.min(5, Lt / 4), p0 = pts[0], p1 = puntoA(pts, h), p2 = puntoA(pts, Math.min(Lt, 3 * h));
    const th = ang(p1, p0), th2 = ang(p2, p1), k = h > 0 ? dAng(th - th2) / (2 * h) : 0; // κ: cambio de rumbo por metro (hacia afuera)
    return { p0, th, k: clamp(k, -KMAX, KMAX) };
  }
  function prolongar(E, largoM, paso) {
    const out = []; if (!(largoM > 0)) return out;
    const giro = u => { const g = E.k * TAU * (1 - Math.exp(-u / TAU)); return clamp(g, -GIRO_MAX, GIRO_MAX); };
    let x = E.p0[0], y = E.p0[1], u = 0; const sub = 0.5;
    let sig = paso;
    while (u < largoM - 1e-9) { const du = Math.min(sub, largoM - u), th = E.th + giro(u + du / 2); x += Math.cos(th) * du; y += Math.sin(th) * du; u += du;
      if (u >= sig - 1e-9 || u >= largoM - 1e-9) { out.push([x, y]); sig += paso; } }
    return out;
  }
  // eje extendido: [...antes (de lejos a cerca), ...pts, ...después]. pts no se toca (la distancia deportiva queda igual).
  function extenderEje(pts, ext, o) {
    o = o || {}; const paso = o.paso || 5;
    if (!pts || pts.length < 2) return { pts: (pts || []).slice(), pre: 0, post: 0 };
    const a = prolongar(extremo(pts), ext.pre, paso).reverse(), rp = pts.slice().reverse(), b = prolongar(extremo(rp), ext.post, paso);
    return { pts: [...a, ...pts, ...b], pre: ext.pre, post: ext.post, nAntes: a.length, nDespues: b.length };
  }
  // la prolongación de hoy (app.js rebuildGen → extend): recta en la dirección de la cuerda a 15 m, cada 5 m. Para comparar en tests.
  function extenderEjeActual(pts, ext) {
    const dirAt = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(p[0] - q[0]) / L, (p[1] - q[1]) / L]; };
    const far = (arr, d) => { let acc = 0; for (let i = 1; i < arr.length; i++) { acc += Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]); if (acc >= d) return arr[i]; } return arr[arr.length - 1]; };
    const a0 = pts[0], da = dirAt(a0, far(pts, 15)), rp = pts.slice().reverse(), b0 = rp[0], db = dirAt(b0, far(rp, 15)), pre = [], post = [];
    for (let s = ext.pre; s > 0; s -= 5) pre.push([a0[0] + da[0] * s, a0[1] + da[1] * s]);
    for (let s = 5; s <= ext.post; s += 5) post.push([b0[0] + db[0] * s, b0[1] + db[1] * s]);
    return { pts: [...pre, ...pts, ...post], pre: ext.pre, post: ext.post, nAntes: pre.length, nDespues: post.length };
  }

  // ---------- integración (M7-B) ----------
  // Eje que usa rebuildGen: «actual» = la recta de siempre (mismos puntos, misma malla, mismo KN5); el resto, la prolongación con
  // rumbo y curvatura continuos. preset: el elegido en la UI (una «personalizada» de 60/45 usa la prolongación nueva).
  function ejeRuta(pts, ext, preset) {
    const E = preset === 'actual' || preset == null ? extenderEjeActual(pts, ext) : extenderEje(pts, ext);
    return { ...E, metodo: preset === 'actual' || preset == null ? 'recta' : 'curva', nOrig: (pts || []).length };
  }

  // res.zone para app.js. pres/start/finish/stop en d (camino generado): start = pre, finish = total − post (igual que siempre:
  // ZPRE y res.total − ZPOST). pres/stop = 30 m antes/después (la señalización visual de hoy, rallyProps; la ubicación FIA de los
  // carteles es de M7-C y está en `puntos`, en d, y en `distribucion`, en coordenada deportiva). distanciaCronometrada = L.
  // cerco0/cerco1 (solo con la prolongación nueva): los alambrados siguen por la extensión; se cortan los mismos 25 m del comienzo
  // y 10 m del final que con «actual» (pres − 5 y stop + 5).
  function zonaRes(total, ext, o) {
    o = o || {}; const start = ext.pre, finish = total - ext.post, L = finish - start, D = distribucion(L, ext, o), puntos = {};
    for (const p of D.puntos) puntos[p.id] = aCamino(p.s, ext);
    const z = { pres: start - 30, start, finish, stop: total - ext.post + 30, distanciaCronometrada: L, pre: ext.pre, post: ext.post, distribucion: D, puntos };
    if (o.metodo === 'curva') { z.cerco0 = 25; z.cerco1 = total - 10; }
    return z;
  }
  // la misma zona vista desde el layout «vuelta» (recorrido al revés, total T): la largada es la llegada de la ida y la extensión
  // previa es la posterior de la ida. La distancia cronometrada no cambia.
  function zonaVuelta(z, T) {
    if (!z) return z; const ext = { pre: T - z.finish, post: z.start }, D = z.distribucion ? distribucion(z.distanciaCronometrada, ext, { modo: z.distribucion.modo }) : null;
    const v = { ...z, start: T - z.finish, finish: T - z.start, pres: T - z.stop, stop: T - z.pres, pre: ext.pre, post: ext.post };
    if (D) { v.distribucion = D; v.puntos = {}; for (const p of D.puntos) v.puntos[p.id] = aCamino(p.s, ext); }
    if (z.cerco0 != null) { v.cerco0 = T - z.cerco1; v.cerco1 = T - z.cerco0; }
    return v;
  }

  // Altura de la extensión cuando el camino tiene altura propia (GPS, roadH): el modelo de elevación + la diferencia GPS − modelo en
  // la unión, que se apaga con una curva suave (smoothstep) en FUNDIDO m. Así no hay escalón en la unión y, lejos, la extensión
  // apoya en el terreno (sigue su pendiente). Sin roadH devuelve roadH tal cual (null): la extensión ya sale del mismo modelo que el
  // resto del camino. Devuelve una función roadH(x, y) → altura | null.
  const FUNDIDO = 80; // propio: largo del empalme GPS → modelo
  function alturaExtension(E, roadH, height) {
    if (!roadH || !E || E.metodo !== 'curva') return roadH;
    const P = E.pts, i0 = E.nAntes, i1 = E.nAntes + E.nOrig - 1; if (!(E.nOrig >= 2)) return roadH;
    const lado = (iJ, iFuera, n) => { if (!n) return null; const J = P[iJ], Q = P[iFuera], tl = Math.hypot(Q[0] - J[0], Q[1] - J[1]) || 1;
      const hJ = roadH(J[0], J[1]), h0 = height(J[0], J[1]), delta = (hJ != null ? hJ : h0) - h0;
      // muestras de la extensión desde la unión hacia afuera con su distancia u (a lo largo)
      const S = [J]; const step = iFuera > iJ ? 1 : -1; for (let k = 1; k <= n; k++) S.push(P[iJ + step * k]);
      const U = [0]; for (let k = 1; k < S.length; k++) U.push(U[k - 1] + Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1]));
      return { J, t: [(Q[0] - J[0]) / tl, (Q[1] - J[1]) / tl], delta, S, U }; };
    const A = lado(i0, i0 - 1, E.nAntes), B = lado(i1, i1 + 1, E.nDespues);
    // u y distancia lateral de (x, y) contra la poligonal de la extensión (proyección al segmento más cercano)
    const proy = (Z, x, y) => { let bu = 0, be = Infinity; for (let k = 1; k < Z.S.length; k++) { const a = Z.S[k - 1], b = Z.S[k], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L2)), e = Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (e < be) { be = e; bu = Z.U[k - 1] + t * Math.sqrt(L2); } } return { u: bu, e: be }; };
    const w = u => { const t = Math.max(0, Math.min(1, u / FUNDIDO)); return 1 - t * t * (3 - 2 * t); };
    return (x, y) => {
      for (const Z of [A, B]) { if (!Z) continue; const dx = x - Z.J[0], dy = y - Z.J[1];
        if (dx * Z.t[0] + dy * Z.t[1] <= 0) continue; // del lado del recorrido: la altura de siempre
        const q = proy(Z, x, y); if (q.e > 12) continue; // lejos del eje de la extensión (no es el camino)
        return height(x, y) + Z.delta * w(q.u); }
      return roadH(x, y);
    };
  }

  // La extensión no debe pisar el propio recorrido (tramo que termina cerca de donde empieza, horquilla al final): devuelve los
  // puntos de la extensión que pasan a menos de dMin m del recorrido (sin contar los primeros dMin + 20 m desde la unión).
  function choques(E, dMin) {
    dMin = dMin || 15; const P = E.pts, i0 = E.nAntes, i1 = E.nAntes + E.nOrig - 1, out = [];
    const orig = P.slice(i0, i1 + 1);
    const dSeg = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2)); return Math.hypot(a[0] + vx * t - p[0], a[1] + vy * t - p[1]); };
    const cumO = [0]; for (let k = 1; k < orig.length; k++) cumO.push(cumO[k - 1] + Math.hypot(orig[k][0] - orig[k - 1][0], orig[k][1] - orig[k - 1][1]));
    const revisar = (idx, junta, lado) => { let u = 0, prev = P[junta];
      for (const i of idx) { u += Math.hypot(P[i][0] - prev[0], P[i][1] - prev[1]); prev = P[i]; if (u < dMin + 20) continue;
        for (let k = 1; k < orig.length; k++) { const dj = lado === 'antes' ? cumO[k] : cumO[orig.length - 1] - cumO[k - 1]; if (dj < u + dMin + 20) continue; // vecinos de la unión: no cuentan
          if (dSeg(P[i], orig[k - 1], orig[k]) < dMin) { out.push({ lado, u: Math.round(u), d: Math.round(cumO[k]) }); break; } } } };
    revisar(Array.from({ length: E.nAntes }, (_, k) => i0 - 1 - k), i0, 'antes');
    revisar(Array.from({ length: E.nDespues }, (_, k) => i1 + 1 + k), i1, 'despues');
    return out;
  }

  // Ediciones del proyecto guardadas en d: todas las claves de posición (d, d0, d1 y los puntos de los perfiles) se corren dd metros.
  // Modifica EN EL LUGAR (el editor guarda referencias a las ediciones) y devuelve cuántas cambió.
  function correrEdiciones(edits, dd) {
    let n = 0; if (!dd || !Array.isArray(edits)) return 0;
    for (const e of edits) { if (!e || typeof e !== 'object') continue; let t = false;
      for (const k of claves(e)) if (Number.isFinite(e[k])) { e[k] = +(e[k] + dd).toFixed(3); t = true; }
      if (Array.isArray(e.pts)) for (const p of e.pts) if (p && Number.isFinite(p.d)) { p.d = +(p.d + dd).toFixed(3); t = true; }
      if (t) n++; }
    return n;
  }
  // Huellones (S.huellones, src/huellones.js): sectores del barro y ajustes de los automáticos con ubicación (d0/d1). Copia.
  function migrarHuellones(h, dd) {
    if (!h || !dd) return h; const c = JSON.parse(JSON.stringify(h));
    if (c.barro && Array.isArray(c.barro.sect)) for (const s of c.barro.sect) for (const k of ['d0', 'd1']) if (Number.isFinite(s[k])) s[k] = +(s[k] + dd).toFixed(3);
    if (c.ovr && typeof c.ovr === 'object') for (const o of Object.values(c.ovr)) if (o) for (const k of ['d0', 'd1']) if (Number.isFinite(o[k])) o[k] = +(o[k] + dd).toFixed(3);
    return c;
  }

  const API = { PRESETS, FIA, MARGEN, FUNDIDO, extension, distribucion, zona, zonaRes, zonaVuelta, aDeportiva, aCamino, migrarEdiciones, correrEdiciones, migrarHuellones, extenderEje, extenderEjeActual, ejeRuta, alturaExtension, choques, largo };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7ZONAS = API;
})(typeof window !== 'undefined' ? window : globalThis);
