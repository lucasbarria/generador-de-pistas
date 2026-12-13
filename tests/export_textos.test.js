// AC-05 / SEG-08 (13/12): LEEME.txt y LICENCIAS_DATOS.txt del ZIP se arman con lo que REALMENTE lleva la exportación.
// Se extraen del fuente las funciones y constantes reales de src/app.js y se corren con escenarios armados (sin navegador).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');

function bloque(ini) { // desde `ini` hasta la llave que cierra la primera llave abierta
  const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini);
  let k = src.indexOf('{', i + ini.length - 1), prof = 0;
  for (let j = k; j < src.length; j++) { if (src[j] === '{') prof++; else if (src[j] === '}' && --prof === 0) return src.slice(i, j + 1); }
  throw new Error('sin cierre ' + ini);
}
const linea = ini => { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); return src.slice(i, src.indexOf('\n', i)); };
const CODIGO = [linea('const COP_ATTR = '), linea('const LIC_NO_VERIF = '), bloque('const LIC_FUENTES = {') + ';', bloque('const SURF = {') + ';', linea('const SIDE_SURF = '), linea('const PISO_FOTO = '),
  bloque('function surfDef('), bloque('function wetFriction('), bloque('function licenciasDatosTexto('), bloque('function exportFuentesUsadas('), bloque('function leemeTexto('), bloque('function readme(')].join('\n');
const GLOBALES = ['S', 'DEM', 'EXPORT_MATERIAL_MODE', 'RBR_PHOTO_DDS', 'PISOS_CV', 'CUNETA_DDS', 'TALUD_DDS', 'TF_PHOTOS', 'TF_MAT', 'PHOTO_CANVAS', 'TEX', 'PHOTOMAT', 'MATLIB', 'PACK', 'window', 'BIBLIOTECA'];
function cargar(g) {
  const f = new Function(...GLOBALES, CODIGO + '; return { readme, leemeTexto, licenciasDatosTexto, exportFuentesUsadas, SIDE_SURF };');
  return f(...GLOBALES.map(k => g[k]));
}
const base = () => ({ S: { edits: [1, 2], imgStats: null }, DEM: { used: { cop: true, ter: false }, custom: [] }, EXPORT_MATERIAL_MODE: 'photo', RBR_PHOTO_DDS: 'xx', PISOS_CV: {}, CUNETA_DDS: null, TALUD_DDS: null,
  TF_PHOTOS: null, TF_MAT: { loose: 'tf_cordon_ripio' }, PHOTO_CANVAS: {}, TEX: {}, PHOTOMAT: { on: false }, MATLIB: { active: false }, PACK: { on: false, items: [] }, window: {}, BIBLIOTECA: null });
const R = { o: { name: 'Tramo prueba', snow: false }, mode: 'route', closed: false, length: 5230 };
const SLUG = 'tramo_prueba', TR = `content/tracks/${SLUG}/`;
const ZIP_COMPLETO = [TR + SLUG + '.kn5', TR + 'data/surfaces.ini', TR + 'ai/fast_lane.ai', TR + 'data/cameras_1.ini', TR + 'data/generador_pacenotes.rc-notes', TR + 'map.png', TR + 'data/map.ini', TR + 'LICENCIAS_DATOS.txt', 'referencia_rbr_btb/eje_camino.kml', 'referencia_rbr_btb/diagnostico_alineacion.txt'];

test('LEEME: con el kn5 y la línea de IA en el ZIP no dice que faltan; la cuneta dice −15 % (SIDE_SURF), no 3–4 %', () => {
  const A = cargar(base()), t = A.readme(R, SLUG, ['GRAVEL', 'DITCHGRAVEL', 'SOFTGRAVEL', 'VERGEGRAVEL'], ZIP_COMPLETO);
  assert.ok(!/falta agregar/i.test(t), 'no debe decir que falta el kn5');
  assert.ok(!/no trae línea de IA/.test(t), 'no debe negar la línea de IA');
  assert.ok(/ya trae el modelo tramo_prueba\.kn5/.test(t));
  assert.ok(/trae línea de IA \(ai\/fast_lane\.ai\)/.test(t));
  assert.ok(!/3–4 %/.test(t));
  const pct = k => String(Math.round(A.SIDE_SURF[k].drop * 1000) / 10).replace('.', ',');
  assert.match(t, new RegExp(`DITCHGRAVEL +Cuneta \\(junto a ripio \\(huellas firmes\\)\\) — agarre [0-9.]+ \\(${pct('DITCH')} % menos`));
  assert.match(t, new RegExp(`VERGEGRAVEL +Banquina[^\\n]*\\(${pct('VERGE')} % menos`));
  assert.ok(/fuente_tramo_prueba/.test(t) === true && !/^ fuente_tramo_prueba\//m.test(t), 'sin fuentes en el ZIP solo se ofrece la opción');
});

test('LEEME: lo que no está en el ZIP no se promete (sin kn5, sin IA, sin referencia)', () => {
  const A = cargar(base()), t = A.readme({ ...R, mode: 'area' }, SLUG, ['ROAD'], [TR + 'data/surfaces.ini']);
  assert.ok(/no trae tramo_prueba\.kn5/.test(t) && /SIN el modelo/.test(t));
  assert.ok(/no trae línea de IA/.test(t));
  assert.ok(!/COPILOTO/.test(t) && !/RICHARD BURNS RALLY/.test(t) && !/eje_camino/.test(t));
  assert.ok(/no se incluyó en este ZIP/.test(t));
});

test('LEEME: con fuentes, RBR y layouts los nombra', () => {
  const A = cargar(base()), t = A.readme(R, SLUG, ['GRAVEL'], [...ZIP_COMPLETO, `fuente_${SLUG}/track.obj`, `rbr_${SLUG}/x.ini`, TR + 'models_ida.ini', TR + 'models_vuelta.ini']);
  assert.ok(/^ fuente_tramo_prueba\//m.test(t) && /^ rbr_tramo_prueba\//m.test(t) && /layouts: ida y vuelta/.test(t) && /OTROS PROGRAMAS/.test(t));
});

test('LICENCIAS_DATOS: fuentes reales de la exportación; pack DDS con permiso verbal no verificado por escrito', () => {
  const g = base(); g.PACK = { on: true, items: [1, 2, 3] }; g.PISOS_CV = { asfalto: {}, nieve: {} };
  const A = cargar(g), U = A.exportFuentesUsadas({}, ['road', 'asphalt', 'snow', 'loose']), t = A.licenciasDatosTexto(U);
  assert.ok(/OpenStreetMap/.test(t) && /ODbL/.test(t) && /Atribución obligatoria/.test(t));
  assert.ok(/Copernicus DEM GLO-30/.test(t) && !/Terrarium/.test(t), 'solo la elevación usada');
  assert.ok(/permiso verbal[^\n]*no verificado por escrito/i.test(t));
  assert.ok(/Poly Haven[^\n]*\n  Licencia: CC0/.test(t), 'pisos CC0 de Poly Haven');
  assert.ok(/foto propia de Lucas Barria \(IMG_1445\)/.test(t));
  assert.ok(/det_ripio_T[^\n]*\n  Licencia: licencia no verificada — no redistribuir sin revisar/.test(t));
  assert.ok(/Esri[^\n]*Ningún píxel/.test(t) && /no incluido en la pista/.test(t));
  assert.match(t, /ATENCIÓN: 2 fuente\(s\) sin licencia verificada/);
});

test('LICENCIAS_DATOS: sin modo foto ni pack no lista fuentes que no se usaron; DEM propio queda no verificado', () => {
  const g = base(); g.EXPORT_MATERIAL_MODE = 'flat'; g.DEM = { used: { cop: false, ter: true }, custom: [{ name: 'mi_dem.tif' }] };
  const A = cargar(g), t = A.licenciasDatosTexto(A.exportFuentesUsadas({}, ['road', 'grass']));
  assert.ok(!/pack DDS/.test(t) && !/det_ripio_T/.test(t) && !/Poly Haven/.test(t) && !/Copernicus DEM GLO-30/.test(t));
  assert.ok(/Terrarium/.test(t) && /mi_dem\.tif[^\n]*\n  Licencia: [^\n]*\[LICENCIA NO VERIFICADA\]/.test(t));
});

test('LICENCIAS_DATOS: una fuente desconocida o sin licencia nunca sale como verificada', () => {
  const A = cargar(base()), t = A.licenciasDatosTexto([{ id: 'osm' }, { id: 'no_existe' }, { id: 'imagen_terreno', detalle: 'Foto X', licencia: '', estado: 'no_verificada' }]);
  assert.ok(!/no_existe/.test(t));
  assert.match(t, /Foto X\.\n  Licencia: licencia no verificada — no redistribuir sin revisar \[LICENCIA NO VERIFICADA\]/);
});
