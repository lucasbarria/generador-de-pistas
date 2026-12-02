"""Evalúa la compuerta de costuras sobre el piloto v3 reconstruido (debe dar FAIL)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_piloto4/antes_v3_reconstruido")
OUT = Path(__file__).resolve().parent / "evaluacion_costuras_antes.json"


def main() -> None:
    out = []
    for f in sorted(BASE.glob("*.png")):
        r = c.analizar_costuras(f)
        out.append({"archivo": f.name, "resultado": r["resultado"],
                    "costuras": r["costuras"],
                    "max_salto_filas": round(max(r["saltos_filas"]), 2),
                    "max_salto_columnas": round(max(r["saltos_columnas"]), 2)})
        print(json.dumps(out[-1], ensure_ascii=False))
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
