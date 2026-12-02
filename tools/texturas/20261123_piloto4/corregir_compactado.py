"""Regenera el compactado con el redondeo corregido (compuerta G2).

El albedo v4 inicial se guardó con truncamiento en vez de redondeo; eso dejó un
salto de 11.62 niveles (z=4.04) en y=143. Aquí se regenera SOLO este material en
una carpeta nueva (`sets_pbr_v4b`), sin sobrescribir ningún archivo existente.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import generar_piloto4 as g

BASE = g.BASE
SETS_B = BASE / "sets_pbr_v4b"
DOCS_B = g.DOCS / "v4b"
MANIFIESTO_B = DOCS_B / "MANIFIESTO_COMPACTADO_V4B.json"


def main() -> None:
    g.SETS = SETS_B
    g.DOCS = DOCS_B
    mat = {**next(m for m in g.MATERIALES if m["id"] == "piso_ripio_compactado_oeste_v4"),
           "id": "piso_ripio_compactado_oeste_v4b"}
    res = g.procesar_v4(mat)
    albedo = Path(res["archivos"]["albedo"]["2k"]["png"])
    revision = c.analizar_costuras(albedo)
    doc = {
        "generado": datetime.now().isoformat(timespec="seconds"),
        "motivo": "G2 FAIL por truncamiento al guardar; se regenera con redondeo +0.5",
        "material": res,
        "revision_G2": {"resultado": revision["resultado"], "costuras": revision["costuras"]},
    }
    if MANIFIESTO_B.exists():
        raise FileExistsError(f"No se sobrescribe: {MANIFIESTO_B}")
    MANIFIESTO_B.parent.mkdir(parents=True, exist_ok=True)
    MANIFIESTO_B.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"manifiesto": str(MANIFIESTO_B), "albedo": str(albedo),
                      "G2": revision["resultado"], "costuras": revision["costuras"]},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
