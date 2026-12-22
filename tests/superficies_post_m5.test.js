// Post-M5 superficies (16/12/2026): hielo/nieve +10 % relativo, color de la tierra (CLAY) sin el rojo de la laterita, franjas de costado
// con el −15 % de la tierra seca y variantes A/B del barro (tools/superficies_variante.py). Tests de comportamiento: ejecutan el código
// real de src/app.js (SURF + json + surfDef + surfacesIni, y tierraRecolorTdF/tierraMediaCroma) y el script de Python.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const H = require('./helpers/m3_superficies.js');

const JSONF = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'config', 'parametros_fisicos.json'), 'utf8')).superficies;
const parse = ini => Object.fromEntries(ini.split('[SURFACE_').slice(1).map(sec => { const o = {}; for (const m of sec.matchAll(/^([A-Z_]+)=(.*)$/gm)) o[m[1]] = m[2]; return [o.KEY, o]; }));

// ---------- Fase C: hielo y nieve +10 % relativo ----------
test('hielo y nieve: agarre nuevo = anterior × 1,10 (relativo, no +0,10), exportado en surfaces.ini', () => {
  const S = H.superficies(), P = parse(S.surfacesIni(['ICE', 'SNOW', 'POWDER']));
  for (const k of ['ICE', 'SNOW']) { const antes = JSONF[k].antes_16_12_2026_superficies.friction;
    assert.ok(Math.abs(JSONF[k].friction - antes * 1.1) < 1e-9, k + ' json'); assert.equal(P[k].FRICTION, (antes * 1.1).toFixed(3), k + ' ini'); }
  assert.equal(P.POWDER.FRICTION, '0.440', 'nieve profunda (solo SURF): 0,40 × 1,10');
  assert.equal(P.ICE._EXT_SURFACE_TYPE, 'ICE'); assert.equal(P.SNOW._EXT_SURFACE_TYPE, 'SNOW');
});
test('hielo y nieve siguen distintos y en el mismo orden: hielo < nieve profunda < nieve; mismas proporciones que antes', () => {
  const S = H.superficies(), m = k => S.SURF[k].mu;
  assert.ok(m('ICE') < m('POWDER') && m('POWDER') < m('SNOW'));
  assert.ok(Math.abs(m('ICE') / m('SNOW') - 0.28 / 0.5) < 1e-9, 'relación hielo/nieve sin cambio');
  assert.ok(m('ICE') < S.fisCfg().MUDDEEP.mu, 'el hielo sigue siendo lo más resbaladizo del camino');
  assert.ok(m('SNOW') < m('LOOSE'), 'la nieve sigue por debajo del ripio suelto');
  // el control del hielo (0,18–0,40) contiene al nuevo recomendado y lo devuelve vacío
  assert.equal(S.fisRecomendados().fis_hielo_agarre, 0.308);
  assert.ok(S.FIS_CTL.fis_hielo_agarre.min < 0.308 && S.FIS_CTL.fis_hielo_agarre.max > 0.308);
});
test('con lluvia el hielo y la nieve bajan con el mismo factor de antes (0,90)', () => {
  const P = parse(H.superficies({ hum: 1 }).surfacesIni(['ICE', 'SNOW']));
  assert.equal(P.ICE.FRICTION, (0.308 * 0.9).toFixed(3)); assert.equal(P.SNOW.FRICTION, (0.55 * 0.9).toFixed(3));
});

// ---------- −15 % de la tierra seca en las franjas de costado (DITCH*/VERGE*) ----------
test('franjas de costado: cuneta y banquina secas con DAMPING extra ×0,85; la cuneta húmeda (SOFT) no cambia; el agarre no cambia', () => {
  const S = H.superficies(), P = parse(S.surfacesIni(['GRAVEL', 'DITCHGRAVEL', 'SOFTGRAVEL', 'VERGEGRAVEL', 'CLAY', 'DITCHCLAY']));
  const AK = S.acKeyMap(['GRAVEL', 'DITCHGRAVEL', 'SOFTGRAVEL', 'VERGEGRAVEL', 'CLAY', 'DITCHCLAY']), g = k => P[AK[k] || k];
  assert.equal(g('DITCHGRAVEL').DAMPING, '0.034'); assert.equal(g('SOFTGRAVEL').DAMPING, '0.02'); assert.equal(g('VERGEGRAVEL').DAMPING, '0.004');
  assert.equal(g('DITCHCLAY').DAMPING, String(+(JSONF.CLAY.damping + 0.034).toFixed(3)));
  assert.deepEqual([g('DITCHGRAVEL').FRICTION, g('SOFTGRAVEL').FRICTION, g('VERGEGRAVEL').FRICTION], [(0.9 * 0.85).toFixed(3), (0.9 * 0.96).toFixed(3), (0.9 * 0.97).toFixed(3)]);
});

// ---------- Fase F: color de la tierra (CLAY) ----------
const appSrc = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8').split('\n');
const ini0 = appSrc.findIndex(l => l.startsWith('const TIERRA_TDF_CROMA')), fin0 = appSrc.findIndex((l, i) => i > ini0 && l.startsWith('function tierraMix()'));
const T = new Function(appSrc.slice(ini0, fin0).join('\n') + '\nreturn { tierraRecolorTdF, tierraMediaCroma, TIERRA_TDF_CROMA };')();
const hue = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b); if (M === m) return 0; let h = M === r ? (g - b) / (M - m) : M === g ? 2 + (b - r) / (M - m) : 4 + (r - g) / (M - m); return (h * 60 + 360) % 360; };
const sat = ([r, g, b]) => { const M = Math.max(r, g, b); return M ? (M - Math.min(r, g, b)) / M : 0; };
const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
// foto sintética con el color medido de tierra.jpg (laterita, [94,54,47]) y grano/variación determinísticos
function laterita(n) { const d = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const k = Math.sin(i * 12.9898) * 43758.5453, f = k - Math.floor(k), v = 0.7 + 0.6 * f, t = Math.sin(i * 0.37) * 6;
  d[i * 4] = 94 * v + t; d[i * 4 + 1] = 54 * v - t * 0.5; d[i * 4 + 2] = 47 * v; d[i * 4 + 3] = 255; } return d; }
test('tierra: el rojo de la laterita pasa a marrón de Tierra del Fuego (tono 20–40°, saturación ≤ 0,35) con la misma luminancia', () => {
  const d = laterita(4000), M = T.tierraMediaCroma(d); let a = [0, 0, 0], b = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { const p = [d[i], d[i + 1], d[i + 2]], q = T.tierraRecolorTdF(p[0], p[1], p[2], p[0], p[1], p[2], M);
    assert.ok(Math.abs(lum(q) - lum(p)) < 1e-6 * Math.max(1, lum(p)) + 1e-9, 'luminancia (grano, normal) sin cambio');
    for (let c = 0; c < 3; c++) { a[c] += p[c]; b[c] += q[c]; } }
  assert.ok(hue(a) < 15 && sat(a) > 0.45, `antes rojo: tono ${hue(a).toFixed(0)}°`);
  assert.ok(hue(b) > 20 && hue(b) < 40 && sat(b) <= 0.35, `después: tono ${hue(b).toFixed(0)}°, saturación ${sat(b).toFixed(2)}`);
  assert.ok(b[1] / b[0] > 0.8 && b[1] / b[0] < 0.88, 'G/R entre el barro aprobado (0,79) y det_dirt (0,91, oliva)');
});
test('tierra: conserva variación de color entre píxeles (no es un relleno plano) y es determinística', () => {
  const d = laterita(2000), M = T.tierraMediaCroma(d), ratios = [];
  for (let i = 0; i < d.length; i += 4) { const q = T.tierraRecolorTdF(d[i], d[i + 1], d[i + 2], d[i], d[i + 1], d[i + 2], M); ratios.push(q[0] / Math.max(1e-9, lum(q))); }
  const mu = ratios.reduce((x, y) => x + y, 0) / ratios.length, sd = Math.sqrt(ratios.reduce((x, y) => x + (y - mu) ** 2, 0) / ratios.length);
  assert.ok(sd > 0.002, 'hay variación de croma'); assert.deepEqual(T.tierraRecolorTdF(90, 60, 50, 90, 60, 50, M), T.tierraRecolorTdF(90, 60, 50, 90, 60, 50, M));
});
test('tierra: el barro (barroMixData) no usa la recoloración y CLAY sigue siendo el único material que la llama', () => {
  const src = appSrc.join('\n'), usos = [...src.matchAll(/tierraRecolorTdF\(/g)].length;
  assert.equal(usos, 2, 'definición + una llamada (dentro de tierraMix)');
  const tm = src.slice(src.indexOf('function tierraMix()'), src.indexOf('function barroMixData('));
  assert.ok(tm.includes('tierraRecolorTdF('), 'la llamada está en tierraMix');
});

// ---------- Fase B: variantes A/B del barro (mismo agarre, menos resistencia) ----------
const PY = path.join(H.ROOT, 'tools', 'superficies_variante.py');
const KB = ['GRAVEL', 'MUD', 'MUDDEEP', 'DITCHMUD', 'SOFTMUD', 'VERGEMUD', 'ICE', 'SNOW'];
function iniTmp() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'supvar-')), f = path.join(dir, 'surfaces.ini'); fs.writeFileSync(f, H.superficies().surfacesIni(KB)); return { dir, f }; }
for (const [v, mud, deep] of [['barro_B', 0.021, 0.0315], ['barro_C', 0.015, 0.0225]]) test(`variante ${v}: DAMPING del barro ${mud}/${deep}, FRICTION igual, el resto del archivo igual, y se restaura`, () => {
  const { dir, f } = iniTmp(); try {
    const antes = fs.readFileSync(f, 'utf8'), A = parse(antes);
    execFileSync('python3', ['-I', PY, f, v]); const despues = fs.readFileSync(f, 'utf8'), B = parse(despues);
    assert.equal(B.MUD.DAMPING, String(mud)); assert.equal(B.MU_DD_EE_P.DAMPING, String(deep));
    assert.equal(B.DI_TC_HM_UD.DAMPING, String(+(mud + 0.034).toFixed(3)));
    for (const k of Object.keys(A)) { assert.equal(B[k].FRICTION, A[k].FRICTION, k + ' agarre'); if (!/MU/.test(k) && !/UD$/.test(k)) assert.deepEqual(B[k], A[k], k); }
    assert.ok(+B.MUD.DAMPING < +A.MUD.DAMPING && +B.MU_DD_EE_P.DAMPING > +B.MUD.DAMPING, 'menos resistencia, el profundo sigue frenando más');
    execFileSync('python3', ['-I', PY, f, '--restaurar']); assert.equal(fs.readFileSync(f, 'utf8'), antes);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('variante barro_A = lo que exporta hoy el generador (sin cambios); hielo_nieve_antes vuelve a 0,28/0,50', () => {
  const { dir, f } = iniTmp(); try {
    const antes = fs.readFileSync(f, 'utf8'); execFileSync('python3', ['-I', PY, f, 'barro_A']); assert.equal(fs.readFileSync(f, 'utf8'), antes);
    execFileSync('python3', ['-I', PY, f, 'hielo_nieve_antes']); const P = parse(fs.readFileSync(f, 'utf8'));
    assert.deepEqual([P.ICE.FRICTION, P.SNOW.FRICTION], ['0.280', '0.500']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
