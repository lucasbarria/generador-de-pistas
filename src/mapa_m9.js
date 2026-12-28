// UX M9 (22/12/2026): pantalla principal. El mapa ocupa la pantalla y al costado hay un panel con lo necesario: recorrido, nombre,
// tipo de camino, nieve, variante y Generar. Todo lo demás está en Experto (ui_v2.js), a un clic.
//
// No es otro motor ni otro grafo: usa G.nodes/G.edges/G.adj/G.path, candidates(), followRoad(), virtualAt(), dijkstra() y drawTrace() de
// app.js. El recorrido se guarda como siempre (pick.path/steps/virtual), así que con el mismo recorrido y los mismos controles la pista
// sale igual. Los controles que se ven acá son los de siempre: se MUEVEN al panel y vuelven a su lugar en Experto (nunca se clonan).
//
// Regla: Generar nunca inventa un recorrido. La ruta entre dos puntos (OSRM), «seguir hasta acá» (calles cargadas) y el tramo automático
// por kilómetros son PROPUESTAS: se dibujan punteadas y no son el recorrido hasta que el usuario las acepta.
//
// Parte pura (node: tests/ux_m9_mapa.test.js): previa, giro, alternativas, recortar, estadoGenerar, coberturaGPS, nombreAuto.
'use strict';
(function (W) {
  const enNode = typeof module !== 'undefined' && module.exports;
  const TA = enNode ? require('./trazado_auto.js') : W.TRAZADO_AUTO, INI = enNode ? require('./inicio_m8.js') : W.INICIO_M8;
  const LETRAS = 'ABCDEFGH', RUMBOS = ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'];
  const metros = (a, b) => TA.haversine(a, b);
  const rumbo = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
  const giro = (h0, h1) => ((h1 - h0 + 540) % 360) - 180; // −180…180; positivo = derecha
  const textoGiro = d => Math.abs(d) < 30 ? 'Derecho' : Math.abs(d) > 150 ? 'Volver para atrás' : d > 0 ? 'Derecha' : 'Izquierda';
  const textoRumbo = h => 'Hacia el ' + RUMBOS[Math.round(h / 45) % 8];
  const textoDist = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',') + ' km';
  // rumbo medido sobre los primeros `m` metros de una línea (un vértice pegado al cruce no lo tuerce)
  function rumboInicial(pts, m = 25) { let d = 0; for (let i = 1; i < pts.length; i++) { d += metros(pts[i - 1], pts[i]); if (d >= m || i === pts.length - 1) return rumbo(pts[0], pts[i]); } return 0; }

  // Desde el nodo `desde` por la calle `eid`, hasta el próximo cruce (sin bajar nada): lo mismo que después recorre followRoad().
  // fin: 'cruce' | 'fin' (se termina la calle) | 'sigue' (borde de lo descargado) | 'largada' (vuelve al inicio)
  function previa(g, desde, eid, meta) {
    const keys = [desde], pts = [], usados = new Set(); let nodo = desde, id = eid, m = 0, tierra = 0, asf = 0, fin = 'cruce';
    for (let k = 0; k < 400; k++) {
      const e = g.edges.get(id); if (!e) break; usados.add(id);
      const inv = e.a !== nodo, kk = inv ? e.keys.slice().reverse() : e.keys, pp = inv ? e.pts.slice().reverse() : e.pts; let l = 0;
      if (!pts.length) pts.push(pp[0]); for (let i = 1; i < pp.length; i++) { l += metros(pp[i - 1], pp[i]); keys.push(kk[i]); pts.push(pp[i]); }
      m += l; if (e.info && e.info.unpaved) tierra += l; else if (e.info && e.info.paved) asf += l; nodo = inv ? e.a : e.b;
      if (nodo === meta) { fin = 'largada'; break; }
      const adj = g.adj.get(nodo) || [];
      if (adj.length === 1) { fin = nodo.includes('.') ? 'sigue' : 'fin'; break; } // en el borde de una tesela el extremo tiene decimales (igual que followRoad)
      if (adj.length !== 2) break;
      const sig = adj.find(x => x !== id); if (!sig || usados.has(sig)) { fin = 'fin'; break; } id = sig;
    }
    return { id: eid, keys, pts, m, tierra, asf, fin };
  }
  // Alternativas en la punta del recorrido, de izquierda a derecha. llegada: puntos del recorrido (para saber de dónde se viene).
  function alternativas(g, ids, punta, meta, recorrido) {
    const n = recorrido.length; let h0 = null; if (n > 1) h0 = (rumboInicial(recorrido.slice(-40).reverse()) + 180) % 360;
    let out = ids.map(id => { const p = previa(g, punta, id, meta), h = rumboInicial(p.pts), d = h0 == null ? null : giro(h0, h); return Object.assign(p, { rumbo: h, giro: d, texto: d == null ? textoRumbo(h) : textoGiro(d) }); });
    if (h0 != null && out.length > 1) { const sinVuelta = out.filter(a => Math.abs(a.giro) < 165); if (sinVuelta.length) out = sinVuelta; } // después de puntos libres el grafo no sabe de dónde se viene
    if (h0 != null && out.length === 1 && Math.abs(out[0].giro) < 165) out[0].texto = 'Seguir por este camino';
    out.sort((a, b) => (a.giro == null ? a.rumbo - b.rumbo : a.giro - b.giro));
    return out.slice(0, LETRAS.length).map((a, i) => Object.assign(a, { letra: LETRAS[i], piso: a.tierra > a.m * 0.5 ? 'tierra' : a.asf > a.m * 0.5 ? 'asfalto' : 'piso sin dato', detalle: { cruce: ' hasta el próximo cruce', fin: ' y se termina', sigue: ' o más', largada: ' y vuelve a la largada' }[a.fin] }));
  }
  // Punto de una línea más cercano a P. proy: [lat,lon] → {x,y} (píxeles). Devuelve { i, t, d, ll } con el punto entre i e i+1.
  function enLinea(pts, P, proy) {
    let best = null; let A = pts.length ? proy(pts[0]) : null;
    for (let i = 0; i + 1 < pts.length; i++) { const B = proy(pts[i + 1]), vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((P.x - A.x) * vx + (P.y - A.y) * vy) / L2)), d = Math.hypot(A.x + vx * t - P.x, A.y + vy * t - P.y);
      if (!best || d < best.d) best = { i, t, d, ll: [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t] }; A = B; }
    return best;
  }
  // Recorta el recorrido en el punto K (clave), que cae entre path[i] y path[i+1]. lado: 'llegada' deja lo de antes; 'largada', lo de después.
  function recortar(path, steps, i, K, lado) {
    if (lado === 'llegada') { const p = path.slice(0, i + 1); if (p[p.length - 1] !== K) p.push(K); return { path: p, steps: steps.filter(s => s < p.length) }; }
    const resto = path.slice(i + 1); if (resto[0] !== K) resto.unshift(K); const corr = path.length - resto.length;
    return { path: resto, steps: [0, ...steps.map(s => s - corr).filter(s => s > 0 && s < resto.length)] };
  }
  function estadoGenerar(x) {
    if (x.ocupado) return { ok: false, motivo: 'Esperá: se está buscando el camino.' };
    if (x.propuesta) return { ok: false, motivo: 'Hay una propuesta en el mapa: aceptala o descartala.' };
    if (!x.hay) return { ok: false, motivo: x.puntos === 1 ? 'Falta elegir por dónde sigue el tramo.' : 'Falta el recorrido: marcá la largada en el mapa.' };
    if (x.km > x.maxKm) return { ok: false, motivo: `El recorrido mide ${x.km.toFixed(1).replace('.', ',')} km y el máximo es ${x.maxKm} km. Acortalo.` };
    return { ok: true, motivo: x.km > x.avisoKm ? `Más de ${x.avisoKm} km: los costados salen con menos detalle y tarda más.` : '' };
  }
  // Parte del recorrido (0…1) que pasa a menos de 25 m de un punto con altura: la misma regla que usa la generación (más de 20 puntos).
  function coberturaGPS(geom, track) {
    const T0 = (track || []).filter(p => isFinite(p[2]) && p[2] !== 0); if (T0.length <= 20) return { alturas: T0.length, parte: 0 };
    const k = Math.cos(T0[0][0] * Math.PI / 180) * 111320, xy = p => [p[1] * k, p[0] * 111320], C = 25, grid = new Map();
    for (const p of T0) { const q = xy(p), c = Math.floor(q[0] / C) + ',' + Math.floor(q[1] / C); (grid.get(c) || grid.set(c, []).get(c)).push(q); }
    let n = 0, si = 0;
    for (let i = 1; i < geom.length; i++) { const A = xy(geom[i - 1]), B = xy(geom[i]), L = Math.hypot(B[0] - A[0], B[1] - A[1]), pasos = Math.max(1, Math.ceil(L / 20));
      for (let j = 0; j < pasos; j++) { const x = A[0] + (B[0] - A[0]) * j / pasos, y = A[1] + (B[1] - A[1]) * j / pasos, cx = Math.floor(x / C), cy = Math.floor(y / C); n++; let ok = false;
        for (let a = -1; a <= 1 && !ok; a++) for (let b = -1; b <= 1 && !ok; b++) for (const q of grid.get((cx + a) + ',' + (cy + b)) || []) if (Math.hypot(q[0] - x, q[1] - y) < C) { ok = true; break; } if (ok) si++; } }
    return { alturas: T0.length, parte: n ? si / n : 0 };
  }
  const nombreAuto = (km, pisoNombre, nieve) => `Tramo ${km.toFixed(1).replace('.', ',').replace(/,0$/, '')} km${pisoNombre ? ' ' + pisoNombre.toLowerCase() : ''}${nieve ? ' con nieve' : ''}`;
  const TEXTO_GPS = 'Aporta alturas medidas cuando el recorrido coincide con el tramo. No cambia el trazado que elegiste en el mapa.';
  const PURO = { rumbo, giro, textoGiro, textoRumbo, textoDist, rumboInicial, previa, alternativas, enLinea, recortar, estadoGenerar, coberturaGPS, nombreAuto, TEXTO_GPS, LETRAS };
  if (enNode) { module.exports = PURO; return; }
  W.M9 = { ...PURO, activo: () => false };
  if (typeof document === 'undefined') return;
  const q = new URLSearchParams(location.search); if (q.get('inicio') === '0') return; // la app de siempre, sin esta pantalla

  // ------------------------------------------------------------------ interfaz ------------------------------------------------------
  const $id = id => document.getElementById(id), UI = INI.ui, COL = ['#00d4ff', '#ff5ad1', '#ff8a3d', '#b794ff', '#4ade80', '#f87171', '#f5f5f5', '#93c5fd'];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let exp = false, herr = null, ocupado = false, prop = null, listo = false, nuevo = true, aplicado = false, hist = [], rehacer = [], firmaUlt = '', capa = null, alts = [], sel = { piso: INI.PISO_DEFECTO, nieve: INI.NIEVE_DEFECTO }, avisoT = null, gpsClave = '', semilla = 0, generando = false;
  const css = `
body.m9-on aside>*:not(#m9),body.m9-on #v2tabs{display:none!important}body:not(.m9-on) #m9{display:none!important}body.m9-on aside{padding-bottom:0}
#m9{padding:0;border:0;display:flex!important;flex-direction:column;min-height:100%}
#m9 .m9b{padding:14px 18px;border-bottom:1px solid var(--line)}#m9 h2{margin:0 0 8px}
#m9 .m9top{padding:10px 18px 0}#m9 .m9top h1{font-size:18px}
#m9 [data-prest=archivo] section{padding:0!important;border:0;margin:6px 0 0}#m9 [data-prest=archivo] .b{font-size:13px}#m9 [data-prest=archivo] label.b{display:inline-flex;align-items:center;padding:8px 12px;border:1px solid var(--line);background:#1f242a;border-radius:7px}#m9 #saveProjArq2,#m9 #zonaBanner{display:none!important}
#m9 #recover{padding:10px 18px}#m9est{font-size:18px;font-weight:600;line-height:1.25}#m9det{color:#cfd4d9;font-size:13.5px;margin:4px 0 0}
#m9msg{margin:8px 0 0;padding:8px 10px;border-radius:7px;background:#3a3216;font-size:13px}#m9msg:empty{display:none}#m9msg.err{background:#5b1f1f}
.m9alts{display:grid;gap:6px;margin:10px 0 0}.m9alt{display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 10px;text-align:left;border:1px solid var(--line);border-left:5px solid var(--c);border-radius:8px;background:#1c2025;color:var(--txt);cursor:pointer;font:inherit}
.m9alt:hover,.m9alt:focus-visible{background:#262c33}.m9alt b{display:inline-flex;width:24px;height:24px;border-radius:50%;align-items:center;justify-content:center;background:var(--c);color:#111;flex:0 0 auto}.m9alt small{color:var(--mut);display:block}
#m9km{font:700 22px 'Barlow Condensed',sans-serif;color:var(--acc)}#m9 .row{margin:10px 0 0;gap:6px}#m9 .m9ops .b{padding:8px 10px;font-size:13px}#m9 button.b,#m9 label.b{min-height:38px}
#m9 .prim{background:#2d6cdf;border-color:#2d6cdf;color:#fff}#m9 details{margin-top:10px}#m9 summary{cursor:pointer;color:#cfd4d9;font-size:13.5px;padding:4px 0}
#m9prop{margin-top:10px;padding:10px 12px;border:1px dashed #00d4ff;border-radius:8px;font-size:13.5px}#m9prop[hidden]{display:none}
#m9 label.f{grid-template-columns:1fr;gap:4px;margin:0 0 10px}#m9 [data-prest=variante] label.f{grid-template-columns:1fr 110px;margin:12px 0 0}
#m9 .pisos{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}#m9 .piso{border:2px solid #2b3038;border-radius:8px;background:#1d2128;color:#eee;cursor:pointer;padding:0 0 5px;overflow:hidden;font:inherit;font-size:13px}#m9 .piso .m{height:34px;background-size:cover;background-position:center;margin-bottom:4px}
#m9 [aria-checked=true].piso{border-color:var(--acc)}#m9 .nieve{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}#m9 .nieve button{padding:9px 14px;background:#1d2128;color:#ddd;border:0;cursor:pointer;font:inherit}#m9 .nieve [aria-checked=true]{background:var(--acc);color:#111;font-weight:600}
#m9 .et{font-size:13.5px;color:#cfd4d9;margin:0 0 5px}#m9 .kms{display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:6px}#m9 .kms input{width:64px}
#m9pie{position:sticky;bottom:0;z-index:7;background:var(--panel);border-top:1px solid var(--line);padding:10px 18px 12px}#m9gen{width:100%;min-height:48px;border:0;border-radius:9px;background:var(--acc);color:#111;font:700 19px 'Barlow Condensed',sans-serif;letter-spacing:1px;text-transform:uppercase;cursor:pointer}#m9gen:disabled{opacity:.4;cursor:not-allowed}
#m9mot{font-size:13px;color:#f0c36a;margin:6px 0 0;min-height:1.3em}#m9otros{display:flex;gap:16px;flex-wrap:wrap;padding:12px 18px;font-size:13px;margin-top:auto}#m9 .lk{background:none;border:0;color:#9ecbff;text-decoration:underline;cursor:pointer;padding:6px 0;font:inherit}
.m9pin{display:flex;align-items:center;justify-content:center;width:44px;height:44px;cursor:pointer}.m9pin i{display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;border:2px solid #111;color:#111;font:700 15px Inter,sans-serif;box-shadow:0 2px 6px #000a}
.m9fl{font:700 11px Inter,sans-serif;color:#111;padding:3px 7px;border-radius:5px;border:2px solid #111;white-space:nowrap;box-shadow:0 1px 4px #0008;width:max-content}
.m9pop{display:grid;gap:6px;min-width:170px}.m9pop button{min-height:42px;border:1px solid #bbb;border-radius:7px;background:#f4f4f4;color:#111;font:600 14px Inter,sans-serif;cursor:pointer}
#m9resT{font-size:18px;font-weight:600}#m9resD{margin:4px 0 0}#m9 .m9tres{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}#m9 .m9tres .b{min-height:46px;padding:8px 4px;font-weight:600}#m9 .m9tres .b[aria-pressed=true],#m9 .m9tres .b[aria-expanded=true]{border-color:var(--acc);color:var(--acc)}
#m9 .m9card{margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-radius:8px}#m9 .m9card[hidden],#m9res [hidden]{display:none!important}#m9revT{font-weight:600}#m9revT.bien{color:#6ee7a0}#m9revT.revisar{color:#f0c36a}#m9pasos{align-items:center}#m9secs{max-height:44vh;overflow:auto;margin-top:6px}
#m9secs button{display:block;width:100%;min-height:44px;text-align:left;margin:0 0 5px;padding:6px 10px;border:1px solid var(--line);border-left:4px solid #f0c36a;border-radius:7px;background:#1c2025;color:var(--txt);font:inherit;font-size:13.5px;cursor:pointer}#m9secs button.on{background:#2c3440;border-color:#ffd200}#m9secs small{color:var(--mut);display:block}#m9bajC #prog{position:static}#m9bajP{width:100%;margin:8px 0 0}#m9bajC #zipBtn,#m9bajC #dl{width:100%;margin-top:8px;box-sizing:border-box;text-align:center}#m9bajC.listo #zipBtn{opacity:.75}
body.m9-on.m9-3d #m9 .m9b:not(#m9res),body.m9-on.m9-3d #m9otros,body.m9-on.m9-3d:not(.m9-viejo) #m9pie{display:none!important}body.m9-3d #m9ver{display:none}
@media(max-width:800px){body.m9-on.m9-3d aside{height:auto!important;max-height:42vh}body.m9-on.m9-3d #mapwrap{flex:1 1 0}body.m9-on.m9-3d .m9top{display:none}body.m9-on.m9-3d #m9{min-height:0}body.m9-3d.m9-edita #m9resT,body.m9-3d.m9-edita #m9resD{display:none}body.m9-3d.m9-edita #m9 .m9tres{margin:0}body.m9-3d.m9-paso #m9secs,body.m9-3d.m9-paso #m9revN,body.m9-3d.m9-paso #m9revD{display:none}body.m9-3d.m9-edita #m9res{padding:6px 10px}}
@media(max-width:800px){body.m9-on #app{padding-top:0!important}body.m9-on #mapwrap{display:flex!important;flex:1 1 54%;min-height:0}body.m9-on aside{height:46vh!important;min-height:0!important;display:flex!important}#m9 button.b,#m9 label.b,#m9 .nieve button{min-height:44px}#m9 .m9top{padding:4px 14px 0}#m9 .m9b{padding:10px 14px}#m9pie{padding:8px 14px}#m9 .m9top h1{display:none}}`;
  const HTML = `<div class="m9top"><button type="button" id="m9patIr" title="Identidad patagónica: tres pistas listas para bajar">Probar en Assetto Corsa</button><h1>Generador de <span>Pistas</span></h1><span data-prest="archivo"></span></div><div data-prest="recuperar"></div>
<div class="m9b" id="m9res" hidden><div id="m9resT" role="status"></div><p id="m9resD" class="mut"></p><div class="m9tres"><button type="button" class="b" id="m9edi" aria-pressed="false">✏️ Editar</button><button type="button" class="b" id="m9rev" aria-expanded="false" aria-controls="m9revC">✓ Revisar</button><button type="button" class="b" id="m9baj" aria-expanded="false" aria-controls="m9bajC">⬇ Descargar</button></div>
<button type="button" class="lk" id="m9ver">Ver en 3D</button>
<div id="m9revC" class="m9card" hidden><div id="m9revT" role="status"></div><div id="m9revN" class="mut"></div><div id="m9pasos" class="row" hidden><button type="button" class="b" id="m9ant" aria-label="Sector anterior">◀</button><span id="m9pasoT"></span><button type="button" class="b" id="m9sig" aria-label="Sector siguiente">▶</button></div><div id="m9secs"></div><button type="button" class="b" id="m9rev2" hidden>Revisar de nuevo</button><details id="m9revD" hidden><summary>Ver detalle</summary><div data-prest="valOut"></div></details></div>
<div id="m9bajC" class="m9card" hidden><div id="m9bajT" role="status"></div><progress id="m9bajP" hidden></progress><div id="m9bajQ" class="row" hidden></div><div data-prest="zip"></div></div></div>
<div class="m9b"><h2>Recorrido</h2><div id="m9est" aria-live="polite"></div><p id="m9det"></p><div id="m9acc" class="row"></div><div id="m9alts" class="m9alts" role="group" aria-label="Por dónde sigue el tramo"></div><div id="m9prop" hidden></div><div id="m9msg" role="status"></div>
<div id="m9km" style="margin-top:8px"></div><div class="row m9ops"><button type="button" class="b" id="m9des" title="Ctrl+Z">↶ Deshacer</button><button type="button" class="b" id="m9reh" title="Rehacer (Ctrl+Y)" aria-label="Rehacer">↷</button><button type="button" class="b" id="m9fin">🏁 Terminar acá</button><button type="button" class="b" id="m9bor">Borrar</button></div>
<details id="m9ayu"><summary>Otras formas de marcarlo</summary><div class="row"><button type="button" class="b" id="m9osrm">Proponer la ruta entre dos puntos</button><button type="button" class="b" id="m9lib">Dibujar sin calles</button></div>
<div style="margin-top:12px"><div class="et">Proponer un tramo por kilómetros</div><div class="mut">Lo traza la app: no sigue caminos reales. Lo ves en el mapa antes de aceptarlo.</div><div class="kms">${[5, 10, 20, 40, 50].map(k => `<button type="button" class="b" data-km="${k}">${k} km</button>`).join('')}<input id="m9kmIn" inputmode="decimal" placeholder="otro" aria-label="Otra cantidad de kilómetros"><button type="button" class="b" id="m9auto">Proponer</button></div></div></details>
<details id="m9gps"><summary>GPS de referencia (opcional)</summary><div class="mut">${TEXTO_GPS}</div><div data-prest="gps"></div><div id="m9gpsT" class="mut" role="status"></div></details></div>
<div class="m9b"><h2>Pista</h2><div data-prest="nombre"></div><div class="et" id="m9pisoT">Tipo de camino</div><div class="pisos" role="radiogroup" aria-labelledby="m9pisoT"></div><div id="m9pisoN" class="mut" style="margin-top:4px"></div>
<div class="et" style="margin-top:12px">Nieve</div><div class="nieve" role="radiogroup" aria-label="Nieve"><button type="button" role="radio" data-nieve="0">Sin nieve</button><button type="button" role="radio" data-nieve="1">Con nieve</button></div><div data-prest="variante"></div></div>
<details class="m9b" id="m9pat"><summary>Identidad patagónica — Probar en Assetto Corsa</summary><div data-prest="pat"></div></details><div id="m9otros"><button type="button" class="lk" id="m9nue">Tramo nuevo</button><button type="button" class="lk" id="m9kn5">Modificar una pista existente</button><button type="button" class="lk" id="m9exp">Experto</button></div><div data-prest="m6" hidden></div>
<div id="m9pie"><button type="button" id="m9gen">Generar</button><div id="m9mot" role="status"></div></div>`;

  // ---- controles prestados: el nodo original se muda al panel y vuelve a su lugar en Experto ----
  const PREST = [['archivo', () => cerca('saveProj', 'section')], ['recuperar', () => $id('recover')], ['valOut', () => $id('valOut')], ['zip', () => $id('zipBtn')], ['zip', () => $id('dl')], ['zip', () => $id('prog')],
    ['gps', () => cerca('gpsRef', '.row')], ['nombre', () => cerca('tname', 'label')], ['variante', () => cerca('variante', 'label')], ['m6', () => $id('m6Seccion')], ['pat', () => $id('patSeccion')]], casas = new Map();
  function cerca(id, s) { const e = $id(id); return e && e.closest(s); }
  function prestar() { for (const [slot, f] of PREST) { const n = f(), d = raiz.querySelector(`[data-prest="${slot}"]`); if (!n || !d || casas.has(n)) continue; const m = document.createComment('m9'); n.before(m); casas.set(n, m); d.appendChild(n); } }
  function devolver() { for (const [n, m] of casas) m.replaceWith(n); casas.clear(); }

  // ---- decisiones: escriben los controles de siempre (inicio_m8.js mapearInicio) ----
  const mapeo = () => INI.mapearInicio({ km: 5, piso: sel.piso, nieve: sel.nieve }).controles, DE_PISO = k => ['surface', 'pisoPreset', 'traffic', 'snowRoad', 'sup_on'].includes(k) || INI.SUP_FAMILIAS.includes(k);
  function asegurar() { if (nuevo && !aplicado) { aplicado = true; UI.aplicarControles(Object.fromEntries(Object.entries(mapeo()).filter(([k]) => !(['width', 'autoWidth', 'autobank'].includes(k) && $id(k) && $id(k).dataset.manual)))); /* el ancho o el peralte escritos a mano en Experto no se pisan */ } } // un proyecto abierto no se toca
  function ponerPiso(id) { sel.piso = id; if (nuevo && !aplicado) asegurar(); else UI.aplicarControles(Object.fromEntries(Object.entries(mapeo()).filter(([k]) => DE_PISO(k)))); pintarPista(); }
  function ponerNieve(v) { sel.nieve = v; if (nuevo && !aplicado) asegurar(); else { const m = mapeo(); if (!pisoActual()) delete m.snowRoad; UI.aplicarControles(Object.fromEntries(Object.entries(m).filter(([k]) => /^snow/.test(k)))); } pintarPista(); }
  const pisoActual = () => nuevo && !aplicado ? sel.piso : (INI.PISOS.find(p => p.superficie === $id('surface').value) || {}).id || null;
  const nieveActual = () => nuevo && !aplicado ? sel.nieve : $id('snow').checked;
  function pintarPista() {
    const p = pisoActual(), n = nieveActual(); if (p) sel.piso = p; sel.nieve = n;
    raiz.querySelectorAll('[data-piso]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.piso === p))); raiz.querySelectorAll('[data-nieve]').forEach(b => b.setAttribute('aria-checked', String((b.dataset.nieve === '1') === n)));
    $id('m9pisoN').textContent = p ? '' : 'Este proyecto lo decide solo, según el mapa y el satélite.';
  }
  // zona de estepa (preset sin árboles, p. ej. Río Grande): un tramo NUEVO no lleva bosque, salvo densidad elegida a mano. Si el recorrido sale de la zona, vuelve al valor por defecto.
  function prepararLugar() {
    if (!nuevo) return; const d = $id('density'), g = S.routeGeom; if (!d || d.dataset.manual || !g || g.length < 2) return;
    const la = g.reduce((a, p) => a + p[0], 0) / g.length, lo = g.reduce((a, p) => a + p[1], 0) / g.length, seca = Object.values(PRESETS.list).some(P => P.arboles === 0 && PRESETS.inZone(P.zona, la, lo));
    const v = seca ? '0' : d.dataset.origen === 'zona' ? '1' : null; if (v == null || d.value === v) return; d.value = v; d.dataset.origen = seca ? 'zona' : 'auto'; d.dispatchEvent(new Event('change'));
  }

  // ---- historial del recorrido ----
  const firma = () => G.path.length + '|' + G.path[0] + '|' + G.path[G.path.length - 1];
  const foto = () => ({ path: G.path.slice(), steps: G.steps.slice(), virtual: G.virtual.slice(), listo });
  function poner(f) { G.path = f.path.slice(); G.steps = f.steps.slice(); G.virtual = f.virtual.slice(); listo = f.listo; buildGraph(); firmaUlt = firma(); drawTrace(); }
  function anotar(f) { if (firmaUlt !== firma()) hist = []; hist.push(f); if (hist.length > 200) hist.shift(); rehacer = []; } // lo cambió otro (Experto): el historial anterior no sirve
  function hacer(fn) { asegurar(); UI.recordarAuto(null); anotar(foto()); fn(); firmaUlt = firma(); drawTrace(); seguirVista(); }
  function deshacer() {
    if (ocupado || !raiz) return; aviso(''); if (prop || herr === 'osrm') { soltar(); return; } if (traceMode() !== 'pick') { $id('undo').click(); return; }
    if (hist.length && firmaUlt === firma()) { const f = hist.pop(); rehacer.push(foto()); if (f.borrado) { $id('undo').click(); listo = f.listo; firmaUlt = firma(); drawTrace(); } else poner(f); return; }
    hist = []; listo = false; $id('undo').click(); firmaUlt = firma();
  }
  function rehacerUno() { if (ocupado || !rehacer.length || firmaUlt !== firma()) return; aviso(''); const f = rehacer.pop(); hist.push(foto()); poner(f); }
  function seguirVista() { const k = G.path[G.path.length - 1]; if (!k) return; const p = keyLL(k); if (!map.getBounds().pad(-0.12).contains(p)) map.panTo(p); }

  // ---- mapa ----
  const px = ll => map.latLngToLayerPoint(ll), CERCA = () => matchMedia('(pointer:coarse)').matches ? 34 : 24;
  async function clic(e) {
    const ll = [e.latlng.lat, e.latlng.lng], P = px(e.latlng); if (ocupado) { aviso('Esperá un momento: se está buscando el camino.'); return; } aviso('');
    if (traceMode() !== 'pick') { aviso('Este recorrido está guardado como puntos sueltos. Tocá «Editarlo acá» para cambiarlo.'); return; }
    if (herr === 'osrm') { puntoRuta(ll); return; }
    if (prop) { aviso('Primero aceptá o descartá la propuesta.'); return; }
    if (herr === 'libre') { hacer(() => { listo = false; G.steps.push(G.path.length); G.path.push('f:' + ll[0].toFixed(7) + ',' + ll[1].toFixed(7)); }); return; }
    if (map.getZoom() < 12 || !hayCallesALaVista()) { if (map.getZoom() < 12 || (map.getZoom() < 14 && G.red !== 'ok')) { map.setView(e.latlng, 15); aviso('Te acerqué. Ahora tocá el camino.'); } else if (G.red === 'cargando') aviso('Se están cargando las calles.'); else aviso('Acá no hay calles para seguir. Podés dibujar sin calles.'); return; }
    if (!G.path.length || isFree(endKey())) {
      const s = snap(e.latlng), r = G.path.length > 1 && enLinea(G.path.map(keyLL), P, px); if (r && r.d <= 14 && (!s || r.d <= s.d)) { menuRuta(r); return; }
      if (!s || s.d > CERCA()) { aviso(G.path.length ? 'Tocá justo sobre una calle para seguir por ahí.' : 'Tocá justo sobre un camino para marcar la largada.'); return; }
      hacer(() => { listo = false; G.steps.push(G.path.length); G.path.push(virtualAt(s)); }); return;
    }
    let a = null; if (!listo) for (const x of alts) { const r = enLinea(x.pts, P, px); if (r && (!a || r.d < a.d)) a = { x, d: r.d }; }
    const r = G.path.length > 1 ? enLinea(G.path.map(keyLL), P, px) : null;
    if (r && r.d <= 14 && !(a && a.d < r.d)) { menuRuta(r); return; }
    if (a && a.d <= CERCA()) { await elegir(a.x); return; }
    const s = snap(e.latlng); if (s && s.d <= CERCA()) proponerHasta(s); else aviso(alts.length && !listo ? 'Tocá una de las opciones, o un camino más adelante para que te proponga cómo llegar.' : 'Tocá el recorrido para mover la largada o la llegada, o un camino para seguir hasta ahí.');
  }
  // elige una alternativa: agrega esa calle y sigue solo hasta el próximo cruce (baja lo que falte)
  async function elegir(a) {
    if (ocupado) return; const punta = endKey(), e = (G.adj.get(punta) || []).map(id => G.edges.get(id)).find(x => { const kk = x.a === punta ? x.keys : x.keys.slice().reverse(); return kk[1] === a.keys[1] && kk[kk.length - 1] === a.keys[kk.length - 1]; });
    if (!e) { aviso('Las calles cambiaron: elegí de nuevo.'); drawTrace(); return; }
    const antes = foto(); ocupado = true; pintar();
    try { asegurar(); UI.recordarAuto(null); G.steps.push(G.path.length); appendEdge(e, punta); await followRoad(MAX_KM); } catch (err) { console.warn('m9: seguir la calle', err); aviso('Se cortó la búsqueda del camino: ' + err.message, 'err'); }
    ocupado = false; anotarTras(antes); drawTrace(); seguirVista();
  }
  function anotarTras(f) { const ahora = firma(), previa0 = f.path.length + '|' + f.path[0] + '|' + f.path[f.path.length - 1]; if (firmaUlt !== previa0) hist = []; hist.push(f); rehacer = []; firmaUlt = ahora; }
  function menuRuta(r) {
    const d = document.createElement('div'); d.className = 'm9pop'; const pop = L.popup({ closeButton: true, minWidth: 180 }).setLatLng(r.ll).setContent(d);
    for (const [t, f] of [['🏁 Llegada acá', () => cortar(r, 'llegada', true)], ['🟢 Largada acá', () => cortar(r, 'largada', listo)], ['↩ Volver hasta acá', () => cortar(r, 'llegada', false)]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { map.closePopup(pop); f(); }; d.appendChild(b); }
    pop.openOn(map);
  }
  function cortar(r, lado, fin) {
    hacer(() => { const a = G.path[r.i], b = G.path[r.i + 1]; let K = null;
      if (!isFree(a) && !isFree(b)) for (const e of G.edges.values()) { const i = e.keys.indexOf(a); if (i < 0) continue; if (e.keys[i + 1] === b) { K = virtualAt({ e, i: i + 1, t: r.t }); break; } if (i > 0 && e.keys[i - 1] === b) { K = virtualAt({ e, i, t: 1 - r.t }); break; } }
      if (!K) K = r.t < 0.02 ? a : r.t > 0.98 ? b : 'f:' + r.ll[0].toFixed(7) + ',' + r.ll[1].toFixed(7);
      let i = r.i; if (K === b && lado === 'llegada') i++; // el punto justo es el vértice siguiente
      const n = recortar(G.path, G.steps, i, K, lado); if (n.path.length > 1 || lado === 'llegada') { G.path = n.path; G.steps = n.steps; } listo = fin && G.path.length > 1; });
  }
  const visible = e => { const b = map.getBounds(); return e.pts.some(p => b.contains(p)); };
  function hayCallesALaVista() { for (const e of G.edges.values()) if (visible(e)) return true; return false; }

  // ---- propuestas ----
  function soltar() { if (prop && prop.virtuales != null) { G.virtual.length = prop.virtuales; buildGraph(); } if (prop && prop.marcas) prop.marcas.forEach(m => map.removeLayer(m)); prop = null; if (herr === 'osrm') herr = null; rutaId++; drawTrace(); }
  function aceptar() {
    const p = prop; if (!p || !p.keys && !p.pts) return; if (p.marcas) p.marcas.forEach(m => map.removeLayer(m)); prop = null; herr = null; rutaId++;
    const antes = { ...foto(), virtual: G.virtual.slice(0, p.virtuales == null ? undefined : p.virtuales) }; asegurar(); if (p.tipo !== 'grafo') listo = true; G.steps.push(G.path.length); const F = q => 'f:' + q[0].toFixed(7) + ',' + q[1].toFixed(7);
    if (p.tipo === 'auto') { G.path = p.traz.path.slice(); G.steps = [0]; } else if (p.keys) for (const k of p.keys.slice(1)) G.path.push(k); else for (const q of p.pts.slice(G.path.length ? 1 : 0)) G.path.push(F(q));
    anotarTras(antes); UI.recordarAuto(p.tipo === 'auto' ? p.traz : null); drawTrace();
    if (p.tipo === 'osrm') engancharPunta();
  }
  // la ruta de OSRM termina en un punto suelto: si la calle está al lado, se engancha para poder seguir eligiendo cruces
  async function engancharPunta() {
    const f = firma(), ll = keyLL(endKey()); try { await loadTiles(L.latLngBounds([ll[0] - 0.004, ll[1] - 0.004], [ll[0] + 0.004, ll[1] + 0.004])); } catch (e) { return; }
    if (firma() !== f || G.path.length < 2) return; G.lines = []; for (const v of T.cache.values()) G.lines.push(...v.lines); buildGraph(); const s = snap({ lat: ll[0], lng: ll[1] }); if (!s) { drawTrace(); return; }
    const A = s.e.pts[s.i - 1], B = s.e.pts[s.i], c = [A[0] + (B[0] - A[0]) * s.t, A[1] + (B[1] - A[1]) * s.t]; if (metros(c, ll) < 15) { G.path[G.path.length - 1] = virtualAt(s); firmaUlt = firma(); } drawNet(); drawTrace();
  }
  function proponerHasta(s) {
    const n = G.virtual.length, usados = new Set(); for (let i = 1; i < G.path.length; i++) { usados.add(G.path[i - 1] + '|' + G.path[i]); usados.add(G.path[i] + '|' + G.path[i - 1]); }
    const fin = virtualAt(s), ids = dijkstra(endKey(), fin, e => edgeLen(e) * (usados.has(e.keys[0] + '|' + e.keys[1]) ? 50 : 1));
    if (!ids || !ids.length) { G.virtual.length = n; buildGraph(); drawTrace(); aviso('No hay un camino continuo hasta ahí entre las calles cargadas. Acercate de a tramos o dibujá sin calles.'); return; }
    const keys = [endKey()], pts = []; let nodo = endKey(), m = 0; for (const id of ids) { const e = G.edges.get(id), inv = e.a !== nodo, kk = inv ? e.keys.slice().reverse() : e.keys, pp = inv ? e.pts.slice().reverse() : e.pts; keys.push(...kk.slice(1)); pts.push(...(pts.length ? pp.slice(1) : pp)); m += edgeLen(e); nodo = inv ? e.a : e.b; }
    prop = { tipo: 'grafo', keys, pts, m, virtuales: n }; drawTrace();
  }
  let rutaId = 0;
  function empezarRuta() { aviso(''); if (prop) soltar(); herr = 'osrm'; const base = G.path.length ? keyLL(endKey()) : null; prop = { tipo: 'osrm', puntos: base ? [base] : [], fijo: !!base, marcas: [], pts: null }; marcarRuta(); drawTrace(); }
  function puntoRuta(ll) { const P = prop.puntos; if (P.length < 2) P.push(ll); else { let k = P.length - 1, mejor = Infinity; for (let i = 1; i < P.length; i++) { const d = metros(P[i - 1], ll) + metros(ll, P[i]) - metros(P[i - 1], P[i]); if (d < mejor) { mejor = d; k = i; } } P.splice(k, 0, ll); } marcarRuta(); pedirRuta(); }
  function marcarRuta() {
    const p = prop; p.marcas.forEach(m => map.removeLayer(m)); p.marcas = p.puntos.map((ll, i) => { const u = p.puntos.length - 1, ext = i === 0 ? 'Desde' : i === u ? 'Hasta' : 'Pasa por acá', fijo = p.fijo && i === 0;
      const m = L.marker(ll, { draggable: !fijo, title: ext, icon: L.divIcon({ className: '', html: `<div class="m9fl" style="background:${i === 0 ? '#4ade80' : i === u ? '#fff' : '#00d4ff'}">${ext}</div>`, iconSize: [90, 24], iconAnchor: [20, 12] }) }).addTo(map);
      m.on('dragend', () => { const q = m.getLatLng(); p.puntos[i] = [q.lat, q.lng]; pedirRuta(); }); if (i > 0 && i < u) m.on('click', () => { p.puntos.splice(i, 1); marcarRuta(); pedirRuta(); }); return m; });
  }
  async function pedirRuta() {
    const p = prop, id = ++rutaId; p.pts = null; p.falla = ''; p.nota = ''; if (p.puntos.length < 2) { drawTrace(); return; } p.buscando = true; drawTrace();
    try { const r = await rutaOSRM(p.puntos); if (id !== rutaId || prop !== p) return; p.pts = r.pts; p.m = TA.largoLL(r.pts); const lejos = Math.max(0, ...r.desvios); if (lejos > 60) p.nota = `Uno de los puntos quedó a ${textoDist(lejos)} de la calle más cercana.`; }
    catch (e) { if (id !== rutaId || prop !== p) return; p.falla = e.message + ' No se dibujó nada: probá de nuevo o marcalo calle por calle.'; }
    p.buscando = false; drawTrace();
  }
  function proponerAuto(km, otra) {
    const v = INI.validarKm(km, UI.lim()); if (!v.ok) { aviso(v.error, 'err'); return; } if (prop) soltar(); herr = null; if (!otra) semilla = Date.now() % 1000000; semilla++;
    const c = map.getCenter(), centro = [c.lat, c.lng], parque = TA.enParqueNacional(c.lat, c.lng); let t;
    try { t = Core.trazadoAutomatico({ km: v.km, semilla, centro, limites: UI.lim() }); } catch (e) { aviso(e.message, 'err'); return; }
    prop = { tipo: 'auto', traz: t, pts: t.pts, m: t.largoM, km: v.km, nota: parque ? 'En el Parque Nacional no se trazan tramos: te lo propongo en la estepa de Río Grande.' : '' }; aviso(''); map.fitBounds(L.latLngBounds(t.pts).pad(0.1)); drawTrace(); if (matchMedia('(max-width:800px)').matches) $id('m9prop').scrollIntoView({ block: 'nearest' });
  }

  // ---- dibujo ----
  const linea = (pts, o) => L.polyline(pts, { interactive: false, ...o });
  function pin(a, i) { let d = 0, k = 1; const p0 = px(a.pts[0]); for (; k < a.pts.length; k++) { d = Math.hypot(px(a.pts[k]).x - p0.x, px(a.pts[k]).y - p0.y); if (d > 58) break; } k = Math.min(k, a.pts.length - 1);
    let ll = a.pts[k]; if (d > 58) { const A = px(a.pts[k - 1]), B = px(a.pts[k]); let lo = 0, hi = 1; for (let n = 0; n < 12; n++) { const t = (lo + hi) / 2; Math.hypot(A.x + (B.x - A.x) * t - p0.x, A.y + (B.y - A.y) * t - p0.y) > 58 ? hi = t : lo = t; } ll = [a.pts[k - 1][0] + (a.pts[k][0] - a.pts[k - 1][0]) * hi, a.pts[k - 1][1] + (a.pts[k][1] - a.pts[k - 1][1]) * hi]; }
    return L.marker(ll, { title: a.letra + ': ' + a.texto, icon: L.divIcon({ className: '', html: `<div class="m9pin"><i style="background:${COL[i]}">${a.letra}</i></div>`, iconSize: [44, 44], iconAnchor: [22, 22] }) }).on('click', () => { aviso(''); elegir(a); }); }
  function pintar() {
    if (!raiz || exp) return; if (capa) { map.removeLayer(capa); capa = null; } for (const k of ['candLayer', 'startMarker']) if (G[k]) { map.removeLayer(G[k]); G[k] = null; }
    alts = []; const L0 = [], pick = traceMode() === 'pick', ll = pick ? G.path.map(keyLL) : (S.routeGeom || []), n = ll.length;
    if (pick && n && !listo && !prop && !ocupado && herr !== 'libre' && !isFree(endKey()) && G.nodes.has(endKey())) alts = alternativas(G, candidates(), endKey(), G.path[0], ll).filter(a => a.giro == null || Math.abs(a.giro) < 165); // volver para atrás no es una opción
    if (n > 1) L0.push(linea(ll, { color: '#111', weight: 10, opacity: 0.55 }), linea(ll, { color: '#ffd200', weight: 6 }));
    alts.forEach((a, i) => { L0.push(linea(a.pts, { color: '#111', weight: 9, opacity: 0.5 }), linea(a.pts, { color: COL[i], weight: 5, dashArray: '10 7' }), pin(a, i)); });
    if (prop && prop.pts) L0.push(linea(prop.pts, { color: '#111', weight: 9, opacity: 0.5 }), linea(prop.pts, { color: '#00d4ff', weight: 5, dashArray: '10 7' }));
    const bandera = (p, t, c, dy) => L.marker(p, { interactive: false, icon: L.divIcon({ className: '', html: `<div class="m9fl" style="background:${c}">${t}</div>`, iconSize: [70, 22], iconAnchor: [35, dy] }) });
    if (n) { L0.push(L.circleMarker(ll[0], { radius: 7, color: '#111', weight: 2, fillColor: '#4ade80', fillOpacity: 1, interactive: false }), bandera(ll[0], 'Largada', '#4ade80', 34)); }
    if (n > 1) { L0.push(L.circleMarker(ll[n - 1], { radius: 7, color: '#111', weight: 2, fillColor: listo ? '#fff' : '#ff6b6b', fillOpacity: 1, interactive: false })); if (listo || !pick) L0.push(bandera(ll[n - 1], '🏁 Llegada', '#fff', -12)); }
    if (L0.length) capa = L.layerGroup(L0).addTo(map); panel();
  }
  const boton = (t, f, prim) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'b' + (prim ? ' prim' : ''); b.textContent = t; b.onclick = f; return b; };
  function aviso(t, cls) { const m = $id('m9msg'); if (!m) return; clearTimeout(avisoT); m.textContent = t; m.className = cls || ''; if (t && !cls) avisoT = setTimeout(() => { m.textContent = ''; }, 9000); }
  const kmAhora = () => S.routeGeom && S.routeGeom.length > 1 ? routeLen() : 0;
  function textos() {
    const n = G.path.length, libre = boton('Dibujar sin calles', () => ponerLibre(true));
    if (S.mode !== 'route') return ['Este proyecto usa una zona abierta', 'Se cambia en Experto.', [boton('Ir a Experto', () => experto(true), 1)]];
    if (traceMode() !== 'pick') return [S.routeGeom && S.routeGeom.length > 1 ? 'Recorrido cargado' : 'El recorrido de este proyecto no se pudo armar', 'Está guardado como puntos sueltos.' + (S.routeGeom && S.routeGeom.length > 1 ? ' Podés generarlo así.' : ''), S.routeGeom && S.routeGeom.length > 1 ? [boton('Editarlo acá', convertir)] : [boton('Probar de nuevo', () => refreshRoute(), 1), boton('Borrar y marcarlo de nuevo', borrar)]];
    if (ocupado) return ['Siguiendo el camino…', 'Avanza solo hasta el próximo cruce.', []];
    if (herr === 'osrm') { const k = prop.puntos.length; return ['Ruta entre dos puntos', !k ? 'Tocá en el mapa dónde empieza.' : k === 1 ? (prop.fijo ? 'Sale desde donde terminaste. ' : '') + 'Tocá dónde termina.' : 'Arrastrá los carteles, o tocá el mapa para agregar un punto de paso.', []]; }
    if (prop) return [prop.tipo === 'auto' ? 'Tramo propuesto' : '¿Seguir hasta acá?', 'Es la línea celeste. Todavía no es tu recorrido.', []];
    if (herr === 'libre') return ['Dibujando sin calles', 'Cada toque agrega un punto. Los puntos se unen con líneas rectas: poné varios en las curvas.', [boton('Seguir por calles', () => ponerLibre(false))]];
    if (listo && n > 1) return ['Recorrido listo', 'Tocá la línea amarilla para mover la largada o la llegada.', [boton('Seguir marcando', () => hacer(() => { listo = false; }))]];
    if (!n || isFree(endKey())) { const t = n ? 'Seguí el recorrido' : 'Marcá la largada', hay = map.getZoom() >= 12 && hayCallesALaVista();
      if (!hay && G.red === 'cargando') return [t, 'Cargando las calles…', []];
      if (!hay && G.red === 'error') return [t, 'No se pudieron bajar las calles del mapa.', [boton('Probar de nuevo', () => loadView().catch(netInfo), 1), libre]];
      if (!hay && G.red !== 'ok') return [t, 'Buscá el lugar arriba, o acercá el mapa hasta ver las calles.', [boton('Acercar', () => map.setZoom(14), 1)]];
      if (!hay) return [t, 'Acá el mapa no tiene calles cargadas. Movete, o dibujá el tramo punto por punto.', [libre]];
      return [t, n ? 'Tocá una calle para seguir por el mapa.' : 'Tocá el camino donde empieza el tramo.', n ? [libre] : []]; }
    if (!alts.length) return ['Se terminó el camino', 'Volvé un paso, poné la llegada o seguí dibujando sin calles.', [libre]];
    return [n === 1 ? '¿Para qué lado arranca?' : 'Elegí por dónde sigue', 'Tocá una opción en el mapa o acá.', []];
  }
  function panel() {
    const [t, d, bs] = textos(), n = G.path.length, km = kmAhora(), est = $id('m9est'); if (est.textContent !== t) est.textContent = t; $id('m9det').textContent = d; $id('m9acc').replaceChildren(...bs); $id('m9acc').style.display = bs.length ? '' : 'none';
    $id('m9alts').replaceChildren(...alts.map((a, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'm9alt'; b.dataset.alt = a.letra; b.style.setProperty('--c', COL[i]); b.innerHTML = `<b>${a.letra}</b><span>${a.texto}<small>${a.piso} · ${textoDist(a.m)}${a.detalle}</small></span>`; b.onclick = () => { aviso(''); elegir(a); }; return b; }));
    $id('m9km').textContent = km ? textoDist(km * 1000) : ''; $id('m9des').disabled = ocupado || !(n || hist.length || prop || S.wps.length); $id('m9reh').disabled = ocupado || !rehacer.length; const pick = traceMode() === 'pick'; $id('m9fin').disabled = ocupado || n < 2 || listo || !!prop || !pick; $id('m9bor').disabled = ocupado || !(n || S.wps.length);
    const pr = $id('m9prop'); pr.hidden = !prop; if (prop) { const p = prop; pr.replaceChildren(); const x = document.createElement('div'); pr.appendChild(x); const f = document.createElement('div'); f.className = 'row';
      x.textContent = p.buscando ? 'Buscando la ruta…' : p.falla ? p.falla : p.pts ? `${p.tipo === 'auto' ? 'Tramo trazado por la app, no sigue caminos reales' : p.tipo === 'osrm' ? 'Ruta sugerida por calles' : 'Camino más corto por las calles cargadas'}: ${textoDist(p.m)}.${p.nota ? ' ' + p.nota : ''}` : 'Es una propuesta: la ves antes de aceptarla.';
      if (p.pts && !p.buscando) f.appendChild(boton(p.tipo === 'grafo' ? 'Sí, seguir por ahí' : 'Usar este recorrido', aceptar, 1)); if (p.falla) f.appendChild(boton('Probar de nuevo', pedirRuta, 1)); if (p.tipo === 'auto') f.appendChild(boton('Proponer otro', () => proponerAuto(p.km, true))); f.appendChild(boton(p.pts ? 'Descartar' : 'Cancelar', soltar)); pr.appendChild(f); }
    estado();
  }
  function estado() {
    const km = kmAhora(), e = estadoGenerar({ ocupado, propuesta: !!prop, hay: km > 0, puntos: G.path.length, km, maxKm: MAX_KM, avisoKm: WARN_KM }), g = $id('m9gen'); g.disabled = !e.ok || generando || genOcupado; g.textContent = S.result ? 'Generar de nuevo' : 'Generar'; $id('m9mot').textContent = e.motivo; return e;
  }
  // resultado, GPS y avisos: una vez por segundo (los cambian otras partes de la app)
  function latido() {
    if (exp || !raiz) return; const R = S.result, box = $id('m9res'); box.hidden = !R; const x = W.UIV2 && W.UIV2.ultimo;
    if (R) { const viejo = !!(x && x.viejo); document.body.classList.toggle('m9-viejo', viejo); poner1('m9resT', viejo ? 'Cambiaste algo: generá de nuevo para verlo.' : 'Tu tramo está generado.'); resultado(R); }
    const T = S.gpsRefTrack, c = T ? T.length + '|' + T[0] + '|' + T[T.length - 1] + '|' + (S.routeGeom || []).length + '|' + kmAhora().toFixed(3) + '|' + (S.gpsRef && S.gpsRef.name) : ''; if (c !== gpsClave) { gpsClave = c; let t = ''; if (T) { const k = coberturaGPS(S.routeGeom || [], T), nom = S.gpsRef && S.gpsRef.name ? S.gpsRef.name + ': ' : '';
      t = nom + (k.alturas <= 20 ? 'casi no tiene alturas, no se va a usar.' : !kmAhora() ? 'cargado. Se ve en naranja en el mapa.' : k.parte < 0.05 ? 'no pasa cerca de tu recorrido, no se va a usar.' : `coincide con el ${Math.round(k.parte * 100)} % de tu recorrido; ahí usa sus alturas.`); $id('m9gps').open = true; } $id('m9gpsT').textContent = t; }
    estado(); $id('m9gen').textContent = R ? 'Generar de nuevo' : 'Generar';
  }

  // ---- después de generar (fase 7): Editar, Revisar, Descargar. Nada de esto guarda el resultado: solo compara (WeakRef) para saber si es el mismo ----
  let rev = null, paso = -1, abierta = '';
  const poner1 = (id, t) => { const e = $id(id); if (e.textContent !== t) e.textContent = t; }, en3D = () => $id('viewer').style.display === 'block', firmaEd = () => typeof edSnap === 'function' ? edSnap() : '', coma = (n, k) => n.toFixed(k).replace('.', ',');
  function abrirTarjeta(c) { abierta = abierta === c ? '' : c; $id('m9revC').hidden = abierta !== 'rev'; $id('m9bajC').hidden = abierta !== 'baj'; $id('m9rev').setAttribute('aria-expanded', String(abierta === 'rev')); $id('m9baj').setAttribute('aria-expanded', String(abierta === 'baj')); if (abierta !== 'rev') { paso = -1; document.body.classList.remove('m9-paso'); } if (abierta) $id(abierta === 'rev' ? 'm9revC' : 'm9bajC').scrollIntoView({ block: 'nearest' }); }
  function editar() { if (!S.result) return; if (!en3D()) { $id('openViewer').click(); if (!ED.panelOn) $id('editCurves').click(); } else $id('editCurves').click(); if (abierta) abrirTarjeta(abierta); marcar3D(); latido(); }
  function marcar3D() { const v = en3D(), e = v && ED.panelOn && !!edR(); document.body.classList.toggle('m9-3d', v); document.body.classList.toggle('m9-edita', e); $id('m9edi').setAttribute('aria-pressed', String(e)); }
  function revisar() {
    if (!S.result) return; const rep = VALID.comprobar(S.result); if ($id('valOk')) $id('valOk').checked = false; const e = EDM9.estadoRevision(rep, VALID.falla); rev = { ...e, ed: firmaEd(), R: new WeakRef(S.result) }; paso = -1; document.body.classList.remove('m9-paso');
    const L = $id('m9secs'); L.replaceChildren(...e.sectores.slice(0, 200).map((s, i) => { const b = document.createElement('button'), n = s.motivos.length - 1; b.type = 'button'; b.dataset.sec = i; b.innerHTML = `${esc(s.texto)}<small>Km ${coma(s.d0 / 1000, 2)}${n > 0 ? ` · y ${n} cosa${n > 1 ? 's' : ''} más` : ''}${s.motivos[0].nota ? ' · ' + esc(s.motivos[0].nota) : ''}</small>`; b.onclick = () => irPaso(i); return b; }));
    if (e.sectores.length > 200) L.append(`Se muestran los primeros 200 de ${e.sectores.length}.`); if (abierta !== 'rev') abrirTarjeta('rev'); latido();
  }
  function irPaso(i) { const n = rev ? rev.sectores.length : 0; if (!n || !edR()) return; paso = (i + n) % n; EDM9.irASector(rev.sectores[paso]); document.body.classList.add('m9-paso'); $id('m9secs').querySelectorAll('button').forEach(b => { const on = +b.dataset.sec === paso; b.classList.toggle('on', on); if (on) b.scrollIntoView({ block: 'nearest' }); }); marcar3D(); latido(); }
  function resultado(R) {
    marcar3D(); const v3 = en3D(), e = document.body.classList.contains('m9-edita'), roto = typeof PV !== 'undefined' && (!PV.renderer || PV.ctxLost), dedo = matchMedia('(pointer:coarse)').matches;
    poner1('m9resD', `${textoDist(R.length || 0)}. ${roto ? 'La vista 3D no está disponible en este navegador ahora.' : !v3 ? 'Miralo en 3D antes de descargarlo.' : e ? 'Tocá en la pista lo que quieras cambiar.' : (dedo ? 'Movete con un dedo y girá con dos.' : 'Girá con el botón derecho y acercate con la rueda.') + ' Para cambiar algo, tocá Editar.'}`);
    // revisión
    const mismo = rev && rev.R.deref() === R; if (rev && !mismo) { rev = null; $id('m9secs').replaceChildren(); if (abierta === 'rev') abrirTarjeta('rev'); } const vieja = !!rev && rev.ed !== firmaEd();
    $id('m9revT').className = rev && !vieja ? rev.estado : ''; poner1('m9revT', rev ? (vieja ? 'La revisión es de antes de tus cambios.' : rev.texto) : ''); poner1('m9revN', rev ? [rev.nota, rev.sectores.length ? 'Tocá uno para ir a ese lugar.' : ''].filter(Boolean).join(' ') : ''); $id('m9rev2').hidden = !vieja; $id('m9revD').hidden = !(rev && VALID.last && VALID.last.zones.length);
    $id('m9pasos').hidden = paso < 0 || !rev; if (rev && paso >= 0) poner1('m9pasoT', `${paso + 1} de ${rev.sectores.length} · km ${coma(rev.sectores[paso].d0 / 1000, 2)}`);
    bajada(R);
  }
  function bajada(R) {
    const act = EXPORT.active, z = S.lastZip, h = W.UIV2 && W.UIV2.ultimo && W.UIV2.ultimo.todo, suyo = !act && z && z.result === R, igual = !!suyo && (!h || !z.huella || z.huella === h), mb = n => coma(n / 1e6, n < 1e7 ? 1 : 0) + ' MB', zb = $id('zipBtn');
    $id('m9bajP').hidden = !act; $id('prog').style.display = act ? '' : 'none'; /* sin exportar quedaba el último paso del editor */ $id('m9bajC').classList.toggle('listo', igual); if (!act) poner1('zipBtn', igual ? 'Preparar de nuevo' : 'Preparar descarga'); else if (!$id('m9bajQ').hidden) preguntar(null);
    poner1('m9bajT', act ? `Preparando el ZIP: ${mb(act.writer ? act.writer.offset || 0 : 0)} escritos.` : igual ? (z.streamed ? `Guardado: ${z.nombre} (${mb(z.size)}).` : `Listo: ${mb(z.size)}.`) : suyo ? 'El ZIP que preparaste es de antes de tus últimos cambios.' : 'Arma el ZIP para Assetto Corsa. El tamaño se ve mientras se prepara; podés cancelar.');
  }
  function preguntar(bs, t) { const q = $id('m9bajQ'); q.hidden = !bs; q.replaceChildren(); if (!bs) return; const p = document.createElement('div'); p.textContent = t; p.style.flexBasis = '100%'; q.append(p, ...bs); }
  // la llama runExportZip (app.js) si hay cambios sin confirmar: decide el usuario, acá mismo. true = preguntado
  function sinConfirmar() {
    if (exp || !raiz) return false; if (abierta !== 'baj') abrirTarjeta('baj'); const seguir = f => { preguntar(null); f(); if (!edPending()) runExportZip(); };
    preguntar([boton('Confirmarlos y preparar', () => seguir(edConfirm), 1), boton('Descartarlos y preparar', () => seguir(edCancel)), boton('Seguir editando', () => { preguntar(null); abrirTarjeta('baj'); if (!en3D() || !ED.panelOn) editar(); })], 'Hay cambios del editor sin confirmar. ¿Van en la descarga?'); return true;
  }

  // ---- acciones ----
  function ponerLibre(v) { if (prop) soltar(); herr = v ? 'libre' : null; if (v) listo = false; aviso(''); drawTrace(); }
  function borrar() { if (ocupado) return; if (prop) soltar(); herr = null; const f = { ...foto(), borrado: true }; anotar(f); listo = false; if (traceMode() !== 'pick') { hist = []; $id('traceMode').value = 'pick'; $id('clear').click(); $id('traceMode').onchange(); } else $id('clear').click(); firmaUlt = firma(); drawTrace(); aviso('Recorrido borrado. «Deshacer» lo recupera.'); }
  function convertir() { const g = S.routeGeom.slice(); if ($id('closed').checked && g.length > 2) { aviso('Es un circuito cerrado: se cambia en Experto.'); return; } S.markers.forEach(m => map.removeLayer(m)); S.wps = []; S.markers = []; $id('traceMode').value = 'pick'; G.path = g.map(p => 'f:' + (+p[0]).toFixed(7) + ',' + (+p[1]).toFixed(7)); G.steps = [0]; G.virtual = []; listo = true; hist = []; rehacer = []; firmaUlt = firma(); $id('traceMode').onchange(); }
  async function generar() {
    if (generando || !estado().ok) return; asegurar(); prepararLugar(); const km = kmAhora(), t = $id('tname'), P = INI.PISOS.find(p => p.id === pisoActual());
    if (nuevo && (!t.value.trim() || t.value === t.defaultValue || t.value === t.dataset.auto)) { t.value = t.dataset.auto = nombreAuto(km, P && P.nombre, nieveActual()); t.dispatchEvent(new Event('change')); }
    generando = true; herr = null; estado(); try { return await UI.conProgreso(`Generando «${t.value}» · ${textoDist(km * 1000)}`, () => generate(), e => aviso('No se pudo generar: ' + e.message, 'err')); } finally { generando = false; if (W.UIV2) W.UIV2.actualizar(); latido(); }
  }
  function tramoNuevo() {
    if ((G.path.length || S.wps.length || S.result) && !confirm('¿Empezar un tramo nuevo? Se quitan de la pantalla el recorrido, la pista y las ediciones. Los archivos guardados no se tocan.')) return;
    let antes = null; try { if (G.path.length || S.wps.length) antes = projectState(); } catch (e) { DIAG.registrar(e, 'M9 tramo nuevo: copia para deshacer'); }
    if ($id('viewer').style.display === 'block') $id('closeViewer').click(); if (exp) experto(false); if (prop) soltar(); herr = null; m8c4SoltarTramo(); if ($id('traceMode').value !== 'pick') { $id('traceMode').value = 'pick'; $id('traceMode').onchange(); } $id('clear').click();
    S.edits = []; S.placed = []; S.huellones = null; S.pincelTerreno = null; S.arbolesEd = null; S.rodadas = null; S.texOpt = null; S.gpsTrack = null; if (S.gpsRefTrack) $id('gpsRefClear').click(); if (typeof editsChanged === 'function') editsChanged(); resetDefaults(); const t = $id('tname'); t.value = t.defaultValue; delete t.dataset.auto;
    $id('zipBtn').style.display = 'none'; $id('dl').style.display = 'none'; empezarNuevo(); hist = []; rehacer = []; firmaUlt = firma(); drawTrace(); latido();
    if (antes) { aviso('Tramo nuevo. '); const b = boton('Volver al anterior', () => { aviso(''); loadProject(antes).catch(e => aviso('No se pudo recuperar: ' + e.message, 'err')); }); $id('m9msg').appendChild(b); clearTimeout(avisoT); avisoT = setTimeout(() => aviso(''), 20000); }
  }
  function empezarNuevo() { nuevo = true; aplicado = false; listo = false; sel = { piso: INI.PISO_DEFECTO, nieve: INI.NIEVE_DEFECTO }; proyectoNuevoMarcas(); pintarPista(); }
  function alAbrir(st) { nuevo = false; aplicado = true; if (prop && prop.marcas) prop.marcas.forEach(m => map.removeLayer(m)); prop = null; herr = null; ocupado = false; listo = G.path.length > 1; hist = []; rehacer = []; firmaUlt = firma(); UI.recordarAuto(null); delete $id('tname').dataset.auto; if (!raiz) return; if (!exp && $id('viewer').style.display === 'block') $id('closeViewer').click(); /* fase 7: lo que se veía en 3D era el proyecto anterior */ pintarPista(); aviso(''); if ((st.mode || 'route') !== 'route' && !exp) experto(true); else if (!exp) pintar(); latido(); }
  function experto(v) {
    if (!raiz || v === exp) return; if (v) { asegurar(); if (prop) soltar(); herr = null; if (capa) { map.removeLayer(capa); capa = null; } }
    exp = v; document.body.classList.toggle('m9-on', !v); $id('prog').style.display = ''; if (!EXPORT.active) $id('zipBtn').textContent = 'Preparar descarga'; v ? devolver() : prestar();
    if (W.UIV2) { if (v) W.UIV2.setModo(W.UIV2.ultimoExperto || 'avanzado'); else W.UIV2.clase('simple'); } else if (typeof setModo === 'function') setModo(v ? 'adv' : 'simple');
    if (!v) { if (S.mode !== 'route') setMode('route'); if (firmaUlt !== firma()) { hist = []; rehacer = []; firmaUlt = firma(); } listo = G.path.length > 1 && listo; pintarPista(); latido(); }
    map.invalidateSize(); drawTrace(); updateHint();
  }

  let raiz = null;
  function montar() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); raiz = document.createElement('section'); raiz.id = 'm9'; raiz.className = 'v2keep'; raiz.innerHTML = HTML; document.querySelector('aside').prepend(raiz); document.body.classList.add('m9-on');
    raiz.querySelector('.pisos').innerHTML = INI.PISOS.map(P => `<button type="button" class="piso" role="radio" data-piso="${P.id}"><div class="m" style="background-color:${UI.colorPiso(P)};background-image:${UI.fotoPiso(P)}"></div>${esc(P.nombre)}</button>`).join('');
    prestar(); if (W.UIV2) W.UIV2.clase('simple'); empezarNuevo();
    const on = (id, f) => { $id(id).onclick = f; }; raiz.querySelectorAll('[data-piso]').forEach(b => { b.onclick = () => ponerPiso(b.dataset.piso); }); raiz.querySelectorAll('[data-nieve]').forEach(b => { b.onclick = () => ponerNieve(b.dataset.nieve === '1'); }); raiz.querySelectorAll('[data-km]').forEach(b => { b.onclick = () => proponerAuto(b.dataset.km); });
    on('m9des', deshacer); on('m9reh', rehacerUno); on('m9fin', () => hacer(() => { listo = true; })); on('m9bor', borrar); on('m9osrm', empezarRuta); on('m9lib', () => ponerLibre(true)); on('m9auto', () => proponerAuto($id('m9kmIn').value)); $id('m9kmIn').onkeydown = ev => { if (ev.key === 'Enter') proponerAuto($id('m9kmIn').value); };
    on('m9gen', generar); on('m9ver', () => { $id('openViewer').click(); latido(); }); on('m9edi', editar); on('m9rev', () => { if (abierta === 'rev' || (rev && S.result && rev.R.deref() === S.result && rev.ed === firmaEd())) { abrirTarjeta('rev'); latido(); } else revisar(); }); on('m9rev2', revisar); on('m9ant', () => irPaso(paso - 1)); on('m9sig', () => irPaso(paso + 1)); on('m9baj', () => { abrirTarjeta('baj'); preguntar(null); latido(); }); new MutationObserver(marcar3D).observe($id('viewer'), { attributes: true, attributeFilter: ['style'] }); $id('editCurves').addEventListener('click', () => { marcar3D(); latido(); }); on('m9exp', () => experto(true)); on('m9nue', tramoNuevo); on('m9kn5', () => { const d = raiz.querySelector('[data-prest=m6]'); d.hidden = !d.hidden; if (!d.hidden) d.scrollIntoView({ block: 'center' }); });
    document.addEventListener('keydown', ev => { if (exp || !(ev.ctrlKey || ev.metaKey) || $id('viewer').style.display === 'block' || UI.estado().visible || /^(INPUT|SELECT|TEXTAREA)$/.test((ev.target || {}).tagName)) return; const k = ev.key.toLowerCase(); if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); deshacer(); } else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); rehacerUno(); } });
    // los errores que cortan lo que el usuario pidió (abrir, GPS, generar, descargar) también se ven en el panel; el resto queda en el registro (Experto)
    const CORTA = /^(Error|No se pudo (abrir|leer|recuperar|descargar|cargar el proyecto|guardar)|Hay cambios del editor|Exportación|El recorrido (mide|cambió)|⚠)/;
    const lg = $id('log'); if (lg) new MutationObserver(ms => { if (exp) return; for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.className === 'err' && CORTA.test(n.textContent)) aviso(n.textContent, 'err'); }).observe(lg, { childList: true });
    if (S.result) UI.botones(); map.invalidateSize(); const l = INI.lugarGuardado(localStorage); if (l && !G.path.length) map.setView(l, 14); drawTrace(); setInterval(latido, 1000); latido();
  }
  Object.assign(W.M9, { activo: () => !!raiz && !exp, clic, pintar, alAbrir, experto, sinConfirmar, revisar, irPaso, nuevo: tramoNuevo, generar, deshacer, rehacer: rehacerUno, estado: () => ({ exp, herr, ocupado, listo, nuevo, propuesta: prop && { tipo: prop.tipo, m: prop.m || 0, hay: !!prop.pts, falla: prop.falla || '', nota: prop.nota || '' }, alts: alts.map(a => ({ letra: a.letra, texto: a.texto, m: a.m, fin: a.fin, piso: a.piso, pts: a.pts })), generar: raiz ? estado() : null }) });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})(typeof globalThis !== 'undefined' ? globalThis : this);
