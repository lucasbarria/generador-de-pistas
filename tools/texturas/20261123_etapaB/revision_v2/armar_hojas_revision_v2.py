"""Revisión v2 — hojas de contacto de los 6 modelos corregidos.

Entrada: _renders_modelos_v2/** y frag_modelos_revision_v2.json.
Salida: docs/texturas/contact_sheets/20261123_etapaB/revision_v2/<id>_contacto.png
        y una hoja resumen con fotos citadas por modelo.
No sobrescribe nada.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB" / "revision_v2"
REG = json.loads((AQUI / "frag_modelos_revision_v2.json").read_text(encoding="utf-8"))
ANGULOS = [("frente", "frente (-Y)"), ("tres_cuartos", "3/4"), ("cenital", "cenital")]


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
    f18, f14, f12 = font(18, True), font(13), font(11)
    for mid, entrada in REG["modelos"].items():
        cw, ch, header, left = 320, 240, 66, 104
        sheet = Image.new("RGB", (left + cw * 3, header + ch * 3), (238, 238, 236))
        d = ImageDraw.Draw(sheet)
        d.text((10, 4), f"{mid} — {entrada['titulo']}", fill=(15, 15, 15), font=f18)
        fotos = entrada["lod"]["lod0"].get("fotos") or []
        origen = entrada["lod"]["lod0"].get("fuente_forma", "")
        d.text((10, 25), "Fotos: " + (", ".join(fotos) if fotos else origen),
               fill=(45, 45, 45), font=f12)
        d.text((10, 42), "Formas por describir, requiere revisión visual; cotas SUPUESTO salvo color muestreado",
               fill=(110, 45, 45), font=f12)
        for j, (_, etiqueta) in enumerate(ANGULOS):
            d.text((left + j * cw + 8, header - 17), etiqueta, fill=(45, 45, 45), font=f14)
        for i, lod in enumerate(("lod0", "lod1", "lod2")):
            info = entrada["lod"][lod]
            y = header + i * ch
            d.text((6, y + ch // 2 - 20), lod.upper(), fill=(15, 15, 15), font=f14)
            d.text((6, y + ch // 2 - 2), f"{info['triangulos']} tris", fill=(70, 70, 70), font=f14)
            dim = info["dimensiones_m"]
            d.text((6, y + ch // 2 + 16), f"{dim[0]}x{dim[1]}x{dim[2]} m",
                   fill=(70, 70, 70), font=f14)
            for j, ruta in enumerate(info["renders"]):
                im = Image.open(ruta).convert("RGB")
                sheet.paste(im, (left + j * cw, y))
        sheet.save(nuevo(SHEETS / f"{mid}_contacto.png"))

    # Resumen de trazabilidad: qué foto y qué tipo de cota por modelo.
    cw, ch = 320, 116
    hoja = Image.new("RGB", (cw * 2, 60 + ch * 3), (238, 238, 236))
    d = ImageDraw.Draw(hoja)
    d.text((10, 5), "Revisión v2 — trazabilidad de fotos y cotas", fill=(15, 15, 15), font=f18)
    d.text((10, 30), "Este modelo no ve imágenes: forma por describir; sin medidas lineales extraídas",
           fill=(110, 45, 45), font=f12)
    for i, (mid, entrada) in enumerate(REG["modelos"].items()):
        p = entrada["lod"]["lod0"]
        x, y = (i % 2) * cw, 60 + (i // 2) * ch
        d.text((x + 10, y + 4), mid, fill=(15, 15, 15), font=f14)
        fotos = p.get("fotos") or [p.get("fuente_forma", "sin ID")]
        d.text((x + 10, y + 24), "Foto: " + ", ".join(fotos), fill=(45, 45, 45), font=f12)
        clasif = sorted({v["clasificacion"] for v in p["parametros"].values()
                         if isinstance(v, dict) and "clasificacion" in v})
        d.text((x + 10, y + 42), "Cota/color: " + ", ".join(clasif), fill=(45, 45, 45), font=f12)
        d.rectangle([x + 6, y + 2, x + cw - 6, y + ch - 6], outline=(170, 170, 170), width=1)
    hoja.save(nuevo(SHEETS / "resumen_trazabilidad_v2.png"))
    print(f"Hojas v2: {len(REG['modelos'])} modelos + resumen")


if __name__ == "__main__":
    main()
