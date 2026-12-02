// Fase 2.2 · P1 — fotos con EXIF derivado y observaciones con claims acotados.
// DATOS SINTÉTICOS: no hay aquí coordenadas, fotos ni hashes del piloto real.
// Los vectores SHA-256 son literales de relleno, no evidencia de ningún archivo.
const test = require('node:test');
const assert = require('node:assert/strict');

const M = require('../src/recon/model.js');
const E = require('../src/recon/evidence.js');

const SHA = 'c'.repeat(64);

function syntheticGeojson() {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-67.2, -54.6] },
      properties: {
        file: 'SYNTH_IMG_0001.HEIC',
        utc_time: '2026-11-21T18:00:00Z',
        altitude_m_original: 42.5,
        correlation: 'CONFIRMADA',
        best_track: 'SYNTH-TRACK',
        distance_to_track_m: 0.2,
        sha256: SHA,
      },
    }, {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-67.21, -54.61] },
      properties: { file: 'SYNTH_IMG_0002.HEIC', utc_time: null, correlation: 'PROBABLE', sha256: 'not-a-hash' },
    }],
  };
}

test('P1-1: items, links, policy y evidenceIndex sobreviven a guardar/cargar', () => {
  const p = M.blankProject({ name: 'SYNTHETIC TEST DATA · P1 persistencia' });
  p.evidenceSchemaVersion = 2;
  p.evidence = E.normalizeEvidence({
    items: [{ id: 'ev:synth-1', kind: 'photo', provenance: 'measured', notes: 'SYNTH' }],
    links: [{ from: 'ev:synth-1', to: 'ev:synth-2', type: 'temporal-spatial' }],
    policy: { provenanceRules: { noPromotion: true } },
  });
  p.evidenceIndex = [{ seq: 1, at: '2026-11-21T00:00:00Z', actor: 'user:synth', action: 'ingest', itemId: 'ev:synth-1' }];

  const loaded = E.normalizeProjectWithEvidence(JSON.parse(JSON.stringify(p)));
  assert.equal(loaded.evidenceSchemaVersion, 2);
  assert.equal(loaded.evidence.items.length, 1);
  assert.equal(loaded.evidence.items[0].notes, 'SYNTH');
  assert.equal(loaded.evidence.links.length, 1);
  assert.equal(loaded.evidence.policy.provenanceRules.noPromotion, true);
  assert.equal(loaded.evidenceIndex[0].itemId, 'ev:synth-1');

  const legacy = E.normalizeProjectWithEvidence({ schema: 'recon-project', version: 1, name: 'SYNTH legacy' });
  assert.deepEqual(legacy.evidence.items, []);
  assert.deepEqual(legacy.evidence.links, []);
  assert.equal(legacy.evidenceIndex, undefined);
});

test('P1-2: upsertEvidenceItem aplica defaults y fuerza límites en fotos', () => {
  const p = M.blankProject();
  const item = E.upsertEvidenceItem(p, {
    id: 'ev:synth-photo', kind: 'photo', provenance: 'measured',
    constraints: { mayDriveGeometry: true, mayDriveElevation: true },
    footprint: { geometry: 'Point', coordinates: [-67.2, -54.6], accuracyMeters: 5, basis: 'exif-gps' },
    integrity: { sha256: SHA, byteLength: 10, algorithm: 'SHA-256', originalFilename: 'SYNTH.HEIC' },
  });
  assert.equal(item.constraints.mayDriveGeometry, false);
  assert.equal(item.constraints.mayDriveElevation, false);
  assert.equal(item.footprint.accuracyMeters, 5, 'la precisión declarada se conserva');
  assert.equal(item.integrity.sha256, SHA);
  assert.equal(item.provenance, 'measured');
  assert.equal(p.evidence.items.length, 1);
  assert.ok(Number.isFinite(item.confidence));

  E.upsertEvidenceItem(p, { id: 'ev:synth-photo', kind: 'photo', notes: 'SYNTH actualizado' });
  assert.equal(p.evidence.items.length, 1, 'el id es estable: se reemplaza, no se duplica');
  assert.equal(p.evidence.items[0].notes, 'SYNTH actualizado');
  assert.equal(p.evidenceIndex.length, 2, 'el índice es append-only');

  const unknown = E.upsertEvidenceItem(p, { id: 'ev:synth-raw', provenance: 'inventado' });
  assert.equal(unknown.provenance, 'unknown', 'lo no declarado no se promueve');
});

test('P1-3: importPhotoPoints produce posición medida sin claims de altura/geometría', () => {
  const p = M.blankProject();
  const r = E.importPhotoPoints(p, syntheticGeojson(), { actor: 'user:synth' });

  assert.equal(r.imported, 2);
  assert.equal(r.skipped, 0);
  assert.equal(p.evidence.items.length, 2);
  const a = p.evidence.items.find(i => i.id === 'ev:photo:SYNTH_IMG_0001.HEIC');
  assert.ok(a, 'el id debe ser estable a partir del nombre de archivo');
  assert.equal(a.kind, 'photo');
  assert.equal(a.provenance, 'measured');
  assert.equal(a.source.kind, 'derived-exif-dataset');
  assert.equal(a.integrity.sha256, SHA);
  assert.equal(a.integrity.originalFilename, 'SYNTH_IMG_0001.HEIC');
  assert.deepEqual(a.footprint.coordinates, [-67.2, -54.6]);
  assert.equal(a.footprint.crs, 'EPSG:4326');
  assert.equal(a.footprint.basis, 'exif-gps');
  assert.equal(a.footprint.accuracyMeters, null, 'sin precisión declarada: null, nunca inventada');
  assert.equal(a.exif.gps.altMeters, 42.5);
  assert.equal(a.exif.gps.accuracyMeters, null);
  assert.equal(a.constraints.mayDriveGeometry, false);
  assert.equal(a.constraints.mayDriveElevation, false);
  assert.equal(a.visualVerified, false);

  const b = p.evidence.items.find(i => i.id === 'ev:photo:SYNTH_IMG_0002.HEIC');
  assert.equal(b.integrity.sha256, null, 'un hash inválido no se inventa');
  assert.equal(b.provenance, 'measured', 'la posición sigue siendo EXIF medido; la integridad es desconocida');

  assert.deepEqual(E.claimsOf(p), [], 'una foto jamás genera claims por sí sola');
  assert.deepEqual(E.validateEvidence(p), []);

  const again = E.importPhotoPoints(p, syntheticGeojson(), { actor: 'user:synth' });
  assert.equal(again.skipped, 2, 'reimportar es idempotente por id');
  assert.equal(p.evidence.items.length, 2);
});

test('P1-4: una revisión aprobada genera claim de material/vegetación, nunca de altura', () => {
  const p = M.blankProject();
  const photo = M.addPhoto(p, {
    id: 'commons:synth', provider: 'commons', url: 'https://upload.test/synth.jpg',
    lat: -54.6, lon: -67.2, license: 'CC0', author: 'SYNTH', visualVerified: false,
  });
  E.reviewPhoto(p, photo.id, {
    approved: true, materialClass: 'ripio', reviewer: 'user:synth',
    sector: { d0: 100, d1: 200 }, reviewedAt: '2026-11-21T00:00:00Z',
  });

  const claims = E.claimsOf(p);
  assert.equal(claims.length, 1);
  assert.equal(claims[0].subject, 'material');
  assert.equal(claims[0].value, 'ripio');
  assert.deepEqual(claims[0].mayDrive, ['material']);
  assert.equal(claims[0].provenance, 'observed');
  assert.equal(claims[0].validatedBy, 'user:synth');
  assert.ok(claims[0].evidenceIds.length >= 1);
  assert.equal(photo.visualVerified, false);
  assert.deepEqual(E.validateEvidence(p), []);
});

test('P1-5: addObservation crea evidencia de primera clase con límites explícitos', () => {
  const p = M.blankProject();
  const r = E.addObservation(p, {
    statement: 'SYNTH: ripio compactado en el costado sur.',
    subject: 'material', value: 'ripio', sector: { d0: 0, d1: 100 },
    observer: 'user:synth', statementSectorNote: 'sintético',
  });
  assert.equal(r.item.kind, 'observation');
  assert.equal(r.item.provenance, 'observed');
  assert.equal(r.item.source.kind, 'manual');
  assert.equal(r.item.observer, 'user:synth');
  assert.equal(r.claim.mayDriveGeometry, false);
  assert.equal(r.claim.mayDriveElevation, false);
  assert.deepEqual(r.claim.mayDrive, ['material']);

  assert.throws(() => E.addObservation(p, {
    statement: 'SYNTH: no se decide altura.', subject: 'elevation', value: 123,
    sector: { d0: 0, d1: 100 }, observer: 'user:synth',
  }), /geometr|altura|elevaci/i);
  assert.throws(() => E.addObservation(p, {
    statement: 'SYNTH: no se decide ancho.', subject: 'geometry', value: 6,
    sector: { d0: 0, d1: 100 }, observer: 'user:synth',
  }), /geometr|altura|elevaci/i);
});

test('P1-6: validateEvidence detecta promociones prohibidas y hash local ausente', () => {
  const p = M.blankProject();
  E.upsertEvidenceItem(p, {
    id: 'ev:synth-bad', kind: 'photo', provenance: 'measured',
    source: { kind: 'file-local' },
    integrity: { sha256: null, byteLength: 12, algorithm: 'SHA-256' },
    constraints: { mayDriveGeometry: true },
  });
  E.createClaim(p, {
    subject: 'geometry', value: 'SYNTH ancho 6 m', sector: { d0: 0, d1: 50 },
    evidenceIds: ['ev:synth-bad'], provenance: 'observed', actor: 'user:synth',
  });
  const issues = E.validateEvidence(p);
  assert.ok(issues.some(s => /geometr/i.test(s)), 'foto → geometría debe ser issue');
  assert.ok(issues.some(s => /hash|sha256|integridad/i.test(s)), 'archivo local sin hash debe ser issue');
});

test('P1-7: createClaim conserva derivación y el resumen cuenta ítems y claims', () => {
  const p = M.blankProject();
  E.upsertEvidenceItem(p, { id: 'ev:synth-src', kind: 'observation', provenance: 'observed', notes: 'SYNTH' });
  const claim = E.createClaim(p, {
    subject: 'vegetation', value: 'SYNTH-cobertura', sector: { d0: 10, d1: 20 },
    evidenceIds: ['ev:synth-src'], rule: 'synthetic-rule', actor: 'user:synth',
  });
  assert.deepEqual(claim.evidenceIds, ['ev:synth-src']);
  assert.deepEqual(claim.mayDrive, ['vegetation']);
  assert.equal(claim.rule, 'synthetic-rule');
  assert.equal(claim.provenance, 'observed');
  assert.ok(Number.isFinite(claim.confidence));

  const s = E.summaryEvidence(p);
  assert.equal(s.items.total, 1);
  assert.equal(s.items.byKind.photo, 0);
  assert.equal(s.items.byKind.observation, 1);
  assert.equal(s.claims.total, 1);
  assert.equal(s.claims.bySubject.vegetation, 1);
  assert.deepEqual(E.validateEvidence(p), []);
});

test('P1-8: caso positivo — un track medido SÍ puede alimentar geometría con restricción explícita', () => {
  const p = M.blankProject();
  E.upsertEvidenceItem(p, {
    id: 'ev:synth-track', kind: 'track', provenance: 'measured',
    source: { kind: 'file-local' },
    integrity: { sha256: SHA, byteLength: 100, algorithm: 'SHA-256' },
    footprint: { geometry: 'LineString', coordinates: [[-67.2, -54.6], [-67.21, -54.61]] },
    constraints: { mayDriveGeometry: true, mayDriveElevation: true },
  });
  const claim = E.createClaim(p, {
    subject: 'geometry', value: 'SYNTH eje del track', sector: { d0: 0, d1: 100 },
    evidenceIds: ['ev:synth-track'], actor: 'user:synth',
  });
  assert.deepEqual(claim.mayDrive, ['geometry']);
  assert.equal(claim.validation.state, 'not-run');
  assert.deepEqual(claim.validation.issues, []);
  assert.deepEqual(E.validateEvidence(p), [], 'la medición declarada y permitida no es un issue');
});

test('P1-9: caso negativo — evidencia inexistente o ambigua no promueve a geometría', () => {
  const p = M.blankProject();
  assert.throws(() => E.createClaim(p, {
    subject: 'geometry', value: 'SYNTH', sector: { d0: 0, d1: 10 },
    evidenceIds: ['ev:synth-inexistente'], actor: 'user:synth',
  }), /evidencia inexistente|geometr/i);

  E.upsertEvidenceItem(p, { id: 'ev:synth-ambiguo', kind: 'photo', provenance: 'unknown', notes: 'SYNTH ambiguo' });
  assert.throws(() => E.createClaim(p, {
    subject: 'elevation', value: 99, sector: { d0: 0, d1: 10 },
    evidenceIds: ['ev:synth-ambiguo'], actor: 'user:synth',
  }), /elevaci|altura|geometr/i);
  assert.equal(E.claimsOf(p).length, 0, 'ningún claim inválido queda registrado');
});

test('P1-10: caso ambiguo — foto sin hash conserva procedencia, confianza y limitación tras roundtrip', () => {
  const p = M.blankProject();
  const r = E.importPhotoPoints(p, syntheticGeojson(), { actor: 'user:synth' });
  const photo = p.evidence.items.find(i => i.id === 'ev:photo:SYNTH_IMG_0002.HEIC');
  assert.equal(r.imported, 2);
  assert.equal(photo.integrity.sha256, null);
  assert.equal(photo.integrity.originalFilename, 'SYNTH_IMG_0002.HEIC');
  assert.equal(photo.provenance, 'measured');
  assert.equal(photo.confidence, M.DEFAULT_CONFIDENCE.measured);
  assert.equal(photo.footprint.accuracyMeters, null);
  assert.equal(photo.visualVerified, false);
  assert.equal(photo.constraints.note.length > 0, true, 'la limitación viaja con el dato');

  const loaded = E.normalizeProjectWithEvidence(JSON.parse(JSON.stringify(p)));
  const again = loaded.evidence.items.find(i => i.id === photo.id);
  assert.deepEqual(again.integrity, photo.integrity);
  assert.deepEqual(again.footprint, photo.footprint);
  assert.deepEqual(again.constraints, photo.constraints);
  assert.equal(again.confidence, photo.confidence);
  assert.deepEqual(E.validateEvidence(loaded), []);
});
