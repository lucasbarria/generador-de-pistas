"""Etapa B — arma hojas de contacto a partir de los renders headless de Blender.

Entrada: tools/texturas/20261123_etapaB/_renders_modelos/** y frag_modelos.json.
Salida: docs/texturas/contact_sheets/20261123_etapaB/modelos/<id>.png y
        docs/texturas/contact_sheets/20261123_etapaB/contact_etapaB_pasto_en_plano.png.
No sobrescribe nada.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = ROOT / "tools" / "texturas" / "20261123_etapaB"
RENDERS = AQUI / "_renders_modelos"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB" / "modelos"
ANGULOS = [("frente", "frente (-Y)"), ("tres_cuartos", "3/4"), ("cenital", "cenital")]
REG = json.loads((AQUI / "frag_modelos.json").read_text(encoding="utf-8"))


def font(size, bold=False):
    name = "C:\\Windows\\Fonts\\arialbd.ttf" if bold else "C:\\Windows\\Fonts\\arial.ttf"
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.load_default()


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def main() -> None:
    f18, f14 = font(18, True), font(13)
    for mid, entrada in REG["modelos"].items():
        cw, ch, header, left = 320, 240, 44, 92
        sheet = Image.new("RGB", (left + cw * 3, header + ch * 3), (238, 238, 236))
        d = ImageDraw.Draw(sheet)
        d.text((10, 6), f"{mid} — {entrada['titulo']}", fill=(15, 15, 15), font=f18)
        for j, (_, etiqueta) in enumerate(ANGULOS):
            d.text((left + j * cw + 8, 27), etiqueta, fill=(45, 45, 45), font=f14)
        for i, lod in enumerate(("lod0", "lod1", "lod2")):
            info = entrada["lod"][lod]
            y = header + i * ch
            d.text((6, y + ch // 2 - 16), lod.upper(), fill=(15, 15, 15), font=f14)
            d.text((6, y + ch // 2 + 2), f"{info['triangulos']} tris", fill=(70, 70, 70), font=f14)
            dim = info["dimensiones_m"]
            d.text((6, y + ch // 2 + 20), f"{dim[0]}x{dim[1]}x{dim[2]} m",
                   fill=(70, 70, 70), font=f14)
            for j, ruta in enumerate(info["renders"]):
                im = Image.open(ruta).convert("RGB")
                sheet.paste(im, (left + j * cw, y))
        sheet.save(nuevo(SHEETS / f"{mid}_contacto.png"))

    fotos = REG["renders"]["pasto_en_plano"]
    ims = [Image.open(p).convert("RGB") for p in fotos]
    ancho, alto = 480, 360
    hoja = Image.new("RGB", (ancho * 2, alto + 46), (238, 238, 236))
    d = ImageDraw.Draw(hoja)
    d.text((10, 5), "Pasto de estepa seca en plano — render headless Blender (Cycles, 8 muestras)",
           fill=(15, 15, 15), font=f18)
    for i, (im, et) in enumerate(zip(ims, ["cenital 45°", "rasante"])):
        hoja.paste(im.resize((ancho, alto)), (i * ancho, 46))
        d.text((i * ancho + 10, 26), et, fill=(45, 45, 45), font=f14)
    hoja.save(nuevo(SHEETS.parent / "contact_etapaB_pasto_en_plano.png"))
    print(f"Hojas: {len(REG['modelos'])} modelos + pasto en plano")


if __name__ == "__main__":
    main()
