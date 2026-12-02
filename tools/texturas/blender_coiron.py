"""Genera tarjetas de coirón pajizo procedurales en Blender 5.3 --background.

No usa fotos ni modelos de terceros: son mallas de hojas finas en abanico con
colores muestreados de las fotos de estepa de Lucas (paleta entregada por
generar_v2.py). Se renderiza cada tarjeta con fondo alfa using emisión plana,
sin luces ni sombras, para que el albedo no tenga iluminación horneada.

Uso (NO mezclar con el Blender 4.5 del flujo RBR):
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" \
    --background --python tools/texturas/blender_coiron.py -- \
    --out <dir> --palette <json> --count 6 --seed 41
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy


def parse_args() -> argparse.Namespace:
    # Blender 5.3 no conserva el marcador "--" en sys.argv al ejecutar --python.
    argv = sys.argv[sys.argv.index("--"):] if "--" in sys.argv else sys.argv[1:]
    if "--out" in argv:
        argv = argv[argv.index("--out"):]
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--palette", required=True)
    p.add_argument("--count", type=int, default=6)
    p.add_argument("--seed", type=int, default=41)
    p.add_argument("--size", type=int, default=512)
    return p.parse_args(argv)


def make_card(index: int, palette: list[list[float]], seed: int, size: int):
    rng = random.Random(seed + index * 977)
    verts: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    colors: list[tuple[float, float, float, float]] = []

    n_blades = rng.randint(48, 72)
    for _ in range(n_blades):
        x0 = rng.uniform(-0.20, 0.20)
        y0 = rng.uniform(-0.02, 0.02)
        height = rng.uniform(0.30, 0.60)
        lean = rng.uniform(-0.28, 0.28)
        bend = rng.uniform(-0.10, 0.10)
        width0 = rng.uniform(0.0035, 0.0065)
        c = palette[rng.randrange(len(palette))]
        jitter = rng.uniform(0.88, 1.12)
        color = tuple(min(1.0, max(0.0, v * jitter)) for v in c) + (1.0,)
        base = len(verts)
        segs = 5
        centres = []
        for i in range(segs + 1):
            t = i / segs
            x = x0 + lean * t + bend * t * t
            y = y0 + 0.008 * math.sin(t * math.pi + index)
            z = 0.004 + height * t
            centres.append((x, y, z))
        for i in range(segs + 1):
            prev, nxt = centres[max(0, i - 1)], centres[min(segs, i + 1)]
            dx, dz = nxt[0] - prev[0], nxt[2] - prev[2]
            length = math.hypot(dx, dz) or 1.0
            nx, nz = -dz / length, dx / length
            w = width0 * (1 - 0.85 * i / segs)
            verts.append((centres[i][0] + nx * w, centres[i][1], centres[i][2] + nz * w))
            verts.append((centres[i][0] - nx * w, centres[i][1], centres[i][2] - nz * w))
        for i in range(segs):
            a = base + 2 * i
            faces.append((a, a + 1, a + 3, a + 2))
            colors.append(color)

    mesh = bpy.data.meshes.new(f"coiron_card_{index:02d}")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    attr = mesh.color_attributes.new(name="color", type="BYTE_COLOR", domain="CORNER")
    for poly, col in zip(mesh.polygons, colors):
        for li in poly.loop_indices:
            attr.data[li].color = col

    mat = bpy.data.materials.new(f"coiron_plano_{index:02d}")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    em = nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    att = nodes.new("ShaderNodeAttribute")
    att.attribute_name = "color"
    mat.node_tree.links.new(att.outputs["Color"], em.inputs["Color"])
    mat.node_tree.links.new(em.outputs["Emission"], out.inputs["Surface"])
    mesh.materials.append(mat)

    obj = bpy.data.objects.new(f"card_{index:02d}", mesh)
    bpy.context.collection.objects.link(obj)
    return obj, len(faces) * 2


def main() -> None:
    args = parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    palette = json.loads(Path(args.palette).read_text(encoding="utf-8"))["palette"]

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    cards = []
    triangles = []
    for i in range(args.count):
        obj, tris = make_card(i, palette, args.seed, args.size)
        cards.append(obj)
        triangles.append(tris)

    cam_data = bpy.data.cameras.new("camara_ortografica")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.25
    cam = bpy.data.objects.new("camara_ortografica", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (0.0, -2.0, 0.30)
    cam.rotation_euler = (math.radians(90), 0.0, 0.0)
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.render.resolution_x = args.size
    scene.render.resolution_y = args.size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15
    scene.view_settings.view_transform = "Standard"

    written = []
    for i, obj in enumerate(cards):
        for j, other in enumerate(cards):
            other.hide_render = (j != i)
        path = out / f"coiron_card_{i + 1:02d}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        written.append(str(path))

    meta = {
        "tipo": "procedural",
        "blender_version": bpy.app.version_string,
        "comando": " ".join(sys.argv),
        "semilla": args.seed,
        "paleta": palette,
        "tarjetas": written,
        "triangulos_por_tarjeta": triangles,
        "nota": "Mallas procedurales; ninguna foto ni asset de terceros. Sin iluminación horneada.",
    }
    (out / "coiron_blender_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"blender": bpy.app.version_string, "tarjetas": written},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
