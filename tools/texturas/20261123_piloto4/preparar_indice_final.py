"""Índice final de hojas + hoja específica del compactado regenerado."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import generar_piloto4 as g

OLD = g.DOCS / "INDICE_HOJAS_CONTACTO.json"
NEW = g.DOCS / "INDICE_HOJAS_CONTACTO_FINAL.json"
SHEET = g.SHEETS / "contact_v4b_compactado_mosaicos.png"
MID = "piso_ripio_compactado_oeste_v4b"
MOS = g.DOCS / "v4b" / "mosaicos"


def main() -> None:
    doc = json.loads(OLD.read_text(encoding="utf-8"))
    doc["filas"].append({
        "material": MID,
        "variantes": [f"var{i}" for i in range(1, 5)],
        "mosaico_3x3": True,
        "hoja": str(SHEET),
    })
    doc["otras_hojas"].append(str(SHEET))
    doc["nota"] = "El compactado se regeneró como v4b (G2); el resto de materiales conserva v4."
    g.nuevo(NEW).write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

    panel, h = 330, 36
    hoja = Image.new("RGB", (2 * panel, 2 * (panel + h)), (245, 245, 245))
    for i in range(4):
        p = MOS / f"{MID}_var{i+1}_mosaico_3x3.png"
        im = Image.open(p).convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS)
        x, y = (i % 2) * panel, (i // 2) * (panel + h)
        hoja.paste(im, (x, y + h))
        ImageDraw.Draw(hoja).text((x + 8, y + 10), f"{MID} · var{i+1} 3x3",
                                  fill=(10, 10, 10), font=g._font(15))
    hoja.save(g.nuevo(SHEET))
    print(json.dumps({"indice": str(NEW), "hoja": str(SHEET)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
