"""Revisión v3 de objetos — hojas de contacto NUEVAS + índice.

Entradas (todas nuevas, sin tocar lotes anteriores):
  tools/texturas/20261123_revision_objetos_v3/frag_v3.json
  tools/texturas/20261123_revision_objetos_v3/fotos_convertidas_v3.json
  tools/texturas/20261123_revision_objetos_v3/frag_texturas_v3b.json
  tools/texturas/20261123_revision_objetos_v3/_renders_v3/**

Salida NUEVA:
  docs/texturas/contact_sheets/revision_objetos_v3/<objeto>.png
  docs/texturas/contact_sheets/revision_objetos_v3/_INDICE.md

Todas las hojas llevan el aviso PARA REVISIÓN VISUAL DE CLAUDE — NO APROBADO.
Bailey y puente_madera llevan además PENDIENTE DE APROBACIÓN DE LUCAS/CLAUDE.
No abre Chrome ni AC; no sobrescribe nada.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
from pbr_pipeline import sha256_file  # noqa: E402

SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "revision_objetos_v3"
FRAG = json.loads((AQUI / "frag_v3.json").read_text(encoding="utf-8"))
FOTOS = json.loads((AQUI / "fotos_convertidas_v3.json").read_text(encoding="utf-8"))
TEX = json.loads((AQUI / "frag_texturas_v3b.json").read_text(encoding="utf-8"))

PENDIENTES = {"puente_bailey", "puente_madera"}
#texturas representativas por objeto (nombre base sin prefijo v3b_ ni sufijo _albedo)
MAPA_TEX = {
    "guardaganado": ["acero_oxido", "alambre_oxido", "hormigon_cabezal"],
    "puente_bailey": ["rojo_desgastado", "madera_gris", "blanco_desgastado"],
    "puente_hormigon": ["hormigon_manchado", "naranja_desgastado"],
    "puente_madera": ["madera_gris", "hormigon_manchado"],
    "tranquera": ["madera_gris", "alambre_oxido"],
    "alcantarilla_cano_simple": ["hormigon_cabezal", "boca_oscura", "tierra_talud"],
    "alcantarilla_cano_doble": ["hormigon_cabezal", "boca_oscura", "chapa_oxido"],
    "alcantarilla_cajon": ["hormigon_cabezal", "boca_oscura", "tierra_talud"],
    "galpon": ["chapa_oxido", "acero_oxido"],
    "mojon": ["placa_mojon", "hormigon_manchado"],
    "cartel": ["amarillo_6997", "acero_oxido"],
    "poste": ["madera_gris", "alambre_oxido"],
}

CW, CH = 440, 330
MARGIN, HEADER, FOOT = 18, 92, 42
COLS = 3
FONTS = {}


def font(size: int, bold: bool = False):
    key = (size, bold)
    if key not in FONTS:
        name = "C:\\Windows\\Fonts\\arialbd.ttf" if bold else "C:\\Windows\\Fonts\\arial.ttf"
        try:
            FONTS[key] = ImageFont.truetype(name, size)
        except OSError:
            FONTS[key] = ImageFont.load_default()
    return FONTS[key]


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def panel(canvas: Image.Image, draw: ImageDraw.ImageDraw, img_path: Path | None,
          x: int, y: int, titulo: str, aviso: str = "") -> None:
    """Dibuja un panel con imagen ajustada; si falta, deja el aviso visible."""
    draw.rectangle([x, y, x + CW - 8, y + CH - 8], outline=(120, 120, 118), width=2)
    draw.rectangle([x, y, x + CW - 8, y + 26], fill=(32, 36, 44))
    draw.text((x + 7, y + 5), titulo[:62], fill=(255, 255, 255), font=font(15, True))
    if img_path is None or not Path(img_path).is_file():
        draw.text((x + 14, y + CH // 2 - 10),
                  aviso or "SIN REFERENCIA FOTOGRÁFICA PROPIA",
                  fill=(140, 40, 40), font=font(15, True))
        return
    with Image.open(img_path) as im0:
        im = im0.convert("RGB")
    im.thumbnail((CW - 22, CH - 42), Image.Resampling.LANCZOS)
    canvas.paste(im, (x + (CW - 8 - im.width) // 2, y + 30 + (CH - 38 - im.height) // 2))


def hoja(objeto: str, datos: dict) -> Path:
    estado = datos.get("estado_revision", "PENDIENTE_REVISION")
    pendiente = objeto in PENDIENTES
    filas = 3
    h = HEADER + filas * CH + FOOT
    w = COLS * CW + 2 * MARGIN
    img = Image.new("RGB", (w, h), (238, 237, 233))
    d = ImageDraw.Draw(img)

    d.rectangle([0, 0, w, 58], fill=(24, 28, 34))
    d.text((MARGIN, 9), f"{objeto} — revisión v3", fill=(255, 255, 255), font=font(26, True))
    d.text((MARGIN, 40), f"estado: {estado}", fill=(255, 214, 120), font=font(14))

    color = (176, 34, 34) if pendiente else (150, 84, 20)
    d.rectangle([MARGIN, 64, w - MARGIN, 86], fill=color)
    txt = ("PENDIENTE DE APROBACIÓN DE LUCAS/CLAUDE — NUNCA APROBADO"
           if pendiente else "PARA REVISIÓN VISUAL DE CLAUDE — NO APROBADO")
    d.text((MARGIN + 6, 68), txt, fill=(255, 255, 255), font=font(15, True))

    y0 = HEADER
    renders = datos.get("renders", {})
    panel(img, d, renders.get("auto"), MARGIN, y0, "RENDER 1 — vista auto (ripio v4 sin funda)")
    panel(img, d, renders.get("tres_cuartos"), MARGIN + CW, y0, "RENDER 2 — tres cuartos")

    ids = list(datos.get("fotos") or [])
    if ids:
        ruta0 = FOTOS["fotos"].get(ids[0], {}).get("png")
        panel(img, d, ruta0, MARGIN + 2 * CW, y0, f"FOTO PROPIA — {ids[0]}",
              f"Sin copia PNG de {ids[0]}")
    else:
        panel(img, d, None, MARGIN + 2 * CW, y0, "FOTO PROPIA",
              "SIN FOTO PROPIA — solo descripción del índice/revisión")

    y1 = y0 + CH
    for k, idf in enumerate(ids[1:3]):
        ruta = FOTOS["fotos"].get(idf, {}).get("png")
        panel(img, d, ruta, MARGIN + k * CW, y1, f"FOTO PROPIA — {idf}",
              f"Sin copia PNG de {idf}")
    if len(ids) <= 1:
        nota = datos.get("nota") or datos.get("nota_simbolo") or (
            "sin foto propia: paleta/textura reutilizada de fotos propias de otras estructuras")
        panel(img, d, None, MARGIN, y1, "NOTA DE REFERENCIA", nota[:105])
    if len(ids) <= 2:
        panel(img, d, None, MARGIN + CW, y1, "ESTADO DE LA FORMA",
              (datos.get("forma") or "")[:105])

    y2 = y1 + CH
    bases = MAPA_TEX.get(objeto, [])
    for k, base in enumerate(bases[:3]):
        png = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / \
              "texturas_v3b" / f"v3b_{base}_albedo.png"
        panel(img, d, png, MARGIN + k * CW, y2, f"TEXTURA FOTOGRÁFICA — {base}")

    d.text((MARGIN, h - 30),
           "Fuente: fotos HEIC propias (Lucas) + desgaste/AO procedural. Este agente NO puede ver imágenes.",
           fill=(80, 80, 78), font=font(13))
    d.text((MARGIN, h - 15),
           "Veredicto visual pendiente de Claude. No usar como aprobación ni instalar en AC.",
           fill=(150, 40, 40), font=font(13, True))

    salida = SHEETS / f"{objeto}.png"
    img.save(nuevo(salida))
    return salida


def main() -> None:
    if SHEETS.exists() and any(SHEETS.iterdir()):
        raise FileExistsError(f"No se reutiliza carpeta de hojas: {SHEETS}")
    SHEETS.mkdir(parents=True, exist_ok=True)
    filas = []
    for objeto, datos in FRAG["objetos"].items():
        p = hoja(objeto, datos)
        filas.append((objeto, datos, p))
        print(f"[hojas_v3] {objeto}", flush=True)

    idx = ["# Índice — hojas de contacto revisión objetos v3", "",
           "**ESTADO: PARA REVISIÓN VISUAL DE CLAUDE — NO APROBADO.**", "",
           "Ninguna hoja de este lote constituye aprobación. No se rehízo la funda del celular ",
           "(corrección `objetos_final_v2` intacta). Contexto: ripio v4 sin funda.", "",
           "**Pendientes explícitos de aprobación de Lucas/Claude:** `puente_bailey`, `puente_madera`.", "",
           "| Objeto | Estado | Fotos propias | Hoja (SHA256) |", "|---|---|---|---|"]
    for objeto, datos, p in filas:
        ids = ", ".join(datos.get("fotos") or []) or "NINGUNA"
        idx.append(f"| `{objeto}` | {datos.get('estado_revision', 'PENDIENTE_REVISION')} | {ids} | "
                   f"[{p.name}]({p.name}) — `{sha256_file(p)}` |")
    idx += ["", "## Rutas de entrada usadas", "",
            f"- Render/metadatos: `{AQUI / 'frag_v3.json'}`",
            f"- Fotos convertidas: `{AQUI / 'fotos_convertidas_v3.json'}`",
            f"- Texturas v3b: `{AQUI / 'frag_texturas_v3b.json'}`", "",
            "Los hashes de texturas, fotos, FBX y renders están en ",
            "`docs/texturas/20261123_revision_objetos_v3/INFORME_REVISION_v3.md`."]
    indice = SHEETS / "_INDICE.md"
    indice.write_text("\n".join(idx) + "\n", encoding="utf-8")
    print(f"[hojas_v3] índice: {indice}", flush=True)


if __name__ == "__main__":
    main()
