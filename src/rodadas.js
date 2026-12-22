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
    // 12/12 (volumen, foto f104cbb4 de Lucas): surcos hondos de rally muy usado con lomos de barro removido. VISUAL vs FÍSICO separados:
    // prof/labio = malla VISIBLE (piel fina OBJECTS_BARRO_SURCO de core.js); profFis/labioFis = malla FÍSICA (invisible en el MUD), más
    // moderada para que la rueda no caiga en un surco de 13 cm hasta probarlo manejando. prin/prinFis: cuánto se hunde además la pasada
    // PRINCIPAL (visual/física) sobre la rodera de RGMASK (≤ 3 cm), que antes era todo su hundimiento. Los valores vigentes (visual y
    // física) están en la tabla generada por tools/tabla_huellas.js (HUE-11; el cálculo viejo de 6,5/13 cm quedó superado): la diferencia la llena en buena parte el agua del fondo (aguaBarro). irr:
    // irregularidad (ancho, hondura, labio y grumos a lo largo), solo en lo visual. PROVISIONALES: a ojo de la foto, sin medición.
    barro:          { prof: 0.17, profFis: 0.09, labio: 0.1, labioFis: 0.04, /* 13/12 HUE-01: surco físico + labio ≤ 0,15 m con cualquier tránsito (×1,2 en app.js, acotado a ×1 en la física) y la rodera (≤ 3 cm) */ ancho: 0.26, prin: 0.9, prinFis: 0.8, secK: 1.8, /* 13/12 (Lucas: "deberían notarse bastante los huellones" y "varios huellones"): física 13 cm / labio 6 cm, secundarias ×1,8 */ irr: 1, mat: 'fade_rodada_barro',     sec: 1.0, fis: true },
    nieve:          { prof: 0.030, labio: 0.020, ancho: 0.22, mat: 'fade_rodada_nieve', sec: 1.4, fis: true, calco: 1.25 },   // nieve compactada y desplazada a los costados. calco (12/12): la cinta del calco es 1,25× más ancha que la banda para que entren los grumos de nieve desplazada (nieveAtlas)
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
    if (k === 'MUD' || k === 'MUDDEEP' || k === 'SOFT') return 'barro'; // M3-FIS: MUDDEEP (fondo de las huellas del barro) es barro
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

  // SUP-07: peso del piso NUEVO (b) en una transición con t ∈ [0,1] (smoothstep de perfilAt). Se vuelve a la coordenada lineal de
  // la rampa (u), se le suma un corrimiento irregular según la posición lateral s (borde no recto) y se funde en ±FUNDIDO.
  const FUNDIDO = 0.2, BORDE = 0.12;
  function pesoTransicion(t, d, s, seed) {
    const tc = Math.max(0, Math.min(1, t)), u = 0.5 - Math.sin(Math.asin(1 - 2 * tc) / 3); // inversa de 3u² − 2u³
    const j = BORDE * ((vn1(s / 0.9 + d / 40, seed + 77) - 0.5) * 1.6 + (vn1(s / 0.31 + d / 13, seed + 78) - 0.5) * 0.6);
    const x = Math.max(0, Math.min(1, (u + j - 0.5 + FUNDIDO) / (2 * FUNDIDO))); return x * x * (3 - 2 * x);
  }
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
    // 12/12 (Lucas: "varias pasadas, aleatorio; en curvas más, y en las cerradas alguna que se vaya afuera al pasto y vuelva").
    // (a) PASADAS DE CURVA: solo aparecen en las curvas (ventana por |curvatura| suavizada ±30 m, así cubren entrada y salida),
    //     con líneas más dispersas (cortan o abren más que las secundarias). Hunden la malla igual que una secundaria.
    // (b) SALIDAS: en curvas cerradas (radio < ~50 m), con probabilidad según el tráfico, una pasada se abre y la rueda de
    //     afuera sale 0,3–1,7 m del borde (a la banquina/pasto) y vuelve; a veces corta por adentro. Solo VISUAL (soloVisual:
    //     no toca la malla física del camino). fueraMax(i, lado) (opcional, del núcleo) limita cuánto se puede salir sin caer a
    //     la cuneta ni trepar el talud. Todo sale de la misma semilla (otra RNG: no cambia las pasadas de arriba).
    const RC0 = rng(seed * 53 + 19), RC = RC0, KsW = smoothArr(Float32Array.from(o.K), Math.max(1, Math.round(30 / step)), o.closed);
    const ssf = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
    const nCur = o.curvas === false ? 0 : Math.max(0, Math.min(6, Math.round(1.5 + 2.5 * traf)));
    for (let q = 0; q < nCur; q++) {
      const sd = seed * 211 + q * 6151, base = RC() * 2 - 1, linea = (RC() * 2 - 1) * 1.3, lam = 14 + RC() * 26, amp = 0.5 + 0.6 * RC(), /* test341: con lam 30–120 m y amp 0,25–0,65 las pasadas de curva iban paralelas (horquilla de hielo = disco de vinilo); ahora serpentean y se cruzan */ edad = 0.2 + 0.6 * RC(), cont = 0.1 + 0.35 * RC(), kMin = 0.004 + 0.008 * RC();
      const c = new Float32Array(n), I = new Float32Array(n);
      for (let i = 0; i < n; i++) { const free = Math.max(0, HW[i] - sep / 2 - margin - (o.ancho || 0.2)), narrow = Math.min(1, free / 1.2), k = Ks[i];
        const x = base * free * 0.8 * disp * narrow + Math.sign(k) * Math.min(1, Math.abs(k) * 45) * free * linea * disp + (vn1(dist[i] / lam, sd) - 0.5) * 2 * amp * narrow;
        c[i] = Math.max(-free, Math.min(free, x));
        const on = Math.max(0, Math.min(1, (vn1(dist[i] / (20 + 40 * hashF(q, 2, seed)), sd + 3) - cont) / 0.18));
        I[i] = edad * on * ssf(kMin, kMin * 3, Math.abs(KsW[i])) * (0.75 + 0.25 * vn1(dist[i] / 9, sd + 5)); }
      passes.push({ c: smoothArr(c, Math.max(1, Math.round(5 / step)), o.closed), sepArr: null, I, principal: false, curva: true, edad, linea, ancho: (o.ancho || 0.2) * (0.85 + 0.35 * RC()) });
    }
    const pExc = o.salidas === false ? 0 : Math.min(0.85, 0.3 + 0.3 * traf), KT = 0.02, sepMin = Math.round(60 / step);
    let ult = -1e9;
    // M8-C2 (20/12/2026, arquitectura 2 del núcleo, solo proyectos nuevos): o.salidasLocales → cada pico decide solo con sus vecinos
    // (el más marcado a ±sepMin; empate: el primero) y sortea con su propia semilla (semilla + distancia del pico redondeada a 10 m).
    // Agregar o quitar una curva cambia solo sus salidas (antes: una sola secuencia al azar para todo el recorrido).
    const LOC = !!o.salidasLocales, esPico = i => { const a = Math.abs(Ks[i]); return a >= KT && a >= Math.abs(Ks[i - 1]) && a >= Math.abs(Ks[i + 1]); };
    for (let i = 1; i < n - 1; i++) { const a = Math.abs(Ks[i]); if (a < KT || a < Math.abs(Ks[i - 1]) || a < Math.abs(Ks[i + 1])) continue;
      let RC = RC0; if (LOC) { let gana = true; for (let j = Math.max(1, i - sepMin + 1); j <= Math.min(n - 2, i + sepMin - 1) && gana; j++) if (j !== i && esPico(j)) { const b = Math.abs(Ks[j]); if (b > a || (b === a && j < i)) gana = false; }
        if (!gana) continue; const sp = ((Math.imul((seed * 53 + 19) | 0, 0x9e3779b1) ^ Math.imul(Math.round(dist[i] / 10) + 1, 0x85ebca6b)) >>> 0) % 1000003 + 1; RC = rng(sp); }
      else { if (i - ult < sepMin) continue; ult = i; }
      if (RC() >= pExc) continue;
      const afuera = RC() < 0.8, lado = (afuera ? -1 : 1) * Math.sign(Ks[i]); // convención del núcleo: adentro = signo de K
      const dA = dist[i] + (afuera ? 4 + 14 * RC() : -6 + 8 * RC()), Lx = 10 + 22 * RC(), out = afuera ? 0.3 + 1.4 * RC() : 0.2 + 0.6 * RC(), edad = 0.45 + 0.45 * RC(), sd = seed * 307 + i;
      const c = new Float32Array(n), I = new Float32Array(n);
      for (let j = 0; j < n; j++) { const u = (dist[j] - dA) / Lx, w = Math.abs(u) < 1 ? Math.pow(Math.cos(u * Math.PI / 2), 2) : 0, wI = ssf(Lx + 18, Lx, Math.abs(dist[j] - dA));
        const free = Math.max(0, HW[j] - sep / 2 - margin - (o.ancho || 0.2)), cB = Math.max(-free, Math.min(free, Math.sign(Ks[j]) * Math.min(1, Math.abs(Ks[j]) * 45) * free * (afuera ? -0.9 : 0.9)));
        const fm = typeof o.fueraMax === 'function' ? Math.max(0, Math.min(out, o.fueraMax(j, lado))) : out;
        c[j] = cB * (1 - w) + lado * (HW[j] + fm - sep / 2) * w;
        I[j] = edad * wI * (0.8 + 0.2 * vn1(dist[j] / 6, sd)); }
      passes.push({ c: smoothArr(c, Math.max(1, Math.round(3 / step)), o.closed), sepArr: null, I, principal: false, salida: true, soloVisual: true, lado, edad, linea: afuera ? -1 : 1, ancho: (o.ancho || 0.2) * (0.95 + 0.3 * RC()) });
    }
    const perfilAt = o.perfilAt || (() => 'ripio');
    const st = d => { const f = Math.max(0, Math.min(n - 1.0001, (d - dist[0]) / step)), i = Math.floor(f); return [i, f - i]; };
    const R0 = {
      passes, sep, step, n,
      // compactación (0–1, superpuesta), material desplazado (0–1) y profundidad/alto en metros para (d, s)
      // geo = true: versión para la MALLA (columnas cada ~0,35 m): banda más ancha y labio más ancho para que la malla no
      // registre un surco a medias según dónde caiga la rueda entre dos columnas (revisión independiente del 10/12)
      // pPrin (12/12, opcional): peso del hundimiento de la principal cuando soloSecundarias (0 = como siempre: la hunde RGMASK).
      // irr (12/12, opcional, 0–1): irregularidad a lo largo por rueda (ancho y hondura del surco, alto, ancho y distancia del labio)
      // y grumos en el labio. La hondura solo se ACHICA (factor ≤ 1): nunca más hondo que el perfil.
      at(d, s, soloSecundarias, geo, pPrin, irr, secK) {
        const [i, t] = st(d); let keep = 1, lip = 0; const J = irr > 0 ? irr : 0;
        for (let pi = 0; pi < passes.length; pi++) { const P = passes[pi], wP = soloSecundarias && P.principal ? (pPrin || 0) : 1; // la principal ya la hunde RGMASK: acá solo aporta su labio
          if (P.soloVisual) continue; // salidas al pasto: solo calco, no hunden la malla
          const I0 = P.I[i] * (1 - t) + P.I[i + 1] * t; if (I0 < 0.02) continue; const I = P.principal || !secK || P.curva || P.salida ? I0 : Math.min(1, I0 * secK); /* HUE-09: el ×secK no se aplica a pasadas de curva ni salidas */ /* 13/12: en barro las secundarias también son huellones */ const c = P.c[i] * (1 - t) + P.c[i + 1] * t;
          const sp = P.sepArr ? P.sepArr[i] * (1 - t) + P.sepArr[i + 1] * t : sep;
          for (const ws of [-1, 1]) { const x0 = s - (c + ws * sp / 2), x = Math.abs(x0);
            let wb = geo ? Math.max(P.ancho, 0.34) : P.ancho, lw = geo ? 0.16 : 0.09, lo = geo ? 0.12 : 0.08, fD = 1, fL = 1;
            if (J) { const k = pi * 2 + (ws > 0 ? 1 : 0) + (x0 > 0 ? 17 : 0), sk = seed + 900 + k * 13; // cada rueda y cada costado con su ruido
              wb *= 1 + J * 0.22 * (vn1(d / 2.1, sk) - 0.5) + J * 0.08 * (vn1(d / 0.55, sk + 1) - 0.5);           // borde desmoronado
              fD = 1 - J * 0.3 * vn1(d / 3.3, sk + 2);                                                              // hondura despareja (≤ 1)
              lo *= 1 + J * 0.6 * (vn1(d / 1.7, sk + 3) - 0.5); lw *= 1 + J * 0.5 * (vn1(d / 2.6, sk + 4) - 0.5);    // lomo más cerca/lejos, más ancho/angosto
              const g = 0.55 * vn1(d / 0.38 + x * 2.6, sk + 5) + 0.45 * vn1(d / 0.21 + x * 5.3, sk + 6);              // grumos (~0,2–0,4 m)
              fL = (0.55 + 0.75 * vn1(d / 2.2, sk + 7)) * (1 + J * 0.7 * (g - 0.5)); }
            if (x < wb) { if (wP > 0) { const u = x / wb, b = (1 - u * u) * (1 - u * u); keep *= 1 - I * b * wP * fD; } }
            else if (x < wb + lo + 2.5 * lw) { const u = (x - wb - lo) / lw; lip = Math.max(lip, I * fL * Math.exp(-u * u)); } } }
        const comp = 1 - keep; return { comp, lip: lip * (1 - comp) };
      },
      // perfil en d; si perfilAt devuelve { a, b, t } (cambio de superficie), profundidad y labio se mezclan de a poco
      // 12/12: además de prof/labio (visual) mezcla profFis/labioFis (física; sin dato = igual a la visual), prin e irr
      perfilMix(d) { const q = perfilAt(d), ext = P => ({ prof: P.prof, labio: P.labio, profFis: P.profFis ?? P.prof, labioFis: P.labioFis ?? P.labio, prin: P.prin || 0, prinFis: P.prinFis || 0, irr: P.irr || 0, secK: P.secK || 1 });
        if (typeof q === 'string') { const P = PERFIL[q] || PERFIL.ninguno; return { nombre: q, ...ext(P), P }; }
        const A = PERFIL[q.a] || PERFIL.ninguno, B = PERFIL[q.b] || PERFIL.ninguno, t = q.t || 0, a = ext(A), b = ext(B), o = { nombre: t < 0.5 ? q.a : q.b, P: t < 0.5 ? A : B };
        for (const k of Object.keys(a)) o[k] = a[k] * (1 - t) + b[k] * t; return o; },
      perfil(d) { return this.perfilMix(d).P; },
      // M3-HUE (15/12): peso (0–1) del perfil `nombre` en d (1 dentro del piso, rampa en el cambio de piso). Lo usa HUE.rodadasZ para
      // escalar solo los huellones del barro; no cambia ninguna otra cuenta.
      pesoPerfil(d, nombre) { const q = perfilAt(d); if (typeof q === 'string') return q === nombre ? 1 : 0; const t = q.t || 0; return (q.a === nombre ? 1 - t : 0) + (q.b === nombre ? t : 0); },
      // SUP-07 (13/12): calco de rodada en un cambio de piso. Antes perfil(d) cambiaba de calco de golpe en t = 0,5: una línea
      // recta a lo ancho y, como cada estación tiene UN solo dueño, el tramo entre la última estación del calco viejo y la primera
      // del nuevo quedaba sin huella (medido: ripio hasta 298 m, barro desde 300 m). calcoPesos(d, s) da el peso (0–1) de cada
      // calco en (d, s): los dos se superponen en un fundido de unos metros (FUNDIDO, en fracción de la rampa de perfilAt, que en
      // core.js es de 16 m → ±3,2 m) con un borde irregular a lo ancho (BORDE, ±2 m, ruido suave por s y d con la semilla).
      // Los pesos suman 1 si los dos pisos tienen calco (sin hueco); si uno no tiene (asfalto→«ninguno») la huella se desvanece.
      // Pensado para recortar el ancho de cada cinta por su peso (como el recorte por cobertura del hielo en core.js).
      calcoPesos(d, s) { const q = perfilAt(d), out = {};
        if (typeof q === 'string') { const m = (PERFIL[q] || PERFIL.ninguno).mat; if (m) out[m] = 1; return out; }
        const A = (PERFIL[q.a] || PERFIL.ninguno).mat, B = (PERFIL[q.b] || PERFIL.ninguno).mat, wB = pesoTransicion(q.t || 0, d, s || 0, seed);
        if (A) out[A] = (out[A] || 0) + 1 - wB; if (B) out[B] = (out[B] || 0) + wB; return out; },
      calcoPeso(mat, d, s) { const w = this.calcoPesos(d, s)[mat]; return w > 0 ? w : 0; },
      // vis (12/12): false/undefined = malla FÍSICA (profFis/labioFis, principal con prinFis, sin irregularidad);
      // true = malla VISIBLE (prof/labio, principal con prin, irregularidad irr). Sin profFis en el perfil las dos coinciden
      // salvo prin/irr (solo barro los trae).
      dz(d, s, soloSecundarias, vis) { const M = this.perfilMix(d), pf = vis ? M.prof : M.profFis, lb = vis ? M.labio : M.labioFis; if (!pf && !lb) return 0;
        const r = this.at(d, s, soloSecundarias, true, vis ? M.prin : M.prinFis, vis ? M.irr : 0, M.secK);
        // 11/12 (prueba universal): el labio de una pasada pegada al borde levantaba hasta 1 cm la ÚLTIMA columna del camino, que
        // comparte vértices con la banquina (sin rodadas): escalón/raja en la unión. Se apaga en los últimos 35 cm.
        const [i, t] = st(d), hw = HW[i] * (1 - t) + HW[Math.min(n - 1, i + 1)] * t, e = Math.max(0, Math.min(1, (hw - Math.abs(s)) / 0.35));
        return (-pf * r.comp + lb * r.lip) * e; },
      sepAt(P, i) { return P.sepArr ? P.sepArr[i] : this.sep; },
    };
    return R0;
  }
  // 12/12 NIEVE (foto de referencia de Lucas: dos surcos con el dibujo fino del neumático, nieve removida en grumos con sombra
  // gris azulada a los costados y nieve lisa entre las huellas). Atlas RGBA del calco fade_rodada_nieve, puro (sin canvas: lo usan
  // app.js y los tests). Mismas medidas que las otras rodadas: W×H con columnas de CW px; v = metros / 6 (periódico en v), u = ancho
  // de la cinta (≈ 0,5–1 m; el surco ocupa el centro, |u−0,5| < ~0,27, y los grumos el resto).
  // Columna j ≥ 1: pasada de antigüedad j/7 (7 = principal). Columna 0: la principal en zona de frenada (core.js con ctxAt BZ):
  // igual a la 7 + manchones chicos de hielo expuesto (gris oscuro con destellos), nada más.
  // Capas: (1) nieve compactada: lisa, apenas más gris azulada, con chevrones finos (3 cm) que aparecen y se borran por tramos;
  // (2) pared del surco: sombra azulada fina de un lado, borde claro del otro; (3) nieve desplazada: grumos con relieve horneado
  // (lado iluminado claro, lado en sombra gris azulado), densos junto al surco y sueltos hacia afuera; (4) lo demás alfa 0.
  // Ancho, posición, intensidad y dibujo varían a lo largo con ruido periódico suave; el borde lleva además ruido fino.
  // Pensado para mezcla real (blend 1 en el KN5, ver writeMats): alfa continuo y bajo (≤ ~0,6), sin depender del corte en 0,5.
  function nieveAtlas(W, H, CW) {
    W = W || 512; H = H || 2048; CW = CW || 64; const NC = Math.round(W / CW), d = new Uint8ClampedArray(W * H * 4);
    const hs = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (u, v, gx, gy, s) => { const X = u * gx, Y = v * gy, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), w = q => ((q % gy) + gy) % gy;
      return (hs(i, w(j), s) * (1 - sa) + hs(i + 1, w(j), s) * sa) * (1 - sb) + (hs(i, w(j + 1), s) * (1 - sa) + hs(i + 1, w(j + 1), s) * sa) * sb; };
    const v1 = (v, g, s) => vn(0.5, v, 1, g, s); // ruido solo a lo largo (periódico en el tile)
    const ss = (a, b, t) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
    const SN = [132, 134, 138];                  // nieve de base (nieveMix, media ~132): referencia de los colores de abajo
    const CMP = [72, 80, 100];                   // compactada: más gris y azulada (test328: [110,116,132] no se veía; test330: [92,100,120] seguía tenue)
    const SHD = [46, 58, 90], LIT = [186, 188, 192], ICE = [56, 62, 74];
    // alto de los grumos (para el relieve horneado): dos escalas, celdas ~4–8 cm
    const lump = (u, v, s) => 0.5 * vn(u, v, 9, 100, s) + 0.32 * vn(u, v, 20, 230, s + 1) + 0.18 * vn(u, v, 40, 470, s + 2);
    for (let col = 0; col < NC; col++) {
      const lvl = col === 0 ? 1 : col / 7, ice = col === 0, sd = 11 + (col === 0 ? 7 : col) * 17; // col 0 comparte la semilla de la 7: mismo surco, sin corte al cambiar
      const fL = 0.35 + 0.65 * Math.pow(lvl, 0.8); // test331: las columnas suaves casi no se veían
      for (let py = 0; py < H; py++) { const v = (py + 0.5) / H;
        // a lo largo: medio ancho del surco, corrimiento lateral, intensidad (huella más o menos pisada) y presencia del dibujo
        const hw = 0.25 + 0.09 * (v1(v, 5, sd) - 0.5) + 0.05 * (v1(v, 13, sd + 1) - 0.5), off = 0.05 * (v1(v, 7, sd + 2) - 0.5) + 0.015 * (v1(v, 41, sd + 3) - 0.5);
        const I = 0.4 + 0.6 * ss(0.15, 0.85, v1(v, 4, sd + 4) * 0.7 + v1(v, 17, sd + 5) * 0.3);
        const trd = ss(0.35, 0.7, v1(v, 9, sd + 6) * 0.65 + v1(v, 31, sd + 7) * 0.35) * (0.35 + 0.65 * lvl);
        const ext = 0.10 + 0.14 * v1(v, 6, sd + 8) + 0.05 * (v1(v, 29, sd + 9) - 0.5);   // hasta dónde llega la nieve desplazada (en u)
        const tph = 0.25 * (v1(v, 3, sd + 10) - 0.5);                                   // fase lenta del dibujo (no exactamente regular)
        for (let px = 0; px < CW; px++) { const u = (px + 0.5) / CW, o = (py * W + col * CW + px) * 4, x = u - 0.5 - off, ax = Math.abs(x);
          const sg = x < 0 ? 0 : 50, jit = 0.05 * (v1(v, 70, sd + 11 + sg) - 0.5) + 0.035 * (vn(u, v, 10, 260, sd + 12 + sg) - 0.5) + 0.02 * (vn(u, v, 24, 520, sd + 13 + sg) - 0.5); // borde irregular (cada lado con su ruido)
          const e = ax - hw + jit;                                                        // < 0 dentro del surco
          const cz = 1 - ss(-0.03, 0.015, e);                                            // nieve compactada (borde suave e irregular)
          const t = ax / hw;
          let R = CMP[0], G = CMP[1], B = CMP[2], a = 0;
          // (1) compactada: lisa, grano muy bajo, chevrones finos que son ranuras (oscuras) con canto claro (relieve horneado)
          const lf = 1 + 0.035 * (vn(u, v, 6, 90, sd + 13) - 0.5) + 0.02 * (vn(u, v, 40, 900, sd + 14) - 0.5);
          let tr = 0; if (t < 0.9) { const ph = v * 200 + 1.1 * t + tph + 0.08 * (vn(u, v, 3, 60, sd + 15) - 0.5), f = ph - Math.floor(ph); // 6 m / 200 = 3 cm
            tr = (ss(0.0, 0.08, f) - ss(0.2, 0.3, f)) - 0.5 * (ss(0.3, 0.36, f) - ss(0.42, 0.5, f)); tr *= trd * (1 - ss(0.7, 0.9, t)); }
          const kC = lf * (1 - 0.07 * tr);
          R *= kC; G *= kC; B *= kC;
          a = cz * I * fL * (0.8 + 0.12 * (vn(u, v, 4, 40, sd + 16) - 0.5)) * (1 + 0.15 * Math.abs(tr)); // alto: tapa el grano de la nieve de abajo (la compactada es LISA)
          // nieve suelta caída dentro del surco: granos claros dispersos (más hacia los bordes)
          const fall = ss(0.8, 0.9, vn(u, v, 20, 400, sd + 17)) * cz * (0.3 + 0.7 * ss(0.4, 0.95, t)) * I;
          if (fall > 0) { const k = 0.6 * fall; R = R + (LIT[0] - R) * k; G = G + (LIT[1] - G) * k; B = B + (LIT[2] - B) * k; }
          // (2) pared del surco: sombra azulada del lado x < 0, canto claro del lado x > 0 (luz rasante de un lado)
          const wall = Math.exp(-Math.pow((e + 0.012) / 0.026, 2)) * I * fL;
          if (x < 0) { const w = 0.75 * wall; R = R + (SHD[0] - R) * w; G = G + (SHD[1] - G) * w; B = B + (SHD[2] - B) * w; a = Math.max(a, 0.75 * wall); }
          else { const w = 0.5 * wall; R = R + (LIT[0] - R) * w; G = G + (LIT[1] - G) * w; B = B + (LIT[2] - B) * w; a = Math.max(a, 0.5 * wall); }
          // (3) nieve desplazada: grumos con relieve (luz de −u, +v), densos junto al surco, sueltos hacia afuera
          if (e > -0.01) { const q = Math.max(0, e) / ext, dens = Math.exp(-q * q * 1.6) * ss(-0.01, 0.02, e);
            const h0 = lump(u, v, sd + 20), h1 = lump(u - 1.5 / CW, v + 3 / H, sd + 20), sl = (h0 - h1) * 14;  // pendiente hacia la luz
            const mask = ss(0.5 - 0.3 * dens, 0.62 - 0.22 * dens, h0) * dens * I * (0.4 + 0.6 * fL);
            if (mask > 0.002) { const sh = Math.max(-1, Math.min(1, sl));
              const cR = sh < 0 ? SN[0] + (SHD[0] - SN[0]) * -sh : SN[0] + (LIT[0] - SN[0]) * sh, cG = sh < 0 ? SN[1] + (SHD[1] - SN[1]) * -sh : SN[1] + (LIT[1] - SN[1]) * sh, cB = sh < 0 ? SN[2] + (SHD[2] - SN[2]) * -sh : SN[2] + (LIT[2] - SN[2]) * sh;
              const aL = mask * (0.4 + 0.45 * Math.abs(sh)), A = a + aL * (1 - a);
              if (A > 0) { R = (R * a * (1 - aL) + cR * aL) / A; G = (G * a * (1 - aL) + cG * aL) / A; B = (B * a * (1 - aL) + cB * aL) / A; } a = A; } }
          // (4) hielo expuesto (solo columna 0: frenada): manchones chicos en el centro de la rueda, gris oscuro con destellos
          if (ice) { const m = ss(0.66, 0.74, 0.6 * vn(u, v, 5, 70, sd + 30) + 0.4 * vn(u, v, 12, 240, sd + 31)) * cz * (1 - ss(0.45, 0.8, t)) * I;
            if (m > 0) { const sp = hs(px, py, sd + 32) > 0.985 ? 1 : 0, k = 0.55 * m; R = R + ((sp ? 170 : ICE[0]) - R) * k; G = G + ((sp ? 176 : ICE[1]) - G) * k; B = B + ((sp ? 186 : ICE[2]) - B) * k; a = Math.max(a, 0.6 * m); } }
          d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = Math.round(255 * Math.max(0, Math.min(0.85, a))); } } }
    return { data: d, W, H, CW };
  }
  const API = { build, PERFIL, pesoTransicion, FUNDIDO, perfilDeClave, estadoClavos, ESTADOS_CLAVOS, nieveAtlas, current: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.RODADAS = API;
})(typeof window !== 'undefined' ? window : globalThis);
