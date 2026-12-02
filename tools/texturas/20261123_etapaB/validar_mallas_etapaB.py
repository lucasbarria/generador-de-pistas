"""Etapa B — valida los FBX exportados (reimportheadless en Blender 5.3).

Chequea: triángulos por LOD vs. registro, caras degeneradas, UV presente,
normales finitos, pivote en suelo (z_min >= -0.02) y texturas referenciadas
disponibles. Escribe solo qa_mallas.json dentro de tools/texturas/20261123_etapaB.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import bpy

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = ROOT / "tools" / "texturas" / "20261123_etapaB"
REG = json.loads((AQUI / "frag_modelos.json").read_text(encoding="utf-8"))


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out = {"metodo": "reimportación de cada FBX en Blender 5.3 --background y revisión de mallas",
           "umbral_cara_degenerada_m2": 1e-9, "modelos": {}}
    fallos = []
    for mid, entrada in REG["modelos"].items():
        out["modelos"][mid] = {}
        for lod, info in entrada["lod"].items():
            bpy.ops.object.select_all(action='SELECT')
            bpy.ops.object.delete(use_global=False)
            fbx = Path(info["fbx"])
            bpy.ops.import_scene.fbx(filepath=str(fbx))
            bpy.context.view_layer.update()
            meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
            deg = 0
            sin_uv = 0
            normales_mal = 0
            tris = 0
            zmin = 1e9
            texturas = set()
            for ob in meshes:
                me = ob.data
                if not me.uv_layers:
                    sin_uv += 1
                for poly in me.polygons:
                    if poly.area < 1e-9:
                        deg += 1
                    if any(not math.isfinite(v) for v in poly.normal):
                        normales_mal += 1
                    tris += len(poly.vertices) - 2
                for v in me.vertices:
                    zmin = min(zmin, (ob.matrix_world @ v.co).z)
                for mat in me.materials:
                    if mat and mat.use_nodes:
                        for n in mat.node_tree.nodes:
                            if n.type == 'TEX_IMAGE' and n.image:
                                texturas.add(Path(bpy.path.abspath(n.image.filepath)).name)
            faltan = [t for t in texturas if not any(fbx.parent.rglob(t))]
            res = {"triangulos_reimportados": tris,
                   "triangulos_registrados": info["triangulos"],
                   "caras_degeneradas": deg, "mallas_sin_uv": sin_uv,
                   "normales_no_finitos": normales_mal,
                   "z_min_m": round(zmin, 4), "mallas": len(meshes),
                   "texturas_referenciadas": sorted(texturas),
                   "texturas_faltantes": faltan,
                   "pasa": (tris == info["triangulos"] and deg == 0 and sin_uv == 0
                            and normales_mal == 0 and zmin >= -0.02 and not faltan)}
            out["modelos"][mid][lod] = res
            if not res["pasa"]:
                fallos.append(f"{mid}/{lod}: {res}")
    out["pasa"] = not fallos
    out["fallos"] = fallos
    (AQUI / "qa_mallas.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"pasa": out["pasa"], "fallos": fallos[:5],
                      "n_modelos": len(out["modelos"])}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
