// ---------- M6: interfaz «Pistas existentes» (importar → analizar → revisar → corregir → editar → comparar → validar → exportar) ----------
// Solo navegador. Usa los módulos puros de M6 (KN5LECTOR, M6IMPORTADOR, M6EDICION, M6EXPORTAR, M6RALLY…) y el MISMO three.js
// que la vista 3D de la app (assets_ui/three-r128 + OrbitControls). No hay un segundo motor: el visor de M6 es una escena
// three.js aparte que se crea recién al abrir una pista importada (carga diferida) y se libera al cerrar.
// Reglas: cada control está conectado a una operación real; lo desconocido no se toca solo; apariencia y física separadas;
// el KN5 original nunca se modifica (se exporta otro con nombre nuevo).
(function (G) {
  'use strict';
  if (typeof document === 'undefined') return;
  const L = G.KN5LECTOR, P = G.M6PROYECTO, EJE = G.M6EJE, I = G.M6IMPORTADOR, ED = G.M6EDICION, X = G.M6EXPORTAR, R = G.M6RALLY, PJ = G.M6PISTAJSON;
  if (!L || !P || !I || !ED || !X || !R) { console.warn('M6: faltan módulos; la sección «Pistas existentes» queda desactivada'); return; }
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (x, d) => (+x).toLocaleString('es-AR', { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: 0 });
  const MB = b => (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + ' MB';

  const CATS = ['calzada', 'banquina', 'cuneta', 'talud', 'terreno_cercano', 'terreno_lejano', 'vegetacion', 'arbol', 'piedra', 'edificio', 'cartel', 'guardarrail', 'auxiliar', 'colision', 'desconocido'];
  const CAT_NOMBRE = { calzada: 'Calzada', banquina: 'Banquinas', cuneta: 'Cunetas', talud: 'Taludes', terreno_cercano: 'Terreno cercano', terreno_lejano: 'Terreno lejano', vegetacion: 'Vegetación', arbol: 'Árboles', piedra: 'Piedras', edificio: 'Edificios', cartel: 'Carteles', guardarrail: 'Guardarraíles', auxiliar: 'Objetos auxiliares', colision: 'Colisión (invisible)', desconocido: 'Sin identificar' };
  const CAT_COLOR = { calzada: 0x50555c, banquina: 0xbfa16a, cuneta: 0x8a5a2c, talud: 0xa07a48, terreno_cercano: 0x6f9a48, terreno_lejano: 0x48663a, vegetacion: 0x3fae3f, arbol: 0x1d7a2f, piedra: 0x9c9c9c, edificio: 0xc8643c, cartel: 0xe8c81c, guardarrail: 0xdadada, auxiliar: 0x7a78d0, colision: 0xff40ff, desconocido: 0xff3636 };
  const NIVEL = { recuperado: ['Recuperado', '#2ecc71'], reconstruido: ['Reconstruido', '#3fa7ff'], inferido: ['Inferido (con incertidumbre)', '#e0a800'], manual: ['Requiere intervención', '#ff8a3d'], no_recuperable: ['No recuperable', '#ff6b6b'] };
  const ESTADO_COLOR = { original: 0x6d747c, modificado: 0xff9a2e, oculto: 0x444444, eliminado: 0x222222, nuevo: 0x2ecc71, regenerado: 0x2ecc71 };
  const PASOS = [['importar', '1 · Importar'], ['analizar', '2 · Analizar'], ['revisar', '3 · Revisar'], ['corregir', '4 · Corregir'], ['editar', '5 · Editar'], ['comparar', '6 · Comparar'], ['validar', '7 · Validar'], ['exportar', '8 · Exportar']];
  const MAPAS = ['txDiffuse', 'txNormal', 'txDetail', 'txMask', 'txDetailR', 'txDetailG', 'txDetailB', 'txDetailA'];
  const LEER_EXT = /\.(kn5|ini|json|lua|dds|png|jpe?g|ai|csv|txt|gpx|kml|geojson|rallyproject)$/i;
  const LIM = { archivo: 1024 * 1048576, total: 2048 * 1048576 };

  // ---------- estado ----------
  const S = {
    paso: 'importar', avanzado: false, entrada: null, archivos: null, carpeta: [], kn5: null, pr: null, M: null, res: null,
    sel: new Set(), pv: null, validacion: null, ctrl: null, notas: [], analisis: null, ultimaDescarga: null, verOriginal: false, abierto: false,
  };
  const V = { renderer: null, scene: null, camera: null, controls: null, grupo: null, porId: new Map(), color: 'categoria', wire: false, resaltar: '', ocultos: new Set(), invisibles: false, pend: false, ro: null, eje: null, rango: null, cargando: 0, total: 0, gen: 0 };

  // ---------- estilos y DOM ----------
  const CSS = `
#m6{position:fixed;inset:0;z-index:2000;background:#0d0f12;color:#e9ecef;display:none;flex-direction:column;font:13px/1.45 Inter,system-ui,sans-serif}
#m6.on{display:flex}#m6 *{box-sizing:border-box}
#m6 .m6top{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #262a30;background:#14171b;flex-wrap:wrap}
#m6 .m6top h2{font:700 19px 'Barlow Condensed',sans-serif;text-transform:uppercase;letter-spacing:.5px;margin:0 10px 0 0;color:#fff}#m6 .m6top h2 span{color:#ffd200}
#m6 .m6pasos{display:flex;gap:4px;flex-wrap:wrap;flex:1}#m6 .m6pasos button{background:#1c2025;color:#cfd4d9;border:1px solid #2c3138;border-radius:6px;padding:5px 9px;cursor:pointer;font-weight:600;font-size:12px}
#m6 .m6pasos button.on{background:#ffd200;color:#111;border-color:#ffd200}#m6 .m6pasos button:disabled{opacity:.35;cursor:not-allowed}
#m6 .m6body{flex:1;display:flex;min-height:0}#m6 .m6vis{flex:1;position:relative;min-width:0;background:#1a1e23}
#m6 #m6view{position:absolute;inset:0}#m6 #m6view canvas{display:block;width:100%;height:100%}
#m6 .m6vbar{position:absolute;top:8px;left:8px;right:8px;display:flex;gap:5px;flex-wrap:wrap;z-index:2;pointer-events:none}#m6 .m6vbar>*{pointer-events:auto}
#m6 .m6vbar button,#m6 .m6vbar label{background:#000b;color:#fff;border:1px solid #fff3;border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer;display:flex;gap:4px;align-items:center}
#m6 .m6vbar button.on{background:#ffd200;color:#111}#m6 .m6vbar select,#m6 .m6vbar input{background:#0f1114;color:#fff;border:1px solid #fff3;border-radius:4px;padding:1px 3px;font-size:12px}
#m6 .m6vbar input[type=number]{width:62px}
#m6 #m6vacio{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#8b939c;font-size:14px;text-align:center;padding:30px}
#m6 #m6vinfo{position:absolute;left:8px;bottom:8px;right:8px;z-index:2;background:#000b;border-radius:6px;padding:5px 9px;font-size:12px;color:#dfe3e7;pointer-events:none}
#m6 #m6sec{position:absolute;right:8px;bottom:44px;width:min(520px,70%);height:210px;z-index:3;background:#0f1114f2;border:1px solid #fff3;border-radius:8px;display:none}
#m6 #m6secX{position:absolute;right:12px;bottom:228px;z-index:4;display:none}
#m6 .m6pan{width:430px;max-width:48vw;border-left:1px solid #262a30;background:#16191d;overflow:auto;padding:12px 14px 40px}
#m6 h3{font:600 14px 'Barlow Condensed',sans-serif;text-transform:uppercase;letter-spacing:1px;color:#8b939c;margin:14px 0 6px}
#m6 .b{padding:6px 10px;border:1px solid #2f353c;background:#1f242a;color:#e9ecef;border-radius:6px;cursor:pointer;font-weight:500;font-size:12.5px}
#m6 .b:hover{border-color:#4a525c}#m6 .b.pri{background:#ffd200;color:#111;border-color:#ffd200;font-weight:700}#m6 .b:disabled{opacity:.4;cursor:not-allowed}
#m6 .fila{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
#m6 .campo{display:grid;grid-template-columns:1fr 150px;gap:6px;align-items:center;margin:5px 0}
#m6 input,#m6 select{background:#0f1114;border:1px solid #2c3138;color:#e9ecef;border-radius:5px;padding:5px 6px;font:inherit;font-size:12.5px}
#m6 input[type=checkbox]{width:auto}
#m6 .mut{color:#8b939c;font-size:12px}#m6 .ok{color:#2ecc71}#m6 .err{color:#ff6b6b}#m6 .warn{color:#e0a800}
#m6 .tarj{border:1px solid #2c3138;border-radius:8px;padding:10px 12px;margin:8px 0;background:#1a1e23}
#m6 .tarj b{color:#fff}#m6 .tarj label.b{display:inline-block;margin-top:6px}
#m6 .prog{height:8px;background:#262a30;border-radius:4px;overflow:hidden;margin:6px 0}#m6 .prog i{display:block;height:100%;background:#ffd200;width:0}
#m6 .prog.ind i{width:30%;animation:m6ind 1.1s infinite linear}@keyframes m6ind{from{margin-left:-30%}to{margin-left:100%}}
#m6 table{width:100%;border-collapse:collapse;font-size:12px}#m6 td,#m6 th{border-bottom:1px solid #262a30;padding:4px 3px;vertical-align:top;text-align:left}
#m6 .chip{display:inline-block;padding:0 6px;border-radius:9px;font-size:11px;font-weight:700;color:#111;white-space:nowrap}
#m6 details{margin:4px 0}#m6 summary{cursor:pointer;padding:3px 0}#m6 .sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
#m6 .obj{display:flex;justify-content:space-between;gap:6px;padding:2px 5px;border-radius:4px;cursor:pointer;font-size:12px}#m6 .obj:hover{background:#ffffff10}#m6 .obj.sel{background:#ffd20033}
#m6 .obj span:last-child{color:#8b939c;white-space:nowrap}
#m6 .lista{max-height:260px;overflow:auto;border:1px solid #262a30;border-radius:6px;padding:3px;margin:4px 0}
#m6 .aviso{background:#2a2410;border-left:3px solid #e0a800;padding:6px 8px;border-radius:4px;margin:6px 0;font-size:12px}
#m6 .bloq{background:#2a1414;border-left:3px solid #ff6b6b;padding:6px 8px;border-radius:4px;margin:6px 0;font-size:12px}
#m6 .bien{background:#142a1a;border-left:3px solid #2ecc71;padding:6px 8px;border-radius:4px;margin:6px 0;font-size:12px}
#m6 #m6msg{min-height:18px;font-size:12px;margin-left:auto}
#m6:not(.m6-avanzado) .m6adv{display:none!important}
#m6 .hist{font-size:12px;max-height:150px;overflow:auto}#m6 .hist div{padding:2px 4px}#m6 .hist .fut{opacity:.45;text-decoration:line-through}
@media(max-width:900px){#m6 .m6body{flex-direction:column}#m6 .m6pan{width:auto;max-width:none;height:50%;border-left:0;border-top:1px solid #262a30}}
`;
  const HTML = `
<div class="m6top"><h2>Pistas <span>existentes</span></h2>
  <div class="m6pasos" id="m6pasos">${PASOS.map(([k, t]) => `<button type="button" data-paso="${k}">${t}</button>`).join('')}</div>
  <label class="mut" title="Modo avanzado: muestra los controles técnicos (valores de surfaces.ini, transiciones, opciones de exportación, motivos de la clasificación)"><input type="checkbox" id="m6adv"> Avanzado</label>
  <button type="button" class="b" id="m6undo" title="Deshacer (Ctrl+Z)" disabled>↶</button><button type="button" class="b" id="m6redo" title="Rehacer (Ctrl+Y)" disabled>↷</button>
  <button type="button" class="b" id="m6guardar" title="Guardar el proyecto editable (.rallyproject) para seguir otro día o compartirlo" disabled>💾 .rallyproject</button>
  <button type="button" class="b" id="m6cerrar" title="Volver al generador">✕ Cerrar</button>
  <div id="m6msg" class="mut"></div></div>
<div class="m6body">
  <div class="m6vis"><div id="m6view"></div>
    <div id="m6vacio">El visor 3D se activa cuando importás una pista.</div>
    <div class="m6vbar" id="m6vbar" style="display:none">
      <label title="Cómo se pintan las mallas">Color <select id="m6vcolor"><option value="categoria">Categoría</option><option value="material">Material</option><option value="estado">Cambios</option></select></label>
      <button type="button" id="m6vwire" title="Ver la geometría en alambre">Alambre</button>
      <label title="Destacar una categoría y atenuar el resto">Resaltar <select id="m6vres"><option value="">—</option>${CATS.map(c => `<option value="${c}">${CAT_NOMBRE[c]}</option>`).join('')}</select></label>
      <label title="Mostrar las mallas que AC no dibuja (solo física o colisión)"><input type="checkbox" id="m6vinv"> Invisibles</label>
      <button type="button" id="m6vocultar" title="Ocultar en el visor los objetos elegidos (no cambia la pista)">Ocultar elegidos</button>
      <button type="button" id="m6vaislar" title="Ver solo los objetos elegidos">Aislar</button>
      <button type="button" id="m6vtodo" title="Volver a mostrar todo">Mostrar todo</button>
      <button type="button" id="m6vencuadrar" title="Encuadrar la selección (o toda la pista)">Encuadrar</button>
      <label title="Sección transversal del camino a esa distancia del eje (m)">Sección a <input type="number" id="m6vs" min="0" step="1" value="0"> m <button type="button" id="m6vsec" style="padding:1px 6px">Ver</button></label>
    </div>
    <canvas id="m6sec" width="520" height="210"></canvas><button type="button" class="b" id="m6secX">✕ sección</button>
    <div id="m6vinfo" style="display:none"></div>
  </div>
  <div class="m6pan" id="m6pan"></div>
</div>`;

  function montar() {
    if ($('m6')) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const d = document.createElement('div'); d.id = 'm6'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Pistas existentes'); d.innerHTML = HTML; document.body.appendChild(d);
    $('m6pasos').addEventListener('click', e => { const b = e.target.closest('button[data-paso]'); if (b && !b.disabled) irA(b.dataset.paso); });
    $('m6adv').addEventListener('change', () => { S.avanzado = $('m6adv').checked; $('m6').classList.toggle('m6-avanzado', S.avanzado); pintarPanel(); });
    $('m6cerrar').addEventListener('click', cerrar);
    $('m6undo').addEventListener('click', deshacer); $('m6redo').addEventListener('click', rehacer);
    $('m6guardar').addEventListener('click', () => guardarRally(false));
    $('m6vcolor').addEventListener('change', () => { V.color = $('m6vcolor').value; colorear(); });
    $('m6vwire').addEventListener('click', () => { V.wire = !V.wire; $('m6vwire').classList.toggle('on', V.wire); colorear(); });
    $('m6vres').addEventListener('change', () => { V.resaltar = $('m6vres').value; colorear(); });
    $('m6vinv').addEventListener('change', () => { V.invisibles = $('m6vinv').checked; visibilidad(); });
    $('m6vocultar').addEventListener('click', () => { for (const id of S.sel) V.ocultos.add(id); visibilidad(); });
    $('m6vaislar').addEventListener('click', () => { if (!S.sel.size) return msg('Elegí objetos primero (clic en el visor o en la lista).', 'warn'); V.ocultos = new Set(S.pr.objetos.map(o => o.id).filter(id => !S.sel.has(id))); visibilidad(); });
    $('m6vtodo').addEventListener('click', () => { V.ocultos.clear(); visibilidad(); });
    $('m6vencuadrar').addEventListener('click', () => encuadrar(S.sel.size ? [...S.sel] : null));
    $('m6vsec').addEventListener('click', () => seccion(+$('m6vs').value));
    $('m6secX').addEventListener('click', () => { $('m6sec').style.display = 'none'; $('m6secX').style.display = 'none'; });
    document.addEventListener('keydown', e => {
      if (!S.abierto || !S.pr || /INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || '')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); deshacer(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); rehacer(); }
      else if (e.key === 'Escape' && S.sel.size) { S.sel.clear(); trasSeleccion(); }
    });
  }

  function msg(t, cls) { const m = $('m6msg'); if (!m) return; m.className = cls || 'mut'; m.textContent = t || ''; }
  function abrir(entrada) {
    montar(); S.abierto = true; $('m6').classList.add('on');
    if (!S.pr && typeof document.body.classList !== 'undefined') { S.avanzado = !document.body.classList.contains('simple'); $('m6adv').checked = S.avanzado; $('m6').classList.toggle('m6-avanzado', S.avanzado); }
    if (entrada) S.entrada = entrada;
    irA(S.pr && !entrada ? (S.paso === 'importar' ? 'revisar' : S.paso) : 'importar');
    if (S.pr && !V.renderer) { iniciarVisor(); construirMallas(); } else if (V.renderer) pedirRender();
  }
  function cerrar() { S.abierto = false; if (S.ctrl) S.ctrl.abort(); $('m6').classList.remove('on'); liberarVisor(); }

  // ---------- navegación por pasos ----------
  const requiereProyecto = k => !['importar', 'analizar'].includes(k);
  function irA(k) { S.paso = k; if (k !== 'editar' && S.pv) descartarPrevia(); pintarPasos(); pintarPanel(); }
  function pintarPasos() {
    for (const b of document.querySelectorAll('#m6pasos button')) { b.classList.toggle('on', b.dataset.paso === S.paso); b.disabled = requiereProyecto(b.dataset.paso) && !S.pr; }
    const h = S.pr && S.pr.historial; $('m6undo').disabled = !(S.pr && P.puedeDeshacer(S.pr)); $('m6redo').disabled = !(S.pr && P.puedeRehacer(S.pr)); $('m6guardar').disabled = !S.pr;
    $('m6undo').title = h && P.puedeDeshacer(S.pr) ? 'Deshacer: ' + h.entradas[h.puntero - 1].descripcion : 'Deshacer (Ctrl+Z)';
    $('m6redo').title = h && P.puedeRehacer(S.pr) ? 'Rehacer: ' + h.entradas[h.puntero].descripcion : 'Rehacer (Ctrl+Y)';
  }
  function pintarPanel() {
    const p = $('m6pan'); if (!p) return;
    const f = { importar: panelImportar, analizar: panelAnalizar, revisar: panelRevisar, corregir: panelCorregir, editar: panelEditar, comparar: panelComparar, validar: panelValidar, exportar: panelExportar }[S.paso];
    // al repintar el mismo paso se conservan los valores que el usuario escribió y la posición de la lista
    const mismo = p.dataset.paso === S.paso, vals = {}, y = p.scrollTop;
    if (mismo) for (const e of p.querySelectorAll('input[id],select[id]')) if (e.type !== 'file') vals[e.id] = e.type === 'checkbox' ? e.checked : e.value;
    p.innerHTML = ''; p.dataset.paso = S.paso; f(p);
    if (mismo) { for (const [id, v] of Object.entries(vals)) { const e = $(id); if (e && e.closest('#m6pan') && e.dataset.fijo !== '1') { if (e.type === 'checkbox') e.checked = v; else if (e.tagName !== 'SELECT' || [...e.options].some(o => o.value === v)) e.value = v; } } p.scrollTop = y;
      for (const id of ['m6gtipo', 'm6key']) { const e = $(id); if (e) e.dispatchEvent(new Event('change')); } }
  }
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
  function on(id, ev, fn) { const e = $(id); if (e) e.addEventListener(ev, fn); }
  function seguro(fn) { return function () { try { return fn.apply(this, arguments); } catch (e) { console.warn('M6', e); msg(e.message || String(e), 'err'); const z = $('m6err'); if (z) z.innerHTML = `<div class="bloq">${esc(e.message || e)}</div>`; return null; } }; }

  // ---------- 1 · Importar ----------
  function panelImportar(p) {
    p.appendChild(el(`<h3>¿Qué tenés de la pista?</h3>
<div class="tarj"><b>Importar con proyecto original</b><div class="mut">Elegí la carpeta de la pista (la que tiene el .kn5, <code>data/surfaces.ini</code>, <code>models.ini</code>, texturas…) y, si la tenés, el proyecto del generador (<code>.pista.json</code>). Con el proyecto se recuperan el eje y los parámetros originales.</div>
  <label class="b pri" title="Elegí la carpeta completa de la pista">📁 Elegir carpeta<input type="file" id="m6inDir" webkitdirectory directory multiple hidden></label>
  <label class="b" title="Si tu navegador no deja elegir carpetas: elegí varios archivos (KN5, surfaces.ini, models.ini, .pista.json, texturas)">📄 Elegir varios archivos<input type="file" id="m6inVarios" multiple hidden></label></div>
<div class="tarj"><b>Importar solamente KN5</b><div class="mut">Si solo tenés el .kn5 (te lo pasaron o lo descargaste). No hace falta el proyecto: se analiza lo que trae el archivo y se reconstruye lo que se pueda, indicando la confianza de cada cosa.</div>
  <label class="b pri">📦 Elegir .kn5<input type="file" id="m6inKn5" accept=".kn5" hidden></label></div>
<div class="tarj"><b>Seguir un proyecto guardado (.rallyproject)</b><div class="mut">Si el .rallyproject no incluye el KN5 original, agregalo abajo (se reconoce por su contenido, no por el nombre).</div>
  <label class="b">📂 Elegir .rallyproject<input type="file" id="m6inRally" accept=".rallyproject,.zip" hidden></label>
  <label class="b" title="KN5 original y archivos de la pista que el proyecto no incluye">➕ Aportar KN5 / archivos<input type="file" id="m6inAporte" multiple hidden></label>
  <div class="mut" id="m6aporteInfo">${S.aporte && S.aporte.length ? S.aporte.length + ' archivo(s) aportados' : ''}</div></div>
<div class="mut">Los archivos se leen en tu navegador; no se suben a ningún lado. Los scripts Lua y la configuración CSP se analizan como texto y quedan desactivados.</div>
<div id="m6err"></div>`));
    on('m6inDir', 'change', e => elegirArchivos(e.target.files, 'carpeta'));
    on('m6inVarios', 'change', e => elegirArchivos(e.target.files, 'carpeta'));
    on('m6inKn5', 'change', e => elegirArchivos(e.target.files, 'kn5'));
    on('m6inAporte', 'change', async e => { S.aporte = await leerLista(e.target.files, null, null); $('m6aporteInfo').textContent = S.aporte.length + ' archivo(s) aportados'; if (S.rallyPend) abrirRally(S.rallyPend); });
    on('m6inRally', 'change', async e => { const f = e.target.files[0]; if (!f) return; const b = new Uint8Array(await f.arrayBuffer()); S.rallyPend = { nombre: f.name, bytes: b }; abrirRally(S.rallyPend); });
  }
  function rutaRelativa(f, entrada) {
    const r = String(f.webkitRelativePath || f.name).replace(/\\/g, '/');
    if (entrada === 'carpeta' && f.webkitRelativePath) { const i = r.indexOf('/'); return i > 0 ? r.slice(i + 1) : r; }
    return r;
  }
  async function leerLista(files, signal, onProg, entrada) {
    const lista = Array.from(files || []), out = []; let total = 0, hecho = 0;
    for (const f of lista) if (LEER_EXT.test(f.name)) total += f.size;
    for (const f of lista) {
      if (signal && signal.aborted) throw Object.assign(new Error('Importación cancelada.'), { codigo: 'CANCELADO' });
      const ruta = rutaRelativa(f, entrada);
      if (!LEER_EXT.test(f.name)) { out.push({ ruta, tam: f.size }); continue; }
      if (f.size > LIM.archivo) { out.push({ ruta, tam: f.size, omitido: `más de ${MB(LIM.archivo)}` }); continue; }
      if (hecho + f.size > LIM.total) { out.push({ ruta, tam: f.size, omitido: 'se superó el total de memoria permitido' }); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer()); hecho += f.size;
      const e = { ruta, bytes }; if (/\.(ini|json|lua|txt|csv)$/i.test(f.name) && bytes.length < 64 * 1048576) e.texto = new TextDecoder().decode(bytes);
      out.push(e); if (onProg) onProg(hecho, total, ruta);
    }
    return out;
  }
  async function elegirArchivos(files, entrada) {
    if (!files || !files.length) return;
    if (S.ctrl) S.ctrl.abort();
    descartarProyecto();
    S.entrada = entrada; S.analisis = { fase: 'leyendo', hecho: 0, total: 0, archivo: '' };
    irA('analizar');
    const ctrl = S.ctrl = new AbortController();
    try {
      const arch = await leerLista(files, ctrl.signal, (h, t, r) => { S.analisis = { fase: 'leyendo', hecho: h, total: t, archivo: r }; progreso(); }, entrada);
      await analizar(arch, ctrl);
    } catch (e) { finAnalisis(e, ctrl); }
  }
  async function analizar(arch, ctrl, kn5Principal) {
    const kn5s = arch.filter(a => /\.kn5$/i.test(a.ruta) && a.bytes);
    if (!kn5s.length) throw Object.assign(new Error(arch.some(a => /\.kn5$/i.test(a.ruta)) ? 'El .kn5 es demasiado grande para leerlo en el navegador.' : 'No se encontró ningún archivo .kn5. Elegí el .kn5 (y, si la tenés, la carpeta de la pista).'), { codigo: 'SIN_KN5' });
    // 1) verificación cancelable del KN5 principal (estructura, límites, índices)
    const carpetaPrev = L.analizarCarpeta(arch.map(a => ({ ruta: a.ruta, bytes: a.bytes ? a.bytes.length : a.tam, texto: a.texto })));
    const princ = kn5Principal || carpetaPrev.principal, kb = (arch.find(a => L.rutaSegura(a.ruta) === princ) || kn5s[0]).bytes;
    S.analisis = { fase: 'kn5', archivo: princ, bytes: kb.length }; progreso();
    await L.leerAsync(kb, { signal: ctrl.signal });
    if (ctrl.signal.aborted) throw Object.assign(new Error('Importación cancelada.'), { codigo: 'CANCELADO' });
    // 2) modo A con .pista.json real: eje en metros con la proyección del generador
    const prep = PJ ? PJ.prepararArchivos(arch, { keyLL: typeof keyLL === 'function' ? keyLL : undefined, makeProj: typeof Core !== 'undefined' && Core.makeProj ? Core.makeProj : undefined }) : { archivos: arch, notas: [] };
    S.analisis = { fase: 'clasificando', archivo: princ }; progreso();
    await new Promise(r => setTimeout(r, 30));
    if (ctrl.signal.aborted) throw Object.assign(new Error('Importación cancelada.'), { codigo: 'CANCELADO' });
    const t0 = performance.now();
    // por tandas: la página sigue respondiendo y «Cancelar» corta en la tanda siguiente (misma salida que la síncrona)
    const res = await I.importarAsync({ archivos: prep.archivos, opciones: { kn5Principal: princ, signal: ctrl.signal, onProgreso: x => { if (S.ctrl === ctrl) { S.analisis = { fase: 'clasificando', archivo: princ, paso: x }; progreso(); } } } });
    if (ctrl.signal.aborted && res.ok) throw Object.assign(new Error('Importación cancelada.'), { codigo: 'CANCELADO' });
    if (!res.ok) { const e = new Error(res.error.mensaje); e.codigo = res.error.codigo; e.informe = res.informe; throw e; }
    if (S.ctrl !== ctrl) return; // otra importación empezó después: esta se descarta
    S.archivos = arch; S.kn5 = kb; S.carpeta = arch.filter(a => !/\.kn5$/i.test(a.ruta) && (a.bytes || a.texto != null));
    S.notas = prep.notas; S.res = res; S.analisis = { fase: 'listo', ms: Math.round(performance.now() - t0) };
    cargarProyecto(res.proyecto, res.modelo);
    finAnalisis(null, ctrl);
  }
  // Al empezar a importar otra pista se suelta la anterior (proyecto, modelo, bytes y mallas del visor): si se cancela o
  // falla, no queda ningún proyecto presentado como válido ni referencias a medio armar.
  function descartarProyecto() {
    if (S.pv) descartarPrevia();
    S.pr = null; S.M = null; S.res = null; S.kn5 = null; S.archivos = null; S.carpeta = []; S.notas = []; S.sel.clear(); S.pv = null; S.validacion = null; S.verOriginal = false;
    V.ocultos.clear();
    liberarVisor();
  }
  function finAnalisis(e, ctrl) {
    if (ctrl && S.ctrl !== ctrl) return; // resultado de una importación ya reemplazada por otra
    S.ctrl = null;
    if (e) descartarProyecto();
    if (e) { S.analisis = { fase: 'error', error: e }; msg(e.codigo === 'CANCELADO' ? 'Importación cancelada.' : 'No se pudo importar.', e.codigo === 'CANCELADO' ? 'warn' : 'err'); }
    else msg(`Pista importada (modo ${S.pr.origen.modo}).`, 'ok');
    if (S.paso === 'analizar') pintarPanel(); pintarPasos();
  }
  function cargarProyecto(pr, M) {
    S.pr = pr; S.M = M; S.sel.clear(); S.pv = null; S.validacion = null; V.ocultos.clear(); S.verOriginal = false;
    iniciarVisor(); construirMallas();
  }

  // ---------- 2 · Analizar ----------
  function progreso() {
    const a = S.analisis || {}, z = $('m6prog'); if (!z) { if (S.paso === 'analizar') pintarPanel(); return; }
    const pct = a.fase === 'leyendo' && a.total ? Math.round(100 * a.hecho / a.total) : null;
    z.className = 'prog' + (pct == null ? ' ind' : ''); z.firstChild.style.width = pct == null ? '' : pct + '%';
    $('m6progT').textContent = a.fase === 'leyendo' ? `Leyendo archivos: ${MB(a.hecho || 0)} de ${MB(a.total || 0)} · ${a.archivo || ''}` : a.fase === 'kn5' ? `Verificando la estructura del KN5 «${a.archivo}» (${MB(a.bytes || 0)})…` : a.fase === 'clasificando' ? `Armando el inventario, reconstruyendo el eje y clasificando componentes…${a.paso && a.paso.total ? ` (${a.paso.fase}: ${a.paso.hecho} de ${a.paso.total})` : ''}` : '';
  }
  function panelAnalizar(p) {
    const a = S.analisis || {};
    if (a.fase && !['listo', 'error'].includes(a.fase)) {
      p.appendChild(el(`<h3>Analizando</h3><div class="prog" id="m6prog"><i></i></div><div class="mut" id="m6progT"></div><div class="fila"><button type="button" class="b" id="m6cancelar">Cancelar</button></div>`));
      on('m6cancelar', 'click', () => { if (S.ctrl) S.ctrl.abort(); });
      progreso(); return;
    }
    if (a.fase === 'error') {
      const e = a.error, comp = e.informe && e.informe.componentes ? e.informe.componentes : [];
      p.appendChild(el(`<h3>No se pudo importar</h3><div class="${e.codigo === 'CANCELADO' ? 'aviso' : 'bloq'}">${esc(e.message)}${e.codigo && e.codigo !== 'CANCELADO' ? ` <span class="mut">(código ${esc(e.codigo)})</span>` : ''}</div>${comp.map(c => `<div class="mut">${esc(c.componente)}: ${esc(c.detalle)}</div>`).join('')}<div class="fila"><button type="button" class="b" id="m6volver">Elegir otros archivos</button></div>`));
      on('m6volver', 'click', () => irA('importar')); return;
    }
    if (!S.pr) { p.appendChild(el('<div class="mut">Todavía no importaste nada.</div>')); return; }
    const pr = S.pr, o = pr.origen, c = o.carpeta || {}, inv = pr.inventario.conteos, rep = pr.recuperabilidad || {};
    const elegido = S.entrada === 'carpeta' ? 'con proyecto original' : S.entrada === 'kn5' ? 'solamente KN5' : S.entrada === 'rally' ? '.rallyproject' : '';
    const coincide = (S.entrada === 'carpeta' && o.modo === 'A') || (S.entrada === 'kn5' && o.modo === 'B') || S.entrada === 'rally';
    const k = (n, t) => n ? `<li>${n} ${t}</li>` : '';
    p.appendChild(el(`<h3>Resultado del análisis</h3>
<div class="${o.modo === 'A' ? 'bien' : 'aviso'}"><b>Modo ${o.modo === 'A' ? 'A — KN5 + proyecto original' : 'B — solamente KN5'}</b>. ${esc(o.motivoModo || '')}
${!coincide ? `<br>Elegiste «${esc(elegido)}», pero ${o.modo === 'B' ? 'no apareció el proyecto del generador (.pista.json): se trabaja con el KN5 y lo que haya en la carpeta' : 'apareció un proyecto del generador: se usa'}.` : ''}</div>
<div class="mut">KN5 principal: <b>${esc(o.kn5[0] && o.kn5[0].ruta)}</b> (${MB((o.kn5[0] && o.kn5[0].bytes) || 0)})${S.analisis && S.analisis.ms != null ? ` · analizado en ${fmt(S.analisis.ms / 1000, 2)} s` : ''}</div>
<ul class="mut" style="margin:6px 0 0 16px;padding:0">
<li>${inv.mallas} mallas · ${fmt(inv.triangulos, 0)} triángulos · ${inv.materiales} materiales · ${inv.texturas} texturas embebidas</li>
${c.adicionales && c.adicionales.length ? `<li>${c.adicionales.length} KN5 adicional(es): ${esc(c.adicionales.slice(0, 4).join(', '))} (se conservan, no se editan)</li>` : ''}
${k(c.surfaces && c.surfaces.length, 'surfaces.ini (agarre y física)')}${k(c.models && c.models.length, 'models.ini')}${k(c.extConfig && c.extConfig.length, 'ext_config.ini (CSP, desactivado)')}${k(c.lua && c.lua.length, 'script(s) Lua (desactivados, nunca se ejecutan)')}${k(c.texturas && c.texturas.length, 'textura(s) sueltas en la carpeta')}${k(c.ai && c.ai.length, 'archivo(s) de IA')}${k(c.recorridos && c.recorridos.length, 'recorrido(s) GPX/KML')}${k(c.proyecto && c.proyecto.length, 'archivo(s) de proyecto')}
${c.rechazados && c.rechazados.length ? `<li class="warn">${c.rechazados.length} ruta(s) rechazadas por inseguras</li>` : ''}
</ul>
${S.notas && S.notas.length ? S.notas.map(n => `<div class="mut">• ${esc(n)}</div>`).join('') : ''}
${(S.archivos || []).filter(x => x.omitido).map(x => `<div class="aviso">${esc(x.ruta)}: no se leyó (${esc(x.omitido)})</div>`).join('')}
${(c.kn5 && c.kn5.length > 1) ? `<div class="campo m6adv"><span>KN5 a editar</span><select id="m6kprinc">${c.kn5.map(x => `<option ${x.ruta === o.kn5[0].ruta ? 'selected' : ''}>${esc(x.ruta)}</option>`).join('')}</select></div><div class="fila m6adv"><button type="button" class="b" id="m6reanalizar">Volver a analizar con ese KN5</button></div>` : ''}
<div class="mut" style="margin-top:6px">Resumen de recuperabilidad: ${Object.entries(rep.resumen || {}).map(([n, v]) => `<span class="chip" style="background:${(NIVEL[n] || ['', '#888'])[1]}">${esc(v)} ${esc(String((NIVEL[n] || [n])[0]).toLowerCase())}</span>`).join(' ')}</div>
<div class="fila"><button type="button" class="b pri" id="m6aRevisar">Revisar componentes →</button></div>`));
    on('m6aRevisar', 'click', () => irA('revisar'));
    on('m6reanalizar', 'click', async () => { const ctrl = S.ctrl = new AbortController(); const princ = $('m6kprinc').value; S.analisis = { fase: 'kn5', archivo: princ }; pintarPanel(); try { await analizar(S.archivos, ctrl, princ); } catch (e) { finAnalisis(e, ctrl); } });
  }

  // ---------- 3 · Revisar componentes ----------
  function porCategoria() { const m = new Map(CATS.map(c => [c, []])); for (const o of S.pr.objetos) { if (!m.has(o.categoria)) m.set(o.categoria, []); m.get(o.categoria).push(o); } return m; }
  const filaObj = o => `<div class="obj${S.sel.has(o.id) ? ' sel' : ''}" data-id="${esc(o.id)}" title="${esc(o.id)}"><span>${esc(o.overrides.nombre || o.nombre)}${o.clasificadoPor === 'manual' ? ' ✎' : ''}</span><span>${Math.round((o.confianza || 0) * 100)} %${o.sector ? ' · ' + esc(o.sector) : ''}</span></div>`;
  function listaClick(cont) { cont.addEventListener('click', e => { const d = e.target.closest('.obj'); if (!d) return; elegir([d.dataset.id], e.ctrlKey || e.metaKey || e.shiftKey); }); }
  function panelRevisar(p) {
    const pc = porCategoria(), rep = S.pr.recuperabilidad || { componentes: [] };
    p.appendChild(el(`<h3>Componentes detectados</h3><div class="mut">Clic en un objeto para elegirlo en el visor (Ctrl o Shift: sumar a la selección). Lo «sin identificar» no se modifica solo: corregilo en el paso 4.</div><div id="m6cats"></div>
<h3>Informe de recuperabilidad</h3><div class="mut">Qué salió del archivo tal cual, qué se reconstruyó o infirió (con su confianza) y qué falta.</div>
<table><tr><th>Componente</th><th>Estado</th><th>Conf.</th></tr>${rep.componentes.map(c => `<tr><td><b>${esc(c.componente)}</b><div class="mut">${esc(c.detalle || '')}${c.falta ? `<br><span class="warn">Falta: ${esc(c.falta)}</span>` : ''}</div></td><td><span class="chip" style="background:${(NIVEL[c.nivel] || ['', '#888'])[1]}">${esc((NIVEL[c.nivel] || [c.nivel])[0])}</span></td><td>${Math.round(c.confianza * 100)} %</td></tr>`).join('')}</table>
${(rep.avisos || []).length ? `<details class="m6adv"><summary>Avisos del análisis (${rep.avisos.length})</summary>${rep.avisos.slice(0, 80).map(a => `<div class="mut">• ${esc(a)}</div>`).join('')}</details>` : ''}
<div class="fila"><button type="button" class="b pri" id="m6aCorregir">Corregir identificaciones →</button></div>`));
    const cats = $('m6cats');
    for (const [c, obs] of pc) {
      if (!obs.length) continue;
      const conf = obs.reduce((a, o) => a + (o.confianza || 0), 0) / obs.length;
      const d = el(`<details ${c === 'desconocido' ? 'open' : ''}><summary><span class="sw" style="background:#${(CAT_COLOR[c] || 0x888888).toString(16).padStart(6, '0')}"></span><b>${esc(CAT_NOMBRE[c] || c)}</b> · ${obs.length} · confianza media ${Math.round(conf * 100)} % <button type="button" class="b" data-cat="${esc(c)}" data-acc="elegir" style="padding:1px 6px">Elegir</button> <button type="button" class="b" data-cat="${esc(c)}" data-acc="resaltar" style="padding:1px 6px">Resaltar</button></summary><div class="lista">${obs.slice(0, 400).map(filaObj).join('')}${obs.length > 400 ? `<div class="mut">y ${obs.length - 400} más (elegilos con «Elegir»)</div>` : ''}</div></details>`);
      cats.appendChild(d);
    }
    cats.addEventListener('click', e => {
      const b = e.target.closest('button[data-acc]'); if (!b) return; e.preventDefault();
      if (b.dataset.acc === 'elegir') elegir(S.pr.objetos.filter(o => o.categoria === b.dataset.cat).map(o => o.id), e.ctrlKey || e.shiftKey);
      else { V.resaltar = V.resaltar === b.dataset.cat ? '' : b.dataset.cat; $('m6vres').value = V.resaltar; colorear(); }
    });
    listaClick(cats);
    on('m6aCorregir', 'click', () => irA('corregir'));
  }

  // ---------- 4 · Corregir identificaciones ----------
  function panelCorregir(p) {
    const dudosos = S.pr.objetos.filter(o => o.categoria === 'desconocido' || (o.clasificadoPor !== 'manual' && (o.confianza || 0) < 0.5));
    const sel = [...S.sel].map(id => P.objeto(S.pr, id)).filter(Boolean);
    p.appendChild(el(`<h3>Selección (${sel.length})</h3>
${sel.length ? `<div class="lista" id="m6selL">${sel.slice(0, 200).map(o => `${filaObj(o)}<div class="mut" style="padding:0 6px 4px">${esc(CAT_NOMBRE[o.categoria] || o.categoria)} · ${o.clasificadoPor === 'manual' ? 'corregido a mano' : 'automático'}${o.alternativa ? ` · alternativa: ${esc(CAT_NOMBRE[o.alternativa] || o.alternativa)}` : ''}<span class="m6adv"><br>${esc((o.motivos || []).join(' · '))}</span></div>`).join('')}</div>` : '<div class="mut">Elegí objetos en el visor (clic) o en las listas.</div>'}
<div class="campo"><span>Es en realidad…</span><select id="m6cat">${CATS.map(c => `<option value="${c}">${CAT_NOMBRE[c]}</option>`).join('')}</select></div>
<div class="fila"><button type="button" class="b pri" id="m6catAplicar" ${sel.length ? '' : 'disabled'}>Asignar a la selección</button></div>
<div class="mut">La corrección queda marcada como manual: una nueva clasificación automática no la pisa. Se puede deshacer.</div>
<h3>Para revisar (${dudosos.length})</h3><div class="mut">Sin identificar o con confianza menor al 50 %.</div>
<div class="lista" id="m6dud">${dudosos.slice(0, 400).map(filaObj).join('') || '<div class="mut">Nada pendiente.</div>'}</div>
<div class="fila"><button type="button" class="b" id="m6dudElegir" ${dudosos.length ? '' : 'disabled'}>Elegir todos los dudosos</button><button type="button" class="b pri" id="m6aEditar">Editar →</button></div>
<div id="m6err"></div>`));
    listaClick($('m6dud')); if ($('m6selL')) listaClick($('m6selL'));
    on('m6catAplicar', 'click', seguro(() => { const e = ED.cambiarCategoria(S.pr, [...S.sel], $('m6cat').value); trasCambio(`Categoría ${CAT_NOMBRE[$('m6cat').value]} en ${S.sel.size} objeto(s)`, e); }));
    on('m6dudElegir', 'click', () => elegir(dudosos.map(o => o.id)));
    on('m6aEditar', 'click', () => irA('editar'));
  }

  // ---------- 5 · Editar ----------
  const opGeo = () => {
    const t = $('m6gtipo').value, o = { d0: +$('m6d0').value, d1: +$('m6d1').value, transicion: S.avanzado ? +$('m6tr').value : 10, lado: t === 'peralte' ? 'ambos' : $('m6lado').value };
    if (t === 'elevar' || t === 'bajar') Object.assign(o, { tipo: 'elevar', dy: (t === 'bajar' ? -1 : 1) * Math.abs(+$('m6dy').value) });
    else if (t === 'cuneta') Object.assign(o, { tipo: 'profundizarCuneta', profundidad: +$('m6prof').value, forma: $('m6forma').value });
    else Object.assign(o, { tipo: 'peralte', grados: +$('m6grados').value });
    return o;
  };
  function panelEditar(p) {
    const pr = S.pr, eje = pr.eje, lon = eje ? EJE.crear(eje.puntos).longitud : 0, sel = [...S.sel];
    const mats = pr.materiales.map(m => m.nombre).concat(pr.materialesNuevos.map(m => m.nombre));
    const texs = pr.texturas.filter(t => t.estado !== 'faltante').map(t => t.nombre).concat(pr.recursos.filter(r => r.tipo === 'textura').map(r => r.nombre));
    const keys = pr.superficies.lista.map(s => s.key);
    const r = V.rango || { d0: 0, d1: Math.min(lon, 50) };
    p.appendChild(el(`<h3>Qué editar</h3>
<div class="mut">${sel.length} objeto(s) elegidos. ${eje ? `Eje: ${fmt(lon, 0)} m (${pr.eje.fuente === 'proyecto' ? 'del proyecto' : 'reconstruido, confianza ' + Math.round((pr.eje.confianza || 0) * 100) + ' %'}).` : '<span class="warn">Sin eje: las operaciones por zona no están disponibles (marcá la calzada en el paso 4).</span>'}</div>
${eje ? `<div class="campo"><span>Sector</span><select id="m6sector"><option value="">— elegir —</option>${pr.sectores.map(s => `<option value="${esc(s.id)}">${esc(s.id)}: ${fmt(s.d0, 0)}–${fmt(s.d1, 0)} m</option>`).join('')}</select></div>
<div class="campo"><span>Desde / hasta (m sobre el eje)</span><span style="display:flex;gap:4px"><input type="number" id="m6d0" min="0" max="${Math.ceil(lon)}" step="1" value="${Math.round(r.d0)}"><input type="number" id="m6d1" min="0" max="${Math.ceil(lon)}" step="1" value="${Math.round(r.d1)}"></span></div>
<div class="fila"><button type="button" class="b" id="m6rangoSel">Elegir los objetos de ese tramo</button></div>` : ''}
<div id="m6err"></div>
${eje ? `<h3>Forma del camino (zona)</h3>
<div class="campo"><span>Operación</span><select id="m6gtipo"><option value="elevar">Elevar la zona</option><option value="bajar">Bajar la zona</option><option value="cuneta">Profundizar cuneta</option><option value="peralte">Peralte</option></select></div>
<div class="campo" data-g="elevar bajar"><span>Cuánto (m)</span><input type="number" id="m6dy" step="0.05" min="0" max="50" value="0.5"></div>
<div class="campo" data-g="cuneta"><span>Profundidad extra (m)</span><input type="number" id="m6prof" step="0.05" min="-10" max="10" value="0.3"></div>
<div class="campo m6adv" data-g="cuneta"><span>Perfil</span><select id="m6forma"><option value="U">U (fondo redondeado)</option><option value="V">V</option></select></div>
<div class="campo" data-g="peralte"><span>Peralte (°, + = izquierda más alta)</span><input type="number" id="m6grados" step="0.5" min="-20" max="20" value="3"></div>
<div class="campo" data-g="cuneta elevar bajar"><span>Lado</span><select id="m6lado"><option value="ambos">Ambos</option><option value="izquierda">Izquierda</option><option value="derecha">Derecha</option></select></div>
<div class="campo m6adv"><span>Transición (m)</span><input type="number" id="m6tr" min="0" max="200" step="1" value="10"></div>
<label class="fila m6adv"><input type="checkbox" id="m6soloSel"> Solo los objetos elegidos (si no, todo el suelo del tramo)</label>
<div class="fila"><button type="button" class="b" id="m6gPrev">Previsualizar</button><button type="button" class="b pri" id="m6gAplicar">Aplicar</button><button type="button" class="b" id="m6gDesc" ${S.pv ? '' : 'disabled'}>Descartar vista previa</button></div>
<div id="m6pvInfo"></div>` : ''}
<h3>Apariencia (no cambia el agarre)</h3>
<div class="campo"><span>Material</span><select id="m6mat">${mats.map(m => `<option>${esc(m)}</option>`).join('')}</select></div>
<div class="fila"><button type="button" class="b" id="m6matAplicar" ${sel.length ? '' : 'disabled'}>Aplicar material a la selección</button></div>
<div class="campo"><span>Textura</span><select id="m6tex">${texs.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
<div class="campo m6adv"><span>Mapa del material</span><select id="m6mapa">${MAPAS.map(m => `<option>${m}</option>`).join('')}</select></div>
<div class="fila"><button type="button" class="b" id="m6texAplicar" ${sel.length && texs.length ? '' : 'disabled'}>Aplicar textura a la selección</button><label class="b" title="DDS (recomendado), PNG o JPG">➕ Agregar textura<input type="file" id="m6texNueva" accept=".dds,.png,.jpg,.jpeg" hidden></label></div>
<h3>Superficie física (no cambia lo que se ve)</h3>
${keys.length ? `<div class="campo"><span>Superficie (KEY)</span><select id="m6key">${keys.map(k => `<option>${esc(k)}</option>`).join('')}</select></div>
<div class="fila"><button type="button" class="b" id="m6keyAplicar" ${sel.length ? '' : 'disabled'}>Asignar a las mallas físicas elegidas</button></div>
<div class="m6adv"><div class="mut">Valores de la KEY (surfaces.ini). Los que no cambies se copian de la original: no se inventan valores.</div>
<div class="campo"><span>FRICTION</span><input type="number" id="m6fr" step="0.01" min="0" max="2"></div>
<div class="campo"><span>DAMPING</span><input type="number" id="m6dm" step="0.01" min="0" max="2"></div>
<label class="fila"><input type="checkbox" id="m6frSel" checked> Solo para las mallas elegidas (si la KEY la usan otras, se crea una KEY nueva)</label>
<div class="fila"><button type="button" class="b" id="m6frPrev">Revisar el cambio</button><button type="button" class="b" id="m6frAplicar">Cambiar valores</button></div><div id="m6frInfo"></div></div>`
      : '<div class="aviso">No hay surfaces.ini: el agarre no está en el KN5. Importá la carpeta de la pista (data/surfaces.ini) para poder asignar o editar superficies.</div>'}
<h3>Historial</h3><div class="hist" id="m6hist"></div>
<div class="fila"><button type="button" class="b pri" id="m6aComparar">Comparar →</button></div>`));
    pintarHist();
    if (eje) {
      const sync = () => { const t = $('m6gtipo').value; for (const d of p.querySelectorAll('[data-g]')) d.style.display = d.dataset.g.split(' ').includes(t) ? '' : 'none'; };
      on('m6gtipo', 'change', sync); sync();
      const rango = () => { V.rango = { d0: +$('m6d0').value, d1: +$('m6d1').value }; dibujarRango(); };
      on('m6d0', 'change', rango); on('m6d1', 'change', rango);
      on('m6sector', 'change', () => { const s = pr.sectores.find(x => x.id === $('m6sector').value); if (!s) return; $('m6d0').value = Math.round(s.d0); $('m6d1').value = Math.round(s.d1); rango(); elegir(pr.objetos.filter(o => o.sector === s.id && o.categoria !== 'colision').map(o => o.id)); });
      on('m6rangoSel', 'click', () => { rango(); const { d0, d1 } = V.rango; elegir(pr.objetos.filter(o => o.tramo && o.tramo.s1 >= Math.min(d0, d1) && o.tramo.s0 <= Math.max(d0, d1) && o.categoria !== 'colision' && o.categoria !== 'terreno_lejano').map(o => o.id)); });
      on('m6gPrev', 'click', seguro(() => previa()));
      on('m6gAplicar', 'click', seguro(() => { const op = opGeo(), opts = $('m6soloSel').checked ? { ids: [...S.sel] } : {}; descartarPrevia(); const r = ED.aplicarGeometria(S.pr, S.M, op, opts); if (!r.entrada) { $('m6pvInfo').innerHTML = `<div class="aviso">${esc(r.avisos.join(' · ') || 'No cambió nada.')}</div>`; return; } trasCambio(desc(r), r.entrada, r.avisos); }));
      on('m6gDesc', 'click', () => { descartarPrevia(); $('m6pvInfo').innerHTML = ''; });
      rango();
    }
    on('m6matAplicar', 'click', seguro(() => { const r = ED.cambiarMaterial(S.pr, [...S.sel], $('m6mat').value); trasCambio(desc(r), r.entrada, r.avisos.concat(excl(r.excluidos))); }));
    on('m6texAplicar', 'click', seguro(() => { const r = ED.cambiarTextura(S.pr, [...S.sel], S.avanzado ? $('m6mapa').value : 'txDiffuse', $('m6tex').value); trasCambio(desc(r), r.entrada, r.avisos.concat(excl(r.excluidos))); }));
    on('m6texNueva', 'change', seguro(async e => { const f = e.target.files[0]; if (!f) return; try { const r = ED.agregarTextura(S.pr, f.name, new Uint8Array(await f.arrayBuffer())); trasCambio(`Textura «${f.name}» agregada (${r.info.formato || r.info.tipo})`, r.entrada, r.avisos); } catch (er) { msg(er.message, 'err'); $('m6err').innerHTML = `<div class="bloq">${esc(er.message)}</div>`; } }));
    if (keys.length) {
      on('m6keyAplicar', 'click', seguro(() => { const pv = ED.previsualizarSuperficie(S.pr, [...S.sel], $('m6key').value); if (!pv.cambios.length) { $('m6err').innerHTML = `<div class="aviso">${esc(pv.avisos.concat(excl(pv.excluidos)).join(' · ') || 'Las mallas elegidas ya tienen esa superficie.')}</div>`; return; } const r = ED.cambiarSuperficie(S.pr, [...S.sel], $('m6key').value); trasCambio(desc(r), r.entrada, r.avisos.concat(r.cambios.slice(0, 6).map(c => `${c.de} → ${c.a}`))); }));
      const llenar = () => { const s = pr.superficies.lista.find(x => x.key === $('m6key').value); if (!s) return; $('m6fr').value = s.claves.FRICTION != null ? s.claves.FRICTION : ''; $('m6dm').value = s.claves.DAMPING != null ? s.claves.DAMPING : ''; };
      on('m6key', 'change', llenar); llenar();
      const cambiosFr = () => { const s = pr.superficies.lista.find(x => x.key === $('m6key').value), c = {}; if ($('m6fr').value !== '' && String(s.claves.FRICTION) !== $('m6fr').value) c.FRICTION = $('m6fr').value; if ($('m6dm').value !== '' && String(s.claves.DAMPING) !== $('m6dm').value) c.DAMPING = $('m6dm').value; return c; };
      on('m6frPrev', 'click', seguro(() => { const c = cambiosFr(); if (!Object.keys(c).length) { $('m6frInfo').innerHTML = '<div class="mut">No cambiaste ningún valor.</div>'; return; } const pv = ED.previsualizarEditarSuperficie(S.pr, $('m6key').value, c, $('m6frSel').checked ? [...S.sel] : null); $('m6frInfo').innerHTML = `<div class="${pv.duplicar ? 'aviso' : 'mut'}">${pv.usan.length} malla(s) usan ${esc(pv.key)}. ${esc(pv.avisos.join(' '))}</div>`; }));
      on('m6frAplicar', 'click', seguro(() => { const c = cambiosFr(); if (!Object.keys(c).length) { $('m6frInfo').innerHTML = '<div class="mut">No cambiaste ningún valor.</div>'; return; } const r = ED.editarSuperficie(S.pr, $('m6key').value, c, $('m6frSel').checked ? { ids: [...S.sel] } : {}); trasCambio(r.keyNueva ? `Superficie nueva ${r.keyNueva} (copia de ${r.key})` : `Valores de ${r.key}`, (r.entradas || [r.entrada])[0], r.avisos); }));
    }
    on('m6aComparar', 'click', () => irA('comparar'));
  }
  const desc = r => (r.entrada && r.entrada.descripcion) || 'Sin cambios (nada aplicable en la selección)';
  const excl = ex => (ex || []).length ? [`${ex.length} objeto(s) no se tocaron: ${[...new Set(ex.map(x => x.motivo))].join('; ')}`] : [];
  function previa() {
    const op = opGeo(), opts = $('m6soloSel').checked ? { ids: [...S.sel] } : {};
    descartarPrevia();
    const pv = ED.previsualizarGeometria(S.pr, S.M, op, opts); S.pv = pv;
    for (const a of pv.afectados) {
      const ob = P.objeto(S.pr, a.id), m = V.porId.get(a.id); if (!m) continue;
      const g = ED.geometriaEditada(S.pr, S.M, ob, [a.rigido ? Object.assign({}, pv.op, { rigido: true }) : pv.op]);
      ponerGeo(m, geoMundo(ob, g)); m.userData.sig = null; m.userData.previa = true;
    }
    colorear(); pedirRender();
    $('m6pvInfo').innerHTML = `<div class="${pv.afectados.length ? 'bien' : 'aviso'}">Vista previa (celeste): ${pv.afectados.length} objeto(s) cambian (máx. ${fmt(Math.max(0, ...pv.afectados.map(a => a.desplazamientoMax)), 3)} m). Sectores de la zona: ${esc(pv.sectoresZona.join(', ') || '—')}.</div>
${pv.avisos.map(a => `<div class="aviso">${esc(a)}</div>`).join('')}${pv.excluidos.length ? `<details><summary class="mut">${pv.excluidos.length} objeto(s) excluidos</summary>${pv.excluidos.slice(0, 60).map(x => `<div class="mut">${esc(x.id.split('/').pop())}: ${esc(x.motivo)}</div>`).join('')}</details>` : ''}`;
    const d = $('m6gDesc'); if (d) d.disabled = false;
  }
  function descartarPrevia() { if (!S.pv) return; S.pv = null; for (const m of V.porId.values()) if (m.userData.previa) { m.userData.previa = false; m.userData.sig = null; } refrescarGeometrias(); colorear(); }
  function trasCambio(texto, entrada, avisos) {
    S.validacion = null;
    refrescarGeometrias(); colorear(); pintarPasos();
    msg(texto + (avisos && avisos.length ? ' · ' + avisos[0] : ''), avisos && avisos.length ? 'warn' : 'ok');
    if (S.paso !== 'editar' && S.paso !== 'corregir') return;
    pintarPanel();
    if (avisos && avisos.length && $('m6err')) $('m6err').innerHTML = avisos.slice(0, 8).map(a => `<div class="aviso">${esc(a)}</div>`).join('');
  }
  function pintarHist() {
    const h = $('m6hist'); if (!h) return; const H = S.pr.historial;
    h.innerHTML = H.entradas.length ? H.entradas.map((e, i) => `<div class="${i >= H.puntero ? 'fut' : ''}">${i + 1}. ${esc(e.descripcion)}</div>`).join('') : '<div class="mut">Sin cambios todavía.</div>';
  }
  function deshacer() { if (!S.pr || !P.puedeDeshacer(S.pr)) return; descartarPrevia(); const e = P.deshacer(S.pr); trasCambio('Deshecho: ' + ((e && e.descripcion) || '')); }
  function rehacer() { if (!S.pr || !P.puedeRehacer(S.pr)) return; descartarPrevia(); const e = P.rehacer(S.pr); trasCambio('Rehecho: ' + ((e && e.descripcion) || '')); }

  // ---------- 6 · Comparar ----------
  function panelComparar(p) {
    const mod = S.pr.objetos.filter(o => P.estado(o) !== 'original'), nKey = S.pr.superficies.lista.filter(s => s.nuevo || s.editado);
    p.appendChild(el(`<h3>Antes y después</h3>
<div class="mut">${mod.length} objeto(s) con cambios de ${S.pr.objetos.length}. El resto se exporta idéntico (byte a byte).</div>
<div class="fila"><button type="button" class="b ${S.verOriginal ? 'pri' : ''}" id="m6verOrig">${S.verOriginal ? 'Viendo el ORIGINAL · ver editado' : 'Ver el original'}</button><button type="button" class="b" id="m6verCambios">Pintar los cambios</button><button type="button" class="b" id="m6elegirMod" ${mod.length ? '' : 'disabled'}>Elegir los modificados</button></div>
<table><tr><th>Objeto</th><th>Qué cambió</th></tr>${mod.slice(0, 300).map(o => `<tr style="cursor:pointer" data-id="${esc(o.id)}"><td>${esc(o.nombre)}<div class="mut">${esc(CAT_NOMBRE[o.categoria] || o.categoria)}${o.sector ? ' · ' + esc(o.sector) : ''}</div></td><td>${[o.overrides.geometria.length ? `forma (${o.overrides.geometria.length} op.)` : '', o.overrides.material ? `material ${esc(o.material)} → ${esc(o.overrides.material)}` : '', o.overrides.nombre ? `física ${esc(o.nombre)} → ${esc(o.overrides.nombre)}` : '', o.overrides.visible === false ? 'oculto' : ''].filter(Boolean).join('<br>')}</td></tr>`).join('')}</table>
${nKey.length ? `<h3>Superficies</h3>${nKey.map(s => `<div class="mut">${esc(s.key)}${s.nuevo ? ` (nueva, copia de ${esc(s.desde)})` : ' (editada)'}: FRICTION ${esc(s.claves.FRICTION)} · DAMPING ${esc(s.claves.DAMPING)}</div>`).join('')}` : ''}
<div class="fila"><button type="button" class="b pri" id="m6aValidar">Validar →</button></div>`));
    on('m6verOrig', 'click', () => { S.verOriginal = !S.verOriginal; for (const m of V.porId.values()) m.userData.sig = null; refrescarGeometrias(); pintarPanel(); });
    on('m6verCambios', 'click', () => { V.color = 'estado'; $('m6vcolor').value = 'estado'; colorear(); });
    on('m6elegirMod', 'click', () => elegir(mod.map(o => o.id)));
    p.querySelector('table').addEventListener('click', e => { const t = e.target.closest('tr[data-id]'); if (t) elegir([t.dataset.id], e.ctrlKey || e.shiftKey); });
    on('m6aValidar', 'click', () => irA('validar'));
  }

  // ---------- 7 · Validar ----------
  const firma = () => S.pr ? `${S.pr.historial.puntero}:${S.pr.historial.entradas.length}:${S.pr.historial.siguiente}` : '';
  function opcionesExport() { return { nombre: ($('m6nombre') ? $('m6nombre').value : S.nombre || '').trim(), carpeta: S.carpeta, embeberTexturasExternas: !!($('m6embeber') && $('m6embeber').checked), incluirExtConfig: !!($('m6ext') && $('m6ext').checked), incluirScripts: !!($('m6lua') && $('m6lua').checked) }; }
  function panelValidar(p) {
    const c = S.pr.origen.carpeta || {}, base = (S.pr.origen.nombrePista || 'pista').replace(/[^A-Za-z0-9_-]/g, '_');
    if (!S.nombre) S.nombre = (base + '_m6').slice(0, 64);
    p.appendChild(el(`<h3>Pista nueva</h3>
<div class="campo"><span>Nombre (obligatorio, distinto del original)</span><input id="m6nombre" maxlength="64" value="${esc(S.nombre)}"></div>
<div class="mut" id="m6nombreInfo"></div>
<label class="fila m6adv"><input type="checkbox" id="m6embeber" ${S.opt && S.opt.embeber ? 'checked' : ''}> Meter las texturas externas dentro del KN5 (solo si podés redistribuirlas)</label>
${c.extConfig && c.extConfig.length ? `<label class="fila m6adv"><input type="checkbox" id="m6ext" ${S.opt && S.opt.ext ? 'checked' : ''}> Incluir ext_config.ini (CSP)</label>` : ''}
${c.lua && c.lua.length ? `<label class="fila m6adv"><input type="checkbox" id="m6lua" ${S.opt && S.opt.lua ? 'checked' : ''}> Incluir ${c.lua.length} script(s) Lua <span class="warn">(se copian como vinieron: revisalos antes)</span></label>` : ''}
<div class="fila"><button type="button" class="b pri" id="m6validar">Validar</button></div>
<div id="m6valInfo"></div><div id="m6err"></div>`));
    const chk = () => { S.nombre = $('m6nombre').value.trim(); try { X.nombreValido(S.nombre, S.pr); $('m6nombreInfo').innerHTML = `<span class="ok">Se exporta como ${esc(S.nombre)}/${esc(S.nombre)}.kn5</span>`; return true; } catch (e) { $('m6nombreInfo').innerHTML = `<span class="err">${esc(e.message)}</span>`; return false; } };
    on('m6nombre', 'input', () => { chk(); S.validacion = null; $('m6valInfo').innerHTML = ''; }); chk();
    for (const id of ['m6embeber', 'm6ext', 'm6lua']) on(id, 'change', () => { S.opt = { embeber: $('m6embeber') && $('m6embeber').checked, ext: $('m6ext') && $('m6ext').checked, lua: $('m6lua') && $('m6lua').checked }; S.validacion = null; $('m6valInfo').innerHTML = ''; });
    on('m6validar', 'click', seguro(() => { if (!chk()) return; validar(); pintarValidacion(); }));
    if (S.validacion && S.validacion.firma === firma()) pintarValidacion();
  }
  function validar() {
    const o = opcionesExport(), t0 = performance.now();
    const ex = X.exportar(S.pr, S.M, o);
    S.validacion = { firma: firma(), opciones: o, ex, ms: Math.round(performance.now() - t0) };
    return S.validacion;
  }
  function informeTexto(v) {
    const inf = v.ex.informe, ver = inf.verificacion;
    return [`Informe de validación M6 — ${inf.nombre}`, `Generador: ${(typeof BUILD !== 'undefined' && BUILD && BUILD.version) || 'sin versión'}`, `Fecha: ${new Date().toISOString()}`,
      `KN5 original: ${S.pr.origen.kn5[0].ruta} (sha256 ${S.pr.origen.kn5[0].sha256}) — no se modificó`, `Modo de importación: ${S.pr.origen.modo}`,
      `Resultado: ${ver.ok ? 'OK (validación ESTÁTICA)' : 'CON PROBLEMAS'}`, `Mallas: ${ver.mallas} · idénticas al original: ${ver.identicos} · modificadas: ${ver.modificados.length}`,
      ...ver.bloqueantes.map(b => 'BLOQUEANTE: ' + b), ...inf.avisos.map(a => 'Aviso: ' + a), ...ver.avisos.map(a => 'Aviso del lector: ' + a),
      'IMPORTANTE: esta validación es estática (lectura del KN5 exportado, referencias, materiales, superficies). NO se probó en Assetto Corsa.'].join('\n');
  }
  function pintarValidacion() {
    const z = $('m6valInfo'); if (!z || !S.validacion) return;
    const inf = S.validacion.ex.informe, ver = inf.verificacion, falt = inf.avisos.filter(a => /faltante|rota/.test(a));
    z.innerHTML = `<div class="${ver.ok ? 'bien' : 'bloq'}"><b>${ver.ok ? 'Validación estática OK' : 'La exportación tiene problemas'}</b> · ${ver.mallas} mallas · ${ver.identicos} idénticas al original · ${ver.modificados.length} modificadas · ${MB(inf.bytes)} · ${fmt(S.validacion.ms / 1000, 2)} s</div>
${ver.bloqueantes.map(b => `<div class="bloq">${esc(b)}</div>`).join('')}${falt.map(a => `<div class="bloq">Recurso faltante: ${esc(a)}</div>`).join('')}
${inf.avisos.filter(a => !falt.includes(a)).map(a => `<div class="aviso">${esc(a)}</div>`).join('')}
<div class="mut">Validación ESTÁTICA (se relee el KN5 exportado y se controlan texturas, materiales, superficies y objetos no tocados). No reemplaza probar la pista en Assetto Corsa.</div>
<div class="fila"><button type="button" class="b pri" id="m6aExportar">Exportar →</button></div>`;
    on('m6aExportar', 'click', () => irA('exportar'));
  }

  // ---------- 8 · Exportar ----------
  function panelExportar(p) {
    const v = S.validacion && S.validacion.firma === firma() ? S.validacion : null, inf = v && v.ex.informe, falt = inf ? inf.avisos.filter(a => /faltante|rota/.test(a)) : [];
    const problemas = inf && (!inf.verificacion.ok || falt.length);
    p.appendChild(el(`<h3>Pista nueva para Assetto Corsa</h3>
${v ? `<div class="${problemas ? 'bloq' : 'bien'}">${esc(inf.nombre)}: ${problemas ? 'tiene problemas (ver Validar)' : 'validada (estática)'} · ${(v.ex.archivos || []).length} archivo(s)</div>` : '<div class="aviso">Validá primero (paso 7): sin validar no se exporta.</div>'}
${falt.map(a => `<div class="bloq">${esc(a)}</div>`).join('')}
${problemas ? '<label class="fila"><input type="checkbox" id="m6igual"> Entiendo que la pista tiene problemas o recursos faltantes y la quiero igual</label>' : ''}
<div class="fila"><button type="button" class="b pri" id="m6zip" ${v ? '' : 'disabled'}>⬇ Descargar ZIP de la pista nueva</button>${v ? '' : '<button type="button" class="b" id="m6irVal">Ir a Validar</button>'}</div>
<div class="mut">El ZIP trae la carpeta de la pista con el KN5 nuevo, data/surfaces.ini y models.ini cuando corresponde, y el informe de validación. El KN5 original no se toca.</div>
<h3>Proyecto editable</h3>
<label class="fila"><input type="checkbox" id="m6redis"> Incluir el KN5 y los archivos originales (solo si tenés permiso para redistribuirlos)</label>
<div class="fila"><button type="button" class="b" id="m6rally">💾 Guardar .rallyproject</button></div>
<div class="mut">Sin esa casilla el .rallyproject guarda solo tus cambios y las huellas (sha256) de los originales: quien lo abra tiene que aportar el KN5.</div><div id="m6err"></div>`));
    on('m6irVal', 'click', () => irA('validar'));
    on('m6zip', 'click', seguro(() => {
      if (problemas && !($('m6igual') && $('m6igual').checked)) { $('m6err').innerHTML = '<div class="bloq">Marcá la casilla para exportar una pista con problemas.</div>'; return; }
      const arch = v.ex.archivos.concat([{ ruta: `${inf.nombre}/m6_informe_validacion.txt`, bytes: new TextEncoder().encode(informeTexto(v)) }, { ruta: `${inf.nombre}/m6_informe_validacion.json`, bytes: new TextEncoder().encode(JSON.stringify({ informe: inf, validacion: 'estatica', probadoEnAC: false, kn5Original: S.pr.origen.kn5[0] }, null, 1)) }]);
      descargar(`${inf.nombre}.zip`, R.zipPartes(arch), 'application/zip'); msg(`ZIP de ${inf.nombre} listo.`, 'ok');
    }));
    on('m6rally', 'click', () => guardarRally($('m6redis').checked));
  }
  function guardarRally(redis) {
    try {
      const b = R.guardar(S.pr, { kn5: S.kn5, carpeta: S.carpeta, autorizarRedistribucion: !!redis, appVersion: (typeof BUILD !== 'undefined' && BUILD && BUILD.version) || null });
      const n = (S.pr.origen.nombrePista || 'pista').replace(/[^A-Za-z0-9_-]/g, '_');
      descargar(`${n}.rallyproject`, b, 'application/octet-stream'); msg(`Proyecto guardado (${MB(b.length)}).`, 'ok');
    } catch (e) { msg(e.message, 'err'); }
  }
  async function abrirRally(r) {
    if (S.ctrl) { S.ctrl.abort(); S.ctrl = null; } // una importación en curso se cancela (y se ignora su resultado)
    S.entrada = 'rally'; irA('analizar');
    try {
      S.analisis = { fase: 'kn5', archivo: r.nombre, bytes: r.bytes.length }; progreso(); await new Promise(z => setTimeout(z, 20));
      const ab = R.abrir(r.bytes, { disponibles: S.aporte || [] });
      if (!ab.modelo) { const e = new Error(`El proyecto no incluye el KN5 original. ${ab.faltan.filter(f => f.tipo === 'kn5').map(f => `Aportá «${f.ruta}» con «Aportar KN5 / archivos»`).join(' ')}`); e.codigo = 'FALTA_KN5'; throw e; }
      S.rallyPend = null; S.archivos = null; S.kn5 = ab.kn5;
      S.carpeta = ab.carpeta.concat((S.aporte || []).filter(a => !/\.kn5$/i.test(a.ruta) && !ab.carpeta.some(c => c.ruta === a.ruta)));
      S.notas = ab.avisos.concat(ab.faltan.map(f => `Falta ${f.ruta}: ${f.motivo}`)); S.res = null; S.analisis = { fase: 'listo' };
      cargarProyecto(ab.proyecto, ab.modelo); finAnalisis(null);
    } catch (e) { finAnalisis(e); }
  }
  function descargar(nombre, bytes, tipo) {
    // bytes: Uint8Array o lista de partes (ZIP sin concatenar). Solo se recuerda el tamaño: guardar los bytes retenía
    // otra copia de la pista entera en memoria (179 MB con drift; 800 MB con una pista como fafenew).
    const partes = Array.isArray(bytes) ? bytes : [bytes];
    S.ultimaDescarga = { nombre, bytes: partes.reduce((a, x) => a + x.length, 0) };
    const url = URL.createObjectURL(new Blob(partes, { type: tipo })), a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------- selección ----------
  function elegir(ids, sumar) {
    if (!sumar) S.sel.clear();
    for (const id of ids) { if (sumar && S.sel.has(id) && ids.length === 1) S.sel.delete(id); else S.sel.add(id); }
    trasSeleccion();
  }
  function trasSeleccion() {
    colorear();
    for (const d of document.querySelectorAll('#m6pan .obj')) d.classList.toggle('sel', S.sel.has(d.dataset.id));
    const i = $('m6vinfo');
    if (i) { const s = [...S.sel].map(id => P.objeto(S.pr, id)).filter(Boolean); i.style.display = S.pr ? '' : 'none'; i.textContent = s.length ? `${s.length} elegido(s): ${s.slice(0, 4).map(o => `${o.overrides.nombre || o.nombre} (${CAT_NOMBRE[o.categoria] || o.categoria}, ${Math.round((o.confianza || 0) * 100)} %)`).join(' · ')}${s.length > 4 ? '…' : ''}` : 'Clic: elegir · Ctrl/Shift+clic: sumar · Clic der.: girar · Rueda: zoom · Esc: soltar'; }
    if (S.paso === 'corregir' || S.paso === 'editar') pintarPanel();
  }

  // ---------- visor 3D (three.js de la app, escena propia, carga diferida) ----------
  function iniciarVisor() {
    if (V.renderer || typeof THREE === 'undefined') { if (typeof THREE === 'undefined') $('m6vacio').textContent = 'No se pudo cargar three.js: el visor 3D no está disponible (la edición funciona igual).'; return; }
    const host = $('m6view');
    try { V.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch (e) { $('m6vacio').textContent = 'Este navegador no pudo crear la vista 3D (WebGL): la edición funciona igual.'; console.warn('M6 visor', e); return; }
    host.appendChild(V.renderer.domElement); $('m6vacio').style.display = 'none'; $('m6vbar').style.display = '';
    V.scene = new THREE.Scene(); V.scene.background = new THREE.Color(0x9fb3c4);
    V.camera = new THREE.PerspectiveCamera(50, 1, 0.2, 50000);
    V.controls = new THREE.OrbitControls(V.camera, V.renderer.domElement);
    V.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    V.controls.addEventListener('change', pedirRender);
    V.scene.add(new THREE.HemisphereLight(0xffffff, 0x50483c, 0.75)); const sol = new THREE.DirectionalLight(0xffffff, 0.6); sol.position.set(0.4, 1, 0.3); V.scene.add(sol);
    V.grupo = new THREE.Group(); V.scene.add(V.grupo);
    const resize = () => { const w = host.clientWidth || 1, h = host.clientHeight || 1; V.renderer.setSize(w, h, false); V.camera.aspect = w / h; V.camera.updateProjectionMatrix(); pedirRender(); };
    V.ro = new ResizeObserver(resize); V.ro.observe(host); resize();
    let p0 = null;
    V.renderer.domElement.addEventListener('pointerdown', e => { p0 = e.button === 0 ? [e.clientX, e.clientY] : null; });
    V.renderer.domElement.addEventListener('pointerup', e => { if (!p0 || e.button !== 0 || Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) > 5) return; p0 = null; const id = elegirEn(e.clientX, e.clientY); if (id) elegir([id], e.ctrlKey || e.metaKey || e.shiftKey); else if (!e.shiftKey && !e.ctrlKey) elegir([]); });
    V.renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
  }
  function liberarVisor() {
    V.gen++;
    if (!V.renderer) return;
    for (const m of V.porId.values()) { m.geometry.dispose(); m.material.dispose(); }
    V.porId.clear(); if (V.eje) { V.eje.geometry.dispose(); V.eje = null; } if (V.rangoL) { V.rangoL.geometry.dispose(); V.rangoL = null; }
    if (V.ro) V.ro.disconnect(); V.controls.dispose(); V.renderer.dispose(); if (V.renderer.forceContextLoss) V.renderer.forceContextLoss();
    V.renderer.domElement.remove(); V.renderer = null; V.scene = null; V.grupo = null;
    if ($('m6vacio')) { $('m6vacio').style.display = ''; $('m6vbar').style.display = 'none'; }
  }
  function pedirRender() {
    if (V.pend || !V.renderer) return; V.pend = true;
    requestAnimationFrame(() => { V.pend = false; if (!V.renderer || !S.abierto) return; V.renderer.render(V.scene, V.camera); });
  }
  function geoMundo(ob, gLocal) {
    const n = S.M.mallas[ob.origen.indiceMalla];
    const g = gLocal || (!S.verOriginal && ob.overrides.geometria.length ? ED.geometriaEditada(S.pr, S.M, ob) : L.mallaGeometria(S.M, n));
    const pos = new Float32Array(n.nv * 3);
    for (let i = 0; i < n.nv; i++) { const w = L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); pos[i * 3] = w[0]; pos[i * 3 + 1] = w[1]; pos[i * 3 + 2] = w[2]; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(g.idx, 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere(); geo.computeBoundingBox(); return geo;
  }
  function ponerGeo(m, geo) { m.geometry.dispose(); m.geometry = geo; }
  function construirMallas() {
    if (!V.renderer) return;
    const gen = ++V.gen;
    for (const m of V.porId.values()) { V.grupo.remove(m); m.geometry.dispose(); m.material.dispose(); } V.porId.clear();
    const lista = S.pr.objetos.filter(o => { const n = S.M.mallas[o.origen.indiceMalla]; return n && n.indicesValidos && n.nv; });
    // carga diferida: primero el camino y lo cercano, en tandas que le devuelven el hilo a la página
    const prio = { calzada: 0, banquina: 1, cuneta: 1, talud: 2, terreno_cercano: 2 };
    lista.sort((a, b) => (prio[a.categoria] ?? 5) - (prio[b.categoria] ?? 5));
    V.total = lista.length; V.cargando = 0; dibujarEje(); encuadrar(null);
    let i = 0;
    const tanda = () => {
      if (gen !== V.gen || !V.renderer) return;
      const t0 = performance.now();
      while (i < lista.length && performance.now() - t0 < 25) {
        const ob = lista[i++];
        if (!ob.visible && !V.invisibles) continue; // las invisibles se arman recién cuando se piden
        crearMalla(ob);
      }
      V.cargando = i; const info = $('m6vinfo'); if (info && i < lista.length) { info.style.display = ''; info.textContent = `Cargando el visor: ${i} de ${lista.length} mallas…`; }
      colorear();
      if (i < lista.length) setTimeout(tanda, 0); else trasSeleccion();
    };
    tanda();
  }
  function crearMalla(ob) {
    if (V.porId.has(ob.id)) return V.porId.get(ob.id);
    let geo; try { geo = geoMundo(ob); } catch (e) { console.warn('M6 visor', ob.id, e); return null; }
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
    m.userData = { id: ob.id, sig: S.verOriginal ? 'orig' : JSON.stringify(ob.overrides.geometria) };
    V.porId.set(ob.id, m); V.grupo.add(m); return m;
  }
  function refrescarGeometrias() {
    if (!V.renderer || !S.pr) return;
    for (const ob of S.pr.objetos) {
      const m = V.porId.get(ob.id); if (!m || m.userData.previa) continue;
      const sig = S.verOriginal ? 'orig' : JSON.stringify(ob.overrides.geometria);
      if (m.userData.sig !== sig) { ponerGeo(m, geoMundo(ob)); m.userData.sig = sig; }
    }
    pedirRender();
  }
  const hashColor = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return new THREE.Color().setHSL(((h >>> 0) % 360) / 360, 0.55, 0.5); };
  function colorear() {
    if (!V.renderer || !S.pr) return;
    for (const ob of S.pr.objetos) {
      const m = V.porId.get(ob.id); if (!m) continue; const mt = m.material;
      let c = V.color === 'material' ? hashColor(ob.overrides.material || ob.material || '') : new THREE.Color(V.color === 'estado' ? ESTADO_COLOR[P.estado(ob)] || 0x888888 : CAT_COLOR[ob.categoria] || 0x888888);
      if (m.userData.previa) c = new THREE.Color(0x00c8ff);
      const sel = S.sel.has(ob.id);
      mt.color.copy(c); mt.emissive = new THREE.Color(sel ? 0x806800 : 0x000000);
      if (sel) mt.color.lerp(new THREE.Color(0xffd200), 0.55);
      const atenuar = V.resaltar && ob.categoria !== V.resaltar && !sel;
      mt.transparent = !!atenuar || !ob.visible; mt.opacity = atenuar ? 0.12 : !ob.visible ? 0.45 : 1; mt.depthWrite = !mt.transparent;
      mt.wireframe = V.wire; mt.needsUpdate = true;
    }
    visibilidad(true);
  }
  function visibilidad(sinColor) {
    if (!V.renderer || !S.pr) return;
    let creado = false;
    for (const ob of S.pr.objetos) {
      let m = V.porId.get(ob.id); const quiere = !V.ocultos.has(ob.id) && (ob.visible || V.invisibles);
      if (quiere && !m && V.cargando >= V.total) { const n = S.M.mallas[ob.origen.indiceMalla]; if (n && n.indicesValidos && n.nv) { m = crearMalla(ob); creado = creado || !!m; } }
      if (m) m.visible = quiere;
    }
    if (creado) colorear(); else pedirRender();
  }
  function elegirEn(cx, cy) {
    const r = V.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), V.camera);
    const hits = ray.intersectObjects([...V.porId.values()].filter(m => m.visible && !(m.material.transparent && m.material.opacity < 0.2)), false);
    return hits.length ? hits[0].object.userData.id : null;
  }
  function encuadrar(ids) {
    if (!V.renderer) return;
    const b = new THREE.Box3();
    if (ids && ids.length) { for (const id of ids) { const m = V.porId.get(id); if (m) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); } } }
    if (b.isEmpty()) { const bb = S.pr.inventario.bbox; if (bb && bb.min) b.set(new THREE.Vector3(...bb.min), new THREE.Vector3(...bb.max)); }
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3()), r = Math.max(5, b.getSize(new THREE.Vector3()).length() / 2);
    const d = r / Math.sin(V.camera.fov * Math.PI / 360) / Math.min(1, V.camera.aspect || 1);
    V.controls.target.copy(c); V.camera.position.set(c.x + d * 0.42, c.y + d * 0.68, c.z + d * 0.6); V.camera.near = Math.max(0.05, r / 2000); V.camera.far = r * 40; V.camera.updateProjectionMatrix(); V.controls.update(); pedirRender();
  }
  function dibujarEje() {
    if (V.eje) { V.scene.remove(V.eje); V.eje.geometry.dispose(); V.eje = null; }
    if (!S.pr.eje || !S.pr.eje.puntos) return;
    const g = new THREE.BufferGeometry().setFromPoints(S.pr.eje.puntos.map(p => new THREE.Vector3(p[0], p[1] + 0.25, p[2])));
    V.eje = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff00aa, depthTest: false })); V.eje.renderOrder = 5; V.scene.add(V.eje); dibujarRango();
  }
  function puntoEje(s) {
    const e = EJE.crear(S.pr.eje.puntos), P_ = e.puntos, Ss = e.s; s = Math.max(0, Math.min(e.longitud, s));
    let i = 0; while (i < Ss.length - 2 && Ss[i + 1] < s) i++;
    const a = P_[i], b = P_[i + 1], L_ = Ss[i + 1] - Ss[i] || 1, t = (s - Ss[i]) / L_, tx = (b[0] - a[0]) / L_, tz = (b[2] - a[2]) / L_, n = Math.hypot(tx, tz) || 1;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, tx: tx / n, tz: tz / n, s, longitud: e.longitud };
  }
  function dibujarRango() {
    if (!V.renderer) return;
    if (V.rangoL) { V.scene.remove(V.rangoL); V.rangoL.geometry.dispose(); V.rangoL = null; }
    if (!V.rango || !S.pr.eje || S.paso !== 'editar') { pedirRender(); return; }
    const a = Math.min(V.rango.d0, V.rango.d1), b = Math.max(V.rango.d0, V.rango.d1), pts = [];
    for (let s = a; s <= b + 1e-6; s += Math.max(1, (b - a) / 100)) { const q = puntoEje(s); pts.push(new THREE.Vector3(q.x, q.y + 0.6, q.z)); }
    if (pts.length < 2) { pedirRender(); return; }
    V.rangoL = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffd200, depthTest: false })); V.rangoL.renderOrder = 6; V.scene.add(V.rangoL); pedirRender();
  }
  // sección transversal simple: corta las mallas visibles con el plano vertical normal al eje en s
  function seccion(s) {
    const cv = $('m6sec'); if (!S.pr || !S.pr.eje) { msg('Sin eje no hay sección transversal.', 'warn'); return null; }
    const q = puntoEje(s), lx = q.tz, lz = -q.tx, seg = [];
    for (const ob of S.pr.objetos) {
      const m = V.porId.get(ob.id); if (!m || !m.visible || (ob.tramo && (ob.tramo.s1 < s - 2 || ob.tramo.s0 > s + 2))) continue;
      const pa = m.geometry.attributes.position.array, ix = m.geometry.index.array;
      for (let k = 0; k < ix.length; k += 3) {
        const v = [ix[k], ix[k + 1], ix[k + 2]].map(j => [pa[j * 3], pa[j * 3 + 1], pa[j * 3 + 2]]), d = v.map(p => (p[0] - q.x) * q.tx + (p[2] - q.z) * q.tz);
        if ((d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] < 0 && d[1] < 0 && d[2] < 0)) continue;
        const cortes = [];
        for (let e = 0; e < 3; e++) { const a = e, b = (e + 1) % 3; if ((d[a] <= 0) !== (d[b] <= 0)) { const t = d[a] / (d[a] - d[b]), p = v[a].map((x, c) => x + (v[b][c] - x) * t); cortes.push([(p[0] - q.x) * lx + (p[2] - q.z) * lz, p[1]]); } }
        if (cortes.length === 2 && Math.abs(cortes[0][0]) < 40) seg.push({ a: cortes[0], b: cortes[1], c: ob.categoria });
      }
    }
    const x = cv.getContext('2d'), W = cv.width, H = cv.height; x.clearRect(0, 0, W, H);
    cv.style.display = 'block'; $('m6secX').style.display = 'block';
    $('m6vs').value = Math.round(q.s);
    x.fillStyle = '#ddd'; x.font = '12px system-ui';
    if (!seg.length) { x.fillText('No hay mallas visibles en ese punto.', 8, 40); return { s: q.s, segmentos: 0 }; }
    let y0 = Infinity, y1 = -Infinity; for (const g of seg) for (const p of [g.a, g.b]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const sx = (W - 20) / 60, sy = Math.max(sx, Math.min(sx * 10, (H - 44) / Math.max(0.1, y1 - y0))), X0 = W / 2, Y0 = H - 16;
    x.fillText(`Sección a ${fmt(q.s, 0)} m · izquierda ← → derecha · altura exagerada ×${fmt(sy / sx, 1)}`, 8, 15);
    const px = o => X0 - o * sx, py = y => Y0 - (y - y0) * sy; // izquierda (off > 0) a la izquierda del dibujo
    x.strokeStyle = '#ffffff22'; x.beginPath(); x.moveTo(X0, 20); x.lineTo(X0, H); x.stroke();
    for (const g of seg) { x.strokeStyle = '#' + (CAT_COLOR[g.c] || 0x888888).toString(16).padStart(6, '0'); x.lineWidth = 2; x.beginPath(); x.moveTo(px(g.a[0]), py(g.a[1])); x.lineTo(px(g.b[0]), py(g.b[1])); x.stroke(); }
    x.fillStyle = '#aaa'; x.fillText(`${fmt(y1 - y0, 2)} m de desnivel · ±30 m del eje`, 8, H - 2);
    return { s: q.s, segmentos: seg.length };
  }

  // ---------- entrada desde el panel del generador ----------
  function enlazar() {
    const a = $('m6EntradaProyecto'), b = $('m6EntradaKn5');
    // abre la sección y el selector de archivos en el mismo clic (el navegador lo permite porque es un gesto del usuario)
    if (a) a.addEventListener('click', () => { abrir('carpeta'); if (S.paso === 'importar' && $('m6inDir')) $('m6inDir').click(); });
    if (b) b.addEventListener('click', () => { abrir('kn5'); if (S.paso === 'importar' && $('m6inKn5')) $('m6inKn5').click(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazar); else enlazar();

  G.M6UI = { abrir, cerrar, irA, estado: () => S, visor: () => V, seccion, elegir, validar, encuadrar, elegirEn, informeTexto };
})(typeof globalThis !== 'undefined' ? globalThis : this);
