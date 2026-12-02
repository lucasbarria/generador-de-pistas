import shutil
from pathlib import Path
root=Path(r'C:\Users\Lucas\generador-de-pistas')
dst=root/'tools/texturas/20261123_tarea_f/_descartados'
dst.mkdir(exist_ok=True)
for f in ['_append_main.py','_fix_v2.py','_patch_gate.py','_patch_tries.py','_patch_v2.py','_tf_v2_tail.py','_cleanup.py']:
    p=root/'tools/texturas/20261123_tarea_f'/f
    if p.exists(): shutil.move(str(p), str(dst/f))
m=root/'docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F_v2.json'
if m.exists(): shutil.move(str(m), str(root/'docs/texturas/20261123_tarea_f/_descartados/COMPUERTAS_TAREA_F_v2_intento01_g0_fail.json'))
print('ok')
