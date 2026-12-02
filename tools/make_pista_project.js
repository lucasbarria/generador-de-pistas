// Convierte un proyecto normalizado (salida de ingest_real_track.js) en el wrapper
// .pista.json que loadProject() espera en src/app.js, llenando además los waypoints
// legacy para que generate() vea el recorrido. Sin datos específicos de ningún piloto.
//
// Uso: node tools/make_pista_project.js --in <proyecto.json> --out <nombre.pista.json>

'use strict';
const fs = require('fs');
const path = require('path');

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--in') o.in = argv[++i];
    else if (argv[i] === '--out') o.out = argv[++i];
    else throw new Error('Argumento desconocido: ' + argv[i]);
  }
  if (!o.in || !o.out) throw new Error('Faltan --in y --out');
  return o;
}

function main() {
  const o = args(process.argv.slice(2));
  const recon = JSON.parse(fs.readFileSync(o.in, 'utf8'));
  const pts = recon.route.points;
  if (!pts || pts.length < 2) throw new Error('El proyecto no tiene eje con al menos 2 puntos.');

  // Waypoints legacy: S.wps (lat,lng). Se conservan TODOS los puntos sin redondear,
  // porque el eje GPS es la evidencia primaria y no se interpola ni se filtra aquí.
  const wps = pts.map(p => [p.lat, p.lon]);
  // pick.path con claves "f:lat,lon" para que traceMode pick pueda reconstruir si hiciera falta.
  const pathKeys = wps.map(([lat, lon]) => 'f:' + lat + ',' + lon);

  const inputs = {
    tname: recon.name || 'Pista importada',
    closed: false,
    withSrc: false,
    withRBR: false,
    invertSpawn: false,
    valOk: false,
    mode: 'route',
  };

  const st = {
    v: 1,
    app: 'generador-de-pistas',
    saved: new Date().toISOString(),
    mode: 'route',
    inputs,
    pick: { path: pathKeys, steps: [], virtual: [] },
    wps,
    edits: [],
    gps: null,
    rect: null,
    spawn: null,
    side: [],
    placed: [],
    recon,
    view: recon.stage && recon.stage.anchor ?
      [recon.stage.anchor.lat, recon.stage.anchor.lon, 13] : null,
  };

  fs.writeFileSync(o.out, JSON.stringify(st));
  console.log(JSON.stringify({
    out: path.resolve(o.out),
    app: st.app,
    waypoints: wps.length,
    name: inputs.tname,
    lengthMeters: recon.route.lengthMeters,
    note: 'Cargar con #openProj o loadProject(st); luego clic #gen y #zipBtn, y segundo clic en #dl.',
  }, null, 2));
}

try { main(); } catch (e) { console.error(e.stack || e.message); process.exit(1); }
