"""Escribe los manifiestos finales sin regenerar ni sobrescribir nada.

- MANIFIESTO_COMPACTADO_V4B.json: entrada limpia del compactado regenerado.
- MANIFIESTO_PILOTO_V4_FINAL.json: pedregoso + cuneta (v4) y compactado (v4b).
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
CARPETA_B = SETS_B / "piso_ripio_compactado_oeste_v4b"
DOCS_B = g.DOCS / "v4b"
MANIFIESTO_B = DOCS_B / "MANIFIESTO_COMPACTADO_V4B.json"
MANIFIESTO_FINAL = g.DOCS / "MANIFIESTO_PILOTO_V4_FINAL.json"
MOSAICOS_B = DOCS_B / "mosaicos"


def limpio() -> dict:
    mid = "piso_ripio_compactado_oeste_v4b"
    archivos = {}
    for label in ("albedo", "normal", "orm", "height", "detail"):
        res = {}
        for tam in ((2048, 1024) if label != "detail" else (1024,)):
            k = f"{tam//1024}k"
            png = CARPETA_B / f"{mid}_{label}_{k}.png"
            dds = png.with_suffix(".dds")
            res[k] = {"png": str(png), "dds": str(dds),
                      "sha256": g.sha256_file(png) if png.exists() else None,
                      "dds_sha256": g.sha256_file(dds) if dds.exists() else None}
        archivos[label] = res
    variantes = []
    for i in range(1, 5):
        nombre = f"var{i}"
        png = CARPETA_B / f"{mid}_{nombre}_2k.png"
        mascara = CARPETA_B / f"{mid}_{nombre}_mascara_1k.png"
        mosaico = MOSAICOS_B / f"{mid}_{nombre}_mosaico_3x3.png"
        variantes.append({"nombre": nombre, "png": str(png), "sha256": g.sha256_file(png),
                          "mascara": str(mascara), "mosaico_3x3": str(mosaico)})
    revision = c.analizar_costuras(Path(archivos["albedo"]["2k"]["png"]))
    return {
        "id": mid, "titulo": mid.replace("_", " "),
        "fuente": str(g.ORIGINALES / "IMG_6880.HEIC"), "licencia": "propia — Lucas Barria",
        "archivos": {"albedo": {"2k": {"png": archivos["albedo"]["2k"]["png"]}}},
        "variantes": variantes, "archivos_completos": archivos,
        "costuras_corregidas": {"reparacion_iteraciones": 0,
                                "revision_G2": {"resultado": revision["resultado"],
                                                "costuras": revision["costuras"]}},
        "telefono": None,
    }


def main() -> None:
    entrada = limpio()
    original = json.loads((g.DOCS / "MANIFIESTO_PILOTO_V4.json").read_text(encoding="utf-8"))
    doc_b = {"generado": datetime.now().isoformat(timespec="seconds"),
             "motivo": "G2 FAIL del primer guardado por truncamiento; regenerado con redondeo +0.5",
             "material": entrada}
    g.nuevo(MANIFIESTO_B).write_text(json.dumps(doc_b, ensure_ascii=False, indent=2),
                                     encoding="utf-8")

    final = {**original,
             "lote": "piloto_v4_final",
             "generado": datetime.now().isoformat(timespec="seconds"),
             "materiales": [m for m in original["materiales"]
                            if m["id"] != "piso_ripio_compactado_oeste_v4"] + [entrada],
             "correccion": {
                 "compactado": {
                     "motivo": "Primer guardado con truncamiento: G2 FAIL y=143, 11.62 niveles, z=4.04",
                     "solucion": "regenerado con redondeo +0.5 en sets_pbr_v4b",
                     "manifiesto": str(MANIFIESTO_B),
                 },
                 "pedregoso_y_cuneta": "sin cambios respecto a MANIFIESTO_PILOTO_V4.json",
             },
             "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado por Claude"}
    g.nuevo(MANIFIESTO_FINAL).write_text(json.dumps(final, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
    print(json.dumps({"compactado": str(MANIFIESTO_B), "final": str(MANIFIESTO_FINAL),
                      "materiales": [m["id"] for m in final["materiales"]]},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
