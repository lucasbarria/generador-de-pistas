# Arma index.html (la app de un solo archivo) a partir de src/.
# Uso: python3 build.py
# También escribe version.json y mete los datos de compilación en la app (BUILD): id = huella del código fuente,
# fecha de compilación y commit real sobre el que se compiló. Nada de esto se escribe a mano.
import base64, hashlib, json, os, subprocess, datetime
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


core = (s / 'core.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = Core;", '')
# Librerías vendorizadas (licencias en src/vendor/). Se incrustan antes que los módulos que las usan.
vendor = '\n'.join(f.read_text(encoding='utf8') for f in sorted((s / 'vendor').glob('*.js')))
recon = recon_bundle(s)
# Tarea J (20261124): farland con la MACRO DE ESTEPA OCRE de Claude (docs/arboles/claude_v1/
# estepa_lejana_macro_v1_2k.png -> JPEG 1k en assets_ui/, ~105 KB) y catálogo de la Biblioteca.
entorno_src = (s / 'entorno.js').read_text(encoding='utf8')
macro_b64 = base64.b64encode((root / 'assets_ui' / 'estepa_lejana_macro_1k.jpg').read_bytes()).decode('ascii')
entorno_src = entorno_src.replace('/*MACRO_ESTEPA*/null', json.dumps('data:image/jpeg;base64,' + macro_b64).replace('</', '<\\/'))
catalogo_bib = json.loads((root / 'assets' / 'biblioteca' / 'catalogo.json').read_text(encoding='utf8'))
app = vendor + '\n' + recon + '\n' + (s / 'rgmask.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = RGMASK;", '') + '\n' + (s / 'rodadas.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.RODADAS = API;", 'G.RODADAS = API;') + '\n' + (s / 'exportkit.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = EXPORTKIT;", '') + '\n' + (s / 'app.js').read_text(encoding='utf8') + '\n' + (s / 'editor3d.js').read_text(encoding='utf8') + '\n' + (s / 'objetos.js').read_text(encoding='utf8') + '\n' + (s / 'agua.js').read_text(encoding='utf8') + '\n' + entorno_src
# Tarea J (20261124): módulo Biblioteca de Claude (mallas al ZIP, el generador guarda solo instancia).
app += '\n' + (s / 'biblioteca.js').read_text(encoding='utf8')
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
photo_dds = root / 'assets_fuente' / 'texturas_rbr' / 'det_ripio_T_tierra_8m_test33.dds'  # test33 (Claude 1/12, Lucas: "calzada pareja a lo ancho y lineal a lo largo"): igual que test32 pero con MANCHAS grandes de tierra 5-20 m reales (el blotch anterior era submetrico = invisible) amplitud +-11 %. Anterior: det_ripio_T_tierra_8m_test32.dds.
if os.environ.get('PISO_DDS'): photo_dds = Path(os.environ['PISO_DDS'])  # Claude 30/11: comparativa de pisos en AC (sin variable, queda el de arriba)
app = app.replace('/*RBR_PHOTO_DDS*/null', json.dumps(base64.b64encode(photo_dds.read_bytes()).decode('ascii')))
# 03/12: atlas de hojas v3 (copas llenas) para los árboles
leaf_png = root / 'assets_fuente' / 'vegetacion' / 'hojas_v3_atlas_2x2.png'
det_png = root / 'assets_fuente' / 'texturas_rbr' / 'detalle_cuneta_ripio_v1.png'
cun_dds = root / 'assets_fuente' / 'texturas_rbr' / 'cuneta_tierra_p5_8m_v9.dds'
app = app.replace('/*CUNETA_DDS*/null', json.dumps(base64.b64encode(cun_dds.read_bytes()).decode('ascii')) if cun_dds.exists() else 'null')
banq_dds = root / 'assets_fuente' / 'texturas_rbr' / 'banquina_mix_8m_v3.dds'
pasto_jpg = root / 'assets_fuente' / 'vegetacion' / 'pasto_7022_talud.jpg'
talud_dds = root / 'assets_fuente' / 'texturas_rbr' / 'talud_mix_8m_v5.dds'
app = app.replace('/*TALUD_DDS*/null', json.dumps(base64.b64encode(talud_dds.read_bytes()).decode('ascii')) if talud_dds.exists() else 'null')
pisos_dir = root / 'assets_fuente' / 'pisos'  # 10/12: pisos de foto (CC0 Poly Haven + nieve de Lucas), ver LICENCIAS.md
pisos = {n: base64.b64encode((pisos_dir / (n + '.jpg')).read_bytes()).decode('ascii') for n in ('asfalto', 'asfalto_mojado', 'tierra', 'nieve', 'hielo') if (pisos_dir / (n + '.jpg')).exists()}
app = app.replace('/*PISOS_JPG*/null', json.dumps(pisos))
app = app.replace('/*PASTO_JPG*/null', json.dumps(base64.b64encode(pasto_jpg.read_bytes()).decode('ascii')) if pasto_jpg.exists() else 'null')
app = app.replace('/*BANQ_DDS*/null', json.dumps(base64.b64encode(banq_dds.read_bytes()).decode('ascii')) if banq_dds.exists() else 'null')
app = app.replace('/*DET_CUNETA_PNG*/null', json.dumps(base64.b64encode(det_png.read_bytes()).decode('ascii')) if det_png.exists() else 'null')
app = app.replace('/*LEAF_ATLAS_PNG*/null', json.dumps(base64.b64encode(leaf_png.read_bytes()).decode('ascii')) if leaf_png.exists() else 'null')
# v10: tiles DXT1 de las fotos de bordes de Lucas (Tarea F2), validados en COMPUERTAS_TAREA_F.json.
# Tarea J (20261124): los DDS de la Tarea F v1/v2/v3 fueron RECHAZADOS (REVISION_CLAUDE_ENTORNO_Y_HORIZONTE);
# estos cinco DDS ahora salen de las texturas APROBADAS de Claude (docs/arboles/claude_v1/ +
# atlas GrassFX v4). tf_transicion se quita: no hay reemplazo aprobado y TF_MAT no lo referencia.
tf_dir = root / 'assets_fuente' / 'texturas_fotos' / '20261123_tarea_f_cunetas'
tf_names = ['tf_cordon_ripio', 'tf_cuneta_fondo', 'tf_cuneta_pared', 'tf_pasto_ralo', 'tf_coiron']
tf_photos = {name: base64.b64encode((tf_dir / (name + '_1k.dds')).read_bytes()).decode('ascii') for name in tf_names}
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
# Tarea D (20261124): panel de entorno nuevo. Marcador /*ENTORNO_UI*/ al final del body del template.
html = html.replace('/*ENTORNO_UI*/', (s / 'entorno_ui.js').read_text(encoding='utf8'))
# UX V2 (10/12/2026): interfaz por pasos detrás de ?ui=v2. Sin el parámetro el módulo no toca nada.
html = html.replace('/*UI_V2*/', (s / 'ui_v2.js').read_text(encoding='utf8') if (s / 'ui_v2.js').exists() else '')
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
