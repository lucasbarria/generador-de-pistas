// ---------- HUELLONES: editor (Misión 3 · M3-HUE, 15/12/2026) ----------
// Estado del proyecto S.huellones (opcional; sin él = la generación automática de siempre, byte a byte):
//   { auto: true,                       generación automática de tramos de huellones (al azar con la variante + zonas de Aguas Blancas)
//     barro: { k: 1, sect: [] },        intensidad de los huellones del BARRO (rodadas con perfil «barro», src/rodadas.js): global y
//                                       por sector [{ d0, d1, k }]. 0 = sin huellones de barro; 1 = como siempre; hasta 1,5
//     ovr: { '<id>': { off } | { D, rw, sep, k, d0, d1 } },   ajustes a huellones AUTOMÁTICOS por id estable
//     defs: { D, rw, sep, irr, k } }    valores para los huellones nuevos hechos a mano
// Los hechos a mano siguen en S.edits { kind:'ruts', d0, d1, D, rw, sep, irr, ramp, k? } (k = intensidad, opcional).
// Ids estables: 'az:<variante>:<intento>' (bucle de RUTS.zones, no consume números al azar extra) y 'ab:<a redondeado a 10 m>'
// (zonas de Aguas Blancas; 'abm:' las marcadas a mano con AB_05). Un ajuste cuyo id ya no aparece queda «huérfano»: no se aplica.
// Puro (sin DOM): lo usan entorno.js (RUTS), app.js (RELIEF, PHOTOMAT, proyecto, panel) y los tests.
(function (G) {
  'use strict';
  const DEFS = { D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, k: 1 };
  // rangos (los del editor 3D, editor3d.js ED_PARAMS.ruts) + intensidad
  const RANGO = { D: [0.02, 0.4], rw: [0.12, 0.45], sep: [1.1, 2.0], irr: [0, 1], k: [0, 2], ramp: [1, 60], bk: [0, 1.5] };
  const LARGO_MIN = 10, POS = [0, 1e6];
  const fin = x => typeof x === 'number' && Number.isFinite(x);
  const esObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const cl = (v, [a, b]) => Math.max(a, Math.min(b, v));
  const ID_RE = /^(az:-?\d+:\d+|abm?:-?\d+)$/;
  function porDefecto() { return { auto: true, barro: { k: 1, sect: [] }, ovr: {}, defs: { ...DEFS } }; }
  // normaliza lo que viene del proyecto: valores fuera de rango se acotan, lo inválido se descarta con aviso. Nunca tira.
  function normalizar(h, avisos) {
    const out = porDefecto(), av = avisos || [];
    if (h == null) return out;
    if (!esObj(h)) { av.push('huellones: no es un objeto, se usan los valores por defecto'); return out; }
    if (h.auto != null) { if (typeof h.auto === 'boolean') out.auto = h.auto; else av.push('huellones.auto inválido'); }
    if (h.barro != null) {
      if (!esObj(h.barro)) av.push('huellones.barro inválido');
      else { if (h.barro.k != null) { if (fin(h.barro.k)) out.barro.k = cl(h.barro.k, RANGO.bk); else av.push('huellones.barro.k inválido'); }
        if (Array.isArray(h.barro.sect)) h.barro.sect.forEach((s, i) => { if (esObj(s) && fin(s.d0) && fin(s.d1) && fin(s.k)) { const a = cl(Math.min(s.d0, s.d1), POS), b = cl(Math.max(s.d0, s.d1), POS); if (b - a >= 1) out.barro.sect.push({ d0: a, d1: b, k: cl(s.k, RANGO.bk) }); else av.push(`huellones.barro.sect ${i + 1}: tramo vacío`); } else av.push(`huellones.barro.sect ${i + 1} inválido`); });
        else if (h.barro.sect != null) av.push('huellones.barro.sect inválido'); }
    }
    if (h.ovr != null) {
      if (!esObj(h.ovr)) av.push('huellones.ovr inválido');
      else for (const [id, o] of Object.entries(h.ovr)) {
        if (!ID_RE.test(id) || !esObj(o)) { av.push(`huellones.ovr["${String(id).slice(0, 30)}"] inválido`); continue; }
        const q = {}; if (o.off === true) q.off = true;
        for (const k of ['D', 'rw', 'sep', 'k']) if (o[k] != null) { if (fin(o[k])) q[k] = cl(o[k], RANGO[k]); else av.push(`huellones.ovr.${id}.${k} inválido`); }
        if (o.d0 != null || o.d1 != null) { if (fin(o.d0) && fin(o.d1) && Math.abs(o.d1 - o.d0) >= LARGO_MIN) { q.d0 = cl(Math.min(o.d0, o.d1), POS); q.d1 = cl(Math.max(o.d0, o.d1), POS); } else av.push(`huellones.ovr.${id}: ubicación inválida`); }
        if (o.lado != null) { if (o.lado === 'L' || o.lado === 'R') q.lado = o.lado; else av.push(`huellones.ovr.${id}.lado inválido`); } // UX M2: una sola huella
        if (o.lat != null && q.lado) { if (fin(o.lat)) q.lat = (q.lado === 'L' ? 1 : -1) * Math.min(12, Math.abs(o.lat)); else av.push(`huellones.ovr.${id}.lat inválido`); }
        if (Object.keys(q).length) out.ovr[id] = q;
      }
    }
    if (h.defs != null) { if (!esObj(h.defs)) av.push('huellones.defs inválido');
      else for (const k of Object.keys(DEFS)) if (h.defs[k] != null) { if (fin(h.defs[k])) out.defs[k] = cl(h.defs[k], RANGO[k]); else av.push(`huellones.defs.${k} inválido`); } }
    return out;
  }
  // ¿cambia la GENERACIÓN? (defs solo son los valores para crear: no cuentan)
  function esDefecto(h) { if (h == null) return true; return h.auto !== false && (h.barro == null || ((h.barro.k ?? 1) === 1 && !(h.barro.sect && h.barro.sect.length))) && !(h.ovr && Object.keys(h.ovr).length); }
  // lo que usa la generación: null = por defecto (no se toca ningún camino de código: misma salida que antes de M3-HUE)
  let memoIn, memoOut;
  function efectivo(h) { if (h === memoIn) return memoOut; memoIn = h; memoOut = esDefecto(h) ? null : normalizar(h); return memoOut; }
  const idAzar = (sd, k) => `az:${Math.round(sd)}:${k}`;
  const idAB = z => `${z.hand ? 'abm' : 'ab'}:${Math.round(z.a / 10) * 10}`;
  // profundidad efectiva con intensidad (tope 0,40 m: el máximo del editor)
  const Dk = (D, k) => (k == null || k === 1 ? D : Math.min(RANGO.D[1], D * k));
  // zona automática (de RUTS.zones: { id, a, b, D, rw, sep, irr, ramp }) con su ajuste: null = quitada
  function aplicarOvr(z, o) {
    if (!o) return z; if (o.off) return null;
    const q = { ...z, ovr: true };
    if (o.d0 != null && o.d1 != null) { q.a = o.d0; q.b = o.d1; q.ramp = Math.min((q.b - q.a) / 3, 18); }
    for (const k of ['D', 'rw', 'sep']) if (o[k] != null) q[k] = o[k];
    if (o.k != null) q.k = o.k;
    if (o.lado) { q.lado = o.lado; if (o.lat != null) q.lat = o.lat; } // UX M2
    q.D = Dk(q.D, q.k); return q;
  }
  // intensidad de los huellones del barro en d: global × la del último sector que cubre d
  function barroK(H, d) { if (!H) return 1; let k = H.barro.k; const L = H.barro.sect; for (let i = L.length - 1; i >= 0; i--) if (d >= L[i].d0 && d <= L[i].d1) { k *= L[i].k; break; } return k; }
  // aporte de las RODADAS (src/rodadas.js) al relieve del camino en (d, s). Lo llama RELIEF.at (app.js).
  // kRod = interruptor/intensidad «Roderas» (geo_roderas); Tr = tránsito; vis = piel visible del barro (sin vis = malla física).
  // Por defecto (H null) y con Roderas prendido es EXACTAMENTE la fórmula de antes. M3-HUE: con Roderas apagado ya no se apagan los
  // huellones del barro (solo la parte del perfil «barro», con k = 1). La intensidad del barro escala solo la parte «barro" del perfil;
  // en la malla FÍSICA el factor se sigue acotando a 1 (HUE-01: nunca más hondo que hoy, tope medido 0,15 m).
  function rodadasZ(R, d, s, vis, kRod, Tr, H) {
    if (!R) return 0; const kB = barroK(H, d);
    if (kRod && kB === 1) { const fK = kRod * (0.6 + 0.4 * Math.min(1.5, Tr)); return R.dz(d, s, true, !!vis) * (vis ? fK : Math.min(1, fK)); }
    const wB = R.pesoPerfil ? R.pesoPerfil(d, 'barro') : 0;
    if (kRod) { const fK = kRod * (0.6 + 0.4 * Math.min(1.5, Tr)), f = 1 + (kB - 1) * wB; return R.dz(d, s, true, !!vis) * (vis ? fK * f : Math.min(1, fK * f)); }
    if (!(wB > 0) || !(kB > 0)) return 0;
    const fK = 0.6 + 0.4 * Math.min(1.5, Tr); return R.dz(d, s, true, !!vis) * wB * (vis ? fK * kB : Math.min(1, fK * kB));
  }
  // filas para la lista del panel: automáticos (con su estado), a mano y sectores del barro. zonasAz/zonasAB SIN ajustes aplicados.
  function lista(zonasAz, zonasAB, edits, H) {
    const h = H || porDefecto(), out = [], ids = new Set();
    const fila = (z, tipo) => { ids.add(z.id); const o = h.ovr[z.id], ef = o ? aplicarOvr(z, o) : z;
      out.push({ tipo, id: z.id, d0: (ef || z).a, d1: (ef || z).b, D: (ef || z).D, rw: (ef || z).rw, sep: (ef || z).sep, ...(o && o.lado ? { lado: o.lado, ...(o.lat != null ? { lat: o.lat } : {}) } : {}), k: o && o.k != null ? o.k : 1, off: !!(o && o.off), mod: !!o && !o.off, base: { d0: z.a, d1: z.b, D: z.D, rw: z.rw, sep: z.sep } }); };
    for (const z of zonasAz || []) fila(z, 'auto');
    for (const z of zonasAB || []) fila(z, 'ab');
    (edits || []).forEach((e, i) => { if (e && e.kind === 'ruts') out.push({ tipo: 'manual', idx: i, d0: e.d0, d1: e.d1, D: e.D ?? DEFS.D, rw: e.rw ?? DEFS.rw, sep: e.sep ?? DEFS.sep, ...(e.lado ? { lado: e.lado, ...(e.lat != null ? { lat: e.lat } : {}) } : {}), k: e.k ?? 1 }); });
    h.barro.sect.forEach((s, i) => out.push({ tipo: 'barro', idx: i, d0: s.d0, d1: s.d1, k: s.k }));
    out.sort((p, q) => p.d0 - q.d0 || (p.tipo < q.tipo ? -1 : 1));
    const huerfanos = Object.keys(h.ovr).filter(id => !ids.has(id));
    return { filas: out, huerfanos };
  }
  // operaciones (devuelven un objeto NUEVO: el estado no se muta, así efectivo() puede recordar por identidad)
  const clon = h => normalizar(h);
  function quitar(h, id) { const n = clon(h); n.ovr[id] = { off: true }; return n; }
  function reponer(h, id) { const n = clon(h); delete n.ovr[id]; return n; }
  function ajustar(h, id, campos, base) { const n = clon(h), o = { ...(n.ovr[id] || {}) }; delete o.off;
    for (const [k, v] of Object.entries(campos)) { if (!fin(v)) continue; if (k === 'd0' || k === 'd1' || k === 'lat') o[k] = v; else if (RANGO[k]) o[k] = cl(v, RANGO[k]); }
    if ((o.d0 != null) !== (o.d1 != null) && base) { if (o.d0 == null) o.d0 = base.d0; if (o.d1 == null) o.d1 = base.d1; }
    if (o.d0 != null && o.d1 != null) { if (o.d1 < o.d0) [o.d0, o.d1] = [o.d1, o.d0]; if (o.d1 - o.d0 < LARGO_MIN) o.d1 = o.d0 + LARGO_MIN; }
    n.ovr[id] = o; return normalizar(n); }
  // UX M2: lado de un huellón automático (null = los dos lados)
  function ponerLado(h, id, lado) { const n = clon(h), o = { ...(n.ovr[id] || {}) }; delete o.off; if (lado === 'L' || lado === 'R') { o.lado = lado; if (o.lat != null) o.lat = (lado === 'L' ? 1 : -1) * Math.abs(o.lat); } else { delete o.lado; delete o.lat; }
    if (Object.keys(o).length) n.ovr[id] = o; else delete n.ovr[id]; return normalizar(n); }
  function restablecer(h) { const n = clon(h); return { ...porDefecto(), defs: n.defs }; }
  function nuevoManual(h, d0, d1) { const D = (h && h.defs) || DEFS, a = Math.min(d0, d1), b = Math.max(d0, d1);
    const e = { kind: 'ruts', d0: a, d1: Math.max(b, a + LARGO_MIN), D: D.D ?? DEFS.D, rw: D.rw ?? DEFS.rw, sep: D.sep ?? DEFS.sep, irr: D.irr ?? DEFS.irr, ramp: Math.min(15, (Math.max(b, a + LARGO_MIN) - a) / 3) };
    if ((D.k ?? 1) !== 1) e.k = D.k; return e; }
  const API = { DEFS, RANGO, LARGO_MIN, porDefecto, normalizar, esDefecto, efectivo, idAzar, idAB, Dk, aplicarOvr, barroK, rodadasZ, lista, quitar, reponer, ajustar, ponerLado, restablecer, nuevoManual };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.HUE = API;
})(typeof window !== 'undefined' ? window : globalThis);
