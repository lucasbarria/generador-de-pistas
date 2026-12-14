# Auditoria UX 2026 · Parte B: flujo completo con un GPX propio descartable (0,31 km):
# importar -> generar -> ver 3D -> validar -> regenerar cambiando el panel "Entorno nuevo" y la semilla de bordes
# -> exportar ZIP en memoria (sin File System Access, sin instalar nada) -> listar contenido.
import json, os, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
EV = os.path.join(HERE, '..', 'evidencia')
URL = 'http://localhost:8765/index.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
GPX = os.path.join(EV, 'prueba_chica.gpx')
R = {}
STATS = """() => { const r = S.result; if (!r) return null; const b = r.res && r.res.bordes;
  const cnt = a => a ? a.reduce((o, t) => (o[t] = (o[t] || 0) + 1, o), {}) : null;
  return { meshes: r.meshes ? r.meshes.length : null, bib: (r.bibInstancias || []).length,
    bibTipos: (r.bibInstancias || []).reduce((o, i) => (o[i.tipo] = (o[i.tipo] || 0) + 1, o), {}),
    bordesSeedMeta: b ? b.semilla_bordes : null, bordesIzq: b ? cnt(b.izq) : null, bordesDer: b ? cnt(b.der) : null,
    bordesHash: b ? (b.izq.join('').length + ':' + b.izq.slice(0, 400).join(',').length + ':' + b.izq.filter((t, i) => i % 7 === 0).join('')) : null,
    density: $('#density').value, preset: (typeof PRESETS !== 'undefined' ? PRESETS.cur : null), total: r.res ? Math.round(r.res.total) : null }; }"""

def logtxt(pg): return pg.evaluate("(document.querySelector('#log')||{}).innerText||''")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    ctx = b.new_context(viewport={'width': 1400, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('dialog', lambda d: (R.setdefault('dialogos', []).append(d.message[:200]), d.accept()))
    pg.goto(URL, wait_until='load'); pg.evaluate("localStorage.clear()"); pg.reload(wait_until='load')
    pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(2000)
    pg.set_input_files('#gpsFile', GPX); pg.wait_for_timeout(5000)
    # Fase 1: el GPX ahora es solo referencia; el tramo se marca a mano (equivale a los clics del usuario sobre la guía naranja)
    pg.evaluate("()=>{ if ($('#traceMode').value!=='pick') { $('#traceMode').value='pick'; $('#traceMode').onchange(); } G.path=S.gpsRefTrack.map(p=>'f:'+p[0].toFixed(7)+','+p[1].toFixed(7)); G.steps=[0]; drawTrace(); }"); pg.wait_for_timeout(1500)
    pg.fill('#tname', 'Auditoria UX prueba')
    # Generacion 1 desde el boton (como un usuario)
    t0 = time.time(); pg.evaluate("document.querySelector('#gen') && document.querySelector('#gen').click()")
    pg.wait_for_function("!document.querySelector('#gen').disabled && !!(window.S && S.result)", timeout=900000, polling=3000)
    R['gen1_s'] = round(time.time() - t0); R['gen1'] = pg.evaluate(STATS); R['gen1_log'] = logtxt(pg)[-2500:]
    R['tras_gen_visibles'] = pg.evaluate("({zip: !!document.querySelector('#zipBtn').offsetParent, dl: !!document.querySelector('#dl').offsetParent, viewer: !!document.querySelector('#openViewer').offsetParent, editor: !!document.querySelector('#editor').offsetParent, exportSafe: (document.querySelector('#exportSafe')||{}).innerText||''})")
    pg.screenshot(path=os.path.join(EV, 'B01_tras_generar.png'))
    # Vista 3D y editor
    pg.evaluate("document.querySelector('#openViewer') && document.querySelector('#openViewer').click()"); pg.wait_for_timeout(6000)
    pg.screenshot(path=os.path.join(EV, 'B02_vista3d.png'))
    vw = pg.viewport_size; pg.mouse.click(vw['width'] * 0.35, vw['height'] * 0.6); pg.wait_for_timeout(2000)
    R['vista3d_tras_clic'] = pg.evaluate("({vpanel: getComputedStyle(document.querySelector('#vpanel')).display, sel: (document.querySelector('#vpSel')||{}).innerText, tools: ((document.querySelector('#vpTools')||{}).innerText||'').slice(0,300), edState: document.querySelector('#edState').innerText})")
    pg.screenshot(path=os.path.join(EV, 'B03_vista3d_clic.png'))
    pg.keyboard.press('h'); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(EV, 'B04_ayuda_controles.png')); pg.keyboard.press('h')
    pg.evaluate("document.querySelector('#closeViewer') && document.querySelector('#closeViewer').click()"); pg.wait_for_timeout(1500)
    # Validar
    pg.evaluate("document.querySelector('#modeAdv') && document.querySelector('#modeAdv').click()"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#valBtn') && document.querySelector('#valBtn').click()"); pg.wait_for_timeout(6000)
    R['validar'] = pg.inner_text('#valOut')[:800]
    pg.screenshot(path=os.path.join(EV, 'B05_validar.png'))
    # Generacion 2: panel Entorno nuevo al minimo + semilla de bordes distinta (nada mas cambia)
    pg.evaluate("""() => { const s = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); };
      s('envBosque', 'estepa'); s('envDens', '0'); s('envCaidos', '0'); s('envRocasDens', '0'); s('envSem', '4242'); s('variante', '2');
      document.getElementById('envRamas').checked = false; }""")
    t0 = time.time(); pg.evaluate("S.result = null"); pg.evaluate("document.querySelector('#gen') && document.querySelector('#gen').click()")
    pg.wait_for_function("!document.querySelector('#gen').disabled && !!(window.S && S.result)", timeout=900000, polling=3000)
    R['gen2_s'] = round(time.time() - t0); R['gen2'] = pg.evaluate(STATS)
    # Exportacion ZIP (en memoria)
    t0 = time.time()
    R['export'] = pg.evaluate("""async () => { try { window.showSaveFilePicker = undefined; EXPORT.hasFSAccess = () => false; await window.runExportZip({ reuseCheckpoint: false });
      return 'ok ' + (window.__lastZipBlob ? window.__lastZipBlob.size : 0); } catch (e) { return 'EXC ' + e.message; } }""")
    R['export_s'] = round(time.time() - t0)
    R['export_log'] = logtxt(pg)[-2500:]
    R['zip'] = pg.evaluate("""async () => { if (!window.__lastZipBlob) return null; const z = await JSZip.loadAsync(window.__lastZipBlob); const out = [];
      z.forEach((p, f) => { if (!f.dir) out.push([p, f._data && f._data.uncompressedSize || 0]); });
      let token = false, proj = []; for (const [p] of out) if (/\\.(json|ini|txt|md)$/i.test(p)) { const t = await z.file(p).async('string'); if (t.includes('MLY|')) token = true; if (/pista\\.json$|proyecto/i.test(p)) proj.push(p); }
      return { n: out.length, files: out, tokenMapillaryDentro: token, proyecto: proj }; }""")
    R['tras_export_ui'] = pg.evaluate("({dl: (document.querySelector('#dl')||{}).outerHTML.slice(0,200), zipTxt: document.querySelector('#zipBtn').innerText, prog: (document.querySelector('#prog')||{}).innerText||''})")
    pg.screenshot(path=os.path.join(EV, 'B06_tras_exportar.png'))
    R['errores_pagina'] = errs
    b.close()

json.dump(R, open(os.path.join(EV, 'parte_b_resultados.json'), 'w'), ensure_ascii=False, indent=1)
if R.get('zip'):
    with open(os.path.join(EV, 'zip_contenido.tsv'), 'w') as f:
        for n, s in R['zip']['files']: f.write(f'{n}\t{s}\n')
print(json.dumps({k: v for k, v in R.items() if k not in ('zip', 'gen1_log', 'export_log')}, ensure_ascii=False, indent=1)[:6000])
print('ZIP files:', R.get('zip', {}) and R['zip']['n'], R.get('zip', {}) and R['zip']['tokenMapillaryDentro'])
