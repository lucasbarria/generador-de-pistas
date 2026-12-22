// ---------- M7-G · INTEGRACIÓN: «Infraestructura de tramo» y «Superficies dinámicas» (16/12/2026) ----------
// Lógica pura (sin DOM propio: recibe una función que devuelve el control por id) para:
//  - leer los controles de «Superficies dinámicas» y armar el `sup` del núcleo de superficie (src/superficie_nucleo.js): eje desde
//    res.C con la largada como s = 0, familias y secciones en el orden de surfaces.ini, firma de superficies por sector y la
//    configuración de tierra/ripio (M7-E), nieve/hielo (M7-F) y las marcas del barro (M7-G);
//  - los valores recomendados (modo básico) y «como antes» de las dos secciones.
// Apagado (por defecto y en proyectos viejos): sup = null → extension/charcos.lua y ext_config.ini como antes de M7.
(function (G) {
  const FAMS = ['tierra', 'ripio', 'barro', 'nieve', 'hielo'];
  // control → [ruta en la configuración, tipo, valor por defecto, mín | opciones, máx]. Los valores por defecto son los de
  // SUP_TIERRA.DEF y SUP_NIEVE.DEF (test m7g_infra: iguales) y los del template.
  const CTL = {
    sup_on: ['on', 'b', false],
    sup_tierra: ['fam.tierra', 'b', true], sup_ripio: ['fam.ripio', 'b', true], sup_barro: ['fam.barro', 'b', true], sup_nieve: ['fam.nieve', 'b', true], sup_hielo: ['fam.hielo', 'b', true],
    sup_desgaste: ['desgaste', 'n', 1, 0, 2], sup_efectos: ['efectos', 'n', 1, 0, 2],
    sup_persist: ['persist', 's', 'etapa', ['etapa', 'persistente']], sup_reset: ['reset', 'b', false],
    sup_perfil: ['perfil', 's', 'medio', ['bajo', 'medio', 'alto']],
    // avanzado
    sup_caducidad: ['caducidadHoras', 'n', 0, 0, 8760],
    sup_t_huella: ['t.pasadasHuella', 'n', 6, 1, 100], sup_t_compacta: ['t.pasadasCompacta', 'n', 14, 1, 200], sup_t_desp: ['t.desplazamiento', 'n', 1, 0, 2],
    sup_t_rec: ['t.recuperacion', 'n', 0, 0, 1], sup_t_humedad: ['t.humedad', 'n', 0, 0, 1], sup_t_capa: ['t.capa', 'b', true],
    sup_r_huella: ['r.pasadasHuella', 'n', 4, 1, 100], sup_r_compacta: ['r.pasadasCompacta', 'n', 18, 1, 200], sup_r_desp: ['r.desplazamiento', 'n', 1, 0, 2],
    sup_r_rec: ['r.recuperacion', 'n', 0, 0, 1], sup_r_capa: ['r.capa', 'b', true],
    sup_n_compacta: ['n.pasadasCompacta', 'n', 16, 2, 60], sup_n_removida: ['n.pasadasRemovida', 'n', 8, 1, 60], sup_n_rec: ['n.recuperacionNieve', 'n', 0, 0, 1],
    sup_n_clima: ['n.clima', 'b', true], sup_n_capa: ['n.capa', 'b', true],
    sup_h_pulido: ['n.pasadasPulido', 'n', 30, 2, 100], sup_h_rec: ['n.recuperacionHielo', 'n', 0, 0, 1], sup_h_clavos: ['clavos', 's', 'auto', ['auto', 'si', 'no']],
  };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  // valor saneado de un control (el = elemento o null)
  function valor(id, el) {
    const [, t, def, lo, hi] = CTL[id];
    if (!el) return def;
    if (t === 'b') return !!el.checked;
    if (t === 's') return lo.includes(el.value) ? el.value : def;
    const x = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(x) ? clamp(x, lo, hi) : def;
  }
  // configuración de «Superficies dinámicas». get(id) → elemento (o null). o.clavosGen: «Neumáticos con clavos» del generador.
  function supCfg(get, o) {
    o = o || {}; const v = {}; for (const id of Object.keys(CTL)) v[CTL[id][0]] = valor(id, get ? get(id) : null);
    const ef = v.efectos, dg = v.desgaste;
    const cfg = { on: v.on, fam: {}, desgaste: dg, efectos: ef, persist: v.persist, reset: v.reset, perfil: v.perfil, caducidadHoras: v.caducidadHoras };
    for (const f of FAMS) cfg.fam[f] = v['fam.' + f];
    const tr = p => ({ activa: 1, intensidad: dg, pasadasHuella: v[p + '.pasadasHuella'], pasadasCompacta: v[p + '.pasadasCompacta'], desplazamiento: v[p + '.desplazamiento'],
      recuperacion: v[p + '.recuperacion'], polvo: ef, humedad: p === 't' ? v['t.humedad'] : 0, particulas: ef, marcas: ef, sonido: ef, capa: v[p + '.capa'] ? 1 : 0 });
    cfg.tierra = tr('t'); cfg.ripio = tr('r');
    const clavos = v.clavos === 'si' || (v.clavos === 'auto' && !!o.clavosGen);
    cfg.nieve = { on: true, intensidadNieve: dg, intensidadHielo: dg, pasadasCompacta: v['n.pasadasCompacta'], pasadasRemovida: v['n.pasadasRemovida'], pasadasPulido: v['n.pasadasPulido'],
      recuperacionNieve: v['n.recuperacionNieve'], recuperacionHielo: v['n.recuperacionHielo'], polvo: ef, sonido: ef > 0, clavos, clima: v['n.clima'], huellas: ef > 0, capa: v['n.capa'] };
    cfg.barro = { marcas: ef };
    return cfg;
  }
  const nucleo = () => G.SUP_NUCLEO || ((typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./superficie_nucleo.js') : null);
  // familias presentes en las secciones (KEY de surfaces.ini), en el orden de la primera sección de cada una
  function presentes(secciones) {
    const N = nucleo(), out = [];
    for (const k of secciones || []) for (const f of FAMS) { const F = N.FAMILIAS[f]; if (F && F.claves && F.claves.includes(k) && !out.includes(f)) out.push(f); }
    return out;
  }
  // firma de superficies por sector del núcleo (1 200 m desde s = −1000): tramos de «Superficie» del editor que tocan el sector, en
  // metros del recorrido deportivo. Si el usuario cambia la superficie de un sector, solo ese sector pierde lo guardado.
  function firmas(eje, edits, start) {
    const N = nucleo(), n = N.nSectores(eje), out = new Array(n).fill('');
    for (const e of edits || []) {
      if (!e || e.kind !== 'surface' || !Number.isFinite(+e.d0) || !Number.isFinite(+e.d1)) continue;
      const a = Math.min(+e.d0, +e.d1) - start, b = Math.max(+e.d0, +e.d1) - start, txt = `${e.key}@${Math.round(a)}-${Math.round(b)};`;
      for (let q = 0; q < n; q++) { const s0 = q * N.SECTOR_M - N.S_OFF, s1 = s0 + N.SECTOR_M; if (b >= s0 && a <= s1) out[q] += txt; }
    }
    return out;
  }
  // sup del núcleo para la exportación. res: resultado de la generación (C en coordenadas del generador, zone.start = largada en d).
  // secciones: KEY de surfaces.ini en su orden. Devuelve { sup, familias, presentes, aviso }: sup = null si está apagado o no hay nada.
  function sup(res, secciones, cfg, edits) {
    if (!cfg || !cfg.on) return { sup: null, familias: [], presentes: [], aviso: null };
    if (!res || !Array.isArray(res.C) || res.C.length < 2) return { sup: null, familias: [], presentes: [], aviso: 'Superficies dinámicas: solo para tramos (modo recorrido).' };
    const pres = presentes(secciones), familias = pres.filter(f => cfg.fam[f]);
    if (!familias.length) return { sup: null, familias, presentes: pres, aviso: pres.length ? 'Superficies dinámicas: todas las superficies de este tramo están destildadas.' : 'Superficies dinámicas: el tramo no tiene tierra, ripio, barro, nieve ni hielo (solo asfalto, pasto…): no se agrega nada.' };
    const N = nucleo(), start = res.zone && Number.isFinite(res.zone.start) ? res.zone.start : 0;
    const eje = N.ejeDesdeGenerador(res.C, { pre: start });
    if (!eje) return { sup: null, familias: [], presentes: pres, aviso: 'Superficies dinámicas: el recorrido es demasiado corto.' };
    return { sup: { eje, familias, secciones: secciones.slice(), superficies: firmas(eje, edits, start), perfil: cfg.perfil, persist: cfg.persist, reset: cfg.reset,
      caducidadHoras: cfg.caducidadHoras, tierra: cfg.tierra, ripio: cfg.ripio, nieve: cfg.nieve, barro: cfg.barro }, familias, presentes: pres, aviso: null };
  }
  // ---- valores de los botones (modo básico) ----
  // «Superficies dinámicas: recomendado»: todo en los valores de diseño y prendido. «Apagado»: como antes de M7.
  function recomendadosSup() { const o = {}; for (const [id, c] of Object.entries(CTL)) o[id] = c[2]; o.sup_on = true; return o; }
  // «Infraestructura de tramo: recomendado»: distribución FIA completa (necesita la extensión larga) y cronómetros. «Como antes»: M7 apagado.
  const INFRA_RECOM = { rallyZones: true, m7ext: 'larga', m7sen: 'fia', m7cronoOn: true };
  const INFRA_ACTUAL = { m7ext: 'actual', m7sen: 'actual', m7cronoOn: false };
  // escribe valores en los controles y avisa con «change» (los manejadores de siempre recalculan). Devuelve los ids que cambió.
  function aplicar(get, valores, evento) {
    const out = [];
    for (const [id, v] of Object.entries(valores)) { const el = get(id); if (!el) continue;
      if (el.type === 'checkbox') { if (el.checked === !!v) continue; el.checked = !!v; } else { if (String(el.value) === String(v)) continue; el.value = String(v); }
      out.push(id); if (evento) evento(el); }
    return out;
  }
  const API = { FAMS, CTL, valor, supCfg, presentes, firmas, sup, recomendadosSup, INFRA_RECOM, INFRA_ACTUAL, aplicar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7INFRA = API;
})(typeof window !== 'undefined' ? window : globalThis);
