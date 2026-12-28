/* UX M9 (22/12/2026): es el modo EXPERTO de la pantalla principal (mapa_m9.js); ya no hace falta ?ui=v2. ?ui=clasica o ?inicio=0: la barra clásica.
   UX V2 (10/12/2026) — interfaz por pasos. Diseño: docs/UX_V2_*.md.
   Reglas: una sola instancia de cada control (se MUEVEN con appendChild, nunca se clonan), todo queda dentro de <aside>
   (projectState/origenes/reset leen «aside …»), el motor y los handlers son los de siempre. Con ?ui=clasica no se toca nada. */
// CLI-01: «Nieve» en la UI simple tiene que dejar una nieve coherente. Antes solo prendía #snow y #snowAlt quedaba
// en 2500 m s.n.m.: en Patagonia (rutas a 0-1000 m) no nevaba nada. Ahora también prende la nieve en el camino
// (#snowRoad) y baja la cota a 0 m s.n.m. (nieva todo el tramo). No se deriva de la latitud: el código no tiene
// una línea de nieve por latitud medida (SIDECAT.treeline es el límite de los árboles, no de la nieve) y no se inventa.
// Lo que el usuario cargó a mano en Avanzado (dataset.manual) no se pisa. Lógica pura: se prueba en tests/ui_v2_nieve.test.js.
var UIV2_NIEVE = (function () {
  var ALT_TODO_EL_TRAMO = 0;
  function marcar(e) { e.dataset.manual = '1'; e.dataset.origen = 'usuario'; }
  // c = { snow, snowRoad, snowAlt }: elementos (o dobles con checked/value/dataset). Devuelve los que cambió, para avisarles con «change».
  function aplicar(c, nieve) {
    var cambiados = [];
    if (c.snow) { c.snow.checked = !!nieve; marcar(c.snow); cambiados.push(c.snow); }
    if (!nieve) return cambiados;
    if (c.snowRoad && !c.snowRoad.dataset.manual) { c.snowRoad.checked = true; marcar(c.snowRoad); cambiados.push(c.snowRoad); }
    if (c.snowAlt && !c.snowAlt.dataset.manual) { c.snowAlt.value = String(ALT_TODO_EL_TRAMO); marcar(c.snowAlt); cambiados.push(c.snowAlt); }
    return cambiados;
  }
  return { ALT_TODO_EL_TRAMO: ALT_TODO_EL_TRAMO, aplicar: aplicar };
})();
// UX-03 (13/12/2026): huella de «lo que cambia el resultado». Antes era opt() + 21 ids fijos: quedaban afuera el hielo
// (hielo_*), las rodadas (rod_*), el entorno nuevo (env*), el piso, etc., y cambiar eso dejaba «listo» un resultado viejo.
// Ahora entra TODO control con id del panel (igual que projectState) salvo los que no tocan el resultado, más el
// estado que no vive en un control (S.rodadas, S.texOpt, entorno). Se separa en dos partes:
//   gen: lo que usa «Generar» (si cambia, la pista y todo lo que sigue quedan desactualizados).
//   exp: lo que solo usa la exportación (si cambia, solo el ZIP queda desactualizado).
// Lógica pura (recibe los controles ya leídos): tests/ui_v2_estado.test.js.
var UIV2_HUELLA = (function () {
  // no cambian el resultado: nombre (va aparte), archivos, token, buscador y modo de trazado (el recorrido entra por
  // su geometría), la marca «ya revisé», la vista del agarre y el selector de clase del panel de luz (solo elige qué editar).
  var FUERA = ['tname', 'openProj', 'gpsFile', 'demFile', 'packFiles', 'packDir', 'mlyToken', 'traceMode', 'stA', 'stB', 'freePts', 'valOk', 'showGrip', 'rpClase', 'diagTexto'];
  var SOLO_EXPORT = ['withRBRs', 'withRBR', 'layouts', 'expSectores', 'expTexComp', 'aiRacing', 'invertSpawn', 'withSrc', 'mlDetail', 'rpDestino'];
  // c: { id, type, zona } con zona 'editor' (parámetros de herramientas: entran por S.edits al aplicarlas), 'recon'
  // (procedencia/evidencia), 'render' (luz y color por destino: solo exportación) o vacía.
  function clase(c) {
    if (!c || !c.id || c.type === 'file' || c.type === 'password' || c.type === 'button') return null;
    if (FUERA.indexOf(c.id) >= 0 || c.zona === 'editor' || c.zona === 'recon' || /^recon/.test(c.id)) return null;
    if (SOLO_EXPORT.indexOf(c.id) >= 0 || c.zona === 'render' || /^rp(Global|Class)/.test(c.id) || /^sup_/.test(c.id)) return 'exp'; // M7-G: superficies dinámicas = solo el ZIP
    return 'gen';
  }
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; } return h.toString(36); }
  // controles: [{ id, type, value, checked, zona }]. extra: { gen: {...}, exp: {...} } (estado fuera de los controles).
  function calcular(controles, extra) {
    var g = [], x = []; (controles || []).forEach(function (c) { var k = clase(c); if (!k) return; var v = c.type === 'checkbox' || c.type === 'radio' ? !!c.checked : String(c.value);
      (k === 'gen' ? g : x).push([c.id, v]); });
    var ord = function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }; g.sort(ord); x.sort(ord);
    var e = extra || {}; return { gen: fnv(JSON.stringify([g, e.gen || null])), exp: fnv(JSON.stringify([x, e.exp || null])) };
  }
  // Estado del paso Exportación. zip: S.lastZip ({ result, huella }); resultado: S.result; ahora: huella completa
  // actual; desact: la pista está desactualizada. El ZIP guardado por streaming cuenta igual que el de memoria.
  function estadoZip(zip, resultado, ahora, desact) {
    if (!zip || !resultado || zip.result !== resultado) return 'pendiente';
    return desact || !zip.huella || zip.huella !== ahora ? 'aviso' : 'listo';
  }
  // ERR-E2E-01 (13/12): fuentes que cambian el resultado y no viven en un control. Identificador liviano (no el contenido entero):
  // GPX de referencia → cantidad de puntos + sumas de lat/lon/altura + primero y último (cambia si cambia cualquier punto o altura);
  // DEM propio → nombre, tamaño en píxeles, origen, resolución y rango de alturas de cada archivo (readGeoTIFF); notas del usuario (van al ZIP) → la lista.
  // st: { gpsRefTrack, demCustom, userNotes } → { gen, exp }.
  function fuentes(st) {
    st = st || {}; var t = st.gpsRefTrack, ref = null;
    if (t && t.length) { var sa = 0, so = 0, sh = 0; for (var i = 0; i < t.length; i++) { var q = t[i] || []; sa += +q[0] || 0; so += +q[1] || 0; sh += (+q[2] || 0) * (i % 7 + 1); }
      ref = [t.length, sa.toFixed(7), so.toFixed(7), sh.toFixed(3), t[0], t[t.length - 1]]; }
    var dem = (st.demCustom || []).map(function (r) { return r ? [r.name, r.W, r.H, r.ox, r.oy, r.sx, r.min, r.max] : null; });
    return { gen: fnv(JSON.stringify([ref, dem])), exp: fnv(JSON.stringify(st.userNotes || null)) };
  }
  return { FUERA: FUERA, SOLO_EXPORT: SOLO_EXPORT, clase: clase, calcular: calcular, estadoZip: estadoZip, fnv: fnv, fuentes: fuentes };
})();
// FASE 3 (UX): rango de los campos numéricos. Antes opt() hacía «+campo.value»: un campo vacío o con texto que el
// navegador no entiende (p. ej. «7,5» en un type=number da value '') daba 0 y un valor fuera de rango pasaba tal cual
// (ancho 0 m, margen de 5000 m…) sin ningún aviso. Los límites son los min/max del propio template (no se inventan).
// Lógica pura (tests/fase3_controles.test.js); la usan opt() y el aviso al salir del campo (app.js).
var UI_RANGOS = (function () {
  function lim(x) { if (x === '' || x == null) return null; var n = +x; return isFinite(n) ? n : null; }
  // texto: valor del campo · r: { min, max, def } (min/max como vienen del atributo; def = valor por defecto del campo).
  // Devuelve { valor, motivo }: motivo = null (bien) | 'vacio' | 'invalido' | 'bajo' | 'alto'.
  function acotar(texto, r) {
    r = r || {}; var min = lim(r.min), max = lim(r.max), def = lim(r.def), s = texto == null ? '' : String(texto).trim();
    if (s === '') return { valor: def, motivo: 'vacio' };
    var n = +s; if (!isFinite(n)) return { valor: def, motivo: 'invalido' };
    if (min != null && n < min) return { valor: min, motivo: 'bajo' };
    if (max != null && n > max) return { valor: max, motivo: 'alto' };
    return { valor: n, motivo: null };
  }
  // Texto del aviso (español rioplatense) o null si no hay nada que avisar. nombre: rótulo del control.
  function aviso(nombre, texto, r, res) {
    if (!res || !res.motivo || res.motivo === 'vacio') return null;
    var rango = (lim(r.min) != null ? lim(r.min) : '…') + '–' + (lim(r.max) != null ? lim(r.max) : '…'), v = String(res.valor).replace('.', ',');
    if (res.motivo === 'invalido') return '«' + nombre + '»: el valor no es un número válido (escribilo por ejemplo como 7.5); se usa' + v + '.';
    return '«' + nombre + '»: ' + String(texto).trim().replace('.', ',') + ' está fuera del rango ' + rango.replace(/\./g, ',') + '; se usa ' + v + '.';
  }
  return { acotar: acotar, aviso: aviso };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = { UIV2_NIEVE: UIV2_NIEVE, UIV2_HUELLA: UIV2_HUELLA, UI_RANGOS: UI_RANGOS };

(function () {
  'use strict';
  if (typeof location === 'undefined' || typeof document === 'undefined') return; // en node (tests) solo se carga UIV2_NIEVE
  var Q = new URLSearchParams(location.search);
  if (Q.get('ui') !== 'v2' && (Q.get('ui') === 'clasica' || Q.get('inicio') === '0')) return;
  var $1 = function (s) { return document.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var byId = function (id) { return document.getElementById(id); };
  // UX-09: los errores de la V2 van al diagnóstico (DIAG, app.js) en lugar de tragarse en silencio
  var diag = function (e, ctx) { if (typeof DIAG !== 'undefined') DIAG.registrar(e, 'V2: ' + ctx); else if (typeof console !== 'undefined') console.warn('V2: ' + ctx, e); };
  var unidad = function (id) { var e = byId(id); if (!e) return null; var l = e.closest('label'); return l && l.closest('aside') ? l : e; };
  var PASOS = [['proyecto', 'Proyecto'], ['recorrido', 'Recorrido'], ['entorno', 'Entorno'], ['edicion', 'Edición'], ['revision', 'Revisión'], ['exportacion', 'Exportación']];
  var aside = $1('aside'); if (!aside) return;
  var COMP = []; // selects compuestos (Estado del camino, Condición del día)
  document.body.classList.add('ui-v2');

  // ---------- estilos ----------
  var css = document.createElement('style');
  css.textContent = [
    'body.ui-v2 aside>section,body.ui-v2 aside>header .modebar,body.ui-v2 #helpbar{display:none!important}',
    'body.ui-v2 aside>section.v2keep{display:block!important}',
    '#v2top{position:sticky;top:0;z-index:6;background:var(--panel);border-bottom:1px solid var(--line);padding:6px 10px 0}',
    '#v2rail{display:flex;gap:4px;overflow-x:auto;scrollbar-width:thin;padding-bottom:6px}',
    '#v2rail button{flex:0 0 auto;min-height:36px;padding:4px 10px;border-radius:16px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer;font-size:13px}',
    '#v2rail button[aria-selected=true]{background:#2d6cdf;border-color:#2d6cdf;color:#fff}',
    '#v2rail button[data-estado=listo]::after{content:" ✓";color:#4ade80}#v2rail button[data-estado=aviso]::after{content:" !";color:#fbbf24;font-weight:700}',
    '#v2rail button[aria-selected=true][data-estado=listo]::after{color:#d1fae5}',
    '#v2bar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;padding:2px 0 6px}#v2bar button{font-size:12px;padding:3px 8px;border-radius:12px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer}',
    '#v2bar button[aria-pressed=true]{background:#374151;color:#fff}#v2guardado{margin-left:auto;opacity:.85}',
    '#v2resumen{font-size:12.5px;line-height:1.45;padding:6px 10px;border-bottom:1px solid var(--line);background:#0002}',
    '.v2step{display:none;padding:10px}.v2step.on{display:block}.v2step h2{margin:2px 0 8px;font-size:16px}',
    '.v2grupo{border:1px solid var(--line);border-radius:8px;padding:8px;margin:8px 0}.v2grupo>h3{font-size:13px;margin:0 0 6px;display:flex;align-items:center;gap:6px}',
    'html body.ui-v2.modo-simple [data-modo=avanzado],html body.ui-v2:not(.modo-diag) [data-modo=diag]{display:none!important}',
    'body.ui-v2 .adv[data-v2visible]{display:block!important}',
    '.v2help{width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer;font-size:12px;line-height:1;padding:0;flex:0 0 auto}',
    '.v2pop{position:absolute;z-index:50;max-width:320px;background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:8px;padding:8px 10px;font-size:12.5px;box-shadow:0 6px 24px #0008}',
    '.v2pop b{display:block;margin-top:4px}.v2orig{font-size:10.5px;margin-left:4px;padding:0 5px;border-radius:8px;background:#374151;color:#e5e7eb;white-space:nowrap}',
    '.v2orig[data-o=usuario]{background:#7c3aed}.v2orig[data-o=bioma]{background:#047857}.v2orig[data-o=zona]{background:#b45309}',
    '.v2reset{font-size:11px;margin-left:2px;padding:0 4px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit;cursor:pointer}',
    '.v2sem{padding:8px;border-radius:8px;margin:6px 0;font-size:13px}.v2sem[data-c=verde]{background:#14532d}.v2sem[data-c=amarillo]{background:#713f12}.v2sem[data-c=rojo]{background:#7f1d1d}.v2sem[data-c=gris]{background:#374151}',
    '#v2toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#111827;color:#fff;border:1px solid #4b5563;border-radius:10px;padding:8px 12px;z-index:9999;font-size:13px;display:none}',
    '#v2log>summary{cursor:pointer;font-size:12px;opacity:.8;padding:6px 10px}',
    '@media(max-width:800px){body.ui-v2 #v2tabs{display:flex;position:fixed;top:0;left:0;right:0;z-index:1000;background:var(--panel)}body.ui-v2 #app{padding-top:56px}body.ui-v2.v2-mapa aside{display:none}body.ui-v2:not(.v2-mapa) #mapwrap{display:none}body.ui-v2 aside{height:auto;min-height:100vh}',
    ' body.ui-v2 aside button,body.ui-v2 aside select,body.ui-v2 aside input:not([type=checkbox]):not([type=radio]),body.ui-v2 aside label.b{min-height:44px}',
    ' #v2main{position:sticky;bottom:0;z-index:7;display:block!important}}',
    '#v2tabs{display:none;gap:6px;padding:6px 10px}#v2tabs button{flex:1;min-height:44px}#v2main{display:none;padding:8px 10px;background:var(--panel);border-top:1px solid var(--line)}#v2main button{width:100%;min-height:44px}',
  ].join('\n');
  document.head.appendChild(css);

  // ---------- estructura ----------
  var top = document.createElement('div'); top.id = 'v2top';
  top.innerHTML = '<div id="v2bar"><button type="button" data-m="simple" title="Volver al mapa con lo necesario">← Simple</button><button type="button" data-m="avanzado">Experto</button>' +
    '<button type="button" data-m="diag" data-modo="avanzado" title="Parámetros internos, logs y herramientas de investigación">Diagnóstico</button><span id="v2guardado" role="status"></span></div>' +
    '<nav id="v2rail" role="tablist" aria-label="Pasos para armar la pista"></nav>';
  var header = aside.querySelector('header'); (header ? header.after(top) : aside.prepend(top));
  var tabs = document.createElement('div'); tabs.id = 'v2tabs'; tabs.innerHTML = '<button type="button" class="b" data-t="mapa">Mapa</button><button type="button" class="b" data-t="pasos">Pasos</button>';
  document.body.prepend(tabs);
  var res = document.createElement('div'); res.id = 'v2resumen'; res.setAttribute('aria-live', 'polite'); top.after(res);
  var rail = byId('v2rail'), panels = {};
  PASOS.forEach(function (p, i) {
    var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.id = 'v2tab-' + p[0]; b.setAttribute('aria-controls', 'v2p-' + p[0]);
    b.textContent = (i + 1) + ' · ' + p[1]; b.dataset.paso = p[0]; b.dataset.estado = 'pendiente'; rail.appendChild(b);
    var s = document.createElement('div'); s.className = 'v2step'; s.id = 'v2p-' + p[0]; s.setAttribute('role', 'tabpanel'); s.setAttribute('aria-labelledby', b.id); s.tabIndex = -1;
    s.innerHTML = '<h2>' + (i + 1) + ' · ' + p[1] + '</h2>'; panels[p[0]] = s; res.after(s); res = s; });
  res = byId('v2resumen');
  var grupo = function (paso, titulo, modo, ayudaId) { var g = document.createElement('div'); g.className = 'v2grupo'; if (modo) g.dataset.modo = modo;
    g.innerHTML = '<h3></h3>'; g.firstChild.textContent = titulo; if (ayudaId !== false) g.firstChild.appendChild(botonAyuda(titulo, ayudaId)); panels[paso].appendChild(g); return g; };
  var mover = function (dest, nodo, modo) { if (!nodo) return null; if (modo) nodo.dataset.modo = modo; dest.appendChild(nodo); return nodo; };
  var moverId = function (dest, id, modo) { return mover(dest, unidad(id), modo); };
  var conWrap = function (dest, only) { var w = document.createElement('div'); w.dataset.only = only; dest.appendChild(w); return w; }; // conserva [data-only] (setMode)

  // ---------- ayuda contextual (texto de HELP; sin inventar) ----------
  var POP = null;
  function textoAyuda(id) { try { return (typeof HELP !== 'undefined' && id && HELP[id]) || null; } catch (e) { return null; } }
  function botonAyuda(titulo, ids) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'v2help'; b.textContent = '?'; b.setAttribute('aria-label', 'Ayuda: ' + titulo); b.setAttribute('aria-expanded', 'false');
    b.onclick = function (ev) { ev.stopPropagation(); if (POP && POP._b === b) return cerrarPop();
      cerrarPop(); var lista = [].concat(ids || []), partes = lista.map(function (id) { var t = textoAyuda(id); return t ? t : null; }).filter(Boolean);
      var p = document.createElement('div'); p.className = 'v2pop'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Ayuda: ' + titulo); p.tabIndex = -1;
      p.innerHTML = '<strong></strong>'; p.firstChild.textContent = titulo;
      var c = document.createElement('div'); c.textContent = partes.length ? partes.join(' ') : 'Función pendiente de investigación.'; p.appendChild(c);
      var extra = AYUDA_EXTRA[titulo]; if (extra) extra.forEach(function (x) { var e = document.createElement('b'); e.textContent = x[0]; p.appendChild(e); var d = document.createElement('span'); d.textContent = x[1]; p.appendChild(d); });
      document.body.appendChild(p); var r = b.getBoundingClientRect(); p.style.left = Math.max(6, Math.min(innerWidth - 330, r.left - 150)) + 'px'; p.style.top = (r.bottom + scrollY + 6) + 'px';
      p._b = b; POP = p; b.setAttribute('aria-expanded', 'true'); p.focus(); };
    return b; }
  function cerrarPop() { if (!POP) return; POP._b.setAttribute('aria-expanded', 'false'); var b = POP._b; POP.remove(); POP = null; try { b.focus(); } catch (e) { diag(e, 'foco de la ayuda'); } }
  document.addEventListener('click', function (ev) { if (POP && !POP.contains(ev.target)) cerrarPop(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && POP) cerrarPop(); });
  // líneas «qué cambia / qué no» SOLO donde el código lo respalda (ver UX_V2_TECHNICAL_AUDIT.md C.9)
  var AYUDA_EXTRA = {
    'Estado del camino': [['Qué cambia', 'Relieve del piso, desgaste y tránsito a la vez (0,6 / 1 / 1,6): baches, surcos y montoncitos de la calzada.'], ['Qué no cambia', 'El trazado, el ancho ni la vegetación.'], ['Recomendado', 'Normal.']],
    'Condición del día': [['Qué cambia', 'Charcos (agua.js) y, con humedad alta, menos agarre en el juego. Nieve: capa de nieve en todo el tramo, también sobre el camino (lo que cargaste a mano en Avanzado se respeta).'], ['Qué no cambia', 'La forma del camino.'], ['Recomendado', 'Húmedo (default).']],
    'Variante': [['Qué cambia', 'El sorteo de baches, cunetas y entorno. Mismo número = misma pista.'], ['Qué no cambia', 'Ninguna otra opción.']],
    'Vista y edición': [['Atajos del visor', 'WASD para moverte, H ayuda, Ctrl+Z deshacer, Ctrl+Enter confirmar.']],
  };

  // ---------- 1 · Proyecto ----------
  var g1 = grupo('proyecto', 'Proyecto', null, ['tname', 'saveProj']);
  moverId(g1, 'tname');
  var filaGuardar = byId('saveProj') && byId('saveProj').closest('section'); if (filaGuardar) { filaGuardar.classList.add('v2keep'); mover(g1, filaGuardar); }
  var rec = byId('recover'); if (rec) { rec.classList.add('v2keep'); panels.proyecto.insertBefore(rec, g1); }
  var recon = byId('reconProject'); if (recon) { recon.classList.add('v2keep'); recon.dataset.v2visible = '1'; mover(grupo('proyecto', 'Reconstrucción y procedencia', 'avanzado', ['reconName']), recon);
    $$('#reconProject details > summary').forEach(function (s) { if (/Correcciones asistidas|Servicios externos|Fotos revisadas/.test(s.textContent)) s.parentElement.dataset.modo = 'diag'; }); }

  // ---------- 2 · Recorrido ----------
  var sec1 = byId('undo') && byId('undo').closest('section');
  var g2 = grupo('recorrido', 'Marcar el tramo', null, ['undo', 'gpsRef']);
  var p2 = document.createElement('p'); p2.className = 'mut'; p2.textContent = 'Buscá el lugar con el buscador del mapa y hacé clic en la calle donde empieza el tramo. En cada cruce, clic en la calle verde por la que sigue.'; g2.appendChild(p2);
  if (sec1) { var pasos = sec1.querySelector('ol.pasos'); if (pasos) { pasos.dataset.modo = 'diag'; g2.appendChild(pasos); }
    sec1.querySelectorAll('.tabs').forEach(function (t) { mover(g2, t, 'avanzado'); t.dataset.v2visible = '1'; });
    sec1.querySelectorAll(':scope > [data-only]').forEach(function (w) { g2.appendChild(w); });
    var hint = byId('hint'); if (hint) g2.appendChild(hint); }
  var st = $1('.stage'); if (st) st.dataset.modo = 'diag';
  // UX M9 (Fase 2/8): buscar alternativas por coordenadas y recargar calles son herramientas de diagnóstico
  var fa = byId('findAlt') && byId('findAlt').closest('.row'); if (fa) fa.dataset.modo = 'diag'; var ln = byId('loadNet'); if (ln) ln.dataset.modo = 'diag';
  var m6 = byId('m6Seccion'); if (m6) mover(grupo('proyecto', 'Pistas existentes', null, false), m6);
  var pat = byId('patSeccion'); if (pat) mover(grupo('proyecto', 'Identidad patagónica — Probar en Assetto Corsa', null, false), pat);

  // ---------- 3 · Entorno ----------
  var g3 = grupo('entorno', 'Paisaje', null, ['biome']);
  moverId(g3, 'biome'); mover(g3, byId('biomeInfo')); mover(g3, byId('zonaInfo')); if (byId('zonaBanner')) mover(g3, byId('zonaBanner'));
  var gCam = grupo('entorno', 'Camino', null, ['surface']);
  moverId(gCam, 'surface');
  var estado = compuesto(gCam, 'Estado del camino', 'v2estado', [['0.6', 'Bueno'], ['1', 'Normal'], ['1.6', 'Castigado']],
    function () { var r = byId('relief'), w = byId('wear'), t = byId('traffic'); var v = [r, w, t].map(function (e) { return e ? String(+e.value) : '1'; }); return v[0] === v[1] && v[1] === v[2] ? v[0] : ''; },
    function (v) { ['relief', 'wear', 'traffic'].forEach(function (id) { var e = byId(id); if (e) { e.value = v; e.dataset.manual = '1'; e.dataset.origen = 'usuario'; } }); ['relief', 'wear', 'traffic'].forEach(function (id) { var e = byId(id); if (e) e.dispatchEvent(new Event('change', { bubbles: true })); }); });
  var gDia = grupo('entorno', 'Condición del día', null, ['agua_clima', 'snow', 'season']);
  compuesto(gDia, 'Condición', 'v2dia', [['seco', 'Seco'], ['humedo', 'Húmedo'], ['lluvia', 'Lluvia'], ['despues', 'Después de la lluvia'], ['nieve', 'Nieve']],
    function () { var s = byId('snow'), a = byId('agua_clima'); return s && s.checked ? 'nieve' : (a ? a.value : 'humedo'); },
    function (v) { var a = byId('agua_clima'), cambiados = UIV2_NIEVE.aplicar({ snow: byId('snow'), snowRoad: byId('snowRoad'), snowAlt: byId('snowAlt') }, v === 'nieve');
      if (a) { a.value = v === 'nieve' ? 'humedo' : v; a.dataset.manual = '1'; a.dataset.origen = 'usuario'; cambiados.push(a); }
      cambiados.forEach(function (e) { e.dispatchEvent(new Event('change', { bubbles: true })); }); });
  moverId(gDia, 'season');
  var gVar = grupo('entorno', 'Variante', null, ['variante']); moverId(gVar, 'variante');
  var gGen = grupo('entorno', 'Generar', null, ['gen']); moverId(gGen, 'gen'); mover(gGen, byId('prog'));
  var resEnt = document.createElement('div'); resEnt.id = 'v2resEntorno'; resEnt.className = 'mut'; resEnt.setAttribute('role', 'status'); gGen.insertBefore(resEnt, gGen.children[1]);
  // Avanzado: familias (los bloques originales enteros)
  var sec2 = byId('biome') && byId('veg') && byId('veg').closest('section');
  var gAv = grupo('entorno', 'Ajustes por familia', 'avanzado', ['relief', 'wear', 'traffic', 'veg', 'density', 'rocks']);
  if (sec2) { sec2.classList.add('v2keep'); sec2.dataset.v2visible = '1'; sec2.dataset.modo = 'avanzado'; var h2 = sec2.querySelector('h2'); if (h2) h2.remove(); gAv.appendChild(sec2);
    sec2.querySelectorAll('details').forEach(function (d) { var t = (d.querySelector('summary') || {}).textContent || ''; if (/Irregularidades|Materiales|Entorno nuevo|Datos de elevación/.test(t)) d.dataset.modo = 'diag'; }); }
  ['pozos'].forEach(function (id) { moverId(gAv, id, 'avanzado'); });
  var pais = byId('paisaje') && byId('paisaje').closest('details'); if (pais) mover(gAv, pais, 'avanzado');
  var agua = byId('agua_clima') && byId('agua_clima').closest('details'); if (agua) mover(gAv, agua, 'avanzado');
  moverId(gAv, 'resetDefaults', 'avanzado');
  ['paisajeSeed', 'agua_seed', 'agua_tam'].forEach(function (id) { var u = unidad(id); if (u) u.dataset.modo = 'diag'; });

  // ---------- 4 · Edición ----------
  var g4 = grupo('edicion', 'Vista y edición', null, ['openViewer', 'viewSel']);
  var p4 = document.createElement('p'); p4.className = 'mut'; p4.textContent = 'Las herramientas (altura, lomada, salto, bache, ancho, curva, piso, barrera, puente, objetos y árboles) están en la vista 3D, con Deshacer, Rehacer y OK.'; g4.appendChild(p4);
  moverId(g4, 'openViewer');
  var ed = byId('editor'); if (ed) { ed.classList.add('v2keep'); mover(grupo('edicion', 'Editor lateral y perfil', 'avanzado', ['tRaise', 'tBank']), ed); }

  // ---------- 5 · Revisión ----------
  var g5 = grupo('revision', 'Revisar la pista', null, ['valBtn']);
  var sem = document.createElement('div'); sem.className = 'v2sem'; sem.id = 'v2semaforo'; sem.setAttribute('role', 'status'); sem.dataset.c = 'gris'; sem.textContent = 'Generá la pista y después tocá «Revisar la pista».'; g5.appendChild(sem);
  var vb = byId('valBtn'); if (vb) { var box = vb.closest('div'); if (box) { box.dataset.v2visible = '1'; mover(g5, box); } vb.textContent = 'Revisar la pista'; var vok = unidad('valOk'); if (vok) vok.dataset.modo = 'avanzado'; }

  // ---------- 6 · Exportación ----------
  var g6 = grupo('exportacion', 'Descargar para Assetto Corsa', null, ['zipBtn']);
  var tam = document.createElement('div'); tam.className = 'mut'; tam.id = 'v2tam'; g6.appendChild(tam);
  ['zipBtn', 'dl', 'exportSafe'].forEach(function (id) { mover(g6, byId(id)); });
  var exr = byId('exportRecovery'); if (exr) mover(g6, exr, 'diag');
  var inst = document.createElement('ol'); inst.className = 'mut'; inst.innerHTML = '<li>Tocá «Preparar descarga» y después «Descargar».</li><li>En Content Manager arrastrá el ZIP a la ventana (o descomprimilo en <code>assettocorsa/content/tracks</code>).</li><li>Elegí la pista en Content Manager y salí a manejar.</li>'; g6.appendChild(inst);
  var gEx = grupo('exportacion', 'Opciones de exportación', 'avanzado', ['layouts', 'expSectores', 'expTexComp', 'aiRacing', 'pits', 'withRBR']);
  var rbr = unidad('withRBRs'); if (rbr) { rbr.dataset.modo = 'avanzado'; rbr.classList.remove('simple-only'); gEx.appendChild(rbr);
    var nota = document.createElement('div'); nota.className = 'mut'; nota.textContent = 'RBR: experimental. El paquete se genera, pero todavía no está validado (última prueba: física como asfalto).'; gEx.appendChild(nota); }
  var expDet = byId('layouts') && byId('layouts').closest('details'); if (expDet) { expDet.dataset.v2visible = '1'; mover(gEx, expDet); expDet.open = true; }
  ['mlDetail', 'res', 'zoom'].forEach(function (id) { var u = unidad(id); if (u) u.dataset.modo = 'diag'; });
  var rp = byId('renderProfilesPanel'); if (rp) { rp.classList.add('v2keep'); rp.dataset.v2visible = '1'; mover(grupo('exportacion', 'Luz y color en el simulador', 'avanzado', ['rpDestino']), rp); var ul = unidad('rpUpdateLight'); if (ul) ul.dataset.modo = 'diag'; }

  // ---------- M7-G: «Infraestructura de tramo» (cambia la generación) y «Superficies dinámicas» (solo exportación) ----------
  var m7i = byId('m7infra'); if (m7i) { m7i.classList.add('v2keep'); m7i.dataset.v2visible = '1'; var h7 = m7i.querySelector('h2'); if (h7) h7.remove(); mover(grupo('entorno', 'Infraestructura de tramo', null, ['m7ext', 'm7sen', 'm7cronoOn']), m7i); }
  var m7s = byId('supDin'); if (m7s) { m7s.classList.add('v2keep'); m7s.dataset.v2visible = '1'; var h7s = m7s.querySelector('h2'); if (h7s) h7s.remove(); mover(grupo('exportacion', 'Superficies dinámicas (CSP)', null, ['sup_on']), m7s); }
  // ---------- UX M9 (Fase 8): lo que caía en «Otros (interfaz clásica)» tiene su grupo ----------
  var fis = byId('fisBox'); if (fis) mover(grupo('entorno', 'Física de barro, charcos y hielo', 'avanzado', false), fis);
  var hue = byId('hueBox'); if (hue) mover(grupo('entorno', 'Huellones', 'avanzado', false), hue);
  // Un control nuevo sin lugar asignado no se pierde, pero tampoco se esconde en un depósito: queda en Diagnóstico y avisa (tests/ux_m9_chrome.test.js exige que no haya ninguno)
  var resto = $$('aside > section:not(.v2keep)').filter(function (s) { return s.querySelector('input,select,button,textarea'); });
  if (resto.length) { console.warn('UI: controles sin lugar asignado', resto.map(function (s) { return s.id || s.textContent.trim().slice(0, 40); })); var gO = grupo('entorno', 'Sin clasificar', 'diag', false); resto.forEach(function (s) { s.classList.add('v2keep'); gO.appendChild(s); }); }
  // log → «Detalle técnico»
  var lg = byId('log'); if (lg) { var det = document.createElement('details'); det.id = 'v2log'; det.innerHTML = '<summary>Detalle técnico (log)</summary>'; aside.appendChild(det); det.appendChild(lg); }
  var main = document.createElement('div'); main.id = 'v2main'; main.innerHTML = '<button type="button" class="b" id="v2mainBtn"></button>'; aside.appendChild(main);

  // ---------- controles compuestos (escriben los originales en una sola operación; sin id persistente) ----------
  function compuesto(dest, titulo, key, opciones, leer, escribir) {
    var l = document.createElement('label'); l.className = 'f'; l.textContent = titulo + ' ';
    var s = document.createElement('select'); s.dataset.v2 = key; s.setAttribute('aria-label', titulo);
    opciones.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; s.appendChild(op); });
    var otro = document.createElement('option'); otro.value = ''; otro.textContent = 'Personalizado (ver Avanzado)'; otro.disabled = true; s.appendChild(otro);
    s.addEventListener('change', function (ev) { ev.stopPropagation(); if (s.value) escribir(s.value); }); l.appendChild(s); dest.appendChild(l);
    s._leer = function () { var v = leer(); if (s !== document.activeElement) s.value = v; }; COMP.push(s); return s; }

  // ---------- modos ----------
  function clase(m) { ['simple', 'avanzado', 'diag'].forEach(function (k) { document.body.classList.toggle('modo-' + k, k === m); }); }
  function setModoV2(m, quiet) { clase(m); if (window.UIV2 && m !== 'simple') window.UIV2.ultimoExperto = m;
    try { if (typeof setModo === 'function') setModo(m === 'simple' ? 'simple' : 'adv'); } catch (e) { diag(e, 'cambiar de modo'); }
    $$('#v2bar [data-m]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.m === m)); });
    try { localStorage.setItem('uiv2Modo', m); } catch (e) { diag(e, 'recordar el modo'); } if (!quiet) anunciar(); }
  $$('#v2bar [data-m]').forEach(function (b) { b.onclick = function () { if (b.dataset.m === 'simple' && window.M9 && window.M9.experto) { window.M9.experto(false); return; } setModoV2(b.dataset.m); }; });

  // ---------- riel (←/→/Home/End) ----------
  var actual = 'proyecto';
  function irA(p, foco) { actual = p; $$('#v2rail [role=tab]').forEach(function (b) { var on = b.dataset.paso === p; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && foco) b.focus(); });
    Object.keys(panels).forEach(function (k) { panels[k].classList.toggle('on', k === p); }); try { localStorage.setItem('uiv2Paso', p); } catch (e) { diag(e, 'recordar el paso'); } actualizar(); }
  rail.addEventListener('click', function (ev) { var b = ev.target.closest('[role=tab]'); if (b) irA(b.dataset.paso); });
  rail.addEventListener('keydown', function (ev) { var ks = PASOS.map(function (p) { return p[0]; }), i = ks.indexOf(actual), n = null;
    if (ev.key === 'ArrowRight') n = ks[(i + 1) % ks.length]; else if (ev.key === 'ArrowLeft') n = ks[(i + ks.length - 1) % ks.length]; else if (ev.key === 'Home') n = ks[0]; else if (ev.key === 'End') n = ks[ks.length - 1];
    if (n) { ev.preventDefault(); irA(n, true); } });
  tabs.addEventListener('click', function (ev) { var b = ev.target.closest('[data-t]'); if (!b) return; document.body.classList.toggle('v2-mapa', b.dataset.t === 'mapa'); try { map.invalidateSize(); } catch (e) { diag(e, 'redibujar el mapa'); } });

  // ---------- estados (UX_V2_STATE_MODEL.md): huellas baratas, sin regenerar ----------
  // UX-03: la huella sale de UIV2_HUELLA (todos los controles que cambian el resultado + estado fuera de los controles)
  var fnv = UIV2_HUELLA.fnv;
  function leerControles() { return $$('aside input[id], aside select[id], aside textarea[id]').map(function (e) { // FASE3: + textarea (sectores rg_*)
    return { id: e.id, type: e.type, value: e.value, checked: e.checked, zona: e.closest('#editor') ? 'editor' : e.closest('#reconProject') ? 'recon' : e.closest('#renderProfilesPanel') ? 'render' : '' }; }); }
  function huellaGeo() { return fnv(JSON.stringify([G.path, (S.wps || []).map(function (p) { return [p.lat, p.lng]; }), S.rectBounds ? S.rectBounds.toBBoxString() : null, S.side, S.spawn ? [S.spawn.lat, S.spawn.lng] : null])); }
  function huellas() {
    var rend = null; try { rend = typeof RenderProfiles !== 'undefined' ? RenderProfiles.serializeOverrides() : null; } catch (e) { diag(e, 'huella: perfiles de render'); }
    var mat = typeof EXPORT_MATERIAL_MODE !== 'undefined' ? EXPORT_MATERIAL_MODE : null;
    var fu = UIV2_HUELLA.fuentes({ gpsRefTrack: S.gpsRefTrack, demCustom: typeof DEM !== 'undefined' ? DEM.custom : null, userNotes: S.userNotes }); // ERR-E2E-01
    var p = UIV2_HUELLA.calcular(leerControles(), { gen: { rodadas: S.rodadas || null, texOpt: S.texOpt || null, ...(S.huellones ? { huellones: S.huellones } : {}) /* M3-HUE */, ...(S.pincelTerreno ? { pincelTerreno: typeof pincelClave === 'function' ? pincelClave(S.pincelTerreno) : S.pincelTerreno } : {}) /* UX M3 */, fuentes: fu.gen } /* 21/12: sin «entorno» (el panel Entorno nuevo se sacó; no llegaba a la generación) */, exp: { render: rend, material: mat, notas: fu.exp } });
    var gen = p.gen + '.' + huellaGeo() + '.' + fnv(JSON.stringify([S.edits || [], S.placed || [], ...(S.arbolesEd ? [S.arbolesEd] : []) /* UX M5 */]));
    
    var pb = UIV2_HUELLA.calcular(leerControles(), { gen: { rodadas: S.rodadas || null, texOpt: S.texOpt || null, fuentes: fu.gen } }); // UX M9: sin lo editado en 3D (eso ya se ve): dice si hay que generar de nuevo
    return { gen: gen, todo: gen + '|' + p.exp, base: pb.gen + '.' + huellaGeo() };
  }
  function huellaSegura() { try { return huellas(); } catch (e) { diag(e, 'huella'); var u = 'x' + Date.now() + Math.random(); return { gen: u, todo: u, base: u }; } } // si falla, nunca «listo»
  var H = { res: null, val: null, ultRes: null, ultVal: null, genInicio: null };
  // la huella se toma al tocar «Generar» (no al ver el resultado): lo que se cambie mientras genera deja la pista desactualizada
  document.addEventListener('click', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('#gen')) H.genInicio = { h: huellaSegura().gen, b: huellaSegura().base, seq: typeof EXPORT !== 'undefined' ? EXPORT.genSeq : null }; }, true);
  function estados() {
    var e = {}, hay = !!S.result, hh = huellaSegura(), cur = hh.gen;
    // UX M9: referencia débil. Con la referencia directa, este módulo (ahora siempre activo) retenía el tramo anterior mientras se generaba el nuevo (lo detectó tests/reabrir_40km)
    if ((S.result || null) !== (H.ultRes ? H.ultRes.deref() || null : null)) { H.ultRes = S.result ? new WeakRef(S.result) : null; var gi = H.genInicio; var deGen = gi && gi.seq != null && S.result && S.result.genId === gi.seq + 1; H.res = hay ? (deGen ? gi.h : cur) : null; H.resB = hay ? (deGen ? gi.b : hh.base) : null; H.genInicio = null; H.val = null; }
    var vl = typeof VALID !== 'undefined' ? VALID.last : null; if (vl !== H.ultVal) { H.ultVal = vl; H.val = vl ? H.res : null; }
    var tn = byId('tname'); e.proyecto = byId('recover') && byId('recover').style.display !== 'none' ? 'aviso' : (tn && tn.value.trim() ? 'listo' : 'pendiente');
    var rg = (S.routeGeom && S.routeGeom.length >= 2) || !!S.rectBounds, kw = byId('kmWarn'); e.recorrido = rg ? (kw && kw.style.display !== 'none' && kw.textContent.trim() ? 'aviso' : 'listo') : 'pendiente';
    e.entorno = byId('zonaBanner') ? 'aviso' : 'listo';
    var desact = !!(hay && H.res && H.res !== cur), sinConf = typeof ED !== 'undefined' && ED.session;
    e.edicion = !hay ? 'pendiente' : (desact || sinConf ? 'aviso' : 'listo');
    e.revision = !H.val ? 'pendiente' : (H.val !== H.res || desact || (vl && vl.zones && vl.zones.length) ? 'aviso' : 'listo');
    // UX-04: el ZIP se marca con S.lastZip (lo escribe runExportZip), sea streaming a disco o descarga en memoria
    e.exportacion = UIV2_HUELLA.estadoZip(S.lastZip, S.result, hh.todo, desact);
    return { e: e, desact: desact, viejo: !!(hay && H.resB && H.resB !== hh.base), todo: hh.todo, hay: hay, vl: vl, sinConf: sinConf };
  }
  var ultimoResumen = '';
  function actualizar() {
    var x = estados(); if (window.UIV2) window.UIV2.ultimo = x;
    $$('#v2rail [role=tab]').forEach(function (b) { b.dataset.estado = x.e[b.dataset.paso]; b.setAttribute('aria-label', b.textContent + ' (' + x.e[b.dataset.paso] + ')'); });
    COMP.forEach(function (s) { s._leer && s._leer(); });
    // semáforo de revisión (verde = sin zonas para revisar; amarillo = zonas; rojo = validación sobre un resultado viejo o sin resultado)
    if (!x.hay) { sem.dataset.c = 'gris'; sem.textContent = 'Todavía no hay pista generada.'; }
    else if (!x.vl || !H.val) { sem.dataset.c = 'gris'; sem.textContent = 'Pista generada. Tocá «Revisar la pista».'; }
    else if (H.val !== H.res || x.desact) { sem.dataset.c = 'rojo'; sem.textContent = 'La revisión es de una versión anterior: generá de nuevo y volvé a revisar.'; }
    else if (x.vl.zones && x.vl.zones.length) { sem.dataset.c = 'amarillo'; sem.textContent = x.vl.zones.length + ' zona(s) para revisar. Tocá una zona de la lista para ir al lugar.'; }
    else { sem.dataset.c = 'verde'; sem.textContent = 'Sin zonas para revisar.'; }
    // tamaño del ZIP (dato real del enlace) o aviso
    var z = S.lastZip; tam.textContent = x.e.exportacion === 'aviso' ? 'El ZIP es de una versión anterior: prepará la descarga de nuevo.'
      : x.e.exportacion === 'listo' ? 'Listo: ' + z.nombre + ' (' + (z.size / 1e6).toFixed(1).replace('.', ',') + ' MB)' + (z.streamed ? ', ya guardado en el disco.' : '.')
      : (x.hay ? 'El tamaño se conoce al preparar la descarga (en una prueba de 0,4 km: 253 MB).' : 'Primero generá la pista.');
    resEnt.textContent = resumenEntorno();
    // guardado
    var gtxt = [];
    if (S.lastAutoErr) gtxt.push(S.lastAutoErrTipo === 'cuota' ? '⚠ No entra en el navegador: guardalo como archivo' : '⚠ Error al guardar en el navegador'); else if (S.lastAutoAt) gtxt.push('Guardado en este navegador hace ' + hace(S.lastAutoAt));
    if (S.lastFile) gtxt.push('Archivo: ' + S.lastFile.name); else if (S.lastAutoAt) gtxt.push('sin guardar en archivo');
    byId('v2guardado').textContent = gtxt.join(' · ');
    // botón principal (móvil): Generar o Descargar
    var mb = byId('v2mainBtn'); if (mb) { var zipOk = x.e.exportacion === 'listo', enDisco = zipOk && S.lastZip.streamed; mb.textContent = enDisco ? 'ZIP guardado (exportar de nuevo)' : zipOk ? 'Descargar' : (x.hay && !x.desact ? 'Preparar descarga' : 'Generar pista');
      mb.onclick = function () { if (enDisco) byId('zipBtn').click(); else if (zipOk) byId('dl').click(); else if (x.hay && !x.desact && byId('zipBtn')) byId('zipBtn').click(); else byId('gen').click(); }; }
    var lines = resumenGeneral(x); if (lines !== ultimoResumen) { ultimoResumen = lines; res.textContent = lines; }
    origenes();
  }
  function hace(t) { var s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' s' : Math.round(s / 60) + ' min'; }
  function selTxt(id) { var e = byId(id); if (!e) return ''; if (e.tagName === 'SELECT') { var o = e.options[e.selectedIndex]; return o ? o.textContent.trim() : ''; } return e.type === 'checkbox' ? (e.checked ? 'sí' : 'no') : e.value; }
  function resumenEntorno() { // configuración EFECTIVA: lee los controles reales y opt()
    try { var o = opt(); var est = COMP[0] && COMP[0].value ? COMP[0].options[COMP[0].selectedIndex].textContent : 'personalizado';
      var dia = COMP[1] ? COMP[1].options[COMP[1].selectedIndex].textContent : selTxt('agua_clima');
      var t = selTxt('biome') + ' · camino ' + est.toLowerCase() + ' · ' + dia.toLowerCase() + ' · ' + selTxt('season').split('(')[0].trim().toLowerCase() + ' · variante ' + selTxt('variante') + '.';
      var arb = +o.density > 0 && o.veg !== false ? 'Árboles: sí (densidad ' + selTxt('density').toLowerCase() + ')' : 'Sin árboles';
      t += ' ' + arb + '; piedras al costado: ' + selTxt('rocks').toLowerCase() + '; cunetas: ' + selTxt('ditch').toLowerCase() + '; objetos automáticos: ' + (o.autoObj ? 'sí' : 'no') + '.';
      return t; } catch (e) { return ''; } }
  function resumenGeneral(x) {
    var L = [];
    L.push(x.e.recorrido === 'pendiente' ? 'Buscá un lugar o subí un GPX para empezar.' : 'Recorrido: ' + ((byId('routeInfo') || {}).textContent || '').split('.')[0] + '.');
    L.push(!x.hay ? 'Pista: sin generar.' : (x.desact ? 'Pista: cambiaste opciones o el recorrido; generá de nuevo para aplicarlo.' : 'Pista: generada' + (x.sinConf ? ' (con cambios del editor sin confirmar).' : '.')));
    if (x.hay) L.push('Revisión: ' + sem.textContent);
    if (x.hay) L.push('Descarga: ' + (x.e.exportacion === 'listo' ? 'lista.' : x.e.exportacion === 'aviso' ? 'el ZIP es de una versión anterior.' : 'sin preparar.'));
    var p = (byId('prog') || {}).textContent; if (p && p.trim()) L.push(p.trim().slice(0, 140));
    return L.slice(0, 5).join('\n'); }
  function anunciar() { ultimoResumen = ''; actualizar(); }

  // ---------- origen del valor (Avanzado) + «volver al automático» por control ----------
  var NOM = { usuario: 'Usuario', bioma: 'Paisaje', zona: 'Zona', auto: 'Auto' };
  function origenes() { if (!document.body.classList.contains('modo-avanzado') && !document.body.classList.contains('modo-diag')) return;
    $$('aside [data-origen]').forEach(function (el) { var o = el.dataset.origen, tag = el._v2o;
      if (!tag) { tag = document.createElement('span'); tag.className = 'v2orig'; el._v2o = tag; el.after(tag); var bt = document.createElement('button'); bt.type = 'button'; bt.className = 'v2reset'; bt.textContent = '↺'; bt.title = 'Volver al automático'; bt.setAttribute('aria-label', 'Volver al automático: ' + el.id);
        bt.onclick = function () { if (typeof volverAlAutomatico === 'function') volverAlAutomatico(el.id); actualizar(); }; tag.after(bt); el._v2r = bt; }
      if (tag.dataset.o !== o) { tag.dataset.o = o; tag.textContent = NOM[o] || o; } el._v2r.style.display = el.dataset.manual ? '' : 'none'; }); }

  // ---------- «Empezar de cero» con deshacer de 10 s (reutiliza el descarte de la Fase 1) ----------
  var toast = document.createElement('div'); toast.id = 'v2toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  var rno = byId('recoverNo'); if (rno) { rno.textContent = 'Empezar de cero'; rno.addEventListener('click', function () {
    toast.innerHTML = 'Se descartó el último trabajo. <button type="button" class="b" id="v2undoDesc">Deshacer</button>'; toast.style.display = 'block';
    byId('v2undoDesc').onclick = function () { try { var d = JSON.parse(localStorage.getItem('generador-pistas-auto-descartado') || 'null'); if (d) loadProject(d).catch(function (e) { log('No se pudo recuperar: ' + e.message, 'err'); }); } catch (e) { diag(e, 'deshacer el descarte'); log('No se pudo recuperar lo descartado: ' + e.message, 'err'); } toast.style.display = 'none'; };
    clearTimeout(toast._t); toast._t = setTimeout(function () { toast.style.display = 'none'; }, 10000); }); }
  var ryes = byId('recoverYes'); if (ryes) ryes.textContent = 'Abrir';

  // ---------- nomenclatura V2 (spec §4) ----------
  var RENOMBRAR = { biome: 'Tipo de paisaje', surface: 'Tipo de camino', pozos: 'Pozos y baches', hsmooth: 'Perfil del camino: suavizado (m)', suavizado: 'Cunetas: redondeo %',
    pisoPreset: 'Piso medido de la zona', agua_clima: 'Condición del día', variante: 'Variante (1, 2 o 3)' };
  Object.keys(RENOMBRAR).forEach(function (id) { var e = byId(id), l = e && e.closest('label'); if (!l) return; for (var n = l.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = RENOMBRAR[id] + ' '; break; } });
  var ta = byId('tApply'); if (ta) ta.textContent = 'Reconstruir con los cambios';
  // ---------- Nuevo proyecto (con deshacer 10 s; no toca archivos ni exportaciones; el token queda) ----------
  var nb = document.createElement('button'); nb.type = 'button'; nb.className = 'b'; nb.id = 'v2nuevo'; nb.textContent = '🆕 Nuevo proyecto'; g1.appendChild(nb);
  nb.onclick = function () { if (!confirm('¿Empezar un proyecto nuevo? Se borra el recorrido y las ediciones de esta pantalla (se puede deshacer durante 10 s; tus archivos guardados no se tocan).')) return;
    var snap = null; try { snap = projectState(); } catch (e) { diag(e, 'nuevo proyecto: copia para deshacer'); }
    try { byId('clear').click(); S.edits = []; S.placed = []; S.pincelTerreno = null; /* UX M3 */ S.arbolesEd = null; /* UX M5 */ S.patronesV2 = true; /* PROC-02/04: proyecto nuevo = patrones con semilla */ if (typeof editsChanged === 'function') editsChanged(); byId('tname').value = 'Mi pista'; if (typeof resetDefaults === 'function') resetDefaults(); } catch (e) { diag(e, 'nuevo proyecto'); log('Nuevo proyecto: no se pudo limpiar todo (' + e.message + ').', 'err'); }
    toast.innerHTML = 'Proyecto nuevo. <button type="button" class="b" id="v2undoNuevo">Deshacer</button>'; toast.style.display = 'block';
    byId('v2undoNuevo').onclick = function () { if (snap) loadProject(snap); toast.style.display = 'none'; };
    clearTimeout(toast._t); toast._t = setTimeout(function () { toast.style.display = 'none'; }, 10000); };
  // ---------- arranque ----------
  var m0 = Q.get('diag') === '1' ? 'diag' : (function () { try { return localStorage.getItem('uiv2Modo') || 'simple'; } catch (e) { return 'simple'; } })();
  setModoV2(m0, true);
  var p0 = (function () { try { return localStorage.getItem('uiv2Paso'); } catch (e) { return null; } })(); irA(PASOS.some(function (p) { return p[0] === p0; }) ? p0 : 'proyecto');
  setInterval(actualizar, 1000);
  aside.addEventListener('change', function () { clearTimeout(aside._v2t); aside._v2t = setTimeout(actualizar, 50); });
  window.UIV2 = { clase: clase, ultimo: null, ultimoExperto: m0 === 'simple' ? 'avanzado' : m0, irA: irA, setModo: setModoV2, estados: estados, actualizar: actualizar, panels: panels, huella: function () { return huellaSegura().todo; } };
})();
