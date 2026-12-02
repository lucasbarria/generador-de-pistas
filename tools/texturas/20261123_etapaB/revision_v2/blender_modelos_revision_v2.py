"""Revisión v2 — reconstrucción de los 6 modelos rechazados por Claude.

Solo se rehacen: puente Bailey, puente de hormigón, 3 alcantarillas y galpón.
Tranquera, guardaganado, mojón, cartel y poste NO se tocan (aprobados/OK).

Fuentes citadas (ID exactos del índice de Claude):
  Bailey: IMG_6985, IMG_6986, IMG_6989, IMG_6990
  Hormigón: IMG_6973 (cabezal), IMG_7046 (marco), IMG_7048 (baranda naranja)
  Alcantarillas: IMG_6973
  Galpón: sin ID en el índice -> forma por REVISIÓN_CLAUDE_ETAPAB_Y_D.md:26

Este modelo NO ve imágenes: las formas se toman de las descripciones del índice
y de la revisión; donde no hay cota lineal se declara SUPUESTO. Todo queda
marcado como "por describir, requiere revisión visual" cuando corresponde.

Uso:
  blender --background --python tools/texturas/20261123_etapaB/revision_v2/blender_modelos_revision_v2.py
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
AQUI = Path(__file__).resolve().parent
PADRE = AQUI.parent
sys.path.insert(0, str(PADRE))
import blender_modelos_etapaB as base  # helpers de malla/exportación (sin ejecutar main)

TEX = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "revision_v2" / "texturas_v2"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "revision_v2" / "modelos_v2"
RENDERS = AQUI / "_renders_modelos_v2"
ANGULOS = [("frente", (0.0, -1.0, 0.32)), ("tres_cuartos", (0.85, -0.9, 0.55)),
           ("cenital", (0.35, -0.55, 1.45))]

MODELOS = [
    ("puente_bailey_v2", "Puente metálico tipo Bailey reconstruido (reticulado rojo)"),
    ("puente_hormigon_v2", "Puente de hormigón con baranda naranja y hormigón gris uniforme"),
    ("alcantarilla_cano_simple_v2", "Cabezal de caño simple enterrado (solo boca visible)"),
    ("alcantarilla_cano_doble_v2", "Cabezal de caño doble enterrado (solo bocas visibles)"),
    ("alcantarilla_cajon_v2", "Cabezal de cajón enterrado (solo boca visible)"),
    ("galpon_chapa_v2", "Galpón de chapa con cumbrera continua y chapa acanalada"),
]

MATS = {}


def mat_png(nombre: str, archivo: str, metallic=0.0, rough=0.8):
    img = bpy.data.images.load(str(TEX / archivo), check_existing=True)
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    return m


def init_mats():
    MATS.update({
        "hormigon": mat_png("hormigon_gris_v2", "obj_v2_hormigon_gris_albedo.png", rough=0.9),
        "naranja": mat_png("baranda_naranja_v2", "obj_v2_baranda_naranja_albedo.png",
                           metallic=0.35, rough=0.6),
        "rojo": mat_png("reticulado_rojo_v2", "obj_v2_reticulado_rojo_albedo.png",
                        metallic=0.4, rough=0.6),
        "blanco": mat_png("defensa_blanca_v2", "obj_v2_defensa_blanca_albedo.png",
                          metallic=0.2, rough=0.65),
        "chapa": mat_png("chapa_galvanizada_v2", "obj_v2_chapa_galvanizada_albedo.png",
                         metallic=0.55, rough=0.55),
        "madera": mat_png("madera_tablero_v2", "obj_v2_madera_tablero_albedo.png", rough=0.9),
        "tierra": mat_png("tierra_rampa_v2", "obj_v2_tierra_rampa_albedo.png", rough=1.0),
        "oscuro": bpy.data.materials.new("boca_oscura_v2"),
    })
    MATS["oscuro"].use_nodes = True
    b = MATS["oscuro"].node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (0.06, 0.06, 0.055, 1)
    b.inputs["Roughness"].default_value = 1.0


def P(valor, foto, tipo, nota=""):
    return {"valor": valor, "foto": foto, "clasificacion": tipo, "nota": nota}


FOTOS_BAILEY = ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]
FOTOS_HORM = ["IMG_6973", "IMG_7046", "IMG_7048"]
FOTOS_CANAL = ["IMG_6973"]


# ------------------------------------------------------------------- modelos
def build_bailey(lod):
    L, W, z0 = 12.0, 4.2, 1.6
    # Estribos con rampa de tierra (cualitativo de 6985/6986).
    for s in (-1, 1):
        r = base.wedge(f"rampa_tierra_{s}", W + 1.4, 4.0, z0, MATS["tierra"])
        r.location = (0, s * (L / 2 + 2.0), 0)
        base.box(f"estribo_{s}", (0, s * (L / 2 - 0.3), (z0 - 0.2) / 2),
                 (W + 0.7, 0.6, z0 - 0.2), MATS["hormigon"])

    # Tablero de tablones con dos huellas longitudinales.
    if lod == 0:
        n = 42
    elif lod == 1:
        n = 18
    else:
        n = 0
    if n:
        for i in range(n):
            y = -L / 2 + L * (i + 0.5) / n
            base.box(f"tablon_{i}", (0, y, z0 + 0.06),
                     (W, L / n - 0.015, 0.12), MATS["madera"])
    else:
        base.box("tablero_madera", (0, 0, z0), (W, L, 0.24), MATS["madera"])
    for s in (-1, 1):
        base.box(f"huella_{s}", (s * 0.78, 0, z0 + 0.14),
                 (0.52, L - 0.3, 0.035), MATS["oscuro"])

    # Paneles laterales reticulados rojos (~1,5 m, marco + X).
    alto = 1.5
    panels = 8 if lod == 0 else (4 if lod == 1 else 2)
    paso = L / panels
    for lado in (-1, 1):
        x = lado * (W / 2 + 0.06)
        if lod < 2:
            for i in range(panels + 1):
                y = -L / 2 + i * paso
                base.beam(f"montante_{lado}_{i}", (x, y, z0 + 0.12), (x, y, z0 + alto),
                          0.09, 0.09, MATS["rojo"])
            for i in range(panels):
                ya, yb = -L / 2 + i * paso, -L / 2 + (i + 1) * paso
                base.beam(f"marco_inf_{lado}_{i}", (x, ya, z0 + 0.12), (x, yb, z0 + 0.12),
                          0.08, 0.08, MATS["rojo"])
                base.beam(f"marco_sup_{lado}_{i}", (x, ya, z0 + alto), (x, yb, z0 + alto),
                          0.08, 0.08, MATS["rojo"])
                base.beam(f"diagonal_{lado}_{i}", (x, ya, z0 + 0.16), (x, yb, z0 + alto - 0.04),
                          0.07, 0.07, MATS["rojo"])
                if lod == 0:
                    base.beam(f"contradiagonal_{lado}_{i}", (x, ya, z0 + alto - 0.04),
                              (x, yb, z0 + 0.16), 0.06, 0.06, MATS["rojo"])
        else:
            base.box(f"panel_rojo_macizo_{lado}", (x, 0, z0 + 0.85),
                     (0.1, L, 1.05), MATS["rojo"])

    # Defensas rojo/blanco a 45° en ambas entradas (en planta).
    segs = 6 if lod == 0 else (2 if lod == 1 else 1)
    for fin in (-1, 1):
        for lado in (-1, 1):
            p0 = (lado * W / 2, fin * L / 2)
            p1 = (lado * (W / 2 + 2.0), fin * (L / 2 + 2.0))
            for i in range(segs):
                t0, t1 = i / segs, (i + 1) / segs
                a = (p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0, 0.75)
                b = (p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1, 0.75)
                mat = MATS["rojo"] if i % 2 == 0 else MATS["blanco"]
                base.beam(f"defensa_{fin}_{lado}_{i}", a, b, 0.14, 0.42, mat)

    return {
        "fotos": FOTOS_BAILEY,
        "forma": "por describir, requiere revisión visual: reticulados rojos altos, marcos con X, "
                 "tablones con dos huellas, defensas rojo/blanco a 45°, estribos con rampa de tierra.",
        "parametros": {
            "largo_m": P(L, ",".join(FOTOS_BAILEY), "SUPUESTO", "sin cota lineal extraída"),
            "ancho_calzada_m": P(W, ",".join(FOTOS_BAILEY), "SUPUESTO", "índice dice '≈ 1 carril'"),
            "alto_panel_m": P(alto, ",".join(FOTOS_BAILEY), "SUPUESTO",
                              "revisión dice '~1,5 m', no medido por este modelo"),
            "altura_tablero_m": P(z0 + 0.12, ",".join(FOTOS_BAILEY), "SUPUESTO"),
            "defensas": P("rojo/blanco 45° ambas entradas", ",".join(FOTOS_BAILEY),
                          "DESCRITO (sin cota)"),
        },
    }


def baranda_naranja(lado, y0, y1, z, lod, tag):
    for k, zz in enumerate((z + 0.55, z + 1.05) if lod < 2 else (z + 0.85,)):
        base.box(f"{tag}_rail_{k}", (lado, (y0 + y1) / 2, zz),
                 (0.09, y1 - y0, 0.09), MATS["naranja"])
    n = 7 if lod == 0 else (4 if lod == 1 else 2)
    for i in range(n):
        y = y0 + (y1 - y0) * i / max(1, n - 1)
        base.box(f"{tag}_poste_{i}", (lado, y, z + 0.55), (0.1, 0.1, 1.1), MATS["naranja"])


def build_hormigon(lod):
    L, W, z = 12.0, 6.0, 2.6
    base.box("tablero", (0, 0, z), (W, L, 0.32), MATS["hormigon"])
    for s in (-1, 1):
        base.box(f"estribo_{s}", (0, s * (L / 2 - 0.35), (z - 0.2) / 2),
                 (W + 0.7, 0.7, z - 0.2), MATS["hormigon"])
    if lod < 2:
        for i in range(4 if lod == 0 else 2):
            x = -2.1 + 1.4 * i
            base.box(f"viga_{i}", (x, 0, z - 0.42), (0.35, 11.3, 0.55), MATS["hormigon"])
        for i, y in enumerate((-3, 3)):
            base.box(f"pila_{i}", (0, y, (z - 0.35) / 2), (3.6, 0.6, z - 0.35), MATS["piedra"] if "piedra" in MATS else MATS["hormigon"])
    for i, y in enumerate((-L / 4, L / 4)):
        base.box(f"junta_{i}", (0, y, z + 0.17), (W, 0.03, 0.01), MATS["oscuro"])
    for lado in (-1, 1):
        baranda_naranja(lado * (W / 2 - 0.12), -L / 2 + 0.3, L / 2 - 0.3, z + 0.16, lod,
                        f"baranda_naranja_{lado}")
    return {
        "fotos": FOTOS_HORM,
        "forma": "por describir, requiere revisión visual: tablero ancho, baranda metálica naranja "
                 "de IMG_7048, hormigón gris uniforme de IMG_6973/IMG_7046 (sin camuflaje).",
        "parametros": {
            "largo_m": P(L, "IMG_7048", "SUPUESTO", "sin cota lineal extraída"),
            "ancho_calzada_m": P(W, "IMG_7048", "SUPUESTO", "índice: 'carril más ancho', sin número"),
            "altura_tablero_m": P(z, "IMG_7048", "SUPUESTO"),
            "alto_baranda_m": P(1.1, "IMG_7048", "SUPUESTO", "color naranja DESCRITO por foto"),
            "color_hormigon": P([160.5, 158.5, 153.5], "IMG_6973, IMG_7046",
                                "COLOR MUESTRADO", "mediana de píxeles grises; no es cota"),
        },
    }


def frame_headwall(tag, y, openings, wall_w, wall_h, t, mat):
    """Muro con huecos, armado con piezas (sin placa que tape la boca)."""
    base.box(f"{tag}_solera", (0, y, t / 2), (wall_w, t, t), mat)
    base.box(f"{tag}_dintel", (0, y, wall_h - t / 2), (wall_w, t, t), mat)
    # Jambas exteriores e internas entre huecos.
    bordes = [-wall_w / 2]
    for cx, ancho in openings:
        bordes += [cx - ancho / 2, cx + ancho / 2]
    bordes += [wall_w / 2]
    for i in range(0, len(bordes), 2):
        a, b = bordes[i], bordes[i + 1]
        if b - a < 0.01:
            continue
        base.box(f"{tag}_jamba_{i}", ((a + b) / 2, y, wall_h / 2),
                 (b - a, t, wall_h), mat)


def build_alcantarilla(kind, lod):
    W = 4.4 if kind == "doble" else 4.0
    L = 6.0  # ancho de calzada modelado entre cabezales
    if kind == "simple":
        openings = [(0.0, 0.9)]
        alto = 0.9
        wall_w, wall_h = 3.0, 1.8
    elif kind == "doble":
        openings = [(-0.8, 0.75), (0.8, 0.75)]
        alto = 0.75
        wall_w, wall_h = 4.4, 1.7
    else:
        openings = [(0.0, 1.6)]
        alto = 1.2
        wall_w, wall_h = 2.8, 2.0
    t = 0.22
    stub = 0.45

    for s in (-1, 1):
        y = s * L / 2
        if kind == "cajon" and lod >= 1:
            # LOD agresivo: cabezal macizo con boca en relieve (sin hueco real).
            # Sigue siendo "cabezal + boca" y NO un tubo expuesto sobre losa.
            base.box(f"cabezal_macizo_{s}", (0, y, wall_h / 2),
                     (wall_w, t, wall_h), MATS["hormigon"])
            base.box(f"boca_plana_{s}", (0, y - s * (t / 2 + 0.012), t + alto / 2),
                     (openings[0][1] * 0.82, 0.024, alto * 0.82), MATS["oscuro"])
            continue
        frame_headwall(f"cabezal_{s}", y, openings, wall_w, wall_h, t, MATS["hormigon"])
        for j, (cx, ancho) in enumerate(openings):
            # Tramo corto visible dentro del cabezal; el resto lo entierra el generador.
            if lod < 2 and kind != "cajon":
                y0, y1 = y + s * t / 2, y - s * (stub)
                base.cyl(f"tramo_corto_{s}_{j}", (cx, y0, t + ancho / 2),
                         (cx, y1, t + ancho / 2), ancho / 2,
                         MATS["hormigon"], seg=12 if lod == 0 else 8, inner=ancho / 2 - 0.06)
            base.box(f"boca_oscura_{s}_{j}", (cx, y - s * (stub * 0.8 if lod < 2 else 0.12),
                                             t + alto / 2),
                     (ancho * 0.82, 0.012, alto * 0.82), MATS["oscuro"])
    # Lomo/calzada sobre el caño enterrado: NO se ve tubo sobre la losa.
    base.wedge("calzada_sobre_cano", min(W, wall_w + 0.8), L + 1.2, 0.22, MATS["tierra"])
    return {
        "fotos": FOTOS_CANAL,
        "forma": "por describir, requiere revisión visual: solo cabezal de hormigón y boca con tramo "
                 "corto visible; caño enterrado bajo el camino (IMG_6973).",
        "parametros": {
            "ancho_calzada_m": P(W, "IMG_6973", "SUPUESTO"),
            "diametro_m": P([o[1] for o in openings], "IMG_6973", "SUPUESTO",
                            "sin cota lineal extraída"),
            "alto_boca_m": P(alto, "IMG_6973", "SUPUESTO"),
            "tramo_visible_m": P(stub, "IMG_6973", "SUPUESTO", "solo boca; resto enterrado"),
            "lomo_m": P(0.22, "IMG_6973", "SUPUESTO"),
        },
    }


def build_galpon(lod):
    W, D, h, subida = 12.0, 8.0, 3.2, 1.4
    base.box("piso", (0, 0, 0.05), (W, D, 0.1), MATS["hormigon"])
    base.box("pared_norte", (0, D / 2, h / 2), (W, 0.12, h), MATS["chapa"])
    for s in (-1, 1):
        base.box(f"pared_{s}", (s * W / 2, 0, h / 2), (0.12, D, h), MATS["chapa"])
    ancho_fachada = (W - 3.0) / 2
    base.box("frente_izq", (-W / 2 + ancho_fachada / 2, -D / 2, h / 2),
             (ancho_fachada, 0.12, h), MATS["chapa"])
    base.box("frente_der", (W / 2 - ancho_fachada / 2, -D / 2, h / 2),
             (ancho_fachada, 0.12, h), MATS["chapa"])
    base.box("dintel", (0, -D / 2, h - 0.3), (3.0, 0.12, 0.6), MATS["chapa"])
    base.box("puerta", (0, -D / 2 - 0.03, 1.4), (2.9, 0.06, 2.8), MATS["madera"])

    # Cubierta a dos aguas CONTINUA: los dos faldones comparten la cumbrera.
    zc = h + subida
    izq = [(-W / 2, -D / 2, h), (0, -D / 2, zc), (0, D / 2, zc), (-W / 2, D / 2, h)]
    der = [(0, -D / 2, zc), (W / 2, -D / 2, h), (W / 2, D / 2, h), (0, D / 2, zc)]
    base.new_mesh("faldo_izquierdo", izq, [(0, 1, 2, 3)], MATS["chapa"], uv_tile=1.5)
    base.new_mesh("faldo_derecho", der, [(0, 1, 2, 3)], MATS["chapa"], uv_tile=1.5)
    # Cumbrera del MISMO material: tapa la unión, sin canaleta negra.
    base.box("cumbrera", (0, 0, zc + 0.02), (0.2, D + 0.5, 0.06), MATS["chapa"])

    # Chapa acanalada: nervaduras que bajan por la pendiente.
    if lod < 2:
        paso = 0.5 if lod == 0 else 1.0
        y = -D / 2 + paso / 2
        while y < D / 2:
            for s in (-1, 1):
                base.beam(f"canal_{s}_{round(y, 2)}",
                          (s * W / 2, y, h + 0.03), (0, y, zc + 0.03),
                          0.045, 0.03, MATS["chapa"])
            y += paso
    return {
        "fotos": [],
        "fuente_forma": "REVISIÓN_CLAUDE_ETAPAB_Y_D.md:26 (sin ID de foto de galpón en el índice)",
        "forma": "por describir, requiere revisión visual: techo a dos aguas continuo con cumbrera, "
                 "chapa acanalada, paredes de chapa, gris galvanizado.",
        "parametros": {
            "ancho_m": P(W, "-", "SUPUESTO", "sin foto ID verificable"),
            "largo_m": P(D, "-", "SUPUESTO"),
            "alto_alero_m": P(h, "-", "SUPUESTO"),
            "altura_cumbrera_m": P(zc, "-", "SUPUESTO"),
            "color": P("gris galvanizado", "-", "SUPUESTO",
                       "permitido por revisión; sin foto ID"),
        },
    }


BUILDERS = {
    "puente_bailey_v2": build_bailey,
    "puente_hormigon_v2": build_hormigon,
    "alcantarilla_cano_simple_v2": lambda lod: build_alcantarilla("simple", lod),
    "alcantarilla_cano_doble_v2": lambda lod: build_alcantarilla("doble", lod),
    "alcantarilla_cajon_v2": lambda lod: build_alcantarilla("cajon", lod),
    "galpon_chapa_v2": build_galpon,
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
    w = bpy.data.worlds.new("MundoRev2")
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.58, 0.63, 0.68, 1)
    bg.inputs["Strength"].default_value = 0.8
    sc.world = w
    sun = bpy.data.objects.new("SolRev2", bpy.data.lights.new("SolRev2", "SUN"))
    sc.collection.objects.link(sun)
    sun.data.energy = 2.2
    sun.rotation_euler = (0.55, -0.35, 0.6)
    cam = bpy.data.objects.new("CamaraRev2", bpy.data.cameras.new("CamaraRev2"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def render_angles(cam, mid, lod, mn, mx):
    sc = bpy.context.scene
    dims = [mx[i] - mn[i] for i in range(3)]
    radio = max(dims[0], dims[1], dims[2], 1.0) * 1.15 + 0.8
    centro = Vector(((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, max(0.3, dims[2] * 0.45)))
    archivos = []
    for nombre, d0 in ANGULOS:
        d = Vector(d0).normalized()
        cam.location = centro + d * radio
        cam.rotation_euler = (centro - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 42 if max(dims[0], dims[1]) > 8 else 50
        p = RENDERS / mid / f"{mid}_lod{lod}_{nombre}.png"
        p.parent.mkdir(parents=True, exist_ok=True)
        if p.exists():
            raise FileExistsError(f"No se sobrescribe: {p}")
        sc.render.filepath = str(p)
        bpy.ops.render.render(write_still=True)
        archivos.append(str(p))
    return archivos


def copiar_texturas(carpeta: Path):
    usados = {m.name for ob in bpy.context.scene.objects if ob.type == 'MESH'
              for m in ob.data.materials if m}
    nombres = set()
    for m in bpy.data.materials:
        if m.name not in usados or not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                nombres.add(Path(n.image.filepath).name)
    dest = carpeta / "texturas"
    dest.mkdir(parents=True, exist_ok=True)
    for name in sorted(nombres):
        for src in (TEX / name, TEX / Path(name).with_suffix('.dds')):
            if not src.exists():
                raise FileNotFoundError(src)
            dst = dest / src.name
            if not dst.exists():
                shutil.copy2(src, base.nuevo(dst))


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
        "revision": "v2 — correcciones obligatorias de REVISIÓN_CLAUDE_ETAPAB_Y_D.md:23-26",
        "modelos_rehechos": [m[0] for m in MODELOS],
        "modelos_no_tocados": ["tranquera", "guardaganado", "mojon_km", "cartel_ripio",
                               "poste_alambrado"],
        "convencion_exportacion": {
            "axis_forward": "-Z", "axis_up": "Y", "apply_unit_scale": True,
            "apply_scale_options": "FBX_SCALE_ALL", "mesh_smooth_type": "FACE",
            "path_mode": "COPY", "embed_textures": False,
            "fuente": "src/app.js:6197-6200 (blenderScript, sin modificar)"},
        "orientacion": "+X ancho del camino, +Y sentido de circulación, -Y frente, +Z arriba; pivote en suelo",
        "unidades": "metros, escala 1:1",
        "limitacion": "Este modelo NO ve imágenes. Las formas se toman de descripciones del índice "
                      "y de la revisión; no se extrajeron medidas lineales. Las cotas son SUPUESTO "
                      "salvo el RGB del hormigón, que es COLOR MUESTRADO.",
        "escala_declarada_no_verificada": "IMG_7047 tiene celular de funda ~149,5x74,5 mm según el índice. "
                                          "No se usó para calcular cotas: requiere medición humana.",
        "modelos": {},
    }
    for mid, titulo in MODELOS:
        entrada = {"titulo": titulo, "lod": {}}
        for lod in (0, 1, 2):
            base.clear_scene()
            datos = BUILDERS[mid](lod)
            tris, mn, mx, nobj = base.metrics()
            carpeta = OUT / mid
            carpeta.mkdir(parents=True, exist_ok=True)
            fbx = carpeta / f"{mid}_lod{lod}.fbx"
            base.export_fbx(base.nuevo(fbx))
            copiar_texturas(carpeta)
            fotos = render_angles(cam, mid, lod, mn, mx)
            entrada["lod"][f"lod{lod}"] = {
                "triangulos": tris, "objetos_malla": nobj,
                "bbox_min_m": mn, "bbox_max_m": mx,
                "dimensiones_m": [round(mx[i] - mn[i], 3) for i in range(3)],
                "fbx": str(fbx), "renders": fotos,
                "fotos": datos["fotos"], "forma": datos["forma"],
                "parametros": datos["parametros"],
            }
            print(f"[rev2] {mid} lod{lod}: {tris} tris", flush=True)
        registro["modelos"][mid] = entrada
    (AQUI / "frag_modelos_revision_v2.json").write_text(
        json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[rev2] listo: {len(registro['modelos'])} modelos corregidos", flush=True)


if __name__ == "__main__":
    main()
