// ---------- M7-E0 · NÚCLEO DE SUPERFICIE (16/12/2026) ----------
// El script de pista de M4 (src/efectos_agua.js → extension/charcos.lua) convertido en un núcleo común de estado superficial:
// detección por rueda (todos los autos), celdas con identificador estable (sector, estación a lo largo del recorrido deportivo,
// carril), estado compacto por celda (pasadas P, compactación C, material removido R, acumulado L, huella H, agua A, barro B,
// pulido S), actualización por proximidad y frecuencia, pool de partículas y anillo de marcas compartidos, LOD, perfiles de calidad,
// persistencia por sector con hash (ac.storage, con tope) y reinicio manual/automático. El agua de M4 es la familia «agua» (misma
// salida); tierra, ripio, barro, nieve y hielo son interfaces documentadas que implementan M7-E y M7-F.
// Por defecto NO cambia la física (solo visual, partículas y sonido). Red (ac.OnlineEvent) y física (physics.setGripDecrease):
// EXPERIMENTALES, apagadas y sin verificar en AC. Ver docs/m7/SISTEMA_SUPERFICIES_DINAMICAS.md.
(function (G) {
  const SECTOR_M = 1200, S_OFF = 1000, CEL = 0.25, T_MAX = 8, PASO_EJE = 5;
  // familias: KEY de surfaces.ini (src/app.js surfacesIni) → familia. num: 1 hex fijo (estado guardado y red). campos: los que usa.
  const FAMILIAS = {
    agua: { num: 1, claves: null, campos: ['A', 'B', 'L', 'P'], estado: 'M4: descriptores de charco + celdas de mundo de 0,25 m (sin cambios)' },
    barro: { num: 2, claves: ['MUD', 'MUDDEEP'], campos: ['P', 'R', 'L', 'H', 'B'], estado: 'interfaz (M7-E)' },
    tierra: { num: 3, claves: ['CLAY', 'WET'], campos: ['P', 'C', 'H', 'L'], estado: 'interfaz (M7-E)' },
    ripio: { num: 4, claves: ['GRAVEL', 'STONY', 'LOOSE'], campos: ['P', 'C', 'R', 'L'], estado: 'interfaz (M7-E)' },
    nieve: { num: 5, claves: ['SNOW', 'POWDER'], campos: ['P', 'C', 'R', 'L', 'H'], estado: 'interfaz (M7-F)' },
    hielo: { num: 6, claves: ['ICE'], campos: ['P', 'S'], estado: 'interfaz (M7-F)' },
  };
  const CAMPOS = ['P', 'C', 'R', 'L', 'H', 'A', 'B', 'S'];
  // perfiles de calidad (valores propios; «medio» = topes de M4). Iguales a los del Lua (PERFILES en LUA_BASE).
  const PERFILES = {
    bajo: { num: 1, celdas: 8000, parches: 300, particulas: 16, guardadas: 2000, marcas: 512, lodTodo: 25, lodParches: 80, frecLejos: 4, ventana: 300 },
    medio: { num: 2, celdas: 20000, parches: 800, particulas: 48, guardadas: 8000, marcas: 1024, lodTodo: 40, lodParches: 120, frecLejos: 3, ventana: 500 },
    alto: { num: 3, celdas: 40000, parches: 1600, particulas: 96, guardadas: 16000, marcas: 2048, lodTodo: 60, lodParches: 160, frecLejos: 2, ventana: 800 },
  };
  // clave estable (misma fórmula que claveDe del Lua): sector·2^19 + i·2^6 + j; null fuera de ±8 m o antes de −1000 m
  function clave(s, t) {
    if (!(t > -T_MAX && t < T_MAX)) return null;
    const u = s + S_OFF; if (!(u >= 0)) return null;
    const sec = Math.floor(u / SECTOR_M), i = Math.min(4799, Math.floor((u - sec * SECTOR_M) / CEL)), j = Math.floor((t + T_MAX) / CEL);
    return { clave: sec * 524288 + i * 64 + j, sector: sec, i, j };
  }
  function centro(k) { const sec = Math.floor(k / 524288), r = k - sec * 524288, i = Math.floor(r / 64); return { s: sec * SECTOR_M + (i + 0.5) * CEL - S_OFF, t: (r - i * 64 + 0.5) * CEL - T_MAX, sector: sec }; }
  // eje del recorrido deportivo en coordenadas de AC, remuestreado cada 5 m en una grilla ABSOLUTA de s (múltiplos de 5 desde la
  // largada): con otra extensión de largada los puntos comunes caen en el mismo lugar y las claves no cambian.
  // pts: [[x, y], …] o [{x, y}, …] del generador (AC: X = x, Z = −y). pre: largo de la zona previa (la largada está en d = pre).
  function ejeDesdeGenerador(pts, o) {
    o = o || {}; const pre = +o.pre || 0, paso = o.paso || PASO_EJE;
    const P = (pts || []).map(p => Array.isArray(p) ? [p[0], -p[1]] : [p.x, -p.y]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (P.length < 2) return null;
    const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = d[d.length - 1], s0 = Math.ceil(-pre / paso) * paso, X = [], Z = [];
    let j = 0;
    for (let s = s0; s + pre <= total + 1e-9; s += paso) {
      const dd = s + pre; while (j < d.length - 2 && d[j + 1] < dd) j++;
      const L = d[j + 1] - d[j], u = L > 0 ? Math.min(1, Math.max(0, (dd - d[j]) / L)) : 0;
      X.push(Math.round((P[j][0] + (P[j + 1][0] - P[j][0]) * u) * 100) / 100); Z.push(Math.round((P[j][1] + (P[j + 1][1] - P[j][1]) * u) * 100) / 100);
    }
    return X.length >= 2 ? { s0, paso, x: X, z: Z } : null;
  }
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
  function nSectores(eje) { const sFin = eje.s0 + eje.paso * (eje.x.length - 1); return Math.floor((sFin + S_OFF) / SECTOR_M) + 1; }
  // hash por sector: puntos del eje del sector (±1 punto de borde, al cm) + la firma de superficies de ese sector (opcional, p. ej. las
  // zonas de superficie que caen en él). Si el usuario cambia un sector, solo ese sector pierde su estado guardado.
  function hashSectores(eje, superficies) {
    const n = nSectores(eje), out = [];
    for (let q = 0; q < n; q++) {
      const a = q * SECTOR_M - S_OFF - eje.paso, b = (q + 1) * SECTOR_M - S_OFF + eje.paso; let txt = q + ':';
      for (let k = 0; k < eje.x.length; k++) { const s = eje.s0 + k * eje.paso; if (s >= a && s <= b) txt += Math.round(eje.x[k] * 100) + ',' + Math.round(eje.z[k] * 100) + ';'; }
      out.push(fnv(txt + '|' + (superficies && superficies[q] != null ? String(superficies[q]) : '')));
    }
    return out;
  }
  // proyección (port de proyectar del Lua, búsqueda completa: para tests y herramientas)
  function proyectar(eje, x, z) {
    let best = Infinity, bk = -1, bu = 0;
    for (let k = 0; k < eje.x.length - 1; k++) {
      const ax = eje.x[k], az = eje.z[k], dx = eje.x[k + 1] - ax, dz = eje.z[k + 1] - az, l2 = dx * dx + dz * dz;
      const u = Math.min(1, Math.max(0, l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0)), qx = ax + dx * u - x, qz = az + dz * u - z, d2 = qx * qx + qz * qz;
      if (d2 < best) { best = d2; bk = k; bu = u; }
    }
    if (bk < 0 || best >= T_MAX * T_MAX) return null;
    const ax = eje.x[bk], az = eje.z[bk], dx = eje.x[bk + 1] - ax, dz = eje.z[bk + 1] - az, l = Math.hypot(dx, dz);
    return { s: eje.s0 + (bk + bu) * eje.paso, t: (dx * (z - az) - dz * (x - ax)) / l, seg: bk };
  }
  // datos del núcleo para el Lua. sup = { eje (ejeDesdeGenerador), familias: ['tierra', …], secciones: ['ROAD', …] (KEY por índice de
  // sección de surfaces.ini, en el orden de surfacesIni), superficies: firma por sector (opcional) }. Sin eje o sin familias: nil.
  function activo(sup) { return !!(sup && sup.eje && sup.eje.x && sup.eje.x.length >= 2 && Array.isArray(sup.familias) && sup.familias.some(f => FAMILIAS[f] && FAMILIAS[f].claves)); }
  function luaDatos(sup) {
    if (!activo(sup)) return 'local SUP_DATOS = nil\n';
    const e = sup.eje, d = [];
    let px = 0, pz = 0;
    for (let k = 0; k < e.x.length; k++) { const x = Math.round(e.x[k] * 100), z = Math.round(e.z[k] * 100); d.push(x - px, z - pz); px = x; pz = z; }
    const L = []; for (let i = 0; i < d.length; i += 24) L.push('  ' + d.slice(i, i + 24).join(',') + ',');
    const hs = hashSectores(e, sup.superficies), q = v => `'${String(v).replace(/[^A-Za-z0-9_]/g, '')}'`;
    const sec = (sup.secciones || []).length ? `{ [0] = ${sup.secciones.map(q).join(', ')} }` : 'nil';
    return `local SUP_DATOS = { nsec = ${hs.length}, secciones = ${sec},\n hashSec = { [0] = ${hs.map(h => `'${h}'`).join(', ')} },\n eje = { s0 = ${e.s0}, paso = ${e.paso}, d = {\n${L.join('\n')}\n } } }\n`;
  }
  // familias de estado estable activas (interfaces de M7-E/F; sin ganchos cambian solo P y la fecha de la celda)
  function luaFamilias(sup) {
    if (!activo(sup)) return '';
    return sup.familias.filter(f => FAMILIAS[f] && FAMILIAS[f].claves).map(f => FAMILIA_NIEVE(f, sup) || (FAMILIA_LUA(f, sup) + reglasM7E(f, sup))).join('');
  }
  // M7-F: nieve y hielo (src/superficie_nieve.js; en el navegador G.SUP_NIEVE). Sin el módulo, quedan las interfaces vacías de E0.
  function FAMILIA_NIEVE(id, sup) {
    const NV = G.SUP_NIEVE || ((typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./superficie_nieve.js') : null);
    return NV ? NV.lua(id, sup) : null;
  }
  // ---- M7-E: registro de las reglas de «tierra» y «ripio» (src/superficie_tierra.js). En node con require; en el navegador,
  // G.SUP_TIERRA (lo define build.py cuando G sume el archivo). Sin el módulo, la familia queda vacía como en E0. ----
  const reglasM7E = (f, sup) => { if (f !== 'tierra' && f !== 'ripio') return ''; const M = (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./superficie_tierra.js') : G.SUP_TIERRA; return M ? M.lua(f, sup) : ''; };
  // M7-G: el barro (MUD/MUDDEEP) deja marcas de rueda del anillo común (color propio, oscuro), con sup.barro.marcas (0–2, 0 = sin marcas).
  // El agua y el barro de los charcos siguen siendo los de M4 (familia agua).
  const MARCA_BARRO = [0.55, 0.45, 0.36, 0.55];
  function marcaBarro(sup) { const k = sup && sup.barro ? +sup.barro.marcas : 0; if (!(k > 0)) return ''; const a = Math.round(Math.min(1, MARCA_BARRO[3] * Math.min(2, k)) * 1000) / 1000;
    return `, marca = { ${MARCA_BARRO.slice(0, 3).join(', ')}, ${a} }`; }
  function FAMILIA_LUA(id, sup) {
    const F = FAMILIAS[id];
    return `-- familia «${id}» (${F.estado}). Campos: ${F.campos.join(', ')}. Ganchos que agrega su fase: pasada(slot, d, R, C), recuperar(slot, seg, C),\n` +
      `-- particulas(R, wh, v, C, presupuesto, slot) → usadas, marca = { r, g, b, a }, dibujar(C, cx, cy, cz), agarre(slot, C) (solo física experimental).\n` +
      `registrarFamilia({ id = '${id}', num = ${F.num}, claves = { ${F.claves.map(k => `'${k}'`).join(', ')} }, campos = { ${F.campos.map(k => `'${k}'`).join(', ')} }${id === 'barro' ? marcaBarro(sup) : ''} })\n`;
  }
  // claves del ext_config del núcleo (solo si está activo: sin núcleo la sección es la de M4 sin cambios)
  function extClaves(sup, c) {
    if (!activo(sup)) return [];
    c = c || {}; const b = v => (v ? 1 : 0), perf = PERFILES[c.perfil] || PERFILES.medio;
    return ['; M7-E0: núcleo de superficie (celdas estables, persistencia por sector). Red y física: EXPERIMENTALES, apagadas.',
      `superficies = 1`, `perfilSuperficie = ${perf.num}`, `persistenciaSuperficie = ${b(c.persist === 'persistente')}`, `restablecerSuperficie = ${b(c.reset)}`,
      `caducidadHoras = ${Math.max(0, +c.caducidadHoras || 0)}`, `redSuperficie = 0`, `fisicaExperimental = 0`];
  }
  const LUA_BASE = String.raw`
-- ===== Núcleo de superficie (M7-E0, 16/12/2026): el script de M4 convertido en núcleo común =====
-- Partes comunes a todas las familias: configuración, azar determinista, pool de partículas (gotas/terrones con trayectoria propia),
-- diagnóstico, registro de familias, celdas con identificador estable (sector, estación, carril), LOD, perfiles de calidad,
-- persistencia por sector y el bucle por auto. El agua de M4 es la familia «agua» (misma salida que antes); tierra, ripio, barro,
-- nieve y hielo se suman como familias (M7-E y M7-F). Por defecto NO cambia ninguna física: solo visual, partículas y sonido.
-- Todo lo de CSP va dentro de pcall: si una API falta, esa parte se apaga y el resto sigue.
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
CFG.diagHz = clamp(cfgv('diagHz', 2), 0.5, 60) -- solo ext_config (PHASE41-B, validación en AC): veces por segundo que se publica el diagnóstico
CFG.demoKmh = clamp(cfgv('demoKmh', 0), 0, 300)
CFG.demoSeg = clamp(cfgv('demoPasadaSeg', 2), 0.25, 60)
local DEMO = CFG.demoKmh > 0 and { kmh = CFG.demoKmh, seg = CFG.demoSeg, pasadas = 0, prox = 0, ultima = -1 } or nil
local T, DT = 0, 0.016
local function log(...) if CFG.diag ~= 0 then pcall(ac.log, '[charcos]', ...) end end
local function aviso(m) pcall(ac.warn, '[charcos] ' .. m) end
local function nrm2(x, z) local l = sqrt(x * x + z * z) if l < 1e-6 then return 0, 0 end return x / l, z / l end

local GOTA_BARRO = { 0.27, 0.20, 0.13, 0.72, 0.015 } -- color hacia el que se mezcla una gota según «mezcla» (agua: gota de barro removido (B de la celda): más oscura y algo más opaca, nunca opaca del todo)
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
local chispas = nil
local MODO_GOTAS = 'propias' -- 'propias' (render.shaderedQuad) o 'chispas' (respaldo si el shader falla)
local function activarChispas(motivo)
  if chispas or CFG.salp == 0 then return end
  MODO_GOTAS = 'chispas'
  pcall(function() chispas = ac.Particles.Sparks({ color = rgbm(0.35, 0.3, 0.24, 0.35), life = 0.7, size = 0.03, directionSpread = 0.25, positionSpread = 0.05 }) end)
  aviso('gotas con ac.Particles.Sparks (' .. tostring(motivo) .. ')')
end
-- shader de las gotas del pool común (billboard iluminado con la luz de la escena)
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

-- ---------- M7-E0 · núcleo de superficie: familias, celdas con identificador estable, LOD, persistencia por sector ----------
-- Una familia = { id, num (1 hex, fijo), claves = { 'GRAVEL', … } (KEY de surfaces.ini), campos = { 'P', 'C', … },
--   pasada(slot, d, R, C), recuperar(slot, seg, C), particulas(R, wh, v, C, presupuesto) → usadas, marca = { r, g, b, a },
--   dibujar(C, camx, camy, camz), agarre(slot, C) → 0..0,3 (documentado, SIN conectar: ver «física») }. Todos los ganchos son opcionales.
-- El agua de M4 es una familia sin «claves»: detecta con sus descriptores de charco y trae sus propios ganchos (auto, tras, dibujar…).
local FAM, FAMORD = {}, {}
local SUP = { activo = false, nfam = 0, porClave = {}, est = { pasadas = 0, creadas = 0, liberadas = 0, rechazadas = 0, marcas = 0, sinEje = 0 },
  sAutos = {}, tAutos = {}, autos = {}, ruedas = {}, secCargado = {}, cambiosSec = {}, guardSec = {}, reiniciados = {}, fisica = false }
local function registrarFamilia(F)
  if FAM[F.id] then return FAM[F.id] end
  FAM[F.id] = F
  FAMORD[#FAMORD + 1] = F
  if F.claves then
    F.num = F.num or (8 + SUP.nfam)
    SUP.nfam = SUP.nfam + 1
    for _, k in ipairs(F.claves) do SUP.porClave[k] = F end
  end
  if SUP.revisar then SUP.revisar() end
  return F
end
SUP.registrar = registrarFamilia
-- ganchos de sesión compartidos: CSP recibe UNA función por evento y el núcleo reparte (agua de M4 y celdas estables)
do
  local alSalir, alSesion, regS, regR = {}, {}, false, false
  function SUP.alSesion(fn)
    alSesion[#alSesion + 1] = fn
    if not regS then regS = true pcall(function() ac.onSessionStart(function(a, b) for _, f in ipairs(alSesion) do f(a, b) end end) end) end
  end
  function SUP.alSalir(fn)
    alSalir[#alSalir + 1] = fn
    if not regR then regR = true pcall(function() ac.onRelease(function() for _, f in ipairs(alSalir) do f() end end) end) end
  end
end
do
  local DATOS_S = SUP_DATOS
  -- perfiles de calidad (valores propios; «medio» = los topes de M4): celdas en memoria, marcas dibujadas por cuadro, partículas nuevas
  -- por cuadro (todos los autos y familias, el agua incluida), celdas guardadas, marcas vivas, LOD (m), frecuencia de autos lejanos
  -- (1 de cada n cuadros) y ventana alrededor de los autos (m de recorrido) que nunca se libera mientras haya lugar.
  local PERFILES = {
    { n = 'bajo', celdas = 8000, parches = 300, particulas = 16, guardadas = 2000, marcas = 512, lodTodo = 25, lodParches = 80, frecLejos = 4, ventana = 300 },
    { n = 'medio', celdas = 20000, parches = 800, particulas = 48, guardadas = 8000, marcas = 1024, lodTodo = 40, lodParches = 120, frecLejos = 3, ventana = 500 },
    { n = 'alto', celdas = 40000, parches = 1600, particulas = 96, guardadas = 16000, marcas = 2048, lodTodo = 60, lodParches = 160, frecLejos = 2, ventana = 800 },
  }
  local PF = PERFILES[clamp(floor(cfgv('perfilSuperficie', 2)), 1, 3)]
  SUP.perfil = PF
  local SCFG = { on = cfgv('superficies', 1), persist = cfgv('persistenciaSuperficie', 0), reset = cfgv('restablecerSuperficie', 0),
    caducidad = clamp(cfgv('caducidadHoras', 0), 0, 8760), red = cfgv('redSuperficie', 0), fisica = cfgv('fisicaExperimental', 0) }
  SUP.cfg = SCFG
  -- eje del recorrido deportivo: un punto cada PASO m (s = S0 + PASO·(k − 1)), en cm, el primero absoluto y el resto como diferencias
  local EX, EZ, NE, S0, PASO = {}, {}, 0, 0, 5
  if DATOS_S and DATOS_S.eje then
    local d = DATOS_S.eje.d
    S0, PASO = DATOS_S.eje.s0, DATOS_S.eje.paso
    local x, z = 0, 0
    for k = 1, #d - 1, 2 do x = x + d[k] z = z + d[k + 1] NE = NE + 1 EX[NE] = x / 100 EZ[NE] = z / 100 end
  end
  SUP.ne = NE
  -- índice espacial: baldosas de 50 m con los segmentos que las tocan (para encontrar el eje sin recorrerlo entero)
  local TB = 50
  local TIL = {}
  local function tkey(a, b) return (a + 32768) * 65536 + (b + 32768) end
  for k = 1, NE - 1 do
    local a0, a1 = floor(min(EX[k], EX[k + 1]) / TB), floor(max(EX[k], EX[k + 1]) / TB)
    local b0, b1 = floor(min(EZ[k], EZ[k + 1]) / TB), floor(max(EZ[k], EZ[k + 1]) / TB)
    for a = a0, a1 do for b = b0, b1 do local q = tkey(a, b) local l = TIL[q] if not l then l = {} TIL[q] = l end l[#l + 1] = k end end
  end
  local function distSeg(k, x, z)
    local ax, az = EX[k], EZ[k]
    local dx, dz = EX[k + 1] - ax, EZ[k + 1] - az
    local l2 = dx * dx + dz * dz
    local u = l2 > 0 and ((x - ax) * dx + (z - az) * dz) / l2 or 0
    u = clamp(u, 0, 1)
    local qx, qz = ax + dx * u - x, az + dz * u - z
    return qx * qx + qz * qz, u
  end
  local TMAX = 8 -- ±8 m del eje (6 bits de 0,25 m)
  -- mundo (x, z) → (s, t, segmento). hint: segmento del cuadro anterior (continuidad en horquillas y tramos que se cruzan)
  local function proyectar(x, z, hint)
    if NE < 2 then return nil end
    local best, bk, bu = 1e18, nil, 0
    if hint and hint >= 1 and hint < NE then
      for k = max(1, hint - 3), min(NE - 1, hint + 3) do local d2, u = distSeg(k, x, z) if d2 < best then best, bk, bu = d2, k, u end end
      if best > 4 then best, bk = 1e18, nil end -- a más de 2 m del segmento esperado: buscar en las baldosas
    end
    if not bk then
      local tx, tz = floor(x / TB), floor(z / TB)
      for a = -1, 1 do for b = -1, 1 do
        local l = TIL[tkey(tx + a, tz + b)]
        if l then for j = 1, #l do local k = l[j] local d2, u = distSeg(k, x, z) if d2 < best then best, bk, bu = d2, k, u end end end
      end end
    end
    if not bk or best >= TMAX * TMAX then return nil end
    local ax, az = EX[bk], EZ[bk]
    local dx, dz = EX[bk + 1] - ax, EZ[bk + 1] - az
    local l = sqrt(dx * dx + dz * dz)
    if l < 1e-6 then return nil end
    return S0 + (bk - 1 + bu) * PASO, (dx * (z - az) - dz * (x - ax)) / l, bk
  end
  -- (s, t) → mundo: punto del eje + normal izquierda (−dz, dx) · t
  local function mundo(s, t)
    if NE < 2 then return nil end
    local f = (s - S0) / PASO
    local k = clamp(floor(f) + 1, 1, NE - 1)
    local u = f - (k - 1)
    local dx, dz = EX[k + 1] - EX[k], EZ[k + 1] - EZ[k]
    local l = sqrt(dx * dx + dz * dz)
    if l < 1e-6 then l = 1 end
    return EX[k] + dx * u - dz / l * t, EZ[k] + dz * u + dx / l * t
  end
  SUP.proyectar, SUP.mundo = proyectar, mundo
  -- clave estable de celda: (sector de 1200 m contado desde 1000 m antes de la largada, estación de 0,25 m dentro del sector, carril
  -- de 0,25 m entre −8 y +8 m). Clave = sector·2^19 + i·2^6 + j. Misma celda física = misma clave al regenerar con otra extensión.
  local SECTOR_M, S_OFF, CELS = 1200, 1000, 0.25
  local function claveDe(s, t)
    if t <= -TMAX or t >= TMAX then return nil end
    local u = s + S_OFF
    if u < 0 then return nil end
    local sec = floor(u / SECTOR_M)
    local i = floor((u - sec * SECTOR_M) / CELS)
    if i > 4799 then i = 4799 end
    return sec * 524288 + i * 64 + floor((t + TMAX) / CELS), sec
  end
  local function centroDe(key)
    local sec = floor(key / 524288)
    local r = key - sec * 524288
    local i = floor(r / 64)
    return sec * SECTOR_M + (i + 0.5) * CELS - S_OFF, (r - i * 64 + 0.5) * CELS - TMAX
  end
  SUP.clave, SUP.centro = claveDe, centroDe
  local HASHSEC = DATOS_S and DATOS_S.hashSec or {}
  local NSEC = DATOS_S and DATOS_S.nsec or 0
  -- KEY de surfaces.ini por índice de sección (wheel.surfaceSectionIndex: campo presente en la PC, sonda P0; su relación con el orden de
  -- [SURFACE_n] es la del SDK, SIN verificar en AC). Lo exporta el generador en el orden de surfacesIni(); sin tabla, el núcleo se apaga.
  local SECC = DATOS_S and DATOS_S.secciones or nil
  SUP.secciones = SECC
  if DATOS_S and not SECC then aviso('núcleo de superficie sin tabla de secciones de surfaces.ini: queda apagado') end

  -- ---- celdas: arreglos paralelos por ranura (slot) + ranuras libres. Campos 0..1, salvo P (pasadas, 0..255) ----
  local CAMPOS = { 'P', 'C', 'R', 'L', 'H', 'A', 'B', 'S' }
  local CI = {} for f, n in ipairs(CAMPOS) do CI[n] = f end
  local CK, CSEC, CFAM, CULT, CY, CS = {}, {}, {}, {}, {}, {}
  local CV = {} for f = 1, 8 do CV[f] = {} end
  local SLOT, LIBRES, NSLOT, NCEL = {}, {}, 0, 0
  local FAMNUM = {}
  local function famDeNum(n) if not FAMNUM[n] then for _, F in ipairs(FAMORD) do if F.num == n then FAMNUM[n] = F end end end return FAMNUM[n] end
  local cargarSector, guardarSector
  local function alta(key, sec, fnum, y)
    local slot = table.remove(LIBRES)
    if not slot then NSLOT = NSLOT + 1 slot = NSLOT end
    CK[slot], CSEC[slot], CFAM[slot], CULT[slot], CY[slot], CS[slot] = key, sec, fnum, T, y or 0, (centroDe(key))
    for f = 1, 8 do CV[f][slot] = 0 end
    SLOT[key] = slot
    NCEL = NCEL + 1
    SUP.est.creadas = SUP.est.creadas + 1
    return slot
  end
  local function baja(slot)
    SLOT[CK[slot]] = nil
    CK[slot], CSEC[slot], CFAM[slot], CULT[slot], CY[slot], CS[slot] = nil, nil, nil, nil, nil, nil
    for f = 1, 8 do CV[f][slot] = nil end
    LIBRES[#LIBRES + 1] = slot
    NCEL = NCEL - 1
  end
  -- memoria acotada: al llegar al tope del perfil se libera 1/16 de las celdas, primero las que están fuera de la ventana de todos los
  -- autos y, entre ellas, las tocadas hace más tiempo. Sin ordenar: un histograma de la última pasada (64 franjas) da el corte en
  -- O(celdas). En modo persistente, sus sectores se guardan antes (solo esas celdas del sector se recorren).
  local CAND, HIST = {}, {}
  local function liberar()
    local SA, na = {}, 0
    for ci, sa in pairs(SUP.sAutos) do if T - (SUP.tAutos[ci] or -1e9) < 5 then na = na + 1 SA[na] = sa end end
    local meta = max(1, floor(PF.celdas / 16))
    local nc, tmin, tmax = 0, 1e18, -1e18
    for pasoV = 1, 2 do -- 1: solo fuera de la ventana; 2 (si no alcanzan): todas
      nc, tmin, tmax = 0, 1e18, -1e18
      for slot = 1, NSLOT do
        if CK[slot] then
          local ok = pasoV == 2
          if not ok then
            local s = CS[slot]
            ok = true
            for a = 1, na do if abs(s - SA[a]) <= PF.ventana then ok = false break end end
          end
          if ok then nc = nc + 1 CAND[nc] = slot local u = CULT[slot] if u < tmin then tmin = u end if u > tmax then tmax = u end end
        end
      end
      if nc >= meta then break end
    end
    -- corte por franjas de tiempo
    local ancho = (tmax - tmin) / 64 + 1e-9
    for b = 0, 64 do HIST[b] = 0 end
    for j = 1, nc do local b = floor((CULT[CAND[j]] - tmin) / ancho) HIST[b] = HIST[b] + 1 end
    local corte, acum = 64, 0
    for b = 0, 64 do acum = acum + HIST[b] if acum >= meta then corte = b break end end
    local sel, ns = {}, 0
    for j = 1, nc do
      if ns >= meta then break end
      local slot = CAND[j]
      if floor((CULT[slot] - tmin) / ancho) <= corte then ns = ns + 1 sel[ns] = slot end
    end
    for j = nc, 1, -1 do CAND[j] = nil end
    if SCFG.persist ~= 0 then
      for j = 1, ns do local sec = CSEC[sel[j]] guardarSector(sec, sel[j]) SUP.secCargado[sec] = false end
    end
    for j = 1, ns do baja(sel[j]) end
    SUP.est.liberadas = SUP.est.liberadas + ns
  end
  local function celdaSup(key, sec, F, y, crear)
    local slot = SLOT[key]
    if slot or not crear then return slot end
    if SCFG.persist ~= 0 and not SUP.secCargado[sec] then cargarSector(sec) slot = SLOT[key] if slot then return slot end end
    if NCEL >= PF.celdas then liberar() end
    if NCEL >= PF.celdas then SUP.est.rechazadas = SUP.est.rechazadas + 1 return nil end
    return alta(key, sec, F.num, y)
  end
  -- API para las familias (E: tierra/ripio, F: nieve/hielo)
  local C = {}
  function C.get(slot, n) return CV[CI[n]][slot] end
  function C.set(slot, n, v) local f = CI[n] if f == 1 then CV[1][slot] = clamp(v, 0, 255) else CV[f][slot] = clamp(v, 0, 1) end SUP.cambiosSec[CSEC[slot]] = true end
  function C.sumar(slot, n, dv) C.set(slot, n, CV[CI[n]][slot] + dv) end
  function C.centro(slot) return centroDe(CK[slot]) end
  function C.mundo(slot) local s, t = centroDe(CK[slot]) local x, z = mundo(s, t) return x, CY[slot], z end
  function C.ultima(slot) return CULT[slot] end
  -- M7-G (pedidos de E y F): familia (num) de una ranura, ranura de una clave (nil si no está en memoria) y clave de una ranura
  function C.familia(slot) return CFAM[slot] end
  function C.buscar(key) return key and SLOT[key] or nil end
  function C.clave(slot) return CK[slot] end
  -- celda vecina a dt metros hacia el costado (misma estación), de la misma familia; crear = true la agrega si hay lugar
  function C.vecina(slot, dt, crear)
    local s, t = centroDe(CK[slot])
    local key, sec = claveDe(s, t + dt)
    if not key then return nil end
    local F = famDeNum(CFAM[slot])
    return celdaSup(key, sec, F, CY[slot], crear)
  end
  C.soltar, C.rnd, C.log = soltar, rnd, log
  SUP.C = C
  -- marcas: anillo fijo por perfil (no crece). Tira entre dos contactos consecutivos de una rueda: sigue la trayectoria real.
  local MK = { n = 0, cab = 0 }
  -- M7-G: altura en los dos extremos (y1 al comienzo, y2 al final; sin y2, la tira es horizontal como en E0): en una cuesta la tira
  -- sigue la pendiente y no queda la mitad bajo el piso.
  local MX1, MZ1, MX2, MZ2, MY, MY2, MW, MR, MG, MB, MA = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
  function C.marca(x1, z1, x2, z2, y, ancho, col, k, y2)
    MK.cab = MK.cab % PF.marcas + 1
    local i = MK.cab
    MX1[i], MZ1[i], MX2[i], MZ2[i], MY[i], MY2[i], MW[i] = x1, z1, x2, z2, y, y2 or y, ancho
    MR[i], MG[i], MB[i], MA[i] = col[1], col[2], col[3], col[4] * clamp(k or 1, 0, 1)
    if MK.n < PF.marcas then MK.n = MK.n + 1 end
    SUP.est.marcas = SUP.est.marcas + 1
  end

  -- ---- persistencia por sector: ac.storage['m7s_<sector>'] = 'M7S1|<hash del sector>|<hora>|' + celdas de 22 hex ----
  -- (5 clave local, 1 familia, 8 campos × 2). Tope: 50 kB por sector y «guardadas» del perfil en total (las más transitadas de toda la
  -- pista). Si el hash del sector cambió (el usuario editó ese sector), solo ese sector empieza intacto (reinicio automático).
  -- caducidadHoras > 0: también por antigüedad. Las celdas liberadas por el tope de memoria pasan a GUARD (texto ya codificado, en
  -- memoria) y vuelven si un auto regresa a su sector: liberar y guardar no recorren ni ordenan todo el estado.
  local POR_SECTOR = floor(50000 / 22)
  local GUARD, GUARDP = {}, {} -- [sector][clave local hex] = celda codificada / pasadas
  local function hx2(v, n) return string.format('%0' .. n .. 'x', clamp(floor(v + 0.5), 0, 16 ^ n - 1)) end
  local function leerS(k) local ok, v = pcall(function() return ac.storage[k] end) if ok and type(v) == 'string' then return v end return nil end
  local function escribirS(k, v) local ok, e = pcall(function() ac.storage[k] = v end) if not ok then SUP.errorGuardado = tostring(e) end return ok end
  local function ahora() local ok, t = pcall(os.time) if ok and type(t) == 'number' then return t end return 0 end
  local function b8(v) v = floor(v * 255 + 0.5) if v < 0 then return 0 elseif v > 255 then return 255 end return v end
  local function cod(slot)
    local V = CV
    return string.format('%05x%x%02x%02x%02x%02x%02x%02x%02x%02x', CK[slot] % 524288, CFAM[slot] % 16, clamp(floor(V[1][slot] + 0.5), 0, 255),
      b8(V[2][slot]), b8(V[3][slot]), b8(V[4][slot]), b8(V[5][slot]), b8(V[6][slot]), b8(V[7][slot]), b8(V[8][slot]))
  end
  local function trozos(cuerpo, fn) for p = 1, #cuerpo - 21, 22 do fn(cuerpo:sub(p, p + 21)) end end
  local function leerSector(sec)
    local s = leerS('m7s_' .. sec)
    if not s or s == '' then return nil end
    local h, t, cuerpo = s:match('^M7S1|(%x+)|(%d+)|(.*)$')
    if not h then return nil, 'formato' end
    if h ~= HASHSEC[sec] then return nil, 'hash' end
    local tt = tonumber(t) or 0
    if SCFG.caducidad > 0 and tt > 0 and ahora() > 0 and ahora() - tt > SCFG.caducidad * 3600 then return nil, 'caducado' end
    return cuerpo
  end
  local function aGuard(sec, c)
    local g = GUARD[sec] if not g then g = {} GUARD[sec] = g GUARDP[sec] = {} end
    local k = c:sub(1, 5)
    g[k] = c GUARDP[sec][k] = tonumber(c:sub(7, 8), 16) or 0
  end
  local function decodificar(sec, c)
    local kl, fnum = tonumber(c:sub(1, 5), 16), tonumber(c:sub(6, 6), 16)
    if not kl or not fnum or not famDeNum(fnum) then return false end
    local key = sec * 524288 + kl
    if SLOT[key] then return true end
    if NCEL >= PF.celdas then return false end
    local slot = alta(key, sec, fnum, 0)
    CV[1][slot] = tonumber(c:sub(7, 8), 16) or 0
    for f = 2, 8 do CV[f][slot] = (tonumber(c:sub(5 + 2 * f, 6 + 2 * f), 16) or 0) / 255 end
    -- M7-G: aviso a la familia (celda cargada de ac.storage, sin pasada en esta sesión; su altura no se guarda: CY = 0)
    local F = famDeNum(fnum)
    if F and F.alCargar then local ok, e = pcall(F.alCargar, slot, C) if not ok then aviso('alCargar ' .. tostring(F.id) .. ': ' .. tostring(e)) end end
    return true
  end
  -- sector a memoria: la primera vez desde ac.storage, después desde GUARD (celdas que se liberaron)
  cargarSector = function(sec)
    SUP.secCargado[sec] = true
    if SCFG.persist == 0 then return 0 end
    local n = 0
    if not SUP.leido then SUP.leido = {} end
    if not SUP.leido[sec] then
      SUP.leido[sec] = true
      local cuerpo, motivo = leerSector(sec)
      if not cuerpo then
        if motivo then escribirS('m7s_' .. sec, '') SUP.reiniciados[#SUP.reiniciados + 1] = sec .. ':' .. motivo end
        return 0
      end
      trozos(cuerpo, function(c) aGuard(sec, c) end)
    end
    local g = GUARD[sec]
    if g then
      for k, c in pairs(g) do
        if NCEL >= PF.celdas then break end
        if decodificar(sec, c) then g[k] = nil GUARDP[sec][k] = nil n = n + 1 end
      end
    end
    SUP.guardSec[sec] = n
    return n
  end
  -- antes de liberar una celda (modo persistente): su texto pasa a GUARD
  guardarSector = function(sec, slot)
    if SCFG.persist == 0 then return false end
    if slot then aGuard(sec, cod(slot)) end
    SUP.cambiosSec[sec] = true
    return true
  end
  -- guardado completo (cada 30 s con cambios y al salir): las «guardadas» celdas con más pasadas de toda la pista (memoria + GUARD),
  -- elegidas por franjas de pasadas (0–255, sin ordenar todo), con tope de 50 kB por sector. Lo que no entra se descarta (tope fijo).
  function SUP.guardarTodo()
    if SCFG.persist == 0 then return 0 end
    for sec = 0, NSEC - 1 do if SUP.leido and not SUP.leido[sec] then cargarSector(sec) end end
    local cnt = {}
    for b = 0, 255 do cnt[b] = 0 end
    for slot = 1, NSLOT do if CK[slot] then local b = clamp(floor(CV[1][slot] + 0.5), 0, 255) cnt[b] = cnt[b] + 1 end end
    for sec, gp in pairs(GUARDP) do for _, pp in pairs(gp) do cnt[pp] = cnt[pp] + 1 end end
    local corte, acum = 0, 0
    for b = 255, 0, -1 do acum = acum + cnt[b] if acum >= PF.guardadas then corte = b break end end
    -- todo lo que tiene más pasadas que el corte entra
    local L, nsec, total = {}, {}, 0
    local function poner(sec, c) local l = L[sec] if not l then l = {} L[sec] = l nsec[sec] = 0 end if nsec[sec] < POR_SECTOR then nsec[sec] = nsec[sec] + 1 l[nsec[sec]] = c total = total + 1 end end
    -- las de la franja del corte: primero las de memoria (en orden de ranura), después las de GUARD, hasta llenar (sin ordenar)
    local borde, nb = {}, 0
    for slot = 1, NSLOT do
      if CK[slot] then
        local b = clamp(floor(CV[1][slot] + 0.5), 0, 255)
        if b > corte then poner(CSEC[slot], cod(slot)) elseif b == corte then nb = nb + 1 borde[nb] = slot end
      end
    end
    for sec, g in pairs(GUARD) do for k, c in pairs(g) do if GUARDP[sec][k] > corte then poner(sec, c) end end end
    for j = 1, nb do if total >= PF.guardadas then break end local slot = borde[j] poner(CSEC[slot], cod(slot)) end
    for sec, g in pairs(GUARD) do
      if total >= PF.guardadas then break end
      for k, c in pairs(g) do if total >= PF.guardadas then break end if GUARDP[sec][k] == corte then poner(sec, c) end end
    end
    local escritos, t = 0, ahora()
    for sec = 0, NSEC - 1 do
      local l = L[sec]
      if l or (SUP.guardSec[sec] or 0) > 0 then
        if escribirS('m7s_' .. sec, 'M7S1|' .. (HASHSEC[sec] or '0') .. '|' .. t .. '|' .. (l and table.concat(l) or '')) then SUP.guardSec[sec] = l and #l or 0 escritos = escritos + 1 end
      end
    end
    -- lo de GUARD que no entró en el tope se descarta (memoria fija)
    for sec, g in pairs(GUARD) do for k in pairs(g) do if GUARDP[sec][k] < corte then g[k] = nil GUARDP[sec][k] = nil end end end
    SUP.cambiosSec = {}
    SUP.ultimoGuardado = T
    return escritos
  end
  function SUP.bytesGuardados()
    local b = 0
    for sec = 0, NSEC - 1 do local s = leerS('m7s_' .. sec) if s then b = b + #s end end
    return b
  end
  function SUP.reiniciar(motivo)
    for slot = 1, NSLOT do if CK[slot] then baja(slot) end end
    LIBRES, NSLOT = {}, 0
    SUP.secCargado, SUP.cambiosSec, SUP.guardSec, SUP.leido = {}, {}, {}, {}
    for k in pairs(GUARD) do GUARD[k] = nil GUARDP[k] = nil end
    MK.n, MK.cab = 0, 0
    if motivo == 'manual' then for sec = 0, NSEC - 1 do escribirS('m7s_' .. sec, '') end end
    log('superficie: estado reiniciado (' .. tostring(motivo) .. ')')
  end
  function SUP.cargar()
    if not SUP.activo then return end
    if SCFG.persist ~= 0 and SCFG.reset ~= 0 then SUP.reiniciar('manual') SUP.restablecido = true end
    local n = 0
    if SCFG.persist ~= 0 and SCFG.reset == 0 then for sec = 0, NSEC - 1 do n = n + cargarSector(sec) end end
    SUP.cargadas = n
    SUP.alSesion(function(_, reinicio) if reinicio and SCFG.persist == 0 then SUP.reiniciar('sesión nueva') end end)
    if SCFG.persist ~= 0 then SUP.alSalir(function() SUP.guardarTodo() end) end
    log('núcleo de superficie: ' .. NE .. ' puntos de eje · ' .. NSEC .. ' sectores · perfil ' .. PF.n .. ' · ' .. SUP.nfam .. ' familias · persistencia '
      .. (SCFG.persist ~= 0 and ('por sector (' .. n .. ' celdas cargadas)') or 'etapa') .. ' · red ' .. tostring(SUP.red.activa) .. ' · física ' .. tostring(SUP.fisica))
  end

  -- ---- red (EXPERIMENTAL, apagada por defecto, NO verificada online): eventos de pasada de 10 hex (clave 7, familia 1, intensidad 2) ----
  local RS = { activa = false, cola = {}, enviados = 0, recibidos = 0, aplicados = 0, remotos = {}, ultimo = -1 }
  SUP.red = RS
  local enviarS = nil
  -- ---- física: NO se cambia en vivo. physics.setGripDecrease (SDK, requiere [_SCRIPTING_PHYSICS] ALLOW_TRACK_SCRIPTS=1) INVALIDA LA
  -- VUELTA y solo baja el agarre; physics.addTrackSurface da tirones en CSP 0.2.11 (changelog); el tipo del parámetro de ruedas no está
  -- verificado. No son seguras para un tramo cronometrado: el gancho agarre(slot, C) de las familias queda documentado y SIN conectar.
  -- fisicaExperimental = 1 solo deja constancia en el log (docs/m7/COMPATIBILIDAD_CSP.md §4, LIMITACIONES.md).
  local function revisar()
    local hayFam = false
    for _, F in ipairs(FAMORD) do if F.claves then hayFam = true end end
    SUP.activo = SCFG.on ~= 0 and NE >= 2 and hayFam and SECC ~= nil
  end
  SUP.revisar = revisar
  revisar()
  if SCFG.fisica ~= 0 then aviso('fisicaExperimental: sin conectar (setGripDecrease invalida la vuelta; addTrackSurface da tirones en 0.2.11)') end
  if SCFG.red ~= 0 then
    local ok, e = pcall(function()
      enviarS = ac.OnlineEvent({ m7clave = ac.StructItem.key('GenPistasM7Sup'), m7datos = ac.StructItem.string(150) }, function(sender, msg)
        if sender == nil or sender.index == 0 then return end
        RS.recibidos = RS.recibidos + 1
        RS.remotos[sender.index] = T
        local s = tostring(msg.m7datos)
        for p = 1, #s - 9, 10 do
          local key, fnum, d = tonumber(s:sub(p, p + 6), 16), tonumber(s:sub(p + 7, p + 7), 16), tonumber(s:sub(p + 8, p + 9), 16)
          local F = fnum and famDeNum(fnum)
          if key and F and d then
            local slot = celdaSup(key, floor(key / 524288), F, nil, true)
            if slot then CV[1][slot] = min(255, CV[1][slot] + 1) CULT[slot] = T if F.pasada then F.pasada(slot, d / 255, nil, C) end RS.aplicados = RS.aplicados + 1 end
          end
        end
      end)
    end)
    RS.activa = ok and enviarS ~= nil
    if not ok then aviso('red de superficie apagada: ' .. tostring(e)) end
  end

  -- ---- detección por rueda (todos los autos, las 4 ruedas) ----
  local function famDe(wh)
    if not SECC then return nil end
    local i = tonumber(wh.surfaceSectionIndex)
    local k = i and SECC[i]
    return k and SUP.porClave[k] or nil
  end
  local function ruedaS(ci, w)
    local k = ci * 4 + w
    local R = SUP.ruedas[k]
    if not R then R = { rec = {}, nrec = 0, ci = ci, w = w } SUP.ruedas[k] = R end
    return R
  end
  local function recienteS(R, key)
    for j = 1, #R.rec do if R.rec[j] == key then return true end end
    R.nrec = R.nrec % 8 + 1 R.rec[R.nrec] = key
    return false
  end
  local function pasada(slot, F, d, R)
    if F.recuperar and CULT[slot] < T then F.recuperar(slot, T - CULT[slot], C) end
    CV[1][slot] = min(255, CV[1][slot] + 1)
    CULT[slot] = T
    if F.pasada then F.pasada(slot, d, R, C) end
    SUP.cambiosSec[CSEC[slot]] = true
    SUP.est.pasadas = SUP.est.pasadas + 1
  end
  function SUP.auto(ci, c, camx, camy, camz, presupuesto, online)
    local A = SUP.autos[ci]
    if not A then A = { frame = 0 } SUP.autos[ci] = A end
    local P = c.position
    local s0, _, k0 = proyectar(P.x, P.z, A.seg)
    if s0 then A.seg = k0 SUP.sAutos[ci], SUP.tAutos[ci] = s0, T end
    local dcam = sqrt((P.x - camx) ^ 2 + (P.y - camy) ^ 2 + (P.z - camz) ^ 2)
    local lod = dcam < PF.lodTodo and 1 or (dcam < PF.lodParches and 2 or 3)
    A.frame = A.frame + 1
    A.lod = lod
    if lod == 3 and A.frame % PF.frecLejos ~= 0 then return presupuesto end -- autos lejanos: 1 de cada frecLejos cuadros (el barrido cubre el hueco)
    local remoto = RS.activa and RS.remotos[ci] ~= nil and T - RS.remotos[ci] < 5
    local v = (tonumber(c.speedKmh) or 0) / 3.6
    local salto = lod == 3 and 3 * PF.frecLejos or 3
    for w = 0, 3 do
      local wh = c.wheels[w]
      local R = ruedaS(ci, w)
      local F = famDe(wh)
      local s, t, k, x, y, z
      if F then
        local cp = wh.contactPoint
        if cp then x, y, z = cp.x, cp.y, cp.z else local q = wh.position x, y, z = q.x, q.y - (tonumber(wh.tyreRadius) or 0.3), q.z end
        s, t, k = proyectar(x, z, R.seg or A.seg)
        if not s then SUP.est.sinEje = SUP.est.sinEje + 1 end
      end
      if s then
        R.seg = k
        local d = clamp(v / 12, 0.15, 1) * sqrt(clamp(tonumber(wh.loadK) or 1, 0.3, 2)) -- curvas de M4 (loadK: estimación de CSP)
        local ancho = tonumber(wh.tyreWidth) or 0.2
        if not remoto and v > 0.5 then
          local sa, ta = s, t
          if R.uf == F and R.us then sa, ta = R.us, R.ut end
          local ds, dt_ = s - sa, t - ta
          local largo = sqrt(ds * ds + dt_ * dt_)
          if largo > salto then sa, ta, ds, dt_, largo = s, t, 0, 0, 0 end
          local pasos = min(96, floor(largo / (CELS * 0.5)) + 1)
          for st = 1, pasos do
            local u = st / pasos
            local ss, tt = sa + ds * u, ta + dt_ * u
            for f = -1, 1 do
              local key, sec = claveDe(ss, tt + f * ancho * 0.45)
              if key and not recienteS(R, key) then
                local slot = celdaSup(key, sec, F, y, true)
                if slot then
                  pasada(slot, F, d, R)
                  if RS.activa and ci == 0 then local q = RS.cola if #q >= 256 then table.remove(q, 1) end q[#q + 1] = hx2(key, 7) .. hx2(F.num, 1) .. hx2(d * 255, 2) end
                end
              end
            end
          end
          if F.marca and lod <= 2 then
            if R.mx and R.uf == F then
              local mdx, mdz = x - R.mx, z - R.mz
              local m2 = mdx * mdx + mdz * mdz
              if m2 >= 0.25 then
                if m2 < 9 then
                  -- M7-G: marca = { r, g, b, a } o función (R, d, slot, C) → color (o nil: sin marca), con la celda bajo el centro de la rueda
                  local col = F.marca
                  if type(col) == 'function' then local ok, cc = pcall(col, R, d, SLOT[(claveDe(s, t))], C) col = ok and cc or nil end
                  if col then C.marca(R.mx, R.mz, x, z, R.my or y, ancho, col, d, y) end
                end
                R.mx, R.mz, R.my = x, z, y
              end
            else R.mx, R.mz, R.my = x, z, y end
          end
        end
        if lod == 1 and F.particulas and presupuesto > 0 then
          local slot = SLOT[(claveDe(s, t))]
          presupuesto = presupuesto - (F.particulas(R, wh, v, C, presupuesto, slot) or 0)
        end
      end
      R.us, R.ut, R.uf = s, t, s and F or nil
      if not s then R.mx = nil end
    end
    return presupuesto
  end
  local ultG = 0
  function SUP.tras(dt, online)
    if RS.activa and online and #RS.cola > 0 and T - RS.ultimo >= 0.25 then
      local n = min(15, #RS.cola)
      local ok, r = pcall(enviarS, { m7datos = table.concat(RS.cola, '', 1, n) })
      if ok and r ~= false then for _ = 1, n do table.remove(RS.cola, 1) end RS.enviados, RS.ultimo = RS.enviados + 1, T end
    end
    if SCFG.persist ~= 0 and next(SUP.cambiosSec) and T - ultG > 30 then ultG = T SUP.guardarTodo() end
  end
  -- dibujo: marcas cercanas (anillo) en modo multiplicar + el gancho dibujar de cada familia
  local SH_MARCA = [[
float4 main(PS_IN pin) {
  float2 p = pin.Tex * 2 - 1;
  float borde = saturate((1 - abs(p.x)) * 3);
  return float4(lerp(float3(1, 1, 1), gColor.rgb, gColor.a * borde), 1);
}]]
  local marcaP = nil
  function SUP.crearDibujo()
    marcaP = { p1 = vec3(0, 0, 0), p2 = vec3(0, 0, 0), p3 = vec3(0, 0, 0), p4 = vec3(0, 0, 0), async = true, cacheKey = 46301, shader = SH_MARCA,
      values = { gColor = rgbm(1, 1, 1, 1) } }
  end
  SUP.dibujo = { marcas = 0, error = nil }
  function SUP.dibujar(camx, camy, camz)
    if marcaP and MK.n > 0 then
      local ok, e = pcall(function()
        render.setBlendMode(render.BlendMode.BlendMultiply)
        render.setDepthMode(render.DepthMode.ReadOnlyLessEqual)
        local n, lim, r2 = 0, PF.parches, PF.lodParches * PF.lodParches
        for j = 0, MK.n - 1 do
          if n >= lim then break end
          local i = (MK.cab - 1 - j) % PF.marcas + 1 -- de la más nueva a la más vieja
          local dx, dz = MX2[i] - camx, MZ2[i] - camz
          if dx * dx + dz * dz < r2 then
            local ux, uz = nrm2(MX2[i] - MX1[i], MZ2[i] - MZ1[i])
            local hx_, hz_ = -uz * MW[i] * 0.5, ux * MW[i] * 0.5
            local y, y2 = MY[i] + 0.003, MY2[i] + 0.003
            marcaP.p1.x, marcaP.p1.y, marcaP.p1.z = MX1[i] - hx_, y, MZ1[i] - hz_
            marcaP.p2.x, marcaP.p2.y, marcaP.p2.z = MX1[i] + hx_, y, MZ1[i] + hz_
            marcaP.p3.x, marcaP.p3.y, marcaP.p3.z = MX2[i] + hx_, y2, MZ2[i] + hz_
            marcaP.p4.x, marcaP.p4.y, marcaP.p4.z = MX2[i] - hx_, y2, MZ2[i] - hz_
            local col = marcaP.values.gColor
            col.r, col.g, col.b, col.mult = MR[i], MG[i], MB[i], MA[i]
            render.shaderedQuad(marcaP)
            n = n + 1
          end
        end
        SUP.dibujo.marcas = n
        render.setBlendMode(render.BlendMode.AlphaBlend)
      end)
      if not ok and not SUP.dibujo.error then SUP.dibujo.error = tostring(e) aviso('marcas: ' .. SUP.dibujo.error) end
    end
    for _, F in ipairs(FAMORD) do if F.claves and F.dibujar then pcall(F.dibujar, C, camx, camy, camz) end end
  end
  function SUP.diag()
    local sg = 0 for _, n in pairs(SUP.guardSec) do sg = sg + n end
    local fams = {} for _, F in ipairs(FAMORD) do if F.claves then fams[#fams + 1] = F.id end end
    local mem = 0 pcall(function() mem = floor(collectgarbage('count')) end)
    return { perfil = PF.n, celdas = NCEL, tope = PF.celdas, ranuras = NSLOT, familias = fams, est = SUP.est, marcas = MK.n, guardadas = sg,
      sectores = NSEC, eje = NE, reiniciados = SUP.reiniciados, fisica = SUP.fisica, red = RS.activa, memKB = mem,
      persistencia = SCFG.persist ~= 0 and 'sector' or 'etapa' }
  end
  -- solo tests / diagnóstico
  SUP.celda = function(key) return SLOT[key] end
  SUP.campo = function(slot, n) return CV[CI[n]][slot] end
  SUP.ncel = function() return NCEL end
  SUP.cod = cod
  SUP.guardarSector, SUP.cargarSector = guardarSector, cargarSector
  SUP.marcasVivas = function() return MK.n end
  SUP.marcaY = function(i) return MY[i], MY2[i] end -- tests: alturas de los extremos de la marca i del anillo
end
local DIBUJO = { capas = 0, gotas = 0, error = nil }
local D = { v = 'm4-charcos-1', hash = HASH }
local primera = true
-- diagnóstico publicado: campos comunes + los de cada familia (gancho diag) + el núcleo de celdas estables si está activo
local function publicar(fps, carsCount)
  if not mmf and CFG.diag == 0 then return end
  D.t, D.fps, D.autos, D.vivas, D.pool, D.modoGotas = T, fps, carsCount, vivas, MAXG, MODO_GOTAS
  D.part = ESTAD
  for _, F in ipairs(FAMORD) do if F.diag then F.diag(D, carsCount) end end
  if SUP.activo then D.nucleo = SUP.diag() end
  local ok, s = pcall(enc, D)
  if not ok then s = '{"v":"m4-charcos-1","error":"enc"}' end
  if #s >= MMF_CAP then D.charcos = nil s = enc(D) end
  if #s >= MMF_CAP then D.nucleo = nil s = enc(D) end
  if mmf then pcall(function() mmf.texto = s end) end
  D.ultimoJson = nil
  return s
end
`;
  const LUA_BUCLE = String.raw`
-- ---------- M7-E0 · carga, bucle por cuadro y dibujo (comunes a todas las familias) ----------
for _, F in ipairs(FAMORD) do if F.carga then F.carga() end end
SUP.cargar()

local ultPub = -10
function script.update(dt)
  dt = tonumber(dt) or 0.016
  DT = dt
  T = T + dt
  for _, F in ipairs(FAMORD) do if F.antes then F.antes(dt) end end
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
  -- partículas nuevas por cuadro, compartidas por todos los autos y familias (perfil medio = 48, como M4; la mitad con FPS < 45)
  local presupuesto = fps < 45 and floor(SUP.perfil.particulas / 2) or SUP.perfil.particulas
  for ci = 0, carsCount - 1 do
    local c = nil
    pcall(function() c = ac.getCar(ci) end)
    if c ~= nil then
      local activo = true
      pcall(function() if c.isActive == false then activo = false end end)
      if activo then
        if not sim then local P = c.position camx, camy, camz = P.x, P.y, P.z end
        for _, F in ipairs(FAMORD) do
          if F.auto then
            local ok, r = pcall(F.auto, ci, c, camx, camy, camz, presupuesto, online)
            if ok then presupuesto = r elseif primera then aviso('auto ' .. ci .. ': ' .. tostring(r)) end
          end
        end
        if SUP.activo then
          local ok, r = pcall(SUP.auto, ci, c, camx, camy, camz, presupuesto, online)
          if ok then presupuesto = r elseif primera then aviso('superficie, auto ' .. ci .. ': ' .. tostring(r)) end
        end
      end
    end
  end
  if primera then primera = false log('primer cuadro: ' .. carsCount .. ' autos') end
  for _, F in ipairs(FAMORD) do if F.tras then F.tras(dt, online) end end
  if SUP.activo then SUP.tras(dt, online) end
  if CFG.diag ~= 0 and T - ultPub >= 1 / CFG.diagHz then ultPub = T publicar(fps, carsCount) end
end

-- ---------- dibujo: gotas del pool común (billboard propio) + capas de cada familia + marcas del núcleo ----------
local gotaP = nil
do
  local ok, e = pcall(function()
    gotaP = { pos = vec3(0, 0, 0), up = vec3(0, 1, 0), width = 0.03, height = 0.03, async = true, cacheKey = 46201, shader = SH_GOTA,
      values = { gColor = rgbm(0.5, 0.4, 0.3, 0.6), gEspec = 0.03, gBrillo = CFG.brilloGotas } }
    for _, F in ipairs(FAMORD) do if F.crearDibujo then F.crearDibujo() end end
    if SUP.activo then SUP.crearDibujo() end
  end)
  if not ok then
    gotaP = nil
    for _, F in ipairs(FAMORD) do if F.sinDibujo then F.sinDibujo() end end
    aviso('sin dibujo propio: ' .. tostring(e)) activarChispas('sin vec/rgb')
  end
end
function script.draw3D()
  local alguna = SUP.activo
  for _, F in ipairs(FAMORD) do if F.dibujar and (not F.dibujoActivo or F.dibujoActivo()) then alguna = true end end
  if not alguna then return end
  local cam = nil
  pcall(function() cam = ac.getSim().cameraPosition end)
  local camx, camy, camz = 0, 0, 0
  if cam then camx, camy, camz = cam.x, cam.y, cam.z end
  for _, F in ipairs(FAMORD) do if F.dibujar and not F.claves and (not F.dibujoActivo or F.dibujoActivo()) then F.dibujar(camx, camy, camz) end end
  if SUP.activo then SUP.dibujar(camx, camy, camz) end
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

-- para los tests (LuaJIT con ac.* simulado) y el diagnóstico: acceso al núcleo
M7SUP = SUP
`;
  // script completo: cabecera (comentarios + datos de cada familia) · base del núcleo · familias · bucle
  function componer(cabecera, familiasLua, sup) {
    return cabecera + luaDatos(sup) + LUA_BASE + familiasLua + luaFamilias(sup) + LUA_BUCLE;
  }
  const API = { SECTOR_M, S_OFF, CEL, T_MAX, PASO_EJE, FAMILIAS, CAMPOS, PERFILES, clave, centro, ejeDesdeGenerador, hashSectores, nSectores, proyectar,
    activo, luaDatos, luaFamilias, FAMILIA_LUA, extClaves, componer, LUA_BASE, LUA_BUCLE, fnv };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_NUCLEO = API;
})(typeof window !== 'undefined' ? window : globalThis);
