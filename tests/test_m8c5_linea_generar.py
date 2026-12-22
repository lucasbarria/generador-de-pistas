# M8-C5: tools/estabilidad/linea_generar.py no revienta con una consola cp1252 (Windows) cuando los mensajes traen '≈' u otros
# caracteres fuera de cp1252 (antes: UnicodeEncodeError). Json sintético, sin Chrome.
import json, os, subprocess, sys
from pathlib import Path
RAIZ = Path(__file__).resolve().parent.parent

def test_linea_generar_consola_cp1252(tmp_path):
    d = {'km': 40, 'modoGPU': 'swiftshader', 'pasos': [{'op': 'cargarGenerar', 'ok': False, 'colgado': False, 'ms': 2970000, 'estado': {'meshesModelo': 10, 'triangulos': 99, 'heapMB': 5109}}],
         'etapasGenerar': [[0, 'prog: Elevación: 10 tiles'], [71000, 'prog: Textura del camino: tramo 1 de 500 (≈ 6,1 km por tramo) → sigue']],
         'lineaGenerar': [{'s': 15, 'rssMB': 4000, 'heapMB': 4700, 'cpuHiloPct': 97}]}
    f = tmp_path / 'r.json'; f.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
    env = dict(os.environ, PYTHONIOENCODING='cp1252', PYTHONUTF8='0')
    r = subprocess.run([sys.executable, str(RAIZ / 'tools' / 'estabilidad' / 'linea_generar.py'), str(f)], capture_output=True, env=env)
    assert r.returncode == 0, r.stderr.decode('utf-8', 'replace')
    out = r.stdout.decode('utf-8')
    assert '≈' in out and 'Textura del camino' in out and 'heap máx 4700 MB' in out
