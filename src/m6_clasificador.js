// ---------- M6-B3: clasificación de componentes de una pista importada ----------
// Módulo puro (navegador: window.M6CLASIFICADOR; Node: require). Necesita KN5LECTOR y M6EJE (require o globales).
//
// Cada malla recibe { categoria, confianza (0–1), motivos[], puntajes } a partir de VARIAS fuentes que suman puntos:
//   nombre (patrones del generador y palabras comunes) · material, textura y shader · dimensiones y área ·
//   orientación (normales de las caras) · posición respecto del eje (distancia lateral, altura relativa a la calzada) ·
//   continuidad a lo largo del eje · visibilidad (malla invisible = colisión).
// Ninguna fuente decide sola; si el mejor puntaje no alcanza el umbral o la diferencia con el segundo es chica, la
// malla queda «desconocido». Lo desconocido NUNCA se modifica automáticamente (ver m6_edicion.js).
// Si no hay eje, se reconstruye desde las mallas que parecen calzada (primera pasada sin eje) y se reclasifica.
(function (G) {
  'use strict';
  const req = n => (typeof require === 'function' ? require(n) : null);
  const L = G.KN5LECTOR || req('./kn5_lector.js'), EJE = G.M6EJE || req('./m6_eje.js');

  const CATEGORIAS = ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano', 'terreno_lejano', 'vegetacion', 'arbol', 'piedra', 'edificio', 'cartel', 'guardarrail', 'auxiliar', 'colision', 'desconocido'];
  const SUELO = new Set(['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano', 'terreno_lejano']);
  const UMBRAL = 1.0, MARGEN = 0.2;

  // ---------- nombres ----------
  // Patrones del generador (nombres que produce buildKN5) y de pistas habituales de AC.
  const PATRONES_NOMBRE = [
    [/^\d+(VERGE)/, 'banquina', 2.4, 'física de banquina (nVERGE…)'],
    [/^\d+(DITCH|SOFT)/, 'cuneta', 2.4, 'física de cuneta (nDITCH…/nSOFT…)'],
    [/^\d+(ROAD|ASPH|TARMAC|GRAVEL|DIRT|LOOSE|MUD|CLAY|SNOW|ICE|KERB|SAND)/, 'calzada', 2.4, 'física de calzada (nROAD/GRAVEL…)'],
    [/^\d+(GRASS|GROUND|TERRAIN)/, 'terreno_cercano', 2.4, 'física de terreno (nGRASS…)'],
    [/^\d+WALL/, ['arbol', 'piedra', 'guardarrail'], 0.8, 'obstáculo sólido (nWALL)'],
    [/^SIDEVIS_.*DWALL/i, 'talud', 2, 'banda visual de pared de cuneta (SIDEVIS_*DWALL*)'],
    [/^SIDEVIS_/i, ['banquina', 'talud'], 1, 'banda visual del costado (SIDEVIS_)'],
    [/^TREES_tuft/i, 'vegetacion', 2, 'matas (TREES_tufts)'],
    [/^TREES_/i, 'arbol', 2, 'árboles del generador (TREES_)'],
    [/^(ROCKS_|STONES_)/i, 'piedra', 2, 'piedras del generador (ROCKS_/STONES_)'],
    [/^OBJECTS_senal/i, 'cartel', 2, 'señales del generador'],
    [/^OBJECTS_/i, 'auxiliar', 1.2, 'objetos del generador (OBJECTS_)'],
    [/^LINES_/i, 'calzada', 1.5, 'pintura de la calzada (LINES_)'],
    [/^far_/i, 'terreno_lejano', 2, 'horizonte del generador (far_)'],
    [/^AC_/, 'auxiliar', 2, 'objeto especial de AC (AC_*)'],
  ];
  // Palabras (en nombre de malla, de material o de textura). Peso menor que los patrones.
  const PALABRAS = [
    [/road|asphalt|asfalto|tarmac|ripio|gravel|camino|carretera|pavement/, 'calzada'],
    [/verge|banquina|shoulder|berma/, 'banquina'],
    [/ditch|cuneta|zanja|gutter|soft/, 'cuneta'],
    [/slope|talud|embank|cliff|dwall/, 'talud'],
    [/grass|pasto|terrain|terreno|ground|meadow|dirt|tierra/, 'terreno_cercano'],
    [/horizon|horizonte|lejano|mountain|montan|skyline|backdrop/, 'terreno_lejano'],
    [/tree|arbol|árbol|pine|pino|lenga|leaf|leaves|hoja|foliage|canopy|copa/, 'arbol'],
    [/bush|arbusto|shrub|tuft|plant|planta|veget|fern|helecho|mata/, 'vegetacion'],
    [/rock|roca|stone|piedra|boulder|pebble/, 'piedra'],
    [/sign|cartel|senal|señal|banner|sponsor|billboard|advert/, 'cartel'],
    [/armco|guard|rail|barrier|barrera|fence|valla|guardarra/, 'guardarrail'],
    [/build|house|casa|edif|barn|galpon|galpón|shed|tribuna|grandstand/, 'edificio'],
    [/collision|colision|colisión|phys|invisible|_coll/, 'colision'],
  ];
  const tokens = s => String(s || '').toLowerCase();

  // ---------- rasgos geométricos ----------
  // muestras: hasta `max` vértices por malla (paso fijo) para que una malla enorme no dispare el tiempo.
  function rasgos(M, n, opts) {
    const max = (opts && opts.maxVerticesMuestra) || 4000;
    const g = L.mallaGeometria(M, n), W = n.mundo, nv = n.nv, nf = Math.floor(n.ni / 3);
    const pw = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { const p = L.punto(W, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); pw[i * 3] = p[0]; pw[i * 3 + 1] = p[1]; pw[i * 3 + 2] = p[2]; }
    let A = 0, Aup = 0, Ah = 0; const pasoF = Math.max(1, Math.floor(nf / 20000));
    if (n.indicesValidos) for (let f = 0; f < nf; f += pasoF) {
      const a = g.idx[f * 3] * 3, b = g.idx[f * 3 + 1] * 3, c = g.idx[f * 3 + 2] * 3;
      const ux = pw[b] - pw[a], uy = pw[b + 1] - pw[a + 1], uz = pw[b + 2] - pw[a + 2], vx = pw[c] - pw[a], vy = pw[c + 1] - pw[a + 1], vz = pw[c + 2] - pw[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, ar = Math.hypot(nx, ny, nz) / 2;
      if (!(ar > 0)) continue; A += ar; Aup += Math.abs(ny) / 2; Ah += Math.hypot(nx, nz) / 2;
    }
    A *= pasoF; Aup *= pasoF;
    const bb = n.bboxMundo || { min: [0, 0, 0], max: [0, 0, 0] };
    const dx = bb.max[0] - bb.min[0], dy = bb.max[1] - bb.min[1], dz = bb.max[2] - bb.min[2];
    return { g, pw, area: A, areaHorizontal: Aup, up: A > 0 ? Aup / A : 0, alto: dy, largo: Math.max(dx, dz), angosto: Math.min(dx, dz), huella: dx * dz, densidad: A > 0 ? nv / A : 0, nv, nf };
  }
  function rasgosEje(r, eje, opts) {
    if (!eje) return null;
    const pw = r.pw, nv = pw.length / 3, paso = Math.max(1, Math.floor(nv / ((opts && opts.maxVerticesMuestra) || 4000)));
    let offMin = Infinity, offMax = -Infinity, absMin = Infinity, absMax = 0, sMin = Infinity, sMax = -Infinity, dyMin = Infinity, dyMax = -Infinity, dySum = 0, c = 0, izq = 0, der = 0, absSum = 0;
    for (let i = 0; i < nv; i += paso) {
      const q = EJE.proyectar(eje, pw[i * 3], pw[i * 3 + 2]); if (!q) continue;
      const dyv = pw[i * 3 + 1] - q.y, a = Math.abs(q.off);
      if (q.off < offMin) offMin = q.off; if (q.off > offMax) offMax = q.off; if (a < absMin) absMin = a; if (a > absMax) absMax = a; absSum += a;
      if (q.s < sMin) sMin = q.s; if (q.s > sMax) sMax = q.s; if (dyv < dyMin) dyMin = dyv; if (dyv > dyMax) dyMax = dyv; dySum += dyv; c++;
      if (q.off > 0.5) izq++; else if (q.off < -0.5) der++;
    }
    if (!c) return null;
    return { offMin, offMax, absMin, absMax, absMedio: absSum / c, sMin, sMax, tramo: sMax - sMin, dyMin, dyMax, dyMedio: dySum / c, lado: izq && der ? 'ambos' : izq ? 'izquierda' : der ? 'derecha' : 'centro' };
  }

  // ---------- puntaje ----------
  function puntuar(x) {
    const P = {}, motivos = [];
    const sumar = (cat, w, m) => { for (const c of Array.isArray(cat) ? cat : [cat]) P[c] = (P[c] || 0) + w; motivos.push(`${m} → ${Array.isArray(cat) ? cat.join('/') : cat} (+${w})`); };
    const { m, r, e, mat, halfW, usarNombres } = x;
    // invisibles: colisión (la física no se ve)
    if (!m.visible) sumar('colision', 3, 'malla invisible (solo física)');
    if (m.clase === 'malla_huesos') sumar('auxiliar', 2.2, 'malla animada (con huesos)');
    // nombre
    if (usarNombres) {
      for (const [re, cat, w, txt] of PATRONES_NOMBRE) if (re.test(m.nombre)) { sumar(cat, w, `nombre «${m.nombre}»: ${txt}`); break; }
      const t = tokens(m.nombre.replace(/^\d+/, '')); if (!/^\d+[A-Z]/.test(m.nombre)) for (const [re, cat] of PALABRAS) if (re.test(t)) { sumar(cat, 0.6, `palabra en el nombre «${m.nombre}»`); break; }
    }
    // material: nombre, texturas y shader
    if (mat) {
      if (usarNombres) {
        const t = tokens(mat.nombre + ' ' + mat.mapas.map(p => p.textura).join(' '));
        const vistos = new Set(); for (const [re, cat] of PALABRAS) if (re.test(t) && !vistos.has(cat)) { vistos.add(cat); sumar(cat, 0.9, `material/textura «${mat.nombre}»`); if (vistos.size >= 2) break; }
      }
      const sh = mat.shader || '';
      if (/ksTree/i.test(sh)) sumar('arbol', 1.2, `shader ${sh}`);
      else if (/ksGrass/i.test(sh)) sumar('vegetacion', 1, `shader ${sh}`);
      else if (/AT$|_AT|alphatest/i.test(sh) || mat.alphaTest) {
        if (r.alto > 2.5) sumar('arbol', 1.1, `transparencia recortada (${sh}) y ${r.alto.toFixed(1)} m de alto`);
        else sumar('vegetacion', 0.9, `transparencia recortada (${sh}) y baja`);
      }
    }
    // forma
    const plano = r.up > 0.93, vertical = r.up < 0.35;
    if (r.alto > 2.5 && r.largo < 14 && !plano && r.huella < 160) sumar('arbol', 0.6, `alto ${r.alto.toFixed(1)} m con huella chica`);
    if (r.alto > 0.15 && r.alto < 3 && r.largo < 4 && !vertical) sumar('piedra', 0.7, `volumen chico (${r.largo.toFixed(1)} × ${r.alto.toFixed(1)} m)`);
    if (r.densidad > 8 && r.alto < 0.8 && r.largo < 30 && r.area < 400) sumar('piedra', r.densidad > 50 ? 1.2 : 0.9, `muchos vértices por m² (${r.densidad.toFixed(1)}) y bajo: piedras sueltas`);
    if (vertical && r.alto > 0.6 && r.alto < 6 && r.largo < 8 && r.angosto < 0.6) sumar('cartel', 0.9, 'plano vertical chico');
    if (r.alto > 3 && r.largo > 4 && r.up < 0.6 && r.huella > 16) sumar('edificio', 0.7, 'volumen grande con paredes');
    if (r.largo > 1500 || r.area > 4e5) sumar('terreno_lejano', 1, `muy extenso (${r.largo.toFixed(0)} m)`);
    // posición respecto del eje
    if (e) {
      const w = halfW;
      if (plano && e.absMax <= w + 0.7 && (e.absMin < 1 || (e.offMin < -0.5 * w && e.offMax > 0.5 * w)) && Math.abs(e.dyMedio) < 0.35) sumar('calzada', 2, `plana, dentro del ancho de calzada (±${w.toFixed(1)} m) y a su altura`);
      else if (plano && e.absMax <= w + 0.7 && Math.abs(e.dyMedio) < 0.35 && r.area > 2) sumar('calzada', 1, 'plana y dentro del ancho de calzada');
      if (e.tramo > 3 && e.lado !== 'ambos' && e.absMin >= w - 1.2 && e.absMax <= w + 4 && e.dyMedio > -0.35 && e.dyMedio < 0.6 && r.up > 0.8) sumar('banquina', 1.5, `franja junto a la calzada (${e.absMin.toFixed(1)}–${e.absMax.toFixed(1)} m del eje)`);
      if (e.tramo > 3 && e.dyMin < -0.2 && e.dyMedio < -0.1 && e.absMin >= w - 1.5 && e.absMin < w + 6 && e.absMax < w + 14 && r.up > 0.45) sumar('cuneta', 1.6, `debajo de la calzada (${e.dyMin.toFixed(2)} m) a ${e.absMin.toFixed(1)}–${e.absMax.toFixed(1)} m del eje`);
      if (r.up >= 0.3 && r.up < 0.95 && e.absMin >= w - 1 && e.absMin < w + 25 && e.absMax - e.absMin < 30 && !(r.alto > 2.5 && r.huella < 160 && r.area < 60)) sumar('talud', 0.7 + (r.up < 0.9 ? 0.5 : 0), `inclinada (${(Math.acos(Math.min(1, r.up)) * 57.3).toFixed(0)}°) al costado`);
      if (r.area > 150 && r.up > 0.7 && e.absMax > w + 6 && e.absMin < 80) sumar('terreno_cercano', 1.4, `superficie amplia hasta ${e.absMax.toFixed(0)} m del eje`);
      if (e.absMin > 150) sumar('terreno_lejano', 1.5, `a más de ${e.absMin.toFixed(0)} m del eje`);
      if (vertical && r.alto < 1.6 && r.largo > 8 && e.absMin > w - 1 && e.absMax < w + 6) sumar('guardarrail', 1.4, 'baranda vertical larga junto a la calzada');
      if (e.tramo > 20 && SUELO.has(Object.keys(P).sort((a, b) => P[b] - P[a])[0])) sumar(Object.keys(P).sort((a, b) => P[b] - P[a])[0], 0.3, `continua a lo largo de ${e.tramo.toFixed(0)} m del eje`);
    } else if (plano && r.area > 400) sumar('terreno_cercano', 0.4, 'superficie plana amplia (sin eje para ubicarla)');
    return { P, motivos };
  }
  function decidir(P) {
    const orden = Object.keys(P).sort((a, b) => P[b] - P[a]), top = orden[0], seg = orden[1];
    const a = top ? P[top] : 0, b = seg ? P[seg] : 0;
    if (!top || a < UMBRAL || a - b < MARGEN) return { categoria: 'desconocido', confianza: 0, alternativa: top || null };
    const conf = Math.min(0.97, (1 - Math.exp(-a / 2)) * (0.4 + 0.6 * (a - b) / a));
    return { categoria: top, confianza: +conf.toFixed(2), alternativa: seg || null };
  }

  // Calzada sin nombres ni eje: superficies muy planas con sección de ancho de camino (3–14 m), CENTRADAS en el corredor
  // de superficies que las rodean (el camino tiene costados parecidos a los dos lados; una banquina, una cuneta o un
  // terreno tienen el corredor de un solo lado), y las piezas que la CONTINÚAN por sus extremos con la misma dirección.
  // Se usa solo para arrancar la reconstrucción del eje; el resultado se informa como inferido.
  function* candidatasCalzadaGeometricas(M, R) {
    const cands = [];
    for (const n of M.mallas) {
      yield null;
      const r = R.get(n.id); if (!r || r.up < 0.97 || r.area < 20 || !n.visible) continue;
      const pts = EJE.muestrearSuperficie(r.pw, r.g.idx, 1.5, [], 60000), e = EJE.reconstruir(pts, { iteraciones: 1 });
      if (!e || e.longitud < 10 || !(e.ancho >= 3 && e.ancho <= 14)) continue;
      const izq = [], der = [];
      for (const m of M.mallas) {
        const rm = R.get(m.id); if (m === n || !rm || !m.visible) continue;
        const paso = Math.max(1, Math.floor(rm.pw.length / 3 / 400));
        for (let i = 0; i < rm.pw.length / 3; i += paso) { const q = EJE.proyectar(e, rm.pw[i * 3], rm.pw[i * 3 + 2]); if (!q || q.s < 1 || q.s > e.longitud - 1 || Math.abs(q.off) > 40) continue; (q.off > 0 ? izq : der).push(Math.abs(q.off)); }
      }
      const p90 = a => { if (a.length < 4) return 0; a.sort((x, y) => x - y); return a[Math.floor(a.length * 0.9)]; };
      const L = p90(izq), D = p90(der), sim = Math.min(L, D) / Math.max(1e-6, Math.max(L, D));
      cands.push({ id: n.id, eje: e, ancho: e.ancho, sim, puntaje: sim * Math.min(1, e.longitud / 40) * (r.up >= 0.995 ? 1 : 0.7) });
    }
    cands.sort((a, b) => b.puntaje - a.puntaje);
    if (!cands.length || cands[0].sim < 0.45) return [];
    // crecer por continuidad: piezas cuyo extremo toca un extremo del conjunto con la misma dirección y ancho parecido
    const elegidas = [cands[0]], resto = cands.slice(1).filter(c => c.sim >= 0.35 && Math.abs(c.ancho - cands[0].ancho) < 2.5);
    const extremos = c => { const P = c.eje.puntos, n = P.length; const d0 = [P[0][0] - P[1][0], P[0][2] - P[1][2]], d1 = [P[n - 1][0] - P[n - 2][0], P[n - 1][2] - P[n - 2][2]]; return [[P[0], d0], [P[n - 1], d1]]; };
    let creció = true;
    while (creció) {
      creció = false;
      for (let k = 0; k < resto.length; k++) {
        const c = resto[k];
        const toca = elegidas.some(x => extremos(x).some(([p, d]) => extremos(c).some(([q, f]) => { const dist = Math.hypot(p[0] - q[0], p[2] - q[2]), cos = -(d[0] * f[0] + d[1] * f[1]) / (Math.hypot(d[0], d[1]) * Math.hypot(f[0], f[1]) || 1); return dist < 8 && cos > 0.8; })));
        if (toca) { elegidas.push(c); resto.splice(k, 1); k--; creció = true; }
      }
    }
    return elegidas.map(c => c.id);
  }

  // ---------- reglas de nombres de pistas de AC (Kunos y mods) ----------
  // Se aplican DESPUÉS de la clasificación por puntaje y SOLO a lo que quedó «desconocido» o con confianza automática
  // menor a CONF_ALTA: nunca cambian una clasificación de confianza alta ni una corrección manual. No miran mallas
  // físicas (<n><KEY>), puntos AC_* ni mallas invisibles. Fuentes: convenciones documentadas de AC (AC_*, <n><KEY>,
  // shaders ksTree/ksGrass/ksFlags) y nombres observados en la pista drift de Kunos (KSBB_*_KSLAYER*: tribunas y
  // carteles). Las palabras en inglés son las habituales en pistas de Kunos y mods; son heurísticas, no una norma.
  const CONF_ALTA = 0.6;
  const REGLAS_AC = [
    [/^(cars?|vehicles?|trucks?|bus|buses|vans?|lorry|trailers?|tractors?|forklifts?|ambulances?|pickups?|camion|safetycar|firetruck)$/, 'auxiliar', 0.7, 'vehículo'],
    [/^(crowd|people|spectators?|public|publico|marshals?|persons?|audience|persone)$/, 'auxiliar', 0.7, 'público o comisarios'],
    [/^(tyres?|tires?|tyrewall|tirewall|tyrestack|gomme|pneu)/, 'guardarrail', 0.7, 'barrera de neumáticos'],
    [/^(armco|guardrail|guardrails|barriers?|barrera|jersey|newjersey|catchfence|fence|fences|railing|recinzione)/, 'guardarrail', 0.7, 'barrera o alambrado'],
    [/^(flags?|bandera|banners?|billboards?|advert|adverts|advertising|ads|adv|sponsors?|logos?|signs?|signage|signpost|cartel|pubblicita)$/, 'cartel', 0.7, 'cartel, bandera o publicidad'],
    [/^(grandstands?|tribun|tribuna|tribune|stands?|buildings?|build|pitbuilding|garages?|towers?|torre|bridges?|puente|ponte|houses?|casa|tents?|gazebo|carpa|kiosk|toilets?|containers?|hangar|sheds?|paddock|hospitality|pitwall|podium|stadium)$/, 'edificio', 0.7, 'edificio, tribuna o estructura'],
    [/^(trees?|kstree|kstrees|pines?|palms?|oaks?|birch|cypress|poplar|forest|bosque|arbol)$/, 'arbol', 0.7, 'árbol'],
    [/^(bush|bushes|shrubs?|hedges?|ksgrass|plants?|flowers?|ivy|reeds?|arbusto)$/, 'vegetacion', 0.65, 'vegetación'],
    [/^(sky|skybox|clouds?|horizon|background|backdrop|mountains?|bg)$/, 'terreno_lejano', 0.65, 'fondo u horizonte'],
    [/^(cones?|poles?|lamps?|lights?|lightpole|posts?|bollards?|bench|benches|bins?|cameras?|speakers?|antennas?|chairs?|tables?)$/, 'auxiliar', 0.6, 'objeto chico de la pista'],
  ];
  const IGNORAR = /^(ks|kslayer|ksbb|lod|obj|object|mesh|group|grp|mat|material|geo|node|shape|poly|box|plane|cube|sphere|cylinder|mt|[a-z])$/;
  const tokensAC = s => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(t => t && !IGNORAR.test(t));
  function reglaPistaAC(m, r, mat) {
    if (!m || !m.visible || m.clase === 'malla_huesos' || /^\d+[A-Z]/.test(m.nombre) || /^AC_/.test(m.nombre)) return null;
    const buscar = (texto, rebaja, fuente) => {
      for (const t of tokensAC(texto)) for (const [re, cat, conf, txt] of REGLAS_AC) if (re.test(t)) return { categoria: cat, confianza: +(conf - rebaja).toFixed(2), motivo: `regla de pistas de AC: «${t}» en ${fuente} → ${txt}` };
      return null;
    };
    let x = buscar(m.nombre, 0, `el nombre «${m.nombre}»`);
    if (!x && mat && /ksFlags/i.test(mat.shader || '')) x = { categoria: 'cartel', confianza: 0.65, motivo: `regla de pistas de AC: shader ${mat.shader} (banderas animadas) → cartel o bandera` };
    if (!x && mat) x = buscar(mat.nombre, 0.1, `el material «${mat.nombre}»`);
    if (!x && /^KSBB/i.test(m.nombre) && r) {
      x = r.alto > 4 && r.huella > 60
        ? { categoria: 'edificio', confianza: 0.6, motivo: `regla de pistas de AC: prefijo KSBB de Kunos y volumen grande (${r.alto.toFixed(1)} m de alto) → tribuna o estructura` }
        : { categoria: 'cartel', confianza: 0.55, motivo: 'regla de pistas de AC: prefijo KSBB de Kunos (observado en tribunas y carteles) → cartel o elemento del borde' };
    }
    return x;
  }

  // ---------- clasificación completa ----------
  // opts: { eje (de un proyecto, modo A), usarNombres (def. true), manual: Map/obj id → categoría (no se pisa),
  //         reglasPistasAC (def. true) }
  // Es un GENERADOR: cede (yield) entre mallas. `clasificar` lo corre de un tirón (síncrono); `clasificarAsync` lo corre
  // por tandas cediendo al event loop y se cancela con AbortSignal. El código es el mismo: la salida es idéntica.
  function* clasificarPasos(M, opts) {
    const o = opts || {}, usarNombres = o.usarNombres !== false, t0 = Date.now();
    const inv = o.inventario || L.inventario(M), mats = new Map(inv.materiales.map((m, i) => [i, m]));
    const R = new Map();
    try {
      const nM = M.mallas.length;
      for (let k = 0; k < nM; k++) { const n = M.mallas[k]; if (n.indicesValidos && n.nv) R.set(n.id, rasgos(M, n, o)); yield { fase: 'rasgos', hecho: k + 1, total: nM }; }
      const invM = new Map(inv.mallas.map(m => [m.id, m]));
      const pasada = function* (eje, halfW) {
        const res = new Map(); let k = 0;
        for (const n of M.mallas) {
          yield { fase: eje ? 'clasificar con eje' : 'clasificar', hecho: ++k, total: nM };
          const m = invM.get(n.id), r = R.get(n.id);
          if (!r) { res.set(n.id, { categoria: 'desconocido', confianza: 0, motivos: ['geometría ilegible o vacía'], puntajes: {} }); continue; }
          const e = rasgosEje(r, eje, o);
          const { P, motivos } = puntuar({ m, r, e, mat: mats.get(n.material), halfW, usarNombres });
          const d = decidir(P); res.set(n.id, Object.assign(d, { motivos, puntajes: P, ejeRel: e ? { offMin: +e.offMin.toFixed(2), offMax: +e.offMax.toFixed(2), sMin: +e.sMin.toFixed(1), sMax: +e.sMax.toFixed(1), dyMedio: +e.dyMedio.toFixed(2), lado: e.lado } : null }));
        }
        return res;
      };
      // 1) primera pasada sin eje (o con el del proyecto)
      let eje = o.eje || null, fuenteEje = eje ? (eje.fuente || 'proyecto') : null, halfW = eje && eje.ancho ? eje.ancho / 2 : 3.5;
      let res = yield* pasada(eje, halfW);
      // 2) eje reconstruido desde la calzada si no vino uno
      if (!eje) {
        let ids = M.mallas.filter(n => res.get(n.id).categoria === 'calzada' && /^\d|road|asph|gravel|ripio|calzada/i.test(n.nombre + ' ' + ((mats.get(n.material) || {}).nombre || '')) && R.get(n.id) && R.get(n.id).up > 0.9).map(n => n.id);
        let via = 'mallas clasificadas como calzada';
        if (!ids.length) { ids = yield* candidatasCalzadaGeometricas(M, R); via = 'geometría (superficie plana con ancho de camino y terreno a los dos lados)'; }
        if (ids.length) {
          const pts = []; for (const id of ids) { const r = R.get(id); EJE.muestrearSuperficie(r.pw, r.g.idx, 1, pts); }
          yield { fase: 'eje', hecho: 0, total: 1 };
          eje = EJE.reconstruir(pts);
          if (eje) { eje.desde = ids; eje.via = via; fuenteEje = 'reconstruido'; halfW = (eje.ancho || 7) / 2; res = yield* pasada(eje, halfW); }
        }
      }
      // 3) reglas de nombres de pistas de AC: solo sobre lo desconocido o de confianza baja (nunca pisa lo seguro)
      let porRegla = 0;
      if (usarNombres && o.reglasPistasAC !== false) {
        for (const n of M.mallas) {
          const v = res.get(n.id); if (!v || !R.get(n.id)) continue;
          if (!(v.categoria === 'desconocido' || v.confianza < CONF_ALTA)) continue;
          const x = reglaPistaAC(invM.get(n.id), R.get(n.id), mats.get(n.material));
          if (!x || x.categoria === v.categoria || x.confianza <= v.confianza) continue;
          v.categoriaPrevia = v.categoria; v.alternativa = v.categoria === 'desconocido' ? (v.alternativa || null) : v.categoria;
          v.categoria = x.categoria; v.confianza = x.confianza; v.reglaNombre = true; v.motivos.unshift(x.motivo); porRegla++;
        }
      }
      // 4) correcciones manuales: no se pisan
      const manual = o.manual instanceof Map ? o.manual : new Map(Object.entries(o.manual || {}));
      for (const [id, cat] of manual) if (res.has(id) && CATEGORIAS.includes(cat)) Object.assign(res.get(id), { categoria: cat, confianza: 1, clasificadoPor: 'manual' });
      for (const v of res.values()) if (!v.clasificadoPor) v.clasificadoPor = 'auto';
      const resumen = {}; for (const v of res.values()) resumen[v.categoria] = (resumen[v.categoria] || 0) + 1;
      return { porObjeto: res, eje, fuenteEje, resumen, porReglaNombre: porRegla, ms: Date.now() - t0 };
    } finally { for (const v of R.values()) { v.g = null; v.pw = null; } R.clear(); } // liberar (también al cancelar)
  }

  // ---------- motores: síncrono y por tandas cancelable ----------
  const ahora = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  function cancelado() { const e = new Error('Clasificación cancelada.'); e.name = 'M6Cancelado'; e.codigo = 'CANCELADO'; return e; }
  let canal = null;
  // cede el hilo: en el navegador con MessageChannel (sin el mínimo de 4 ms de setTimeout anidado); en Node con setImmediate
  function ceder() {
    if (typeof window !== 'undefined' && typeof MessageChannel !== 'undefined') {
      if (!canal) { canal = new MessageChannel(); canal.cola = []; canal.port1.onmessage = () => { const f = canal.cola.shift(); if (f) f(); }; }
      return new Promise(r => { canal.cola.push(r); canal.port2.postMessage(0); });
    }
    return new Promise(r => (typeof setImmediate === 'function' ? setImmediate(r) : setTimeout(r, 0)));
  }
  function correr(gen) { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; }
  // opts: { signal, msPorTanda (def. 12), onProgreso(paso) }
  async function correrAsync(gen, opts) {
    const o = opts || {}, sig = o.signal, tanda = o.msPorTanda > 0 ? o.msPorTanda : 12; let fin = false, t = ahora();
    try {
      for (;;) {
        if (sig && sig.aborted) throw cancelado();
        const r = gen.next();
        if (r.done) { fin = true; return r.value; }
        if (ahora() - t >= tanda) {
          if (o.onProgreso && r.value) o.onProgreso(r.value);
          await ceder(); t = ahora();
        }
      }
    } finally { if (!fin) gen.return(undefined); } // corre los finally del generador: libera los rasgos
  }
  function clasificar(M, opts) { return correr(clasificarPasos(M, opts)); }
  function clasificarAsync(M, opts) { return correrAsync(clasificarPasos(M, opts), opts); }

  // acierto contra una verdad { id: categoria } (las que la verdad marca como desconocido cuentan como acierto si el
  // clasificador también dice desconocido; una categoría equivocada cuenta peor que un desconocido)
  function medir(res, verdad) {
    let ok = 0, desc = 0, mal = 0; const errores = [];
    for (const [id, cat] of Object.entries(verdad)) {
      const r = res.porObjeto.get(id); if (!r) continue;
      if (r.categoria === cat) ok++; else if (r.categoria === 'desconocido') { desc++; errores.push({ id, esperado: cat, obtenido: 'desconocido' }); } else { mal++; errores.push({ id, esperado: cat, obtenido: r.categoria }); }
    }
    const n = ok + desc + mal; return { total: n, aciertos: ok, desconocidos: desc, errores: mal, acierto: n ? ok / n : 0, detalle: errores };
  }

  const API = { CATEGORIAS, SUELO, UMBRAL, CONF_ALTA, REGLAS_AC, clasificar, clasificarAsync, clasificarPasos, correr, correrAsync, cancelado, reglaPistaAC, tokensAC, medir, rasgos, puntuar, decidir };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6CLASIFICADOR = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
