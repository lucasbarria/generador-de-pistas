"""Coirón v4: más denso y más oscuro, generado con Blender 5.3 (solo vegetación).

No modifica el coirón v3f ni ningún archivo del flujo RBR. Todas las salidas son
nuevas y están dentro de 20261123_piloto4.
"""
from __future__ import annotations

import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dds_writer import write_dxt5
from pbr_pipeline import sha256_file
sys.path.insert(0, str(Path(__file__).resolve().parent))
import generar_piloto4 as g

BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
BLENDER_SCRIPT = Path(__file__).resolve().parents[1] / "blender_coiron_v3.py"
PALETA = Path(__file__).resolve().parent / "coiron_palette_v4.json"
ATLAS = g.BASE / "atlas" / "coiron_procedural_v4"
SHEETS = g.SHEETS
PREFIX = "coiron_v4_card"
MANIFIESTO = g.DOCS / "MANIFIESTO_COIRON_V4.json"


def main() -> None:
    cmd = [str(BLENDER), "--background", "--python", str(BLENDER_SCRIPT), "--",
           "--out", str(ATLAS), "--palette", str(PALETA),
           "--count", "8", "--seed", "67", "--size", "512", "--prefix", PREFIX,
           "--n-min", "220", "--n-max", "260",
           "--pesos", "0.70,0.25,0.05",
           "--ancho-min", "0.0032", "--ancho-max", "0.0058",
           "--refuerzo-corto", "1.20"]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(g.ROOT))
    if proc.returncode:
        raise RuntimeError(f"Blender falló: {proc.stderr[-2500:]}")
    meta = json.loads((ATLAS / f"{PREFIX}_blender_meta.json").read_text(encoding="utf-8"))
    cards = [np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255
             for p in sorted(ATLAS.glob(f"{PREFIX}_*.png"))]
    if len(cards) != 8:
        raise RuntimeError(f"Se esperaban 8 tarjetas, hay {len(cards)}")

    cell = 512
    atlas2 = np.zeros((cell, cell * len(cards), 4), np.float32)
    for i, c in enumerate(cards):
        atlas2[:, i * cell:(i + 1) * cell, :] = c
    atlas1 = cv2.resize(atlas2, (cell // 2 * len(cards), cell // 2),
                        interpolation=cv2.INTER_AREA)
    out2, out1 = ATLAS / "atlas_coiron_procedural_v4_2k.png", ATLAS / "atlas_coiron_procedural_v4_1k.png"
    dds2, dds1 = out2.with_suffix(".dds"), out1.with_suffix(".dds")
    Image.fromarray((np.clip(atlas2, 0, 1) * 255 + 0.5).astype(np.uint8)).save(g.nuevo(out2))
    Image.fromarray((np.clip(atlas1, 0, 1) * 255 + 0.5).astype(np.uint8)).save(g.nuevo(out1))
    info2 = write_dxt5((atlas2 * 255).astype(np.uint8), g.nuevo(dds2))
    info1 = write_dxt5((atlas1 * 255).astype(np.uint8), g.nuevo(dds1))

    bg = Image.new("RGBA", Image.open(out2).size, (205, 205, 205, 255))
    bg.alpha_composite(Image.open(out2).convert("RGBA"))
    sheet = Image.new("RGB", (bg.width, bg.height + 34), (245, 245, 245))
    sheet.paste(bg.convert("RGB"), (0, 34))
    for i in range(len(cards)):
        ImageDraw.Draw(sheet).text((i * cell + 8, 8), f"celda {i+1}",
                                   fill=(10, 10, 10), font=g._font(15))
    sheet_path = SHEETS / "contact_v4_coiron.png"
    sheet.save(g.nuevo(sheet_path))

    cobertura = round(float(np.mean([c[:, :, 3] > 0.5 for c in cards])) * 100, 1)
    bajos = sum(int((c[int(c.shape[0] * 0.6):, :, 3] > 0.5).sum()) for c in cards)
    todos = sum(int((c[:, :, 3] > 0.5).sum()) for c in cards)
    masa_abajo = round(bajos / max(1, todos) * 100, 1)
    paleta = json.loads(PALETA.read_text(encoding="utf-8"))

    veg = {
        "id": "atlas_coiron_procedural_v4", "origen": "procedural", "foto": None,
        "titulo": "Coirón pajizo/ocre oscurecido y más denso (v4)",
        "revision": "v4: 220-260 hojas por tarjeta, 70/25/5 cortas/medias/largas y paleta v3 x0.82",
        "generado": datetime.now().isoformat(timespec="seconds"),
        "blender": {"version": meta["blender_version"], "ejecutable": str(BLENDER),
                    "comando": " ".join(cmd), "meta": str(ATLAS / f"{PREFIX}_blender_meta.json")},
        "paleta": {"archivo": str(PALETA), "fotos_muestreadas": paleta["fuente"],
                   "metodo": paleta["metodo"], "grupos": paleta["grupos"],
                   "factor_oscurecido": 0.82},
        "grid": "8x1", "cell_size_2k": cell, "cell_size_1k": cell // 2,
        "png_2k": str(out2), "png_1k": str(out1), "dds_2k": str(dds2), "dds_1k": str(dds1),
        "dds_info_2k": info2, "dds_info_1k": info1,
        "sha256_2k": sha256_file(out2), "sha256_1k": sha256_file(out1),
        "sha256_dds_2k": sha256_file(dds2), "sha256_dds_1k": sha256_file(dds1),
        "contact_sheet": str(sheet_path),
        "triangulos_por_tarjeta": meta["triangulos_por_tarjeta"],
        "fichas_tarjeta": meta["fichas_tarjeta"],
        "cobertura_media_pct": cobertura, "masa_tercio_inferior_pct": masa_abajo,
        "comparacion_v3f": {"hojas_v3f": "150-180", "hojas_v4": "220-260",
                            "brillo_v4": "0.82 x v3f"},
        "uso_previsto": "GrassFX (TEXTURE, TEXTURE_GRID=8,1) y vegetación estática sin CSP. Tarjetas, no modelos 3D.",
        "licencia": "propia — Lucas Barria (mallas generadas por script; sin assets de terceros)",
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado por Claude",
    }
    g.nuevo(MANIFIESTO).write_text(json.dumps(veg, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"manifiesto": str(MANIFIESTO), "contacto": str(sheet_path),
                      "cobertura_pct": cobertura, "masa_inferior_pct": masa_abajo,
                      "estado": veg["estado"]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
