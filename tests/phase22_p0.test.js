// Fase 2.2 · P0 — cimientos de trazabilidad de evidencia.
// DATOS SINTÉTICOS: ningún dato de este archivo es evidencia real del Parque Nacional
// ni de otro tramo; los vectores SHA-256 son estándar publicados. Sin red ni binarios de usuario.
const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

const M = require('../src/recon/model.js');
const E = require('../src/recon/evidence.js');
const A = require('../src/recon/assist.js');

const SHA_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const HASH_OK = 'a'.repeat(64);

function savedProject() {
  const p = M.blankProject({ name: 'SYNTHETIC TEST DATA · P0' });
  p.evidenceSchemaVersion = 2;
  p.evidence = {
    config: { allowedLicenses: [] },
    reviews: [{
      id: 'review:p0', status: 'approved', photoId: 'photo:p0',
      author: 'Revisor sintético', license: 'CC0', reviewedAt: '2026-11-21T00:00:00Z',
      materialClass: 'ripio', sector: { d0: 10, d1: 20 },
      visualVerifiedRequested: false, visualVerifiedApplied: false, photoVisualVerified: false,
    }],
    materials: [{ materialClass: 'ripio', provenance: 'observed', textureDerivation: 'none-reviewed-assignment', generatedTextures: 0 }],
    vegetation: [{ type: 'estimated', species: null, density: 0.3, patchiness: 0.6 }],
    updatedAt: '2026-11-21T00:00:00Z',
  };
  return p;
}

test('T1: normalizeProject aislado conserva evidence (brecha C1 cerrada)', () => {
  const saved = JSON.parse(JSON.stringify(savedProject()));
  const p = M.normalizeProject(saved);

  assert.ok(p.evidence, 'normalizeProject() no debe descartar evidence');
  assert.equal(p.evidence.reviews.length, 1);
  const r = p.evidence.reviews[0];
  assert.equal(r.author, 'Revisor sintético');
  assert.equal(r.license, 'CC0');
  assert.deepEqual(r.sector, { d0: 10, d1: 20 });
  assert.equal(r.photoVisualVerified, false);
});

test('T2: roundtrip completo conserva revisiones, materiales, vegetación y evidenceSchemaVersion', () => {
  const saved = JSON.parse(JSON.stringify(savedProject()));
  const p = E.normalizeProjectWithEvidence(saved);

  assert.equal(p.evidenceSchemaVersion, 2);
  assert.equal(p.evidence.reviews.length, 1);
  assert.equal(p.evidence.reviews[0].materialClass, 'ripio');
  assert.equal(p.evidence.materials.length, 1);
  assert.equal(p.evidence.materials[0].provenance, 'observed');
  assert.equal(p.evidence.vegetation.length, 1);
  assert.equal(p.evidence.vegetation[0].type, 'estimated');
});

test('T3: compatibilidad con proyectos antiguos y con versión futura', () => {
  const legacy = E.normalizeProjectWithEvidence({ schema: 'recon-project', version: 1, name: 'SYNTHETIC TEST DATA · legacy' });
  assert.equal(legacy.version, 1);
  assert.deepEqual(E.validateEvidence(legacy), []);
  assert.equal(legacy.evidenceSchemaVersion, undefined, 'no inventar versión de subesquema');
  assert.throws(() => M.normalizeProject({ schema: 'recon-project', version: 2 }), /más nuevo/i);

  const p = M.blankProject();
  M.setRoute(p, [[-54.6, -67.2], [-54.61, -67.2]], {
    kind: 'gpx-file', provenance: M.PROVENANCE.MEASURED,
  });
  const changed = M.syncRouteFromLegacy(p, { routeGeom: [[-54.6, -67.2], [-54.61, -67.2]] });
  assert.equal(changed, false);
  assert.equal(p.route.points[0].provenance, M.PROVENANCE.MEASURED, 'no pisar procedencia al refrescar');
});

test('T4: taxonomía canónica con seis valores, etiqueta y confianza finita', () => {
  const ids = ['measured', 'observed', 'calculated', 'estimated', 'procedural', 'unknown'];
  for (const id of ids) {
    assert.equal(M.PROVENANCE[id.toUpperCase()], id, 'falta el identificador ' + id);
    assert.ok(Object.values(M.PROVENANCE).includes(id));
    assert.ok(M.PROVENANCE_LABEL[id] && M.PROVENANCE_LABEL[id].length > 0, 'falta etiqueta de ' + id);
    assert.ok(Number.isFinite(M.DEFAULT_CONFIDENCE[id]), 'falta confianza finita de ' + id);
    assert.ok(M.DEFAULT_CONFIDENCE[id] >= 0 && M.DEFAULT_CONFIDENCE[id] <= 1);
    const pt = M.normalizePoint({ lat: -54.6, lon: -67.2, provenance: id });
    assert.equal(pt.provenance, id);
    assert.ok(Number.isFinite(pt.confidence), 'confidence NaN para ' + id);
  }
  assert.equal(M.PROVENANCE.GENERATED, 'generated', 'generated se conserva como alias legacy');
  assert.ok(Number.isFinite(M.DEFAULT_CONFIDENCE.generated));
  const arbitrary = M.normalizePoint({ lat: -54.6, lon: -67.2, provenance: 'inventado' });
  assert.equal(arbitrary.provenance, M.PROVENANCE.ESTIMATED, 'un valor arbitrario degrada a estimated');
});

test('T5: no-promoción — la revisión nunca emite measured y visualVerified sigue explícito', () => {
  const p = M.blankProject();
  const photo = M.addPhoto(p, {
    id: 'commons:p0', provider: 'commons', url: 'https://upload.test/p0.jpg',
    lat: -54.6, lon: -67.2, license: 'CC0', author: 'A', visualVerified: false,
  });
  const rev = E.reviewPhoto(p, photo.id, {
    approved: true, materialClass: 'ripio', materialProvenance: 'measured',
    reviewer: 'Lucas', sector: { d0: 0, d1: 10 },
  });

  assert.equal(rev.provenance, M.PROVENANCE.OBSERVED);
  assert.equal(rev.materialProvenance, M.PROVENANCE.OBSERVED, 'materialProvenance measured se normaliza a observed');
  assert.equal(rev.visualVerifiedRequested, false);
  assert.equal(rev.visualVerifiedApplied, false);
  assert.equal(photo.visualVerified, false);
});

test('T6: OSM se cita como observed en el asistente, con severidad sin cambios', () => {
  assert.equal(A.normalizeEvidenceType('osm', 'measured'), 'observed');
  assert.equal(A.normalizeEvidenceType('gpx', 'estimated'), 'measured');
  assert.equal(A.normalizeEvidenceType('calculated', 'estimated'), 'calculated');
  assert.equal(A.normalizeEvidenceType('procedural', 'estimated'), 'procedural');
  assert.equal(A.normalizeEvidenceType('unknown', 'estimated'), 'unknown');
  assert.equal(A.normalizeEvidenceType('generated', 'estimated'), 'procedural');
  for (const id of ['measured', 'observed', 'calculated', 'estimated', 'procedural', 'unknown']) {
    assert.ok(A.EVIDENCE_TYPES.includes(id), 'EVIDENCE_TYPES no incluye ' + id);
    assert.ok(Number.isFinite(A.CONFIDENCE ? A.CONFIDENCE[id] : 1) || A.CONFIDENCE === undefined);
  }

  const project = M.blankProject({ name: 'SYNTHETIC TEST DATA · OSM' });
  const issues = A.detectIssues(project, project.route, {
    vegetation: [{ d0: 0, d1: 100, mode: 'procedural', value: 'grass', provenance: 'estimated', ref: 'SYNTH-veg' }],
    osm: [{ d0: 10, d1: 90, cover: 'forest', ref: 'SYNTH-osm' }],
  });
  const mismatch = issues.find(i => i.kind === 'vegetation-mismatch');
  assert.ok(mismatch, 'debe detectarse el desajuste sintético');
  assert.equal(mismatch.severity, 'high', 'la severidad OSM no se toca en P0');
  const cited = mismatch.evidence.find(e => e.ref === 'SYNTH-osm');
  assert.equal(cited.type, 'observed', 'una etiqueta OSM no es una medición');
});

test('T7: helper SHA-256 inyectable — vector estándar y degradación sin crypto', async () => {
  assert.equal(typeof M.sha256Bytes, 'function');
  const bytes = new Uint8Array([97, 98, 99]);

  const ok = await M.sha256Bytes(bytes, webcrypto.subtle);
  assert.equal(ok.status, 'ok');
  assert.equal(ok.sha256, SHA_ABC);
  assert.equal(ok.byteLength, 3);
  assert.equal(ok.algorithm, 'SHA-256');
  assert.match(ok.sha256, /^[0-9a-f]{64}$/);

  const fromBuffer = await M.sha256Bytes(bytes.buffer, webcrypto.subtle);
  assert.equal(fromBuffer.sha256, SHA_ABC);

  const unavailable = await M.sha256Bytes(bytes, undefined);
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.sha256, null, 'sin crypto no se inventa hash');
  assert.equal(unavailable.byteLength, 3);
});

test('T8: integrity de GPS, raster y foto remota sobrevive a guardar/cargar', () => {
  const p = M.blankProject();
  const gpsIntegrity = { sha256: HASH_OK, byteLength: 100, algorithm: 'SHA-256', status: 'ok' };
  M.setRoute(p, [[-54.6, -67.2], [-54.61, -67.2]], {
    kind: 'gpx-file', provenance: M.PROVENANCE.MEASURED, integrity: gpsIntegrity,
  });
  p.elevation.rasters = [{ id: 'gt-synthetic', integrity: { sha256: 'b'.repeat(64), status: 'ok' } }];
  M.addPhoto(p, {
    id: 'commons:remote', provider: 'commons', url: 'https://upload.test/remote.jpg',
    integrity: { sha256: null, status: 'remote-unhashed', sourceUrl: 'https://upload.test/remote.jpg' },
  });

  const loaded = E.normalizeProjectWithEvidence(JSON.parse(JSON.stringify(p)));
  assert.equal(loaded.route.source.integrity.sha256, HASH_OK);
  assert.equal(loaded.route.source.integrity.byteLength, 100);
  assert.equal(loaded.elevation.rasters[0].integrity.sha256, 'b'.repeat(64));
  assert.equal(loaded.photos[0].integrity.status, 'remote-unhashed');
  assert.equal(loaded.photos[0].integrity.sha256, null);
});

test('T9: resumen de evidencia conserva todas las procedencias y no penaliza procedural declarado', () => {
  const p = M.blankProject();
  E.deriveMaterials(p);
  const s = E.summaryEvidence(p);

  for (const id of ['measured', 'observed', 'calculated', 'estimated', 'procedural', 'generated', 'unknown']) {
    assert.ok(Object.prototype.hasOwnProperty.call(s.materials.byProvenance, id), 'falta conteo de ' + id);
  }
  assert.equal(p.evidence.materials[0].provenance, 'procedural');
  assert.equal(s.materials.byProvenance.procedural, 1, 'el fallback procedural declarado debe contarse');
  for (const id of ['measured', 'observed', 'calculated', 'estimated', 'generated', 'unknown']) {
    assert.equal(s.materials.byProvenance[id], 0);
  }
  assert.deepEqual(E.validateEvidence(p), [], 'un fallback procedural declarado no es un error');
  assert.equal(s.valid, true);
  assert.equal(s.generatedTextures, 0);
});
