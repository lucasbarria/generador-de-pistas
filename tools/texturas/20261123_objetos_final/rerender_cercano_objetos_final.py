"""objetos_final — vuelve a renderizar SOLO los 3 objetos pequeños con cámaras cercanas.

Los renders anteriores se mueven a _descartados/ (no se borran). Los FBX y las
texturas NO se tocan; se reimporta cada LOD0 y se arma el mismo contexto.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import blender_contextos_objetos_final as m  # noqa: E402

DESC = AQUI / "_descartados" / "renders_iniciales_objetos_pequenos"
OBJETOS = ["mojon", "cartel", "poste"]


def main() -> None:
    reg = json.loads((AQUI / "frag_contextos.json").read_text(encoding="utf-8"))
    DESC.mkdir(parents=True, exist_ok=True)
    for objeto in OBJETOS:
        for nombre in ("auto", "tres_cuartos"):
            src = Path(reg["objetos"][objeto]["renders"][nombre])
            dst = DESC / src.name
            if src.exists() and not dst.exists():
                shutil.move(str(src), str(dst))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    m.init_mats()
    cam = m.setup_render()
    for objeto in OBJETOS:
        m.clear_meshes()  # conserva cámara y luces
        bpy.ops.import_scene.fbx(filepath=reg["objetos"][objeto]["lod"]["lod0"]["fbx"])
        m.contexto(-4.6)
        poses = m._poses(objeto, m.ALTOS.get(objeto, 1.0))
        for nombre, (pos, aim, lens) in poses.items():
            cam.location = pos
            cam.rotation_euler = (Vector(aim) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            cam.data.lens = lens
            bpy.context.scene.render.filepath = reg["objetos"][objeto]["renders"][nombre]
            bpy.ops.render.render(write_still=True)
            print(f"[rerender] {objeto} {nombre}", flush=True)


if __name__ == "__main__":
    main()
