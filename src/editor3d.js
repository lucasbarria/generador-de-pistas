// ===== Editor directo en 3D =====
// Clic sobre el camino = elegir punto (Shift+clic = tramo). Aparecen manipuladores según la herramienta
// (altura, pendiente, peralte, salto, lomada, bache, guardaganado, ancho, curva, suavizado).
// Mientras se arrastra solo se mueven los vértices del camino que cambian; al soltar se ajusta el terreno
// únicamente alrededor de la zona editada. El perfil del panel y el de la vista 3D muestran lo mismo.

var ED = { prec: 0.01, cpSel: null, cpSpacing: 10, cpInterp: 'pchip', rasType: 'cresta', tool: 'height', active: null, undo: [], redo: [], drag: null, pending: false, gz: [], hover: null, anchor: null, keys: new Set(), commitT: null };
const ED_KIND = { floor: 'piso', barrier: 'barr', struct: 'estr', place: 'place', profile: 'profile', rasante: 'rasante', height: 'raise', bank: 'bank', jump: 'jump', bump: 'bump', pothole: 'pothole', cattle: 'cattle', width: 'width', curve: 'shape', smooth: 'smooth', ruts: 'ruts', serr: 'serr', terreno: 'terreno' };
const ED_TOOLS = [
  ['place', '🏠 Objetos y árboles', 'Poné árboles (de a uno o con pincel), casas, personas, piedras, puentes y lagos donde quieras. La goma borra.'],
  ['terreno', '⛰ Terreno', 'Pincel de terreno: subir, bajar, suavizar o aplanar el campo al costado del camino, con el mouse o con números. El camino queda protegido.'],
  ['profile', '📈 Puntos de control', 'Altimetría por puntos: cada punto se edita solo (altura al centímetro, pendiente de entrada y salida, bloqueo). Entre dos extremos fijos: recta, suavizar, cresta o valle.'],
  ['rasante', '⛰ Rasante', 'Cresta, valle, compresión, depresión u ondulaciones con aproximación, zona superior y salida configurables.'],
  ['height', '⇕ Altura / pendiente', 'Punto: subir o bajar. Tramo: manijas al inicio y al final para armar la pendiente; las naranjas alargan la transición.'],
  ['bank', '⟋ Peralte', 'Subí o bajá un borde del camino para inclinarlo (también invertido o en rectas).'],
  ['jump', '⤴ Salto', 'Crea o edita un salto: altura, rampa de entrada y recepción.'],
  ['bump', '◠ Lomada', 'Lomada: altura y largo.'],
  ['pothole', '◡ Depresión', 'Bache o depresión: profundidad y largo.'],
  ['cattle', '▥ Guardaganado', 'Guardaganado: foso con barras de hierro a lo ancho del camino.'],
  ['width', '↔ Ancho', 'Arrastrá los bordes verdes para ensanchar o angostar el tramo.'],
  ['curve', '✋ Curva', 'Arrastrá los puntos amarillos para mover el trazado; el alcance define cuánto camino se mueve.'],
  ['smooth', '≈ Suavizar', 'Suaviza las alturas del tramo elegido (quita escalones y saltos falsos).'],
  ['floor', '🟫 Piso y cuneta', 'Elegí el tramo (clic al inicio y Shift+clic al final). Elegí el piso del camino y el de la cuneta: igual al camino o distinto (tierra, pasto, piedras, barro), y apretá Aplicar.'],
  ['barrier', '🚧 Barrera', 'Guardarraíl, muro o alambrado pegado al borde del camino, con choque en Assetto Corsa. Elegí el tramo (clic y Shift+clic), el tipo y el lado, y apretá Crear.'],
  ['struct', '🌉 Puente / túnel', 'Puente: tablero recto entre las dos puntas del tramo y terreno cavado abajo (se termina al Generar). Túnel: tubo de hormigón con portales y tierra arriba.'],
  ['ruts', '〰 Huellones', 'Huellas hundidas de las ruedas (ripio blando o barro): elegí el tramo con las manijas de inicio y final; profundidad, ancho de cada huella, separación, irregularidad y transición en las puntas. Siguen la trayectoria de las ruedas (en curva se abren hacia afuera).'],
  ['serr', '≋ Serrucho', 'Serrucho (calaminas): ondas cortas a lo ancho del camino. Creá uno en el tramo elegido o tocá un serrucho automático para cambiarle amplitud, separación, largo y lado, quitarlo o restaurarlo.'],
];
// parámetros editables con número (clave, nombre, unidad, paso, mín, máx)
const ED_PARAMS = {
  raise: e => e.d1 - e.d0 < 1 ? [['h', 'Altura', 'm', 0.1, -60, 60], ['r', 'Transición', 'm', 1, 3, 400]]
    : [['h', 'Altura al inicio', 'm', 0.1, -60, 60], ['h1', 'Altura al final (igual al inicio = horizontal)', 'm', 0.1, -60, 60], ['f0', 'Transición antes', 'm', 1, 0, 400], ['f1', 'Transición después', 'm', 1, 0, 400], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  // GEO-07: la loma (sin forma) es la forma por defecto; con rampa / meseta / progresiva se agregan labio y recepción
  jump: e => ([['h', 'Altura', 'm', 0.1, 0.1, 8], ['len', 'Rampa de entrada', 'm', 1, 3, 200], ['land', 'Recepción (se alarga sola si hace falta)', 'm', 0.5, 1, 120],
    ...(e && SALTO_FORMA_UI.some(f => f[0] && f[0] === e.forma) ? [['lip', 'Pendiente del labio', '%', 0.5, 0, 100], ['rec', 'Pendiente al empezar la recepción', '%', 0.5, 0, 100]] : []),
    ...(e && e.forma === 'meseta' ? [['top', 'Meseta (plano arriba)', 'm', 0.5, 0, 60]] : []), ['d', 'Cresta en', 'm', 1]]),
  bump: e => [['h', 'Altura', 'm', 0.05, 0.02, 4], ['len', 'Largo', 'm', 0.5, 2, 120], ...edLatParams(e), ['d', 'Centro en', 'm', 1]],
  pothole: e => [['h', 'Profundidad', 'm', 0.05, 0.02, 4], ['len', 'Largo', 'm', 0.5, 1, 120], ...edLatParams(e), ['d', 'Centro en', 'm', 1]],
  cattle: () => [['h', 'Desnivel del foso', 'm', 0.01, 0, 0.4], ['len', 'Largo', 'm', 0.1, 1.5, 6], ['d', 'Centro en', 'm', 1]],
  bank: () => [['deg', 'Inclinación (+ = izquierda arriba)', '°', 0.5, -35, 35], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  width: () => [['w', 'Ancho', 'm', 0.1, 3, 25], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  shape: () => [['dx', 'Mover al este', 'm', 0.5], ['dy', 'Mover al norte', 'm', 0.5], ['r', 'Alcance', 'm', 5, 8, 500]],
  smooth: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  piso: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  barr: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1], ['off', 'Distancia al borde', 'm', 0.1, 0, 4]],
  estr: e => e.tipo === 'puente' ? [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1], ['prof', 'Profundidad del cauce', 'm', 0.5, 1, 30]] : [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  ruts: e => (e && e.lado ? L => L.filter(q => q[0] !== 'sep').flatMap(q => q[0] === 'rw' ? [q, ...edLatParams(e)] : [q]) : L => L)([['D', 'Profundidad', 'm', 0.01, 0.02, 0.4], ['rw', 'Ancho de cada huella', 'm', 0.01, 0.12, 0.45], ['sep', 'Separación entre huellas (centro a centro)', 'm', 0.02, 1.1, 2.0], ['k', 'Intensidad (× profundidad; 1 = normal)', '', 0.1, 0, 2], ['irr', 'Irregularidad (0 pareja · 1 muy despareja)', '', 0.05, 0, 1], ['ramp', 'Transición en las puntas', 'm', 1, 1, 60], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]]),
  serr: e => serrParams(e), // UX M4
  rasante: e => e.type === 'ondulacion' ? [['h', 'Amplitud', 'm', 0.01, -3, 3], ['n', 'Cantidad de ondas', '', 1, 1, 60], ['wl', 'Largo de cada onda', 'm', 0.5, 2, 200], ['d', 'Centro en', 'm', 1]]
    : [['h', e.h >= 0 ? 'Altura' : 'Profundidad (−)', 'm', 0.01, -20, 20], ['lenIn', 'Aproximación', 'm', 1, 1, 400], ['top', 'Zona superior', 'm', 0.5, 0, 300], ['lenOut', 'Salida', 'm', 1, 1, 400],
      ['pIn', 'Forma de entrada (0,5 temprana · 3 tardía)', '', 0.1, 0.5, 3], ['pOut', 'Forma de salida', '', 0.1, 0.5, 3], ['round', 'Zona superior: 0 plana · 1 redonda', '', 0.05, 0, 1], ['d', 'Centro en', 'm', 1]],
};

// ===== UX M2 (22/12/2026): lado de lomos, baches y huellones (src/lateral.js). Un solo dato por edición: lado 'L' | 'R' (sin lado = todo el
// camino, como siempre). Con lado aparecen los valores laterales; nada de esto se muestra si el motor no lo aplica. =====
const ED_LADO_KINDS = new Set(['bump', 'pothole', 'ruts', 'serr' /* UX M4 */]);
function edLatParams(e) { if (!e || e.kind === 'serr' || !(e.lado === 'L' || e.lado === 'R')) return []; const R = LATERAL.RANGO;
  return e.kind === 'ruts' ? [['lat', 'Centro de la huella, desde el medio del camino', 'm', 0.05, 0, R.lat[1]]]
    : [['w', 'Ancho', 'm', 0.1, R.w[0], R.w[1]], ['lat', 'Centro, desde el medio del camino', 'm', 0.1, 0, R.lat[1]], ['rot', 'Giro', '°', 5, R.rot[0], R.rot[1]]]; }
// valor que se ve en el panel (lat siempre en positivo, hacia el lado elegido; sin dato: lo que usa el motor)
function edLatValor(e, k) { const hw = edR() ? edAt(edCenter(e)).hw : 3.5; return k === 'w' ? (e.w > 0 ? e.w : hw) : k === 'lat' ? (e.lat != null ? Math.abs(e.lat) : e.kind === 'ruts' ? (e.sep ?? 1.56) / 2 : hw / 2) : k === 'rot' ? e.rot || 0 : null; }
// número escrito en el panel → dato guardado (acotado: un valor fuera de rango haría que el proyecto descarte la edición al reabrir)
function edLatNum(e, k, v) { const R = LATERAL.RANGO[k]; if (k === 'lat') v = (e.lado === 'R' ? -1 : 1) * Math.abs(v); return Math.max(R[0], Math.min(R[1], v)); }
function edLadoHtml(cur, attr = 'data-lado') { return `<div class="vp-p" role="group" aria-label="Lado">Lado <span>${[['', 'Todo el camino'], ['L', 'Izquierda'], ['R', 'Derecha']].map(([v, t]) => `<button type="button" class="b sm${(cur || '') === v ? ' on' : ''}" ${attr}="${v}" aria-pressed="${(cur || '') === v}" title="${v ? 'Solo la mitad ' + t.toLowerCase() + ' en el sentido de marcha: el otro lado no se toca' : 'A todo el ancho'}">${t}</button>`).join(' ')}</span></div>`; }
const edConLado = e => e && ED.lado && ED_LADO_KINDS.has(e.kind) && typeof LATERAL !== 'undefined' ? LATERAL.ponerLado(e, ED.lado) : e; // lo que se crea sale con el lado elegido en el panel
const edOtroLado = l => l === 'L' ? 'R' : 'L';

// GEO-07 (Fase 3): formas de salto que se pueden elegir. '' = loma suavizada: la forma por defecto (no se cambia acá).
const SALTO_FORMA_UI = [['', 'Loma suavizada (por defecto)'], ['rampa', 'Rampa con labio'], ['meseta', 'Meseta (rampa, plano y recepción)'], ['progresiva', 'Rampa con recepción progresiva']];

// ---------- utilidades de la ruta ----------
const edR = () => S.result && S.result.mode === 'route' ? S.result.res : null;
function edClampD(d) { const r = edR(); if (!r) return d; return r.closed ? ((d % r.total) + r.total) % r.total : Math.max(0, Math.min(r.total, d)); }
// posición sobre el camino a la distancia d, corrida lat metros a la izquierda (interpolada entre secciones)
function edAt(d, lat = 0) {
  const r = edR(); d = edClampD(d);
  let i = Math.max(0, Math.min(r.n - 1, Math.round(d / 2))); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 1 && r.dist[i + 1] <= d) i++;
  const j = Math.min(r.n - 1, i + 1), L = r.dist[j] - r.dist[i], t = L > 0 ? Math.max(0, Math.min(1, (d - r.dist[i]) / L)) : 0;
  const lp = (a, b) => a + (b - a) * t;
  const cx = lp(r.C[i][0], r.C[j][0]), cy = lp(r.C[i][1], r.C[j][1]), hs = lp(r.hs[i], r.hs[j]), SL = lp(r.SL[i], r.SL[j]), hw = lp(r.W[i], r.W[j]) / 2;
  const tx = r.T[i][0], ty = r.T[i][1], nx = -ty, ny = tx, lc = Math.max(-hw, Math.min(hw, lat));
  return { x: cx + nx * lat, y: cy + ny * lat, h: hs + SL * lc + 0.02 * (hw - Math.abs(lc)), i, hw, T: [tx, ty], N: [nx, ny], SL, hs };
}
const v3 = (x, y, h) => new THREE.Vector3(x, h, -y);
function edNearestD(x, y) {
  const r = edR(); let bi = 0, bd = Infinity;
  for (let i = 0; i < r.n; i++) { const dx = r.C[i][0] - x, dy = r.C[i][1] - y, q = dx * dx + dy * dy; if (q < bd) { bd = q; bi = i; } }
  const t = r.T[bi], along = (x - r.C[bi][0]) * t[0] + (y - r.C[bi][1]) * t[1];
  return { d: edClampD(r.dist[bi] + along), dist: Math.sqrt(bd), i: bi, lat: -(x - r.C[bi][0]) * t[1] + (y - r.C[bi][1]) * t[0] };
}

// ---------- extensión de cada edición (para encontrarla al hacer clic) ----------
function edExtent(e) {
  if (e.kind === 'profile') { const b = e.blend != null ? e.blend : 15; return [e.pts[0].d - b, e.pts[e.pts.length - 1].d + b]; }
  if (e.kind === 'rasante') return rasanteExtent(e);
  if (e.d !== undefined) {
    if (e.kind === 'jump') { const ef = typeof saltoEf === 'function' ? saltoEf(e) : null; if (ef) return [e.d - ef.len, e.d + ef.top + ef.land]; return [e.d - e.len, e.d + (e.land != null ? e.land : e.len * 0.3)]; }
    if (e.kind === 'shape') return [e.d - e.r, e.d + e.r];
    if (typeof LATERAL !== 'undefined' && LATERAL.es2D(e)) { const [a, b] = LATERAL.ext(e); return [a - 1, b + 1]; } // UX M2: con el giro
    const h = (e.len || 2.6) / 2 + 1; return [e.d - h, e.d + h];
  }
  if (e.kind === 'raise' && e.d1 - e.d0 < 1) return [e.d0 - (e.r || 30), e.d0 + (e.r || 30)];
  return [e.d0, e.d1];
}
const edCenter = e => e.d !== undefined ? e.d : (e.d0 + e.d1) / 2;
// recorta los cambios al largo real del tramo: un cambio que queda afuera (p. ej. de un recorrido anterior más largo) se borra,
// uno que cruza el final se recorta. Devuelve { cortados, borrados } y no hace nada en recorridos cerrados.
function edClampToRoute(T, closed) {
  const out = { cortados: [], borrados: [] }; if (!isFinite(T) || T <= 0 || closed) return out;
  const fmt = e => `${EDIT_TXT[e.kind] ? EDIT_TXT[e.kind](e) : e.kind} (${(edExtent(e)[0] / 1000).toFixed(2)}–${(edExtent(e)[1] / 1000).toFixed(2)} km)`;
  S.edits = S.edits.filter(e => {
    if (!e) return false;
    if (e.kind === 'profile' && e.pts) { const n0 = e.pts.length, txt = fmt(e); e.pts = e.pts.filter(p => p.d >= 0 && p.d <= T); if (e.pts.length < 2) { out.borrados.push(txt); return false; } if (e.pts.length < n0) out.cortados.push(txt); return true; }
    if (e.d0 != null && e.d1 != null) { if (e.d1 < e.d0) [e.d0, e.d1] = [e.d1, e.d0]; const txt = fmt(e), pt = e.kind === 'raise' && e.d1 - e.d0 < 1;
      if (e.d0 >= T || e.d1 <= 0 || (pt && (e.d0 < 0 || e.d0 > T))) { out.borrados.push(txt); return false; }
      if (!pt && (e.d0 < 0 || e.d1 > T)) { e.d0 = Math.max(0, e.d0); e.d1 = Math.min(T, e.d1); if (e.d1 - e.d0 < 0.5) { out.borrados.push(txt); return false; } out.cortados.push(txt); } return true; }
    if (e.d != null && (e.d < 0 || e.d > T)) { out.borrados.push(fmt(e)); return false; }
    return true; });
  return out;
}
function edClampLog(T, closed) { const c = edClampToRoute(T, closed);
  if (c.borrados.length) log(`Se borraron ${c.borrados.length} cambio(s) que quedaban fuera del tramo (mide ${(T / 1000).toFixed(2)} km): ${c.borrados.join('; ')}.`, 'err');
  if (c.cortados.length) log(`Se recortaron al final del tramo: ${c.cortados.join('; ')}.`);
  return c; }
function edSecSel() { const s = S.sel, T = edR().total; return s.d1 - s.d0 < 10 ? { d0: Math.max(0, s.d0 - 25), d1: Math.min(T, s.d0 + 25) } : { d0: Math.max(0, s.d0), d1: Math.min(T, s.d1) }; }
// la edición que manipulan las manijas de la herramienta actual (puede no existir todavía: se crea al arrastrar)
/* M1 (D4): la SELECCIÓN de un elemento es independiente de la herramienta. Elegir un lomo, un bache, un salto… (clic sobre él, la lista
   de cambios o «Cambios cercanos») lo deja en ED.elegido: el panel y las manijas pasan a ser las de ese elemento, pero ED.tool (el
   botón apretado) NO cambia. Apretar otra herramienta suelta el elemento elegido si es de otro tipo; Esc o un clic en el camino vacío
   también. Solo se eligen así los tipos que tienen herramienta (ED_KIND); los demás se marcan como antes (ED.active). */
const edToolDe = kind => Object.keys(ED_KIND).find(k => ED_KIND[k] === kind) || null;
function edElegido() { const e = ED.elegido; if (!e || !S.edits.includes(e) || !edToolDe(e.kind)) { if (e) ED.elegido = null; return null; } return e; }
const edKindVista = () => { const e = edElegido(); return e ? e.kind : ED_KIND[ED.tool]; }; // el tipo que muestran el panel y las manijas
const edToolVista = () => { const e = edElegido(); return e ? edToolDe(e.kind) : ED.tool; };
function edElegir(e) { ED.active = e || null; ED.elegido = e && edToolDe(e.kind) ? e : null; }
// UX M2: con un clic de un lado, lo que es solo del otro no cuenta (se puede crear uno acá sin elegir el de enfrente)
const edDelClic = e => !(e.lado && ED.clicLado && e.lado !== ED.clicLado);
function edTarget() {
  { const el = edElegido(); if (el) return el; }
  const kind = ED_KIND[ED.tool]; if (kind === 'place' || kind === 'terreno' /* UX M3 */ || !S.sel) return null;
  if (ED.active && ED.active.kind === kind && S.edits.includes(ED.active)) return ED.active;
  const s = S.sel, pt = s.d1 - s.d0 < 1;
  if (kind === 'raise') return S.edits.find(e => e.kind === 'raise' && (pt ? e.d1 - e.d0 < 1 && Math.abs(e.d0 - s.d0) < 1.5 : Math.abs(e.d0 - s.d0) < 1.5 && Math.abs(e.d1 - s.d1) < 1.5)) || null;
  if (kind === 'barr' || kind === 'estr' || kind === 'piso') { const q = edSecSel(); return S.edits.find(e => e.kind === kind && Math.abs(e.d0 - q.d0) < 1.5 && Math.abs(e.d1 - q.d1) < 1.5) || null; }
  if (kind === 'bank' || kind === 'width' || kind === 'smooth' || kind === 'ruts') { const q = edSecSel(); return S.edits.find(e => e.kind === kind && edDelClic(e) && Math.abs(e.d0 - q.d0) < 1.5 && Math.abs(e.d1 - q.d1) < 1.5) || null; }
  if (kind === 'shape') return null;
  const c = (s.d0 + s.d1) / 2;
  if (kind === 'profile') { for (let k = S.edits.length - 1; k >= 0; k--) { const e = S.edits[k]; if (e.kind === 'profile' && c >= e.pts[0].d && c <= e.pts[e.pts.length - 1].d) return e; } return null; } return S.edits.find(e => e.kind === kind && !e.off /* UX M4 */ && edDelClic(e) && c >= edExtent(e)[0] && c <= edExtent(e)[1]) || null;
}
function edMake(kind) {
  const s = S.sel, c = (s.d0 + s.d1) / 2, r = edR();
  if (kind === 'raise') return s.d1 - s.d0 < 1 ? { kind, d0: s.d0, d1: s.d0, h: 0, r: 30 } : { kind, d0: s.d0, d1: s.d1, h: 0, h1: 0, f0: 25, f1: 25, lv: 2 };
  if (kind === 'bank') { const q = edSecSel(), p = edAt((q.d0 + q.d1) / 2); return { kind, ...q, abs: true, deg: +(Math.atan(p.SL) / D2R).toFixed(2) }; }
  if (kind === 'width') { const q = edSecSel(); return { kind, ...q, w: +(edAt((q.d0 + q.d1) / 2).hw * 2).toFixed(2) }; }
  if (kind === 'smooth') return { kind, ...edSecSel() };
  if (kind === 'piso') return { kind, ...edSecSel(), side: ED.pisoSide || 'both', road: ED.pisoRoad || 'keep', cuneta: ED.pisoCun || 'igual' };
  if (kind === 'barr') return { kind, ...edSecSel(), tipo: ED.barrTipo || 'guard', side: ED.barrSide || 'both', off: 0.7 };
  if (kind === 'estr') { const q = edSecSel(), tipo = ED.estrTipo || 'puente', e = { kind, ...q, tipo, prof: 5 };
    if (tipo === 'puente') { const h = d => edAt(d).hs; S.edits.push({ kind: 'raise', d0: q.d0, d1: q.d1, h: 0, h1: +(h(q.d1) - h(q.d0)).toFixed(3), lv: 2, f0: 0, f1: 0, puente: true }); }
    return e; }
  if (kind === 'ruts') { const q = edSecSel(); return typeof HUE !== 'undefined' ? HUE.nuevoManual(S.huellones, q.d0, q.d1) : { kind, ...q, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: Math.min(15, (q.d1 - q.d0) / 3) }; } // M3-HUE: con los «Valores para los nuevos» del panel
  if (kind === 'serr') { const q = edSecSel(); return SERRUCHO.nuevo(q.d0, q.d1); } // UX M4
  if (kind === 'jump') return { kind, d: c, h: 1.2, len: 24, land: 8, ...(ED.saltoForma ? { forma: ED.saltoForma } : {}) }; // sin forma elegida: loma (por defecto)
  if (kind === 'bump') return { kind, d: c, h: 0.5, len: 10 };
  if (kind === 'pothole') return { kind, d: c, h: 0.3, len: 6 };
  if (kind === 'cattle') return { kind, d: c, h: 0.08, len: 2.6 };
  if (kind === 'rasante') return { kind, type: ED.rasType, d: c, ...RAS_DEF[ED.rasType] };
  if (kind === 'profile') { const q = s.d1 - s.d0 < 10 ? { d0: Math.max(0, c - 100), d1: Math.min(r.total, c + 100) } : s; return edProfileFromRoad(q.d0, q.d1, ED.cpSpacing); }
  return null;
}
// ---------- perfil por puntos de control ----------
// alturas base del camino (sin saltos, lomadas ni rampas de puentes): sobre eso se ponen los puntos
function edBaseHeights() {
  const R = S.result, L = S.live;
  const pr = Core.buildRoute({ ...L.routeArgs, ...editFns(R.o, S.lastTotal, S.base.closed), cache: L.cache, profileOnly: true, offsetAt: null, raise: null });
  return d => { let i = Math.max(0, Math.min(pr.n - 2, Math.floor(d / 2))); while (i > 0 && pr.dist[i] > d) i--; while (i < pr.n - 2 && pr.dist[i + 1] <= d) i++; const t = Math.max(0, Math.min(1, (d - pr.dist[i]) / (pr.dist[i + 1] - pr.dist[i] || 1))); return pr.hs[i] + (pr.hs[i + 1] - pr.hs[i]) * t; };
}
function edProfileFromRoad(d0, d1, sp) {
  const f = edBaseHeights(), pts = [], q = v => +v.toFixed(3);
  for (let d = d0; d < d1 - sp * 0.3; d += sp) pts.push({ d: q(d), h: q(f(d)) });
  pts.push({ d: q(d1), h: q(f(d1)) });
  return edProfSync({ kind: 'profile', pts, interp: ED.cpInterp, vc: 30, blend: 15 });
}
function edProfSync(e) { e.pts.sort((a, b) => a.d - b.d); e.d0 = e.pts[0].d; e.d1 = e.pts[e.pts.length - 1].d; return e; }
const fmtG = g => `${g >= 0 ? '+' : ''}${(g * 100).toFixed(2)} % (${(Math.atan(g) / D2R).toFixed(2)}°)`;
// operaciones entre dos extremos fijos (la selección): los puntos del medio cambian, los extremos no
function edProfOp(op, amp) {
  const s = S.sel; if (!s || s.d1 - s.d0 < 4) { edHint('Elegí un tramo (Shift+clic) para operar entre dos extremos.'); return; }
  edPushUndo();
  let e = edTarget(); if (!e || e.pts[0].d > s.d0 + 0.5 || e.pts[e.pts.length - 1].d < s.d1 - 0.5) { e = edProfileFromRoad(s.d0, s.d1, ED.cpSpacing); S.edits.push(e); }
  ED.active = e;
  // un punto exacto en cada extremo (si no hay uno a menos de 25 cm): así su altura no puede cambiar
  const f = Core.profileInterp(e.pts, e.interp || 'pchip', e.vc), ends = [s.d0, s.d1].map(d => { let q = e.pts.find(p => Math.abs(p.d - d) <= 0.25); if (!q) { q = { d: +d.toFixed(3), h: +f(d).toFixed(4) }; e.pts.push(q); } return q; });
  edProfSync(e);
  const [A, Bq] = ends, ha = A.h, hb = Bq.h, L = Bq.d - A.d;
  const inner = e.pts.filter(p => p.d > A.d && p.d < Bq.d && !p.lock);
  if (op === 'recta') inner.forEach(p => { p.h = +(ha + (hb - ha) * (p.d - A.d) / L).toFixed(4); });
  else if (op === 'cresta' || op === 'valle') inner.forEach(p => { p.h = +(p.h + (op === 'cresta' ? 1 : -1) * Math.abs(amp) * Math.sin(Math.PI * (p.d - A.d) / L)).toFixed(4); });
  else if (op === 'suavizar') {
    const all = e.pts, idx = inner.map(p => all.indexOf(p));
    for (let pass = 0; pass < 4; pass++) { const nh = idx.map(i => (all[i - 1].h + 2 * all[i].h + all[i + 1].h) / 4); idx.forEach((i, k) => { all[i].h = +nh[k].toFixed(4); }); }
  }
  editsChanged();
}
function edEnsure() { let e = edTarget(); if (!e) { e = edConLado(edMake(ED_KIND[ED.tool])); if (e) S.edits.push(e); } if (e) ED.active = e; return e; }

// ---------- deshacer ----------
const edSnap = () => JSON.stringify({ e: S.edits, p: S.placed, ...(S.huellones ? { h: S.huellones } : {}), ...(S.pincelTerreno ? { t: S.pincelTerreno } : {}) /* UX M3 */, ...(S.arbolesEd ? { a: S.arbolesEd } : {}) /* UX M5 */ }); // M3-HUE: los ajustes de huellones automáticos también se deshacen
/* M1 (22/12/2026, aprobación UX M8 §3): HISTORIAL POR OPERACIÓN LÓGICA, independiente de OK / Cancelar.
   - Cada operación (un arrastre completo, un botón, un selector, una serie de cambios del mismo número) es UN comando: edPushUndo guarda
     el estado de antes. Cambios seguidos del mismo campo de la misma edición (menos de ED_FUSION_MS entre uno y otro, o con el campo todavía
     enfocado y sin otra operación en el medio) se fusionan en el mismo comando (D6). Un comando que no cambió nada no deja una entrada vacía.
   - OK ya NO vacía el historial (antes: ED.undo = [] al confirmar): valida, consolida, autoguarda y marca el punto al que vuelve Cancelar.
   - Cancelar vuelve al último punto confirmado como un comando más (se puede deshacer).
   - La sesión (ED.session.base) es solo «lo último confirmado»: la usan Cancelar, el aviso de cambios sin confirmar y la exportación.
   - Al consolidar una operación (soltar, número aplicado, botón) se revisa que no deje ediciones con datos inválidos: si los deja, la
     operación se descarta entera (vuelve al estado de antes) en vez de borrar la edición; después se autoguarda (edAutoguardarPronto).
   - Lo que se guarda (archivo y autoguardado, projectState → edEstadoGuardable) es el estado actual SIN la operación que esté a medio
     hacer (arrastre, número sin aplicar, objeto moviéndose) y sin ediciones inválidas: un autoguardado nunca consolida algo a medias. */
const ED_FUSION_MS = 600;
function edValida(e) { const fin = v => v == null || (typeof v === 'number' && isFinite(v));
  return !!(e && e.kind && Object.values(e).every(v => typeof v !== 'number' || isFinite(v)) && fin(e.d0) && fin(e.d1) && fin(e.d)); }
// op (opcional): { clave, ref, el } para fusionar cambios seguidos del mismo campo. Devuelve true si agregó una entrada al historial.
function edPushUndo(op) {
  const snap = edSnap(), now = Date.now(), U = ED.ultCmd;
  if (!ED.session) ED.session = { base: snap, t: now, n0: ED.undo.length }; // M1: abrir la sesión NO vacía el historial
  if (ED.puntoGuardado == null) ED.puntoGuardado = snap; // lo que se abrió o generó: a lo que vuelve «Volver al último guardado»
  ED.opAbierta = true;
  if (op && op.clave && U && U.clave === op.clave && U.ref === op.ref && U.n === ED.undo.length && ED.undo.length && (now - U.t < ED_FUSION_MS || (U.el && op.el === U.el && typeof document !== 'undefined' && document.activeElement === U.el))) { U.t = now; return false; }
  ED.redo = [];
  if (ED.undo.length && ED.undo[ED.undo.length - 1] === snap) { ED.ultCmd = op && op.clave ? { ...op, t: now, n: ED.undo.length } : null; edBarSoon(); return false; } // el comando anterior no cambió nada: se reusa su entrada
  ED.undo.push(snap); if (ED.undo.length > 200) { ED.undo.shift(); if (ED.session && ED.session.n0 > 0) ED.session.n0--; }
  ED.ultCmd = op && op.clave ? { ...op, t: now, n: ED.undo.length } : null; edBarSoon(); return true;
}
const edPending = () => !!ED.session && ED.session.base !== edSnap();
// M1: una operación a medio hacer (arrastre, número todavía sin aplicar, objeto que se está moviendo o pintando)
const edEnCurso = () => !!(ED.drag || ED.numPend || (typeof OB !== 'undefined' && OB && typeof OB.active === 'function' && OB.active()));
// M1: lo que va al archivo y al autoguardado (projectState): { e, p, h }
function edEstadoGuardable() {
  let st = { e: S.edits, p: S.placed, h: S.huellones, t: S.pincelTerreno, a: S.arbolesEd };
  if (edEnCurso() && ED.undo.length) { try { st = JSON.parse(ED.undo[ED.undo.length - 1]); } catch (err) { console.warn('M1 estado guardable', err); } }
  return { e: (st.e || []).filter(edValida), p: st.p || [], h: st.h || null, t: st.t || null, a: st.a || null };
}
// M1: fin de una operación (consolidación): sin datos inválidos nuevos; autoguardado
function edFinOperacion() {
  if (!ED.opAbierta || edEnCurso()) return false; ED.opAbierta = false; ED.ultFin = Date.now();
  const malas = S.edits.filter(e => !edValida(e)).length;
  if (malas && ED.undo.length) { let antes = 0; try { antes = (JSON.parse(ED.undo[ED.undo.length - 1]).e || []).filter(e => !edValida(e)).length; } catch (err) { console.warn('M1 validar', err); }
    if (malas > antes) { const prev = ED.undo.pop(); ED.ultCmd = null; edRestore(prev); log(`Se descartó la última operación: dejaba ${malas - antes} cambio(s) con datos inválidos. El tramo quedó como antes.`, 'err'); edBar(); return 'revertida'; } }
  edAutoguardarPronto(); return true;
}
let edAutoT = 0; function edAutoguardarPronto() { clearTimeout(edAutoT); edAutoT = setTimeout(() => { if (edEnCurso()) { edAutoguardarPronto(); return; } if (typeof saveAutoNow === 'function') saveAutoNow(); }, 800); }
function edRestore(snap) {
  const arbZ = () => JSON.stringify([S.arbolesEd || null, S.placed.filter(o => o.k === 'clear')]), arb0 = arbZ(); // UX M5: cambios de árboles y zonas de la goma
  const st = JSON.parse(snap), lakesBefore = S.placed.filter(o => o.k === 'lake');
  const sameEdits = JSON.stringify(st.e) === JSON.stringify(S.edits) && JSON.stringify(st.h || null) === JSON.stringify(S.huellones || null);
  const iSel = ED.elegido ? S.edits.indexOf(ED.elegido) : -1, kSel = ED.elegido ? ED.elegido.kind : null; // M1: la selección sigue al mismo elemento
  ED.opAbierta = false; ED.ultCmd = null; clearTimeout(ED.commitT); ED.numPend = false; ED.previaE0 = null; if (typeof edPreviaFin === 'function') edPreviaFin();
  S.edits = st.e; S.placed = st.p || []; S.huellones = st.h || null; const terr = JSON.stringify(st.t || null) !== JSON.stringify(S.pincelTerreno || null); S.pincelTerreno = st.t || null; /* UX M3 */ if (terr && typeof pincelCancelar === 'function') pincelCancelar(); ED.active = null; ED.elegido = null; if (OB.sel && !S.placed.includes(OB.sel)) OB.sel = null;
  S.arbolesEd = st.a || null; if (typeof arbMovCancelar === 'function') arbMovCancelar(); const arb = arb0 !== arbZ(); /* UX M5 */
  if (iSel >= 0 && S.edits[iSel] && S.edits[iSel].kind === kSel) { ED.elegido = ED.active = S.edits[iSel]; }
  if (!sameEdits) editsChanged(); else if (terr) { liveCommit(); if (typeof pincelPanel === 'function') pincelPanel(); } // UX M3: solo el terreno tocado
  if (arb && typeof arbAplicar === 'function') { ARB.msg = ''; arbAplicar(); } // UX M5
  const lakes = [...lakesBefore, ...S.placed.filter(o => o.k === 'lake')];
  if (lakes.length && S.base) obLakeCommit(lakes.map(o => obXY(o).concat([o.r]))); else obRefresh();
  obPanel();
}
function edUndo(redo) {
  const from = redo ? ED.redo : ED.undo, to = redo ? ED.undo : ED.redo; if (!from.length || ED.drag || (typeof PT !== 'undefined' && PT.trazo)) return; // M1: en medio de un arrastre no
  const snap = edSnap(); if (!ED.session) ED.session = { base: snap, t: Date.now(), n0: ED.undo.length }; // M1: deshacer después de OK vuelve a dejar algo sin confirmar
  to.push(snap); edRestore(from.pop()); edBar(); edAutoguardarPronto();
}
// OK: valida y confirma todo lo pendiente. M1: el historial se conserva (antes se vaciaba: ya no se podía deshacer lo confirmado).
function edConfirm() {
  if (!ED.session) return;
  const r = edR(), T = r ? r.total : Infinity; let bad = 0;
  S.edits = S.edits.filter(e => { if (!edValida(e)) { bad++; return false; } return true; });
  if (r) { const c = edClampLog(T, r.closed); bad += c.borrados.length; }
  const n = Math.max(0, ED.undo.length - (ED.session.n0 || 0)); ED.session = null; ED.opAbierta = false; ED.numPend = false; // M1: OK también da por aplicado el número recién escrito
  if (bad) { log(`Se descartaron ${bad} cambios con datos inválidos.`, 'err'); editsChanged(); } else if (ED.pending || (S.live && S.live.dirty)) liveCommit();
  if (typeof saveAutoNow === 'function') saveAutoNow();
  log(`Cambios confirmados (${n} operación${n === 1 ? '' : 'es'}). Se pueden seguir deshaciendo con ↶.`); edBar();
}
// Cancelar: vuelve exactamente al estado confirmado. M1: es un comando más (↶ lo deshace) y el historial se conserva.
function edCancel() {
  if (!ED.session) return;
  const base = ED.session.base, dirty = base !== edSnap(); ED.session = null;
  if (dirty) { ED.undo.push(edSnap()); if (ED.undo.length > 200) ED.undo.shift(); ED.redo = []; edRestore(base); }
  log('Cambios descartados: el tramo quedó como estaba (↶ deshace «Cancelar»).'); edBar(); if (dirty) edAutoguardarPronto();
}
// M1: «Volver al último guardado»: el estado del último archivo guardado o abierto (o de la generación). Deshacible.
function edMarcarGuardado(st) { ED.puntoGuardado = st ? JSON.stringify({ e: st.edits || [], p: st.placed || [], ...(st.huellones ? { h: st.huellones } : {}), ...(st.pincelTerreno ? { t: st.pincelTerreno } : {}), ...(st.arboles ? { a: st.arboles } : {}) }) : edSnap(); }
function edVolverAlGuardado() {
  const b = ED.puntoGuardado; if (b == null || b === edSnap()) return false;
  ED.opAbierta = false; ED.undo.push(edSnap()); if (ED.undo.length > 200) ED.undo.shift(); ED.redo = []; if (!ED.session) ED.session = { base: b, t: Date.now(), n0: ED.undo.length };
  edRestore(b); log('Volviste al último guardado (↶ lo deshace).'); edBar(); edAutoguardarPronto(); return true;
}
// descripción de cada operación del historial (comparando el estado antes y después)
function edOpLabel(a, b) {
  const A = JSON.parse(a), B = JSON.parse(b), ea = A.e || [], eb = B.e || [], txt = e => editTxtPlano(e);
  if ((A.t || B.t) && typeof pincelEtiqueta === 'function') { const t = pincelEtiqueta(A.t, B.t); if (t) return t; } // UX M3
  if ((A.a || B.a) && typeof ARBED !== 'undefined') { const t = ARBED.etiqueta(A.a, B.a); if (t) return t; } // UX M5
  if (eb.length > ea.length) return 'Nuevo: ' + txt(eb[eb.length - 1]);
  if (eb.length < ea.length) { const gone = ea.find(x => !eb.some(y => JSON.stringify(y) === JSON.stringify(x))); return 'Borrado: ' + (gone ? txt(gone) : 'cambio'); }
  for (let k = 0; k < eb.length; k++) if (JSON.stringify(ea[k]) !== JSON.stringify(eb[k])) return 'Ajuste: ' + txt(eb[k]);
  const pa = (A.p || []).length, pb = (B.p || []).length;
  return pb > pa ? `Objetos: +${pb - pa}` : pb < pa ? `Objetos: −${pa - pb}` : 'Objetos o árboles movidos';
}
let edBarT = 0; function edBarSoon() { clearTimeout(edBarT); edBarT = setTimeout(edBar, 120); }
function edBar() {
  const bar = $('#edBar'); if (!bar) return;
  const dirty = edPending(), n = Math.max(0, ED.undo.length - (ED.session && ED.session.n0 || 0)); // M1: los de la sesión (el historial es más largo)
  $('#edUndoB').disabled = !ED.undo.length; $('#edRedoB').disabled = !ED.redo.length;
  $('#edOk').disabled = !ED.session; $('#edCancel').disabled = !ED.session;
  $('#edState').textContent = ED.session ? (dirty ? (n ? `${n} cambio${n === 1 ? '' : 's'} sin confirmar` : 'Cambios sin confirmar' /* se deshizo algo ya confirmado */) : 'Sin cambios pendientes') : 'Todo confirmado';
  bar.classList.toggle('pend', dirty); for (const id of ['edOk', 'edCancel', 'edOk2', 'edCancel2']) { const b = $('#' + id); if (b) b.style.display = dirty ? '' : 'none'; } // UX M9: Confirmar y Cancelar, solo con algo sin confirmar
  if ($('#edBar2')) { $('#edUndo2').disabled = $('#edUndoB').disabled; $('#edRedo2').disabled = $('#edRedoB').disabled; $('#edOk2').disabled = $('#edOk').disabled; $('#edCancel2').disabled = $('#edCancel').disabled;
    $('#edState2').textContent = $('#edState').textContent; $('#edState2').style.color = dirty ? '#ffd200' : ''; }
  const h = $('#edHist'); if (h) { const L = []; for (let k = 0; k < ED.undo.length; k++) L.push(edOpLabel(ED.undo[k], ED.undo[k + 1] || edSnap()));
    h.innerHTML = (L.length ? L.map((t, k) => `<div>${k + 1}. ${escHtml(t)}</div>`).join('') + ED.redo.slice().reverse().map(() => '').join('') : '<div class="mut">Sin operaciones en esta sesión.</div>')
      + (ED.puntoGuardado != null && ED.puntoGuardado !== edSnap() ? '<div style="margin-top:6px"><button type="button" class="b sm" id="edVolverG" title="Vuelve al estado del último proyecto guardado o abierto (se puede deshacer)">⟲ Volver al último guardado</button></div>' : ''); // M1
    const vg = $('#edVolverG'); if (vg) vg.onclick = () => { if (confirm('¿Volver al último guardado? Se puede deshacer con ↶.')) edVolverAlGuardado(); }; }
}

// ---------- actualización en vivo ----------
// recalcula el camino con las ediciones actuales. Si solo cambiaron alturas o peralte, mueve los vértices
// existentes (rápido); si cambió el trazado, el ancho o la superficie, rearma solo las mallas del camino.
// 15/12 (FASE3 §6, «el editor 3D sigue usando buildRoute sincrónica: ~10 s trabado a 5 km»): el camino se rehace con
// Core.buildRouteAsync, que suelta el hilo cada ~40 ms y avisa la etapa. La cuenta corre sobre una COPIA de las ediciones
// (S.edits se cambia por la copia solo dentro de cada paso sincrónico), así lo que el usuario siga editando mientras tanto no
// se mezcla. Al terminar, si llegó otro pedido o las ediciones ya no son las de la copia, el resultado se descarta y se arma
// de nuevo con lo último (la última gana). Aplicar el resultado (mover vértices, cambiar mallas) es sincrónico, como antes.
// Una sola cola (ED.rb.run) hace, en orden: rehacer el camino, ajustar al soltar (liveCommitNow, sincrónico) y pintar las
// texturas tocadas (bandas de los costados y tiras del camino), que también ceden el hilo. Si llega otra edición mientras se
// pinta, lo que falta se deja anotado para el próximo ajuste y se atiende primero la edición.
// liveRoute() y liveCommit() devuelven una promesa que se cumple cuando la cola queda vacía (liveRoute: true = cambió el camino).
ED.rb = { run: null, again: false, commit: false, pint: null, ms: 40, aplicadas: 0 };
const edSame = (a, b, eps) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > eps) return false; return true; };
const edSecSig = E => JSON.stringify(E.filter(e => e.kind === 'section' || e.kind === 'floor' || e.kind === 'bank' || e.kind === 'piso')); // la sección cambia cunetas y taludes: hay que rehacer los costados
const ED_ETAPA = { perfil: 'perfil', eje: 'eje', tramos: 'tramos', secciones: 'secciones', relieve: 'relieve', franjas: 'franjas', 'cordón': 'cordón', huellas: 'huellas', cierre: 'cierre' };
function edRbProg(et, k, n) { if (ED.drag) return; const M5 = ED.stats && ED.stats.m5, zona = ED.stats && ED.stats.km && ED.stats.km.length ? ' (' + ED.stats.km.map(([a, b]) => `km ${(a / 1000).toFixed(2).replace('.', ',')}–${(b / 1000).toFixed(2).replace('.', ',')}`).join(', ') + (M5 && M5.n > 1 ? ` · sector${M5.k.length > 1 ? 'es' : ''} ${M5.k.map(k => k + 1).join(', ')} de ${M5.n}` : '') + ')' : ''; // ESTABILIDAD-LARGOS: qué sectores se rehacen
  const t = et === 'tiras' ? `Pintando la textura del camino${zona}: tramo ${k} de ${n}…` : et === 'bandas' ? `Pintando los costados${zona}: banda ${k} de ${n}…` : 'Rehaciendo el camino… (' + (ED_ETAPA[et] || et) + ')'; ED.rb.txt = t; if (typeof $ === 'function' && $('#vhint')) edHint(t); }
function edRbProgFin() { if (ED.rb.txt && typeof $ === 'function') { const h = $('#vhint'); if (h && h.textContent === ED.rb.txt) edHint(''); } ED.rb.txt = null; }
// arma (sin aplicar) el camino para las ediciones de este momento. null = no hay nada que rehacer o el resultado cambió por
// otro lado (regenerado); 'otra' = cambiaron las ediciones mientras se armaba: hay que volver a armar.
async function liveRouteCalc() {
  const R = S.result, L = S.live, B = S.base; if (!R || !L || R.mode !== 'route') return null;
  if (typeof edPreviaFin === 'function') edPreviaFin(true); // M1: la cuenta nunca lee vértices movidos por una vista previa (el núcleo por rango reusa las mallas vecinas)
  const old = R.res, o = R.o, txt = JSON.stringify(S.edits), copia = JSON.parse(txt);
  const copiaP = typeof CHARCOS !== 'undefined' && CHARCOS.on() ? JSON.parse(JSON.stringify((S.placed || []).filter(CHARCOS.es))) : null; // PHASE41-B: charcos a mano de este momento
  const paso = fn => { const vivo = S.edits, vp = S.placed; S.edits = copia; if (copiaP) S.placed = copiaP; try { return fn(); } finally { S.edits = vivo; if (copiaP) S.placed = vp; } };
  const vigente = () => S.result === R && S.live === L && R.res === old;
  const args = paso(() => ({ ...L.routeArgs, ...editFns(o, S.lastTotal, B.closed), cache: L.cache }));
  // M8-C2: arquitectura 2 (proyectos nuevos) → el núcleo rehace solo los bloques tocados (firma por estación + lo que cambió en la app)
  // las mallas del camino que están en el visor (ya pasadas por sideToTerrain): esas son las que quedan en los bloques que no se rehacen
  const charR = copiaP ? paso(() => CHARCOS.tramos(old)) : null, charDif = charR ? CHARCOS.distintos(L.charR, charR) : [];
  let prevM = null; if (old && old.arq === 2 && old.arq2 && args.arq === 2) { prevM = R.meshes.filter(m => m.route && !m.cattle); args.rango = { previo: { ...old, meshes: prevM }, sucio: edM8c2Sucios(L, copia).concat(charDif), haloCurvas: ED_M8C2.haloCurvas }; }
  // ESTABILIDAD-LARGOS: una sola pasada (antes: el perfil entero y, si no alcanzaba, todo el camino de nuevo desde cero). Al
  // llegar al perfil se decide: solo alturas/peralte → se corta ahí; si no, la misma cuenta sigue con las mallas.
  let prof = null, fast = false, secSig = null, corte = false;
  const onPerfil = p => { prof = p; if (ED.rb.again) { corte = true; return false; } // llegó otro pedido: no seguir con esto
    secSig = edSecSig(copia); fast = !(old.arq === 2) && !charDif.length /* M8-C2: en la arquitectura 2 se rehace exacto el bloque (no se mueven vértices a ojo) */ && p.C === old.C && edSame(p.W, old.W, 1e-6) && p.SURF.every((k, i) => k === old.SURF[i]) && secSig === (L.secSig || '[]') && (L.rutSig === undefined || typeof edRutSig !== 'function' || edRutSig(copia) === L.rutSig) && edLatSig(copia) === (L.latSig || '[]') /* UX M2: rehacer las mallas de la calzada */; return !fast; }; // M3-HUE: huellones (a mano, automáticos o barro) cambiados → rehacer la malla
  // el resultado guarda cierres sobre las opciones (o) de su cuenta: onPerfil se borra al terminar para que no quede enganchado
  // el camino ANTERIOR (old) de cada resultado nuevo (era una cadena: cada edición retenía todas las anteriores)
  const opc = { ...args, onPerfil }, t0 = performance.now(); let nr;
  // ESTABILIDAD-LARGOS (integración): si llega otro pedido mientras se arman las mallas, la cuenta se corta en el próximo paso (antes
  // solo se cortaba al llegar al perfil y el resto de la cuenta completa se hacía igual para tirarla)
  const CORTE = {}, prog = (et, k, n) => { if (ED.rb.again) throw CORTE; edRbProg(et, k, n); };
  try { nr = await Core.buildRouteAsync(opc, prog, ED.rb.ms, paso); } catch (e) { if (e !== CORTE) throw e; return 'otra'; } finally { opc.onPerfil = null; }
  ED.rb.msUlt = performance.now() - t0;
  if (!vigente()) return null; if (corte || ED.rb.again || JSON.stringify(S.edits) !== txt) return 'otra';
  if (!prof) { if (!nr) return null; prof = nr; secSig = edSecSig(copia); fast = false; } // un núcleo sin onPerfil: la cuenta completa sirve igual
  if (nr && nr.arq2 && nr.arq2.rango) ED_M8C2.stats = { ...nr.arq2.rango, ms: Math.round(ED.rb.msUlt) }; // M8-C2: qué bloques se rehicieron
  return { prof, nr: fast ? null : nr, fast, secSig, ed2: txt, prevM, charR: copiaP ? paso(() => CHARCOS.tramos(nr || old)) : null, charDif };
}
// UX M2: lomos y baches de un lado (los huellones de un lado van en edRutSig)
const edLatSig = E => typeof LATERAL === 'undefined' ? '[]' : JSON.stringify((E || []).filter(e => e.kind !== 'ruts' && LATERAL.es2D(e)));
function liveRoute() { ED.rb.again = true; return edRbStart(); }
// PHASE41-B: si los charcos a mano sobre la calzada ya no son los del piso actual (uno nuevo, movido, cambiado, borrado o deshecho), se rehace el camino en
// esos tramos (mismo recorrido que una edición) y el ajuste vuelve a apoyar el agua en su hueco. Mientras se arrastra, no: al soltar.
function edCharcosVivo() {
  const R = S.result, L = S.live; if (!R || !L || !L.charR || R.mode !== 'route' || !PV.byMesh || typeof CHARCOS === 'undefined' || !CHARCOS.on()) return null;
  if ((S.placed || []).some(CHARCOS.es)) R.aguaVieja = true; if (typeof OB !== 'undefined' && (OB.move || OB.paint)) return null;
  if (ED.rb.run && ED.rb.fase !== 'pint' && ED.rb.fase !== 'commit') return null; // ya se está rehaciendo: el ajuste del final vuelve a mirar
  if (!CHARCOS.distintos(L.charR, CHARCOS.tramos(R.res)).length) return null; R.aguaVieja = true;
  try { liveRoute(); return liveCommit(); } catch (e) { return liveFail(e); }
}
// M8-C2 (20/12/2026): tramos que la app cambió desde la última cuenta y que el núcleo no ve en sus firmas por estación (máscara del
// piso, pisos y cunetas a mano, huellones): el largo de cada edición que apareció, cambió o se borró, y los huellones cambiados.
// Sin referencia (primera edición después de generar sin L.ed2): todo. haloCurvas: lo que alcanza el banco de ripio de una curva
// (CURVAS: 40 m antes y 60 m después más el largo de la curva) cuando cambia la curvatura.
const ED_M8C2 = { haloCurvas: 200, stats: null };
function edM8c2Sucios(L, E) {
  if (L.ed2 == null) return [[0, 1e12]];
  const A = JSON.parse(L.ed2), sa = new Set(A.map(x => JSON.stringify(x))), sb = new Set(E.map(x => JSON.stringify(x))), out = [];
  for (const e of [...A.filter(x => !sb.has(JSON.stringify(x))), ...E.filter(x => !sa.has(JSON.stringify(x)))]) { let q = null; try { q = edExtent(e); } catch (err) { console.warn('M8-C2 extensión', err); }
    out.push(q && isFinite(q[0]) && isFinite(q[1]) ? [Math.min(q[0], q[1]), Math.max(q[0], q[1])] : [0, 1e12]); if (e.kind === 'serr' && e.auto && isFinite(e.b0) && isFinite(e.b1)) out.push([e.b0, e.b1]); /* UX M4: también donde estaba el automático */ }
  if (typeof edRutSig === 'function' && L.rutSig !== undefined) { const sig = edRutSig(E); if (sig !== L.rutSig) for (const q of edRutDif(L.rutSig, sig)) out.push([q[0], q[1]]); }
  return out;
}
function edRbStart() {
  const Q = ED.rb; if (Q.run) return Q.run;
  Q.run = (async () => {
    await null; // Q.run queda asignado antes de empezar: un pedido que llegue durante el primer paso se suma a esta corrida
    let cambio = false;
    try {
      while (Q.again || Q.commit || Q.pint) {
        Q.fase = Q.again ? 'calc' : Q.commit ? 'commit' : 'pint'; // M8-C (vista previa: solo mientras se pinta)
        if (Q.again) { Q.again = false; const c = await liveRouteCalc(); if (c === 'otra') { Q.again = true; continue; } if (c) { cambio = liveRouteApply(c) || cambio; Q.aplicadas++; } continue; }
        if (Q.commit) { Q.commit = false; liveCommitNow(); continue; }
        const p = Q.pint; Q.pint = null; await edPintar(p);
      }
    } catch (e) { Q.again = Q.commit = false; Q.pint = null; Q.run = null; edRbProgFin(); liveFail(e); return false; }
    Q.run = null; Q.fase = null; edRbProgFin(); return cambio;
  })();
  return Q.run;
}
// pinta lo que dejó anotado liveCommitNow: bandas de los costados de a una (paintSideBandsAsync) y tiras del camino con paintG
// del contexto actual de las tiras (la misma pintura que repaintStrips, cediendo). Si llega una edición o cambia el resultado,
// lo que falta vuelve a L.sbPend / L.stripRange y lo pinta el próximo ajuste.
async function edPintar(p) {
  const Q = ED.rb, vigente = () => S.result === p.R && S.live === p.L, corta = () => Q.again || !vigente();
  const bandas = [...p.only];
  for (let k = 0; k < bandas.length; k++) {
    if (corta()) { if (vigente()) { const P = p.L.sbPend || (p.L.sbPend = new Set()); for (const nm of bandas.slice(k)) P.add(nm); } return; }
    edRbProg('bandas', k + 1, bandas.length); await paintSideBandsAsync(p.r, new Set([bandas[k]]), { parcial: true } /* M8-C: solo las filas que cambiaron */);
  }
  if (!p.range || typeof STRIP_LEN === 'undefined') return;
  const C0 = S.stripCtx; if (!C0 || !C0.paintG) { if (typeof repaintStrips === 'function') for (const q of edRangos(p.range)) repaintStrips(q); return; }
  const rg = edRangos(p.range), ks = []; C0.strips.forEach((st, k) => { if (rg.some(q => !(st.d0 + STRIP_LEN < q[0] || st.d0 > q[1]))) ks.push(k); });
  for (let j = 0; j < ks.length; j++) {
    const k = ks[j], resto = () => { if (!vigente()) return; for (const kk of ks.slice(j)) edRango(p.L, kk * STRIP_LEN + 1, kk * STRIP_LEN + STRIP_LEN - 1); };
    if (corta()) { resto(); return; }
    const C = S.stripCtx, st = C && C.strips[k]; if (!st || !TEX[st.name]) continue;
    edRbProg('tiras', j + 1, ks.length);
    const g = C.paintG(k, TEX[st.name], { parcial: true } /* M8-C: solo las filas que cambiaron */); let t0 = performance.now(), cortada = false;
    while (!g.next().done) if (performance.now() - t0 > ED.rb.ms) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); if (corta()) { g.return(); cortada = true; break; } }
    if (cortada) { resto(); return; }
    stripsRefresh([st.name]);
  }
}
// espera a que no quede ninguna reconstrucción en curso (también las que se pidan mientras tanto)
async function edRouteIdle() { while (ED.rb.run) await ED.rb.run; }
function liveFail(e) { console.error(e); log('La edición en vivo falló (' + (e && e.message) + '); regenero todo.', 'err'); return edRegenerar(); }
// ESTABILIDAD-LARGOS: regenerar todo una sola vez a la vez. Si se pide de nuevo mientras regenera (otro fallo, otra lista de
// ediciones), se anota y se hace UNA vez más al terminar (antes podían quedar dos regeneraciones completas en paralelo: el doble de memoria).
function edRegenerar() {
  if (typeof edPreviaZonaFin === 'function') edPreviaZonaFin(); /* M8-C3: la vista previa de ancho/superficie/cuneta se saca */
  if (ED.regen) { ED.regenOtra = true; return ED.regen; }
  ED.regen = (async () => { try { do { ED.regenOtra = false; await applyEdits(); } while (ED.regenOtra); } finally { ED.regen = null; } })();
  return ED.regen;
}
// UX M2 · piedras de la calzada. La generación saca las piedras que caen en las huellas (V10.pruneStones), pero la edición en vivo nunca lo
// hizo: el bloque rehecho las volvía a tener, de los DOS lados. Una edición de un solo lado no puede cambiar el otro, así que en ese caso el
// bloque rehecho conserva el estado que tenía (podado o no). Las demás ediciones siguen como siempre (ver IMPLEMENTADO_UX_M2 §6).
const edDeUnLado = e => !!e && (e.kind === 'serr' /* UX M4: solo la calzada; el lado, en SERRUCHO.ladoCambio */ || e.lado === 'L' || e.lado === 'R' ? (typeof LATERAL !== 'undefined' && LATERAL.es2D(e)) : (e.side === 'L' || e.side === 'R') && (['section', 'segc', 'seg'].includes(e.kind) || (e.kind === 'piso' && (!e.road || e.road === 'keep'))));
// 'L' | 'R' = todo lo que cambió desde la última cuenta es de ese lado; 'los dos' = de un lado cada cosa, pero de distintos; null = no
function edDifLado(L, c, ed2Antes) {
  if (c.ed2 == null || ed2Antes == null) return null; const A = JSON.parse(ed2Antes), B = JSON.parse(c.ed2), sA = new Set(A.map(x => JSON.stringify(x))), sB = new Set(B.map(x => JSON.stringify(x)));
  const dif = [...A.filter(x => !sB.has(JSON.stringify(x))), ...B.filter(x => !sA.has(JSON.stringify(x)))]; let l0 = '', l1 = ''; try { l0 = JSON.stringify(JSON.parse(L.rutSig || '{}').l || 0); l1 = JSON.stringify(JSON.parse(edRutSig(B)).l || 0); } catch (err) { console.warn('M2 piedras', err); }
  if (dif.length ? !dif.every(edDeUnLado) : l0 === l1) return null; const Q = new Set(dif.map(e => e.kind === 'serr' ? SERRUCHO.ladoCambio(e, A, B) : e.lado || e.side)); return Q.size === 1 ? [...Q][0] : 'los dos';
}
function edPodaViva(L, c, nr, ed2Antes) {
  const lado = edDifLado(L, c, ed2Antes); L.ladoCommit = L.ladoCommit === undefined || L.ladoCommit === lado ? lado : null; // para liveCommitNow
  if (typeof V10 === 'undefined' || !V10.pruneStones || ed2Antes == null) return;
  const P = new Set(c.prevM || []), nuevas = nr.meshes.filter(m => !P.has(m)), blk = m => m.blk != null ? m.blk : '*', off = L.sinPoda || (L.sinPoda = new Set());
  const nuevo = typeof relieveV2 === 'function' && relieveV2(); // UX M6: en los proyectos nuevos se podan siempre, igual que al generar (los viejos siguen como estaban)
  if (!lado && !nuevo) { for (const m of nuevas) off.add(blk(m)); return; }
  V10.pruneStones({ meshes: nuevas.filter(m => m.stones && !off.has(blk(m))), dist: nr.dist });
  if (nuevas.some(m => m.stones && m.f && !m.f.length)) nr.meshes = nr.meshes.filter(m => !(m.stones && m.f && !m.f.length)); // un grupo que quedó sin piedras no puede llegar al KN5 (centro NaN)
}
// UX M4 · las calcomanías de los pozos se apoyan en la calzada CON los lomos de un lado, huellones y serruchos (así las arma la generación, app.js). La
// edición en vivo no las movía: quedaban flotando o enterradas hasta regenerar. Se ponen con la misma cuenta; solo los pozos que toca lo que cambió.
// `autos`: tramos [d0, d1] donde cambió un serrucho AUTOMÁTICO: ése va en la malla (no en lo lateral), así que ahí cambia también la altura base.
function edPozosLateral(R, antes, r, autos) {
  const m = R.meshes.find(q => q.name === 'OBJECTS_pozos' && q.lat), A = antes, B = r.lateral, AU = autos && r.meshH ? autos : []; if (!m || (!A && !B && !AU.length) || r.n < 2) return false; let t = false;
  const Q = m.lat, U = m.latU || (Object.defineProperty(m, 'latU', { value: new Map(), enumerable: false }), m.latU), toca = d => (A && A.toca(d, d)) || (B && B.toca(d, d)), enAuto = d => AU.some(q => d >= q[0] - 1 && d <= q[1] + 1);
  for (let k = 0; k < m.v.length; k++) { const d = Q[4 * k], au = enAuto(d); if (!au && !toca(d)) continue; const s = Q[4 * k + 1], i = Math.min(r.n - 2, Q[4 * k + 2]), hw = r.W[i] / 2, za = A ? A.z(d, s, hw, r.K[i], r.ejeMuerto(i)) : 0, zb = B ? B.z(d, s, hw, r.K[i], r.ejeMuerto(i)) : 0;
    const h0 = Q[4 * k + 3], h1 = au ? pozoAltura(r, i, d, s) : h0; if (za === zb && h0 === h1) continue; const V = m.v[k], u = U.has(k) ? U.get(k) : h0 + za + 0.012;
    V[2] = V[2] === u ? h1 + zb + 0.012 : V[2] + (h1 - h0) + zb - za; /* si otra edición ya la había movido: solo la diferencia */ Q[4 * k + 3] = h1; U.set(k, V[2]); t = true; }
  if (t && typeof pvSync === 'function') pvSync(m); return t; }
function liveRouteApply(c) {
  if (typeof edPreviaFin === 'function') edPreviaFin(); // M8-C: la vista previa liviana se deshace antes de aplicar el camino de verdad
  if (typeof edPreviaZonaFin === 'function') edPreviaZonaFin(); /* M8-C3: la vista previa de ancho/superficie/cuneta se saca */
  const R = S.result, L = S.live, B = S.base;
  const old = R.res, prof = c.prof, fast = c.fast, secSig = c.secSig, secSig0 = L.secSig || '[]';
  const ed2Antes = L.edPoda != null ? L.edPoda : L.ed2; if (c.ed2 != null) L.edPoda = c.ed2; L.secSig = secSig; if (c.ed2 != null) L.latSig = edLatSig(JSON.parse(c.ed2)); // UX M2
  if (c.ed2 != null) L.ed2 = c.ed2; /* M8-C2: ediciones de esta cuenta (referencia de la próxima) */
  R.aguaVieja = true; if (c.charR) { L.charR = c.charR; for (const q of c.charDif || []) edRango(L, q[0], q[1]); } // PHASE41-B
  let i0 = Infinity, i1 = -1, runs = [];
  if (fast) {
    const n = old.n, dh = new Float64Array(n), ds = new Float64Array(n);
    for (let i = 0; i < n; i++) { dh[i] = prof.hs[i] - old.hs[i]; ds[i] = prof.SL[i] - old.SL[i]; }
    runs = edRuns(n, i => Math.abs(dh[i]) > 1e-6 || Math.abs(ds[i]) > 1e-7); if (runs.length) { i0 = runs[0][0]; i1 = runs[runs.length - 1][1]; }
    ED.stats = { sectores: runs.length, puntos: runs.reduce((t, q) => t + q[1] - q[0] + 1, 0), mallasNuevas: 0, mallasReusadas: 0, mallasMovidas: 0, km: runs.slice(0, 4).map(q => [old.dist[q[0]], old.dist[q[1]]]) , m5: edSectoresM5(old, runs) };
    if (i1 >= 0) for (const m of R.meshes) {
      if (!m.route || !m.ri) continue;
      if (m.riMin == null) { m.riMin = Infinity; m.riMax = -1; for (const i of m.ri) { if (i < m.riMin) m.riMin = i; if (i > m.riMax) m.riMax = i; } }
      if (!runs.some(q => !(m.riMax < q[0] - 1 || m.riMin > q[1] + 1))) continue; ED.stats.mallasMovidas++;
      const mesh = PV.byMesh && PV.byMesh.get(m), a = mesh && mesh.geometry.attributes.position.array; let t = false;
      for (let v = 0; v < m.v.length; v++) {
        // índice del eje fraccionario (secciones intermedias cada 0,5 m): el cambio se interpola entre los dos puntos del eje
        const fi = m.ri[v], i = Math.floor(fi), u = fi - i, j = Math.min(n - 1, i + 1), dz = (dh[i] + ds[i] * m.rs[v]) * (1 - u) + (dh[j] + ds[j] * m.rs[v]) * u; if (dz === 0) continue;
        m.v[v][2] += dz; if (a) a[v * 3 + 1] += dz; t = true;
      }
      if (t && mesh) { mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere(); }
    }
    for (const k of ['hs', 'SL', 'W', 'SURF', 'DL', 'DR']) old[k] = prof[k];
    old.segs = prof.segs.concat(L.sideSegs);
  } else {
    const nr = c.nr; edPodaViva(L, c, nr, ed2Antes); // UX M2
    if (nr.sideBands && typeof paintSideBands === 'function') { const miss = new Set(); for (const m of nr.meshes) if (m.sideVis && !TEX[m.mat]) miss.add(m.mat); if (miss.size) paintSideBands(nr, miss); } // bandas pintadas nuevas (al soltar se repinta el tramo tocado)
    // ESTABILIDAD-LARGOS (16/12): tramos que cambiaron, cada uno por separado (antes: del primer cambio al último, y como mover
    // una curva corría todos los puntos hasta el final, el ajuste rehacía terreno, costados y texturas hasta el final del tramo).
    // Mismo largo (siempre en un tramo abierto: Core.formaLocal): punto por punto. Si cambió la cantidad de puntos (circuito
    // cerrado con ajustes de forma): por el principio y por el final, como antes.
    const igual = (p, q) => Math.abs(nr.C[p][0] - old.C[q][0]) < 1e-6 && Math.abs(nr.C[p][1] - old.C[q][1]) < 1e-6 && Math.abs(nr.hs[p] - old.hs[q]) < 1e-6 && Math.abs(nr.W[p] - old.W[q]) < 1e-6 && Math.abs(nr.SL[p] - old.SL[q]) < 1e-7;
    if (nr.n === old.n) runs = edRuns(nr.n, i => !igual(i, i) || nr.SURF[i] !== old.SURF[i]);
    else { let a = 0; const m0 = Math.min(nr.n, old.n); while (a < m0 && igual(a, a)) a++; let b = 0; while (b < m0 - a && igual(nr.n - 1 - b, old.n - 1 - b)) b++;
      edDirty(old, a, old.n - 1 - b); runs = [[a, nr.n - 1 - b]]; }
    if (nr.n === old.n) for (const q of runs) edDirty(old, q[0], q[1]);
    if (runs.length) { i0 = runs[0][0]; i1 = runs[runs.length - 1][1]; }
    if (prof.C !== old.C) L.dirtyXY = true;
    if (!edSame(prof.W, old.W, 1e-6)) L.dirtyXY = true;
    const keep = R.meshes.filter(m => !m.route), oldRoute = R.meshes.filter(m => m.route);
    for (const k of ['zone', 'sideJ', 'bridges']) nr[k] = old[k];
    nr.segs = nr.segs.concat(L.sideSegs);
    // el camino nuevo vuelve a llevar la textura continua (ripio, huellas, transiciones); la zona tocada se repinta al soltar
    if (S.stripCtx) { try { const painted = [], diferidas = []; buildRoadStrips(B, nr, R.o, { reuse: true, prev: S.stripCtx.strips, painted, diferir: diferidas }); stripsRefresh(painted);
      for (const k of diferidas) edRango(L, k * STRIP_LEN + 1, k * STRIP_LEN + STRIP_LEN - 1); // 15/12: las tiras más anchas se pintan al ajustar (cediendo), no acá
      for (const q of runs) edRango(L, (nr.dist[Math.max(0, q[0])] || 0) - 20, (nr.dist[Math.min(nr.n - 1, q[1] + 1)] || nr.total) + 20); } catch (e) { console.warn('tiras del camino', e); } } // solo los tramos que cambiaron
    if (S.terrMap && typeof sideToTerrain === 'function') { // pasto de los costados con el material del terreno
      if (c.prevM && nr.arq === 2) { const P = new Set(c.prevM), out = []; for (const m of nr.meshes) { if (P.has(m)) out.push(m); else for (const q of sideToTerrain([m])) out.push(q); } nr.meshes = out; } // M8-C2: las de los otros bloques ya están convertidas
      else nr.meshes = sideToTerrain(nr.meshes); }
    { const hue = typeof edRutSig === 'function', sig = hue ? edRutSig(S.edits) : JSON.stringify((S.edits || []).filter(e => e.kind === 'ruts').map(e => [e.d0, e.d1, e.D, e.rw, e.sep, e.irr, e.ramp])); // huellones: se repinta la tira donde cambiaron (M3-HUE: solo los tramos que cambiaron, también los automáticos)
      if (L.rutSig !== undefined && L.rutSig !== sig) for (const q of (hue ? edRutDif(L.rutSig, sig) : edDifLista(JSON.parse(L.rutSig || '[]'), JSON.parse(sig)))) if (!(Array.isArray(q) && (q.includes('L') || q.includes('R'))) /* UX M2: el huellón de un lado no cambia la pintura */) edRango(L, q[0] - 20, q[1] + 20); // ESTABILIDAD-LARGOS: cada tramo cambiado por separado (no el casco)
      L.rutSig = sig; }
    if (typeof SERRUCHO !== 'undefined' && c.ed2 != null && ed2Antes != null) for (const q of SERRUCHO.autosCambio(JSON.parse(ed2Antes), JSON.parse(c.ed2))) edRango(L, q[0] - 10, q[1] + 10); // UX M4: la tira pintada oscurece los valles del serrucho automático
    // ESTABILIDAD-LARGOS: las mallas del camino que salieron IGUALES (fuera de los tramos tocados) no se rehacen en el visor:
    // se conserva la malla vieja (misma geometría en la GPU). Solo se sacan (dispose) y agregan las que cambiaron.
    const re = edReusar(oldRoute, nr.meshes);
    re.quitar.forEach(pvRemove); for (const [v, m] of re.pares) edPasarMalla(v, m);
    const arr0 = R.meshes; R.res = nr; R.meshes = [...keep, ...nr.meshes];
    if (typeof edPozosLateral === 'function') edPozosLateral(R, old.lateral, nr, typeof SERRUCHO !== 'undefined' && c.ed2 != null && ed2Antes != null ? SERRUCHO.autosCambio(JSON.parse(ed2Antes), JSON.parse(c.ed2)) : null); // UX M4
    arr0.length = 0; // la lista anterior queda vacía: la generación la guarda en un cierre (S.live) y retenía todas las mallas viejas
    re.nuevas.forEach(pvAdd);
    // charcos a mano (objetos.js) se amoldan a la superficie del camino ACTUAL; además así no queda retenido el camino de la
    // generación entero (AGUA_RES lo guardaba para siempre: ~0,8 GB a 6 km)
    if (typeof globalThis !== 'undefined' && globalThis.AGUA_RES === old) globalThis.AGUA_RES = nr;
    edSoltarViejo(old, nr);
    ED.stats = { sectores: runs.length, puntos: runs.reduce((t, q) => t + q[1] - q[0] + 1, 0), mallasNuevas: re.nuevas.length, mallasReusadas: re.reusadas, mallasMovidas: 0, km: runs.slice(0, 4).map(q => [nr.dist[q[0]], nr.dist[q[1]]]) , m5: edSectoresM5(nr, runs) };
    if (prof.C !== old.C) { R.info.ll = nr.C.map(p => B.P.inv(p[0], p[1])); R.outline = [nr.C]; }
  }
  const r = R.res; S.lastTotal = r.total; R.length = r.total;
  for (const q of runs) edDirty(r, q[0], q[1]);
  // ESTABILIDAD-LARGOS: cunetas, secciones, pisos y peraltes cambian la PINTURA de los costados aunque el eje y las mallas queden
  // iguales: el tramo de cada una de esas ediciones que cambió se marca para repintar sus bandas (antes no se repintaba nada y la
  // cuneta nueva recién se veía al regenerar)
  if (secSig !== secSig0) { const iDe = d => { let a = 0, b = r.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (r.dist[m] <= d) a = m; else b = m; } return a; };
    for (const e of edDifLista(JSON.parse(secSig0), JSON.parse(secSig))) { const d0 = e.d0 ?? e.d, d1 = e.d1 ?? e.d; if (isFinite(d0) && isFinite(d1)) edDirty(r, iDe(Math.max(0, d0 - 10)), iDe(Math.min(r.total, d1 + 10))); } }
  // barras de los guardaganados
  const cm = R.meshes.filter(m => m.cattle); cm.forEach(pvRemove);
  R.meshes = R.meshes.filter(m => !m.cattle); const nc = [...cattleMeshes(r), ...barrierMeshes(r), ...tunnelMeshes(r)]; R.meshes.push(...nc); nc.forEach(pvAdd);
  if (!fast && typeof L.soltarGen === 'function') L.soltarGen(R.res, R.meshes); // ESTABILIDAD-LARGOS (integración): la generación deja de retener el camino viejo (app.js)
  return i1 >= 0;
}
// zonas del ajuste: los rectángulos de cada tramo, unidos si se pisan (con el margen del terreno). Si alguien agrandó el total
// por su cuenta (lagos), ese total va entero, como antes.
function edZonas(q0, pad) {
  if (!q0.rects || !q0.rx || q0.minx < q0.rx.minx || q0.miny < q0.rx.miny || q0.maxx > q0.rx.maxx || q0.maxy > q0.rx.maxy) return [q0];
  const Z = q0.rects.map(z => ({ ...z })); let junto = true;
  while (junto) { junto = false;
    for (let a = 0; a < Z.length && !junto; a++) for (let b = a + 1; b < Z.length; b++) { const A = Z[a], B = Z[b];
      if (A.maxx + 2 * pad < B.minx || B.maxx + 2 * pad < A.minx || A.maxy + 2 * pad < B.miny || B.maxy + 2 * pad < A.miny) continue;
      Z[a] = { minx: Math.min(A.minx, B.minx), miny: Math.min(A.miny, B.miny), maxx: Math.max(A.maxx, B.maxx), maxy: Math.max(A.maxy, B.maxy), d0: Math.min(A.d0, B.d0), d1: Math.max(A.d1, B.d1) };
      Z.splice(b, 1); junto = true; break; } }
  return Z;
}
// índices i (0..n-1) donde cambio(i): tramos [i0, i1], unidos si los separan menos de 25 puntos (50 m)
function edRuns(n, cambio) {
  const out = []; for (let i = 0; i < n; i++) { if (!cambio(i)) continue; const z = out[out.length - 1]; if (z && i - z[1] <= 25) z[1] = i; else out.push([i, i]); }
  return out;
}
// tiras del camino a repintar: lista de rangos [a, b] en metros (antes un solo rango: dos cambios lejos repintaban todo lo del
// medio; y un rango NaN — peralte, que no tiene `d` — repintaba TODAS las tiras del tramo)
function edRango(L, a, b) {
  if (!L || !isFinite(a) || !isFinite(b) || b < a) return;
  const R = (Array.isArray(L.stripRange) && Array.isArray(L.stripRange[0]) ? L.stripRange : L.stripRange ? [L.stripRange] : []).concat([[a, b]]).sort((x, y) => x[0] - y[0]), out = [];
  for (const q of R) { const z = out[out.length - 1]; if (z && q[0] <= z[1] + 2) z[1] = Math.max(z[1], q[1]); else out.push(q.slice()); }
  L.stripRange = out;
}
const edRangos = v => !v ? [] : Array.isArray(v[0]) ? v : [v];
// elementos que están en una lista y no en la otra (cambiaron, aparecieron o se borraron)
function edDifLista(A, B) { const k = x => JSON.stringify(x), sA = new Set(A.map(k)), sB = new Set(B.map(k)); return [...A.filter(x => !sB.has(k(x))), ...B.filter(x => !sA.has(k(x)))]; }
// mallas del camino rehecho: las que son idénticas a una vieja (material, vértices, caras, uv, índices del eje, banderas y el nombre
// sin los números de orden) se quedan con la malla del visor de la vieja (misma geometría en la GPU: no se rearma ni se sube de
// nuevo). Se usan SIEMPRE los objetos nuevos (los del camino rehecho, con su nombre nuevo): el resultado es el mismo que rehacer todo.
// Devuelve los pares [vieja, nueva] a pasar, las nuevas a agregar y las viejas a sacar.
const edNomBase = n => String(n || '').replace(/\d+/g, '#');
function edMismaMalla(a, b) {
  if (a.mat !== b.mat || edNomBase(a.name) !== edNomBase(b.name) || a.v.length !== b.v.length || a.f.length !== b.f.length || (a.uv || []).length !== (b.uv || []).length) return false;
  for (const k of ['pvHide', 'physOnly', 'sideVis', 'road', 'side', 'terrain', 'sideTerr']) if (!!a[k] !== !!b[k]) return false;
  const nums = (x, y) => { if (!x !== !y) return false; if (!x) return true; if (x.length !== y.length) return false; for (let i = 0; i < x.length; i++) { const p = x[i], q = y[i]; if (typeof p === 'number') { if (p !== q) return false; continue; } if (!q || p.length !== q.length) return false; for (let j = 0; j < p.length; j++) if (p[j] !== q[j]) return false; } return true; };
  return nums(a.v, b.v) && nums(a.f, b.f) && nums(a.uv, b.uv) && nums(a.n, b.n) && nums(a.ri, b.ri) && nums(a.rs, b.rs) && nums(a.ds, b.ds);
}
// ESTABILIDAD-LARGOS (integración con M5, 20/12): los tramos tocados expresados en SECTORES de M5 (Core.planSectores: el dueño de
// cada pieza es el sector de la estación más cercana; es el mismo reparto que usa la generación por sector y la exportación por
// sectores). Con window.M5_VENTANA se usa el largo de esa ventana; si no, el de M5 por defecto (1200 m). Solo informa (progreso,
// ED.stats, tests): la invalidación real sigue siendo por tramo (edRuns), que es más fina que un sector.
function edSectoresM5(r, runs) {
  if (!r || !runs || !runs.length || typeof Core.planSectores !== 'function') return null;
  const v = typeof m5Ventana === 'function' ? m5Ventana() : null, largo = v ? v.largo : 1200, P = Core.planSectores(r.C, r.dist, { largo }), ks = new Set();
  for (const [a, b] of runs) for (let k = P.deD(r.dist[Math.max(0, a - 2)]); k <= P.deD(r.dist[Math.min(r.n - 1, b + 2)]); k++) ks.add(k);
  return { largo, n: P.n, k: [...ks].sort((x, y) => x - y) };
}
function edReusar(viejas, nuevas) {
  // M8-C2: con la arquitectura 2 el núcleo devuelve los MISMOS objetos para los bloques que no rehízo: pasan directo (sin comparar)
  const mismas = new Set(viejas), resto = []; let pares0 = [];
  for (const m of nuevas) if (mismas.has(m)) pares0.push([m, m]); else resto.push(m);
  if (pares0.length) { const usa = new Set(pares0.map(p => p[0])), r = edReusar(viejas.filter(v => !usa.has(v)), resto); r.pares = pares0.concat(r.pares); r.reusadas += pares0.length; return r; }
  const pool = new Map(), clave = m => m.mat + '|' + m.v.length + '|' + m.f.length; for (const m of viejas) { const k = clave(m); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(m); }
  const usadas = new Set(), pares = [], agregar = [];
  for (const m of nuevas) { const c = pool.get(clave(m)), v = c && c.find(o => !usadas.has(o) && edMismaMalla(o, m));
    if (v) { usadas.add(v); pares.push([v, m]); } else agregar.push(m); }
  return { pares, nuevas: agregar, quitar: viejas.filter(m => !usadas.has(m)), reusadas: pares.length };
}
// ESTABILIDAD-LARGOS: el camino reemplazado ya no lo usa nadie, pero cierres de la generación (S.live: opciones del camino y del
// terreno se arman en el mismo contexto que el resultado) lo dejan vivo: se le sacan las mallas y los cierres (que retienen toda
// la cuenta que lo armó: secciones, piedras…). Queda un objeto chico. No se toca si todavía es el actual o si una pintura diferida
// de la generación (DEFER.side) lo va a usar.
function edSoltarViejo(old, actual) {
  if (!old || old === actual || (S.result && S.result.res === old)) return;
  if (typeof DEFER !== 'undefined' && DEFER && DEFER.side === old) return;
  if (S.stripCtx && S.stripCtx.res === old) return;
  old.meshes = []; for (const k of Object.keys(old)) if (typeof old[k] === 'function') delete old[k];
  old.__soltado = true;
}
// la malla del visor de la vieja pasa a la nueva (misma geometría); sin visor (tests) no hay nada que pasar
function edPasarMalla(vieja, nueva) {
  const mesh = PV.byMesh && PV.byMesh.get(vieja); if (!mesh) return;
  PV.byMesh.delete(vieja); PV.byMesh.set(nueva, mesh); mesh.userData.src = nueva; mesh.name = nueva.name;
}
function edMeshBB(m) {
  if (m._bb) return m._bb;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const v of m.v) { if (v[0] < a) a = v[0]; if (v[0] > c) c = v[0]; if (v[1] < b) b = v[1]; if (v[1] > d) d = v[1]; }
  return (m._bb = { minx: a, miny: b, maxx: c, maxy: d });
}
const edHit = (bb, q) => bb.maxx >= q.minx && bb.minx <= q.maxx && bb.maxy >= q.miny && bb.miny <= q.maxy;
// zona a recalcular al soltar (en metros del modelo)
// ESTABILIDAD-LARGOS: además del rectángulo total (que también usan los lagos de objetos.js), cada tramo tocado deja su propio
// rectángulo en q.rects: el ajuste recalcula el terreno, los objetos y los costados solo ahí (dos curvas lejos = dos zonas chicas).
function edDirty(r, i0, i1) {
  const L = S.live; i0 = Math.max(0, i0 - 2); i1 = Math.min(r.n - 1, i1 + 2); if (i1 < i0) return;
  const q = L.dirty || (L.dirty = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity });
  const z = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity, d0: r.dist[i0], d1: r.dist[i1] };
  q.d0 = Math.min(q.d0 ?? Infinity, z.d0); q.d1 = Math.max(q.d1 ?? -Infinity, z.d1);
  for (let i = i0; i <= i1; i++) { const [x, y] = r.C[i]; if (x < z.minx) z.minx = x; if (x > z.maxx) z.maxx = x; if (y < z.miny) z.miny = y; if (y > z.maxy) z.maxy = y; }
  q.minx = Math.min(q.minx, z.minx); q.maxx = Math.max(q.maxx, z.maxx); q.miny = Math.min(q.miny, z.miny); q.maxy = Math.max(q.maxy, z.maxy);
  (q.rects || (q.rects = [])).push(z); q.rx = { minx: Math.min(q.rx ? q.rx.minx : Infinity, z.minx), miny: Math.min(q.rx ? q.rx.miny : Infinity, z.miny), maxx: Math.max(q.rx ? q.rx.maxx : -Infinity, z.maxx), maxy: Math.max(q.rx ? q.rx.maxy : -Infinity, z.maxy) };
}
// al soltar: laterales, terreno de la zona editada, objetos apoyados encima, agarre y notas
// liveCommit: si hay un cambio pendiente o el camino se está rehaciendo, espera a que termine (una sola vez aunque lo pidan
// varios) y recién ahí ajusta laterales, terreno y paneles. Sin nada en curso corre en el momento, como antes. Devuelve una promesa.
function liveCommit() {
  if (!S.result || !S.live) return Promise.resolve();
  const Q = ED.rb; if (ED.pending) { ED.pending = false; Q.again = true; }
  if (!Q.run && !Q.again) { liveCommitNow(); return Q.pint ? edRbStart() : Promise.resolve(); } // nada en curso: el ajuste corre ya (como antes); la pintura, después
  Q.commit = true; return edRbStart();
}
// terreno de un rectángulo y lo que se apoya en él. lc: lado editado (UX M2) o null. solo (UX M3): 'pincel' | 'libre' = cambiaron pinceladas, no el camino
function edTerrenoZona(R, L, r, q, touched, lc, solo) {
    const ter = R.ter, o = L.terOpts;
    const pt = Core.patchTerrain(ter, o, q, solo), old = new Map();
    for (let k = 0; k < pt.changed.length; k += 2) old.set(pt.changed[k], pt.changed[k + 1]);
    if (old.size) {
      for (const m of R.meshes) if (m.terrain && m.gk && edHit(edMeshBB(m), q)) {
        let t = false; for (let v = 0; v < m.v.length; v++) { const k = m.gk[v]; if (old.has(k)) { m.v[v][2] = ter.H[k]; t = true; } }
        if (t) touched.add(m);
      }
      // árboles, piedras, alambrados, carteles…: suben o bajan lo mismo que el terreno debajo
      const { nx, ny } = ter, bb = R.bbox, res = o.res;
      const sgL = lc === 'L' ? 1 : lc === 'R' ? -1 : 0, enCamino = (x, y) => { const p = edNearestD(x, y), P = r.SP && r.SP[p.i] && r.SP[p.i][p.lat > 0 ? 0 : 1]; return p.dist < 60 && Math.abs(p.lat) <= r.W[p.i] / 2 + (P ? P.xe : 0); } /* UX M3, sin proteger: lo apoyado en el camino (que no se mueve) queda */, otroLado = (x, y) => { const p = edNearestD(x, y); return p.dist < 60 && !(p.lat * sgL > r.W[p.i] / 2); }; // ni lo que está sobre la calzada (una edición de un lado no mueve su eje)
      const dAt = (x, y) => {
        const fi = (x - bb.minx) / res, fj = (y - bb.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
        if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return 0;
        const a = fi - i, b = fj - j, dk = k => old.has(k) ? ter.H[k] - old.get(k) : 0, k = j * nx + i;
        const dz = dk(k) * (1 - a) * (1 - b) + dk(k + 1) * a * (1 - b) + dk(k + nx) * (1 - a) * b + dk(k + nx + 1) * a * b; return dz && ((sgL && otroLado(x, y)) || (solo === 'libre' && enCamino(x, y))) ? 0 : dz;
      };
      for (const m of R.meshes) {
        if (m.terrain || m.route || m.side || m.cattle || (solo && m.placed) || !edHit(edMeshBB(m), q)) continue;
        let t = false; const movidos = new Set();
        if (m.far && (solo || o.pincel)) { const f = Core.terrenoMenorFn(ter, bb, res); for (const v of m.v) { if (v[0] < q.minx || v[0] > q.maxx || v[1] < q.miny || v[1] > q.maxy) continue; const h = f(v[0], v[1]); if (h != null && h - HZ.SINK !== v[2]) { v[2] = h - HZ.SINK; t = true; } } if (t) touched.add(m); continue; } // UX M3: el horizonte, con la cuenta de buildHorizon
        if (m.block || m.blocks) { // cada árbol / mata / piedra se mueve entero, según el suelo bajo su base (por vértice se deformaba: copas colgando)
          for (const [b0, L] of Core.blocksOf(m)) {
            let z0 = Infinity, bx = 0, by = 0, nb = 0;
            for (let k = 0; k < L; k++) z0 = Math.min(z0, m.v[b0 + k][2]);
            for (let k = 0; k < L; k++) { const v = m.v[b0 + k]; if (v[2] - z0 < 0.6) { bx += v[0]; by += v[1]; nb++; } }
            bx /= nb; by /= nb; if (bx < q.minx || bx > q.maxx || by < q.miny || by > q.maxy) continue;
            const dz = dAt(bx, by); if (!dz) continue;
            for (let k = 0; k < L; k++) { const v = m.v[b0 + k]; if (movidos.has(v)) continue; movidos.add(v); v[2] += dz; } t = true; // un vértice compartido (cara de adelante y de atrás de un racimo) se mueve una sola vez
          }
        } else for (const v of m.v) { if (movidos.has(v) || v[0] < q.minx || v[0] > q.maxx || v[1] < q.miny || v[1] > q.maxy) continue; const dz = dAt(v[0], v[1]); if (dz) { movidos.add(v); v[2] += dz; t = true; } }
        if (t) touched.add(m);
      }
      if (R.bibInstancias) for (const b of R.bibInstancias) if (b.x >= q.minx && b.x <= q.maxx && b.y >= q.miny && b.y <= q.maxy) { const dz = dAt(b.x, b.y); if (dz) b.z += dz; } // UX M3: los árboles de la biblioteca se arman al exportar con esta altura. UX M5: también al cambiar la altura del camino (antes quedaban flotando o enterrados en el KN5 hasta regenerar)
    }
}
function liveCommitNow() {
  const R = S.result, L = S.live; if (!R || !L) return;
  const r = R.res, B = S.base, routeSegs = r.segs.slice(0, r.segs.length - L.sideSegs.length);
  const lc = L.ladoCommit; L.ladoCommit = undefined; // UX M2: si solo se editó un lado, lo del otro (charcos, piedras, matas) no se mueve
  const arb5 = typeof arbSoltarBosque === 'function' ? arbSoltarBosque(R) : null; // UX M5: el bosque original vuelve a su lugar; abajo se le aplican otra vez los cambios a mano
  const q0 = L.dirty; L.dirty = null; const xy = L.dirtyXY; L.dirtyXY = false;
  if (typeof pincelPreviaFin === 'function') pincelPreviaFin(true); const pz = typeof pincelCambio === 'function' ? pincelCambio(L) : null, touched = new Set(); // UX M3: pinceladas que aparecieron, cambiaron o se borraron
  const only = new Set(L.sbPend || []); L.sbPend = null; // bandas de los costados a repintar (se pintan al final, cediendo: edPintar)
  const TO = L.terOpts || { flat: 0, blend: 0 }, zonas = q0 ? edZonas(q0, Math.max(TO.flat, r.EX || 0) + TO.blend + (TO.edgeFix ? 55 : 0) + 12) : [];
  if (q0 && r.sideBands && typeof paintSideBands === 'function') { const SB = r.SB || {}, SP = isFinite(SB.P) && SB.P > 0 ? SB.P : 100; for (const z of (q0.rects || [q0])) if (isFinite(z.d0)) for (let p = Math.floor((z.d0 - 10) / SP); p <= Math.floor((z.d1 + 10) / SP); p++) { only.add('sb_L_' + p); only.add('sb_R_' + p); } }
  if (q0) {
    // caminos laterales: se vuelven a pegar al camino
    if (L.sideArgs) {
      R.meshes.filter(m => m.side).forEach(pvRemove); R.meshes = R.meshes.filter(m => !m.side);
      const sd = Core.buildSideRoads({ ...L.sideArgs, routeSegs }); sd.meshes.forEach(m => { m.side = true; R.meshes.push(m); pvAdd(m); });
      L.sideSegs = sd.segs;
      r.sideJ = sd.junctions.map(p => edNearestD(p[0], p[1]).d);
    }
    r.segs = routeSegs.concat(L.sideSegs);
    // terreno: solo los rectángulos afectados (uno por zona tocada)
    const ter = R.ter, o = L.terOpts, pad = Math.max(o.flat, r.EX || 0) + o.blend + (o.edgeFix ? 55 : 0) + 12;
    o.segs = r.segs;
    for (const qz of zonas) {
    let q = { minx: qz.minx - pad, miny: qz.miny - pad, maxx: qz.maxx + pad, maxy: qz.maxy + pad }; if (o.pincel) q = o.pincel.extender(q, o.res); // UX M3: «Suavizar» lee a los vecinos
    edTerrenoZona(R, L, r, q, touched, lc);
    // si el camino se movió o se ensanchó: sacar los árboles y piedras que quedaron encima
    if (xy) {
      const gnd = typeof obGround === 'function' ? obGround(typeof ter !== 'undefined' ? ter : undefined) : null, rd = Core.roadDistFn(r.segs, true), M = 20, qq = { minx: q.minx - M, miny: q.miny - M, maxx: q.maxx + M, maxy: q.maxy + M }; // la zona sucia es la del eje: un camino ensanchado llega varios metros más allá
      for (const m of R.meshes) {
        if (!(m.block || m.blocks) || !edHit(edMeshBB(m), qq)) continue;
        const lim = m.mat === 'tree' || m.mat === 'lenga' || m.mat === 'leaves' ? 1.0 : 0.4; let t = false;
        for (const [b, L] of Core.blocksOf(m)) {
          let cx = 0, cy = 0; for (let k = 0; k < L; k++) { cx += m.v[b + k][0]; cy += m.v[b + k][1]; } cx /= L; cy /= L;
          if (cx < qq.minx || cx > qq.maxx || cy < qq.miny || cy > qq.maxy) continue;
          if (m.v[b][0] === m.v[b + 1][0] && m.v[b][1] === m.v[b + 1][1] && m.v[b][2] === m.v[b + 1][2]) continue; // ya quitado
          let hit = rd(cx, cy, 12) < lim;
          if (!hit && (m.mat === 'leaves' || m.mat === 'bark' || m.mat === 'tree')) { let z0 = Infinity; for (let k = 0; k < L; k++) z0 = Math.min(z0, m.v[b + k][2]); // árbol o arbusto con una parte baja (menos de 3,2 m sobre el suelo) encima del camino nuevo
            for (let k = 0; k < L && !hit; k++) { const v = m.v[b + k]; if (rd(v[0], v[1], 4) >= 0.4) continue; const g = gnd ? gnd(v[0], v[1]) : null; if (v[2] - (g == null ? z0 : g) < 3.4) hit = true; } }
          if (hit) { const p0 = m.v[b].slice(); for (let k = 0; k < L; k++) m.v[b + k] = p0.slice(); t = true; }
        }
        if (t) touched.add(m);
      }
      // UX M5: lo mismo con los árboles y las rocas de la biblioteca (solo salen en el KN5; antes quedaban en el medio del camino nuevo hasta regenerar)
      for (const b of R.bibInstancias || []) if (!b.tapada && b.x >= qq.minx && b.x <= qq.maxx && b.y >= qq.miny && b.y <= qq.maxy && rd(b.x, b.y, 12) < (/^P\d/.test(b.tipo) ? 0.4 : 1.0)) b.tapada = 1;
    }
    } // zonas
  }
  if (pz) { for (const z of pz.zonas) edTerrenoZona(R, L, r, z, touched, null, pz.solo); pincelTrasCambio(L); }
  if (arb5) arbRearmar(R, arb5, touched); // UX M5
  touched.forEach(pvSync); if ((pz || (typeof CHARCOS !== 'undefined' && CHARCOS.on() && ((S.placed || []).some(CHARCOS.es) || (L.charR || []).length))) && S.placed && S.placed.length && typeof obRefresh === 'function') obRefresh(); // UX M3: los objetos puestos a mano se vuelven a apoyar enteros
  if (q0 && xy && S.pincelTerreno && typeof pincelRevisar === 'function' && pincelRevisar(B, r)) L.terOpts.pincelDato = S.pincelTerreno; // UX M3: ¿el camino se movió cerca de lo editado? (aviso)
  if (pz && !q0 && !only.size && !L.stripRange) { drawProfile(); edRefresh(true); return; } // UX M3: solo terreno: el camino, sus notas y sus texturas no cambian
  const range = edRangos(L.stripRange); L.stripRange = null;
  if ((only.size && r.sideBands) || range.length) { const Q = ED.rb, P = Q.pint && Q.pint.R === R && Q.pint.L === L ? Q.pint : null; // se suma a lo que ya estaba anotado
    const tmp = {}; for (const q of [...edRangos(P && P.range), ...range]) edRango(tmp, q[0], q[1]);
    Q.pint = { R, L, r, only: new Set([...(P ? P.only : []), ...(r.sideBands ? only : [])]), range: tmp.stripRange || null }; }
  // análisis y paneles
  R.info.grip = gripAnalysis(r); r.bridges = r.bridges || []; R.info.notes = (typeof notesWithUser === 'function' ? notesWithUser(r, paceNotes(r, R.info.grip)) : paceNotes(r, R.info.grip));
  R.spawnList = routeEmpties(r, R.o, r.closed);
  drawProfile(); drawHeat(); renderCrit(); renderEdits(); drawSel(); renderNotes(); edRefresh();
}
// ESTABILIDAD-LARGOS: si rehacer el camino tarda (tramos largos: la última vez más de ED_ARRASTRE_MS), mientras se arrastra no se
// rehace en cada movimiento del mouse (cada pedido nuevo tiraba el anterior a medio hacer y la pestaña quedaba ocupada sin mostrar
// nada): se anota y se rehace UNA vez al soltar. En tramos cortos sigue en vivo como siempre.
const ED_ARRASTRE_MS = 350;
// ESTABILIDAD-LARGOS (integración 20/12, dato de la PC de Lucas: una edición llamaba buildRoute 5 veces): «tramo lento» también ANTES
// de la primera reconstrucción (msUlt todavía 0) si el recorrido pasa ED_LARGO_M: así la primera edición de la sesión tampoco dispara
// una reconstrucción por cada movimiento del mouse o cada tecla.
const ED_LARGO_M = 1500;
const edLento = () => (ED.rb.msUlt || 0) > ED_ARRASTRE_MS || (!ED.rb.msUlt && (S.lastTotal || 0) > ED_LARGO_M);
const edDiferir = () => !!ED.drag && edLento();
/* M8-C (20/12): VISTA PREVIA LIVIANA en tramos lentos. Mientras se arrastra (o se tipea) un lomo o un bache, la reconstrucción del
   camino se deja para el final (edDiferir / números agrupados), pero el visor ya muestra el cambio: los vértices del camino que
   tocan el lomo se suben o bajan por su índice del eje (ri) con la diferencia del perfil del lomo (la misma campana que editFns),
   como el camino rápido de liveRouteApply. Es una vista previa: al soltar se devuelven los vértices EXACTAMENTE a como estaban
   (posiciones, normales y alturas del modelo guardadas) y se consolida con la cuenta de siempre (misma calidad final). */
const EDPV = { mallas: null, n: 0, ms: 0 };
const ED_PREVIA_KINDS = new Set(['bump', 'pothole', 'cattle', 'rasante', 'jump', 'raise', 'bank', 'shape', 'serr' /* UX M4 */]); // M1: + guardaganado, rasante, salto, altura de un punto, peralte y curva (antes: lomo y bache)
/* M1 (22/12/2026): VISTA PREVIA COMÚN POR VÉRTICES. La misma mecánica de M8-C (mover los vértices de la calzada que ya están en el visor por su
   índice del eje ri y su posición lateral rs) para todas las ediciones cuyo efecto sobre la calzada se puede escribir como una diferencia por
   estación: altura del eje dh (lomo, bache, guardaganado, rasante, salto, altura de un punto: las mismas fórmulas de editFns), pendiente
   transversal dsl (peralte: hacia el peralte nuevo con una rampa de 16 m, como el suavizado del núcleo) y planta dx, dy (curva: la campana
   de shapeAt). Es una VISTA PREVIA aproximada (no rehace bloques, terreno ni texturas): al terminar se devuelven posiciones, normales y el
   modelo EXACTAMENTE como estaban y la consolidación hace la cuenta de siempre (la salida final no depende de la vista previa). */
function edPreviaPerfil(e, x) { // aporte de la edición a la altura del eje en x (las mismas fórmulas de editFns, sin wrap en tramos abiertos)
  if (!e || !ED_PREVIA_KINDS.has(e.kind)) return 0;
  if (typeof LATERAL !== 'undefined' && LATERAL.es2D(e)) return 0; // UX M2: no mueve el eje; edPreviaAplicar suma LATERAL.z1 en cada vértice (la fórmula de la malla final)
  if (e.kind === 'bump' || e.kind === 'pothole') { const half = (e.len || 0) / 2, u = x - e.d; if (!(half > 0) || Math.abs(u) >= half) return 0;
    const b = 0.5 * (1 + Math.cos(Math.PI * u / half)); return (e.kind === 'pothole' ? -1 : 1) * (e.h || 0) * b; }
  if (e.kind === 'cattle') { const u = Math.abs(x - e.d), half = (e.len || 2.6) / 2; return u < half + 0.6 ? -(e.h != null ? e.h : 0.08) * Math.min(1, (half + 0.6 - u) / 0.6) : 0; }
  if (e.kind === 'raise') { if (!(e.d1 - e.d0 < 1)) return 0; const half = e.r || 30, u = x - e.d0; return Math.abs(u) >= half ? 0 : (e.h || 0) * 0.5 * (1 + Math.cos(Math.PI * u / half)); }
  if (e.kind === 'rasante') return typeof rasanteAt === 'function' ? rasanteAt(e, x - e.d) : 0;
  if (e.kind === 'jump') return typeof saltoAt === 'function' ? saltoAt(e, typeof SALTO_FORMAS !== 'undefined' && SALTO_FORMAS.includes(e.forma) && typeof saltoGeo === 'function' ? saltoGeo(e) : null, x - e.d) : 0;
  return 0; }
// M1: sinDibujar = la consolidación viene enseguida (soltar, número aplicado, cuenta que arranca): se devuelven los vértices pero no se pide
// un cuadro; la imagen de la vista previa queda hasta que liveRouteApply pone el camino consolidado (antes: se veía volver lo viejo y, con
// WebGL por CPU, esos cuadros extra se intercalaban con la cuenta)
function edPreviaFin(sinDibujar) {
  if (!EDPV.mallas) return false;
  for (const [m, q] of EDPV.mallas) { const n = q.idx.length;
    for (let k = 0; k < n; k++) { const v = m.v[q.idx[k]]; v[2] = q.z[k]; if (q.xy) { v[0] = q.xy.x[k]; v[1] = q.xy.y[k]; } }
    const mesh = PV.byMesh && PV.byMesh.get(m); if (!mesh) continue; const g = mesh.geometry, a = g.attributes.position.array;
    for (let k = 0; k < n; k++) { const o = q.idx[k] * 3; a[o + 1] = q.a[k]; if (q.xy) { a[o] = q.xy.ax[k]; a[o + 2] = q.xy.az[k]; } }
    g.attributes.position.needsUpdate = true; if (q.nor && g.attributes.normal) { g.attributes.normal.array.set(q.nor); g.attributes.normal.needsUpdate = true; } g.computeBoundingSphere(); }
  EDPV.mallas = null; EDPV.res = null; if (PV.invalidate && !sinDibujar) PV.invalidate(2); return true;
}
// e0: la edición antes del cambio (null = no existía); e: la de ahora. Devuelve true si mostró la vista previa (o no hacía falta mover nada).
// M1: cada movimiento parte de las posiciones ORIGINALES guardadas la primera vez que se tocó cada vértice (no se deshace y rehace todo en cada
// movimiento) y solo recorre los vértices del tramo (índice por estación guardado en la malla, m._pvOrd, no enumerable). La curva (traslación en
// planta) y el peralte (giro chico) no recalculan normales: es una vista previa; las normales finales salen de la consolidación.
function edPreviaAplicar(e, e0) {
  const R = S.result; if (!R || !R.res || !e || !ED_PREVIA_KINDS.has(e.kind) || !PV.byMesh) return false;
  if (e0 && e0.kind !== e.kind) return false; if (e.kind === 'raise' && !(e.d1 - e.d0 < 1)) return false; // altura de un TRAMO: la resuelve levelApply (absoluta); sin vista previa
  if (ED.rb.run && ED.rb.fase !== 'pint') return false; // una cuenta en curso va a aplicar el camino: sin vista previa
  const t0 = performance.now(), r = R.res, n = r.n, K = e.kind, plan = K === 'shape', lat = K === 'bank';
  if (EDPV.mallas && EDPV.res !== r) edPreviaFin();
  const es2 = q => typeof LATERAL !== 'undefined' && LATERAL.es2D(q), ext = q => K === 'bank' ? [q.d0 - 16, q.d1 + 16] : K === 'shape' ? [q.d - (q.r || 0), q.d + (q.r || 0)] : K === 'raise' ? [q.d0 - (q.r || 30), q.d0 + (q.r || 30)]
    : K === 'cattle' ? [q.d - (q.len || 2.6) / 2 - 0.6, q.d + (q.len || 2.6) / 2 + 0.6] : K === 'rasante' ? (typeof rasanteExtent === 'function' ? rasanteExtent(q) : [q.d - 800, q.d + 800])
    : K === 'jump' ? (() => { const ef = typeof saltoEf === 'function' ? saltoEf(q) : null; return ef ? [q.d - ef.len, q.d + ef.top + ef.land] : [q.d - (q.len || 0), q.d + (q.land != null ? q.land : (q.len || 0) * 0.3)]; })()
    : es2(q) ? LATERAL.ext(q) : [q.d - (q.len || 0) / 2, q.d + (q.len || 0) / 2];
  const d2 = es2(e) || es2(e0); // UX M2: forma 2D (lado, ancho, giro)
  const xa = ext(e), xb = e0 ? ext(e0) : xa, a0 = Math.min(xa[0], xb[0]) - 2, a1 = Math.max(xa[1], xb[1]) + 2; if (!isFinite(a0) || !isFinite(a1)) return false;
  let i0 = 0, i1 = n - 1;
  while (i0 < n - 1 && r.dist[i0 + 1] < a0) i0++; while (i1 > 0 && r.dist[i1 - 1] > a1) i1--;
  const L = i1 - i0 + 1, dh = new Float64Array(L), dsl = lat ? new Float64Array(L) : null, dx = plan ? new Float64Array(L) : null, dy = plan ? new Float64Array(L) : null; let algo = d2;
  const bell = (u, half) => !(half > 0) || Math.abs(u) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * u / half));
  const slDe = (q, i) => { const t = Math.tan((q.deg || 0) * Math.PI / 180); return q.abs ? t : -t * Math.max(-1, Math.min(1, (r.K ? r.K[i] : 0) * 150)); };
  for (let i = i0; i <= i1; i++) { const x = r.dist[i], k = i - i0;
    if (plan) { const w = bell(x - e.d, e.r), w0 = e0 ? bell(x - e0.d, e0.r) : 0; dx[k] = (e.dx || 0) * w - (e0 ? (e0.dx || 0) * w0 : 0); dy[k] = (e.dy || 0) * w - (e0 ? (e0.dy || 0) * w0 : 0); if (dx[k] || dy[k]) algo = true; }
    else if (lat) { const w = x >= e.d0 && x <= e.d1 ? 1 : x < e.d0 ? Math.max(0, 1 - (e.d0 - x) / 16) : Math.max(0, 1 - (x - e.d1) / 16); dsl[k] = w && r.SL ? w * (slDe(e, i) - r.SL[i]) : 0; if (dsl[k]) algo = true; } // el peralte no se suma: manda el nuevo
    else { dh[k] = edPreviaPerfil(e, x) - (e0 ? edPreviaPerfil(e0, x) : 0); if (dh[k]) algo = true; } }
  if (!algo) { edPreviaFin(); return true; }
  // UX M2: diferencia de la forma 2D en el lugar exacto de cada vértice (d, s): del otro lado da 0 y el vértice no se toca
  const lp = (A, i, j, u) => A[i] * (1 - u) + A[j] * u, dz2 = (i, j, u, s) => { const x = lp(r.dist, i, j, u), hw = lp(r.W, i, j, u) / 2, k = r.K ? lp(r.K, i, j, u) : 0, em = r.ejeMuerto ? r.ejeMuerto(i + u) : 0; return LATERAL.z1(e, x, s, hw, k, em) - (e0 ? LATERAL.z1(e0, x, s, hw, k, em) : 0); };
  const M = EDPV.mallas || new Map(), tocadas = new Set();
  // índice por estación (cubetas por floor(ri), O(n)): los vértices de la estación i son ord[ini[i − b] … ini[i − b + 1])
  const orden = m => { let q = m._pvOrd; if (q && q.n === m.ri.length) return q; const N = m.ri.length, b = Math.floor(m.riMin), nb = Math.floor(m.riMax) - b + 1, ini = new Int32Array(nb + 1), ord = new Int32Array(N);
    for (let k = 0; k < N; k++) ini[Math.floor(m.ri[k]) - b + 1]++; for (let k = 0; k < nb; k++) ini[k + 1] += ini[k]; const pos = ini.slice(0, nb);
    for (let k = 0; k < N; k++) ord[pos[Math.floor(m.ri[k]) - b]++] = k; q = { n: N, b, nb, ini, ord }; Object.defineProperty(m, '_pvOrd', { value: q, writable: true, configurable: true, enumerable: false }); return q; };
  const volver = (m, q, a) => { for (let k = 0; k < q.idx.length; k++) { const V = m.v[q.idx[k]], o = q.orig.get(V); V[0] = o[0]; V[1] = o[1]; V[2] = o[2]; if (a) { const c = q.idx[k] * 3; a[c + 1] = q.a[k]; if (q.xy) { a[c] = q.xy.ax[k]; a[c + 2] = q.xy.az[k]; } } } };
  for (const m of R.meshes) { if (!m.route || !m.ri) continue;
    if (m.riMin == null) { m.riMin = Infinity; m.riMax = -1; for (const i of m.ri) { if (i < m.riMin) m.riMin = i; if (i > m.riMax) m.riMax = i; } }
    if (m.riMax < i0 - 1 || m.riMin > i1 + 1) continue;
    const mesh = PV.byMesh.get(m); if (!mesh) continue; const g = mesh.geometry, a = g.attributes.position.array;
    const O = orden(m), s0 = O.ini[Math.max(0, Math.min(O.nb, i0 - O.b))], s1 = O.ini[Math.max(0, Math.min(O.nb, i1 - O.b + 1))];
    let q = M.get(m); const visto = q ? q.slot : null; let movio = false; if (q) volver(m, q, a); // lo del movimiento anterior vuelve al original (solo posiciones)
    for (let s = s0; s < s1; s++) { const v = O.ord[s], fi = m.ri[v], i = Math.floor(fi); if (i < i0 || i > i1) continue; const u = fi - i, j = Math.min(i1, i + 1), p = i - i0, pq = j - i0;
      const dz = lat ? (dsl[p] * (1 - u) + dsl[pq] * u) * (m.rs ? m.rs[v] || 0 : 0) : plan ? 0 : dh[p] * (1 - u) + dh[pq] * u + (d2 && m.rs ? dz2(i, j, u, m.rs[v]) : 0);
      const ddx = plan ? dx[p] * (1 - u) + dx[pq] * u : 0, ddy = plan ? dy[p] * (1 - u) + dy[pq] * u : 0;
      let k = visto ? visto.get(v) : undefined; if (k === undefined && !dz && !ddx && !ddy) continue;
      // M8-C6: las normales de antes se copian ANTES de mover el primer vértice: con PVLAZY la copia de la vista puede estar suelta y
      // rearmarse desde m.v (ya movido) daría las normales nuevas en vez de las de antes
      if (!q) { q = { slot: new Map(), idx: [], z: [], a: [], nor: g.attributes.normal ? Float32Array.from(g.attributes.normal.array) : null, xy: null, orig: new Map(), toc: 0 }; M.set(m, q); }
      if (plan && !q.xy) q.xy = { x: [], y: [], ax: [], az: [] };
      const V = m.v[v];
      if (k === undefined) { let o = q.orig.get(V); if (!o) { o = [V[0], V[1], V[2]]; q.orig.set(V, o); } // un vértice compartido: un solo original
        k = q.idx.length; q.slot.set(v, k); q.idx.push(v); q.z.push(o[2]); q.a.push(a[v * 3 + 1]); if (q.xy) { q.xy.x.push(o[0]); q.xy.y.push(o[1]); q.xy.ax.push(a[v * 3]); q.xy.az.push(a[v * 3 + 2]); } }
      const o = q.orig.get(V); V[2] = o[2] + dz; V[0] = o[0] + ddx; V[1] = o[1] + ddy; // siempre desde el original: no se acumula
      a[v * 3 + 1] = q.a[k] + dz; if (q.xy) { a[v * 3] = q.xy.ax[k] + ddx; a[v * 3 + 2] = q.xy.az[k] - ddy; } movio = true; }
    if (q && movio) { tocadas.add(m); g.attributes.position.needsUpdate = true; if (!plan && !lat) g.computeVertexNormals(); g.computeBoundingSphere(); } } // curva (traslación) y peralte (giro chico): sin recalcular normales (lo más caro con mallas grandes)
  // mallas que tocó un movimiento anterior y este ya no: vuelven a su estado original
  for (const [m, q] of M) { if (tocadas.has(m)) continue; const mesh = PV.byMesh.get(m), g = mesh && mesh.geometry; volver(m, q, g ? g.attributes.position.array : null); // las que este movimiento ya no toca
    if (g) { g.attributes.position.needsUpdate = true; if (q.nor && g.attributes.normal) { g.attributes.normal.array.set(q.nor); g.attributes.normal.needsUpdate = true; } g.computeBoundingSphere(); } }
  EDPV.mallas = M.size ? M : null; EDPV.res = r; EDPV.n++; EDPV.ms = performance.now() - t0; EDPV.kind = K; if (PV.invalidate) PV.invalidate(2); return true;
}
/* M8-C3 (20/12/2026): VISTA PREVIA LIVIANA de ANCHO, SUPERFICIE y CUNETA (Lucas: ver el cambio sin esperar la cuenta). En tramos lentos
   (edLento), apenas cambia una de esas ediciones se dibuja encima del camino una cinta translúcida (un objeto aparte del visor; no se
   toca ninguna malla del camino): ancho = la calzada con el ancho nuevo; superficie = la calzada del tramo con el color del piso nuevo;
   cuneta = el canal de la cuneta (puntos 0–4 del perfil lateral) con el color del piso elegido. Cuando llega el camino consolidado
   (liveRouteApply) o se regenera, la cinta se saca y se liberan su geometría y su material: la escena queda EXACTAMENTE como si no
   hubiera existido. La calidad final sale de la cuenta de siempre. */
const EDPZ = { grupo: null, n: 0, ms: 0, kinds: null };
const ED_PZ_KINDS = new Set(['width', 'piso', 'surface', 'section', 'ruts']); // M1: + huellones a mano (dos franjas oscuras donde van las huellas)
const ED_PZ_COLOR = { MUD: 0x6b4a2b, BARRO: 0x6b4a2b, LOOSE: 0xc2b190, STONY: 0x8f8b84, STONYL: 0x9a958c, GRAVEL: 0xa89474, ROAD: 0x55555a, ASPHALT: 0x4a4a4e, GRASS: 0x6f7a3a,
  piedras: 0x8f8b84, pasto: 0x6f7a3a, tierra: 0x8a6d4a, barro: 0x5e3f22, agua: 0x4a6a7a };
function edPreviaZonaFin() {
  const g = EDPZ.grupo; if (!g) return false; EDPZ.grupo = null; EDPZ.kinds = null; if (g.parent) g.parent.remove(g);
  g.traverse(q => { if (q.geometry) q.geometry.dispose(); if (q.material) q.material.dispose(); }); if (PV.invalidate) PV.invalidate(1); return true;
}
// cinta translúcida: filas = estaciones i0..i1; cols(i) = [[x, y, h], …] en coordenadas del modelo (como pvAdd: x, h, −y)
function edPzCinta(i0, i1, cols, color) {
  const filas = []; for (let i = i0; i <= i1; i++) { const c = cols(i); if (c && c.length > 1) filas.push(c); } if (filas.length < 2) return null;
  const nc = filas[0].length, pos = new Float32Array(filas.length * nc * 3), idx = [];
  filas.forEach((F, r) => F.forEach((p, k) => { const o = (r * nc + k) * 3; pos[o] = p[0]; pos[o + 1] = p[2]; pos[o + 2] = -p[1]; }));
  for (let r = 0; r + 1 < filas.length; r++) for (let k = 0; k + 1 < nc; k++) { const a = r * nc + k, b = a + nc; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.userData.m8c3Previa = true; return mesh;
}
// UX M2: cinta de un lomo, bache o huellón de un lado: solo su mitad, cada 0,5 m a lo largo, con la MISMA altura que va a tener la malla
// final (LATERAL.z1). Los que bajan se dibujan por encima de la calzada (si no, quedan tapados por la malla que todavía no cambió).
function edPzLateral(e, r, iDe, P, hRoad) {
  const [a, b] = LATERAL.ext(e), d0 = Math.max(r.dist[0], a), d1 = Math.min(r.dist[r.n - 1], b); if (!(d1 > d0)) return null; const sg = LATERAL.signo(e), N = Math.min(400, Math.max(2, Math.ceil((d1 - d0) / 0.5)));
  const fila = q => { const d = d0 + (d1 - d0) * q / N, i = iDe(d), j = Math.min(r.n - 1, i + 1), t = j > i ? Math.max(0, Math.min(1, (d - r.dist[i]) / (r.dist[j] - r.dist[i]))) : 0, mz = (x, y) => x + (y - x) * t, hw = mz(r.W[i], r.W[j]) / 2, K = r.K ? mz(r.K[i], r.K[j]) : 0, em = r.ejeMuerto ? r.ejeMuerto(i + t) : 0; let S;
    if (e.kind === 'ruts') { const h = LATERAL.huella(e, d, hw, K, em); if (!h) return null; S = [-1.4, -1, -0.5, 0, 0.5, 1, 1.4].map(x => sg * (h.m + x * h.rw)); }
    else { const s0 = sg > 0 ? 0 : -hw, s1 = sg < 0 ? 0 : hw; S = Array.from({ length: 13 }, (_, k) => s0 + (s1 - s0) * k / 12); }
    return S.map(s => { const A = P(i, s, hRoad(i, s)), B = P(j, s, hRoad(j, s)); return [mz(A[0], B[0]), mz(A[1], B[1]), mz(A[2], B[2]) + LATERAL.z1(e, d, s, hw, K, em)]; }); };
  const m = edPzCinta(0, N, fila, e.kind === 'ruts' ? 0x3b2a1a : 0xffd27a); if (m && e.kind !== 'bump') m.material.depthTest = false; return m; }
// huellones automáticos con lado que cambiaron desde la última cuenta (S.huellones.ovr), como ediciones 'ruts' de un lado
function edPzAutosLado(sig0) { const H = typeof HUE !== 'undefined' ? HUE.efectivo(S.huellones) : null; if (!H || typeof RUTS === 'undefined' || !RUTS.latAutos || !Object.values(H.ovr).some(q => q.lado)) return [];
  let q = []; try { q = JSON.parse(sig0 || '{}').l || []; } catch (err) { console.warn('M2 vista previa', err); } const antes = new Set(q.map(x => JSON.stringify(x))); return RUTS.latAutos(H).filter(e => !antes.has(JSON.stringify(e))); }
// las ediciones de esos tipos que cambiaron desde la última cuenta (S.live.ed2); devuelve true si dibujó algo
function edPreviaZona() {
  const R = S.result, L = S.live; if (!R || !R.res || !L || L.ed2 == null || !PV.scene || typeof THREE === 'undefined' || !edLento()) return false;
  const t0 = performance.now(), r = R.res, n = r.n; let A; try { A = JSON.parse(L.ed2); } catch (err) { console.warn('M8-C3 vista previa', err); return false; }
  const sa = new Set(A.map(x => JSON.stringify(x))), nuevas = S.edits.filter(e => ED_PZ_KINDS.has(e.kind) && !sa.has(JSON.stringify(e)));
  // M1: lomo, bache, salto, guardaganado, rasante o altura de un punto RECIÉN CREADOS con un botón (la cuenta arranca enseguida, así que no
  // se pueden mover vértices: la cinta va aparte, a la altura nueva). Solo los nuevos (hay más de ese tipo que en la última cuenta).
  const VK = typeof ED_PREVIA_KINDS !== 'undefined' && typeof edPreviaPerfil === 'function' ? ED_PREVIA_KINDS : null, cuenta = (L2, k) => L2.reduce((t, x) => t + (x && x.kind === k ? 1 : 0), 0);
  const es2 = e => typeof LATERAL !== 'undefined' && LATERAL.es2D(e), nuevasL = S.edits.filter(e => es2(e) && !e.off && !sa.has(JSON.stringify(e))), autosL = typeof edPzAutosLado === 'function' ? edPzAutosLado(L.rutSig) : []; // UX M2: con lado, también las que cambiaron (botón de lado)
  const nuevasV = VK ? S.edits.filter(e => VK.has(e.kind) && !es2(e) && e.kind !== 'bank' && e.kind !== 'shape' && !(e.kind === 'raise' && !(e.d1 - e.d0 < 1)) && !sa.has(JSON.stringify(e)) && cuenta(S.edits, e.kind) > cuenta(A, e.kind)) : [];
  edPreviaZonaFin(); if ((!nuevas.length && !nuevasV.length && !nuevasL.length && !autosL.length) || !r.C || !r.T || !r.hs || !r.W) return false;
  const iDe = d => { let a = 0, b = n - 1; if (!(d > r.dist[0])) return 0; if (d >= r.dist[n - 1]) return n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (r.dist[m] <= d) a = m; else b = m; } return a; };
  const P = (i, s, h) => { const nx = -r.T[i][1], ny = r.T[i][0]; return [r.C[i][0] + nx * s, r.C[i][1] + ny * s, h]; };
  const hRoad = (i, s) => r.hs[i] - (r.CROWN ? r.CROWN[i] : 0) * Math.abs(s) + (r.SL ? r.SL[i] : 0) * s + 0.03;
  const calzada = (i, hw) => { const c = []; for (let k = 0; k <= 8; k++) { const s = -hw + 2 * hw * k / 8; c.push(P(i, s, hRoad(i, s))); } return c; };
  const grupo = new THREE.Group(); grupo.name = 'M8C3_PREVIA'; const kinds = [];
  for (const e of nuevas) { const d0 = Math.min(e.d0 ?? e.d, e.d1 ?? e.d), d1 = Math.max(e.d0 ?? e.d, e.d1 ?? e.d); if (!isFinite(d0) || !isFinite(d1)) continue;
    const i0 = iDe(d0), i1 = Math.max(i0 + 1, Math.min(n - 1, iDe(d1) + 1)); let mesh = null;
    if (e.kind === 'width' && e.w > 0) mesh = edPzCinta(i0, i1, i => calzada(i, e.w / 2), 0xd9c7a0);
    else if ((e.kind === 'piso' && e.road && e.road !== 'keep') || e.kind === 'surface') { const k = e.kind === 'piso' ? e.road : e.key; mesh = edPzCinta(i0, i1, i => calzada(i, r.W[i] / 2), ED_PZ_COLOR[k] ?? 0xc8b48a); }
    if ((e.kind === 'piso' && e.cuneta && e.cuneta !== 'igual' && e.cuneta !== 'auto') || e.kind === 'section') {
      const col = ED_PZ_COLOR[e.cuneta] ?? 0x7d6a55, lados = e.side === 'L' || e.side === 'left' ? [1] : e.side === 'R' || e.side === 'right' ? [-1] : [1, -1];
      for (const sd of lados) { const si = sd > 0 ? 0 : 1, m2 = edPzCinta(i0, i1, i => { const sp = r.SP && r.SP[i] && r.SP[i][si], hw = r.W[i] / 2; if (!sp || !sp.pts || sp.pts.length < 5) return null;
          return sp.pts.slice(0, 5).map(q => P(i, sd * (hw + q[0]), q[1] + 0.04)); }, col); if (m2) grupo.add(m2); } }
    if (e.kind === 'ruts' && !e.lado) { const sep = e.sep > 0 ? e.sep : 1.56, rw = e.rw > 0 ? e.rw : 0.23; // M1: huellones a mano: las dos huellas (centro ± sep/2, ancho rw)
      for (const c of [sep / 2, -sep / 2]) { const m2 = edPzCinta(i0, i1, i => { const hw = r.W[i] / 2; if (Math.abs(c) + rw / 2 > hw) return null; return [c - rw / 2, c, c + rw / 2].map(q => P(i, q, hRoad(i, q) + 0.01)); }, 0x3b2a1a); if (m2) grupo.add(m2); } }
    if (mesh) grupo.add(mesh); kinds.push(e.kind); }
  for (const e of nuevasV) { const c = e.d != null ? e.d : e.d0, hx = Math.max(e.len || 0, e.r || 0, 4) + 2, i0 = iDe(c - (e.kind === 'jump' ? (e.len || 0) + 2 : hx)), i1 = Math.max(i0 + 1, Math.min(n - 1, iDe(c + (e.kind === 'jump' ? (e.land || (e.len || 0) * 0.3) + (e.top || 0) + 2 : hx)) + 1));
    const m3 = edPzCinta(i0, i1, i => { const dz = edPreviaPerfil(e, r.dist[i]); return calzada(i, r.W[i] / 2).map(q => [q[0], q[1], q[2] + dz]); }, 0xffd27a); if (m3) { grupo.add(m3); kinds.push(e.kind); } }
  for (const e of [...nuevasL, ...autosL]) { const m4 = edPzLateral(e, r, iDe, P, hRoad); if (m4) { grupo.add(m4); kinds.push(e.kind); } } // UX M2
  if (!grupo.children.length) return false;
  PV.scene.add(grupo); EDPZ.grupo = grupo; EDPZ.kinds = kinds; EDPZ.n++; EDPZ.ms = performance.now() - t0; if (PV.invalidate) PV.invalidate(1); return true;
}
// M8-C3: mientras se arrastra, la cinta se rehace a lo sumo cada ED_PZ_MS (y una vez más al final del movimiento): cada cambio pide un
// cuadro del visor y con WebGL por CPU cada cuadro son ~0,4 s
const ED_PZ_MS = 150;
/* M8-C4: los movimientos se juntan en UN pedido por cuadro (requestAnimationFrame): la cinta se rehace con el último valor, no una vez
   por evento. Y el intervalo crece con lo que tarda dibujar un cuadro (PV.msAvg): con WebGL por CPU (~0,35 s el cuadro) la cinta se
   rehace a lo sumo cada 3 cuadros dibujados, así el arrastre no queda esperando cuadros; con placa de video (~10 ms) sigue en 150 ms.
   El costo del cuadro se mide como el tiempo entre dos requestAnimationFrame (PV.msAvg es solo el envío: con SwiftShader 24 ms de 440). */
function edPzIntervalo() { return Math.max(ED_PZ_MS, 3 * (EDPZ.gap || 0)); }
function edPreviaZonaPronto() { EDPZ.pend = true; if (EDPZ.raf) return; EDPZ.nRaf = (EDPZ.nRaf || 0) + 1; EDPZ.tr = 0;
  const paso = () => { EDPZ.raf = 0; const t = performance.now(); if (EDPZ.tr) { const g = t - EDPZ.tr; EDPZ.gap = EDPZ.gap ? Math.max(g, 0.8 * EDPZ.gap) : g; } EDPZ.tr = t;
    if (!EDPZ.pend) return; if (!ED.drag) { EDPZ.pend = false; return; } // al soltar la dibuja editsChanged
    if (t - (EDPZ.t || 0) < edPzIntervalo()) { EDPZ.raf = requestAnimationFrame(paso); return; }
    EDPZ.pend = false; EDPZ.t = t; edPreviaZona(); };
  EDPZ.raf = requestAnimationFrame(paso); }
// M1: la vista previa por vértices durante el arrastre se junta por cuadro como la cinta (M8-C4): con WebGL por CPU cada cuadro dibujado
// cuesta ~0,4 s y el arrastre no debe quedar esperando cuadros; con placa de video sale cada ~150 ms. El primer movimiento se ve en el próximo cuadro.
const EDPVQ = { raf: 0, t: 0 };
function edPreviaVertPronto() { if (EDPVQ.raf) return; EDPVQ.tr = performance.now();
  const paso = () => { EDPVQ.raf = 0; const D = ED.drag, t = performance.now(); { const g = t - EDPVQ.tr; EDPZ.gap = EDPZ.gap ? Math.max(g, 0.8 * EDPZ.gap) : g; EDPVQ.tr = t; } // tiempo de cuadro medido (como edPreviaZonaPronto)
    if (!D || !ED.rb.diferido) return;
    if (EDPVQ.t && t - EDPVQ.t < edPzIntervalo()) { EDPVQ.raf = requestAnimationFrame(paso); return; }
    EDPVQ.t = t; edPreviaAplicar(D.e, D.e0); };
  EDPVQ.raf = requestAnimationFrame(paso); }
function edSchedule() {
  if (edDiferir()) { ED.rb.diferido = true; return; }
  if (ED.pending) return; ED.pending = true;
  requestAnimationFrame(() => { if (!ED.pending) return; ED.pending = false; liveRoute().then(() => { edRefresh(true); drawProfile(); }); });
}
// Etapa 5 · tipos de piso editados: se actualiza el modelo de pisos sin regenerar; la zona tocada (unión del antes y el después,
// más el largo de la transición) se repinta al confirmar y la física/relieve salen de la malla del camino rehecha en vivo
function banksSync() { const ed = S.edits.filter(e => e.kind === 'bank'), sig = JSON.stringify(ed); if (sig === S.bankSig) return; const prev = S.bankEd || []; S.bankSig = sig; S.bankEd = JSON.parse(sig);
  if (S.live) for (const e of edDifLista(prev, ed)) edRango(S.live, (e.d0 ?? e.d) - 120, (e.d1 ?? e.d) + 120); } // solo los peraltes que cambiaron (el peralte no tiene `d`: antes daba NaN y se repintaban todas las tiras)
function floorsSync(live) { banksSync(); if (!S.floorAuto || typeof RGMASK === 'undefined') return; const ed = S.edits.filter(e => e.kind === 'floor').map(e => ({ d0: e.d0, d1: e.d1, type: e.type, len: e.len, irr: e.irr })), sig = JSON.stringify(ed);
  if (sig === S.floorSig) return; const prev = S.floorEd || [], all = prev.concat(ed); RGMASK.setFloors(S.floorAuto.start, S.floorAuto.pts, ed); S.floorSig = sig; S.floorEd = ed;
  if (live && S.live) for (const e of edDifLista(prev, ed)) edRango(S.live, e.d0 - (e.len || 0) / 2 - 10, e.d1 + (e.len || 0) / 2 + 10); // solo los pisos que cambiaron
  if (typeof floorInfo === 'function') floorInfo(false); }
// cambió la lista de ediciones (botones, lista, deshacer): en vivo si se puede, si no, regenerar
function editsChanged() {
  if (ED.opAbierta && !edEnCurso() && edFinOperacion() === 'revertida') return; // M1: fin de la operación (botón, selector, lista): validar y autoguardar
  floorsSync(true);
  if (!S.live || !S.result || S.result.mode !== 'route' || !PV.byMesh) { edRegenerar(); return; }
  edPreviaZona(); /* M8-C3: se ve ya; el camino consolidado la reemplaza */
  try { liveRoute(); return liveCommit(); } // los dos esperan al camino rehecho; un error ahí también regenera todo (liveFail)
  catch (e) { liveFail(e); }
}

// ---------- guardaganado: barras de hierro a lo ancho y postes en los costados ----------
function cattleMeshes(r) {
  const list = S.edits.filter(e => e.kind === 'cattle'); if (!list.length) return [];
  const bars = { name: 'OBJECTS_CATTLE', mat: 'brail', v: [], uv: [], f: [], cattle: true }, posts = { name: 'OBJECTS_CATTLE_POSTS', mat: 'bconc', v: [], uv: [], f: [], cattle: true };
  const idx = d => { d = r.closed ? ((d % r.total) + r.total) % r.total : Math.max(0, Math.min(r.total, d)); let i = Math.max(0, Math.min(r.n - 1, Math.round(d / 2))); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 1 && r.dist[i + 1] <= d) i++; return i; };
  const box = (m, c, ax, ay, lx, ly, z0, z1) => { // caja orientada: centro c, ejes (ax,ay) y normal, medias longitudes
    const bx = -ay, by = ax, P = (sx, sy, z) => [c[0] + ax * lx * sx + bx * ly * sy, c[1] + ay * lx * sx + by * ly * sy, z], b = m.v.length;
    for (const z of [z0, z1]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.v.push(P(sx, sy, z)); m.uv.push([(sx + 1) / 2, z === z0 ? 0 : 1]); }
    for (let k = 0; k < 4; k++) { const a = b + k, n = b + (k + 1) % 4; m.f.push([a, n, n + 4], [a, n + 4, a + 4]); }
    m.f.push([b + 4, b + 5, b + 6], [b + 4, b + 6, b + 7]);
  };
  for (const e of list) {
    const len = e.len || 2.6, depth = e.h != null ? e.h : 0.08, nb = Math.max(4, Math.round(len / 0.14));
    for (let k = 0; k < nb; k++) {
      const d = e.d - len / 2 + (k + 0.5) * len / nb, i = idx(d), j = Math.min(r.n - 1, i + 1), t = r.dist[j] > r.dist[i] ? Math.max(0, Math.min(1, (d - r.dist[i]) / (r.dist[j] - r.dist[i]))) : 0;
      const cx = r.C[i][0] + (r.C[j][0] - r.C[i][0]) * t, cy = r.C[i][1] + (r.C[j][1] - r.C[i][1]) * t, h = r.hs[i] + (r.hs[j] - r.hs[i]) * t + depth;
      const [tx, ty] = r.T[i], hw = r.W[i] / 2 + 0.25;
      box(bars, [cx, cy], -ty, tx, hw, 0.025, h - 0.06, h + 0.01);
    }
    const i = idx(e.d), [tx, ty] = r.T[i], hw = r.W[i] / 2 + 0.45;
    for (const sd of [1, -1]) for (const off of [-len / 2, len / 2]) {
      const p = [r.C[i][0] + tx * off - ty * hw * sd, r.C[i][1] + ty * off + tx * hw * sd];
      box(posts, p, tx, ty, 0.12, 0.12, r.hs[i] - 0.4, r.hs[i] + 0.9);
    }
  }
  return [bars, posts];
}

// ---------- barreras a lo largo del camino (03/12, "como TreCorsa"): guardarraíl, muro o alambrado pegados al borde ----------
// Se marcan por tramo en el editor (kind 'barr'). Siguen el borde del camino (ancho + 0,7 m) y la altura del borde;
// las partes que se chocan van en mallas nWALL (con colisión en AC). Lado: L = izquierda, R = derecha, both.
function barrierMeshes(r) {
  const list = S.edits.filter(e => e.kind === 'barr' && e.tipo); if (!list.length) return [];
  let nw = 0; const out = [], M = {}, mk = (key, name, mat) => M[key] || (M[key] = (out.push({ name, mat, v: [], uv: [], f: [], cattle: true, barrier: true }), out[out.length - 1]));
  const wall = mat => mk('w' + mat, `${99000 + (++nw)}WALL`, mat), obj = mat => mk('o' + mat, `OBJECTS_BARR_${mat}`, mat);
  const quad = (m, A, B, C, D, uL, vL, two) => { const b = m.v.length; m.v.push(A, B, C, D); m.uv.push([0, 0], [uL, 0], [uL, vL], [0, vL]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    if (two) { const c = m.v.length; m.v.push(A, B, C, D); m.uv.push([0, 0], [uL, 0], [uL, vL], [0, vL]); m.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); } }; // cara de atrás con vértices propios: si comparte vértices las normales se anulan y AC la pinta negra (test100)
  const P = (i, s, dz) => { const nx = -r.T[i][1], ny = r.T[i][0]; return [r.C[i][0] + nx * s, r.C[i][1] + ny * s, r.hs[i] + (r.SL ? r.SL[i] * s : 0) + dz]; };
  const idx = d => { let i = Math.max(0, Math.min(r.n - 1, Math.round(d / Math.max(0.5, r.total / Math.max(1, r.n - 1))))); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 1 && r.dist[i + 1] <= d) i++; return i; };
  // la última edición manda en cada punto y lado ("Quitar" borra lo de antes)
  const TIPO = { 1: new Array(r.n).fill(null), [-1]: new Array(r.n).fill(null) };
  for (const e of list) { const i0 = idx(Math.max(0, e.d0)), i1 = idx(Math.min(r.total, e.d1)); for (const sg of e.side === 'L' ? [1] : e.side === 'R' ? [-1] : [1, -1]) for (let i = i0; i < i1; i++) TIPO[sg][i] = e.tipo === 'none' ? null : e; }
  for (const sg of [1, -1]) {
    let lastPost = -1e9;
    for (let i = 0; i < r.n - 1; i++) {
      const e = TIPO[sg][i]; if (!e) { lastPost = -1e9; continue; }
      const sAt = j => sg * ((r.W ? r.W[j] : 6) / 2 + (e.off != null ? e.off : 0.7));
      {
        const L = r.dist[i + 1] - r.dist[i], s0 = sAt(i), s1 = sAt(i + 1);
        if (e.tipo === 'guard') { // guardarraíl de chapa: viga de 0,45 a 0,80 m con choque y postes cada 4 m
          quad(wall('brail'), P(i, s0, 0.45), P(i + 1, s1, 0.45), P(i + 1, s1, 0.8), P(i, s0, 0.8), L / 4, 1, true);
          if (r.dist[i] - lastPost >= 4) { lastPost = r.dist[i]; const tx = r.T[i][0] * 0.07, ty = r.T[i][1] * 0.07, a = P(i, s0 + sg * 0.12, -0.5), b2 = P(i, s0 + sg * 0.12, 0.75);
            quad(obj('brail'), [a[0] - tx, a[1] - ty, a[2]], [a[0] + tx, a[1] + ty, a[2]], [b2[0] + tx, b2[1] + ty, b2[2]], [b2[0] - tx, b2[1] - ty, b2[2]], 0.2, 1, true); }
        } else if (e.tipo === 'muro') { // muro de hormigón de 0,9 m (cara al camino, cara de atrás y tapa), todo con choque
          const w = sg * 0.35, m = wall('bconc');
          quad(m, P(i, s0, -0.3), P(i + 1, s1, -0.3), P(i + 1, s1, 0.9), P(i, s0, 0.9), L / 2, 0.6, false);
          quad(m, P(i + 1, s1 + w, -0.3), P(i, s0 + w, -0.3), P(i, s0 + w, 0.9), P(i + 1, s1 + w, 0.9), L / 2, 0.6, false);
          quad(m, P(i, s0, 0.9), P(i + 1, s1, 0.9), P(i + 1, s1 + w, 0.9), P(i, s0 + w, 0.9), L / 2, 0.2, true);
        } else if (e.tipo === 'alambre') { // alambrado rural: postes de madera cada 3 m y 5 hilos (con choque)
          quad(wall('fwire'), P(i, s0, 0.1), P(i + 1, s1, 0.1), P(i + 1, s1, 1.25), P(i, s0, 1.25), L / 3, 1, true);
          if (r.dist[i] - lastPost >= 3) { lastPost = r.dist[i]; const tx = r.T[i][0] * 0.06, ty = r.T[i][1] * 0.06, nx = -r.T[i][1] * 0.06, ny = r.T[i][0] * 0.06, a = P(i, s0, -0.4), b2 = P(i, s0, 1.35);
            for (const [ux, uy] of [[tx, ty], [nx, ny]]) quad(obj('fpost'), [a[0] - ux, a[1] - uy, a[2]], [a[0] + ux, a[1] + uy, a[2]], [b2[0] + ux, b2[1] + uy, b2[2]], [b2[0] - ux, b2[1] - uy, b2[2]], 0.15, 1, true); }
        }
      }
    }
  }
  return out.filter(m => m.f.length);
}

// ---------- túnel del editor (03/12): tubo de hormigón (paredes con choque + techo) a lo largo del tramo, portales en las
// dos bocas y una capa de tierra arriba. El terreno ya está cortado a la altura del camino, así que queda como un túnel
// "a cielo abierto tapado" (cut-and-cover), que es como se hacen los túneles cortos de ruta.
function tunnelMeshes(r) {
  const list = S.edits.filter(e => e.kind === 'estr' && e.tipo === 'tunel'); if (!list.length) return [];
  const wall = { name: '98990WALL', mat: 'bconc', v: [], uv: [], f: [], cattle: true }, roof = { name: 'OBJECTS_TUNNEL_ROOF', mat: 'bconc', v: [], uv: [], f: [], cattle: true },
    earth = { name: 'OBJECTS_TUNNEL_EARTH', mat: 'fpost', v: [], uv: [], f: [], cattle: true };
  const quad = (m, A, B, C, D, uL, vL, two) => { const b = m.v.length; m.v.push(A, B, C, D); m.uv.push([0, 0], [uL, 0], [uL, vL], [0, vL]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    if (two) { const c = m.v.length; m.v.push(A, B, C, D); m.uv.push([0, 0], [uL, 0], [uL, vL], [0, vL]); m.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); } }; // cara de atrás con vértices propios: si comparte vértices las normales se anulan y AC la pinta negra (test100)
  const P = (i, s, dz) => { const nx = -r.T[i][1], ny = r.T[i][0]; return [r.C[i][0] + nx * s, r.C[i][1] + ny * s, r.hs[i] + dz]; };
  const idx = d => { let i = 0; while (i < r.n - 1 && r.dist[i + 1] <= d) i++; return i; }, H = 5.4, TOP = 6.6;
  for (const e of list) {
    const i0 = idx(Math.max(0, e.d0)), i1 = idx(Math.min(r.total, e.d1)); if (i1 <= i0) continue;
    const hwAt = i => (r.W ? r.W[i] : 6) / 2 + 1.2;
    for (let i = i0; i < i1; i++) {
      const L = r.dist[i + 1] - r.dist[i], a = hwAt(i), b = hwAt(i + 1);
      for (const sg of [1, -1]) {
        quad(wall, P(i, sg * a, -0.4), P(i + 1, sg * b, -0.4), P(i + 1, sg * b, H), P(i, sg * a, H), L / 3, 1.8, true); // pared
        quad(earth, P(i, sg * (a + 0.5), TOP), P(i + 1, sg * (b + 0.5), TOP), P(i + 1, sg * (b + 6), -0.6), P(i, sg * (a + 6), -0.6), L / 3, 2, true); // talud de tierra a los costados
      }
      quad(roof, P(i, -a, H), P(i + 1, -b, H), P(i + 1, b, H), P(i, a, H), L / 3, 2 * a / 3, true); // techo
      quad(earth, P(i, -(a + 0.5), TOP), P(i + 1, -(b + 0.5), TOP), P(i + 1, b + 0.5, TOP), P(i, a + 0.5, TOP), L / 3, 2 * a / 3, true); // tapada de tierra
    }
    for (const i of [i0, i1]) { const a = hwAt(i); // portales: marco de hormigón alrededor de la boca
      quad(roof, P(i, -(a + 2.5), H), P(i, a + 2.5, H), P(i, a + 2.5, TOP + 0.4), P(i, -(a + 2.5), TOP + 0.4), 2, 0.5, true);
      for (const sg of [1, -1]) quad(wall, P(i, sg * a, -0.4), P(i, sg * (a + 2.5), -0.4), P(i, sg * (a + 2.5), H), P(i, sg * a, H), 1, 2, true); }
  }
  return [wall, roof, earth].filter(m => m.f.length);
}

// ---------- manipuladores (gizmos) ----------
// tipo: 'up' = arrastre vertical, 'along' = a lo largo del camino, 'side' = hacia los costados, 'plane' = libre en planta
const GZ_COL = { cp: 0xff5c8a, cpSel: 0x00e5ff, lock: 0x7d848c, up: 0xff5c8a, both: 0xc77dff, along: 0xffb020, side: 0x2ecc71, plane: 0xffd200, move: 0xffffff };
function edGizmoDefs() {
  const r = edR(); if (!r || !S.sel || ((ED.tool === 'place' || ED.tool === 'terreno') && !edElegido())) return [];
  const e = edTarget(), kind = edKindVista() /* M1: las del elemento elegido, si hay */, s = S.sel, out = [];
  const G = (type, d, lat, yOff, drag, tip, col) => out.push({ type, d: edClampD(d), lat, yOff, drag, tip, col: col || type });
  const clampMin = (v, m) => Math.max(m, v);
  if (kind === 'profile' && e) {
    const c = (s.d0 + s.d1) / 2, half = Math.max(220, (s.d1 - s.d0) / 2 + 60);
    e.pts.forEach((pt, k) => {
      if (pt.d < c - half || pt.d > c + half) return;
      out.push({ type: 'up', d: pt.d, lat: 0, yOff: 1.0, cp: k, locked: !!pt.lock, col: pt.lock ? 'lock' : k === ED.cpSel ? 'cpSel' : 'cp',
        tip: `Punto ${k + 1}/${e.pts.length}${pt.lock ? ' (bloqueado)' : ''}: arrastrá para subir o bajar · clic para editarlo`,
        drag: (e0, x, e) => { e.pts[k].h = +(e0.pts[k].h + x).toFixed(4); } });
    });
    return out;
  }
  if (kind === 'rasante' && e) {
    const [a, b] = rasanteExtent(e);
    G('up', e.d, 0, 1.4, (e0, x, e) => { e.h = e0.h + x; }, e.type === 'ondulacion' ? 'Amplitud de las ondas' : 'Altura (arriba) o profundidad (abajo)');
    if (e.type === 'ondulacion') G('along', b, 0, 0.4, (e0, x, e) => { e.wl = Math.max(2, e0.wl + 2 * x / (e0.n || 4)); }, 'Largo de las ondas');
    else {
      G('along', a, 0, 0.4, (e0, x, e) => { e.lenIn = Math.max(1, e0.lenIn - x); }, 'Comienzo de la aproximación');
      G('along', b, 0, 0.4, (e0, x, e) => { e.lenOut = Math.max(1, e0.lenOut + x); }, 'Final de la salida');
      G('along', e.d + (e.top || 0) / 2 + 0.01, 0, 0.9, (e0, x, e) => { e.top = Math.max(0, (e0.top || 0) + 2 * x); }, 'Largo de la zona superior', 'both');
    }
    G('move', e.d, edAt(e.d).hw + 1.2, 0.3, (e0, x, e) => { e.d = edClampD(e0.d + x); }, 'Mover por el camino');
    return out;
  }
  if (kind === 'raise') {
    if (s.d1 - s.d0 < 1) {
      const rr = e ? e.r || 30 : 30;
      G('up', s.d0, 0, 1.6, (e0, x, e) => { e.h = e0.h + x; }, 'Arrastrá arriba/abajo: subir o bajar este punto');
      G('along', s.d0 - rr, 0, 0.4, (e0, x, e) => { e.r = clampMin((e0.r || 30) - x, 3); }, 'Largo de la transición');
      G('along', s.d0 + rr, 0, 0.4, (e0, x, e) => { e.r = clampMin((e0.r || 30) + x, 3); }, 'Largo de la transición');
    } else {
      const f0 = e && e.f0 != null ? e.f0 : 25, f1 = e && e.f1 != null ? e.f1 : 25;
      G('up', s.d0, 0, 1.6, (e0, x, e) => { e.h = e0.h + x; if (!e0.man1) e.h1 = (e0.h1 != null ? e0.h1 : e0.h) + x; }, 'Altura al inicio del tramo (el final la sigue: tramo horizontal, salvo que muevas el final)');
      G('up', s.d1, 0, 1.6, (e0, x, e) => { e.h1 = (e0.h1 != null ? e0.h1 : e0.h) + x; e.man1 = Math.abs(e.h1 - e.h) > 0.0005; }, 'Altura al final del tramo: movela para darle desnivel (pendiente)');
      G('up', (s.d0 + s.d1) / 2, 0, 2.2, (e0, x, e) => { e.h = e0.h + x; e.h1 = (e0.h1 != null ? e0.h1 : e0.h) + x; }, 'Subir o bajar todo el tramo', 'both');
      G('along', s.d0 - f0, 0, 0.4, (e0, x, e) => { e.f0 = clampMin((e0.f0 != null ? e0.f0 : 25) - x, 0); }, 'Transición de entrada: más larga = más suave');
      G('along', s.d1 + f1, 0, 0.4, (e0, x, e) => { e.f1 = clampMin((e0.f1 != null ? e0.f1 : 25) + x, 0); }, 'Transición de salida: más larga = más suave');
    }
  } else if (kind === 'bank' || kind === 'width' || kind === 'smooth' || kind === 'ruts') {
    const q = e || edSecSel(), mid = (q.d0 + q.d1) / 2, hw = edAt(mid).hw;
    if (kind === 'ruts' && e && e.lado) edLatManija(G, e, mid); // UX M2
    if (kind === 'ruts') G('up', mid, e && e.lado ? LATERAL.signo(e) * edLatValor(e, 'lat') : (e ? e.sep ?? 1.56 : 1.56) / 2, 1.0, (e0, x, e) => { e.D = Math.max(0.02, Math.min(0.4, (e0.D ?? 0.14) - x)); }, 'Profundidad de los huellones: bajala para hundirlos');
    if (kind === 'bank') {
      const tilt = (e0, x, e, sg) => { if (!e0.abs) { e0.abs = true; e0.deg = Math.atan(edAt(mid).SL) / D2R; } e.abs = true; e.deg = Math.max(-35, Math.min(35, Math.atan(Math.tan(e0.deg * D2R) + sg * x / hw) / D2R)); };
      G('up', mid, hw, 0.8, (e0, x, e) => tilt(e0, x, e, 1), 'Borde izquierdo: subilo o bajalo para peraltar');
      G('up', mid, -hw, 0.8, (e0, x, e) => tilt(e0, x, e, -1), 'Borde derecho: subilo o bajalo para peraltar');
    }
    if (kind === 'width') {
      G('side', mid, hw, 0.5, (e0, x, e) => { e.w = Math.max(3, Math.min(25, e0.w + 2 * x)); }, 'Borde izquierdo: arrastrá hacia afuera para ensanchar');
      G('side', mid, -hw, 0.5, (e0, x, e) => { e.w = Math.max(3, Math.min(25, e0.w - 2 * x)); }, 'Borde derecho: arrastrá hacia afuera para ensanchar');
    }
    G('along', q.d0, 0, 0.4, (e0, x, e) => { e.d0 = Math.max(0, Math.min(e0.d1 - 2, e0.d0 + x)); }, 'Comienzo del tramo');
    const T0 = r.total; G('along', q.d1, 0, 0.4, (e0, x, e) => { e.d1 = Math.min(T0, Math.max(e0.d0 + 2, e0.d1 + x)); }, 'Final del tramo'); // T0 (no r): las manijas no retienen el camino viejo
  } else if (kind === 'serr') { // UX M4
    if (!e || e.off) return out; const mid = (e.d0 + e.d1) / 2, hw = edAt(mid).hw, T0 = r.total;
    G('up', mid, LATERAL.signo(e) * hw / 2, 1.0, (e0, x, e) => { SERRUCHO.campo(e, 'h', +(e0.h + x * 0.1).toFixed(4)); }, 'Amplitud del serrucho (10 cm de manija = 1 cm)');
    G('along', e.d0, 0, 0.4, (e0, x, e) => { SERRUCHO.campo(e, 'd0', e0.d0 + x, T0); }, 'Comienzo del serrucho');
    G('along', e.d1, 0, 0.4, (e0, x, e) => { SERRUCHO.campo(e, 'd1', e0.d1 + x, T0); }, 'Final del serrucho');
    G('move', mid, hw + 1.2, 0.3, (e0, x, e) => { const L = e0.d1 - e0.d0, a = Math.max(0, Math.min(T0 - L, e0.d0 + x)); e.d0 = a; e.d1 = a + L; }, 'Mover por el camino');
  } else if (kind === 'jump' && e) {
    const land = e.land != null ? e.land : e.len * 0.3;
    G('up', e.d, 0, 1.6, (e0, x, e) => { e.h = Math.max(0.1, e0.h + x); }, 'Altura del salto');
    G('along', e.d - e.len, 0, 0.4, (e0, x, e) => { e.len = Math.max(3, e0.len - x); }, 'Comienzo de la rampa: más largo = entrada más suave');
    G('along', e.d + land, 0, 0.4, (e0, x, e) => { e.land = Math.max(1, (e0.land != null ? e0.land : e0.len * 0.3) + x); }, 'Recepción: más largo = aterrizaje más suave');
    G('move', e.d, edAt(e.d).hw + 1.2, 0.3, (e0, x, e) => { e.d = edClampD(e0.d + x); }, 'Mover el salto por el camino');
  } else if ((kind === 'bump' || kind === 'pothole' || kind === 'cattle') && e) {
    const sg = kind === 'bump' ? 1 : -1, half = (e.len || 2.6) / 2, mn = kind === 'cattle' ? 1.5 : 1;
    if (e.lado) edLatManija(G, e, e.d); // UX M2
    G('up', e.d, e.lado ? LATERAL.signo(e) * edLatValor(e, 'lat') : 0, 1.2, (e0, x, e) => { e.h = Math.max(kind === 'cattle' ? 0 : 0.02, e0.h + sg * x); if (kind === 'cattle') e.h = Math.min(0.4, e.h); }, kind === 'bump' ? 'Altura de la lomada' : 'Profundidad');
    G('along', e.d - half, 0, 0.4, (e0, x, e) => { e.len = Math.max(mn, (e0.len || 2.6) - 2 * x); }, 'Largo');
    G('along', e.d + half, 0, 0.4, (e0, x, e) => { e.len = Math.max(mn, (e0.len || 2.6) + 2 * x); }, 'Largo');
    G('move', e.d, edAt(e.d).hw + 1.2, 0.3, (e0, x, e) => { e.d = edClampD(e0.d + x); }, 'Mover por el camino');
  } else if (kind === 'shape') {
    // puntos de control del trazado alrededor de la selección
    const c = (s.d0 + s.d1) / 2, span = Math.max(150, (s.d1 - s.d0) / 2 + 80), every = Math.max(8, Math.round(span / 12));
    for (let d = Math.max(0, c - span); d <= Math.min(r.total, c + span); d += every) G('plane', d, 0, 0.8, null, 'Arrastrá para mover el trazado (alcance: ' + $('#dragR').value + ' m)');
    if (e) {
      G('along', e.d - e.r, 0, 0.4, (e0, x, e) => { e.r = Math.max(8, e0.r - x); }, 'Alcance de la curva');
      G('along', e.d + e.r, 0, 0.4, (e0, x, e) => { e.r = Math.max(8, e0.r + x); }, 'Alcance de la curva');
    }
  }
  return out;
}
// UX M2: manija para correr el centro a lo ancho, siempre dentro del lado elegido
function edLatManija(G, e, d) { const sg = LATERAL.signo(e), hw = edAt(d).hw, v = edLatValor(e, 'lat'); G('side', d, sg * v, 0.35, (e0, x, e) => { e.lat = +(sg * Math.max(0, Math.min(hw, (e0.lat != null ? Math.abs(e0.lat) : v) + sg * x))).toFixed(3); }, 'Correr hacia el borde o hacia el medio (sin pasar al otro lado)'); }
function edGizmoPos(g) { const p = edAt(g.d, g.lat); return v3(p.x, p.y, p.h + g.yOff); }
const GZ_GEO = {};
function edGizmoMesh(g) {
  const geo = GZ_GEO[g.type] || (GZ_GEO[g.type] = g.type === 'up' ? new THREE.SphereGeometry(1, 16, 12) : g.type === 'along' ? new THREE.BoxGeometry(1.5, 1.5, 1.5) : g.type === 'side' ? new THREE.BoxGeometry(1.4, 1.4, 1.4) : g.type === 'move' ? new THREE.OctahedronGeometry(1.2) : new THREE.SphereGeometry(0.9, 12, 8));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: GZ_COL[g.col], depthTest: false, transparent: true, opacity: 0.95 }));
  m.renderOrder = 20; return m;
}
function edBuildGizmos() {
  if (!PV.scene) return;
  if (ED.gzGroup) { PV.scene.remove(ED.gzGroup); ED.gzGroup.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry && !Object.values(GZ_GEO).includes(o.geometry)) o.geometry.dispose(); }); }
  ED.gzGroup = new THREE.Group(); PV.scene.add(ED.gzGroup);
  if (!edOn()) { ED.gz = []; return; }
  ED.gz = edGizmoDefs();
  for (const g of ED.gz) {
    g.mesh = edGizmoMesh(g); ED.gzGroup.add(g.mesh);
    if (g.type === 'up' || g.type === 'side') { // tallo hasta el camino
      g.stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: GZ_COL[g.col], depthTest: false }));
      g.stem.renderOrder = 19; ED.gzGroup.add(g.stem);
    }
  }
  edPlaceGizmos();
}
function edPlaceGizmos() {
  if (!edR()) return;
  for (const g of ED.gz) {
    const p = edGizmoPos(g); g.pos = p; g.mesh.position.copy(p);
    if (g.stem) { const a = g.stem.geometry.attributes.position; const q = edAt(g.d, g.lat); a.setXYZ(0, p.x, p.y, p.z); a.setXYZ(1, p.x, q.h, p.z); a.needsUpdate = true; g.stem.geometry.computeBoundingSphere(); }
  }
  edBuildSelMesh();
}
// el tamaño en pantalla de las manijas no depende de la distancia
function edFrame() {
  if (PV.onFrameOB) PV.onFrameOB();
  if (ED.gz.length && PV.camera) for (const g of ED.gz) { const k = PV.camera.position.distanceTo(g.mesh.position) * 0.011 * (ED.hover === g || (ED.drag && ED.drag.g === g) ? 1.45 : 1); g.mesh.scale.setScalar(Math.max(0.05, k)); }
  camStep();
}
// ---------- cámara del editor: suave, lenta y que nunca se "escapa" ----------
// suelo bajo un punto (cacheado por resultado): para seguir el terreno y no meterse debajo
function camGround() { const R = S.result; if (!R) return null; if (ED.gnd && ED.gnd.R === R && ED.gnd.ter === R.ter) return ED.gnd.f;
  try { const f = obGround(); ED.gnd = { R, ter: R.ter, f }; return f; } catch (e) { return null; } }
function camH(x, z) { const f = camGround(); if (!f) return null; const h = f(x, -z); return isFinite(h) ? h : null; }
// punto del suelo (terreno o camino) bajo un rayo, hasta una distancia máxima
function camGroundHit(rc, maxD) {
  if (!PV.byMesh) return null; rc.far = maxD;
  const list = []; for (const [m, mesh] of PV.byMesh) if (m.route || m.terrain || m.road) list.push(mesh);
  const h = rc.intersectObjects(list, false)[0]; rc.far = Infinity; return h ? h.point.clone() : null;
}
// el centro de giro pasa a ser lo que está en el medio de la pantalla (la vista no cambia, solo el pivote)
function camRepivot() {
  const c = PV.controls, cam = PV.camera; if (!c || !cam) return;
  const rc = new THREE.Raycaster(); rc.setFromCamera({ x: 0, y: 0 }, cam);
  const d0 = cam.position.distanceTo(c.target), hit = camGroundHit(rc, Math.max(400, d0 * 3));
  if (hit && hit.distanceTo(cam.position) > 1) c.target.copy(hit);
}
function camStep() {
  const c = PV.controls, cam = PV.camera; if (!c || !cam || !c.target || !c.target.clone || $('#viewer').style.display === 'none' || PV.drive) { ED.camT = 0; return; }
  const now = performance.now(), dt = Math.min(0.05, ED.camT ? (now - ED.camT) / 1000 : 0.016); ED.camT = now;
  const K = ED.keys, fast = K.has('shift') ? 3 : 1;
  // --- teclado: velocidad con aceleración y frenado suaves; la rapidez depende de la altura (cerca del piso, lento)
  const fw = c.target.clone().sub(cam.position); fw.y = 0; if (fw.lengthSq() < 1e-6) fw.set(0, 0, -1); fw.normalize();
  const rt = new THREE.Vector3(-fw.z, 0, fw.x), want = new THREE.Vector3();
  if (K.has('w') || K.has('arrowup')) want.add(fw); if (K.has('s') || K.has('arrowdown')) want.sub(fw);
  if (K.has('d') || K.has('arrowright')) want.add(rt); if (K.has('a') || K.has('arrowleft')) want.sub(rt);
  const g = camH(cam.position.x, cam.position.z), agl = g == null ? 30 : Math.max(1, cam.position.y - g);
  const speed = Math.max(5, Math.min(45, agl * 0.5)) * fast; // m/s (a 10 m del piso ≈ 4,5 m/s)
  if (want.lengthSq()) want.normalize().multiplyScalar(speed);
  if (K.has('e')) want.y += speed * 0.6; if (K.has('q')) want.y -= speed * 0.6;
  ED.vel = ED.vel || new THREE.Vector3(); ED.vel.lerp(want, 1 - Math.exp(-dt * (want.lengthSq() ? 5 : 7)));
  if (ED.vel.lengthSq() > 1e-4) {
    const mv = ED.vel.clone().multiplyScalar(dt), gt0 = camH(c.target.x, c.target.z);
    cam.position.add(mv); c.target.add(mv);
    // el pivote sigue el suelo (lomas y bajadas) y la cámara lo acompaña: se mantiene la altura sobre el terreno
    const gt1 = camH(c.target.x, c.target.z); if (gt0 != null && gt1 != null && !K.has('q') && !K.has('e')) { const dy = gt1 - gt0; cam.position.y += dy; c.target.y += dy; }
  } else ED.vel.set(0, 0, 0);
  // --- rueda: se reparte en varios cuadros (zoom suave); cerca del objetivo sigue avanzando en vez de trabarse
  const Z = ED.zoom;
  if (Z && Math.abs(Z.left) > 0.01) {
    const part = Z.left * Math.min(1, dt * 9); Z.left -= part;
    const f = Math.pow(0.85, part), A = Z.anchor, dA = cam.position.distanceTo(A);
    if (part > 0 && dA * f < 2.5) { // muy cerca: avanzar mirando hacia adelante
      const dir = c.target.clone().sub(cam.position).normalize(); const st = dir.multiplyScalar(1.2 * part * fast); cam.position.add(st); c.target.add(st);
    } else { cam.position.sub(A).multiplyScalar(f).add(A); c.target.sub(A).multiplyScalar(f).add(A); }
    if (c.target.distanceTo(cam.position) < 1) { const dir = c.target.clone().sub(cam.position).normalize(); c.target.copy(cam.position).addScaledVector(dir, 1.5); }
  } else ED.zoom = null;
  // --- nunca debajo del terreno, y nunca demasiado lejos
  // 09/12: si no hay función de altura (proyecto sin terreno cargado) se mide el piso con un rayo hacia abajo;
  // antes la cámara podía quedar debajo del terreno y se veía el cielo con las piedras flotando (video de Lucas).
  let gc = camH(cam.position.x, cam.position.z);
  if (gc == null && PV.byMesh) { const q = ED.gcRay; if (q && Math.abs(q.x - cam.position.x) < 0.5 && Math.abs(q.z - cam.position.z) < 0.5) gc = q.h; else { ED.rcDown = ED.rcDown || new THREE.Raycaster(); ED.rcDown.set(new THREE.Vector3(cam.position.x, cam.position.y + 3000, cam.position.z), new THREE.Vector3(0, -1, 0)); const hp = camGroundHit(ED.rcDown, 6000); gc = hp ? hp.y : null; ED.gcRay = { x: cam.position.x, z: cam.position.z, h: gc }; } }
  if (gc != null && cam.position.y < gc + 1.2) { const up = gc + 1.2 - cam.position.y; cam.position.y += up; if (c.target.y < gc) c.target.y += up; }
  if (cam.position.distanceTo(c.target) > 12000) { const off = cam.position.clone().sub(c.target).setLength(12000); cam.position.copy(c.target).add(off); }
}
// franja celeste sobre la selección
function edBuildSelMesh() {
  if (ED.selMesh) { PV.scene.remove(ED.selMesh); ED.selMesh.geometry.dispose(); ED.selMesh = null; }
  const r = edR(); if (!r || !S.sel || !PV.scene || $('#viewer').style.display === 'none') return;
  let d0 = S.sel.d0, d1 = S.sel.d1; if (d1 - d0 < 1) { d0 -= 1.5; d1 += 1.5; }
  const pos = [], idx = [], N = Math.max(2, Math.min(4000, Math.ceil((d1 - d0) / 2)));
  for (let k = 0; k <= N; k++) {
    const d = d0 + (d1 - d0) * k / N, a = edAt(d), hw = a.hw + 0.25;
    for (const lat of [hw, -hw]) { const p = edAt(d, lat); pos.push(p.x, p.h + 0.06, -p.y); }
    if (k) { const b = (k - 1) * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  ED.selMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x00c8ff, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
  ED.selMesh.renderOrder = 5; PV.scene.add(ED.selMesh);
}
function edScreen(p) {
  const rect = PV.renderer.domElement.getBoundingClientRect(), v = p.clone().project(PV.camera);
  return v.z > 1 ? null : { x: (v.x + 1) / 2 * rect.width, y: (1 - v.y) / 2 * rect.height };
}
function edPickGizmo(ev) {
  const R = ev.pointerType === 'touch' ? 28 : 16; // UX M9: con el dedo, más margen
  const rect = PV.renderer.domElement.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top; let best = null;
  for (const g of ED.gz) { const s = edScreen(g.pos); if (!s) continue; const d = Math.hypot(s.x - mx, s.y - my); if (d < R && (!best || d < best.d)) best = { d, g }; }
  return best && best.g;
}
function edRay(ev) {
  const rect = PV.renderer.domElement.getBoundingClientRect(), rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((ev.clientX - rect.left) / rect.width * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1), PV.camera);
  return rc;
}
function edPlaneHit(rc, plane) { const h = new THREE.Vector3(); return rc.ray.intersectPlane(plane, h) ? h : null; }
// cuánto se arrastró, en metros, según el tipo de manija
function edDragDelta(ev) {
  const D = ED.drag, rc = edRay(ev), g = D.g;
  if (g.type === 'up') {
    const cd = new THREE.Vector3(); PV.camera.getWorldDirection(cd); cd.y = 0; if (cd.lengthSq() < 1e-6) cd.set(0, 0, 1); cd.normalize();
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(cd, D.p0), h = edPlaneHit(rc, pl); return h ? h.y - D.p0.y : null;
  }
  const h = edPlaneHit(rc, new THREE.Plane(new THREE.Vector3(0, 1, 0), -D.p0.y)); if (!h) return null;
  const dx = h.x - D.p0.x, dy = -(h.z - D.p0.z);
  if (g.type === 'along' || g.type === 'move') return dx * D.T[0] + dy * D.T[1];
  if (g.type === 'side') return dx * D.N[0] + dy * D.N[1];
  return [dx, dy];
}
function edStartDrag(g, src) {
  const redo0 = ED.redo, n0 = S.edits.length, pushed = edPushUndo(); // M1: un arrastre completo = UN comando (los movimientos no agregan entradas)
  const soltar = () => { if (pushed) ED.undo.pop(); ED.redo = redo0; ED.opAbierta = false; };
  let e;
  if (g.cp != null) ED.cpSel = g.cp;
  if (g.locked) { soltar(); edHint('Ese punto está bloqueado: desbloquealo en el panel para moverlo.'); edRefresh(); return false; }
  if (g.type === 'plane') { e = { kind: 'shape', d: g.d, dx: 0, dy: 0, r: +$('#dragR').value }; S.edits.push(e); ED.active = e; }
  else { e = edEnsure(); if (!e) { soltar(); return false; } }
  const a = edAt(g.d);
  ED.drag = { g, e, e0: JSON.parse(JSON.stringify(e)), p0: g.pos.clone(), T: a.T, N: a.N, src, moved: false, soltar, n0 }; EDPVQ.t = 0;
  return true;
}
function edApplyDrag(x, fine) {
  const D = ED.drag; if (x == null) return;
  if (fine) x = Array.isArray(x) ? x.map(v => v * 0.25) : x * 0.25;
  if (D.g.type === 'up') x = Math.round(x / ED.prec) * ED.prec; // precisión de altura elegida
  if (D.g.type === 'plane') { D.e.dx = +(D.e0.dx + x[0]).toFixed(3); D.e.dy = +(D.e0.dy + x[1]).toFixed(3); }
  else D.g.drag(JSON.parse(JSON.stringify(D.e0)), x, D.e);
  D.moved = true; edSchedule(); if (ED.rb.diferido) { if (ED_PREVIA_KINDS.has(D.e.kind)) edPreviaVertPronto(); /* M8-C; M1: un pedido por cuadro, con el mismo intervalo que la cinta */ if (ED_PZ_KINDS.has(D.e.kind)) edPreviaZonaPronto(); /* M8-C3 */ } edLiveReadout(); if (ED.rb.diferido) edHint($('#vhint').textContent.replace(/ · se aplica al soltar$/, '') + ' · se aplica al soltar');
}
function edEndDrag() {
  const D = ED.drag; ED.drag = null; if (PV.controls) PV.controls.enabled = true;
  if (!D) return;
  if (!D.moved) { D.soltar(); if (S.edits.length > D.n0) { S.edits.length = D.n0; ED.active = null; } /* M1: tocar una manija sin moverla no crea nada (antes solo se sacaba la curva: el ancho o el peralte recién creados quedaban sin entrada en el historial) ni borra lo que se podía rehacer */ if (D.g.cp != null) { S.sel = { d0: D.g.d, d1: D.g.d }; ED.anchor = D.g.d; selInfo(); drawSel(); } edRefresh(); drawProfile(); return; }
  if (D.e.kind === 'profile') edProfSync(D.e);
  if (D.e.kind === 'shape' && Math.hypot(D.e.dx, D.e.dy) < 0.2) { S.edits.splice(S.edits.indexOf(D.e), 1); ED.active = null; }
  // si la selección era la de la edición, que la siga
  if (D.e.d0 !== undefined && D.e.kind !== 'raise' && D.e.kind !== 'profile') S.sel = { d0: D.e.d0, d1: D.e.d1 };
  if (ED.rb.diferido) { ED.rb.diferido = false; ED.rb.again = true; } // arrastre de un tramo largo: se rehace ahora, una sola vez
  edPreviaFin(true); // M8-C (M1: sin cuadro: la consolidación arranca ya)
  if (edFinOperacion() === 'revertida') return; // M1: el arrastre terminado es la operación: validar y autoguardar
  liveCommit().then(() => selInfo());
}
function edLiveReadout() {
  const D = ED.drag; if (!D) return;
  const txt = editTxtPlano(D.e);
  const p = edAt(D.g.d); edHint(`${txt} · ${(D.g.d / 1000).toFixed(3)} km · camino a ${(p.hs + S.result.h0).toFixed(2)} m · ${D.g.tip}  (Shift = fino)`);
  edPanel(true);
}
const edHint = t => { const h = $('#vhint'); h.style.display = t ? '' : 'none'; h.textContent = t || ''; };
const edOn = () => !!(S.result && S.result.mode === 'route' && ED.panelOn);

// ---------- selección ----------
function edSelect(d, extend, lat) {
  const r = edR(); if (!r) return;
  d = edClampD(d); if (!extend) ED.clicLado = lat > 0 ? 'L' : lat < 0 ? 'R' : null; // UX M2
  if (extend && ED.anchor != null) S.sel = { d0: Math.min(ED.anchor, d), d1: Math.max(ED.anchor, d) };
  else { S.sel = { d0: d, d1: d }; ED.anchor = d; }
  // si hay un salto, lomada, bache o guardaganado ahí, queda elegido para editarlo
  if (ED.tool === 'profile') { ED.elegido = null; const e = edTarget(); ED.cpSel = null; if (e) { ED.active = e; let bk = null; e.pts.forEach((p, k) => { if (Math.abs(p.d - d) < 3 && (bk == null || Math.abs(p.d - d) < Math.abs(e.pts[bk].d - d))) bk = k; }); ED.cpSel = bk; } }
  else if (!extend) {
    // UX M2: lat = dónde se hizo clic a lo ancho (+ = izquierda): los de un lado solo se eligen desde su lado, y tienen prioridad
    const sg = ED.clicLado, ahi = S.edits.filter(e => ['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(e.kind) || (e.kind === 'ruts' && e.lado && sg === e.lado)).filter(e => { const [a, b] = edExtent(e); return d >= a && d <= b && !(e.lado && sg && e.lado !== sg); });
    if (ED.tool === 'serr') { const q = S.edits.filter(e => e.kind === 'serr' && !e.off && d >= e.d0 && d <= e.d1 && !(e.lado && sg && e.lado !== sg)); ahi.splice(0, ahi.length, ...q); } // UX M4: con la herramienta Serrucho solo se eligen serruchos (si no hay uno tocado, el panel muestra el automático)
    const hit = (sg && ahi.find(e => e.lado === sg)) || ahi[0];
    if (hit) edElegir(hit); // M1: queda elegido para editarlo; la herramienta NO cambia (antes: ED.tool pasaba a la de la edición)
    else { ED.elegido = null; if (ED.active && !(ED.active.d0 !== undefined && d >= ED.active.d0 && d <= ED.active.d1)) ED.active = null; }
  }
  selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits();
}
function edFocusEdit(e, fly) {
  if (!e || !edR()) return;
  edElegir(e); // M1: la herramienta no cambia sola (antes: ED.tool = la del tipo de la edición)
  const [a, b] = e.d !== undefined ? [e.d, e.d] : [e.d0, e.d1]; S.sel = { d0: a, d1: b }; ED.anchor = a;
  selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits();
  if (fly && $('#viewer').style.display !== 'none') edFly(edCenter(e));
}
function edFly(d) {
  const p = edAt(d), c = PV.controls, cam = PV.camera, to = v3(p.x, p.y, p.h), off = cam.position.clone().sub(c.target);
  const L = off.length(); if (L > 120) off.multiplyScalar(120 / L); if (L < 15) off.multiplyScalar(15 / Math.max(1, L));
  const t0 = c.target.clone(), c0 = cam.position.clone(), c1 = to.clone().add(off), T0 = performance.now();
  const step = () => { const k = Math.min(1, (performance.now() - T0) / 350), s = k * k * (3 - 2 * k); c.target.lerpVectors(t0, to, s); cam.position.lerpVectors(c0, c1, s); if (k < 1) requestAnimationFrame(step); };
  step();
}
function edPickRoad(ev) {
  const rc = edRay(ev), list = [];
  for (const [m, mesh] of PV.byMesh) if (m.route && !/^LINES_/.test(m.name)) list.push(mesh);
  let h = rc.intersectObjects(list, false)[0];
  if (!h) { const ter = PV.terrain.map(t => t.mesh); h = rc.intersectObjects(ter, false)[0]; if (!h) return null; }
  const q = edNearestD(h.point.x, -h.point.z); return q.dist < edAt(q.d).hw + 12 ? q : null;
}

// ---------- panel de la vista 3D ----------
function edRefresh(light) {
  if (!PV.scene) return;
  if (PV.invalidate) PV.invalidate(2);
  const route = !!edR(); if (typeof PT !== 'undefined' && PT.ring && !(route && ED.panelOn)) pincelSalir(); // UX M3: editor cerrado: sin aro ni vista previa
  $('#vpanel').style.display = route && ED.panelOn ? '' : 'none'; $('#vprof').style.display = route && ED.panelOn ? '' : 'none';
  $('#editCurves').classList.toggle('on', !!ED.panelOn);
  $('#dragRw').style.display = route && ED.panelOn && edToolVista() === 'curve' ? '' : 'none';
  if (!route) { ED.gz = []; if (ED.gzGroup) PV.scene.remove(ED.gzGroup); return; }
  if (light && ED.gz.length) { edPlaceGizmos(); edPanel(true); return; }
  edBuildGizmos(); edPanel(); if (ED.panelOn && $('#viewer').style.display !== 'none') PROF3.draw();
  obRings(); obDrawMini(); const km = $('#navKm'); if (km && S.sel) { km.value = Math.round((S.sel.d0 + S.sel.d1) / 2 / edR().total * 1000); $('#navKmTxt').textContent = ((S.sel.d0 + S.sel.d1) / 2000).toFixed(2) + ' km'; }
}
function edPanel(light) {
  const R = S.result, r = edR(); if (!r || !ED.panelOn) return;
  document.querySelectorAll('#vpTools button').forEach(b => b.classList.toggle('on', b.dataset.tool === ED.tool)); // M1: el botón es la herramienta del usuario
  const m9 = typeof EDM9 !== 'undefined' ? EDM9 : null; if (m9) m9.pintar(); // UX M9: qué herramientas se ven
  if (ED.tool === 'terreno' && !edElegido() && typeof pincelPanel === 'function') { if (!light || !document.getElementById('ptR')) pincelPanel(); return; } // UX M3: no necesita un punto elegido
  const s = S.sel, h0 = R.h0;
  if (m9 && m9.panelPropio()) return; // UX M9: nada elegido, o se tocó algo que no es el camino
  if (!s && ED.tool === 'place') { const o = OB.sel && S.placed.includes(OB.sel) ? OB.sel : null; $('#vpSel').textContent = o ? OB_NAME[o.k] || 'Objeto' : 'Objetos y árboles'; $('#vpSum').textContent = o ? 'Arrastralo para moverlo' : 'Elegí qué poner, o tocá uno'; $('#vpData').innerHTML = ''; $('#vpNear').innerHTML = ''; obPanel(light); return; } // UX M9: no hace falta un punto del camino
  if (!s) { $('#vpSum').textContent = 'Cómo empezar'; $('#vpSel').textContent = 'Hacé clic sobre el camino'; $('#vpData').innerHTML = '<div class="mut">Clic = elegir un punto · Shift+clic = elegir hasta ahí (tramo).</div>'; $('#vpParams').innerHTML = ''; $('#vpNear').innerHTML = ''; return; }
  const d = (s.d0 + s.d1) / 2, p = edAt(d), i = p.i, g = R.info.grip;
  const hAt = x => edAt(x).hs, grade = (hAt(d + 4) - hAt(d - 4)) / 8 * 100;
  const k = r.K[i], tilt = Math.atan(p.SL) / D2R, rad = Math.abs(k) > 1 / 2000 ? 1 / Math.abs(k) : 0;
  const bankTxt = Math.abs(tilt) < 0.05 ? 'plano' : rad ? `${Math.abs(tilt).toFixed(1)}° ${p.SL * k < 0 ? 'hacia adentro' : 'hacia afuera (invertido)'}` : `${Math.abs(tilt).toFixed(1)}° (${tilt > 0 ? 'izquierda' : 'derecha'} más alta)`;
  const rows = [];
  if (s.d1 - s.d0 < 1) {
    $('#vpSel').textContent = `Punto en ${(d / 1000).toFixed(3)} km`;
    const dg = ((hAt(d + 10) - hAt(d)) / 10 - (hAt(d) - hAt(d - 10)) / 10) * 100;
    rows.push(['Altura', `${(p.hs + h0).toFixed(2)} m`], ['Pendiente', fmtG(grade / 100)], ['Cambio de pendiente', `${dg >= 0 ? '+' : ''}${dg.toFixed(2)} % en 10 m ${dg > 0.5 ? '(valle)' : dg < -0.5 ? '(cresta)' : ''}`], ['Peralte', bankTxt], ['Curva', rad ? `radio ${rad.toFixed(0)} m, ${k > 0 ? 'izquierda' : 'derecha'}` : 'recta'], ['Ancho', `${(p.hw * 2).toFixed(1)} m`], ['Superficie', SURF[r.SURF[i]].name]);
    if (g && g.V) rows.push(['Vel. segura', `≈ ${g.V[i].toFixed(0)} km/h`]);
    const nb = [-50, -20, 20, 50].filter(o => d + o >= 0 && d + o <= r.total).map(o => `<span class="${o < 0 ? 'pv' : 'nx'}">${o > 0 ? '+' : ''}${o} m: <b>${(hAt(d + o) + h0).toFixed(1)}</b> (${fmtH(+(hAt(d + o) - p.hs).toFixed(2))})</span>`).join('');
    rows.push(['Antes / después', `<div class="nbh">${nb}</div>`]);
  } else {
    const a = edAt(s.d0), b = edAt(s.d1); let mx = -Infinity, mn = Infinity, gmax = 0;
    for (let x = s.d0; x <= s.d1; x += 2) { const h = hAt(x); mx = Math.max(mx, h); mn = Math.min(mn, h); if (x + 4 <= s.d1) gmax = Math.max(gmax, Math.abs(hAt(x + 4) - h) / 4 * 100); }
    $('#vpSel').textContent = `Tramo ${(s.d0 / 1000).toFixed(3)}–${(s.d1 / 1000).toFixed(3)} km (${(s.d1 - s.d0).toFixed(0)} m)`;
    rows.push(['Altura inicio / fin', `${(a.hs + h0).toFixed(1)} → ${(b.hs + h0).toFixed(1)} m`], ['Desnivel', `${fmtH(+(b.hs - a.hs).toFixed(2))} m`], ['Pendiente media', fmtG((b.hs - a.hs) / (s.d1 - s.d0))],
      ['Pendiente máxima', `${gmax.toFixed(1)} %`], ['Mín / máx', `${(mn + h0).toFixed(1)} / ${(mx + h0).toFixed(1)} m`], ['Peralte al medio', bankTxt]);
  }
  rows.push(['Desde el inicio', `${(d / 1000).toFixed(3)} km de ${(r.total / 1000).toFixed(2)}`]);
  { const sf = rows.find(q => q[0] === 'Superficie'), pe = rows.find(q => /^Pendiente/.test(q[0])); $('#vpSum').innerHTML = `<b>${rows[0][1]}</b>${pe ? ' · ' + String(pe[1]).split(' (')[0] : ''}${sf ? ' · ' + sf[1] : ''}`; }
  $('#vpData').innerHTML = rows.map(([k, v]) => `<div class="vr"><span>${k}</span><span>${v}</span></div>`).join('') +
    `<label class="vp-p adv" style="margin-top:6px">Precisión de altura <select id="vpPrec">${[0.01, 0.02, 0.05, 0.1, 0.25, 0.5].map(v => `<option value="${v}"${v === ED.prec ? ' selected' : ''}>${String(v).replace('.', ',')} m</option>`).join('')}</select></label>`;
  $('#vpPrec').onchange = ev => { ED.prec = +ev.target.value; edPanel(); };
  // parámetros de la edición elegida (se pueden escribir: precisión)
  const e = edTarget(), kind = edKindVista(), toolV = edToolVista(); // M1: el panel es el del elemento elegido (si hay); la herramienta no cambia
  if (kind === 'place') { obPanel(light); }
  else if (kind === 'profile' && (!light || !ED.drag)) { edProfilePanel(e); }
  else if (!kind) { $('#vpParams').innerHTML = m9 ? m9.ayuda() : ''; } // UX M9: sin herramienta elegida
  else if (!light || !ED.drag) {
    const ps = e && ED_PARAMS[e.kind] ? ED_PARAMS[e.kind](e) : [];
    let html = `<div class="vp-t">${ED_TOOLS.find(t => t[0] === toolV)[2]}</div>`;
    if (kind === 'barr') html += `<label class="vp-p">Tipo <select id="vpBarrT">${[['guard', 'Guardarraíl'], ['muro', 'Muro de hormigón'], ['alambre', 'Alambrado'], ['none', 'Quitar barrera']].map(([v, t]) => `<option value="${v}"${(e ? e.tipo : ED.barrTipo || 'guard') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="vp-p">Lado <select id="vpBarrS">${[['both', 'Los dos'], ['L', 'Izquierda'], ['R', 'Derecha']].map(([v, t]) => `<option value="${v}"${(e ? e.side : ED.barrSide || 'both') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'piso') { const v = k => e ? e[k] : ED['piso' + { road: 'Road', cuneta: 'Cun', side: 'Side' }[k]];
      html += `<label class="vp-p">Piso del camino <select id="vpPisoR"><option value="keep">Sin cambiar</option>${$('#surfKey').innerHTML}</select></label>`
        + `<label class="vp-p">Piso de la cuneta <select id="vpPisoC">${Object.entries(PISO_CUN).map(([k, n]) => `<option value="${k}"${(v('cuneta') || 'igual') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`
        + `<label class="vp-p">Lado <select id="vpPisoS">${[['both', 'Los dos'], ['L', 'Izquierda'], ['R', 'Derecha']].map(([k, n]) => `<option value="${k}"${(v('side') || 'both') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`; }
    if (kind === 'estr') html += `<label class="vp-p">Tipo <select id="vpEstrT">${[['puente', 'Puente'], ['tunel', 'Túnel']].map(([v, t]) => `<option value="${v}"${(e ? e.tipo : ED.estrTipo || 'puente') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'jump') html += `<label class="vp-p" title="Loma: sube y baja redondeada (la de siempre). Rampa: despega con el labio. Meseta: rampa, plano arriba y recepción. Progresiva: la recepción termina sin golpe de compresión.">Forma <select id="vpJumpF">${SALTO_FORMA_UI.map(([v, t]) => `<option value="${v}"${((e ? e.forma : ED.saltoForma) || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'rasante') html += `<label class="vp-p">Tipo <select id="vpRas">${Object.keys(RAS_DEF).map(k => `<option value="${k}"${(e ? e.type : ED.rasType) === k ? ' selected' : ''}>${RAS_NAME[k]}</option>`).join('')}</select></label>`;
    if (ED_LADO_KINDS.has(kind) && !(e && e.off) && typeof LATERAL !== 'undefined') html += edLadoHtml(e ? e.lado : ED.lado); // UX M2
    if (e) {
      html += `<div class="vp-e"><b>${editTxt(e)}</b> ${e.off ? '' : '<button class="b sm" id="vpDel" title="Eliminar este cambio (Supr)">🗑 Eliminar</button>'}${e.kind === 'serr' && e.auto ? ` <button class="b sm" data-svr="1" title="Vuelve a dejar el serrucho automático como lo generó la app">${e.off ? 'Volver a poner' : '↺ Restaurar'}</button>` : ''}</div>`;
      html += ps.map(([key, name, unit, step, mn, mx]) => { const val = e.lado && ['w', 'lat', 'rot'].includes(key) ? edLatValor(e, key) : e.kind === 'serr' && key === 'largo' ? e.d1 - e.d0 : e[key] != null ? e[key] : (key === 'k' ? 1 : key === 'h1' ? e.h : key === 'f0' || key === 'f1' ? 25 : key === 'r' ? 30 : key === 'land' ? e.len * 0.3 : e.kind === 'jump' && typeof saltoEf === 'function' && saltoEf(e) && saltoEf(e)[key] != null ? saltoEf(e)[key] /* labio, recepción, meseta: lo que calcula la app (GEO-07: caché aparte, no en la edición) */ : 0);
        return `<label class="vp-p">${name} <span><input type="number" data-k="${key}" value="${+(+val).toFixed(3)}" step="${step}"${mn != null ? ` min="${mn}"` : ''}${mx != null ? ` max="${mx}"` : ''}> ${unit}</span></label>`; }).join('');
      if (e.lado && !e.off) html += `<button class="b wide" id="vpOtroLado" title="Agrega otro igual a la ${LATERAL.NOMBRE[edOtroLado(e.lado)]}, independiente de este">＋ Otro igual a la ${LATERAL.NOMBRE[edOtroLado(e.lado)]}</button>`;
      else if (kind === 'ruts') html += '<button class="b wide" id="vpSeparar" title="Reemplaza este huellón por dos de un lado, para editar cada uno sin tocar el otro">Separar izquierda y derecha</button>';
      const tr = edTransInfo(e); if (tr) html += `<div class="mut">${escHtml(tr)}</div>`;
    } else if (['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(kind)) html += `<button class="b wide" id="vpMake">Crear ${ED_TOOLS.find(t => t[0] === toolV)[1].slice(2)} acá</button>`;
    else if (kind === 'piso') html += `<button class="b wide" id="vpMake">Aplicar ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'al tramo elegido'}</button>`;
    else if (kind === 'barr') html += `<button class="b wide" id="vpMake">Crear barrera ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'en el tramo elegido'}</button>`;
    else if (kind === 'estr') html += s.d1 - s.d0 < 10 ? '<div class="mut">Marcá un tramo: tocá el inicio, después «Marcar hasta otro punto» y tocá el final (o Shift+clic).</div>' : `<button class="b wide" id="vpMake">Crear ${(ED.estrTipo || 'puente') === 'tunel' ? 'túnel' : 'puente'} en el tramo elegido</button>`;
    else if (kind === 'smooth') html += `<button class="b wide" id="vpMake">Suavizar ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'el tramo elegido'}</button>`;
    else if (kind === 'ruts') { html += hueVpHtml((s.d0 + s.d1) / 2); html += `<button class="b wide" id="vpMake">Crear huellones a mano ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'en el tramo elegido'}</button>`; }
    else if (kind === 'serr') html += serrVpHtml((s.d0 + s.d1) / 2) + `<button class="b wide" id="vpMake">Crear serrucho ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'en el tramo elegido'}</button>`; // UX M4
    else if (kind === 'shape') html += '<div class="mut">Arrastrá un punto amarillo.</div>';
    else html += '<div class="mut">Arrastrá una manija para crear el cambio.</div>';
    if (kind === 'serr') html += serrNavHtml();
    html += `<div class="vp-surf adv"><select id="vpSurf">${$('#surfKey').innerHTML}</select><button class="b sm" id="vpSurfGo">Superficie al tramo</button></div>`;
    $('#vpParams').innerHTML = html;
    $('#vpSurf').value = $('#surfKey').value;
    { const pr = $('#vpPisoR'), pc = $('#vpPisoC'), ps2 = $('#vpPisoS');
      if (pr) { pr.value = (e ? e.road : ED.pisoRoad) || 'keep'; pr.onchange = () => { ED.pisoRoad = pr.value; if (e) { edPushUndo(); e.road = pr.value; editsChanged(); } }; }
      if (pc) pc.onchange = () => { ED.pisoCun = pc.value; if (e) { edPushUndo(); e.cuneta = pc.value; editsChanged(); } };
      if (ps2) ps2.onchange = () => { ED.pisoSide = ps2.value; if (e) { edPushUndo(); e.side = ps2.value; editsChanged(); } }; }
    $('#vpParams').querySelectorAll('input[data-k]').forEach(inp => {
      inp.onfocus = () => { inp._undo = false; };
      inp.oninput = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; edPushUndo({ clave: 'num:' + inp.dataset.k, ref: e, el: inp }); /* M1: cambios seguidos del mismo campo = un comando */ ED.numPend = true; if (!ED.previaE0 || ED.previaE0.ref !== e) ED.previaE0 = { ref: e, e0: JSON.parse(JSON.stringify(e)) }; /* M8-C */ if (e.kind === 'serr') SERRUCHO.campo(e, inp.dataset.k, v, edR().total); /* UX M4 */ else e[inp.dataset.k] = e.lado && ['w', 'lat', 'rot'].includes(inp.dataset.k) ? edLatNum(e, inp.dataset.k, v) : v;
        if (e.kind === 'raise' && e.d1 - e.d0 >= 1) { // la altura final sigue a la inicial (tramo horizontal) salvo que el usuario ponga un desnivel
          if (inp.dataset.k === 'h' && !e.man1) { e.h1 = v; const o = $('#vpParams').querySelector('input[data-k="h1"]'); if (o) o.value = v; }
          if (inp.dataset.k === 'h1') e.man1 = Math.abs(v - e.h) > 0.0005; }
        if (e.d1 !== undefined && e.d1 < e.d0) [e.d0, e.d1] = [e.d1, e.d0]; clearTimeout(ED.commitT);
        // ESTABILIDAD-LARGOS: en tramos lentos los números se juntan: UNA reconstrucción 400 ms después de la última tecla (antes cada
        // tecla rehacía el camino entero y cortaba la anterior: «radio» no terminaba en 15 min a 10 km)
        if (edLento()) { edPreviaAplicar(e, ED.previaE0.e0); /* M8-C: se ve ya; la cuenta, 400 ms después de la última tecla */ if (ED_PZ_KINDS.has(e.kind)) edPreviaZona(); /* M8-C3 */ ED.commitT = setTimeout(() => { ED.previaE0 = null; ED.numPend = false; edPreviaFin(true); if (edFinOperacion() === 'revertida') return; liveRoute().then(() => { edRefresh(true); drawProfile(); }); liveCommit(); }, 400); }
        else { ED.previaE0 = null; edSchedule(); ED.commitT = setTimeout(() => { ED.numPend = false; if (edFinOperacion() === 'revertida') return; liveCommit(); }, 350); } };
    });
    // UX M2: un botón = un comando del historial
    $('#vpParams').querySelectorAll('button[data-lado]').forEach(b => b.onclick = () => { const l = b.dataset.lado || null; ED.lado = l; if (e && (e.lado || null) !== l) { edPushUndo(); LATERAL.ponerLado(e, l); editsChanged(); } edRefresh(); edPanel(); });
    { const ol = $('#vpOtroLado'), sp = $('#vpSeparar');
      if (ol) ol.onclick = () => { edPushUndo(); const ne = LATERAL.ponerLado(e.kind === 'serr' ? SERRUCHO.suelta(e) : JSON.parse(JSON.stringify(e)), edOtroLado(e.lado)); S.edits.push(ne); edElegir(ne); editsChanged(); edRefresh(); edPanel(); };
      if (sp) sp.onclick = () => { edPushUndo(); const c = JSON.parse(JSON.stringify(e)), a = LATERAL.ponerLado({ ...c }, 'L'), z = LATERAL.ponerLado({ ...c }, 'R'); S.edits.splice(S.edits.indexOf(e), 1, a, z); edElegir(a); editsChanged(); edRefresh(); edPanel(); }; }
    const del = $('#vpDel'); if (del) del.onclick = () => edDelete(e);
    const bt = $('#vpBarrT'), bs = $('#vpBarrS'), et = $('#vpEstrT');
    if (bt) bt.onchange = () => { ED.barrTipo = bt.value; if (e) { edPushUndo(); e.tipo = bt.value; editsChanged(); } };
    if (bs) bs.onchange = () => { ED.barrSide = bs.value; if (e) { edPushUndo(); e.side = bs.value; editsChanged(); } };
    if (et) et.onchange = () => { ED.estrTipo = et.value; if (e) { edPushUndo(); e.tipo = et.value; editsChanged(); } else edPanel(); };
    const jf = $('#vpJumpF'); if (jf) jf.onchange = () => { ED.saltoForma = jf.value || undefined; if (e) { edPushUndo(); if (jf.value) e.forma = jf.value; else delete e.forma; editsChanged(); } edPanel(); };
    const ras = $('#vpRas'); if (ras) ras.onchange = () => { ED.rasType = ras.value; if (e) { edPushUndo(); const d = e.d; for (const k of ['h', 'lenIn', 'top', 'lenOut', 'pIn', 'pOut', 'round', 'n', 'wl']) delete e[k]; Object.assign(e, RAS_DEF[ras.value], { type: ras.value, d }); editsChanged(); } else edPanel(); };
    if (kind === 'ruts' && !e) hueVpWire($('#vpParams'));
    if (kind === 'serr') serrVpWire($('#vpParams'), e); // UX M4
    const mk = $('#vpMake'); if (mk) mk.onclick = () => { edPushUndo(); const ne = edConLado(edMake(kind)); S.edits.push(ne); ED.active = ne; editsChanged(); };
    $('#vpSurfGo').onclick = () => { edPushUndo(); const ne = { kind: 'surface', ...edSecSel(), key: $('#vpSurf').value }; S.edits.push(ne); editsChanged(); };
  }
  // ediciones cercanas y sus transiciones
  const near = S.edits.filter(x => { const [a, b] = edExtent(x); return b >= d - 200 && a <= d + 200; });
  $('#vpNear').innerHTML = edNearHtml(near, ED.active, S.edits);
  $('#vpNear').querySelectorAll('.vp-n').forEach(div => div.onclick = () => edFocusEdit(S.edits[+div.dataset.k], true));
}
function edProfilePanel(e) {
  const s = S.sel, h0 = S.result.h0, R = S.result;
  let html = `<div class="vp-t">${ED_TOOLS[0][2]}</div>`;
  const opts = (list, cur) => list.map(([v, t]) => `<option value="${v}"${String(cur) === String(v) ? ' selected' : ''}>${t}</option>`).join('');
  const INTERP = [['pchip', 'Suave (no se pasa de los puntos)'], ['spline', 'Curva (más redondeada)'], ['parabola', 'Parabólica (diseño vial)'], ['linear', 'Lineal (rectas)']];
  if (!e) {
    html += `<label class="vp-p">Un punto cada <select id="cpSp">${opts([[1, '1 m'], [2, '2 m'], [5, '5 m'], [10, '10 m'], [20, '20 m'], [50, '50 m'], [100, '100 m']], ED.cpSpacing)}</select></label>
      <label class="vp-p">Interpolación <select id="cpIn">${opts(INTERP, ED.cpInterp)}</select></label>
      <button class="b wide" id="cpMake">Crear puntos ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±100 m)' : 'en el tramo elegido'}</button>
      <button class="b wide" id="cpAll">Crear puntos en todo el recorrido</button>`;
  } else {
    const k = ED.cpSel != null && e.pts[ED.cpSel] ? ED.cpSel : null, sp = (e.pts[e.pts.length - 1].d - e.pts[0].d) / Math.max(1, e.pts.length - 1);
    html += `<div class="vp-e"><b>Perfil por puntos · ${e.pts.length} puntos (cada ~${sp.toFixed(1)} m)</b> <button class="b sm" id="vpDel">🗑</button></div>
      <label class="vp-p">Interpolación <select id="cpIn">${opts(INTERP, e.interp || 'pchip')}</select></label>
      ${e.interp === 'parabola' ? `<label class="vp-p">Curva vertical <span><input type="number" id="cpVc" value="${e.vc || 30}" step="1" min="2"> m</span></label>` : ''}
      <label class="vp-p">Unión con el camino <span><input type="number" id="cpBl" value="${e.blend != null ? e.blend : 15}" step="1" min="0"> m</span></label>
      <div class="row"><button class="b sm" id="cpAdd">＋ Punto en la selección</button></div>
      <div class="row"><button class="b sm" id="cpRe">Repartir los puntos</button> cada <select id="cpSp" style="width:auto">${opts([[1, '1 m'], [2, '2 m'], [5, '5 m'], [10, '10 m'], [20, '20 m'], [50, '50 m']], ED.cpSpacing)}</select></div>`;
    if (k != null) {
      const pt = e.pts[k], prev = e.pts[k - 1], next = e.pts[k + 1];
      const gi = prev ? (pt.h - prev.h) / (pt.d - prev.d) : null, go = next ? (next.h - pt.h) / (next.d - pt.d) : null;
      html += `<div class="vp-cp"><div class="vp-e"><b>Punto ${k + 1} de ${e.pts.length}</b><span><button class="b sm" id="cpPrev"${k ? '' : ' disabled'}>◀</button> <button class="b sm" id="cpNext"${next ? '' : ' disabled'}>▶</button></span></div>
        <label class="vp-p">Altura <span><input type="number" id="cpH" value="${(pt.h + h0).toFixed(3)}" step="${ED.prec}"${pt.lock ? ' disabled' : ''}> m</span></label>
        <label class="vp-p">Distancia <span><input type="number" id="cpD" value="${pt.d.toFixed(2)}" step="0.5"${pt.lock || !prev || !next ? ' disabled' : ''}> m</span></label>
        <label class="vp-p">Pendiente de entrada <span><input type="number" id="cpGi" value="${pt.gin != null ? +(pt.gin * 100).toFixed(3) : ''}" placeholder="auto" step="0.1"${pt.lock ? ' disabled' : ''}> %</span></label>
        <label class="vp-p">Pendiente de salida <span><input type="number" id="cpGo" value="${pt.gout != null ? +(pt.gout * 100).toFixed(3) : ''}" placeholder="auto" step="0.1"${pt.lock ? ' disabled' : ''}> %</span></label>
        <div class="mut">Recta desde el anterior: ${gi != null ? fmtG(gi) : '—'}<br>Recta hasta el siguiente: ${go != null ? fmtG(go) : '—'}</div>
        <div class="row"><label><input type="checkbox" id="cpLock"${pt.lock ? ' checked' : ''}> Bloqueado</label><button class="b sm" id="cpDelPt"${pt.lock || e.pts.length < 3 ? ' disabled' : ''}>Quitar punto</button></div></div>`;
    } else html += '<div class="mut">Tocá un punto rosa (en 3D o en el perfil) para editarlo con números.</div>';
  }
  html += `<div class="vp-t">Entre los dos extremos del tramo elegido (los extremos no cambian)</div>
    <div class="row"><button class="b sm" data-op="recta">Recta</button><button class="b sm" data-op="suavizar">Suavizar</button><button class="b sm" data-op="cresta">Cresta</button><button class="b sm" data-op="valle">Valle</button><span><input type="number" id="cpAmp" value="1" step="0.1" style="width:60px"> m</span></div>`;
  $('#vpParams').innerHTML = html;
  const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
  on('cpSp', 'onchange', ev => { ED.cpSpacing = +ev.target.value; });
  on('cpMake', 'onclick', () => { edPushUndo(); const ne = edMake('profile'); S.edits.push(ne); ED.active = ne; ED.cpSel = null; editsChanged(); });
  on('cpAll', 'onclick', () => { edPushUndo(); const ne = edProfileFromRoad(0, edR().total, ED.cpSpacing); S.edits.push(ne); ED.active = ne; ED.cpSel = null; editsChanged(); });
  on('cpIn', 'onchange', ev => { ED.cpInterp = ev.target.value; if (e) { edPushUndo(); e.interp = ev.target.value; editsChanged(); } });
  if (!e) return;
  const num = (id, fn) => on(id, 'onchange', ev => { const v = ev.target.value === '' ? null : parseFloat(ev.target.value); edPushUndo(); fn(v); edProfSync(e); editsChanged(); });
  num('cpVc', v => { if (v > 0) e.vc = v; }); num('cpBl', v => { if (v >= 0) e.blend = v; });
  on('vpDel', 'onclick', () => edDelete(e));
  on('cpAdd', 'onclick', () => { const d = (s.d0 + s.d1) / 2; if (d < e.pts[0].d - 0.5 || d > e.pts[e.pts.length - 1].d + 0.5 || e.pts.some(p => Math.abs(p.d - d) < 0.3)) return; edPushUndo(); const h = Core.profileInterp(e.pts, e.interp, e.vc)(d); e.pts.push({ d: +d.toFixed(3), h: +h.toFixed(3) }); edProfSync(e); ED.cpSel = e.pts.findIndex(p => Math.abs(p.d - d) < 0.01); editsChanged(); });
  on('cpRe', 'onclick', () => { edPushUndo(); const f = Core.profileInterp(e.pts, e.interp, e.vc), a = e.pts[0].d, b = e.pts[e.pts.length - 1].d, locked = e.pts.filter(p => p.lock), pts = [];
    for (let d = a; d < b - ED.cpSpacing * 0.3; d += ED.cpSpacing) if (!locked.some(p => Math.abs(p.d - d) < ED.cpSpacing / 2)) pts.push({ d: +d.toFixed(3), h: +f(d).toFixed(3) });
    pts.push({ d: b, h: e.pts[e.pts.length - 1].h }, ...locked.filter(p => p.d < b)); e.pts = pts; edProfSync(e); ED.cpSel = null; editsChanged(); });
  const k = ED.cpSel; if (k == null || !e.pts[k]) return;
  const pt = e.pts[k];
  on('cpPrev', 'onclick', () => { ED.cpSel = k - 1; edFocusCp(e); }); on('cpNext', 'onclick', () => { ED.cpSel = k + 1; edFocusCp(e); });
  num('cpH', v => { if (v != null) pt.h = +(v - h0).toFixed(4); });
  num('cpD', v => { if (v != null && v > e.pts[k - 1].d + 0.2 && v < e.pts[k + 1].d - 0.2) pt.d = v; });
  num('cpGi', v => { if (v == null) delete pt.gin; else pt.gin = v / 100; });
  num('cpGo', v => { if (v == null) delete pt.gout; else pt.gout = v / 100; });
  on('cpLock', 'onchange', ev => { edPushUndo(); if (ev.target.checked) pt.lock = true; else delete pt.lock; edRefresh(); drawProfile(); });
  on('cpDelPt', 'onclick', () => { edPushUndo(); e.pts.splice(k, 1); ED.cpSel = null; edProfSync(e); editsChanged(); });
}
function edFocusCp(e) { const pt = e.pts[ED.cpSel]; S.sel = { d0: pt.d, d1: pt.d }; ED.anchor = pt.d; selInfo(); drawSel(); edRefresh(); drawProfile(); }
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('#vpParams [data-op]'); if (b) edProfOp(b.dataset.op, parseFloat($('#cpAmp').value) || 1); });
// HTML de "Cambios cercanos" (puro, SEG-01): textos del proyecto siempre escapados
function edNearHtml(near, activo, todos) {
  return near.length ? '<div class="vp-t">Cambios cercanos</div>' + near.map(x => { const tr = edTransInfo(x);
    return `<div class="vp-n${x === activo ? ' on' : ''}" data-k="${todos.indexOf(x)}">${editTxt(x)} <span class="mut">· ${escHtml(where(x))}${tr ? ' · ' + escHtml(tr) : ''}</span></div>`; }).join('') : '';
}
function edTransInfo(e) {
  if (e.kind === 'raise') { if (!(e.d1 - e.d0 >= 1)) return `transición ±${(+e.r || 30).toFixed(0)} m`;
    const f0 = e._fa != null ? e._fa : e.f0 != null ? e.f0 : 25, f1 = e._fz != null ? e._fz : e.f1 != null ? e.f1 : 25, p0 = e._pct != null ? e._pct : ((e.h1 != null ? e.h1 : e.h) - e.h) / (e.d1 - e.d0) * 100, p = isFinite(p0) ? p0 : 0;
      return `${Math.abs(p) < 0.05 ? 'tramo horizontal (0 %)' : `pendiente ${p > 0 ? '+' : ''}${p.toFixed(1)} %`} · transiciones ${f0.toFixed(0)} / ${f1.toFixed(0)} m${(e._fa > (e.f0 ?? 25) + 0.5 || e._fz > (e.f1 ?? 25) + 0.5) ? ' (alargadas para que no queden picos)' : ''}`; }
  if (e.kind === 'surface') return `${(Math.max(0, e.d1 - e.d0)).toFixed(0)} m`;
  if (e.kind === 'ruts') return `${(Math.max(0, e.d1 - e.d0)).toFixed(0)} m · ${e.lado ? `una huella de ${Math.round((e.rw ?? 0.23) * 100)} cm` : `huellas de ${Math.round((e.rw ?? 0.23) * 100)} cm a ${(+(e.sep ?? 1.56)).toFixed(2)} m`} · transición ${(+(e.ramp ?? 15)).toFixed(0)} m · irregularidad ${(+(e.irr ?? 0.4)).toFixed(2)}${e.k != null && e.k !== 1 ? ` · intensidad ${(+e.k).toFixed(1)}` : ''}`;
  const sef = e.kind === 'jump' && typeof saltoEf === 'function' ? saltoEf(e) : null;
  if (sef) { const fm = { rampa: 'rampa', meseta: 'meseta', progresiva: 'recepción progresiva' }[e.forma] || e.forma;
    return `${fm}: labio ${(+sef.lip).toFixed(0)}% al final de ${(+sef.len).toFixed(0)} m${sef.top ? ` · meseta ${(+sef.top).toFixed(1)} m` : ''} · recepción ${(+sef.rec).toFixed(0)}% en ${(+sef.land).toFixed(1)} m${e.land != null && sef.land > e.land + 0.05 ? ' (alargada: sin quiebres de más de 7 % cada 2 m)' : ''}`; }
  if (e.kind === 'jump') { const land = e.land != null ? e.land : e.len * 0.3; return `entrada ${(e.h / e.len * 100).toFixed(0)}% en ${e.len.toFixed(0)} m · recepción ${(e.h / land * 100).toFixed(0)}% en ${land.toFixed(1)} m`; }
  if (e.kind === 'bump' || e.kind === 'pothole') return `largo ${(+e.len).toFixed(1)} m`;
  if (e.kind === 'rasante') return e.type === 'ondulacion' ? `${e.n} ondas de ${(+e.wl).toFixed(1)} m` : `aprox. ${(+e.lenIn).toFixed(0)} m (${fmtG(e.h / e.lenIn * 1.5)}) · arriba ${(+(e.top || 0)).toFixed(0)} m · salida ${(+e.lenOut).toFixed(0)} m`;
  if (e.kind === 'profile') return `${e.pts.length} puntos · ${e.interp || 'pchip'}`;
  return '';
}
function edDelete(e) {
  if (!e || !S.edits.includes(e)) return;
  if (e.kind === 'serr' && e.auto) { if (!e.off) { edPushUndo(); e.off = true; editsChanged(); edRefresh(); } return; } // UX M4: eliminar un automático lo saca del camino (borrar la edición lo restauraría: para eso está «Restaurar»)
  edPushUndo(); S.edits.splice(S.edits.indexOf(e), 1); if (ED.active === e) ED.active = null; if (ED.elegido === e) ED.elegido = null; editsChanged();
}

// ---------- perfil de alturas (panel lateral y vista 3D, sincronizados) ----------
function makeProf(cv, opt) {
  const P = { cv, pad: { l: 40, r: 8, t: 10, b: opt.strips ? 36 : 20 }, down: null, hover: null, drag: null, lock: null };
  const geom = () => {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    return { w, h, dpr, pw: w - P.pad.l - P.pad.r, ph: h - P.pad.t - P.pad.b };
  };
  P.win = () => { const r = edR(); return P.lock ? P.lock.win : opt.window ? opt.window(r) : [0, r.total]; };
  P.draw = () => {
    const R = S.result; if (!R || R.mode !== 'route' || !cv.clientWidth) return;
    const r = R.res, G = geom(), ctx = cv.getContext('2d'), p = P.pad, h0 = R.h0, [w0, w1] = P.win();
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); ctx.clearRect(0, 0, G.w, G.h);
    const a = Math.max(0, fixIdx(w0) - 1), b = Math.min(r.n - 1, fixIdx(w1) + 1);
    let mn = Infinity, mx = -Infinity; for (let i = a; i <= b; i++) { mn = Math.min(mn, r.hs[i], r.raw[i]); mx = Math.max(mx, r.hs[i], r.raw[i]); }
    if (P.lock) { mn = P.lock.mn; mx = P.lock.mx; } else { const pad = Math.max(opt.strips ? 5 : 2, (mx - mn) * 0.12); mn -= pad; mx += pad; }
    const X = d => p.l + (d - w0) / (w1 - w0) * G.pw, Y = h => p.t + (1 - (h - mn) / (mx - mn)) * G.ph;
    Object.assign(P, { X, Y, mn, mx, G, w0, w1, inv: x => Math.max(0, Math.min(r.total, w0 + (x - p.l) / G.pw * (w1 - w0))) });
    ctx.save(); ctx.beginPath(); ctx.rect(p.l, 0, G.pw, G.h); ctx.clip();
    ctx.font = '10px Inter, sans-serif'; ctx.fillStyle = '#8b939c'; ctx.strokeStyle = '#262a30'; ctx.lineWidth = 1;
    for (let k = 0; k <= 3; k++) { const y = Y(mn + (mx - mn) * k / 3); ctx.beginPath(); ctx.moveTo(p.l, y); ctx.lineTo(G.w - p.r, y); ctx.stroke(); }
    // terreno original y camino
    ctx.strokeStyle = '#59606a'; ctx.setLineDash([3, 3]); ctx.beginPath();
    for (let i = a; i <= b; i++) { const x = X(r.dist[i]), y = Y(r.raw[i]); i > a ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(X(r.dist[a]), p.t + G.ph); for (let i = a; i <= b; i++) ctx.lineTo(X(r.dist[i]), Y(r.hs[i])); ctx.lineTo(X(r.dist[b]), p.t + G.ph); ctx.closePath();
    ctx.fillStyle = 'rgba(255,210,0,0.10)'; ctx.fill();
    ctx.strokeStyle = '#ffd200'; ctx.lineWidth = 1.6; ctx.beginPath(); for (let i = a; i <= b; i++) { const x = X(r.dist[i]), y = Y(r.hs[i]); i > a ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    // ediciones
    for (const e of S.edits) {
      const [ea, eb] = edExtent(e); if (eb < w0 || ea > w1) continue;
      ctx.fillStyle = e === ED.active ? '#ff7ad9' : 'rgba(255,122,217,0.8)';
      if (e.d !== undefined) { ctx.fillRect(X(e.d) - 0.5, p.t, 1, G.ph); ctx.globalAlpha = e === ED.active ? 0.16 : 0.07; ctx.fillRect(X(ea), p.t, Math.max(1, X(eb) - X(ea)), G.ph); ctx.globalAlpha = 1; }
      else { ctx.globalAlpha = e === ED.active ? 0.2 : 0.1; ctx.fillRect(X(e.d0), p.t, Math.max(2, X(e.d1) - X(e.d0)), G.ph); ctx.globalAlpha = 1; }
    }
    if (S.sel) {
      ctx.fillStyle = 'rgba(0,200,255,0.16)'; ctx.strokeStyle = '#00c8ff';
      const sa = X(S.sel.d0), sb = X(S.sel.d1); ctx.fillRect(sa, p.t, Math.max(2, sb - sa), G.ph); ctx.strokeRect(sa, p.t, Math.max(2, sb - sa), G.ph);
    }
    // manijas (las mismas que en 3D)
    P.handles = [];
    if (edOn() || !opt.dock) for (const g of (ED.gz.length ? ED.gz : edGizmoDefs())) {
      if (g.lat || g.type === 'side' || g.type === 'plane') continue;
      const hy = edAt(g.d).hs, x = X(g.d), y = g.type === 'up' ? Y(hy) : Y(hy) + 0; if (x < p.l - 2 || x > G.w - p.r + 2) continue;
      P.handles.push({ g, x, y });
      ctx.fillStyle = '#' + GZ_COL[g.col].toString(16).padStart(6, '0'); ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.beginPath();
      if (g.type === 'up') ctx.arc(x, y, ED.drag && ED.drag.g === g ? 7 : 5.5, 0, 7); else if (g.type === 'move') { ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y); ctx.closePath(); } else ctx.rect(x - 4.5, y - 4.5, 9, 9);
      ctx.fill(); ctx.stroke();
    }
    if (P.hover != null) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(P.hover), p.t); ctx.lineTo(X(P.hover), p.t + G.ph); ctx.stroke(); }
    ctx.restore();
    // ejes
    ctx.fillStyle = '#8b939c'; ctx.font = '10px Inter, sans-serif';
    for (let k = 1; k <= 3; k++) { const h = mn + (mx - mn) * k / 3; ctx.fillText(Math.round(h + h0) + ' m', 2, Y(h) + 3); }
    const span = w1 - w0, stepKm = span > 20000 ? 5000 : span > 8000 ? 2000 : span > 3000 ? 1000 : span > 1200 ? 500 : span > 500 ? 100 : 50;
    for (let d = Math.ceil(w0 / stepKm) * stepKm; d <= w1; d += stepKm) ctx.fillText(stepKm >= 1000 ? (d / 1000).toFixed(0) + ' km' : (d / 1000).toFixed(stepKm < 100 ? 2 : 1) + ' km', X(d) - 10, G.h - (opt.strips ? 2 : 4));
    if (opt.strips) {
      const sy = p.t + G.ph + 4, gy = sy + 8, grip = R.info.grip;
      for (let i = a; i < b; i++) {
        const x0 = X(r.dist[i]), x1 = Math.max(x0 + 0.6, X(r.dist[i + 1]));
        ctx.fillStyle = SURF[r.SURF[i]].ui; ctx.fillRect(x0, sy, x1 - x0, 6);
        ctx.fillStyle = CLS_COL[grip.CLS[i]]; ctx.fillRect(x0, gy, x1 - x0, 6);
      }
      ctx.fillStyle = '#8b939c'; ctx.fillText('sup.', 4, sy + 6); ctx.fillText('agarre', 2, gy + 6);
    }
    if (opt.dock && P.hover != null) { const hh = x => edAt(x).hs, g = (hh(P.hover + 2) - hh(P.hover - 2)) / 4; ctx.fillStyle = '#fff'; ctx.fillText(`${(P.hover / 1000).toFixed(3)} km · ${(hh(P.hover) + h0).toFixed(2)} m · ${fmtG(g)}`, p.l + 6, p.t + 11); }
  };
  const handleAt = (x, y) => { let best = null; for (const h of P.handles || []) { const d = Math.hypot(h.x - x, h.y - y); if (d < 10 && (!best || d < best.d)) best = { d, h }; } return best && best.h; };
  cv.addEventListener('pointerdown', ev => {
    if (!edR()) return; cv.setPointerCapture(ev.pointerId);
    const h = handleAt(ev.offsetX, ev.offsetY);
    if (h) { // arrastrar una manija desde el perfil: misma edición que en 3D
      if (!ED.gz.length) ED.gz = edGizmoDefs();
      const g = ED.gz.find(q => q.type === h.g.type && Math.abs(q.d - h.g.d) < 0.01 && q.tip === h.g.tip) || h.g; g.pos = edGizmoPos(g);
      if (!edStartDrag(g, 'prof')) return;
      P.drag = { x0: ev.offsetX, y0: ev.offsetY, mpp: (P.mx - P.mn) / P.G.ph, dpp: (P.w1 - P.w0) / P.G.pw };
      P.lock = { mn: P.mn, mx: P.mx, win: [P.w0, P.w1] }; return;
    }
    P.down = P.inv(ev.offsetX); P.shift = ev.shiftKey;
    if (ev.shiftKey && S.sel) { P.down = ED.anchor != null ? ED.anchor : S.sel.d0; }
  });
  cv.addEventListener('pointermove', ev => {
    if (!edR()) return;
    if (P.drag && ED.drag) {
      const g = ED.drag.g, x = g.type === 'up' ? -(ev.offsetY - P.drag.y0) * P.drag.mpp : (ev.offsetX - P.drag.x0) * P.drag.dpp;
      edApplyDrag(x, ev.shiftKey); return;
    }
    const d = P.inv(ev.offsetX); P.hover = d;
    cv.style.cursor = handleAt(ev.offsetX, ev.offsetY) ? 'grab' : 'crosshair';
    if (P.down != null) S.sel = { d0: Math.min(P.down, d), d1: Math.max(P.down, d) };
    if (opt.hoverInfo) opt.hoverInfo(d);
    drawProfile();
  });
  cv.addEventListener('pointerup', ev => {
    if (P.drag) { P.drag = null; P.lock = null; edEndDrag(); drawProfile(); return; }
    if (P.down == null) return;
    const d = P.inv(ev.offsetX), r = edR(), tiny = Math.abs(d - P.down) < (P.w1 - P.w0) / 300;
    if (tiny && !P.shift) edSelect(P.down, false);
    else { const a = Math.min(P.down, d), b = Math.max(P.down, d); ED.anchor = P.down; S.sel = { d0: a, d1: tiny ? a : b }; if (ED.active && !(ED.active.d0 !== undefined && Math.abs(ED.active.d0 - a) < 1.5)) { ED.active = null; ED.elegido = null; } selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits(); }
    P.down = null;
  });
  // doble clic en el perfil con "Puntos de control": agrega un punto ahí
  cv.addEventListener('dblclick', ev => {
    if (ED.tool !== 'profile' || !edR()) return; const e = edTarget(), d = P.inv(ev.offsetX);
    if (!e || d < e.pts[0].d || d > e.pts[e.pts.length - 1].d || e.pts.some(q => Math.abs(q.d - d) < 0.3)) return;
    edPushUndo(); e.pts.push({ d: +d.toFixed(3), h: +Core.profileInterp(e.pts, e.interp, e.vc)(d).toFixed(3) }); edProfSync(e); ED.cpSel = e.pts.findIndex(q => Math.abs(q.d - d) < 0.01); editsChanged();
  });
  cv.addEventListener('pointerleave', () => { P.hover = null; if (opt.leave) opt.leave(); drawProfile(); });
  return P;
}
const PROF = makeProf($('#profile'), {
  strips: true,
  hoverInfo: d => {
    const r = S.result.res, i = fixIdx(d), g = S.result.info.grip;
    $('#hoverInfo').textContent = `${(d / 1000).toFixed(3)} km · ${(r.hs[i] + S.result.h0).toFixed(0)} m · pendiente ${(g.GR[i] * 100).toFixed(1)}% · ancho ${r.W[i].toFixed(1)} m · ${SURF[r.SURF[i]].name} · vel. segura ≈ ${g.V[i].toFixed(0)} km/h`;
    XSEC.hover = d; const ll = S.result.info.ll[i]; if (!PROF.dot) PROF.dot = L.circleMarker(ll, { radius: 6, color: '#fff', fillColor: '#00c8ff', fillOpacity: 1 }).addTo(map); else PROF.dot.setLatLng(ll);
  },
  leave: () => { if (PROF.dot) { map.removeLayer(PROF.dot); PROF.dot = null; } XSEC.hover = null; },
});
const PROF3 = makeProf($('#vprof'), {
  dock: true,
  window: r => {
    if (!S.sel) return [0, r.total];
    const c = (S.sel.d0 + S.sel.d1) / 2, ext = ED.active && ED.active.kind !== 'profile' ? edExtent(ED.active) : [S.sel.d0, S.sel.d1];
    const half = Math.max(edToolVista() === 'profile' ? Math.max(40, ED.cpSpacing * 9) : 120, (Math.max(S.sel.d1, ext[1]) - Math.min(S.sel.d0, ext[0])) / 2 * 1.35 + 40);
    let a = c - half, b = c + half; if (a < 0) { b -= a; a = 0; } if (b > r.total) { a -= b - r.total; b = r.total; } return [Math.max(0, a), b];
  },
});
// ---------- corte transversal: camino diseñado (cuneta, banquina, talud) sobre el terreno medido ----------
const XSEC = {
  hover: null,
  draw() {
    const cv = $('#xsec'); if (!cv || !S.result || S.result.mode !== 'route' || !cv.clientWidth) return;
    const dpr = window.devicePixelRatio || 1, Wc = cv.clientWidth, Hc = cv.clientHeight; if (cv.width !== Wc * dpr) { cv.width = Wc * dpr; cv.height = Hc * dpr; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wc, Hc);
    const d = this.hover != null ? this.hover : S.sel ? (S.sel.d0 + S.sel.d1) / 2 : null, r = S.result.res, info = $('#xsecInfo');
    if (d == null || !r.SP) { if (info) info.textContent = 'Elegí un punto en el perfil para ver el corte.'; return; }
    const i = fixIdx(d), hw = r.W[i] / 2, B = S.base, nx = -r.T[i][1], ny = r.T[i][0], at = s => [r.C[i][0] + nx * s, r.C[i][1] + ny * s];
    const side = (sp, sd) => sp.pts.slice(0, sp.pts.length - 1).map(([x, h]) => [sd * (hw + x), h]); // sin el faldón que va debajo del terreno
    const L = side(r.SP[i][0], 1), Rr = side(r.SP[i][1], -1), road = [...Rr.slice().reverse(), [0, r.hs[i]], ...L];
    const span = Math.max(10, ...road.map(p => Math.abs(p[0]))) + 4, meas = [], fin = [], gnd = typeof obGround === 'function' ? obGround(S.result.ter) : null;
    for (let k = 0; k <= 80; k++) { const s = -span + 2 * span * k / 80, [x, y] = at(s), hm = B.height(x, y), hf = gnd ? gnd(x, y) : null; if (hm != null && isFinite(hm)) meas.push([s, hm]); if (hf != null) fin.push([s, hf]); }
    const all = [...road, ...meas, ...fin].map(p => p[1]), lo = Math.min(...all), hi = Math.max(...all), sx = (Wc - 16) / (2 * span), sy = Math.min(sx * 3, (Hc - 48) / Math.max(0.5, hi - lo)), ex = sy / sx;
    const X = s => Wc / 2 - s * sx, Y = h => (Hc - 6) / 2 - (h - (lo + hi) / 2) * sy; // mirando hacia adelante: la izquierda del camino queda a la izquierda
    const line = (P, col, w, dash) => { if (P.length < 2) return; g.beginPath(); g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = w; P.forEach(([s, h], k) => k ? g.lineTo(X(s), Y(h)) : g.moveTo(X(s), Y(h))); g.stroke(); g.setLineDash([]); };
    g.fillStyle = '#ffffff10'; g.fillRect(X(hw), 0, X(-hw) - X(hw), Hc);
    line(fin, '#7a8a6a', 1.5, [4, 3]); line(meas, '#4cc3ff', 1.5); line(road, '#ffb020', 2.2);
    g.fillStyle = '#ffb020'; for (const [s, h] of road) { g.beginPath(); g.arc(X(s), Y(h), 2.2, 0, 6.3); g.fill(); }
    g.font = '11px system-ui'; g.fillStyle = '#cbd5e1'; g.fillText('izq.', 4, 12); g.fillText('der.', Wc - 24, 12);
    g.fillStyle = '#4cc3ff'; g.fillText('— terreno medido', 4, Hc - 5); g.fillStyle = '#ffb020'; g.fillText('— camino', 100, Hc - 5); g.fillStyle = '#7a8a6a'; g.fillText('- - terreno final', 152, Hc - 5);
    g.fillStyle = '#94a3b8'; g.textAlign = 'center'; g.fillText(`escala vertical ×${ex.toFixed(1)}`, Wc / 2, 12); g.textAlign = 'left';
    const dep = (sp) => sp.Dd > 0.12 ? Math.max(0, sp.pts[0][1] - Math.min(...sp.pts.slice(0, -2).map(p => p[1]))) : 0;
    const tal = (sp) => { const q = sp.pts, a = q[q.length - (sp.Dd > 0.12 ? 5 : 6)], b = q[q.length - 3], dh = b[1] - a[1]; return Math.abs(dh) < 0.05 ? 'plano' : `${(Math.abs(b[0] - a[0]) / Math.abs(dh)).toFixed(1)}:1 ${dh > 0 ? 'corte' : 'terraplén'}`; };
    const [la, lo2] = B.P.inv(r.C[i][0], r.C[i][1]), src = DEM.sourceAt ? DEM.sourceAt(la, lo2) : 'modelo de elevación';
    const ed = S.edits.filter(e => (e.kind === 'section' || e.kind === 'width' || e.kind === 'bank') && d >= e.d0 - 6 && d <= e.d1 + 6).map(e => e.kind);
    if (info) info.innerHTML = `<b>${(d / 1000).toFixed(3)} km</b> · ancho ${r.W[i].toFixed(1)} m · pendiente transversal ${(r.SL[i] * 100).toFixed(1)} %` +
      ` · cuneta izq. ${dep(r.SP[i][0]) ? dep(r.SP[i][0]).toFixed(2) + ' m' : 'no'} / der. ${dep(r.SP[i][1]) ? dep(r.SP[i][1]).toFixed(2) + ' m' : 'no'} · talud izq. ${tal(r.SP[i][0])} / der. ${tal(r.SP[i][1])}` +
      `<br>Terreno: <b>medido</b> (${src}). Camino, cuneta y talud: <b>${ed.length ? 'editados a mano' : 'estimados'}</b>${ed.length ? '' : ' (el modelo de elevación no mide bordes ni cunetas)'}.`;
  },
};
function drawProfile() { PROF.draw(); if ($('#viewer').style.display !== 'none' && ED.panelOn) PROF3.draw(); if (typeof profileStats === 'function') profileStats(); try { XSEC.draw(); } catch (e) { console.error(e); } }
window.addEventListener('resize', () => drawProfile());

// ---------- eventos de la vista 3D ----------
ED.panelOn = true;
$('#editCurves').onclick = () => { ED.panelOn = !ED.panelOn; edRefresh(); edBuildSelMesh(); drawProfile(); };
// UX M9: cuáles se ven depende de lo que se toca (src/editor_m9.js); «Todas las herramientas» las muestra todas, también en modo simple.
$('#vpTools').innerHTML = ED_TOOLS.map(([k, name, tip]) => `<button type="button" class="b" data-tool="${k}" title="${tip}">${name}</button>`).join('');
$('#vpTools').querySelectorAll('button').forEach(b => b.onclick = () => {
  const t = b.dataset.tool; ED.tool = t; if (typeof pincelSalir === 'function') { pincelSalir(); PT.msg = ''; PT.km = null; } /* UX M3 */ if (ED.active && ED.active.kind !== ED_KIND[t]) ED.active = null; if (ED.elegido && ED.elegido.kind !== ED_KIND[t]) ED.elegido = null;
  // M1 (D4): apretar Salto, Lomada, Depresión, Guardaganado o Rasante YA NO crea nada (antes, con un punto elegido, agregaba uno ahí):
  // la herramienta queda «armada» y el panel ofrece «Crear … acá» (un clic deliberado). ED.armado guarda el tipo para la interfaz nueva.
  ED.armado = ['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(t) ? ED_KIND[t] : null;
  edRefresh(); drawProfile(); obRings(null);
});
$('#dragR').onchange = () => edRefresh();
function edHookViewer() {
  const el = PV.renderer && PV.renderer.domElement; if (!el || el.__ed) return; el.__ed = true;
  const c = PV.controls;
  // navegación: izquierdo = elegir (no mueve la cámara), derecho = girar la cámara, rueda apretada = desplazar,
  // rueda = acercar/alejar hacia el cursor, WASD = moverse, Q/E = bajar/subir, Shift = más rápido. Todo con inercia suave.
  c.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  c.screenSpacePanning = false; c.enableZoom = false; c.maxPolarAngle = Math.PI * 0.495; c.panSpeed = 0.6; c.rotateSpeed = 0.32;
  c.enableDamping = true; c.dampingFactor = 0.12; c.enableKeys = false;
  c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  PV.onFrame = edFrame;
  let down = null;
  el.addEventListener('pointerdown', ev => {
    down = { x: ev.clientX, y: ev.clientY, b: ev.button };
    if (ev.button === 2 || ev.button === 1) { camRepivot(); ED.zoom = null; }
    if (ev.button !== 0 || !edOn()) return;
    if (ED.tool === 'terreno' && !(edElegido() && edPickGizmo(ev))) { if (pincelAbajo(ev)) { PV.controls.enabled = false; el.setPointerCapture(ev.pointerId); ev.stopImmediatePropagation(); ev.preventDefault(); } return; } // UX M3
    if (ED.tool === 'place' && !(edElegido() && edPickGizmo(ev))) {   // objetos: pintar árboles o arrastrar el objeto elegido (M1: salvo la manija de un elemento elegido)
      if (OB.onDown(ev)) { PV.controls.enabled = false; el.setPointerCapture(ev.pointerId); ev.stopImmediatePropagation(); ev.preventDefault(); }
      return;
    }
    const g = edPickGizmo(ev); if (!g) return;
    if (!edStartDrag(g, '3d')) return;
    PV.controls.enabled = false; el.setPointerCapture(ev.pointerId); el.style.cursor = 'grabbing';
    ev.stopImmediatePropagation(); ev.preventDefault();
  }, true);
  el.addEventListener('pointermove', ev => {
    if (ED.drag && ED.drag.src === '3d') { edApplyDrag(edDragDelta(ev), ev.shiftKey); return; }
    if (typeof PT !== 'undefined' && PT.trazo) { pincelMueve(ev); return; } // UX M3
    if (edOn() && !ev.buttons && typeof pincelOn === 'function' && pincelOn()) { pincelSobre(ev); return; }
    if (OB.active()) { OB.onMove(ev); return; }
    if (edOn() && ED.tool === 'place' && !ev.buttons) { OB.hover(ev); return; }
    if (!edOn() || ev.buttons) return;
    const g = edPickGizmo(ev); if (g !== ED.hover) { ED.hover = g; el.style.cursor = g ? 'grab' : ''; edHint(g ? g.tip : ''); if (PV.invalidate) PV.invalidate(2); }
  });
  el.addEventListener('pointerup', ev => {
    if (ED.drag && ED.drag.src === '3d') { edEndDrag(); el.style.cursor = ''; edHint(''); return; }
    if (typeof PT !== 'undefined' && PT.trazo) { pincelMueve(ev); pincelArriba(); PV.controls.enabled = true; down = null; return; } // UX M3
    if (edOn() && ED.tool === 'terreno' && !edElegido()) { down = null; return; }
    if (OB.active()) { OB.onUp(ev, false); PV.controls.enabled = true; down = null; return; }
    const TOL = ev.pointerType === 'touch' ? 12 : 5, isClick = down && down.b === 0 && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < TOL;
    if (isClick && edOn() && !PV.drive && typeof EDM9 !== 'undefined' && EDM9.tocar(ev)) { down = null; return; } // UX M9: lo que se toca decide las herramientas
    if (isClick && edOn() && ED.tool === 'place' && !PV.drive) { OB.onUp(ev, true); down = null; return; }
    // clic sin arrastrar sobre el camino = elegir
    if (isClick && edOn() && edR() && !PV.drive) { // UX M9: con el editor cerrado se mira, no se elige
      const q = edPickRoad(ev); if (q) edSelect(q.d, ev.shiftKey, q.lat);
    }
    down = null;
  });
  el.addEventListener('pointercancel', () => { if (typeof ARB !== 'undefined' && ARB.mov) { arbMovCancelar(); PV.controls.enabled = true; down = null; } /* UX M5 */ if (typeof PT !== 'undefined' && PT.trazo) { pincelCancelar(); PV.controls.enabled = true; down = null; } }); // UX M3: un trazo cortado por el sistema no deja nada
  el.addEventListener('contextmenu', ev => ev.preventDefault());
  el.addEventListener('wheel', ev => {
    ev.preventDefault(); if (PV.drive) return;
    const notch = -Math.max(-3, Math.min(3, (ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY) / 100)); // rueda hacia adelante = acercar
    const cam = PV.camera, dist = cam.position.distanceTo(c.target), rc = edRay(ev);
    let hit = notch > 0 ? camGroundHit(rc, Math.max(300, dist * 4)) : null; // acercar: hacia el cursor · alejar: desde el centro de la vista
    if (hit && hit.distanceTo(cam.position) < 1.5) hit = null;
    if (!hit && notch > 0) hit = rc.ray.at(Math.max(5, dist), new THREE.Vector3()); // cielo: hacia donde apunta el cursor, a la distancia actual
    if (!hit) { camRepivot(); hit = c.target.clone(); }
    ED.zoom = { anchor: hit, left: (ED.zoom && Math.sign(ED.zoom.left) === Math.sign(notch) ? ED.zoom.left : 0) + notch };
  }, { passive: false });
  el.addEventListener('dblclick', ev => {
    const rc = edRay(ev), list = [...PV.byMesh.entries()].filter(([m]) => m.route || m.terrain).map(([, mesh]) => mesh), h = rc.intersectObjects(list, false)[0];
    if (!h) return;
    const to = h.point, off = PV.camera.position.clone().sub(c.target), L = off.length(); off.multiplyScalar(Math.min(1, 60 / L));
    const t0 = c.target.clone(), c0 = PV.camera.position.clone(), c1 = to.clone().add(off), T0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - T0) / 350), s = k * k * (3 - 2 * k); c.target.lerpVectors(t0, to, s); PV.camera.position.lerpVectors(c0, c1, s); if (k < 1) requestAnimationFrame(step); };
    step();
  });
  const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA'); };
  window.addEventListener('keydown', ev => {
    if ($('#viewer').style.display === 'none' || typing()) return;
    const k = ev.key.toLowerCase();
    if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); edUndo(ev.shiftKey); return; }
    if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); edUndo(true); return; }
    if ((ev.ctrlKey || ev.metaKey) && k === 'enter' && ED.session) { ev.preventDefault(); edConfirm(); return; }
    if ((k === 'delete' || k === 'backspace') && ED.tool === 'place' && OB.sel) { ev.preventDefault(); OB.del(); return; }
    if ((k === 'delete' || k === 'backspace') && ED.tool === 'place' && typeof ARB !== 'undefined' && ARB.sel) { ev.preventDefault(); const q = arbSel(); if (q && !q.quitado && !ARB.mov) arbQuitar(q); return; } // UX M5
    if (k === 'escape' && typeof ARB !== 'undefined' && ARB.mov) { arbMovCancelar(); PV.controls.enabled = true; obPanel(); return; }
    if (k === 'escape' && ED.tool === 'place' && typeof ARB !== 'undefined' && ARB.sel) { arbElegir(null); obRings(); edPanel(); return; }
    if ((k === 'delete' || k === 'backspace') && ED.active) { ev.preventDefault(); edDelete(ED.active); return; }
    if (k === 'escape' && ED.tool === 'terreno' && pincelCancelar()) { PT.msg = ''; PV.controls.enabled = true; pincelPanel(); return; } // UX M3
    if (k === 'escape' && ED.tool === 'place' && OB.sel) { OB.sel = null; obRings(); obPanel(); return; }
    if (k === 'escape' && typeof EDM9 !== 'undefined' && EDM9.soltar(true)) return; // UX M9: primero suelta la herramienta
    if (k === 'escape') { S.sel = null; ED.active = null; ED.elegido = null; selInfo(); drawSel(); drawProfile(); edRefresh(); edBuildSelMesh(); return; }
    if ((k === 'h' || k === '?') && !ev.ctrlKey) { camHelp(); return; }
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && !ev.ctrlKey && !ev.metaKey) { ED.keys.add(k); if (k.startsWith('arrow')) ev.preventDefault(); }
  });
  window.addEventListener('keyup', ev => { const k = ev.key.toLowerCase(); ED.keys.delete(k); if (k === 'shift') ED.keys.delete('shift'); });
  window.addEventListener('blur', () => ED.keys.clear());
}

// ---------- barra de cambios pendientes (OK / Cancelar / deshacer / rehacer / historial) ----------
(function edBarInit() {
  if (!$('#edBar')) return;
  $('#edUndoB').onclick = () => edUndo(false); $('#edRedoB').onclick = () => edUndo(true);
  $('#edOk').onclick = edConfirm; $('#edCancel').onclick = () => { if (!edPending() || confirm('¿Descartar todos los cambios sin confirmar?')) edCancel(); };
  if ($('#edBar2')) { $('#edUndo2').onclick = $('#edUndoB').onclick; $('#edRedo2').onclick = $('#edRedoB').onclick; $('#edOk2').onclick = $('#edOk').onclick; $('#edCancel2').onclick = $('#edCancel').onclick; }
  $('#edHistB').onclick = () => { const h = $('#edHist'); h.style.display = h.style.display === 'none' ? '' : 'none'; edBar(); };
  window.addEventListener('beforeunload', ev => { if (edPending()) { ev.preventDefault(); ev.returnValue = ''; } });
  edBar();
})();

// ---------- ayuda de controles y paneles plegables de la vista 3D ----------
function camHelp(show) { const h = $('#vhelp'); if (!h) return; const on = show != null ? show : h.style.display === 'none'; h.style.display = on ? '' : 'none'; const b = $('#helpBtn'); if (b) b.classList.toggle('on', on); }
(function viewUI() {
  const st = (() => { try { return JSON.parse(localStorage.getItem('gp_view') || '{}'); } catch (e) { return {}; } })();
  const save = () => { try { localStorage.setItem('gp_view', JSON.stringify(st)); } catch (e) { } };
  const tog = (btn, key, apply, def) => { const b = $(btn); if (!b) return; const set = v => { st[key] = v; b.classList.toggle('on', v); apply(v); save(); };
    b.onclick = () => set(!(st[key] ?? def)); set(st[key] ?? def); };
  tog('#mapBtn', 'map', v => $('#vnavbox').classList.toggle('hid', !v), true);
  const chica = typeof matchMedia === 'function' && matchMedia('(max-width:900px)').matches; // UX M9: en pantalla chica el perfil tapa la pista: arranca oculto y no pisa lo elegido en la compu
  tog('#profBtn', chica ? 'profChica' : 'prof', v => { $('#viewer').classList.toggle('noprof', !v); if (v) setTimeout(drawProfile, 0); }, !chica);
  const pm = $('#vpMin'); if (pm) { const set = v => { st.pmin = v; $('#vpanel').classList.toggle('min', v); pm.textContent = v ? '▸' : '▾'; pm.title = v ? 'Mostrar el panel' : 'Achicar el panel'; save(); }; pm.onclick = () => set(!st.pmin); set(!!st.pmin); }
  const dd = $('#vpDataBox'); if (dd) { dd.open = !!st.data; dd.addEventListener('toggle', () => { st.data = dd.open; save(); }); }
  if ($('#helpBtn')) $('#helpBtn').onclick = () => camHelp();
  if ($('#vhelpX')) $('#vhelpX').onclick = () => camHelp(false);
  if (!st.helpSeen) { st.helpSeen = 1; save(); const o = new MutationObserver(() => { if ($('#viewer').style.display !== 'none') { camHelp(true); setTimeout(() => camHelp(false), 9000); o.disconnect(); } }); o.observe($('#viewer'), { attributes: true, attributeFilter: ['style'] }); }
  // vistas rápidas
  const view = (dist, h) => { const c = PV.controls, cam = PV.camera; if (!c) return; camRepivot(); const off = cam.position.clone().sub(c.target); off.y = 0; if (off.lengthSq() < 1e-6) off.set(0, 0, 1); off.normalize().multiplyScalar(dist); off.y = h;
    const c0 = cam.position.clone(), c1 = c.target.clone().add(off), T0 = performance.now(); const step = () => { const k = Math.min(1, (performance.now() - T0) / 600), s2 = k * k * (3 - 2 * k); cam.position.lerpVectors(c0, c1, s2); if (k < 1) requestAnimationFrame(step); }; step(); };
  if ($('#navTop')) $('#navTop').onclick = () => view(10, 180);
  if ($('#navLow')) $('#navLow').onclick = () => view(16, 3.5);
})();

// el mapa chico va siempre debajo de la barra de arriba (aunque la barra ocupe dos renglones)
(function vtopWatch() { const t = $('#vtop'), nb = $('#vnavbox'); if (!t || !nb || !window.ResizeObserver) return; new ResizeObserver(() => { nb.style.top = (t.offsetTop + t.offsetHeight + 8) + 'px'; }).observe(t); })();

// ===== M3-HUE (15/12/2026): editor de huellones (automáticos y a mano), en el visor 3D y en el panel «Huellones» =====
// Estado y cuentas en src/huellones.js (HUE). Los automáticos no se copian a S.edits: se ajustan por id en S.huellones.ovr.
// Todo pasa por el historial del editor (edPushUndo: deshacer, OK / Cancelar) y se aplica en vivo con editsChanged().
function hueTotal() { return (S.arq === 2 && typeof RUTS !== 'undefined' && RUTS.totalArq2 > 0 ? RUTS.totalArq2 : 0) /* M8-C5: el mismo largo que usa RUTS.at */ || S.lastTotal || (S.result && S.result.res && S.result.res.total) || 0; }
// zonas automáticas SIN ajustes (para la lista) y efectivas (para saber qué tramos cambiaron)
function hueZonasAuto() { const tot = hueTotal(), az = typeof RUTS !== 'undefined' && tot ? RUTS.zones(tot) : [];
  const P = typeof PHOTOMAT !== 'undefined' ? PHOTOMAT : null, prof = P && P.st && P.st.p ? (P.st.p.rutDepth ?? 0.1) : 0.1;
  const ab = P && P.zones ? P.zones.map(z => ({ id: HUE.idAB(z), a: z.a, b: z.b, D: prof, rw: 0.23, sep: 1.56, hand: !!z.hand })) : [];
  return { az, ab }; }
function hueTramos() { const H = HUE.efectivo(S.huellones), Z = hueZonasAuto(), out = [];
  for (const z0 of Z.az) { const z = HUE.aplicarOvr(z0, H ? H.ovr[z0.id] : null); if (z) out.push([+z.a.toFixed(2), +z.b.toFixed(2), z.D, z.rw, z.sep, ...(z.lado ? [z.lado, z.lat ?? null] : [])]); }
  const ZA = typeof PHOTOMAT !== 'undefined' && PHOTOMAT.zonasEf ? PHOTOMAT.zonasEf() || [] : []; for (const z of ZA) out.push([z.a, z.b, z.o ? z.o.D ?? null : null, z.o ? z.o.k ?? null : null, z.o ? z.o.sep ?? null : null, ...(z.o && z.o.lado ? [z.o.lado, z.o.lat ?? null, z.o.rw ?? null] : [])]);
  return out; }
// firma de todo lo que cambia la geometría de los huellones: r = tramos (a mano y automáticos), b = barro
function edRutSig(E) { const H = HUE.efectivo(S.huellones);
  return JSON.stringify({ r: [...(E || []).filter(e => e.kind === 'ruts').map(e => [e.d0, e.d1, e.D, e.rw, e.sep, e.irr, e.ramp, e.k, ...(e.lado ? [e.lado, e.lat ?? null] : [])]), ...hueTramos()], b: H ? [H.auto, H.barro] : null, ...(H && typeof RUTS !== 'undefined' && RUTS.latAutos && Object.values(H.ovr).some(q => q.lado) ? { l: RUTS.latAutos(H) } : {}) /* UX M2 */ }); }
// tramos que cambiaron entre dos firmas (para repintar solo ahí)
function edRutDif(a, b) { const A = (JSON.parse(a || '{}').r) || [], B = (JSON.parse(b || '{}').r) || [], sA = new Set(A.map(q => JSON.stringify(q))), sB = new Set(B.map(q => JSON.stringify(q)));
  return [...A.filter(q => !sB.has(JSON.stringify(q))), ...B.filter(q => !sA.has(JSON.stringify(q)))]; }
const hueKm = m => (m / 1000).toFixed(2).replace('.', ',');
const hueNum = (x, n = 2) => (+x).toFixed(n).replace('.', ',');
// cambio del estado de huellones: con pista generada pasa por el historial del editor y se rehace en vivo; sin pista, solo se guarda
function hueSet(nuevo, msg) { const gen = !!(S.result && S.result.mode === 'route'); if (gen) edPushUndo(); S.huellones = nuevo; if (msg) log(msg); if (gen) editsChanged(); huePanel(); if (gen && typeof edPanel === 'function') edPanel(); }
function hueEdits(fn, msg) { const gen = !!(S.result && S.result.mode === 'route'); if (gen) edPushUndo(); fn(); if (msg) log(msg); if (gen) editsChanged(); else renderEdits(); huePanel(); }
// fila (automática o a mano) que cubre d
function hueFilaEn(d) { const Z = hueZonasAuto(), L = HUE.lista(Z.az, Z.ab, S.edits, HUE.efectivo(S.huellones)).filas; let f = null;
  for (const r of L) { if (r.tipo === 'barro') continue; const a = r.off ? r.base.d0 : r.d0, b = r.off ? r.base.d1 : r.d1; if (d >= a && d <= b && (!f || r.tipo === 'manual')) f = r; } return f; }
const HUE_CAMPOS = [['D', 'Profundidad', 'm', 0.01], ['rw', 'Ancho de cada huella', 'm', 0.01], ['sep', 'Separación (centro a centro)', 'm', 0.02], ['k', 'Intensidad (× profundidad)', '', 0.1], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]];
function hueCamposHtml(f, attr) { const R = { ...HUE.RANGO, lat: [0, 12] }; return (f.lado ? HUE_CAMPOS.map(q => q[0] === 'sep' ? ['lat', 'Centro de la huella, desde el medio del camino', 'm', 0.05] : q) : HUE_CAMPOS).map(([k, n, u, st]) => { const r = R[k], v = k === 'lat' ? (f.lat != null ? Math.abs(f.lat) : (f.sep ?? 1.56) / 2) : f[k] != null ? f[k] : k === 'k' ? 1 : 0;
  return `<label class="vp-p">${n} <span><input type="number" ${attr}="${k}" value="${+(+v).toFixed(3)}" step="${st}"${r ? ` min="${r[0]}" max="${r[1]}"` : ' min="0"'}> ${u}</span></label>`; }).join(''); }
// visor 3D (herramienta «Huellones», sin un huellón a mano elegido): el automático que hay en el punto, para quitarlo o ajustarlo
function hueVpHtml(d) { const f = hueFilaEn(d); if (!f || f.tipo === 'manual') return '';
  const nom = f.tipo === 'ab' ? 'Huellón automático (Aguas Blancas)' : 'Huellón automático';
  if (f.off) return `<div class="vp-e"><b>${nom} quitado</b> (km ${hueKm(f.base.d0)}–${hueKm(f.base.d1)}) <button class="b sm" data-hvp="reponer">Volver a poner</button></div>`;
  return `<div class="vp-e"><b>${nom}${f.mod ? ' · modificado' : ''}</b> km ${hueKm(f.d0)}–${hueKm(f.d1)} <button class="b sm" data-hvp="quitar" title="Quitar este huellón automático (se puede volver a poner)">🗑 Quitar</button>${f.mod ? ' <button class="b sm" data-hvp="reponer" title="Volver a los valores automáticos">↺ automático</button>' : ''}</div>`
    + `<div class="mut">Cambiá los valores: se guardan como ajuste de este huellón automático (no se copia a mano).</div>` + edLadoHtml(f.lado, 'data-hvl') + hueCamposHtml(f, 'data-hvk') + (f.lado ? '' : '<button class="b wide" data-hvs="1" title="Lo reemplaza por dos huellones a mano, uno de cada lado, para editar cada uno sin tocar el otro">Separar izquierda y derecha</button>'); }
function hueVpWire(root) { if (!root) return; const s = S.sel; if (!s) return; const f = hueFilaEn((s.d0 + s.d1) / 2); if (!f || f.tipo === 'manual') return;
  root.querySelectorAll('[data-hvp]').forEach(b => b.onclick = () => b.dataset.hvp === 'quitar' ? hueSet(HUE.quitar(S.huellones, f.id), `Huellón automático km ${hueKm(f.d0)}–${hueKm(f.d1)} quitado.`) : hueSet(HUE.reponer(S.huellones, f.id), 'Huellón automático restablecido.'));
  root.querySelectorAll('[data-hvl]').forEach(b => b.onclick = () => { const l = b.dataset.hvl || null; if ((f.lado || null) !== l) hueSet(HUE.ponerLado(S.huellones, f.id, l), `Huellón automático km ${hueKm(f.d0)}–${hueKm(f.d1)}: ${l ? 'solo a la ' + LATERAL.NOMBRE[l] : 'a los dos lados'}.`); }); // UX M2
  root.querySelectorAll('[data-hvs]').forEach(b => b.onclick = () => { const base = { kind: 'ruts', d0: f.d0, d1: f.d1, D: f.D, rw: f.rw, sep: f.sep, irr: 0.5, ramp: Math.min((f.d1 - f.d0) / 3, 18) }; // f.D ya trae la intensidad
    edPushUndo(); S.huellones = HUE.quitar(S.huellones, f.id); S.edits.push({ ...base, lado: 'L' }, { ...base, lado: 'R' }); edElegir(S.edits[S.edits.length - 2]); editsChanged(); huePanel(); edRefresh(); edPanel(); });
  root.querySelectorAll('input[data-hvk]').forEach(inp => inp.onchange = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; hueSet(HUE.ajustar(S.huellones, f.id, { [inp.dataset.hvk]: v }, f.base)); }); }
// llevar la vista (mapa, perfil y 3D) al tramo y elegir la herramienta Huellones
function hueVer(d0, d1, e) { if (!edR()) return log('Generá la pista para ver los huellones.', 'err'); ED.tool = 'ruts'; edElegir(e || null); /* M1 */ S.sel = { d0, d1 }; ED.anchor = d0;
  selInfo(); drawSel(); drawProfile(); edRefresh(); if ($('#viewer') && $('#viewer').style.display !== 'none') edFly((d0 + d1) / 2); }
// panel «Huellones» de la barra lateral (también en modo simple)
function huePanel() {
  const el = typeof document !== 'undefined' ? document.getElementById('huePanel') : null; if (!el || typeof HUE === 'undefined') return;
  if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'number') { el.dataset.pend = '1'; return; } // no cortar lo que se está escribiendo
  el.dataset.pend = '';
  const H = S.huellones ? HUE.normalizar(S.huellones) : HUE.porDefecto(), gen = !!(S.result && S.result.mode === 'route'), tot = hueTotal(), Z = hueZonasAuto(), LS = HUE.lista(Z.az, Z.ab, S.edits, H), abierto = el._abierto || null;
  const fila = r => { const key = r.tipo === 'manual' || r.tipo === 'barro' ? r.tipo + ':' + r.idx : r.id, tipo = { auto: 'Automático', ab: 'Automático (Aguas Blancas)', manual: 'A mano', barro: 'Barro (sector)' }[r.tipo];
    const txt = r.tipo === 'barro' ? `intensidad ${hueNum(r.k, 1)}` : r.off ? 'quitado' : `${Math.round(HUE.Dk(r.D, r.k) * 100)} cm · huellas de ${Math.round(r.rw * 100)} cm a ${hueNum(r.sep)} m${r.lado ? ` · solo ${LATERAL.NOMBRE[r.lado]}` : ''}${r.k !== 1 ? ` · intensidad ${hueNum(r.k, 1)}` : ''}`;
    const a = r.off ? r.base.d0 : r.d0, b = r.off ? r.base.d1 : r.d1;
    let h = `<div class="edit${r.off ? ' mut' : ''}" style="display:block"><span>km ${hueKm(a)}–${hueKm(b)} · <b>${tipo}</b>${r.mod ? ' · modificado' : ''} · ${txt}</span><div class="row" style="gap:4px;margin-top:2px">`;
    h += `<button type="button" class="b sm" data-hv="${escHtml(key)}">Ver</button>`;
    if (!r.off) h += `<button type="button" class="b sm" data-he="${escHtml(key)}">${abierto === key ? 'Cerrar' : 'Editar'}</button>`;
    if (r.tipo === 'auto' || r.tipo === 'ab') { h += r.off ? `<button type="button" class="b sm" data-hr="${escHtml(key)}">Volver a poner</button>` : `<button type="button" class="b sm" data-hq="${escHtml(key)}" title="Quitar este huellón automático (se puede volver a poner)">Quitar</button>`;
      if (r.mod) h += `<button type="button" class="b sm" data-hr="${escHtml(key)}" title="Volver a los valores automáticos">↺ automático</button>`; }
    else h += `<button type="button" class="b sm" data-hx="${escHtml(key)}">Eliminar</button>`;
    h += '</div>';
    if (abierto === key && !r.off) h += `<div data-hform="${escHtml(key)}">${r.tipo === 'barro' ? `<label class="vp-p">Intensidad (0–1,5) <span><input type="number" data-hk="k" value="${r.k}" step="0.1" min="0" max="1.5"></span></label><label class="vp-p">Desde <span><input type="number" data-hk="d0" value="${+r.d0.toFixed(1)}" step="1" min="0"> m</span></label><label class="vp-p">Hasta <span><input type="number" data-hk="d1" value="${+r.d1.toFixed(1)}" step="1" min="0"> m</span></label>` : hueCamposHtml(r, 'data-hk')}</div>`;
    return h + '</div>'; };
  const num = (attr, k, v, st, mn, mx, w = 60) => `<input type="number" ${attr}="${k}" value="${v}" step="${st}" min="${mn}" max="${mx}" style="width:${w}px">`;
  let h = `<label class="f" title="Tramos con dos surcos hundidos que se arman solos según la variante (y las zonas húmedas de Aguas Blancas). Destildado: no se genera ninguno automático; los hechos a mano se mantienen.">Huellones automáticos <span><input type="checkbox" data-hg="auto"${H.auto ? ' checked' : ''}></span></label>`;
  h += `<label class="f" title="Profundidad de los huellones del barro (las rodadas hondas sobre el piso Barro). 1 = como siempre; 0 = sin huellones en el barro; hasta 1,5 = más marcados a la vista (en la física nunca más hondos que con 1). Ya no dependen de «Roderas».">Huellones del barro: intensidad ${num('data-hg', 'bk', H.barro.k, 0.1, 0, 1.5)}</label>`;
  h += `<details class="f"><summary>Valores para los huellones nuevos</summary>${[['D', 'Profundidad (m)', 0.01], ['rw', 'Ancho de cada huella (m)', 0.01], ['sep', 'Separación (m)', 0.02], ['k', 'Intensidad', 0.1]].map(([k, n, st]) => `<label class="f">${n} ${num('data-hd', k, H.defs[k], st, HUE.RANGO[k][0], HUE.RANGO[k][1])}</label>`).join('')}</details>`;
  h += `<div class="f" style="display:block">Sector: km ${num('data-hs', 'a', el._sa ?? '', 0.05, 0, 1e4, 56)} a ${num('data-hs', 'b', el._sb ?? '', 0.05, 0, 1e4, 56)}<div class="row" style="gap:4px;margin-top:3px"><button type="button" class="b sm" data-hc="manual" title="Dos surcos tallados en el camino con los «Valores para los nuevos»">Crear huellones</button><button type="button" class="b sm" data-hc="barro" title="Cambia la intensidad de los huellones del barro solo en ese sector (no reemplaza el aspecto del barro)">Barro en el sector: intensidad</button>${num('data-hs', 'k', el._sk ?? 0.5, 0.1, 0, 1.5, 48)}</div></div>`;
  if (!gen) h += '<div class="mut">La lista de huellones aparece después de generar la pista. Lo que cambies acá se guarda en el proyecto.</div>';
  else { h += LS.filas.length ? `<div class="mut" style="margin:4px 0 2px">${LS.filas.length} huellón(es) en ${hueKm(tot)} km:</div>` + LS.filas.map(fila).join('') : '<div class="mut">No hay huellones en esta pista.</div>';
    if (LS.huerfanos.length) h += `<div class="mut" style="margin-top:4px">${LS.huerfanos.length} ajuste(s) eran para huellones automáticos que ya no existen (cambió el recorrido o la variante): no se aplican. <button type="button" class="b sm" data-hh="1">Borrarlos</button></div>`;
    if (ED.session && edPending()) h += `<div class="row" style="gap:4px;margin-top:4px"><span class="mut" style="flex:1">Cambios sin confirmar</span><button type="button" class="b sm" data-hok="1">OK</button><button type="button" class="b sm" data-hok="0">Cancelar</button></div>`; }
  h += `<div class="row" style="gap:4px;margin-top:6px"><button type="button" class="b sm" data-hreset="1" title="Vuelve a generar los huellones automáticos como siempre (prendidos, sin quitados ni ajustes, barro 1). No toca los hechos a mano. Se puede deshacer.">Restablecer huellones automáticos</button><button type="button" class="b sm" data-hborrar="1">Borrar los hechos a mano</button></div>`;
  el.innerHTML = h;
  const busca = key => LS.filas.find(r => (r.tipo === 'manual' || r.tipo === 'barro' ? r.tipo + ':' + r.idx : r.id) === key);
  el.querySelector('[data-hg="auto"]').onchange = ev => hueSet({ ...H, auto: ev.target.checked }, ev.target.checked ? 'Huellones automáticos prendidos.' : 'Huellones automáticos apagados (los hechos a mano se mantienen).');
  el.querySelector('[data-hg="bk"]').onchange = ev => { const v = parseFloat(ev.target.value); if (isFinite(v)) hueSet(HUE.normalizar({ ...H, barro: { ...H.barro, k: v } })); };
  el.querySelectorAll('[data-hd]').forEach(inp => inp.onchange = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; S.huellones = HUE.normalizar({ ...H, defs: { ...H.defs, [inp.dataset.hd]: v } }); huePanel(); });
  el.querySelectorAll('[data-hs]').forEach(inp => inp.oninput = () => { el['_s' + inp.dataset.hs] = inp.value; });
  el.querySelectorAll('[data-hc]').forEach(b => b.onclick = () => { const a = parseFloat(el._sa) * 1000, z = parseFloat(el._sb) * 1000, k = parseFloat(el._sk ?? 0.5);
    if (!(isFinite(a) && isFinite(z)) || Math.abs(z - a) < HUE.LARGO_MIN) return log(`Poné el km inicial y final del sector (al menos ${HUE.LARGO_MIN} m).`, 'err');
    const d0 = Math.max(0, Math.min(a, z)), d1 = tot ? Math.min(tot, Math.max(a, z)) : Math.max(a, z);
    if (b.dataset.hc === 'manual') hueEdits(() => { const e = HUE.nuevoManual(H, d0, d1); S.edits.push(e); ED.active = e; }, `Huellones a mano km ${hueKm(d0)}–${hueKm(d1)}.`);
    else if (isFinite(k)) hueSet(HUE.normalizar({ ...H, barro: { ...H.barro, sect: [...H.barro.sect, { d0, d1, k }] } }), `Barro km ${hueKm(d0)}–${hueKm(d1)}: intensidad de los huellones ${hueNum(k, 1)}.`); });
  el.querySelectorAll('[data-hv]').forEach(b => b.onclick = () => { const r = busca(b.dataset.hv); if (r) hueVer(r.off ? r.base.d0 : r.d0, r.off ? r.base.d1 : r.d1, r.tipo === 'manual' ? S.edits[r.idx] : null); });
  el.querySelectorAll('[data-he]').forEach(b => b.onclick = () => { el._abierto = el._abierto === b.dataset.he ? null : b.dataset.he; huePanel(); });
  el.querySelectorAll('[data-hq]').forEach(b => b.onclick = () => { const r = busca(b.dataset.hq); if (r) hueSet(HUE.quitar(H, r.id), `Huellón automático km ${hueKm(r.d0)}–${hueKm(r.d1)} quitado.`); });
  el.querySelectorAll('[data-hr]').forEach(b => b.onclick = () => { const r = busca(b.dataset.hr); if (r) hueSet(HUE.reponer(H, r.id), `Huellón automático km ${hueKm(r.base.d0)}–${hueKm(r.base.d1)} restablecido.`); });
  el.querySelectorAll('[data-hx]').forEach(b => b.onclick = () => { const r = busca(b.dataset.hx); if (!r) return;
    if (r.tipo === 'manual') { const e = S.edits[r.idx]; hueEdits(() => { S.edits.splice(S.edits.indexOf(e), 1); if (ED.active === e) ED.active = null; }, 'Huellón a mano eliminado.'); }
    else hueSet(HUE.normalizar({ ...H, barro: { ...H.barro, sect: H.barro.sect.filter((_, i) => i !== r.idx) } }), 'Sector de barro eliminado.'); });
  el.querySelectorAll('[data-hform]').forEach(fm => { const r = busca(fm.dataset.hform); if (!r) return;
    fm.querySelectorAll('input[data-hk]').forEach(inp => inp.onchange = () => { const v = parseFloat(inp.value), k = inp.dataset.hk; if (!isFinite(v)) return;
      if (r.tipo === 'manual') { const e = S.edits[r.idx], R = HUE.RANGO[k]; hueEdits(() => { e[k] = k === 'lat' && e.lado ? edLatNum(e, k, v) : R ? Math.max(R[0], Math.min(R[1], v)) : Math.max(0, v); if (e.d1 < e.d0) [e.d0, e.d1] = [e.d1, e.d0]; if (k === 'k' && e.k === 1) delete e.k; }); }
      else if (r.tipo === 'barro') hueSet(HUE.normalizar({ ...H, barro: { ...H.barro, sect: H.barro.sect.map((q, i) => i === r.idx ? { ...q, [k]: v } : q) } }));
      else hueSet(HUE.ajustar(H, r.id, { [k]: v }, r.base)); }); });
  const hh = el.querySelector('[data-hh]'); if (hh) hh.onclick = () => { const ids = new Set(LS.huerfanos), n = HUE.normalizar(H); for (const id of ids) delete n.ovr[id]; hueSet(n, `${ids.size} ajuste(s) huérfano(s) borrados.`); };
  el.querySelectorAll('[data-hok]').forEach(b => b.onclick = () => { if (b.dataset.hok === '1') edConfirm(); else edCancel(); huePanel(); });
  el.querySelector('[data-hreset]').onclick = () => hueSet(HUE.esDefecto(H) && !S.huellones ? null : HUE.restablecer(H), 'Huellones automáticos restablecidos (los hechos a mano no se tocaron). Se puede deshacer.');
  el.querySelector('[data-hborrar]').onclick = () => { const n = S.edits.filter(e => e.kind === 'ruts').length; if (!n) return log('No hay huellones hechos a mano.');
    if (typeof confirm === 'function' && !confirm(`¿Borrar los ${n} huellones hechos a mano? (se puede deshacer)`)) return;
    hueEdits(() => { S.edits = S.edits.filter(e => e.kind !== 'ruts'); if (ED.active && ED.active.kind === 'ruts') ED.active = null; }, `${n} huellón(es) a mano borrados.`); };
  el.querySelectorAll('input[type=number]').forEach(inp => inp.addEventListener('blur', () => { if (el.dataset.pend) setTimeout(huePanel, 0); }));
}
if (typeof document !== 'undefined' && document.getElementById('huePanel')) setTimeout(huePanel, 0); // después de evaluar todo el bundle (RUTS y PHOTOMAT se declaran más abajo)

// ===================== M7-D · Cronómetros: panel, botones, mouse en la vista 3D y vista desde el vehículo =====================
// Bloque nuevo (no cambia nada de arriba). Estado: #m7cronoOn (prendido) + #m7crono (JSON, input oculto del panel: viaja en el
// proyecto como cualquier control). Lógica pura en src/m7_crono.js (M7CRONO). app.js llama a m7cronoMallas (rebuildGen) y a
// m7cronoExport (ZIP). Apagado: m7cronoMallas devuelve [] y m7cronoExport null → la salida no cambia.
const M7C_UI = { sel: null, drag: null, vista: null, suelo: null, sueloDe: null, rep: null, repT: null };
function m7cCfg() { const el = typeof document !== 'undefined' && document.getElementById('m7crono'), on = typeof document !== 'undefined' && document.getElementById('m7cronoOn');
  const c = M7CRONO.normalizar(el ? el.value : ''); c.on = !!(on && on.checked); return c; }
function m7cGuardar(c) { const el = document.getElementById('m7crono'); if (!el) return; const o = { ...M7CRONO.normalizar(c) }; delete o.on; const txt = JSON.stringify(o); if (el.value !== txt) el.value = txt; }
const m7cRes = () => (S.result && S.result.mode === 'route' && S.result.res && S.result.res.zone ? S.result.res : null);
// altura del terreno donde va el poste (la misma función que usan los objetos puestos a mano), una por generación
function m7cSuelo(ter) { const t = ter || (S.result && S.result.ter); if (!t || typeof obGround !== 'function') return null; if (M7C_UI.sueloDe !== t) { try { M7C_UI.suelo = obGround(t); } catch (e) { console.warn('M7-D suelo', e); M7C_UI.suelo = null; } M7C_UI.sueloDe = t; } return M7C_UI.suelo; }
function m7cTextura(tipo) { const c = document.createElement('canvas'); c.width = M7CRONO.PANEL.texW; c.height = M7CRONO.PANEL.texH; M7CRONO.dibujarEstatico(c.getContext('2d'), tipo, c.width, c.height); return c; }
function m7cRegistrarTex(c, res) { for (const rl of M7CRONO.relojes(c, res)) { const mat = M7CRONO.material(rl); TEX[mat] = m7cTextura(rl.tipo); if (PV.mats) delete PV.mats[mat]; } }
// rebuildGen (app.js): mallas de los relojes con la configuración actual. ter = terreno de esta generación.
function m7cronoMallas(res, ter) {
  if (typeof M7CRONO === 'undefined' || !res || !res.zone) return []; const c = m7cCfg(); if (!c.on) return [];
  try { const ms = M7CRONO.mallas(c, res, m7cSuelo(ter)); m7cRegistrarTex(c, res);
    const R0 = S.result, t0 = Date.now(), espera = () => { if (S.result !== R0) m7cPanel(); else if (Date.now() - t0 < 600000) setTimeout(espera, 250); }; setTimeout(espera, 0); // el panel, cuando termine la generación
    return ms; } catch (e) { console.error(e); log('Cronómetros: ' + e.message, 'warn'); return []; }
}
// exportar (app.js): sección del ext_config y archivos de extension/ (o null: no se agrega nada)
function m7cronoExport(R) {
  if (typeof M7CRONO === 'undefined' || !R || R.mode !== 'route' || !R.res || !R.res.zone) return null; const c = m7cCfg(); if (!c.on) return null;
  const archivos = M7CRONO.archivos(c, R.res); return archivos.length ? { seccion: M7CRONO.extSeccion(c), archivos, cfg: c } : null;
}
// mallas de la generación actual ↔ configuración (prender/apagar, agregar/quitar relojes sin regenerar: se agregan o quitan de la vista)
function m7cSincronizarMallas() {
  const R = S.result, res = m7cRes(); if (!R || !res) return;
  const c = m7cCfg(), want = c.on ? M7CRONO.mallas(c, res, m7cSuelo()) : [], byName = new Map(want.map(m => [m.name, m]));
  let cambio = false;
  for (let k = R.meshes.length - 1; k >= 0; k--) { const m = R.meshes[k]; if (!m || !m.m7reloj) continue;
    const w = byName.get(m.name); if (w && w.v.length === m.v.length) { for (let q = 0; q < w.v.length; q++) m.v[q] = w.v[q]; if (typeof pvSync === 'function') pvSync(m); byName.delete(m.name); continue; }
    R.meshes.splice(k, 1); if (typeof pvRemove === 'function') pvRemove(m); cambio = true; }
  M7C_UI.rep = null;
  if (byName.size) { m7cRegistrarTex(c, res); for (const m of byName.values()) { R.meshes.push(m); if (PV.group && typeof pvAdd === 'function') pvAdd(m); cambio = true; } }
  if (cambio && typeof EXPORT !== 'undefined' && EXPORT.checkpoint && typeof exportClearCheckpoint === 'function') exportClearCheckpoint();
  if (PV.invalidate) PV.invalidate(3);
}
// aplica un reloj cambiado: guarda, mueve sus vértices en el lugar y refresca la vista y el panel
function m7cAplicar(rl, { guardar = true, panel = true } = {}) {
  const res = m7cRes(); let c = m7cCfg(); if (!res) return;
  const L = (c.relojes || M7CRONO.relojes(c, res)).map(x => (x.id === rl.id ? rl : x)); c = { ...c, relojes: L };
  if (guardar) { m7cGuardar(c); M7C_UI.rep = null; }
  const tocadas = M7CRONO.actualizarMallas(S.result.meshes, rl, res, m7cSuelo());
  for (const m of tocadas) if (typeof pvSync === 'function') pvSync(m);
  if (guardar && tocadas.length && typeof EXPORT !== 'undefined' && EXPORT.checkpoint && typeof exportClearCheckpoint === 'function') exportClearCheckpoint(); // el KN5 guardado tiene el reloj en otro lugar
  if (PV.invalidate) PV.invalidate(3);
  if (panel) m7cPanel();
}
const m7cLista = () => { const res = m7cRes(); return res ? M7CRONO.relojes(m7cCfg(), res) : []; };
const m7cReloj = id => m7cLista().find(x => x.id === id) || null;
// comprobación (legibilidad + oclusión contra las mallas de la generación): se recalcula al soltar, no en cada movimiento
// (caché por generación y por posición: el panel se redibuja seguido; se vacía al guardar un cambio porque un reloj puede tapar a otro)
function m7cComprobar(rl) { const res = m7cRes(); if (!res || !rl) return null; const c = m7cCfg(), key = JSON.stringify([rl, c.fov, c.ojoH]);
  if (M7C_UI.repR !== S.result || !M7C_UI.rep) { M7C_UI.rep = new Map(); M7C_UI.repR = S.result; }
  if (!M7C_UI.rep.has(key)) M7C_UI.rep.set(key, M7CRONO.comprobar(rl, res, c, S.result.meshes, m7cSuelo())); return M7C_UI.rep.get(key); }

// ---------- vista desde el vehículo (cámara del piloto) ----------
function m7cVista(id, ojoId) {
  const res = m7cRes(), rl = m7cReloj(id); if (!res || !rl || !PV.camera || !PV.controls) return false;
  const c = m7cCfg(), o = M7CRONO.ojos(rl, res, c).find(x => x.id === ojoId) || M7CRONO.ojos(rl, res, c)[0];
  const v = document.getElementById('viewer'); if (v && v.style.display !== 'block') v.style.display = 'block';
  if (!M7C_UI.vista) M7C_UI.vista = { p: PV.camera.position.clone(), t: PV.controls.target.clone(), fov: PV.camera.fov };
  PV.drive = null; if (typeof ED !== 'undefined') { ED.zoom = null; ED.camT = 0; }
  const h = o.piso + c.ojoH; PV.camera.position.set(o.x, h, -o.y); PV.controls.target.set(o.x + o.T[0] * 30, h - 0.4, -(o.y + o.T[1] * 30)); // mirando hacia adelante, como el piloto
  PV.camera.fov = c.fov; PV.camera.updateProjectionMatrix(); PV.controls.update(); M7C_UI.vista.ojo = { id: rl.id, ojo: o.id };
  if (PV.invalidate) PV.invalidate(5); m7cPanel(); return true;
}
function m7cVistaLibre() { const V = M7C_UI.vista; if (!V || !PV.camera) return; PV.camera.position.copy(V.p); PV.controls.target.copy(V.t); PV.camera.fov = V.fov; PV.camera.updateProjectionMatrix(); PV.controls.update(); M7C_UI.vista = null; if (PV.invalidate) PV.invalidate(3); m7cPanel(); }

// ---------- panel ----------
const M7C_CAMPOS = [['s', 'Posición longitudinal (m desde su punto: + adelante)', 0.5], ['lat', 'Distancia al borde de la calzada (m)', 0.1], ['dCentro', 'Distancia al centro de la calzada (m)', 0.1], ['dAuto', 'Distancia al auto (m, en planta)', 0.5],
  ['h', 'Altura del borde de abajo sobre el piso (m)', 0.05], ['yaw', 'Giro hacia el camino (°)', 1], ['escala', 'Escala (1 = 1,2 × 0,6 m)', 0.1]];
const M7C_BOTONES = [['acercar', 'Acercar al auto'], ['alejar', 'Alejar del auto'], ['izquierda', '◀ Izquierda'], ['derecha', 'Derecha ▶'], ['subir', '▲ Subir'], ['bajar', '▼ Bajar'], ['girarIzq', '⟲ Girar'], ['girarDer', '⟳ Girar'], ['restablecer', 'Restablecer posición recomendada']];
const m7cEsc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
function m7cPanel() {
  const el = typeof document !== 'undefined' && document.getElementById('m7cronoPanel'); if (!el || typeof M7CRONO === 'undefined') return;
  const c = m7cCfg(), res = m7cRes(), opt = (v, L) => L.map(([k, t]) => `<option value="${k}"${String(v) === String(k) ? ' selected' : ''}>${t}</option>`).join('');
  let h = `<div class="mut" style="margin:2px 0 6px">Funcionamiento: ${m7cEsc(M7CRONO.MODOS[c.modo])}. Sin Custom Shaders Patch los relojes muestran un display fijo («DISPLAY FIJO»); el tiempo oficial de Assetto Corsa sigue siendo el nativo (largada → llegada).</div>
    <label class="f">Funcionamiento <select data-m7g="modo">${opt(c.modo, [['real', 'Tiempo real del auto + registro'], ['simulado', 'Cuenta regresiva simulada (demo)'], ['estatico', 'Display estático (sin script)']])}</select></label>
    <label class="f" title="Reglamentario: el tiempo corre desde el GO (como en el rally real; salir antes es falsa largada, se informa y no se penaliza). Por línea: desde que el frente del auto cruza la línea (como el cronometraje nativo de AC).">El tiempo corre <select data-m7g="inicio">${opt(c.inicio, [['reglamentario', 'desde el GO (reglamentario)'], ['linea', 'desde el cruce de la línea']])}</select></label>
    <label class="f" title="Cuenta regresiva al detenerse en la línea (WRC: 30 s; pitido a los 10 s y uno por segundo en los últimos 5)">Cuenta regresiva <select data-m7g="cuenta">${opt(c.cuenta, [[30, '30 s (WRC)'], [10, '10 s'], [5, '5 s']])}</select></label>
    <label class="f"><input type="checkbox" data-m7g="sonido"${c.sonido ? ' checked' : ''}> pitidos</label> <label class="f" title="Guarda cada pasada (auto, tiempo, falsa largada) en el almacenamiento de CSP"><input type="checkbox" data-m7g="registro"${c.registro ? ' checked' : ''}> registro de tiempos</label>
    <label class="f" title="Campo visual vertical de tu cámara de cabina en AC (para la vista desde el auto y la legibilidad)">FOV vertical (°) <input type="number" data-m7g="fov" value="${c.fov}" step="1" style="width:56px"></label> <label class="f" title="Altura de los ojos del piloto sobre el piso">Ojos a (m) <input type="number" data-m7g="ojoH" value="${c.ojoH}" step="0.05" style="width:56px"></label>`;
  if (!c.on) { el.innerHTML = h + '<div class="mut">Prendé «Cronómetros funcionales» para agregar los relojes.</div>'; m7cWire(el); return; }
  if (!res) { el.innerHTML = h + '<div class="mut">Generá la pista (con «Largada, llegada y controles») para ubicar los relojes.</div>'; m7cWire(el); return; }
  const L = M7CRONO.relojes(c, res); if (!M7C_UI.sel || !L.some(x => x.id === M7C_UI.sel)) M7C_UI.sel = L[0] && L[0].id;
  const avisos = [];
  h += `<div style="margin:6px 0 2px"><b>Relojes</b> · clic en uno (o en la vista 3D) para moverlo</div><div>` + L.map(rl => {
    const k = m7cComprobar(rl); if (k) avisos.push(...k.avisos);
    const col = !k ? '#999' : k.estado === 'ok' ? '#2ecc71' : '#e67e22';
    return `<button type="button" data-m7sel="${rl.id}" class="b sm" style="margin:2px;${rl.id === M7C_UI.sel ? 'outline:2px solid #00e5ff;' : ''}" title="${m7cEsc(k ? k.estado : '')}"><span style="color:${col}">●</span> ${m7cEsc(M7CRONO.TIPOS[rl.tipo].nombre)}${rl.id !== rl.tipo ? ' ' + m7cEsc(rl.id) : ''}${rl.auto ? '' : ' ✎'}</button>`; }).join('') +
    `</div><div style="margin:2px 0 6px"><button type="button" class="b sm" data-m7add="ch">+ Control horario</button> <button type="button" class="b sm" data-m7add="split">+ Parcial</button></div>`;
  const rl = L.find(x => x.id === M7C_UI.sel);
  if (rl) {
    const k = m7cComprobar(rl), val = { ...rl, dCentro: k ? k.dCentro : '', dAuto: k ? k.dAuto : '' };
    h += `<div id="m7cronoSel" data-id="${rl.id}"><label class="f">Lado <select data-m7f="lado">${opt(rl.lado, [['izq', 'izquierda'], ['der', 'derecha']])}</select></label>` +
      M7C_CAMPOS.map(([f, t, st]) => `<label class="f">${t} <input type="number" data-m7f="${f}" value="${Number.isFinite(+val[f]) ? +(+val[f]).toFixed(2) : ''}" step="${st}" style="width:70px"></label>`).join('') +
      `<div style="margin:4px 0">${M7C_BOTONES.map(([a, t]) => `<button type="button" class="b sm" data-m7b="${a}" style="margin:2px">${t}</button>`).join('')}${['ch', 'split'].includes(rl.tipo) ? ' <button type="button" class="b sm" data-m7quitar="1">Quitar</button>' : ''}</div>`;
    if (k) {
      h += `<div style="margin:4px 0"><b>Vista desde el vehículo</b>: ${M7CRONO.ojos(rl, res, c).map(o => `<button type="button" class="b sm" data-m7vista="${o.id}" style="margin:2px">${m7cEsc(o.nombre)}</button>`).join('')}${M7C_UI.vista ? ' <button type="button" class="b sm" data-m7libre="1">Volver a la vista libre</button>' : ''}</div>`;
      h += `<div class="mut">Se lee (dígito de ${(M7CRONO.digito(rl) * 100).toFixed(0)} cm ≥ ${M7CRONO.CRIT.px} px con FOV ${c.fov}°) hasta ≈ ${k.alcance_m} m.</div>`;
      h += `<table id="m7cronoTabla" style="font-size:11px;border-collapse:collapse;width:100%"><tr><th align="left">Desde</th><th>Ojos</th><th>Dist.</th><th>Dígito</th><th>Ángulo</th><th align="left">Resultado</th></tr>` +
        k.filas.map(f => `<tr data-ok="${f.ok ? 1 : 0}"><td>${m7cEsc(f.nombre)}</td><td>${f.hOjo} m</td><td>${f.D} m</td><td>${f.px} px</td><td>${f.angFrente}°</td><td style="color:${f.ok ? '#2ecc71' : '#e67e22'}">${f.ok ? 'se lee' : m7cEsc(f.motivos.join(', '))}${f.oclusion && f.oclusion.por.length ? ' (' + m7cEsc(f.oclusion.por.map(x => x.clase).join(', ')) + ')' : ''}</td></tr>`).join('') + '</table>';
    }
    h += '</div>';
  }
  h += `<div id="m7cronoAvisos" class="mut" style="margin-top:4px;color:${avisos.length ? '#e67e22' : ''}">${avisos.length ? avisos.map(m7cEsc).join('<br>') : 'Todos los relojes se leen desde su posición principal y no quedan tapados.'}</div>
    <div class="mut">Mouse en la vista 3D (con este panel abierto): clic sobre un reloj para elegirlo y arrastrar para moverlo; con Shift sube o baja, con Alt gira.</div>`;
  el.innerHTML = h; m7cWire(el);
}
function m7cWire(el) {
  const setG = (k, v) => { const c = m7cCfg(); c[k] = v; m7cGuardar(c); m7cPanel(); };
  el.querySelectorAll('[data-m7g]').forEach(x => x.onchange = () => { const k = x.dataset.m7g; setG(k, x.type === 'checkbox' ? x.checked : x.type === 'number' ? +x.value : k === 'cuenta' ? +x.value : x.value); });
  el.querySelectorAll('[data-m7sel]').forEach(b => b.onclick = () => { M7C_UI.sel = b.dataset.m7sel; m7cPanel(); });
  el.querySelectorAll('[data-m7add]').forEach(b => b.onclick = () => { const res = m7cRes(); if (!res) return; const c = M7CRONO.agregar(m7cCfg(), b.dataset.m7add, res); m7cGuardar(c); M7C_UI.sel = c.relojes[c.relojes.length - 1].id; m7cSincronizarMallas(); m7cPanel(); });
  const rl = M7C_UI.sel && m7cReloj(M7C_UI.sel), res = m7cRes(); if (!rl || !res) return;
  el.querySelectorAll('[data-m7f]').forEach(x => x.onchange = () => m7cAplicar(M7CRONO.fijar(rl, x.dataset.m7f, x.value, res)));
  el.querySelectorAll('[data-m7b]').forEach(b => b.onclick = () => m7cAplicar(M7CRONO.mover(rl, b.dataset.m7b, res)));
  const q = el.querySelector('[data-m7quitar]'); if (q) q.onclick = () => { const c = m7cCfg(); c.relojes = M7CRONO.relojes(c, res).filter(x => x.id !== rl.id); m7cGuardar(c); M7C_UI.sel = null; m7cSincronizarMallas(); m7cPanel(); };
  el.querySelectorAll('[data-m7vista]').forEach(b => b.onclick = () => m7cVista(rl.id, b.dataset.m7vista));
  const lb = el.querySelector('[data-m7libre]'); if (lb) lb.onclick = () => m7cVistaLibre();
}

// ---------- mouse en la vista 3D: elegir y arrastrar (antes que el editor: escucha en captura sobre document) ----------
function m7cActivoMouse(ev) { const box = document.getElementById('m7cronoBox'); return !!(box && box.open && PV.renderer && ev.target === PV.renderer.domElement && m7cRes() && m7cCfg().on && !PV.drive); }
function m7cPick(ev) {
  if (typeof THREE === 'undefined' || typeof edRay !== 'function') return null; const rc = edRay(ev), objs = [];
  for (const m of S.result.meshes) if (m.m7reloj) { const o = PV.byMesh && PV.byMesh.get(m); if (o) { o.userData.m7reloj = m.m7reloj; objs.push(o); } }
  const hit = rc.intersectObjects(objs, false)[0]; return hit ? { id: hit.object.userData.m7reloj, p: hit.point } : null;
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || !m7cActivoMouse(ev)) return; const h = m7cPick(ev); if (!h) return;
    const rl = m7cReloj(h.id); if (!rl) return; const p = M7CRONO.pose(rl, m7cRes(), m7cSuelo());
    M7C_UI.sel = rl.id; M7C_UI.drag = { rl0: rl, rl, x: ev.clientX, y: ev.clientY, plano: new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.z0), id: ev.pointerId };
    PV.controls.enabled = false; try { PV.renderer.domElement.setPointerCapture(ev.pointerId); } catch (e) { console.warn(e); }
    ev.stopImmediatePropagation(); ev.preventDefault(); m7cPanel();
  }, true);
  document.addEventListener('pointermove', ev => {
    const D = M7C_UI.drag; if (!D) return; ev.stopImmediatePropagation(); ev.preventDefault(); const res = m7cRes(); if (!res) return;
    let rl;
    if (ev.shiftKey) rl = M7CRONO.fijar(D.rl0, 'h', D.rl0.h - (ev.clientY - D.y) * 0.01, res);
    else if (ev.altKey) rl = M7CRONO.fijar(D.rl0, 'yaw', D.rl0.yaw + (ev.clientX - D.x) * 0.5, res);
    else { const q = edRay(ev).ray.intersectPlane(D.plano, new THREE.Vector3()); if (!q) return; rl = M7CRONO.arrastrar(D.rl0, res, q.x, -q.z); }
    D.rl = rl; m7cAplicar(rl, { guardar: false, panel: false });
  }, true);
  document.addEventListener('pointerup', ev => {
    const D = M7C_UI.drag; if (!D) return; M7C_UI.drag = null; ev.stopImmediatePropagation(); ev.preventDefault();
    PV.controls.enabled = true; try { PV.renderer.domElement.releasePointerCapture(D.id); } catch (e) { console.warn(e); }
    m7cAplicar(D.rl); // guarda y recalcula la comprobación
  }, true);
  setTimeout(() => { const on = document.getElementById('m7cronoOn'); if (on) on.addEventListener('change', () => { m7cSincronizarMallas(); m7cPanel(); });
    const box = document.getElementById('m7cronoBox'); if (box) box.addEventListener('toggle', () => { if (box.open) m7cPanel(); });
    const hid = document.getElementById('m7crono'); if (hid) hid.addEventListener('change', () => m7cPanel()); m7cPanel(); }, 0);
}
