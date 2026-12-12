// ---------- RODADAS: huellas de muchas pasadas (proyecto de realismo, 10/12/2026) ----------
// Referencias de Lucas (10/12): camino de tierra rojiza con dos bandas compactadas y curvas de rally con muchas
// rodadas superpuestas (líneas interiores, exteriores, pasadas viejas medio borradas).
// Modelo: N pasadas de vehículos. Cada pasada es un par de ruedas (separación = trocha, parámetro editable) que sigue
// el camino con su propia línea: posición lateral base + ondulación lenta (40–200 m) + respuesta en las curvas
// (las que «cortan» van hacia adentro, las abiertas hacia afuera, anticipando con la curvatura suavizada).
// Cada pasada tiene antigüedad (intensidad) y continuidad (se debilita y desaparece por tramos).
// Todo sale de una semilla: mismo proyecto + misma semilla = mismas rodadas; otra semilla = otro patrón.
// Nada es ruido independiente por vértice: las líneas son curvas suaves por estación (cada ~step m).
// Uso: R = RODADAS.build({ dist, K, W, closed, seed, trafico, sep, perfilAt }); R.at(d, s) → { comp, lip, wet }.
//      R.passes: [{ c: Float32Array (centro lateral por estación), I: Float32Array (intensidad 0–1), principal }]
(function (G) {
  'use strict';
  const hashF = (a, b, s) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const vn1 = (x, s) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return hashF(i, 0, s) * (1 - t) + hashF(i + 1, 0, s) * t; };
  const rng = seed => { let st = (seed * 2654435761) >>> 0 || 1; return () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; }; };
  // perfiles por material: profundidad de la banda compactada y alto del material desplazado (m) con intensidad 1.
  // PROVISIONALES (estimados a ojo de las fotos de referencia, sin medición): ripio apenas marcado, barro hondo sin exagerar.
  // Cada perfil: prof (m, hundimiento de la banda con intensidad 1), labio (m, material desplazado al costado), ancho (m, medio
  // ancho de la banda de una rueda), mat (calco visual), sec (cuánto aparecen las pasadas secundarias), fis (true solo si cambia la
  // MALLA física; nunca toca agarre ni damping: eso es de surfaces.ini). PROVISIONALES: a ojo de las fotos de referencia, sin medición.
  const PERFIL = {
    asfalto:        { prof: 0,     labio: 0,     ancho: 0.17, mat: 'fade_rodada_asf',   sec: 0.6, fis: false }, // desgaste y suciedad: sin surcos ni piedras
    asfalto_mojado: { prof: 0,     labio: 0,     ancho: 0.17, mat: 'fade_rodada_asfm',  sec: 0.6, fis: false }, // zonas de rodadura más oscuras/brillantes
    ripio:          { prof: 0.010, labio: 0.005, ancho: 0.20, mat: 'fade_rodada',       sec: 1.0, fis: true },
    ripio_humedo:   { prof: 0.016, labio: 0.007, ancho: 0.21, mat: 'fade_rodada_h',     sec: 1.0, fis: true },
    pedregoso:      { prof: 0.006, labio: 0.004, ancho: 0.20, mat: 'fade_rodada',       sec: 0.8, fis: true },   // rígido: casi sin surco, polvo en la pasada
    tierra:         { prof: 0.016, labio: 0.007, ancho: 0.21, mat: 'fade_rodada_tierra', sec: 1.0, fis: true }, // 11/12: color de la tierra (foto), no del ripio
    tierra_humeda:  { prof: 0.026, labio: 0.010, ancho: 0.22, mat: 'fade_rodada_tierra_h',     sec: 1.0, fis: true },
    barro:          { prof: 0.065, labio: 0.026, ancho: 0.24, mat: 'fade_rodada_barro',     sec: 1.0, fis: true },
    nieve:          { prof: 0.030, labio: 0.020, ancho: 0.22, mat: 'fade_rodada_nieve', sec: 1.4, fis: true },   // nieve compactada y desplazada a los costados
    hielo:          { prof: 0,     labio: 0,     ancho: 0.20, mat: 'fade_rodada_hielo', sec: 0.7, fis: false },  // pulido por el tránsito: solo brillo, sin surcos
    // 11/12 (hielo fase 2): neumáticos con CLAVOS sobre hielo. Sin surco (prof 0): solo calco de perforaciones y rayas. El atlas
    // fade_rodada_clavos tiene 4 estados de maniobra × 2 edades (ver estadoClavos y clavosCanvas en app.js).
    hielo_clavos:   { prof: 0,     labio: 0,     ancho: 0.20, mat: 'fade_rodada_clavos', sec: 0.8, fis: false },
    ninguno:        { prof: 0,     labio: 0,     ancho: 0.20, mat: null,                sec: 0,   fis: false },
  };
  // clave de superficie (la misma de surfaces.ini) + humedad del tramo (0–1) → perfil. Sin nombres de pista ni coordenadas.
  // clavos (opcional): true → el piso ICE usa 'hielo_clavos'. Solo ICE: la capa de hielo calco (fade_hielo) sobre otros pisos es
  // por celdas y NO cambia el perfil (no se toca el relieve de esos pisos). 12/12: las marcas de clavos sobre esa capa las emite core.js
  // con las mismas pasadas, recortadas por la cobertura local (hieloAt); el perfil del piso de abajo sigue igual.
  function perfilDeClave(k, hum, clavos) {
    const h = hum || 0;
    if (!k) return 'ripio';
    if (k === 'ROAD') return h > 0.6 ? 'asfalto_mojado' : 'asfalto';
    if (k === 'WET') return 'asfalto_mojado';
    if (k === 'ICE') return clavos ? 'hielo_clavos' : 'hielo';
    if (k === 'SNOW' || k === 'POWDER') return 'nieve';
    if (k === 'MUD' || k === 'SOFT') return 'barro';
    if (k === 'CLAY') return h > 0.5 ? 'tierra_humeda' : 'tierra';
    if (k === 'ROCK') return 'pedregoso';
    if (/^STONY/.test(k)) return h > 0.6 ? 'ripio_humedo' : 'pedregoso';
    if (/^(GRAVEL|LOOSE|BANK|GRAVELN)/.test(k)) return h > 0.6 ? 'ripio_humedo' : 'ripio';
    return 'ninguno';
  }
  // estado de maniobra para el atlas de clavos, de la curvatura K (1/m) y la zona de frenada BZ (0–1) de ctxAt:
  // 0 recta · 1 curva leve · 2 curva fuerte · 3 frenada/aceleración. La curva fuerte manda (adentro de una curva cerrada BZ ya es 1).
  const ESTADOS_CLAVOS = ['recta', 'curva_leve', 'curva_fuerte', 'frenada'];
  function estadoClavos(K, BZ) {
    const k = Math.abs(+K || 0), b = +BZ || 0;
    if (k >= 1 / 45) return 2;
    if (b >= 0.3) return 3;   // BZ sube lineal en los 70 m previos a la curva cerrada: ≥ 0,3 ≈ últimos 30–45 m (y ~10 m de aceleración a la salida)
    if (k >= 1 / 200) return 1;
    return 0;
  }
  function smoothArr(a, r, closed) { const n = a.length, o = new Float32Array(n); if (r < 1) { o.set(a); return o; }
    for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -r; j <= r; j++) { let k = i + j; if (closed) k = ((k % n) + n) % n; else if (k < 0 || k >= n) continue; const ww = 1 - Math.abs(j) / (r + 1); s += a[k] * ww; w += ww; } o[i] = s / w; } return o; }

  function build(o) {
    const dist = o.dist, n = dist.length; if (!n) return null;
    const step = n > 1 ? (dist[n - 1] - dist[0]) / (n - 1) : 1, seed = (o.seed | 0) || 1, R = rng(seed * 31 + 7);
    const traf = Math.max(0, Math.min(2, o.trafico ?? 1)), sep = Math.max(1.1, Math.min(2.0, o.sep || 1.5)), margin = 0.15;
    const disp = Math.max(0, Math.min(2, o.dispersion ?? 1));
    // curvatura suavizada (los autos anticipan ~15 m) y medio ancho por estación
    const Ks = smoothArr(Float32Array.from(o.K), Math.max(1, Math.round(15 / step)), o.closed), HW = Float32Array.from(o.W, w => w / 2);
    const nSec = Math.max(0, Math.min(7, Math.round((o.secundarias ?? (1.5 + 3 * traf)))));
    const passes = [];
    for (let p = 0; p <= nSec; p++) {
      const principal = p === 0, sd = seed * 101 + p * 7919;
      const base = principal ? 0 : (R() * 2 - 1);                       // posición lateral preferida (−1 … 1 del espacio libre)
      const linea = principal ? -0.25 : (R() * 2 - 1);                   // >0 corta las curvas por adentro, <0 las abre (la principal, como hasta ahora, apenas hacia afuera)
      const lam = 40 + R() * 160, amp = principal ? 0.12 : 0.15 + 0.35 * R();
      const edad = principal ? 1 : 0.25 + 0.6 * R();                    // intensidad media (pasadas viejas más débiles)
      const cont = principal ? 0.08 : 0.25 + 0.45 * R();                 // cuánto del tramo NO se ve (continuidad)
      const c = new Float32Array(n), I = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const free = Math.max(0, HW[i] - sep / 2 - margin - (o.ancho || 0.2)); // cuánto se puede correr el par sin salir del camino
        const narrow = Math.min(1, free / 1.2);                                // camino angosto: menos dispersión
        const k = Ks[i], curveShift = Math.sign(k) * Math.min(1, Math.abs(k) * 40) * free * 0.85 * linea; // convención del núcleo: el lado de AFUERA tiene signo opuesto a K → adentro = signo de K
        let x = base * free * 0.7 * disp * narrow + curveShift * disp + (vn1(dist[i] / lam, sd) - 0.5) * 2 * amp * narrow;
        c[i] = Math.max(-free, Math.min(free, x));
        const vis = vn1(dist[i] / (25 + 60 * hashF(p, 1, seed)), sd + 3);       // tramos donde la pasada se borra
        const on = Math.max(0, Math.min(1, (vis - cont) / 0.18));
        I[i] = edad * on * (0.75 + 0.25 * vn1(dist[i] / 9, sd + 5));
      }
      let cc = smoothArr(c, Math.max(1, Math.round(6 / step)), o.closed), sepArr = null;
      // la principal sigue EXACTAMENTE la huella hundida y pintada de la máscara del piso (RGMASK.centros), si el llamador la pasa
      if (principal && typeof o.centrosAt === 'function') { sepArr = new Float32Array(n); for (let i = 0; i < n; i++) { const q = o.centrosAt(dist[i], HW[i]); cc[i] = (q[0] + q[1]) / 2; sepArr[i] = Math.abs(q[0] - q[1]); } }
      passes.push({ c: cc, sepArr, I, principal, edad, linea, ancho: (o.ancho || 0.2) * (0.85 + 0.35 * R()) });
    }
    const perfilAt = o.perfilAt || (() => 'ripio');
    const st = d => { const f = Math.max(0, Math.min(n - 1.0001, (d - dist[0]) / step)), i = Math.floor(f); return [i, f - i]; };
    const R0 = {
      passes, sep, step, n,
      // compactación (0–1, superpuesta), material desplazado (0–1) y profundidad/alto en metros para (d, s)
      // geo = true: versión para la MALLA (columnas cada ~0,35 m): banda más ancha y labio más ancho para que la malla no
      // registre un surco a medias según dónde caiga la rueda entre dos columnas (revisión independiente del 10/12)
      at(d, s, soloSecundarias, geo) {
        const [i, t] = st(d); let keep = 1, lip = 0;
        for (const P of passes) { const skipC = soloSecundarias && P.principal; // la principal ya la hunde RGMASK: acá solo aporta su labio
          const I = P.I[i] * (1 - t) + P.I[i + 1] * t; if (I < 0.02) continue; const c = P.c[i] * (1 - t) + P.c[i + 1] * t, wb = geo ? Math.max(P.ancho, 0.34) : P.ancho;
          const sp = P.sepArr ? P.sepArr[i] * (1 - t) + P.sepArr[i + 1] * t : sep, lw = geo ? 0.16 : 0.09, lo = geo ? 0.12 : 0.08;
          for (const ws of [-1, 1]) { const x = Math.abs(s - (c + ws * sp / 2));
            if (x < wb) { if (!skipC) { const u = x / wb, b = (1 - u * u) * (1 - u * u); keep *= 1 - I * b; } }
            else if (x < wb + lo + 2.5 * lw) { const u = (x - wb - lo) / lw; lip = Math.max(lip, I * Math.exp(-u * u)); } } }
        const comp = 1 - keep; return { comp, lip: lip * (1 - comp) };
      },
      // perfil en d; si perfilAt devuelve { a, b, t } (cambio de superficie), profundidad y labio se mezclan de a poco
      perfilMix(d) { const q = perfilAt(d); if (typeof q === 'string') { const P = PERFIL[q] || PERFIL.ninguno; return { nombre: q, prof: P.prof, labio: P.labio, P }; }
        const A = PERFIL[q.a] || PERFIL.ninguno, B = PERFIL[q.b] || PERFIL.ninguno, t = q.t || 0;
        return { nombre: t < 0.5 ? q.a : q.b, prof: A.prof * (1 - t) + B.prof * t, labio: A.labio * (1 - t) + B.labio * t, P: t < 0.5 ? A : B }; },
      perfil(d) { return this.perfilMix(d).P; },
      dz(d, s, soloSecundarias) { const M = this.perfilMix(d); if (!M.prof && !M.labio) return 0; const r = this.at(d, s, soloSecundarias, true);
        // 11/12 (prueba universal): el labio de una pasada pegada al borde levantaba hasta 1 cm la ÚLTIMA columna del camino, que
        // comparte vértices con la banquina (sin rodadas): escalón/raja en la unión. Se apaga en los últimos 35 cm.
        const [i, t] = st(d), hw = HW[i] * (1 - t) + HW[Math.min(n - 1, i + 1)] * t, e = Math.max(0, Math.min(1, (hw - Math.abs(s)) / 0.35));
        return (-M.prof * r.comp + M.labio * r.lip) * e; },
      sepAt(P, i) { return P.sepArr ? P.sepArr[i] : this.sep; },
    };
    return R0;
  }
  const API = { build, PERFIL, perfilDeClave, estadoClavos, ESTADOS_CLAVOS, current: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.RODADAS = API;
})(typeof window !== 'undefined' ? window : globalThis);
