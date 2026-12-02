"""objetos_final — copias PNG de fotos HEIC propias para inspección visual.

NO modifica los HEIC originales ni carpetas de etapas anteriores. Usa
tools/texturas/pbr_pipeline.py:load_heic (sin modificar) y escribe solo en
assets_fuente/texturas_fotos/20261123_objetos_final/fotos_png/ y un montaje.

Uso: python tools/texturas/20261123_objetos_final/convertir_fotos_objetos_final.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
TOOLS = ROOT / "tools" / "texturas"
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import load_heic, sha256_file  # noqa: E402

FOTOS = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_objetos_final" / "fotos_png"
IDS = ["IMG_6985", "IMG_6986", "IMG_6987", "IMG_6988", "IMG_6989", "IMG_6990",
       "IMG_7048", "IMG_6973", "IMG_7045", "IMG_7046", "IMG_7047"]
LADO = 1600  # resolución de la copia para inspección (no es la del original)


def font(size, bold=False):
    name = "C:\\Windows\\Fonts\\arialbd.ttf" if bold else "C:\\Windows\\Fonts\\arial.ttf"
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.load_default()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    reg = {"metodo": "load_heic de tools/texturas/pbr_pipeline.py; copia PNG reducida "
                     f"(lado máximo {LADO} px) para inspección visual; HEIC original intacto",
           "fotos": {}}
    tumb = []
    for idf in IDS:
        src = FOTOS / f"{idf}.HEIC"
        dst = OUT / f"{idf}.png"
        im, exif = load_heic(src)
        w, h = im.size
        escala = min(1.0, LADO / max(w, h))
        copia = im.resize((max(1, round(w * escala)), max(1, round(h * escala))),
                          Image.Resampling.LANCZOS) if escala < 1 else im
        copia.save(dst)
        reg["fotos"][idf] = {
            "heic": str(src), "sha256_heic": sha256_file(src),
            "resolucion_original": [w, h], "resolucion_png": list(copia.size),
            "png": str(dst), "sha256_png": sha256_file(dst),
            "exif": exif,
        }
        # Miniatura para montaje: 400x300 con cartel.
        t = copia.copy()
        t.thumbnail((400, 300), Image.Resampling.LANCZOS)
        tumb.append((idf, t))
        print(f"[fotos] {idf}: {w}x{h} -> {copia.size}", flush=True)

    cols, cw, ch = 3, 420, 340
    filas = (len(tumb) + cols - 1) // cols
    mont = Image.new("RGB", (cols * cw, filas * ch), (232, 232, 230))
    d = ImageDraw.Draw(mont)
    f = font(15, True)
    for i, (idf, t) in enumerate(tumb):
        x, y = (i % cols) * cw, (i // cols) * ch
        d.text((x + 8, y + 4), idf, fill=(10, 10, 10), font=f)
        mont.paste(t, (x + (cw - t.width) // 2, y + 26))
    montaje = OUT / "_montaje_inspeccion.png"
    mont.save(montaje)
    reg["montaje"] = {"archivo": str(montaje), "sha256": sha256_file(montaje)}
    (AQUI / "fotos_convertidas.json").write_text(
        json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[fotos] montaje: {montaje}", flush=True)


if __name__ == "__main__":
    main()
