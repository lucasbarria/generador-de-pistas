# Auditoria UX 2026 · Parte A: primer ingreso, modos, busqueda, GPX, guardado/recuperacion, reset, accesibilidad.
# Solo lectura respecto del producto: no modifica archivos del repo; escribe en ../evidencia/.
import json, os, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
EV = os.path.join(HERE, '..', 'evidencia')
URL = 'http://localhost:8765/index.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
R = {}

GPX = os.path.join(EV, 'prueba_chica.gpx')
pts = [(-53.786758 - i * 0.00002, -67.783354 - i * 0.00009, 30 + i * 0.1) for i in range(50)]
with open(GPX, 'w') as f:
    f.write('<?xml version="1.0"?><gpx version="1.1" creator="auditoria-ux"><trk><name>prueba</name><trkseg>')
    for la, lo, el in pts: f.write(f'<trkpt lat="{la:.6f}" lon="{lo:.6f}"><ele>{el:.1f}</ele></trkpt>')
    f.write('</trkseg></trk></gpx>')

VIS = """() => { const vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
  const q = s => [...document.querySelectorAll(s)];
  const ctl = q('aside input:not([type=file]), aside select, aside button, aside textarea, aside label.b');
  return { visibles: ctl.filter(vis).length, total: ctl.length,
    h2: q('aside h2').filter(vis).map(h => h.textContent.trim()),
    summaries: q('aside summary').filter(vis).map(s => s.textContent.trim()) }; }"""

def logtxt(pg): return pg.evaluate("(document.querySelector('#log')||{}).innerText||''")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    ctx = b.new_context(viewport={'width': 1400, 'height': 900})
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('dialog', lambda d: (R.setdefault('dialogos', []).append(d.message[:200]), d.accept()))
    t0 = time.time(); pg.goto(URL, wait_until='load')
    pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000)
    R['boot_s'] = round(time.time() - t0, 1)
    pg.wait_for_timeout(2500)
    R['modo_inicial'] = pg.evaluate("document.body.classList.contains('simple') ? 'simple' : 'avanzado'")
    R['simple'] = pg.evaluate(VIS)
    pg.screenshot(path=os.path.join(EV, 'A01_primer_ingreso_simple.png'))
    pg.screenshot(path=os.path.join(EV, 'A01b_primer_ingreso_simple_full.png'), full_page=True)
    # Generar sin recorrido
    pg.evaluate("document.querySelector('#gen') && document.querySelector('#gen').click()"); pg.wait_for_timeout(2500)
    R['generar_sin_tramo_log'] = logtxt(pg)[:400]
    R['generar_sin_tramo_routeInfo'] = pg.inner_text('#routeInfo')
    pg.screenshot(path=os.path.join(EV, 'A02_generar_sin_tramo.png'))
    # Modo avanzado
    pg.evaluate("document.querySelector('#modeAdv') && document.querySelector('#modeAdv').click()"); pg.wait_for_timeout(800)
    R['avanzado'] = pg.evaluate(VIS)
    pg.screenshot(path=os.path.join(EV, 'A03_modo_avanzado.png'), full_page=True)
    R['alto_panel_avanzado_px'] = pg.evaluate("document.querySelector('aside').scrollHeight")
    pg.evaluate("document.querySelector('#modeSimple') && document.querySelector('#modeSimple').click()"); pg.wait_for_timeout(400)
    R['alto_panel_simple_px'] = pg.evaluate("document.querySelector('aside').scrollHeight")
    # Busqueda de lugar
    c0 = pg.evaluate("[map.getCenter().lat, map.getCenter().lng, map.getZoom()]")
    pg.fill('#q', 'Rio Grande, Tierra del Fuego'); pg.press('#q', 'Enter'); pg.wait_for_timeout(9000)
    c1 = pg.evaluate("[map.getCenter().lat, map.getCenter().lng, map.getZoom()]")
    R['busqueda'] = {'antes': c0, 'despues': c1, 'log': logtxt(pg)[-300:], 'hint': pg.inner_text('#hint')[:200]}
    pg.fill('#q', '-53.7868, -67.7834'); pg.press('#q', 'Enter'); pg.wait_for_timeout(4000)
    R['busqueda_coords'] = pg.evaluate("[map.getCenter().lat, map.getCenter().lng, map.getZoom()]")
    pg.screenshot(path=os.path.join(EV, 'A04_busqueda.png'))
    # GPX
    pg.set_input_files('#gpsFile', GPX); pg.wait_for_timeout(6000)
    R['gpx'] = {'routeInfo': pg.inner_text('#routeInfo'), 'log': logtxt(pg)[-600:], 'kmWarn': pg.inner_text('#kmWarn'),
                'gpsTrack': pg.evaluate("S.gpsTrack ? S.gpsTrack.length : null"), 'routeGeom': pg.evaluate("S.routeGeom ? S.routeGeom.length : null")}
    pg.screenshot(path=os.path.join(EV, 'A05_gpx_importado.png'))
    # Token Mapillary en el proyecto guardado / autoguardado
    pg.evaluate("document.querySelector('#modeAdv') && document.querySelector('#modeAdv').click()"); pg.wait_for_timeout(300)
    pg.evaluate("document.getElementById('mlyToken').value='MLY|TOKEN_DE_PRUEBA_AUDITORIA'")
    R['token_en_projectState'] = pg.evaluate("projectState().inputs.mlyToken || null")
    pg.wait_for_timeout(5000)
    R['token_en_autoguardado'] = pg.evaluate("(localStorage.getItem('generador-pistas-auto')||'').includes('TOKEN_DE_PRUEBA_AUDITORIA')")
    R['claves_inputs_guardadas'] = pg.evaluate("Object.keys(projectState().inputs).length")
    # Semilla de bordes / Otra variante
    b0 = pg.evaluate("document.getElementById('bordeSeed').value")
    pg.evaluate("document.querySelector('#bordeOtra') && document.querySelector('#bordeOtra').click()"); pg.wait_for_timeout(300)
    R['bordeOtra'] = {'antes': b0, 'despues': pg.evaluate("document.getElementById('bordeSeed').value"), 'log': logtxt(pg)[-200:]}
    # Panel Entorno nuevo: vista previa sin tramo
    pg.evaluate("document.querySelector('#envPreview') && document.querySelector('#envPreview').click()"); pg.wait_for_timeout(300)
    R['envPreview_sin_tramo'] = pg.inner_text('#envEstado')
    # Validar sin generar
    pg.evaluate("document.querySelector('#valBtn') && document.querySelector('#valBtn').click()"); pg.wait_for_timeout(1500)
    R['validar_sin_generar'] = pg.inner_text('#valOut')[:300]
    R['zipBtn_visible_sin_generar'] = pg.is_visible('#zipBtn')
    # Bioma: efectos colaterales en otros controles
    before = pg.evaluate("({relief:$('#relief').value,density:$('#density').value,rocks:$('#rocks').value,season:$('#season').value,fences:$('#fences').value,snow:$('#snow').checked})")
    pg.evaluate("(()=>{const e=document.querySelector('#biome');e.value='mountain';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(500)
    after = pg.evaluate("({relief:$('#relief').value,density:$('#density').value,rocks:$('#rocks').value,season:$('#season').value,fences:$('#fences').value,snow:$('#snow').checked})")
    pg.evaluate("(()=>{const e=document.querySelector('#relief');e.value='0';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.evaluate("(()=>{const e=document.querySelector('#biome');e.value='wet';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(500)
    R['bioma'] = {'antes': before, 'montana': after, 'wet_tras_relieve_liso_manual': pg.evaluate("$('#relief').value"), 'snow_tras_wet': pg.evaluate("$('#snow').checked"),
                  'densidad_manual_flag': pg.evaluate("$('#density').dataset.manual||null")}
    # Reset de valores por defecto
    pg.evaluate("$('#rpGlobalBrightness').value='1.3'; $('#tname').value='Nombre de prueba'")
    pg.evaluate("document.querySelector('#resetDefaults') && document.querySelector('#resetDefaults').click()"); pg.wait_for_timeout(1500)
    R['reset'] = {'mlyToken': pg.evaluate("$('#mlyToken').value"), 'rpBrightness': pg.evaluate("$('#rpGlobalBrightness').value"),
                  'tname': pg.evaluate("$('#tname').value"), 'biome': pg.evaluate("$('#biome').value"),
                  'routeGeom_sigue': pg.evaluate("S.routeGeom ? S.routeGeom.length : null"), 'reconName': pg.evaluate("$('#reconName').value"),
                  'geo_roderas': pg.evaluate("$('#geo_roderas').checked")}
    # Accesibilidad basica
    R['a11y'] = pg.evaluate("""() => { const q = s => [...document.querySelectorAll(s)];
      const sinNombre = q('button').filter(b => { const t = (b.innerText||'').trim(); return !b.getAttribute('aria-label') && (!t || /^[^\\wáéíóúñ]{1,3}$/i.test(t)); }).map(b => b.id + ':' + (b.innerText||'').trim());
      const inputsSinLabel = q('input:not([type=hidden]):not([type=file]), select').filter(i => !i.closest('label') && !i.getAttribute('aria-label') && !(i.id && document.querySelector('label[for="'+i.id+'"]'))).map(i => i.id || i.name);
      const fileOcultos = q('input[type=file]').filter(i => i.hidden || getComputedStyle(i).display === 'none').map(i => i.id);
      const ariaLive = q('[aria-live]').length, roles = q('[role]').length, ariaAll = q('[aria-label]').length;
      return { botones_solo_icono_sin_aria: sinNombre, controles_sin_label: inputsSinLabel, file_inputs_ocultos: fileOcultos, aria_live: ariaLive, roles: roles, aria_label: ariaAll,
        titles: q('[title]').length, lang: document.documentElement.lang }; }""")
    seq = []
    pg.click('body', position={'x': 1300, 'y': 20}); pg.keyboard.press('Home')
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    for i in range(25):
        pg.keyboard.press('Tab')
        seq.append(pg.evaluate("(e => e ? (e.id || e.tagName + ':' + (e.innerText||e.placeholder||'').slice(0,20)) : null)(document.activeElement)"))
    R['orden_tab_25'] = seq
    R['focus_outline'] = pg.evaluate("(()=>{const b=document.getElementById('gen'); b.focus(); const s=getComputedStyle(b); return s.outlineStyle+' '+s.outlineWidth+' '+s.boxShadow.slice(0,40);})()")
    # Recuperar / Descartar
    pg.wait_for_timeout(4500)
    pg.reload(wait_until='load'); pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(1500)
    R['recover_visible_1'] = pg.is_visible('#recover'); R['recover_txt'] = pg.inner_text('#recoverInfo') if R['recover_visible_1'] else ''
    pg.screenshot(path=os.path.join(EV, 'A06_recuperar.png'))
    if R['recover_visible_1']: pg.evaluate("document.querySelector('#recoverNo') && document.querySelector('#recoverNo').click()")
    pg.reload(wait_until='load'); pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(1500)
    R['recover_visible_tras_descartar'] = pg.is_visible('#recover')
    # Pantalla chica
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(1200)
    pg.screenshot(path=os.path.join(EV, 'A07_movil_390.png'))
    R['movil'] = pg.evaluate("""() => { const a = document.querySelector('aside').getBoundingClientRect(), m = document.querySelector('#map').getBoundingClientRect();
      return { aside: [Math.round(a.x), Math.round(a.y), Math.round(a.width), Math.round(a.height)], map: [Math.round(m.x), Math.round(m.y), Math.round(m.width), Math.round(m.height)],
               overflowX: document.documentElement.scrollWidth > innerWidth, scrollW: document.documentElement.scrollWidth }; }""")
    pg.set_viewport_size({'width': 1024, 'height': 700}); pg.wait_for_timeout(800)
    pg.screenshot(path=os.path.join(EV, 'A08_laptop_1024.png'))
    R['errores_pagina'] = errs
    b.close()

json.dump(R, open(os.path.join(EV, 'parte_a_resultados.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(R, ensure_ascii=False, indent=1)[:9000])
