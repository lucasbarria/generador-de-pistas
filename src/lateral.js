// ---------- EDICIÓN LATERAL (UX M2, 22/12/2026): lomos, baches y huellones de UN lado ----------
// Campos OPCIONALES de S.edits (sin ellos la edición es la de siempre y nada de este archivo entra en la cuenta):
//   bump / pothole:  lado 'L' | 'R' (sin lado = todo el ancho) · lat = centro a lo ancho (m desde el eje, + = izquierda) · w = ancho (m)
//                    · rot = giro (grados, ±60)
//   ruts:            lado 'L' | 'R' (una sola huella) · lat = centro de la huella (sin lat = ± la mitad de sep)
//   S.huellones.ovr[id]: lado y lat, lo mismo para un huellón automático.
//   serr (UX M4, serrucho): d0, d1 · h = amplitud (m, la mitad de valle a cresta) · onda = separación entre crestas (m) · ramp = entrada y salida (m)
//                    · lado 'L' | 'R' (sin lado = todo el ancho) · auto / curva / b0 / b1 / off: reemplaza a un serrucho automático (src/serrucho.js)
// Izquierda y derecha son SIEMPRE en el sentido de marcha (d creciente): s > 0 = izquierda, igual que section.side.
//
// REGLA DURA: con lado, el aporte es EXACTAMENTE 0 para todo s del otro lado, para el eje (s = 0) y para la primera celda de la malla del
// lado elegido (em, «zona del eje»: ~35 cm en una calzada de 7 m; la da core.js, ejeMuerto). Con esa celda quieta tampoco cambian las normales
// del eje ni las piedras y calcos que lo pisan. La transición va adentro del lado elegido: de 0 en em a la altura completa en
// transicion(e) m, y otra vez a 0 en el borde de la calzada (la banquina, la cuneta y el terreno no se mueven). No entra en offsetAt (que mueve el eje, y con él los dos costados y el terreno).
//
// Una sola fórmula z(d, s, hw, K): la usan la malla física (core.js, o.lateral), la altura que leen calcos y agua (meshH) y la vista previa.
// Puro (sin DOM ni azar global).
(function (G) {
  'use strict';
  const RANGO = { w: [0.6, 25], lat: [-12, 12], rot: [-60, 60] }, TR_MIN = 0.4, D2R = Math.PI / 180, LABIO = 0.16, EJE = 0.1 /* la huella no se acerca más que esto al eje */, SUELTO = 0.2;
  const fin = x => typeof x === 'number' && Number.isFinite(x), cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const ss = t => { t = t <= 0 ? 0 : t >= 1 ? 1 : t; return t * t * (3 - 2 * t); };
  // UX M4 · serrucho. La malla de la calzada tiene una fila cada 0,5 m: con menos de 1,5 m entre crestas (3 filas) la onda sale deformada
  const SERR = { h: [0.002, 0.06], onda: [1.5, 6], ramp: [1, 30], largo: [4, 2000] };
  const signo = e => e && e.lado === 'L' ? 1 : e && e.lado === 'R' ? -1 : 0;
  const esLomo = e => !!e && (e.kind === 'bump' || e.kind === 'pothole');
  // ¿la edición usa la forma 2D? Sin campos nuevos (o con lat / rot en 0 y nada más): no, sigue siendo la campana de siempre a todo el ancho
  const es2D = e => !!e && e.kind === 'serr' ? true : esLomo(e) ? !!(signo(e) || (fin(e.w) && e.w > 0) || (fin(e.lat) && e.lat !== 0) || (fin(e.rot) && e.rot !== 0)) : !!e && e.kind === 'ruts' && signo(e) !== 0;
  // ancho de la transición (m): crece con la altura para que la ladera no pase de ~45° (nunca más de media mitad de calzada)
  const transicion = (e, hw) => Math.min(Math.max(TR_MIN, 1.5 * Math.abs(e.h || 0)), 0.5 * hw);
  // lomo / bache 2D en u = d − e.d (m a lo largo) y s (m a lo ancho), con medio ancho de calzada hw
  // em (opcional) = zona del eje (m) que no se toca: ver arriba
  function zLomo(e, u, s, hw, em) {
    const sg = signo(e), as = Math.abs(s); if (!(hw > 0) || as >= hw || (sg && !(s * sg > 0))) return 0;
    const half = (e.len || 0) / 2; if (!(half > 0)) return 0;
    const w = fin(e.w) && e.w > 0 ? e.w : null; let c = fin(e.lat) ? e.lat : sg * hw / 2; c = sg > 0 ? cl(c, 0, hw) : sg < 0 ? cl(c, -hw, 0) : cl(c, -hw, hw);
    let du = u, dv = s - c; if (fin(e.rot) && e.rot) { const a = cl(e.rot, -60, 60) * D2R, C = Math.cos(a), S = Math.sin(a), v = s - c; du = u * C + v * S; dv = v * C - u * S; }
    if (Math.abs(du) >= half) return 0; const TR = transicion(e, hw);
    let z = 0.5 * (1 + Math.cos(Math.PI * du / half));
    // PHASE41 (proyectos nuevos, LATERAL.irregular): un pozo con ancho propio es un cuenco de contorno desparejo, no un rectángulo de esquinas marcadas
    if (w != null && e.kind === 'pothole' && API.irregular && API.irregular()) { const a = du / half, b = dv / (w / 2), t = Math.atan2(b, a), f = (Math.round((e.d || 0) * 10) % 628) / 100, q = (a * a + b * b) / (0.84 + 0.08 * Math.sin(2 * t + f) + 0.05 * Math.sin(3 * t + f * 1.7) + 0.03 * Math.sin(5 * t + f * 2.3)) ** 2; if (q >= 1) return 0; z = (1 - q) * (1 - q) * (1 + 0.6 * q); }
    else if (w != null) { const m = w / 2 - Math.abs(dv); if (m <= 0) return 0; z *= ss(m / Math.min(TR, w / 2)); }
    if (sg) z *= ss((as - (em || 0)) / TR);
    return (e.kind === 'pothole' ? -1 : 1) * (e.h || 0) * z * ss((hw - as) / TR);
  }
  // irregularidad de la huella: ruido de valor con hash entero (no usa la posición de la edición en la lista: borrar o agregar otra no la cambia)
  const h1 = (i, s) => { let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s | 0, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
  const vn1 = (x, s) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return h1(i, s) * (1 - t) + h1(i + 1, s) * t; };
  // sección de la huella en d: { m: centro (m desde el eje, positivo, hacia su lado), rw, D } o null. Mismas proporciones que RUTS.shape (entorno.js)
  function huella(e, d, hw, K, em) {
    const sg = signo(e); if (!sg || d <= e.d0 || d >= e.d1) return null; const R = Math.max(1, e.ramp ?? 15), w = ss(Math.min((d - e.d0) / R, (e.d1 - d) / R)), irr = e.irr ?? 0.4, sd = sg > 0 ? 31 : 47;
    const D = Math.min(0.4, (e.D ?? 0.14) * (e.k ?? 1)) * w * (1 + irr * (vn1(d / 6.5, sd) - 0.5) * 1.1), rw = (e.rw ?? 0.23) * (1 + irr * 0.25 * (vn1(d / 9, sd + 2) - 0.5));
    const lo = rw + LABIO + Math.max(EJE, em || 0), hi = hw - rw - LABIO - 0.04; if (!(D > 0) || hi < lo) return null; // calzada demasiado angosta para una huella de ese ancho
    const c = (fin(e.lat) ? Math.abs(e.lat) : (e.sep ?? 1.56) / 2) + irr * 0.07 * (vn1(d / 13, sd + 1) - 0.5) * 2 - sg * Math.sign(K || 0) * Math.min(0.3, Math.abs(K || 0) * 15); // en curva se corre hacia afuera, como los dos surcos
    return { m: cl(c, lo, hi), rw, D };
  }
  function zHuella(e, d, s, hw, K, em) {
    const sg = signo(e); if (!(s * sg > 0) || Math.abs(s) >= hw) return 0; const q = huella(e, d, hw, K, em); if (!q) return 0;
    const x = Math.abs(s * sg - q.m); if (x <= q.rw) { const t = x / q.rw; return -q.D * (1 - t * t); }
    return x < q.rw + LABIO ? q.D * 0.35 * Math.sin((x - q.rw) / LABIO * Math.PI) : 0;
  }
  // serrucho: la onda de RELIEF.at (app.js, zonas automáticas): seno a lo largo, con las crestas un poco oblicuas y corridas de a poco para que no
  // quede como una regla. Se mide desde e.d0: mover el tramo mueve las ondas con él. Se apaga en las puntas (ramp), en el borde y, con lado, hacia el eje.
  function zSerr(e, d, s, hw, em) {
    const L = e.d1 - e.d0, u = d - e.d0, as = Math.abs(s), sg = signo(e); if (e.off || !(L > 0) || !(u > 0 && u < L) || !(hw > 0) || as >= hw || (sg && !(s * sg > 0))) return 0;
    const R = Math.min(Math.max(0.5, e.ramp ?? 6), L / 2), TR = transicion(e, hw), z = (e.h || 0) * Math.sin(2 * Math.PI * u / Math.max(SERR.onda[0], e.onda || 1.5) + 2 * vn1(u / 20, 152) + 0.6 * s) * ss(Math.min(u, L - u) / R) * ss((hw - as) / TR);
    return sg ? z * ss((as - (em || 0)) / TR) : z;
  }
  // aporte de UNA edición (0 si no es 2D)
  const z1 = (e, d, s, hw, K, em) => !es2D(e) ? 0 : e.kind === 'serr' ? zSerr(e, d, s, hw, em) : e.kind === 'ruts' ? zHuella(e, d, s, hw, K, em) : zLomo(e, d - e.d, s, hw, em);
  // tramo [d0, d1] que puede tocar la edición (con el giro)
  function ext(e) {
    if (e.kind === 'ruts' || e.kind === 'serr') return [e.d0, e.d1]; const half = (e.len || 0) / 2, a = fin(e.rot) ? Math.abs(cl(e.rot, -60, 60)) * D2R : 0;
    const r = !a ? half : fin(e.w) && e.w > 0 ? half * Math.cos(a) + e.w / 2 * Math.sin(a) : (half + 25 * Math.sin(a)) / Math.cos(a); return [e.d - r, e.d + r];
  }
  const CAMPOS = ['kind', 'lado', 'd', 'h', 'len', 'lat', 'w', 'rot', 'd0', 'd1', 'D', 'rw', 'sep', 'irr', 'ramp', 'k', 'onda'];
  // conjunto de ediciones laterales de una cuenta. extra = huellones automáticos con lado (mismos campos que una edición 'ruts').
  // null = no hay ninguna (el núcleo y la app siguen exactamente por el camino de siempre).
  function crear(edits, extra) {
    const L = [...(edits || []), ...(extra || [])].filter(e => es2D(e) && !(e.kind === 'serr' && e.off)).map(e => { const q = {}; for (const k of CAMPOS) if (e[k] != null) q[k] = e[k]; const [a, b] = ext(e); return { e: q, a, b, sg: signo(e) }; });
    if (!L.length) return null; let dU = NaN, aU = null;
    const en = d => { if (d === dU) return aU; dU = d; aU = null; for (const q of L) if (d > q.a && d < q.b) (aU || (aU = [])).push(q); return aU; };
    const z = (d, s, hw, K, em) => { const A = en(d); if (!A) return 0; let t = 0; for (const q of A) t += q.e.kind === 'ruts' ? zHuella(q.e, d, s, hw, K, em) : q.e.kind === 'serr' ? zSerr(q.e, d, s, hw, em) : zLomo(q.e, d - q.e.d, s, hw, em); return t; };
    // posiciones a lo ancho que la malla necesita en d (con signo, por prioridad): fondo, bordes y labios de la huella (cinco: las demás columnas quedan para el relieve del resto de la mitad); bordes de un lomo con ancho
    const cols = (d, hw, K, em) => { const A = en(d); if (!A) return null; const out = [];
      for (const q of A) if (q.e.kind === 'ruts') { const r = huella(q.e, d, hw, K, em); if (r) for (const x of [0, -r.rw, r.rw, -(r.rw + LABIO / 2), r.rw + LABIO / 2]) out.push(q.sg * (r.m + x)); }
      for (const q of A) if (q.e.kind !== 'ruts' && fin(q.e.w) && q.e.w > 0 && !q.e.rot) { const w2 = q.e.w / 2, b = Math.min(transicion(q.e, hw), w2), c = fin(q.e.lat) ? q.e.lat : q.sg * hw / 2; for (const x of b < w2 ? [w2 - b, b - w2, w2, -w2] : [0, w2, -w2]) { const s = c + x; if (!q.sg || s * q.sg > 0) out.push(s); } }
      return out.length ? out : null; };
    // superficie de la celda: 'T' fondo de huella (firme), 'L' labio (ripio suelto), null = la que tenía
    const clase = (d, s, hw, K, em) => { const A = en(d); if (!A) return null; for (const q of A) { if (q.e.kind !== 'ruts' || !(s * q.sg > 0)) continue; const r = huella(q.e, d, hw, K, em); if (!r || r.D < 0.01) continue; const x = Math.abs(s * q.sg - r.m); if (x < r.rw) return 'T'; if (x < r.rw + SUELTO) return 'L'; } return null; };
    return { n: L.length, z, cols, clase, columnas,
      toca: (a, b) => L.some(q => q.b > a && q.a < b),
      lados: (a, b) => { let k = 0; for (const q of L) if (q.b > a && q.a < b) k |= q.sg > 0 ? 1 : q.sg < 0 ? 2 : 3; return k; }, // 1 = izquierda, 2 = derecha
      firma: (d, p) => { const A = L.filter(q => q.b > d - p && q.a < d + p); return A.length ? JSON.stringify(A.map(q => q.e)) : null; },
      todo: () => JSON.stringify(L.map(q => q.e)) };
  }
  // mueve columnas de la calzada (s ordenadas, sin tocar las puntas, la del eje ni sus dos vecinas) a las posiciones pedidas, cada una DENTRO de su lado: el
  // otro lado queda con los mismos números. Las que no se piden se reparten entre las vecinas en la misma proporción que tenían.
  function columnas(S0, pedidas) {
    if (!pedidas) return S0; const n = S0.length, eje = S0.findIndex(s => Math.abs(s) < 1e-9); if (eje < 0) return S0; let out = null;
    for (const [i0, i1] of [[0, eje - 1], [eje + 1, n - 1]]) { const N = i1 - i0 - 1, a = S0[i0], b = S0[i1]; if (N < 1) continue; const P = [];
      for (const s of pedidas) { if (P.length >= N) break; if (s > a + 0.03 && s < b - 0.03 && P.every(q => Math.abs(q - s) >= 0.03)) P.push(s); }
      if (!P.length) continue; P.sort((x, y) => x - y);
      // asignación creciente que menos mueve las columnas
      const M = P.length, C = [], B = []; for (let p = 0; p < M; p++) { C.push(new Float64Array(N).fill(Infinity)); B.push(new Int32Array(N)); let mj = -1, mv = p ? Infinity : 0;
        for (let k = p; k <= N - M + p; k++) { if (p && C[p - 1][k - 1] < mv) { mv = C[p - 1][k - 1]; mj = k - 1; } C[p][k] = mv + Math.abs(S0[i0 + 1 + k] - P[p]); B[p][k] = mj; } }
      let k = 0; for (let q = 0; q < N; q++) if (C[M - 1][q] < C[M - 1][k]) k = q; const fijo = [[i0, a]]; const F = []; for (let p = M - 1; p >= 0; p--) { F.unshift([i0 + 1 + k, P[p]]); k = B[p][k]; } fijo.push(...F, [i1, b]);
      out = out || S0.slice(); for (let f = 0; f + 1 < fijo.length; f++) { const [ja, sa] = fijo[f], [jb, sb] = fijo[f + 1], wa = S0[ja], wb = S0[jb]; if (ja !== i0) out[ja] = sa; for (let j = ja + 1; j < jb; j++) out[j] = sa + (sb - sa) * (S0[j] - wa) / (wb - wa); } }
    return out || S0;
  }
  const NOMBRE = { L: 'izquierda', R: 'derecha' };
  // valida los campos nuevos de una edición (proyecto abierto o panel): motivo de rechazo o null
  function motivo(e) {
    if (e.lado != null && e.lado !== 'L' && e.lado !== 'R') return `lado desconocido "${String(e.lado).slice(0, 20)}"`;
    if (e.kind === 'serr') { for (const k of ['h', 'onda']) if (!fin(e[k]) || e[k] < SERR[k][0] || e[k] > SERR[k][1]) return `${k} fuera de rango (${e[k]})`; if (e.ramp != null && !(e.ramp >= SERR.ramp[0] && e.ramp <= SERR.ramp[1])) return `ramp fuera de rango (${e.ramp})`; if (e.auto != null && e.auto !== 'f') return 'serrucho automático desconocido'; if (e.auto === 'f' && !fin(e.curva)) return 'falta la curva'; }
    for (const k of ['lat', 'rot']) if (e[k] != null && (!fin(e[k]) || e[k] < RANGO[k][0] || e[k] > RANGO[k][1])) return `${k} fuera de rango (${e[k]})`;
    return null;
  }
  // cambia el lado de una edición (null = todo el ancho). El corrimiento se espeja si cambia de lado; sin lado se borran los campos nuevos.
  function ponerLado(e, lado) {
    const sg = lado === 'L' ? 1 : lado === 'R' ? -1 : 0; if (!sg) { delete e.lado; delete e.lat; delete e.w; delete e.rot; return e; }
    e.lado = lado; if (fin(e.lat)) e.lat = sg * Math.abs(e.lat); return e;
  }
  const API = { RANGO, SERR, TR_MIN, NOMBRE, signo, es2D, transicion, z1, ext, huella, crear, columnas, motivo, ponerLado };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.LATERAL = API;
})(typeof window !== 'undefined' ? window : globalThis);
