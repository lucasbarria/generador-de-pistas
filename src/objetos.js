// ===== Objetos puestos a mano en la vista 3D =====
// Árboles (de a uno o con pincel), casas, galpones, personas, público, piedras, puentes y lagos, en cualquier lugar.
// Se guardan en S.placed con su latitud/longitud (así siguen en su lugar aunque se regenere el tramo) y se arman
// como mallas aparte (m.placed): agregar o mover algo no rehace el camino ni el terreno (salvo los lagos, que
// cavan el terreno solo en su zona). La goma también saca árboles automáticos y deja la zona marcada sin árboles.

var OB = {
  type: 'select', species: 'selva', hMin: 9, hMax: 20, radius: 12, density: 6, sel: null,
  paint: null, move: null, pending: false, ring: null, selRing: null, lastPaint: 0, clearXY: [],
};
const OB_TYPES = [
  ['select', '👆 Elegir / mover', 'Clic sobre un objeto o árbol para elegirlo; arrastralo para moverlo. Supr lo borra.'],
  ['brush', '🌳 Pincel de árboles', 'Arrastrá sobre el terreno para llenar de árboles (radio y densidad abajo).'],
  ['erase', '🧽 Goma de árboles', 'Arrastrá para borrar árboles: los puestos a mano y los automáticos (esa zona queda sin árboles automáticos).'],
  ['tree', '🌲 Un árbol', 'Clic donde quieras un árbol.'],
  ['house', '🏠 Casa', 'Clic para poner una casa.'],
  ['shed', '🏚 Galpón', 'Clic para poner un galpón.'],
  ['person', '🧍 Persona', 'Clic para poner una persona.'],
  ['crowd', '👥 Público', 'Clic para poner un grupo de espectadores.'],
  ['rock', '🪨 Piedra', 'Clic para poner una piedra grande (se choca).'],
  ['sign', '🪧 Cartel', 'Clic para poner un cartel (curva, peligro, km, publicidad o texto propio). Cerca del camino mira a los autos que vienen.'],
  ['tape', '🎗 Cinta', 'Clic para poner una cinta de público (roja y blanca) con estacas; después ajustá largo y giro.'],
  // 09/12 (Lucas: "alcantarillas, árboles caídos o cortados, carteles y demás debería poder ponerlos yo")
  ['fence', '🪵 Alambrado', 'Clic donde empieza el tramo de alambrado (postes de madera cada 3 m, 5 hilos); después ajustá largo y giro. Va donde vos quieras, no sigue el camino.'],
  ['gate', '🚪 Tranquera', 'Clic para poner una tranquera de madera de 3,5 m entre dos postes (largo editable).'],
  ['culvert', '🕳 Alcantarilla', 'Clic sobre el camino: pone las dos cabeceras de hormigón con el caño a los costados, cruzando el camino.'],
  ['stump', '🪓 Tocón (árbol cortado)', 'Clic para poner un tocón de árbol cortado (se choca).'],
  ['cone', '🔶 Cono', 'Clic para poner un cono.'],
  ['nat', '🪵 Naturaleza', 'Clic para poner un elemento natural (elegí abajo: tronco, ramas, arbusto, calafate, roca semienterrada, piedras o montículo).'],
  ['scatter', '🎲 Ambientación', 'Reparte elementos naturales a lo largo del camino, en grupos irregulares, con una semilla (misma semilla = mismo resultado).'],
  ['bridge', '🌉 Puente', 'Clic en el centro del puente; después ajustá largo, ancho, altura y giro.'],
  ['lake', '💧 Lago', 'Clic en el centro del lago: se cava el terreno y se llena de agua.'],
];
const OB_SPECIES = { selva: 'Selva / yungas (alto, tupido)', mixto: 'Mixto', lenga: 'Hoja ancha (lenga, ñire)', pino: 'Pinos', arbusto: 'Arbustos y monte bajo' };
// 06/12 (Lucas, spec objetos): catálogo extensible de elementos naturales. [nombre, choca, zona preferida]
// Para sumar uno nuevo: una entrada acá + su malla en natMesh() (obMeshes). Los que chocan van a mallas *WALL.
const NAT_T = { tronco: ['Tronco caído', 1, 'talud'], ramas: ['Ramas', 0, 'cuneta'], arbusto: ['Arbusto', 0, 'campo'], calafate: ['Calafate', 0, 'talud'],
  roca: ['Roca semienterrada', 1, 'talud'], raices: ['Raíces expuestas', 0, 'talud'], charco: ['Charco', 0, 'cuneta'], piedras: ['Grupo de piedras', 0, 'cuneta'], monticulo: ['Montículo de tierra', 0, 'campo'] };
const NAT_ZONA = { cuneta: 'Cuneta', talud: 'Talud', campo: 'Campo', auto: 'La de cada tipo' };
const OB_NAME = { fence: 'Tramo de alambrado', gate: 'Tranquera', culvert: 'Alcantarilla', stump: 'Tocón', nat: 'Elemento natural', tree: 'Árbol', house: 'Casa', shed: 'Galpón', person: 'Persona', crowd: 'Público', rock: 'Piedra', bridge: 'Puente', lake: 'Lago', sign: 'Cartel', tape: 'Cinta', cone: 'Cono', clear: 'Zona sin árboles' };

// ---------- carteles: una sola textura (atlas) con los fijos y los textos propios ----------
const SIGN_T = {
  curvaI: ['Curva a la izquierda', 0], curvaD: ['Curva a la derecha', 1], dobleI: ['Curva fuerte izquierda', 2], dobleD: ['Curva fuerte derecha', 3],
  peligro: ['Peligro', 4], baden: ['Badén', 5], pare: ['Pare', 6], sos: ['SOS', 7],
  km: ['Kilómetro', -1], texto: ['Letrero con texto', -1], public: ['Publicidad', -1],
  // 09/12 (Lucas): señales de rutas provinciales (Anexo L Ley 24.449 / Manual de Señalamiento Vertical DNV 2017):
  // preventivas = rombo amarillo con símbolo negro, lado 0,75 m, borde inferior a 1,30–1,50 m de la calzada;
  // CHEVRON P.2.3 = placa vertical de fondo blanco (o amarillo, muy común en rutas provinciales) con flecha negra.
  rCurvaD: ['Rombo · curva a la derecha (P.7)', 12, 'rombo'], rCurvaI: ['Rombo · curva a la izquierda (P.7)', 13, 'rombo'],
  rCerradaD: ['Rombo · curva cerrada derecha (P.4)', 14, 'rombo'], rCerradaI: ['Rombo · curva cerrada izquierda (P.4)', 15, 'rombo'],
  rContraD: ['Rombo · contracurva derecha (P.7b)', 16, 'rombo'], rContraI: ['Rombo · contracurva izquierda (P.7b)', 17, 'rombo'],
  rSinuoso: ['Rombo · camino sinuoso (P.8)', 18, 'rombo'], rAtencion: ['Rombo · atención (P.6)', 19, 'rombo'],
  chevD: ['Chevron derecha · blanco (P.2.3)', 20, 'chev'], chevI: ['Chevron izquierda · blanco (P.2.3)', 21, 'chev'],
  chevAD: ['Chevron derecha · amarillo', 22, 'chev'], chevAI: ['Chevron izquierda · amarillo', 23, 'chev'],
};
// casilla del atlas: 0–15 en la grilla de arriba (256 px); 16–23 al fondo (3584–4095)
const signXY = i => i < 16 ? [(i % 4) * 256, Math.floor(i / 4) * 256] : [((i - 16) % 4) * 256, 3584 + Math.floor((i - 16) / 4) * 256];
const SIGN_DEF_TXT = { km: 'KM 1', texto: 'PRUEBA ESPECIAL', public: 'TIERRA DEL FUEGO' };
// SEG3-05: un proyecto manipulado puede traer un cartel con un tipo que no existe (ProyectoValida acepta cualquier texto):
// se trata como «curva a la derecha» (igual que el render) en vez de romper el panel. Prueba: tests/seg3_escape_timeout.test.js.
const signTipo = t => (Object.prototype.hasOwnProperty.call(SIGN_T, t) && SIGN_T[t]) || SIGN_T.curvaD;
const SIGN_W = 1024, SIGN_H = 4096; // 09/12: 2048–4095 = 64 placas de kilómetro (no cuentan en el límite de 8 textos propios)
const KM_MAX = 44, PIPE_XY = [0, 3456], kmNum = txt => { const m = /^\s*KM\s*(\d{1,3})\s*$/i.exec(txt || ''); const n = m ? +m[1] : 0; return n >= 1 && n <= KM_MAX ? n : 0; };
function signSlotsCustom() { // hasta 8 textos distintos (estilo + texto)
  const L = []; for (const o of S.placed) if (o.k === 'sign' && SIGN_T[o.t] && SIGN_T[o.t][1] < 0 && !(o.t === 'km' && kmNum(o.txt || SIGN_DEF_TXT.km))) { const key = o.t + '|' + (o.txt || SIGN_DEF_TXT[o.t]); if (!L.includes(key) && L.length < 8) L.push(key); }
  return L;
}
function signAtlas(custom) {
  const c = document.createElement('canvas'); c.width = SIGN_W; c.height = SIGN_H; const x = c.getContext('2d');
  x.fillStyle = '#8a8d8f'; x.fillRect(0, 0, SIGN_W, SIGN_H);
  const sq = (i, bg, draw) => { const [sx, sy] = signXY(i); x.save(); x.translate(sx, sy); x.fillStyle = bg; x.fillRect(0, 0, 256, 256); draw(); x.restore(); };
  const chev = (dir, n) => () => { x.fillStyle = '#f7f7f2'; for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 70 * dir; x.beginPath(); x.moveTo(128 + o + 50 * dir, 40); x.lineTo(128 + o - 30 * dir, 128); x.lineTo(128 + o + 50 * dir, 216); x.lineTo(128 + o + 10 * dir, 216); x.lineTo(128 + o - 70 * dir, 128); x.lineTo(128 + o + 10 * dir, 40); x.closePath(); x.fill(); } };
  const edge = () => { x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(4, 4, 248, 248); };
  sq(0, '#c8102e', () => { chev(1, 1)(); edge(); }); sq(1, '#c8102e', () => { chev(-1, 1)(); edge(); });
  sq(2, '#c8102e', () => { chev(1, 2)(); edge(); }); sq(3, '#c8102e', () => { chev(-1, 2)(); edge(); });
  const tri = (txt, sz) => () => { x.fillStyle = '#f2f2ef'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#f2c400'; x.strokeStyle = '#c8102e'; x.lineWidth = 16; x.beginPath(); x.moveTo(128, 22); x.lineTo(240, 226); x.lineTo(16, 226); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold ${sz}px Arial, sans-serif`; x.fillText(txt, 128, 160, 170); };
  sq(4, '#fff', tri('!', 120)); sq(5, '#fff', () => { tri('', 10)(); x.strokeStyle = '#111'; x.lineWidth = 12; x.beginPath(); x.moveTo(62, 186); x.quadraticCurveTo(95, 186, 105, 160); x.quadraticCurveTo(128, 120, 151, 160); x.quadraticCurveTo(161, 186, 194, 186); x.stroke(); });
  sq(6, '#f2f2ef', () => { x.fillStyle = '#c8102e'; x.beginPath(); for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; x.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118); } x.closePath(); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 76px Arial, sans-serif'; x.fillText('PARE', 128, 132, 210); });
  sq(7, '#1f5fae', () => { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 110px Arial, sans-serif'; x.fillText('SOS', 128, 135, 230); edge(); });
  sq(8, '#fff', () => { x.fillStyle = '#c8102e'; for (let k = -4; k < 8; k++) { x.beginPath(); x.moveTo(k * 64, 256); x.lineTo(k * 64 + 32, 256); x.lineTo(k * 64 + 32 + 256, 0); x.lineTo(k * 64 + 256, 0); x.closePath(); x.fill(); } }); // cinta
  sq(9, '#ff6a00', () => { x.fillStyle = '#f7f7f2'; x.fillRect(0, 90, 256, 44); x.fillRect(0, 170, 256, 30); });                                                                           // cono
  sq(10, '#7d8083', () => { x.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 0; k < 256; k += 16) x.fillRect(0, k, 256, 3); });                                                             // dorso
  sq(11, '#4c4f52', () => { });                                                                                                                                                              // poste
  for (let n = 1; n <= KM_MAX; n++) { const k = n - 1, sx = (k % 4) * 256, sy = 2048 + Math.floor(k / 4) * 128; // placa verde de Vialidad: "KM" chico arriba, número grande
    x.save(); x.translate(sx, sy); x.fillStyle = '#0d6b3a'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(6, 6, 244, 116);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 30px Arial, sans-serif'; x.fillText('KM', 128, 32); x.font = 'bold 70px Arial, sans-serif'; x.fillText(String(n), 128, 84, 230); x.restore(); }
  // rombos: la placa se arma girada 45° (geometría), así que el símbolo se dibuja girado -45° en la casilla
  const rombo = (i, sym, mir) => sq(i, '#f2c400', () => { x.strokeStyle = '#111'; x.lineWidth = 12; x.strokeRect(9, 9, 238, 238); x.save(); x.translate(128, 128); x.rotate(Math.PI / 4); /* test240: con -45° el símbolo salía acostado */ if (mir) x.scale(-1, 1);
    x.strokeStyle = '#111'; x.fillStyle = '#111'; x.lineWidth = 17; x.lineCap = 'butt'; x.lineJoin = 'miter'; sym(); x.restore(); });
  const head = (tx, ty, a) => { x.beginPath(); x.moveTo(tx + Math.cos(a) * 26, ty + Math.sin(a) * 26); x.lineTo(tx + Math.cos(a + 2.3) * 24, ty + Math.sin(a + 2.3) * 24); x.lineTo(tx + Math.cos(a - 2.3) * 24, ty + Math.sin(a - 2.3) * 24); x.closePath(); x.fill(); };
  const curva = () => { x.beginPath(); x.moveTo(-14, 72); x.lineTo(-14, 6); x.quadraticCurveTo(-14, -40, 22, -52); x.stroke(); head(32, -55, -0.3); };
  const cerrada = () => { x.beginPath(); x.moveTo(-22, 72); x.lineTo(-22, -34); x.lineTo(30, -34); x.stroke(); head(40, -34, 0); };
  const contra = () => { x.beginPath(); x.moveTo(-20, 74); x.bezierCurveTo(-20, 30, 30, 34, 30, 0); x.bezierCurveTo(30, -30, -20, -26, -20, -52); x.stroke(); head(-20, -62, -Math.PI / 2); };
  const sinuoso = () => { x.beginPath(); x.moveTo(-6, 76); x.bezierCurveTo(-40, 50, 34, 34, 0, 8); x.bezierCurveTo(-34, -16, 34, -30, 0, -52); x.stroke(); head(-4, -62, -Math.PI / 2 - 0.25); };
  rombo(12, curva); rombo(13, curva, true); rombo(14, cerrada); rombo(15, cerrada, true); rombo(16, contra); rombo(17, contra, true); rombo(18, sinuoso);
  rombo(19, () => { x.fillRect(-9, -58, 18, 78); x.beginPath(); x.arc(0, 44, 11, 0, 6.3); x.fill(); });
  const chevP = (i, bg, mir) => sq(i, bg, () => { x.save(); x.translate(128, 128); if (mir) x.scale(-1, 1); x.fillStyle = '#111'; x.beginPath(); x.moveTo(-58, -92); x.lineTo(-8, -92); x.lineTo(58, 0); x.lineTo(-8, 92); x.lineTo(-58, 92); x.lineTo(8, 0); x.closePath(); x.fill(); x.restore(); x.strokeStyle = '#111'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 250); });
  { const [px, py] = PIPE_XY; x.fillStyle = '#9a9890'; x.fillRect(px, py, 256, 128); const g = x.createRadialGradient(px + 128, py + 64, 4, px + 128, py + 64, 60); g.addColorStop(0, '#050505'); g.addColorStop(0.8, '#1a1917'); g.addColorStop(1, '#55534d'); x.fillStyle = g; x.beginPath(); x.ellipse(px + 128, py + 64, 60, 60, 0, 0, 6.3); x.fill(); } // boca de caño de alcantarilla
  chevP(20, '#f7f7f2'); chevP(21, '#f7f7f2', true); chevP(22, '#f2c400'); chevP(23, '#f2c400', true);
  custom.forEach((key, i) => {
    const [t, ...rest] = key.split('|'), txt = rest.join('|'), sx = (i % 2) * 512, sy = 1024 + Math.floor(i / 2) * 256;
    const st = t === 'km' ? ['#0d6b3a', '#fff', '#fff'] : t === 'public' ? ['#f2c400', '#13284b', '#13284b'] : ['#f7f7f2', '#111', '#111'];
    x.save(); x.translate(sx, sy); x.fillStyle = st[0]; x.fillRect(0, 0, 512, 256); x.strokeStyle = st[2]; x.lineWidth = 10; x.strokeRect(10, 10, 492, 236);
    if (t === 'public') { x.fillStyle = '#c8102e'; x.fillRect(10, 196, 492, 50); }
    x.fillStyle = st[1]; x.textAlign = 'center'; x.textBaseline = 'middle';
    const words = txt.toUpperCase().split(/\s+/), lines = []; let cur = '';
    x.font = 'bold 80px Arial, sans-serif';
    for (const w of words) { const t2 = cur ? cur + ' ' + w : w; if (x.measureText(t2).width > 460 && cur) { lines.push(cur); cur = w; } else cur = t2; } if (cur) lines.push(cur);
    const n = Math.min(3, lines.length), fs = n === 1 ? 96 : n === 2 ? 72 : 54, top = (t === 'public' ? 103 : 128) - (n - 1) * fs * 0.55;
    x.font = `bold ${fs}px Arial, sans-serif`; for (let k = 0; k < n; k++) x.fillText(lines[k], 256, top + k * fs * 1.1, 470);
    x.restore();
  });
  return c;
}
const signUV = i => { const [sx, sy] = signXY(i), m = 3; return [(sx + m) / SIGN_W, (sx + 256 - m) / SIGN_W, 1 - (sy + 256 - m) / SIGN_H, 1 - (sy + m) / SIGN_H]; };
const signUVk = n => { const k = n - 1, sx = (k % 4) * 256, sy = 2048 + Math.floor(k / 4) * 128, m = 3; return [(sx + m) / SIGN_W, (sx + 256 - m) / SIGN_W, 1 - (sy + 128 - m) / SIGN_H, 1 - (sy + m) / SIGN_H]; };
const signUVpipe = () => { const [sx, sy] = PIPE_XY, m = 3; return [(sx + 64 + m) / SIGN_W, (sx + 192 - m) / SIGN_W, 1 - (sy + 128 - m) / SIGN_H, 1 - (sy + m) / SIGN_H]; };
const signUVc = i => { const sx = (i % 2) * 512, sy = 1024 + Math.floor(i / 2) * 256, m = 3; return [(sx + m) / SIGN_W, (sx + 512 - m) / SIGN_W, 1 - (sy + 256 - m) / SIGN_H, 1 - (sy + m) / SIGN_H]; };

// ---------- coordenadas ----------
const obXY = o => S.base.P.fwd(o.ll[0], o.ll[1]);
const obLL = (x, y) => { const [la, lo] = S.base.P.inv(x, y); return [+la.toFixed(7), +lo.toFixed(7)]; };
function obGround(ter) {
  const R = ter || (S.result && S.result.ter), B = S.base; if (!R) return (x, y) => B.height(x, y);
  const res = (B.bbox.maxx - B.bbox.minx) / (R.nx - 1), f = Core.terrainHeightFn(R, B.bbox, res);
  return (x, y) => { const h = f(x, y); return h == null ? B.height(x, y) : h; };
}
// lagos para el terreno: el nivel del agua es la parte más baja de la orilla (así el agua nunca queda colgando)
function obLakes(B) {
  OB.clearXY = S.placed.filter(o => o.k === 'clear').map(o => { const [x, y] = B.P.fwd(o.ll[0], o.ll[1]); return [x, y, o.r * o.r]; });
  const L = S.placed.filter(o => o.k === 'lake').map(o => {
    const [x, y] = B.P.fwd(o.ll[0], o.ll[1]); let h = Infinity;
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; h = Math.min(h, B.height(x + Math.cos(a) * (o.r + 3), y + Math.sin(a) * (o.r + 3))); }
    o._h = h; return { x, y, r: o.r, depth: o.depth || 2, bank: 6, h };
  });
  return L.length ? L : null;
}
function obCleared(x, y) { for (const c of OB.clearXY) { const dx = x - c[0], dy = y - c[1]; if (dx * dx + dy * dy < c[2]) return true; } return false; }
function obStats() {
  const c = {}; for (const o of S.placed) if (o.k !== 'clear') c[o.k] = (c[o.k] || 0) + 1;
  return Object.entries(c).map(([k, n]) => `${n} ${(OB_NAME[k] || k).toLowerCase()}${n > 1 ? (k === 'tree' || k === 'sign' ? 'es' : k === 'crowd' || k === 'clear' ? '' : 's') : ''}`).join(', ') || 'ninguno';
}

// ---------- mallas ----------
const OB_ICO = (() => { const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => { const L = Math.hypot(...v); return v.map(c => c / L); });
  return { V, F: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] }; })();
// 09/12 (test249: alambrado y alcantarilla quedaban enterrados en el talud): el terreno base no incluye los
// taludes, cunetas ni bancos del costado del camino (son mallas aparte). Se arma una grilla de 1 m con la altura
// más alta de esas mallas visibles alrededor de los objetos puestos a mano, y los objetos se apoyan en lo que se ve.
// M8-C: rectángulo en planta de una malla, recordado mientras su lista de vértices sea la misma (mismo arreglo y largo)
const OB_BB = new WeakMap();
function obBBox(m) { const c = OB_BB.get(m); if (c && c.v === m.v && c.n === m.v.length) return c.bb;
  let a = Infinity, b = Infinity, cc = -Infinity, d = -Infinity; for (const v of m.v) { if (v[0] < a) a = v[0]; if (v[0] > cc) cc = v[0]; if (v[1] < b) b = v[1]; if (v[1] > d) d = v[1]; }
  const bb = { minx: a, miny: b, maxx: cc, maxy: d }; OB_BB.set(m, { v: m.v, n: m.v.length, bb }); return bb; }
// PHASE41: altura EXACTA del suelo que se ve en (x, y): el triángulo más alto de calzada, costado o terreno que pasa por ese punto (si no hay, base).
// La grilla de cada malla se arma recién cuando se consulta un punto adentro de su rectángulo.
const OB_SUELO = /^(grass|side_|sb_|ditch|verge|bank|weed|tc_|loose|dirt|gravel|cordon|wall|canal|rs_|asphalt|road|mud|clay|snow|ice|stony)/;
function obSueloVisible(base, meshes) {
  const L = (meshes || []).filter(m => !(m.placed || m.physOnly || m.pvHide || m.stones || m.blend) && (OB_SUELO.test(String(m.mat || '')) || m.terrain)).map(m => ({ m, bb: obBBox(m), G: null })), C = 2;
  const grilla = q => { const G = new Map(), V = q.m.v; q.m.f.forEach((t, k) => { const [a, b, c] = t.map(i => V[i]); for (let i = Math.floor(Math.min(a[0], b[0], c[0]) / C); i <= Math.floor(Math.max(a[0], b[0], c[0]) / C); i++) for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / C); j <= Math.floor(Math.max(a[1], b[1], c[1]) / C); j++) { const w = i * 1e6 + j, l = G.get(w); if (l) l.push(k); else G.set(w, [k]); } }); return G; };
  return (x, y) => { let hv = -Infinity; for (const q of L) { if (x < q.bb.minx || x > q.bb.maxx || y < q.bb.miny || y > q.bb.maxy) continue; const V = q.m.v; for (const k of (q.G || (q.G = grilla(q))).get(Math.floor(x / C) * 1e6 + Math.floor(y / C)) || []) { const [a, b, c] = q.m.f[k].map(i => V[i]), D = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(D) < 1e-9) continue;
        const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / D, v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / D; if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue; const h = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]); if (h > hv) hv = h; } }
    return hv > -Infinity ? hv : base(x, y); };
}
function obGroundVis(base, meshes) {
  if (!meshes || !meshes.length || !S.placed.length) return base;
  // Abajo: la altura es la del vértice MÁS ALTO en ±1,5 m; al lado de una cuneta o un talud, lo puesto queda en el aire. Proyectos nuevos: la exacta.
  if (typeof relieveV2 === 'function' && relieveV2()) return obSueloVisible(base, meshes);
  const P = S.placed.map(o => { const [x, y] = obXY(o), r = (o.len || o.w || o.r || 10) + 8; return [x, y, r]; });
  const near = (x, y) => P.some(([px, py, r]) => Math.abs(x - px) < r && Math.abs(y - py) < r), G = new Map();
  // M8-C (20/12): una malla cuyo rectángulo no toca el cuadrado de ningún objeto no tiene vértices «cerca»: se salta sin recorrer
  // sus vértices (antes se recorrían todos los del tramo en cada movimiento del mouse). Mismo resultado.
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; for (const [px, py, r] of P) { bx0 = Math.min(bx0, px - r); bx1 = Math.max(bx1, px + r); by0 = Math.min(by0, py - r); by1 = Math.max(by1, py + r); }
  const toca = bb => !(bb.maxx < bx0 || bb.minx > bx1 || bb.maxy < by0 || bb.miny > by1) && P.some(([px, py, r]) => !(bb.maxx <= px - r || bb.minx >= px + r || bb.maxy <= py - r || bb.miny >= py + r));
  for (const m of meshes) { if (m.placed || m.physOnly || m.pvHide || !/^(grass|side_|sb_|ditch|verge|bank|weed|tc_|loose|dirt|gravel|cordon|wall|canal|rs_|asphalt|road)/.test(String(m.mat || '')) && !m.terrain) continue;
    if (!toca(obBBox(m))) continue;
    for (const v of m.v) { if (!near(v[0], v[1])) continue; const k = Math.round(v[0]) + ',' + Math.round(v[1]), g = G.get(k); if (g == null || v[2] > g) G.set(k, v[2]); } }
  if (!G.size) return base;
  return (x, y) => { const h0 = base(x, y); let hv = -Infinity; const ix = Math.round(x), iy = Math.round(y);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const g = G.get((ix + dx) + ',' + (iy + dy)); if (g != null && g > hv) hv = g; }
    return hv > h0 ? hv : h0; };
}
function obMeshes(B, ter, meshes) {
  const hAt = obGroundVis(obGround(ter), meshes), out = [], seq = {};
  const M = (name, mat, extra) => { const m = Object.assign({ name, mat, v: [], uv: [], f: [], placed: true }, extra || {}); out.push(m); return m; };
  const pool = (key, mk, limit = 48000) => { const l = seq[key] || (seq[key] = []); let m = l[l.length - 1]; if (!m || m.v.length > limit) { m = mk(l.length); l.push(m); } return m; };
  // triángulo orientado hacia afuera de 'inside' (Assetto Corsa no dibuja la cara de atrás)
  const tri = (m, a, b, c, inside) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (inside && nx * ((a[0] + b[0] + c[0]) / 3 - inside[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - inside[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - inside[2]) < 0) [b, c] = [c, b];
    const k = m.v.length; m.v.push(a, b, c); m.uv.push([0, 0], [1, 0], [1, 1]); m.f.push([k, k + 1, k + 2]);
  };
  const quad = (m, a, b, c, d, inside) => { tri(m, a, b, c, inside); tri(m, a, c, d, inside); };
  const box = (m, cx, cy, ang, lx, ly, z0, z1, skipBottom) => { // caja girada: centro, ángulo, medio largo y medio ancho
    const ca = Math.cos(ang), sa = Math.sin(ang), P = (sx, sy, z) => [cx + ca * lx * sx - sa * ly * sy, cy + sa * lx * sx + ca * ly * sy, z], ins = [cx, cy, (z0 + z1) / 2];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = [c[i], c[(i + 1) % 4]]; quad(m, P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1), ins); }
    quad(m, P(-1, -1, z1), P(1, -1, z1), P(1, 1, z1), P(-1, 1, z1), ins);
    if (!skipBottom) quad(m, P(-1, -1, z0), P(1, -1, z0), P(1, 1, z0), P(-1, 1, z0), ins);
  };
  // planos cruzados con textura (árboles y personas), con cara de atrás
  const billboard = (m, x, y, z0, Ht, W, ang, u0, u1) => {
    for (const a of [ang, ang + Math.PI / 2]) {
      const dx = Math.cos(a) * W / 2, dy = Math.sin(a) * W / 2, b = m.v.length;
      m.v.push([x - dx, y - dy, z0], [x + dx, y + dy, z0], [x + dx, y + dy, z0 + Ht], [x - dx, y - dy, z0 + Ht]); m.uv.push([u0, 0], [u1, 0], [u1, 1], [u0, 1]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
      const c = m.v.length; m.v.push([x - dx, y - dy, z0], [x + dx, y + dy, z0], [x + dx, y + dy, z0 + Ht], [x - dx, y - dy, z0 + Ht]); m.uv.push([u0, 0], [u1, 0], [u1, 1], [u0, 1]); m.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]);
    }
  };
  // cara con su propia UV y cara de atrás aparte (vértices separados: en AC no queda negra)
  const face = (m, A, Bq, C, Dq, uv, n) => {
    const [u0, u1, v0, v1] = uv, b = m.v.length; m.v.push(A, Bq, C, Dq); m.uv.push([u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    const ux = Bq[0] - A[0], uy = Bq[1] - A[1], vx = Dq[0] - A[0], vy = Dq[1] - A[1], nz = ux * vy - uy * vx, nn = [uy * (Dq[2] - A[2]) - (Bq[2] - A[2]) * vy, (Bq[2] - A[2]) * vx - ux * (Dq[2] - A[2]), nz];
    if (nn[0] * n[0] + nn[1] * n[1] + nn[2] * n[2] >= 0) m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); else m.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]);
  };
  const custom = signSlotsCustom(), ckey = custom.join('§');
  if (S.placed.some(o => o.k === 'sign' || o.k === 'tape' || o.k === 'cone' || o.k === 'culvert') && (!TEX.bsign || TEX.bsign.__key !== ckey)) {
    TEX.bsign = signAtlas(custom); TEX.bsign.__key = ckey; TEX.bsign.__obj = 1; if (PV.mats && PV.mats.bsign) { try { PV.mats.bsign.map.dispose(); } catch (e) { } delete PV.mats.bsign; }
  }
  const board = (m, x, y, ang, w, z0, z1, uv) => { // plancha mirando hacia 'ang' (dorso gris)
    const ca = Math.cos(ang), sa = Math.sin(ang), tx = -sa * w / 2, ty = ca * w / 2, n = [ca, sa, 0], bx = -ca * 0.03, by = -sa * 0.03;
    face(m, [x - tx, y - ty, z0], [x + tx, y + ty, z0], [x + tx, y + ty, z1], [x - tx, y - ty, z1], uv, n);
    face(m, [x + tx + bx, y + ty + by, z0], [x - tx + bx, y - ty + by, z0], [x - tx + bx, y - ty + by, z1], [x + tx + bx, y + ty + by, z1], signUV(10), [-ca, -sa, 0]);
  };
  // ---------- elementos naturales (06/12): troncos, ramas, arbustos, calafates, rocas semienterradas, piedras, montículos ----------
  const rnd = (sd, k) => { const v = Math.sin(sd * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const matOk = (a, b) => (TEX[a] ? a : b);
  const cyl = (m, A, Bp, r0, r1, seg) => { // tronco/rama: cilindro con tapas, caras hacia afuera
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], dz = Bp[2] - A[2], L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L;
    let px = -uy, py = ux, pz = 0; const pl = Math.hypot(px, py) || 1; px /= pl; py /= pl; const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
    const ring = (C, r) => Array.from({ length: seg }, (_, k) => { const a = k / seg * 2 * Math.PI, c = Math.cos(a) * r, sn = Math.sin(a) * r; return [C[0] + px * c + qx * sn, C[1] + py * c + qy * sn, C[2] + pz * c + qz * sn]; });
    const R0 = ring(A, r0), R1 = ring(Bp, r1), mid = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
    for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; quad(m, R0[k], R0[k2], R1[k2], R1[k], mid); tri(m, A, R0[k2], R0[k], mid); tri(m, Bp, R1[k], R1[k2], mid); } };
  const blob = (m, cx, cy, cz, r, sx, sy, sz, ang, sd) => { const b = m.v.length; // roca: icosaedro deformado (ya enterrado según cz)
    OB_ICO.V.forEach(([X, Y, Z], k) => { const f = r * (0.72 + 0.56 * rnd(sd, k)), lx = X * f * sx, ly = -Z * f * sy, lz = Y * f * sz; m.v.push([cx + lx * Math.cos(ang) - ly * Math.sin(ang), cy + lx * Math.sin(ang) + ly * Math.cos(ang), cz + lz]); m.uv.push([(X + 1) / 2, (Y + 1) / 2]); });
    OB_ICO.F.forEach(([a, bb, c]) => m.f.push([b + a, b + bb, b + c])); };
  const leafy = (m, x, y, z0, Ht, W, ang, n, sd) => { for (let k = 0; k < n; k++) { const a = ang + k * 2.4 + rnd(sd, k) * 0.6, rr = W * 0.3 * rnd(sd, k + 9), px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    billboard(m, px, py, z0 - 0.05, Ht * (0.7 + 0.5 * rnd(sd, k + 3)), W * (0.6 + 0.4 * rnd(sd, k + 5)), a, 0, 0.5); } };
  // spec objetos §4: corteza propia (procedural, sin depender de los árboles de la biblioteca): vetas verticales,
  // grietas oscuras y variación gris-marrón de lenga/ñire seca. 256×512, se repite a lo largo del tronco.
  if (S.placed.some(q => q.k === 'nat' || q.k === 'stump') && !TEX.nbark) { const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), im = g.createImageData(W, H), d = im.data;
    const hs = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, vn = (x, y, gx, gy) => { const fx = x * gx, fy = y * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (ii, jj) => hs(((ii % gx) + gx) % gx, ((jj % gy) + gy) % gy); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / W, v = y / H, fib = vn(u, v, 48, 6) * 0.6 + vn(u, v, 96, 12) * 0.4, crack = Math.pow(1 - Math.abs(vn(u, v, 24, 3) - 0.5) * 2, 10), tone = vn(u, v, 6, 2);
      const L = 0.42 + 0.35 * fib - 0.3 * crack, o = (y * W + x) * 4; d[o] = 255 * L * (0.78 + 0.12 * tone); d[o + 1] = 255 * L * (0.7 + 0.08 * tone); d[o + 2] = 255 * L * 0.6; d[o + 3] = 255; }
    g.putImageData(im, 0, 0); cv.__obj = 1; TEX.nbark = cv; }
  let nLog = 0; const V2R = typeof relieveV2 === 'function' && relieveV2() && typeof Core !== 'undefined' && !!Core.rocaSuelo; // PHASE41
  const natMesh = (o, x, y, h, ang, s) => { const sd = o.sd || 1, t = o.t || 'tronco';
    if (t === 'tronco') { const L = (3 + 2.5 * rnd(sd, 1)) * s, r = (0.14 + 0.1 * rnd(sd, 2)) * s, ca = Math.cos(ang) * L / 2, sa = Math.sin(ang) * L / 2;
      const hA = hAt(x - ca, y - sa), hB = hAt(x + ca, y + sa), m = M(`${9300 + (++nLog)}WALL`, 'nbark');
      cyl(m, [x - ca, y - sa, hA + r * 0.55], [x + ca, y + sa, hB + r * 0.45], r, r * 0.8, 9); // apoyado: ~45 % bajo tierra
      cyl(pool('branch', i => M('OBJECTS_NAT_RAMAS_' + i, 'nbark')), [x + ca * 0.3, y + sa * 0.3, (hA + hB) / 2 + r], [x + ca * 0.45 - sa * 0.25, y + sa * 0.45 + ca * 0.25, (hA + hB) / 2 + r + 0.5 * s], r * 0.35, r * 0.15, 5); }
    else if (t === 'ramas') { const m = pool('branch', i => M('OBJECTS_NAT_RAMAS_' + i, 'nbark'));
      for (let k = 0; k < 4 + Math.floor(3 * rnd(sd, 1)); k++) { const a = ang + rnd(sd, k) * 6.28, L = (0.6 + 1.2 * rnd(sd, k + 5)) * s, ox = (rnd(sd, k + 7) - 0.5) * 1.5 * s, oy = (rnd(sd, k + 8) - 0.5) * 1.5 * s;
        const A = [x + ox, y + oy], Bp = [A[0] + Math.cos(a) * L, A[1] + Math.sin(a) * L]; cyl(m, [...A, hAt(...A) + 0.03], [...Bp, hAt(...Bp) + 0.04 + 0.1 * rnd(sd, k)], 0.035 * s, 0.015 * s, 4); } }
    else if (t === 'arbusto' || t === 'calafate') { const cal = t === 'calafate', m = pool(cal ? 'cala' : 'bush', i => M(`OBJECTS_NAT_${cal ? 'CALAFATE' : 'ARBUSTO'}_${i}`, matOk('leaves', 'tree')));
      leafy(m, x, y, h, (cal ? 1.1 : 1.6) * s, (cal ? 1.3 : 1.8) * s, ang, cal ? 5 : 4, sd);
      if (!cal) for (let k = 0; k < 3; k++) cyl(pool('branch', i => M('OBJECTS_NAT_RAMAS_' + i, 'nbark')), [x, y, h - 0.1], [x + (rnd(sd, k) - 0.5) * 0.6 * s, y + (rnd(sd, k + 4) - 0.5) * 0.6 * s, h + 0.7 * s], 0.04 * s, 0.015 * s, 4); }
    else if (V2R && (t === 'roca' || t === 'piedras')) { const una = (m, px, py, r, sx, ang2, sd2, hund) => Core.rocaSuelo(m, px, py, hAt, r, { sx, sz: 0.8, ang: ang2, sd: sd2, hund }); // PHASE41: apoyadas en el suelo real, con la base enterrada
      if (t === 'roca') una(pool('rockw', i => M(`${9250 + i}WALL`, 'boulder')), x, y, (0.45 + 0.35 * rnd(sd, 1)) * s, 1.25, ang, sd, 0.42);
      else { const N = 5 + Math.floor(5 * rnd(sd, 2)); for (let k = 0; k < N; k++) { const rr = (0.15 + 1.25 * Math.pow(rnd(sd, k + 11), 0.8)) * s, a = rnd(sd, k + 31) * 6.283, r = (0.05 + 0.2 * Math.pow(rnd(sd, k + 20), 2)) * s; // tamaños y lugares sueltos, no una espiral pareja
        una(r > 0.12 ? pool('rockw', i => M(`${9250 + i}WALL`, 'boulder')) : pool('pebbles', i => M('OBJECTS_NAT_PIEDRAS_' + i, 'boulder')), x + Math.cos(a) * rr, y + Math.sin(a) * rr, r, 1 + 0.5 * rnd(sd, k + 41), rnd(sd, k + 51) * 6.283, sd + k * 7, 0.35 + 0.2 * rnd(sd, k + 61)); } } }
    else if (t === 'roca') { const r = (0.45 + 0.35 * rnd(sd, 1)) * s; blob(pool('rockw', i => M(`${9250 + i}WALL`, 'boulder')), x, y, h - r * 0.35, r, 1.25, 1, 0.75, ang, sd); } // ~40 % enterrada
    else if (t === 'piedras') { const m = pool('pebbles', i => M('OBJECTS_NAT_PIEDRAS_' + i, 'boulder'));
      for (let k = 0; k < 5 + Math.floor(5 * rnd(sd, 2)); k++) { const rr = Math.sqrt(rnd(sd, k + 11)) * 1.4 * s, a = k * 2.39996 + ang, px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr, r = (0.08 + 0.2 * Math.pow(rnd(sd, k + 20), 2)) * s;
        blob(m, px, py, hAt(px, py) - r * 0.4, r, 1.2, 1, 0.7, a, sd + k); } }
    else if (t === 'raices') { const m = pool('branch', i => M('OBJECTS_NAT_RAMAS_' + i, 'nbark'));
      for (let k = 0; k < 3 + Math.floor(3 * rnd(sd, 1)); k++) { const a = ang + (rnd(sd, k) - 0.5) * 1.6, L = (0.8 + 1.2 * rnd(sd, k + 3)) * s; let P0 = [x, y, h + 0.25 * s];
        for (let j = 0; j < 3; j++) { const u = (j + 1) / 3, px = x + Math.cos(a + (rnd(sd, k * 7 + j) - 0.5) * 0.6) * L * u, py = y + Math.sin(a + (rnd(sd, k * 7 + j) - 0.5) * 0.6) * L * u, P1 = [px, py, hAt(px, py) + 0.06 * (1 - u)];
          cyl(m, P0, P1, 0.05 * s * (1 - j * 0.25), 0.05 * s * (1 - (j + 1) * 0.25), 5); P0 = P1; } } }
    else if (t === 'charco') { if (!TEX.puddle && typeof puddleCanvas === 'function') TEX.puddle = puddleCanvas(); // se amolda: llena pozos, huellas o cuneta hasta su nivel
      const F2 = typeof aguaFisV2 === 'function' && aguaFisV2(); // PHASE41-B: proyectos nuevos, el agua es sólo visual y llena la forma real del piso (pozos y huellas); la física va en el fondo (aguaFisica)
      const m = M(F2 ? `OBJECTS_AGUA_MANO_${++nWater}` : `${9750 + (++nWater)}${(o.prof ?? 6) > 8 ? 'POOL' : 'PUDDLE'}`, TEX.puddle ? 'puddle' : 'ditchbot'), gAt = typeof aguaGround === 'function' ? aguaGround(globalThis.AGUA_RES, hAt, F2) : hAt;
      if (F2) CHARCOS.hond.set(CHARCOS.clave(o), aguaFillV2(m, x, y, CHARCOS.radioAgua(o), (o.prof ?? 6) / 100, gAt).hondura); // PHASE41-B: sin pasar del desborde; sobre la calzada, en su hueco (CHARCOS)
      else aguaFill(m, x, y, (1.2 + 1.8 * rnd(sd, 1)) * s, (o.prof ?? 6) / 100, gAt); }
    else if (t === 'monticulo') { const m = pool('mound', i => M('OBJECTS_NAT_MONTICULO_' + i, matOk('ditchbot', 'boulder'))), R = (1.2 + 0.8 * rnd(sd, 1)) * s, Hm = (0.2 + 0.25 * rnd(sd, 2)) * s, NR = 4, NA = 12, P = [];
      for (let ir = 0; ir <= NR; ir++) for (let ia = 0; ia < NA; ia++) { const u = ir / NR, a = ia / NA * 2 * Math.PI + ang, rr = R * u * (0.85 + 0.3 * rnd(sd, ia)), px = x + Math.cos(a) * rr * 1.3, py = y + Math.sin(a) * rr;
        P.push([px, py, hAt(px, py) - 0.06 + Hm * Math.pow(Math.cos(u * Math.PI / 2), 2) * (0.85 + 0.3 * rnd(sd, ia + ir * 31))]); }
      const b = m.v.length; for (const q of P) { m.v.push(q); m.uv.push([(q[0] - x) / 2, (q[1] - y) / 2]); }
      for (let ir = 0; ir < NR; ir++) for (let ia = 0; ia < NA; ia++) { const a0 = b + ir * NA + ia, a1 = b + ir * NA + (ia + 1) % NA, b0 = a0 + NA, b1 = a1 + NA; m.f.push([a0, b0, b1], [a0, b1, a1]); } }
  };
  let nWall = 0, nRoad = 0, nWater = 0;
  for (const o of S.placed) {
    if (o.k === 'clear') continue;
    const [x, y] = B.P.fwd(o.ll[0], o.ll[1]), h = hAt(x, y), ang = (o.rot || 0) * D2R, s = o.s || 1;
    if (o.k === 'tree') {
      const m = pool('tree', i => M('TREES_PLACED_' + i, 'tree', { block: 16 }));
      const slot = o.sp, Ht = o.h * s, W = Ht * (slot === 0 ? 0.68 : slot === 2 ? 1.3 : 0.85);
      billboard(m, x, y, h - 0.3, Ht, W, ang, slot / 4, (slot + 1) / 4);
    } else if (o.k === 'person' || o.k === 'crowd') {
      const m = pool('people', i => M('OBJECTS_PEOPLE_' + i, 'people'));
      const list = o.k === 'person' ? [[0, 0, o.v || 0]] : Array.from({ length: o.n || 10 }, (_, i) => { const r = (o.r || 4) * Math.sqrt(((i * 0.618034) % 1)), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r, i]; });
      for (const [dx, dy, v] of list) { const px = x + dx, py = y + dy, slot = Math.abs(v) % 4; billboard(m, px, py, hAt(px, py) - 0.05, 1.75 * s, 0.62 * s, ang + v * 0.7, slot / 4, (slot + 1) / 4); }
    } else if (o.k === 'rock' && V2R) { Core.rocaSuelo(pool('rock', i => M(`${9200 + i}WALL`, 'boulder')), x, y, hAt, 0.6 * s, { sx: 1.2, sz: 0.85, ang, sd: Math.round(o.ll[0] * 1e5) ^ Math.round(o.ll[1] * 1e5), hund: 0.38 }); // PHASE41
    } else if (o.k === 'rock') {
      const m = pool('rock', i => M(`${9200 + i}WALL`, 'boulder')), r = 0.6 * s, b = m.v.length;
      OB_ICO.V.forEach(([X, Y, Z], k) => { const f = r * (0.75 + 0.5 * ((Math.sin(k * 12.9898 + o.ll[0] * 1e5) * 43758.5453) % 1 + 1) % 1); const lx = X * f * 1.2, ly = -Z * f, lz = Y * f * 0.8; m.v.push([x + lx * Math.cos(ang) - ly * Math.sin(ang), y + lx * Math.sin(ang) + ly * Math.cos(ang), h - r * 0.25 + lz]); m.uv.push([(X + 1) / 2, (Y + 1) / 2]); });
      OB_ICO.F.forEach(([a, bb, c]) => m.f.push([b + a, b + bb, b + c]));
    } else if (o.k === 'nat') { natMesh(o, x, y, h, ang, s);
    } else if (o.k === 'house' || o.k === 'shed') {
      const big = o.k === 'shed', L = (big ? 8 : 4.5) * s, Wd = (big ? 5 : 3.5) * s, wallH = (big ? 4.5 : 2.8) * s;
      const ca = Math.cos(ang), sa = Math.sin(ang), P = (u, v) => [x + ca * u - sa * v, y + sa * u + ca * v];
      let lo = Infinity, hi = -Infinity; for (const [u, v] of [[-L, -Wd], [L, -Wd], [L, Wd], [-L, Wd]]) { const g = hAt(...P(u, v)); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      const z0 = lo - 0.3, z1 = hi + wallH, ridge = z1 + (big ? 1.6 : 1.9) * s;
      const walls = M(`${9100 + (++nWall)}WALL`, big ? 'broofs' : 'bwall'); box(walls, x, y, ang, L, Wd, z0, z1, true);
      const roofMat = big ? 'broofs' : ['broofr', 'broofb', 'broofg', 'broofr'][(o.v || 0) % 4], roof = pool('roof_' + roofMat, i => M('OBJECTS_PLACED_ROOF_' + roofMat + '_' + i, roofMat));
      const e = 0.4, A = [...P(-L - e, -Wd - e), z1], Bq = [...P(L + e, -Wd - e), z1], C = [...P(L + e, Wd + e), z1], D = [...P(-L - e, Wd + e), z1], R0 = [...P(-L - e, 0), ridge], R1 = [...P(L + e, 0), ridge];
      const ins = [x, y, z1]; quad(roof, A, Bq, R1, R0, ins); quad(roof, C, D, R0, R1, ins);   // dos aguas (vistas desde arriba y desde abajo)
      quad(roof, A, R0, R1, Bq, [x, y, ridge + 5]); quad(roof, D, C, R1, R0, [x, y, ridge + 5]);
      tri(walls, [...P(-L, -Wd), z1], [...P(-L, Wd), z1], [...P(-L, 0), ridge - 0.05], [x, y, z1]); tri(walls, [...P(L, -Wd), z1], [...P(L, Wd), z1], [...P(L, 0), ridge - 0.05], [x, y, z1]);  // hastiales
    } else if (o.k === 'sign') {
      const m = pool('sign', i => M('OBJECTS_SIGNS_' + i, 'bsign')), post = pool('signpost', i => M('OBJECTS_SIGNPOSTS_' + i, 'brail'));
      const T = signTipo(o.t), ci = T[1] < 0 ? Math.max(0, custom.indexOf(o.t + '|' + (o.txt || SIGN_DEF_TXT[o.t]))) : -1;
      const big = o.t === 'public', w = (big ? 3.2 : T[1] < 0 ? (o.t === 'km' ? 1.0 : 2.0) : 0.9) * s, hb = T[1] < 0 ? w / 2 : w, z0 = h + (big ? 1.2 : o.t === 'km' ? 0.5 : 0.9) * s;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const kn = o.t === 'km' ? kmNum(o.txt || SIGN_DEF_TXT.km) : 0;
      if (T[2] === 'rombo') { // rombo de 0,75 m de lado (diagonal 1,06 m), vértice inferior a 1,40 m
        const ca = Math.cos(ang), sa = Math.sin(ang), dg = 0.75 * Math.SQRT2 * s, zb = h + 1.4 * s, zc = zb + dg / 2, zt = zb + dg, tx = -sa * dg / 2, ty = ca * dg / 2, bx = -ca * 0.03, by = -sa * 0.03;
        face(m, [x, y, zb], [x + tx, y + ty, zc], [x, y, zt], [x - tx, y - ty, zc], signUV(T[1]), [ca, sa, 0]);
        face(m, [x + bx, y + by, zb], [x - tx + bx, y - ty + by, zc], [x + bx, y + by, zt], [x + tx + bx, y + ty + by, zc], signUV(10), [-ca, -sa, 0]);
        box(post, x - ca * 0.06, y - sa * 0.06, ang, 0.04, 0.04, hAt(x, y) - 0.3, zc); continue; }
      if (T[2] === 'chev') { const z1 = h + 1.0 * s; board(m, x, y, ang, 0.6 * s, z1, z1 + 0.75 * s, signUV(T[1])); box(post, x - Math.cos(ang) * 0.06, y - Math.sin(ang) * 0.06, ang, 0.04, 0.04, hAt(x, y) - 0.3, z1 + 0.7 * s); continue; }
      board(m, x, y, ang, w, z0, z0 + hb, kn ? signUVk(kn) : ci >= 0 ? signUVc(ci) : signUV(T[1]));
      const posts = big || w > 1.5 ? [-w * 0.38, w * 0.38] : [0];
      for (const u of posts) { const px = x - sa * u - ca * 0.06, py = y + ca * u - sa * 0.06; box(post, px, py, ang, 0.04, 0.04, hAt(px, py) - 0.3, z0 + hb - 0.05); }
    } else if (o.k === 'tape') {
      const m = pool('sign', i => M('OBJECTS_SIGNS_' + i, 'bsign')), post = pool('tapepost', i => M('OBJECTS_TAPEPOSTS_' + i, 'fpost'));
      const L = (o.len || 20), ca = Math.cos(ang), sa = Math.sin(ang), nSeg = Math.max(1, Math.round(L / 4)), uv = signUV(8);
      const pts = Array.from({ length: nSeg + 1 }, (_, i) => { const u = -L / 2 + L * i / nSeg, px = x + ca * u, py = y + sa * u; return [px, py, hAt(px, py)]; });
      for (let i = 0; i < nSeg; i++) { const [ax, ay, ah] = pts[i], [bx, by, bh] = pts[i + 1], n = [-sa, ca, 0];
        for (const zz of [0.95]) { face(m, [ax, ay, ah + zz], [bx, by, bh + zz], [bx, by, bh + zz + 0.08], [ax, ay, ah + zz + 0.08], uv, n); face(m, [bx, by, bh + zz], [ax, ay, ah + zz], [ax, ay, ah + zz + 0.08], [bx, by, bh + zz + 0.08], uv, [sa, -ca, 0]); } }
      for (const [px, py, ph] of pts) box(post, px, py, ang, 0.03, 0.03, ph - 0.3, ph + 1.1);
    } else if (o.k === 'fence') { // postes de madera cada 3 m y paño de alambre de 5 hilos (fwire, con alfa), siguiendo el terreno
      const post = pool('fpost', i => M('OBJECTS_FENCE_POSTS_' + i, 'fpost')), wire = pool('fwire', i => M('OBJECTS_FENCE_WIRE_' + i, 'fwire'));
      const L = o.len || 60, ca = Math.cos(ang), sa = Math.sin(ang), nSeg = Math.max(1, Math.round(L / 3));
      const pts = Array.from({ length: nSeg + 1 }, (_, i) => { const u = L * i / nSeg, px = x + ca * u, py = y + sa * u; return [px, py, hAt(px, py)]; });
      for (let i = 0; i < nSeg; i++) { const [ax, ay, ah] = pts[i], [bx, by, bh] = pts[i + 1]; face(wire, [ax, ay, ah + 0.05], [bx, by, bh + 0.05], [bx, by, bh + 1.25], [ax, ay, ah + 1.25], [0, 1, 0, 1], [-sa, ca, 0]); face(wire, [bx, by, bh + 0.05], [ax, ay, ah + 0.05], [ax, ay, ah + 1.25], [bx, by, bh + 1.25], [0, 1, 0, 1], [sa, -ca, 0]); }
      pts.forEach(([px, py, ph], i) => box(post, px, py, ang, i % 5 ? 0.05 : 0.08, i % 5 ? 0.05 : 0.08, ph - 0.4, ph + 1.3));
    } else if (o.k === 'gate') { // tranquera de 3,5 m × 1,3 m (10/12: antes 4 m; tranqueras de campo y «tipo Vialidad» del mercado argentino: 2,5–3,5 m) entre dos postes de 15 cm; largo editable
      const post = pool('fpost', i => M('OBJECTS_FENCE_POSTS_' + i, 'fpost')), g = pool('fgate', i => M('OBJECTS_GATE_' + i, 'fgate')), ca = Math.cos(ang), sa = Math.sin(ang), W = (o.len || 3.5) * s;
      const A = [x - ca * W / 2, y - sa * W / 2], B = [x + ca * W / 2, y + sa * W / 2];
      face(g, [A[0], A[1], h + 0.15], [B[0], B[1], h + 0.15], [B[0], B[1], h + 1.45], [A[0], A[1], h + 1.45], [0, 1, 0, 1], [-sa, ca, 0]); face(g, [B[0], B[1], h + 0.15], [A[0], A[1], h + 0.15], [A[0], A[1], h + 1.45], [B[0], B[1], h + 1.45], [1, 0, 0, 1], [sa, -ca, 0]);
      for (const [px, py] of [A, B]) box(post, px - ca * 0.1 * Math.sign(px - x || 1), py, ang, 0.08, 0.08, hAt(px, py) - 0.5, hAt(px, py) + 1.6);
    } else if (o.k === 'culvert') { // alcantarilla: cabecera de hormigón a cada lado del camino con la boca del caño (Ø 0,8 m)
      const conc = pool('bconc', i => M('OBJECTS_PLACED_CULVERT_' + i, 'bconc')), dark = pool('bsign', i => M('OBJECTS_SIGNS_' + i, 'bsign')), ca = Math.cos(ang), sa = Math.sin(ang), half = (o.w || 12) / 2;
      // 10/12: cabecera proporcional al caño (antes fija 2,6 × 1,3 m para Ø 0,8). Referencia: plano de Santa Fe, alas L 1,20 × H 1,20 m para
      // caños de 1,00 m → largo ≈ 2·Ø + 0,4 y alto ≈ Ø + 0,4 (Ø 0,8: 2,0 × 1,2 m). Diámetro editable: 0,6 / 0,8 / 1,0 m.
      const D = Math.max(0.4, Math.min(1.5, o.diam || 0.8)), hl = (2 * D + 0.4) / 2, ht = D + 0.4;
      for (const sd of [-1, 1]) { const cx = x - sa * half * sd, cy = y + ca * half * sd, hz = hAt(cx, cy) - 0.4;
        box(conc, cx, cy, ang, hl, 0.15, hz - 0.3, hz - 0.3 + ht); box(conc, cx - sa * 0.6 * sd, cy + ca * 0.6 * sd, ang, hl + 0.2, 0.45, hz - 0.35, hz - 0.15); // muro y solera
        const ox = cx - sa * 0.16 * sd, oy = cy + ca * 0.16 * sd, r = D / 2, nrm = [-sa * sd, ca * sd, 0];
        face(dark, [ox - ca * r, oy - sa * r, hz - 0.15], [ox + ca * r, oy + sa * r, hz - 0.15], [ox + ca * r, oy + sa * r, hz - 0.15 + D * 0.94], [ox - ca * r, oy - sa * r, hz - 0.15 + D * 0.94], signUVpipe(), nrm); }
    } else if (o.k === 'stump') { const m = pool('stumpw', i => M(`${9250 + i}WALL`, 'nbark')), r = 0.22 * s; // WALL: se choca
      cyl(m, [x, y, h - 0.2], [x + 0.03, y + 0.02, h + 0.45 * s], r * 1.15, r, 10); // eje apenas inclinado: con el eje vertical exacto cyl() arma anillos degenerados
    } else if (o.k === 'cone') {
      const m = pool('sign', i => M('OBJECTS_SIGNS_' + i, 'bsign')), [u0, u1, v0, v1] = signUV(9), r = 0.17 * s, Hc = 0.7 * s, seg = 10, b = m.v.length;
      for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, u = u0 + (u1 - u0) * k / seg; m.v.push([x + Math.cos(a) * r, y + Math.sin(a) * r, h], [x + Math.cos(a) * 0.025, y + Math.sin(a) * 0.025, h + Hc]); m.uv.push([u, v0], [u, v1]); }
      for (let k = 0; k < seg; k++) { const a = b + k * 2; m.f.push([a, a + 2, a + 3], [a, a + 3, a + 1]); }
      box(m, x, y, ang, 0.22 * s, 0.22 * s, h, h + 0.03); // base
    } else if (o.k === 'bridge') {
      const L = (o.len || 20) / 2, Wd = (o.w || 7) / 2, top = (o.top != null ? o.top : h) + (o.lift || 0);
      o._top = top;
      const deck = M(`${9300 + (++nRoad)}ROAD`, 'asphalt'), conc = pool('bconc', i => M('OBJECTS_PLACED_BRIDGE_' + i, 'bconc')), rail = M(`${9100 + (++nWall)}WALL`, 'brail');
      const ca = Math.cos(ang), sa = Math.sin(ang), P = (u, v) => [x + ca * u - sa * v, y + sa * u + ca * v];
      quad(deck, [...P(-L, -Wd), top], [...P(L, -Wd), top], [...P(L, Wd), top], [...P(-L, Wd), top], [x, y, top - 1]);     // calzada (se maneja)
      box(conc, x, y, ang, L, Wd + 0.3, top - 0.7, top - 0.02);                                                              // tablero
      for (const sg of [1, -1]) { const [rx, ry] = P(0, sg * (Wd + 0.15)); box(rail, rx, ry, ang, L, 0.12, top, top + 0.8); }  // barandas
      for (const u of [-L + 0.6, 0, L - 0.6]) for (const v of [-Wd + 0.8, Wd - 0.8]) { const [px, py] = P(u, v), g = hAt(px, py); if (g < top - 1.2) box(conc, px, py, ang, 0.5, 0.5, g - 0.5, top - 0.7); }  // pilares
    } else if (o.k === 'lake') {
      const lvl = (o._h != null ? o._h : h) - 0.12, r = o.r + 0.4, m = M(`${9700 + (++nWater)}WATER`, 'water'), seg = Math.max(24, Math.round(o.r * 1.5));
      m.v.push([x, y, lvl]); m.uv.push([x / 8, y / 8]);
      for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; m.v.push([px, py, lvl]); m.uv.push([px / 8, py / 8]); }
      for (let k = 0; k < seg; k++) m.f.push([0, 1 + k, 1 + (k + 1) % seg]);
    }
  }
  return out.filter(m => m.f.length);
}

// PHASE41-B: hondura que quedó de verdad (proyectos nuevos)
function obCharcoTxt(o) { if (typeof CHARCOS === 'undefined' || !aguaFisV2()) return ''; const h = CHARCOS.hond.get(CHARCOS.clave(o)), p = o.prof ?? 6; if (h == null) return '';
  return `<div class="mut">${h <= 0 ? 'Acá el piso no junta agua (escurre): el charco queda seco. Movelo a un lugar más bajo o a la calzada.' : `Hondura lograda: <b>${(h * 100).toFixed(1).replace('.', ',')} cm</b>${h * 100 < p * 0.9 ? ` de ${p} pedidos: más agua se desbordaría.` : '.'}`}</div>`; }
// ---------- actualización en vivo ----------
function obRefresh() {
  const R = S.result; if (!R || R.mode !== 'route' || !PV.byMesh) return;
  // M8-C (20/12): las mallas de objetos que salen IGUALES (mismo material, vértices, caras, uv y nombre) conservan su malla del visor
  // (no se sacan ni se vuelven a subir); solo se cambian las que cambiaron (mover un árbol: la del grupo de árboles, no las rocas).
  const viejas = R.meshes.filter(m => m.placed);
  R.meshes = R.meshes.filter(m => !m.placed);
  const nm = obMeshes(S.base, R.ter, R.meshes); R.meshes.push(...nm);
  if (typeof edReusar === 'function' && typeof edPasarMalla === 'function') { const re = edReusar(viejas, nm); re.quitar.forEach(pvRemove); for (const [v, m] of re.pares) edPasarMalla(v, m); re.nuevas.forEach(pvAdd); OB.ultRefresh = { nuevas: re.nuevas.length, reusadas: re.reusadas, quitadas: re.quitar.length }; }
  else { viejas.forEach(pvRemove); nm.forEach(pvAdd); }
  obRings(); obDrawMini(); if (PV.invalidate) PV.invalidate(2);
  if (typeof edCharcosVivo === 'function') edCharcosVivo(); // PHASE41-B: un charco nuevo, movido, cambiado o borrado rehace el piso de su lugar
}
function obSchedule() { if (OB.pending) return; OB.pending = true; requestAnimationFrame(() => { OB.pending = false; obRefresh(); obPanel(true); }); }
// el lago cambió: recalcular el terreno solo alrededor de él
function obLakeCommit(rects) {
  const L = S.live; if (!L || !L.terOpts) { obRefresh(); return; }
  L.terOpts.lakes = obLakes(S.base);
  const q = L.dirty || (L.dirty = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity });
  for (const r of rects) { q.minx = Math.min(q.minx, r[0] - r[2] - 8); q.maxx = Math.max(q.maxx, r[0] + r[2] + 8); q.miny = Math.min(q.miny, r[1] - r[2] - 8); q.maxy = Math.max(q.maxy, r[1] + r[2] + 8); }
  liveCommit(); obRefresh();
}
// goma sobre los árboles automáticos (los que armó la generación): se sacan ya y la zona queda marcada
function obClearAuto(x, y, r) {
  const R = S.result; if (!R) return; const r2 = r * r;
  for (const m of R.meshes) {
    if (m.placed || !(m.block || m.blocks) || !(m.mat === 'tree' || m.mat === 'bark' || m.mat === 'lenga' || m.mat === 'leaves')) continue;
    const bb = edMeshBB(m); if (bb.maxx < x - r || bb.minx > x + r || bb.maxy < y - r || bb.miny > y + r) continue;
    let t = false;
    for (const [b, L] of Core.blocksOf(m)) {
      const cx = (m.v[b][0] + m.v[b + 1][0]) / 2, cy = (m.v[b][1] + m.v[b + 1][1]) / 2;
      if ((cx - x) ** 2 + (cy - y) ** 2 > r2) continue;
      if (m.v[b][0] === m.v[b + 2][0] && m.v[b][2] === m.v[b + 2][2]) continue;
      const p0 = m.v[b].slice(); for (let k = 0; k < L; k++) m.v[b + k] = p0.slice(); t = true;
    }
    if (t) pvSync(m);
  }
}

// ---------- pincel ----------
function obSpecies() {
  const r = Math.random(), sp = OB.species;
  if (sp === 'pino') return 0; if (sp === 'lenga') return r < 0.5 ? 1 : 3; if (sp === 'arbusto') return 2;
  if (sp === 'selva') return r < 0.42 ? 1 : r < 0.84 ? 3 : 2;
  return r < 0.3 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 3 : 2;
}
function obPaintAt(x, y, erase) {
  const r = OB.radius, r2 = r * r;
  if (erase) {
    const before = S.placed.length;
    S.placed = S.placed.filter(o => { if (o.k !== 'tree') return true; const [px, py] = obXY(o); return (px - x) ** 2 + (py - y) ** 2 > r2; });
    if (OB.sel && !S.placed.includes(OB.sel)) OB.sel = null;
    const ll = obLL(x, y), near = S.placed.find(o => o.k === 'clear' && Math.hypot(...(([a, b]) => [a - x, b - y])(obXY(o))) < r * 0.4);
    if (!near) S.placed.push({ k: 'clear', ll, r }); else near.r = Math.max(near.r, r);
    OB.clearXY = S.placed.filter(o => o.k === 'clear').map(o => { const [cx, cy] = obXY(o); return [cx, cy, o.r * o.r]; });
    if (!(typeof arbGoma === 'function' && arbGoma(x, y, r))) obClearAuto(x, y, r); // UX M5: con el bosque identificado salen enteros (también del KN5) y ↶ los devuelve
    return S.placed.length !== before || true;
  }
  // densidad: árboles cada 100 m². Se completa lo que falta dentro del círculo, separados al menos 1,6 m
  const want = Math.round(OB.density * Math.PI * r2 / 100), inside = [];
  for (const o of S.placed) if (o.k === 'tree') { const [px, py] = obXY(o); if ((px - x) ** 2 + (py - y) ** 2 < r2) inside.push([px, py]); }
  const road = Core.roadDistFn(S.result.res.segs, true);
  let add = want - inside.length, tries = add * 6;
  while (add > 0 && tries-- > 0) {
    const a = Math.random() * Math.PI * 2, d = r * Math.sqrt(Math.random()), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (inside.some(q => (q[0] - px) ** 2 + (q[1] - py) ** 2 < 2.6)) continue;
    if (road(px, py, 4) < 0.6) continue; // nunca arriba del camino
    const sp = obSpecies(), hMin = sp === 2 ? 1.2 : OB.hMin, hMax = sp === 2 ? 3 : OB.hMax;
    S.placed.push({ k: 'tree', ll: obLL(px, py), sp, h: +(hMin + Math.random() * (hMax - hMin)).toFixed(1), rot: Math.round(Math.random() * 180) });
    inside.push([px, py]); add--;
  }
  return true;
}

// ---------- interacción ----------
function obHit(ev) {
  const rc = edRay(ev), list = [];
  for (const [m, mesh] of PV.byMesh) if (m.terrain || m.route || m.side || (m.placed && m.mat === 'asphalt')) list.push(mesh);
  const h = rc.intersectObjects(list, false)[0]; return h ? { x: h.point.x, y: -h.point.z, h: h.point.y } : null;
}
function obNear(ev, maxPx) {
  const rect = PV.renderer.domElement.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top, hAt = obGround(); let best = null;
  for (const o of S.placed) {
    if (o.k === 'clear') continue;
    const [x, y] = obXY(o), z = o.k === 'bridge' && o._top != null ? o._top : hAt(x, y) + (o.k === 'tree' ? 1.5 : 0.8), s = edScreen(v3(x, y, z)); if (!s) continue;
    const d = Math.hypot(s.x - mx, s.y - my); if (d < maxPx && (!best || d < best.d)) best = { d, o };
  }
  return best && best.o;
}
function obNew(type, p) {
  const ll = obLL(p.x, p.y), cam = PV.camera.position, yaw = Math.round(Math.atan2(-(cam.z) - p.y, cam.x - p.x) / D2R + 90);
  if (type === 'tree') { const sp = obSpecies(); return { k: 'tree', ll, sp, h: sp === 2 ? 2 : +(OB.hMin + Math.random() * (OB.hMax - OB.hMin)).toFixed(1), rot: Math.round(Math.random() * 180) }; }
  if (type === 'house' || type === 'shed') return { k: type, ll, rot: yaw, s: 1, v: Math.floor(Math.random() * 4) };
  if (type === 'person') return { k: 'person', ll, rot: yaw, s: 1, v: Math.floor(Math.random() * 4) };
  if (type === 'crowd') return { k: 'crowd', ll, rot: yaw, s: 1, n: 12, r: 4 };
  if (type === 'rock') return { k: 'rock', ll, rot: Math.round(Math.random() * 360), s: 1.5 };
  if (type === 'bridge') { // a lo largo del camino si se pone cerca, si no mirando desde la cámara
    const q = edNearestD(p.x, p.y), a = q.dist < 30 ? edAt(q.d) : null;
    return { k: 'bridge', ll, rot: a ? Math.round(Math.atan2(a.T[1], a.T[0]) / D2R) : yaw - 90, len: 24, w: a ? +(a.hw * 2 + 1).toFixed(1) : 7, top: +p.h.toFixed(2), lift: 0 };
  }
  if (type === 'lake') return { k: 'lake', ll, r: 15, depth: 2 };
  if (type === 'sign' || type === 'tape') { // cerca del camino: al costado, mirando a los que vienen (o a lo largo, la cinta)
    const q = edNearestD(p.x, p.y), a = q.dist < 30 ? edAt(q.d) : null, ta = a ? Math.atan2(a.T[1], a.T[0]) / D2R : null;
    if (type === 'tape') return { k: 'tape', ll, rot: ta != null ? Math.round(ta) : yaw - 90, len: 20 };
    const t = OB.signT || 'curvaD'; return { k: 'sign', ll, t, txt: signTipo(t)[1] < 0 ? SIGN_DEF_TXT[t] : undefined, rot: ta != null ? Math.round(ta + 180) : yaw, s: 1 };
  }
  if (type === 'cone') return { k: 'cone', ll, rot: 0, s: 1 };
  if (type === 'fence' || type === 'gate' || type === 'culvert') { const q = edNearestD(p.x, p.y), a = q.dist < 40 ? edAt(q.d) : null, ta = a ? Math.atan2(a.T[1], a.T[0]) / D2R : yaw - 90;
    if (type === 'fence') return { k: 'fence', ll, rot: Math.round(ta), len: 60 };
    if (type === 'gate') return { k: 'gate', ll, rot: Math.round(ta), s: 1 };
    return { k: 'culvert', ll: a ? obLL(a.x, a.y) : ll, rot: Math.round(ta), w: a ? +(a.hw * 2 + 5).toFixed(1) : 12 }; }
  if (type === 'stump') return { k: 'stump', ll, rot: Math.round(Math.random() * 360), s: +(0.8 + Math.random() * 0.5).toFixed(2) };
  if (type === 'nat') return { k: 'nat', t: OB.natT || 'tronco', ll, rot: Math.round(Math.random() * 360), s: +(0.8 + Math.random() * 0.5).toFixed(2), sd: Math.floor(Math.random() * 1e6) };
  return null;
}
OB.onDown = ev => {
  if (ED.tool !== 'place' || !S.result) return false;
  if (typeof arbAbajo === 'function' && arbAbajo(ev)) return true; // UX M5: arrastrar el árbol automático elegido
  if (OB.type === 'brush' || OB.type === 'erase') {
    const p = obHit(ev); if (!p) return false;
    edPushUndoPlaced(); OB.paint = { erase: OB.type === 'erase' || ev.shiftKey }; obPaintAt(p.x, p.y, OB.paint.erase); obSchedule(); return true;
  }
  if (OB.type === 'select' && OB.sel && obNear(ev, 24) === OB.sel) {
    const [x, y] = obXY(OB.sel), p = obHit(ev); if (!p) return false;
    edPushUndoPlaced(); OB.move = { o: OB.sel, dx: x - p.x, dy: y - p.y, lake0: OB.sel.k === 'lake' ? [x, y, OB.sel.r] : null, moved: false }; return true;
  }
  return false;
};
OB.onMove = ev => {
  if (typeof ARB !== 'undefined' && ARB.mov) { arbMueve(ev); return; } // UX M5
  if (OB.paint) { const now = performance.now(); if (now - OB.lastPaint < 35) return; OB.lastPaint = now; const p = obHit(ev); if (p) { obPaintAt(p.x, p.y, OB.paint.erase || ev.shiftKey); obSchedule(); obRings(p); } return; }
  if (OB.move) { const p = obHit(ev); if (!p) return; OB.move.o.ll = obLL(p.x + OB.move.dx, p.y + OB.move.dy); if (OB.move.o.k === 'bridge') OB.move.o.top = +p.h.toFixed(2); OB.move.moved = true; obSchedule(); return; }
};
OB.hover = ev => {
  if (ED.tool !== 'place') { if (OB.ring) OB.ring.visible = false; return; }
  const p = (OB.type === 'brush' || OB.type === 'erase' || OB.type === 'lake') ? obHit(ev) : null; obRings(p);
  const near = OB.type === 'select' ? obNear(ev, 24) : null;
  PV.renderer.domElement.style.cursor = near && near === OB.sel ? 'move' : OB.type === 'select' ? (near ? 'pointer' : '') : OB.type === 'brush' || OB.type === 'erase' ? 'crosshair' : 'copy';
};
OB.active = () => !!(OB.paint || OB.move || (typeof ARB !== 'undefined' && ARB.mov));
OB.onUp = (ev, click) => {
  if (typeof ARB !== 'undefined' && ARB.mov) { arbArriba(ev); return true; } // UX M5
  if (OB.paint) { if (OB.paint.erase && typeof arbGoma === 'function') arbGoma(0, 0, 0, true); OB.paint = null; obRefresh(); obPanel(); saveSoon(); return true; }
  if (OB.move) { const mv = OB.move; OB.move = null; if (!mv.moved) { ED.undo.pop(); return true; } if (mv.o.k === 'lake') { const [x, y] = obXY(mv.o); obLakeCommit([mv.lake0, [x, y, mv.o.r]]); } else obRefresh(); obPanel(); saveSoon(); return true; }
  if (!click || ED.tool !== 'place') return false;
  if (OB.type === 'select') { OB.sel = obNear(ev, 24) || null; obRings(); obPanel(); return true; }
  if (OB.type === 'brush' || OB.type === 'erase') return true;
  const p = obHit(ev); if (!p) return true;
  const o = obNew(OB.type, p); if (!o) return true;
  edPushUndoPlaced(); S.placed.push(o); OB.sel = o;
  if (o.k === 'lake') { const [x, y] = obXY(o); obLakeCommit([[x, y, o.r]]); } else obRefresh();
  obPanel(); saveSoon(); return true;
};
OB.del = () => {
  const o = OB.sel; if (!o) return; edPushUndoPlaced(); S.placed.splice(S.placed.indexOf(o), 1); OB.sel = null;
  if (o.k === 'lake') { const [x, y] = obXY(o); obLakeCommit([[x, y, o.r]]); } else obRefresh(); obPanel(); saveSoon();
};
// deshacer: el historial guarda también los objetos
function edPushUndoPlaced() { edPushUndo(); }
const saveSoon = () => {};

// ---------- anillos: pincel y objeto elegido ----------
function obCircle(r, col) {
  const pts = []; for (let k = 0; k <= 48; k++) { const a = k / 48 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }));
  l.renderOrder = 30; return l;
}
function obRings(p) {
  if (!PV.scene || !S.base) return;
  if (p !== undefined) {
    if (OB.ring) { PV.scene.remove(OB.ring); OB.ring = null; }
    if (p && ED.tool === 'place') { const r = OB.type === 'lake' ? 15 : OB.radius; OB.ring = obCircle(r, OB.type === 'erase' || (OB.paint && OB.paint.erase) ? 0xff5c5c : OB.type === 'lake' ? 0x4aa8ff : 0x7cff7c); OB.ring.position.set(p.x, p.h + 0.4, -p.y); PV.scene.add(OB.ring); }
  }
  if (OB.selRing) { PV.scene.remove(OB.selRing); OB.selRing = null; }
  if (OB.sel && ED.tool === 'place' && S.placed.includes(OB.sel)) {
    const o = OB.sel, [x, y] = obXY(o), r = o.k === 'lake' ? o.r : o.k === 'bridge' || o.k === 'tape' ? (o.len || 20) / 2 : o.k === 'fence' ? (o.len || 60) / 2 : o.k === 'gate' ? 2.2 : o.k === 'culvert' ? (o.w || 12) / 2 : o.k === 'stump' ? 0.6 : o.k === 'sign' ? 2 : o.k === 'cone' ? 0.6 : o.k === 'shed' ? 9 * (o.s || 1) : o.k === 'house' ? 5.5 * (o.s || 1) : o.k === 'crowd' ? (o.r || 4) + 1 : 1.5;
    OB.selRing = obCircle(r, 0x00e5ff); OB.selRing.position.set(x, (o.k === 'bridge' ? o._top : obGround()(x, y)) + 0.3, -y); PV.scene.add(OB.selRing);
  }
  if (typeof arbCapa === 'function') arbCapa(); // UX M5: siluetas, borrados y el árbol elegido
  if (PV.invalidate) PV.invalidate(2);
}

// ---------- panel ----------
function obPanel(light) {
  if (ED.tool !== 'place' || !$('#vpParams')) return;
  if (light && (OB.paint || OB.move)) { const st = $('#obStats'); if (st) st.textContent = obStats(); return; }
  if (typeof arbPanel === 'function' && !OB.sel && OB.type === 'select' && arbPanel()) return; // UX M5: el árbol automático elegido
  const t = OB_TYPES.find(q => q[0] === OB.type), o = OB.sel && S.placed.includes(OB.sel) ? OB.sel : null;
  const num = (id, label, val, step, unit, mn, mx) => `<label class="vp-p">${label} <span><input type="number" id="${id}" value="${val}" step="${step}"${mn != null ? ` min="${mn}"` : ''}${mx != null ? ` max="${mx}"` : ''}> ${unit}</span></label>`;
  let html = `<div class="ob-types">${OB_TYPES.map(([k, n, tip]) => `<button class="b${k === OB.type ? ' on' : ''}" data-ob="${k}" title="${tip}">${n}</button>`).join('')}</div><div class="vp-t">${t[2]}</div>`;
  if (OB.type === 'brush' || OB.type === 'tree') {
    html += `<label class="vp-p">Especie <select id="obSp">${Object.entries(OB_SPECIES).map(([k, n]) => `<option value="${k}"${k === OB.species ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`
      + num('obHmin', 'Altura mínima', OB.hMin, 1, 'm', 2, 40) + num('obHmax', 'Altura máxima', OB.hMax, 1, 'm', 2, 45);
  }
  const signSel = (id, v) => `<label class="vp-p">Tipo <select id="${id}">${Object.entries(SIGN_T).map(([k, q]) => `<option value="${k}"${k === v ? ' selected' : ''}>${q[0]}</option>`).join('')}</select></label>`;
  if (OB.type === 'sign') html += signSel('obSignT', OB.signT || 'curvaD');
  const natSel = (id, v, extra) => `<label class="vp-p">Elemento <select id="${id}">${extra || ''}${Object.entries(NAT_T).map(([k, q]) => `<option value="${k}"${k === v ? ' selected' : ''}>${q[0]}${q[1] ? ' (choca)' : ''}</option>`).join('')}</select></label>`;
  if (OB.type === 'nat') html += natSel('obNatT', OB.natT || 'tronco');
  if (OB.type === 'scatter') { const SC = OB.sc || (OB.sc = { t: 'mezcla', dens: 40, zona: 'auto', seed: 1, esc: 1 });
    html += natSel('obScT', SC.t, `<option value="mezcla"${SC.t === 'mezcla' ? ' selected' : ''}>Mezcla natural</option>`)
      + `<label class="vp-p">Zona <select id="obScZ">${Object.entries(NAT_ZONA).map(([k, n]) => `<option value="${k}"${k === SC.zona ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`
      + num('obScD', 'Densidad', SC.dens, 5, 'grupos / km', 1, 400) + num('obScE', 'Escala', SC.esc, 0.1, '×', 0.3, 3) + num('obScS', 'Semilla', SC.seed, 1, '', 1, 99999)
      + `<div class="row"><button class="b sm" id="obScGo">🎲 Repartir en todo el camino</button><button class="b sm" id="obScClr">Quitar los automáticos</button></div><div class="row"><button class="b sm" id="obKmGo" title="Una placa verde por kilómetro a la derecha del sentido de marcha (hasta el km ${KM_MAX}). Después se pueden mover o borrar.">📍 Mojones cada km</button><button class="b sm" id="obFenceImp" title="Alambrados desde un archivo GeoJSON, KML o GPX (líneas o polígonos). Es una referencia dibujada: no es un límite legal verificado.">🪵 Importar alambrado (GeoJSON/KML/GPX)</button><input type="file" id="obFenceFile" accept=".geojson,.json,.kml,.gpx" style="display:none"></div><div class="mut">Grupos irregulares (no a intervalos fijos). Después se pueden mover, girar, duplicar o borrar uno por uno.</div>`; }
  if (OB.type === 'brush' || OB.type === 'erase') html += num('obR', 'Radio del pincel', OB.radius, 1, 'm', 2, 80);
  if (OB.type === 'brush') html += num('obD', 'Densidad', OB.density, 0.5, 'árboles / 100 m²', 0.5, 40) + `<div class="mut">Shift + arrastrar = borrar. Mientras pintás, la cámara se mueve con el botón derecho, la rueda o WASD.</div>`;
  if (o) {
    html += `<div class="vp-e"><b>${OB_NAME[o.k]}</b> <button class="b sm" id="obDel" title="Borrar (Supr)">🗑 Borrar</button></div><div class="mut">Para moverlo: modo "Elegir / mover" y arrastralo.</div>`;
    if (o.k !== 'lake' && o.k !== 'tree') html += `<div class="row"><button class="b sm" data-rot="-15">↺ 15°</button><button class="b sm" data-rot="15">↻ 15°</button></div>` + num('obRot', 'Giro', o.rot || 0, 5, '°');
    if (o.k === 'tree') html += num('obTh', 'Altura', o.h, 0.5, 'm', 0.5, 45) + num('obRot', 'Giro', o.rot || 0, 5, '°');
    if (['house', 'shed', 'person', 'crowd', 'rock', 'nat'].includes(o.k)) html += num('obS', 'Tamaño', o.s || 1, 0.1, '×', 0.2, 6);
    if (o.k === 'nat') html += natSel('obNt', o.t);
    if (o.k === 'nat' && o.t === 'charco') html += num('obProf', 'Profundidad del agua', o.prof ?? 6, 1, 'cm', 1, 40) + `<div class="mut">El agua se queda en lo bajo: llena el pozo, la huella o la cuneta donde hiciste clic. «Tamaño» = hasta dónde puede extenderse.</div>${obCharcoTxt(o)}`;
    if (o.k !== 'lake' && o.k !== 'bridge') html += `<div class="row"><button class="b sm" id="obDup">⧉ Duplicar</button></div>`;
    if (o.k === 'sign') { html += signSel('obSt', o.t) + num('obS', 'Tamaño', o.s || 1, 0.1, '×', 0.3, 4); if (signTipo(o.t)[1] < 0) html += `<label class="vp-p">Texto <input type="text" id="obTxt" maxlength="40" value="${String(o.txt || '').replace(/"/g, '&quot;')}"></label>`; }
    if (o.k === 'tape') html += num('obBl', 'Largo', o.len || 20, 1, 'm', 2, 300);
    if (o.k === 'fence') html += num('obBl', 'Largo', o.len || 60, 3, 'm', 3, 1500);
    if (o.k === 'culvert') html += num('obBw', 'Distancia entre cabeceras', o.w || 12, 0.5, 'm', 6, 40);
    if (o.k === 'culvert') html += num('obDiam', 'Diámetro del caño', o.diam || 0.8, 0.1, 'm', 0.4, 1.5);
    if (o.k === 'gate') html += num('obBl', 'Largo de la tranquera', o.len || 3.5, 0.1, 'm', 1.2, 5);
    if (o.k === 'cone') html += num('obS', 'Tamaño', o.s || 1, 0.1, '×', 0.3, 4);
    if (o.k === 'crowd') html += num('obN', 'Personas', o.n || 12, 1, '', 1, 200) + num('obCr', 'Radio del grupo', o.r || 4, 0.5, 'm', 1, 60);
    if (o.k === 'lake') html += num('obLr', 'Radio', o.r, 1, 'm', 3, 300) + num('obLd', 'Profundidad', o.depth || 2, 0.5, 'm', 0.3, 20);
    if (o.k === 'bridge') html += num('obBl', 'Largo', o.len || 24, 1, 'm', 4, 300) + num('obBw', 'Ancho', o.w || 7, 0.5, 'm', 2, 30) + num('obBt', 'Altura de la calzada', ((o.top || 0) + (o.lift || 0) + S.result.h0).toFixed(2), 0.1, 'm');
  }
  if (typeof arbResumenHtml === 'function') html += arbResumenHtml(); // UX M5
  html += `<div class="vp-t">Puestos a mano: <span id="obStats">${obStats()}</span></div>
    <div class="row"><button class="b sm" id="obClrT">Borrar árboles puestos</button><button class="b sm" id="obClrZ">Devolver árboles automáticos</button></div>`;
  $('#vpParams').innerHTML = html; if (typeof arbResumenWire === 'function') arbResumenWire();
  const on = (id, fn) => { const el = $('#' + id); if (el) el.onchange = () => { const v = parseFloat(el.value); if (isFinite(v)) fn(v, el); }; };
  $('#vpParams').querySelectorAll('[data-ob]').forEach(b => b.onclick = () => { OB.type = b.dataset.ob; obPanel(); obRings(null); if (typeof EDM9 !== 'undefined') EDM9.pintar(); }); // UX M9: «Listo» aparece al elegir qué poner
  const sp = $('#obSp'); if (sp) sp.onchange = () => { OB.species = sp.value; if (sp.value === 'selva') { OB.hMin = 9; OB.hMax = 20; } else if (sp.value === 'arbusto') { OB.hMin = 1.2; OB.hMax = 3; } else if (sp.value === 'pino') { OB.hMin = 8; OB.hMax = 16; } else { OB.hMin = 6; OB.hMax = 13; } obPanel(); };
  on('obHmin', v => { OB.hMin = Math.min(v, OB.hMax); }); on('obHmax', v => { OB.hMax = Math.max(v, OB.hMin); });
  { const e = $('#obSignT'); if (e) e.onchange = () => { OB.signT = e.value; }; }
  { const e = $('#obNatT'); if (e) e.onchange = () => { OB.natT = e.value; }; }
  if (OB.type === 'scatter') { const SC = OB.sc; { const e = $('#obScT'); if (e) e.onchange = () => { SC.t = e.value; }; } { const e = $('#obScZ'); if (e) e.onchange = () => { SC.zona = e.value; }; }
    on('obScD', v => { SC.dens = v; }); on('obScE', v => { SC.esc = v; }); on('obScS', v => { SC.seed = Math.round(v); });
    $('#obScGo').onclick = () => { edPushUndoPlaced(); const n = natScatter(SC); obRefresh(); obPanel(); log(`Ambientación: ${n} elementos repartidos (semilla ${SC.seed}).`, 'ok'); };
    $('#obFenceImp').onclick = () => $('#obFenceFile').click();
    $('#obFenceFile').onchange = async ev => { const f = ev.target.files && ev.target.files[0]; if (!f) return; try { const txt = await f.text(); edPushUndoPlaced(); const r = fenceImport(txt); obRefresh(); obPanel();
      log(`Alambrado importado de ${f.name}: ${r.segs} tramos, ${Math.round(r.m)} m en total${r.cut ? ' (recortado a 3000 tramos)' : ''}. Es una referencia dibujada, no un límite legal verificado; cada tramo se puede mover, girar o borrar.`, r.segs ? 'ok' : 'warn'); }
      catch (e) { log('No pude leer el alambrado: ' + e.message, 'err'); } ev.target.value = ''; };
    $('#obKmGo').onclick = () => { edPushUndoPlaced(); const n = kmPosts(); obRefresh(); obPanel(); log(`Mojones: ${n} placas de kilómetro.`, 'ok'); };
    $('#obScClr').onclick = () => { edPushUndoPlaced(); S.placed = S.placed.filter(q => !(q.k === 'nat' && q.auto)); obRefresh(); obPanel(); }; }
  on('obR', v => { OB.radius = Math.max(1, v); }); on('obD', v => { OB.density = Math.max(0.1, v); });
  if (o) {
    const ch = (fn, lake) => v => { edPushUndoPlaced(); const old = obXY(o).concat([o.r]); fn(v); if (lake) obLakeCommit([old, obXY(o).concat([o.r])]); else obRefresh(); obPanel(); };
    $('#obDel').onclick = OB.del;
    { const e = $('#obDup'); if (e) e.onclick = () => { edPushUndoPlaced(); const c = JSON.parse(JSON.stringify(o)), [x0, y0] = S.base.P.fwd(o.ll[0], o.ll[1]); c.ll = obLL(x0 + 2.5, y0 + 1.5); delete c.auto; if (c.sd) c.sd = Math.floor(Math.random() * 1e6); S.placed.push(c); OB.sel = c; obRefresh(); obPanel(); }; }
    on('obProf', v => { o.prof = Math.max(1, Math.min(40, v)); obRefresh(); });
    { const e = $('#obNt'); if (e) e.onchange = () => { edPushUndoPlaced(); o.t = e.value; obRefresh(); obPanel(); }; }
    $('#vpParams').querySelectorAll('[data-rot]').forEach(b => b.onclick = () => ch(v => { o.rot = ((o.rot || 0) + v) % 360; })(+b.dataset.rot));
    on('obRot', ch(v => { o.rot = v; })); on('obTh', ch(v => { o.h = v; })); on('obS', ch(v => { o.s = v; }));
    on('obN', ch(v => { o.n = Math.round(v); })); on('obCr', ch(v => { o.r = v; }));
    on('obLr', ch(v => { o.r = v; }, true)); on('obLd', ch(v => { o.depth = v; }, true));
    { const e = $('#obSt'); if (e) e.onchange = () => { edPushUndoPlaced(); o.t = e.value; OB.signT = e.value; if (signTipo(o.t)[1] < 0 && !o.txt) o.txt = SIGN_DEF_TXT[o.t]; obRefresh(); obPanel(); }; }
    { const e = $('#obTxt'); if (e) e.onchange = () => { edPushUndoPlaced(); o.txt = e.value.trim().slice(0, 40) || SIGN_DEF_TXT[o.t]; obRefresh(); obPanel(); }; }
    on('obBl', ch(v => { o.len = v; })); on('obBw', ch(v => { o.w = v; })); on('obDiam', ch(v => { o.diam = v; })); on('obBt', ch(v => { o.top = v - S.result.h0; o.lift = 0; }));
  }
  $('#obClrT').onclick = () => { edPushUndoPlaced(); S.placed = S.placed.filter(q => q.k !== 'tree'); if (OB.sel && OB.sel.k === 'tree') OB.sel = null; obRefresh(); obPanel(); };
  $('#obClrZ').onclick = () => { if (!S.placed.some(q => q.k === 'clear')) return; edPushUndoPlaced(); S.placed = S.placed.filter(q => q.k !== 'clear'); OB.clearXY = []; if (typeof arbAplicar === 'function') arbAplicar(); /* UX M5: las de esta sesión vuelven ya */ log('Las zonas borradas vuelven a tener árboles automáticos al regenerar (botón Generar).'); obPanel(); };
}

// ---------- navegación simple: mapa chico, botones y barra de kilómetros ----------
function obDrawMini() {
  const cv = $('#vmini'), R = S.result; if (!cv || !R || !S.base || R.mode !== 'route' || $('#viewer').style.display === 'none') return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const ctx = cv.getContext('2d'), C = R.res.C; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of C) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); }
  const pad = 12, sc = Math.min((W - 2 * pad) / Math.max(1, c - a), (H - 2 * pad) / Math.max(1, d - b)), ox = (W - (c - a) * sc) / 2, oy = (H - (d - b) * sc) / 2;
  const X = x => ox + (x - a) * sc, Y = y => H - (oy + (y - b) * sc);
  OB.mini = { inv: (px, py) => [a + (px - ox) / sc, b + (H - py - oy) / sc] };
  ctx.strokeStyle = '#ffd200'; ctx.lineWidth = 2.5; ctx.beginPath(); C.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke();
  ctx.fillStyle = '#2ecc71'; ctx.beginPath(); ctx.arc(X(C[0][0]), Y(C[0][1]), 4, 0, 7); ctx.fill(); ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.arc(X(C[C.length - 1][0]), Y(C[C.length - 1][1]), 4, 0, 7); ctx.fill();
  let nt = 0; for (const o of S.placed) { if (o.k === 'clear') continue; if (o.k === 'tree' && (nt++ % 4)) continue; const [x, y] = obXY(o); ctx.fillStyle = o.k === 'tree' ? 'rgba(80,200,90,0.8)' : o.k === 'lake' ? '#4aa8ff' : '#ffffff'; ctx.fillRect(X(x) - 1, Y(y) - 1, o.k === 'tree' ? 2 : 4, o.k === 'tree' ? 2 : 4); }
  if (S.sel) { const p = edAt((S.sel.d0 + S.sel.d1) / 2); ctx.strokeStyle = '#00c8ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 6, 0, 7); ctx.stroke(); }
  const t = PV.controls.target, cam = PV.camera.position, dx = t.x - cam.x, dz = t.z - cam.z, L = Math.hypot(dx, dz) || 1;
  const px = X(t.x), py = Y(-t.z), fx = dx / L, fy = -dz / L;            // cámara: hacia dónde mira
  ctx.fillStyle = '#00e5ff'; ctx.beginPath(); ctx.moveTo(px + fx * 10, py - fy * 10); ctx.lineTo(px - fx * 5 - fy * 6, py + fy * 5 - fx * 6); ctx.lineTo(px - fx * 5 + fy * 6, py + fy * 5 + fx * 6); ctx.closePath(); ctx.fill();
}
function obGoto(x, y) {
  const c = PV.controls, cam = PV.camera, h = obGround()(x, y), off = cam.position.clone().sub(c.target), to = new THREE.Vector3(x, h, -y);
  const t0 = c.target.clone(), c0 = cam.position.clone(), c1 = to.clone().add(off), T0 = performance.now();
  const step = () => { const k = Math.min(1, (performance.now() - T0) / 300), s = k * k * (3 - 2 * k); c.target.lerpVectors(t0, to, s); cam.position.lerpVectors(c0, c1, s); if (k < 1) requestAnimationFrame(step); };
  step();
}
(function setupNav() {
  const cv = $('#vmini');
  if (cv) {
    let down = false; const go = ev => { if (!OB.mini) return; const r = cv.getBoundingClientRect(), [x, y] = OB.mini.inv(ev.clientX - r.left, ev.clientY - r.top); obGoto(x, y); };
    cv.addEventListener('pointerdown', ev => { down = true; cv.setPointerCapture(ev.pointerId); go(ev); });
    cv.addEventListener('pointermove', ev => { if (down) go(ev); });
    cv.addEventListener('pointerup', () => { down = false; });
  }
  document.querySelectorAll('#vnav [data-key]').forEach(b => {
    const k = b.dataset.key, stop = () => ED.keys.delete(k);
    b.addEventListener('pointerdown', ev => { ev.preventDefault(); ED.keys.add(k); b.setPointerCapture(ev.pointerId); });
    b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('pointerleave', stop);
  });
  const view = (dist, h) => { const c = PV.controls, cam = PV.camera, off = cam.position.clone().sub(c.target); off.y = 0; if (off.lengthSq() < 1e-6) off.set(0, 0, 1); off.normalize().multiplyScalar(dist); off.y = h; cam.position.copy(c.target).add(off); };
  // (vista desde arriba / a ras del piso: en editor3d.js, con transición suave)
  const km = $('#navKm');
  if (km) km.oninput = () => { const r = edR(); if (!r) return; const d = +km.value / 1000 * r.total; edFly(d); $('#navKmTxt').textContent = (d / 1000).toFixed(2) + ' km'; };
  let n = 0; const prev = PV.onFrame; PV.onFrameOB = () => { if (++n % 6 === 0) obDrawMini(); };
})();

// textura de personas: 4 espectadores con ropa distinta, fondo transparente (se usa con planos cruzados)
TEX.people = (() => {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const looks = [['#c0392b', '#2c3e50', '#f1c27d'], ['#2e86de', '#3d3d3d', '#e0ac69'], ['#f39c12', '#1e3799', '#c68642'], ['#27ae60', '#4a4a4a', '#ffdbac']];
  looks.forEach(([shirt, pants, skin], i) => {
    const cx = i * 128 + 64, s = H / 1.75 / 100; // 1 px = 1 cm aprox.
    const R = (x0, y0, w, h, col) => { x.fillStyle = col; x.fillRect(cx + x0 * s, H - (y0 + h) * s, w * s, h * s); };
    R(-14, 0, 12, 82, pants); R(2, 0, 12, 82, pants);                  // piernas
    R(-17, 0, 15, 5, '#222'); R(2, 0, 15, 5, '#222');                  // zapatillas
    R(-20, 80, 40, 62, shirt);                                         // torso
    R(-27, 88, 8, 52, shirt); R(19, 88, 8, 52, shirt);                 // brazos
    R(-27, 82, 8, 8, skin); R(19, 82, 8, 8, skin);                     // manos
    x.fillStyle = skin; x.beginPath(); x.ellipse(cx, H - 156 * s, 11 * s, 13 * s, 0, 0, 7); x.fill();   // cabeza
    x.fillStyle = i % 2 ? '#3b2a1a' : '#1b1b1b'; x.beginPath(); x.ellipse(cx, H - 164 * s, 11.5 * s, 7 * s, 0, Math.PI, 0); x.fill();  // pelo / gorra
  });
  return c;
})();
TEXDEF.people = { col: [150, 120, 100], amp: 0 };

// 06/12 (Lucas, spec objetos §3): reparto procedural con semilla reproducible. Grupos irregulares a lo largo del camino:
// distancia entre grupos con salto aleatorio (no equidistante), 1–5 elementos por grupo con dispersión gaussiana,
// en la zona pedida (cuneta / talud / campo) de cada lado. Los objetos quedan en S.placed con auto=semilla.
// 09/12 (Lucas): mojones automáticos, uno por km a la derecha del sentido de marcha, mirando al que viene.
function kmPosts() {
  const R = S.result && S.result.res; if (!R || !R.n) { log('Generá la pista primero.', 'warn'); return 0; }
  S.placed = S.placed.filter(q => !(q.k === 'sign' && q.auto === 'km'));
  const total = R.dist[R.n - 1] || 0; let cnt = 0;
  const idxAt = d => { let lo = 0, hi = R.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.dist[m] < d) lo = m; else hi = m; } return lo; };
  for (let k = 1; k <= KM_MAX && k * 1000 < total - 20; k++) {
    const i = idxAt(k * 1000), T = R.T[i], lat = R.W[i] / 2 + 1.6, x = R.C[i][0] + T[1] * lat, y = R.C[i][1] - T[0] * lat; // derecha = (T.y, -T.x)
    S.placed.push({ k: 'sign', t: 'km', txt: 'KM ' + k, ll: obLL(x, y), rot: Math.round(Math.atan2(T[1], T[0]) * 180 / Math.PI + 180), s: 1, auto: 'km' }); cnt++;
  }
  return cnt;
}
// 09/12: alambrados con recorrido propio desde GeoJSON (LineString/Polygon y sus Multi), KML (<coordinates>) o GPX (trkpt/rtept).
// Cada lado de la línea pasa a ser un tramo 'fence' (largo y giro editables). No se inventan límites: solo lo que trae el archivo.
function fenceImport(txt) {
  const lines = [], t = String(txt || '').trim();
  if (t[0] === '{' || t[0] === '[') { const J = JSON.parse(t), add = (ty, c) => { if (ty === 'LineString') lines.push(c); else if (ty === 'MultiLineString' || ty === 'Polygon') c.forEach(l => lines.push(l)); else if (ty === 'MultiPolygon') c.forEach(p => p.forEach(l => lines.push(l))); };
    const walk = g => { if (!g) return; if (g.type === 'FeatureCollection') g.features.forEach(walk); else if (g.type === 'Feature') walk(g.geometry); else if (g.type === 'GeometryCollection') g.geometries.forEach(walk); else add(g.type, g.coordinates); };
    walk(J); lines.forEach((l, i) => { lines[i] = l.map(c => [+c[1], +c[0]]); }); }
  else { const kml = [...t.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/gi)].map(m => m[1].trim().split(/\s+/).map(p => { const q = p.split(','); return [+q[1], +q[0]]; }));
    lines.push(...kml); const pts = [...t.matchAll(/<(?:trkpt|rtept)[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"/gi)].map(m => [+m[1], +m[2]]); if (pts.length > 1) lines.push(pts); }
  let segs = 0, m = 0, cut = false;
  for (const l of lines) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) continue;
    const [ax, ay] = S.base.P.fwd(a[0], a[1]), [bx, by] = S.base.P.fwd(b[0], b[1]), L = Math.hypot(bx - ax, by - ay); if (L < 1) continue;
    if (segs >= 3000) { cut = true; break; }
    S.placed.push({ k: 'fence', ll: [+a[0].toFixed(7), +a[1].toFixed(7)], rot: Math.round(Math.atan2(by - ay, bx - ax) / D2R), len: +L.toFixed(1), imp: 1 }); segs++; m += L; }
  return { segs, m, cut };
}
function natScatter(SC) {
  const R = S.result && S.result.res; if (!R || !R.n) { log('Generá la pista primero.', 'warn'); return 0; }
  S.placed = S.placed.filter(q => !(q.k === 'nat' && q.auto));
  let st = (SC.seed >>> 0) || 1; const rn = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rn() + 1e-9)) * Math.cos(2 * Math.PI * rn());
  const ZE = { cuneta: [0.9, 2.2], talud: [3.0, 6.0], campo: [7, 22] }, keys = Object.keys(NAT_T), total = R.dist[R.n - 1] || 0;
  const W = { tronco: 1, ramas: 3, arbusto: 3, calafate: 3, roca: 2, piedras: 4, monticulo: 1, raices: 1, charco: 1 }, wsum = keys.reduce((a, k) => a + W[k], 0);
  const pick = () => { let r = rn() * wsum; for (const k of keys) { r -= W[k]; if (r <= 0) return k; } return keys[0]; };
  const idxAt = d => { let lo = 0, hi = R.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.dist[m] < d) lo = m; else hi = m; } return lo; };
  let d = rn() * 1000 / SC.dens, cnt = 0;
  while (d < total && cnt < 6000) {
    const i = idxAt(d), sd = rn() < 0.5 ? 1 : -1, t0 = SC.t === 'mezcla' ? pick() : SC.t, zona = SC.zona === 'auto' ? NAT_T[t0][2] : SC.zona, ze = ZE[zona] || ZE.talud;
    const nG = 1 + Math.floor(Math.pow(rn(), 1.6) * 5), e0 = ze[0] + rn() * (ze[1] - ze[0]), Tn = R.T[i], nx = -Tn[1], ny = Tn[0];
    for (let g = 0; g < nG; g++) { const t = g === 0 || SC.t !== 'mezcla' ? t0 : (rn() < 0.6 ? t0 : pick()), e = Math.max(ze[0], Math.min(ze[1], e0 + gauss() * 0.8)), along = gauss() * 2.5;
      const lat = sd * (R.W[i] / 2 + e), x = R.C[i][0] + nx * lat + Tn[0] * along, y = R.C[i][1] + ny * lat + Tn[1] * along;
      S.placed.push({ k: 'nat', t, ll: obLL(x, y), rot: Math.round(rn() * 360), s: +(SC.esc * (0.7 + 0.6 * rn())).toFixed(2), sd: Math.floor(rn() * 1e6), auto: SC.seed }); cnt++; }
    d += (1000 / SC.dens) * (0.25 + 1.5 * rn() * rn() * 2); // salto irregular: zonas densas y despejadas
  }
  return cnt;
}
