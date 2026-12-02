// ============================================================================================================
// Tarea D (integración 20261124) · ENTORNO_UI: panel de entorno nuevo (bosque, rocas, cordón, semilla)
// ------------------------------------------------------------------------------------------------------------
// Módulo NUEVO, separado: no edita app.js, core.js, entorno.js ni editor3d.js. Igual que render_profiles.js,
// se autoconstruye sobre window/document, tolera correr antes o después de app.js y en Node (sin UI).
// Estado por defecto = valores del catálogo docs/arboles/claude_v1/CATALOGO_BIBLIOTECA.json (claude_v1_20261124):
//   - secas_pct 12 y ramas hacia el camino 0–3 SIN colisión (L_REN.reglas);
//   - troncos caídos: referencia 35 por 100 m (L_CAI.cantidad_por_100m);
//   - mezcla de rocas al pie del cordón P5 50 / P4 25 / P2 12 / P3 8 / P1 5 (rocas.tipos.*.mezcla_pie_cordon);
//   - cordón: alto típico 0,35 m (rango 0,25–0,50), base típica 1,10 m (rango 0,80–1,50), 15 % de cortes
//     (docs/texturas/SPEC_CORDON_TRIANGULAR.md §Agregado).
// API pública: window.ENTORNO_UI = { valores(), aplicar(v), restaurar(o), mezclaRecomendada(), semillaAleatoria(), vistaPreviaLigera(), DEFAULTS }.
// Persistencia: los ids env_* ya entran solos en st.inputs (projectState recolecta todo aside input[id]/select[id]);
// la clave autoritativa es st.entorno — el gancho exacto para app.js está en docs/integracion_20261124/HOOKS_ENTORNO_UI.md.
// "Vista previa ligera": refresca el visor con refreshPreviewTextures() de app.js (impostores y texturas, sin
// regenerar ni cargar las mallas pesadas del export — esas van solo al ZIP/KN5; ver HOOKS_ENTORNO_UI.md §4).
// ============================================================================================================
(function (root) {
  'use strict';

  // ---------- Estado por defecto (catálogo claude_v1_20261124 + spec del cordón) ----------
  var DEF = {
    bosque: 'mixto',        // renoval | adulto | mixto | estepa
    densidad: 55,           // 0–100; 55 ≈ densidad media histórica del generador (multiplicador ×1, ver HOOKS §5)
    secas_pct: 12,          // CATALOGO_BIBLIOTECA.json → vegetacion.L_REN.reglas.secas_pct
    caidos_pct: 35,         // ídem → vegetacion.L_CAI.cantidad_por_100m (35 troncos caídos cada 100 m)
    ramas: true,            // ídem → reglas.ramas_hacia_camino [0,3]; decisión de Lucas 16:53: SIN colisión ni golpe
    ramas_max: 3,
    piedras_densidad: 50,   // 0–100; 50 ≈ "Según el terreno" de hoy (o.rocks = 1)
    mezcla: { P1: 5, P2: 12, P3: 8, P4: 25, P5: 50 }, // ídem → rocas.tipos.*.mezcla_pie_cordon (suma 100)
    cordon_alto: 0.35,      // SPEC_CORDON_TRIANGULAR.md: típico 0,35 (rango 0,25–0,50)
    cordon_base: 1.10,      // ídem: típico 1,10 (rango 0,80–1,50)
    cordon_cortes: 15,      // ídem: 15 % de la longitud con cordón aplanado
    semilla: 1,             // misma semilla = mismo sorteo de tipos, variantes, giro, escala e inclinación
  };
  var MEZCLA_RECOMENDADA = { P1: 5, P2: 12, P3: 8, P4: 25, P5: 50 };
  var PKEYS = ['P1', 'P2', 'P3', 'P4', 'P5'];
  var ID = { bosque: 'envBosque', densidad: 'envDens', secas: 'envSecas', caidos: 'envCaidos',
    ramas: 'envRamas', ramasN: 'envRamasN', rocasDens: 'envRocasDens',
    cordAlto: 'envCordAlto', cordBase: 'envCordBase', cordCortes: 'envCordCortes',
    semilla: 'envSem', estado: 'envEstado', suma: 'envSuma' };

  var EST = null; // último objeto de valores leído o aplicado (fuente única para los consumidores)

  // ---------- utilidades ----------
  function clone(v) { return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  function clamp(a, b, v) { return Math.min(b, Math.max(a, v)); }
  function num(v, def) { var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : def; }
  function el(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }
  function normalizarMezcla(m) { // proporciones → % que suma 100 (redondeo con corrección del resto en P5)
    var suma = 0, i, out = {};
    for (i = 0; i < PKEYS.length; i++) suma += Math.max(0, num(m[PKEYS[i]], 0));
    if (suma <= 0) return clone(MEZCLA_RECOMENDADA);
    var acc = 0;
    for (i = 0; i < PKEYS.length - 1; i++) { out[PKEYS[i]] = Math.round(Math.max(0, num(m[PKEYS[i]], 0)) / suma * 100); acc += out[PKEYS[i]]; }
    out[PKEYS[PKEYS.length - 1]] = 100 - acc; // el resto cae en P5 (la piedra más chica y más común)
    return out;
  }

  // ---------- API: valores() ---------- lee el panel (o devuelve el estado si no hay UI, p. ej. Node)
  function valores() {
    var v = {};
    if (el(ID.bosque)) {
      v.bosque = el(ID.bosque).value;
      v.densidad = clamp(0, 100, Math.round(num(el(ID.densidad) && el(ID.densidad).value, DEF.densidad)));
      v.secas_pct = clamp(0, 100, Math.round(num(el(ID.secas) && el(ID.secas).value, DEF.secas_pct)));
      v.caidos_pct = clamp(0, 100, Math.round(num(el(ID.caidos) && el(ID.caidos).value, DEF.caidos_pct)));
      v.ramas = !!(el(ID.ramas) && el(ID.ramas).checked);
      v.ramas_max = clamp(0, 3, Math.round(num(el(ID.ramasN) && el(ID.ramasN).value, DEF.ramas_max)));
      v.piedras_densidad = clamp(0, 100, Math.round(num(el(ID.rocasDens) && el(ID.rocasDens).value, DEF.piedras_densidad)));
      var m = {};
      for (var i = 0; i < PKEYS.length; i++) m[PKEYS[i]] = Math.max(0, num(el('env' + PKEYS[i]) && el('env' + PKEYS[i]).value, DEF.mezcla[PKEYS[i]]));
      v.mezcla = normalizarMezcla(m);
      v.cordon_alto = clamp(0.25, 0.5, num(el(ID.cordAlto) && el(ID.cordAlto).value, DEF.cordon_alto));
      v.cordon_base = clamp(0.8, 1.5, num(el(ID.cordBase) && el(ID.cordBase).value, DEF.cordon_base));
      v.cordon_cortes = clamp(0, 40, Math.round(num(el(ID.cordCortes) && el(ID.cordCortes).value, DEF.cordon_cortes)));
      v.semilla = Math.max(1, Math.round(num(el(ID.semilla) && el(ID.semilla).value, DEF.semilla)));
    } else {
      v = clone(EST || DEF); // sin panel (headless / antes del DOM): estado ya aplicado o defectos del catálogo
    }
    EST = v;
    return clone(v);
  }

  // ---------- API: aplicar(v) ---------- escribe valores en el panel (acepta parcial: lo que falta queda como está)
  var CAMPOS = [['bosque', null], ['densidad', [0, 100]], ['secas_pct', [0, 100]], ['caidos_pct', [0, 100]],
    ['ramas_max', [0, 3]], ['piedras_densidad', [0, 100]], ['cordon_alto', [0.25, 0.5]],
    ['cordon_base', [0.8, 1.5]], ['cordon_cortes', [0, 40]], ['semilla', [1, 999999]]];
  function campo(k, v, def, rango) { // número (o texto para bosque) acotado, listo para EST o para el panel
    if (rango) { var n = Math.round(num(v, def) * (k === 'cordon_alto' || k === 'cordon_base' ? 100 : 1)) / (k === 'cordon_alto' || k === 'cordon_base' ? 100 : 1); return clamp(rango[0], rango[1], n); }
    return String(v);
  }
  function aplicar(v) {
    v = v || {};
    var m = Object.assign(clone(EST && EST.mezcla || DEF.mezcla), v.mezcla || {});
    m = normalizarMezcla(m); // siempre suma 100
    if (el(ID.bosque)) {
      if (v.bosque != null) el(ID.bosque).value = String(v.bosque);
      if (v.densidad != null) el(ID.densidad).value = String(clamp(0, 100, Math.round(num(v.densidad, DEF.densidad))));
      if (v.secas_pct != null) el(ID.secas).value = String(clamp(0, 100, Math.round(num(v.secas_pct, DEF.secas_pct))));
      if (v.caidos_pct != null) el(ID.caidos).value = String(clamp(0, 100, Math.round(num(v.caidos_pct, DEF.caidos_pct))));
      if (v.ramas != null) el(ID.ramas).checked = !!v.ramas;
      if (v.ramas_max != null) el(ID.ramasN).value = String(clamp(0, 3, Math.round(num(v.ramas_max, DEF.ramas_max))));
      if (v.piedras_densidad != null) el(ID.rocasDens).value = String(clamp(0, 100, Math.round(num(v.piedras_densidad, DEF.piedras_densidad))));
      for (var i = 0; i < PKEYS.length; i++) el('env' + PKEYS[i]).value = String(m[PKEYS[i]]);
      if (v.cordon_alto != null) el(ID.cordAlto).value = String(clamp(0.25, 0.5, num(v.cordon_alto, DEF.cordon_alto)));
      if (v.cordon_base != null) el(ID.cordBase).value = String(clamp(0.8, 1.5, num(v.cordon_base, DEF.cordon_base)));
      if (v.cordon_cortes != null) el(ID.cordCortes).value = String(clamp(0, 40, Math.round(num(v.cordon_cortes, DEF.cordon_cortes))));
      if (v.semilla != null) el(ID.semilla).value = String(Math.max(1, Math.round(num(v.semilla, DEF.semilla))));
      EST = valores(); // con panel: lo que quedó en el panel manda
    } else { // sin panel (headless / antes del DOM): mezclar sobre el estado o los defectos del catálogo
      var base = clone(EST || DEF);
      for (var j = 0; j < CAMPOS.length; j++) { var k = CAMPOS[j][0]; if (v[k] != null) base[k] = campo(k, v[k], base[k], CAMPOS[j][1]); }
      if (v.ramas != null) base.ramas = !!v.ramas;
      if (v.bosque != null) base.bosque = String(v.bosque);
      base.mezcla = m;
      EST = base;
    }
    actualizarSuma();
    return clone(EST);
  }

  // ---------- API: restaurar(o) ---------- levanta el proyecto guardado: usa o.entorno; si no hay, deja los defectos
  function restaurar(o) {
    var v = o && o.entorno ? o.entorno : null;
    return aplicar(v || {});
  }

  // ---------- botones del panel ----------
  function mezclaRecomendada() { return aplicar({ mezcla: clone(MEZCLA_RECOMENDADA) }); }
  function semillaAleatoria() { var s = 1 + Math.floor(Math.random() * 999999); return aplicar({ semilla: s }); }
  function vistaPreviaLigera() {
    var S = root.S, ok = S && S.result && typeof root.refreshPreviewTextures === 'function';
    if (ok) {
      root.refreshPreviewTextures(); // app.js:1738/1768 — reconstruye la vista con las texturas actuales, misma cámara
      estado('Vista previa actualizada (impostores y texturas, sin mallas pesadas). Volvé a "Generar pista" para que el entorno nuevo entre en el tramo.', true);
    } else {
      estado('No hay tramo generado todavía: apretá "Generar pista" primero; la vista previa ligera refresca lo ya generado.', false);
    }
    return !!ok;
  }
  function estado(txt, ok) {
    var e = el(ID.estado); if (!e) return;
    e.textContent = txt;
    e.style.color = ok === false ? 'var(--err)' : '';
  }
  function actualizarSuma() {
    var e = el(ID.suma); if (!e) return;
    var v = valores(), suma = 0, k;
    for (k in v.mezcla) suma += v.mezcla[k];
    e.textContent = 'Suma: ' + suma + ' %' + (suma === 100 ? '' : ' (se corrige sola al salir del campo)');
    e.style.color = suma === 100 ? '' : 'var(--err)';
  }

  // ---------- inicialización de la UI (tolera correr antes o después de app.js) ----------
  function initUI() {
    if (!el(ID.bosque)) return; // headless o panel no presente: solo la API
    // mezcla de rocas: al salir del campo se renormaliza a 100 %
    PKEYS.forEach(function (k) { var inp = el('env' + k); if (inp) inp.onchange = function () { aplicar({ mezcla: valores().mezcla }); }; });
    var rec = el('envMezclaRec'); if (rec) rec.onclick = function () { mezclaRecomendada(); estado('Mezcla recomendada aplicada (catálogo: P5 50 / P4 25 / P2 12 / P3 8 / P1 5).', true); };
    var rnd = el('envSemRnd'); if (rnd) rnd.onclick = function () { semillaAleatoria(); estado('Semilla nueva: ' + valores().semilla + '. Misma semilla = mismo sorteo.', true); };
    var prev = el('envPreview'); if (prev) prev.onclick = vistaPreviaLigera;
    [ID.densidad, ID.secas, ID.caidos, ID.rocasDens, ID.cordCortes].forEach(function (id) { var r = el(id); if (r) r.oninput = actualizarSuma; });
    actualizarSuma();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI, { once: true });
    else initUI();
  }

  root.ENTORNO_UI = { valores: valores, aplicar: aplicar, restaurar: restaurar,
    mezclaRecomendada: mezclaRecomendada, semillaAleatoria: semillaAleatoria, vistaPreviaLigera: vistaPreviaLigera,
    DEFAULTS: clone(DEF), MEZCLA_RECOMENDADA: clone(MEZCLA_RECOMENDADA) };
  if (typeof module !== 'undefined') module.exports = root.ENTORNO_UI;
})(typeof window !== 'undefined' ? window : globalThis);
