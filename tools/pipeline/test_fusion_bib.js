// Prueba offline de la FUSIÓN OBJ→mallas (Tarea B) con los OBJ reales de Claude.
// Uso: node tools/pipeline/test_fusion_bib.js
// Sirve docs/ por HTTP local para que bytesDe() (fetch BASE_ORIGEN) funcione en node.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  // servidor estático mínimo de ROOT (para fetch('docs/arboles/claude_v1/...'))
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.obj': 'text/plain', '.mtl': 'text/plain' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  // BASE_ORIGEN es relativa: parchear globalThis.fetch para resolverla contra el server
  const fetchReal = globalThis.fetch;
  globalThis.fetch = (u, opt) => fetchReal(new URL(u, `http://127.0.0.1:${port}/`).href, opt);

  const BIB = require(path.join(ROOT, 'src', 'biblioteca.js'));
  await BIB.cargarCatalogo();
  console.log('catalogo:', BIB.fuente(), 'listo:', BIB.listo());

  // instancia sintética cerca del camino con cada tipo
  const inst = [];
  const rng = BIB.rngDe(4242);
  for (const tipo of ['L_REN', 'L_ADU', 'NIRE', 'ARB', 'L_CAI']) {
    const s = BIB.sortearArbol(tipo, rng);
    inst.push({ x: 1140, y: -330, z: 4.3, tipo, variante: s.variante, escala: s.escala, giro: s.giro, dr: 5 });
  }
  const roca = BIB.sortearRoca(rng, 'cordón');
  inst.push({ x: 1141, y: -329, z: 4.3, tipo: roca.tipo, variante: roca.variante, escala: roca.escala, giro: roca.giro, dr: 6 });
  const tramo = { bibInstancias: inst };

  const rep = await BIB.instanciasAMallas(tramo, { fullDist: 40, fullMax: 400 });
  console.log('fusionadas:', rep.fusionadas, 'lejos:', rep.lejos, 'faltantes:', rep.faltantes);
  let totV = 0, totF = 0;
  for (const m of rep.meshes) {
    totV += m.v.length; totF += m.f.length;
    // sanity: índices dentro de rango, sin NaN
    let bad = 0;
    for (const f of m.f) for (const ix of f) if (!(ix >= 0 && ix < m.v.length)) bad++;
    for (const v of m.v) if (!isFinite(v[0]) || !isFinite(v[1]) || !isFinite(v[2])) bad++;
    console.log(' ', m.name, 'mat', m.mat, 'v', m.v.length, 'f', m.f.length, 'blocks', (m.blocks || []).length, bad ? 'INDICES/F NaN: ' + bad : 'OK');
  }
  console.log('TOTAL v', totV, 'f', totF);
  server.close();
  const ok = rep.fusionadas >= 5 && !rep.faltantes.length && rep.meshes.length >= 2 && totF > 1000;
  console.log(ok ? 'FUSION OK' : 'FUSION FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch(e => { console.error('ERROR', e); process.exit(1); });
