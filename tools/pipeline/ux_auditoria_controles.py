# Auditoría UX V2 (Etapa C.3): inventario y clasificación de TODOS los controles con id del template.
# Evidencia automática por control (handler directo, lectura, escritura, delegación, opt(), persistencia, ayuda)
# + clasificación y paso/modo V2 revisados a mano (reglas explícitas abajo; overrides por id).
# Uso: python3 tools/pipeline/ux_auditoria_controles.py  → docs/UX_V2_TRACEABILITY_MATRIX.md + docs/evidence/ux_v2/controles.json
import re, os, json, collections
from bs4 import BeautifulSoup
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
T = open(os.path.join(ROOT, 'src/template.html'), encoding='utf-8').read()
soup = BeautifulSoup(T, 'html.parser')
JSF = ['app.js', 'editor3d.js', 'objetos.js', 'entorno_ui.js', 'render_profiles.js', 'agua.js', 'entorno.js', 'core.js', 'biblioteca.js', 'exportkit.js', 'rgmask.js']
JS = {f: open(os.path.join(ROOT, 'src', f), encoding='utf-8').read() for f in JSF if os.path.exists(os.path.join(ROOT, 'src', f))}
APP = JS['app.js'].split('\n'); OPT = '\n'.join(APP[next(i for i, l in enumerate(APP) if l.startswith('function opt()')):][:15])
HELPK = set(re.findall(r"^\s{2}(\w+):\s*'", JS['app.js'][JS['app.js'].index('const HELP = {'):][:60000], re.M))
# controles exercised por pruebas reales (tester 30/30, partes A/B/C, tests node) → «Funcional confirmado»
PROBADOS = {'gen': 'parte B (genera)', 'openViewer': 'parte B + tester', 'valBtn': 'parte B (valida) + tester', 'zipBtn': 'parte B (ZIP 252,7 MB)', 'clear': 'tester', 'undo': 'tester',
  'recoverYes': 'tester', 'recoverNo': 'tester + parte A', 'gpsFile': 'tester + parte A', 'gpsRef': 'tester', 'mlyToken': 'tester (fuera del proyecto)', 'relief': 'tester (precedencia)',
  'biome': 'tester + parte A', 'density': 'parte B (árboles 41)', 'cunVar': 'tester', 'autoObj': 'tester', 'fences': 'tester', 'objects': 'tester', 'resetDefaults': 'tester + parte C',
  'variante': 'parte B (bordes cambian) + test ux_fase1', 'tname': 'parte B', 'modeAdv': 'parte A', 'modeSimple': 'parte A', 'closeViewer': 'parte B', 'traceMode': 'tester', 'q': 'parte A (búsqueda)',
  'castor': 'tester (auto por zona)', 'usnea': 'tests arboles_tdf', 'treeLean': 'tests arboles_tdf', 'saveProj': 'tester (projectState)', 'openProj': 'tester (loadProject)'}
# paso/modo V2 revisados (C.4). Paso: 1 Proyecto · 2 Recorrido · 3 Entorno · 4 Edición · 5 Revisión · 6 Exportación
def asignar(i, sec, txt):
    S, A, D = 'Simple', 'Avanzado', 'Diagnóstico'
    fix = {
      'modeSimple': ('1', S), 'modeAdv': ('1', S), 'saveProj': ('1', S), 'openProj': ('1', S), 'recoverYes': ('1', S), 'recoverNo': ('1', S), 'tname': ('1', S),
      'reconName': ('1', A), 'reconNew': ('1', S), 'reconPilot': ('1', D), 'reconElev': ('2', A), 'reconValidate': ('5', A), 'reconTif': ('2', A), 'reconTifCrs': ('2', A),
      'q': ('2', S), 'undo': ('2', S), 'clear': ('2', S), 'gpsFile': ('2', S), 'gpsRef': ('2', A), 'gpsRefClear': ('2', A), 'variante': ('3', S),
      'traceMode': ('2', A), 'stA': ('2', D), 'stB': ('2', D), 'goStage': ('2', D), 'avoidMain': ('2', A), 'findAlt': ('2', A), 'closed': ('2', A), 'loadNet': ('2', D),
      'freePts': ('2', A), 'sideRoads': ('2', A), 'clearSide': ('2', A), 'drawRect': ('2', A), 'loadWays': ('2', A), 'pickSpawn': ('2', A),
      'biome': ('3', S), 'surface': ('3', S), 'gravelStyle': ('3', A), 'relief': ('3', S), 'wear': ('3', S), 'traffic': ('3', S), 'season': ('3', S), 'agua_clima': ('3', S), 'snow': ('3', S),
      'gen': ('3', S), 'resetDefaults': ('3', A), 'veg': ('3', A), 'density': ('3', A), 'rocks': ('3', A), 'autoObj': ('3', A), 'objects': ('3', A), 'fences': ('3', A), 'water': ('3', A),
      'paisaje': ('3', A), 'paisajeK': ('3', A), 'paisajeSeed': ('3', D), 'suavizado': ('3', A), 'pozos': ('3', A), 'agua_dens': ('3', A), 'agua_tam': ('3', D), 'agua_seed': ('3', D),
      'agua_cun': ('3', A), 'agua_hue': ('3', A), 'agua_dep': ('3', A), 'wearSeed': ('3', D), 'bordeSeed': ('3', D), 'bordeOtra': ('3', D), 'envSem': ('3', D), 'envSemRnd': ('3', D),
      'openViewer': ('4', S), 'viewSel': ('4', A), 'showGrip': ('4', D), 'tApply': ('4', A), 'tClearEd': ('4', A),
      'valBtn': ('5', S), 'valOk': ('5', A),
      'zipBtn': ('6', S), 'withRBR': ('6', A), 'withRBRs': ('6', A), 'rallyZones': ('6', A), 'layouts': ('6', A), 'aiRacing': ('6', A), 'pits': ('6', A), 'invertSpawn': ('6', A), 'withSrc': ('6', A),
      'mlDetail': ('6', D), 'exportResumeZip': ('6', D), 'exportSaveKn5': ('6', D), 'exportClearCheckpoint': ('6', D), 'rpDestino': ('6', A), 'rpUpdateLight': ('6', D), 'rpRestore': ('6', A),
      'res': ('3', D), 'zoom': ('3', D), 'autoMargin': ('3', A), 'margin': ('3', A), 'cielo': ('4', S), 'pvQual': ('4', S), 'drive': ('4', S), 'editCurves': ('4', S), 'navLow': ('4', S), 'navTop': ('4', S),
      'mapBtn': ('4', S), 'profBtn': ('4', A), 'helpBtn': ('4', S), 'dragR': ('4', A), 'edUndoB': ('4', S), 'edRedoB': ('4', S), 'edHistB': ('4', A), 'edCancel': ('4', S), 'edOk': ('4', S),
      'vhelpX': ('4', S), 'vpMin': ('4', S), 'navKm': ('4', A), 'edUndo2': ('4', S), 'edRedo2': ('4', S), 'edCancel2': ('4', S), 'edOk2': ('4', S),
      'tBump': ('4', S), 'tJump': ('4', S), 'tPot': ('4', S), 'tWidth': ('4', S), 'ew': ('4', S), 'fh': ('4', S), 'dh': ('4', S), 'tRaise': ('4', S), 'tPiso': ('4', S), 'spRoad': ('4', A), 'spCun': ('4', A), 'spSide': ('4', A),
      'tBarr': ('4', S), 'barrTipo': ('4', S), 'barrSide': ('4', A), 'tEstr': ('4', S), 'estrTipo': ('4', S), 'estrProf': ('4', A),
      'floorLen': ('4', D), 'floorIrr': ('4', D), 'tFloorMap': ('4', D),
    }
    if i in fix: return fix[i]
    if i.startswith('geo_') or i.startswith('rpGlobal') or i.startswith('rpClass') or i == 'rpClase': return ('3' if i.startswith('geo_') else '6', D)
    if re.match(r'^(reconOv|reconMly|mlyToken|reconDetect|reconIssues|reconFix|reconDerive|reconApply|reconReviewer|reconPhotos|rgAo)', i): return ('1', D)
    if re.match(r'^env|^cordon_', i): return ('3', D if i != 'cordon_piedras' else A)
    if re.match(r'^(sec|seg|t[A-Z]|flat|grade|floor|surf|eb$|lock)', i): return ('4', A)
    if re.match(r'^(photo|pack|PACK|mat|lib|ab|ddsFile|demFile|texFile|ortho|rg)', i, re.I): return ('3', D)
    if 'visor' in sec: return ('4', A)
    return ('3', A)

rows = []; sec = '(encabezado)'
for el in soup.find_all(True):
    if el.name == 'h2': sec = el.get_text(' ', strip=True)[:40]; continue
    if el.get('id') == 'viewer': sec = '(visor 3D)'
    if el.get('id') in ('recover',): sec = '(encabezado)'
    if el.name not in ('input', 'select', 'button', 'textarea') or not el.get('id'): continue
    i = el['id']; tipo = el.name + (':' + (el.get('type') or 'text') if el.name == 'input' else '')
    lab = el.find_parent('label'); txt = re.sub(r'\s+', ' ', (lab.get_text(' ', strip=True) if lab else el.get_text(' ', strip=True)) or el.get('placeholder', '') or el.get('title', ''))[:60].replace('|', '/')
    ri = re.escape(i)
    handler = [f for f, s in JS.items() if re.search(r"(\$\('#" + ri + r"'\)|getElementById\('" + ri + r"'\)|el\('" + ri + r"'\))\s*(\)\s*)?\.(on\w+\s*=|addEventListener)", s) or re.search(r"\$\('#" + ri + r"'\)\.on\w+\s*=", s)]
    lee = [f for f, s in JS.items() if re.search(r"(\$\('#" + ri + r"'\)|getElementById\('" + ri + r"'\)|\('#" + ri + r"'\))\)?\s*(\|\|\s*\{\}\)\s*)?\.(value|checked)", s)]
    if not lee: lee = [f + '(helper)' for f, s2 in JS.items() if re.search(r"(['\"])#?" + ri + r"\1", s2)]  # v('#id'), num('#id'), el('id'), getElementById('id') en variable, agua.js/render_profiles
    escribe = [f for f, s in JS.items() if re.search(r"(\$\('#" + ri + r"'\)|getElementById\('" + ri + r"'\))\.(value|checked)\s*=(?!=)", s)]
    deleg = []
    if i.startswith('geo_'):
        k = i[4:]; n = len(re.findall(r"'" + re.escape(k) + r"'", JS['app.js'])); deleg.append(f"PHYSG.on/k('{k}') ×{n}" if n else 'PHYSG sin uso de la clave')
    if el.get('data-rp-global') or el.get('data-rp-class'): deleg.append('render_profiles data-rp-*')
    if i in JS.get('entorno_ui.js', '') and not lee: deleg.append('ENTORNO_UI (solo guarda/restaura)')
    if re.search(r"\b" + ri + r"\b", JS['app.js']) and not (handler or lee): deleg.append('mención en app.js')
    en_opt = bool(re.search(r"#" + ri + r"'", OPT))
    persist = 'proyecto' if (el.name in ('input', 'select') and soup.find('aside') and el.find_parent('aside') and el.get('type') not in ('file', 'password') and i != 'mlyToken') else ('localStorage' if i in ('mlyToken', 'pvQual', 'cielo') else '—')
    oculto = bool(el.find_parent(style=re.compile(r'display:\s*none'))) or 'display:none' in (el.get('style') or '')
    paso, modo = asignar(i, sec, txt)
    # clasificación
    if i in PROBADOS: cl, ev = 'Funcional confirmado', PROBADOS[i]
    elif i.startswith('geo_'): cl, ev = ('Funcional mediante delegación', deleg[0]) if 'sin uso' not in deleg[0] else ('Pendiente de investigación', deleg[0])
    elif 'render_profiles data-rp-*' in deleg: cl, ev = 'Funcional mediante delegación', 'render_profiles.js:419-476'
    elif i in ('bordeOtra',): cl, ev = 'Obsoleto', 'reemplazado por Variante 1·2·3 (oculto); la Variante fija bordeSeed al generar'
    elif i in ('bordeSeed', 'wearSeed', 'envSem'): cl, ev = 'Funcional indirectamente', 'fijado por #variante en generate() (aplicarVariante)' + ('' if i != 'envSem' else '; envSem no lo lee la generación (solo ENTORNO_UI)')
    elif re.match(r'^env|^envP', i) and i != 'envSem': cl, ev = 'Experimental', 'panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001)'
    elif re.match(r'^(reconPhotos|reconDerive|reconApplyEvidence|reconReviewer|reconMly|mlyToken|photoTrees)', i) and oculto: cl, ev = 'Conectado pero no validado', 'oculto por decisión de Lucas (sin fotos, 10/12)'
    elif handler or lee: cl, ev = 'Conectado pero no validado', ', '.join(sorted(set(handler + lee)))
    elif deleg: cl, ev = 'Pendiente de investigación', '; '.join(deleg)
    else: cl, ev = 'Sin conexión', 'sin referencia en JS'
    kind = 'acción' if el.name == 'button' or el.get('type') in ('file',) else 'configuración'
    if 'visor' in sec and kind == 'configuración': kind = 'configuración del visor'
    rows.append(dict(id=i, nombre=txt, tipo=tipo, clase=kind, seccion=sec, handler=','.join(handler) or '—', lee=','.join(lee) or '—', escribe=','.join(escribe) or '—',
                     delegacion='; '.join(deleg) or '—', opt='sí' if en_opt else '—', persistencia=persist, ayuda='sí' if i in HELPK else '—', oculto='sí' if oculto else '—',
                     paso=paso, modo=modo, clasificacion=cl, evidencia=ev))
os.makedirs(os.path.join(ROOT, 'docs/evidence/ux_v2'), exist_ok=True)
json.dump(rows, open(os.path.join(ROOT, 'docs/evidence/ux_v2/controles.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
PN = {'1': '1 Proyecto', '2': '2 Recorrido', '3': '3 Entorno', '4': '4 Edición', '5': '5 Revisión', '6': '6 Exportación'}
c = collections.Counter(r['clasificacion'] for r in rows); pm = collections.Counter((r['paso'], r['modo']) for r in rows)
simple_vis = collections.Counter(r['paso'] for r in rows if r['modo'] == 'Simple' and r['clase'] == 'configuración')
out = ['# UX v2 — Matriz de trazabilidad de controles (auditada)', '',
 f'Generada por `tools/pipeline/ux_auditoria_controles.py` (evidencia automática + reglas revisadas a mano). **{len(rows)} controles con id.** Datos crudos: `docs/evidence/ux_v2/controles.json`.', '',
 '- **Handler / Lee / Escribe**: archivo JS donde hay `on*=`/`addEventListener`, lectura `.value/.checked` o escritura. **Delegación**: `PHYSG.on(k)` → `geo_k`; `data-rp-*` → `render_profiles.js`; `ENTORNO_UI`.',
 '- **Persistencia**: «proyecto» = `projectState()` guarda todo `aside input/select` (menos archivo, contraseña y token).', '- **Funcional confirmado** = ejercitado por una prueba real (tester 30/30, partes A/B/C o tests node; la prueba figura en «Evidencia»). Lo demás conectado queda «Conectado pero no validado» hasta que la Etapa E lo pruebe.', '',
 '## Resumen por clasificación', '', '| Clasificación | Controles |', '|---|---|'] + [f'| {k} | {v} |' for k, v in c.most_common()] + ['',
 '## Controles por paso y modo (configuración + acciones)', '', '| Paso | Simple | Avanzado | Diagnóstico |', '|---|---|---|---|'] + \
 [f"| {PN[p]} | {pm[(p,'Simple')]} | {pm[(p,'Avanzado')]} | {pm[(p,'Diagnóstico')]} |" for p in '123456'] + ['',
 'Simple cuenta acciones (botones) y configuraciones; el límite de 12 de la spec se aplica a **controles de configuración visibles**: ' + ', '.join(f"{PN[p]} {simple_vis[p]}" for p in '123456') + '. El paso 4 (visor) son herramientas, no configuración.', '',
 '## Matriz completa', '', '| ID | Nombre actual | Tipo | Clase | Handler | Lee | Delegación | opt() | Persistencia | Ayuda | Oculto | Paso V2 | Modo V2 | Clasificación | Evidencia | Estado V2 |', '|' + '---|' * 16]
for r in rows:
    out.append('| `{id}` | {nombre} | {tipo} | {clase} | {handler} | {lee} | {delegacion} | {opt} | {persistencia} | {ayuda} | {oculto} | {p} | {modo} | {clasificacion} | {evidencia} | Pendiente (D) |'.format(p=PN[r['paso']], **r))
open(os.path.join(ROOT, 'docs/UX_V2_TRACEABILITY_MATRIX.md'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(len(rows), dict(c)); print({PN[p]: simple_vis[p] for p in '123456'})
