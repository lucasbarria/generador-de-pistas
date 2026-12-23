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
// M7-E0 (16/12/2026): el agua es la familia «agua» del núcleo de superficie (src/superficie_nucleo.js: configuración, pool de gotas,
// diagnóstico, bucle por auto y dibujo comunes). Sin el parámetro sup, la salida es la de M4 (tests/test_m7e0_nucleo_lua.py).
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
  // sup (M7-E0, opcional): con el núcleo activo se agregan sus claves (perfil, persistencia por sector…); sin sup, la sección de M4 tal cual.
  function extSeccion(c, sup) {
    c = { ...DEF, ...c };
    const N = sup ? nucleo() : null, act = !!(N && N.activo(sup)), TI = act ? modulo('SUP_TIERRA', './superficie_tierra.js') : null, NV = act ? modulo('SUP_NIEVE', './superficie_nieve.js') : null;
    const extra = N ? N.extClaves(sup, sup).concat(TI ? TI.extClaves(sup) : [], NV ? NV.extClaves(sup) : []) : []; // M7-G: claves de tierra/ripio (E) y nieve/hielo (F)
    const b = v => (v ? 1 : 0);
    return ['; M4: agua dinámica (salpicaduras, sonido y pista que se transforma con el tránsito). Script de pista de CSP; sin CSP no hace nada.',
      '; [SCRIPT_...] + SCRIPT = archivo.lua: verificado en la PC con CSP 0.2.11 (sonda P0, 15/12/2026).',
      '[SCRIPT_...]', 'SCRIPT = charcos.lua', `diagnostico = ${b(c.diag)}`, `salpicaduras = ${b(c.salp)}`, `sonido = ${b(c.son)}`, `intensidad = ${c.k}`, `volumen = ${c.vol}`,
      `lateral = ${c.lat}`, `dispersion = ${c.disp}`, `altura = ${c.alt}`, `cantidad = ${c.cant}`, `sensVel = ${c.sensV}`, `sensProf = ${c.sensP}`, `audioProf = ${c.audP}`,
      `degradacion = ${b(c.deg)}`, `intensidadDeg = ${c.degK}`, `pasadasPlenas = ${c.pasadas}`, `desplazamiento = ${c.desp}`, `huellas = ${c.huellas}`,
      `persistencia = ${c.persist === 'persistente' ? 1 : 0}`, `restablecer = ${b(c.reset)}`, `red = ${b(c.red)}`, ...extra, ''].join('\r\n');
  }
  // ---- WAV sintéticos (mono, 16 bit) ----
  const SR = 22050, NVAR = 4;
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function wav(f32, sr = SR) { const n = f32.length, b = new ArrayBuffer(44 + 2 * n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + 2 * n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, f32[i])) * 32767), true); return new Uint8Array(b); }
  const normal = (a, pico) => { let m = 0; for (const x of a) m = Math.max(m, Math.abs(x)); if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= pico / m; return a; };
  // banda de ruido: pasa-bajos de un polo (fc) menos un pasa-bajos más lento (pasa-altos)
  function banda(src, fLo, fHi) { const aH = 1 - Math.exp(-2 * Math.PI * fHi / SR), aL = 1 - Math.exp(-2 * Math.PI * fLo / SR), o = new Float32Array(src.length); let y1 = 0, y2 = 0, z1 = 0;
    for (let i = 0; i < src.length; i++) { y1 += aH * (src[i] - y1); y2 += aH * (y1 - y2); z1 += aL * (y2 - z1); o[i] = y2 - z1; } return o; }
  // ---- PHASE41-B (23/12/2026): sonidos del agua, todos sintetizados acá (sin archivos de terceros). Antes: un golpe de ruido + senos y un
  // siseo de 2 s para todo. Ahora cada WAV es una parte del fenómeno y el script las mezcla según lo que pisa cada rueda:
  //   agua_fina      loop 4,1 s  película de agua: granos cortos de 2–12 ms entre 1,5 y 10 kHz (chispeo de gotas, no ruido parejo)
  //   agua_honda     loop 5,3 s  la rueda empuja agua: banda 90–900 Hz que respira sin período + burbujas + salpicado medio
  //   agua_leve_1–4  golpe de entrada a un charco de pocos milímetros (0,4–0,5 s)
  //   agua_hondo_1–4 golpe de entrada a agua de 3 cm o más: masa de agua grave, corona de gotas y burbujas grandes (0,9–1,1 s)
  //   agua_salida_1–2 gotas que caen al salir de agua honda
  // Burbujas: frecuencia de Minnaert (f ≈ 3,26 / radio en m: 1 mm ≈ 3,3 kHz, 8 mm ≈ 400 Hz), seno amortiguado que sube de tono. Las
  // duraciones y mezclas son de diseño (escuchadas en ninguna parte todavía dentro de AC): ver PHASE41/DIAGNOSTICO_CHARCOS_AUDIO.md.
  const SRA = 32000;
  const ruidoB = (R, n) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = R() * 2 - 1; return o; };
  function bandaSR(src, fLo, fHi, sr) { const aH = 1 - Math.exp(-2 * Math.PI * fHi / sr), aL = 1 - Math.exp(-2 * Math.PI * fLo / sr), o = new Float32Array(src.length); let y1 = 0, y2 = 0, y3 = 0, y4 = 0, z1 = 0, z2 = 0; // pasa-bajos de 4 polos (el agua no tiene el agudo parejo del ruido blanco) y pasa-altos de 2
    for (let i = 0; i < src.length; i++) { y1 += aH * (src[i] - y1); y2 += aH * (y1 - y2); y3 += aH * (y2 - y3); y4 += aH * (y3 - y4); z1 += aL * (y4 - z1); z2 += aL * (y4 - z1 - z2); o[i] = y4 - z1 - z2; } return o; }
  const pos = (o, i, v, vuelta) => { if (i < o.length) o[i] += v; else if (vuelta) o[i % o.length] += v; };
  // burbuja: seno amortiguado de radio r (m) que sube de tono al acercarse a la superficie
  function burbuja(o, t0, r, a, R, vuelta) { const f0 = 3.26 / r, dur = Math.min(0.06, 14 / f0 + 0.004), sube = 0.15 + 0.5 * R(), n = Math.round(dur * 3 * SRA), i0 = Math.round(t0 * SRA); let ph = 6.283 * R();
    for (let j = 0; j < n; j++) { const t = j / SRA; ph += 2 * Math.PI * f0 * (1 + sube * t / (3 * dur)) / SRA; pos(o, i0 + j, a * Math.sin(ph) * Math.exp(-t / dur) * Math.min(1, j / 24), vuelta); } }
  // grano: pedacito de ruido filtrado (una gota o un racimo chico que pega en la goma, el barro o el guardabarros)
  function grano(o, src, t0, dur, a, R, vuelta) { const n = Math.max(8, Math.round(dur * SRA)), i0 = Math.round(t0 * SRA), q = Math.floor(R() * (src.length - n - 1)), at = Math.max(4, Math.round(n * 0.12));
    for (let j = 0; j < n; j++) pos(o, i0 + j, a * src[q + j] * (j < at ? j / at : Math.exp(-3.5 * (j - at) / n)), vuelta); }
  const rms = o => { let q = 0; for (const x of o) q += x * x; return Math.sqrt(q / o.length); };
  // nivel parejo entre archivos: valor eficaz pedido y techo suave (sin recorte duro)
  function nivel(o, ef, techo = 0.92) { const k = ef / (rms(o) || 1); for (let i = 0; i < o.length; i++) { const x = o[i] * k; o[i] = techo * Math.tanh(x / techo); } return o; }
  const cola = (o, s) => { const n = Math.round(s * SRA); for (let i = 0; i < n && i < o.length; i++) o[o.length - 1 - i] *= i / n; return o; };
  // modulación lenta sin período audible: valores al azar cada `paso` s unidos en suave y cerrados en la vuelta del loop
  function vaiven(R, n, paso, a) { const m = Math.max(3, Math.round(n / SRA / paso)), v = Array.from({ length: m }, () => 1 - a + 2 * a * R()), o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / n * m, k = Math.floor(x), u = x - k, q = u * u * (3 - 2 * u); o[i] = v[k % m] * (1 - q) + v[(k + 1) % m] * q; } return o; }
  // ruido filtrado que cierra sin clic: la cola (0,3 s) se funde con el principio a potencia constante
  function ruidoLoop(R, n, lo, hi) { const X = Math.round(0.3 * SRA), b = bandaSR(ruidoB(R, n + X), lo, hi, SRA), o = b.slice(0, n); for (let i = 0; i < X; i++) { const u = i / X; o[i] = b[i] * Math.sqrt(u) + b[n + i] * Math.sqrt(1 - u); } return o; }
  function loopFino() { const R = rng(41), n = Math.round(4.1 * SRA), o = new Float32Array(n), alto = bandaSR(ruidoB(R, SRA * 2), 1900, 9500, SRA), medio = bandaSR(ruidoB(R, SRA * 2), 900, 4600, SRA);
    const dens = vaiven(R, n, 0.17, 0.45); for (let k = 0; k < 4.1 * 1150; k++) { const t = 4.1 * R(); if (R() > dens[Math.min(n - 1, Math.round(t * SRA))] * 0.72) continue; const g = R() ** 3; grano(o, R() < 0.68 ? alto : medio, t, 0.002 + 0.010 * R(), 0.25 + 1.5 * g, R, true); }
    const f = ruidoLoop(R, n, 1300, 6500), v = vaiven(R, n, 0.23, 0.35); for (let i = 0; i < n; i++) o[i] += 0.16 * f[i] * v[i];
    return wav(nivel(o, 0.13), SRA); }
  function loopHondo() { const R = rng(97), n = Math.round(5.3 * SRA), g = ruidoLoop(R, n, 70, 420), m = ruidoLoop(R, n, 260, 1300), v1 = vaiven(R, n, 0.21, 0.5), v2 = vaiven(R, n, 0.13, 0.6), o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = 1.5 * g[i] * v1[i] + 0.8 * m[i] * v2[i];
    const E = rms(o), src = bandaSR(ruidoB(R, SRA * 2), 700, 4200, SRA); for (let k = 0; k < 5.3 * 210; k++) grano(o, src, 5.3 * R(), 0.006 + 0.03 * R(), E * (0.8 + 5 * R() ** 3), R, true);
    for (let k = 0; k < 5.3 * 55; k++) burbuja(o, 5.3 * R(), 0.0035 + 0.013 * R() ** 1.6, E * (0.25 + 1.1 * R() ** 2), R, true);
    return wav(nivel(o, 0.17), SRA); }
  function golpeLeve(q) { const R = rng(211 + 17 * q), T = 0.4 + 0.03 * q, n = Math.round(T * SRA), o = new Float32Array(n), alto = bandaSR(ruidoB(R, SRA), 1700 - 150 * q, 9500, SRA), medio = bandaSR(ruidoB(R, SRA), 450 + 60 * q, 2600, SRA), at = 0.004 + 0.003 * R();
    for (let i = 0; i < n; i++) { const t = i / SRA; o[i] = medio[i] * Math.min(1, t / at) * Math.exp(-t / (0.028 + 0.006 * q)) * 1.3 + alto[i] * Math.min(1, t / 0.008) * Math.exp(-t / (0.05 + 0.012 * q)) * 0.8; }
    for (let k = 0; k < 70 + 15 * q; k++) { const t = 0.012 + (T - 0.06) * R() ** 1.9; grano(o, alto, t, 0.002 + 0.007 * R(), (0.35 + 1.1 * R() ** 2) * Math.exp(-t / 0.16), R); }
    for (let k = 0; k < 9 + 2 * q; k++) { const t = 0.02 + 0.22 * R() ** 1.3; burbuja(o, t, 0.0013 + 0.0032 * R(), 0.10 * (0.4 + R()) * Math.exp(-t / 0.15), R); }
    return wav(cola(nivel(o, 0.12), 0.05), SRA); }
  function golpeHondo(q) { const R = rng(431 + 29 * q), T = 0.9 + 0.06 * q, n = Math.round(T * SRA), o = new Float32Array(n), grave = bandaSR(ruidoB(R, n), 45, 210 + 25 * q, SRA), cuerpo = bandaSR(ruidoB(R, n), 170 + 30 * q, 1500 - 90 * q, SRA), corona = bandaSR(ruidoB(R, SRA), 800, 5600, SRA);
    const f0 = 88 - 7 * q, tc = 0.06 + 0.02 * R(); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SRA; ph += 2 * Math.PI * f0 * (1 - 0.3 * Math.min(1, t / 0.12)) / SRA; // masa de agua que se corre: golpe grave que baja
      o[i] = 0.2 * Math.sin(ph) * Math.min(1, t / 0.006) * Math.exp(-t / 0.075) + 7 * grave[i] * Math.min(1, t / 0.01) * Math.exp(-t / 0.13) + 1.9 * cuerpo[i] * Math.min(1, t / 0.012) * (0.75 * Math.exp(-t / 0.11) + 0.25 * Math.exp(-t / 0.33)) + (i < SRA ? 0.8 * corona[i] * Math.min(1, t / tc) * Math.exp(-Math.max(0, t - tc) / 0.15) : 0); }
    for (let k = 0; k < 190 + 20 * q; k++) { const t = 0.03 + (T - 0.1) * R() ** 1.7; grano(o, corona, t, 0.003 + 0.016 * R(), (0.35 + 1.2 * R() ** 2) * Math.exp(-t / 0.3), R); }
    for (let k = 0; k < 26 + 4 * q; k++) { const t = 0.04 + 0.5 * R() ** 1.4; burbuja(o, t, 0.003 + 0.012 * R() ** 1.4, 0.16 * (0.4 + R()) * Math.exp(-t / 0.3), R); }
    return wav(cola(nivel(o, 0.16), 0.12), SRA); }
  function salida(q) { const R = rng(811 + 13 * q), T = 0.85, n = Math.round(T * SRA), o = new Float32Array(n), alto = bandaSR(ruidoB(R, SRA), 1500, 8000, SRA);
    for (let k = 0; k < 120; k++) { const t = (T - 0.05) * R() ** 1.5; grano(o, alto, t, 0.003 + 0.009 * R(), (0.3 + 1.2 * R() ** 2) * Math.exp(-t / 0.28), R); }
    for (let k = 0; k < 16; k++) { const t = 0.03 + 0.6 * R(); burbuja(o, t, 0.0015 + 0.005 * R(), 0.14 * (0.3 + R()) * Math.exp(-t / 0.35), R); }
    return wav(cola(nivel(o, 0.07), 0.1), SRA); }
  // archivos de sonido del agua: [nombre, bytes]
  function sonidos() { const L = [['agua_fina.wav', loopFino()], ['agua_honda.wav', loopHondo()]];
    for (let q = 1; q <= NVAR; q++) L.push([`agua_leve_${q}.wav`, golpeLeve(q)]); for (let q = 1; q <= NVAR; q++) L.push([`agua_hondo_${q}.wav`, golpeHondo(q)]); for (const q of [1, 2]) L.push([`agua_salida_${q}.wav`, salida(q)]); return L; }
  // ---- familia «agua» del núcleo de superficie (M7-E0): el script de M4 sin las partes comunes, que ahora están en
  // src/superficie_nucleo.js (configuración, pool de gotas, diagnóstico, bucle por auto y dibujo). String.raw: barras invertidas tal cual ----
  const LUA_AGUA = String.raw`
-- ===== M4: agua dinámica · familia «agua» del núcleo de superficie (M7-E0: misma salida que M4) =====
-- Capas separadas (misión §16): 1 estado físico (celdas) · 2/3 visual del agua y del barro (parches) · 4 huellas (eventos por
-- rueda, dedup) · 5 partículas (pool fijo) · 6 audio (por auto) · 7 compartido (cola de eventos para red y para guardar).
-- Todo lo de CSP va dentro de pcall: si una API falta, esa parte se apaga y el resto sigue.
-- La detección sigue siendo por descriptores de charco y celdas de mundo de 0,25 m (protegidas por HASH de la tabla de charcos):
-- cambiarlas a la clave estable del núcleo cambiaría el estado guardado y el comportamiento (decisión para M7-G).
local N = math.floor(#DATOS / 6)
-- ---------- datos: grilla de 4 m para buscar charcos ----------
local GR = FONDO_REAL and 1 or 4 -- FONDO_REAL: puntos cada 20–40 cm (radio ≤ 0,3 m), con 4 m se recorrían miles por rueda
local grilla = {}
local function clave(cx, cz) return (cx + 524288) * 1048576 + (cz + 524288) end
for i = 0, N - 1 do
  local x, z = DATOS[i * 6 + 2], DATOS[i * 6 + 4]
  local q = clave(floor(x / GR), floor(z / GR))
  local l = grilla[q] if not l then l = {} grilla[q] = l end
  l[#l + 1] = i
end
local MEDIA_CUBIERTA = FONDO_REAL and 0 or 0.08 -- FONDO_REAL: los puntos salen del agua que se ve y AC toca con el centro de la rueda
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

local rocio = nil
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

-- ---------- 6) audio (PHASE41-B): lo que suena sale de lo que pisa cada rueda ----------
-- Por rueda: hondura real en el punto de contacto, velocidad y carga → energía «fina» (película: chispeo agudo) y «honda» (empuja agua:
-- cuerpo grave). Por auto: esas energías se suman en potencia (4 ruedas no son 4 volúmenes) y manejan DOS loops; al entrar cada eje, UN
-- golpe leve u hondo. Máx. 3 autos con loops y 5 golpes vivos. Suelo sólo húmedo (película de RainFX, sin charco): no suena nada de esto.
-- Coeficientes de diseño, no medidos; PENDIENTE de calibrar contra el audio del auto dentro de AC.
local rsA = 71993 -- azar propio del sonido: no corre la secuencia de las gotas
local function rndA() rsA = (rsA * 48271) % 2147483647 return rsA / 2147483647 end
local carpeta = nil
pcall(function() carpeta = ac.getFolder(ac.FolderID.ScriptOrigin) end)
local function archivo(n) return (carpeta or '.') .. '/sfx/' .. n end
local LOOPS, golpes = {}, {}
local SON = { maxG = 5, n = 0, omitidos = 0, salidas = 0, ultimos = {}, var = {} }
local H_SUENA, H_HONDO, SECO_MIN, PAUSA = 0.002, 0.03, 0.1, 0.1 -- m · m · s seca para contar otra entrada · s entre golpes del mismo auto
local function abrirLoop(nombre, interior)
  local ev = ac.AudioEvent.fromFile({ filename = archivo(nombre), use3D = true, loop = true, minDistance = 2.5, maxDistance = 70 }, false)
  ev.volume = 0 ev.cameraInteriorMultiplier = interior
  return { ev = ev, vol = 0 }
end
if CFG.son ~= 0 then
  for j = 1, 3 do
    local ok, e = pcall(function()
      LOOPS[j] = { auto = -1, vol = 0, fina = abrirLoop('agua_fina.wav', 0.45), honda = abrirLoop('agua_honda.wav', 0.75), m = 1, m0 = 1, m1 = 1, mt = 0, md = 0.2 }
    end)
    if not ok then aviso('sin sonido: ' .. tostring(e)) LOOPS = {} break end
  end
end
local function subeVel(v, v0, v1, e) return clamp((v - v0) / (v1 - v0), 0, 1) ^ e end
-- una variante al azar, nunca la misma dos veces seguidas
local function variante(cat, n)
  local u = SON.var[cat]
  local k = u and 1 + floor(rndA() * (n - 1)) or 1 + floor(rndA() * n)
  if u and k >= u then k = k + 1 end
  SON.var[cat] = min(n, k)
  return SON.var[cat]
end
local function disparar(cat, n, vol, tono, ci, w, x, y, z, info)
  if CFG.son == 0 or vol <= 0.01 then return false end
  if #golpes >= SON.maxG then SON.omitidos = SON.omitidos + 1 return false end
  local var = variante(cat, n)
  local ok = pcall(function()
    local g = ac.AudioEvent.fromFile({ filename = archivo('agua_' .. cat .. '_' .. var .. '.wav'), use3D = true, loop = false, minDistance = 2.5, maxDistance = 70 }, false)
    g.volume = clamp(vol * CFG.vol, 0, 2)
    g.pitch = tono
    g.cameraInteriorMultiplier = cat == 'leve' and 0.5 or 0.75
    g:setPosition(vec3(x, y, z))
    g:start()
    golpes[#golpes + 1] = { g = g, t = T, ci = ci, w = w }
  end)
  if ok then
    SON.n = SON.n + 1
    local e = { n = SON.n, t = T, cat = cat, var = var, vol = vol, tono = tono, auto = ci, rueda = w, h = info and info.h or 0, v = info and info.v or 0 }
    table.insert(SON.ultimos, 1, e) SON.ultimos[9] = nil
  end
  return ok
end
-- una rueda, un cuadro. h: hondura real bajo la rueda si es un charco de la pista (0 = seco o sólo húmedo)
local function sonRueda(Au, R, w, h, v, carga, trasera, x, y, z)
  R.uy = y
  local c = sqrt(clamp(carga, 0.3, 1.6)) * (trasera and 0.7 or 1) -- la trasera pasa por agua que la delantera ya corrió
  if h >= H_SUENA then
    if not R.sMoj then
      R.sMoj = true
      if (R.sSeco or 9) >= SECO_MIN then R.sPend = { t = T, h = h, d = 0 } end
    end
    R.sSeco = 0
    local f = min(1, h / 0.008) ^ 0.7 * subeVel(v, 1.5, 26, 1.1) * c
    local g = clamp((h - 0.015) / 0.07, 0, 1) ^ 0.8 * CFG.audP * subeVel(v, 1, 20, 0.9) * c
    Au.sF, Au.sH = Au.sF + f * f, Au.sH + g * g
  else
    R.sMoj = false
    R.sSeco = min(9, (R.sSeco or 9) + DT)
  end
  -- el golpe espera hasta 50 ms o 45 cm: en la orilla la hondura es casi cero y recién ahí se sabe si el charco es hondo
  local P = R.sPend
  if P then
    P.h, P.d = max(P.h, h), P.d + v * DT
    if h < P.h * 0.92 or T - P.t >= 0.05 or P.d >= 0.45 then
      R.sPend = nil
      local k = clamp(P.h / 0.06, 0, 1.4) ^ 0.6 * clamp((v - 2) / 20, 0, 1.3) ^ 1.2 * c
      Au.gE = Au.gE + k * k
      if P.h > Au.gH then Au.gH, Au.gW, Au.gx, Au.gy, Au.gz = P.h, w, x, y, z end
    end
  end
end
local function sonAuto(ci, Au, v, dcam)
  Au.fat = (Au.fat or 0) * exp(-DT / 0.6) -- golpes muy seguidos (fila de charquitos): cada uno más bajo, no una ametralladora
  if Au.gE > 0 then
    local k = sqrt(Au.gE)
    if k > 0.035 and dcam < 80 and T - Au.ultimoGolpe >= PAUSA then
      local hondo = Au.gH >= H_HONDO
      local tono = (hondo and 1.05 - 0.17 * clamp(Au.gH / 0.12, 0, 1) or 1.06 - 0.1 * clamp(Au.gH / H_HONDO, 0, 1)) * (0.91 + 0.18 * rndA()) * (0.96 + 0.08 * clamp(v / 30, 0, 1))
      if disparar(hondo and 'hondo' or 'leve', 4, min(1.3, k) * (0.88 + 0.24 * rndA()) / (1 + Au.fat), tono, ci, Au.gW, Au.gx, Au.gy, Au.gz, { h = Au.gH, v = v }) then
        Au.ultimoGolpe, Au.fat = T, Au.fat + 0.5
      end
    end
  end
  -- salida de agua honda: gotas que caen (una vez por paso)
  if Au.sH > 0.01 then Au.tH, Au.tFuera = (Au.tH or 0) + DT, 0
  elseif Au.sF <= 0 then
    Au.tFuera = (Au.tFuera or 0) + DT
    if (Au.tH or 0) > 0.15 and Au.tFuera > 0.05 then
      if v > 2 and dcam < 40 and disparar('salida', 2, (0.25 + 0.35 * min(1, Au.tH)) * clamp(v / 12, 0.3, 1), 0.94 + 0.12 * rndA(), ci, nil, Au.px, Au.py, Au.pz, { h = 0, v = v }) then SON.salidas = SON.salidas + 1 end
      Au.tH = 0
    end
  end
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

-- PHASE41-B: hondura REAL bajo la rueda = nivel del agua − altura del punto de contacto. Sólo donde la rueda pisa el fondo: cunetas y pozos
-- (lámina visual, tipos 3 y 4) y, en proyectos nuevos (FONDO_REAL), también huellas y charcos a mano. nil = usar la hondura declarada
-- (surco del barro: su piel visible está más abajo que la malla física; huellas de proyectos viejos: la rueda apoya en la lámina).
local function honduraReal(tipo, niv, y, h)
  if not niv or tipo == 1 then return nil end
  local r = niv - y
  -- proyectos viejos: huellas y charcos a mano son láminas físicas al nivel del agua (SIN_HEIGHT baja el contacto hasta 1,6 cm en POOL) → la hondura
  -- declarada; si el piso está más arriba, el agua quedó enterrada: seco
  if not FONDO_REAL and (tipo == 2 or tipo == 4 and r < 0.018) then return r < -0.006 and 0 or nil end
  return clamp(r, 0, h + 0.03)
end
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
  Au.sF, Au.sH, Au.gE, Au.gH, Au.px, Au.py, Au.pz = 0, 0, 0, 0, px0, py0, pz0
  local mojadas, I, ax, ay, az, matDom, hDom = 0, 0, 0, 0, 0, 1, 0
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
    local id, mat, barro, charco = nil, 1, 0, false
    -- en el aire: AC tira el rayo hasta 1 m por debajo del centro de la rueda, así que hay punto de contacto aunque no toque (salto)
    local radioR, cargaK = tonumber(wh.tyreRadius) or 0.3, tonumber(wh.loadK) or 1
    local enAire = wp.y - y > radioR + 0.06 or cargaK <= 0.01
    if enAire then h, idx = 0, -1
    elseif idx >= 0 then
      charco = true
      mat = material(tipo, h)
      local real = honduraReal(tipo, niv, y, h)
      if estado or NC > 0 then id = celda(x, z, estado) end
      if id then barro = B[id] end
      if real then h = real > 0 and (id and real * A[id] + L[id] or real) or 0 elseif id then h = hEf(id) end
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
      if h > hDom then hDom, matDom = h, mat end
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
    sonRueda(Au, R, w, charco and moj and h or 0, v, cargaK, trasera, x, y, z)
    R.ux, R.uz = x, z
  end
  Au.mojadas, Au.I, Au.mat, Au.dcam, Au.v = mojadas, I, matDom, dcam, v
  if pasadaDemo then
    DEMO.prox = T + DEMO.seg
    if mojadas > 0 and estado then DEMO.pasadas, DEMO.ultima = DEMO.pasadas + 1, T end
  end
  if mojadas > 0 then Au.tCont = Au.tCont + (DT or 0) Au.mx, Au.my, Au.mz = ax / mojadas, ay / mojadas, az / mojadas else Au.tCont = 0 end
  Au.vx, Au.vy, Au.vz = V.x, V.y, V.z
  sonAuto(ci, Au, v, dcam)
  return presupuesto
end

local function audio(dt)
  for j = #golpes, 1, -1 do
    local G1 = golpes[j]
    if T - G1.t > 1.7 then pcall(function() G1.g:stop() end) pcall(function() G1.g:dispose() end) table.remove(golpes, j)
    elseif T - G1.t < 0.6 and G1.ci then -- el golpe viaja con la rueda que lo hizo (pega en el guardabarros): antes quedaba atrás del auto
      local R, Au = G1.w and RUEDAS[G1.ci * 4 + G1.w], AUTOS[G1.ci]
      local x, y, z
      if R and R.ux then x, y, z = R.ux, R.uy, R.uz elseif Au then x, y, z = Au.px, Au.py, Au.pz end
      if x and Au then pcall(function() G1.g:setPosition(vec3(x, y, z), nil, nil, vec3(Au.vx, Au.vy, Au.vz)) end) end
    end
  end
  if #LOOPS == 0 then return end
  -- los 3 autos en agua más cercanos a la cámara tienen loops; el resto, nada (sin superposición excesiva)
  local cand = {}
  for ci, Au in pairs(AUTOS) do if (Au.sF or 0) + (Au.sH or 0) > 0 and (Au.dcam or 999) < 80 then cand[#cand + 1] = ci end end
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
    local of, oh = 0, 0
    if Au and top[Lp.auto] then
      local ef, eh = sqrt(Au.sF), sqrt(Au.sH)
      of = 0.8 * (1 - exp(-1.25 * ef)) * (1 - 0.35 * min(1, eh)) -- con agua honda el chispeo queda tapado
      oh = 1 - exp(-1.5 * eh)
      local q = sqrt(of * of + oh * oh)
      local dura = 1 - 0.18 * clamp((Au.tCont - 0.8) / 1.5, 0, 1) -- paso largo: baja un poco después del primer empuje
      -- vaivén al azar (cada 0,1–0,35 s, ±18 %): un charco largo no suena parejo
      Lp.mt = Lp.mt + dt
      if Lp.mt >= Lp.md then Lp.mt, Lp.md, Lp.m0, Lp.m1 = 0, 0.1 + 0.25 * rndA(), Lp.m1, 0.82 + 0.36 * rndA() end
      Lp.m = Lp.m0 + (Lp.m1 - Lp.m0) * clamp(Lp.mt / Lp.md, 0, 1)
      local k = CFG.vol * dura * Lp.m / max(1, q)
      of, oh = of * k, oh * k
    end
    local vmax = 0
    for j = 1, 2 do
      local S1, obj = j == 1 and Lp.fina or Lp.honda, j == 1 and of or oh
      local tau = j == 1 and (obj > S1.vol and 0.035 or 0.06) or (obj > S1.vol and 0.07 or 0.13) -- lo hondo tarda más en armarse y en apagarse
      S1.vol = S1.vol + (obj - S1.vol) * min(1, dt / tau)
      if obj <= 0 and S1.vol < 0.012 then S1.vol = 0 end
      vmax = max(vmax, S1.vol)
      local ev = S1.ev
      pcall(function()
        ev.volume = S1.vol
        if Au then
          local u = clamp(Au.v / 30, 0, 1)
          ev.pitch = (j == 1 and 0.9 + 0.24 * u or 0.84 + 0.26 * u) * MAT[Au.mat].tono * (0.94 + 0.06 * Lp.m)
          local x, y, z = Au.px, Au.py, Au.pz
          if Au.mojadas > 0 then x, y, z = Au.mx, Au.my, Au.mz end
          ev:setPosition(vec3(x, y, z), nil, nil, vec3(Au.vx, Au.vy, Au.vz))
        end
        local suena = ev:isPlaying()
        if S1.vol > 0.008 and not suena then
          ev:start()
          pcall(function() ev:seek(rndA() * 3.8) end) -- cada paso arranca en otro punto del loop
        elseif S1.vol <= 0.008 and suena then ev:stop() end
      end)
    end
    Lp.vol = vmax
    if vmax <= 0 and of + oh <= 0 then Lp.auto = -1 end
  end
end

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
local tCharcos = -9
local function diagAgua(D, carsCount)
  D.puntos, D.celdas, D.parches = N, NC, NP
  local C = {}
  for ci = 0, min(3, (carsCount or 1) - 1) do
    local r = {}
    for w = 0, 3 do local R = RUEDAS[ci * 4 + w] r[w + 1] = R and math.floor((R.h or 0) * 10000) / 10000 or 0 end
    local Au = AUTOS[ci]
    C[#C + 1] = { auto = ci, h = r, mojadas = Au and Au.mojadas or 0, I = Au and Au.I or 0 }
    for _, Lp in ipairs(LOOPS) do if Lp.auto == ci then C[#C].fina, C[#C].honda = Lp.fina.vol, Lp.honda.vol end end -- volumen de sus dos loops
  end
  D.contactos = C
  if DEMO then
    local pr = {}
    for w = 0, 3 do local R = RUEDAS[w] pr[w + 1] = R and R.pasadasDemo or 0 end
    D.demo = { activo = true, kmh = DEMO.kmh, seg = DEMO.seg, pasadas = DEMO.pasadas, porRueda = pr, ultima = DEMO.ultima }
  end
  if not D.charcos or T - tCharcos >= 0.45 then D.charcos, D.charcosTocados = aguaPorCharco() tCharcos = T end -- recorre todas las celdas: 2 por segundo aunque diagHz sea mayor
  D.persistencia, D.red = PER, { activa = RED.activa, enviados = RED.enviados, recibidos = RED.recibidos, aplicados = RED.aplicados, cola = #RED.cola, error = RED.error }
  local sonando = 0 for _, Lp in ipairs(LOOPS) do if Lp.vol > 0.01 then sonando = sonando + 1 end end
  local f0, h0 = 0, 0 for _, Lp in ipairs(LOOPS) do if Lp.auto == 0 then f0, h0 = Lp.fina.vol, Lp.honda.vol end end
  D.audio = { loops = sonando, golpes = #golpes, fina = f0, honda = h0, total = SON.n, salidas = SON.salidas, omitidos = SON.omitidos, ultimos = SON.ultimos } -- fina/honda: volumen de los loops del auto 0
end

-- ---------- 2/3) capa de agua desplazada / barro expuesto (dibujo) ----------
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
local capaV, capaP = nil, nil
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
CFG.capaOri = clamp(floor(cfgv('capaOrientacion', 0)), 0, 7)
local ESQ_X, ESQ_Z, PK, ESQ = { 0, 0, 1, 1 }, { 0, 1, 1, 0 }, { 'p1', 'p2', 'p3', 'p4' }, {}
for j = 1, 4 do local k = (j - 1 + CFG.capaOri) % 4 if CFG.capaOri >= 4 then k = (4 - j + CFG.capaOri) % 4 end ESQ[j] = k + 1 end
local MAXCAPAS = 96
local function dibujarCapa(camx, camy, camz)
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
end

-- ---------- registro de la familia «agua» en el núcleo (mismo orden de trabajo por cuadro que M4) ----------
local ultGuardado = 0
registrarFamilia({ id = 'agua', auto = procesarAuto, diag = diagAgua, dibujar = dibujarCapa,
  dibujoActivo = function() return CFG.salp ~= 0 or CFG.deg ~= 0 end,
  antes = function(dt) rocioFichas = min(ROCIO_TOPE, rocioFichas + ROCIO_TOPE * dt) end, -- tope de bruma: ROCIO_TOPE por segundo, sin acumular más de 1 s
  tras = function(dt, online)
    audio(dt)
    redEnviar(T, online)
    if CFG.persist ~= 0 and cambios > 0 and T - ultGuardado > 30 then ultGuardado = T guardar('cada 30 s') end
  end,
  crearDibujo = function()
    capaV = { gOrigen = vec2(0, 0), gBarro = rgb(0.62, 0.55, 0.48), gFuerza = 1 }
    for _, k in ipairs({ 'A', 'B', 'L', 'M' }) do for r = 0, 3 do capaV['g' .. k .. r] = vec4(0, 0, 0, 0) end end
    capaP = { p1 = vec3(0, 0, 0), p2 = vec3(0, 0, 0), p3 = vec3(0, 0, 0), p4 = vec3(0, 0, 0), async = true, cacheKey = 46202, shader = SH_CAPA, values = capaV }
  end,
  sinDibujo = function() capaP = nil end,
  carga = function()
    if CFG.gotasPropias == 0 then activarChispas('gotasPropias = 0') end
    cargar()
    local function sesionNueva()
      if CFG.persist == 0 then reiniciarEstado() log('sesión nueva: estado de la etapa reiniciado') end
    end
    SUP.alSesion(function(_, reinicio) if reinicio then sesionNueva() end end)
    SUP.alSalir(function() guardar('al salir') end)
    log('cargado: ' .. N .. ' puntos de charco · hash ' .. HASH .. ' · salpicaduras ' .. CFG.salp .. ' · sonido ' .. CFG.son .. ' · degradación ' .. CFG.deg
      .. (DEMO and (' · MODO DEMO auto 0 a ' .. DEMO.kmh .. ' km/h, pasada cada ' .. DEMO.seg .. ' s') or '')
      .. ' · persistencia ' .. PER.modo .. ' · red ' .. tostring(RED.activa) .. ' · pool ' .. MAXG .. ' · carpeta ' .. tostring(carpeta) .. ' · memoria compartida ' .. tostring(mmf ~= nil))
  end })

-- para los tests (LuaJIT con ac.* simulado): acceso de solo lectura al estado
M4 = { celda = function(x, z) return celda(x, z, false) end, agua = function(id) return A[id] end, barro = function(id) return B[id] end,
  lateral = function(id) return L[id] end, pasadas = function(id) return NPAS[id] end, demo = function() return DEMO end, transito = function(id) return TR[id] end, hEf = hEf, nc = function() return NC end, np = function() return NP end,
  vivas = function() return vivas end, maxg = MAXG, estad = ESTAD, guardar = guardar, serializar = serializar, per = PER, red = RED,
  gotas = function() return GX, GY, GZ, GVX, GVY, GVZ, GVIDA, GCLS, GR_, GG_, GB_, GA_, GE_ end, rocioTope = ROCIO_TOPE, rocioV = ROCIO_V, publicar = publicar, loops = LOOPS, golpes = golpes, son = SON, honduraReal = honduraReal,
  curvas = { vel = curvaVel, prof = curvaProf, lat = velLateral, atras = velAtras, arriba = velArriba, cantidad = cantidad },
  aplicarEventos = aplicarEventos, dibujo = DIBUJO, modoGotas = function() return MODO_GOTAS end, cfg = CFG }
`;
  // núcleo (src/superficie_nucleo.js): en node con require; en el navegador, G.SUP_NUCLEO (build.py lo concatena antes que este archivo)
  const nucleo = () => (typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require('./superficie_nucleo.js') : G.SUP_NUCLEO;
  // sup (opcional, M7-E0): { eje, familias, secciones, superficies, perfil, persist, reset, caducidadHoras } (ver superficie_nucleo.js).
  // Sin sup el script es el de M4 sobre el núcleo inactivo: mismas tablas, mismos parámetros y mismo comportamiento.
  function script(charcos, c, sup) {
    const r = resumen(charcos), conAgua = !(c && c.on === false);
    const cab = [`-- charcos.lua: generado por el Generador de Pistas (M4, ${r.total} puntos de charco: ${r.barro} en surcos del barro, ${r.huella} en huellas, ${r.cuneta} en cunetas, ${r.pozo} en pozos).`,
      '-- Script de pista de Custom Shaders Patch: salpicaduras, sonido y agua/barro que cambian con el tránsito. Solo visual y sonoro: no toca la física.',
      '-- Coordenadas de AC (X, Y arriba, Z). Cada charco: tipo (1 barro, 2 huella, 3 cuneta, 4 pozo), X, Y del agua, Z, radio, hondura (m).',
      datosLua(charcos) + `local HASH = '${hash(charcos)}'\nlocal FONDO_REAL = ${!!(c && c.fondoReal)} -- PHASE41-B: ninguna lámina de agua es física (la rueda pisa el fondo)\n`].join('\n');
    return nucleo().componer(cab, conAgua ? LUA_AGUA : '', sup);
  }
  // módulos de familias (en el navegador G.SUP_*, los define build.py; en node, require)
  function modulo(g, ruta) { return G[g] || ((typeof module !== 'undefined' && module.exports && typeof require === 'function') ? require(ruta) : null); }
  // archivos a sumar al ZIP (rutas dentro de la pista); vacío si el efecto está apagado o no hay charcos (y el núcleo no está activo)
  function archivos(charcos, c, sup) {
    const agua = !!(c && c.on && charcos && charcos.length && (c.salp || c.son || c.deg)), N = nucleo(), nuc = !!(N && N.activo(sup));
    if (!agua && !nuc) return [];
    const L = [{ ruta: 'extension/charcos.lua', datos: agua ? script(charcos, c, sup) : script([], { ...(c || {}), on: false }, sup) }];
    if (agua && c.son) for (const [n, datos] of sonidos()) L.push({ ruta: 'extension/sfx/' + n, datos });
    // M7-F: crujido de nieve (src/superficie_nieve.js) si la familia nieve está activa; M7-G: loops de tierra y ripio (src/superficie_tierra.js)
    const NV = nuc && modulo('SUP_NIEVE', './superficie_nieve.js'), TI = nuc && modulo('SUP_TIERRA', './superficie_tierra.js');
    if (NV) L.push(...NV.archivos(sup));
    if (TI) L.push(...TI.archivos(sup));
    return L;
  }
  const API = { DEF, CTL, cfg, recomendados, datosLua, hash, charcosAMano, resumen, extSeccion, script, archivos, sonidos, wav, SR, SRA, LUA_AGUA,
    // texto Lua completo sin la cabecera de datos (núcleo + agua + bucle), como el antiguo LUA de M4
    get LUA() { const N = nucleo(); return N.LUA_BASE + LUA_AGUA + N.LUA_BUCLE; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.EFX_AGUA = API;
})(typeof window !== 'undefined' ? window : globalThis);
