// ---------- M7-F · NIEVE Y HIELO DINÁMICOS (16/12/2026) ----------
// Familias «nieve» (SNOW, POWDER) y «hielo» (ICE) del núcleo de superficie (src/superficie_nucleo.js, M7-E0). Solo visual, partículas
// y sonido: NO cambia la física (el agarre sigue siendo el de surfaces.ini al exportar; no hay agarre por rueda ni por dirección).
// Nieve: huella por rueda, compactación progresiva (1.ª pasada huella nueva + nieve desplazada; 2.ª más compacta y menos suelta en la
//   rodada; varias: rodada marcada, compactada y removida), nieve desplazada a los costados (cordones y camellón), polvo de nieve
//   según velocidad y nieve suelta, crujido por auto. La nieve NUNCA se vuelve hielo: no escribe el campo S (pulido).
// Hielo: marcas, pulido visual (S) que sube con el tránsito y el patinamiento, rayado de clavos (R, solo con hieloClavos), nieve
//   arrastrada desde la nieve en los bordes (L) y agua encima (A: agua de RainFX bajo la rueda o lluvia), cristales y gotas.
// Reglas propias (valores de diseño, no mediciones). Configurables por ext_config (claves en extClaves). Ver
// docs/m7/SISTEMA_SUPERFICIES_DINAMICAS.md §12 y docs/m7/LIMITACIONES.md.
(function (G) {
  const PROPIAS = ['nieve', 'hielo'];
  // valores por defecto (propios). pasadas*: pasadas de RUEDA a intensidad plena (d = 1) para llegar al 95 % de ese estado; un auto
  // que pasa por la misma línea suma 2 (delantera y trasera): 16 ≈ 8 autos para compactar, 8 ≈ 4 autos para sacar la nieve suelta.
  const DEF = {
    on: true, intensidadNieve: 1, intensidadHielo: 1, pasadasCompacta: 16, pasadasRemovida: 8, pasadasPulido: 30,
    recuperacionNieve: 0, recuperacionHielo: 0, polvo: 1, sonido: true, clavos: false, clima: true, huellas: true, capa: true,
  };
  // id → [clave del ext_config, tipo (b booleano, n número), mín, máx]
  const CLAVES = {
    on: ['nieveDinamica', 'b'], intensidadNieve: ['nieveIntensidad', 'n', 0, 2], intensidadHielo: ['hieloIntensidad', 'n', 0, 2],
    pasadasCompacta: ['nievePasadas', 'n', 2, 60], pasadasRemovida: ['nieveRemovida', 'n', 1, 60], pasadasPulido: ['hieloPasadas', 'n', 2, 100],
    recuperacionNieve: ['nieveRecuperacion', 'n', 0, 1], recuperacionHielo: ['hieloRecuperacion', 'n', 0, 1], polvo: ['nievePolvo', 'n', 0, 2],
    sonido: ['nieveSonido', 'b'], clavos: ['hieloClavos', 'b'], clima: ['nieveClima', 'b'], huellas: ['nieveHuellas', 'b'], capa: ['nieveCapa', 'b'],
  };
  // configuración saneada (sup.nieve del generador → valores que van al Lua como valores por defecto de cfgv)
  function config(c) {
    c = { ...DEF, ...(c || {}) }; const o = {};
    for (const [k, [, t, lo, hi]] of Object.entries(CLAVES)) {
      if (t === 'b') o[k] = c[k] ? 1 : 0;
      else { const v = Number(c[k]); o[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEF[k]; }
    }
    return o;
  }
  function activas(sup) { return (sup && Array.isArray(sup.familias) ? sup.familias : []).filter((f, i, a) => PROPIAS.includes(f) && a.indexOf(f) === i); }
  // líneas del ext_config (mismo [SCRIPT_…] del núcleo). Las agrega G a EFX_AGUA.extSeccion cuando conecte la UI.
  function extClaves(sup) {
    if (!activas(sup).length) return [];
    const o = config(sup.nieve);
    return ['; M7-F: nieve y hielo dinámicos (solo visual, partículas y sonido; la física es la de surfaces.ini)']
      .concat(Object.entries(CLAVES).map(([k, [n]]) => `${n} = ${o[k]}`));
  }

  // ---- sonido: crujido de nieve (loop de 2 s sin clic), sintetizado: granos de ruido en banda + golpe grave ----
  const SR = 22050;
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function wav(f32) {
    const n = f32.length, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, f32[i])) * 32767), true);
    return new Uint8Array(b);
  }
  function crujido() {
    const R = rng(23), n = SR * 2, o = new Float32Array(n);
    // granos: ráfagas de 4–14 ms de ruido filtrado (1,2–5 kHz) con decaimiento rápido; los que pasan el final siguen al principio (loop)
    const granos = 150;
    for (let g = 0; g < granos; g++) {
      const t0 = Math.floor(R() * n), dur = Math.floor(SR * (0.004 + 0.01 * R())), a = 0.25 + 0.75 * R() ** 2, fc = 1200 + 3800 * R();
      const al = 1 - Math.exp(-2 * Math.PI * fc / SR); let y = 0, y2 = 0;
      for (let j = 0; j < dur * 3; j++) { const x = R() * 2 - 1; y += al * (x - y); y2 += 0.08 * (y - y2); o[(t0 + j) % n] += a * (y - y2) * Math.exp(-j / dur); }
    }
    // cuerpo grave (nieve que se aplasta): ruido pasa-bajos 80–400 Hz modulado con ciclos enteros en 2 s
    let lo = 0, lo2 = 0; const aL = 1 - Math.exp(-2 * Math.PI * 400 / SR), aH = 1 - Math.exp(-2 * Math.PI * 80 / SR);
    const body = new Float32Array(n + SR);
    for (let i = 0; i < n + SR; i++) { const x = R() * 2 - 1; lo += aL * (x - lo); lo2 += aH * (lo - lo2); body[i] = lo - lo2; }
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] += body[i + SR] * 0.9 * (0.7 + 0.3 * Math.sin(2 * Math.PI * 5 * t / 2)); }
    let m = 0; for (const x of o) m = Math.max(m, Math.abs(x)); if (m > 0) for (let i = 0; i < n; i++) o[i] *= 0.7 / m;
    return wav(o);
  }
  function archivos(sup) {
    if (!activas(sup).includes('nieve') || !config(sup.nieve).sonido) return [];
    return [{ ruta: 'extension/sfx/nieve_crujido.wav', datos: crujido() }];
  }

  // ---- Lua: partes comunes (una vez, antes de la primera familia propia) ----
  const LUA_COMUN = String.raw`
-- ===== M7-F · nieve y hielo dinámicos (src/superficie_nieve.js): solo visual, partículas y sonido. NO cambia la física. =====
-- Reglas propias (no mediciones). La nieve nunca se vuelve hielo (no escribe S). Campos por celda (núcleo, 0..1 salvo P):
--   nieve: H huella (profundidad visual), C compactación, R nieve suelta removida de la rodada, L nieve acumulada (cordón/camellón);
--   hielo: S pulido, R rayado (clavos), L nieve arrastrada desde la nieve, A agua encima (RainFX/lluvia).
-- Todo lo de CSP va en pcall y se crea recién la primera vez que una rueda pisa nieve o hielo (sin nieve/hielo, nada cambia).
local NVH = (function()
  local NV = { est = { nieve = 0, hielo = 0, polvo = 0, terrones = 0, cristales = 0, gotas = 0, desplazada = 0, arrastrada = 0, parches = 0,
    dibujados = 0, recalculos = 0, escaneadas = 0 }, clima = { lluvia = 0, temp = nil }, wi = {}, autos = {}, usado = false }
  local K = {
    on = cfgv('nieveDinamica', __on__), kN = clamp(cfgv('nieveIntensidad', __intensidadNieve__), 0, 2), kH = clamp(cfgv('hieloIntensidad', __intensidadHielo__), 0, 2),
    nC = clamp(cfgv('nievePasadas', __pasadasCompacta__), 2, 60), nR = clamp(cfgv('nieveRemovida', __pasadasRemovida__), 1, 60),
    nS = clamp(cfgv('hieloPasadas', __pasadasPulido__), 2, 100),
    recN = clamp(cfgv('nieveRecuperacion', __recuperacionNieve__), 0, 1), recH = clamp(cfgv('hieloRecuperacion', __recuperacionHielo__), 0, 1),
    polvo = clamp(cfgv('nievePolvo', __polvo__), 0, 2), son = cfgv('nieveSonido', __sonido__), clavos = cfgv('hieloClavos', __clavos__),
    clima = cfgv('nieveClima', __clima__), huellas = cfgv('nieveHuellas', __huellas__), capa = cfgv('nieveCapa', __capa__),
    ori = clamp(floor(cfgv('capaOrientacion', 0)), 0, 7),
  }
  if CFG.son == 0 then K.son = 0 end
  NV.K = K
  -- ritmo por pasada a intensidad plena: después de n pasadas con d = 1 el estado llega al 95 % (1 − 0,05^(1/n))
  local function ritmo(n) return 1 - 0.05 ^ (1 / n) end
  NV.aC, NV.aR, NV.aS = ritmo(K.nC), ritmo(K.nR), ritmo(K.nS)
  NV.ritmo = ritmo
  -- recuperación (nevada que vuelve a cubrir / escarcha que vuelve): fracción por minuto; f = (1 − rec)^(minutos)
  function NV.factorRec(rec, seg) if rec <= 0 or seg <= 0 then return 1 end if rec >= 1 then return 0 end return (1 - rec) ^ (seg / 60) end

  -- ---- parches visuales: 1 m × 1 m (4 × 4 celdas), anillo fijo por perfil, un shaderedQuad por parche cercano (modo multiplicar) ----
  local PF = SUP.perfil
  local NPMAX = PF.parches * 2
  local TOPE_DIB = ({ bajo = 96, medio = 192, alto = 384 })[PF.n] or 192 -- parches dibujados por cuadro (propio; M4 dibuja ≤ 96 capas)
  NV.topeDib = TOPE_DIB
  local PKEY, PFAM, PY, PDIR, PVAL, PS, PT, PIDX, PCX, PCZ = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
  local EX_, EZ_ = { {}, {}, {}, {} }, { {}, {}, {}, {} }
  -- orden de las esquinas del quad (u = carril, v = estación). capaOrientacion (0–7, la misma clave de M4, solo ext_config) gira o
  -- espeja el orden si en AC la capa aparece girada (el SDK no documenta qué esquina es Tex = (0, 0))
  local ESQ_U, ESQ_V, PKN, ESQ = { 0, 0, 1, 1 }, { 0, 1, 1, 0 }, { 'p1', 'p2', 'p3', 'p4' }, {}
  for j = 1, 4 do local k = (j - 1 + K.ori) % 4 if K.ori >= 4 then k = (4 - j + K.ori) % 4 end ESQ[j] = k + 1 end
  local np, cab = 0, 0
  local function parcheDe(key)
    local sec = floor(key / 524288)
    local r = key - sec * 524288
    local i = floor(r / 64)
    local j = r - i * 64
    return sec * 524288 + (i - i % 4) * 64 + (j - j % 4)
  end
  local function registrar(key, fam, y)
    local pk = parcheDe(key)
    local p = PIDX[pk]
    if p then PDIR[p] = true if fam == 2 then PFAM[p] = 2 end return p end
    cab = cab % NPMAX + 1
    p = cab
    if PKEY[p] then PIDX[PKEY[p]] = nil else np = np + 1 end
    PKEY[p], PFAM[p], PY[p], PDIR[p] = pk, fam, y or 0, true
    local s, t = SUP.centro(pk) -- centro de la celda de la esquina
    PS[p], PT[p] = s - 0.125, t - 0.125
    PVAL[p] = PVAL[p] or { A = {}, B = {}, L = {}, W = {} }
    -- esquinas y centro en el mundo (el eje no cambia: se calculan una vez por parche)
    PCX[p], PCZ[p] = SUP.mundo(PS[p] + 0.5, PT[p] + 0.5)
    for c = 1, 4 do local q = ESQ[c] EX_[c][p], EZ_[c][p] = SUP.mundo(PS[p] + ESQ_V[q], PT[p] + ESQ_U[q]) end
    PIDX[pk] = p
    NV.est.parches = NV.est.parches + 1
    return p
  end
  NV.registrar, NV.parcheDe = registrar, parcheDe
  -- sesión nueva en modo etapa: el núcleo borra las celdas; los parches también (pista intacta)
  function NV.limpiar() for p = 1, NPMAX do PKEY[p] = nil end PIDX, np, cab = {}, 0, 0 end
  SUP.alSesion(function(_, reinicio) if reinicio and SUP.cfg.persist == 0 then NV.limpiar() end end)
  NV.nParches = function() return np end
  NV.parche = function(key) return PIDX[parcheDe(key)] end
  NV.valores = function(p) return PVAL[p] end
  -- familia (num) de una ranura: C.familia del núcleo (M7-G)
  local function famSlot(slot) return SUP.C.familia(slot) end
  NV.famSlot = famSlot
  -- valores de un parche: 4 × 4 por canal (fila = estación a lo largo, columna = carril), con la recuperación visual desde la última pasada
  local C = SUP.C
  local function recalcular(p)
    local V, pk, hielo = PVAL[p], PKEY[p], PFAM[p] == 2
    local rec = hielo and K.recH or K.recN
    local lluvia = hielo and NV.clima.lluvia or 0
    for r = 0, 3 do
      for c = 0, 3 do
        local q = r * 4 + c + 1
        local slot = SUP.C.buscar(pk + r * 64 + c)
        if slot then
          local f = rec > 0 and NV.factorRec(rec, T - C.ultima(slot)) or 1
          if hielo then
            V.A[q], V.B[q], V.L[q], V.W[q] = C.get(slot, 'S') * f, C.get(slot, 'R') * f, C.get(slot, 'L'), max(C.get(slot, 'A'), lluvia * 0.6)
          else
            V.A[q], V.B[q], V.L[q], V.W[q] = C.get(slot, 'H') * f, C.get(slot, 'C') * (f ^ 0.5), C.get(slot, 'L') * f, C.get(slot, 'R') * f
          end
        else V.A[q], V.B[q], V.L[q], V.W[q] = 0, 0, 0, 0 end
      end
    end
    PDIR[p] = false
    NV.est.recalculos = NV.est.recalculos + 1
    return V
  end
  NV.recalcular = recalcular

  -- shaders (multiplicar: oscurecen lo que ya está dibujado con su luz; no aclaran). Grilla 4 × 4 interpolada (como la capa de M4).
  local GRILLA = [[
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
]]
  -- nieve: u = carril (t), v = estación (s). h huella, c compactación, l cordón, w suelta removida.
  NV.SH_NIEVE = GRILLA .. [[
float4 main(PS_IN pin) {
  float2 uv = pin.Tex;
  float h = bil(gA0, gA1, gA2, gA3, uv), c = bil(gB0, gB1, gB2, gB3, uv), l = bil(gL0, gL1, gL2, gL3, uv), w = bil(gW0, gW1, gW2, gW3, uv);
  if (h + c + l + w < 0.02) discard;
  float2 q = (uv + gOrigen) * 14;
  float n = 0.6 * ruido(q) + 0.4 * ruido(q * 2.3 + 1.7);
  float tacos = 0.5 + 0.5 * sin((uv.y + gOrigen.y) * 6.2832 * 9);   // dibujo del neumático (~11 cm) en la nieve suelta
  float sombra = saturate(h) * (0.15 + 0.06 * tacos * (1 - c)) * (1 + 0.5 * gHum);
  float3 f = 1 - sombra * float3(1.0, 0.96, 0.86);                      // sombra azulada de la huella
  f *= 1 - (0.08 + 0.05 * gHum) * saturate(c) * (0.75 + 0.25 * n);     // compactada: más gris y lisa
  f *= 1 - 0.06 * saturate(w) * n;                                     // nieve removida: fondo irregular
  f *= 1 - 0.07 * saturate(l) * (0.4 + 0.6 * n);                       // cordón: grumos
  return float4(lerp(float3(1, 1, 1), f, gFuerza), 1);
}]]
  -- hielo: s pulido (más oscuro, vetas a lo largo de la marcha), r rayado (líneas finas), l nieve arrastrada (tapa el pulido), w agua
  NV.SH_HIELO = GRILLA .. [[
float4 main(PS_IN pin) {
  float2 uv = pin.Tex;
  float s = bil(gA0, gA1, gA2, gA3, uv), r = bil(gB0, gB1, gB2, gB3, uv), l = bil(gL0, gL1, gL2, gL3, uv), w = bil(gW0, gW1, gW2, gW3, uv);
  if (s + r + l + w < 0.02) discard;
  float2 g = uv + gOrigen;
  float veta = ruido(float2(g.x * 40, g.y * 1.5));
  float raya = step(0.8, ruido(float2(g.x * 60, g.y * 25)));
  float3 f = 1 - saturate(s) * (0.09 + 0.06 * veta) * float3(1.0, 0.97, 0.9);
  f *= 1 - 0.1 * saturate(r) * raya;
  f *= 1 - 0.1 * saturate(w);
  f = lerp(f, float3(1, 1, 1), saturate(l) * 0.8);
  return float4(lerp(float3(1, 1, 1), f, gFuerza), 1);
}]]
  local quad = { nil, nil } -- [1] nieve, [2] hielo
  local CANAL = { 'A', 'B', 'L', 'W' }
  local NOMBRE = {} for _, k in ipairs(CANAL) do NOMBRE[k] = {} for r = 0, 3 do NOMBRE[k][r] = 'g' .. k .. r end end
  function NV.crearDibujo()
    for f = 1, 2 do
      local V = { gOrigen = vec2(0, 0), gFuerza = 1, gHum = 0 }
      for _, k in ipairs(CANAL) do for r = 0, 3 do V[NOMBRE[k][r]] = vec4(0, 0, 0, 0) end end
      quad[f] = { p1 = vec3(0, 0, 0), p2 = vec3(0, 0, 0), p3 = vec3(0, 0, 0), p4 = vec3(0, 0, 0), async = true, cacheKey = 46500 + f,
        shader = f == 1 and NV.SH_NIEVE or NV.SH_HIELO, values = V }
    end
  end
  NV.dibujo = { parches = 0, error = nil }
  -- escaneo (solo con persistencia): las celdas que el núcleo carga de ac.storage no pasan por «pasada»; se buscan cerca de la cámara,
  -- unas pocas filas de 1 m por cuadro, para que lo guardado se vea sin esperar otra pasada
  local esc = { k = 0, hint = nil }
  local NUMN, NUMH = __numNieve__, __numHielo__
  local function escanear(camx, camz)
    local s0, _, kseg = SUP.proyectar(camx, camz, esc.hint)
    if not s0 then local sa = SUP.sAutos[0] if not sa then return end s0 = sa else esc.hint = kseg end
    local W = floor(PF.lodTodo)
    for _ = 1, 2 do
      esc.k = esc.k % (2 * W + 1) + 1
      local s = s0 - W + esc.k - 1
      for b = 0, 15 do
        local key = SUP.clave(s, -8 + b + 0.125)
        if key then
          local pk = parcheDe(key)
          if not PIDX[pk] then
            for q = 0, 15 do
              local slot = SUP.C.buscar(pk + floor(q / 4) * 64 + q % 4)
              if slot then
                local fn = famSlot(slot)
                if fn == NUMN or fn == NUMH then local _, y = C.mundo(slot) registrar(pk, fn == NUMH and 2 or 1, y) break end
              end
            end
          end
        end
      end
      NV.est.escaneadas = NV.est.escaneadas + 1
    end
  end
  local refresco = 0
  function NV.dibujar(camx, camy, camz)
    if SUP.cfg.persist ~= 0 then escanear(camx, camz) end
    if K.capa == 0 or np == 0 or not quad[1] then NV.dibujo.parches = 0 return end
    local ok, e = pcall(function()
      local n, r2a, r2b = 0, PF.lodTodo * PF.lodTodo, PF.lodParches * PF.lodParches
      local blend = false
      -- refresco lento (recuperación y celdas liberadas): unos pocos parches por cuadro aunque no tengan pasadas nuevas
      for _ = 1, 4 do refresco = refresco % NPMAX + 1 if PKEY[refresco] then PDIR[refresco] = true end end
      for pasoD = 1, 2 do -- 1: cerca (lodTodo), 2: hasta lodParches, con el tope del perfil
        for j = 0, NPMAX - 1 do
          if n >= TOPE_DIB then break end
          local p = (cab - 1 - j) % NPMAX + 1
          if PKEY[p] then
            local dx, dz = PCX[p] - camx, PCZ[p] - camz
            local d2 = dx * dx + dz * dz
            if (pasoD == 1 and d2 < r2a) or (pasoD == 2 and d2 >= r2a and d2 < r2b) then
              local V = PDIR[p] and recalcular(p) or PVAL[p]
              local Q = quad[PFAM[p]]
              local U = Q.values
              for ci = 1, 4 do
                local k = CANAL[ci]
                local t, nom = V[k], NOMBRE[k]
                for r = 0, 3 do local q = U[nom[r]] q.x, q.y, q.z, q.w = t[r * 4 + 1], t[r * 4 + 2], t[r * 4 + 3], t[r * 4 + 4] end
              end
              U.gOrigen.x, U.gOrigen.y = PT[p], PS[p]
              U.gHum = PFAM[p] == 1 and NV.clima.hum or 0
              local y = PY[p] + 0.004
              for c = 1, 4 do local P = Q[PKN[c]] P.x, P.y, P.z = EX_[c][p], y, EZ_[c][p] end
              if not blend then
                blend = true
                render.setBlendMode(render.BlendMode.BlendMultiply)
                render.setDepthMode(render.DepthMode.ReadOnlyLessEqual)
              end
              render.shaderedQuad(Q)
              n = n + 1
            end
          end
        end
      end
      NV.dibujo.parches = n
      NV.est.dibujados = NV.est.dibujados + n
      if blend then render.setBlendMode(render.BlendMode.AlphaBlend) end
    end)
    if not ok and not NV.dibujo.error then NV.dibujo.error = tostring(e) aviso('nieve/hielo: ' .. NV.dibujo.error) end
  end

  -- ---- por auto (antes del núcleo): patinamiento, agua bajo la rueda, nieve arrastrada y sonido. Solo con ruedas en nieve/hielo ----
  local SECC = SUP.secciones
  local function famRueda(wh)
    if not SECC then return nil end
    local i = tonumber(wh.surfaceSectionIndex)
    local k = i and SECC[i]
    local F = k and SUP.porClave[k]
    return F and F.id or nil
  end
  local ARRASTRE_M = 8 -- metros de hielo en los que una rueda que sale de la nieve todavía deja nieve (propio)
  function NV.auto(ci, c, camx, camy, camz, presupuesto)
    local hay = false
    for w = 0, 3 do
      local wh = c.wheels[w]
      local f = famRueda(wh)
      local k = ci * 4 + w
      local I = NV.wi[k]
      if f == 'nieve' or f == 'hielo' then
        if not I then I = { arr = 0, slip = 0, agua = 0 } NV.wi[k] = I end
        hay = true
        local cp = wh.contactPoint
        local x, z = cp and cp.x or c.position.x, cp and cp.z or c.position.z
        if f == 'nieve' then I.arr = 1
        elseif I.arr > 0 and I.x then I.arr = max(0, I.arr - sqrt((x - I.x) ^ 2 + (z - I.z) ^ 2) / ARRASTRE_M) end
        I.x, I.z, I.f = x, z, f
        -- patinamiento (SDK: ndSlip; respaldo slipRatio/slipAngle; sin el campo, 0) y agua de RainFX bajo la rueda (campo visto en la PC)
        local sl = tonumber(wh.ndSlip)
        if not sl then local sr, sa = tonumber(wh.slipRatio) or 0, tonumber(wh.slipAngle) or 0 sl = abs(sr) + abs(sa) / 10 end
        I.slip = clamp(sl, 0, 1)
        I.agua = clamp((tonumber(wh.waterThickness) or 0) / 0.002, 0, 1)
        I.ancho = tonumber(wh.tyreWidth) or 0.2
      elseif I then I.arr, I.f = 0, nil end
    end
    if hay then
      NV.usado = true
      local A = NV.autos[ci]
      if not A then A = {} NV.autos[ci] = A end
      local P = c.position
      A.x, A.y, A.z, A.v, A.t = P.x, P.y, P.z, (tonumber(c.speedKmh) or 0) / 3.6, T
      A.d2 = (P.x - camx) ^ 2 + (P.y - camy) ^ 2 + (P.z - camz) ^ 2
      local nn = 0 for w = 0, 3 do local I = NV.wi[ci * 4 + w] if I and I.f == 'nieve' then nn = nn + 1 end end
      A.nieve = nn
      if A.look == nil then A.look = {} end
      A.look.x, A.look.z = c.look.x, c.look.z
    elseif NV.autos[ci] then NV.autos[ci].nieve = 0 end
    return presupuesto
  end
  function NV.info(R) if not R or not R.ci then return nil end return NV.wi[R.ci * 4 + R.w] end

  -- ---- partículas: Smoke de la PC (crear/emitir probado por la sonda P0) + pool común de gotas/terrones del núcleo ----
  local humo = nil -- { nieve, cristal }
  local function crearHumo()
    if humo then return humo end
    humo = {}
    pcall(function()
      humo.nieve = ac.Particles.Smoke({ color = rgbm(0.93, 0.95, 0.99, 0.55), colorConsistency = 0.9, thickness = 0.35, life = 1.3, size = 0.22,
        spreadK = 0.7, growK = 0.5, targetYVelocity = -0.35 })
      humo.cristal = ac.Particles.Smoke({ color = rgbm(0.85, 0.92, 1.0, 0.3), colorConsistency = 0.95, thickness = 0.15, life = 0.6, size = 0.08,
        spreadK = 0.4, growK = 0.2, targetYVelocity = -0.6 })
    end)
    return humo
  end
  local pos, vel = nil, nil
  local function emitir(h, x, y, z, vx, vy, vz, n)
    if not h or n <= 0 then return 0 end
    if not pos then pos, vel = vec3(0, 0, 0), vec3(0, 0, 0) end
    pos.x, pos.y, pos.z, vel.x, vel.y, vel.z = x, y, z, vx, vy, vz
    local ok = pcall(h.emit, h, pos, vel, n)
    return ok and n or 0
  end
  NV.emitir, NV.crearHumo = emitir, crearHumo
  NV.NIEVE_COL = { 0.93, 0.95, 0.98, 0.95, 0.05 } -- terrón de nieve (pool común: r, g, b, alfa, brillo)
  NV.AGUA_COL = { 0.55, 0.6, 0.66, 0.45, 0.25 }   -- gota de agua sobre el hielo

  -- ---- sonido: crujido por auto en nieve (máx. 2 loops, nunca uno por rueda), volumen según velocidad y nieve suelta ----
  local LOOPS, sonidoOk = nil, true
  local carpeta = nil
  local function crearLoops()
    if LOOPS or not sonidoOk then return LOOPS end
    LOOPS = {}
    pcall(function() carpeta = ac.getFolder(ac.FolderID.ScriptOrigin) end)
    for j = 1, 2 do
      local ok, e = pcall(function()
        local ev = ac.AudioEvent.fromFile({ filename = (carpeta or '.') .. '/sfx/nieve_crujido.wav', use3D = true, loop = true, minDistance = 2, maxDistance = 50 }, false)
        ev.volume = 0 ev.cameraInteriorMultiplier = 0.5
        LOOPS[j] = { ev = ev, auto = -1, vol = 0 }
      end)
      if not ok then sonidoOk = false LOOPS = {} aviso('nieve: sin sonido: ' .. tostring(e)) break end
    end
    return LOOPS
  end
  function NV.audio(dt)
    if K.son == 0 or not NV.usado then return end
    -- los 2 autos más cercanos a la cámara con ruedas en nieve
    local a1, a2, d1, d2 = nil, nil, 1e18, 1e18
    for ci, A in pairs(NV.autos) do
      if A.nieve > 0 and T - A.t < 0.5 and A.v > 1 and A.d2 < 2500 then
        if A.d2 < d1 then a2, d2, a1, d1 = a1, d1, ci, A.d2 elseif A.d2 < d2 then a2, d2 = ci, A.d2 end
      end
    end
    if not a1 and not LOOPS then return end
    local L = crearLoops()
    local quien = { a1, a2 }
    for j, Lp in ipairs(L) do
      local ci = quien[j]
      local A = ci and NV.autos[ci]
      local meta = 0
      if A then meta = clamp(A.v / 20, 0, 1) * (A.nieve / 4) * (0.4 + 0.6 * (A.suelta or 1)) * CFG.vol end
      Lp.vol = Lp.vol + (meta - Lp.vol) * min(1, dt * 6)
      pcall(function()
        if A then Lp.ev:setPosition(vec3(A.x, A.y, A.z)) Lp.ev.pitch = 0.8 + 0.4 * min(1, A.v / 30) end
        Lp.ev.volume = Lp.vol
        if Lp.vol > 0.01 and not Lp.ev:isPlaying() then Lp.ev:start() elseif Lp.vol <= 0.01 and Lp.ev:isPlaying() then Lp.ev:stop() end
      end)
      Lp.auto = ci or -1
    end
  end
  NV.loops = function() return LOOPS end

  -- ---- clima (solo visual y solo si CSP lo da): sim.rainWetness (SDK) → agua sobre el hielo y nieve húmeda; temperatura ambiente
  -- (sim.ambientTemperature, SIN verificar) > 0 °C → película de agua sobre el hielo y nieve más oscura. Sin datos: sin efecto. ----
  NV.clima.hum = 0
  local ultClima = -10
  function NV.antes(dt)
    if K.clima == 0 or not NV.usado or T - ultClima < 1 then return end
    ultClima = T
    local sim = nil
    pcall(function() sim = ac.getSim() end)
    if not sim then return end
    local lluvia, temp = 0, nil
    pcall(function() lluvia = clamp(tonumber(sim.rainWetness) or 0, 0, 1) end)
    pcall(function() temp = tonumber(sim.ambientTemperature) end)
    NV.clima.lluvia, NV.clima.temp = lluvia, temp
    local deshielo = temp and clamp(temp / 6, 0, 1) or 0
    NV.clima.lluvia = max(lluvia, deshielo * 0.5)
    NV.clima.hum = max(lluvia, deshielo)
  end
  function NV.diag(D)
    if not NV.usado then return end
    D.nieve = { est = NV.est, parches = np, dibujados = NV.dibujo.parches, clima = NV.clima, sonido = K.son ~= 0 and sonidoOk,
      loops = LOOPS and #LOOPS or 0, error = NV.dibujo.error }
  end
  return NV
end)()
M7NIEVE = NVH
`;

  // ---- familia nieve ----
  const LUA_NIEVE = String.raw`
-- familia «nieve» (M7-F): SNOW, POWDER. Campos P, C, R, L, H. Nunca escribe S: la nieve no se vuelve hielo por pasadas.
do
  local NV, K, C = NVH, NVH.K, SUP.C
  -- nieve desplazada afuera de la cubierta: cordón exterior y camellón entre las ruedas. Cerca del
  -- tope de celdas solo suma a vecinas que ya existen (crear una puede hacer que el núcleo libere celdas en medio de la pasada).
  local function lado(slot, dt_, cant)
    if cant <= 0 then return end
    local v = C.vecina(slot, dt_, SUP.ncel() < SUP.perfil.celdas - 8)
    if v then C.sumar(v, 'L', cant) local _, y = C.mundo(v) NV.registrar(SUP.clave(C.centro(v)), 1, y) NV.est.desplazada = NV.est.desplazada + cant end
  end
  registrarFamilia({ id = 'nieve', num = __numNieve__, claves = { __clavesNieve__ }, campos = { 'P', 'C', 'R', 'L', 'H' }, __dibujar__
    marca = (K.huellas ~= 0 and K.on ~= 0) and { 0.8, 0.83, 0.9, 0.5 } or nil,
    pasada = function(slot, d, R, C_)
      if K.on == 0 then return end
      NV.est.nieve = NV.est.nieve + 1
      local k = clamp(d * K.kN, 0, 2)
      local p, c0, r0, h0, l0 = C.get(slot, 'P'), C.get(slot, 'C'), C.get(slot, 'R'), C.get(slot, 'H'), C.get(slot, 'L')
      -- huella: la primera pasada sobre nieve intacta marca fuerte; después la rodada se compacta más de lo que se hunde
      local dh = (p <= 1 and 0.55 or 0.12) * (1 - 0.6 * c0)
      C.set(slot, 'H', h0 + (1 - h0) * min(1, dh * k))
      -- compactación progresiva (95 % en nievePasadas pasadas plenas); el cordón pisado se aplasta y compacta un poco más
      C.set(slot, 'C', c0 + (1 - c0) * min(1, NV.aC * k * (1 + 0.5 * l0)))
      -- nieve suelta que sale de la rodada (95 % en nieveRemovida pasadas) → mitad a cada costado de la cubierta (cordón y camellón)
      local quita = (1 - r0) * min(1, NV.aR * k)
      C.set(slot, 'R', r0 + quita)
      if l0 > 0 then C.set(slot, 'L', l0 * (1 - min(1, 0.6 * k))) end
      local _, y = C.mundo(slot)
      NV.registrar(SUP.clave(C.centro(slot)), 1, y)
      -- a cada costado de la cubierta: la celda siguiente a la última muestra del núcleo (centro de la rueda del cuadro anterior
      -- ± 0,45·ancho + una celda). Todas las celdas de la rodada empujan a la misma celda de cada lado (cordón angosto, sin una fila
      -- de celdas por muestra). Sin rueda (pasada por red): ±0,5 m.
      local _, tc = C.centro(slot)
      local I = NV.info(R)
      local base, half = (R and R.ut) or tc, (I and I.ancho or 0.2) * 0.45 + 0.25
      if not (R and R.ut) then half = 0.5 end
      lado(slot, base + half - tc, quita * 0.5)
      lado(slot, base - half - tc, quita * 0.5)
    end,
    recuperar = function(slot, seg, C_)
      if K.recN <= 0 then return end
      local f = NV.factorRec(K.recN, seg)
      C.set(slot, 'H', C.get(slot, 'H') * f) C.set(slot, 'R', C.get(slot, 'R') * f) C.set(slot, 'L', C.get(slot, 'L') * f)
      C.set(slot, 'C', C.get(slot, 'C') * f ^ 0.5)
    end,
    -- polvo de nieve (Smoke) según velocidad y nieve suelta; terrones (pool común) con nieve suelta y > 30 km/h
    particulas = function(R, wh, v, C_, presupuesto, slot)
      if K.on == 0 or K.polvo <= 0 or v < 3 then return 0 end
      local suelta = 1
      if slot then suelta = (1 - C.get(slot, 'R')) * (1 - 0.7 * C.get(slot, 'C')) end
      local A = NV.autos[R.ci]
      if A then A.suelta = suelta end
      local tasa = clamp((v - 3) / 25, 0, 1) * (0.25 + 0.75 * suelta) * K.polvo * 30 -- partículas por segundo por rueda (propio)
      R.nvAc = min(3, (R.nvAc or 0) + tasa * DT)
      -- terrones (balísticos, pool común): solo con nieve suelta y > 30 km/h (hasta 6 por segundo por rueda, propio)
      R.nvTe = min(2, (R.nvTe or 0) + clamp((v - 8.3) / 20, 0, 1) * max(0, suelta - 0.3) * K.polvo * 6 * DT)
      if not wh.contactPoint then return 0 end
      local n = min(floor(R.nvAc), 2, presupuesto)
      local cp, o = wh.contactPoint, wh.outside
      local lx, lz = A and A.look.x or 0, A and A.look.z or 0
      local ox, oz = o and o.x or 0, o and o.z or 0
      local usadas = 0
      if n > 0 then
        R.nvAc = R.nvAc - n
        local h = NV.crearHumo()
        usadas = NV.emitir(h.nieve, cp.x - lx * 0.3, cp.y + 0.1, cp.z - lz * 0.3, -lx * v * 0.25 + ox * 1.2, 0.8 + 0.04 * v, -lz * v * 0.25 + oz * 1.2, n)
        NV.est.polvo = NV.est.polvo + usadas
      end
      if R.nvTe >= 1 and usadas < presupuesto then
        R.nvTe = R.nvTe - 1
        local m = 0.4 + 0.6 * rnd()
        if soltar(cp.x, cp.y + 0.05, cp.z, -lx * v * 0.2 + ox * (1 + m), 1.2 + 2 * m, -lz * v * 0.2 + oz * (1 + m), 2, NV.NIEVE_COL, 0, cp.y) then
          NV.est.terrones = NV.est.terrones + 1 usadas = usadas + 1
        end
      end
      return usadas
    end,
  })
end
`;

  // ---- familia hielo ----
  const LUA_HIELO = String.raw`
-- familia «hielo» (M7-F): ICE. Campos P, S (pulido), R (rayado de clavos), L (nieve arrastrada), A (agua encima). Solo visual.
do
  local NV, K, C = NVH, NVH.K, SUP.C
  registrarFamilia({ id = 'hielo', num = __numHielo__, claves = { __clavesHielo__ }, campos = { 'P', 'S', 'R', 'L', 'A' }, __dibujar__
    marca = (K.huellas ~= 0 and K.on ~= 0) and { 0.72, 0.74, 0.78, 0.35 } or nil,
    pasada = function(slot, d, R, C_)
      if K.on == 0 then return end
      NV.est.hielo = NV.est.hielo + 1
      local I = NV.info(R)
      local slip = I and I.slip or 0
      local k = clamp(d * K.kH * (1 + 1.5 * slip), 0, 3)
      local s0, r0 = C.get(slot, 'S'), C.get(slot, 'R')
      -- pulido: sube con cada pasada y más con patinamiento (95 % en hieloPasadas pasadas plenas sin patinar)
      C.set(slot, 'S', s0 + (1 - s0) * min(1, NV.aS * k))
      -- clavos: rayan (más rugosidad visual); sin clavos el pulido borra de a poco el rayado anterior
      if K.clavos ~= 0 then C.set(slot, 'R', r0 + (1 - r0) * min(1, NV.aS * 1.5 * k)) elseif r0 > 0 then C.set(slot, 'R', r0 * (1 - min(1, 0.3 * NV.aS * k))) end
      -- borde con la nieve: una rueda que viene de la nieve deja nieve los primeros metros; si no, la nieve suelta se va gastando
      local l0 = C.get(slot, 'L')
      if I and I.arr > 0 then
        local dep = 0.5 * I.arr * min(1, k)
        C.set(slot, 'L', l0 + (1 - l0) * dep) NV.est.arrastrada = NV.est.arrastrada + dep
      elseif l0 > 0 then C.set(slot, 'L', l0 * (1 - min(1, 0.35 * k))) end
      -- agua bajo la rueda (RainFX) o lluvia/deshielo (clima): película de agua (solo aspecto)
      local w = max(I and I.agua or 0, NV.clima.lluvia or 0)
      C.set(slot, 'A', max(w, C.get(slot, 'A') * 0.9)) -- sin agua nueva, el tránsito la va secando
      local _, y = C.mundo(slot)
      NV.registrar(SUP.clave(C.centro(slot)), 2, y)
    end,
    recuperar = function(slot, seg, C_)
      if K.recH <= 0 then return end
      local f = NV.factorRec(K.recH, seg)
      C.set(slot, 'S', C.get(slot, 'S') * f) C.set(slot, 'R', C.get(slot, 'R') * f) C.set(slot, 'A', C.get(slot, 'A') * f)
    end,
    -- cristales de hielo (Smoke fino) con patinamiento o clavos; gotas (pool común) con agua encima; polvo con nieve arrastrada
    particulas = function(R, wh, v, C_, presupuesto, slot)
      if K.on == 0 or v < 3 then return 0 end
      local I = NV.info(R)
      local slip = I and I.slip or 0
      local A = NV.autos[R.ci]
      local lx, lz = A and A.look.x or 0, A and A.look.z or 0
      local cp, o = wh.contactPoint, wh.outside
      local ox, oz = o and o.x or 0, o and o.z or 0
      local usadas = 0
      local tasa = (max(0, slip - 0.15) * 40 + (K.clavos ~= 0 and clamp(v / 30, 0, 1) * 6 or 0)) * K.polvo
      if slot then tasa = tasa + C.get(slot, 'L') * clamp((v - 3) / 25, 0, 1) * 15 * K.polvo end
      R.hlAc = min(3, (R.hlAc or 0) + tasa * DT)
      if not cp then return 0 end
      local n = min(floor(R.hlAc), 2, presupuesto)
      if n > 0 then
        R.hlAc = R.hlAc - n
        local h = NV.crearHumo()
        usadas = NV.emitir(h.cristal, cp.x - lx * 0.25, cp.y + 0.05, cp.z - lz * 0.25, -lx * v * 0.15 + ox * 0.8, 0.5, -lz * v * 0.15 + oz * 0.8, n)
        NV.est.cristales = NV.est.cristales + usadas
      end
      local agua = slot and C.get(slot, 'A') or 0
      if agua > 0.2 and v > 5 and usadas < presupuesto and rnd() < agua * 0.6 then
        local m = rnd()
        if soltar(cp.x, cp.y + 0.03, cp.z, -lx * v * 0.15 + ox * (0.8 + m), 0.8 + 1.5 * m, -lz * v * 0.15 + oz * (0.8 + m), 3, NV.AGUA_COL, 0, cp.y) then
          NV.est.gotas = NV.est.gotas + 1 usadas = usadas + 1
        end
      end
      return usadas
    end,
  })
end
`;
  // ganchos comunes (una vez): por auto, antes, después (audio), dibujo y diagnóstico, como una familia sin claves (no tiene celdas)
  const LUA_GANCHOS = String.raw`
registrarFamilia({ id = 'nieve_hielo_fx', auto = function(ci, c, camx, camy, camz, presupuesto) return NVH.auto(ci, c, camx, camy, camz, presupuesto) end,
  antes = function(dt) NVH.antes(dt) end, tras = function(dt) NVH.audio(dt) end, diag = function(D) NVH.diag(D) end,
  crearDibujo = function() NVH.crearDibujo() end })
`;
  // el dibujo de los parches (de las dos familias, un solo recorrido del anillo) va en el gancho dibujar de la PRIMERA familia propia
  // activa: el núcleo lo llama solo con SUP.activo
  const DIBUJAR = 'dibujar = function(C_, camx, camy, camz) NVH.dibujar(camx, camy, camz) end,';
  // Lua de una familia propia (null si no es nieve/hielo o no está en sup.familias). La primera activa lleva antes las partes comunes.
  function lua(id, sup) {
    const fams = activas(sup);
    if (!fams.includes(id)) return null;
    const N = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./superficie_nucleo.js') : G.SUP_NUCLEO;
    const F = N.FAMILIAS, o = config(sup.nieve), primera = fams[0] === id;
    const q = k => F[k].claves.map(x => `'${x}'`).join(', ');
    const rep = s => s.replace(/__(\w+)__/g, (m, k) => {
      if (k in o) return String(o[k]);
      if (k === 'numNieve') return String(F.nieve.num); if (k === 'numHielo') return String(F.hielo.num);
      if (k === 'clavesNieve') return q('nieve'); if (k === 'clavesHielo') return q('hielo');
      if (k === 'dibujar') return primera ? DIBUJAR : '';
      throw new Error('superficie_nieve: marcador desconocido ' + m);
    });
    return (primera ? rep(LUA_COMUN) + LUA_GANCHOS : '') + rep(id === 'nieve' ? LUA_NIEVE : LUA_HIELO);
  }
  const API = { PROPIAS, DEF, CLAVES, config, activas, extClaves, archivos, crujido, wav, SR, lua, LUA_COMUN, LUA_NIEVE, LUA_HIELO };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_NIEVE = API;
})(typeof window !== 'undefined' ? window : globalThis);
