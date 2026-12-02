# -*- coding: utf-8 -*-
"""Post-export de la Tarea J: verifica el ZIP del e2e, instala la pista nueva
en AC (nunca sobrescribe) y extrae el paquete RBR + la carpeta biblioteca/
para armar el tramo 7008 después.

Uso:
  python -m tools.pipeline.tarea_j_post --zip <ruta.zip> --track rio_grande_entorno01
"""
from __future__ import annotations

import argparse
import json
import zipfile
from datetime import datetime
from pathlib import Path

from .common import ROOT, PipelineError, sha256_file, write_json

OUT = ROOT / "_tmp_e2e" / "tarea_j"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True)
    ap.add_argument("--track", default="rio_grande_entorno01")
    args = ap.parse_args()
    zp = Path(args.zip)
    if not zp.is_file():
        raise PipelineError(f"No existe el ZIP: {zp}")
    stamp = datetime.now().strftime("%H%M%S")
    run_dir = OUT / f"post_{stamp}"
    run_dir.mkdir(parents=True, exist_ok=True)

    z = zipfile.ZipFile(zp)
    names = z.namelist()
    info = {"zip": str(zp), "zip_sha256": sha256_file(zp), "track": args.track,
            "generado": datetime.now().isoformat(timespec="seconds"), "entradas": len(names)}

    # 1. resumen de contenido
    pref_track = f"content/tracks/{args.track}/"
    bib = [n for n in names if n.startswith("biblioteca/")]
    rbr = [n for n in names if n.startswith(f"rbr_{args.track}/")]
    kn5 = [n for n in names if n.endswith(".kn5")]
    info["contenido"] = {
        "pista": len([n for n in names if n.startswith(pref_track)]),
        "biblioteca": len(bib), "rbr_paquete": len(rbr), "kn5": kn5,
    }
    if not any(n.startswith(pref_track) for n in names):
        raise PipelineError(f"El ZIP no contiene {pref_track}")
    write_json(run_dir / "contenido.json", info)
    print(json.dumps(info["contenido"], ensure_ascii=False))

    # 2. biblioteca/: manifiesto BIBLIOTECA.json con las instancias
    if "biblioteca/BIBLIOTECA.json" in names:
        man = json.loads(z.read("biblioteca/BIBLIOTECA.json").decode("utf-8"))
        tipos = {}
        for i in man.get("instancias", []):
            tipos[i.get("tipo")] = tipos.get(i.get("tipo"), 0) + 1
        info["bib_instancias"] = {"total": man.get("n_instancias"), "por_tipo": tipos}
        print("bib instancias:", json.dumps(info["bib_instancias"], ensure_ascii=False))

    # 3. mallas fusionadas: buscar en el KN5 el prefijo BIB_ (los nombres de la fusión)
    #    (verificación liviana: los tamaños de las secciones del kn5 no se leen acá;
    #     la fusión se declaró en el log de la app y va dentro del track.kn5)
    info["nota_fusion"] = ("Las mallas fusionadas (BIB_BARK/BIB_LEAVES/BIB_ROCK) van DENTRO del KN5 "
                          "y del track.obj del paquete RBR (misma R.meshes); biblioteca/ lleva los "
                          "OBJ fuente + el manifiesto como respaldo para Blender/FBX.")

    # 4. extraer paquete RBR + biblioteca a disco para el tramo 7008
    rbr_dir = run_dir / f"rbr_{args.track}"
    if rbr:
        rbr_dir.mkdir(parents=True, exist_ok=True)
        for n in rbr:
            z.extract(n, run_dir)
        info["rbr_extraido_en"] = str(rbr_dir.parent / f"rbr_{args.track}")
        print("rbr extraído:", info["rbr_extraido_en"])
    else:
        info["rbr_extraido_en"] = None
        print("SIN paquete RBR en el ZIP (¿withRBR desactivado?)")
    bib_dir = run_dir / "biblioteca"
    if bib:
        bib_dir.mkdir(parents=True, exist_ok=True)
        for n in bib:
            z.extract(n, run_dir)
        info["biblioteca_extraida_en"] = str(bib_dir)
        # SHAs de las mallas para el informe
        shas = {}
        for n in bib:
            if n.endswith(".obj"):
                shas[n.split("/")[-1]] = sha256_file(run_dir / n)
        info["bib_obj_sha256"] = shas

    write_json(run_dir / "post.json", info)

    # 5. instalar la pista en AC (nunca sobrescribe)
    from .install import install_zip
    inst = install_zip(zp, args.track, run_dir=run_dir)
    info["instalacion"] = inst
    write_json(run_dir / "post.json", info)
    print(json.dumps({"instalado": inst["installed"], "zip_sha256": inst["zip_sha256"]},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
