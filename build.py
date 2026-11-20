# Arma index.html (la app de un solo archivo) a partir de src/.
# Uso: python3 build.py
# También escribe version.json y mete los datos de compilación en la app (BUILD): id = huella del código fuente,
# fecha de compilación y commit real sobre el que se compiló. Nada de esto se escribe a mano.
import hashlib, json, os, subprocess, datetime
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
app = vendor + '\n' + recon + '\n' + (s / 'rgmask.js').read_text(encoding='utf8').replace("if (typeof module !== 'undefined') module.exports = RGMASK;", '') + '\n' + (s / 'app.js').read_text(encoding='utf8') + '\n' + (s / 'editor3d.js').read_text(encoding='utf8') + '\n' + (s / 'objetos.js').read_text(encoding='utf8') + '\n' + (s / 'entorno.js').read_text(encoding='utf8')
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
html = tpl.replace('/*CORE*/', core).replace('/*APP*/', app)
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
