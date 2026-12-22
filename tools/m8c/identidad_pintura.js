// M8-C: la pintura por filas de las tiras del camino da EXACTAMENTE lo mismo que pintar la tira entera.
// Abre la app en Chrome (sin red, proyecto sintético de tools/m8/fixtures.js, nunca Parque Nacional), genera, hace ediciones
// del editor por el mismo camino que la interfaz (tools/m8/driver_m8.js) y después de cada una vuelve a pintar ENTERA cada
// tira que el editor repintó y compara color (canvas) y máscara (__raw) byte a byte. También informa las tiras que el editor
// no tocó y que pintadas de nuevo darían otra cosa (lo que ya pasaba antes de M8-C: el rango de tiras es el de la edición).
// --pack: carga texturas sintéticas rg_* en el Pack local (así la tira usa RGLIB.color, como con el preset de Río Grande).
// Uso: flock /tmp/chrome.lock node tools/m8c/identidad_pintura.js --html index.html --km 1.6 [--pack] [--out r.json]
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar } = require('../m8/cdp');
const { proyecto } = require('../m8/fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(__dirname, '..', '..'), HTML = path.resolve(o.html || path.join(ROOT, 'index.html'));
const OPS = (o.ops || 'abrirEditor,lomoCrear,lomoAltura,ancho,superficie,cuneta,huellones,deshacer').split(',');
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
const PACK_JS = `(() => { const mk = (seed, base) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256); let h = seed;
    for (let i = 0; i < im.data.length; i += 4) { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 12345) >>> 0; const n = (h & 255) - 128; im.data[i] = base[0] + n * 0.3; im.data[i + 1] = base[1] + n * 0.3; im.data[i + 2] = base[2] + n * 0.3; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); return c; };
  const R = [['rg_west_dry.dds', 'det_road', [130, 124, 112]], ['rg_east_dry.dds', 'det_road_e', [140, 132, 118]], ['rg_track_compacted.dds', 'det_track', [110, 104, 96]], ['rg_gravel_loose.dds', 'det_loose', [150, 146, 136]],
    ['rg_tire_loose_soil.dds', 'det_dirt', [120, 108, 90]], ['rg_shoulder_berm.dds', 'det_berm', [128, 128, 132]], ['rg_edge_vegetation.dds', 'det_grass', [96, 112, 70]]];
  R.forEach(([n, role, b], k) => PACK.items.push({ name: n, cv: mk(1000 + k, b), role, pre: false })); PACK.on = true; if (PACK.changed) PACK.changed(); return RGLIB.on(); })()`;
const COMPARAR = `(async () => {
  const C = S.stripCtx, out = { pintadas: [], iguales: 0, distintas: [], noPintadasDistintas: [], stats: { ...M8C_PINT.stats } };
  const pint = new Set(window.__M8C_PINT || []); window.__M8C_PINT = [];
  for (let k = 0; k < C.strips.length; k++) { const st = C.strips[k], cv = TEX[st.name], mk = TEX['mk_' + st.name]; if (!cv || !mk || cv.width < 2) continue;
    const nv = document.createElement('canvas'); nv.width = cv.width; nv.height = cv.height; const g = C.paintG(k, nv); while (!g.next().done); const mkN = TEX['mk_' + st.name]; TEX['mk_' + st.name] = mk;
    const a = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, b = nv.getContext('2d').getImageData(0, 0, nv.width, nv.height).data;
    let dc = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) dc++; let dm = 0; const A = mk.__raw, B = mkN.__raw; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) dm++;
    const e = cv.__east === nv.__east; nv.width = nv.height = 1;
    if (pint.has(st.name)) { out.pintadas.push(st.name); if (dc || dm || !e) out.distintas.push({ k, dc, dm, east: e }); else out.iguales++; }
    else if (dc || dm) out.noPintadasDistintas.push({ k, dc, dm }); }
  // bandas de los costados que pintó el editor: entera otra vez (lienzo nuevo) y comparación byte a byte
  out.bandas = []; const B = new Set(window.__M8C_BANDAS || []); window.__M8C_BANDAS = [];
  for (const nm of B) { const cv = TEX[nm], mk = TEX['mk_' + nm]; if (!cv || !mk) continue; TEX[nm] = null; TEX['mk_' + nm] = null;
    paintSideBands(S.result.res, new Set([nm]), { noPreview: true }); const nv = TEX[nm], nk = TEX['mk_' + nm]; TEX[nm] = cv; TEX['mk_' + nm] = mk;
    const a = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, b = nv.getContext('2d').getImageData(0, 0, nv.width, nv.height).data;
    let dc = a.length === b.length ? 0 : -1; if (!dc) for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) dc++; let dm = 0; for (let i = 0; i < mk.__raw.length; i++) if (mk.__raw[i] !== nk.__raw[i]) dm++;
    out.bandas.push({ nm, dc, dm }); if (dc || dm) out.distintas.push({ banda: nm, dc, dm }); nv.width = nv.height = 1; }
  const RC = S.live && S.live.cache && S.live.cache.relieve; out.relieve = RC ? { usadas: RC.usadas, hechas: RC.hechas, malas: RC.malas || 0 } : null; if (RC && RC.malas) out.distintas.push({ relieveMalas: RC.malas });
  return out; })()`;
(async () => {
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 1.6 }), res = { html: HTML, km: +o.km || 1.6, pack: !!o.pack, pasos: [] };
  const guardar = () => { if (o.out) fs.writeFileSync(o.out, JSON.stringify(res, null, 1)); };
  const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, heapMB: 4096, log });
  let code = 0;
  try {
    for (let t = 0; t < 120; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await new Promise(r => setTimeout(r, 1000)); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    await evaluar(B.S, `(() => { const f = window.stripsRefresh; window.__M8C_PINT = []; window.stripsRefresh = function (n) { window.__M8C_PINT.push(...n); return f.apply(this, arguments); }; const g = window.paintSideBandsAsync; window.__M8C_BANDAS = []; window.paintSideBandsAsync = function (r, only, opt) { if (opt && opt.parcial && only) window.__M8C_BANDAS.push(...only); return g.apply(this, arguments); }; return typeof M8C_PINT; })()`, 5000);
    await evaluar(B.S, 'M8C_PINT.verificar = true', 5000); // el núcleo recalcula cada fila del relieve que reusa y cuenta las distintas (S.live.cache.relieve.malas)
    if (o.pack) { const r = await evaluar(B.S, PACK_JS, 30000); log('pack', JSON.stringify(r)); res.packOn = r.valor; }
    const g = await evaluar(B.S, `(async()=>{const t=performance.now(); await loadProject(${JSON.stringify(P)}); await generate(); await __M8.quieto(); window.__M8C_PINT = []; return {ms:Math.round(performance.now()-t), tiras: S.stripCtx && S.stripCtx.strips.length, rgl: RGLIB.on()};})()`, 1800000);
    log('generar', JSON.stringify(g.valor || g.error)); res.generar = g.valor || g.error; if (!g.ok) throw new Error('generar: ' + g.error);
    for (const op of OPS) {
      await evaluar(B.S, 'Object.keys(M8C_PINT.stats).forEach(k => M8C_PINT.stats[k] = 0)', 5000);
      const r = await evaluar(B.S, `__M8.op(${JSON.stringify(op)})`, 900000);
      const c = op === 'abrirEditor' ? { valor: null } : await evaluar(B.S, COMPARAR, 900000);
      const p = { op, ok: r.ok, ms: r.valor && r.valor.ms, error: r.error, cmp: c.valor || c.error }; res.pasos.push(p); guardar();
      log(op, r.ok ? 'OK' : 'ERROR ' + r.error, p.ms + ' ms', JSON.stringify(p.cmp));
      if (p.cmp && p.cmp.distintas && p.cmp.distintas.length) code = 5;
    }
  } catch (e) { res.error = String(e.stack || e); code = 1; }
  res.excepciones = B.ev.excepciones.slice(-10); guardar(); await B.cerrar(); log('fin', code); process.exit(code);
})();
