"""Evalúa la compuerta de costuras sobre los archivos del piloto v3 (solo lectura)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/sets_pbr")
FILES = [
    BASE / "piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_albedo_2k.png",
    BASE / "piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_var2_2k.png",
    BASE / "cuneta_finos_rectificados_s6_v3/cuneta_finos_rectificados_s6_v3_albedo_2k.png",
    BASE / "cuneta_finos_rectificados_s6_v3/cuneta_finos_rectificados_s6_v3_var2_2k.png",
    BASE / "piso_ripio_compactado_oeste_v3/piso_ripio_compactado_oeste_v3_albedo_2k.png",
    BASE / "piso_ripio_compactado_oeste_v3/piso_ripio_compactado_oeste_v3_var2_2k.png",
    BASE / "piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_var1_2k.png",
    BASE / "piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_var3_2k.png",
    BASE / "piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_var4_2k.png",
]


def main() -> None:
    out = []
    for f in FILES:
        r = c.analizar_costuras(f)
        out.append({"archivo": f.name, "resultado": r["resultado"],
                    "sostenidas": r["costuras_sostenidas"],
                    "picos_filas": r["picos_filas"][:5],
                    "picos_columnas": r["picos_columnas"][:5]})
        print(json.dumps(out[-1], ensure_ascii=False))
    (Path(__file__).resolve().parent / "evaluacion_costuras_v3.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
