// ---------- M6 (integración, modo A): eje local de un .pista.json REAL del generador ----------
// Módulo puro (navegador: window.M6PISTAJSON; Node: require). El .pista.json guarda el recorrido en lat/lon
// (pick.path con claves de la grilla del mapa o «f:lat,lon», o wps), no en metros. Para que el importador
// (m6_importador.ejeDeProyecto) use el eje del proyecto, acá se calcula `eje_local_m` con LA MISMA proyección que
// usa app.js al generar (fetchBase):
//   - recorrido = pick.path.map(keyLL) (+ el primer punto al final si es circuito cerrado), como drawTrace/setRouteGeom;
//   - centro = mitad de la caja lat/lon del recorrido (el margen que suma fetchBase es simétrico: no mueve el centro);
//   - Core.makeProj(lat0, lon0).fwd(lat, lon) → [x este, y norte] en metros.
// Las alturas no se toman del proyecto: el importador las completa con la calzada del KN5.
// Límites honestos: el modo «Ruta automática» guarda solo los puntos de paso (el camino lo calculó OSRM y no queda en
// el proyecto): ahí no se puede reconstruir el eje exacto y se devuelve null con el motivo. Ver docs/m6/LIMITACIONES.md.
(function (G) {
  'use strict';
  // mismas constantes que app.js (TZ, EXT, WORLD, g2ll) y que core.js (radio de makeProj)
  const TZ = 14, EXT = 4096, WORLD = 2 ** TZ * EXT, R = 6378137, D2R = Math.PI / 180;
  const MAX_PUNTOS = 200000;
  const g2ll = (gx, gy) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * gy / WORLD))) * 180 / Math.PI, gx / WORLD * 360 - 180];
  function makeProj(lat0, lon0) { const kx = Math.cos(lat0 * D2R) * R * D2R, ky = R * D2R; return { fwd: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky], inv: (x, y) => [lat0 + y / ky, lon0 + x / kx] }; }
  // clave del trazado → [lat, lon] (igual que keyLL de app.js sin la red cargada)
  function claveLL(k) {
    if (typeof k !== 'string') return null;
    const a = (k.startsWith('f:') ? k.slice(2) : k).split(',').map(Number);
    if (a.length !== 2 || !a.every(Number.isFinite)) return null;
    return k.startsWith('f:') ? a : g2ll(a[0], a[1]);
  }
  const valido = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

  // recorrido lat/lon del proyecto: { geom, fuente } o { geom: null, motivo }
  function recorrido(j, opts) {
    const o = opts || {}, keyLL = o.keyLL || claveLL, inp = (j && j.inputs) || {};
    if (!j || j.mode === 'area') return { geom: null, motivo: 'proyecto de zona abierta: no tiene un eje de camino' };
    const modo = inp.traceMode || 'pick';
    const path = j.pick && Array.isArray(j.pick.path) ? j.pick.path : [];
    if (modo === 'pick' && path.length > 1) {
      if (path.length > MAX_PUNTOS) return { geom: null, motivo: 'recorrido demasiado largo' };
      const geom = path.map(keyLL);
      if (!geom.every(valido)) return { geom: null, motivo: 'el recorrido tiene claves ilegibles' };
      const cerrado = (inp.closed === true || inp.closed === 'true') && geom.length > 2;
      return { geom: cerrado ? geom.concat([geom[0]]) : geom, fuente: 'pick.path', cerrado };
    }
    const wps = Array.isArray(j.wps) ? j.wps : [];
    if (modo === 'free' && wps.length > 1) {
      if (!wps.every(valido)) return { geom: null, motivo: 'puntos del recorrido ilegibles' };
      return { geom: wps.map(p => [+p[0], +p[1]]), fuente: 'wps (línea libre)' };
    }
    if (modo === 'auto') return { geom: null, motivo: 'Ruta automática: el proyecto guarda solo los puntos de paso; el camino lo trazó el ruteador y no quedó guardado' };
    return { geom: null, motivo: 'el proyecto no tiene un recorrido marcado' };
  }

  // eje local en metros con la proyección del generador: { puntos: [[x, y]], lat0, lon0, fuente } o { puntos: null, motivo }
  function ejeLocal(j, opts) {
    const o = opts || {}, r = recorrido(j, o);
    if (!r.geom) return { puntos: null, motivo: r.motivo };
    let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
    for (const p of r.geom) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }
    const lat0 = (s + n) / 2, lon0 = (w + e) / 2, P = (o.makeProj || makeProj)(lat0, lon0);
    const puntos = [];
    for (const p of r.geom) { const q = P.fwd(p[0], p[1]); const u = puntos[puntos.length - 1]; if (!u || Math.hypot(q[0] - u[0], q[1] - u[1]) > 1e-3) puntos.push([+q[0].toFixed(4), +q[1].toFixed(4)]); }
    if (puntos.length < 2) return { puntos: null, motivo: 'recorrido de un solo punto' };
    return { puntos, lat0, lon0, fuente: r.fuente };
  }

  // Recorre los archivos de la carpeta y, en el .pista.json del generador que no trae el eje en metros, agrega
  // `eje_local_m` (calculado acá). No toca el archivo del usuario: devuelve una lista nueva con el texto cambiado.
  // → { archivos, notas: [texto] }
  function prepararArchivos(archivos, opts) {
    const notas = [], dec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
    const out = (archivos || []).map(a => {
      if (!/\.pista\.json$/i.test(String(a.ruta || ''))) return a;
      let t = a.texto != null ? String(a.texto) : (a.bytes && dec && a.bytes.length < 64 * 1048576 ? dec.decode(a.bytes) : null);
      if (t == null) return a;
      let j; try { j = JSON.parse(t); } catch (e) { notas.push(`${a.ruta}: no es JSON válido (${e.message})`); return a; }
      if (!j || j.app !== 'generador-de-pistas') return a;
      if (Array.isArray(j.eje_local_m) || (j.m6_fixture && Array.isArray(j.m6_fixture.polilinea_local_m))) return a;
      const r = ejeLocal(j, opts);
      if (!r.puntos) { notas.push(`${a.ruta}: no se pudo calcular el eje en metros (${r.motivo}); se reconstruye desde el KN5`); return a; }
      j.eje_local_m = r.puntos;
      j.eje_local_info = { lat0: r.lat0, lon0: r.lon0, fuente: r.fuente, calculadoPor: 'm6_pistajson (proyección de app.js)' };
      notas.push(`${a.ruta}: eje calculado desde ${r.fuente} (${r.puntos.length} puntos, proyección del generador centrada en ${r.lat0.toFixed(5)}, ${r.lon0.toFixed(5)})`);
      return { ruta: a.ruta, texto: JSON.stringify(j) };
    });
    return { archivos: out, notas };
  }

  const API = { WORLD, g2ll, claveLL, makeProj, recorrido, ejeLocal, prepararArchivos };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6PISTAJSON = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
