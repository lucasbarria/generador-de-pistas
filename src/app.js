// ===== Aplicación (navegador) =====
const $ = s => document.querySelector(s);
const logEl = () => $('#log');
function log(msg, cls) { if (cls === 'err') DIAG.registrar(msg, 'log'); logLinea(msg, cls); }
function logLinea(msg, cls) { const d = document.createElement('div'); d.textContent = msg; if (cls) d.className = cls; logEl().appendChild(d); logEl().scrollTop = 1e9; }
// SEG3-06: fetch con tiempo de espera. Un servidor que acepta la conexión y no contesta dejaba colgada la generación
// (la elevación baja teselas en serie). fetchT corta con AbortController a los `ms` (incluida la lectura del cuerpo si
// se pasa `leer`) y tira un error claro; avisa una vez por servidor y por minuto en el registro (log → DIAG).
// No reintenta: los reintentos quedan donde ya estaban (teselas de elevación, 3 intentos). Prueba: tests/seg3_escape_timeout.test.js.
const FETCH_MS = { api: 30000, tesela: 30000, elevacion: 60000 };
const FETCH_AVISOS = new Map();
async function fetchT(url, opts) {
  const { ms = FETCH_MS.api, leer = null, ...init } = opts || {};
  const ctl = new AbortController(); let vencio = false;
  const tm = setTimeout(() => { vencio = true; ctl.abort(); }, ms);
  try {
    const r = await fetch(url, Object.assign({}, init, { signal: ctl.signal }));
    return leer ? await leer(r) : r;
  } catch (e) {
    if (!vencio) throw e;
    let host = String(url); try { host = new URL(url).host; } catch (e2) { host = String(url).slice(0, 60); }
    const err = new Error(`Sin respuesta de ${host} en ${Math.round(ms / 1000)} s (tiempo de espera agotado)`); err.timeout = true; err.url = String(url);
    const ahora = Date.now(), ult = FETCH_AVISOS.get(host) || 0;
    if (ahora - ult > 60000) { FETCH_AVISOS.set(host, ahora); try { log(err.message + '. Revisá la conexión; si sigue, probá más tarde.', 'err'); } catch (e3) { console.warn(err.message, e3); } }
    throw err;
  } finally { clearTimeout(tm); }
}
// UX-09 (13/12/2026): diagnóstico de errores. Guarda los últimos 50 errores (con hora) de cualquier lado: los que
// escribe log(…, 'err'), los que nadie atrapó (manejador global de 'error', el mismo evento que window.onerror, y de
// 'unhandledrejection') y los de los catch que llaman a DIAG.registrar. «Copiar diagnóstico» (abajo de la versión) arma
// un texto con versión, commit, navegador y estos errores, para pegarlo en un reporte sin abrir la consola.
// Lógica pura (la ventana se inyecta): tests/diag_autoguardado.test.js. Los errores del <script> de core.js que
// ocurran ANTES de que cargue app.js no llegan acá (el manejador se instala al cargar este archivo).
const DIAG = (function () {
  const MAX = 50, buf = [];
  const texto = x => { try { return x == null ? String(x) : (x.message != null ? String(x.message) : typeof x === 'string' ? x : JSON.stringify(x)); } catch (e) { return String(x); } };
  const pila = x => (x && typeof x.stack === 'string') ? x.stack.split('\n').slice(0, 4).map(s => s.trim()).join(' | ') : '';
  // ctx: de dónde vino (log, error sin atrapar, promesa…). El mismo error seguido se cuenta (×n), no ocupa otra entrada.
  function registrar(err, ctx, ahora) {
    const msg = texto(err).slice(0, 500), c = String(ctx || ''), t = ahora != null ? ahora : Date.now(), u = buf[buf.length - 1];
    if (u && u.msg === msg && u.ctx === c) { u.n++; u.t = t; return u; }
    const e = { t, ctx: c, msg, pila: pila(err), n: 1 }; buf.push(e); if (buf.length > MAX) buf.splice(0, buf.length - MAX); return e;
  }
  function lista() { return buf.map(e => Object.assign({}, e)); }
  function limpiar() { buf.length = 0; }
  // win: la ventana (o un EventTarget en los tests). avisar(texto): lo muestra en el log de la app (sin volver a registrarlo).
  function instalar(win, avisar) {
    if (!win || !win.addEventListener || win.__diagInstalado) return false; win.__diagInstalado = true;
    const decir = m => { if (!avisar) return; try { avisar(m); } catch (e) { registrar(e, 'aviso de diagnóstico'); } };
    win.addEventListener('error', ev => { if (!ev || (!ev.error && !ev.message)) return; // carga de una imagen/recurso: no es un error de código
      const lugar = ev.filename ? ' (' + String(ev.filename).split('/').pop() + ':' + (ev.lineno || 0) + ')' : '';
      const e = registrar(ev.error || ev.message, 'error sin atrapar' + lugar); if (e.n === 1) decir('Error inesperado: ' + e.msg + ' (para reportarlo: «Copiar diagnóstico», abajo de todo).'); });
    win.addEventListener('unhandledrejection', ev => { const e = registrar(ev ? ev.reason : 'promesa rechazada', 'promesa sin catch'); if (e.n === 1) decir('Error inesperado en segundo plano: ' + e.msg + ' (para reportarlo: «Copiar diagnóstico», abajo de todo).'); });
    return true;
  }
  const hora = t => { try { return new Date(t).toISOString(); } catch (e) { return String(t); } };
  // info: { build, navegador, url, ahora, extra: { clave: valor } }. No lleva datos del proyecto (recorrido, token, evidencia).
  function informe(info) {
    const i = info || {}, b = i.build || {}, L = [];
    L.push('Diagnóstico — Generador de pistas', 'Hora: ' + hora(i.ahora != null ? i.ahora : Date.now()));
    L.push('Versión: ' + (b.version || 'sin datos de compilación') + (b.id ? ' · build ' + b.id : '') + (b.date ? ' · compilada ' + b.date : ''));
    L.push('Commit: ' + (b.commit || b.base || 'desconocido') + (b.baseStatus ? ' (' + b.baseStatus + ')' : ''));
    if (i.navegador) L.push('Navegador: ' + i.navegador);
    if (i.url) L.push('Página: ' + i.url);
    Object.keys(i.extra || {}).forEach(k => L.push(k + ': ' + i.extra[k]));
    L.push('', 'Errores registrados (' + buf.length + ', se guardan los últimos ' + MAX + '):');
    if (!buf.length) L.push('  (ninguno)');
    buf.forEach(e => L.push('  ' + hora(e.t) + ' [' + e.ctx + '] ' + e.msg + (e.n > 1 ? ' (×' + e.n + ')' : '') + (e.pila ? '\n      ' + e.pila : '')));
    return L.join('\n');
  }
  return { MAX, registrar, lista, limpiar, instalar, informe };
})();
DIAG.instalar(typeof window !== 'undefined' ? window : null, m => logLinea(m, 'err'));
const tick = () => new Promise(r => setTimeout(r, 0));
const D2R = Math.PI / 180;

// ---------- Mapa ----------
const map = L.map('map', { zoomControl: true, preferCanvas: true }).setView([-54.8019, -68.3030], 13); // arranca en Ushuaia, Tierra del Fuego
const osm = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Mapa &copy; Esri, HERE, Garmin, OpenStreetMap' });
const satImg = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imágenes &copy; Esri' });
const satLbl = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 });
const sat = L.layerGroup([satImg, satLbl]).addTo(map); // vista satelital con nombres de lugares, por defecto
const topo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '&copy; Esri' });
L.control.layers({ 'Calles': osm, 'Satélite': sat, 'Relieve': topo }).addTo(map);

var S = {
  mode: 'route', wps: [], markers: [], routeLine: null, routeGeom: null,
  rectStart: null, rect: null, rectBounds: null, ways: null, waysLayer: null,
  spawn: null, spawnMarker: null, picking: null, result: null,
  placed: [], // objetos puestos a mano en la vista 3D: árboles, casas, personas, puentes, lagos, zonas sin árboles
  side: [], sideLayer: null, // caminos laterales: [{ pts: [[lat, lng]…], cls, unpaved }]
  recon: Recon.blankProject(), // proyecto de reconstrucción: coordena procedencia, elevación y fotos
};

// Estado de la Etapa 2. Se declara antes de setMode(): el arranque dibuja el recorrido y
// renderReconPanel() consulta estos mapas antes de que se ejecute el resto del archivo.
// Una sola sesión centralizada evita que issues/planes de otro proyecto queden pegajosos.
const reconAssist = Recon.createAssistSession();
function resetReconAssist() { Recon.resetAssistSession(reconAssist); }

function setMode(m) {
  S.mode = m;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.mode === m));
  document.querySelectorAll('[data-only]').forEach(el => el.style.display = el.dataset.only === m ? '' : 'none');
  S.picking = null; updateHint();
  if (m === 'area') clearTraceLayers(); else if (traceMode() === 'pick' || sideOn()) { drawNet(); drawTrace(); }
  drawSide();
}
document.querySelectorAll('.tab').forEach(t => t.onclick = () => setMode(t.dataset.mode));

function updateHint() {
  const h = $('#hint');
  if (S.picking === 'rect1') h.textContent = 'Hacé clic en la primera esquina de la zona.';
  else if (S.picking === 'rect2') h.textContent = 'Ahora hacé clic en la esquina opuesta.';
  else if (S.picking === 'spawn') h.textContent = 'Hacé clic sobre una calle para la salida.';
  else if (S.mode === 'route' && sideOn()) h.textContent = 'Caminos laterales: clic en una calle del mapa para agregarla (queda en naranja). Clic sobre una naranja para quitarla. Destildá "Marcar caminos laterales" para seguir con el tramo.';
  else if (S.mode === 'route') h.textContent = traceMode() === 'pick' ? 'Clic en una calle para empezar. Después, en cada cruce, clic en la calle verde por la que querés seguir (Shift+clic = avanzar solo hasta ese punto).' : traceMode() === 'free' ? 'Clic en el mapa para agregar puntos: se unen en línea recta. Arrastrá los puntos para ajustar.' : 'Clic en el mapa para agregar puntos: el ruteo completa el camino entre ellos.';
  else h.textContent = 'Usá "Dibujar zona" y marcá dos esquinas.';
}

map.on('click', e => {
  if (S.mode === 'route' && !S.picking && sideOn()) { sideClick(e); return; }
  if (S.mode === 'route' && !S.picking) { if (traceMode() === 'pick') traceClick(e); else addWp(e.latlng); return; }
  if (S.picking === 'rect1') { S.rectStart = e.latlng; S.picking = 'rect2'; updateHint(); return; }
  if (S.picking === 'rect2') {
    const b = L.latLngBounds(S.rectStart, e.latlng);
    if (S.rect) map.removeLayer(S.rect);
    S.rect = L.rectangle(b, { color: '#ffd200', weight: 2, fillOpacity: 0.06 }).addTo(map);
    S.rectBounds = b; S.picking = null; S.ways = null; if (S.waysLayer) map.removeLayer(S.waysLayer);
    const km2 = areaKm2(b); $('#areaInfo').textContent = `Zona: ${km2.toFixed(2)} km²` + (km2 > 6 ? ' — grande: la generación va a tardar y el archivo pesará mucho' : '');
    updateHint(); return;
  }
  if (S.picking === 'spawn') {
    S.spawn = e.latlng; if (S.spawnMarker) map.removeLayer(S.spawnMarker);
    S.spawnMarker = L.marker(e.latlng, { title: 'Salida' }).addTo(map).bindTooltip('Salida').openTooltip();
    S.picking = null; updateHint();
  }
});
function areaKm2(b) {
  const h = (b.getNorth() - b.getSouth()) * 111.32, w = (b.getEast() - b.getWest()) * 111.32 * Math.cos(b.getCenter().lat * D2R);
  return h * w;
}

// ---------- Ruta ----------
// 'pick' = calle por calle (cruce por cruce), 'free' = línea libre, 'auto' = ruta automática
const traceMode = () => $('#traceMode').value;
function wpIcon(i, n) {
  const c = i === 0 ? '#2ecc71' : (i === n - 1 ? '#e74c3c' : '#ffd200');
  return L.divIcon({ className: '', html: `<div class="wp" style="background:${c}">${i + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
}
function addWp(ll) {
  S.wps.push(ll);
  const m = L.marker(ll, { draggable: true }).addTo(map);
  m.on('dragend', () => { S.wps[S.markers.indexOf(m)] = m.getLatLng(); refreshRoute(); });
  m.on('contextmenu', () => { const i = S.markers.indexOf(m); S.wps.splice(i, 1); S.markers.splice(i, 1); map.removeLayer(m); refreshRoute(); });
  S.markers.push(m); refreshRoute();
}
$('#undo').onclick = () => {
  if (clearUndo && !G.path.length && !S.wps.length) { const c = clearUndo; clearUndo = null; G.path = c.path; G.steps = c.steps; G.virtual = c.virtual; S.side = c.side; S.patronesV2 = c.patronesV2; buildGraph(); drawSide(); c.wps.forEach(ll => addWp(ll)); traceMode() === 'pick' ? drawTrace() : refreshRoute(); log('Recorrido recuperado.'); return; }
  clearUndo = null;
  if (traceMode() === 'pick') {
    if (G.steps.length) G.path.length = G.steps.pop();
    if (!G.path.length) { G.virtual = []; buildGraph(); }
    drawTrace(); return;
  }
  if (!S.wps.length) return; S.wps.pop(); map.removeLayer(S.markers.pop()); refreshRoute();
};
let clearUndo = null; // UX-011: «Borrar todo» se puede deshacer
$('#clear').onclick = () => {
  clearUndo = { path: G.path.slice(), steps: G.steps.slice(), virtual: (G.virtual || []).slice(), side: S.side.slice(), wps: S.wps.slice(), patronesV2: S.patronesV2 };
  if (G.path.length || S.wps.length || S.side.length) log('Recorrido borrado. «Deshacer punto» lo vuelve a poner.');
  // 13/12 PROC-02/04: un recorrido nuevo es una pista nueva: accesos y cunetas con la semilla del proyecto aunque antes se haya abierto
  // un proyecto viejo (S.patronesV2 = false). «Deshacer punto» devuelve el recorrido con su marca.
  S.patronesV2 = true;
  G.path = []; G.steps = []; G.virtual = []; buildGraph(); S.side = []; drawSide();
  S.wps = []; S.markers.forEach(m => map.removeLayer(m)); S.markers = [];
  traceMode() === 'pick' ? drawTrace() : refreshRoute();
};
$('#traceMode').onchange = () => {
  const pick = traceMode() === 'pick';
  S.markers.forEach(m => pick ? map.removeLayer(m) : m.addTo(map));
  $('#loadNet').style.display = pick ? '' : 'none';
  if (pick) { drawNet(); drawTrace(); loadView().catch(netInfo); } else { clearTraceLayers(); refreshRoute(); if (sideOn()) { drawNet(); loadView().catch(e => setInfo(e.message)); } }
  updateHint();
};
$('#closed').onchange = () => traceMode() === 'pick' ? drawTrace() : refreshRoute();
$('#loadNet').onclick = () => loadView().catch(e => setInfo(e.message));
const setInfo = t => $('#routeInfo').textContent = t;
// UX-025: sin recorrido, un mapa alejado no es un error: mensaje inicial neutro
function netInfo(e) { setInfo(/muy grande/i.test(e.message) && !(G.path && G.path.length) && !S.wps.length ? 'Buscá un lugar o subí un GPX para empezar. Acercá el mapa para ver las calles.' : e.message); }

let routeReq = 0;
async function refreshRoute() {
  S.markers.forEach((m, i) => m.setIcon(wpIcon(i, S.markers.length)));
  const id = ++routeReq;
  let pts = S.wps.map(p => [p.lat, p.lng]);
  if ($('#closed').checked && pts.length > 2) pts = pts.concat([pts[0]]);
  let geom = pts;
  if (traceMode() === 'auto' && pts.length > 1) {
    try {
      const coords = pts.map(p => `${p[1].toFixed(6)},${p[0].toFixed(6)}`).join(';');
      const j = await fetchT(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&continue_straight=true`, { leer: r => r.json() });
      if (id !== routeReq) return;
      if (j.code === 'Ok') geom = j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
      else setInfo('No se encontró ruta por calles; uso línea recta.');
    } catch (e) { setInfo('Sin conexión al ruteador; uso línea recta.'); }
  }
  if (id !== routeReq) return;
  setRouteGeom(geom, `${S.wps.length} puntos`);
}
// Largo máximo de un tramo: todo se genera y se dibuja en el navegador. Medido: 3 km ≈ 1 GB de memoria y 1 min; 10 km ≈ 1,4 GB y 2,5 min.
// Con 50 km el navegador se queda sin memoria. Para tramos más largos: dividirlos en varios.
const MAX_KM = 60, WARN_KM = 10;
// Perfil «tramo largo» (Lucas 10/12: tramos de 20–50 km; acepta menos detalle en costados y menos piedritas/matas 3D):
// por encima de WARN_KM las bandas de costado se exportan a 256×4096 (en vez de 512×8192) y piedras y matas en 3D van al 40 %.
const LARGO = { on: false, km: 0, stones: 1, tuft: 1, SB: { NU: 256, NV: 4096 } };
function largoSet(km) { LARGO.km = km; LARGO.on = km > WARN_KM; LARGO.stones = LARGO.on ? 0.4 : 1; LARGO.tuft = LARGO.on ? 0.4 : 1; return LARGO; }
function kmCheck(km) {
  const el = $('#kmWarn'); if (!el) return;
  if (km > MAX_KM) { el.style.display = 'block'; el.style.background = '#7f1d1d'; el.style.color = '#fff';
    el.textContent = `⛔ ${km.toFixed(1)} km: el máximo es ${MAX_KM} km por tramo. Deshacé puntos o dividilo en dos tramos.`; }
  else if (km > WARN_KM) { el.style.display = 'block'; el.style.background = '#78350f'; el.style.color = '#fff';
    el.textContent = `⚠ Tramo largo (${km.toFixed(1)} km): se usa el perfil liviano (costados con menos detalle, menos piedritas y matas en 3D). Generar tarda unos ${Math.ceil(km * 0.25)} min; exportar bastante más. Máximo ${MAX_KM} km.`; }
  else el.style.display = 'none';
  if (S.routeLine && S.routeLine.setStyle) S.routeLine.setStyle({ color: km > MAX_KM ? '#e11d48' : '#ffd200' });
}
function setRouteGeom(geom, extra) {
  S.routeGeom = geom;
  if (S.routeLine) map.removeLayer(S.routeLine);
  S.routeLine = geom.length > 1 ? L.polyline(geom, { color: '#ffd200', weight: 6, opacity: 0.95, interactive: false }).addTo(map) : null;
  let d = 0; for (let i = 1; i < geom.length; i++) d += map.distance(geom[i - 1], geom[i]);
  setInfo(geom.length > 1 ? `Recorrido: ${(d / 1000).toFixed(2)} km · ${extra}` : 'Sin recorrido todavía.');
  kmCheck(geom.length > 1 ? d / 1000 : 0);
  if (S.recon) {
    resetReconAssist();
    Recon.syncRouteFromLegacy(S.recon, { routeGeom: geom, gps: S.gpsTrack, path: G.path, wps: S.wps });
    renderReconPanel && renderReconPanel();
  }
}

// ---------- Calles reales: teselas vectoriales de OpenFreeMap (datos de OpenStreetMap) ----------
const TZ = 14, EXT = 4096, WORLD = 2 ** TZ * EXT;
const ROAD_CLASS = {
  motorway: { w: 11, rank: 9 }, trunk: { w: 10, rank: 8 }, primary: { w: 9, rank: 7 }, secondary: { w: 8, rank: 6 }, tertiary: { w: 7, rank: 5 },
  minor: { w: 6, rank: 4 }, service: { w: 4, rank: 1 }, track: { w: 3.5, rank: 0 }, raceway: { w: 11, rank: 6 }, busway: { w: 6, rank: 2 },
};
const T = { url: null, cache: new Map() };
const g2ll = (gx, gy) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * gy / WORLD))) * 180 / Math.PI, gx / WORLD * 360 - 180];
const ll2g = (lat, lon) => [(lon + 180) / 360 * WORLD, (1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * WORLD];
const gkey = (x, y) => (Number.isInteger(x) && Number.isInteger(y)) ? x + ',' + y : x.toFixed(2) + ',' + y.toFixed(2);

// Decodificador mínimo de Mapbox Vector Tiles (solo la capa "transportation")
function decodeMVT(buf, want) {
  const b = new Uint8Array(buf), td = new TextDecoder(); let p = 0;
  const varint = () => { let r = 0, s = 1, c; do { c = b[p++]; r += (c & 0x7f) * s; s *= 128; } while (c & 0x80); return r; };
  const skip = wt => { if (wt === 0) varint(); else if (wt === 1) p += 8; else if (wt === 2) p += varint(); else if (wt === 5) p += 4; };
  const zz = n => n % 2 ? -(n + 1) / 2 : n / 2;
  const out = [];
  while (p < b.length) {
    const tag = varint(), f = tag >> 3, wt = tag & 7;
    if (f !== 3 || wt !== 2) { skip(wt); continue; }
    const len = varint(), end = p + len;
    let name = '', keys = [], vals = [], feats = [], extent = 4096;
    while (p < end) {
      const t2 = varint(), f2 = t2 >> 3, w2 = t2 & 7;
      if (f2 === 1) { const l = varint(); name = td.decode(b.subarray(p, p + l)); p += l; }
      else if (f2 === 2) { const l = varint(); feats.push([p, p + l]); p += l; }
      else if (f2 === 3) { const l = varint(); keys.push(td.decode(b.subarray(p, p + l))); p += l; }
      else if (f2 === 4) {
        const l = varint(), ve = p + l; let v = null;
        while (p < ve) {
          const t3 = varint(), f3 = t3 >> 3, w3 = t3 & 7;
          if (f3 === 1) { const l3 = varint(); v = td.decode(b.subarray(p, p + l3)); p += l3; }
          else if (f3 === 2) { v = new DataView(b.buffer, b.byteOffset + p, 4).getFloat32(0, true); p += 4; }
          else if (f3 === 3) { v = new DataView(b.buffer, b.byteOffset + p, 8).getFloat64(0, true); p += 8; }
          else if (f3 === 4 || f3 === 5) v = varint(); else if (f3 === 6) v = zz(varint()); else if (f3 === 7) v = !!varint(); else skip(w3);
        }
        vals.push(v);
      }
      else if (f2 === 5) extent = varint();
      else skip(w2);
    }
    if (!(typeof want === 'string' ? name === want : want.has(name))) { p = end; continue; }
    for (const [fs, fe] of feats) {
      p = fs; let tags = [], type = 0, geom = [];
      while (p < fe) {
        const t4 = varint(), f4 = t4 >> 3, w4 = t4 & 7;
        if (f4 === 2 && w4 === 2) { const l = varint(), e2 = p + l; while (p < e2) tags.push(varint()); }
        else if (f4 === 3) type = varint();
        else if (f4 === 4 && w4 === 2) { const l = varint(), e2 = p + l; while (p < e2) geom.push(varint()); }
        else skip(w4);
      }
      if (type !== 1 && type !== 2 && type !== 3) continue;
      const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
      const lines = []; let x = 0, y = 0, i = 0, cur = null;
      while (i < geom.length) {
        const cmd = geom[i++], id = cmd & 7, cnt = cmd >> 3;
        for (let k = 0; k < cnt && id !== 7; k++) {
          x += zz(geom[i++]); y += zz(geom[i++]);
          if (id === 1) { cur = [[x, y]]; lines.push(cur); } else cur.push([x, y]);
        }
      }
      out.push({ layer: name, type, props, lines, extent });
    }
    p = end;
  }
  return out;
}
// recorta una línea a un rectángulo (puede devolver varios pedazos)
function clipLine(pts, x0, y0, x1, y1) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    let [ax, ay] = pts[i - 1], [bx, by] = pts[i], t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay; let ok = true;
    for (const [pp, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (pp === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / pp;
      if (pp < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (!ok) { cur = null; continue; }
    const A = t0 === 0 ? [ax, ay] : [ax + dx * t0, ay + dy * t0], B = t1 === 1 ? [bx, by] : [ax + dx * t1, ay + dy * t1];
    if (!cur || t0 !== 0) { cur = [A]; out.push(cur); }
    cur.push(B);
    if (t1 !== 1) cur = null;
  }
  return out.filter(l => l.length > 1);
}
async function tileURL() {
  if (T.url) return T.url;
  try { const j = await fetchT('https://tiles.openfreemap.org/planet', { leer: r => r.json() }); T.url = j.tiles[0]; }
  catch (e) { throw new Error('No se pudo conectar con el servidor de calles (OpenFreeMap). Revisá la conexión.'); }
  return T.url;
}
// descarga (con caché) las teselas que cubren unos límites y devuelve sus líneas en coordenadas globales
async function loadTiles(bounds, maxTiles = 60) {
  const [x0g, y0g] = ll2g(bounds.getNorth(), bounds.getWest()), [x1g, y1g] = ll2g(bounds.getSouth(), bounds.getEast());
  const tx0 = Math.floor(x0g / EXT), tx1 = Math.floor(x1g / EXT), ty0 = Math.floor(y0g / EXT), ty1 = Math.floor(y1g / EXT);
  const n = (tx1 - tx0 + 1) * (ty1 - ty0 + 1);
  if (n > maxTiles) throw new Error('Zona muy grande: acercá el mapa (zoom) para cargar las calles.');
  const url = await tileURL(), jobs = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) if (!T.cache.has(tx + '/' + ty)) jobs.push([tx, ty]);
  let fails = 0;
  const worker = async () => {
    while (jobs.length) {
      const [tx, ty] = jobs.pop();
      for (let tries = 0; tries < 3; tries++) {
        try {
          const r = await fetchT(url.replace('{z}', TZ).replace('{x}', tx).replace('{y}', ty), { ms: FETCH_MS.tesela, leer: async q => ({ status: q.status, ok: q.ok, buf: q.ok && q.status !== 204 ? await q.arrayBuffer() : null }) });
          if (r.status === 404 || r.status === 204) { T.cache.set(tx + '/' + ty, { lines: [], land: null }); break; }
          if (!r.ok) throw new Error(r.status);
          const feats = decodeMVT(r.buf, LAYERS), lines = [];
          for (const f of feats) {
            if (f.layer !== 'transportation' || f.type !== 2) continue;
            const c = ROAD_CLASS[f.props.class]; if (!c) continue;
            const sc = EXT / f.extent;
            for (const ln of f.lines) for (const piece of clipLine(ln.map(([x, y]) => [x * sc, y * sc]), 0, 0, EXT, EXT)) {
              const g = piece.map(([x, y]) => [tx * EXT + x, ty * EXT + y]);
              lines.push({ g, cls: f.props.class, unpaved: f.props.class === 'track' || f.props.surface === 'unpaved', paved: f.props.surface === 'paved', tunnel: f.props.brunnel === 'tunnel', bridge: f.props.brunnel === 'bridge' });
            }
          }
          const blds = [], pois = [], wws = [];
          for (const f of feats) {
            const sc = EXT / f.extent, G = ([x, y]) => [tx * EXT + x * sc, ty * EXT + y * sc];
            if (f.layer === 'waterway' && f.type === 2) for (const ln of f.lines) { if (ln.length > 1) wws.push({ g: ln.map(G), cls: f.props.class || 'stream', tunnel: f.props.brunnel === 'tunnel', name: f.props.name || '' }); }
            else if (f.layer === 'building' && f.type === 3) for (const ring of f.lines) { if (ring.length >= 3) blds.push({ g: ring.map(G), h: +f.props.render_height || 0 }); }
            else if ((f.layer === 'poi' || f.layer === 'place') && f.type === 1 && f.props.name) for (const ln of f.lines) pois.push({ g: G(ln[0]), name: f.props.name, cls: f.props.class || f.props.subclass || '' });
          }
          T.cache.set(tx + '/' + ty, { lines, land: landRaster(feats), blds, pois, wws }); break;
        } catch (e) { if (tries === 2) fails++; else await new Promise(r => setTimeout(r, 600)); }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (fails) log(`${fails} sectores de calles no se pudieron descargar; probá "Recargar calles".`, 'err');
  const out = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) { const c = T.cache.get(tx + '/' + ty); if (c) out.push(...c.lines); }
  return { lines: out, box: [tx0 * EXT, ty0 * EXT, (tx1 + 1) * EXT, (ty1 + 1) * EXT] };
}

// ---------- Tipo de suelo (bosque, pasto, agua…) desde las mismas teselas ----------
const LAYERS = new Set(['transportation', 'landcover', 'landuse', 'water', 'waterway', 'building', 'poi', 'place']);
const LAND = ['none', 'grass', 'farmland', 'wood', 'wetland', 'rock', 'sand', 'ice', 'water', 'urban'];
const LAND_ORDER = ['urban', 'farmland', 'grass', 'wetland', 'wood', 'sand', 'rock', 'ice', 'water']; // se pinta en este orden (lo último gana)
const LANDUSE_URBAN = /residential|commercial|industrial|retail|garages|school|university|college|kindergarten|hospital|railway|military|bus_station|library|suburb|quarter|neighbourhood/;
const LANDUSE_GRASS = /pitch|playground|cemetery|stadium|park|theme_park|zoo|track/;
const LR = 512; // pixeles por tesela (~4 m)
function landClassOf(f) {
  if (f.layer === 'water') return 'water';
  if (f.layer === 'landcover') { const c = f.props.class; return c === 'forest' ? 'wood' : LAND.includes(c) ? c : null; }
  if (f.layer === 'landuse') { const c = f.props.class || ''; return LANDUSE_URBAN.test(c) ? 'urban' : LANDUSE_GRASS.test(c) ? 'grass' : null; }
  return null;
}
function landRaster(feats) {
  const polys = feats.filter(f => f.type === 3).map(f => ({ cls: landClassOf(f), f })).filter(p => p.cls);
  if (!polys.length) return null;
  const R = new Uint8Array(LR * LR);
  for (const cls of LAND_ORDER) {
    const code = LAND.indexOf(cls);
    for (const p of polys) if (p.cls === cls) fillPoly(R, p.f.lines.map(ring => ring.map(([x, y]) => [x * LR / p.f.extent, y * LR / p.f.extent])), code);
  }
  return R;
}
// relleno por líneas (regla par-impar, respeta huecos)
function fillPoly(R, rings, code) {
  let ymin = Infinity, ymax = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; }
  const y0 = Math.max(0, Math.floor(ymin)), y1 = Math.min(LR - 1, Math.ceil(ymax));
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5, xs = [];
    for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(LR - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) R[y * LR + x] = code;
    }
  }
}
function landAtG(gx, gy) {
  const tx = Math.floor(gx / EXT), ty = Math.floor(gy / EXT), c = T.cache.get(tx + '/' + ty);
  if (!c || !c.land) return 'none';
  const px = Math.min(LR - 1, Math.floor((gx - tx * EXT) / EXT * LR)), py = Math.min(LR - 1, Math.floor((gy - ty * EXT) / EXT * LR));
  return LAND[c.land[py * LR + px]];
}

// ---------- Grafo de calles para elegir cruce por cruce ----------
const G = { nodes: new Map(), edges: new Map(), adj: new Map(), lines: [], path: [], steps: [], virtual: [], netLayer: null, candLayer: null, startMarker: null };

async function loadView() {
  if ((traceMode() !== 'pick' && !sideOn()) || S.mode !== 'route') return;
  if (map.getZoom && map.getZoom() < 12) { setInfo('Acercá el mapa (zoom) para ver y elegir las calles.'); return; }
  const before = T.cache.size;
  setInfo('Cargando calles…');
  const r = await loadTiles(map.getBounds().pad(0.1));
  if (T.cache.size !== before || !G.edges.size) {
    G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines);
    buildGraph(); drawNet();
  }
  drawTrace();
}
let viewTimer = null;
map.on('moveend', () => { clearTimeout(viewTimer); viewTimer = setTimeout(() => loadView().catch(netInfo), 400); });

function buildGraph() {
  G.nodes = new Map(); G.edges = new Map(); G.adj = new Map();
  const vmap = new Map(); // "a|b" -> virtuales en ese segmento
  for (const v of G.virtual) if (v.a) { const k = v.a + '|' + v.b; (vmap.get(k) || vmap.set(k, []).get(k)).push(v); }
  const forced = new Set(G.virtual.map(v => v.key));
  // unir extremos que caen en el borde entre sectores (pueden diferir ~1 unidad entre sectores vecinos)
  const onEdge = p => p[0] % EXT === 0 || p[1] % EXT === 0, canon = new Map(), hash = new Map();
  const canonical = p => {
    const hx = Math.round(p[0] / 4), hy = Math.round(p[1] / 4);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = hash.get((hx + dx) + ',' + (hy + dy)); if (!list) continue;
      for (const q of list) if (Math.abs(q[0] - p[0]) <= 3 && Math.abs(q[1] - p[1]) <= 3) return q;
    }
    const k = hx + ',' + hy; (hash.get(k) || hash.set(k, []).get(k)).push(p); return p;
  };
  const srcLines = G.lines.map(ln => {
    const g = ln.g.slice();
    if (onEdge(g[0])) g[0] = canonical(g[0]);
    if (onEdge(g[g.length - 1])) g[g.length - 1] = canonical(g[g.length - 1]);
    return { ...ln, g };
  });
  const lines = srcLines.map(ln => {
    const keys = [], g = [];
    for (let i = 0; i < ln.g.length; i++) {
      const k = gkey(ln.g[i][0], ln.g[i][1]);
      if (i > 0) {
        const kp = keys[keys.length - 1];
        let vs = vmap.get(kp + '|' + k), rev = false; if (!vs) { vs = vmap.get(k + '|' + kp); rev = true; }
        if (vs) {
          const A = g[g.length - 1];
          vs.slice().sort((p, q) => Math.hypot(p.g[0] - A[0], p.g[1] - A[1]) - Math.hypot(q.g[0] - A[0], q.g[1] - A[1])).forEach(v => { keys.push(v.key); g.push(v.g); });
        }
      }
      keys.push(k); g.push(ln.g[i]);
    }
    return { keys, g, ln };
  });
  const cnt = new Map();
  for (const l of lines) l.keys.forEach((k, i) => cnt.set(k, (cnt.get(k) || 0) + (i === 0 || i === l.keys.length - 1 ? 2 : 1)));
  const node = (k, gg) => { if (!G.nodes.has(k)) { G.nodes.set(k, { g: gg, ll: g2ll(gg[0], gg[1]) }); G.adj.set(k, []); } return k; };
  let eid = 0;
  for (const l of lines) {
    let cut = 0;
    for (let i = 1; i < l.keys.length; i++) {
      if (i < l.keys.length - 1 && (cnt.get(l.keys[i]) || 0) < 2 && !forced.has(l.keys[i])) continue;
      const a = node(l.keys[cut], l.g[cut]), b = node(l.keys[i], l.g[i]), id = 'e' + (++eid);
      const keys = l.keys.slice(cut, i + 1), g = l.g.slice(cut, i + 1);
      G.edges.set(id, { id, a, b, keys, g, pts: g.map(p => g2ll(p[0], p[1])), info: l.ln });
      G.adj.get(a).push(id); if (b !== a) G.adj.get(b).push(id);
      cut = i;
    }
  }
}
// punto de la calle más cercano al clic (en píxeles de pantalla)
function snap(latlng, onlyEdges) {
  const P = map.latLngToLayerPoint(latlng); let best = null;
  const list = onlyEdges ? onlyEdges.map(id => G.edges.get(id)) : G.edges.values();
  for (const e of list) for (let i = 1; i < e.pts.length; i++) {
    const A = map.latLngToLayerPoint(e.pts[i - 1]), B = map.latLngToLayerPoint(e.pts[i]);
    const vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((P.x - A.x) * vx + (P.y - A.y) * vy) / L2));
    const d = Math.hypot(A.x + vx * t - P.x, A.y + vy * t - P.y);
    if (!best || d < best.d) best = { d, e, i, t };
  }
  return best;
}
// agrega un nodo en el punto del clic (o usa el vértice existente si está muy cerca) y rearma el grafo
function virtualAt(s) {
  const e = s.e, ga = e.g[s.i - 1], gb = e.g[s.i];
  const mpp = 40075016 * Math.cos(e.pts[s.i][0] * D2R) / WORLD; // metros por unidad
  const gx = ga[0] + (gb[0] - ga[0]) * s.t, gy = ga[1] + (gb[1] - ga[1]) * s.t;
  if (Math.hypot(gx - ga[0], gy - ga[1]) * mpp < 4) { G.virtual.push({ key: e.keys[s.i - 1] }); buildGraph(); return e.keys[s.i - 1]; }
  if (Math.hypot(gx - gb[0], gy - gb[1]) * mpp < 4) { G.virtual.push({ key: e.keys[s.i] }); buildGraph(); return e.keys[s.i]; }
  const key = gkey(gx, gy);
  let a = e.keys[s.i - 1], b = e.keys[s.i];
  const va = G.virtual.find(v => v.a && v.key === a), vb = G.virtual.find(v => v.a && v.key === b);
  if (va) { a = va.a; b = va.b; } else if (vb) { a = vb.a; b = vb.b; }
  G.virtual.push({ key, g: [gx, gy], a, b }); buildGraph();
  return key;
}
const endKey = () => G.path[G.path.length - 1];
function candidates() {
  if (isFree(endKey())) return [];
  const end = endKey(), prev = G.path[G.path.length - 2], all = G.adj.get(end) || [];
  const c = all.filter(id => { const e = G.edges.get(id), next = e.a === end ? e.keys[1] : e.keys[e.keys.length - 2]; return next !== prev; });
  return c.length ? c : all;
}
function appendEdge(e, from) {
  const keys = e.a === from ? e.keys : e.keys.slice().reverse();
  for (const k of keys.slice(1)) G.path.push(k);
}
function keyLL(k) { if (isFree(k)) return k.slice(2).split(',').map(Number); const n = G.nodes.get(k); if (n) return n.ll; const [x, y] = k.split(',').map(Number); return g2ll(x, y); }

const isFree = k => typeof k === 'string' && k.startsWith('f:');
async function traceClick(ev) {
  const oe = ev.originalEvent || {}, free = $('#freePts').checked || oe.ctrlKey || oe.altKey || oe.metaKey;
  // punto libre: para tramos que no están cargados en el mapa (se dibujan sobre la foto satelital)
  if (free) {
    G.steps.push(G.path.length); G.path.push('f:' + ev.latlng.lat.toFixed(7) + ',' + ev.latlng.lng.toFixed(7)); drawTrace(); return;
  }
  if (!G.edges.size) { try { await loadView(); } catch (err) { setInfo(err.message); return; } }
  if (!G.path.length || isFree(endKey())) {
    // empezar, o volver a una calle del mapa después de puntos libres
    const s = snap(ev.latlng);
    if (!s || s.d > 25) { setInfo(G.path.length ? 'Para volver al mapa, hacé clic justo sobre una calle (o seguí con puntos libres).' : 'Hacé clic justo sobre una calle para empezar (o activá "Puntos libres").'); return; }
    G.steps.push(G.path.length); G.path.push(virtualAt(s)); drawTrace(); return;
  }
  const s = snap(ev.latlng, candidates());
  if (!s || s.d > 25) { setInfo('Esa calle no sale del final del tramo: elegí una verde, o activá "Puntos libres" para cruzar por donde el mapa no tiene camino.'); flashCands(); return; }
  G.steps.push(G.path.length);
  let end = endKey(), e = s.e;
  if (oe.shiftKey) {
    const vk = virtualAt(s);
    e = (G.adj.get(end) || []).map(id => G.edges.get(id)).find(x => (x.a === end && x.b === vk) || (x.b === end && x.a === vk));
    if (!e) { G.steps.pop(); return; }
    appendEdge(e, end); drawTrace(); return;
  }
  appendEdge(e, end);
  await followRoad();
  drawTrace();
}

// seguir solo mientras no haya cruce; si se llega al borde de lo descargado, descargar lo siguiente
async function followRoad() {
  for (let guard = 0; guard < 400; guard++) {
    const end = endKey(); if (end === G.path[0] || isFree(end)) break;
    if (end.includes('.') && (G.adj.get(end) || []).length === 1) {
      const ll = keyLL(end), before = T.cache.size;
      try { await loadTiles(L.latLngBounds([ll[0] - 0.01, ll[1] - 0.01], [ll[0] + 0.01, ll[1] + 0.01])); } catch (e) { break; }
      if (T.cache.size === before) break;
      G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines);
      buildGraph(); drawNet(); continue;
    }
    const c = candidates(); if (c.length !== 1 || (G.adj.get(end) || []).length !== 2) break;
    appendEdge(G.edges.get(c[0]), end);
  }
}
function clearTraceLayers() { for (const k of ['candLayer', 'startMarker', 'netLayer']) if (G[k]) { map.removeLayer(G[k]); G[k] = null; } }
function drawNet() {
  if (G.netLayer) { map.removeLayer(G.netLayer); G.netLayer = null; }
  if ((traceMode() !== 'pick' && !sideOn()) || S.mode !== 'route') return;
  G.netLayer = L.layerGroup([...G.edges.values()].map(e => L.polyline(e.pts, { color: e.info.unpaved ? '#b08d5f' : '#4a7fd6', weight: 3, opacity: 0.6, interactive: false }))).addTo(map);
}
function drawTrace() {
  if (traceMode() !== 'pick') return;
  if (G.candLayer) { map.removeLayer(G.candLayer); G.candLayer = null; }
  if (G.startMarker) { map.removeLayer(G.startMarker); G.startMarker = null; }
  const geom = G.path.map(keyLL);
  const shown = $('#closed').checked && geom.length > 2 ? geom.concat([geom[0]]) : geom;
  setRouteGeom(geom.length > 1 ? shown : [], `${G.steps.length - 1} calles elegidas`);
  if (!G.path.length) { setInfo(G.edges.size ? 'Hacé clic sobre una calle para elegir dónde empieza el tramo.' : 'Acercá el mapa a la zona: se cargan las calles.'); return; }
  G.startMarker = L.circleMarker(geom[0], { radius: 7, color: '#111', weight: 2, fillColor: '#2ecc71', fillOpacity: 1, interactive: false }).addTo(map);
  const cands = G.nodes.has(endKey()) ? candidates() : [];
  const freeN = G.path.filter(isFree).length;
  G.candLayer = L.layerGroup([
    ...cands.map(id => L.polyline(G.edges.get(id).pts, { color: '#2ecc71', weight: 8, opacity: 0.85, dashArray: '10 8', interactive: false })),
    L.circleMarker(geom[geom.length - 1], { radius: 6, color: '#111', weight: 2, fillColor: '#e74c3c', fillOpacity: 1, interactive: false }),
  ]).addTo(map);
  if (geom.length < 2) setInfo(`Inicio marcado. Elegí por cuál calle verde salir (${cands.length} opciones).`);
  else if (isFree(endKey())) setInfo(`Recorrido: ${routeLen().toFixed(2)} km · ${freeN} puntos libres. Seguí marcando, o desactivá "Puntos libres" y hacé clic en una calle para volver al mapa.`);
  else if (!cands.length) setInfo(`Recorrido: ${(S.routeGeom.length ? routeLen() : 0).toFixed(2)} km · fin de la calle (activá "Puntos libres" para seguir por donde el mapa no tiene camino).`);
}
function routeLen() { const g = S.routeGeom; let d = 0; for (let i = 1; i < g.length; i++) d += map.distance(g[i - 1], g[i]); return d / 1000; }
function flashCands() { if (!G.candLayer) return; G.candLayer.eachLayer(l => l.setStyle && l.setStyle({ color: '#ffffff' })); setTimeout(() => drawTrace(), 350); }


// ---------- Caminos laterales ----------
// calles que salen del tramo o lo cruzan: se generan en 3D unidas al camino principal (sin cronómetro)
function sideOn() { return !!($('#sideRoads') && $('#sideRoads').checked); }
function pxDistTo(P, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const A = map.latLngToLayerPoint(pts[i - 1]), B = map.latLngToLayerPoint(pts[i]);
    const vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((P.x - A.x) * vx + (P.y - A.y) * vy) / L2));
    best = Math.min(best, Math.hypot(A.x + vx * t - P.x, A.y + vy * t - P.y));
  }
  return best;
}
// la calle es (casi toda) parte del tramo principal
function onRouteEdge(e) {
  const g = S.routeGeom; if (!g || g.length < 2) return false;
  let on = 0; for (const p of e.pts) if (pxDistTo(map.latLngToLayerPoint(p), g) < 6) on++;
  return on >= e.pts.length * 0.7;
}
async function sideClick(ev) {
  if (!G.edges.size) { try { await loadView(); } catch (err) { setInfo(err.message); return; } }
  const P = map.latLngToLayerPoint(ev.latlng);
  const hit = S.side.findIndex(sr => pxDistTo(P, sr.pts) < 12);
  if (hit >= 0) { S.side.splice(hit, 1); drawSide(); setInfo(`Camino lateral quitado · quedan ${S.side.length}.`); return; }
  const s = snap(ev.latlng);
  if (!s || s.d > 25) { setInfo('Hacé clic justo sobre una calle del mapa para agregarla como camino lateral.'); return; }
  if (onRouteEdge(s.e)) { setInfo('Esa calle es parte del tramo. Elegí una que salga del tramo o lo cruce.'); return; }
  // seguir la calle hasta el próximo cruce para los dos lados
  const used = new Set([s.e.id]), pts = s.e.pts.slice();
  let head = s.e.a, tail = s.e.b;
  for (const atEnd of [true, false]) {
    for (let guard = 0; guard < 200; guard++) {
      const node = atEnd ? tail : head, adj = G.adj.get(node) || [];
      if (adj.length !== 2) break;
      const nid = adj.find(id => !used.has(id)); if (!nid) break;
      const ne = G.edges.get(nid); if (onRouteEdge(ne)) break;
      used.add(nid);
      const fwd = ne.a === node, add = (fwd ? ne.pts : ne.pts.slice().reverse()).slice(1), next = fwd ? ne.b : ne.a;
      if (atEnd) { pts.push(...add); tail = next; } else { pts.unshift(...add.reverse()); head = next; }
    }
  }
  S.side.push({ pts: pts.map(p => [+p[0].toFixed(7), +p[1].toFixed(7)]), cls: s.e.info.cls, unpaved: !!s.e.info.unpaved });
  drawSide();
  let d = 0; for (let i = 1; i < pts.length; i++) d += map.distance(pts[i - 1], pts[i]);
  setInfo(`Camino lateral agregado (${Math.round(d)} m) · ${S.side.length} en total. Se genera hasta donde llega el margen de terreno.`);
}
function drawSide() {
  if (S.sideLayer) { map.removeLayer(S.sideLayer); S.sideLayer = null; }
  if (S.mode !== 'route' || !S.side.length) return;
  S.sideLayer = L.layerGroup(S.side.map(sr => L.polyline(sr.pts, { color: '#ff7a1a', weight: 6, opacity: 0.9, interactive: false }))).addTo(map);
}
$('#sideRoads').onchange = () => {
  if (sideOn()) { drawNet(); loadView().catch(e => setInfo(e.message)); }
  else if (traceMode() !== 'pick') clearTraceLayers();
  updateHint();
};
$('#clearSide').onclick = () => { S.side = []; drawSide(); setInfo('Caminos laterales borrados.'); };

// ---------- Zona ----------
$('#drawRect').onclick = () => { S.picking = 'rect1'; updateHint(); };
$('#pickSpawn').onclick = () => { S.picking = 'spawn'; updateHint(); };
$('#loadWays').onclick = () => loadWays().catch(e => log('Error: ' + e.message, 'err'));

async function loadWays() {
  if (!S.rectBounds) throw new Error('Primero dibujá la zona.');
  const b = S.rectBounds;
  log('Descargando calles de la zona…');
  const r = await loadTiles(b, 120);
  const [x0, y0] = ll2g(b.getNorth(), b.getWest()), [x1, y1] = ll2g(b.getSouth(), b.getEast());
  S.ways = [];
  for (const ln of r.lines) for (const piece of clipLine(ln.g, x0, y0, x1, y1)) {
    const c = ROAD_CLASS[ln.cls];
    S.ways.push({ pts: piece.map(p => g2ll(p[0], p[1])), width: c.w, key: ln.unpaved ? 'GRAVEL' : 'ROAD', mat: ln.unpaved ? 'gravel' : 'asphalt', rank: c.rank, bridge: ln.bridge, tunnel: ln.tunnel, name: ln.cls });
  }
  if (S.waysLayer) map.removeLayer(S.waysLayer);
  S.waysLayer = L.layerGroup(S.ways.map(w => L.polyline(w.pts, { color: w.mat === 'gravel' ? '#c8a165' : '#00b4ff', weight: 3, interactive: false }))).addTo(map);
  log(`${S.ways.length} tramos de calle encontrados.`, 'ok');
}

// ---------- Búsqueda ----------
$('#search').onsubmit = async e => {
  e.preventDefault(); const q = $('#q').value.trim(); if (!q) return;
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) { map.setView([+m[1], +m[2]], 15); return; }
  const fail = t => { $('#q').value = ''; $('#q').placeholder = t; };
  try {
    const j = await fetchT('https://photon.komoot.io/api/?limit=1&q=' + encodeURIComponent(q), { leer: r => r.json() }), f = j.features && j.features[0];
    if (f) {
      const ext = f.properties.extent;
      if (ext) map.fitBounds([[ext[3], ext[0]], [ext[1], ext[2]]]); else map.setView([f.geometry.coordinates[1], f.geometry.coordinates[0]], 14);
      return;
    }
  } catch (err) { }
  try {
    const j = await fetchT('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q), { leer: r => r.json() });
    if (j.length) { const bb = j[0].boundingbox.map(Number); map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]]); return; }
    fail('No encontrado');
  } catch (err) { fail('No encontrado (probá con coordenadas: -32.95, -60.65)'); }
};

// ---------- Caché local (IndexedDB): lo que se descarga una vez queda guardado para todos los proyectos ----------
const LOCAL = {
  db: null,
  open() { if (this.db) return this.db; this.db = new Promise((res, rej) => { try { const r = indexedDB.open('generador-pistas', 3); r.onupgradeneeded = () => { const d = r.result; for (const n of ['tiles', 'mats', 'refs', 'pack']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }).catch(() => null); return this.db; },
  async get(store, k) { const d = await this.open(); if (!d) return null; return new Promise(res => { try { const q = d.transaction(store).objectStore(store).get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); } catch (e) { res(null); } }); },
  async put(store, k, v) { const d = await this.open(); if (!d) return; return new Promise(res => { try { const t = d.transaction(store, 'readwrite'); t.objectStore(store).put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); } catch (e) { res(); } }); },
  async all(store) { const d = await this.open(); if (!d) return []; return new Promise(res => { try { const out = [], c = d.transaction(store).objectStore(store).openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); }; c.onerror = () => res(out); } catch (e) { res([]); } }); },
  async del(store, k) { const d = await this.open(); if (!d) return; return new Promise(res => { try { const t = d.transaction(store, 'readwrite'); t.objectStore(store).delete(k); t.oncomplete = () => res(); } catch (e) { res(); } }); },
  async clear(store) { const d = await this.open(); if (!d) return; return new Promise(res => { try { const t = d.transaction(store, 'readwrite'); t.objectStore(store).clear(); t.oncomplete = () => res(); } catch (e) { res(); } }); },
  // descarga con caché: la segunda vez (en cualquier proyecto) sale de la compu, sin volver a pedirla
  async fetchBlob(url, { cache = true, ms = FETCH_MS.elevacion } = {}) {
    if (cache) { const hit = await this.get('tiles', url); if (hit) return hit; }
    const b = await fetchT(url, { ms, leer: r => { if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } return r.blob(); } });
    if (cache) this.put('tiles', url, b); return b;
  },
};
// ---------- Fuentes abiertas del catálogo de OpenAerialMap (HOT): Copernicus DEM, imágenes de drones con licencia libre ----------
const COP_ATTR = 'Copernicus DEM GLO-30: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved';
const copItemId = (latF, lonF) => `Copernicus_DSM_COG_10_${latF < 0 ? 'S' : 'N'}${String(Math.abs(latF)).padStart(2, '0')}_00_${lonF < 0 ? 'W' : 'E'}${String(Math.abs(lonF)).padStart(3, '0')}_00_DEM`;
const COP_MISSING = new Set(); // celdas sin dato (mar): no se vuelven a pedir
async function decodeRGBTile(blob, ctx, fn) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  ctx.clearRect(0, 0, 256, 256); ctx.drawImage(bmp, 0, 0); const d = ctx.getImageData(0, 0, 256, 256).data, a = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) a[i] = d[i * 4 + 3] < 128 ? NaN : fn(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  return a;
}
// un tile de Copernicus GLO-30 (Terrain-RGB) armado con las celdas de 1° que toca; null si no hay dato
const HOT = { stac: 'https://api.imagery.hotosm.org/stac', raster: 'https://api.imagery.hotosm.org/raster' }; // elevación Copernicus GLO-30 (datos de altura, no imágenes)
async function copTile(z, x, y, ctx) {
  const n = 2 ** z, lon0 = x / n * 360 - 180, lon1 = (x + 1) / n * 360 - 180, lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) / D2R, latN = lat(y), latS = lat(y + 1);
  let out = null;
  for (let la = Math.floor(latS); la <= Math.floor(latN - 1e-9); la++) for (let lo = Math.floor(lon0); lo <= Math.floor(lon1 - 1e-9); lo++) {
    const id = copItemId(la, lo); if (COP_MISSING.has(id)) continue;
    try {
      const b = await LOCAL.fetchBlob(`${HOT.raster}/collections/cop-dem-glo-30/items/${id}/tiles/WebMercatorQuad/${z}/${x}/${y}.png?assets=data&algorithm=terrainrgb`);
      const a = await decodeRGBTile(b, ctx, (r, g, bb) => -10000 + (r * 65536 + g * 256 + bb) * 0.1);
      if (!out) out = a; else for (let i = 0; i < 65536; i++) if (isNaN(out[i])) out[i] = a[i];
    } catch (e) { if (e.status === 404) COP_MISSING.add(id); }
  }
  return out;
}

// ---------- Elevación: Copernicus GLO-30 (HOT) o Terrain Tiles Terrarium (AWS Open Data) ----------
const DEM = {
  z: 14, tiles: new Map(), custom: [],
  px(lat, lon) { const n = 2 ** this.z * 256; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * n]; },
  async load(s, w, n, e, z) {
    this.z = z; this.tiles = new Map(); this.spikes = 0; this.used = { cop: 0, ter: 0 }; this.terTiles = new Set(); this.src = $('#demSrc') ? $('#demSrc').value : 'auto';
    const [x0, y0] = this.px(n, w).map(v => Math.floor(v / 256)), [x1, y1] = this.px(s, e).map(v => Math.floor(v / 256));
    const jobs = []; for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) jobs.push([x, y]);
    let done = 0; const cv = document.createElement('canvas'); cv.width = cv.height = 256; const ctx = cv.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    const worker = async () => {
      while (jobs.length) {
        const [x, y] = jobs.pop();
        for (let tries = 0; tries < 3; tries++) {
          try {
            // Copernicus GLO-30 primero (más preciso que SRTM); donde no hay, Terrarium
            let a = this.src !== 'terrarium' ? await copTile(z, x, y, ctx) : null;
            const holes = a ? a.reduce((c, v) => c + (isNaN(v) ? 1 : 0), 0) : 65536;
            if (holes) {
              // sin conversión de color: un byte rojo corrido 1 valor = 256 m de error (picos gigantes)
              const t = await decodeRGBTile(await LOCAL.fetchBlob(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`), ctx, (r, g, b) => r * 256 + g + b / 256 - 32768);
              if (!a) a = t; else for (let i = 0; i < 65536; i++) if (isNaN(a[i])) a[i] = t[i];
              this.used.ter++; this.terTiles.add(x + ',' + y); // tile completado con Terrarium (SRTM, menos preciso)
            } else this.used.cop++;
            for (let i = 0; i < 65536; i++) if (isNaN(a[i])) a[i] = 0;
            // quitar picos: un punto que se aparta más de 25 m de la mediana de sus vecinos se reemplaza por la mediana
            const fix = new Float32Array(a); let nfix = 0;
            for (let yy = 1; yy < 255; yy++) for (let xx = 1; xx < 255; xx++) {
              const nb = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) nb.push(a[(yy + dy) * 256 + xx + dx]);
              nb.sort((p, q) => p - q); const med = (nb[3] + nb[4]) / 2, v = a[yy * 256 + xx];
              if (Math.abs(v - med) > 25 && Math.abs(v - med) > 3 * (nb[6] - nb[1] + 1)) { fix[yy * 256 + xx] = med; nfix++; }
            }
            for (let yy = 0; yy < 256; yy += 255) for (let xx = 0; xx < 256; xx++) { const k = yy * 256 + xx, k2 = (yy ? 254 : 1) * 256 + xx; if (Math.abs(a[k] - fix[k2]) > 60) { fix[k] = fix[k2]; nfix++; } }
            for (let xx = 0; xx < 256; xx += 255) for (let yy = 0; yy < 256; yy++) { const k = yy * 256 + xx, k2 = yy * 256 + (xx ? 254 : 1); if (Math.abs(a[k] - fix[k2]) > 60) { fix[k] = fix[k2]; nfix++; } }
            a.set(fix); if (nfix) DEM.spikes = (DEM.spikes || 0) + nfix;
            this.tiles.set(x + ',' + y, a); break;
          } catch (err) { if (tries === 2) log(`Tile de elevación ${x},${y} falló`, 'err'); }
        }
        done++; if (done % 10 === 0) $('#prog').textContent = `Elevación: ${done} tiles`;
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    this.smooth(this.smoothM ?? 30);
  },
  // Etapa 5: el modelo de 30 m viene remuestreado por vecino más cercano (terrazas de ~30 m con escalones de ~1 m). Se suaviza con un
  // promedio en caja (dos pasadas separables ≈ campana) de 'suavizado_modelo_m' (PROVISIONAL), cruzando los bordes de los tiles.
  smooth(m) { if (!(m > 0) || !this.tiles.size) return; const lat = -53.8, mpp = 156543.03 * Math.cos((this.lat0 ?? lat) * D2R) / 2 ** this.z, r = Math.max(1, Math.round(m / 2 / mpp));
    for (const pass of [0, 1]) for (const dir of [0, 1]) { const out = new Map();
      for (const [k, a] of this.tiles) { const [tx, ty] = k.split(',').map(Number), b = new Float32Array(65536);
        for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { let t = 0, c = 0; for (let q = -r; q <= r; q++) { const v = dir ? this.pix(tx * 256 + x, ty * 256 + y + q) : this.pix(tx * 256 + x + q, ty * 256 + y); if (!isNaN(v)) { t += v; c++; } } b[y * 256 + x] = c ? t / c : a[y * 256 + x]; }
        out.set(k, b); }
      this.tiles = out; void pass; }
    this.smoothed = { m, r, mpp }; },
  pix(X, Y) { const t = this.tiles.get((X >> 8) + ',' + (Y >> 8)); return t ? t[(Y & 255) * 256 + (X & 255)] : NaN; },
  sample(lat, lon) {
    for (const R of this.custom) { const v = R.sample(lat, lon); if (isFinite(v)) return v; } // modelo propio (MDE-Ar, LiDAR…) donde cubre
    let [fx, fy] = this.px(lat, lon); fx -= 0.5; fy -= 0.5;
    const X = Math.floor(fx), Y = Math.floor(fy), a = fx - X, b = fy - Y;
    const v = this.pix(X, Y) * (1 - a) * (1 - b) + this.pix(X + 1, Y) * a * (1 - b) + this.pix(X, Y + 1) * (1 - a) * b + this.pix(X + 1, Y + 1) * a * b;
    return isNaN(v) ? (this.pix(X, Y) || 0) : v;
  },
  covered(lat, lon) { for (const R of this.custom) if (isFinite(R.sample(lat, lon))) return R.name; return null; },
  // de qué modelo sale la altura en este punto (para el reporte de validación)
  sourceAt(lat, lon) { const c = this.covered(lat, lon); if (c) return c; const [fx, fy] = this.px(lat, lon), k = (Math.floor(fx) >> 8) + ',' + (Math.floor(fy) >> 8);
    return this.src === 'terrarium' || (this.terTiles && this.terTiles.has(k)) ? 'Terrarium (SRTM)' : 'Copernicus GLO-30'; },
  tileCount(s, w, n, e, z) { const o = this.z; this.z = z; const [x0, y0] = this.px(n, w).map(v => Math.floor(v / 256)), [x1, y1] = this.px(s, e).map(v => Math.floor(v / 256)); this.z = o; return (x1 - x0 + 3) * (y1 - y0 + 3); },
};

// microrrelieve sembrado del terreno (Etapa 5, PROVISIONAL): ondulación suave de pocos cm que el modelo de 30 m no tiene
function microAt(x, y) { const T = PHYSG.ent('terreno'); if (!T || !PHYSG.on('terreno')) return 0; const a = +T.microrrelieve_m || 0, L = +T.microrrelieve_tamano_m || 6; if (!a) return 0;
  return (vn2(x / L, y / L, 777) - 0.5) * 2 * a * 0.7 + (vn2(x / (L * 3.3), y / (L * 3.3), 778) - 0.5) * 2 * a * 0.6; }
// ---------- Superficies ----------
// mu = agarre relativo (FRICTION de Assetto Corsa). sin = [alto, largo] de la vibración del suelo
const SURF = {
  ROAD:   { name: 'Asfalto',        mu: 0.99, col: [58, 58, 60],    amp: 14, sin: [0, 0],        damp: 0,    ui: '#6b6f75' },
  STONY:  { name: 'Pedregoso (huellas)', mu: 0.80, col: [150, 120, 90], amp: 34, sin: [0.008, 0.35], damp: 0.03, ui: '#a0704a' },
  STONYL: { name: 'Pedregoso suelto (lomo y bordes)', mu: 0.74, col: [160, 128, 96], amp: 44, sin: [0.012, 0.3], damp: 0.05, ui: '#c08a5a' },
  GRAVEL: { name: 'Ripio (huellas firmes)', mu: 0.85, col: [140, 118, 86],  amp: 30, sin: [0.002, 0.6],  damp: 0.002, ui: '#b08d5f', dirtAdd: 0, csp: 'GRAVEL', cspMod: 'FIRM' },
  DSLOPE: { name: 'Cuneta: talud interior de ripio suelto', mu: 0.66, col: [150, 128, 96], amp: 40, sin: [0.008, 0.4], damp: 0.06, ui: '#9c8a6a', dirt: true },
  DBOT:   { name: 'Cuneta: fondo de tierra blanda', mu: 0.58, col: [150, 136, 112], amp: 22, sin: [0.006, 0.5], damp: 0.30, ui: '#8a7a60', dirt: true },
  DWALL:  { name: 'Cuneta: talud exterior de tierra firme', mu: 0.70, col: [74, 62, 48], amp: 26, sin: [0.004, 0.6], damp: 0.02, ui: '#5a4a38', dirt: true },
  GRAVELN: { name: 'Ripio normal', mu: 0.79, col: [146, 124, 92], amp: 34, sin: [0.005, 0.5], damp: 0.035, ui: '#bf9a68' },
  BLOOSE: { name: 'Borde: franja de ripio suelto', mu: 0.74, col: [160, 150, 132], amp: 40, sin: [0.005, 0.35], damp: 0.01, ui: '#b9a98a', dirtAdd: 0 },
  BANQ:   { name: 'Banquina ancha (tierra y ripio)', mu: 0.76, col: [140, 126, 104], amp: 30, sin: [0.004, 0.5], damp: 0.005, ui: '#a08c6c', dirtAdd: 0 },
  CORDON: { name: 'Cordón de tierra removida', mu: 0.62, col: [92, 78, 60], amp: 30, sin: [0.008, 0.4], damp: 0.04, ui: '#5c4c3a', dirt: true },
  BANK:   { name: 'Banco de ripio (afuera de la curva)', mu: 0.62, col: [168, 146, 112], amp: 46, sin: [0.010, 0.35], damp: 0.12, ui: '#e3c07a' },
  STONYN: { name: 'Pedregoso normal', mu: 0.77, col: [154, 124, 94], amp: 38, sin: [0.010, 0.32], damp: 0.045, ui: '#b07c52' },
  STONYB: { name: 'Banco pedregoso (afuera de la curva)', mu: 0.60, col: [170, 138, 104], amp: 50, sin: [0.014, 0.3], damp: 0.14, ui: '#d0955e' },
  WET:    { name: 'Mojado',         mu: 0.78, col: [34, 36, 40],    amp: 7,  sin: [0, 0],        damp: 0,    ui: '#3d6fa8' },
  CLAY:   { name: 'Tierra arcillosa', mu: 0.79, col: [132, 108, 80],  amp: 26, sin: [0.005, 0.65], damp: 0.024, ui: '#8a6446' },
  LOOSE:  { name: 'Ripio suelto y piedras (centro y bordes)', mu: 0.78, col: [162, 140, 106], amp: 42, sin: [0.003, 0.5],   damp: 0.004, ui: '#d9b26f', dirtAdd: 0, csp: 'GRAVEL', cspMod: 'LOOSE' },
  MUD:    { name: 'Barro',          mu: 0.55, col: [86, 64, 42],    amp: 18, sin: [0.012, 0.9],  damp: 0.12, ui: '#6e4b2a' },
  SNOW:   { name: 'Nieve',          mu: 0.50, col: [232, 236, 242], amp: 9,  sin: [0.006, 0.8],  damp: 0.04, ui: '#e8eef6', csp: 'SNOW', cspMod: 'REGULAR' },
  ICE:    { name: 'Hielo',          mu: 0.25, col: [186, 205, 222], amp: 6,  sin: [0, 0],        damp: 0,    ui: '#8fd3ff', csp: 'ICE', cspMod: 'REGULAR' }, // 11/12 (Lucas autorizó): tipo de superficie de CSP ≥0.2.5 (física de hielo/nieve según el neumático, clavos). FRICTION a definir con la prueba de manejo (A: 0,25 / B: 0,95)
  GRASS:  { name: 'Pasto',          mu: 0.60, col: [82, 106, 50],   amp: 22, sin: [0.01, 0.7],   damp: 0.03, ui: '#4f6b32', off: true, csp: 'GRASS', cspMod: 'REGULAR' },
  POWDER: { name: 'Nieve profunda', mu: 0.40, col: [244, 246, 250], amp: 6,  sin: [0.02, 1.2],   damp: 0.2,  ui: '#ffffff', off: true },
  ROCK:   { name: 'Roca',           mu: 0.85, col: [118, 116, 110], amp: 26, sin: [0.015, 0.6],  damp: 0,    ui: '#77756f', off: true },
  SAND:   { name: 'Arena',          mu: 0.60, col: [206, 186, 140], amp: 14, sin: [0.006, 1.0],  damp: 0.3,  ui: '#cebb8c', off: true },
  DITCH:  { name: 'Cuneta',         mu: 0.55, col: [74, 70, 46],    amp: 22, sin: [0.012, 0.6],  damp: 0.12, ui: '#4a462e', off: true },
  WALL:   { name: 'Obstáculo',      mu: 0.30, col: [90, 70, 50],    amp: 10, sin: [0, 0],        damp: 0,    ui: '#5a4632', off: true },
  SOFT:   { name: 'Cuneta blanda (barro y agua)', mu: 0.45, col: [70, 62, 48], amp: 16, sin: [0.02, 0.8], damp: 0.35, ui: '#5a4a34', off: true },
  PUDDLE: { name: 'Charco poco profundo', mu: 0.66, col: [92, 84, 66], amp: 8, sin: [0.004, 0.6], damp: 0.03, ui: '#6f8a9a', dirtAdd: 0 }, // ~20 % menos agarre que el ripio, frena poco
  POOL:   { name: 'Charco profundo', mu: 0.60, col: [80, 76, 62], amp: 8, sin: [0.008, 0.9], damp: 0.12, ui: '#4f6f86', dirtAdd: 0 }, // >8 cm: aquaplaning leve y arrastre
  WATER:  { name: 'Agua',           mu: 0.50, col: [52, 92, 120],   amp: 8,  sin: [0.02, 2.0],   damp: 0.6,  ui: '#3a6f9a', off: true },
};
// ---------- DEFINICIÓN CENTRAL DE MATERIALES ----------
// Una sola clave de superficie (la misma del editor y del mapa) define las tres capas:
//  · física (SURF: agarre, amortiguación/resistencia a la rodadura, vibración) → surfaces.ini de Assetto Corsa
//  · geometría (geo: cuánto de cada irregularidad lleva la malla del camino) → RELIEF.at
//  · visual (lib: qué texturas de la biblioteca usa; el relieve pintado sale del mismo RELIEF.at) → tiras del camino y multicapa
// Si se cambia la superficie de un tramo, cambian las tres juntas. Valores de geometría: multiplicadores del relieve de ripio (1 = ripio normal).
// AC no separa agarre longitudinal y lateral ni tiene grava que se mueva: FRICTION es único y DAMPING hace de resistencia a la rodadura.
const GEO_DEF = { ondul: 1, rut: 1, berm: 1, corrug: 1, hole: 1, deep: 1, mound: 1, erosion: 1, water: 1, morro: 1, patch: 0 };
const MATDEF = Object.fromEntries(Object.entries({
  ROAD:   { cat: 'calzada', desc: 'Asfalto: ondulaciones suaves, parches de reparación con escalón de pocos mm, pozos solo si está muy gastado.', geo: { ondul: 0.25, rut: 0.12, berm: 0, corrug: 0, hole: 0.12, deep: 0.25, mound: 0, erosion: 0, water: 0, morro: 0.25, patch: 1 }, lib: { det: 'det_road' } },
  WET:    { cat: 'calzada', desc: 'Asfalto mojado: misma forma que el asfalto, menos agarre.', geo: { ondul: 0.25, rut: 0.12, berm: 0, corrug: 0, hole: 0.15, deep: 0.25, mound: 0, erosion: 0, water: 0.3, morro: 0.25, patch: 1 } },
  GRAVEL: { cat: 'calzada', desc: 'Ripio compactado: huellas firmes, lomo central, serrucho en frenadas, baches y pozos ocasionales.', geo: {}, lib: { det: 'det_road' } },
  STONY:  { cat: 'calzada', desc: 'Piso pedregoso: cantos grandes y medianos sobre tierra compactada; huellas firmes, piso irregular.', geo: { mound: 1.4 }, lib: { det: 'det_road_e' } },
  STONYL: { cat: 'calzada', desc: 'Piso pedregoso suelto (lomo y bordes): piedras sueltas.', geo: { rut: 0.6, berm: 1.2, corrug: 1.1, hole: 0.9, mound: 2.0, ondul: 1.2 }, lib: { det: 'det_road_e' } },
  DSLOPE: { cat: 'cuneta', desc: 'Talud interior de la cuneta: ripio suelto que viene del camino, poco agarre (te chupa hacia la cuneta).', lib: { det: 'det_loose' } },
  DBOT:   { cat: 'cuneta', desc: 'Fondo de la cuneta: tierra fina asentada, blanda, frena mucho (DAMPING alto).', lib: { det: 'det_ditch' } },
  DWALL:  { cat: 'cuneta', desc: 'Talud exterior de la cuneta: tierra firme y empinada; con velocidad se golpea y cuesta subir.', lib: { det: 'det_dirt' } },
  BLOOSE: { cat: 'cuneta', desc: 'Franja de ripio suelto del borde (piedras más grandes y redondeadas): menos agarre y algo de freno.', lib: { det: 'det_loose' } },
  BANQ:   { cat: 'cuneta', desc: 'Banquina ancha de tierra y ripio compactado (tipo C): se puede pisar, agarre algo menor que el ripio.', lib: { det: 'det_dirt' } },
  CORDON: { cat: 'cuneta', desc: 'Cordón de tierra removida por la máquina: si te subís, salto o golpe; frena.', lib: { det: 'det_dirt' } },
  GRAVELN: { cat: 'calzada', desc: 'Ripio normal: entre la huella y el lomo, algo de grava suelta.', geo: {}, lib: { det: 'det_road' } },
  BANK:   { cat: 'calzada', desc: 'Banco de ripio suelto afuera de la curva: pesado, frena y con poco agarre lateral.', geo: { rut: 0.5, berm: 1.5, corrug: 1.2, hole: 0.7, mound: 2.0, ondul: 1.2 }, lib: { det: 'det_road' } },
  STONYN: { cat: 'calzada', desc: 'Pedregoso normal: entre la huella y el lomo.', geo: { mound: 1.4 }, lib: { det: 'det_road_e' } },
  STONYB: { cat: 'calzada', desc: 'Banco pedregoso afuera de la curva: piedras grandes sueltas.', geo: { rut: 0.5, berm: 1.4, corrug: 1.2, hole: 0.8, mound: 2.2, ondul: 1.2 }, lib: { det: 'det_road_e' } },
  LOOSE:  { cat: 'calzada', desc: 'Ripio suelto y grueso: más piedras y montoncitos, bordos de grava, serrucho marcado; huellas menos hundidas.', geo: { rut: 0.6, berm: 1.5, corrug: 1.3, hole: 0.8, mound: 1.8, ondul: 1.2 }, lib: { det: 'det_road' } },
  CLAY:   { cat: 'calzada', desc: 'Tierra compactada (algo húmeda): huellas más hondas, más baches, charcos y surcos de agua; menos piedras.', geo: { rut: 1.35, hole: 1.25, corrug: 0.6, mound: 0.6, erosion: 1.3, water: 1.3 }, lib: { det: 'det_dirt' } },
  MUD:    { cat: 'calzada', desc: 'Barro: huellas muy hondas, pozos y ondulación fuerte; casi sin piedras.', geo: { rut: 1.8, hole: 1.5, deep: 1.3, ondul: 1.5, corrug: 0.3, mound: 0.3, erosion: 1.2, water: 1.6 }, lib: { det: 'det_dirt' } },
  SNOW:   { cat: 'calzada', desc: 'Nieve pisada: huellas marcadas, superficie blanda.', geo: { rut: 1.2, ondul: 0.6, berm: 0.4, corrug: 0.2, hole: 0.3, deep: 0.2, mound: 0.2, erosion: 0, water: 0, morro: 0.5 } },
  ICE:    { cat: 'calzada', desc: 'Hielo: casi liso.', geo: { rut: 0.3, ondul: 0.3, berm: 0, corrug: 0, hole: 0.1, deep: 0, mound: 0, erosion: 0, water: 0, morro: 0.3 } },
  GRASS:  { cat: 'costado', desc: 'Pasto (banquina, talud, terreno).', lib: { det: 'det_grass' } }, DITCH: { cat: 'cuneta', desc: 'Cuneta.', lib: { det: 'det_ditch' } },
  SOFT:   { cat: 'cuneta', desc: 'Cuneta con barro y agua.', lib: { det: 'det_ditch' } }, ROCK: { cat: 'entorno', desc: 'Roca.', lib: { det: 'det_rock' } },
}).map(([k, d]) => [k, { key: k, name: SURF[k] ? SURF[k].name : k, phys: SURF[k], geo: { ...GEO_DEF, ...(d.geo || {}) }, lib: d.lib || {}, cat: d.cat, desc: d.desc }]));
// mezcla de geometría entre dos materiales (transición de ~16 m que arma el núcleo)
function geoMix(c) { const m = c && c.key; if (!m) return GEO_DEF; const A = (MATDEF[m.a] || MATDEF.GRAVEL).geo; if (!m.t || m.a === m.b) return A;
  const B = (MATDEF[m.b] || MATDEF.GRAVEL).geo, o = {}; for (const k in GEO_DEF) o[k] = A[k] * (1 - m.t) + B[k] * m.t; return o; }
const MAT2KEY = Object.fromEntries(Object.entries(Core.MAT).map(([k, m]) => [m, k]));
// texturas extra del terreno (material -> color base)
const TEXDEF = {
  line: { col: [235, 235, 230], amp: 6 }, forest: { col: [58, 72, 38], amp: 26 }, farmland: { col: [128, 122, 70], amp: 20, rows: true },
  wetland: { col: [70, 84, 52], amp: 22 }, rock: { col: [118, 116, 110], amp: 28 }, sand: { col: [206, 186, 140], amp: 14 },
  water: { col: [52, 92, 120], amp: 8 }, urban: { col: [112, 116, 96], amp: 22 }, ditchside: { col: [88, 82, 58], amp: 20 }, ditchmud: { col: [70, 62, 48], amp: 16 }, ditchrock: { col: [110, 104, 92], amp: 26 },
  banner: { col: [200, 200, 200], amp: 0 }, bconc: { col: [154, 152, 144], amp: 0 }, brail: { col: [190, 195, 198], amp: 0 }, bwall: { col: [217, 210, 194], amp: 0 }, broofr: { col: [150, 46, 36], amp: 0 }, broofb: { col: [44, 78, 130], amp: 0 }, broofg: { col: [52, 104, 64], amp: 0 }, broofs: { col: [150, 150, 146], amp: 0 }, fpost: { col: [107, 90, 68], amp: 0 }, fwire: { col: [74, 74, 70], amp: 0 }, fgate: { col: [123, 100, 72], amp: 0 }, ditch: { col: [74, 70, 46], amp: 24 }, verge: { col: [120, 112, 92], amp: 22 }, bark: { col: [84, 62, 44], amp: 20, rows: true }, boulder: { col: [128, 124, 116], amp: 30 },
};
const ROAD_KEYS = ['ROAD', 'STONY', 'GRAVEL', 'CLAY', 'WET', 'LOOSE', 'MUD', 'SNOW', 'ICE'];
function surfKeyOpciones() { return ROAD_KEYS.map(k => `<option value="${k}">${escHtml(SURF[k].name)} (agarre ${Math.round(SURF[k].mu * 100)}%)</option>`).join(''); } // 14/12: se rearma después de cargar parametros_fisicos.json (mostraba agarres viejos)
$('#surfKey').innerHTML = surfKeyOpciones();
$('#surfKey').value = ROAD_KEYS.includes('GRAVEL') ? 'GRAVEL' : ROAD_KEYS[0]; $('#surfKey').addEventListener('change', () => { $('#surfKey').dataset.manual = '1'; });

// ---------- Texturas procedurales ----------
// PRNG de texturas: rngOf() es una function declaration (hoisted), así que se puede usar acá
// aunque esté definida al final del archivo. Cada llamada arranca una secuencia NUEVA con
// semilla literal fija: regenerar la misma textura dos veces da exactamente los mismos píxeles.
// Las variantes por material se derivan sólo del nombre (hash FNV-1a): nunca Date.now,
// Math.random ni estado global mutable. Las distribuciones/rangos son los originales.
const TEX_SEEDS = Object.freeze({
  makeTex: 0x1A2B3C4D, makeTreeTex: 0x2B3C4D5E, roadNoise: 0x3C4D5E6F, roadTex: 0x4D5E6F70,
  groundNoise: 0x5E6F7081, groundTex: 0x6F708192, bareTreeTex: 0x708192A3, treeTex2: 0x8192A3B4,
  barkTex: 0x92A3B4C5, earthNoise: 0xA3B4C5D6, earthTex: 0xB4C5D6E7, ditchNoise: 0xC5D6E7F8,
  ditchTex: 0xD6E7F809, clayNoise: 0xE7F8091A, overcastTex: 0xF8091A2B, skyTex: 0x091A2B3C,
  objTex: 0x1A2B3C4E,
});
const texStrSeed = s => { let h = 0x811C9DC5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const texRng = seed => rngOf(seed >>> 0);
const texRange = R => (a, b) => a + R() * (b - a);
function makeTex(mat) {
  const R = texRng(TEX_SEEDS.makeTex ^ texStrSeed(mat));
  const c = document.createElement('canvas'), N = mat === 'line' ? 64 : 512; c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const s = TEXDEF[mat] || SURF[MAT2KEY[mat]];
  const base = s.col, amp = s.amp;
  const blot = new Float32Array(16 * 16).map(() => R() * 2 - 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const bx = x / N * 16, by = y / N * 16, i0 = Math.floor(bx), j0 = Math.floor(by), fx = bx - i0, fy = by - j0;
    const g = (i, j) => blot[((j & 15) * 16) + (i & 15)];
    const big = g(i0, j0) * (1 - fx) * (1 - fy) + g(i0 + 1, j0) * fx * (1 - fy) + g(i0, j0 + 1) * (1 - fx) * fy + g(i0 + 1, j0 + 1) * fx * fy;
    let n = (R() * 2 - 1) * amp + big * amp * 0.8;
    if (mat === 'wet' && R() < 0.004) n += 60; // reflejos
    if (mat === 'ice') n += Math.sin((x + y * 0.3) / 9) * 6;
    if (s.rows) n += Math.sin(x / 6) * 14;
    if (mat === 'forest' && R() < 0.02) n -= 30;
    const k = (y * N + x) * 4;
    d[k] = base[0] + n; d[k + 1] = base[1] + n * (mat === 'grass' || mat === 'forest' ? 1.2 : 1); d[k + 2] = base[2] + n * 0.9; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return c;
}
const canvasBlob = c => new Promise(r => c.toBlob(r, 'image/png'));
const LAND_SURF = { scrub: ['GRASS', 'grass'], grass: ['GRASS', 'grass'], farmland: ['GRASS', 'farmland'], wood: ['GRASS', 'forest'], wetland: ['MUD', 'wetland'], rock: ['ROCK', 'rock'], sand: ['SAND', 'sand'], ice: ['ICE', 'ice'], urban: ['GRASS', 'urban'] };
// árboles: pino, árbol de hoja y arbusto, con fondo transparente
function makeTreeTex() {
  const W = 768, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), R = texRng(TEX_SEEDS.makeTreeTex), rnd = texRange(R);
  const leaf = (cx, cy, r, base) => { for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = R() * r; const s = rnd(-22, 18); x.fillStyle = `rgb(${base[0] + s},${base[1] + s},${base[2] + s * 0.6})`; x.beginPath(); x.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.9, rnd(r * 0.25, r * 0.5), 0, 6.28); x.fill(); } };
  // pino
  x.fillStyle = '#4a3423'; x.fillRect(122, 200, 12, 56);
  for (let i = 0; i < 7; i++) { const y = 210 - i * 30, w = 110 - i * 14; const s = rnd(-10, 10); x.fillStyle = `rgb(${34 + s},${62 + s},${38 + s})`; x.beginPath(); x.moveTo(128 - w / 2, y); x.lineTo(128 + w / 2, y); x.lineTo(128, y - 62); x.closePath(); x.fill(); }
  // árbol de hoja
  x.fillStyle = '#5a412b'; x.fillRect(376, 150, 16, 106); x.fillRect(368, 150, 6, 30);
  leaf(384, 100, 70, [62, 98, 42]); leaf(350, 120, 45, [70, 104, 46]); leaf(420, 118, 45, [56, 90, 38]);
  // arbusto
  leaf(640, 180, 72, [74, 100, 50]); leaf(600, 200, 50, [80, 108, 52]); leaf(680, 200, 50, [66, 94, 44]);
  return c;
}
const TEX = {};
[...Object.values(Core.MAT), ...Object.keys(TEXDEF)].forEach(m => TEX[m] = makeTex(m));
TEX.tree = makeTreeTex();

// ---------- Texturas más realistas (colores tomados del on-board de Aguas Blancas) ----------
// Antes había un `rnd` global alimentado por Math.random: su estado sobrevivía a cada
// regeneración. Ahora cada función crea su propio R/rnd con semilla fija (texRange/texRng).
function noiseField(N, cells, seed) { // ruido suave que se repite sin cortes
  const R = texRng(seed);
  const g = new Float32Array(cells * cells).map(() => R() * 2 - 1);
  return (x, y) => { const bx = x / N * cells, by = y / N * cells, i0 = Math.floor(bx), j0 = Math.floor(by), fx = bx - i0, fy = by - j0, G = (i, j) => g[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return G(i0, j0) * (1 - sx) * (1 - sy) + G(i0 + 1, j0) * sx * (1 - sy) + G(i0, j0 + 1) * (1 - sx) * sy + G(i0 + 1, j0 + 1) * sx * sy; };
}
// camino: el ancho del camino es el eje X de la textura (huellas de las ruedas, centro y bordes con piedra suelta)
function makeRoadTex(mat) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const R = texRng(TEX_SEEDS.roadTex ^ texStrSeed(mat)), rnd = texRange(R);
  const P = { gravel: { base: [134, 132, 124], amp: 22, rut: -12, stones: 0.06 }, loose: { base: [142, 139, 128], amp: 30, rut: -6, stones: 0.1 }, asphalt: { base: [62, 62, 64], amp: 10, rut: -6, stones: 0.004 }, wet: { base: [40, 41, 44], amp: 6, rut: -4, stones: 0 }, mud: { base: [88, 70, 50], amp: 18, rut: -16, stones: 0.01 } }[mat];
  const n1 = noiseField(N, 8, (TEX_SEEDS.roadNoise ^ texStrSeed(mat)) + 101), n2 = noiseField(N, 32, (TEX_SEEDS.roadNoise ^ texStrSeed(mat)) + 211);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N;
    const rut = Math.exp(-(((u - 0.27) / 0.07) ** 2)) + Math.exp(-(((u - 0.73) / 0.07) ** 2)); // huellas
    const edge = Math.max(0, Math.abs(u - 0.5) - 0.38) / 0.12;                                   // bordes
    let v = n1(x, y) * P.amp * 0.8 + n2(x, y) * P.amp * 0.5 + (R() - 0.5) * P.amp * (1 - rut * 0.6);
    v += rut * P.rut + edge * -18 + (1 - rut) * (Math.abs(u - 0.5) < 0.1 ? 6 : 0);
    const k = (y * N + x) * 4, g = edge > 0.6 && R() < 0.08 ? 14 : 0;
    d[k] = P.base[0] + v; d[k + 1] = P.base[1] + v + g; d[k + 2] = P.base[2] + v * 0.9; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // piedritas
  const count = Math.round(N * N * P.stones / 40);
  for (let i = 0; i < count; i++) {
    const x = R() * N, y = R() * N, u = x / N, inRut = Math.exp(-(((u - 0.27) / 0.07) ** 2)) + Math.exp(-(((u - 0.73) / 0.07) ** 2));
    if (R() < inRut * 0.7) continue;
    const l = rnd(-40, 40), r = rnd(0.8, 2.6);
    ctx.fillStyle = `rgb(${P.base[0] + l},${P.base[1] + l},${P.base[2] + l * 0.9})`; ctx.beginPath(); ctx.ellipse(x, y, r, r * rnd(0.6, 1), rnd(0, 3), 0, 6.3); ctx.fill();
  }
  return c;
}
// suelos naturales (pasto apagado, suelo de bosque con hojarasca y musgo)
function makeGroundTex(mat) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const R = texRng(TEX_SEEDS.groundTex ^ texStrSeed(mat)), rnd = texRange(R);
  const dry = $('#grassType') && $('#grassType').value === 'dry';
  const P = { grass: dry ? [[112, 96, 70], [128, 112, 78], 22] : [[62, 92, 40], [92, 114, 52], 24], forest: [[66, 62, 42], [62, 80, 44], 26], urban: [[104, 108, 86], [92, 100, 66], 22], farmland: [[124, 118, 74], [104, 112, 64], 20], wetland: [[70, 80, 52], [86, 84, 58], 22] }[mat];
  const n1 = noiseField(N, 6, (TEX_SEEDS.groundNoise ^ texStrSeed(mat)) + 211), n2 = noiseField(N, 24, (TEX_SEEDS.groundNoise ^ texStrSeed(mat)) + 307), n3 = noiseField(N, 64, (TEX_SEEDS.groundNoise ^ texStrSeed(mat)) + 401);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const m = (n1(x, y) + 1) / 2, A = P[0], B = P[1];
    const v = n2(x, y) * P[2] * 0.6 + n3(x, y) * P[2] * 0.4 + (R() - 0.5) * P[2] * 0.8;
    const k = (y * N + x) * 4;
    d[k] = A[0] + (B[0] - A[0]) * m + v; d[k + 1] = A[1] + (B[1] - A[1]) * m + v * 1.1; d[k + 2] = A[2] + (B[2] - A[2]) * m + v * 0.8; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (mat === 'forest') for (let i = 0; i < 2600; i++) { // hojarasca y ramitas
    const l = rnd(-25, 30); ctx.fillStyle = `rgba(${96 + l},${72 + l * 0.8},${44 + l * 0.5},0.8)`;
    ctx.beginPath(); ctx.ellipse(rnd(0, N), rnd(0, N), rnd(1, 2.6), rnd(0.6, 1.4), rnd(0, 3), 0, 6.3); ctx.fill();
  }
  if (mat === 'grass') for (let i = 0; i < 4000; i++) { // matas de pasto
    const l = rnd(-20, 25), x = rnd(0, N), y = rnd(0, N); ctx.strokeStyle = dry ? `rgba(${150 + l},${132 + l},${92 + l * 0.6},0.7)` : `rgba(${88 + l},${104 + l},${56 + l * 0.6},0.7)`;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd(-2, 2), y - rnd(2, 5)); ctx.stroke();
  }
  return c;
}
// invierno: lengas y ñires sin hojas (solo ramas finas), arbustos pelados
function makeBareTreeTex(c, x, S) {
  const R = texRng(TEX_SEEDS.bareTreeTex), rnd = texRange(R);
  const twig = (x0, y0, len, ang, w, depth, col) => {
    if (depth === 0 || len < 2) return;
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 - Math.sin(ang) * len;
    x.strokeStyle = col; x.lineWidth = Math.max(0.6, w); x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
    const n = depth > 3 ? 2 : 3;
    for (let i = 0; i < n; i++) twig(x1, y1, len * rnd(0.62, 0.8), ang + rnd(-0.75, 0.75), w * 0.62, depth - 1, col);
  };
  // pino igual que en verano
  x.fillStyle = '#3b2c22'; x.fillRect(124, 150, 8, 106);
  for (let t = 0; t < 14; t++) { const y = 236 - t * 15, w = 112 - t * 7.5; for (let i = 0; i < 620; i++) { const a = rnd(-1, 1), px = 128 + a * w / 2, py = y - rnd(0, 26) + Math.abs(a) * 10; const j = rnd(-10, 10) + t * 1.2; x.fillStyle = `rgb(${30 + j},${50 + j},${34 + j * 0.6})`; x.fillRect(px, py, rnd(1, 3), rnd(1, 2)); } }
  // lenga alta sin hojas (tronco que se abre en varias ramas)
  for (const [ox, base, len, w, d] of [[S + 128, 256, 60, 9, 8], [S * 3 + 128, 256, 70, 7, 8]])
    for (let k = 0; k < 3; k++) twig(ox + rnd(-4, 4), base, len, Math.PI / 2 + rnd(-0.18, 0.18), w, d, `rgb(${58 + rnd(-6, 6)},${52 + rnd(-6, 6)},${48})`);
  // arbusto pelado
  for (let k = 0; k < 9; k++) twig(S * 2 + 128 + rnd(-60, 60), 256, rnd(18, 30), Math.PI / 2 + rnd(-0.6, 0.6), 2.5, 6, '#5a4c44');
  return c;
}
// árboles: 4 variantes (pino, lenga, arbusto, ñire) dibujadas con miles de "hojas"
// follaje de lenga (atlas de 2 ramas en capas, fondo transparente): hojas chicas, verde medio algo amarillento, ramitas
// 03/12 (Lucas: "no me gustan los árboles"): atlas v3 de copas llenas (hojitas de lenga/ñire con luz arriba y sombra
// adentro, borde irregular), incrustado por build.py desde assets_fuente/vegetacion/hojas_v3_atlas_2x2.png. Mismos 4 lugares:
// abajo-izq lenga A, abajo-der lenga B, arriba-izq arbusto/ñire, arriba-der conífera. En invierno sigue el procedural (otoño).
const LEAF_ATLAS_PNG = /*LEAF_ATLAS_PNG*/null;
// 06/12 (foto de Lucas, talud con piedritas): detalle de la cuneta/cordón = relieve fino de la foto del ripio (gris medio 128)
const PASTO_JPG = /*PASTO_JPG*/null; let PASTO_CV = null; // 06/12: pasto real (foto 7022) para la franja verde lisa
if (typeof PASTO_JPG === 'string' && PASTO_JPG && typeof Image !== 'undefined') { const im3 = new Image(); im3.onload = () => { const c = document.createElement('canvas'); c.width = im3.width; c.height = im3.height; c.getContext('2d').drawImage(im3, 0, 0); PASTO_CV = c; }; im3.src = 'data:image/jpeg;base64,' + PASTO_JPG; }
const DET_CUNETA_PNG = /*DET_CUNETA_PNG*/null; let DET_CUNETA_CV = null;
if (typeof DET_CUNETA_PNG === 'string' && DET_CUNETA_PNG && typeof Image !== 'undefined') { const im2 = new Image(); im2.onload = () => { const c = document.createElement('canvas'); c.width = im2.width; c.height = im2.height; c.getContext('2d').drawImage(im2, 0, 0); DET_CUNETA_CV = c; }; im2.src = 'data:image/png;base64,' + DET_CUNETA_PNG; }
let LEAF_V3_CV = null;
if (typeof LEAF_ATLAS_PNG === 'string' && LEAF_ATLAS_PNG && typeof Image !== 'undefined') {
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); try { const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), d = im.data; /* 08/12 (Lucas: árboles que no le gustan): hojas de lenga/ñire verde oliva apagado (en AC salían verde manzana) */ for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const Y = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], k = Y / 110; d[i] = Math.min(255, (0.55 * d[i] + 0.45 * 78 * k) * 0.8); d[i + 1] = Math.min(255, (0.55 * d[i + 1] + 0.45 * 92 * k) * 0.8); d[i + 2] = Math.min(255, (0.55 * d[i + 2] + 0.45 * 52 * k) * 0.8); } x.putImageData(im, 0, 0); } catch (e) { } c.__v3 = true; LEAF_V3_CV = c;
    const season = (typeof $ === 'function' && $('#season') && $('#season').value) || 'summer';
    if (season !== 'winter') { TEX.leaves = TEX_DEFAULT.leaves = season === 'autumn' ? autumnTint(c) : season === 'spring' ? springTint(c) : c; if (typeof PV !== 'undefined' && PV.mats && PV.mats.leaves) { try { pvDispose(PV.mats.leaves); } catch (e) { } delete PV.mats.leaves; } } };
  img.src = 'data:image/png;base64,' + LEAF_ATLAS_PNG;
}
// 09/12 (Lucas): barba de viejo (Usnea), liquen colgante verde grisáceo pálido típico de Tierra del Fuego.
// Atlas de 4 columnas de mechones (128×256 c/u), arriba el punto de agarre a la rama. Fondo con el color sangrado (sin bordes negros).
function makeUsneaTex() {
  if (typeof document === 'undefined') return null;
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), R = rngOf(907);
  x.lineCap = 'round';
  for (let col = 0; col < 4; col++) {
    const ox = col * 128 + 64, n = 70 + col * 18;
    for (let k = 0; k < n; k++) {
      let px = ox + (R() - 0.5) * 34, py = 4 + R() * 14; const L = H * (0.45 + 0.5 * R()) * (1 - 0.15 * col / 3), seg = 14, sway = (R() - 0.5) * 0.9;
      const g = 0.85 + 0.3 * R(), cr = [128 * g, 140 * g, 112 * g], a = 0.45 + 0.4 * R(); // test240: salía blanca en AC (sol fuerte); verde grisáceo más apagado
      x.strokeStyle = `rgba(${cr[0] | 0},${cr[1] | 0},${cr[2] | 0},${a.toFixed(2)})`;
      let w = 1.6 + R() * 1.4; x.beginPath(); x.moveTo(px, py);
      for (let j = 1; j <= seg; j++) { px += sway * 3 + (R() - 0.5) * 5; py += L / seg; x.lineWidth = Math.max(0.7, w * (1 - j / seg * 0.75)); x.lineTo(px, Math.min(H - 3, py));
        if (R() < 0.3) { x.stroke(); x.beginPath(); x.moveTo(px, py); const bx = px + (R() - 0.5) * 18; x.lineWidth = 0.8; x.lineTo(bx, Math.min(H - 3, py + 14 + R() * 26)); x.stroke(); x.beginPath(); x.moveTo(px, py); } }
      x.stroke();
    }
  }
  try { const im = x.getImageData(0, 0, W, H), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 122; d[i + 1] = 134; d[i + 2] = 106; d[i + 3] = 0; } x.putImageData(im, 0, 0); } catch (e) { }
  return c;
}
// 09/12 (Lucas): otoño fueguino — hojas de lenga/ñire rojas, naranjas y amarillas (corteza y ramas sin tocar).
// primavera: brotes verde claro amarillento, algo más ralos de color (sin tocar corteza)
function springTint(src) { return autumnTint(src, [[150, 178, 70], [128, 166, 62], [170, 186, 84]], 0.95); }
function autumnTint(src, PAL, GA) {
  if (!src || typeof document === 'undefined') return src;
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d'); x.drawImage(src, 0, 0);
  try { const im = x.getImageData(0, 0, c.width, c.height), d = im.data, w = c.width;
    for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = d[i], g = d[i + 1], b = d[i + 2]; if (g <= r * 1.02 || g < b) continue; // solo lo verde
      const p = i >> 2, px = p % w, py = (p / w) | 0, nz = Math.sin(Math.floor(px / 23) * 12.99 + Math.floor(py / 23) * 78.23) * 43758.5, q = nz - Math.floor(nz); // manchones de color
      const P = PAL || [[196, 64, 34], [204, 104, 38], [196, 150, 52]], ga = GA || 0.85, Y = (0.3 * r + 0.59 * g + 0.11 * b) / 100, t = q < 0.45 ? P[0] : q < 0.8 ? P[1] : P[2]; // otoño: rojo / naranja / amarillo
      d[i] = Math.min(255, t[0] * Y * ga); d[i + 1] = Math.min(255, t[1] * Y * ga); d[i + 2] = Math.min(255, t[2] * Y * ga); }
    x.putImageData(im, 0, 0); } catch (e) { return src; }
  if (src.__v3) c.__v3 = true; return c;
}
// 09/12 (test239: otoño todo del mismo naranja): tres materiales de hoja por época; cada árbol toma uno por semilla.
function leafVariants(season) {
  const base = makeLeafAtlas('summer'), P = {
    autumn: [[[214, 160, 54], [200, 132, 44], [222, 178, 66]], [[204, 72, 40], [216, 88, 44], [190, 60, 36]]] /* test244: el rojo oscuro se veía marrón/seco */, // amarillas / rojas
    spring: [[[170, 192, 86], [160, 186, 80], [182, 198, 96]], [[124, 160, 60], [114, 150, 56], [132, 166, 64]]],
    summer: [[[98, 120, 54], [106, 126, 58], [90, 114, 50]], [[68, 94, 42], [62, 88, 40], [76, 98, 46]]] }[season];
  if (!P || season === 'winter') { TEX.leavesb = TEX.leavesc = TEX.leaves; return; }
  TEX.leavesb = autumnTint(base, P[0], 0.9); TEX.leavesc = autumnTint(base, P[1], 0.9);
}
function makeLeafAtlas(season) {
  if (season === 'autumn') return autumnTint(makeLeafAtlas('summer'));
  if (season === 'spring') return springTint(makeLeafAtlas('summer'));
  if (season !== 'winter' && LEAF_V3_CV) return LEAF_V3_CV;
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S * 2; const x = c.getContext('2d'), R = rngOf(131), fall = season === 'winter';
  const blob = (ox, oy, n, pal, lw, lh, dens) => { // racimo irregular: varios lóbulos, hojitas con luz arriba y sombra abajo, ramitas
    x.strokeStyle = 'rgba(72,56,42,1)'; for (let k = 0; k < 7; k++) { const a = R() * 6.28, L = 90 + R() * 120; x.lineWidth = 1.5 + R() * 2.5; x.beginPath(); x.moveTo(ox + S / 2, oy + S * 0.62); x.quadraticCurveTo(ox + S / 2 + Math.cos(a) * L * 0.5, oy + S * 0.55 + Math.sin(a) * L * 0.3, ox + S / 2 + Math.cos(a) * L, oy + S / 2 + Math.sin(a) * L * 0.7); x.stroke(); }
    const lobes = Array.from({ length: 7 }, () => [ox + S / 2 + (R() - 0.5) * S * 0.46, oy + S / 2 + (R() - 0.5) * S * 0.4, S * (0.14 + R() * 0.1)]);
    // masa de cada lóbulo (sombra interior, opaca): sin esto el follaje recortado desaparece de lejos (el promedio del alfa queda bajo el umbral)
    for (const [lx, ly, lr] of lobes) { const p = pal[0]; x.fillStyle = `rgb(${Math.round(p[0] * 0.55)},${Math.round(p[1] * 0.55)},${Math.round(p[2] * 0.55)})`; x.beginPath();
      for (let k = 0; k <= 18; k++) { const a = k / 18 * 6.283, rr = lr * (0.72 + 0.28 * R()); x.lineTo(lx + Math.cos(a) * rr, ly + Math.sin(a) * rr * 0.85); } x.fill(); }
    for (let k = 0; k < n; k++) { const L = lobes[Math.floor(R() * lobes.length)], a = R() * 6.28, d = Math.sqrt(R()) * L[2], px = L[0] + Math.cos(a) * d, py = L[1] + Math.sin(a) * d * 0.85;
      if (px < ox + 8 || px > ox + S - 8 || py < oy + 8 || py > oy + S - 8 || R() > dens) continue;
      const top = 1 - (py - (L[1] - L[2])) / (2 * L[2]), lum = 0.62 + 0.5 * Math.max(0, Math.min(1, top)) + (R() - 0.5) * 0.25, p = pal[Math.floor(R() * pal.length)];
      x.fillStyle = `rgb(${Math.round(p[0] * lum)},${Math.round(p[1] * lum)},${Math.round(p[2] * lum)})`; x.beginPath(); x.ellipse(px, py, lw * (0.7 + R() * 0.6), lh * (0.7 + R() * 0.6), R() * 3.14, 0, 6.3); x.fill(); } };
  const lengaPal = fall ? [[168, 86, 44], [150, 70, 38], [182, 112, 52], [120, 64, 40]] : [[74, 104, 46], [86, 116, 50], [64, 92, 42], [98, 120, 56]];
  blob(0, S, 6400, lengaPal, 7, 4.2, 1);                                                                       // lenga A
  blob(S, S, 6400, fall ? [[156, 96, 46], [130, 78, 40], [170, 120, 60]] : [[90, 112, 50], [72, 98, 44], [104, 122, 58]], 7.5, 4.4, 1); // lenga B (otro tono)
  blob(0, 0, 6500, [[52, 70, 38], [60, 80, 42], [46, 62, 34]], 4, 2.6, 1);                                                    // arbusto (calafate, mata)
  // conífera: agujas en abanico
  for (let k = 0; k < 2600; k++) { const a = R() * 6.28, d = Math.sqrt(R()) * S * 0.38, px = S + S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d * 0.6, an = a + (R() - 0.5) * 0.6, L = 8 + R() * 10, l = 0.7 + R() * 0.5;
    x.strokeStyle = `rgb(${Math.round(40 * l)},${Math.round(70 * l)},${Math.round(48 * l)})`; x.lineWidth = 1.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(an) * L, py + Math.sin(an) * L); x.stroke(); }
  // huecos chicos entre hojas (que se vea cielo a través de la copa)
  x.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 900; k++) { x.beginPath(); x.arc(R() * S * 2, R() * S * 2, 2 + R() * 6, 0, 6.3); x.fill(); } x.globalCompositeOperation = 'source-over';
  return c;
}
function makeLengaTex() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), R = rngOf(97);
  for (let sl = 0; sl < 2; sl++) {
    const ox = sl * 512;
    // ramitas
    x.strokeStyle = 'rgba(70,52,38,1)'; for (let k = 0; k < 12; k++) { const y0 = 80 + R() * 340, len = 50 + R() * 70, sg = R() < 0.5 ? -1 : 1; x.lineWidth = 2 + R() * 2.5; x.beginPath(); x.moveTo(ox + 256, y0 + 20); x.quadraticCurveTo(ox + 256 + sg * len * 0.5, y0 + 8, ox + 256 + sg * len, y0 - 6 + R() * 12); x.stroke(); }
    // racimos de hojas en capas horizontales
    const layers = 5 + sl;
    for (let L = 0; L < layers; L++) { const cy = 70 + L * (380 / layers) + R() * 20, rw = 150 + R() * 90 - L * 8, rh = 34 + R() * 22;
      for (let k = 0; k < 900; k++) { const a = R() * Math.PI * 2, d = Math.sqrt(R()), px = ox + 256 + Math.cos(a) * rw * d, py = cy + Math.sin(a) * rh * d + (R() - 0.5) * 18;
        if (px < ox + 6 || px > ox + 506 || py < 6 || py > H - 6) continue;
        const lum = 0.7 + 0.5 * R() - 0.25 * d * (Math.sin(a) > 0 ? 1 : 0); x.fillStyle = `rgb(${Math.round((58 + R() * 30) * lum)},${Math.round((88 + R() * 30) * lum)},${Math.round((38 + R() * 18) * lum)})`;
        x.beginPath(); x.ellipse(px, py, 3 + R() * 3.5, 2 + R() * 2, R() * 3, 0, 7); x.fill(); } }
  }
  return c;
}
function makeTreeTex2() {
  const S = 256, c = document.createElement('canvas'); c.width = S * 4; c.height = S;
  const x = c.getContext('2d'), R = texRng(TEX_SEEDS.treeTex2), rnd = texRange(R);
  if ($('#season') && $('#season').value === 'winter') return makeBareTreeTex(c, x, S);
  const branch = (x0, y0, len, ang, w, depth, col) => {
    if (depth === 0 || len < 4) return;
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 - Math.sin(ang) * len;
    x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
    branch(x1, y1, len * rnd(0.6, 0.8), ang + rnd(0.25, 0.6), w * 0.65, depth - 1, col);
    branch(x1, y1, len * rnd(0.6, 0.8), ang - rnd(0.25, 0.6), w * 0.65, depth - 1, col);
  };
  const leaves = (ox, inside, n, pal, light) => {
    for (let i = 0; i < n; i++) {
      const px = rnd(0, S), py = rnd(0, S); if (!inside(px, py)) continue;
      const h = 1 - py / S, shade = light ? (h - 0.5) * 30 + (px - S / 2) / S * 14 : 0, j = rnd(-14, 14) + shade;
      x.fillStyle = `rgba(${pal[0] + j},${pal[1] + j},${pal[2] + j * 0.6},${rnd(0.75, 1)})`;
      x.beginPath(); x.ellipse(ox + px, py, rnd(1.5, 4), rnd(1.2, 3), rnd(0, 3), 0, 6.3); x.fill();
    }
  };
  // 0: pino (ramas en capas caídas)
  x.fillStyle = '#3b2c22'; x.fillRect(124, 150, 8, 106);
  for (let t = 0; t < 14; t++) {
    const y = 236 - t * 15, w = 112 - t * 7.5;
    for (let i = 0; i < 620; i++) { const a = rnd(-1, 1), px = 128 + a * w / 2, py = y - rnd(0, 26) + Math.abs(a) * 10; const j = rnd(-10, 10) + t * 1.2; x.fillStyle = `rgb(${30 + j},${50 + j},${34 + j * 0.6})`; x.fillRect(px, py, rnd(1, 3), rnd(1, 2)); }
  }
  // lenga / ñire de Tierra del Fuego: tronco gris claro con líquenes, ramas largas y follaje en pisos horizontales
  const lenga = (ox, h0, pal, tiers, lean) => {
    const baseX = ox + 128, top = 256 - h0;
    // tronco
    for (let yy = 256; yy > top + 20; yy -= 2) {
      const t = (256 - yy) / (256 - top), w = 9 * (1 - t * 0.7), xx = baseX + Math.sin(t * 3) * 4 + lean * t * 20;
      x.fillStyle = `rgb(${150 + rnd(-15, 15)},${148 + rnd(-15, 15)},${138 + rnd(-15, 15)})`; x.fillRect(xx - w / 2, yy, w, 2.5);
      if (R() < 0.15) { x.fillStyle = 'rgba(70,64,56,0.8)'; x.fillRect(xx - w / 2, yy, w * rnd(0.3, 1), 1.5); }
    }
    // pisos de follaje
    for (let k = 0; k < tiers; k++) {
      const t = 0.35 + 0.6 * k / Math.max(1, tiers - 1), yy = 256 - t * (256 - top), cx = baseX + lean * t * 20 + rnd(-10, 10);
      const wdt = rnd(55, 100) * (1 - t * 0.3), hgt = rnd(14, 24);
      // rama
      x.strokeStyle = '#8f8a80'; x.lineWidth = 2; x.beginPath(); x.moveTo(baseX + lean * t * 20, yy + 6); x.lineTo(cx + rnd(-wdt / 2, wdt / 2), yy); x.stroke();
      for (let i = 0; i < 900; i++) {
        const a = rnd(-1, 1), b = rnd(-1, 1); if (a * a + b * b > 1) continue;
        const px = cx + a * wdt, py = yy + b * hgt - Math.abs(a) * 4, j = rnd(-14, 14) + (b < 0 ? 10 : -6);
        x.fillStyle = `rgba(${pal[0] + j},${pal[1] + j},${pal[2] + j * 0.6},${rnd(0.75, 1)})`;
        x.beginPath(); x.ellipse(px, py, rnd(1.5, 3.5), rnd(1, 2.4), 0, 0, 6.3); x.fill();
      }
    }
    // (sin líquenes sueltos: de lejos se veían como rayas flotando en el cielo y como lluvia)
  };
  lenga(S, 246, [68, 90, 44], 9, rnd(-0.6, 0.6));
  // 2: monte bajo (renovales de lenga y ñire, muy tupido)
  for (let k = 0; k < 6; k++) { const bx = S * 2 + rnd(30, 226); x.strokeStyle = '#7d776c'; x.lineWidth = 2; x.beginPath(); x.moveTo(bx, 256); x.lineTo(bx + rnd(-15, 15), rnd(80, 140)); x.stroke(); }
  const blobs2 = Array.from({ length: 14 }, () => [rnd(20, 236), rnd(70, 240), rnd(26, 50)]);
  const in2 = (px, py) => py < 254 && blobs2.some(([bx, by, r]) => (px - bx) ** 2 + ((py - by) * 1.25) ** 2 < r * r);
  leaves(S * 2, in2, 22000, [64, 84, 42], true);
  // 3: ñire (más bajo y tupido, verde oliva)
  lenga(S * 3, 210, [78, 92, 48], 8, rnd(-0.8, 0.8));
  return c;
}
function makeBarkTex() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const R = texRng(TEX_SEEDS.barkTex), rnd = texRange(R);
  x.fillStyle = '#4b3c30'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 900; i++) { const l = rnd(-18, 18); x.strokeStyle = `rgb(${75 + l},${60 + l},${48 + l})`; x.lineWidth = rnd(1, 3); const px = rnd(0, N); x.beginPath(); x.moveTo(px, rnd(0, N)); x.lineTo(px + rnd(-3, 3), rnd(0, N)); x.stroke(); }
  for (let i = 0; i < 200; i++) { x.fillStyle = `rgba(${110 + rnd(-10, 10)},${118},${80},0.5)`; x.fillRect(rnd(0, N), rnd(0, N), rnd(2, 8), rnd(2, 5)); } // líquenes
  return c;
}
['gravel', 'loose', 'asphalt', 'wet', 'mud'].forEach(m => TEX[m] = makeRoadTex(m));
['grass', 'forest', 'urban', 'farmland', 'wetland'].forEach(m => TEX[m] = makeGroundTex(m));
TEX.tree = makeTreeTex2(); TEX.bark = makeBarkTex(); TEX.lenga = makeLengaTex(); TEX.leaves = makeLeafAtlas('summer'); TEX.leavesb = TEX.leavesc = TEX.leaves; TEX.usnea = makeUsneaTex();
const TEX_DEFAULT = { ...TEX };
// ---------- v10 · tiles de las fotos de bordes de Lucas (Tarea F2) ----------
// Seis DDS 1k DXT1 teselados y validados (docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F.json).
// Se incrustan en el bundle con build.py. Se usan en AC con UV de metros de mundo (tile 1,5 m,
// ver EDGE_TILE en core.js) y en el pintado de sb_* para que el cordón y el talud tengan grano
// fotográfico en vez de una franja beige lisa. No sustituyen a las máscaras ni a la física.
const TF_PHOTOS = /*TF_PHOTOS*/null;
const TF_MAT = {
  loose: 'tf_cordon_ripio', stone: 'tf_cordon_ripio', gravel: 'tf_cordon_ripio',
  ditchwall: 'tf_cuneta_pared', ditchrock: 'tf_cuneta_pared', ditchside: 'tf_cuneta_pared',
  ditch: 'tf_cuneta_fondo', ditchbot: 'tf_cuneta_fondo', ditchmud: 'tf_cuneta_fondo', mud: 'tf_cuneta_fondo',
  grass: 'tf_pasto_ralo', verge: 'tf_pasto_ralo', forest: 'tf_pasto_ralo',
  // farland NO lleva tile: paintFarland() ya pinta la estepa ocre calibrada en HZ.COL.
  // En v10 tfMatExportBytes('farland') sobreescribía ese lienzo con tf_pasto_ralo y el horizonte salía verde.
  side_a: 'tf_pasto_ralo', side_b: 'tf_coiron', side_c: 'tf_pasto_ralo', side_d: 'tf_coiron',
};
const TF_BYTES = {}, TF_CANVAS = {};
function tfBytes(name) {
  if (TF_BYTES[name]) return TF_BYTES[name];
  const b64 = TF_PHOTOS && TF_PHOTOS[name];
  if (typeof b64 !== 'string' || !b64) throw new Error('Falta el tile de bordes ' + name + ' en el bundle (build.py)');
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return (TF_BYTES[name] = out);
}
function tfCanvas(name) {
  if (TF_CANVAS[name]) return TF_CANVAS[name];
  return (TF_CANVAS[name] = ddsToCanvas(tfBytes(name).buffer.slice(0)));
}
// v15 (Claude 30/11): textura de las franjas de fundido (core.fadeStrips). fade_<mat> = la tile de <mat>
// (con la misma curva del export) recortada a 0,45 m de ancho, con alfa: opaca en el limite (u=0) y
// deshilachada con ruido hacia afuera (u=1). Se repite a lo largo cada 1,5 m como la tile original.
// test55 (Claude 1/12): huella = la MISMA foto del camino, más oscura (−25 %) y lisa (contraste ½), con borde alfa
// irregular (ruido) para que no sea una franja recta. Tile 8 m a lo largo (v = d/8), u cruza la huella (~0,7 m).
// test66 (Claude 2/12): lomo de ripio suelto = la foto del camino con más contraste y algo más clara (piedra suelta
// seca), cobertura en manchones (alfa con ruido) para que no sea una franja continua.
function lomoCanvas() {
  let src = null; try { const b = rbrPhotoBytes(); src = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch (e) { src = null; }
  const W = 128, H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  if (src) x.drawImage(src, Math.round(src.width * 0.37), 0, Math.max(8, Math.round(src.width * 0.7 / PHOTO_TILE_M)), src.height, 0, 0, W, H); else { x.fillStyle = '#9a9286'; x.fillRect(0, 0, W, H); }
  const im = x.getImageData(0, 0, W, H), d = im.data; let m0 = 0, m1 = 0, m2 = 0; const N = W * H;
  for (let i = 0; i < d.length; i += 4) { m0 += d[i]; m1 += d[i + 1]; m2 += d[i + 2]; } m0 /= N; m1 /= N; m2 /= N;
  const hsh = (i, j) => { const v = Math.sin(i * 157.1 + j * 271.7 + 9.7) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, gx, gy) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const h = (ii, jj) => hsh(ii, ((jj % gy) + gy) % gy); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  const KD = 2.25; // test67: con 1,62 el lomo salía marrón oscuro (parecía otra huella)
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = px / (W - 1), v = py / H, o4 = (py * W + px) * 4, nz = vnz(u, v, 8, 64) * 0.5 + vnz(u, v, 24, 240) * 0.5, dv = vnz(0.5, v, 1, 7) * 0.6 + vnz(0.2, v, 1, 23) * 0.4;
    { let r = m0 + (d[o4] - m0) * 1.35, g = m1 + (d[o4 + 1] - m1) * 1.35, b = m2 + (d[o4 + 2] - m2) * 1.35; const Lm = 0.3 * r + 0.59 * g + 0.11 * b; r = Lm + (r - Lm) * 0.55; g = Lm + (g - Lm) * 0.55; b = Lm + (b - Lm) * 0.55; d[o4] = r * KD; d[o4 + 1] = g * KD; d[o4 + 2] = b * KD; }
    const bell = 1 - Math.abs(2 * u - 1), a = Math.max(0, Math.min(1, bell * 1.3 - 0.45 + (nz - 0.5) * 1.6 + (dv - 0.5) * 0.9));
    d[o4 + 3] = Math.round(a * 255);
  }
  cv.__raw = d; return cv;
}
// test68 (Claude 2/12): detalle "macro" para el piso en photo: manchas suaves de 3-10 m (media 128, ±18 %),
// tileable; con mult 0,31 sobre la UV de 8 m repite cada ~26 m y rompe la repetición de la foto.
function macroCanvas() { const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'), im = x.createImageData(N, N), d = im.data;
  const hsh = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (u, v, g, s) => { const fx = u * g, fy = v * g, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (ii, jj) => hsh(((ii % g) + g) % g, ((jj % g) + g) % g, s);
    return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const u = px / N, v = py / N, n = vn(u, v, 3, 1) * 0.55 + vn(u, v, 7, 2) * 0.3 + vn(u, v, 17, 3) * 0.15, g = Math.round(128 + (n - 0.5) * 2 * 46), o = (py * N + px) * 4;
    d[o] = d[o + 1] = d[o + 2] = g; d[o + 3] = 255; }
  x.putImageData(im, 0, 0); return cv; }
// test87: pasto verde oliva (como el suelo de pasto en AC) que entra en "dedos" hacia la tierra: u=0 tierra (alfa 0), u=1 pasto (alfa 1).
function pastoBordeCanvas() { const W = 128, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'), im = cx.createImageData(W, H), d = im.data;
  const hsh = (i, j) => { const v = Math.sin(i * 91.3 + j * 173.9 + 4.1) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, gx, gy) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const h = (ii, jj) => hsh(ii, ((jj % gy) + gy) % gy); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) { const u = px / (W - 1), v = py / H, o = (py * W + px) * 4, n1 = vnz(u, v, 3, 40), n2 = vnz(u, v, 12, 160), k = 0.85 + n2 * 0.3;
    d[o] = 52 * k; d[o + 1] = 88 * k; d[o + 2] = 34 * k;
    const a = u * 1.5 - 0.25 + (n1 - 0.5) * 1.1 + (n2 - 0.5) * 0.6; d[o + 3] = Math.max(0, Math.min(255, Math.round(a * 255))); }
  cx.putImageData(im, 0, 0); cv.__raw = d; return cv; }
function huellaCanvas() {
  let src = null; try { const b = rbrPhotoBytes(); src = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch (e) { src = null; }
  const W = 128, H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  if (src) x.drawImage(src, 0, 0, Math.max(8, Math.round(src.width * 0.7 / PHOTO_TILE_M)), src.height, 0, 0, W, H); else { x.fillStyle = '#6f675b'; x.fillRect(0, 0, W, H); }
  const im = x.getImageData(0, 0, W, H), d = im.data; let m0 = 0, m1 = 0, m2 = 0; const N = W * H;
  for (let i = 0; i < d.length; i += 4) { m0 += d[i]; m1 += d[i + 1]; m2 += d[i + 2]; } m0 /= N; m1 /= N; m2 /= N;
  const hsh = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + 3.1) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, gx, gy) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const h = (ii, jj) => hsh(ii, ((jj % gy) + gy) % gy); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  const KD = 1.5; /* test69 (test68 falló al exportar; se revierte el macro): test67: con 1,5 + desaturada quedaba muy oscura; la calzada multicapa rinde ~2,1× la foto */ // test61: con 0,585 salía casi negra (ksPerPixelAT ilumina mucho menos que la calzada multicapa); objetivo ~80 % de la calzada // 0,78 = igualación ksPerPixelAT vs calzada multicapa (test12); 0,75 = huella más oscura
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = px / (W - 1), v = py / H, o4 = (py * W + px) * 4, nz = vnz(u, v, 5, 40) * 0.6 + vnz(u, v, 16, 160) * 0.4, dv = vnz(0.5, v, 1, 5) * 0.6 + vnz(0.3, v, 1, 17) * 0.4;
    { let r = m0 + (d[o4] - m0) * 0.25, g = m1 + (d[o4 + 1] - m1) * 0.25, b = m2 + (d[o4 + 2] - m2) * 0.25; /* test232 (huellas): tierra compactada, sin piedras marcadas (el tránsito las barre a los costados y al centro) */ const Lm = 0.3 * r + 0.59 * g + 0.11 * b; r = Lm + (r - Lm) * 0.45; g = Lm + (g - Lm) * 0.45; b = Lm + (b - Lm) * 0.45; const bl = 1 - Math.abs(2 * u - 1), KV = KD * 1.12 * 0.97 * (0.88 + 0.22 * nz) * (0.95 + 0.1 * dv) * (0.94 + 0.14 * (1 - bl) * (1 - bl)); /* test234 (Lucas: huellas planas y oscuras): menos oscura, fondo apenas más oscuro y bordes con material desplazado más claro = volumen */ /* test233: tono que varía a lo largo (no una faja pareja) */ /* test232: huella compactada algo más oscura */ d[o4] = r * KV; d[o4 + 1] = g * KV; d[o4 + 2] = b * KV * 0.97; } // sesión 2: huella de tierra compactada más clara y con variación (no negra ni de un color) // test63: menos saturada (no amarilla)
    const bell = 1 - Math.abs(2 * u - 1), a = Math.max(0, Math.min(1, bell * 1.7 - 0.3 + /* test232: núcleo más presente */ (nz - 0.5) * 1.1 - Math.max(0, 0.18 - dv) * 4)); // test65: sin cortes regulares (en AC se veía una 'escalera' de rectángulos claros) // a veces la huella se corta
    d[o4 + 3] = Math.round(a * 255);
  }
  cv.__raw = d; return cv;
}
// pozo visible (03/12, Lucas: "que haya pozos sobre la ruta"): centro de tierra húmeda más oscura, borde de ripio
// removido más claro y contorno irregular (alfa con ruido). Va encima del hundimiento real de la malla.
function pozoCanvas() {
  let src = null; try { const b = rbrPhotoBytes(); src = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch (e) { src = null; }
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W; const x = cv.getContext('2d');
  if (src) x.drawImage(src, 0, 0, Math.max(8, Math.round(src.width * 1.6 / PHOTO_TILE_M)), Math.max(8, Math.round(src.height * 1.6 / PHOTO_TILE_M)), 0, 0, W, W); else { x.fillStyle = '#6f675b'; x.fillRect(0, 0, W, W); }
  const im = x.getImageData(0, 0, W, W), d = im.data;
  const hsh = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + 7.7) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, g) => { const fx = u * g, fy = v * g, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (ii, jj) => hsh(((ii % g) + g) % g, ((jj % g) + g) % g);
    return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const u = px / (W - 1), v = py / (W - 1), o4 = (py * W + px) * 4, dx = u * 2 - 1, dy = v * 2 - 1, ang = Math.atan2(dy, dx), nz = vnz(u, v, 6) * 0.65 + vnz(u, v, 20) * 0.35;
    const rr = Math.hypot(dx, dy) / (0.78 + 0.22 * (vnz(0.5 + 0.4 * Math.cos(ang), 0.5 + 0.4 * Math.sin(ang), 5) - 0.5) * 2); // borde irregular
    const L = 0.3 * d[o4] + 0.59 * d[o4 + 1] + 0.11 * d[o4 + 2];
    const fondo = Math.max(0, 1 - rr / 0.75), labio = Math.exp(-(((rr - 0.85) / 0.1) ** 2)); // fondo húmedo y oscuro, labio de ripio suelto más claro
    const kd = 1.25 * (1 - 0.55 * fondo * (0.8 + 0.4 * nz)) * (1 + 0.18 * labio);
    d[o4] = (L + (d[o4] - L) * 0.5) * kd * 0.98; d[o4 + 1] = (L + (d[o4 + 1] - L) * 0.5) * kd * 0.94; d[o4 + 2] = (L + (d[o4 + 2] - L) * 0.5) * kd * 0.86;
    d[o4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (1.05 - rr) * 4 + (nz - 0.5) * 1.2)));
  }
  x.putImageData(im, 0, 0); cv.__raw = d; return cv;
}
// PISOS PROPIOS (10/12, proyecto de realismo): textura de cada superficie del camino que NO va en la tira de ripio.
// Generadas por código (sin recursos de procedencia dudosa) salvo tierra y barro, que parten de la foto propia de tierra
// suelta de Lucas (RGLIB det_dirt = rg_tire_loose_soil, fotos propias) cuando está cargada. 1024² tileable; la malla del
// camino mapea el ancho completo × 7 m (ribbonMeshes vScale 7), así que 1 px ≈ 7 mm.
const SURFGEN = {
  asphalt: { base: [86, 86, 84], grain: 0.20, agg: 0.30, wear: 0.10 },   // agregado fino, compactado, desgaste en manchones
  wet:     { base: [46, 47, 49], grain: 0.14, agg: 0.18, wear: 0.06 },
  snow:    { base: [214, 218, 224], grain: 0.05, agg: 0.0, wear: 0.06, snow: true },
  ice:     { base: [118, 132, 146], grain: 0.03, agg: 0.0, wear: 0.04, ice: true },   // test287: con 168-198 se veía blanco como la nieve
  clay:    { base: [128, 104, 80], grain: 0.10, agg: 0.06, wear: 0.12, soil: true, sk: 0.72, con: 0.5 },   // test287: la foto de suelo salía clara y con manchones muy contrastados
  mud:     { base: [84, 63, 46], grain: 0.10, agg: 0.0, wear: 0.16 },   // 12/12: solo respaldo sin la foto de tierra (barroMix); sin det_dirt (tierra con piedras: salía ripio gris oliva)
};
const SURFGEN_CACHE = {};
// 10/12 (Lucas, test288: "las capturas están muy borrosas"): la textura propia iba en UV de la malla del camino (ancho completo
// × 7 m; asfalto con UV_ASPECT 0,125 → 56 m de largo: rayas estiradas) a 1024 px ≈ 7 mm/px. En el export (modo foto) estos pisos
// llevan UV en metros (d, s) con tile de SURFGEN_TILE_M y textura de SURFGEN_N px: 4 m / 2048 = 2 mm/px, como la foto del ripio.
const SURFGEN_TILE_M = 4, SURFGEN_N = 2048;
// 10/12 (Lucas: "la única que se parece a la realidad es la de foto"): asfalto, mojado, tierra, nieve y hielo pasan a ser FOTOS
// (assets_fuente/pisos, CC0 Poly Haven aprobadas por Lucas + su foto de nieve; ver LICENCIAS.md). Cada una con su tamaño real.
const PISOS_JPG = /*PISOS_JPG*/null, PISOS_CV = {};
const PISO_FOTO = { asphalt: ['asfalto', 3], wet: ['asfalto_mojado', 3], clay: ['tierra', 4], snow: ['nieve', 4], ice: ['hielo', 3] }; // 11/12: hielo negro sobre el asfalto (tile del asfalto)
if (PISOS_JPG && typeof Image !== 'undefined') for (const k of Object.keys(PISOS_JPG)) { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); PISOS_CV[k] = c; }; im.src = 'data:image/jpeg;base64,' + PISOS_JPG[k]; }
const pisoFoto = m => { const f = PISO_FOTO[m]; if (!f || !PISOS_CV[f[0]]) return null; return m === 'clay' ? (tierraMix() || PISOS_CV[f[0]]) : m === 'snow' ? (nieveMix() || PISOS_CV[f[0]]) : PISOS_CV[f[0]]; };
// 11/12 (Lucas): la tierra colorada se ve seca y mezclada con la otra tierra (marrón, det_dirt) por defecto; mojada (oscura, saturada) solo con humedad o lluvia.
const tierraHum = () => { try { const c = typeof aguaCfg === 'function' ? aguaCfg() : null; return c ? Math.max(0, Math.min(1, c.hum)) : 0; } catch (e) { return 0; } };
const TMIX = {};
function tierraMix() {
  const w = tierraHum(), k = 'c' + w + '|' + (typeof RGLIB !== 'undefined' && RGLIB.item('det_dirt') ? 1 : 0); if (TMIX[k]) return TMIX[k]; if (typeof TEX !== 'undefined' && TEX) { delete TEX.fade_rodada_tierra; delete TEX.fade_rodada_tierra_h; } /* auditoría: la huella quedaba con el color del clima anterior */ const F = PISOS_CV.tierra; if (!F || typeof document === 'undefined') return null;
  const B = surfGenCanvas('clay', true); const N = SURFGEN_N, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d');
  x.drawImage(F, 0, 0, N, N); const im = x.getImageData(0, 0, N, N), d = im.data; let bd = null; if (B) { const t = document.createElement('canvas'); t.width = t.height = N; const tx = t.getContext('2d'); tx.drawImage(B, 0, 0, N, N); bd = tx.getImageData(0, 0, N, N).data; }
  const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 91.3) * 43758.5453; return v - Math.floor(v); };
  const pn = (u, v, g, s) => { const fx = u * g, fy = v * g, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), q = (ii, jj) => h(((ii % g) + g) % g, ((jj % g) + g) % g, s); return (q(i, j) * (1 - sa) + q(i + 1, j) * sa) * (1 - sb) + (q(i, j + 1) * (1 - sa) + q(i + 1, j + 1) * sa) * sb; };
  const dry = 1 - w;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const o = (py * N + px) * 4, u = px / N, v = py / N;
    let r = d[o], g = d[o + 1], b = d[o + 2];
    // seca: más clara y menos saturada (polvo)
    { const L = 0.3 * r + 0.59 * g + 0.11 * b, s = 1 - 0.2 * dry; r = (L + (r - L) * s) * (1 + 0.12 * dry); g = (L + (g - L) * s) * (1 + 0.18 * dry); b = (L + (b - L) * s) * (1 + 0.12 * dry); } // polvo: rojo más ocre, sin violeta
    // mezcla con la tierra marrón en manchones suaves (tileable, 3 por tile)
    if (bd) { const m = pn(u, v, 3, 11) * 0.6 + pn(u, v, 7, 12) * 0.25 + pn(u, v, 19, 13) * 0.1 + pn(u, v, 41, 14) * 0.05, a = Math.max(0, Math.min(1, (m - 0.47) * 4.5)) * (0.85 * dry + 0.2); r += (bd[o] * 1.05 - r) * a; g += (bd[o + 1] * 1.05 - g) * a; b += (bd[o + 2] * 1.05 - b) * a; }
    // mojada: oscura y saturada
    if (w > 0) { const L = 0.3 * r + 0.59 * g + 0.11 * b, s = 1 - 0.12 * w, k = 1 - 0.4 * w; /* test306: en AC la tierra mojada salía naranja saturado; la foto es más apagada */ r = (L + (r - L) * s) * k; g = (L + (g - L) * s) * k; b = (L + (b - L) * s) * k; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; }
  x.putImageData(im, 0, 0); TMIX[k] = cv; return cv;
}
// 12/12 BARRO (MUD, capturas AC test324/326 vs fotos de Lucas): el barro salía ripio gris oliva. Causa medida: surfGenCanvas('mud')
// partía de det_dirt (rg_tire_loose_soil = tierra suelta CON PIEDRAS, media [111,101,84]) ×0,5 → [57,51,41] (G/R 0,89 = oliva),
// sin cambio por clima, y en el KN5 iba con la UV de mundo de la foto del ripio (tile 8 m en vez de 4 m: piedras al doble).
// Ahora: grano de la foto CC0 de laterita (PISOS_CV.tierra, sin ripio) recoloreado a MARRÓN tierra (Lucas: "marrón, como cualquier
// barro, algo rojizo como mucho") + manchones periódicos en el tile de 4 m (u = a lo ancho, v = a lo largo): saturado (más oscuro y
// rojizo, brilla), compactado (más liso, apenas más claro, estrías finas a lo largo), removido (grumos con grieta oscura, sobre todo al
// borde de lo compactado). Los grumos y estrías van en la luminancia: de ahí sale el normal (normalOf, pasa-altos). Clima con hum.
// Devuelve el mapa de brillo de ksPerPixelMultiMap (M = N/2; R especular, G nitidez, B reflejo): brilla solo lo saturado/compactado.
// Pura (sin DOM): la usa tests/barro.test.js. Objetivo de la textura (AC ×2): seco ≈ [88,66,48], húmedo ≈ [62,46,34].
function barroMixData(d, N, hum) {
  const w = Math.max(0, Math.min(1, +hum || 0)), dry = 1 - w, M = N >> 1, maps = new Uint8ClampedArray(M * M * 4);
  const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 91.3) * 43758.5453; return v - Math.floor(v); };
  const pn = (u, v, gx, gy, s) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), q = (ii, jj) => h(((ii % gx) + gx) % gx, ((jj % gy) + gy) % gy, s); return (q(i, j) * (1 - sa) + q(i + 1, j) * sa) * (1 - sb) + (q(i, j + 1) * (1 - sa) + q(i + 1, j + 1) * sa) * sb; };
  const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  let mL = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 53) { mL += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++; } mL = Math.max(1, mL / Math.max(1, n));
  const thS = 0.64 - 0.2 * w; // área saturada: ~5 % seco → ~40 % con lluvia
  const kc = 0.94 * (1 - 0.36 * Math.sqrt(w)); // oscurecimiento general por humedad
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const o = (py * N + px) * 4, u = px / N, v = py / N;
    const det = Math.max(-0.3, Math.min(0.22, (0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2] - mL) / mL)); // grano de la foto (sin su color violáceo; piedritas claras recortadas)
    const mid = pn(u, v, 24, 20, 91) * 0.5 + pn(u, v, 48, 40, 92) * 0.3 + pn(u, v, 96, 80, 93) * 0.2; // relieve irregular de 5–20 cm
    const fS = pn(u, v, 3, 2, 31) * 0.45 + pn(u, v, 7, 5, 32) * 0.27 + pn(u, v, 17, 13, 33) * 0.16 + mid * 0.12, sat = ss(thS, thS + 0.1, fS);
    const fC = pn(u, v, 2, 1, 41) * 0.5 + pn(u, v, 5, 2, 42) * 0.28 + pn(u, v, 13, 4, 43) * 0.12 + mid * 0.1, comp = ss(0.56, 0.65, fC) * (1 - sat);
    const fR = pn(u, v, 4, 3, 51) * 0.5 + pn(u, v, 9, 7, 52) * 0.3 + pn(u, v, 23, 19, 53) * 0.2, edge = ss(0.42, 0.5, fC) * (1 - ss(0.54, 0.6, fC)); // borde de lo compactado = material corrido
    const rem = Math.max(ss(0.55, 0.68, fR) * 0.75, edge * ss(0.35, 0.55, fR), 0.45) * (1 - comp) * (1 - 0.7 * sat); // algo de grumo en todo lo no pisado
    // color base: terroso / rojizo / marrón oscuro en manchones grandes
    const hv = pn(u, v, 5, 4, 61), dk = ss(0.55, 0.82, pn(u, v, 3, 3, 62)) * 0.65;
    let r = 88 + (91 - 88) * hv, g = 74 + (68 - 74) * hv, b = 60 + (54 - 60) * hv; r += (64 - r) * dk; g += (52 - g) * dk; b += (42 - b) * dk; /* 13/12 (IMG_7140): marrón más grisáceo, menos rojizo */ // marrón chocolate (con [68,51,39] los manchones se leían grises)
    let Lm = 1 + det * 1.1 * (1 - 0.65 * comp) + (mid - 0.5) * 0.34 * (1 - 0.6 * comp) * (1 - 0.5 * sat);
    // compactado por las ruedas: liso, apenas más claro, estrías finas a lo largo (u entero por tile)
    if (comp > 0) { const st = (Math.sin(2 * Math.PI * (u * 150 + 2.5 * pn(u, v, 6, 3, 44))) * 0.6 + Math.sin(2 * Math.PI * (u * 340 + 4 * pn(u, v, 11, 5, 46))) * 0.4) * ss(0.45, 0.8, pn(u, v, 30, 3, 45)); Lm += comp * (0.04 + 0.05 * st); r *= 1 + 0.03 * comp; }
    // removido: grumos irregulares (ruido en 3 escalas con coordenadas deformadas) con su luz/sombra horneada (relieve para el normal)
    if (rem > 0.02) { const wu = u + 0.01 * (pn(u, v, 20, 17, 101) - 0.5), wv = v + 0.01 * (pn(u, v, 17, 20, 102) - 0.5), e = 1.5 / N;
      const cf = (a, c) => pn(a, c, 64, 54, 111) * 0.5 + pn(a, c, 128, 108, 112) * 0.3 + pn(a, c, 256, 216, 113) * 0.2, c0 = cf(wu, wv), c1 = cf(wu - e, wv - e);
      const clump = ss(0.5, 0.62, c0); Lm += rem * (0.3 * clump - 0.12 + 5 * (c0 - c1) - 0.18 * (1 - ss(0.38, 0.5, c0))); r *= 1 + 0.03 * rem; b *= 1 - 0.04 * rem; }
    // saturado: más oscuro y apenas más rojizo (agua en los poros)
    Lm *= 1 - 0.3 * sat; r *= 1 + 0.02 * sat; b *= 1 - 0.03 * sat;
    // clima: seco = polvo (más claro y mate en lo no saturado); mojado = más oscuro y saturado
    // 13/12 (foto IMG_7140 de Lucas): barro que se va secando = red de grietas finas (celdas de ~15–30 cm, Voronoi periódico).
    // Fuerte en seco, apenas en húmedo, nada con lluvia; no en lo saturado y menos en lo compactado.
    { const crk = Math.max(0, 0.9 - 0.95 * w) * (1 - sat) * (1 - 0.5 * comp); if (crk > 0.02) { const G = 16, fx = u * G + 0.35 * (pn(u, v, 9, 9, 121) - 0.5), fy = v * G + 0.35 * (pn(u, v, 9, 9, 122) - 0.5), ix = Math.floor(fx), iy = Math.floor(fy); let f1 = 9, f2 = 9;
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const cx = ix + a, cy = iy + c, wx = ((cx % G) + G) % G, wy = ((cy % G) + G) % G, dx = cx + h(wx, wy, 131) - fx, dy = cy + h(wx, wy, 132) - fy, dd = Math.sqrt(dx * dx + dy * dy); if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd; }
      const ln = 1 - ss(0.015, 0.06, f2 - f1); Lm *= 1 - 0.5 * ln * crk; } }
    Lm *= kc * (1 + 0.05 * dry * (1 - sat));
    r *= Lm; g *= Lm; b *= Lm; { const L = 0.3 * r + 0.59 * g + 0.11 * b, s = 1 - 0.1 * dry * (1 - sat); r = L + (r - L) * s; g = L + (g - L) * s; b = L + (b - L) * s; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    if (!(px & 1) && !(py & 1)) { // brillo húmedo localizado (nunca parejo): saturado, compactado mojado y algún tope de grumo
      const br = 0.15 + 1.1 * ss(0.3, 0.75, pn(u, v, 9, 7, 81) * 0.55 + pn(u, v, 29, 23, 82) * 0.3 + mid * 0.15), wg = Math.max(0, Math.min(1, (sat * (0.3 + 0.7 * w) + comp * (0.04 + 0.4 * w) + rem * 0.1 * w * Math.max(0, Lm - 0.9) * 4) * br));
      const q = ((py >> 1) * M + (px >> 1)) * 4; maps[q] = 10 + 235 * wg; maps[q + 1] = 25 + 210 * wg; maps[q + 2] = 4 + 190 * wg; maps[q + 3] = 255; }
  }
  return maps;
}
const BMIX = {}; let BMIX_LAST = null;
function barroMix() {
  const w = tierraHum(), k = 'b' + w;
  if (k !== BMIX_LAST) { BMIX_LAST = k; if (typeof TEX !== 'undefined' && TEX) delete TEX.fade_rodada_barro; for (const q of Object.keys(PARCHE_CACHE)) if (/_mud(_|$)/.test(q)) delete PARCHE_CACHE[q]; } // huellas y parches toman el color del clima actual
  if (BMIX[k]) return BMIX[k]; const F = PISOS_CV.tierra; if (!F || typeof document === 'undefined') return null;
  const N = SURFGEN_N, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'); x.drawImage(F, 0, 0, N, N);
  const im = x.getImageData(0, 0, N, N), maps = barroMixData(im.data, N, w); x.putImageData(im, 0, 0);
  const mc = document.createElement('canvas'); mc.width = mc.height = N >> 1; const mi = mc.getContext('2d').createImageData(N >> 1, N >> 1); mi.data.set(maps); mc.getContext('2d').putImageData(mi, 0, 0);
  cv.__maps = mc; BMIX[k] = cv; return cv;
}
// 11/12 (fotos de Lucas, nieve de ruta): la foto cruda (media ~178) con AC ×2 quedaba blanca y pareja de lejos.
// Bajamos el brillo medio a ~150-155 conservando el detalle (más contraste local) y sumamos manchones de baja
// frecuencia periódicos en el tile de 4 m: compactada/sucia = más gris azulada; suelta = más clara.
let NMIX = null;
function nieveMix() {
  const F = PISOS_CV.nieve; if (!F || typeof document === 'undefined') return null; if (NMIX && NMIX.__src === F) return NMIX;
  const N = F.width, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'); x.drawImage(F, 0, 0, N, N);
  const im = x.getImageData(0, 0, N, N), d = im.data; let mL = 0, k = 0; for (let i = 0; i < d.length; i += 4 * 61) { mL += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; k++; } mL /= Math.max(1, k);
  const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 91.3) * 43758.5453; return v - Math.floor(v); };
  const pn = (u, v, gx, gy, s) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), q = (ii, jj) => h(((ii % gx) + gx) % gx, ((jj % gy) + gy) % gy, s); return (q(i, j) * (1 - sa) + q(i + 1, j) * sa) * (1 - sb) + (q(i, j + 1) * (1 - sa) + q(i + 1, j + 1) * sa) * sb; };
  const T = 132, CON = 1.2, SAT = 0.7; /* test323: con 158 seguía saturando a blanco en AC */ // media objetivo, contraste local (conserva el grano), croma (AC ya pone luz azulada)
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const o = (py * N + px) * 4, u = px / N, v = py / N;
    // períodos enteros por tile (sin costura); más alargados a lo largo del camino (v)
    const m = pn(u, v, 2, 1, 21) * 0.4 + pn(u, v, 3, 2, 22) * 0.3 + pn(u, v, 5, 4, 25) * 0.18 + pn(u, v, 9, 7, 23) * 0.12, c = Math.max(0, Math.min(1, (m - 0.38) * 2.6)), sp = pn(u, v, 11, 9, 24);
    const gain = 1.09 - 0.23 * c + (sp - 0.5) * 0.08; // suelta (c=0) ×1,09 · compactada (c=1) ×0,86
    let r = d[o], g = d[o + 1], b = d[o + 2]; const L = 0.3 * r + 0.59 * g + 0.11 * b, Ln = (T + (L - mL) * CON) * gain;
    const t = [1 - 0.04 * c, 1 - 0.015 * c, 1 + 0.02 * c]; // compactada: gris azulada
    r = (Ln + (r - L) * SAT) * t[0]; g = (Ln + (g - L) * SAT) * t[1]; b = (Ln + (b - L) * SAT) * t[2];
    d[o] = r; d[o + 1] = g; d[o + 2] = b; }
  x.putImageData(im, 0, 0); cv.__src = F; NMIX = cv; return cv;
}
function surfGenUV(m) {
  if (EXPORT_MATERIAL_MODE !== 'photo' || !SURFGEN[m.mat] || !m.road || !m.ds || m.ds.length !== m.v.length) return m;
  const T = pisoFoto(m.mat) ? PISO_FOTO[m.mat][1] : SURFGEN_TILE_M; return Object.assign({}, m, { uv: m.ds.map(([d, s2]) => [s2 / T, d / T]) });
}
function surfGenCanvas(m, sinFoto) {
  const G = SURFGEN[m]; if (!G) return null; if (m === 'mud' && !sinFoto) { const BM = barroMix(); if (BM) return BM; } const PF = sinFoto ? null : pisoFoto(m); if (PF) return PF; const ck = m + '|' + (G.soil && typeof RGLIB !== 'undefined' && RGLIB.item('det_dirt') ? 1 : 0); if (SURFGEN_CACHE[ck]) return SURFGEN_CACHE[ck]; const N = SURFGEN_N, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d');
  const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 91.3) * 43758.5453; return v - Math.floor(v); };
  const pn = (u, v, g, s) => { const fx = u * g, fy = v * g, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), q = (ii, jj) => h(((ii % g) + g) % g, ((jj % g) + g) % g, s);
    return (q(i, j) * (1 - sa) + q(i + 1, j) * sa) * (1 - sb) + (q(i, j + 1) * (1 - sa) + q(i + 1, j + 1) * sa) * sb; };
  let soil = null; if (G.soil) { try { const it = RGLIB.item('det_dirt'); if (it && it.cv) { const t = document.createElement('canvas'); t.width = t.height = N; const tx = t.getContext('2d'), H2 = N / 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { tx.save(); tx.translate(a ? N : 0, b ? N : 0); tx.scale(a ? -1 : 1, b ? -1 : 1); tx.drawImage(it.cv, 0, 0, H2, H2); tx.restore(); } /* 2×2 en espejo: sin costura, 2 m por copia de la foto */ soil = t.getContext('2d').getImageData(0, 0, N, N).data; } } catch (e) { soil = null; } }
  let sm = [0, 0, 0]; if (soil) { let k = 0; for (let i = 0; i < soil.length; i += 4 * 97) { sm[0] += soil[i]; sm[1] += soil[i + 1]; sm[2] += soil[i + 2]; k++; } sm = sm.map(v => v / Math.max(1, k)); } // media de la foto: para bajar el contraste (con)
  const im = x.createImageData(N, N), d = im.data;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const u = px / N, v = py / N, o = (py * N + px) * 4;
    const macro = pn(u, v, 4, 1) * 0.6 + pn(u, v, 9, 2) * 0.4, fine = pn(u, v, 160, 3) * 0.5 + pn(u, v, 320, 4) * 0.5, wearZ = pn(u, v, 6, 5);
    let r, g, b;
    if (soil) { const f = (G.wetk || G.sk || 1) * (0.9 + 0.2 * macro), cn = G.con || 1; r = (sm[0] + (soil[o] - sm[0]) * cn) * f; g = (sm[1] + (soil[o + 1] - sm[1]) * cn) * f; b = (sm[2] + (soil[o + 2] - sm[2]) * cn) * f; if (G.wetk) { const sat = 1.15; const L = 0.3 * r + 0.59 * g + 0.11 * b; r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; } }
    else { const k = 1 + (macro - 0.5) * 0.18 + (fine - 0.5) * G.grain * 2 + (wearZ - 0.5) * G.wear * 2; r = G.base[0] * k; g = G.base[1] * k; b = G.base[2] * k; }
    if (G.agg) { const a = h(px, py, 7); if (a > 1 - G.agg * 0.08) { const l = 0.75 + 0.5 * h(px, py, 8); r *= l; g *= l; b *= l * 0.98; } } // granos del agregado
    if (G.snow) { const tr = Math.abs(Math.sin((u * 2 + pn(u, v, 3, 9) * 0.3) * Math.PI * 3)); const c = 1 - 0.06 * Math.max(0, tr - 0.7) / 0.3 - 0.04 * (fine - 0.5); r *= c; g *= c; b *= c; } // vetas de nieve pisada
    if (G.ice) { const crack = Math.abs(pn(u, v, 24, 11) - 0.5) < 0.012 ? 0.82 : 1, smooth = 0.94 + 0.12 * pn(u, v, 3, 12); r *= crack * smooth; g *= crack * smooth; b *= crack * smooth * 1.02; } // grietas finas y zonas pulidas
    d[o] = Math.max(0, Math.min(255, r)); d[o + 1] = Math.max(0, Math.min(255, g)); d[o + 2] = Math.max(0, Math.min(255, b)); d[o + 3] = 255; }
  x.putImageData(im, 0, 0); SURFGEN_CACHE[ck] = cv; return cv;
}
// RODADAS (10/12, proyecto de realismo): calco de cada banda de rueda, por material. Atlas 512×2048 de 8 columnas: la columna
// j lleva la transparencia de una pasada de antigüedad j/7 (la principal = 7). Bordes irregulares (ruido a lo largo, no
// rectos), estrías finas en el sentido de marcha (el pulido de las cubiertas) y color según el material:
// seco = tierra/ripio compactado algo MÁS CLARO y liso (fotos de referencia de Lucas); húmedo/barro = más oscuro;
// asfalto = desgaste y suciedad suaves; nieve = compactada gris-blanca; hielo = pulido, apenas más brillante.
const RODADA_VAR = {
  // test284 (AC): con k 1,12 y saturación 0,55 las rodadas se veían como franjas amarillas pintadas: la calzada (multicapa) se ve más
  // oscura y apagada que su foto. Ahora apenas más claras que el piso, casi sin saturación y más transparentes.
  fade_rodada:       { k: 0.8, sat: 0.3, con: 0.25, a: 0.6, aMul: 1.5, tint: [1, 0.99, 0.97] }, // test350 (Lucas: más visibles en ripio): con mezcla real se ven, pero apenas; algo más oscuras y opacas
  fade_rodada_h:     { k: 0.62, sat: 0.35, con: 0.28, a: 0.65, tint: [0.97, 0.96, 0.95], tread: 0.12 }, // test306: con sat 0,6 las huellas en ripio mojado salían verde oliva // 11/12 (ref. 1, 11, 12, 13): en barro y tierra húmeda se ve el dibujo del neumático
  fade_rodada_asf:   { fixed: [64, 63, 61], con: 0.12, a: 0.45 },
  fade_rodada_asfm:  { fixed: [38, 39, 42], con: 0.10, a: 0.55 },
  fade_rodada_nieve: { fixed: [96, 104, 120], con: 0.10, a: 0.72, tread: 0.3, atlas: 'nieve' }, // 12/12: atlas propio RODADAS.nieveAtlas (compactada + grumos + hielo en frenada); fixed/tread quedan solo como respaldo sin rodadas.js. Antes: // test302: en la nieve no se veía ninguna huella; en las fotos de Lucas son líneas gris azuladas bien marcadas   // 11/12 (fotos de Lucas): la huella en nieve es nieve pisada, más gris que el resto   // 11/12: la nieve bajó a media ~150 (nieveMix): huella más oscura para que siga contrastando
  fade_rodada_hielo: { fixed: [78, 84, 92], con: 0.05, a: 0.18, tread: 0.12 }, // test299: las huellas claras parecían pintura blanca sobre el hielo negro; ahora apenas más claras que el hielo, pulidas
  fade_rodada_tierra_h: { k: 0.72, sat: 1.0, con: 0.25, a: 0.62, tint: [1, 0.97, 0.95], src: 'tierra', tile: 4, tread: 0.12 }, // test306: la tierra mojada usaba la huella de ripio (franjas oliva)
  fade_rodada_barro: { k: 0.9, sat: 1.0, con: 0.3, a: 0.6, tint: [1, 0.98, 0.95], src: 'mud', tile: 4, tread: 0.42, hum: 0.15 }, /* 13/12 (foto IMG_7140): dibujo de la cubierta en V bien marcado dentro del huellón */ /* test339: con k 0,7 + hum 0,3 la huella salía casi negra junto al agua (con el sol arriba igual: no era sombra) */ // test306: idem en el barro. hum (12/12, barro con volumen): pared HÚMEDA del surco, más oscura hacia el centro (junto al agua) y sin cambio en el borde (alfa ya va a 0)
  fade_rodada_clavos: { clavos: true }, // hielo fase 2: neumáticos con clavos sobre hielo (atlas propio: clavosCanvas)
  fade_salida: { fixed: [36, 28, 21], k: 0.62, sat: 0.85, con: 0.3, a: 0.95, aMul: 2.4, /* test349: con src 'mud' salía rojiza y escalonada: color fijo de tierra marrón; con mezcla real (blend 1) alcanza aMul 1,6 */ /* test345: sobre el pasto casi no se veía */ tint: [1, 0.97, 0.93], src: 'mud', tile: 4 }, /* test343: con src 'tierra' (tierra colorada) salía una raya rojiza */ // 12/12 test343: salida al pasto (core.js, SALIDAS): tierra arrastrada sobre el pasto, más oscura y opaca que la huella del camino; material propio para que el pasto 3D de CSP no crezca encima (OCCLUDING_MATERIALS_ALPHA)
  fade_rodada_tierra: { k: 0.94, sat: 0.9, con: 0.22, a: 0.5, /* test291: con 0,78 eran manchas oscuras */ tint: [1, 0.98, 0.96], src: 'tierra', tile: 4 }, // test290: sobre la tierra colorada la rodada de ripio era una franja gris
};
// HIELO fase 2 · CLAVOS: atlas 512×2048 con las mismas medidas que las rodadas (8 columnas de 64 px, v = metros / 6, se repite a
// lo largo). Columna = estado de maniobra × 2 + edad (0 fresca, 1 vieja); estados: 0 recta, 1 curva leve, 2 curva fuerte,
// 3 frenada/aceleración (RODADAS.estadoClavos, core.js parte la cinta por estado). El borde exterior de la curva fuerte es u alto
// (core.js da vuelta u). Las marcas se dibujan en METROS (columna ≈ 0,5 m de ancho, 6 m de largo), periódicas en v (sin costura).
// 12/12 (referencia de Lucas: foto de huellas de clavos sobre hielo gris azulado): lo que se lee son RAYAS FINAS BLANCAS, varias
// paralelas por rueda (las filas de clavos de la cubierta rayan el hielo en el sentido de marcha), con escarcha molida granulada
// sobre la raya; nada de puntos negros ni agujeros. El atlas anterior (perforaciones gaussianas + velo) se leía como un velo gris
// liso. Ahora: 4–7 rayas por rueda, 1–1,7 px (~8–13 mm), casi continuas (cortes cortos y raros), granuladas, ondulación lenta; velo casi nulo.
// Estados: recta = rayas rectas y nítidas; curva leve = deriva lateral suave; curva fuerte = más rayas, deriva mayor, rayas cortas
// diagonales y desconchados chicos en el borde exterior; frenada = rayas más anchas/blancas y zonas raspadas alargadas.
let CLAVOS_CV = null;
function clavosCanvas() {
  if (CLAVOS_CV) return CLAVOS_CV;
  const W = 512, H = 2048, CW = 64, AW = 0.5, AL = 6, PX = CW / AW, PY = H / AL, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  const hs = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (u, v, gx, gy, s) => { const X = u * gx, Y = v * gy, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), w = q => ((q % gy) + gy) % gy;
    return (hs(i, w(j), s) * (1 - sa) + hs(i + 1, w(j), s) * sa) * (1 - sb) + (hs(i, w(j + 1), s) * (1 - sa) + hs(i + 1, w(j + 1), s) * sa) * sb; };
  const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  //   rayas   ancho (px)    alfa raya  deriva (m)  rayas cortas/m²  desconchados/m²  velo  raspado
  const ST = [{ n: 5, wd: [1.0, 1.3], a: 0.62, drift: 0.004, scr: 0, chip: 0, haze: 0.015, scrape: 0 },     // recta
    { n: 6, wd: [1.0, 1.4], a: 0.62, drift: 0.012, scr: 6, chip: 0, haze: 0.02, scrape: 0 },                 // curva leve
    { n: 7, wd: [1.1, 1.6], a: 0.66, drift: 0.022, scr: 30, chip: 10, haze: 0.025, scrape: 0.04 },           // curva fuerte
    { n: 6, wd: [1.2, 1.7], a: 0.72, drift: 0.006, scr: 0, chip: 0, haze: 0.03, scrape: 0.1 }];              // frenada / aceleración
  const im = x.createImageData(W, H), d = im.data;
  for (let col = 0; col < 8; col++) { const S = ST[col >> 1], old = col & 1, fA = old ? 0.55 : 1, sd = 101 + col * 37;
    let st = (sd * 2654435761) >>> 0 || 1; const R = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
    const A = new Float32Array(CW * H), Wt = new Float32Array(CW * H); // alfa acumulado y "blancura" (0 = gris del hielo, 1 = blanco mate)
    const put = (X, Y, a, w) => { if (X < 0 || X >= CW || a <= 0) return; Y = ((Y % H) + H) % H; const q = Y * CW + X, o = A[q]; A[q] = 1 - (1 - o) * (1 - a); Wt[q] = (Wt[q] * o + w * a) / Math.max(1e-6, A[q]); };
    // 1) rayas largas paralelas (una por fila de clavos que toca): posición lateral fija + ondulación lenta periódica + deriva en curva
    const nL = S.n - (old ? 1 : 0), L = [];
    for (let k = 0; k < nL; k++) L.push({ u: 0.16 + 0.68 * (k + 0.5) / nL + (R() - 0.5) * 0.06, w: S.wd[0] + (S.wd[1] - S.wd[0]) * R(), a: S.a * (0.7 + 0.3 * R()) * fA, s: sd + 20 + k * 13, cut: 0.06 + 0.14 * R() });
    for (let py = 0; py < H; py++) { const v = py / H;
      for (const Ln of L) { const X = (Ln.u + (0.006 * (vn(0.5, v, 1, 30, Ln.s) - 0.5) + S.drift * 2 * (vn(0.5, v, 1, 4, sd + 9) - 0.5)) / AW) * CW;
        const on = ss(Ln.cut, Ln.cut + 0.12, vn(0.5, v, 1, 45, Ln.s + 1)) * (0.75 + 0.25 * vn(0.5, v, 1, 160, Ln.s + 2)); if (on <= 0) continue;
        for (let px = Math.floor(X - 3); px <= Math.ceil(X + 3); px++) { const t = (px + 0.5 - X) / Ln.w, g = Math.exp(-2.2 * t * t); if (g < 0.04) continue;
          const grain = 0.45 + 0.55 * hs(px, py, sd + 3) * (0.6 + 0.4 * vn(0.5, v, 1, 600, Ln.s + 3)); put(px, py, Ln.a * on * g * grain, 1); }
        // escarcha molida pegada a la raya (granos chicos, claros)
        if (R() < 0.05 * fA) put(Math.round(X + (R() - 0.5) * 6), py, 0.25 + 0.25 * R(), 0.9); } }
    // 2) curvas: rayas cortas diagonales (deriva lateral de la cubierta), la mayoría hacia el mismo lado
    for (let k = 0, N = Math.round(S.scr * AW * AL * fA); k < N; k++) { const u = 0.15 + 0.7 * R(), v = R(), Lr = 0.05 + 0.12 * R(), th = (R() < 0.8 ? 1 : -1) * (5 + 9 * R()) * Math.PI / 180, a = (0.18 + 0.15 * R()) * fA;
      for (let t = 0; t <= Lr; t += 1 / PY) { const f = Math.sin(Math.PI * t / Lr) ** 0.5; put(Math.round((u * AW + Math.sin(th) * t) * PX), Math.round((v * AL + Math.cos(th) * t) * PY), a * f, 1); } }
    // 3) curva fuerte: desconchados chicos (4–10 mm) en el borde EXTERIOR (u alto), blancos, sin oscuros
    for (let k = 0, N = Math.round(S.chip * AW * AL * fA); k < N; k++) { const X0 = Math.round((0.66 + 0.26 * R() ** 0.7) * CW), Y0 = Math.round(R() * H), r = 1 + Math.floor(R() * 2), a = (0.3 + 0.25 * R()) * fA;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + R()) put(X0 + i, Y0 + j, a, 1); }
    // 4) velo muy tenue + zonas raspadas alargadas (frenada) — la rueda pisa más el centro; borde irregular a lo largo
    const env = (u, v) => { const half = 0.4 + 0.07 * (vn(0.5, v, 1, 20, sd + 1) - 0.5), r = Math.abs(u - 0.5) / half; return Math.max(0, 1 - r * r) ** 0.6; };
    for (let py = 0; py < H; py++) { const v = py / H;
      for (let px = 0; px < CW; px++) { const u = (px + 0.5) / CW, q = py * CW + px, e = env(u, v);
        const zone = ss(0.5, 0.8, 0.55 * vn(u, v, 3, 5, sd + 7) + 0.45 * vn(u, v, 10, 22, sd + 8)) * (0.6 + 0.4 * vn(u, v, 24, 3, sd + 10));
        const h = e * fA * (S.haze + S.scrape * zone) * (0.85 + 0.3 * vn(u, v, 12, 300, sd + 9)), o = A[q];
        A[q] = 1 - (1 - o) * (1 - h); Wt[q] = (Wt[q] * o + 0.6 * h) / Math.max(1e-6, A[q]); } }
    for (let py = 0; py < H; py++) for (let px = 0; px < CW; px++) { const q = py * CW + px, o4 = (py * W + col * CW + px) * 4, w = Wt[q], g = 0.97 + 0.06 * hs(px, py, sd);
      d[o4] = Math.min(255, (96 + 70 * w) * g); d[o4 + 1] = Math.min(255, (100 + 70 * w) * g); d[o4 + 2] = Math.min(255, (108 + 70 * w) * g); d[o4 + 3] = Math.round(255 * Math.min(0.24, 0.32 * A[q])); /* test341: en la horquilla se superponen hasta 14 pasadas y con 0,38 quedaban franjas blancas macizas */ /* test329c: en AC salían como rayas blancas macizas de pintura vial */ /* test313: velo bajo (sin bandas anchas); solo las rayas llegan alto */ } }
  x.putImageData(im, 0, 0); cv.__raw = d; cv.__clavos = true; return (CLAVOS_CV = cv);
}
function rodadaCanvas(k) {
  if (RODADA_VAR[k] && RODADA_VAR[k].clavos) return clavosCanvas();
  if (RODADA_VAR[k] && RODADA_VAR[k].atlas === 'nieve' && typeof RODADAS !== 'undefined' && RODADAS.nieveAtlas) { // 12/12: huella de nieve (ver rodadas.js)
    const A = RODADAS.nieveAtlas(512, 2048, 64), cv = document.createElement('canvas'); cv.width = A.W; cv.height = A.H; cv.getContext('2d').putImageData(new ImageData(A.data, A.W, A.H), 0, 0); cv.__raw = A.data; cv.__nieve = true; return cv; }
  const V = RODADA_VAR[k] || RODADA_VAR.fade_rodada, W = 512, H = 2048, CW = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  let base = null; if (!V.fixed) { try { const PT = V.src && (PISOS_CV[V.src] || V.src === 'mud') ? V.tile : PHOTO_TILE_M, src = V.src === 'mud' && surfGenCanvas('mud') ? surfGenCanvas('mud') : V.src && PISOS_CV[V.src] ? ((V.src === 'tierra' && pisoFoto('clay')) || PISOS_CV[V.src]) : (b => ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)))(rbrPhotoBytes()); const t = document.createElement('canvas'); t.width = CW; t.height = H; const tx = t.getContext('2d');
    tx.drawImage(src, 0, 0, Math.max(8, Math.round(src.width * 0.45 / PT)), Math.max(8, Math.round(src.height * 6 / PT)), 0, 0, CW, H); base = tx.getImageData(0, 0, CW, H).data; } catch (e) { base = null; } }
  let m0 = 118, m1 = 104, m2 = 88; if (base) { let a = 0, b2 = 0, c = 0; const N = base.length / 4; for (let i = 0; i < base.length; i += 4) { a += base[i]; b2 += base[i + 1]; c += base[i + 2]; } m0 = a / N; m1 = b2 / N; m2 = c / N; }
  const hsh = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 17.3) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, gx, gy, s) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const h = (ii, jj) => hsh(((ii % gx) + gx) % gx, ((jj % gy) + gy) % gy, s); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  const im = x.createImageData(W, H), d = im.data;
  for (let py = 0; py < H; py++) { const v = py / H, e1 = vnz(0.5, v, 1, 24, 3), e2 = vnz(0.5, v, 1, 90, 4); // borde irregular a lo largo
    for (let px = 0; px < W; px++) { const col = Math.floor(px / CW), u = (px % CW + 0.5) / CW, o4 = (py * W + px) * 4, lvl = col / 7;
      const half = 0.36 + 0.1 * (e1 - 0.5) + 0.05 * (e2 - 0.5), off = 0.04 * (vnz(0.5, v, 1, 12, 9) - 0.5), r = Math.abs(u - 0.5 - off) / half; // 0 en el centro, 1 en el borde
      const streak = vnz(u, v, 24, 6, 5) * 0.6 + vnz(u, v, 48, 3, 6) * 0.4, grain = vnz(u, v, 16, 256, 7);
      let R, Gc, B; if (V.fixed) { const f = 1 + V.con * (streak - 0.5) * 2 + 0.05 * (grain - 0.5); R = V.fixed[0] * f; Gc = V.fixed[1] * f; B = V.fixed[2] * f; }
      else { const q = ((py * CW) + (px % CW)) * 4, s0 = base ? base[q] : m0, s1 = base ? base[q + 1] : m1, s2 = base ? base[q + 2] : m2;
        const r0 = m0 + (s0 - m0) * V.con, g0 = m1 + (s1 - m1) * V.con, b0 = m2 + (s2 - m2) * V.con, L = 0.3 * r0 + 0.59 * g0 + 0.11 * b0, f = V.k * (1 + 0.08 * (streak - 0.5));
        R = (L + (r0 - L) * V.sat) * f * V.tint[0]; Gc = (L + (g0 - L) * V.sat) * f * V.tint[1]; B = (L + (b0 - L) * V.sat) * f * V.tint[2]; }
      if (V.tread) { const ax = Math.abs(u - 0.5), ph = v * 6 / 0.05 + 1.4 * ax + 0.15 * vnz(u, v, 2, 40, 12), t = ph - Math.floor(ph), blk = ax < 0.4 ? Math.max(0, Math.min(1, (0.42 - Math.abs(t - 0.5)) * 8)) : 0.5; const tf = 1 + V.tread * (blk - 0.5) * 2 * (0.4 + 0.6 * lvl); R *= tf; Gc *= tf; B *= tf; } // dibujo en V cada 5 cm, más marcado en las pasadas nuevas
      if (V.hum) { const wf = 1 - V.hum * Math.max(0, 1 - r * r) ** 1.5 * (0.8 + 0.4 * streak); R *= wf; Gc *= wf; B *= wf; } // 12/12: barro mojado más oscuro en el fondo/pared baja del surco
      d[o4] = Math.max(0, Math.min(255, R)); d[o4 + 1] = Math.max(0, Math.min(255, Gc)); d[o4 + 2] = Math.max(0, Math.min(255, B));
      const core = Math.max(0, 1 - r * r) ** 0.7, holes = Math.max(0, Math.min(1, (vnz(u, v, 3, 9, 8) * 0.7 + vnz(u, v, 8, 40, 10) * 0.3 - 0.12) * 2.2)); // manchones suaves: la huella no es una cinta pareja (sin cortes regulares)
      d[o4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (V.aMul || 1) * core * V.a * lvl * (0.55 + 0.45 * holes) * (0.85 + 0.3 * (streak - 0.5))))); } } /* test348: aMul (salida al pasto): con alpha-to-coverage AC corta en 0,5 y solo quedaba el 12 % del calco */
  x.putImageData(im, 0, 0); cv.__raw = d; return cv;
}
// configuración de RODADAS para cualquier tramo: valores de config/parametros_fisicos.json (geometria.rodadas) + lo que el
// proyecto guarde en S.rodadas (Avanzado). Semilla = la del desgaste (#wearSeed, «Variante»): misma variante → mismas rodadas.
function rodadasCfg() {
  const dom = id => { const e = typeof document !== 'undefined' ? document.getElementById(id) : null; return e; }, P0 = S.rodadas || {}, P = { ...P0 };
  if (dom('rod_on')) P.activo = dom('rod_on').checked; if (dom('rod_pasadas') && dom('rod_pasadas').value !== '') P.secundarias = +dom('rod_pasadas').value;
  if (dom('rod_disp')) P.dispersion = +dom('rod_disp').value; if (dom('rod_trocha') && dom('rod_trocha').value !== '' && isFinite(+dom('rod_trocha').value)) P.trocha_m = Math.max(1.1, Math.min(2, +dom('rod_trocha').value)); if (dom('rod_semilla')) P.semilla_extra = +dom('rod_semilla').value | 0;
  const E = PHYSG.ent('rodadas') || {}, val = (k, def) => { const v = P[k] ?? (E[k] && typeof E[k] === 'object' ? E[k].valor : E[k]); return v == null || v === '' ? def : v; };
  const wear = typeof RELIEF !== 'undefined' && RELIEF.SD != null ? RELIEF.SD : 1, tr = $('#traffic') ? +$('#traffic').value : 1;
  return { on: val('activo', true) !== false, seed: (wear | 0) * 7 + 3 + (+val('semilla_extra', 0) | 0), trafico: isFinite(tr) ? tr : 1, sep: +val('trocha_m', 1.5), secundarias: P.secundarias ?? null,
    dispersion: +val('dispersion', 1), ancho: +val('medio_ancho_banda_m', 0.2), filas: LARGO.on ? 2 : 4 /* tramos largos: calco cada 1 m en vez de 0,5 m */, humClima: typeof aguaCfg === 'function' ? aguaCfg().hum : 0 /* lluvia → perfiles húmedos */, clavos: hieloClavos(), centrosAt: typeof RGMASK !== 'undefined' && RGMASK.centros ? (d, hw) => RGMASK.centros(d, hw) : null };
}
// 11/12 PARCHES (ver core.js): textura de foto del piso con alfa. fade_tr_<mat>: transición (alfa irregular que crece a lo largo,
// 0 al empezar, 1 en el límite). fade_mancha_<mat>_o / _c: manchón grande más oscuro (compactado/húmedo) o más claro (polvo).
// Sale de la MISMA foto del piso a la misma escala; la iluminación de la clase «parche» es la del piso propio (ambient 0,26 +
// diffuse 0,3), así que para el ripio (calzada: albedo 0,44 × contraste 1,45 con 1,3+0,3) se lleva la foto a ese brillo.
const PARCHE_CACHE = {};
function parcheBase(mat) {
  const pf = typeof pisoFoto === 'function' ? pisoFoto(mat) : null; if (pf) return { cv: pf, tile: PISO_FOTO[mat][1], gain: 1, con: 1 };
  if (mat === 'mud' && typeof surfGenCanvas === 'function') { const c = surfGenCanvas('mud'); if (c) return { cv: c, tile: SURFGEN_TILE_M, gain: 1, con: 1 }; }
  try { const b = rbrPhotoBytes(); if (b) return { cv: ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), tile: PHOTO_TILE_M, gain: 1.6, con: 1 }; /* test298: con contraste 1,45 sobre 160 la foto quedaba casi negra; ganancia medida (piso propio ≈ ×2 en AC, ripio ≈ 165) */ } catch (e) {}
  return null;
}
function parcheCanvas(k) {
  if (PARCHE_CACHE[k]) return PARCHE_CACHE[k];
  const mt = /^fade_(tr|mancha)_(.+?)(?:_(o|c))?$/.exec(k); if (!mt) return null; const tipo = mt[1], mat = mt[2], va = mt[3], B = parcheBase(mat);
  const N = tipo === 'tr' ? 2048 : 1024, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d');
  if (B && B.cv) { const pat = x.createPattern(B.cv, 'repeat'), sc = (N / 8) * B.tile / B.cv.width; if (pat && pat.setTransform && typeof DOMMatrix !== 'undefined') pat.setTransform(new DOMMatrix([sc, 0, 0, (N / (tipo === 'tr' ? 10 : 10)) * B.tile / B.cv.height, 0, 0])); x.fillStyle = pat || '#777'; } else x.fillStyle = '#777';
  x.fillRect(0, 0, N, N); const img = x.getImageData(0, 0, N, N), d = img.data;
  let sd = 0; for (const ch of k) sd = (sd * 31 + ch.charCodeAt(0)) >>> 0; const hs = (i, j, g) => { const v = Math.sin(((i % g + g) % g) * 127.1 + j * 311.7 + sd * 0.0013) * 43758.5453; return v - Math.floor(v); };
  const vn = (u, v, g) => { const X = u * g, Y = v * g, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (hs(i, j, g) * (1 - sx) + hs(i + 1, j, g) * sx) * (1 - sy) + (hs(i, j + 1, g) * (1 - sx) + hs(i + 1, j + 1, g) * sx) * sy; }; // periódico en u
  const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  for (let py = 0; py < N; py++) { const v = py / (N - 1);
    for (let px = 0; px < N; px++) { const u = px / N, o = (py * N + px) * 4; let r = d[o], g = d[o + 1], b = d[o + 2];
      if (B && B.con !== 1) { const pv = B.piv || 128; r = pv + (r - pv) * B.con; g = pv + (g - pv) * B.con; b = pv + (b - pv) * B.con; } r *= B ? B.gain : 1; g *= B ? B.gain : 1; b *= B ? B.gain : 1;
      const nz = 0.45 * vn(u, v, 9) + 0.35 * vn(u, v, 23) + 0.2 * vn(u, v, 61); let a; // test298: islas grandes se veían como manchones pegados; borde más fino y desparejo
      if (tipo === 'tr') { const th = 1.08 - 1.2 * Math.pow(v, 0.85); a = v > 0.985 ? 1 : v < 0.015 ? 0 : ss(th - 0.05, th + 0.05, nz); }
      else { const bl = 0.6 * vn(u, v, 2) + 0.4 * vn(u, v, 5), win = Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, v))), 0.7); a = ss(0.48, 0.7, bl * (0.35 + 0.65 * win)) * (va === 'o' ? 0.3 : 0.22) * (0.75 + 0.5 * vn(u, v, 23)); // test298: muy marcadas
        if (va === 'o') { r *= 0.82; g *= 0.82; b *= 0.84; } else { const L = (r + g + b) / 3; r = (r * 0.85 + L * 0.15) * 1.1; g = (g * 0.85 + L * 0.15) * 1.1; b = (b * 0.85 + L * 0.15) * 1.08; } }
      d[o] = Math.max(0, Math.min(255, r)); d[o + 1] = Math.max(0, Math.min(255, g)); d[o + 2] = Math.max(0, Math.min(255, b)); d[o + 3] = Math.round(255 * a); } }
  x.putImageData(img, 0, 0); cv.__raw = new Uint8ClampedArray(d); cv.__parche = true; return (PARCHE_CACHE[k] = cv);
}
// materiales del camino que tienen foto para los parches (todos los del camino; los que no, igual usan la foto del ripio)
// test299: en AC los calcos no igualan al piso (otra luz, sin mapa normal): manchones pegados. APAGADOS; el corte recto se resuelve
// con límites irregulares en la malla (core.js). Se pueden prender con un control #par_on (no hay en la interfaz).
function parchesCfg() { const el = typeof document !== 'undefined' ? document.getElementById('par_on') : null, on = !!(el && el.checked); if (!on) return null;
  return { L: 6, manchas: true, mats: new Set(['asphalt', 'wet', 'clay', 'snow', 'ice', 'mud', 'gravel', 'loose', 'stony', 'bank', 'soft', 'rock']) }; }
// HIELO universal (fase 1): una capa calco fade_hielo sobre CUALQUIER piso (core.js arma las celdas con ruido de semilla).
// Lee #hielo_cob (0..1), #hielo_var y #hielo_seed; los inputs con id se guardan solos en el pista.json (st.inputs).
const HIELO_VARS = ['transparente', 'blanquecino', 'negro', 'escarcha', 'compacto', 'fragmentado', 'semiderretido', 'nieve'];
// Atlas de la capa de hielo (fade_hielo): 8 columnas de 2 m × 2 m (512 px = 256 px/m), una por variante, en el orden de
// HIELO_VARS. Procedural y periódico en v (la malla usa v = metros/2); en u la malla va en espejo dentro de la columna.
// Color casi neutro (sin azul ni blanco liso): el piso de abajo se tiene que leer. Alfa = cobertura con grietas y bordes rotos.
// cv.__h: alto (gris) para el mapa normal; cv.__raw: RGBA para el DDS DXT5.
let HIELO_CV = null;
function hieloCanvas() {
  if (HIELO_CV) return HIELO_CV;
  const CW = 512, N = 8, W = CW * N, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), img = x.createImageData(W, H), d = img.data;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hx = hc.getContext('2d'), himg = hx.createImageData(W, H), hd = himg.data;
  const hs = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  // ruido de valor periódico en v (período gy celdas); u sin período (la columna no se repite en u)
  const vn = (u, v, gx, gy, s) => { const X = u * gx, Y = v * gy, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), w = q => ((q % gy) + gy) % gy;
    return (hs(i, w(j), s) * (1 - sa) + hs(i + 1, w(j), s) * sa) * (1 - sb) + (hs(i, w(j + 1), s) * (1 - sa) + hs(i + 1, w(j + 1), s) * sa) * sb; };
  const fb = (u, v, g, s, o = 4) => { let t = 0, A = 0.5, n = 0; for (let k = 0; k < o; k++) { t += A * vn(u, v, g << k, g << k, s + k * 7); n += A; A *= 0.5; } return t / n; };
  // Worley periódico en v: devuelve [F1, F2] (distancia en celdas) → grietas = F2 − F1 chico
  const wor = (u, v, gx, gy, s) => { const X = u * gx, Y = v * gy, i = Math.floor(X), j = Math.floor(Y); let f1 = 9, f2 = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const I = i + di, J = j + dj, Jw = ((J % gy) + gy) % gy, px = I + hs(I, Jw, s), py = J + hs(I, Jw, s + 3), q = Math.hypot(X - px, Y - py);
      if (q < f1) { f2 = f1; f1 = q; } else if (q < f2) f2 = q; } return [f1, f2]; };
  const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  // test319: se deshizo el ×0,6 de test315 (el piso tapado era el orden de dibujo, test318); con transparencia real el hielo casi no se veía.
  // test310: AC muestra los pisos ~2× más claros que la textura y la capa salía blanca → color medio-oscuro, casi neutro con un
  // leve tinte frío, y alfa acotado por variante [lo, hi] (fuera de eso solo bajan los huecos y las grietas abiertas).
  //       color base (frío, oscuro)  alfa base  rango alfa    variación  grietas   huecos  grano
  const P = [{ c: [50, 55, 62], a: 0.22, al: [0.15, 0.3], va: 0.3, cr: 0.6, ho: 0.18, gr: 0.03 },  // transparente
    { c: [96, 100, 106], a: 0.3, al: [0.22, 0.38], va: 0.3, cr: 0.55, ho: 0.16, gr: 0.04 },        // blanquecino
    { c: [40, 44, 51], a: 0.32, al: [0.25, 0.4], va: 0.25, cr: 0.45, ho: 0.15, gr: 0.02 },           // negro
    { c: [104, 108, 114], a: 0.4, al: [0.32, 0.48], va: 0.3, cr: 0.25, ho: 0.2, gr: 0.07 },            // escarcha
    { c: [76, 80, 86], a: 0.33, al: [0.25, 0.42], va: 0.3, cr: 0.5, ho: 0.14, gr: 0.04 },          // compacto
    { c: [80, 84, 90], a: 0.34, al: [0.25, 0.42], va: 0.25, cr: 1, ho: 0.08, gr: 0.04 },          // fragmentado
    { c: [66, 71, 78], a: 0.3, al: [0.2, 0.4], va: 0.3, cr: 0.35, ho: 0.42, gr: 0.03 },              // semiderretido
    { c: [110, 113, 118], a: 0.42, al: [0.35, 0.5], va: 0.3, cr: 0.2, ho: 0.14, gr: 0.08 }];          // nieve pisada
  for (let col = 0; col < N; col++) { const V = P[col], S = 17 + col * 31;
    for (let py = 0; py < H; py++) { const v = py / H;
      for (let px = 0; px < CW; px++) { const u = px / CW, o = (py * W + col * CW + px) * 4;
        const big = fb(u, v, 2, S, 3), mid = fb(u, v, 6, S + 40, 3), fine = vn(u, v, 96, 96, S + 80), fine2 = vn(u, v, 150, 150, S + 90);
        // grietas finas: dos escalas de Worley (la chica deformada por ruido → ramificadas)
        const wu = u + (mid - 0.5) * 0.06, wv = v + (big - 0.5) * 0.06, [a1, b1] = wor(wu, wv, 5, 5, S + 5), [a2, b2] = wor(wu, wv, 14, 14, S + 9), [a3, b3] = col === 5 ? wor(wu + (fine - 0.5) * 0.02, wv, 8, 8, S + 13) : [0, 1];
        const c1 = 1 - ss(0, 0.045, b1 - a1), c2 = (1 - ss(0, 0.06, b2 - a2)) * ss(0.35, 0.6, mid), crack = Math.max(c1, c2 * 0.7) * V.cr;
        // bordes rotos / huecos: umbral de ruido con borde desparejo
        const hole = V.ho > 0 ? 1 - ss(V.ho - 0.05, V.ho + 0.05, 0.5 * big + 0.3 * mid + 0.2 * fb(u, v, 24, S + 60, 2)) : 1;
        let a = V.a * (1 + V.va * 2 * (mid - 0.5) + V.va * (big - 0.5)), cut = 1 - hole * 0.95, L = 1 + 0.12 * (big - 0.5) + V.gr * 2 * (fine - 0.5) + V.gr * 1.4 * (fine2 - 0.5), hh = 0.5 + 0.25 * (mid - 0.5) + V.gr * (fine2 - 0.5);
        if (col === 5) { // fragmentado: placas separadas por grietas abiertas (casi sin hielo) + grietas finas dentro
          const gap = Math.max(1 - ss(0.008, 0.03, b3 - a3), 0.6 * (1 - ss(0.0, 0.02, b1 - a1))); cut *= (1 - 0.9 * gap) * (1 - 0.4 * c2); L *= 1 + 0.06 * (hs(Math.floor((wu) * 5), 3, S) - 0.5); hh -= 0.35 * gap; }
        else { L *= 1 + 0.08 * crack * (col === 2 || col === 0 ? 1.6 : 1); /* test312: las grietas salían como líneas blancas */ hh -= 0.25 * crack; } // las grietas se ven como líneas claras (hielo quebrado) y bajas
        if (col === 6) { const wet = ss(0.0, 0.12, hole) * (1 - hole); L *= 1 - 0.25 * wet; a += 0.12 * wet; } // borde mojado de los huecos
        if (col === 3 || col === 7) { const sp = ss(0.72, 0.9, fine2); L *= 1 + 0.1 * sp; a = Math.min(1, a + 0.1 * sp); }
        a = Math.max(V.al[0], Math.min(V.al[1], a)); if (col !== 5) a = Math.min(V.al[1] + 0.05, a + 0.08 * crack); a *= cut; L = Math.min(1.25, L); /* grietas: algo más opacas que el cuerpo */ const r = V.c[0] * L, g = V.c[1] * L, b = V.c[2] * L;
        d[o] = Math.max(0, Math.min(255, r)); d[o + 1] = Math.max(0, Math.min(255, g)); d[o + 2] = Math.max(0, Math.min(255, b)); d[o + 3] = Math.round(255 * a);
        const hv = Math.max(0, Math.min(255, 255 * hh * (0.3 + 0.7 * a))); hd[o] = hd[o + 1] = hd[o + 2] = hv; hd[o + 3] = 255; } } }
  x.putImageData(img, 0, 0); hx.putImageData(himg, 0, 0); cv.__raw = new Uint8ClampedArray(d); cv.__h = hc; cv.__hielo = true; return (HIELO_CV = cv);
}
function hieloCfg() {
  const g = id => typeof document !== 'undefined' ? document.getElementById(id) : null, ec = g('hielo_cob'), ev = g('hielo_var'), es = g('hielo_seed');
  const c = ec && ec.value !== '' && isFinite(+ec.value) ? Math.max(0, Math.min(1, +ec.value)) : 0; if (!(c > 0)) return null;
  const v = ev && (ev.value === 'auto' || HIELO_VARS.includes(ev.value)) ? ev.value : 'auto', sd = es && es.value !== '' && isFinite(+es.value) ? (+es.value | 0) : 1;
  return { cobertura: c, variante: v, semilla: sd, clavos: hieloClavos() };
}
// hielo fase 2: #hielo_clavos (por defecto activado) → el piso ICE usa las huellas de neumáticos con clavos (perfil hielo_clavos).
// Va también en rodadasCfg() porque el piso ICE puede no tener capa de hielo (cobertura 0 → hieloCfg() = null).
function hieloClavos() { const e = typeof document !== 'undefined' ? document.getElementById('hielo_clavos') : null; return e ? !!e.checked : true; }
function fadeCanvas(k) {
  if (RODADA_VAR[k]) return rodadaCanvas(k);
  if (/^fade_(tr|mancha)_/.test(k)) return parcheCanvas(k);
  if (k === 'fade_hielo') return hieloCanvas();
  if (k === 'fade_pozo') return pozoCanvas();
  if (k === 'fade_huella') return huellaCanvas();
  if (k === 'fade_lomo') return lomoCanvas(); // test66
  if (k === 'fade_pastoborde') return pastoBordeCanvas(); // test87
  const inner = String(k).slice(5); let src = null;
  try { const b = EXPORT_MATERIAL_MODE === 'photo' ? (inner === 'road' ? rbrPhotoBytes() : /^(ditchwall|ditchbot)$/.test(inner) && cunetaBytes() ? cunetaBytes() /* test179: el fundido usa la MISMA foto que la cuneta */ : /^(grass|side_c)$/.test(inner) && taludBytes() ? (taludTonedBytes() || taludBytes()) /* test220 */ /* test179: y el del pasto la foto del talud (antes verde liso) */ : tfMatExportBytes(inner)) : null; if (b) src = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch (e) { src = null; }
  const VERDE = EXPORT_MATERIAL_MODE === 'photo' && /^(tc_)/.test(inner) /* test179: grass/ditchwall ya traen su foto */; if (VERDE) src = null; // test97: fundido verde = color del pasto/talud de foto
  if (!src && !VERDE && TEX[inner] && TEX[inner].width) src = TEX[inner];
  const RD = inner === 'road' || (EXPORT_MATERIAL_MODE === 'photo' && /^(loose|ditchwall|ditchbot|grass|side_c)$/.test(inner)); // test179: fotos de 8 m (cuneta/talud) a la misma escala que su malla // 06/12: el talud de ripio suelto usa la foto de 8 m del camino
  const W = 256, H = RD ? 4096 : 1024, GY = RD ? 5 : 1, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  if (src) { const tw = RD ? PHOTO_TILE_M : 1.5, fw = inner === 'road' ? 0.9 : RD ? 1.0 : 0.45, cw = Math.max(8, Math.round(src.width * fw / tw)); x.drawImage(src, 0, 0, cw, src.height, 0, 0, W, H); } // road: tile de 8 m a lo largo
  else { x.fillStyle = VERDE ? '#252b19' /* test98: test97 salía verde menta claro */ : '#948b7c'; x.fillRect(0, 0, W, H); }
  const im = x.getImageData(0, 0, W, H), d = im.data, GTF = EXPORT_MATERIAL_MODE === 'photo' && /^(grass|side_c)$/.test(inner), DTF = EXPORT_MATERIAL_MODE === 'photo' && DITCH_TINT.on && /^(ditchbot|ditchmud|ditchwall)$/.test(inner); let DYm = 0.4; if (DTF) { let t = 0, k = 0; for (let i = 0; i < d.length; i += 4 * 131) { t += (d[i] + d[i + 1] + d[i + 2]) / 765; k++; } DYm = k ? t / k : 0.4; }
  // la calzada en AC es ksMultilayer (detalle+mascara la oscurecen ~20 %); el fundido es ksPerPixelAT: se iguala
  const KD = EXPORT_MATERIAL_MODE === 'photo' ? (VERDE ? 1 : 1.2) /* test98: 1,5 salía más claro que el camino; test97: perPixelAT se ve más oscuro que el multilayer (como huellas KD 1,5) */ : inner === 'road' ? 0.78 : 1; // medido en test12 (franja 150 vs calzada 120)
  const hsh = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };
  const vnz = (u, v, gx, gy) => { const fx = u * gx, fy = v * gy, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const h = (ii, jj) => hsh(ii, ((jj % gy) + gy) % gy); return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb; };
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const u = px / (W - 1), v = py / H, nz = vnz(u, v, 6, 24 * GY) * 0.65 + vnz(u, v, 20, 80 * GY) * 0.35;
    const SM = RD && inner === 'loose'; // 06/12 (Lucas): degradé de COLOR beige -> marrón, sin manchones
    // sesión 2 (Lucas: "difuminado irregular", prioridad A): máscara orgánica 2D en vez de rampa paralela al borde.
    // El límite entre materiales serpentea a lo largo (entre 20 % y 90 % del ancho), con lenguas de material que entran
    // y salen, islas sueltas más afuera y grano fino. Todo periódico en el largo del tile (sin costura).
    const edge = 0.55 + 0.32 * (vnz(0.5, v, 1, 5 * GY) - 0.5) * 2 + 0.14 * (vnz(0.3, v, 1, 19 * GY) - 0.5) * 2 + 0.1 * (vnz(u, v, 3, 9 * GY) - 0.5) * 2;
    const core = 1 - Math.max(0, Math.min(1, (u - edge + 0.3) / 0.6)) /* test170: rampa ancha (con mezcla alfa real) */, cs = core * core * (3 - 2 * core);
    const isl = vnz(u, v, 5, 31 * GY), islA = isl > 0.6 ? Math.min(1, (isl - 0.6) / 0.12) * 0.75 * Math.sqrt(Math.max(0, 1 - u)) : 0;
    // test180: AC dibuja los fundidos como recorte (alpha-to-coverage sin MSAA): una rampa suave se vuelve UNA línea. Ahora la máscara es
    // casi binaria pero ESTOCÁSTICA: manchas orgánicas de 3 escalas + grano cuya densidad baja de 100 % (borde interior) a 0 % (afuera).
    const gU = Math.pow(1 - u, 1.25), Nn = 0.5 * vnz(u, v, 3, 10 * GY) + 0.3 * vnz(u, v, 9, 37 * GY) + 0.2 * hsh(px * 0.913 + 5, py * 1.17 + 3);
    const a = u < 0.04 ? 1 : u > 0.97 ? 0 : Math.max(0, Math.min(1, (gU - Nn + 0.06) * 7 + 0.5));
    const dz = (hsh(px * 1.37 + 3, py * 0.71 + 11) - 0.5) * 0.5 * (1 - Math.abs(2 * a - 1)); // test178: tramado fino (alpha-to-coverage / recorte): la mezcla se ve como granos, sin línea
    const o4 = (py * W + px) * 4; d[o4 + 3] = Math.round(Math.max(0, Math.min(1, a + dz)) * 255);
    if (GTF && !_taludToned) { d[o4] = Math.min(255, d[o4] * 1.55); d[o4 + 1] = Math.min(255, d[o4 + 1] * 1.5); d[o4 + 2] = Math.min(255, d[o4 + 2] * 1.35); } /* test221: con talud entonado no se aclara (franja verde lima en 220) */ // test204: la foto del talud viene oscura (media 18): el fundido de pasto salía como franja negra
    if (DTF) { const c = ditchTint01(d[o4] / 255, d[o4 + 1] / 255, d[o4 + 2] / 255, DYm); d[o4] = c[0] * 255; d[o4 + 1] = c[1] * 255; d[o4 + 2] = c[2] * 255; } // test171: mismo tono que el fondo de cuneta
    if (SM) { const t = Math.min(1, u * 1.1); d[o4] *= 1 - 0.14 * t; d[o4 + 1] *= 1 - 0.22 * t; d[o4 + 2] *= 1 - 0.34 * t; }
    if (KD !== 1) { d[o4] *= KD; d[o4 + 1] *= KD; d[o4 + 2] *= KD; }
    if (VERDE) { const k = 0.8 + nz * 0.4; d[o4] *= k; d[o4 + 1] *= k; d[o4 + 2] *= k; }
  }
  cv.__raw = d; return cv; // __raw: el canvas premultiplica alfa; canvasToDDS usa estos bytes tal cual
}
// v16 (Claude 30/11): en AC el lomo central (canal G = grava suelta) se veia como una LINEA clara a lo
// largo del medio del camino (pedido de Lucas). En la foto 7040 no hay lomo marcado: se pasa el 55 % del G
// al R (firme). Solo la textura de la mascara del export; la fisica (RGMASK) no cambia.
// test28 (Claude 30/11, rechazo test27 "no veo que haya huella"): se REVIERTE el v18 que movia el 40 % del
// A (huellas) al R: las huellas vuelven a salir enteras; el canal A las hace oscuras y lisas (ml_t_A
// oscurecido y suavizado) y la mascara confina el ripio suelto (G) al centro y los bordes.
function softLomo(cv) {
  const w = cv.width, h = cv.height, src = cv.__raw || canvasPixels(cv), d = new Uint8ClampedArray(src);
  for (let i = 0; i < d.length; i += 4) { const g = d[i + 1], mv = g * 0.55; d[i + 1] = g - mv; d[i] = Math.min(255, d[i] + mv); }
  return { width: w, height: h, __raw: d };
}
// v17 (Claude 30/11): el campo (tc_*) recibia la curva de CALZADA (pivote 160, contraste 1,45): sus colores
// medios (~70-90) quedaban clampeados casi a negro (KN5 test07-16: media [26,23,15]). En photo se exporta
// con una ganancia lineal que lleva la media a un ocre de estepa entre el pasto del borde y el horizonte
// (farland [69,58,26]); se conserva la variación interna del lienzo.
const TC_TARGET = [96, 88, 56];
function tcGrade(cv) {
  try { const p = cv.__raw || canvasPixels(cv); let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < p.length; i += 4 * 61) { r += p[i]; g += p[i + 1]; b += p[i + 2]; n++; }
    if (!n) return [1, 1, 1]; r /= n; g /= n; b /= n;
    return [TC_TARGET[0] / Math.max(8, r), TC_TARGET[1] / Math.max(8, g), TC_TARGET[2] / Math.max(8, b)].map(k => Math.max(0.2, Math.min(3, k)));
  } catch (e) { return [0.86, 0.85, 0.8]; }
}
// v18 (Claude 30/11, panel test23 vs 7040): el coirón salía amarillo-verde saturado (parecía plástico). En la foto el
// pasto es verde apagado / pajizo: se baja brillo y saturación del atlas solo en el export AC (el alfa no cambia).
// test58 (Claude, Lucas: 'el pasto no me gusta'): suelo de pasto al gris-oliva de la foto 7040, contraste suave (el anterior salía blanco-azulado)
function oliveCanvas(cv) { const w = cv.width, h = cv.height, src = cv.__raw || canvasPixels(cv), d = new Uint8ClampedArray(src); let sL = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { sL += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++; } const mL = sL / Math.max(1, n) || 1, T = [26, 31, 19]; /* test85: test84 seguía verde claro; test84: test83 sin manchas pero verde claro saturado; más oscuro y apagado. test83 (Lucas: sin manchas verde lima, verde oliva más oscuro); test59: [54,58,42] */
  for (let i = 0; i < d.length; i += 4) { const L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], k = Math.max(0.82, Math.min(1.12, 0.7 + 0.3 * L / mL)); d[i] = T[0] * k; /* test83: poco contraste = sin manchas claras */ d[i + 1] = T[1] * k; d[i + 2] = T[2] * k; d[i + 3] = 255; }
  return { width: w, height: h, __raw: d }; }
function taludMix(o, th = 0.38) { const w = o.width, h = o.height, d = o.__raw, D = [58, 52, 41]; // test91 (Lucas: que no se note la línea pasto/cuneta): el talud (material grass, liso) mezcla tierra del cordón con pasto
  const hs = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y, g) => { const fx = x * g, fy = y * g, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), H = (ii, jj) => hs(((ii % g) + g) % g, ((jj % g) + g) % g);
    return (H(i, j) * (1 - sa) + H(i + 1, j) * sa) * (1 - sb) + (H(i, j + 1) * (1 - sa) + H(i + 1, j + 1) * sa) * sb; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w, v = y / h, n = 0.55 * vn(u, v, 4) + 0.3 * vn(u, v, 16) + 0.15 * vn(u, v, 64), t = Math.max(0, Math.min(1, (n - th) * 3)), o2 = (y * w + x) * 4, kk = 0.85 + 0.3 * vn(u, v, 128);
    for (let c = 0; c < 3; c++) d[o2 + c] = d[o2 + c] * (1 - t) + D[c] * kk * t; }
  return o; }
function tuftMuted(cv) {
  const w = cv.width, h = cv.height, src = cv.__raw || canvasPixels(cv), d = new Uint8ClampedArray(src);
  { // test57 (Claude, Lucas: 'el pasto no me gusta'): color del pasto de la foto 7040 (gris-oliva ~137,140,116), conserva el grano
    let sL = 0, nL = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sL += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; nL++; }
    const mL = sL / Math.max(1, nL) || 1, T = [44, 47, 32]; /* 03/12 (Lucas: 'matas muy flúor'): oliva apagado, más cerca del pasto del piso (26,31,19) */ /* test86: matas del verde del pasto (no khaki) */ /* test85: matas salían blancas */
    for (let i = 0; i < d.length; i += 4) { const L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], k = Math.max(0.5, Math.min(1.25, 0.35 + 0.65 * L / mL)), seco = Math.max(0, k - 1) * 0.6; d[i] = T[0] * k * (1 + seco * 0.5); d[i + 1] = T[1] * k; d[i + 2] = T[2] * k * (1 - seco * 0.3); } // puntas más claras tiran a pajizo, no a verde lima
    return { width: w, height: h, __raw: d }; }
  for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], L = 0.3 * r + 0.59 * g + 0.11 * b, k = 0.86; // test31: menos desaturado (0,8 -> 0,86) para que el pasto se lea VERDE como el campo de la 7040
    d[i] = (L + (r - L) * k) * 0.9; d[i + 1] = (L + (g - L) * k) * 0.9; d[i + 2] = (L + (b - L) * k) * 0.88; }
  return { width: w, height: h, __raw: d };
}
function tfMatBytes(mat) { const name = TF_MAT[mat]; return name ? tfBytes(name) : null; }
// test28 (Claude 30/11, rechazo test27 "tienen diferentes colores, la cuneta se genera a partir del
// piso principal"): en photo, los suelos de borde (ripio, cuneta, pared, banquina, accesos) exportan
// la MISMA foto del camino con la MISMA curva de calzada. El pasto/coiron del campo y las piedras 3D
// siguen con sus tiles. Las franjas fade_<suelo> heredan esto automaticamente (fadeCanvas).
const TF_SOIL_EXPORT = new Set(['loose', 'ditch', 'ditchbot', 'ditchwall', 'ditchside', 'ditchmud', 'ditchrock', 'verge', 'mud']);
function tfMatCanvas(mat) { const name = TF_MAT[mat]; return name ? tfCanvas(name) : null; }
// Misma curva SOIL_GRADE que la calzada, aplicada a los endpoints RGB565 de todos los bloques
// DXT1 (incluidos mips). No se tocan los índices: el grano de la foto queda intacto.
function tfMatExportBytes(mat) {
  // test28b (fix negro): rbrPhotoBytes() YA viene calibrado (PHOTO_GAIN en los endpoints DXT):
  // pasarlo por RenderProfiles.albedo lo calibraba DOS veces y quedaba en ~[23,21,17] = cuneta
  // negra en AC. El suelo de borde se exporta byte-exacto como la calzada (rs_*).
  if (EXPORT_MATERIAL_MODE === 'photo' && TF_SOIL_EXPORT.has(mat)) return rbrPhotoBytes();
  const src = tfMatBytes(mat); if (!src) return null;
  // Los tiles comparten la curva de calzada del perfil AC (mismo gain/contraste/pivote de v9).
  // RenderProfiles.albedo() respeta el orden de endpoints DXT1 y redondea como la auditoría.
  if (typeof RenderProfiles !== 'undefined') return RenderProfiles.albedo('calzada', src, RP_AC);
  const out = src.slice();
  for (let p = 128; p + 8 <= out.length; p += 8) {
    const v0 = out[p] | (out[p + 1] << 8), v1 = out[p + 2] | (out[p + 3] << 8);
    let c0 = soilGrade565(v0), c1 = soilGrade565(v1);
    if (v0 >= v1 && c0 < c1) c0 = Math.min(65535, c1 + 1);
    else if (v0 < v1 && c0 > c1) c0 = Math.max(0, c1 - 1);
    out[p] = c0 & 255; out[p + 1] = c0 >> 8; out[p + 2] = c1 & 255; out[p + 3] = c1 >> 8;
  }
  return out;
}
// ---------- Texturas de fábrica a partir de fotos reales de Tierra del Fuego ----------
// Corrección Nivel 1 punto 1: cada imagen vive en assets_ui/js/<clave>.js como data: URL.
// Un <script> dinámico funciona abriendo index.html por file://; una data: URL NO ensucia
// el canvas. Si falta alguno, hay error visible y generate()/runExportZip() se bloquean:
// NUNCA se cae silenciosamente al procedural (revision Claude, 23/11/2026).
const PHOTO_TEX = { gravel: 'gravel', loose: 'loose', wet: 'wet', mud: 'mud', snow: 'snow', grass: 'grass', forest: 'forest', ditch: 'ditch', tree_sA: 'tree_sA', tree_sB: 'tree_sB', tree_w1: 'tree_w1', tree_w2: 'tree_w2', steppe: 'steppe' };
const PHOTO_CANVAS = {};
const UI_ASSET_KEYS = Object.keys(PHOTO_TEX).concat(['APITUR_EMBLEM', 'RIPIO_AB']);
const UI_ASSETS = { loaded: false, error: null, promise: null };
function uiAssetError(e) {
  UI_ASSETS.error = e;
  let el = document.getElementById('uiAssetError');
  if (!el) {
    el = document.createElement('div'); el.id = 'uiAssetError';
    el.style.cssText = 'position:fixed;z-index:99999;left:12px;right:12px;top:12px;padding:12px 16px;background:#7a1010;color:#fff;font:600 14px sans-serif;border:2px solid #ffb0b0;border-radius:6px;box-shadow:0 4px 18px #0008';
    (document.body || document.documentElement).appendChild(el);
  }
  const msg = 'ERROR: faltan imágenes de assets_ui/js/. No se puede generar ni exportar: se bloqueó el fallback procedural. ' + (e && e.message ? e.message : String(e));
  el.textContent = msg;
  try { log(msg, 'err'); } catch (_) { }
}
function uiAssetData(key) { const v = window.__UI_ASSETS && window.__UI_ASSETS[key]; return typeof v === 'string' && v.startsWith('data:') ? v : null; }
function loadUiAsset(key) {
  const ya = uiAssetData(key);
  if (ya) return Promise.resolve(ya);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'assets_ui/js/' + key + '.js';
    s.onload = () => { const v = uiAssetData(key); v ? resolve(v) : reject(new Error('assets_ui/js/' + key + '.js no definió una data: URL')); };
    s.onerror = () => reject(new Error('no se pudo cargar assets_ui/js/' + key + '.js'));
    document.head.appendChild(s);
  });
}
UI_ASSETS.promise = (async () => {
  try {
    await Promise.all(UI_ASSET_KEYS.map(loadUiAsset));
    UI_ASSETS.loaded = true;
    return true;
  } catch (e) { uiAssetError(e); return false; }
})();
async function uiAssetsOk() {
  const ok = await UI_ASSETS.promise;
  if (!ok || UI_ASSETS.error) { try { log('Operación bloqueada por error en imágenes de assets_ui.', 'err'); } catch (_) { } return false; }
  return true;
}
const RIPIO_AB = () => uiAssetData('RIPIO_AB');
// baja el contraste (las fotos de cerca quedan muy "ruidosas" vistas desde lejos)
// ---------- Largada, llegada y controles (pancartas, carteles FIA y reloj) ----------
// emblema de A.PI.TU.R (recortado de la foto del cartel): se asigna cuando carga el data: URL
const APITUR_EMBLEM = new Image();
UI_ASSETS.promise.then(() => { if (UI_ASSETS.loaded) APITUR_EMBLEM.src = uiAssetData('APITUR_EMBLEM'); });
function makeBannerTex(name) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  // pancarta única con el nombre del tramo
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, 128); x.fillStyle = '#c8102e'; x.fillRect(0, 0, S, 10); x.fillRect(0, 118, S, 10);
  x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 70px Arial, sans-serif';
  x.fillText((name || 'Tramo').toUpperCase(), S / 2, 66, S - 40);
  // carteles A.PI.TU.R: placa blanca con el logo arriba y el círculo con el símbolo
  const sign = (sx, sy, col, draw) => {
    x.fillStyle = '#f2f2ef'; x.fillRect(sx, sy, 256, 352); x.strokeStyle = '#b9b9b4'; x.lineWidth = 4; x.strokeRect(sx + 2, sy + 2, 252, 348);
    try { x.drawImage(APITUR_EMBLEM, sx + 10, sy + 14, 64, 66); } catch (e) { }
    x.fillStyle = '#151515'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.font = 'bold 40px Arial, sans-serif'; x.fillText('A.PI.TU.R', sx + 80, sy + 50, 168);
    x.font = 'bold 12px Arial, sans-serif'; x.fillText('Asociación de Pilotos de Turismo', sx + 80, sy + 66, 168); x.fillText('y Rally de Tierra del Fuego', sx + 92, sy + 80, 156);
    const cx = sx + 128, cy = sy + 220;
    x.fillStyle = col; x.beginPath(); x.arc(cx, cy, 108, 0, 6.3); x.fill(); x.lineWidth = 10; x.strokeStyle = '#151515'; x.stroke();
    draw(cx, cy);
  };
  const clock = (cx, cy) => { x.lineWidth = 9; x.strokeStyle = '#151515'; x.beginPath(); x.arc(cx, cy, 62, 0, 6.3); x.stroke(); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - 46); x.moveTo(cx, cy); x.lineTo(cx + 34, cy + 10); x.stroke(); };
  const flagShape = (cx, cy, fill) => { // bandera ondeando en diagonal, como en el cartel real
    x.strokeStyle = '#151515'; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - 52, cy + 78); x.lineTo(cx - 18, cy - 70); x.stroke();
    const P = (u, v) => [cx - 18 + u * 104 + v * 8 + Math.sin(u * 3.2) * 6, cy - 70 + u * 22 + v * 72 + Math.sin(u * 3.2) * 6];
    if (fill === 'cheq') {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const q = [P(i / 7, j / 4), P((i + 1) / 7, j / 4), P((i + 1) / 7, (j + 1) / 4), P(i / 7, (j + 1) / 4)]; x.fillStyle = (i + j) % 2 ? '#151515' : '#fff'; x.beginPath(); q.forEach((p, k) => k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill(); }
    } else {
      x.fillStyle = fill; x.beginPath(); for (let k = 0; k <= 20; k++) { const p = P(k / 20, 0); k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); } for (let k = 20; k >= 0; k--) { const p = P(k / 20, 1); x.lineTo(p[0], p[1]); } x.closePath(); x.fill(); x.lineWidth = 3; x.strokeStyle = '#151515'; x.stroke();
    }
  };
  const stop = (cx, cy) => { x.fillStyle = '#151515'; x.font = 'bold 64px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('STOP', cx, cy + 4); };
  sign(0, 128, '#f5c400', clock); sign(256, 128, '#c8202a', clock); sign(512, 128, '#c8202a', (cx, cy) => flagShape(cx, cy, '#f2f2ef')); sign(768, 128, '#f5c400', (cx, cy) => flagShape(cx, cy, 'cheq'));
  sign(0, 480, '#c8202a', (cx, cy) => flagShape(cx, cy, 'cheq')); sign(256, 480, '#f5c400', stop); sign(512, 480, '#c8202a', stop);
  // reloj de largada
  x.fillStyle = '#151515'; x.fillRect(768, 480, 256, 352); x.fillStyle = '#ff2a1a'; x.font = 'bold 50px Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('00:00:00', 896, 660); x.fillStyle = '#ddd'; x.font = 'bold 26px Arial, sans-serif'; x.fillText('HORA OFICIAL', 896, 580); x.fillText('CRONOMETRAJE', 896, 740);
  x.fillStyle = '#8a8d90'; x.fillRect(0, 832, 256, 192); // postes
  return c;
}
// slots del atlas: [x, y, ancho, alto] en píxeles
const BN = { name: [0, 0, 1024, 128], yClock: [0, 128, 256, 352], rClock: [256, 128, 256, 352], rStart: [512, 128, 256, 352], yFlag: [768, 128, 256, 352],
  rFlag: [0, 480, 256, 352], yStop: [256, 480, 256, 352], rStop: [512, 480, 256, 352], display: [768, 480, 256, 352], post: [8, 840, 240, 176] };
function rallyProps(r, wallCounter) {
  const vis = { name: 'BANNERS_0', mat: 'banner', v: [], uv: [], f: [] }, post = { name: `${wallCounter()}WALL`, mat: 'banner', v: [], uv: [], f: [] };
  const uvr = s => [s[0] / 1024, 1 - (s[1] + s[3]) / 1024, (s[0] + s[2]) / 1024, 1 - s[1] / 1024];
  const fr = d => {
    d = Math.max(0, Math.min(r.total, d)); let i = Math.min(r.n - 1, Math.round(d / 2)); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 1 && r.dist[i + 1] <= d) i++;
    const [tx, ty] = r.T[i]; return { c: r.C[i], t: [tx, ty], nr: [-ty, tx], h: r.hs[i], hw: r.W[i] / 2 };
  };
  // cara vertical mirando hacia el auto que llega (normal = -tangente); atrás, gris
  const quad = (m, P, F, w, z0, z1, slot, back = BN.post) => {
    const rt = [F.t[1], -F.t[0]];
    const put = (dirR, uvS, flip) => {
      const [u0, v0, u1, v1] = uvr(uvS), b = m.v.length, hx = rt[0] * w / 2 * dirR, hy = rt[1] * w / 2 * dirR, off = flip ? 0.01 : 0;
      const ox = P[0] + F.t[0] * off, oy = P[1] + F.t[1] * off;
      m.v.push([ox - hx, oy - hy, z0], [ox + hx, oy + hy, z0], [ox + hx, oy + hy, z1], [ox - hx, oy - hy, z1]);
      m.uv.push([u0, v0], [u1, v0], [u1, v1], [u0, v1]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    };
    put(1, slot, false); put(-1, back, true);
  };
  const box = (m, P, s, z0, z1) => {
    const [u0, v0, u1, v1] = uvr(BN.post), cs = [[-s, -s], [s, -s], [s, s], [-s, s]];
    for (let k = 0; k < 4; k++) {
      const a = cs[k], q = cs[(k + 1) % 4], b = m.v.length;
      m.v.push([P[0] + a[0], P[1] + a[1], z0], [P[0] + q[0], P[1] + q[1], z0], [P[0] + q[0], P[1] + q[1], z1], [P[0] + a[0], P[1] + a[1], z1]);
      m.uv.push([u0, v0], [u1, v0], [u1, v1], [u0, v1]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    }
  };
  const side = (F, lat) => [F.c[0] + F.nr[0] * lat, F.c[1] + F.nr[1] * lat];
  // carteles bajos como los de A.PI.TU.R: placa de 0,75 x 1,03 m sobre una estaca, a los dos lados
  const signs = (d, slot, both = true) => {
    const F = fr(d);
    for (const sg of both ? [1, -1] : [-1]) { const P = side(F, sg * (F.hw + 2.5)); box(post, [P[0] + F.t[0] * 0.06, P[1] + F.t[1] * 0.06], 0.03, F.h - 0.5, F.h + 0.95); quad(vis, P, F, 0.75, F.h + 0.08, F.h + 1.11, slot); }
  };
  const Z = r.zone;
  // pancarta única con el nombre del tramo, antes del control horario
  { const F = fr(Math.max(3, Z.pres - 24)), off = F.hw + 2.8;
    for (const sg of [1, -1]) box(post, side(F, sg * off), 0.12, F.h - 1, F.h + 5.6);
    quad(vis, F.c, F, off * 2, F.h + 4.3, F.h + 4.3 + off * 2 / 8, BN.name); }
  // control horario: aviso amarillo y control rojo (30 m antes de la largada)
  signs(Math.max(2, Z.pres - 15), BN.yClock); signs(Z.pres, BN.rClock);
  // largada: cartel rojo de largada y el reloj
  signs(Z.start, BN.rStart);
  { const F = fr(Z.start + 1), P = side(F, -(F.hw + 1.6)); box(post, P, 0.08, F.h - 0.8, F.h + 1.4); quad(vis, [P[0] - F.t[0] * 0.1, P[1] - F.t[1] * 0.1], F, 1.0, F.h + 1.4, F.h + 2.78, BN.display); }
  // llegada lanzada y control stop 30 m después
  if (Z.finish - 100 > Z.start + 50) signs(Z.finish - 100, BN.yFlag);
  signs(Z.finish, BN.rFlag);
  signs(Z.finish + 15, BN.yStop); signs(Z.stop, BN.rStop);
  return [vis, post];
}
// banquina: franja de piedras junto al camino que pasa a pasto hacia afuera (x = distancia al borde)
// cielo de la vista previa: azul con nubes (en Assetto Corsa el cielo lo pone el juego)
// Etapa 5 · preset "Nublado Tierra del Fuego" (todas las fotos de Lucas: cielo gris con nubes reales, luz difusa, sombras suaves).
// Colores del cielo ESTIMADO_DE_FOTOS (franja de cielo de 6885/6887): cenit ~[150,158,168], horizonte ~[205,208,210]; nubes más oscuras en masas.
function makeOvercastTex() {
  const W = 2048, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const R = texRng(TEX_SEEDS.overcastTex), rnd = texRange(R);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8f979f'); g.addColorStop(0.5, '#b4b9bd'); g.addColorStop(0.85, '#cdd0d2'); g.addColorStop(1, '#d6d8d8'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { const cy = rnd(0, H * 0.82), cx = rnd(0, W), p = cy / H, s = rnd(40, 160) * (1 - p * 0.7), dark = R() < 0.55, v = dark ? rnd(110, 150) : rnd(195, 225);
    for (let k = 0; k < 14; k++) { const ex = cx + rnd(-s * 2.2, s * 2.2); for (const ox of [0, W, -W]) { x.fillStyle = `rgba(${v},${v + 3},${v + 6},${rnd(0.05, 0.16)})`; x.beginPath();
        x.ellipse(ex + ox, cy + rnd(-s * 0.2, s * 0.2), s * rnd(0.5, 1.3), s * rnd(0.12, 0.3) * (1 - p * 0.5), 0, 0, 6.3); x.fill(); } } }
  return c; }
// ---------- Etapa 7 · cielo HDRI (Poly Haven, CC0) y bruma ----------
// El cielo es un panorama equirectangular de Poly Haven (versión "pure sky", CC0), reducido a 2048×1024 y con los últimos 14° fundidos
// al color de horizonte medido en las fotos de Lucas (ESTIMADO_DE_FOTOS). Está en presets/cielos (Git LFS). La luz sale del mismo panorama:
// color del cielo = promedio del hemisferio de arriba pesado por coseno, sol = la zona más brillante (en nublado, débil y difuso).
// Ojo: es la versión de 8 bits (tonemapped), no el HDR: la luz es aproximada (color y dirección, no la intensidad absoluta).
const ASSETS = { MEDIA: 'https://media.githubusercontent.com/media/lucasbarria/generador-de-pistas/main/',
  async blob(rel) { const ok = b => b && b.size > 2000 && /^image\//.test(b.type || 'image/');
    if (/^https?:$/.test(location.protocol) && !/github\.io$/.test(location.hostname)) { try { const r = await fetch(rel); if (r.ok) { const b = await r.blob(); if (ok(b)) return b; } } catch (e) { } }
    const rama = (() => { try { return new URLSearchParams(location.search).get('rama'); } catch (e) { return null; } })(); // ?rama=xxx: probar una rama antes de publicarla
    for (const base of rama ? [this.MEDIA.replace('/main/', '/' + rama + '/'), this.MEDIA] : [this.MEDIA]) { try { const b = await LOCAL.fetchBlob(base + rel); if (ok(b)) return b; } catch (e) { } }
    throw new Error('no se pudo bajar ' + rel); } };
const HDRI = { cache: {},
  async get(id) { if (this.cache[id]) return this.cache[id]; const bmp = await createImageBitmap(await ASSETS.blob(`presets/cielos/${id}.jpg`)), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    return (this.cache[id] = { cv: c, light: this.light(c) }); },
  // luz del panorama: cielo (coseno), horizonte, y la dirección más brillante suavizada
  light(c) { const W = 128, H = 64, s = scaleCanvas(c, W, H), d = s.getContext('2d').getImageData(0, 0, W, H).data, lin = v => Math.pow(v / 255, 2.2);
    let sky = [0, 0, 0], ws = 0, hz = [0, 0, 0], wh = 0, best = -1, bd = null, sum = 0, n = 0;
    for (let y = 0; y < H / 2; y++) { const el = (0.5 - (y + 0.5) / H) * Math.PI, cw = Math.sin(el), cl = Math.cos(el);
      for (let x = 0; x < W; x++) { const q = (y * W + x) * 4, L = [lin(d[q]), lin(d[q + 1]), lin(d[q + 2])], Y = 0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2];
        for (let k = 0; k < 3; k++) sky[k] += L[k] * cw * cl; ws += cw * cl; if (el < 0.2) { for (let k = 0; k < 3; k++) hz[k] += L[k]; wh++; } sum += Y; n++;
        const az = (x + 0.5) / W * 2 * Math.PI; if (el > 0.15) { let b = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) { const yy = Math.max(0, Math.min(H / 2 - 1, y + dy)), xx = (x + dx + W) % W, qq = (yy * W + xx) * 4; b += d[qq] + d[qq + 1] + d[qq + 2]; }
          if (b > best) { best = b; bd = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]; } } } }
    const g = v => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255), col = a => (g(a[0]) << 16) | (g(a[1]) << 8) | g(a[2]);
    const sk = sky.map(v => v / ws), hh = hz.map(v => v / wh), mean = sum / n, peak = best / 63 / 3 / 255;
    return { sky: col(sk), horizon: col(hh), sunDir: bd, contrast: Math.max(0, peak - Math.pow(mean, 1 / 2.2)) }; } };
// bruma: exponencial (no lineal) — 1 − e^(−k·d). k ESTIMADO_DE_FOTOS: a 10 km queda ~85 % de bruma (las lomas del fondo apenas se ven en 6872/6891)
const BRUMA = { k: 1.9e-4, color: 0xcdd2d8 };
(function patchFog() { try { if (THREE && THREE.ShaderChunk && THREE.ShaderChunk.fog_fragment && !THREE.ShaderChunk.__brumaExp) {
  THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('1.0 - exp( - fogDensity * fogDensity * fogDepth * fogDepth )', '1.0 - exp( - fogDensity * fogDepth )'); THREE.ShaderChunk.__brumaExp = true; } } catch (e) { } })();
async function pvCieloHDRI(id) {
  try { const H = await HDRI.get(id); if (PV.cielo !== id) return; const t = new THREE.CanvasTexture(pvCanvas(H.cv)); t.mapping = THREE.EquirectangularReflectionMapping;
    if (PV.scene.background && PV.scene.background.dispose) PV.scene.background.dispose(); PV.scene.background = t; const L = H.light;
    PV.hemi.color.setHex(L.sky); PV.hemi.groundColor.set(0x5f5c4e); PV.hemi.intensity = 1.0;
    if (L.sunDir) PV.sunDir.set(L.sunDir[0], Math.max(0.35, L.sunDir[1]), L.sunDir[2]).normalize(); PV.sun.color.set(0xf2f2f0); PV.sun.intensity = Math.min(0.55, 0.22 + L.contrast * 1.5); PV.sun.shadow.radius = 8;
    PV.scene.fog = new THREE.FogExp2(BRUMA.color, BRUMA.k); PV.group && PV.group.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    PV.hdriLight = L; PV.invalidate && PV.invalidate(2); log(`Cielo: panorama HDRI de Poly Haven (${id.replace(/_/g, ' ')}, CC0); luz del cielo y dirección del sol sacadas del panorama; bruma exponencial.`);
  } catch (e) { log('Cielo HDRI: no se pudo cargar (' + e.message + '); uso el cielo dibujado.', 'err'); PV.cielo = 'nublado'; pvCielo('nublado'); } }
function pvCielo(kind) {
  if (!PV.scene || !PV.sun) return; if (/^hdri_/.test(kind)) { PV.cielo = kind.slice(5); pvCieloHDRI(kind.slice(5)); return; }
  PV.cielo = kind; const N = kind !== 'sol'; if (!(PV.scene.fog instanceof THREE.Fog)) { PV.scene.fog = new THREE.Fog(0xc6cdd3, 220, 2600); PV.group && PV.group.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
  try { const t = new THREE.CanvasTexture(pvCanvas(N ? makeOvercastTex() : makeSkyTex())); if (PV.scene.background && PV.scene.background.dispose) PV.scene.background.dispose(); PV.scene.background = t; } catch (e) { }
  PV.hemi.color.set(N ? 0xd9dcdf : 0xdfe7f0); PV.hemi.groundColor.set(N ? 0x6a665a : 0x4a473c); PV.hemi.intensity = N ? 0.95 : 0.5;
  PV.sun.color.set(N ? 0xeef0f2 : 0xfff3e2); PV.sun.intensity = N ? 0.38 : 0.95; PV.sun.shadow.radius = N ? 8 : 1;
  PV.sunDir.set(N ? -0.2 : -0.45, N ? 0.9 : 0.62, N ? -0.38 : -0.64).normalize();   // nublado: luz casi cenital y blanda
  PV.scene.fog.color.set(N ? 0xc9cccd : 0xc6cdd3); PV.scene.fog.near = N ? 160 : 220; PV.scene.fog.far = N ? 1800 : 2600; PV.invalidate && PV.invalidate(2); }
function makeSkyTex() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const R = texRng(TEX_SEEDS.skyTex), rnd = texRange(R);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6f86a3'); g.addColorStop(0.55, '#a3b2c2'); g.addColorStop(1, '#c6cdd3'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { const cx = rnd(0, W), cy = rnd(10, H * 0.75), s = rnd(30, 90) * (1 - cy / H * 0.6), gr = Math.round(rnd(200, 232));
    for (let k = 0; k < 18; k++) { x.fillStyle = `rgba(${gr},${gr + 3},${gr + 8},${rnd(0.12, 0.3)})`; x.beginPath(); x.ellipse(cx + rnd(-s * 2.5, s * 2.5), cy + rnd(-s * 0.15, s * 0.15), s * rnd(0.6, 1.4), s * rnd(0.08, 0.22), 0, 0, 6.3); x.fill(); } }
  return c;
}
// P2 — paleta medida, sin colores nuevos: REFS.cal.verge manda si hay fotos del tramo; si no, la mediana de
// photo_metrics.csv guardada en PHYS.paleta. Solo se baja la saturación de los píxeles demasiado vivos,
// conservando su tono y su luminancia. El bioma sigue siendo estepa fueguina (sin árboles).
function rgValidRGB(c) { return Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every(v => Number.isFinite(v) && v >= 0 && v <= 255); }
function rgSteppePalette(P) {
  const src = P !== undefined ? P : (typeof PHYS !== 'undefined' ? PHYS : null);
  const EP = src && src.paleta && (src.paleta.estepa || src.paleta);
  return EP && EP.rgb_medido ? EP : null;
}
function rgSteppeTarget(ground, P) {
  const EP = rgSteppePalette(P); if (!EP) return null;
  const rgb = rgValidRGB(ground) ? ground.slice(0, 3).map(Math.round) : (rgValidRGB(EP.rgb_medido) ? EP.rgb_medido.slice(0, 3).map(Math.round) : null);
  if (!rgb) return null;
  const sat = Number(EP.saturacion_medida), tol = Number(EP.tolerancia_saturacion);
  return { rgb, sat: Number.isFinite(sat) && sat >= 0 && sat <= 1 ? sat : null, tol: Number.isFinite(tol) && tol >= 0 ? tol : null };
}
function rgSatOf(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 0 ? (mx - mn) / mx : 0; }
function rgDesatRGB(rgb, satObjetivo) {
  const [r, g, b] = rgb, s = rgSatOf(r, g, b);
  if (typeof satObjetivo !== 'number' || !Number.isFinite(satObjetivo) || satObjetivo < 0 || satObjetivo > 1 || s <= satObjetivo || s <= 0) return [r, g, b];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let k = satObjetivo / s, out = [r, g, b].map(c => Math.max(0, Math.min(255, Math.round(l + (c - l) * k))));
  // el redondeo a 8 bits puede subir la saturación unas décimas: se ajusta hacia el gris de igual luminancia
  for (let i = 0; i < 12 && rgSatOf(...out) > satObjetivo; i++) {
    k *= 0.9; out = [r, g, b].map(c => Math.max(0, Math.min(255, Math.round(l + (c - l) * k))));
  }
  return out;
}
function rgDesaturateCanvas(canvas, satObjetivo) {
  if (!canvas || !canvas.getContext || typeof satObjetivo !== 'number' || !Number.isFinite(satObjetivo) || satObjetivo < 0 || satObjetivo > 1) return canvas;
  const x = canvas.getContext('2d', { willReadFrequently: true });
  const img = x.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const c = rgDesatRGB([d[i], d[i + 1], d[i + 2]], satObjetivo);
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  x.putImageData(img, 0, 0); return canvas;
}
function rgApplySteppePalette(canvas, ground, P) {
  const T = rgSteppeTarget(ground, P);
  if (!canvas || !T || T.sat === null) return canvas;
  const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
  out.getContext('2d').drawImage(canvas, 0, 0); // no se muta la foto original ni TEX_DEFAULT
  return rgDesaturateCanvas(out, T.sat);
}
function tint(src, col, k) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d');
  x.drawImage(src, 0, 0); x.globalCompositeOperation = 'color'; x.globalAlpha = k; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.25; x.fillRect(0, 0, c.width, c.height);
  return c;
}
function makeVergeTex() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const stones = PHOTO_CANVAS.loose || TEX.loose, grass = TEX.grass;
  x.drawImage(grass, 0, 0, N, N);
  const m = document.createElement('canvas'); m.width = m.height = N; const mx = m.getContext('2d');
  mx.drawImage(stones, 0, 0, N, N); mx.globalCompositeOperation = 'destination-in';
  const g = mx.createLinearGradient(0, 0, N, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.18, 'rgba(0,0,0,1)'); g.addColorStop(0.32, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  mx.fillStyle = g; mx.fillRect(0, 0, N, N);
  x.drawImage(m, 0, 0);
  return c;
}
// textura del costado con cuneta (u = a lo ancho del perfil), como las zanjas de Aguas Blancas:
// borde del camino → pared de la zanja (tierra arcillosa cortada) → fondo húmedo → pared de enfrente y terrones
// apilados (arcilla clara) → talud de pasto con matas secas. A lo largo (v) se repite sin corte.
// Etapa 5 · cuneta como en la foto IMG_6896: talud exterior de tierra oscura con raíces y algún canto, fondo de tierra húmeda (sin placas claras)
// Colores ESTIMADO_DE_FOTOS (6896): pared [74,62,48] ±, fondo [92,82,66]; la textura se repite cada 1.5 m.
function makeEarthTex(kind) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N), o = img.data;
  const R = texRng(TEX_SEEDS.earthTex ^ texStrSeed(kind)), rnd = texRange(R);
  const n1 = noiseField(N, 8, (TEX_SEEDS.earthNoise ^ texStrSeed(kind)) + 503), n2 = noiseField(N, 30, (TEX_SEEDS.earthNoise ^ texStrSeed(kind)) + 601), n3 = noiseField(N, 96, (TEX_SEEDS.earthNoise ^ texStrSeed(kind)) + 701), WALL = kind === 'wall';
  const base = WALL ? [74, 62, 48] : [92, 82, 66], hi = WALL ? [104, 90, 70] : [118, 108, 90], lo = WALL ? [50, 42, 33] : [70, 62, 50];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const k = (py * N + px) * 4, f = n1(px, py) * 0.25 + n2(px, py) * 0.45 + n3(px, py) * 0.3, g = (R() - 0.5) * 16;
    // capas horizontales de la pared (estratos del corte) y vetas de raíces finas
    const st = WALL ? Math.sin(py / N * 6.28 * 7 + n3(px, py) * 4) * 0.12 : 0, t = Math.max(0, Math.min(1, f + st));
    const C = t < 0.5 ? base.map((v, j) => lo[j] + (v - lo[j]) * t * 2) : base.map((v, j) => v + (hi[j] - v) * (t - 0.5) * 2);
    o[k] = C[0] + g; o[k + 1] = C[1] + g; o[k + 2] = C[2] + g * 0.8; o[k + 3] = 255; }
  x.putImageData(img, 0, 0);
  // cantos sueltos medio enterrados (gris / gris azulado / beige claro como en las fotos)
  const PAL = [[150, 148, 140], [128, 134, 140], [176, 166, 146], [112, 108, 100]];
  for (let i = 0; i < (WALL ? 90 : 160); i++) { const cx = R() * N, cy = R() * N, r = 2 + R() ** 2 * (WALL ? 9 : 6), P = PAL[(R() * 4) | 0];
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) { const gr = x.createRadialGradient(cx + ox - r * 0.3, cy + oy - r * 0.3, r * 0.1, cx + ox, cy + oy, r);
      gr.addColorStop(0, `rgb(${P[0] + 20},${P[1] + 20},${P[2] + 20})`); gr.addColorStop(0.8, `rgb(${P[0]},${P[1]},${P[2]})`); gr.addColorStop(1, 'rgba(40,34,26,0.6)');
      x.fillStyle = gr; x.beginPath(); x.ellipse(cx + ox, cy + oy, r, r * (0.6 + R() * 0.4), R() * 3, 0, 6.3); x.fill(); } }
  if (WALL) { x.strokeStyle = 'rgba(40,32,22,0.5)'; x.lineWidth = 1; for (let i = 0; i < 70; i++) { let px = R() * N, py = R() * N; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 6; k++) { px += (R() - 0.5) * 14; py += 4 + R() * 8; x.lineTo(px, py); } x.stroke(); } }
  return c; }
function makeDitchTex(variant = 'normal') {
  const MUD = variant === 'mud', ROCK = variant === 'rock';
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const R = texRng(TEX_SEEDS.ditchTex ^ texStrSeed(variant)), rnd = texRange(R);
  const gr = document.createElement('canvas'); gr.width = gr.height = N; gr.getContext('2d').drawImage(TEX.grass || makeGroundTex('grass'), 0, 0, N, N);
  const G = gr.getContext('2d').getImageData(0, 0, N, N).data, img = x.createImageData(N, N), o = img.data;
  const n1 = noiseField(N, 6, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 809), n2 = noiseField(N, 24, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 907), n3 = noiseField(N, 80, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 1009), nl = noiseField(N, 18, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 1103), nt = noiseField(N, 14, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 1201), nf = noiseField(N, 90, (TEX_SEEDS.ditchNoise ^ texStrSeed(variant)) + 1301);
  const sm = (a, b, t) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
  const mix = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, k = (py * N + px) * 4, f = n2(px, py) * 0.5 + n3(px, py) * 0.5, gn = (R() - 0.5) * 14;
    const road = [168 + f * 12, 155 + f * 12, 140 + f * 11];                 // tierra compactada del camino
    const cut = MUD ? [104 + f * 16, 90 + f * 14, 72 + f * 12] : ROCK ? [128 + f * 26, 124 + f * 24, 116 + f * 22] : [150 + f * 22, 128 + f * 20, 100 + f * 18]; // pared: barro mojado / piedra / arcilla
    const wet = MUD ? [70 + f * 10, 60 + f * 9, 48 + f * 8] : [96 + f * 14, 80 + f * 12, 62 + f * 10]; // fondo húmedo
    // terrones: relieve con luz de arriba a la izquierda (derivada del ruido), en vez de manchas planas
    const hgt = nl(px, py) * 0.6 + nf(px, py) * 0.4, sh = Math.max(0.7, Math.min(1.18, 1 + (nl(px - 4, py - 4) - nl(px + 4, py + 4)) * 1.1 + (nf(px - 1, py - 1) - nf(px + 1, py + 1)) * 0.5));
    const clod = [(138 + hgt * 16) * sh, (124 + hgt * 14) * sh, (106 + hgt * 12) * sh]; // terrones: tierra removida, no tan clara
    const dryT = Math.max(0, Math.min(1, (nt(px * 2, py * 0.5) - 0.15) * 2.5)), g0 = [G[k], G[k + 1], G[k + 2]], grass = mix(g0, [146, 134, 90], dryT * 0.55);
    let col = road;
    col = mix(col, cut, sm(0.04, 0.1, u));
    col = mix(col, wet, sm(0.24, 0.3, u) * (1 - sm(0.38, 0.44, u)));
    col = mix(col, cut, sm(0.38, 0.44, u));
    col = mix(col, clod, sm(0.44, 0.5, u + n1(px, py) * 0.03));
    col = mix(col, grass, sm(0.6, 0.72, u + n1(px, py) * 0.06 + hgt * 0.04));
    // agua quieta en partes del fondo
    // agua quieta: en la cuneta de barro ocupa casi todo el fondo y refleja el cielo nublado (como en el video)
    const pud = MUD ? Math.max(0, 1 - Math.abs(u - 0.36) / 0.11) * Math.max(0, Math.min(1, (n1(px, py * 0.35) + 0.25) * 2.2)) : Math.max(0, 1 - Math.abs(u - 0.34) / 0.035) * Math.max(0, Math.min(1, (n1(px, py * 0.4) - 0.1) * 3));
    if (pud > 0) col = mix(col, MUD ? [150 + f * 10, 156 + f * 10, 160 + f * 10] : [70, 76, 78], pud * (MUD ? 0.8 : 0.55));
    o[k] = col[0] + gn; o[k + 1] = col[1] + gn; o[k + 2] = col[2] + gn; o[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  for (let i = 0; i < (MUD ? 80 : 260); i++) { const px = N * (0.44 + R() * 0.28), py = R() * N, r = rnd(1.2, 3.5), l = rnd(-20, 15); // piedritas en la loma de tierra (sutiles)
    const g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r); g.addColorStop(0, `rgb(${146 + l},${142 + l},${134 + l})`); g.addColorStop(1, `rgb(${112 + l},${106 + l},${96 + l})`); x.fillStyle = g; x.beginPath(); x.ellipse(px, py, r, r * rnd(0.6, 1), rnd(0, 3), 0, 6.3); x.fill(); }
  if (ROCK) for (let i = 0; i < 700; i++) { const px = N * (0.04 + R() * 0.56), py = R() * N, r = rnd(2, 9), l = rnd(-25, 25); // piedras en la pared de la zanja
    const g = x.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r); g.addColorStop(0, `rgb(${170 + l},${166 + l},${158 + l})`); g.addColorStop(1, `rgb(${92 + l},${88 + l},${82 + l})`); x.fillStyle = g; x.beginPath(); x.ellipse(px, py, r, r * rnd(0.6, 1), rnd(0, 3), 0, 6.3); x.fill(); }
  // briznas de pasto y pajas secas sobre el talud
  for (let i = 0; i < 9000; i++) { const px = N * (0.62 + R() * 0.38), py = R() * N, len = 4 + R() * 9, dry = R() < 0.3, l = rnd(-20, 20);
    x.strokeStyle = dry ? `rgba(${165 + l},${150 + l},${100 + l},0.7)` : `rgba(${70 + l},${100 + l},${40 + l * 0.5},0.6)`; x.lineWidth = 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + rnd(-3, 3), py - len); x.stroke();
    if (py - len < 0) { x.beginPath(); x.moveTo(px, py + N); x.lineTo(px, py + N - len); x.stroke(); } }
  return c;
}
// tierra arcillosa compactada (camino de Aguas Blancas): beige grisáceo, liso, grano fino, pocas piedritas y manchas de humedad
// tierra arcillosa: el mismo ripio (con sus piedras), más marrón y algo más húmedo; no es otro piso
function makeClayRoadTex() {
  const src = TEX.gravel, N = src.width, M = src.height, c = document.createElement('canvas'); c.width = N; c.height = M; const x = c.getContext('2d');
  x.drawImage(src, 0, 0); const img = x.getImageData(0, 0, N, M), o = img.data, wet = noiseField(Math.max(N, M), 3, TEX_SEEDS.clayNoise + 1409), fine = noiseField(Math.max(N, M), 24, TEX_SEEDS.clayNoise + 1511);
  for (let py = 0; py < M; py++) for (let px = 0; px < N; px++) {
    const k = (py * N + px) * 4, l = (o[k] + o[k + 1] + o[k + 2]) / 3, stone = Math.max(0, Math.min(1, (l - 120) / 60)); // lo claro son piedras: se oscurecen menos
    const w = 0.5 + 0.5 * Math.max(-1, Math.min(1, wet(px, py) * 1.4 + fine(px, py) * 0.4)), dk = 0.9 - 0.07 * w + 0.07 * stone;
    o[k] = o[k] * dk * 1.01; o[k + 1] = o[k + 1] * dk * 0.985; o[k + 2] = o[k + 2] * dk * 0.94; }
  x.putImageData(img, 0, 0); return c;
}
function soften(src, k) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d');
  x.filter = `contrast(${Math.round(k * 100)}%) saturate(${Math.round((0.8 + k * 0.2) * 100)}%) blur(0.6px)`; x.drawImage(src, 0, 0); return c;
}
function imgToCanvas(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); res(c); }; im.onerror = rej; im.src = src; });
}
// atlas de árboles: pino y arbusto dibujados, y grupos de lengas reales (fotos) según la época
function buildPhotoTreeAtlas() {
  const proc = makeTreeTex2(), S = 512, c = document.createElement('canvas'); c.width = S * 4; c.height = S;
  const x = c.getContext('2d'), P = proc.height;
  x.drawImage(proc, 0, 0, P, P, 0, 0, S, S); x.drawImage(proc, P * 2, 0, P, P, S * 2, 0, S, S);
  const winter = $('#season') && $('#season').value === 'winter', usePhoto = $('#photoTrees') && $('#photoTrees').checked;
  const a = usePhoto && PHOTO_CANVAS[winter ? 'tree_w1' : 'tree_sA'], b = usePhoto && PHOTO_CANVAS[winter ? 'tree_w2' : 'tree_sB'];
  if (a) x.drawImage(a, S, 0, S, S); else x.drawImage(proc, P, 0, P, P, S, 0, S, S);
  if (b) x.drawImage(b, S * 3, 0, S, S); else x.drawImage(proc, P * 3, 0, P, P, S * 3, 0, S, S);
  return c;
}
const photoReady = (async () => {
  try {
    if (!(await uiAssetsOk())) throw new Error('imágenes de assets_ui no disponibles');
    await Promise.all(Object.entries(PHOTO_TEX).map(async ([k, clave]) => { PHOTO_CANVAS[k] = await imgToCanvas(uiAssetData(clave)); }));
    for (const k of ['grass', 'forest', 'ditch', 'loose', 'mud', 'snow']) PHOTO_CANVAS[k] = soften(PHOTO_CANVAS[k], ['grass', 'forest', 'ditch'].includes(k) ? 0.62 : 0.8);
    for (const k of ['gravel', 'loose', 'wet', 'mud', 'forest', 'ditch']) { TEX[k] = PHOTO_CANVAS[k]; TEX_DEFAULT[k] = TEX[k]; }
    await applyGravelStyle();
    TEX.snow = TEX.powder = TEX_DEFAULT.snow = TEX_DEFAULT.powder = PHOTO_CANVAS.snow;
    if ($('#grassType').value === 'dry') { TEX.grass = TEX_DEFAULT.grass = PHOTO_CANVAS.grass; }
    TEX.tree = TEX_DEFAULT.tree = buildPhotoTreeAtlas();
    TEX.forest = TEX_DEFAULT.forest = tint(PHOTO_CANVAS.forest, 'rgb(70,96,48)', 0.55); // suelo de bosque con musgo (no rojizo)
    TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); TEX.ditchwall = TEX_DEFAULT.ditchwall = makeEarthTex('wall'); TEX.ditchbot = TEX_DEFAULT.ditchbot = makeEarthTex('bot'); TEX.ditchside = TEX_DEFAULT.ditchside = makeDitchTex(); TEX.ditchmud = TEX_DEFAULT.ditchmud = makeDitchTex('mud'); TEX.ditchrock = TEX_DEFAULT.ditchrock = makeDitchTex('rock'); TEX.clay = TEX_DEFAULT.clay = makeClayRoadTex();
    for (const k of OBJ_MATS) TEX[k] = TEX_DEFAULT[k] = objTex(k);
    // Tarea B (20261124): Biblioteca claude_v1 — cargar catálogo y aplicar las texturas
    // de Claude (cuneta/cordón/pasto/bosque/rocas y corteza/hojas) DIRECTO sobre TEX; el visor,
    // el KN5 y el paquete RBR las heredan. Fallback: si un PNG no carga, queda la procedural.
    if (window.BIBLIOTECA) BIBLIOTECA.cargarCatalogo().then(() => {
      if (!BIBLIOTECA.listo()) return;
      BIBLIOTECA.aplicarTexturasSuelo(TEX, TEX_DEFAULT).then(r => { const ok = Object.entries(r).filter(([, v]) => v).map(([k]) => k);
        log('Suelo claude_v1: ' + (ok.length ? ok.join(', ') : 'ninguna aplicada (faltan los PNG de docs/arboles/claude_v1)'), ok.length ? 'ok' : 'err'); })
        .catch(e => log('Suelo claude_v1: no se pudieron aplicar las texturas (' + (e && e.message || e) + '); quedan las procedurales.', 'err')); // SEG3-09
      BIBLIOTECA.aplicarTexturasVegetacion(TEX, TEX_DEFAULT).then(r => { const ok = Object.entries(r).filter(([, v]) => v).map(([k]) => k);
        if (ok.length) log('Vegetación claude_v1: ' + ok.join(', '), 'ok'); })
        .catch(e => log('Vegetación claude_v1: no se pudieron aplicar las texturas (' + (e && e.message || e) + '); quedan las procedurales.', 'err')); // SEG3-09
    }).catch(e => console.warn('Biblioteca claude_v1:', e.message || e));
    try { renderPhotoMatPanel(); } catch (e) { console.warn(e); }
    if (typeof refreshPreviewTextures === 'function' && S.result) refreshPreviewTextures();
  } catch (e) { uiAssetError(new Error('No se pudieron decodificar las imágenes de assets_ui: ' + (e && e.message ? e.message : e))); }
})();

// ---------- Referencias: capturas de Street View / Google Earth y fotos propias ----------
// Solo se usan para mirar, comparar con el 3D y calibrar colores: nunca se incluyen en la pista exportada.
const REFS = {
  cal: null, list: [],
  async load() { this.list = (await LOCAL.all('refs')).map(([k, v]) => v).sort((a, b) => a.added - b.added); return this.list; },
  // lectura automática de una foto tomada desde el camino: color del piso al sol y a la sombra, banquina, piedras sueltas
  async analyze(blob) {
    const a = await this.analyze0(await createImageBitmap(blob)); if (a.ok) return a;
    // fotos de celular que quedaron de costado: se prueba girarlas
    for (const ang of [90, -90]) { const b0 = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = b0.height; c.height = b0.width; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(ang * Math.PI / 180); x.drawImage(b0, -b0.width / 2, -b0.height / 2);
      const r = await this.analyze0(await createImageBitmap(c)); if (r.ok) { r.rotated = ang; return r; } }
    return a;
  },
  async analyze0(bmp) {
    const W = 480, H = Math.round(bmp.height * W / bmp.width), c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data;
    const px = (x0, y0, x1, y1, f) => { const out = []; for (let yy = Math.floor(y0 * H); yy < y1 * H; yy++) for (let xx = Math.floor(x0 * W); xx < x1 * W; xx++) { const k = (yy * W + xx) * 4, p = [d[k], d[k + 1], d[k + 2]]; if (!f || f(p)) out.push(p); } return out; };
    const L = p => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2], med = A => { if (!A.length) return null; return [0, 1, 2].map(c => { const v = A.map(p => p[c]).sort((a, b) => a - b); return Math.round(v[v.length >> 1]); }); };
    const band = px(0.25, 0.72, 0.75, 0.97), road = band.filter(p => Math.max(...p) - Math.min(...p) < 45 && L(p) > 50 && L(p) < 240);
    const water = band.filter(p => p[2] > p[0] + 25 && p[2] >= p[1] && L(p) > 110).length / band.length, roadShare = road.length / band.length;
    // rugosidad del piso: el ripio y la tierra tienen grano; el agua, la nieve o un barrial inundado son lisos
    let rough = 0, rn = 0; for (let yy = Math.floor(0.75 * H); yy < 0.97 * H; yy += 2) for (let xx = Math.floor(0.3 * W); xx < 0.7 * W - 1; xx += 2) { const k = (yy * W + xx) * 4; rough += Math.abs(L([d[k], d[k + 1], d[k + 2]]) - L([d[k + 4], d[k + 5], d[k + 6]])); rn++; }
    rough /= rn || 1;
    // a los costados, a media altura, tiene que haber algo que no sea camino (pasto, bosque, banquina)
    const sides = [...px(0, 0.55, 0.15, 0.7), ...px(0.85, 0.55, 1, 0.7)], sideOther = sides.filter(p => Math.max(...p) - Math.min(...p) >= 35 || L(p) < 60).length / (sides.length || 1);
    // tiene que verse un camino abajo al centro (no un lago, una montaña o una persona)
    const all = px(0, 0.35, 1, 1), snow = all.filter(p => L(p) > 200 && Math.max(...p) - Math.min(...p) < 20).length / all.length;
    const forest0 = px(0, 0.1, 1, 0.45, p => p[1] > p[0] + 4 && p[1] > p[2] + 4).length / (0.35 * W * H);
    const waterAll = all.filter(p => p[2] > p[0] + 25 && p[2] >= p[1] && L(p) > 90).length / all.length;
    // huella visual (dHash 8×8) para reconocer fotos repetidas
    const hc = document.createElement('canvas'); hc.width = 9; hc.height = 8; const hx = hc.getContext('2d', { willReadFrequently: true }); hx.drawImage(bmp, 0, 0, 9, 8); const hd = hx.getImageData(0, 0, 9, 8).data;
    let hash = ''; for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) { const k = (yy * 9 + xx) * 4; hash += (hd[k] + hd[k + 1] + hd[k + 2]) > (hd[k + 4] + hd[k + 5] + hd[k + 6]) ? '1' : '0'; }
    const env = { forest: Math.min(1, forest0), snow, water: waterAll };
    if (road.length < 200 || roadShare < 0.45 || water > 0.15 || rough < 10) return { ok: false, roadShare, water, rough, sideOther, env, hash, w: bmp.width, h: bmp.height };
    const ls = road.map(L).sort((a, b) => a - b), cut = ls[Math.floor(ls.length * 0.55)], sun = med(road.filter(p => L(p) >= cut)), shade = med(road.filter(p => L(p) < ls[Math.floor(ls.length * 0.3)]));
    const sunL = L(sun), stones = road.filter(p => L(p) > sunL + 40).length / road.length;
    const verge = med([...px(0, 0.5, 0.2, 0.72), ...px(0.8, 0.5, 1, 0.72)].filter(p => p[1] > p[0] + 4 && p[1] > p[2]));
    const dry = [...px(0, 0.5, 0.2, 0.72), ...px(0.8, 0.5, 1, 0.72)].filter(p => p[0] > p[2] + 30 && Math.abs(p[0] - p[1]) < 25 && L(p) > 110).length / (0.4 * 0.22 * W * H);
    const forest = px(0, 0.1, 1, 0.45, p => p[1] > p[0] + 4 && p[1] > p[2] + 4).length / (0.35 * W * H);
    // medidas para generar materiales: paleta (6 tonos de la parte al sol), grano, bordes con grava, humedad y brillo de agua
    const sunPx = road.filter(p => L(p) >= ls[Math.floor(ls.length * 0.35)]).sort((p, q) => L(p) - L(q)), pal = [];
    for (let k = 0; k < 6; k++) { const part = sunPx.slice(Math.floor(k * sunPx.length / 6), Math.floor((k + 1) * sunPx.length / 6)); if (part.length) pal.push([med(part), +(part.length / sunPx.length).toFixed(3)]); }
    const texAt = (x0, x1) => { let t = 0, c = 0; for (let yy = Math.floor(0.78 * H); yy < 0.96 * H; yy += 2) for (let xx = Math.floor(x0 * W); xx < x1 * W - 1; xx += 2) { const k = (yy * W + xx) * 4; t += Math.abs(L([d[k], d[k + 1], d[k + 2]]) - L([d[k + 4], d[k + 5], d[k + 6]])); c++; } return t / (c || 1); };
    const edge_ratio = +(((texAt(0.25, 0.33) + texAt(0.67, 0.75)) / 2) / Math.max(1, texAt(0.42, 0.58))).toFixed(3);
    const medL = ls[ls.length >> 1], wetPx0 = road.filter(p => L(p) < medL * 0.72 && (Math.max(...p) - Math.min(...p)) / Math.max(1, Math.max(...p)) < 0.28), wm = med(wetPx0) || [0, 0, 0];
    const wetPx = wm[2] > wm[0] + 3 ? [] : wetPx0, wet = wetPx.length / road.length; // lo oscuro y azulado es sombra, no humedad
    // piedras: puntitos más claros que su entorno en la franja de abajo (el ancho del camino ≈ 5 m)
    let pk = 0, pn = 0; for (let yy = Math.floor(0.8 * H); yy < 0.96 * H; yy++) for (let xx = Math.floor(0.3 * W) + 1; xx < 0.7 * W - 1; xx++) { const k = (yy * W + xx) * 4, c0 = L([d[k], d[k + 1], d[k + 2]]);
      let m = 0; for (const o of [-4, 4, -W * 4, W * 4]) m += L([d[k + o], d[k + o + 1], d[k + o + 2]]); if (c0 > m / 4 + 14 && c0 >= L([d[k - 4], d[k - 3], d[k - 2]]) && c0 >= L([d[k - W * 4], d[k - W * 4 + 1], d[k - W * 4 + 2]])) pk++; pn++; }
    const mpp = 5 / (0.4 * W * 1.6), densM = pk / Math.max(1, pn * mpp * mpp);
    const sheenPx = band.filter(p => L(p) > medL * 1.25 && p[2] >= p[0] - 4), sheen = sheenPx.length / band.length;
    const vg = [...px(0, 0.5, 0.2, 0.72), ...px(0.8, 0.5, 1, 0.72)], gp = vg.filter(p => p[1] > p[0] + 6), dp = vg.filter(p => p[0] > p[2] + 25 && !(p[1] > p[0] + 6));
    const mat = { pal, dens: Math.round(Math.min(260, densM)), edge_ratio, wet: +wet.toFixed(3), wet_col: wet > 0.06 ? med(wetPx) : null, sheen_col: sheen > 0.01 && wet > 0.06 ? med(sheenPx) : null,
      verge: vg.length ? { green: +(gp.length / vg.length).toFixed(3), dry: +(dp.length / vg.length).toFixed(3), col: med(vg), green_col: gp.length > 50 ? med(gp) : null, dry_col: dp.length > 50 ? med(dp) : null } : null };
    return { ok: true, env, hash, w: bmp.width, h: bmp.height, roadShare, rough, sideOther, road: sun, shade, verge, stones: Math.min(0.05, stones * 0.35), dry: Math.min(1, dry), forest: Math.min(1, forest), mat };
  },
  async add(file) {
    const blob = file, a = await this.analyze(blob), id = 'ref_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const rec = { id, name: file.name, blob, added: Date.now(), ll: null, note: '', use: true, user: true, a }; // las fotos que subís se usan solas para los materiales del camino
    PHOTOMAT.dirty = true;
    await LOCAL.put('refs', id, rec); return rec;
  },
  // color del piso en el km d: de las fotos del camino más cercanas a lo largo del recorrido; si no hay cerca, el promedio
  calAt(d) {
    if (!this.cal) return null; const P = this.cal.byKm; if (!P || !P.length) return this.cal;
    let wsum = 0, acc = [0, 0, 0], st = 0;
    for (const r of P) { const w = 1 / (1 + (Math.abs(r.km * 1000 - d) / 400) ** 2); wsum += w; for (let c = 0; c < 3; c++) acc[c] += r.road[c] * w; st += r.stones * w; }
    const near = Math.min(...P.map(r => Math.abs(r.km * 1000 - d)));
    if (near > 2500 || wsum < 1e-6) return this.cal;
    const loc = acc.map(v => Math.round(v / wsum * 0.94)), t = Math.min(1, 1500 / (near + 300)); // lejos de toda foto, vuelve al promedio
    return { ...this.cal, road: this.cal.road.map((v, c) => Math.round(v * (1 - t) + loc[c] * t)), stones: this.cal.stones * (1 - t) + st / wsum * t };
  },
  calibrate(on) {
    const A = this.list.filter(r => r.auto && r.use && r.role === 'camino' && r.a && r.a.ok && (!this.area || (r.ll && this.area(r.ll)))); // solo fotos verificadas del camino de este tramo
    if (!on || !A.length) { this.cal = null; return null; }
    const med = (f) => { const v = A.map(f).filter(Boolean); if (!v.length) return null; return [0, 1, 2].map(c => { const s = v.map(p => p[c]).sort((a, b) => a - b); return s[s.length >> 1]; }); };
    const num = f => { const v = A.map(f).sort((a, b) => a - b); return v[v.length >> 1]; };
    // el color medido en la foto está iluminado por el sol; la textura se ilumina en el juego: se baja un 6 %
    const road = med(r => r.a.road); this.cal = { n: A.length, road: road && road.map(v => Math.round(v * 0.94)), verge: med(r => r.a.verge), stones: num(r => r.a.stones), dry: num(r => r.a.dry), byKm: A.filter(r => r.km != null).map(r => ({ km: r.km, road: r.a.road, stones: r.a.stones })) };
    return this.cal;
  },
};
// (búsqueda automática de fotos de internet: eliminada. La app no descarga ni usa fotos.)
const PHOTOS = { report: null, layer: null, showOnMap() { } };
async function renderPhotoPanel() {
  const el = $('#photoPanel'); if (!el) return; const R = PHOTOS.report;
  if (!R) { el.innerHTML = '<div class="mut">Se ejecuta solo al generar un tramo.</div>'; return; }
  const srcs = Object.values(R.src).map(s => `${s.name}: ${s.err ? (s.err.includes('token') ? 'sin token (opcional)' : 'error — ' + s.err) : s.found + ' encontradas'}`).join(' · ');
  const by = r => R.sel.filter(q => q.role === r).length, why = {}; R.disc.forEach(d => why[d.why] = (why[d.why] || 0) + 1);
  el.innerHTML = `<div style="margin:4px 0">Ubicación: ${R.center.map(v => v.toFixed(4)).join(', ')} · tramo de ${(R.total / 1000).toFixed(1)} km</div>
    <div class="mut" style="margin:4px 0">Fuentes: ${srcs}</div>
    <div style="margin:4px 0"><b>${R.found}</b> fotos cerca · <b>${R.sel.length}</b> seleccionadas (${by('camino')} muestran el camino, ${by('entorno')} el entorno, ${by('regional')} el ambiente regional) · <b>${R.disc.length}</b> descartadas</div>
    <div style="margin:4px 0">Tramo respaldado por fotos del camino: <b>${Math.round(R.coverage * 100)}%</b>. El resto usa satélite, biblioteca de materiales y generación procedural.</div>
    ${R.disc.length ? `<details><summary class="mut">Por qué se descartaron</summary><div class="mut">${Object.entries(why).map(([w, n]) => `${n} × ${w}`).join('<br>')}</div></details>` : ''}
    <div>${R.sel.map(r => `<div style="display:flex;gap:8px;align-items:center;margin:6px 0;opacity:${r.use ? 1 : 0.5}"><img data-pthumb="${r.id}" style="width:96px;height:56px;object-fit:cover;border-radius:4px">
      <div style="font-size:12px;flex:1;min-width:0"><div><b>km ${r.km}</b> · a ${r.dist} m · ${r.role === 'camino' ? 'muestra el camino' : r.role === 'entorno' ? 'entorno' : 'regional'} · confianza ${r.conf}</div>
      <div class="mut">${escHtml(r.name)} · ${escHtml(r.date || 'sin fecha')} · ${escHtml(r.license)}${r.oriented === true ? ' · mira al camino' : r.oriented == null ? ' · sin orientación' : ''}</div>
      <div>${urlSegura(r.url) ? `<a href="${escHtml(urlSegura(r.url))}" target="_blank" rel="noopener">abrir</a>` : ''} <button class="b" data-pgo="${r.id}">Comparar con el 3D</button> <button class="b" data-puse="${r.id}">${r.use ? 'Usar ✓' : 'No usar'}</button> ${r.role === 'camino' ? `<button class="b" data-prole="${r.id}" title="Corregir: no muestra este camino">No es el camino</button>` : ''}</div></div></div>`).join('')}</div>`;
  for (const r of R.sel) { const im = el.querySelector(`[data-pthumb="${r.id}"]`); if (im) im.src = URL.createObjectURL(r.blob); }
  const upd = async (id, f) => { const r = R.sel.find(q => q.id === id); f(r); r.manual = true; await LOCAL.put('refs', r.id, r); await REFS.load(); REFS.calibrate(true); renderPhotoPanel(); PHOTOS.showOnMap(); log('Corrección guardada. Volvé a generar para aplicarla al 3D.', 'ok'); };
  el.querySelectorAll('[data-puse]').forEach(b => b.onclick = () => upd(b.dataset.puse, r => r.use = !r.use));
  el.querySelectorAll('[data-prole]').forEach(b => b.onclick = () => upd(b.dataset.prole, r => r.role = 'entorno'));
  el.querySelectorAll('[data-pgo]').forEach(b => b.onclick = () => { const r = R.sel.find(q => q.id === b.dataset.pgo), Rr = S.result; if (!Rr || !Rr.res) return;
    const k = $('#navKm'); if (k) { k.value = Math.round(r.km * 1000 / Rr.res.total * 1000); k.dispatchEvent(new Event('input', { bubbles: true })); }
    let cmp = $('#cmpPhoto'); if (!cmp) { cmp = document.createElement('div'); cmp.id = 'cmpPhoto'; cmp.style.cssText = 'position:absolute;left:10px;top:60px;z-index:6;width:min(42%,520px);background:#0b1220e6;padding:6px;border-radius:8px;color:#e8eef7;font:12px system-ui'; $('#viewer3d').appendChild(cmp); }
    cmp.innerHTML = `<img src="${URL.createObjectURL(r.blob)}" style="width:100%;border-radius:4px"><div style="display:flex;justify-content:space-between;margin-top:4px"><span>Foto real · km ${r.km} · a ${r.dist} m del eje</span><button class="b" id="cmpClose">Cerrar</button></div>`;
    $('#cmpClose').onclick = () => cmp.remove(); });
}
const sw = c => c ? `<span style="display:inline-block;width:14px;height:14px;border-radius:3px;vertical-align:-2px;background:rgb(${c.join(',')});border:1px solid #0006"></span>` : '—';
async function renderRefs() {
  const el = $('#refList'); if (!el) return; await REFS.load(); const mine = REFS.list.filter(r => !r.auto);
  if (!mine.length) { el.innerHTML = '<div class="mut" style="margin:4px 0">Subí fotos del camino (tuyas, de Street View o de Google Earth): la app detecta sola el color del piso, las piedras, la humedad y los bordes, y arma los materiales.</div>'; return; }
  const tag = r => r.a && r.a.ok ? [r.a.mat && r.a.mat.dens > 150 ? 'mucha piedra' : 'ripio', r.a.mat && r.a.mat.wet > 0.04 ? 'húmedo' : 'seco'].join(' · ') : 'no se ve el camino';
  el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0">${mine.map(r => refThumbHtml(r, tag(r))).join('')}</div>
    <div class="mut">${mine.filter(r => r.a && r.a.ok).length} de ${mine.length} fotos muestran el camino y se usan para los materiales.</div>`;
  for (const r of mine) { const im = el.querySelector(`[data-thumb="${r.id}"]`); if (im) im.src = URL.createObjectURL(r.blob); }
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await LOCAL.del('refs', b.dataset.del); PHOTOMAT.dirty = true; renderRefs(); });
}
// SEG3-03: el nombre de la foto viene del archivo (en macOS/Linux puede traer comillas o «<»): siempre escapado.
function refThumbHtml(r, tag) {
  const id = escHtml(r.id);
  return `<div style="position:relative;width:88px" title="${escHtml(r.name)}"><img data-thumb="${id}" style="width:88px;height:56px;object-fit:cover;border-radius:4px;opacity:${r.a && r.a.ok ? 1 : 0.4}"><div class="mut" style="font-size:10px;line-height:1.2">${escHtml(tag)}</div><button class="b" data-del="${id}" title="Quitar" style="position:absolute;top:2px;right:2px;padding:0 5px">×</button></div>`;
}
// SEG3-02: ítem del «Pack de texturas»; el nombre es el del archivo elegido (persistido en IndexedDB 'pack'): escapado.
function packItemHtml(it, k, roles) {
  const nom = escHtml(it.name);
  return `<div class="ctex" style="display:flex;gap:6px;align-items:center;margin:3px 0"><canvas data-th="${k}" width="40" height="40" style="width:40px;height:40px;border-radius:3px"></canvas><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${nom}">${nom}${it.pre ? ' <span class="mut">(preset)</span>' : ''}<br><span class="mut">${it.cv.width}×${it.cv.height}</span></span><select data-role="${k}">${roles.map(([r, t]) => `<option value="${r}"${r === it.role ? ' selected' : ''}>${t}</option>`).join('')}</select><button class="b" data-del="${k}">×</button></div>`;
}
if ($('#refFile')) $('#refFile').onchange = async ev => { for (const f of ev.target.files) { try { const r = await REFS.add(f); log(`Referencia "${f.name}": ${r.a.ok ? 'camino reconocido, colores medidos.' : 'no se reconoció el camino (sirve igual para comparar).'}`, r.a.ok ? 'ok' : ''); } catch (e) { log('No se pudo leer ' + f.name, 'err'); } } ev.target.value = ''; renderRefs(); };
if ($('#refCal')) $('#refCal').onchange = () => renderRefs();
renderRefs();

// ---------- Biblioteca de materiales libres (CC0), guardada en la compu y reutilizada en todos los proyectos ----------
// Cada material guarda su textura, su mapa de normales, la escala real (m) que cubre la foto, la licencia y de dónde vino.
const MATLIB = {
  CATALOG: [
    // superficies de caminos
    { key: 'tierra_compactada', name: 'Tierra compactada', cat: 'camino', ph: 'forest_ground_06' },
    { key: 'tierra_seca', name: 'Tierra seca', cat: 'camino', ph: 'dry_mud_field_001' },
    { key: 'tierra_humeda', name: 'Tierra húmeda', cat: 'camino', ph: 'brown_mud' },
    { key: 'ripio_fino', name: 'Ripio fino', cat: 'camino', ph: 'gravel_ground_01', tex: 'gravel' },
    { key: 'ripio_grueso', name: 'Ripio grueso', cat: 'camino', ph: 'gravel_floor' },
    { key: 'grava_suelta', name: 'Grava suelta', cat: 'camino', ph: 'rocky_gravel', tex: 'loose' },
    { key: 'ripio_gastado', name: 'Ripio gastado', cat: 'camino', ph: 'gravel_road' },
    { key: 'piedras', name: 'Piedras', cat: 'camino', ph: 'river_small_rocks' },
    { key: 'barro', name: 'Barro', cat: 'camino', ph: 'brown_mud_02', tex: 'mud' },
    { key: 'arena', name: 'Arena con piedras', cat: 'camino', ph: 'coast_sand_03', tex: 'sand' },
    { key: 'asfalto', name: 'Asfalto', cat: 'camino', ph: 'asphalt_02', tex: 'asphalt' },
    // entorno
    { key: 'pasto', name: 'Pasto con tierra', cat: 'entorno', ph: 'grass_ground', tex: 'grass' },
    { key: 'vegetacion_banquina', name: 'Vegetación de banquina', cat: 'entorno', ph: 'forrest_ground_01' },
    { key: 'tierra_natural', name: 'Tierra natural', cat: 'entorno', ph: 'dirt_floor' },
    { key: 'suelo_bosque', name: 'Suelo de bosque (musgo y ramas)', cat: 'entorno', ph: 'forest_leaves_02', tex: 'forest' },
    { key: 'hojarasca', name: 'Hojarasca', cat: 'entorno', ph: 'forest_leaves_04' },
    { key: 'rocas', name: 'Roca con musgo', cat: 'entorno', ph: 'mossy_rock', tex: 'rock' },
    { key: 'turba', name: 'Turba y musgo', cat: 'entorno', ph: 'brown_mud_leaves_01', tex: 'wetland' },
    { key: 'nieve', name: 'Nieve', cat: 'entorno', ph: 'snow_02', tex: 'snow' },
  ],
  used: [], active: false, cache: new Map(),
  async list() { return (await LOCAL.all('mats')).map(([k, v]) => v); },
  async download(progress) {
    let done = 0, bytes = 0;
    for (const c of this.CATALOG) {
      if (await LOCAL.get('mats', c.key)) { done++; continue; }
      try {
        const [files, info] = await Promise.all([fetchT(`https://api.polyhaven.com/files/${c.ph}`, { leer: r => r.json() }), fetchT(`https://api.polyhaven.com/info/${c.ph}`, { leer: r => r.json() })]);
        const url = (m) => files[m] && files[m]['1k'] && files[m]['1k'].jpg && files[m]['1k'].jpg.url;
        const diff = await fetchT(url('Diffuse'), { ms: FETCH_MS.elevacion, leer: r => r.blob() }), nor = url('nor_gl') ? await fetchT(url('nor_gl'), { ms: FETCH_MS.elevacion, leer: r => r.blob() }) : null;
        bytes += diff.size + (nor ? nor.size : 0);
        await LOCAL.put('mats', c.key, { key: c.key, name: c.name, cat: c.cat, tex: c.tex || null, source: 'Poly Haven', license: 'CC0', url: `https://polyhaven.com/a/${c.ph}`, authors: Object.keys(info.authors || {}).join(', '), sizeM: info.dimensions ? info.dimensions[0] / 1000 : 2, diff, nor, date: new Date().toISOString().slice(0, 10) });
      } catch (e) { console.warn('material', c.key, e); }
      done++; progress && progress(done / this.CATALOG.length, bytes);
    }
    return bytes;
  },
  // textura de 5 m × 5 m (la escala de la pista): la foto se repite las veces que corresponde a su tamaño real
  async canvasOf(rec, meters = 5) {
    const k = rec.key + '@' + meters; if (this.cache.has(k)) return this.cache.get(k);
    const img = await createImageBitmap(rec.diff), rep = Math.max(1, Math.round(meters / rec.sizeM)), N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
    for (let i = 0; i < rep; i++) for (let j = 0; j < rep; j++) x.drawImage(img, i * N / rep, j * N / rep, N / rep, N / rep);
    c.__scaleErr = Math.abs(meters / rep - rec.sizeM) / rec.sizeM; this.cache.set(k, c); return c;
  },
  async apply() {
    const mode = 'app', recs = [], byTex = {}; // sin bibliotecas descargadas: solo materiales internos
    for (const r of recs) if (r.tex) byTex[r.tex] = r;
    this.active = mode === 'lib' || (mode === 'auto' && Object.keys(byTex).length >= 6);
    this.used = [];
    if (!this.active) { if (this.orig) { for (const t in this.orig) TEX[t] = TEX_DEFAULT[t] = this.orig[t]; this.orig = null; TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); TEX.ditchside = TEX_DEFAULT.ditchside = makeDitchTex(); TEX.clay = TEX_DEFAULT.clay = makeClayRoadTex(); } return false; }
    if (!this.orig) { this.orig = {}; for (const t of ['gravel', 'clay', 'loose', 'mud', 'grass', 'forest', 'snow', 'powder', 'sand', 'rock', 'wetland', 'asphalt']) this.orig[t] = TEX[t]; }
    for (const t in byTex) { const c = await this.canvasOf(byTex[t]); TEX[t] = TEX_DEFAULT[t] = c; this.used.push(byTex[t]); }
    if (byTex.snow) TEX.powder = TEX_DEFAULT.powder = TEX.snow;
    TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); TEX.ditchside = TEX_DEFAULT.ditchside = makeDitchTex(); TEX.clay = TEX_DEFAULT.clay = makeClayRoadTex();
    return true;
  },
  async exportZip() {
    const zip = new JSZip(), recs = await this.list(), man = [];
    for (const r of recs) { zip.file(`${r.key}_diff.jpg`, r.diff); if (r.nor) zip.file(`${r.key}_nor.jpg`, r.nor); const { diff, nor, ...meta } = r; man.push(meta); }
    zip.file('biblioteca.json', JSON.stringify({ version: 1, materiales: man }, null, 1));
    return zip.generateAsync({ type: 'blob' });
  },
  async importZip(file) {
    const zip = await JSZip.loadAsync(file), bj = zip.file('biblioteca.json'); if (!bj) throw new Error('el ZIP no trae biblioteca.json');
    const man = JSON.parse(await bj.async('string')); let n = 0;
    for (const m of matlibSanearManifiesto(man)) { const d = zip.file(`${m.key}_diff.jpg`); if (!d) continue; const nf = zip.file(`${m.key}_nor.jpg`);
      await LOCAL.put('mats', m.key, { ...m, diff: await d.async('blob'), nor: nf ? await nf.async('blob') : null }); n++; }
    this.cache.clear(); return n;
  },
};
async function renderLibInfo() {
  const el = $('#libInfo'); if (!el) return; const recs = await MATLIB.list();
  if (!recs.length) { el.innerHTML = 'Todavía no hay materiales guardados. "Descargar biblioteca básica" baja una sola vez unos 20 materiales libres (Poly Haven, licencia CC0: uso libre, también comercial) y quedan guardados en esta compu para todos los proyectos.'; return; }
  const mb = recs.reduce((a, r) => a + r.diff.size + (r.nor ? r.nor.size : 0), 0) / 1e6;
  el.innerHTML = `<div style="margin:4px 0">${recs.length} materiales guardados (${mb.toFixed(0)} MB). ${MATLIB.active ? '<b>En uso en la pista.</b>' : 'No están en uso (elegí "Biblioteca libre" o "Automático").'}</div>` +
    ['camino', 'entorno'].map(cat => `<div style="margin:4px 0"><b>${cat === 'camino' ? 'Caminos' : 'Entorno'}:</b> ` + libInfoLista(recs, cat) + '</div>').join('');
}
// SEG3-01: un ZIP de biblioteca importado se guarda en IndexedDB y se dibuja en el panel cada vez: nada de lo que trae
// se mete crudo en el HTML. Solo enlaces http(s) (fuera javascript:, data:, etc.) y texto escapado. Lógica pura:
// tests/seg3_escape_timeout.test.js. Los registros viejos (guardados antes de este arreglo) también pasan por acá al dibujar.
function urlSegura(u) {
  if (typeof u !== 'string' || !u) return '';
  try { const x = new URL(u.trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
}
function matlibSanearManifiesto(man) {
  const lista = man && Array.isArray(man.materiales) ? man.materiales : [], out = [], txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  for (const m of lista) {
    if (!m || typeof m !== 'object' || typeof m.key !== 'string' || !/^[\w-]{1,64}$/.test(m.key)) continue;
    const sizeM = +m.sizeM, cat = m.cat === 'camino' || m.cat === 'entorno' ? m.cat : 'entorno';
    out.push({ key: m.key, name: txt(m.name, 120) || m.key, cat, tex: typeof m.tex === 'string' && /^[\w-]{1,32}$/.test(m.tex) ? m.tex : null,
      source: txt(m.source, 120), license: txt(m.license, 60), url: urlSegura(m.url), authors: txt(m.authors, 200),
      sizeM: isFinite(sizeM) && sizeM > 0 && sizeM < 1000 ? sizeM : 2, date: txt(m.date, 10) });
  }
  return out;
}
function libInfoLista(recs, cat) {
  return recs.filter(r => r && r.cat === cat).map(r => {
    const sz = +r.sizeM, nom = escHtml(r.name || r.key || ''), u = urlSegura(r.url);
    const a = u ? `<a href="${escHtml(u)}" target="_blank" rel="noopener">${nom}</a>` : nom;
    return `${a} (${isFinite(sz) ? sz.toFixed(1) : '?'} m, ${escHtml(r.license || '')})`;
  }).join(' · ');
}
// texturas automáticas según la zona: bosque (Aguas Blancas) o estepa (norte, Río Grande), y pasto teñido con el color real del suelo
async function applyAutoBiome(SV) {
  const EP = rgSteppePalette(PHYS), steppe = SV.cover < 0.15;
  // las fotos del lugar mandan sobre el satélite; si no hay, la medida de photo_metrics.csv en la config
  const GROUND = (REFS.cal && REFS.cal.verge) || SV.ground || (EP && EP.rgb_medido);
  if (MATLIB.active) { // con la biblioteca libre: solo se tiñe el pasto con el color real del suelo
    if (GROUND && TEX.grass) {
      const [r, gg, b] = GROUND.map(v => Math.round(Math.min(255, v * 0.95)));
      let g = tint(TEX_DEFAULT.grass, `rgb(${r},${gg},${b})`, 0.25);
      if (steppe) g = rgApplySteppePalette(g, GROUND, EP);
      TEX.grass = g; TEX.verge = makeVergeTex(); TEX.ditchside = makeDitchTex();
    }
    if (PV.mats) { for (const k in PV.mats) pvDispose(PV.mats[k]); PV.mats = {}; }
    log('Materiales: biblioteca libre (Poly Haven, CC0), con el pasto teñido del color real del suelo.'); return;
  }
  const gAuto = $('#gravelStyle').value === 'auto', pAuto = $('#grassType').value === 'auto';
  if (!gAuto && !pAuto) return;
  const free = k => TEX[k] === TEX_DEFAULT[k];
  if (gAuto && free('gravel')) TEX.gravel = TEX_DEFAULT.gravel = (steppe ? PHOTO_CANVAS.steppe : PHOTO_CANVAS.gravel) || TEX.gravel;
  if (pAuto && free('grass')) {
    let g = steppe && PHOTO_CANVAS.grass ? PHOTO_CANVAS.grass : makeGroundTex('grass');
    if (GROUND) { const [r, gg, b] = GROUND.map(v => Math.round(Math.min(255, v * 0.95))); g = tint(g, `rgb(${r},${gg},${b})`, steppe ? 0.35 : 0.25); }
    if (steppe) g = rgApplySteppePalette(g, GROUND, EP);
    TEX.grass = TEX_DEFAULT.grass = g; TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); TEX.ditchside = TEX_DEFAULT.ditchside = makeDitchTex();
  }
  if (PV.mats) { for (const k in PV.mats) pvDispose(PV.mats[k]); PV.mats = {}; }
  log(`Zona detectada: ${steppe ? 'estepa (llano, pocos árboles) → ripio gris de estepa y pasto seco' : 'bosque → ripio marrón de bosque y pasto verde'}, con el color del suelo tomado del satélite.`);
}
async function applyGravelStyle() {
  const st = $('#gravelStyle').value;
  if (st === 'ab') { if (!PHOTO_CANVAS.ab) { if (!(await uiAssetsOk())) return; PHOTO_CANVAS.ab = await imgToCanvas(RIPIO_AB()); } TEX.gravel = PHOTO_CANVAS.ab; }
  else TEX.gravel = PHOTO_CANVAS[st === 'steppe' ? 'steppe' : 'gravel'] || TEX.gravel;
  TEX_DEFAULT.gravel = TEX.gravel;
}
$('#photoTrees').onchange = () => { TEX.tree = buildPhotoTreeAtlas(); TEX_DEFAULT.tree = TEX.tree; refreshPreviewTextures(); };
$('#gravelStyle').onchange = async () => { await applyGravelStyle(); refreshPreviewTextures(); };
$('#season').onchange = () => { TEX.tree = buildPhotoTreeAtlas(); if ($('#season').value === 'autumn') TEX.tree = autumnTint(TEX.tree); else if ($('#season').value === 'spring') TEX.tree = springTint(TEX.tree); TEX_DEFAULT.tree = TEX.tree; refreshPreviewTextures(); };
$('#grassType').onchange = () => {
  const SV = (typeof B !== 'undefined' && B && B.satVeg) || null, EP = rgSteppePalette(PHYS);
  const steppe = !SV || SV.cover < 0.15;
  const GROUND = (REFS.cal && REFS.cal.verge) || (SV && SV.ground) || (EP && EP.rgb_medido);
  let g = $('#grassType').value === 'dry' && PHOTO_CANVAS.grass ? PHOTO_CANVAS.grass : makeGroundTex('grass');
  if (steppe) g = rgApplySteppePalette(g, GROUND, EP);
  TEX.grass = TEX_DEFAULT.grass = g; TEX.verge = TEX_DEFAULT.verge = makeVergeTex(); TEX.ditchside = TEX_DEFAULT.ditchside = makeDitchTex(); refreshPreviewTextures();
};

// ---------- Texturas propias (fotos) ----------
const CUSTOM_SLOTS = [
  ['gravel', 'Camino de ripio'], ['loose', 'Ripio suelto'], ['asphalt', 'Asfalto'], ['grass', 'Pasto / banquina'], ['forest', 'Suelo del bosque'],
  ['tree:1', 'Árbol de hoja (PNG transparente)'], ['tree:3', 'Árbol de hoja 2 (PNG transparente)'], ['tree:0', 'Pino (PNG transparente)'], ['tree:2', 'Arbusto (PNG transparente)'], ['bark', 'Corteza'],
];
function applyCustomTexture(slot, imgEl) {
  if (slot.startsWith('tree:')) {
    const k = +slot.split(':')[1], S = TEX.tree.width / 4, x = TEX.tree.getContext('2d');
    x.clearRect(k * S, 0, S, S);
    const sc = Math.min(S / imgEl.width, S / imgEl.height), w = imgEl.width * sc, h = imgEl.height * sc;
    x.drawImage(imgEl, k * S + (S - w) / 2, S - h, w, h);
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    const s = Math.min(imgEl.width, imgEl.height); x.drawImage(imgEl, (imgEl.width - s) / 2, (imgEl.height - s) / 2, s, s, 0, 0, 512, 512);
    TEX[slot] = c;
  }
  refreshPreviewTextures();
}
function refreshPreviewTextures() {
  if (PV.mats) { for (const k in PV.mats) pvDispose(PV.mats[k]); PV.mats = {}; }
  if (S.result) showPreview(S.result, true);
}
(function buildCustomUI() {
  const host = $('#customTex'); if (!host) return;
  host.innerHTML = CUSTOM_SLOTS.map(([k, n]) => `<label class="ctex"><span>${n}</span><input type="file" accept="image/*" data-slot="${k}"><b class="mut" data-ok="${k}"></b></label>`).join('') +
    '<button class="b" id="abTex" style="margin-top:6px">Usar ripio real de Aguas Blancas (foto)</button> <button class="b" id="resetTex" style="margin-top:6px">Volver a las texturas de fábrica</button>';
  host.querySelectorAll('input[type=file]').forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
    applyCustomTexture(inp.dataset.slot, img); host.querySelector(`[data-ok="${inp.dataset.slot}"]`).textContent = '✓ ' + f.name;
  });
  $('#abTex').onclick = async () => {
    if (!(await uiAssetsOk())) return; const img = new Image(); img.src = RIPIO_AB(); await img.decode();
    for (const slot of ['gravel', 'loose']) applyCustomTexture(slot, img);
    host.querySelector('[data-ok="gravel"]').textContent = '✓ Ripio Aguas Blancas'; host.querySelector('[data-ok="loose"]').textContent = '✓ Ripio Aguas Blancas';
  };
  $('#resetTex').onclick = () => {
    for (const k in TEX_DEFAULT) TEX[k] = TEX_DEFAULT[k];
    TEX.tree = buildPhotoTreeAtlas(); host.querySelectorAll('[data-ok]').forEach(b => b.textContent = ''); refreshPreviewTextures();
  };
})();

// ---------- Lectura de texturas .dds (DXT1/DXT3/DXT5/sin comprimir), para usar texturas de otros tramos ----------
function ddsToCanvas(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x20534444) throw new Error('no es DDS');
  const H = dv.getUint32(12, true), W = dv.getUint32(16, true), pfFlags = dv.getUint32(80, true);
  let four = String.fromCharCode(dv.getUint8(84), dv.getUint8(85), dv.getUint8(86), dv.getUint8(87)), off = 128;
  if (four === 'DX10') { const fmt = dv.getUint32(128, true); off = 148; four = [70, 71, 72].includes(fmt) ? 'DXT1' : [73, 74, 75].includes(fmt) ? 'DXT3' : [76, 77, 78].includes(fmt) ? 'DXT5' : fmt === 87 || fmt === 91 ? 'BGRA' : fmt === 28 || fmt === 29 ? 'RGBA' : '?'; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), img = x.createImageData(W, H), o = img.data, b = new Uint8Array(buf, off);
  const c565 = v => [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31];
  if (four === 'DXT1' || four === 'DXT3' || four === 'DXT5') {
    const bs = four === 'DXT1' ? 8 : 16, bw = Math.max(1, (W + 3) >> 2), bh = Math.max(1, (H + 3) >> 2), pal = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], al = new Uint8Array(16);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const p = (by * bw + bx) * bs, q = p + bs - 8;
      if (four === 'DXT3') for (let k = 0; k < 16; k++) al[k] = ((b[p + (k >> 1)] >> ((k & 1) * 4)) & 15) * 17;
      else if (four === 'DXT5') { const a0 = b[p], a1 = b[p + 1], A = [a0, a1]; for (let k = 2; k < 8; k++) A.push(a0 > a1 ? ((8 - k) * a0 + (k - 1) * a1) / 7 : k < 6 ? ((6 - k) * a0 + (k - 1) * a1) / 5 : k === 6 ? 0 : 255);
        let bits = 0, nb = 0, src = p + 2; for (let k = 0; k < 16; k++) { if (nb < 3) { bits |= b[src++] << nb; nb += 8; } al[k] = A[bits & 7]; bits >>= 3; nb -= 3; } }
      const v0 = b[q] | (b[q + 1] << 8), v1 = b[q + 2] | (b[q + 3] << 8), A0 = c565(v0), A1 = c565(v1);
      pal[0] = [...A0, 255]; pal[1] = [...A1, 255];
      if (v0 > v1 || four !== 'DXT1') { pal[2] = [0, 1, 2].map(c => (2 * A0[c] + A1[c]) / 3).concat(255); pal[3] = [0, 1, 2].map(c => (A0[c] + 2 * A1[c]) / 3).concat(255); }
      else { pal[2] = [0, 1, 2].map(c => (A0[c] + A1[c]) / 2).concat(255); pal[3] = [0, 0, 0, 0]; }
      for (let k = 0; k < 16; k++) { const X = bx * 4 + (k & 3), Y = by * 4 + (k >> 2); if (X >= W || Y >= H) continue;
        const c = pal[(b[q + 4 + (k >> 2)] >> ((k & 3) * 2)) & 3], t = (Y * W + X) * 4; o[t] = c[0]; o[t + 1] = c[1]; o[t + 2] = c[2]; o[t + 3] = four === 'DXT1' ? c[3] : al[k]; }
    }
  } else if (four === 'BGRA' || four === 'RGBA' || (pfFlags & 0x40)) {
    const bits = four === '?' || four.charCodeAt(0) === 0 ? dv.getUint32(88, true) : 32, bpp = bits >> 3, rm = dv.getUint32(92, true) || 0xff0000, am = dv.getUint32(104, true);
    const sh = m => { let s = 0; if (!m) return -1; while (!((m >> s) & 1)) s++; return s; }, rs = sh(rm), gs = sh(dv.getUint32(96, true) || 0xff00), bsh = sh(dv.getUint32(100, true) || 0xff), as = sh(am);
    for (let i = 0; i < W * H; i++) { let v = 0; for (let k = 0; k < bpp; k++) v |= b[i * bpp + k] << (8 * k); v >>>= 0;
      if (four === 'RGBA') { o[i * 4] = b[i * 4]; o[i * 4 + 1] = b[i * 4 + 1]; o[i * 4 + 2] = b[i * 4 + 2]; o[i * 4 + 3] = b[i * 4 + 3]; continue; }
      o[i * 4] = (v >>> rs) & 255; o[i * 4 + 1] = (v >>> gs) & 255; o[i * 4 + 2] = (v >>> bsh) & 255; o[i * 4 + 3] = as < 0 ? 255 : (v >>> as) & 255; }
  } else throw new Error('formato DDS no soportado: ' + four);
  // el alfa de las texturas de suelo es brillo/especular, no transparencia: se guarda aparte y el canvas queda opaco (si no, el navegador premultiplica y destruye el color)
  const al = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) { al[i] = o[i * 4 + 3]; o[i * 4 + 3] = 255; } cv.__alpha = al;
  x.putImageData(img, 0, 0); return cv;
}
// Fase 2: los PNG del preset pueden tener transparencia real (p. ej. rg_stones_east.png). Se conserva con la misma
// convención de los DDS: cv.__alpha = alfa crudo y el canvas queda opaco (si no, el navegador premultiplica el color).
// Devuelve null cuando el PNG es totalmente opaco, para no cambiar el comportamiento de las demás texturas.
function takeAlpha(data, w, h) {
  const n = w * h, al = new Uint8Array(n); let has = false;
  for (let i = 0; i < n; i++) { const a = data[i * 4 + 3]; if (a !== 255) has = true; al[i] = a; data[i * 4 + 3] = 255; }
  return has ? al : null;
}
async function fileToCanvas(blob, name) {
  if (/\.dds$/i.test(name)) return ddsToCanvas(await blob.arrayBuffer());
  let bmp; try { bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none' }); } catch (e) { bmp = await createImageBitmap(blob); }
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const im = x.getImageData(0, 0, c.width, c.height), al = takeAlpha(im.data, c.width, c.height);
  if (al) { x.putImageData(im, 0, 0); c.__alpha = al; }
  return c;
}
const scaleCanvas = (cv, W, H = W) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, W, H); return c; };

// ---------- Detalle fino (de cerca): una textura chica que se repite cada ~1 m encima del color del camino/pasto ----------
// En Assetto Corsa va con el shader ksMultilayer_fresnel_nm (el que usan los tramos de Kunos): color base × detalle.
// Por defecto se usan detalles generados acá (propios); si cargás un pack local, se usan los del pack (solo en tu compu).
function makeDetailTex(kind) {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), R = rngOf(kind === 'grass' ? 71 : kind === 'dirt' ? 53 : kind === 'loose' ? 61 : kind === 'mud' ? 43 : 37);
  const wrap = (f, px, py, r) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { if (px + dx < -r || px + dx > N + r || py + dy < -r || py + dy > N + r) continue; f(px + dx, py + dy); } };
  x.fillStyle = kind === 'grass' ? 'rgb(112,118,96)' : 'rgb(124,120,114)'; x.fillRect(0, 0, N, N);
  for (let k = 0; k < 160; k++) { const px = R() * N, py = R() * N, r = 30 + R() * 140, v = 90 + R() * 80; wrap((X, Y) => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `rgba(${v},${v * 0.97},${v * 0.92},0.35)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }, px, py, r); }
  if (kind === 'grass') {
    x.lineCap = 'round';
    for (let k = 0; k < 42000; k++) { const px = R() * N, py = R() * N, L = 8 + R() * 34, a = R() * Math.PI * 2, bend = (R() - 0.5) * 0.8, v = 50 + R() * 170, dry = R() < 0.3;
      x.strokeStyle = dry ? `rgba(${v * 1.1},${v * 1.02},${v * 0.8},0.85)` : `rgba(${v * 0.85},${v},${v * 0.7},0.8)`; x.lineWidth = 0.8 + R() * 1.6;
      wrap((X, Y) => { x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * L * 0.5, Y + Math.sin(a) * L * 0.5, X + Math.cos(a + bend) * L, Y + Math.sin(a + bend) * L); x.stroke(); }, px, py, L + 2); }
  } else {
    const peb = (n, r0, r1) => { for (let k = 0; k < n; k++) { const px = R() * N, py = R() * N, r = r0 + Math.pow(R(), 2) * (r1 - r0), e = 0.6 + R() * 0.4, rot = R() * Math.PI, v = 95 + R() * 75;
      wrap((X, Y) => { x.save(); x.translate(X, Y); x.rotate(rot);
        x.fillStyle = 'rgba(40,38,35,0.35)'; x.beginPath(); x.ellipse(r * 0.2, r * 0.22, r, r * e, 0, 0, 7); x.fill();
        x.fillStyle = `rgb(${v},${v * 0.97},${v * 0.93})`; x.beginPath(); x.ellipse(0, 0, r, r * e, 0, 0, 7); x.fill();
        x.fillStyle = 'rgba(255,255,250,0.12)'; x.beginPath(); x.ellipse(-r * 0.25, -r * 0.25 * e, r * 0.5, r * 0.4 * e, 0, 0, 7); x.fill(); x.restore(); }, px, py, r * 1.5); } };
    if (kind === 'dirt') { peb(9000, 1.2, 4); peb(900, 4, 12); for (let k = 0; k < 500; k++) { const px = R() * N, py = R() * N, L = 10 + R() * 60, a = R() * 7, v = 60 + R() * 120; x.strokeStyle = `rgba(${v},${v * 0.9},${v * 0.75},0.8)`; x.lineWidth = 1 + R() * 2; wrap((X, Y) => { x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); x.stroke(); }, px, py, L); } }
    else if (kind === 'loose') { peb(14000, 1.5, 4); peb(4000, 4, 11); peb(500, 11, 26); }
    else if (kind === 'mud') { peb(2500, 1, 3); peb(250, 3, 8); for (let k = 0; k < 900; k++) { const px = R() * N, py = R() * N, r = 6 + R() * 40, v = 100 + R() * 40; wrap((X, Y) => { x.fillStyle = `rgba(${v},${v * 0.96},${v * 0.9},0.25)`; x.beginPath(); x.ellipse(X, Y, r, r * (0.4 + R() * 0.5), R() * 3, 0, 7); x.fill(); }, px, py, r); } }
    else { peb(30000, 0.8, 2.6); peb(5000, 2.6, 7); peb(220, 7, 16); }
  }
  // grano fino (arena / tierra) y menos contraste: el detalle multiplica al color, no lo reemplaza
  const im = x.getImageData(0, 0, N, N), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const g = (R() - 0.5) * 26, L = (d[i] + d[i + 1] + d[i + 2]) / 3; for (let c = 0; c < 3; c++) d[i + c] = 128 + ((d[i + c] * 0.25 + L * 0.75) - 128) * 0.8 + g; }
  x.putImageData(im, 0, 0);
  return normDetail(c);
}
// deja el detalle centrado en gris medio (128) por canal: lejos no cambia el color, de cerca agrega grano y piedras
function normDetail(cv, size = 1024) {
  const c = scaleCanvas(cv, size), x = c.getContext('2d'), im = x.getImageData(0, 0, size, size), d = im.data, m = [0, 0, 0], n = size * size;
  for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; }
  const k = m.map(v => 128 / Math.max(1, v / n)); // centrado en gris medio por canal: el tono lo pone el color base
  for (let i = 0; i < d.length; i += 4) { const r = d[i] * k[0], g = d[i + 1] * k[1], b = d[i + 2] * k[2], L = (r + g + b) / 3; d[i] = L + (r - L) * 0.5; d[i + 1] = L + (g - L) * 0.5; d[i + 2] = L + (b - L) * 0.5; d[i + 3] = 255; }
  x.putImageData(im, 0, 0); return c;
}
// rompe la repetición: la textura se repite en una grilla y encima se estampan parches circulares tomados de otras partes,
// girados y con borde difuso (siempre continua en los bordes: se puede repetir sin costura)
function bombDetail(src, W, H, tile, seed) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), R = rngOf(seed), t = scaleCanvas(src, tile);
  for (let yy = 0; yy < H; yy += tile) for (let xx = 0; xx < W; xx += tile) x.drawImage(t, xx, yy);
  const big = document.createElement('canvas'); big.width = big.height = tile * 2; const bx = big.getContext('2d'); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) bx.drawImage(t, i * tile, j * tile);
  const n = Math.round(W * H / (tile * tile) * 7);
  for (let k = 0; k < n; k++) {
    const r = Math.round(tile * (0.12 + 0.16 * R())), px = R() * W, py = R() * H, sx = R() * tile, sy = R() * tile, rot = R() * Math.PI * 2, flip = R() < 0.5 ? -1 : 1;
    const p = document.createElement('canvas'); p.width = p.height = 2 * r; const q = p.getContext('2d');
    q.translate(r, r); q.rotate(rot); q.scale(flip, 1); q.drawImage(big, sx, sy, 2 * r, 2 * r, -r, -r, 2 * r, 2 * r); q.setTransform(1, 0, 0, 1, 0, 0);
    const g = q.createRadialGradient(r, r, r * 0.35, r, r, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = g; q.fillRect(0, 0, 2 * r, 2 * r);
    for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { const X = px + dx - r, Y = py + dy - r; if (X > W || Y > H || X + 2 * r < 0 || Y + 2 * r < 0) continue; x.drawImage(p, X, Y); }
  }
  return c;
}
// H1/H2 (aprobado 2026-11-22): correctores aislados de textura/UV y de banda lateral.
// No tocan geometría, eje, alturas, anchos ni curvatura; sólo suavizan saltos de color/grano.
function rgSmooth01(t) { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); }
// H1a: coordenada lateral continua en s = 0 (antes se usaba un espejo duro).
function rgLateralU(s, hw, uo, flip) { return 0.5 + (s / Math.max(0.05, hw)) * flip * uo; }
// H1b: identidad de grano oeste/este repartida en blendM metros alrededor del eje.
function rgGrainWeight(eLeft, eRight, s, blendM) {
  return eLeft + (eRight - eLeft) * rgSmooth01((s + blendM / 2) / blendM);
}
// H2: pesos de las 5 franjas laterales con fundido de blendM metros en cada límite.
function rgFranjaWeights(a2, ak, blendM) {
  const T = Math.max(0.05, blendM || 0.3), out = [];
  for (let k = 0; k < 5; k++) {
    const lo = k === 0 ? -Infinity : ak[k], hi = k === 4 ? Infinity : ak[k + 1];
    const rin = k === 0 ? 1 : rgSmooth01((a2 - (lo - T / 2)) / T);
    const rout = k === 4 ? 1 : 1 - rgSmooth01((a2 - (hi - T / 2)) / T);
    out.push(Math.min(rin, rout));
  }
  const sum = out.reduce((a, b) => a + b, 0) || 1;
  return out.map(v => v / sum);
}
// ---------- Biblioteca de suelo por sectores (RIO_GRANDE_GROUND: rg_*.dds, fotos propias) ----------
// Dos identidades de suelo (oeste / este) que cambian a lo largo del camino según puntos de control MEDIDOS
// (km del tramo + sector). Entre dos puntos de distinto sector la transición es progresiva e irregular:
// no se inventa dónde cambia el suelo, se reparte el cambio en el tramo sin datos (o en el largo que se elija).
const RGLIB = {
  TILE_M: { rg_west_dry: 2, rg_east_dry: 2, rg_west_dry_nm: 2, rg_east_dry_nm: 2,
    rg_west_dry_v4a: 2, rg_west_dry_nm_v4a: 2 }, // metros que cubre cada textura (las demás: 1 m)
  cfg: { sect: '', trans: 0, stones: 10, tracks: 1 },
  tileM(name) { if (/^sb_src_/.test(String(name)) && typeof EXPORT_MATERIAL_MODE !== 'undefined' && EXPORT_MATERIAL_MODE === 'photo') return 8; /* test194: las fotos de la banda son tiles de 8 m (antes 1 m: grano 8× más chico y manchas de camuflaje) */ return this.TILE_M[String(name).toLowerCase().replace(/^.*[\\/]/, '').replace(/\.dds$/, '')] || 1; },
  item(role) { if (!PACK.on) return null; return PACK.items.find(i => i.role === role && i.cv && /^rg_/i.test(i.name.replace(/^.*[\\/]/, ''))) || null; },
  on() { return !!this.item('det_road'); },
  // puntos de control: una línea por punto, "km sector" (sector O/W = oeste, E = este). Ej.: "0,545 E"
  points() { const t = this.cfg.sect || ''; if (this._pt && this._pt.t === t) return this._pt.p;
    const p = []; for (const ln of t.split(/[\n;]+/)) { const m = /(-?\d+(?:[.,]\d+)?)\s*(?:km)?\s*[:=\-\s]\s*([OoWwEe])/.exec(ln); if (m) p.push({ d: parseFloat(m[1].replace(',', '.')) * 1000, e: /[Ee]/.test(m[2]) ? 1 : 0 }); }
    p.sort((a, b) => a.d - b.d); this._pt = { t, p }; return p; },
  // peso del sector este (0 = oeste, 1 = este) a lo largo del camino, sin irregularidad
  eastW(d) { const P = this.points(); if (!P.length) return 0; if (d <= P[0].d) return P[0].e; if (d >= P[P.length - 1].d) return P[P.length - 1].e;
    let i = 0; while (i < P.length - 2 && P[i + 1].d < d) i++; const a = P[i], b = P[i + 1]; if (a.e === b.e) return a.e;
    const tr = +this.cfg.trans > 0 ? Math.min(+this.cfg.trans, b.d - a.d) : b.d - a.d, m = (a.d + b.d) / 2, u = Math.max(0, Math.min(1, (d - (m - tr / 2)) / tr)), sm = u * u * (3 - 2 * u);
    return a.e + (b.e - a.e) * sm; },
  // peso del este en (d, s) con borde orgánico: manchas de 2–10 m que avanzan a medida que crece el peso (nunca una línea recta)
  eastAt(d, s) { const w = this.eastW(d); if (w <= 0 || w >= 1) return w;
    const n = vn2(s / 3.1 + 7, d / 9.5, 401) * 0.55 + vn2(s / 1.1, d / 2.7 + 3, 402) * 0.3 + vn2(s / 0.4, d / 0.8, 403) * 0.15, t = w + (n - 0.5) * 0.75, u = Math.max(0, Math.min(1, (t - 0.35) / 0.3));
    return u * u * (3 - 2 * u); },
  // huella de las ruedas (0–1): sigue la huella de la malla (RELIEF.twAt) pero con ancho, posición e intensidad que cambian a lo largo
  trackW(d, s, hw) { return RGMASK.at(d, s, hw).trk * (+this.cfg.tracks || 0); }, // huella (0–1): la de la máscara V3, la misma que se hunde en la malla
  // textura reducida (para pintar la tira del camino a ~3 cm/px): datos + color medio
  dat(it, pxPerM) { if (!it) return null; const key = '_d' + pxPerM; if (it[key]) return it[key];
    const n = Math.max(8, Math.round(this.tileM(it.name) * pxPerM)), c = scaleCanvas(it.cv, n), d = c.getContext('2d').getImageData(0, 0, n, n).data, m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; }
    return (it[key] = { d, w: n, h: n, tile: this.tileM(it.name), mean: m.map(v => v / (n * n)) }); },
  // muestreo estocástico con mezcla que conserva el contraste: celdas de `cell` m, cada una toma la textura desde otro lugar
  // (y, si rot, girada 90°/espejada: válido para suelo sin dirección); entre celdas se mezcla sin perder el grano
  stoch(D, s, d, cell, seed, rot) {
    const fu = s / cell, fv = d / cell, i0 = Math.floor(fu), j0 = Math.floor(fv), ax = Math.min(1, Math.max(0, (fu - i0 - 0.2) / 0.6)), ay = Math.min(1, Math.max(0, (fv - j0 - 0.2) / 0.6)), wx = ax * ax * (3 - 2 * ax), wy = ay * ay * (3 - 2 * ay), M = D.mean;
    let r = 0, g = 0, b = 0, w2 = 0;
    for (const [di, dj, w] of [[0, 0, (1 - wx) * (1 - wy)], [1, 0, wx * (1 - wy)], [0, 1, (1 - wx) * wy], [1, 1, wx * wy]]) { if (w < 1e-3) continue;
      const ci = i0 + di, cj = j0 + dj, k = rot ? Math.floor(hashU(ci, cj, seed + 1) * 4) : 0, fl = hashU(ci, cj, seed + 2) < 0.5;
      let a = fl ? -s : s, c = d; if (k & 1) { const t = a; a = c; c = -t; } if (k & 2) { a = -a; c = -c; }
      const u = a / D.tile + hashU(ci, cj, seed + 3) * 7, v = c / D.tile + hashU(ci, cj, seed + 4) * 7, tx = ((Math.floor(u * D.w) % D.w) + D.w) % D.w, ty = ((Math.floor(v * D.h) % D.h) + D.h) % D.h, q = (ty * D.w + tx) * 4;
      r += (D.d[q] - M[0]) * w; g += (D.d[q + 1] - M[1]) * w; b += (D.d[q + 2] - M[2]) * w; w2 += w * w; }
    const k = 1 / Math.sqrt(Math.max(0.25, w2)); return [M[0] + r * k, M[1] + g * k, M[2] + b * k]; },
  // prepara lo necesario para pintar las tiras del camino (una vez por generación)
  prep() { if (!this.on()) return null; const P = 32, PB = 44; // px por metro (~3 cm; el suelo principal algo más fino para que conserve el grano)
    const W = this.dat(this.item('det_road'), PB), E = this.dat(this.item('det_road_e'), PB) || W;
    return { W, E, T: this.dat(this.item('det_track'), P), L: this.dat(this.item('det_loose'), P), S: this.dat(this.item('det_dirt'), P), B: this.dat(this.item('det_berm'), P), V: this.dat(this.item('det_grass'), P), hasE: !!this.item('det_road_e') }; },
  // color de la tira en (d, s): suelo del sector + huellas compactadas + grava suelta al centro y bordes + tierra suelta + banquina
  color(L, d, s, hw, mk, cx) {
    // Etapa 4: las capas siguen la máscara V3 (RGMASK), igual que en Blender: suelo del sector → grava media → canto grueso
    // → banquina de tierra (fuera de la calzada) → huellas compactadas → pasto. mk = muestra de la máscara (si ya se calculó)
    // v10: cx trae la zona (variante 0/90/180/270 + offset) y los centros de huella de la fila.
    const z10 = cx && cx.z ? cx.z : V10.at(d, s, (typeof RELIEF !== 'undefined' && RELIEF.total) || 3000);
    const m = mk || RGMASK.at(d, s, hw), e = L.hasE ? this.eastAt(d, s) : 0, mix = (c, c2, t) => [c[0] + (c2[0] - c[0]) * t, c[1] + (c2[1] - c[1]) * t, c[2] + (c2[2] - c[2]) * t];
    // H1b: se consulta el lado opuesto y se reparte la identidad en ~1,5 m alrededor de s = 0.
    // El TONO (eB) y el GRANO (eg) usan el mismo fundido, de modo que no queda una línea dura.
    const eO = L.hasE ? this.eastAt(d, -s) : 0, eB = L.hasE ? rgGrainWeight(eO, e, s, 1.5) : 0;
    const mO = L.hasE ? RGMASK.at(d, -s, hw) : null;
    const fp = m.fp != null ? m.fp : e, fpO = mO && mO.fp != null ? mO.fp : eO;
    const eg = L.hasE ? rgGrainWeight(fpO, fp, s, 1.5) : 0;
    let c = eg < 0.999 ? this.stoch(L.W, s, d, 1.7, 500, true) : null; if (eg > 0.001) { const c2 = this.stoch(L.E, s + 3.3, d + 1.7, 1.7, 520, true); c = c ? mix(c, c2, eg) : c2; }
    const sm = [0, 1, 2].map(i => L.W.mean[i] + (L.E.mean[i] - L.W.mean[i]) * eB); // color medio del suelo en este punto
    // a ~3 cm/px la foto reducida pierde el grano (piedras de 1–8 cm promediadas): se recupera el contraste que tenía
    const boost = (q, M, k) => [M[0] + (q[0] - M[0]) * k, M[1] + (q[1] - M[1]) * k, M[2] + (q[2] - M[2]) * k];
    c = boost(c, sm, 1.12); // Etapa 5: las texturas nuevas (fotos cenitales a escala real) ya traen el contraste de la foto
    const tint = (D, k) => [0, 1, 2].map(i => 1 + (sm[i] / Math.max(1, D.mean[i]) - 1) * k); // acerca el tono de un detalle al del sector
    const lay = (D, t, k, sx, sy, cell, seed, rot, gain, mul) => { if (!D || t <= 0.02) return; const kk = tint(D, k), su = V10.coord(s + sx, d + sy, z10), q = this.stoch(D, su[0], su[1], cell, seed, rot), q2 = gain ? boost(q, D.mean, gain) : q, mm = mul || [1, 1, 1];
      c = mix(c, [q2[0] * kk[0] * mm[0], q2[1] * kk[1] * mm[1], q2[2] * kk[2] * mm[2]], Math.min(1, t)); };
    lay(L.L, m.loose * 0.9, 0.6, 1.3, 2.1, 0.9, 585, true, 2.0, [0.9, 0.9, 0.92]);           // grava media: manchones, lomo y cordón (GRAVEL_LOOSE)
    lay(L.B, m.coarse * 0.9, 0.25, 0.7, 3.1, 0.9, 590, true);
    if (m.bank > 0.02) lay(L.L, Math.min(1, m.bank * 1.2), 0.15, 2.3, 1.1, 0.5, 597, true, 2.1, [0.66, 0.67, 0.7]);              // banco de ripio suelto, más denso y profundo (foto 6885)
    if (m.rocks > 0.02) lay(L.B, m.rocks * 0.85, 0.15, 2.9, 0.4, 0.45, 595, true, 1.7, [1.08, 1.07, 1.05]);         // piedras grandes del piso pedregoso (foto 6902: D50 ~21 mm, ~35 % ≥ 40 mm)                                    // canto rodado grueso gris azulado (SHOULDER_BERM)
    if (m.soil > 0.02) { const kt = tint(L.T, 0.8), qt = this.stoch(L.T, s + 5.1, d + 0.3, 1.1, 610, true); let qs = [qt[0] * kt[0] * 0.8, qt[1] * kt[1] * 0.8, qt[2] * kt[2] * 0.8];
      if (L.S) { const ks = tint(L.S, 0.5), q3 = this.stoch(L.S, s, d, 0.9, 540, false); qs = mix(qs, [q3[0] * ks[0], q3[1] * ks[1], q3[2] * ks[2]], 0.35); }
      c = mix(c, qs, m.soil); }                                                                    // banquina de tierra (TRACK_COMPACTED tonado + TIRE_LOOSE_SOIL)
    if (m.trk > 0.01 && L.T) {
      const cs = cx && cx.centers ? cx.centers : V10.centers((dd, ss) => RGMASK.at(dd, ss, hw).trk, d, RGMASK.at(d, 0, hw, true).tc);
      const su = V10.offset(s, d, z10), k = tint(L.T, 0.75), c2 = this.stoch(L.T, su[0] + 2.3, su[1] + 0.7, 1.1, 560, false);
      const ln = V10.lines(s, cs, cx && cx.foot ? cx.foot : 0), mm = (c[0] + c[1] + c[2]) / 3, t = m.trk * 0.85;
      const dark = 0.90 - 0.012 * ln; // 8–12 % más oscura; las líneas finas de 1–3 cm se marcan en la fase
      c = c.map(v => mm + (v - mm) * (1 - 0.72 * t)); // se apaga el grano de piedras dentro de la huella
      c = mix(c, [c2[0] * k[0] * dark, c2[1] * k[1] * dark, c2[2] * k[2] * (dark + 0.01)], t);
    }
    if (L.V && m.veg > 0.02) { const q = this.stoch(L.V, s, d, 1.0, 620, true); c = mix(c, q, m.veg * m.soil); }   // pasto y matas (EDGE_VEGETATION)
    // variación grande y lenta (sectores más claros/oscuros, 10–50 m): no cambia la composición
    const mv = (1 + (vn2(d / 26, s / 11, 341) - 0.5) * 0.1 + (vn2(d / 7, s / 4, 342) - 0.5) * 0.04) * (0.97 + 0.05 * z10.low + 0.03 * (z10.tone - 1));
    return { c: [c[0] * mv, c[1] * mv, c[2] * mv], e, tr: m.trk }; },
  // ---- detalle fino (de cerca) a escala real ----
  // arma una textura W×H que se repite sin costura (toroidal) con celdas al azar de la fuente, al tamaño físico correcto
  detail(it, W, H, pxPerM, seed, rot, nmIt, stonesIt, stonesM2) {
    const n = Math.max(8, Math.round(this.tileM(it.name) * pxPerM)), src = scaleCanvas(it.cv, n).getContext('2d').getImageData(0, 0, n, n).data, R = rngOf(seed);
    const nsrc = nmIt ? scaleCanvas(nmIt.cv, n).getContext('2d').getImageData(0, 0, n, n).data : null;
    const cw = Math.max(1, Math.round(W / Math.max(64, 0.6 * pxPerM))), ch = Math.max(1, Math.round(H / Math.max(64, 0.6 * pxPerM))), CW = W / cw, CH = H / ch; // celdas que dividen exacto al lienzo
    const cell = []; for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) cell.push({ k: rot ? Math.floor(R() * 4) : 0, fl: R() < 0.5, ox: R() * n, oy: R() * n });
    const mean = [0, 0, 0]; for (let i = 0; i < src.length; i += 4) { mean[0] += src[i]; mean[1] += src[i + 1]; mean[2] += src[i + 2]; } mean.forEach((v, i) => mean[i] = v / (n * n));
    const out = new Uint8ClampedArray(W * H * 4), nout = nsrc ? new Uint8ClampedArray(W * H * 4) : null;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fu = x / CW - 0.5, fv = y / CH - 0.5, i0 = Math.floor(fu), j0 = Math.floor(fv), ax = Math.min(1, Math.max(0, (fu - i0 - 0.2) / 0.6)), ay = Math.min(1, Math.max(0, (fv - j0 - 0.2) / 0.6)), wx = ax * ax * (3 - 2 * ax), wy = ay * ay * (3 - 2 * ay);
      let r = 0, g = 0, b = 0, w2 = 0, nx = 0, ny = 0;
      for (const [di, dj, w] of [[0, 0, (1 - wx) * (1 - wy)], [1, 0, wx * (1 - wy)], [0, 1, (1 - wx) * wy], [1, 1, wx * wy]]) { if (w < 1e-3) continue;
        const C = cell[(((j0 + dj) % ch + ch) % ch) * cw + (((i0 + di) % cw + cw) % cw)];
        let a = C.fl ? -x : x, c = y, M = [C.fl ? -1 : 1, 0, 0, 1]; // matriz imagen→fuente (para girar también las normales)
        if (C.k & 1) { const t = a; a = c; c = -t; M = [M[2], M[3], -M[0], -M[1]]; } if (C.k & 2) { a = -a; c = -c; M = M.map(v => -v); }
        const tx = ((Math.floor(a + C.ox) % n) + n) % n, ty = ((Math.floor(c + C.oy) % n) + n) % n, q = (ty * n + tx) * 4;
        r += (src[q] - mean[0]) * w; g += (src[q + 1] - mean[1]) * w; b += (src[q + 2] - mean[2]) * w; w2 += w * w;
        if (nsrc) { const sx = nsrc[q] / 127.5 - 1, sy = nsrc[q + 1] / 127.5 - 1; nx += (M[0] * sx + M[2] * sy) * w; ny += (M[1] * sx + M[3] * sy) * w; } }
      const k = 1 / Math.sqrt(Math.max(0.25, w2)), o = (y * W + x) * 4; out[o] = mean[0] + r * k; out[o + 1] = mean[1] + g * k; out[o + 2] = mean[2] + b * k; out[o + 3] = 255;
      if (nout) { const l = Math.hypot(nx, ny, 1) || 1, zz = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny))); nout[o] = (nx * 0.5 + 0.5) * 255; nout[o + 1] = (ny * 0.5 + 0.5) * 255; nout[o + 2] = (zz * 0.5 + 0.5) * 255; nout[o + 3] = 255; } }
    // piedras sueltas reales (recortes de la foto 6902) a la densidad pedida, agrupadas (no parejas), con volumen en la normal
    let nSt = 0; if (stonesIt && stonesM2 > 0) { const sp = this.sprites(stonesIt, pxPerM), area = W * H / (pxPerM * pxPerM), want = Math.round(stonesM2 * area);
      for (let t = 0, tries = 0; t < want && tries < want * 20 && sp.length; tries++) { const px = R() * W, py = R() * H, cl = vn2(px / (pxPerM * 1.3), py / (pxPerM * 1.3), 411 + seed); if (R() > (cl - 0.25) * 1.6) continue;
        const S = sp[Math.floor(R() * sp.length)], rk = Math.floor(R() * 4), sz = S.s; t++; nSt++;
        for (let yy = 0; yy < sz; yy++) for (let xx = 0; xx < sz; xx++) { let u = xx, v = yy; if (rk & 1) { const q = u; u = v; v = sz - 1 - q; } if (rk & 2) { u = sz - 1 - u; v = sz - 1 - v; }
          const q = (v * sz + u) * 4, al = S.a[v * sz + u] / 255; if (al < 0.02) continue; const X = ((Math.floor(px + xx) % W) + W) % W, Y = ((Math.floor(py + yy) % H) + H) % H, o = (Y * W + X) * 4;
          for (let c = 0; c < 3; c++) out[o + c] = out[o + c] * (1 - al) + S.d[q + c] * al;
          if (nout) { const gx = (S.a[v * sz + Math.min(sz - 1, u + 1)] - S.a[v * sz + Math.max(0, u - 1)]) / 255, gy = (S.a[Math.min(sz - 1, v + 1) * sz + u] - S.a[Math.max(0, v - 1) * sz + u]) / 255;
            let ddx = gx, ddy = gy; if (rk & 1) { const q2 = ddx; ddx = -ddy; ddy = q2; } if (rk & 2) { ddx = -ddx; ddy = -ddy; } // volumen ESTIMADO (domo según el contorno), no medido
            const nx2 = (nout[o] / 127.5 - 1) * (1 - al) - ddx * 0.6 * al, ny2 = (nout[o + 1] / 127.5 - 1) * (1 - al) - ddy * 0.6 * al, zz = Math.sqrt(Math.max(0.05, 1 - nx2 * nx2 - ny2 * ny2));
            nout[o] = (nx2 * 0.5 + 0.5) * 255; nout[o + 1] = (ny2 * 0.5 + 0.5) * 255; nout[o + 2] = (zz * 0.5 + 0.5) * 255; } } } }
    const mk = a => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(a, W, H), 0, 0); return c; };
    return { cv: mk(out), nm: nout ? mk(nout) : null, stones: nSt };
  },
  // piedras sueltas del pack (DDS con transparencia): cada una recortada con su alfa, al tamaño real
  sprites(it, pxPerM) { const key = '_sp' + pxPerM; if (it[key]) return it[key];
    const n = Math.max(8, Math.round(this.tileM(it.name) * pxPerM)), W0 = it.cv.width, H0 = it.cv.height, A0 = it.cv.__alpha, sc = n / W0;
    const cv = scaleCanvas(it.cv, n), d = cv.getContext('2d').getImageData(0, 0, n, n).data, A = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, c = 0; const x0 = Math.floor(x / sc), y0 = Math.floor(y / sc), x1 = Math.max(x0 + 1, Math.floor((x + 1) / sc)), y1 = Math.max(y0 + 1, Math.floor((y + 1) / sc));
      for (let yy = y0; yy < y1 && yy < H0; yy++) for (let xx = x0; xx < x1 && xx < W0; xx++) { s += A0 ? A0[yy * W0 + xx] : 255; c++; } A[y * n + x] = c ? s / c : 0; }
    const seen = new Uint8Array(n * n), out = [];
    for (let i = 0; i < n * n; i++) { if (seen[i] || A[i] < 128) continue; const st = [i], px = []; seen[i] = 1;
      while (st.length) { const j = st.pop(); px.push(j); const x = j % n, y = (j / n) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const k = Y * n + X; if (!seen[k] && A[k] >= 128) { seen[k] = 1; st.push(k); } } }
      if (px.length < 9) continue; let x0 = n, y0 = n, x1 = 0, y1 = 0; for (const j of px) { const x = j % n, y = (j / n) | 0; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (x0 === 0 || y0 === 0 || x1 === n - 1 || y1 === n - 1) continue; // cortada por el borde del tile
      const sz = Math.max(x1 - x0, y1 - y0) + 3, s = { s: sz, d: new Uint8ClampedArray(sz * sz * 4), a: new Uint8Array(sz * sz) };
      for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) { const X = x0 - 1 + x, Y = y0 - 1 + y; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const k = Y * n + X, q = (y * sz + x) * 4; s.d[q] = d[k * 4]; s.d[q + 1] = d[k * 4 + 1]; s.d[q + 2] = d[k * 4 + 2]; s.d[q + 3] = 255; s.a[y * sz + x] = Math.max(0, (A[k] - 90) / 165 * 255); }
      out.push(s); }
    return (it[key] = out); },
  // controles del panel del pack (sectores, transición, piedras, huellas)
  ui() { const el = id => document.getElementById(id); if (!el('rgSect')) return; el('rgSect').value = this.cfg.sect || ''; el('rgTrans').value = this.cfg.trans || 0; el('rgStones').value = this.cfg.stones ?? 10; el('rgTracks').value = this.cfg.tracks ?? 1; this.show(); },
  show() { const el = document.getElementById('rgInfo'); if (el) el.textContent = this.on() ? this.info() : 'Cargá la biblioteca rg_*.dds para usar los sectores.'; },
  bind() { const el = id => document.getElementById(id); if (!el('rgSect')) return;
    const upd = () => { this.cfg.sect = el('rgSect').value; this.cfg.trans = Math.max(0, +el('rgTrans').value || 0); this.cfg.stones = Math.max(0, Math.min(80, +el('rgStones').value || 0)); this.cfg.tracks = Math.max(0, Math.min(1.5, +el('rgTracks').value)); this._pt = null;
      DETAIL.reset(); PACK.save(); this.show(); log('Sectores de suelo: ' + this.info() + '. Volvé a generar el tramo para aplicarlo.'); };
    for (const id of ['rgSect', 'rgTrans', 'rgStones', 'rgTracks']) el(id).onchange = upd; this.ui(); },
  info() { const P = this.points(); if (!this.on()) return ''; const f = d => (d / 1000).toFixed(3).replace('.', ',');
    return P.length ? 'sectores: ' + P.map(p => f(p.d) + ' km ' + (p.e ? 'E' : 'O')).join(' · ') + (+this.cfg.trans > 0 ? ` · transición ${this.cfg.trans} m` : ' · transición en todo el tramo sin datos') : 'sin puntos de sector: todo el camino con el suelo OESTE'; },
};
// normaliza un detalle no cuadrado (centrado en gris medio, como normDetail)
function normDetailWH(cv) { const W = cv.width, H = cv.height, x = cv.getContext('2d'), im = x.getImageData(0, 0, W, H), d = im.data, m = [0, 0, 0], n = W * H;
  for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; } const k = m.map(v => 128 / Math.max(1, v / n));
  for (let i = 0; i < d.length; i += 4) { const r = d[i] * k[0], g = d[i + 1] * k[1], b = d[i + 2] * k[2], L = (r + g + b) / 3; d[i] = L + (r - L) * 0.5; d[i + 1] = L + (g - L) * 0.5; d[i + 2] = L + (b - L) * 0.5; d[i + 3] = 255; }
  x.putImageData(im, 0, 0); return cv; }
// Modo de exportación de materiales, elegido por el proyecto (`exportMaterial`):
//   'flat' = ksPerPixel + txDiffuse, sin multicapa ni normal (paso A, paridad con RBR);
//   'ml_nm0' = multicapa con normal plano (paso B, reservado);
//   'full'  = comportamiento v6/v7 (por defecto, sin cambiar proyectos existentes).
var EXPORT_MATERIAL_MODE = 'photo'; // 8/12 (Lucas): el look aprobado en test231 es el de toda pista nueva
function setExportMaterialMode(mode) {
  EXPORT_MATERIAL_MODE = ['flat', 'photo', 'ml_nm0', 'full'].includes(mode) ? mode : 'photo'; // proyectos sin modo guardado: foto (aprobado test231); los que guardaron 'full' lo conservan
  return EXPORT_MATERIAL_MODE;
}
function flatNormalCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const x = c.getContext('2d'); x.fillStyle = 'rgb(128,128,255)'; x.fillRect(0, 0, 4, 4);
  return c;
}

// V6: cuatro celdas fotográficas compartidas por todos los tramos. El mismo
// atlas se usa en AC (ksMultilayer_fresnel_nm) y en la vista previa WebGL.
// R=firme compactado, G=grava/pedregoso, B=finos/cuneta+húmedo, A=huella/pozo.
// test28 (Claude 30/11, rechazo test27 "no veo que haya huella... mas limpias, compactas, oscuras y lisas"):
// el detalle del canal A (huellas) se suaviza (blur 3px, contraste /2) y se oscurece (media ~96/128).
// test31 (Lucas 30/11: "la calzada se ve GRIS OSCURA, dos colores"): la media 94 oscurecia Y DESATURABA
// toda la calzada (el A pesa ~13 % de la mascara en promedio); ahora el detalle queda apenas -6 %
// (media 120/128) y el resto de los detalles ya es neutro (128 = x1): la calzada recibe el mismo
// albedo que la banquina/cuneta y las huellas se leen solo un toque mas oscuras, mismo tono.
function huellaSmoothDark(cv) {
  const W = cv.width, H = cv.height, x = cv.getContext('2d'), im = x.getImageData(0, 0, W, H), d = im.data;
  const blur = (src) => {
    const tmp = new Float32Array(src.length);
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const px = Math.min(W - 1, Math.max(0, xx + k)); s += src[y * W + px]; n++; } tmp[y * W + xx] = s / n; }
    const out = new Float32Array(src.length);
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const py = Math.min(H - 1, Math.max(0, y + k)); s += tmp[py * W + xx]; n++; } out[y * W + xx] = s / n; }
    return out;
  };
  const ch = [];
  for (let c = 0; c < 3; c++) { const a = new Float32Array(W * H); for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + c]; ch.push(blur(blur(a))); }
  for (let c = 0; c < 3; c++) { let m = 0; for (let i = 0; i < W * H; i++) m += ch[c][i]; m /= W * H; const t = 96; // test34: -25 % vs 128, surcos oscuros como ref_huellas_2 (L 40-56 vs centro 106-120)
    for (let i = 0; i < W * H; i++) d[i * 4 + c] = Math.max(0, Math.min(255, t + (ch[c][i] - m) * 0.35)); } // contraste 0,35: lisas, sin piedras
  x.putImageData(im, 0, 0); return cv;
}
// test36: detalle multicapa neutro (gris, media fija, contraste k) para que ningún canal tiña el piso
function detNeutral(cv, target, k) {
  if (!cv || !cv.getContext) return cv; const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d'); x.drawImage(cv, 0, 0);
  const im = x.getImageData(0, 0, c.width, c.height), d = im.data; let sum = 0; const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  const m = sum / n; for (let i = 0; i < d.length; i += 4) { const L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], v = Math.max(0, Math.min(255, target + (L - m) * k)); d[i] = d[i + 1] = d[i + 2] = v; }
  x.putImageData(im, 0, 0); return c;
}
const DETAIL = {
  cells: [
    { key: 'v6_firme', src: 'det_road' },
    { key: 'v6_grava', src: 'det_road_e' },
    { key: 'v6_finos', src: 'det_dirt' },
    { key: 'v6_huella', src: 'det_track' },
  ],
  cache: {}, tmix: false,
  SRC: { road: ['det_road', 'ripio_fino', 'gravel'], road_e: [['det_road_e', 'det_road'], null, 'gravel'], loose: [['det_loose', 'det_dirt'], 'grava_suelta', 'loose'], wet: [null, 'barro', 'mud'], dirt: [['det_dirt', 'det_road'], 'tierra_natural', 'dirt'], grass: ['det_grass', 'pasto', 'grass'], track: [['det_track'], null, 'dirt'], berm: [['det_berm', 'det_rock'], null, 'loose'] },
  enabled() { const el = $('#mlDetail'); return !el || el.checked; },
  of(key) {
    if (EXPORT_MATERIAL_MODE === 'flat' || !this.enabled() || !key) return null;
    const photo = EXPORT_MATERIAL_MODE === 'photo';
    // v11: en photo el txDiffuse sigue siendo la foto byte-idéntica (rbrPhotoBytes), pero la
    // calzada SÍ lleva la máscara R/G/B/A con las huellas y las estrías. Antes este modo
    // devolvía null y AC recibía ksPerPixel sin mk_rs_* ni ml_t_*: por eso no se veían huellas.
    if (String(key).startsWith('rs_')) return { key: 'v6_firme', chan: true, mult: photo ? 0.31 : ROAD_TILE_MULT, detailNMMult: 0.6, magicMult: 1.6 };
    // v5 sí llevaba multicapa en terreno y costados; v6 los dejó en ksPerPixel y el campo se quemó a blanco.
    // Se restaura con el atlas v6 usando la máscara propia de cada pieza (no cambia el piso del camino).
    if (String(key).startsWith('tc_') && TEX['mk_' + key] && TEX[key] && TEX[key].__ml) return { key: 'v6_firme', mult: TEX[key].__ml.mult, multV: TEX[key].__ml.multV || null, strip: true, detailNMMult: 0.6, magicMult: 1.6 };
    if (String(key).startsWith('sb_') && TEX['mk_' + key]) return photo ? null /* test191/test227: en foto la banda va sola; el multicapa no aportó grano */ : { key: 'v6_firme', mult: 8, strip: true, detailNMMult: 0.6, magicMult: 2 };
    // v12 (30/11, revisión AC de test03/paneles 13-16): en photo los suelos TAMBIÉN llevan
    // multicapa. El `if (photo) return null` de v11 los dejaba en ksPerPixel pelado, pero el
    // ext_config generado los reemplaza a ksMultilayer_fresnel_nm igual y el GRASS_FX toma
    // grass/side_c/tc_* como pasto: sin txMask/txDetail el campo se renderizaba NEGRO puro en
    // AC y el ripio quedaba lavado. test01 salía con máscara+detalle y se veía bien; se restaura
    // esa estructura en todos los modos no-flat. El txDiffuse de photo no cambia (foto aprobada).
    if (String(key).startsWith('tc_')) return { key: 'v6_firme', mult: ROAD_TILE_MULT, detailNMMult: 0.6, magicMult: 1.6 };
    if (photo && ['loose', 'verge', 'ditchbot'].includes(key)) return { key: 'v6_firme', chan: true, mult: 0.31, detailNMMult: 0.6, magicMult: 1.6 }; // test99 (Lucas: 'se notan las líneas'): cordón/banquina con el mismo detalle que la calzada (antes ml_det ×10 = franja gris)
    if (['gravel', 'clay', 'loose', 'ditchwall', 'ditchbot', 'mud', 'ditchside', 'ditchmud', 'ditchrock', 'side_b', 'side_d', 'forest', 'grass', 'verge', 'side_a', 'side_c', 'farland'].includes(key)) return { key: 'v6_firme', mult: ROAD_TILE_MULT, detailNMMult: 0.6, magicMult: 1.6 };
    return null;
  },
  _make(key) {
    if (this.cache[key]) return this.cache[key];
    let i = this.cells.findIndex(c => c.key === key); if (i < 0) i = 0;
    const cell = this.cells[i], it = RGLIB.item(cell.src) || RGLIB.item('det_road') || RGLIB.item('det_road_e') || (PACK.get('gravel') ? { cv: PACK.get('gravel'), name: 'gravel' } : null);
    if (!it || !it.cv) return null;
    const cv = tileAtlas(it, 11 + i), nm = EXPORT_MATERIAL_MODE === 'ml_nm0' ? flatNormalCanvas() : normalFromCanvas(cv, 2.2, 0.5), out = { key, cv, nm, mult: ROAD_TILE_MULT };
    // los materiales no-chan (tc_*, sb_*, sueltos) mezclan los cuatro canales con su propia máscara
    if (i === 0) { out.g = tileAtlas(RGLIB.item('det_road_e') || it, 23); out.b = tileAtlas(RGLIB.item('det_dirt') || it, 41); out.a = huellaSmoothDark(tileAtlas(RGLIB.item('det_track') || it, 29)); }
    if (i === 3) { out.cv = huellaSmoothDark(out.cv); } // test28: ml_t_A de la calzada = huella oscura y lisa
    // test36 (Claude 1/12, Lucas: 'sigue habiendo dos colores en la pista principal'): cada canal de la
    // multicapa traía una foto de biblioteca con OTRO tono (det_road/det_road_e/det_dirt/det_track) y donde la
    // máscara cambia de canal cambiaba el color. Todos los detalles pasan a gris neutro con la MISMA media:
    // el color lo pone sólo el txDiffuse (un único piso); los canales sólo cambian grano/brillo leve.
    { const TN = [128, 128, 128, 106], KN = [0.7, 0.85, 0.6, 0.3]; // huellas ~17 % más oscuras, mismo tono
      out.cv = detNeutral(out.cv, TN[i], KN[i]); if (out.g) out.g = detNeutral(out.g, 128, 0.85); if (out.b) out.b = detNeutral(out.b, 128, 0.6); if (out.a) out.a = detNeutral(out.a, 106, 0.3); }
    return (this.cache[key] = out);
  },
  terrain() {
    if (!this.cache.terrain) { const g = k => this._make(k) || {}, gris = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 64, 64); return c; }; /* fix 02/12: con preset genérico (sin fotos de piso) _make da null y la vista 3D se cortaba ('cv' de null) */ this.cache.terrain = { R: g('v6_firme').cv || gris(), G: g('v6_grava').cv || gris(), B: g('v6_finos').cv || gris(), A: g('v6_huella').cv || gris(), nm: g('v6_firme').nm || (typeof flatNormalCanvas === 'function' ? flatNormalCanvas() : gris()) }; }
    return this.cache.terrain;
  },
  tex(key) { return this._make(key === 'loose' || key === 'strip_e' ? 'v6_grava' : key === 'dirt' || key === 'wet' ? 'v6_finos' : 'v6_firme'); },
  one(key) { const t = this._make(key); return t ? t.cv : null; },
  src() { return { cv: null, from: 'pack', id: 'v6' }; },
  info() { return `V6 · 4 celdas compartidas · ${ROAD_TILE_MULT}× por tira (≈1 m) · ${RGLIB.info ? RGLIB.info() : ''}`; },
  reset() { for (const k in this.cache) if (!k.startsWith('def_')) delete this.cache[k]; },
  async prepare() { this.reset(); },
};
// máscara del shader multicapa: todo rojo = detalle R en toda la superficie
function maskCanvas(col = '#ff0000') { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 4, 4); return c; }

// ---------- Pack de texturas local (de otro tramo): queda solo en esta compu, no se sube a ningún lado ----------
const ORM_CACHE = {}; // Fase 2: lienzos de AO / rugosidad / altura ya extraídos (se invalidan con PACK.changed)
// Fase 2.1: registro de texturas GPU creadas para la vista previa. Una textura puede ser compartida por
// varios materiales; se libera sólo cuando el último material que la usa se descarta (sin doble dispose).
const PV_TEX_USERS = new WeakMap();
function pvOwnTex(mat, ...textures) {
  if (!mat) return mat;
  if (!mat.userData) mat.userData = {};
  let owned = mat.userData.pvTex; if (!owned) owned = mat.userData.pvTex = new Set();
  for (const t of textures) {
    if (!t || typeof t.dispose !== 'function') continue;
    owned.add(t);
    let users = PV_TEX_USERS.get(t); if (!users) PV_TEX_USERS.set(t, users = new Set());
    users.add(mat);
  }
  return mat;
}
function pvReleaseTex(mat, t) {
  if (!t) return false;
  const users = PV_TEX_USERS.get(t); if (!users || !users.has(mat)) return false;
  users.delete(mat);
  if (users.size) return false; // otro material todavía la usa: no liberar
  PV_TEX_USERS.delete(t);
  try { t.dispose(); } catch (e) { }
  return true;
}
const PACK = {
  items: [], on: false, stamp: 0, set: {}, orig: {},
  ROLES: [['det_road', 'Detalle fino del ripio (de cerca)'], ['det_dirt', 'Detalle fino de tierra / cuneta / bosque'], ['det_grass', 'Detalle fino del pasto'], ['det_forest', 'Detalle: suelo de bosque'], ['det_rock', 'Detalle: roca'], ['det_ditch', 'Detalle: cuneta'], ['bank', 'Talud / barranco (cara del talud)'], ['road_strip', 'Tira del camino (ripio)'], ['road_loose', 'Tira del camino (ripio suelto)'], ['brake', 'Marcas de frenada (próxima etapa)'], ['nm_road', 'Relieve fino del camino (mapa normal)'],
    ['det_road_e', 'Detalle fino del ripio — sector ESTE'], ['nm_road_e', 'Relieve fino del camino — sector ESTE (normal)'], ['det_track', 'Huella compactada'], ['det_loose', 'Grava suelta (lomo central y bordes)'], ['det_berm', 'Banquina y acumulación lateral'], ['stones_e', 'Piedras sueltas del sector ESTE (con transparencia)'],
    ['grass', 'Pasto y banquina (color base)'], ['side_a', 'Talud con pasto verde'], ['forest', 'Suelo del bosque (ramas, agujas)'], ['side_c', 'Pasto seco'],
    ['orm_road', 'AO/Rugosidad/Altura — camino Oeste (R/G/B)'], ['orm_road_e', 'AO/Rugosidad/Altura — camino Este (R/G/B)'], ['orm_loose', 'AO/Rugosidad/Altura — grava suelta (R/G/B)'], ['orm_track', 'AO/Rugosidad/Altura — huella (R/G/B)'], ['none', 'No usar']],
  get(role) {
    if (!this.on) return null;

    // Los mapas AO/Roughness/Height sin semántica verificada son solo diagnósticos.
    // Se excluyen de TODOS los roles para impedir su uso accidental en materiales.
    const diagnosticFiles = new Set([
      'rg_west_dry_ao_rough_h.dds',
      'rg_east_dry_ao_rough_h.dds',
      'rg_gravel_loose_ao_rough_h.dds',
      'rg_track_compacted_ao_rough_h.dds'
    ]);
    const isDiagnostic = value => {
      const name = String(value || '').toLowerCase().replace(/^.*[\\/]/, '');
      return diagnosticFiles.has(name) || diagnosticFiles.has(name.replace(/\.png$/, '.dds'));
    };

    const L = this.items.filter(i => {
      if (i.role !== role || !i.cv) return false;
      if (isDiagnostic(i.name) || isDiagnostic(i.sourceName)) return false;
      return true;
    });
    if (!L.length) return null;

    const P = this.PREF[role] || [];
    const sc = i => {
      const n = i.name.toLowerCase();
      const k = P.findIndex(p => n.startsWith(p));
      return k < 0 ? 99 : k;
    };
    L.sort((a, b) => sc(a) - sc(b));
    return L[0].cv;
  },
  stats(cv) {
    const s = scaleCanvas(cv, 64), d = s.getContext('2d').getImageData(0, 0, 64, 64).data; let r = 0, g = 0, b = 0, a = 0, l2 = 0, l = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3] < 200 ? 1 : 0; const L = (d[i] + d[i + 1] + d[i + 2]) / 3; l += L; l2 += L * L; }
    const n = 4096; return { r: r / n, g: g / n, b: b / n, alpha: a / n, sd: Math.sqrt(Math.max(0, l2 / n - (l / n) ** 2)) };
  },
  // nombres conocidos (tramos de rally finlandeses y genéricos): rol del material, o 'none' con el motivo
  LIBNAMES: [
    // biblioteca RIO_GRANDE_GROUND (suelo seco de Río Grande, sacado de fotos propias): un archivo por rol
    [/^rg_west_dry\.dds$/, 'det_road'], [/^rg_west_dry_nm\.dds$/, 'nm_road'], [/^rg_east_dry\.dds$/, 'det_road_e'], [/^rg_east_dry_nm\.dds$/, 'nm_road_e'],
    [/^rg_tire_loose_soil\.dds$/, 'det_dirt'], [/^rg_track_compacted\.dds$/, 'det_track'], [/^rg_gravel_loose\.dds$/, 'det_loose'], [/^rg_shoulder_berm\.dds$/, 'det_berm'], [/^rg_stones_east\.dds$/, 'stones_e'], [/^rg_ditch_cracked\.dds$/, 'det_ditch'],
    // v4b: maestros APROBADOS del piloto 4 (REVISION_CLAUDE_PILOTO4.md). v4a era copia de v3.
    [/^rg_west_dry_v4b\.dds$/, 'det_road'], [/^rg_west_dry_nm_v4b\.dds$/, 'nm_road'], [/^rg_east_dry_v4b\.dds$/, 'det_road_e'], [/^rg_east_dry_nm_v4b\.dds$/, 'nm_road_e'], [/^rg_detail_compacto_v4b\.dds$/, 'det_road_detail'], [/^rg_ditch_cracked_v4b\.dds$/, 'det_ditch'],
    // v4a (rechazado): se conservan los nombres pero ya no mandan sobre las v3.
    [/^rg_west_dry_v4a\.dds$/, 'det_road'], [/^rg_west_dry_nm_v4a\.dds$/, 'nm_road'], [/^rg_track_compacted_v4a\.dds$/, 'det_track'], [/^rg_detail_compacto_v4a\.dds$/, 'det_road_detail'], [/^rg_ditch_cracked_v4a\.dds$/, 'det_ditch'],
    [/^rg_bank_soil\.dds$/, 'bank'], [/^rg_edge_vegetation(_v\d+)?\.dds$/, 'det_grass'], [/^rg_(rut_deep|ditch_cracked)\.dds$/, 'none', 'NO aprobado en la Etapa 2 (foto fuente insuficiente): no se usa en producción'],
    // Fase 2: mapas empaquetados R=AO, G=Rugosidad, B=Altura. Antes caían en la regla genérica rg_* → 'none' y no se usaban.
    // Los mapas *_ao_rough_h son exclusivamente diagnósticos: no tienen rol ORM validado.
    [/^rg_[a-z0-9_]+\.dds$/, 'none', 'material de la biblioteca de Río Grande sin rol directo en el generador'],
    [/^(ground|penkka|risteys|road_plate)_?\d*_?(diff|mask|nm)?\./, 'none', 'pintada para el mapa de otro tramo'], [/^(otpo|otpt|ttpo|postilaatikot|sahkopla|katos|kanniranni|merkit|lidi3d|nauha|fence|punto|blank|collision|jarvi|nm\.|penkka_diff)/, 'none', 'objeto o atlas (no es suelo)'],
    [/_nm\b|_nm\.|normal/, 'none', 'mapa de normales (va con su textura)'], [/^grass_02\./, 'grass'], [/^ruoho_p01\./, 'side_a'], [/^metsa_google\./, 'forest'], [/^ruoho_p02\./, 'side_c'], [/^(ruoho_0[123]|grass_0\d|pelto|kulunut)/, 'det_grass'], [/^(metsa|mustikka)/, 'det_forest'], [/^(maasto|ruoho_p02)/, 'det_dirt'],
    [/^(kallio6?|kivet)\./, 'det_rock'], [/^(sora|gravel_\d+_detail|rajatievix_detail)\./, 'det_road'], [/^oja\./, 'det_ditch'], [/^(tienpenkka|ojanpenkka|ruotsipenkka|kallioleikkaus)/, 'bank'],
    [/^(rajatievix|rajatievix_kumpu)\.dds$/, 'road_strip'], [/^rajatievix_sora\.dds$/, 'road_loose'], [/^(rajatievix_2kuoppa|road_)/, 'none', 'camino con pozos pintados en lugares fijos (no coincidirían con los pozos reales de la malla)'], [/^(treewall|mantymetsaa|horisontti)/, 'none', 'fondo de bosque boreal (pino/abeto, no lenga)'], [/^(lapinakyva_jarrutus)/, 'brake'], [/^(vesi|pohja)/, 'none', 'agua / base lejana']],
  // la mejor de cada rol cuando hay varias (orden de preferencia por nombre)
  PREF: { nm_road: ['rg_west_dry_nm_v4b', 'rg_west_dry_nm_v4a', 'rg_west_dry_nm'], nm_road_e: ['rg_east_dry_nm_v4b', 'rg_east_dry_nm'], det_road_e: ['rg_east_dry_v4b', 'rg_east_dry'], det_road_detail: ['rg_detail_compacto_v4b', 'rg_detail_compacto_v4a'], det_track: ['rg_track_compacted', 'rg_track_compacted_v4a'], det_loose: ['rg_gravel_loose'], det_berm: ['rg_shoulder_berm'], stones_e: ['rg_stones_east'], det_grass: ['rg_edge_vegetation_v2', 'rg_edge_vegetation', 'ruoho_02', 'grass_01', 'ruoho_03', 'ruoho_01', 'grass_02', 'pelto', 'kulunut'], det_forest: ['mustikkapohja2', 'metsa_google', 'mustikka4_metsa', 'mustikkapohja4', 'metsa_02'], det_dirt: ['rg_tire_loose_soil', 'maasto_02', 'maasto_01', 'ruoho_p02'], det_rock: ['rg_shoulder_berm', 'kallio.', 'kallio6', 'kivet'], det_road: ['rg_west_dry_v4b', 'rg_west_dry_v4a', 'rg_west_dry', 'gravel_01_detail', 'rajatievix_detail', 'sora'], det_ditch: ['rg_ditch_cracked_v4b', 'rg_ditch_cracked_v4a', 'oja'], bank: ['rg_bank_soil', 'tienpenkka_4', 'tienpenkka_7', 'tienpenkka_6', 'ojanpenkka4', 'ojanpenkka'], road_strip: ['rajatievix.', 'rajatievix_kumpu'] },
  classify(it) {
    const n0 = it.name.toLowerCase().replace(/^.*[\\/]/, ''); for (const [re, role, why] of this.LIBNAMES) if (re.test(n0)) { it.why = why || ''; return role; }
    const n = it.name.toLowerCase(), s = this.stats(it.cv), big = Math.max(it.cv.width, it.cv.height) >= 1024, green = s.g > s.r * 1.04 && s.g > s.b * 1.1;
    if (/nrm|normal|_nm\b|_n\./.test(n) || (s.b > 200 && Math.abs(s.r - 128) < 30 && Math.abs(s.g - 128) < 30)) return 'nm_road';
    if (s.alpha > 0.05 || /mask|plate|atlas|sign|logo|tga_/.test(n) || it.cv.width / it.cv.height > 3 || it.cv.height / it.cv.width > 3) return 'none';
    if (big) return /grass|pasto|hierba/.test(n) || green ? 'det_grass' : 'det_road';
    if (/fell|forest|bosque|needle|pine|pino|leaf|hoja/.test(n)) return 'forest';
    if (/background|dry|seco/.test(n)) return 'side_c';
    if (/ground|grass|pasto|field/.test(n) && it.cv.width >= 256) return 'grass';
    return 'none';
  },
  async add(files) {
    for (const f of files) { if (!/\.(dds|png|jpe?g|webp)$/i.test(f.name)) continue;
      try { const cv = await fileToCanvas(f, f.name); const it = { name: f.name, blob: f, cv }; it.role = this.classify(it); this.items = this.items.filter(i => i.name !== f.name); this.items.push(it); }
      catch (e) { log('No se pudo leer ' + f.name + ': ' + e.message); } }
    // si hay dos detalles de ripio, el más parejo va al camino y el otro a tierra/cuneta/bosque
    const dr = this.items.filter(i => i.role === 'det_road'); if (dr.length > 1 && !this.items.some(i => i.role === 'det_dirt')) { dr.sort((a, b) => this.stats(a.cv).sd - this.stats(b.cv).sd); dr.slice(1).forEach((i, k) => { i.role = k === 0 ? 'det_dirt' : 'none'; }); }
    for (const k of ['grass', 'side_a', 'forest', 'side_c']) { const l = this.items.filter(i => i.role === k); if (l.length > 1 && k === 'grass' && !this.items.some(i => i.role === 'side_a')) l[1].role = 'side_a'; l.slice(k === 'grass' ? 2 : 1).forEach(i => { i.role = 'none'; }); }
    this.changed();
  },
  changed() { this.stamp++; DETAIL.reset(); for (const k in ORM_CACHE) delete ORM_CACHE[k]; this.save(); this.apply(); this.render(); RGLIB.show(); refreshPreviewTextures(); },
  save() { LOCAL.put('pack', 'texpack', { on: this.pre ? !!this._prevOn : this.on, optin: true, rg: RGLIB.cfg, items: this.items.filter(i => !i.pre).map(({ name, role, blob }) => ({ name, role, blob })) }); }, // las del preset no se guardan acá (están en la caché de descargas)
  async load() {
    const v = await LOCAL.get('pack', 'texpack'); if (v && v.rg) Object.assign(RGLIB.cfg, v.rg); RGLIB.ui(); if (!v || !v.items || !v.items.length) { this.render(); return; }
    this.on = v.optin ? v.on === true : false; // por defecto, las texturas internas
    v.items = v.items.filter(i => /\.dds$/i.test(i.name || '')); // solo DDS: fotos guardadas antes no se usan
    for (const it of v.items) { try { it.cv = await fileToCanvas(it.blob, it.name); } catch (e) { it.cv = null; } }
    this.items = v.items.filter(i => i.cv); this.stamp++; this.apply(); this.render();
  },
  // colores base del pack (pasto, bosque, pasto seco): reemplazan las texturas de fábrica mientras el pack esté activo
  apply() {
    { const bk = this.on ? this.get('bank') : null; if (bk) { if (!TEX.bank || TEX.bank.__src !== bk) { const W0 = bk.width, H0 = bk.height, src = bk.getContext('2d').getImageData(0, 0, W0, H0).data, c = document.createElement('canvas'); c.width = H0; c.height = W0;
          const x = c.getContext('2d'), im = x.createImageData(H0, W0); for (let ny = 0; ny < W0; ny++) for (let nx = 0; nx < H0; nx++) { const si = ((H0 - 1 - nx) * W0 + ny) * 4, di = (ny * H0 + nx) * 4; im.data[di] = src[si]; im.data[di + 1] = src[si + 1]; im.data[di + 2] = src[si + 2]; im.data[di + 3] = 255; }
          x.putImageData(im, 0, 0); c.__src = bk; TEX.bank = c; } } else delete TEX.bank; } // abajo de la imagen (tierra) junto a la cuneta, arriba (pasto) lejos
    { const dc = this.on ? this.get('det_ditch') : null; if (dc) TEX.ditchcrack = dc; else delete TEX.ditchcrack; } // fondo de la cuneta: barro seco agrietado (foto 6896)
    const want = {}; if (this.on) { const g = this.get('grass'), a = this.get('side_a'), f = this.get('forest'), c = this.get('side_c');
      if (g) want.grass = g; if (a) want.side_a = a; if (f) { want.forest = f; want.side_b = f; } if (c) want.side_c = c; if (!a && g) want.side_a = g; }
    let grassCh = false;
    for (const k of new Set([...Object.keys(this.set), ...Object.keys(want)])) {
      if (want[k]) { if (TEX[k] !== this.set[k]) this.orig[k] = TEX[k]; const c = this.set[k] && this.set[k].__src === want[k] ? this.set[k] : Object.assign(scaleCanvas(want[k], 512), { __src: want[k] }); TEX[k] = this.set[k] = c; if (k === 'grass') grassCh = true; }
      else { if (TEX[k] === this.set[k] && this.orig[k]) TEX[k] = this.orig[k]; delete this.set[k]; delete this.orig[k]; if (k === 'grass') grassCh = true; }
    }
    if (grassCh) { TEX.verge = makeVergeTex(); TEX.ditchside = makeDitchTex(); }
  },
  render() {
    const host = $('#packList'); if (!host) return;
    $('#packOn').checked = this.on;
    host.innerHTML = this.items.length ? this.items.map((it, k) => packItemHtml(it, k, this.ROLES)).join('')
      : '<div class="mut">Sin texturas cargadas: se usan los detalles generados por la app.</div>';
    host.querySelectorAll('canvas[data-th]').forEach(c => c.getContext('2d').drawImage(this.items[+c.dataset.th].cv, 0, 0, 40, 40));
    host.querySelectorAll('select[data-role]').forEach(s => s.onchange = () => { const it = this.items[+s.dataset.role], r = s.value; if (r !== 'none') this.items.forEach(i => { if (i !== it && i.role === r) i.role = 'none'; }); it.role = r; this.changed(); });
    host.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { this.items.splice(+b.dataset.del, 1); this.changed(); });
  },
};

// ---------- Fase 2: consumo de mapas AO/Rugosidad/Altura (R/G/B) en el visor 3D ----------
// Sólo cambia la vista previa: los exportadores AC (KN5) y RBR (OBJ/DDS) mantienen sus formatos y slots actuales.
// Convención documentada en docs/PBR_VEGETATION_PHASE_2.md: R = AO, G = rugosidad, B = altura (bump).
// El mosaico es aproximado (2 m por baldosa en el pack de Río Grande); no pretende medir el terreno.
function ormRoleFor(k, isEast) {
  if (/^rs_/.test(k)) return { role: isEast ? 'orm_road_e' : 'orm_road', repeat: [4.5, 40], track: true };
  if (k === 'loose') return { role: 'orm_loose', repeat: [1, 1] };
  if (k === 'gravel' || k === 'clay') return { role: 'orm_road', repeat: [1, 1] };
  return null;
}
function ormChannelData(src, w, h, ch) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) { const v = src[i * 4 + ch]; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
function ormCanvas(role, ch) {
  const key = role + ':' + ch + ':' + PACK.stamp; if (ORM_CACHE[key] !== undefined) return ORM_CACHE[key];
  const src = PACK.get(role); if (!src) return (ORM_CACHE[key] = null);
  const n = 256, s = scaleCanvas(src, n), d = s.getContext('2d').getImageData(0, 0, n, n).data;
  const c = document.createElement('canvas'); c.width = c.height = n;
  c.getContext('2d').putImageData(new ImageData(ormChannelData(d, n, n, ch), n, n), 0, 0);
  return (ORM_CACHE[key] = c);
}
function ormTexture(role, ch, repeat) {
  const cv = ormCanvas(role, ch); if (!cv || !THREE.CanvasTexture) return null;
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
function pvDispose(mat) {
  if (!mat) return;
  // Fase 2.1: se liberan también las texturas de uniforms (detR/G/B/A, máscara, detTrackAO), no sólo los slots del material.
  const owned = mat.userData && mat.userData.pvTex;
  if (owned) { for (const t of Array.from(owned)) pvReleaseTex(mat, t); owned.clear(); }
  if (mat.dispose) { try { mat.dispose(); } catch (e) { } }
}
(function initPack() {
  if (!$('#packFiles')) return; RGLIB.bind();
  const dds = l => [...l].filter(f => /\.dds$/i.test(f.name)); // solo texturas DDS (no fotos)
  const load = async l => { const f = dds(l); if (!f.length) return; await PACK.add(f); PACK.on = true; $('#packOn').checked = true; PACK.changed(); // si cargás una biblioteca es para usarla
    const used = PACK.items.filter(i => i.role !== 'none').length; log(`Biblioteca: ${PACK.items.length} texturas leídas, ${used} en uso (camino, taludes, terreno, banquinas). Volvé a generar el tramo para que entren en la pista y en el .kn5.`, 'ok'); };
  $('#packFiles').onchange = async e => { await load(e.target.files); e.target.value = ''; };
  $('#packDir').onchange = async e => { await load(e.target.files); e.target.value = ''; };
  $('#packOn').onchange = () => { PACK.on = $('#packOn').checked; PACK.changed(); };
  $('#packClear').onclick = () => { PACK.items = []; PACK.changed(); };
  $('#mlDetail').onchange = () => refreshPreviewTextures();
  PACK.load();
})();


// ---------- Opciones ----------
// FASE3 (UX): número de un campo acotado a los min/max del template (UI_RANGOS, ui_v2.js). Vacío o inválido = el valor por
// defecto del campo (antes daba 0: ancho 0 m, suavizado 0…); fuera de rango = el límite (antes pasaba tal cual: margen 5000 m).
function numCtl(id, def) { const el = typeof document !== 'undefined' ? $('#' + id) : null; if (!el) return def;
  const d0 = el.defaultValue !== '' && isFinite(+el.defaultValue) ? +el.defaultValue : def;
  if (typeof UI_RANGOS === 'undefined') { const v = +el.value; return el.value !== '' && isFinite(v) ? v : d0; }
  const x = UI_RANGOS.acotar(el.value, { min: el.min, max: el.max, def: d0 }); return x.valor == null ? def : x.valor; }
function opt() {
  return {
    name: $('#tname').value.trim() || 'Mi pista', width: numCtl('width', 7), surface: $('#surface').value,
    lines: $('#lines').checked, margin: numCtl('margin', 150), res: +$('#res').value, hSmooth: numCtl('hsmooth', 40),
    z: +$('#zoom').value, pits: Math.max(1, Math.min(24, +$('#pits').value | 0)), closed: $('#closed').checked, zones: !!($('#rallyZones') && $('#rallyZones').checked), objects: AUTO_OBJ() && (!$('#objects') || $('#objects').checked), water: !$('#water') || $('#water').checked, bridgeRamp: $('#bridgeRamp') ? $('#bridgeRamp').value : 'steep', autoWidth: !$('#autoWidth') || $('#autoWidth').checked, edgeFix: !$('#edgeFix') || $('#edgeFix').checked, realTex: 'none', roadTex: !$('#roadTex') || $('#roadTex').checked, clay: $('#clay') ? ($('#clay').value === 'auto' ? 'auto' : +$('#clay').value) : 'auto', gpsAlt: !$('#gpsAlt') || $('#gpsAlt').checked, fences: !AUTO_OBJ() ? 'none' : $('#fences') ? $('#fences').value : 'auto',
    autoBank: Math.max(0, Math.min(20, +$('#autobank').value || 0)),
    snow: $('#snow').checked, snowAlt: numCtl('snowAlt', 2500), snowRoad: $('#snowRoad').checked,
    veg: $('#veg').checked, density: +$('#density').value, treeHit: $('#treeHit').checked,
    treeClear: numCtl('treeClear', 0.8), forest: $('#forest').value,
    treeLean: $('#treeLean') ? +$('#treeLean').value || 0 : 0, usnea: $('#usnea') ? +$('#usnea').value || 0 : 0, // 09/12: viento y barba de viejo
    castor: $('#castor') ? +$('#castor').value || 0 : 0,
    ditch: $('#ditch') ? $('#ditch').value : 'none', autoMargin: !!($('#autoMargin') && $('#autoMargin').checked), freeImg: false, autoRefs: false, rocks: +$('#rocks').value, autoObj: AUTO_OBJ(),
  };
}
// 09/12 (Lucas): el generador pone SOLO árboles y piso; carteles, piedras al costado, troncos caídos/cortados, alambrados,
// casas y tranqueras los pone el usuario a mano (Objetos). Esta casilla (apagada por defecto) vuelve al reparto automático viejo.
function AUTO_OBJ() { return !!($('#autoObj') && $('#autoObj').checked); }
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'pista';
$('#snow').onchange = () => $('#snowOpts').style.display = $('#snow').checked ? '' : 'none';

// ---------- Generación ----------
$('#gen').onclick = () => generate().catch(e => { log('Error: ' + e.message, 'err'); console.error(e); busy(false); });
function busy(b) { $('#gen').disabled = b; document.querySelectorAll('#editor button').forEach(x => x.disabled = b); }

function dataKey(o) {
  return JSON.stringify(S.mode === 'route' ? ['r', S.routeGeom, o.margin, o.z, o.closed, $('#demSrc') ? $('#demSrc').value : 'auto'] : ['a', S.rectBounds && [S.rectBounds.getSouth(), S.rectBounds.getWest(), S.rectBounds.getNorth(), S.rectBounds.getEast()], S.ways && S.ways.length, o.z]);
}

// ---------- PRESETS DE PISO (Etapa 6 · borrador) ----------
// Manifiesto medido de los PNG *_ao_rough_h. No afirma qué canal es AO/rugosidad/altura:
// declara estadísticas reales y que AC no tiene slots verificados para usarlos como PBR.
const AO_ROUGH_MANIFEST = /*AO_MANIFEST*/null;

// Los mapas *_ao_rough_h se consumen solo como diagnóstico verificable: se leen sus píxeles,
// se miden R/G/B y se comparan con el manifiesto. Nunca se convierten en AO/roughness/height.
// La lógica vive en src/recon/ao_diagnostic.js para poder probar el flujo real del preset.
function reportAoRoughH(got) { return Recon.reportAoRoughH(got, AO_ROUGH_MANIFEST, log); }

// "Ripio – Río Grande (Tierra del Fuego)": se elige solo cuando el centro del camino cae en su zona (PROVISIONAL, ver presets/pisos/ripio_rio_grande/preset.json).
// En esa zona es estepa: sin árboles (salvo que el usuario elija otra densidad a mano).
const PRESETS = { list: { ripio_rio_grande: { nombre: 'Ripio – Río Grande (Tierra del Fuego)', zona: { s: -54.10, n: -53.45, w: -68.70, e: -67.30 }, arboles: 0,
    texturas: ['rg_bank_soil', 'rg_ditch_cracked', 'rg_east_dry', 'rg_east_dry_ao_rough_h', 'rg_east_dry_nm', 'rg_edge_vegetation', 'rg_edge_vegetation_v2', 'rg_gravel_loose', 'rg_gravel_loose_ao_rough_h',
      'rg_rut_deep', 'rg_shoulder_berm', 'rg_stones_east', 'rg_tire_loose_soil', 'rg_track_compacted', 'rg_track_compacted_ao_rough_h', 'rg_west_dry', 'rg_west_dry_ao_rough_h', 'rg_west_dry_nm',
      'rg_west_dry_v4b', 'rg_west_dry_nm_v4b', 'rg_detail_compacto_v4b', 'rg_east_dry_v4b', 'rg_east_dry_nm_v4b', 'rg_ditch_cracked_v4b',
      'rg_west_dry_v4a', 'rg_west_dry_nm_v4a', 'rg_track_compacted_v4a', 'rg_detail_compacto_v4a', 'rg_ditch_cracked_v4a'] } },
  // Texturas del preset (PNG en presets/pisos/<id>/texturas, guardadas con Git LFS). GitHub Pages no sirve archivos LFS, así que se bajan de
  // media.githubusercontent.com (rama main) la primera vez y quedan en la caché del navegador: después salen de la compu.
  // Si cargaste tu propia biblioteca rg_*.dds en "Pack local", manda la tuya y el preset no carga nada.
  REPO_MEDIA: 'https://media.githubusercontent.com/media/lucasbarria/generador-de-pistas/main/',
  async texBlob(id, n) { const rel = `presets/pisos/${id}/texturas/${n}.png`, ok = b => b && b.size > 2000 && /^image\//.test(b.type || 'image/');
    if (/^https?:$/.test(location.protocol) && !/github\.io$/.test(location.hostname)) { try { const r = await fetch(rel); if (r.ok) { const b = await r.blob(); if (ok(b)) return b; } } catch (e) { } } // copia local del repo (con LFS)
    const b = await LOCAL.fetchBlob(this.REPO_MEDIA + rel); if (!ok(b)) throw new Error('no es una imagen'); return b; },
  async loadTex(id) {
    const P = id && this.list[id], mine = PACK.items.some(i => !i.pre && /^rg_/i.test(i.name.replace(/^.*[\\/]/, '')));
    if (!P || !P.texturas || mine) { // sin preset, o con tu biblioteca: saco las del preset si habían quedado
      if (PACK.items.some(i => i.pre)) { PACK.items = PACK.items.filter(i => !i.pre); PACK.on = PACK._prevOn ?? PACK.on; PACK.pre = null; PACK.changed(); }
      if (P && mine) log(`Texturas: uso tu biblioteca rg_*.dds del Pack local (no las del preset).`); return; }
    if (PACK.pre === id && PACK.items.some(i => i.pre)) { if (!PACK.on) { PACK.on = true; PACK.changed(); } return; }
    log(`Texturas del preset "${P.nombre}": cargando ${P.texturas.length} (la primera vez se bajan de GitHub, ~35 MB; después salen de la caché)…`);
    const got = []; let fail = 0;
    await Promise.all(P.texturas.map(async n => { try { const cv = await fileToCanvas(await this.texBlob(id, n), n + '.png'); got.push({ name: n + '.dds', sourceName: n + '.png', cv, pre: true }); } catch (e) { fail++; console.warn('preset', n, e); } }));
    if (got.length) reportAoRoughH(got);
    if (!got.length) { log(`No se pudieron cargar las texturas del preset (sin conexión con GitHub): se usan las generadas por la app.`, 'err'); return; }
    if (PACK.pre == null) PACK._prevOn = PACK.on;
    PACK.items = PACK.items.filter(i => !i.pre && !got.some(g => g.name === i.name)).concat(got.map(it => Object.assign(it, { role: PACK.classify(it) })));
    PACK.pre = id; PACK.on = true; PACK.changed();
    log(`Texturas del preset: ${got.length} cargadas${fail ? `, ${fail} fallaron` : ''} (${got.filter(i => i.role !== 'none').length} en uso).`, fail ? '' : 'ok'); },
  inZone(z, la, lo) { return la >= z.s && la <= z.n && lo >= z.w && lo <= z.e; },
  pick() { const sel = $('#pisoPreset') ? $('#pisoPreset').value : 'auto'; if (sel !== 'auto') return sel === 'generico' ? null : sel;
    const G = S.routeGeom || []; if (G.length < 2) return null; const la = G.reduce((a, p) => a + p[0], 0) / G.length, lo = G.reduce((a, p) => a + p[1], 0) / G.length;
    for (const [id, P] of Object.entries(this.list)) if (this.inZone(P.zona, la, lo)) return id; return null; },
  async apply() { const id = this.pick(); this.cur = id;
    // Lucas 10/12: todo lo que no sea asfalto usa NUESTRAS texturas de piso en cualquier lugar (antes, fuera de la zona de Río Grande, salían las genéricas
    // y la vista 3D quedaba gris). Solo las texturas: las reglas medidas de bordes/cunetas siguen siendo de Río Grande (this.cur queda null afuera).
    const sel = $('#pisoPreset') ? $('#pisoPreset').value : 'auto', soloAsfalto = $('#surface') && $('#surface').value === 'asphalt';
    const texId = id || (sel === 'auto' && !soloAsfalto ? 'ripio_rio_grande' : null); this.texId = texId;
    if (!id && texId) log('Fuera de la zona de Río Grande: el piso de tierra, ripio, cuneta y banquina usa igual nuestras texturas (el asfalto, no).');
    try { await this.loadTex(texId); } catch (e) { log('Texturas del preset: ' + e.message, 'err'); } if (!id) { log('Preset de piso: genérico.'); return; } const P = this.list[id], d = $('#density');
    /* UX-003: el preset de zona ya no apaga los árboles; manda el usuario, después el bioma (auto = satélite tramo por tramo) */ if (d && P.arboles === 0 && !d.dataset.manual && +d.value > 0) zonaBanner(P); log(`Preset de piso: ${P.nombre}${$('#pisoPreset') && $('#pisoPreset').value === 'auto' ? ' (elegido solo por la zona)' : ''}. Estepa: ${d && d.value === '0' ? 'sin árboles' : 'árboles según lo elegido a mano'}.`); } };

// ---------- UX-005/010/015: estado de los controles según lo que existe de verdad ----------
function syncUI() { try {
  const hay = !!S.result; for (const id of ['openViewer', 'valBtn', 'viewSel']) { const b = $('#' + id); if (b) { b.disabled = !hay; b.title = hay ? (b.dataset.t0 || b.title) : 'Primero generá la pista'; if (hay && !b.dataset.t0) b.dataset.t0 = b.title; } }
  { const cv = $('#cunVar'); if (cv && typeof PRESETS !== 'undefined') { const rg = (PRESETS.pick && PRESETS.pick()) === 'ripio_rio_grande'; cv.disabled = !rg; const lb = cv.closest('label'); if (lb) { lb.style.opacity = rg ? '' : '0.5'; lb.dataset.why = rg ? '' : 'Solo en el piso medido de Río Grande: fuera de esa zona las variantes de cuneta no existen.'; if (!rg) lb.title = lb.dataset.why; } } }
  const ao = AUTO_OBJ(); for (const id of ['objects', 'fences']) { const el = $('#' + id); if (el) { el.disabled = !ao; const lb = el.closest('label'); if (lb) lb.style.opacity = ao ? '' : '0.5'; } }
  document.body.classList.toggle('v3d', !!($('#viewer') && $('#viewer').style.display !== 'none' && $('#viewer').style.display !== ''));
} catch (e) { } }
if (typeof document !== 'undefined') setInterval(syncUI, 500);
// ---------- Variante 1·2·3 (Lucas 10/12): una sola elección en lugar de tres semillas ----------
function aplicarVariante() { const v = $('#variante') ? +$('#variante').value || 1 : null; if (v == null) return;
  for (const id of ['wearSeed', 'bordeSeed', 'envSem']) { const el = $('#' + id); if (el) el.value = String(v); } try { RELIEF.SD = v; } catch (e) { } }
// ---------- Bioma automático por la zona del tramo (Lucas 10/12): sin elegir a mano ----------
function zonaDelTramo() { const G = S.routeGeom || []; if (G.length < 2) return null;
  const la = G.reduce((a, p) => a + p[0], 0) / G.length, lo = G.reduce((a, p) => a + p[1], 0) / G.length;
  if (la < -52.6 && la > -55.2 && lo > -68.8 && lo < -63.5) return { id: 'tdf', nombre: la < -54.0 ? 'Tierra del Fuego (bosque)' : 'Tierra del Fuego (norte, estepa)', la, lo };
  if (la < -39 && lo < -63) return { id: 'pat', nombre: 'Patagonia', la, lo };
  return { id: 'otra', nombre: 'Fuera de Patagonia', la, lo }; }
function autoRegion() { if (!$('#biome') || $('#biome').value !== 'auto') return; const z = zonaDelTramo(); if (!z) return;
  const set = (id, v) => { const el = $('#' + id); if (el && !el.dataset.manual) el.value = v; };
  set('castor', z.id === 'tdf' ? '1' : '0'); set('usnea', z.id === 'otra' ? '0' : '1'); set('treeLean', z.id === 'otra' ? '0' : '1');
  const msg = `Zona detectada: ${z.nombre}. Árboles, piso y costados los decide el satélite tramo por tramo.`;
  if ($('#biomeInfo')) $('#biomeInfo').textContent = msg; if ($('#zonaInfo')) $('#zonaInfo').textContent = msg; log(msg); }
for (const id of ['castor', 'usnea', 'treeLean', 'density']) { const el = typeof document !== 'undefined' && $('#' + id); if (el) el.addEventListener('change', ev => { if (ev.isTrusted) el.dataset.manual = '1'; }); }

// UX-003: la zona avisa en lugar de pisar en silencio (Río Grande = estepa sin árboles)
function zonaBanner(P) { const host = $('#zonaInfo'); if (!host) return; let b = $('#zonaBanner'); if (!b) { b = document.createElement('div'); b.id = 'zonaBanner'; b.setAttribute('role', 'status'); b.style.cssText = 'margin:6px 0;padding:6px 8px;border-radius:6px;background:#3a3216;font-size:12px'; host.after(b); }
  b.innerHTML = `La zona de ${P.nombre} usa piso de estepa (sin árboles). <button type="button" class="b" id="zbKeep">Mantener árboles del paisaje</button> <button type="button" class="b" id="zbSteppe">Usar estepa</button>`;
  $('#zbKeep').onclick = () => { const d = $('#density'); d.dataset.manual = '1'; d.dataset.origen = 'usuario'; b.remove(); log('Se mantienen los árboles.'); };
  $('#zbSteppe').onclick = () => { const d = $('#density'); d.value = '0'; d.dataset.manual = '1'; d.dataset.origen = 'zona'; d.dispatchEvent(new Event('change', { bubbles: true })); b.remove(); log('Estepa: sin árboles. Tocá «Generar pista» para aplicarlo.'); };
  log(`La zona de ${P.nombre} usa piso de estepa (sin árboles). Los árboles se mantienen salvo que elijas «Usar estepa».`, 'warn'); }

// ---------- UX-007: «Volver a los valores por defecto» desde la configuración real, con resumen y deshacer ----------
const RESET_SKIP = new Set(['tname', 'mlyToken', 'reconName', 'reconReviewer', 'variante']);
function resetDefaults() {
  const prev = [], cambios = [];
  document.querySelectorAll('aside input[id], aside select[id], section input[id], section select[id]').forEach(el => {
    if (RESET_SKIP.has(el.id) || SECRET_INPUT(el.id, el) || el.type === 'file' || el.type === 'button') return;
    const cur = el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value;
    let def; if (el.type === 'checkbox' || el.type === 'radio') def = el.defaultChecked; else if (el.tagName === 'SELECT') { const o = [...el.options].find(o => o.defaultSelected) || el.options[0]; def = o ? o.value : el.value; } else def = el.defaultValue;
    if (String(cur) === String(def) && !el.dataset.manual) return;
    prev.push([el, cur, el.dataset.manual, el.dataset.origen]); if (String(cur) !== String(def)) cambios.push(el.id);
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = def; else el.value = def; delete el.dataset.manual; el.dataset.origen = 'auto';
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  if ($('#biome')) applyBiome($('#biome').value, true);
  log(cambios.length ? `Valores por defecto: ${cambios.length} cambio(s) (${cambios.slice(0, 12).map(nombreCtl).join(', ')}${cambios.length > 12 ? '…' : ''}). El nombre, el token y el recorrido no se tocan.` : 'Ya estaba todo en los valores por defecto.');
  if (prev.length) { const u = document.createElement('button'); u.className = 'b'; u.textContent = 'Deshacer el reset'; u.onclick = () => { for (const [el, v, m, o] of prev) { if (el.type === 'checkbox' || el.type === 'radio') el.checked = v; else el.value = v; if (m) el.dataset.manual = m; if (o) el.dataset.origen = o; el.dispatchEvent(new Event('change', { bubbles: true })); } u.remove(); log('Reset deshecho.'); }; try { logEl().after(u); setTimeout(() => u.remove(), 30000); } catch (e) { } }
  return cambios; }
// FASE3 (UX): al salir de un campo numérico del panel con min/max, si quedó fuera de rango o ilegible se lleva al límite (o al
// valor por defecto) y se avisa en el log, en lugar de mandar a la generación un número que no sirve. Fase de captura: los
// manejadores propios del campo (entorno, sectores rg_*, perfiles de luz) ya ven el valor corregido. Vacío = «automático»: no se toca.
function rangoCampo(el) { return { min: el.min, max: el.max, def: el.defaultValue !== '' && isFinite(+el.defaultValue) ? +el.defaultValue : null }; }
if (typeof document !== 'undefined') document.addEventListener('change', ev => { const el = ev.target;
  if (!el || el.tagName !== 'INPUT' || el.type !== 'number' || typeof UI_RANGOS === 'undefined' || !el.closest || !el.closest('aside')) return;
  const malo = !!(el.validity && el.validity.badInput); if (el.min === '' && el.max === '' && !malo) return;
  const r = rangoCampo(el), res = malo ? { valor: r.def, motivo: 'invalido' } : UI_RANGOS.acotar(el.value, r);
  if (!res.motivo || res.motivo === 'vacio' || res.valor == null) return;
  const nom = nombreCtl(el.id) !== el.id ? nombreCtl(el.id) : (el.title || el.placeholder || el.id).replace(/[:(].*$/, '').trim();
  const txt = el.value; el.value = String(res.valor); log(UI_RANGOS.aviso(nom, txt, r, res), 'warn'); }, true);
if (typeof document !== 'undefined' && $('#resetDefaults')) $('#resetDefaults').onclick = () => { if (confirm('¿Volver los controles a los valores por defecto? (Se puede deshacer)')) resetDefaults(); };

// ---------- UX-013/030: accesibilidad básica (cargas de archivo con teclado, nombres accesibles, estados anunciados) ----------
const ICON_NAMES = { mapBtn: 'Mostrar el mapa', profBtn: 'Perfil de alturas', helpBtn: 'Ayuda de controles', edUndoB: 'Deshacer', edRedoB: 'Rehacer', vhelpX: 'Cerrar ayuda', vpMin: 'Minimizar panel', gpsRefClear: 'Quitar el GPX de referencia', envSemRnd: 'Semilla al azar' };
function a11yPass(root) { try {
  (root || document).querySelectorAll('label.b:not([data-a11y]), label.gpsbtn:not([data-a11y])').forEach(lb => { lb.dataset.a11y = 1; const f = lb.querySelector('input[type=file]'); if (!f) return;
    lb.tabIndex = 0; lb.setAttribute('role', 'button'); lb.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); f.click(); } }); });
  (root || document).querySelectorAll('button:not([data-a11y])').forEach(b => { b.dataset.a11y = 1; if (b.getAttribute('aria-label')) return; const txt = (b.textContent || '').replace(/[^\p{L}\p{N}]+/gu, ''); if (txt.length >= 2) return;
    const n = ICON_NAMES[b.id] || b.title || (b.id ? b.id : ''); if (n) b.setAttribute('aria-label', n.slice(0, 80)); });
  (root || document).querySelectorAll('input:not([type=hidden]):not([data-a11y]), select:not([data-a11y]), textarea:not([data-a11y])').forEach(el => { el.dataset.a11y = 1;
    if (el.closest('label') || el.getAttribute('aria-label') || (el.id && document.querySelector(`label[for="${el.id}"]`))) return;
    let n = el.title || el.placeholder || ''; if (!n) { const pv = el.previousElementSibling || el.parentElement; n = pv ? (pv.textContent || '').trim().slice(0, 60) : ''; } if (!n) n = el.id || 'campo'; el.setAttribute('aria-label', n); });
  const lg = $('#log'); if (lg && !lg.getAttribute('aria-live')) lg.setAttribute('aria-live', 'polite');
  const ri = $('#routeInfo'); if (ri && !ri.getAttribute('role')) ri.setAttribute('role', 'status');
} catch (e) { } }
if (typeof document !== 'undefined') { const go = () => { a11yPass(); new MutationObserver(() => { clearTimeout(a11yPass.t); a11yPass.t = setTimeout(() => a11yPass(), 300); }).observe(document.body, { childList: true, subtree: true }); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : go(); }
async function generate() {
  logEl().innerHTML = ''; busy(true);
  if (!(await uiAssetsOk())) { busy(false); return; }
  try { await photoReady; } catch (e) { uiAssetError(e); busy(false); return; }
  try { await MATLIB.apply(); renderLibInfo(); } catch (e) { console.warn('biblioteca', e); }
  try { await REFS.load(); } catch (e) { }
  if (S.mode === 'route' && S.routeGeom && S.routeGeom.length > 1) { const km = routeLen(); kmCheck(km);
    if (km > MAX_KM) throw new Error(`El recorrido mide ${km.toFixed(1)} km y el máximo es ${MAX_KM} km por tramo: más largo, el navegador se queda sin memoria y se tilda. Acortalo o dividilo en dos tramos.`);
    largoSet(km); if (km > WARN_KM) log(`Tramo largo (${km.toFixed(1)} km): perfil liviano (costados 256×4096, piedritas y matas 3D al 40 %). Puede tardar unos ${Math.ceil(km * 0.25)} min en generar y más en exportar. No cierres la pestaña.`); }
  else largoSet(0);
  aplicarVariante(); autoRegion();
  await PRESETS.apply();
  const o = opt(), key = dataKey(o);
  if (!S.base || S.base.key !== key) await fetchBase(o, key);
  else log('Mismo recorrido: reutilizo la elevación descargada.');
  await rebuild(false);
  busy(false);
}

async function fetchBase(o, key) {
  let s, w, n, e;
  if (S.mode === 'route') {
    if (!S.routeGeom || S.routeGeom.length < 2) throw new Error('Marcá al menos dos puntos del recorrido.');
    const lats = S.routeGeom.map(p => p[0]), lons = S.routeGeom.map(p => p[1]);
    const padLat = (o.margin + 60) / 111320, padLon = padLat / Math.cos(lats[0] * D2R);
    s = Math.min(...lats) - padLat; n = Math.max(...lats) + padLat; w = Math.min(...lons) - padLon; e = Math.max(...lons) + padLon;
  } else {
    if (!S.rectBounds) throw new Error('Dibujá la zona primero.');
    if (!S.ways) await loadWays();
    if (!S.ways.length) throw new Error('No hay calles en esa zona.');
    const b = S.rectBounds; s = b.getSouth(); n = b.getNorth(); w = b.getWest(); e = b.getEast();
  }
  let z = o.z; while (z > 10 && DEM.tileCount(s, w, n, e, z) > 500) z--;
  if (z !== o.z) log(`Zona grande: uso detalle de elevación z${z}.`);
  log(`Descargando elevación (${DEM.tileCount(s, w, n, e, z)} tiles)…`);
  DEM.lat0 = (s + n) / 2; { const T = PHYSG.ent('terreno'); DEM.smoothM = T && PHYSG.on('terreno') ? (+T.suavizado_modelo_m || 0) : 0; }
  await DEM.load(s, w, n, e, z);
  if (DEM.smoothed) log(`Elevación suavizada ${DEM.smoothed.m} m (quita los escalones del remuestreo del modelo de 30 m).`);
  if (DEM.used.cop || DEM.used.ter) log(`Elevación: ${DEM.used.cop ? `Copernicus GLO-30 en ${DEM.used.cop} tiles` : ''}${DEM.used.cop && DEM.used.ter ? ' y ' : ''}${DEM.used.ter ? `Terrarium (SRTM y otras) en ${DEM.used.ter}` : ''}. Ambos son modelos de ~30 m: el relieve general es real, el detalle chico no.`);
  if (DEM.spikes) log(`Elevación: se corrigieron ${DEM.spikes} picos erróneos del satélite.`);
  const lat0 = (s + n) / 2, lon0 = (w + e) / 2, P = Core.makeProj(lat0, lon0);
  let h0 = Infinity; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) h0 = Math.min(h0, DEM.sample(s + (n - s) * i / 20, w + (e - w) * j / 20));
  h0 = Math.floor(h0);
  // demOff (Etapa 5): desfase GPS ↔ modelo de elevación, corregido en el TERRENO (el eje conserva las alturas del GPS)
  const heightRaw = (x, y) => { const [la, lo] = P.inv(x, y); return DEM.sample(la, lo) - h0; }, height = (x, y) => heightRaw(x, y) - (S.base && S.base.demOff || 0) + microAt(x, y);
  const heightS = (x, y) => {
    let t = height(x, y) * 2, c = 2; const r = 10;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; t += height(x + Math.cos(a) * r, y + Math.sin(a) * r); c++; }
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; t += height(x + Math.cos(a) * r * 2, y + Math.sin(a) * r * 2) * 0.5; c += 0.5; }
    return t / c;
  };
  const [x0, y0] = P.fwd(s, w), [x1, y1] = P.fwd(n, e);
  const bbox = { minx: Math.min(x0, x1), miny: Math.min(y0, y1), maxx: Math.max(x0, x1), maxy: Math.max(y0, y1) };
  let pts = null, closed = false;
  if (S.mode === 'route') {
    pts = S.routeGeom.map(p => P.fwd(p[0], p[1]));
    closed = o.closed && pts.length > 2;
    if (closed) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) pts.pop(); }
  }
  if (S.base && S.base.mode === S.mode && S.edits.length && S.mode === 'route') log('El recorrido cambió: revisá que las ediciones sigan en el lugar correcto.', 'err');
  log('Leyendo tipo de suelo y vegetación…');
  try { await loadTiles(L.latLngBounds([s, w], [n, e]), 250); }
  catch (err) { log('No se pudo leer el tipo de suelo (' + err.message + '): el terreno va todo como pasto.', 'err'); }
  const landAt = (x, y) => { const [la, lo] = P.inv(x, y), [gx, gy] = ll2g(la, lo); return landAtG(gx, gy); };
  S.base = { key, mode: S.mode, P, h0, height, heightRaw, heightS, bbox, lat0, lon0, pts, closed, landAt, demOff: 0 };
}

// Subir/bajar un tramo: el tramo queda recto entre dos alturas ABSOLUTAS (no se suman al terreno, así su pendiente no se cuela).
// h = altura al inicio y h1 = altura al final, las dos medidas desde el terreno original en el INICIO del tramo:
// h1 = h (por defecto) → tramo horizontal, 0 %. Un desnivel distinto lo pone el usuario a mano.
function raiseSection(e, dist, h, hAt) {
  const n = h.length, total = dist[n - 1], L = e.d1 - e.d0;
  if (e.lv !== 2) { const h1o = e.h1 != null ? e.h1 : e.h; e.h1 = +(hAt(e.d1) + h1o - hAt(e.d0)).toFixed(3); e.lv = 2; } // ediciones viejas: misma altura final, nueva forma
  const base0 = hAt(e.d0), A = base0 + e.h, B = base0 + (e.h1 != null ? e.h1 : e.h), s = (B - A) / L;
  // transición = mezcla de la recta del tramo (prolongada) con el camino, con peso de 5.º grado: continua en altura,
  // pendiente y curvatura en los dos empalmes, y nunca sale del rango entre la recta y el camino (sin picos ni pozos inventados).
  // El largo pedido se alarga solo si el salto es grande: pendiente agregada ≤ 12 % y curvatura suave.
  const sm5 = t => t * t * t * (t * (t * 6 - 15) + 10);
  // D = salto de altura entre el extremo del tramo y el camino en ese punto
  // y M = diferencia de pendiente (el cambio de pendiente se reparte para que la curvatura no pase de 0,02 por metro)
  const slopeAt = d => (hAt(Math.min(total, d + 5)) - hAt(Math.max(0, d - 5))) / Math.max(1, Math.min(total, d + 5) - Math.max(0, d - 5));
  const len = (dN, yN, fUser) => { const D = Math.abs(hAt(dN) - yN), M = Math.abs(slopeAt(dN) - s);
    return Math.max(0.5, Math.min(300, Math.max(fUser, 1.875 * D / 0.12, Math.sqrt(5.8 * D / 0.012), 1.875 * M / 0.02))); };
  const fa = len(e.d0, A, Math.max(0.5, e.f0 != null ? e.f0 : 25)), fz = len(e.d1, B, Math.max(0.5, e.f1 != null ? e.f1 : 25));
  e._fa = fa; e._fz = fz; e._pct = s * 100;
  const out = h.slice();
  for (let i = 0; i < n; i++) { const d = dist[i];
    if (d >= e.d0 && d <= e.d1) out[i] = A + s * (d - e.d0);
    else if (d < e.d0 && d > e.d0 - fa) { const w = sm5(1 - (e.d0 - d) / fa); out[i] = h[i] + (A + s * (d - e.d0) - h[i]) * w; }
    else if (d > e.d1 && d < e.d1 + fz) { const w = sm5(1 - (d - e.d1) / fz); out[i] = h[i] + (B + s * (d - e.d1) - h[i]) * w; } }
  return out;
}
// GEO-07: salto con rampa de despegue real. Los saltos sin `forma` (o con una forma desconocida) siguen con la loma
// suavizada de siempre: es la forma POR DEFECTO de los saltos nuevos y la de los proyectos guardados (no cambia la pista).
// Formas opcionales (Fase 3: se eligen en el editor 3D):
//  'rampa'      rampa de entrada hasta un labio con pendiente y recepción cúbica que arranca con la pendiente rec.
//  'meseta'     igual que la rampa, con una meseta plana de `top` m entre el labio y la recepción (tabletop).
//  'progresiva' rampa con labio y recepción quíntica: llega al camino con pendiente Y curvatura cero (la compresión entra
//               de a poco, sin el escalón de curvatura al pie de la recepción cúbica).
// Parámetros (m y %): h = altura del labio, len = rampa de entrada, lip = pendiente del labio (%), land = recepción,
// rec = pendiente al empezar la recepción (%), top = meseta (m, solo 'meseta'; por defecto len / 4).
// Rampa: cúbica de Hermite que arranca tangente al camino y sube hasta el labio con la pendiente pedida (siempre cóncava:
// lip entre 1,5·h/len y 3·h/len; si se pide más empinado, la rampa se acorta). Recepción: baja del labio con la pendiente
// rec y llega al camino tangente; se alarga sola hasta que la curvatura no pase de SALTO_KMAX (quiebre ≤ 7 % cada 2 m).
const SALTO_KMAX = 0.035;
const SALTO_FORMAS = ['rampa', 'meseta', 'progresiva'];
function saltoGeo(e) {
  const prog = e.forma === 'progresiva';
  const h = Math.max(0, +e.h || 0), len0 = Math.max(1, +e.len || 24);
  let sLip = e.lip != null ? Math.max(0, +e.lip / 100) : 3 * h / len0; sLip = Math.max(sLip, 1.5 * h / len0);
  const len = Math.max(0.5, Math.min(len0, 3 * h / Math.max(1e-6, sLip)));
  // curvatura máxima de la recepción (cúbica: en las puntas; quíntica: se busca en 41 puntos)
  const q5 = (L, sL) => { const a1 = -sL * L; return [a1, -10 * h - 6 * a1, 15 * h + 8 * a1, -6 * h - 3 * a1]; };
  const kRec = prog ? (L, sL) => { const [, a3, a4, a5] = q5(L, sL); let m = 0; for (let k = 0; k <= 40; k++) { const u = k / 40; m = Math.max(m, Math.abs(6 * a3 * u + 12 * a4 * u * u + 20 * a5 * u * u * u)); } return m / (L * L); }
    : (L, sL) => Math.max(Math.abs(-6 * h + 4 * sL * L), Math.abs(6 * h - 2 * sL * L)) / (L * L);
  const sMax = prog ? 1.5 : 3; // la quíntica deja de bajar siempre (monótona) con más de 1,5·h/L de entrada
  const sRec = L => { const v = e.rec != null ? Math.abs(+e.rec) / 100 : 1.5 * h / L; return prog ? Math.max(0, Math.min(sMax * h / L, v)) : Math.max(1.5 * h / L, Math.min(3 * h / L, v)); };
  let land = Math.max(0.5, e.land != null ? +e.land : len0 * 0.3), sL = sRec(land);
  for (let k = 0; k < 200 && h > 0 && kRec(land, sL) > SALTO_KMAX; k++) { land *= 1.05; sL = sRec(land); }
  const top = e.forma === 'meseta' ? Math.max(0, e.top != null ? +e.top : len0 / 4) : 0;
  // 13/12 GEO-07: los valores efectivos ya no se escriben en la edición (antes _lip/_len/_land/_rec/_top quedaban en S.edits y se
  // guardaban en el proyecto solo por generar): van en g.ef y, para el editor, en la caché aparte de saltoEf.
  const ef = { lip: +(sLip * 100).toFixed(1), len: +len.toFixed(2), land: +land.toFixed(2), rec: +(sL * 100).toFixed(1), top: e.forma === 'meseta' ? +top.toFixed(2) : 0 };
  return { h, len, sLip, land, sL, top, prog, q: prog ? q5(land, sL) : null, ef };
}
// Valores efectivos de un salto con forma (labio y recepción en %, rampa, recepción y meseta en m) para mostrarlos. Caché por
// objeto de edición que se invalida sola si cambia un parámetro. null si el salto es la loma (sin forma).
const SALTO_EF = new WeakMap();
function saltoEf(e) {
  if (!e || !SALTO_FORMAS.includes(e.forma)) return null;
  const k = JSON.stringify([e.forma, e.h, e.len, e.lip, e.land, e.rec, e.top]), c = SALTO_EF.get(e);
  if (c && c.k === k) return c.v;
  const v = saltoGeo(e).ef; SALTO_EF.set(e, { k, v }); return v;
}
// Ediciones para guardar: sin los campos internos «_x» que dejó una versión anterior en los saltos (GEO-07).
function editsParaGuardar(E) { return (E || []).map(e => e && e.kind === 'jump' && Object.keys(e).some(k => k[0] === '_') ? Object.fromEntries(Object.entries(e).filter(([k]) => k[0] !== '_')) : e); }
function saltoAt(e, g, x) {
  if (!g) { // forma por defecto (y proyectos viejos): loma con smoothstep a los dos lados
    const ss = t => t * t * (3 - 2 * t), land = e.land != null ? e.land : e.len * 0.3;
    if (x <= 0 && x > -e.len) return e.h * ss(1 + x / e.len);
    if (x > 0 && x < land) return e.h * ss(1 - x / land);
    return 0; }
  if (x <= 0 && x > -g.len) { const t = 1 + x / g.len; return g.h * t * t * (3 - 2 * t) + g.sLip * g.len * t * t * (t - 1); }
  if (x > 0 && x <= g.top) return g.h; // meseta
  const xr = x - g.top;
  if (xr > 0 && xr < g.land) { const u = xr / g.land;
    if (g.prog) { const [a1, a3, a4, a5] = g.q; return g.h + u * (a1 + u * u * (a3 + u * (a4 + u * a5))); }
    return g.h * (2 * u * u * u - 3 * u * u + 1) - g.sL * g.land * u * (u - 1) * (u - 1); }
  return 0;
}
// GEO-06 (compatibilidad, Fase 3): ediciones que suman altura en offsetAt. Las de un proyecto guardado antes de GEO-06
// llegan marcadas con muestreo: 'estaciones' (migrarEdits) y se siguen aplicando como antes (cada 2 m): la pista guardada
// no cambia. Las nuevas (sin marca) van a la malla física de 0,5 m (offsetFinoAt).
const ED_OFFSET = new Set(['raise', 'bump', 'pothole', 'jump', 'rasante', 'cattle']);
function editFns(o, total, closed) {
  const wrap = (d, c) => { let x = d - c; if (closed && total) x = ((x + total / 2) % total + total) % total - total / 2; return x; };
  const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
  const ss = t => t * t * (3 - 2 * t);
  const inSec = (d, e) => d >= e.d0 && d <= e.d1;
  const JG = new Map(), jg = e => { if (!JG.has(e)) JG.set(e, SALTO_FORMAS.includes(e.forma) ? saltoGeo(e) : null); return JG.get(e); };
  const viejo = e => e.muestreo === 'estaciones'; // GEO-06: edición de un proyecto guardado antes de la malla fina
  // GEO-06: quiebres de las ediciones puntuales (la malla de la calzada pone una fila justo ahí: forma exacta)
  const md = d => (closed && total ? ((d % total) + total) % total : d), brk = [];
  for (const e of S.edits) { if (viejo(e)) continue;
    if (e.kind === 'cattle') { const half = (e.len || 2.6) / 2; for (const x of [-half - 0.6, -half, half, half + 0.6]) brk.push(md(e.d + x)); }
    else if (e.kind === 'jump' && jg(e)) { const g = jg(e); for (const x of [-g.len, 0, ...(g.top > 0 ? [g.top] : []), g.top + g.land]) brk.push(md(e.d + x)); }
  }
  const offset = (d, soloFino) => {
      let s = 0;
      for (const e of S.edits) {
        if (soloFino && viejo(e)) continue;
        if (e.kind === 'raise') {
          // punto: campana de radio r. Tramo: de h (inicio) a h1 (final) = pendiente, con transiciones f0 / f1 a cada lado
          // punto: campana de radio r. Los tramos se resuelven en levelApply (alturas absolutas, no sumadas al terreno)
          if (e.d1 - e.d0 < 1) s += e.h * bell(wrap(d, e.d0), e.r || 30);
        } else if (e.kind === 'bump') s += e.h * bell(wrap(d, e.d), e.len / 2);
        else if (e.kind === 'pothole') s -= e.h * bell(wrap(d, e.d), e.len / 2);
        else if (e.kind === 'jump') s += saltoAt(e, jg(e), wrap(d, e.d)); // rampa de entrada (len) hasta el labio y recepción (land)
        else if (e.kind === 'rasante') s += rasanteAt(e, wrap(d, e.d));
        else if (e.kind === 'cattle') {
          // guardaganado: foso poco profundo con bordes casi verticales (las barras se dibujan aparte)
          const x = Math.abs(wrap(d, e.d)), half = (e.len || 2.6) / 2;
          if (x < half + 0.6) s -= (e.h != null ? e.h : 0.08) * Math.min(1, (half + 0.6 - x) / 0.6);
        }
      }
      return s;
    };
  const hayViejas = S.edits.some(e => viejo(e) && ED_OFFSET.has(e.kind));
  return {
    offsetBreaks: brk,
    offsetAt: d => offset(d, false),
    ...(hayViejas ? { offsetFinoAt: d => offset(d, true) } : {}), // sin ediciones viejas: todas a la malla fina (igual que offsetAt)
    rutAt: d => (typeof RUTS !== 'undefined' ? RUTS.at(d) : PHOTOMAT.rutAt(d)),
    widthAt: d => { let w = S.autoW ? S.autoW(d) : o.width; for (const e of S.edits) if (e.kind === 'width' && inSec(d, e)) w = e.w; return w; },
    bankAt: (d, k) => { for (let i = S.edits.length - 1; i >= 0; i--) { const e = S.edits[i]; if (e.kind === 'bank' && inSec(d, e)) return e.abs ? { abs: e.deg } : e.deg; } return o.autoBank * Math.min(1, Math.abs(k) * 30); },
    surfaceAt: (d, h) => {
      for (let i = S.edits.length - 1; i >= 0; i--) { const e = S.edits[i]; if ((e.kind === 'surface' || (e.kind === 'piso' && e.road && e.road !== 'keep')) && inSec(d, e)) return e.kind === 'piso' ? e.road : e.key; }
      if (o.snow && o.snowRoad && h + S.base.h0 >= o.snowAlt) return 'SNOW';
      if (PHOTOMAT.rutZoneAt(d)) return 'MUD'; // huellones: barro resbaladizo
      const base = o.surface === 'auto' && S.autoSurf ? S.autoSurf(d) : o.surface === 'gravel' || o.surface === 'auto' ? 'GRAVEL' : 'ROAD';
      return floorKey(d, base);
    },
    smoothSecs: S.edits.filter(e => e.kind === 'smooth'),
    // sección transversal editada por tramo y lado: cuneta (m, 0 = sin cuneta), ancho de cuneta (×), banquina (m), talud (H:V)
    sectionAt: S.edits.some(e => e.kind === 'section') ? (d, sd) => {
      let out = null;
      for (const e of S.edits) { if (e.kind !== 'section' || (e.side === 'L' && sd < 0) || (e.side === 'R' && sd > 0)) continue;
        const x = d < e.d0 ? e.d0 - d : d > e.d1 ? d - e.d1 : 0, ramp = 6; if (x >= ramp) continue; const t = ss(1 - x / ramp);
        out = { t, ditch: e.ditch ?? null, wf: e.wf ?? null, berm: e.berm ?? null, talud: e.talud ?? null, alto: e.alto ?? null, eros: e.eros ?? null, suav: e.suav ?? null }; }
      return out; } : null,
    // aplanar y pendiente constante: reemplazan la altura del sector por una recta (horizontal o con pendiente),
    // con transiciones de 5.º grado a cada lado (continuas en altura, pendiente y curvatura) y una intensidad 0–1
    levelApply: S.edits.some(e => e.kind === 'flat' || e.kind === 'grade' || e.kind === 'lock' || (e.kind === 'raise' && e.d1 - e.d0 >= 1)) ? (dist, hs) => {
      let h = hs.slice(); const n = h.length;
      const hAt = d => { let i = 0, j = n - 1; while (j - i > 1) { const m = (i + j) >> 1; if (dist[m] <= d) i = m; else j = m; } const t = Math.max(0, Math.min(1, (d - dist[i]) / ((dist[j] - dist[i]) || 1))); return h[i] * (1 - t) + h[j] * t; };
      const sm5 = t => t * t * t * (t * (t * 6 - 15) + 10);
      for (const e of S.edits) {
        if (e.kind === 'raise' && e.d1 - e.d0 >= 1) { h = raiseSection(e, dist, h, hAt); continue; }
        if (e.kind !== 'flat' && e.kind !== 'grade') continue;
        let T0, g;
        if (e.kind === 'flat') { g = 0; T0 = e.ref === 'end' ? hAt(e.d1) : e.ref === 'avg' ? (() => { let a = 0, c = 0; for (let i = 0; i < n; i++) if (dist[i] >= e.d0 && dist[i] <= e.d1) { a += h[i]; c++; } return c ? a / c : hAt(e.d0); })() : e.ref === 'abs' ? e.h - (S.base ? S.base.h0 : 0) : hAt(e.d0); }
        else { T0 = hAt(e.d0); g = e.pct != null ? e.pct / 100 : (e.dh || 0) / Math.max(1, e.d1 - e.d0); }
        const k = Math.max(0, Math.min(1, e.k ?? 1)), out = h.slice(), fb = Math.max(2, e.f ?? 20);
        // la transición se alarga sola si el salto a absorber es grande: la pendiente agregada no pasa del 12 %
        const D0 = Math.abs(T0 - hAt(e.d0)) * k, D1 = Math.abs(T0 + g * (e.d1 - e.d0) - hAt(e.d1)) * k, fa = Math.max(fb, 1.875 * D0 / 0.12), fz = Math.max(fb, 1.875 * D1 / 0.12);
        e._fa = fa; e._fz = fz;
        for (let i = 0; i < n; i++) { const d = dist[i]; if (d < e.d0 - fa || d > e.d1 + fz) continue;
          const w = d < e.d0 ? sm5(1 - (e.d0 - d) / fa) : d > e.d1 ? sm5(1 - (d - e.d1) / fz) : 1;
          const tgt = T0 + g * (d - e.d0); out[i] = h[i] + (tgt - h[i]) * w * k; }
        h = out; }
      // puntos fijos: al final de todo, cada uno vuelve a su altura (al dato medido o a la que tenía al fijarlo) con una campana suave
      const locks = S.edits.filter(e => e.kind === 'lock');
      for (let pass = 0; pass < (locks.length > 1 ? 3 : 1); pass++) for (const e of locks) { const dl = e.h - hAt(e.d), r = e.r || 25; if (Math.abs(dl) < 1e-4) continue;
        for (let i = 0; i < n; i++) { const x = Math.abs(dist[i] - e.d); if (x < r) h[i] += dl * 0.5 * (1 + Math.cos(Math.PI * x / r)); } }
      return h;
    } : null,
    // perfiles por puntos de control: reemplazan la altura base (antes de saltos, lomadas, etc.)
    profileApply: (() => {
      const P = S.edits.filter(e => e.kind === 'profile' && e.pts && e.pts.length > 1).map(e => {
        const q = e.pts, n = q.length, ga = (q[1].h - q[0].h) / Math.max(1e-6, q[1].d - q[0].d), gz = (q[n - 1].h - q[n - 2].h) / Math.max(1e-6, q[n - 1].d - q[n - 2].d);
        return { e, f: Core.profileInterp(q, e.interp || 'pchip', e.vc || 30), b: Math.max(0.5, e.blend != null ? e.blend : 15), ga: q[0].gin != null ? q[0].gin : ga, gz: q[n - 1].gout != null ? q[n - 1].gout : gz };
      });
      if (!P.length) return null;
      return (d, h) => {
        for (const { e, f, b, ga, gz } of P) {
          const a = e.pts[0].d, z = e.pts[e.pts.length - 1].d; if (d < a - b || d > z + b) continue;
          let w = d < a ? 1 - (a - d) / b : d > z ? 1 - (d - z) / b : 1; w = w * w * (3 - 2 * w);
          // fuera de los extremos se sigue la pendiente del último tramo mientras se funde con el camino (sin escalones)
          const t = d < a ? e.pts[0].h - ga * (a - d) : d > z ? e.pts[e.pts.length - 1].h + gz * (d - z) : f(d);
          h = h * (1 - w) + t * w;
        }
        return h;
      };
    })(),
    shapeAt: S.edits.some(e => e.kind === 'shape') ? d => {
      let x = 0, y = 0;
      for (const e of S.edits) if (e.kind === 'shape') { const w = bell(wrap(d, e.d), e.r); x += e.dx * w; y += e.dy * w; }
      return [x, y];
    } : null,
  };
}

// ---------- Rasantes: crestas, valles, compresiones, depresiones y ondulaciones ----------
// x = distancia al centro. Aproximación (lenIn) con forma pIn, zona superior (top) plana o redondeada (round),
// salida (lenOut) con forma pOut. Las formas son continuas en altura y pendiente (sin quiebres artificiales).
const RAS_DEF = {
  cresta: { h: 1.5, lenIn: 40, top: 8, lenOut: 40, pIn: 1, pOut: 1, round: 0.4 },
  valle: { h: -1.5, lenIn: 45, top: 6, lenOut: 45, pIn: 1, pOut: 1, round: 0.4 },
  compresion: { h: -0.7, lenIn: 14, top: 0, lenOut: 12, pIn: 1.4, pOut: 0.8, round: 0.6 },
  depresion: { h: -1, lenIn: 18, top: 14, lenOut: 18, pIn: 1, pOut: 1, round: 0 },
  ondulacion: { h: 0.35, n: 4, wl: 22, lenIn: 0, top: 0, lenOut: 0 },
};
const RAS_NAME = { cresta: 'Cresta', valle: 'Valle', compresion: 'Compresión', depresion: 'Depresión', ondulacion: 'Ondulaciones' };
function rasEase(t, p) { t = Math.max(0, Math.min(1, t)); const u = Math.pow(t, Math.max(0.5, Math.min(3, p || 1))); return u * u * (3 - 2 * u); }
function rasanteExtent(e) {
  if (e.type === 'ondulacion') { const L = (e.n || 4) * (e.wl || 22); return [e.d - L / 2, e.d + L / 2]; }
  return [e.d - (e.top || 0) / 2 - e.lenIn, e.d + (e.top || 0) / 2 + e.lenOut];
}
function rasanteAt(e, x) {
  if (e.type === 'ondulacion') {
    const L = (e.n || 4) * (e.wl || 22), u = x + L / 2; if (u <= 0 || u >= L) return 0;
    const env = Math.min(1, u / (e.wl / 2), (L - u) / (e.wl / 2)), ev = env * env * (3 - 2 * env);
    return e.h * Math.sin(2 * Math.PI * u / e.wl) * ev;
  }
  const t2 = (e.top || 0) / 2;
  if (x < -t2) return e.h * rasEase(1 - (-t2 - x) / Math.max(0.5, e.lenIn), e.pIn);
  if (x > t2) return e.h * rasEase(1 - (x - t2) / Math.max(0.5, e.lenOut), e.pOut);
  // zona superior: plana (round 0) o abombada hacia el mismo lado del cambio (round 1)
  return e.h * (1 + (e.round || 0) * 0.25 * (t2 > 0 ? 0.5 + 0.5 * Math.cos(Math.PI * x / t2) : 1));
}

// ---------- Objetos reales: casas/estancias, alambrados y tranqueras ----------
function objTex(kind) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const R = texRng(TEX_SEEDS.objTex ^ texStrSeed(kind)), rnd = texRange(R);
  if (kind === 'bwall') { // pared clara de chapa/madera con una ventana por módulo (3 m x 3 m)
    x.fillStyle = '#d9d2c2'; x.fillRect(0, 0, N, N);
    for (let i = 0; i < N; i += 8) { x.fillStyle = i % 16 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)'; x.fillRect(i, 0, 4, N); }
    x.fillStyle = '#5a5248'; x.fillRect(180, 150, 150, 120); x.fillStyle = '#28323a'; x.fillRect(192, 160, 126, 100); x.fillStyle = '#efe9dc'; x.fillRect(252, 160, 6, 100);
    x.fillStyle = 'rgba(80,70,50,0.35)'; x.fillRect(0, N - 30, N, 30);
  } else if (kind.startsWith('broof')) {
    const col = { broofr: [150, 46, 36], broofb: [44, 78, 130], broofg: [52, 104, 64], broofs: [150, 150, 146] }[kind];
    for (let i = 0; i < N; i++) { const l = Math.sin(i / N * Math.PI * 16) * 18; x.fillStyle = `rgb(${col[0] + l},${col[1] + l},${col[2] + l})`; x.fillRect(i, 0, 1, N); }
    x.fillStyle = 'rgba(0,0,0,0.08)'; for (let k = 0; k < 3; k++) x.fillRect(0, k * 170 + 80, N, 3);
  } else if (kind === 'fpost') { x.fillStyle = '#6b5a44'; x.fillRect(0, 0, N, N); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(40,30,20,${rnd(0.1, 0.3)})`; x.fillRect(rnd(0, N), 0, rnd(1, 3), N); } }
  else if (kind === 'bconc') { x.fillStyle = '#9a9890'; x.fillRect(0, 0, N, N); for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(${rnd(60, 160)},${rnd(60, 155)},${rnd(55, 145)},0.15)`; x.fillRect(rnd(0, N), rnd(0, N), rnd(1, 4), rnd(1, 4)); } x.fillStyle = 'rgba(60,55,45,0.25)'; x.fillRect(0, N * 0.85, N, N * 0.15); }
  else if (kind === 'brail') { const g = x.createLinearGradient(0, 0, 0, N); g.addColorStop(0, '#c9cdd0'); g.addColorStop(0.3, '#8e9497'); g.addColorStop(0.5, '#d8dcde'); g.addColorStop(0.7, '#8e9497'); g.addColorStop(1, '#b9bdc0'); x.fillStyle = g; x.fillRect(0, 0, N, N); }
  else if (kind === 'fwire') { x.clearRect(0, 0, N, N); x.fillStyle = '#4a4a46'; for (const v of [0.12, 0.33, 0.54, 0.75, 0.94]) x.fillRect(0, N * (1 - v) - 2, N, 4); for (const u of [0.5]) { x.fillStyle = '#7a6a52'; x.fillRect(N * u - 3, 0, 6, N); } }
  else if (kind === 'fgate') { // tranquera de madera
    x.clearRect(0, 0, N, N); x.fillStyle = '#7b6448';
    for (const v of [0.08, 0.32, 0.56, 0.8]) x.fillRect(0, N * v, N, 34); x.fillRect(0, 0, 40, N); x.fillRect(N - 40, 0, 40, N); x.fillRect(N / 2 - 16, 0, 32, N);
    x.save(); x.translate(N / 2, N / 2); x.rotate(-0.78); x.fillRect(-N * 0.7, -15, N * 1.4, 30); x.restore();
  }
  return c;
}
const OBJ_MATS = ['bwall', 'broofr', 'broofb', 'broofg', 'broofs', 'fpost', 'fwire', 'fgate', 'bconc', 'brail'];
async function overpassObjects(B) {
  const b = B.bbox, [n, w] = B.P.inv(b.minx, b.maxy), [s, e] = B.P.inv(b.maxx, b.miny);
  const q = `[out:json][timeout:20];(way["barrier"~"fence|wall|hedge"](${s},${w},${n},${e});node["barrier"~"gate|cattle_grid|lift_gate|swing_gate"](${s},${w},${n},${e});way["building"](${s},${w},${n},${e}););out geom;`;
  for (const host of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(host, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: ctl.signal }); clearTimeout(tm);
      if (!r.ok) continue; const j = await r.json(), out = { fences: [], gates: [], blds: [] };
      for (const el of j.elements || []) {
        if (el.type === 'node') out.gates.push({ p: B.P.fwd(el.lat, el.lon), grid: el.tags && el.tags.barrier === 'cattle_grid' });
        else if (el.geometry) { const pts = el.geometry.map(g => B.P.fwd(g.lat, g.lon)); if (el.tags && el.tags.building) out.blds.push({ pts, h: +(el.tags.height || 0) }); else out.fences.push(pts); }
      }
      return out;
    } catch (e) { }
  }
  return null;
}
async function buildObjects(B, o, res, ter, wallCounter) {
  for (const k of OBJ_MATS) if (!TEX[k] || !TEX[k].__obj) { TEX[k] = TEX_DEFAULT[k] = objTex(k); TEX[k].__obj = 1; }
  const meshes = [], P = B.P, bb = B.bbox, rd = Core.roadDistFn(res.segs, true);
  const hAt = (x, y) => { const fi = (x - bb.minx) / o.res, fj = (y - bb.miny) / o.res, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= ter.nx - 1 || j >= ter.ny - 1) return null; const k = j * ter.nx + i, N = ter.need; if (!(N[k] && N[k + 1] && N[k + ter.nx] && N[k + ter.nx + 1])) return null;
    const A = fi - i, Bb = fj - j, H = ter.H; return H[k] * (1 - A) * (1 - Bb) + H[k + 1] * A * (1 - Bb) + H[k + ter.nx] * (1 - A) * Bb + H[k + ter.nx + 1] * A * Bb; };
  const M = {}, mesh = (mat, phys) => { const key = mat + (phys ? '!' : ''); if (!M[key] || M[key].v.length > 30000) { M[key] = { name: phys ? `${wallCounter()}WALL` : `OBJECTS_${meshes.length}`, mat, v: [], uv: [], f: [] }; meshes.push(M[key]); } return M[key]; };
  const quad = (m, p0, p1, z0a, z0b, z1a, z1b, us, vs, two) => { // pared vertical de p0 a p1 (normal hacia la derecha de p0->p1... se dibuja de los dos lados si two)
    const b = m.v.length, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    m.v.push([p0[0], p0[1], z0a], [p1[0], p1[1], z0b], [p1[0], p1[1], z1b], [p0[0], p0[1], z1a]);
    m.uv.push([0, z0a / vs], [L / us, z0b / vs], [L / us, z1b / vs], [0, z1a / vs]);
    m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    if (two) { const c = m.v.length; m.v.push(...m.v.slice(b, b + 4).map(v => v.slice())); m.uv.push(...m.uv.slice(b, b + 4).map(t => t.slice())); m.f.push([c, c + 2, c + 1], [c, c + 3, c + 2]); }
  };
  const vRel = (m, b0, z) => { for (let i = b0; i < m.uv.length; i++) m.uv[i][1] = (m.v[i][2] - z) / 3; };
  // --- edificios: rectángulo orientado, paredes con choque y techo a dos aguas
  const occupied = [];
  const building = (c, dir, L, Wd, Hw, roofMat) => {
    if (L < 3 || Wd < 2.2) return false; if (Wd < 3.5) { Wd = 3.5; }
    const ca = Math.cos(dir), sa = Math.sin(dir), cr = (u, v) => [c[0] + ca * u - sa * v, c[1] + sa * u + ca * v];
    const pts = [cr(-L / 2, -Wd / 2), cr(L / 2, -Wd / 2), cr(L / 2, Wd / 2), cr(-L / 2, Wd / 2)];
    if (pts.some(p => rd(p[0], p[1], 10) < 4)) return false;
    if (o.CARVE && pts.concat([c]).some(p => o.CARVE(p[0], p[1]) > 0.2)) return false;
    const hs = pts.map(p => hAt(p[0], p[1])); if (hs.some(h => h == null)) return false;
    const hip = L / Wd < 1.6; // casas casi cuadradas: techo a cuatro aguas (como las de las estancias)
    const z0 = Math.min(...hs) - 0.3, zt = Math.max(...hs) + Hw, ridge = zt + Math.min(Wd, 14) * (hip ? 0.38 : 0.3);
    const w = mesh('bwall', true), b0 = w.v.length;
    for (let k = 0; k < 4; k++) { const p0 = pts[k], p1 = pts[(k + 1) % 4]; quad(w, p0, p1, z0, z0, zt, zt, 3, 3); } // caras hacia afuera
    // hastiales (triángulos) en los lados cortos
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (!hip) for (const [p, q] of [[pts[1], pts[2]], [pts[3], pts[0]]]) { const m2 = mid(p, q), b = w.v.length; w.v.push([p[0], p[1], zt], [q[0], q[1], zt], [m2[0], m2[1], ridge]); w.uv.push([0, 0], [1, 0], [0.5, 0.4]); w.f.push([b, b + 1, b + 2]); }
    vRel(w, b0, z0);
    const r = mesh(roofMat, false), o2 = 0.4, e = (u, v, z) => { const p = cr(u, v); return [p[0], p[1], z]; };
    const drop = (Wd / 2 + o2) * (ridge - zt) / (Wd / 2), ez = ridge - drop, hl = hip ? Math.max(0, L / 2 - Wd / 2) : L / 2 + o2;
    const E = [e(-L / 2 - o2, -Wd / 2 - o2, ez), e(L / 2 + o2, -Wd / 2 - o2, ez), e(L / 2 + o2, Wd / 2 + o2, ez), e(-L / 2 - o2, Wd / 2 + o2, ez)];
    const R1 = e(-hl, 0, ridge), R2 = e(hl, 0, ridge);
    const face = poly => { // cara del techo hacia arriba + su cara de abajo
      const b = r.v.length, n = poly.length, [p0, p1, p2] = poly, nz = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      const P = nz >= 0 ? poly : poly.slice().reverse();
      for (const v of P) { r.v.push(v); const dx = v[0] - c[0], dy = v[1] - c[1]; r.uv.push([(dx * ca + dy * sa) / 3, (-dx * sa + dy * ca) / 3]); }
      for (let k = 1; k + 1 < n; k++) r.f.push([b, b + k, b + k + 1]);
      const b2 = r.v.length; for (const v of P) { r.v.push([v[0], v[1], v[2] - 0.05]); r.uv.push([0, 0]); } for (let k = 1; k + 1 < n; k++) r.f.push([b2, b2 + k + 1, b2 + k]);
    };
    if (hip) { face([E[0], E[1], R2, R1]); face([E[2], E[3], R1, R2]); face([E[1], E[2], R2]); face([E[3], E[0], R1]); }
    else { face([E[0], E[1], R2, R1]); face([E[2], E[3], R1, R2]); }
    occupied.push({ c, R: Math.hypot(L, Wd) / 2 + 3 });
    return true;
  };
  const obb = pts => { // rectángulo orientado de un polígono
    let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= pts.length; my /= pts.length;
    let best = null;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], d = Math.atan2(q[1] - p[1], q[0] - p[0]), ca = Math.cos(d), sa = Math.sin(d);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const r of pts) { const u = (r[0] - mx) * ca + (r[1] - my) * sa, v = -(r[0] - mx) * sa + (r[1] - my) * ca; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      const A = (a1 - a0) * (b1 - b0); if (!best || A < best.A) best = { A, d, L: a1 - a0, W: b1 - b0, c: [mx + ca * (a0 + a1) / 2 - sa * (b0 + b1) / 2, my + sa * (a0 + a1) / 2 + ca * (b0 + b1) / 2] }; }
    if (best.W > best.L) { best.d += Math.PI / 2; [best.L, best.W] = [best.W, best.L]; }
    return best;
  };
  const near = (c, R) => rd(c[0], c[1], R) < R;
  const roofPick = h => ['broofr', 'broofs', 'broofg', 'broofb'][Math.floor(h * 4) % 4], hash2 = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const blds = []; // {c,d,L,W,h,roof}
  const [n0, w0] = P.inv(bb.minx, bb.maxy), [s0, e0] = P.inv(bb.maxx, bb.miny), [gx0, gy0] = ll2g(n0, w0), [gx1, gy1] = ll2g(s0, e0), pois = [];
  for (let tx = Math.floor(gx0 / EXT); tx <= Math.floor(gx1 / EXT); tx++) for (let ty = Math.floor(gy0 / EXT); ty <= Math.floor(gy1 / EXT); ty++) {
    const c = T.cache.get(tx + '/' + ty); if (!c) continue;
    for (const bd of c.blds || []) { const pts = bd.g.map(([gx, gy]) => { const [la, lo] = g2ll(gx, gy); return P.fwd(la, lo); }); const ob = obb(pts); if (near(ob.c, 400)) blds.push({ ...ob, h: bd.h, src: 'mapa' }); }
    for (const p of c.pois || []) { const [la, lo] = g2ll(p.g[0], p.g[1]), q = P.fwd(la, lo); if (near(q, 1500)) pois.push({ ...p, q }); }
  }
  log('Buscando alambrados, tranqueras y edificios (OpenStreetMap)…'); await tick();
  const OP = await overpassObjects(B);
  if (OP) for (const bd of OP.blds) { const ob = obb(bd.pts); if (near(ob.c, 400) && !blds.some(x => Math.hypot(x.c[0] - ob.c[0], x.c[1] - ob.c[1]) < 4)) blds.push({ ...ob, h: bd.h, src: 'mapa' }); }
  const SV = B.satVeg;
  if (SV && SV.roofs) for (const r of SV.roofs) if (near(r.c, 400) && !blds.some(x => Math.hypot(x.c[0] - r.c[0], x.c[1] - r.c[1]) < Math.max(6, x.L / 2))) blds.push({ c: r.c, d: r.dir, L: Math.max(r.L, r.W), W: Math.min(r.L, r.W), h: 0, roof: ['', 'broofr', 'broofb', 'broofg'][r.col], src: 'satélite' });
  // estancias con nombre pero sin edificios cerca: casa + galpón aproximados junto al punto del mapa
  let approx = 0;
  for (const p of pois) if (/estancia|puesto|casco/i.test(p.name) && near(p.q, 600) && !blds.some(x => Math.hypot(x.c[0] - p.q[0], x.c[1] - p.q[1]) < 150)) {
    blds.push({ c: p.q, d: 0.3, L: 16, W: 8, h: 4, roof: 'broofr', src: 'aprox' }, { c: [p.q[0] + 22, p.q[1] + 6], d: 0.3, L: 24, W: 12, h: 5.5, roof: 'broofs', src: 'aprox' }); approx++;
  }
  let nb = 0;
  for (const x of blds) { const hh = x.h > 2 ? Math.min(x.h, 12) : x.W > 14 ? 5.5 : 3.6; if (building(x.c, x.d, x.L, x.W, hh, x.roof || roofPick(hash2(Math.round(x.c[0]), Math.round(x.c[1]), 7)))) nb++; }
  // --- alambrados
  const fences = [];
  if (OP && OP.fences.some(f => f.some(p => near(p, 60)))) for (const f of OP.fences) { if (f.some(p => near(p, 300))) fences.push(f); }
  else if (o.fences !== 'none') {
    const r = res, z = r.zone; let cur = [[], []];
    for (let i = 0; i < r.n; i++) {
      const d = r.dist[i]; if (z && (d < z.pres - 5 || d > z.stop + 5)) { cur.forEach((c, k) => { if (c.length > 1) fences.push(c); cur[k] = []; }); continue; }
      const nx = -r.T[i][1], ny = r.T[i][0], off = r.W[i] / 2 + r.EX + 5;
      for (const [k, sg] of [[0, 1], [1, -1]]) {
        const p = [r.C[i][0] + nx * off * sg, r.C[i][1] + ny * off * sg], lc = B.landAt(p[0], p[1]), sv = SV ? SV(p[0], p[1]) : -1;
        const ok = o.fences === 'always' || (lc !== 'wood' && lc !== 'water' && lc !== 'wetland' && lc !== 'urban' && sv < 0.35);
        const busy = occupied.some(q => Math.hypot(q.c[0] - p[0], q.c[1] - p[1]) < q.R);
        const wet = o.CARVE && o.CARVE(p[0], p[1]) > 0.3;
        if (ok && !busy && !wet && rd(p[0], p[1], off) > off - r.W[i] / 2 - 3.5) { if (i % 2 === 0) cur[k].push(p); } else { if (cur[k].length > 1) fences.push(cur[k]); cur[k] = []; }
      }
    }
    cur.forEach(c => { if (c.length > 1) fences.push(c); });
  }
  // caminos laterales que cruzan el alambrado -> tranquera
  const side = [];
  for (let tx = Math.floor(gx0 / EXT); tx <= Math.floor(gx1 / EXT); tx++) for (let ty = Math.floor(gy0 / EXT); ty <= Math.floor(gy1 / EXT); ty++) {
    const c = T.cache.get(tx + '/' + ty); if (!c) continue;
    for (const ln of c.lines) { const pts = ln.g.map(([gx, gy]) => { const [la, lo] = g2ll(gx, gy); return P.fwd(la, lo); }); if (pts.some(p => near(p, 40))) side.push(pts); }
  }
  const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null; };
  const gates = OP ? OP.gates.filter(g => near(g.p, 300)).map(g => g.p) : [];
  for (const f of fences) for (let i = 0; i + 1 < f.length; i++) for (const sl of side) for (let j = 0; j + 1 < sl.length; j++) {
    const X = segX(f[i], f[i + 1], sl[j], sl[j + 1]); if (X && rd(X[0], X[1], 6) > 2 && !gates.some(g => Math.hypot(g[0] - X[0], g[1] - X[1]) < 8)) gates.push(X);
  }
  // cascos de estancia: 2 o más edificios juntos -> alambrado perimetral, tranquera hacia el camino y huella de entrada
  const inCluster = new Set(), placed = blds.filter(x => occupied.some(q => q.c === x.c));
  let nCl = 0;
  for (const x of placed) {
    if (inCluster.has(x)) continue;
    const cl = [x]; inCluster.add(x);
    for (let k = 0; k < cl.length; k++) for (const y of placed) if (!inCluster.has(y) && Math.hypot(y.c[0] - cl[k].c[0], y.c[1] - cl[k].c[1]) < 70) { cl.push(y); inCluster.add(y); }
    if (cl.length < 2) { inCluster.delete(x); continue; }
    if (o.fences === 'none') continue;
    const d = cl.reduce((s, b) => s.L > b.L ? s : b).d, ca = Math.cos(d), sa = Math.sin(d), cx = cl.reduce((s, b) => s + b.c[0], 0) / cl.length, cy = cl.reduce((s, b) => s + b.c[1], 0) / cl.length;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const b of cl) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const bc = Math.cos(b.d), bs = Math.sin(b.d), px = b.c[0] + bc * su * b.L / 2 - bs * sv * b.W / 2 - cx, py = b.c[1] + bs * su * b.L / 2 + bc * sv * b.W / 2 - cy, u = px * ca + py * sa, v = -px * sa + py * ca; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const m = 14, Pt = (u, v) => [cx + ca * u - sa * v, cy + sa * u + ca * v];
    let ring = [Pt(u0 - m, v0 - m), Pt(u1 + m, v0 - m), Pt(u1 + m, v1 + m), Pt(u0 - m, v1 + m)];
    ring = ring.map(p => { const dr = rd(p[0], p[1], 30); return p; });
    if (ring.some(p => rd(p[0], p[1], 6) < 3)) continue; // muy pegado al camino
    ring.push(ring[0]); fences.push(ring);
    // tranquera en el lado del alambrado más cercano al camino y huella hasta el camino
    let best = null; for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[i + 1], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], dd = rd(mid[0], mid[1], 600); if (!best || dd < best.dd) best = { dd, mid }; }
    gates.push(best.mid);
    // huella: del portón al punto más cercano del camino
    let rp = null; for (let i = 0; i < res.n; i += 2) { const dd = Math.hypot(res.C[i][0] - best.mid[0], res.C[i][1] - best.mid[1]); if (!rp || dd < rp.dd) rp = { dd, i }; }
    if (rp && rp.dd < 600) {
      const A0 = res.C[rp.i], dx = best.mid[0] - A0[0], dy = best.mid[1] - A0[1], Ld = Math.hypot(dx, dy), nx = -dy / Ld, ny = dx / Ld, st = Math.max(2, res.W[rp.i] / 2 + res.EX * 0.5);
      const tr = { name: `${7000 + inCluster.size + rp.i}GRAVEL`, mat: 'gravel', v: [], uv: [], f: [] }; let ok = true, k0 = 0; nCl += 0;
      for (let s = st; s <= Ld + 6; s += 2) { const x = A0[0] + dx / Ld * s, y = A0[1] + dy / Ld * s, hh = hAt(x, y); if (hh == null) { ok = false; break; }
        tr.v.push([x - nx * 1.8, y - ny * 1.8, hh + 0.06], [x + nx * 1.8, y + ny * 1.8, hh + 0.06]); tr.uv.push([0, s / 7], [1, s / 7]);
        if (k0) { const b = tr.v.length - 4; tr.f.push([b, b + 3, b + 1], [b, b + 2, b + 3]); } k0++; }
      if (ok && tr.f.length) { meshes.push(tr); nCl++;
        // donde la huella cruza el alambrado del camino, otra tranquera
        for (const f of fences) if (f !== ring) for (let i = 0; i + 1 < f.length; i++) { const X = segX(f[i], f[i + 1], A0, best.mid); if (X && !gates.some(g => Math.hypot(g[0] - X[0], g[1] - X[1]) < 8)) gates.push(X); } }
    }
  }
  if (inCluster.size) log(`Casco de estancia: ${inCluster.size} edificios juntos → alambrado perimetral, tranquera hacia el camino y ${nCl} huella(s) de entrada.`);
  // entrada a casas sueltas sin camino mapeado
  for (const x of blds) { if (inCluster.has(x) || !near(x.c, 250)) continue; let best = null; for (const f of fences) for (const p of f) { const d = Math.hypot(p[0] - x.c[0], p[1] - x.c[1]); if (!best || d < best.d) best = { d, p }; } if (best && best.d < 250 && !gates.some(g => Math.hypot(g[0] - best.p[0], g[1] - best.p[1]) < 60)) gates.push(best.p); }
  // dibujar alambrados con huecos en las tranqueras
  let fl = 0;
  const post = (p, z, s, h) => { const m = mesh('fpost', false), b0 = m.v.length; const cs = [[-s, -s], [s, -s], [s, s], [-s, s]]; for (let k = 0; k < 4; k++) { const a1 = cs[k], q = cs[(k + 1) % 4]; quad(m, [p[0] + a1[0], p[1] + a1[1]], [p[0] + q[0], p[1] + q[1]], z, z, z + h, z + h, 0.3, 1); } };
  for (const f of fences) {
    const pts = Core.resample(f, 4, false);
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (gates.some(g => Math.hypot(g[0] - mid[0], g[1] - mid[1]) < 3.2)) continue;
      const hp = hAt(p[0], p[1]), hq = hAt(q[0], q[1]); if (hp == null || hq == null) continue;
      const m = mesh('fwire', true), b0 = m.v.length; quad(m, p, q, hp + 0.1, hq + 0.1, hp + 1.25, hq + 1.25, 4, 1.15, true);
      for (let k = b0; k < m.uv.length; k++) m.uv[k][1] = (k - b0) % 4 < 2 ? 0 : 1;
      post(p, hp - 0.3, 0.05, 1.6); fl += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
  }
  // tranqueras: dos postes gruesos y la hoja abierta, apoyada contra el alambrado
  let ng = 0;
  for (const g of gates) {
    let fd = null; for (const f of fences) for (let i = 0; i + 1 < f.length; i++) { const a1 = f[i], b1 = f[i + 1], vx = b1[0] - a1[0], vy = b1[1] - a1[1], L2 = vx * vx + vy * vy || 1; let t = ((g[0] - a1[0]) * vx + (g[1] - a1[1]) * vy) / L2; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(a1[0] + vx * t - g[0], a1[1] + vy * t - g[1]); if (!fd || d < fd.d) fd = { d, dir: Math.atan2(vy, vx) }; }
    if (!fd || fd.d > 6) continue;
    const h = hAt(g[0], g[1]); if (h == null) continue;
    const ca = Math.cos(fd.dir), sa = Math.sin(fd.dir), A1 = [g[0] - ca * 2.2, g[1] - sa * 2.2], A2 = [g[0] + ca * 2.2, g[1] + sa * 2.2];
    post(A1, h - 0.5, 0.11, 2.2); post(A2, h - 0.5, 0.11, 2.2);
    const op = fd.dir + 1.35, tip = [A1[0] + Math.cos(op) * 4.2, A1[1] + Math.sin(op) * 4.2], m = mesh('fgate', true), b0 = m.v.length;
    quad(m, A1, tip, h + 0.15, h + 0.15, h + 1.45, h + 1.45, 4.2, 1.3, true); for (let k = b0; k < m.uv.length; k++) m.uv[k][1] = (k - b0) % 4 < 2 ? 0 : 1;
    ng++;
  }
  const named = pois.filter(p => /estancia|puesto|casco|refugio|escuela/i.test(p.name)).map(p => `${p.name} (a ${Math.round(rd(p.q[0], p.q[1], 2000))} m)`);
  if (named.length) log('Cerca del tramo: ' + [...new Set(named)].slice(0, 6).join(', ') + '.');
  log(`Objetos: ${nb} edificios (${blds.filter(x => x.src === 'mapa').length} del mapa, ${blds.filter(x => x.src === 'satélite').length} detectados en el satélite${approx ? `, ${approx} estancia(s) aproximada(s) por nombre` : ''}), ${(fl / 1000).toFixed(2)} km de alambrado${OP ? '' : ' (generado según la zona: OpenStreetMap no respondió)'}, ${ng} tranqueras.`);
  return { meshes, occupied };
}
// ---------- Ríos, arroyos y puentes ----------
const WW_SPEC = { river: { w: 12, d: 2.4, bank: 5 }, canal: { w: 5, d: 1.5, bank: 1.5 }, stream: { w: 4.5, d: 1.3, bank: 3 }, ditch: { w: 1.8, d: 0.6, bank: 1 }, drain: { w: 1.8, d: 0.6, bank: 1 } };
function collectWaterways(B) {
  const bb = B.bbox, P = B.P, [n0, w0] = P.inv(bb.minx, bb.maxy), [s0, e0] = P.inv(bb.maxx, bb.miny), [gx0, gy0] = ll2g(n0, w0), [gx1, gy1] = ll2g(s0, e0), out = [], bridgesOSM = [];
  const L = g => g.map(([gx, gy]) => { const [la, lo] = g2ll(gx, gy); return P.fwd(la, lo); });
  for (let tx = Math.floor(gx0 / EXT); tx <= Math.floor(gx1 / EXT); tx++) for (let ty = Math.floor(gy0 / EXT); ty <= Math.floor(gy1 / EXT); ty++) {
    const c = T.cache.get(tx + '/' + ty); if (!c) continue;
    for (const w of c.wws || []) out.push({ pts: L(w.g), spec: WW_SPEC[w.cls] || WW_SPEC.stream, cls: w.cls, tunnel: w.tunnel, name: w.name });
    for (const ln of c.lines) if (ln.bridge) bridgesOSM.push(...L(ln.g));
  }
  return { ww: out, bridgesOSM };
}
// profundidad del cauce en (x, y): fondo plano y barrancas suaves a los costados
function makeCarve(ww) {
  const cs = 25, grid = new Map();
  for (const w of ww) for (let i = 0; i + 1 < w.pts.length; i++) {
    const a = w.pts[i], b = w.pts[i + 1], s = { a, b, sp: w.spec }, R = w.spec.w / 2 + w.spec.bank;
    for (let gx = Math.floor((Math.min(a[0], b[0]) - R) / cs); gx <= Math.floor((Math.max(a[0], b[0]) + R) / cs); gx++)
      for (let gy = Math.floor((Math.min(a[1], b[1]) - R) / cs); gy <= Math.floor((Math.max(a[1], b[1]) + R) / cs); gy++) { const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(s); }
  }
  return (x, y) => {
    const L = grid.get(Math.floor(x / cs) + ',' + Math.floor(y / cs)); if (!L) return 0; let best = 0;
    for (const s of L) {
      const vx = s.b[0] - s.a[0], vy = s.b[1] - s.a[1], L2 = vx * vx + vy * vy || 1e-9; let t = ((x - s.a[0]) * vx + (y - s.a[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const e = Math.hypot(s.a[0] + vx * t - x, s.a[1] + vy * t - y), hw = s.sp.w / 2;
      let d = 0; if (e < hw) d = s.sp.d; else if (e < hw + s.sp.bank) { const u = (e - hw) / s.sp.bank; d = s.sp.d * (1 - u * u * (3 - 2 * u)); }
      if (d > best) best = d;
    }
    return best;
  };
}
// cruces del camino con ríos y arroyos: puente (ríos/canales, o donde el mapa marca puente) o alcantarilla (arroyos chicos)
function findCrossings(route, W) {
  const out = [];
  const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { p: [a[0] + r[0] * t, a[1] + r[1] * t], r, s } : null; };
  for (const w of W.ww) for (let j = 0; j + 1 < w.pts.length; j++) for (let i = 0; i + 1 < route.length; i++) {
    const X = segX(route[i], route[i + 1], w.pts[j], w.pts[j + 1]); if (!X) continue;
    if (out.some(o => Math.hypot(o.p[0] - X.p[0], o.p[1] - X.p[1]) < 15)) continue;
    const osmBridge = W.bridgesOSM.some(q => Math.hypot(q[0] - X.p[0], q[1] - X.p[1]) < 30), big = w.cls === 'river' || w.cls === 'canal';
    const sin = Math.abs(X.r[0] * X.s[1] - X.r[1] * X.s[0]) / (Math.hypot(...X.r) * Math.hypot(...X.s) || 1);
    const half = Math.min(40, (w.spec.w / 2 + w.spec.bank * 0.7 + 2) / Math.max(0.35, sin));
    const bridge = !w.tunnel && (big || osmBridge);
    out.push({ p: X.p, spec: w.spec, cls: w.cls, name: w.name, bridge, half });
  }
  return out;
}
function terHAt(ter, bb, res) {
  return (x, y) => { const fi = (x - bb.minx) / res, fj = (y - bb.miny) / res, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= ter.nx - 1 || j >= ter.ny - 1) return null; const k = j * ter.nx + i, N = ter.need; if (!(N[k] && N[k + 1] && N[k + ter.nx] && N[k + ter.nx + 1])) return null;
    const A = fi - i, Bb = fj - j, H = ter.H; return H[k] * (1 - A) * (1 - Bb) + H[k + 1] * A * (1 - Bb) + H[k + ter.nx] * (1 - A) * Bb + H[k + ter.nx + 1] * A * Bb; };
}
// superficie del agua por el fondo del cauce (frena el auto: superficie WATER)
function waterMeshes(W, ter, bb, res) {
  const hAt = terHAt(ter, bb, res), out = []; let n = 0;
  for (const w of W.ww) {
    if (w.spec.w < 2 || w.dry) continue; // los cauces secos de los puentes del editor no llevan agua
    const C = Core.resample(w.pts, 3, false); if (C.length < 2) continue;
    const T = C.map((p, i) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; });
    const z = C.map(p => { const h = hAt(p[0], p[1]); return h == null ? NaN : h + 0.3; });
    const hw = Math.max(0.8, w.spec.w / 2 - 0.3);
    let m = null, prev = false;
    for (let i = 0; i < C.length; i++) {
      if (isNaN(z[i])) { prev = false; continue; }
      if (!m || m.v.length > 30000) { m = { name: `${8000 + (++n)}WATER`, mat: 'water', v: [], uv: [], f: [] }; out.push(m); prev = false; }
      const nx = -T[i][1], ny = T[i][0], b = m.v.length;
      m.v.push([C[i][0] - nx * hw, C[i][1] - ny * hw, z[i]], [C[i][0] + nx * hw, C[i][1] + ny * hw, z[i]]); m.uv.push([0, i * 3 / 8], [hw * 2 / 8, i * 3 / 8]);
      if (prev) m.f.push([b - 2, b, b + 1], [b - 2, b + 1, b - 1]);
      prev = true;
    }
  }
  return out.filter(m => m.f.length);
}
// puente: tablero de hormigón, guardarraíl con choque a los dos lados, estribos y pila central
function bridgeMeshes(r, BR, wallCounter) {
  const conc = { name: 'OBJECTS_BRIDGE', mat: 'bconc', v: [], uv: [], f: [] }, rail = { name: `${wallCounter()}WALL`, mat: 'brail', v: [], uv: [], f: [] }, posts = { name: 'OBJECTS_BRPOSTS', mat: 'brail', v: [], uv: [], f: [] };
  const quad = (m, A, Bq, Cq, D, uL, vL, two) => { const b = m.v.length; m.v.push(A, Bq, Cq, D); m.uv.push([0, 0], [uL, 0], [uL, vL], [0, vL]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); if (two) m.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]); };
  const P = (i, s, dz) => { const nx = -r.T[i][1], ny = r.T[i][0]; return [r.C[i][0] + nx * s, r.C[i][1] + ny * s, r.hs[i] + r.SL[i] * s + dz]; };
  for (const b of BR) {
    if (!b.bridge) continue;
    let ic = 0, bd = Infinity; for (let i = 0; i < r.n; i++) { const d = Math.hypot(r.C[i][0] - b.p[0], r.C[i][1] - b.p[1]); if (d < bd) { bd = d; ic = i; } }
    let i0 = ic, i1 = ic; while (i0 > 0 && r.dist[ic] - r.dist[i0] < b.half) i0--; while (i1 < r.n - 1 && r.dist[i1] - r.dist[ic] < b.half) i1++;
    Object.assign(b, { d: r.dist[ic], ic, i0, i1 });
    const DD = 0.9, bed = b.spec.d + 1.2;
    for (let i = i0; i < i1; i++) {
      const hw = r.W[i] / 2, hw2 = r.W[i + 1] / 2, L = r.dist[i + 1] - r.dist[i];
      for (const sg of [1, -1]) {
        const a = P(i, sg * hw, 0), bq = P(i + 1, sg * hw2, 0), c = P(i + 1, sg * hw2, -DD), d = P(i, sg * hw, -DD);
        quad(conc, d, c, bq, a, L / 3, 0.3, true); // lateral del tablero
        const g0 = P(i, sg * (hw + 0.05), 0.45), g1 = P(i + 1, sg * (hw2 + 0.05), 0.45), g2 = P(i + 1, sg * (hw2 + 0.05), 0.8), g3 = P(i, sg * (hw + 0.05), 0.8);
        quad(rail, g0, g1, g2, g3, L / 4, 1, true); // guardarraíl
        const p0 = P(i, sg * (hw + 0.12), -0.2), p1 = P(i, sg * (hw + 0.12), 0.85), tx = r.T[i][0] * 0.06, ty = r.T[i][1] * 0.06;
        quad(posts, [p0[0] - tx, p0[1] - ty, p0[2]], [p0[0] + tx, p0[1] + ty, p0[2]], [p1[0] + tx, p1[1] + ty, p1[2]], [p1[0] - tx, p1[1] - ty, p1[2]], 0.2, 1, true);
      }
      quad(conc, P(i, -hw, -DD), P(i, hw, -DD), P(i + 1, hw2, -DD), P(i + 1, -hw2, -DD), 2, L / 3, true); // cara de abajo
    }
    for (const i of [i0, i1]) { const hw = r.W[i] / 2 + 0.6; quad(conc, P(i, -hw, -bed - 1), P(i, hw, -bed - 1), P(i, hw, 0), P(i, -hw, 0), 2, 1, true); } // estribos
    if (r.dist[i1] - r.dist[i0] > 24) { const hw = r.W[ic] / 2 - 0.5; quad(conc, P(ic, -hw, -bed - 1), P(ic, hw, -bed - 1), P(ic, hw, -DD), P(ic, -hw, -DD), 2, 1, true); } // pila
  }
  return [conc, rail, posts].filter(m => m.f.length);
}
// ---------- Ancho automático del camino: medido en la foto satelital, acotado por el tipo de camino del mapa ----------
function autoWidthProfile(B, pts, o) {
  const SV = B.satVeg, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1]; if (total < 20) return null;
  // tipo de camino más cercano (para acotar la medición)
  const bb = B.bbox, P = B.P, [n0, w0] = P.inv(bb.minx, bb.maxy), [s0, e0] = P.inv(bb.maxx, bb.miny), [gx0, gy0] = ll2g(n0, w0), [gx1, gy1] = ll2g(s0, e0), segs = [];
  for (let tx = Math.floor(gx0 / EXT); tx <= Math.floor(gx1 / EXT); tx++) for (let ty = Math.floor(gy0 / EXT); ty <= Math.floor(gy1 / EXT); ty++) {
    const c = T.cache.get(tx + '/' + ty); if (!c) continue;
    for (const ln of c.lines) { const L = ln.g.map(([gx, gy]) => { const [la, lo] = g2ll(gx, gy); return P.fwd(la, lo); }); for (let i = 0; i + 1 < L.length; i++) segs.push([L[i], L[i + 1], ln.cls]); }
  }
  const clsAt = (x, y) => { let best = null, bd = 15; for (const [a, b, cls] of segs) { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9; let t = ((x - a[0]) * vx + (y - a[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (d < bd) { bd = d; best = cls; } } return best; };
  const RANGE = { motorway: [9, 14], trunk: [8, 12], primary: [7, 11], secondary: [6, 10], tertiary: [5, 9], minor: [4.5, 8.5], service: [3, 6], track: [3, 5.5], raceway: [8, 14], busway: [5, 8] };
  const samples = [];
  for (let d = 0; d <= total; d += 10) {
    let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1] || a, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = (d - cum[i]) / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const cls = clsAt(x, y), rg = RANGE[cls] || [3, 12];
    let w = null, bareL = null, bareR = null, clearL = null, clearR = null;
    if (SV && SV.lum) {
      const prof = []; for (let s = -14; s <= 14.01; s += 0.5) prof.push(SV.lum(x + nx * s, y + ny * s));
      if (!prof.some(v => v == null)) {
        const at = s => prof[Math.round((s + 14) / 0.5)];
        // centro real del camino (el mapa puede estar corrido unos metros): el punto más claro cerca
        let c0 = 0, best = -1; for (let s = -4; s <= 4; s += 0.5) { const v = (at(s - 0.5) + at(s) + at(s + 0.5)) / 3; if (v > best) { best = v; c0 = s; } }
        const side = [...prof.slice(0, 7), ...prof.slice(-7)].sort((p, q) => p - q), Lb = side[Math.floor(side.length / 2)], Lc = best;
        if (Lc - Lb > 14) {
          const T = Lb + (Lc - Lb) * 0.5; let l = c0, r = c0;
          while (l > -13.5 && at(l - 0.5) > T) l -= 0.5; while (r < 13.5 && at(r + 0.5) > T) r += 0.5;
          // borde real: el salto de brillo más fuerte a cada lado (el ripio contra la sombra de la cuneta o el pasto).
          // Si el umbral se escapa a un claro o a una banquina pelada, manda el borde por contraste.
          const edgeAt = (dir) => { let bs = null, bg = 0; for (let s2 = 1.5; s2 <= 6.5; s2 += 0.5) { const p0 = c0 + dir * s2, g = at(p0 - dir * 0.5) - at(p0 + dir * 0.5); if (Math.abs(p0) < 13.5 && g > bg) { bg = g; bs = s2; } } return bg > (Lc - Lb) * 0.25 ? bs : null; };
          const gl = edgeAt(-1), gr = edgeAt(1); if (gl != null) l = Math.max(l, c0 - gl); if (gr != null) r = Math.min(r, c0 + gr);
          const m = (r - l + 0.5) * 0.92; if (m >= 2.5 && m <= 14) w = m;
          // banquina pelada: desde el borde del ripio hasta donde empieza la vegetación (más oscura)
          const T2 = Lb + (Lc - Lb) * 0.18; let bl = l, br = r;
          while (bl > -13.5 && at(bl - 0.5) > T2) bl -= 0.5; while (br < 13.5 && at(br + 0.5) > T2) br += 0.5;
          bareL = Math.min(5, l - bl); bareR = Math.min(5, br - r);
          // claro / explanada al costado: parte clara (suelo pelado) entre 3 y 20 m más allá del borde
          const clr = dir => { let c = 0, n = 0; for (let e = 3; e <= 20; e += 1) { const v = SV.lum(x + nx * (dir < 0 ? l - e : r + e), y + ny * (dir < 0 ? l - e : r + e)); if (v != null) { n++; if (v > T2) c++; } } return n ? c / n : null; };
          clearL = clr(-1); clearR = clr(1);
        }
      }
    }
    const wl = SV ? SV(x + nx * 12, y + ny * 12) > 0.42 : false, wr = SV ? SV(x - nx * 12, y - ny * 12) > 0.42 : false;
    samples.push({ d, w, rg, cls, bareL, bareR, clearL, clearR, wood: wl || wr, wood2: wl && wr });
  }
  // suavizar: mediana de 70 m, acotada al rango del tipo de camino; donde no se pudo medir, el ancho típico del tipo
  const out = samples.map((s, k) => {
    const win = samples.slice(Math.max(0, k - 3), k + 4).map(q => q.w).filter(v => v != null).sort((p, q) => p - q);
    let w = win.length >= 3 ? win[Math.floor(win.length / 2)] : null;
    if (w == null) w = s.cls && ROAD_CLASS[s.cls] ? Math.min(ROAD_CLASS[s.cls].w * 0.85, o.width) : o.width;
    // dentro del bosque cerrado las copas tapan el camino en la foto: los caminos de ripio ahí son angostos
    if (s.wood2 && !['motorway', 'trunk', 'primary', 'secondary'].includes(s.cls)) w = Math.min(w, win.length >= 3 ? 6 : 4.6); // camino de bosque: angosto
    return Math.max(s.rg[0], Math.min(s.rg[1], w));
  });
  for (let p = 0; p < 2; p++) for (let k = 1; k + 1 < out.length; k++) out[k] = (out[k - 1] + out[k] * 2 + out[k + 1]) / 4;
  const measured = samples.filter(s => s.w != null).length;
  // banquina de cada lado (izquierda = +normal): medida, o según el entorno (bosque angosta, campo/estepa más ancha)
  const bare = side => { const key = side > 0 ? 'bareR' : 'bareL';
    const raw = samples.map((s, k) => { const win = samples.slice(Math.max(0, k - 3), k + 4).map(q => q[key]).filter(v => v != null).sort((p, q) => p - q);
      return win.length >= 3 ? win[Math.floor(win.length / 2)] : (s.wood ? 0.7 : 1.8); });
    for (let p = 0; p < 2; p++) for (let k = 1; k + 1 < raw.length; k++) raw[k] = (raw[k - 1] + raw[k] * 2 + raw[k + 1]) / 4;
    return raw.map(v => Math.max(0.3, Math.min(4.5, v))); };
  const BL = bare(1), BR = bare(-1);
  const fn = d => { const f = Math.max(0, Math.min(out.length - 1, d / 10)), k = Math.floor(f), u = f - k; return out[k] * (1 - u) + (out[Math.min(out.length - 1, k + 1)]) * u; };
  const clearP = side => { const key = side > 0 ? 'clearR' : 'clearL'; return samples.map((s, k) => { const win = samples.slice(Math.max(0, k - 2), k + 3).map(q => q[key]).filter(v => v != null).sort((p, q) => p - q); return win.length >= 3 && !s.wood ? win[Math.floor(win.length / 2)] : 0; }); };
  const CL = clearP(1), CR = clearP(-1);
  fn.clear = (d, side) => { const A = side > 0 ? CL : CR; return A[Math.max(0, Math.min(A.length - 1, Math.round(d / 10)))]; }; // 0..1: cuánto claro pelado hay al costado
  fn.bare = (d, side) => { const A = side > 0 ? BL : BR, f = Math.max(0, Math.min(A.length - 1, d / 10)), k = Math.floor(f), u = f - k; return A[k] * (1 - u) + A[Math.min(A.length - 1, k + 1)] * u; };
  fn.bareAvg = (BL.reduce((a, b) => a + b, 0) + BR.reduce((a, b) => a + b, 0)) / (BL.length + BR.length);
  fn.min = Math.min(...out); fn.max = Math.max(...out); fn.avg = out.reduce((a, b) => a + b, 0) / out.length; fn.measured = measured / samples.length;
  return fn;
}
// ---------- Piso automático: asfalto, ripio, tierra arcillosa o ripio suelto, tramo por tramo ----------
// Junta tres pistas: lo que dice el mapa (pavimentado / sin pavimentar / huella), el color del camino en la foto
// satelital (el asfalto es gris oscuro y parejo; la tierra arcillosa es marrón rojiza; el ripio suelto es claro)
// y el entorno (en el bosque húmedo el camino tiene más arcilla; en la estepa, ripio más suelto).
function surfaceProfile(B, pts, o) {
  const SV = B.satVeg, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1]; if (total < 20) return null;
  const bb = B.bbox, P = B.P, [n0, w0] = P.inv(bb.minx, bb.maxy), [s0, e0] = P.inv(bb.maxx, bb.miny), [gx0, gy0] = ll2g(n0, w0), [gx1, gy1] = ll2g(s0, e0), segs = [];
  for (let tx = Math.floor(gx0 / EXT); tx <= Math.floor(gx1 / EXT); tx++) for (let ty = Math.floor(gy0 / EXT); ty <= Math.floor(gy1 / EXT); ty++) {
    const c = T.cache.get(tx + '/' + ty); if (!c) continue;
    for (const ln of c.lines) { const L = ln.g.map(([gx, gy]) => { const [la, lo] = g2ll(gx, gy); return P.fwd(la, lo); }); for (let i = 0; i + 1 < L.length; i++) segs.push([L[i], L[i + 1], ln]); }
  }
  const lineAt = (x, y) => { let best = null, bd = 15; for (const [a, b, ln] of segs) { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9; let t = ((x - a[0]) * vx + (y - a[1]) * vy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (d < bd) { bd = d; best = ln; } } return best; };
  const STEP = 20, raw = [];
  for (let d = 0; d <= total; d += STEP) {
    let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1] || a, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = (d - cum[i]) / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L, nx = -ty, ny = tx;
    const ln = lineAt(x, y), cls = ln ? ln.cls : null;
    // color del centro del camino: el punto más claro cerca del eje (el mapa puede estar corrido), promediado a lo largo
    let rgb = null;
    if (SV && SV.rgb && SV.lum) {
      let c0 = 0, bl = -1; for (let s = -3; s <= 3; s += 0.5) { const v = SV.lum(x + nx * s, y + ny * s); if (v != null && v > bl) { bl = v; c0 = s; } }
      let r = 0, g = 0, bb2 = 0, k = 0;
      for (let u = -4; u <= 4; u += 1) for (const s of [-0.6, 0, 0.6]) { const q = SV.rgb(x + nx * (c0 + s) + tx * u, y + ny * (c0 + s) + ty * u); if (q) { r += q[0]; g += q[1]; bb2 += q[2]; k++; } }
      if (k > 10) rgb = [r / k, g / k, bb2 / k];
    }
    const forest = SV ? [10, 20, 35].reduce((a, dd) => a + Math.max(0, SV(x + nx * dd, y + ny * dd)) + Math.max(0, SV(x - nx * dd, y - ny * dd)), 0) / 6 / 0.6 : 0.3; // 0..~1.6: parte con bosque a los costados
    // ¿asfalto?
    let pav = 0;
    if (ln && ln.paved) pav += 2.5; if (ln && (ln.unpaved || cls === 'track')) pav -= 3;
    if (['motorway', 'trunk', 'primary'].includes(cls)) pav += 1.2; else if (cls === 'secondary') pav += 0.4; else if (['minor', 'service'].includes(cls)) pav -= 0.6;
    let lum = null, warm = 0, chroma = 0, green = false;
    if (rgb) { const [r, g, b2] = rgb; lum = 0.3 * r + 0.59 * g + 0.11 * b2; chroma = Math.max(r, g, b2) - Math.min(r, g, b2); warm = r - b2; green = g > r + 4 && g > b2 + 4;
      if (!green) { if (lum < 112 && chroma < 22) pav += 1.6; if (lum > 138 || warm > 24) pav -= 1.6; } }
    // arcilla: color marrón rojizo y entorno de bosque húmedo; suelto: claro, gris/beige, en la estepa
    const warmN = rgb && !green ? Math.max(0, Math.min(1, (warm - 10) / 40)) : 0.35, brightN = lum != null && !green ? Math.max(0, Math.min(1, (lum - 130) / 60)) : 0.3;
    const clay = Math.max(0.05, Math.min(0.85, 0.15 + 0.4 * forest + 0.35 * warmN - 0.3 * brightN));
    raw.push({ d, pav, clay, lum, forest, cls, sat: !!rgb });
  }
  // suavizar (tramos de al menos ~80 m, sin parpadeo de superficie)
  const med = (k, f) => { const w = raw.slice(Math.max(0, k - 2), k + 3).map(f).sort((p, q) => p - q); return w[Math.floor(w.length / 2)]; };
  const sm = raw.map((r, k) => ({ d: r.d, pav: med(k, q => q.pav), clay: med(k, q => q.clay), lum: med(k, q => q.lum ?? 128), forest: med(k, q => q.forest) }));
  // en el bosque húmedo (Aguas Blancas) el camino es tierra arcillosa compactada aunque se vea clara desde arriba;
  // el ripio suelto (claro y gris) es de la estepa y los caminos abiertos
  const keyOf = q => q.pav > 0.5 ? 'ROAD' : (q.forest > 0.4 && q.lum < 185) || q.clay > 0.55 ? 'CLAY' : q.forest < 0.3 && q.clay < 0.22 && q.lum > 150 ? 'LOOSE' : 'GRAVEL';
  let keys = sm.map(keyOf);
  for (let pass = 0; pass < 2; pass++) { // tramos sueltos de menos de 80 m se pegan al vecino
    let a = 0; while (a < keys.length) { let b = a; while (b + 1 < keys.length && keys[b + 1] === keys[a]) b++;
      if ((b - a + 1) * STEP < 80 && (a > 0 || b < keys.length - 1)) { const nk = a > 0 ? keys[a - 1] : keys[b + 1]; for (let k = a; k <= b; k++) keys[k] = nk; }
      a = b + 1; }
  }
  const idx = d => Math.max(0, Math.min(sm.length - 1, Math.round(d / STEP)));
  const fn = d => keys[idx(d)];
  fn.clay = d => { const f = Math.max(0, Math.min(sm.length - 1, d / STEP)), k = Math.floor(f), u = f - k; return keys[idx(d)] === 'ROAD' ? 0 : sm[k].clay * (1 - u) + sm[Math.min(sm.length - 1, k + 1)].clay * u; };
  const cnt = {}; keys.forEach(k => cnt[k] = (cnt[k] || 0) + STEP);
  fn.summary = Object.entries(cnt).sort((p, q) => q[1] - p[1]).map(([k, m]) => `${SURF[k].name} ${(Math.min(m, total) / 1000).toFixed(2)} km`).join(', ');
  fn.satShare = raw.filter(r => r.sat).length / raw.length;
  fn.at = d => sm[idx(d)];
  return fn;
}
// margen de terreno por tramo: en bosque cerrado a los dos lados basta con ~50 m (los árboles tapan todo); en el campo, el margen elegido
function marginProfile(B, r, o) {
  const SV = B.satVeg; if (!SV) return null;
  const segN = r.closed ? r.n : r.n - 1, raw = new Array(segN);
  for (let i = 0; i < segN; i++) {
    if (i % 5) { raw[i] = raw[i - i % 5]; continue; }
    const nx = -r.T[i][1], ny = r.T[i][0], p = r.C[i], dense = sd => [15, 30, 45, 60].filter(dd => SV(p[0] + sd * nx * dd, p[1] + sd * ny * dd) > 0.35).length >= 3;
    const L = dense(1), R = dense(-1);
    raw[i] = L && R ? 50 : L || R ? Math.max(80, o.margin * 0.6) : o.margin;
  }
  const out = new Array(segN), W = 60; // máximo en una ventana de ±120 m (sin cortes bruscos)
  for (let i = 0; i < segN; i++) { let m = 0; for (let k = Math.max(0, i - W); k <= Math.min(segN - 1, i + W); k += 5) m = Math.max(m, raw[k]); out[i] = Math.min(o.margin, m); }
  return out;
}
// ---------- Modelos de elevación propios (GeoTIFF): MDE-Ar del IGN, Copernicus, ALOS, LiDAR rasterizado ----------
// Lector de GeoTIFF: sin compresión, LZW o Deflate; predictor 2/3; enteros o float; tiras o mosaicos;
// coordenadas geográficas, Gauss-Krüger POSGAR (fajas 1-7) o UTM.
async function inflateZ(u8) { const ds = new DecompressionStream('deflate'); const out = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer(); return new Uint8Array(out); }
function lzwDecode(src, outLen) {
  const out = new Uint8Array(outLen); let op = 0, bitPos = 0, codeLen = 9; let dict = [], prev = null;
  const reset = () => { dict = []; for (let i = 0; i < 256; i++) dict.push([i]); dict.push(null, null); codeLen = 9; };
  const read = () => { let v = 0; for (let i = 0; i < codeLen; i++) { const byte = src[(bitPos + i) >> 3]; v = (v << 1) | ((byte >> (7 - ((bitPos + i) & 7))) & 1); } bitPos += codeLen; return v; };
  reset();
  while ((bitPos + codeLen) <= src.length * 8 && op < outLen) {
    const code = read(); if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry = code < dict.length && dict[code] ? dict[code] : prev ? prev.concat([prev[0]]) : null; if (!entry) break;
    for (const b of entry) { if (op < outLen) out[op++] = b; }
    if (prev) dict.push(prev.concat([entry[0]]));
    prev = entry;
    if (dict.length + 1 >= (1 << codeLen) && codeLen < 12) codeLen++;
  }
  return out;
}
// Transversa de Mercator inversa (elipsoide WGS84/GRS80)
function tmInverse(E, N, lon0, k0, FE, FN) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), x = (E - FE) / k0, y = (N - FN) / k0;
  const M = y, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, D = x / N1;
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 * D2R + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
  return [lat / D2R, lon / D2R];
}
function tmForward(lat, lon, lon0, k0, FE, FN) { // por iteración sobre la inversa (suficiente para muestrear)
  let E = FE + (lon - lon0) * 111320 * Math.cos(lat * D2R) * k0, Nn = FN + lat * 110574 * k0;
  for (let it = 0; it < 6; it++) { const [la, lo] = tmInverse(E, Nn, lon0, k0, FE, FN); E += (lon - lo) * 111320 * Math.cos(lat * D2R) * k0; Nn += (lat - la) * 110574 * k0; }
  return [E, Nn];
}
function crsFromEPSG(code) {
  if (!code || code === 4326 || code === 4258 || code === 5340 || code === 4190 || code === 4694 || code === 4269) return { geo: true, name: 'geográficas (lat/lon)' };
  if (code >= 5343 && code <= 5349) { const f = code - 5342; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 2007 / Argentina faja ${f}` }; }
  if (code >= 22181 && code <= 22187) { const f = code - 22180; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 94 / Argentina faja ${f}` }; }
  if (code >= 22171 && code <= 22177) { const f = code - 22170; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 98 / Argentina faja ${f}` }; }
  if (code >= 32701 && code <= 32760) { const z = code - 32700; return { tm: [-183 + 6 * z, 0.9996, 500000, 10000000], name: `UTM ${z}S` }; }
  if (code >= 32601 && code <= 32660) { const z = code - 32600; return { tm: [-183 + 6 * z, 0.9996, 500000, 0], name: `UTM ${z}N` }; }
  return null;
}
async function readGeoTIFF(buf, name) {
  const v = new DataView(buf), le = v.getUint16(0) === 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
  if (u16(2) !== 42) throw new Error('no es un TIFF clásico (BigTIFF no soportado)');
  const ifd = u32(4), n = u16(ifd), tags = {};
  const TS = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = (TS[type] || 1) * cnt, off = sz <= 4 ? e + 8 : u32(e + 8), vals = [];
    for (let k = 0; k < cnt; k++) { const o = off + k * (TS[type] || 1);
      vals.push(type === 3 ? u16(o) : type === 4 ? u32(o) : type === 12 ? v.getFloat64(o, le) : type === 11 ? v.getFloat32(o, le) : type === 2 || type === 1 || type === 7 ? v.getUint8(o) : type === 8 ? v.getInt16(o, le) : type === 9 ? v.getInt32(o, le) : type === 16 ? Number(v.getBigUint64(o, le)) : u32(o)); }
    tags[tag] = type === 2 ? String.fromCharCode(...vals).replace(/\0+$/, '') : vals;
  }
  const W = tags[256][0], H = tags[257][0], bps = (tags[258] || [8])[0], comp = (tags[259] || [1])[0], pred = (tags[317] || [1])[0], fmt = (tags[339] || [1])[0], spp = (tags[277] || [1])[0];
  const rgbMode = spp >= 3 && bps === 8; if (spp !== 1 && !rgbMode) throw new Error('el GeoTIFF tiene varias bandas: se espera una (altura) o una imagen RGB de 8 bits (ortofoto)');
  if (comp === 7) throw new Error('compresión JPEG no soportada: exportalo desde QGIS con compresión DEFLATE o LZW');
  if (![1, 5, 8, 32946].includes(comp)) throw new Error(`compresión ${comp} no soportada (usá sin compresión, LZW o Deflate)`);
  const scale = tags[33550], tie = tags[33922]; if (!scale || !tie) throw new Error('el archivo no tiene georreferencia (ModelPixelScale/ModelTiepoint)');
  const gk = tags[34735] || [], keys = {}; for (let i = 4; i + 3 < gk.length; i += 4) keys[gk[i]] = gk[i + 3];
  const epsg = keys[3072] || keys[2048] || (keys[1024] === 2 ? 4326 : 0), crs = crsFromEPSG(epsg) || (keys[1024] === 2 ? { geo: true, name: 'geográficas' } : null);
  if (!crs) throw new Error(`sistema de coordenadas EPSG ${epsg || '?'} no soportado (usá geográficas, POSGAR fajas o UTM)`);
  const nodata = tags[42113] != null ? parseFloat(tags[42113]) : -32768;
  const bpsB = bps / 8 * (rgbMode ? spp : 1), grid = rgbMode ? null : new Float32Array(W * H).fill(NaN), rgba = rgbMode ? new Uint8ClampedArray(W * H * 4) : null;
  const tiled = !!tags[322], tw = tiled ? tags[322][0] : W, th = tiled ? tags[323][0] : (tags[278] || [H])[0];
  const offs = tiled ? tags[324] : tags[273], cnts = tiled ? tags[325] : tags[279], across = Math.ceil(W / tw);
  for (let b = 0; b < offs.length; b++) {
    let raw = new Uint8Array(buf, offs[b], cnts[b]);
    const rows = tiled ? th : Math.min(th, H - b * th), need = tw * rows * bpsB;
    if (comp === 5) raw = lzwDecode(raw, need); else if (comp === 8 || comp === 32946) raw = await inflateZ(raw);
    let dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    if (pred === 3) { // predictor de punto flotante: bytes reordenados + diferencias
      const bytes = new Uint8Array(raw); for (let r = 0; r < rows; r++) { const o = r * tw * bpsB; for (let i = 1; i < tw * bpsB; i++) bytes[o + i] = (bytes[o + i] + bytes[o + i - 1]) & 255;
        const tmp = bytes.slice(o, o + tw * bpsB); for (let i = 0; i < tw; i++) for (let k = 0; k < bpsB; k++) bytes[o + i * bpsB + k] = tmp[k * tw + i]; } // queda en orden big-endian
      dv = new DataView(bytes.buffer); }
    const x0 = tiled ? (b % across) * tw : 0, y0 = tiled ? Math.floor(b / across) * th : b * th;
    if (rgbMode) { const u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      for (let r = 0; r < rows; r++) { const acc = [0, 0, 0, 0];
        for (let c = 0; c < tw; c++) { const X = x0 + c, Y = y0 + r;
          for (let s2 = 0; s2 < Math.min(spp, 4); s2++) { let val = u8[(r * tw + c) * spp + s2]; if (pred === 2) { acc[s2] = c ? (acc[s2] + val) & 255 : val; val = acc[s2]; } if (X < W && Y < H) rgba[(Y * W + X) * 4 + s2] = val; }
          if (spp === 3 && X < W && Y < H) rgba[(Y * W + X) * 4 + 3] = 255; } }
      continue; }
    for (let r = 0; r < rows; r++) { let acc = 0;
      for (let c = 0; c < tw; c++) {
        const o = (r * tw + c) * bpsB; if (o + bpsB > dv.byteLength) break;
        const lit = pred === 3 ? false : le;
        let val = fmt === 3 ? (bpsB === 4 ? dv.getFloat32(o, lit) : dv.getFloat64(o, lit)) : fmt === 2 ? (bpsB === 2 ? dv.getInt16(o, le) : bpsB === 4 ? dv.getInt32(o, le) : dv.getInt8(o)) : (bpsB === 2 ? dv.getUint16(o, le) : bpsB === 4 ? dv.getUint32(o, le) : dv.getUint8(o));
        if (pred === 2) { acc = c ? acc + val : val; if (fmt === 2 && bpsB === 2) acc = (acc << 16) >> 16; val = acc; }
        const X = x0 + c, Y = y0 + r; if (X < W && Y < H) grid[Y * W + X] = val === nodata || val < -1000 || val > 9000 ? NaN : val;
      } }
  }
  const sx = scale[0], sy = scale[1], ox = tie[3] - tie[0] * sx, oy = tie[4] + tie[1] * sy;
  const R = { name, W, H, grid, crs, epsg, sx, sy, ox, oy, rgbMode };
  if (rgbMode) { R.rgb = (lat, lon) => { const [fx, fy] = R.toPix(lat, lon), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return null; const k = (j * W + i) * 4; if (rgba[k + 3] < 128 || (rgba[k] + rgba[k + 1] + rgba[k + 2] === 0)) return null;
    const a = fx - i, b2 = fy - j, o = [0, 0, 0]; for (let c = 0; c < 3; c++) o[c] = rgba[k + c] * (1 - a) * (1 - b2) + rgba[k + 4 + c] * a * (1 - b2) + rgba[k + W * 4 + c] * (1 - a) * b2 + rgba[k + W * 4 + 4 + c] * a * b2; return o; }; }
  R.toPix = (lat, lon) => { let X, Y; if (crs.geo) { X = lon; Y = lat; } else { [X, Y] = tmForward(lat, lon, ...crs.tm); } return [(X - ox) / sx - 0.5, (oy - Y) / sy - 0.5]; };
  if (!rgbMode) R.sample = (lat, lon) => { const [fx, fy] = R.toPix(lat, lon), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN; const a = fx - i, b = fy - j, g = grid;
    return g[j * W + i] * (1 - a) * (1 - b) + g[j * W + i + 1] * a * (1 - b) + g[(j + 1) * W + i] * (1 - a) * b + g[(j + 1) * W + i + 1] * a * b; };
  R.resM = crs.geo ? sx * 111320 * Math.cos((oy - H * sy / 2) * D2R) : sx;
  let mn = Infinity, mx = -Infinity, ok = 0; if (rgbMode) { R.valid = 1; return R; } for (let i = 0; i < grid.length; i += 7) if (!isNaN(grid[i])) { mn = Math.min(mn, grid[i]); mx = Math.max(mx, grid[i]); ok++; }
  R.min = mn; R.max = mx; R.valid = ok / Math.ceil(grid.length / 7);
  return R;
}
// ficha de cada fuente de elevación: resolución, precisión, procedencia y si incluye copas de árboles
function elevSourceInfo(R) {
  const n = R.name.toLowerCase(), res = R.resM;
  const kind = /mde|ign/.test(n) ? { src: 'IGN Argentina (MDE-Ar)', prec: '≈2 m vertical (dato del IGN para MDE-Ar v2.1)', dsm: 'combina SRTM y ALOS: puede incluir parte de la altura de los árboles' }
    : /cop|glo/.test(n) ? { src: 'Copernicus DEM', prec: 'pocos metros (según su documentación)', dsm: 'modelo de superficie: incluye árboles y edificios' }
    : /alos|aw3d/.test(n) ? { src: 'ALOS AW3D30', prec: 'pocos metros', dsm: 'modelo de superficie: incluye árboles' }
    : /lidar|las|dtm|mdt/.test(n) || res <= 5 ? { src: 'alta resolución (LiDAR / fotogrametría)', prec: 'decímetros a 1 m, según el relevamiento', dsm: 'si es MDT, es el suelo sin árboles' }
    : { src: 'archivo propio', prec: 'desconocida: depende de la fuente', dsm: 'verificar si es de terreno o de superficie' };
  return { ...kind, res, note: res >= 10 ? `con ${res.toFixed(0)} m por píxel no reproduce baches, serruchos ni irregularidades de pocos centímetros` : `${res.toFixed(1)} m por píxel: puede mostrar cunetas y desniveles chicos` };
}
function renderElevSources() {
  const el = $('#elevInfo'); if (!el) return;
  const rows = [`<b>Copernicus DEM GLO-30</b> (vía el catálogo abierto de HOT): 30 m por píxel, medido por radar entre 2011 y 2015; es el modelo libre más preciso con cobertura mundial. Es un modelo de superficie: en el bosque incluye parte de la altura de los árboles. Se usa por defecto; donde no hay dato, Terrarium.`, `<b>Satélite (Terrarium / AWS):</b> mezcla de SRTM y otras fuentes, ~30 m por píxel en Argentina, error típico de varios metros; en el bosque mide parte de la altura de las copas. <i>Interpolado: no reproduce detalles chicos.</i>`];
  for (const R of DEM.custom) { const I = elevSourceInfo(R); rows.unshift(`<b>${R.name}</b> — ${I.src}. ${I.res.toFixed(1)} m por píxel, ${R.crs.name}, alturas de ${R.min.toFixed(0)} a ${R.max.toFixed(0)} m. Precisión: ${I.prec}. ${I.dsm}; ${I.note}. <b>Tiene prioridad</b> donde cubre.`); }
  if (S.gpsTrack && S.gpsTrack.some(p => +p[2])) rows.unshift(`<b>GPS del recorrido</b> (${S.gpsTrack.length.toLocaleString()} puntos): altura del vehículo, suavizada; error típico de 3 a 10 m por punto, pero la tendencia de subidas y bajadas es fiel. Se usa en el camino si "Altura del camino desde el GPS" está activado.`);
  el.innerHTML = rows.map(r => `<div style="margin:4px 0">• ${r}</div>`).join('');
}
// ---------- Buscar el camino real entre dos puntos (por caminos del mapa, sin inventar): alternativas ----------
const ROUTE_COST = { motorway: 60, trunk: 50, primary: 40, secondary: 6, tertiary: 2.2, minor: 1.4, service: 1.3, track: 1, busway: 5, raceway: 5 };
function edgeLen(e) { let L = 0; for (let i = 1; i < e.pts.length; i++) L += map.distance(e.pts[i - 1], e.pts[i]); return L; }
function dijkstra(src, dst, costOf) {
  const dist = new Map([[src, 0]]), prev = new Map(), heap = [[0, src]], done = new Set();
  const push = it => { heap.push(it); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, u] = pop(); if (done.has(u)) continue; done.add(u); if (u === dst) break;
    for (const id of G.adj.get(u) || []) { const e = G.edges.get(id), w = e.a === u ? e.b : e.a, nd = d + costOf(e); if (nd < (dist.get(w) ?? Infinity)) { dist.set(w, nd); prev.set(w, [u, id]); push([nd, w]); } }
  }
  if (!prev.has(dst) && src !== dst) return null;
  const edges = []; for (let k = dst; k !== src; k = prev.get(k)[0]) edges.unshift(prev.get(k)[1]);
  return edges;
}
async function findAlternatives() {
  const A = parseLL($('#stA').value), Bp = parseLL($('#stB').value);
  if (!A || !Bp) { setInfo('Para buscar caminos, pegá las coordenadas de inicio y de fin.'); return; }
  const avoid = $('#avoidMain').checked;
  // descargar un corredor alrededor de la línea inicio-fin (ancho: 25% de la distancia, mínimo 5 km a cada lado)
  const dist = map.distance(A, Bp), half = Math.max(5000, dist * 0.25), steps = Math.max(1, Math.ceil(dist / 6000));
  const dLat = half / 111320, dLon = half / (111320 * Math.cos(A[0] * D2R));
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, la = A[0] + (Bp[0] - A[0]) * t, lo = A[1] + (Bp[1] - A[1]) * t;
    setInfo(`Descargando los caminos de la zona… ${Math.round(t * 100)}%`);
    try { await loadTiles(L.latLngBounds([la - dLat, lo - dLon], [la + dLat, lo + dLon]), 900); } catch (e) { setInfo(e.message); return; }
  }
  G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines);
  G.path = []; G.steps = []; G.virtual = []; buildGraph();
  const sA = snap({ lat: A[0], lng: A[1] }), sB = snap({ lat: Bp[0], lng: Bp[1] });
  const dA = sA ? map.distance(A, sA.e.pts[sA.i]) : Infinity, dB = sB ? map.distance(Bp, sB.e.pts[sB.i]) : Infinity;
  if (dA > 400 || dB > 400) { setInfo(`No hay caminos del mapa cerca del ${dA > 400 ? 'inicio' : 'fin'} (a más de 400 m). Marcá esa parte con puntos libres sobre el satélite o importá un GPX.`); drawNet(); return; }
  const ka = virtualAt(sA), kb = virtualAt(snap({ lat: Bp[0], lng: Bp[1] }));
  const lenCache = new Map(), lenOf = e => lenCache.get(e.id) ?? (lenCache.set(e.id, edgeLen(e)), lenCache.get(e.id));
  const penal = new Map(), alts = [];
  for (let k = 0; k < 3; k++) {
    const path = dijkstra(ka, kb, e => lenOf(e) * (avoid ? (ROUTE_COST[e.info.cls] || 1.5) * (e.info.unpaved ? 1 : 1.3) : 1) * (penal.get(e.id) || 1));
    if (!path) break;
    const km = path.reduce((s, id) => s + lenOf(G.edges.get(id)), 0) / 1000, main = path.reduce((s, id) => { const e = G.edges.get(id); return s + (['motorway', 'trunk', 'primary'].includes(e.info.cls) ? lenOf(e) : 0); }, 0) / 1000;
    const dirt = path.reduce((s, id) => { const e = G.edges.get(id); return s + (e.info.unpaved || e.info.cls === 'track' ? lenOf(e) : 0); }, 0) / 1000;
    if (!alts.some(a => a.path.length === path.length && a.path.every((x, i) => x === path[i]))) alts.push({ path, km, main, dirt });
    for (const id of path) penal.set(id, (penal.get(id) || 1) * 2.5);
  }
  if (S.altLayer) map.removeLayer(S.altLayer);
  if (!alts.length) { setInfo('El mapa no tiene un camino continuo entre esos dos puntos. Completá el hueco con puntos libres o un GPX.'); drawNet(); return; }
  S.alts = alts; S.altStart = ka;
  const cols = ['#ffd200', '#00d4ff', '#ff6ad5'];
  S.altLayer = L.layerGroup(alts.map((a, i) => L.polyline(a.path.flatMap(id => G.edges.get(id).pts), { color: cols[i], weight: 6 - i, opacity: 0.85 })
    .bindTooltip(`Opción ${i + 1}: ${a.km.toFixed(1)} km · ${a.dirt.toFixed(1)} km de tierra · ${a.main.toFixed(1)} km por ruta principal`, { sticky: true })
    .on('click', () => useAlternative(a, ka)))).addTo(map);
  map.fitBounds(L.latLngBounds(A, Bp).pad(0.1));
  $('#routeInfo').innerHTML = ('Encontré ' + alts.length + ' opción(es) por caminos del mapa. ' + alts.map((a, i) => `<b style="color:${cols[i]}">Opción ${i + 1}</b>: ${a.km.toFixed(1)} km, ${a.dirt.toFixed(1)} km de tierra, ${a.main.toFixed(1)} km por ruta principal`).join(' · ') + '. Revisalas sobre el satélite y hacé clic en la que corresponde al camino real.');
  drawNet();
}
function useAlternative(a, start) {
  G.path = [start]; G.steps = [0]; let end = start;
  for (const id of a.path) { const e = G.edges.get(id); appendEdge(e, end); end = e.a === end ? e.b : e.a; }
  if (S.altLayer) { map.removeLayer(S.altLayer); S.altLayer = null; }
  drawTrace(); setInfo(`Recorrido elegido: ${a.km.toFixed(1)} km. Podés seguir ajustándolo cruce por cruce o con puntos libres.`);
}
// ---------- Texturas reales del terreno: imágenes con licencia que permite usarlas dentro de la pista ----------
// Esri (el satélite del mapa) se usa solo para ver y analizar: sus condiciones no permiten exportar sus imágenes.
// Para las texturas exportadas se usan: Sentinel-2 cloudless (EOX) y ortofotos propias (dron, IGN, organismos públicos).
const IMG_SOURCES = {
  s2_2016: { name: 'Sentinel-2 cloudless 2016 (EOX)', url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', z: 14, res: 10, date: '2016–2017',
    lic: 'CC BY 4.0: uso libre con atribución', attr: 'Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)' },
  s2_2024: { name: 'Sentinel-2 cloudless 2024 (EOX)', url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg', z: 14, res: 10, date: '2024',
    lic: 'CC BY-NC-SA 4.0: solo uso no comercial, con atribución, y lo que publiques con ella debe compartirse con la misma licencia', attr: 'Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)' },
};
const ORTHO = []; // (desactivado: no se usan ortofotos; queda vacío)
// ---------- Imágenes libres de alta resolución del recorrido (OpenAerialMap y datos abiertos de Maxar/Vantor, vía HOT) ----------
// Se buscan solas en el catálogo STAC; solo se usan las que tienen licencia abierta, y su atribución va en LICENCIAS_DATOS.txt.
function freeLicense(l) { const L = String(l || '').toUpperCase().replace(/_/g, '-');
  if (/CC0|PDDL|PUBLIC DOMAIN/.test(L)) return { ok: true, nc: false, name: 'CC0 / dominio público' };
  if (/BY-NC|BY NC/.test(L)) return { ok: true, nc: true, name: 'CC BY-NC (solo uso no comercial, con atribución)' };
  if (/CC-BY|CC BY|ODBL|ODC-BY/.test(L)) return { ok: true, nc: false, name: L.includes('ODBL') ? 'ODbL (con atribución)' : 'CC BY (uso libre con atribución)' };
  return { ok: false, name: l || 'sin licencia declarada' }; }
function imageryAt(lat, lon, S2) { for (const R of ORTHO) { const v = R.rgb(lat, lon); if (v) return [v, 'O']; } if (S2) { const v = S2.rgb(lat, lon); if (v) return [v, 'S']; } return [null, 'G']; }
// textura propia de cada sector del terreno (240 m x 240 m): el detalle de cada suelo + el color real de la imagen
// ---------- Terreno con materiales internos ----------
// Cada sector del terreno se pinta mezclando las texturas internas (pasto, bosque, campo, humedal, roca, barro, nieve):
// cuánto de cada una sale del tipo de suelo del mapa, la pendiente (roca), la cercanía al agua (barro, suelo húmedo) y la
// altura (pasto más seco arriba). Los límites se corren con ruido: manchas naturales, nunca líneas rectas.
// pasto de los costados (cintas del camino) con el MISMO material y la misma proyección que el terreno de su sector:
// la unión cinta/terreno queda invisible (sin borde en serrucho ni cambio de textura). La malla física (nombre) no cambia.
// OC-V1 (PENDING): las bandas sb_* / SIDEVIS_* NO se reproyectan acá. Su nombre no pasa /^\d+[A-Z_]+$/ y hacerlo
// reescribiría sus vértices (geometría de la banda visual); se conserva el filtro actual para no tocar la calzada.
function sideToTerrain(list) {
  const T = S.terrMap; if (!T) return list; const out = []; let k = 0;
  for (const m of list) {
    if (m.terrain || !m.route || !(m.mat === 'grass' || /^side_[a-d]$/.test(m.mat)) || !/^\d+[A-Z_]+$/.test(m.name)) { out.push(m); continue; }
    const key = m.name.replace(/^\d+/, ''), by = new Map();
    for (const f of m.f) { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]], cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
      const ci = Math.floor((cx - T.x0) / T.size) * T.CH, cj = Math.floor((cy - T.y0) / T.size) * T.CH, nm = 'tc_' + ci + '_' + cj, g = TEX[nm] ? nm : null;
      let G = by.get(g); if (!G) by.set(g, G = { ci, cj, f: [] }); G.f.push(f); }
    for (const [nm, G] of by) {
      if (!nm) { out.push(Object.assign({}, m, { f: G.f })); continue; }
      const x0 = T.x0 + G.ci * T.res, y0 = T.y0 + G.cj * T.res, map = new Map(), nmH = { ...m, name: `${8000 + k++}${key}`, mat: nm, v: [], uv: [], f: [], n: m.n ? [] : undefined, sideTerr: true };
      const vid = i => { if (map.has(i)) return map.get(i); const v = m.v[i]; nmH.v.push(v); nmH.uv.push([(v[0] - x0) / T.size, (v[1] - y0) / T.size]); if (nmH.n) nmH.n.push(m.n[i]); map.set(i, nmH.v.length - 1); return nmH.v.length - 1; };
      for (const f of G.f) nmH.f.push([vid(f[0]), vid(f[1]), vid(f[2])]); if (!nmH.n) delete nmH.n; out.push(nmH); }
  }
  return out;
}
// ---------- Etapa 7 · bandas de los costados (sb_L_n / sb_R_n): multicapa como el camino ----------
// Por costado y por tramo de 100 m: color base pintado (tono de cada franja, humedad del canal, sombra de los terrones), máscara de 4 canales
// (R ripio suelto/piedras · G tierra del canal y del cordón · B pasto · A banquina de tierra compactada con piedras, fotos 6891/6893) y encima los
// detalles de las fotos del preset a escala real (DETAIL 'side': 0,8 m por repetición). Límites entre franjas irregulares (ruido de 5 cm a 1,7 m),
// el tipo de borde se mezcla por manchas donde cambia y los terrones se sombrean con el MISMO ruido que levanta la malla (Core.clodN).
const SBP = { NU: 512, NV: 8192, MU: 64, MV: 1024 };
// Tramos largos (10/12): la vista previa y el editor usan las bandas a 1/4 × 1/8 (≈0,5 MB por pieza en vez de 16 MB); el ZIP las pinta
// a resolución completa de a una al exportar (withFullSideBand) y las suelta: el resultado exportado es el mismo píxel a píxel.
const SB_PREVIEW = { NU: 128, NV: 1024, on: true }; // test226: 160 px/m no cambió nada (4× más pesado): vuelve a 80 // test203: 80 px/m a lo largo (antes 20: borroso) // test193: 512 px a lo ancho (más grano) // Etapa 7: 2,5 cm/px a lo ancho (antes 5 cm)
// test28 (Claude 30/11, rechazo test27): canvas de la FOTO DEL CAMINO para pintar la banda de la cuneta.
let _ROAD_PHOTO_CV = null;
function roadPhotoCanvas() {
  if (_ROAD_PHOTO_CV) return _ROAD_PHOTO_CV;
  const b = rbrPhotoBytes();
  return (_ROAD_PHOTO_CV = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
}
// Nivel 1 punto 3 (Tarea D): el pintado de sb_* tarda ~100 s y el viewport no lo necesita para la vista lejana; se difiere al export.
const DEFER = { active: false, done: false, road: null, side: null, horizon: null, detail: null, genId: null };
let _TAL_CV = null;
function taludCanvas() { if (_TAL_CV) return _TAL_CV; const b = typeof taludBytes === 'function' ? taludBytes() : null; if (!b) return null; try { return (_TAL_CV = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); } catch (e) { return null; } }
let _CUN_CV = null;
function cunetaCanvas() { if (_CUN_CV) return _CUN_CV; const b = cunetaBytes(); if (!b) return null; try { return (_CUN_CV = ddsToCanvas(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); } catch (e) { return null; } }
function sbMeans() { const stamp = PACK.stamp + '|' + EXPORT_MATERIAL_MODE; if (SBP.mean && SBP.mean.stamp === stamp) return SBP.mean;
  const rg = typeof RGLIB !== 'undefined' && RGLIB.on && RGLIB.on(), it = r => rg ? RGLIB.item(r) : null;
  const photo = EXPORT_MATERIAL_MODE === 'photo';
  // v10: en modo foto la banda se pinta con los tiles reales de las fotos de bordes (Tarea F2),
  // no con las texturas procedurales del preset. `mean` absorbe el cambio de tono.
  // test28 (rechazo test27: parches de otro tono y linea con la cuneta): en photo TODOS los roles de
  // suelo (ripio, canal, cordon, banquina, piedras del borde) salen de la MISMA foto del camino; solo
  // el pasto sigue con su tile. La cuneta continúa el piso y se oscurece por el tono por franja.
  const cvOf = photo ? (role, tex) => role === 'det_grass' && taludCanvas() ? taludCanvas() /* test191: pasto = foto del talud */ : role === 'grass' ? tfCanvas('tf_pasto_ralo') : role === 'det_dirt' && cunetaCanvas() ? cunetaCanvas() /* test183: canal y pared con la foto de la cuneta */ : roadPhotoCanvas()
    : (role, tex) => (it(role) && it(role).cv) || TEX[tex] || TEX.grass;
  const mean = cv => { const c = scaleCanvas(cv, 32), d = c.getContext('2d').getImageData(0, 0, 32, 32).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; } return m.map(v => v / 1024); };
  return (SBP.mean = { stamp, src: { loose: cvOf('det_loose', 'loose'), dirt: cvOf('det_dirt', 'ditchbot'), grass: cvOf('det_grass', 'grass'), shoulder: cvOf('det_berm', 'verge'), stones: cvOf('stones_e', 'loose') },
    loose: mean(cvOf('det_loose', 'loose')), dirt: mean(cvOf('det_dirt', 'ditchbot')), grass: mean(cvOf('det_grass', 'grass')), shoulder: mean(cvOf('det_berm', 'verge')), stones: mean(cvOf('stones_e', 'loose')) }); }
// detalles de la banda: 256 × 4096 (0,8 m × 12,8 m por repetición, misma proporción que la banda 6,4 × 102,4 m con mult 8), sin patrón repetido
function sbDetails() { const S0 = sbMeans(); if (SBP.det && SBP.det.stamp === S0.stamp) return SBP.det;
  const mk = (cv, seed) => bombDetail(normDetail(cv, 512), 256, 4096, 256, seed), T = { cv: mk(S0.src.loose, 71), g: mk(S0.src.dirt, 73), b: mk(S0.src.grass, 79), a: mk(S0.src.shoulder, 83) };
  T.nm = normalFromCanvas(T.g, 2.2, 0.5); return (SBP.det = { stamp: S0.stamp, T }); }
// Exporta una banda de costado a resolución completa sin dejarla en memoria (tramos largos): pinta, usa y vuelve a la de vista previa.
function sbFullBegin(m) { const low = TEX[m]; if (!/^sb_[LR]_\d+$/.test(m) || !low || !low.__lowres || !S.result || !S.result.res) return null;
  const st = { m, low, lowMk: TEX['mk_' + m] }; TEX[m] = null; TEX['mk_' + m] = null; paintSideBands(S.result.res, new Set([m]), { full: true, noPreview: true }); return st; }
function sbFullEnd(st) { if (!st) return; const full = TEX[st.m]; if (full && full !== st.low) full.width = full.height = 1; TEX[st.m] = st.low; if (st.lowMk) TEX['mk_' + st.m] = st.lowMk; }
function paintSideBands(res, only, opt = {}) {
  const SB = res.sideBands; if (!SB) return 0; const lo = SB_PREVIEW.on && !opt.full; const FULL = LARGO.on ? LARGO.SB : SBP; const S0 = sbMeans(), Wb = res.SB.W, PL = res.SB.P, MG = res.SB.M || 0, NU = lo ? SB_PREVIEW.NU : FULL.NU, NV = lo ? SB_PREVIEW.NV : FULL.NV, MU = SBP.MU, MV = SBP.MV; let np = 0;
  const vn = (x, y, s) => vn2(x, y, s), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const MAT = { A: ['loose', 'loose', 'canal', 'canal', 'cordon'], B: ['loose', 'loose', 'canal', 'canal', 'wall'], C: ['weed', 'shoulder', 'shoulder', 'shoulder', 'cordon'], D: EXPORT_MATERIAL_MODE === 'photo' ? ['loose', 'loose', 'canal', 'wall', 'grass'] /* test195: tierra antes del pasto, como la foto modelo */ : ['stones', 'stones', 'grass', 'grass', 'grass'] };
  // canal de la máscara de cada material: [R ripio, G tierra, B pasto, A banquina]
  const CHN = { loose: [1, 0, 0, 0], stones: [1, 0, 0, 0], canal: [0, 1, 0, 0], cordon: [0.12, 0.88, 0, 0], wall: [0, 1, 0, 0], shoulder: [0.15, 0, 0, 0.85], weed: [0.45, 0, 0.55, 0], grass: [0, 0, 1, 0] };
  const col = new Float32Array(4), msk = new Float32Array(4);
  const PF = (S.edits || []).some(e => e.kind === 'piso' && e.cuneta && e.cuneta !== 'auto') ? PISO_AT : null; // piso de cuneta a mano
  const dat = (cv, seed) => { try { return cv ? { D: RGLIB.dat({ name: 'sb_src_' + seed, cv }, EXPORT_MATERIAL_MODE === 'photo' ? 80 : 40) /* test194: 80 px/m = resolución de la banda */, seed } : null; } catch (e) { return null; } };
  const SBT = SBP.tex && SBP.tex.stamp === S0.stamp ? SBP.tex : (SBP.tex = { stamp: S0.stamp, loose: dat(S0.src.loose, 601), stones: dat(S0.src.stones, 603), shoulder: dat(S0.src.shoulder, 607), dirt: dat(S0.src.dirt, 611), grass: dat(S0.src.grass, 613) });
  const LS = S0.loose[0] + S0.loose[1] + S0.loose[2], DK = EXPORT_MATERIAL_MODE === 'photo' ? 1.1 * LS / Math.max(1, S0.dirt[0] + S0.dirt[1] + S0.dirt[2]) : 1, GK = EXPORT_MATERIAL_MODE === 'photo' ? [0.74, 0.84, 0.6] /* test224: pasto de banda +20% (franja oscura); test218: sin franja oscura azulada; test216: más verde; test215: mismo tono que el talud (foto modelo) */.map((f, i) => f * S0.loose[i] / Math.max(1, S0.grass[i])) : [1, 1, 1]; // test192: cuneta ≈0,9 y pasto ≈0,7 del brillo del camino (foto modelo)
  const ROAD_TONE = EXPORT_MATERIAL_MODE === 'photo' && S0.loose ? S0.loose.slice() /* test191: misma escala que las fotos calibradas */ : [164, 159, 148]; // mediana de det_ripio_T.dds antes de la calibración (misma curva que los suelos)
  const sample = (d, arc, ak, W, old, side) => { // color base + máscara en (d, arc)
    const a2 = arc + 0.22 * (vn(d / 1.7, arc / 0.9, 501 + side) - 0.5) + 0.1 * (vn(d / 0.45, arc / 0.35, 503 + side) - 0.5);
    // S2: el contraste entre sb_R_7 y rs_9/rs_10 se suaviza en ~1 m con un borde ruidoso.
    const ancho = 0.95 + 0.5 * (0.7 * vn(d / 1.3, 4.7, 909) + 0.3 * vn(d / 0.35, 1.9, 911));
    const edge = Math.max(0, Math.min(1, 1 - (arc + 0.18 * (vn(d / 0.8, 2.3, 907) - 0.5)) / ancho));
    // H2: en vez de elegir una franja con un escalón, se funden las 5 con pesos en 0,3 m alrededor de cada límite.
    const beyond = false, fw = rgFranjaWeights(a2, ak, 2.2) /* test231 (Lucas: degradar más el marrón); test217: fondo en U, sin raya oscura */ /* test183 (Lucas: transiciones invisibles): mezcla de 0,9 m entre franjas */, gB = rgSmooth01((a2 - ak[5] + 0.6) / 0.9) /* test184: el pasto ya está completo antes del final de la banda (sin corte con la malla de pasto) */; for (let k = 0; k < 5; k++) fw[k] *= 1 - gB; fw.push(gB); // pasto del talud también fundido (antes corte en ak[5])
    const nt = vn(d / 6, arc / 2.5, 509 + side); let acc = 0, ty = 'B'; const tot = W.A + W.B + W.C + W.D || 1; for (const tt of ['A', 'B', 'C', 'D']) { acc += W[tt] / tot; if (nt <= acc + 1e-6) { ty = tt; break; } }
    const macro = 0.93 + 0.14 * vn(d / 9, arc / 3, 511 + side);
    let cr = 0, cg = 0, cb = 0, m0 = 0, m1 = 0, m2 = 0, m3 = 0, wsum = 0;
    for (let k = 0; k < 6; k++) {
      const wk = fw[k]; if (wk < 1e-3) continue;
      let mt = k === 5 || beyond ? 'grass' : MAT[ty][k]; if (mt === 'cordon' && old) mt = 'grass';
      let barro = false; if (!beyond && k >= 1 && PF) { const ov = PF(d, side); if (ov) { mt = ov === 'igual' ? 'loose' : ov === 'piedras' ? 'stones' : ov === 'pasto' ? 'grass' : k === 4 ? 'wall' : 'canal'; barro = ov === 'barro'; } }
      let c;
      if (mt === 'grass') c = S0.grass.map((v, i) => v * GK[i] * (0.96 + 0.1 * vn(d / 3.3, arc / 1.7, 513))); // test192: pasto a la escala del camino (foto modelo: talud ≈ 0,7 del camino)
      else if (mt === 'weed') { const f = 0.55; c = S0.grass.map((v, i) => v * f + S0.loose[i] * (1 - f)); }
      else if (mt === 'loose') c = S0.loose.slice(); else if (mt === 'stones') c = S0.stones.slice();
      else if (mt === 'shoulder') c = S0.shoulder.map(v => v * 1.05); // tierra compactada clara (6891 / 6893)
      else { const e = S0.dirt.map(v => v * DK), cl = Core.clodN(d, arc, side), z = k + Math.max(0, Math.min(1, (a2 - ak[k]) / Math.max(0.05, ak[k + 1] - ak[k])));
        if (mt === 'canal') { const wet = (barro ? 0.66 : 0.95) + 0.08 * vn(d / 3, arc, 521); const yE = (e[0] + e[1] + e[2]) / 3; c = [0, 1, 2].map(i => (yE + (e[i] - yE) * 0.35) * wet * [1.0, 0.88, 0.74][i]); } // test204: marrón apagado, no naranja; test203: marrón (menos amarillo); test201: algo más marrón; test199: marrón apagado (test198 salió naranja) // test184: fondo marrón (foto modelo: ~0,84 del camino, más cálido) // test28: fondo = piso * 0,82 (espec L1 0,70-0,95), no un parche oscuro
        else { const zf = Math.sin(Math.min(1, Math.max(0, z - 4) / 0.95) * Math.PI * 0.92), sh = 0.84 + 0.6 * (cl - 0.45) * (0.35 + zf); // terrones: luz arriba, sombra en las grietas
          const tone = mt === 'wall' ? (EXPORT_MATERIAL_MODE === 'photo' ? [1.2, 1.17, 1.12] /* test223: la cara del contratalud queda en sombra: compensar (franja oscura) */ : [0.93, 0.91, 0.88]) : [0.96, 0.94, 0.92]; c = [e[0] * tone[0] * sh, e[1] * tone[1] * sh, e[2] * tone[2] * sh]; } } // test28: pared/cordon apenas mas oscuros que el piso (antes 0,82/0,98: parche de otro tono)
      // Etapa 7: textura real de las fotos (no el color medio): muestreo estocástico a 1 m por celda, con el tono de la franja encima
      const TD = SBT[mt === 'weed' ? 'grass' : mt === 'canal' || mt === 'cordon' || mt === 'wall' ? (EXPORT_MATERIAL_MODE === 'photo' && SBT.loose ? 'loose' : 'dirt') /* test229 (Lucas: borroso): la foto de tierra es lisa/manchada; el grano sale de la foto del ripio con el color de la cuneta */ : mt]; if (TD) {
        // v10: en modo foto el tile de las fotos de bordes se muestrea a 1,5 m (el mismo
        // EDGE_TILE de las mallas) y se remata con grano fino de 0,28 m para que la cara del
        // cordón y el talud no queden lisos ni con rayas largas.
        const celda = EXPORT_MATERIAL_MODE === 'photo' ? 3.2 /* test194: celdas grandes (sin cuadritos de 28 cm) */ /* test193: pasto sin manchas grandes */ : (mt === 'grass' || mt === 'weed' ? 1.3 : 0.9);
        const q0 = RGLIB.stoch(TD.D, arc, d, celda, TD.seed + side, true);
        const q1 = edge > 0 ? RGLIB.stoch(TD.D, arc * 2.7, d * 2.7, 0.26, TD.seed + side + 317, true) : q0;
        const q = q0.map((v, i) => v * (1 - edge) + q1[i] * edge), M = TD.D.mean;
        if (mt === 'weed') { const g2 = RGLIB.stoch(SBT.loose.D, arc + 7, d, 0.9, 77, true), M2 = SBT.loose.D.mean; for (let i = 0; i < 3; i++) c[i] = c[i] * 0.5 * (q[i] / Math.max(1, M[i]) + g2[i] / Math.max(1, M2[i])); }
        else { const g0 = EXPORT_MATERIAL_MODE === 'photo' ? (mt === 'grass' || mt === 'weed' ? 0.9 : mt === 'canal' || mt === 'wall' || mt === 'cordon' ? 0.8 /* test230: grano de ripio en la cuneta sin manchas de leopardo */ : 1.6) /* test228 (Lucas: borroso): todo el contraste de la foto; test224: pasto de banda casi sin moteado; test220 (Lucas: borroso) */ /* test197 (Lucas: la foto modelo es de un juego, usarla de inspiración): tierra suave como la referencia, sin moteado fuerte */ : mt === 'loose' || mt === 'stones' || mt === 'shoulder' ? 1.9 : 1.2, gain = g0 * (1 - 0.78 * edge); if (EXPORT_MATERIAL_MODE === 'photo') { const yq = q[0] + q[1] + q[2], yM = Math.max(3, M[0] + M[1] + M[2]), f = Math.max(0.3, 1 + gain * (yq - yM) / yM); for (let i = 0; i < 3; i++) c[i] = c[i] * (0.92 * f + 0.08 * q[i] / Math.max(1, M[i])); /* test228 */ } /* test196: grano por luminancia (por canal daba moteado verde/violeta tipo camuflaje) */ else for (let i = 0; i < 3; i++) c[i] = c[i] * Math.max(0.3, 1 + gain * (q[i] - M[i]) / Math.max(1, M[i]));
          if (EXPORT_MATERIAL_MODE === 'photo') { const qf = RGLIB.stoch(TD.D, arc + 17, d + 11, 0.28, TD.seed + side + 911, true), fg = (mt === 'grass' ? 0.22 : 0.32) * (1 - 0.7 * edge); const lf = ((qf[0] + qf[1] + qf[2]) - (M[0] + M[1] + M[2])) / Math.max(1, M[0] + M[1] + M[2]); for (let i = 0; i < 3; i++) c[i] *= Math.max(0.55, 1 + fg * lf); } /* test220: grano fino por luminancia (nitidez sin manchas de color) */
        } } // más contraste: a 2,5 cm/px el ripio se ve como en la calzada
      const ch = CHN[mt];
      cr += c[0] * macro * wk; cg += c[1] * macro * wk; cb += c[2] * macro * wk;
      m0 += ch[0] * wk; m1 += ch[1] * wk; m2 += ch[2] * wk; m3 += ch[3] * wk; wsum += wk;
    }
    const inv = 1 / (wsum || 1);
    col[0] = cr * inv; col[1] = cg * inv; col[2] = cb * inv;
    if (EXPORT_MATERIAL_MODE === 'photo') { const wk = 1 - Math.min(1, fw[5] || 0); col[0] *= 1 + 0.03 * wk; col[2] *= 1 - 0.05 * wk; } /* test204: menos naranja */ // test198: tierra/banquina más cálidas (en AC sin multicapa salía gris verdosa)
    // S2: el primer ~1 m se funde con el TONO Y EL GRANO de la calzada (no solo con un color medio),
    // con un borde ruidoso: desaparece la raya blanco/negro entre sb_R_7 y rs_9/rs_10.
    if (edge > 0) { const k = 0.85 * edge; for (let c = 0; c < 3; c++) col[c] = col[c] * (1 - k) + ROAD_TONE[c] * k; }
    const e0 = m0 * inv, e1 = m1 * inv * (1 - edge), e2 = m2 * inv * (1 - edge), e3 = m3 * inv * (1 - edge);
    msk[0] = e0 * (1 - edge) + edge; msk[1] = e1; msk[2] = e2; msk[3] = e3; };
  for (const tag of ['L', 'R']) { const rows = SB[tag], side = tag === 'L' ? 1 : -1; if (!rows || rows.length < 2) continue;
    const pieces = new Set(); for (const r of rows) pieces.add(Math.floor(r.d / PL));
    for (const p of pieces) { const name = `sb_${tag}_${p}`; if (only && !only.has(name)) continue;
      const cv = TEX[name] && TEX[name].width === NU ? TEX[name] : document.createElement('canvas'); cv.width = NU; cv.height = NV; const cx = cv.getContext('2d'), im = cx.createImageData(NU, NV), o = im.data;
      const mk = TEX['mk_' + name] && TEX['mk_' + name].width === MU ? TEX['mk_' + name] : document.createElement('canvas'); mk.width = MU; mk.height = MV; const mraw = new Uint8ClampedArray(MU * MV * 4);
      let ri = 0; const at = d => { while (ri < rows.length - 2 && rows[ri + 1].d < d) ri++; while (ri > 0 && rows[ri].d > d) ri--;
        const A = rows[ri], B = rows[Math.min(rows.length - 1, ri + 1)], t = Math.max(0, Math.min(1, (d - A.d) / ((B.d - A.d) || 1))), W = {};
        for (const k of ['A', 'B', 'C', 'D']) W[k] = (A.w[k] || 0) * (1 - t) + (B.w[k] || 0) * t; return { ak: A.arcK.map((v, k) => v + ((B.arcK[k] ?? v) - v) * t), W, old: t < 0.5 ? A.old : B.old }; };
      for (let py = 0; py < NV; py++) { const d = p * PL - MG + (NV - 1 - py + 0.5) / NV * (PL + 2 * MG), R = at(d); // v = 0 abajo (three.js / AC)
        for (let px = 0; px < NU; px++) { const arc = (px + 0.5) / NU * Wb, q = (py * NU + px) * 4; let r = 0, g = 0, b = 0;
          sample(d, arc, R.ak, R.W, R.old, side); r = col[0]; g = col[1]; b = col[2];
          o[q] = Math.min(255, r); o[q + 1] = Math.min(255, g); o[q + 2] = Math.min(255, b); o[q + 3] = 255; } }
      for (let py = 0; py < MV; py++) { const d = p * PL - MG + (MV - 1 - py + 0.5) / MV * (PL + 2 * MG); ri = 0; const R = at(d);
        for (let px = 0; px < MU; px++) { const arc = (px + 0.5) / MU * Wb, q = (py * MU + px) * 4, acc = [0, 0, 0, 0];
          for (const da of [-0.05, 0, 0.05]) { sample(d, arc + da, R.ak, R.W, R.old, side); for (let c = 0; c < 4; c++) acc[c] += msk[c] / 3; }
          for (let c = 0; c < 4; c++) mraw[q + c] = Math.round(acc[c] * 255); } }
      cx.putImageData(im, 0, 0); roadSanitize(cv, 16); cv.__dxt = true; cv.__sb = true; cv.__lowres = lo; TEX[name] = cv;
      mk.__raw = mraw; mk.__rgA = true; { const mi = mk.getContext('2d').createImageData(MU, MV); mi.data.set(mraw); for (let i = 3; i < mi.data.length; i += 4) mi.data[i] = 255; mk.getContext('2d').putImageData(mi, 0, 0); } TEX['mk_' + name] = mk; np++;
      if (!opt.noPreview && PV.mats && PV.mats[name]) { pvDispose(PV.mats[name]); delete PV.mats[name]; if (PV.byMesh) for (const [m, mesh] of PV.byMesh) if (m.mat === name) mesh.material = pvMat(name); } } }
  return np;
}
function terrainLibOn() {
  // En modo foto el terreno lejano NO lleva multicapa (la calzada y las bandas sí), así que
  // el horneado debe poner COLOR REAL en la base; si se dejara la base de luz (228) el campo
  // queda blanco, que es justamente el defecto S1 de v8.
  if (EXPORT_MATERIAL_MODE === 'photo') return false;
  return DETAIL.enabled() && PACK.on && !!PACK.get('det_grass') && !!(PACK.get('det_forest') || PACK.get('det_dirt') || PACK.get('det_rock'));
}
const TERR_MULT = [1, 0.43, 1.31, 0.61]; // escalas relativas de los 4 detalles del terreno en modo mezcla (base 1,3 m: 1,3 · 3,0 · 1,0 · 2,1 m)
async function bakeInternalTerrain(B, ter, meshes, res, rd, env = {}) {
  const TML = terrainLibOn(), TMIX = TML && (!meshes.some(m => m.terrain && m.mat === 'forest') || (typeof PRESETS !== 'undefined' && PRESETS.cur && PRESETS.list[PRESETS.cur] && PRESETS.list[PRESETS.cur].arboles === 0)); DETAIL.tmix = TMIX;
  const smt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const groups = new Map();
  for (const m of meshes) if (m.terrain && m.chunk) { const k = m.chunk.join('_'); (groups.get(k) || groups.set(k, []).get(k)).push(m); }
  const hF = Core.terrainHeightFn(ter, B.bbox, res), H = (x, y) => { const h = hF(x, y); return h == null ? 0 : h; };
  const hs = []; for (const m of meshes) if (m.terrain) for (let i = 0; i < m.v.length; i += 37) hs.push(m.v[i][2]); hs.sort((a, b) => a - b);
  const hLo = hs[Math.floor(hs.length * 0.1)] || 0, hHi = hs[Math.floor(hs.length * 0.9)] || 1;
  const texCache = new Map(), tex = mat => { if (texCache.has(mat)) return texCache.get(mat); const cv = TEX[mat] || TEX.grass, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, o = { d, w: cv.width, h: cv.height }; texCache.set(mat, o); return o; };
  const hsh = (a, b, s) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), a = hsh(i, j, s), b = hsh(i + 1, j, s), c = hsh(i, j + 1, s), e = hsh(i + 1, j + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v; };
  // textura sin patrón repetido: parches de 7 m que toman la textura desde otro lugar, mezclados suave
  const PO = new Map(), po = (cu, cv) => { const key = cu * 100003 + cv; let v = PO.get(key); if (!v) { v = [hsh(cu, cv, 1) * 9, hsh(cu, cv, 3) * 9]; PO.set(key, v); } return v; };
  const SC = [0, 0, 0], samp = (D, x, y, tileM) => { const fu = x / 7, fv = y / 7, i0 = Math.floor(fu), j0 = Math.floor(fv), ax = Math.min(1, Math.max(0, (fu - i0 - 0.2) / 0.6)), ay = Math.min(1, Math.max(0, (fv - j0 - 0.2) / 0.6)), wx = ax * ax * (3 - 2 * ax), wy = ay * ay * (3 - 2 * ay);
    let r = 0, g = 0, b = 0; const xt = x / tileM, yt = -y / tileM;
    for (let c = 0; c < 4; c++) { const di = c & 1, dj = c >> 1, w = (di ? wx : 1 - wx) * (dj ? wy : 1 - wy); if (w < 0.002) continue;
      const o = po(i0 + di, j0 + dj), lu = (xt + o[0]) * D.w, lv = (yt + o[1]) * D.h, tx = ((Math.floor(lu) % D.w) + D.w) % D.w, ty = ((Math.floor(lv) % D.h) + D.h) % D.h, k = (ty * D.w + tx) * 4;
      r += D.d[k] * w; g += D.d[k + 1] * w; b += D.d[k + 2] * w; }
    SC[0] = r; SC[1] = g; SC[2] = b; return SC; };
  const nearWater = (x, y) => { let w = 0; if (env.carve) w = Math.max(w, Math.min(1, env.carve(x, y) * 1.4));
    if (B.landAt) for (const [dx, dy, k] of [[0, 0, 1], [18, 0, 0.6], [-18, 0, 0.6], [0, 18, 0.6], [0, -18, 0.6], [35, 35, 0.35], [-35, -35, 0.35], [35, -35, 0.35], [-35, 35, 0.35]]) { const l = B.landAt(x + dx, y + dy); if (l === 'water' || l === 'wetland') w = Math.max(w, k); }
    return w; };
  const used = new Set(); let n = 0;
  for (const [k, list] of groups) {
    const [ci, cj] = list[0].chunk, x0 = B.bbox.minx + ci * res, y0 = B.bbox.miny + cj * res, size = ter.CH * res;
    const near = rd(x0 + size / 2, y0 + size / 2, size) < size * 0.75, N = near ? 1024 : 512, mpp = size / N;
    // 1) tipo de suelo de cada píxel (de las mallas del terreno)
    const cls = document.createElement('canvas'); cls.width = cls.height = N; const cx = cls.getContext('2d', { willReadFrequently: true });
    const base = list.map(m => m.mat);
    list.forEach((m, mi) => { cx.fillStyle = `rgb(${mi + 1},0,0)`; cx.beginPath();
      for (const f of m.f) { const p = f.map(i => [(m.v[i][0] - x0) / mpp, N - (m.v[i][1] - y0) / mpp]); cx.moveTo(p[0][0], p[0][1]); cx.lineTo(p[1][0], p[1][1]); cx.lineTo(p[2][0], p[2][1]); cx.closePath(); }
      cx.fill(); cx.strokeStyle = cx.fillStyle; cx.lineWidth = 1.5; cx.stroke(); });
    const cd = cx.getImageData(0, 0, N, N).data;
    // materiales en juego: los del mapa + roca + barro (+ nieve si corresponde)
    const M = [...new Set([...base.filter(m => m !== 'water'), 'rock', 'mud'])].filter(m => TEX[m]); const mi = Object.fromEntries(M.map((m, i) => [m, i])); M.forEach(m => used.add(m));
    // 2) pesos en una grilla gruesa (cada ~size/32 m): suelo del mapa (suavizado) + reglas
    const G = 33, W = new Float32Array(G * G * M.length), DRY = new Float32Array(G * G), WET = new Float32Array(G * G), LV = new Float32Array(G * G), step = N / (G - 1), R0 = Math.max(2, Math.round(step * 0.9));
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const px = Math.min(N - 1, Math.round(i * step)), py = Math.min(N - 1, Math.round(j * step)), cnt = new Float32Array(M.length); let tot = 0;
      for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) { const sx = Math.max(0, Math.min(N - 1, px + q * R0)), sy = Math.max(0, Math.min(N - 1, py + r * R0)), c = cd[(sy * N + sx) * 4] - 1, m = base[Math.max(0, Math.min(base.length - 1, c))]; if (mi[m] != null) { cnt[mi[m]]++; tot++; } }
      const x = x0 + i * size / (G - 1), y = y0 + size - j * size / (G - 1), h = H(x, y), e = Math.max(2, res);
      const slope = Math.hypot(H(x + e, y) - H(x - e, y), H(x, y + e) - H(x, y - e)) / (2 * e), wet = nearWater(x, y), o = (j * G + i) * M.length;
      for (let q = 0; q < M.length; q++) W[o + q] = tot ? cnt[q] / tot : (q === 0 ? 1 : 0);
      const rk = Math.max(0, Math.min(1, (slope - 0.55) / 0.6)); W[o + mi.rock] += rk * 1.6; // roca donde la ladera es muy empinada
      if (wet > 0) W[o + mi.mud] += wet * 0.55; // barro y suelo húmedo junto a ríos y arroyos
      DRY[j * G + i] = Math.max(0, Math.min(1, (h - hLo) / Math.max(5, hHi - hLo))) * 0.7 + rk * 0.3 - wet * 0.5;
      WET[j * G + i] = wet; LV[j * G + i] = vn(x / 40, y / 40, 7); // arriba y en laderas, más seco; junto al agua, más verde
    }
    // 3) componer
    const BK = Math.max(1, Math.round(1 / mpp)), NB = Math.ceil(N / BK) + 2, NZ = M.map((_, q) => { const a = new Float32Array(NB * NB);
      for (let by = 0; by < NB; by++) for (let bx = 0; bx < NB; bx++) { const wx = x0 + bx * BK * mpp, wy = y0 + size - by * BK * mpp; a[by * NB + bx] = 0.45 + 1.1 * (vn(wx / 9, wy / 9, 17 + q * 5) * 0.7 + vn(wx / 2.2, wy / 2.2, 41 + q * 3) * 0.3); } return a; });
    const D = M.map(tex), out = document.createElement('canvas'); out.width = out.height = N; const ox = out.getContext('2d'), img = ox.createImageData(N, N), od = img.data, w = new Float32Array(M.length);
    // multicapa (biblioteca cargada): canal de cada material → R pasto · G bosque · B tierra/barro · A roca
    const CH = M.map(m => ['forest'].includes(m) ? 1 : ['mud', 'wetland', 'sand'].includes(m) ? 2 : ['rock', 'powder', 'snow', 'ice'].includes(m) ? 3 : 0);
    const MN = N >> 2, mk = TML ? document.createElement('canvas') : null, mkd = TML ? (mk.width = mk.height = MN, mk.getContext('2d').createImageData(MN, MN)) : null;
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const o = (py * N + px) * 4, wx = x0 + (px + 0.5) * mpp, wy = y0 + size - (py + 0.5) * mpp;
      const fx = px / step, fy = py / step, gi = Math.min(G - 2, Math.floor(fx)), gj = Math.min(G - 2, Math.floor(fy)), a = fx - gi, bb = fy - gj;
      const c00 = (gj * G + gi), c10 = c00 + 1, c01 = c00 + G, c11 = c01 + 1, k00 = (1 - a) * (1 - bb), k10 = a * (1 - bb), k01 = (1 - a) * bb, k11 = a * bb;
      // el suelo del mapa en ese píxel pesa bastante (respeta bordes de bosque, campos), pero con borde ruidoso
      const own = mi[base[Math.max(0, Math.min(base.length - 1, cd[o] - 1))]];
      let sum = 0; const bfx = px / BK, bfy = py / BK, bi = Math.floor(bfx), bj = Math.floor(bfy), ba = bfx - bi, bb2 = bfy - bj, b00 = bj * NB + bi;
      for (let q = 0; q < M.length; q++) { let v = W[c00 * M.length + q] * k00 + W[c10 * M.length + q] * k10 + W[c01 * M.length + q] * k01 + W[c11 * M.length + q] * k11;
        if (q === own) v += 0.45; if (v <= 0.004) { w[q] = 0; continue; }
        const Z = NZ[q]; v *= (Z[b00] * (1 - ba) + Z[b00 + 1] * ba) * (1 - bb2) + (Z[b00 + NB] * (1 - ba) + Z[b00 + NB + 1] * ba) * bb2; v = v * v * v; w[q] = v; sum += v; }
      let r = 0, g = 0, b = 0; if (sum <= 0) { w[own ?? 0] = 1; sum = 1; }
      if (mkd && !(px & 3) && !(py & 3)) { const mo = ((py >> 2) * MN + (px >> 2)) * 4, cc = [0, 0, 0, 0]; for (let q = 0; q < M.length; q++) cc[CH[q]] += w[q] / sum;
        if (TMIX) { // pasto en dos escalas repartido con ruido + manchas de tierra + manchas secas
          const tG = smt(0.36, 0.64, vn(wx / 5.3, wy / 5.3, 71) * 0.65 + vn(wx / 1.7, wy / 1.7, 73) * 0.35), dr0 = Math.max(0, Math.min(1, DRY[c00] * k00 + DRY[c10] * k10 + DRY[c01] * k01 + DRY[c11] * k11));
          const dB = Math.min(0.9, (cc[1] + cc[2] + cc[3]) * smt(0.25, 0.75, vn(wx / 23, wy / 23, 85)) + 0.7 * smt(0.8, 0.93, vn(wx / 6.5, wy / 6.5, 83))), dA = Math.min(0.85, 0.75 * smt(0.52, 0.78, vn(wx / 21, wy / 21, 89)) + 0.3 * dr0) * (1 - dB), gr = Math.max(0, 1 - dB - dA);
          cc[0] = gr * (1 - tG); cc[1] = gr * tG; cc[2] = dB; cc[3] = dA; }
        for (let c = 0; c < 4; c++) mkd.data[mo + c] = Math.round(cc[c] * 255); }
      for (let q = 0; q < M.length; q++) { if (w[q] / sum < 0.02) continue; const c = samp(D[q], wx, wy, M[q] === 'rock' ? 6 : 5), t = w[q] / sum; r += c[0] * t; g += c[1] * t; b += c[2] * t; }
      // variación grande de tono (que no se vea una alfombra pareja) y pasto más seco/amarillento arriba
      const dry = Math.max(0, Math.min(1, DRY[c00] * k00 + DRY[c10] * k10 + DRY[c01] * k01 + DRY[c11] * k11)), lv = 0.92 + 0.16 * LV[c00] * k00 + 0.16 * LV[c10] * k10 + 0.16 * LV[c01] * k01 + 0.16 * LV[c11] * k11;
      const wt = WET[c00] * k00 + WET[c10] * k10 + WET[c01] * k01 + WET[c11] * k11, L = (r + g + b) / 3, t = dry * 0.3; // seco → pajizo; húmedo → más verde
      r = (r * (1 - t) + L * 1.14 * t) * lv * (1 - 0.05 * wt); g = (g * (1 - t) + L * 1.02 * t) * lv * (1 + 0.07 * wt); b = (b * (1 - t) + L * 0.7 * t) * lv * (1 - 0.03 * wt);
      if (TML) { const L2 = 228 * lv * (1 - 0.06 * dry); r = L2 * (1 + 0.05 * dry); g = L2 * (1 + 0.02 * wt); b = L2 * (0.96 - 0.04 * dry); } // la base solo da luz y variación; el color lo ponen los detalles
      od[o] = Math.min(255, r); od[o + 1] = Math.min(255, g); od[o + 2] = Math.min(255, b); od[o + 3] = 255;
    }
    ox.putImageData(img, 0, 0);
    const name = 'tc_' + k; TEX[name] = out; TEX[name].__dxt = true;
    if (mk) { mk.__raw = mkd.data; mk.getContext('2d').putImageData(mkd, 0, 0); TEX['mk_' + name] = mk; /* __raw: el canvas premultiplica alfa y perdería los canales donde no hay roca */ out.__ml = { mult: size / (TMIX ? 1.3 : 4.5), multV: TMIX ? TERR_MULT : null }; /* Etapa 7: en la estepa el detalle del pasto a 1,3 m (a 4,5 m las hojas de la foto quedaban de 40 cm) */ } else delete TEX['mk_' + name];
    for (const m of list) { m.mat = name; m.uv = m.v.map(v => [(v[0] - x0) / size, (v[1] - y0) / size]); }
    n++;
    // cada sector se hornea con canvas (1024×1024 px): en tramos largos hay cientos de sectores,
    // se cede el hilo entre sector y sector para que la página no se congele
    $('#prog').textContent = `Pintando el terreno ${n}/${groups.size}`; await tick();
  }
  return { chunks: n, mats: [...used], ml: TML };
}
function bakeTerrainTextures(B, ter, meshes, res, S2, rd) {
  const groups = new Map();
  for (const m of meshes) if (m.terrain && m.chunk) { const k = m.chunk.join('_'); (groups.get(k) || groups.set(k, []).get(k)).push(m); }
  const detailCache = new Map(), detail = mat => { if (detailCache.has(mat)) return detailCache.get(mat); const cv = TEX[mat] || TEX.grass, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let L = 0; for (let i = 0; i < d.length; i += 4) L += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; const o = { d, w: cv.width, h: cv.height, mean: L / (d.length / 4) || 128 }; detailCache.set(mat, o); return o; };
  const stats = { O: 0, S: 0, G: 0 }, size = ter.CH * res;
  let n = 0;
  for (const [k, list] of groups) {
    const [ci, cj] = list[0].chunk, x0 = B.bbox.minx + ci * res, y0 = B.bbox.miny + cj * res;
    const near = rd(x0 + size / 2, y0 + size / 2, size) < size * 0.75, N = near ? 1024 : 512, mpp = size / N;
    // 1) qué suelo hay en cada píxel: se dibujan los triángulos de cada malla con su número
    const cls = document.createElement('canvas'); cls.width = cls.height = N; const cx = cls.getContext('2d', { willReadFrequently: true });
    const mats = list.map(m => m.mat);
    list.forEach((m, mi) => { cx.fillStyle = `rgb(${mi + 1},0,0)`; cx.beginPath();
      for (const f of m.f) { const p = f.map(i => [(m.v[i][0] - x0) / mpp, N - (m.v[i][1] - y0) / mpp]); cx.moveTo(p[0][0], p[0][1]); cx.lineTo(p[1][0], p[1][1]); cx.lineTo(p[2][0], p[2][1]); cx.closePath(); }
      cx.fill(); cx.strokeStyle = cx.fillStyle; cx.lineWidth = 1.5; cx.stroke(); });
    const cd = cx.getImageData(0, 0, N, N).data;
    // 2) color real de la imagen en una grilla gruesa (se interpola)
    const G = 33, macro = new Float32Array(G * G * 3), src = new Uint8Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = x0 + size * i / (G - 1), y = y0 + size * (1 - j / (G - 1)), [la, lo] = B.P.inv(x, y), [c, s] = imageryAt(la, lo, S2);
      src[j * G + i] = s.charCodeAt(0); if (c) macro.set(c, (j * G + i) * 3); else macro.set([-1, -1, -1], (j * G + i) * 3); }
    for (let q = 0; q < G * G; q++) stats[String.fromCharCode(src[q])]++;
    // 3) componer: el detalle de la textura (piedritas, pasto) con el color de la imagen
    const out = document.createElement('canvas'); out.width = out.height = N; const ox = out.getContext('2d'), img = ox.createImageData(N, N), od = img.data;
    const tileM = 5; // la textura de detalle cubre 5 m
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const o = (py * N + px) * 4, mi = cd[o] - 1, mat = mats[Math.max(0, Math.min(mats.length - 1, mi))], D = detail(mat);
      const wx = x0 + (px + 0.5) * mpp, wy = y0 + size - (py + 0.5) * mpp;
      const tx = ((Math.floor(wx / tileM * D.w) % D.w) + D.w) % D.w, ty = ((Math.floor(-wy / tileM * D.h) % D.h) + D.h) % D.h, dk = (ty * D.w + tx) * 4;
      const fx = px / N * (G - 1), fy = py / N * (G - 1), gi = Math.min(G - 2, Math.floor(fx)), gj = Math.min(G - 2, Math.floor(fy)), a = fx - gi, bb = fy - gj;
      const q00 = (gj * G + gi) * 3, q10 = q00 + 3, q01 = q00 + G * 3, q11 = q01 + 3;
      if (macro[q00] < 0 || macro[q10] < 0 || macro[q01] < 0 || macro[q11] < 0) { od[o] = D.d[dk]; od[o + 1] = D.d[dk + 1]; od[o + 2] = D.d[dk + 2]; od[o + 3] = 255; continue; }
      const lum = (0.3 * D.d[dk] + 0.59 * D.d[dk + 1] + 0.11 * D.d[dk + 2]) / D.mean, k = Math.pow(lum, 0.85);
      for (let c = 0; c < 3; c++) { const mc = macro[q00 + c] * (1 - a) * (1 - bb) + macro[q10 + c] * a * (1 - bb) + macro[q01 + c] * (1 - a) * bb + macro[q11 + c] * a * bb;
        od[o + c] = Math.max(0, Math.min(255, (mc * k) * 0.8 + D.d[dk + c] * 0.2)); }
      od[o + 3] = 255;
    }
    ox.putImageData(img, 0, 0);
    const name = 'tc_' + k; TEX[name] = out; TEX[name].__dxt = true;
    for (const m of list) { m.mat = name; m.uv = m.v.map(v => [(v[0] - x0) / size, (v[1] - y0) / size]); }
    n++;
  }
  const tot = stats.O + stats.S + stats.G || 1;
  return { chunks: n, pO: stats.O / tot, pS: stats.S / tot, pG: stats.G / tot };
}
// compresión DXT1 (texturas grandes del terreno: 8 veces más livianas)
function dxt1Encode(img, w, h) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), out = new Uint8Array(bw * bh * 8); let o = 0;
  const to565 = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3), from565 = c => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
  const blk = new Array(16);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let mn = [255, 255, 255], mx = [0, 0, 0];
    for (let k = 0; k < 16; k++) { const x = Math.min(w - 1, bx * 4 + (k & 3)), y = Math.min(h - 1, by * 4 + (k >> 2)), i = (y * w + x) * 4; blk[k] = [img[i], img[i + 1], img[i + 2]]; for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], img[i + c]); mx[c] = Math.max(mx[c], img[i + c]); } }
    let c0 = to565(...mx), c1 = to565(...mn); if (c0 < c1) [c0, c1] = [c1, c0];
    let idx = 0;
    if (c0 !== c1) { const A = from565(c0), Bc = from565(c1), pal = [A, Bc, A.map((v, c) => (2 * v + Bc[c]) / 3), A.map((v, c) => (v + 2 * Bc[c]) / 3)];
      for (let k = 0; k < 16; k++) { let best = 0, bd = Infinity; for (let p = 0; p < 4; p++) { const d = (blk[k][0] - pal[p][0]) ** 2 + (blk[k][1] - pal[p][1]) ** 2 + (blk[k][2] - pal[p][2]) ** 2; if (d < bd) { bd = d; best = p; } } idx |= best << (k * 2); } }
    out[o++] = c0 & 255; out[o++] = c0 >> 8; out[o++] = c1 & 255; out[o++] = c1 >> 8; out[o++] = idx & 255; out[o++] = (idx >> 8) & 255; out[o++] = (idx >> 16) & 255; out[o++] = (idx >>> 24) & 255;
  }
  return out;
}
// DXT5: color como DXT1 (siempre 4 colores) + bloque de alfa de 8 niveles. Para texturas con transparencia (RBR).
function dxt5Encode(img, w, h) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), out = new Uint8Array(bw * bh * 16); let o = 0;
  const to565 = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3), from565 = c => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
  const blk = new Array(16), al = new Array(16);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let mn = [255, 255, 255], mx = [0, 0, 0], a0 = 0, a1 = 255;
    for (let k = 0; k < 16; k++) { const x = Math.min(w - 1, bx * 4 + (k & 3)), y = Math.min(h - 1, by * 4 + (k >> 2)), i = (y * w + x) * 4; blk[k] = [img[i], img[i + 1], img[i + 2]]; al[k] = img[i + 3];
      a0 = Math.max(a0, al[k]); a1 = Math.min(a1, al[k]); for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], img[i + c]); mx[c] = Math.max(mx[c], img[i + c]); } }
    // alfa: a0 > a1 → 8 niveles interpolados
    if (a0 === a1) { if (a0 === 255) a1 = 254; else a0 = Math.min(255, a1 + 1); }
    const A = [a0, a1]; for (let k = 1; k < 7; k++) A.push(((7 - k) * a0 + k * a1) / 7);
    let bits = 0n; for (let k = 0; k < 16; k++) { let best = 0, bd = Infinity; for (let p = 0; p < 8; p++) { const d = Math.abs(al[k] - A[p]); if (d < bd) { bd = d; best = p; } } bits |= BigInt(best) << BigInt(3 * k); }
    out[o++] = a0; out[o++] = a1; for (let b = 0; b < 6; b++) out[o++] = Number((bits >> BigInt(8 * b)) & 255n);
    let c0 = to565(...mx), c1 = to565(...mn); if (c0 < c1) [c0, c1] = [c1, c0]; if (c0 === c1) { if (c0 < 65535) c0++; else c1--; }
    const P0 = from565(c0), P1 = from565(c1), pal = [P0, P1, P0.map((v, c) => (2 * v + P1[c]) / 3), P0.map((v, c) => (v + 2 * P1[c]) / 3)];
    let idx = 0; for (let k = 0; k < 16; k++) { let best = 0, bd = Infinity; for (let p = 0; p < 4; p++) { const d = (blk[k][0] - pal[p][0]) ** 2 + (blk[k][1] - pal[p][1]) ** 2 + (blk[k][2] - pal[p][2]) ** 2; if (d < bd) { bd = d; best = p; } } idx |= best << (2 * k); }
    out[o++] = c0 & 255; out[o++] = c0 >> 8; out[o++] = c1 & 255; out[o++] = c1 >> 8; out[o++] = idx & 255; out[o++] = (idx >> 8) & 255; out[o++] = (idx >> 16) & 255; out[o++] = (idx >>> 24) & 255;
  }
  return out;
}
// DDS DXT1 / DXT5 con mipmaps, a partir de píxeles RGBA (para RBR: tamaños potencia de dos)
// Etapa 4: bajo el alfa el canvas deja el color en NEGRO; si el juego no aplica el alfa (o lo promedia en los mipmaps)
// ese negro se ve como cuadrados o bordes oscuros. Se rellena el color de los píxeles transparentes con el de los visibles
// vecinos (los visibles quedan idénticos) y los mipmaps se promedian pesando por el alfa.
function bleedRGB(img, w, h, umbral = 8) {
  const n = w * h, ok = new Uint8Array(n), out = new Uint8ClampedArray(img); let falta = 0;
  for (let i = 0; i < n; i++) { ok[i] = img[i * 4 + 3] > umbral ? 1 : 0; if (!ok[i]) falta++; }
  if (!falta || falta === n) return out;
  for (let paso = 0; paso < 64 && falta; paso++) { const nuevo = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (ok[i]) continue; let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = (x + dx + w) % w, yy = (y + dy + h) % h, j = yy * w + xx; if (ok[j]) { r += out[j * 4]; g += out[j * 4 + 1]; b += out[j * 4 + 2]; c++; } }
      if (c) nuevo.push([i, r / c, g / c, b / c]); }
    for (const [i, r, g, b] of nuevo) { out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; ok[i] = 1; falta--; }
    if (!nuevo.length) break; }
  return out;
}
function rgbaToDDS(img, W0, H0, five) {
  if (five) img = bleedRGB(img, W0, H0);
  const levels = []; let w = W0, h = H0;
  for (;;) {
    levels.push(five ? dxt5Encode(img, w, h) : dxt1Encode(img, w, h)); if (w <= 4 || h <= 4) break;
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nd = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const x0 = x * 2, y0 = y * 2, q = [(y0 * w + x0) * 4, (y0 * w + x0 + 1) * 4, ((y0 + 1) * w + x0) * 4, ((y0 + 1) * w + x0 + 1) * 4], o = (y * nw + x) * 4;
      const aS = q.reduce((a, k) => a + img[k + 3], 0); nd[o + 3] = aS / 4; // color promediado pesando por el alfa (sin halo oscuro); si todo es transparente, promedio simple
      for (let c = 0; c < 3; c++) nd[o + c] = five && aS > 0 ? q.reduce((a, k) => a + img[k + c] * img[k + 3], 0) / aS : q.reduce((a, k) => a + img[k + c], 0) / 4; }
    img = nd; w = nw; h = nh;
  }
  const head = new DataView(new ArrayBuffer(128));
  head.setUint32(0, 0x20534444, true); head.setUint32(4, 124, true); head.setUint32(8, 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000, true);
  head.setUint32(12, H0, true); head.setUint32(16, W0, true); head.setUint32(20, Math.max(1, W0 >> 2) * Math.max(1, H0 >> 2) * (five ? 16 : 8), true); head.setUint32(28, levels.length, true);
  head.setUint32(76, 32, true); head.setUint32(80, 0x4, true); head.setUint32(84, five ? 0x35545844 : 0x31545844, true); // 'DXT5' / 'DXT1'
  head.setUint32(108, 0x1000 | 0x400000 | 0x8, true);
  const total = 128 + levels.reduce((a, l) => a + l.length, 0), out = new Uint8Array(total); out.set(new Uint8Array(head.buffer), 0); let p = 128; for (const l of levels) { out.set(l, p); p += l.length; }
  return out;
}
// ---------- Textura continua del camino ----------
// El camino se divide en tramos de 80 m y cada tramo lleva su propia textura "desenrollada" a lo largo del camino:
// sigue las curvas y los cambios de ancho, sin repeticiones visibles. Si hay ortofoto propia, es la foto real del camino;
// si no, se arma con el ripio (sin repetir el patrón), huellas de las ruedas y piedras sueltas en los bordes (generado).
// ---------- REAL PHOTO MATERIAL RECONSTRUCTION: materiales del camino a partir de las fotos reales de Aguas Blancas ----------
// Las fotos se analizaron una vez (colores, piedras, huellas, humedad, bordes y banquinas) y acá se guardan solo esas
// medidas, no las fotos. Con ellas se generan materiales propios (albedo + relieve + normal), que el satélite reparte
// a lo largo del recorrido. Las alturas de piedras y huellas son estimaciones visuales: no hay datos geométricos de ellas.

// ---------- Bioma / región: un solo selector que ajusta vegetación, suelo, piedras, cunetas y relieve ----------
const BIOMES = {
  auto: { name: 'Automático', info: 'Se decide solo por el satélite: bosque, campo, humedad y piso del camino, tramo por tramo.', set: { forest: 'auto', season: 'summer', density: '1', gravelStyle: 'auto', grassType: 'auto', rocks: '1', ditch: 'auto', relief: '1', fences: 'auto' } },
  forest: { name: 'Patagonia bosque', info: 'Lengas con hojas, ripio marrón con huellas, zanjas cavadas, pocas piedras grandes.', set: { forest: 'broad', season: 'summer', density: '1.8', gravelStyle: 'forest', grassType: 'green', rocks: '0.6', ditch: 'auto', relief: '1', fences: 'auto' } },
  forestw: { name: 'Patagonia bosque (otoño/invierno)', info: 'Lengas sin hojas, piso más húmedo y roto, zanjas con barro.', set: { forest: 'broad', season: 'winter', density: '1.8', gravelStyle: 'ab', grassType: 'dry', rocks: '0.6', ditch: 'auto', relief: '1.6', fences: 'auto' } },
  steppe: { name: 'Estepa patagónica', info: 'Campo abierto con coirón seco, ripio gris de canto rodado, alambrados, cunetas bajas.', set: { forest: 'auto', season: 'summer', density: '0.5', gravelStyle: 'steppe', grassType: 'dry', rocks: '1', ditch: 'auto', relief: '0.6', fences: 'always', usnea: '0' } },
  wet: { name: 'Zona húmeda', info: 'Turba y mallín: cunetas bajas con agua y blandas, piso con baches, surcos y barro.', set: { forest: 'auto', season: 'winter', density: '0.5', gravelStyle: 'ab', grassType: 'dry', rocks: '0.6', ditch: 'both', relief: '1.6', fences: 'auto' } },
  tdf: { name: 'Tierra del Fuego', info: 'Bosque de lenga y ñire con barba de viejo en las ramas, árboles inclinados por el viento del oeste, ripio marrón con huellas y zanjas cavadas.', set: { forest: 'broad', season: 'summer', density: '1.8', gravelStyle: 'forest', grassType: 'green', rocks: '0.6', ditch: 'auto', relief: '1', fences: 'auto', treeLean: '1', usnea: '1' } },
  tdfo: { name: 'Tierra del Fuego (otoño)', info: 'Lengas y ñires rojos, naranjas y amarillos, barba de viejo, árboles inclinados por el viento y piso más húmedo.', set: { forest: 'broad', season: 'autumn', density: '1.8', gravelStyle: 'forest', grassType: 'dry', rocks: '0.6', ditch: 'auto', relief: '1.2', fences: 'auto', treeLean: '1', usnea: '1' } },
  mountain: { name: 'Montaña', info: 'Montaña boscosa: costados como en el bosque fueguino; arriba del límite de los árboles, roca y tierra. Ripio suelto, cunetas con piedra y nieve en lo alto.', set: { forest: 'pine', season: 'summer', density: '0.5', gravelStyle: 'steppe', grassType: 'dry', rocks: '1.8', ditch: 'auto', relief: '1', fences: 'none', snow: true } },
};

// ---------- UX-003: origen de cada valor (usuario > bioma > zona > automático) ----------
function nombreCtl(id) { const el = $('#' + id), lb = el && el.closest('label'); return lb ? (lb.childNodes[0] && lb.childNodes[0].textContent || id).trim().replace(/[:(].*$/, '').trim() || id : id; }
if (typeof document !== 'undefined') document.addEventListener('change', ev => { const el = ev.target; if (!ev.isTrusted || !el || !el.id || !el.closest || !el.closest('aside')) return; if (el.type === 'file' || SECRET_INPUT(el.id, el)) return; el.dataset.manual = '1'; el.dataset.origen = 'usuario'; }, true);
function origenes() { const o = {}; document.querySelectorAll('aside [data-origen]').forEach(el => { if (el.id) o[el.id] = el.dataset.origen; }); return o; }
function volverAlAutomatico(id) { const ids = []; (id ? [$('#' + id)].filter(Boolean) : document.querySelectorAll('aside [data-manual]')).forEach(el => { delete el.dataset.manual; el.dataset.origen = 'auto'; ids.push(el.id);
    const bset = (BIOMES[$('#biome') ? $('#biome').value : 'auto'] || BIOMES.auto).set; if (!(el.id in bset)) { if (el.type === 'checkbox') el.checked = el.defaultChecked; else if (el.tagName === 'SELECT') { const o = [...el.options].find(o => o.defaultSelected) || el.options[0]; if (o) el.value = o.value; } else el.value = el.defaultValue; el.dispatchEvent(new Event('change', { bubbles: true })); } }); if ($('#biome')) applyBiome($('#biome').value, true); log(ids.length ? `Volvieron al automático: ${ids.map(nombreCtl).join(', ')}.` : 'No había valores manuales.'); return ids; }
// UX-022: el banco de ripio usaba kind:'bank' igual que el peralte. Proyectos viejos: {kind:'bank', d, int, side} sin d0/d1 = banco de ripio.
// edicionesV = campo `ediciones` del proyecto (2 = guardado con GEO-06: ediciones puntuales en la malla fina de 0,5 m).
// Sin el campo (proyectos guardados antes): lomos, baches, saltos, guardaganados, rasantes y subidas puntuales quedan
// marcados con muestreo: 'estaciones' y se siguen aplicando cada 2 m, como cuando se guardó la pista.
function migrarEdits(ed, edicionesV) { let n = 0, m = 0; const out = ed.map(e => { if (e && e.kind === 'bank' && e.d != null && e.d0 == null && e.d1 == null) { n++; return { ...e, kind: 'gbank', migrado: 'bank→gbank' }; } return e; })
    .map(e => { if (edicionesV !== 2 && e && ED_OFFSET.has(e.kind) && e.muestreo == null && !(e.kind === 'raise' && e.d1 - e.d0 >= 1)) { m++; return { ...e, muestreo: 'estaciones' }; } return e; });
  if (n && typeof log === 'function') log(`Proyecto viejo: ${n} banco(s) de ripio migrados a su propio tipo (no cambia la pista).`);
  if (m && typeof log === 'function') log(`Proyecto viejo: ${m} lomo(s), bache(s), salto(s) o guardaganado(s) conservan el muestreo anterior (cada 2 m) para que la pista no cambie. Los que agregues ahora van a la malla fina de 0,5 m.`);
  return out; }
function applyBiome(v, quiet) {
  const B0 = BIOMES[v] || BIOMES.auto;
  const kept = [];
  for (const [id, val] of Object.entries(B0.set)) { const el = $('#' + id); if (!el) continue;
    if (el.dataset.manual) { if (String(el.type === 'checkbox' ? el.checked : el.value) !== String(el.type === 'checkbox' ? !!val : val)) kept.push(id); continue; } // UX-003: lo manual no se pisa
    if (el.type === 'checkbox') el.checked = !!val; else el.value = val; el.dataset.origen = v === 'auto' ? 'auto' : 'bioma'; el.dispatchEvent(new Event('change', { bubbles: true })); }
  if (kept.length && !quiet) log(`Paisaje «${B0.name}»: se mantuvieron tus valores manuales en ${kept.map(nombreCtl).join(', ')}. «Volver al automático» los libera.`, 'warn');
  if (v !== 'mountain' && $('#snow') && $('#snow').checked && !quiet) { $('#snow').checked = false; $('#snow').dispatchEvent(new Event('change', { bubbles: true })); }
  if ($('#biomeInfo')) $('#biomeInfo').textContent = B0.info + (v === 'auto' ? '' : ' Lo podés retocar en "Avanzado".');
}
if ($('#biome')) { $('#biome').onchange = () => applyBiome($('#biome').value); setTimeout(() => { if ($('#biomeInfo')) $('#biomeInfo').textContent = (BIOMES[$('#biome').value] || BIOMES.auto).info; }, 0); }
// bioma que se ve en el satélite (para el modo automático): se informa al generar
function detectBiome(total) {
  const SA = S.autoSurf && S.autoSurf.at; if (!SA) return null; let f = 0, l = 0, c = 0;
  for (let d = 0; d <= total; d += 100) { const q = SA(d); if (!q) continue; f += Math.min(1, q.forest / 1.1); l += q.lum ?? 128; c++; }
  if (!c) return null; f /= c; l /= c; const hum = RELIEF.H ? RELIEF.H.reduce((a, v) => a + v, 0) / RELIEF.H.length : 0.3;
  return f > 0.55 ? 'Patagonia bosque' : hum > 0.5 || l < 105 ? 'Zona húmeda' : 'Estepa / campo abierto';
}

// ---------- Catálogo de costados (fotos de Ushuaia, mismo bioma que Aguas Blancas y Tolhuin) ----------
// Viene incluido: no hay que subir nada. Con las medidas de esas fotos (pasto, flores, pasto seco, tierra, agujas de pino,
// piedras) se arman tres tipos de costado que se reparten solos por el tramo, con su textura, matas de pasto 3D,
// montículos del talud y piedras semienterradas.
const SIDE_REF = {"name":"Catálogo de costados — Tierra del Fuego (Ushuaia, mismo bioma que Aguas Blancas/Tolhuin)","photos":[{"id":"e26efcce","desc":"talud con pasto, diente de león y cordón","slope":0.35,"mounds":0.4,"share":{"flor":0.005,"pasto":0.612,"agujas":0.006,"pasto_seco":0.069,"piedra":0.183,"tierra":0.099},"col":{"flor":[216.0,200.0,64.0],"pasto":[94.0,109.0,63.0],"agujas":[140.0,123.0,94.0],"pasto_seco":[139.0,138.0,99.0],"piedra":[197.0,194.0,189.0],"tierra":[107.0,108.0,87.0]},"rock_blobs":5,"grass_tall":16.8},{"id":"2c36ed80","desc":"talud de pasto alto con flores hasta el guardarraíl","slope":0.5,"mounds":0.3,"share":{"flor":0.002,"pasto":0.673,"agujas":0.005,"pasto_seco":0.035,"piedra":0.126,"tierra":0.15},"col":{"flor":[242.0,216.0,60.0],"pasto":[92.0,111.0,78.0],"agujas":[147.0,130.0,113.0],"pasto_seco":[147.0,139.0,114.0],"piedra":[139.0,138.0,133.0],"tierra":[101.0,101.0,85.0]},"rock_blobs":5,"grass_tall":20.9},{"id":"f41d5c1f","desc":"talud de tierra gris con agujas de pino y matas de coirón","slope":0.6,"mounds":0.6,"share":{"flor":0.0,"pasto":0.221,"agujas":0.021,"pasto_seco":0.117,"piedra":0.486,"tierra":0.163},"col":{"flor":null,"pasto":[121.0,139.0,105.0],"agujas":[153.0,129.0,118.0],"pasto_seco":[163.0,155.0,132.0],"piedra":[145.0,142.0,139.0],"tierra":[136.0,130.0,116.0]},"rock_blobs":12,"grass_tall":18.6},{"id":"3915b1d3","desc":"banquina con matas verdes, agujas de pino y talud de tierra","slope":0.3,"mounds":0.6,"share":{"flor":0.0,"pasto":0.38,"agujas":0.037,"pasto_seco":0.131,"piedra":0.249,"tierra":0.202},"col":{"flor":null,"pasto":[124.0,147.0,99.0],"agujas":[147.0,124.0,110.0],"pasto_seco":[158.0,150.0,125.0],"piedra":[147.0,141.0,135.0],"tierra":[112.0,104.0,91.0]},"rock_blobs":7,"grass_tall":23.5},{"id":"2269ab02","desc":"prado de pasto alto con flores (diente de león)","slope":0.15,"mounds":0.3,"share":{"flor":0.013,"pasto":0.888,"agujas":0.002,"pasto_seco":0.031,"piedra":0.024,"tierra":0.028},"col":{"flor":[237.0,203.0,69.0],"pasto":[99.0,118.0,81.0],"agujas":[147.0,130.0,70.0],"pasto_seco":[158.0,155.0,99.0],"piedra":[128.0,129.0,120.0],"tierra":[86.0,87.0,75.0]},"rock_blobs":0,"grass_tall":18.7},{"id":"69d6e665","desc":"ladera con flores y pinos junto al camino","slope":0.45,"mounds":0.3,"share":{"flor":0.033,"pasto":0.86,"agujas":0.004,"pasto_seco":0.046,"piedra":0.02,"tierra":0.019},"col":{"flor":[231.0,196.0,52.0],"pasto":[102.0,122.0,69.0],"agujas":[147.0,128.0,51.0],"pasto_seco":[152.0,151.0,97.0],"piedra":[188.0,188.0,187.0],"tierra":[97.0,100.0,77.0]},"rock_blobs":1,"grass_tall":15.0},{"id":"12c5cb3e","desc":"piedras grandes semienterradas en pasto seco","slope":0.1,"mounds":0.2,"share":{"flor":0.0,"pasto":0.042,"agujas":0.035,"pasto_seco":0.18,"piedra":0.348,"tierra":0.336},"col":{"flor":null,"pasto":[133.0,145.0,98.0],"agujas":[146.0,127.0,111.0],"pasto_seco":[172.0,161.0,137.0],"piedra":[142.0,136.0,131.0],"tierra":[86.0,81.0,78.0]},"rock_blobs":9,"grass_tall":27.9},{"id":"9685e6cf","desc":"piedra redondeada semienterrada y lajas en pasto seco","slope":0.15,"mounds":0.3,"share":{"flor":0.0,"pasto":0.041,"agujas":0.1,"pasto_seco":0.301,"piedra":0.145,"tierra":0.31},"col":{"flor":null,"pasto":[128.0,140.0,91.0],"agujas":[144.0,123.0,103.0],"pasto_seco":[176.0,164.0,135.0],"piedra":[159.0,153.0,144.0],"tierra":[89.0,82.0,75.0]},"rock_blobs":5,"grass_tall":25.3}]};
const SIDECAT = {
  TYPES: {
    side_a: { name: 'Pasto con flores (diente de león)', ids: ['e26efcce', '2c36ed80', '2269ab02', '69d6e665'], tuft: 0.55, rocks: 0.1 },
    side_b: { name: 'Talud de tierra con agujas de pino y matas', ids: ['f41d5c1f', '3915b1d3'], tuft: 0.3, rocks: 0.4 },
    side_c: { name: 'Pasto seco con piedras semienterradas', ids: ['12c5cb3e', '9685e6cf'], tuft: 0.22, rocks: 1 },
    side_d: { name: 'Roca y tierra (arriba del límite del bosque)', ids: [], tuft: 0.03, rocks: 1.4, gen: true }, // generado: no hay fotos de esa altura
  },
  // límite de los árboles según la latitud (Tierra del Fuego ≈ 600 m, Andes centrales ≈ 2000 m, trópicos ≈ 3800 m)
  treeline(lat) { const a = Math.abs(lat), P = [[0, 3800], [20, 3800], [35, 2600], [42, 1700], [46, 1500], [50, 1000], [54, 650], [56, 550], [90, 0]];
    for (let i = 1; i < P.length; i++) if (a <= P[i][0]) { const t = (a - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t; } return 0; },
  prepAlt(B, pts) { // altura sobre el nivel del mar cada 20 m del recorrido
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const A = []; let i = 0; for (let d = 0; d <= cum.at(-1); d += 20) { while (i < pts.length - 2 && cum[i + 1] < d) i++; const h = B.height(pts[i][0], pts[i][1]); A.push(h == null ? 0 : h + (B.h0 || 0)); }
    const [la] = B.P.inv(pts[0][0], pts[0][1]); this.alt = A; this.tl = this.treeline(la); this.above = A.filter(h => h > this.tl).length * 20; },
  altAt(d) { const A = this.alt; if (!A || !A.length) return 0; return A[Math.max(0, Math.min(A.length - 1, Math.round(d / 20)))]; },
  on: false,
  agg(key) { if (key === 'side_d') return { sh: { flor: 0, pasto: 0.04, agujas: 0, pasto_seco: 0.08, piedra: 0.55, tierra: 0.33 }, col: { pasto: [92, 104, 66], pasto_seco: [140, 128, 98], piedra: [128, 126, 120], tierra: [116, 104, 88], agujas: null, flor: null }, mounds: 0.7, slope: 0.6 };
    const T = this.TYPES[key], L = SIDE_REF.photos.filter(p => T.ids.includes(p.id)), sh = {}, col = {};
    for (const k of Object.keys(L[0].share)) { sh[k] = L.reduce((a, p) => a + p.share[k], 0) / L.length; const cs = L.map(p => p.col[k]).filter(Boolean); col[k] = cs.length ? [0, 1, 2].map(i => Math.round(cs.reduce((a, c) => a + c[i], 0) / cs.length)) : null; }
    return { sh, col, mounds: L.reduce((a, p) => a + p.mounds, 0) / L.length, slope: L.reduce((a, p) => a + p.slope, 0) / L.length }; },
  active() { const b = $('#biome') ? $('#biome').value : 'auto'; if (b === 'steppe') return false; if (b === 'forest' || b === 'forestw' || b === 'wet' || b === 'mountain') return true;
    const B = S.base; if (!B || !B.P) return false; const c = B.pts[B.pts.length >> 1], [la, lo] = B.P.inv(c[0], c[1]); return la < -53.6 && la > -55.2 && lo > -69 && lo < -65.5; }, // Tierra del Fuego boscosa
  build() { if (this.built) return; for (const k of Object.keys(this.TYPES)) { const a = this.TYPES[k].a = this.agg(k); TEX[k] = TEX_DEFAULT[k] = gradeCanvas(makeSideTex(k, a), SIDE_TGT[k]); } TEX.tuft = TEX_DEFAULT.tuft = makeTuftTex(); this.built = true; },
  // tipo de costado en d (lado sd): húmedo y abierto → pasto con flores; bosque y ladera que sube → tierra con agujas; seco → pasto seco con piedras
  typeAt(d, sd) { if (this.alt && this.altAt(d) > this.tl + (vn2(d / 120, sd, 204) - 0.5) * 120) return 'side_d'; // sobre el límite de los árboles: roca y tierra
    const h = RELIEF.humAt ? RELIEF.humAt(d) : 0.4, f = RELIEF.forestAt ? RELIEF.forestAt(d) : 0.5, n = vn2(d / 90, sd * 3.3, 201), n2 = vn2(d / 35, sd * 5.1, 202);
    const a = 0.4 + h * 0.35 + n * 0.5 - Math.abs(f - 0.5) * 0.5, b = 0.2 + f * 0.7 + n2 * 0.45, c = 0.3 + (1 - f) * 0.45 + (1 - n) * 0.35; /* flores en el borde del bosque; campo abierto (mallín) más pasto seco */ return a >= b && a >= c ? 'side_a' : b >= c ? 'side_b' : 'side_c'; },
  lumpAt(d, sd, e) { const t = this.TYPES[this.typeAt(d, sd)].a; return (0.22 + 0.65 * t.mounds) * (0.55 * Math.max(0, vn2(d / 4, e / 3.5 + sd * 9, 203) - 0.3) + 0.35 * Math.max(0, vn2(d / 9, e / 7 + sd * 5, 204) - 0.4)) * Math.min(1, e / 2.5); }, // v27 (Lucas: montículos con pasto aleatorios) · test28: amplitud -35 % (fotos 7040/7016: campo llano con lomas apenas insinuadas)
};
function makeSideTex(key, a) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N), o = img.data, rng = rngOf(key.length * 977 + 13);
  const n1 = noiseFieldS(N, 5, rng), n2 = noiseFieldS(N, 22, rng), n3 = noiseFieldS(N, 70, rng), C = a.col, sh = a.sh;
  const g = C.pasto || [96, 118, 60], dry = C.pasto_seco || [150, 140, 100], earth = C.tierra || [120, 112, 100], need = C.agujas || [120, 80, 55], stone = C.piedra || [130, 130, 125];
  const tot = sh.pasto + sh.pasto_seco + sh.tierra + sh.agujas + 1e-6, cg = sh.pasto / tot, cd = (sh.pasto + sh.pasto_seco) / tot, ce = (sh.pasto + sh.pasto_seco + sh.tierra) / tot;
  for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) { const k = (y * N + xx) * 4, f = n1(xx, y) * 0.45 + n2(xx, y) * 0.35 + n3(xx, y) * 0.2, t = Math.max(0, Math.min(0.999, 0.5 + f * 0.9)), j = (rng() - 0.5) * 26;
    const base = t < cg ? g : t < cd ? dry : t < ce ? earth : need; o[k] = base[0] * 0.92 + j; o[k + 1] = base[1] * 0.92 + j; o[k + 2] = base[2] * 0.92 + j * 0.8; o[k + 3] = 255; }
  x.putImageData(img, 0, 0);
  // briznas de pasto (verde y seco) y agujas de pino como trazos; flores amarillas; piedritas
  const blades = Math.round(18000 * (sh.pasto + sh.pasto_seco)), needles = Math.round(9000 * sh.agujas / 0.05);
  for (let i = 0; i < blades; i++) { const px = rng() * N, py = rng() * N, len = 3 + rng() * 9, dr = rng() < sh.pasto_seco / (sh.pasto + sh.pasto_seco + 1e-6), l = (rng() - 0.5) * 40, cc = dr ? dry : g;
    x.strokeStyle = `rgba(${cc[0] + l},${cc[1] + l},${cc[2] + l * 0.6},0.75)`; x.lineWidth = 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rng() - 0.5) * 5, py - len); x.stroke(); }
  for (let i = 0; i < needles; i++) { const px = rng() * N, py = rng() * N, an = rng() * Math.PI, len = 4 + rng() * 6, l = (rng() - 0.5) * 30; x.strokeStyle = `rgba(${need[0] + 20 + l},${need[1] + l},${need[2] + l},0.8)`; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(an) * len, py + Math.sin(an) * len); x.stroke(); }
  const flowers = Math.round(650 * sh.flor / 0.02); for (let i = 0; i < flowers; i++) { const px = rng() * N, py = rng() * N, r = 1.2 + rng() * 1.8; x.fillStyle = `rgb(${200 + rng() * 20},${178 + rng() * 25},${70 + rng() * 30})`; x.beginPath(); x.arc(px, py, r, 0, 6.3); x.fill(); }
  const stones = Math.round(700 * sh.piedra * (key === 'side_a' ? 0.15 : key === 'side_d' ? 2.2 : 1)); for (let i = 0; i < stones; i++) { const px = rng() * N, py = rng() * N, r = 1.5 + rng() * 5, l = (rng() - 0.5) * 30, gr = x.createRadialGradient(px - r * 0.3, py - r * 0.3, 0.2, px, py, r);
    gr.addColorStop(0, `rgb(${stone[0] + 30 + l},${stone[1] + 30 + l},${stone[2] + 30 + l})`); gr.addColorStop(1, `rgb(${stone[0] - 30 + l},${stone[1] - 30 + l},${stone[2] - 28 + l})`); x.fillStyle = gr; x.beginPath(); x.ellipse(px, py, r, r * (0.6 + rng() * 0.4), rng() * 3, 0, 6.3); x.fill(); }
  return c;
}
// atlas de matas (fondo transparente): [pasto verde con flores | coirón seco | mata verde baja | pasto alto mixto]
// Etapa 5 · pasto y matas de la foto IMG_6887 (colores medidos en la foto): 8 variantes en un atlas de 2048 × 256
// 0 pasto corto verde · 1 roseta de diente de león con flores amarillas · 2 pasto alto con espigas · 3 mata seca
// 4 pasto con flores blancas · 5 champa densa baja · 6 hojas anchas oscuras · 7 pasto seco gris verdoso
const TUFT_N = 8;
// Etapa 5: costados con el color medido en IMG_6887 (pasto verde con matas; las fotos de Ushuaia daban un tono rosado)
// test35 (Lucas: "el suelo de pasto con verde-ocre como 7040"): targets hacia el pasto de la 7040
// ([124,130,102], verde apagado con ocre): más claros y menos saturados que los v17.
const SIDE_TGT = { side_a: [118, 126, 98], side_b: [118, 114, 86], side_c: [130, 132, 104] };
function gradeCanvas(cv, tgt) { if (!tgt || !cv || !cv.getContext) return cv; const x = cv.getContext('2d'), im = x.getImageData(0, 0, cv.width, cv.height), d = im.data, m = [0, 0, 0], n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; } for (let k = 0; k < 3; k++) m[k] /= n;
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, d[i + k] * tgt[k] / Math.max(1, m[k]))); x.putImageData(im, 0, 0); return cv; }
// Etapa 5 · señales de curva como en las fotos (IMG_6885 / IMG_6887): atlas 1024 × 256 con 4 placas y franja gris para los postes
// 0 flecha de curva a la izquierda · 1 a la derecha · 2 placa rayada rojo/blanco · 3 baliza amarilla
function makeSignTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
  const chevron = (o, dir) => { x.fillStyle = '#c8202a'; x.fillRect(o, 0, 256, 224); x.fillStyle = '#f2f2ee'; for (let k = 0; k < 2; k++) { const cx = o + 128 + (k - 0.5) * 70 * dir; x.beginPath();
      x.moveTo(cx + 40 * dir, 30); x.lineTo(cx - 40 * dir, 112); x.lineTo(cx + 40 * dir, 194); x.lineTo(cx + 70 * dir, 194); x.lineTo(cx - 10 * dir, 112); x.lineTo(cx + 70 * dir, 30); x.closePath(); x.fill(); } };
  chevron(0, 1); chevron(256, -1);
  x.save(); x.beginPath(); x.rect(512, 0, 256, 224); x.clip(); x.fillStyle = '#f2f2ee'; x.fillRect(512, 0, 256, 224); x.fillStyle = '#c8202a';
  for (let k = -6; k < 8; k++) { x.beginPath(); x.moveTo(512 + k * 64, 224); x.lineTo(512 + k * 64 + 32, 224); x.lineTo(512 + k * 64 + 32 + 224, 0); x.lineTo(512 + k * 64 + 224, 0); x.closePath(); x.fill(); } x.restore();
  x.fillStyle = '#e8b81e'; x.fillRect(768, 0, 256, 224); x.fillStyle = '#1b1b1b'; x.fillRect(768 + 108, 36, 40, 152); x.beginPath(); x.moveTo(768 + 128, 18); x.lineTo(768 + 86, 70); x.lineTo(768 + 170, 70); x.closePath(); x.fill();
  x.fillStyle = '#8b8e90'; x.fillRect(0, 224, 1024, 32); return c; }
function makeTuftTex() {
  // v27 (Claude 30/11, Lucas: 'no quiero esas matas, quiero pasto largo, crecido'): 8 variantes de pasto alto y fino (hojas largas, verde + pajizo, algunas con espiga)
  // test28 (rechazo test27, fotos 7040/7016: pasto "verde grisáceo apagado, G apenas mayor que R"):
  // verdes menos saturados y más claros (medidos [124,130,102] nublado / [87,106,59] sol), pajizo apagado.
  // test31 (Lucas: "color más verde como 7040, menos pajizo"): verdes un punto más verdes y la cuota
  // de pajizo baja ~40 % (P): campo verde, no amarillento.
  const W = 256 * TUFT_N, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), rng = rngOf(6887);
  const G = [[74, 92, 46], [100, 118, 62], [126, 140, 84]], DRY = [168, 158, 120];
  const col = (t, j) => { const a = t < 0.5 ? G[0] : G[1], b = t < 0.5 ? G[1] : G[2], u = t < 0.5 ? t * 2 : t * 2 - 1; return a.map((v, k) => Math.round(v + (b[k] - v) * u + (rng() - 0.5) * j)); };
  const blade = (bx, h, lean, w, cc) => { x.strokeStyle = `rgb(${cc[0]},${cc[1]},${cc[2]})`; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(bx, H - 2); x.quadraticCurveTo(bx + lean * 0.2, H - h * 0.6, bx + lean, H - h); x.stroke(); };
  const slot = (k, fn) => { x.save(); x.beginPath(); x.rect(k * 256 + 2, 0, 252, H); x.clip(); fn(k * 256 + 128); x.restore(); };
  const P = [[0.9, 0.04, 0], [0.72, 0.21, 0], [0.5, 0.39, 0.05], [0.78, 0.15, 0.12], [0.62, 0.33, 0.06], [0.3, 0.6, 0.1], [0.85, 0.12, 0.03], [0.55, 0.4, 0.15]]; // [verde, pajizo, espigas] · test31: pajizo -40 %
  for (let k = 0; k < TUFT_N; k++) slot(k, o => { const [gv, dv, sp] = P[k], nb = 340 + Math.round(rng() * 120);
    for (let i = 0; i < nb; i++) { const g0 = (rng() + rng() + rng() - 1.5) / 1.5, h = H * (0.35 + 0.62 * (1 - Math.abs(g0) * 0.7) * Math.pow(rng(), 0.45)), lean = g0 * 70 + (rng() - 0.5) * 60, w = 0.8 + rng() * 1.4;
      const t = rng(), cc = t < gv ? col(0.15 + rng() * 0.8, 22) : t < gv + dv ? DRY.map(v => Math.round(v * (0.7 + rng() * 0.38))) : [92, 96, 62].map(v => Math.round(v * (0.8 + rng() * 0.4)));
      blade(o + g0 * 105, h, lean, w, cc);
      if (rng() < sp) { x.strokeStyle = `rgb(${DRY.map(v => Math.round(v * 0.85)).join(',')})`; x.lineWidth = 3.2; x.beginPath(); x.moveTo(o + g0 * 105 + lean, H - h); x.lineTo(o + g0 * 105 + lean * 1.08, H - h - 26); x.stroke(); } } });
  { const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height); c.__raw = bleedRGB(im.data, c.width, c.height, 8);
    // test35 (Lucas: "alpha limpio, sin bordes blancos"): el bleed llenaba el transparente con el
    // color CLARO de la brizna -> en los mips el borde alfa-testeado se leia como halo blanco.
    // Los pixeles casi transparentes se oscurecen: el borde se funde verde-oscuro, no blanco.
    const d2 = c.__raw; for (let i = 0; i < d2.length; i += 4) if (d2[i + 3] < 24) { d2[i] = Math.round(d2[i] * 0.55); d2[i + 1] = Math.round(d2[i + 1] * 0.62); d2[i + 2] = Math.round(d2[i + 2] * 0.5); } } // color de la mata hacia los píxeles transparentes: sin bordes negros al alejarse (mipmaps)
  return c;
}
// ---------- Relieve del piso y humedad del camino ----------
// Humedad (0 firme y seco … 1 barro) a lo largo del recorrido: camino más oscuro en el satélite, hondonadas (las mide el
// núcleo con la altura) y tramos de huellones. Con ella varía el relieve: pocos baches en lo firme, muchos y hondos en lo
// húmedo, surcos que deja el agua, y morros suaves. Todo es continuo (sin escalones): el auto pasa por encima y la suspensión lo absorbe.
const vn2 = (x, y, sd) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), a = hashU(i, j, sd), b = hashU(i + 1, j, sd), c = hashU(i, j + 1, sd), e = hashU(i + 1, j + 1, sd); return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy; };
// ---------- V10: variación por zonas + huellas/líneas (comparte la semilla del proyecto) ----------
// Todo determinista: hashU/vn2 con semilla de la máscara (config) + wearSeed (proyecto). Sin Math.random/Date.now.
// Las zonas son de 30–300 m con transiciones de 5–20 m; el borde se deforma con ruido en el ancho (nunca una línea recta).
// La posición de las huellas NO se inventa acá: se lee del canal trk de RGMASK (el mismo que hunde la malla) y se
// busca el máximo local cerca de ±tc para ubicar las estrías finas sobre la huella real (incluye el corrimiento en curva).
const V10 = (() => {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = t => { t = cl(t, 0, 1); return t * t * (3 - 2 * t); };
  let ZS = { total: -1, seed: 0, list: [] };
  const seed = () => (((typeof RGMASK !== 'undefined' && RGMASK.P && RGMASK.P.semilla) | 0) * 101 + ((typeof RELIEF !== 'undefined' && RELIEF.SD) | 0) * 17 + 20261123) | 0;
  function zones(total) {
    const sd = seed(), T = Math.ceil(total || 0);
    if (ZS.total === T && ZS.seed === sd) return ZS.list;
    const L = []; let d = 0, i = 0;
    while (d < T && i < 100000) {
      const len = 80 + hashU(i, 7, sd + 11) * 220, trans = 5 + hashU(i, 9, sd + 13) * 10;
      L.push({ d0: d, d1: Math.min(T, d + len), len, trans, v: Math.floor(hashU(i, 11, sd + 17) * 4) & 3,
        soil: Math.floor(hashU(i, 21, sd + 31) * 6), s: Math.floor(hashU(i, 21, sd + 31) * 6),
        ox: hashU(i, 13, sd + 19), oy: hashU(i, 17, sd + 23), tone: 0.94 + 0.12 * hashU(i, 19, sd + 29) });
      d += len; i++;
    }
    ZS = { total: T, seed: sd, list: L }; return L;
  }
  // peso de la zona siguiente en (d,s) con borde ruidoso + modulación de tono de baja frecuencia (10–50 m)
  function at(d, s, total) {
    const L = zones(total); if (!L.length) return { variant: 0, rot: 0, tone: 1, low: 1, w: 0, ox: 0.37, oy: 0.61 };
    // la zona actual se mantiene hasta terminar su transición; así el fundido ocurre A→B antes y después de d1
    let lo = 0, hi = L.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].d1 + L[m].trans <= d) lo = m + 1; else hi = m; }
    const i = lo, A = L[i], B = L[Math.min(L.length - 1, i + 1)], sd = seed();
    let w = 0;
    // el borde se deforma con ruido, pero el cruce queda dentro de la transición (nunca un escalón)
    if (B !== A) { const wob = (vn2(s / 6, i * 3.7, sd + 31) - 0.5) * A.trans * 0.4; w = sm((d - (A.d1 + wob - A.trans / 2)) / A.trans); }
    const low = 1 + (vn2(d / 35, s / 15, sd + 41) - 0.5) * 0.10 + (vn2(d / 12, s / 7, sd + 43) - 0.5) * 0.05;
    const tone = cl((A.tone * (1 - w) + B.tone * w) * low, 0.82, 1.18);
    // rotación continua (en vueltas de 90°): la variante es 0/90/180/270, pero el fundido no salta
    const dv = ((B.v - A.v + 1) % 4 + 4) % 4 - 1, rot = A.v + dv * w;
    // v18 (piso por zonas): zonas pedregosas (soil 4-5) y de tierra fina (soil 0-1), con el mismo fundido ruidoso
    const stz = Z => Z.soil >= 4 ? 1 : Z.soil <= 1 ? -1 : 0, stony = stz(A) * (1 - w) + stz(B) * w;
    return { variant: w > 0.5 ? B.v : A.v, tone, low, w, rot, ox: A.ox * (1 - w) + B.ox * w, oy: A.oy * (1 - w) + B.oy * w, stony };
  }
  // rotación/offset determinista de la muestra fina: 0/90/180/270 según zona; offsets interpolados en la transición
  function coord(s, d, z) {
    const a = s - (z.ox - 0.5) * 1.4, b = d - (z.oy - 0.5) * 3.5;
    if (z.variant === 1) return [b, -a];
    if (z.variant === 2) return [-a, -b];
    if (z.variant === 3) return [-b, a];
    return [a, b];
  }
  // las huellas no se giran: su dirección es longitudinal. Sólo se corre la fase de muestreo.
  function offset(s, d, z) { return [s + (z.ox - 0.5) * 0.8, d + (z.oy - 0.5) * 2.0]; }
  // AC/photo: la foto RBR sigue siendo BYTE-IDÉNTICA; lo único que cambia es la fase de muestreo (UV).
  // La rotación de la zona gira el vector de fase (acotado, sin estirar el tile) y el tono de 10–50 m
  // modula suavemente el período alrededor del punto del eje más cercano: se rompe el patrón cada 2 m
  // sin tocar el albedo, la escala media ni la mediana [73,70,62].
  function photoUV(x, y, d, s, z, anchor, tile) {
    const T = tile || 2, ax = anchor ? anchor[0] : x, ay = anchor ? anchor[1] : y;
    const sc = cl(1 + 0.05 * (z.low - 1) + 0.035 * (z.tone - 1), 0.985, 1.015);
    const u = ax / T + (x - ax) / (T * sc), v = ay / T + (y - ay) / (T * sc);
    const ox = (z.ox - 0.5) * T * 0.9, oy = (z.oy - 0.5) * T * 0.9, a = z.rot * Math.PI / 2;
    const cs = Math.cos(a), sn = Math.sin(a), fine = (vn2(d / 2.2, s / 0.9, seed() + 53) - 0.5) * 0.05;
    const px = ox * cs - oy * sn + fine, py = ox * sn + oy * cs + fine * 0.6;
    return [u + px / T, v + py / T];
  }
  // centros de las dos huellas según la máscara (wg(d,s) → trk 0–1), buscando el pico cerca de ±tc
  function centers(wg, d, tc) {
    const out = [];
    for (const sg of [1, -1]) { let best = sg * tc, bv = -1;
      for (let o = -0.42; o <= 0.4201; o += 0.06) { const s = sg * tc + o, v = wg(d, s); if (v > bv) { bv = v; best = s; } }
      out.push(best);
    }
    return out;
  }
  // estrías longitudinales finas (1–3 cm) dentro de la huella; el ancho real se pinta en el atlas de detalle A.
  // footprint = ancho del píxel de la máscara: se integra la línea en vez de perderla por submuestreo.
  function lines(s, cs, footprint) {
    const OFF = [-0.17, -0.055, 0.055, 0.17], WD = [0.014, 0.011, 0.011, 0.014];
    const one = q => { let v = 0;
      for (let i = 0; i < OFF.length; i++) { const z = (q - OFF[i]) / WD[i]; v = Math.max(v, Math.exp(-z * z)); }
      const zw = (Math.abs(q) - 0.29) / 0.035; return Math.max(v, 0.42 * Math.exp(-zw * zw)); // marcas de motoniveladora
    };
    const F = footprint > 0 ? footprint : 0, N = F > 0 ? 9 : 1; let v = 0;
    for (const c of cs) { let a = 0;
      for (let k = 0; k < N; k++) a += one(s + (N === 1 ? 0 : (k / (N - 1) - 0.5) * F) - c);
      v = Math.max(v, a / N);
    }
    return cl(v, 0, 1);
  }
  // refuerzo desde la app: Core ya deja casi piedras en la zona 'huella'; aquí se recortan también las que
  // quedan en el borde y las que en curva caen dentro de la huella corrida hacia adentro (mismo RGMASK).
  function pruneStones(res) {
    if (!res || !res.meshes) return 0;
    const hw = 4, tc = (typeof RGMASK !== 'undefined' && RGMASK.at && RGMASK.at(0, 0, hw, true).tc) || 0.75;
    const cvAt = typeof RGMASK !== 'undefined' && RGMASK.cvAt ? RGMASK.cvAt.bind(RGMASK) : null;
    const shiftAt = d => { const cv = cvAt && cvAt(d); return cv ? cv.cut * ((RGMASK.CV && RGMASK.CV.shift) || 0.35) * (cv.cs || 0) : 0; };
    const dist = res.dist || null, dOf = ri => { if (!dist) return ri || 0; return dist[Math.max(0, Math.min(dist.length - 1, Math.round(ri || 0)))]; };
    const M = 0.34; let removed = 0;
    for (const m of res.meshes) {
      if (!m.stones || !m.f || !m.rs || m.rs.length !== m.v.length) continue;
      const keep = [];
      for (const f of m.f) {
        const ri = (m.ri[f[0]] + m.ri[f[1]] + m.ri[f[2]]) / 3, d = dOf(ri), sh = shiftAt(d);
        const sm = (m.rs[f[0]] + m.rs[f[1]] + m.rs[f[2]]) / 3;
        if (Math.abs(sm - (tc + sh)) < M || Math.abs(sm - (-tc + sh)) < M) { removed++; continue; }
        keep.push(f);
      }
      if (keep.length === m.f.length) continue;
      const map = new Int32Array(m.v.length).fill(-1), nv = [], nu = [], nri = [], nrs = [], nds = [];
      for (const f of keep) for (const i of f) {
        if (map[i] < 0) { map[i] = nv.length; nv.push(m.v[i]); nu.push(m.uv[i]);
          if (m.ri) nri.push(m.ri[i]); if (m.rs) nrs.push(m.rs[i]); if (m.ds) nds.push(m.ds[i]); }
      }
      m.v = nv; m.uv = nu; m.f = keep.map(f => f.map(i => map[i]));
      if (m.ri) m.ri = nri; if (m.rs) m.rs = nrs; if (m.ds) m.ds = nds;
    }
    return removed;
  }
  return { zones, at, coord, offset, photoUV, centers, lines, pruneStones, seed };
})();
// v18 (Claude 30/11, OK de Lucas): se borraron 20 copias muertas del módulo V10 (V11, PISO_ZONAS, … FRENTE5) sin referencias.
// piedras del ripio: roca gris clara moteada, con vetas de óxido (ocre/rojizo), cristales claros y puntos oscuros.
// Cada piedra toma un pedazo distinto de esta textura (uv al azar), así no hay dos iguales.
TEX.stone = (() => {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N), d = img.data;
  const R = (a, b, k) => hashU(a, b, k + 900), V = (u, v, k) => vn2(u, v, k + 900);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, lit = V(u * 6, v * 6, 1), mid = V(u * 22, v * 22, 2), fine = R(i, j, 3);
    // Etapa 5: cada piedra cae en una celda de 1/4 con su tono (medidos en las piedras de IMG_6885: gris, gris azulado, oscuro, beige, claro)
    const PAL = [[122, 123, 121], [96, 103, 111], [72, 74, 76], [172, 162, 142], [188, 186, 178], [140, 136, 126], [108, 110, 112], [158, 150, 132]];
    const cell = PAL[Math.floor(hashU(Math.floor(u * 4), Math.floor(v * 4), 977) * PAL.length)];
    let r = cell[0], g = cell[1], b = cell[2]; const tone = (lit - 0.5) * 36 + (mid - 0.5) * 18 + (fine - 0.5) * 20; r += tone; g += tone; b += tone * 0.95;
    const rust = Math.max(0, V(u * 5, v * 5, 4) - 0.7) * 1.5 * (0.6 + 0.4 * mid); r += rust * 30; g += rust * 6; b -= rust * 24; // óxido (poco)
    const beige = Math.max(0, V(u * 4, v * 4, 5) - 0.55) * 2; r += beige * 18; g += beige * 12; b += beige * 2;
    if (fine > 0.985) { r += 50; g += 50; b += 48; } else if (fine < 0.02) { r -= 55; g -= 55; b -= 52; } // cristales y puntos oscuros
    const k = (j * N + i) * 4; d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0); return c; })();
// ---------- PARÁMETROS FÍSICOS (Etapa 4): config/parametros_fisicos.json, incrustado al compilar ----------
const PHYS = /*PHYS*/null;
if (PHYS && PHYS.mascaras) { RGMASK.load(PHYS.mascaras);
  // v10: dos huellas compactas reales (~0,52 m de ancho, ~1,5 m entre centros). Se aplica aquí, no en el JSON,
  // para que la máscara pintada, el hundimiento de la malla y la exclusión de piedras 3D sigan leyendo lo mismo.
  RGMASK.P.separacion_huellas = 1.5; RGMASK.P.ancho_huella = 0.52; }
if (PHYS && PHYS.pisos) RGMASK.loadFloors(PHYS.pisos);
// superficies físicas de cada piso (Etapa 5, PROVISIONALES): agarre, frenado y vibración desde el archivo de parámetros
if (PHYS && PHYS.superficies) for (const [k, v] of Object.entries(PHYS.superficies)) if (SURF[k] && v && typeof v === 'object' && 'friction' in v) {
  SURF[k].mu = +v.friction; SURF[k].damp = +v.damping; SURF[k].sin = [+v.sin_height, +v.sin_length]; if ('dirt_additive' in v) SURF[k].dirtAdd = +v.dirt_additive; if (v.tipo_csp) { SURF[k].csp = v.tipo_csp; SURF[k].cspMod = v.modificador_csp || 'REGULAR'; } if (MATDEF[k]) MATDEF[k].phys = SURF[k]; }
{ const sk = typeof document !== 'undefined' ? $('#surfKey') : null; if (sk) { const v = sk.value; sk.innerHTML = surfKeyOpciones(); if (v) sk.value = v; } } // 14/12: agarres reales del json en el selector
const PHYSG = {
  ent(k) { return (PHYS && ((PHYS.geometria && PHYS.geometria[k]) || (PHYS.costados && PHYS.costados[k]) || (k === 'curvas' && PHYS.curvas))) || {}; },
  val(k, f, def) { const o = this.ent(k)[f]; const v = o && typeof o === 'object' ? +o.valor : +o; return isFinite(v) ? v : def; },
  // interruptor de la interfaz (#geo_<clave>) o 'activo' del archivo
  on(k) { const el = typeof document !== 'undefined' ? document.getElementById('geo_' + k) : null; if (el && el.type === 'checkbox') return el.checked; return this.ent(k).activo !== false; },
  k(k) { if (!this.on(k)) return 0; const v = +this.ent(k).intensidad; return isFinite(v) ? v : 1; },
  v(k, f, def) { const v = +this.ent(k)[f]; return isFinite(v) ? v : def; },
  cols() { const v = +this.ent('columnas_calzada').valor; return isFinite(v) && v >= 15 ? Math.round(v) | 1 : 21; },
};
// los interruptores de la interfaz arrancan como dice el archivo
if (typeof document !== 'undefined') { const f = () => { for (const el of document.querySelectorAll('input[id^="geo_"]')) { el.checked = PHYSG.ent(el.id.slice(4)).activo !== false; el.defaultChecked = el.checked; /* UX-007: el default es el del config */ } };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', f) : f(); }
// superficie física según el tipo de piso (Etapa 5): en las transiciones se intercalan franjas de cada superficie (largo
// 'mancha_m') con la proporción del piso pintado en el eje: el agarre cambia de a poco y coincide con lo que se ve
// resumen de los pisos (automático + editado): tramos, puntos de cambio y km de cada piso
// TAREA K2 punto 2 — semilla de bordes: sortea las VARIANTES DE CUNETA por lado y tramo.
function bordeSeed() { const el = typeof document !== 'undefined' ? $('#bordeSeed') : null;
  if (el) { const v = +el.value; if (isFinite(v) && v >= 1) return Math.round(v); }
  return (typeof RELIEF !== 'undefined' && RELIEF.SD) || 1; }
if (typeof document !== 'undefined' && $('#bordeOtra')) $('#bordeOtra').onclick = () => { const el = $('#bordeSeed');
  const s = 1 + ((Math.imul(Date.now() % 2147483647, 2654435761) ^ Math.imul(bordeSeed(), 40503)) >>> 0) % 999999; if (el) el.value = String(s); /* sin Math.random: semilla nueva por reloj (la generación sigue determinista por semilla) */
  log(`Semilla de bordes: ${s} — otro sorteo de variantes de cuneta con el MISMO desgaste y relieve. Tocá "Generar pista" para regenerar.`, 'ok'); };
// slider de piedras del cordon
if (typeof document !== 'undefined' && $('#cordon_piedras')) { const el = $('#cordon_piedras'), val = document.getElementById('cordon_piedras_val');
  if (el && val) el.oninput = () => { val.textContent = (+el.value).toFixed(1); }; }
function floorSpans(total) { const T = total || S.floorTotal || 0, st = 5, out = []; let cur = null;
  for (let d = 0; d <= T; d += st) { const w = RGMASK.FL.pBase(d).w, t = w >= 0.98 ? 'pedregoso' : w <= 0.02 ? 'ripio' : 'transición';
    if (!cur || cur.t !== t) { if (cur) cur.d1 = d; cur = { t, d0: d, d1: d }; out.push(cur); } } if (cur) cur.d1 = T; return out; }
function floorInfo(show) { const el = typeof document !== 'undefined' && document.getElementById('floorInfo'); if (!el) return; const sp = floorSpans(); if (!sp.length) { el.textContent = ''; return; }
  const km = t => sp.filter(x => x.t === t).reduce((a, x) => a + x.d1 - x.d0, 0) / 1000;
  el.innerHTML = sp.map(x => `<b>${x.t}</b> ${(x.d0 / 1000).toFixed(2)}–${(x.d1 / 1000).toFixed(2)} km`).join(' · ') + ` <span class="mut">(pedregoso ${km('pedregoso').toFixed(2)} km · ripio ${km('ripio').toFixed(2)} km · transiciones ${km('transición').toFixed(2)} km)</span>`;
  if (show) { const x = sp.find(q => q.t === 'transición') || sp[0]; S.sel = { d0: x.d0, d1: x.d1 }; if (typeof drawProfile === 'function') drawProfile(); if (typeof drawSel === 'function') drawSel(); } }
// ---------- CURVAS (Etapa 5 · complemento 2) ----------
// Desde la curvatura del eje (GPX): banco de ripio suelto afuera de las curvas cerradas (foto IMG_6885) y huellas que se
// corren hacia adentro y quedan más limpias (foto IMG_6887). Universal: sólo usa la traza. Medidas en config → curvas.
const CURVAS = {
  list: [],
  build(K, dist, step, closed, total) {
    const V = (f, d) => PHYSG.val('curvas', f, d), I = PHYSG.k('curvas'), Rth = V('umbral_radio_m', 90), Rmax = V('radio_banco_maximo_m', 30), Rcut = V('radio_corte_completo_m', 40);
    const pre = V('banco_antes_vertice', 0.5), post = V('banco_largo_salida_m', 30), n = K.length, list = [], kDet = 1 / (1.6 * Rth);
    for (let i = 0; i < n;) { if (Math.abs(K[i]) < kDet) { i++; continue; } const sg = Math.sign(K[i]); let j = i, km = 0, im = i;
      while (j < n && Math.abs(K[j]) >= kDet && Math.sign(K[j]) === sg) { if (Math.abs(K[j]) > km) { km = Math.abs(K[j]); im = j; } j++; }
      if (dist[j - 1] - dist[i] >= 6) list.push({ d0: dist[i], d1: dist[j - 1], dA: dist[im], R: 1 / km, sg }); i = j; }
    const N = Math.ceil(total) + 2, B = new Float32Array(N), BS = new Int8Array(N), CUT = new Float32Array(N), CS = new Int8Array(N), ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / ((b - a) || 1e-9))); return t * t * (3 - 2 * t); };
    const EDs = S.edits.filter(e => e.kind === 'gbank'), hsh = k => { const v = Math.sin(k * 91.37 + 17.1) * 43758.5453; return v - Math.floor(v); };
    for (const c of list) {
      c.id = Math.round(c.dA); c.auto = Math.pow(Math.max(0, Math.min(1, (1 / c.R - 1 / Rth) / (1 / Rmax - 1 / Rth))), 0.6); // cuanto más cerrada, más ripio
      const e = EDs.find(q => Math.abs(q.d - c.dA) < 15); c.edit = e || null; c.int = e ? +e.int : 1; c.sideOut = e && e.side === 'L' ? 1 : e && e.side === 'R' ? -1 : -c.sg;
      c.b0 = c.auto * c.int * I * (0.8 + 0.4 * hsh(c.id)); if (!(c.b0 > 0.001)) continue;
      const st = c.dA - pre * (c.dA - c.d0), ex = Math.max(c.d1, c.dA + 4), L = post * (0.5 + 0.5 * Math.min(1, c.b0));
      for (let d = Math.max(0, Math.floor(st - 6)); d < Math.min(N, Math.ceil(ex + L)); d++) {
        const w = d < st ? 0.25 * ss(st - 6, st, d) : d <= ex ? 0.25 + 0.75 * ss(st, ex, d) : 1 - ss(ex, ex + L, d);
        const v = c.b0 * w * (0.8 + 0.4 * vn2(d / 12, c.id * 0.37, 731)); if (v > B[d]) { B[d] = Math.min(1, v); BS[d] = c.sideOut; } } }
    // corrimiento de las huellas y lomo marcado: según la curvatura en cada metro (todas las curvas, no sólo las del banco)
    for (let d = 0, i = 0; d < N; d++) { while (i < n - 2 && dist[i + 1] < d) i++; const u = Math.max(0, Math.min(1, (d - dist[i]) / ((dist[i + 1] - dist[i]) || 1))), k = K[i] * (1 - u) + K[i + 1] * u;
      CUT[d] = I * ss(1 / (2.5 * Rcut), 1 / Rcut, Math.abs(k)); CS[d] = k >= 0 ? 1 : -1; }
    // altura del banco aleatoria por curva y según la zona (Etapa 6, PROVISIONAL): misma semilla de la pista = mismas alturas
    { const HA = PHYSG.ent('curvas') && PHYSG.ent('curvas').banco_altura_m || {}, hmin = +HA.min || 0.05, hmax = +HA.max || 0.18, FP = HA.factor_por_piso || {}, sd = (typeof RELIEF !== 'undefined' && RELIEF.SD) || 1;
      const HB = new Float32Array(N); for (const c of list) { if (!(c.b0 > 0.001)) continue; const rr = hsh(c.id * 1.618 + sd * 7.31), fp = typeof RGMASK.floorP === 'function' ? RGMASK.floorP(c.dA, 0, null) : 0;
        const f = (1 - fp) * (+FP.ripio_suelto || 1) + fp * (+FP.pedregoso || 0.7); c.H = (hmin + (hmax - hmin) * (0.5 * rr + 0.5 * c.auto)) * f;
        for (let d = Math.max(0, Math.floor(c.d0 - 40)); d < Math.min(N, Math.ceil(c.d1 + 60)); d++) if (B[d] > 0 && BS[d] === c.sideOut && !(HB[d] > c.H)) HB[d] = c.H; }
      this.HB = HB; }
    RGMASK.setCurves(I > 0 ? { B, BS, CUT, CS, shift: V('corrimiento_huellas_m', 0.35), ancho: V('banco_ancho_m', 1.6) } : null);
    this.list = list; this.total = total; this.H = V('banco_altura_m', 0.08);
    if (typeof document !== 'undefined') setTimeout(() => curvasPanel(), 0);
    return list; },
  // clase de superficie física a lo ancho (huella / normal / lomo-bordes / banco), de la máscara de la MALLA: huella pintada = hundida = firme
  // celda de la malla (0,5 m × ~0,35 m): mayoría de 5 muestras de la máscara pintada, así la franja física sigue lo que se ve
  cls(m) { return m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N'; },
  bandClass(d, s, hw) { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [a, b] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const k = this.cls(RGMASK.at(d + a, s + b, hw)); c[k] = (c[k] || 0) + 1; }
    let best = 'N', bn = -1; for (const k of ['B', 'T', 'L', 'N']) if ((c[k] || 0) > bn) { bn = c[k] || 0; best = k; } return best; },
};
function curvasPanel() { const el = document.getElementById('curvasList'); if (!el) return; const L = CURVAS.list.filter(c => c.auto > 0 || c.edit);
  el.innerHTML = L.length ? L.map(c => `<div class="edit" style="gap:6px" data-cd="${c.dA}"><span style="flex:1">km ${(c.dA / 1000).toFixed(2)} · R ${c.R.toFixed(0)} m · gira ${c.sg > 0 ? 'izq.' : 'der.'} · banco ${(c.b0 || 0).toFixed(2)} · alto ${((c.H || 0) * 100).toFixed(0)} cm</span>
    <select data-ci="${c.dA}" title="intensidad del banco">${[[0, 'apagado'], [0.5, '×0,5'], [1, 'auto'], [1.5, '×1,5'], [2, '×2']].map(([v, t]) => `<option value="${v}"${+c.int === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
    <select data-cs="${c.dA}" title="lado del banco"><option value="auto"${!c.edit || c.edit.side === 'auto' ? ' selected' : ''}>afuera (auto)</option><option value="L"${c.edit && c.edit.side === 'L' ? ' selected' : ''}>izquierda</option><option value="R"${c.edit && c.edit.side === 'R' ? ' selected' : ''}>derecha</option></select>
    <button class="b" data-cg="${c.dA}" title="ver la curva">ver</button></div>`).join('') : '<div class="mut">No hay curvas cerradas (o el banco está apagado).</div>';
  const set = (dA, ch) => { edPushUndo(); let e = S.edits.find(q => q.kind === 'gbank' && Math.abs(q.d - dA) < 15); if (!e) { e = { kind: 'gbank', d: +dA, int: 1, side: 'auto' }; S.edits.push(e); } Object.assign(e, ch); editsChanged(); };
  el.querySelectorAll('[data-ci]').forEach(q => q.onchange = () => set(+q.dataset.ci, { int: +q.value }));
  el.querySelectorAll('[data-cs]').forEach(q => q.onchange = () => set(+q.dataset.cs, { side: q.value }));
  el.querySelectorAll('[data-cg]').forEach(q => q.onclick = () => { const d = +q.dataset.cg; S.sel = { d0: Math.max(0, d - 40), d1: d + 40 }; if (typeof selInfo === 'function') selInfo(); if (typeof drawSel === 'function') drawSel(); if (typeof drawProfile === 'function') drawProfile(); }); }
function floorKey(d, base) { if (base !== 'GRAVEL' && base !== 'LOOSE') return base; const p = RGMASK.floorP(d, 0, null); if (p <= 0.001) return base; if (p >= 0.999) return 'STONY';
  const L = (PHYS && PHYS.superficies && PHYS.superficies.mancha_m && +PHYS.superficies.mancha_m.valor) || 3, k = Math.floor(d / L), h = Math.abs(Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1;
  return h < p ? 'STONY' : base; }
const RELIEF = {
  amp: () => { const v = $('#relief') ? +$('#relief').value : 1; return isFinite(v) ? v : 1; },
  env(total) { // humedad y bosque cada 20 m (sirve en cualquier lugar con foto satelital)
    this.total = total; this.SZ = null;
    const SA = S.autoSurf && S.autoSurf.at, n = Math.ceil(total / 20) + 1, Q = Array.from({ length: n }, (_, k) => SA ? SA(k * 20) : null);
    const lv = Q.map(q => q && q.lum).filter(v => v != null), ok = lv.length && Math.max(...lv) - Math.min(...lv) >= 8;
    const rank = f => { const v = Q.map((q, k) => [q ? f(q) : null, k]).filter(x => x[0] != null).sort((p, q) => p[0] - q[0]), r = new Float32Array(n).fill(0.5); v.forEach(([, k], i) => r[k] = v.length > 1 ? i / (v.length - 1) : 0.5); return r; };
    const LR = ok ? rank(q => q.lum) : null;
    let H = Array.from({ length: n }, (_, k) => ok ? 0.08 + 0.62 * (1 - LR[k]) ** 1.4 : 0.25 + 0.2 * vn2(k / 35, 0, 81));
    let F = Array.from({ length: n }, (_, k) => Q[k] ? Math.max(0, Math.min(1, Q[k].forest / 1.1)) : 0.5);
    const sm = (A, R) => A.map((_, k) => { let a = 0, c = 0; for (let j = -R; j <= R; j++) { const v = A[k + j]; if (v != null) { a += v; c++; } } return a / c; });
    H = sm(H, 8); F = sm(F, 5);
    for (const z of (PHOTOMAT.zones || [])) for (let k = 0; k < n; k++) { const d = k * 20, t = Math.max(0, Math.min(1, Math.min(d - z.a + 60, z.b + 60 - d) / 60)); if (t > 0) H[k] = Math.max(H[k], 0.55 + 0.4 * t); }
    const at = A => d => { const f = Math.max(0, Math.min(n - 1.001, d / 20)), k = Math.floor(f), u = f - k; return A[k] * (1 - u) + A[k + 1] * u; };
    this.humAt = at(H); this.forestAt = at(F); this.H = H; this.ok = ok;
    // pozos visibles (03/12): uno cada ~22 m en promedio (más en lo húmedo), casi todos en las huellas; 5–12 cm de hondo
    { const dens = $('#pozos') ? +$('#pozos').value : 1, R = rngOf(4211 + Math.round((+($('#wearSeed') && $('#wearSeed').value) || 1) * 17)), P = [];
      if (dens > 0) for (let dd = 40; dd < total - 40; dd += 6) { const hk = this.humAt(dd); if (R() > 0.27 * dens * (0.6 + 0.9 * hk)) continue;
        const enHuella = R() < 0.75, s0 = enHuella ? (R() < 0.5 ? -1 : 1) * (0.78 + (R() - 0.5) * 0.3) : (R() * 2 - 1) * 2.2;
        // 13/12 (Lucas: "pozos aleatorios, diferentes largos, cortos"): tamaño y alargamiento con colas largas (muchos chicos, algunos
        // grandes y alargados a lo largo de la huella) y a veces un grupo de 2–3 pozos seguidos.
        const pz = (d, s) => P.push({ d, s, r: 0.22 + 1.05 * R() ** 2.2 + 0.25 * hk, el: 1 + 2.6 * R() ** 2, dep: 0.04 + R() * 0.08 + 0.03 * hk, rot: (R() - 0.5) * 0.6 });
        const d0 = dd + R() * 6; pz(d0, s0); if (R() < 0.22) { const ng = 1 + (R() < 0.4 ? 1 : 0); for (let g = 0; g < ng; g++) pz(d0 + (g + 1) * (0.9 + R() * 2.2), s0 + (R() - 0.5) * 0.35); } }
      P.sort((a, b) => a.d - b.d); this.POZOS = P; } // ordenados por d (búsqueda binaria en el relieve; los grupos pueden pasar al siguiente paso)
    return this;
  },
  // desgaste: intensidad general, tránsito y semilla (la misma semilla da exactamente las mismas irregularidades)
  setWear() { const v = id => { const el = $(id); return el ? +el.value : NaN; };
    this.W = isFinite(v('#wear')) ? v('#wear') : 1; this.T = isFinite(v('#traffic')) ? v('#traffic') : 1; this.SD = isFinite(v('#wearSeed')) ? Math.round(v('#wearSeed')) : 1; },
  // zonas de serrucho al azar (Etapa 5, PROVISIONAL): cantidad, largo, onda y amplitud del archivo de parámetros; se apagan con activo=false
  serrZonas() { if (this.SZ) return this.SZ; const C = PHYSG.ent('serrucho_zonas'), T = this.total || 3000, Z = [], I = PHYSG.k('serrucho_zonas');
    if (I > 0 && T > 200 && C.cantidad) { const R = rngOf((C.semilla | 0) + 7001), n = C.cantidad | 0;
      for (let i = 0, t = 0; i < n && t < n * 30; t++) { const L = C.largo_min_m + R() * (C.largo_max_m - C.largo_min_m), d0 = 60 + R() * (T - 120 - L);
        if (Z.some(z => d0 < z.d1 + 40 && d0 + L > z.d0 - 40)) continue; Z.push({ d0, d1: d0 + L }); i++; } Z.sort((a, b) => a.d0 - b.d0); }
    return (this.SZ = { Z, onda: (C && +C.onda_m) || 1.5, amp: ((C && +C.amplitud_m) || 0.012) * I, ramp: (C && +C.rampa_m) || 6 }); },
  serr(d) { const S2 = this.serrZonas(); for (const z of S2.Z) if (d > z.d0 && d < z.d1) { const r = Math.min(1, (d - z.d0) / S2.ramp, (z.d1 - d) / S2.ramp); return { w: r * r * (3 - 2 * r), onda: S2.onda, amp: S2.amp }; } return 0; },
  // desnivel (m) del piso en (d, s): c = { hum, hollow, forest, K, G, BZ } del núcleo (curvatura, pendiente, frenada/aceleración)
  at(d, s, hw, c) {
    const A = this.A ?? 1; if (!A) return 0;
    // Etapa 4: todas las medidas salen de config/parametros_fisicos.json (PHYSG) y son PROVISIONALES; cada irregularidad se puede apagar.
    // La forma y el lugar de huellas, lomo y cordones salen de la máscara V3 (RGMASK): la misma que se pinta en la tira.
    const Q = PHYSG, K_ = k => Q.k(k), v = (k, f, def) => Q.v(k, f, def);
    const Wr = this.W ?? 1, Tr = this.T ?? 1, sd = (this.SD ?? 1) * 7.31, H = (x, y, k) => hashU(x, y, k + sd), N = (x, y, k) => vn2(x, y, k + sd);
    const w = Math.max(c.hum, c.hollow * 0.8), K = c.K || 0, G = Math.abs(c.G || 0), BZ = c.BZ || 0, a = Math.abs(s), g = geoMix(c); // g: cuánto de cada irregularidad lleva este material
    const m = RGMASK.at(d, s, hw, true), tw = m.tc;
    const fpv = m.fp != null ? m.fp : 0, FQ = kk => RGMASK.floorParam(kk, fpv); // Etapa 5: relieve según el tipo de piso (pedregoso más irregular; ripio más liso y amontonado en lomo y bordes)
    const wear = Wr * (0.55 + 0.45 * N(d / 160, 3.3, 120)) * (0.8 + 0.4 * Tr);                    // el desgaste cambia a lo largo (sectores más o menos castigados)
    let z = 0, k;
    if ((k = K_('ondulacion_general'))) z += (N(d / v('ondulacion_general', 'largo_m', 7), s / v('ondulacion_general', 'ancho_m', 2.2), 91) - 0.5) * (v('ondulacion_general', 'amplitud_seco_m', 0.02) + v('ondulacion_general', 'amplitud_humedo_extra_m', 0.03) * w) * g.ondul * k;
    if ((k = K_('ondulacion_longitudinal'))) z += (N(d / v('ondulacion_longitudinal', 'largo_m', 23), 0.7, 121) - 0.5) * v('ondulacion_longitudinal', 'amplitud_m', 0.03) * wear * g.ondul * k;
    // huellas de las ruedas hundidas y lomo central más alto (más en curvas, subidas y con camiones), con la forma de la máscara
    // v10: depresión real y suave de 1–3 cm (antes podía pasar de 5 cm con tránsito + humedad + pendiente).
    // La forma sigue siendo SOLO m.trk / m.tc de RGMASK: la misma huella pintada es la que se hunde.
    const rutD = Math.min(0.03, (v('roderas', 'profundidad_base_m', 0.012) + v('roderas', 'profundidad_transito_m', 0.03) * Tr * (0.5 + 0.5 * N(d / 55, 2.2, 123)) + v('roderas', 'profundidad_humedad_m', 0.02) * w) * wear * (1 + v('roderas', 'extra_en_pendiente', 0.6) * Math.min(1, G / 0.1)) * g.rut);
    if ((k = K_('roderas'))) z -= rutD * m.trk * k;
    // RODADAS (10/12): pasadas secundarias hundidas y material desplazado de todas las pasadas, según el perfil del piso (src/rodadas.js)
    if (k && typeof RODADAS !== 'undefined' && RODADAS.current) { const fK = k * (0.6 + 0.4 * Math.min(1.5, Tr)); z += RODADAS.current.dz(d, s, true, !!(c && c.vis)) * (c && c.vis ? fK : Math.min(1, fK)); } // 13/12 HUE-01: en la malla física el tránsito no agranda el surco más allá del perfil // c.vis (12/12): relieve de la piel VISIBLE del barro (core.js); sin él, el de la malla física
    if ((k = K_('lomo_central'))) z += rutD * v('lomo_central', 'fraccion_de_rodera', 0.45) * m.ridge * FQ('cordones') * k;
    // cordón de ripio suelto cerca de los bordes (lo que tiran las ruedas), más del lado de afuera de las curvas
    const out = K !== 0 && Math.sign(s) === -Math.sign(K) ? Math.min(1, Math.abs(K) * 60) : 0;
    if ((k = K_('cordones'))) z += (v('cordones', 'altura_m', 0.012) + v('cordones', 'altura_extra_curva_m', 0.025) * out) * wear * g.berm * (0.6 + 0.8 * N(d / 9, s > 0 ? 5 : 6, 124)) * m.windrow * FQ('cordones') * (1 - 0.8 * (m.bank || 0)) * k; // donde está el banco, el cordón ya es el banco
    // piso irregular de baja amplitud donde hay grava suelta o canto grueso (nuevo en V4)
    if ((k = K_('deformaciones_locales'))) { const t = v('deformaciones_locales', 'tamano_m', 0.9); z += (N(d / t, s / t, 150) - 0.5) * 2 * v('deformaciones_locales', 'amplitud_m', 0.008) * Math.max(m.loose, m.coarse) * FQ('relieve_irregular') * k; }
    if (m.rocks > 0.01 && (k = K_('deformaciones_locales'))) z += m.rocks * ((PHYS && PHYS.pisos && PHYS.pisos.piedras_altura_m && +PHYS.pisos.piedras_altura_m.valor) || 0.018) * (0.6 + 0.8 * N(d / 0.7, s / 0.7, 151)) * k;                       // piedras grandes (pedregoso): bultos suaves
    if (m.bankH > 0.005 && (k = PHYSG.k('curvas'))) z += m.bankH * ((CURVAS.HB && CURVAS.HB[Math.max(0, Math.round(d))]) || CURVAS.H || 0.08) * (0.85 + 0.3 * N(d / 6, s / 2, 160));                    // banco de ripio afuera de la curva: lomo real en la malla
    { const zs = this.serr(d); if (zs > 0) z += Math.sin(2 * Math.PI * d / zs.onda + 2 * N(d / 20, 4.4, 152) + 0.6 * s) * zs.amp * zs.w * (0.75 + 0.25 * g.corrug); } // serrucho en zonas al azar (Etapa 5)
    // serrucho (calaminas) en frenadas y aceleraciones: ondas transversales
    if (BZ > 0.05 && (k = K_('serrucho'))) { const lam = v('serrucho', 'onda_min_m', 1.6) + v('serrucho', 'onda_extra_m', 0.4) * N(d / 50, 7.7, 125); z += Math.sin(2 * Math.PI * d / lam + 3 * N(d / 30, 8.8, 126)) * v('serrucho', 'amplitud_m', 0.011) * BZ * wear * Tr * g.corrug * k; }
    // baches (más donde es húmedo)
    const th = 0.8 - 0.24 * w, q = N(d / 1.6, s / 1.3, 92) * 0.85 + N(d / 1.0, s / 1.0, 93) * 0.15;
    if (q > th && g.hole > 0.05 && (k = K_('baches'))) { const t = (q - th) / (1 - th); z -= (v('baches', 'profundidad_seco_m', 0.02) + v('baches', 'profundidad_humedo_extra_m', 0.08) * w) * t * t * (3 - 2 * t) * Math.min(1.4, g.hole) * k; }
    // baches chicos y medianos sueltos en todo el camino, también en el firme (más en las huellas, en lo húmedo y con camiones): ninguno igual
    if ((k = K_('baches_sueltos'))) { const CL = v('baches_sueltos', 'cada_m', 7), ci = Math.floor(d / CL), p0 = v('baches_sueltos', 'profundidad_chico_m', 0.015), p1 = v('baches_sueltos', 'profundidad_mediano_m', 0.04), p2 = v('baches_sueltos', 'profundidad_extra_m', 0.03);
      for (let kk = ci - 1; kk <= ci + 1; kk++) for (let j = 0; j < 2; j++) { if (H(kk, j, 101) > (0.18 + 0.3 * w) * Math.min(1.6, wear * Tr) * g.hole) continue;
        const pd = kk * CL + H(kk, j, 102) * CL, ps = H(kk, j, 103) < 0.65 ? (H(kk, j, 104) < 0.5 ? -1 : 1) * tw * (1 + 0.25 * (H(kk, j, 105) - 0.5)) : (H(kk, j, 105) * 2 - 1) * hw * 0.8;
        const med = H(kk, j, 109) < 0.25, dep = ((med ? p1 : p0) + p2 * H(kk, j, 108)) * (1 + 0.7 * w), r = Math.max((med ? 0.7 : 0.4) + (med ? 0.6 : 0.4) * H(kk, j, 106), dep * 14), ra = r * (1.1 + 0.6 * H(kk, j, 107)), x2 = ((d - pd) / ra) ** 2 + ((s - ps) / r) ** 2;
        if (x2 < 1) z -= dep * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(x2))) * k; } }
    // pozos ocasionales más hondos, uno cada varios cientos de metros
    if ((k = K_('pozos_hondos'))) { const CL = v('pozos_hondos', 'cada_m', 220), kp = Math.floor(d / CL); for (const kk of [kp - 1, kp, kp + 1]) { if (H(kk, 0, 111) > 0.55 * Math.min(1.5, wear) * g.deep) continue;
        const pd = kk * CL + 20 + H(kk, 0, 112) * (CL - 40), ps = (H(kk, 0, 113) < 0.5 ? -1 : 1) * tw, r = 0.6 + 0.4 * H(kk, 0, 114), x2 = ((d - pd) / (r * 1.3)) ** 2 + ((s - ps) / r) ** 2;
        if (x2 < 1) z -= (v('pozos_hondos', 'profundidad_min_m', 0.08) + v('pozos_hondos', 'profundidad_extra_m', 0.06) * H(kk, 0, 115)) * Math.min(1, 0.35 + 0.65 * g.deep) * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(x2))) * k; } }
    // montoncitos de tierra y piedras, sobre todo cerca de los bordes
    if ((k = K_('montoncitos'))) { const CL = v('montoncitos', 'cada_m', 11), ci = Math.floor(d / CL); for (let kk = ci - 1; kk <= ci + 1; kk++) { if (H(kk, 3, 131) > 0.35 * wear * g.mound) continue;
        const pd = kk * CL + H(kk, 3, 132) * CL, ps = (H(kk, 3, 133) * 2 - 1) * hw * 0.9, r = 0.35 + 0.35 * H(kk, 3, 134), x2 = ((d - pd) / (r * 1.4)) ** 2 + ((s - ps) / r) ** 2;
        if (x2 < 1) z += (v('montoncitos', 'altura_min_m', 0.02) + v('montoncitos', 'altura_extra_m', 0.03) * H(kk, 3, 135)) * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(x2))) * k; } }
    // surcos de erosión en las pendientes fuertes (el agua baja por el camino y lo labra en diagonal)
    if (G > 0.06 && (k = K_('erosion'))) { const cx = (N(d / 28, 0.5, 127) - 0.5) * hw * 1.3, g2 = Math.exp(-(((s - cx) / 0.3) ** 2)); z -= g2 * v('erosion', 'profundidad_m', 0.05) * Math.min(1, (G - 0.06) / 0.08) * wear * g.erosion * (0.4 + 0.6 * N(d / 12, 2.5, 128)) * k; }
    if (w > 0.35 && g.water > 0.02 && (k = K_('surcos_agua'))) { const cx = (N(d / 25, 0.5, 94) - 0.5) * hw * 1.4, g2w = Math.exp(-(((s - cx) / 0.18) ** 2)), mm = Math.max(0, N(d / 30, 9.5, 95) - 0.45) * 2; z -= g2w * mm * v('surcos_agua', 'profundidad_m', 0.06) * (w - 0.35) / 0.65 * g.water * k; } // surcos del agua
    if ((k = K_('morros'))) { const L = v('morros', 'cada_m', 260), km = Math.floor(d / L), d0 = km * L + H(km, 0, 71) * (L - 40) + 20, len = 3 + H(km, 0, 72) * 2.5, x = Math.abs(d - d0) / (len / 2);
      if (x < 1 && H(km, 0, 73) < 0.7) z += (v('morros', 'altura_min_m', 0.05) + v('morros', 'altura_extra_m', 0.07) * H(km, 0, 74)) * 0.5 * (1 + Math.cos(Math.PI * x)) * (0.85 + 0.3 * N(d / 1.5, s / 1.5, 96)) * g.morro * k; } // morros suaves
    // asfalto: parches de reparación (rectángulos de 1–4 m, 3–8 mm más altos o más bajos, con borde de 10 cm) donde está gastado
    if (g.patch > 0.01) { const CL = 18, ci = Math.floor(d / CL); for (let k2 = ci - 1; k2 <= ci + 1; k2++) { if (H(k2, 9, 141) > 0.35 * Math.min(1.5, wear)) continue;
        const pd = k2 * CL + H(k2, 9, 142) * CL, ps = (H(k2, 9, 143) * 2 - 1) * hw * 0.6, L2 = 0.5 + 1.5 * H(k2, 9, 144), W2 = 0.4 + 0.8 * H(k2, 9, 145), e2 = Math.max(Math.abs(d - pd) - L2, Math.abs(s - ps) - W2);
        if (e2 < 0.1) z += (H(k2, 9, 146) < 0.6 ? 1 : -1) * (0.003 + 0.005 * H(k2, 9, 147)) * Math.min(1, (0.1 - e2) / 0.1) * g.patch; } }
    // pozos visibles (lista de env): cuenco suave (sin bordes verticales), con la textura oscura encima
    if (this.POZOS && this.POZOS.length) { const P = this.POZOS; let lo = 0, hi = P.length; while (lo < hi) { const m2 = (lo + hi) >> 1; if (P[m2].d < d - 2) lo = m2 + 1; else hi = m2; }
      for (let j = lo; j < P.length && P[j].d < d + 2; j++) { const p = P[j], ss = Math.max(-hw + 0.4, Math.min(hw - 0.4, p.s)), x2 = ((d - p.d) / (p.r * p.el)) ** 2 + ((s - ss) / p.r) ** 2;
        if (x2 < 1) z -= p.dep * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(x2))); } }
    return z * A * Math.min(1, (hw - a) / 0.5);
  },
  twAt(d, hw) { return RGMASK.at(d, 0, hw).tc; }, // centro de la huella (m desde el eje): el de la máscara V3
  // mezcla de materiales del piso en (d, s): [firme, suelto/piedras, húmedo] (suman 1). La usa la máscara del shader multicapa.
  mat(d, s, hw, c) {
    const Wr = this.W ?? 1, sd = (this.SD ?? 1) * 7.31, N = (x, y, k) => vn2(x, y, k + sd), a = Math.abs(s), f = a / hw, K = c.K || 0;
    const w = Math.max(c.hum, c.hollow * 0.8), out = K !== 0 && Math.sign(s) === -Math.sign(K) ? Math.min(1, Math.abs(K) * 60) : 0;
    const mk = RGMASK.at(d, s, hw); let L = Math.max(mk.loose, mk.coarse) * (0.85 + 0.15 * out) + Math.max(0, (f - 0.9) / 0.1) * 0.3 * Wr; // suelto: la máscara V3 (grava y canto grueso) y el borde
    let Wt = Math.max(0, w - 0.3) / 0.7 * (0.5 + 0.8 * Math.max(0, N(d / 9, s / 1.2, 142) - 0.3));              // húmedo en manchones
    L = Math.max(0, Math.min(1, L)); Wt = Math.max(0, Math.min(1 - L * 0.5, Wt)); const R = Math.max(0, 1 - L - Wt), t = R + L + Wt || 1;
    return [R / t, L / t, Wt / t];
  },
};
const AB_REF = {"name":"AGUAS BLANCAS – REAL ROAD PHOTO REFERENCE","created":"2026-11-12","photos":[{"id":"2233d841","file":"2233d841-image.png","src":"Street View (Farid Monti) — enviada para Aguas Blancas","status":"confirmada","desc":"Cruce con la ruta asfaltada: ripio gris claro muy pisado, huellas marcadas, banquinas de pasto verde y tierra","w":1917,"h":811,"orient":"horizontal","dup":[],"hash":"0100111101001100100011100000111000000110000001110100001100000011","mpp":0.0049,"road_px":377098,"albedo":[152,149,139],"shade":[100.0,97.0,85.0],"pal":[[[150,147,134],0.201],[[160,157,144],0.212],[[170,167,155],0.208],[[182,179,167],0.181],[[194,191,180],0.137],[[208,206,195],0.061]],"lum_sd":33.4,"stones":{"claras":{"dens":93.8,"d25":0.01,"d50":0.011,"d90":0.017,"col":[203.0,200.0,188.0],"cover":0.032},"oscuras":{"dens":225.9,"d25":0.01,"d50":0.011,"d90":0.016,"col":[86.0,83.0,73.0],"cover":0.066}},"lat":[[0.968,0.848],[0.97,0.815],[0.995,0.901],[1.023,0.972],[1.042,1.134],[1.045,1.059],[1.1,1.014],[1.017,1.083],[0.842,1.209]],"edge_ratio":0.975,"quality":"media (captura de pantalla comprimida)","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":-11.0,"puddle":0.0,"verge":{"green":0.078,"dry":0.064,"col":[141.0,138.0,125.0],"green_col":[92.0,104.0,64.0],"dry_col":[120.0,117.0,88.0]},"feats":["ripio","huellas"]},{"id":"480c2481","file":"480c2481-image.png","src":"Street View (Farid Monti) — enviada para Aguas Blancas","status":"confirmada","desc":"Curva en el bosque: ripio gris con grava suelta, sombra de lengas sobre el camino","w":1917,"h":797,"orient":"horizontal","dup":[],"hash":"1000011000000110100001100000111000011010111110011111100000110001","mpp":0.0031,"road_px":427873,"albedo":[174,169,157],"shade":[66.0,80.0,94.0],"pal":[[[129,141,154],0.089],[[150,145,136],0.08],[[170,165,154],0.15],[[187,182,168],0.198],[[201,197,181],0.303],[[214,209,192],0.18]],"lum_sd":47.4,"stones":{"claras":{"dens":232.9,"d25":0.006,"d50":0.007,"d90":0.015,"col":[189.0,183.0,178.0],"cover":0.05},"oscuras":{"dens":580.5,"d25":0.006,"d50":0.007,"d90":0.011,"col":[55.0,67.0,81.0],"cover":0.06}},"lat":[[1.276,0.357],[1.257,0.522],[1.222,0.612],[1.171,0.896],[0.77,1.415],[0.656,1.295],[0.704,1.375],[0.722,1.106],[0.788,1.474]],"edge_ratio":0.762,"quality":"media (captura de pantalla comprimida)","wet_col":null,"sheen_col":null,"wet":0.007,"wet_blue":17.0,"puddle":0.001,"verge":{"green":0.315,"dry":0.051,"col":[191.0,186.0,170.0],"green_col":[97.0,108.0,121.0],"dry_col":[204.0,197.0,176.0]},"feats":["ripio","huellas","banquina con pasto"]},{"id":"5114ab06","file":"5114ab06-image.png","src":"Street View (Farid Monti) — enviada para Aguas Blancas","status":"confirmada","desc":"Bifurcación en el bosque: grava suelta oscura, piedra mediana, sombras","w":1917,"h":807,"orient":"horizontal","dup":[],"hash":"1110001110100110100001100001101001111000011110001011111000101100","mpp":0.0035,"road_px":467871,"albedo":[108,110,113],"shade":[49.0,51.0,56.0],"pal":[[[100,103,107],0.291],[[115,118,122],0.269],[[134,134,136],0.189],[[158,154,152],0.122],[[187,178,171],0.08],[[223,207,191],0.05]],"lum_sd":39.7,"stones":{"claras":{"dens":431.9,"d25":0.007,"d50":0.008,"d90":0.013,"col":[180.0,177.0,175.0],"cover":0.062},"oscuras":{"dens":297.3,"d25":0.007,"d50":0.008,"d90":0.011,"col":[39.0,40.0,46.0],"cover":0.049}},"lat":[[1.101,0.776],[1.148,0.941],[1.103,0.874],[1.033,0.945],[0.989,1.073],[0.822,1.124],[0.773,1.173],[0.819,1.084],[0.877,1.077]],"edge_ratio":0.885,"quality":"media (captura de pantalla comprimida)","wet_col":null,"sheen_col":null,"wet":0.001,"wet_blue":7.0,"puddle":0.077,"verge":{"green":0.194,"dry":0.088,"col":[116.0,117.0,116.0],"green_col":[104.0,114.0,116.0],"dry_col":[175.0,161.0,141.0]},"feats":["ripio","huellas","charcos/reflejos"]},{"id":"7a4f96ca","file":"7a4f96ca-image.png","src":"Street View (Farid Monti) — enviada para Aguas Blancas","status":"confirmada","desc":"Recta con tranquera: ripio beige grisáceo compactado, cordón de grava en los bordes, banquina de pasto","w":1917,"h":801,"orient":"horizontal","dup":[],"hash":"0011110000001100010010001110110011001100100101100001101100111111","mpp":0.0052,"road_px":246801,"albedo":[158,155,140],"shade":[138.0,134.0,118.0],"pal":[[[164,160,143],0.24],[[171,167,151],0.233],[[179,175,159],0.21],[[188,184,169],0.174],[[199,195,180],0.106],[[214,211,197],0.038]],"lum_sd":20.7,"stones":{"claras":{"dens":172.3,"d25":0.01,"d50":0.012,"d90":0.021,"col":[200.0,197.0,182.0],"cover":0.057},"oscuras":{"dens":121.9,"d25":0.01,"d50":0.012,"d90":0.02,"col":[129.0,125.0,110.0],"cover":0.041}},"lat":[[1.054,1.363],[1.074,0.948],[1.059,0.797],[0.998,0.757],[0.97,0.799],[0.985,0.805],[1.01,1.034],[0.966,1.22],[0.912,1.377]],"edge_ratio":1.741,"quality":"media (captura de pantalla comprimida)","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":0,"puddle":0.0,"verge":{"green":0.178,"dry":0.448,"col":[141.0,137.0,110.0],"green_col":[99.0,113.0,64.0],"dry_col":[148.0,140.0,105.0]},"feats":["ripio","huellas","grava acumulada en los bordes","pasto seco / tierra al borde"]},{"id":"4783aa93","file":"4783aa93-image.jpg","src":"Foto de rally — enviada como \"piso y cuneta en vida real\" de Aguas Blancas","status":"confirmada","desc":"Curva con polvo: tierra beige clara, cordón de tierra y terrones en el borde, banquina de pasto verde","w":960,"h":640,"orient":"horizontal","dup":[],"hash":"1100100111001101011111010011111100000011010000110001011100111111","mpp":0.0104,"road_px":76539,"albedo":[156,144,130],"shade":[66.0,55.0,45.0],"pal":[[[153,138,122],0.122],[[162,149,134],0.163],[[170,157,142],0.225],[[177,164,149],0.216],[[183,170,156],0.19],[[191,178,163],0.084]],"lum_sd":42.9,"stones":{"claras":{"dens":28.2,"d25":0.024,"d50":0.031,"d90":0.069,"col":[140.0,126.0,110.0],"cover":0.047},"oscuras":{"dens":37.3,"d25":0.024,"d50":0.029,"d90":0.053,"col":[107.0,91.0,73.0],"cover":0.049}},"lat":[[0.92,1.555],[0.924,1.149],[1.061,0.962],[1.085,0.908],[1.086,0.935],[1.046,0.969],[1.035,0.992],[0.992,0.984],[0.908,1.068]],"edge_ratio":1.399,"quality":"buena","wet_col":[62.0,54.0,50.0],"sheen_col":null,"wet":0.036,"wet_blue":-14.0,"puddle":0.0,"verge":{"green":0.417,"dry":0.554,"col":[109.0,114.0,76.0],"green_col":[96.0,108.0,66.0],"dry_col":[127.0,121.0,89.0]},"feats":["ripio","piedra suelta mediana","huellas","sectores húmedos","grava acumulada en los bordes","banquina con pasto","pasto seco / tierra al borde"]},{"id":"c7118f3d","file":"c7118f3d-image.jpg","src":"Foto propia (iPhone), confirmada de Aguas Blancas, sin GPS","status":"confirmada","desc":"Bosque de lengas en invierno: tierra gris-marrón húmeda, huellas, restos de nieve","w":1512,"h":2016,"orient":"vertical","dup":["41d9d475"],"hash":"0001111100001111000011111000111110001111000001110000011100000011","mpp":0.0051,"road_px":545918,"albedo":[86,85,75],"shade":[55.0,52.0,45.0],"pal":[[[90,88,76],0.321],[[96,93,82],0.303],[[102,100,88],0.222],[[111,108,97],0.115],[[125,121,110],0.036],[[168,169,168],0.003]],"lum_sd":18.6,"stones":{"claras":{"dens":101.0,"d25":0.011,"d50":0.014,"d90":0.028,"col":[102.0,98.0,89.0],"cover":0.036},"oscuras":{"dens":171.1,"d25":0.011,"d50":0.013,"d90":0.023,"col":[57.0,53.0,44.0],"cover":0.05}},"lat":[[0.87,1.196],[1.019,0.921],[1.056,0.792],[1.099,0.791],[1.065,0.869],[1.019,0.914],[0.989,1.124],[0.954,1.247],[0.909,1.154]],"edge_ratio":1.369,"quality":"buena","wet_col":[46.0,44.0,40.0],"sheen_col":null,"wet":0.044,"wet_blue":-5.0,"puddle":0.0,"verge":{"green":0.0,"dry":0.0,"col":[52.0,50.0,45.0],"green_col":null,"dry_col":null},"feats":["ripio","huellas","sectores húmedos","grava acumulada en los bordes"]},{"id":"7b7fa3fc","file":"7b7fa3fc-image.jpg","src":"Foto propia (iPhone), confirmada de Aguas Blancas, sin GPS","status":"confirmada","desc":"Deshielo: tierra húmeda oscura, barro, nieve al costado","w":1512,"h":2016,"orient":"vertical","dup":[],"hash":"0010001100100011000010110000111100000010000100010111000011100011","mpp":0.0059,"road_px":393537,"albedo":[131,125,112],"shade":[94.0,88.0,74.0],"pal":[[[131,125,110],0.275],[[141,134,120],0.231],[[152,145,129],0.196],[[164,156,140],0.167],[[178,170,152],0.1],[[199,191,173],0.03]],"lum_sd":27.2,"stones":{"claras":{"dens":91.3,"d25":0.011,"d50":0.013,"d90":0.02,"col":[174.0,168.0,154.0],"cover":0.031},"oscuras":{"dens":205.7,"d25":0.011,"d50":0.013,"d90":0.021,"col":[79.0,73.0,60.0],"cover":0.059}},"lat":[[0.869,1.43],[0.967,1.177],[1.018,0.887],[1.026,0.826],[1.019,0.868],[1.0,0.944],[1.016,0.945],[1.016,0.956],[1.034,0.974]],"edge_ratio":1.367,"quality":"buena","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":0,"puddle":0.0,"verge":{"green":0.0,"dry":0.045,"col":[90.0,84.0,75.0],"green_col":[202.0,210.0,212.0],"dry_col":[137.0,128.0,109.0]},"feats":["ripio","huellas","grava acumulada en los bordes"]},{"id":"16301cc2","file":"16301cc2-image.jpg","src":"Foto propia (iPhone), confirmada de Aguas Blancas, sin GPS","status":"confirmada","desc":"Tierra arcillosa beige clara con zanja (cuneta) cortada al costado","w":1512,"h":2016,"orient":"vertical","dup":[],"hash":"0001110110011100010011110011000000111000011010000000100010011001","mpp":0.0053,"road_px":574659,"albedo":[202,184,150],"shade":[91.0,73.0,47.0],"pal":[[[156,134,101],0.144],[[176,154,118],0.127],[[197,175,139],0.116],[[218,197,160],0.134],[[237,217,179],0.254],[[250,232,194],0.225]],"lum_sd":57.7,"stones":{"claras":{"dens":215.9,"d25":0.012,"d50":0.013,"d90":0.023,"col":[236.0,215.0,179.0],"cover":0.06},"oscuras":{"dens":199.8,"d25":0.01,"d50":0.012,"d90":0.021,"col":[99.0,76.0,44.0],"cover":0.055}},"lat":[[0.712,1.126],[0.691,1.14],[0.72,1.092],[0.754,1.186],[0.869,1.377],[1.128,1.285],[1.393,0.938],[1.475,0.513],[1.503,0.34]],"edge_ratio":0.571,"quality":"buena","wet_col":null,"sheen_col":null,"wet":0.001,"wet_blue":-15.0,"puddle":0.0,"verge":{"green":0.0,"dry":0.892,"col":[121.0,102.0,75.0],"green_col":null,"dry_col":[129.0,109.0,81.0]},"feats":["ripio","huellas","pasto seco / tierra al borde"]},{"id":"944f2e2b","file":"944f2e2b-image.jpg","src":"Foto propia (iPhone), confirmada de Aguas Blancas, sin GPS","status":"confirmada","desc":"Bajada entre lengas: dos huellas de tierra y lomo central con ripio, taludes de tierra","w":1512,"h":2016,"orient":"vertical","dup":["072eeb66"],"hash":"0110111100001111000001110000011111001111110011111100101111000011","mpp":0.009,"road_px":206661,"albedo":[130,118,97],"shade":[74.0,64.0,46.0],"pal":[[[127,114,92],0.29],[[141,128,105],0.28],[[155,142,119],0.219],[[172,159,135],0.13],[[195,183,160],0.058],[[231,221,200],0.022]],"lum_sd":34.7,"stones":{"claras":{"dens":82.0,"d25":0.018,"d50":0.02,"d90":0.035,"col":[189.0,178.0,158.0],"cover":0.062},"oscuras":{"dens":47.2,"d25":0.018,"d50":0.02,"d90":0.027,"col":[59.0,48.0,30.0],"cover":0.041}},"lat":[[0.868,1.266],[0.887,1.293],[0.946,1.252],[1.05,0.911],[1.122,0.717],[1.087,0.736],[0.981,0.885],[0.946,1.007],[0.948,0.952]],"edge_ratio":1.407,"quality":"buena","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":0,"puddle":0.0,"verge":{"green":0.007,"dry":0.703,"col":[116.0,103.0,80.0],"green_col":[48.0,56.0,23.0],"dry_col":[128.0,112.0,86.0]},"feats":["ripio","huellas","grava acumulada en los bordes","pasto seco / tierra al borde"]},{"id":"a1a56e3f","file":"a1a56e3f-image.png","src":"Captura de Street View 2019, sin ubicación","status":"sin confirmar","desc":"Entrada a camino de bosque: ripio gris claro, banquinas de pasto seco","w":897,"h":738,"orient":"horizontal","dup":[],"hash":"1110010011000100100100001000111010001111100001110001011101110101","mpp":0.0111,"road_px":77456,"albedo":[118,119,113],"shade":[115.0,114.0,105.0],"pal":[[[127,127,120],0.268],[[130,130,124],0.26],[[133,134,128],0.222],[[137,138,132],0.158],[[143,144,138],0.075],[[154,155,149],0.017]],"lum_sd":9.9,"stones":{"claras":{"dens":38.5,"d25":0.025,"d50":0.031,"d90":0.052,"col":[142.0,143.0,136.0],"cover":0.047},"oscuras":{"dens":33.3,"d25":0.025,"d50":0.031,"d90":0.052,"col":[114.0,115.0,108.0],"cover":0.043}},"lat":[[0.974,1.108],[0.992,0.885],[0.995,0.766],[1.0,0.835],[1.01,0.951],[1.028,0.99],[1.02,1.053],[0.988,1.013],[0.996,1.403]],"edge_ratio":1.357,"quality":"media (captura de pantalla)","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":0,"puddle":0.0,"verge":{"green":0.001,"dry":0.615,"col":[110.0,95.0,72.0],"green_col":[136.0,144.0,141.0],"dry_col":[104.0,89.0,63.0]},"feats":["ripio","grava acumulada en los bordes","pasto seco / tierra al borde"]},{"id":"7b74f407","file":"7b74f407-image.png","src":"Captura de video desde el auto, sin ubicación","status":"sin confirmar","desc":"Recta ancha entre lengas: ripio claro compactado","w":1917,"h":832,"orient":"horizontal","dup":[],"hash":"0110111101101111010011111001111110001111101011100000111100001111","mpp":0.0089,"road_px":54986,"albedo":[128,122,115],"shade":[59.0,56.0,48.0],"pal":[[[93,88,75],0.117],[[107,100,88],0.06],[[126,117,107],0.126],[[136,128,120],0.154],[[146,137,131],0.264],[[153,145,139],0.279]],"lum_sd":34.7,"stones":{"claras":{"dens":28.7,"d25":0.02,"d50":0.029,"d90":0.06,"col":[134.0,126.0,120.0],"cover":0.043},"oscuras":{"dens":23.2,"d25":0.023,"d50":0.029,"d90":0.051,"col":[71.0,64.0,60.0],"cover":0.051}},"lat":[[0.666,0.931],[0.587,1.177],[0.85,1.157],[1.259,0.889],[1.31,0.949],[1.355,0.605],[1.134,0.726],[0.761,1.143],[0.758,1.424]],"edge_ratio":1.446,"quality":"baja","wet_col":null,"sheen_col":null,"wet":0.0,"wet_blue":-10.0,"puddle":0.013,"verge":{"green":0.0,"dry":0.024,"col":[80.0,79.0,69.0],"green_col":null,"dry_col":[93.0,87.0,66.0]},"feats":["ripio","huellas","grava acumulada en los bordes"]},{"id":"69df88d6","file":"69df88d6-image.png","src":"Foto de rally (WILLER) — confirmada de Aguas Blancas, piso húmedo","status":"confirmada","desc":"Piso húmedo: barro arcilloso con huellones marcados, brillo de agua en las huellas, bosque oscuro","w":2085,"h":1170,"orient":"horizontal","dup":[],"hash":"0010011101001111000011110000111100000111001100110010000100100111","mpp":0.0025,"road_px":190554,"albedo":[158,143,131],"shade":[44.0,36.0,32.0],"pal":[[[153,133,119],0.194],[[164,146,132],0.205],[[176,158,145],0.191],[[188,172,160],0.169],[[200,188,176],0.136],[[214,205,195],0.105]],"lum_sd":48.1,"stones":{"claras":{"dens":254.5,"d25":0.006,"d50":0.009,"d90":0.019,"col":[191.0,177.0,163.0],"cover":0.046},"oscuras":{"dens":416.7,"d25":0.006,"d50":0.009,"d90":0.017,"col":[107.0,87.0,72.0],"cover":0.054}},"lat":[[0.235,1.585],[0.206,0.773],[0.588,1.127],[0.917,0.968],[1.229,0.948],[1.001,0.956],[1.178,1.122],[1.094,1.194],[0.996,1.273]],"edge_ratio":1.493,"quality":"buena","wet_col":[86.0,70.0,60.0],"sheen_col":[216.0,208.0,199.0],"wet":0.25,"wet_blue":-8.0,"puddle":0.0,"verge":{"green":0.0,"dry":0.633,"col":[173.0,156.0,143.0],"green_col":null,"dry_col":[158.0,140.0,126.0]},"feats":["ripio","huellas","huellones (surcos de barro)","sectores húmedos","grava acumulada en los bordes","pasto seco / tierra al borde"]}],"excluded":[{"id":"43154cca","why":"estepa del norte de la isla (otro camino)"},{"id":"b4f90ecc","why":"estepa con zanja (otro camino)"},{"id":"353bc8f1","why":"estepa (otro camino)"},{"id":"1dce0bdd","why":"claro sin bosque de lengas, otro lugar"},{"id":"8270daf5","why":"campo nevado, no muestra el camino"},{"id":"IMG_4287.mov","why":"video con GPS -54.351, -67.301: estepa a 30 km de Aguas Blancas"}]};
// ---------- Fase 2: clasificación de vegetación (evidencia fotográfica + OSM/satélite) ----------
// Tres niveles, sin inventar especies:
//   identificada → la foto está confirmada y su descripción menciona un taxón (en este repo: "lengas" en AB_REF).
//   estimada     → foto sin confirmar, o cubierta OSM/satélite (tipo de cubierta, no especie).
//   procedural   → vegetación generada por reglas, sin evidencia local.
// Contrato: VEGCLASS.evidence(x, y, ctx) con ctx = { centro:[x,y], radio:number, fotos:AB_REF.photos }.
// No depende de GeoTIFF ni del motor de elevación; sólo de proyección existente (B.P) y de datos ya en el repo.
const VEGCLASS = {
  foto(p) {
    if (!p || !p.desc) return null;
    const d = String(p.desc).toLowerCase(), conf = p.status === 'confirmada', id = p.id || p.file || '';
    if (/\blengas?\b/.test(d)) return { nivel: conf ? 'identificada' : 'estimada', tipo: 'lenga', evidencia: id, fuente: p.src || '' };
    if (/\bpinos?\b|agujas de pino/.test(d)) return { nivel: 'estimada', tipo: 'conífera', evidencia: id, fuente: p.src || '' };
    return null;
  },
  evidence(x, y, ctx) {
    const none = { nivel: 'procedural', tipo: '', evidencia: '', fuente: '' };
    const c = ctx && ctx.centro; if (!c || !ctx.fotos || !isFinite(x) || !isFinite(y)) return none;
    const r = ctx.radio || 0; if ((x - c[0]) ** 2 + (y - c[1]) ** 2 > r * r) return none;
    let estimated = null;
    for (const p of ctx.fotos) { const e = this.foto(p); if (!e) continue; if (e.nivel === 'identificada') return e; if (!estimated) estimated = e; }
    return estimated || none;
  },
  CUBIERTA: { wood: 'bosque (OSM/satélite)', scrub: 'matorral (OSM/satélite)', grass: 'pastizal (OSM/satélite)', wetland: 'humedal (OSM)', farmland: 'campo (OSM)', urban: 'urbano (OSM)', rock: 'roca (OSM)', sand: 'arena (OSM)', none: 'sin cubierta OSM' },
  label(land, ev) {
    const cub = this.CUBIERTA[land] || 'cubierta no clasificada';
    if (ev && ev.nivel === 'identificada') return `${ev.tipo} · identificada por foto ${ev.evidencia} · ${cub}`;
    if (ev && ev.nivel === 'estimada') return `${ev.tipo || cub} · estimada (foto ${ev.evidencia}) · ${cub}`;
    return `${cub} · vegetación procedural`;
  },
  // CSV para el ZIP: una fila por sector muestreado, con el nivel de evidencia y su foto de origen.
  report(rows) {
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['CLASIFICACIÓN DE VEGETACIÓN — Fase 2', 'niveles: identificada = foto confirmada con taxón mencionado; estimada = OSM/satélite o foto sin confirmar; procedural = sin evidencia local', 'No se declaran especies que no aparezcan en las fotos revisadas del repositorio.', ''];
    return head.concat(['desde_m,hasta_m,lat,lon,cubierta,clasificacion,nivel,tipo,evidencia_foto'].concat((rows || []).map(r => [r.desde_m, r.hasta_m, r.lat, r.lon, r.land, this.label(r.land, r), r.nivel, r.tipo, r.evidencia].map(q).join(',')))).join('\n') + '\n';
  },
};
const PHOTOMAT = {
  REF: AB_REF, CENTER: [-54.592, -67.230], RADIUS: 25000, on: false, mats: [], mix: null, sectors: [], dirty: true,
  st: (() => { try { return JSON.parse(localStorage.getItem('abMat') || 'null'); } catch (e) { return null; } })() || { use: {}, p: { stones: 1, tone: 0, warm: 0, scale: 1, ruts: 1, rutDepth: 0.1 }, ov: [] },
  save() { try { localStorage.setItem('abMat', JSON.stringify(this.st)); } catch (e) { } this.dirty = true; },
  used(p) { return this.st.use[p.id] ?? (p.status === 'confirmada'); },
  // fotos que subió el usuario (cualquier lugar): se analizan solas y pasan a ser referencia del camino de este proyecto
  userPhotos() { return (REFS.list || []).filter(r => r.user && r.use !== false && r.a && r.a.ok && r.a.mat).map(r => { const a = r.a, m = a.mat, f = [];
      if (m.dens > 60) f.push('ripio'); if (m.dens > 150) f.push('piedra suelta'); f.push('huellas'); if (m.wet > 0.06) f.push('sectores húmedos'); if (m.wet > 0.12 && m.sheen_col) f.push('huellones (surcos de barro)'); if (m.edge_ratio > 1.12) f.push('grava acumulada en los bordes');
      return { id: r.id, file: r.name, src: 'Foto que subiste', status: 'confirmada', quality: 'buena', desc: 'Analizada automáticamente', w: a.w, h: a.h, orient: a.w > a.h ? 'horizontal' : 'vertical', hash: a.hash, albedo: a.road.map(v => Math.round(v * 0.9)), pal: m.pal,
        stones: { claras: { dens: m.dens, d25: 0.008, d50: 0.012, d90: 0.025, col: null }, oscuras: { col: null } }, edge_ratio: m.edge_ratio, wet: m.wet, wet_col: m.wet_col, sheen_col: m.sheen_col, verge: m.verge, feats: f, lum_sd: 30, user: true }; }); },
  usable() { return this.nearAB !== false ? this.REF.photos.filter(p => this.used(p)) : []; }, // solo los materiales internos (sin fotos del usuario)
  weight(p) { return (p.status === 'confirmada' ? 1 : 0.6) * (/^buena/.test(p.quality) ? 1 : /^media/.test(p.quality) ? 0.8 : 0.5); },
  // paleta combinada de varias fotos (colores con su peso), reducida a 6 tonos ordenados de oscuro a claro
  palette(list, pick = () => true, minK = 0.72) {
    const all = [];
    for (const p of list) { const L0 = lumOf(p.albedo); for (const [c, w] of p.pal) if (c[2] <= c[0] + 12 && lumOf(c) >= L0 * minK && pick(c, L0, p)) all.push([[c[0] * 0.86, c[1] * 0.83, c[2] * 0.81], w * this.weight(p)]); } // sin el azul de la sombra; color propio: el de la foto al sol menos la luz del sol y del cielo (calibrado con la vista 3D)
    if (!all.length) return null;
    all.sort((a, b) => lumOf(a[0]) - lumOf(b[0]));
    const out = [], n = Math.min(6, all.length), tot = all.reduce((a, q) => a + q[1], 0);
    for (let k = 0; k < n; k++) { const part = all.slice(Math.floor(k * all.length / n), Math.floor((k + 1) * all.length / n)), w = part.reduce((a, q) => a + q[1], 0);
      out.push([[0, 1, 2].map(c => Math.round(part.reduce((a, q) => a + q[0][c] * q[1], 0) / w)), w / tot]); }
    return out;
  },
  med(list, f) { const v = list.map(f).filter(x => x != null && isFinite(x)).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; },
  // materiales: solo los que las fotos respaldan
  build() {
    const U = this.usable(), M = [], ids = l => l.map(p => p.id);
    const st = (l, k = 1, big = false) => { const c = l.map(p => p.stones.claras); return { dens: Math.min(260, (this.med(c, s => s.dens) || 60) * k), d0: Math.max(0.006, this.med(c, s => s.d25) || 0.008) * (big ? 1.4 : 1), d1: Math.max(0.014, this.med(c, s => s.d90) || 0.02) * (big ? 1.3 : 1),
      light: avgCol(l.map(p => p.stones.claras.col).filter(c => c && c.length)), dark: avgCol(l.map(p => p.stones.oscuras.col).filter(c => c && c.length)) }; };
    const fine = U.filter(p => p.stones.claras.dens >= 80 && p.stones.claras.d90 < 0.03);
    if (fine.length) M.push({ id: 'AB_02', name: 'Ripio fino', from: ids(fine), pal: this.palette(fine), st: st(fine), rough: 0.88, note: 'Piedritas de 1 a 3 cm medidas en las fotos (tamaño estimado por el ancho del camino).' });
    const trk = U.filter(p => p.feats.includes('huellas'));
    if (trk.length) M.push({ id: 'AB_01', name: 'Tierra compactada (huellas)', from: ids(trk), pal: this.palette(trk, (c, L0) => lumOf(c) <= L0 * 1.02), st: st(trk, 0.22), rough: 0.8, note: 'Tonos de la franja que pisan las ruedas: más lisa y algo más oscura.' });
    const loose = U.filter(p => p.stones.claras.dens >= 300);
    if (loose.length) M.push({ id: 'AB_03', name: 'Grava suelta gris', from: ids(loose), pal: this.palette(loose), st: st(loose, 1.1), rough: 0.92, note: 'Grava densa y gris de los tramos de bosque con sombra.' });
    const med_ = U.filter(p => p.feats.includes('piedra suelta mediana'));
    if (med_.length) M.push({ id: 'AB_04', name: 'Tierra clara con piedra suelta', from: ids(med_), pal: this.palette(med_), st: st(med_, 1, true), rough: 0.9, note: 'Tierra beige con piedras sueltas de 3 a 7 cm (estimado).' });
    const wet = U.filter(p => p.feats.includes('sectores húmedos') && p.wet_col);
    if (wet.length && this.palette(wet, (c, L0) => lumOf(c) < L0 * 0.95, 0.45)) { const wc = avgCol(wet.map(p => p.wet_col)), sh = wet.map(p => p.sheen_col).filter(Boolean);
      this.wetInfo = { mud: wc.map(v => v * 0.86), sheen: sh.length ? avgCol(sh).map(v => v * 0.86) : null, ruts: wet.some(p => p.feats.includes('huellones (surcos de barro)')), from: ids(wet) };
      M.push({ id: 'AB_05', name: 'Tierra húmeda / barro', from: ids(wet), pal: this.palette(wet, (c, L0) => lumOf(c) < L0 * 1.05, 0.45).map(([c, w]) => [c.map((v, i) => Math.round(v * 0.6 + wc[i] * 0.86 * 0.4)), w]), st: st(wet, 0.3), rough: 0.45, note: 'Barro y tierra mojada medidos en las fotos (huellas oscuras, brillo de agua).' }); } else this.wetInfo = null;
    const edge = U.filter(p => p.edge_ratio > 1.12);
    if (edge.length) M.push({ id: 'AB_06', name: 'Borde con grava acumulada', from: ids(edge), pal: this.palette(edge, (c, L0) => lumOf(c) >= L0 * 0.9), st: st(edge, Math.min(1.8, this.med(edge, p => p.edge_ratio))), rough: 0.93, note: 'Cordón de grava que tiran las ruedas a los costados (más textura en los bordes que en el centro).' });
    const vg = U.filter(p => p.verge && (p.verge.green > 0.15 || p.verge.dry > 0.15));
    this.verge = vg.length ? { from: ids(vg), green: avgCol(vg.map(p => p.verge.green_col).filter(c => c && c[1] > c[2] + 8)), dry: avgCol(vg.map(p => p.verge.dry_col).filter(Boolean)), share: this.med(vg, p => p.verge.green / (p.verge.green + p.verge.dry + 1e-6)) } : null;
    if (this.verge) M.push({ id: 'AB_07', name: 'Banquina: tierra y pasto', from: this.verge.from, pal: [[this.verge.dry || [130, 120, 95], 1 - (this.verge.share ?? 0.5)], [this.verge.green || [96, 108, 64], this.verge.share ?? 0.5]].sort((a, b) => lumOf(a[0]) - lumOf(b[0])), st: { dens: 8, d0: 0.01, d1: 0.03, light: null, dark: null }, rough: 0.95, verge: true, note: 'Colores medidos al costado del camino en las fotos.' });
    const P = this.st.p;
    M.forEach((m, i) => { m.scale = 5; const r = abSynth(m, P, 1000 + i * 77); m.tex = 'ab_' + m.id.slice(3); TEX[m.tex] = r.c; TEX[m.tex + '_lo'] = r.lo; m.height = r.h; NMAP[m.tex] = normalFromCanvas(r.h, 3.2); m.texLo = m.tex + '_lo'; });
    this.mats = M.filter(m => !m.verge); this.all = M; this.dirty = false;
    if (this.verge && TEX.grass) { const g0 = TEX.grass, c = this.verge.dry && this.verge.green ? mixCol(this.verge.dry, this.verge.green, this.verge.share ?? 0.5) : (this.verge.dry || this.verge.green); TEX.grass = tint(g0, `rgb(${c.join(',')})`, 0.3); TEX.verge = makeVergeTex(); TEX.grass = g0; }
    return M;
  },
  active(B, res) {
    const mode = ($('#photoMat') && $('#photoMat').value) || 'auto';
    const C = res.C[res.C.length >> 1], [la, lo] = B.P.inv(C[0], C[1]), near = Math.hypot((la - this.CENTER[0]) * 111320, (lo - this.CENTER[1]) * 111320 * Math.cos(la * D2R)) < this.RADIUS;
    if (near !== this.nearAB) { this.nearAB = near; this.dirty = true; }
    if (mode === 'off' || !this.REF) return false;
    return true; // Lucas 10/12: los materiales de fotos se usan en cualquier lugar ('auto' = 'on'); las zonas húmedas medidas siguen siendo de Aguas Blancas (wetZones)
  },
  // reparto a lo largo del recorrido (cada 20 m) según el satélite: más claro → ripio y tierra clara;
  // bosque cerrado → grava gris; más oscuro → tierra compactada o húmeda. Cambios suaves (~400 m).
  distribute(total) {
    const M = this.mats, n = Math.ceil(total / 20) + 1, idx = Object.fromEntries(M.map((m, i) => [m.id, i])), A = this.mix = [];
    const SA = S.autoSurf && S.autoSurf.at, Q = Array.from({ length: n }, (_, k) => SA ? SA(k * 20) : null);
    // posición de cada punto entre todos los del tramo (0 = el más oscuro / menos bosque, 1 = el más claro / más bosque)
    const rank = f => { const v = Q.map((q, k) => [q ? f(q) : null, k]).filter(x => x[0] != null).sort((p, q) => p[0] - q[0]), r = new Float32Array(n).fill(0.5); v.forEach(([, k], i) => r[k] = v.length > 1 ? i / (v.length - 1) : 0.5); return r; };
    const LR = rank(q => q.lum), FR = rank(q => q.forest);
    for (let k = 0; k < n; k++) {
      const q = Q[k], w = new Float32Array(M.length), lr = SA ? LR[k] : 0.5 + 0.4 * Math.sin(k * 20 / 650), fr = SA ? FR[k] : 0.5 + 0.4 * Math.sin(k * 20 / 900 + 1.3), cl = q ? q.clay : 0.4;
      for (const m of M) { let v;
        switch (m.id) {
          case 'AB_02': v = 1.0 * (0.5 + lr); break;                                   // ripio fino: donde el camino se ve más claro
          case 'AB_01': v = 0.9 * (0.5 + (1 - lr)) * (0.7 + cl); break;                // tierra compactada: más oscuro y arcilloso
          case 'AB_03': v = 1.1 * fr ** 1.5 * (0.6 + (1 - lr) * 0.6); break;           // grava gris: bosque cerrado y sombra
          case 'AB_04': v = 1.1 * (1 - fr) ** 1.5 * (0.4 + lr); break;                 // tierra clara con piedra: abierto y claro
          case 'AB_05': v = 0.9 * (1 - lr) ** 2 * fr; break;                           // húmeda: oscuro dentro del bosque
          default: v = 0;
        }
        // variación propia y lenta (para no repetir lo mismo en 15 km), reproducible
        v *= 0.8 + 0.3 * hashU(Math.floor(k / 25), idx[m.id], 41) + 0.15 * hashU(Math.floor(k / 9), idx[m.id], 43);
        w[idx[m.id]] = v ** 2.2; }
      A.push(w);
    }
    // suavizado ±200 m
    const R = 10, sm = A.map((_, k) => { const o = new Float32Array(M.length); let ws = 0; for (let j = -R; j <= R; j++) { const q = A[Math.max(0, Math.min(n - 1, k + j))], g = Math.exp(-(j * j) / (2 * (R / 2) ** 2)); ws += g; for (let i = 0; i < M.length; i++) o[i] += q[i] * g; } for (let i = 0; i < M.length; i++) o[i] /= ws; return o; });
    // correcciones a mano por kilómetro (con 30 m de transición)
    for (const ov of this.st.ov) { const i = idx[ov.mat]; if (i == null) continue; for (let k = 0; k < n; k++) { const d = k * 20, t = Math.max(0, Math.min(1, Math.min(d - ov.a * 1000, ov.b * 1000 - d) / 30 + 0.5)); if (t > 0) { const o = sm[k]; for (let j = 0; j < M.length; j++) o[j] *= 1 - t; o[i] += t * 2; } } }
    if (idx.AB_05 != null && this.zones) for (const z of this.zones) for (let k = Math.max(0, Math.floor((z.a - 40) / 20)); k <= Math.min(n - 1, Math.ceil((z.b + 40) / 20)); k++) { const d = k * 20, t = Math.max(0, Math.min(1, Math.min(d - z.a + 40, z.b + 40 - d) / 40)); sm[k][idx.AB_05] += t * 3; }
    sm.forEach(o => { let s = 0; for (const v of o) s += v; for (let i = 0; i < o.length; i++) o[i] /= s || 1; });
    this.mix = sm;
    // resumen por sector de 500 m
    this.sectors = []; for (let a = 0; a < total; a += 500) { const acc = new Float32Array(M.length); let c = 0; for (let d = a; d < Math.min(total, a + 500); d += 20) { const o = sm[Math.min(n - 1, Math.round(d / 20))]; for (let i = 0; i < M.length; i++) acc[i] += o[i]; c++; }
      const top = [...acc].map((v, i) => [M[i].id, v / c]).sort((p, q) => q[1] - p[1]); this.sectors.push({ a, b: Math.min(total, a + 500), top }); }
    this.total = total;
  },
  // huellones: tramos de barro con dos surcos marcados (geometría real: la suspensión los siente) y piso resbaladizo (MUD).
  // Van donde el satélite muestra el camino más oscuro dentro del bosque cerrado, y donde se asigne a mano AB_05.
  hasRuts() { return !!(this.wetInfo && this.wetInfo.ruts) && (this.st.huellon || 'auto') !== 'off'; },
  wetZones(B, pts, total) {
    this.zones = [];
    const mode = this.st.huellon || 'auto', mid = pts[pts.length >> 1], [la, lo] = B.P.inv(mid[0], mid[1]);
    const near = Math.hypot((la - this.CENTER[0]) * 111320, (lo - this.CENTER[1]) * 111320 * Math.cos(la * D2R)) < this.RADIUS, matMode = ($('#photoMat') && $('#photoMat').value) || 'auto';
    if (near !== this.nearAB) { this.nearAB = near; this.dirty = true; }
    if (mode === 'off' || matMode === 'off' || (matMode === 'auto' && !near && !this.userPhotos().length)) return this.zones;
    if (this.dirty || !this.all) this.build();
    if (!this.hasRuts()) return this.zones;
    for (const v of this.st.ov) if (v.mat === 'AB_05') this.zones.push({ a: v.a * 1000, b: v.b * 1000, hand: true });
    const SA = S.autoSurf && S.autoSurf.at;
    if (SA && mode === 'auto') {
      const n = Math.ceil(total / 20) + 1, Q = Array.from({ length: n }, (_, k) => SA(k * 20)), lv = Q.map(q => q && q.lum).filter(v => v != null);
      if (!lv.length || Math.max(...lv) - Math.min(...lv) < 8) return this.zones; // sin datos del satélite no se inventan zonas húmedas
      const rank = f => { const v = Q.map((q, k) => [q ? f(q) : null, k]).filter(x => x[0] != null).sort((p, q) => p[0] - q[0]), r = new Float32Array(n).fill(0.5); v.forEach(([, k], i) => r[k] = v.length > 1 ? i / (v.length - 1) : 0.5); return r; };
      const LR = rank(q => q.lum), FR = rank(q => q.forest), raw = Array.from({ length: n }, (_, k) => (1 - LR[k]) ** 1.5 * FR[k]);
      const sc = raw.map((_, k) => { let a = 0, c = 0; for (let j = -5; j <= 5; j++) { const q = raw[k + j]; if (q != null) { a += q; c++; } } return a / c; });
      const th = [...sc].sort((p, q) => p - q)[Math.floor(n * 0.85)];
      let a0 = null; for (let k = 0; k <= n; k++) { const on = k < n && sc[k] >= th && FR[k] > 0.45; if (on && a0 == null) a0 = k; if (!on && a0 != null) { this.zones.push({ a: a0 * 20, b: (k - 1) * 20 }); a0 = null; } }
      this.zones.sort((p, q) => p.a - q.a);
      const mg = []; for (const z of this.zones) { const l = mg[mg.length - 1]; if (l && z.a - l.b < 60) l.b = Math.max(l.b, z.b); else mg.push({ ...z }); }
      this.zones = mg.filter(z => z.hand || z.b - z.a >= 100);
    }
    return this.zones;
  },
  rutZoneAt(d) { if (!this.zones) return null; for (const z of this.zones) if (d >= z.a - 15 && d <= z.b + 15) return z; return null; },
  // forma de los huellones en d: profundidad (m) y distancia de cada surco al centro (m). Se aplanan en 25 m al entrar y salir.
  rutAt(d) {
    const z = this.rutZoneAt(d); if (!z) return null;
    const ramp = Math.max(0, Math.min(1, Math.min(d - z.a + 15, z.b + 15 - d) / 25)); if (ramp <= 0) return null;
    const vn1 = x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return hashU(i, 3, 61) * (1 - s) + hashU(i + 1, 3, 61) * s; };
    return { D: (this.st.p.rutDepth ?? 0.1) * ramp * (0.7 + 0.55 * vn1(d / 18)), tw: 0.78 + 0.12 * Math.sin(d / 37 + 1) + 0.04 * Math.sin(d / 11) };
  },
  // los dos materiales principales en d y la proporción del segundo
  at(d) { const n = this.mix.length, f = Math.max(0, Math.min(n - 1.001, d / 20)), k = Math.floor(f), u = f - k, a = this.mix[k], b = this.mix[k + 1];
    let i1 = 0, i2 = -1, v1 = -1, v2 = -1; for (let i = 0; i < a.length; i++) { const v = a[i] * (1 - u) + b[i] * u; if (v > v1) { i2 = i1; v2 = v1; i1 = i; v1 = v; } else if (v > v2) { i2 = i; v2 = v; } }
    return { a: i1, b: i2, pb: i2 < 0 ? 0 : v2 / (v1 + v2) }; },
  prepare(B, res) {
    this.on = this.active(B, res); if (!this.on) return false;
    if (this.dirty || !this.mats.length) this.build();
    this.distribute(res.total); return true;
  },
};
function lumOf(c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; }
function avgCol(l) { return l.length ? [0, 1, 2].map(i => Math.round(l.reduce((a, c) => a + c[i], 0) / l.length)) : null; }
function mixCol(a, b, t) { return [0, 1, 2].map(i => Math.round(a[i] * (1 - t) + b[i] * t)); }
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function noiseFieldS(N, cells, rng) { const g = new Float32Array(cells * cells).map(() => rng() * 2 - 1);
  return (x, y) => { const bx = x / N * cells, by = y / N * cells, i0 = Math.floor(bx), j0 = Math.floor(by), fx = bx - i0, fy = by - j0, G = (i, j) => g[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)], sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return G(i0, j0) * (1 - sx) * (1 - sy) + G(i0 + 1, j0) * sx * (1 - sy) + G(i0, j0 + 1) * (1 - sx) * sy + G(i0 + 1, j0 + 1) * sx * sy; }; }
// genera un material de 5 m × 5 m que se repite sin cortes: base con la paleta medida + piedras con volumen (luz, sombra y
// oclusión) + mapa de relieve. Determinista: el mismo material sale igual cada vez (no hace falta guardarlo).
function abSynth(m, P, seed) {
  const N = 512, S = m.scale * (P.scale || 1), ppm = N / S, rng = rngOf(seed), c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), img = x.createImageData(N, N), o = img.data, H = new Float32Array(N * N);
  const n1 = noiseFieldS(N, 3, rng), n2 = noiseFieldS(N, 11, rng), n3 = noiseFieldS(N, 40, rng), n4 = noiseFieldS(N, 120, rng);
  const pal = m.pal, cum = []; let acc = 0; for (const [, w] of pal) { acc += w; cum.push(acc); } cum.forEach((v, i) => cum[i] = v / acc);
  const colAt = t => { let i = 0; while (i < cum.length - 1 && cum[i] < t) i++; const c0 = pal[Math.max(0, i - 1)][0], c1 = pal[i][0], lo = i ? cum[i - 1] : 0, u = Math.max(0, Math.min(1, (t - lo) / Math.max(1e-6, cum[i] - lo)));
    const s = u * u * (3 - 2 * u); return [c0[0] + (c1[0] - c0[0]) * s, c0[1] + (c1[1] - c0[1]) * s, c0[2] + (c1[2] - c0[2]) * s]; };
  const br = 1 + (P.tone || 0) / 100, wm = P.warm || 0;
  for (let y = 0; y < N; y++) for (let x2 = 0; x2 < N; x2++) {
    const k = y * N + x2, f = n1(x2, y) * 0.16 + n2(x2, y) * 0.12 + n3(x2, y) * 0.22 + n4(x2, y) * 0.34 + (rng() - 0.5) * 0.5, t = Math.max(0, Math.min(1, 0.5 + f * 1.1)), cc = colAt(t); // la variación es de grano (piedrita a piedrita), no manchones
    H[k] = 0.5 + n2(x2, y) * 0.12 + n3(x2, y) * 0.08 + n4(x2, y) * 0.05;
    o[k * 4] = (cc[0] + wm) * br; o[k * 4 + 1] = cc[1] * br; o[k * 4 + 2] = (cc[2] - wm) * br; o[k * 4 + 3] = 255;
  }
  // piedras: tamaño entre d0 y d1 (más chicas que grandes), color de las piedras claras u oscuras medidas
  const st = m.st, cnt = Math.min(20000, Math.round(st.dens * 1.6 * (P.stones ?? 1) * S * S)), /* más agregado suelto que en las fotos: el camino cambia con el uso */ L = [-0.5, -0.62, 0.6];
  const light = st.light || pal[pal.length - 1][0], dark = st.dark || pal[0][0];
  for (let i = 0; i < cnt; i++) {
    const d = st.d0 * Math.pow(st.d1 / st.d0, Math.pow(rng(), 1.8)), rx = Math.max(0.85, d / 2 * ppm * (0.8 + rng() * 0.5)), ry = rx * (0.55 + rng() * 0.45), th = rng() * Math.PI, ct = Math.cos(th), sn = Math.sin(th);
    const cx = rng() * N, cy = rng() * N, isL = rng() < 0.68, base = mixCol(isL ? light : dark, pal[Math.floor(rng() * pal.length)][0], 0.25 + rng() * 0.25).map(v => v * (0.9 + rng() * 0.2));
    const R = Math.ceil(Math.max(rx, ry) * 1.6) + 1, hgt = Math.min(1, d / 0.05) * 0.45;
    for (let yy = -R; yy <= R; yy++) for (let xx = -R; xx <= R; xx++) {
      const u = (xx * ct + yy * sn) / rx, v = (-xx * sn + yy * ct) / ry, q = u * u + v * v, px = ((Math.floor(cx + xx) % N) + N) % N, py = ((Math.floor(cy + yy) % N) + N) % N, k = py * N + px;
      if (q <= 1) { const z = Math.sqrt(1 - q), nl = Math.hypot(u * 0.8, v * 0.8, z) || 1, sh = 0.5 + 0.68 * Math.max(0, (u * 0.8 * L[0] + v * 0.8 * L[1] + z * L[2]) / nl);
        o[k * 4] = (base[0] + wm) * sh * br; o[k * 4 + 1] = base[1] * sh * br; o[k * 4 + 2] = (base[2] - wm) * sh * br; H[k] = Math.max(H[k], 0.5 + hgt * z); }
      else if (q <= 2.2 && rx > 0.9) { const a = 1 - 0.2 * (1 - (q - 1) / 1.2) * (u * 0.3 + v * 0.5 + 0.8 > 0 ? 1 : 0.5); o[k * 4] *= a; o[k * 4 + 1] *= a; o[k * 4 + 2] *= a; } // sombra de contacto (oclusión)
    }
  }
  x.putImageData(img, 0, 0);
  const hc = document.createElement('canvas'); hc.width = hc.height = N; const hx = hc.getContext('2d'), hi = hx.createImageData(N, N);
  for (let k = 0; k < N * N; k++) { const v = Math.max(0, Math.min(255, H[k] * 255)); hi.data[k * 4] = hi.data[k * 4 + 1] = hi.data[k * 4 + 2] = v; hi.data[k * 4 + 3] = 255; } hx.putImageData(hi, 0, 0);
  const lo = document.createElement('canvas'); lo.width = lo.height = 256; const lx = lo.getContext('2d'); lx.imageSmoothingQuality = 'high'; lx.drawImage(c, 0, 0, 256, 256);
  return { c, h: hc, lo };
}
function renderPhotoMatPanel() {
  const el = $('#abPanel'); if (!el || !PHOTOMAT.REF) return; const R = PHOTOMAT.REF, P = PHOTOMAT.st.p;
  if (PHOTOMAT.dirty || !PHOTOMAT.all) PHOTOMAT.build();
  const sw = c => `<span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:rgb(${c.join(',')});vertical-align:middle"></span>`;
  const loc = id => REFS.list.find(r => r.a && r.a.hash && PHOTOMAT.REF.photos.find(p => p.id === id) && [...r.a.hash].filter((b, i) => b !== PHOTOMAT.REF.photos.find(p => p.id === id).hash[i]).length <= 10);
  const usedBy = id => PHOTOMAT.all.filter(m => m.from.includes(id)).map(m => m.id).join(', ');
  const kmOf = mid => { const s = PHOTOMAT.sectors.filter(q => q.top[0][0] === mid); return s.length ? s.map(q => (q.a / 1000).toFixed(1) + '–' + (q.b / 1000).toFixed(1)).join(', ') : (PHOTOMAT.sectors.length ? 'solo mezclado con otros' : 'se ve al generar'); };
  el.innerHTML = `<div style="margin:4px 0"><b>${R.name}</b>: ${R.photos.length} fotos analizadas (${R.photos.filter(p => p.status === 'confirmada').length} confirmadas del camino, ${R.photos.filter(p => p.status !== 'confirmada').length} sin ubicación confirmada) · ${R.excluded.length} descartadas por ser de otro lugar. Estado: ${PHOTOMAT.on ? 'aplicado al último tramo' : 'se aplica al generar un tramo de Aguas Blancas'}.</div>
  <details><summary>Fotos de referencia</summary>${R.photos.map(p => `<div style="margin:6px 0;font-size:12px;border-left:3px solid ${p.status === 'confirmada' ? '#22c55e' : '#eab308'};padding-left:6px">
    <div><b>${p.file}</b> · ${p.w}×${p.h} ${p.orient} · ${p.src}</div><div class="mut">${p.desc}. GPS: no tiene · sector: sin km (referencia general del camino) · confianza: ${p.status === 'confirmada' ? 'alta (entregada para este tramo)' : 'baja (no se sabe si es de Aguas Blancas)'} · calidad ${p.quality}</div>
    <div>${p.pal.map(q => sw(q[0])).join(' ')} · detectado: ${p.feats.join(', ')} · piedras claras ~${p.stones.claras.dens}/m², hasta ${Math.round(p.stones.claras.d90 * 100)} cm (estimado)</div>
    <div>${usedBy(p.id) ? 'Usada en ' + usedBy(p.id) : 'No se usa'} · <label><input type="checkbox" data-abuse="${p.id}" ${PHOTOMAT.used(p) ? 'checked' : ''}> ${p.status === 'confirmada' ? 'usar' : 'es de Aguas Blancas (usar)'}</label> ${loc(p.id) ? `<button class="b" data-abview="${p.id}">Ver foto</button>` : ''}</div></div>`).join('')}
    <div class="mut">Descartadas: ${R.excluded.map(e => `${e.id} (${e.why})`).join(' · ')}</div></details>
  <div style="margin:6px 0"><b>Materiales generados</b> (5 m × 5 m, se repiten sin cortes)</div>
  ${PHOTOMAT.all.map(m => `<div style="display:flex;gap:8px;align-items:center;margin:4px 0;font-size:12px"><canvas data-absw="${m.tex}" width="72" height="72" style="border-radius:4px;flex:none"></canvas>
    <div><b>${m.id} – ${m.name}</b><div class="mut">De: ${m.from.join(', ')} · ${m.note}</div><div class="mut">${m.verge ? 'Se aplica a las banquinas' : 'Kilómetros donde predomina: ' + kmOf(m.id)}</div>${m.verge ? '' : `<button class="b" data-abcmp="${m.id}">Comparar</button>`}</div></div>`).join('')}
  <div style="margin:8px 0"><b>Ajustes</b> (sin tocar trazado, geometría ni alturas)</div>
  ${[['stones', 'Cantidad de piedras', 0, 2, 0.1], ['tone', 'Brillo (%)', -25, 25, 1], ['warm', 'Tono cálido / frío', -15, 15, 1], ['scale', 'Escala de la textura', 0.6, 1.6, 0.05], ['ruts', 'Intensidad de huellas', 0, 2, 0.1], ['rutDepth', 'Profundidad de huellones (m, geometría)', 0, 0.2, 0.01]].map(([k, n, a, b, s]) => `<label style="display:flex;gap:6px;align-items:center;font-size:12px">${n}<input type="range" min="${a}" max="${b}" step="${s}" value="${P[k]}" data-abp="${k}" style="flex:1"><span data-abv="${k}">${P[k]}</span></label>`).join('')}
  <div style="margin:8px 0;font-size:12px">Asignar a mano: km <input id="abA" type="number" step="0.1" min="0" style="width:56px"> a <input id="abB" type="number" step="0.1" min="0" style="width:56px"> <select id="abM">${PHOTOMAT.mats.map(m => `<option value="${m.id}">${m.id} ${m.name}</option>`).join('')}</select> <button class="b" id="abAdd">Asignar</button>
    ${PHOTOMAT.st.ov.map((v, i) => `<div>km ${v.a}–${v.b}: ${v.mat} <button class="b" data-abdel="${i}">quitar</button></div>`).join('')}</div>
  <div style="margin:6px 0;font-size:12px">Huellones (barro con surcos que se sienten en la suspensión): <select id="huellon"><option value="auto">Automático (zonas húmedas)</option><option value="off">No</option></select> ${PHOTOMAT.zones && PHOTOMAT.zones.length ? PHOTOMAT.zones.map(z => `km ${(z.a / 1000).toFixed(2)}–${(z.b / 1000).toFixed(2)}`).join(', ') : PHOTOMAT.wetInfo && PHOTOMAT.wetInfo.ruts ? 'se ubican al generar' : 'sin fotos de piso húmedo'}. Para agregar uno a mano asigná AB_05 a esos km. Cambiar la profundidad o los tramos requiere volver a generar (es geometría).</div>
  <button class="b" id="abRegen" style="margin:4px 0">REGENERAR TEXTURAS DESDE FOTOGRAFÍAS REALES</button> <button class="b" id="abRegenSec">Regenerar solo esos km</button> <button class="b" id="abLib">Descargar materiales</button>
  ${PHOTOMAT.sectors.length ? `<details><summary>Reparto por sector</summary><div class="mut" style="font-size:12px">${PHOTOMAT.sectors.map(q => `km ${(q.a / 1000).toFixed(1)}–${(q.b / 1000).toFixed(1)}: ${q.top.slice(0, 3).map(([id, v]) => `${id} ${Math.round(v * 100)}%`).join(' · ')}`).join('<br>')}</div></details>` : ''}`;
  el.querySelectorAll('[data-absw]').forEach(cv => cv.getContext('2d').drawImage(TEX[cv.dataset.absw], 0, 0, 512, 512, 0, 0, 72, 72));
  el.querySelectorAll('[data-abuse]').forEach(b => b.onchange = () => { PHOTOMAT.st.use[b.dataset.abuse] = b.checked; PHOTOMAT.save(); renderPhotoMatPanel(); });
  el.querySelectorAll('[data-abp]').forEach(b => { b.oninput = () => { el.querySelector(`[data-abv="${b.dataset.abp}"]`).textContent = b.value; }; b.onchange = () => { PHOTOMAT.st.p[b.dataset.abp] = +b.value; PHOTOMAT.save(); renderPhotoMatPanel(); }; });
  el.querySelectorAll('[data-abdel]').forEach(b => b.onclick = () => { PHOTOMAT.st.ov.splice(+b.dataset.abdel, 1); PHOTOMAT.save(); renderPhotoMatPanel(); });
  { const hs = $('#huellon'); hs.value = PHOTOMAT.st.huellon || 'auto'; hs.onchange = () => { PHOTOMAT.st.huellon = hs.value; PHOTOMAT.save(); log('Huellones: volvé a generar el tramo para aplicarlo (cambia la geometría).'); }; }
  $('#abAdd').onclick = () => { const a = +$('#abA').value, b = +$('#abB').value; if (!(b > a)) return log('Poné el km inicial y final.', 'err'); PHOTOMAT.st.ov.push({ a, b, mat: $('#abM').value }); PHOTOMAT.save(); renderPhotoMatPanel(); log(`km ${a}–${b} → ${$('#abM').value}. Tocá "Regenerar" para verlo.`); };
  $('#abRegen').onclick = () => regenRoadTextures();
  $('#abRegenSec').onclick = () => { const a = +$('#abA').value, b = +$('#abB').value; if (!(b > a)) return log('Poné el km inicial y final.', 'err'); regenRoadTextures([a * 1000, b * 1000]); };
  $('#abLib').onclick = async () => { const writer = new ZipStreamWriter(); await writer.init(null); await addPhotoMatFiles((name, data, opts) => writer.writeEntry(name, data, opts), 'materiales_aguas_blancas/'); const res = await writer.close(); const a = document.createElement('a'); a.href = URL.createObjectURL(res.blob); a.download = 'materiales_aguas_blancas.zip'; a.click(); };
  el.querySelectorAll('[data-abview]').forEach(b => b.onclick = () => showAbCompare(null, b.dataset.abview));
  el.querySelectorAll('[data-abcmp]').forEach(b => b.onclick = () => showAbCompare(b.dataset.abcmp));
}
// comparación: foto real (si está cargada en este navegador) · material generado · vista 3D del sector donde predomina
function showAbCompare(mid, pid) {
  const m = mid && PHOTOMAT.all.find(q => q.id === mid), photos = m ? m.from : [pid], R = S.result;
  const local = []; // no se muestran fotos: solo el material interno
  if (m && R && R.res && PHOTOMAT.sectors.length) { const s = PHOTOMAT.sectors.find(q => q.top[0][0] === mid) || PHOTOMAT.sectors.slice().sort((p, q) => (q.top.find(t => t[0] === mid) || [0, 0])[1] - (p.top.find(t => t[0] === mid) || [0, 0])[1])[0];
    const k = $('#navKm'); if (k && s) { k.value = Math.round((s.a + s.b) / 2 / R.res.total * 1000); k.dispatchEvent(new Event('input', { bubbles: true })); } }
  let cmp = $('#cmpPhoto'); if (!cmp) { cmp = document.createElement('div'); cmp.id = 'cmpPhoto'; cmp.style.cssText = 'position:absolute;left:10px;top:60px;z-index:6;width:min(46%,560px);background:#0b1220e6;padding:6px;border-radius:8px;color:#e8eef7;font:12px system-ui'; ($('#viewer3d') || document.body).appendChild(cmp); }
  const sw = m ? TEX[m.tex].toDataURL('image/jpeg', 0.85) : null;
  cmp.innerHTML = `<div style="display:flex;gap:6px">${local.length ? `<img src="${URL.createObjectURL(local[0].blob)}" style="width:50%;object-fit:cover;border-radius:4px">` : `<div style="width:50%;padding:6px" class="mut">Las fotos originales no están en este navegador (no se publican en la página). Para verlas acá, cargalas una vez en "Agregar fotos para comparar": se reconocen solas.<br>${photos.map(id => { const p = PHOTOMAT.REF.photos.find(q => q.id === id); return `${p.file}: ${p.pal.map(q => `<span style="display:inline-block;width:12px;height:12px;background:rgb(${q[0].join(',')})"></span>`).join('')}`; }).join('<br>')}</div>`}
    ${sw ? `<img src="${sw}" style="width:50%;border-radius:4px">` : ''}</div><div style="display:flex;justify-content:space-between;margin-top:4px"><span>${m ? `Foto real · ${m.id} generado (5 m) · el 3D va al sector donde predomina` : 'Foto real (referencia general, sin km)'}</span><button class="b" id="cmpClose">Cerrar</button></div>`;
  $('#cmpClose').onclick = () => cmp.remove();
}
async function addPhotoMatFiles(target, prefix) {
  if (PHOTOMAT.dirty || !PHOTOMAT.all) PHOTOMAT.build();
  const base = (prefix || 'materiales_aguas_blancas/').replace(/\/?$/, '/');
  const put = typeof target === 'function' ? target : async (name, data, opts) => {
    if (target && target.folder) { const f = target.folder(base.replace(/\/$/, '')); return f.file(name.replace(base, ''), data); }
    if (target && target.file) return target.file(name, data);
  };
  const rows = [];
  for (const m of PHOTOMAT.all) {
    await put(base + m.id + '_albedo.png', await canvasBlob(TEX[m.tex]), { compression: 'STORE' });
    await put(base + m.id + '_normal.png', await canvasBlob(NMAP[m.tex]), { compression: 'STORE' });
    await put(base + m.id + '_altura.png', await canvasBlob(m.height), { compression: 'STORE' });
    rows.push(`${m.id} – ${m.name}\n  Fotos de referencia: ${m.from.join(', ')}\n  Escala: 512 px = ${m.scale * (PHOTOMAT.st.p.scale || 1)} m (se repite sin cortes)\n  Rugosidad aproximada: ${m.rough}\n  Piedras: ~${Math.round(m.st.dens * (PHOTOMAT.st.p.stones ?? 1))}/m², de ${Math.round(m.st.d0 * 1000)} a ${Math.round(m.st.d1 * 1000)} mm (estimado visual)\n  ${m.note}\n`);
  }
  await put(base + 'materiales.txt', `${PHOTOMAT.REF.name}\nMateriales generados a partir de medidas de fotos reales (colores, piedras, huellas, humedad, bordes).\nLas fotos no se incluyen. Alturas de piedras y huellas: estimación visual, no medida.\n\nAssetto Corsa: el .kn5 ya trae el camino con color + mapa normal (shader ksPerPixelNM). Con CSP se puede sumar la rugosidad.\nRichard Burns Rally (BTB): usa solo el color (albedo); el relieve ya va pintado en el color (luces y sombras de las piedras).\nLos mapas normal y de altura son para AC, Blender u otros motores: RBR no los usa.\n\n` + rows.join('\n'), { compression: 'DEFLATE' });
  if (PHOTOMAT.sectors.length) await put(base + 'zonas_materiales.csv', 'desde_m,hasta_m,material_1,porcentaje_1,material_2,porcentaje_2\n' + PHOTOMAT.sectors.map(q => `${q.a.toFixed(0)},${q.b.toFixed(0)},${q.top[0][0]},${Math.round(q.top[0][1] * 100)},${(q.top[1] || ['', 0])[0]},${Math.round((q.top[1] || ['', 0])[1] * 100)}`).join('\n'), { compression: 'DEFLATE' });
}
// vuelve a pintar las texturas del camino (todas o las de un rango de metros) sin tocar la geometría
async function regenRoadTextures(range) {
  const C = S.stripCtx, R = S.result; if (!C || !R) return log('Primero generá el tramo.', 'err');
  const gh = () => { let h = 0; for (const m of R.meshes) for (const v of m.v) h = (h * 31 + Math.round(v[0] * 100) + Math.round(v[1] * 100) * 7 + Math.round(v[2] * 100) * 13) | 0; return h; };
  const h0 = gh(), t0 = performance.now(); log('Regenerando texturas del camino desde las fotos reales…'); await tick();
  PHOTOMAT.dirty = true; if (!PHOTOMAT.prepare(C.B, C.res)) { log('Los materiales de fotos reales están apagados para este tramo.', 'err'); return; }
  let n = 0;
  for (let k = 0; k < C.strips.length; k++) { const s = C.strips[k]; if (range && (s.d0 + STRIP_LEN < range[0] || s.d0 > range[1])) continue;
    C.paint(k, TEX[s.name]); delete NMAP[s.name]; n++;
    const mat = PV.mats && PV.mats[s.name]; if (mat && mat.map) { mat.map.needsUpdate = true; if (mat.normalMap) { mat.normalMap.image = normalOf(s.name); mat.normalMap.needsUpdate = true; } }
    if (n % 20 === 0) await tick(); }
  if (PV.mats) for (const m of PHOTOMAT.all) { const pm = PV.mats.verge; if (pm && pm.map && m.verge) { pm.map.image = TEX.verge; pm.map.needsUpdate = true; } }
  const same = gh() === h0;
  log(`Texturas regeneradas: ${n} tramo(s) de ${STRIP_LEN} m en ${((performance.now() - t0) / 1000).toFixed(1)} s. Geometría, trazado y alturas: ${same ? 'sin cambios ✓' : 'CAMBIARON (revisar)'}.`, same ? 'ok' : 'err');
  renderPhotoMatPanel();
  return { n, same };
}

// V6: el camino NO se hornea. `rs_*` es sólo color macro de baja frecuencia;
// el grano y las piedras los ponen 4 capas fotográficas tileadas compartidas
// (512×4096, 8 celdas) con mult=10 → ~1 m por celda. La máscara RGBA por tramo
// decide la mezcla. Esto iguala el piso de RBR 7006 y deja al shader AC hacer el detalle.
const STRIP_LEN = 80, STRIP_W = 128, STRIP_H = 1024, MASK_W = 128, MASK_H = 512;
const ROAD_TILE_MULT = 10, ROAD_TILE_FLOOR = 12, ROAD_MACRO_GAIN = 0.88;
// V6 fix: el detalle tiene que ser un atlas de 8 celdas (512×4096) para que
// mult=10 sobre una tira de 80 m dé celdas de ~1 m. Una sola celda de 512×512
// repetida 10 veces daba celdas de 8 m: de ahí las manchas poligonales grandes.
// Se centra en gris medio (como el detalle aprobado de v5) para que magicMult
// no cambie el color base.
function tileAtlas(src, seed) {
  const S = 512, H = S * 8, cv = src && src.cv ? src.cv : src;
  const out = document.createElement('canvas'); out.width = S; out.height = H;
  const cx = out.getContext('2d'), base = roadSanitize(scaleCanvas(cv, S, S), ROAD_TILE_FLOOR);
  for (let k = 0; k < 8; k++) {
    const q = (k + seed) & 3, fl = ((k + seed) >> 2) & 1;
    cx.save(); cx.translate(0, k * S); cx.translate(S / 2, S / 2);
    if (q) cx.rotate(q * Math.PI / 2); if (fl) cx.scale(-1, 1);
    cx.translate(-S / 2, -S / 2); cx.drawImage(base, 0, 0); cx.restore();
  }
  const im = cx.getImageData(0, 0, S, H), d = im.data, sum = [0, 0, 0], n = S * H;
  for (let i = 0; i < d.length; i += 4) { sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; }
  const k = sum.map(v => 128 / Math.max(1, v / n));
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = 128 + (d[i + c] * k[c] - 128) * 1.25;
  cx.putImageData(im, 0, 0); return out;
}
function roadSanitize(cv, floor = ROAD_TILE_FLOOR) {
  const W = cv.width, H = cv.height, cx = cv.getContext('2d'), im = cx.getImageData(0, 0, W, H), d = im.data;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) if (d[i + c] < floor) d[i + c] = floor;
  const at = (x, y, c) => d[(y * W + x) * 4 + c];
  const PAD = 8, sx = Math.min(PAD, Math.max(1, (W >> 2) - 1)), sy = Math.min(PAD, Math.max(1, (H >> 2) - 1));
  for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) for (let k = 0; k < sx; k++) {
    d[(y * W + k) * 4 + c] = at(sx, y, c); d[(y * W + W - 1 - k) * 4 + c] = at(W - 1 - sx, y, c);
  }
  for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) for (let k = 0; k < sy; k++) {
    d[(k * W + x) * 4 + c] = at(x, sy, c); d[((H - 1 - k) * W + x) * 4 + c] = at(x, H - 1 - sy, c);
  }
  cx.putImageData(im, 0, 0); return cv;
}
function stripsRefresh(names) { if (!PV.mats) return; for (const nm of names) { delete NMAP[nm]; const mat = PV.mats[nm]; if (mat && mat.map) { mat.map.image = TEX[nm]; mat.map.needsUpdate = true; } } }
function repaintStrips(range) { const C = S.stripCtx; if (!C || !range) return 0; const names = [];
  C.strips.forEach((st, k) => { if (st.d0 + STRIP_LEN < range[0] || st.d0 > range[1]) return; C.paint(k, TEX[st.name]); names.push(st.name); });
  stripsRefresh(names); return names.length; }
function hashU(a, b, s) { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
const STRIP_OWN_MAT = new Set(['asphalt', 'wet', 'snow', 'ice', 'clay', 'mud']); // 10/12 proyecto de realismo: tierra y barro también con material propio // pisos que no son de tierra/ripio: no van en la tira de ripio
const onRoadStrip = m => !!(m.road && m.ds) && !STRIP_OWN_MAT.has(m.mat);
async function buildRoadStrips(B, res, o = {}, opt = {}) {
  // 10/12 auditoría de superficies: la tira continua se pinta SIEMPRE con la foto de ripio (no mira la superficie).
  // Asfalto, asfalto mojado, nieve y hielo quedaban pintados de ripio en el export: ahora conservan su propio material.
  const r = res, total = r.total, nSeg = Math.max(1, Math.ceil(total / STRIP_LEN)), roads = r.meshes.filter(onRoadStrip);
  if (!roads.length) return null;
  const matAt = new Array(Math.ceil(total / 2) + 2).fill(null);
  for (const m of roads) for (let i = 0; i < m.ds.length; i++) { const k = Math.round(m.ds[i][0] / 2); if (k >= 0 && k < matAt.length && !matAt[k]) matAt[k] = m.mat; }
  for (let k = 1; k < matAt.length; k++) if (!matAt[k]) matAt[k] = matAt[k - 1]; for (let k = matAt.length - 2; k >= 0; k--) if (!matAt[k]) matAt[k] = matAt[k + 1];
  const at = d => { const f = Math.max(0, Math.min(r.n - 1.001, d / (total / (r.n - 1)))); let i = Math.floor(f); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 2 && r.dist[i + 1] < d) i++; const t = Math.max(0, Math.min(1, (d - r.dist[i]) / ((r.dist[i + 1] - r.dist[i]) || 1)));
    return { x: r.C[i][0] + (r.C[i + 1][0] - r.C[i][0]) * t, y: r.C[i][1] + (r.C[i + 1][1] - r.C[i][1]) * t, nx: -r.T[i][1], ny: r.T[i][0], hw: (r.W[i] + (r.W[i + 1] - r.W[i]) * t) / 2 }; };
  const strips = [], RGL = RGLIB.prep();
  // v11: las huellas salen de RGMASK (la misma máscara que hunde la malla), no de que haya
  // texturas rg_* cargadas. En modo photo RGL es null y antes eso dejaba el canal A en 0.
  const HAS_TRACK = true;
  const fallback = (SURF.GRAVEL && SURF.GRAVEL.col) || [128, 128, 120];
  const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), a = hashU(i, j, s), b = hashU(i + 1, j, s), c = hashU(i, j + 1, s), e = hashU(i + 1, j + 1, s); return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy; };
  const paint = (k, cv) => {
    const d0 = k * STRIP_LEN, HW = strips[k].HW, MG = RGMASK.grid(d0, STRIP_LEN, HW, dd => at(Math.min(total, Math.max(0, dd))).hw, 0.1);
    const cx = cv.getContext('2d'), img = cx.createImageData(STRIP_W, STRIP_H), od = img.data;
    let east = 0, nEast = 0;
    for (let py = 0; py < STRIP_H; py++) {
      const v = 1 - (py + 0.5) / STRIP_H, d = Math.min(total, d0 + v * STRIP_LEN), P = at(d);
      const zRow = V10.at(d, 0, total), csRow = MG ? V10.centers((dd, ss) => MG(dd, ss).trk, d, RGMASK.at(d, 0, P.hw, true).tc) : null;
      for (let px = 0; px < STRIP_W; px++) {
        const s = ((px + 0.5) / STRIP_W * 2 - 1) * HW, q = (py * STRIP_W + px) * 4;
        let c = fallback;
        if (RGL) { const z = RGLIB.color(RGL, d, s, P.hw, MG(d, s), { z: zRow, centers: csRow, foot: 2 * HW / MASK_W }); c = z.c; east += z.e || 0; nEast++; }
        // variación lenta con semilla: sectores claros/oscuros cada 50–300 m + modulación v10 de 10–50 m
        const tono = (0.94 + 0.11 * (vn(d / 160 + 17, s / 9 + 3, 701) - 0.5) + 0.05 * (vn(d / 55, s / 6, 703) - 0.5)) * (0.98 + 0.04 * zRow.low + 0.02 * (zRow.tone - 1));
        const tr = RGL && RGL.T && Math.abs(s) < P.hw ? MG(d, s).trk * (+RGLIB.cfg.tracks || 0) : 0;
        const k2 = tono * (1 - 0.05 * tr) * ROAD_MACRO_GAIN;
        od[q] = Math.max(ROAD_TILE_FLOOR, c[0] * k2); od[q + 1] = Math.max(ROAD_TILE_FLOOR, c[1] * k2); od[q + 2] = Math.max(ROAD_TILE_FLOOR, c[2] * k2); od[q + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    { const soft = scaleCanvas(cv, 16, 128); cx.clearRect(0, 0, STRIP_W, STRIP_H); cx.drawImage(soft, 0, 0, STRIP_W, STRIP_H); } // nada de grano horneado
    roadSanitize(cv); cv.__east = nEast ? east / nEast : 0;
    const mk = document.createElement('canvas'); mk.width = MASK_W; mk.height = MASK_H;
    const mcx = mk.getContext('2d'), mi = mcx.createImageData(MASK_W, MASK_H), md = mi.data, mraw = new Uint8ClampedArray(MASK_W * MASK_H * 4);
    for (let my = 0; my < MASK_H; my++) {
      const d = Math.min(total, d0 + (1 - (my + 0.5) / MASK_H) * STRIP_LEN), P = at(d), c = r.ctxAt ? r.ctxAt(d) : null;
      const csRow = MG ? V10.centers((dd, ss) => MG(dd, ss).trk, d, RGMASK.at(d, 0, P.hw, true).tc) : null;
      for (let mx = 0; mx < MASK_W; mx++) {
        const s = ((mx + 0.5) / MASK_W * 2 - 1) * HW, uo = 0.5, fl = 1, ud = rgLateralU(s, P.hw, uo, fl), sm = (ud * 2 - 1) * P.hw, q = (my * MASK_W + mx) * 4;
        const zM = V10.at(d, s, total);
        let m = Math.abs(sm) < P.hw && c ? RELIEF.mat(d, sm, P.hw, c) : [0.15, 0.85, 0, 0];
        let m0 = Math.max(0, m[0]), m1 = Math.max(0, m[1]), m2 = Math.max(0, m[2]);
        let a = 0;
        if (HAS_TRACK && MG && Math.abs(s) < P.hw) {
          const trk = Math.max(0, Math.min(1, MG(d, s).trk * (+RGLIB.cfg.tracks || 0)));
          const soft = Math.pow(trk, 0.55); // test33 (Lucas: "surcos tenues y difusos de cerca"): 0,72 -> 0,55, bordes mas definidos (meseta 0,5-0,7 m y rampa corta)
          const ln = V10.lines(s, csRow, 2 * HW / MASK_W); // estrías finas (1–3 cm) integradas en el píxel de la máscara
          a = Math.max(0, Math.min(1, soft * (0.94 + 0.35 * ln * (0.6 + 0.4 * zM.low)))) * m0; // test28: 0,7 -> 0,35: huellas lisas, no rayadas
          a *= 0.94 + 0.12 * vn(d / 9, s * 3.1, 332); // test32: irregularidad a lo largo; test33: 0,86+0,28 -> 0,94+0,12 (Lucas: "mas continuos")
          m1 = Math.max(0, m1 * (1 - 0.75 * soft)); m2 = Math.max(0, m2 * (1 - 0.5 * soft)); // test33: sin piedras DENTRO del surco (antes 0,65/0,4)
        }
        m0 = Math.max(0, m0 - a);
        // pozos: el fondo va al detalle oscuro y el borde húmedo; AO real en la malla (misma RELIEF.at)
        if (c && Math.abs(sm) < P.hw) { const z = RELIEF.at(d, sm, P.hw, c); if (z < -0.005) { const h = Math.min(1, -z * 12); a = Math.max(a, h * 0.85); m1 = Math.max(m1, h * 0.55); m2 = Math.max(m2, h * 0.4); } }
        // variación de zona: el tono no es un escalón (transiciones ruidosas de 5–20 m) y no cambia la media global
        const zt = zM.tone - 1;
        m0 *= 1 + 0.05 * zt; m1 = Math.max(0, m1 * (1 - 0.10 * zt)); m2 = Math.max(0, m2 * (1 - 0.05 * zt)); a *= 1 - 0.08 * zt;
        // v18: piso por zonas: tramos con mas piedra suelta (G) y tramos de tierra fina (R), 80-300 m, fundidos 5-15 m
        if (zM.stony) { const st = zM.stony; if (st > 0) m1 += st * 0.5; else { m0 += -st * 0.35; m1 *= 1 + 0.6 * st; } }
        // test33 (Lucas: "calzada pareja... agregá manchas grandes de tierra"): manchas de tierra
        // clara/oscura de 5-20 m en el FIRME (m0 sube/baja +-7 %, sin cambiar la media) y bordes
        // irregulares del ripio del borde (el umbral de edgeG ondea a lo largo).
        m0 *= 1 + 0.07 * (vn(d / 14, 9.1, 336) - 0.5) + 0.05 * (vn(d / 6, s * 2.7 + 5, 337) - 0.5);
        // charco seco ocasional: tierra compacta oscura y lisa (usa el MISMO detalle del surco);
        // blobs de ~1-3 m cada ~50-90 m, en cualquier posicion del ancho.
        { const cq = vn(d / 6, 4.2, 338); if (cq > 0.972) { const cb = Math.min(1, (cq - 0.972) / 0.012); a = Math.max(a, 0.85 * cb); m1 = Math.max(0, m1 * (1 - 0.6 * cb)); m2 = Math.max(0, m2 * (1 - 0.4 * cb)); } }
        // test28 (Claude 30/11, rechazo test27: "ripio suelto solo en el centro y los bordes"): el G
        // (suelto) se confina al eje del camino (entre las huellas, |s| < ~0,85 m) y a la franja junto
        // al borde (desde ~66 % del ancho); entre huellas y borde queda firme como las fotos.
        // test32 (Lucas: "todavia veo una linea que divide el centro y cambia de color"): el G del
        // centro ya NO es una franja continua (se leia como una linea a lo largo): solo parches
        // aislados al azar (~30 % del largo, puertas de ruido), y mas angosto. El del borde queda.
        // test33: entre surcos y bordes "tierra mas suelta/clara con algo de piedra" (Lucas):
        // los parches del centro cubren un poco mas (~40 %) y el UMBRAL del borde ondea (irregular).
        {
          const as = Math.abs(s), hw = Math.max(0.5, P.hw);
          const centerG = Math.max(0, Math.min(1, (0.65 - as) / 0.45)) * (vn(d / 6.5, 7.3, 331) > 0.55 ? 1 : 0); // test34: cubre ~45 % (entre surcos: tierra suelta/clara con algo de piedra)
          const edgeG = Math.max(0, Math.min(1, (as / hw - 0.64 + 0.07 * (vn(d / 9, 3.3, 333) - 0.5)) / 0.22));
          const confG = Math.max(centerG, edgeG);
          m1 = Math.max(0, m1 * (0.05 + 0.95 * confG));
        }
        const sum = m0 + m1 + m2 + a;
        if (sum < 0.04) { m0 = 1; m1 = m2 = a = 0; } else { m0 /= sum; m1 /= sum; m2 /= sum; a /= sum; }
        mraw[q] = Math.round(m0 * 255); mraw[q + 1] = Math.round(m1 * 255); mraw[q + 2] = Math.round(m2 * 255); mraw[q + 3] = Math.round(a * 255);
        md[q] = mraw[q]; md[q + 1] = mraw[q + 1]; md[q + 2] = mraw[q + 2]; md[q + 3] = 255;
      }
    }
    mcx.putImageData(mi, 0, 0); mk.__raw = mraw; mk.__rgA = true; TEX['mk_' + strips[k].name] = mk;
  };
  let t0s = performance.now(), optPr = null;
  for (let k = 0; k < nSeg; k++) {
    if (!opt.reuse && (optPr = Core.yieldIfOver(t0s, 30)) != null) { await optPr; t0s = performance.now(); if (typeof $ !== 'undefined' && $('#prog')) $('#prog').textContent = `Máscara del camino ${k + 1}/${nSeg}`; }
    const d0 = k * STRIP_LEN, d1 = Math.min(total, d0 + STRIP_LEN); let hwMax = 0;
    for (let d = d0; d <= d1; d += 4) hwMax = Math.max(hwMax, at(d).hw);
    const name = 'rs_' + k, old = opt.prev && opt.prev[k];
    if (opt.reuse && old && TEX[name] && hwMax + 0.15 <= old.HW + 1e-6) { strips.push({ name, d0, HW: old.HW }); continue; }
    const HW = hwMax + 0.15, cv = TEX[name] && opt.reuse ? TEX[name] : document.createElement('canvas'); cv.width = STRIP_W; cv.height = STRIP_H;
    strips.push({ name, d0, HW }); paint(k, cv); TEX[name] = cv; TEX[name].__dxt = true; TEX[name].__normal = false; if (opt.painted) opt.painted.push(name);
  }
  S.stripCtx = { paint, strips, total, B, res: r };
  const out = []; let nn = 0;
  for (const m of roads) {
    const key = m.name.replace(/^\d+/, ''), parts = new Map();
    for (const f of m.f) {
      const dm = (m.ds[f[0]][0] + m.ds[f[1]][0] + m.ds[f[2]][0]) / 3, k = Math.max(0, Math.min(strips.length - 1, Math.floor(dm / STRIP_LEN))), S0 = strips[k];
      let P = parts.get(k); if (!P) { P = { m: { name: `${9600 + (++nn)}${key}`, mat: S0.name, v: [], uv: [], f: [], road: true, route: m.route, ds: [], ri: m.ri ? [] : undefined, rs: m.rs ? [] : undefined }, map: new Map() }; parts.set(k, P); }
      P.m.f.push(f.map(i => { if (P.map.has(i)) return P.map.get(i); const [d, s] = m.ds[i]; P.m.v.push(m.v[i].slice()); P.m.ds.push(m.ds[i]); if (m.ri) { P.m.ri.push(m.ri[i]); P.m.rs.push(m.rs[i]); } P.m.uv.push([(s + S0.HW) / (2 * S0.HW), (d - S0.d0) / STRIP_LEN]); P.map.set(i, P.m.v.length - 1); return P.m.v.length - 1; }));
    }
    for (const P of parts.values()) out.push(P.m);
  }
  r.meshes = r.meshes.filter(m => !onRoadStrip(m)).concat(out);
  return { n: strips.length, real: 1, ab: false, lib: !!RGL };
}
// mapa de normales (relieve fino de la superficie) a partir de la textura: es generado, no medido
function normalFromCanvas(cv, strength = 2.2, scale = 1, hp = 0) {
  const W = Math.max(4, Math.round(cv.width * scale)), H = Math.max(4, Math.round(cv.height * scale)), t = document.createElement('canvas'); t.width = W; t.height = H; const tx = t.getContext('2d');
  tx.drawImage(cv, 0, 0, W, H); const s = tx.getImageData(0, 0, W, H), d = s.data, L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255;
  if (hp > 0) { // pasa-altos: se resta el promedio de una caja de (2·hp+1)² px (quita las manchas grandes, deja las piedras)
    const A = new Float32Array(W * H), B2 = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let acc = 0; for (let x = -hp; x <= hp; x++) acc += L[y * W + ((x + W) % W)]; for (let x = 0; x < W; x++) { A[y * W + x] = acc; acc += L[y * W + ((x + hp + 1) % W)] - L[y * W + ((x - hp + W) % W)]; } }
    for (let x = 0; x < W; x++) { let acc = 0; for (let y = -hp; y <= hp; y++) acc += A[((y + H) % H) * W + x]; for (let y = 0; y < H; y++) { B2[y * W + x] = acc; acc += A[((y + hp + 1) % H) * W + x] - A[((y - hp + H) % H) * W + x]; } }
    const k = (2 * hp + 1) ** 2; for (let i = 0; i < W * H; i++) L[i] = L[i] - B2[i] / k; }
  const out = tx.createImageData(W, H), o = out.data, g = (x, y) => L[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (g(x + 1, y - 1) + 2 * g(x + 1, y) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x - 1, y) - g(x - 1, y + 1)) * strength;
    const dy = (g(x - 1, y + 1) + 2 * g(x, y + 1) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x, y - 1) - g(x + 1, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1), k = (y * W + x) * 4; o[k] = (-dx / len * 0.5 + 0.5) * 255; o[k + 1] = (-dy / len * 0.5 + 0.5) * 255; o[k + 2] = (1 / len * 0.5 + 0.5) * 255; o[k + 3] = 255;
  }
  tx.putImageData(out, 0, 0); return t;
}
const NM_MATS = new Set(['ditchwall', 'ditchbot', 'gravel', 'clay', 'loose', 'mud', 'ditch', 'ditchside', 'ditchmud', 'ditchrock', 'verge', 'snow', 'asphalt']);
// 11/12 (misión nocturna, biblioteca de pisos): los pisos de foto llevan mapa normal también en modo foto (ksPerPixelNM). Sale de la
// luminancia de la foto con pasa-altos (relieve fino: grietas, granos, terrones, la textura de la nieve), con fuerza por material.
const PISO_NM = { asphalt: 1.1, wet: 0.7, clay: 2.2, snow: 2.0, /* test323: con 3,6 la nieve se veía arrugada como espuma */ ice: 0.9, mud: 2.6 }; // test302 vs fotos de Lucas: la nieve y el barro se veían planos (sin relieve)
const hasNormal = m => (m === 'puddle_barro' && !!TEX.puddle_barro) /* test332: agua del barro con reflejo (REFL) */ || (EXPORT_MATERIAL_MODE === 'full' && (NM_MATS.has(m) || (TEX[m] && TEX[m].__normal))) || (EXPORT_MATERIAL_MODE === 'photo' && PISO_NM[m] != null && !!(pisoFoto(m) || (m === 'mud' && surfGenCanvas('mud'))));
// Etapa 5: en la tira del camino el normal se calcula a resolución completa (~2,3 cm/px), sólo con el detalle fino (pasa-altos)
// y con poca fuerza: así marca piedras de 1–5 cm y no bultos de 10–30 cm ("empedrado")
const NMAP = {}; const normalOf = m => { const K = m === 'clay' || m === 'mud' ? m + '|' + tierraHum() : m; return NMAP[K] || (NMAP[K] = m === 'puddle_barro' ? normalFromCanvas(TEX.puddle_barro, 0.35, 1) /* ondas apenas marcadas; la orilla queda como menisco */ : m === 'fade_hielo' ? normalFromCanvas(hieloCanvas().__h, 2.4, 0.5) /* capa de hielo: relieve de grietas y grano (a media resolución) */ : m.startsWith('rs_') ? normalFromCanvas(TEX[m], 0.55, 1, 3) : PISO_NM[m] != null && (pisoFoto(m) || (m === 'mud' && surfGenCanvas('mud'))) ? normalFromCanvas(pisoFoto(m) || surfGenCanvas('mud'), PISO_NM[m], 0.5, 6) : normalFromCanvas(TEX[m], 2.2, 1)); };
async function rebuild(keepCam) {
  const B = S.base, o = opt(), t0 = performance.now();
  let meshes = [], res, spawnList, outline, length = 0, info = {};
  if (B.mode === 'route') {
    log('Construyendo el camino…'); await tick();
    // zona de largada/llegada: se agregan 60 m antes del punto de largada y 45 m después de la llegada
    const ZPRE = 60, ZPOST = 45, useZ = o.zones && !B.closed && B.pts.length > 1;
    const extend = (pts) => {
      const dirAt = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(p[0] - q[0]) / L, (p[1] - q[1]) / L]; };
      const far = (arr, d) => { let acc = 0; for (let i = 1; i < arr.length; i++) { acc += Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]); if (acc >= d) return arr[i]; } return arr[arr.length - 1]; };
      const a0 = pts[0], da = dirAt(a0, far(pts, 15)), rp = pts.slice().reverse(), b0 = rp[0], db = dirAt(b0, far(rp, 15));
      const pre = [], post = [];
      for (let s = ZPRE; s > 0; s -= 5) pre.push([a0[0] + da[0] * s, a0[1] + da[1] * s]);
      for (let s = 5; s <= ZPOST; s += 5) post.push([b0[0] + db[0] * s, b0[1] + db[1] * s]);
      return [...pre, ...pts, ...post];
    };
    const rPts = useZ ? extend(B.pts) : B.pts;
    S.autoW = null;
    if (o.autoWidth) {
      if (!B.satVeg) { try { log('Midiendo el ancho del camino en la foto satelital…'); await tick(); B.satVeg = await satVegMask(B); } catch (e) { B.satVeg = null; } }
      S.autoW = autoWidthProfile(B, rPts, o);
      if (S.autoW) log(`Banquinas: ${S.autoW.bareAvg.toFixed(1)} m de promedio entre el ripio y la vegetación (medidas en el satélite; donde no se puede, según si es bosque o campo).`);
      if (S.autoW) log(`Ancho automático: de ${S.autoW.min.toFixed(1)} a ${S.autoW.max.toFixed(1)} m (promedio ${S.autoW.avg.toFixed(1)} m; ${Math.round(S.autoW.measured * 100)}% medido en el satélite, el resto según el tipo de camino).`);
    }
    S.autoSurf = null;
    if (o.surface === 'auto') {
      if (!B.satVeg) { try { log('Mirando el piso del camino en la foto satelital…'); await tick(); B.satVeg = await satVegMask(B); } catch (e) { B.satVeg = null; } }
      S.autoSurf = surfaceProfile(B, rPts, o);
      if (S.autoSurf) log(`Piso automático (mapa${S.autoSurf.satShare > 0.3 ? ' + color en el satélite' : ''} + entorno): ${S.autoSurf.summary}. Agarre según el piso: asfalto 99%, ripio 80%, tierra arcillosa 74%, ripio suelto 70%. Se puede cambiar por tramo en el editor.`);
    }
    { PHOTOMAT.zones = []; const t0z = rPts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - rPts[i - 1][0], p[1] - rPts[i - 1][1]) : 0, 0), Z = PHOTOMAT.wetZones(B, rPts, t0z);
      if (Z.length) log(`Huellones en el barro (piso húmedo de las fotos de Aguas Blancas): ${Z.length} tramo(s), ${(Z.reduce((a, z) => a + z.b - z.a, 0) / 1000).toFixed(2)} km — ${Z.map(z => `km ${(z.a / 1000).toFixed(2)}–${(z.b / 1000).toFixed(2)}`).join(', ')}. Dos surcos de hasta ${Math.round((PHOTOMAT.st.p.rutDepth ?? 0.1) * 125)} cm en la malla del camino (la suspensión los siente) y piso de barro (agarre 55%).`, 'ok');
    }
    ORTHO.length = 0; S.freeImg = [];
    REFS.cal = null; REFS.area = null; // sin fotos externas ni propias
    S.water = o.water ? collectWaterways(B) : { ww: [], bridgesOSM: [] };
    // puentes marcados a mano en el editor (03/12, "como TreCorsa"): un cauce seco perpendicular al camino en el medio del
    // tramo elegido. Cava el terreno debajo (sin agua) y el cruce sale como puente con tablero, guardarraíl y estribos.
    const ESTR = (S.edits || []).filter(e => e.kind === 'estr' && e.tipo === 'puente');
    if (ESTR.length) { const cum = [0]; for (let i = 1; i < rPts.length; i++) cum.push(cum[i - 1] + Math.hypot(rPts[i][0] - rPts[i - 1][0], rPts[i][1] - rPts[i - 1][1]));
      for (const e of ESTR) { const dm = (e.d0 + e.d1) / 2, len = Math.max(10, Math.min(300, e.d1 - e.d0)); let i = 1; while (i < rPts.length - 1 && cum[i] < dm) i++;
        const a = rPts[i - 1], b = rPts[i], t = (dm - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t, L0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L0, ny = (b[0] - a[0]) / L0;
        const spec = { w: Math.max(4, len - 10), d: Math.max(1, Math.min(30, e.prof || 5)), bank: 3 };
        S.water.ww.push({ pts: [[cx - nx * 80, cy - ny * 80], [cx + nx * 80, cy + ny * 80]], spec, cls: 'canal', name: 'puente (editor)', dry: true }); } }
    S.crossings = (o.water || ESTR.length) ? findCrossings(rPts, S.water) : [];
    const BRs = S.crossings.filter(b => b.bridge);
    S.lastRamp = o.bridgeRamp;
    const RAMP = { none: [0, 1], soft: [1, 25], steep: [2, 15], hard: [3, 11] }[o.bridgeRamp] || [2, 15];
    const raise = BRs.length && RAMP[0] ? (x, y) => { let dz = 0; for (const b of BRs) { const e = Math.hypot(x - b.p[0], y - b.p[1]); let v = 0;
      if (e < b.half) v = RAMP[0]; else if (e < b.half + RAMP[1]) { const u = (e - b.half) / RAMP[1]; v = RAMP[0] * (1 - u * u * (3 - 2 * u)); } if (v > dz) dz = v; } return dz; } : null;
    // altura del camino desde el GPS (GoPro/GPX): mucho más fiel que el satélite dentro del bosque
    let roadH = null; B.demOff = 0;
    const GTR = S.gpsTrack || S.gpsRefTrack; // GPX de referencia (Lucas 02/12): sólo alturas, no define el recorrido
    if (o.gpsAlt && GTR && GTR.filter(p => isFinite(p[2]) && p[2] !== 0).length > 20) {
      const T0 = GTR.filter(p => isFinite(p[2]) && p[2] !== 0), L = T0.map(p => B.P.fwd(p[0], p[1]));
      const dist = [0]; for (let i = 1; i < L.length; i++) dist.push(dist[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
      const sm = T0.map((p, i) => { let s = 0, w = 0; for (let k = i; k >= 0 && dist[i] - dist[k] < 40; k--) { s += T0[k][2]; w++; } for (let k = i + 1; k < T0.length && dist[k] - dist[i] < 40; k++) { s += T0[k][2]; w++; } return s / w; });
      const diffs = L.map((q, i) => B.heightRaw(q[0], q[1]) - sm[i]).sort((p, q) => p - q), off = diffs[Math.floor(diffs.length / 2)]; B.demOff = off; // el desfase se aplica al terreno
      const cs = 25, grid = new Map(); L.forEach((q, i) => { const k = Math.floor(q[0] / cs) + ',' + Math.floor(q[1] / cs); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
      roadH = (x, y) => { let best = null, bd = 25; const gx = Math.floor(x / cs), gy = Math.floor(y / cs);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const i of grid.get((gx + dx) + ',' + (gy + dy)) || []) { const d = Math.hypot(L[i][0] - x, L[i][1] - y); if (d < bd) { bd = d; best = i; } }
        return best == null ? null : sm[best]; };
      log(`Altura del camino tomada del GPS (${T0.length.toLocaleString()} puntos) sin modificar; el modelo de elevación se corrió ${-off >= 0 ? '+' : ''}${(-off).toFixed(1)} m para coincidir con el GPS (desfase corregido en el terreno).`);
    }
    if (roadH && !S.gpsTrack && S.gpsRefTrack) { // GPX de referencia: ¿está cerca del tramo?
      let cub = 0, tot = 0; for (let i = 0; i < rPts.length; i += 3) { tot++; if (roadH(rPts[i][0], rPts[i][1]) != null) cub++; }
      const pc = tot ? cub / tot : 0;
      if (pc < 0.05) { roadH = null; B.demOff = 0; const msg = `El GPX de referencia "${S.gpsRef ? S.gpsRef.name : ''}" no pasa cerca de este tramo: NO se va a usar para generarlo (alturas del satélite).`; log(msg, 'warn'); try { alert(msg); } catch (e) {} }
      else log(`GPX de referencia: cubre ${Math.round(pc * 100)} % del tramo; ahí la altura sale del GPX, el resto del satélite.`, 'ok');
    }
    S.roadH = roadH;
    // humedad del camino, relieve del piso y accesos (caminos laterales de OpenStreetMap que tocan el recorrido)
    // tipos de piso (Etapa 5): cambios automáticos del archivo de parámetros (puntos GPS proyectados sobre el recorrido) + tramos editados a mano
    { const cum = [0]; for (let i = 1; i < rPts.length; i++) cum.push(cum[i - 1] + Math.hypot(rPts[i][0] - rPts[i - 1][0], rPts[i][1] - rPts[i - 1][1]));
      const proj = (lat, lon) => { const [x, y] = B.P.fwd(lat, lon); let best = Infinity, bd = null; for (let i = 1; i < rPts.length; i++) { const a = rPts[i - 1], b = rPts[i], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L2)), e = Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (e < best) { best = e; bd = cum[i - 1] + t * Math.sqrt(L2); } } return best < 40 ? bd : null; };
      const AC = PHYS && PHYS.pisos && PHYS.pisos.auto_cambios, pts = [];
      let start = (PHYS && PHYS.pisos && PHYS.pisos.tipo_por_defecto && PHYS.pisos.tipo_por_defecto.valor) || 'ripio';
      if (AC && Array.isArray(AC.valor)) { const near = AC.valor.map(c => ({ c, d: proj(c.lat, c.lon) })).filter(q => q.d != null);
        if (near.length) { start = AC.inicio || start; for (const q of near) pts.push({ d: q.d, from: q.c.desde, to: q.c.hasta, len: q.c.transicion_m, irr: q.c.irregularidad }); } }
      const ed = S.edits.filter(e => e.kind === 'floor').map(e => ({ d0: e.d0, d1: e.d1, type: e.type, len: e.len, irr: e.irr }));
      RGMASK.setFloors(start, pts, ed); S.floorAuto = { start, pts }; S.floorSig = JSON.stringify(ed); S.floorEd = ed; S.bankEd = S.edits.filter(e => e.kind === 'bank').map(e => ({ ...e })); S.bankSig = JSON.stringify(S.bankEd); S.floorTotal = cum[cum.length - 1]; setTimeout(() => floorInfo(false), 0);
      if (pts.length || ed.length) log(`Tipos de piso: ${start} desde el inicio${pts.map(p => `, ${p.to} desde ${(p.d / 1000).toFixed(2)} km (transición ${p.len} m)`).join('')}${ed.length ? ` · ${ed.length} tramo(s) editado(s)` : ''}.`); }
    { const tt = rPts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - rPts[i - 1][0], p[1] - rPts[i - 1][1]) : 0, 0); RELIEF.env(tt); RELIEF.A = RELIEF.amp(); RELIEF.setWear(); }
    SIDECAT.on = SIDECAT.active(); if (SIDECAT.on) { SIDECAT.build(); SIDECAT.prepAlt(B, rPts); }
    PACK.apply(); if (DETAIL.enabled()) await DETAIL.prepare();
    log(PACK.on && PACK.items.some(i => i.role !== 'none') ? `Pack de texturas local: ${PACK.items.filter(i => i.role !== 'none').length} texturas en uso (quedan solo en tu compu).` : 'Pack de texturas: NO cargado (Avanzado / Materiales personalizados → Pack de texturas de otro tramo).');
    if (DETAIL.enabled()) log('Detalle fino del piso — ' + DETAIL.info());
    const ACCS = []; { const cum = [0]; for (let i = 1; i < rPts.length; i++) cum.push(cum[i - 1] + Math.hypot(rPts[i][0] - rPts[i - 1][0], rPts[i][1] - rPts[i - 1][1]));
      for (const sr of (S.side || [])) for (const end of [sr.pts[0], sr.pts[sr.pts.length - 1]]) { const [x, y] = B.P.fwd(end[0], end[1]); let bd = 15, bi = -1; for (let i = 0; i < rPts.length; i += 2) { const dd = Math.hypot(rPts[i][0] - x, rPts[i][1] - y); if (dd < bd) { bd = dd; bi = i; } }
        if (bi < 1) continue; const a = rPts[bi - 1], b = rPts[bi], cr = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); ACCS.push({ d: cum[bi], sd: cr > 0 ? 1 : -1, w: 5 }); }
      // cruces y bifurcaciones del mapa (OpenStreetMap) que tocan el recorrido: ahí no hay cuneta, hay entrada
      const GR = new Map(), gk = (x, y) => Math.floor(x / 25) + ',' + Math.floor(y / 25); rPts.forEach((p, i) => { const k = gk(p[0], p[1]); (GR.get(k) || GR.set(k, []).get(k)).push(i); });
      const near = (x, y) => { let bd = Infinity, bi = -1; const cx = Math.floor(x / 25), cy = Math.floor(y / 25); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of (GR.get((cx + dx) + ',' + (cy + dy)) || [])) { const dd = Math.hypot(rPts[i][0] - x, rPts[i][1] - y); if (dd < bd) { bd = dd; bi = i; } } return [bd, bi]; };
      for (const v of T.cache.values()) for (const ln of v.lines) {
        const P2 = ln.g.map(g => { const [a2, b2] = g2ll(g[0], g[1]); return B.P.fwd(a2, b2); }); if (P2.length < 2) continue;
        // vértices de la calle pegados al recorrido con otra dirección (no es el mismo camino): ahí sale o cruza una calle
        for (let k = 0; k < P2.length; k++) { const [bd, bi] = near(P2[k][0], P2[k][1]); if (bd > 9 || bi < 1 || cum[bi] < 5 || cum[bi] > cum.at(-1) - 5) continue;
          const a = rPts[bi - 1], b = rPts[bi], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
          for (const k1 of [k - 1, k + 1]) { if (k1 < 0 || k1 >= P2.length) continue; const q = P2[k1], vx = q[0] - P2[k][0], vy = q[1] - P2[k][1], vl = Math.hypot(vx, vy) || 1;
            if (Math.abs((vx * tx + vy * ty) / (vl * tl)) > 0.85) continue; // va paralela: es el mismo camino
            const [bq] = near(q[0], q[1]); if (bq < 6) continue;
            const cr = tx * (q[1] - a[1]) - ty * (q[0] - a[0]), sd = cr > 0 ? 1 : -1, w = ln.cls === 'track' || ln.cls === 'path' ? 4 : 6;
            if (!ACCS.some(z => Math.abs(z.d - cum[bi]) < 12 && z.sd === sd)) ACCS.push({ d: cum[bi], sd, w, osm: true }); } }
      } }
    const routeArgs = { lat0: B.lat0, ...(S.patronesV2 !== false ? { semillaPatrones: (bordeSeed() >>> 0) || 1 } : {}), /* 13/12 CLI-04 (hemisferio) y PROC-02/04 (solo proyectos nuevos) */ semillaBordes: bordeSeed(), rodadas: rodadasCfg(), parches: parchesCfg(), hielo: hieloCfg(), ditchTypeAt: (d, sd) => { const e = SEGC_AT(d, sd, 'forma'); return e ? e.forma : null; }, ditchFloorAt: (d, sd) => PISO_AT(d, sd), bankAt: (d, s, hw) => { const m = RGMASK.at(d, s, hw); return m.bank || 0; }, ditchBotMat: 'ditchbot', ditchWallMat: 'ditchwall', onCurv: (K, dist, step, closed, total) => CURVAS.build(K, dist, step, closed, total), bandClass: (d, s, hw) => CURVAS.bandClass(d, s, hw), cun5: PHYSG.on('cunetas_v5') ? PHYSG.ent('cunetas_v5') : null, sbExactV: EXPORT_MATERIAL_MODE === 'photo', suavizado: ($('#suavizado') && $('#suavizado').value !== '' ? Math.max(0, Math.min(100, +$('#suavizado').value)) : 60) / 100 /* test187: suavizado general de las cunetas y taludes (0 = aristas, 100 = muy redondeado) */, sideVis: PHYSG.on('bordes_rio_grande') /* test183: banda pintada única (sin franjas con corte) también fuera del preset */, bordes: PHYSG.on('bordes_rio_grande') && (typeof PRESETS === 'undefined' || PRESETS.cur === 'ripio_rio_grande') ? { ...PHYSG.ent('bordes_rio_grande'), seed: (typeof RELIEF !== 'undefined' && RELIEF.SD) || 1, forzar: (typeof $ !== 'undefined' && $('#cunVar') && $('#cunVar').value !== 'auto') ? $('#cunVar').value : null } : null, tal: PHYSG.on('taludes') ? { ...PHYSG.ent('taludes'), k: PHYSG.k('taludes'), fp: d => RGMASK.FL.pBase(d).w } : null, bareAt: S.autoW ? S.autoW.bare : null, clearAt: S.autoW ? S.autoW.clear : null, roadH, raise, bridge: BRs.length ? (x, y) => BRs.some(b => Math.hypot(x - b.p[0], y - b.p[1]) < b.half) : null, pts: rPts, closed: B.closed, width: o.width, hSmooth: o.hSmooth, height: B.height, lines: o.lines, ditch: o.ditch, terrRes: o.res, shoulder: Math.min(3.5, o.res * 1.5 + 1),
      humAt: RELIEF.humAt, forestAt: RELIEF.forestAt, bankMat: TEX.bank && PACK.on ? 'bank' : null, bankLen: 5, sideMatAt: SIDECAT.on ? (d, sd) => SIDECAT.typeAt(d, sd) : null, sideLumpAt: SIDECAT.on ? (d, sd, e) => SIDECAT.lumpAt(d, sd, e) : null, reliefAt: RELIEF.A ? (d, s, hw, c) => RELIEF.at(d, s, hw, c) : null, roadCols: PHYSG.cols(), ditchP: { k: PHYSG.k('cunetas'), bmin: PHYSG.v('cunetas', 'profundidad_bosque_min_m', 0.38), bext: PHYSG.v('cunetas', 'profundidad_bosque_extra_m', 0.22), cmin: PHYSG.v('cunetas', 'profundidad_campo_min_m', 0.16), cext: PHYSG.v('cunetas', 'profundidad_campo_extra_m', 0.12) }, stones: RELIEF.A && $('#stones') ? +$('#stones').value : (RELIEF.A ? 1 : 0), stonesVis: LARGO.stones /* tramo largo: solo gravilla visual */, accesses: ACCS, procAccess: !$('#access') || $('#access').checked };
    S.live = { routeArgs, cache: { keyFn: () => JSON.stringify(S.edits.filter(e => e.kind === 'shape' || e.kind === 'segc' || e.kind === 'piso')) }, sideArgs: null, sideSegs: [] };
    { const ra = { ...routeArgs, ...editFns(o, S.lastTotal, B.closed), cache: S.live.cache }; res = Core.buildRoute(ra);
      // v10: refuerzo desde la app (sin tocar core.js): piedras 3D que quedaron en el borde de la huella o
      // dentro de ella en curva se recortan con el mismo RGMASK que pinta y hunde el camino.
      V10.pruneStones(res);
      if (res.sideBands) { const t0 = performance.now(); let npSide = 0; if (!DEFER.active) npSide = paintSideBands(res); else DEFER.side = res; log(`Costados: ${DEFER.active ? 'pintado diferido al export' : npSide + ''} bandas de 100 m con las texturas de las fotos a escala real (ripio suelto, canal, cordón con terrones, banquina de tierra con piedras, pasto), límites irregulares en ${((performance.now() - t0) / 1000).toFixed(1)} s.`); }
      // Etapa 6: tipo de borde (A/B/C/D) de cada lado cada 2 m, para el mapa del tramo y las capturas
      if (ra.__bordesTipos) { res.bordes = { izq: ra.__bordesTipos[0], der: ra.__bordesTipos[1], dist: res.dist.slice(), seed: (typeof bordeSeed === 'function' ? bordeSeed() : 1), semilla_bordes: (typeof bordeSeed === 'function' ? bordeSeed() : 1) }; const cnt = { izq: {}, der: {} };
        for (const sd of ['izq', 'der']) for (const t of res.bordes[sd]) cnt[sd][t] = (cnt[sd][t] || 0) + 1;
        log(`Bordes de Río Grande (fotos 6870-6899): izquierda ${Object.entries(cnt.izq).map(([t, c]) => t + ' ' + Math.round(100 * c / res.n) + ' %').join(', ')} · derecha ${Object.entries(cnt.der).map(([t, c]) => t + ' ' + Math.round(100 * c / res.n) + ' %').join(', ')}.`); } }
    S.lastTotal = res.total;
    try { const fr = {}; for (const k of new Set(res.SURF || [])) { const q = surfDef(k); if (q && q.mu != null) fr[k] = q.mu * wetFriction(k, q); } // 11.2: índice de dificultad por km (estimado)
      res.dificultad = Core.dificultadTramo(res, { friccion: fr, eventos: S.edits.filter(e => e.d != null && ['jump', 'rasante', 'bump', 'pothole', 'cattle'].includes(e.kind)).map(e => ({ d: e.d, tipo: e.kind, h: e.h })) });
      const G = res.dificultad.global; if (G) log(`Dificultad estimada (1–10, sin calibrar con pilotos): ${G.indice.toFixed(1)} global, km más difícil: ${G.km_mas_dificil} (${G.maximo.toFixed(1)}) · por km: ${res.dificultad.km.map(k => k.indice.toFixed(1)).join(' · ')}`);
    } catch (e) { log('No se pudo calcular el índice de dificultad: ' + e.message, 'err'); }
    { const sk = $('#surfKey'); if (sk && !sk.dataset.manual && res.SURF) { const c = {}; for (const k of res.SURF) if (ROAD_KEYS.includes(k)) c[k] = (c[k] || 0) + 1; // por defecto, la superficie que manda en el camino (la del preset)
      const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (top) sk.value = top[0]; } }
    if (S.edits.length && typeof edClampLog === 'function') edClampLog(res.total, !!(S.base && S.base.closed)); // cambios fuera del tramo (de un recorrido anterior): se recortan o se borran
    if ($('#biome') && $('#biome').value === 'auto') { const bd = detectBiome(res.total); if (bd) log(`Bioma detectado en el satélite: ${bd}. Vegetación, suelo, piedras, cunetas y relieve se ajustan solos por tramo.`); }
    { const H = res.HUM || [], wet = H.filter(v => v > 0.55).length / (H.length || 1), dry = H.filter(v => v < 0.3).length / (H.length || 1), hol = (res.HO || []).filter(v => v > 0.3).length * 2;
      if (RELIEF.A) log(`Relieve del piso: ${Math.round(dry * 100)}% firme (pocos baches), ${Math.round(wet * 100)}% húmedo (baches, surcos de agua y piso blando)${hol ? `, ${(hol / 1000).toFixed(2)} km en hondonadas` : ''}${RELIEF.ok ? ' — humedad según el satélite y la altura' : ' — sin satélite: humedad por ruido'}. Morros suaves cada ~260 m. Todo en la malla del camino: la suspensión lo absorbe, sin golpes secos.`);
      if (res.accessPts && res.accessPts.length) log(`Accesos y entradas: ${res.accessPts.length} (${res.accessPts.filter(a => a.osm).length} cruces y caminos del mapa, el resto agregados donde el terreno es llano). La cuneta se corta y sale un paso de tierra.`); }
    // origen de la altura de cada punto del camino: GPS, modelo propio (MDE-Ar/LiDAR) o satélite
    res.hsrc = res.C.map(p => roadH && roadH(p[0], p[1]) != null ? 'G' : (() => { const [la, lo] = B.P.inv(p[0], p[1]); return DEM.covered(la, lo) ? 'M' : 'S'; })());
    res.zone = useZ ? { pres: ZPRE - 30, start: ZPRE, finish: res.total - ZPOST, stop: res.total - ZPOST + 30 } : null;
    if (useZ) log('Largada y llegada: se tomaron 30 m antes de la largada para la presentación (control horario) y 30 m después de la llegada para el control stop, donde se entrega el carnet y los tiempos. El reloj corre desde la largada hasta la llegada.');
    if (o.roadTex) { try { log(DEFER.active ? 'Textura continua del camino: pintado diferido al export…' : 'Armando la textura continua del camino…'); await tick(); const st = DEFER.active ? (DEFER.road = { B, res, o }) : await buildRoadStrips(B, res, o);
      if (!DEFER.active && st && st.ab) { const M = PHOTOMAT.all, U = PHOTOMAT.usable(); log(`Materiales desde fotos reales: ${U.length} fotos usadas (${U.filter(p => !p.user).length} de Aguas Blancas, ${U.filter(p => p.user).length} que subiste), ${M.length} materiales (${M.map(m => m.id).join(', ')}). El satélite los reparte por sector; detalle en "Reconstrucción de materiales desde fotos reales".`, 'ok'); }
      if (!DEFER.active && st && st.lib) log(`Camino con la tira de tu biblioteca (${PACK.items.filter(i => i.role === 'road_strip' || i.role === 'road_loose').map(i => i.name).join(', ')}): las huellas de la textura caen sobre las huellas de la malla, y baches y charcos se pintan donde está la geometría.`, 'ok');
      if (TEX.bank && PACK.on) log(`Taludes con la tira de barranco de tu biblioteca (${(PACK.items.find(i => i.cv === TEX.bank.__src) || {}).name || ''}).`, 'ok');
      if (!DEFER.active && st) log(`Textura del camino: ${st.n} tramos de ${STRIP_LEN} m · ${Math.round(st.real * 100)}% de ortofoto real, ${Math.round((1 - st.real) * 100)}% generado (ripio sin patrón repetido, huellas y piedras en los bordes).`); } catch (e) { log('Textura del camino: ' + e.message, 'err'); } }
    meshes.push(...res.meshes, ...cattleMeshes(res), ...barrierMeshes(res), ...tunnelMeshes(res)); length = res.total; outline = [res.C];
    res.sideJ = [];
    if (S.side.length) {
      const sw = S.side.map(sr => ({ pts: sr.pts.map(p => B.P.fwd(p[0], p[1])), width: Math.max(3, Math.min((ROAD_CLASS[sr.cls] || { w: 5 }).w, o.width || 6)), key: sr.unpaved || o.surface === 'gravel' || (o.surface === 'auto' && !['motorway', 'trunk', 'primary'].includes(sr.cls)) ? 'GRAVEL' : 'ROAD' }));
      S.live.sideArgs = { ways: sw, heightS: B.heightS, maxDist: Math.max(20, o.margin - 10) };
      const sd = Core.buildSideRoads({ ...S.live.sideArgs, routeSegs: res.segs });
      sd.meshes.forEach(m => m.side = true); S.live.sideSegs = sd.segs;
      meshes.push(...sd.meshes); res.segs = res.segs.concat(sd.segs);
      res.sideJ = sd.junctions.map(p => { let bi = 0, bd = Infinity; for (let i = 0; i < res.n; i++) { const d = Math.hypot(res.C[i][0] - p[0], res.C[i][1] - p[1]); if (d < bd) { bd = d; bi = i; } } return res.dist[bi]; });
      log(`Caminos laterales: ${S.side.length} (${(sd.total / 1000).toFixed(2)} km dentro del margen de terreno, ${sd.junctions.length} cruce(s) con el tramo).`);
    }
    spawnList = routeEmpties(res, o, B.closed);
    info.grip = gripAnalysis(res);
    info.notes = notesWithUser(res, paceNotes(res, info.grip));
    info.ll = res.C.map(p => B.P.inv(p[0], p[1]));
  } else {
    log('Construyendo calles…'); await tick();
    const ways = S.ways.filter(wy => !wy.tunnel).sort((a, b) => a.rank - b.rank).map(wy => ({ pts: wy.pts.map(p => B.P.fwd(p[0], p[1])), width: wy.width, key: wy.key, lift: 0.01 + wy.rank * 0.004 }));
    res = Core.buildArea({ ways, heightS: B.heightS, keyFor: (wy, avg) => (o.snow && o.snowRoad && avg + B.h0 >= o.snowAlt) ? 'SNOW' : wy.key });
    meshes.push(...res.meshes); outline = res.lines;
    spawnList = areaEmpties(res, o, B.P, B.heightS);
    res.lines.forEach(C => { for (let i = 1; i < C.length; i++) length += Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]); });
  }
  log(`Camino: ${meshes.reduce((a, m) => a + m.v.length, 0).toLocaleString()} vértices. Generando terreno…`); await tick();
  // vegetación real: OSM + foto satelital (donde OSM no tiene el bosque mapeado)
  if (!B.osmLandAt) B.osmLandAt = B.landAt;
  B.landAt = B.osmLandAt;
  if (o.veg) {
    try { if (!B.satVeg) { log('Analizando la foto satelital para ubicar el bosque…'); await tick(); B.satVeg = await satVegMask(B); } } catch (e) { B.satVeg = null; }
    const SV = B.satVeg;
    if (SV) {
      B.landAt = (x, y) => {
        const lc = B.osmLandAt(x, y); if (lc === 'water' || lc === 'wetland' || lc === 'urban' || lc === 'rock' || lc === 'ice') return lc;
        const f = SV(x, y); if (f < 0) return lc;
        if (f > 0.42) return 'wood';
        if (f > 0.22) return 'scrub'; // monte abierto: árboles sueltos y matas
        return lc === 'farmland' ? lc : 'grass'; // claro, baldío o campo: sin bosque aunque el mapa diga bosque
      };
      log(`Bosque según satélite: ${(SV.cover * 100).toFixed(0)}% de la zona.`);
      await applyAutoBiome(SV);
    }
  }
  // terreno más angosto donde el bosque cerrado tapa la vista
  let segMargin = null;
  if (B.mode === 'route' && o.autoMargin && res.SP !== undefined) {
    try { if (!B.satVeg) { await tick(); B.satVeg = await satVegMask(B); } } catch (e) { B.satVeg = null; }
    segMargin = marginProfile(B, res, o);
    if (segMargin) { const avg = segMargin.reduce((a, b) => a + b, 0) / segMargin.length; if (avg < o.margin - 5) log(`Terreno automático: ${Math.round(Math.min(...segMargin))}–${Math.round(Math.max(...segMargin))} m a cada lado (promedio ${Math.round(avg)} m). En el bosque cerrado se genera menos campo porque los árboles tapan la vista: pista más liviana.`); }
  }
  const CARVE = B.mode === 'route' && S.water && S.water.ww.length ? makeCarve(S.water.ww) : null;
  if (CARVE) log(`Ríos y arroyos: ${S.water.ww.length} tramos de agua en la zona${S.crossings.length ? ` · el camino cruza ${S.crossings.filter(b => b.bridge).length} puente(s) y ${S.crossings.filter(b => !b.bridge).length} alcantarilla(s)` : ''}.`);
  const terOpts = {
    lakes: B.mode === 'route' ? obLakes(B) : null,
    paisaje: B.mode === 'route' ? paisajeCfg() : null, carve: CARVE, edgeFix: o.edgeFix && B.mode === 'route', bbox: B.bbox, res: o.res, margin: B.mode === 'route' ? o.margin : Infinity, segMargin, segs: res.segs, height: B.height, heightS: B.heightS,
    flat: o.res * 1.5, blend: Math.max(12, o.res * 3), depth: 0.15,
    surfAt: (h, slope, x, y) => {
      if (CARVE && CARVE(x, y) > 0.35) return ['MUD', 'mud']; // cauce y barranca
      const lc = o.veg ? B.landAt(x, y) : 'none';
      if (lc === 'water') return ['WATER', 'water'];
      if (o.snow && h + B.h0 >= o.snowAlt + 40 * Math.max(0, slope - 0.5) && slope < 1.1) return ['POWDER', 'powder'];
      if (o.veg && slope > 1.4) return ['ROCK', 'rock'];
      return LAND_SURF[lc] || null;
    },
  };
  const ter = await Core.buildTerrain(terOpts, p => { $('#prog').textContent = `Terreno ${(p * 100).toFixed(0)}%`; });
  if (B.mode === 'route') S.live.terOpts = terOpts; else S.live = null;
  meshes.push(...ter.meshes);
  // texturas del terreno: solo materiales internos, mezclados según suelo, pendiente, altura y cercanía a ríos
  S.imgStats = null;
  try { log('Pintando el terreno con los materiales internos…'); await tick();
    const st = await bakeInternalTerrain(B, ter, ter.meshes, o.res, Core.roadDistFn(res.segs, true), { carve: CARVE, snow: o.snow, snowAlt: o.snowAlt });
    if (st.ml) log('Terreno multicapa: cada sector lleva su máscara (pasto · bosque · tierra · roca) y los detalles de tu biblioteca, nítidos de cerca y sin repetición visible de lejos.', 'ok');
    log(`Terreno: ${st.chunks} sectores pintados con materiales internos (${st.mats.join(', ')}). Roca en pendientes fuertes, barro y suelo húmedo cerca de ríos y arroyos, pasto más seco en lo alto; bordes irregulares, sin cortes rectos.`);
    if (PV.mats) { for (const k in PV.mats) if (k.startsWith('tc_')) { pvDispose(PV.mats[k]); delete PV.mats[k]; } }
    S.terrMap = st.ml ? { x0: B.bbox.minx, y0: B.bbox.miny, res: o.res, CH: ter.CH, size: ter.CH * o.res } : null;
    if (S.terrMap) { const re = sideToTerrain(meshes); meshes.length = 0; meshes.push(...re); }
  } catch (e) { log('Texturas del terreno: ' + e.message, 'err'); }
  let wallN = 0; const wallCounter = () => ++wallN;
  if (CARVE) { meshes.push(...waterMeshes(S.water, ter, B.bbox, o.res)); }
  if (B.mode === 'route' && S.crossings && S.crossings.some(b => b.bridge)) { meshes.push(...bridgeMeshes(res, S.crossings, wallCounter)); res.bridges = S.crossings.filter(b => b.bridge && b.d != null); info.notes = paceNotes(res, info.grip); }
  let rk = null;
  if (B.mode === 'route' && o.rocks > 0) {
    const r = res;
    rk = Core.buildRocks({
      r, ter, bbox: B.bbox, res: o.res, wallCounter,
      cordonPiedras: +(($('#cordon_piedras') || {}).value || 1.2),
      cordonPiedrasAt: (d, sd) => SEGC_PIED(d, sd), // test56: morro por tramo (tierra sola / con piedras / al azar)
      densityAt: i => {
        if (res.bridges && res.bridges.some(b => i >= b.i0 - 3 && i <= b.i1 + 3)) return 0;
        if (res.sideJ && res.sideJ.some(d => Math.abs(r.dist[i] - d) < 14)) return 0; // no tapar la entrada de los laterales
        if (res.accessPts && res.accessPts.some(a => Math.abs(r.dist[i] - a.d) < 12)) return 0;
        let f = Math.max(0, Math.min(1, (Math.abs(r.CS[i]) - 0.05) / 0.15));
        if (r.hs[i] + B.h0 > 1500) f = Math.max(f, 0.5);
        if (o.veg && i % 5 === 0) { const nx = -r.T[i][1], ny = r.T[i][0], off = r.W[i] / 2 + r.EX + 4; r.__rock = B.landAt(r.C[i][0] + nx * off, r.C[i][1] + ny * off) === 'rock' || B.landAt(r.C[i][0] - nx * off, r.C[i][1] - ny * off) === 'rock'; }
        if (r.__rock) f = 1;
        if (SIDECAT.on) f = Math.max(f, 0.35 * SIDECAT.TYPES[SIDECAT.typeAt(r.dist[i], i % 2 ? 1 : -1)].rocks);
        return Math.min(1, (0.06 + f) * o.rocks);
      },
    });
    meshes.push(...rk.meshes);
    if (rk.count) log(`Piedras al costado: ${rk.count.toLocaleString()} (${rk.big.toLocaleString()} grandes con choque).`);
    const ditchM = r.DL.reduce((s, v, i) => s + (Math.max(v, r.DR[i]) > 0.12 ? 2 : 0), 0);
    if (ditchM) log(`Cunetas: ${(ditchM / 1000).toFixed(2)} km de camino con cuneta (piso resbaladizo).`);
  }
  if (B.mode === 'route' && SIDECAT.on && res) { // matas de pasto 3D (sin choque) en banquinas y taludes, según el tipo de costado
    const hT = Core.terrainHeightFn(ter, B.bbox, o.res);
    // altura de la superficie del costado (loma, talud) a e metros del borde: la del perfil del núcleo, o el terreno si está más alto
    const sideH = (i, sd, e, x, y) => { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1], t = hT(x, y); if (!P) return t; const q = P.pts;
      for (let k = 1; k < q.length; k++) if (e <= q[k][0]) { const u = (e - q[k - 1][0]) / Math.max(1e-6, q[k][0] - q[k - 1][0]); const h = q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u; return t == null ? h : Math.max(h, t); } return t; };
    // test345: donde un auto se salió al pasto (rodadas.js/core.js, SALIDAS) no hay matas: el pasto quedó aplastado
    const SAL = (res.rodadas && res.rodadas.passes || []).filter(P => P.salida), sepR = res.rodadas ? res.rodadas.sep : 1.5;
    const pisada = (i, sd, e) => { for (const P of SAL) { if (!(P.I[i] > 0.06) || Math.sign(P.c[i]) !== sd) continue; if (e < Math.abs(P.c[i]) + sepR / 2 - res.W[i] / 2 + 0.7) return true; } return false; };
    const m = { name: 'TREES_tufts', mat: 'tuft', v: [], uv: [], f: [], n: [] }, used = new Set(); let cnt = 0;
    const tuftCap = Math.round(260000 * Math.max(1, LARGO.km * LARGO.tuft / 3)); // antes el tope cortaba las matas después de ~7 km
    for (let i = 0; i < res.n && cnt < tuftCap; i += 1) { for (const sd of [1, -1]) {
      const d = res.dist[i], tk = SIDECAT.typeAt(d, sd), tp = SIDECAT.TYPES[tk]; used.add(tk); const sg = SEG_AT(d, sd); if (sg && sg.pasto === 'no') continue; const dens = LARGO.tuft * Math.min(sg && sg.dens != null ? 3 : 1.7, Math.max(sg && sg.pasto === 'si' ? 1 : 0, tp.tuft * 3 + 0.6) * (sg && sg.dens != null ? sg.dens : 1)); const szK = sg && sg.alt ? sg.alt / 0.4 : 1; // test35 (Lucas: "mas finas y numerosas"): se recupera la densidad v17 (test33 la bajaba 25 % porque eran gigantes; ahora son chicas) if ((res.accessPts || []).some(a => Math.abs(a.d - d) < 8)) continue;
      for (let q = 0; q < 96; q++) { /* test219: pasto más tupido */ if (hashU(i, sd * 7 + q, 301) > (q >= 40 && (sd > 0 ? res.DL[i] : res.DR[i]) > 0.12 ? 0.3 * LARGO.tuft : dens * 1.7)) continue; /* test219 */ /* test218 (foto modelo): talud cubierto de pasto */
        // test31 (Lucas: "las matas gigantes tapan la camara y llegan al borde"): sin matas a <1,5 m
        // del borde ni dentro de la cuneta; antes arrancaban a 0,35 m y taponaban la vista.
        const CR = q >= 40 && (sd > 0 ? res.DL[i] : res.DR[i]) > 0.12 /* 06/12 (foto de Lucas): fila de pasto alto en la cresta del talud */; const TR = q < 40 && (sd > 0 ? res.DL[i] : res.DR[i]) > 0.12 /* test95: matas sueltas en la transición cordón→pasto (test94 casi no ponía) */, e0 = TR ? 1.3 : 0.8 + 3.2 * hashU(Math.floor(i / 6), sd * 13, 309), e = CR ? 3.0 + Math.pow(hashU(i, sd * 7 + q, 302), 0.8) * 2.8 /* 06/12 fase G: pasto alto cubre todo el talud */ : TR ? 1.3 + Math.sqrt(hashU(i, sd * 7 + q, 302)) * 2.4 : e0 + Math.pow(hashU(i, sd * 7 + q, 302), 1.6) * (16 - e0); if (!TR && hashU(i, sd * 7 + q, 311) > Math.min(1, (e - e0) / 2.5 + 0.15)) continue; lat = sd * (res.W[i] / 2 + e), nx = -res.T[i][1], ny = res.T[i][0], x0 = res.C[i][0] + nx * lat + res.T[i][0] * hashU(i, q, 303) * 2, y0 = res.C[i][1] + ny * lat + res.T[i][1] * hashU(i, q, 303) * 2;
        if (SAL.length && pisada(i, sd, e)) continue;
        const DD = sd > 0 ? res.DL[i] : res.DR[i]; if (DD > 0.12 && (e < 1.3 || (e < 3.6 && hashU(i, sd * 7 + q, 341) > 0.6 + 0.4 * (e - 1.3) / 2.3))) continue; /* test94 (Lucas: pasto aleatorio en la transición): matas sueltas desde el cordón */ /* test86 (Lucas: que el pasto se difumine hacia la cuneta): matas que bajan raleando por el talud */ // test31: nada dentro de la franja de cuneta
        const h = sideH(i, sd, e, x0, y0); if (h == null) continue;
        // Etapa 5 (foto 6887): matas variadas — tipo (atlas de 8), tamaño (0,12–0,55 m), forma (estrella de 3 o roseta abierta)
        const u = hashU(i, q, 305), near = e < 2.2, slot = tp === SIDECAT.TYPES.side_c ? [2, 5, 7, 4][Math.floor(u * 4)] : Math.floor(u * 8);
        const sz = CR ? (0.38 + hashU(i, q, 304) * 0.42) * szK : (0.14 + Math.pow(hashU(i, q, 304), 0.9) * 0.22) /* test219: más parejo */ * (near ? 0.85 : 1) * szK, wid = sz * (0.55 + hashU(i, q, 306) * 0.35); // test35 (Lucas: "matas como laminas grandes facetadas"): max 0,4 m y FINAS (antes 0,42-0,92 m y hasta 1,3 m de ancho)
        const a0 = hashU(i, q, 307) * Math.PI, ros = false, nq = 3;
        // spec3 (Lucas: vegetación que sigue la pendiente): la mata se inclina hacia abajo de la ladera y el pie se hunde según la pendiente
        const hP = sideH(i, sd, e + 0.3, x0 + nx * sd * 0.3, y0 + ny * sd * 0.3), hM = sideH(i, sd, Math.max(0, e - 0.3), x0 - nx * sd * 0.3, y0 - ny * sd * 0.3), gS = hP != null && hM != null ? Math.max(-1, Math.min(1, (hP - hM) / 0.6)) : 0, lnx = -gS * 0.4 * sz * nx * sd, lny = -gS * 0.4 * sz * ny * sd, sink = Math.abs(gS) * wid * 0.35;
        for (let qq = 0; qq < nq; qq++) { const a = a0 + qq * Math.PI / nq + (hashU(i * 5 + qq, q, 308) - 0.5) * 0.4, ca = Math.cos(a) * wid * 0.6, sa = Math.sin(a) * wid * 0.6, b = m.v.length, tl = ros ? 0.55 : 0.12;
          const tx = -Math.sin(a) * sz * tl * (qq % 2 ? 1 : -1), ty = Math.cos(a) * sz * tl * (qq % 2 ? 1 : -1);
          m.n.push([0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]); // normales hacia arriba: la mata se ilumina como el pasto de alrededor, no como una lámina oscura
          m.v.push([x0 - ca, y0 - sa, h - 0.02 - sink], [x0 + ca, y0 + sa, h - 0.02 - sink], [x0 + ca + tx + lnx, y0 + sa + ty + lny, h + sz * (ros ? 0.75 : 1)], [x0 - ca + tx + lnx, y0 - sa + ty + lny, h + sz * (ros ? 0.75 : 1)]);
          const f0 = hashU(i, qq, 309) < 0.5; m.uv.push([(slot + (f0 ? 1 : 0)) / TUFT_N + (f0 ? -0.002 : 0.002), 0.01], [(slot + (f0 ? 0 : 1)) / TUFT_N + (f0 ? 0.002 : -0.002), 0.01], [(slot + (f0 ? 0 : 1)) / TUFT_N + (f0 ? 0.002 : -0.002), 0.99], [(slot + (f0 ? 1 : 0)) / TUFT_N + (f0 ? -0.002 : 0.002), 0.99]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]); }
        cnt++; }
      if ((i & 255) === 255) await tick(); // se cede el hilo cada 256 puntos del camino: en tramos largos este bucle llegaría a minutos
    } }
    // piedras chicas y medianas sueltas sobre la loma de la cuneta y el talud (solo visuales, el auto no choca)
    const rk = { name: 'ROCKS_side', mat: 'boulder', v: [], uv: [], f: [] }; let nr = 0;
    for (let i = 0; i < res.n; i++) for (const sd of [1, -1]) { const tp = SIDECAT.TYPES[SIDECAT.typeAt(res.dist[i], sd)]; if (hashU(i, sd, 311) > 0.3 * tp.rocks + 0.7) continue; // test80 (Lucas: piedras en las cunetas): más piedra suelta
      const e = 0.15 + hashU(i, sd, 312) * 3.2, lat = sd * (res.W[i] / 2 + e), nx = -res.T[i][1], ny = res.T[i][0], x0 = res.C[i][0] + nx * lat, y0 = res.C[i][1] + ny * lat, h = sideH(i, sd, e, x0, y0); if (h == null) continue;
      const r = (res.sideBands ? 0.9 : 1) * (0.07 + Math.pow(hashU(i, sd, 313), 2.0) * 0.32), b = rk.v.length, rot = hashU(i, sd, 314) * 6.28, j = k => 0.75 + 0.5 * hashU(i * 7 + k, sd, 315);
      [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 0.7], [0, 0, -0.5]].forEach(([X, Y, Z], k) => { const f = r * j(k), cx = X * Math.cos(rot) - Y * Math.sin(rot), cy = X * Math.sin(rot) + Y * Math.cos(rot); rk.v.push([x0 + cx * f, y0 + cy * f, h - r * 0.25 + Z * f]); rk.uv.push([(X + 1) / 2, (Y + 1) / 2]); });
      [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]].forEach(([a, bb, cc]) => rk.f.push([b + a, b + bb, b + cc])); nr++; }
    // piedras sueltas en las cunetas (labio, fondo y bordo), más donde la cuneta es de piedra y en el lado de afuera de las curvas
    for (let i = 0; i < res.n; i++) for (const sd of [1, -1]) { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1]; if (!P || P.Dd <= 0.12) continue;
      const out = sd === -Math.sign(res.K[i] || 0) ? Math.min(1, Math.abs(res.K[i]) * 60) : 0, pr = 0.22 + 0.25 * out + (P.sl > 0.1 ? 0.15 : 0);
      for (let q = 0; q < 2; q++) { if (hashU(i * 3 + q, sd, 321) > pr) continue;
        const pts = P.pts, a = pts[1][0], b = pts[5][0], e = a + (b - a) * hashU(i * 3 + q, sd, 322); let k = 1; while (k < 5 && pts[k + 1][0] < e) k++;
        const t = (e - pts[k][0]) / Math.max(1e-3, pts[k + 1][0] - pts[k][0]), h = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, lat = sd * (res.W[i] / 2 + e), nx = -res.T[i][1], ny = res.T[i][0];
        const x0 = res.C[i][0] + nx * lat + res.T[i][0] * hashU(i, q, 323) * 2, y0 = res.C[i][1] + ny * lat + res.T[i][1] * hashU(i, q, 323) * 2, r = 0.05 + Math.pow(hashU(i * 3 + q, sd, 324), 2) * 0.16, bb = rk.v.length, rot = hashU(i, sd + q, 325) * 6.28, j = k2 => 0.7 + 0.6 * hashU(i * 11 + k2 + q, sd, 326);
        [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 0.6], [0, 0, -0.5]].forEach(([X, Y, Z], k2) => { const f = r * j(k2), cx = X * Math.cos(rot) - Y * Math.sin(rot), cy = X * Math.sin(rot) + Y * Math.cos(rot); rk.v.push([x0 + cx * f, y0 + cy * f, h - r * 0.3 + Z * f]); rk.uv.push([(X + 1) / 2, (Y + 1) / 2]); });
        [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]].forEach(([a1, b1, c1]) => rk.f.push([bb + a1, bb + b1, bb + c1])); nr++; } }
    // test82 (Claude 2/12, Lucas: "ramas en las cunetas"): palitos secos tirados en el fondo y el labio de la cuneta.
    { const br = { name: 'OBJECTS_ramas', mat: TEX.trunk ? 'trunk' : 'boulder', v: [], uv: [], f: [] }; let nb = 0;
      for (let i = 0; i < res.n; i += 2) for (const sd of [1, -1]) { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1]; if (!P || P.Dd <= 0.12) continue;
        if (hashU(i, sd, 331) > 0.16) continue;
        const pts = P.pts, a = pts[1][0], b = pts[5][0], e = a + (b - a) * hashU(i, sd, 332); let k = 1; while (k < 5 && pts[k + 1][0] < e) k++;
        const t = (e - pts[k][0]) / Math.max(1e-3, pts[k + 1][0] - pts[k][0]), h = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, lat = sd * (res.W[i] / 2 + e), nx = -res.T[i][1], ny = res.T[i][0];
        const x0 = res.C[i][0] + nx * lat, y0 = res.C[i][1] + ny * lat, L = 0.35 + hashU(i, sd, 333) * 0.9, rr = 0.012 + hashU(i, sd, 334) * 0.025, ang = hashU(i, sd, 335) * Math.PI, dz = (hashU(i, sd, 336) - 0.5) * 0.12;
        const ux = Math.cos(ang) * L / 2, uy = Math.sin(ang) * L / 2, px = -Math.sin(ang) * rr, py = Math.cos(ang) * rr, z = h + rr * 0.6, bb = br.v.length;
        br.v.push([x0 - ux - px, y0 - uy - py, z - dz], [x0 - ux + px, y0 - uy + py, z - dz], [x0 - ux, y0 - uy, z - dz + rr * 1.6], [x0 + ux - px, y0 + uy - py, z + dz], [x0 + ux + px, y0 + uy + py, z + dz], [x0 + ux, y0 + uy, z + dz + rr * 1.6]);
        br.uv.push([0, 0], [0.2, 0], [0.1, 0], [0, L], [0.2, L], [0.1, L]);
        [[0, 3, 5], [0, 5, 2], [2, 5, 4], [2, 4, 1], [1, 4, 3], [1, 3, 0]].forEach(([p, q, w]) => br.f.push([bb + p, bb + q, bb + w])); nb++; }
      if (nb) meshes.push(br); }
    // pozos (03/12): calcomanía oscura sobre cada hundimiento de RELIEF.POZOS (mismo lugar, misma forma)
    if (RELIEF.POZOS && RELIEF.POZOS.length) { const pz = { name: 'OBJECTS_pozos', mat: 'fade_pozo', v: [], uv: [], f: [] }; const hmax = res.total;
      for (const p of RELIEF.POZOS) { if (p.d < 0 || p.d > hmax) continue; let i = Math.max(0, Math.min(res.n - 2, Math.round(p.d / 2))); while (i > 0 && res.dist[i] > p.d) i--; while (i < res.n - 2 && res.dist[i + 1] <= p.d) i++; if (/^(ROAD|WET|SNOW|ICE|POWDER)/.test(String(res.SURF && res.SURF[Math.min(res.SURF.length - 1, i)] || ''))) continue; /* test290: la calcomanía del pozo es de ripio: sobre asfalto, nieve o hielo se veía pegada */
        const hw = res.W[i] / 2, ss = Math.max(-hw + 0.4, Math.min(hw - 0.4, p.s)), tx = res.T[i][0], ty = res.T[i][1], nx = -ty, ny = tx, cx = res.C[i][0] + tx * (p.d - res.dist[i]) + nx * ss, cy = res.C[i][1] + ty * (p.d - res.dist[i]) + ny * ss;
        const R2 = p.r * 1.12, ca = Math.cos(p.rot), sa = Math.sin(p.rot), b = pz.v.length, N = 10;
        for (let a = 0; a <= N; a++) for (let c = 0; c <= N; c++) { const u = a / N * 2 - 1, v = c / N * 2 - 1, lu = u * R2 * p.el, lv = v * R2, du = lu * ca - lv * sa, dv2 = lu * sa + lv * ca;
          const x = cx + tx * du + nx * dv2, y = cy + ty * du + ny * dv2, sl = ss + dv2, dl = p.d + du; let h = res.surfH ? res.surfH(i, sl) : res.hs[i] + res.SL[i] * sl;
          try { h += RELIEF.at(dl, sl, hw, { hum: 0.3, hollow: 0, forest: 0, K: res.K[i] || 0, G: 0, BZ: 0 }); } catch (e) { }
          pz.v.push([x, y, h + 0.012]); pz.uv.push([a / N, c / N]); }
        for (let a = 0; a < N; a++) for (let c = 0; c < N; c++) { const q = b + a * (N + 1) + c; pz.f.push([q, q + N + 1, q + 1], [q + 1, q + N + 1, q + N + 2]); } }
      if (pz.f.length) { meshes.push(pz); if (!TEX.fade_pozo) TEX.fade_pozo = fadeCanvas('fade_pozo'); } }
    // montículos de tierra y piedra a los costados (03/12, Lucas): restos de la motoniveladora, cada ~30 m de un lado u otro,
    // del lado de afuera de la cuneta (o del borde si no hay cuneta). Cúpula irregular apoyada en el terreno.
    { const mo = { name: 'OBJECTS_monticulos', mat: 'loose', v: [], uv: [], f: [] }; let nm = 0;
      for (let i = 10; i < res.n - 10; i += 3) for (const sd of [1, -1]) { if (hashU(i, sd, 601) > 0.1) continue;
        const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1], eo = P && P.Dd > 0.12 ? P.pts[Math.max(0, P.pts.length - 3)][0] : 0.4, e = eo + 0.4 + hashU(i, sd, 602) * 1.6;
        const R0 = 0.9 + hashU(i, sd, 603) * 1.4, Hm = 0.22 + hashU(i, sd, 604) * 0.5, el = 1.3 + hashU(i, sd, 605) * 1.2, nx = -res.T[i][1], ny = res.T[i][0], tx = res.T[i][0], ty = res.T[i][1];
        const lat = sd * (res.W[i] / 2 + e + R0 * 0.6), cx = res.C[i][0] + nx * lat, cy = res.C[i][1] + ny * lat, b = mo.v.length, NA = 12, NR = 4;
        for (let rr = 0; rr <= NR; rr++) for (let a = 0; a < (rr ? NA : 1); a++) { const f = rr / NR, an = a / NA * 6.2832, j = 0.8 + 0.4 * hashU(i * 31 + a, rr + sd * 7, 606);
          const lx = Math.cos(an) * R0 * el * f * j, ly = Math.sin(an) * R0 * f * j, x = cx + tx * lx + nx * ly, y = cy + ty * lx + ny * ly, g = sideH(i, sd, e + ly * sd, x, y);
          const hz = Hm * Math.cos(f * Math.PI / 2) ** 1.3 * (0.85 + 0.3 * hashU(i * 17 + a, rr, 607)) - (rr === NR ? 0.08 : 0);
          mo.v.push([x, y, g + hz]); mo.uv.push([x / 4, y / 4]); }
        for (let a = 0; a < NA; a++) mo.f.push([b, b + 1 + a, b + 1 + (a + 1) % NA]);
        for (let rr = 1; rr < NR; rr++) for (let a = 0; a < NA; a++) { const q0 = b + 1 + (rr - 1) * NA, q1 = b + 1 + rr * NA, a1 = (a + 1) % NA; mo.f.push([q0 + a, q1 + a, q1 + a1], [q0 + a, q1 + a1, q0 + a1]); }
        nm++; }
      if (nm) { meshes.push(mo); log(`Montículos de tierra a los costados: ${nm}. Pozos en la ruta: ${(RELIEF.POZOS || []).length}.`, 'ok'); } }
    // test87 (Claude 2/12, Lucas: "que no se note la línea del pasto a la cuneta, que se vaya difuminando"):
    // franja de 1,4 m centrada en el borde de afuera de la cuneta con pasto en "dedos" que entran en la tierra (alfa con ruido).
    // 03/12: apagada. Se veía como una franja verde oscura (otra "línea"); la transición ahora la hacen la pared mezclada
    // (taludMix) y las matas sueltas. Para volver a probarla: PASTOBORDE = true.
    const PASTOBORDE = false;
    if (PASTOBORDE) { const pb = { name: 'OBJECTS_pastoborde', mat: 'fade_pastoborde', v: [], uv: [], f: [] }; let np = 0;
      for (const sd of [1, -1]) { let prev = null;
        for (let i = 0; i < res.n; i++) { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1];
          const eo = P && P.pts && P.pts.length ? P.pts[Math.max(0, P.pts.length - 3)][0] : (res.EX || 1.2) /* test89: borde real del pasto (los 2 últimos puntos son el empalme con el terreno, ~10 m afuera) */, nx = -res.T[i][1], ny = res.T[i][0], row = [];
          for (const f of [-0.7, -0.35, 0, 0.35, 0.7]) { const e = Math.max(0.05, eo + f), lat = sd * (res.W[i] / 2 + e), x = res.C[i][0] + nx * lat, y = res.C[i][1] + ny * lat, h = sideH(i, sd, e, x, y);
            row.push(h == null ? null : [x, y, h + 0.05]); }
          if (row.some(p => !p)) { prev = null; continue; }
          const b = pb.v.length; row.forEach((p, k) => { pb.v.push(p); pb.uv.push([sd > 0 ? k / 4 : 1 - k / 4, res.dist[i] / 8]); });
          if (prev != null) for (let k = 0; k < 4; k++) { const a0 = prev + k, a1 = prev + k + 1, b0 = b + k, b1 = b + k + 1; pb.f.push([a0, b0, b1], [a0, b1, a1], [a0, b1, b0], [a0, a1, b1]); } // test88: dos caras (en test87 no se veía)
          prev = b; np++; } }
      if (np) meshes.push(pb); }
    if (nr) meshes.push(rk); // Etapa 7: con las bandas de Río Grande (sideBands) las piedras de costado son más chicas: las placas claras de 40 cm no están en las fotos
    // Etapa 5 · señales de curva (sólo en las curvas cerradas con banco): flechas rojas afuera, placas rayadas en la entrada y la salida, balizas amarillas
    if (o.autoObj && typeof CURVAS !== 'undefined' && CURVAS.list.length) { if (!TEX.senal) TEX.senal = makeSignTex(); const sg = { name: 'OBJECTS_senales', mat: 'senal', v: [], uv: [], f: [] }; let ns = 0;
      const step = res.dist[1] - res.dist[0], put = (d, sd, e, kind, faceBack) => { const i = Math.max(0, Math.min(res.n - 1, Math.round(d / step))), P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1];
          const ee = e + (P && P.Dd > 0.12 && P.pts.length > 6 ? P.pts[5][0] : 0), lat = sd * (res.W[i] / 2 + ee), nx = -res.T[i][1], ny = res.T[i][0], x0 = res.C[i][0] + nx * lat, y0 = res.C[i][1] + ny * lat, h = sideH(i, sd, ee, x0, y0); if (h == null) return;
          const tx = res.T[i][0], ty = res.T[i][1], W2 = kind === 3 ? 0.13 : kind === 2 ? 0.2 : 0.3, H0 = kind === 3 ? 0.75 : kind === 2 ? 0.55 : 0.85, H1 = H0 + (kind === 3 ? 0.32 : kind === 2 ? 0.5 : 0.6), u0 = kind / 4 + 0.003, u1 = (kind + 1) / 4 - 0.003;
          // placa mirando a los autos que llegan (perpendicular al camino, un poco girada hacia la calzada)
          const ax = -ty, ay = tx, b = sg.v.length; sg.v.push([x0 - ax * W2, y0 - ay * W2, h + H0], [x0 + ax * W2, y0 + ay * W2, h + H0], [x0 + ax * W2, y0 + ay * W2, h + H1], [x0 - ax * W2, y0 - ay * W2, h + H1]);
          sg.uv.push([u0, 0.13], [u1, 0.13], [u1, 0.99], [u0, 0.99]); sg.f.push([b, b + 2, b + 1], [b, b + 3, b + 2]);
          { const bb = sg.v.length, ox = tx * 0.012, oy = ty * 0.012; for (let q = 0; q < 4; q++) { const P0 = sg.v[b + q]; sg.v.push([P0[0] + ox, P0[1] + oy, P0[2]]); } sg.uv.push([0.1, 0.03], [0.4, 0.03], [0.4, 0.09], [0.1, 0.09]); sg.f.push([bb, bb + 1, bb + 2], [bb, bb + 2, bb + 3]); } // dorso gris de chapa
          const pw = 0.035, c = sg.v.length; for (const [ox, oy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { sg.v.push([x0 + ox * pw - tx * 0.02, y0 + oy * pw - ty * 0.02, h - 0.15], [x0 + ox * pw - tx * 0.02, y0 + oy * pw - ty * 0.02, h + H1]); sg.uv.push([u0 + 0.01, 0.02], [u0 + 0.01, 0.1]); }
          for (let k = 0; k < 4; k++) { const a = c + k * 2, b2 = c + ((k + 1) % 4) * 2; sg.f.push([a, b2, b2 + 1], [a, b2 + 1, a + 1]); } ns++; };
      for (const cv of CURVAS.list) { if (!(cv.b0 > 0.05)) continue; const so = cv.sideOut, len = cv.d1 - cv.d0, nch = Math.max(3, Math.min(7, Math.round(len / 12)));
        for (let k = 0; k < nch; k++) put(cv.d0 + (k + 0.5) / nch * len, so, 0.6, so > 0 ? 1 : 0);       // flechas: afuera, apuntan hacia donde dobla
        put(cv.d0 - 12, so, 0.35, 2); put(cv.d1 + 6, -so, 0.35, 2); put(cv.dA, -so, 0.3, 2);           // placas rayadas en la entrada, adentro y la salida
        for (let d = cv.d0 - 30; d < cv.d1 + 30; d += 25) put(d, -so, 0.45, 3); }                      // balizas amarillas del lado de adentro
      if (ns) { meshes.push(sg); log(`Señales de curva (fotos 6885/6887): ${ns} (flechas, placas rayadas y balizas).`); } }
    if (cnt) { meshes.push(m); log(`Costados (catálogo de fotos de Ushuaia, mismo bioma): ${[...used].map(k => SIDECAT.TYPES[k].name.toLowerCase()).join(', ')}. ${cnt.toLocaleString()} matas de pasto 3D (sin choque), ${nr.toLocaleString()} piedras sueltas en las lomas y taludes, montículos y piedras semienterradas.${SIDECAT.above ? ` Arriba del límite del bosque (~${Math.round(SIDECAT.tl)} m): ${(SIDECAT.above / 1000).toFixed(2)} km de costado de roca y tierra (generado, sin fotos de esa altura).` : ''}`, 'ok'); }
  }
  let OCC = [];
  if (B.mode === 'route' && o.objects) {
    try { const ob = await buildObjects(B, Object.assign({}, o, { CARVE }), res, ter, wallCounter); meshes.push(...ob.meshes); OCC = ob.occupied; } catch (e) { log('No se pudieron generar los objetos: ' + e.message, 'err'); }
  }
  if (B.mode === 'route' && $('#horizonte') ? $('#horizonte').checked : B.mode === 'route') { try { await buildHorizon(B, o, res, ter, meshes); } catch (e) { log('Horizonte: ' + e.message, 'err'); console.error(e); } }
  let tr = null;
  if (o.veg) {
    log('Plantando vegetación…'); await tick();
    const SP = { wood: 3.6, scrub: 11, wetland: 12, grass: 70, urban: 28, farmland: 150, rock: 70, none: 90 };
    const frac = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
    // Fase 2: semilla estable por tramo (lat/lon del centro) y evidencia fotográfica del piloto Aguas Blancas.
    // Sólo se usa la proyección que ya existe en S.base; no se lee GeoTIFF ni se toca el motor de elevación.
    const v0 = Math.sin((B.lat0 || 0) * 127.1 + (B.lon0 || 0) * 311.7) * 43758.5453;
    const vegSeed = Math.abs(Math.floor(v0)) % 2147483647;
    const abC = B.P && typeof B.P.fwd === 'function' ? B.P.fwd(PHOTOMAT.CENTER[0], PHOTOMAT.CENTER[1]) : null;
    const vegCtx = { centro: abC, radio: PHOTOMAT.RADIUS, fotos: AB_REF.photos };
    const vegEvid = (x, y) => VEGCLASS.evidence(x, y, vegCtx);
    TEX.leaves = makeLeafAtlas(($('#season') && $('#season').value) || 'summer'); leafVariants(($('#season') && $('#season').value) || 'summer'); if (PV.mats && PV.mats.leaves && PV.mats.leaves.map) { PV.mats.leaves.map.image = TEX.leaves; PV.mats.leaves.map.needsUpdate = true; }
    tr = await Core.buildTrees({ season: ($('#season') && $('#season').value) || 'summer',
      trunkDist: o.treeHit ? 30 : 0, wallCounter, clear: o.treeClear, leafVar: true, logs: !!o.autoObj, lean: o.treeLean || 0, windAz: 0 /* viento del oeste: copas hacia el este (+x) */,
      // 09/12: castores — árboles muertos en pie, troncos caídos y claros SOLO en bosque a <35 m de agua o mallín del mapa
      castorAt: o.castor > 0 ? ((memo) => (x, y) => { const key = Math.round(x / 10) + ',' + Math.round(y / 10); if (memo.has(key)) return memo.get(key); if (B.landAt(x, y) !== 'wood') { memo.set(key, 0); return 0; } let w = 0; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; for (const r of [12, 25, 35]) { const l = B.landAt(x + Math.cos(a) * r, y + Math.sin(a) * r); if (l === 'water' || l === 'wetland') { w = Math.max(w, 1 - r / 45); } } } const r0 = w * (o.castor >= 2 ? 0.8 : 0.4); memo.set(key, r0); return r0; })(new Map()) : null,
      // Fase 2: grilla menos alineada y franja del camino con claros (evita "paredes" de arbustos).
      seed: vegSeed, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55,
      // VEG-01 (13/12): límite del bosque (el mismo SIDECAT.treeline que usan costados y horizonte), solo en proyectos nuevos
      // (S.patronesV2): una pista guardada antes conserva sus árboles.
      treeline: S.patronesV2 !== false && Number.isFinite(B.lat0) ? { tl: SIDECAT.treeline(B.lat0), h0: B.h0 || 0 } : null,
      ter, bbox: B.bbox, res: o.res, segs: res.segs, base: 3, maxTrees: o.density <= 0 ? 0 : ({ 0.5: 30000, 1: 60000, 1.8: 100000 }[o.density] || 60000),
      spacingAt: (x, y) => { if (CARVE && CARVE(x, y) > 0.3) return 0; if (res && res.accessPts && res.accessPts.some(a => Math.abs(a.x - x) < a.r && Math.abs(a.y - y) < a.r)) return 0; if (obCleared(x, y)) return 0; if (OCC.some(q => Math.abs(q.c[0] - x) < q.R && Math.abs(q.c[1] - y) < q.R)) return 0; const sp = SP[B.landAt(x, y)]; return sp && o.density > 0 ? sp / Math.sqrt(o.density) : 0; }, // densidad 0 = sin árboles (estepa)
      kindAt: (x, y, h) => {
        const lc = B.landAt(x, y); if (lc === 'wetland') return 2;
        const alt = h + B.h0, r = frac(x, y);
        let pine = o.forest === 'broad' ? 0.03 : o.forest === 'pine' ? 0.9 : B.lat0 < -45 ? 0.02 /* Patagonia sur: lenga, ñire y guindo, casi sin coníferas */ : alt > 1800 ? 0.9 : alt > 900 ? 0.55 : lc === 'wood' ? 0.25 : 0.1;
        // Evidencia confirmada de lenga en el piloto: descarta conífera en ese sector (no inventa especies nuevas).
        const ev = vegEvid(x, y); if (ev.nivel === 'identificada' && ev.tipo === 'lenga') pine = 0;
        return r < pine ? 0 : ((lc === 'grass' || lc === 'none') && r > 0.75) || (lc === 'scrub' && r > 0.5) ? 2 : 1;
      },
    }, p => { $('#prog').textContent = `Vegetación ${(p * 100).toFixed(0)}%`; });
    meshes.push(...tr.meshes);
    // (instancias BIB ya van en S.result.bibInstancias, combinadas con rk)
    if (tr.trunks) log(`${tr.trunks.toLocaleString()} árboles cerca del camino con tronco sólido (se choca).`);
    { const tris = tag => tr.meshes.filter(m => m.name.startsWith('TREES_' + tag)).reduce((q, m) => q + m.f.length, 0);
      log(`Bosque 3D: ${tr.n3d.toLocaleString()} árboles con tronco, ramas y racimos con volumen (hasta 40 m del camino), ${tr.nSimple.toLocaleString()} en 3D simplificado (hasta 200 m), ${tr.nShrub.toLocaleString()} arbustos con tallos y ${tr.nLogs} troncos caídos. Lejos (más de 320 m de la cámara) quedan láminas livianas, que a esa distancia no se distinguen. Assetto Corsa cambia de nivel solo con la distancia (lodIn/lodOut).`);
    if (tr.nSobreLimite || tr.nFranja) log(`Límite del bosque (~${Math.round(SIDECAT.treeline(B.lat0))} m s. n. m.): sin árboles por encima; ${tr.nFranja.toLocaleString()} árboles más bajos y ralos en la franja de transición.`);
      log(`Control de calidad del bosque: troncos 3D ✓ · copas de racimos en varias direcciones ✓ · árboles de láminas visibles a menos de 320 m: ${tr.planesNear ? tr.planesNear + ' (de cerca se ven planos; no es un error)' : 'ninguno ✓'} · triángulos: cerca ${(tris('A0') / 1e3).toFixed(0)} mil, media ${((tris('A1') + tris('B1')) / 1e3).toFixed(0)} mil, lejos ${((tris('A2') + tris('B2') + tris('C2')) / 1e3).toFixed(0)} mil.`, tr.planesNear ? 'warn' : 'ok'); } // 10/12: aviso, no error (los usuarios lo leían como falla)
    log(`Vegetación: ${tr.count.toLocaleString()} árboles${tr.candidates > tr.count ? ' (se alcanzó el máximo; bajá la densidad o achicá la zona para más detalle)' : ''}.`);
    { const citadas = AB_REF.photos.filter(p => p.status === 'confirmada' && VEGCLASS.foto(p) && VEGCLASS.foto(p).nivel === 'identificada').length;
      const p0 = S.base.pts && S.base.pts[0];
      const usaAB = !!(abC && p0 && ((p0[0] - abC[0]) ** 2 + (p0[1] - abC[1]) ** 2 <= PHOTOMAT.RADIUS ** 2));
      log(`Clasificación de vegetación: ${citadas} fotos confirmadas citan lenga; ${usaAB ? 'servicio de evidencia para este tramo (radio ' + (PHOTOMAT.RADIUS / 1000) + ' km)' : 'este tramo queda fuera del piloto Aguas Blancas: sin evidencia fotográfica local'}. Tipos estimados = OSM/satélite; el resto es procedural. Detalle en VEGETACION.txt del ZIP.`); }
  }
  if (typeof globalThis !== 'undefined') globalThis.AGUA_RES = res; // charcos a mano: se amoldan a la superficie real (camino, cuneta, talud)
  if (B.mode === 'route' && S.placed.length) { const pm = obMeshes(B, ter, meshes); meshes.push(...pm); log(`Objetos puestos a mano: ${obStats()}.`); }
  if (B.mode === 'route' && typeof aguaMeshes === 'function') { try { meshes.push(...aguaMeshes(B, res)); } catch (e) { log('Agua: ' + e.message, 'warn'); } } // noche 07/12: charcos en cunetas, huellas y pozos
  if (B.mode === 'route' && res.zone) {
    // decode() puede quedar pendiente para siempre en algunos navegadores (p. ej. imagen ya
    // cargada desde caché): sin límite, la generación se cuelga en "Vegetación 40%" (reproducido
    // en prueba E2E). La imagen ya está completa (complete/naturalWidth), así que 2 s basta.
    try { await Promise.race([APITUR_EMBLEM.decode(), new Promise(r => setTimeout(r, 2000))]); } catch (e) { }
    TEX.banner = makeBannerTex(o.name); if (PV.mats) delete PV.mats.banner;
    meshes.push(...rallyProps(res, wallCounter));
  }
  const vcount = meshes.reduce((a, m) => a + m.v.length, 0), fcount = meshes.reduce((a, m) => a + m.f.length, 0);
  $('#prog').textContent = '';
  S.result = { o, meshes, spawnList, outline, length, P: B.P, h0: B.h0, bbox: B.bbox, ter, info, res, lat0: B.lat0, lon0: B.lon0, mode: B.mode, closed: B.closed, genId: ++EXPORT.genSeq, bibInstancias: [].concat(rk && rk.bibInstancias ? rk.bibInstancias : [], tr && tr.bibInstancias ? tr.bibInstancias : []) }; // Tarea B: instancias para la fusión en el export (KN5 + RBR)
  // un checkpoint KN5 de una generación anterior ya no sirve: se descarta para liberar la RAM que ocupa
  if (EXPORT.checkpoint && EXPORT.checkpoint.genId !== S.result.genId) { exportClearCheckpoint(); log('Se descartó el checkpoint KN5 anterior: corresponde a otra generación.', 'err'); }
  try { renderPhotoMatPanel(); } catch (e) { console.warn(e); }
  await showPreview(S.result, keepCam);
  $('#editor').style.display = B.mode === 'route' ? '' : 'none';
  if (B.mode === 'route') { drawProfile(); drawHeat(); renderCrit(); renderEdits(); drawSel(); renderNotes(); edRefresh(); }
  $('#zipBtn').style.display = 'block'; $('#dl').style.display = 'none'; if (PACK.items.length && !PACK.on) log('Ojo: tenés la biblioteca de texturas cargada pero apagada ("Usar el pack"): la pista sale con las texturas internas.', 'err');
  log(`Listo en ${((performance.now() - t0) / 1000).toFixed(1)} s · ${(length / 1000).toFixed(2)} km · ${vcount.toLocaleString()} vértices, ${fcount.toLocaleString()} triángulos.`, 'ok');
  try { if (typeof CHEQ !== 'undefined') S.lastCheck = CHEQ.report({ meshes, res }); } catch (e) { console.warn('chequeo', e); }
}

// ---------- Validación del tramo contra los datos de elevación (antes de exportar) ----------
// Compara el camino generado con la altura medida (modelo de elevación o GPS), detecta anomalías y las clasifica:
// medición confirmada · posible error de medición · interpolación/suavizado · corregido a mano · desconocido.
// No modifica nada: las alturas medidas (res.raw) y las ediciones (S.edits) quedan separadas.
const VALID = {
  TH: { quiebre: 0.22, pend: 0.18, desvio: 2.0, pico: 3.0, peralte: 0.08, ancho: 0.5, piso: 0.06 },
  CLS: { conf: 'medición confirmada', err: 'posible error de medición', interp: 'interpolación / suavizado', manual: 'corregido a mano', unk: 'desconocido' },
  editRanges() {
    return (S.edits || []).map(e => {
      if (e.kind === 'profile' && e.pts && e.pts.length) { const ds = e.pts.map(p => p.d); return [Math.min(...ds) - 30, Math.max(...ds) + 30, e.kind]; }
      if (e.d0 != null) return [e.d0 - (e.f0 || e.r || 30), (e.d1 != null ? e.d1 : e.d0) + (e.f1 || e.r || 30), e.kind];
      if (e.d != null) { const L = e.len || e.r || 20; return [e.d - L - 5, e.d + L + (e.land || 0) + 5, e.kind]; }
      return null; }).filter(Boolean);
  },
  run(R) {
    const r = R.res, B = S.base, n = r.n, D = r.dist, raw = r.raw, h = r.hs, T = this.TH, C = this.CLS; if (!r || !raw || !h) return null;
    const edits = this.editRanges(), editAt = d => { const e = edits.find(q => d >= q[0] && d <= q[1]); return e ? e[2] : null; };
    const ll = i => B.P.inv(r.C[i][0], r.C[i][1]), FOR = r.FOR || [], gnd = typeof obGround === 'function' ? obGround(R.ter) : null;
    const step = n > 1 ? D[1] - D[0] : 2, W5 = Math.max(1, Math.round(5 / step)), W10 = Math.max(1, Math.round(10 / step));
    const pts = [], add = (i, type, cls, val, why) => pts.push({ i, d: D[i], type, cls, val, why });
    // procedencia y confianza de cada punto
    const src = {}, conf = { alta: 0, media: 0, baja: 0 };
    let nan = 0; for (let i = 0; i < n; i++) { if (!isFinite(raw[i])) nan++; const [la, lo] = ll(i), k = DEM.sourceAt ? DEM.sourceAt(la, lo) : 'Copernicus GLO-30'; src[k] = (src[k] || 0) + 1;
      const cu = DEM.custom.find(q => q.name === k); conf[cu ? (cu.resM <= 1.5 ? 'alta' : cu.resM <= 6 ? 'media' : 'baja') : 'baja']++; }
    const med = (A, i, w) => { const v = []; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (j !== i && isFinite(A[j])) v.push(A[j]); v.sort((a, b) => a - b); return v.length ? v[v.length >> 1] : A[i]; };
    const grade = (A, i) => { const a = Math.max(0, i - W5), b = Math.min(n - 1, i + W5); return (A[b] - A[a]) / ((D[b] - D[a]) || 1); };
    let sumDev = 0, maxDev = 0, maxDevD = 0, sumGd = 0, nG = 0, maxGd = 0;
    for (let i = 0; i < n; i++) {
      const dv = h[i] - raw[i], ad = Math.abs(dv), ed = editAt(D[i]);
      if (isFinite(dv)) { sumDev += ad; if (ad > maxDev) { maxDev = ad; maxDevD = D[i]; } }
      const gh = grade(h, i), gr = grade(raw, i); if (isFinite(gr)) { const g = Math.abs(gh - gr); sumGd += g; nG++; if (g > maxGd) maxGd = g; }
      // 1) dato con pico aislado (radar sobre árboles, error del modelo)
      const pk = raw[i] - med(raw, i, 4); if (Math.abs(pk) > T.pico) add(i, 'pico en el dato de elevación', C.err, pk, FOR[i] > 0.4 && pk > 0 ? 'en zona de bosque: el modelo de superficie puede estar midiendo la copa de los árboles' : 'se aparta de sus vecinos más de ' + T.pico + ' m');
      // 2) desvío del camino respecto del dato
      if (ad > T.desvio) add(i, 'desvío respecto del dato', ed ? C.manual : FOR[i] > 0.4 && dv < 0 ? C.err : C.interp, dv,
        ed ? `edición «${ed}» en este sector` : FOR[i] > 0.4 && dv < 0 ? 'el camino quedó más bajo que el dato en el bosque: probable altura de árboles en el modelo (DSM)' : 'el perfil suavizado/terraplén se aparta del dato');
      // 3) quiebre brusco del perfil (cambio de pendiente fuerte en 2 puntos)
      if (i > 0 && i < n - 1) { const q = h[i + 1] - 2 * h[i] + h[i - 1], qr = raw[i + 1] - 2 * raw[i] + raw[i - 1];
        if (Math.abs(q) > T.quiebre) add(i, q < 0 ? 'quiebre de cresta' : 'quiebre de hondonada', ed ? C.manual : Math.abs(qr) > Math.abs(q) * 0.6 ? C.conf : C.unk, q / step, ed ? `edición «${ed}»` : `cambio de pendiente de ${(Math.abs(q) / step * 100).toFixed(0)} % en ${step.toFixed(0)} m`); }
      // 4) pendiente fuerte (no se corrige sola: si el dato también la tiene, es real)
      if (Math.abs(gh) > T.pend) add(i, 'pendiente fuerte', ed ? C.manual : Math.abs(gr) > Math.max(0.35, Math.abs(gh) * 1.6) ? C.err : Math.abs(gr) >= Math.abs(gh) * 0.8 ? C.conf : C.interp, gh, `${(gh * 100).toFixed(0)} % (el dato dice ${(gr * 100).toFixed(0)} %)` + (Math.abs(gr) > Math.max(0.35, Math.abs(gh) * 1.6) ? ': el dato tiene un escalón que el camino no sigue' : ''));
      // 5) peralte / pendiente transversal fuerte
      if (r.SL && Math.abs(r.SL[i]) > T.peralte) add(i, 'peralte fuerte', ed === 'bank' ? C.manual : C.unk, r.SL[i], `${(r.SL[i] * 100).toFixed(1)} % de pendiente transversal (estimada: no hay medición del borde)`);
      // 6) ancho que salta
      if (i < n - 1 && r.W && Math.abs(r.W[i + 1] - r.W[i]) > T.ancho) add(i, 'cambio brusco de ancho', ed === 'width' ? C.manual : C.unk, r.W[i + 1] - r.W[i], `${r.W[i].toFixed(1)} → ${r.W[i + 1].toFixed(1)} m`);
      // 7) terreno y camino que no coinciden (camino flotando o terreno tapándolo)
      // (debajo de la calzada el terreno se baja a propósito: lo que importa es que no asome por encima)
      if (gnd && i % 2 === 0) for (const f of [0, -0.45, 0.45]) { const hw = (r.W ? r.W[i] : 6) / 2 * f, x = r.C[i][0] - r.T[i][1] * hw, y = r.C[i][1] + r.T[i][0] * hw, g = gnd(x, y), hr = h[i] + (r.SL ? r.SL[i] * hw : 0);
        if (g != null && g > hr + T.piso) { add(i, 'terreno atraviesa el camino', C.unk, g - hr, `el terreno asoma ${((g - hr) * 100).toFixed(0)} cm sobre la calzada`); break; } }
    }
    // agrupar en zonas (mismo tipo, a menos de 12 m)
    const zones = []; pts.sort((a, b) => a.type < b.type ? -1 : a.type > b.type ? 1 : a.d - b.d);
    for (const p of pts) { const z = zones[zones.length - 1];
      if (z && z.type === p.type && p.d - z.d1 <= 12) { z.d1 = p.d; z.n++; if (Math.abs(p.val) > Math.abs(z.val)) { z.val = p.val; z.why = p.why; z.cls = p.cls; z.i = p.i; } }
      else zones.push({ type: p.type, cls: p.cls, d0: p.d, d1: p.d, n: 1, val: p.val, why: p.why, i: p.i }); }
    // Fase 3: calzadas que se pisan (Core.calzadasSePisan → r.avisosTrazado). Zona para revisar con su texto; no bloquea la exportación.
    const idx = d => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (D[m] <= d) a = m; else b = m; } return Math.abs(D[b] - d) < Math.abs(D[a] - d) ? b : a; };
    for (const z of r.avisosTrazado || []) zones.push({ type: 'calzadas que se pisan', cls: C.unk, d0: z.d0, d1: z.d1, n: 1, val: z.solape, why: z.texto, i: idx(z.d0) });
    zones.sort((a, b) => a.d0 - b.d0); zones.forEach(z => { z.ll = ll(z.i); });
    const len = edits.reduce((a, e) => a + Math.max(0, e[1] - e[0]), 0), W = r.W ? Array.from(r.W) : [], SL = r.SL ? Array.from(r.SL).map(Math.abs) : [];
    const rep = { n, step, total: r.total, src, conf, nan, spikesFixed: DEM.spikes || 0, devMean: sumDev / n, devMax: maxDev, devMaxD: maxDevD, gradeDevMean: nG ? sumGd / nG : 0, gradeDevMax: maxGd,
      crossMean: SL.length ? SL.reduce((a, b) => a + b, 0) / SL.length : 0, crossMax: SL.length ? Math.max(...SL) : 0, wMin: W.length ? Math.min(...W) : 0, wMax: W.length ? Math.max(...W) : 0, wMean: W.length ? W.reduce((a, b) => a + b, 0) / W.length : 0,
      edits: (S.edits || []).length, editLen: len, zones, byCls: {} };
    for (const z of zones) rep.byCls[z.cls] = (rep.byCls[z.cls] || 0) + 1;
    return rep;
  },
  text(rep) {
    if (!rep) return 'Sin datos para validar.';
    const pc = (a) => (a / rep.n * 100).toFixed(0) + ' %', f = (v, k = 2) => v.toFixed(k);
    return ['VALIDACIÓN DEL TRAMO CONTRA LOS DATOS DE ELEVACIÓN', '',
      `Largo: ${(rep.total / 1000).toFixed(2)} km · ${rep.n} puntos del eje cada ${f(rep.step, 1)} m`,
      `Procedencia de la altura: ${Object.entries(rep.src).map(([k, v]) => `${k} ${pc(v)}`).join(' · ')}`,
      `Confianza: alta ${pc(rep.conf.alta)} · media ${pc(rep.conf.media)} · baja ${pc(rep.conf.baja)} (baja = modelo de 30 m: no mide cunetas, bordes ni baches)`,
      `Sin dato: ${rep.nan} puntos · picos del modelo corregidos al descargar: ${rep.spikesFixed}`,
      '', 'Camino generado vs. dato medido (el dato original no se modifica; las ediciones se guardan aparte):',
      `  desvío de altura: promedio ${f(rep.devMean)} m · máximo ${f(rep.devMax)} m (km ${(rep.devMaxD / 1000).toFixed(2)})`,
      `  desvío de pendiente longitudinal (en 10 m): promedio ${f(rep.gradeDevMean * 100, 1)} % · máximo ${f(rep.gradeDevMax * 100, 1)} %`,
      `  pendiente transversal (bombeo/peralte): promedio ${f(rep.crossMean * 100, 1)} % · máximo ${f(rep.crossMax * 100, 1)} % — estimada, no medida`,
      `  ancho: ${f(rep.wMin, 1)}–${f(rep.wMax, 1)} m (promedio ${f(rep.wMean, 1)} m) — estimado salvo donde se midió en el satélite o se editó`,
      `  correcciones manuales: ${rep.edits} (${(rep.editLen / 1000).toFixed(2)} km afectados)`,
      '', `ZONAS PARA REVISAR: ${rep.zones.length} — ${Object.entries(rep.byCls).map(([k, v]) => `${v} ${k}`).join(' · ') || 'ninguna'}`,
      ...rep.zones.map(z => `  km ${(z.d0 / 1000).toFixed(3)}–${(z.d1 / 1000).toFixed(3)} · ${z.type} · [${z.cls}] · ${z.why} · ${z.ll[0].toFixed(5)}, ${z.ll[1].toFixed(5)}`),
      '', 'Umbrales: ' + Object.entries(this.TH).map(([k, v]) => `${k} ${v}`).join(' · '),
      'Nada de esto se corrige solo: las pendientes fuertes y quiebres que el dato también muestra son reales y se dejan.'].join('\n');
  },
  layer: null, last: null,
  show(rep) {
    this.last = rep; const el = $('#valOut'); if (this.layer) { this.layer.remove(); this.layer = null; }
    if (!rep) { if (el) el.textContent = ''; return; }
    const col = { [this.CLS.conf]: '#3b82f6', [this.CLS.err]: '#e11d48', [this.CLS.interp]: '#f59e0b', [this.CLS.manual]: '#8b5cf6', [this.CLS.unk]: '#6b7280' };
    if (typeof L !== 'undefined' && L.layerGroup && L.circleMarker) { this.layer = L.layerGroup(rep.zones.map(z => { const m = L.circleMarker(z.ll, { radius: 6, color: '#111', weight: 1, fillColor: col[z.cls] || '#999', fillOpacity: 0.9 }); if (m.bindTooltip) m.bindTooltip(`km ${(z.d0 / 1000).toFixed(2)} · ${z.type} · ${z.cls}`); return m; })); this.layer.addTo(map); }
    if (!el) return;
    const head = `<b>${rep.zones.length} zonas para revisar</b> · desvío medio ${rep.devMean.toFixed(2)} m, máx. ${rep.devMax.toFixed(2)} m · ${Object.entries(rep.byCls).map(([k, v]) => `<span style="color:${col[k]}">●</span> ${v} ${k}`).join(' · ')}`;
    el.innerHTML = head + `<div style="max-height:180px;overflow:auto;margin-top:4px">${rep.zones.map((z, k) => `<div class="valz" data-k="${k}" style="cursor:pointer;padding:2px 0;border-bottom:1px solid #8882"><span style="color:${col[z.cls]}">●</span> km ${(z.d0 / 1000).toFixed(2)} · ${z.type} · <i>${z.cls}</i><br><small>${z.why}</small></div>`).join('')}</div>`;
    el.querySelectorAll('.valz').forEach(d => d.onclick = () => { const z = rep.zones[+d.dataset.k]; if (map.setView) map.setView(z.ll, 17); });
  },
};
$('#valBtn') && ($('#valBtn').onclick = () => { if (!S.result) return; const rep = VALID.run(S.result); VALID.show(rep); if ($('#valOk')) $('#valOk').checked = false; log(`Validación: ${rep ? rep.zones.length + ' zonas para revisar' : 'sin datos'}. Están marcadas en el mapa.`); });
async function exportPickZipHandle(slug) {
  if (!EXPORT.hasFSAccess()) return { handle: null, streamed: false, reason: 'unsupported' };
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: slug + '.zip',
      types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }],
    });
    return { handle, streamed: true, reason: 'ok' };
  } catch (e) {
    if (e && e.name === 'AbortError') return { handle: null, streamed: false, reason: 'cancelled' };
    return { handle: null, streamed: false, reason: 'error', error: e };
  }
}

async function runExportZip(opts) {
  const options = opts || {};
  if (!(await uiAssetsOk())) return;
  if (!S.result) return;
  if (typeof edPending === 'function' && edPending()) { log('Hay cambios del editor sin confirmar: tocá OK para aplicarlos o Cancelar para descartarlos, y después exportá.', 'err'); const b = $('#edBar'); if (b) { b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 1500); } return; }
  if (EXPORT.active) { EXPORT.abort('Exportación cancelada por el usuario'); return; }
  const slug = slugify(S.result.o.name);
  const btn = $('#zipBtn');
  btn.disabled = false; btn.textContent = 'Cancelar exportación';
  $('#prog').textContent = 'Preparando exportación…';
  let writer = null;
  let picked = { handle: null, streamed: false, reason: 'fallback' };
  // UX-04: la V2 marca el ZIP como listo con este registro (antes leía #dl, que en modo streaming queda oculto).
  // La huella se toma al EMPEZAR: si se cambia algo durante la exportación, el ZIP queda «de una versión anterior».
  const zipResult = S.result; let zipHuella = null; try { zipHuella = (window.UIV2 && typeof window.UIV2.huella === 'function') ? window.UIV2.huella() : null; } catch (e) { DIAG.registrar(e, 'huella del ZIP'); }
  try {
    EXPORT.begin('zip-export', (m) => { if (m.stage === 'kn5_blob' || m.stage === 'zip_done') console.log('[export]', m); });
    if (!options.reuseCheckpoint) picked = await exportPickZipHandle(slug);
    if (picked.reason === 'cancelled') { log('Exportación cancelada antes de empezar.', 'err'); EXPORT.end(false, { reason: 'picker-cancelled' }); return; }
    if (!EXPORT.hasFSAccess()) log('Este navegador no soporta guardado streaming a disco (File System Access API). Se usará fallback en memoria para el ZIP; el KN5 se checkpoint-ea antes de empaquetar.', 'err');
    else if (picked.reason === 'error') log('No se pudo abrir guardado en disco: ' + (picked.error?.message || picked.reason) + '. Se usará fallback en memoria.', 'err');
    writer = new ZipStreamWriter();
    writer.onProgress = (p) => { if (p && p.name) $('#prog').textContent = `ZIP: ${p.entries} archivos · ${p.name}${p.done ? '' : ''}`; };
    if (EXPORT.active) EXPORT.active.writer = writer;
    await writer.init(picked.handle || null);
    EXPORT.mark('writer_ready', { streamed: !!writer.streamed, fallbackReason: picked.reason });
    exportSetStatus(writer.streamed ? 'Exportación en modo streaming a disco: el ZIP no se acumula completo en RAM.' : 'Exportación en fallback: el ZIP se arma en memoria; el KN5 queda checkpoint-eado antes del empaquetado.', !!EXPORT.checkpoint);

    const res = await buildZip(S.result, { writer, kn5Blob: options.kn5Blob, kn5Meta: options.kn5Meta, fileHandle: picked.handle || null });
    if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada');
    if (res.streamed) {
      $('#dl').style.display = 'none';
      log(`ZIP guardado en disco: ${slug}.zip (${(res.size / 1e6).toFixed(1)} MB).`, 'ok');
    } else {
      const a = $('#dl');
      if (a.href.startsWith('blob:')) URL.revokeObjectURL(a.href);
      window.__lastZipBlob = res.blob; /* Claude 7/12: el export automático sube el Blob directo (fetch del blob: URL fallaba) */ a.href = URL.createObjectURL(res.blob); a.download = slug + '.zip'; a.style.display = 'block';
      a.textContent = `Descargar ${a.download} (${(res.size / 1e6).toFixed(1)} MB)`;
      log(`ZIP listo en memoria (fallback): ${(res.size / 1e6).toFixed(1)} MB.`, 'ok');
    }
    // el botón queda visible: se puede volver a exportar el mismo resultado sin regenerar (hallazgo H1, Stage 5)
    EXPORT.end(true, { size: res.size, streamed: !!res.streamed });
    S.lastZip = { seq: (S.lastZip ? S.lastZip.seq : 0) + 1, at: Date.now(), nombre: slug + '.zip', size: res.size, streamed: !!res.streamed, result: zipResult, huella: zipHuella };
  } catch (e) {
    const aborted = EXPORT.isAborted() || /cancelad/i.test(e?.message || '');
    try { if (writer) await writer.abort(); } catch (_) { }
    EXPORT.end(false, { error: e?.message || String(e), aborted });
    if (aborted) log('Exportación cancelada. ' + (EXPORT.checkpoint?.kn5 ? 'El checkpoint KN5 se conserva para reanudar el ZIP.' : ''), 'err');
    else log('Error al empaquetar: ' + (e?.message || e) + (EXPORT.checkpoint?.kn5 ? ' El checkpoint KN5 se conserva; podés reanudar el ZIP sin regenerar.' : ''), 'err');
    exportUpdateRecovery();
  } finally {
    btn.disabled = false; btn.textContent = 'Preparar descarga (ZIP)';
    if (!EXPORT.isAborted()) $('#prog').textContent = '';
    if (S.result) $('#zipBtn').style.display = 'block';
  }
}

$('#zipBtn').onclick = () => runExportZip();
$('#exportResumeZip') && ($('#exportResumeZip').onclick = async () => {
  if (EXPORT.active) { log('Hay una exportación en curso: esperá a que termine o cancelala antes de reanudar.', 'err'); return; }
  const cp = EXPORT.checkpoint; if (!cp || !cp.kn5 || !S.result) { log('No hay checkpoint KN5 para reanudar.', 'err'); return; }
  if (!exportCheckpointMatches(cp.kn5Meta, S.result)) { log('El checkpoint KN5 no corresponde al resultado actual (otro nombre, otra generación, mallas cambiadas en el editor o salida invertida). Descartalo y exportá de nuevo.', 'err'); return; }
  await runExportZip({ reuseCheckpoint: true, kn5Blob: cp.kn5, kn5Meta: cp.kn5Meta });
});
$('#exportSaveKn5') && ($('#exportSaveKn5').onclick = () => exportSaveKn5Checkpoint());
$('#exportClearCheckpoint') && ($('#exportClearCheckpoint').onclick = () => exportClearCheckpoint());

// ---------- Análisis de agarre ----------
function gripAnalysis(r) {
  const n = r.n, g = 9.81, V = new Float32Array(n), CLS = new Uint8Array(n), GR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = r.closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = r.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    GR[i] = (r.hs[b] - r.hs[a]) / Math.max(2, (b - a + (b < a ? n : 0)) * 2);
  }
  const appr = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = 1; k <= 25; k++) { let j = i - k; if (r.closed) j = (j + n) % n; else if (j < 0) break; s += GR[j]; c++; } appr[i] = c ? s / c : GR[i]; }
  for (let i = 0; i < n; i++) {
    const mu = SURF[r.SURF[i]].mu, k = r.K[i], R = 1 / Math.max(Math.abs(k), 1e-4), sgn = k >= 0 ? 1 : -1;
    const tb = -r.SL[i] * sgn;
    let v = Math.sqrt(Math.max(0, g * R * (mu + tb) / Math.max(0.05, 1 - mu * tb))) * 3.6;
    v = Math.min(v, 230 * mu);
    v *= Math.max(0.55, Math.min(1, 1 + 2.5 * Math.min(0, appr[i])));
    V[i] = v; CLS[i] = v >= 110 ? 0 : v >= 70 ? 1 : v >= 45 ? 2 : 3;
  }
  const crit = [];
  const idx = [...Array(n).keys()].filter(i => V[i] < 70).sort((a, b) => V[a] - V[b]);
  for (const i of idx) {
    if (crit.some(c => Math.abs(r.dist[c.i] - r.dist[i]) < 120)) continue;
    const why = [], key = r.SURF[i], R = 1 / Math.max(Math.abs(r.K[i]), 1e-4);
    if (SURF[key].mu < 0.85) why.push(SURF[key].name.toLowerCase());
    if (R < 40) why.push(`curva cerrada (radio ${R.toFixed(0)} m)`); else if (R < 120) why.push(`curva (radio ${R.toFixed(0)} m)`);
    if (appr[i] < -0.04) why.push(`entrada en bajada ${(appr[i] * 100).toFixed(0)}%`);
    if (-r.SL[i] * (r.K[i] >= 0 ? 1 : -1) < -0.015) why.push('peralte en contra');
    const onlySurf = why.length === 1 && SURF[key].mu < 0.85;
    if (onlySurf && crit.some(c => c.onlySurf && c.key === key && Math.abs(r.dist[c.i] - r.dist[i]) < 600)) continue;
    crit.push({ i, v: V[i], why: why.join(', ') || 'curva', onlySurf, key });
    if (crit.length >= 8) break;
  }
  crit.sort((a, b) => a.i - b.i);
  return { V, CLS, GR, crit };
}
const CLS_COL = ['#2ecc71', '#c6e23a', '#ffb020', '#ff4d4d'];

// ---------- Perfil interactivo ----------
// el perfil (panel lateral y vista 3D) está en editor3d.js
function profileStats() {
  const R = S.result, el = $('#pfStats'); if (!el || !R || R.mode !== 'route') return;
  const r = R.res, h = r.hs, n = r.n; let up = 0, down = 0, mx = -Infinity, mn = Infinity, gU = 0, gD = 0, ref = h[0];
  for (let i = 0; i < n; i++) { mx = Math.max(mx, h[i]); mn = Math.min(mn, h[i]); const dh = h[i] - ref; if (dh > 1) { up += dh; ref = h[i]; } else if (dh < -1) { down -= dh; ref = h[i]; } }
  for (let i = 10; i < n; i++) { const g = (h[i] - h[i - 10]) / (r.dist[i] - r.dist[i - 10] || 1); gU = Math.max(gU, g); gD = Math.min(gD, g); }
  const cnt = { G: 0, M: 0, S: 0 }; (r.hsrc || []).forEach(s => cnt[s]++); const pc = k => Math.round(cnt[k] / n * 100);
  el.innerHTML = `Altura ${Math.round(mn + R.h0)}–${Math.round(mx + R.h0)} m · desnivel acumulado <b>+${Math.round(up)} m / −${Math.round(down)} m</b> · pendiente máx. <b>+${(gU * 100).toFixed(1)}% / ${(gD * 100).toFixed(1)}%</b> (en 20 m)<br>` +
    `<span class="adv">Origen de la altura: <span style="color:#2ecc71">GPS ${pc('G')}%</span> · <span style="color:#3d8bff">modelo propio ${pc('M')}%</span> · <span style="color:#9aa1aa">satélite ~30 m ${pc('S')}% (interpolado: no reproduce detalles chicos)</span> · <span style="color:#ff7ad9">editado a mano: rosa</span>. La línea punteada es el terreno original, sin ediciones.</span>`;
}
function idxAt(d) { const r = S.result.res; return Math.max(0, Math.min(r.n - 1, Math.round(d / 2))); }
function fixIdx(d) { const r = S.result.res; let i = idxAt(d); while (i > 0 && r.dist[i] > d) i--; while (i < r.n - 1 && r.dist[i + 1] <= d) i++; return i; }

function selInfo() {
  const s = S.sel;
  $('#selInfo').textContent = !s ? 'Arrastrá sobre el perfil para elegir un tramo, o hacé clic para un punto.' :
    s.d1 - s.d0 < 1 ? `Punto en ${(s.d0 / 1000).toFixed(3)} km` : `Tramo de ${(s.d0 / 1000).toFixed(3)} a ${(s.d1 / 1000).toFixed(3)} km (${(s.d1 - s.d0).toFixed(0)} m)`;
}
function drawSel() {
  if (S.selLayer) { map.removeLayer(S.selLayer); S.selLayer = null; }
  const R = S.result; if (!S.sel || !R || R.mode !== 'route') return;
  const a = fixIdx(S.sel.d0), b = fixIdx(S.sel.d1);
  S.selLayer = b - a < 1 ? L.circleMarker(R.info.ll[a], { radius: 9, color: '#00c8ff', weight: 3, fillOpacity: 0 }).addTo(map)
    : L.polyline(R.info.ll.slice(a, b + 1), { color: '#00c8ff', weight: 9, opacity: 0.8 }).addTo(map);
}
function drawHeat() {
  if (S.heatLayer) { map.removeLayer(S.heatLayer); S.heatLayer = null; }
  const R = S.result; if (!R || R.mode !== 'route' || !$('#showGrip').checked) return;
  const cls = R.info.grip.CLS, ll = R.info.ll, lines = [];
  let i0 = 0;
  for (let i = 1; i <= ll.length; i++) if (i === ll.length || cls[i] !== cls[i0]) { lines.push(L.polyline(ll.slice(i0, Math.min(ll.length, i + 1)), { color: CLS_COL[cls[i0]], weight: 7, opacity: 0.95 })); i0 = i; }
  S.heatLayer = L.layerGroup(lines).addTo(map);
}
$('#showGrip').onchange = drawHeat;
function renderCrit() {
  const R = S.result, g = R.info.grip, el = $('#crit');
  if (!g.crit.length) { el.innerHTML = '<div class="mut">Sin puntos críticos: todo el recorrido tiene buen agarre para su trazado.</div>'; return; }
  el.innerHTML = g.crit.map((c, k) => `<div class="crit" data-k="${k}"><span class="dot" style="background:${CLS_COL[g.CLS[c.i]]}"></span><b>${(R.res.dist[c.i] / 1000).toFixed(2)} km</b> · ≈${c.v.toFixed(0)} km/h<br><span class="mut">${c.why}</span></div>`).join('');
  el.querySelectorAll('.crit').forEach(div => div.onclick = () => {
    const c = g.crit[+div.dataset.k], d = R.res.dist[c.i];
    S.sel = { d0: Math.max(0, d - 40), d1: Math.min(R.res.total, d + 40) }; selInfo(); drawSel(); drawProfile();
    map.fitBounds(L.latLngBounds(R.info.ll[fixIdx(S.sel.d0)], R.info.ll[fixIdx(S.sel.d1)]).pad(3));
  });
}

// ---------- Herramientas de edición ----------
const EDIT_TXT = {
  ruts: e => `Huellones ${Math.round((e.D ?? 0.14) * 100)} cm de hondo`,
  raise: e => e.h1 != null && e.d1 - e.d0 >= 1 && Math.abs(e.h1 - e.h) > 0.005 ? `Pendiente ${fmtH(e.h)} → ${fmtH(e.h1)} m` : `${e.h > 0 ? 'Subir' : 'Bajar'} ${Math.abs(+e.h.toFixed(2))} m`,
  profile: e => `Perfil por puntos (${e.pts.length})`, rasante: e => `${RAS_NAME[e.type] || 'Rasante'} ${fmtH(+(+e.h).toFixed(2))} m`,
  smooth: () => 'Suavizar', flat: e => `Aplanar (${{ start: 'altura inicial', end: 'altura final', avg: 'promedio', abs: (e.h ?? 0).toFixed(1) + ' m' }[e.ref || 'start']}${(e.k ?? 1) < 1 ? ', ' + Math.round(e.k * 100) + '%' : ''})`, grade: e => `Pendiente constante ${e.pct != null ? (e.pct > 0 ? '+' : '') + e.pct.toFixed(1) + '%' : fmtH(e.dh) + ' m'}`, bump: e => `Lomada ${+e.h.toFixed(2)} m`, jump: e => `Salto ${+e.h.toFixed(2)} m`, cattle: () => 'Guardaganado',
  shape: e => `Curva movida ${Math.hypot(e.dx, e.dy).toFixed(1)} m`, pothole: e => `Bache ${+e.h.toFixed(2)} m`, width: e => `Ancho ${+e.w.toFixed(1)} m`,
  bank: e => e.abs ? `Inclinación ${+e.deg.toFixed(1)}°` : `Peralte ${+e.deg.toFixed(1)}°`, surface: e => SURF[e.key].name, gbank: e => `Banco de ripio ${+e.int === 0 ? 'apagado' : '×' + e.int}${e.side && e.side !== 'auto' ? (e.side === 'L' ? ' a la izquierda' : ' a la derecha') : ''}`, floor: e => `Piso ${e.type === 'pedregoso' ? 'pedregoso' : 'ripio suelto'} (transición ${e.len} m, irregularidad ${e.irr})`,
  section: e => `Sección ${{ both: 'ambos lados', L: 'izquierda', R: 'derecha' }[e.side || 'both']}: ` + [e.ditch == null ? null : e.ditch === 0 ? 'sin cuneta' : `cuneta ${e.ditch} m`, e.wf != null && e.wf !== 1 ? `ancho ×${e.wf}` : null, e.berm != null ? `banquina ${e.berm} m` : null, e.talud != null ? `talud ${e.talud}:1` : null].filter(Boolean).join(', '),
  segc: e => `Cuneta ${{ both: 'ambos lados', L: 'izquierda', R: 'derecha' }[e.side || 'both']}: ` + [e.forma && e.forma !== 'auto' ? 'forma ' + e.forma.replace('_', ' ') : null, e.morro && e.morro !== 'auto' ? 'morro ' + ({ tierra: 'tierra sola', piedras: 'con piedras', azar: 'al azar' }[e.morro]) + (e.pied != null ? ` ×${e.pied}` : '') : null].filter(Boolean).join(', '),
  barr: e => `${{ guard: 'Guardarraíl', muro: 'Muro', alambre: 'Alambrado', none: 'Sin barrera' }[e.tipo] || 'Barrera'} ${{ both: 'a los dos lados', L: 'a la izquierda', R: 'a la derecha' }[e.side || 'both']}`,
  piso: e => [e.road && e.road !== 'keep' && SURF[e.road] ? 'Piso ' + SURF[e.road].name.toLowerCase() : null, e.cuneta && e.cuneta !== 'auto' ? 'cuneta ' + PISO_CUN[e.cuneta].toLowerCase() : null].filter(Boolean).join(' · ') || 'Piso y cuneta',
  estr: e => e.tipo === 'tunel' ? `Túnel ${Math.round(e.d1 - e.d0)} m` : `Puente ${Math.round(e.d1 - e.d0)} m`,
  seg: e => `Pasto ${{ both: 'ambos lados', L: 'izquierda', R: 'derecha' }[e.side || 'both']}: ` + [e.pasto === 'no' ? 'sin pasto' : e.pasto === 'si' ? 'con pasto' : null, e.dens != null ? `densidad ×${e.dens}` : null, e.alt != null ? `altura ${e.alt} m` : null].filter(Boolean).join(', '),
  lock: e => `Punto fijo ${fmtH(+(e.h + (S.result ? S.result.h0 : 0)).toFixed(2))} m (${e.ref === 'dato' ? 'dato medido' : 'altura fijada'})`,
};
const fmtH = h => (h > 0 ? '+' : '') + (+h.toFixed(2));
// SEG-01: el texto de un cambio puede venir de un proyecto ajeno. editTxtPlano = texto (para textContent/log);
// editTxt = el mismo texto ya escapado para meter en innerHTML. Tipos fuera de la lista blanca no ejecutan nada.
function editTxtPlano(e) {
  if (!e || typeof e.kind !== 'string' || !Object.prototype.hasOwnProperty.call(EDIT_TXT, e.kind)) return 'Cambio desconocido';
  try { return String(EDIT_TXT[e.kind](e)); } catch (err) { return 'Cambio con datos incompletos (' + e.kind + ')'; }
}
function editTxt(e) { return escHtml(editTxtPlano(e)); }
function where(e) { return e.d !== undefined ? `${(e.d / 1000).toFixed(2)} km` : e.d1 - e.d0 < 1 ? `${(e.d0 / 1000).toFixed(2)} km` : `${(e.d0 / 1000).toFixed(2)}–${(e.d1 / 1000).toFixed(2)} km`; }
// HTML de la lista de cambios (puro: se prueba sin DOM). Todo texto que sale del proyecto va escapado.
function editsHtml(list, activo) {
  return list.length ? list.map((e, k) => `<div class="edit${e === activo ? ' on' : ''}" data-k="${k}"><span>${editTxt(e)} <span class="mut">· ${escHtml(where(e))}</span></span><button class="x" data-k="${k}" title="Quitar">✕</button></div>`).join('')
    : '<div class="mut">Todavía no hay cambios.</div>';
}
function renderEdits() {
  $('#editCount').textContent = S.edits.length;
  $('#edits').innerHTML = editsHtml(S.edits, ED.active);
  $('#edits').querySelectorAll('.x').forEach(b => b.onclick = ev => { ev.stopPropagation(); edPushUndo(); const e = S.edits.splice(+b.dataset.k, 1)[0]; if (e === ED.active) ED.active = null; editsChanged(); });
  $('#edits').querySelectorAll('.edit').forEach(div => div.onclick = () => edFocusEdit(S.edits[+div.dataset.k], true));
}
async function applyEdits() {
  busy(true);
  try { await rebuild(true); } catch (e) { log('Error: ' + e.message, 'err'); console.error(e); }
  busy(false);
}
function needSel() { if (!S.sel) { $('#selInfo').textContent = '⚠ Primero elegí un punto o un tramo en el perfil.'; return false; } return true; }
function secSel() { const s = S.sel, T = S.result && S.result.res ? S.result.res.total : Infinity; return s.d1 - s.d0 < 10 ? { d0: Math.max(0, s.d0 - 25), d1: Math.min(T, s.d0 + 25) } : { d0: Math.max(0, s.d0), d1: Math.min(T, s.d1) }; }
function ptSel() { return (S.sel.d0 + S.sel.d1) / 2; }
const num = (id, def) => { const v = parseFloat($(id).value); return isFinite(v) ? v : def; };
// Editor manual por tramo (Claude 1/12, PLAN_EDITOR_MANUAL paso 1+3): edit {kind:'seg', d0, d1, side, pasto:'auto'|'si'|'no', dens, alt}
// test56 (Claude): cuneta por tramo: forma (variante A/A_cortado/B_honda/B_suave/C/D) y morro (tierra, piedras, azar).
function SEGC_AT(d, sd, key) { const E = (typeof S !== 'undefined' && S.edits) || []; for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (e.kind !== 'segc' || d < e.d0 || d > e.d1 || (e.side === 'L' && sd < 0) || (e.side === 'R' && sd > 0)) continue; if (key === 'forma' && (!e.forma || e.forma === 'auto')) continue; if (key === 'morro' && (!e.morro || e.morro === 'auto')) continue; return e; } return null; }
function SEGC_PIED(d, sd) { const g = +(($('#cordon_piedras') || {}).value || 1.2), e = SEGC_AT(d, sd, 'morro'); if (!e) return g; if (e.morro === 'tierra') return 0;
  const p = e.pied != null ? e.pied : g; if (e.morro === 'piedras') return p; const k = Math.floor(d / 35), h = Math.sin(k * 91.7 + sd * 13.1 + 5.3) * 43758.5453; return h - Math.floor(h) < 0.5 ? p : 0; }
// 03/12 (Lucas: "editar el piso y que se genere la cuneta con ese piso, o piso y cuneta diferente"): edit {kind:'piso', d0, d1, side, road, cuneta}
// road = clave de superficie del camino o 'keep'; cuneta = 'auto' | 'igual' (mismo piso que el camino) | 'tierra' | 'pasto' | 'piedras' | 'barro'
const PISO_CUN = { auto: 'Automática', igual: 'Igual que el camino', tierra: 'Tierra', pasto: 'Pasto', piedras: 'Piedras sueltas', barro: 'Barro' };
function PISO_AT(d, sd) { const E = (typeof S !== 'undefined' && S.edits) || []; for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (e.kind !== 'piso' || !e.cuneta || e.cuneta === 'auto' || d < e.d0 || d > e.d1 || (e.side === 'L' && sd < 0) || (e.side === 'R' && sd > 0)) continue; return e.cuneta; } return null; }
function SEG_AT(d, sd) { const E = (typeof S !== 'undefined' && S.edits) || []; for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (e.kind !== 'seg' || d < e.d0 || d > e.d1 || (e.side === 'L' && sd < 0) || (e.side === 'R' && sd > 0)) continue; return e; } return null; }
function addEdit(e) { edPushUndo(); S.edits.push(e); ED.active = e; editsChanged(); }
$('#tRaise').onclick = () => { if (!needSel()) return; const s = S.sel; addEdit(s.d1 - s.d0 >= 1 ? { kind: 'raise', d0: s.d0, d1: s.d1, h: num('#dh', 1), h1: num('#dh', 1), f0: 25, f1: 25, lv: 2 } : { kind: 'raise', d0: s.d0, d1: s.d0, h: num('#dh', 1), r: 30 }); };
$('#tSmooth').onclick = () => { if (!needSel()) return; addEdit({ kind: 'smooth', ...secSel() }); };
if ($('#tFlat')) $('#tFlat').onclick = () => { if (!needSel()) return; const ref = $('#flatRef').value; addEdit({ kind: 'flat', ...secSel(), ref, h: ref === 'abs' ? num('#flatH', 0) : undefined, k: Math.max(0, Math.min(1, num('#flatK', 100) / 100)), f: Math.max(2, num('#flatF', 20)) }); };
const gradeEdit = sign => { if (!needSel()) return; const sec = secSel(), len = sec.d1 - sec.d0, mode = $('#gradeMode').value, v = Math.abs(num('#gradeV', 6)) * sign;
  addEdit({ kind: 'grade', ...sec, ...(mode === 'pct' ? { pct: v } : { dh: v }), f: Math.max(2, num('#flatF', 20)) }); log(`Pendiente constante en ${len.toFixed(0)} m: ${mode === 'pct' ? v + '% (' + (v * len / 100).toFixed(1) + ' m de desnivel)' : v + ' m (' + (v / len * 100).toFixed(1) + '%)'}.`); };
if ($('#tUp')) $('#tUp').onclick = () => gradeEdit(1);
if ($('#tDown')) $('#tDown').onclick = () => gradeEdit(-1);
$('#tBump').onclick = () => { if (!needSel()) return; addEdit({ kind: 'bump', d: ptSel(), h: Math.abs(num('#fh', 0.4)), len: 10 }); };
$('#tJump').onclick = () => { if (!needSel()) return; addEdit({ kind: 'jump', d: ptSel(), h: Math.abs(num('#fh', 1)), len: 24 }); };
$('#tPot').onclick = () => { if (!needSel()) return; addEdit({ kind: 'pothole', d: ptSel(), h: Math.abs(num('#fh', 0.25)), len: 5 }); };
// sección transversal por tramo
if ($('#tSec')) $('#tSec').onclick = () => { if (!needSel()) return; const v = id => { const x = $(id).value.trim(); return x === '' ? null : +x; }, dm = $('#secDitch').value;
  const e = { kind: 'section', ...secSel(), side: $('#secSide').value, ditch: dm === 'auto' ? null : dm === 'none' ? 0 : Math.max(0.13, Math.min(1.5, v('#secD') ?? 0.45)), wf: v('#secW'), berm: v('#secB'), talud: v('#secT'), alto: $('#secH') ? v('#secH') : null, eros: $('#secE') ? v('#secE') : null, suav: $('#secS') ? v('#secS') : null };
  if (e.suav != null) e.suav = Math.max(0, Math.min(100, e.suav)) / 100; // test187 (Lucas): suavizado de la sección por tramo, 0–100 %
  if (e.eros != null) e.eros = Math.max(0, Math.min(4, e.eros)); // spec3: erosión / irregularidad del terreno lateral (× ; 0 = liso)
  if (e.alto != null) e.alto = Math.max(-1.5, Math.min(3, e.alto)); // 06/12 fase B: alto del talud junto al camino (m; negativo = terraplén)
  if (e.wf != null) e.wf = Math.max(0.4, Math.min(3, e.wf)); if (e.berm != null) e.berm = Math.max(0, Math.min(3, e.berm)); if (e.talud != null) e.talud = Math.max(0.3, Math.min(4, e.talud));
  if (e.ditch == null && e.wf == null && e.berm == null && e.talud == null && e.alto == null && e.eros == null && e.suav == null) { $('#selInfo').textContent = '⚠ Elegí al menos un cambio de sección (cuneta, ancho, banquina o talud).'; return; }
  addEdit(e); };
if ($('#tSegC')) $('#tSegC').onclick = () => { if (!needSel()) return; const x = $('#segPied').value.trim();
  const e = { kind: 'segc', ...secSel(), side: $('#secSide').value, forma: $('#segForma').value, morro: $('#segMorro').value, pied: x === '' ? null : Math.max(0, Math.min(3, +x)) };
  if (e.forma === 'auto' && e.morro === 'auto') { $('#selInfo').textContent = '⚠ Elegí la forma de la cuneta o el tipo de morro.'; return; }
  addEdit(e); };
if ($('#tEstr')) $('#tEstr').onclick = () => { if (!needSel()) return; const s0 = S.sel; if (s0.d1 - s0.d0 < 10) { $('#selInfo').textContent = '⚠ Para un puente o túnel marcá un tramo (arrastrá sobre el perfil), no un punto.'; return; }
  const tipo = $('#estrTipo').value, e = { kind: 'estr', d0: +s0.d0.toFixed(1), d1: +s0.d1.toFixed(1), tipo, prof: Math.max(1, Math.min(30, +$('#estrProf').value || 5)) };
  if (tipo === 'puente') { const r = S.result.res, hAt = d => r.hs[fixIdx(d)]; edPushUndo(); S.edits.push({ kind: 'raise', d0: e.d0, d1: e.d1, h: 0, h1: +(hAt(e.d1) - hAt(e.d0)).toFixed(3), lv: 2 }); S.edits.push(e); ED.active = e; editsChanged();
    log('Puente marcado: el tablero queda recto entre las dos puntas y el terreno de abajo se cava. Apretá «Generar pista» para verlo terminado (el cauce y los estribos se arman al generar).', 'ok'); return; }
  addEdit(e); };
if ($('#tPiso')) { $('#spRoad').innerHTML = '<option value="keep">camino sin cambiar</option>' + ROAD_KEYS.map(k => `<option value="${k}">camino: ${SURF[k].name.toLowerCase()}</option>`).join('');
  $('#tPiso').onclick = () => { if (!needSel()) return; addEdit({ kind: 'piso', ...secSel(), side: $('#spSide').value, road: $('#spRoad').value, cuneta: $('#spCun').value }); }; }
if ($('#tBarr')) $('#tBarr').onclick = () => { if (!needSel()) return; addEdit({ kind: 'barr', ...secSel(), side: $('#barrSide').value, tipo: $('#barrTipo').value }); };
if ($('#tSeg')) $('#tSeg').onclick = () => { if (!needSel()) return; const v = id => { const x = $(id).value.trim(); return x === '' ? null : +x; };
  const e = { kind: 'seg', ...secSel(), side: $('#secSide').value, pasto: $('#segPasto').value, dens: v('#segDens'), alt: v('#segAlt') };
  if (e.dens != null) e.dens = Math.max(0, Math.min(2, e.dens)); if (e.alt != null) e.alt = Math.max(0.05, Math.min(0.8, e.alt));
  if (e.pasto === 'auto' && e.dens == null && e.alt == null) { $('#selInfo').textContent = '⚠ Elegí pasto sí/no, densidad o altura.'; return; }
  addEdit(e); };
// punto fijo: al dato medido o a la altura actual
const lockAt = ref => { if (!needSel()) return; const r = S.result.res, d = ptSel(), i = fixIdx(d); const h = ref === 'dato' ? r.raw[i] : r.hs[i];
  if (!isFinite(h)) { $('#selInfo').textContent = '⚠ No hay dato medido en ese punto.'; return; } addEdit({ kind: 'lock', d: +d.toFixed(2), h: +h.toFixed(3), ref, r: 25 }); };
if ($('#tLockDato')) $('#tLockDato').onclick = () => lockAt('dato');
if ($('#tLockNow')) $('#tLockNow').onclick = () => lockAt('actual');
$('#tWidth').onclick = () => { if (!needSel()) return; addEdit({ kind: 'width', ...secSel(), w: Math.max(3, Math.min(25, num('#ew', 7))) }); };
$('#tBank').onclick = () => { if (!needSel()) return; addEdit({ kind: 'bank', ...secSel(), deg: Math.max(-15, Math.min(25, num('#eb', 6))) }); };
$('#tFloor').onclick = () => { if (!needSel()) return; const sl = secSel(), len = Math.max(0, Math.min(400, +$('#floorLen').value || 0)), irr = Math.max(0, Math.min(1, +$('#floorIrr').value || 0));
  addEdit({ kind: 'floor', d0: sl.d0, d1: sl.d1, type: $('#floorType').value === 'pedregoso' ? 'pedregoso' : 'ripio', len, irr }); };
$('#tFloorMove').onclick = () => { const e = ED.active; if (!e || e.kind !== 'floor') { log('Elegí primero un cambio de piso en la lista de cambios.'); return; } if (!needSel()) return; const sl = secSel(); edPushUndo();
  Object.assign(e, { d0: sl.d0, d1: sl.d1, len: Math.max(0, Math.min(400, +$('#floorLen').value || 0)), irr: Math.max(0, Math.min(1, +$('#floorIrr').value || 0)), type: $('#floorType').value === 'pedregoso' ? 'pedregoso' : 'ripio' }); editsChanged(); };
$('#tFloorMap').onclick = () => floorInfo(true);
$('#tSurf').onclick = () => { if (!needSel()) return; addEdit({ kind: 'surface', ...secSel(), key: $('#surfKey').value }); };
$('#tClearEd').onclick = () => { if (!S.edits.length) return; edPushUndo(); S.edits = []; ED.active = null; editsChanged(); };
$('#tApply').onclick = () => applyEdits();

// ---------- Layout "vuelta" (03/12): el mismo camino recorrido al revés ----------
// Arma una vista invertida del resultado (sin copiar la malla): puntos en orden inverso, tangente y curvatura con el signo
// cambiado, peralte con el lado cambiado y la zona de largada/llegada espejada. Sirve para la IA, las cámaras y las salidas.
function reversedRoute(R) {
  const r = R.res, n = r.n, T = r.total, rv = a => a ? Array.from(a).reverse() : a;
  const res = { ...r, n, total: T, C: rv(r.C), T: rv(r.T).map(t => [-t[0], -t[1]]), hs: rv(r.hs), W: rv(r.W), SL: r.SL ? rv(r.SL).map(v => -v) : r.SL,
    K: r.K ? rv(r.K).map(v => -v) : r.K, SURF: rv(r.SURF), dist: rv(r.dist).map(d => T - d),
    zone: r.zone ? { ...r.zone, start: T - r.zone.finish, finish: T - r.zone.start } : r.zone };
  return { ...R, res, closed: false, racing: null };
}
// .kn5 mínimo con sólo los puntos de salida/tiempo de un layout (sin texturas, materiales ni mallas)
function spawnKN5(name, empties) {
  const w = new BinW(); w.ascii('sc6969'); w.i32(5); w.i32(0); w.i32(0);
  w.i32(1); w.str(name); w.i32(empties.length); w.u8(1); for (const v of [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) w.f32(v);
  for (const [nm, p, f] of empties) { let fx = f[0], fz = -f[1]; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    w.i32(1); w.str(nm); w.i32(0); w.u8(1); for (const v of [fz, 0, -fx, 0, 0, 1, 0, 0, fx, 0, fz, 0, p[0], p[2], -p[1], 1]) w.f32(v); }
  return w.blob();
}
// ---------- Empties de Assetto Corsa (coords Blender: X este, Y norte, Z arriba) ----------
function routeEmpties(r, o, closed) {
  const n = r.n, out = [];
  const at = (d, latFn, up = 0.5) => {
    d = r.total > 0 ? ((d % r.total) + r.total) % r.total : 0;
    let i = Math.min(n - 1, Math.round(d / 2)); while (i > 0 && r.dist[i] > d) i--; while (i < n - 1 && r.dist[i + 1] <= d) i++;
    const hw = r.W[i] / 2, lat = latFn(hw), [tx, ty] = r.T[i], nx = -ty, ny = tx;
    return { p: [r.C[i][0] + nx * lat, r.C[i][1] + ny * lat, r.hs[i] + 0.02 * Math.max(0, hw - Math.abs(lat)) + r.SL[i] * Math.max(-hw, Math.min(hw, lat)) + up], f: [tx, ty] };
  };
  const stag = k => hw => hw * 2 >= 6 ? (k % 2 ? -hw / 2 : hw / 2) : 0;
  const add = (name, q) => out.push([name, q.p, q.f]);
  const L_ = hw => hw + 1, R_ = hw => -hw - 1, C_ = () => 0;
  if (!closed && r.zone) {
    const Z = r.zone;
    for (let k = 0; k < o.pits; k++) { const d = Math.max(1.5, Z.start - 5 - 8 * k); add(`AC_START_${k}`, at(d, C_)); add(`AC_PIT_${k}`, at(d, C_)); }
    add('AC_HOTLAP_START_0', at(Z.start - 5, C_));
    add('AC_AB_START_L', at(Z.start, L_, 1)); add('AC_AB_START_R', at(Z.start, R_, 1));
    add('AC_AB_FINISH_L', at(Z.finish, L_, 1)); add('AC_AB_FINISH_R', at(Z.finish, R_, 1));
  } else if (!closed) {
    const Ds = Math.min(15 + 8 * (o.pits - 1), r.total * 0.3);
    for (let k = 0; k < o.pits; k++) { add(`AC_START_${k}`, at(Math.max(2, Ds - 8 * k), stag(k))); add(`AC_PIT_${k}`, at(Math.max(2, Ds - 8 * k), stag(k))); }
    add('AC_HOTLAP_START_0', at(Ds, C_));
    add('AC_AB_START_L', at(Ds + 6, L_, 1)); add('AC_AB_START_R', at(Ds + 6, R_, 1));
    add('AC_AB_FINISH_L', at(r.total - 20, L_, 1)); add('AC_AB_FINISH_R', at(r.total - 20, R_, 1));
  } else {
    for (let k = 0; k < o.pits; k++) { add(`AC_START_${k}`, at(-12 - 8 * k, stag(k))); add(`AC_PIT_${k}`, at(-12 - 8 * k, stag(k))); }
    add('AC_HOTLAP_START_0', at(-150, C_));
    add('AC_TIME_0_L', at(0, L_, 1)); add('AC_TIME_0_R', at(0, R_, 1));
    add('AC_TIME_1_L', at(r.total / 2, L_, 1)); add('AC_TIME_1_R', at(r.total / 2, R_, 1));
  }
  return out;
}
function areaEmpties(r, o, P, heightS) {
  let best = null;
  if (S.spawn) {
    const [sx, sy] = P.fwd(S.spawn.lat, S.spawn.lng); let bd = Infinity;
    r.segs.forEach(s => { const vx = s[2] - s[0], vy = s[3] - s[1], L2 = vx * vx + vy * vy || 1; let t = Math.max(0, Math.min(1, ((sx - s[0]) * vx + (sy - s[1]) * vy) / L2)); const d = Math.hypot(s[0] + vx * t - sx, s[1] + vy * t - sy); if (d < bd) { bd = d; best = { s, t }; } });
  } else if (r.segs.length) best = { s: r.segs[Math.floor(r.segs.length / 2)], t: 0 };
  const out = []; if (!best) return out;
  const s = best.s, L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, fx = (s[2] - s[0]) / L, fy = (s[3] - s[1]) / L;
  for (let k = 0; k < o.pits; k++) {
    const x = s[0] + (s[2] - s[0]) * best.t - fx * 8 * k, y = s[1] + (s[3] - s[1]) * best.t - fy * 8 * k, p = [x, y, heightS(x, y) + 0.6];
    out.push([`AC_START_${k}`, p, [fx, fy]], [`AC_PIT_${k}`, p, [fx, fy]]);
  }
  out.push(['AC_HOTLAP_START_0', out[0][1], [fx, fy]]);
  return out;
}

// ---------- Exportación ----------
// ---------- Paquete para Richard Burns Rally (RallySimFans) ----------
// rbr_<tramo>/: track.obj + texturas DDS (potencia de dos; DXT5 si tienen transparencia) + rbr_datos.json (driveline sobre
// el eje, largada / parciales / llegada, notas de ruta, auto, superficie de cada malla) + el script de Blender que arma y
// exporta el tramo con el complemento RBR Track Addon (tools/rbr/ en el repo; build.py lo mete acá).
const RBR_FILES = /*RBR_FILES*/null;
// v8b (paso A bis): foto de detalle real del camino de RBR 7006 (det_ripio_T.dds, DXT5 1024²),
// incrustada en base64 por build.py. Se usa como txDiffuse con UV de mundo / 2 m, igual que RBR.
const RBR_PHOTO_DDS = /*RBR_PHOTO_DDS*/null;
const PHOTO_TILE_M = 8; // v14 (Claude 30/11): la foto del camino es un tile de 8 m (det_ripio_T_s2pedregoso_8m_v1.dds); antes 2 m y se veia el patron
let _rbrPhotoBytes = null, _rbrPhotoSig = null;
// Tarea G: la calibración vive en config/render/ac.json (incrustado por build.py en RenderProfiles).
// El sol de AC sobreexpone la foto de RBR (x1.0 → Y≈238) y x0,30 ya queda gris/asfalto (Y≈170):
// el perfil guarda la curva medida (gain/contraste/pivote) y el tinte de suelo. La MISMA curva se
// aplica a calzada, banquina, cordón y cuneta para que el borde no salga blanco.
// Medición: docs/PASO_A_BIS_V8B_CALIBRACION.md. Sin perfil, la identidad evita teñir el export;
// buildZip() bloquea la exportación antes de llegar aquí.
const RP_AC = 'ac', RP_RBR = 'rbr';
function rpResolveAc(material) {
  if (typeof RenderProfiles === 'undefined') return null;
  return RenderProfiles.resolve(RenderProfiles.normalizeClase(material, RP_AC), undefined, RP_AC);
}
const SOIL_CAL = rpResolveAc('calzada'), SOIL_DEFAULT = rpResolveAc('default');
const SOIL_GAIN = SOIL_CAL ? SOIL_CAL.albedoGain : 1;
const SOIL_CONTRAST = SOIL_CAL ? SOIL_CAL.contrast : 1;
const SOIL_PIVOT = SOIL_CAL ? SOIL_CAL.pivot : 0;
const PHOTO_GAIN = SOIL_GAIN;
const SOIL_GRADE = SOIL_DEFAULT
  ? [SOIL_GAIN, SOIL_GAIN * SOIL_DEFAULT.tint[1], SOIL_GAIN * SOIL_DEFAULT.tint[2]]
  : [1, 1, 1];
// noche 07/12 (tarea 8): suelo húmedo = albedo más oscuro y algo más saturado. Se aplica a los extremos RGB565 de cada
// bloque DXT1 (copia nueva; la textura de origen no cambia). hum 0 = seco (sin cambios) … 1 = lluvia (≈ −22 %).
// sesión 2 (07/12): perfil regional del paisaje exterior (core.js reliefAt). 'off' = como antes.
function paisajeCfg() { const e = typeof document !== 'undefined' && document.getElementById('paisaje'), t = e ? e.value : 'off'; if (!t || t === 'off') return null; const s = document.getElementById('paisajeSeed'), k = document.getElementById('paisajeK'); return { tipo: t, seed: s ? (+s.value || 1) : 1, k: k ? numCtl('paisajeK', 1) : 1 /* FASE3: antes «+k.value || 1» convertía la intensidad 0 en 1 */ }; }
// test171 (Lucas: 'se ve una línea donde cortan los colores'; foto modelo): el fondo de cuneta salía gris-violáceo, oscuro y muy
// moteado (medido: 136/117/94, desvío 40) contra la foto (marrón cálido ~0,84 del camino, desvío 27). Calienta, aclara y baja el moteado.
// test172: recolorear (no multiplicar): conserva la luminancia media de la foto ×1,18, baja el moteado al 75 % y lleva el tono a marrón cálido de la foto (1 : 0,79 : 0,55)
const DITCH_TINT = { on: false /* test174 (Lucas eligió otra foto): cuneta = foto de tierra marrón p5 (cuneta_tierra_p5_8m_v6.dds), ya en tono; sin recolorear */, hue: [1.34, 1.02, 0.64], con: 0.75, gain: 1.18, mix: 0.92 }; // test173: test172 quedó algo rosado (1:0,84:0,70)
const ditchTint01 = (R, G, B, Ym) => { const T = DITCH_TINT, Y = (R + G + B) / 3, Y2 = (Ym + (Y - Ym) * T.con) * T.gain, c = [R, G, B];
  return c.map((x, k) => Math.max(0, Math.min(1, T.mix * Y2 * T.hue[k] + (1 - T.mix) * (Y2 + (x - Y) * T.con)))); };
function dxtTint(bytes) {
  if (!bytes || bytes.length < 136 || bytes[84] !== 0x44 || bytes[85] !== 0x58 || bytes[86] !== 0x54 || bytes[87] !== 0x31) return bytes;
  const out = new Uint8Array(bytes), dec = c => [((c >> 11) & 31) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31];
  let sum = 0, n = 0; for (let o = 128; o + 8 <= out.length; o += 8 * 7) { for (const c of [out[o] | (out[o + 1] << 8), out[o + 2] | (out[o + 3] << 8)]) { const q = dec(c); sum += (q[0] + q[1] + q[2]) / 3; n++; } }
  const Ym = n ? sum / n : 0.4, tr = c => { const [R, G, B] = ditchTint01(...dec(c), Ym); return (Math.round(R * 31) << 11) | (Math.round(G * 63) << 5) | Math.round(B * 31); };
  for (let o = 128; o + 8 <= out.length; o += 8) { const c0 = out[o] | (out[o + 1] << 8), c1 = out[o + 2] | (out[o + 3] << 8); let n0 = tr(c0), n1 = tr(c1);
    if (c0 > c1 && n0 <= n1) { if (n1 > 0) n1--; else n0 = Math.min(0xffff, n0 + 1); } else if (c0 <= c1 && n0 > n1) n0 = n1;
    out[o] = n0 & 255; out[o + 1] = n0 >> 8; out[o + 2] = n1 & 255; out[o + 3] = n1 >> 8; }
  return out;
}
// 09/12 (Lucas: "si es otoño también debería cambiar el verde del pasto"): el verde de suelos y pasto pasa a pajizo/dorado
// (solo los colores verdes; ripio, tierra y piedras quedan igual). Primavera: verde más claro y fresco. Opera sobre el DDS ya
// armado (DXT1, DXT5 o BGRA sin comprimir), así que vale también para el talud aprobado y para el pasto 3D de CSP (toma el color del suelo).
function seasonGrassRGB(R, G, B, season) {
  const g = Math.max(0, Math.min(1, (G - 0.92 * Math.max(R, B * 1.1)) / Math.max(0.02, G) * 6)); if (!(g > 0)) return [R, G, B];
  const Y = 0.3 * R + 0.59 * G + 0.11 * B, T = season === 'autumn' ? [Y * 1.18, Y * 1.02, Y * 0.6] : [R * 1.04, G * 1.1, B * 0.95], k = (season === 'autumn' ? 0.9 : 0.5) * g;
  return [R + (T[0] - R) * k, G + (T[1] - G) * k, B + (T[2] - B) * k].map(v => Math.max(0, Math.min(1, v)));
}
function ddsSeason(bytes, season) {
  if ((season !== 'autumn' && season !== 'spring') || !bytes || bytes.length < 136 || bytes[0] !== 0x44) return bytes;
  const fcc = String.fromCharCode(bytes[84], bytes[85], bytes[86], bytes[87]), out = new Uint8Array(bytes);
  const tr = c => { const [R, G, B] = seasonGrassRGB(((c >> 11) & 31) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31, season); return (Math.round(R * 31) << 11) | (Math.round(G * 63) << 5) | Math.round(B * 31); };
  const blocks = (start, stride) => { for (let o = start; o + 4 <= out.length; o += stride) { const c0 = out[o] | (out[o + 1] << 8), c1 = out[o + 2] | (out[o + 3] << 8); let n0 = tr(c0), n1 = tr(c1);
    if (c0 > c1 && n0 <= n1) { if (n1 > 0) n1--; else n0 = Math.min(0xffff, n0 + 1); } else if (c0 <= c1 && n0 > n1) n0 = n1;
    out[o] = n0 & 255; out[o + 1] = n0 >> 8; out[o + 2] = n1 & 255; out[o + 3] = n1 >> 8; } };
  if (fcc === 'DXT1') blocks(128, 8); else if (fcc === 'DXT5') blocks(136, 16);
  else if (bytes[88] === 32) for (let o = 128; o + 4 <= out.length; o += 4) { const [R, G, B] = seasonGrassRGB(out[o + 2] / 255, out[o + 1] / 255, out[o] / 255, season); out[o] = Math.round(B * 255); out[o + 1] = Math.round(G * 255); out[o + 2] = Math.round(R * 255); }
  else return bytes;
  return out;
}
function dxtWet(bytes, hum) {
  if (!(hum > 0) || !bytes || bytes.length < 136 || bytes[84] !== 0x44 || bytes[85] !== 0x58 || bytes[86] !== 0x54 || bytes[87] !== 0x31) return bytes; // solo DDS DXT1
  const out = new Uint8Array(bytes), k = 1 - 0.22 * Math.min(1, hum), sat = 1 + 0.12 * Math.min(1, hum);
  const tr = c => { let r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31; const R = r / 31, G = g / 63, B = b / 31, Y = (R + G + B) / 3;
    const f = x => Math.max(0, Math.min(1, (Y + (x - Y) * sat) * k)); return (Math.round(f(R) * 31) << 11) | (Math.round(f(G) * 63) << 5) | Math.round(f(B) * 31); };
  for (let o = 128; o + 8 <= out.length; o += 8) { const c0 = out[o] | (out[o + 1] << 8), c1 = out[o + 2] | (out[o + 3] << 8); let n0 = tr(c0), n1 = tr(c1);
    if (c0 > c1 && n0 <= n1) { if (n1 > 0) n1--; else n0 = Math.min(0xffff, n0 + 1); } // conservar el modo de 4 colores (sin agujeros transparentes)
    out[o] = n0 & 255; out[o + 1] = n0 >> 8; out[o + 2] = n1 & 255; out[o + 3] = n1 >> 8; }
  return out;
}
function soilGradeByte(v) {
  const x = SOIL_PIVOT + (v - SOIL_PIVOT) * SOIL_CONTRAST;
  return Math.max(0, Math.min(255, SOIL_GAIN * x));
}
function soilGrade565(v) {
  const q = x => Math.max(0, Math.min(255, Math.round(soilGradeByte(x * 255))));
  const r = Math.round(q(((v >> 11) & 31) / 31) * 31 / 255);
  const g = Math.round(q(((v >> 5) & 63) / 63) * 63 / 255);
  const b = Math.round(q((v & 31) / 31) * 31 / 255);
  return (r << 11) | (g << 5) | b;
}
function rbrPhotoSig() {
  if (typeof RenderProfiles === 'undefined') return '';
  try { return JSON.stringify(RenderProfiles.getOverrides(RP_AC)); } catch (e) { return ''; }
}
// 06/12 (foto de Lucas: talud de tierra con piedritas y ramitas): textura de la cuneta (8 m, sintetizada de la foto 7013)
const CUNETA_DDS = /*CUNETA_DDS*/null; let _cunetaBytes = null;
function cunetaBytes() { if (typeof CUNETA_DDS !== 'string' || !CUNETA_DDS) return null; if (_cunetaBytes) return _cunetaBytes;
  const bin = atob(CUNETA_DDS); let out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (typeof RenderProfiles !== 'undefined') out = RenderProfiles.albedo('calzada', out, RP_AC); return (_cunetaBytes = dxt4Color(out)); }
// test177: el grado de albedo puede invertir los extremos de un bloque DXT1 (c0<=c1 = modo 3 colores con NEGRO) → puntos negros en la cuneta.
// Se fuerza el modo de 4 colores: se intercambian extremos y se remapean índices (el negro pasa al color medio).
function dxt4Color(bytes) {
  if (!bytes || bytes.length < 136 || bytes[84] !== 0x44 || bytes[85] !== 0x58 || bytes[86] !== 0x54 || bytes[87] !== 0x31) return bytes;
  const d = new Uint8Array(bytes), MAP = [1, 0, 2, 2];
  for (let o = 128; o + 8 <= d.length; o += 8) { let c0 = d[o] | (d[o + 1] << 8), c1 = d[o + 2] | (d[o + 3] << 8); if (c0 > c1) continue;
    if (c0 === c1) { if (c1 > 0) c1--; else c0++; d[o + 4] = d[o + 5] = d[o + 6] = d[o + 7] = 0; }
    else { let idx = (d[o + 4] | (d[o + 5] << 8) | (d[o + 6] << 16) | (d[o + 7] << 24)) >>> 0, n = 0; for (let k = 0; k < 16; k++) n |= MAP[(idx >>> (2 * k)) & 3] << (2 * k); n >>>= 0;
      const t = c0; c0 = c1; c1 = t; d[o + 4] = n & 255; d[o + 5] = (n >>> 8) & 255; d[o + 6] = (n >>> 16) & 255; d[o + 7] = (n >>> 24) & 255; }
    d[o] = c0 & 255; d[o + 1] = c0 >> 8; d[o + 2] = c1 & 255; d[o + 3] = c1 >> 8; }
  return d;
}
// 06/12 (Lucas: "debe ir difuminándose con la pista principal"): la franja pegada al camino (verge) mezcla ripio del camino y tierra
const BANQ_DDS = /*BANQ_DDS*/null; let _banqBytes = null;
function banqBytes() { if (typeof BANQ_DDS !== 'string' || !BANQ_DDS) return null; if (_banqBytes) return _banqBytes;
  const bin = atob(BANQ_DDS); let out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (typeof RenderProfiles !== 'undefined') out = RenderProfiles.albedo('calzada', out, RP_AC); return (_banqBytes = out); }
// 06/12 (foto de Lucas): talud = tierra con pasto corto (fotos 7013 + 7022), en UV de mundo como el camino
const TALUD_DDS = /*TALUD_DDS*/null; let _taludBytes = null;
let _taludToned = null;
function taludTonedBytes() { // test210: talud de foto al MISMO tono que el pasto pintado de la banda (sin corte banda→talud), con menos ruido de color
  if (_taludToned) return _taludToned; const cv = typeof taludCanvas === 'function' ? taludCanvas() : null, S0 = cv && sbMeans(); if (!cv || !S0 || !S0.grass || !S0.loose) return null;
  try { const w = cv.width, h = cv.height, c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const x = c2.getContext('2d'); x.drawImage(cv, 0, 0); const im = x.getImageData(0, 0, w, h), d = im.data;
    let m = [0, 0, 0], n = 0; for (let i = 0; i < d.length; i += 4 * 7) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; n++; } m = m.map(v => v / Math.max(1, n));
    const T = [0.42, 0.5, 0.4] /* test215: medido vs foto modelo (talud ≈0,59/0,58/0,42 del piso) */.map((f, i) => f * S0.loose[i]) /* test211: tono medido de la banda en AC */, G = T.map((t, i) => t / Math.max(1, m[i])), Ym = (T[0] + T[1] + T[2]) / 3;
    for (let i = 0; i < d.length; i += 4) { const r = d[i] * G[0], g = d[i + 1] * G[1], b = d[i + 2] * G[2], Y = (r + g + b) / 3, k = 1 + (Y / Math.max(1, Ym) - 1) * 0.8; /* test225 (Lucas: borroso): detalle de luminancia de la foto, sin su color */ /* test211: menos contraste (moteado amarillo) */
      d[i] = Math.min(255, r * 0.08 + T[0] * k * 0.92); d[i + 1] = Math.min(255, g * 0.08 + T[1] * k * 0.92); d[i + 2] = Math.min(255, b * 0.08 + T[2] * k * 0.92); }
    x.putImageData(im, 0, 0); c2.__raw = null; return (_taludToned = dxt4Color(canvasToDDS(c2, null, true, false))); } catch (e) { return null; } }
function taludBytes() { if (typeof TALUD_DDS !== 'string' || !TALUD_DDS) return null; if (_taludBytes) return _taludBytes;
  const bin = atob(TALUD_DDS); let out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (typeof RenderProfiles !== 'undefined') out = RenderProfiles.albedo('calzada', out, RP_AC); return (_taludBytes = out); }
function rbrPhotoBytes() {
  const sig = rbrPhotoSig();
  if (_rbrPhotoBytes && _rbrPhotoSig === sig) return _rbrPhotoBytes;
  if (typeof RBR_PHOTO_DDS !== 'string' || !RBR_PHOTO_DDS) throw new Error('Falta la foto de detalle RBR en el bundle');
  const bin = atob(RBR_PHOTO_DDS); let out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (typeof RenderProfiles !== 'undefined') out = RenderProfiles.albedo('calzada', out, RP_AC);
  else if (PHOTO_GAIN !== 1) for (let p = 128; p + 16 <= out.length; p += 16) {
    const raw0 = out[p + 8] | (out[p + 9] << 8), raw1 = out[p + 10] | (out[p + 11] << 8);
    let c0 = soilGrade565(raw0), c1 = soilGrade565(raw1);
    if (raw0 >= raw1 && c0 < c1) c0 = Math.min(65535, c1 + 1);
    else if (raw0 < raw1 && c0 > c1) c0 = Math.max(0, c1 - 1);
    out[p + 8] = c0 & 255; out[p + 9] = c0 >> 8;
    out[p + 10] = c1 & 255; out[p + 11] = c1 >> 8;
  }
  _rbrPhotoSig = sig;
  return (_rbrPhotoBytes = out);
}
const rbrPow2 = (x, max = 2048) => Math.min(max, Math.max(4, 2 ** Math.round(Math.log2(Math.max(4, x)))));
function rgbaOf(cv) {
  const w = cv.width, h = cv.height; let d = cv.__raw && cv.__raw.length === w * h * 4 ? new Uint8ClampedArray(cv.__raw) : new Uint8ClampedArray(cv.getContext('2d').getImageData(0, 0, w, h).data);
  if (cv.__alpha && cv.__alpha.length === w * h) for (let i = 0; i < w * h; i++) d[i * 4 + 3] = cv.__alpha[i];
  return { w, h, d };
}
function rgbaResize(src, W, H) { // promedio por caja (achicar) o bilineal (agrandar)
  if (src.w === W && src.h === H) return src;
  const out = new Uint8ClampedArray(W * H * 4), sx = src.w / W, sy = src.h / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = x * sx, y0 = y * sy, x1 = Math.max(x0 + 1e-3, (x + 1) * sx), y1 = Math.max(y0 + 1e-3, (y + 1) * sy), acc = [0, 0, 0, 0]; let n = 0;
    for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) { const i = (Math.min(src.h - 1, yy) * src.w + Math.min(src.w - 1, xx)) * 4; for (let c = 0; c < 4; c++) acc[c] += src.d[i + c]; n++; }
    for (let c = 0; c < 4; c++) out[(y * W + x) * 4 + c] = acc[c] / n;
  }
  return { w: W, h: H, d: out };
}
// terreno de varias capas (máscara + 4 detalles, el shader multicapa de AC): RBR no lo tiene, se hornea en una sola textura
function rbrBakeChan(mat, D) {
  const base = rgbaOf(TEX[mat]), W = rbrPow2(base.width || base.w, 2048), H = rbrPow2(base.h, 2048), b = rgbaResize(base, W, H);
  const mk = TEX['mk_' + mat], m = rgbaResize(rgbaOf(mk), W, H), T = DETAIL.terrain(), mult = D.mult || 1;
  const tw = Math.max(4, Math.round(W / mult)), th = Math.max(4, Math.round(H / mult)), dets = [T.R, T.G, T.B, T.A].map(c => rgbaResize(rgbaOf(c), tw, th));
  const out = new Uint8ClampedArray(W * H * 4), mg = D.magic || 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, j = ((y % th) * tw + (x % tw)) * 4, wsum = (m.d[i] + m.d[i + 1] + m.d[i + 2] + m.d[i + 3]) || 1;
    for (let c = 0; c < 3; c++) { let v = 0; for (let k = 0; k < 4; k++) v += dets[k].d[j + c] * m.d[i + k]; out[i + c] = b.d[i + c] * (v / 255 / 255) * mg * (255 / Math.max(255, wsum)) * 255 / 255; }
    out[i + 3] = 255;
  }
  return { w: W, h: H, d: out };
}
function rbrTexture(mat) {
  const D = DETAIL.of(mat);
  if (D && D.chan && TEX['mk_' + mat]) return rbrBakeChan(mat, D);
  const src = rgbaOf(TEX[mat]), W = rbrPow2(src.w), H = rbrPow2(src.h);
  return rgbaResize(src, W, H);
}
const RBR_NOTE = { horquilla: 'HAIRPIN', 1: '90', 2: 'K', 3: 'MEDIUM', 4: 'FAST', 5: 'EASY', 6: 'FLAT', leve: 'FLAT' };
function rbrNoteId(nt) {
  if (nt.kind === 'curva') { const m = /^(izq|dcha) (\S+)/.exec(nt.txt); if (!m) return null; const g = RBR_NOTE[m[2]] || 'MEDIUM', side = m[1] === 'izq' ? 'LEFT' : 'RIGHT';
    return g === 'HAIRPIN' ? 'NOTE_HAIRPIN' + side : g === '90' ? 'NOTE_' + side + '90' : 'NOTE_' + g + side; }
  return { cresta: 'NOTE_OVERCREST', pozo: 'NOTE_BUMP', salto: 'NOTE_JUMP', sup: 'NOTE_CARE', puente: 'NOTE_BRIDGE' }[nt.kind] || null;
}
async function addRBRPackage(R, target, slug) {
  const r = R.res, T = r.total, n = r.n;
  const base = `rbr_${slug}/`;
  const put = typeof target === 'function' ? target : async (name, data, opts) => {
    if (target && target.file) return target.file(name, data);
  };
  const f = { file: async (name, data, opts) => put(base + name, data, opts) };
  // qué mallas van: RBR no tiene niveles de detalle por objeto como AC, así que se deja una sola versión de cada árbol
  const objetos = {}, used = new Set(); let omit = 0;
  for (const m of R.meshes) {
    const fis = (/^\d+([A-Z]+)$/.exec(m.name) || [])[1] || null, L = m.lod;
    let cat = 'cerca';
    if (L && L[0] > 0 && L[1] >= 20000) cat = 'omitir';                       // lámina lejana que duplica un árbol 3D
    else if (/^TREES_A0/.test(m.name) && L && L[1] === 110) cat = 'omitir';    // árbol completo de cerca: queda su versión simple
    else if (L && L[0] === 0 && L[1] >= 20000) cat = 'lejos';                  // árboles lejanos (láminas)
    else if (m.far || /^far_/.test(m.name)) cat = 'lejos';                     // Etapa 7: horizonte y referencias lejanas
    objetos[m.name] = { fis, rbr: cat };
    if (cat === 'omitir') omit++; else used.add(m.mat);
  }
  const keep = R.meshes.filter(m => objetos[m.name].rbr !== 'omitir');
  $('#prog').textContent = 'RBR: escribiendo el modelo…'; await tick();
  // el modelo en varias partes: un .obj de un tramo largo pasa el límite de texto del navegador (~500 millones de caracteres)
  const modelo = []; { let part = [], nv = 0; const flush = async () => { if (!part.length) return; const nm = `track_${String(modelo.length + 1).padStart(2, '0')}.obj`; await f.file(nm, Core.toOBJ(part, 'track.mtl'), { compression: 'DEFLATE' }); modelo.push(nm); part = []; nv = 0; await tick(); };
    for (const m of keep) { part.push(m); nv += m.v.length; if (nv > 600000) await flush(); } await flush(); }
  const texturas = {};
  let k = 0;
  for (const mat of used) {
    if (!TEX[mat]) continue;
    $('#prog').textContent = `RBR: texturas DDS ${++k}/${used.size}…`; await tick();
    const sbSt = sbFullBegin(mat); let t; try { t = rbrTexture(mat); } finally { sbFullEnd(sbSt); } let alfa = false; for (let i = 3; i < t.d.length; i += 16) if (t.d[i] < 245) { alfa = true; break; }
    await f.file(`texturas/${mat}.dds`, rgbaToDDS(t.d, t.w, t.h, alfa), { compression: 'STORE' });
    texturas[mat] = { dds: `texturas/${mat}.dds`, alfa, w: t.w, h: t.h };
  }
  await f.file('track.mtl', Core.toMTL([...used].filter(m => texturas[m]).map(m => [m, texturas[m].dds, '1 1 1'])), { compression: 'DEFLATE' });
  // Etapa 5 · detalle fino de la calzada para RBR (segunda textura, DOUBLE_TEXTURE): la tira del camino (rs_N, ~4 cm/px) se ve genérica
  // de cerca. Se suma un detalle de 2 × 2 m a ~2 mm/px hecho de las fotos de cada piso; su alfa es la máscara de piedras (más donde
  // la foto tiene contraste local) y RBR lo mezcla con la tira: lerp(tira, detalle, alfa). Elegido por la superficie física de cada malla.
  let detalle = null;
  if (RGLIB.on()) { const W2 = 1024, PPM = W2 / 2, mk = (it, seed, stones) => { if (!it) return null; const r0 = RGLIB.detail(it, W2, W2, PPM, seed, true, null, stones ? RGLIB.item('stones_e') : null, stones ? (+RGLIB.cfg.stones || 0) * 1.5 : 0);
      const d = r0.cv.getContext('2d').getImageData(0, 0, W2, W2).data, L = new Float32Array(W2 * W2); for (let i = 0; i < L.length; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
      const box = (A, r, dx) => { const B2 = new Float32Array(A.length); for (let y = 0; y < W2; y++) for (let x = 0; x < W2; x++) { let t = 0; for (let q = -r; q <= r; q++) { const X = dx ? (x + q + W2) % W2 : x, Y = dx ? y : (y + q + W2) % W2; t += A[Y * W2 + X]; } B2[y * W2 + x] = t / (2 * r + 1); } return B2; };
      const Mn = box(box(L, 12, 1), 12, 0), out = new Uint8ClampedArray(d.length);
      for (let i = 0; i < L.length; i++) { const a = Math.max(0.2, Math.min(0.85, 0.3 + Math.abs(L[i] - Mn[i]) / 255 * 3.2)); out[i * 4] = d[i * 4]; out[i * 4 + 1] = d[i * 4 + 1]; out[i * 4 + 2] = d[i * 4 + 2]; out[i * 4 + 3] = a * 255; }
      return out; };
    const tP = mk(RGLIB.item('det_road_e') || RGLIB.item('det_road'), 5101, true), tR = mk(RGLIB.item('det_road'), 5103, false);
    if (tP && tR) { $('#prog').textContent = 'RBR: detalle fino de la calzada…'; await tick();
      for (const [nm, a] of [['det_pedregoso', tP], ['det_ripio', tR]]) { await f.file(`texturas/${nm}.dds`, rgbaToDDS(a, W2, W2, true), { compression: 'STORE' }); texturas[nm] = { dds: `texturas/${nm}.dds`, alfa: true, detalle: true, w: W2, h: W2 }; }
      detalle = { tile_m: 2, por_superficie: { STONY: 'det_pedregoso', STONYN: 'det_pedregoso', STONYL: 'det_pedregoso', STONYB: 'det_pedregoso', GRAVEL: 'det_ripio', GRAVELN: 'det_ripio', LOOSE: 'det_ripio', BANK: 'det_ripio' }, nota: 'segunda textura (DOUBLE_TEXTURE) sólo en la calzada; alfa = máscara de piedras' }; } }
  // driveline: el eje del camino con su altimetría final, cada ~6 m
  const st = Math.max(1, Math.round(6 / ((r.dist[1] - r.dist[0]) || 2))), idx = []; for (let i = 0; i < n; i += st) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  const pt = i => [+r.C[i][0].toFixed(3), +r.C[i][1].toFixed(3), +r.hs[i].toFixed(3)];
  const driveline = idx.map(pt), dAt = d => Math.max(0, Math.min(n - 1, Math.round(d / ((r.dist[1] - r.dist[0]) || 2))));
  // RBR mide las notas a lo largo de la driveline en 3D (con las subidas): se pasa cada distancia del eje (en planta) a esa medida
  const c3 = [0]; for (let k = 1; k < idx.length; k++) c3.push(c3[k - 1] + Math.hypot(...driveline[k].map((v, q) => v - driveline[k - 1][q])));
  const to3 = d => { let k = 1; while (k < idx.length - 1 && r.dist[idx[k]] < d) k++; const d0 = r.dist[idx[k - 1]], d1 = r.dist[idx[k]], t = Math.max(0, Math.min(1, (d - d0) / ((d1 - d0) || 1))); return c3[k - 1] + (c3[k] - c3[k - 1]) * t; };
  const start = Math.min(40, T * 0.03), finish = Math.max(start + 50, T - 60), end = Math.max(finish + 20, T - 8);
  const eventos = [{ nombre: 'Largada', id: 'EVENT_START', m: start },
    { nombre: 'Parcial 1 (a 1/3 del tramo: no hay parciales reales cargados)', id: 'EVENT_CHECKPOINT', m: start + (finish - start) / 3 },
    { nombre: 'Parcial 2 (a 2/3 del tramo)', id: 'EVENT_CHECKPOINT', m: start + (finish - start) * 2 / 3 },
    { nombre: 'Llegada', id: 'EVENT_FINISH', m: finish }, { nombre: 'Fin del tramo', id: 'EVENT_ENDSTAGE', m: end }].map(e => ({ ...e, m_eje: +e.m.toFixed(1), m: +to3(e.m).toFixed(1) }));
  const notas = []; for (const nt of R.info.notes || []) { const id = rbrNoteId(nt); if (id && nt.d > start && nt.d < finish) notas.push({ m: +to3(nt.d).toFixed(1), m_eje: +nt.d.toFixed(1), id, txt: nt.txt }); }
  const ic = dAt(Math.max(4, start - 18)), tg = r.T[ic];
  const auto = { m: +(start - r.dist[ic]).toFixed(1), pos: [+r.C[ic][0].toFixed(3), +r.C[ic][1].toFixed(3), +(r.hs[ic] + 0.4).toFixed(3)], rumbo: Math.atan2(tg[1], tg[0]) };
  // escalones esperados (Etapa 5): pozos hondos aprobados por el usuario (Etapa 4); el chequeo previo los cuenta aparte, no como error
  // sólo los pozos hondos: la diferencia del relieve con y sin 'pozos_hondos' (interruptor de la interfaz)
  const pozoOn = (d, tw, hw, P) => { const el = document.getElementById('geo_pozos_hondos'); if (!el || !el.checked) return false; let a = 0, b = 0;
    for (const s of [-tw, tw]) a = Math.min(a, RELIEF.at(d, s, hw, P)); el.checked = false; for (const s of [-tw, tw]) b = Math.min(b, RELIEF.at(d, s, hw, P)); el.checked = true; return b - a > 0.05; };
  const esperados = []; { const sp = 0.5; let cur = null; for (let d = 0; d < T; d += sp) { const P = r.ctxAt(d), hw = (r.W[dAt(d)] || 6) / 2, tw = RGMASK.at(d, 0, hw).tc; let zmin = 0;
      for (const s of [-tw, tw]) { const z = RELIEF.at(d, s, hw, P); if (z < zmin) zmin = z; }
      if (zmin < -0.07 && pozoOn(d, tw, hw, P)) { if (cur && d - cur.d1 < 2) { cur.d1 = d; cur.z = Math.min(cur.z, zmin); } else { cur = { d0: d, d1: d, z: zmin }; esperados.push(cur); } } }
    for (const e of esperados) { e.m = +to3((e.d0 + e.d1) / 2).toFixed(1); e.m_eje = +((e.d0 + e.d1) / 2).toFixed(1); e.r = +Math.max(1.5, (e.d1 - e.d0) / 2 + 1.5).toFixed(1); e.prof_m = +(-e.z).toFixed(3); e.tipo = 'pozo hondo (aprobado en la Etapa 4)'; delete e.d0; delete e.d1; delete e.z; } }
  const cnt = {}; for (const kk of r.SURF) cnt[kk] = (cnt[kk] || 0) + 1; const main = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
  const datos = { version: 1, generado: new Date().toISOString(), generador: (typeof BUILD !== 'undefined' && BUILD && BUILD.version) || '', nombre: R.o.name, carpeta: 'rbr_' + slug,
    pais: 'AR', autor: 'Generador de Pistas', superficie_rbr: main === 'ROAD' ? 'TARMAC' : main === 'SNOW' || main === 'ICE' ? 'SNOW' : 'GRAVEL', luz_vertices: 0.82,
    modelo, largo_driveline_m: +c3[c3.length - 1].toFixed(1), largo_eje_m: +T.toFixed(1), driveline, eventos, notas, auto, texturas, objetos, detalle_calzada: detalle, escalones_esperados: esperados,
    nota: 'Coordenadas en metros: x = este, y = norte, z = altura (Blender, Z arriba). La driveline es el eje del camino del generador.' };
  await f.file('rbr_datos.json', JSON.stringify(datos), { compression: 'DEFLATE' });
  if (RBR_FILES) for (const [name, txt] of Object.entries(RBR_FILES)) await f.file(name, /\.bat$/i.test(name) ? txt.replace(/\r?\n/g, '\r\n') : txt, { compression: 'DEFLATE' });
  log(`RBR: paquete rbr_${slug} con ${keep.length} mallas (${omit} duplicados de distancia omitidos), ${Object.keys(texturas).length} texturas DDS, ${eventos.length} eventos y ${notas.length} notas de ruta.`);
}

function blenderScript(R) {
  const E = R.spawnList.map(([n, p, f]) => `    ("${n}", (${p.map(v => v.toFixed(3)).join(', ')}), (${f.map(v => v.toFixed(4)).join(', ')})),`).join('\n');
  return `# Script de Blender (3.x / 4.x) - convierte track.obj en track.fbx listo para KsEditor
# Uso: blender --background --python blender_a_fbx.py
#  o en Blender: pestaña Scripting > Abrir este archivo > Ejecutar
import bpy, os
from mathutils import Vector, Matrix

AQUI = os.path.dirname(os.path.abspath(__file__))
OBJ = os.path.join(AQUI, "track.obj")
FBX = os.path.join(AQUI, "track.fbx")
# Si en el juego los autos aparecen mirando al revés, poné True y volvé a correr el script
INVERTIR_DIRECCION = False

EMPTIES = [
${E}
]

bpy.ops.wm.read_factory_settings(use_empty=True)
if hasattr(bpy.ops.wm, "obj_import"):
    bpy.ops.wm.obj_import(filepath=OBJ, forward_axis='NEGATIVE_Z', up_axis='Y')
else:
    bpy.ops.import_scene.obj(filepath=OBJ, axis_forward='-Z', axis_up='Y', split_mode='ON')

# limpiar nombres que agrega el importador viejo (ej. "1ROAD_asphalt")
for ob in list(bpy.data.objects):
    if ob.type == 'MESH' and '_' in ob.name and not ob.name.startswith(('LINES_', 'TREES_', 'ROCKS_')):
        ob.name = ob.name.split('_')[0]

for name, p, f in EMPTIES:
    fwd = Vector((f[0], f[1], 0)).normalized()
    if INVERTIR_DIRECCION:
        fwd = -fwd
    up = Vector((0, 0, 1))
    x = up.cross(fwd)
    m = Matrix((x, up, fwd)).transposed().to_4x4()
    m.translation = Vector(p)
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'ARROWS'
    e.empty_display_size = 2
    bpy.context.scene.collection.objects.link(e)
    e.matrix_world = m

bpy.ops.export_scene.fbx(filepath=FBX, use_selection=False, object_types={'EMPTY', 'MESH'},
    apply_unit_scale=True, apply_scale_options='FBX_SCALE_ALL', axis_forward='-Z', axis_up='Y',
    use_mesh_modifiers=True, mesh_smooth_type='FACE', add_leaf_bones=False, bake_anim=False,
    path_mode='COPY', embed_textures=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(AQUI, "track.blend"))
print("Listo:", FBX)
`;
}

// definición central de cada material (visual + geometría + física), para revisar y calibrar en pruebas
function materialsReport() {
  const G = g => Object.entries(g).map(([k, v]) => `${k} ${(+v).toFixed(2)}`).join(' · ');
  return ['MATERIALES DE LA PISTA — una sola definición por superficie (la clave KEY de surfaces.ini)', '',
    'Física: FRICTION (agarre, igual en todas las direcciones: AC no separa longitudinal y lateral), DAMPING (frena el auto: resistencia a la rodadura), SIN_HEIGHT/SIN_LENGTH (vibración del piso).',
    'Geometría: cuánto de cada irregularidad lleva la malla del camino (1 = ripio normal): ondul(ación), rut (huellas), berm (bordo de grava), corrug (serrucho), hole (baches), deep (pozos hondos), mound (montoncitos), erosion, water (surcos), morro, patch (parches de asfalto).',
    'Entre dos superficies, la geometría cambia de a poco en ~16 m; en la textura, ripio, tierra y barro comparten la tira continua del camino (la foto de ripio) y asfalto, mojado, nieve y hielo usan su propio material con borde neto.', '',
    ...Object.values(MATDEF).filter(m => m.phys).map(m => `${m.key} — ${m.name}\n  ${m.desc || ''}\n  física: FRICTION ${m.phys.mu} · DAMPING ${m.phys.damp} · SIN ${m.phys.sin.join(' / ')}\n  geometría: ${G(m.geo)}${m.lib.det ? `\n  detalle de la biblioteca: ${m.lib.det}` : ''}\n`)].join('\n');
}
// costados del camino: la cuneta, la cuneta húmeda y la banquina toman el agarre del suelo del medio del camino, apenas menor
// (cuneta −15 %, cuneta húmeda −4 %, banquina −3 %) y poco frenado extra: tocar la cuneta no puede hacer trompo ni dejar el auto sin agarre
const SIDE_SURF = { DITCH: { drop: 0.15, damp: 0.04, sin: 1.4, name: 'Cuneta' }, SOFT: { drop: 0.04, damp: 0.02, sin: 1.6, name: 'Cuneta húmeda' }, VERGE: { drop: 0.03, damp: 0.005, sin: 1.2, name: 'Banquina' } };
function surfDef(k) {
  if (SURF[k]) return SURF[k];
  const m = /^(DITCH|SOFT|VERGE)([A-Z]+)$/.exec(k), b = m && SURF[m[2]]; if (!b) return null; const q = SIDE_SURF[m[1]];
  return { name: `${q.name} (junto a ${b.name.toLowerCase()})`, mu: b.mu * (1 - q.drop), damp: +((b.damp || 0) + q.damp).toFixed(3), sin: [+(Math.max(0.003, (b.sin[0] || 0.003) * q.sin)).toFixed(4), b.sin[1] || 0.6], col: b.col, dirt: m[1] !== 'VERGE', dirtAdd: m[1] === 'VERGE' ? 0 : 1, csp: b.csp, cspMod: 'LOOSE', side: m[1], base: m[2] };
}
// AC busca cada clave de superficie DENTRO del nombre de la malla: si una clave contiene a otra (GRAVEL ⊂ DITCHGRAVEL, STONY ⊂ STONYN)
// AC no sabe cuál usar ("Mesh … CAN BE: A B") y puede darle a la cuneta el agarre del camino. Prueba en AC 18/11/2026.
// Solución: a las claves que contienen a otra se les intercala "_" cada 2 letras (DI_TC_HG_RA_VE_L): ya no contienen ninguna otra.
function acKeyMap(keys) { const all = ['ROAD', 'GRASS', 'KERB', 'SAND', ...keys], M = {};
  for (const k of all) M[k] = all.some(j => j !== k && k.includes(j)) ? k.match(/.{1,2}/g).join('_') : k;
  const v = Object.values(M), bad = v.filter(a => v.some(b => b !== a && b.includes(a))); if (bad.length) log('Claves de superficie que AC puede confundir: ' + bad.join(', '), 'warn');
  return M; }
// 10/12 (Lucas: lluvia sin Custom Shaders Patch). Sin CSP no hay lluvia que caiga ni secado, pero sí se puede exportar
// una PISTA MOJADA fija: texturas oscurecidas (dxtWet), charcos con geometría y menos agarre en surfaces.ini.
// Solo con Clima «Lluvia» (hum 1) o «Después de la lluvia» (0,7); «Húmedo» y «Seco» no tocan la física.
// Valores ESTIMADOS (a validar manejando): ripio/tierra −10 %, barro/arcilla −18 %, pasto −15 % con lluvia plena.
function wetFriction(k, s) {
  const hum = typeof aguaCfg === 'function' ? aguaCfg().hum : 0; if (!(hum >= 0.7) || (s && s.off)) return 1;
  const base = /^(MUD|CLAY|SOFT)/.test(k) ? 0.18 : /^(GRASS|VERGE|SIDE)/.test(k) || (s && s.side) ? 0.15 : /^(ROAD|KERB|ASPH)/.test(k) ? 0.12 : 0.10;
  return 1 - base * hum;
}
// 10/12 auditoría de superficies: CLAY y MUD son pisos del CAMINO (editor de superficie, huellones): DIRT_ADDITIVE 0 como el ripio,
// porque en AC sin CSP DIRT_ADDITIVE=1 ensucia las cubiertas a los pocos cientos de metros y se pierde agarre (ver docs/auditorias/superficies_2026_12).
function surfacesIni(keys, AK) {
  AK = AK || acKeyMap(keys);
  const list = ['ROAD', 'GRASS', 'KERB', 'SAND', ...keys.filter(k => !['ROAD', 'GRASS', 'SAND'].includes(k))];
  const extra = { KERB: { mu: 0.92, sin: [0.004, 0.3], damp: 0 }, SAND: { mu: 0.6, sin: [0, 0], damp: 0.3, off: true } };
  return `; Superficies de la pista. FRICTION = agarre (1 = asfalto seco). Podés ajustar los valores.\n; Ripio: DAMPING 0 y DIRT_ADDITIVE 0 en el camino (en AC sin CSP, DIRT_ADDITIVE=1 ensucia las cubiertas en ~250 m y el auto se queda sin agarre). Frenan el banco de las curvas y la cuneta.\n; DAMPING frena el auto (barro, nieve profunda). SIN_HEIGHT/SIN_LENGTH = irregularidad del suelo.\n; El camino de ripio está partido a lo ancho: huellas firmes (GRAVEL) y lomo central + bordes de ripio suelto con piedras (LOOSE),\n; así cada rueda tiene el agarre de lo que pisa. Baches, huellas hundidas, serrucho y pozos están en la malla (la suspensión los copia).\n\n` +
    list.map((k, i) => {
      const s = surfDef(k) || extra[k] || (() => { log(`Superficie desconocida "${k}" en la malla; se usa GRAVEL`, 'warn'); return SURF.GRAVEL; })();
      const wf = wetFriction(k, s);
      return `${MATDEF[k] && MATDEF[k].desc ? '; ' + MATDEF[k].desc + '\n' : s.side ? `; ${s.name}: ${SIDE_SURF[s.side].drop * 100} % menos agarre que el camino, sin frenado fuerte\n` : ''}${wf < 1 ? `; pista mojada (clima del generador): agarre × ${wf.toFixed(3)}\n` : ''}[SURFACE_${i}]\nKEY=${AK[k] || k}\nFRICTION=${(s.mu * wf).toFixed(3)}\nDAMPING=${s.damp}\nWAV=\nWAV_PITCH=0\nFF_EFFECT=NULL\nDIRT_ADDITIVE=${s.dirtAdd !== undefined ? s.dirtAdd : ['GRASS', 'SAND', 'SOFT'].includes(k) || s.dirt ? 1 : 0}\nIS_VALID_TRACK=${s.off ? 0 : 1}\nBLACK_FLAG_TIME=0\nBLACK_FLAG=0\nSIN_HEIGHT=${s.sin[0]}\nSIN_LENGTH=${s.sin[1]}\nIS_PITLANE=0\nVIBRATION_GAIN=${s.sin[0] ? 0.2 : 0}\nVIBRATION_LENGTH=${s.sin[0] ? 0.5 : 0}\n${s.csp ? `_EXT_SURFACE_TYPE=${s.csp}\n_EXT_SURFACE_TYPE_MODIFIER=${s.cspMod || 'REGULAR'}\n` : ''}`;
    }).join('\n');
}


// ---------- Línea de IA (ai/fast_lane.ai): la usan Assetto Corsa y los copilotos (Rally Copilot de CSP lee la posición
// del auto sobre esta línea: sin ella no hay distancia recorrida y el copiloto no canta nada). Formato v7 de Kunos
// (el mismo que leen Content Manager y ksEditor): puntos (x, y, z, distancia acumulada, id) + 18 datos por punto.
// Línea de carrera (03/12, "como TreCorsa"): banda elástica dentro del ancho del camino (deja 1,1 m al borde para
// el auto) que busca la curvatura mínima: abre en la entrada, toca el vértice y abre a la salida. Después un perfil de
// velocidad con el agarre de cada superficie, aceleración y frenada limitadas. Así los rivales de la computadora (IA)
// y el copiloto de CSP siguen una trazada de verdad y no el centro.
function racingLine(R, opt = {}) {
  const r = R.res, n = r.n, closed = !!R.closed;
  if (opt.center || n < 8) { const off = new Float32Array(n); return racingFinish(R, off); }
  const lim = new Float32Array(n), off = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  for (let i = 0; i < n; i++) { nx[i] = -r.T[i][1]; ny[i] = r.T[i][0]; lim[i] = Math.max(0, (r.W ? r.W[i] : 6) / 2 - 1.1); }
  // largada y llegada por el centro (las grillas y los controles están ahí)
  const ds = Math.max(0.5, r.total / Math.max(1, n - 1)), K0 = Math.max(2, Math.round(6 / ds));
  const idx = i => closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i));
  // varias escalas (40 → 6 m): las grandes arman el "afuera-adentro-afuera" de cada curva, las chicas lo ajustan
  for (const [Km, its] of [[40, 120], [25, 120], [14, 120], [6, 120]]) { const K = Math.max(2, Math.round(Km / ds));
  for (let it = 0; it < its; it++) {
    for (let i = 0; i < n; i++) {
      if (!closed && (i < K0 || i > n - 1 - K0)) { off[i] = 0; continue; }
      // mínima curvatura (biarmónico): P_i ≈ (−P_{i−2K} + 4P_{i−K} + 4P_{i+K} − P_{i+2K}) / 6
      const a2 = idx(i - 2 * K), a = idx(i - K), b = idx(i + K), b2 = idx(i + 2 * K), X = j => r.C[j][0] + nx[j] * off[j], Y = j => r.C[j][1] + ny[j] * off[j];
      const mx = (-X(a2) + 4 * X(a) + 4 * X(b) - X(b2)) / 6, my = (-Y(a2) + 4 * Y(a) + 4 * Y(b) - Y(b2)) / 6;
      const t = (mx - r.C[i][0]) * nx[i] + (my - r.C[i][1]) * ny[i];
      off[i] = Math.max(-lim[i], Math.min(lim[i], off[i] + 0.6 * (t - off[i])));
    }
  } }
  // suavizado leve para que no queden quiebres donde tocó el límite
  for (let pass = 0; pass < 3; pass++) { const c = Float32Array.from(off); for (let i = 1; i < n - 1; i++) off[i] = Math.max(-lim[i], Math.min(lim[i], (c[i - 1] + 2 * c[i] + c[i + 1]) / 4)); }
  return racingFinish(R, off);
}
function racingFinish(R, off) {
  const r = R.res, n = r.n, P = [], d = new Float64Array(n);
  for (let i = 0; i < n; i++) { const nx = -r.T[i][1], ny = r.T[i][0], o = off[i]; P.push([r.C[i][0] + nx * o, r.C[i][1] + ny * o, r.hs[i] + (r.SL ? r.SL[i] * o : 0)]); if (i) d[i] = d[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); }
  // curvatura de la trazada (3 puntos separados ~6 m) y velocidad
  const ds = Math.max(0.5, d[n - 1] / Math.max(1, n - 1)), K = Math.max(1, Math.round(6 / ds)), rad = new Float32Array(n), v = new Float32Array(n), g = 9.81;
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - K)], b = P[i], c = P[Math.min(n - 1, i + K)];
    const A = Math.hypot(b[0] - a[0], b[1] - a[1]), B = Math.hypot(c[0] - b[0], c[1] - b[1]), C = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    rad[i] = cr > 1e-6 ? Math.min(1e4, A * B * C / (2 * cr)) : 1e4;
    const mu = (r.SURF && typeof SURF !== 'undefined' && SURF[r.SURF[i]] && +SURF[r.SURF[i]].mu) || 0.7;
    v[i] = Math.min(55, Math.sqrt(mu * g * rad[i]));
  }
  const aAcc = 3.2, aBrk = 6.5;
  if (!R.closed) v[0] = 0;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * aAcc * (d[i] - d[i - 1])));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * aBrk * (d[i + 1] - d[i])));
  return { P, d, off, rad, v };
}
function aiLaneFile(R) {
  const r = R.res, n = r.n, buf = new ArrayBuffer(16 + n * 20 + 4 + n * 72 + 4), dv = new DataView(buf); let o = 0;
  const i32 = v => { dv.setInt32(o, v, true); o += 4; }, f32 = v => { dv.setFloat32(o, v, true); o += 4; };
  const L = R.racing || (R.racing = racingLine(R, { center: $('#aiRacing') && !$('#aiRacing').checked }));
  const P = i => [L.P[i][0], L.P[i][2] + 0.05, -L.P[i][1]]; // misma conversión de ejes que el .kn5: X = este, Y = arriba, Z = −norte
  i32(7); i32(n); i32(0); i32(0);
  for (let i = 0; i < n; i++) { const p = P(i); f32(p[0]); f32(p[1]); f32(p[2]); f32(L.d[i]); i32(i); }
  i32(n);
  for (let i = 0; i < n; i++) {
    const j = Math.min(n - 1, i + 1), seg = Math.max(0.01, L.d[j] - L.d[i]) || 2;
    const T = r.T[i], fx = T[0], fz = -T[1], gr = (L.P[j][2] - L.P[i][2]) / seg, hw = r.W[i] / 2 + 1;
    const vNext = L.v[Math.min(n - 1, i + 3)], brake = vNext < L.v[i] - 0.4 ? Math.min(1, (L.v[i] - vNext) / 4) : 0, gas = brake > 0 ? 0 : (L.v[j] > L.v[i] + 0.05 ? 1 : 0.6);
    // lado izq./der. medidos desde la trazada (el offset positivo es hacia la izquierda)
    f32(L.v[i]); f32(gas); f32(brake); f32(0); f32(L.rad[i]); f32(Math.max(0.5, hw - L.off[i])); f32(Math.max(0.5, hw + L.off[i])); f32(0); f32(0);
    f32(0); f32(1); f32(0); f32(seg); f32(fx); f32(0); f32(fz); f32(0); f32(gr);
  }
  i32(0); // sin grilla (AC y Content Manager la aceptan así)
  return new Uint8Array(buf);
}
// Cámaras de repetición (data/cameras_1.ini, 03/12): una cada ~180 m del lado de afuera de la curva, a 2,5 m de alto,
// mirando al camino; cada una cubre su tramo de la línea de IA (IN_POINT/OUT_POINT = fracción de la línea).
function camerasIni(R) {
  const r = R.res, n = r.n, L = R.racing || (R.racing = racingLine(R)), T = L.d[n - 1] || r.total, step = Math.max(80, Math.min(250, T / 60)), cams = [];
  for (let s0 = step / 2; s0 < T; s0 += step) {
    let i = 0; while (i < n - 1 && L.d[i] < s0) i++;
    // del lado de afuera de la curva (la curvatura con signo dice para qué lado dobla)
    const k = r.K ? r.K[i] || 0 : 0, side = k > 0 ? -1 : 1, hw = (r.W ? r.W[i] : 6) / 2, nx = -r.T[i][1], ny = r.T[i][0];
    const back = Math.max(0, i - Math.round(n * 25 / T)), cx = r.C[back][0] + nx * side * (hw + 7), cy = r.C[back][1] + ny * side * (hw + 7);
    let cz = r.hs[back] + 2.5; try { if (S.base && typeof S.base.height === 'function') { const t = S.base.height(cx, cy); if (isFinite(t)) cz = Math.max(cz, t + 2.2); } } catch (e) { }
    const tx = r.C[i][0], ty = r.C[i][1], tz = r.hs[i] + 0.8; let fx = tx - cx, fy = tz - cz, fz = -(ty - cy); const m = Math.hypot(fx, fy, fz) || 1; fx /= m; fy /= m; fz /= m;
    const a = Math.max(0, (s0 - step / 2) / T), b = Math.min(1, (s0 + step / 2) / T);
    cams.push({ pos: [cx, cz, -cy], fwd: [fx, fy, fz], a, b });
  }
  const L2 = ['[HEADER]', 'VERSION=3', `CAMERA_COUNT=${cams.length}`, 'SET_NAME=Generador (costado del camino)', ''];
  cams.forEach((c, k) => L2.push(`[CAMERA_${k}]`, `NAME=Cam ${k + 1}`, `POSITION=${c.pos.map(v => v.toFixed(2)).join(',')}`, `FORWARD=${c.fwd.map(v => v.toFixed(4)).join(',')}`, 'UP=0,1,0', 'MIN_FOV=8', 'MAX_FOV=45',
    `IN_POINT=${c.a.toFixed(5)}`, `OUT_POINT=${c.b.toFixed(5)}`, 'SHADOW_SPLIT0=50', 'SHADOW_SPLIT1=250', 'SHADOW_SPLIT2=1800', 'NEAR_PLANE=0.5', 'FAR_PLANE=3000', 'MIN_EXPOSURE=0', 'MAX_EXPOSURE=10000',
    'DOF_FACTOR=10', 'DOF_RANGE=10000', 'DOF_FOCUS=0', 'DOF_MANUAL=0', 'SPLINE=', 'SPLINE_ROTATION=0', 'FOV_GAMMA=0', 'SPLINE_ANIMATION_LENGTH=0', 'IS_FIXED=0', ''));
  return L2.join('\r\n');
}
// notas para Rally Copilot (CSP): mismo formato que guarda la app (versión 3). pos = fracción de la línea de IA,
// que tiene exactamente los mismos puntos y distancias que las notas → no hay corrimiento acumulado.
function rcNotesText(R) {
  const r = R.res, T = r.total, items = [];
  const deg = g => g === 'horquilla' ? 1 : g === 'leve' ? 6 : Math.min(6, Math.max(1, (+g || 3) + 1));
  for (const nt of R.info.notes || []) {
    const pos = Math.max(0, Math.min(1, nt.d / T)), hints = [];
    if (nt.kind === 'curva') { const m = /^(izq|dcha) (\S+)(.*)$/.exec(nt.txt); if (!m) continue; const mods = m[3];
      if (/cierra/.test(mods)) hints.push(5); if (/abre/.test(mods)) hints.push(6); if (/larga/.test(mods)) hints.push(3);
      items.push(`RouteItem(${m[1] === 'izq' ? 1 : 2},${deg(m[2])},${pos.toFixed(6)},{${hints.join(',')}})`); }
    else if (nt.kind === 'cresta') items.push(`RouteItem(6,${/fuerte/.test(nt.txt) ? 2 : 3},${pos.toFixed(6)},{})`);
  }
  return `{version=3,items={${items.join(',')}},metadata={name="Generador de pistas (${R.o.name.replace(/"/g, '')})",author="Generador de pistas"}}`;
}
// diagnóstico de alineación: compara el trazado original, el generado, la línea de IA, el minimapa y la malla del camino
function alignmentDiag(R, mp, margin) {
  const r = R.res, B = S.base, out = [];
  // 1) minimapa: píxel según map.ini (como lo calcula AC) contra píxel donde se dibujó el camino en map.png
  const sf = mp.sc, xo = -mp.mnx + margin * sf, zo = mp.mxy + margin * sf; let eMap = 0;
  for (let i = 0; i < r.n; i += 5) { const X = r.C[i][0], Z = -r.C[i][1], px = (X + xo) / sf, pz = (Z + zo) / sf, dx = margin + (r.C[i][0] - mp.mnx) / sf, dz = margin + (mp.mxy - r.C[i][1]) / sf; eMap = Math.max(eMap, Math.hypot(px - dx, pz - dz)); }
  out.push(`Minimapa (map.png + map.ini): error máximo ${eMap.toFixed(2)} px (${(eMap * sf).toFixed(2)} m). Escala ${sf.toFixed(3)} m/px, origen X ${xo.toFixed(1)}, Z ${zo.toFixed(1)}.`);
  // 2) línea de IA contra la malla del camino del .kn5 (vértices del centro)
  let eAI = 0, cnt = 0; const grid = new Map(); for (let i = 0; i < r.n; i++) { const k = Math.floor(r.C[i][0] / 10) + ',' + Math.floor(r.C[i][1] / 10); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  for (const m of R.meshes) { if (!m.road || !m.ds) continue; for (let v = 0; v < m.v.length; v += 7) { if (Math.abs(m.ds[v][1]) > 0.05) continue; const x = m.v[v][0], y = m.v[v][1]; let best = Infinity;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get((Math.floor(x / 10) + a) + ',' + (Math.floor(y / 10) + b)) || []) best = Math.min(best, Math.hypot(r.C[i][0] - x, r.C[i][1] - y));
      if (isFinite(best)) { eAI = Math.max(eAI, best); cnt++; } } }
  out.push(`Línea de IA (ai/fast_lane.ai) contra el centro del camino en el .kn5: separación máxima ${eAI.toFixed(2)} m en ${cnt} puntos. Largo ${r.total.toFixed(1)} m, ${r.n} puntos.`);
  // 3) trazado elegido en el mapa contra el eje generado (suavizado): corrimiento lateral
  if (B && B.pts && B.pts.length > 1) { let mx = 0, sum = 0, c = 0; const g2 = new Map(); for (let i = 0; i < r.n; i++) { const k = Math.floor(r.C[i][0] / 20) + ',' + Math.floor(r.C[i][1] / 20); (g2.get(k) || g2.set(k, []).get(k)).push(i); }
    for (const p of B.pts) { let best = Infinity; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of g2.get((Math.floor(p[0] / 20) + a) + ',' + (Math.floor(p[1] / 20) + b)) || []) best = Math.min(best, Math.hypot(r.C[i][0] - p[0], r.C[i][1] - p[1])); if (isFinite(best)) { mx = Math.max(mx, best); sum += best; c++; } }
    out.push(`Trazado original (mapa/GPS) contra el eje generado: corrimiento medio ${(sum / Math.max(1, c)).toFixed(2)} m, máximo ${mx.toFixed(2)} m (el máximo suele estar en curvas suavizadas).`); }
  out.push('Ejes: X = este, Y = altura, Z = −norte, 1 unidad = 1 m, sin rotación ni escala. Mismo origen en el .kn5, la línea de IA, map.ini y el eje_camino.csv.');
  return out.join('\n');
}

function drawOutline(R, maxSize, margin, line) {
  if (!R || !R.outline || !R.outline.length) return null;
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
  R.outline.forEach(C => C.forEach(p => { mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mny = Math.min(mny, p[1]); mxy = Math.max(mxy, p[1]); }));
  const sc = Math.max(1, Math.max(mxx - mnx, mxy - mny) / (maxSize - 2 * margin));
  const W = Math.ceil((mxx - mnx) / sc), H = Math.ceil((mxy - mny) / sc);
  const c = document.createElement('canvas'); c.width = W + 2 * margin; c.height = H + 2 * margin;
  const ctx = c.getContext('2d'); ctx.strokeStyle = '#fff'; ctx.lineWidth = line; ctx.lineJoin = ctx.lineCap = 'round';
  R.outline.forEach(C => { ctx.beginPath(); C.forEach((p, i) => { const X = margin + (p[0] - mnx) / sc, Y = margin + (mxy - p[1]) / sc; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); if (R.closed && R.outline.length === 1) ctx.closePath(); ctx.stroke(); });
  return { c, W, H, sc, mnx, mxy };
}

// Fase 2: clasificación por sectores del tramo (cada 100 m) para el informe del ZIP. Sólo datos ya disponibles en R/S.base.
function vegSectorRows(R) {
  const B = S.base;
  if (!R || !B || !B.P || !R.res || !R.res.dist || !R.res.C) return [];
  const c = B.P.fwd(PHOTOMAT.CENTER[0], PHOTOMAT.CENTER[1]), ctx = { centro: c, radio: PHOTOMAT.RADIUS, fotos: AB_REF.photos };
  const D = R.res.dist, C = R.res.C, ll = R.info && R.info.ll, total = D[D.length - 1] || 0, rows = []; let i = 0;
  for (let d = 0; d < total; d += 100) {
    while (i < D.length - 1 && D[i] < d) i++;
    const p = C[i]; if (!p) continue;
    const ev = VEGCLASS.evidence(p[0], p[1], ctx);
    rows.push({ desde_m: d, hasta_m: Math.min(d + 100, total), lat: ll && ll[i] ? ll[i][0].toFixed(5) : '', lon: ll && ll[i] ? ll[i][1].toFixed(5) : '',
      land: B.landAt(p[0], p[1]), nivel: ev.nivel, tipo: ev.tipo, evidencia: ev.evidencia });
  }
  return rows;
}
// SEG3-04: GPX/KML del eje con el nombre de la pista escapado (un «&» o «<» en el nombre dejaba el XML inválido).
// rows: [lat, lon, altitud, ...] ya formateados como texto. Prueba: tests/seg3_escape_timeout.test.js (parsea el XML).
function escXml(s) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])); }
function gpxEjeTexto(name, rows) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Generador de Pistas" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escXml(name)}</name><trkseg>\n` + rows.map(x => `<trkpt lat="${escXml(x[0])}" lon="${escXml(x[1])}"><ele>${escXml(x[2])}</ele></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>';
}
function kmlEjeTexto(name, rows) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>${escXml(name)}</name><LineString><altitudeMode>absolute</altitudeMode><coordinates>\n` + rows.map(x => `${x[1]},${x[0]},${x[2]}`).join('\n') + '\n</coordinates></LineString></Placemark></Document></kml>';
}
async function buildZip(R, opts) {
  const options = opts || {};
  const useCheckpoint = exportCheckpointMatches(options.kn5Meta, R) && !!options.kn5Blob;
  if (options.kn5Blob && !useCheckpoint) log('El checkpoint KN5 no coincide con el resultado actual (otra generación, mallas/texturas cambiadas o salida invertida): se vuelve a crear el .kn5.', 'err');
  await photoReady;
  const o = R.o, slug = slugify(o.name), trPrefix = `content/tracks/${slug}/`;
  // Biblioteca claude_v1 (Tarea B, fusión 24/11): AC no lee .obj sueltos — las instancias
  // de la Biblioteca se FUSIONAN como mallas del tramo ANTES de que el KN5 y el paquete
  // RBR consuman R.meshes, agrupadas por material (bark/leaves/rock ya llevan las
  // texturas de Claude). LOD: cerca (dr<=40 m) geometría completa; lejos queda el bosque
  // procedural. El visor no carga esto (solo el export), por regla de peso.
  if (window.BIBLIOTECA && BIBLIOTECA.listo && BIBLIOTECA.listo() && R.bibInstancias && R.bibInstancias.length && !R.__bibFusion) {
    $('#prog').textContent = 'Biblioteca: fusionando mallas claude_v1 al tramo…'; await tick();
    try {
      const repF = await BIBLIOTECA.instanciasAMallas(R, { fullDist: 40, fullMax: 400, lean: $('#treeLean') ? +$('#treeLean').value || 0 : 0, windAz: 0, usnea: $('#usnea') ? +$('#usnea').value || 0 : 0, leafVar: true });
      R.__bibFusion = repF;
      if (repF.meshes.length) { R.meshes.push(...repF.meshes);
        log('Biblioteca fusión: ' + repF.fusionadas + ' instancias completas en ' + repF.meshes.length + ' mallas (' +
          repF.meshes.map(m => m.name + '·' + m.v.length + 'v·' + m.f.length + 'f').join(', ') + '); ' + repF.lejos +
          ' lejanas siguen con el bosque procedural', 'ok'); }
      else log('Biblioteca fusión: sin instancias cercanas al camino (todo procedural)', 'ok');
      if (repF.faltantes && repF.faltantes.length) log('Biblioteca fusión: sin OBJ de ' + repF.faltantes.join(', '), 'err');
    } catch (e) { log('Biblioteca fusión: ' + (e.message || e), 'err'); }
  }
  if (typeof window !== 'undefined') window.__RENDER_PROFILES_SLUG__ = slug; // el panel "solo luz" usa el mismo slug del ZIP
  if (typeof RenderProfiles !== 'undefined') RenderProfiles.guardExport(RP_AC);
  else throw new Error('Falta el módulo de perfiles de render (config/render/ac.json). Exportación bloqueada.');
  const writer = options.writer || new ZipStreamWriter();
  if (!writer.entries || !writer.entries.length) {
    await writer.init(options.fileHandle || null);
  }
  EXPORT.mark('zip_start', { slug, streamed: !!writer.streamed, hasCheckpoint: !!useCheckpoint });
  const srcPrefix = $('#withSrc').checked ? `fuente_${slug}/` : null;
  const refPrefix = `referencia_rbr_btb/`;
  const usedMats = [...new Set(R.meshes.map(m => m.mat))];
  const keys = [...new Set(R.meshes.filter(m => !/^(LINES|TREES|ROCKS|STONES|BANNERS|OBJECTS|SIDEVIS|BIB|far)_/.test(m.name) && !m.far && !m.sideVis).map(m => m.name.replace(/^\d+/, '')))]; // Etapa 7: las bandas pintadas y el horizonte no son superficies físicas
  const kd = m => (m === 'line' || m === 'tree' || m === 'tuft' || m === 'lenga' || m === 'leaves' || m === 'leavesb' || m === 'leavesc' || m === 'usnea' || m === 'bark' || m.startsWith('side_') || m === 'people' || m.startsWith('tc_') || m.startsWith('rs_')) ? '1 1 1' : (TEXDEF[m] || SURF[MAT2KEY[m]] || { col: [128, 128, 128] }).col.map(v => (v / 255).toFixed(2)).join(' ');
  let rootSkip = null; // con layouts, los archivos de un solo layout no van en la raíz (AC armaría un layout extra roto)
  const ZN = filtroNombresZip(); // ERR-E2E-03: un nombre se escribe una sola vez (la Biblioteca pide la misma textura por cada tipo que la usa)
  const add = async (name, data, eopts) => { if (rootSkip && rootSkip(name)) return; if (!ZN.nuevo(name, data)) return; await writer.writeEntry(name, data, eopts); };
  EXPORT.mark('zip_aux_start');
  $('#prog').textContent = 'Escribiendo modelo 3D…'; await tick();
  if (srcPrefix) {
    await add(srcPrefix + 'track.obj', new Blob(Core.toOBJParts(R.meshes, 'track.mtl')), { compression: 'DEFLATE' }); await tick();
    await add(srcPrefix + 'track.mtl', Core.toMTL(usedMats.map(m => [m, m + '.png', kd(m)])).replace('map_Kd tree.png', 'map_Kd tree.png\nmap_d tree.png'), { compression: 'DEFLATE' });
    for (const m of usedMats) { if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada'); await add(srcPrefix + m + '.png', await canvasBlob(TEX[m]), { compression: 'STORE' }); }
    await add(srcPrefix + 'blender_a_fbx.py', blenderScript(R), { compression: 'DEFLATE' });
  }
  if ($('#withRBR') && $('#withRBR').checked && R.mode === 'route' && R.res) {
    if (typeof RenderProfiles !== 'undefined') RenderProfiles.guardExport(RP_RBR);
    else throw new Error('Falta el módulo de perfiles de render (config/render/rbr.json). Exportación bloqueada.');
    await addRBRPackage(R, (name, data, opts) => add(name, data, opts), slug);
  }
  if (PHOTOMAT.on) { $('#prog').textContent = 'Agregando materiales de fotos reales…'; await tick(); await addPhotoMatFiles((name, data, opts) => add(name, data, opts), refPrefix + 'materiales_aguas_blancas/'); }
  // Biblioteca claude_v1 (Tarea B, 24/11/2026): copiar al ZIP solo las mallas OBJ que usa
  // este tramo + el manifiesto (posición/tipo/variante/escala/giro). Lo pesado va al ZIP, no a la app.
  if (window.BIBLIOTECA && BIBLIOTECA.listo() && R.bibInstancias && R.bibInstancias.length) {
    $('#prog').textContent = 'Biblioteca: copiando mallas claude_v1…'; await tick();
    const repBib = await BIBLIOTECA.exportarMallasZIP(R, (n, d, o2) => add('biblioteca/' + n, d, o2), { prefijo: '' });
    log('Biblioteca: ' + repBib.copiados.length + ' archivos (mallas + texturas + manifiesto) para ' + repBib.instancias + ' instancias' + (repBib.faltantes.length ? ' — FALTAN (no se pudieron leer): ' + repBib.faltantes.join(', ') : ''), repBib.faltantes.length ? 'err' : 'ok');
  }
  const AK = acKeyMap(keys);
  // layouts (03/12, "como TreCorsa"): un tramo abierto sale con dos variantes en el mismo .kn5: ida y vuelta
  const useLayouts = R.mode === 'route' && !!R.res && !R.closed && (!$('#layouts') || $('#layouts').checked);
  if (useLayouts) { const solo = new Set(['data/surfaces.ini', 'data/map.ini', 'map.png', 'ai/fast_lane.ai', 'data/cameras_1.ini', 'data/generador_pacenotes.rc-notes', 'ui/outline.png', 'ui/preview.png', 'ui/ui_track.json'].map(x => trPrefix + x)); rootSkip = nm => solo.has(nm); }
  if (useCheckpoint && options.kn5Meta && !!options.kn5Meta.layouts !== useLayouts) throw new Error('El .kn5 guardado se hizo con otra opción de layouts: volvé a exportar sin reutilizar.');
  let kn5Blob = options.kn5Blob || null;
  let kn5Meta = options.kn5Meta || null;
  if (!useCheckpoint) {
    $('#prog').textContent = 'Creando el modelo .kn5 para Assetto Corsa…'; await tick();
    const ren = []; for (const m of R.meshes) { const mm = /^(\d+)([A-Z_]+)$/.exec(m.name); if (mm && AK[mm[2]] && AK[mm[2]] !== mm[2]) { ren.push([m, m.name]); m.name = mm[1] + AK[mm[2]]; } }
    const invert = $('#invertSpawn').checked;
    try { kn5Blob = await buildKN5(R, slug, invert, { noEmpties: useLayouts }); } finally { for (const [m, n] of ren) m.name = n; }
    kn5Meta = { slug, name: o.name, bytes: kn5Blob.size, sha256: await EXPORT.sha256(kn5Blob), createdAt: new Date().toISOString(), meshes: R.meshes.length, genId: R.genId, signature: exportSignature(R), invertSpawn: invert, layouts: useLayouts };
    EXPORT.checkpoint = { slug, kn5: kn5Blob, kn5Meta, genId: R.genId, zipDone: false, updatedAt: new Date().toISOString() };
    exportUpdateRecovery();
    EXPORT.mark('kn5_checkpoint', kn5Meta);
  } else {
    EXPORT.mark('kn5_checkpoint_reused', kn5Meta);
  }
  await add(trPrefix + slug + '.kn5', kn5Blob, { compression: 'STORE' });
  kn5Blob = null; // allow GC of blob reference after writing to ZIP/stream
  EXPORT.mark('kn5_written_to_zip');
  await add(trPrefix + 'data/surfaces.ini', surfacesIni(keys, AK), { compression: 'DEFLATE' });
  try { const S0 = SBP.mean || null, px = n => { const cv = TEX[n]; if (!cv || !cv.width) return null; const d = cv.getContext('2d').getImageData(0, Math.floor(cv.height / 2), cv.width, 1).data, o = []; for (let x = 0; x < cv.width; x += 32) o.push([d[x * 4], d[x * 4 + 1], d[x * 4 + 2], d[x * 4 + 3]]); return o; };
    const sbn = Object.keys(TEX).filter(k => /^sb_[LR]_\d+$/.test(k)).slice(0, 3);
    await add(trPrefix + 'data/debug_sb.json', JSON.stringify({ mode: EXPORT_MATERIAL_MODE, means: S0 ? { loose: S0.loose, dirt: S0.dirt, grass: S0.grass, shoulder: S0.shoulder, stones: S0.stones } : null, srcW: S0 && S0.src ? Object.fromEntries(Object.entries(S0.src).map(([k, v]) => [k, v ? [v.width, v.height] : null])) : null, sb: Object.fromEntries(sbn.map(n => [n, px(n)])), tex: Object.fromEntries(sbn.map(n => [n, TEX[n] ? [TEX[n].width, TEX[n].height, !!TEX[n].__sb, !!TEX[n].__raw] : null])) }), { compression: 'DEFLATE' }); } catch (e) { await add(trPrefix + 'data/debug_sb.json', String(e && e.stack || e), { compression: 'DEFLATE' }); } // test190: diagnóstico de la banda pintada
  try {
    if (typeof cspExtConfig === 'function') {
      const baseExt = cspExtConfig(R);
      const extra = (typeof RenderProfiles !== 'undefined') ? RenderProfiles.extConfig(RP_AC, baseExt) : '';
      await add(trPrefix + 'extension/ext_config.ini', baseExt + (extra ? '\r\n' + extra : ''), { compression: 'DEFLATE' });
    }
  } catch (e) { console.warn('ext_config', e); }
  const mp = (typeof drawOutline === 'function') ? drawOutline(R, 1600, 20, 6) : null;
  const mpSafe = mp || { W: 100, H: 100, sc: 1, mnx: 0, mxy: 0, c: null };
  await add(trPrefix + 'map.png', await canvasBlob(mp.c), { compression: 'STORE' });
  await add(trPrefix + 'data/map.ini', `[PARAMETERS]\nWIDTH=${mpSafe.W + 40}\nHEIGHT=${mpSafe.H + 40}\nMARGIN=20\nSCALE_FACTOR=${mpSafe.sc.toFixed(4)}\nX_OFFSET=${(-mpSafe.mnx + 20 * mpSafe.sc).toFixed(2)}\nZ_OFFSET=${(mpSafe.mxy + 20 * mp.sc).toFixed(2)}\nDRAWING_SIZE=10\nMAX_SIZE=1600\n`, { compression: 'DEFLATE' });
  if (R.mode === 'route' && R.res) {
    R.racing = null; await add(trPrefix + 'ai/fast_lane.ai', aiLaneFile(R), { compression: 'DEFLATE' });
    try { await add(trPrefix + 'data/cameras_1.ini', camerasIni(R), { compression: 'DEFLATE' }); } catch (e) { console.warn('cámaras', e); }
    log(`IA: trazada de carrera (${R.racing && R.racing.off ? 'se abre hasta ' + Math.max(...Array.from(R.racing.off, Math.abs)).toFixed(1) + ' m del centro' : 'centro'}), velocidad máx. ${(Math.max(...R.racing.v) * 3.6).toFixed(0)} km/h. Cámaras de repetición: data/cameras_1.ini.`, 'ok');
    await add(trPrefix + 'data/generador_pacenotes.rc-notes', rcNotesText(R), { compression: 'DEFLATE' });
    const diag = alignmentDiag(R, mp, 20); await add(refPrefix + 'diagnostico_alineacion.txt', diag + '\n', { compression: 'DEFLATE' }); log('Alineación: ' + diag.split('\n').slice(0, 3).join(' · '));
  }
  await add(trPrefix + 'ui/outline.png', await canvasBlob(drawOutline(R, 512, 16, 8).c), { compression: 'STORE' });
  if (PV.renderer) { PV.render(); const b = await new Promise(r => PV.renderer.domElement.toBlob(r, 'image/png')); if (b) await add(trPrefix + 'ui/preview.png', b, { compression: 'STORE' }); }
  const tags = R.mode === 'route' ? (R.closed ? ['circuit', 'real world'] : ['point to point', 'rally', 'real world']) : ['open world', 'real world'];
  if (o.snow) tags.push('snow');
  await add(trPrefix + 'MATERIALES.txt', materialsReport(), { compression: 'DEFLATE' });
  await add(trPrefix + 'VEGETACION.txt', VEGCLASS.report(vegSectorRows(R)) + (R.o && !R.o.veg ? '\nVegetación desactivada por el usuario (densidad 0): no se plantaron árboles.\n' : ''), { compression: 'DEFLATE' });
  { const rep = VALID.run(R); if (rep) { VALID.show(rep); await add(trPrefix + 'VALIDACION.txt', VALID.text(rep) + `\n\nAprobado por el usuario antes de exportar: ${$('#valOk') && $('#valOk').checked ? 'sí' : 'no (exportado sin aprobar)'}\n`, { compression: 'DEFLATE' }); log(`Validación: ${rep.zones.length} zonas para revisar (detalle en VALIDACION.txt y en el mapa).`); } }
  await add(trPrefix + 'LICENCIAS_DATOS.txt', licenciasDatosTexto(exportFuentesUsadas(R, usedMats)), { compression: 'DEFLATE' });
  await add(trPrefix + 'ui/ui_track.json', JSON.stringify({ name: o.name, description: `Generada desde datos reales (OpenStreetMap + elevación). ${(R.length / 1000).toFixed(2)} km.${S.imgStats && S.imgStats.src ? ' Texturas del terreno: ' + S.imgStats.src.attr : ''}`, tags, geotags: [R.lat0.toFixed(5), R.lon0.toFixed(5)], country: '', city: '', length: Math.round(R.length) + 'm', width: o.width + 'm', pitboxes: String(o.pits), run: R.closed ? 'clockwise' : '' }, null, 2), { compression: 'DEFLATE' });
  if (useLayouts) {
    // AC multi-layout: models_<layout>.ini junta el .kn5 grande (sin puntos de salida) con un .kn5 chico de cada layout que
    // trae AC_START/AC_PIT/AC_HOTLAP/AC_AB_*; cada layout tiene su carpeta (data/, ai/, map.png) y su ui/<layout>/.
    $('#prog').textContent = 'Armando layouts (ida y vuelta)…'; await tick();
    const RV = reversedRoute(R), LAY = [{ id: 'ida', R, nom: 'ida', emp: R.spawnList }, { id: 'vuelta', R: RV, nom: 'vuelta', emp: routeEmpties(RV.res, o, false) }];
    const mapIni = `[PARAMETERS]\nWIDTH=${mpSafe.W + 40}\nHEIGHT=${mpSafe.H + 40}\nMARGIN=20\nSCALE_FACTOR=${mpSafe.sc.toFixed(4)}\nX_OFFSET=${(-mpSafe.mnx + 20 * mpSafe.sc).toFixed(2)}\nZ_OFFSET=${(mpSafe.mxy + 20 * mpSafe.sc).toFixed(2)}\nDRAWING_SIZE=10\nMAX_SIZE=1600\n`;
    const mapPng = mp && mp.c ? await canvasBlob(mp.c) : null, outPng = await canvasBlob(drawOutline(R, 512, 16, 8).c);
    let prevPng = null; if (PV.renderer) { PV.render(); prevPng = await new Promise(r => PV.renderer.domElement.toBlob(r, 'image/png')); }
    for (const L of LAY) {
      const lp = trPrefix + L.id + '/', up = trPrefix + 'ui/' + L.id + '/';
      await add(trPrefix + `models_${L.id}.ini`, `[MODEL_0]\r\nFILE=${slug}.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n\r\n[MODEL_1]\r\nFILE=${slug}_${L.id}.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n`, { compression: 'DEFLATE' });
      await add(trPrefix + `${slug}_${L.id}.kn5`, spawnKN5(`${slug}_${L.id}`, L.emp), { compression: 'DEFLATE' });
      await add(lp + 'data/surfaces.ini', surfacesIni(keys, AK), { compression: 'DEFLATE' });
      await add(lp + 'data/map.ini', mapIni, { compression: 'DEFLATE' });
      if (mapPng) await add(lp + 'map.png', mapPng, { compression: 'STORE' });
      L.R.racing = null; await add(lp + 'ai/fast_lane.ai', aiLaneFile(L.R), { compression: 'DEFLATE' });
      try { await add(lp + 'data/cameras_1.ini', camerasIni(L.R), { compression: 'DEFLATE' }); } catch (e) { console.warn('cámaras', e); }
      if (L.id === 'ida') try { await add(lp + 'data/generador_pacenotes.rc-notes', rcNotesText(R), { compression: 'DEFLATE' }); } catch (e) { }
      await add(up + 'outline.png', outPng, { compression: 'STORE' }); if (prevPng) await add(up + 'preview.png', prevPng, { compression: 'STORE' });
      await add(up + 'ui_track.json', JSON.stringify({ name: `${o.name} (${L.nom})`, description: `${L.nom === 'ida' ? 'Sentido original' : 'Sentido contrario'}. Generada desde datos reales (OpenStreetMap + elevación). ${(R.length / 1000).toFixed(2)} km.`, tags, geotags: [R.lat0.toFixed(5), R.lon0.toFixed(5)], country: '', city: '', length: Math.round(R.length) + 'm', width: o.width + 'm', pitboxes: String(o.pits), run: '' }, null, 2), { compression: 'DEFLATE' });
    }
    log('Layouts: «ida» y «vuelta» en la misma pista (un solo .kn5 compartido; cada sentido con su largada, llegada, IA y cámaras). En Content Manager aparecen como dos variantes del tramo.', 'ok');
  }
  if (R.mode === 'route') {
    const r = R.res, g = R.info.grip, ll = R.info.ll;
    const tf = (v, d) => (v != null && typeof v.toFixed === 'function') ? v.toFixed(d) : '0';
  const rows = r.C.map((p, i) => [tf(ll[i] && ll[i][0], 7), tf(ll[i] && ll[i][1], 7), tf(r.hs[i] + R.h0, 2), tf(p && p[0], 2), tf(p && p[1], 2), tf(r.hs[i], 2), tf(r.dist[i], 1), tf(r.W[i], 2), tf(Math.atan(r.SL[i]) / D2R, 1), r.SURF[i], g.V[i] != null && typeof g.V[i].toFixed === 'function' ? g.V[i].toFixed(0) : '0']);
    await add(refPrefix + 'eje_camino.csv', 'lat,lon,altitud_m,x_este_m,y_norte_m,h_local_m,distancia_m,ancho_m,inclinacion_lateral_grados,superficie,vel_segura_kmh\n' + rows.map(x => x.join(',')).join('\n'), { compression: 'DEFLATE' });
    await add(refPrefix + 'eje_camino.gpx', gpxEjeTexto(o.name, rows), { compression: 'DEFLATE' });
    await add(refPrefix + 'eje_camino.kml', kmlEjeTexto(o.name, rows), { compression: 'DEFLATE' });
    const zr = []; let i0 = 0;
    for (let i = 1; i <= r.n; i++) if (i === r.n || r.SURF[i] !== r.SURF[i0]) { zr.push(`${r.dist[i0].toFixed(0)},${r.dist[i - 1].toFixed(0)},${r.SURF[i0]},${SURF[r.SURF[i0]].name},${SURF[r.SURF[i0]].mu}`); i0 = i; }
    await add(refPrefix + 'notas_de_ruta.txt', notesText(R), { compression: 'DEFLATE' });
    await add(refPrefix + 'zonas_superficie.csv', 'desde_m,hasta_m,clave,superficie,agarre\n' + zr.join('\n'), { compression: 'DEFLATE' });
    await add(refPrefix + 'puntos_criticos.csv', 'distancia_m,lat,lon,vel_segura_kmh,motivo\n' + g.crit.map(c => `${r.dist[c.i].toFixed(0)},${ll[c.i][0].toFixed(6)},${ll[c.i][1].toFixed(6)},${c.v.toFixed(0)},"${c.why}"`).join('\n'), { compression: 'DEFLATE' });
  }
  const b = R.bbox, hr = Math.max(o.res, Math.ceil(Math.max(b.maxx - b.minx, b.maxy - b.miny) / 2000));
  const nx = Math.floor((b.maxx - b.minx) / hr) + 1, ny = Math.floor((b.maxy - b.miny) / hr) + 1;
  const grid = new Float32Array(nx * ny); let gmin = Infinity, gmax = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [la, lo] = R.P.inv(b.minx + i * hr, b.maxy - j * hr); const h = DEM.sample(la, lo); grid[j * nx + i] = h; gmin = Math.min(gmin, h); gmax = Math.max(gmax, h); }
  const asc = [`ncols ${nx}`, `nrows ${ny}`, `xllcorner ${b.minx.toFixed(2)}`, `yllcorner ${b.miny.toFixed(2)}`, `cellsize ${hr}`, 'NODATA_value -9999'];
  for (let j = 0; j < ny; j++) { const row = []; for (let i = 0; i < nx; i++) row.push(grid[j * nx + i].toFixed(2)); asc.push(row.join(' ')); }
  await add(refPrefix + 'relieve.asc', asc.join('\n'), { compression: 'DEFLATE' });
  const hc = document.createElement('canvas'); hc.width = nx; hc.height = ny; const hctx = hc.getContext('2d'), im = hctx.createImageData(nx, ny);
  for (let k = 0; k < nx * ny; k++) { const gg = Math.round((grid[k] - gmin) / Math.max(1e-6, gmax - gmin) * 255); im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = gg; im.data[k * 4 + 3] = 255; }
  hctx.putImageData(im, 0, 0); await add(refPrefix + 'relieve_gris.png', await canvasBlob(hc), { compression: 'STORE' });
  await add(refPrefix + 'relieve_info.txt', `Relieve natural del terreno (sin aplanar el camino).\nAncho: ${nx} px, alto: ${ny} px, ${hr} m por pixel => ${((nx - 1) * hr).toFixed(0)} x ${((ny - 1) * hr).toFixed(0)} m\nAltura mínima: ${gmin.toFixed(1)} m, máxima: ${gmax.toFixed(1)} m (negro = mínima, blanco = máxima)\nCentro geográfico: ${R.lat0.toFixed(6)}, ${R.lon0.toFixed(6)}\nOrigen local (0,0) = ese centro. Altura base restada en el OBJ: ${R.h0} m\n`, { compression: 'DEFLATE' });
  if (ZN.repetidos.length) { const dif = ZN.repetidos.filter(x => !x.igual); log(`ZIP: ${ZN.repetidos.length} archivo(s) pedidos más de una vez se escribieron una sola vez` + (dif.length ? ` — ${dif.length} con OTRO contenido (quedó el primero): ${dif.slice(0, 5).map(x => x.nombre).join(', ')}` : '.'), dif.length ? 'err' : ''); }
  { const td = new TextDecoder(); await add('LEEME.txt', readme(R, slug, keys, writer.entries.map(en => td.decode(en.nameBytes))), { compression: 'DEFLATE' }); } // AC-05: el LEEME describe lo que de verdad quedó en el ZIP
  EXPORT.mark('zip_files_ready', { entries: writer.entries.length, bytes: writer.offset });
  $('#prog').textContent = writer.streamed ? 'Cerrando ZIP en disco…' : 'Comprimiendo ZIP…';
  const res = await writer.close();
  EXPORT.mark('zip_done', { size: res.size, streamed: !!res.streamed, entries: writer.entries.length });
  if (EXPORT.checkpoint && EXPORT.checkpoint.slug === slug) { EXPORT.checkpoint.zipDone = true; EXPORT.checkpoint.updatedAt = new Date().toISOString(); exportUpdateRecovery(); }
  return res;
}

// ERR-E2E-03 (13/12): filtro de nombres del ZIP. nuevo(nombre, datos) → true la primera vez; las siguientes devuelve false y anota
// { nombre, igual } (igual = mismo tamaño que el primero: la Biblioteca repite la misma textura; distinto tamaño = otro archivo).
function filtroNombresZip() {
  const tam = d => d == null ? 0 : typeof d === 'string' ? d.length : typeof d.size === 'number' ? d.size : typeof d.byteLength === 'number' ? d.byteLength : -1;
  const vistos = new Map(), repetidos = [];
  return { repetidos, nuevo(nombre, datos) { if (!vistos.has(nombre)) { vistos.set(nombre, tam(datos)); return true; } repetidos.push({ nombre, igual: vistos.get(nombre) === tam(datos) }); return false; } };
}
// ---------- AC-05 / SEG-08: LEEME.txt y LICENCIAS_DATOS.txt salen de lo que REALMENTE lleva esta exportación ----------
// Antes eran texto fijo y se contradecían con el ZIP («falta el kn5», «sin línea de IA», «cuneta −3–4 %» cuando es −15 %).
// LIC_FUENTES: catálogo de fuentes posibles con la licencia DOCUMENTADA en el repo (docs/LICENCIAS_ASSETS.md,
// assets_fuente/pisos/LICENCIAS.md, assets/MANIFIESTO.csv, assets/biblioteca/README.md). Lo que no tiene licencia
// documentada se marca «licencia no verificada — no redistribuir sin revisar»: no se inventa ninguna licencia.
const LIC_NO_VERIF = 'licencia no verificada — no redistribuir sin revisar';
const LIC_FUENTES = {
  osm: { grupo: 'mapas', nombre: 'Calles, agua y edificios: © colaboradores de OpenStreetMap, vía OpenFreeMap', licencia: 'ODbL 1.0 (Open Database License). Atribución obligatoria: «© colaboradores de OpenStreetMap». Una base de datos derivada se comparte con la misma licencia', estado: 'declarada' },
  copernicus: { grupo: 'elevacion', nombre: 'Elevación: ' + COP_ATTR, licencia: 'atribución obligatoria con el texto de arriba (es lo declarado en el repo; el texto completo de la licencia no está incluido)', estado: 'declarada' },
  terrarium: { grupo: 'elevacion', nombre: 'Elevación: Terrain Tiles Terrarium (AWS Open Data / Mapzen)', licencia: 'datos abiertos de AWS Open Data; la licencia de cada fuente que los compone no está verificada en el repo', estado: 'no_verificada' },
  dem_usuario: { grupo: 'elevacion', nombre: 'Elevación: archivo propio cargado por el usuario', licencia: 'la que tenga ese archivo: el generador no la conoce', estado: 'no_verificada' },
  esri_analisis: { grupo: 'analisis', nombre: 'Satélite Esri World Imagery (y Sentinel-2): solo para analizar (ancho del camino, piso, bosque). Ningún píxel de esas imágenes está en la pista', licencia: 'no se redistribuye', estado: 'no_incluida' },
  imagen_terreno: { grupo: 'texturas', nombre: 'Color del terreno tomado de una imagen aérea/satelital', licencia: '', estado: 'declarada' },
  generadas: { grupo: 'texturas', nombre: 'Texturas, máscaras y objetos generados por la app (procedurales: terreno, franjas, cartelería, alambrados, edificios)', licencia: 'propias del generador', estado: 'propia' },
  pisos_polyhaven: { grupo: 'texturas', nombre: 'Pisos de foto (asfalto, asfalto mojado, tierra, hielo): Poly Haven asphalt_02, asphalt_04, red_laterite_soil_stones (Amal Kumar), red_mud_stones, red_dirt_mud_01 — polyhaven.com', licencia: 'CC0 1.0 (dominio público), según assets_fuente/pisos/LICENCIAS.md', estado: 'declarada' },
  nieve_propia: { grupo: 'fotos', nombre: 'Piso de nieve: foto propia de Lucas Barria (IMG_1445)', licencia: 'propia del autor del proyecto', estado: 'propia' },
  fotos_lucas: { grupo: 'fotos', nombre: 'Cuneta y talud: texturas armadas con fotos propias de Lucas Barria (IMG_7013, IMG_7022)', licencia: 'propia del autor del proyecto (declarado en docs, sin manifiesto por archivo)', estado: 'propia' },
  tf_claude_v1: { grupo: 'fotos', nombre: 'Tiles de bordes tf_* (cordón, cuneta, pasto, coirón): texturas claude_v1 hechas con fotos propias de Lucas (Parque Nacional)', licencia: 'propia del autor del proyecto, según assets/biblioteca/README.md', estado: 'propia' },
  ripio_det: { grupo: 'texturas', nombre: 'Detalle del ripio del camino: det_ripio_T_tierra_8m_test33.dds, derivado de det_ripio_T.dds del paquete RBR 7006 (origen del original no documentado)', licencia: LIC_NO_VERIF, estado: 'no_verificada' },
  fotos_tdf_app: { grupo: 'fotos', nombre: 'Fotos de suelos y árboles de Tierra del Fuego incluidas en la app (assets_ui/foto_*.webp): autor y origen no documentados', licencia: LIC_NO_VERIF, estado: 'no_verificada' },
  ripio_ab: { grupo: 'fotos', nombre: 'Foto de ripio de Aguas Blancas (assets_ui/ripio_aguas_blancas.jpg): autor y origen no documentados', licencia: LIC_NO_VERIF, estado: 'no_verificada' },
  aguas_blancas_ref: { grupo: 'fotos', nombre: 'Materiales de Aguas Blancas: derivados de fotos de referencia (Street View, fotos de rally de terceros, capturas de video y fotos propias)', licencia: LIC_NO_VERIF + ' (incluye fotos de terceros)', estado: 'no_verificada' },
  polyhaven_lib: { grupo: 'texturas', nombre: 'Biblioteca libre de materiales: Poly Haven (polyhaven.com)', licencia: 'CC0 (guardada por material al descargarlo)', estado: 'declarada' },
  pack_dds: { grupo: 'texturas', nombre: 'Detalle fino del pack DDS local (carpeta «texture» de Drive, autor Nikolas)', licencia: 'permiso verbal del autor confirmado por Lucas el 18/11/2026, no verificado por escrito — no redistribuir sin revisar', estado: 'permiso_verbal' },
  biblioteca_claude_v1: { grupo: 'objetos', nombre: 'Mallas y texturas de la Biblioteca claude_v1 (lengas, piedras): hechas con fotos propias de Lucas (Parque Nacional)', licencia: 'propia del autor del proyecto, según assets/biblioteca/README.md (borrador, sin manifiesto por archivo)', estado: 'propia' },
};
// Texto de LICENCIAS_DATOS.txt (función pura: recibe la lista de fuentes usadas [{ id, detalle?, licencia? }]).
function licenciasDatosTexto(usadas) {
  const NOMB = { mapas: 'DATOS DE MAPAS', elevacion: 'ELEVACIÓN', texturas: 'TEXTURAS', fotos: 'FOTOGRAFÍAS', objetos: 'OBJETOS 3D', analisis: 'USADO SOLO PARA ANALIZAR (no incluido)' };
  const EST = { declarada: 'licencia declarada', propia: 'propia', permiso_verbal: 'PERMISO VERBAL, NO VERIFICADO POR ESCRITO', no_verificada: 'LICENCIA NO VERIFICADA', no_incluida: 'no incluido en la pista' };
  const filas = [], visto = new Set();
  for (const u of usadas || []) { const f = LIC_FUENTES[u.id]; if (!f) continue; const k = u.id + '|' + (u.detalle || ''); if (visto.has(k)) continue; visto.add(k); filas.push({ ...f, ...u, licencia: u.licencia || f.licencia, estado: u.estado || f.estado }); }
  const out = ['Fuentes usadas para generar ESTA pista (generado al exportar, según lo que se usó en esta exportación).', ''];
  for (const g of Object.keys(NOMB)) { const fg = filas.filter(f => f.grupo === g); if (!fg.length) continue; out.push(NOMB[g] + ':');
    for (const f of fg) out.push(`- ${f.nombre}${f.detalle ? ' — ' + f.detalle : ''}.`, `  Licencia: ${f.licencia || LIC_NO_VERIF} [${EST[f.estado] || EST.no_verificada}]`); out.push(''); }
  const malas = filas.filter(f => f.estado === 'no_verificada' || f.estado === 'permiso_verbal');
  out.push(malas.length ? `ATENCIÓN: ${malas.length} fuente(s) sin licencia verificada para redistribuir (marcadas arriba). Antes de publicar o compartir la pista, revisalas o reemplazalas.` : 'Todas las fuentes de esta exportación tienen licencia declarada o son propias.');
  out.push('Detalle y estado de cada asset: docs/LICENCIAS_ASSETS.md del generador.');
  return out.join('\n') + '\n';
}
// Qué fuentes usó esta exportación (lee el estado de la app: DEM, modo de materiales, pack, biblioteca, fotos).
function exportFuentesUsadas(R, usedMats) {
  const U = [], mats = new Set(usedMats || []), photo = typeof EXPORT_MATERIAL_MODE !== 'undefined' && EXPORT_MATERIAL_MODE === 'photo', usa = l => l.some(m => mats.has(m));
  U.push({ id: 'osm' });
  if (DEM.used && DEM.used.cop) U.push({ id: 'copernicus' });
  if (DEM.used && DEM.used.ter) U.push({ id: 'terrarium' });
  for (const r of DEM.custom || []) U.push({ id: 'dem_usuario', detalle: r.name });
  U.push({ id: 'generadas' });
  if (S.imgStats && S.imgStats.src) U.push({ id: 'imagen_terreno', detalle: S.imgStats.src.attr || S.imgStats.src.name, licencia: S.imgStats.src.lic || LIC_NO_VERIF, estado: S.imgStats.src.lic ? 'declarada' : 'no_verificada' });
  if (photo && typeof RBR_PHOTO_DDS === 'string' && RBR_PHOTO_DDS && (usa(['road', 'loose', 'ditch', 'ditchbot', 'ditchwall', 'ditchside', 'ditchmud', 'ditchrock', 'verge', 'mud']) || [...mats].some(m => /^rs_/.test(m)))) U.push({ id: 'ripio_det' });
  const pisos = Object.keys(PISO_FOTO).filter(m => mats.has(m) && PISOS_CV[PISO_FOTO[m][0]]);
  if (pisos.some(m => m !== 'snow')) U.push({ id: 'pisos_polyhaven' });
  if (pisos.includes('snow')) U.push({ id: 'nieve_propia' }); // SEG-08: el hielo (PISO_FOTO.ice) es la foto Poly Haven «hielo», no la foto propia de nieve
  if (photo && ((typeof CUNETA_DDS === 'string' && CUNETA_DDS && usa(['ditchwall', 'ditchbot'])) || (typeof TALUD_DDS === 'string' && TALUD_DDS && usa(['grass', 'side_c'])))) U.push({ id: 'fotos_lucas' });
  if (TF_PHOTOS && Object.keys(TF_PHOTOS).length && usa(Object.keys(TF_MAT))) U.push({ id: 'tf_claude_v1' });
  if (Object.keys(PHOTO_CANVAS).length && usa(['gravel', 'loose', 'wet', 'mud', 'forest', 'ditch', 'tree', 'snow', 'grass'])) U.push({ id: 'fotos_tdf_app' });
  if (PHOTO_CANVAS.ab && TEX.gravel === PHOTO_CANVAS.ab && mats.has('gravel')) U.push({ id: 'ripio_ab' });
  if (PHOTOMAT.on) U.push({ id: 'aguas_blancas_ref' });
  if (MATLIB.active) U.push({ id: 'polyhaven_lib' });
  if (PACK.on && PACK.items.length) U.push({ id: 'pack_dds', detalle: PACK.items.length + ' archivos' });
  if (R.bibInstancias && R.bibInstancias.length && window.BIBLIOTECA && BIBLIOTECA.listo && BIBLIOTECA.listo()) U.push({ id: 'biblioteca_claude_v1' });
  U.push({ id: 'esri_analisis' });
  return U;
}
// Texto de LEEME.txt (función pura). I = { nombre, slug, km, tipo, nieve, ediciones, archivos: [nombres en el ZIP],
// superficies: [{ clave, nombre, agarre, lado, caida, base }], mojada }. Todo lo que dice sale de I: si un archivo no
// está en `archivos`, el LEEME no lo promete.
function leemeTexto(I) {
  const A = I.archivos || [], tr = `content/tracks/${I.slug}/`, has = n => A.includes(n), pre = p => A.some(n => n.startsWith(p));
  // ERR-E2E-02 (AC-05): con layouts los archivos de cada sentido están en <pista>/ida/… y <pista>/vuelta/…, no en la raíz.
  // donde(rel) da la ruta real (relativa a la carpeta de la pista) de cada copia: ['data/surfaces.ini'] o ['ida/data/…', 'vuelta/data/…'].
  const donde = rel => { const o = []; if (has(tr + rel)) o.push(rel); for (const l of ['ida', 'vuelta']) if (has(tr + l + '/' + rel)) o.push(l + '/' + rel); return o; };
  const rutas = (rel) => donde(rel).join(' y '), surf = donde('data/surfaces.ini').length > 0, aiR = rutas('ai/fast_lane.ai');
  const kn5 = has(tr + I.slug + '.kn5'), ai = !!aiR, notas = A.some(n => n.startsWith(tr) && /generador_pacenotes\.rc-notes$/.test(n));
  const fuente = pre(`fuente_${I.slug}/`), rbr = pre(`rbr_${I.slug}/`), ref = pre('referencia_rbr_btb/'), lay = ['ida', 'vuelta'].filter(l => has(tr + `models_${l}.ini`));
  const cam = donde('data/cameras_1.ini').length > 0, csp = has(tr + 'extension/ext_config.ini'), mapa = A.some(n => n.startsWith(tr) && /map\.png$/.test(n));
  const pct = x => (Math.round(x * 1000) / 10).toString().replace('.', ',');
  const L = [];
  L.push(`PISTA: ${I.nombre}`, `Longitud: ${I.km.toFixed(2)} km · Tipo: ${I.tipo}${I.nieve ? ' · ' + I.nieve : ''}`, `Ediciones aplicadas: ${I.ediciones}`,
    'Datos y licencias de lo que se usó: ver LICENCIAS_DATOS.txt' + (has(tr + 'LICENCIAS_DATOS.txt') ? ` (en ${tr}).` : ' (no se incluyó en este ZIP).'), '', 'CONTENIDO DE ESTE ZIP');
  L.push(` ${tr}   -> carpeta de la pista para Assetto Corsa` + (kn5 ? ` (trae el modelo ${I.slug}.kn5)` : ` (SIN el modelo ${I.slug}.kn5: la exportación no lo generó)`));
  if (surf) L.push(`     ${rutas('data/surfaces.ini')} -> agarre de cada superficie (editable)`);
  if (ai) L.push(`     ${aiR} -> línea de IA (rivales de la computadora y copiloto)`);
  if (cam) L.push(`     ${rutas('data/cameras_1.ini')} -> cámaras de repetición`);
  if (csp) L.push('     extension/ext_config.ini -> ajustes para Custom Shaders Patch');
  if (lay.length) L.push(`     layouts: ${lay.join(' y ')} (cada sentido con su carpeta, su largada y su línea de IA)`);
  if (fuente) L.push(` fuente_${I.slug}/            -> modelo 3D (track.obj + texturas) y script de Blender`);
  if (rbr) L.push(` rbr_${I.slug}/               -> paquete para Richard Burns Rally (experimental)`);
  if (ref) L.push(' referencia_rbr_btb/        -> eje del camino (GPX/KML/CSV), zonas de superficie, puntos críticos y relieve');
  if (pre('biblioteca/')) L.push(' biblioteca/                -> mallas de la Biblioteca usadas en este tramo');
  L.push('', 'SUPERFICIES DE ESTA PISTA (el número delante del nombre del objeto solo lo numera; agarre = FRICTION de surfaces.ini):');
  for (const s of I.superficies || []) L.push(`     ${s.clave.padEnd(11)} ${s.nombre} — agarre ${s.agarre.toFixed(3)}${s.lado ? ` (${pct(s.caida)} % menos que el ${String(s.base || 'camino').toLowerCase()} de al lado)` : ''}`);
  if (I.mojada) L.push('     (pista mojada: los agarres ya incluyen la baja por el clima elegido)');
  L.push('     LINES_n  pintura (solo visual, sin física)', '     TREES_n  copas de los árboles (solo visual)', '     nWALL    troncos de los árboles cercanos al camino y piedras grandes: obstáculos sólidos, se choca', '     ROCKS_n  piedras chicas (solo visual)');
  L.push('', '======================== ASSETTO CORSA ========================');
  if (kn5) L.push(`LISTO PARA USAR: la carpeta ${tr} ya trae el modelo ${I.slug}.kn5.`, ' - Con Content Manager: arrastrá este ZIP (o la carpeta) a la ventana de Content Manager y confirmá la instalación.', ` - Sin Content Manager: copiá la carpeta content/tracks/${I.slug} dentro de …/steamapps/common/assettocorsa/content/tracks/.`, `Entrá en modo Práctica con la pista "${I.nombre}".`, '', 'Si los autos aparecen mirando para atrás: en el generador marcá "Invertir dirección de salida" y exportá de nuevo.');
  else L.push(`ATENCIÓN: este ZIP no trae ${I.slug}.kn5, así que Assetto Corsa no puede cargar la pista. Volvé a exportar.`);
  if (!fuente) L.push('', `Opcional (para retocar el modelo a mano): marcá "Incluir archivos fuente" al exportar y vas a tener fuente_${I.slug} con track.obj, sus texturas y blender_a_fbx.py.`);
  if (surf) L.push('', `Agarre: lo define ${rutas('data/surfaces.ini')} (FRICTION 1.0 = asfalto seco; los valores de esta pista están arriba). Si una superficie te parece muy o poco resbaladiza, cambiá ese número: no hace falta volver a exportar${donde('data/surfaces.ini').length > 1 ? ' (cada sentido tiene su copia: cambiá las dos)' : ''}. Con Custom Shaders Patch (CSP) el clima y la lluvia del juego se suman a estos valores.`);
  L.push('', 'Notas: ' + (ai ? `trae línea de IA (${aiR}): hay rivales de la computadora y el copiloto puede cantar.` : 'no trae línea de IA (sin rivales de la computadora; el copiloto de CSP no canta).') + ' Los túneles no se generan y los puentes siguen el terreno. Más allá del margen de terreno no hay suelo.' + (mapa ? ' El minimapa (map.png / map.ini) usa el mismo origen que el modelo' + (has('referencia_rbr_btb/diagnostico_alineacion.txt') ? ' (ver referencia_rbr_btb/diagnostico_alineacion.txt).' : '.') : ''));
  if (ai) L.push('', `COPILOTO (Rally Copilot de CSP, también la versión de eRally): usa ${aiR} para saber dónde está el auto. Activá la app, empezá desde la salida (modo Hotlap o Rally Stage) y elegí "Generated pacenotes".` + (notas ? ` También va ${rutas('data/generador_pacenotes.rc-notes') || 'data/generador_pacenotes.rc-notes'} con las notas del generador (mismo largo y mismos puntos que la línea de IA): si no aparece en la lista de la app, copialo a la carpeta de notas de Rally Copilot (Documents\\Assetto Corsa\\cfg\\…, la que abre el botón de notas de la app).` : '') + ' Codriver (Patrick Brunner) usa otro formato: no se genera.');
  if (ref) L.push('La "velocidad segura" y los puntos críticos son una estimación física simple (agarre, radio de curva, peralte y pendiente de entrada), no datos medidos del lugar.');
  if (ref || rbr) { L.push('', '======================== RICHARD BURNS RALLY ========================');
    if (rbr) L.push(`rbr_${I.slug}/: paquete experimental (no validado en el juego).`);
    if (ref) L.push('Con BTB (Bob\'s Track Builder):', ' - eje_camino.kml / .gpx: trazado real con alturas ya editadas (lomadas, saltos y peraltes en el CSV).', ' - zonas_superficie.csv: de qué metro a qué metro va cada superficie.', ' - relieve.asc o relieve_gris.png (+ relieve_info.txt): terreno.' + (fuente ? '\n - track.obj: referencia visual del trazado y del terreno.' : '')); }
  if (I.dificultad && I.dificultad.global) { const D = I.dificultad; L.push('', '======================== DIFICULTAD ESTIMADA ========================',
    `Índice global: ${D.global.indice.toFixed(1)} de 10 (km más difícil: ${D.global.km_mas_dificil}, ${D.global.maximo.toFixed(1)}). Es una estimación con pesos elegidos a criterio, NO calibrada con pilotos ni con tiempos reales.`,
    'Por km (curvas, combinaciones, visibilidad por crestas, pendiente, ancho, agarre del piso y saltos/ediciones):');
    for (const k of D.km) L.push(`     km ${k.km}: ${k.indice.toFixed(1)}${k.radio_min_m ? ` · radio mín. ${k.radio_min_m} m` : ''}${k.pendiente_max_pct != null ? ` · pendiente máx. ${String(k.pendiente_max_pct).replace('.', ',')} %` : ''} · ancho mín. ${String(k.ancho_min_m).replace('.', ',')} m`); }
  if (fuente) L.push('', '======================== OTROS PROGRAMAS ========================', 'track.obj abre en Blender, BeamNG (vía Blender), Unity, Unreal, etc. Ejes: Y arriba, X = este, -Z = norte, 1 unidad = 1 metro.');
  return L.join('\n') + '\n';
}
function readme(R, slug, keys, archivos) {
  const superficies = keys.map(k => { const q = surfDef(k); if (!q) return null; const wf = wetFriction(k, q); return { clave: k, nombre: q.name, agarre: q.mu * wf, lado: q.side || null, caida: q.side ? SIDE_SURF[q.side].drop : 0, base: q.base ? SURF[q.base].name : null, mojada: wf < 1 }; }).filter(Boolean);
  return leemeTexto({ nombre: R.o.name, slug, km: R.length / 1000, tipo: R.mode === 'route' ? (R.closed ? 'circuito cerrado' : 'tramo punto a punto') : 'mundo abierto', nieve: R.o.snow ? `Nieve desde ${R.o.snowAlt} m` : '', ediciones: S.edits.length, archivos, superficies, mojada: superficies.some(s => s.mojada), dificultad: R.res && R.res.dificultad });
}

// ---------- Vista 3D ----------
const PV = { renderer: null };
// LOD de vista previa: las texturas del visor se limitan a 512 px. Los canvas originales
// siguen intactos y son los que se escriben en el .kn5 (no se reemplazan ni se reescalan).
const PV_TEX_LOD = new WeakMap();
function pvCanvas(cv, max = 512) {
  if (!cv || !cv.width || !cv.height || (cv.width <= max && cv.height <= max)) return cv;
  let e = PV_TEX_LOD.get(cv);
  if (!e || e.max !== max) {
    const s = Math.min(max / cv.width, max / cv.height);
    const w = Math.max(1, Math.round(cv.width * s)), h = Math.max(1, Math.round(cv.height * s));
    e = { max, cv: scaleCanvas(cv, w, h) };
    PV_TEX_LOD.set(cv, e);
  }
  return e.cv;
}
// REN-01: caché de texturas del visor por fuente (lienzo). `ver` invalida la entrada si los bytes de la fuente cambiaron
// (p. ej. __raw de una máscara nueva). La textura vieja la siguen liberando sus materiales por conteo (pvOwnTex).
const PV_SHARED_TEX = new WeakMap();
function pvSharedTex(src, key, make, ver) {
  if (!src || typeof src !== 'object') return make(src);
  let e = PV_SHARED_TEX.get(src); if (!e) PV_SHARED_TEX.set(src, e = new Map());
  const hit = e.get(key); if (hit && hit.tex && (ver === undefined || hit.ver === ver)) return hit.tex;
  const tex = make(src); if (tex) e.set(key, { tex, ver }); return tex;
}
let PV_DEF_MASK = null; // máscara «todo R» única para los materiales sin máscara propia
function pvDefaultMask() { return PV_DEF_MASK || (PV_DEF_MASK = maskCanvas()); }
function dtPrototype(M0, fl, w, h) { const dt = new THREE.DataTexture(fl, w, h, THREE.RGBAFormat); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true; return dt; }
function pvDetail(mat, k) {
  const D = DETAIL.of(k); if (!D) return mat;
  { const T0 = DETAIL.terrain(); if (!T0 || !T0.R || !T0.G || !T0.B || !T0.A) return mat; } // sin detalle de piso: material simple
  if (PV.safe) return mat; // REN-02: después de perder el contexto WebGL el visor arranca sin detalle multicapa
  // REN-01: antes cada material creaba 4 CanvasTexture propias de 512×4096 (Three r128 sube una textura GL por
  // objeto Texture, aunque compartan el lienzo): la VRAM crecía con los km. Ahora la misma fuente da la misma
  // THREE.Texture (mismo repeat y filtros en todos los materiales); pvOwnTex lleva la cuenta de usuarios.
  const T = DETAIL.terrain(), txKey = 'det|' + ROAD_TILE_MULT, tx = c => pvSharedTex(c.cv || c, txKey, cv => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(ROAD_TILE_MULT, ROAD_TILE_MULT); return t; });
  const U = { dR: tx(T.R), dG: tx(T.G), dB: tx(T.B), dA: tx(T.A) }, M0 = TEX['mk_' + k];
  let mk = M0 && M0.__raw && THREE.DataTexture ? null : pvSharedTex(M0 || pvDefaultMask(), 'mk', cv => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; });
  if (!mk) mk = pvSharedTex(M0, 'mkraw', () => { let mk = new THREE.CanvasTexture(M0); // máscara con __raw: DataTexture sin premultiplicar, una por lienzo y por bytes
    const w = M0.width, h = M0.height, fl = new Uint8Array(w * h * 4); fl.set(M0.__raw); const dt = dtPrototype(M0, fl, w, h); mk.dispose && mk.dispose(); mk = dt; return mk; }, M0.__raw);
  U.mk = mk;
  const MV = D.multV || [1, 1, 1, 1];
  const { dR, dG, dB, dA } = U, detTrackAO = U.dA;
  pvOwnTex(mat, dR, dG, dB, mk, dA, detTrackAO);
  pvOwnTex(mat, U.dR, U.dG, U.dB, U.dA, U.mk || mk);
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { detR: { value: U.dR }, detG: { value: U.dG }, detB: { value: U.dB }, detA: { value: U.dA }, detTrackAO: { value: detTrackAO }, detMask: { value: U.mk }, detMult: { value: new THREE.Vector4(...MV) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDetUv;\nvarying vec2 vMaskUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvDetUv = uv;\nvMaskUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D detR,detG,detB,detA,detTrackAO,detMask;\nuniform vec4 detMult;\nvarying vec2 vDetUv;\nvarying vec2 vMaskUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 dm = texture2D(detMask, vMaskUv);
        vec3 dr = texture2D(detR, vDetUv * detMult.x).rgb;
        vec3 dg = texture2D(detG, vDetUv * detMult.y).rgb;
        vec3 db = texture2D(detB, vDetUv * detMult.z).rgb;
        vec3 da = texture2D(detA, vDetUv * detMult.w).rgb;
        float s = max(0.0001, dm.r + dm.g + dm.b + dm.a);
        diffuseColor.rgb *= mix(1.0, texture2D(detTrackAO, vUv).r, dm.a * 0.35);
        diffuseColor.rgb = (dr * dm.r + dg * dm.g + db * dm.b + da * dm.a) / s;`);
  };
  mat.customProgramCacheKey = () => 'v6multi'; // el shader no depende de k (todo va por uniforms): un programa compartido
  return mat;
}

function pvNormalTex(k, t) {
  if (!hasNormal(k) || !THREE.CanvasTexture) return null;
  const nt = new THREE.CanvasTexture(pvCanvas(normalOf(k))); nt.wrapS = t.wrapS; nt.wrapT = t.wrapT; return nt;
}
// Fase 2: cuando el pack trae AO/Rugosidad/Altura, el visor usa un material físico (sólo vista previa).
// R = aoMap, G = roughnessMap, B = bumpMap; la normal existente se conserva. Sin esos mapas sigue Phong/Lambert.
function pvOrm(k, t, nt, isEast) {
  if (!THREE.MeshStandardMaterial) return null;
  const spec = ormRoleFor(k, isEast); if (!spec) return null;
  const ao = ormTexture(spec.role, 0, spec.repeat), rgh = ormTexture(spec.role, 1, spec.repeat), hgt = ormTexture(spec.role, 2, spec.repeat);
  if (!ao && !rgh && !hgt) return null;
  const m = new THREE.MeshStandardMaterial({ map: t, normalMap: nt, aoMap: ao, roughnessMap: rgh, bumpMap: hgt, bumpScale: 0.02, roughness: 1, metalness: 0 });
  m.userData.orm = { role: spec.role, canales: 'R=AO G=rugosidad B=altura', tile_m: 2 };
  return m;
}
function pvMat(k) {
  if (PV.mats[k]) return PV.mats[k];
  if (String(k).startsWith('fade_') && !TEX[k]) TEX[k] = fadeCanvas(k); // v15
  const mat = pvDetail((() => {
    const t = new THREE.CanvasTexture(pvCanvas(TEX[k])); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (k === 'tree' || k === 'people' || k === 'tuft' || k === 'lenga' || k === 'leaves' || k === 'leavesb' || k === 'leavesc' || k === 'usnea' || String(k).startsWith('fade_')) { let mt = t; const cv = TEX[k];
      if (cv && cv.__raw && THREE.DataTexture) { const w = cv.width, h = cv.height, fl = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) fl.set(cv.__raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // sin premultiplicar: el borde conserva el color
        mt = new THREE.DataTexture(fl, w, h, THREE.RGBAFormat); mt.generateMipmaps = true; mt.minFilter = THREE.LinearMipmapLinearFilter; mt.magFilter = THREE.LinearFilter; mt.anisotropy = 4; mt.needsUpdate = true; }
      if (/^fade_(tr|mancha)_/.test(k)) { mt.wrapS = THREE.RepeatWrapping; mt.wrapT = THREE.ClampToEdgeWrapping; return new THREE.MeshLambertMaterial({ map: mt, transparent: true, depthWrite: false, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide }); } // 11/12 parches
      if (RODADA_VAR[k]) { mt.wrapS = THREE.ClampToEdgeWrapping; mt.wrapT = THREE.RepeatWrapping; // rodadas: se repiten a lo largo; transparencia suave como el alpha-to-coverage de AC
        return new THREE.MeshLambertMaterial({ map: mt, transparent: true, depthWrite: false, alphaTest: 0.02, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }); }
      mt.wrapS = mt.wrapT = THREE.ClampToEdgeWrapping; return new THREE.MeshLambertMaterial({ map: mt, alphaTest: 0.5, side: THREE.DoubleSide }); }
    if (k === 'fwire' || k === 'fgate') { let mt = t; const cv = TEX[k]; // Etapa 7: color sangrado bajo lo transparente (sin bordes negros al alejarse)
      if (cv && THREE.DataTexture) { if (!cv.__raw) { const w0 = cv.width, h0 = cv.height; cv.__raw = bleedRGB(cv.getContext('2d').getImageData(0, 0, w0, h0).data, w0, h0, 8); }
        const w = cv.width, h = cv.height, fl = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) fl.set(cv.__raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        mt = new THREE.DataTexture(fl, w, h, THREE.RGBAFormat); mt.generateMipmaps = true; mt.minFilter = THREE.LinearMipmapLinearFilter; mt.magFilter = THREE.LinearFilter; mt.wrapS = mt.wrapT = THREE.RepeatWrapping; mt.needsUpdate = true; }
      return new THREE.MeshLambertMaterial({ map: mt, alphaTest: 0.5, side: THREE.DoubleSide }); }
    if (k.startsWith('rs_') || k.startsWith('sb_')) { t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping; }
    if (k.startsWith('sb_')) { t.anisotropy = 8; return new THREE.MeshLambertMaterial({ map: t }); } // el detalle multicapa lo agrega pvDetail
    const nt = pvNormalTex(k, t);
    const isEast = !!(TEX[k] && TEX[k].__east > 0.5 && RGLIB.item('det_road_e'));
    const om = pvOrm(k, t, nt, isEast); if (om) return om;
    if (nt && THREE.MeshPhongMaterial) return new THREE.MeshPhongMaterial({ map: t, normalMap: nt, shininess: 4, specular: 0x0a0a0a });
    return new THREE.MeshLambertMaterial({ map: t, polygonOffset: k === 'line', polygonOffsetFactor: -2 });
  })(), k);
  // slots estándar: se registran aquí para que pvDispose no dependa de qué rama creó el material.
  pvOwnTex(mat, mat.map, mat.normalMap, mat.aoMap, mat.roughnessMap, mat.bumpMap, mat.alphaMap, mat.emissiveMap);
  return (PV.mats[k] = mat);
}
// OC-V1: la banda visual del costado (core.js crea SIDEVIS_* con material sb_* y m.sideVis) no proyecta sombras.
// La MISMA condición se usa en el visor y en el KN5 para evitar vetas negras / la línea S1-1 en un solo exportador.
function isSideVisMesh(m) { return !!(m && (m.sideVis || /^SIDEVIS_/i.test(m.name || '') || /^sb_/.test(m.mat || ''))); }
// agrega una malla a la vista 3D (y la recuerda para poder moverle los vértices después)
function pvAdd(m) {
  const pos = new Float32Array(m.v.length * 3), uv = new Float32Array(m.uv.length * 2), idx = new Uint32Array(m.f.length * 3);
  m.v.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[2]; pos[i * 3 + 2] = -v[1]; });
  m.uv.forEach((t, i) => { uv[i * 2] = t[0]; uv[i * 2 + 1] = t[1]; });
  m.f.forEach((f, i) => idx.set(f, i * 3));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (m.n && m.n.length === m.v.length) { const nr = new Float32Array(m.n.length * 3); m.n.forEach((q, i) => { nr[i * 3] = q[0]; nr[i * 3 + 1] = q[2]; nr[i * 3 + 2] = -q[1]; }); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); } else g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, pvMat(m.mat));
  // Fase 2: aoMap de Three.js r128 lee uv2. Se copia de uv sólo cuando el material lo necesita (no toca la geometría exportable).
  if (mesh.material.aoMap && !g.getAttribute('uv2')) g.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv), 2));
  mesh.userData.src = m; if (m.pvHide || m.physOnly) mesh.visible = false; mesh.receiveShadow = true; mesh.castShadow = !/^(TERRAIN|terrain|WATER|SKY)/i.test(m.name || '') && m.mat !== 'line' && !isSideVisMesh(m); if (mesh.castShadow && mesh.material.alphaTest > 0 && mesh.material.map) mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mesh.material.map, alphaTest: mesh.material.alphaTest }); PV.group.add(mesh); PV.byMesh.set(m, mesh);
  if (m.terrain) PV.terrain.push({ mesh, src: m, mat: mesh.material });
  return mesh;
}
function pvRemove(m) {
  const mesh = PV.byMesh && PV.byMesh.get(m); if (!mesh) return;
  PV.group.remove(mesh); mesh.geometry.dispose(); PV.byMesh.delete(m);
}
// copia las posiciones de la malla de origen a la vista 3D
function pvSync(m) {
  const mesh = PV.byMesh && PV.byMesh.get(m); if (!mesh) return;
  const g = mesh.geometry, a = g.attributes.position.array;
  for (let i = 0; i < m.v.length; i++) { const v = m.v[i]; a[i * 3] = v[0]; a[i * 3 + 1] = v[2]; a[i * 3 + 2] = -v[1]; }
  g.attributes.position.needsUpdate = true; if (!m.n) g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
}
function exportReleasePreview(opts) {
  const o = opts || {};
  try { if (typeof PVGRASS !== 'undefined') { if (PVGRASS.dispose) PVGRASS.dispose(); else if (PVGRASS.clear) PVGRASS.clear(); } } catch (e) { console.warn('pasto', e); }
  let nMat = 0, nGeo = 0;
  try {
    // REN-03: antes sólo se liberaba m.map; detalle, máscara, normal, AO, rugosidad y altura quedaban vivos en la GPU.
    // pvDispose libera todo lo registrado con pvOwnTex y respeta las texturas compartidas (conteo de usuarios).
    const done = new Set(), rel = m => { if (!m || done.has(m)) return; done.add(m); nMat++;
      if (m.userData && m.userData.pvTex) pvDispose(m);
      else { try { if (m.map && m.map.dispose) m.map.dispose(); } catch (e) { console.warn('visor: map.dispose', e); } try { if (m.dispose) m.dispose(); } catch (e) { console.warn('visor: dispose', e); } } };
    if (PV && PV.mats) for (const k in PV.mats) rel(PV.mats[k]);
    if (PV && PV.group) {
      while (PV.group.children.length) {
        const c = PV.group.children.pop();
        if (c.geometry) { c.geometry.dispose(); nGeo++; }
        if (c.material) for (const m of [].concat(c.material)) rel(m);
        if (c.customDepthMaterial) { try { c.customDepthMaterial.dispose(); } catch (e) { console.warn('visor: depth.dispose', e); } } // comparte el map con el material: sólo el material
      }
    }
  } catch (e) { console.warn('visor: liberar', e); }
  if (PV) { PV.terrain = []; PV.byMesh = new Map(); PV.mats = {}; }
  try { if (PV && PV.renderer && o.disposeRenderer) { PV.renderer.dispose(); if (PV.renderer.domElement && PV.renderer.domElement.parentNode) PV.renderer.domElement.parentNode.removeChild(PV.renderer.domElement); PV.renderer = null; PV.gen = (PV.gen || 0) + 1; } } catch (e) { console.warn('visor: renderer.dispose', e); }
  EXPORT.mark('preview_released', { disposeRenderer: !!o.disposeRenderer, materiales: nMat, geometrias: nGeo });
}

// REN-02: aviso sobre el lienzo (el log solo no alcanza: el usuario ve la vista en blanco).
function pvAviso(txt, ms) {
  const host = $('#viewer3d'); if (!host) return; let el = document.getElementById('pvAviso');
  clearTimeout(PV._avisoT);
  if (!txt) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'pvAviso'; el.setAttribute('role', 'status');
    el.style.cssText = 'position:absolute;left:12px;right:12px;top:12px;z-index:5;padding:10px 14px;background:rgba(20,24,28,.9);color:#fff;font:14px/1.4 system-ui,sans-serif;border-radius:6px;pointer-events:none';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; host.appendChild(el); }
  el.textContent = txt; if (ms) PV._avisoT = setTimeout(() => pvAviso(null), ms);
}
// Modo seguro: 1 = calidad rápida, sin detalle multicapa ni pasto 3D; 2 (tras 3 cortes) además dibuja hasta 1 km.
const PV_SAFE_STEP_MS = 30000;
function pvContextLost(ev) {
  ev.preventDefault(); PV.ctxLost = true; PV.lostCount = (PV.lostCount || 0) + 1; clearTimeout(PV._safeT);
  if (PV.controls && PV.camera) PV._camKeep = { p: PV.camera.position.clone(), t: PV.controls.target.clone() };
  pvAviso('La vista 3D se quedó sin memoria de video (¿hay otro juego abierto?). La vuelvo a armar en calidad reducida apenas el navegador la devuelva… La exportación no cambia.');
  log('La vista 3D se quedó sin memoria de video (¿hay otro juego abierto?). La vuelvo a armar en calidad reducida en cuanto el navegador la devuelva…', 'warn');
}
function pvContextRestored() {
  PV.ctxLost = false;
  setTimeout(async () => {
    try {
      PV.safe = PV.lostCount >= 3 ? 2 : 1;
      exportReleasePreview({ disposeRenderer: true });
      if (S.result) await showPreview(S.result, true);
      const ck = PV._camKeep; if (ck && PV.camera) { PV.camera.position.copy(ck.p); PV.controls.target.copy(ck.t); PV.controls.update(); PV.invalidate(3); }
      pvAviso('Vista 3D recuperada en calidad reducida (sin detalle fino ni pasto 3D' + (PV.safe > 1 ? ', solo lo cercano' : '') + '). Para volver a la calidad completa elegí «final» en la calidad de la vista.', 9000);
      log('Vista 3D recuperada en calidad reducida para que no se vuelva a cortar. La exportación no cambia.', 'ok');
      PV._safeT = setTimeout(pvSafeStep, PV_SAFE_STEP_MS);
    } catch (e) { pvAviso('No pude rearmar la vista 3D. Tocá «Ver en 3D» de nuevo.'); log('No pude rearmar la vista 3D (' + e.message + '). Tocá «Ver en 3D» de nuevo.', 'err'); }
  }, 300);
}
// Restauración gradual: si la vista aguantó sin cortarse, sube de «rápida» a «media» (resolución y sombras).
// El detalle multicapa y el pasto 3D vuelven sólo si el usuario elige «final».
function pvSafeStep() {
  if (!PV.renderer || PV.ctxLost || !PV.safe) return;
  if (PV.quality === 'rapida') { PV.setQuality('media', true); log('La vista 3D aguantó 30 s sin cortarse: subo a calidad media.', 'ok'); }
}
// Rearma los materiales del visor (p. ej. al salir del modo seguro) sin regenerar las mallas.
function pvRebuildMats() {
  if (!PV.byMesh) return;
  if (PV.mats) { for (const k in PV.mats) pvDispose(PV.mats[k]); PV.mats = {}; }
  for (const [m, mesh] of PV.byMesh) { const nm = pvMat(m.mat); if (PV.satMat && mesh.material === PV.satMat) continue; mesh.material = nm; if (mesh.material.aoMap && !mesh.geometry.getAttribute('uv2') && mesh.geometry.getAttribute('uv')) mesh.geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(mesh.geometry.getAttribute('uv').array), 2)); }
  for (const t of PV.terrain || []) t.mat = pvMat(t.src.mat);
  PV.invalidate(3);
}
// REN-04: culling por distancia. Conservador: sólo oculta (1) detalle decorativo con LOD corto de AC (piedras, ramas,
// cordón: lodOut ≤ 60 m) más allá de 3× su lodOut (mínimo 150 m), y (2) mallas que la niebla ya tapa del todo.
// Nunca toca terreno, horizonte, cielo ni agua; no saca nada de PV.byMesh (el editor y la selección siguen igual:
// el Raycaster de r128 no mira .visible) y no cambia la exportación.
function pvCullLimit(m, fogFar) {
  if (!m || m.terrain || m.mat === 'farland' || /^(TERRAIN|WATER|SKY|FARLAND|HORIZ)/i.test(m.name || '')) return Infinity;
  let d = fogFar;
  if (m.lod && m.lod[1] > 0 && m.lod[1] <= 60) d = Math.min(d, Math.max(150, m.lod[1] * 3));
  return d;
}
function pvFogFar() {
  const f = PV.scene && PV.scene.fog; let far = Infinity;
  if (f && f.isFog) far = f.far * 1.05; else if (f && f.isFogExp2 && f.density > 0) far = 2.4 / f.density; // exp2: a 2,4/k la niebla tapa > 99,6 %
  if (PV.safe > 1) far = Math.min(far, 1000);
  return far;
}
function pvCull(force) {
  if (!PV.byMesh || !PV.camera) return 0;
  const p = PV.camera.position, last = PV._cullAt;
  if (!force && !PV._cullDirty && last && Math.abs(p.x - last.x) + Math.abs(p.y - last.y) + Math.abs(p.z - last.z) < 25) return -1;
  PV._cullAt = p.clone(); PV._cullDirty = false;
  const far = pvFogFar(); let hidden = 0;
  for (const [m, mesh] of PV.byMesh) {
    const base = !(m.pvHide || m.physOnly); if (!base) { mesh.visible = false; continue; }
    const lim = pvCullLimit(m, far); let vis = true;
    if (lim < Infinity) { const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const bs = g.boundingSphere;
      vis = !bs || !isFinite(bs.radius) || p.distanceTo(bs.center) - bs.radius <= lim; }
    if (mesh.visible !== vis) { mesh.visible = vis; PV._dirty = true; }
    if (!vis) hidden++;
  }
  PV.culled = hidden; return hidden;
}

async function showPreview(R, keepCam) {
  $('#viewer').style.display = 'block';
  const host = $('#viewer3d');
  if (!PV.renderer) {
    PV.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    host.appendChild(PV.renderer.domElement);
    // 09/12 (video de Lucas: la vista 3D quedó con el cielo y solo las piedras, sin suelo ni camino): si la placa de video
    // se queda sin memoria (p. ej. con Assetto Corsa abierto) el navegador corta el contexto WebGL y las mallas grandes
    // (terreno, camino) no vuelven. Ahora se detecta y la vista se arma de nuevo sola.
    PV.renderer.domElement.addEventListener('webglcontextlost', pvContextLost, false);
    PV.renderer.domElement.addEventListener('webglcontextrestored', pvContextRestored, false); // REN-02: se rearma en calidad reducida
    PV.scene = new THREE.Scene(); PV.scene.fog = new THREE.Fog(0xc6cdd3, 220, 2600); // aire húmedo fueguino: los cerros del fondo se aclaran y pierden contraste
    try { const sk = makeSkyTex(); PV.scene.background = THREE.CanvasTexture ? new THREE.CanvasTexture(sk) : new THREE.Color(0x9fc3e0); } catch (e) { PV.scene.background = new THREE.Color(0x9fc3e0); }
    PV.camera = new THREE.PerspectiveCamera(55, 1, 0.3, 30000);
    PV.controls = new THREE.OrbitControls(PV.camera, PV.renderer.domElement);
    // Nivel 1 punto 2: el visor no pinta 60 veces por segundo si no pasa nada.
    // requestAnimationFrame sigue vivo para conservar inercia/damping, pero renderer.render
    // sólo se llama cuando hay un cambio real (cámara, edición, drive o invalidación explícita).
    PV._dirty = true; PV._frames = 2;
    PV.invalidate = (frames = 2) => { PV._dirty = true; PV._frames = Math.max(PV._frames || 0, frames); };
    PV.controls.addEventListener('change', () => PV.invalidate(2));
    // Etapa 5: sol con sombras (hemisférica más baja para que el sol marque el relieve de las piedras y el banco)
    PV.renderer.shadowMap.enabled = true; PV.renderer.shadowMap.type = THREE.PCFShadowMap; // PCF con radio: sombras blandas en el preset nublado
    PV.hemi = new THREE.HemisphereLight(0xdfe7f0, 0x4a473c, 0.5); PV.scene.add(PV.hemi);
    const sun = new THREE.DirectionalLight(0xfff3e2, 0.95); PV.sunDir = new THREE.Vector3(-0.45, 0.62, -0.64).normalize(); // sol del norte-noroeste, ~38° de altura
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -35; sc.right = sc.top = 35; sc.near = 1; sc.far = 600;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; PV.scene.add(sun); PV.scene.add(sun.target); PV.sun = sun;
    PV.sunFollow = (r) => { const t = PV.controls.target, R = r || 35; sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.updateProjectionMatrix(); sun.target.position.copy(t); sun.position.copy(t).addScaledVector(PV.sunDir, 250); sun.target.updateMatrixWorld(); };
    PV.group = new THREE.Group(); PV.scene.add(PV.group);
    { const cs = document.getElementById('cielo'); pvCielo(cs ? cs.value : 'hdri_overcast_soil_puresky'); if (cs) cs.onchange = () => pvCielo(cs.value); }
    const resize = () => { const w = host.clientWidth, h = host.clientHeight; PV.renderer.setSize(w, h, false); PV.camera.aspect = w / h; PV.camera.updateProjectionMatrix(); PV.invalidate(2); };
    new ResizeObserver(resize).observe(host); resize();
    PV.render = () => { if (!PV.renderer) return; const t0 = performance.now(); PV.renderer.render(PV.scene, PV.camera); const dt = performance.now() - t0; PV.msAvg = PV.msAvg ? PV.msAvg * 0.9 + dt * 0.1 : dt; };
    // 09/12 (pedido: vista previa rápida / media / final). Solo cambia cómo se DIBUJA la vista: resolución, sombras y pasto 3D.
    // No toca las mallas ni las texturas que se exportan (el ZIP sale igual en las tres).
    PV.setQuality = (q, auto) => { if (PV.safe && q === 'final' && !auto) { PV.safe = 0; pvRebuildMats(); } PV.quality = q; const dpr = window.devicePixelRatio || 1;
      PV.renderer.setPixelRatio(q === 'rapida' ? Math.min(0.6, dpr) : q === 'media' ? Math.min(1, dpr) : dpr);
      PV.renderer.shadowMap.enabled = q !== 'rapida'; if (PV.sun) PV.sun.castShadow = q !== 'rapida'; PV.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
      if (typeof PVGRASS !== 'undefined') { PVGRASS.on = q === 'final'; if (!PVGRASS.on && PVGRASS.clear) try { PVGRASS.clear(); } catch (e) { } }
      resize(); PV.msAvg = 0; if (!auto) { try { localStorage.setItem('gp_pvq', q); } catch (e) { console.warn('gp_pvq', e); } } { const qs = document.getElementById('pvQual'); if (qs && qs.value !== q) qs.value = q; }
      setTimeout(() => log(`Vista previa ${q === 'rapida' ? 'rápida' : q}: ${PV.msAvg ? PV.msAvg.toFixed(1) + ' ms por cuadro (medido)' : 'sin medir todavía'}. La exportación no cambia.`), 1500); };
    { const qs = document.getElementById('pvQual'); let q0 = 'final'; try { q0 = localStorage.getItem('gp_pvq') || 'final'; } catch (e) { } if (PV.safe) q0 = 'rapida'; /* REN-02: tras un corte arranca en rápida sin pisar la preferencia guardada */ if (qs) { qs.value = q0; qs.onchange = () => PV.setQuality(qs.value); } setTimeout(() => PV.setQuality(q0, !!PV.safe), 0); }
    PV.mats = {};
    setTimeout(edHookViewer, 0);
    PV.cull = pvCull; const gen = PV.gen = (PV.gen || 0) + 1; // al rearmar el renderer el bucle viejo se corta (antes quedaban dos dibujando)
    const loop = () => {
      if (PV.gen !== gen) return;
      requestAnimationFrame(loop);
      if ($('#viewer').style.display === 'none' || !PV.renderer) return;
      const p = PV.camera.position, t = PV.controls.target;
      const px = p.x, py = p.y, pz = p.z, tx = t.x, ty = t.y, tz = t.z;
      if (PV.drive) PV.drive();
      if (PV.onFrame) PV.onFrame();
      if (typeof PVGRASS !== 'undefined') { try { PVGRASS.update(); } catch (e) { PVGRASS.on = false; console.warn('pasto', e); } }
      PV.controls.update();
      if (PV.sunFollow && !PV.sunFixed) PV.sunFollow();
      const moved = p.x !== px || p.y !== py || p.z !== pz || t.x !== tx || t.y !== ty || t.z !== tz;
      if (PV.cull) { try { PV.cull(false); } catch (e) { console.warn('visor: culling apagado', e); PV.cull = null; } }
      if (PV.drive || moved || PV._dirty || PV._frames > 0) {
        PV.render(); PV._dirty = false;
        if (PV._frames > 0) PV._frames--;
      }
    }; loop();
  }
  while (PV.group.children.length) { const c = PV.group.children.pop(); c.geometry.dispose(); }
  PV.terrain = []; PV.byMesh = new Map();
  // pasar millones de vértices a geometría THREE toma segundos en tramos largos: se hace por lotes
  { const Y = Core.yieldIfOver; let t0pv = performance.now(), prvP = null;
    for (const m of R.meshes) { pvAdd(m); if ((prvP = Y(t0pv, 60)) != null) { await prvP; t0pv = performance.now(); } } }
  if (typeof PVGRASS !== 'undefined') { try { PVGRASS.clear(); PVGRASS.prep(R); if (PV.safe) PVGRASS.on = false; } catch (e) { console.warn('pasto', e); } }
  PV._cullDirty = true;
  $('#drive').style.display = R.mode === 'route' ? '' : 'none';
  if (PV.sat) loadSat().then(() => { applySat(); PV.invalidate(2); }).catch(() => {}); else { applySat(); PV.invalidate(2); }
  edRefresh();
  PV.invalidate(3);
  if (keepCam && PV.placed) return;
  PV.placed = true;
  const sp = R.spawnList[0];
  const cx = (R.bbox.minx + R.bbox.maxx) / 2, cy = (R.bbox.miny + R.bbox.maxy) / 2, size = Math.max(R.bbox.maxx - R.bbox.minx, R.bbox.maxy - R.bbox.miny);
  const tgt = sp ? new THREE.Vector3(sp[1][0], sp[1][2], -sp[1][1]) : new THREE.Vector3(cx, 0, -cy);
  PV.controls.target.copy(tgt);
  PV.camera.position.set(tgt.x - (sp ? sp[2][0] * 60 : 0), tgt.y + Math.min(400, size * 0.15 + 30), tgt.z + (sp ? sp[2][1] * 60 : size * 0.3));
  PV.drive = null; $('#drive').textContent = '▶ Recorrer'; PV.invalidate(3);
}
$('#closeViewer').onclick = () => { $('#viewer').style.display = 'none'; PV.drive = null; $('#drive').textContent = '▶ Recorrer'; };
$('#openViewer').onclick = () => { if (S.result) { $('#viewer').style.display = 'block'; PV.invalidate(3); } };
$('#viewSel').onclick = () => {
  const R = S.result; if (!R || !S.sel) return; $('#viewer').style.display = 'block'; PV.drive = null; $('#drive').textContent = '▶ Recorrer';
  const r = R.res, i = fixIdx((S.sel.d0 + S.sel.d1) / 2), j = fixIdx(Math.max(0, (S.sel.d0 + S.sel.d1) / 2 - 40));
  PV.controls.target.set(r.C[i][0], r.hs[i], -r.C[i][1]);
  PV.camera.position.set(r.C[j][0] - r.T[j][1] * 15, r.hs[j] + 12, -(r.C[j][1] + r.T[j][0] * 15));
  PV.invalidate(3);
};
$('#drive').onclick = () => {
  const R = S.result; if (!R || R.mode !== 'route') return;
  if (PV.drive) { PV.drive = null; $('#drive').textContent = '▶ Recorrer'; PV.invalidate(2); return; }
  const r = R.res; let d = S.sel ? S.sel.d0 : 0; $('#drive').textContent = '■ Parar'; PV.invalidate(2);
  const at = d => fixIdx(d);
  PV.drive = () => {
    d += 0.9; if (d >= r.total - 30) d = 0;
    const a = at(d), b = at(d + 25);
    PV.camera.position.set(r.C[a][0], r.hs[a] + 1.3, -r.C[a][1]); PV.controls.target.set(r.C[b][0], r.hs[b] + 1.0, -r.C[b][1]);
  };
};

S.edits = []; S.sel = null;
setMode('route'); $('#traceMode').onchange();

// la edición directa en 3D (selección, manipuladores, curvas) está en editor3d.js

PV.sat = false; PV.satTex = null; PV.satKey = null;
if ($('#satBtn')) $('#satBtn').onclick = async () => {
  PV.sat = !PV.sat; $('#satBtn').classList.toggle('on', PV.sat);
  if (PV.sat) { try { await loadSat(); } catch (e) { PV.sat = false; $('#satBtn').classList.remove('on'); log('No se pudo cargar la foto satelital: ' + e.message, 'err'); } }
  applySat(); PV.invalidate(2);
};
// máscara de bosque desde la foto satelital (Esri World Imagery): 0..1 = fracción de copa de árbol en celdas de 8 m
async function satVegMask(B) {
  const b = B.bbox, P = B.P, [n, w] = P.inv(b.minx, b.maxy), [s, e] = P.inv(b.maxx, b.miny);
  const tp = (lat, lon, z) => [(lon + 180) / 360 * 2 ** z, (1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * 2 ** z];
  let z = 16, X0, Y0, X1, Y1;
  for (; z > 11; z--) { [X0, Y0] = tp(n, w, z); [X1, Y1] = tp(s, e, z); if ((Math.floor(X1) - Math.floor(X0) + 1) * (Math.floor(Y1) - Math.floor(Y0) + 1) <= 160) break; }
  const tx0 = Math.floor(X0), ty0 = Math.floor(Y0), tx1 = Math.floor(X1), ty1 = Math.floor(Y1), TW = tx1 - tx0 + 1, TH = ty1 - ty0 + 1;
  const cv = document.createElement('canvas'); cv.width = TW * 256; cv.height = TH * 256;
  const ctx = cv.getContext('2d', { willReadFrequently: true }), jobs = [], got = new Uint8Array(TW * TH);
  for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) jobs.push([x, y]);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (jobs.length) {
      const [x, y] = jobs.pop();
      try { const bl = await fetchT(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, { ms: FETCH_MS.tesela, leer: r => r.ok ? r.blob() : null }); if (!bl) continue; ctx.drawImage(await createImageBitmap(bl), (x - tx0) * 256, (y - ty0) * 256); got[(y - ty0) * TW + (x - tx0)] = 1; } catch (err) { }
    }
  }));
  if (!got.some(v => v)) return null;
  const px = ctx.getImageData(0, 0, cv.width, cv.height).data, PW = cv.width, PH = cv.height;
  // píxel de copa: oscuro y verdoso/oliva (o marrón oscuro en invierno), no azul (agua)
  const isTree = k => { const r = px[k], g = px[k + 1], bl = px[k + 2], l = 0.3 * r + 0.59 * g + 0.11 * bl; return px[k + 3] > 0 && l < 92 && bl <= g + 6 && !(bl > r + 12 && bl > g) && ((g >= r * 0.95 && g >= bl) || l < 45); }; // copa: verde u oliva oscuro (la turba y la tierra marrón no)
  const C = 8, nx = Math.ceil((b.maxx - b.minx) / C) + 1, ny = Math.ceil((b.maxy - b.miny) / C) + 1, M = new Float32Array(nx * ny);
  const mpp = 156543.03 * Math.cos(((n + s) / 2) * D2R) / 2 ** z, rad = Math.max(1, Math.round(5 / mpp));
  let sum = 0, cnt = 0, gr = 0, gg = 0, gb = 0, gn = 0, t0v = performance.now(), prvV = null;
  for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) {
    const [la, lo] = P.inv(b.minx + i * C, b.miny + j * C), [fx, fy] = tp(la, lo, z);
    const X = Math.floor((fx - tx0) * 256), Y = Math.floor((fy - ty0) * 256), ti = Math.floor(X / 256), tj = Math.floor(Y / 256);
    if (X < 0 || Y < 0 || X >= PW || Y >= PH || !got[tj * TW + ti]) { M[j * nx + i] = -1; continue; }
    let t = 0, c = 0, sl = 0, sl2 = 0;
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const xx = X + dx, yy = Y + dy; if (xx < 0 || yy < 0 || xx >= PW || yy >= PH) continue; c++; const k = (yy * PW + xx) * 4;
      const lk = 0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2]; sl += lk; sl2 += lk * lk;
      if (isTree(k)) t++;
      else if (((i + j) & 3) === 0) { const r = px[k], g = px[k + 1], bl = px[k + 2], l = 0.3 * r + 0.59 * g + 0.11 * bl; if (l > 45 && l < 215 && bl < r + 10) { gr += r; gg += g; gb += bl; gn++; } }
    }
    // una copa de árbol tiene textura (luces y sombras); el agua y el pasto parejo no
    const sd = c ? Math.sqrt(Math.max(0, sl2 / c - (sl / c) ** 2)) : 0;
    const f = c ? (sd < 10 ? 0 : t / c) : -1; M[j * nx + i] = f; if (f >= 0) { sum += f > 0.42 ? 1 : 0; cnt++; }
  } if ((prvV = Core.yieldIfOver(t0v)) != null) { await prvV; t0v = performance.now(); } }
  const fn = (x, y) => { const i = Math.round((x - b.minx) / C), j = Math.round((y - b.miny) / C); if (i < 0 || j < 0 || i >= nx || j >= ny) return -1; return M[j * nx + i]; };
  // techos de chapa (rojos/azules) en la foto: casas, galpones y estancias que no estén en el mapa
  try {
    const roofCol = k => { const r = px[k], g = px[k + 1], bl = px[k + 2];
      if (r > 105 && r > g * 1.35 && r > bl * 1.35) return 1; if (bl > 105 && bl > r * 1.3 && bl > g * 1.08) return 2; if (g > 115 && g > r * 1.35 && g > bl * 1.4 && r < 120) return 3; return 0; };
    const lab = new Int32Array(PW * PH), roofs = []; let nl = 0, t0r = performance.now(), prvR = null;
    for (let y0 = 0; y0 < PH; y0++) { for (let x0 = 0; x0 < PW; x0++) {
      const k0 = y0 * PW + x0; if (lab[k0]) continue; const col = roofCol(k0 * 4); if (!col) continue;
      nl++; const st = [k0]; lab[k0] = nl; const P2 = [];
      while (st.length && P2.length < 6000) { const k = st.pop(); P2.push(k); const x = k % PW, y = (k / PW) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= PW || yy >= PH) continue; const kk = yy * PW + xx; if (!lab[kk] && roofCol(kk * 4) === col) { lab[kk] = nl; st.push(kk); } } }
      const A = P2.length * mpp * mpp; if (A < 14 || A > 2500) continue;
      let mx = 0, my = 0; for (const k of P2) { mx += k % PW; my += (k / PW) | 0; } mx /= P2.length; my /= P2.length;
      let sxx = 0, syy = 0, sxy = 0; for (const k of P2) { const dx = k % PW - mx, dy = ((k / PW) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ca = Math.cos(ang), sa = Math.sin(ang);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const k of P2) { const dx = k % PW - mx, dy = ((k / PW) | 0) - my, u = dx * ca + dy * sa, v = -dx * sa + dy * ca; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      const L = (a1 - a0 + 1) * mpp, Wd = (b1 - b0 + 1) * mpp; if (P2.length / ((a1 - a0 + 1) * (b1 - b0 + 1)) < 0.5 || L / Wd > 7 || Wd < 2.2) continue;
      const cxp = mx + ca * (a0 + a1) / 2 - sa * (b0 + b1) / 2, cyp = my + sa * (a0 + a1) / 2 + ca * (b0 + b1) / 2;
      const ll = p => { const X = tx0 + p[0] / 256, Y = ty0 + p[1] / 256, lon = X / 2 ** z * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / 2 ** z))) * 180 / Math.PI; return P.fwd(lat, lon); };
      const c0 = ll([cxp, cyp]), c1 = ll([cxp + ca * 10, cyp + sa * 10]), dir = Math.atan2(c1[1] - c0[1], c1[0] - c0[0]);
      roofs.push({ c: c0, dir, L, W: Wd, col });
    } if ((prvR = Core.yieldIfOver(t0r)) != null) { await prvR; t0r = performance.now(); } }
    fn.roofs = roofs;
    fn.lines = [];
  } catch (e) { fn.roofs = []; }
  fn.lum = (x, y) => { const [la, lo] = P.inv(x, y), [fx, fy] = tp(la, lo, z), X = (fx - tx0) * 256 - 0.5, Y = (fy - ty0) * 256 - 0.5, i = Math.floor(X), j = Math.floor(Y);
    if (i < 0 || j < 0 || i >= PW - 1 || j >= PH - 1 || !got[Math.floor(j / 256) * TW + Math.floor(i / 256)]) return null; const a = X - i, b = Y - j, L = k => 0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2], k0 = (j * PW + i) * 4;
    return L(k0) * (1 - a) * (1 - b) + L(k0 + 4) * a * (1 - b) + L(k0 + PW * 4) * (1 - a) * b + L(k0 + PW * 4 + 4) * a * b; };
  fn.rgb = (x, y) => { const [la, lo] = P.inv(x, y), [fx, fy] = tp(la, lo, z), i = Math.floor((fx - tx0) * 256), j = Math.floor((fy - ty0) * 256);
    if (i < 0 || j < 0 || i >= PW || j >= PH || !got[Math.floor(j / 256) * TW + Math.floor(i / 256)]) return null; const k = (j * PW + i) * 4; return [px[k], px[k + 1], px[k + 2]]; };
  fn.cover = cnt ? sum / cnt : 0; fn.ground = gn > 50 ? [gr / gn, gg / gn, gb / gn] : null;
  return fn;
}
async function loadSat() {
  const R = S.result; if (!R) return;
  const b = R.bbox, P = R.P, [n, w] = P.inv(b.minx, b.maxy), [s, e] = P.inv(b.maxx, b.miny);
  const key = [s, w, n, e].map(v => v.toFixed(5)).join(',');
  if (PV.satKey === key && PV.satTex) return;
  let z = 18, X0, Y0, X1, Y1;
  const tp = (lat, lon, z) => [(lon + 180) / 360 * 2 ** z, (1 - Math.log(Math.tan(lat * D2R) + 1 / Math.cos(lat * D2R)) / Math.PI) / 2 * 2 ** z];
  for (; z > 8; z--) { [X0, Y0] = tp(n, w, z); [X1, Y1] = tp(s, e, z); if (Math.floor(X1) - Math.floor(X0) < 16 && Math.floor(Y1) - Math.floor(Y0) < 16) break; }
  const tx0 = Math.floor(X0), ty0 = Math.floor(Y0), tx1 = Math.floor(X1), ty1 = Math.floor(Y1);
  const cv = document.createElement('canvas'); cv.width = (tx1 - tx0 + 1) * 256; cv.height = (ty1 - ty0 + 1) * 256;
  const ctx = cv.getContext('2d'), jobs = [];
  for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) jobs.push([x, y]);
  log(`Descargando foto satelital (${jobs.length} imágenes)…`);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (jobs.length) {
      const [x, y] = jobs.pop();
      try { const bl = await fetchT(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, { ms: FETCH_MS.tesela, leer: r => r.blob() }); ctx.drawImage(await createImageBitmap(bl), (x - tx0) * 256, (y - ty0) * 256); } catch (err) { }
    }
  }));
  if (PV.satTex) PV.satTex.dispose();
  PV.satTex = new THREE.CanvasTexture(pvCanvas(cv)); PV.satTex.anisotropy = 4; PV.satKey = key;
  PV.satMap = { z, tx0, ty0, W: cv.width / 256, H: cv.height / 256, tp };
  PV.satMat = new THREE.MeshLambertMaterial({ map: PV.satTex });
}
function applySat() {
  if (!PV.terrain) return;
  const R = S.result;
  for (const t of PV.terrain) {
    if (PV.sat && PV.satMat && R) {
      if (!t.satUV) {
        const M = PV.satMap, uv = new Float32Array(t.src.v.length * 2);
        t.src.v.forEach((v, i) => { const [la, lo] = R.P.inv(v[0], v[1]), [X, Y] = M.tp(la, lo, M.z); uv[i * 2] = (X - M.tx0) / M.W; uv[i * 2 + 1] = 1 - (Y - M.ty0) / M.H; });
        t.satUV = new THREE.BufferAttribute(uv, 2); t.baseUV = t.mesh.geometry.attributes.uv;
      }
      t.mesh.geometry.setAttribute('uv', t.satUV); t.mesh.material = PV.satMat;
    } else if (t.baseUV) { t.mesh.geometry.setAttribute('uv', t.baseUV); t.mesh.material = t.mat; }
  }
  PV.invalidate && PV.invalidate(2);
}

// ---------- Ir a un tramo por coordenadas (inicio / fin) ----------
const parseLL = s => { const m = (s || '').match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/); return m ? [+m[1], +m[2]] : null; };
$('#goStage').onclick = async () => {
  const A = parseLL($('#stA').value), Bp = parseLL($('#stB').value);
  if (!A) { setInfo('Pegá las coordenadas del inicio, por ejemplo: -54.6262612, -67.2421884'); return; }
  if (S.flagA) map.removeLayer(S.flagA); if (S.flagB) map.removeLayer(S.flagB);
  const flag = (ll, txt, col) => L.marker(ll, { interactive: false, icon: L.divIcon({ className: '', html: `<div class="flag" style="background:${col}">${txt}</div>`, iconSize: [60, 22], iconAnchor: [30, 30] }) }).addTo(map);
  S.flagA = flag(A, 'INICIO', '#2ecc71'); if (Bp) S.flagB = flag(Bp, 'FIN', '#e74c3c');
  if (S.mode !== 'route') setMode('route');
  if (traceMode() !== 'pick') { $('#traceMode').value = 'pick'; $('#traceMode').onchange(); }
  map.fitBounds(Bp ? L.latLngBounds(A, Bp).pad(0.15) : L.latLngBounds([A[0] - 0.01, A[1] - 0.01], [A[0] + 0.01, A[1] + 0.01]));
  try {
    await loadTiles(L.latLngBounds([A[0] - 0.01, A[1] - 0.01], [A[0] + 0.01, A[1] + 0.01]));
    G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines);
    G.path = []; G.steps = []; G.virtual = []; buildGraph(); drawNet();
    const s = snap({ lat: A[0], lng: A[1] });
    const m = s ? map.distance(A, [s.e.pts[s.i - 1][0] + (s.e.pts[s.i][0] - s.e.pts[s.i - 1][0]) * s.t, s.e.pts[s.i - 1][1] + (s.e.pts[s.i][1] - s.e.pts[s.i - 1][1]) * s.t]) : Infinity;
    if (m < 60) { G.steps.push(0); G.path.push(virtualAt(s)); }
    else { G.steps.push(0); G.path.push('f:' + A[0].toFixed(7) + ',' + A[1].toFixed(7)); }
    drawTrace();
  } catch (e) { setInfo(e.message); }
};

// ---------- Importar GPS: video GoPro (GPMF), GPX, KML o CSV ----------
// Lee solo los pedazos necesarios del archivo (sirve para videos de varios GB)
async function readSlice(file, start, len) { return new DataView(await file.slice(start, start + len).arrayBuffer()); }
const fourcc = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
function mp4Kids(v, s, e) {
  const out = []; let p = s;
  while (p + 8 <= e) {
    let sz = v.getUint32(p), h = 8; const t = fourcc(v, p + 4);
    if (sz === 1) { sz = Number(v.getBigUint64(p + 8)); h = 16; } else if (sz === 0) sz = e - p;
    if (sz < 8) break; out.push({ t, s: p, h, e: p + sz }); p += sz;
  }
  return out;
}
function mp4Find(v, box, path) {
  let cur = [box];
  for (const name of path) { const nxt = []; for (const c of cur) for (const k of mp4Kids(v, c.s + c.h + (c.t === 'meta' ? 4 : 0), c.e)) if (k.t === name) nxt.push(k); cur = nxt; }
  return cur;
}
async function gpsFromMP4(file) {
  // 1) cajas de primer nivel
  let pos = 0, moov = null;
  while (pos < file.size) {
    const v = await readSlice(file, pos, 16); let size = v.getUint32(0); const t = fourcc(v, 4);
    if (size === 1) size = Number(v.getBigUint64(8)); if (size === 0) size = file.size - pos;
    if (t === 'moov') moov = [pos, size]; if (size < 8) break; pos += size;
  }
  if (!moov) throw new Error('El archivo no parece un video MP4/MOV válido.');
  const mv = await readSlice(file, moov[0], moov[1]), root = { t: 'root', s: -8, h: 8, e: mv.byteLength };
  // 2) buscar la pista de datos GoPro (gpmd)
  let trak = null;
  for (const tr of mp4Find(mv, root, ['moov', 'trak'])) {
    const sd = mp4Find(mv, tr, ['mdia', 'minf', 'stbl', 'stsd'])[0];
    if (sd && fourcc(mv, sd.s + sd.h + 12) === 'gpmd') { trak = tr; break; }
  }
  if (!trak) {
    throw new Error(`Este video no tiene el recorrido GPS grabado. Suele pasar cuando el video fue exportado, editado o enviado por WhatsApp: probá con el archivo original de la cámara.`);
  }
  const stbl = mp4Find(mv, trak, ['mdia', 'minf', 'stbl'])[0], get = n => mp4Find(mv, stbl, [n])[0];
  const stsz = get('stsz'), stco = get('stco') || get('co64'), stsc = get('stsc'), is64 = !!get('co64') && !get('stco');
  const fixed = mv.getUint32(stsz.s + stsz.h + 4), nS = mv.getUint32(stsz.s + stsz.h + 8);
  const sizes = []; for (let i = 0; i < nS; i++) sizes.push(fixed || mv.getUint32(stsz.s + stsz.h + 12 + i * 4));
  const nC = mv.getUint32(stco.s + stco.h + 4), chunks = [];
  for (let i = 0; i < nC; i++) chunks.push(is64 ? Number(mv.getBigUint64(stco.s + stco.h + 8 + i * 8)) : mv.getUint32(stco.s + stco.h + 8 + i * 4));
  const nE = mv.getUint32(stsc.s + stsc.h + 4), sc = [];
  for (let i = 0; i < nE; i++) { const o = stsc.s + stsc.h + 8 + i * 12; sc.push([mv.getUint32(o), mv.getUint32(o + 4)]); }
  const offs = []; let si = 0;
  for (let c = 0; c < nC && si < nS; c++) {
    let per = sc[0][1]; for (const [first, n] of sc) if (c + 1 >= first) per = n;
    let o = chunks[c]; for (let k = 0; k < per && si < nS; k++) { offs.push([o, sizes[si]]); o += sizes[si]; si++; }
  }
  // 3) leer las muestras GPMF y sacar GPS5 / GPS9
  const pts = [];
  for (let i = 0; i < offs.length; i++) {
    const [o, len] = offs[i]; if (!len) continue;
    parseGPMF(await readSlice(file, o, len), 0, len, {}, pts, i);
    if (i % 50 === 0) $('#prog').textContent = `Leyendo GPS ${Math.round(i / offs.length * 100)}%`;
  }
  $('#prog').textContent = '';
  return pts;
}
function parseGPMF(v, s, e, st, pts, sample) {
  let p = s;
  while (p + 8 <= e) {
    const key = fourcc(v, p), type = String.fromCharCode(v.getUint8(p + 4)), ssz = v.getUint8(p + 5), rep = v.getUint16(p + 6);
    const len = ssz * rep, d = p + 8;
    if (type === '\0') parseGPMF(v, d, Math.min(e, d + len), key === 'STRM' ? {} : st, pts, sample);
    else if (key === 'SCAL') { st.scal = []; const n = len / (type === 'l' || type === 'L' ? 4 : 2); for (let i = 0; i < n; i++) st.scal.push(type === 'l' ? v.getInt32(d + i * 4) : type === 'L' ? v.getUint32(d + i * 4) : type === 's' ? v.getInt16(d + i * 2) : v.getUint16(d + i * 2)); }
    else if (key === 'GPSF') st.fix = v.getUint32(d);
    else if (key === 'GPSP') st.dop = v.getUint16(d) / 100;
    else if (key === 'GPS5' || key === 'GPS9') {
      const sc = st.scal || [1, 1, 1, 1, 1];
      for (let r = 0; r < rep; r++) {
        const b = d + r * ssz, la = v.getInt32(b) / sc[0], lo = v.getInt32(b + 4) / (sc[1] || 1), al = v.getInt32(b + 8) / (sc[2] || 1), sp = v.getInt32(b + 12) / (sc[3] || 1);
        let fix = st.fix; if (key === 'GPS9') fix = v.getUint16(b + 34);
        if ((fix === undefined || fix >= 2) && Math.abs(la) > 0.0001 && Math.abs(la) <= 90 && Math.abs(lo) <= 180) pts.push([la, lo, al, sp, sample]);
      }
    }
    p = d + Math.ceil(len / 4) * 4;
  }
}
function gpsFromText(txt, name) {
  const pts = [];
  if (/<gpx|<trkpt|<rtept/i.test(txt)) {
    for (const m of txt.matchAll(/<(?:trkpt|rtept|wpt)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|rtept|wpt)>|<(?:trkpt|rtept)\b([^>]*)\/>/gi)) {
      const at = m[1] || m[3] || '', la = /lat="([-\d.]+)"/.exec(at), lo = /lon="([-\d.]+)"/.exec(at), el = /<ele>([-\d.]+)<\/ele>/.exec(m[2] || '');
      if (la && lo) pts.push([+la[1], +lo[1], el ? +el[1] : 0]);
    }
  } else if (/<kml|<coordinates/i.test(txt)) {
    for (const m of txt.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/gi))
      for (const t of m[1].trim().split(/\s+/)) { const [lo, la, el] = t.split(',').map(Number); if (isFinite(la) && isFinite(lo)) pts.push([la, lo, el || 0]); }
  } else if (/^\s*\{/.test(txt) && /"coordinates"/.test(txt)) { // GeoJSON: LineString / MultiLineString / puntos [lon, lat, alt]
    const j = JSON.parse(txt), walk = g => { if (!g) return;
      if (g.type === 'FeatureCollection') g.features.forEach(f => walk(f.geometry)); else if (g.type === 'Feature') walk(g.geometry);
      else if (g.type === 'LineString') g.coordinates.forEach(c => pts.push([c[1], c[0], c[2] || 0]));
      else if (g.type === 'MultiLineString') g.coordinates.forEach(l => l.forEach(c => pts.push([c[1], c[0], c[2] || 0])));
      else if (g.type === 'Point') pts.push([g.coordinates[1], g.coordinates[0], g.coordinates[2] || 0]); };
    walk(j);
  } else {
    for (const line of txt.split(/\r?\n/)) { const m = line.match(/(-?\d{1,2}\.\d+)\s*[,;\t ]\s*(-?\d{1,3}\.\d+)(?:\s*[,;\t ]\s*(-?\d+(?:\.\d+)?))?/); if (m) pts.push([+m[1], +m[2], m[3] ? +m[3] : 0]); }
  }
  if (pts.length < 2) throw new Error(`No encontré puntos de recorrido en ${name}.`);
  return pts;
}
{ const dd = document.getElementById('density'); if (dd) dd.addEventListener('change', ev => { if (ev.isTrusted) dd.dataset.manual = '1'; }); }
$('#gpsFile').onchange = async ev => {
  if ($('#gpsRef') && $('#gpsRef').onchange) return $('#gpsRef').onchange(ev); // Lucas 10/12: GPX/KML solo de referencia, nunca como recorrido
  const file = ev.target.files[0]; if (!file) return;
  logEl().innerHTML = ''; log(`Leyendo ${file.name} (${(file.size / 1e6).toFixed(0)} MB)…`);
  try {
    const head = await readSlice(file, 0, Math.min(12, file.size));
    const isVideo = (file.size >= 12 && ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(fourcc(head, 4))) || /\.(mp4|mov|lrv|360)$/i.test(file.name);
    if (!isVideo && file.size > 50e6) throw new Error('El archivo es muy grande y no es un video MP4/MOV ni un GPX/KML.');
    let pts, importFormat = 'gps';
    if (isVideo) pts = await gpsFromMP4(file);
    else {
      const text = await file.text();
      if (/\.(gpx|kml|geojson|json)$/i.test(file.name)) {
        const parsed = Recon.parseRouteText(text, file.name);
        const route = parsed.routes[parsed.primary];
        if (!route) throw new Error('No hay un recorrido válido en ' + file.name + (parsed.warnings.length ? ': ' + parsed.warnings.join(' ') : ''));
        if (parsed.warnings.length) log('Avisos del archivo: ' + parsed.warnings.join(' | '), 'warn');
        if (parsed.routes.length > 1) log(`El archivo trae ${parsed.routes.length} recorridos; se usa el más largo (${route.points.length} puntos).`);
        pts = route.points.map(p => [p.lat, p.lon, p.ele || 0]);
        importFormat = parsed.format;
      } else pts = gpsFromText(text, file.name);
    }
    // limpiar: descartar saltos imposibles y puntos repetidos (cada 3 m como mínimo)
    const clean = [];
    for (const p of pts) {
      const last = clean[clean.length - 1];
      if (!last) { clean.push(p); continue; }
      const d = map.distance([last[0], last[1]], [p[0], p[1]]);
      if (d < 3) continue; if (d > 300) continue; clean.push(p);
    }
    if (clean.length < 2) throw new Error('El GPS no tiene suficientes puntos válidos (¿el GPS de la cámara estaba apagado o sin señal?).');
    let len = 0; for (let i = 1; i < clean.length; i++) len += map.distance([clean[i - 1][0], clean[i - 1][1]], [clean[i][0], clean[i][1]]);
    log(`GPS: ${pts.length.toLocaleString()} lecturas → ${clean.length.toLocaleString()} puntos, ${(len / 1000).toFixed(2)} km.`, 'ok');
    // cargar como recorrido (puntos libres, se puede seguir editando y combinar con calles)
    if (S.mode !== 'route') setMode('route');
    if (traceMode() !== 'pick') { $('#traceMode').value = 'pick'; $('#traceMode').onchange(); }
    G.path = clean.map(p => 'f:' + p[0].toFixed(7) + ',' + p[1].toFixed(7)); G.steps = [0];
    S.gpsTrack = clean;
    map.fitBounds(L.latLngBounds(clean.map(p => [p[0], p[1]])).pad(0.1));
    drawTrace();
    resetReconAssist();
    const integrity = await Recon.sha256Bytes(await file.arrayBuffer(), globalThis.crypto && globalThis.crypto.subtle);
    Recon.setRoute(S.recon, clean, {
      kind: importFormat + '-file', label: 'Archivo importado', filename: file.name,
      provenance: Recon.PROVENANCE.MEASURED, importedAt: new Date().toISOString(),
      originalPoints: pts.length, keptPoints: clean.length, integrity,
    });
    renderReconPanel();
    log(`Recorrido cargado desde ${file.name}. Procedencia declarada: archivo ${importFormat.toUpperCase()}. Revisalo sobre el satélite y apretá "Generar pista".`);
  } catch (e) { log('No se pudo importar: ' + e.message, 'err'); }
  ev.target.value = '';
};

// ---------- Modo simple / avanzado (03/12): el panel muestra sólo marcar tramo, generar y descargar ----------
function setModo(m) { const simple = m !== 'adv'; document.body.classList.toggle('simple', simple); try { localStorage.setItem('genModo', simple ? 'simple' : 'adv'); } catch (e) { }
  if ($('#modeSimple')) $('#modeSimple').classList.toggle('on', simple); if ($('#modeAdv')) $('#modeAdv').classList.toggle('on', !simple);
  if (simple) { const t = document.querySelector('.tab[data-mode="route"]'); if (t && !t.classList.contains('on') && S.mode === 'area') t.click(); } }
if ($('#modeSimple')) { $('#modeSimple').onclick = () => setModo('simple'); $('#modeAdv').onclick = () => setModo('adv'); let m0 = 'simple'; try { m0 = localStorage.getItem('genModo') || 'simple'; } catch (e) { } setModo(m0); }
if ($('#withRBRs') && $('#withRBR')) { $('#withRBRs').checked = $('#withRBR').checked; $('#withRBRs').onchange = () => { $('#withRBR').checked = $('#withRBRs').checked; $('#withRBR').dispatchEvent(new Event('change')); }; $('#withRBR').addEventListener('change', () => { $('#withRBRs').checked = $('#withRBR').checked; }); }

// ---------- GPX de referencia (Lucas 02/12): alturas y datos del lugar, sin tomar el recorrido ----------
let gpsRefLayer = null;
function drawGpsRef() { try { if (gpsRefLayer) { map.removeLayer(gpsRefLayer); gpsRefLayer = null; } if (S.gpsRefTrack && S.gpsRefTrack.length > 1) gpsRefLayer = L.polyline(S.gpsRefTrack.map(p => [p[0], p[1]]), { color: '#ff9f1c', weight: 2, dashArray: '6 6', opacity: 0.85, interactive: false }).addTo(map); } catch (e) {} }
if ($('#gpsRef')) $('#gpsRef').onchange = async ev => {
  const file = ev.target.files[0]; if (!file) return;
  try {
    const text = await file.text(); let pts;
    if (/\.(gpx|kml|geojson|json)$/i.test(file.name)) { const parsed = Recon.parseRouteText(text, file.name), route = parsed.routes[parsed.primary]; if (!route) throw new Error('no hay un recorrido válido'); pts = route.points.map(p => [p.lat, p.lon, p.ele || 0]); }
    else pts = gpsFromText(text, file.name);
    const clean = []; for (const p of pts) { const last = clean[clean.length - 1]; if (!last) { clean.push(p); continue; } const d = map.distance([last[0], last[1]], [p[0], p[1]]); if (d < 3 || d > 300) continue; clean.push(p); }
    const conAlt = clean.filter(p => isFinite(p[2]) && p[2] !== 0).length;
    if (clean.length < 2) throw new Error('no tiene suficientes puntos válidos');
    S.gpsRefTrack = clean; S.gpsRef = { name: file.name }; drawGpsRef(); try { map.fitBounds(L.latLngBounds(clean.map(p => [p[0], p[1]])).pad(0.1), { maxZoom: 16 }); updateHint(); } catch (e) { }
    if ($('#gpsAlt')) $('#gpsAlt').checked = true;
    let len = 0; for (let i = 1; i < clean.length; i++) len += map.distance([clean[i - 1][0], clean[i - 1][1]], [clean[i][0], clean[i][1]]);
    log(`GPX de referencia: ${file.name}, ${(len / 1000).toFixed(2)} km${conAlt ? '' : ' (SIN alturas: no aporta relieve)'}. No cambia el recorrido: marcá el tramo en el mapa; donde pase cerca del GPX (línea naranja punteada) la altura sale del GPX.`, conAlt ? 'ok' : 'warn');
    if ($('#gpsRefInfo')) $('#gpsRefInfo').textContent = '✓ ' + file.name;
    // aviso inmediato si ya hay un tramo marcado y queda lejos
    const vis = map.getBounds(), b = L.latLngBounds(clean.map(p => [p[0], p[1]]));
    if (!vis.intersects(b)) log('Ojo: el GPX de referencia está fuera de la vista actual del mapa.', 'warn');
  } catch (e) { log('No se pudo leer el GPX de referencia: ' + e.message, 'err'); }
  ev.target.value = '';
};
if ($('#gpsRefClear')) $('#gpsRefClear').onclick = () => { S.gpsRefTrack = null; S.gpsRef = null; drawGpsRef(); if ($('#gpsRefInfo')) $('#gpsRefInfo').textContent = ''; log('GPX de referencia quitado.'); };

// ---------- Exportación directa a .kn5 (formato de modelos de Assetto Corsa) ----------
// Estructura según el lector/escritor de Content Manager (AcTools, Kn5Writer): versión 5,
// coordenadas Y arriba (X = este, Z = sur), UV con V invertida, índices de 16 bits.
class BinW {
  constructor() { this.parts = []; this.blobs = []; this.pend = 0; this.buf = new DataView(new ArrayBuffer(1 << 20)); this.p = 0; this.size = 0; }
  // Tramos largos (10/12): cada ~256 MB lo escrito pasa a un Blob (el navegador lo puede llevar a disco) y se suelta de la memoria de JS
  spill() { if (this.pend >= 256 * 1048576) { this.blobs.push(new Blob(this.parts)); this.parts = []; this.pend = 0; } }
  need(n) { if (this.p + n > this.buf.byteLength) { this.flush(); if (n > this.buf.byteLength) this.buf = new DataView(new ArrayBuffer(n)); } }
  flush() { if (this.p) { this.parts.push(new Uint8Array(this.buf.buffer.slice(0, this.p))); this.size += this.p; this.pend += this.p; this.p = 0; this.spill(); } }
  i32(v) { this.need(4); this.buf.setInt32(this.p, v, true); this.p += 4; }
  u32(v) { this.need(4); this.buf.setUint32(this.p, v, true); this.p += 4; }
  u16(v) { this.need(2); this.buf.setUint16(this.p, v, true); this.p += 2; }
  f32(v) { this.need(4); this.buf.setFloat32(this.p, v, true); this.p += 4; }
  u8(v) { this.need(1); this.buf.setUint8(this.p, v); this.p += 1; }
  bytes(u8) { this.flush(); this.parts.push(u8); this.size += u8.length; this.pend += u8.length; this.spill(); }
  str(s) { const b = new TextEncoder().encode(s); this.i32(b.length); this.bytes(b); }
  ascii(s) { for (const c of s) this.u8(c.charCodeAt(0)); }
  blob() { this.flush(); return new Blob(this.blobs.concat(this.parts), { type: 'application/octet-stream' }); }
  reset() { this.parts.length = 0; this.blobs = []; this.pend = 0; this.p = 0; this.size = 0; }
}

// ---------- Exportación B+C: medición, checkpoint y ZIP streaming ----------
const EXPORT = {
  active: null, last: null, checkpoint: null, genSeq: 0,
  hasFSAccess() { return typeof window.showSaveFilePicker === 'function'; },
  mem() { const m = performance.memory; return m ? { used: Math.round(m.usedJSHeapSize / 1048576), total: Math.round(m.totalJSHeapSize / 1048576), limit: Math.round(m.jsHeapSizeLimit / 1048576) } : null; },
  async sha256(blob) {
    const buf = await blob.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  },
  mark(stage, extra) {
    const e = this.active; if (!e) return;
    const now = performance.now();
    const row = Object.assign({ stage, t: now, dt: e.lastT ? Math.round(now - e.lastT) : 0, mem: this.mem() }, extra || {});
    e.marks.push(row); e.lastT = now;
    if (e.onMark) try { e.onMark(row); } catch (_) { }
    return row;
  },
  begin(name, onMark) { this.active = { name, t0: performance.now(), lastT: performance.now(), marks: [], onMark, aborted: false, writer: null }; this.mark('begin'); return this.active; },
  end(ok, extra) { const e = this.active; if (!e) return null; this.mark(ok ? 'end' : 'error', extra); e.ok = !!ok; e.ms = Math.round(performance.now() - e.t0); this.last = e; this.active = null; return e; },
  abort(reason) { const e = this.active; if (e) { e.aborted = true; e.abortReason = reason || 'Exportación cancelada'; this.mark('abort', { reason: e.abortReason }); if (e.writer && e.writer.abort) { try { e.writer.abort(); } catch (_) { } } } },
  isAborted() { return !!(this.active && this.active.aborted); },
};

ZipStreamWriter.defaultAbortCheck = () => EXPORT.isAborted() ? (EXPORT.active?.abortReason || 'Exportación cancelada') : null;
// El checkpoint solo se reutiliza si es de este mismo resultado: mismo nombre, misma generación,
// mismas mallas (el editor las cambia sin regenerar) y misma orientación de salida.
// Clave de texturas/materiales que van dentro del KN5: tamaño de cada textura usada y una fila de
// píxeles (una sola lectura por textura), más los interruptores que las cambian sin regenerar.
function exportTexKey(R) {
  const parts = [`photo:${typeof PHOTOMAT !== 'undefined' && PHOTOMAT.on ? 1 : 0}`, `pack:${typeof PACK !== 'undefined' && PACK.on ? (PACK.items || []).map(it => (it && (it.name || it.key)) || '?').join(',') : 0}`];
  const used = [...new Set((R.meshes || []).map(x => x.mat))];
  for (const m of [...used, ...used.map(x => 'mk_' + x).filter(x => typeof TEX !== 'undefined' && TEX[x])].sort()) {
    const cv = typeof TEX !== 'undefined' ? TEX[m] : null; if (!cv) { parts.push(m + ':-'); continue; }
    let px = '';
    try { const c = cv.getContext && cv.getContext('2d'); if (c && cv.width && cv.height) { const d = c.getImageData(0, cv.height >> 1, cv.width, 1).data; let s = 0; for (let i = 0; i < d.length; i++) s = (Math.imul(s, 31) + d[i]) | 0; px = (s >>> 0).toString(16); } } catch (_) { px = 'x'; }
    parts.push(`${m}:${cv.width}x${cv.height}:${cv.__dxt ? 1 : 0}:${px}`);
  }
  return parts.join('|');
}
function exportSignature(R) { return EXPORTKIT.meshSignature(R.meshes, { spawnList: R.spawnList, key: exportTexKey(R) }); }
function exportCheckpointMatches(meta, R) {
  if (!meta || !R || !R.o) return false;
  if (meta.slug !== slugify(R.o.name) || meta.genId !== R.genId) return false;
  const inv = $('#invertSpawn'); if (inv && meta.invertSpawn !== inv.checked) return false;
  if (!EXPORTKIT.sameSignature(meta.signature, exportSignature(R))) return false;
  return true;
}
function exportSetStatus(msg, showRecovery) {
  const el = $('#exportSafe'); if (!el) return;
  el.style.display = msg ? '' : 'none'; el.textContent = msg || '';
  const rec = $('#exportRecovery'); if (rec) rec.style.display = showRecovery ? 'flex' : 'none';
}
function exportUpdateRecovery() {
  const cp = EXPORT.checkpoint;
  exportSetStatus(cp ? `Checkpoint de exportación disponible: ${cp.slug}.kn5 (${(cp.kn5.size / 1e6).toFixed(1)} MB)${cp.zipDone ? ' · ZIP ya generado' : ' · ZIP pendiente/fallido'}.` : '', !!cp);
}
async function exportSaveKn5Checkpoint() {
  const cp = EXPORT.checkpoint; if (!cp || !cp.kn5) { log('No hay checkpoint KN5 para guardar.', 'err'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(cp.kn5); a.download = cp.slug + '.checkpoint.kn5';
  document.body.appendChild(a); a.click(); a.remove();
  log(`Checkpoint KN5 guardado: ${a.download} (${(cp.kn5.size / 1e6).toFixed(1)} MB).`, 'ok');
}
function exportClearCheckpoint() {
  if (EXPORT.checkpoint && EXPORT.checkpoint.kn5Url) try { URL.revokeObjectURL(EXPORT.checkpoint.kn5Url); } catch (_) { }
  EXPORT.checkpoint = null; exportSetStatus('', false); log('Checkpoint de exportación descartado.', 'ok');
}

// ZipStreamWriter vive en src/exportkit.js (testeable con node --test).
let SPLIT_N = 0;
// separar mallas de más de 65.000 vértices (los índices del kn5 son de 16 bits)
function splitMesh(m, max = 65000) {
  if (m.v.length <= max) return [m];
  const out = []; let cur = null, map = null;
  for (const f of m.f) {
    if (!cur || cur.v.length > max - 3) { cur = { name: m.name + (out.length ? '_' + out.length : ''), mat: m.mat, v: [], uv: [], f: [], ds: m.ds ? [] : undefined, terrain: m.terrain, lod: m.lod, physOnly: m.physOnly, n: m.n ? [] : undefined }; map = new Map(); out.push(cur); }
    cur.f.push(f.map(i => { if (!map.has(i)) { map.set(i, cur.v.length); cur.v.push(m.v[i]); cur.uv.push(m.uv[i]); if (m.ds) cur.ds.push(m.ds[i]); if (m.n) cur.n.push(m.n[i]); } return map.get(i); }));
  }
  // las partes extra conservan la clave física (ej. 1ROAD -> 9001ROAD) para que el juego les asigne la misma superficie
  out.forEach((o, k) => { if (k) { const mm = /^\d+([A-Z]+)$/.exec(m.name); o.name = mm ? `${++SPLIT_N + 10000}${mm[1]}` : `${m.name}_${k}`; } });
  return out;
}
// Assetto Corsa: las mallas físicas muy largas (un camino de km en una sola pieza) pueden hacer que el auto
// atraviese el piso y quede andando por debajo. Partimos cada malla física en bloques de ~100 m.
function chunkMesh(m, size = 100) {
  const mm = /^\d+([A-Z]+)$/.exec(m.name); if (!mm || m.f.length < 400) return [m];
  const cells = new Map();
  for (const f of m.f) {
    const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]], k = Math.floor((a[0] + b[0] + c[0]) / 3 / size) + ',' + Math.floor((a[1] + b[1] + c[1]) / 3 / size);
    (cells.get(k) || cells.set(k, []).get(k)).push(f);
  }
  if (cells.size < 2) return [m];
  return [...cells.values()].map(fs => {
    const o = { name: `${++SPLIT_N + 10000}${mm[1]}`, mat: m.mat, v: [], uv: [], f: [], ds: m.ds ? [] : undefined, terrain: m.terrain, physOnly: m.physOnly }, map = new Map();
    for (const f of fs) o.f.push(f.map(i => { if (!map.has(i)) { map.set(i, o.v.length); o.v.push(m.v[i]); o.uv.push(m.uv[i]); if (m.ds) o.ds.push(m.ds[i]); } return map.get(i); }));
    return o;
  });
}
const MAT_SHADER = { leaves: { shader: 'ksPerPixelAT', alpha: true }, usnea: { shader: 'ksPerPixelAT', alpha: true }, leavesb: { shader: 'ksPerPixelAT', alpha: true }, leavesc: { shader: 'ksPerPixelAT', alpha: true }, lenga: { shader: 'ksPerPixelAT', alpha: true }, tuft: { shader: 'ksPerPixelAT', alpha: true }, people: { shader: 'ksPerPixelAT', alpha: true }, tree: { shader: 'ksPerPixelAT', alpha: true }, fwire: { shader: 'ksPerPixelAT', alpha: true }, fgate: { shader: 'ksPerPixelAT', alpha: true } };
// OC-V2: propiedades de los materiales del KN5 desde config/parametros_fisicos.json → materiales_kn5.
// El bloque se incrusta al compilar (PHYS). Si falta, se conservan los valores históricos: perfiles antiguos siguen funcionando.
const KN5_MAT_LEGACY = { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.04, ksSpecularEXP: 12 };
function kn5MatProps(mat, cfg) {
  // v15: las franjas de fundido (fade_<mat>) usan las mismas propiedades que la superficie que imitan
  if (String(mat).startsWith('fade_')) mat = mat === 'fade_road' ? 'rs_0' : String(mat).slice(5);
  // En la app, las props viven en config/render/ac.json; la rama PHYS/KN5_MAT_LEGACY queda solo
  // para proyectos/helpers antiguos ejecutados sin el módulo de perfiles (tests headless).
  if (typeof RenderProfiles !== 'undefined' && mat === 'clay' && typeof tierraHum === 'function' && tierraHum() >= 0.7) return RenderProfiles.kn5Props('barro_mojado', RP_AC);
  if (typeof RenderProfiles !== 'undefined') return RenderProfiles.kn5Props(RenderProfiles.normalizeClase(mat || '', RP_AC), RP_AC);
  const C = cfg === undefined ? (PHYS && PHYS.materiales_kn5) : cfg, P = Object.assign({}, KN5_MAT_LEGACY);
  const name = mat || '';
  const isWet = name === 'wet' || name === 'ice';
  if (!C) { // perfil sin el bloque nuevo: exactamente el comportamiento anterior
    if (name === 'tree') { P.ksAmbient = 0.32; P.ksDiffuse = 0.42; }
    if (isWet) { P.ksSpecular = 0.25; P.ksSpecularEXP = 40; }
    return P;
  }
  const cls = isWet ? 'wet' : /^(tree|tuft|lenga|leaves|leavesb|leavesc|usnea)$/.test(name) ? 'vegetation'
    : /^ditch|^verge$|^side_[a-d]$/.test(name) ? 'side_soil' : 'road'; // test191: sb_* con las mismas propiedades que el camino
  const V = (C.excepciones && C.excepciones[name]) || (C.clases && C.clases[cls]);
  for (const k of Object.keys(P)) { const v = V && +V[k]; if (isFinite(v)) P[k] = v; }
  // v9: se conservan los valores históricos (ksAmbient 0,26 / ksDiffuse 0,4). El brillo
  // se corrige en el albedo, no apagando la luz directa que da el relieve de las piedras.
  return P;
}
// SEG-11: corta la exportación si una malla tiene posiciones, normales o UV no finitos (NaN/Infinity), nombrando la malla.
// N = normales ya calculadas (opcional). checkUv: solo si la malla escribe m.uv (en modo foto varias usan UV de mundo = v / tile).
// Fase 3 (preflight test373/374: «nodo duplicado SIDEVIS_L_3 ×2…»): core.js numera las bandas SIDEVIS_<lado>_<pieza> por
// distancia (pieza = d/100 m) dentro de cada tramo de costado (cambia con piso, humedad o cuneta/banquina): si dos tramos
// comparten una pieza, el nombre se repite. AC carga igual, pero un nombre
// repetido es ambiguo para todo lo que busca un nodo por nombre (ext_config de CSP, editores, la auditoría). Se le agrega
// __2, __3… a la 2ª, 3ª… aparición. Las mallas físicas (<número><CLAVE>) y los puntos AC_* no se tocan: su nombre es la
// clave de superficie o el nombre que AC exige, y ya salen únicos de los contadores de core.js.
function kn5NodeNames(meshes, reservados) {
  const usados = new Set(reservados || []), visto = new Set(), out = [];
  for (const m of meshes) usados.add(m.name);
  for (const m of meshes) {
    let nom = m.name;
    if (visto.has(nom) && !/^\d/.test(nom) && !/^AC_/.test(nom)) { let k = 2; while (usados.has(`${m.name}__${k}`)) k++; nom = `${m.name}__${k}`; usados.add(nom); }
    visto.add(nom); out.push(nom);
  }
  return out;
}
function kn5MeshFinite(m, N, checkUv) {
  const nom = (m && m.name) || '(sin nombre)', fin = Number.isFinite;
  const v = m && m.v; if (!Array.isArray(v)) throw new Error(`Malla «${nom}»: sin vértices`);
  for (let i = 0; i < v.length; i++) { const p = v[i]; if (!p || !fin(p[0]) || !fin(p[1]) || !fin(p[2])) throw new Error(`Malla «${nom}»: posición no finita en el vértice ${i} (${p && p.slice(0, 3).join(', ')}); no se escribe el KN5`); }
  if (N) for (let i = 0; i < N.length; i++) { const n = N[i]; if (!n || !fin(n[0]) || !fin(n[1]) || !fin(n[2])) throw new Error(`Malla «${nom}»: normal no finita en el vértice ${i}; no se escribe el KN5`); }
  if (!checkUv) return true;
  const uv = m.uv; if (!uv || uv.length < v.length) throw new Error(`Malla «${nom}»: ${uv ? uv.length : 0} UV para ${v.length} vértices; no se escribe el KN5`);
  for (let i = 0; i < v.length; i++) { const t = uv[i]; if (!t || !fin(t[0]) || !fin(t[1])) throw new Error(`Malla «${nom}»: UV no finita en el vértice ${i}; no se escribe el KN5`); }
  return true;
}
async function buildKN5(R, slug, invert, opts) {
  const prof = opts?.profile !== false;
  SPLIT_N = 0; const w = new BinW();
  let t0k = performance.now(), prk = null; // ceder el hilo seguido: un tramo largo tarda minutos en exportar
  if (prof) EXPORT.mark('kn5_start');
  w.ascii('sc6969'); w.i32(5);
  // v10/photo: ancla local (centro del camino) para modular el período del tile sin desplazar el paisaje lejano.
  const RD = R.res && R.res.dist, RC = R.res && R.res.C;
  const photoTotal = (R.res && R.res.total) || (RD && RD.length ? RD[RD.length - 1] : 0) || 0;
  const anchorAt = RD && RC && RD.length > 1 ? d => {
    let lo = 0, hi = RD.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (RD[m] < d) lo = m + 1; else hi = m; }
    const i = Math.max(1, lo), a = RD[i - 1], b = RD[i], t = Math.max(0, Math.min(1, (d - a) / ((b - a) || 1)));
    return [RC[i - 1][0] + (RC[i][0] - RC[i - 1][0]) * t, RC[i - 1][1] + (RC[i][1] - RC[i - 1][1]) * t];
  } : null;
  // texturas (PNG embebidos)
  const meshes = R.meshes.filter(m => !(EXPORT_MATERIAL_MODE === 'photo' && (/^fade_(grass|verge|ditchbot|side)/.test(String(m.mat)) || (/^fade_ditchwall/.test(String(m.mat)) && !/BLEND_WOUT/.test(m.name) /* test208: sin GRASS (franja rojiza) */) /* test206: la tierra de la cuneta entra en manchas sobre el pasto del talud (sin línea recta) */ || /BLEND_(I\d|GRASSI|GBAND)/.test(m.name))) /* test222: GBAND (shader AT) siempre queda como franja: fuera */ /* test182: solo WOUT de cuneta; I#/GRASSI/fade_ditchbot/grass tapaban el camino de ocre y verde (test181) */ /* test181: fade_ditchwall/ditchbot/grass vuelven (ahora usan las fotos de cuneta y talud, no oliva liso) */ /* 06/12 v2: con cuneta/pasto de fotos, los fundidos viejos (oliva liso) tapaban las texturas nuevas */ /* 06/12 (Lucas: no le gusta el difuminado de la cuneta): sin fundidos pasto/cuneta; quedan huella, pozo y road. test97 (Lucas: 'no tiene que notarse las líneas'): vuelven los fundidos fade_* entre franjas en modo foto */).map(surfGenUV).flatMap(m => chunkMesh(m)).flatMap(m => splitMesh(m)); // test47: en photo calzada/banquina/cordón usan la MISMA foto; las franjas fade_ (textura propia, ~25 % más oscura) eran la línea marcada
  if (prof) EXPORT.mark('kn5_meshes_split', { meshes: meshes.length, sourceMeshes: R.meshes.length });
  // spec3 (Lucas: "superficies que parecen piezas independientes"): normales promediadas en las UNIONES entre mallas
  // de suelo (camino, banquina, cuneta, talud, terreno). Cada cinta calculaba las suyas y la luz cortaba en cada costura.
  { const GROUND = m => !/^(TREES|OBJECTS|ROCKS|STONES|BIB|SIDEVIS|DECAL|far)/.test(m.name) && !/^(tuft|tree|leaves|leavesb|leavesc|usnea|bark|boulder|stone|fpost|brail|bsign|line)$/.test(m.mat) && !String(m.mat).startsWith('fade_');
    const key = v => Math.round(v[0] * 50) + ',' + Math.round(v[1] * 50) + ',' + Math.round(v[2] * 50), acc = new Map(), G = meshes.filter(GROUND), own = new Map();
    for (const m of G) { const N = m.__seamN ? (m.__nOrig && m.__nOrig.length === m.v.length ? m.__nOrig : Core.computeNormals({ v: m.v, f: m.f })) /* 10/12: sin esto cada export volvía a promediar las normales ya promediadas (el KN5 cambiaba export tras export) */ : Core.computeNormals(m); own.set(m, N); m.v.forEach((v, i) => { const k = key(v), q = acc.get(k); if (q) { q[0] += N[i][0]; q[1] += N[i][1]; q[2] += N[i][2]; q[3]++; } else acc.set(k, [N[i][0], N[i][1], N[i][2], 1]); }); }
    let seams = 0; for (const m of G) { const N = own.get(m); if (!m.__seamN) m.__nOrig = m.n || null; m.__seamN = true; m.n = m.v.map((v, i) => { const q = acc.get(key(v)); if (!q || q[3] < 2) return N[i]; const L = Math.hypot(q[0], q[1], q[2]) || 1, a = [q[0] / L, q[1] / L, q[2] / L];
      if (a[0] * N[i][0] + a[1] * N[i][1] + a[2] * N[i][2] < 0.5) return N[i]; seams++; return a; }); }
    log(`Normales: ${seams.toLocaleString()} vértices de unión suavizados entre ${G.length} mallas de suelo.`); }
  // v4b: compuerta dura antes de escribir nada. v4a tuvo 12.155 normales nulos en
  // SIDEVIS_* por rellenar columnas duplicando la última → franja negra en S2.
  // Si vuelve a pasar, abortar la exportación en vez de emitir un KN5 defectuoso.
  {
    let bad = 0, first = null;
    for (const m of meshes) {
      if (!isSideVisMesh(m)) continue;
      const N = Core.computeNormals(m);
      for (let i = 0; i < N.length; i++) {
        if (Math.hypot(N[i][0], N[i][1], N[i][2]) < 0.5) {
          if (++bad === 1) first = `${m.name}[${i}]`;
        }
      }
    }
    if (bad) throw new Error(`SIDEVIS con ${bad} normales nulos (ej. ${first}); revisar relleno de columnas antes de exportar`);
  }
  // SEG-11 / AC-02: posiciones finitas en TODAS las mallas antes de escribir (un NaN hace que AC cargue mal o se cuelgue
  // sin diagnóstico). Normales y UV se controlan al serializar cada malla (ahí se calculan y se sabe qué UV usa).
  for (const m of meshes) kn5MeshFinite(m, null, false);
  const mats = [...new Set(meshes.map(m => m.mat))];
  for (const m of mats) if (String(m).startsWith('fade_')) { if (!TEX[m]) TEX[m] = fadeCanvas(m); MAT_SHADER[m] = { shader: 'ksPerPixelAT', alpha: true, blend: true }; } // v15: franjas de fundido; test170 (Lucas: 'se ve una línea donde cortan los colores'): mezcla alfa real, antes recorte binario al 50 %
  // detalle fino (ksMultilayer_fresnel_nm): esos materiales llevan máscara + detalle + normal del detalle en vez de su normal propio
  const extra = []; // [nombre, canvas, dxt]
  const ML = {}; for (const m of mats) { const D = DETAIL.of(m); if (D && !(EXPORT_MATERIAL_MODE === 'photo' && SURFGEN[m])) ML[m] = D; } // 10/12: los pisos con textura generada van con shader simple (con el detalle de ripio ×10 se veían blancos y con piedras en AC, test284)
  const mlKeys = [...new Set(Object.values(ML).filter(D => !D.chan).map(D => D.key))], stripMasks = mats.filter(m => ML[m] && (ML[m].chan || TEX['mk_' + m]));
  const nmats = mats.filter(m => hasNormal(m) && !ML[m]);
  // test307: el SHADER_REPLACEMENT de CSP no cambió nada en AC. Ahora el reflejo va en el propio kn5 (ksPerPixelMultiMap: txMaps R=especular,
  // G=nitidez, B=reflejo del cielo; fresnel). Hielo siempre; barro siempre; tierra solo con lluvia. Valores iniciales, a calibrar en AC.
  const REFL = { ice: { col: [204, 153, 178], f0: 0.06, fmax: 0.6, exp: 120 }, mud: { col: [128, 90, 102], f0: 0.03, fmax: 0.3, exp: 40 }, puddle_barro: { col: [200, 210, 200], f0: 0.08, fmax: 0.7, exp: 150 } }; // test332: el agua del barro (test331: plato beige con borde negro) refleja el cielo, más en el centro (txMaps por píxel: puddleBarroCanvas().__maps)
  if (typeof tierraHum === 'function' && tierraHum() >= 0.7) REFL.clay = REFL.mud;
  const reflOf = m => (REFL[m] && hasNormal(m) && !ML[m] && !MAT_SHADER[m]) ? REFL[m] : null;
  // test310: la capa fade_hielo con ksPerPixelMultiMap_AT salía OPACA y blanca en AC (_AT recorta, no mezcla). Ahora va SIN reflejo,
  // con el mismo shader y modo que las rodadas fade_rodada* (ksPerPixelAT, blend 2, alpha 0, ksAlphaRef 0, solo txDiffuse):
  // el brillo lo pone el piso ICE de abajo. reflAll queda como punto único por si vuelve una excepción.
  const reflAll = m => reflOf(m);
  { const solid = c => { const k = document.createElement('canvas'); k.width = k.height = 16; const y = k.getContext('2d'); y.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; y.fillRect(0, 0, 16, 16); return k; };
    let any = false; for (const m of mats) { const R0 = reflAll(m); if (R0) { const BM = m === 'mud' && surfGenCanvas('mud'); extra.push([`refl_maps_${m}.dds`, (BM && BM.__maps) || (m === 'puddle_barro' && TEX.puddle_barro && TEX.puddle_barro.__maps) || solid(R0.col), true]); /* 12/12: barro con brillo por píxel (barroMixData) */ any = true; } } if (any) extra.push(['refl_det.dds', solid([128, 128, 128]), true]); }
  if (mlKeys.length || stripMasks.length) {
    extra.push(['ml_mask.dds', maskCanvas(), true], ['ml_black.dds', maskCanvas('#000000'), true]);
    for (const key of mlKeys) { const T = DETAIL._make(key); if (!T) continue; const NT = cv => EXPORT_MATERIAL_MODE === 'photo' ? detNeutral(cv, 128, 0.7) : cv; /* test42: el detalle de banquina/cuneta (v6_firme) teñía otro color que la calzada */ extra.push([`ml_det_${key}.dds`, NT(T.cv), true], [`ml_det_${key}_nm.dds`, T.nm, true]); if (T.g) extra.push([`ml_det_${key}_g.dds`, NT(T.g), true], [`ml_det_${key}_b.dds`, NT(T.b), true]); if (T.a) extra.push([`ml_det_${key}_a.dds`, EXPORT_MATERIAL_MODE === 'photo' ? detNeutral(T.a, 106, 0.3) : T.a, true]); }
    for (const m of stripMasks) if (TEX['mk_' + m]) extra.push([`mk_${m}.dds`, String(m).startsWith('rs_') && EXPORT_MATERIAL_MODE === 'photo' ? softLomo(TEX['mk_' + m]) : TEX['mk_' + m], false]);
  }
  // terreno: los cuatro canales de la m?scara V3 siguen disponibles para el shader de AC
  // 06/12 (Lucas: "el piso tiene manchones y un patrón claro"): en modo foto el detalle del multilayer (rayas claras
  // estiradas) se repetía como barras claras sobre el ripio. Ahora va un gris liso del mismo promedio (no cambia el tono)
  // y una normal plana: la textura del piso la da solo la foto.
  const flatLike = (cv) => { try { const x = cv.getContext('2d'), d = x.getImageData(0, 0, cv.width, cv.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 64) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    const c = document.createElement('canvas'); c.width = c.height = 64; const y = c.getContext('2d'); y.fillStyle = `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`; y.fillRect(0, 0, 64, 64); return c; } catch (e) { return cv; } };
  if (Object.values(ML).some(D => D.chan) && EXPORT_MATERIAL_MODE === 'photo') { const F = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const y = c.getContext('2d'); y.fillStyle = 'rgb(98,98,98)' /* 128 salía blanco */; y.fillRect(0, 0, 64, 64); return c; })(); /* gris 128 = promedio exacto del detalle anterior (medido en el KN5) */ extra.push(['ml_flat.dds', F, true], ['ml_flat_nm.dds', flatNormalCanvas(), false]); } /* solo la calzada (rs_*) usa ml_flat; cordón/cuneta siguen con ml_t_* */
  if (Object.values(ML).some(D => D.chan)) { const T = DETAIL.terrain(); if (EXPORT_MATERIAL_MODE === 'photo' && DET_CUNETA_CV) { T.R = T.G = T.B = T.A = DET_CUNETA_CV; } extra.push(['ml_t_R.dds', T.R, true], /* test71 bisección: sin macro, solo mult */ /* test70: en photo ml_t_R = manchas grandes anti-repetición (mismo nombre de textura; test68 con nombre nuevo rompía el export) */ ['ml_t_G.dds', T.G, true], ['ml_t_B.dds', T.B, true], ['ml_t_A.dds', T.A, true], ['ml_t_nm.dds', T.nm, false]); }
  // materiales (en función: se corre una vez «en seco» para saber qué texturas se usan de verdad)
  const writeMats = w => {
  w.i32(mats.length);
  for (const m of mats) {
    const D = ML[m], sh = D ? { shader: 'ksMultilayer_fresnel_nm', alpha: false } : MAT_SHADER[m] || (hasNormal(m) ? { shader: 'ksPerPixelNM', alpha: false } : { shader: 'ksPerPixel', alpha: false });
    const RF = reflAll(m); // 11/12: excepción explícita al shader de arriba, solo hielo/barro/tierra mojada (ver REFL); fade_hielo NO (test310)
    w.str(m); w.str(RF ? (RF.at ? 'ksPerPixelMultiMap_AT' : 'ksPerPixelMultiMap') : sh.shader); w.u8(/^fade_(hielo|rodada|rodada_.+)$/.test(m) ? 1 : sh.blend ? 2 : 0) /* test350: todas las huellas con mezcla real: con alpha-to-coverage (2) AC cortaba en 0,5 y del ripio quedaba visible el 0,8 % del calco */ /* test312: con alpha-to-coverage (2) el hielo salía opaco o invisible (corte en 0,5): prueba de mezcla real (1) solo en hielo y clavos */ /* 12/12: y la nieve: su huella es de bajo contraste y alfa continuo (0,1–0,6); con el corte en 0,5 quedaba en dos franjas macizas o desaparecía */; w.u8(sh.alpha && !sh.blend ? 1 : 0); w.i32(0); // test178: 2 = alpha-to-coverage (con blend 1 + sin profundidad AC no dibujaba los fundidos: borde duro en test177)
    const PM = kn5MatProps(m); // OC-V2: lookup por clase (wet/ice intactos, shaders sin cambios)
    const props = [['ksAmbient', PM.ksAmbient], ['ksDiffuse', PM.ksDiffuse], ['ksSpecular', PM.ksSpecular], ['ksSpecularEXP', PM.ksSpecularEXP], ['ksEmissive', 0], ['ksAlphaRef', sh.alpha ? 0.5 : 0]]; if (sh.blend) props[5][1] = 0; // test170: mezcla, sin recorte
    if (RF) { props[3][1] = RF.exp; props.push(['fresnelC', RF.f0], ['fresnelEXP', 4], ['fresnelMaxLevel', RF.fmax], ['isAdditive', 0], ['useDetail', 0], ['detailUVMultiplier', 1], ['shadowBiasMult', 0]); }
    // mismas variables que los tramos de Kunos; el detalle está centrado en gris medio, magicMult ~2 deja el color base igual de lejos
    if (D) { const MV = D.multV || [1, 1, 1, 1]; props.push(['multR', D.mult * MV[0]], ['multG', D.mult * MV[1]], ['multB', D.mult * MV[2]], ['multA', D.mult * MV[3]]); } if (D) props.push( ['magicMult', D.magicMult ?? D.magic ?? 1.6], ['fresnelC', 0], ['fresnelEXP', 8], ['fresnelMaxLevel', 0], ['tarmacSpecularMultiplier', 0], ['detailNMMult', EXPORT_MATERIAL_MODE === 'ml_nm0' ? 0 : EXPORT_MATERIAL_MODE === 'photo' && /^(tc_|side_c|grass)/.test(m) ? 0.08 /* test58: pasto sin relieve arrugado */ : (D.detailNMMult ?? 0.6)]);
    w.i32(props.length);
    for (const [n, v] of props) { w.str(n); w.f32(v); for (let i = 0; i < 2 + 3 + 4; i++) w.f32(0); }
    // máscara: R firme · G suelto/piedras · B húmedo · A sin uso (detalle negro: no suma nada)
    if (D && D.chan) { w.i32(7); w.str('txDiffuse'); w.i32(0); w.str(texAlias(m + '.dds')); w.str('txMask'); w.i32(1); w.str(texAlias(EXPORT_MATERIAL_MODE === 'photo' ? 'ml_mask.dds' : `mk_${m}.dds`)); /* test44: la UV del camino es de mundo (test42); la máscara mk_rs_ está en UV de calzada y partía el camino en dos tonos */ ['R', 'G', 'B', 'A'].forEach((c, k) => { w.str('txDetail' + c); w.i32(2 + k); w.str(texAlias(EXPORT_MATERIAL_MODE === 'photo' ? (/^rs_/.test(m) ? 'ml_flat.dds' : 'ml_t_R.dds') : `ml_t_${c}.dds`)); }); /* test54 */ w.str('txDetailNM'); w.i32(21); w.str(texAlias(EXPORT_MATERIAL_MODE === 'photo' && /^rs_/.test(m) ? 'ml_flat_nm.dds' : 'ml_t_nm.dds')); }
    else if (D) { const strip = D.strip && TEX['mk_' + m], det = c => c === 'A' && EXPORT_MATERIAL_MODE === 'photo' ? `ml_det_${D.key}.dds` /* test54: la máscara lleva A=255; con ml_black el cordón/cuneta salía ~45 % más oscuro que la calzada */ : c === 'A' ? (strip && TEX['mk_' + m].__rgA && DETAIL.tex(D.key).a ? `ml_det_${D.key}_a.dds` : 'ml_black.dds') : strip && c === 'G' ? `ml_det_${D.key}_g.dds` : strip && c === 'B' ? `ml_det_${D.key}_b.dds` : `ml_det_${D.key}.dds`;
      w.i32(7); w.str('txDiffuse'); w.i32(0); w.str(texAlias(m + '.dds')); w.str('txMask'); w.i32(1); w.str(texAlias(strip ? `mk_${m}.dds` : 'ml_mask.dds'));
      ['R', 'G', 'B', 'A'].forEach((c, k) => { w.str('txDetail' + c); w.i32(2 + k); w.str(texAlias(det(c))); }); w.str('txDetailNM'); w.i32(21); w.str(texAlias(`ml_det_${D.key}_nm.dds`)); }
    else if (RF) { w.i32(4); w.str('txDiffuse'); w.i32(0); w.str(texAlias(m + '.dds')); w.str('txNormal'); w.i32(1); w.str(texAlias(m + '_nm.dds')); w.str('txMaps'); w.i32(2); w.str(texAlias(`refl_maps_${m}.dds`)); w.str('txDetail'); w.i32(3); w.str(texAlias('refl_det.dds')); }
    else if (hasNormal(m)) { w.i32(2); w.str('txDiffuse'); w.i32(0); w.str(texAlias(m + '.dds')); w.str('txNormal'); w.i32(1); w.str(texAlias(m + '_nm.dds')); }
    else { w.i32(1); w.str('txDiffuse'); w.i32(0); w.str(texAlias(m + '.dds')); }
  }
  };
  // Lucas 10/12: solo se exportan las texturas que algún material usa; las demás van como DDS de 4×4 (no se puede saltear: el KN5 ya declaró la cantidad)
  // AC-01: limpiar el dedupe ANTES del ensayo en seco. Si no, writeMats(r) resolvía texAlias() con los alias de la
  // exportación anterior: una textura que dejó de estar duplicada quedaba fuera de TEXREFS y salía como DDS 4×4 negro.
  TEXDEDUP.seen.clear(); TEXDEDUP.alias.clear();
  const TEXREFS = (() => { const r = { refs: new Set(), i32() { }, u8() { }, f32() { }, str(x) { if (/\.dds$/i.test(x)) this.refs.add(x); } }; try { writeMats(r); return r.refs; } catch (e) { console.warn('refs', e); return null; } })();
  const texUsed = (name, bytes) => { if (!TEXREFS || TEXREFS.has(name) || !bytes || bytes.length < 4096) return bytes; (S.texOptLog = S.texOptLog || []).push({ name, op: 'sin uso', antes: bytes.length + 'B', despues: '4x4' }); return canvasToDDS({ width: 4, height: 4, __raw: new Uint8ClampedArray(64) }, null, true); };
  w.i32(mats.length + nmats.length + extra.length);
  for (const [nm, cv, dxt] of extra) { if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada'); const data = texUsed(nm, texOptApply(nm, canvasToDDS(cv, null, dxt))); w.i32(1); w.str(nm); w.i32(data.length); w.bytes(data); if ((prk = Core.yieldIfOver(t0k)) != null) { await prk; t0k = performance.now(); } }
  for (const m of nmats) { if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada'); const nm = normalOf(m), data = texUsed(m + '_nm.dds', texOptApply(m + '_nm.dds', canvasToDDS(nm, null, m === 'fade_hielo' || m.startsWith('rs_') || (PISO_NM[m] != null && !!(pisoFoto(m) || m === 'mud'))))); w.i32(1); w.str(m + '_nm.dds'); w.i32(data.length); w.bytes(data); if ((prk = Core.yieldIfOver(t0k)) != null) { await prk; t0k = performance.now(); } }
  for (const m of mats) {
    if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada');
    const sbSt = sbFullBegin(m); // tramos largos: banda a resolución completa solo mientras se escribe
    // en Assetto Corsa el sol pega más fuerte que en la vista previa y la luz ambiente es azulada:
    // oscurecemos y entibiamos las texturas de suelo para que el ripio no quede blanco y las banquinas no se vean azules
    const G = m === 'tree' || m === 'tuft' || m === 'lenga' || m === 'leaves' || m === 'leavesb' || m === 'leavesc' || m === 'usnea' || m === 'line' ? null : ['gravel', 'loose', 'asphalt', 'wet', 'ice', 'snow', 'powder'].includes(m) ? [0.7, 0.68, 0.62] : [0.8, 0.79, 0.72];
    // v9: banquina, cordón, cuneta y cualquier otro suelo llevan la MISMA curva que la calzada;
    // antes usaban 0,86 y salían blancos al lado del ripio calibrado.
    const soil = EXPORT_MATERIAL_MODE === 'photo' && !/^(tree|tuft|lenga|leaves|leavesb|leavesc|usnea|line|wet|ice|snow|powder|puddle_barro)$/.test(m); // 12/12: puddle_barro ya viene en su color (con el grado de suelo salía casi negro: [92,70,48] → [27,13,0])
    const GD = soil ? SOIL_GRADE : (m.startsWith('rs_') ? [0.72, 0.7, 0.64] : [0.86, 0.85, 0.8]);
    // v8b: la calzada lleva la MISMA foto tileada de RBR 7006 (det_ripio_T.dds), no el macro low-pass rs_*.
    // v10: los materiales de borde/cordón/cuneta llevan los tiles de las fotos de Lucas, con
    // UV de metros de mundo y la MISMA curva de suelo que la calzada. La calzada sigue con la
    // foto exacta de det_ripio_T.dds (v9, sin cambios).
    const tf = EXPORT_MATERIAL_MODE === 'photo' ? tfMatExportBytes(m) : null;
    const OLV = EXPORT_MATERIAL_MODE === 'photo' && /^(tc_|side_c|grass|ditchwall$)/.test(m) && TEX[m] ? (m === 'grass' || m === 'ditchwall' /* test92: el verde liso pegado al cordón es ditchwall */ ? taludMix(oliveCanvas(TEX[m]), m === 'ditchwall' ? 0.18 : 0.30) /* 06/12: talud tierra+pasto corto como la foto de Lucas */ /* test93: pared más tierra que pasto */ : oliveCanvas(TEX[m])) : null; // test58; test91: talud = pasto con manchas de tierra (transición cordón→pasto)
    const surfGen = EXPORT_MATERIAL_MODE === 'photo' && SURFGEN[m] ? surfGenCanvas(m) : null; // 10/12: piso propio (asfalto, mojado, nieve, hielo, tierra, barro)
    const data = surfGen ? canvasToDDS(surfGen, null, true, false) : (RODADA_VAR[m] || /^fade_(tr|mancha)_/.test(m) || m === 'fade_hielo') && TEX[m] && TEX[m].__raw ? rgbaToDDS(TEX[m].__raw, TEX[m].width, TEX[m].height, true) /* 10/12: calcos de rodadas en DXT5 (5,6 → 1,4 MB c/u) */ : EXPORT_MATERIAL_MODE === 'photo' && (m === 'grass' || m === 'side_c') && taludBytes() ? (taludTonedBytes() || taludBytes()) /* test210 */ : EXPORT_MATERIAL_MODE === 'photo' && m === 'verge' && banqBytes() ? banqBytes() : EXPORT_MATERIAL_MODE === 'photo' && /^(ditchwall|ditchbot)$/.test(m) && cunetaBytes() ? cunetaBytes() : OLV ? canvasToDDS(OLV, null, true, false) : EXPORT_MATERIAL_MODE === 'photo' && m.startsWith('rs_') ? rbrPhotoBytes() /* test191: sb_* exporta la banda PINTADA */ /* test46: banquina = misma foto que la calzada */
      : String(m).startsWith('fade_') ? canvasToDDS(TEX[m], null) : EXPORT_MATERIAL_MODE === 'photo' && m === 'tuft' ? canvasToDDS(tuftMuted(TEX[m]), null) : EXPORT_MATERIAL_MODE === 'photo' && String(m).startsWith('tc_') && TEX[m].__dxt ? canvasToDDS(TEX[m], tcGrade(TEX[m]), true, false) : tf ? tf : EXPORT_MATERIAL_MODE === 'photo' && String(m).startsWith('sb_') && TEX[m].__sb ? dxt4Color(canvasToDDS(TEX[m], null, true, false)) /* test191: el canvas ya está en la escala de la foto del camino (calibrada): sin segundo grado (188 salía negra) */ : TEX[m].__dxt ? canvasToDDS(TEX[m], GD, true, soil) : canvasToDDS(TEX[m], soil ? SOIL_GRADE : G, undefined, soil);
    const dataT = EXPORT_MATERIAL_MODE === 'photo' && /^(ditchbot|ditchmud|ditchwall)$/.test(m) && DITCH_TINT.on ? dxtTint(data) : data;
    const dataW = soil && !/^(water|puddle|puddle_barro|mud|clay|fade_hielo)$/.test(m) /* 10/12: el barro generado ya viene mojado; 11/12: la tierra (tierraMix) también */ && typeof aguaCfg === 'function' ? dxtWet(dataT, aguaCfg().hum) : dataT; // noche: suelo mojado según el clima
    const SEAS = ($('#season') && $('#season').value) || 'summer', dataS = /^(tree|leaves|leavesb|leavesc|usnea|lenga|line|water|puddle|puddle_barro|people|bsign|senal)$/.test(m) ? dataW : ddsSeason(dataW, SEAS);
    const dataO = texUsed(m + '.dds', texOptApply(m + '.dds', dataS)); w.i32(1); w.str(m + '.dds'); w.i32(dataO.length); w.bytes(dataO); sbFullEnd(sbSt);
    if ((prk = Core.yieldIfOver(t0k)) != null) { await prk; t0k = performance.now(); }
  }
  if (prof) EXPORT.mark('kn5_textures', { textures: mats.length + nmats.length + extra.length, bytes: w.size });
  // materiales
  writeMats(w);
  if (prof) EXPORT.mark('kn5_materials', { materials: mats.length, bytes: w.size });
  // nodos: raíz con las mallas y los puntos de salida/tiempo
  const empties = opts && opts.noEmpties ? [] : R.spawnList; // con layouts los puntos de salida van en un .kn5 chico por layout
  w.i32(1); w.str(slug); w.i32(meshes.length + empties.length); w.u8(1);
  for (const v of [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) w.f32(v);
  const nodeNames = kn5NodeNames(meshes, empties.map(e => e[0])); let nodeIx = 0; // Fase 3: nombres de nodo únicos (SIDEVIS repetidos)
  for (const m of meshes) {
    if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada');
    const N = Core.computeNormals(m);
    w.i32(2); w.str(nodeNames[nodeIx++]); w.i32(0); w.u8(1);
    const photoUv = EXPORT_MATERIAL_MODE === 'photo' && (m.mat.startsWith('rs_') /* test191: sb_* con su UV de banda */ || ((m.mat === 'grass' || m.mat === 'side_c') && TALUD_DDS) || (TF_SOIL_EXPORT.has(m.mat) && !(m.mat === 'mud' && m.ds && m.ds.length === m.v.length) /* chunk/splitMesh conservan ds (no road) */)); // 12/12: el barro del camino usa su UV de 4 m (surfGenUV), no la del ripio (8 m)
    // test43 (Lucas: 'un tono más oscuro a la izquierda y otro a la derecha'): el bombeo de la calzada inclina las normales ±2–3°
    // y con el sol bajo de AC una mitad salía ~25 % más clara. Normales de sombreado casi verticales (la física no cambia).
    const flatN = EXPORT_MATERIAL_MODE === 'photo' && !/^OBJECTS_monticulos/.test(m.name) /* los montículos necesitan su sombreado */ && /^(rs_|sb_|loose|verge|ditchbot|ditchwall)/.test(String(m.mat)); const wallMat = String(m.mat).startsWith('ditchwall'); // test51: el cordón (4CORDON) usa ditchwall // test47: + cordón/banquina/fondo de cuneta (normales inclinadas = más oscuros con sol bajo). test42: calzada + banquina + cuneta con la MISMA UV de mundo → foto continua, sin línea
    kn5MeshFinite(m, N, !photoUv); // SEG-11: normales y UV que se van a escribir (posiciones ya revisadas arriba)
    const visual = !/^(LINES|TREES|ROCKS|STONES|BANNERS|OBJECTS)_/.test(m.name);
    w.u8(m.mat === 'line' || m.mat === 'tuft' || String(m.mat).startsWith('fade_') /* test91: decals sin sombra */ || /^(puddle|puddle_barro|water)$/.test(String(m.mat)) /* test337: el agua del surco tiraba sombra sobre el fondo del surco (franja negra al lado: se leía como una tabla apoyada) */ || (EXPORT_MATERIAL_MODE === 'photo' && !/^OBJECTS_monticulos/.test(m.name) && /^(rs_|sb_|loose|verge|ditchbot|ditchwall)/.test(String(m.mat))) /* test49: capas de suelo casi coplanares (calzada + GRAVEL/LOOSE/BANK) se sombreaban entre sí con sol bajo: franja oscura */ || m.physOnly || isSideVisMesh(m) ? 0 : 1); /* test48: las matas son tarjetas alfa; en la sombra AC las toma macizas y tiraban una franja oscura de ~2,5 m sobre el camino con sol bajo */ w.u8(m.physOnly ? 0 : 1); w.u8(/^fade_(hielo|rodada|rodada_.+)$/.test(String(m.mat)) ? 1 : 0) /* test351: la salida vuelve a alpha-to-coverage (opaca con aMul): transparente la tapaba la banda de banquina */ /* test317: con mezcla real (modo 1) y la malla marcada opaca, AC dibujaba el hielo antes que el ripio (orden de la lista) y lo mezclaba con el cielo: salía opaco */; // sombras (OC-V1: SIDEVIS_*/sb_* tampoco proyectan), visible (las franjas físicas de los costados no se ven: se ve la banda pintada), transparente
    w.i32(m.v.length);
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let i = 0; i < m.v.length; i++) {
      const v = m.v[i], n0 = N[i], n = flatN && !(wallMat && n0[2] < 0.85) ? (() => { const a0 = n0[0], a1 = n0[1], a2 = n0[2] + 4, L = Math.hypot(a0, a1, a2) || 1; return [a0 / L, a1 / L, a2 / L]; })() : n0, X = v[0], Y = v[2], Z = -v[1], nx = n[0], ny = n[2], nz = -n[1];
      if (X < mnx) mnx = X; if (X > mxx) mxx = X; if (Y < mny) mny = Y; if (Y > mxy) mxy = Y; if (Z < mnz) mnz = Z; if (Z > mxz) mxz = Z;
      w.f32(X); w.f32(Y); w.f32(Z); w.f32(nx); w.f32(ny); w.f32(nz);
      // v8b/v9: UV de mundo / 2 m para la calzada, igual que UV_DIFFUSE_2 en rbr_construir.py.
      // v10: la foto sigue byte-idéntica (rbrPhotoBytes); se rompe la repetición con fase/rotación de zona y
      // modulación 10–50 m alrededor del centro del camino. Sin tocar el albedo ni la mediana aprobada.
      if (photoUv) {
        const ds = m.ds && m.ds[i] ? m.ds[i] : [0, 0], d = ds[0], s = ds[1];
        const uv = [v[0] / PHOTO_TILE_M, v[1] / PHOTO_TILE_M]; // test42: proyección plana de mundo, igual para todas las superficies de tierra (antes rotaba/desplazaba por zona → costura con la cuneta)
        w.f32(uv[0]); w.f32(uv[1]);
      }
      else { w.f32(m.uv[i][0]); w.f32(1 - m.uv[i][1]); } // DirectX: V empieza arriba
      let tx = nz, ty = 0, tz = -nx; const tl = Math.hypot(tx, tz); if (tl < 1e-4) { tx = 1; tz = 0; } else { tx /= tl; tz /= tl; } // tangente perpendicular a la normal
      w.f32(tx); w.f32(ty); w.f32(tz);
    }
    w.i32(m.f.length * 3);
    // v12 (30/11, revisión AC de test03/test04): AC hace backface culling por WINDING,
    // no por normal. Varias familias de tiras (banquina lejana 3BL_OO_SE, cunetas
    // DI_TC_HG_RA_VE_L, tiles de zonas GRASS/WATER, BANQ/verge) llevan normales propias
    // hacia arriba pero las caras wound al revés (72-100 %): en AC se culleaban y se
    // veía el VACIO NEGRO donde la geometría existe (ray-cast de verificación). La
    // calzada ya estaba alineada y no cambia. Se emite cada cara con el winding del
    // lado de su normal escrita: la cara queda frontal donde su normal mira.
    // El follaje alfa (normales de volumen, hoy se ve bien) no se toca.
    const flipWinding = !(MAT_SHADER[m.mat] || {}).alpha;
    for (const f of m.f) {
      const va = m.v[f[0]], vb = m.v[f[1]], vc = m.v[f[2]], na = N[f[0]], nb = N[f[1]], nc = N[f[2]];
      const e1x = vb[0] - va[0], e1y = vb[2] - va[2], e1z = va[1] - vb[1];
      const e2x = vc[0] - va[0], e2y = vc[2] - va[2], e2z = va[1] - vc[1];
      const wx = e1y * e2z - e1z * e2y, wy = e1z * e2x - e1x * e2z, wz = e1x * e2y - e1y * e2x;
      const sx = na[0] + nb[0] + nc[0], sy = na[2] + nb[2] + nc[2], sz = -na[1] - nb[1] - nc[1];
      if (flipWinding && wx * sx + wy * sy + wz * sz < 0) { w.u16(f[0]); w.u16(f[2]); w.u16(f[1]); }
      else { w.u16(f[0]); w.u16(f[1]); w.u16(f[2]); }
    }
    w.u32(mats.indexOf(m.mat)); w.u32(0);
    w.f32(m.lod ? m.lod[0] : 0); w.f32(m.lod ? m.lod[1] : 0); // nivel de detalle: AC muestra la malla solo entre lodIn y lodOut metros de la cámara (0/0 = siempre)
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, cz = (mnz + mxz) / 2;
    let rad = 0; for (const v of m.v) rad = Math.max(rad, Math.hypot(v[0] - cx, v[2] - cy, -v[1] - cz));
    w.f32(cx); w.f32(cy); w.f32(cz); w.f32(rad);
    w.u8(1);
    if ((prk = Core.yieldIfOver(t0k)) != null) { await prk; t0k = performance.now(); }
  }
  for (const [name, p, f] of empties) {
    if (EXPORT.isAborted()) throw new Error(EXPORT.active?.abortReason || 'Exportación cancelada');
    let fx = f[0], fz = -f[1]; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    if (invert) { fx = -fx; fz = -fz; }
    w.i32(1); w.str(name); w.i32(0); w.u8(1);
    // filas: eje X, eje Y (arriba), eje Z (hacia adelante), posición
    for (const v of [fz, 0, -fx, 0, 0, 1, 0, 0, fx, 0, fz, 0, p[0], p[2], -p[1], 1]) w.f32(v);
  }
  if (prof) EXPORT.mark('kn5_nodes', { nodes: 2 + meshes.length + (empties ? empties.length : 0), bytes: w.size });
  EXPORT.mark('kn5_serialized', { bytes: w.size, meshes: meshes.length, materials: mats.length });
  const blob = w.blob();
  w.reset();
  EXPORT.mark('kn5_blob', { bytes: blob.size });
  return blob;
}

// ---------- Texturas DDS con mipmaps (formato nativo de Assetto Corsa) ----------
// Chrome: la PRIMERA lectura de un canvas acelerado por GPU con píxeles semitransparentes difiere en ±1 de las
// siguientes (redondeo del alfa premultiplicado GPU→CPU); desde la segunda es estable. Sin esto, dos exportaciones
// del mismo resultado daban KN5 distintos (hallazgo H4, Stage 5). Leer 1 px fija el lienzo; después se lee todo.
function canvasPixels(cv) { const x = cv.getContext('2d'); x.getImageData(0, 0, 1, 1); return x.getImageData(0, 0, cv.width, cv.height).data; }

// ---------- Optimización EXPERIMENTAL de texturas del KN5 (10/12/2026, docs/TEXTURE_OPTIMIZATION_*.md) ----------
// Apagado por defecto: sin S.texOpt el KN5 sale BYTE A BYTE igual. Reglas {patrón: op} con op:
//   'mip1'  = quita el nivel superior (mitad de ancho y alto; usa el mip ya codificado: sin recodificar)
//   'w/2' / 'h/2' = mitad de ancho o de alto (decodifica DXT1, promedia y recodifica con el MISMO dxt1Encode)
function ddsInfo(b) { if (!b || b.length < 128 || b[0] !== 0x44 || b[1] !== 0x44 || b[2] !== 0x53) return null; const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const h = dv.getUint32(12, true), w = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true)), fcc = String.fromCharCode(b[84], b[85], b[86], b[87]), bpp = dv.getUint32(88, true);
  const fmt = fcc === 'DXT1' || fcc === 'DXT5' ? fcc : (bpp === 32 ? 'BGRA32' : 'otro'); return { w, h, mips, fmt }; }
function ddsLevelSize(fmt, w, h) { return fmt === 'DXT1' ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 8 : fmt === 'DXT5' ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 16 : w * h * 4; }
function ddsDropTop(b) { const I = ddsInfo(b); if (!I || I.mips < 2 || I.fmt === 'otro') return b; const top = ddsLevelSize(I.fmt, I.w, I.h), nw = Math.max(1, I.w >> 1), nh = Math.max(1, I.h >> 1);
  const out = new Uint8Array(b.length - top); out.set(b.subarray(0, 128), 0); out.set(b.subarray(128 + top), 128); const dv = new DataView(out.buffer);
  dv.setUint32(12, nh, true); dv.setUint32(16, nw, true); dv.setUint32(28, I.mips - 1, true); dv.setUint32(20, I.fmt === 'BGRA32' ? nw * 4 : ddsLevelSize(I.fmt, nw, nh), true); return out; }
function dxt1DecodeTop(b, w, h) { const img = new Uint8ClampedArray(w * h * 4), c565 = c => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31]; let o = 128;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) { const c0 = b[o] | (b[o + 1] << 8), c1 = b[o + 2] | (b[o + 3] << 8), A = c565(c0), B = c565(c1);
    const P = c0 > c1 ? [A, B, A.map((v, i) => (2 * v + B[i]) / 3), A.map((v, i) => (v + 2 * B[i]) / 3)] : [A, B, A.map((v, i) => (v + B[i]) / 2), [0, 0, 0]], al = c0 > c1 ? [255, 255, 255, 255] : [255, 255, 255, 0];
    const bits = b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16) | (b[o + 7] << 24); o += 8;
    for (let k = 0; k < 16; k++) { const x = bx + (k & 3), y = by + (k >> 2); if (x >= w || y >= h) continue; const s = (bits >>> (2 * k)) & 3, q = (y * w + x) * 4; img[q] = P[s][0]; img[q + 1] = P[s][1]; img[q + 2] = P[s][2]; img[q + 3] = al[s]; } }
  return img; }
function ddsHalveAxis(b, axis) { const I = ddsInfo(b); if (!I || I.fmt !== 'DXT1') return b; const src = dxt1DecodeTop(b, I.w, I.h), nw = axis === 'w' ? I.w >> 1 : I.w, nh = axis === 'h' ? I.h >> 1 : I.h, img = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) { const a = axis === 'w' ? (y * I.w + 2 * x) * 4 + c : (2 * y * I.w + x) * 4 + c, d = axis === 'w' ? a + 4 : a + I.w * 4; img[(y * nw + x) * 4 + c] = (src[a] + src[d]) / 2; }
  return canvasToDDS({ width: nw, height: nh, __raw: img }, null, true); }
function texOptApply(name, bytes) { const cfg = typeof S !== 'undefined' && S.texOpt; if (!bytes) return bytes; if (!cfg) return texDedupe(name, bytes);
  let op = null; for (const [pat, o] of Object.entries(cfg)) { if (pat === 'dedupe') continue; if (pat === name || (pat.endsWith('*') && name.startsWith(pat.slice(0, -1)))) { op = o; break; } } if (!op) return texDedupe(name, bytes);
  const before = ddsInfo(bytes); let out = bytes; if (op === 'mip1') out = ddsDropTop(bytes); else if (op === 'w/2') out = ddsHalveAxis(bytes, 'w'); else if (op === 'h/2') out = ddsHalveAxis(bytes, 'h');
  (S.texOptLog = S.texOptLog || []).push({ name, op, antes: before && `${before.w}x${before.h} ${before.fmt} ${before.mips}mips ${bytes.length}B`, despues: (i => i && `${i.w}x${i.h} ${i.fmt} ${i.mips}mips ${out.length}B`)(ddsInfo(out)) });
  return texDedupe(name, out); }
// dedupe (activo por defecto desde el 10/12, sin pérdida): si una textura es BYTE A BYTE igual a otra ya escrita, el material apunta a la primera y en su lugar va un DDS de 4×4 sin uso
const TEXDEDUP = { seen: new Map(), alias: new Map() };
function texAlias(n) { return TEXDEDUP.alias.get(n) || n; }
function texDedupe(name, b) { const cfg = typeof S !== 'undefined' && S.texOpt; if ((cfg && cfg.dedupe === false) || !b || b.length < 4096) return b; // 10/12 (tramos largos, Lucas): sin pérdida → activo por defecto; texOpt.dedupe=false lo apaga
  let h = 0x811c9dc5; for (let i = 0; i < b.length; i += 1) { h ^= b[i]; h = Math.imul(h, 16777619); } const key = b.length + ':' + (h >>> 0);
  const prev = TEXDEDUP.seen.get(key); if (prev && prev.b.length === b.length && prev.b.every((v, i) => v === b[i])) { TEXDEDUP.alias.set(name, prev.name);
    (S.texOptLog = S.texOptLog || []).push({ name, op: 'dedupe', antes: b.length + 'B', despues: 'alias de ' + prev.name });
    return canvasToDDS({ width: 4, height: 4, __raw: new Uint8ClampedArray(64) }, null, true); }
  TEXDEDUP.seen.set(key, { name, b }); return b; }
function canvasToDDS(cv, grade, dxt, soilContrast) {
  let w = cv.width, h = cv.height;
  let img = cv.__raw || canvasPixels(cv);
  if (!dxt && !cv.__raw) { let tr = false; for (let i = 3; i < img.length; i += 4 * 97) if (img[i] < 250) { tr = true; break; } if (tr) img = bleedRGB(img, w, h, 8); } // con transparencia: color sin bordes negros
  if (grade) {
    const SC = soilContrast ? rpResolveAc('calzada') : null, SD = soilContrast ? rpResolveAc('default') : null;
    const sGain = SC ? SC.albedoGain : SOIL_GAIN;
    const sGrade = SD ? [sGain, sGain * SD.tint[1], sGain * SD.tint[2]] : grade;
    const sb = v => { if (!SC) return soilGradeByte(v); const x = SC.pivot + (v - SC.pivot) * SC.contrast; return Math.max(0, Math.min(255, sGain * x)); };
    img = new Uint8ClampedArray(img); for (let i = 0; i < img.length; i += 4) {
      if (soilContrast) { img[i] = sb(img[i]) * (sGrade[0] / sGain); img[i + 1] = sb(img[i + 1]) * (sGrade[1] / sGain); img[i + 2] = sb(img[i + 2]) * (sGrade[2] / sGain); }
      else { img[i] *= grade[0]; img[i + 1] *= grade[1]; img[i + 2] *= grade[2]; }
    }
  }
  const levels = [];
  for (;;) {
    if (dxt) { levels.push(dxt1Encode(img, w, h)); if (w <= 4 || h <= 4) break; }
    else {
    const bgra = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { bgra[i * 4] = img[i * 4 + 2]; bgra[i * 4 + 1] = img[i * 4 + 1]; bgra[i * 4 + 2] = img[i * 4]; bgra[i * 4 + 3] = img[i * 4 + 3]; }
    levels.push(bgra);
    if (w === 1 && h === 1) break; }
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nd = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2), y1 = Math.min(h - 1, y * 2 + 1);
      nd[(y * nw + x) * 4 + c] = (img[(y0 * w + x0) * 4 + c] + img[(y0 * w + x1) * 4 + c] + img[(y1 * w + x0) * 4 + c] + img[(y1 * w + x1) * 4 + c]) / 4;
    }
    img = nd; w = nw; h = nh;
  }
  const head = new DataView(new ArrayBuffer(128)), W0 = cv.width, H0 = cv.height;
  head.setUint32(0, 0x20534444, true); head.setUint32(4, 124, true); head.setUint32(8, 0x1 | 0x2 | 0x4 | 0x8 | 0x1000 | 0x20000, true);
  head.setUint32(12, H0, true); head.setUint32(16, W0, true); head.setUint32(20, W0 * 4, true); head.setUint32(28, levels.length, true);
  if (dxt) { head.setUint32(8, 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000, true); head.setUint32(20, Math.max(1, (W0 + 3) >> 2) * Math.max(1, (H0 + 3) >> 2) * 8, true); head.setUint32(76, 32, true); head.setUint32(80, 0x4, true); head.setUint32(84, 0x31545844, true); }
  else {
  head.setUint32(76, 32, true); head.setUint32(80, 0x41, true); head.setUint32(88, 32, true);
  head.setUint32(92, 0x00ff0000, true); head.setUint32(96, 0x0000ff00, true); head.setUint32(100, 0x000000ff, true); head.setUint32(104, 0xff000000, true); }
  head.setUint32(108, 0x1000 | 0x400000 | 0x8, true);
  const total = 128 + levels.reduce((a, l) => a + l.length, 0), out = new Uint8Array(total);
  out.set(new Uint8Array(head.buffer), 0); let o = 128; for (const l of levels) { out.set(l, o); o += l.length; }
  return out;
}

// ---------- Notas de ruta automáticas (a partir del trazado generado) ----------
const RAMP_NOTE = { steep: ' empinado', hard: ' cresta, no cortar' };
function paceNotes(r, grip) {
  const n = r.n, notes = [], K = r.K, step = 2;
  const grade = R => R < 12 ? 'horquilla' : R < 25 ? '1' : R < 40 ? '2' : R < 60 ? '3' : R < 90 ? '4' : R < 140 ? '5' : R < 220 ? '6' : 'leve';
  // curvas: tramos con curvatura sostenida
  const segs = []; let cur = null;
  for (let i = 0; i < n; i++) {
    const k = K[i], on = Math.abs(k) > 1 / 300, sg = Math.sign(k);
    if (on && cur && cur.sg === sg && i - cur.i1 <= 8) cur.i1 = i;
    else if (on) { cur = { i0: i, i1: i, sg }; segs.push(cur); }
  }
  for (const s of segs) {
    let ang = 0, minR = Infinity; for (let i = s.i0; i <= s.i1; i++) { ang += K[i] * step; minR = Math.min(minR, 1 / Math.max(1e-6, Math.abs(K[i]))); }
    const deg = Math.abs(ang) * 180 / Math.PI; if (deg < 12) continue;
    let g = grade(minR); if (g === 'leve' && deg < 25) continue;
    if (deg > 150 && minR < 30) g = 'horquilla';
    const third = Math.max(1, Math.floor((s.i1 - s.i0) / 3)), avgR = (a, b) => { let t = 0, c = 0; for (let i = a; i <= b; i++) { t += Math.abs(K[i]); c++; } return 1 / Math.max(1e-6, t / c); };
    const r0 = avgR(s.i0, s.i0 + third), r1 = avgR(s.i1 - third, s.i1), mods = [];
    if (r1 < r0 * 0.7) mods.push('cierra'); else if (r1 > r0 * 1.4) mods.push('abre');
    if ((s.i1 - s.i0) * step > Math.max(70, minR * 1.6)) mods.push('larga');
    notes.push({ i: s.i0, i1: s.i1, d: r.dist[s.i0], txt: `${s.sg > 0 ? 'izq' : 'dcha'} ${g}${mods.length ? ' ' + mods.join(' ') : ''}`, kind: 'curva', R: minR });
  }
  // crestas y pozos (cambios fuertes de pendiente)
  const W = 10;
  for (let i = W; i < n - W; i += 2) {
    const s1 = (r.hs[i] - r.hs[i - W]) / (W * step), s2 = (r.hs[i + W] - r.hs[i]) / (W * step), dS = s2 - s1;
    if (dS < -0.07 && !notes.some(o => o.kind === 'cresta' && Math.abs(o.i - i) < 25)) notes.push({ i, d: r.dist[i], txt: dS < -0.13 ? 'cresta fuerte' : 'cresta', kind: 'cresta' });
    if (dS > 0.09 && !notes.some(o => o.kind === 'pozo' && Math.abs(o.i - i) < 25)) notes.push({ i, d: r.dist[i], txt: 'compresión', kind: 'pozo' });
  }
  // saltos y cambios de superficie
  for (const e of S.edits) if (e.kind === 'jump') { const i = Math.min(n - 1, Math.round(e.d / step)); notes.push({ i, d: e.d, txt: 'salto', kind: 'salto' }); }
  for (let i = 1; i < n; i++) if (r.SURF[i] !== r.SURF[i - 1] && SURF[r.SURF[i]].mu < SURF[r.SURF[i - 1]].mu - 0.05) notes.push({ i, d: r.dist[i], txt: 'ojo ' + SURF[r.SURF[i]].name.toLowerCase(), kind: 'sup' });
  for (const b of r.bridges || []) notes.push({ i: b.ic, d: b.d, txt: 'puente' + (b.cls === 'river' ? ' (río)' : '') + (RAMP_NOTE[S.lastRamp] || ''), kind: 'puente' });
  notes.sort((a, b) => a.d - b.d);
  // distancias entre notas (redondeadas como en un cuaderno)
  let prevEnd = 0;
  for (const o of notes) {
    const gap = o.d - prevEnd, rd = gap < 100 ? Math.round(gap / 10) * 10 : Math.round(gap / 50) * 50;
    o.gap = gap < 20 ? 'y' : String(rd);
    if (o.kind === 'curva') prevEnd = r.dist[o.i1]; else prevEnd = Math.max(prevEnd, o.d);
    if (grip && o.kind === 'curva' && grip.V[o.i] < 45 && !/horquilla|1/.test(o.txt)) o.txt += ' ojo';
  }
  return notes;
}
// 09/12 (pedido de Lucas: notas editables). Las notas automáticas son una propuesta: si el usuario edita, borra o agrega,
// la lista completa queda en S.userNotes (se guarda en el proyecto como notasUsuario) y reemplaza a la automática.
// Las distancias entre notas se recalculan; la exportación a RBR usa esta misma lista.
function notesGaps(r, notes) { let prevEnd = 0; for (const o of notes) { o.i = Math.max(0, Math.min(r.n - 1, Math.round(o.d / 2))); if (o.i1 == null && o.len) o.i1 = Math.min(r.n - 1, o.i + Math.round(o.len / 2));
    const gap = o.d - prevEnd, rd = gap < 100 ? Math.round(gap / 10) * 10 : Math.round(gap / 50) * 50; o.gap = gap < 20 ? 'y' : String(rd); prevEnd = o.i1 != null ? r.dist[o.i1] : Math.max(prevEnd, o.d); } return notes; }
function notesWithUser(r, auto) { if (!S.userNotes || !Array.isArray(S.userNotes)) return auto;
  const N = S.userNotes.filter(o => o && isFinite(o.d) && o.d >= 0 && o.d <= r.total).map(o => ({ d: +o.d, txt: String(o.txt || '').slice(0, 60), kind: o.kind || 'usuario', len: o.len || 0, aviso: o.aviso })).sort((a, b) => a.d - b.d); return notesGaps(r, N); }
function notesSaveUser(N) { S.userNotes = N.map(o => ({ d: +(+o.d).toFixed(1), txt: o.txt, kind: o.kind, len: o.i1 != null && S.result ? +(S.result.res.dist[o.i1] - o.d).toFixed(1) : o.len || 0, aviso: o.aviso })); const R = S.result; if (R) R.info.notes = notesWithUser(R.res, []); renderNotes(); }
function renderNotes() {
  const R = S.result, el = $('#notes'); if (!el) return;
  if (!R || R.mode !== 'route') { el.innerHTML = ''; return; }
  const N = R.info.notes || [], esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  $('#notesCount').textContent = N.filter(o => o.kind === 'curva').length + ' curvas' + (S.userNotes ? ' · editadas por vos' : '');
  el.innerHTML = (N.map((o, k) => `<div class="note" data-k="${k}"><span class="mut">${(o.d / 1000).toFixed(2)}</span> <b>${o.gap}</b> <input class="ntxt" data-k="${k}" value="${esc(o.txt)}" title="Texto de la nota (Enter para guardar)" style="width:9.5em"> <button class="b sm nup" data-k="${k}" title="Mover 10 m antes">−10</button><button class="b sm ndn" data-k="${k}" title="Mover 10 m después">+10</button><button class="b sm ndel" data-k="${k}" title="Borrar nota">✕</button></div>`).join('') || '<div class="mut">Sin curvas marcadas.</div>')
    + `<div class="row"><button class="b sm" id="noteAdd" title="Agrega una nota al comienzo de lo que tengas elegido (o al principio del tramo)">＋ Nota</button>${S.userNotes ? '<button class="b sm" id="noteAuto" title="Descarta tus cambios y vuelve a las notas calculadas del trazado">↺ Volver a las automáticas</button>' : ''}</div>`
    + '<div class="mut">Las notas automáticas son una propuesta: revisalas manejando. Cambiá el texto, movelas ±10 m o borralas.</div>';
  const edit = fn => { const L = N.map(o => Object.assign({}, o)); fn(L); notesSaveUser(L); };
  el.querySelectorAll('.ntxt').forEach(inp => { inp.onclick = ev => ev.stopPropagation(); inp.onchange = () => edit(L => { L[+inp.dataset.k].txt = inp.value.trim() || L[+inp.dataset.k].txt; }); });
  el.querySelectorAll('.nup,.ndn').forEach(b => b.onclick = ev => { ev.stopPropagation(); edit(L => { const o = L[+b.dataset.k]; o.d = Math.max(0, Math.min(R.res.total, o.d + (b.classList.contains('nup') ? -10 : 10))); }); });
  el.querySelectorAll('.ndel').forEach(b => b.onclick = ev => { ev.stopPropagation(); edit(L => { L.splice(+b.dataset.k, 1); }); });
  if ($('#noteAdd')) $('#noteAdd').onclick = () => edit(L => { L.push({ d: S.sel ? S.sel.d0 : 0, txt: 'nota', kind: 'usuario' }); });
  if ($('#noteAuto')) $('#noteAuto').onclick = () => { S.userNotes = null; R.info.notes = paceNotes(R.res, R.info.grip); renderNotes(); };
  el.querySelectorAll('.note').forEach(div => div.onclick = () => {
    const o = N[+div.dataset.k]; S.sel = { d0: Math.max(0, o.d - 20), d1: Math.min(R.res.total, (o.i1 != null ? R.res.dist[o.i1] : o.d) + 20) };
    selInfo(); drawSel(); drawProfile();
  });
}
function notesText(R) {
  return `NOTAS DE RUTA (generadas automáticamente) — ${R.o.name}\nFormato: distancia desde la nota anterior · lado · grado (horquilla, 1 = más lenta … 6 = más rápida, leve) · modificadores\nRadios: horquilla <12 m, 1 <25, 2 <40, 3 <60, 4 <90, 5 <140, 6 <220 m\n\n` +
    (R.info.notes || []).map(o => `${(o.d / 1000).toFixed(2).padStart(6)} km   ${o.gap.padStart(4)}  ${o.txt}`).join('\n') + '\n';
}

// <proyecto_valida> SEG-02/SEG-03: validación PURA del proyecto (sin DOM ni globales de la app).
// Se valida TODO antes de tocar la interfaz. Errores = el proyecto no se abre (nada cambia).
// Cambios del editor o objetos con datos raros = se descartan con aviso, el resto carga igual.
// Los rangos son cotas de cordura (órdenes de magnitud), no valores físicos del generador.
const PROYECTO_SCHEMA = 2; // 1 = proyectos sin campo "schema" (v:1); 2 = agrega schema + meta (versión, commit, id de generación)
const ProyectoValida = (function () {
  const KINDS = ['ruts', 'raise', 'profile', 'rasante', 'smooth', 'flat', 'grade', 'bump', 'jump', 'cattle', 'shape', 'pothole', 'width', 'bank', 'gbank', 'surface', 'floor', 'section', 'segc', 'barr', 'piso', 'estr', 'seg', 'lock'];
  const KSET = new Set(KINDS);
  const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
  const POS = [-1e4, 1e7], ALT = [-1e4, 1e4], LARGO = [0, 1e5], GEN = [-1e6, 1e6];
  const RANGO = { d: POS, d0: POS, d1: POS, h: ALT, h1: ALT, dh: ALT, deg: [-90, 90], pct: [-1000, 1000], w: [0, 1000], dx: [-1e5, 1e5], dy: [-1e5, 1e5],
    len: LARGO, land: LARGO, r: LARGO, f0: LARGO, f1: LARGO, f: LARGO, ramp: LARGO, lenIn: LARGO, lenOut: LARGO, top: LARGO, wl: LARGO, off: LARGO, prof: LARGO, n: LARGO };
  const NUM_EDIT = new Set([...Object.keys(RANGO), 'D', 'rw', 'sep', 'irr', 'k', 'int', 'dens', 'alt', 'ditch', 'berm', 'talud', 'wf', 'pied', 'pIn', 'pOut', 'round', 'lv', 'vc', 'blend', 'alto', 'eros', 'suav', '_fa', '_fz', '_pct']);
  const STR_EDIT = new Set(['kind', 'key', 'type', 'side', 'tipo', 'ref', 'forma', 'morro', 'road', 'cuneta', 'pasto', 'migrado', 'interp']);
  // campos sin los que el texto o la geometría del cambio no se pueden armar
  const PUNTUAL = ['bump', 'pothole', 'jump', 'cattle', 'rasante', 'shape', 'lock', 'gbank'];
  const REQ = { raise: ['h'], bump: ['h'], pothole: ['h'], jump: ['h', 'len'], width: ['w'], shape: ['dx', 'dy'], rasante: ['h'], lock: ['h'] };
  const NUM_OBJ = new Set(['rot', 'h', 's', 'prof', 'len', 'w', 'diam', 'n', 'r', 'depth', 'top', 'lift', 'sd', 'imp', 'esc', 'dens']);
  const MODOS = new Set(['route', 'area']);
  const LIM_STR = 100000, LIM_PROF = 64, LIM_NODOS = 5e6;
  const esObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const fin = x => typeof x === 'number' && Number.isFinite(x);
  const latlon = p => Array.isArray(p) && p.length >= 2 && fin(p[0]) && fin(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  // recorre cualquier valor: números finitos, sin claves peligrosas, profundidad y tamaño acotados
  function revisarProfundo(v, ruta, errores) {
    const pila = [[v, ruta, 0]]; let nodos = 0;
    while (pila.length) { const [x, r, p] = pila.pop();
      if (++nodos > LIM_NODOS) { errores.push(`${ruta}: demasiados datos`); return; }
      if (typeof x === 'number') { if (!Number.isFinite(x)) errores.push(`${r}: número inválido (${x})`); continue; }
      if (typeof x === 'string') { if (x.length > LIM_STR) errores.push(`${r}: texto demasiado largo`); continue; }
      if (x === null || typeof x === 'boolean' || x === undefined) continue;
      if (typeof x !== 'object') { errores.push(`${r}: tipo no admitido (${typeof x})`); continue; }
      if (p >= LIM_PROF) { errores.push(`${r}: anidamiento demasiado profundo`); continue; }
      for (const k of Object.keys(x)) { if (PROHIBIDAS.has(k)) { errores.push(`${r}: clave no permitida "${k}"`); continue; } pila.push([x[k], Array.isArray(x) ? `${r}[${k}]` : `${r}.${k}`, p + 1]); }
      if (errores.length > 50) return; }
  }
  // un cambio del editor: devuelve el motivo si hay que descartarlo, o null si está bien
  function motivoEdit(e, surfaces) {
    if (!esObj(e)) return 'no es un objeto';
    if (typeof e.kind !== 'string' || !KSET.has(e.kind)) return `tipo desconocido "${String(e.kind).slice(0, 40)}"`;
    for (const k of Object.keys(e)) { const v = e[k];
      if (PROHIBIDAS.has(k)) return `clave no permitida "${k}"`;
      if (v === null || v === undefined || typeof v === 'boolean') continue;
      if (NUM_EDIT.has(k)) { if (!fin(v)) return `${k} no es un número válido`; const R = RANGO[k] || GEN; if (v < R[0] || v > R[1]) return `${k} fuera de rango (${v})`; continue; }
      if (STR_EDIT.has(k)) { if (typeof v !== 'string' || v.length > 64) return `${k} no es un texto válido`; continue; }
      if (k === 'pts') { if (!Array.isArray(v) || v.length > 20000) return 'pts no es una lista válida';
        for (const p of v) { if (!esObj(p) || !fin(p.d) || !fin(p.h) || p.d < POS[0] || p.d > POS[1] || Math.abs(p.h) > ALT[1]) return 'punto de control inválido';
          for (const q of Object.values(p)) if (typeof q === 'number' ? !Number.isFinite(q) : (q !== null && typeof q === 'object')) return 'punto de control inválido'; }
        continue; }
      if (typeof v === 'number') { if (!fin(v)) return `${k} no es un número válido`; continue; }
      if (typeof v === 'string') { if (v.length > 500) return `${k} demasiado largo`; continue; }
      const er = []; revisarProfundo(v, k, er); if (er.length) return er[0];
    }
    if (PUNTUAL.includes(e.kind)) { if (!fin(e.d)) return 'falta la posición (d)'; }
    else if (e.kind === 'profile') { if (!Array.isArray(e.pts) || e.pts.length < 2) return 'perfil sin puntos'; }
    else if (!(fin(e.d0) && fin(e.d1)) && !(e.kind === 'bank' && fin(e.d))) return 'falta el tramo (d0/d1)';
    for (const k of REQ[e.kind] || []) if (!fin(e[k])) return `falta ${k}`;
    if (e.kind === 'surface' && (typeof e.key !== 'string' || (surfaces && !surfaces.includes(e.key)))) return `superficie desconocida "${String(e.key).slice(0, 40)}"`;
    return null;
  }
  function motivoObjeto(o) {
    if (!esObj(o)) return 'no es un objeto';
    if (typeof o.k !== 'string' || !o.k || o.k.length > 32) return 'tipo de objeto inválido';
    if (o.ll != null && !latlon(o.ll)) return 'posición inválida';
    if (o.txt != null && (typeof o.txt !== 'string' || o.txt.length > 200)) return 'texto inválido';
    if (o.t != null && (typeof o.t !== 'string' || o.t.length > 64)) return 'subtipo inválido';
    for (const k of Object.keys(o)) { const v = o[k];
      if (PROHIBIDAS.has(k)) return `clave no permitida "${k}"`;
      if (NUM_OBJ.has(k) && v != null && !fin(v)) return `${k} no es un número válido`;
      if (typeof v === 'number' && !Number.isFinite(v)) return `${k} no es un número válido`;
      if (typeof v === 'string' && v.length > 500) return `${k} demasiado largo`; }
    const er = []; revisarProfundo(o, 'objeto', er); return er.length ? er[0] : null;
  }
  // migración de esquema: no cambia el comportamiento de proyectos viejos (solo marca el esquema)
  function migrar(st) { const out = Object.assign({}, st), notas = [];
    const s = st.schema == null ? 1 : st.schema;
    if (s < PROYECTO_SCHEMA) { notas.push(`esquema ${s} → ${PROYECTO_SCHEMA}`); }
    out.schema = Math.max(s, 1); return { proyecto: out, notas }; }
  // valida; opts.surfaces = claves de superficie conocidas (opcional)
  function validar(st, opts) {
    const o = opts || {}, errores = [], avisos = [];
    if (!esObj(st)) return { ok: false, errores: ['El archivo no contiene un proyecto (se esperaba un objeto JSON).'], avisos, proyecto: null };
    if (st.app !== 'generador-de-pistas') return { ok: false, errores: ['No es un proyecto del generador.'], avisos, proyecto: null };
    if (st.schema != null && !(Number.isInteger(st.schema) && st.schema >= 1)) errores.push('schema: tiene que ser un entero ≥ 1');
    if (st.v != null && !fin(st.v)) errores.push('v: número inválido');
    if (st.mode != null && !MODOS.has(st.mode)) errores.push(`mode: modo desconocido "${String(st.mode).slice(0, 40)}"`);
    if (st.saved != null && (typeof st.saved !== 'string' || isNaN(Date.parse(st.saved)))) errores.push('saved: fecha inválida');
    if (st.meta != null && !esObj(st.meta)) errores.push('meta: tiene que ser un objeto');
    if (st.inputs != null) { if (!esObj(st.inputs)) errores.push('inputs: tiene que ser un objeto');
      else for (const [k, v] of Object.entries(st.inputs)) { if (!/^[A-Za-z][\w-]{0,99}$/.test(k)) { errores.push(`inputs: control con nombre inválido "${k.slice(0, 40)}"`); continue; }
        if (!(typeof v === 'boolean' || fin(v) || (typeof v === 'string' && v.length <= 10000))) errores.push(`inputs.${k}: valor inválido`); } }
    if (st.origenes != null) { if (!esObj(st.origenes)) errores.push('origenes: tiene que ser un objeto');
      else for (const [k, v] of Object.entries(st.origenes)) if (typeof v !== 'string' || v.length > 32) errores.push(`origenes.${k}: valor inválido`); }
    if (st.exportMaterial != null && typeof st.exportMaterial !== 'string') errores.push('exportMaterial: tiene que ser texto');
    for (const k of ['renderOverrides', 'entorno', 'texOpt', 'rodadas', 'recon']) if (st[k] != null && !esObj(st[k])) errores.push(`${k}: tiene que ser un objeto`);
    if (st.pick != null) { if (!esObj(st.pick)) errores.push('pick: tiene que ser un objeto');
      else { if (st.pick.path != null && (!Array.isArray(st.pick.path) || st.pick.path.some(x => typeof x !== 'string' || x.length > 200))) errores.push('pick.path: lista inválida');
        if (st.pick.steps != null && (!Array.isArray(st.pick.steps) || st.pick.steps.some(x => !Number.isInteger(x) || x < 0))) errores.push('pick.steps: lista inválida');
        if (st.pick.virtual != null && (!Array.isArray(st.pick.virtual) || st.pick.virtual.some(x => !esObj(x)))) errores.push('pick.virtual: lista inválida'); } }
    if (st.wps != null && (!Array.isArray(st.wps) || !st.wps.every(latlon))) errores.push('wps: puntos de paso inválidos');
    if (st.gps != null && (!Array.isArray(st.gps) || !st.gps.every(p => latlon(p) && (p[2] == null || fin(p[2]))))) errores.push('gps: traza inválida');
    if (st.gpsRef != null && (!esObj(st.gpsRef) || !Array.isArray(st.gpsRef.pts) || !st.gpsRef.pts.every(latlon) || (st.gpsRef.name != null && typeof st.gpsRef.name !== 'string'))) errores.push('gpsRef: traza de referencia inválida');
    if (st.rect != null && (!Array.isArray(st.rect) || st.rect.length !== 4 || !latlon([st.rect[0], st.rect[1]]) || !latlon([st.rect[2], st.rect[3]]))) errores.push('rect: área inválida');
    if (st.spawn != null && !latlon(st.spawn)) errores.push('spawn: salida inválida');
    if (st.view != null && (!Array.isArray(st.view) || st.view.length < 3 || !latlon(st.view) || !fin(st.view[2]) || st.view[2] < 0 || st.view[2] > 30)) errores.push('view: vista del mapa inválida');
    if (st.side != null && (!Array.isArray(st.side) || !st.side.every(s => esObj(s) && Array.isArray(s.pts) && s.pts.every(latlon)))) errores.push('side: caminos laterales inválidos');
    if (st.edits != null && !Array.isArray(st.edits)) errores.push('edits: tiene que ser una lista');
    if (st.placed != null && !Array.isArray(st.placed)) errores.push('placed: tiene que ser una lista');
    if (st.notasUsuario != null && !Array.isArray(st.notasUsuario)) errores.push('notasUsuario: tiene que ser una lista');
    // todo lo demás: números finitos, sin claves peligrosas (los cambios/objetos/notas se revisan uno por uno abajo)
    for (const k of Object.keys(st)) { if (PROHIBIDAS.has(k)) { errores.push(`clave no permitida "${k}"`); continue; }
      if (k !== 'edits' && k !== 'placed' && k !== 'notasUsuario') revisarProfundo(st[k], k, errores); }
    if (errores.length) return { ok: false, errores, avisos, proyecto: null };
    const { proyecto, notas } = migrar(st);
    const surfaces = Array.isArray(o.surfaces) ? o.surfaces : null;
    const descartar = (lista, motivo, nombre) => { const ok = []; (lista || []).forEach((x, i) => { const m = motivo(x); if (m) avisos.push(`${nombre} ${i + 1} descartado: ${m}.`); else ok.push(x); }); return ok; };
    if (Array.isArray(st.edits)) proyecto.edits = descartar(st.edits, e => motivoEdit(e, surfaces), 'Cambio');
    if (Array.isArray(st.placed)) proyecto.placed = descartar(st.placed, motivoObjeto, 'Objeto');
    if (Array.isArray(st.notasUsuario)) proyecto.notasUsuario = descartar(st.notasUsuario, n => !esObj(n) ? 'no es un objeto' : !fin(n.d) ? 'posición inválida'
      : (n.txt != null && (typeof n.txt !== 'string' || n.txt.length > 200)) ? 'texto inválido' : (n.kind != null && typeof n.kind !== 'string') ? 'tipo inválido'
      : (n.len != null && !fin(n.len)) ? 'largo inválido' : (n.aviso != null && typeof n.aviso === 'object') ? 'aviso inválido' : null, 'Nota');
    return { ok: true, errores, avisos, migracion: notas, proyecto };
  }
  // SEG-03: metadatos que se guardan con el proyecto
  function metadatos(build, idGeneracion) { const b = build || {};
    return { appVersion: b.version || null, commit: b.commit || b.base || null, buildId: b.id || null, idGeneracion: idGeneracion || null }; }
  // aviso (no bloqueante) si el proyecto viene de otra versión de la app o de otro esquema; null si coincide
  function avisoVersion(st, build) { const b = build || {}, m = st && esObj(st.meta) ? st.meta : null, s = st && st.schema != null ? st.schema : 1, out = [];
    if (s > PROYECTO_SCHEMA) out.push(`el proyecto usa un formato más nuevo (esquema ${s}; esta app entiende hasta el ${PROYECTO_SCHEMA}): puede haber datos que no se lean`);
    if (!m || !m.appVersion) out.push(s < PROYECTO_SCHEMA ? 'el proyecto se guardó con una versión anterior de la app (sin datos de versión); se abre igual, sin cambios en la pista' : 'el proyecto no trae la versión de la app con la que se guardó');
    else if (s < PROYECTO_SCHEMA) out.push(`el proyecto usa un formato anterior (esquema ${s}); se abre igual, sin cambios en la pista`);
    else if (b.version && m.appVersion !== b.version) out.push(`se guardó con la versión ${m.appVersion}${m.commit ? ' (commit ' + String(m.commit).slice(0, 7) + ')' : ''} y esta es la ${b.version}`);
    return out.length ? 'Ojo: ' + out.join('; ') + '.' : null; }
  return { KINDS, validar, motivoEdit, motivoObjeto, migrar, metadatos, avisoVersion, SCHEMA: PROYECTO_SCHEMA };
})();
// </proyecto_valida>
// ---------- Proyectos: guardar, abrir y recuperar automáticamente ----------
// UX-004: las credenciales nunca viajan en el proyecto (el token de Mapillary queda solo en localStorage)
function SECRET_INPUT(id, el) { return id === 'mlyToken' || (el && el.type === 'password'); }
// SEG-03: id de la generación actual (uno nuevo por cada "Generar pista"; se repite en los guardados de esa misma generación)
function idGeneracionActual() {
  if (!S.result) return null;
  if (S._idGenDe !== S.result.genId || !S._idGen) { S._idGenDe = S.result.genId; S._idGen = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID()
    : (typeof crypto !== 'undefined' && crypto.getRandomValues) ? Array.from(crypto.getRandomValues(new Uint32Array(4)), x => x.toString(16).padStart(8, '0')).join('-')
    : Date.now().toString(36) + '-' + (S.result.genId >>> 0).toString(36); } // sin azar del motor JS (ver texture_determinism)
  return S._idGen;
}
function projectState() {
  const inputs = {};
  // FASE3: también los textarea (los puntos de sector rg_* no se guardaban en el proyecto); #diagTexto es el diagnóstico, no un ajuste
  document.querySelectorAll('aside input[id], aside select[id], aside textarea[id]').forEach(el => { if (el.id === 'diagTexto' || el.type === 'file' || el.type === 'password' || el.id === 'mlyToken') return; inputs[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
  const b = S.rectBounds;
  return {
    v: 1, app: 'generador-de-pistas', schema: PROYECTO_SCHEMA, meta: ProyectoValida.metadatos(typeof BUILD !== 'undefined' ? BUILD : null, idGeneracionActual()), saved: new Date().toISOString(), mode: S.mode, inputs, ...(S.texOpt ? { texOpt: S.texOpt } : {}), ...(S.rodadas ? { rodadas: S.rodadas } : {}), origenes: origenes(), // UX-003: campo opcional; proyectos viejos sin él = nada marcado como manual
    exportMaterial: EXPORT_MATERIAL_MODE,
    ediciones: 2, // Fase 3 (GEO-06): ediciones puntuales en la malla fina; las viejas viajan con muestreo: 'estaciones'
    ...(S.patronesV2 !== false ? { patrones: 2 } : {}), // 13/12 PROC-02/04: accesos y cunetas con la semilla del proyecto y el terreno (proyectos viejos sin el campo: como antes)
    renderOverrides: (typeof RenderProfiles !== 'undefined' ? RenderProfiles.serializeOverrides() : {}),
    entorno: (typeof ENTORNO_UI !== 'undefined' && ENTORNO_UI.valores) ? ENTORNO_UI.valores() : null, // tarea D
    pick: { path: G.path, steps: G.steps, virtual: G.virtual },
    wps: S.wps.map(p => [p.lat, p.lng]), edits: editsParaGuardar(ED.session ? JSON.parse(ED.session.base).e : S.edits), // lo pendiente (sin OK) no se guarda; GEO-07: sin campos internos
    gps: S.gpsTrack ? S.gpsTrack.map(p => [+p[0].toFixed(7), +p[1].toFixed(7), +(+p[2] || 0).toFixed(1)]) : null,
    gpsRef: S.gpsRefTrack ? { name: S.gpsRef ? S.gpsRef.name : '', pts: S.gpsRefTrack.map(p => [+p[0].toFixed(7), +p[1].toFixed(7), +(+p[2] || 0).toFixed(1)]) } : null,
    rect: b ? [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()] : null,
    spawn: S.spawn ? [S.spawn.lat, S.spawn.lng] : null,
    side: S.side, notasUsuario: S.userNotes || null, placed: ED.session ? JSON.parse(ED.session.base).p || [] : S.placed,
    recon: S.recon ? Recon.normalizeProjectWithEvidence(S.recon) : null,
    view: map.getCenter ? [map.getCenter().lat, map.getCenter().lng, map.getZoom()] : null,
  };
}
// FASE3 (UX): loadProject() escribe el valor de cada control pero no dispara sus eventos. Los controles cuyo efecto vive en un
// estado propio quedaban mostrando el valor del proyecto mientras la generación usaba el anterior (en silencio):
//   packOn → PACK.on · rgSect/rgTrans/rgStones/rgTracks → RGLIB.cfg · rpDestino → perfil activo de RenderProfiles.
// Además los números al lado de cada deslizador (.rngv, cordon_piedras_val) quedaban con el valor viejo.
function sincronizarControlesCargados(IN) { if (typeof document === 'undefined') return;
  const disp = (id, tipo) => { const el = document.getElementById(id); if (el) el.dispatchEvent(new Event(tipo)); };
  if ('packOn' in IN) disp('packOn', 'change');
  if (['rgSect', 'rgTrans', 'rgStones', 'rgTracks'].some(id => id in IN)) disp('rgSect', 'change'); // un solo upd() lee los cuatro
  if ('rpDestino' in IN) disp('rpDestino', 'change'); // RenderProfiles escucha en captura: setActive + refresco del panel
  // números visibles de los deslizadores (los del panel de luz los redibuja RenderProfiles; no se les manda «input» para no crear ajustes)
  document.querySelectorAll('aside input[type=range]').forEach(r => { if (!(r.id in IN) || r.closest('#renderProfilesPanel')) return; r.dispatchEvent(new Event('input')); }); }
// ERR-E2E-04 (13/12): ENTORNO_UI.restaurar vuelve a escribir los env* desde st.entorno (números): «1.10» quedaba «1.1» y el proyecto
// recién abierto ya no era igual al archivo (el autoguardado lo veía como cambio). Si el control quedó con el MISMO número que el
// proyecto pero escrito distinto, se vuelve al texto guardado. Un valor realmente distinto no se toca.
function conservarTextoNumerico(IN, byId) {
  for (const [id, v] of Object.entries(IN || {})) { if (typeof v !== 'string' || v.trim() === '') continue; const el = byId(id);
    if (!el || el.type === 'checkbox' || el.type === 'radio' || el.value === v) continue;
    if (String(el.value).trim() !== '' && isFinite(+el.value) && isFinite(+v) && +el.value === +v) el.value = v; }
}
async function loadProject(st) {
  // Tarea J (24/11/2026): cede el hilo una vez para que el bundle termine de
  // evaluarse (las declaraciones let/const de app.js/core.js/objetos.js/editor3d.js
  // quedan inicializadas antes de tocarlas; sin esto loadProject llamado temprano
  // por el pipeline CDP cae en TDZ: EXPORT_MATERIAL_MODE, ED, OB, S, UI_ASSETS).
  await new Promise(r => setTimeout(r, 0));
  // SEG-02: se valida TODO antes de tocar la interfaz; si algo está mal no se cambia nada.
  const val = ProyectoValida.validar(st, { surfaces: typeof SURF !== 'undefined' ? Object.keys(SURF) : null });
  if (!val.ok) throw new Error('el proyecto tiene datos inválidos y no se cargó nada. ' + val.errores.slice(0, 5).join(' · ') + (val.errores.length > 5 ? ` (y ${val.errores.length - 5} más)` : ''));
  const stOrig = st; st = val.proyecto;
  if (typeof setExportMaterialMode === 'function') try { setExportMaterialMode(st.exportMaterial); } catch (e) { }
  if (typeof RenderProfiles !== 'undefined') RenderProfiles.setOverrides(st.renderOverrides || {});
  for (const [id, v] of Object.entries(st.inputs || {})) { const el = document.getElementById(id); if (!el) continue; if (SECRET_INPUT(id, el)) continue; delete el.dataset.manual; const og = st.origenes && st.origenes[id]; if (og) el.dataset.origen = og; if (og === 'usuario') el.dataset.manual = '1'; if (el.type === 'checkbox') el.checked = v; else el.value = v; }
  if (st.entorno && typeof ENTORNO_UI !== 'undefined') ENTORNO_UI.restaurar(st); // tarea D: panel de entorno
  conservarTextoNumerico(st.inputs || {}, id => document.getElementById(id)); // ERR-E2E-04: «1.10» no pasa a «1.1»
  sincronizarControlesCargados(st.inputs || {}); // FASE3: estado interno y números visibles de lo que se acaba de cargar
  // Tarea J (24/11/2026): si el proyecto trae una densidad explícita (inputs o entorno),
  // se respeta como elección manual: PRESETS.apply() pone density='0' cuando el preset
  // tiene arboles===0 (p. ej. ripio_rio_grande es estepa), lo que borraba la densidad
  // elegida y dejaba el tramo sin árboles (run_20261124_194418: o.veg=true pero
  // density=0 → 0 árboles → 0 instancias de la Biblioteca → KN5 sin BIB_*).
  const dd = document.getElementById('density');
  if (dd && ((st.inputs && st.inputs.density != null) || (st.entorno && st.entorno.densidad != null))) {
    dd.dataset.manual = '1';
    if (typeof window !== 'undefined') window.__densityManual = true;
  }
  if (typeof S !== 'undefined' && S) { S.recon = st.recon ? Recon.normalizeProjectWithEvidence(st.recon) : Recon.blankProject({ name: ($('#tname') && $('#tname').value) || 'Proyecto de reconstruccion' }); }
  resetReconAssist();
  renderReconPanel();
  $('#snowOpts').style.display = $('#snow').checked ? '' : 'none';
  try { $('#season').onchange(); $('#grassType').onchange(); await $('#gravelStyle').onchange(); } catch (e) { }
  setMode(st.mode || 'route');
  if (typeof S !== 'undefined' && S) { S.edits = editsParaGuardar(migrarEdits(st.edits || [], st.ediciones)); S.texOpt = st.texOpt || null; S.rodadas = st.rodadas || null; { const dv = { rod_on: true, rod_pasadas: '', rod_disp: '1', rod_trocha: '1.5', rod_semilla: '0' }, IN = st.inputs || {}; // proyectos sin estos controles: valores por defecto (no los del proyecto anterior)
    for (const [id, v] of Object.entries(dv)) if (!(id in IN)) { const el = document.getElementById(id); if (el) { if (el.type === 'checkbox') el.checked = v; else el.value = v; } } } /* experimental: sin campo = texturas originales */ S.base = null; S.sel = null; S.gpsTrack = st.gps || null; S.gpsRefTrack = st.gpsRef ? st.gpsRef.pts : null; S.gpsRef = st.gpsRef ? { name: st.gpsRef.name } : null; if (S.gpsRefTrack) setTimeout(() => drawGpsRef && drawGpsRef(), 0); }
  if (typeof ED !== 'undefined' && ED) { ED.active = null; ED.cpSel = null; ED.undo = []; ED.redo = []; ED.session = null; }
  if (typeof S !== 'undefined' && S && S.wps) { S.wps.forEach((p, i) => { try { map.removeLayer(S.markers[i]); } catch (e) { } }); S.wps = []; S.markers = []; }
  G.path = st.pick?.path || []; G.steps = st.pick?.steps || []; G.virtual = st.pick?.virtual || [];
  if (typeof S !== 'undefined' && S) S.patronesV2 = st.patrones === 2; // 13/12 PROC-02/04: un proyecto guardado sin el campo no cambia de aspecto
  if (typeof S !== 'undefined' && S) { S.side = st.side || []; S.placed = st.placed || []; S.userNotes = st.notasUsuario || null; }
  try { drawSide(); } catch (e) { }
  if (typeof OB !== 'undefined' && OB) OB.sel = null;
  if (st.rect) {
    const [s, w, n, e] = st.rect, b = L.latLngBounds([s, w], [n, e]);
    if (S.rect) map.removeLayer(S.rect);
    S.rect = L.rectangle(b, { color: '#ffd200', weight: 2, fillOpacity: 0.06 }).addTo(map); S.rectBounds = b; S.ways = null;
  }
  if (st.spawn) { S.spawn = { lat: st.spawn[0], lng: st.spawn[1] }; if (S.spawnMarker) map.removeLayer(S.spawnMarker); S.spawnMarker = L.marker(S.spawn, { title: 'Salida' }).addTo(map); }
  const mode = traceMode();
  $('#traceMode').onchange();
  if (mode !== 'pick') { for (const p of st.wps || []) addWp({ lat: p[0], lng: p[1] }); }
  else if (G.path.length) {
    const ll = G.path.map(keyLL), b = L.latLngBounds(ll.map(p => [p[0], p[1]]));
    map.fitBounds(b.pad(0.1));
    try {
      await loadTiles(b.pad(0.05), 400);
      G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines);
      buildGraph(); drawNet();
    } catch (e) { log('Las calles no se pudieron recargar (' + e.message + '); el recorrido igual se conserva.', 'err'); }
    drawTrace();
  }
  if (st.view && !(mode === 'pick' && G.path.length)) map.setView([st.view[0], st.view[1]], st.view[2]);
  renderEdits && $('#editCount') && renderEdits();
  if (!st.recon) Recon.syncRouteFromLegacy(S.recon, { routeGeom: S.routeGeom, gps: S.gpsTrack, path: G.path, wps: S.wps },
    { kind: 'legacy-project', label: 'Proyecto anterior del generador', provenance: S.gpsTrack ? Recon.PROVENANCE.MEASURED : Recon.PROVENANCE.OBSERVED, retrievedAt: st.saved || new Date().toISOString() });
  renderReconPanel();
  for (const a of val.avisos.slice(0, 20)) log(a, 'warn');
  if (val.avisos.length > 20) log(`… y ${val.avisos.length - 20} aviso(s) más.`, 'warn');
  { const av = ProyectoValida.avisoVersion(stOrig, typeof BUILD !== 'undefined' ? BUILD : null); if (av) log(av, 'warn'); } // SEG-03: aviso no bloqueante
  log(`Proyecto cargado${st.saved ? ' (guardado ' + new Date(st.saved).toLocaleString() + ')' : ''}. Apretá "Generar pista" para reconstruirlo.`, 'ok');
}

// ---------- Reconstrucción de tramos reales: procedencia, elevación y fotos ----------
function escHtml(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function reconSourceLabel(p) {
  const s = p && p.route.source;
  if (!s) return 'sin fuente declarada';
  return (s.label || s.kind || 'fuente') + (s.filename ? ' (' + s.filename + ')' : '');
}
function renderReconPanel() {
  if (!$('#reconStatus') || !S.recon) return;
  const p = S.recon, nameEl = $('#reconName');
  if (document.activeElement !== nameEl) nameEl.value = p.name;
  const issues = Recon.validateProject(p);
  const anchor = p.stage.anchor ? `${p.stage.anchor.lat.toFixed(6)}, ${p.stage.anchor.lon.toFixed(6)} (${escHtml(p.stage.anchor.source && p.stage.anchor.source.label)})` : 'sin ancla verificada';
  $('#reconStatus').innerHTML = `<b>${escHtml(p.name)}</b><br>Recorrido: ${p.route.points.length ? p.route.points.length.toLocaleString('es-AR') + ' puntos · ' + (p.route.lengthMeters / 1000).toFixed(2) + ' km' : 'sin definir'} · fuente: ${escHtml(reconSourceLabel(p))}<br>Ancla: ${anchor}<br>Validación: ${issues.length ? '<span style="color:#f59e0b">' + issues.length + ' punto(s) a resolver</span>' : '<span style="color:#4ade80">sin bloqueos</span>'}`;
  const elev = p.elevation;
  const photos = p.photos;
  $('#reconEvidence').innerHTML = `<div>Alturas con procedencia: <b>${elev.samples.length}</b>${elev.provider ? ' · ' + escHtml(elev.dataset || elev.provider) + (elev.resolutionMeters ? ' · ' + elev.resolutionMeters + ' m/píxel' : '') : ''}</div>`
    + `<div>Fotos georreferenciadas: <b>${photos.length}</b>${photos.length ? ' · ' + escHtml([...new Set(photos.map(f => f.provider))].join(', ')) : ''}</div>`
    + `<div class="mut" style="font-size:11.5px">Las fotos no se usan como textura exportable sin revisión: solo evidencia visual.</div>`;
  const rasters = elev.rasters || [];
  if (rasters.length) $('#reconEvidence').innerHTML += `<div class="mut" style="font-size:11.5px">GeoTIFF local: ${rasters.map(r => escHtml(Recon.rasterSummary(r))).join('<br>')}</div>`;
  if (typeof renderReconExtras === 'function') renderReconExtras();
}

function reconMaybeReplace(what) {
  const p = S.recon;
  if (!p || (!p.photos.length && !p.elevation.samples.length && !p.changes.length)) return true;
  return confirm(what + ' va a reemplazar la evidencia de este proyecto (elevación, fotos y cambios). ¿Continuar?');
}

$('#reconName').onchange = () => { if (S.recon) { S.recon.name = $('#reconName').value.trim() || 'Proyecto de reconstrucción'; S.recon.updatedAt = new Date().toISOString(); renderReconPanel(); } };
$('#reconNew').onclick = () => {
  if (!reconMaybeReplace('El proyecto nuevo')) return;
  S.recon = Recon.blankProject({ name: $('#reconName').value.trim() || 'Proyecto de reconstrucción' });
  resetReconAssist();
  Recon.syncRouteFromLegacy(S.recon, { routeGeom: S.routeGeom, gps: S.gpsTrack, path: G.path, wps: S.wps });
  renderReconPanel();
  log('Proyecto de reconstrucción creado. El tramo actual se conservó; las fuentes se declararán al importarlo o dibujarlo.', 'ok');
};
$('#reconPilot').onclick = () => {
  if (!reconMaybeReplace('El piloto Aguas Blancas')) return;
  S.recon = Recon.aguasBlancasSeed();
  resetReconAssist();
  const a = S.recon.stage.anchor;
  $('#stA').value = a.lat + ', ' + a.lon;
  map.setView([a.lat, a.lon], 16);
  renderReconPanel();
  log('Piloto cargado: ancla real de OpenStreetMap en RP-27. El recorrido NO se inventó: importá GPX/KML o marcalo en el mapa.', 'ok');
};
$('#reconElev').onclick = async () => {
  const btn = $('#reconElev');
  if (!S.recon || S.recon.route.points.length < 2) { log('Primero definí el recorrido en el paso 1.', 'err'); return; }
  btn.disabled = true;
  try {
    log('Descargando alturas reales del recorrido (Open-Meteo / Copernicus GLO-90, 90 m)…');
    const r = await Recon.sampleElevations(S.recon.route.points);
    Recon.setElevationSamples(S.recon, r.samples, r.meta);
    renderReconPanel();
    log(`Elevación: ${r.samples.length} muestras con fuente y resolución declaradas. No representan cunetas ni baches.`, 'ok');
  } catch (e) { log('No se pudo descargar la elevación: ' + e.message, 'err'); }
  btn.disabled = false;
};
$('#reconPhotos').onclick = async () => {
  const btn = $('#reconPhotos');
  if (!S.recon || S.recon.route.points.length < 2) { log('Primero definí el recorrido en el paso 1.', 'err'); return; }
  btn.disabled = true;
  try {
    log('Buscando fotos georreferenciadas reales (Commons y Panoramax)…');
    const r = await Recon.searchAlongRoute(S.recon.route.points, { maxSamples: 6, radiusMeters: 1000, limit: 10 });
    r.photos.forEach(f => { try { Recon.addPhoto(S.recon, Object.assign({}, f, { integrity: { sha256: null, status: 'remote-unhashed', sourceUrl: f.url || null } })); } catch (e) { } });
    renderReconPanel();
    log(`Fotos encontradas: ${r.photos.length}${r.errors.length ? ' · avisos: ' + r.errors.join(' | ') : ''}. Revisalas antes de usarlas como referencia visual.`, r.photos.length ? 'ok' : '');
  } catch (e) { log('No se pudo buscar fotos: ' + e.message, 'err'); }
  btn.disabled = false;
};
$('#reconValidate').onclick = () => {
  if (!S.recon) return;
  const issues = Recon.validateProject(S.recon);
  S.recon.validation = { state: issues.length ? 'issues' : 'ok', checkedAt: new Date().toISOString(), issues };
  renderReconPanel();
  log(issues.length ? 'Validación: ' + issues.join(' · ') : 'Validación: el proyecto tiene recorrido, elevación y ancla declarados.', issues.length ? 'warn' : 'ok');
};

// ---------- Etapa 2: GeoTIFF local, evidencia revisada, servicios y correcciones ----------
const RECON_SURF_BY_MATERIAL = Object.freeze({
  tierra: 'CLAY', cuneta: 'DBOT', ripio: 'GRAVEL', grava: 'LOOSE', barro: 'MUD',
  pasto: 'GRASS', rocas: 'STONYL', banquina: 'BANQ', talud: 'CORDON',
});
function reconEvidenceSafe() { return S.recon && Recon.ensureEvidence(S.recon); }
function reconCenter() {
  const p = S.recon;
  if (!p) return null;
  if (p.route && p.route.points.length) return p.route.points[0];
  if (p.stage && p.stage.anchor) return p.stage.anchor;
  return null;
}
function reconOptions(list, selected, emptyLabel) {
  const opts = ['<option value="">' + escHtml(emptyLabel) + '</option>'].concat(list.map(x =>
    `<option value="${escHtml(x.id)}"${x.id === selected ? ' selected' : ''}>${escHtml(x.label)}</option>`));
  return opts.join('');
}
function renderReconExtras() {
  const p = S.recon; if (!p) return;
  const e = reconEvidenceSafe();
  renderReconReviews(p, e);
  const sum = Recon.summaryEvidence(p);
  const sEl = $('#reconEvidenceSummary');
  if (sEl) sEl.innerHTML = `Fotos: ${sum.photos} · revisiones: ${sum.reviews.approved} aprobadas / ${sum.reviews.rejected} rechazadas<br>`
    + `Materiales: ${sum.materials.total} (${sum.materials.byProvenance.observed} observados, ${sum.materials.byProvenance.estimated} estimados, ${sum.materials.byProvenance.procedural} procedurales)<br>`
    + `Vegetación: ${sum.vegetation.total} zonas · ${sum.vegetation.byType.identified} identificadas / ${sum.vegetation.byType.estimated} estimadas / ${sum.vegetation.byType.procedural} procedurales<br>`
    + `<span class="mut">${escHtml(sum.note)}</span>${sum.issues.length ? '<br><span style="color:#f59e0b">' + escHtml(sum.issues.join(' · ')) + '</span>' : ''}`;
  const rasters = p.elevation.rasters || [];
  const tEl = $('#reconTifInfo');
  if (tEl) tEl.innerHTML = rasters.length
    ? rasters.map(r => escHtml(Recon.rasterSummary(r)) + (r.quality && r.quality.warnings && r.quality.warnings.length
      ? '<br><span style="color:#f59e0b">' + escHtml(r.quality.warnings.join(' · ')) + '</span>' : '')).join('<br>')
    : 'Sin GeoTIFF local.';
  const mly = Recon.statusMapillary({ token: ($('#mlyToken') && $('#mlyToken').value.trim()) || '' });
  const netEl = $('#reconNetInfo');
  if (netEl && !netEl.dataset.sticky) netEl.innerHTML = `Mapillary: <b>${escHtml(mly.status)}</b> · ${escHtml(mly.detail)}`
    + (e.osmQuery ? `<br>Overpass: ${escHtml(e.osmQuery.status)} · ${e.osmQuery.elements} elementos · ${escHtml(e.osmQuery.at)}` : '');
  if ($('#reconMlyLicense')) $('#reconMlyLicense').checked = !!(sum.licensePolicy.mapillaryAllowed);
  renderReconIssues();
}

function renderReconReviews(p, e) {
  const host = $('#reconReviews'); if (!host) return;
  const photos = p.photos || [];
  if (!photos.length) { host.innerHTML = '<div class="mut">Todavía no hay fotos. Usá "Buscar fotos" o el cliente Mapillary.</div>'; return; }
  const reviews = (e.reviews || []).slice().reverse();
  host.innerHTML = photos.map(f => {
    const r = reviews.find(x => String(x.photoId) === String(f.id));
    const mat = r && r.status === 'approved' ? r.materialClass : '';
    const veg = r && r.status === 'approved' ? r.vegetationClass : '';
    const d0 = r && r.sector && r.sector.d0 !== undefined ? r.sector.d0 : '';
    const d1 = r && r.sector && r.sector.d1 !== undefined ? r.sector.d1 : '';
    return `<div style="border:1px solid var(--line);border-radius:7px;padding:6px;margin:6px 0">
      <div style="font-size:12.5px"><b>${escHtml(f.provider || 'foto')}</b> · ${escHtml(f.title || f.id || 'sin título')}</div>
      <div class="mut">${escHtml(f.license || 'sin licencia declarada')}${Number.isFinite(f.distanceMeters) ? ' · ' + Math.round(f.distanceMeters) + ' m' : ''} · ${r ? escHtml(r.status) : 'sin revisar'}</div>
      ${r && r.reason ? '<div class="mut" style="color:#f59e0b">' + escHtml(r.reason) + '</div>' : ''}
      <label class="f">Material <select data-rrep="${escHtml(f.id)}" data-rfield="mat">${reconOptions(Recon.MATERIAL_CLASSES, mat, 'No asignar')}</select></label>
      <label class="f">Vegetación <select data-rrep="${escHtml(f.id)}" data-rfield="veg">${reconOptions(Recon.VEGETATION_CLASSES, veg, 'No asignar')}</select></label>
      <div class="row"><span class="mut">Sector (km)</span><input type="number" step="0.01" min="0" placeholder="desde" data-rrep="${escHtml(f.id)}" data-rfield="d0" value="${escHtml(d0)}" style="width:70px"><input type="number" step="0.01" min="0" placeholder="hasta" data-rrep="${escHtml(f.id)}" data-rfield="d1" value="${escHtml(d1)}" style="width:70px"></div>
      <label class="row"><input type="checkbox" data-rrep="${escHtml(f.id)}" data-rfield="vv"> Confirmo que revisé visualmente esta foto</label>
      <div class="row"><button class="b" data-rrep="${escHtml(f.id)}" data-raction="approve">Aprobar</button><button class="b" data-rrep="${escHtml(f.id)}" data-raction="reject">Rechazar</button></div>
    </div>`;
  }).join('');
  host.querySelectorAll('[data-raction]').forEach(btn => btn.onclick = () => {
    const id = btn.dataset.rrep, q = sel => host.querySelector(`[data-rrep="${CSS.escape(id)}"][data-rfield="${sel}"]`);
    const reviewer = ($('#reconReviewer').value || '').trim();
    if (!reviewer) { log('Poné tu nombre en "Revisado por" antes de revisar fotos.', 'err'); return; }
    const d0 = parseFloat(q('d0').value), d1 = parseFloat(q('d1').value);
    const sector = Number.isFinite(d0) && Number.isFinite(d1) && d1 > d0 ? { d0, d1 } : null;
    if ((Number.isFinite(d0) || Number.isFinite(d1)) && !sector) { log('El sector necesita km desde y hasta válidos (hasta > desde).', 'err'); return; }
    const decision = {
      approved: btn.dataset.raction === 'approve', reviewer,
      materialClass: q('mat').value || undefined,
      vegetationClass: q('veg').value || undefined,
      visualVerified: q('vv').checked,
      sector,
    };
    try {
      const rev = Recon.reviewPhoto(S.recon, id, decision);
      log(`Foto revisada: ${rev.status}${rev.reason ? ' · ' + rev.reason : ''}.`, rev.status === 'approved' ? 'ok' : '');
      renderReconPanel();
    } catch (err) { log('No se pudo guardar la revisión: ' + err.message, 'err'); }
  });
}

if ($('#reconTif')) $('#reconTif').onchange = async ev => {
  if (!S.recon) { log('Creá un proyecto de reconstrucción antes de importar un GeoTIFF.', 'err'); ev.target.value = ''; return; }
  const override = ($('#reconTifCrs').value || '').trim();
  for (const f of ev.target.files) {
    try {
      log(`Leyendo ${f.name} como GeoTIFF local (${(f.size / 1e6).toFixed(1)} MB)…`);
      // Una sola lectura: openGeoTIFF acepta ArrayBuffer y el mismo bytes alimenta al lector legacy.
      const bytes = await f.arrayBuffer();
      const integrity = await Recon.sha256Bytes(bytes, globalThis.crypto && globalThis.crypto.subtle);
      const imported = await Recon.openGeoTIFF(bytes, { filename: f.name, crsOverride: override || undefined });
      if (!S.recon.route.points.length) throw new Error('el proyecto no tiene recorrido: no hay dónde muestrear el raster');
      imported.meta.integrity = integrity;
      const sampled = await Recon.sampleRaster(imported, S.recon.route.points);
      if (!sampled.samples.length) throw new Error('ninguna coordenada del recorrido cae en el raster con datos válidos');
      const attached = Recon.attachRaster(S.recon, imported, sampled.samples, { changeLabel: 'GeoTIFF local: ' + f.name });
      log(`${Recon.rasterSummary(attached.meta)} · ${attached.samples} alturas muestreadas. ${sampled.missing.length} sin dato. Base geográfica del terreno; no deriva cunetas ni baches.`, 'ok');
      if (sampled.quality && sampled.quality.warnings.length) log('Avisos del raster: ' + sampled.quality.warnings.join(' · '), 'warn');
      // El generador existente necesita su lector legacy para alimentar DEM.custom. Si no puede leer este
      // formato, el raster queda documentado en el proyecto pero no se usa como base de la malla 3D.
      try {
        const legacy = await readGeoTIFF(bytes, f.name);
        if (!DEM.custom.some(r => r.name === f.name)) DEM.custom.push(legacy);
        S.base = null; renderElevSources();
        log(`El mismo archivo se registró como base de elevación del generador (${legacy.W}×${legacy.H}).`, 'ok');
      } catch (legacyErr) {
        log(`El lector simple del generador no pudo usar ${f.name} (${legacyErr.message}); los metadatos quedan guardados, pero la malla 3D no cambió.`, 'warn');
      }
    } catch (err) { log(`No se pudo importar ${f.name}: ${err.message}`, 'err'); }
  }
  ev.target.value = ''; renderReconPanel();
};

$('#reconDerive').onclick = () => {
  if (!S.recon) return;
  try {
    const e = reconEvidenceSafe();
    const m = Recon.deriveMaterials(S.recon);
    const v = Recon.deriveVegetation(S.recon, { osmFeatures: e.osmFeatures || [] });
    log(`Evidencia derivada: ${m.length} material(es) reutilizados del repo y ${v.length} zona(s) de vegetación. No se generaron texturas ni especies nuevas.`, 'ok');
    renderReconPanel();
  } catch (err) { log('No se pudo derivar evidencia: ' + err.message, 'err'); }
};
$('#reconApplyEvidence').onclick = () => {
  if (!S.recon) return;
  const sum = Recon.summaryEvidence(S.recon);
  if (!sum.valid) { log('La evidencia tiene problemas: ' + sum.issues.join(' · '), 'err'); return; }
  const mats = (S.recon.evidence.materials || []).filter(m => m.presetId);
  const dens = (S.recon.evidence.vegetation || []).map(v => v.density).filter(Number.isFinite);
  if (!mats.length && !dens.length) { log('No hay materiales ni vegetación derivada para aplicar.', 'err'); return; }
  const presetIds = [...new Set(mats.map(m => m.presetId))];
  const wanted = presetIds.length === 1 && Recon.PRESET_ID === presetIds[0] ? Recon.PRESET_ID : null;
  const density = dens.length ? Math.max(...dens) : null;
  const chosen = density === null ? '' : [0, 0.5, 1, 1.8].reduce((a, b) => Math.abs(b - density) < Math.abs(a - density) ? b : a);
  if (!confirm(`Aplicar evidencia a la vista 3D?\nPreset de piso: ${wanted || 'no cambiar (los materiales no son de un único preset reconocido)'}\nDensidad de árboles: ${chosen || 'no cambiar'} (derivada de vegetación, no medida directamente)\nEsto no crea texturas nuevas ni modifica las fotos.`)) return;
  if (wanted && $('#pisoPreset')) { $('#pisoPreset').value = wanted; log(`Evidencia → preset de piso: ${wanted} (texturas reales ya existentes en el repo).`, 'ok'); }
  if (chosen !== '' && $('#density')) { $('#density').value = String(chosen); $('#density').dataset.manual = '1'; log(`Evidencia → densidad de árboles: ${chosen} (distribución estimada; no es un conteo medido).`, 'ok'); }
  Recon.addChange(S.recon, { kind: 'evidence-applied', detail: `preset=${wanted || 'sin cambio'}; density=${chosen === '' ? 'sin cambio' : chosen}`, reversible: true });
  renderReconPanel();
};

if ($('#mlyToken')) {
  $('#mlyToken').value = localStorage.getItem('mlyToken') || '';
  $('#mlyToken').onchange = () => { localStorage.setItem('mlyToken', $('#mlyToken').value.trim()); renderReconPanel(); };
}
if ($('#reconMlyLicense')) $('#reconMlyLicense').onchange = () => {
  const e = reconEvidenceSafe(); if (!e) return;
  const base = Recon.resolveAllowedLicenses();
  const allow = $('#reconMlyLicense').checked;
  e.config.allowedLicenses = Recon.resolveAllowedLicenses(base.map(r => r.id === 'Mapillary Terms'
    ? Object.assign({}, r, { allowed: allow, label: allow ? 'Mapillary Terms of Use (aceptado explícitamente por el revisor)' : r.label }) : r));
  log(allow ? 'Mapillary Terms aceptados como política de esta compu: las fotos seguirán sin visualVerified hasta que las revisiones una por una.'
    : 'Mapillary Terms volvieron a estar excluidos.', allow ? 'ok' : '');
  renderReconPanel();
};
$('#reconMlyStatus').onclick = () => {
  const st = Recon.statusMapillary({ token: ($('#mlyToken').value || '').trim() });
  const el = $('#reconNetInfo'); el.dataset.sticky = '1';
  el.innerHTML = `Mapillary: <b>${escHtml(st.status)}</b> · ${escHtml(st.detail)}<br><span class="mut">Endpoint ${escHtml(st.endpoint)} · ${escHtml(Recon.mapillaryConfig().authentication.example)}</span>`;
  log(`Mapillary: ${st.status}${st.tokenSource ? ' (token desde ' + st.tokenSource + ')' : ''}.`, st.ready ? 'ok' : '');
};
$('#reconMlySearch').onclick = async () => {
  const c = reconCenter(); if (!c) { log('Primero marcá un tramo o cargá el piloto para tener un centro de búsqueda.', 'err'); return; }
  const btn = $('#reconMlySearch'); btn.disabled = true;
  try {
    const st = Recon.statusMapillary({ token: ($('#mlyToken').value || '').trim() });
    if (!st.ready) { log('Mapillary ' + st.status + ': ' + st.detail + ' No se devuelven fotos simuladas.', 'warn'); return; }
    const r = await Recon.searchMapillary(c, { token: ($('#mlyToken').value || '').trim(), radiusMeters: 1000, limit: 20 });
    for (const photo of r.photos) { try { Recon.addPhoto(S.recon, Object.assign({}, photo, { integrity: { sha256: null, status: 'remote-unhashed', sourceUrl: photo.url || null } })); } catch (e) { } }
    renderReconPanel();
    log(`Mapillary: ${r.photos.length} foto(s) reales añadidas como evidencia sin revisar${r.errors.length ? ' · avisos: ' + r.errors.join(' | ') : ''}.`, r.photos.length ? 'ok' : '');
  } catch (err) { log('Mapillary: ' + err.message, 'err'); }
  btn.disabled = false;
};
$('#reconOverpass').onclick = async () => {
  const c = reconCenter(); if (!c) { log('Primero marcá un tramo o cargá el piloto para tener un centro de búsqueda.', 'err'); return; }
  const btn = $('#reconOverpass'); btn.disabled = true;
  try {
    const tag = $('#reconOvTag').value, radiusMeters = Math.max(50, Math.min(10000, +$('#reconOvRadius').value || 1000));
    const r = await Recon.overpassNear(c.lat, c.lon, { tag, radiusMeters });
    const e = reconEvidenceSafe();
    const at = new Date().toISOString();
    e.osmQuery = { tag, radiusMeters, status: r.status, elements: r.elements.length, at, sectorCount: r.sectorCount, batchCount: r.batchCount, concurrency: r.concurrency, attempts: r.attempts, unavailableSectors: r.unavailableSectors, errors: r.errors };
    if (r.status === 'service-error') {
      log(`Overpass no respondió (${r.unavailableSectors}/${r.sectorCount} sectores, ${r.attempts} intentos): no se afirma que no haya datos. ${r.errors.slice(0, 2).join(' | ')}`, 'err');
    } else {
      const features = r.elements.filter(x => x.tags && typeof x.tags === 'object').map(x => {
        const pos = x.center || x;
        return { id: x.type + ':' + x.id, tags: x.tags, lat: pos.lat, lon: pos.lon, retrievedAt: at };
      }).filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lon));
      e.osmFeatures = features;
      Recon.addChange(S.recon, { kind: 'osm-query', detail: `${tag} · ${radiusMeters} m · ${r.status} · ${features.length} elementos con coordenadas`, reversible: true });
      if (r.degraded) log(`Overpass respondió parcialmente (${r.unavailableSectors}/${r.sectorCount} sectores con error): los elementos obtenidos son reales, pero faltan zonas. No se interpreta como ausencia de datos.`, 'warn');
      log(r.status === 'empty-result'
        ? `Overpass respondió sin elementos para ${tag}: ausencia confirmada por el servicio, no error.`
        : `Overpass: ${r.elements.length} elemento(s), ${features.length} con coordenadas útiles. Se pueden usar como vegetación estimada por etiqueta OSM.`, r.status === 'empty-result' ? '' : 'ok');
    }
    const el = $('#reconNetInfo'); el.dataset.sticky = '1';
    el.innerHTML = `Overpass: <b>${escHtml(r.status)}</b> · ${r.elements.length} elementos · ${r.sectorCount} sectores · ${r.attempts} intentos<br><span class="mut">${escHtml(r.errors.slice(0, 3).join(' | ') || 'sin avisos')}</span>`;
    renderReconPanel();
  } catch (err) { log('Overpass: ' + err.message, 'err'); }
  btn.disabled = false;
};

// --- adaptador entre el asistente determinista y las ediciones reales del generador ---
function reconRouteDistances() {
  const pts = (S.recon && S.recon.route.points) || [], out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Recon.haversine(pts[i - 1], pts[i]));
  return out;
}
function reconDistanceAt(lat, lon, dist) {
  const pts = (S.recon && S.recon.route.points) || []; if (!pts.length) return null;
  let best = Infinity, d = 0;
  for (let i = 0; i < pts.length; i++) { const q = Recon.haversine(pts[i], { lat, lon }); if (q < best) { best = q; d = dist[i] || 0; } }
  return d;
}
function reconCoverFromTags(tags) {
  const t = tags || {};
  if (t.species || t['tree:species']) return t.species || t['tree:species'];
  if (t.natural === 'wood' || t.landuse === 'forest') return 'bosque';
  if (t.landuse === 'grass' || t.landuse === 'farm' || t.landuse === 'meadow') return 'pastizal';
  if (t.natural === 'grassland' || t.natural === 'heath') return 'pasto';
  return null;
}
function reconAssistSources() {
  const p = S.recon; if (!p) return {};
  const e = reconEvidenceSafe(), dist = reconRouteDistances(), total = p.route.lengthMeters || dist[dist.length - 1] || 0;
  const profile = (p.elevation.samples || []).map((s, i) => ({
    ref: 'dem:' + i, d: reconDistanceAt(s.lat, s.lon, dist), elevation: s.elevation,
    provenance: 'measured', source: s.source && s.source.label,
  })).filter(s => Number.isFinite(s.d));
  const inRoute = rec => {
    const d0 = rec && rec.d0, d1 = rec && rec.d1;
    return Number.isFinite(d0) && Number.isFinite(d1) && d1 > d0 && d0 >= 0 && d1 <= total + 1;
  };
  const surface = (e.materials || []).map((m, i) => ({ ref: 'mat:' + i, materialClass: m.materialClass, d0: m.sector && m.sector.d0, d1: m.sector && m.sector.d1, provenance: m.provenance || 'estimated' })).filter(inRoute);
  const reviews = (e.reviews || []).map((r, i) => ({
    ref: r.id || 'review:' + i, d0: r.sector && r.sector.d0, d1: r.sector && r.sector.d1,
    status: r.status, approved: r.approved === true,
    materialClass: r.materialClass, vegetationClass: r.vegetationClass,
    cover: r.vegetationClass, provenance: 'observed',
  }));
  const osm = (e.osmFeatures || []).map((f, i) => {
    const d = (Number.isFinite(f.lat) && Number.isFinite(f.lon)) ? reconDistanceAt(f.lat, f.lon, dist) : null;
    const cover = reconCoverFromTags(f.tags);
    return { ref: f.id || 'osm:' + i, d0: d === null ? null : Math.max(0, d - 25), d1: d === null ? null : Math.min(total, d + 25), cover, tags: f.tags, provenance: 'observed', sourceKind: 'osm' };
  });
  const slopes = (S.edits || []).map((ed, i) => ({ ref: 'edit:' + i, d0: ed.d0, d1: ed.d1, ratio: ed.talud, side: ed.side || 'both', provenance: 'estimated' })).filter(x => Number.isFinite(x.ratio) && inRoute(x));
  return { surface, profile, vegetation: e.vegetation || [], slopes, reviews, osm, materials: e.materials || [] };
}
// Actualiza la lista de ediciones y, solo si ya hay una pista generada, la vista 3D.
// Sin S.result no hay malla que reconstruir: la edición queda registrada y se avisa, sin lanzar un error falso.
function reconRefreshEdits() {
  renderEdits();
  if (!S.result) { log('Edición registrada; todavía no hay pista 3D generada para actualizar.', ''); return; }
  try { editsChanged(); }
  catch (e) { log('La vista 3D no se pudo actualizar (' + e.message + '); la edición quedó registrada igual.', 'warn'); }
}
let reconEngineInstance = null;
function reconEngine() {
  if (reconEngineInstance) return reconEngineInstance;
  reconEngineInstance = {
    snapshot() { return Recon.clone({ edits: S.edits || [], evidence: S.recon ? S.recon.evidence : null }); },
    applyLocal(scope, action) {
      const p = action.payload || {};
      if (action.type === 'set-vegetation') {
        const e = reconEvidenceSafe(); const cls = Recon.VEGETATION_CLASS_BY_ID[p.value];
        const dist = Recon.DISTRIBUTION_DEFAULTS[cls ? cls.id : 'estimated'] || { density: 0.35, patchiness: 0.6 };
        e.vegetation = e.vegetation || [];
        e.vegetation.push({
          sector: { d0: scope.d0, d1: scope.d1 }, type: 'estimated', provenance: 'observed',
          vegetationClass: cls ? cls.id : null, label: cls ? cls.label : String(p.value || 'cobertura declarada'),
          value: p.value, sourceRef: p.sourceRef || null, density: dist.density, patchiness: dist.patchiness,
          measured: false, distributionNote: Recon.DISTRIBUTION_NOTE,
          note: 'Cobertura tomada de una revisión o etiqueta OSM; density/patchiness son parámetros de distribución, no conteos.',
        });
        return null;
      }
      let edit;
      switch (action.type) {
        case 'set-profile': {
          const dh = (Number(p.to) || 0) - (Number(p.from) || 0);
          edit = Math.abs(dh) < 0.01
            ? { kind: 'flat', ref: 'abs', h: Number(p.to), k: 1, f: 25 }
            : { kind: 'grade', dh, f: 25 };
          break;
        }
        case 'set-slope': edit = { kind: 'section', side: p.side || 'both', ditch: null, talud: p.ratio }; break;
        case 'set-surface': case 'set-material': {
          const key = RECON_SURF_BY_MATERIAL[p.materialClass];
          if (!key) throw new Error(`No hay superficie del generador para "${p.materialClass}": no se inventa una.`);
          edit = { kind: 'surface', key }; break;
        }
        case 'blend-materials': {
          const text = String(p.from || '') + ' ' + String(p.to || '');
          edit = { kind: 'floor', type: /pedregos|roca|grava/.test(text) ? 'pedregoso' : 'ripio', len: Math.max(0, Math.min(400, p.rampMeters || 25)), irr: 0.6 }; break;
        }
        default: throw new Error(`Acción "${action.type}" sin equivalente verificable en el editor; no se aplicó.`);
      }
      const full = Object.assign({}, edit, { d0: scope.d0, d1: scope.d1 });
      S.edits = S.edits || []; S.edits.push(full);
      return full;
    },
    restore(snap) {
      S.edits = Recon.clone((snap && snap.edits) || []);
      if (S.recon && snap && snap.evidence !== undefined) S.recon.evidence = Recon.clone(snap.evidence);
      ED.active = null;
      reconRefreshEdits(); renderReconPanel();
      return this.snapshot();
    },
  };
  return reconEngineInstance;
}
function renderReconIssues() {
  const host = $('#reconIssues'); if (!host) return;
  const applied = reconAssist.applied;
  if (!reconAssist.sources || !reconAssist.sources._issues) { host.innerHTML = '<div class="mut">Todavía no se analizó el tramo.</div>'; return; }
  const issues = reconAssist.sources._issues;
  if (!issues.length) { host.innerHTML = '<div class="mut">Sin problemas detectados con los datos disponibles.</div>'; return; }
  host.innerHTML = issues.map(issue => {
    const plan = reconAssist.plans.get(issue.id), ap = applied.get(issue.id);
    return `<div class="edit" style="display:block"><div><b>${escHtml(issue.kind)}</b> · ${escHtml(issue.severity)} · ${(issue.d0 / 1000).toFixed(2)}–${(issue.d1 / 1000).toFixed(2)} km</div>
      <div class="mut">${escHtml(issue.inference || '')}</div>
      <div class="mut">Evidencia: ${escHtml((issue.evidence || []).map(x => x.type + ':' + x.ref).join(', ') || 'sin cita')}</div>
      <div class="row"><button class="b" data-issue="${escHtml(issue.id)}" data-fix="plan">Planificar</button>
      ${plan ? '<button class="b" data-issue="' + escHtml(issue.id) + '" data-fix="apply">Aplicar</button><button class="b" data-issue="' + escHtml(issue.id) + '" data-fix="compare">Comparar</button>' : ''}
      ${ap ? '<button class="b" data-issue="' + escHtml(issue.id) + '" data-fix="undo">Deshacer</button>' : ''}</div></div>`;
  }).join('');
  host.querySelectorAll('[data-fix]').forEach(btn => btn.onclick = () => {
    const id = btn.dataset.issue, issue = (reconAssist.sources._issues || []).find(x => x.id === id);
    if (!issue) return;
    try {
      if (btn.dataset.fix === 'plan') {
        const plan = Recon.planFix(S.recon, issue, Object.assign({}, reconAssist.sources, { session: reconAssist }));
        reconAssist.plans.set(id, plan); reconAssist.applied.delete(id);
        log(`Plan ${plan.kind}: ${plan.action.type} en ${(plan.scope.d0 / 1000).toFixed(2)}–${(plan.scope.d1 / 1000).toFixed(2)} km. Confianza ${plan.confidence}. NO aplicado todavía.`, 'ok');
      } else if (btn.dataset.fix === 'apply') {
        const plan = reconAssist.plans.get(id); if (!plan) return;
        const r = Recon.applyFix(S.recon, plan, reconEngine(), { routeLength: S.recon.route.lengthMeters, route: { points: S.recon.route.points }, session: reconAssist });
        reconAssist.applied.set(id, r);
        Recon.addChange(S.recon, { kind: 'assist-fix', detail: `${plan.kind} · ${plan.action.type} · ${plan.scope.d0}-${plan.scope.d1} m`, reversible: true });
        reconRefreshEdits();
        log(`Corrección aplicada: ${plan.action.type}. Deshacé con el botón "Deshacer" de este panel.`, 'ok');
      } else if (btn.dataset.fix === 'compare') {
        const r = reconAssist.applied.get(id), plan = reconAssist.plans.get(id);
        if (!r || !plan) return;
        const c = Recon.compareFix(r.before, r.after, plan.scope);
        const el = $('#reconFixInfo');
        el.innerHTML = `<b>Comparación del scope ${(plan.scope.d0 / 1000).toFixed(2)}–${(plan.scope.d1 / 1000).toFixed(2)} km</b><br><span class="mut" style="white-space:pre-wrap">${escHtml(c.text)}</span>`
          + (c.outside.length ? '<br><span style="color:#f59e0b">Cambios fuera del scope: ' + escHtml(c.outside.join(', ')) + '</span>' : '<br><span style="color:#4ade80">Sin cambios fuera del scope.</span>');
      } else if (btn.dataset.fix === 'undo') {
        const r = reconAssist.applied.get(id); if (!r) return;
        Recon.undoFix(S.recon, r.undoToken, reconEngine(), { routeLength: S.recon.route.lengthMeters, session: reconAssist });
        reconAssist.applied.delete(id); reconAssist.plans.delete(id);
        log('Corrección deshecha: se restauró el estado previo de ediciones y evidencia.', 'ok');
      }
      renderReconPanel();
    } catch (err) { log('Corrección asistida: ' + err.message, 'err'); }
  });
}
$('#reconDetect').onclick = () => {
  if (!S.recon) return;
  try {
    reconAssist.sources = reconAssistSources();
    const issues = Recon.detectIssues(S.recon, null, reconAssist.sources);
    reconAssist.sources._issues = issues;
    reconAssist.plans.clear(); reconAssist.applied.clear();
    renderReconPanel();
    log(`Correcciones asistidas: ${issues.length} problema(s) detectable(s) con evidencia citada. Ninguno se aplicó automáticamente.`, issues.length ? 'warn' : 'ok');
  } catch (err) { log('No se pudo analizar el tramo: ' + err.message, 'err'); }
};

$('#saveProj').onclick = () => {
  const st = projectState(), blob = new Blob([JSON.stringify(st)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = slugify($('#tname').value || 'pista') + '.pista.json'; S.lastFile = { name: a.download, at: Date.now(), op: 'guardado' };
  document.body.appendChild(a); a.click(); a.remove();
};
$('#openProj').onchange = async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { await loadProject(JSON.parse(await f.text())); S.lastFile = { name: f.name, at: Date.now(), op: 'abierto' }; } catch (e) { log('No se pudo abrir: ' + e.message, 'err'); }
  ev.target.value = '';
};
// guardado automático en este navegador (solo lo confirmado: los cambios pendientes del editor no se guardan hasta OK)
// UX-05/UX-06 (13/12/2026): antes había UNA sola clave que se pisaba cada 4 s: si al abrir no se tocaba «Recuperar»,
// el trabajo que se ofrecía recuperar se perdía, y con dos pestañas ganaba la última que escribía. Ahora:
//  · 4 ranuras rotativas (generador-pistas-auto:0…3, cada una con su «:meta»: pestaña, fecha, tamaño, latido).
//  · Cada carga de la página toma UNA ranura (la vacía, descartada o más vieja) y escribe siempre en esa: así quedan las
//    últimas 4 sesiones, no los últimos 16 segundos de la misma.
//  · Nunca se toma la ranura que se está ofreciendo recuperar (mientras la barra está visible) ni la de otra pestaña
//    abierta (latido de menos de 15 s con otro id de pestaña). El id de pestaña vive en sessionStorage (sobrevive al
//    recargar); por BroadcastChannel se avisa qué ranura tomó cada pestaña y se detecta una pestaña duplicada.
//  · Si guardar falla, se avisa con una barra fija en la clásica (y en la V2, además del indicador de arriba).
//    Si es por cuota, primero se liberan las ranuras viejas de otras sesiones; si aun así no entra, se avisa con el tamaño.
// Decisión de almacenamiento: se queda en localStorage. IndexedDB (que ya se usa para la caché en 'generador-pistas' v3)
// tiene más cuota, pero agregarle un almacén obliga a subir la versión de esa base (módulo de caché, fuera de este
// cambio), es asíncrono (no se puede asegurar la escritura al cerrar) y no hay medición de cuánto ocupa un proyecto
// largo (UX-06: REQUIERE INVESTIGACIÓN). Con el aviso, ya no hay pérdida silenciosa: si no entra, se pide guardar el
// archivo .pista.json. Pasar a IndexedDB queda como paso siguiente si aparecen proyectos que no entran.
// Lógica pura (almacén y reloj inyectados): tests/diag_autoguardado.test.js.
const AUTOGUARDADO = (function () {
  const PREF = 'generador-pistas-auto', DESCARTADO = PREF + '-descartado';
  const kDatos = i => i === 'legado' ? PREF : PREF + ':' + i, kMeta = i => PREF + ':' + i + ':meta';
  const esCuota = e => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014 || /quota/i.test(e.message || ''));
  const mb = b => (b / 1e6).toFixed(1).replace('.', ',');
  // op: { almacen (API de localStorage), ahora(), tab, inst, n = 4, vida = 15000 ms }
  function crear(op) {
    const A = op.almacen, ahora = op.ahora || (() => Date.now()), N = op.n || 4, VIDA = op.vida || 15000, inst = op.inst || ('i' + ahora().toString(36));
    let tab = op.tab || inst, mia = null; const protegidas = new Set();
    const meta = i => { try { return JSON.parse(A.getItem(kMeta(i)) || 'null'); } catch (e) { return null; } };
    const ponerMeta = (i, m) => A.setItem(kMeta(i), JSON.stringify(m));
    const vivaDeOtra = (i, m) => { m = m || meta(i); return !!m && m.inst !== inst && m.tab !== tab && ahora() - (m.vivo || 0) < VIDA; };
    const ocupadaPorOtraInstancia = (i, m) => { m = m || meta(i); return !!m && m.inst !== inst && ahora() - (m.vivo || 0) < VIDA; };
    const tieneDatos = i => A.getItem(kDatos(i)) != null;
    // Lo que se ofrece recuperar al abrir: lo más nuevo primero. No se ofrece lo de otra pestaña abierta ni lo descartado.
    function ofrecibles() {
      const L = [];
      for (let i = 0; i < N; i++) { const m = meta(i); if (!tieneDatos(i) || (m && m.descartado) || vivaDeOtra(i, m)) continue; L.push({ slot: i, saved: m ? m.saved || 0 : 0, nombre: m ? m.nombre || '' : '', bytes: m ? m.bytes || 0 : 0 }); }
      if (A.getItem(PREF) != null) { let s = 0, nom = ''; try { const p = JSON.parse(A.getItem(PREF)); s = Date.parse(p.saved) || 0; nom = (p.inputs && p.inputs.tname) || ''; } catch (e) { DIAG.registrar(e, 'autoguardado viejo ilegible'); } L.push({ slot: 'legado', saved: s, nombre: nom, bytes: A.getItem(PREF).length * 2 }); }
      return L.sort((a, b) => b.saved - a.saved);
    }
    function elegir() {
      let mejor = null, clave = null;
      for (let i = 0; i < N; i++) {
        if (protegidas.has(i)) continue; const m = meta(i); if (ocupadaPorOtraInstancia(i, m)) continue;
        const k = !tieneDatos(i) ? -2 : (m && m.descartado ? -1 : (m ? m.saved || 0 : 0)); // vacía < descartada < más vieja
        if (clave === null || k < clave) { clave = k; mejor = i; }
      }
      return mejor;
    }
    function liberarUna() { // para hacer lugar: la ranura más vieja que no es mía, ni protegida, ni de otra pestaña abierta
      let cand = null, s = Infinity;
      for (let i = 0; i < N; i++) { if (i === mia || protegidas.has(i) || !tieneDatos(i)) continue; const m = meta(i); if (ocupadaPorOtraInstancia(i, m)) continue; const v = m ? m.saved || 0 : 0; if (v < s) { s = v; cand = i; } }
      if (cand === null) return null; const copia = { slot: cand, datos: A.getItem(kDatos(cand)), meta: A.getItem(kMeta(cand)) }; A.removeItem(kDatos(cand)); A.removeItem(kMeta(cand)); return copia;
    }
    // json: el proyecto ya serializado. info: { nombre }. Devuelve { ok, slot, bytes, liberadas, error: { tipo, msg } }.
    function guardar(json, info) {
      const bytes = json.length * 2, liberadas = [], copias = []; // localStorage cuenta en UTF-16
      if (mia !== null) { const m = meta(mia); if (m && m.inst !== inst) mia = null; } // otra pestaña la tomó: busco otra
      if (mia === null) { mia = elegir(); if (mia === null) return { ok: false, bytes, liberadas, error: { tipo: 'sin-ranura', msg: 'No hay ranura libre para el autoguardado (hay otras pestañas del generador abiertas o versiones pendientes de recuperar).' } }; }
      for (;;) {
        try { A.setItem(kDatos(mia), json); ponerMeta(mia, { tab, inst, saved: ahora(), vivo: ahora(), nombre: (info && info.nombre) || '', bytes }); return { ok: true, slot: mia, bytes, liberadas }; }
        catch (e) {
          if (!esCuota(e)) return { ok: false, slot: mia, bytes, liberadas, error: { tipo: 'error', msg: 'No se pudo guardar en el navegador: ' + (e && e.message || e) } };
          const l = liberarUna(); if (l !== null) { copias.push(l); liberadas.push(l.slot); continue; }
          // ni liberando todo entra: se devuelven las ranuras liberadas (entraban antes, entran de nuevo) para no perderlas en vano
          copias.reverse().forEach(c => { try { if (c.datos != null) A.setItem(kDatos(c.slot), c.datos); if (c.meta != null) A.setItem(kMeta(c.slot), c.meta); } catch (e2) { DIAG.registrar(e2, 'autoguardado: devolver la ranura ' + c.slot); } });
          liberadas.length = 0;
          // si setItem falla, la ranura conserva la última versión que entró (no se borra)
          return { ok: false, slot: mia, bytes, liberadas, error: { tipo: 'cuota', msg: 'El proyecto (≈' + mb(bytes) + ' MB) no entra en el almacenamiento del navegador: lo último que quedó guardado acá es de antes. Guardalo como archivo con «Guardar proyecto».' } };
        }
      }
    }
    function latido() { if (mia === null) return false; const m = meta(mia); if (!m || m.inst !== inst) return false; m.vivo = ahora(); try { ponerMeta(mia, m); return true; } catch (e) { DIAG.registrar(e, 'autoguardado: latido'); return false; } }
    function leer(i) { const t = A.getItem(kDatos(i)); return t == null ? null : JSON.parse(t); }
    // Recuperar = seguir trabajando sobre esa ranura (lo hecho antes de recuperar queda en la ranura propia anterior).
    function adoptar(i) {
      protegidas.delete(i);
      if (i === 'legado') { const t = A.getItem(PREF); mia = null; if (t != null) { let nom = ''; try { const p = JSON.parse(t); nom = (p.inputs && p.inputs.tname) || ''; } catch (e) { DIAG.registrar(e, 'autoguardado viejo ilegible'); } const r = guardar(t, { nombre: nom }); if (r.ok) A.removeItem(PREF); return r.ok ? r.slot : null; } return null; }
      const m = meta(i) || {}; mia = i; m.tab = tab; m.inst = inst; m.vivo = ahora(); m.descartado = false; try { ponerMeta(i, m); } catch (e) { DIAG.registrar(e, 'autoguardado: adoptar'); } return i;
    }
    // Descartar: lo más nuevo pasa a «descartado» (se puede deshacer) y lo demás ofrecido se marca para no volver a ofrecerlo.
    function descartar(slots) {
      (slots || []).forEach((i, k) => {
        protegidas.delete(i);
        if (k === 0) { const t = A.getItem(kDatos(i)); if (t != null) A.setItem(DESCARTADO, t); A.removeItem(kDatos(i)); if (i !== 'legado') A.removeItem(kMeta(i)); if (mia === i) mia = null; return; }
        if (i === 'legado') { A.removeItem(PREF); return; }
        const m = meta(i) || {}; m.descartado = true; ponerMeta(i, m);
      });
    }
    return { N, ofrecibles, guardar, latido, leer, adoptar, descartar, proteger: i => protegidas.add(i), desproteger: i => protegidas.delete(i), protegidas: () => [...protegidas],
      ranura: () => mia, soltar: i => { if (i === undefined || i === mia) mia = null; }, tab: () => tab, inst: () => inst, cambiarTab: t => { tab = t; } };
  }
  return { PREF, DESCARTADO, crear, esCuota };
})();
const AG = (function () {
  // ids de pestaña con crypto (no se usa el azar del motor JS en la app: ver texture_determinism)
  const azar = () => (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36) : (typeof performance !== 'undefined' ? Math.floor(performance.now() * 1000) : 0).toString(36);
  let tab = null; const inst = 'i' + Date.now().toString(36) + azar();
  const nuevoTab = () => 't' + Date.now().toString(36) + azar();
  try { tab = sessionStorage.getItem('generador-pistas-tab'); if (!tab) { tab = nuevoTab(); sessionStorage.setItem('generador-pistas-tab', tab); } } catch (e) { DIAG.registrar(e, 'autoguardado: id de pestaña'); tab = inst; }
  const ag = AUTOGUARDADO.crear({ almacen: localStorage, tab, inst });
  try { // otras pestañas del generador: quién tomó qué ranura, y pestañas duplicadas (mismo id copiado de sessionStorage)
    const bc = new BroadcastChannel('generador-pistas-auto'); ag.bc = bc;
    bc.onmessage = ev => { const m = ev.data || {}; if (m.inst === inst) return;
      if (m.tipo === 'ranura' && m.slot === ag.ranura()) ag.soltar(m.slot);
      if (m.tipo === 'hola' && m.tab === ag.tab()) bc.postMessage({ tipo: 'mismo-tab', tab: m.tab, para: m.inst, inst });
      if (m.tipo === 'mismo-tab' && m.para === inst) { const t = nuevoTab(); ag.cambiarTab(t); try { sessionStorage.setItem('generador-pistas-tab', t); } catch (e) { DIAG.registrar(e, 'autoguardado: id de pestaña'); } } };
    bc.postMessage({ tipo: 'hola', tab, inst });
  } catch (e) { DIAG.registrar(e, 'autoguardado: BroadcastChannel no disponible (se usa solo el id de pestaña)'); }
  return ag;
})();
function avisoAutoguardado(msg) { // UX-06: barra fija (clásica y V2) mientras el autoguardado falle
  let el = $('#autoAviso');
  if (!msg) { if (el) el.style.display = 'none'; return; }
  if (!el) { el = document.createElement('div'); el.id = 'autoAviso'; el.setAttribute('role', 'alert'); el.style.cssText = 'background:#7f1d1d;color:#fff;padding:8px 10px;font-size:12.5px;line-height:1.4';
    const ref = $('#recover'); if (ref && ref.parentNode) ref.parentNode.insertBefore(el, ref); else { const a = $('aside'); if (a) a.prepend(el); } }
  el.textContent = '⚠ ' + msg; el.style.display = '';
}
let lastAuto = '';
function saveAutoNow() {
  let st;
  try {
    st = projectState(); if (!st.pick.path.length && !st.wps.length && !st.rect && !st.side.length && !st.placed.length) return;
    const s = JSON.stringify({ ...st, saved: undefined, view: undefined, meta: undefined });
    if (s === lastAuto && AG.ranura() !== null) { AG.latido(); S.lastAutoAt = Date.now(); return; }
    const r = AG.guardar(JSON.stringify(st), { nombre: (st.inputs && st.inputs.tname) || '' });
    if (r.ok) { lastAuto = s; S.lastAutoAt = Date.now(); S.autoSlot = r.slot; if (S.lastAutoErr) { S.lastAutoErr = null; avisoAutoguardado(null); log('Autoguardado funcionando de nuevo.', 'ok'); }
      if (AG.bc && r.slot !== S._autoSlotAnunciada) { S._autoSlotAnunciada = r.slot; try { AG.bc.postMessage({ tipo: 'ranura', slot: r.slot, inst: AG.inst() }); } catch (e) { DIAG.registrar(e, 'autoguardado: aviso a otras pestañas'); } }
      return; }
    autoFallo(r.error.msg, r.error.tipo);
  } catch (e) { autoFallo('No se pudo guardar en el navegador: ' + (e && e.message || e), 'error', e); }
}
function autoFallo(msg, tipo, e) { // UX V2: indicador de guardado (S.lastAutoErr); UX-06: aviso en las dos interfaces
  const nuevo = S.lastAutoErr !== msg; S.lastAutoErr = msg; S.lastAutoErrTipo = tipo; avisoAutoguardado(msg);
  if (nuevo) { DIAG.registrar(e || msg, 'autoguardado'); logLinea(msg, 'err'); }
}
setInterval(saveAutoNow, 4000);
try {
  const ofr = AG.ofrecibles();
  if (ofr.length) {
    const bar = $('#recover'), info = $('#recoverInfo'); bar.style.display = '';
    const fecha = o => o.saved ? new Date(o.saved).toLocaleString() : 'fecha desconocida';
    let elegida = ofr[0].slot; AG.proteger(elegida);
    info.textContent = `Hay un trabajo sin guardar de ${fecha(ofr[0])}${ofr[0].nombre ? ' («' + ofr[0].nombre + '»)' : ''}.`;
    if (ofr.length > 1) { // versiones anteriores (ranuras rotativas): se elige cuál abrir
      const sel = document.createElement('select'); sel.dataset.recover = 'slot'; sel.setAttribute('aria-label', 'Versión a recuperar'); sel.style.marginLeft = '6px';
      ofr.forEach((o, k) => { const op = document.createElement('option'); op.value = String(o.slot); op.textContent = (k ? '' : 'Última: ') + fecha(o) + (o.nombre ? ' · ' + o.nombre : ''); sel.appendChild(op); });
      sel.onchange = () => { AG.desproteger(elegida); elegida = sel.value === 'legado' ? 'legado' : +sel.value; AG.proteger(elegida); };
      const l = document.createElement('label'); l.className = 'f'; l.textContent = `Versiones guardadas (${ofr.length}):`; l.appendChild(sel); info.appendChild(document.createElement('br')); info.appendChild(l);
    }
    $('#recoverYes').onclick = () => { bar.style.display = 'none'; let prev = null;
      try { prev = AG.leer(elegida); } catch (e) { log('No se pudo recuperar: ' + e.message, 'err'); return; }
      if (!prev) { log('No se pudo recuperar: esa versión ya no está en el navegador.', 'err'); return; }
      const adoptada = AG.adoptar(elegida); if (adoptada !== null) S.autoSlot = adoptada; lastAuto = '';
      loadProject(prev).catch(e => log('No se pudo recuperar: ' + e.message, 'err')); };
    $('#recoverNo').onclick = () => { bar.style.display = 'none';
      try { const orden = [elegida].concat(ofr.map(o => o.slot).filter(s => s !== elegida)); AG.descartar(orden); } catch (e) { log('No se pudo descartar el autoguardado: ' + e.message, 'err'); }
      log('Trabajo sin guardar descartado. Si fue sin querer: «Recuperar lo descartado» (abajo del log).');
      const u = document.createElement('button'); u.className = 'b'; u.textContent = 'Recuperar lo descartado'; u.onclick = () => { try { const d = JSON.parse(localStorage.getItem(AUTOGUARDADO.DESCARTADO) || 'null'); if (d) loadProject(d).catch(e => log('No se pudo recuperar: ' + e.message, 'err')); u.remove(); } catch (e) { log('No se pudo recuperar: ' + e.message, 'err'); } };
      try { logEl().after(u); } catch (e) { DIAG.registrar(e, 'recuperar lo descartado: botón'); } };
  }
} catch (e) { DIAG.registrar(e, 'autoguardado: oferta de recuperación'); log('No se pudo leer el autoguardado del navegador: ' + (e && e.message || e), 'err'); }
// UX-09: «Copiar diagnóstico» (abajo de la versión). Si el portapapeles no está disponible, el texto queda a la vista para copiarlo a mano.
function textoDiagnostico() {
  let b = null; try { b = BUILD; } catch (e) { b = null; } // BUILD es const al final del archivo
  const nav = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return DIAG.informe({ build: b, navegador: nav, url: typeof location !== 'undefined' ? location.origin + location.pathname + location.search : '',
    extra: { 'Interfaz': document.body.classList.contains('ui-v2') ? 'V2' : 'clásica', 'Autoguardado': S.lastAutoErr ? 'FALLA — ' + S.lastAutoErr : (S.lastAutoAt ? 'ok, ranura ' + S.autoSlot + ' (' + new Date(S.lastAutoAt).toISOString() + ')' : 'todavía no guardó'),
      'Guardado a disco (File System Access)': typeof window.showSaveFilePicker === 'function' ? 'sí' : 'no', 'Pista generada': S.result ? 'sí' : 'no' } });
}
$('#diagCopy') && ($('#diagCopy').onclick = async () => {
  const t = textoDiagnostico();
  try { await navigator.clipboard.writeText(t); log('Diagnóstico copiado al portapapeles (' + DIAG.lista().length + ' errores registrados). Pegalo en el reporte.', 'ok'); }
  catch (e) { DIAG.registrar(e, 'copiar diagnóstico'); let ta = $('#diagTexto'); if (!ta) { ta = document.createElement('textarea'); ta.id = 'diagTexto'; ta.readOnly = true; ta.rows = 8; ta.style.width = '100%'; $('#diagCopy').after(ta); }
    ta.value = t; ta.select(); log('No se pudo copiar solo: el diagnóstico quedó en el cuadro de abajo de la versión, copialo a mano.', 'err'); }
});

// ---------- Ayuda: explicación de cada control al pasar el mouse (o tocarlo en el celular) ----------
const HELP = {
  clay: 'Piso arcilloso: cuánta tierra marrón apisonada se ve entre el ripio en la textura del camino. Automático lo decide tramo por tramo según el color del camino en el satélite y si va por bosque húmedo (más arcilla) o estepa (ripio más suelto).',
  roadTex: 'Textura continua del camino: cada 80 m de camino lleva su propia textura que sigue las curvas y el ancho, sin repeticiones visibles. Si cargaste una ortofoto (vuelo de dron) es la foto real del camino; si no, se arma con el ripio, las huellas de las ruedas y piedras sueltas en los bordes (generado). Incluye relieve fino (mapa de normales) que es solo visual: no cambia la física.',
  demSrc: 'Elevación base: Copernicus GLO-30 es el modelo de elevación libre más preciso con cobertura mundial (30 m por píxel, radar 2011–2015). Se descarga gratis del catálogo abierto de HOT y queda guardado en la compu. Donde no hay dato, se completa con Terrarium (SRTM y otras). Los dos son modelos de 30 m: no reproducen cunetas ni baches.',
  freeImg: 'Imágenes libres del recorrido: busca sola en OpenAerialMap y en los datos abiertos de Maxar imágenes de drones o satélites con licencia libre (de 3 cm a 1 m por píxel). Si cubren el camino, se usan para la textura del camino y sus costados, con su atribución en LICENCIAS_DATOS.txt. Si no hay (lo más común en zonas rurales), sigue con Sentinel-2. Costo: cero.',
  refFile: 'Fotos del camino que subís: se analizan solas (color del piso, piedras, humedad, bordes) y arman los materiales del camino. Nunca se incluyen en la pista.',
  refCal: 'Fotos del lugar: el panel "Proyecto de reconstrucción" busca fotos reales en Wikimedia Commons y Panoramax sin credenciales. Con Client Token también consulta Mapillary Graph API v4. Se guardan como evidencia con licencia y procedencia; no se afirma que muestran el camino hasta revisarlas una por una.',
  mlyToken: 'Mapillary Client Token: se guarda solo en este navegador y se envía como Authorization: OAuth a Graph API v4. Sin token el estado es pending-client y no se inventan fotos. Sus fotos requieren aceptar explícitamente los Mapillary Terms of Use antes de aprobarlas como evidencia.',
  reconTif: 'GeoTIFF local: se lee en tu compu, sin subirlo. Se registran CRS, unidades (incluidas las verticales), resolución, NoData y procedencia. Es base geográfica del terreno: no genera cunetas, roderas ni baches, y no reemplaza las mediciones del camino.',
  reconDerive: 'Derivar materiales y vegetación: solo asocia fotos aprobadas con materiales que ya existen en el repo y con clases de vegetación. No crea texturas, normales, AO ni PBR a partir de las fotos.',
  reconApplyEvidence: 'Aplicar evidencia a la vista 3D: con materiales de un único preset reconocido elige ese preset (texturas reales ya incluidas); con vegetación derivada ajusta la densidad como parámetro de distribución, nunca como conteo medido. Siempre se puede revertir cambiando los controles.',
  reconOverpass: 'Overpass: consulta OpenStreetMap en sectores pequeños, con reintentos y caché. Si falla el servicio se reporta service-error (no se dice que no hay datos); si responde 200 con lista vacía se reporta empty-result.',
  reconDetect: 'Correcciones asistidas: reglas deterministas sobre alturas, fotos revisadas, etiquetas OSM y ediciones. Muestra la evidencia citada y el alcance en km. Nada se aplica hasta que planificás y confirmás; todo se puede deshacer.',
  rgAoRoughH: 'Mapas *_ao_rough_h del preset Río Grande: se leen y se miden al cargar el preset, y se comparan con docs/manifiesto_canales_ao_rough_h.json. Su semántica de canales es desconocida: no se usan como AO, roughness ni altura, y no se afirma PBR.',
  matSrc: 'Materiales del suelo: la biblioteca libre usa fotos de materiales reales de Poly Haven (licencia CC0: uso libre, también comercial), con su escala real en metros. Se descarga una sola vez y sirve para todos los caminos del mundo. "Fotos de la app" usa las texturas tomadas en Tierra del Fuego.',
  libDl: 'Baja una sola vez unos 20 materiales (tierra compactada, ripio fino y grueso, grava, barro, arena, asfalto, pasto, suelo de bosque, hojarasca, roca, turba, nieve) y los guarda en esta compu. Los próximos proyectos no vuelven a descargarlos.',
  libExp: 'Guarda toda la biblioteca en un .zip para pasársela a otra persona o a otra compu (por ejemplo, a Nicolás).',
  cacheClr: 'Borra las descargas guardadas de elevación e imágenes (no la biblioteca de materiales). Úsalo si la compu se queda sin espacio.',
  realTex: 'Texturas reales del terreno: pinta el terreno con el color real del suelo tomado de Sentinel-2 (imagen satelital europea de 10 m por píxel con licencia libre) y le suma el detalle de cada suelo. Donde cargaste una ortofoto propia, usa esa (mucho más detallada). La imagen de Esri del mapa no se puede usar dentro de la pista por su licencia.',
  orthoFile: 'Importar ortofoto: una foto aérea georreferenciada (GeoTIFF RGB), por ejemplo de un vuelo de dron o de un organismo público. Donde cubre, el terreno de la pista toma los colores de esa foto. Verificá su licencia antes de publicar la pista.',
  findAlt: 'Buscar caminos reales: con inicio y fin cargados, descarga los caminos del mapa en la zona y propone hasta 3 recorridos por caminos que existen (nunca une los puntos en línea recta). Con "Evitar rutas principales" prioriza caminos de tierra y huellas. Revisá las opciones sobre el satélite y hacé clic en la correcta.',
  avoidMain: 'Evitar rutas principales: al buscar caminos, penaliza mucho las rutas nacionales y principales para encontrar el camino alternativo de tierra.',
  demFile: 'Importar elevación: cargá un modelo de elevación en GeoTIFF (por ejemplo el MDE-Ar del IGN, de 30 m, o un relevamiento LiDAR o de dron). Donde cubre, tiene prioridad sobre el satélite. En "Fuentes de elevación y precisión" se ve la resolución y la precisión de cada fuente.',
  pfStats: 'Estadísticas del perfil y origen de cada altura: verde = GPS, azul = modelo propio, gris = satélite (interpolado), rosa = editado a mano.',
  traceMode: {
    pick: 'Calle por calle: tocá el camino donde largás y después cada cruce hasta el final. La app sigue la calle real del mapa entre un punto y otro, sin inventar el recorrido. Es la forma más precisa cuando el camino está en el mapa.',
    free: 'Línea libre: cada clic agrega un punto y el tramo va en línea recta de uno a otro. Sirve para caminos que no están en el mapa: marcalos sobre la foto satelital.',
    auto: 'Ruta automática: marcás solo largada y llegada y la app busca el camino más corto entre los dos. Rápido, pero puede elegir un recorrido distinto al del rally.',
  },
  undo: 'Deshacer punto: borra el último punto o cruce que marcaste.',
  clear: 'Borrar todo: empieza el recorrido de cero.',
  closed: 'Circuito cerrado: une el final con el comienzo (para circuitos). Para un tramo de rally dejalo destildado: queda punto a punto, con largada y llegada.',
  loadNet: 'Recargar calles: vuelve a descargar las calles de lo que ves en el mapa. Usalo si alguna calle no aparece o falló la descarga.',
  sideRoads: 'Caminos laterales: tildalo y hacé clic en las calles que salen del tramo o lo cruzan (quedan en naranja). Se generan en 3D unidas al camino, hasta donde llega el margen de terreno. Clic sobre una naranja para quitarla.',
  clearSide: 'Borrar laterales: quita todos los caminos laterales marcados.',
  freePts: 'Puntos libres: mientras está tildado, cada clic agrega un punto suelto aunque no haya calle. Ideal para huellas o partes del tramo que el mapa no tiene. (Ctrl+clic hace lo mismo sin tildarlo).',
  gpsFile: 'Importar GPS: cargá el video de una GoPro (trae el GPS adentro) o un archivo GPX/KML/CSV grabado con el celular. Arma el tramo exacto por donde pasaste.',
  stA: 'Coordenadas de largada: pegá latitud y longitud (por ejemplo copiadas de Google Maps) para ubicar el punto de largada.',
  stB: 'Coordenadas de llegada: pegá latitud y longitud del final del tramo.',
  goStage: 'Ir al tramo: centra el mapa en esas coordenadas y arma el recorrido entre largada y llegada por las calles del mapa.',
  drawRect: 'Dibujar zona: para modo mundo abierto. Marcás un rectángulo y se genera toda la zona con sus calles.',
  loadWays: 'Ver calles: muestra las calles que entran en la zona dibujada.',
  pickSpawn: 'Marcar salida: elegí dónde aparecen los autos en el mundo abierto.',
  tname: 'Nombre de la pista: es el nombre que aparece en Assetto Corsa y en la pancarta antes del control horario.',
  edgeFix: 'Relieve real junto al camino: la elevación del satélite mide la altura de las copas de los árboles, y eso arma paredones falsos al costado del camino en el bosque. Con esto activado, cerca del camino el terreno sigue la pendiente real de la ladera y solo se aparta de a poco; a partir de 30 m vuelve a la elevación del satélite.',
  gpsAlt: 'Altura del GPS: si cargaste el recorrido con 📍 Importar GPS (video GoPro o GPX con altura), las subidas y bajadas del camino salen del GPS en vez del satélite. En el bosque es mucho más fiel, porque el satélite mide la altura de las copas.',
  autoWidth: 'Ancho automático: mide el ancho real del camino en la foto satelital cada 10 m (el ripio claro contra el pasto o el bosque) y lo acota según el tipo de camino del mapa (huella, camino rural, ruta). Así un tramo angosto de bosque y una ruta ancha de estepa salen distintos. Donde no se puede medir, usa el ancho típico de ese tipo de camino.',
  width: 'Ancho del camino en metros (si el automático está activado, se usa solo donde no se puede medir). Un camino de ripio de tramo suele tener entre 5 y 7 m.',
  surface: 'Superficie del camino. Automática (recomendada) la decide tramo por tramo: lo que dice el mapa (pavimentado o no), el color del camino en la foto satelital (asfalto gris oscuro, tierra arcillosa marrón rojiza, ripio suelto claro) y el entorno. Cada piso tiene su agarre: asfalto 99%, ripio 80%, tierra arcillosa 74%, ripio suelto 70%. Se puede corregir por tramo en el editor.',
  lines: 'Líneas pintadas: agrega las líneas blancas (solo en asfalto).',
  autoMargin: 'Terreno automático: donde el camino va por bosque cerrado a los dos lados se generan solo ~50 m de terreno (los árboles tapan la vista) y en el campo abierto el margen completo. La pista pesa menos y carga más rápido.',
  margin: 'Margen de terreno: cuántos metros de campo se generan a cada lado del camino (como máximo). Más margen = más paisaje pero archivo más pesado.',
  hsmooth: 'Suavizado de alturas: alisa los saltos de la elevación del satélite para que el camino no tenga escalones falsos.',
  biome: 'Un solo ajuste para el ambiente: vegetación, época, color del suelo, tipo de ripio, piedras, cunetas y relieve del piso. Automático = lo decide el satélite tramo por tramo.',
  relief: 'Relieve del piso: pocos baches donde el suelo es firme; muchos baches, surcos de agua y piso blando donde es húmedo (según el satélite y las hondonadas). Morros suaves cada tanto. Está en la malla: el auto los pasa por encima y la suspensión los absorbe.',
  access: 'Entradas a propiedades y cruces de senderos: cortan la cuneta y dejan un paso de tierra. Se toman de OpenStreetMap y se agregan algunas donde el terreno es llano.',
  ditch: 'Cunetas: zanja en V con fondo de barro y agua, berma de piedras del lado del camino y contratalud del otro lado, que sube hasta el terreno real (o baja, si el camino va en terraplén). Automática: a los dos lados, más honda del lado del cerro, y sin cuneta donde el terreno cae fuerte.',
  rocks: 'Piedras al costado: cantidad de piedras en la banquina; las grandes tienen choque.',
  autobank: 'Peralte automático: inclina el camino en las curvas hasta ese máximo de grados. 0 = camino plano.',
  veg: 'Vegetación y suelos reales: usa el mapa y la foto satelital para poner bosque, pasto, agua, etc. donde realmente están.',
  treeHit: 'Árboles con choque: los troncos cerca del camino son obstáculos sólidos, como en la realidad.',
  forest: 'Tipo de bosque: automático elige según la altura; o forzá lengas/ñires (de hoja) o pinos.',
  treeClear: 'Distancia de los árboles al camino: cuántos metros libres quedan entre el borde del ripio y el monte.',
  density: 'Densidad de árboles: más alta se ve más tupido pero el archivo pesa más.',
  gravelStyle: 'Tipo de ripio: automático elige según la zona (bosque o estepa) con la foto satelital; o elegí uno fijo, como el ripio real de Aguas Blancas.',
  photoTrees: 'Árboles de fotos (experimental): usa árboles recortados de fotos reales. De cerca se ven como paneles; sirven para el fondo.',
  season: 'Época del año: con hojas (primavera/verano), lengas rojas y amarillas (otoño) o lengas peladas (invierno).',
  treeLean: 'Inclina las copas hacia el este, como quedan los árboles por el viento del oeste en Tierra del Fuego. La base y el choque no cambian.',
  castor: 'Castores: junto a arroyos, lagunas y mallines del mapa aparecen árboles muertos en pie, troncos caídos y claros. Nunca pegado al camino.',
  usnea: 'Barba de viejo: el liquen verde grisáceo que cuelga de las ramas de lengas y ñires. Solo visual, sin choque.',
  grassType: 'Pasto: automático lo toma del color real del suelo en el satélite; o forzá verde o seco patagónico.',
  customTex: 'Texturas propias: reemplazá cualquier textura por una foto tuya (ripio, cuneta, pasto, bosque…).',
  packList: 'Pack de texturas de otro tramo: la app reconoce cada archivo (detalle de ripio, de pasto, de tierra, colores base). Podés cambiar el uso de cada una con el menú. Quedan solo en tu compu.',
  mlDetail: 'Detalle fino de cerca: en Assetto Corsa el camino y los costados llevan una textura chica repetida cada ~1 m (shader multicapa de Kunos). Desmarcalo si en tu PC se ve raro.',
  snow: 'Nieve: cubre de nieve el terreno desde cierta altura, y opcionalmente el camino.',
  snowAlt: 'Altura desde la que hay nieve (metros sobre el nivel del mar).',
  snowRoad: 'Nieve también en el camino: baja mucho el agarre en esa parte.',
  res: 'Resolución del terreno: tamaño de cada cuadrito del terreno en metros. Más chico = más detalle (cauces, barrancas) pero más pesado.',
  zoom: 'Detalle de elevación: cuánto detalle de alturas se descarga. Alto es lo recomendado.',
  withSrc: 'Incluir archivos fuente: agrega el modelo en OBJ para retocarlo en Blender o KsEditor. No hace falta para jugar.',
  invertSpawn: 'Invertir dirección de salida: si en el juego los autos aparecen mirando para atrás, tildalo y volvé a exportar.',
  pits: 'Lugares de salida: cuántos autos pueden largar (para correr con amigos online).',
  rallyZones: 'Largada, llegada y controles: agrega la pancarta con el nombre, control horario 30 m antes de la largada, carteles A.PI.TU.R, reloj, llegada y control stop 30 m después. El cronómetro del juego corre de la largada a la llegada.',
  objects: 'Objetos reales: casas y estancias (del mapa y detectadas por los techos en el satélite), alambrados y tranqueras.',
  fences: 'Alambrados: automático los pone a los costados del camino en campo y estepa (no en el bosque) y alrededor de los cascos de estancia.',
  water: 'Ríos, arroyos y puentes: cava los cauces que están en el mapa, pone el agua y arma puentes con guardarraíl donde el camino cruza un río.',
  bridgeRamp: 'Rampas de los puentes: cuánto sube el camino para entrar al puente. Empinada es lo habitual en los caminos rurales; muy empinada puede hacer saltar el auto.',
  gen: 'Generar: arma el tramo en 3D con todo lo elegido. Después podés revisarlo en la vista 3D y editarlo.',
  zipBtn: 'Preparar ZIP: arma el archivo para Assetto Corsa. Después arrastralo a Content Manager para instalar la pista.',
  openViewer: 'Ver en 3D: abre la vista 3D del tramo generado.',
  saveProj: 'Guardar proyecto: descarga un archivo .pista.json con el recorrido y todas las ediciones, para seguir otro día o pasárselo a alguien.',
  openProj: 'Abrir proyecto: carga un archivo .pista.json guardado antes.',
  drive: 'Manejar / vista del auto: recorre el tramo a la altura del piloto para ver cómo queda.',
  editCurves: 'Editar curvas: arrastrá el camino en 3D para que coincida con la realidad (por ejemplo comparando con la foto satelital).',
  dragR: 'Radio de arrastre: cuántos metros de camino se mueven juntos al arrastrar una curva.',
  satBtn: 'Satélite: pone la foto satelital sobre el terreno para comparar el camino con el real.',
  closeViewer: 'Cerrar la vista 3D y volver al mapa.',
  profile: 'Perfil del camino: alturas a lo largo del tramo. Arrastrá para elegir una parte y editarla con las herramientas de abajo.',
  tRaise: 'Subir o bajar el camino en la parte elegida.', tSmooth: 'Suavizar las alturas en la parte elegida.', tBump: 'Agregar una loma.', tJump: 'Agregar un salto.', tPot: 'Agregar un pozo o compresión.',
  tWidth: 'Cambiar el ancho del camino en la parte elegida.', tBank: 'Cambiar el peralte en la parte elegida.', tSurf: 'Cambiar la superficie (barro, nieve, hielo, ripio suelto…) en la parte elegida: así hacés zonas resbaladizas.',
  showGrip: 'Mapa de agarre: pinta el tramo según el agarre y la velocidad posible en cada curva.',
  notes: 'Libro de notas: notas de ruta generadas automáticamente (curvas, crestas, puentes). Tocá una para ir a ese punto.',
  tApply: 'Aplicar la edición elegida.', tClearEd: 'Borrar todas las ediciones del camino.',
  search: 'Buscador: escribí un lugar o pegá coordenadas para ir ahí en el mapa.',
};
(function setupHelp() {
  const bar = document.getElementById('helpbar'); if (!bar) return;
  const def = bar.innerHTML;
  const textFor = el => {
    for (let n = el, k = 0; n && k < 6; n = n.parentElement, k++) {
      let id = n.id; if (!id && n.tagName === 'LABEL') { const inp = n.querySelector('[id]'); if (inp) id = inp.id; }
      const h = id && HELP[id];
      if (h) return typeof h === 'string' ? h : h[document.getElementById(id).value] || Object.values(h)[0];
      if (n.title && n.tagName !== 'ASIDE') return n.title;
    }
    return null;
  };
  const show = e => { const t = textFor(e.target); bar.innerHTML = t ? '<b>ℹ️</b> ' + t : def; };
  document.addEventListener('mouseover', show); document.addEventListener('focusin', show); document.addEventListener('touchstart', show, { passive: true });
  const tm = document.getElementById('traceMode'); if (tm) tm.addEventListener('change', () => { bar.innerHTML = '<b>ℹ️</b> ' + HELP.traceMode[tm.value]; });
})();

// ---------- Reconstrucción real: controles ----------
if ($('#findAlt')) $('#findAlt').onclick = () => findAlternatives().catch(e => setInfo('No se pudo buscar: ' + e.message));
if ($('#demFile')) $('#demFile').onchange = async ev => {
  for (const f of ev.target.files) {
    try { log(`Leyendo modelo de elevación ${f.name} (${(f.size / 1e6).toFixed(0)} MB)…`); await tick();
      const R = await readGeoTIFF(await f.arrayBuffer(), f.name); DEM.custom.push(R);
      log(`Elevación ${f.name}: ${R.W}×${R.H} píxeles de ${R.resM.toFixed(1)} m, ${R.crs.name}, ${Math.round(R.valid * 100)}% con datos. Se usa con prioridad donde cubre; volvé a generar la pista.`, 'ok');
    } catch (e) { log(`No se pudo leer ${f.name}: ${e.message}`, 'err'); }
  }
  ev.target.value = ''; S.base = null; renderElevSources();
};
renderElevSources();

if ($('#orthoFile')) $('#orthoFile').onchange = async ev => {
  for (const f of ev.target.files) {
    try { log(`Leyendo ortofoto ${f.name} (${(f.size / 1e6).toFixed(0)} MB)…`); await tick();
      const R = await readGeoTIFF(await f.arrayBuffer(), f.name); if (!R.rgbMode) throw new Error('no es una imagen RGB (para alturas usá "Importar elevación")');
      ORTHO.push(R); log(`Ortofoto ${f.name}: ${R.W}×${R.H} píxeles de ${R.resM < 1 ? (R.resM * 100).toFixed(0) + ' cm' : R.resM.toFixed(1) + ' m'}, ${R.crs.name}. Se usa con prioridad para las texturas del terreno; volvé a generar.`, 'ok');
    } catch (e) { log(`No se pudo leer ${f.name}: ${e.message}`, 'err'); }
  }
  ev.target.value = ''; renderImgSources();
};
function renderImgSources() {
  const el = $('#imgInfo'); if (!el) return;
  el.innerHTML = ['<b>Texturas</b> — todas internas de la app (y tu pack DDS, solo si lo activaste). No se descargan fotos ni ortofotos, y no se pueden subir imágenes.',
    '<b>Satélite (Esri World Imagery y Sentinel-2)</b> — solo para analizar: ancho del camino, tipo de piso, dónde hay bosque, bioma. Ningún píxel de esas imágenes entra en la pista.',
    '<b>Calles, agua, edificios</b> — OpenStreetMap. <b>Elevación</b> — Copernicus GLO-30 / Terrain Tiles o tu archivo de elevación.'].map(r => `<div style="margin:4px 0">• ${r}</div>`).join('');
}
renderImgSources();

// ---------- Biblioteca de materiales y caché: botones ----------
if ($('#libDl')) $('#libDl').onclick = async () => {
  const b = $('#libDl'); b.disabled = true;
  try { const bytes = await MATLIB.download((f, by) => { b.textContent = `Descargando… ${Math.round(f * 100)}% (${(by / 1e6).toFixed(0)} MB)`; });
    b.textContent = 'Biblioteca guardada'; log(`Biblioteca de materiales: guardada en esta compu (${(bytes / 1e6).toFixed(0)} MB nuevos). Se reutiliza en todos los proyectos.`, 'ok');
    MATLIB.cache.clear(); await MATLIB.apply(); if (S.result) refreshPreviewTextures(); }
  catch (e) { log('No se pudo descargar la biblioteca: ' + e.message, 'err'); b.textContent = 'Reintentar descarga'; }
  b.disabled = false; renderLibInfo();
};
if ($('#libExp')) $('#libExp').onclick = async () => { const blob = await MATLIB.exportZip(), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'biblioteca_materiales.zip'; a.click(); };
if ($('#libImp')) $('#libImp').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { const n = await MATLIB.importZip(f); log(`Biblioteca importada: ${n} materiales.`, 'ok'); await MATLIB.apply(); if (S.result) refreshPreviewTextures(); } catch (e) { log('No se pudo importar: ' + e.message, 'err'); } ev.target.value = ''; renderLibInfo(); };
if ($('#matSrc')) $('#matSrc').onchange = async () => { await photoReady; MATLIB.cache.clear();
  log((await MATLIB.apply()) ? 'Materiales: biblioteca libre. Volvé a generar para aplicarlo en toda la pista.' : 'Materiales: fotos de la app. Volvé a generar para aplicarlo en toda la pista.');
  if (S.result) refreshPreviewTextures(); renderLibInfo(); };
if ($('#cacheClr')) $('#cacheClr').onclick = async () => { await LOCAL.clear('tiles'); log('Caché de descargas (elevación e imágenes) vaciada. La biblioteca de materiales se conserva.', 'ok'); };
photoReady.then(async () => { try { await MATLIB.apply(); } catch (e) { } renderLibInfo(); });

// ---------- Coordenadas del punto donde está la cámara en el 3D (para abrir el mismo lugar en Google Earth / Street View) ----------
(function coordHud() {
  const host = document.getElementById('viewer3d'); if (!host) return;
  const hud = document.createElement('div'); hud.id = 'coordHud';
  hud.style.cssText = 'position:absolute;left:10px;bottom:136px;z-index:3;background:#0b1220c0;color:#e8eef7;font:11.5px system-ui;padding:3px 6px;border-radius:7px;display:none;gap:5px;align-items:center;flex-wrap:wrap;max-width:min(520px,calc(100% - 330px))';
  const st2 = document.createElement('style'); st2.textContent = '#coordHud .b{padding:2px 7px;font-size:11px}#coordHud a.b{color:#d6e6ff;text-decoration:none}#viewer.noprof #coordHud{bottom:10px!important}'; document.head.appendChild(st2);
  hud.innerHTML = '<span id="chTxt" style="font-variant-numeric:tabular-nums"></span><button class="b" id="chCopy" title="Copiar las coordenadas">Copiar</button><a class="b" id="chEarth" target="_blank" rel="noopener" title="Abrir este punto en Google Earth, mirando hacia donde mira la cámara">Google Earth</a><a class="b" id="chSV" target="_blank" rel="noopener" title="Abrir el Street View más cercano a este punto">Street View</a><a class="b" id="chMly" target="_blank" rel="noopener" title="Fotos libres de Mapillary cerca de este punto">Mapillary</a>';
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(hud); let txt = '';
  $('#chCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(txt.split(' ·')[0]); $('#chCopy').textContent = 'Copiado'; setTimeout(() => $('#chCopy').textContent = 'Copiar', 1200); };
  setInterval(() => {
    const R = S.result; if (!PV.camera || !R || !R.P || $('#viewer').style.display === 'none') { hud.style.display = 'none'; return; }
    const c = PV.camera.position, t = PV.controls ? PV.controls.target : c, [la, lo] = R.P.inv(c.x, -c.z);
    if (!isFinite(la)) return;
    const head = ((Math.atan2(t.x - c.x, -(t.z - c.z)) / D2R) + 360) % 360, alt = Math.round((R.h0 || 0) + c.y);
    let km = ''; if (R.res && R.res.C) { let bi = 0, bd = Infinity; for (let i = 0; i < R.res.C.length; i += 2) { const d = Math.hypot(R.res.C[i][0] - c.x, R.res.C[i][1] + c.z); if (d < bd) { bd = d; bi = i; } } if (bd < 60) km = ` · km ${(R.res.dist[bi] / 1000).toFixed(2)}`; }
    txt = `${la.toFixed(6)}, ${lo.toFixed(6)} · ${alt} m${km}`; $('#chTxt').textContent = '📍 ' + txt;
    $('#chEarth').href = `https://earth.google.com/web/@${la.toFixed(6)},${lo.toFixed(6)},${alt}a,120d,35y,${head.toFixed(0)}h,78t,0r`;
    $('#chSV').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)},${lo.toFixed(6)}&heading=${head.toFixed(0)}`;
    $('#chMly').href = `https://www.mapillary.com/app/?lat=${la.toFixed(6)}&lng=${lo.toFixed(6)}&z=18`;
    hud.style.display = 'flex';
  }, 400);
})();


// ---------- Versión: qué compilación es esta y si es la última publicada en GitHub ----------
const BUILD = /*BUILD*/null; // 13/12 (SEG-06): el build mete los datos reales; quedaba fijo el del 25/11 desde 65063f3
const VER = {
  repo: 'lucasbarria/generador-de-pistas',
  set(state, txt, cls) { const el = $('#verInfo'); if (!el) return; const b = BUILD || {}; const dt = b.date ? new Date(b.date).toLocaleString() : '?';
    el.innerHTML = `<b>Versión ${b.version || 'sin datos'}</b> · compilada ${dt}${b.commit ? ` · commit <a href="https://github.com/${this.repo}/commit/${b.commit}" target="_blank">${b.commit.slice(0, 7)}</a>` : ''}<br><span class="vst ${cls || ''}">${state}</span>${txt ? ' · ' + txt : ''} <a href="#" id="verRe">comprobar</a>`;
    $('#verRe').onclick = ev => { ev.preventDefault(); this.check(true); }; },
  async check(force) {
    if (!BUILD) { this.set('Versión local diferente de GitHub', 'esta copia no tiene datos de compilación', 'warn'); return; }
    this.set('Comprobando con GitHub…');
    try {
      const key = 'verCheck', cached = !force && JSON.parse(sessionStorage.getItem(key) || 'null');
      let gh = cached && Date.now() - cached.t < 10 * 60e3 ? cached.gh : null;
      if (!gh) {
        const lista = await fetchT(`https://api.github.com/repos/${this.repo}/commits?path=version.json&per_page=1`, { cache: 'no-store', leer: c => { if (!c.ok) throw new Error('GitHub ' + c.status); return c.json(); } });
        const j = lista[0], v = await fetchT(`https://raw.githubusercontent.com/${this.repo}/${j.sha}/version.json`, { cache: 'no-store', leer: r => r.json() });
        gh = { sha: j.sha, date: j.commit.committer.date, id: v.id }; sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), gh }));
      }
      // lo que sirve ahora GitHub Pages (por si esta pestaña quedó abierta con una versión anterior)
      let served = null; if (/github\.io$/.test(location.hostname)) { try { served = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) { } }
      const when = new Date(gh.date).toLocaleString();
      if (gh.id === BUILD.id) { BUILD.commit = gh.sha; this.set('Actualizado', `es el último commit de GitHub (${when})${served && served.id !== BUILD.id ? ' · Pages todavía publica otra copia' : ''}`, 'ok'); }
      else if (new Date(gh.date) > new Date(BUILD.date)) this.set('Hay una nueva versión disponible', `commit ${gh.sha.slice(0, 7)} del ${when}${served && served.id === gh.id ? ' — recargá la página (Ctrl+F5)' : ' — GitHub Pages puede tardar 1–2 min en publicarla'}`, 'warn');
      else this.set('Versión local diferente de GitHub', `el último commit (${gh.sha.slice(0, 7)}, ${when}) no coincide con esta copia`, 'warn');
    } catch (e) { this.set('No se pudo comprobar la conexión con GitHub', 'no se sabe si está actualizada', 'err'); }
  },
};
VER.check();
if (typeof window !== 'undefined') window.__APP_READY__ = true;
