// PHASE41 · genera un proyecto en la página compilada (Chrome headless, terreno sintético), guarda eje, KN5 y fotos del visor. NO es Assetto Corsa.
//   node tools/phase41/generar.js --html index.html --proyecto x.pista.json --out DIR [--fotos vistas.json] [--sin-zip] [--heap 3500] [--inputs '{…}']
// vistas.json = lista de { n, d, l, h, dt, lt, ht, fov }: cámara en (d, l, h sobre el camino) mirando a (d + dt, lt, ht). l y lt > 0 = izquierda.
// En la nube, siempre con `flock /tmp/chrome.lock`. Los KN5 de DIR se miden con tools/phase41/medir_kn5.py.
'use strict';
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..', '..');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp.js');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
(async () => {
  const P = JSON.parse(fs.readFileSync(o.proyecto, 'utf8')); if (o.inputs) Object.assign(P.inputs, JSON.parse(o.inputs));
  const out = path.resolve(o.out); fs.mkdirSync(out, { recursive: true });
  const B = await abrir({ html: path.resolve(o.html), root: ROOT, terreno: (P.estab_sintetico && P.estab_sintetico.terreno) || { amp: 6, onda: 500 }, heapMB: +o.heap || 3500 });
  const ev = async (js, tope = 1800000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); if (!r.ok) throw new Error((r.error || 'colgado') + ' en ' + js.slice(0, 120)); return r.valor; };
  const res = {}, guardar = () => { res.excepciones = B.ev.excepciones; fs.writeFileSync(path.join(out, 'res.json'), JSON.stringify(res, null, 1)); };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    const t0 = Date.now(); await ev(`await loadProject(${JSON.stringify(P)}); await generate(); return !!S.result;`); res.msGenerar = Date.now() - t0; console.log('generado', res.msGenerar);
    res.mallas = await ev(`const r = S.result.res, o = {}; let raros = []; for (const m of S.result.meshes) { const k = String(m.name).replace(/\\d+/g, '#') + '|' + String(m.mat).replace(/\\d+/g, '#'); const q = o[k] || (o[k] = [0, 0, 0]); q[0]++; q[1] += m.v.length; q[2] += m.f.length; if (m.ri) for (const x of m.ri) if (!(x >= 0 && x <= r.n - 1)) { raros.push([m.name, m.mat, x]); break; } } return { n: r.n, total: r.total, zona: [r.zone && r.zone.start, r.zone && r.zone.finish], o, raros: raros.slice(0, 40) };`);
    res.registro = await ev(`const q = document.getElementById('log'); return q ? q.innerText.slice(-9000) : null;`); guardar();
    fs.writeFileSync(path.join(out, 'guardado.pista.json'), await ev(`return JSON.stringify(projectState());`));
    fs.writeFileSync(path.join(out, 'eje.json'), await ev(`const r = S.result.res; return JSON.stringify({ C: r.C, T: r.T, dist: r.dist, W: r.W, SL: r.SL, hs: r.hs, K: r.K, DL: r.DL, DR: r.DR, SURF: r.SURF, SP: r.SP.map(p => p && p.map(q => q && { pts: q.pts, Dd: q.Dd })), POZOS: RELIEF.POZOS });`));
    if (o.fotos) { const V = JSON.parse(fs.readFileSync(o.fotos, 'utf8'));
      await ev(`$('#viewer').style.display = 'block'; const x = document.getElementById('m8ini'); if (x) x.remove(); return true;`);
      for (const v of V) { const rc = await ev(`const r = S.result.res, at = (d, l, h) => { let i = 0; while (i < r.n - 2 && r.dist[i + 1] <= d) i++; const t = d - r.dist[i], T = r.T[i]; return [r.C[i][0] + T[0] * t - T[1] * l, r.C[i][1] + T[1] * t + T[0] * l, r.hs[i] + h]; };
          const p = at(${v.d}, ${v.l || 0}, ${v.h ?? 1.5}), q = at(${v.d + (v.dt ?? 10)}, ${v.lt || 0}, ${v.ht ?? 0}); PV.camera.fov = ${v.fov || 60}; PV.camera.updateProjectionMatrix(); PV.camera.position.set(p[0], p[2], -p[1]); if (PV.controls && PV.controls.target) PV.controls.target.set(q[0], q[2], -q[1]); PV.camera.lookAt(q[0], q[2], -q[1]); PV.camera.updateMatrixWorld(); if (PV.invalidate) PV.invalidate(6); await new Promise(z => setTimeout(z, 2500));
          for (const e of document.querySelectorAll('#viewer > *')) if (!e.contains(PV.renderer.domElement)) e.style.visibility = 'hidden'; const b = PV.renderer.domElement.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height };`);
        const s = await B.S('Page.captureScreenshot', { format: 'jpeg', quality: 78, clip: { ...rc, scale: 1 } }); fs.writeFileSync(path.join(out, v.n + '.jpg'), Buffer.from(s.data, 'base64')); } console.log('fotos', V.length); }
    // el ZIP sale a disco de a trozos y se abre afuera de la página (abrirlo adentro duplicaba la memoria)
    if (!o['sin-zip']) { const n = await ev(`try { window.showSaveFilePicker = undefined; } catch (e) {} try { EXPORT.hasFSAccess = () => false; } catch (e) {}
      await window.runExportZip({ reuseCheckpoint: false }); const el = document.querySelector('#dl'), b = window.__lastZipBlob || await (await fetch(el.href)).blob(); window.__zb = b; return b.size;`); const zf = path.join(out, 'pista.zip'), F = fs.openSync(zf, 'w');
      for (let p = 0; p < n; p += 6e6) fs.writeSync(F, Buffer.from(await ev(`const q = new Uint8Array(await __zb.slice(${p}, ${p + 6e6}).arrayBuffer()); let s = ''; for (let i = 0; i < q.length; i += 32768) s += String.fromCharCode.apply(null, q.subarray(i, i + 32768)); return btoa(s);`), 'base64')); fs.closeSync(F); res.zip = n; console.log('zip', n);
      const py = process.platform === 'win32' ? 'python' : 'python3'; require('child_process').execFileSync(py, ['-c', 'import zipfile,sys,os\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n  if n.endswith(".kn5") or n.endswith("surfaces.ini"): open(os.path.join(sys.argv[2],os.path.basename(n)),"wb").write(z.read(n))', zf, out]);
      res.registro2 = await ev(`const q = document.getElementById('log'); return q ? q.innerText.slice(-6000) : null;`); }
  } catch (e) { res.error = String(e.stack || e); console.log(res.error.slice(0, 600)); }
  guardar(); await B.cerrar(); process.exit(res.error ? 1 : 0);
})();
