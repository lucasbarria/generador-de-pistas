// ---------- M7-C · SEÑALIZACIÓN Y ESTRUCTURAS DE LARGADA, LLEGADA Y CONTROLES (16/12/2026) ----------
// Módulo puro (sin DOM salvo las dos funciones de texturas, que reciben un `document`). build.py lo incluye (G.M7SENALES) y app.js
// lo usa en rebuildGen en lugar de rallyProps cuando el estilo NO es «actual» (con «actual» sale exactamente lo de siempre).
//
// Qué hace:
//  · Coloca los carteles en las posiciones de `res.zone.puntos` (M7-B, distancias del Apéndice I FIA), para la ida y, si se pide,
//    para la vuelta (layout «vuelta»: misma malla, carteles mirando al otro sentido).
//  · Los apoya en el suelo real (`suelo(d, lado, e, x, y)`: en app.js, res.taludAt / aguaGround) y los deja AL COSTADO: ningún soporte,
//    cartel, barrera ni poste del arco a menos de `sep` m del borde de la calzada (mínimo 1 m). Solo las líneas pintadas (sin física)
//    y el travesaño del arco (≥ 5 m de luz libre) pasan sobre la calzada.
//  · Arma la geometría con pocos triángulos y dos materiales compartidos (m7sen: discos y piezas; m7pan: pancartas y vallas).
//
// Fuentes (docs/m7/INVESTIGACION_FIA.md): «reglamento» = WRC 2026 / Regional FIA 2026 / Rally Argentino 2026 (Apéndice/Anexo I,
// art. 42.2, 48.2.2, 49) y FIA Rally Safety Guidelines 2026 (§3.4–3.6). «propio» = decisión del generador, NO reglamento.
(function (G) {
  'use strict';
  const VERSION = 1;
  const ZN = (typeof module !== 'undefined' && module.exports) ? require('./m7_zonas.js') : G.M7ZONAS;

  // ---------- medidas ----------
  const MED = {
    disco: 0.70,          // reglamento: discos de «about 70 cm» de diámetro (Apéndice I)
    alturaBorde: 1.0,     // propio: borde inferior del disco sobre el suelo (los reglamentos no dan la altura)
    sobreCalzada: 0.8,    // propio: el borde inferior queda además ≥ 0,8 m sobre el borde de la calzada (se ve aunque esté en la cuneta)
    sepMin: 1.0,          // propio: ningún soporte a menos de 1 m del borde de la calzada
    barrera: 5,           // reglamento art. 42.2: barreras ≥ 5 m antes y después de cada control, a los dos lados
    avisoRadio: 100,      // RSG26 (cronología del tramo): el cartel de aviso va 100 m antes del punto de radio / médico
    radioCada: 5000,      // RSG26 §3.5/3.6: ~5 km entre puntos de radio; obligatorios en la largada y en la llegada/STOP
    linea: 0.30,          // propio: ancho de las líneas pintadas (la línea de largada es reglamento, art. 48.2.2; su ancho no)
    luzArco: 5.0,         // propio: luz libre del arco y de la pancarta sobre la calzada
    placa: [0.75, 1.03],  // estilo regional (placas de A.PI.TU.R de rallyProps; sin verificar con un reglamento)
    poste: 0.06,          // propio: caño de 6 cm
  };

  // ---------- tipos de cartel (slot en el atlas m7sen: discos de 256 px, 4 por fila) ----------
  // fuente: 'reglamento' (Apéndice I / RSG26) o 'propio' (dibujo o color no definido en los documentos leídos)
  const TIPOS = {
    amarillo_reloj: { k: 0, fuente: 'reglamento', txt: 'Aviso de control horario' },
    rojo_reloj: { k: 1, fuente: 'reglamento', txt: 'Control horario' },
    rojo_bandera: { k: 2, fuente: 'reglamento', txt: 'Largada de especial' },
    beige: { k: 3, fuente: 'reglamento', txt: 'Fin de zona de control (beige, 3 franjas)' },
    amarillo_cuadros: { k: 4, fuente: 'reglamento', txt: 'Aviso de llegada' },
    rojo_cuadros: { k: 5, fuente: 'reglamento', txt: 'Llegada lanzada' },
    rojo_stop: { k: 6, fuente: 'reglamento', txt: 'STOP' },
    amarillo_radio: { k: 7, fuente: 'reglamento', txt: 'Aviso de punto de radio (100 m)', nota: 'colores del rayo: propio' },
    azul_radio: { k: 8, fuente: 'reglamento', txt: 'Punto de radio', nota: 'colores del rayo: propio' },
    amarillo_medico: { k: 9, fuente: 'reglamento', txt: 'Aviso de punto médico (100 m)', nota: 'colores de la cruz: propio' },
    azul_medico: { k: 10, fuente: 'reglamento', txt: 'Punto médico', nota: 'colores de la cruz: propio' },
    azul_radio_medico: { k: 11, fuente: 'reglamento', txt: 'Punto médico con radio (rayo y cruz, RSG26 §3.4)', nota: 'dibujo: propio' },
  };
  // atlas m7sen (1024 × 1024): discos en las filas 0–2; fila 3 = piezas lisas y la placa regional
  const SLOT = {
    disco: k => [(k % 4) * 256, Math.floor(k / 4) * 256, 256, 256],
    placa: [0, 768, 192, 256], metal: [192, 768, 128, 128], blanco: [192, 896, 128, 128], rojo: [320, 768, 128, 128],
    cinta: [320, 896, 128, 128], azul: [448, 768, 128, 128], negro: [448, 896, 128, 128], amarillo: [576, 768, 128, 128],
    tripode: [576, 896, 128, 128], display: [832, 768, 192, 256],
  };
  // atlas m7pan (1024 × 1024): pancartas de 1024 × 128
  const PAN = { nombre: [0, 0, 1024, 128], largada: [0, 128, 1024, 128], llegada: [0, 256, 1024, 128], patro: [0, 384, 1024, 128],
    valla: [0, 512, 512, 128], vallaLisa: [512, 512, 512, 128], dorso: [0, 640, 1024, 128] };

  // ---------- presets y niveles ----------
  // estilo: 'fia' (discos de 70 cm) | 'regional' (placas rectangulares con el disco, como las de hoy) | 'actual' (rallyProps tal cual)
  const BASE = { estilo: 'fia', nivel: 'intermedio', soporte: 'poste', lados: 'ambos', sep: 1.5, arcoLargada: false, arcoLlegada: false,
    pancarta: false, lineas: true, colorLinea: 'blanco', barreras: 'cinta', radio: false, patrocinador: false, reloj: 'estatico', vuelta: true,
    colision: true, patroTexto: '', organizador: 'A.PI.TU.R' };
  const PRESETS = {
    actual: { estilo: 'actual' },
    fia: { estilo: 'fia', nivel: 'completo', soporte: 'poste', sep: 1.5, colorLinea: 'blanco' },
    regional: { estilo: 'regional', nivel: 'intermedio', soporte: 'estaca', sep: 2.5, pancarta: true },
    tierra: { estilo: 'fia', nivel: 'intermedio', soporte: 'tripode', sep: 2.0, colorLinea: 'blanco' },  // propio: trípodes sobre ripio suelto
    nieve: { estilo: 'fia', nivel: 'intermedio', soporte: 'tripode', sep: 2.5, colorLinea: 'rojo' },     // propio: línea roja (la blanca no se ve) y más lejos (cordones de nieve)
    personalizado: { estilo: 'fia', nivel: 'intermedio', soporte: 'poste', sep: 1.5, patrocinador: true, pancarta: true },
  };
  const NIVELES = {
    simple: { lados: 'derecha', arcoLargada: false, arcoLlegada: false, pancarta: false, barreras: 'no', radio: false },
    intermedio: { lados: 'ambos', arcoLargada: false, arcoLlegada: false, barreras: 'cinta', radio: false },
    completo: { lados: 'ambos', arcoLargada: true, barreras: 'vallas', radio: true },
  };
  const ENUM = { estilo: ['fia', 'regional'], nivel: ['simple', 'intermedio', 'completo'], soporte: ['poste', 'tripode', 'estaca'], lados: ['ambos', 'derecha', 'izquierda'],
    barreras: ['no', 'cinta', 'vallas'], colorLinea: ['blanco', 'rojo', 'amarillo', 'azul'], reloj: ['estatico', 'ninguno'] };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // config({ preset, nivel, ...ajustes }) → configuración completa. Orden: base ← preset ← nivel ← ajustes del usuario.
  // preset 'actual' (o desconocido sin ajustes) → { estilo: 'actual' }: app.js usa rallyProps (salida de siempre).
  function config(o) {
    o = o || {}; const pr = PRESETS[o.preset] ? o.preset : 'actual';
    if (pr === 'actual') return { preset: 'actual', estilo: 'actual' };
    const P = PRESETS[pr], nivel = ENUM.nivel.includes(o.nivel) ? o.nivel : P.nivel;
    const c = { ...BASE, ...P, ...NIVELES[nivel], preset: pr, nivel };
    for (const k of Object.keys(BASE)) if (o[k] !== undefined && o[k] !== null && o[k] !== '') {
      if (ENUM[k]) { if (ENUM[k].includes(o[k])) c[k] = o[k]; }
      else if (typeof BASE[k] === 'boolean') c[k] = !!o[k];
      else if (typeof BASE[k] === 'number') { if (Number.isFinite(+o[k])) c[k] = +o[k]; }
      else c[k] = String(o[k]).slice(0, 80);
    }
    c.sep = clamp(c.sep, MED.sepMin, 8);
    return c;
  }

  // ---------- marco del recorrido en d (interpolado) ----------
  function marco(res) {
    const D = res.dist, n = res.n || D.length;
    const idx = d => { let a = 0, b = n - 1; if (d <= D[0]) return [0, 0]; if (d >= D[b]) return [b, 0]; while (b - a > 1) { const m = (a + b) >> 1; if (D[m] <= d) a = m; else b = m; } return [a, (d - D[a]) / ((D[a + 1] - D[a]) || 1)]; };
    return d => {
      const [i, t] = idx(d), j = Math.min(n - 1, i + 1), L = (A, B) => A + (B - A) * t;
      let tx = L(res.T[i][0], res.T[j][0]), ty = L(res.T[i][1], res.T[j][1]); const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const hw = L(res.W[i], res.W[j]) / 2, c = [L(res.C[i][0], res.C[j][0]), L(res.C[i][1], res.C[j][1])];
      const sh = s => res.surfH ? L(res.surfH(i, s), res.surfH(j, s)) : L(res.hs[i], res.hs[j]);
      return { d, i, t, c, tx, ty, hw, h: L(res.hs[i], res.hs[j]), sh };
    };
  }

  // ---------- colocación (datos, sin geometría) ----------
  // Devuelve { objetos, avisos, notas }. Cada objeto: { clase, tipo, id, sentido, d (d de la ida), s (deportiva de su sentido), lado
  // (+1 izquierda / −1 derecha del que maneja), ladoIda, e (m desde el borde de la calzada), x, y, suelo, ... }.
  function colocar(res, cfg, op) {
    op = op || {}; const out = { objetos: [], avisos: [], notas: [] };
    const Z = res && res.zone; if (!Z || !Z.distribucion || !Z.puntos || cfg.estilo === 'actual') return out;
    const T = res.total, F = marco(res);
    const suelo = (d, ladoIda, e, x, y, fr) => { const h = op.suelo ? op.suelo(d, ladoIda, e, x, y) : null; return Number.isFinite(h) ? h : fr.sh(ladoIda * fr.hw); };
    const sentidos = [{ id: 'ida', z: Z, aIda: d => d, dir: 1 }];
    if (cfg.vuelta && ZN && ZN.zonaVuelta) sentidos.push({ id: 'vuelta', z: ZN.zonaVuelta(Z, T), aIda: d => T - d, dir: -1 });
    const lados = cfg.lados === 'ambos' ? [-1, 1] : cfg.lados === 'izquierda' ? [1] : [-1];
    const ubicar = (sen, dS, lado, e) => { // posición al costado: lado relativo al que maneja
      const d = clamp(sen.aIda(dS), 0, T), fr = F(d), ladoIda = lado * sen.dir, nx = -fr.ty, ny = fr.tx, lat = ladoIda * (fr.hw + e);
      const x = fr.c[0] + nx * lat, y = fr.c[1] + ny * lat;
      return { d, x, y, e, lado, ladoIda, hw: fr.hw, suelo: suelo(d, ladoIda, e, x, y, fr), borde: fr.sh(ladoIda * fr.hw), dir: [fr.tx * sen.dir, fr.ty * sen.dir], fr };
    };
    const enRango = d => d >= 0.5 && d <= T - 0.5;
    for (const sen of sentidos) {
      const D = sen.z.distribucion, P = sen.z.puntos, sp = id => D.puntos.find(p => p.id === id);
      // carteles de control
      for (const p of D.puntos) {
        const dS = P[p.id]; if (!Number.isFinite(dS)) continue;
        if (!enRango(sen.aIda(dS))) { out.avisos.push(`${sen.id}: «${TIPOS[p.tipo] ? TIPOS[p.tipo].txt : p.tipo}» queda fuera de la geometría (d = ${dS.toFixed(0)} m): no se pone.`); continue; }
        for (const lado of lados) out.objetos.push({ clase: 'cartel', forma: cfg.estilo === 'regional' ? 'placa' : 'disco', soporte: cfg.soporte, tipo: p.tipo, id: p.id, sentido: sen.id, s: p.s, ...ubicar(sen, dS, lado, cfg.sep) });
      }
      const sOf = id => (sp(id) || {}).s, dOf = s => s + sen.z.pre; // deportiva → d del sentido
      const L = sen.z.distanciaCronometrada;
      // líneas pintadas: largada (reglamento: línea fija, art. 48.2.2), llegada lanzada y STOP (propio: pintadas)
      if (cfg.lineas) for (const [id, s] of [['largada', 0], ['llegada', L], ['stop', sOf('stop')]]) { const d = sen.aIda(dOf(s)); if (Number.isFinite(d) && enRango(d)) out.objetos.push({ clase: 'linea', id, sentido: sen.id, s, d }); }
      // barreras: ±5 m de cada control (CH, largada, STOP), a los dos lados (art. 42.2), detrás de los carteles
      if (cfg.barreras !== 'no') for (const id of ['ch', 'largada', 'stop']) { const s = sOf(id); if (!Number.isFinite(s)) continue;
        for (const lado of [-1, 1]) { const a = sen.aIda(dOf(s - MED.barrera)), b = sen.aIda(dOf(s + MED.barrera));
          if (enRango(a) && enRango(b)) out.objetos.push({ clase: 'barrera', tipo: cfg.barreras, id, sentido: sen.id, s, d0: Math.min(a, b), d1: Math.max(a, b), lado, ladoIda: lado * sen.dir, e: cfg.sep + 1.0 }); } }
      // arcos (opcionales): en la línea de largada / llegada lanzada
      for (const [on, id, s] of [[cfg.arcoLargada, 'largada', 0], [cfg.arcoLlegada, 'llegada', L]]) if (on) { const d = sen.aIda(dOf(s)); if (enRango(d)) out.objetos.push({ clase: 'arco', id, sentido: sen.id, s, d, cara: sen.dir > 0 ? 'ida' : 'vuelta' }); }
      // pancarta liviana con el nombre del tramo, 15 m antes del aviso de control horario (propio)
      if (cfg.pancarta) { const s = Math.max(-sen.z.pre + 8, sOf('aviso_ch') - 15), d = sen.aIda(dOf(s)); if (enRango(d)) out.objetos.push({ clase: 'pancarta', id: 'nombre', sentido: sen.id, s, d, cara: sen.dir > 0 ? 'ida' : 'vuelta' }); }
      // reloj de largada (display estático, el mismo de hoy; M7-D pone el funcional): 1 m después de la línea, a la izquierda
      if (cfg.reloj === 'estatico') { const d = sen.aIda(dOf(1)); if (enRango(d)) out.objetos.push({ clase: 'reloj', id: 'reloj_largada', sentido: sen.id, s: 1, ...ubicar(sen, dOf(1), 1, Math.max(1.6, cfg.sep)) }); }
      // patrocinador: pancarta lateral antes de la largada y en la zona del STOP (RA26 art. 49.2: paneles publicitarios)
      if (cfg.patrocinador) for (const [s, lado] of [[-20, 1], [sOf('stop') - 15, 1]]) { const d = sen.aIda(dOf(s)); if (enRango(d)) out.objetos.push({ clase: 'patro', id: 'patrocinador', sentido: sen.id, s, ...ubicar(sen, dOf(s), lado, cfg.sep + 0.8) }); }
      // puntos de radio / médico (RSG26 §3.4–3.6), un solo lado (derecha del que maneja)
      if (cfg.radio) {
        const R = [];
        R.push({ s: -10, tipo: 'azul_radio_medico', aviso: false, id: 'radio_largada' }); // médico y radio en la largada; los autos llegan detenidos: sin aviso (propio)
        const nInt = Math.max(0, Math.ceil(L / MED.radioCada) - 1);
        for (let k = 1; k <= nInt; k++) R.push({ s: k * L / (nInt + 1), tipo: 'azul_radio', aviso: true, id: 'radio_' + k });
        const st = sOf('stop'); if (Number.isFinite(st)) R.push({ s: st + 8, tipo: 'azul_radio', aviso: false, id: 'radio_stop' });
        if (L >= 15000) out.notas.push('Tramo de 15 km o más: el RSG26 §3.4 pide puntos médicos intermedios a ≤ 10 min de acceso; no se colocan solos (depende de los caminos de acceso).');
        for (const r of R) for (const [s, tipo] of r.aviso ? [[r.s - MED.avisoRadio, r.tipo === 'azul_radio' ? 'amarillo_radio' : 'amarillo_medico'], [r.s, r.tipo]] : [[r.s, r.tipo]]) {
          const d = sen.aIda(dOf(s)); if (!enRango(d)) continue;
          out.objetos.push({ clase: 'cartel', forma: cfg.estilo === 'regional' ? 'placa' : 'disco', soporte: cfg.soporte, tipo, id: r.id, sentido: sen.id, s, ...ubicar(sen, dOf(s), -1, cfg.sep) });
        }
      }
    }
    // deduplicar: arcos y líneas en el mismo lugar (la largada de la vuelta = la llegada de la ida)
    const dd = (cls, tol) => { const L = out.objetos.filter(o => o.clase === cls); for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) if (!L[b].dup && !L[a].dup && Math.abs(L[a].d - L[b].d) < tol) { L[b].dup = true; if (cls === 'arco' || cls === 'pancarta') L[a].cara2 = L[b]; } };
    dd('linea', 1); dd('arco', 3); out.objetos = out.objetos.filter(o => !o.dup);
    return out;
  }

  // ---------- geometría ----------
  const uvRect = (s, W, H, m) => { m = m == null ? 3 : m; return [(s[0] + m) / W, 1 - (s[1] + s[3] - m) / H, (s[0] + s[2] - m) / W, 1 - (s[1] + m) / H]; };
  function constructor(nombreGrupo, wallName) {
    const M = {};
    const get = (k, name, mat, extra) => M[k] || (M[k] = Object.assign({ name, mat, v: [], uv: [], f: [] }, extra || {}));
    return {
      vis: g => get('v' + g, 'BANNERS_M7S_' + g, 'm7sen'), pan: g => get('p' + g, 'BANNERS_M7P_' + g, 'm7pan'),
      col: g => get('c' + g, wallName(), 'm7sen'), colPan: g => get('cp' + g, wallName(), 'm7pan'), lin: g => get('l' + g, 'LINES_M7_' + g, 'm7sen', { noShadow: true }),
      todas: () => Object.values(M).filter(m => m.f.length),
    };
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], pto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // cara de 4 vértices (A B C D en orden) con UV [u0 v0 u1 v1]; la normal visible apunta a n (AC no dibuja el dorso)
  function cara(m, A, B, C, D, uv, n, flipU) {
    const [u0, v0, u1, v1] = uv, b = m.v.length; m.v.push(A, B, C, D);
    if (flipU) m.uv.push([u1, v0], [u0, v0], [u0, v1], [u1, v1]); else m.uv.push([u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    if (pto(cruz(sub(B, A), sub(D, A)), n) >= 0) m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); else m.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]);
  }
  // prisma de sección cuadrada (lado w) entre dos puntos 3D (caños, patas, postes); caras hacia afuera, sin tapas
  function barra(m, a, b, w, uv) {
    const ax = sub(b, a), L = Math.hypot(...ax) || 1, u = ax.map(v => v / L), ref = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let p = cruz(u, ref); const pl = Math.hypot(...p) || 1; p = p.map(v => v / pl); const q = cruz(u, p), h = w / 2;
    const off = (P, i, j) => [P[0] + (p[0] * i + q[0] * j) * h, P[1] + (p[1] * i + q[1] * j) * h, P[2] + (p[2] * i + q[2] * j) * h];
    const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) { const [i0, j0] = cs[k], [i1, j1] = cs[(k + 1) % 4], n = [p[0] * (i0 + i1) + q[0] * (j0 + j1), p[1] * (i0 + i1) + q[1] * (j0 + j1), p[2] * (i0 + i1) + q[2] * (j0 + j1)];
      cara(m, off(a, i0, j0), off(a, i1, j1), off(b, i1, j1), off(b, i0, j0), uv, n); }
  }
  // caja orientada: centro (x, y), eje largo (ux, uy) horizontal, medio largo lx, medio espesor ly, de z0 a z1; uvF = caras grandes
  function caja(m, x, y, ux, uy, lx, ly, z0, z1, uvF, uvS, tapa) {
    const vx = -uy, vy = ux, P = (i, j, z) => [x + ux * lx * i + vx * ly * j, y + uy * lx * i + vy * ly * j, z];
    cara(m, P(-1, 1, z0), P(1, 1, z0), P(1, 1, z1), P(-1, 1, z1), uvF, [vx, vy, 0]); cara(m, P(1, -1, z0), P(-1, -1, z0), P(-1, -1, z1), P(1, -1, z1), uvF, [-vx, -vy, 0]);
    cara(m, P(1, 1, z0), P(1, -1, z0), P(1, -1, z1), P(1, 1, z1), uvS, [ux, uy, 0]); cara(m, P(-1, -1, z0), P(-1, 1, z0), P(-1, 1, z1), P(-1, -1, z1), uvS, [-ux, -uy, 0]);
    if (tapa) cara(m, P(-1, -1, z1), P(1, -1, z1), P(1, 1, z1), P(-1, 1, z1), uvS, [0, 0, 1]);
  }
  // disco de N lados (abanico) mirando a n; UV = círculo del slot (inscripto, con margen)
  function disco(m, C, n, r, slot, N, W, H) {
    N = N || 16; const rt = [-n[1], n[0], 0]; // derecha de quien lo mira (n horizontal hacia el que mira)
    const cx = slot[0] + slot[2] / 2, cy = slot[1] + slot[3] / 2, R = slot[2] / 2 - 4, b = m.v.length;
    m.v.push(C.slice()); m.uv.push([cx / W, 1 - cy / H]);
    for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      m.v.push([C[0] + rt[0] * ca * r, C[1] + rt[1] * ca * r, C[2] + sa * r]); m.uv.push([(cx + ca * R) / W, 1 - (cy - sa * R) / H]); }
    for (let k = 0; k < N; k++) { const i = b + 1 + k, j = b + 1 + (k + 1) % N, A = m.v[b], B = m.v[i], Cc = m.v[j];
      if (pto(cruz(sub(B, A), sub(Cc, A)), n) >= 0) m.f.push([b, i, j]); else m.f.push([b, j, i]); }
  }
  // dorso: el mismo polígono sin textura (gris metal) mirando al otro lado
  function dorso(m, C, n, r, N) { const S = SLOT.metal; disco(m, C, [-n[0], -n[1], 0], r, [S[0], S[1], S[2], S[3]], N, 1024, 1024); }

  // mallas(res, cfg, { suelo, wallCounter }) → { mallas, objetos, avisos, notas, tris }
  function mallas(res, cfg, op) {
    op = op || {}; const C = colocar(res, cfg, op), W = 1024, H = 1024; let nW = 0;
    const wallName = op.wallName || (op.wallCounter ? () => `${op.wallCounter()}WALL` : () => `${9000 + (++nW)}WALL`);
    const K = constructor(null, wallName), F = marco(res), uvS = k => uvRect(SLOT[k], W, H), uvP = k => uvRect(PAN[k], W, H, 2);
    const grupo = d => Math.max(0, Math.floor(d / 400)); // mallas locales: cada 400 m de recorrido (sectores M5, LOD de AC)
    const postes = new Map(); // un caño por lugar (los carteles de ida y vuelta en el mismo punto comparten el caño)
    const suelo = (d, ladoIda, e, x, y) => { const fr = F(d), h = op.suelo ? op.suelo(d, ladoIda, e, x, y) : null; return Number.isFinite(h) ? h : fr.sh(ladoIda * fr.hw); };
    const conCol = cfg.colision !== false;
    for (const o of C.objetos) {
      const g = grupo(o.d != null ? o.d : o.d0);
      if (o.clase === 'cartel') {
        const n = [-o.dir[0], -o.dir[1], 0]; // mira hacia el auto que llega
        const regional = o.forma === 'placa', r = regional ? 0.316 : MED.disco / 2;
        const bajo = regional ? Math.max(o.suelo + 0.25, o.borde + 0.08) : Math.max(o.suelo + MED.alturaBorde, o.borde + MED.sobreCalzada);
        const zc = regional ? bajo + MED.placa[1] - 0.644 : bajo + r; // regional: el círculo de la placa de A.PI.TU.R (220/352 px)
        const top = regional ? bajo + MED.placa[1] : zc + r;
        o.zDisco = zc; o.zBajo = bajo; o.zTop = top;
        const kp = Math.round(o.x * 4) + ',' + Math.round(o.y * 4);
        if (!postes.has(kp)) {
          postes.set(kp, o);
          if (o.soporte === 'tripode') { // trípode de patas finas (visual): 3 patas a 0,45 m, mástil hasta el centro
            const m = K.vis(g), ap = [o.x, o.y, zc - 0.35];
            for (let k = 0; k < 3; k++) { const a = k * 2 * Math.PI / 3 + 0.5, px = o.x + Math.cos(a) * 0.45, py = o.y + Math.sin(a) * 0.45;
              barra(m, [px, py, suelo(o.d, o.ladoIda, o.e, px, py) - 0.03], ap, 0.025, uvS('tripode')); }
            barra(m, ap, [o.x, o.y, top - 0.05], 0.03, uvS('tripode')); o.zBase = Math.min(...[0, 1, 2].map(k => suelo(o.d, o.ladoIda, o.e, o.x + Math.cos(k * 2.094 + 0.5) * 0.45, o.y + Math.sin(k * 2.094 + 0.5) * 0.45)));
          } else { // poste o estaca (con colisión si está pedida: está al costado, nunca en la calzada)
            const m = conCol ? K.col(g) : K.vis(g), w = o.soporte === 'estaca' ? 0.06 : MED.poste;
            caja(m, o.x, o.y, o.dir[0], o.dir[1], w / 2, w / 2, o.suelo - 0.3, top - 0.05, uvS('metal'), uvS('metal'), true); o.zBase = o.suelo - 0.3;
          }
        } else o.zBase = postes.get(kp).zBase;
        const fx = o.x + n[0] * 0.045, fy = o.y + n[1] * 0.045, m = K.vis(g), T = TIPOS[o.tipo] || TIPOS.rojo_stop;
        if (regional) { // placa blanca con el encabezado + el disco delante
          const hw = MED.placa[0] / 2, rt = [-n[1], n[0]];
          const A = [fx - rt[0] * hw, fy - rt[1] * hw], B = [fx + rt[0] * hw, fy + rt[1] * hw]; // A = izquierda de quien lo mira
          cara(m, [A[0], A[1], bajo], [B[0], B[1], bajo], [B[0], B[1], top], [A[0], A[1], top], uvS('placa'), n);
          cara(m, [B[0] - n[0] * 0.01, B[1] - n[1] * 0.01, bajo], [A[0] - n[0] * 0.01, A[1] - n[1] * 0.01, bajo], [A[0] - n[0] * 0.01, A[1] - n[1] * 0.01, top], [B[0] - n[0] * 0.01, B[1] - n[1] * 0.01, top], uvS('metal'), [-n[0], -n[1], 0]);
          disco(m, [fx + n[0] * 0.008, fy + n[1] * 0.008, zc], n, r, SLOT.disco(T.k), 16, W, H);
        } else { disco(m, [fx, fy, zc], n, r, SLOT.disco(T.k), 16, W, H); dorso(m, [fx - n[0] * 0.006, fy - n[1] * 0.006, zc], n, r, 16); }
      } else if (o.clase === 'linea') {
        const fr = F(o.d), m = K.lin(g), sl = cfg.colorLinea === 'rojo' ? 'rojo' : cfg.colorLinea === 'azul' ? 'azul' : cfg.colorLinea === 'amarillo' ? 'amarillo' : 'blanco';
        const nx = -fr.ty, ny = fr.tx, a = MED.linea / 2, N = 8; o.verts = [];
        for (let k = 0; k < N; k++) { const s0 = -fr.hw + 2 * fr.hw * k / N, s1 = -fr.hw + 2 * fr.hw * (k + 1) / N;
          const P = (s, dd) => [fr.c[0] + nx * s + fr.tx * dd, fr.c[1] + ny * s + fr.ty * dd, fr.sh(s) + 0.012];
          cara(m, P(s0, -a), P(s1, -a), P(s1, a), P(s0, a), uvS(sl), [0, 0, 1]); }
      } else if (o.clase === 'barrera') {
        const paso = o.tipo === 'vallas' ? 2.0 : 2.5, nPz = Math.max(1, Math.round((o.d1 - o.d0) / paso)), e = o.e;
        const pt = d => { const fr = F(d), lat = o.ladoIda * (fr.hw + e); const x = fr.c[0] - fr.ty * lat, y = fr.c[1] + fr.tx * lat; return { x, y, z: suelo(d, o.ladoIda, e, x, y), fr }; };
        const Pp = []; for (let k = 0; k <= nPz; k++) Pp.push(pt(o.d0 + (o.d1 - o.d0) * k / nPz)); o.puntos = Pp.map(p => [p.x, p.y, p.z]);
        if (o.tipo === 'cinta') { const mv = K.vis(g); // estacas finas y una cinta roja y blanca a 0,9 m (visual)
          for (const p of Pp) barra(mv, [p.x, p.y, p.z - 0.2], [p.x, p.y, p.z + 1.0], 0.025, uvS('metal'));
          for (let k = 0; k < nPz; k++) { const a = Pp[k], b = Pp[k + 1], nn = [-(b.y - a.y), b.x - a.x, 0];
            for (const sg of [1, -1]) cara(mv, [a.x, a.y, a.z + 0.86], [b.x, b.y, b.z + 0.86], [b.x, b.y, b.z + 0.94], [a.x, a.y, a.z + 0.94], uvS('cinta'), nn.map(v => v * sg)); }
        } else { const mc = conCol ? K.colPan(g) : K.pan(g); // vallas de 2 m × 1 m (paneles publicitarios, RA26 art. 49.2)
          for (let k = 0; k < nPz; k++) { const a = Pp[k], b = Pp[k + 1], L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, z0 = Math.min(a.z, b.z);
            caja(mc, (a.x + b.x) / 2, (a.y + b.y) / 2, ux, uy, L / 2 - 0.02, 0.025, z0 - 0.05, z0 + 1.05, uvP(cfg.patrocinador ? 'valla' : 'vallaLisa'), uvP('dorso'), true); }
        }
      } else if (o.clase === 'arco' || o.clase === 'pancarta') {
        const fr = F(o.d), arco = o.clase === 'arco', nx = -fr.ty, ny = fr.tx, half = fr.hw + (arco ? cfg.sep + 0.6 : Math.max(1.0, cfg.sep) + 0.06); // arco: por fuera del caño de los carteles
        let hr = -Infinity; for (let k = -4; k <= 4; k++) hr = Math.max(hr, fr.sh(fr.hw * k / 4));
        const zb = hr + MED.luzArco, zt = zb + (arco ? 1.0 : 0.9), w = arco ? 0.4 : 0.1; o.luz = zb - hr; o.half = half;
        const postesA = [1, -1].map(sg => { const x = fr.c[0] + nx * sg * half, y = fr.c[1] + ny * sg * half; return { x, y, z: suelo(o.d, sg, half - fr.hw, x, y) }; });
        o.postes = postesA;
        const mc = conCol ? K.col(g) : K.vis(g);
        for (const p of postesA) caja(mc, p.x, p.y, fr.tx, fr.ty, w / 2, w / 2, p.z - 0.3, zt + (arco ? 0.4 : 0), uvS('metal'), uvS('metal'), true);
        const mp = K.pan(g), A = postesA[0], B = postesA[1], nIda = [-fr.tx, -fr.ty, 0], off = w / 2 + 0.01;
        const caraIda = o.cara === 'ida' ? o : o.cara2, caraVta = o.cara === 'vuelta' ? o : o.cara2;
        const slotDe = q => !q ? 'dorso' : q.clase === 'pancarta' ? 'nombre' : q.id === 'largada' ? 'largada' : 'llegada';
        // cara hacia el que llega en la ida (normal −t) y hacia el de la vuelta (+t); el texto se lee de izquierda a derecha en las dos
        cara(mp, [A.x - fr.tx * off, A.y - fr.ty * off, zb], [B.x - fr.tx * off, B.y - fr.ty * off, zb], [B.x - fr.tx * off, B.y - fr.ty * off, zt], [A.x - fr.tx * off, A.y - fr.ty * off, zt], uvP(slotDe(caraIda)), nIda, false);
        cara(mp, [A.x + fr.tx * off, A.y + fr.ty * off, zb], [B.x + fr.tx * off, B.y + fr.ty * off, zb], [B.x + fr.tx * off, B.y + fr.ty * off, zt], [A.x + fr.tx * off, A.y + fr.ty * off, zt], uvP(slotDe(caraVta)), [fr.tx, fr.ty, 0], true);
        if (arco) { const mv = K.vis(g), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2; caja(mv, mx, my, nx, ny, half, 0.2, zt, zt + 0.4, uvS('metal'), uvS('metal'), true); }
      } else if (o.clase === 'reloj') { // display estático (el de hoy: «00:00:00»), sobre un caño; M7-D lo reemplaza por el funcional
        const n = [-o.dir[0], -o.dir[1], 0], rt = [-n[1], n[0]], m = K.vis(g), z0 = Math.max(o.suelo + 1.4, o.borde + 1.2), z1 = z0 + 1.2, hw = 0.45, fx = o.x + n[0] * 0.06, fy = o.y + n[1] * 0.06;
        caja(conCol ? K.col(g) : m, o.x, o.y, o.dir[0], o.dir[1], 0.04, 0.04, o.suelo - 0.3, z0, uvS('metal'), uvS('metal'), true);
        caja(m, o.x, o.y, rt[0], rt[1], hw, 0.05, z0, z1, uvS('negro'), uvS('negro'), true);
        cara(m, [fx - rt[0] * hw, fy - rt[1] * hw, z0], [fx + rt[0] * hw, fy + rt[1] * hw, z0], [fx + rt[0] * hw, fy + rt[1] * hw, z1], [fx - rt[0] * hw, fy - rt[1] * hw, z1], uvS('display'), n);
        o.zBase = o.suelo - 0.3;
      } else if (o.clase === 'patro') { // pancarta lateral de 3 × 0,8 m en dos caños, girada 30° hacia el camino
        const n0 = [-o.dir[0], -o.dir[1]], lat = [-o.dir[1] * o.ladoIda, o.dir[0] * o.ladoIda], ang = 30 * Math.PI / 180;
        const n = [n0[0] * Math.cos(ang) - lat[0] * Math.sin(ang), n0[1] * Math.cos(ang) - lat[1] * Math.sin(ang), 0], rt = [-n[1], n[0]], hw = 1.5;
        const pA = [o.x + rt[0] * hw, o.y + rt[1] * hw], pB = [o.x - rt[0] * hw, o.y - rt[1] * hw], zA = suelo(o.d, o.ladoIda, o.e, pA[0], pA[1]), zB = suelo(o.d, o.ladoIda, o.e, pB[0], pB[1]);
        const z0 = Math.max(zA, zB) + 0.6, z1 = z0 + 0.8, mc = conCol ? K.col(g) : K.vis(g), mp = K.pan(g);
        for (const [p, z] of [[pA, zA], [pB, zB]]) caja(mc, p[0], p[1], rt[0], rt[1], 0.03, 0.03, z - 0.3, z1 + 0.05, uvS('metal'), uvS('metal'), true);
        cara(mp, [pA[0] + n[0] * 0.04, pA[1] + n[1] * 0.04, z0], [pB[0] + n[0] * 0.04, pB[1] + n[1] * 0.04, z0], [pB[0] + n[0] * 0.04, pB[1] + n[1] * 0.04, z1], [pA[0] + n[0] * 0.04, pA[1] + n[1] * 0.04, z1], uvP('patro'), n, true);
        cara(mp, [pB[0] + n[0] * 0.035, pB[1] + n[1] * 0.035, z0], [pA[0] + n[0] * 0.035, pA[1] + n[1] * 0.035, z0], [pA[0] + n[0] * 0.035, pA[1] + n[1] * 0.035, z1], [pB[0] + n[0] * 0.035, pB[1] + n[1] * 0.035, z1], uvP('dorso'), [-n[0], -n[1], 0]);
        o.postesXY = [pA, pB]; o.zBase = Math.min(zA, zB) - 0.3;
      }
    }
    const M = K.todas(); return { mallas: M, objetos: C.objetos, avisos: C.avisos, notas: C.notas, tris: M.reduce((a, m) => a + m.f.length, 0) };
  }

  // ---------- texturas (canvas; símbolos dibujados por código, sin logos de terceros) ----------
  const COL = { amarillo: '#f2c200', rojo: '#c8202a', beige: '#e3cfa5', azul: '#1f5fae', negro: '#151515', blanco: '#f4f4f0', metal: '#8a8d90' };
  function simbolo(x, cx, cy, R, tipo) {
    const ln = (w, c) => { x.lineWidth = w; x.strokeStyle = c; };
    const reloj = c => { ln(R * 0.09, c); x.beginPath(); x.arc(cx, cy, R * 0.55, 0, 6.2832); x.stroke(); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; x.beginPath(); x.moveTo(cx + Math.cos(a) * R * 0.44, cy + Math.sin(a) * R * 0.44); x.lineTo(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52); x.stroke(); }
      x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - R * 0.4); x.moveTo(cx, cy); x.lineTo(cx + R * 0.28, cy + R * 0.08); x.stroke(); };
    const asta = () => { ln(R * 0.06, COL.negro); x.beginPath(); x.moveTo(cx - R * 0.42, cy + R * 0.62); x.lineTo(cx - R * 0.42, cy - R * 0.6); x.stroke(); };
    const bandera = () => { asta(); x.fillStyle = COL.negro; x.beginPath(); x.moveTo(cx - R * 0.42, cy - R * 0.58); x.bezierCurveTo(cx - R * 0.1, cy - R * 0.75, cx + R * 0.15, cy - R * 0.38, cx + R * 0.5, cy - R * 0.52); x.lineTo(cx + R * 0.5, cy + R * 0.02); x.bezierCurveTo(cx + R * 0.15, cy + R * 0.14, cx - R * 0.1, cy - R * 0.2, cx - R * 0.42, cy - R * 0.04); x.closePath(); x.fill(); };
    const cuadros = () => { asta(); const x0 = cx - R * 0.4, y0 = cy - R * 0.58, w = R * 0.9, h = R * 0.58, nx = 6, ny = 4;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { x.fillStyle = (i + j) % 2 ? COL.negro : COL.blanco; x.fillRect(x0 + i * w / nx, y0 + j * h / ny + Math.sin(i / nx * 3) * R * 0.04, w / nx + 0.6, h / ny + 0.6); }
      ln(R * 0.025, COL.negro); x.strokeRect(x0, y0, w, h + R * 0.04); };
    const rayo = (c, dx, k) => { k = k || 1; dx = dx || 0; x.fillStyle = c; x.beginPath(); const P = [[0.12, -0.62], [-0.3, 0.06], [-0.02, 0.06], [-0.16, 0.62], [0.3, -0.12], [0.02, -0.12], [0.16, -0.62]]; P.forEach(([a, b], i) => i ? x.lineTo(cx + dx + a * R * k, cy + b * R * k) : x.moveTo(cx + dx + a * R * k, cy + b * R * k)); x.closePath(); x.fill(); };
    const cruzM = (c, borde, dx, k) => { k = k || 1; const a = R * 0.16 * k, b = R * 0.48 * k, X = cx + (dx || 0); x.fillStyle = c; x.beginPath(); x.rect(X - a, cy - b, 2 * a, 2 * b); x.rect(X - b, cy - a, 2 * b, 2 * a); x.fill(); if (borde) { ln(R * 0.03, borde); x.strokeRect(X - a, cy - b, 2 * a, 2 * b); x.strokeRect(X - b, cy - a, 2 * b, 2 * a); } };
    switch (tipo) {
      case 'amarillo_reloj': case 'rojo_reloj': reloj(COL.negro); break;
      case 'rojo_bandera': bandera(); break;
      case 'amarillo_cuadros': case 'rojo_cuadros': cuadros(); break;
      case 'rojo_stop': x.fillStyle = COL.blanco; x.font = `bold ${Math.round(R * 0.62)}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('STOP', cx, cy + R * 0.04, R * 1.6); break;
      case 'beige': x.save(); x.beginPath(); x.arc(cx, cy, R * 0.92, 0, 6.2832); x.clip(); x.translate(cx, cy); x.rotate(-Math.PI / 4); x.fillStyle = COL.negro; for (const k of [-1, 0, 1]) x.fillRect(-R, k * R * 0.42 - R * 0.09, 2 * R, R * 0.18); x.restore(); break;
      case 'amarillo_radio': rayo(COL.azul); break;
      case 'azul_radio': rayo(COL.blanco); break;
      case 'amarillo_medico': cruzM(COL.blanco, COL.negro); break;
      case 'azul_medico': cruzM(COL.blanco); break;
      case 'azul_radio_medico': rayo(COL.blanco, -R * 0.33, 0.8); cruzM(COL.blanco, null, R * 0.3, 0.75); break;
    }
  }
  const fondoDe = t => t.startsWith('amarillo') ? COL.amarillo : t.startsWith('rojo') ? COL.rojo : t.startsWith('azul') ? COL.azul : COL.beige;
  // atlas de discos y piezas (material m7sen). o: { organizador, emblema (Image opcional) }
  function texturaSenales(doc, o) {
    o = o || {}; const c = doc.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = COL.metal; x.fillRect(0, 0, 1024, 1024);
    for (const [t, T] of Object.entries(TIPOS)) { const [sx, sy] = SLOT.disco(T.k), cx = sx + 128, cy = sy + 128, R = 124;
      x.fillStyle = COL.negro; x.beginPath(); x.arc(cx, cy, R, 0, 6.2832); x.fill(); // borde negro (espesor: propio)
      x.fillStyle = fondoDe(t); x.beginPath(); x.arc(cx, cy, R * 0.93, 0, 6.2832); x.fill(); simbolo(x, cx, cy, R * 0.93, t); }
    const fill = (s, col) => { x.fillStyle = col; x.fillRect(s[0], s[1], s[2], s[3]); };
    fill(SLOT.metal, COL.metal); fill(SLOT.blanco, '#ffffff'); fill(SLOT.rojo, '#c42024'); fill(SLOT.azul, '#1f5fae'); fill(SLOT.negro, '#161616'); fill(SLOT.amarillo, '#f2c200'); fill(SLOT.tripode, '#3a3c3e');
    { const s = SLOT.metal, g = x.createLinearGradient(s[0], 0, s[0] + s[2], 0); g.addColorStop(0, '#7d8083'); g.addColorStop(0.5, '#a3a6a9'); g.addColorStop(1, '#7d8083'); x.fillStyle = g; x.fillRect(s[0], s[1], s[2], s[3]); }
    { const s = SLOT.cinta; for (let k = 0; k < 8; k++) { x.fillStyle = k % 2 ? '#ffffff' : '#d01818'; x.fillRect(s[0] + k * s[2] / 8, s[1], s[2] / 8, s[3]); } }
    { const s = SLOT.placa; x.fillStyle = '#f2f2ef'; x.fillRect(s[0], s[1], s[2], s[3]); x.strokeStyle = '#b9b9b4'; x.lineWidth = 4; x.strokeRect(s[0] + 2, s[1] + 2, s[2] - 4, s[3] - 4);
      if (o.emblema) { try { x.drawImage(o.emblema, s[0] + 8, s[1] + 10, 46, 48); } catch (e) { /* imagen sin cargar: placa sin emblema */ x.fillStyle = '#f2f2ef'; } }
      x.fillStyle = '#151515'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.font = 'bold 26px Arial, sans-serif'; x.fillText(String(o.organizador || '').slice(0, 24), s[0] + (o.emblema ? 58 : 10), s[1] + 40, s[2] - (o.emblema ? 64 : 16)); }
    { const s = SLOT.display; x.fillStyle = '#151515'; x.fillRect(s[0], s[1], s[2], s[3]); x.fillStyle = '#ff2a1a'; x.font = 'bold 40px Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('00:00:00', s[0] + s[2] / 2, s[1] + 128, s[2] - 12); x.fillStyle = '#ddd'; x.font = 'bold 18px Arial, sans-serif'; x.fillText('HORA OFICIAL', s[0] + s[2] / 2, s[1] + 70); x.fillText('CRONOMETRAJE', s[0] + s[2] / 2, s[1] + 190); }
    return c;
  }
  // pancartas (material m7pan). o: { nombre, patroTexto, patroImg (Image opcional) }
  function texturaPancartas(doc, o) {
    o = o || {}; const c = doc.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = '#d8d8d4'; x.fillRect(0, 0, 1024, 1024);
    const banda = (s, fondo, franja, txt, col, chico) => { x.fillStyle = fondo; x.fillRect(s[0], s[1], s[2], s[3]); x.fillStyle = franja; x.fillRect(s[0], s[1], s[2], 10); x.fillRect(s[0], s[1] + s[3] - 10, s[2], 10);
      x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold ${chico ? 44 : 70}px Arial, sans-serif`; x.fillText(txt, s[0] + s[2] / 2, s[1] + s[3] / 2 + (chico ? -14 : 2), s[2] - 40);
      if (chico) { x.font = 'bold 28px Arial, sans-serif'; x.fillText(chico, s[0] + s[2] / 2, s[1] + s[3] / 2 + 30, s[2] - 40); } };
    const nom = String(o.nombre || 'Tramo').toUpperCase().slice(0, 40);
    banda(PAN.nombre, '#ffffff', '#c8102e', nom, '#111');
    banda(PAN.largada, '#c8202a', '#151515', 'LARGADA', '#ffffff', nom);
    banda(PAN.llegada, '#151515', '#f4f4f0', 'LLEGADA', '#ffffff', nom);
    { const s = PAN.patro, t = String(o.patroTexto || '').slice(0, 60); x.fillStyle = '#ffffff'; x.fillRect(s[0], s[1], s[2], s[3]); let x0 = s[0] + 20;
      if (o.patroImg) { const ih = s[3] - 20, iw = Math.min(400, ih * ((o.patroImg.width || 4) / (o.patroImg.height || 1))); try { x.drawImage(o.patroImg, x0, s[1] + 10, iw, ih); x0 += iw + 20; } catch (e) { x0 = s[0] + 20; } }
      x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 62px Arial, sans-serif'; x.fillText(t || 'PATROCINADOR', (x0 + s[0] + s[2]) / 2, s[1] + s[3] / 2 + 2, s[0] + s[2] - x0 - 20); }
    { const s = PAN.valla; x.drawImage(c, PAN.patro[0], PAN.patro[1], PAN.patro[2], PAN.patro[3], s[0], s[1], s[2], s[3]); }
    { const s = PAN.vallaLisa; for (let k = 0; k < 16; k++) { x.fillStyle = k % 2 ? '#ffffff' : '#c8202a'; x.beginPath(); x.moveTo(s[0] + k * 32, s[1]); x.lineTo(s[0] + k * 32 + 32, s[1]); x.lineTo(s[0] + k * 32 + 32 - 20, s[1] + s[3]); x.lineTo(s[0] + k * 32 - 20, s[1] + s[3]); x.closePath(); x.fill(); } }
    { const s = PAN.dorso; x.fillStyle = '#bfc0bd'; x.fillRect(s[0], s[1], s[2], s[3]); }
    return c;
  }

  const API = { VERSION, MED, TIPOS, SLOT, PAN, PRESETS, NIVELES, BASE, ENUM, config, colocar, mallas, marco, texturaSenales, texturaPancartas };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7SENALES = API;
})(typeof window !== 'undefined' ? window : globalThis);
