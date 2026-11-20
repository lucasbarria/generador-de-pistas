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

// ---- Clasificación real del Pack (reglas del source) ----
const rules = (app.match(/\[\/[^\n]*?\/,\s*'(orm_[a-z_]+)'\]/g) || []).map(s => new Function('return ' + s)());
ok(rules.length === 4, 'PACK.classify tiene una regla explícita por mapa _ao_rough_h', String(rules.length));
const expected = { 'rg_west_dry_ao_rough_h.dds': 'orm_road', 'rg_east_dry_ao_rough_h.dds': 'orm_road_e', 'rg_gravel_loose_ao_rough_h.dds': 'orm_loose', 'rg_track_compacted_ao_rough_h.dds': 'orm_track' };
for (const [name, role] of Object.entries(expected)) {
  const hits = rules.filter(r => r[0].test(name) && r[1] === role);
  ok(hits.length === 1, name + ' → ' + role);
}
ok(/\[\/\^rg_\[a-z0-9_\]\+\\\.dds\$\/, 'none'/.test(app), 'la regla genérica rg_* → none sigue después (sin romper otros materiales)');

// ---- Consumo en el visor sin tocar exportadores ----
ok(/const om = pvOrm\(k, t, nt, isEast\); if \(om\) return om;/.test(app), 'pvMat usa el material físico cuando hay ORM');
ok(/MeshStandardMaterial\(\{ map: t, normalMap: nt, aoMap: ao, roughnessMap: rgh, bumpMap: hgt/.test(app), 'aoMap/roughnessMap/bumpMap cableados (R/G/B)');
ok(/texture2D\(detTrackAO, vUv\)\.r, dm\.a \* 0\.35\)/.test(app), 'el AO de la huella se aplica sólo donde la máscara la marca');
ok(/mesh\.material\.aoMap && !g\.getAttribute\('uv2'\)/.test(app), 'uv2 se copia de uv cuando existe aoMap (Three r128)');
ok(/w\.str\('txDiffuse'\)/.test(app) && /w\.str\('txDetail' \+ c\)/.test(app) && /w\.str\('txDetailNM'\)/.test(app), 'los slots KN5 siguen intactos');
ok(/for \(const k of \['map', 'normalMap', 'aoMap', 'roughnessMap', 'bumpMap'/.test(app), 'pvDispose libera también los mapas nuevos');
ok(/\['orm_road', 'AO\/Rugosidad\/Altura/.test(app), 'los cuatro roles ORM aparecen en el selector del Pack');
const doc = src('doc');
ok(/R = AO, G = rugosidad, B = altura/.test(doc), 'la documentación declara el orden de canales');
ok(/KN5/.test(doc) && /RBR/.test(doc) && /sin cambios/i.test(doc), 'la documentación aclara que los exportadores no cambian');

console.log(failures ? `\nFALLÓ: ${failures} comprobaciones` : '\nOK: materiales PBR verificados con el código real');
process.exit(failures ? 1 : 0);
