// =====================================================================
// BIBLIOTECA claude_v1 (Tarea B · 24/11/2026) — módulo NUEVO y autocontenido.
//
// Puente entre el generador y los modelos/texturas de Claude
// (docs/arboles/claude_v1/ + CATALOGO_BIBLIOTECA.json). No toca app.js,
// core.js ni template.html: los ganchos exactos están en
// docs/integracion_20261124/HOOKS_BIBLIOTECA.md.
//
// Qué hace:
//   · carga el catálogo (incrustado por build.py, o fetch de
//     assets/biblioteca/catalogo.json — copia sin modificar del original),
//   · sortea árboles / rocas / ramas por semilla (determinista: mismo rng,
//     mismo resultado), respetando la mezcla del catálogo,
//   · expone RUTAS al impostor L_REN_impostor_LOD2_atlas.png y a los OBJ
//     (solo rutas: el visor pesado es tarea de otro subagente),
//   · aplica las texturas de suelo/vegetación de Claude sobre TEX/TEX_DEFAULT
//     (el generador ya trabaja con canvas: todo el pipeline KN5/RBR las hereda),
//   · exportarMallasZIP(): copia al ZIP sólo las mallas OBJ usadas por el
//     tramo + un manifiesto con posición/tipo/variante/escala/giro
//     (regla de peso del catálogo: el generador <2 MB extra, lo pesado va al ZIP).
//
// Sin dependencias nuevas. Estilo del repo: script global (build.py lo
// concatena dentro de <script>), igual que exportkit.js / rgmask.js.
// =====================================================================
const BIBLIOTECA = (() => {
  'use strict';

  // ---------- Rutas base ----------
  // Origen (solo lectura: lo edita Claude). Copia servida estáticamente: assets/biblioteca/.
  const BASE_ORIGEN = 'docs/arboles/claude_v1/';
  const BASE_ASSETS = 'assets/biblioteca/';

  // ---------- Datos incrustados por build.py (opcional, ver HOOKS_BIBLIOTECA.md) ----------
  // El catálogo es chico (~6 KB): conviene SIEMPRE incrustarlo para que la app funcione
  // también abriendo index.html por file://. Las mallas son pesadas (~3 MB): por defecto NO
  // se incrustan (regla de peso) y el export las baja con fetch cuando la app se sirve por
  // HTTP; el placeholder queda listo por si algún día hace falta el modo file:// completo.
  const EMB = {
    catalogo: /*CATALOGO_BIBLIOTECA*/null,
    mallas: /*MALLAS_BIBLIOTECA*/null,
  };

  // ---------- Estado ----------
  let _cat = null;          // catálogo cargado (objeto JSON tal cual)
  let _catFuente = null;    // 'incrustado' | 'assets' | 'origen'
  let _cargando = null;     // promesa en curso (para no pedir dos veces)
  // El catálogo incrustado se activa SÍNCRONAMENTE al cargar el módulo:
  // generate() puede correr antes que el cargarCatalogo() async de photoReady
  // y buildTrees necesita listo()===true desde el primer instante (sin esto,
  // la primera exportación salió sin instancias: run_20261124_185930).
  if (EMB.catalogo && typeof EMB.catalogo === 'object') { _cat = EMB.catalogo; _catFuente = 'incrustado'; }

  // ---------- PRNG determinista (mulberry32) ----------
  // Igual filosofía que TEX_SEEDS en app.js: nada de Math.random suelto; con la misma
  // semilla el sorteo da exactamente el mismo árbol/roca/rama (los tramos son reproducibles).
  function rngDe(semilla) {
    let a = (semilla == null ? 0 : semilla) >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const R0 = rngDe(20261124); // rng compartido de reserva si el llamador no pasa uno

  // ---------- Tablas de variantes (MEDIDAS hoy de los .obj de docs/arboles/claude_v1/) ----------
  // Los nombres de los sub-objetos dentro de cada OBJ (verificados con `grep '^o '`):
  //   L_REN:  L_REN_20XX_tronco / _ramas_secas / _hojas  (8 vivas 2000–2007 + 2 secas 2100–2101)
  //   L_ADU:  L_ADU_40X_tronco / _hojas · NIRE: NIRE_30X_tallos / _hojas
  //   ARB:    ARB_60X_tallos / _hojas · L_CAI: L_CAI_300X · Rocas: P#_<tipo>_v#
  // matas_troncos de L_REN: estimación medida sobre el OBJ (cluster de vértices por encima
  // de la base de la mata, z>2,5 m): las variantes son matas de 1 a 3 troncos medibles de
  // esta forma; el script lren4.py reparte n∈[1..5]. Confirmar con Claude el conteo exacto.
  const ARBOLES = {
    L_REN: { archivo: 'L_REN_v5_10variantes.obj', mtl: 'L_REN_v5_10variantes.mtl',
      vivas: [2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007], secas: [2100, 2101],
      matas: { 2000: 1, 2001: 2, 2002: 2, 2003: 1, 2004: 2, 2005: 1, 2006: 1, 2007: 1, 2100: 3, 2101: 2 },
      sufijos: ['tronco', 'ramas_secas', 'hojas'] },
    L_ADU: { archivo: 'L_ADU_v1_2variantes.obj', mtl: 'L_ADU_v1_2variantes.mtl',
      variantes: [400, 401], sufijos: ['tronco', 'hojas'] },
    NIRE: { archivo: 'NIRE_v1_4variantes.obj', mtl: 'NIRE_v1_4variantes.mtl',
      variantes: [300, 301, 302, 303], sufijos: ['tallos', 'hojas'] },
    ARB: { archivo: 'ARB_v1_4variantes.obj', mtl: 'ARB_v1_4variantes.mtl',
      variantes: [600, 601, 602, 603], sufijos: ['tallos', 'hojas'] },
    L_CAI: { archivo: 'L_CAI_v1_4variantes.obj', mtl: 'L_CAI_v1_4variantes.mtl',
      variantes: [3000, 3001, 3002, 3003], sufijos: [] },
  };
  // Mezcla al pie del cordón (catálogo rocas.tipos.*.mezcla_pie_cordon). El peso se lee del
  // catálogo; si no hay catálogo se usan estos mismos valores (son los del claude_v1 de hoy).
  const ROCAS = {
    P1_bloque_anguloso: { archivo: 'ROCAS_P1_bloque_anguloso.obj', mtl: 'ROCAS_P1_bloque_anguloso.mtl', mezcla: 0.05, tam_m: [0.4, 0.65], solo_borde: true },
    P2_canto_redondeado: { archivo: 'ROCAS_P2_canto_redondeado.obj', mtl: 'ROCAS_P2_canto_redondeado.mtl', mezcla: 0.12, tam_m: [0.15, 0.28], solo_borde: false },
    P3_laja_plana: { archivo: 'ROCAS_P3_laja_plana.obj', mtl: 'ROCAS_P3_laja_plana.mtl', mezcla: 0.08, tam_m: [0.3, 0.5], solo_borde: true },
    P4_piedra_partida: { archivo: 'ROCAS_P4_piedra_partida.obj', mtl: 'ROCAS_P4_piedra_partida.mtl', mezcla: 0.25, tam_m: [0.12, 0.22], solo_borde: false },
    P5_piedrita: { archivo: 'ROCAS_P5_piedrita.obj', mtl: 'ROCAS_P5_piedrita.mtl', mezcla: 0.5, tam_m: [0.05, 0.1], solo_borde: false },
  };
  // Suelo según catálogo texturas_suelo (clave → archivo albedo (+ normal si existe)).
  const SUELO = {
    cuneta: ['cuneta_tierra_ramitas_7013_albedo.png', 'cuneta_tierra_ramitas_7013_normal.png'],
    cordon: ['cordon_ripio_7040_albedo.png', 'cordon_ripio_7040_normal.png'],
    pasto: ['pasto_verde_7022_albedo.png', 'pasto_verde_7022_normal.png'],
    suelo_bosque: ['suelo_bosque_hojarasca_albedo.png', 'suelo_bosque_hojarasca_normal.png'],
    // La revisión docs/texturas/REVISION_CLAUDE_ENTORNO_Y_HORIZONTE_20261124.md rechazó las
    // v5 del subagente anterior: estas texturas de Claude pasan a usarse DIRECTO, sin re-proceso.
  };
  const VEGETACION_TEX = {
    L_REN: { corteza: 'lenga_corteza_v2_albedo.png', corteza_seca: 'lenga_seca_corteza_albedo.png', hojas: 'lenga_hojas_v2_atlas_2x2.png', lod2: 'L_REN_impostor_LOD2_atlas.png' },
  };

  // ---------- Utilidades ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // Catálogo con reserva: lo que sale del JSON manda; si no hay JSON, valen las tablas de arriba
  // (que son los mismos números del claude_v1 de hoy) y la app no se bloquea.
  function catRocas() {
    const T = _cat && _cat.rocas && _cat.rocas.tipos;
    return Object.keys(ROCAS).reduce((o, t) => {
      const c = T && T[t];
      o[t] = {
        ...ROCAS[t],
        mezcla: c && typeof c.mezcla_pie_cordon === 'number' ? c.mezcla_pie_cordon : ROCAS[t].mezcla,
        tam_m: c && c.tam_m ? c.tam_m.slice() : ROCAS[t].tam_m,
        archivo: c && c.archivo ? c.archivo : ROCAS[t].archivo,
        solo_borde: c && c.solo ? true : ROCAS[t].solo_borde,
      };
      return o;
    }, {});
  }
  function catL_REN() {
    const V = _cat && _cat.vegetacion && _cat.vegetacion.L_REN;
    const reg = V && V.reglas;
    return {
      ...ARBOLES.L_REN,
      secas_pct: 0, // 08/12 (Lucas otra vez: árboles pelados feos) 4 % -> 0; // 03/12 (Lucas: no le gustan los árboles pelados): 12 % -> 4 %
      ramas: reg && reg.ramas_hacia_camino ? reg.ramas_hacia_camino : [0, 3],
      ramas_largo_m: reg && reg.ramas_largo_m ? reg.ramas_largo_m : [1.5, 3.2],
      ramas_altura_m: reg && reg.ramas_altura_m ? reg.ramas_altura_m : [1, 3],
      ramas_colision: reg && reg.ramas_colision != null ? reg.ramas_colision : false,
      altura_m: V && V.altura_m ? V.altura_m.slice() : [6, 14],
    };
  }

  // =====================================================================
  // Carga del catálogo
  // =====================================================================
  async function cargarCatalogo() {
    if (_cat) return _cat;
    if (_cargando) return _cargando;
    _cargando = (async () => {
      // 1) incrustado por build.py (funciona por file:// y http)
      if (EMB.catalogo && typeof EMB.catalogo === 'object') { _cat = EMB.catalogo; _catFuente = 'incrustado'; return _cat; }
      // 2) copia servida estáticamente (assets/biblioteca/catalogo.json, copia fiel del original)
      for (const [fuente, url] of [['assets', BASE_ASSETS + 'catalogo.json'], ['origen', BASE_ORIGEN + 'CATALOGO_BIBLIOTECA.json']]) {
        try {
          const r = await fetch(url, { cache: 'no-store' });
          if (r.ok) { _cat = await r.json(); _catFuente = fuente; return _cat; }
        } catch (e) { /* file:// lo corta: seguimos con la siguiente fuente */ }
      }
      // 3) sin catálogo: NO se tira un error que frene la generación; se avisa y se siguen las
      //    tablas de reserva (mismos números). reporte() lo marca para que se vea en la UI.
      console.warn('BIBLIOTECA: sin catálogo (ni incrustado ni fetch). Uso las tablas de reserva de claude_v1.');
      _cat = null; _catFuente = 'reserva';
      return null;
    })();
    const r = await _cargando;
    _cargando = null;
    return r;
  }

  function listo() { return !!_cat || _catFuente === 'reserva'; } // lista para sortear (con o sin JSON)
  function catalogo() { return _cat; }
  function fuente() { return _catFuente; }

  // =====================================================================
  // Sorteos por semilla (todos deterministas con el rng que entra)
  // =====================================================================

  // Árbol de un tipo del catálogo → {tipo, variante, obj, escala, giro, matas_troncos, seca, altura_m}
  //   tipo  = 'L_REN' (renoval, matas 1–5 troncos, 12 % secas) | 'L_ADU' (claros) |
  //           'NIRE' (bordes/laderas) | 'ARB' (estepa) | 'L_CAI' (caídos)
  //   escala = multiplicador del OBJ (0,8–1,2); altura_m = altura objetivo dentro del rango del catálogo
  //   giro  = 0–360°; matas_troncos = troncos de esa variante (L_REN); seca = bool (L_REN)
  // 09/12 (test242/243): 2000 y 2004 tienen todas las hojas arriba de 5,6–6,9 m sobre un palo pelado (paraguas): fuera del sorteo.
  const L_REN_PARAGUAS = new Set([2000, 2004, '2000', '2004']);
  function sortearArbol(tipo, rng, op) {
    const R = rng || R0;
    const A = ARBOLES[tipo];
    if (!A) throw new Error('BIBLIOTECA.sortearArbol: tipo desconocido ' + tipo + ' (usá ' + Object.keys(ARBOLES).join(', ') + ')');
    if (tipo === 'L_REN') {
      const C = catL_REN();
      const seca = op && op.seca != null ? !!op.seca && C.secas.length > 0 : R() < C.secas_pct / 100; // op.seca: castores
      const vivas = C.vivas.filter(v => !L_REN_PARAGUAS.has(v)), pool = seca ? C.secas : vivas.length ? vivas : C.vivas;
      const variante = pool[Math.floor(R() * pool.length)];
      return { tipo, variante, obj: 'L_REN_' + variante, escala: +(0.8 + R() * 0.4).toFixed(3), giro: +(R() * 360).toFixed(1),
        matas_troncos: C.matas[variante] || 1 + Math.floor(R() * 5), seca, altura_m: +(lerp(C.altura_m[0], C.altura_m[1], R())).toFixed(2) };
    }
    const variante = A.variantes[Math.floor(R() * A.variantes.length)];
    const V = _cat && _cat.vegetacion && _cat.vegetacion[tipo];
    const alt = V && V.altura_m ? V.altura_m : [2, 6];
    return { tipo, variante, obj: tipo + '_' + variante, escala: +(0.8 + R() * 0.4).toFixed(3), giro: +(R() * 360).toFixed(1),
      matas_troncos: tipo === 'ARB' ? 1 + Math.floor(R() * 3) : 1, seca: false, altura_m: +(lerp(alt[0], alt[1], R())).toFixed(2) };
  }

  // Roca → {tipo, variante, obj, giro, escala, inclinacion, enterrado_pct, tam_m, colision}
  //   zona = 'cuneta' | 'cordón' | 'campo' (o cualquier otra = campo). La mezcla del catálogo
  //   (P5 50 %, P4 25 %, P2 12 %, P3 8 %, P1 5 %) vale al pie del cordón; en campo se renormaliza
  //   SIN P1/P3 (regla: P1 y P3 grandes solo en cuneta/cordón). sorteo_por_semilla del catálogo:
  //   giro 0–360, escala ×0,7–1,4, inclinación ±15°, ~25 % enterrada.
  //   colision: las piedras grandes (>20 cm reales) llevan colisión convexa simple.
  function sortearRoca(rng, zona) {
    const R = rng || R0;
    const enBorde = zona === 'cuneta' || zona === 'cordón' || zona === 'cordon' || zona === 'borde';
    const T = catRocas();
    let pool = Object.keys(T);
    if (!enBorde) pool = pool.filter(t => !T[t].solo_borde);          // P1 y P3 solo en cuneta/cordón
    const total = pool.reduce((a, t) => a + T[t].mezcla, 0);
    let u = R() * total, tipo = pool[pool.length - 1];
    for (const t of pool) { u -= T[t].mezcla; if (u <= 0) { tipo = t; break; } }
    const D = T[tipo], tamBase = lerp(D.tam_m[0], D.tam_m[1], R()), escala = +(0.7 + R() * 0.7).toFixed(3);
    const tam = tamBase * escala;                                     // tamaño real con la escala aplicada
    const enterrado = Math.round(clamp(25 + (R() - 0.5) * 30, 5, 45)); // ~25 % del catálogo, con jitter
    const variante = 1 + Math.floor(R() * 3);                         // cada OBJ trae 3 variantes (v1–v3)
    return { tipo, variante, obj: tipo + '_v' + variante, giro: +(R() * 360).toFixed(1), escala,
      inclinacion: +(-15 + R() * 30).toFixed(1), enterrado_pct: enterrado, tam_m: +tam.toFixed(3),
      colision: tam > 0.2 };                                          // >20 cm ⇒ colisión convexa simple
  }

  // Ramas hacia el camino → lista de 0..3 ramas {largo_m, altura_m, azimut_deg, colision:false}.
  // Catálogo: ramas_hacia_camino [0,3], largo 1,5–3,2 m, a 1–3 m de alto.
  // DECISIÓN DE LUCAS (16:53): las ramas NO llevan colisión ni golpe → colision:false siempre;
  // quien arma la geometría no debe agregarlas a ninguna malla WALL.
  function sortearRamas(rng) {
    const R = rng || R0, C = catL_REN();
    const n = clamp(C.ramas[0], 0, 3) + Math.floor(R() * (clamp(C.ramas[1], 0, 3) - clamp(C.ramas[0], 0, 3) + 1));
    const out = [];
    for (let k = 0; k < n; k++) out.push({
      largo_m: +(lerp(C.ramas_largo_m[0], C.ramas_largo_m[1], R())).toFixed(2),
      altura_m: +(lerp(C.ramas_altura_m[0], C.ramas_altura_m[1], R())).toFixed(2),
      azimut_deg: +(R() * 360).toFixed(1),
      colision: false, // decisión de Lucas 16:53: sin colisión ni golpe
    });
    return out;
  }

  // Control de la mezcla de rocas: prueba con n sorteos y devuelve el histograma (para validar
  // que P5 50 % / P4 25 % / P2 12 % / P3 8 % / P1 5 % sale como el catálogo, y que en campo
  // desaparecen P1/P3). Uso en consola: BIBLIOTECA.probarSorteo(2000).
  function probarSorteo(n, semilla) {
    const R = rngDe(semilla == null ? 7 : semilla), N = n || 2000, res = { borde: {}, campo: {} };
    for (const zona of ['borde', 'campo']) for (let k = 0; k < N; k++) {
      const t = sortearRoca(R, zona === 'borde' ? 'cordón' : 'campo').tipo;
      res[zona][t] = (res[zona][t] || 0) + 1;
    }
    for (const zona of Object.keys(res)) for (const t of Object.keys(res[zona])) res[zona][t] = +(100 * res[zona][t] / N).toFixed(1);
    return res;
  }

  // Demo de un tramo chico (para consola / pruebas): árboles L_REN + rocas + ramas.
  function demo(semilla) {
    const R = rngDe(semilla == null ? 1 : semilla), out = { arboles: [], rocas: [], ramas: [] };
    for (let k = 0; k < 12; k++) { const a = sortearArbol('L_REN', R); a.ramas = sortearRamas(R); out.arboles.push(a); }
    for (let k = 0; k < 20; k++) out.rocas.push(sortearRoca(R, k % 3 ? 'cordón' : 'campo'));
    return out;
  }

  // =====================================================================
  // Rutas para el visor (SOLO rutas: el visor pesado es tarea de otro)
  // =====================================================================
  function rutaObj(tipo) { const A = ARBOLES[tipo] || (ROCAS[tipo] ? { archivo: ROCAS[tipo].archivo } : null); return A ? BASE_ORIGEN + A.archivo : null; }
  function rutaMtl(tipo) { const A = ARBOLES[tipo] || (ROCAS[tipo] ? { mtl: ROCAS[tipo].mtl } : null); return A && A.mtl ? BASE_ORIGEN + A.mtl : null; }
  function rutaTextura(nombre) { return BASE_ASSETS + nombre; } // UX F (10/12): versionado primero; canvasDe cae al origen local si falta
  function impostor() { return BASE_ASSETS + 'L_REN_impostor_LOD2_atlas.png'; } // lámina lejana del renoval (LOD2)
  // Sub-objetos de una variante dentro del OBJ (el visor puede cargar solo esos):
  function objetosVariante(tipo, variante) {
    const A = ARBOLES[tipo];
    if (tipo === 'L_CAI') return ['L_CAI_' + variante];
    if (tipo === 'L_REN') return A.sufijos.map(s => 'L_REN_' + variante + '_' + s);
    if (ROCAS[tipo]) return [tipo + '_v' + variante];
    return (A && A.sufijos || []).map(s => tipo + '_' + variante + '_' + s);
  }
  // Tipos de la vegetación nueva y su rol (para el panel / documentación):
  function rolesVegetacion() {
    return {
      L_REN: 'renoval: matas de 1 a 5 troncos, 12 % secas, 0–3 ramas hacia el camino',
      L_ADU: 'claros y praderas (árbol adulto, 10–15 % de los ejemplares)',
      NIRE: 'bordes abiertos y laderas (arbusto alto 2,2–4,5 m)',
      ARB: 'estepa: calafate / mata negra (0,5–1,5 m)',
      L_CAI: 'troncos caídos en el suelo del bosque (2,5–8 m)',
    };
  }

  // =====================================================================
  // Texturas de Claude → canvas (el generador trabaja con canvas: el visor,
  // el KN5 y el paquete RBR heredan todo lo que se ponga en TEX/TEX_DEFAULT)
  // =====================================================================
  function canvasDe(url) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); res(c); };
      im.onerror = () => { if (url.indexOf(BASE_ASSETS) === 0) { canvasDe(BASE_ORIGEN + url.slice(BASE_ASSETS.length)).then(res, rej); return; } rej(new Error('BIBLIOTECA: no se pudo cargar ' + url)); };
      im.src = url;
    });
  }

  // Aplica las texturas de SUELO del catálogo sobre TEX/TEX_DEFAULT (llamar DESPUÉS de que
  // photoReady terminó de armar las suyas; ver HOOKS_BIBLIOTECA.md §2):
  //   cuneta (ditch*, tierra con ramitas 7013) · cordón/ripio (loose 7040) · pasto (grass 7022)
  //   · suelo de bosque (forest, hojarasca) · rocas (rock/boulder con 7006 y 7013).
  // La revisión de 24/11 pidió usarlas DIRECTO: sin re-tinte ni re-escala, tal cual la pintó Claude.
  // UX M3 (paso 0): cargas de texturas en curso. photoReady las espera (con tope): antes terminaban cuando podían y, si eso era DESPUÉS de que la
  // primera generación aplicara las del preset, pisaban pasto, bosque y borde (la vista 3D y el KN5 salían distintos entre corridas iguales)
  const _cargas = [];
  const anotar = f => (...a) => { const p = f(...a); _cargas.push(p.catch(() => null)); return p; };
  async function texturasListas(ms = 30000) { let t = null; const todas = (async () => { await cargarCatalogo(); await new Promise(r => setTimeout(r, 0)); await Promise.all(_cargas); return true; })();
    try { return await Promise.race([todas, new Promise(r => { t = setTimeout(() => r(false), ms); })]); } finally { clearTimeout(t); } }
  async function aplicarTexturasSuelo(TEX, TEX_DEFAULT) {
    if (!TEX) throw new Error('BIBLIOTECA.aplicarTexturasSuelo: falta TEX');
    const puesta = (claves, par) => (async () => {
      const alb = await canvasDe(rutaTextura(par[0])).catch(() => null); if (!alb) return false;
      for (const k of claves) { TEX[k] = TEX_DEFAULT[k] = alb; }
      if (par[1]) { const nor = await canvasDe(rutaTextura(par[1])).catch(() => null); if (nor) for (const k of claves) TEX[k].__normal = nor; } // hasNormal() del export lo toma
      return true;
    })();
    const out = {};
    out.cuneta = await puesta(['ditchside', 'ditchmud', 'ditchrock', 'ditchwall', 'ditch', 'ditchbot'], SUELO.cuneta);
    out.cordon = await puesta(['loose'], SUELO.cordon);          // cordón en triángulo y banquina de ripio
    out.pasto = await puesta(['grass'], SUELO.pasto);            // pasto verde (Parque Nacional)
    out.suelo_bosque = await puesta(['forest'], SUELO.suelo_bosque);
    // rocas: las dos piedras del catálogo. El generador ya mapea por UV caja (core.js buildRocks
    // y ROCKS_side en app.js usan uv [(X+1)/2 …]); el triplanar completo es del pipeline de destino.
    out.roca_grande = await puesta(['boulder', 'rock'], ['roca_piedra_grande_7006_albedo.png', 'roca_piedra_grande_7006_normal.png']);
    out.roca_gris = null; // roca_gris_7013 queda como segunda opción del material bib_roca_gris (export)
    // verge (franja de transición camino→pasto) se deriva de grass+loose: si cambiaron, se regenera
    if (typeof makeVergeTex === 'function' && out.pasto) { TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); }
    return out; // {cuneta: true/false, ...} para loguear qué se pudo poner
  }

  // Aplica las texturas de VEGETACIÓN (corteza v2, hojas v2, corteza seca). Reemplaza los
  // canvas procedurales TEX.bark / TEX.leaves; los materiales nuevos de las mallas OBJ
  // (bib_corteza, bib_hojas, bib_corteza_seca) salen de acá.
  async function aplicarTexturasVegetacion(TEX, TEX_DEFAULT) {
    if (!TEX) throw new Error('BIBLIOTECA.aplicarTexturasVegetacion: falta TEX');
    const T = VEGETACION_TEX.L_REN, out = {};
    const alb = await canvasDe(rutaTextura(T.corteza)).catch(() => null);
    if (alb) { TEX.bark = TEX_DEFAULT.bark = alb; out.corteza = true;
      // En claude_v1 la corteza v2 no trae normal propia; la v1 (lenga_corteza_normal.png) sí existe
      // y es la misma corteza: se usa para el relieve fino (hasNormal() del export la toma).
      const nor = await canvasDe(rutaTextura('lenga_corteza_normal.png')).catch(() => null);
      if (nor) TEX.bark.__normal = nor; }
    const hojas = await canvasDe(rutaTextura(T.hojas)).catch(() => null);
    if (hojas && !(TEX.leaves && TEX.leaves.__v3)) { TEX.leaves = TEX_DEFAULT.leaves = hojas; out.hojas = true; } // 03/12: el atlas v3 (copas llenas) manda // atlas 2×2 del script hojas2.py
    const seca = await canvasDe(rutaTextura(T.corteza_seca)).catch(() => null);
    if (seca) { TEX.bark_seca = TEX_DEFAULT.bark_seca = seca; out.corteza_seca = true; } // 12 % secas
    return out;
  }

  // =====================================================================
  // Bytes de las mallas (para exportarMallasZIP)
  // =====================================================================
  async function bytesDe(archivo) {
    if (EMB.mallas && EMB.mallas[archivo]) { // incrustado por build.py (modo file:// completo)
      const bin = atob(EMB.mallas[archivo]), out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    for (const base of [BASE_ASSETS, BASE_ORIGEN]) { // served over http: fetch directo al origen (assets primero, origen como fallback)
      try { const r = await fetch(base + archivo, { cache: 'no-store' }); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch (e) { }
    }
    return null;
  }

  // =====================================================================
  // FUSIÓN OBJ → mallas del tramo (KN5 / paquete RBR). AC no lee .obj sueltos:
  // las instancias de la Biblioteca se FUSIONAN como geometría del tramo,
  // agrupadas por material (misma clave 'bark'/'leaves'/'rock' que usa el
  // generador, que ya lleva las texturas de Claude). LOD: cerca del camino
  // (dr <= fullDist) geometría completa; lejos queda el bosque procedural
  // existente (láminas), así el KN5 no explota en vértices.
  // =====================================================================
  const _objCache = new Map();
  function parseOBJ(texto) {
    // OBJ con índices GLOBALES (Blender): listas compartidas V/N/UV y, por objeto,
    // solo las caras con índices globales. La fusión arma el mapa local por objeto.
    const out = { objetos: {}, orden: [], V: [], N: [], UV: [] };
    let cur = null;
    const mk = () => ({ mat: '', f: [], fn: [], ft: [] });
    for (const lineaRaw of texto.split(/\r?\n/)) {
      const linea = lineaRaw.trim();
      if (!linea || linea[0] === '#') continue;
      const sp = linea.indexOf(' ');
      const k = sp < 0 ? linea : linea.slice(0, sp), r = sp < 0 ? '' : linea.slice(sp + 1);
      if (k === 'o' || k === 'g') { cur = r || (k + out.orden.length); if (!out.objetos[cur]) { out.objetos[cur] = mk(); out.orden.push(cur); } continue; }
      if (k === 'usemtl') { if (cur && out.objetos[cur]) out.objetos[cur].mat = r.trim(); continue; }
      if (k === 'v') { const p = r.split(/\s+/).map(Number); out.V.push([p[0], p[1], p[2]]); continue; }
      if (k === 'vn') { const p = r.split(/\s+/).map(Number); out.N.push([p[0], p[1], p[2]]); continue; }
      if (k === 'vt') { const p = r.split(/\s+/).map(Number); out.UV.push([p[0], p[1]]); continue; }
      if (k === 'f' && cur) {
        const t = r.split(/\s+/), f = [], fn = [], ft = [];
        for (const tok of t) {
          const parts = tok.split('/');
          const vi = parseInt(parts[0], 10); f.push(vi < 0 ? out.V.length + vi : vi - 1);
          if (parts[1]) { const ti = parseInt(parts[1], 10); ft.push(ti < 0 ? out.UV.length + ti : ti - 1); }
          if (parts[2]) { const ni = parseInt(parts[2], 10); fn.push(ni < 0 ? out.N.length + ni : ni - 1); }
        }
        // abanico (los OBJ de Blender salen triangulados; por si vienen quads/poligonos)
        const obj = out.objetos[cur];
        for (let q = 1; q + 1 < f.length; q++) { obj.f.push([f[0], f[q], f[q + 1]]); if (fn.length === f.length) obj.fn.push([fn[0], fn[q], fn[q + 1]]); if (ft.length === f.length) obj.ft.push([ft[0], ft[q], ft[q + 1]]); }
        continue;
      }
    }
    return out;
  }
  async function objDe(archivo) {
    if (_objCache.has(archivo)) return _objCache.get(archivo);
    const bytes = await bytesDe(archivo);
    const obj = bytes ? parseOBJ(new TextDecoder().decode(bytes)) : null;
    _objCache.set(archivo, obj);
    return obj;
  }
  // rol de cada sub-objeto: corteza/tallos/ramas → 'bark'; hojas → 'leaves'; rocas → 'rock'
  function matDe(nombreObj, matMtl) {
    const s = (nombreObj + ' ' + (matMtl || '')).toLowerCase();
    if (/hoja|leaf|foli/.test(s)) return 'leaves';
    if (/roca|rock|piedra|stone/.test(s)) return 'rock';
    return 'bark'; // tronco, tallos, ramas, corteza
  }
  const LEAF_SCALE = 2.3;
  // VEG-05 (13/12/2026): el tope de 400 era UNO para todo (rocas, troncos caídos y árboles) y las rocas del cordón
  // (dr 5–8 m) entraban primero; buildTrees, en cambio, deja de dibujar su versión procedural en los 400 árboles más
  // cercanos ⇒ los árboles que quedaban afuera de la fusión no tenían geometría (hueco junto al camino).
  // Ahora: árboles con su propio tope y, si buildTrees los marcó (full: 1), se fusionan EXACTAMENTE esos (los que no
  // dibujó); rocas y troncos caídos (L_CAI) van aparte, con su tope (otrosMax, por defecto el mismo número).
  // Prueba: tests/veg05_veg01_arboles.test.js.
  function seleccionCercana(inst, fullDist, fullMax, otrosMax) {
    const esArbol = i => !!ARBOLES[i.tipo] && i.tipo !== 'L_CAI', porDr = (a, b) => a.dr - b.dr;
    const cerca = inst.filter(i => i && i.dr != null && i.dr <= fullDist);
    const arb = cerca.filter(esArbol), otros = cerca.filter(i => !esArbol(i));
    const marcados = inst.some(i => i && esArbol(i) && i.full != null);
    const arbSel = marcados ? arb.filter(i => i.full === 1) : arb.sort(porDr).slice(0, fullMax);
    return arbSel.concat(otros.sort(porDr).slice(0, otrosMax != null ? otrosMax : fullMax));
  }
  async function instanciasAMallas(tramo, opts) {
    const o = opts || {}, fullDist = o.fullDist != null ? o.fullDist : 40, fullMax = o.fullMax != null ? o.fullMax : 400;
    // 09/12 (Lucas): árboles inclinados por el viento dominante del oeste y barba de viejo (Usnea) colgando de las ramas.
    const LEAN = Math.max(0, Math.min(1.5, +o.lean || 0)), WAZ = o.windAz != null ? +o.windAz : 0, WX = Math.cos(WAZ), WY = Math.sin(WAZ);
    const USN = Math.max(0, Math.min(2, +o.usnea || 0)), USN_DENS = { L_ADU: 1, L_SEC: 1.3, L_REN: 0.55, NIRE: 0.7, L_CAI: 0 };
    const inst = ((tramo && tramo.bibInstancias) || []).filter(i => i && !i.tapada); // UX M5: tapada = quedó debajo del camino al moverlo en el editor (el visor también la saca)
    if (!inst.length) return { meshes: [], fusionadas: 0, lejos: 0, faltantes: [] };
    // cerca del camino, las más cercanas primero (mismo criterio LOD que buildTrees)
    const cerca = seleccionCercana(inst, fullDist, fullMax, o.otrosMax);
    const porTipo = new Map(), faltantes = [];
    for (const i of cerca) {
      const A = ARBOLES[i.tipo], rc = ROCAS[i.tipo];
      const archivo = A ? (A.archivo) : rc ? rc.archivo : null;
      if (!archivo) { faltantes.push(i.tipo); continue; }
      if (!porTipo.has(archivo)) porTipo.set(archivo, []);
      porTipo.get(archivo).push(i);
    }
    // acumuladores por material: una malla por material (regla de Claude)
    const grupos = new Map(); // mat -> {name, mat, v, uv, n, f, blocks, bib:true}
    const grp = (mat) => { if (!grupos.has(mat)) { const m = { name: 'BIB_' + mat.toUpperCase() + '_' + (grupos.size + 1), mat, v: [], uv: [], n: [], f: [], blocks: [], bib: true }; grupos.set(mat, m); } return grupos.get(mat); };
    let fusionadas = 0;
    for (const [archivo, lista] of porTipo) {
      const obj = await objDe(archivo);
      if (!obj || !obj.orden.length) { faltantes.push(archivo); continue; }
      // variantes: sub-objetos terminan en _vN/_200X/_400/etc; cada instancia usa los suyos
      for (const i of lista) {
        const esc = +i.escala || 1, g = (+i.giro || 0) * Math.PI / 180, cg = Math.cos(g), sg = Math.sin(g);
        const X0 = i.hx != null ? i.hx : +i.x, Y0 = i.hy != null ? i.hy : +i.y; /* UX M5: un árbol movido conserva la forma y el color que le tocaron en su lugar original */
        const hi = (k) => { const v = Math.sin(X0 * 12.9898 + Y0 * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
        const lk = ARBOLES[i.tipo] && i.tipo !== 'L_CAI' ? LEAN * (0.55 + 0.9 * hi(1)) : 0, la = WAZ + (hi(2) - 0.5) * 0.5 + (i.hr ? i.hr * Math.PI / 180 : 0), lx = Math.cos(la), ly = Math.sin(la);
        const inclina = (z) => z > 0 ? 0.18 * lk * z * z / (z + 6) : 0; // copa corrida hacia el este, base firme
        const usnPts = [];
        const sufijos = [String(i.variante).padStart(4, '0'), String(i.variante), 'v' + i.variante];
        let objs = [];
        if (ROCAS[i.tipo]) {
          // rocas: sub-objetos '<base>_v1'..'_v3'
          const pref = Object.keys(obj.objetos).find(n => sufijos.some(s => n.toLowerCase().endsWith('_' + s.toLowerCase())));
          objs = pref ? Object.entries(obj.objetos).filter(([n]) => n === pref || n.startsWith(pref + '_')) : Object.entries(obj.objetos);
        } else {
          // árboles: sub-objetos '<pref>_<variante>_<rol>' (L_REN_2002_tronco/_hojas):
          // el prefijo va HASTA la variante, no hasta el rol.
          let pref = null;
          for (const n of Object.keys(obj.objetos)) {
            for (const s of sufijos) {
              const j = n.indexOf('_' + s + '_');
              if (j >= 0) { pref = n.slice(0, j + 1 + s.length); break; }
            }
            if (pref) break;
          }
          objs = pref ? Object.entries(obj.objetos).filter(([n]) => n === pref || n.startsWith(pref + '_')) : Object.entries(obj.objetos);
        }
        if (!objs.length) objs = Object.entries(obj.objetos);
        objs = objs.filter(([n]) => !/_ramas_secas$/.test(n)); // 06/12 (Lucas): sin ramas peladas largas
        // 10/12: centro del pie de la variante (vértices de corteza a menos de 30 cm del suelo). En el OBJ del ñire las 4 variantes
        // están puestas una al lado de la otra (x de -11 a +11 m): sin restar el pie, cada ñire aparecía hasta 9 m corrido de su lugar.
        let px0 = 0, pz0 = 0; { let sx = 0, sz = 0, c = 0; for (const [nm, O2] of objs) { if (matDe(nm, O2.mat) !== 'bark') continue; for (const f of O2.f) for (const ix of f) { const v = obj.V[ix]; if (v && v[1] < 0.3) { sx += v[0]; sz += v[2]; c++; } } }
          if (c) { px0 = sx / c; pz0 = sz / c; } }
        for (const [nombre, O] of objs) {
          const md = matDe(nombre, O.mat), m = grp(md === 'leaves' && o.leafVar ? ['leaves', 'leavesb', 'leavesc'][Math.floor(hi(5) * 3)] : md), b0 = m.v.length; // 09/12: color de hoja por árbol
          // mapa local por objeto: índice global del OBJ → índice local en la malla fusionada
          const loc = new Map(), sc = new Set();
          // 10/12: la UV sale del índice de textura de la cara (v/vt/vn). Antes se usaba UV[índice del vértice]: andaba en la
          // lenga (mismo orden) pero en el ñire todas las hojas quedaban en UV (0,0) = píxel transparente → ñire SIN hojas en AC.
          const vert = (ix, ti) => {
            const key = ti == null ? ix : ix + '/' + ti;
            if (loc.has(key)) return loc.get(key);
            const vi = obj.V[ix], ui = ti != null ? obj.UV[ti] : obj.UV[ix], ni = obj.N[ix];
            // v17 (Claude 30/11): los OBJ salen de Blender con Y ARRIBA (L_REN: y 0..12 m). El tramo es [este, norte, arriba]:
            // antes se tomaba vi[1] como norte y vi[2] como altura → los árboles de la biblioteca quedaban ACOSTADOS.
            const x = (vi[0] - px0) * esc, y = -(vi[2] - pz0) * esc, z = vi[1] * esc;
            const li = m.v.length;
            const dl = inclina(z);
            m.v.push([i.x + x * cg - y * sg + dl * lx, i.y + x * sg + y * cg + dl * ly, i.z + z - 0.15]); // -0.15: anclaje al piso
            if (USN && m.mat === 'bark' && z > 1.6 && ARBOLES[i.tipo]) usnPts.push(m.v[m.v.length - 1]);
            m.uv.push(ui ? [ui[0], ui[1]] : [0, 0]);
            if (ni) { const nx = ni[0], ny = -ni[2], nz = ni[1]; m.n.push([nx * cg - ny * sg, nx * sg + ny * cg, nz]); }
            else m.n.push([0, 0, 1]);
            loc.set(key, li);
            return li;
          };
          for (let fi = 0; fi < O.f.length; fi++) {
            const f = O.f[fi], fn = O.fn && O.fn.length === O.f.length ? O.fn[fi] : null, ft = O.ft && O.ft.length === O.f.length ? O.ft[fi] : null;
            if (fn) { for (let q = 0; q < f.length; q++) { const li = vert(f[q], ft ? ft[q] : null); if (m.n[li] && fn[q]) { m.n[li] = obj.N[fn[q]] ? [obj.N[fn[q]][0] * cg + obj.N[fn[q]][2] * sg, obj.N[fn[q]][0] * sg - obj.N[fn[q]][2] * cg, obj.N[fn[q]][1]] : m.n[li]; } } }
            else f.forEach((ix, q) => vert(ix, ft ? ft[q] : null));
            const fl = f.map((ix, q) => vert(ix, ft ? ft[q] : null)); m.f.push(fl);
            // 06/12: hojas de la biblioteca de UNA sola cara -> de un lado AC no las dibuja y el árbol se ve pelado.
            // Cara trasera con vértices propios (normal invertida; compartirlos deja la cara negra).
            if (/^leaves/.test(m.mat)) { const bk = fl.slice().reverse().map(li => { const nn = m.n[li]; m.v.push(m.v[li]); m.uv.push(m.uv[li]); m.n.push(nn ? [-nn[0], -nn[1], -nn[2]] : nn); return m.v.length - 1; }); m.f.push(bk); fl.__bk = bk; }
            // 03/12 (Lucas: "no me gustan los árboles"): los abanicos de hojas se agrandan alrededor de su centro
            // para que la copa se vea llena (antes eran abanicos chicos solo en las puntas, árbol pelado con pompones).
            if (/^leaves/.test(m.mat) && LEAF_SCALE !== 1 && !fl.some(li => sc.has(li))) { let cx = 0, cy = 0, cz = 0; for (const li of fl) { cx += m.v[li][0]; cy += m.v[li][1]; cz += m.v[li][2]; } cx /= fl.length; cy /= fl.length; cz /= fl.length;
              for (const li of fl.concat(fl.__bk || [])) { const v = m.v[li]; m.v[li] = [cx + (v[0] - cx) * LEAF_SCALE, cy + (v[1] - cy) * LEAF_SCALE, cz + (v[2] - cz) * LEAF_SCALE]; sc.add(li); } }
          }
          if (m.blocks) m.blocks.push(b0); // límite de instancia (blocksOf lo usa)
        }
        // barba de viejo: mechones colgantes (dos láminas cruzadas) sobre puntos de la corteza de las ramas
        if (usnPts.length && USN) {
          const n = Math.min(usnPts.length, Math.round(USN * (USN_DENS[i.tipo] != null ? USN_DENS[i.tipo] : 0.6) * (10 + 14 * hi(3)) * Math.min(1.6, esc)));
          const U = grp('usnea');
          for (let k = 0; k < n; k++) {
            const p = usnPts[Math.floor(hi(10 + k) * usnPts.length)], L = 0.22 + 0.38 * hi(40 + k), W = L * (0.45 + 0.25 * hi(70 + k)), a0 = hi(100 + k) * Math.PI, col = Math.floor(hi(130 + k) * 4);
            const u0 = col / 4 + 0.004, u1 = (col + 1) / 4 - 0.004, sw = 0.04 * L; // leve caída a favor del viento
            if (U.blocks) U.blocks.push(U.v.length);
            for (const a of [a0, a0 + Math.PI / 2]) {
              const dx = Math.cos(a) * W / 2, dy = Math.sin(a) * W / 2, nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
              for (const back of [0, 1]) {
                const c = U.v.length, t = p[2] + 0.04, bz = p[2] - L;
                U.v.push([p[0] - dx, p[1] - dy, t], [p[0] + dx, p[1] + dy, t], [p[0] + dx + sw * WX, p[1] + dy + sw * WY, bz], [p[0] - dx + sw * WX, p[1] - dy + sw * WY, bz]);
                U.uv.push([u0, 0.996], [u1, 0.996], [u1, 0.004], [u0, 0.004]);
                const s2 = back ? -1 : 1; for (let q = 0; q < 4; q++) U.n.push([nx * s2 * 0.5, ny * s2 * 0.5, 0.7]);
                if (back) U.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); else U.f.push([c, c + 1, c + 2], [c, c + 2, c + 3]);
              }
            }
          }
        }
        fusionadas++;
      }
    }
    const meshes = [...grupos.values()].filter(m => m.f.length);
    // recorte: sin las caras duplicadas de OBJ (f con más de 3 índices ya viene triangulado por Blender)
    return { meshes, fusionadas, lejos: inst.length - fusionadas, faltantes: [...new Set(faltantes)] };
  }

  // =====================================================================
  // Export: copiar al ZIP del generador SÓLO las mallas usadas por el tramo
  // =====================================================================
  // tramo = resultado del generador (S.result). Convención acordada para los ganchos
  // (HOOKS_BIBLIOTECA.md §4): el tramo lleva
  //   R.bibInstancias = [{ x, y, z, tipo, variante, escala, giro }]   ← lo que guarda el generador
  // (regla de peso del catálogo: el generador guarda SOLO posición/tipo/variante/escala/giro).
  // add(name, data, opts) = la misma función `add` de buildZip() en app.js.
  // Devuelve {copiados:[], faltantes:[], instancias, manifiesto}.
  async function exportarMallasZIP(tramo, add, opts) {
    if (typeof add !== 'function') throw new Error('BIBLIOTECA.exportarMallasZIP: falta la función add() del ZIP');
    const o = opts || {};
    const inst = ((tramo && (tramo.bibInstancias || (tramo.biblioteca && tramo.biblioteca.instancias))) || o.instancias || []).filter(i => i && !i.tapada);
    const usados = new Map(); // tipo → Set de archivos necesarios
    const pedir = (tipo, extras) => { if (!usados.has(tipo)) usados.set(tipo, new Set()); const s = usados.get(tipo); (extras || []).forEach(x => s.add(x)); };
    for (const i of inst) {
      const A = ARBOLES[i.tipo], rc = ROCAS[i.tipo];
      if (A) { pedir(i.tipo, [A.archivo, A.mtl].concat(Object.values(VEGETACION_TEX.L_REN))); }
      else if (rc) { pedir(i.tipo, [rc.archivo, rc.mtl, 'roca_piedra_grande_7006_albedo.png', 'roca_piedra_grande_7006_normal.png', 'roca_gris_7013_albedo.png', 'roca_gris_7013_normal.png']); }
    }
    const copiados = [], faltantes = [];
    for (const [tipo, archivos] of usados) {
      for (const nombre of archivos) {
        const bytes = await bytesDe(nombre);
        if (!bytes) { faltantes.push(nombre); continue; } // no existe físicamente o no se pudo leer
        await add(nombre, new Blob([bytes]), { compression: /\.obj$/i.test(nombre) ? 'DEFLATE' : 'STORE' });
        copiados.push(nombre);
      }
    }
    // Manifiesto del tramo: la lista de instancias tal cual las guarda el generador.
    const man = {
      version: 'biblioteca_claude_v1', catalogo: _cat && _cat.version, origen: BASE_ORIGEN,
      regla: 'El generador guarda solo posición, tipo, variante, escala y giro; las mallas van en esta carpeta.',
      unidades: { xyz: 'metros, origen local del tramo (igual que track.obj)', giro: 'grados alrededor del eje vertical', escala: 'multiplicador del OBJ' },
      n_instancias: inst.length,
      instancias: inst.map(i => ({ p: [+(+i.x).toFixed(3), +(+i.y).toFixed(3), +(+i.z).toFixed(3)], tipo: i.tipo, variante: i.variante, escala: i.escala, giro: i.giro })),
      colisiones: { arboles: 'tronco de mata cercana al camino (WALL), igual que hoy', rocas: 'solo si tam_m > 0,20 (convexa simple)', ramas: 'NINGUNA (decisión de Lucas 16:53)' },
    };
    await add('BIBLIOTECA.json', JSON.stringify(man, null, 1), { compression: 'DEFLATE' });
    copiados.push('BIBLIOTECA.json');
    return { copiados, faltantes, instancias: inst.length, manifiesto: man };
  }

  // Reporte rápido para consola: estado del catálogo y archivos que se esperan en disco.
  function reporte() {
    const esperados = new Set(['CATALOGO_BIBLIOTECA.json']);
    for (const t of Object.keys(ARBOLES)) { esperados.add(ARBOLES[t].archivo); esperados.add(ARBOLES[t].mtl); }
    for (const t of Object.keys(ROCAS)) { esperados.add(ROCAS[t].archivo); esperados.add(ROCAS[t].mtl); }
    Object.values(SUELO).forEach(a => a.forEach(n => esperados.add(n)));
    Object.values(VEGETACION_TEX.L_REN).forEach(n => esperados.add(n));
    esperados.add('roca_gris_7013_normal.png'); // par del albedo que lista el catálogo de rocas
    return { fuente: _catFuente, catalogo_cargado: !!_cat, version: _cat && _cat.version, base: BASE_ORIGEN, archivos: [...esperados].sort() };
  }

  // Alias con acento (la API documentada en la tarea los nombra así; en código van sin acento):
  const api = {
    version: 'biblioteca_claude_v1_20261124',
    BASE_ORIGEN, BASE_ASSETS,
    cargarCatalogo, cargarCatálogo: cargarCatalogo, catalogo, listo, fuente, reporte,
    sortearArbol, sortearÁrboles: sortearArbol, sortearArboles: sortearArbol,
    sortearRoca, sortearRamas, probarSorteo, demo, rngDe,
    rutaObj, rutaMtl, rutaTextura, impostor, objetosVariante, rolesVegetacion,
    aplicarTexturasSuelo: anotar(aplicarTexturasSuelo), aplicarTexturasVegetacion: anotar(aplicarTexturasVegetacion), texturasListas,
    exportarMallasZIP, bytesDe, parseOBJ, instanciasAMallas,
    ARBOLES, ROCAS, SUELO,
  };
  return api;
})();

if (typeof window !== 'undefined') window.BIBLIOTECA = BIBLIOTECA;
if (typeof module !== 'undefined') module.exports = BIBLIOTECA; // build.py la quita al incrustar (misma pauta que exportkit.js)
