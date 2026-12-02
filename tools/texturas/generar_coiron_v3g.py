"""Regenera sólo el coirón del piloto v3 (revisión d) y escribe un manifiesto nuevo.

El intento a quedó en assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/
y no se tocó. Los albedos/mapas v3 tampoco se modifican: este script reemplaza
sólo la entrada `vegetacion` y la hoja de contacto del coirón en una copia del
manifiesto, grabada como MANIFIESTO_PILOTO_V3g.json.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from dds_writer import write_dxt5
from pbr_pipeline import sha256_file

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
OUT = ROOT / "assets_fuente" / "texturas_fotos"
ATLAS = OUT / "atlas"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets"
DOCS = ROOT / "docs" / "texturas"
TOOLS = ROOT / "tools" / "texturas"
BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
PREFIX = "coiron_v3g_card"


def _nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe archivo existente: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _font(size: int):
    for p in ("C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def build() -> dict:
    palette_path = TOOLS / "coiron_palette_v3.json"
    cards_dir = ATLAS / "coiron_procedural_v3g"
    cmd = [str(BLENDER), "--background", "--python",
           str(TOOLS / "blender_coiron_v3.py"), "--", "--out", str(cards_dir),
           "--palette", str(palette_path), "--count", "8", "--seed", "67",
           "--size", "512", "--prefix", PREFIX,
           "--n-min", "260", "--n-max", "320",
           "--pesos", "0.75,0.20,0.05",
           "--ancho-min", "0.0036", "--ancho-max", "0.0062",
           "--refuerzo-corto", "1.18"]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT))
    if proc.returncode:
        raise RuntimeError(f"Blender falló: {proc.stderr[-2500:]}")
    meta = json.loads((cards_dir / f"{PREFIX}_blender_meta.json").read_text(encoding="utf-8"))

    cards = []
    for p in sorted(cards_dir.glob(f"{PREFIX}_*.png")):
        cards.append((p, np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255))
    cell = 512
    atlas2 = np.zeros((cell, cell * len(cards), 4), np.float32)
    for i, (_, c) in enumerate(cards):
        atlas2[:, i * cell:(i + 1) * cell, :] = c
    atlas1 = cv2.resize(atlas2, (cell // 2 * len(cards), cell // 2),
                        interpolation=cv2.INTER_AREA)
    out2 = ATLAS / "atlas_coiron_procedural_v3g_2k.png"
    out1 = ATLAS / "atlas_coiron_procedural_v3g_1k.png"
    Image.fromarray((np.clip(atlas2, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(out2))
    Image.fromarray((np.clip(atlas1, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(out1))
    dds2, dds1 = ATLAS / "atlas_coiron_procedural_v3g_2k.dds", ATLAS / "atlas_coiron_procedural_v3g_1k.dds"
    info2 = write_dxt5((atlas2 * 255).astype(np.uint8), _nuevo(dds2))
    info1 = write_dxt5((atlas1 * 255).astype(np.uint8), _nuevo(dds1))

    bg = Image.new("RGBA", Image.open(out2).size, (205, 205, 205, 255))
    bg.alpha_composite(Image.open(out2).convert("RGBA"))
    label_h = 34
    sheet = Image.new("RGB", (bg.width, bg.height + label_h), (245, 245, 245))
    sheet.paste(bg.convert("RGB"), (0, label_h))
    draw = ImageDraw.Draw(sheet)
    for i in range(len(cards)):
        draw.text((i * cell + 8, 8), f"celda {i + 1}", fill=(10, 10, 10), font=_font(15))
    sheet_path = SHEETS / "contact_v3g_coiron.png"
    sheet.save(_nuevo(sheet_path))

    cobertura = round(float(np.mean([c[:, :, 3] > 0.5 for _, c in cards])) * 100, 1)
    bajos, todos = 0, 0
    for _, c in cards:
        h = c.shape[0]
        bajos += int((c[int(h * 0.6):, :, 3] > 0.5).sum())
        todos += int((c[:, :, 3] > 0.5).sum())
    masa_abajo = round(bajos / max(1, todos) * 100, 1)
    paleta = json.loads(palette_path.read_text(encoding="utf-8"))

    veg = {
        "id": "atlas_coiron_procedural_v3g", "origen": "procedural", "foto": None,
        "titulo": "Coirón pajizo dorado/ocre con base verde grisácea (v3g)",
        "revision": "v3g: densidad y masa inferior corregidas; v3a, v3b, v3c, v3d, v3e y v3f descartados",
        "barrido": "assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/barrido_coiron_alta/barrido_coiron_alta_resultados.json",
        "manifiesto_base": str(DOCS / "MANIFIESTO_PILOTO_V3.json"),
        "blender": {
            "version": meta["blender_version"], "ejecutable": str(BLENDER),
            "comando": " ".join(cmd), "salida_stdout": proc.stdout.strip()[-500:],
            "meta": str(cards_dir / f"{PREFIX}_blender_meta.json"),
        },
        "paleta": {
            "archivo": str(palette_path), "fotos_muestreadas": paleta["fuente"],
            "metodo": paleta["metodo"], "grupos": paleta["grupos"],
            "muestras": paleta["muestras"],
        },
        "grid": "8x1", "cell_size_2k": cell, "cell_size_1k": cell // 2,
        "png_2k": str(out2), "png_1k": str(out1),
        "dds_2k": str(dds2), "dds_1k": str(dds1),
        "dds_info_2k": info2, "dds_info_1k": info1,
        "sha256_2k": sha256_file(out2), "sha256_1k": sha256_file(out1),
        "sha256_dds_2k": sha256_file(dds2), "sha256_dds_1k": sha256_file(dds1),
        "contact_sheet": str(sheet_path),
        "triangulos_por_tarjeta": meta["triangulos_por_tarjeta"],
        "fichas_tarjeta": meta["fichas_tarjeta"],
        "cobertura_media_pct": cobertura,
        "masa_tercio_inferior_pct": masa_abajo,
        "correcciones": meta["correcciones"] + [
            "revisión g: 260-320 hojas, 75% cortas / 20% medias / 5% largas; ancho 0.0036-0.0062; hojas cortas 18% más anchas",
            "parámetros elegidos por barrido automático (barrido_coiron_resultados.json)",
        ],
        "uso_previsto": "GrassFX (TEXTURE, TEXTURE_GRID=8,1) y vegetación estática sin CSP. Tarjetas, no modelos 3D.",
        "licencia": "propia — Lucas Barria (mallas generadas por script; sin assets de terceros)",
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado",
    }

    base = json.loads((DOCS / "MANIFIESTO_PILOTO_V3.json").read_text(encoding="utf-8"))
    base["vegetacion"] = veg
    base["hojas_contacto"] = [h for h in base["hojas_contacto"]
                              if "coiron" not in Path(h["path"]).name]
    base["hojas_contacto"].append({"path": str(sheet_path), "rows": 1,
                                   "bytes": sheet_path.stat().st_size})
    base["revision"] = (
        "v3g: las revisiones a, b, c, d, e y f del coirón se descartaron y están en "
        "_descartados/piloto_v3_descartes/. Los 3 materiales PBR no cambiaron."
    )
    base["antecedentes"].append(
        "docs/texturas/MANIFIESTO_PILOTO_V3.json (revisión a, no modificado)"
    )
    path = DOCS / "MANIFIESTO_PILOTO_V3g.json"
    _nuevo(path).write_text(json.dumps(base, ensure_ascii=False, indent=2), encoding="utf-8")
    return veg


if __name__ == "__main__":
    veg = build()
    print(json.dumps({
        "manifiesto": str(DOCS / "MANIFIESTO_PILOTO_V3g.json"),
        "masa_tercio_inferior_pct": veg["masa_tercio_inferior_pct"],
        "cobertura_media_pct": veg["cobertura_media_pct"],
        "contacto": veg["contact_sheet"],
        "estado": veg["estado"],
    }, ensure_ascii=False, indent=2))
