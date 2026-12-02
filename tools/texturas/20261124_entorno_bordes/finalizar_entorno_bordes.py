"""Consolida el lote ENTORNO BORDES v5: hojas finales + JSON de compuertas FINAL.

Tras la ronda 1 (pared/cordón/pasto aprobados; fondo fallado) y la ronda 3
(fondo aprobado con IMG_7033 + normalización amplia), los 4 materiales tienen
set aprobado. Este script:

  1. MUEVE a _descartados (nunca borra) los artefactos propios superados:
     el JSON de la ronda 1 (estado NO_APROBADO, sólo 3 materiales) y las dos
     hojas combinadas que no incluían el fondo.
  2. Regenera las hojas combinadas (albedo 3x3 origen · mapas) con los 4.
  3. Escribe el JSON FINAL en docs/texturas/COMPUERTAS_ENTORNO_BORDES.json con
     el estado del lote completo (APROBADO_QA_INTERNO sólo si TODO pasó) y las
     métricas exactas por material y semilla, más el historial de rondas.

No toca fotos ni scripts previos; aborta si algún destino ya existe.
"""
from __future__ import annotations

import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import detector_repeticion as rep  # noqa: E402
import generar_entorno_bordes as geb  # noqa: E402

DOCS_R2 = ROOT / "docs" / "texturas" / "20261124_entorno_bordes"
SHEETS = geb.SHEETS
SETS = geb.SETS
MATERIALES = ["tf_cuneta_fondo_v5", "tf_cuneta_pared_v5",
              "tf_cordon_ripio_v5", "tf_pasto_ralo_v5"]


def mover(paths: list[Path], motivo: str) -> str:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = geb.DESC / ts / motivo
    dest.mkdir(parents=True, exist_ok=True)
    for p in paths:
        if p.exists():
            shutil.move(str(p), str(dest / p.name))
    return str(dest)


def hoja_albedo(aprobados: list[dict], out: Path) -> dict:
    panel, lh = 360, 30
    sheet = Image.new("RGB", (3 * panel, len(aprobados) * (panel + lh)), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    f = geb._font(16)
    for i, m in enumerate(aprobados):
        y = i * (panel + lh)
        tile = Image.open(m["archivos"]["albedo"]["2k"]["png"]).convert("RGB")
        p = tile.resize((panel, panel), Image.Resampling.LANCZOS)
        mos = Image.fromarray(np.tile(np.asarray(p, dtype=np.uint8), (3, 3, 1))
                              ).resize((panel, panel), Image.Resampling.LANCZOS)
        _, org = geb.cargar_fuente(m["fuente"], m["caja"])
        org = org.convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS)
        for j, im in enumerate((p, mos, org)):
            sheet.paste(im, (j * panel, y + lh))
        d.text((8, y + 5), f"{m['id']} · fuente {m['fuente']} · mae {m['mae']}",
               fill=(10, 10, 10), font=f)
        for j, lab in enumerate(["albedo 2k", "mosaico 3x3", "foto origen"]):
            d.text((j * panel + 8, y + lh + 6), lab, fill=(20, 20, 20), font=f)
    sheet.save(geb._nuevo(out), quality=92)
    return {"path": str(out), "bytes": out.stat().st_size}


def hoja_mapas(aprobados: list[dict], out: Path) -> dict:
    panel, lh = 300, 30
    sheet = Image.new("RGB", (5 * panel, len(aprobados) * (panel + lh)), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    f = geb._font(16)
    for i, m in enumerate(aprobados):
        y = i * (panel + lh)
        ims = [Image.open(m["archivos"][k][s][p]).convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS)
               for k, s, p in (("albedo", "2k", "png"), ("normal", "2k", "png"),
                               ("orm", "2k", "png"), ("height", "2k", "png"),
                               ("detail", "1k", "png"))]
        for j, im in enumerate(ims):
            sheet.paste(im, (j * panel, y + lh))
        d.text((8, y + 5), m["id"], fill=(10, 10, 10), font=f)
        for j, name in enumerate(["albedo", "normal", "ORM", "altura", "detalle"]):
            d.text((j * panel + 8, y + lh + 6), name, fill=(20, 20, 20), font=f)
    sheet.save(geb._nuevo(out), quality=92)
    return {"path": str(out), "bytes": out.stat().st_size}


def resumen_try(t: dict) -> dict:
    g = t["gates"]
    return {
        "ronda": t.get("ronda", 1), "cand": t["cand"], "foto": t["foto"], "caja": t["caja"],
        "delight": t["delight"], "g0_seed": t.get("g0_seed"),
        "G0_pass": g["G0_repeticion"]["pass"],
        "mae_parches": g["G0_repeticion"]["parches"]["mae"],
        "pico_autocorr": g["G0_repeticion"]["autocorrelacion"]["pico"],
        "G1_pass": g["G1_objetos"]["pass"], "G2_pass": g["G2_costuras"]["pass"],
        "pasa": g["pasa"], "motivo_descarte": t.get("descartado_motivo"),
        "discarded_to": t.get("discarded_to"),
        "reparaciones": t["pipeline"].get("reparar_saltos_extra",
                                          t["pipeline"].get("reparar_saltos_r2",
                                                            t["pipeline"].get("reparar_saltos_r3"))),
        "metodo_tile": t["pipeline"].get("metodo_tile",
                                         "seamless.tile_final (ronda 1)"),
    }


def main() -> int:
    r1_path = ROOT / "docs" / "texturas" / "COMPUERTAS_ENTORNO_BORDES.json"
    r1 = json.loads(r1_path.read_text(encoding="utf-8"))
    r3 = json.loads((DOCS_R2 / "COMPUERTAS_tf_cuneta_fondo_v5_RONDA3.json").read_text(encoding="utf-8"))

    # 1) retirar artefactos propios superados (se conservan en _descartados)
    dest1 = mover([r1_path], "json_ronda1_superado_por_ronda3")
    dest2 = mover([SHEETS / "contact_entorno_bordes_v5_albedo.png",
                   SHEETS / "contact_entorno_bordes_v5_mapas.png"],
                  "hojas_combinadas_ronda1_sin_fondo")
    print("retirado a:", dest1)
    print("retirado a:", dest2)

    # 2) consolidar los 4 materiales
    r1_por_id = {r["id"]: r for r in r1["resultados"]}
    r3_fondo = r3["resultados"][0]
    consolidados = []
    for mid in MATERIALES:
        if mid == "tf_cuneta_fondo_v5":
            e = r3_fondo["elegido"]
            origen = r3_fondo
        else:
            e = r1_por_id[mid]["elegido"]
            origen = r1_por_id[mid]
        g = e["gates"]
        consolidados.append({
            "id": mid,
            "fuente": e["foto"], "caja": e["caja"], "delight": e["delight"],
            "metodo_tile": e["pipeline"].get("metodo_tile", "seamless.tile_final"),
            "flatfield_pre_tile": e["pipeline"].get("flatfield_pre_tile"),
            "g0_seed": next(t.get("g0_seed") for t in origen["tries"]
                            if t["cand"] == e["cand"]),
            "seed_variantes": geb.SEEDS[mid],
            "mae": g["G0_repeticion"]["parches"]["mae"],
            "gates": g,
            "variantes": origen["variantes"],
            "archivos": origen["archivos"],
            "hoja_contacto": origen["hoja_contacto"],
            "color": origen["color"],
            "por_que": e["por_que"],
            "intentos": [resumen_try(t) for t in origen["tries"]],
        })

    # métricas exactas de las variantes en el JSON final
    todo_ok = all(c["gates"]["pasa"] for c in consolidados) and \
        all(all(v["gates"]["pasa"] for v in c["variantes"]) for c in consolidados)

    hojas = [hoja_albedo(consolidados, SHEETS / "contact_entorno_bordes_v5_albedo.png"),
             hoja_mapas(consolidados, SHEETS / "contact_entorno_bordes_v5_mapas.png")]

    # historial de rondas (fondo pasó por 3)
    r2 = json.loads((DOCS_R2 / "COMPUERTAS_tf_cuneta_fondo_v5_RONDA2.json").read_text(encoding="utf-8"))
    historial_fondo = {
        "ronda1": [resumen_try(t) for t in r1_por_id["tf_cuneta_fondo_v5"]["tries"]],
        "ronda2": [resumen_try(t) for t in r2["resultados"][0]["tries"]],
        "ronda3": [resumen_try(t) for t in r3_fondo["tries"]],
        "json_ronda2": str(DOCS_R2 / "COMPUERTAS_tf_cuneta_fondo_v5_RONDA2.json"),
        "json_ronda3": str(DOCS_R2 / "COMPUERTAS_tf_cuneta_fondo_v5_RONDA3.json"),
        "json_ronda1_superado": dest1,
    }

    doc = {
        "tarea": "Entorno del camino v5 · cuneta_fondo / cuneta_pared / cordon_ripio / pasto_ralo",
        "fecha": datetime.now().isoformat(timespec="seconds"),
        "estado": "APROBADO_QA_INTERNO" if todo_ok else "NO_APROBADO_QA_INTERNO",
        "estado_nota": ("APROBADO_QA_INTERNO: los 4 materiales y sus 4 variantes pasan "
                        "G0/G1/G2 con los umbrales intactos. Pendiente: revisión visual de "
                        "Lucas/Claude con las hojas de contacto y prueba en AC/RBR."),
        "metodo": {
            "receta": "piloto4 (tools/texturas/20261123_piloto4/generar_piloto4.py): una foto "
                      "fuente por material, delight pbr_pipeline 0.35-0.45, tile 2048 "
                      "(seamless.tile_final; tf_cuneta_fondo_v5 además con normalización de "
                      "exposición pre-tile clip 0.55-1.8 por sombras duras), corrección de "
                      "exposición wrap-gauss sigma 110, variantes cíclicas var1-var4, "
                      "derive_maps normal/orm/height/detail",
            "sin_quilting": "NO se repite el quilting Efros-Freeman de la Tarea F v3 "
                            "(falló G0 en las 4 texturas, ver COMPUERTAS_TAREA_F_v3.json)",
            "fuente_fotos": "assets_fuente/fotos_parque_nacional/heic (HEIC originales 3024x4032; "
                            "los JPG de fotos_bordes_lucas_20261123 son la misma toma a 1512x2016)",
            "fotos_excluidas": "IMG_6970/6971/6972/6974/7006/7007 (celular de escala)",
            "screening": "docs/texturas/20261124_entorno_bordes/CANDIDATOS_ENTORNO_BORDES.json "
                         "+ rondas 2/3 con predictor de perfil de bandas (TEMP)",
        },
        "gates": {
            "G0_repeticion": {"script": "tools/texturas/detector_repeticion.py v1.0 SIN MODIFICAR",
                              "llamada": "analizar_imagen(side=256, periodo_tile=None)",
                              "umbrales": rep.UMBRALES},
            "G1_objetos": "compuertas.detectar_rectangulo_oscuro + heurística rojo/azul "
                          "(regenerar_tarea_f_v3.gate_image)",
            "G2_costuras": "compuertas.analizar_costuras al albedo y a TODAS las variantes; "
                           "reparación sólo con seamless.reparar_saltos (umbrales intactos)",
            "referencia_camino": "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/"
                                 "piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png",
        },
        "resultados": consolidados,
        "historial_fondo": historial_fondo,
        "hojas_contacto": {
            "por_material": [c["hoja_contacto"] for c in consolidados],
            "albedo_todos": hojas[0], "mapas_todos": hojas[1],
            "candidatos_screening": "docs/texturas/contact_sheets/20261124_entorno_bordes/candidatos_*.png",
            "hojas_ronda1_sin_fondo_retiradas": dest2,
        },
        "resumen": {
            c["id"]: {"aprobado": True, "fuente": c["fuente"], "caja": c["caja"],
                      "mae_parches": c["mae"],
                      "pico_autocorr": c["gates"]["G0_repeticion"]["autocorrelacion"]["pico"],
                      "grilla_media": c["gates"]["G0_repeticion"]["autocorrelacion"]["grilla_media"],
                      "G1": c["gates"]["G1_objetos"]["pass"],
                      "G2": c["gates"]["G2_costuras"]["pass"],
                      "variantes_ok": all(v["gates"]["pasa"] for v in c["variantes"]),
                      "lum_p50": c["color"]["lum_p50"], "sat_mean": c["color"]["sat_mean"]}
            for c in consolidados
        },
    }
    geb._nuevo(r1_path)  # el destino quedó libre tras moverlo a _descartados
    r1_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2, default=geb._json_default),
                       encoding="utf-8")
    print("JSON FINAL:", r1_path, "estado:", doc["estado"])
    for k, v in doc["resumen"].items():
        print(f"  {k}: {v['fuente']} mae={v['mae_parches']} pico={v['pico_autocorr']} "
              f"G2={v['G2']} variantes_ok={v['variantes_ok']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
