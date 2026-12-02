"""v4a · corrige el parche rectangular/costuras del albedo de cuneta S6.

No sobrescribe nada: lee el albedo aprobado `cuneta_finos_rectificados_s6_v3`
y escribe una copia corregida en `assets_fuente/texturas_fotos/20261123_v4a_correcciones/`.
La corrección usa el reparador de saltos de baja frecuencia ya validado en el
piloto 4 (`seamless.reparar_saltos`), sin tocar los umbrales de la compuerta.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))
import compuertas as c  # noqa: E402
from seamless import reparar_saltos  # noqa: E402

SRC = ROOT / ("assets_fuente/texturas_fotos/sets_pbr/cuneta_finos_rectificados_s6_v3/"
              "cuneta_finos_rectificados_s6_v3_albedo_2k.png")
OUT = ROOT / ("assets_fuente/texturas_fotos/20261123_v4a_correcciones/"
              "cuneta_finos_rectificados_s6_v4a_albedo_2k.png")
DOCS = ROOT / "docs/texturas/20261123_v4a"
SHEET = ROOT / "docs/texturas/contact_sheets/contact_v4a_cuneta_3x3.png"


def main() -> None:
    if OUT.exists():
        raise FileExistsError(f"No se sobrescribe: {OUT}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)

    antes_costuras = c.analizar_costuras(SRC)
    antes_objeto = c.detectar_rectangulo_oscuro(SRC)

    with Image.open(SRC) as im:
        a = np.asarray(im.convert("RGB"), dtype=np.float32) / 255
    corregido, historia = reparar_saltos(a, max_iter=10)
    Image.fromarray((np.clip(corregido, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT)

    despues_costuras = c.analizar_costuras(OUT)
    despues_objeto = c.detectar_rectangulo_oscuro(OUT)

    # Mosaico 3x3 de la versión corregida (hoja de contacto obligatoria).
    n = 384
    tile = Image.open(OUT).convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    sheet = Image.new("RGB", (n * 3, n * 3))
    for y in range(3):
        for x in range(3):
            sheet.paste(tile, (x * n, y * n))
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEET)

    reporte = {
        "version": "v4a",
        "fuente": str(SRC),
        "corregido": str(OUT),
        "metodo": "reparar_saltos (compuertas.py + seamless.py del piloto 4), sin cambiar umbrales",
        "iteraciones": len(historia),
        "historia": historia,
        "antes": {"costuras": antes_costuras["resultado"], "razones": antes_costuras["razones"],
                  "objeto": antes_objeto["resultado"], "candidatos": antes_objeto["candidatos"]},
        "despues": {"costuras": despues_costuras["resultado"], "razones": despues_costuras["razones"],
                    "objeto": despues_objeto["resultado"], "candidatos": despues_objeto["candidatos"]},
        "contacto_3x3": str(SHEET),
        "discrimina": (antes_costuras["resultado"] == "FAIL"
                       and despues_costuras["resultado"] == "PASS"),
    }
    (DOCS / "COMPUERTAS_CUNETA_V4A.json").write_text(
        json.dumps(reporte, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: reporte[k] for k in
                      ("iteraciones", "antes", "despues", "discrimina", "corregido")},
                     ensure_ascii=False, indent=2))
    if not reporte["discrimina"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
