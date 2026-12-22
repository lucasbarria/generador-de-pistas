// ---------- M7-D · CRONÓMETROS (relojes de largada, llegada, STOP, control horario y parciales) ----------
// Módulo puro (sin DOM salvo `dibujarEstatico`, que recibe un contexto 2D). build.py lo incluye (G.M7CRONO). Lo usan:
//   - el bloque «M7-D» al final de src/editor3d.js (panel, botones, mouse en el visor, vista desde el auto, comprobación);
//   - app.js en dos puntos: rebuildGen (mallas de los relojes) y el ZIP (extension/m7_crono.lua + sección del ext_config).
// Apagado (por defecto) no genera nada: mismas mallas, mismo KN5, mismo ext_config, mismo ZIP que antes.
//
// Coordenadas: el generador usa (x, y, z = altura); AC usa (X, Y, Z) = (x, z, −y) (igual que charcos.lua y los AC_* de routeEmpties).
// Posición de cada reloj en coordenada DEPORTIVA relativa a su punto de referencia (largada, llegada, stop, ch): s metros hacia adelante,
// `lado` izquierda/derecha, `lat` metros desde el BORDE de la calzada hasta el centro del panel, `h` altura del borde inferior del panel
// sobre el piso, `yaw` grados que la cara gira desde «mirando al auto que llega» hacia el centro del camino, `escala` del panel.
// Todo lo que no sale de un reglamento (tamaños, distancias recomendadas, criterio de legibilidad, ojo del piloto) es PROPIO.
(function (G) {
  const D2R = Math.PI / 180;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const num = (x, d) => (Number.isFinite(+x) && x !== '' && x !== null ? +x : d);
  const r3 = x => Math.round(x * 1000) / 1000;

  // Panel (propio): 1,2 × 0,6 m, caja de 8 cm, textura 512 × 256 (426,7 px/m). Alturas de cifra = alto de un dígito en la cara.
  const PANEL = { w: 1.2, h: 0.6, prof: 0.08, texW: 512, texH: 256 };
  // Contenido por tipo (propio, inspirado en el Apéndice VII WRC: hora oficial + cuenta regresiva + luces rojo/amarillo/verde).
  // filas: y = centro de la fila desde arriba (m), dig = alto del dígito (m), w = ancho disponible (m). `principal` = lo que el piloto
  // tiene que leer (es lo que se mide en la comprobación de legibilidad).
  const TIPOS = {
    largada: { nombre: 'Largada', ref: 'largada', principal: 'cuenta', filas: [{ campo: 'hora', y: 0.105, dig: 0.10, x: 0.04, w: 0.86 }, { campo: 'cuenta', y: 0.37, dig: 0.28, x: 0.04, w: 0.86 }, { campo: 'etiqueta', y: 0.565, dig: 0.035, x: 0.04, w: 0.86 }],
      luces: { x: 1.06, ys: [0.12, 0.29, 0.46], r: 0.07 } },
    llegada: { nombre: 'Llegada', ref: 'llegada', principal: 'tiempo', filas: [{ campo: 'titulo', y: 0.095, dig: 0.07, x: 0.04, w: 1.12 }, { campo: 'tiempo', y: 0.33, dig: 0.19, x: 0.04, w: 1.12 }, { campo: 'etiqueta', y: 0.55, dig: 0.04, x: 0.04, w: 1.12 }] },
    stop: { nombre: 'STOP', ref: 'stop', principal: 'tiempo', filas: [{ campo: 'titulo', y: 0.095, dig: 0.07, x: 0.04, w: 1.12 }, { campo: 'tiempo', y: 0.33, dig: 0.19, x: 0.04, w: 1.12 }, { campo: 'etiqueta', y: 0.55, dig: 0.04, x: 0.04, w: 1.12 }] },
    ch: { nombre: 'Control horario', ref: 'ch', principal: 'hora', filas: [{ campo: 'titulo', y: 0.095, dig: 0.07, x: 0.04, w: 1.12 }, { campo: 'hora', y: 0.33, dig: 0.15, x: 0.04, w: 1.12 }, { campo: 'etiqueta', y: 0.55, dig: 0.04, x: 0.04, w: 1.12 }] },
    split: { nombre: 'Parcial', ref: 'largada', principal: 'tiempo', filas: [{ campo: 'titulo', y: 0.095, dig: 0.07, x: 0.04, w: 1.12 }, { campo: 'tiempo', y: 0.33, dig: 0.19, x: 0.04, w: 1.12 }, { campo: 'etiqueta', y: 0.55, dig: 0.04, x: 0.04, w: 1.12 }] },
  };
  const TITULO = { llegada: 'LLEGADA', stop: 'STOP', ch: 'CONTROL HORARIO', split: 'PARCIAL' };
  // Posición recomendada (propia, a validar en la PC; ARQUITECTURA_CRONOMETRAJE §5): a la izquierda (lado del piloto con volante a la
  // izquierda), centro del panel a `lat` del borde (borde del panel ≈ 1 m), cara girada hacia el ojo del piloto en su posición principal.
  const RECOM = {
    largada: { s: 6, lado: 'izq', lat: 1.6, h: 1.2, escala: 1 },
    llegada: { s: 6, lado: 'izq', lat: 1.8, h: 1.4, escala: 1.5 },
    stop: { s: 7, lado: 'izq', lat: 1.6, h: 1.2, escala: 1 },
    ch: { s: 7, lado: 'izq', lat: 1.6, h: 1.2, escala: 1 },
    split: { s: null, lado: 'izq', lat: 1.8, h: 1.4, escala: 1.5 },
  };
  const LIM = { s: [-400, 400], lat: [0, 30], h: [0.3, 5], yaw: [-90, 90], escala: [0.5, 3], dAuto: [2, 200] };
  const MARGEN_BORDE = 0.3; // propio: el borde del panel nunca a menos de 30 cm de la calzada (no invade la trayectoria)
  const MAX_RELOJES = 8;
  // Ojo del piloto (propio, ajustable): 1,1 m sobre el piso, 0,4 m a la izquierda del centro del auto, 1,5 m detrás del frente;
  // largo del auto ≈ 4 m (el centro de AC_START_0 está 2 m detrás del frente). Alturas para la comprobación: auto bajo, sedán, camioneta.
  const OJO = { h: 1.1, lat: 0.4, atras: 1.5, medioLargo: 2.0, alturas: [1.0, 1.1, 1.25] };
  // Criterio de legibilidad (propio): dígito ≥ 15 px en un monitor de 1080 px de alto con el FOV vertical del usuario (60° por defecto:
  // 1 px ≈ 0,97 mrad); dentro de ±35° del frente y a menos de 20° hacia arriba; la cara a menos de 60° de la línea de visión.
  const CRIT = { px: 15, pantallaPx: 1080, conoH: 35, conoV: 20, cara: 60 };

  const DEF = { v: 1, on: false, modo: 'real', inicio: 'reglamentario', cuenta: 30, sonido: true, registro: true, diag: false, voladizo: 0.8, fov: 60, ojoH: OJO.h, relojes: null };
  const MODOS = { estatico: 'Display estático (textura fija, sin script)', simulado: 'Cuenta regresiva simulada (demostración, no mide tiempos)', real: 'Conectado al tiempo real del auto (cruce de línea con tiempo de física) + registro' };

  // ---------- configuración ----------
  const sanId = s => String(s || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24) || 'reloj';
  function normReloj(r) {
    r = r && typeof r === 'object' ? r : {}; const tipo = TIPOS[r.tipo] ? r.tipo : 'largada', R = RECOM[tipo];
    return { id: sanId(r.id || tipo), tipo, s: clamp(num(r.s, R.s == null ? 0 : R.s), LIM.s[0], LIM.s[1]), lado: r.lado === 'der' ? 'der' : 'izq', lat: clamp(num(r.lat, R.lat), LIM.lat[0], LIM.lat[1]),
      h: clamp(num(r.h, R.h), LIM.h[0], LIM.h[1]), yaw: clamp(num(r.yaw, 15), LIM.yaw[0], LIM.yaw[1]), escala: clamp(num(r.escala, R.escala), LIM.escala[0], LIM.escala[1]), auto: r.auto !== false };
  }
  // cfg del proyecto (objeto o texto JSON) → cfg completa. Valores fuera de rango se acotan; lo desconocido se ignora.
  function normalizar(c) {
    if (typeof c === 'string') { try { c = c.trim() ? JSON.parse(c) : {}; } catch (e) { c = {}; } }
    c = c && typeof c === 'object' ? c : {};
    const o = { ...DEF, on: c.on === true, modo: MODOS[c.modo] ? c.modo : DEF.modo, inicio: c.inicio === 'linea' ? 'linea' : 'reglamentario', cuenta: Math.round(clamp(num(c.cuenta, 30), 5, 60)),
      sonido: c.sonido !== false, registro: c.registro !== false, diag: c.diag === true, voladizo: clamp(num(c.voladizo, DEF.voladizo), 0, 2), fov: clamp(num(c.fov, DEF.fov), 30, 100), ojoH: clamp(num(c.ojoH, OJO.h), 0.8, 2) };
    if (Array.isArray(c.relojes)) { const ids = new Set(); o.relojes = [];
      for (const r of c.relojes.slice(0, MAX_RELOJES)) { const n = normReloj(r); let id = n.id, k = 2; while (ids.has(id)) id = n.id + '_' + k++; n.id = id; ids.add(id); o.relojes.push(n); } }
    return o;
  }
  const serializar = c => JSON.stringify(normalizar(c));

  // ---------- geometría del camino ----------
  // estación como routeEmpties (la de AC_AB_*: la de 2 m anterior, sin interpolar) → las líneas del script coinciden con las nativas
  function estacion(r, d) { const n = r.n; d = clamp(d, 0, r.total); let i = Math.min(n - 1, Math.round(d / 2)); while (i > 0 && r.dist[i] > d) i--; while (i < n - 1 && r.dist[i + 1] <= d) i++; return i; }
  // marco interpolado a la distancia d (como edAt de editor3d.js): centro, tangente T, normal izquierda N, medio ancho, altura del centro
  function marco(r, d) {
    d = clamp(d, 0, r.total); const i = estacion(r, d), j = Math.min(r.n - 1, i + 1), L = r.dist[j] - r.dist[i], t = L > 0 ? clamp((d - r.dist[i]) / L, 0, 1) : 0, lp = (a, b) => a + (b - a) * t;
    const T = r.T[i], hw = lp(r.W[i], r.W[j]) / 2;
    return { d, i, x: lp(r.C[i][0], r.C[j][0]), y: lp(r.C[i][1], r.C[j][1]), h: lp(r.hs[i], r.hs[j]), hw, T: [T[0], T[1]], N: [-T[1], T[0]] };
  }
  // punto de referencia (en d) de cada tipo. Sin zona de largada y llegada no hay relojes.
  function refD(r, ref) { const Z = r && r.zone; if (!Z) return null; return ref === 'llegada' ? Z.finish : ref === 'stop' ? Z.stop : ref === 'ch' ? Z.pres : Z.start; }
  const dReloj = (rl, r) => refD(r, TIPOS[rl.tipo].ref) + rl.s;
  // mínimo de `lat` para que el borde del panel quede a MARGEN_BORDE de la calzada
  const latMin = rl => MARGEN_BORDE + PANEL.w * rl.escala / 2 * Math.abs(Math.cos(rl.yaw * D2R)) + PANEL.prof * rl.escala / 2 * Math.abs(Math.sin(rl.yaw * D2R));

  // pose del reloj en el mundo del generador. suelo(x, y) → altura del terreno (opcional; sin él, la del centro del camino)
  function pose(rl, r, suelo) {
    const d = dReloj(rl, r), F = marco(r, d), sg = rl.lado === 'der' ? -1 : 1, dc = F.hw + rl.lat;
    const P = [F.x + F.N[0] * sg * dc, F.y + F.N[1] * sg * dc], g = suelo ? suelo(P[0], P[1]) : null, z0 = Number.isFinite(g) ? g : F.h;
    const y = rl.yaw * D2R, N = [-F.T[0] * Math.cos(y) - sg * F.N[0] * Math.sin(y), -F.T[1] * Math.cos(y) - sg * F.N[1] * Math.sin(y)], R = [-N[1], N[0]];
    const W = PANEL.w * rl.escala, H = PANEL.h * rl.escala, zb = z0 + rl.h;
    return { d, F, sg, P, N, R, W, H, z0, zb, zt: zb + H, dCentro: dc, centro: [P[0], P[1], zb + H / 2] };
  }

  // ---------- ojo del piloto ----------
  // Lista de posiciones de comprobación por tipo; la primera es la principal (la que usan «acercar/alejar» y la orientación automática).
  function ojos(rl, r, c) {
    c = c || DEF; const Z = r.zone, oj = (id, nombre, dOjo) => { const F = marco(r, dOjo); return { id, nombre, d: dOjo, x: F.x + F.N[0] * OJO.lat, y: F.y + F.N[1] * OJO.lat, piso: F.h, T: F.T }; };
    const dR = dReloj(rl, r);
    switch (rl.tipo) {
      case 'largada': { const dC = Z.start - 5; // centro de AC_START_0 (routeEmpties)
        return [oj('grilla', 'En la grilla (AC_START_0)', dC + OJO.medioLargo - OJO.atras), oj('linea', 'Con el frente sobre la línea', Z.start - OJO.atras)]; }
      case 'stop': return [oj('detenido', 'Detenido en el STOP', Z.stop - OJO.atras), oj('a30', '30 m antes del STOP', Z.stop - 30)];
      case 'ch': return [oj('detenido', 'Detenido en el control horario', Z.pres - OJO.atras), oj('a30', '30 m antes del control', Z.pres - 30)];
      case 'llegada': return [oj('a6', '6 m antes de la llegada', Z.finish - 6), oj('a20', '20 m antes de la llegada', Z.finish - 20), oj('a45', '45 m antes de la llegada', Z.finish - 45)];
      // parcial: su línea está en el reloj (se mueven juntos)
      default: return [oj('a6', '6 m antes del parcial', dR - 6), oj('a20', '20 m antes del parcial', dR - 20), oj('a45', '45 m antes del parcial', dR - 45)];
    }
  }
  const ojo3 = (o, h) => [o.x, o.y, o.piso + h];

  // orientación automática: la cara mira al ojo principal (en planta), acotada a ±75°
  function yawHacia(rl, r) {
    const p = pose({ ...rl, yaw: 0 }, r), o = ojos(rl, r)[0], vx = o.x - p.P[0], vy = o.y - p.P[1], L = Math.hypot(vx, vy) || 1;
    // N(yaw) = −T cos − sg N sin  →  yaw = atan2(−(v·sgN), −(v·T))
    const a = -(vx * p.F.T[0] + vy * p.F.T[1]) / L, b = -(vx * p.F.N[0] + vy * p.F.N[1]) * p.sg / L;
    return Math.round(clamp(Math.atan2(b, a) / D2R, -75, 75) * 10) / 10;
  }
  function recomendado(tipo, r, id) {
    const R = RECOM[tipo] || RECOM.largada; let s = R.s;
    if (tipo === 'split') s = r && r.zone ? Math.round((r.zone.finish - r.zone.start) / 2) : 0;
    const rl = normReloj({ id: id || tipo, tipo, s, lado: R.lado, lat: R.lat, h: R.h, escala: R.escala, yaw: 0, auto: true });
    if (r && r.zone) rl.yaw = yawHacia(rl, r);
    rl.lat = Math.max(rl.lat, Math.round(latMin(rl) * 100) / 100);
    return rl;
  }
  // relojes por defecto: largada, llegada y STOP
  const porDefecto = r => ['largada', 'llegada', 'stop'].map(t => recomendado(t, r));
  // relojes efectivos: los del proyecto (los «auto» se recalculan con la geometría actual) o los por defecto
  function relojes(c, r) {
    c = normalizar(c); if (!c.relojes) return porDefecto(r);
    return c.relojes.map(rl => (rl.auto ? recomendadoDe(rl, r) : rl));
  }
  // posición recomendada de un reloj que ya existe (mismo id; un parcial conserva su lugar a lo largo del tramo)
  function recomendadoDe(rl, r) { const rec = recomendado(rl.tipo, r, rl.id); if (rl.tipo !== 'split') return rec; const o = { ...rec, s: rl.s }; if (r && r.zone) o.yaw = yawHacia(o, r); o.lat = Math.max(o.lat, latMin(o)); return o; }

  // ---------- mallas (topología fija: el editor mueve los vértices en el lugar) ----------
  const nombreMalla = rl => 'M7_RELOJ_' + rl.id.toUpperCase();
  const nombreSoporte = rl => 'M7_SOPORTE_' + rl.id.toUpperCase();
  const material = rl => 'm7_reloj_' + rl.id;
  const MAT_SOPORTE = 'brail';
  // escribe los vértices del display (cara delantera, 4) y del soporte (caja + 2 postes, 52) en m.v (los crea si faltan)
  function vertices(rl, r, suelo) {
    const p = pose(rl, r, suelo), { P, N, R, W, H, zb, zt, z0 } = p, pr = PANEL.prof * rl.escala;
    const at = (u, n, z) => [r3(P[0] + R[0] * u + N[0] * n), r3(P[1] + R[1] * u + N[1] * n), r3(z)];
    const disp = [at(-W / 2, pr / 2 + 0.003, zb), at(W / 2, pr / 2 + 0.003, zb), at(W / 2, pr / 2 + 0.003, zt), at(-W / 2, pr / 2 + 0.003, zt)];
    const sop = [];
    const quad = (a, b, c, d) => sop.push(a, b, c, d);
    const caja = (u0, u1, n0, n1, z0_, z1_) => { // 4 caras laterales (sin tapas) de un prisma, normales hacia afuera
      const quad = (a, b, c, d) => sop.push(b, a, d, c);
      quad(at(u0, n0, z0_), at(u1, n0, z0_), at(u1, n0, z1_), at(u0, n0, z1_)); quad(at(u1, n0, z0_), at(u1, n1, z0_), at(u1, n1, z1_), at(u1, n0, z1_));
      quad(at(u1, n1, z0_), at(u0, n1, z0_), at(u0, n1, z1_), at(u1, n1, z1_)); quad(at(u0, n1, z0_), at(u0, n0, z0_), at(u0, n0, z1_), at(u0, n1, z1_)); };
    // caja del display: cara trasera + 4 lados
    quad(at(W / 2, -pr / 2, zb), at(-W / 2, -pr / 2, zb), at(-W / 2, -pr / 2, zt), at(W / 2, -pr / 2, zt));
    quad(at(-W / 2, -pr / 2, zb), at(W / 2, -pr / 2, zb), at(W / 2, pr / 2, zb), at(-W / 2, pr / 2, zb)); // abajo (normal −z)
    quad(at(-W / 2, pr / 2, zt), at(W / 2, pr / 2, zt), at(W / 2, -pr / 2, zt), at(-W / 2, -pr / 2, zt)); // arriba (normal +z)
    quad(at(-W / 2, -pr / 2, zb), at(-W / 2, pr / 2, zb), at(-W / 2, pr / 2, zt), at(-W / 2, -pr / 2, zt));
    quad(at(W / 2, pr / 2, zb), at(W / 2, -pr / 2, zb), at(W / 2, -pr / 2, zt), at(W / 2, pr / 2, zt));
    // dos postes de 6 cm detrás del panel, enterrados 30 cm
    const e = 0.03 * Math.max(1, rl.escala), up = W / 2 - 0.12 * rl.escala, n0 = -pr / 2 - 2 * e, n1 = -pr / 2;
    for (const u of [-up, up]) caja(u - e, u + e, n0, n1, z0 - 0.3, zb + H * 0.9);
    return { disp, sop, pose: p };
  }
  const caras = n => { const f = []; for (let k = 0; k < n; k += 4) f.push([k, k + 1, k + 2], [k, k + 2, k + 3]); return f; };
  const uvs = n => { const u = []; for (let k = 0; k < n; k += 4) u.push([0, 0], [1, 0], [1, 1], [0, 1]); return u; };
  // mallas de todos los relojes: [{ name, mat, v, uv, f, m7reloj }]; display = material propio (único por reloj), soporte = 'brail'.
  // No son físicas (no chocan): el nombre no lleva WALL (decisión de M7-D; ver LIMITACIONES).
  function mallas(c, r, suelo) {
    c = normalizar(c); if (!c.on || !r || !r.zone) return [];
    const out = [];
    for (const rl of relojes(c, r)) { const V = vertices(rl, r, suelo);
      out.push({ name: nombreMalla(rl), mat: material(rl), v: V.disp, uv: uvs(4), f: caras(4), m7reloj: rl.id });
      out.push({ name: nombreSoporte(rl), mat: MAT_SOPORTE, v: V.sop, uv: uvs(V.sop.length), f: caras(V.sop.length), m7reloj: rl.id, m7soporte: true }); }
    return out;
  }
  // mueve en el lugar los vértices de las mallas de un reloj (misma cantidad); devuelve las mallas tocadas
  function actualizarMallas(meshes, rl, r, suelo) {
    const V = vertices(rl, r, suelo), tocadas = [];
    for (const m of meshes || []) { if (!m || m.m7reloj !== rl.id) continue; const src = m.m7soporte ? V.sop : V.disp; if (m.v.length !== src.length) continue;
      for (let k = 0; k < src.length; k++) m.v[k] = src[k]; tocadas.push(m); }
    return tocadas;
  }

  // ---------- legibilidad y oclusión ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mradPorPx = fov => fov * D2R / CRIT.pantallaPx * 1000;
  const digito = rl => TIPOS[rl.tipo].filas.find(f => f.campo === TIPOS[rl.tipo].principal).dig * rl.escala;
  // distancia máxima a la que el dígito principal llega a CRIT.px
  const alcance = (rl, fov) => digito(rl) / (CRIT.px * mradPorPx(fov || DEF.fov) / 1000);
  // puntos de la cara para la oclusión: centro y 4 puntos a 1/4 de los bordes
  function puntosCara(p) { const out = []; for (const [u, v] of [[0, 0.5], [-0.3, 0.25], [0.3, 0.25], [-0.3, 0.75], [0.3, 0.75]]) out.push([p.P[0] + p.R[0] * u * p.W + p.N[0] * 0.06, p.P[1] + p.R[1] * u * p.W + p.N[1] * 0.06, p.zb + v * p.H]); return out; }
  function claseObstaculo(nm, mat) {
    nm = String(nm || ''); mat = String(mat || '');
    if (/^(TREES|BIB_|SHRUB|LOGS)|tree|lenga|leaves|bark/i.test(nm + ' ' + mat)) return 'árbol';
    if (/^(BANNERS|M7_SEN|SIGN|CARTEL)|banner/i.test(nm + ' ' + mat)) return 'cartel';
    if (/^(TERRAIN|terrain)|^\d+GRASS|ground/i.test(nm)) return 'terreno';
    if (/^(\d+)?(ROAD|ASPH|GRAVEL)/i.test(nm)) return 'camino';
    return 'objeto';
  }
  const NO_TAPA = m => !m || !m.v || !m.f || m.pvHide || m.physOnly || /^(tuft|line|sky|puddle|grass_card)/i.test(String(m.mat || '')) || /^(SKY|WATER|SIDEVIS_)/i.test(String(m.name || ''));
  const BB = new WeakMap();
  function bbox(m) { let b = BB.get(m); if (b && b.n === m.v.length) return b; b = { n: m.v.length, x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
    for (const v of m.v) { if (v[0] < b.x0) b.x0 = v[0]; if (v[0] > b.x1) b.x1 = v[0]; if (v[1] < b.y0) b.y0 = v[1]; if (v[1] > b.y1) b.y1 = v[1]; if (v[2] < b.z0) b.z0 = v[2]; if (v[2] > b.z1) b.z1 = v[2]; }
    BB.set(m, b); return b; }
  // segmentos ojo → puntos de la cara contra los triángulos de las mallas (Möller–Trumbore). excluir(m) → true para no contar una malla.
  function oclusion(E, puntos, meshes, excluir) {
    const q = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
    for (const p of [E, ...puntos]) { q.x0 = Math.min(q.x0, p[0]); q.x1 = Math.max(q.x1, p[0]); q.y0 = Math.min(q.y0, p[1]); q.y1 = Math.max(q.y1, p[1]); q.z0 = Math.min(q.z0, p[2]); q.z1 = Math.max(q.z1, p[2]); }
    const tapado = puntos.map(() => null), dirs = puntos.map(p => sub(p, E)); let tri = 0;
    for (const m of meshes || []) {
      if (NO_TAPA(m) || (excluir && excluir(m))) continue; const b = bbox(m);
      if (b.x1 < q.x0 || b.x0 > q.x1 || b.y1 < q.y0 || b.y0 > q.y1 || b.z1 < q.z0 || b.z0 > q.z1) continue;
      const V = m.v;
      for (const f of m.f) { const A = V[f[0]], B = V[f[1]], C = V[f[2]]; if (!A || !B || !C) continue;
        if (Math.max(A[0], B[0], C[0]) < q.x0 || Math.min(A[0], B[0], C[0]) > q.x1 || Math.max(A[1], B[1], C[1]) < q.y0 || Math.min(A[1], B[1], C[1]) > q.y1 || Math.max(A[2], B[2], C[2]) < q.z0 || Math.min(A[2], B[2], C[2]) > q.z1) continue;
        tri++; const e1 = sub(B, A), e2 = sub(C, A), s = sub(E, A);
        for (let k = 0; k < puntos.length; k++) { if (tapado[k]) continue; const D = dirs[k], pv = cross(D, e2), det = dot(e1, pv); if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det, u = dot(s, pv) * inv; if (u < 0 || u > 1) continue; const qv = cross(s, e1), v = dot(D, qv) * inv; if (v < 0 || u + v > 1) continue;
          const t = dot(e2, qv) * inv; if (t > 1e-4 && t < 1 - 1e-3) tapado[k] = { nombre: m.name, clase: claseObstaculo(m.name, m.mat), t: r3(t) }; } } }
    const por = tapado.filter(Boolean), n = por.length;
    return { n, de: puntos.length, tapado: n >= 3, parcial: n > 0 && n < 3, por: [...new Map(por.map(x => [x.nombre, x])).values()], triangulos: tri };
  }
  // una fila de la comprobación: ojo (posición del auto + altura) → reloj
  function medir(rl, r, o, hOjo, c, meshes, suelo, excluir) {
    c = c || DEF; const p = pose(rl, r, suelo), E = ojo3(o, hOjo), C = p.centro, v = sub(C, E), D = Math.hypot(v[0], v[1], v[2]), Dh = Math.hypot(v[0], v[1]) || 1e-9;
    const a = digito(rl), mrad = a / D * 1000, px = mrad / mradPorPx(c.fov);
    const angH = Math.abs(Math.atan2(v[0] * o.T[1] - v[1] * o.T[0], v[0] * o.T[0] + v[1] * o.T[1])) / D2R; // ángulo con el frente del auto (en planta)
    const angV = Math.atan2(v[2], Dh) / D2R, angCara = Math.acos(clamp(-(v[0] * p.N[0] + v[1] * p.N[1]) / Dh, -1, 1)) / D2R;
    const oc = meshes ? oclusion(E, puntosCara(p), meshes, excluir) : null;
    const motivos = [];
    if (px < CRIT.px) motivos.push('no se lee');
    if (angH > CRIT.conoH || angV > CRIT.conoV) motivos.push('fuera de vista');
    if (angCara > CRIT.cara) motivos.push('muy de costado');
    if (oc && oc.tapado) motivos.push('tapado'); else if (oc && oc.parcial) motivos.push('parcialmente tapado');
    return { ojo: o.id, nombre: o.nombre, hOjo, D: +D.toFixed(2), digito_m: +a.toFixed(3), mrad: +mrad.toFixed(1), px: +px.toFixed(1), angFrente: +angH.toFixed(1), angArriba: +angV.toFixed(1), angCara: +angCara.toFixed(1),
      oclusion: oc, motivos, ok: motivos.length === 0 };
  }
  // comprobación completa de un reloj: todas las posiciones × alturas de ojo. estado = el de la posición principal a la altura elegida.
  function comprobar(rl, r, c, meshes, suelo) {
    c = normalizar(c); const O = ojos(rl, r, c), alturas = [...new Set([c.ojoH, ...OJO.alturas])].sort((a, b) => a - b), propio = new Set([nombreMalla(rl), nombreSoporte(rl)]);
    const ex = m => propio.has(m.name);
    const filas = []; for (const o of O) for (const h of alturas) filas.push(medir(rl, r, o, h, c, meshes, suelo, ex));
    const prin = filas.find(f => f.ojo === O[0].id && f.hOjo === c.ojoH), p = pose(rl, r, suelo);
    const avisos = [];
    if (!prin.ok) avisos.push(`${TIPOS[rl.tipo].nombre}: ${prin.motivos.join(', ')} desde «${O[0].nombre}»` + (prin.oclusion && prin.oclusion.por.length ? ` (${prin.oclusion.por.map(x => x.clase + ' ' + x.nombre).join(', ')})` : '') + '.');
    for (const f of filas) if (f !== prin && f.motivos.some(m => m === 'tapado' || m === 'parcialmente tapado') && !avisos.some(a => a.includes(f.nombre))) avisos.push(`${TIPOS[rl.tipo].nombre}: ${f.motivos.join(', ')} desde «${f.nombre}» con el ojo a ${f.hOjo} m.`);
    if (rl.lat < latMin(rl) - 1e-6) avisos.push(`${TIPOS[rl.tipo].nombre}: el panel invade la calzada (borde a menos de ${MARGEN_BORDE} m).`);
    return { id: rl.id, tipo: rl.tipo, estado: prin.ok ? 'ok' : prin.motivos[0], principal: prin, filas, avisos, alcance_m: +alcance(rl, c.fov).toFixed(1),
      dCentro: +p.dCentro.toFixed(2), dAuto: +Math.hypot(p.P[0] - O[0].x, p.P[1] - O[0].y).toFixed(2) };
  }

  // ---------- edición: botones y campos numéricos ----------
  // posición en planta del panel → (s, lat, lado) cerca de la posición actual (dos pasadas de proyección sobre el camino)
  function desdePlanta(rl, r, x, y) {
    let d = dReloj(rl, r);
    for (let k = 0; k < 3; k++) { const F = marco(r, d), dx = x - F.x, dy = y - F.y; d = clamp(d + dx * F.T[0] + dy * F.T[1], 0, r.total); }
    const F = marco(r, d), lat = (x - F.x) * F.N[0] + (y - F.y) * F.N[1], lado = rl.lado === 'der' ? -1 : 1;
    // no cruza al otro lado del camino: queda del lado elegido, como mínimo en latMin
    const latNueva = Math.max(latMin(rl), lat * lado - F.hw);
    return { s: d - refD(r, TIPOS[rl.tipo].ref), lat: latNueva };
  }
  const PASO = { dist: 0.5, lat: 0.25, h: 0.1, yaw: 5 };
  // accion: acercar, alejar, izquierda, derecha, subir, bajar, girarIzq, girarDer, restablecer. Devuelve el reloj nuevo (auto = false).
  function mover(rl, accion, r, paso) {
    rl = normReloj(rl); const k = paso == null ? 1 : paso;
    if (accion === 'restablecer') return recomendadoDe(rl, r);
    const o = { ...rl, auto: false };
    if (accion === 'acercar' || accion === 'alejar') {
      const p = pose(rl, r), e = ojos(rl, r)[0], vx = p.P[0] - e.x, vy = p.P[1] - e.y, L = Math.hypot(vx, vy) || 1, m = (accion === 'acercar' ? -1 : 1) * PASO.dist * k;
      const Ln = Math.max(LIM.dAuto[0], L + m), q = desdePlanta(rl, r, e.x + vx / L * Ln, e.y + vy / L * Ln);
      o.s = clamp(q.s, LIM.s[0], LIM.s[1]); o.lat = clamp(q.lat, LIM.lat[0], LIM.lat[1]);
    } else if (accion === 'izquierda' || accion === 'derecha') { // como lo ve el piloto: izquierda = hacia la normal izquierda del camino
      const hacia = (accion === 'izquierda' ? 1 : -1) * (rl.lado === 'der' ? -1 : 1); o.lat = clamp(rl.lat + hacia * PASO.lat * k, latMin(rl), LIM.lat[1]);
    } else if (accion === 'subir' || accion === 'bajar') o.h = clamp(rl.h + (accion === 'subir' ? 1 : -1) * PASO.h * k, LIM.h[0], LIM.h[1]);
    else if (accion === 'girarIzq' || accion === 'girarDer') o.yaw = clamp(rl.yaw + (accion === 'girarDer' ? 1 : -1) * PASO.yaw * k, LIM.yaw[0], LIM.yaw[1]);
    else return rl;
    o.lat = Math.max(o.lat, latMin(o));
    for (const kk of ['s', 'lat', 'h', 'yaw']) o[kk] = Math.round(o[kk] * 1000) / 1000;
    return o;
  }
  // campo numérico: s, lat, dCentro, h, yaw, escala, dAuto, lado
  function fijar(rl, campo, valor, r) {
    rl = normReloj(rl); const o = { ...rl, auto: false };
    if (campo === 'lado') { o.lado = valor === 'der' ? 'der' : 'izq'; if (r && r.zone) o.yaw = yawHacia(o, r); return o; }
    const v = num(valor, NaN); if (!Number.isFinite(v)) return rl;
    if (campo === 'dCentro') { const F = marco(r, dReloj(rl, r)); o.lat = v - F.hw; }
    else if (campo === 'dAuto') { const p = pose(rl, r), e = ojos(rl, r)[0], vx = p.P[0] - e.x, vy = p.P[1] - e.y, L = Math.hypot(vx, vy) || 1, Ln = clamp(v, LIM.dAuto[0], LIM.dAuto[1]);
      const q = desdePlanta(rl, r, e.x + vx / L * Ln, e.y + vy / L * Ln); o.s = q.s; o.lat = q.lat; }
    else if (LIM[campo]) o[campo] = v; else return rl;
    for (const kk of ['s', 'lat', 'h', 'yaw', 'escala']) o[kk] = clamp(o[kk], LIM[kk][0], LIM[kk][1]);
    o.lat = Math.max(o.lat, latMin(o));
    return o;
  }
  // arrastre con el mouse: punto del piso (x, y) → s, lat (no cruza el camino)
  function arrastrar(rl, r, x, y) { rl = normReloj(rl); const q = desdePlanta(rl, r, x, y); return { ...rl, auto: false, s: Math.round(clamp(q.s, LIM.s[0], LIM.s[1]) * 1000) / 1000, lat: Math.round(clamp(q.lat, LIM.lat[0], LIM.lat[1]) * 1000) / 1000 }; }
  function agregar(c, tipo, r) {
    c = normalizar(c); const L = c.relojes ? c.relojes.slice() : porDefecto(r); if (L.length >= MAX_RELOJES) return c;
    const ids = new Set(L.map(x => x.id)); let k = 1; while (ids.has(tipo + '_' + k)) k++;
    L.push(recomendado(tipo, r, tipo + '_' + k)); return { ...c, relojes: L };
  }

  // ---------- textura fija (la que va en el KN5; sin CSP es lo que se ve) ----------
  const ESTATICO = { largada: { hora: '--:--:--', cuenta: '--' }, llegada: { tiempo: '--:--.-' }, stop: { tiempo: '--:--.-' }, ch: { hora: '--:--:--' }, split: { tiempo: '--:--.-' } };
  function dibujarEstatico(x, tipo, Wpx, Hpx, txt) {
    const T = TIPOS[tipo] || TIPOS.largada, k = Wpx / PANEL.w, val = { ...ESTATICO[tipo], titulo: TITULO[tipo] || '', etiqueta: txt || 'DISPLAY FIJO · se enciende con CSP' };
    x.fillStyle = '#0b0b0c'; x.fillRect(0, 0, Wpx, Hpx); x.strokeStyle = '#3a3a3a'; x.lineWidth = Math.max(2, k * 0.012); x.strokeRect(1, 1, Wpx - 2, Hpx - 2);
    x.textBaseline = 'middle'; x.textAlign = 'center';
    for (const f of T.filas) { const s = f.dig * k / 0.72; x.font = `bold ${Math.round(s)}px Consolas, "DejaVu Sans Mono", monospace`;
      x.fillStyle = f.campo === 'etiqueta' ? '#8a8a8a' : f.campo === 'titulo' ? '#dddddd' : '#7a1a12'; x.fillText(String(val[f.campo] || ''), (f.x + f.w / 2) * k, f.y * k, f.w * k); }
    if (T.luces) for (let i = 0; i < 3; i++) { x.fillStyle = ['#3a0d0d', '#3a330d', '#0d3a14'][i]; x.beginPath(); x.arc(T.luces.x * k, T.luces.ys[i] * k, T.luces.r * k, 0, 2 * Math.PI); x.fill(); }
  }

  // ---------- script de CSP: extension/m7_crono.lua ----------
  const f3 = x => (Math.round(x * 1000) / 1000).toString();
  function lineas(c, r) {
    const Z = r.zone, out = {}, lin = (nombre, d) => { const i = estacion(r, d), T = r.T[i]; out[nombre] = { x: r.C[i][0], y: r.hs[i], z: -r.C[i][1], tx: T[0], tz: -T[1], hw: r.W[i] / 2, d: r.dist[i] }; };
    lin('largada', Z.start); lin('llegada', Z.finish); lin('stop', Z.stop); lin('ch', Z.pres);
    for (const rl of relojes(c, r)) if (rl.tipo === 'split') lin('split_' + rl.id, dReloj(rl, r));
    return out;
  }
  function datosLua(c, r) {
    c = normalizar(c); const L = lineas(c, r), R = relojes(c, r), Z = r.zone;
    const linTxt = Object.entries(L).map(([k, l]) => `  ${k} = { x = ${f3(l.x)}, y = ${f3(l.y)}, z = ${f3(l.z)}, tx = ${f3(l.tx)}, tz = ${f3(l.tz)}, hw = ${f3(l.hw)} },`).join('\n');
    const disp = R.map(rl => `  { malla = '${nombreMalla(rl)}', tipo = '${rl.tipo}', linea = '${rl.tipo === 'split' ? 'split_' + rl.id : TIPOS[rl.tipo].ref}' },`).join('\n');
    const pos = R.map(rl => { const p = pose(rl, r); return `  ['${nombreMalla(rl)}'] = { x = ${f3(p.centro[0])}, y = ${f3(p.centro[2])}, z = ${f3(-p.centro[1])} },`; }).join('\n');
    const lay = Object.entries(TIPOS).map(([t, T]) => `  ${t} = { filas = { ${T.filas.map(f => `{ campo = '${f.campo}', y = ${f.y}, dig = ${f.dig}, x = ${f.x}, w = ${f.w} }`).join(', ')} }${T.luces ? `, luces = { x = ${T.luces.x}, r = ${T.luces.r}, ys = { ${T.luces.ys.join(', ')} } }` : ''} },`).join('\n');
    return `local DATOS = { L = ${f3(Z.finish - Z.start)}, modo = ${c.modo === 'simulado' ? 1 : 2}, inicio = ${c.inicio === 'linea' ? 0 : 1}, cuenta = ${c.cuenta}, sonido = ${c.sonido ? 1 : 0}, registro = ${c.registro ? 1 : 0}, diag = ${c.diag ? 1 : 0}, voladizo = ${f3(c.voladizo)} }\n` +
      `local LINEAS = {\n${linTxt}\n}\nlocal DISPLAYS = {\n${disp}\n}\nlocal POS_DISPLAY = {\n${pos}\n}\nlocal PANEL = { w = ${PANEL.w}, h = ${PANEL.h}, texW = ${PANEL.texW}, texH = ${PANEL.texH} }\nlocal LAYOUT = {\n${lay}\n}\n`;
  }
  function hash(c, r) { const s = datosLua(c, r); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }

  const LUA = String.raw`
-- ===================== motor (puro: se prueba con LuaJIT fuera de AC) =====================
local abs, floor, sqrt, max, min = math.abs, math.floor, math.sqrt, math.max, math.min
local function clamp(x, a, b) if x < a then return a elseif x > b then return b end return x end
local function cfgv(k, d) local ok, v = pcall(ac.getTrackConfig, __cfgSection__, k, d) if ok and v ~= nil then return tonumber(v) or d end return d end
local CFG = { modo = cfgv('modo', DATOS.modo), inicio = cfgv('inicio', DATOS.inicio), cuenta = clamp(floor(cfgv('cuenta', DATOS.cuenta)), 5, 60),
  sonido = cfgv('sonido', DATOS.sonido), registro = cfgv('registro', DATOS.registro), diag = cfgv('diagnostico', DATOS.diag), voladizo = clamp(cfgv('voladizo', DATOS.voladizo), 0, 2),
  libre = 20, quieto = 0.5, ventana = 4.0, foto = 0.5, margenLat = 3.0, salto = 30.0, maxRegistro = 200, vista = 150 }
-- libre: segundos de verde después del GO (Apéndice VII); foto: fotocélula de falsa largada 50 cm después de la línea (art. 48.2.2);
-- quieto (m/s), ventana (m antes de la línea para «en la línea»), margenLat (m fuera del camino que todavía cuentan), salto (m por
-- cuadro: más que eso es un reinicio/teletransporte), vista (m de la cámara para redibujar): PROPIOS.
local M7C = { CFG = CFG, LINEAS = LINEAS, DISPLAYS = DISPLAYS, autos = {}, reg = {}, eventos = {}, fuente = 'dt', T = 0 }
_G.M7C = M7C

-- distancia firmada a lo largo (+ = ya pasó) y lateral de un punto (X, Z de AC) respecto de una línea
function M7C.dist(L, x, z) local dx, dz = x - L.x, z - L.z return dx * L.tx + dz * L.tz, -dx * L.tz + dz * L.tx end
-- cruce entre dos muestras (a0 → a1 a lo largo, lateral l1, tiempos t0 → t1 en ms): instante interpolado o nil
function M7C.cruce(a0, a1, t0, t1, lat, hw, off)
  off = off or 0
  if a0 == nil or a0 >= off or a1 < off then return nil end
  if abs(lat) > hw + CFG.margenLat then return nil end
  local k = (off - a0) / (a1 - a0)
  return t0 + (t1 - t0) * k
end
-- fases de la cuenta regresiva (WRC, Apéndice VII): rest = segundos que faltan para el GO
function M7C.fase(rest)
  if rest > 10 then return 'rojo' elseif rest > 5 then return 'rojo' elseif rest > 0 then return 'amarillo' elseif rest > -CFG.libre then return 'verde' end
  return 'fin'
end
-- pitidos entre dos instantes: 10 s (uno corto), 5..1 s (uno por segundo), 0 = GO (largo)
function M7C.pitido(r0, r1)
  if r0 > 0 and r1 <= 0 then return 'largo' end
  if r0 >= 10 and r1 < 10 then return 'corto' end
  for k = 5, 1, -1 do if r0 >= k and r1 < k then return 'corto' end end
  return nil
end
-- formatos (décima TRUNCADA, como se anota en el carnet; milésimas solo en el registro)
function M7C.fmtTiempo(ms)
  if ms == nil then return '--:--.-' end
  if ms < 0 then ms = 0 end
  local d = floor(ms / 100 + 1e-9)
  local m, s, t = floor(d / 600), floor((d % 600) / 10), d % 10
  if m >= 60 then return string.format('%d:%02d:%02d.%d', floor(m / 60), m % 60, s, t) end
  return string.format('%02d:%02d.%d', m, s, t)
end
function M7C.fmtMs(ms) if ms == nil then return '-' end ms = floor(ms + 0.5) return string.format('%02d:%02d.%03d', floor(ms / 60000), floor(ms / 1000) % 60, ms % 1000) end
function M7C.fmtHora(seg)
  if seg == nil then return '--:--:--' end
  seg = floor(seg) % 86400
  return string.format('%02d:%02d:%02d', floor(seg / 3600), floor(seg / 60) % 60, seg % 60)
end
function M7C.fmtCuenta(rest) if rest > 0 then return tostring(math.ceil(rest - 1e-9)) end return 'GO' end

-- ---------- estado por auto ----------
-- PREVIO → (detenido ≤ ventana m antes de la línea, 1 s) CUENTA → (cruza la línea) EN_TRAMO → (cruza la llegada) LLEGADA → (STOP) STOP → PREVIO
local function nuevo() return { est = 'PREVIO', a = {}, l = {}, quietoDesde = nil, go = nil, t0 = nil, falsa = false, sinCuenta = false, foto = nil, splits = {}, tLleg = nil, ultimo = nil } end
function M7C.auto(ci) local A = M7C.autos[ci] if not A then A = nuevo() M7C.autos[ci] = A end return A end
local function evento(ci, que, extra) local e = { auto = ci, que = que, t = M7C.T } if extra then for k, v in pairs(extra) do e[k] = v end end M7C.eventos[#M7C.eventos + 1] = e if #M7C.eventos > 200 then table.remove(M7C.eventos, 1) end return e end

-- registro: una línea por pasada «auto|nombre|inicio_ms|tiempo_ms|falsa|sin_cuenta|modo»
local CLAVE = 'm7c_' .. HASH
function M7C.registrar(ci, nombre, t0, ms, falsa, sinCuenta)
  local linea = string.format('%d|%s|%d|%d|%d|%d|%s', ci, (tostring(nombre):gsub('[|\n]', ' ')), floor(t0 + 0.5), floor(ms + 0.5), falsa and 1 or 0, sinCuenta and 1 or 0, CFG.inicio == 1 and 'reglamentario' or 'linea')
  M7C.reg[#M7C.reg + 1] = linea
  while #M7C.reg > CFG.maxRegistro do table.remove(M7C.reg, 1) end
  if CFG.registro ~= 0 then pcall(function() ac.storage[CLAVE] = table.concat(M7C.reg, '\n') end) end
  return linea
end
function M7C.cargarRegistro()
  local ok, v = pcall(function() return ac.storage[CLAVE] end)
  M7C.reg = {}
  if ok and type(v) == 'string' then for l in v:gmatch('[^\n]+') do M7C.reg[#M7C.reg + 1] = l end end
  return #M7C.reg
end

-- un paso de un auto: t (ms, reloj de física), fx/fz (frente del auto en AC), v (m/s), raceTts (s para la largada de la sesión de carrera o nil)
function M7C.paso(ci, t, fx, fz, v, nombre, raceTts)
  local A = M7C.auto(ci)
  -- reinicio / teletransporte (volver a boxes, reiniciar la sesión): se descarta la pasada en curso
  if A.x and sqrt((fx - A.x) ^ 2 + (fz - A.z) ^ 2) > CFG.salto then
    local u = A.ultimo
    M7C.autos[ci] = nuevo() A = M7C.autos[ci] A.ultimo = u
    evento(ci, 'reinicio')
  end
  local nuevaA, nuevaL = {}, {}
  for k, L in pairs(LINEAS) do nuevaA[k], nuevaL[k] = M7C.dist(L, fx, fz) end
  local function cruzo(k, off) return M7C.cruce(A.a[k], nuevaA[k], A.t, t, nuevaL[k], LINEAS[k].hw, off) end
  local Lg = LINEAS.largada
  if A.t ~= nil and t > A.t then
    -- fotocélula 50 cm después de la línea: falsa largada si la corta antes del GO
    local tf = cruzo('largada', CFG.foto)
    if tf and A.go and (A.est == 'CUENTA' or A.est == 'EN_TRAMO') and A.foto == nil then A.foto = tf if tf < A.go then A.falsa = true evento(ci, 'falsa', { antes = A.go - tf }) end end
    if A.est == 'PREVIO' or A.est == 'CUENTA' then
      local tc = cruzo('largada', 0)
      if tc then
        if A.est == 'CUENTA' and CFG.inicio == 1 then A.t0 = A.go else A.t0 = tc end
        if A.est == 'PREVIO' then A.sinCuenta = true end
        A.est = 'EN_TRAMO' A.splits = {} evento(ci, 'largo', { t0 = A.t0, linea = tc })
      end
    end
    if A.est == 'EN_TRAMO' then
      for k in pairs(LINEAS) do if k:sub(1, 6) == 'split_' and A.splits[k] == nil then local ts = cruzo(k, 0) if ts then A.splits[k] = ts - A.t0 evento(ci, 'parcial', { linea = k, ms = ts - A.t0 }) end end end
      local tl = cruzo('llegada', 0)
      if tl then
        local ms = tl - A.t0
        A.est, A.tLleg = 'LLEGADA', tl
        A.ultimo = { ms = ms, falsa = A.falsa, sinCuenta = A.sinCuenta, t = tl, splits = A.splits }
        evento(ci, 'llegada', { ms = ms, falsa = A.falsa })
        M7C.registrar(ci, nombre or ('auto ' .. ci), A.t0, ms, A.falsa, A.sinCuenta)
      end
    elseif A.est == 'LLEGADA' then
      local ts = cruzo('stop', 0)
      if ts or (v < CFG.quieto and abs(nuevaA.stop) <= 15) then A.est = 'STOP' evento(ci, 'stop') end
      if t - A.tLleg > 180000 then A.est = 'PREVIO' end
    elseif A.est == 'STOP' then
      if nuevaA.stop > 15 and v > 3 then A.est = 'PREVIO' A.go = nil A.falsa = false A.foto = nil end
    end
  end
  -- en la línea: detenido hasta CFG.ventana m antes de la línea durante 1 s → cuenta regresiva
  local enLinea = nuevaA.largada <= 0.05 and nuevaA.largada >= -CFG.ventana and abs(nuevaL.largada) <= Lg.hw and v < CFG.quieto
  if A.est == 'PREVIO' then
    if enLinea then
      A.quietoDesde = A.quietoDesde or t
      if t - A.quietoDesde >= 1000 then
        A.est = 'CUENTA' A.falsa = false A.foto = nil A.sinCuenta = false
        A.go = t + ((raceTts and raceTts > 0) and raceTts * 1000 or CFG.cuenta * 1000)
        evento(ci, 'cuenta', { go = A.go })
      end
    else A.quietoDesde = nil end
  elseif A.est == 'CUENTA' then
    -- no salió en los 20 s de verde (art. 48.4.3) o se fue para atrás: vuelve al estado previo
    if t - A.go > CFG.libre * 1000 or nuevaA.largada < -CFG.ventana - 5 then A.est = 'PREVIO' A.quietoDesde = nil A.ultimo = { nolargo = true, t = t } evento(ci, 'nolargo') end
  end
  A.a, A.l, A.t, A.x, A.z, A.v = nuevaA, nuevaL, t, fx, fz, v
  return A
end
-- tiempo en curso de un auto (ms) o nil
function M7C.enCurso(ci, t) local A = M7C.autos[ci] if A and A.est == 'EN_TRAMO' and A.t0 then return max(0, t - A.t0) end return nil end

-- ---------- contenido de cada display (puro) ----------
-- devuelve { textos = { campo = texto }, luz = 'rojo'|'amarillo'|'verde'|nil, color = 'rojo'|'verde'|'ambar'|'blanco', fuente = 'tiempo real'|'demo' }
function M7C.contenido(D, t, hora, foco)
  local o = { textos = { titulo = ({ llegada = 'LLEGADA', stop = 'STOP', ch = 'CONTROL HORARIO', split = 'PARCIAL' })[D.tipo] or '' }, luz = nil, color = 'ambar' }
  o.textos.hora = M7C.fmtHora(hora)
  if CFG.modo == 1 then
    -- DEMO: ciclo propio (cuenta + 20 s de verde + 10 s de pausa), no mide a nadie
    local per = CFG.cuenta + CFG.libre + 10
    local fasT = (t / 1000) % per
    local rest = CFG.cuenta - fasT
    o.textos.etiqueta = 'DEMO · cuenta simulada, no mide tiempos'
    if D.tipo == 'largada' then o.luz = M7C.fase(rest) o.textos.cuenta = rest > -CFG.libre and M7C.fmtCuenta(rest) or '--' o.color = o.luz == 'verde' and 'verde' or 'rojo'
    else o.textos.tiempo = '--:--.-' end
    return o
  end
  o.textos.etiqueta = 'TIEMPO REAL · auto ' .. tostring(foco)
  local A = M7C.autos[foco]
  if D.tipo == 'largada' then
    if A and (A.est == 'CUENTA' or (A.est == 'EN_TRAMO' and A.go and t - A.go < CFG.libre * 1000)) and A.go then
      local rest = (A.go - t) / 1000
      o.luz = M7C.fase(rest) o.textos.cuenta = M7C.fmtCuenta(rest) o.color = o.luz == 'verde' and 'verde' or 'rojo'
      if A.falsa then o.textos.etiqueta = 'FALSA LARGADA · auto ' .. tostring(foco) end
    else o.textos.cuenta = '--' end
  elseif D.tipo == 'ch' then o.color = 'blanco'
  else
    local cur = M7C.enCurso(foco, t)
    if D.tipo == 'split' then
      local s = A and A.splits and A.splits[D.linea]
      if s then o.textos.tiempo = M7C.fmtTiempo(s) elseif cur then o.textos.tiempo = M7C.fmtTiempo(cur) else o.textos.tiempo = '--:--.-' end
    elseif cur and D.tipo == 'llegada' then o.textos.tiempo = M7C.fmtTiempo(cur)
    elseif A and A.ultimo and A.ultimo.ms then o.textos.tiempo = M7C.fmtTiempo(A.ultimo.ms) o.color = 'verde'
      if A.ultimo.falsa then o.textos.etiqueta = 'FALSA LARGADA · auto ' .. tostring(foco) end
    else o.textos.tiempo = '--:--.-' end
  end
  return o
end
`;

  const LUA_CSP = String.raw`
-- ===================== conexión con CSP =====================
local function aviso(m) pcall(ac.warn, '[m7_crono] ' .. m) end
local function log(...) if CFG.diag ~= 0 then pcall(ac.log, '[m7_crono]', ...) end end
M7C.cargarRegistro()

-- reloj de física: car.timestamp (SDK) si avanza como el tiempo real; si no, sim.time; si no, la suma de dt. [NO VERIFICADO EN LA PC]
-- Se decide UNA vez, con el auto 0, en los primeros 30 cuadros (la fuente cuyos saltos suman como dt, ±20 %); si ninguna sirve: la
-- suma de dt (M7C.T). Durante esos 30 cuadros (≈ 0,5 s) no se cronometra: así nunca se mezclan dos bases de tiempo en un cruce.
local CAND = { 'timestamp', 'simtime' }
local fuenteOk, muestras, sumaDt, cuadros = nil, { timestamp = { 0, nil }, simtime = { 0, nil } }, 0, 0
local function leer(que, c, sim)
  local v = nil
  if que == 'timestamp' then pcall(function() v = tonumber(c.timestamp) end) else pcall(function() v = tonumber(sim.time) end) end
  return v
end
local function decidirFuente(c0, sim, dt)
  if cuadros >= 30 then return true end
  cuadros = cuadros + 1 sumaDt = sumaDt + dt * 1000
  if c0 then for _, k in ipairs(CAND) do local v = leer(k, c0, sim) local m = muestras[k]
    if v then if m[2] and cuadros > 1 then m[1] = m[1] + (v - m[2]) end m[2] = v end end end
  if cuadros == 30 then
    local base = sumaDt - dt * 1000 -- 29 saltos
    for _, k in ipairs(CAND) do local m = muestras[k] if m[2] and abs(m[1] - base) <= 0.2 * base then fuenteOk = k M7C.fuente = k break end end
    log('reloj de física: ' .. M7C.fuente)
  end
  return false
end
local function relojFisica(c, sim)
  if fuenteOk then local v = leer(fuenteOk, c, sim) if v then return v end end
  return M7C.T * 1000
end

-- frente del auto: punto medio de las ruedas delanteras + voladizo en la dirección de marcha (PROPIO: 0,8 m)
local function frente(c)
  local fx, fz = nil, nil
  pcall(function() local w0, w1 = c.wheels[0].position, c.wheels[1].position fx, fz = (w0.x + w1.x) / 2 + c.look.x * CFG.voladizo, (w0.z + w1.z) / 2 + c.look.z * CFG.voladizo end)
  if not fx then pcall(function() fx, fz = c.position.x + c.look.x * 2, c.position.z + c.look.z * 2 end) end
  return fx, fz
end

-- displays: ui.ExtraCanvas como textura de la malla del reloj (txDiffuse). [NO VERIFICADO EN LA PC: ExtraCanvas como textura de una malla,
-- ui.dwriteTextAligned dentro del canvas]. [PC] ac.findMeshes, ensureUniqueMaterials y setMaterialTexture (sonda P0, color).
local COL = { rojo = rgbm(1, 0.12, 0.08, 1), verde = rgbm(0.15, 1, 0.3, 1), ambar = rgbm(1, 0.62, 0.1, 1), blanco = rgbm(0.95, 0.95, 0.95, 1), gris = rgbm(0.55, 0.55, 0.55, 1), fondo = rgbm(0.03, 0.03, 0.035, 1) }
local LUZ = { { 'rojo', rgbm(1, 0.1, 0.08, 1), rgbm(0.23, 0.05, 0.05, 1) }, { 'amarillo', rgbm(1, 0.85, 0.1, 1), rgbm(0.23, 0.2, 0.05, 1) }, { 'verde', rgbm(0.1, 1, 0.25, 1), rgbm(0.05, 0.23, 0.08, 1) } }
local VIVOS = {}
for _, D in ipairs(DISPLAYS) do
  local ok, e = pcall(function()
    local m = ac.findMeshes(D.malla)
    if m == nil or (m.size and m:size() == 0) then error('no está la malla ' .. D.malla) end
    m:ensureUniqueMaterials()
    local cv = ui.ExtraCanvas(vec2(PANEL.texW, PANEL.texH))
    m:setMaterialTexture('txDiffuse', cv)
    VIVOS[#VIVOS + 1] = { D = D, m = m, cv = cv, prox = 0, pos = POS_DISPLAY[D.malla] }
  end)
  if not ok then aviso('display ' .. D.malla .. ': ' .. tostring(e)) end
end
local function dibujar(V, o)
  local L, k = LAYOUT[V.D.tipo], PANEL.texW / PANEL.w
  V.cv:clear(COL.fondo)
  V.cv:update(function()
    for _, f in ipairs(L.filas) do
      local txt = o.textos[f.campo]
      if txt then
        local col = (f.campo == 'etiqueta') and COL.gris or (f.campo == 'titulo') and COL.blanco or COL[o.color] or COL.ambar
        ui.setCursor(vec2(f.x * k, (f.y - f.dig * 0.75) * k))
        pcall(ui.dwriteTextAligned, txt, f.dig * k / 0.72, ui.Alignment.Center, ui.Alignment.Center, vec2(f.w * k, f.dig * 1.5 * k), false, col)
      end
    end
    if L.luces then for i, q in ipairs(LUZ) do ui.drawCircleFilled(vec2(L.luces.x * k, L.luces.ys[i] * k), L.luces.r * k, o.luz == q[1] and q[2] or q[3], 24) end end
  end)
end

-- audio: pitidos (WAV generados por el generador) en el reloj de largada. [NO VERIFICADO EN LA PC]
local SND = nil
if CFG.sonido ~= 0 and CFG.modo == 2 then
  pcall(function()
    local base = ac.getFolder(ac.FolderID.ScriptOrigin)
    SND = { corto = ac.AudioEvent.fromFile({ filename = base .. '/sfx/m7_pitido_corto.wav', use3D = true, loop = false, minDistance = 3, maxDistance = 80 }, false),
            largo = ac.AudioEvent.fromFile({ filename = base .. '/sfx/m7_pitido_largo.wav', use3D = true, loop = false, minDistance = 3, maxDistance = 80 }, false) }
    local p = POS_DISPLAY[DISPLAYS[1] and DISPLAYS[1].malla or '']
    if p then for _, e in pairs(SND) do e:setPosition(vec3(p.x, p.y, p.z)) end end
  end)
end
local function sonar(cual) if SND and SND[cual] then pcall(function() SND[cual]:stop() SND[cual]:start() end) M7C.ultimoPitido = cual end end

-- diagnóstico: memoria compartida (como M4) [PC: ac.writeMemoryMappedFile]
local mmf = nil
if CFG.diag ~= 0 then pcall(function() mmf = ac.writeMemoryMappedFile('AcTools.CSP.Limited.GenPistas.M7Crono', { texto = ac.StructItem.string(4000) }) end) end
local function publicar(foco)
  if not mmf then return end
  local A = M7C.autos[foco] or {}
  local s = string.format('{"hash":"%s","fuente":"%s","foco":%d,"estado":"%s","falsa":%s,"registro":%d,"ultimo":"%s"}', HASH, M7C.fuente, foco, tostring(A.est), tostring(A.falsa == true), #M7C.reg, (M7C.reg[#M7C.reg] or ''):gsub('"', "'"))
  pcall(function() mmf.texto = s end)
end

local restPrev, ultPub = nil, -10
function script.update(dt)
  dt = tonumber(dt) or 0.016
  M7C.T = M7C.T + dt
  local sim = nil
  pcall(function() sim = ac.getSim() end)
  if sim and (sim.isPaused == true or sim.isReplayActive == true) then return end
  local n, foco = 1, 0
  pcall(function() n = max(1, tonumber(sim.carsCount) or 1) end)
  pcall(function() local f = tonumber(sim.focusedCar) if f and f >= 0 then foco = f end end)
  local tts = nil
  pcall(function() if sim.raceSessionType == 3 and sim.isSessionStarted == false then tts = tonumber(sim.timeToSessionStart) end end)
  local tFoco = M7C.T * 1000
  if CFG.modo == 2 then
    local c0 = nil
    pcall(function() c0 = ac.getCar(0) end)
    local listo = decidirFuente(c0, sim, dt)
    for ci = 0, listo and n - 1 or -1 do
      local c = nil
      pcall(function() c = ac.getCar(ci) end)
      if c and c.isActive ~= false then
        local t = relojFisica(c, sim)
        local fx, fz = frente(c)
        local v = 0
        pcall(function() v = c.speedKmh / 3.6 end)
        local nombre = 'auto ' .. ci
        pcall(function() local nm = ac.getDriverName(ci) if nm and nm ~= '' then nombre = nm end end)
        if fx then
          local ok, e = pcall(M7C.paso, ci, t, fx, fz, v, nombre, tts)
          if not ok then aviso('auto ' .. ci .. ': ' .. tostring(e)) end
        end
        if ci == foco then tFoco = t end
      end
    end
    -- pitidos de la cuenta del auto enfocado
    local A = M7C.autos[foco]
    if A and A.go and (A.est == 'CUENTA' or A.est == 'EN_TRAMO') then
      local rest = (A.go - tFoco) / 1000
      if restPrev then local p = M7C.pitido(restPrev, rest) if p then sonar(p) end end
      restPrev = rest
    else restPrev = nil end
  end
  -- displays: 10 Hz con algo en marcha, 1 Hz en reposo; nada si la cámara está lejos
  local cam = nil
  pcall(function() cam = sim.cameraPosition end)
  local hora = nil
  pcall(function() hora = tonumber(sim.timeHours) * 3600 + tonumber(sim.timeMinutes) * 60 + tonumber(sim.timeSeconds) end)
  if not hora then pcall(function() hora = tonumber(sim.timeTotalSeconds) end) end
  for _, V in ipairs(VIVOS) do
    local lejos = cam and V.pos and ((cam.x - V.pos.x) ^ 2 + (cam.z - V.pos.z) ^ 2 > CFG.vista * CFG.vista)
    local A = M7C.autos[foco]
    local est = A and A.est or ''
    if est ~= V.est then V.est = est V.prox = 0 end -- cambio de estado: se redibuja ya
    if not lejos and M7C.T >= V.prox then
      local activo = CFG.modo == 1 or (A and A.est ~= 'PREVIO')
      V.prox = M7C.T + (activo and 0.1 or 1.0)
      local ok, e = pcall(dibujar, V, M7C.contenido(V.D, tFoco, hora, foco))
      if not ok then aviso('dibujo ' .. V.D.malla .. ': ' .. tostring(e)) V.prox = M7C.T + 5 end
    end
  end
  if CFG.diag ~= 0 and M7C.T - ultPub >= 0.5 then ultPub = M7C.T publicar(foco) end
end
`;

  function script(c, r) {
    c = normalizar(c); const H = hash(c, r);
    return `-- m7_crono.lua · Generador de pistas (M7-D). Cronómetros de largada, llegada, STOP, control horario y parciales.\n` +
      `-- Script de pista de Custom Shaders Patch (sección [SCRIPT_...] del ext_config.ini). Sin CSP no corre: los relojes quedan con la textura\n` +
      `-- fija del KN5 («DISPLAY FIJO»). El tiempo oficial de Assetto Corsa sigue siendo el nativo (AC_AB_START/FINISH): este script NO lo\n` +
      `-- reemplaza; mide aparte, con la posición del frente del auto y el reloj de física, y lo guarda en ac.storage.\n` +
      `-- Modo: ${MODOS[c.modo]}. Largada: ${c.inicio === 'linea' ? 'el tiempo corre desde el cruce de la línea' : 'el tiempo corre desde el GO (falsa largada: se informa, no se penaliza)'}.\n` +
      `-- [PC] = verificado en la PC con CSP 0.2.11 (sonda P0 de M4). [NO VERIFICADO EN LA PC] = solo en el SDK.\n` +
      `local HASH = '${H}'\n` + datosLua(c, r) + LUA + LUA_CSP;
  }
  function extSeccion(c) {
    c = normalizar(c); const b = v => (v ? 1 : 0);
    return ['; M7-D: cronómetros (largada, llegada, STOP, control horario, parciales). Script de pista de CSP; sin CSP los relojes quedan fijos.',
      '; modo: 1 = cuenta regresiva simulada (demostración), 2 = tiempo real del auto. inicio: 1 = desde el GO (reglamentario), 0 = desde el cruce de la línea.',
      '[SCRIPT_...]', 'SCRIPT = m7_crono.lua', `modo = ${c.modo === 'simulado' ? 1 : 2}`, `inicio = ${c.inicio === 'linea' ? 0 : 1}`, `cuenta = ${c.cuenta}`, `sonido = ${b(c.sonido)}`,
      `registro = ${b(c.registro)}`, `diagnostico = ${b(c.diag)}`, `voladizo = ${c.voladizo}`, ''].join('\r\n');
  }
  // WAV mono 16 bit 22 050 Hz: pitido de 1 kHz con rampas de 5 ms (sintético, determinista)
  function wavPitido(seg) {
    const SR = 22050, n = Math.round(SR * seg), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    const rampa = Math.round(SR * 0.005);
    for (let i = 0; i < n; i++) { const env = Math.min(1, i / rampa, (n - 1 - i) / rampa); v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 1000 * i / SR) * 0.6 * env * 32767), true); }
    return new Uint8Array(b);
  }
  // archivos del ZIP (rutas dentro de la carpeta de la pista). Apagado o «estático»: nada (el display queda con la textura fija).
  function archivos(c, r) {
    c = normalizar(c); if (!c.on || c.modo === 'estatico' || !r || !r.zone) return [];
    const L = [{ ruta: 'extension/m7_crono.lua', datos: script(c, r) }];
    if (c.sonido && c.modo === 'real') L.push({ ruta: 'extension/sfx/m7_pitido_corto.wav', datos: wavPitido(0.15) }, { ruta: 'extension/sfx/m7_pitido_largo.wav', datos: wavPitido(0.7) });
    return L;
  }

  const API = { DEF, MODOS, TIPOS, RECOM, PANEL, OJO, CRIT, LIM, MARGEN_BORDE, MAX_RELOJES, normalizar, serializar, normReloj, estacion, marco, refD, dReloj, latMin, pose, ojos, yawHacia, recomendado, porDefecto,
    relojes, nombreMalla, nombreSoporte, material, mallas, actualizarMallas, vertices, digito, alcance, mradPorPx, puntosCara, oclusion, claseObstaculo, medir, comprobar, desdePlanta, mover, fijar,
    arrastrar, agregar, dibujarEstatico, lineas, datosLua, hash, script, extSeccion, wavPitido, archivos, LUA, LUA_CSP };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7CRONO = API;
})(typeof window !== 'undefined' ? window : globalThis);
