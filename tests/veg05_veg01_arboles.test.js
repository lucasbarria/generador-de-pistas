// FASE 3 · vegetación (docs/auditorias/FASE3_AUDITORIA_VISUAL_SEGURIDAD.md §1.2):
//  VEG-05: el tope de 400 de la fusión de la biblioteca se repartía entre rocas, troncos y árboles, mientras buildTrees dejaba
//          de dibujar los 400 árboles más cercanos ⇒ árboles junto al camino sin geometría. Se reproduce con Core.buildTrees
//          + BIBLIOTECA.instanciasAMallas reales (OBJ mínimos de prueba para no cargar 2 millones de vértices).
//  VEG-01: límite del bosque (SIDECAT.treeline) aplicado a los árboles, solo en proyectos nuevos (S.patronesV2).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

// catálogo real; cada OBJ es un triángulo chico apoyado en el piso (corteza o roca): alcanza para saber dónde quedó cada instancia
global.fetch = async (u) => {
  const nom = path.basename(String(u).split('?')[0]);
  if (/\.obj$/i.test(nom)) { const rol = /^ROCAS/.test(nom) ? 'roca' : 'tronco', t = `o ${rol}\nv -0.1 0 0\nv 0.1 0 0\nv 0 0.2 0.1\nf 1 2 3\n`, b = Buffer.from(t);
    return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), text: async () => t }; }
  const f = path.join(root, 'assets/biblioteca', nom); if (!/\.json$/i.test(nom) || !fs.existsSync(f)) return { ok: false, status: 404 };
  const b = fs.readFileSync(f); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b), text: async () => b.toString() };
};
const B = require(path.join(root, 'src/biblioteca.js'));
global.window = global.window || {}; global.window.BIBLIOTECA = B;
const Core = require(path.join(root, 'src/core.js'));

// terreno de prueba: rectángulo con un camino recto sobre y = 0; alt(x) = pendiente·x
function terreno(largo, pend) {
  const res = 2, bbox = { minx: 0, miny: -60, maxx: largo, maxy: 60 }, nx = largo / res + 1, ny = 120 / res + 1;
  const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = i * res * pend;
  const segs = []; for (let x = 0; x < largo; x += 10) segs.push([x, 0, x + 10, 0, 0, 0, 3, 0, 0, 0, 0]);
  return { ter: { nx, ny, H, need }, bbox, res, segs };
}
const indice = (meshes, re, zmax) => { const G = new Map(); for (const q of meshes) if (re.test(q.name)) for (const v of q.v) if (v[2] < zmax) { const k = Math.floor(v[0]) + ',' + Math.floor(v[1]); (G.get(k) || G.set(k, []).get(k)).push(v); } return G; };
const cerca = (G, i, r) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const v of G.get((Math.floor(i.x) + dx) + ',' + (Math.floor(i.y) + dy)) || []) if (Math.hypot(v[0] - i.x, v[1] - i.y) < r) return true; return false; };

test('VEG-05: con rocas del cordón en la fusión, ningún árbol a ≤ 40 m del camino queda sin geometría', async () => {
  await B.cargarCatalogo(); assert.ok(B.listo());
  const T = terreno(1600, 0);
  const tr = await Core.buildTrees({ ...T, base: 3, maxTrees: 60000, logs: false, seed: 7, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55, spacingAt: () => 9, kindAt: () => 1 });
  const arboles = tr.bibInstancias.filter(i => i.tipo !== 'L_CAI' && i.dr <= 40);
  assert.ok(arboles.length > 600, 'hay más de 400 árboles cerca (el tope se alcanza): ' + arboles.length);
  // rocas BIB al pie del cordón, como las de buildRocks (dr 5–8 m): entran a la fusión antes que muchos árboles
  const rocas = []; for (let k = 0; k < 300; k++) rocas.push({ x: k * 5, y: 4, z: 0, tipo: 'P2_canto_redondeado', variante: 1, escala: 1, giro: 0, dr: 5 + (k % 30) / 10 });
  const R = { bibInstancias: rocas.concat(tr.bibInstancias) }; // mismo orden que S.result en app.js: rocas primero
  const F = await B.instanciasAMallas(R, { fullDist: 40, fullMax: 400 });
  const bib = indice(F.meshes, /^BIB_BARK/, 0.3), proc = indice(tr.meshes, /^TREES_(A0b|B1b|C2)/, 0);
  const sinGeo = arboles.filter(i => !cerca(bib, i, 1) && !cerca(proc, i, 1));
  assert.equal(sinGeo.length, 0, `${sinGeo.length} árboles sin geometría (ni biblioteca ni procedural), p. ej. ${JSON.stringify(sinGeo[0])}`);
  assert.ok(F.meshes.some(m => m.mat === 'rock'), 'las rocas siguen en la fusión');
  // los que la biblioteca reemplaza son exactamente los que buildTrees no dibujó
  const full = tr.bibInstancias.filter(i => i.full === 1);
  assert.equal(full.length, 400);
  assert.ok(full.every(i => !cerca(proc, i, 0.05)), 'ningún árbol marcado tiene además su versión procedural');
});

test('VEG-05: instancias sin marca (llamadas viejas): los árboles tienen su tope propio, separado de rocas y troncos', async () => {
  const inst = [];
  for (let k = 0; k < 50; k++) inst.push({ x: k * 3, y: 3, z: 0, tipo: 'P4_piedra_partida', variante: 1, escala: 1, giro: 0, dr: 1 });
  for (let k = 0; k < 10; k++) inst.push({ x: k * 3, y: 30, z: 0, tipo: 'L_REN', variante: 2002, escala: 1, giro: 0, dr: 20 + k });
  const F = await B.instanciasAMallas({ bibInstancias: inst }, { fullDist: 40, fullMax: 5, otrosMax: 50 });
  assert.equal(F.fusionadas, 55, '5 árboles (su tope) + 50 rocas (el suyo)');
  const bark = indice(F.meshes, /^BIB_BARK/, 0.3);
  assert.deepEqual(inst.filter(i => i.tipo === 'L_REN').map(i => cerca(bark, i, 1)), [true, true, true, true, true, false, false, false, false, false], 'los 5 más cercanos');
});

const TL = 600; // límite de prueba (Tierra del Fuego ≈ 600–650 m según SIDECAT.treeline)
async function bosqueEnLadera(treeline) {
  const T = terreno(1600, 0.5); // de 0 a 800 m
  return Core.buildTrees({ ...T, base: 3, maxTrees: 200000, logs: false, seed: 3, spacingAt: () => 3.6, kindAt: () => 1, treeline });
}
test('VEG-01: arriba del límite del bosque no hay árboles; en la franja, menos, más bajos y achaparrados', async () => {
  const tr = await bosqueEnLadera({ tl: TL, h0: 0 }), I = tr.bibInstancias.filter(i => i.tipo !== 'L_CAI');
  assert.ok(Math.max(...I.map(i => i.z)) <= TL + 60 + 1, 'nada por encima del límite + ruido (60 m)');
  assert.ok(tr.nSobreLimite > 0 && tr.nFranja > 0);
  const banda = (a, b) => I.filter(i => i.z >= a && i.z < b), zTop = Math.max(...I.map(i => i.z));
  assert.ok(zTop > TL - 60, 'el bosque llega hasta cerca del límite: ' + zTop);
  const abajo = banda(200, 440), cerca = banda(zTop - 40, zTop + 1); // los 40 m más altos del bosque
  const dens = (L, a) => L.length / a;
  assert.ok(dens(cerca, 40) < 0.6 * dens(abajo, 240), `más ralos junto al límite (${dens(cerca, 40).toFixed(1)} contra ${dens(abajo, 240).toFixed(1)} por m de desnivel)`);
  const escMedia = L => L.reduce((a, i) => a + i.escala, 0) / L.length;
  assert.ok(escMedia(cerca.filter(i => i.tipo === 'L_REN')) < 0.8 * escMedia(abajo.filter(i => i.tipo === 'L_REN')), 'más bajos');
  const nire = L => L.filter(i => i.tipo === 'NIRE').length / L.length;
  assert.ok(nire(banda(zTop - 25, zTop + 1)) > nire(abajo) + 0.12, 'pegado al límite, más forma de arbusto (lenga achaparrada)');
  // geometría procedural: ningún tronco de árbol alto por encima del límite
  const alto = tr.meshes.filter(m => /^TREES_(A0b|B1b)/.test(m.name)).some(m => m.v.some(v => v[2] > TL + 60 + 30));
  assert.ok(!alto);
});

test('VEG-01: sin la opción (proyectos guardados antes) el bosque es idéntico y sube por encima del límite', async () => {
  const sin = await bosqueEnLadera(undefined), lejos = await bosqueEnLadera({ tl: 1e6, h0: 0 });
  assert.ok(Math.max(...sin.bibInstancias.map(i => i.z)) > 700, 'sin límite hay árboles arriba de 700 m');
  assert.equal(JSON.stringify(sin.bibInstancias), JSON.stringify(lejos.bibInstancias));
  assert.deepEqual(sin.meshes.map(m => m.v.length), lejos.meshes.map(m => m.v.length));
  assert.equal(sin.nSobreLimite, 0); assert.equal(sin.nFranja, 0);
});

test('VEG-01: la app pasa el límite (SIDECAT.treeline) solo en proyectos nuevos (patronesV2)', () => {
  const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  const i = app.indexOf('const SIDECAT = {'), SIDECAT = new Function(app.slice(i, app.indexOf('\n};', i) + 3) + '\nreturn SIDECAT;')();
  const l = app.slice(app.indexOf('      treeline: S.patronesV2'), app.indexOf('\n', app.indexOf('      treeline: S.patronesV2'))).trim().replace(/,$/, '');
  const opcion = new Function('S', 'B', 'SIDECAT', `return ({ ${l} }).treeline;`);
  const Bu = { lat0: -54.8, h0: 120 };
  assert.equal(opcion({ patronesV2: false }, Bu, SIDECAT), null, 'proyecto viejo: sin límite');
  const n = opcion({ patronesV2: true }, Bu, SIDECAT);
  assert.ok(n && n.tl > 550 && n.tl < 700 && n.h0 === 120, JSON.stringify(n));
  assert.ok(opcion({}, Bu, SIDECAT), 'S.patronesV2 sin definir (pista nueva): con límite');
});
