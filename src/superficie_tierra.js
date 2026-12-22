// ---------- M7-E · TIERRA Y RIPIO DINÁMICOS (16/12/2026) ----------
// Reglas de las familias «tierra» (CLAY, WET) y «ripio» (GRAVEL, STONY, LOOSE) sobre el núcleo de superficie de M7-E0
// (src/superficie_nucleo.js). Devuelve fragmentos Lua que completan las familias que el núcleo registra vacías: reglas por pasada
// (huella H, compactación C, material removido R y acumulado al costado L), recuperación, capa visual por parches de 1 m que sigue el
// eje y la pendiente, color de las marcas del anillo común según el estado, polvo (ac.Particles.Smoke), piedras y terrones (pool común
// de gotas propias, render.shaderedQuad) y un loop de sonido por auto. Solo visual, partículas y sonido: NO cambia la física.
// Valores PROPIOS de diseño (a calibrar con Lucas en AC), no mediciones. Ver docs/m7/SISTEMA_SUPERFICIES_DINAMICAS.md §11.8.
(function (G) {
  const FAMS = ['tierra', 'ripio'];
  // configuración por familia. pasadasHuella / pasadasCompacta: pasadas de AUTO (2 ruedas por línea) para llegar al 90 % de la huella
  // y de la compactación con intensidad plena; recuperacion: fracción que vuelve a intacta por hora sin tránsito (0 = no se recupera).
  const DEF = {
    tierra: { activa: 1, intensidad: 1, pasadasHuella: 6, pasadasCompacta: 14, desplazamiento: 1, recuperacion: 0, polvo: 1, humedad: 0, particulas: 1, marcas: 1, sonido: 1, capa: 1 },
    ripio: { activa: 1, intensidad: 1, pasadasHuella: 4, pasadasCompacta: 18, desplazamiento: 1, recuperacion: 0, polvo: 1, humedad: 0, particulas: 1, marcas: 1, sonido: 1, capa: 1 },
  };
  const RANGOS = { activa: [0, 1], intensidad: [0, 2], pasadasHuella: [1, 100], pasadasCompacta: [1, 200], desplazamiento: [0, 2], recuperacion: [0, 1],
    polvo: [0, 2], humedad: [0, 1], particulas: [0, 2], marcas: [0, 2], sonido: [0, 2], capa: [0, 1] };
  // clave de ext_config de cada parámetro (prefijo = familia): tierraIntensidad, ripioPasadasHuella…
  const CLAVE = { activa: 'Activa', intensidad: 'Intensidad', pasadasHuella: 'PasadasHuella', pasadasCompacta: 'PasadasCompacta', desplazamiento: 'Desplazamiento',
    recuperacion: 'Recuperacion', polvo: 'Polvo', humedad: 'Humedad', particulas: 'Particulas', marcas: 'Marcas', sonido: 'Sonido', capa: 'Capa' };
  const RUEDAS_LINEA = 2; // delantera y trasera del mismo lado pisan la misma línea: una pasada de auto = 2 pasadas de rueda
  function cfg(f, c) {
    const d = DEF[f], o = {};
    for (const k of Object.keys(d)) {
      const v = c && c[k] != null && c[k] !== '' ? +c[k] : d[k];
      o[k] = Number.isFinite(v) ? Math.min(RANGOS[k][1], Math.max(RANGOS[k][0], v)) : d[k];
    }
    o.activa = o.activa ? 1 : 0; o.capa = o.capa ? 1 : 0;
    return o;
  }
  // tasa por pasada de rueda: n pasadas de auto con d = 1 llevan el campo al 90 % (aproximación exponencial: v += (1 − v)·tasa·d)
  const tasa = n => 1 - Math.pow(0.1, 1 / (n * RUEDAS_LINEA));
  // espejo en JS de la regla de huella y compactación (la misma que el Lua, sin variación por celda): estado de una celda de la
  // rodada después de n pasadas de auto con intensidad d. Para documentación y tests.
  const TIPO = {
    tierra: { humH: 0.6, humC: 0.4, kq: 0.06, agota: 0.5, kL: 0.8 },
    ripio: { humH: 0, humC: 0, kq: 0.1, agota: 0.7, kL: 0.9 },
  };
  function curva(f, nAutos, d, c, hum) {
    const q = cfg(f, c), T = TIPO[f], h0 = hum || 0;
    let H = 0, C = 0;
    for (let i = 0; i < nAutos * RUEDAS_LINEA; i++) {
      const dk = d * q.intensidad;
      H += (1 - H) * Math.min(1, tasa(q.pasadasHuella) * (1 + T.humH * h0) * dk);
      C += (1 - C) * Math.min(1, tasa(q.pasadasCompacta) * (1 - T.humC * h0) * dk);
    }
    return { H, C, estado: estado(H, C, nAutos > 0 ? 1 : 0) };
  }
  // estados de una celda (diagnóstico y documentación): 0 intacta, 1 marcada (1.ª pasada), 2 huella (H ≥ 0,9), 3 compactada (C ≥ 0,9)
  const ESTADOS = ['intacta', 'marcada', 'huella', 'compactada'];
  function estado(H, C, P) { return C >= 0.9 ? 3 : H >= 0.9 ? 2 : P > 0 ? 1 : 0; }
  // perfiles de calidad propios de la capa (el resto, celdas, marcas, partículas, LOD, viene del perfil del núcleo)
  const PERFIL_CAPA = { bajo: { parches: 120, radio: 40, part: 0.5 }, medio: { parches: 300, radio: 70, part: 1 }, alto: { parches: 600, radio: 110, part: 1.5 } };

  const n4 = v => (Math.round(v * 10000) / 10000).toString();
  // fragmento Lua de una familia. El código común (M7E) va una sola vez, con la primera de las dos familias presentes.
  function lua(f, sup) {
    if (!FAMS.includes(f)) return '';
    const fams = (sup && sup.familias || []).filter(x => FAMS.includes(x));
    const q = cfg(f, sup && sup[f]);
    const def = `{ ${Object.keys(DEF[f]).map(k => `${k} = ${n4(q[k])}`).join(', ')} }`;
    return (fams[0] === f ? LUA_COMUN : '') +
      `-- M7-E: reglas de la familia «${f}» (src/superficie_tierra.js). Valores por defecto del generador; ext_config: ${f}Intensidad, ${f}PasadasHuella…\n` +
      `do local F = registrarFamilia({ id = '${f}' }) M7E.instalar(F, '${f}', ${def}) end\n`;
  }
  // claves de ext_config (las agrega G a la sección [SCRIPT_…] del núcleo; sin ellas el Lua usa los valores con que se generó)
  function extClaves(sup) {
    const fams = (sup && sup.familias || []).filter(x => FAMS.includes(x));
    if (!fams.length) return [];
    const L = ['; M7-E: tierra y ripio dinámicos (solo visual, partículas y sonido; no cambia la física). Pasadas = pasadas de auto.'];
    for (const f of fams) { const q = cfg(f, sup[f]); for (const k of Object.keys(DEF[f])) L.push(`${f}${CLAVE[k]} = ${n4(q[k])}`); }
    return L;
  }

  // ---- sonido (sintetizado acá: sin archivos de terceros ni licencias). WAV PCM 16 bit mono 22 050 Hz, loops de 1,2 s ----
  const SR = 22050;
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function wav(f32) {
    const n = f32.length, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, f32[i])) * 32767), true);
    return new Uint8Array(b);
  }
  const normal = (a, pico) => { let m = 0; for (const x of a) m = Math.max(m, Math.abs(x)); if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= pico / m; return a; };
  // granos: ráfagas cortas de ruido con caída exponencial, repartidas al azar y envueltas al final (loop sin corte)
  function granos(o, R, porSeg, dur0, dur1, amp, brillo) {
    const n = o.length, N = Math.round(porSeg * n / SR);
    for (let k = 0; k < N; k++) {
      const i0 = Math.floor(R() * n), dur = (dur0 + (dur1 - dur0) * R()) * SR, a = amp * (0.3 + 0.7 * R()); let prev = 0;
      for (let j = 0; j < dur * 4; j++) { const x = R() * 2 - 1, y = brillo ? x - prev : x; prev = x; o[(i0 + j) % n] += a * y * Math.exp(-j / dur); }
    }
    return o;
  }
  // ripio: crujido de piedras (muchos granos agudos)
  function crujido() { const R = rng(31), o = new Float32Array(Math.round(SR * 1.2)); granos(o, R, 420, 0.0015, 0.006, 0.5, true); granos(o, R, 60, 0.004, 0.012, 0.8, false); return wav(normal(o, 0.7)); }
  // tierra: rodado sordo (ruido marrón periódico) con pocos granos
  function rodado() {
    const R = rng(47), n = Math.round(SR * 1.2), o = new Float32Array(n); let y = 0;
    for (let i = 0; i < n; i++) { y = 0.995 * y + (R() * 2 - 1) * 0.05; o[i] = y; }
    const deriva = (o[n - 1] - o[0]) / n; for (let i = 0; i < n; i++) o[i] -= deriva * i; // sin salto en el empalme del loop
    granos(o, R, 50, 0.003, 0.01, 0.15, false);
    return wav(normal(o, 0.6));
  }
  const SFX = { tierra: 'tierra_rodado.wav', ripio: 'ripio_crujido.wav' };
  // archivos para el ZIP (los suma G junto a extension/charcos.lua): un loop por familia activa con sonido
  function archivos(sup) {
    const fams = (sup && sup.familias || []).filter(x => FAMS.includes(x));
    return fams.filter(f => { const q = cfg(f, sup[f]); return q.activa && q.sonido > 0; })
      .map(f => ({ ruta: 'extension/sfx/' + SFX[f], datos: f === 'ripio' ? crujido() : rodado() }));
  }

  const LUA_COMUN = String.raw`
-- ===== M7-E · tierra y ripio dinámicos: código común de las dos familias (src/superficie_tierra.js) =====
-- Por pasada de rueda (el núcleo garantiza una por auto, rueda y celda): huella H y compactación C suben hacia 1 con una tasa que sale de
-- «pasadas para el estado» (n pasadas de auto con intensidad plena → 90 %); el material suelto que saca la rueda (R) se reparte en las
-- celdas de los costados de la línea de la rueda (L, cordones; un cordón pisado se aplasta y empuja más afuera). Estados de una celda:
-- 0 intacta, 1 marcada, 2 huella (H ≥ 0,9), 3 compactada (C ≥ 0,9). Recuperación perezosa (fracción por hora sin tránsito).
-- Dibujo: parches de 1 m × 1 m (4 × 4 celdas) que siguen el eje y la pendiente, un render.shaderedQuad por parche, modo multiplicar.
-- Física: NO se toca. Todas las APIs de CSP van con pcall: si una falta, esa parte se apaga y el resto sigue.
local M7E = { fams = {} }
do
  local RUEDAS_LINEA = 2
  local function tasa(n) return 1 - 0.1 ^ (1 / (n * RUEDAS_LINEA)) end
  local function hcel(key) return ((key * 16807) % 2147483647) / 2147483647 end -- variación fija por celda (no usa el azar compartido)
  local PFN = SUP.perfil and SUP.perfil.n or 'medio'
  local PCAPA = ({ bajo = { parches = 120, radio = 40, part = 0.5 }, medio = { parches = 300, radio = 70, part = 1 }, alto = { parches = 600, radio = 110, part = 1.5 } })[PFN]
    or { parches = 300, radio = 70, part = 1 }
  M7E.pcapa = PCAPA
  local ORI = clamp(floor(cfgv('capaOrientacion', 0)), 0, 7) -- mismo ajuste que la capa de M4 (qué esquina es Tex = (0, 0): sin documentar en el SDK)
  local ESQ_S, ESQ_T, PK, ESQ = { 0, 0, 1, 1 }, { 0, 1, 1, 0 }, { 'p1', 'p2', 'p3', 'p4' }, {}
  for j = 1, 4 do local k = (j - 1 + ORI) % 4 if ORI >= 4 then k = (4 - j + ORI) % 4 end ESQ[j] = k + 1 end
  local carpeta = nil
  pcall(function() carpeta = ac.getFolder(ac.FolderID.ScriptOrigin) end)
  local SH_TIERRA = [[
float cel(float4 r0, float4 r1, float4 r2, float4 r3, int x, int z) {
  x = clamp(x, 0, 3); z = clamp(z, 0, 3);
  float4 r = z == 0 ? r0 : (z == 1 ? r1 : (z == 2 ? r2 : r3));
  return dot(r, float4(x == 0, x == 1, x == 2, x == 3));
}
float bil(float4 r0, float4 r1, float4 r2, float4 r3, float2 uv) {
  float2 p = uv * 4 - 0.5; float2 f = p - floor(p); int2 i = (int2)floor(p);
  float a = cel(r0, r1, r2, r3, i.x, i.y), b = cel(r0, r1, r2, r3, i.x + 1, i.y);
  float c = cel(r0, r1, r2, r3, i.x, i.y + 1), d = cel(r0, r1, r2, r3, i.x + 1, i.y + 1);
  return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}
float ruido(float2 p) { return frac(sin(dot(floor(p), float2(12.9898, 78.233))) * 43758.5453); }
float suave(float2 p) {
  float2 i = floor(p); float2 f = p - i; f = f * f * (3 - 2 * f);
  return lerp(lerp(ruido(i), ruido(i + float2(1, 0)), f.x), lerp(ruido(i + float2(0, 1)), ruido(i + float2(1, 1)), f.x), f.y);
}
float4 main(PS_IN pin) {
  float2 uv = pin.Tex;
  float c = bil(gA0, gA1, gA2, gA3, uv), h = bil(gH0, gH1, gH2, gH3, uv);
  float l = bil(gL0, gL1, gL2, gL3, uv), r = bil(gR0, gR1, gR2, gR3, uv);
  float m = saturate((c + h + l + r) * 6);
  if (m < 0.02) discard;
  float2 w = uv + gOrigen;
  float n1 = suave(w * 7), n2 = suave(w * 23 + 5.3), n3 = ruido(w * 61 + 1.7);
  float grano = 0.5 * n1 + 0.3 * n2 + 0.2 * n3 - 0.5;
  float rod = saturate(gOscC * c + gOscH * h);
  float f = 1 - rod * (0.85 + 0.3 * n1);
  f -= h * gEstria * (suave(w * float2(3, 38)) - 0.5);
  f += grano * gGrano * (1 - 0.75 * c) * m;
  float g = step(0.62 - 0.3 * saturate(l), ruido(w * gPiedra + 3.1));
  f *= lerp(1, lerp(0.86, gAclara, g), saturate(l * 1.3));
  f *= 1 - gBase * r * (0.8 + 0.4 * n2);
  float3 col = lerp(float3(1, 1, 1), gTinte, saturate(rod + r * 0.5)) * f;
  return float4(lerp(float3(1, 1, 1), col, gFuerza * m), 1);
}]]

  -- datos de la rueda en este cuadro (clave de superficie y altura del contacto), una sola vez por cuadro
  local function leerRueda(R)
    local wh = ac.getCar(R.ci).wheels[R.w]
    local i = tonumber(wh.surfaceSectionIndex)
    R.m7k = i and SUP.secciones and SUP.secciones[i] or nil
    local cp = wh.contactPoint
    local x, z
    if cp then R.m7y, x, z = cp.y, cp.x, cp.z else local q = wh.position R.m7y, x, z = q.y - (tonumber(wh.tyreRadius) or 0.3), q.x, q.z end
    R.m7s = SUP.proyectar(x, z, R.seg)
  end
  local function rueda(R)
    if not R then return nil end
    if R.m7T == T then return R end
    R.m7T = T
    R.m7y0, R.m7s0 = R.m7y, R.m7s -- contacto del cuadro anterior: el barrido del núcleo va de ahí al actual
    pcall(leerRueda, R)
    return R
  end
  -- altura del contacto en la estación s de una celda del barrido (interpolada entre el contacto anterior y el actual)
  local function yEn(R, s)
    if not R or not R.m7y then return nil end
    local s0, s1 = R.m7s0, R.m7s
    if s0 and s1 and R.m7y0 and abs(s1 - s0) > 1e-3 and abs(s1 - s0) < 10 then return R.m7y0 + (R.m7y - R.m7y0) * clamp((s - s0) / (s1 - s0), 0, 1) end
    return R.m7y
  end

  function M7E.instalar(F, id, def)
    local function g(n, d, a, b) return clamp(cfgv(id .. n, d), a, b) end
    local Q = { activa = g('Activa', def.activa, 0, 1), k = g('Intensidad', def.intensidad, 0, 2), nH = g('PasadasHuella', def.pasadasHuella, 1, 100),
      nC = g('PasadasCompacta', def.pasadasCompacta, 1, 200), desp = g('Desplazamiento', def.desplazamiento, 0, 2), recup = g('Recuperacion', def.recuperacion, 0, 1),
      polvo = g('Polvo', def.polvo, 0, 2), hum = g('Humedad', def.humedad, 0, 1), part = g('Particulas', def.particulas, 0, 2), marcas = g('Marcas', def.marcas, 0, 2),
      son = g('Sonido', def.sonido, 0, 2), capa = g('Capa', def.capa, 0, 1) }
    -- tipo: lo que distingue tierra de ripio (colores, cuánto material suelta, qué partículas)
    local ES_RIPIO = id == 'ripio'
    local TP = ES_RIPIO and {
      humedas = {}, humH = 0, humC = 0, kq = 0.1, agota = 0.7, kL = 0.9,
      marca0 = { 0.72, 0.70, 0.67, 0.55 }, marca1 = { 0.62, 0.60, 0.58, 0.6 }, marcaHum = { 0.6, 0.58, 0.56, 0.6 },
      polvoCol = { 0.62, 0.6, 0.56, 0.32 }, polvoTasa = 10, piedraTasa = 26, piedraCol = { 0.42, 0.40, 0.37, 0.95, 0.03 }, terronTasa = 0,
      capa = { tinte = { 0.8, 0.79, 0.77 }, oscC = 0.2, oscH = 0.12, estria = 0.05, grano = 0.22, piedra = 34, aclara = 1.08, base = 0.14 },
      sfx = 'ripio_crujido.wav' } or {
      humedas = { WET = true }, humH = 0.6, humC = 0.4, kq = 0.06, agota = 0.5, kL = 0.8,
      marca0 = { 0.80, 0.74, 0.66, 0.5 }, marca1 = { 0.64, 0.57, 0.50, 0.6 }, marcaHum = { 0.55, 0.48, 0.42, 0.75 },
      polvoCol = { 0.66, 0.57, 0.46, 0.35 }, polvoTasa = 14, piedraTasa = 0, terronTasa = 10, terronCol = { 0.30, 0.23, 0.16, 0.92, 0.04 },
      capa = { tinte = { 0.78, 0.7, 0.62 }, oscC = 0.24, oscH = 0.2, estria = 0.1, grano = 0.16, piedra = 18, aclara = 1.06, base = 0.1 },
      sfx = 'tierra_rodado.wav' }
    local fH0, fC0 = tasa(Q.nH), tasa(Q.nC)
    local EST = { pasadas = 0, desplazado = 0, polvo = 0, piedras = 0, terrones = 0, llegaron = { 0, 0, 0 }, parches = 0, dibujados = 0, descubiertos = 0 }
    local M = { id = id, Q = Q, TP = TP, est = EST }
    M7E.fams[id] = M
    if Q.activa == 0 then log(id .. ': reglas apagadas (' .. id .. 'Activa = 0): solo cuenta pasadas') return M end

    -- ---- parches visuales (1 m × 1 m = 4 × 4 celdas), lista con índice para recorrer y limpiar sin depender de next() ----
    -- arreglos paralelos por índice de parche (como las celdas del núcleo: sin una tabla por parche). PAR: clave de parche → índice.
    -- Y1–Y4 suma de alturas por cuadrante, Y5–Y8 cantidades; E1–E8 esquinas (x, z) en el orden del shader; PV: valores (solo cerca).
    local PAR, NPL = {}, 0
    local PPK, PS0, PT0, PX, PZ, PK0, PSUC, PDD, PTV, PYM, PGS, PGT, PRAYO, PV = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
    local PY, PE = {}, {}
    local LISTAS = { PPK, PS0, PT0, PX, PZ, PK0, PSUC, PDD, PTV, PYM, PGS, PGT, PRAYO, PV }
    for q = 1, 8 do PY[q] = {} PE[q] = {} LISTAS[#LISTAS + 1] = PY[q] LISTAS[#LISTAS + 1] = PE[q] end
    local function pkDe(key)
      local sec = floor(key / 524288) local r = key - sec * 524288 local i = floor(r / 64)
      return sec * 32768 + floor(i / 4) * 16 + floor((r - i * 64) / 4)
    end
    local function baseDe(i) -- clave de la celda (0, 0) del parche
      local pk = PPK[i] local sec = floor(pk / 32768) local r = pk - sec * 32768
      return sec * 524288 + floor(r / 16) * 4 * 64 + (r % 16) * 4
    end
    local function parche(key, y, s, t)
      local pk = pkDe(key)
      local i = PAR[pk]
      if not i then
        local sec = floor(pk / 32768) local r = pk - sec * 32768
        local s0, t0 = sec * 1200 + floor(r / 16) - 1000, r % 16 - 8
        local x, z = SUP.mundo(s0 + 0.5, t0 + 0.5)
        if not x then return nil end
        NPL = NPL + 1 i = NPL PAR[pk] = i
        PPK[i], PS0[i], PT0[i], PX[i], PZ[i], PK0[i], PDD[i], PTV[i], PYM[i], PRAYO[i], PV[i] = pk, s0, t0, x, z, key, 0, 0, nil, nil, nil
        for q = 1, 8 do PY[q][i] = 0 end
        for j = 1, 4 do local q = ESQ[j] PE[2 * j - 1][i], PE[2 * j][i] = SUP.mundo(s0 + ESQ_S[q], t0 + ESQ_T[q]) end
        EST.parches = NPL
      end
      if y and s then -- altura por cuadrante (para inclinar el parche con la pendiente y el peralte)
        local q = ((s - PS0[i]) >= 0.5 and 2 or 0) + ((t - PT0[i]) >= 0.5 and 1 or 0) + 1
        local Ys, Yn = PY[q], PY[q + 4]
        if Yn[i] < 8 then Ys[i] = Ys[i] + y Yn[i] = Yn[i] + 1 else Ys[i] = Ys[i] * 0.875 + y end
        PYM[i] = nil
      end
      PSUC[i] = true
      return i
    end
    local function quitarParche(i)
      PAR[PPK[i]] = nil
      if i ~= NPL then for _, A in ipairs(LISTAS) do A[i] = A[NPL] end PAR[PPK[i]] = i end
      for _, A in ipairs(LISTAS) do A[NPL] = nil end
      NPL = NPL - 1
      EST.parches = NPL
    end
    M.parches = function() return NPL end

    -- ---- material desplazado: a los costados de la línea de la rueda (los dos si la celda está en el centro de la rueda) ----
    local function aCelda(slot, dt, m, C, y)
      local v = C.vecina(slot, dt, true)
      if not v then return end
      C.sumar(v, 'L', m)
      local s, t = C.centro(v)
      local key = SUP.clave(s, t)
      if key then parche(key, y, s, t) end
    end
    local function empujar(slot, t, R, m, C)
      if m <= 0 then return end
      EST.desplazado = EST.desplazado + m
      local y = yEn(R, (C.centro(slot)))
      local rel = (R and R.ut) and (t - R.ut) or 0
      -- (una celda por lado: el shader interpola entre celdas, así que el cordón se ve ancho sin pagar más celdas)
      if abs(rel) < 0.06 then aCelda(slot, -0.5, m * 0.5, C, y) aCelda(slot, 0.5, m * 0.5, C, y)
      else aCelda(slot, rel > 0 and 0.375 or -0.375, m, C, y) end
    end
    -- ---- sonido: un loop por auto cercano (máx. 3 por familia), nunca uno por rueda ----
    local AUD, LOOPS = {}, {}
    if Q.son > 0 then
      for j = 1, 3 do
        local ok, e = pcall(function()
          local ev = ac.AudioEvent.fromFile({ filename = (carpeta or '.') .. '/sfx/' .. TP.sfx, use3D = true, loop = true, minDistance = 2, maxDistance = 50 }, false)
          ev.volume = 0 ev.cameraInteriorMultiplier = 0.5
          LOOPS[j] = { ev = ev, auto = -1, vol = 0 }
        end)
        if not ok then aviso(id .. ': sin sonido: ' .. tostring(e)) LOOPS = {} break end
      end
    end
    -- ---- marca del anillo común: color según el estado de la rodada bajo esa rueda. M7-G: el núcleo acepta marca como función
    -- (R, d, slot, C) con la celda bajo el centro de la rueda: el color ya no depende del orden del bucle del núcleo ----
    local MARCA = { 1, 1, 1, 0 }
    local colorMarca
    if Q.marcas > 0 then F.marca = function(R, d, slot, C)
      if slot then colorMarca(C.get(slot, 'H'), C.get(slot, 'C'), (R and R.m7k and TP.humedas[R.m7k]) and 1 or Q.hum) end
      return MARCA end end
    colorMarca = function(h, c, hum)
      local a, b = TP.marca0, TP.marca1
      local u = clamp(h, 0, 1)
      for i = 1, 3 do MARCA[i] = a[i] + (b[i] - a[i]) * u end
      MARCA[4] = (a[4] + (b[4] - a[4]) * u) * (1 - 0.45 * c)
      if hum > 0 then local w = TP.marcaHum for i = 1, 4 do MARCA[i] = MARCA[i] + (w[i] - MARCA[i]) * hum end end
      MARCA[4] = clamp(MARCA[4] * Q.marcas, 0, 1)
    end

    F.recuperar = function(slot, seg, C)
      if Q.recup <= 0 or seg <= 0 then return end
      local k = (1 - Q.recup) ^ (seg / 3600)
      C.set(slot, 'H', C.get(slot, 'H') * k) C.set(slot, 'C', C.get(slot, 'C') * k)
      C.set(slot, 'R', C.get(slot, 'R') * k) C.set(slot, 'L', C.get(slot, 'L') * k)
    end
    F.pasada = function(slot, d, R, C)
      rueda(R)
      local s, t = C.centro(slot)
      local key = SUP.clave(s, t)
      local hum = (R and R.m7k and TP.humedas[R.m7k]) and 1 or Q.hum
      local dk = d * Q.k * (0.85 + 0.3 * hcel(key or 0))
      local h0, c0, r0 = C.get(slot, 'H'), C.get(slot, 'C'), C.get(slot, 'R')
      local e0 = (c0 >= 0.9 and 3) or (h0 >= 0.9 and 2) or ((C.get(slot, 'P') > 1) and 1 or 0)
      local h1 = h0 + (1 - h0) * clamp(fH0 * (1 + TP.humH * hum) * dk, 0, 1)
      local c1 = c0 + (1 - c0) * clamp(fC0 * (1 - TP.humC * hum) * dk, 0, 1)
      C.set(slot, 'H', h1) C.set(slot, 'C', c1)
      -- material suelto: sale más cuanto menos compactada está la rodada y cuanto menos se sacó antes
      local quita = Q.desp * dk * TP.kq * (1 - c0) * (1 - r0 * TP.agota)
      C.set(slot, 'R', r0 + quita)
      local l0 = C.get(slot, 'L')
      local aplasta = l0 * clamp(0.5 * dk, 0, 1) -- un cordón pisado se aplasta: una parte sigue hacia afuera
      if aplasta > 0 then C.set(slot, 'L', l0 - aplasta) end
      empujar(slot, t, R, quita * TP.kL + aplasta * 0.5, C)
      local e1 = (c1 >= 0.9 and 3) or (h1 >= 0.9 and 2) or 1
      if e1 > e0 then for e = max(1, e0 + 1), e1 do EST.llegaron[e] = EST.llegaron[e] + 1 end end
      EST.pasadas = EST.pasadas + 1
      if key then parche(key, yEn(R, s), s, t) end
      if F.marca then colorMarca(h1, c1, hum) end
      if R then
        local A = AUD[R.ci] if not A then A = { t = -1, k = 0 } AUD[R.ci] = A end
        if A.t ~= T then local x, _, z = C.mundo(slot) A.t, A.k, A.x, A.z = T, 0, x, z end
        A.k = max(A.k, d * (ES_RIPIO and (1 - 0.6 * c1) or (0.6 + 0.4 * (1 - hum)))) A.y = R.m7y or 0
      end
    end
    -- ---- partículas: polvo (ac.Particles.Smoke, según velocidad, humedad y compactación), piedras (ripio) y terrones (tierra
    -- húmeda) con el pool común de gotas propias. Usan el presupuesto por cuadro compartido del núcleo ----
    local polvo = nil
    if Q.polvo > 0 and Q.part > 0 then
      local ok, e = pcall(function()
        local c = TP.polvoCol
        polvo = ac.Particles.Smoke({ color = rgbm(c[1], c[2], c[3], c[4]), colorConsistency = 0.6, thickness = 0.6, life = 2.6, size = 0.5,
          spreadK = 0.8, growK = 0.9, targetYVelocity = 0.15 })
      end)
      if not ok then aviso(id .. ': sin polvo: ' .. tostring(e)) polvo = nil end
    end
    F.particulas = function(R, wh, v, C, presupuesto, slot)
      if Q.part <= 0 or v < 3 then return 0 end
      rueda(R)
      local x, y, z
      local cp = wh.contactPoint
      if cp then x, y, z = cp.x, cp.y, cp.z else local q = wh.position x, y, z = q.x, q.y - 0.3, q.z end
      -- velocidad de la rueda (del cuadro anterior)
      local vx, vz = 0, 0
      if R.m7px and T > R.m7pt and T - R.m7pt < 0.2 then vx, vz = (x - R.m7px) / (T - R.m7pt), (z - R.m7pz) / (T - R.m7pt) end
      R.m7px, R.m7pz, R.m7pt = x, z, T
      local hum = (R.m7k and TP.humedas[R.m7k]) and 1 or Q.hum
      local c, r = 0, 0
      if slot then c, r = C.get(slot, 'C'), C.get(slot, 'R') end
      local pm, usadas = Q.part * PCAPA.part, 0
      local kv = clamp((v - 4) / 22, 0, 1)
      if polvo and hum < 0.95 then
        R.m7pol = min(4, (R.m7pol or 0) + TP.polvoTasa * Q.polvo * pm * kv * (1 - hum) * (1 - 0.5 * c) * DT)
        local n = min(floor(R.m7pol), presupuesto - usadas, 2)
        if n > 0 then
          R.m7pol = R.m7pol - n
          pcall(polvo.emit, polvo, vec3(x, y + 0.15, z), vec3(-vx * 0.15, 0.4 + 0.6 * kv, -vz * 0.15), n)
          usadas = usadas + n EST.polvo = EST.polvo + n
        end
      end
      -- piedras (ripio suelto: menos donde ya se sacó o se compactó) y terrones (tierra húmeda)
      local tasaP, col, cls = 0, nil, 2
      if TP.piedraTasa > 0 then tasaP, col = TP.piedraTasa * (1 - 0.7 * r) * (1 - 0.6 * c), TP.piedraCol
      elseif TP.terronTasa > 0 and hum > 0.3 then tasaP, col, cls = TP.terronTasa * hum * (1 - 0.5 * c), TP.terronCol, 1 end
      if tasaP > 0 then
        R.m7pie = min(6, (R.m7pie or 0) + tasaP * pm * kv * DT)
        local n = min(floor(R.m7pie), presupuesto - usadas, 3)
        if n > 0 then
          R.m7pie = R.m7pie - n
          for _ = 1, n do
            local ox, oz = nrm2(-vx, -vz)
            local lat = (rnd() - 0.5) * 2.4
            local k = 0.25 + 0.3 * rnd()
            if soltar(x, y + 0.05, z, -vx * k + oz * lat, 1 + 2.2 * rnd() * kv, -vz * k - ox * lat, cls, col, 0, y - 0.02) then
              usadas = usadas + 1
              if ES_RIPIO then EST.piedras = EST.piedras + 1 else EST.terrones = EST.terrones + 1 end
            end
          end
        end
      end
      return usadas
    end
    -- ---- descubrimiento de parches de celdas que no pasaron por la regla en esta sesión (cargadas de ac.storage o de GUARD):
    -- 1 m de recorrido por cuadro (64 carriles × 4 estaciones = 256 consultas) alrededor de cada auto, en rueda. Solo persistente ----
    local ESC = { k = 0, auto = 1 }
    local function explorar()
      if not (SUP.cfg and SUP.cfg.persist ~= 0) then return end
      local S = {}
      for ci, s in pairs(SUP.sAutos) do if T - (SUP.tAutos[ci] or -1e9) < 5 then S[#S + 1] = s end end
      if #S == 0 then return end
      table.sort(S)
      if ESC.auto > #S then ESC.auto = 1 end
      local R2 = PCAPA.radio
      local s = floor(S[ESC.auto]) - R2 + ESC.k
      ESC.k = ESC.k + 1
      if ESC.k > 2 * R2 then ESC.k = 0 ESC.auto = ESC.auto + 1 end
      for e = 0, 3 do
        for j = 0, 63 do
          local key = SUP.clave(s + e * 0.25 + 0.125, j * 0.25 - 8 + 0.125)
          local slot = key and SUP.C.buscar(key)
          if slot and not PAR[pkDe(key)] then
            local _, y = SUP.C.mundo(slot)
            local i = parche(key, nil)
            if i and y and y ~= 0 then PY[1][i], PY[5][i], PYM[i] = y, 1, nil end
            EST.descubiertos = EST.descubiertos + 1
          end
        end
      end
    end
    -- ---- dibujo de la capa ----
    local capaV, capaP, VREF = nil, nil, nil
    local CAMPOS4 = { 'A', 'H', 'L', 'R' } -- en el shader: A = compactación C, H huella, L material acumulado, R material removido
    -- valores de las 16 celdas del parche (64 números: campo · 16 + carril · 4 + estación), con la recuperación al día
    local function valores(i, C)
      local V = PV[i]
      if not V then V = {} PV[i] = V end
      local hay, k0 = false, nil
      local base = baseDe(i)
      for a = 0, 3 do -- fila = carril (t)
        for b = 0, 3 do -- columna = estación (s)
          local key = base + b * 64 + a
          local slot = SUP.C.buscar(key)
          local j = a * 4 + b + 1
          if slot then
            local f = 1
            if Q.recup > 0 then f = (1 - Q.recup) ^ (max(0, T - C.ultima(slot)) / 3600) end
            V[j], V[j + 16], V[j + 32], V[j + 48] = C.get(slot, 'C') * f, C.get(slot, 'H') * f, C.get(slot, 'L') * f, C.get(slot, 'R') * f
            hay = true k0 = k0 or key
          else V[j], V[j + 16], V[j + 32], V[j + 48] = 0, 0, 0, 0 end
        end
      end
      PK0[i], PSUC[i], PTV[i] = k0, false, T
      return hay
    end
    -- plano por los cuadrantes (centro, pendiente a lo largo de s y peralte a lo ancho, por metro); se recalcula si cambió una altura
    local QS, QT = { -0.25, -0.25, 0.25, 0.25 }, { -0.25, 0.25, -0.25, 0.25 } -- centro de cada cuadrante respecto del centro del parche
    local YQ = {}
    local function alturas(i)
      if PYM[i] then return PYM[i], PGS[i], PGT[i] end
      local n = 0
      for q = 1, 4 do if PY[q + 4][i] > 0 then YQ[q] = PY[q][i] / PY[q + 4][i] n = n + 1 else YQ[q] = nil end end
      if n == 0 then return nil end
      -- pendiente (s) y peralte (t) por metro: solo con pares de cuadrantes que tienen datos; centro: promedio corregido
      local gs, ns, gt, nt = 0, 0, 0, 0
      if YQ[1] and YQ[3] then gs, ns = gs + (YQ[3] - YQ[1]) * 2, ns + 1 end
      if YQ[2] and YQ[4] then gs, ns = gs + (YQ[4] - YQ[2]) * 2, ns + 1 end
      if YQ[1] and YQ[2] then gt, nt = gt + (YQ[2] - YQ[1]) * 2, nt + 1 end
      if YQ[3] and YQ[4] then gt, nt = gt + (YQ[4] - YQ[3]) * 2, nt + 1 end
      gs, gt = ns > 0 and gs / ns or 0, nt > 0 and gt / nt or 0
      local ym = 0
      for q = 1, 4 do if YQ[q] then ym = ym + YQ[q] - gs * QS[q] - gt * QT[q] end end
      PYM[i], PGS[i], PGT[i] = ym / n, gs, gt
      return PYM[i], PGS[i], PGT[i]
    end
    -- sin alturas (celdas cargadas sin una rueda encima): physics.raycastTrack (SDK; en la PC solo se vio que existe). Una vez por parche.
    local function rayo(x, z, y0) return physics.raycastTrack(vec3(x, y0, z), vec3(0, -1, 0), 300) end
    local function alturaRayo(i, camy)
      if PRAYO[i] then return end
      PRAYO[i] = true
      local y0 = camy + 30
      local ok, d = pcall(rayo, PX[i], PZ[i], y0)
      if ok and type(d) == 'number' and d >= 0 then PY[1][i], PY[5][i], PYM[i] = y0 - d, 1, nil end
    end
    -- ¿queda alguna celda en el parche? (sin armar los valores)
    local function vivo(i)
      local base = baseDe(i)
      for b = 0, 3 do for a = 0, 3 do local key = base + b * 64 + a if SUP.C.buscar(key) then PK0[i] = key return true end end end
      return false
    end
    F.crearDibujo = function()
      if Q.capa == 0 then return end
      M7E.nCapas = (M7E.nCapas or 0) + 1
      local cp = TP.capa
      capaV = { gOrigen = vec2(0, 0), gTinte = rgb(cp.tinte[1], cp.tinte[2], cp.tinte[3]), gOscC = cp.oscC, gOscH = cp.oscH, gEstria = cp.estria,
        gGrano = cp.grano, gPiedra = cp.piedra, gAclara = cp.aclara, gBase = cp.base, gFuerza = 1 }
      VREF = {}
      for f, k in ipairs(CAMPOS4) do VREF[f] = {} for r = 0, 3 do local q = vec4(0, 0, 0, 0) capaV['g' .. k .. r] = q VREF[f][r + 1] = q end end
      capaP = { p1 = vec3(0, 0, 0), p2 = vec3(0, 0, 0), p3 = vec3(0, 0, 0), p4 = vec3(0, 0, 0), async = true, cacheKey = 46310, shader = SH_TIERRA, values = capaV }
    end
    F.sinDibujo = function() capaP = nil end
    local limpiar = 1
    local function dibujarCapa(camx, camy, camz)
      -- tope de parches por cuadro compartido por tierra y ripio (perfil); dentro de cada familia, primero lo cercano
      -- (reparto: cada familia que falta dibujar en el cuadro recibe una parte igual de lo que queda)
      if M7E.cuadro ~= T then M7E.cuadro, M7E.usados, M7E.faltan = T, 0, M7E.nCapas end
      local lim = floor((PCAPA.parches - M7E.usados) / max(1, M7E.faltan))
      M7E.faltan = M7E.faltan - 1
      render.setBlendMode(render.BlendMode.BlendMultiply)
      render.setDepthMode(render.DepthMode.ReadOnlyLessEqual)
      local n, r2 = 0, PCAPA.radio * PCAPA.radio
      for i = 1, NPL do local dx, dz = PX[i] - camx, PZ[i] - camz PDD[i] = dx * dx + dz * dz end
      for pasoV = 1, 2 do -- primero la mitad cercana del radio, después el resto
        local rA, rB = pasoV == 1 and -1 or r2 * 0.25, pasoV == 1 and r2 * 0.25 or r2
        for i = 1, NPL do
          if n >= lim then break end
          local dd = PDD[i]
          if pasoV == 2 and dd > r2 * 2 and PV[i] then PV[i] = nil end -- lejos: sin valores en memoria
          if dd > rA and dd <= rB then
            local hay = true
            if PSUC[i] or not PV[i] or (Q.recup > 0 and T - PTV[i] > 5) or not (PK0[i] and SUP.C.buscar(PK0[i])) then hay = valores(i, SUP.C) end
            local ym, gs, gt = alturas(i)
            if not ym then alturaRayo(i, camy) ym, gs, gt = alturas(i) end
            if hay and ym then
              local V = PV[i]
              for f = 1, 4 do
                local R4, o0 = VREF[f], f * 16 - 16
                for r = 1, 4 do local q, o = R4[r], o0 + r * 4 - 4 q.x, q.y, q.z, q.w = V[o + 1], V[o + 2], V[o + 3], V[o + 4] end
              end
              capaV.gOrigen.x, capaV.gOrigen.y = PS0[i] % 512, PT0[i]
              for j = 1, 4 do
                local q = ESQ[j]
                local pp = capaP[PK[j]]
                pp.x, pp.y, pp.z = PE[2 * j - 1][i], ym + gs * (ESQ_S[q] - 0.5) + gt * (ESQ_T[q] - 0.5) + 0.012, PE[2 * j][i]
              end
              render.shaderedQuad(capaP)
              n = n + 1
            end
          end
        end
      end
      EST.dibujados = n
      M7E.usados = M7E.usados + n
      render.setBlendMode(render.BlendMode.AlphaBlend)
    end
    F.dibujar = function(C_, camx, camy, camz)
      explorar()
      -- limpieza en rueda: 32 parches por cuadro; un parche sin ninguna celda (liberadas o reinicio) sale de la lista
      for _ = 1, min(32, NPL) do
        if limpiar > NPL then limpiar = 1 end
        if not (PK0[limpiar] and SUP.C.buscar(PK0[limpiar])) and not vivo(limpiar) then quitarParche(limpiar) else limpiar = limpiar + 1 end
      end
      EST.dibujados = 0
      if not capaP then return end
      if NPL == 0 then if M7E.cuadro ~= T then M7E.cuadro, M7E.usados, M7E.faltan = T, 0, M7E.nCapas end M7E.faltan = M7E.faltan - 1 return end
      local ok, e = pcall(dibujarCapa, camx, camy, camz)
      if not ok and not M.error then M.error = tostring(e) aviso(id .. ': capa: ' .. M.error) end
    end
    F.tras = function(dt)
      if #LOOPS == 0 then return end
      -- los 3 autos más cerca de la cámara que pisaron esta familia en el último cuadro
      local cam = nil
      pcall(function() cam = ac.getSim().cameraPosition end)
      local cx, cy, cz = 0, 0, 0
      if cam then cx, cy, cz = cam.x, cam.y, cam.z end
      local lista = {}
      for ci, A in pairs(AUD) do
        if T - A.t < 0.25 and A.x then lista[#lista + 1] = { ci = ci, k = A.k, x = A.x, y = A.y, z = A.z, d = (A.x - cx) ^ 2 + (A.z - cz) ^ 2 } end
      end
      table.sort(lista, function(a, b) return a.d < b.d end)
      for j, Lp in ipairs(LOOPS) do
        local A = lista[j]
        local meta = A and clamp(A.k * Q.son, 0, 2) or 0
        Lp.vol = Lp.vol + (meta - Lp.vol) * clamp(dt * 6, 0, 1)
        pcall(function()
          if A then Lp.ev:setPosition(vec3(A.x, A.y, A.z)) Lp.auto = A.ci end
          Lp.ev.volume = Lp.vol
          if Lp.vol > 0.01 and not Lp.ev:isPlaying() then Lp.ev:start() elseif Lp.vol <= 0.01 and Lp.ev:isPlaying() then Lp.ev:stop() end
        end)
      end
    end
    F.diag = function(D)
      local sonando = 0 for _, Lp in ipairs(LOOPS) do if Lp.vol > 0.01 then sonando = sonando + 1 end end
      D[id] = { pasadas = EST.pasadas, llegaron = EST.llegaron, parches = NPL, dibujados = EST.dibujados, polvo = EST.polvo, piedras = EST.piedras,
        terrones = EST.terrones, desplazado = floor(EST.desplazado * 1000) / 1000, descubiertos = EST.descubiertos, sonido = sonando, error = M.error }
    end
    M.estadoCelda = function(slot)
      local C = SUP.C
      return (C.get(slot, 'C') >= 0.9 and 3) or (C.get(slot, 'H') >= 0.9 and 2) or (C.get(slot, 'P') > 0 and 1 or 0)
    end
    M.loops = LOOPS
    return M
  end
end
M7TIERRA = M7E -- para los tests (LuaJIT con ac.* simulado) y el diagnóstico
`;
  const API = { FAMS, DEF, RANGOS, CLAVE, RUEDAS_LINEA, TIPO, ESTADOS, PERFIL_CAPA, cfg, tasa, curva, estado, lua, extClaves, archivos, crujido, rodado, wav, SR, LUA_COMUN };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_TIERRA = API;
})(typeof window !== 'undefined' ? window : globalThis);
