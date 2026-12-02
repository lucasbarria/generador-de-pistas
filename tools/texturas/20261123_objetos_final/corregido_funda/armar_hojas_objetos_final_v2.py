"""objetos_final — hojas de contacto (2 vistas) + índice en docs.

Entrada: corregido_funda/frag_contextos.json y corregido_funda/_renders_contextos/**,
generados con ripio v4 (sin funda de celular).
Salida NUEVA: docs/texturas/contact_sheets/objetos_final_v2/<objeto>.png y _INDICE.md.
No sobrescribe nada: aborta si la carpeta de salida ya existe.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "objetos_final_v2"
REG = json.loads((AQUI / "frag_contextos.json").read_text(encoding="utf-8"))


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


def clasifs(objeto: str) -> list[str]:
    return sorted({v["clasificacion"] for v in REG["objetos"][objeto]["parametros"].values()
                   if isinstance(v, dict) and "clasificacion" in v})


def main() -> None:
    if SHEETS.exists():
        raise FileExistsError(f"No se reutiliza salida existente: {SHEETS}")
    for objeto, entrada in REG["objetos"].items():
        for nombre, ruta in entrada["renders"].items():
            if not Path(ruta).is_file():
                raise FileNotFoundError(f"Falta render: {objeto} {nombre} -> {ruta}")
    f20, f15, f12 = font(20, True), font(15), font(12)
    filas = []
    for objeto, entrada in REG["objetos"].items():
        cw, ch, header, footer = 640, 480, 104, 40
        sheet = Image.new("RGB", (cw * 2, header + ch + footer), (236, 237, 235))
        d = ImageDraw.Draw(sheet)
        d.text((12, 6), f"{objeto} — {entrada['forma']}", fill=(12, 12, 12), font=f20)
        fotos = entrada.get("fotos") or []
        origen = entrada.get("fuente_forma", "")
        traza = ", ".join(fotos) if fotos else (origen or "sin ID de foto")
        d.text((12, 36), "Trazabilidad: " + traza, fill=(42, 42, 42), font=f12)
        d.text((12, 55), "Cotas: " + ", ".join(clasifs(objeto)), fill=(42, 42, 42), font=f12)
        d.text((12, 74), "Contexto: ripio v4 SIN funda de celular + pasto real · luz de día · sin exposición especial",
               fill=(42, 42, 42), font=f12)
        d.text((12, 90), "Este modelo NO ve imágenes: inspección visual humana pendiente; no se midió IMG_7047",
               fill=(120, 35, 35), font=f12)
        for j, (nombre, etiqueta) in enumerate([
            ("auto", "(a) altura de auto ~1,2 m"),
            ("tres_cuartos", "(b) 3/4 cercana — detalle de textura"),
        ]):
            d.text((j * cw + 10, header - 16), etiqueta, fill=(20, 20, 20), font=f15)
            with Image.open(entrada["renders"][nombre]) as im:
                img = im.convert("RGB")
                if img.size != (cw, ch):
                    img = img.resize((cw, ch), Image.Resampling.LANCZOS)
                sheet.paste(img, (j * cw, header))
        dim = entrada["lod"]["lod0"]["dimensiones_m"]
        d.text((10, header + ch + 10),
               f"LOD0 {entrada['lod']['lod0']['triangulos']} tris · bbox {dim[0]}×{dim[1]}×{dim[2]} m · "
               f"pivote suelo · texturas of_* PNG+DDS", fill=(55, 55, 55), font=f12)
        sheet.save(nuevo(SHEETS / f"{objeto}.png"))
        filas.append(f"| `{objeto}` | [contacto]({objeto}.png) | {traza} | "
                     f"{', '.join(clasifs(objeto))} | pendiente (sin visión de imagen) |")

    idx = [
        "# Índice — hojas de contacto `objetos_final_v2` (re-render corregido)",
        "",
        "Una hoja PNG por objeto: vista (a) altura de auto ~1,2 m y vista (b) 3/4 cercana,",
        "sobre tramo de ripio real **v4 sin funda de celular**",
        "(`piso_ripio_pedregoso_este_v4_albedo_1k.png`) con pasto real",
        "(`pasto_estepa_seca_etapaB`), luz de día (sol + cielo), exposición 0.",
        "Reemplaza al lote v3, que contenía la funda del celular en el contexto.",
        "La franja negra recta del borde del set de render se reporta como artefacto de set",
        "pendiente, no bloqueante.",
        "",
        "**Limitación:** este modelo NO puede ver imágenes. Las copias PNG de las 11 fotos están en",
        "`assets_fuente/texturas_fotos/20261123_objetos_final/fotos_png/` para revisión humana.",
        "Ninguna cota lineal se declara MEDIDA ni CALCULADA: todas son SUPUESTO. IMG_7047 no fue medida.",
        "",
        "| Objeto | Hoja | Fotos / fuente | Clasificación de cotas | Verificación visual |",
        "|---|---|---|---|---|",
        *filas,
        "",
        "Pendiente de AC (NO ejecutado en este lote): escala 1:1, pivote, sentidos +X/+Y, LOD y",
        "el cabezal enterrado de las alcantarillas con el terreno generado.",
        "",
    ]
    (nuevo(SHEETS / "_INDICE.md")).write_text("\n".join(idx), encoding="utf-8")
    print(f"Hojas: {len(filas)} + índice en {SHEETS}")


if __name__ == "__main__":
    main()
