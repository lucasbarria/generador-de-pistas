# Arma index.html (la app de un solo archivo) a partir de src/.
# Uso: python3 build.py [--permitir-faltantes]
#   --permitir-faltantes: SOLO para entornos sin los assets que viven fuera de git (la nube).
#     Un recurso obligatorio NO versionado que falte se avisa y su marcador queda null en vez de abortar.
#     Por defecto (sin el flag) un obligatorio faltante aborta sin escribir index.html.
# Los recursos incrustados se declaran en config/build_manifest.json (SEG-04) y se validan
# TODOS antes de escribir nada (existencia, tamaño mínimo y sha256 si están versionados).
# También escribe version.json y mete los datos de compilación en la app (BUILD): id = huella del código fuente,
# fecha de compilación y commit real sobre el que se compiló. Nada de esto se escribe a mano.
import base64, hashlib, json, os, subprocess, sys, datetime
from pathlib import Path

root = Path(__file__).parent
s = root / 'src'

# Orden explícito de los módulos de reconstrucción. model.js VA PRIMERO: define
# PROVENANCE/DEFAULT_CONFIDENCE que evidence.js captura al cargarse. El orden
# alfabético anterior dejaba evidence.js y geotiff.js antes que model.js.
RECON_ORDER = (
    'model.js',
    'assist.js',
    'ao_diagnostic.js',
    'dem.js',
    'evidence.js',
    'formats.js',
    'geotiff.js',
    'networks.js',
    'photos.js',
)


def recon_bundle(src_dir):
    names = sorted(f.name for f in (src_dir / 'recon').glob('*.js'))
    missing = [n for n in RECON_ORDER if n not in names]
    extra = [n for n in names if n not in RECON_ORDER]
    if missing or extra:
        raise SystemExit(
            'Orden de módulos recon desactualizado. Faltan: ' + (', '.join(missing) or 'ninguno')
            + '; nuevos no declarados: ' + (', '.join(extra) or 'ninguno')
            + '. Actualizá RECON_ORDER en build.py.'
        )
    return '\n'.join((src_dir / 'recon' / n).read_text(encoding='utf8') for n in RECON_ORDER)


def git_base(repo):
    """Devuelve (commit, estado). Nunca inventa un hash: sin Git, base = None."""
    candidates = []
    override = os.environ.get('BUILD_GIT')
    if override:
        candidates.append(override)
    # BUILD_NO_GIT=1 permite verificar el comportamiento sin Git sin depender del PATH
    # de la máquina (tests y builds reproducibles). Nunca inventa un hash.
    if os.environ.get('BUILD_NO_GIT') != '1':
        candidates.append('git')
        if os.name == 'nt':
            candidates.append(r'C:\Program Files\Git\cmd\git.exe')
    for cmd in candidates:
        try:
            r = subprocess.run([cmd, '-C', str(repo), 'rev-parse', 'HEAD'], capture_output=True, text=True, timeout=15)
        except (OSError, subprocess.SubprocessError):
            continue
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip(), 'ok'
    return None, 'unavailable'



def _sha256(path):
    data = path.read_bytes()
    if path.suffix.lower() == '.json':
        data = data.replace(b'\r\n', b'\n')  # git guarda LF; en Windows autocrlf deja CRLF en disco
    return hashlib.sha256(data).hexdigest()


def validar_recursos(root, permitir_faltantes=False, overrides=None):
    """SEG-04: valida config/build_manifest.json ANTES de escribir nada.
    Devuelve {ruta: Path o None}. Aborta (SystemExit) si falta un obligatorio sin --permitir-faltantes,
    si un recurso es más chico que su mínimo o si un versionado no coincide con su sha256."""
    overrides = overrides or {}
    mf = root / 'config' / 'build_manifest.json'
    if not mf.exists():
        raise SystemExit('ERROR build: falta el manifiesto de recursos config/build_manifest.json. No se escribió index.html.')
    manifest = json.loads(mf.read_text(encoding='utf8'))
    errores, avisos, filas, rutas = [], [], [], {}
    for r in manifest['recursos']:
        rel = r['ruta']
        path = overrides.get(rel) or (root / rel)
        tipo = 'obligatorio' if r['obligatorio'] else 'opcional'
        if not path.is_file():
            rutas[rel] = None
            # --permitir-faltantes solo cubre lo NO versionado: lo que está en git no puede faltar en ningún entorno.
            if r['obligatorio'] and (not permitir_faltantes or r.get('versionado')):
                errores.append(f'falta el recurso obligatorio {rel} ({r["marcador"]}): {r.get("descripcion", "")}')
            else:
                motivo = 'obligatorio, permitido por --permitir-faltantes' if r['obligatorio'] else 'opcional'
                avisos.append(f'falta {rel} ({motivo}); {r["marcador"]} queda sin ese recurso')
            filas.append(f'  FALTA  {tipo:<11} {r["marcador"]:<20} {rel}')
            continue
        size = path.stat().st_size
        if size < r['min_bytes']:
            errores.append(f'{path} pesa {size} B, menos que el mínimo {r["min_bytes"]} B ({r["marcador"]})')
        if rel in overrides:
            estado = 'reemplazado por variable de entorno, sin sha256'
        elif r.get('versionado') and not r.get('sha256'):
            estado = 'versionado (fuente editable, sin sha256)'
        elif r.get('versionado'):
            got = _sha256(path)
            if got != r['sha256']:
                errores.append(f'{rel} no coincide con el sha256 del manifiesto (esperado {r["sha256"][:12]}…, hay {got[:12]}…). '
                               'Si lo cambiaste a propósito, actualizá config/build_manifest.json.')
            estado = 'sha256 ok'
        else:
            estado = 'no versionado'
        rutas[rel] = path
        filas.append(f'  ok     {tipo:<11} {r["marcador"]:<20} {rel} ({size:,} B, {estado})')
    print('Recursos del build (config/build_manifest.json):')
    print('\n'.join(filas))
    for a in avisos:
        print('AVISO build: ' + a)
    if errores:
        raise SystemExit('ERROR build: no se escribió index.html.\n' + '\n'.join('  - ' + e for e in errores))
    return rutas


def b64_o_null(path):
    return json.dumps(base64.b64encode(path.read_bytes()).decode('ascii')) if path else 'null'


_args = sys.argv[1:]
_desconocidos = [a for a in _args if a != '--permitir-faltantes']
if _desconocidos:
    raise SystemExit('Argumento desconocido: ' + ' '.join(_desconocidos) + '. Uso: python3 build.py [--permitir-faltantes]')
PHOTO_DDS_REL = 'assets_fuente/texturas_rbr/det_ripio_T_tierra_8m_test33.dds'
_overrides = {PHOTO_DDS_REL: Path(os.environ['PISO_DDS'])} if os.environ.get('PISO_DDS') else {}
REC = validar_recursos(root, '--permitir-faltantes' in _args, _overrides)


core = (s / 'core.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = Core;", '')
# Librerías vendorizadas (licencias en src/vendor/). Se incrustan antes que los módulos que las usan.
vendor = '\n'.join(f.read_text(encoding='utf8') for f in sorted((s / 'vendor').glob('*.js')))
recon = recon_bundle(s)
# Tarea J (20261124): farland con la MACRO DE ESTEPA OCRE de Claude (docs/arboles/claude_v1/
# estepa_lejana_macro_v1_2k.png -> JPEG 1k en assets_ui/, ~105 KB) y catálogo de la Biblioteca.
entorno_src = (s / 'entorno.js').read_text(encoding='utf8')
_macro = REC['assets_ui/estepa_lejana_macro_1k.jpg']
if _macro:
    macro_b64 = base64.b64encode(_macro.read_bytes()).decode('ascii')
    entorno_src = entorno_src.replace('/*MACRO_ESTEPA*/null', json.dumps('data:image/jpeg;base64,' + macro_b64).replace('</', '<\\/'))
catalogo_bib = json.loads((root / 'assets' / 'biblioteca' / 'catalogo.json').read_text(encoding='utf8'))
app = vendor + '\n' + recon + '\n' + (s / 'rgmask.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = RGMASK;", '') + '\n' + (s / 'rodadas.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.RODADAS = API;", 'G.RODADAS = API;') + '\n' + (s / 'huellones.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.HUE = API;", 'G.HUE = API;') + '\n' + (s / 'lateral.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.LATERAL = API;", 'G.LATERAL = API;') + '\n' + (s / 'serrucho.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SERRUCHO = API;", 'G.SERRUCHO = API;') + '\n' + (s / 'pincel.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.PINCEL = API;", 'G.PINCEL = API;') + '\n' + (s / 'arboles.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.ARBED = API;", 'G.ARBED = API;') + '\n' + (s / 'm7_zonas.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7ZONAS = API;", 'G.M7ZONAS = API;') + '\n' + (s / 'm7_senales.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7SENALES = API;", 'G.M7SENALES = API;') + '\n' + (s / 'altimetria.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.ALT = API;", 'G.ALT = API;') + '\n' + (s / 'exportkit.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = EXPORTKIT;", '') + '\n' + (s / 'app.js').read_text(encoding='utf8') + '\n' + (s / 'editor3d.js').read_text(encoding='utf8') + '\n' + (s / 'pincel_editor.js').read_text(encoding='utf8') + '\n' + (s / 'serrucho_editor.js').read_text(encoding='utf8') + '\n' + (s / 'objetos.js').read_text(encoding='utf8') + '\n' + (s / 'arboles_editor.js').read_text(encoding='utf8') + '\n' + (s / 'editor_m9.js').read_text(encoding='utf8') + '\n' + (s / 'agua.js').read_text(encoding='utf8') + '\n' + (s / 'superficie_nucleo.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_NUCLEO = API;", 'G.SUP_NUCLEO = API;') + '\n' + (s / 'efectos_agua.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.EFX_AGUA = API;", 'G.EFX_AGUA = API;') + '\n' + entorno_src
# Tarea J (20261124): módulo Biblioteca de Claude (mallas al ZIP, el generador guarda solo instancia).
app += '\n' + (s / 'biblioteca.js').read_text(encoding='utf8')
app += '\n' + (s / 'superficie_tierra.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_TIERRA = API;", 'G.SUP_TIERRA = API;')  # M7-E: tierra y ripio dinámicos
app += '\n' + (s / 'superficie_nieve.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SUP_NIEVE = API;", 'G.SUP_NIEVE = API;')  # M7-F: nieve y hielo dinámicos
app += '\n' + (s / 'm7_infra.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7INFRA = API;", 'G.M7INFRA = API;')  # M7-G: secciones Infraestructura de tramo y Superficies dinámicas
app += '\n' + (s / 'm7_crono.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M7CRONO = API;", 'G.M7CRONO = API;')  # M7-D: cronómetros
app = app.replace('/*CATALOGO_BIBLIOTECA*/null', json.dumps(catalogo_bib, separators=(',', ':')).replace('</', '<\\/'))
tpl = (s / 'template.html').read_text(encoding='utf8')
# archivos del paquete para Richard Burns Rally (tools/rbr): van dentro de la app, se agregan al ZIP si se pide
rbr = {f.name: f.read_text(encoding='utf8') for f in sorted((root / 'tools' / 'rbr').glob('*')) if f.suffix.lower() in ('.py', '.bat', '.txt')}
# parámetros físicos (Etapa 4): un único archivo, se incrusta en la app
phys = json.loads((root / 'config' / 'parametros_fisicos.json').read_text(encoding='utf8'))
# Manifiesto de canales de los PNG *_ao_rough_h: evidencia medida, sin contrato PBR inventado.
pbr = json.loads((root / 'docs' / 'manifiesto_canales_ao_rough_h.json').read_text(encoding='utf8'))
app = app.replace('/*PHYS*/null', json.dumps(phys, ensure_ascii=False).replace('</', '<\\/'))
app = app.replace('/*AO_MANIFEST*/null', json.dumps(pbr, ensure_ascii=False).replace('</', '<\\/'))
app = app.replace('/*RBR_FILES*/null', json.dumps(rbr, ensure_ascii=False).replace('</', '<\\/'))
# v8b (paso A bis): foto de detalle del camino de RBR 7006, la misma que usa su material (det_ripio_T.dds).
photo_dds = REC[PHOTO_DDS_REL]  # test33 (Claude 1/12, Lucas: "calzada pareja a lo ancho y lineal a lo largo"): igual que test32 pero con MANCHAS grandes de tierra 5-20 m reales (el blotch anterior era submetrico = invisible) amplitud +-11 %. Anterior: det_ripio_T_tierra_8m_test32.dds.
# PISO_DDS (Claude 30/11): comparativa de pisos en AC; se aplica en validar_recursos como reemplazo de PHOTO_DDS_REL.
app = app.replace('/*RBR_PHOTO_DDS*/null', b64_o_null(photo_dds))
# 03/12: atlas de hojas v3 (copas llenas) para los árboles
leaf_png = REC['assets_fuente/vegetacion/hojas_v3_atlas_2x2.png']
det_png = REC['assets_fuente/texturas_rbr/detalle_cuneta_ripio_v1.png']
cun_dds = REC['assets_fuente/texturas_rbr/cuneta_tierra_p5_8m_v9.dds']
app = app.replace('/*CUNETA_DDS*/null', b64_o_null(cun_dds))
banq_dds = REC['assets_fuente/texturas_rbr/banquina_mix_8m_v3.dds']
pasto_jpg = REC['assets_fuente/vegetacion/pasto_7022_talud.jpg']
talud_dds = REC['assets_fuente/texturas_rbr/talud_mix_8m_v5.dds']
app = app.replace('/*TALUD_DDS*/null', b64_o_null(talud_dds))
# 10/12: pisos de foto (CC0 Poly Haven + nieve de Lucas), ver LICENCIAS.md
pisos = {n: base64.b64encode(REC['assets_fuente/pisos/' + n + '.jpg'].read_bytes()).decode('ascii') for n in ('asfalto', 'asfalto_mojado', 'tierra', 'nieve', 'hielo') if REC['assets_fuente/pisos/' + n + '.jpg']}
app = app.replace('/*PISOS_JPG*/null', json.dumps(pisos))
app = app.replace('/*PASTO_JPG*/null', b64_o_null(pasto_jpg))
app = app.replace('/*BANQ_DDS*/null', b64_o_null(banq_dds))
app = app.replace('/*DET_CUNETA_PNG*/null', b64_o_null(det_png))
app = app.replace('/*LEAF_ATLAS_PNG*/null', b64_o_null(leaf_png))
# v10: tiles DXT1 de las fotos de bordes de Lucas (Tarea F2), validados en COMPUERTAS_TAREA_F.json.
# Tarea J (20261124): los DDS de la Tarea F v1/v2/v3 fueron RECHAZADOS (REVISION_CLAUDE_ENTORNO_Y_HORIZONTE);
# estos cinco DDS ahora salen de las texturas APROBADAS de Claude (docs/arboles/claude_v1/ +
# atlas GrassFX v4). tf_transicion se quita: no hay reemplazo aprobado y TF_MAT no lo referencia.
tf_dir = 'assets_fuente/texturas_fotos/20261123_tarea_f_cunetas/'
tf_names = ['tf_cordon_ripio', 'tf_cuneta_fondo', 'tf_cuneta_pared', 'tf_pasto_ralo', 'tf_coiron']
tf_photos = {name: base64.b64encode(REC[tf_dir + name + '_1k.dds'].read_bytes()).decode('ascii') for name in tf_names if REC[tf_dir + name + '_1k.dds']}
app = app.replace('/*TF_PHOTOS*/null', json.dumps(tf_photos, separators=(',', ':')))
html = tpl.replace('/*CORE*/', core).replace('/*APP*/', app)
# Tarea G: perfiles de render por destino. Bloque NUEVO, agregado al final: no reordena ni toca
# TF_PHOTOS / RBR_PHOTO_DDS / phys / recon. Los dos JSON se incrustan dentro del modulo nuevo,
# que se inserta en su propio <script> del template antes de CORE/APP.
render_dir = root / 'config' / 'render'
render_cfg = {name: json.loads((render_dir / (name + '.json')).read_text(encoding='utf8')) for name in ('ac', 'rbr')}
render_module = (s / 'render_profiles.js').read_text(encoding='utf8')
render_module = render_module.replace('/*RENDER_PROFILES*/null', json.dumps(render_cfg, ensure_ascii=False).replace('</', '<\\/'))
html = html.replace('/*RENDER_MODULE*/', render_module)
# Tarea D (20261124): el panel «Entorno nuevo» (src/entorno_ui.js) se retiró el 21/12/2026 (decisión de Lucas; no llegaba a la generación).
# UX V2 (10/12/2026): interfaz por pasos detrás de ?ui=v2. Sin el parámetro el módulo no toca nada.
html = html.replace('/*UI_V2*/', (s / 'ui_v2.js').read_text(encoding='utf8') if (s / 'ui_v2.js').exists() else '')
# M8-B (20/12/2026): pantalla inicial (km/piso/nieve) y trazado automático (Core.trazadoAutomatico). Después de CORE/APP.
html = html.replace('/*INICIO_M8*/', (s / 'trazado_auto.js').read_text(encoding='utf8') + '\n' + (s / 'inicio_m8.js').read_text(encoding='utf8'))
# UX M9: pantalla principal (mapa y recorrido), después de INICIO_M8 (usa sus decisiones y su progreso)
html = html.replace('/*MAPA_M9*/', (s / 'mapa_m9.js').read_text(encoding='utf8'))
# M6 (16/12/2026): importación y edición de pistas KN5 («Pistas existentes»). Módulos puros (también se prueban en Node)
# + la interfaz, en su propio <script> después de UI_V2. No tocan CORE/APP: la generación desde GPX/KML/mapa no cambia.
M6_ORDER = ('kn5_lector.js', 'kn5_escritor.js', 'm6_proyecto.js', 'm6_eje.js', 'm6_clasificador.js', 'm6_importador.js',
            'm6_edicion.js', 'm6_exportar.js', 'm6_rallyproject.js', 'm6_pistajson.js', 'm6_ui.js')
m6_src = '\n'.join((s / n).read_text(encoding='utf8') for n in M6_ORDER).replace('</script', '<\\/script')
if '/*M6*/' not in html:
    raise SystemExit('ERROR build: el template no tiene el marcador /*M6*/.')
html = html.replace('/*M6*/', m6_src, 1)
# Descarga pública de las tres pistas de prueba (28/12/2026): módulo aparte, no toca CORE/APP ni los exportadores.
if '/*PRUEBA_PATAGONICA*/' not in html:
    raise SystemExit('ERROR build: el template no tiene el marcador /*PRUEBA_PATAGONICA*/.')
html = html.replace('/*PRUEBA_PATAGONICA*/', (s / 'prueba_patagonica.js').read_text(encoding='utf8'), 1)
bid = hashlib.sha1(html.encode('utf8')).hexdigest()[:12]
base, base_status = git_base(root)
# La fecha solo cambia si cambia el código. La procedencia (base/baseStatus) se
# actualiza SIEMPRE, aunque el id del bundle sea el mismo: un commit posterior sin
# cambios de fuente no debe dejar un base viejo apuntando a otro commit.
vf = root / 'version.json'
old = json.loads(vf.read_text(encoding='utf8')) if vf.exists() else {}
if old.get('id') == bid:
    info = dict(old)
else:
    now = datetime.datetime.now(datetime.timezone.utc)
    info = {'id': bid, 'date': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'version': now.strftime('%Y.%m.%d') + '+' + bid[:7]}
info['base'] = base
info['baseStatus'] = base_status
vf.write_text(json.dumps(info, indent=1) + '\n', encoding='utf8')
html = html.replace('/*BUILD*/null', json.dumps(info))
(root / 'index.html').write_text(html, encoding='utf8')
print('index.html listo ·', info['version'])
