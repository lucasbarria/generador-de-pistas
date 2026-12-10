# Tester UX (fases 1-3) · Playwright, sin generar pista (rápido). Uso: python3 tools/pipeline/ux_tester.py [url] [salida.json]
# No toca proyectos protegidos: todo con datos descartables en un localStorage limpio.
import json, os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'ux_tester_resultados.json'
AXE = os.environ.get('AXE_JS', '/tmp/axe/axe.min.js')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
R, OK = {}, {}

def chk(name, cond, val=None):
    OK[name] = bool(cond); R[name] = val

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('dialog', lambda d: d.accept())
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload()
    pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(2500)
    E = pg.evaluate
    # 1 inicio vacío
    chk('inicio_botones_sin_resultado_deshabilitados', E("[$('#openViewer').disabled,$('#valBtn').disabled].every(Boolean)"))
    chk('inicio_mensaje_neutro', 'muy grande' not in E("$('#routeInfo').textContent"), E("$('#routeInfo').textContent"))
    # 2 GPX = referencia
    gpx = '/tmp/ux_tester.gpx'
    with open(gpx, 'w') as f:
        f.write('<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>' + ''.join(f'<trkpt lat="{-53.786758 - i*2e-5:.6f}" lon="{-67.783354 - i*9e-5:.6f}"><ele>{30+i*0.1:.1f}</ele></trkpt>' for i in range(50)) + '</trkseg></trk></gpx>')
    pg.set_input_files('#gpsFile', gpx); pg.wait_for_timeout(2500)
    chk('gpx_solo_referencia', E("(S.gpsRefTrack||[]).length===50 && !(G.path||[]).length"))
    chk('gpx_zoom_limitado', E("map.getZoom()") <= 16, E("map.getZoom()"))
    # marcar el tramo sobre la guía (equivale a los clics)
    E("()=>{ if ($('#traceMode').value!=='pick') { $('#traceMode').value='pick'; $('#traceMode').onchange(); } G.path=S.gpsRefTrack.map(p=>'f:'+p[0].toFixed(7)+','+p[1].toFixed(7)); G.steps=[0]; drawTrace(); }"); pg.wait_for_timeout(800)
    # 8 token
    E("()=>{ $('#mlyToken').value='MLY|TOKEN_TEST'; $('#mlyToken').onchange(); saveAutoNow(); }")
    chk('token_en_projectState_null', E("projectState().inputs.mlyToken===undefined"))
    chk('token_fuera_del_autoguardado', not E("(localStorage.getItem('generador-pistas-auto')||'').includes('TOKEN_TEST')"))
    chk('token_guardado_aparte', E("localStorage.getItem('mlyToken')==='MLY|TOKEN_TEST'"))
    # 6/7 borrar todo + deshacer
    n0 = E("G.path.length"); pg.click('#clear'); n1 = E("G.path.length"); pg.click('#undo'); n2 = E("G.path.length")
    chk('borrar_todo_y_deshacer', n0 > 0 and n1 == 0 and n2 == n0, [n0, n1, n2])
    # 10/11 precedencia: valor manual (clic real) sobrevive al bioma
    pg.click('#modeAdv'); E("document.querySelectorAll('aside details').forEach(d=>d.open=true)"); pg.wait_for_timeout(300)
    pg.focus('#relief'); pg.keyboard.press('Home'); pg.wait_for_timeout(200);  # cambio real de teclado (evento confiable, como un usuario)
    pg.select_option('#biome', 'wet'); pg.wait_for_timeout(400)
    chk('manual_sobrevive_al_bioma', E("$('#relief').value") == '0', E("[$('#relief').value,$('#relief').dataset.origen]"))
    chk('bioma_marca_origen', E("$('#density').dataset.origen") == 'bioma', E("$('#density').dataset.origen"))
    st = E("projectState()")
    chk('origenes_en_proyecto', st.get('origenes', {}).get('relief') == 'usuario', st.get('origenes', {}).get('relief'))
    # volver al automático
    E("volverAlAutomatico()")
    chk('volver_al_automatico', not E("!!$('#relief').dataset.manual"))
    # 12 cunetas: fuera de Río Grande la variante de cuneta se deshabilita (zona genérica)
    E("()=>{ S.routeGeom=[[-34.6,-58.4],[-34.61,-58.41]]; }"); pg.wait_for_timeout(700)
    chk('cunVar_deshabilitado_fuera_de_RG', E("$('#cunVar').disabled"))
    E("()=>{ S.routeGeom=S.gpsRefTrack.map(p=>[p[0],p[1]]); }"); pg.wait_for_timeout(700)
    chk('cunVar_habilitado_en_RG', not E("$('#cunVar').disabled"), E("PRESETS.pick()"))
    # 13/15 objetos: dependientes deshabilitados con el padre apagado
    chk('alambrados_deshabilitados_sin_autoObj', E("$('#fences').disabled && !$('#autoObj').checked"))
    pg.click('#autoObj'); pg.wait_for_timeout(700)
    chk('alambrados_habilitados_con_autoObj', not E("$('#fences').disabled")); pg.click('#autoObj')
    # reset (prueba C): los geo_ apagados por config siguen apagados
    off0 = E("[...document.querySelectorAll('input[id^=geo_]')].filter(e=>!e.checked).map(e=>e.id).sort()")
    E("$('#tname').value='Nombre test'"); E("resetDefaults()")
    off1 = E("[...document.querySelectorAll('input[id^=geo_]')].filter(e=>!e.checked).map(e=>e.id).sort()")
    chk('apagados_tras_reset_iguales_al_config', off0 == off1, {'config': off0, 'tras_reset': off1})
    chk('reset_no_toca_nombre_ni_token', E("$('#tname').value==='Nombre test' && $('#mlyToken').value==='MLY|TOKEN_TEST'"))
    chk('reset_no_toca_recorrido', E("G.path.length") == n0)
    # UX-022 migración de bancos de ripio
    mig = E("migrarEdits([{kind:'bank',d:120,int:1.5,side:'L'},{kind:'bank',d0:10,d1:50,deg:4,abs:true}]).map(e=>e.kind)")
    chk('migracion_bank_gbank', mig == ['gbank', 'bank'], mig)
    # 3/4/5 guardado, recuperación, descartar
    E("saveAutoNow()"); pg.reload(); pg.wait_for_function('typeof window.loadProject==="function"'); pg.wait_for_timeout(2000)
    chk('recuperar_visible', E("$('#recover').style.display!=='none'"))
    pg.click('#recoverYes'); pg.wait_for_timeout(2500)
    chk('recuperar_restaura_recorrido', E("G.path.length") == n0, E("G.path.length"))
    chk('recuperar_no_pisa_token', E("$('#mlyToken').value") == 'MLY|TOKEN_TEST')
    E("saveAutoNow()"); pg.reload(); pg.wait_for_function('typeof window.loadProject==="function"'); pg.wait_for_timeout(2000)
    pg.click('#recoverNo'); pg.reload(); pg.wait_for_function('typeof window.loadProject==="function"'); pg.wait_for_timeout(2000)
    chk('recover_visible_tras_descartar_false', E("$('#recover').style.display==='none'"))
    # 18 visor: controles Leaflet
    E("$('#viewer').style.display='block'"); pg.wait_for_timeout(700)
    chk('leaflet_oculto_en_3d', E("getComputedStyle(document.querySelector('.leaflet-control-container')).display") == 'none')
    E("$('#viewer').style.display='none'"); pg.wait_for_timeout(700)
    # accesibilidad
    chk('cargas_de_archivo_con_teclado', E("[...document.querySelectorAll('label.b input[type=file], label.gpsbtn input[type=file]')].every(f=>f.closest('label').tabIndex===0)"))
    sin = E("[...document.querySelectorAll('button')].filter(b=>!(b.textContent||'').replace(/[^\\p{L}\\p{N}]+/gu,'').length&&!b.getAttribute('aria-label')).map(b=>b.id||b.outerHTML.slice(0,60))")
    chk('botones_icono_con_nombre', len(sin) == 0, sin)
    chk('log_aria_live', E("$('#log').getAttribute('aria-live')") == 'polite')
    if os.path.exists(AXE):
        pg.add_script_tag(path=AXE)
        ax = E("""async()=>{ const r = await axe.run(document.querySelector('aside'), {runOnly:['wcag2a']}); return r.violations.map(v=>({id:v.id, n:v.nodes.length, impacto:v.impact})); }""")
        R['axe_wcag2a_aside'] = ax; OK['axe_sin_violaciones_criticas'] = not any(v['impacto'] == 'critical' for v in ax)
    R['errores_pagina'] = errs; OK['sin_errores_de_pagina'] = not errs
    b.close()
res = {'ok': OK, 'datos': R, 'aprobadas': sum(OK.values()), 'total': len(OK)}
json.dump(res, open(OUT, 'w'), ensure_ascii=False, indent=1)
print(json.dumps({k: v for k, v in OK.items()}, ensure_ascii=False, indent=0)); print(f"{res['aprobadas']}/{res['total']}")
