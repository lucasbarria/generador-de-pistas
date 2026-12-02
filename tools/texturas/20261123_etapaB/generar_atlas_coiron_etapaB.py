"""Etapa B — atlas de coirón para GrassFX de CSP (8 tarjetas, TEXTURE_GRID=8,1).

Usa el método aprobado en el piloto 4 (blender_coiron_v3.py + paleta v4, más
densa y oscura) con semilla nueva, para que las tarjetas sean propias de Etapa B
y no pisen las del piloto. Salidas DXT5 (alfa) + PNG en carpeta nueva.

GrassFX consume este atlas como `TEXTURE = grass_fx/<atlas>.dds` dentro de
`extension/`; la integración la hace otro agente después de la Tarea D.

Solo escribe en las tres carpetas autorizadas. No sobrescribe nada.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from dds_writer import write_dxt5
from pbr_pipeline import sha256_file

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
SCRIPT = TOOLS / "blender_coiron_v3.py"
PALETA = TOOLS / "20261123_piloto4" / "coiron_palette_v4.json"
CARDS = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "atlas" / "coiron_etapaB"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB"
PREFIX = "coiron_etapaB_card"
SEED = 20261123


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def main() -> None:
    if CARDS.exists() and any(CARDS.iterdir()):
        raise FileExistsError(f"Salida existente: {CARDS}")
    cmd = [str(BLENDER), "--background", "--python", str(SCRIPT), "--",
           "--out", str(CARDS), "--palette", str(PALETA),
           "--count", "8", "--seed", str(SEED), "--size", "512",
           "--prefix", PREFIX,
           "--n-min", "220", "--n-max", "260",
           "--pesos", "0.70,0.25,0.05",
           "--ancho-min", "0.0032", "--ancho-max", "0.0058",
           "--refuerzo-corto", "1.20"]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT))
    if proc.returncode:
        raise RuntimeError(f"Blender falló:\n{proc.stdout[-2000:]}\n{proc.stderr[-2500:]}")
    meta = json.loads((CARDS / f"{PREFIX}_blender_meta.json").read_text(encoding="utf-8"))
    cards = []
    for p in sorted(CARDS.glob(f"{PREFIX}_*.png")):
        cards.append(np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255)
    if len(cards) != 8:
        raise RuntimeError(f"Se esperaban 8 tarjetas, hay {len(cards)}")

    cell = 512
    atlas2 = np.zeros((cell, cell * 8, 4), np.float32)
    for i, c in enumerate(cards):
        atlas2[:, i * cell:(i + 1) * cell, :] = c
    atlas1 = cv2.resize(atlas2, (cell // 2 * 8, cell // 2), interpolation=cv2.INTER_AREA)
    out2, out1 = CARDS / "atlas_coiron_etapaB_2k.png", CARDS / "atlas_coiron_etapaB_1k.png"
    dds2, dds1 = CARDS / "atlas_coiron_etapaB_2k.dds", CARDS / "atlas_coiron_etapaB_1k.dds"
    Image.fromarray((np.clip(atlas2, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(out2))
    Image.fromarray((np.clip(atlas1, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(out1))
    info2 = write_dxt5((atlas2 * 255).astype(np.uint8), nuevo(dds2))
    info1 = write_dxt5((atlas1 * 255).astype(np.uint8), nuevo(dds1))

    # Extender color bajo el alfa (evita artefactos de mipmap: H4_ASSETS_PROPUESTA §2.1).
    extendidas = np.zeros_like(atlas2)
    k = np.ones((9, 9), np.uint8)
    for i in range(8):
        c = cards[i]
        rgb = cv2.dilate((c[:, :, :3] * 255).astype(np.uint8), k)
        a = c[:, :, 3:4]
        extendidas[:, i * cell:(i + 1) * cell, :] = np.concatenate([rgb / 255, a], axis=2)
    ext_path = CARDS / "atlas_coiron_etapaB_2k_color_extendido.png"
    Image.fromarray((np.clip(extendidas, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(ext_path))

    bg = Image.new("RGBA", Image.open(out2).size, (205, 205, 205, 255))
    bg.alpha_composite(Image.open(out2).convert("RGBA"))
    sheet = Image.new("RGB", (bg.width, bg.height + 34), (245, 245, 245))
    sheet.paste(bg.convert("RGB"), (0, 34))
    draw = ImageDraw.Draw(sheet)
    for i in range(8):
        draw.text((i * cell + 8, 8), f"celda {i + 1}", fill=(10, 10, 10))
    sheet_path = SHEETS / "contact_etapaB_coiron_atlas.png"
    sheet.save(nuevo(sheet_path))

    cobertura = round(float(np.mean([c[:, :, 3] > 0.5 for c in cards])) * 100, 1)
    bajos = sum(int((c[int(c.shape[0] * 0.6):, :, 3] > 0.5).sum()) for c in cards)
    todos = sum(int((c[:, :, 3] > 0.5).sum()) for c in cards)
    frag = {
        "id": "atlas_coiron_etapaB",
        "titulo": "Atlas de coirón seco para GrassFX de CSP — Etapa B",
        "origen": "procedural",
        "paleta": {
            "archivo": str(PALETA), "sha256": sha256_file(PALETA),
            "fotos": ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"],
            "metodo": "familias cromáticas de estepa de Lucas; v4 = v3 ×0.82 (más oscuro)",
        },
        "blender": {
            "ejecutable": str(BLENDER), "version": meta["blender_version"],
            "script": str(SCRIPT), "comando": " ".join(cmd),
            "semilla": SEED, "meta": str(CARDS / f"{PREFIX}_blender_meta.json"),
            "stdout": proc.stdout.strip()[-400:],
            "triangulos_por_tarjeta": meta["triangulos_por_tarjeta"],
        },
        "grid": "8x1", "textura_grid_csp": "8, 1",
        "celda_px": [512, 512], "canal_alfa": "A=yes (DXT5)",
        "instalacion_prevista": "content/tracks/<pista>/extension/grass_fx/atlas_coiron_etapaB_1k.dds; TEXTURE = grass_fx/atlas_coiron_etapaB_1k.dds",
        "nota_color": "Tarjetas a color completo según convención del repo (v3g/v4 aprobados para prueba en AC). Variante con R/B en negro para tomar color de superficie no generada; documentada en H4_ASSETS_PROPUESTA §2.1.",
        "archivos": {
            "png_2k": {"path": str(out2), "sha256": sha256_file(out2)},
            "png_1k": {"path": str(out1), "sha256": sha256_file(out1)},
            "dds_2k": {"path": str(dds2), "sha256": sha256_file(dds2), "info": info2},
            "dds_1k": {"path": str(dds1), "sha256": sha256_file(dds1), "info": info1},
            "png_color_extendido_2k": {"path": str(ext_path), "sha256": sha256_file(ext_path)},
            "contacto": str(sheet_path),
        },
        "qa": {"cobertura_media_pct": cobertura,
               "masa_tercio_inferior_pct": round(bajos / max(1, todos) * 100, 1)},
        "licencia": "propia — Lucas Barria (mallas procedurales generadas por script del proyecto; paleta de fotos propias; sin descargas)",
        "estado": "LISTO PARA REVISIÓN — no aprobado; juicio final en AC",
    }
    (AQUI / "frag_atlas.json").write_text(json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"id": frag["id"], "qa": frag["qa"],
                      "tarjetas": len(cards), "estado": frag["estado"]}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()