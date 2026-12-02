"""Genera los .js de datos de assets_ui/ (Tarea D, Nivel 1 punto 1, corrección file://).

Cada imagen se emite como un script clásico que define window.__UI_ASSETS[clave] = data:...
Los <script> dinámicos funcionan abriendo index.html por file:// y las data: URL
NO ensucian el canvas (a diferencia de <img src="archivo.webp"> bajo file://).
Los binarios originales NO se tocan: este script solo ESCRIBE en assets_ui/js/.
"""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFESTO = ROOT / 'assets_ui' / 'manifiesto.json'
OUT = ROOT / 'assets_ui' / 'js'


def clave_desde_origen(origen: str) -> str:
    if origen.startswith('PHOTO_TEX.'):
        return origen.split('.', 1)[1]
    return {'APITUR_EMBLEM': 'APITUR_EMBLEM', 'RIPIO_AB': 'RIPIO_AB'}[origen]


def main():
    m = json.loads(MANIFESTO.read_text(encoding='utf8'))
    OUT.mkdir(parents=True, exist_ok=True)
    n = 0
    for item in m['archivos']:
        clave = clave_desde_origen(item['origen'])
        src = ROOT / item['archivo']
        data = src.read_bytes()
        assert len(data) == item['bytes'], f'bytes changed: {src}'
        url = f"data:{item['mime']};base64,{base64.b64encode(data).decode('ascii')}"
        # JSON.stringify del data URL: comillas y barras escapadas dentro de JS.
        js = ('// Generado por tools/ui_perf/generar_assets_ui_js.py — no editar a mano.\n'
              'window.__UI_ASSETS = window.__UI_ASSETS || {};\n'
              'window.__UI_ASSETS[' + json.dumps(clave, ensure_ascii=False) + '] = '
              + json.dumps(url, ensure_ascii=False) + ';\n')
        dst = OUT / (clave + '.js')
        dst.write_text(js, encoding='utf8')
        n += 1
        print(f'{clave}: {dst.name} {dst.stat().st_size} bytes')
    print('generados', n)


if __name__ == '__main__':
    main()
