"""objetos_final — valida entregables y escribe el manifiesto JSON con hashes.

Salidas (solo carpetas propias):
  docs/texturas/20261123_objetos_final/qa_entregables.json
  docs/texturas/20261123_objetos_final/manifiesto_objetos_final.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
TOOLS = ROOT / "tools" / "texturas"
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file  # noqa: E402

DOCS = ROOT / "docs" / "texturas" / "20261123_objetos_final"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "objetos_final"
REG = json.loads((AQUI / "frag_contextos.json").read_text(encoding="utf-8"))
TEX = json.loads((AQUI / "frag_texturas.json").read_text(encoding="utf-8"))
FOTOS = json.loads((AQUI / "fotos_convertidas.json").read_text(encoding="utf-8"))
QA = json.loads((AQUI / "qa_mallas.json").read_text(encoding="utf-8"))
ANALISIS = json.loads((AQUI / "analisis_fotos.json").read_text(encoding="utf-8"))


def info_png(p: Path) -> dict:
    if not p.exists():
        return {"existe": False, "valido": False}
    with Image.open(p) as im:
        w, h = im.size
        a = np.asarray(im.convert("RGB"), dtype=np.float32)
        std = float(a.std())
        valido = w > 0 and h > 0 and std > 1.0
        return {"existe": True, "ancho": w, "alto": h,
                "desviacion_px": round(std, 2), "valido": valido}


def main() -> None:
    DOCS.mkdir(parents=True, exist_ok=True)
    qa = {"criterios": "PNG existe, dimensiones >0, desviación de píxeles >1 (no vacío); "
                       "FBX existe y >0 bytes; QA mallas reimportadas pasa",
          "hojas": {}, "renders": {}, "modelos": {}, "pasa": True}
    for objeto, entrada in REG["objetos"].items():
        r = info_png(SHEETS / f"{objeto}.png")
        qa["hojas"][objeto] = r
        qa["pasa"] &= r["valido"]
        qa["renders"][objeto] = {}
        for nombre, ruta in entrada["renders"].items():
            rr = info_png(Path(ruta))
            rr["sha256"] = sha256_file(Path(ruta))
            qa["renders"][objeto][nombre] = rr
            qa["pasa"] &= rr["valido"]
        qa["modelos"][objeto] = {}
        for lod, info in entrada["lod"].items():
            p = Path(info["fbx"])
            ok = p.exists() and p.stat().st_size > 0 and QA["objetos"][objeto][lod]["pasa"]
            qa["modelos"][objeto][lod] = {"existe": p.exists(), "bytes": p.stat().st_size if p.exists() else 0,
                                          "qa_malla": QA["objetos"][objeto][lod]["pasa"], "valido": ok}
            qa["pasa"] &= ok
    idx = SHEETS / "_INDICE.md"
    qa["indice"] = {"existe": idx.exists(), "bytes": idx.stat().st_size if idx.exists() else 0}
    qa["pasa"] &= qa["indice"]["existe"] and qa["indice"]["bytes"] > 0
    (DOCS / "qa_entregables.json").write_text(
        json.dumps(qa, ensure_ascii=False, indent=2), encoding="utf-8")

    texturas_por_nombre = {Path(t["archivos"]["albedo"]["png"]).name: t for t in TEX["texturas"]}
    man = {
        "id": "manifiesto_objetos_final",
        "descripcion": "trazabilidad foto -> modelo -> textura -> render -> contacto; hashes SHA256",
        "limitacion_visual": ANALISIS["limitacion_visual"],
        "regla_cotas": "Todas las cotas lineales son SUPUESTO. No hay MEDIDAS ni CALCULADAS: "
                       "IMG_7047 no fue medida (sin visión ni focal en EXIF).",
        "fotos": {k: {"heic": v["heic"], "sha256_heic": v["sha256_heic"],
                      "png": v["png"], "sha256_png": v["sha256_png"]}
                  for k, v in FOTOS["fotos"].items()},
        "texturas": {t["nombre"]: {
            "rgb": t["rgb"], "clasificacion_color": t["clasificacion_color"],
            "fotos_citadas": t["fotos_citadas"],
            "archivos": {m: {"png": d["png"], "sha256_png": d["sha256_png"],
                             "dds": d["dds"], "sha256_dds": d["sha256_dds"]}
                         for m, d in t["archivos"].items()}}
            for t in TEX["texturas"]},
        "objetos": {},
        "qa": {"mallas": QA["pasa"], "entregables": qa["pasa"]},
    }
    for objeto, entrada in REG["objetos"].items():
        usadas = sorted({t for lod in QA["objetos"][objeto].values()
                         for t in lod["texturas_referenciadas"]})
        man["objetos"][objeto] = {
            "fotos": entrada.get("fotos", []),
            "fuente_forma": entrada.get("fuente_forma", ""),
            "forma": entrada["forma"],
            "parametros": entrada["parametros"],
            "texturas_usadas": usadas,
            "texturas_detalle": {t: texturas_por_nombre[t] for t in usadas
                                 if t in texturas_por_nombre},
            "modelos": {lod: {"fbx": info["fbx"], "sha256": sha256_file(Path(info["fbx"])),
                              "triangulos": info["triangulos"]}
                        for lod, info in entrada["lod"].items()},
            "renders": {n: {"archivo": r, "sha256": sha256_file(Path(r))}
                        for n, r in entrada["renders"].items()},
            "contacto": {"archivo": str(SHEETS / f"{objeto}.png"),
                         "sha256": sha256_file(SHEETS / f"{objeto}.png")},
        }
    (DOCS / "manifiesto_objetos_final.json").write_text(
        json.dumps(man, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"pasa": qa["pasa"], "hojas": len(qa["hojas"]),
                      "renders": sum(len(v) for v in qa["renders"].values()),
                      "modelos": sum(len(v) for v in qa["modelos"].values())},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
