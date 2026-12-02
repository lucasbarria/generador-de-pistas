// Diagnóstico de los PNG *_ao_rough_h del preset. Solo mide píxeles y compara con el
// manifiesto: no interpreta canales, no crea slots AO/roughness/metalness y no afirma PBR.
(function (root) {
  'use strict';

  const api = {};

  function aoRoughSample(cv) {
    const ctx = cv && cv.getContext && cv.getContext('2d');
    if (!ctx || !cv.width || !cv.height) return null;
    let d;
    try { d = ctx.getImageData(0, 0, cv.width, cv.height).data; }
    catch (e) { return null; }
    const step = Math.max(1, Math.floor(Math.sqrt(cv.width * cv.height / 32768)));
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = 0; y < cv.height; y += step) for (let x = 0; x < cv.width; x += step) {
      const i = (y * cv.width + x) * 4;
      for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      n++;
    }
    if (!n) return null;
    return { samples: n, mean: sum.map(v => Math.round(v / n * 100) / 100) };
  }

  // La UI registra los ítems del preset como *.dds aunque el blob leído sea *.png.
  // Aceptar ambas extensiones evita que el diagnóstico se salte justo en la carga real.
  function aoDiagnosticItems(got) {
    return (Array.isArray(got) ? got : []).filter(it => /_ao_rough_h\.(png|dds)$/i.test(String(it && it.name || '')))
      .map(it => ({
        name: String(it.name),
        sourceName: it.sourceName || String(it.name).replace(/\.dds$/i, '.png'),
        cv: it.cv,
      }));
  }

  function reportAoRoughH(got, manifest, log) {
    const items = aoDiagnosticItems(got);
    if (!items.length) return { items: [], measured: [], ok: false, status: 'no-items', text: '' };
    const m = manifest || {}, meta = m.semantics || {};
    const measured = items.map(it => {
      const s = aoRoughSample(it.cv);
      const file = (Array.isArray(m.files) ? m.files : []).find(f => f && f.file === it.sourceName);
      const match = !!(s && file && s.mean.every((v, i) => Math.abs(v - ((file.channels[i] && file.channels[i].mean) || 0)) <= 4));
      return { name: it.name, sourceName: it.sourceName, samples: s ? s.samples : 0, mean: s ? s.mean : null, match };
    });
    const ok = measured.every(x => x.match);
    const status = meta.status || 'unknown';
    const text = `Mapas *_ao_rough_h: ${measured.length} archivo(s) leídos y medidos (${measured[0].samples} muestras por archivo); coinciden con el manifiesto: ${ok ? 'sí' : 'no, revisar'}. Semántica de canales: ${status}. NO se usan como AO/rugosidad/altura: no hay contrato verificado ni slots AC comprobados.`;
    if (typeof log === 'function') log(text, ok ? '' : 'warn');
    return { items, measured, ok, status, text };
  }

  Object.assign(api, { aoRoughSample, aoDiagnosticItems, reportAoRoughH });
  root.Reconstruction = Object.assign(root.Reconstruction || {}, api);
  root.Recon = root.Reconstruction;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
