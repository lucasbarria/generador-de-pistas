// M8-B (20/12/2026): pantalla inicial de TRES decisiones (kilómetros, piso, nieve) + «Generar tramo», con progreso real por etapas.
// Al terminar entra directo al visor 3D (el editor nuevo lo hacen otras fases de M8). La configuración de siempre (la barra lateral
// completa) sigue existiendo y se abre desde el visor con «⚙ Avanzado» o con «Elegir el camino en el mapa»: no se pierde nada.
//
// Qué fija cada decisión: ver `mapearInicio` y docs/UX_M8_REBUILD/IMPLEMENTADO_B.md. Todo lo demás queda en los valores por defecto
// de template.html (los mismos que usa quien aprieta «Generar pista» sin tocar nada). No se muestran coeficientes de agarre: la física
// sale de SURF[clave] y de config/parametros_fisicos.json como siempre (no hay valores nuevos).
//
// Progreso: no hay porcentajes ni tiempos estimados. Cada etapa de M8 §2.D se alimenta de los mensajes que generate() YA escribe en
// el registro (#log) y del avance «tramo k de n» que ya publica en #prog (se observan con MutationObserver: no cambia el orden ni el
// cálculo de la generación). Se muestra el tiempo MEDIDO de cada etapa.
//
// Parte pura (node: tests/m8_inicio.test.js): PISOS, DECISIONES, validarKm, mapearInicio, ETAPAS, etapaDeMensaje, crearProgreso.
'use strict';
(function (G) {
  const TA = typeof module !== 'undefined' && module.exports ? require('./trazado_auto.js') : G.TRAZADO_AUTO;
  const DECISIONES = ['km', 'piso', 'nieve']; // lo ÚNICO que pide la pantalla inicial
  const KM_DEFECTO = 5, PISO_DEFECTO = 'ripio', NIEVE_DEFECTO = false, WARN_KM = 10;
  // superficie = valor de #surface (app.js editFns().surfaceAt: asphalt → ROAD, gravel → GRAVEL; M8-B: tierra/barro/nieve/hielo →
  // CLAY/MUD/SNOW/ICE). sup = familia de «Superficies dinámicas» (M7-E/F, CSP, solo visual) que corresponde al piso.
  const PISOS = [
    { id: 'asfalto', nombre: 'Asfalto', superficie: 'asphalt', clave: 'ROAD', sup: null, foto: 'asfalto', color: '#6b6f75' },
    { id: 'ripio', nombre: 'Ripio', superficie: 'gravel', clave: 'GRAVEL', sup: 'sup_ripio', foto: null, color: '#b08d5f' },
    { id: 'tierra', nombre: 'Tierra', superficie: 'tierra', clave: 'CLAY', sup: 'sup_tierra', foto: 'tierra', color: '#8a6446' },
    { id: 'barro', nombre: 'Barro', superficie: 'barro', clave: 'MUD', sup: 'sup_barro', foto: null, color: '#6e4b2a' },
    { id: 'nieve', nombre: 'Nieve', superficie: 'nieve', clave: 'SNOW', sup: 'sup_nieve', foto: 'nieve', color: '#e8eef6' },
    { id: 'hielo', nombre: 'Hielo', superficie: 'hielo', clave: 'ICE', sup: 'sup_hielo', foto: 'hielo', color: '#8fd3ff' },
  ];
  const SUP_FAMILIAS = ['sup_tierra', 'sup_ripio', 'sup_barro', 'sup_nieve', 'sup_hielo'];
  const piso = id => PISOS.find(p => p.id === id) || null;
  const validarKm = (v, lim) => TA.validarKm(v, lim);

  // { km, piso, nieve } → { km, piso, nieve, controles: { id del control: valor } }. Siempre fija el MISMO conjunto de controles
  // (sea cual sea la combinación), así una elección anterior no queda pegada. piso y nieve tienen valor por defecto: la única
  // entrada necesaria son los km (y también tienen valor por defecto en la pantalla).
  function mapearInicio(d, lim) {
    d = d || {}; const vk = validarKm(d.km == null ? KM_DEFECTO : d.km, lim); if (!vk.ok) throw new Error(vk.error);
    const P = piso(d.piso == null ? PISO_DEFECTO : d.piso); if (!P) throw new Error('Piso desconocido: ' + d.piso);
    const nieve = d.nieve == null ? NIEVE_DEFECTO : !!d.nieve;
    const c = {
      surface: P.superficie,                              // base de la calzada (surfaceAt)
      pisoPreset: P.id === 'asfalto' ? 'generico' : 'auto', // texturas de piso de Río Grande salvo en asfalto (como hoy con «asphalt»)
      traffic: P.id === 'asfalto' ? '0.6' : '1',           // asfalto: poco tránsito (roderas y rodadas suaves); resto: Normal (defecto)
      agua_clima: 'humedo',                                // defecto de la app; con barro es la condición «húmedo» de M4 (charcos)
      snow: nieve,                                         // nieve del PAISAJE (terreno, vegetación, banquinas)
      snowAlt: nieve ? '0' : '2500',                       // con nieve: en todo el tramo (cota 0 m); sin nieve: defecto
      snowRoad: nieve && P.id === 'nieve',                 // la calzada NO se nieva salvo que el piso sea Nieve (piso ≠ nieve)
      rallyZones: true, m7ext: 'actual', m7sen: 'actual', m7cronoOn: false, // M7: largada/llegada, extensión y señalización de siempre
      perfilPeso: 'auto',                                  // perfil de calidad: completo hasta 10 km, liviano automático arriba (M5)
      sup_on: !!P.sup,                                     // M7-E/F: superficies dinámicas solo de la familia del piso (asfalto: no)
    };
    for (const f of SUP_FAMILIAS) c[f] = f === P.sup;
    return { km: vk.km, piso: P.id, nieve, clave: P.clave, controles: c, perfilLiviano: vk.km > WARN_KM };
  }

  // Etapas de M8 §2.D. `incluida`: etapa que el pipeline no informa aparte (se marca lista junto con la que la contiene).
  const ETAPAS = [
    { n: 1, nombre: 'Crear el proyecto' }, { n: 2, nombre: 'Preparar la geometría' }, { n: 3, nombre: 'Generar el recorrido' },
    { n: 4, nombre: 'Crear terreno y altimetría' }, { n: 5, nombre: 'Generar calzada' }, { n: 6, nombre: 'Crear banquinas y cunetas' },
    { n: 7, nombre: 'Distribuir vegetación y objetos' }, { n: 8, nombre: 'Aplicar materiales' }, { n: 9, nombre: 'Configurar física' },
    { n: 10, nombre: 'Crear huellones y relieve inicial' }, { n: 11, nombre: 'Preparar el escenario 3D' }, { n: 12, nombre: 'Ejecutar validaciones automáticas' },
  ];
  // mensaje del registro → etapa (orden = prioridad). Los textos son los que hoy escribe app.js (medidos en
  // evidencias/m8/antes/bench_corto_3km.json). Un mensaje que no está acá no cambia la etapa en curso.
  const REGLAS = [
    [12, /^Chequeo automático/],
    [1, /^Proyecto cargado|^Ojo: el proyecto se guardó/],
    [2, /^Descargando elevación|^Elevación|^Recorrido largo: elevación|^Zona grande: uso detalle|^Leyendo tipo de suelo|^No se pudo leer el tipo de suelo|^Zona detectada|^Texturas del preset|^No se pudieron cargar las texturas|^Preset de piso|^Fuera de la zona de Río Grande|^Suelo claude/],
    [9, /^Piso automático|^Tipos de piso|^Superficies dinámicas/],
    [3, /^Detalle fino del piso|^Pack de texturas/], // se escriben mientras se arma el camino (antes de los costados)
    [10, /^Relieve del piso|^Montículos de tierra|^Accesos y entradas|^Huellones/],
    [3, /^Construyendo el camino|^Midiendo el ancho|^Banquinas:|^Ancho automático|^Mirando el piso del camino|^Dificultad estimada|^Bioma detectado|^Largada y llegada|^Extensión|^Extensión de largada|^Distribución FIA/],
    [6, /^Costados: (banda|\d+ bandas)|^Bordes de Río Grande|^Cunetas/],
    [5, /^Armando la textura continua|^Textura continua del camino|^Textura del camino|^Materiales desde fotos/],
    [8, /^Pintando el terreno|^Terreno: .*pintados/],
    [4, /^Camino: .*Generando terreno|^Analizando la foto satelital|^Terreno/],
    [7, /^Plantando vegetación|^Vegetación|^Bosque 3D|^Control de calidad del bosque|^Clasificación de vegetación|árboles cerca del camino|^Piedras al costado|^Costados \(catálogo/],
    [11, /^Horizonte|^Agua|^Vista previa|^Cielo|^Listo en/],
  ];
  const INCLUIDA = { 8: 4, 9: 3, 10: 3 }; // si no aparecen sus mensajes: materiales dentro del terreno; física y relieve dentro del recorrido
  function etapaDeMensaje(msg) { const t = String(msg || '').trim(); for (const [n, re] of REGLAS) if (re.test(t)) return n; return null; }

  // Estado del progreso (puro; `ahora` inyectable). Estados: pendiente → en curso → lista (o «aviso»/«error»). La generación es
  // en serie: cuando empieza otra etapa, la que estaba en curso queda lista (si después vuelve a aparecer, se reabre: es lo real).
  function crearProgreso(ahora) {
    ahora = ahora || (() => Date.now());
    const E = ETAPAS.map(e => ({ n: e.n, nombre: e.nombre, estado: 'pendiente', ms: 0, desde: null, sub: '', orden: null }));
    let actual = null, orden = 0, fin = null; const registro = [];
    const cerrar = () => { if (!actual) return; const e = E[actual - 1]; e.ms += ahora() - e.desde; e.desde = null; if (e.estado === 'en curso') e.estado = 'lista'; actual = null; };
    const API = {
      etapa(n) { if (fin || !E[n - 1]) return; if (actual === n) return; cerrar(); const e = E[n - 1]; e.estado = 'en curso'; e.desde = ahora(); if (e.orden == null) e.orden = ++orden; actual = n; },
      mensaje(msg, cls) { const n = etapaDeMensaje(msg); if (n) API.etapa(n); if (registro.length < 400) registro.push([actual, String(msg).slice(0, 160)]); if (cls === 'err' && actual) E[actual - 1].aviso = String(msg).slice(0, 200); return n; },
      // avance dentro de la etapa (#prog: «Textura del camino: tramo k de n», «Costados: banda k»): también dice en qué etapa se está
      sub(t) { const n = etapaDeMensaje(t); if (n) API.etapa(n); if (actual) E[actual - 1].sub = String(t || ''); },
      terminar(ok, error) { cerrar(); fin = ok ? 'ok' : 'error';
        for (const e of E) { if (e.estado === 'lista' && e.aviso) e.estado = 'aviso'; e.sub = ''; }
        for (const [n, en] of Object.entries(INCLUIDA)) { const e = E[n - 1]; if (e.estado === 'pendiente' && E[en - 1].estado !== 'pendiente') { e.estado = E[en - 1].estado; e.incluidaEn = en; } }
        if (!ok) { const e = E.find(x => x.estado === 'pendiente'); if (e) { e.estado = 'error'; e.error = String(error || 'error'); } } },
      estado() { return { actual, fin, registro: registro.slice(), etapas: E.map(e => ({ ...e, ms: Math.round(e.ms + (e.desde != null ? ahora() - e.desde : 0)) })) }; },
    };
    return API;
  }

  // lugar por defecto: el último usado (si es válido y no cae en el Parque Nacional) o null (= estepa de Río Grande)
  const LUGAR_KEY = 'm8_inicio_lugar';
  function lugarGuardado(almacen) { try { const v = JSON.parse(almacen.getItem(LUGAR_KEY) || 'null'); if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 && !TA.enParqueNacional(v[0], v[1])) return v; } catch (e) { console.warn('m8 inicio: lugar guardado ilegible', e); } return null; }
  function guardarLugar(almacen, la, lo) { if (!Number.isFinite(la) || !Number.isFinite(lo) || TA.enParqueNacional(la, lo)) return false; try { almacen.setItem(LUGAR_KEY, JSON.stringify([+la.toFixed(5), +lo.toFixed(5)])); return true; } catch (e) { console.warn('m8 inicio: no se pudo guardar el lugar', e); return false; } }

  // proyecto nuevo para loadProject (mismo formato que un proyecto guardado con puntos libres)
  function proyectoNuevo(m, traz, inputsBase) {
    const nombre = `Tramo ${String(m.km).replace('.', ',')} km ${piso(m.piso).nombre.toLowerCase()}${m.nieve ? ' con nieve' : ''}`;
    const inputs = Object.assign({}, inputsBase || {}, m.controles, { tname: nombre, closed: false, mode: 'route' });
    return { v: 1, app: 'generador-de-pistas', saved: new Date().toISOString(), mode: 'route', inputs,
      pick: { path: traz.path, steps: [0], virtual: [] }, wps: [], edits: [], gps: null, rect: null, spawn: null, side: [], placed: [], recon: null,
      view: [traz.pts[0][0], traz.pts[0][1], 13],
      m8_inicio: { km: m.km, piso: m.piso, nieve: m.nieve, semilla: traz.semilla, centro: traz.centro, estilo: traz.estilo } };
  }

  const PURO = { DECISIONES, PISOS, SUP_FAMILIAS, KM_DEFECTO, PISO_DEFECTO, NIEVE_DEFECTO, WARN_KM, validarKm, mapearInicio, ETAPAS, REGLAS, INCLUIDA, etapaDeMensaje, crearProgreso, lugarGuardado, guardarLugar, proyectoNuevo, LUGAR_KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = PURO; return; }
  G.INICIO_M8 = PURO;
  if (typeof document === 'undefined') return;

  // ------------------------------------------------------------------ interfaz ------------------------------------------------------
  const q = new URLSearchParams(location.search);
  if (q.get('inicio') === '0') return; // escape: la app de siempre, sin la pantalla inicial
  const $id = id => document.getElementById(id);
  const lim = () => ({ kmMax: typeof MAX_KM !== 'undefined' ? MAX_KM : TA.LIMITES.kmMax }); // límite real del motor (app.js)
  const fmt = ms => ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1).replace('.', ',') + ' s';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const css = `#m8ini{position:fixed;inset:0;z-index:5000;background:#14171c;color:#e8e8e8;font:15px system-ui,Segoe UI,Roboto,sans-serif;overflow:auto;display:flex;align-items:flex-start;justify-content:center}
#m8ini .caja{width:min(760px,94vw);margin:6vh 0 4vh}#m8ini h1{font-size:22px;letter-spacing:.08em;margin:0 0 26px;color:#ffd200}
#m8ini .fila{margin:0 0 26px}#m8ini .et{font-weight:600;margin:0 0 8px;font-size:16px}#m8ini .mut{color:#9aa3ad;font-size:13px;margin-top:6px}
#m8ini input[type=text]{font-size:20px;width:90px;padding:6px 8px;background:#0d0f12;color:#fff;border:1px solid #3a3f47;border-radius:6px}
#m8ini .atajo{margin-left:6px;padding:5px 10px;border-radius:14px;border:1px solid #3a3f47;background:#1d2128;color:#ddd;cursor:pointer}
#m8ini .err{color:#ff8a8a;font-size:13px;margin-top:6px;min-height:1em}
#m8ini .pisos{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
#m8ini .piso{border:2px solid #2b3038;border-radius:8px;background:#1d2128;color:#eee;cursor:pointer;padding:0 0 6px;overflow:hidden;font-size:14px}
#m8ini .piso .m{height:62px;background-size:cover;background-position:center;margin-bottom:6px}
#m8ini .piso[aria-checked=true]{border-color:#ffd200;box-shadow:0 0 0 2px #ffd20055}
#m8ini .nieve{display:inline-flex;border:1px solid #3a3f47;border-radius:8px;overflow:hidden}
#m8ini .nieve button{padding:8px 18px;background:#1d2128;color:#ddd;border:0;cursor:pointer;font-size:15px}#m8ini .nieve button[aria-checked=true]{background:#ffd200;color:#111;font-weight:600}
#m8ini .gen{display:block;width:100%;padding:14px;font-size:19px;font-weight:700;background:#ffd200;color:#111;border:0;border-radius:8px;cursor:pointer;margin-top:8px}
#m8ini .gen:disabled{opacity:.45;cursor:not-allowed}#m8ini .sec{margin-top:18px;display:flex;gap:18px;font-size:13px}#m8ini .sec a{color:#9ecbff;cursor:pointer;text-decoration:underline}
#m8ini ol{list-style:none;padding:0;margin:0}#m8ini li{display:flex;gap:10px;padding:5px 0;border-bottom:1px solid #222831;font-size:14px}
#m8ini li .es{width:86px;color:#9aa3ad}#m8ini li.en-curso .es{color:#ffd200}#m8ini li.lista .es{color:#6ee7a0}#m8ini li.aviso .es{color:#fbbf24}#m8ini li.error .es{color:#ff8a8a}
#m8ini li .nm{flex:1}#m8ini li .t{color:#9aa3ad;min-width:70px;text-align:right}#m8ini .subt{color:#9aa3ad;font-size:12px}
#m8avz{margin-left:6px}`;

  let ultimoTraz = null, raiz = null, sel = { km: String(KM_DEFECTO), piso: PISO_DEFECTO, nieve: NIEVE_DEFECTO }, corriendo = false, prog = null, obs = null;

  function fotoPiso(P) { try { if (P.foto && typeof PISOS_JPG !== 'undefined' && PISOS_JPG && PISOS_JPG[P.foto]) return `url(data:image/jpeg;base64,${PISOS_JPG[P.foto]})`; } catch (e) { console.warn('m8 inicio: foto de piso', e); } return 'none'; }
  function colorPiso(P) { try { if (typeof SURF !== 'undefined' && SURF[P.clave] && SURF[P.clave].ui) return SURF[P.clave].ui; } catch (e) { console.warn('m8 inicio: color de piso', e); } return P.color; }

  function pantallaDecisiones() {
    const vk = validarKm(sel.km, lim());
    raiz.innerHTML = `<div class="caja" role="form" aria-label="Nuevo tramo"><h1>GENERADOR DE PISTAS · NUEVO TRAMO</h1>
<div class="fila"><div class="et">Longitud</div><input type="text" id="m8km" inputmode="decimal" value="${esc(sel.km)}" aria-label="Kilómetros"> km
${[5, 10, 20, 40, 50].map(k => `<button type="button" class="atajo" data-km="${k}">${k}</button>`).join('')}
<div class="err" id="m8kmErr" aria-live="polite">${vk.ok ? '' : esc(vk.error)}</div><div class="mut" id="m8kmInfo">${esc(infoKm(vk))}</div></div>
<div class="fila"><div class="et">Piso</div><div class="pisos" role="radiogroup" aria-label="Piso">${PISOS.map(P => `<button type="button" class="piso" role="radio" data-piso="${P.id}" aria-checked="${sel.piso === P.id}"><div class="m" style="background-color:${colorPiso(P)};background-image:${fotoPiso(P)}"></div>${P.nombre}</button>`).join('')}</div></div>
<div class="fila"><div class="et">Nieve</div><div class="nieve" role="radiogroup" aria-label="Nieve"><button type="button" data-nieve="0" role="radio" aria-checked="${!sel.nieve}">Sin nieve</button><button type="button" data-nieve="1" role="radio" aria-checked="${sel.nieve}">Con nieve</button></div>
<div class="mut">Independiente del piso: «Con nieve» nieva el paisaje; la calzada solo es nieve si el piso es Nieve.</div></div>
<button type="button" class="gen" id="m8gen" ${vk.ok ? '' : 'disabled'}>GENERAR TRAMO</button>
<div class="sec"><a id="m8mapa">Elegir el camino en el mapa</a><a id="m8abrir">Abrir proyecto</a><a id="m8pistas" title="Importar una pista ya hecha (.kn5) para revisarla, editarla y volver a exportarla">Modificar una pista existente</a></div>
${avisoRecuperar()}<div class="mut" style="margin-top:14px">El lugar es automático: ${lugarGuardado(localStorage) ? 'el último usado' : 'estepa de Río Grande (Tierra del Fuego)'}. Todo lo demás se ajusta después en el editor (⚙ Avanzado).</div></div>`;
    const km = $id('m8km');
    km.oninput = () => { sel.km = km.value; const v = validarKm(km.value, lim()); $id('m8kmErr').textContent = v.ok ? '' : v.error; $id('m8kmInfo').textContent = infoKm(v); $id('m8gen').disabled = !v.ok; };
    km.onkeydown = ev => { if (ev.key === 'Enter' && !$id('m8gen').disabled) generarTramo(); };
    raiz.querySelectorAll('[data-km]').forEach(b => b.onclick = () => { km.value = b.dataset.km; km.oninput(); });
    raiz.querySelectorAll('[data-piso]').forEach(b => b.onclick = () => { sel.piso = b.dataset.piso; raiz.querySelectorAll('[data-piso]').forEach(x => x.setAttribute('aria-checked', String(x === b))); });
    raiz.querySelectorAll('[data-nieve]').forEach(b => b.onclick = () => { sel.nieve = b.dataset.nieve === '1'; raiz.querySelectorAll('[data-nieve]').forEach(x => x.setAttribute('aria-checked', String(x === b))); });
    $id('m8gen').onclick = generarTramo;
    if ($id('m8recSi')) { $id('m8recSi').onclick = () => { const b = $id('recoverYes'); cerrar(); if (b) b.click(); };
      $id('m8recNo').onclick = () => { const b = $id('recoverNo'); if (b) b.click(); recDescartado = true; pantallaDecisiones(); }; }
    $id('m8mapa').onclick = () => cerrar();
    // M6: «Pistas existentes» vive en el panel lateral; desde el inicio se llega cerrando esta pantalla y mostrando la sección
    $id('m8pistas').onclick = () => { cerrar(); const b = $id('m6EntradaKn5'); if (!b) return; const d = b.closest('details'); if (d) d.open = true; b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); };
    $id('m8abrir').onclick = () => { cerrar(); const f = $id('openProj'); if (f) f.click(); };
  }
  // Fase 1 «Que no mienta» (21/12): la oferta de recuperar el autoguardado (#recover, barra lateral) quedaba TAPADA por esta pantalla:
  // el trabajo sin guardar existía pero no se veía, y «Generar tramo» lo reemplazaba. Se muestra acá con los mismos botones de siempre.
  let recDescartado = false;
  function avisoRecuperar() { const bar = $id('recover'), info = $id('recoverInfo');
    if (recDescartado && bar && bar.style.display === 'none') return `<div class="fila mut" id="m8rec" role="status">Trabajo sin guardar descartado. Si fue sin querer: «Elegir el camino en el mapa» y, abajo del registro, «Recuperar lo descartado».</div>`;
    if (!bar || bar.style.display === 'none' || !$id('recoverYes') || !$id('recoverNo')) return '';
    const txt = info ? (info.firstChild && info.firstChild.nodeType === 3 ? info.firstChild.textContent : info.textContent) : 'Hay un trabajo sin guardar.';
    return `<div class="fila" id="m8rec" role="status" style="background:#1f2a1f;border:1px solid #2f4a2f;border-radius:8px;padding:10px 12px">${esc(txt)}
<div style="margin-top:8px"><button type="button" class="atajo" id="m8recSi">Recuperar</button><button type="button" class="atajo" id="m8recNo">Descartar</button></div></div>`; }
  function infoKm(v) { return !v.ok ? `De ${TA.LIMITES.kmMin} a ${lim().kmMax} km.` : v.km > WARN_KM ? `Más de ${WARN_KM} km: perfil liviano automático (costados con menos detalle, menos piedritas y matas en 3D).` : `De ${TA.LIMITES.kmMin} a ${lim().kmMax} km.`; }

  function pantallaProgreso(titulo) {
    raiz.innerHTML = `<div class="caja"><h1>${esc(titulo)}</h1><ol id="m8etapas"></ol><div class="err" id="m8progErr"></div><div class="sec" id="m8progSec"></div></div>`;
    pintarProgreso();
  }
  function pintarProgreso() {
    const ol = $id('m8etapas'); if (!ol || !prog) return; const st = prog.estado();
    const txt = { pendiente: 'pendiente', 'en curso': 'en curso', lista: 'lista', aviso: 'con aviso', error: 'error' };
    ol.innerHTML = st.etapas.map(e => `<li class="${e.estado.replace(' ', '-')}" data-etapa="${e.n}" data-estado="${e.estado}"><span class="es">${txt[e.estado]}</span><span class="nm">${e.n}. ${esc(e.nombre)}${e.incluidaEn ? ` <span class="subt">(dentro de la etapa ${e.incluidaEn})</span>` : ''}${e.sub ? `<div class="subt">${esc(e.sub)}</div>` : ''}${e.aviso ? `<div class="subt">${esc(e.aviso)}</div>` : ''}</span><span class="t">${e.estado === 'pendiente' ? '' : fmt(e.ms)}</span></li>`).join('');
  }

  function observar() {
    const log = $id('log'), pr = $id('prog');
    obs = new MutationObserver(muts => { if (!prog) return; let cambio = false;
      for (const m of muts) { if (m.target === log || (log && log.contains(m.target) && m.type === 'childList')) for (const n of m.addedNodes) { if (n.nodeType === 1 && n.parentNode === log) { prog.mensaje(n.textContent, n.className); cambio = true; } }
        if (pr && (m.target === pr || pr.contains(m.target))) { prog.sub(pr.textContent); cambio = true; } }
      if (cambio) pintarProgreso(); });
    if (log) obs.observe(log, { childList: true });
    if (pr) obs.observe(pr, { childList: true, characterData: true, subtree: true });
  }
  let reloj = null;
  async function generarTramo() {
    if (corriendo) return; const v = validarKm(sel.km, lim()); if (!v.ok) return;
    corriendo = true; const m = mapearInicio({ km: v.km, piso: sel.piso, nieve: sel.nieve }, lim());
    prog = crearProgreso(); prog.etapa(1); pantallaProgreso(`Generando tramo de ${String(m.km).replace('.', ',')} km`); observar(); reloj = setInterval(pintarProgreso, 500);
    try {
      aplicarControles(m.controles);
      const centro = lugarGuardado(localStorage), semilla = (Date.now() % 1000000) + 1;
      let traz; try { traz = Core.trazadoAutomatico({ km: m.km, semilla, centro, limites: lim() }); }
      catch (e) { if (!centro) throw e; console.warn('m8 inicio: el último lugar no sirvió, uso la estepa de Río Grande', e); traz = Core.trazadoAutomatico({ km: m.km, semilla, centro: null, limites: lim() }); }
      ultimoTraz = traz;
      G.__M8B = { mapeo: m, trazado: { semilla: traz.semilla, centro: traz.centro, largoM: traz.largoM, puntos: traz.path.length, rumbo: traz.rumbo, zona: traz.zona } }; // para pruebas y diagnóstico
      const P = proyectoNuevo(m, traz, typeof projectState === 'function' ? projectState().inputs : {});
      await loadProject(P);
      await generate(); // las etapas 2–12 las marcan los mensajes reales del registro
      if (typeof S === 'undefined' || !S.result) throw new Error('La generación terminó sin resultado (mirá el registro).');
      prog.terminar(true); pintarProgreso();
      { const g = S.routeGeom || []; if (g.length) guardarLugar(localStorage, g.reduce((a, p) => a + p[0], 0) / g.length, g.reduce((a, p) => a + p[1], 0) / g.length); }
      entrarAlEditor();
    } catch (e) {
      console.error(e); prog.terminar(false, e.message); pintarProgreso();
      if ($id('m8progErr')) $id('m8progErr').textContent = 'No se pudo generar: ' + e.message;
      const s = $id('m8progSec'); if (s) { s.innerHTML = '<a id="m8volver">Volver</a> <a id="m8verReg">Ver el registro completo</a>'; $id('m8volver').onclick = () => { corriendo = false; pantallaDecisiones(); }; $id('m8verReg').onclick = () => cerrar(); }
      if (typeof busy === 'function') busy(false);
    } finally { clearInterval(reloj); if (obs) obs.disconnect(); obs = null; corriendo = false; }
  }
  // M8-B (Lucas 20/12): cambiar la ubicación desde el editor 3D (lo cablea H en la barra del editor; la pantalla inicial no cambia).
  // centro = [lat, lon]. Misma forma corrida al lugar nuevo (las ediciones quedan en el mismo km del tramo); si no entra, se traza de
  // nuevo y las ediciones/objetos puestos a mano se descartan (estaban en otro camino). Muestra el mismo progreso por etapas.
  async function reubicarTramo(centro) {
    if (corriendo) throw new Error('Ya se está generando.');
    if (!ultimoTraz) throw new Error('Este tramo no salió de «Generar tramo»: elegí el camino en el mapa.');
    const t = Core.reubicarTrazado(ultimoTraz, centro, { limites: lim() }); // tira error en Parque Nacional
    const st = projectState(); st.pick = { path: t.path, steps: [0], virtual: [] }; st.view = [t.pts[0][0], t.pts[0][1], 13];
    if (t.reubicado !== 'misma_forma') { st.edits = []; st.placed = []; delete st.huellones; }
    corriendo = true; raiz.style.display = 'flex'; prog = crearProgreso(); prog.etapa(1); pantallaProgreso('Cambiando la ubicación del tramo'); observar(); reloj = setInterval(pintarProgreso, 500);
    try { await loadProject(st); await generate(); if (!S.result) throw new Error('La generación terminó sin resultado.');
      prog.terminar(true); ultimoTraz = t; G.__M8B = Object.assign(G.__M8B || {}, { trazado: { semilla: t.semilla, centro: t.centro, largoM: t.largoM, puntos: t.path.length, reubicado: t.reubicado } });
      guardarLugar(localStorage, centro[0], centro[1]); entrarAlEditor(); return t.reubicado; }
    catch (e) { prog.terminar(false, e.message); pintarProgreso(); if ($id('m8progErr')) $id('m8progErr').textContent = 'No se pudo cambiar la ubicación: ' + e.message;
      const s = $id('m8progSec'); if (s) { s.innerHTML = '<a id="m8volver">Cerrar</a>'; $id('m8volver').onclick = () => cerrar(); } if (typeof busy === 'function') busy(false); throw e; }
    finally { clearInterval(reloj); if (obs) obs.disconnect(); obs = null; corriendo = false; }
  }
  // fija los controles del mapeo (mismos ids de siempre; el evento «change» no es del usuario: no los marca como manuales)
  function aplicarControles(c) {
    for (const [id, v] of Object.entries(c)) { const el = $id(id); if (!el) { console.warn('m8 inicio: falta el control #' + id); continue; }
      if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
      el.dispatchEvent(new Event('change')); }
  }
  function entrarAlEditor() {
    const vw = $id('viewer'); if (vw && vw.style.display !== 'block' && $id('openViewer')) $id('openViewer').click();
    if (typeof ED !== 'undefined' && ED && !ED.panelOn && $id('editCurves')) $id('editCurves').click();
    botonAvanzado(); cerrar();
  }
  // configuración avanzada desde el editor: vuelve a la barra lateral completa (mismos controles, modo Avanzado)
  function botonAvanzado() {
    const bar = $id('vbar'); if (!bar || $id('m8avz')) return;
    const b = document.createElement('button'); b.id = 'm8avz'; b.type = 'button'; b.textContent = '⚙ Avanzado'; b.title = 'Toda la configuración de siempre (barra lateral). Después de cambiar algo, «Generar pista» rearma el tramo.';
    b.onclick = () => { if (typeof setModo === 'function') setModo('adv'); const c = $id('closeViewer'); if (c) c.click(); };
    const n = document.createElement('button'); n.id = 'm8nuevo'; n.type = 'button'; n.textContent = '＋ Nuevo tramo'; n.title = 'Volver a la pantalla inicial (km, piso, nieve)';
    n.onclick = () => abrir();
    bar.appendChild(b); bar.appendChild(n);
  }
  function cerrar() { if (raiz) raiz.style.display = 'none'; }
  function abrir() { if (!raiz) return; raiz.style.display = 'flex'; corriendo = false; pantallaDecisiones(); }
  function montar() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    raiz = document.createElement('div'); raiz.id = 'm8ini'; document.body.appendChild(raiz); pantallaDecisiones();
    // si otro camino carga o genera un proyecto (Abrir proyecto, autoguardado, pruebas), la pantalla inicial se aparta
    const log = $id('log'); if (log) new MutationObserver(muts => { if (corriendo || raiz.style.display === 'none') return;
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && /^(Proyecto cargado|Descargando elevación|Construyendo el camino)/.test(n.textContent)) { cerrar(); return; } }).observe(log, { childList: true });
    if (typeof S !== 'undefined' && S && S.result) botonAvanzado();
  }
  G.INICIO_M8.ui = { abrir, cerrar, generarTramo, reubicarTramo, seleccionar: (o) => { Object.assign(sel, o); if (sel.km != null) sel.km = String(sel.km); pantallaDecisiones(); }, estado: () => ({ sel: { ...sel }, corriendo, progreso: prog ? prog.estado() : null, visible: !!raiz && raiz.style.display !== 'none' }) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})(typeof globalThis !== 'undefined' ? globalThis : this);
