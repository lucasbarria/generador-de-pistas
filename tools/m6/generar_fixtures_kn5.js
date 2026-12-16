// M6-A: genera las fixtures KN5 propias de tests/fixtures/m6/ (NO usa Parque Nacional ni ninguna pista real).
// Uso: node tools/m6/generar_fixtures_kn5.js            (necesita Playwright + Chrome para f01, f02, f09 y f10)
//      node tools/m6/generar_fixtures_kn5.js --solo-puras (solo las sintéticas, sin navegador)
// - f01, f02, f09 y f10 salen del ESCRITOR REAL del generador: buildKN5 de src/app.js ejecutado en Chrome headless
//   sobre index.html (mismo método que tests/kn5_export_preflight.test.js). f09/f10 usan mallas reales de Core.buildRoute.
// - f03..f07 se arman con src/kn5_escritor.js (mismo diseño binario) para cubrir lo que buildKN5 no produce:
//   versión 6, jerarquía con transformaciones, mallas con huesos, shaders de Kunos, texturas externas o faltantes.
// - f08 (corrupta) no se guarda: los tests la derivan de f01 (truncada, firma rota, conteos falsos…).
// Las texturas son de 16×16 o menos: cada archivo pesa pocos KB.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'tests', 'fixtures', 'm6');
const ESC = require(path.join(ROOT, 'src', 'kn5_escritor.js'));

// ---------- DDS mínimos (sin compresión, BGRA 8 bits) ----------
function dds(w, h, rgba) {
  const b = Buffer.alloc(128 + w * h * 4);
  b.write('DDS ', 0, 'latin1'); b.writeUInt32LE(124, 4); b.writeUInt32LE(0x100f, 8); b.writeUInt32LE(h, 12); b.writeUInt32LE(w, 16);
  b.writeUInt32LE(w * 4, 20); b.writeUInt32LE(1, 28); b.writeUInt32LE(32, 76); b.writeUInt32LE(0x41, 80); b.writeUInt32LE(32, 88);
  b.writeUInt32LE(0x00ff0000, 92); b.writeUInt32LE(0x0000ff00, 96); b.writeUInt32LE(0x000000ff, 100); b.writeUInt32LE(0xff000000, 104); b.writeUInt32LE(0x1000, 108);
  for (let i = 0; i < w * h; i++) { const k = 128 + i * 4, s = ((i % w) ^ Math.floor(i / w)) & 1 ? 1 : 0.8; b[k] = rgba[2] * s; b[k + 1] = rgba[1] * s; b[k + 2] = rgba[0] * s; b[k + 3] = rgba[3]; }
  return new Uint8Array(b);
}
const tex = (nombre, w, col) => ({ nombre, activa: 1, datos: dds(w, w, col) });
const prop = (nombre, a, b, c, d) => ({ nombre, a, b: b || [0, 0], c: c || [0, 0, 0], d: d || [0, 0, 0, 0] });
const mat = (nombre, shader, maps, extra) => Object.assign({ nombre, shader, blend: 0, alphaTest: 0, depth: 0,
  props: [prop('ksAmbient', 0.4), prop('ksDiffuse', 0.6), prop('ksSpecular', 0.1), prop('ksSpecularEXP', 20), prop('ksEmissive', 0, null, [0, 0, 0]), prop('ksAlphaRef', 0)],
  maps: maps.map(([n, s, t]) => ({ nombre: n, slot: s, textura: t })) }, extra || {});
const I16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const base = (nombre, hijos, m) => ({ clase: 1, nombre, activo: 1, matriz: m || I16.slice(), hijos });
// grilla en el plano XZ (Y arriba, como guarda AC) con altura h(x,z)
function grilla(x0, z0, ancho, largo, nx, nz, h) {
  const pos = [], nor = [], uv = [], tan = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + ancho * i / nx, z = z0 + largo * j / nz; pos.push(x, h ? h(x, z) : 0, z); nor.push(0, 1, 0); uv.push(i / nx, j / nz); tan.push(1, 0, 0); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), tan: new Float32Array(tan), idx: new Uint16Array(idx) };
}
// árbol en cruz (dos tarjetas)
function cruz(cx, cz, alto, ancho) {
  const pos = [], nor = [], uv = [], tan = [], idx = [];
  for (const [dx, dz] of [[1, 0], [0, 1]]) { const k = pos.length / 3; for (const [s, y, u, v] of [[-1, 0, 0, 1], [1, 0, 1, 1], [1, alto, 1, 0], [-1, alto, 0, 0]]) { pos.push(cx + dx * s * ancho / 2, y, cz + dz * s * ancho / 2); nor.push(dz, 0, -dx); uv.push(u, v); tan.push(dx, 0, dz); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), tan: new Float32Array(tan), idx: new Uint16Array(idx) };
}
const malla = (nombre, material, g, extra) => Object.assign({ clase: 2, nombre, activo: 1, sombras: 1, visible: 1, transparente: 0, material, capa: 0, lodIn: 0, lodOut: 0, renderizable: 1, geometria: g, hijos: [] }, extra || {});
const traslacion = (x, y, z, rotY) => { const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1]; };

function fixturesPuras() {
  const out = {};
  // f03: varios materiales con shaders de pistas de Kunos; versión 6 (cabecera con campo extra)
  out['f03_multimaterial_v6.kn5'] = { version: 6, extra: 0,
    texturas: [tex('asfalto.dds', 8, [70, 70, 75, 255]), tex('asfalto_nm.dds', 4, [128, 128, 255, 255]), tex('pasto.dds', 8, [60, 120, 40, 255]), tex('detalle.dds', 4, [128, 128, 128, 255]), tex('mascara.dds', 4, [255, 0, 0, 255]), tex('arbol.dds', 8, [30, 90, 30, 128]), tex('maps.dds', 4, [200, 100, 50, 255])],
    materiales: [
      mat('asfalto', 'ksPerPixelNM', [['txDiffuse', 0, 'asfalto.dds'], ['txNormal', 1, 'asfalto_nm.dds']]),
      mat('pasto_ml', 'ksMultilayer_fresnel_nm', [['txDiffuse', 0, 'pasto.dds'], ['txMask', 1, 'mascara.dds'], ['txDetailR', 2, 'detalle.dds'], ['txDetailG', 3, 'detalle.dds'], ['txDetailB', 4, 'detalle.dds'], ['txDetailA', 5, 'detalle.dds'], ['txNormal', 6, 'asfalto_nm.dds']]),
      mat('cordon', 'ksPerPixelMultiMap', [['txDiffuse', 0, 'asfalto.dds'], ['txNormal', 1, 'asfalto_nm.dds'], ['txMaps', 2, 'maps.dds']], { props: [prop('ksAmbient', 0.3), prop('ksDiffuse', 0.5), prop('fresnelC', 0.04), prop('fresnelEXP', 4), prop('fresnelMaxLevel', 0.5), prop('detailUVMultiplier', 1)] }),
      mat('arbol', 'ksPerPixelAT', [['txDiffuse', 0, 'arbol.dds']], { alphaTest: 1, props: [prop('ksAmbient', 0.3), prop('ksAlphaRef', 0.5)] }),
      mat('fundido', 'ksPerPixel', [['txDiffuse', 0, 'pasto.dds']], { blend: 1, depth: 1 }),
      mat('pasto_ks', 'ksGrass', [['txDiffuse', 0, 'pasto.dds']], { blend: 2 }),
    ],
    raiz: base('f03', [
      malla('1ROAD', 0, grilla(-4, 0, 8, 60, 2, 12)), malla('1GRASS', 1, grilla(-30, 0, 26, 60, 4, 6, (x) => 0.02 * Math.abs(x))),
      malla('2KERB', 2, grilla(4, 0, 1, 60, 1, 12)), malla('TREE_A', 3, cruz(10, 10, 6, 3), { transparente: 1 }),
      malla('BLEND_EDGE', 4, grilla(-5, 0, 1, 60, 1, 6)), malla('GRASS_FX', 5, grilla(-12, 0, 4, 60, 2, 6))]) };
  // f04: texturas EXTERNAS: el KN5 referencia texturas que no trae; están como archivos al lado (carpeta f04_externas/)
  out['f04_texturas_externas.kn5'] = { version: 5,
    texturas: [tex('interna.dds', 8, [90, 90, 90, 255])],
    materiales: [mat('road', 'ksPerPixel', [['txDiffuse', 0, 'interna.dds']]), mat('cartel', 'ksPerPixel', [['txDiffuse', 0, 'cartel_sponsor.dds']]), mat('valla', 'ksPerPixelNM', [['txDiffuse', 0, 'valla.dds'], ['txNormal', 1, 'valla_nm.dds']])],
    raiz: base('f04', [malla('1ROAD', 0, grilla(-4, 0, 8, 40, 2, 8)), malla('BANNER_01', 1, grilla(6, 5, 4, 0.1, 1, 1)), malla('FENCE_01', 2, grilla(-8, 0, 0.1, 40, 1, 4))]) };
  out.__externas = { 'f04_externas/cartel_sponsor.dds': dds(8, 8, [200, 30, 30, 255]), 'f04_externas/valla.dds': dds(8, 8, [150, 150, 150, 255]), 'f04_externas/valla_nm.dds': dds(4, 4, [128, 128, 255, 255]) };
  // f05: objetos y vegetación con jerarquía y transformaciones (grupos rotados y trasladados) + una malla con huesos (bandera)
  const arboles = []; for (let k = 0; k < 6; k++) arboles.push(base(`TREE_GRP_${k}`, [malla(`TREE_${k}`, 1, cruz(0, 0, 5 + k, 3), { transparente: 1, lodOut: 400 })], traslacion(12 + 3 * k, 0.5, 5 + 7 * k, 0.4 * k)));
  const piedras = []; for (let k = 0; k < 4; k++) piedras.push(malla(`ROCK_${k}`, 2, grilla(-1, -1, 2, 2, 1, 1, () => 0.6)));
  const bandera = grilla(0, 0, 1, 2, 1, 2); bandera.pesos = new Float32Array(6 * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)); bandera.huesos = new Float32Array(6 * 4).map((_, i) => (i % 4 === 0 ? Math.floor(i / 8) % 2 : 0));
  out['f05_objetos_vegetacion.kn5'] = { version: 5,
    texturas: [tex('road.dds', 8, [80, 80, 80, 255]), tex('hojas.dds', 8, [40, 100, 40, 100]), tex('roca.dds', 8, [120, 110, 100, 255]), tex('tela.dds', 4, [10, 10, 200, 255])],
    materiales: [mat('road', 'ksPerPixel', [['txDiffuse', 0, 'road.dds']]), mat('hojas', 'ksPerPixelAT', [['txDiffuse', 0, 'hojas.dds']], { alphaTest: 1 }), mat('roca', 'ksPerPixel', [['txDiffuse', 0, 'roca.dds']]), mat('tela', 'ksPerPixel', [['txDiffuse', 0, 'tela.dds']])],
    raiz: base('f05', [malla('1ROAD', 0, grilla(-4, 0, 8, 50, 2, 10)), base('VEGETACION', arboles, traslacion(0, 0, 0, 0)), base('ROCKS', piedras.map((p, k) => base(`ROCK_POS_${k}`, [p], traslacion(-10 - 2 * k, 0, 8 * k, 0))), I16.slice()),
      { clase: 3, nombre: 'FLAG_SKIN', activo: 1, sombras: 0, visible: 1, transparente: 0, material: 3, capa: 0, huesos: [{ nombre: 'bone_0', matriz: I16.slice() }, { nombre: 'bone_1', matriz: traslacion(0, 1, 0, 0) }], misterio: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), geometria: bandera, hijos: [] },
      { clase: 1, nombre: 'AC_START_0', activo: 1, matriz: traslacion(0, 0.5, 5, 0), hijos: [] }, { clase: 1, nombre: 'AC_PIT_0', activo: 1, matriz: traslacion(0, 0.5, 2, 0), hijos: [] }]) };
  // f06: mallas sin nombres descriptivos (lo habitual en un KN5 convertido de otro juego)
  out['f06_nombres_genericos.kn5'] = { version: 5,
    texturas: [tex('t0.dds', 8, [85, 85, 85, 255]), tex('t1.dds', 8, [70, 130, 50, 255]), tex('t2.dds', 8, [130, 100, 70, 255])],
    materiales: [mat('Material.001', 'ksPerPixel', [['txDiffuse', 0, 't0.dds']]), mat('Material.002', 'ksPerPixel', [['txDiffuse', 0, 't1.dds']]), mat('mat3', 'ksPerPixel', [['txDiffuse', 0, 't2.dds']])],
    raiz: base('Scene Root', [malla('Object001', 0, grilla(-4, 0, 8, 80, 2, 16)), malla('polySurface12', 1, grilla(-40, 0, 36, 80, 6, 8, (x) => 0.05 * Math.abs(x))), malla('mesh_0007', 1, grilla(4, 0, 36, 80, 6, 8, (x) => 0.05 * x)), malla('Box01', 2, grilla(20, 30, 2, 2, 1, 1, () => 1.5)), malla('Object001', 2, grilla(-20, 30, 2, 2, 1, 1, () => 1.5))]) };
  // f07: recursos faltantes (texturas que el KN5 nombra y no trae ni están en la carpeta) y un material fuera de rango
  out['f07_recursos_faltantes.kn5'] = { version: 5,
    texturas: [tex('road.dds', 8, [80, 80, 80, 255])],
    materiales: [mat('road', 'ksPerPixelNM', [['txDiffuse', 0, 'road.dds'], ['txNormal', 1, 'road_nm_FALTA.dds']]), mat('grass', 'ksPerPixel', [['txDiffuse', 0, 'grass_FALTA.dds']])],
    raiz: base('f07', [malla('1ROAD', 0, grilla(-4, 0, 8, 30, 2, 6)), malla('1GRASS', 1, grilla(-20, 0, 16, 30, 2, 3)), malla('OBJ_SIN_MATERIAL', 7, grilla(10, 10, 1, 1, 1, 1))]), permitirInvalido: true };
  return out;
}

// ---------- fixtures del escritor real (buildKN5 en Chrome headless) ----------
function fuente(src, nombre) {
  const m = new RegExp('^(async )?function ' + nombre + '\\(', 'm').exec(src); if (!m) throw new Error('falta ' + nombre);
  const fin = src.indexOf('\n}\n', m.index); return src.slice(m.index, fin + 2);
}
async function fixturesReales() {
  let chromium; try { chromium = require('playwright').chromium; } catch (e) { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; }
  const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
  const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
  const srv = await new Promise(res => { const s = http.createServer((q, r) => { const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, '')); if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; } fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); }); }).listen(0, '127.0.0.1', () => res(s)); });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.evaluate(code => { (0, eval)(code); }, fuente(src, 'kn5MeshFinite') + '\n' + fuente(src, 'kn5NodeNames') + '\n' + fuente(src, 'buildKN5'));
    const r = await page.evaluate(async () => {
      const cv = (rgb) => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.fillStyle = `rgb(${rgb})`; x.fillRect(0, 0, 16, 16); x.fillStyle = '#222'; x.fillRect(2, 2, 5, 9); return c; };
      const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      const run = async (R, slug) => b64(new Uint8Array(await (await buildKN5(R, slug, false, { profile: false })).arrayBuffer()));
      const q = (name, mat, o, w = 1, l = 1) => ({ name, mat, v: [[o, 0, 0], [o + w, 0, 0], [o + w, l, 0], [o, l, 0]], f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      const tira = (name, mat, x0, ancho, largo, n, h) => { const v = [], uv = [], f = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= 1; i++) { const x = x0 + ancho * i, y = largo * j / n; v.push([x, y, h ? h(x, y) : 0]); uv.push([i, j / 4]); } for (let j = 0; j < n; j++) { const a = j * 2; f.push([a, a + 1, a + 3], [a, a + 3, a + 2]); } return { name, mat, v, uv, f }; };
      const spawn = [['AC_START_0', [0, 2, 0.5], [0, 1]], ['AC_PIT_0', [0, 1, 0.5], [0, 1]], ['AC_HOTLAP_START_0', [0, 3, 0.5], [0, 1]], ['AC_AB_START_L', [-4, 4, 0], [0, 1]], ['AC_AB_START_R', [4, 4, 0], [0, 1]], ['AC_AB_FINISH_L', [-4, 40, 0], [0, 1]], ['AC_AB_FINISH_R', [4, 40, 0], [0, 1]]];
      const out = {};
      // f01: pocas mallas
      TEX.zz_a = cv('120,90,60'); TEX.zz_b = cv('60,140,50');
      out.f01 = await run({ meshes: [q('ZZA_1', 'zz_a', 0, 4, 4), q('ZZB_1', 'zz_b', 6, 4, 4)], spawnList: spawn.slice(0, 3), res: null }, 'f01_simple');
      // f02: carretera y terreno con nombres de física del generador (1ROAD, 1GRASS) y bandas visuales
      TEX.zz_asfalto = cv('70,70,75'); TEX.zz_pasto = cv('60,120,40'); TEX.zz_tierra = cv('130,100,70');
      const hh = (x, y) => 100 + 0.02 * y + 0.03 * Math.abs(x);
      out.f02 = await run({ meshes: [tira('1ROAD', 'zz_asfalto', -4, 8, 60, 30, hh), tira('2GRASS', 'zz_pasto', -24, 20, 60, 12, hh), tira('3GRASS', 'zz_pasto', 4, 20, 60, 12, hh), tira('4DITCH', 'zz_tierra', -5, 1, 60, 12, (x, y) => hh(x, y) - 0.4)], spawnList: spawn, res: null }, 'f02_carretera_terreno');
      // f09 / f10: mallas REALES de Core.buildRoute (tramo de 200 m con curva, cunetas y costados), materiales renombrados zz_*.
      // Las piedras sueltas (STONES_*, decenas de miles de vértices) se dejan solo si son chicas: la fixture tiene que pesar poco.
      const LINE = []; for (let d = 0; d <= 200; d += 10) LINE.push([d, 30 * Math.sin(d / 60)]);
      const ruta = Core.buildRoute({ pts: LINE, closed: false, width: 7, hSmooth: 0, height: (x, y) => 200 + 0.03 * x + 2 * Math.sin(y / 30), ditch: 'both', profileOnly: false, sideVis: false, procAccess: false, surfaceAt: d => (d < 150 ? 'ROAD' : 'GRAVEL') });
      const mats = new Set(); const mallas = ruta.meshes.filter(m => m.v.length && m.f.length && !(/^STONES_/.test(m.name) && m.v.length > 3000)).map(m => { const mm = 'zz_' + String(m.mat).replace(/[^a-z0-9]/gi, '_'); mats.add(mm); return { name: m.name, mat: mm, v: m.v, f: m.f, uv: m.uv && m.uv.length === m.v.length ? m.uv : m.v.map(p => [p[0] / 4, p[1] / 4]), lod: m.lod }; });
      let k = 0; for (const mm of mats) { TEX[mm] = cv(`${60 + (k * 37) % 150},${70 + (k * 53) % 120},${50 + (k * 29) % 100}`); k++; }
      out.f09 = await run({ meshes: mallas, spawnList: spawn, res: null }, 'f09_geometria_compleja');
      out.f09info = { mallas: mallas.length, materiales: [...mats], linea: LINE };
      for (const m of [...mats, 'zz_a', 'zz_b', 'zz_asfalto', 'zz_pasto', 'zz_tierra']) delete TEX[m];
      return out;
    });
    if (errores.length) throw new Error('errores de página: ' + errores.join(' | '));
    return r;
  } finally { await browser.close(); srv.close(); }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const escritas = [];
  const puras = fixturesPuras();
  for (const [rel, datos] of Object.entries(puras.__externas)) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, datos); escritas.push(rel); }
  for (const [nombre, M] of Object.entries(puras)) { if (nombre.startsWith('__')) continue; fs.writeFileSync(path.join(OUT, nombre), ESC.escribir(M, { permitirInvalido: !!M.permitirInvalido })); escritas.push(nombre); }
  if (!process.argv.includes('--solo-puras')) {
    const r = await fixturesReales();
    fs.rmSync(path.join(OUT, 'f10_proyecto', 'f10_proyecto.kn5'), { force: true });
    fs.writeFileSync(path.join(OUT, 'f01_simple.kn5'), Buffer.from(r.f01, 'base64'));
    fs.writeFileSync(path.join(OUT, 'f02_carretera_terreno.kn5'), Buffer.from(r.f02, 'base64'));
    fs.writeFileSync(path.join(OUT, 'f09_geometria_compleja.kn5'), Buffer.from(r.f09, 'base64'));
    escritas.push('f01_simple.kn5', 'f02_carretera_terreno.kn5', 'f09_geometria_compleja.kn5');
    // f10: carpeta de pista con proyecto del generador (modo A). El KN5 es el de f09 (misma polilínea que el proyecto).
    const d10 = path.join(OUT, 'f10_proyecto');
    fs.mkdirSync(path.join(d10, 'data'), { recursive: true }); fs.mkdirSync(path.join(d10, 'extension'), { recursive: true });
    // el .kn5 de f10 es f09: no se guarda dos veces (los tests lo agregan a la carpeta como f10_proyecto.kn5)
    const proyecto = { v: 1, app: 'generador-de-pistas', schema: 2, saved: '2026-12-16T12:00:00.000Z', mode: 'route', inputs: { tname: 'f10_proyecto', closed: false, width: 7 },
      m6_fixture: { nota: 'Fixture M6-A: el KN5 de esta carpeta se generó con Core.buildRoute + buildKN5 sobre la polilínea de abajo (coordenadas locales, metros); no pasó por el flujo completo de la interfaz.', polilinea_local_m: r.f09info.linea, materiales: r.f09info.materiales } };
    fs.writeFileSync(path.join(d10, 'f10_proyecto.pista.json'), JSON.stringify(proyecto));
    // surfaces.ini con las claves que de verdad tienen las mallas físicas de f09. FRICTION/DAMPING son valores de PRUEBA
    // (no calibrados): la fixture solo sirve para comprobar que la clave se recupera.
    const M9 = require(path.join(ROOT, 'src', 'kn5_lector.js')).leer(Buffer.from(r.f09, 'base64'));
    const keys = [...new Set(M9.mallas.map(n => (/^\d+([A-Z]+)/.exec(n.nombre) || [])[1]).filter(Boolean))];
    fs.writeFileSync(path.join(d10, 'data', 'surfaces.ini'), '; fixture M6-A: valores de prueba, no calibrados\n' + keys.map((k, i) => `[SURFACE_${i}]\nKEY=${k}\nFRICTION=0.9\nDAMPING=0\nIS_VALID_TRACK=1\n`).join('\n'));
    fs.writeFileSync(path.join(d10, 'models.ini'), '[MODEL_0]\nFILE=f10_proyecto.kn5\nPOSITION=0,0,0\nROTATION=0,0,0\n');
    fs.writeFileSync(path.join(d10, 'extension', 'ext_config.ini'), '[ABOUT]\nAUTHOR=fixture M6\n');
    fs.writeFileSync(path.join(d10, 'extension', 'script.lua'), '-- fixture M6: NO se debe ejecutar al importar\nerror("si ves esto, el importador ejecutó un script")\n');
    escritas.push('f10_proyecto/');
  }
  console.log('fixtures escritas en tests/fixtures/m6:', escritas.join(', '));
  for (const f of fs.readdirSync(OUT)) { const st = fs.statSync(path.join(OUT, f)); if (st.isFile()) console.log(`  ${f}: ${st.size} B`); }
}
main().catch(e => { console.error(e); process.exit(1); });
