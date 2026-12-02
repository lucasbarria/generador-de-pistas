"""Paleta v4: la misma paleta propia v3 oscurecida 18% para coirón más oscuro."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import generar_piloto4 as g

FUENTE = Path(__file__).resolve().parents[1] / "coiron_palette_v3.json"
SALIDA = Path(__file__).resolve().parent / "coiron_palette_v4.json"
FACTOR = 0.82


def main() -> None:
    pal = json.loads(FUENTE.read_text(encoding="utf-8"))
    for grupo in pal["grupos"].values():
        for c in grupo:
            for i in range(3):
                c[i] = round(c[i] * FACTOR, 4)
    pal["palette"] = [c for grupo in pal["grupos"].values() for c in grupo]
    pal["metodo"] = (pal["metodo"] +
                     " v4: mismos grupos de fotos propias, multiplicados por 0.82 para reducer brillo")
    pal["fuente"] = pal["fuente"] + ["derivado: coiron_palette_v3.json"]
    pal["nota"] = "Solo fotos propias de Lucas. Sin assets de terceros."
    g.nuevo(SALIDA).write_text(json.dumps(pal, ensure_ascii=False, indent=2), encoding="utf-8")
    print(SALIDA)


if __name__ == "__main__":
    main()
