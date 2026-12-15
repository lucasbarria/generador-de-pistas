// ===== Editor directo en 3D =====
// Clic sobre el camino = elegir punto (Shift+clic = tramo). Aparecen manipuladores según la herramienta
// (altura, pendiente, peralte, salto, lomada, bache, guardaganado, ancho, curva, suavizado).
// Mientras se arrastra solo se mueven los vértices del camino que cambian; al soltar se ajusta el terreno
// únicamente alrededor de la zona editada. El perfil del panel y el de la vista 3D muestran lo mismo.

var ED = { prec: 0.01, cpSel: null, cpSpacing: 10, cpInterp: 'pchip', rasType: 'cresta', tool: 'height', active: null, undo: [], redo: [], drag: null, pending: false, gz: [], hover: null, anchor: null, keys: new Set(), commitT: null };
const ED_KIND = { floor: 'piso', barrier: 'barr', struct: 'estr', place: 'place', profile: 'profile', rasante: 'rasante', height: 'raise', bank: 'bank', jump: 'jump', bump: 'bump', pothole: 'pothole', cattle: 'cattle', width: 'width', curve: 'shape', smooth: 'smooth', ruts: 'ruts' };
const ED_TOOLS = [
  ['place', '🏠 Objetos y árboles', 'Poné árboles (de a uno o con pincel), casas, personas, piedras, puentes y lagos donde quieras. La goma borra.'],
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
];
// parámetros editables con número (clave, nombre, unidad, paso, mín, máx)
const ED_PARAMS = {
  raise: e => e.d1 - e.d0 < 1 ? [['h', 'Altura', 'm', 0.1, -60, 60], ['r', 'Transición', 'm', 1, 3, 400]]
    : [['h', 'Altura al inicio', 'm', 0.1, -60, 60], ['h1', 'Altura al final (igual al inicio = horizontal)', 'm', 0.1, -60, 60], ['f0', 'Transición antes', 'm', 1, 0, 400], ['f1', 'Transición después', 'm', 1, 0, 400], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  // GEO-07: la loma (sin forma) es la forma por defecto; con rampa / meseta / progresiva se agregan labio y recepción
  jump: e => ([['h', 'Altura', 'm', 0.1, 0.1, 8], ['len', 'Rampa de entrada', 'm', 1, 3, 200], ['land', 'Recepción (se alarga sola si hace falta)', 'm', 0.5, 1, 120],
    ...(e && SALTO_FORMA_UI.some(f => f[0] && f[0] === e.forma) ? [['lip', 'Pendiente del labio', '%', 0.5, 0, 100], ['rec', 'Pendiente al empezar la recepción', '%', 0.5, 0, 100]] : []),
    ...(e && e.forma === 'meseta' ? [['top', 'Meseta (plano arriba)', 'm', 0.5, 0, 60]] : []), ['d', 'Cresta en', 'm', 1]]),
  bump: () => [['h', 'Altura', 'm', 0.05, 0.02, 4], ['len', 'Largo', 'm', 0.5, 2, 120], ['d', 'Centro en', 'm', 1]],
  pothole: () => [['h', 'Profundidad', 'm', 0.05, 0.02, 4], ['len', 'Largo', 'm', 0.5, 1, 120], ['d', 'Centro en', 'm', 1]],
  cattle: () => [['h', 'Desnivel del foso', 'm', 0.01, 0, 0.4], ['len', 'Largo', 'm', 0.1, 1.5, 6], ['d', 'Centro en', 'm', 1]],
  bank: () => [['deg', 'Inclinación (+ = izquierda arriba)', '°', 0.5, -35, 35], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  width: () => [['w', 'Ancho', 'm', 0.1, 3, 25], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  shape: () => [['dx', 'Mover al este', 'm', 0.5], ['dy', 'Mover al norte', 'm', 0.5], ['r', 'Alcance', 'm', 5, 8, 500]],
  smooth: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  piso: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  barr: () => [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1], ['off', 'Distancia al borde', 'm', 0.1, 0, 4]],
  estr: e => e.tipo === 'puente' ? [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1], ['prof', 'Profundidad del cauce', 'm', 0.5, 1, 30]] : [['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  ruts: () => [['D', 'Profundidad', 'm', 0.01, 0.02, 0.4], ['rw', 'Ancho de cada huella', 'm', 0.01, 0.12, 0.45], ['sep', 'Separación entre huellas (centro a centro)', 'm', 0.02, 1.1, 2.0], ['irr', 'Irregularidad (0 pareja · 1 muy despareja)', '', 0.05, 0, 1], ['ramp', 'Transición en las puntas', 'm', 1, 1, 60], ['d0', 'Desde', 'm', 1], ['d1', 'Hasta', 'm', 1]],
  rasante: e => e.type === 'ondulacion' ? [['h', 'Amplitud', 'm', 0.01, -3, 3], ['n', 'Cantidad de ondas', '', 1, 1, 60], ['wl', 'Largo de cada onda', 'm', 0.5, 2, 200], ['d', 'Centro en', 'm', 1]]
    : [['h', e.h >= 0 ? 'Altura' : 'Profundidad (−)', 'm', 0.01, -20, 20], ['lenIn', 'Aproximación', 'm', 1, 1, 400], ['top', 'Zona superior', 'm', 0.5, 0, 300], ['lenOut', 'Salida', 'm', 1, 1, 400],
      ['pIn', 'Forma de entrada (0,5 temprana · 3 tardía)', '', 0.1, 0.5, 3], ['pOut', 'Forma de salida', '', 0.1, 0.5, 3], ['round', 'Zona superior: 0 plana · 1 redonda', '', 0.05, 0, 1], ['d', 'Centro en', 'm', 1]],
};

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
  return { d: edClampD(r.dist[bi] + along), dist: Math.sqrt(bd), i: bi };
}

// ---------- extensión de cada edición (para encontrarla al hacer clic) ----------
function edExtent(e) {
  if (e.kind === 'profile') { const b = e.blend != null ? e.blend : 15; return [e.pts[0].d - b, e.pts[e.pts.length - 1].d + b]; }
  if (e.kind === 'rasante') return rasanteExtent(e);
  if (e.d !== undefined) {
    if (e.kind === 'jump') { const ef = typeof saltoEf === 'function' ? saltoEf(e) : null; if (ef) return [e.d - ef.len, e.d + ef.top + ef.land]; return [e.d - e.len, e.d + (e.land != null ? e.land : e.len * 0.3)]; }
    if (e.kind === 'shape') return [e.d - e.r, e.d + e.r];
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
function edTarget() {
  const kind = ED_KIND[ED.tool]; if (kind === 'place' || !S.sel) return null;
  if (ED.active && ED.active.kind === kind && S.edits.includes(ED.active)) return ED.active;
  const s = S.sel, pt = s.d1 - s.d0 < 1;
  if (kind === 'raise') return S.edits.find(e => e.kind === 'raise' && (pt ? e.d1 - e.d0 < 1 && Math.abs(e.d0 - s.d0) < 1.5 : Math.abs(e.d0 - s.d0) < 1.5 && Math.abs(e.d1 - s.d1) < 1.5)) || null;
  if (kind === 'barr' || kind === 'estr' || kind === 'piso') { const q = edSecSel(); return S.edits.find(e => e.kind === kind && Math.abs(e.d0 - q.d0) < 1.5 && Math.abs(e.d1 - q.d1) < 1.5) || null; }
  if (kind === 'bank' || kind === 'width' || kind === 'smooth' || kind === 'ruts') { const q = edSecSel(); return S.edits.find(e => e.kind === kind && Math.abs(e.d0 - q.d0) < 1.5 && Math.abs(e.d1 - q.d1) < 1.5) || null; }
  if (kind === 'shape') return null;
  const c = (s.d0 + s.d1) / 2;
  if (kind === 'profile') { for (let k = S.edits.length - 1; k >= 0; k--) { const e = S.edits[k]; if (e.kind === 'profile' && c >= e.pts[0].d && c <= e.pts[e.pts.length - 1].d) return e; } return null; } return S.edits.find(e => e.kind === kind && c >= edExtent(e)[0] && c <= edExtent(e)[1]) || null;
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
  if (kind === 'ruts') { const q = edSecSel(); return { kind, ...q, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: Math.min(15, (q.d1 - q.d0) / 3) }; }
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
function edEnsure() { let e = edTarget(); if (!e) { e = edMake(ED_KIND[ED.tool]); if (e) S.edits.push(e); } if (e) ED.active = e; return e; }

// ---------- deshacer ----------
const edSnap = () => JSON.stringify({ e: S.edits, p: S.placed });
// Edición transaccional: el primer cambio abre una sesión con una copia del estado confirmado. Todo lo que se haga
// (alturas, pendientes, aplanar, suavizar, superficies, baches, objetos, árboles, trazado…) se ve en vivo pero queda
// pendiente: OK lo confirma (valida y guarda), Cancelar vuelve exactamente al estado de antes. El historial
// (deshacer/rehacer) es el de la sesión; cada arrastre completo cuenta como una sola operación.
function edPushUndo() {
  if (!ED.session) { ED.session = { base: edSnap(), t: Date.now() }; ED.undo = []; ED.redo = []; }
  ED.undo.push(edSnap()); if (ED.undo.length > 200) ED.undo.shift(); ED.redo = []; edBarSoon();
}
const edPending = () => !!ED.session && ED.session.base !== edSnap();
function edRestore(snap) {
  const st = JSON.parse(snap), lakesBefore = S.placed.filter(o => o.k === 'lake');
  const sameEdits = JSON.stringify(st.e) === JSON.stringify(S.edits);
  S.edits = st.e; S.placed = st.p || []; ED.active = null; if (OB.sel && !S.placed.includes(OB.sel)) OB.sel = null;
  if (!sameEdits) editsChanged();
  const lakes = [...lakesBefore, ...S.placed.filter(o => o.k === 'lake')];
  if (lakes.length && S.base) obLakeCommit(lakes.map(o => obXY(o).concat([o.r]))); else obRefresh();
  obPanel();
}
function edUndo(redo) {
  const from = redo ? ED.redo : ED.undo, to = redo ? ED.undo : ED.redo; if (!from.length) return;
  to.push(edSnap()); edRestore(from.pop()); edBar();
}
// OK: valida y confirma todo lo pendiente
function edConfirm() {
  if (!ED.session) return;
  const r = edR(), T = r ? r.total : Infinity; let bad = 0;
  const fin = v => v == null || (typeof v === 'number' && isFinite(v));
  S.edits = S.edits.filter(e => { const ok = e && e.kind && Object.values(e).every(v => typeof v !== 'number' || isFinite(v)) && fin(e.d0) && fin(e.d1) && fin(e.d);
    if (!ok) { bad++; return false; }
    return true; });
  if (r) { const c = edClampLog(T, r.closed); bad += c.borrados.length; }
  const n = ED.undo.length; ED.session = null; ED.undo = []; ED.redo = [];
  if (bad) { log(`Se descartaron ${bad} cambios con datos inválidos.`, 'err'); editsChanged(); } else if (ED.pending || (S.live && S.live.dirty)) liveCommit();
  if (typeof saveAutoNow === 'function') saveAutoNow();
  log(`Cambios confirmados (${n} operación${n === 1 ? '' : 'es'}).`); edBar();
}
// Cancelar: vuelve exactamente al estado confirmado
function edCancel() {
  if (!ED.session) return;
  const base = ED.session.base, dirty = base !== edSnap(); ED.session = null; ED.undo = []; ED.redo = [];
  if (dirty) edRestore(base); log('Cambios descartados: el tramo quedó como estaba.'); edBar();
}
// descripción de cada operación del historial (comparando el estado antes y después)
function edOpLabel(a, b) {
  const A = JSON.parse(a), B = JSON.parse(b), ea = A.e || [], eb = B.e || [], txt = e => editTxtPlano(e);
  if (eb.length > ea.length) return 'Nuevo: ' + txt(eb[eb.length - 1]);
  if (eb.length < ea.length) { const gone = ea.find(x => !eb.some(y => JSON.stringify(y) === JSON.stringify(x))); return 'Borrado: ' + (gone ? txt(gone) : 'cambio'); }
  for (let k = 0; k < eb.length; k++) if (JSON.stringify(ea[k]) !== JSON.stringify(eb[k])) return 'Ajuste: ' + txt(eb[k]);
  const pa = (A.p || []).length, pb = (B.p || []).length;
  return pb > pa ? `Objetos: +${pb - pa}` : pb < pa ? `Objetos: −${pa - pb}` : 'Objetos o árboles movidos';
}
let edBarT = 0; function edBarSoon() { clearTimeout(edBarT); edBarT = setTimeout(edBar, 120); }
function edBar() {
  const bar = $('#edBar'); if (!bar) return;
  const dirty = edPending(), n = ED.undo.length;
  $('#edUndoB').disabled = !ED.undo.length; $('#edRedoB').disabled = !ED.redo.length;
  $('#edOk').disabled = !ED.session; $('#edCancel').disabled = !ED.session;
  $('#edState').textContent = ED.session ? (dirty ? `${n} cambio${n === 1 ? '' : 's'} sin confirmar` : 'Sin cambios pendientes') : 'Todo confirmado';
  bar.classList.toggle('pend', dirty);
  if ($('#edBar2')) { $('#edUndo2').disabled = $('#edUndoB').disabled; $('#edRedo2').disabled = $('#edRedoB').disabled; $('#edOk2').disabled = $('#edOk').disabled; $('#edCancel2').disabled = $('#edCancel').disabled;
    $('#edState2').textContent = $('#edState').textContent; $('#edState2').style.color = dirty ? '#ffd200' : ''; }
  const h = $('#edHist'); if (h) { const L = []; for (let k = 0; k < ED.undo.length; k++) L.push(edOpLabel(ED.undo[k], ED.undo[k + 1] || edSnap()));
    h.innerHTML = L.length ? L.map((t, k) => `<div>${k + 1}. ${escHtml(t)}</div>`).join('') + ED.redo.slice().reverse().map(() => '').join('') : '<div class="mut">Sin operaciones en esta sesión.</div>'; }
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
function edRbProg(et, k, n) { if (ED.drag) return; const t = et === 'tiras' ? `Pintando la textura del camino: tramo ${k} de ${n}…` : et === 'bandas' ? `Pintando los costados: banda ${k} de ${n}…` : 'Rehaciendo el camino… (' + (ED_ETAPA[et] || et) + ')'; ED.rb.txt = t; if (typeof $ === 'function' && $('#vhint')) edHint(t); }
function edRbProgFin() { if (ED.rb.txt && typeof $ === 'function') { const h = $('#vhint'); if (h && h.textContent === ED.rb.txt) edHint(''); } ED.rb.txt = null; }
// arma (sin aplicar) el camino para las ediciones de este momento. null = no hay nada que rehacer o el resultado cambió por
// otro lado (regenerado); 'otra' = cambiaron las ediciones mientras se armaba: hay que volver a armar.
async function liveRouteCalc() {
  const R = S.result, L = S.live, B = S.base; if (!R || !L || R.mode !== 'route') return null;
  const old = R.res, o = R.o, txt = JSON.stringify(S.edits), copia = JSON.parse(txt);
  const paso = fn => { const vivo = S.edits; S.edits = copia; try { return fn(); } finally { S.edits = vivo; } };
  const vigente = () => S.result === R && S.live === L && R.res === old;
  const args = paso(() => ({ ...L.routeArgs, ...editFns(o, S.lastTotal, B.closed), cache: L.cache }));
  const prof = await Core.buildRouteAsync({ ...args, profileOnly: true }, edRbProg, ED.rb.ms, paso);
  if (!vigente()) return null; if (ED.rb.again || JSON.stringify(S.edits) !== txt) return 'otra';
  const secSig = edSecSig(copia);
  const fast = prof.C === old.C && edSame(prof.W, old.W, 1e-6) && prof.SURF.every((k, i) => k === old.SURF[i]) && secSig === (L.secSig || '[]');
  let nr = null;
  if (!fast) { nr = await Core.buildRouteAsync(args, edRbProg, ED.rb.ms, paso); if (!vigente()) return null; if (ED.rb.again || JSON.stringify(S.edits) !== txt) return 'otra'; }
  return { prof, nr, fast, secSig };
}
function liveRoute() { ED.rb.again = true; return edRbStart(); }
function edRbStart() {
  const Q = ED.rb; if (Q.run) return Q.run;
  Q.run = (async () => {
    await null; // Q.run queda asignado antes de empezar: un pedido que llegue durante el primer paso se suma a esta corrida
    let cambio = false;
    try {
      while (Q.again || Q.commit || Q.pint) {
        if (Q.again) { Q.again = false; const c = await liveRouteCalc(); if (c === 'otra') { Q.again = true; continue; } if (c) { cambio = liveRouteApply(c) || cambio; Q.aplicadas++; } continue; }
        if (Q.commit) { Q.commit = false; liveCommitNow(); continue; }
        const p = Q.pint; Q.pint = null; await edPintar(p);
      }
    } catch (e) { Q.again = Q.commit = false; Q.pint = null; Q.run = null; edRbProgFin(); liveFail(e); return false; }
    Q.run = null; edRbProgFin(); return cambio;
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
    edRbProg('bandas', k + 1, bandas.length); await paintSideBandsAsync(p.r, new Set([bandas[k]]));
  }
  if (!p.range || typeof STRIP_LEN === 'undefined') return;
  const C0 = S.stripCtx; if (!C0 || !C0.paintG) { if (typeof repaintStrips === 'function') repaintStrips(p.range); return; }
  const ks = []; C0.strips.forEach((st, k) => { if (!(st.d0 + STRIP_LEN < p.range[0] || st.d0 > p.range[1])) ks.push(k); });
  for (let j = 0; j < ks.length; j++) {
    const k = ks[j], resto = () => { if (!vigente()) return; const a = ks[j] * STRIP_LEN + 1, b = ks[ks.length - 1] * STRIP_LEN + STRIP_LEN - 1, L = p.L; L.stripRange = L.stripRange ? [Math.min(L.stripRange[0], a), Math.max(L.stripRange[1], b)] : [a, b]; };
    if (corta()) { resto(); return; }
    const C = S.stripCtx, st = C && C.strips[k]; if (!st || !TEX[st.name]) continue;
    edRbProg('tiras', j + 1, ks.length);
    const g = C.paintG(k, TEX[st.name]); let t0 = performance.now(), cortada = false;
    while (!g.next().done) if (performance.now() - t0 > ED.rb.ms) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); if (corta()) { g.return(); cortada = true; break; } }
    if (cortada) { resto(); return; }
    stripsRefresh([st.name]);
  }
}
// espera a que no quede ninguna reconstrucción en curso (también las que se pidan mientras tanto)
async function edRouteIdle() { while (ED.rb.run) await ED.rb.run; }
function liveFail(e) { console.error(e); log('La edición en vivo falló (' + (e && e.message) + '); regenero todo.', 'err'); applyEdits(); }
function liveRouteApply(c) {
  const R = S.result, L = S.live, B = S.base;
  const old = R.res, prof = c.prof, fast = c.fast, secSig = c.secSig;
  L.secSig = secSig;
  let i0 = Infinity, i1 = -1;
  if (fast) {
    const n = old.n, dh = new Float64Array(n), ds = new Float64Array(n);
    for (let i = 0; i < n; i++) { dh[i] = prof.hs[i] - old.hs[i]; ds[i] = prof.SL[i] - old.SL[i]; if (Math.abs(dh[i]) > 1e-6 || Math.abs(ds[i]) > 1e-7) { if (i < i0) i0 = i; i1 = i; } }
    if (i1 >= 0) for (const m of R.meshes) {
      if (!m.route || !m.ri) continue;
      if (m.riMin == null) { m.riMin = Infinity; m.riMax = -1; for (const i of m.ri) { if (i < m.riMin) m.riMin = i; if (i > m.riMax) m.riMax = i; } }
      if (m.riMax < i0 - 1 || m.riMin > i1 + 1) continue;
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
    const nr = c.nr;
    if (nr.sideBands && typeof paintSideBands === 'function') { const miss = new Set(); for (const m of nr.meshes) if (m.sideVis && !TEX[m.mat]) miss.add(m.mat); if (miss.size) paintSideBands(nr, miss); } // bandas pintadas nuevas (al soltar se repinta el tramo tocado)
    // rango que cambió (por el principio y por el final) para saber qué terreno recalcular después
    let a = 0; const m0 = Math.min(nr.n, old.n);
    while (a < m0 && Math.abs(nr.C[a][0] - old.C[a][0]) < 1e-6 && Math.abs(nr.C[a][1] - old.C[a][1]) < 1e-6 && Math.abs(nr.hs[a] - old.hs[a]) < 1e-6 && Math.abs(nr.W[a] - old.W[a]) < 1e-6 && Math.abs(nr.SL[a] - old.SL[a]) < 1e-7) a++;
    let b = 0;
    while (b < m0 - a && (() => { const p = nr.n - 1 - b, q = old.n - 1 - b; return Math.abs(nr.C[p][0] - old.C[q][0]) < 1e-6 && Math.abs(nr.C[p][1] - old.C[q][1]) < 1e-6 && Math.abs(nr.hs[p] - old.hs[q]) < 1e-6 && Math.abs(nr.W[p] - old.W[q]) < 1e-6 && Math.abs(nr.SL[p] - old.SL[q]) < 1e-7; })()) b++;
    edDirty(old, a, old.n - 1 - b); i0 = a; i1 = nr.n - 1 - b;
    if (prof.C !== old.C) L.dirtyXY = true;
    if (!edSame(prof.W, old.W, 1e-6)) L.dirtyXY = true;
    const keep = R.meshes.filter(m => !m.route), oldRoute = R.meshes.filter(m => m.route);
    oldRoute.forEach(pvRemove);
    for (const k of ['zone', 'sideJ', 'bridges']) nr[k] = old[k];
    nr.segs = nr.segs.concat(L.sideSegs);
    // el camino nuevo vuelve a llevar la textura continua (ripio, huellas, transiciones); la zona tocada se repinta al soltar
    if (S.stripCtx) { try { const painted = [], diferidas = []; buildRoadStrips(B, nr, R.o, { reuse: true, prev: S.stripCtx.strips, painted, diferir: diferidas }); stripsRefresh(painted);
      for (const k of diferidas) { const a = k * STRIP_LEN + 1, b = k * STRIP_LEN + STRIP_LEN - 1; L.stripRange = L.stripRange ? [Math.min(L.stripRange[0], a), Math.max(L.stripRange[1], b)] : [a, b]; } // 15/12: las tiras más anchas se pintan al ajustar (cediendo), no acá
      let sa = i0, sb = i1; if (nr.SURF && old.SURF && nr.SURF.length === old.SURF.length) nr.SURF.forEach((k, i) => { if (k !== old.SURF[i]) { sa = Math.min(sa, i); sb = Math.max(sb, i + 1); } });
      if (!(sb >= sa)) { sa = 0; sb = -1; }
      const da = sb >= 0 ? (nr.dist[Math.max(0, sa)] || 0) - 20 : Infinity, db = sb >= 0 ? (nr.dist[Math.min(nr.n - 1, sb)] || nr.total) + 20 : -Infinity; if (db >= da) L.stripRange = L.stripRange ? [Math.min(L.stripRange[0], da), Math.max(L.stripRange[1], db)] : [da, db]; } catch (e) { console.warn('tiras del camino', e); } }
    if (S.terrMap && typeof sideToTerrain === 'function') nr.meshes = sideToTerrain(nr.meshes); // pasto de los costados con el material del terreno
    { const sig = JSON.stringify((S.edits || []).filter(e => e.kind === 'ruts').map(e => [e.d0, e.d1, e.D, e.rw, e.sep, e.irr, e.ramp])); // huellones: se repinta la tira donde cambiaron
      if (L.rutSig !== undefined && L.rutSig !== sig) { const ex = [...JSON.parse(L.rutSig || '[]'), ...JSON.parse(sig)]; if (ex.length) { const a = Math.min(...ex.map(q => q[0])) - 20, b = Math.max(...ex.map(q => q[1])) + 20; L.stripRange = L.stripRange ? [Math.min(L.stripRange[0], a), Math.max(L.stripRange[1], b)] : [a, b]; } }
      L.rutSig = sig; }
    R.res = nr; R.meshes = [...keep, ...nr.meshes];
    nr.meshes.forEach(pvAdd);
    if (prof.C !== old.C) { R.info.ll = nr.C.map(p => B.P.inv(p[0], p[1])); R.outline = [nr.C]; }
  }
  const r = R.res; S.lastTotal = r.total; R.length = r.total;
  if (i1 >= 0) edDirty(r, i0, i1);
  // barras de los guardaganados
  const cm = R.meshes.filter(m => m.cattle); cm.forEach(pvRemove);
  R.meshes = R.meshes.filter(m => !m.cattle); const nc = [...cattleMeshes(r), ...barrierMeshes(r), ...tunnelMeshes(r)]; R.meshes.push(...nc); nc.forEach(pvAdd);
  return i1 >= 0;
}
// zona a recalcular al soltar (en metros del modelo)
function edDirty(r, i0, i1) {
  const L = S.live; i0 = Math.max(0, i0 - 2); i1 = Math.min(r.n - 1, i1 + 2); if (i1 < i0) return;
  const q = L.dirty || (L.dirty = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity });
  q.d0 = Math.min(q.d0 ?? Infinity, r.dist[i0]); q.d1 = Math.max(q.d1 ?? -Infinity, r.dist[i1]);
  for (let i = i0; i <= i1; i++) { const [x, y] = r.C[i]; if (x < q.minx) q.minx = x; if (x > q.maxx) q.maxx = x; if (y < q.miny) q.miny = y; if (y > q.maxy) q.maxy = y; }
}
function edMeshBB(m) {
  if (m._bb) return m._bb;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const v of m.v) { if (v[0] < a) a = v[0]; if (v[0] > c) c = v[0]; if (v[1] < b) b = v[1]; if (v[1] > d) d = v[1]; }
  return (m._bb = { minx: a, miny: b, maxx: c, maxy: d });
}
const edHit = (bb, q) => bb.maxx >= q.minx && bb.minx <= q.maxx && bb.maxy >= q.miny && bb.miny <= q.maxy;
// al soltar: laterales, terreno de la zona editada, objetos apoyados encima, agarre y notas
// liveCommit: si hay un cambio pendiente o el camino se está rehaciendo, espera a que termine (una sola vez aunque lo pidan
// varios) y recién ahí ajusta laterales, terreno y paneles. Sin nada en curso corre en el momento, como antes. Devuelve una promesa.
function liveCommit() {
  if (!S.result || !S.live) return Promise.resolve();
  const Q = ED.rb; if (ED.pending) { ED.pending = false; Q.again = true; }
  if (!Q.run && !Q.again) { liveCommitNow(); return Q.pint ? edRbStart() : Promise.resolve(); } // nada en curso: el ajuste corre ya (como antes); la pintura, después
  Q.commit = true; return edRbStart();
}
function liveCommitNow() {
  const R = S.result, L = S.live; if (!R || !L) return;
  const r = R.res, B = S.base, routeSegs = r.segs.slice(0, r.segs.length - L.sideSegs.length);
  const q0 = L.dirty; L.dirty = null; const xy = L.dirtyXY; L.dirtyXY = false;
  const only = new Set(L.sbPend || []); L.sbPend = null; // bandas de los costados a repintar (se pintan al final, cediendo: edPintar)
  if (q0 && r.sideBands && isFinite(q0.d0) && typeof paintSideBands === 'function') { const SB = r.SB || {}, SP = isFinite(SB.P) && SB.P > 0 ? SB.P : 100; for (let p = Math.floor((q0.d0 - 10) / SP); p <= Math.floor((q0.d1 + 10) / SP); p++) { only.add('sb_L_' + p); only.add('sb_R_' + p); } }
  if (q0) {
    const touched = new Set();
    // caminos laterales: se vuelven a pegar al camino
    if (L.sideArgs) {
      R.meshes.filter(m => m.side).forEach(pvRemove); R.meshes = R.meshes.filter(m => !m.side);
      const sd = Core.buildSideRoads({ ...L.sideArgs, routeSegs }); sd.meshes.forEach(m => { m.side = true; R.meshes.push(m); pvAdd(m); });
      L.sideSegs = sd.segs;
      r.sideJ = sd.junctions.map(p => edNearestD(p[0], p[1]).d);
    }
    r.segs = routeSegs.concat(L.sideSegs);
    // terreno: solo el rectángulo afectado
    const ter = R.ter, o = L.terOpts, pad = Math.max(o.flat, r.EX || 0) + o.blend + (o.edgeFix ? 55 : 0) + 12;
    const q = { minx: q0.minx - pad, miny: q0.miny - pad, maxx: q0.maxx + pad, maxy: q0.maxy + pad };
    o.segs = r.segs;
    const pt = Core.patchTerrain(ter, o, q), old = new Map();
    for (let k = 0; k < pt.changed.length; k += 2) old.set(pt.changed[k], pt.changed[k + 1]);
    if (old.size) {
      for (const m of R.meshes) if (m.terrain && m.gk && edHit(edMeshBB(m), q)) {
        let t = false; for (let v = 0; v < m.v.length; v++) { const k = m.gk[v]; if (old.has(k)) { m.v[v][2] = ter.H[k]; t = true; } }
        if (t) touched.add(m);
      }
      // árboles, piedras, alambrados, carteles…: suben o bajan lo mismo que el terreno debajo
      const { nx, ny } = ter, bb = R.bbox, res = o.res;
      const dAt = (x, y) => {
        const fi = (x - bb.minx) / res, fj = (y - bb.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
        if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return 0;
        const a = fi - i, b = fj - j, dk = k => old.has(k) ? ter.H[k] - old.get(k) : 0, k = j * nx + i;
        return dk(k) * (1 - a) * (1 - b) + dk(k + 1) * a * (1 - b) + dk(k + nx) * (1 - a) * b + dk(k + nx + 1) * a * b;
      };
      for (const m of R.meshes) {
        if (m.terrain || m.route || m.side || m.cattle || !edHit(edMeshBB(m), q)) continue;
        let t = false; const movidos = new Set();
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
    }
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
    }
    touched.forEach(pvSync);
  }
  const range = L.stripRange; L.stripRange = null;
  if ((only.size && r.sideBands) || range) { const Q = ED.rb, P = Q.pint && Q.pint.R === R && Q.pint.L === L ? Q.pint : null; // se suma a lo que ya estaba anotado
    Q.pint = { R, L, r, only: new Set([...(P ? P.only : []), ...(r.sideBands ? only : [])]), range: P && P.range ? (range ? [Math.min(P.range[0], range[0]), Math.max(P.range[1], range[1])] : P.range) : range }; }
  // análisis y paneles
  R.info.grip = gripAnalysis(r); r.bridges = r.bridges || []; R.info.notes = (typeof notesWithUser === 'function' ? notesWithUser(r, paceNotes(r, R.info.grip)) : paceNotes(r, R.info.grip));
  R.spawnList = routeEmpties(r, R.o, r.closed);
  drawProfile(); drawHeat(); renderCrit(); renderEdits(); drawSel(); renderNotes(); edRefresh();
}
function edSchedule() {
  if (ED.pending) return; ED.pending = true;
  requestAnimationFrame(() => { if (!ED.pending) return; ED.pending = false; liveRoute().then(() => { edRefresh(true); drawProfile(); }); });
}
// Etapa 5 · tipos de piso editados: se actualiza el modelo de pisos sin regenerar; la zona tocada (unión del antes y el después,
// más el largo de la transición) se repinta al confirmar y la física/relieve salen de la malla del camino rehecha en vivo
function banksSync() { const ed = S.edits.filter(e => e.kind === 'bank'), sig = JSON.stringify(ed); if (sig === S.bankSig) return; const prev = S.bankEd || []; S.bankSig = sig; S.bankEd = JSON.parse(sig);
  const all = prev.concat(ed); if (S.live && all.length) { const a = Math.min(...all.map(e => e.d - 120)), b = Math.max(...all.map(e => e.d + 120)); S.live.stripRange = S.live.stripRange ? [Math.min(S.live.stripRange[0], a), Math.max(S.live.stripRange[1], b)] : [a, b]; } }
function floorsSync(live) { banksSync(); if (!S.floorAuto || typeof RGMASK === 'undefined') return; const ed = S.edits.filter(e => e.kind === 'floor').map(e => ({ d0: e.d0, d1: e.d1, type: e.type, len: e.len, irr: e.irr })), sig = JSON.stringify(ed);
  if (sig === S.floorSig) return; const prev = S.floorEd || [], all = prev.concat(ed); RGMASK.setFloors(S.floorAuto.start, S.floorAuto.pts, ed); S.floorSig = sig; S.floorEd = ed;
  if (live && S.live && all.length) { const a = Math.min(...all.map(e => e.d0 - (e.len || 0) / 2 - 10)), b = Math.max(...all.map(e => e.d1 + (e.len || 0) / 2 + 10)); S.live.stripRange = S.live.stripRange ? [Math.min(S.live.stripRange[0], a), Math.max(S.live.stripRange[1], b)] : [a, b]; }
  if (typeof floorInfo === 'function') floorInfo(false); }
// cambió la lista de ediciones (botones, lista, deshacer): en vivo si se puede, si no, regenerar
function editsChanged() {
  floorsSync(true);
  if (!S.live || !S.result || S.result.mode !== 'route' || !PV.byMesh) { applyEdits(); return; }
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
  const r = edR(); if (!r || !S.sel || ED.tool === 'place') return [];
  const e = edTarget(), kind = ED_KIND[ED.tool], s = S.sel, out = [];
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
    if (kind === 'ruts') G('up', mid, (e ? e.sep ?? 1.56 : 1.56) / 2, 1.0, (e0, x, e) => { e.D = Math.max(0.02, Math.min(0.4, (e0.D ?? 0.14) - x)); }, 'Profundidad de los huellones: bajala para hundirlos');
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
    G('along', q.d1, 0, 0.4, (e0, x, e) => { e.d1 = Math.min(r.total, Math.max(e0.d0 + 2, e0.d1 + x)); }, 'Final del tramo');
  } else if (kind === 'jump' && e) {
    const land = e.land != null ? e.land : e.len * 0.3;
    G('up', e.d, 0, 1.6, (e0, x, e) => { e.h = Math.max(0.1, e0.h + x); }, 'Altura del salto');
    G('along', e.d - e.len, 0, 0.4, (e0, x, e) => { e.len = Math.max(3, e0.len - x); }, 'Comienzo de la rampa: más largo = entrada más suave');
    G('along', e.d + land, 0, 0.4, (e0, x, e) => { e.land = Math.max(1, (e0.land != null ? e0.land : e0.len * 0.3) + x); }, 'Recepción: más largo = aterrizaje más suave');
    G('move', e.d, edAt(e.d).hw + 1.2, 0.3, (e0, x, e) => { e.d = edClampD(e0.d + x); }, 'Mover el salto por el camino');
  } else if ((kind === 'bump' || kind === 'pothole' || kind === 'cattle') && e) {
    const sg = kind === 'bump' ? 1 : -1, half = (e.len || 2.6) / 2, mn = kind === 'cattle' ? 1.5 : 1;
    G('up', e.d, 0, 1.2, (e0, x, e) => { e.h = Math.max(kind === 'cattle' ? 0 : 0.02, e0.h + sg * x); if (kind === 'cattle') e.h = Math.min(0.4, e.h); }, kind === 'bump' ? 'Altura de la lomada' : 'Profundidad');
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
  const rect = PV.renderer.domElement.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top; let best = null;
  for (const g of ED.gz) { const s = edScreen(g.pos); if (!s) continue; const d = Math.hypot(s.x - mx, s.y - my); if (d < 16 && (!best || d < best.d)) best = { d, g }; }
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
  edPushUndo();
  let e;
  if (g.cp != null) ED.cpSel = g.cp;
  if (g.locked) { ED.undo.pop(); edHint('Ese punto está bloqueado: desbloquealo en el panel para moverlo.'); edRefresh(); return false; }
  if (g.type === 'plane') { e = { kind: 'shape', d: g.d, dx: 0, dy: 0, r: +$('#dragR').value }; S.edits.push(e); ED.active = e; }
  else { e = edEnsure(); if (!e) { ED.undo.pop(); return false; } }
  const a = edAt(g.d);
  ED.drag = { g, e, e0: JSON.parse(JSON.stringify(e)), p0: g.pos.clone(), T: a.T, N: a.N, src, moved: false };
  return true;
}
function edApplyDrag(x, fine) {
  const D = ED.drag; if (x == null) return;
  if (fine) x = Array.isArray(x) ? x.map(v => v * 0.25) : x * 0.25;
  if (D.g.type === 'up') x = Math.round(x / ED.prec) * ED.prec; // precisión de altura elegida
  if (D.g.type === 'plane') { D.e.dx = +(D.e0.dx + x[0]).toFixed(3); D.e.dy = +(D.e0.dy + x[1]).toFixed(3); }
  else D.g.drag(JSON.parse(JSON.stringify(D.e0)), x, D.e);
  D.moved = true; edSchedule(); edLiveReadout();
}
function edEndDrag() {
  const D = ED.drag; ED.drag = null; if (PV.controls) PV.controls.enabled = true;
  if (!D) return;
  if (!D.moved) { ED.undo.pop(); if (D.g.type === 'plane') { S.edits.splice(S.edits.indexOf(D.e), 1); ED.active = null; } if (D.g.cp != null) { S.sel = { d0: D.g.d, d1: D.g.d }; ED.anchor = D.g.d; selInfo(); drawSel(); } edRefresh(); drawProfile(); return; }
  if (D.e.kind === 'profile') edProfSync(D.e);
  if (D.e.kind === 'shape' && Math.hypot(D.e.dx, D.e.dy) < 0.2) { S.edits.splice(S.edits.indexOf(D.e), 1); ED.active = null; }
  // si la selección era la de la edición, que la siga
  if (D.e.d0 !== undefined && D.e.kind !== 'raise' && D.e.kind !== 'profile') S.sel = { d0: D.e.d0, d1: D.e.d1 };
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
function edSelect(d, extend) {
  const r = edR(); if (!r) return;
  d = edClampD(d);
  if (extend && ED.anchor != null) S.sel = { d0: Math.min(ED.anchor, d), d1: Math.max(ED.anchor, d) };
  else { S.sel = { d0: d, d1: d }; ED.anchor = d; }
  // si hay un salto, lomada, bache o guardaganado ahí, queda elegido para editarlo
  if (ED.tool === 'profile') { const e = edTarget(); ED.cpSel = null; if (e) { ED.active = e; let bk = null; e.pts.forEach((p, k) => { if (Math.abs(p.d - d) < 3 && (bk == null || Math.abs(p.d - d) < Math.abs(e.pts[bk].d - d))) bk = k; }); ED.cpSel = bk; } }
  else if (!extend) {
    const hit = S.edits.filter(e => ['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(e.kind)).find(e => { const [a, b] = edExtent(e); return d >= a && d <= b; });
    if (hit) { ED.active = hit; ED.tool = Object.keys(ED_KIND).find(k => ED_KIND[k] === hit.kind); }
    else if (ED.active && !(ED.active.d0 !== undefined && d >= ED.active.d0 && d <= ED.active.d1)) ED.active = null;
  }
  selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits();
}
function edFocusEdit(e, fly) {
  if (!e || !edR()) return;
  ED.active = e; ED.tool = Object.keys(ED_KIND).find(k => ED_KIND[k] === e.kind) || ED.tool;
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
  const route = !!edR();
  $('#vpanel').style.display = route && ED.panelOn ? '' : 'none'; $('#vprof').style.display = route && ED.panelOn ? '' : 'none';
  $('#editCurves').classList.toggle('on', !!ED.panelOn);
  $('#dragRw').style.display = route && ED.panelOn && ED.tool === 'curve' ? '' : 'none';
  if (!route) { ED.gz = []; if (ED.gzGroup) PV.scene.remove(ED.gzGroup); return; }
  if (light && ED.gz.length) { edPlaceGizmos(); edPanel(true); return; }
  edBuildGizmos(); edPanel(); if (ED.panelOn && $('#viewer').style.display !== 'none') PROF3.draw();
  obRings(); obDrawMini(); const km = $('#navKm'); if (km && S.sel) { km.value = Math.round((S.sel.d0 + S.sel.d1) / 2 / edR().total * 1000); $('#navKmTxt').textContent = ((S.sel.d0 + S.sel.d1) / 2000).toFixed(2) + ' km'; }
}
function edPanel(light) {
  const R = S.result, r = edR(); if (!r || !ED.panelOn) return;
  document.querySelectorAll('#vpTools button').forEach(b => b.classList.toggle('on', b.dataset.tool === ED.tool));
  const s = S.sel, h0 = R.h0;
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
  const e = edTarget(), kind = ED_KIND[ED.tool];
  if (kind === 'place') { obPanel(light); }
  else if (kind === 'profile' && (!light || !ED.drag)) { edProfilePanel(e); }
  else if (!light || !ED.drag) {
    const ps = e && ED_PARAMS[e.kind] ? ED_PARAMS[e.kind](e) : [];
    let html = `<div class="vp-t">${ED_TOOLS.find(t => t[0] === ED.tool)[2]}</div>`;
    if (kind === 'barr') html += `<label class="vp-p">Tipo <select id="vpBarrT">${[['guard', 'Guardarraíl'], ['muro', 'Muro de hormigón'], ['alambre', 'Alambrado'], ['none', 'Quitar barrera']].map(([v, t]) => `<option value="${v}"${(e ? e.tipo : ED.barrTipo || 'guard') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="vp-p">Lado <select id="vpBarrS">${[['both', 'Los dos'], ['L', 'Izquierda'], ['R', 'Derecha']].map(([v, t]) => `<option value="${v}"${(e ? e.side : ED.barrSide || 'both') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'piso') { const v = k => e ? e[k] : ED['piso' + { road: 'Road', cuneta: 'Cun', side: 'Side' }[k]];
      html += `<label class="vp-p">Piso del camino <select id="vpPisoR"><option value="keep">Sin cambiar</option>${$('#surfKey').innerHTML}</select></label>`
        + `<label class="vp-p">Piso de la cuneta <select id="vpPisoC">${Object.entries(PISO_CUN).map(([k, n]) => `<option value="${k}"${(v('cuneta') || 'igual') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`
        + `<label class="vp-p">Lado <select id="vpPisoS">${[['both', 'Los dos'], ['L', 'Izquierda'], ['R', 'Derecha']].map(([k, n]) => `<option value="${k}"${(v('side') || 'both') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`; }
    if (kind === 'estr') html += `<label class="vp-p">Tipo <select id="vpEstrT">${[['puente', 'Puente'], ['tunel', 'Túnel']].map(([v, t]) => `<option value="${v}"${(e ? e.tipo : ED.estrTipo || 'puente') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'jump') html += `<label class="vp-p" title="Loma: sube y baja redondeada (la de siempre). Rampa: despega con el labio. Meseta: rampa, plano arriba y recepción. Progresiva: la recepción termina sin golpe de compresión.">Forma <select id="vpJumpF">${SALTO_FORMA_UI.map(([v, t]) => `<option value="${v}"${((e ? e.forma : ED.saltoForma) || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (kind === 'rasante') html += `<label class="vp-p">Tipo <select id="vpRas">${Object.keys(RAS_DEF).map(k => `<option value="${k}"${(e ? e.type : ED.rasType) === k ? ' selected' : ''}>${RAS_NAME[k]}</option>`).join('')}</select></label>`;
    if (e) {
      html += `<div class="vp-e"><b>${editTxt(e)}</b> <button class="b sm" id="vpDel" title="Eliminar este cambio (Supr)">🗑 Eliminar</button></div>`;
      html += ps.map(([key, name, unit, step, mn, mx]) => { const val = e[key] != null ? e[key] : (key === 'h1' ? e.h : key === 'f0' || key === 'f1' ? 25 : key === 'r' ? 30 : key === 'land' ? e.len * 0.3 : e.kind === 'jump' && typeof saltoEf === 'function' && saltoEf(e) && saltoEf(e)[key] != null ? saltoEf(e)[key] /* labio, recepción, meseta: lo que calcula la app (GEO-07: caché aparte, no en la edición) */ : 0);
        return `<label class="vp-p">${name} <span><input type="number" data-k="${key}" value="${+(+val).toFixed(3)}" step="${step}"${mn != null ? ` min="${mn}"` : ''}${mx != null ? ` max="${mx}"` : ''}> ${unit}</span></label>`; }).join('');
      const tr = edTransInfo(e); if (tr) html += `<div class="mut">${escHtml(tr)}</div>`;
    } else if (['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(kind)) html += `<button class="b wide" id="vpMake">Crear ${ED_TOOLS.find(t => t[0] === ED.tool)[1].slice(2)} acá</button>`;
    else if (kind === 'piso') html += `<button class="b wide" id="vpMake">Aplicar ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'al tramo elegido'}</button>`;
    else if (kind === 'barr') html += `<button class="b wide" id="vpMake">Crear barrera ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'en el tramo elegido'}</button>`;
    else if (kind === 'estr') html += s.d1 - s.d0 < 10 ? '<div class="mut">Marcá un tramo: clic al inicio y Shift+clic al final.</div>' : `<button class="b wide" id="vpMake">Crear ${(ED.estrTipo || 'puente') === 'tunel' ? 'túnel' : 'puente'} en el tramo elegido</button>`;
    else if (kind === 'smooth') html += `<button class="b wide" id="vpMake">Suavizar ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'el tramo elegido'}</button>`;
    else if (kind === 'ruts') html += `<button class="b wide" id="vpMake">Crear huellones ${s.d1 - s.d0 < 10 ? 'alrededor del punto (±25 m)' : 'en el tramo elegido'}</button>`;
    else if (kind === 'shape') html += '<div class="mut">Arrastrá un punto amarillo.</div>';
    else html += '<div class="mut">Arrastrá una manija para crear el cambio.</div>';
    html += `<div class="vp-surf adv"><select id="vpSurf">${$('#surfKey').innerHTML}</select><button class="b sm" id="vpSurfGo">Superficie al tramo</button></div>`;
    $('#vpParams').innerHTML = html;
    $('#vpSurf').value = $('#surfKey').value;
    { const pr = $('#vpPisoR'), pc = $('#vpPisoC'), ps2 = $('#vpPisoS');
      if (pr) { pr.value = (e ? e.road : ED.pisoRoad) || 'keep'; pr.onchange = () => { ED.pisoRoad = pr.value; if (e) { edPushUndo(); e.road = pr.value; editsChanged(); } }; }
      if (pc) pc.onchange = () => { ED.pisoCun = pc.value; if (e) { edPushUndo(); e.cuneta = pc.value; editsChanged(); } };
      if (ps2) ps2.onchange = () => { ED.pisoSide = ps2.value; if (e) { edPushUndo(); e.side = ps2.value; editsChanged(); } }; }
    $('#vpParams').querySelectorAll('input[data-k]').forEach(inp => {
      inp.onfocus = () => { inp._undo = false; };
      inp.oninput = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; if (!inp._undo) { edPushUndo(); inp._undo = true; } e[inp.dataset.k] = v;
        if (e.kind === 'raise' && e.d1 - e.d0 >= 1) { // la altura final sigue a la inicial (tramo horizontal) salvo que el usuario ponga un desnivel
          if (inp.dataset.k === 'h' && !e.man1) { e.h1 = v; const o = $('#vpParams').querySelector('input[data-k="h1"]'); if (o) o.value = v; }
          if (inp.dataset.k === 'h1') e.man1 = Math.abs(v - e.h) > 0.0005; }
        if (e.d1 !== undefined && e.d1 < e.d0) [e.d0, e.d1] = [e.d1, e.d0]; edSchedule(); clearTimeout(ED.commitT); ED.commitT = setTimeout(() => { liveCommit(); }, 350); };
    });
    const del = $('#vpDel'); if (del) del.onclick = () => edDelete(e);
    const bt = $('#vpBarrT'), bs = $('#vpBarrS'), et = $('#vpEstrT');
    if (bt) bt.onchange = () => { ED.barrTipo = bt.value; if (e) { edPushUndo(); e.tipo = bt.value; editsChanged(); } };
    if (bs) bs.onchange = () => { ED.barrSide = bs.value; if (e) { edPushUndo(); e.side = bs.value; editsChanged(); } };
    if (et) et.onchange = () => { ED.estrTipo = et.value; if (e) { edPushUndo(); e.tipo = et.value; editsChanged(); } else edPanel(); };
    const jf = $('#vpJumpF'); if (jf) jf.onchange = () => { ED.saltoForma = jf.value || undefined; if (e) { edPushUndo(); if (jf.value) e.forma = jf.value; else delete e.forma; editsChanged(); } edPanel(); };
    const ras = $('#vpRas'); if (ras) ras.onchange = () => { ED.rasType = ras.value; if (e) { edPushUndo(); const d = e.d; for (const k of ['h', 'lenIn', 'top', 'lenOut', 'pIn', 'pOut', 'round', 'n', 'wl']) delete e[k]; Object.assign(e, RAS_DEF[ras.value], { type: ras.value, d }); editsChanged(); } else edPanel(); };
    const mk = $('#vpMake'); if (mk) mk.onclick = () => { edPushUndo(); const ne = edMake(kind); S.edits.push(ne); ED.active = ne; editsChanged(); };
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
  if (e.kind === 'ruts') return `${(Math.max(0, e.d1 - e.d0)).toFixed(0)} m · huellas de ${Math.round((e.rw ?? 0.23) * 100)} cm a ${(+(e.sep ?? 1.56)).toFixed(2)} m · transición ${(+(e.ramp ?? 15)).toFixed(0)} m · irregularidad ${(+(e.irr ?? 0.4)).toFixed(2)}`;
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
  edPushUndo(); S.edits.splice(S.edits.indexOf(e), 1); if (ED.active === e) ED.active = null; editsChanged();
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
    else { const a = Math.min(P.down, d), b = Math.max(P.down, d); ED.anchor = P.down; S.sel = { d0: a, d1: tiny ? a : b }; if (ED.active && !(ED.active.d0 !== undefined && Math.abs(ED.active.d0 - a) < 1.5)) ED.active = null; selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits(); }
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
    const half = Math.max(ED.tool === 'profile' ? Math.max(40, ED.cpSpacing * 9) : 120, (Math.max(S.sel.d1, ext[1]) - Math.min(S.sel.d0, ext[0])) / 2 * 1.35 + 40);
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
// modo simple (03/12, Lucas: "UI fácil, sin tantas cosas técnicas"): las herramientas finas quedan solo en modo avanzado
const ED_ADV = new Set(['profile', 'rasante', 'bank', 'cattle', 'smooth', 'ruts']);
$('#vpTools').innerHTML = ED_TOOLS.map(([k, name, tip]) => `<button class="b${ED_ADV.has(k) ? ' adv' : ''}" data-tool="${k}" title="${tip}">${name}</button>`).join('');
$('#vpTools').querySelectorAll('button').forEach(b => b.onclick = () => {
  const t = b.dataset.tool; ED.tool = t; if (ED.active && ED.active.kind !== ED_KIND[t]) ED.active = null;
  // salto, lomada, bache, guardaganado: se crean al tocar la herramienta (en el punto elegido)
  if (S.sel && ['jump', 'bump', 'pothole', 'cattle', 'rasante'].includes(t) && !edTarget()) { edPushUndo(); const e = edMake(ED_KIND[t]); S.edits.push(e); ED.active = e; editsChanged(); return; }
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
    if (ED.tool === 'place') {   // objetos: pintar árboles o arrastrar el objeto elegido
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
    if (OB.active()) { OB.onMove(ev); return; }
    if (edOn() && ED.tool === 'place' && !ev.buttons) { OB.hover(ev); return; }
    if (!edOn() || ev.buttons) return;
    const g = edPickGizmo(ev); if (g !== ED.hover) { ED.hover = g; el.style.cursor = g ? 'grab' : ''; edHint(g ? g.tip : ''); if (PV.invalidate) PV.invalidate(2); }
  });
  el.addEventListener('pointerup', ev => {
    if (ED.drag && ED.drag.src === '3d') { edEndDrag(); el.style.cursor = ''; edHint(''); return; }
    if (OB.active()) { OB.onUp(ev, false); PV.controls.enabled = true; down = null; return; }
    const isClick = down && down.b === 0 && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5;
    if (isClick && edOn() && ED.tool === 'place' && !PV.drive) { OB.onUp(ev, true); down = null; return; }
    // clic sin arrastrar sobre el camino = elegir
    if (down && down.b === 0 && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5 && edR() && !PV.drive) {
      const q = edPickRoad(ev); if (q) edSelect(q.d, ev.shiftKey);
    }
    down = null;
  });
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
    if ((k === 'delete' || k === 'backspace') && ED.active) { ev.preventDefault(); edDelete(ED.active); return; }
    if (k === 'escape' && ED.tool === 'place' && OB.sel) { OB.sel = null; obRings(); obPanel(); return; }
    if (k === 'escape') { S.sel = null; ED.active = null; selInfo(); drawSel(); drawProfile(); edRefresh(); edBuildSelMesh(); return; }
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
  tog('#profBtn', 'prof', v => { $('#viewer').classList.toggle('noprof', !v); if (v) setTimeout(drawProfile, 0); }, true);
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
