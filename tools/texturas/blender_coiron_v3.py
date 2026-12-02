"""Coirón procedural v3: matas densas, pajizo dorado/ocre y base verde grisácea.

Correcciones sobre blender_coiron.py (piloto v2, rechazado por Claude):
  * color pajizo dorado/ocre con base verde grisácea, según coiron_palette_v3.json;
  * 95–135 hojas por tarjeta (antes 48–72): 60–70 % de masa en el tercio inferior;
  * puntas curvas y caídas (sag en Z y desplazamiento lateral en la punta);
  * 3 clases de tamaño (corto / medio / largo);
  * tono distinto por tarjeta (sesgo de paleta + multiplicador).

Blender 5.3 --background, sin iluminación horneada, emisión plana y alfa.
NO mezclar con el Blender 4.5 del flujo RBR. No abre interfaz ni roba foco.

Uso:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" \
    --background --python tools/texturas/blender_coiron_v3.py -- \
    --out <dir> --palette tools/texturas/coiron_palette_v3.json \
    --count 8 --seed 67 --size 512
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
    argv = sys.argv[sys.argv.index("--"):] if "--" in sys.argv else sys.argv[1:]
    if "--out" in argv:
        argv = argv[argv.index("--out"):]
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--palette", required=True)
    p.add_argument("--count", type=int, default=8)
    p.add_argument("--seed", type=int, default=67)
    p.add_argument("--size", type=int, default=512)
    p.add_argument("--prefix", default="coiron_v3_card")
    p.add_argument("--n-min", type=int, default=260)
    p.add_argument("--n-max", type=int, default=320)
    p.add_argument("--pesos", default="0.75,0.20,0.05")
    p.add_argument("--ancho-min", type=float, default=0.0036)
    p.add_argument("--ancho-max", type=float, default=0.0062)
    p.add_argument("--refuerzo-corto", type=float, default=1.18)
    return p.parse_args(argv)


def _mezcla(a: list[float], b: list[float], t: float) -> tuple[float, float, float]:
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))


def make_card(index: int, grupos: dict, seed: int, size: int, cfg):
    rng = random.Random(seed + index * 1301)
    pesos = tuple(float(x) for x in cfg.pesos.split(","))
    base = grupos["base_verde_gris"]
    oro = grupos["pajizo_dorado"]
    ocre = grupos["ocre"]

    # Tono por tarjeta: unas tiran a dorado claro, otras a ocre más oscuro.
    sesgo = (index % 4) / 3.0
    tono = rng.uniform(0.94, 1.08)
    tint = (tono * rng.uniform(0.98, 1.04),
            tono * rng.uniform(0.96, 1.02),
            tono * rng.uniform(0.92, 1.00))

    verts: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    colors: list[list[tuple[float, float, float, float]]] = []

    n_blades = rng.randint(cfg.n_min, cfg.n_max)
    matas = [rng.uniform(-0.16, 0.16) for _ in range(rng.randint(4, 6))]
    clases = []
    for _ in range(n_blades):
        cls = rng.choices((0, 1, 2), weights=pesos)[0]
        clases.append(cls)
        if cls == 0:
            height = rng.uniform(0.10, 0.20)
        elif cls == 1:
            height = rng.uniform(0.22, 0.40)
        else:
            height = rng.uniform(0.42, 0.60)

        x0 = rng.choice(matas) + rng.gauss(0, 0.045)
        y0 = rng.uniform(-0.035, 0.035)
        lean = rng.uniform(-0.26, 0.26) * (0.55 + 0.45 * height)
        bend = rng.uniform(-0.12, 0.12)
        side = 1 if rng.random() < 0.5 else -1
        droop_x = side * rng.uniform(0.04, 0.16)
        sag = rng.uniform(0.08, 0.26)
        curva_y = rng.uniform(-0.05, 0.05)
        width0 = rng.uniform(cfg.ancho_min, cfg.ancho_max) * (0.85 + 0.22 * cls)
        if cls == 0:
            width0 *= cfg.refuerzo_corto  # más masa baja: hojas cortas más anchas

        pal = rng.choice((oro, ocre)) if rng.random() < (0.35 + 0.45 * sesgo) else oro
        c_base = rng.choice(base)
        c_medio = pal[0]
        c_punta = pal[2]

        def color_en(t: float) -> tuple[float, float, float, float]:
            if t < 0.38:
                c = _mezcla(c_base, c_medio, t / 0.38 * 0.55)
            elif t < 0.78:
                c = _mezcla(c_medio, c_punta, (t - 0.38) / 0.40 * 0.65)
            else:
                c = _mezcla(c_medio, c_punta, 0.65 + (t - 0.78) / 0.22 * 0.35)
            return (min(1.0, c[0] * tint[0]),
                    min(1.0, c[1] * tint[1]),
                    min(1.0, c[2] * tint[2]), 1.0)

        segs = 7
        centres = []
        for i in range(segs + 1):
            t = i / segs
            caida = max(0.0, (t - 0.65) / 0.35) ** 2
            x = x0 + lean * t + bend * t * t + droop_x * caida
            y = y0 + 0.012 * math.sin(t * math.pi + index * 0.7) + curva_y * t * t
            z = 0.004 + height * (t ** 1.32) - sag * height * caida
            centres.append((x, y, z, color_en(t)))

        base_idx = len(verts)
        for i, (cx, cy, cz, _) in enumerate(centres):
            ant = centres[max(0, i - 1)]
            sig = centres[min(segs, i + 1)]
            dx, dz = sig[0] - ant[0], sig[2] - ant[2]
            long = math.hypot(dx, dz) or 1.0
            nx, nz = -dz / long, dx / long
            w = width0 * (1 - 0.82 * (i / segs) ** 1.4)
            verts.append((cx + nx * w, cy, cz + nz * w))
            verts.append((cx - nx * w, cy, cz - nz * w))
        for i in range(segs):
            a = base_idx + 2 * i
            faces.append((a, a + 1, a + 3, a + 2))
            colors.append([centres[i][3], centres[i][3],
                           centres[i + 1][3], centres[i + 1][3]])

    mesh = bpy.data.meshes.new(f"coiron_v3_card_{index:02d}")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    attr = mesh.color_attributes.new(name="color", type="BYTE_COLOR", domain="CORNER")
    for poly, cols in zip(mesh.polygons, colors):
        for li, col in zip(poly.loop_indices, cols):
            attr.data[li].color = col

    mat = bpy.data.materials.new(f"coiron_v3_plano_{index:02d}")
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

    obj = bpy.data.objects.new(f"card_v3_{index:02d}", mesh)
    bpy.context.collection.objects.link(obj)
    return obj, len(faces) * 2, {
        "hojas": n_blades,
        "clases": {str(k): clases.count(k) for k in (0, 1, 2)},
        "triangulos": len(faces) * 2,
        "tono_multiplicador": [round(v, 4) for v in tint],
        "sesgo_pajizo": round(sesgo, 3),
        "parametros": {
            "n_blades": n_blades, "pesos": list(pesos),
            "ancho": [cfg.ancho_min, cfg.ancho_max],
            "refuerzo_corto": cfg.refuerzo_corto,
        },
    }


def main() -> None:
    args = parse_args()
    out = Path(args.out)
    if out.exists() and any(out.iterdir()):
        raise SystemExit(f"No se sobrescribe salida existente: {out}")
    out.mkdir(parents=True, exist_ok=True)
    datos = json.loads(Path(args.palette).read_text(encoding="utf-8"))
    grupos = datos["grupos"]

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    cards, triangles, fichas = [], [], []
    for i in range(args.count):
        obj, tris, ficha = make_card(i, grupos, args.seed, args.size, args)
        cards.append(obj)
        triangles.append(tris)
        fichas.append(ficha)

    cam_data = bpy.data.cameras.new("camara_ortografica_v3")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.45
    cam = bpy.data.objects.new("camara_ortografica_v3", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (0.0, -2.0, 0.32)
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
        path = out / f"{args.prefix}_{i + 1:02d}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        written.append(str(path))

    meta = {
        "tipo": "procedural",
        "version": "v3",
        "blender_version": bpy.app.version_string,
        "comando": " ".join(sys.argv),
        "semilla": args.seed,
        "paleta": str(Path(args.palette)),
        "tarjetas": written,
        "triangulos_por_tarjeta": triangles,
        "fichas_tarjeta": fichas,
        "correcciones": [
            "base verde grisácea + pajizo dorado/ocre según fotos propias",
            (f"{args.n_min}-{args.n_max} hojas por tarjeta; "
             f"{', '.join(f'{v * 100:.0f}%' for v in [float(x) for x in args.pesos.split(',')])} "
             "cortas / medias / largas"),
            "puntas curvas y caídas (sag en Z + desplazamiento lateral)",
            "tono y sesgo de paleta distintos por tarjeta",
        ],
        "nota": "Mallas procedurales; ninguna foto ni asset de terceros. Sin iluminación horneada.",
    }
    (out / f"{args.prefix}_blender_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"blender": bpy.app.version_string, "tarjetas": written},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
