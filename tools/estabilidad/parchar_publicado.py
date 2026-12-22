"""ESTABILIDAD-LARGOS (16/12/2026): arma un index.html de PRUEBA = el index.html publicado con src/core.js y src/editor3d.js
reemplazados por los de esta rama (mismo armado que build.py: core.js sin la línea de module.exports). Sirve para medir antes /
después con exactamente los mismos recursos embebidos (el worktree no tiene los assets LFS para correr build.py).
Uso: python3 tools/estabilidad/parchar_publicado.py --publicado <index.html publicado> --src-pub <carpeta src publicada> --src src --out <html>
No es un build para publicar."""
import argparse, pathlib, sys
a = argparse.ArgumentParser(); a.add_argument('--publicado'); a.add_argument('--src-pub'); a.add_argument('--src', default='src'); a.add_argument('--out')
o = a.parse_args()
html = pathlib.Path(o.publicado).read_text(encoding='utf8')
EXP = "if (typeof module !== 'undefined') module.exports = Core;"
for f, quita in (('core.js', EXP), ('editor3d.js', None)):
    viejo = (pathlib.Path(o.src_pub) / f).read_text(encoding='utf8'); nuevo = (pathlib.Path(o.src) / f).read_text(encoding='utf8')
    if quita: viejo = viejo.replace(quita, ''); nuevo = nuevo.replace(quita, '')
    n = html.count(viejo)
    if n != 1: sys.exit(f'{f}: el publicado no contiene el fuente publicado exactamente una vez ({n})')
    html = html.replace(viejo, nuevo)
pathlib.Path(o.out).write_text(html, encoding='utf8'); print('ok', o.out, len(html))
