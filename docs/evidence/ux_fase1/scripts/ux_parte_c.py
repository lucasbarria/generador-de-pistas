# Auditoria UX 2026 · Parte C: "Volver a los valores por defecto" contra los defaults del archivo de parametros.
import json, os
from playwright.sync_api import sync_playwright
EV = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'evidencia')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(); pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8765/index.html', wait_until='load'); pg.evaluate("localStorage.clear()"); pg.reload(wait_until='load')
    pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(1500)
    q = "Object.fromEntries([...document.querySelectorAll('input[id^=geo_]')].filter(e=>!e.checked).map(e=>[e.id,e.checked]))"
    r = {'apagados_al_iniciar': pg.evaluate(q)}
    pg.evaluate("document.querySelector('#modeAdv') && document.querySelector('#modeAdv').click()"); pg.evaluate("document.querySelector('#resetDefaults') && document.querySelector('#resetDefaults').click()"); pg.wait_for_timeout(1000)
    r['apagados_tras_reset'] = pg.evaluate(q)
    r['ayuda_hover_gen'] = pg.evaluate("(()=>{document.querySelector('#gen').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));return document.querySelector('#helpbar').innerText})()")
    r['HELP_claves'] = pg.evaluate("typeof HELP!=='undefined'?Object.keys(HELP).length:null")
    r['controles_con_ayuda'] = pg.evaluate("typeof HELP!=='undefined'?[...document.querySelectorAll('aside input[id],aside select[id]')].filter(e=>HELP[e.id]).length:null")
    r['controles_total'] = pg.evaluate("document.querySelectorAll('aside input[id],aside select[id]').length")
    b.close()
json.dump(r, open(os.path.join(EV, 'parte_c_resultados.json'), 'w'), ensure_ascii=False, indent=1); print(json.dumps(r, ensure_ascii=False, indent=1))
