// Prueba (node tests/pbr_materials.test.js): consumo de mapas AO/Rugosidad/Altura y conservación del alfa PNG.
// Extrae las funciones REALES de src/app.js (no copias) y usa los nombres del preset rg_* que están en el repo.
const fs = require('fs'), path = require('path'), src = f => fs.readFileSync(path.join(__dirname, '..', srcName(f)), 'utf8');
function srcName(f) { return f === 'doc' ? 'docs/PBR_VEGETATION_PHASE_2.md' : 'src/' + f; }
const app = src('app.js');
let failures = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok  ' : 'MAL ') + name + (extra ? ' → ' + extra : '')); if (!cond) failures++; };
function grabFn(code, name) {
  const i = code.indexOf('function ' + name + '('); if (i < 0) throw new Error('no encuentro ' + name);
  let d = 0, j = code.indexOf('{', i), q = null, esc = false;
  for (; j < code.length; j++) { const c = code[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) break;
  }
  return code.slice(i, j + 1);
}
const F = new Function([
  grabFn(app, 'takeAlpha'), grabFn(app, 'ormChannelData'), grabFn(app, 'ormRoleFor'),
  'return { takeAlpha, ormChannelData, ormRoleFor };',
].join('\n'))();
function grabConst(code, name) {
  const i = code.indexOf('const ' + name + ' ='); if (i < 0) throw new Error('no encuentro const ' + name);
  const j = code.indexOf(';', i); return code.slice(i, j + 1);
}
// Funciones reales del registrador de texturas Fase 2.1 (se inyectan juntas para compartir WeakMap).
const TF = new Function('WeakMap', 'Set', [
  grabConst(app, 'PV_TEX_USERS'),
  grabFn(app, 'pvOwnTex'), grabFn(app, 'pvReleaseTex'), grabFn(app, 'pvDispose'),
  'return { PV_TEX_USERS, pvOwnTex, pvReleaseTex, pvDispose };',
].join('\n'))(WeakMap, Set);

// ---- Alfa de PNG (mismo contrato que el DDS: __alpha crudo + canvas opaco) ----
const px = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 128, 7, 8, 9, 0, 10, 11, 12, 255]);
const al = F.takeAlpha(px, 2, 2);
ok(al && Array.from(al).join(',') === '255,128,0,255', 'takeAlpha conserva el alfa real del PNG', al && Array.from(al).join(','));
ok(Array.from(px).filter((_, i) => i % 4 === 3).join(',') === '255,255,255,255', 'takeAlpha deja el canvas opaco (sin premultiplicar)');
const opaco = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]);
ok(F.takeAlpha(opaco, 2, 1) === null, 'un PNG opaco no cambia su comportamiento');
ok(/createImageBitmap\(blob, \{ premultiplyAlpha: 'none' \}\)/.test(app) && /takeAlpha\(im\.data/.test(app), 'fileToCanvas pide alfa sin premultiplicar y usa takeAlpha');

// ---- Extracción de canales R/G/B ----
const srcPx = new Uint8ClampedArray([222, 213, 122, 255, 220, 214, 99, 255]);
const chans = [0, 1, 2].map(ch => Array.from(F.ormChannelData(srcPx, 2, 1, ch).slice(0, 3)).join(','));
ok(chans.join(' | ') === '222,222,222 | 213,213,213 | 122,122,122', 'R=AO, G=rugosidad, B=altura se extraen del mapa empaquetado', chans.join(' | '));
ok(F.ormChannelData(srcPx, 2, 1, 0)[3] === 255, 'los lienzos de canales quedan opacos');

// ---- Roles y mosaico ----
const west = F.ormRoleFor('rs_0', false), east = F.ormRoleFor('rs_3', true);
ok(west.role === 'orm_road' && east.role === 'orm_road_e' && west.track === true, 'las tiras de camino eligen ORM oeste/este');
ok(west.repeat[0] === 4.5 && west.repeat[1] === 40, 'mosaico aproximado de la tira (4,5 × 40 baldosas de 2 m)');
ok(F.ormRoleFor('loose').role === 'orm_loose' && F.ormRoleFor('gravel').role === 'orm_road' && F.ormRoleFor('clay').role === 'orm_road', 'grava suelta y firme usan su ORM');
ok(F.ormRoleFor('grass') === null && F.ormRoleFor('tree') === null, 'la vegetación no recibe mapas de camino');

const libStart = app.indexOf('LIBNAMES: [');
const prefStart = app.indexOf('PREF:', libStart);
ok(libStart >= 0 && prefStart > libStart, 'se encuentra la sección LIBNAMES');

const libNames = app.slice(libStart, prefStart);
const diagnosticFiles = [
  'rg_west_dry_ao_rough_h.dds',
  'rg_east_dry_ao_rough_h.dds',
  'rg_gravel_loose_ao_rough_h.dds',
  'rg_track_compacted_ao_rough_h.dds'
];

for (const name of diagnosticFiles) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  ok(
    !new RegExp(escaped + '.{0,100}[\'"]orm_', 'i').test(libNames),
    name + ' permanece fuera de la clasificación ORM'
  );
}

// v4b: los maestros APROBADOS del piloto 4 mandan sobre v4a/v3 en su rol.
const prefBlock = app.slice(prefStart, app.indexOf('classify(it)', prefStart));
for (const [name, role, rival] of [
  ['rg_west_dry_v4b', 'det_road', 'rg_west_dry_v4a'],
  ['rg_west_dry_nm_v4b', 'nm_road', 'rg_west_dry_nm_v4a'],
  ['rg_east_dry_v4b', 'det_road_e', 'rg_east_dry\''],
  ['rg_east_dry_nm_v4b', 'nm_road_e', 'rg_east_dry_nm\''],
  ['rg_detail_compacto_v4b', 'det_road_detail', 'rg_detail_compacto_v4a'],
  ['rg_ditch_cracked_v4b', 'det_ditch', 'rg_ditch_cracked_v4a'],
]) {
  ok(new RegExp(name + '\\\\.dds.{0,80}' + role).test(libNames), name + ' clasificado como ' + role);
  ok(prefBlock.indexOf(name) >= 0 && (!rival || prefBlock.indexOf(name) < prefBlock.indexOf(rival)), name + ' tiene prioridad en su rol');
}
// Regresión v4a: el detalle compacto de contraste bajo se puso antes del albedo
// y el resultado fue una calzada lisa/borrosa. v4b lo revierte.
const srcRoad = /SRC:\s*\{\s*road:\s*\[([^\]]*)\]/.exec(app);
ok(srcRoad && srcRoad[1].indexOf("'det_road'") >= 0 && srcRoad[1].indexOf('det_road_detail') < 0,
  'SRC.road usa el albedo aprobado (sin det_road_detail de contraste bajo)');
const raiz = path.join(__dirname, '..');
const presetV4b = JSON.parse(fs.readFileSync(path.join(raiz, 'presets', 'pisos', 'ripio_rio_grande', 'preset.json'), 'utf8'));
// SEG-06: docs/evidence/v4b_texturas_instaladas.json no está versionado. Si falta, se saltea SOLO
// la comparación contra el maestro aprobado (el resto del archivo corre igual).
const { punteroLFS, motivoSkip } = require('./helpers/evidencia');
const V4B_SKIP = motivoSkip(['docs/evidence/v4b_texturas_instaladas.json']);
if (V4B_SKIP) console.log('SKIP maestro v4b → ' + V4B_SKIP);
else {
const manifestV4b = JSON.parse(fs.readFileSync(path.join(raiz, 'docs', 'evidence', 'v4b_texturas_instaladas.json'), 'utf8'));
for (const nombre of ['rg_west_dry_v4b.png', 'rg_west_dry_nm_v4b.png', 'rg_detail_compacto_v4b.png',
  'rg_east_dry_v4b.png', 'rg_east_dry_nm_v4b.png', 'rg_ditch_cracked_v4b.png']) {
  ok(presetV4b.texturas.includes(nombre), 'el preset declara ' + nombre);
  const destino = path.join(raiz, 'presets', 'pisos', 'ripio_rio_grande', 'texturas', nombre);
  ok(fs.existsSync(destino), 'existe el PNG ' + nombre);
  const esperado = manifestV4b.archivos[nombre] && manifestV4b.archivos[nombre].sha256;
  // presets/**/*.png va por LFS: sin `git lfs pull` se compara el oid del puntero (= sha256 del binario)
  const lfs = punteroLFS(destino);
  const real = lfs ? lfs.oid : fs.existsSync(destino) ? require('crypto').createHash('sha256').update(fs.readFileSync(destino)).digest('hex') : null;
  ok(esperado === real, nombre + ' coincide con el maestro aprobado (no es copia de v3)');
}
}
// SEG-06: docs/texturas/20261123_v4a/ tampoco está versionado: se saltea sólo esta compuerta si falta.
const GATE_SKIP = motivoSkip(['docs/texturas/20261123_v4a/COMPUERTAS_CUNETA_V4A.json']);
if (GATE_SKIP) console.log('SKIP compuerta cuneta v4a → ' + GATE_SKIP);
else {
const cunetaGate = JSON.parse(fs.readFileSync(path.join(raiz, 'docs', 'texturas', '20261123_v4a', 'COMPUERTAS_CUNETA_V4A.json'), 'utf8'));
ok(cunetaGate.antes.costuras === 'FAIL' && cunetaGate.despues.costuras === 'PASS' && cunetaGate.discrimina,
  'la corrección de la cuneta v4a FALLA antes y PASA después en la compuerta de costuras');
}

const getterStart = app.indexOf('get(role) {');
const getterEnd = app.indexOf('stats(cv) {', getterStart);
const getter = getterStart >= 0 && getterEnd > getterStart
  ? app.slice(getterStart, getterEnd)
  : '';

ok(!!getter, 'PACK.get(role) existe');
ok(
  /isDiagnostic\(i\.name\)/.test(getter) &&
  /isDiagnostic\(i\.sourceName\)/.test(getter),
  'PACK.get bloquea mapas diagnósticos por nombre y sourceName'
);
ok(
  /\[\/\^rg_\[a-z0-9_\]\+\\\.dds\$\/, 'none'/.test(app),
  'la regla genérica rg_* → none sigue después (sin romper otros materiales)'
);
// ---- Consumo en el visor sin tocar exportadores ----
ok(/const om = pvOrm\(k, t, nt, isEast\); if \(om\) return om;/.test(app), 'pvMat usa el material físico cuando hay ORM');
ok(/MeshStandardMaterial\(\{ map: t, normalMap: nt, aoMap: ao, roughnessMap: rgh, bumpMap: hgt/.test(app), 'aoMap/roughnessMap/bumpMap cableados (R/G/B)');
ok(/texture2D\(detTrackAO, vUv\)\.r, dm\.a \* 0\.35\)/.test(app), 'el AO de la huella se aplica sólo donde la máscara la marca');
ok(/mesh\.material\.aoMap && !g\.getAttribute\('uv2'\)/.test(app), 'uv2 se copia de uv cuando existe aoMap (Three r128)');
ok(/w\.str\('txDiffuse'\)/.test(app) && /w\.str\('txDetail' \+ c\)/.test(app) && /w\.str\('txDetailNM'\)/.test(app), 'los slots KN5 siguen intactos');
// ---- Fase 2.1: liberación de texturas auxiliares / de uniforms ----
ok(/const PV_TEX_USERS = new WeakMap\(\)/.test(app), 'existe un registro de usuarios por textura GPU');
ok(/pvOwnTex\(mat, dR, dG, dB, mk, dA, detTrackAO\)/.test(app), 'detTrackAO y los uniforms de tira se registran para liberación');
ok(/pvOwnTex\(mat, U\.dR, U\.dG, U\.dB, U\.dA, U\.mk \|\| mk\)/.test(app), 'los uniforms del terreno también se registran');
ok(/pvOwnTex\(mat, mat\.map, mat\.normalMap, mat\.aoMap, mat\.roughnessMap, mat\.bumpMap, mat\.alphaMap, mat\.emissiveMap\)/.test(app), 'pvMat registra todos los slots estándar');
ok(/const owned = mat\.userData && mat\.userData\.pvTex;[\s\S]{0,180}pvReleaseTex\(mat, t\)/.test(app), 'pvDispose recorre el registro del material, no una lista fija');
ok(/if \(users\.size\) return false/.test(app) && /PV_TEX_USERS\.delete\(t\)/.test(app), 'una textura compartida espera al último material antes de dispose');
ok(/mk\.dispose && mk\.dispose\(\); mk = dt/.test(app), 'la máscara CanvasTexture reemplazada se libera antes de usar DataTexture');
ok(/changed\(\) \{ this\.stamp\+\+[\s\S]{0,220}refreshPreviewTextures\(\)/.test(app), 'PACK.changed invalida caché ORM y fuerza reconstrucción de materiales');
ok(/function refreshPreviewTextures\(\) \{[\s\S]{0,180}pvDispose[\s\S]{0,140}PV\.mats = \{\}/.test(app), 'refreshPreviewTextures libera materiales y los reconstruye');

// Textura de uniform (no aparece en mat.map) y liberación sin duplicados.
let uniformDispose = 0;
const uniformTex = { dispose() { uniformDispose++; } };
const uniformMat = { dispose() { } };
TF.pvOwnTex(uniformMat, uniformTex);
TF.pvDispose(uniformMat);
TF.pvDispose(uniformMat);
ok(uniformDispose === 1, 'una textura de uniform se libera una sola vez', String(uniformDispose));

// Textura compartida por dos materiales: no se libera hasta descartar el último.
let sharedDispose = 0;
const sharedTex = { dispose() { sharedDispose++; } };
const matA = { dispose() { } }, matB = { dispose() { } };
TF.pvOwnTex(matA, sharedTex, sharedTex); // inscripción duplicada en el mismo material
TF.pvOwnTex(matB, sharedTex);
TF.pvDispose(matA);
ok(sharedDispose === 0, 'una textura compartida sigue viva al liberar el primer material', String(sharedDispose));
TF.pvDispose(matB);
ok(sharedDispose === 1, 'la textura compartida se libera al descartar el último material', String(sharedDispose));
TF.pvDispose(matB);
ok(sharedDispose === 1, 'un segundo pvDispose no vuelve a liberar la textura', String(sharedDispose));

ok(/\['orm_road', 'AO\/Rugosidad\/Altura/.test(app), 'los cuatro roles ORM aparecen en el selector del Pack');
const doc = src('doc');
ok(/R = AO, G = rugosidad, B = altura/.test(doc), 'la documentación declara el orden de canales');
ok(/KN5/.test(doc) && /RBR/.test(doc) && /sin cambios/i.test(doc), 'la documentación aclara que los exportadores no cambian');

console.log(failures ? `\nFALLÓ: ${failures} comprobaciones` : '\nOK: materiales PBR verificados con el código real');
process.exit(failures ? 1 : 0);
