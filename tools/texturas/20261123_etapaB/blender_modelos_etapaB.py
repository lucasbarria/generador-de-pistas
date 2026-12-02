"""Etapa B / E4 — 12 modelos propios con LOD0/LOD1/LOD2, FBX y contactos.

Modelos originales: tranquera, poste de alambrado, mojón km, cartel de ripio,
galpón de chapa. Tarea E: guardaganado, alcantarillas (caño simple, caño doble,
cajón), puentes (hormigón, madera, Bailey).

Convención del repo (src/app.js blenderScript): export_scene.fbx con
axis_forward='-Z', axis_up='Y', apply_unit_scale=True,
apply_scale_options='FBX_SCALE_ALL', mesh_smooth_type='FACE', path_mode='COPY',
embed_textures=False. Unidades métricas, Z arriba, pivote en el suelo,
+X a lo ancho del camino, +Y sentido de circulación, -Y frente del objeto.

Todo lo que se modela es geometría generada por este script (sin terceros).
Texturas: PNG/DDS procedurales propios en texturas_objetos/.

Uso:
  blender --background --python tools/texturas/20261123_etapaB/blender_modelos_etapaB.py
"""
from __future__ import annotations

import json
import math
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = ROOT / "tools" / "texturas" / "20261123_etapaB"
TEX = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "texturas_objetos"
PASTO = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "pasto_estepa_seca_etapaB"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "modelos"
RENDERS = AQUI / "_renders_modelos"
ANGULOS = [("frente", (0.0, -1.0, 0.32)), ("tres_cuartos", (0.85, -0.9, 0.55)),
           ("cenital", (0.35, -0.55, 1.45))]

MODELOS = [
    ("tranquera", "Tranquera rural con alambrado a ambos lados"),
    ("poste_alambrado", "Poste de alambrado con vano repetible de 3 m"),
    ("mojon_km", "Mojón de kilómetro con número pintado propio"),
    ("cartel_ripio", "Cartel vial de ripio, texto genérico"),
    ("galpon_chapa", "Galpón de chapa para el fondo"),
    ("guardaganado", "Guardaganado con rejilla de barras separadas y fosa"),
    ("alcantarilla_cano_simple", "Cabezal de alcantarilla: caño simple"),
    ("alcantarilla_cano_doble", "Cabezal de alcantarilla: caño doble"),
    ("alcantarilla_cajon", "Cabezal de alcantarilla: cajón de hormigón"),
    ("puente_hormigon", "Puente de hormigón con guardarraíl"),
    ("puente_madera", "Puente de madera con barandas"),
    ("puente_bailey", "Puente metálico tipo Bailey"),
]


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


# ---------------------------------------------------------------- geometría
def clear_scene() -> None:
    # Solo mallas: la cámara y la luz de render deben sobrevivir al ciclo LOD.
    for ob in list(bpy.context.scene.objects):
        if ob.type == 'MESH':
            bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def new_mesh(name: str, verts, faces, mat=None, uv_tile: float = 1.0, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        ob.data.materials.append(mat)
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        ax = max(range(3), key=lambda i: abs(poly.normal[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 2:
                u, v = co.x, co.y
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.y, co.z
            uv.data[li].uv = (u / uv_tile, v / uv_tile)
        poly.use_smooth = smooth
    return ob


def box(name, c, size, mat=None, rot=None, uv_tile=1.0):
    hx, hy, hz = (s / 2 for s in size)
    verts = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
             (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = new_mesh(name, [(v[0] + c[0], v[1] + c[1], v[2] + c[2]) for v in verts],
                  faces, mat, uv_tile)
    if rot:
        ob.rotation_euler = rot
    return ob


def cyl(name, p0, p1, radius, mat=None, seg=10, inner=None):
    p0, p1 = Vector(p0), Vector(p1)
    length = (p1 - p0).length
    if length < 1e-5:
        return None
    verts = []
    for z in (0, length):
        rs = (radius, inner) if inner else (radius,)
        for r in rs:
            for i in range(seg):
                a = 2 * math.pi * i / seg
                verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    if inner:
        for i in range(seg):
            j = (i + 1) % seg
            faces += [(i, j, seg + j, seg + i),
                      (2 * seg + j, 2 * seg + i, 3 * seg + i, 3 * seg + j),
                      (seg + i, seg + j, 3 * seg + j, 3 * seg + i),
                      (j, i, 2 * seg + i, 2 * seg + j)]
    else:
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((i, j, seg + j, seg + i))
        faces += [tuple(reversed(range(seg))), tuple(range(seg, 2 * seg))]
    ob = new_mesh(name, verts, faces, mat, uv_tile=max(0.25, radius * 2), smooth=(seg >= 6))
    # Los vértices locales van de z=0 a z=L: el origen debe estar en p0,
    # no en el punto medio (si no, la barra sale desplazada L/2).
    ob.location = p0
    ob.rotation_euler = (p1 - p0).to_track_quat('Z', 'Y').to_euler()
    return ob


def beam(name, p0, p1, w, h, mat=None, uv_tile=1.0):
    p0, p1 = Vector(p0), Vector(p1)
    length = (p1 - p0).length
    if length < 1e-5:
        return None
    ob = box(name, (0, 0, 0), (w, h, length), mat, uv_tile=uv_tile)
    ob.location = (p0 + p1) / 2
    ob.rotation_euler = (p1 - p0).to_track_quat('Z', 'Y').to_euler()
    return ob


def wedge(name, width, length, height, mat=None):
    """Lomo sobre caño: prisma triangular, cresta en y=0."""
    x = width / 2
    verts = [(-x, -length / 2, 0), (x, -length / 2, 0), (-x, length / 2, 0),
             (x, length / 2, 0), (-x, 0, height), (x, 0, height)]
    faces = [(0, 1, 5, 4), (4, 5, 3, 2), (0, 4, 2), (1, 3, 5), (0, 2, 3, 1)]
    return new_mesh(name, verts, faces, mat, uv_tile=1.0)


def alambre(p0, p1, mat, lod, nombre="alambrado"):
    return cyl(nombre, p0, p1, 0.0045, mat, seg=5 if lod < 2 else 4)


def rail_post(name, x, y0, y1, h, mat, lod):
    box(name + "_poste", (x, y0, h / 2), (0.1, 0.1, h), mat)
    box(name + "_poste_fin", (x, y1, h / 2), (0.1, 0.1, h), mat)
    zs = (0.55, 1.05) if lod == 0 else (0.75,)
    for i, z in enumerate(zs):
        box(f"{name}_rail_{i}", (x, (y0 + y1) / 2, z), (0.09, y1 - y0, 0.09), mat)


# ---------------------------------------------------------------- materiales
MATS = {}


def mat_png(name: str, png: str, metallic=0.0, rough=0.8):
    img = bpy.data.images.load(str(TEX / png), check_existing=True)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    return m


def mat_plain(name, rgb, rough=0.8, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    return m


def init_mats() -> None:
    MATS.update({
        "madera": mat_png("madera", "obj_madera_albedo.png", rough=0.88),
        "hormigon": mat_png("hormigon", "obj_hormigon_albedo.png", rough=0.9),
        "chapa": mat_png("chapa", "obj_chapa_albedo.png", metallic=0.55, rough=0.62),
        "acero": mat_png("acero", "obj_acero_albedo.png", metallic=0.7, rough=0.5),
        "piedra": mat_png("piedra", "obj_piedra_albedo.png", rough=0.95),
        "cartel": mat_png("cartel", "obj_cartel_ripio_albedo.png", rough=0.75),
        "mojon": mat_png("mojon", "obj_mojon_km_albedo.png", rough=0.85),
        "alambre": mat_plain("alambre", (0.16, 0.16, 0.15), 0.6, 0.6),
        "fosa": mat_plain("fosa", (0.08, 0.075, 0.07), 1.0),
        "junta": mat_plain("junta", (0.06, 0.06, 0.065), 0.9),
        "pintura": mat_plain("pintura_blanca", (0.86, 0.86, 0.8), 0.8),
    })


# ------------------------------------------------------------------- modelos
def build_tranquera(lod):
    w, h, s = 3.6, 1.45, 0.12
    m = MATS["madera"]
    for side in (-1, 1):
        box(f"poste_{side}", (side * w / 2, 0, h / 2), (s, s, h), m)
    # Hoja (bisagra en -X, cierre en +X).
    for z in (0.55, 1.2):
        box(f"hoja_rail_{z}", (0, 0, z), (w - s, 0.07, 0.09), m)
    pickets = 7 if lod == 0 else (5 if lod == 1 else 2)
    for i in range(pickets):
        x = -w / 2 + s + (w - 2 * s) * i / max(1, pickets - 1)
        box(f"picket_{i}", (x, 0, 0.9), (0.07, 0.06, 1.5), m)
    if lod < 2:
        beam("puntal", (-w / 2 + 0.1, -0.35, 0.15), (-w / 2 + 1.3, 0, 1.15), 0.07, 0.07, m)
        box("traba", (w / 2 - 0.25, -0.08, 1.0), (0.5, 0.06, 0.07), m)
    # Alambrado conectado a ambos lados (3 m -> 8 m, vanos de 4 m).
    zs = (0.42, 0.82, 1.22) if lod < 2 else (0.85,)
    for side in (-1, 1):
        for j, z in enumerate(zs):
            alambre((side * w / 2, 0, z), (side * 8.0, 0, z), MATS["alambre"], lod,
                    f"alambrado_{side}_{j}")
        for k in (4.0, 8.0):
            box(f"poste_aux_{side}_{k}", (side * k, 0, 0.95), (0.11, 0.11, 1.9), m)
    if lod == 0:
        box("cartel_estancia", (-w / 2 - 0.35, 0, 1.65), (0.7, 0.04, 0.35), MATS["cartel"])
    return {"ancho_estructura_m": w, "alto_m": h, "alambrado_m_por_lado": 8.0,
            "hoja": "cerrada (rotar pivote de bisagra para abrir)"}


def build_poste(lod):
    span, h = 3.0, 2.35
    m = MATS["madera"]
    for y in (0, span):
        box(f"poste_{y}", (0, y, h / 2), (0.13, 0.13, h), m)
    zs = (0.35, 0.7, 1.05, 1.4, 1.75) if lod == 0 else ((0.5, 1.0, 1.5) if lod == 1 else (1.0,))
    for i, z in enumerate(zs):
        alambre((0, 0, z), (0, span, z), MATS["alambre"], lod, f"hilo_{i}")
    return {"vano_m": span, "alto_m": h, "hilos": len(zs),
            "repetible": "sí: trasladar +3 m en Y para el vano siguiente"}


def build_mojon(lod):
    c, h = MATS["hormigon"], 1.0
    box("base", (0, 0, 0.06), (0.38, 0.38, 0.12), c)
    box("cuerpo", (0, 0, h / 2 + 0.12), (0.23, 0.23, h), c)
    # Cara pintada: placa fina delante de +Y (textura propia con KM 12).
    box("placa_km", (0, 0.118, 0.68), (0.2, 0.006, 0.42), MATS["mojon"])
    if lod == 0:
        box("franja_negra", (0, 0.119, 0.42), (0.2, 0.007, 0.035), MATS["junta"])
    return {"alto_m": h + 0.12, "base_m": [0.38, 0.38],
            "texto": "KM 12 / RIO GRANDE (genérico)"}


def build_cartel(lod):
    m = MATS["acero"]
    box("poste", (0, 0, 1.05), (0.085, 0.085, 2.1), m)
    dia = 0.78
    placa = box("placa", (0, 0.045, 1.85), (dia, 0.045, dia), MATS["cartel"])
    placa.rotation_euler[1] = math.radians(45)  # rombo en el plano vertical
    if lod == 0:
        borde = box("borde", (0, 0.02, 1.85), (dia + 0.06, 0.02, dia + 0.06), m)
        borde.rotation_euler[1] = math.radians(45)
    return {"alto_m": 2.1, "placa_m": dia, "texto": "RIPIO / CAMINO DE RIPIO / DESPACIO (genérico)"}


def build_galpon(lod):
    w, d, h, ridge = 12.0, 8.0, 3.2, 4.6
    ch, m = MATS["chapa"], MATS["hormigon"]
    box("piso", (0, 0, 0.06), (w, d, 0.12), m)
    if lod < 2:
        box("pared_norte", (0, d / 2, h / 2), (w, 0.12, h), ch)
        for x in (-w / 2, w / 2):
            box(f"pared_{x}", (x, 0, h / 2), (0.12, d, h), ch)
        # Frente con puerta: dos laterales + dintel.
        for x in (-w / 2 + 1.5, w / 2 - 1.5):
            box(f"frente_{x}", (x, -d / 2, h / 2), (w - 3.0, 0.12, h), ch)
        box("dintel", (0, -d / 2, 2.95), (3.0, 0.12, 0.5), ch)
        box("puerta", (0, -d / 2 - 0.02, 1.4), (2.9, 0.06, 2.8), MATS["madera"])
    else:
        box("caja", (0, 0, h / 2), (w, d, h), ch)
    # Cubierta a dos aguas.
    half = math.sqrt((w / 2) ** 2 + (ridge - h) ** 2)
    for side in (-1, 1):
        p = box(f"techo_{side}", (side * w / 4, 0, (h + ridge) / 2),
                (half + 0.2, d + 0.5, 0.09), ch)
        p.rotation_euler[1] = side * math.atan2(ridge - h, w / 2)
    return {"ancho_m": w, "largo_m": d, "alto_m": ridge,
            "nota": "modelo de fondo; LOD2 = caja + cubierta"}


def build_guardaganado(lod):
    w, d, z = 4.0, 3.0, 0.15
    box("fosa", (0, 0, 0.012), (w, d, 0.025), MATS["fosa"])
    n = 16 if lod == 0 else (9 if lod == 1 else 3)
    seg = 10 if lod == 0 else (6 if lod == 1 else 4)
    for i in range(n):
        y = -d / 2 + d * (i + 0.5) / n
        if lod == 2:
            box(f"barra_{i}", (0, y, z), (w, 0.035, 0.035), MATS["acero"])
        else:
            cyl(f"barra_{i}", (-w / 2, y, z), (w / 2, y, z), 0.028, MATS["acero"], seg=seg)
    for side in (-1, 1):
        box(f"riel_{side}", (side * (w / 2 - 0.05), 0, z + 0.03), (0.08, d, 0.08), MATS["acero"])
        for y in (-d / 2, d / 2):
            box(f"poste_{side}_{y}", (side * (w / 2 + 0.1), y, 0.6), (0.12, 0.12, 1.2), MATS["madera"])
        zs = (0.5, 0.95) if lod < 2 else (0.8,)
        for j, zz in enumerate(zs):
            alambre((side * (w / 2 + 0.1), 0, zz), (side * 8.0, 0, zz),
                    MATS["alambre"], lod, f"alambrado_{side}_{j}")
        for k in (4.0, 8.0):
            box(f"poste_aux_{side}_{k}", (side * k, 0, 0.95), (0.11, 0.11, 1.9), MATS["madera"])
    if lod == 0:
        box("cartel", (2.45, 0, 1.5), (0.55, 0.04, 0.35), MATS["cartel"])
    return {"ancho_rejilla_m": w, "largo_rejilla_m": d, "barras": n,
            "separacion_barras_m": round(d / n, 3), "altura_barras_m": z,
            "fosa_profunda_m": 0.25,
            "nota": "fosa la recorta el generador en el terreno; aquí se representa con superficie oscura. "
                    "Barras separadas (no placa) para simular vibración en la física; LOD2 solo visual."}


def headwall(tag, y, width, height, thick, mat):
    """Marco visible de hormigón alrededor de la boca."""
    box(f"{tag}_solera", (0, y, thick / 2), (width, thick, thick), mat)
    box(f"{tag}_dintel", (0, y, height - thick / 2), (width, thick, thick), mat)
    for s in (-1, 1):
        box(f"{tag}_jamba_{s}", (s * (width / 2 - thick / 2), y, height / 2),
            (thick, thick, height), mat)


def build_alcantarilla(kind, lod):
    L = 6.0
    c = MATS["hormigon"]
    if kind == "cano_simple":
        diam, radios = 0.8, [(0, 0.42)]
    elif kind == "cano_doble":
        diam, radios = 0.7, [(-0.9, 0.36), (0.9, 0.36)]
    else:
        diam, radios = 1.1, [(0, None)]  # cajón: ancho x alto
    seg = 14 if lod == 0 else (8 if lod == 1 else 6)
    mounting = {}
    for i, (x, r) in enumerate(radios):
        if kind != "cajon":
            # Ligero hundimiento a la salida (+Y): 1.5 grados.
            dz = -0.08
            # +0.17 m de radial libre para que, con la inclinación de salida,
            # ningún vértice quede debajo del suelo (pivote z=0).
            cyl(f"cano_{i}", (x, -L / 2, r + 0.17), (x, L / 2, r + 0.17 + dz),
                r, c, seg=seg, inner=r - 0.07)
            mounting[f"cano_{i}_diametro_m"] = round(r * 2, 2)
            mounting["radial_libre_entrada_m"] = 0.17
        else:
            # Cajón rectangular hueco: paredes + losa, boca abierta en ambos extremos.
            w, h, t = 1.6, 1.2, 0.2
            for s in (-1, 1):
                box(f"cajon_pared_{s}", (x + s * (w / 2 - t / 2), 0, (h - t) / 2),
                    (t, L, h - t), c)
            box("cajon_losa", (x, 0, h - t / 2), (w, L, t), c)
            box("cajon_suelo", (x, 0, t / 2), (w, L, t), c)
            mounting.update({"cajon_ancho_m": w, "cajon_alto_m": h, "cajon_espador_m": t})
    if lod < 2:
        if kind == "cajon":
            for y in (-L / 2, L / 2):
                headwall(f"cabezal_{y}", y, 2.4, 1.8, 0.22, c)
        else:
            for y in (-L / 2, L / 2):
                box(f"cabezal_{y}_solera", (0, y, 0.12), (3.0, 0.25, 0.24), c)
                for s in (-1, 1):
                    box(f"cabezal_{y}_{s}", (s * 1.35, y, 0.5), (0.3, 0.25, 1.0), c)
    # Lomo sobre el caño (pendiente suave en el terreno).
    wedge("lomo", 4.0 if kind != "cano_doble" else 4.4, L + 1.5,
          0.28 if kind == "cajon" else 0.22, MATS["piedra"])
    if lod == 0:
        for x, _ in radios:
            box(f"boca_oscura_{x}", (x, L / 2 + 0.13, diam / 2 + 0.05),
                (diam * 0.85, 0.01, diam * 0.8), MATS["fosa"])
    return {"largo_m": L, "hundimiento_salida_m": 0.08 if kind != "cajon" else 0.0,
            "lomo_alto_m": 0.28 if kind == "cajon" else 0.22, **mounting,
            "nota": "bocas visibles; parámetros de diámetro/largo/lomo son supuestos de diseño verificables en AC"}


def bridge_common(lod, length, width, deck_z, deck_mat, rail_mat, planks=False):
    c = MATS["hormigon"]
    # Tablero / planks.
    if planks and lod == 0:
        n = int(length / 0.28)
        for i in range(n):
            y = -length / 2 + length * (i + 0.5) / n
            box(f"tabla_{i}", (0, y, deck_z + 0.06), (width, length / n - 0.02, 0.12), deck_mat)
    else:
        box("tablero", (0, 0, deck_z), (width, length, 0.24 if lod < 2 else 0.3), deck_mat)
    # Juntas de dilatación visibles.
    if lod < 2:
        for i, y in enumerate((-length / 4, length / 4)):
            box(f"junta_{i}", (0, y, deck_z + 0.13), (width, 0.035, 0.012), MATS["junta"])
    # Estribos y pilas.
    for s in (-1, 1):
        box(f"estribo_{s}", (0, s * (length / 2 - 0.35), (deck_z - 0.3) / 2),
            (width + 0.6, 0.7, deck_z - 0.3), c)
    if lod < 2:
        for i, y in enumerate((-length / 4, length / 4)):
            box(f"pila_{i}", (0, y, (deck_z - 0.35) / 2), (width * 0.6, 0.6, deck_z - 0.35), MATS["piedra"])
    # Barandas / guardarraíl.
    for side in (-1, 1):
        x = side * (width / 2 - 0.1)
        rail_post(f"baranda_{side}", x, -length / 2 + 0.3, length / 2 - 0.3,
                  1.05, rail_mat, lod)
    return {"largo_m": length, "ancho_calzada_m": width, "altura_tablero_m": deck_z + 0.12,
            "pilas": 0 if lod == 2 else 2, "juntas_dilatacion": 2 if lod < 2 else 0}


def build_puente_hormigon(lod):
    info = bridge_common(lod, 12.0, 6.0, 2.6, MATS["hormigon"], MATS["acero"])
    if lod < 2:
        for i in range(4 if lod == 0 else 2):
            x = -2.1 + 1.4 * i
            box(f"viga_{i}", (x, 0, 2.22), (0.35, 11.4, 0.55), MATS["hormigon"])
    return info


def build_puente_madera(lod):
    info = bridge_common(lod, 10.0, 4.6, 1.9, MATS["madera"], MATS["madera"], planks=True)
    if lod < 2:
        for i in range(3):
            x = -1.6 + 1.6 * i
            beam(f"vigamadera_{i}", (x, -4.8, 1.6), (x, 4.8, 1.6), 0.28, 0.45, MATS["madera"])
    return info


def build_puente_bailey(lod):
    info = bridge_common(lod, 12.0, 4.2, 2.4, MATS["madera"], MATS["acero"], planks=(lod == 0))
    if lod < 2:
        panels = 6 if lod == 0 else 3
        for side in (-1, 1):
            x = side * (4.2 / 2 + 0.05)
            for i in range(panels + 1):
                y = -6 + 12 * i / panels
                beam(f"montante_{side}_{i}", (x, y, 2.3), (x, y, 4.2), 0.09, 0.09, MATS["acero"])
            for i in range(panels):
                y0, y1 = -6 + 12 * i / panels, -6 + 12 * (i + 1) / panels
                beam(f"diagonal_{side}_{i}", (x, y0, 2.35), (x, y1, 4.1), 0.08, 0.08, MATS["acero"])
                if lod == 0:
                    beam(f"contradiagonal_{side}_{i}", (x, y0, 4.1), (x, y1, 2.35),
                         0.06, 0.06, MATS["acero"])
    return info


BUILDERS = {
    "tranquera": build_tranquera,
    "poste_alambrado": build_poste,
    "mojon_km": build_mojon,
    "cartel_ripio": build_cartel,
    "galpon_chapa": build_galpon,
    "guardaganado": build_guardaganado,
    "alcantarilla_cano_simple": lambda lod: build_alcantarilla("cano_simple", lod),
    "alcantarilla_cano_doble": lambda lod: build_alcantarilla("cano_doble", lod),
    "alcantarilla_cajon": lambda lod: build_alcantarilla("cajon", lod),
    "puente_hormigon": build_puente_hormigon,
    "puente_madera": build_puente_madera,
    "puente_bailey": build_puente_bailey,
}


# -------------------------------------------------------------------- render
def setup_render():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 8
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 320, 240
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    world = bpy.data.worlds.new("MundoEtapaB")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.58, 0.63, 0.68, 1)
    bg.inputs["Strength"].default_value = 0.8
    sc.world = world
    sun_data = bpy.data.lights.new("SolEtapaB", "SUN")
    sun_data.energy = 2.2
    sun = bpy.data.objects.new("SolEtapaB", sun_data)
    sc.collection.objects.link(sun)
    sun.rotation_euler = (0.55, -0.35, 0.6)
    cam_data = bpy.data.cameras.new("CamaraEtapaB")
    cam = bpy.data.objects.new("CamaraEtapaB", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def render_angles(cam, modelo, lod, bbox):
    sc = bpy.context.scene
    ancho = bbox[1][0] - bbox[0][0]
    largo = bbox[1][1] - bbox[0][1]
    alto = bbox[1][2] - bbox[0][2]
    radio = max(ancho, largo, alto, 1.0) * 1.15 + 0.8
    centro = Vector(((bbox[0][0] + bbox[1][0]) / 2,
                     (bbox[0][1] + bbox[1][1]) / 2, max(0.3, alto * 0.45)))
    files = []
    for nombre, dirv in ANGULOS:
        d = Vector(dirv).normalized()
        cam.location = centro + d * radio
        cam.rotation_euler = (centro - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 42 if max(ancho, largo) > 8 else 50
        path = RENDERS / modelo / f"{modelo}_lod{lod}_{nombre}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            raise FileExistsError(path)
        sc.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        files.append(str(path))
    return files


def metrics():
    bpy.context.view_layer.update()
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    mn = [min(p[i] for p in pts) for i in range(3)]
    mx = [max(p[i] for p in pts) for i in range(3)]
    return tris, [round(v, 3) for v in mn], [round(v, 3) for v in mx], len(objs)


def ground_plane():
    img = bpy.data.images.load(str(PASTO / "pasto_estepa_seca_etapaB_albedo_2k.png"))
    m = bpy.data.materials.new("suelo_estepa_render")
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = 'Linear'
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    # UV 4x4 del plano grande; el tile de 2 m se repite cada 2 m.
    ob = box("suelo_render", (0, 0, -0.06), (60, 60, 0.05), m, uv_tile=2.0)
    return ob


def export_fbx(path: Path):
    bpy.context.view_layer.update()
    bpy.ops.export_scene.fbx(
        filepath=str(path), use_selection=False, object_types={'MESH'},
        apply_unit_scale=True, apply_scale_options='FBX_SCALE_ALL',
        axis_forward='-Z', axis_up='Y', use_mesh_modifiers=True,
        mesh_smooth_type='FACE', add_leaf_bones=False, bake_anim=False,
        path_mode='COPY', embed_textures=False)


def texturas_usadas() -> list[str]:
    """Copia las texturas finales (PNG+DDS) a la carpeta del modelo.

    Solo materiales usados por las mallas presentes: el material del suelo de
    render persiste en bpy.data entre LOD y no debe copiarse al modelo.
    """
    usados = {m.name for ob in bpy.context.scene.objects if ob.type == 'MESH'
              for m in ob.data.materials if m}
    noms = set()
    for m in bpy.data.materials:
        if m.name not in usados or not m.use_nodes:
            continue
        for node in m.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                noms.add(Path(node.image.filepath).name)
    return sorted(noms)


def main() -> None:
    if OUT.exists() and any(OUT.iterdir()):
        raise FileExistsError(f"Salida existente: {OUT}")
    if RENDERS.exists() and any(RENDERS.iterdir()):
        raise FileExistsError(f"Renders existentes: {RENDERS}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    init_mats()
    cam = setup_render()
    registro = {
        "convencion_exportacion": {
            "axis_forward": "-Z", "axis_up": "Y", "apply_unit_scale": True,
            "apply_scale_options": "FBX_SCALE_ALL", "mesh_smooth_type": "FACE",
            "path_mode": "COPY", "embed_textures": False,
            "fuente": "src/app.js:6197-6200 (blenderScript, sin modificar)"},
        "orientacion": "+X ancho del camino, +Y sentido de circulación, -Y frente, +Z arriba; pivote en suelo (z=0)",
        "unidades": "metros, escala 1:1",
        "supuestos_medidas": "No se encontraron fotos con medidas verificables en RIO_GRANDE_ANALISIS ni en docs/evidence (búsqueda por nombre y contenido). Dimensiones declaradas como supuesto de diseño, fuente: docs/TAREA_ESTRUCTURAS_VIALES.md §E1 (parámetros) y práctica rural argentina; validar en AC.",
        "modelos": {},
        "renders": {},
    }
    for mid, titulo in MODELOS:
        entrada = {"titulo": titulo, "lod": {}}
        for lod in (0, 1, 2):
            clear_scene()
            params = BUILDERS[mid](lod)
            tris, mn, mx, nobj = metrics()
            folder = OUT / mid
            folder.mkdir(parents=True, exist_ok=True)
            fbx = folder / f"{mid}_lod{lod}.fbx"
            export_fbx(nuevo(fbx))
            usadas = texturas_usadas()
            texdir = folder / "texturas"
            texdir.mkdir(parents=True, exist_ok=True)
            for name in usadas:
                for src in (TEX / name, TEX / Path(name).with_suffix('.dds')):
                    dst = texdir / src.name
                    if not dst.exists():
                        shutil.copy2(src, nuevo(dst))
            ground_plane()
            fotos = render_angles(cam, mid, lod, (mn, mx))
            entrada["lod"][f"lod{lod}"] = {
                "triangulos": tris, "objetos_malla": nobj,
                "bbox_min_m": mn, "bbox_max_m": mx,
                "dimensiones_m": [round(mx[i] - mn[i], 3) for i in range(3)],
                "fbx": str(fbx), "renders": fotos, "parametros": params,
            }
            print(f"[etapaB] {mid} lod{lod}: {tris} tris, {nobj} mallas", flush=True)
        registro["modelos"][mid] = entrada

    # Render extra: pasto en plano (suelo + tarjetas de coirón).
    clear_scene()
    ground_plane()
    atlas = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "atlas" / "coiron_etapaB" / "atlas_coiron_etapaB_2k.png"
    im = bpy.data.images.load(str(atlas))
    matcard = bpy.data.materials.new("coiron_render")
    matcard.use_nodes = True
    bs = matcard.node_tree.nodes.get("Principled BSDF")
    tx = matcard.node_tree.nodes.new("ShaderNodeTexImage")
    tx.image = im
    matcard.node_tree.links.new(tx.outputs["Color"], bs.inputs["Base Color"])
    matcard.node_tree.links.new(tx.outputs["Alpha"], bs.inputs["Alpha"])
    try:
        matcard.surface_render_method = 'DITHERED'
    except (AttributeError, TypeError):
        pass
    for i in range(24):
        import random
        r = random.Random(500 + i)
        x, y = r.uniform(-6, 6), r.uniform(-6, 6)
        ob = box(f"card_{i}", (x, y, 0.16), (0.24, 0.01, 0.32), matcard)
        ob.rotation_euler[2] = r.uniform(0, math.tau)
    fotos = []
    cam.data.lens = 45
    for nombre, dirv in [("cenital", (0.3, -0.6, 1.2)), ("rasante", (0.5, -1.0, 0.16))]:
        d = Vector(dirv).normalized()
        cam.location = Vector((0, 0, 0.2)) + d * 9.5
        cam.rotation_euler = (Vector((0, 0, 0.15)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        p = RENDERS / "pasto" / f"pasto_en_plano_{nombre}.png"
        p.parent.mkdir(parents=True, exist_ok=True)
        if p.exists():
            raise FileExistsError(p)
        bpy.context.scene.render.filepath = str(p)
        bpy.ops.render.render(write_still=True)
        fotos.append(str(p))
    registro["renders"]["pasto_en_plano"] = fotos

    (AQUI / "frag_modelos.json").write_text(
        json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[etapaB] listo: {len(registro['modelos'])} modelos, {sum(len(v['lod']) for v in registro['modelos'].values())} LOD", flush=True)


if __name__ == "__main__":
    main()
