"""Ejecuta TODAS las compuertas del piloto 4 y escribe el JSON de resultado."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import detector_repeticion as rep
from pbr_pipeline import crop_square, load_heic, to_arr, to_img
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
from generar_piloto4 import TELEFONO_BBOX

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
DOCS = ROOT / "docs" / "texturas" / "20261123_piloto4"
ANTES = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_piloto4" / "antes_v3_reconstruido"

MANIFIESTO = DOCS / "MANIFIESTO_PILOTO_V4_FINAL.json"
INDICE = DOCS / "INDICE_HOJAS_CONTACTO_FINAL.json"
OUT = DOCS / "COMPUERTAS_PILOTO_V4_FINAL.json"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest", type=Path, default=MANIFIESTO)
    ap.add_argument("--indice", type=Path, default=INDICE)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    manifest, indice, out = args.manifest, args.indice, args.out
    m = json.loads(manifest.read_text(encoding="utf-8"))
    variantes_req = [v["nombre"] for v in m["materiales"][0]["variantes"]]

    # G0 — detector validado, sin modificar.
    g0 = rep.analizar_lote(manifest, "piloto_v4_final")

    g1_items, g2_items = [], []
    for mat in m["materiales"]:
        mid = mat["id"]
        archivos = mat["archivos_completos"]
        alb = Path(archivos["albedo"]["2k"]["png"])
        mapas = [alb, Path(archivos["detail"]["1k"]["png"]),
                 Path(archivos["normal"]["2k"]["png"])]
        vars_paths = [Path(v["png"]) for v in archivos.get("variantes", [])]
        # El manifest limpio no trae las variantes completas; se reconstruyen.
        if not vars_paths:
            vars_paths = sorted(alb.parent.glob(f"{mid}_var*_2k.png"))
        tel = mat.get("telefono")

        g1 = {"material": mid}
        if tel:
            # El detector trabaja con PNG: se guarda una copia del recorte usado
            # como fuente (nunca se sobrescribe nada).
            fotos = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_piloto4" / "fotos_origen"
            fotos.mkdir(parents=True, exist_ok=True)
            foto_png = fotos / f"{mid}_fuente_recorte.png"
            if not foto_png.exists():
                im, _ = load_heic(Path(mat["fuente"]))
                to_img(to_arr(crop_square(im, 1.0))).save(foto_png)
            g1["detector_foto_origen"] = c.verificar_objeto_conocido(foto_png, TELEFONO_BBOX)
            g1["foto_origen_recorte"] = str(foto_png)
            g1["verificacion_mascara"] = c.verificar_mascara(
                Path(tel["mascara"]), mapas + vars_paths)
            g1["objeto_en_mapas_finales"] = [
                c.verificar_objeto_conocido(p, TELEFONO_BBOX) for p in [alb] + vars_paths]
            g1["resultado"] = "PASS" if (
                g1["detector_foto_origen"]["resultado"] == "FAIL"
                and g1["verificacion_mascara"]["resultado"] == "PASS"
                and all(x["resultado"] == "PASS" for x in g1["objeto_en_mapas_finales"])) else "FAIL"
        else:
            g1["detector_albedo"] = c.detectar_rectangulo_oscuro(alb)
            g1["resultado"] = g1["detector_albedo"]["resultado"]
        g1_items.append(g1)

        for p in [alb] + vars_paths:
            r = c.analizar_costuras(p)
            g2_items.append({"material": mid, "archivo": p.name,
                             "resultado": r["resultado"],
                             "costuras": r["costuras"],
                             "max_salto": round(max(r["saltos_filas"] + r["saltos_columnas"]), 2)})

    g3 = c.verificar_hojas(indice, variantes_req)

    antes = []
    for f in sorted(ANTES.glob("*.png")):
        r = c.analizar_costuras(f)
        antes.append({"archivo": f.name, "resultado": r["resultado"],
                      "costuras": r["costuras"]})

    gates = {
        "G0_repeticion_detector_validado": {
            "script": str(rep.__file__), "version": rep.VERSION, "umbrales": rep.UMBRALES,
            "resultado": g0["resultado"], "detalle": g0,
        },
        "G1_objetos_extranos": {
            "descripcion": "El detector debe dar FAIL en la foto con celular y PASS en todos los mapas finales; ningún píxel enmascarado puede llegar a albedo/detalle/normal/variantes.",
            "resultado": "PASS" if all(x["resultado"] == "PASS" for x in g1_items) else "FAIL",
            "materiales": g1_items,
        },
        "G2_costuras": {
            "descripcion": "perfil de luminancia por filas/columnas, bandas k=8 a 512 px; FAIL si salto>=10 niveles y z>=4. Se aplica al albedo y a las 4 variantes de cada material.",
            "resultado": "PASS" if all(x["resultado"] == "PASS" for x in g2_items) else "FAIL",
            "antes_piloto_v3_reconstruido": antes,
            "despues_piloto_v4": g2_items,
        },
        "G3_contacto_3x3_por_variante": g3,
    }
    doc = {
        "generado": datetime.now().isoformat(timespec="seconds"),
        "lote": "piloto_v4_final",
        "manifiesto": str(manifest),
        "indice_hojas": str(indice),
        "compuerta_version": c.VERSION,
        "umbrales_compuertas": c.UMBRALES,
        "compuertas": gates,
        "resultado": "PASS" if all(g["resultado"] == "PASS" for g in gates.values()) else "FAIL",
        "nota": "No se declara aprobación visual propia: este agente no puede leer imágenes; las hojas quedan para revisión humana.",
    }
    if out.exists():
        raise FileExistsError(f"No se sobrescribe: {out}")
    out.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "salida": str(out),
        "resultado": doc["resultado"],
        "por_compuerta": {k: v["resultado"] for k, v in gates.items()},
        "G2_fallas": [x["archivo"] for x in g2_items if x["resultado"] == "FAIL"],
        "G1_fallas": [x["material"] for x in g1_items if x["resultado"] == "FAIL"],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
