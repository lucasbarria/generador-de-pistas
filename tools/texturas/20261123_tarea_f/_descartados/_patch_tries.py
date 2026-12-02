from pathlib import Path
p=Path(r'C:\Users\Lucas\generador-de-pistas\tools\texturas\20261123_tarea_f\regenerar_tarea_f_v2.py')
t=p.read_text(encoding='utf-8')
old="'tries': [{'i': i, 'pasa': t['post']['pasa'], 'G0': t['post']['G0_repeticion']['pass'], 'G1': t['post']['G1_objetos']['pass'], 'G2': t['post']['G2_costuras']['pass']} for i, t in enumerate(tries)],"
new="'tries': [{'i': i, 'seed': tr.get('seed', i), 'pasa': tr['post']['pasa'], 'G0': tr['post']['G0_repeticion']['pass'], 'G1': tr['post']['G1_objetos']['pass'], 'G2': tr['post']['G2_costuras']['pass'], 'mae': tr['post']['G0_repeticion']['parches']['mae'], 'pico': tr['post']['G0_repeticion']['autocorrelacion']['pico']} for i, tr in enumerate(tries)],"
if old not in t:
    print('not found')
else:
    p.write_text(t.replace(old, new), encoding='utf-8')
    print('ok')
