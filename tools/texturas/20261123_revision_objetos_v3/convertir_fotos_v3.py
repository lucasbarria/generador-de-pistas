"""Revisión v3 de objetos — copias PNG nuevas de fotos HEIC propias.

Escribe SOLO en assets_fuente/texturas_fotos/20261123_revision_objetos_v3/fotos_png/.
No lee ni escribe el checkout `-pbr`. No abre Chrome ni Assetto Corsa.
Los HEIC originales se leen (solo lectura) y nunca se modifican.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
from pbr_pipeline import load_heic, sha256_file  # noqa: E402

FOTOS = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / "fotos_png"
REG = AQUI / "fotos_convertidas_v3.json"

# 11 ya usadas + fotos concretas que faltaban en el lote anterior.
IDS = [
    "IMG_6973",  # cabezal de alcantarilla
    "IMG_6997",  # cartel amarillo curva/contracurva (AHORA disponible en HEIC)
    "IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990",  # Bailey / madera tableros
    "IMG_6987", "IMG_6988",  # Bailey citadas en la revisión
    "IMG_7045", "IMG_7046", "IMG_7047",  # guardaganado / celular como escala
    "IMG_7048",  # puente hormigón, baranda naranja
    "IMG_6998", "IMG_6999", "IMG_7001",  # guardarraíl metálico en curva
    "IMG_7044",  # puesto de control/guardaparques (referencia secundaria)
]
LADO = 1200


def font(size, bold=False):
    name = "C:\\Windows\\Fonts\\arialbd.ttf" if bold else "C:\\Windows\\Fonts\\arial.ttf"
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.load_default()


def main() -> None:
    if REG.exists():
        raise FileExistsError(f"No se sobrescribe: {REG}")
    OUT.mkdir(parents=True, exist_ok=True)
    reg = {
        "metodo": "load_heic de tools/texturas/pbr_pipeline.py (sin modificar); "
                  f"copia PNG reducida (lado máximo {LADO} px); HEIC original intacto",
        "fotos": {},
        "limitacion_visual": "Este modelo NO puede ver imágenes; las copias quedan para revisión humana.",
    }
    tumb = []
    for idf in IDS:
        src = FOTOS / f"{idf}.HEIC"
        if not src.is_file():
            raise FileNotFoundError(f"Falta HEIC propio: {src}")
        dst = OUT / f"{idf}.png"
        if dst.exists():
            raise FileExistsError(f"No se sobrescribe: {dst}")
        im, exif = load_heic(src)
        w, h = im.size
        escala = min(1.0, LADO / max(w, h))
        copia = (im.resize((max(1, round(w * escala)), max(1, round(h * escala))),
                           Image.Resampling.LANCZOS) if escala < 1 else im)
        copia.save(dst)
        reg["fotos"][idf] = {
            "heic": str(src), "sha256_heic": sha256_file(src),
            "resolucion_original": [w, h], "resolucion_png": list(copia.size),
            "png": str(dst), "sha256_png": sha256_file(dst),
            "exif": exif,
        }
        t = copia.copy()
        t.thumbnail((360, 270), Image.Resampling.LANCZOS)
        tumb.append((idf, t))
        print(f"[fotos_v3] {idf}: {w}x{h} -> {copia.size}", flush=True)

    cols, cw, ch = 3, 380, 300
    filas = (len(tumb) + cols - 1) // cols
    mont = Image.new("RGB", (cols * cw, filas * ch), (232, 232, 230))
    d = ImageDraw.Draw(mont)
    f = font(15, True)
    for i, (idf, t) in enumerate(tumb):
        x, y = (i % cols) * cw, (i // cols) * ch
        d.text((x + 8, y + 4), idf, fill=(10, 10, 10), font=f)
        mont.paste(t, (x + (cw - t.width) // 2, y + 26))
    montaje = OUT / "_montaje_inspeccion_v3.png"
    if montaje.exists():
        raise FileExistsError(f"No se sobrescribe: {montaje}")
    mont.save(montaje)
    reg["montaje"] = {"archivo": str(montaje), "sha256": sha256_file(montaje)}
    REG.write_text(json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[fotos_v3] montaje: {montaje}", flush=True)


if __name__ == "__main__":
    main()
