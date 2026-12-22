// REFERENCIA CONGELADA (M7-E0, 16/12/2026): copia de src/efectos_agua.js en 4e3f469 (M4 antes del núcleo de superficie). Solo la usa
// tests/test_m7e0_nucleo_lua.py para comprobar que el agua migrada al núcleo se comporta igual. No editar.
// ---------- EFECTOS DE AGUA PARA CSP (M3-FX 15/12/2026 → M4 agua dinámica, 15/12/2026) ----------
// Script de pista de Custom Shaders Patch ([SCRIPT_...] en extension/ext_config.ini; la sonda P0 confirmó en la PC que carga con
// CSP 0.2.11: docs/misiones/mision4_2026_12_15/sonda_p0/RESULTADO.md). Sin CSP, AC ignora la sección y el script. El KN5 no cambia.
// M4: detección por rueda (las 4, de todos los autos) contra los descriptores de charcos de src/agua.js ([tipo, x, y, nivel, radio,
// hondura], DENTRO de extension/charcos.lua en coordenadas de AC: X = x, Y = nivel, Z = −y), salpicaduras con gotas propias
// (render.shaderedQuad, trayectoria balística) desde el borde exterior de cada rueda, estado de la pista por celdas (agua desplazada,
// barro expuesto, agua corrida al costado) que comparten todos los autos, capa visual en vivo sobre el charco (sin regenerar geometría),
// audio por auto (no por rueda), persistencia con ac.storage, red experimental con ac.OnlineEvent y diagnóstico en memoria compartida.
// APIs: las que la sonda P0 encontró en la PC (ac.getCar/getSim, wheels[i].contactPoint/outside/tyreWidth/loadK/waterThickness,
// ac.Particles.Smoke/Sparks, render.shaderedQuad, ac.storage, ac.writeMemoryMappedFile, ac.OnlineEvent). Ver
// docs/misiones/mision4_2026_12_15/IMPLEMENTADO.md.
(function (G) {
  // valores recomendados (botón «Valores recomendados»). Los avanzados en 1 = respuesta de diseño; ninguno es una medición física.
  const DEF = { on: true, salp: true, son: true, diag: true, k: 1, vol: 1, lat: 1, disp: 1, alt: 1, cant: 1, sensV: 1, sensP: 1, audP: 1,
    deg: true, degK: 1, pasadas: 10, desp: 1, huellas: 1, persist: 'etapa', reset: false, red: false };
  // id del control → [clave de DEF, tipo, mín, máx]
  const CTL = { 'fx_agua': ['on', 'b'], 'fx_salp': ['salp', 'b'], 'fx_sonido': ['son', 'b'], 'fx_diag': ['diag', 'b'], 'fx_int': ['k', 'n', 0, 2], 'fx_vol': ['vol', 'n', 0, 2],
    'fx_lat': ['lat', 'n', 0.25, 2], 'fx_disp': ['disp', 'n', 0.25, 2], 'fx_alt': ['alt', 'n', 0.25, 2], 'fx_cant': ['cant', 'n', 0.25, 2], 'fx_sensv': ['sensV', 'n', 0.25, 2], 'fx_sensp': ['sensP', 'n', 0.25, 2],
    'fx_audp': ['audP', 'n', 0, 2], 'fx_deg': ['deg', 'b'], 'fx_degk': ['degK', 'n', 0, 2], 'fx_pasadas': ['pasadas', 'n', 2, 50], 'fx_desp': ['desp', 'n', 0, 2], 'fx_huellas': ['huellas', 'n', 0, 2],
    'fx_persist': ['persist', 's', ['etapa', 'persistente']], 'fx_reset': ['reset', 'b'], 'fx_red': ['red', 'b'] };
  // controles de la interfaz (se guardan en el proyecto como cualquier input del panel)
  function cfg(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null), g = id => (d && d.getElementById ? d.getElementById(id) : null), o = {};
    for (const [id, [k, t, lo, hi]] of Object.entries(CTL)) { const e = g(id), v = DEF[k];
      if (t === 'b') o[k] = e ? !!e.checked : v;
      else if (t === 's') o[k] = e && lo.includes(e.value) ? e.value : v;
      else { const x = e ? parseFloat(e.value) : NaN; o[k] = isFinite(x) ? Math.max(lo, Math.min(hi, x)) : v; } }
    return o;
  }
  // «Valores recomendados»: vuelve los controles a DEF (no toca el interruptor general ni el diagnóstico)
  function recomendados(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null); if (!d || !d.getElementById) return 0; let n = 0;
    for (const [id, [k, t]] of Object.entries(CTL)) { if (id === 'fx_agua' || id === 'fx_diag') continue; const e = d.getElementById(id); if (!e) continue;
      if (t === 'b') e.checked = DEF[k]; else e.value = String(DEF[k]); n++; }
    return n;
  }
  const r3 = v => Math.round(v * 1000) / 1000, r2 = v => Math.round(v * 100) / 100;
  // tabla Lua plana {tipo, X, Y, Z, radio, hondura, …} en coordenadas de AC
  function datosLua(charcos) {
    const L = []; let fila = [];
    for (const c of charcos || []) { const [t, x, y, z, r, h] = c; if (![x, y, z, r, h].every(Number.isFinite)) continue;
      fila.push(`${t},${r2(x)},${r3(z)},${r2(-y)},${r3(r)},${r3(h)}`); if (fila.length === 8) { L.push('  ' + fila.join(', ') + ','); fila = []; } }
    if (fila.length) L.push('  ' + fila.join(', ') + ',');
    return 'local DATOS = {\n' + L.join('\n') + (L.length ? '\n' : '') + '}\n';
  }
  // hash FNV-1a (32 bit, 8 hex) de la tabla de charcos: clave del estado guardado y de los mensajes de red. Otra pista (u otra
  // generación con charcos distintos) no hereda un estado ajeno.
  function hash(charcos) { const s = datosLua(charcos); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }
  // M4 (pista de pruebas, misión §18): los charcos puestos a mano (objeto «charco», mallas 9751PUDDLE/9752POOL… de src/objetos.js) no
  // pasan por aguaMeshes y no tenían descriptor: el script no los veía. Acá se describen desde su malla (vértices al nivel del agua + 4 mm,
  // grilla de 0,12 m de aguaFill) en círculos cada 0,5 m, con la hondura = nivel − piso (suelo: aguaGround de src/agua.js). Tipo 4
  // (pozo / depresión). Así una pista de pruebas puede FORZAR charcos superficiales, intermedios y profundos donde se quiera.
  function charcosAMano(meshes, sueloAt) {
    const out = [], R = /^(\d+)(PUDDLE|POOL)$/;
    if (typeof sueloAt !== 'function') return out;
    for (const m of meshes || []) { const k = R.exec(m && m.name || ''); if (!k || +k[1] < 9750 || !m.v || !m.v.length) continue;
      const B = new Map();
      for (const v of m.v) { const q = Math.floor(v[0] / 0.5) + ',' + Math.floor(v[1] / 0.5); let b = B.get(q); if (!b) B.set(q, b = [0, 0, 0, 0]); b[0] += v[0]; b[1] += v[1]; b[2] += v[2]; b[3]++; }
      for (const [, b] of B) { if (b[3] < 3) continue; const x = b[0] / b[3], y = b[1] / b[3], nivel = b[2] / b[3] - 0.004, h = nivel - sueloAt(x, y);
        if (Number.isFinite(h) && h > 0.002) out.push([4, x, y, nivel, 0.32, Math.min(0.4, h)]); } }
    return out;
  }
  function resumen(charcos) { const n = [0, 0, 0, 0, 0]; let hMax = 0; for (const c of charcos || []) { n[c[0]] = (n[c[0]] || 0) + 1; hMax = Math.max(hMax, c[5]); } return { barro: n[1], huella: n[2], cuneta: n[3], pozo: n[4], total: (charcos || []).length, hMax }; }
  // sección del ext_config (solo si hay charcos y el efecto está activo). Claves en lowerCamelCase (recomendación del SDK).
  function extSeccion(c) {
    c = { ...DEF, ...c };
    const b = v => (v ? 1 : 0);
    return ['; M4: agua dinámica (salpicaduras, sonido y pista que se transforma con el tránsito). Script de pista de CSP; sin CSP no hace nada.',
      '; [SCRIPT_...] + SCRIPT = archivo.lua: verificado en la PC con CSP 0.2.11 (sonda P0, 15/12/2026).',
      '[SCRIPT_...]', 'SCRIPT = charcos.lua', `diagnostico = ${b(c.diag)}`, `salpicaduras = ${b(c.salp)}`, `sonido = ${b(c.son)}`, `intensidad = ${c.k}`, `volumen = ${c.vol}`,
      `lateral = ${c.lat}`, `dispersion = ${c.disp}`, `altura = ${c.alt}`, `cantidad = ${c.cant}`, `sensVel = ${c.sensV}`, `sensProf = ${c.sensP}`, `audioProf = ${c.audP}`,
      `degradacion = ${b(c.deg)}`, `intensidadDeg = ${c.degK}`, `pasadasPlenas = ${c.pasadas}`, `desplazamiento = ${c.desp}`, `huellas = ${c.huellas}`,
      `persistencia = ${c.persist === 'persistente' ? 1 : 0}`, `restablecer = ${b(c.reset)}`, `red = ${b(c.red)}`, ''].join('\r\n');
  }
  // ---- WAV sintéticos (mono, 16 bit, 22 050 Hz) ----
  const SR = 22050;
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function wav(f32) { const n = f32.length, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, f32[i])) * 32767), true); return new Uint8Array(b); }
  const normal = (a, pico) => { let m = 0; for (const x of a) m = Math.max(m, Math.abs(x)); if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= pico / m; return a; };
  // banda de ruido: pasa-bajos de un polo (fc) menos un pasa-bajos más lento (pasa-altos)
  function banda(src, fLo, fHi) { const aH = 1 - Math.exp(-2 * Math.PI * fHi / SR), aL = 1 - Math.exp(-2 * Math.PI * fLo / SR), o = new Float32Array(src.length); let y1 = 0, y2 = 0, z1 = 0;
    for (let i = 0; i < src.length; i++) { y1 += aH * (src[i] - y1); y2 += aH * (y1 - y2); z1 += aL * (y2 - z1); o[i] = y2 - z1; } return o; }
  // golpe de agua: impacto (ruido ancho, 25 ms), cuerpo (300–3000 Hz, ~120 ms) y burbujas/gotas (senos que suben de tono, 10–25 ms)
  function golpe(variante) { const R = rng(11 + variante * 7), n = Math.round(SR * (0.5 + 0.08 * variante)), ruido = new Float32Array(n); for (let i = 0; i < n; i++) ruido[i] = R() * 2 - 1;
    const anchoB = banda(ruido, 250, 7000), cuerpo = banda(ruido, 300 + 60 * variante, 2600 - 200 * variante), o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = anchoB[i] * Math.exp(-t / 0.025) * 1.2 + cuerpo[i] * Math.min(1, t / 0.006) * Math.exp(-t / (0.11 + 0.02 * variante)) * 1.6; }
    const nb = 10 + 3 * variante; for (let k = 0; k < nb; k++) { const t0 = 0.03 + 0.4 * R() ** 1.4, f0 = 600 + 1300 * R(), dur = 0.01 + 0.015 * R(), a = 0.15 + 0.35 * R() * Math.exp(-t0 / 0.25); let ph = 0;
      for (let i = Math.round(t0 * SR), j = 0; j < dur * SR * 4 && i < n; i++, j++) { const t = j / SR; ph += 2 * Math.PI * f0 * (1 + 2.5 * t / dur * 0.3) / SR; o[i] += a * Math.sin(ph) * Math.exp(-t / dur); } }
    const fade = Math.round(0.03 * SR); for (let i = 0; i < fade; i++) o[n - 1 - i] *= i / fade; return wav(normal(o, 0.8)); }
  // siseo de la cubierta en el agua (loop de 2 s sin clic: la cola se funde con el principio)
  function siseo() { const R = rng(5), T = 2, n = SR * T, X = Math.round(0.4 * SR), m = n + X, ruido = new Float32Array(m); for (let i = 0; i < m; i++) ruido[i] = R() * 2 - 1;
    const b = banda(ruido, 700, 6500), lo = banda(ruido, 120, 900), o = new Float32Array(n);
    const am = t => 0.75 + 0.15 * Math.sin(2 * Math.PI * 3 * t / T) + 0.1 * Math.sin(2 * Math.PI * 7 * t / T + 1.3); // ciclos enteros en 2 s
    for (let i = 0; i < m; i++) { const t = (i % n) / SR, s = (b[i] + 0.6 * lo[i]) * am(t); if (i < n) o[i] += s * (i < X ? i / X : 1); else o[i - n] += s * (1 - (i - n) / X); }
    for (let k = 0; k < 18; k++) { const t0 = R() * (T - 0.05), f0 = 900 + 1500 * R(), dur = 0.006 + 0.01 * R(), a = 0.2 + 0.3 * R(); let ph = 0;
      for (let i = Math.round(t0 * SR), j = 0; j < dur * SR * 4; i++, j++) { ph += 2 * Math.PI * f0 / SR; o[i % n] += a * Math.sin(ph) * Math.exp(-j / SR / dur); } }
    return wav(normal(o, 0.7)); }
  // ---- script Lua (M4). String.raw: las barras invertidas del Lua y del HLSL quedan tal cual ----
  const LUA = String.raw`
-- ===== M4: agua dinámica =====
-- Capas separadas (misión §16): 1 estado físico (celdas) · 2/3 visual del agua y del barro (parches) · 4 huellas (eventos por
-- rueda, dedup) · 5 partículas (pool fijo) · 6 audio (por auto) · 7 compartido (cola de eventos para red y para guardar).
-- Todo lo de CSP va dentro de pcall: si una API falta, esa parte se apaga y el resto sigue.
local N = math.floor(#DATOS / 6)
local floor, sqrt, exp, min, max, abs, cos, sin = math.floor, math.sqrt, math.exp, math.min, math.max, math.abs, math.cos, math.sin
local function clamp(x, a, b) if x < a then return a elseif x > b then return b end return x end
local function cfgv(k, d) local ok, v = pcall(ac.getTrackConfig, __cfgSection__, k, d) if ok and v ~= nil then return tonumber(v) or d end return d end
local CFG = {
  diag = cfgv('diagnostico', 1), salp = cfgv('salpicaduras', 1), son = cfgv('sonido', 1), k = clamp(cfgv('intensidad', 1), 0, 2), vol = clamp(cfgv('volumen', 1), 0, 2),
  lat = clamp(cfgv('lateral', 1), 0.25, 2), disp = clamp(cfgv('dispersion', 1), 0.25, 2), alt = clamp(cfgv('altura', 1), 0.25, 2),
  cant = clamp(cfgv('cantidad', 1), 0.25, 2), sensV = clamp(cfgv('sensVel', 1), 0.25, 2), sensP = clamp(cfgv('sensProf', 1), 0.25, 2),
  audP = clamp(cfgv('audioProf', 1), 0, 2),
  deg = cfgv('degradacion', 1), degK = clamp(cfgv('intensidadDeg', 1), 0, 2), pasadas = clamp(cfgv('pasadasPlenas', 10), 2, 50),
  desp = clamp(cfgv('desplazamiento', 1), 0, 2), huellas = clamp(cfgv('huellas', 1), 0, 2),
  persist = cfgv('persistencia', 0), reset = cfgv('restablecer', 0), red = cfgv('red', 0),
}
CFG.gotasPropias = cfgv('gotasPropias', 1) -- solo ext_config (diagnóstico): 0 = gotas con ac.Particles.Sparks en lugar del shader propio
CFG.capa = cfgv('capaVisual', 1)           -- solo ext_config (diagnóstico): 0 = sin la capa de agua desplazada / barro expuesto
-- MODO DEMO (solo ext_config, solo diagnóstico; no está en la interfaz): demoKmh > 0 trata al auto 0 como si avanzara a esa velocidad
-- en su dirección look (velocidad virtual para salpicaduras, audio y curvas) aunque esté quieto, y cada demoPasadaSeg segundos cuenta
-- una pasada nueva en las celdas bajo cada rueda que está en agua. demoKmh = 0 (por defecto): apagado, nada cambia.
CFG.brilloGotas = clamp(cfgv('brilloGotas', 1), 0.2, 3) -- solo ext_config: multiplica la luz de la escena en las gotas
CFG.demoKmh = clamp(cfgv('demoKmh', 0), 0, 300)
CFG.demoSeg = clamp(cfgv('demoPasadaSeg', 2), 0.25, 60)
local DEMO = CFG.demoKmh > 0 and { kmh = CFG.demoKmh, seg = CFG.demoSeg, pasadas = 0, prox = 0, ultima = -1 } or nil
local T, DT = 0, 0.016
local function log(...) if CFG.diag ~= 0 then pcall(ac.log, '[charcos]', ...) end end
local function aviso(m) pcall(ac.warn, '[charcos] ' .. m) end

-- ---------- datos: grilla de 4 m para buscar charcos ----------
local GR = 4
local grilla = {}
local function clave(cx, cz) return (cx + 524288) * 1048576 + (cz + 524288) end
for i = 0, N - 1 do
  local x, z = DATOS[i * 6 + 2], DATOS[i * 6 + 4]
  local q = clave(floor(x / GR), floor(z / GR))
  local l = grilla[q] if not l then l = {} grilla[q] = l end
  l[#l + 1] = i
end
local MEDIA_CUBIERTA = 0.08
-- agua bajo un punto: hondura, tipo, nivel y charco (índice 0..N-1). py = nil: sin ventana vertical (celdas, red, estado guardado).
-- margen > 0: también devuelve el charco si el punto está fuera pero a menos de margen del borde (hondura 0): borde del charco.
local function honduraEn(px, py, pz, margen)
  local cx, cz, hMax, tipo, niv, idx, borde = floor(px / GR), floor(pz / GR), 0, 0, nil, -1, nil
  margen = margen or 0
  for a = -1, 1 do for b = -1, 1 do
    local l = grilla[clave(cx + a, cz + b)]
    if l then for j = 1, #l do
      local i = l[j] * 6
      local dx, dz, r = px - DATOS[i + 2], pz - DATOS[i + 4], DATOS[i + 5] + MEDIA_CUBIERTA
      local d2, h = dx * dx + dz * dz, DATOS[i + 6]
      local dy = py and (py - DATOS[i + 3]) or 0
      if dy > -h - 0.1 and dy < 0.15 then
        if d2 < r * r then if h > hMax then hMax, tipo, niv, idx = h, DATOS[i + 1], DATOS[i + 3], l[j] end
        elseif margen > 0 and d2 < (r + margen) * (r + margen) and not borde then borde = l[j] end
      end
    end end
  end end
  if hMax <= 0 and borde then local i = borde * 6 return 0, DATOS[i + 1], DATOS[i + 3], borde end
  return hMax, tipo, niv, idx
end

-- ---------- materiales (misión §7). El color del barro es el aprobado (agua café con leche 88, 71, 52) ----------
-- k: cuánto se transforma con cada pasada (barro 1; la cuneta casi no se pisa y tiene fondo firme). Coeficientes de diseño, no medidos.
-- gota: albedo, alfa y brillo especular de las GOTAS (M4-VIS: en AC salían blancas). Agua sucia = café con leche/terroso, semitransparente; agua limpia
-- = gris verdoso oscuro y muy translúcida (lo que se ve es el fondo y el reflejo, nunca blanco). El shader multiplica por la luz.
local MAT = {
  { n = 'limpia', col = { 0.62, 0.64, 0.64, 0.42 }, gota = { 0.30, 0.33, 0.33, 0.28, 0.07 }, k = 0, tono = 1.05 },   -- 1 agua de lluvia de RainFX (waterThickness), sin charco nuestro
  { n = 'ripio', col = { 0.55, 0.53, 0.48, 0.55 }, gota = { 0.40, 0.35, 0.28, 0.45, 0.04 }, k = 0.5, tono = 1.02 },  -- 2 huella poco honda sobre ripio
  { n = 'huella', col = { 0.47, 0.42, 0.35, 0.7 }, gota = { 0.38, 0.31, 0.23, 0.55, 0.03 }, k = 0.8, tono = 0.98 },  -- 3 huella honda
  { n = 'cuneta', col = { 0.45, 0.42, 0.36, 0.65 }, gota = { 0.36, 0.31, 0.24, 0.5, 0.035 }, k = 0.3, tono = 0.96 }, -- 4 cuneta
  { n = 'pozo', col = { 0.5, 0.46, 0.39, 0.65 }, gota = { 0.40, 0.33, 0.24, 0.55, 0.03 }, k = 0.7, tono = 0.97 },    -- 5 pozo / depresión
  { n = 'barro', col = { 0.345, 0.278, 0.204, 0.88 }, gota = { 0.345, 0.278, 0.204, 0.62, 0.02 }, k = 1, tono = 0.9 },  -- 6 surco del barro (88, 71, 52)
}
local BARRO_OSCURO = { 0.24, 0.18, 0.12, 0.95 }
local GOTA_BARRO = { 0.27, 0.20, 0.13, 0.72, 0.015 } -- gota de barro removido (B de la celda): más oscura y algo más opaca, nunca opaca del todo
local function material(tipo, h)
  if tipo == 1 then return 6 elseif tipo == 2 then return h < 0.015 and 2 or 3 elseif tipo == 3 then return 4 elseif tipo == 4 then return 5 end
  return 1
end

-- ---------- 1) estado físico: celdas de 0,25 m (solo donde pasó una rueda o llegó agua corrida) ----------
local CEL, MAXCEL, LAT_MAX = 0.25, 20000, 0.025
local PAS = 1.0 -- parche visual de 1 m (4 × 4 celdas)
local celId, NC = {}, 0
local CX, CZ, H0, NIV, MATC, CHC, A, B, TR, L, PAT = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
local NPAS = {} -- pasadas efectivas por celda (diagnóstico)
local patId, NP = {}, 0
local PX, PZ, PY, PSUC, PCELS = {}, {}, {}, {}, {}
local cambios = 0 -- desde el último guardado
local function parche(id)
  local x, z = CX[id] * CEL, CZ[id] * CEL
  local px, pz = floor(x / PAS), floor(z / PAS)
  local k = clave(px, pz)
  local p = patId[k]
  if not p then
    NP = NP + 1 p = NP patId[k] = p
    PX[p], PZ[p], PY[p], PSUC[p], PCELS[p] = px, pz, NIV[id], true, {}
  end
  PY[p] = max(PY[p], NIV[id])
  local c = PCELS[p]
  c[(CZ[id] - pz * 4) * 4 + (CX[id] - px * 4) + 1] = id
  return p
end
local function celda(x, z, crear)
  local cx, cz = floor(x / CEL), floor(z / CEL)
  local k = clave(cx, cz)
  local id = celId[k]
  if id or not crear or NC >= MAXCEL then return id end
  local h, tipo, niv, idx = honduraEn((cx + 0.5) * CEL, nil, (cz + 0.5) * CEL, 0.3)
  if idx < 0 then return nil end
  NC = NC + 1 id = NC celId[k] = id
  CX[id], CZ[id], H0[id], NIV[id], MATC[id], CHC[id] = cx, cz, h, niv, material(tipo, h), idx
  A[id], B[id], TR[id], L[id], NPAS[id] = 1, 0, 0, 0, 0
  PAT[id] = parche(id)
  return id
end
local function hEf(id) return H0[id] * A[id] + L[id] end

-- agua corrida al costado (acumulación lateral): solo en celdas de charco o de su borde (0,3 m)
local function derramar(x, z, vol)
  if vol <= 0 then return end
  local id = celda(x, z, true)
  if not id then return end
  L[id] = min(LAT_MAX, L[id] + vol)
  PSUC[PAT[id]] = true
end
-- r por pasada de RUEDA: después de «pasadasPlenas» pasadas plenas de un AUTO (delantera + trasera por la misma línea = 2 ruedas)
-- queda 6 % del agua y el barro expuesto llega a 86 %. Curva exponencial (no lineal). Valores de diseño, no medidos.
local function rPas() return 1 - 0.06 ^ (1 / (2 * CFG.pasadas)) end
local function rBar() return 1 - 0.14 ^ (1 / (2 * CFG.pasadas)) end
-- una pasada de una rueda sobre una celda. d: intensidad 0..1 (velocidad × carga); (ox, oz): hacia afuera del auto.
local function transitar(id, d, ox, oz)
  local m = MAT[MATC[id]]
  local dd = d * m.k * CFG.degK
  if dd <= 0 then return end
  local r = min(0.9, rPas() * dd * CFG.desp)
  local a0 = A[id]
  A[id] = a0 * (1 - r)
  local lp = L[id] * r
  L[id] = L[id] - lp
  B[id] = min(1, B[id] + (1 - B[id]) * min(0.9, rBar() * dd * CFG.huellas))
  TR[id] = TR[id] + dd
  NPAS[id] = (NPAS[id] or 0) + 1
  local vol = (a0 - A[id]) * H0[id] + lp
  local x, z = (CX[id] + 0.5) * CEL, (CZ[id] + 0.5) * CEL
  derramar(x + ox * 0.45, z + oz * 0.45, vol * 0.6)   -- 60 % hacia afuera de la rueda
  derramar(x - ox * 0.35, z - oz * 0.35, vol * 0.25)  -- 25 % hacia adentro (el resto se absorbe)
  PSUC[PAT[id]] = true
  cambios = cambios + 1
end
local function reiniciarEstado()
  celId, NC, patId, NP = {}, 0, {}, 0
  CX, CZ, H0, NIV, MATC, CHC, A, B, TR, L, PAT = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
  NPAS = {}
  PX, PZ, PY, PSUC, PCELS = {}, {}, {}, {}, {}
  cambios = 0
end

-- ---------- 7) compartido: codificación compacta (guardar y red). Celda = 18 caracteres hex ----------
local function hx(v, n) return string.format('%0' .. n .. 'x', clamp(floor(v + 0.5), 0, 16 ^ n - 1)) end
local function codCelda(id)
  return hx(CX[id] + 524288, 5) .. hx(CZ[id] + 524288, 5) .. hx(A[id] * 255, 2) .. hx(B[id] * 255, 2) .. hx(L[id] / LAT_MAX * 255, 2) .. hx(min(TR[id] * 10, 255), 2)
end
local function decCelda(s, p)
  local cx, cz = tonumber(s:sub(p, p + 4), 16), tonumber(s:sub(p + 5, p + 9), 16)
  local a, b, l, t = tonumber(s:sub(p + 10, p + 11), 16), tonumber(s:sub(p + 12, p + 13), 16), tonumber(s:sub(p + 14, p + 15), 16), tonumber(s:sub(p + 16, p + 17), 16)
  if not (cx and cz and a and b and l and t) then return false end
  local id = celda((cx - 524288 + 0.5) * CEL, (cz - 524288 + 0.5) * CEL, true)
  if not id then return false end
  A[id], B[id], L[id], TR[id] = a / 255, b / 255, l / 255 * LAT_MAX, t / 10
  PSUC[PAT[id]] = true
  return true
end

-- ---------- persistencia (misión §13): modo etapa (memoria) o persistente (ac.storage, clave con el hash de los charcos) ----------
local CLAVE = 'm4e_' .. HASH
local MAXGUARDAR = 8000
local PER = { modo = CFG.persist ~= 0 and 'persistente' or 'etapa', cargadas = 0, guardadas = 0, ultimo = -1, error = nil }
local function storageLeer(k) local ok, v = pcall(function() return ac.storage[k] end) if ok and type(v) == 'string' then return v end return nil end
local function storageEscribir(k, v) local ok, e = pcall(function() ac.storage[k] = v end) if not ok then PER.error = tostring(e) end return ok end
local function serializar()
  local ids = {}
  for id = 1, NC do if TR[id] > 0 or L[id] > 0.0005 or A[id] < 0.999 then ids[#ids + 1] = id end end
  table.sort(ids, function(a, b) return TR[a] > TR[b] end)
  local o, n = {}, min(#ids, MAXGUARDAR)
  for j = 1, n do o[j] = codCelda(ids[j]) end
  return 'M4E1|' .. N .. '|' .. table.concat(o), n
end
local function guardar(motivo)
  if CFG.persist == 0 then return false end
  local s, n = serializar()
  if storageEscribir(CLAVE, s) then PER.guardadas, PER.ultimo, PER.bytes, PER.motivo = n, T or 0, #s, motivo cambios = 0 return true end
  return false
end
local function cargar()
  if CFG.persist == 0 then return end
  if CFG.reset ~= 0 then storageEscribir(CLAVE, '') PER.restablecido = true log('estado guardado borrado (restablecer = 1): la pista empieza intacta') return end
  local s = storageLeer(CLAVE)
  if not s or s == '' then return end
  local cab, n, cuerpo = s:match('^(M4E1)|(%d+)|(.*)$')
  if not cab or tonumber(n) ~= N then PER.error = 'estado guardado de otra versión: se ignora' return end
  for p = 1, #cuerpo - 17, 18 do if decCelda(cuerpo, p) then PER.cargadas = PER.cargadas + 1 end end
  cambios = 0
  log('estado guardado cargado: ' .. PER.cargadas .. ' celdas transitadas')
end

-- ---------- 5) partículas: pool fijo de gotas propias (trayectoria balística) + rocío/chispas como complemento ----------
local MAXG = clamp(floor(160 * CFG.cant + 0.5), 32, 320)
local GX, GY, GZ, GVX, GVY, GVZ, GEDAD, GVIDA, GTAM, GCLS, GR_, GG_, GB_, GA_, GE_, GSUELO = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
local libres, vivas = {}, 0
for i = 1, MAXG do GVIDA[i] = 0 libres[i] = MAXG + 1 - i end
local ESTAD = { emitidas = 0, descartadas = 0, impactos = 0, dibujadas = 0, rocio = 0, chispas = 0 }
-- clases (misión §4): 1 grande (pesada y corta), 2 mediana, 3 chica (se dispersa más y dura más). Arrastre por segundo.
local CLS = {
  { p = 0.18, lat = 0.55, sube = 0.75, vida0 = 0.35, vida1 = 0.6, arr = 0.35, tam0 = 0.035, tam1 = 0.055 },
  { p = 0.34, lat = 0.9, sube = 0.95, vida0 = 0.5, vida1 = 0.9, arr = 1.0, tam0 = 0.018, tam1 = 0.03 },
  { p = 0.48, lat = 1.15, sube = 1.1, vida0 = 0.8, vida1 = 1.4, arr = 2.2, tam0 = 0.008, tam1 = 0.014 },
}
-- azar determinista (Park–Miller): mismo resultado en cada corrida (tests), sin math.random
local semilla = 20261215
local function rnd() semilla = (semilla * 16807) % 2147483647 return semilla / 2147483647 end
local function soltar(x, y, z, vx, vy, vz, cls, col, mezcla, suelo)
  local i = libres[#libres]
  if not i then ESTAD.descartadas = ESTAD.descartadas + 1 return false end
  libres[#libres] = nil
  local C = CLS[cls]
  GX[i], GY[i], GZ[i], GVX[i], GVY[i], GVZ[i] = x, y, z, vx, vy, vz
  GEDAD[i], GVIDA[i], GCLS[i], GSUELO[i] = 0, C.vida0 + (C.vida1 - C.vida0) * rnd(), cls, suelo
  GTAM[i] = C.tam0 + (C.tam1 - C.tam0) * rnd()
  local o = GOTA_BARRO
  GR_[i] = col[1] + (o[1] - col[1]) * mezcla GG_[i] = col[2] + (o[2] - col[2]) * mezcla
  GB_[i] = col[3] + (o[3] - col[3]) * mezcla GA_[i] = col[4] + (o[4] - col[4]) * mezcla
  GE_[i] = col[5] + (o[5] - col[5]) * mezcla
  vivas = vivas + 1
  ESTAD.emitidas = ESTAD.emitidas + 1
  return true
end
local function moverGotas(dt)
  for i = 1, MAXG do
    if GVIDA[i] > 0 then
      local e = GEDAD[i] + dt
      local f = exp(-CLS[GCLS[i]].arr * dt)
      GVX[i], GVZ[i] = GVX[i] * f, GVZ[i] * f
      GVY[i] = GVY[i] * f - 9.81 * dt
      GX[i], GY[i], GZ[i] = GX[i] + GVX[i] * dt, GY[i] + GVY[i] * dt, GZ[i] + GVZ[i] * dt
      GEDAD[i] = e
      local cae = GVY[i] < 0 and GY[i] < GSUELO[i]
      if e >= GVIDA[i] or cae then
        if cae then ESTAD.impactos = ESTAD.impactos + 1 end
        GVIDA[i] = 0 libres[#libres + 1] = i vivas = vivas - 1
      end
    end
  end
end
local rocio, chispas = nil, nil
local HER = 0.3                              -- herencia de la velocidad del auto en marcha real (en demo: 0)
local ROCIO_V, ROCIO_TOPE, ROCIO_ALFA = 28, 4, 0.05 -- bruma: desde 28 m/s (~100 km/h), máx. 4 por segundo en total, alfa 0,05
local rocioFichas = 0
if CFG.salp ~= 0 then
  local ok, e = pcall(function()
    rocio = ac.Particles.Smoke({ color = rgbm(0.4, 0.33, 0.25, ROCIO_ALFA), colorConsistency = 0.8, thickness = 0.15, life = 0.35, size = 0.05,
      spreadK = 0.3, growK = 0.15, targetYVelocity = -1.5, flags = ac.Particles.SmokeFlags.DisableCollisions })
  end)
  if not ok then aviso('sin rocío: ' .. tostring(e)) rocio = nil end
end
local MODO_GOTAS = 'propias' -- 'propias' (render.shaderedQuad) o 'chispas' (respaldo si el shader falla)
local function activarChispas(motivo)
  if chispas or CFG.salp == 0 then return end
  MODO_GOTAS = 'chispas'
  pcall(function() chispas = ac.Particles.Sparks({ color = rgbm(0.35, 0.3, 0.24, 0.35), life = 0.7, size = 0.03, directionSpread = 0.25, positionSpread = 0.05 }) end)
  aviso('gotas con ac.Particles.Sparks (' .. tostring(motivo) .. ')')
end

-- curvas de respuesta con tope (misión §5 y §6): nunca crecen sin límite
local function curvaVel(v) return 1 - exp(-v / (16 / CFG.sensV)) end            -- 0..1: 5 m/s 0,27 · 15 m/s 0,61 · 30 m/s 0,85
local function curvaProf(h) return clamp((h / 0.04) ^ (0.75 * CFG.sensP), 0.12, 1.6) end
local function velLateral(s, dk) return CFG.lat * min(6, (0.8 + 5.2 * s) * (0.75 + 0.25 * min(dk, 1.6))) end
local function velAtras(v, trasera) return min(3.5, 0.3 + 0.12 * v) * (trasera and 1.25 or 1) end
local function velArriba(s, dk) return CFG.alt * min(3.2, (0.5 + 2.2 * s) * (0.45 + 0.55 * min(dk, 1.4))) end
local function cantidad(s, dk) return CFG.cant * CFG.k * min(9, 7 * s * dk) end

-- una rueda en el agua: abanico desde el borde exterior de la cubierta, hacia afuera y atrás (marco del auto)
local function salpicar(R, presupuesto)
  local s, dk = curvaVel(R.v), curvaProf(R.h)
  local n = cantidad(s, dk) * (R.trasera and 1.15 or 1) + (R.entra and 6 * s * dk * CFG.cant or 0)
  R.acum = R.acum + n
  local emitir = min(presupuesto, floor(R.acum))
  R.acum = R.acum - floor(R.acum)
  if emitir <= 0 then return 0 end
  local Lv, Bv, Uv = velLateral(s, dk), velAtras(R.v, R.trasera), velArriba(s, dk)
  local abre = CFG.disp * (R.trasera and 0.46 or 0.35) * (0.6 + 0.6 * s) -- media apertura del abanico (rad)
  abre = min(abre, 0.85)
  local sesgo = (rnd() - 0.5) * abre * 0.8 -- cada ráfaga tuerce el abanico distinto: sin simetría
  local ox, oz, bx, bz = R.ox, R.oz, R.bx, R.bz
  local col = MAT[R.mat].gota
  local base = R.ancho * 0.5 + 0.04
  for j = 1, emitir do
    local u = rnd()
    local cls = u < CLS[1].p and 1 or (u < CLS[1].p + CLS[2].p and 2 or 3)
    local C = CLS[cls]
    local a = sesgo + (rnd() * 2 - 1) * abre
    local l = Lv * C.lat * (0.55 + 0.6 * rnd())
    local hor = cos(a) * l                       -- siempre > 0 hacia afuera (|a| < 1,3 rad)
    local atr = max(0.25 * Bv, Bv * (0.6 + 0.8 * rnd()) + sin(a) * l) -- nunca hacia adelante del auto (sin herencia)
    -- herencia parcial de la velocidad del auto (HER = 0,3; en demo 0: el auto está quieto y su velocidad es virtual). Relativo al
    -- auto queda −0,7·V + atrás + afuera: la estela va al costado y hacia atrás.
    local vx = ox * hor + bx * atr + R.vx * R.her
    local vz = oz * hor + bz * atr + R.vz * R.her
    local vy = Uv * C.sube * (0.55 + 0.7 * rnd()) + R.vy * R.her
    local atrasP = rnd() * R.radio * 0.6           -- nace en la mitad trasera de la pisada
    local x = R.px + ox * (base + 0.03 * rnd()) + bx * atrasP
    local z = R.pz + oz * (base + 0.03 * rnd()) + bz * atrasP
    if M4_TRAZA then M4_TRAZA[#M4_TRAZA + 1] = { x = x, z = z, vx = vx, vy = vy, vz = vz, cls = cls, trasera = R.trasera, cx = R.px, cz = R.pz } end -- solo tests
    if MODO_GOTAS == 'propias' then soltar(x, R.py + 0.02 + 0.04 * rnd(), z, vx, vy, vz, cls, col, R.barro, R.niv - 0.02)
    elseif chispas and cls < 3 then pcall(function() chispas:emit(vec3(x, R.py + 0.03, z), vec3(vx, vy, vz), 1) end) ESTAD.chispas = ESTAD.chispas + 1 end
  end
  -- bruma (M4-VIS): en AC el rocío se veía como una nube de polvo de varios metros. Ahora solo a alta velocidad (> ~100 km/h) y
  -- hondo, con tope global de ROCIO_TOPE por segundo, del color del agua, chica, corta y muy tenue, hacia afuera y atrás del auto.
  if rocio and R.v >= ROCIO_V and dk > 0.8 and rocioFichas >= 1 then
    rocioFichas = rocioFichas - 1
    pcall(function()
      rocio.color = rgbm(col[1], col[2], col[3], ROCIO_ALFA)
      rocio:emit(vec3(R.px + ox * base, R.py + 0.1, R.pz + oz * base), vec3(R.vx * R.her + ox * Lv * 0.3 + bx * Bv, 0.3, R.vz * R.her + oz * Lv * 0.3 + bz * Bv), 1)
    end)
    ESTAD.rocio = ESTAD.rocio + 1
  end
  return emitir
end

-- ---------- 6) audio: un loop por auto cercano (máx. 3) + golpes al entrar (máx. 4 vivos). Nunca uno por rueda ----------
local carpeta = nil
pcall(function() carpeta = ac.getFolder(ac.FolderID.ScriptOrigin) end)
local function archivo(n) return (carpeta or '.') .. '/sfx/' .. n end
local LOOPS, golpes = {}, {}
if CFG.son ~= 0 then
  for j = 1, 3 do
    local ok, e = pcall(function()
      local ev = ac.AudioEvent.fromFile({ filename = archivo('agua_siseo.wav'), use3D = true, loop = true, minDistance = 2, maxDistance = 60 }, false)
      ev.volume = 0 ev.cameraInteriorMultiplier = 0.6
      LOOPS[j] = { ev = ev, auto = -1, vol = 0 }
    end)
    if not ok then aviso('sin sonido: ' .. tostring(e)) LOOPS = {} break end
  end
end
local function golpe(x, y, z, k, var, t)
  if CFG.son == 0 or #golpes >= 4 then return false end
  local ok = pcall(function()
    local g = ac.AudioEvent.fromFile({ filename = archivo('agua_golpe_' .. var .. '.wav'), use3D = true, loop = false, minDistance = 2, maxDistance = 60 }, false)
    g.volume = clamp((0.3 + 0.7 * k) * CFG.vol, 0, 2)
    g.pitch = 0.92 + 0.16 * ((var * 0.37 + k * 3.1) % 1)
    g.cameraInteriorMultiplier = 0.6
    g:setPosition(vec3(x, y, z))
    g:start()
    golpes[#golpes + 1] = { g = g, t = t }
  end)
  return ok
end

-- ---------- 8) diagnóstico: memoria compartida (lector externo en vivo) + log ----------
local MMF_NOMBRE, MMF_CAP = 'AcTools.CSP.Limited.GenPistas.M4Charcos', 16000
local mmf = nil
if CFG.diag ~= 0 then pcall(function() mmf = ac.writeMemoryMappedFile(MMF_NOMBRE, { texto = ac.StructItem.string(MMF_CAP) }) end) end
local function esc(s) return (s:gsub('[%c"\\]', function(c) if c == '"' then return '\\"' elseif c == '\\' then return '\\\\' end return string.format('\\u%04x', c:byte()) end)) end
local function enc(v, prof)
  prof = prof or 0
  local t = type(v)
  if t == 'nil' then return 'null' elseif t == 'boolean' then return v and 'true' or 'false'
  elseif t == 'number' then
    if v ~= v or v == math.huge or v == -math.huge then return '"' .. tostring(v) .. '"' end
    if v == floor(v) and abs(v) < 1e15 then return string.format('%d', v) end
    return string.format('%.4f', v)
  elseif t == 'string' then return '"' .. esc(v) .. '"'
  elseif t == 'table' and prof < 8 then
    local n = #v
    if n > 0 or next(v) == nil then local o = {} for i = 1, n do o[i] = enc(v[i], prof + 1) end return '[' .. table.concat(o, ',') .. ']' end
    local ks = {} for k in pairs(v) do ks[#ks + 1] = tostring(k) end table.sort(ks)
    local o = {} for _, k in ipairs(ks) do local x = v[k] if x == nil then x = v[tonumber(k)] end o[#o + 1] = '"' .. esc(k) .. '":' .. enc(x, prof + 1) end
    return '{' .. table.concat(o, ',') .. '}'
  end
  return '"<' .. t .. '>"'
end

-- ---------- 7b) red (misión §12): EXPERIMENTAL, apagada por defecto, NO garantizada ----------
-- ac.OnlineEvent manda mensajes por el chat oculto del servidor (≤ 175 B, ≥ 200 ms entre envíos con el servidor original). Cada cliente
-- anuncia SOLO las pasadas de su propio auto; las de un auto remoto que anuncia por red no se simulan localmente (no se cuentan dos veces).
-- Quien entra tarde no recibe la historia. Si falla o no hay red, todo sigue local.
local RED = { activa = false, enviados = 0, recibidos = 0, aplicados = 0, cola = {}, ultimo = -1, remotos = {}, error = nil }
local HASHN = tonumber(HASH, 16) or 0
local enviar = nil
local function evento(id, d, ox, oz)
  local ang = floor((math.atan2(oz, ox) / (2 * math.pi) % 1) * 16 + 0.5) % 16
  return hx(CX[id] + 524288, 5) .. hx(CZ[id] + 524288, 5) .. hx(d * 255, 2) .. string.format('%x', ang)
end
local function aplicarEventos(s)
  local n = 0
  for p = 1, #s - 12, 13 do
    local cx, cz, d, ang = tonumber(s:sub(p, p + 4), 16), tonumber(s:sub(p + 5, p + 9), 16), tonumber(s:sub(p + 10, p + 11), 16), tonumber(s:sub(p + 12, p + 12), 16)
    if cx and cz and d and ang then
      local id = celda((cx - 524288 + 0.5) * CEL, (cz - 524288 + 0.5) * CEL, true)
      if id then local a = ang / 16 * 2 * math.pi transitar(id, d / 255, cos(a), sin(a)) n = n + 1 end
    end
  end
  return n
end
if CFG.red ~= 0 then
  local ok, e = pcall(function()
    enviar = ac.OnlineEvent({ m4clave = ac.StructItem.key('GenPistasM4Charcos'), m4hash = ac.StructItem.uint32(), m4datos = ac.StructItem.string(156) }, function(sender, msg)
      if sender == nil or sender.index == 0 then return end -- del servidor o propio: ya está aplicado
      RED.recibidos = RED.recibidos + 1
      if msg.m4hash ~= HASHN then RED.error = 'mensaje de otra pista o versión' return end
      RED.remotos[sender.index] = T or 0
      RED.aplicados = RED.aplicados + aplicarEventos(tostring(msg.m4datos))
    end)
  end)
  RED.activa = ok and enviar ~= nil
  if not ok then RED.error = tostring(e) aviso('red apagada: ' .. tostring(e)) end
end
local function redEncolar(id, d, ox, oz)
  if not RED.activa then return end
  local c = RED.cola
  if #c >= 256 then table.remove(c, 1) end
  c[#c + 1] = evento(id, d, ox, oz)
end
local function redEnviar(t, online)
  if not RED.activa or not online or #RED.cola == 0 or t - RED.ultimo < 0.25 then return end
  local n = min(12, #RED.cola)
  local s = table.concat(RED.cola, '', 1, n)
  local ok, r = pcall(enviar, { m4hash = HASHN, m4datos = s })
  if ok and r ~= false then
    for _ = 1, n do table.remove(RED.cola, 1) end
    RED.enviados, RED.ultimo = RED.enviados + 1, t
  end
end

-- ---------- detección por rueda y por auto ----------
local RUEDAS = {} -- [auto*4 + rueda] = estado (acumulador de gotas, celdas recientes, etc.)
local AUTOS = {}  -- [auto] = { mojadas, tCont, ultimoGolpe, intensidad, ... }
local function ruedaEstado(ci, w)
  local k = ci * 4 + w
  local R = RUEDAS[k]
  if not R then R = { acum = 0, recientes = {}, nrec = 0, h = 0, mojada = false } RUEDAS[k] = R end
  return R
end
local function reciente(R, id)
  for j = 1, #R.recientes do if R.recientes[j] == id then return true end end
  R.nrec = R.nrec % 8 + 1 R.recientes[R.nrec] = id
  return false
end
local function nrm2(x, z) local l = sqrt(x * x + z * z) if l < 1e-6 then return 0, 0 end return x / l, z / l end
local primera = true

local function procesarAuto(ci, c, camx, camy, camz, presupuesto, online)
  local P = c.position
  local px0, py0, pz0 = P.x, P.y, P.z
  local Lk, U, V = c.look, c.up, c.velocity
  local v = (tonumber(c.speedKmh) or 0) / 3.6
  -- MODO DEMO: el auto 0 «avanza» a demoKmh en su dirección look (solo velocidad virtual; la posición es la real)
  local demo = DEMO and ci == 0
  local pasadaDemo = false
  if demo then
    v = DEMO.kmh / 3.6
    local lx, ly, lz = Lk.x, Lk.y, Lk.z
    local ll = sqrt(lx * lx + ly * ly + lz * lz)
    if ll < 1e-6 then lx, ly, lz, ll = 1, 0, 0, 1 end
    V = { x = lx / ll * v, y = ly / ll * v, z = lz / ll * v }
    pasadaDemo = T >= DEMO.prox
  end
  local dcam = sqrt((px0 - camx) ^ 2 + (py0 - camy) ^ 2 + (pz0 - camz) ^ 2)
  local visible = dcam < 60
  local remotoConRed = RED.activa and RED.remotos[ci] ~= nil and T - RED.remotos[ci] < 5
  local estado = CFG.deg ~= 0 and not remotoConRed
  local bx, bz = nrm2(-Lk.x, -Lk.z)
  local Au = AUTOS[ci] if not Au then Au = { mojadas = 0, tCont = 0, ultimoGolpe = -10, I = 0, mx = 0, my = 0, mz = 0, mat = 1 } AUTOS[ci] = Au end
  local mojadas, I, ax, ay, az, entra, matDom, hDom, golpeVar = 0, 0, 0, 0, 0, false, 1, 0, 1
  for w = 0, 3 do
    local wh = c.wheels[w]
    local R = ruedaEstado(ci, w)
    local cp = wh.contactPoint
    local x, y, z
    if cp then x, y, z = cp.x, cp.y, cp.z else local q = wh.position x, y, z = q.x, q.y - (tonumber(wh.tyreRadius) or 0.3), q.z end
    local o = wh.outside
    local ox, oz = nrm2(o.x, o.z)
    local wp = wh.position
    local trasera = ((wp.x - px0) * Lk.x + (wp.y - py0) * Lk.y + (wp.z - pz0) * Lk.z) < 0
    local h, tipo, niv, idx = honduraEn(x, y, z)
    local id, mat, barro = nil, 1, 0
    if idx >= 0 then
      mat = material(tipo, h)
      if estado or NC > 0 then id = celda(x, z, estado) end
      if id then h = hEf(id) barro = B[id] end
    else
      local wt = tonumber(wh.waterThickness) or 0 -- respaldo: agua de lluvia de RainFX (no es un charco nuestro: no cambia el estado)
      if wt > 0.0008 then h, mat, niv = wt, 1, y end
    end
    local moj = h > 0.0008
    R.entra = moj and not R.mojada
    R.mojada = moj
    if moj then
      mojadas = mojadas + 1
      local s, dk = curvaVel(v), curvaProf(h)
      local kw = s * dk * (0.8 + 0.4 * CFG.audP * min(1, h / 0.05)) / (1 + 0.4 * CFG.audP)
      I = I + kw
      ax, ay, az = ax + x, ay + y, az + z
      if h > hDom then hDom, matDom = h, mat golpeVar = 1 + ((id or idx or 0) % 3) end
      if R.entra and h > 0.004 then entra = true end
      -- estado: una pasada por (auto, rueda, celda); a lo ancho de la pisada (tyreWidth)
      if demo then
        -- demo: una pasada por rueda en agua cada demoPasadaSeg, a lo ancho de la pisada (sin barrido: el auto no se mueve)
        if pasadaDemo and estado and idx >= 0 then
          local ancho = tonumber(wh.tyreWidth) or 0.2
          local d = clamp(v / 12, 0.15, 1) * sqrt(clamp(tonumber(wh.loadK) or 1, 0.3, 2))
          R.recientes, R.nrec = {}, 0
          for f = -1, 1 do
            local cid = celda(x + ox * f * ancho * 0.45, z + oz * f * ancho * 0.45, true)
            if cid and not reciente(R, cid) then transitar(cid, d, ox, oz) redEncolar(cid, d, ox, oz) end
          end
          R.pasadasDemo = (R.pasadasDemo or 0) + 1
        end
      elseif estado and idx >= 0 and v > 0.5 then
        local ancho = tonumber(wh.tyreWidth) or 0.2
        local d = clamp(v / 12, 0.15, 1) * sqrt(clamp(tonumber(wh.loadK) or 1, 0.3, 2)) -- loadK: estimación de carga de CSP, no una medición
        -- barrido desde el contacto del cuadro anterior: a 60 km/h la rueda avanza 0,28 m por cuadro (más que una celda)
        local x0, z0 = R.ux or x, R.uz or z
        local dx, dz = x - x0, z - z0
        local largo = sqrt(dx * dx + dz * dz)
        if largo > 3 then x0, z0, dx, dz, largo = x, z, 0, 0, 0 end
        local pasos = min(12, floor(largo / (CEL * 0.5)) + 1)
        for st = 1, pasos do
          local u = st / pasos
          local sx, sz = x0 + dx * u, z0 + dz * u
          for f = -1, 1 do
            local cid = celda(sx + ox * f * ancho * 0.45, sz + oz * f * ancho * 0.45, true)
            if cid and not reciente(R, cid) then transitar(cid, d, ox, oz) if ci == 0 then redEncolar(cid, d, ox, oz) end end
          end
        end
      end
      if visible and CFG.salp ~= 0 and v > 2.2 and presupuesto > 0 then
        R.v, R.h, R.mat, R.barro, R.trasera = v, h, mat, barro, trasera
        R.px, R.py, R.pz, R.niv = x, y, z, niv or y
        R.ox, R.oz, R.bx, R.bz, R.vx, R.vy, R.vz = ox, oz, bx, bz, V.x, V.y, V.z
        R.her = demo and 0 or HER
        R.ancho, R.radio = tonumber(wh.tyreWidth) or 0.2, tonumber(wh.tyreRadius) or 0.3
        presupuesto = presupuesto - salpicar(R, presupuesto)
      end
    else
      R.acum = 0
    end
    R.h = moj and h or 0
    R.ux, R.uz = x, z
  end
  Au.mojadas, Au.I, Au.mat, Au.dcam, Au.v = mojadas, I, matDom, dcam, v
  if pasadaDemo then
    DEMO.prox = T + DEMO.seg
    if mojadas > 0 and estado then DEMO.pasadas, DEMO.ultima = DEMO.pasadas + 1, T end
  end
  if mojadas > 0 then Au.tCont = Au.tCont + (DT or 0) Au.mx, Au.my, Au.mz = ax / mojadas, ay / mojadas, az / mojadas else Au.tCont = 0 end
  Au.vx, Au.vy, Au.vz = V.x, V.y, V.z
  -- un solo golpe por auto al entrar (no por rueda), con pausa de 0,15 s
  if entra and v > 2.2 and T - Au.ultimoGolpe > 0.15 and dcam < 80 then
    if golpe(Au.mx, Au.my, Au.mz, clamp(I * 0.5, 0, 1.5), golpeVar, T) then Au.ultimoGolpe = T end
  end
  return presupuesto
end

local function audio(dt)
  if #LOOPS == 0 then return end
  -- los 3 autos mojados más cercanos a la cámara se quedan con un loop; el resto, nada (sin superposición excesiva)
  local cand = {}
  for ci, Au in pairs(AUTOS) do if Au.mojadas > 0 and (Au.dcam or 999) < 80 then cand[#cand + 1] = ci end end
  table.sort(cand, function(a, b) return AUTOS[a].dcam < AUTOS[b].dcam end)
  local top, tiene = {}, {}
  for j = 1, min(3, #cand) do top[cand[j]] = true end
  for _, Lp in ipairs(LOOPS) do if Lp.auto >= 0 then tiene[Lp.auto] = Lp end end
  for j = 1, min(3, #cand) do
    local ci = cand[j]
    if not tiene[ci] then for _, Lp in ipairs(LOOPS) do if Lp.auto < 0 then Lp.auto = ci tiene[ci] = Lp break end end end
  end
  for _, Lp in ipairs(LOOPS) do
    local Au = Lp.auto >= 0 and AUTOS[Lp.auto] or nil
    local obj = 0
    if Au and top[Lp.auto] and Au.mojadas > 0 and Au.v > 1.5 then
      obj = (1 - exp(-1.2 * Au.I)) * CFG.vol * (Au.tCont > 0.4 and 1.2 or 1) -- después de 0,4 s seguidos en el agua, más cuerpo
    end
    local tau = obj > Lp.vol and 0.06 or 0.08 -- ataque 60 ms, caída 80 ms: se corta al salir del agua
    Lp.vol = Lp.vol + (obj - Lp.vol) * min(1, dt / tau)
    if obj == 0 and Lp.vol < 0.02 then Lp.vol = 0 end
    local ev = Lp.ev
    pcall(function()
      ev.volume = Lp.vol
      if Au then
        ev.pitch = (0.9 + 0.25 * clamp(Au.v / 30, 0, 1)) * MAT[Au.mat].tono * (Au.tCont > 0.4 and 0.95 or 1)
        if Au.mojadas > 0 then ev:setPosition(vec3(Au.mx, Au.my, Au.mz), nil, nil, vec3(Au.vx, Au.vy, Au.vz)) end
      end
      local suena = ev:isPlaying()
      if Lp.vol > 0.01 and not suena then ev:start() elseif Lp.vol <= 0.01 and suena then ev:stop() end
    end)
    if Lp.vol <= 0 and obj == 0 then Lp.auto = -1 end
  end
  for j = #golpes, 1, -1 do if T - golpes[j].t > 2 then local g = golpes[j].g pcall(function() g:dispose() end) table.remove(golpes, j) end end
end

-- ---------- diagnóstico publicado ----------
local D = { v = 'm4-charcos-1', hash = HASH, puntos = N }
local function aguaPorCharco()
  local S = {}
  for id = 1, NC do
    local ch = CHC[id]
    local e = S[ch] if not e then e = { i = ch, n = 0, agua = 0, barro = 0, tr = 0, lat = 0 } S[ch] = e end
    e.n = e.n + 1 e.agua = e.agua + A[id] e.barro = e.barro + B[id] e.tr = max(e.tr, TR[id]) e.lat = e.lat + L[id]
    if DEMO then e.pasadas = max(e.pasadas or 0, NPAS[id] or 0) e.aguaMin = min(e.aguaMin or 1, A[id]) e.barroMax = max(e.barroMax or 0, B[id]) end
  end
  local L2 = {}
  for _, e in pairs(S) do e.agua, e.barro, e.lat = e.agua / e.n, e.barro / e.n, e.lat / e.n e.tipo = DATOS[e.i * 6 + 1] L2[#L2 + 1] = e end
  table.sort(L2, function(a, b) return a.tr > b.tr end)
  local o = {} for j = 1, min(30, #L2) do o[j] = L2[j] end
  return o, #L2
end
local function publicar(fps, carsCount)
  if not mmf and CFG.diag == 0 then return end
  D.t, D.fps, D.autos, D.celdas, D.parches, D.vivas, D.pool, D.modoGotas = T, fps, carsCount, NC, NP, vivas, MAXG, MODO_GOTAS
  D.part = ESTAD
  local C = {}
  for ci = 0, min(3, (carsCount or 1) - 1) do
    local r = {}
    for w = 0, 3 do local R = RUEDAS[ci * 4 + w] r[w + 1] = R and math.floor((R.h or 0) * 10000) / 10000 or 0 end
    local Au = AUTOS[ci]
    C[#C + 1] = { auto = ci, h = r, mojadas = Au and Au.mojadas or 0, I = Au and Au.I or 0 }
  end
  D.contactos = C
  if DEMO then
    local pr = {}
    for w = 0, 3 do local R = RUEDAS[w] pr[w + 1] = R and R.pasadasDemo or 0 end
    D.demo = { activo = true, kmh = DEMO.kmh, seg = DEMO.seg, pasadas = DEMO.pasadas, porRueda = pr, ultima = DEMO.ultima }
  end
  D.charcos, D.charcosTocados = aguaPorCharco()
  D.persistencia, D.red = PER, { activa = RED.activa, enviados = RED.enviados, recibidos = RED.recibidos, aplicados = RED.aplicados, cola = #RED.cola, error = RED.error }
  local sonando = 0 for _, Lp in ipairs(LOOPS) do if Lp.vol > 0.01 then sonando = sonando + 1 end end
  D.audio = { loops = sonando, golpes = #golpes }
  local ok, s = pcall(enc, D)
  if not ok then s = '{"v":"m4-charcos-1","error":"enc"}' end
  if #s >= MMF_CAP then D.charcos = nil s = enc(D) end
  if mmf then pcall(function() mmf.texto = s end) end
  D.ultimoJson = nil
  return s
end

-- ---------- carga ----------
if CFG.gotasPropias == 0 then activarChispas('gotasPropias = 0') end
cargar()
local function sesionNueva()
  if CFG.persist == 0 then reiniciarEstado() log('sesión nueva: estado de la etapa reiniciado') end
end
pcall(function() ac.onSessionStart(function(_, reinicio) if reinicio then sesionNueva() end end) end)
pcall(function() ac.onRelease(function() guardar('al salir') end) end)
log('cargado: ' .. N .. ' puntos de charco · hash ' .. HASH .. ' · salpicaduras ' .. CFG.salp .. ' · sonido ' .. CFG.son .. ' · degradación ' .. CFG.deg
  .. (DEMO and (' · MODO DEMO auto 0 a ' .. DEMO.kmh .. ' km/h, pasada cada ' .. DEMO.seg .. ' s') or '')
  .. ' · persistencia ' .. PER.modo .. ' · red ' .. tostring(RED.activa) .. ' · pool ' .. MAXG .. ' · carpeta ' .. tostring(carpeta) .. ' · memoria compartida ' .. tostring(mmf ~= nil))

local ultPub, ultGuardado = -10, 0
function script.update(dt)
  dt = tonumber(dt) or 0.016
  DT = dt
  T = T + dt
  rocioFichas = min(ROCIO_TOPE, rocioFichas + ROCIO_TOPE * dt) -- tope de bruma: ROCIO_TOPE por segundo, sin acumular más de 1 s
  local sim = nil
  pcall(function() sim = ac.getSim() end)
  local carsCount, fps, online, camx, camy, camz = 1, 60, false, 0, 0, 0
  if sim then
    pcall(function() carsCount = max(1, tonumber(sim.carsCount) or 1) end)
    pcall(function() fps = tonumber(sim.fps) or 60 end)
    pcall(function() online = sim.isOnlineRace == true end)
    pcall(function() local cp = sim.cameraPosition camx, camy, camz = cp.x, cp.y, cp.z end)
    if sim.isPaused == true then return end
  end
  moverGotas(dt)
  local presupuesto = fps < 45 and 24 or 48 -- gotas nuevas por cuadro (todos los autos)
  for ci = 0, carsCount - 1 do
    local c = nil
    pcall(function() c = ac.getCar(ci) end)
    if c ~= nil then
      local activo = true
      pcall(function() if c.isActive == false then activo = false end end)
      if activo then
        if not sim then local P = c.position camx, camy, camz = P.x, P.y, P.z end
        local ok, r = pcall(procesarAuto, ci, c, camx, camy, camz, presupuesto, online)
        if ok then presupuesto = r elseif primera then aviso('auto ' .. ci .. ': ' .. tostring(r)) end
      end
    end
  end
  if primera then primera = false log('primer cuadro: ' .. carsCount .. ' autos') end
  audio(dt)
  redEnviar(T, online)
  if CFG.persist ~= 0 and cambios > 0 and T - ultGuardado > 30 then ultGuardado = T guardar('cada 30 s') end
  if CFG.diag ~= 0 and T - ultPub >= 0.5 then ultPub = T publicar(fps, carsCount) end
end

-- ---------- 2/3) dibujo: gotas propias y capa de agua desplazada / barro expuesto ----------
local SH_GOTA = [[
float4 main(PS_IN pin) {
  float2 p = pin.Tex * 2 - 1;
  float r2 = dot(p, p);
  if (r2 > 1) discard;
  float borde = saturate((1 - r2) * 2.5);
  // M4-VIS: iluminada con la luz de la escena (cbLighting del template: gAmbientColor, gLightColor), como un material difuso de AC,
  // no emisiva. Brillo especular leve (gEspec, por tipo) y niebla de la escena.
  float3 alb = gColor.rgb;
  #if USE_LINEAR_COLOR_SPACE
    alb = pow(alb, 2.2);
  #endif
  float3 luzEsc = gAmbientColor * 0.45 + gLightColor * 0.3;
  float brillo = pow(saturate(1 - length(p - float2(-0.35, -0.4)) * 2.2), 3);
  float3 c = (alb * (0.85 + 0.15 * (1 - r2)) * luzEsc + gLightColor * brillo * gEspec) * gBrillo;
  return pin.ApplyFog(float4(c, gColor.a * borde));
}]]
-- multiplica lo que ya está dibujado (agua y barro con su luz): no depende de la iluminación de la escena
local SH_CAPA = [[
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
float4 main(PS_IN pin) {
  float2 uv = pin.Tex;
  float m = bil(gM0, gM1, gM2, gM3, uv);
  if (m < 0.03) discard;
  float a = bil(gA0, gA1, gA2, gA3, uv), b = bil(gB0, gB1, gB2, gB3, uv), l = bil(gL0, gL1, gL2, gL3, uv);
  float2 w = (uv + gOrigen) * 9;
  float n = 0.6 * ruido(w) + 0.4 * ruido(w * 2.7 + 3.1);
  float expo = saturate((1 - a) * 1.35 + (n - 0.5) * 0.35) * m;
  float3 f = lerp(float3(1, 1, 1), gBarro, expo);
  f *= 1 - 0.28 * saturate(b + (n - 0.5) * 0.2) * m;
  f *= 1 - 0.12 * saturate(l) * m;
  return float4(lerp(float3(1, 1, 1), f, gFuerza), 1);
}]]
local gotaP, capaV, capaP = nil, nil, nil
do
  local ok, e = pcall(function()
    gotaP = { pos = vec3(0, 0, 0), up = vec3(0, 1, 0), width = 0.03, height = 0.03, async = true, cacheKey = 46201, shader = SH_GOTA,
      values = { gColor = rgbm(0.5, 0.4, 0.3, 0.6), gEspec = 0.03, gBrillo = CFG.brilloGotas } }
    capaV = { gOrigen = vec2(0, 0), gBarro = rgb(0.62, 0.55, 0.48), gFuerza = 1 }
    for _, k in ipairs({ 'A', 'B', 'L', 'M' }) do for r = 0, 3 do capaV['g' .. k .. r] = vec4(0, 0, 0, 0) end end
    capaP = { p1 = vec3(0, 0, 0), p2 = vec3(0, 0, 0), p3 = vec3(0, 0, 0), p4 = vec3(0, 0, 0), async = true, cacheKey = 46202, shader = SH_CAPA, values = capaV }
  end)
  if not ok then gotaP, capaP = nil, nil aviso('sin dibujo propio: ' .. tostring(e)) activarChispas('sin vec/rgb') end
end
local VAL = {} -- [parche] = { A = {16}, B, L, M }
local function valoresParche(p)
  local V = VAL[p] if not V then V = { A = {}, B = {}, L = {}, M = {} } VAL[p] = V end
  local c = PCELS[p]
  for j = 1, 16 do
    local id = c[j]
    if id then
      local h0 = max(H0[id], 0.004)
      V.A[j] = clamp((H0[id] * A[id] + L[id]) / h0, 0, 1) V.B[j] = B[id] V.L[j] = clamp(L[id] / 0.012, 0, 1)
      V.M[j] = (H0[id] > 0 or L[id] > 0.0005) and 1 or 0
    else V.A[j], V.B[j], V.L[j], V.M[j] = 1, 0, 0, 0 end
  end
  PSUC[p] = false
  return V
end
local DIBUJO = { capas = 0, gotas = 0, error = nil }
CFG.capaOri = clamp(floor(cfgv('capaOrientacion', 0)), 0, 7)
local ESQ_X, ESQ_Z, PK, ESQ = { 0, 0, 1, 1 }, { 0, 1, 1, 0 }, { 'p1', 'p2', 'p3', 'p4' }, {}
for j = 1, 4 do local k = (j - 1 + CFG.capaOri) % 4 if CFG.capaOri >= 4 then k = (4 - j + CFG.capaOri) % 4 end ESQ[j] = k + 1 end
local MAXCAPAS = 96
function script.draw3D()
  if CFG.salp == 0 and CFG.deg == 0 then return end
  local cam = nil
  pcall(function() cam = ac.getSim().cameraPosition end)
  local camx, camy, camz = 0, 0, 0
  if cam then camx, camy, camz = cam.x, cam.y, cam.z end
  -- capa del estado (agua desplazada, barro expuesto, agua corrida): un quad por parche de 1 m con cambios, cerca de la cámara
  if CFG.deg ~= 0 and CFG.capa ~= 0 and capaP and NP > 0 then
    local ok, e = pcall(function()
      render.setBlendMode(render.BlendMode.BlendMultiply)
      render.setDepthMode(render.DepthMode.ReadOnlyLessEqual)
      local n = 0
      for p = 1, NP do
        if n >= MAXCAPAS then break end
        local x0, z0 = PX[p] * PAS, PZ[p] * PAS
        local dx, dz = x0 + 0.5 - camx, z0 + 0.5 - camz
        if dx * dx + dz * dz < 1600 then
          local V = (PSUC[p] or not VAL[p]) and valoresParche(p) or VAL[p]
          for r = 0, 3 do
            for _, k in ipairs({ 'A', 'B', 'L', 'M' }) do
              local q, t = capaV['g' .. k .. r], V[k]
              q.x, q.y, q.z, q.w = t[r * 4 + 1], t[r * 4 + 2], t[r * 4 + 3], t[r * 4 + 4]
            end
          end
          capaV.gOrigen.x, capaV.gOrigen.y = PX[p], PZ[p]
          local y = PY[p] + 0.004
          -- esquinas en el orden que espera la grilla del shader (u = X, v = Z). capaOrientacion (0–7, solo ext_config) gira/espeja
          -- el orden si en AC la capa aparece girada respecto de las huellas (el SDK no documenta qué esquina es Tex = (0, 0)).
          for j = 1, 4 do
            local q = ESQ[j]
            local P = capaP[PK[j]]
            P.x, P.y, P.z = x0 + ESQ_X[q] * PAS, y, z0 + ESQ_Z[q] * PAS
          end
          render.shaderedQuad(capaP)
          n = n + 1
        end
      end
      DIBUJO.capas = n
      render.setBlendMode(render.BlendMode.AlphaBlend)
    end)
    if not ok and not DIBUJO.error then DIBUJO.error = 'capa: ' .. tostring(e) aviso(DIBUJO.error) end
  end
  -- gotas: billboard estirado en la dirección del movimiento
  if MODO_GOTAS == 'propias' and gotaP and vivas > 0 then
    local ok, e = pcall(function()
      render.setBlendMode(render.BlendMode.AlphaBlend)
      render.setDepthMode(render.DepthMode.ReadOnlyLessEqual)
      local n = 0
      local V = gotaP.values
      for i = 1, MAXG do
        if GVIDA[i] > 0 then
          local dx, dy, dz = GX[i] - camx, GY[i] - camy, GZ[i] - camz
          if dx * dx + dy * dy + dz * dz < 4900 then
            local vel = sqrt(GVX[i] ^ 2 + GVY[i] ^ 2 + GVZ[i] ^ 2)
            local fade = 1 - max(0, GEDAD[i] / GVIDA[i] - 0.7) / 0.3
            gotaP.pos.x, gotaP.pos.y, gotaP.pos.z = GX[i], GY[i], GZ[i]
            if vel > 0.5 then gotaP.up.x, gotaP.up.y, gotaP.up.z = GVX[i] / vel, GVY[i] / vel, GVZ[i] / vel else gotaP.up.x, gotaP.up.y, gotaP.up.z = 0, 1, 0 end
            gotaP.width = GTAM[i]
            gotaP.height = GTAM[i] * (1 + min(2.5, vel * 0.12))
            local col = V.gColor
            col.r, col.g, col.b, col.mult = GR_[i], GG_[i], GB_[i], GA_[i] * fade
            V.gEspec = GE_[i]
            render.shaderedQuad(gotaP)
            n = n + 1
          end
        end
      end
      DIBUJO.gotas = n
      ESTAD.dibujadas = n
    end)
    if not ok then DIBUJO.error = 'gotas: ' .. tostring(e) activarChispas(DIBUJO.error) end
  end
end

-- para los tests (LuaJIT con ac.* simulado): acceso de solo lectura al estado
M4 = { celda = function(x, z) return celda(x, z, false) end, agua = function(id) return A[id] end, barro = function(id) return B[id] end,
  lateral = function(id) return L[id] end, pasadas = function(id) return NPAS[id] end, demo = function() return DEMO end, transito = function(id) return TR[id] end, hEf = hEf, nc = function() return NC end, np = function() return NP end,
  vivas = function() return vivas end, maxg = MAXG, estad = ESTAD, guardar = guardar, serializar = serializar, per = PER, red = RED,
  gotas = function() return GX, GY, GZ, GVX, GVY, GVZ, GVIDA, GCLS, GR_, GG_, GB_, GA_, GE_ end, rocioTope = ROCIO_TOPE, rocioV = ROCIO_V, publicar = publicar, loops = LOOPS, golpes = golpes,
  curvas = { vel = curvaVel, prof = curvaProf, lat = velLateral, atras = velAtras, arriba = velArriba, cantidad = cantidad },
  aplicarEventos = aplicarEventos, dibujo = DIBUJO, modoGotas = function() return MODO_GOTAS end, cfg = CFG }
`;
  function script(charcos, c) {
    const r = resumen(charcos);
    return [`-- charcos.lua: generado por el Generador de Pistas (M4, ${r.total} puntos de charco: ${r.barro} en surcos del barro, ${r.huella} en huellas, ${r.cuneta} en cunetas, ${r.pozo} en pozos).`,
      '-- Script de pista de Custom Shaders Patch: salpicaduras, sonido y agua/barro que cambian con el tránsito. Solo visual y sonoro: no toca la física.',
      '-- Coordenadas de AC (X, Y arriba, Z). Cada charco: tipo (1 barro, 2 huella, 3 cuneta, 4 pozo), X, Y del agua, Z, radio, hondura (m).',
      datosLua(charcos) + `local HASH = '${hash(charcos)}'\n` + LUA].join('\n');
  }
  // archivos a sumar al ZIP (rutas dentro de la pista); vacío si el efecto está apagado o no hay charcos
  function archivos(charcos, c) {
    if (!c || !c.on || !charcos || !charcos.length || (!c.salp && !c.son && !c.deg)) return [];
    const L = [{ ruta: 'extension/charcos.lua', datos: script(charcos, c) }];
    if (c.son) { L.push({ ruta: 'extension/sfx/agua_siseo.wav', datos: siseo() }); for (const v of [1, 2, 3]) L.push({ ruta: `extension/sfx/agua_golpe_${v}.wav`, datos: golpe(v) }); }
    return L;
  }
  const API = { DEF, CTL, cfg, recomendados, datosLua, hash, charcosAMano, resumen, extSeccion, script, archivos, golpe, siseo, wav, SR, LUA };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.EFX_AGUA = API;
})(typeof window !== 'undefined' ? window : globalThis);
