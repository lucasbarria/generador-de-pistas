# Tester UX V2 (?ui=v2) · Playwright, sin generar pista salvo --generar. Uso: python3 tools/pipeline/ux_v2_tester.py [base_url] [salida.json] [--generar]
import json, os, sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else 'http://localhost:8765/index.html'
OUT = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith('--') else 'ux_v2_tester.json'
GEN = '--generar' in sys.argv
SHOTS = os.path.join(os.path.dirname(os.path.abspath(OUT)) or '.', 'capturas_v2'); os.makedirs(SHOTS, exist_ok=True)
AXE = os.environ.get('AXE_JS', '/tmp/axe/axe.min.js')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
R, OK, PERF = {}, {}, {}
def chk(n, c, v=None): OK[n] = bool(c); R[n] = v
GPX = '/tmp/ux_v2.gpx'
with open(GPX, 'w') as f:
    f.write('<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>' + ''.join(f'<trkpt lat="{-53.786758 - i*2e-5:.6f}" lon="{-67.783354 - i*9e-5:.6f}"><ele>{30+i*0.1:.1f}</ele></trkpt>' for i in range(50)) + '</trkseg></trk></gpx>')
STATE = "(()=>{const s=projectState(); delete s.saved; delete s.view; if (s.recon) { delete s.recon.id; delete s.recon.createdAt; delete s.recon.updatedAt; } return JSON.stringify(s);})()"  # id/fechas de la sesión de reconstrucción cambian en cada carga
OPT = "(()=>{try{return JSON.stringify(opt())}catch(e){return 'ERR '+e.message}})()"
VIS_CFG = """(p)=>{const el=document.getElementById('v2p-'+p); return [...el.querySelectorAll('input:not([type=file]),select,textarea')].filter(e=>e.offsetParent!==null && getComputedStyle(e).visibility!=='hidden').map(e=>e.id||e.dataset.v2||'?')}"""
def boot(pg, url):
    t0 = time.time(); pg.goto(url); pg.wait_for_function('typeof window.loadProject==="function"', timeout=180000); pg.wait_for_timeout(2500); return round(time.time() - t0, 2)
def marcar(pg):
    pg.set_input_files('#gpsFile', GPX); pg.wait_for_timeout(1500)
    pg.evaluate("()=>{ if ($('#traceMode').value!=='pick') { $('#traceMode').value='pick'; $('#traceMode').onchange(); } G.path=S.gpsRefTrack.map(p=>'f:'+p[0].toFixed(7)+','+p[1].toFixed(7)); G.steps=[0]; drawTrace(); }"); pg.wait_for_timeout(1200)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    # ---- clásica sin parámetro: nada se mueve ----
    pc = b.new_page(viewport={'width': 1400, 'height': 900}); errc = []; pc.on('pageerror', lambda e: errc.append(str(e)[:200])); pc.on('dialog', lambda d: d.accept())
    pc.goto(BASE); pc.evaluate('localStorage.clear()'); PERF['carga_clasica_s'] = boot(pc, BASE)
    chk('clasica_sin_v2', pc.evaluate("!document.getElementById('v2rail') && !document.body.classList.contains('ui-v2')"))
    chk('clasica_gen_en_su_seccion', pc.evaluate("$('#gen').parentElement.tagName==='SECTION'"))
    marcar(pc); st_c = pc.evaluate(STATE); opt_c = pc.evaluate(OPT)
    # ---- V2 ----
    pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE + '?ui=v2'); pg.evaluate('localStorage.clear()'); PERF['carga_v2_s'] = boot(pg, BASE + '?ui=v2')
    E = pg.evaluate
    chk('v2_activa', E("document.body.classList.contains('ui-v2') && !!document.getElementById('v2rail')"))
    chk('seis_pasos', E("document.querySelectorAll('#v2rail [role=tab]').length") == 6)
    chk('una_sola_instancia_por_id', E("(()=>{const c={};document.querySelectorAll('[id]').forEach(e=>c[e.id]=(c[e.id]||0)+1);return Object.entries(c).filter(([k,v])=>v>1).map(([k])=>k)})()") == [], E("(()=>{const c={};document.querySelectorAll('[id]').forEach(e=>c[e.id]=(c[e.id]||0)+1);return Object.entries(c).filter(([k,v])=>v>1).map(([k])=>k)})()"))
    chk('controles_dentro_de_aside', E("[...document.querySelectorAll('#v2rail ~ .v2step input[id], .v2step select[id]')].every(e=>e.closest('aside'))"))
    chk('modo_inicial_simple', E("document.body.classList.contains('modo-simple') && document.body.classList.contains('simple')"))
    # ≤ 12 controles de configuración visibles por paso (Simple)
    vis = {}
    for paso in ['proyecto', 'recorrido', 'entorno', 'edicion', 'revision', 'exportacion']:
        E(f"UIV2.irA('{paso}')"); pg.wait_for_timeout(150); vis[paso] = E(VIS_CFG, paso)
    chk('simple_max_12_por_paso', all(len(v) <= 12 for v in vis.values()), {k: len(v) for k, v in vis.items()}); R['simple_visibles_ids'] = vis
    chk('simple_sin_semillas', not any(i in sum(vis.values(), []) for i in ['wearSeed', 'bordeSeed', 'envSem', 'paisajeSeed', 'agua_seed']))
    # teclado en el riel
    E("UIV2.irA('proyecto')"); pg.focus('#v2tab-proyecto'); pg.keyboard.press('ArrowRight'); r1 = E("document.activeElement.id"); pg.keyboard.press('End'); r2 = E("document.activeElement.id"); pg.keyboard.press('Home'); r3 = E("document.activeElement.id")
    chk('riel_teclado', [r1, r2, r3] == ['v2tab-recorrido', 'v2tab-exportacion', 'v2tab-proyecto'], [r1, r2, r3])
    # mismo estado y mismo opt() que la clásica con el mismo recorrido
    marcar(pg); st_v = pg.evaluate(STATE); opt_v = pg.evaluate(OPT)
    def dif(x, y, pth=''):
        if isinstance(x, dict) and isinstance(y, dict): return sum((dif(x.get(k), y.get(k), pth + '.' + k) for k in set(x) | set(y)), [])
        return [] if x == y else [pth]
    jc, jv = json.loads(st_c), json.loads(st_v); R['recon_points_len'] = [len(((jc.get('recon') or {}).get('route') or {}).get('points') or []), len(((jv.get('recon') or {}).get('route') or {}).get('points') or [])]
    def near(a, b):
        try: return all(abs(x - y) < 1e-5 for pa, pb in zip(a, b) for x, y in zip(pa if isinstance(pa, list) else [pa.get('lat', 0), pa.get('lon', 0)], pb if isinstance(pb, list) else [pb.get('lat', 0), pb.get('lon', 0)]))
        except Exception: return False
    pc_ = ((jc.get('recon') or {}).get('route') or {}).get('points'); pv_ = ((jv.get('recon') or {}).get('route') or {}).get('points')
    R['recon_puntos_cerca_1e-5'] = near(pc_ or [], pv_ or [])
    for j in (jc, jv):
        if (j.get('recon') or {}).get('route'): j['recon']['route'].pop('points', None); (j['recon']['route'].get('source') or {}).pop('retrievedAt', None)
    chk('projectState_igual_a_clasica', dif(jc, jv) == [] and R['recon_puntos_cerca_1e-5'], dif(jc, jv))
    chk('opt_igual_a_clasica', opt_c == opt_v)
    # cambiar de modo no cambia valores
    t0 = time.time(); E("UIV2.setModo('avanzado')"); PERF['cambio_modo_ms'] = round((time.time() - t0) * 1000); s_av = pg.evaluate(STATE); E("UIV2.setModo('diag')"); E("UIV2.setModo('simple')")
    chk('modo_no_cambia_valores', s_av == st_v and pg.evaluate(STATE) == st_v)
    t0 = time.time(); E("UIV2.irA('exportacion')"); PERF['cambio_paso_ms'] = round((time.time() - t0) * 1000)
    # estados
    E("UIV2.actualizar()"); est = E("UIV2.estados().e"); chk('estado_recorrido_listo', est['recorrido'] == 'listo', est)
    # compuestos escriben los originales en una operación
    E("UIV2.irA('entorno')"); pg.select_option('select[data-v2=v2estado]', '1.6'); pg.wait_for_timeout(200)
    chk('estado_del_camino_escribe_3', E("[$('#relief').value,$('#wear').value,$('#traffic').value]") == ['1.6', '1.6', '1.6'])
    pg.select_option('select[data-v2=v2dia]', 'nieve'); pg.wait_for_timeout(200)
    chk('condicion_nieve', E("$('#snow').checked && $('#agua_clima').value==='humedo'"))
    pg.select_option('select[data-v2=v2dia]', 'lluvia'); pg.wait_for_timeout(200)
    chk('condicion_lluvia', E("!$('#snow').checked && $('#agua_clima').value==='lluvia'"))
    pg.wait_for_timeout(200); chk('resumen_entorno_efectivo', 'castigado' in E("document.getElementById('v2resEntorno').textContent").lower(), E("document.getElementById('v2resEntorno').textContent"))
    chk('origen_usuario_tras_compuesto', E("$('#relief').dataset.origen") == 'usuario')
    # origen visible en Avanzado + volver al automático de UN control
    E("UIV2.setModo('avanzado')"); E("UIV2.actualizar()"); pg.wait_for_timeout(200)
    chk('insignia_origen_en_avanzado', E("!!document.querySelector('.v2orig[data-o=usuario]')"))
    E("volverAlAutomatico('relief')"); chk('volver_al_auto_un_control', E("!$('#relief').dataset.manual && !!$('#wear').dataset.manual"))
    E("UIV2.setModo('simple')")
    # handlers vivos en nodos movidos (clic real)
    E("UIV2.irA('recorrido')"); n0 = E("G.path.length"); pg.click('#clear'); n1 = E("G.path.length"); pg.click('#undo'); n2 = E("G.path.length")
    chk('handlers_vivos_borrar_deshacer', n0 > 0 and n1 == 0 and n2 == n0, [n0, n1, n2])
    # setMode('area') sigue ocultando lo de ruta ([data-only])
    E("setMode('area')"); chk('data_only_area', E("getComputedStyle(document.querySelector('[data-only=route]')).display") == 'none'); E("setMode('route')")
    # ayuda: popover accesible
    E("UIV2.irA('entorno')"); pg.click('#v2p-entorno .v2help'); pg.wait_for_timeout(150)
    chk('ayuda_popover', E("!!document.querySelector('.v2pop[role=dialog]') && document.querySelector('#v2p-entorno .v2help').getAttribute('aria-expanded')==='true'"))
    pg.keyboard.press('Escape'); chk('ayuda_esc_cierra', E("!document.querySelector('.v2pop')"))
    ay = E("[...document.querySelectorAll('.v2step .v2help')].length"); R['botones_ayuda'] = ay
    # sin resultado: revisión y exportación en gris, botones deshabilitados
    chk('sin_resultado_botones_off', E("$('#openViewer').disabled && $('#valBtn').disabled"))
    # geo_* sigue gobernando PHYSG
    E("UIV2.setModo('diag')"); g0 = E("PHYSG.on('roderas')"); E("$('#geo_roderas').click()"); g1 = E("PHYSG.on('roderas')"); E("$('#geo_roderas').click()"); E("UIV2.setModo('simple')")
    chk('geo_conectado_en_diag', g0 != g1, [g0, g1])
    # Nuevo proyecto con deshacer
    E("UIV2.irA('proyecto')"); pg.click('#v2nuevo'); pg.wait_for_timeout(300); np0 = E("G.path.length"); pg.click('#v2undoNuevo'); pg.wait_for_timeout(2500)
    chk('nuevo_proyecto_y_deshacer', np0 == 0 and E("G.path.length") == n0, [np0, E("G.path.length")])
    # guardado: indicador real
    E("saveAutoNow()"); E("UIV2.actualizar()"); chk('indicador_guardado', 'navegador' in E("document.getElementById('v2guardado').textContent"), E("document.getElementById('v2guardado').textContent"))
    chk('token_fuera', E("(()=>{$('#mlyToken').value='MLY|X1';return projectState().inputs.mlyToken===undefined})()"))
    pg.screenshot(path=os.path.join(SHOTS, 'v2_escritorio_proyecto.png'))
    # axe sobre el panel V2
    if os.path.exists(AXE):
        pg.add_script_tag(path=AXE); ax = E("""async()=>{const r=await axe.run(document.querySelector('aside'),{runOnly:['wcag2a','wcag2aa']});return r.violations.map(v=>({id:v.id,n:v.nodes.length,impacto:v.impact}))}""")
        R['axe_v2'] = ax; OK['axe_v2_sin_criticas'] = not any(v['impacto'] == 'critical' for v in ax)
    if GEN:
        E("UIV2.irA('entorno')"); t0 = time.time(); pg.click('#gen'); pg.wait_for_function("!$('#gen').disabled && !!S.result", timeout=900000, polling=3000); PERF['generacion_s'] = round(time.time() - t0)
        E("UIV2.actualizar()"); chk('tras_generar_edicion_lista', E("UIV2.estados().e.edicion") == 'listo')
        E("UIV2.irA('revision')"); pg.click('#valBtn'); pg.wait_for_timeout(3000); E("UIV2.actualizar()")
        chk('semaforo_tras_validar', E("document.getElementById('v2semaforo').dataset.c") in ('verde', 'amarillo'), E("document.getElementById('v2semaforo').textContent"))
        E("UIV2.irA('entorno')"); pg.select_option('select[data-v2=v2estado]', '0.6'); pg.wait_for_timeout(300); E("UIV2.actualizar()")
        chk('cambio_invalida_resultado', E("UIV2.estados().e.edicion") == 'aviso' and E("document.getElementById('v2semaforo').dataset.c") == 'rojo')
        pg.screenshot(path=os.path.join(SHOTS, 'v2_tras_generar.png'))
    R['errores_pagina'] = errs + errc; OK['sin_errores_de_pagina'] = not (errs or errc)
    # ---- móvil 390 px ----
    pm = b.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); em = []; pm.on('pageerror', lambda e: em.append(str(e)[:200]))
    pm.goto(BASE + '?ui=v2'); boot(pm, BASE + '?ui=v2')
    chk('movil_pestanas_mapa_pasos', pm.evaluate("getComputedStyle(document.getElementById('v2tabs')).display") == 'flex')
    pm.evaluate("UIV2.irA('entorno')"); pm.wait_for_timeout(200)
    chicos = pm.evaluate("[...document.querySelectorAll('#v2p-entorno button, #v2p-entorno select')].filter(e=>e.offsetParent&&!e.classList.contains('v2help')&&e.getBoundingClientRect().height<44).map(e=>e.id||e.dataset.v2||e.textContent.slice(0,20))")
    chk('movil_objetivos_44px', not chicos, chicos)
    chk('movil_boton_principal', pm.evaluate("getComputedStyle(document.getElementById('v2main')).display") != 'none')
    pm.screenshot(path=os.path.join(SHOTS, 'v2_movil_entorno.png')); pm.click('#v2tabs [data-t=mapa]'); pm.wait_for_timeout(300); pm.screenshot(path=os.path.join(SHOTS, 'v2_movil_mapa.png'))
    chk('movil_sin_errores', not em, em)
    # ---- tablet ----
    pt = b.new_page(viewport={'width': 820, 'height': 1180}); pt.goto(BASE + '?ui=v2'); boot(pt, BASE + '?ui=v2'); pt.screenshot(path=os.path.join(SHOTS, 'v2_tablet.png')); chk('tablet_carga', pt.evaluate("!!document.getElementById('v2rail')"))
    # ---- ?diag=1 ----
    pd = b.new_page(); pd.goto(BASE + '?ui=v2&diag=1'); boot(pd, BASE + '?ui=v2&diag=1'); chk('diag_por_url', pd.evaluate("document.body.classList.contains('modo-diag')"))
    pd2 = b.new_page(); pd2.goto(BASE + '?diag=1'); boot(pd2, BASE + '?diag=1'); chk('diag_sin_v2_no_cambia_clasica', pd2.evaluate("!document.body.classList.contains('ui-v2')"))
    b.close()
out = {'ok': OK, 'datos': R, 'rendimiento': PERF, 'aprobadas': sum(OK.values()), 'total': len(OK)}
json.dump(out, open(OUT, 'w'), ensure_ascii=False, indent=1)
print(json.dumps({k: v for k, v in OK.items() if not v}, ensure_ascii=False)); print(PERF); print(f"{out['aprobadas']}/{out['total']}")
