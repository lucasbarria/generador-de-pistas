// Pipeline general de ingesta: evidencia de un tramo real -> proyecto normalizado.
// Sin datos específicos de ningún piloto: todo se parametriza por CLI.
// Reutiliza los módulos reales (formats.js, model.js, evidence.js, geotiff.js).
//
// Uso:
//   node tools/ingest_real_track.js \
//     --name "Nombre del tramo" \
//     --track <ruta.gpx|kml|geojson> [--track <otro>] \
//     [--track-select longest|first] \
//     [--photos <photo_points.geojson>] \
//     [--dem <tile.tif> ...] \
//     --out <proyecto.json>
//
// Reglas (Fase 2.2):
//  - El eje del GPS es evidenced 'measured' y habilita sólamente geometría del eje.
//  - NO interpola huecos, NO une tracks, NO corregé velocidades anómalas.
//  - Fotos/EXIF y observaciones NUNCA habilitan geometría ni elevación (P1).
//  - DEM se registra como 'raster' con suitableForRoadDetail=false (restricción dura, P3).

'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const M = require(path.join(ROOT, 'src/recon/model.js'));
const F = require(path.join(ROOT, 'src/recon/formats.js'));
const E = require(path.join(ROOT, 'src/recon/evidence.js'));
const G = require(path.join(ROOT, 'src/recon/geotiff.js'));

function args(argv) {
  const o = { tracks: [], dems: [], trackSelect: 'longest' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name') o.name = argv[++i];
    else if (a === '--track') o.tracks.push(argv[++i]);
    else if (a === '--photos') o.photos = argv[++i];
    else if (a === '--dem') o.dems.push(argv[++i]);
    else if (a === '--track-select') o.trackSelect = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--actor') o.actor = argv[++i];
    else throw new Error('Argumento desconocido: ' + a);
  }
  if (!o.name) throw new Error('Falta --name');
  if (!o.tracks.length) throw new Error('Falta al menos un --track');
  if (!o.out) throw new Error('Falta --out');
  return o;
}

async function sha256(bytes) {
  return M.sha256Bytes(bytes, crypto.webcrypto && crypto.webcrypto.subtle);
}

// Analiza un track en bruto SIN modificarlo: duplicados, saltos, huecos, velocidades.
function trackQuality(points) {
  const dup = [], jumps = [], gaps = [], speeds = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = M.haversine(a, b);
    let dt = null;
    if (a.time && b.time) {
      const ta = Date.parse(a.time), tb = Date.parse(b.time);
      if (Number.isFinite(ta) && Number.isFinite(tb)) dt = (tb - ta) / 1000;
    }
    if (d === 0) dup.push(i);
    if (d > 300) jumps.push({ index: i, meters: d });
    if (dt !== null && dt > 60) gaps.push({ index: i, seconds: dt });
    if (dt !== null && dt > 0) speeds.push({ index: i, kmh: (d / dt) * 3.6 });
  }
  return {
    pointCount: points.length,
    duplicates: dup.length,
    jumpsOver300m: jumps,
    gapsOver60s: gaps,
    maxSpeedKmh: speeds.length ? Math.max(...speeds.map(s => s.kmh)) : null,
    anomalousSpeedSamples: speeds.filter(s => s.kmh > 120).length,
  };
}

async function ingestTrackFile(file, actor) {
  const bytes = fs.readFileSync(file);
  const integrity = await sha256(bytes);
  const parsed = F.parseRouteText(bytes.toString('utf8'), path.basename(file));
  return { file, bytes: bytes.length, integrity, parsed, actor };
}

function pickRoute(parsed, mode) {
  if (!parsed.routes.length) throw new Error('Sin rutas en ' + (parsed.filename || 'archivo'));
  if (mode === 'first') return parsed.routes[0];
  return parsed.routes.reduce((a, b) => (b.points.length > a.points.length ? b : a));
}

async function main() {
  const o = args(process.argv.slice(2));
  const project = M.blankProject({ name: o.name });
  const actor = o.actor || 'pipeline:ingest_real_track';

  const ingested = [];
  for (const file of o.tracks) ingested.push(await ingestTrackFile(file, actor));

  // Un eje por archivo; --track-select elige la ruta principal de cada archivo.
  // NO se unen tracks de archivos distintos (regla del piloto generalizeada).
  const chosen = ingested.map(g => ({ g, route: pickRoute(g.parsed, o.trackSelect) }));
  if (!o.multiAxis && chosen.length > 1) {
    // Por defecto se usa el primer archivo como eje rector; los demás quedan como
    // evidencia registrada, nunca soldados al eje.
    project.__note = 'Múltiples tracks ingestados; se usa el primero como eje y el resto como evidencia separada.';
  }
  const primary = chosen[0];

  const quality = trackQuality(primary.route.points);
  const src = {
    kind: 'track-file',
    label: 'Eje GPS importado',
    filename: path.basename(primary.g.file),
    provenance: M.PROVENANCE.MEASURED,
    retrievedAt: new Date().toISOString(),
    integrity: primary.g.integrity,
    format: primary.g.parsed.format,
  };
  M.setRoute(project, primary.route.points.map(p => Object.assign({}, p, {
    lat: p.lat, lon: p.lon, ele: p.ele, time: p.time,
    provenance: M.PROVENANCE.MEASURED,
  })), src);

  const bbox = M.bbox(primary.route.points);
  project.stage.anchor = primary.route.points.length ? {
    lat: primary.route.points[0].lat, lon: primary.route.points[0].lon,
    provenance: M.PROVENANCE.MEASURED, confidence: M.DEFAULT_CONFIDENCE.measured,
    source: Object.assign({}, src),
  } : null;
  project.stage.bbox = bbox;

  // Evidencia de cada track (uno por archivo), con límites explícitos.
  for (const c of chosen) {
    const q = trackQuality(c.route.points);
    E.upsertEvidenceItem(project, {
      id: 'ev:track:' + c.g.integrity.sha256.slice(0, 12),
      kind: 'track',
      mediaType: 'application/gpx+xml',
      provenance: M.PROVENANCE.MEASURED,
      confidence: M.DEFAULT_CONFIDENCE.measured,
      source: {
        kind: 'file-local', id: path.basename(c.g.file), url: null,
        license: null, attribution: null, retrievedAt: src.retrievedAt,
        format: c.g.parsed.format,
      },
      integrity: c.g.integrity,
      footprint: {
        geometry: 'LineString',
        coordinates: c.route.points.map(p => [p.lon, p.lat]),
        crs: 'EPSG:4326', accuracyMeters: null, basis: 'gpx-track',
      },
      quality: q,
      constraints: {
        mayDriveGeometry: c === primary,
        mayDriveElevation: false,
        mayDriveMaterial: false,
        note: 'El eje GPS mide la posición recorrida; no define sección de calzada, material ni vegetación. Los saltos/huecos/velocidades anómalas se declaran, no se corrigen.',
      },
    });
  }

  // Fotos: posiciones EXIF derivadas, sin generar geometría (P1).
  if (o.photos) {
    const geo = JSON.parse(fs.readFileSync(o.photos, 'utf8'));
    const r = E.importPhotoPoints(project, geo, { actor });
    project.__photoImport = { imported: r.imported, skipped: r.skipped };
  }

  // DEM: cada tile como raster con gating duro para detalle de calzada (P3).
  const demInfo = [];
  for (const tif of o.dems) {
    const bytes = fs.readFileSync(tif);
    const integrity = await sha256(bytes);
    let info;
    try {
      const h = await G.openGeoTIFF(bytes, { filename: path.basename(tif) });
      info = {
        rasterId: h.id || null,
        crs: h.crs || null,
        resolutionMeters: h.resolutionMeters ?? null,
        nodata: h.nodata ?? null,
        quality: h.quality || null,
      };
    } catch (e) {
      info = { error: e.message };
    }
    E.upsertEvidenceItem(project, {
      id: 'ev:raster:' + integrity.sha256.slice(0, 12),
      kind: 'raster',
      mediaType: 'image/tiff',
      provenance: M.PROVENANCE.MEASURED,
      source: { kind: 'file-local', id: path.basename(tif), url: null, license: null, attribution: null, retrievedAt: src.retrievedAt },
      integrity,
      layer: 'geographic-base',
      raster: info,
      suitableForRoadDetail: false,
      constraints: {
        mayDriveGeometry: false, mayDriveElevation: false, mayDriveMaterial: false,
        note: 'Modelo de terreno regional: apto como base geográfica, NO como detalle de calzada (cunetas, roderas, peralte).',
      },
    });
    demInfo.push({ file: tif, sha256: integrity.sha256, info });
  }

  const normalized = E.normalizeProjectWithEvidence(project);
  const validation = {
    project: M.validateProject(normalized),
    evidence: E.validateEvidence(normalized),
    summary: {
      routePoints: normalized.route.points.length,
      lengthMeters: normalized.route.lengthMeters,
      quality,
      bbox,
      evidence: E.summaryEvidence(normalized),
      demTiles: demInfo,
    },
  };
  normalized.validation = {
    state: validation.project.length || validation.evidence.length ? 'issues' : 'not-run',
    checkedAt: new Date().toISOString(),
    issues: validation.project.concat(validation.evidence.map(i => (i.message || String(i)))),
    pipelineReport: validation,
  };

  fs.writeFileSync(o.out, JSON.stringify(normalized, null, 2));
  console.log(JSON.stringify({
    out: path.resolve(o.out),
    name: o.name,
    routePoints: normalized.route.points.length,
    lengthKm: +(normalized.route.lengthMeters / 1000).toFixed(3),
    tracksIngested: ingested.length,
    photos: project.__photoImport || null,
    demTiles: demInfo.length,
    validationIssues: normalized.validation.issues,
  }, null, 2));
}

main().catch(e => { console.error(e.stack || e.message); process.exit(1); });
