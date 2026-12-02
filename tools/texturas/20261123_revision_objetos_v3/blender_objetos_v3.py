"""Revisión v3 de objetos — 12 objetos retexturizados y renderizados EN CONTEXTO.

Copiado de `20261123_objetos_final/corregido_funda/blender_contextos_objetos_final_v2.py`
y modificado en carpeta NUEVA. No sobrescribe nada: aborta si existe una salida.

Uso:
  & 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background \
      --python tools/texturas/20261123_revision_objetos_v3/blender_objetos_v3.py

Convención: metros, 1:1, pivote en suelo, +X ancho del camino, +Y circulación.
Contexto con ripio v4 SIN funda de celular (no se rehace esa corrección).
Salidas NUEVAS:
  assets_fuente/texturas_fotos/20261123_revision_objetos_v3/modelos_v3/<objeto>/...
  tools/texturas/20261123_revision_objetos_v3/_renders_v3/<objeto>/*.png
  tools/texturas/20261123_revision_objetos_v3/frag_v3.json
ESTADO: ningún objeto se declara aprobado; todo queda a revisión visual de Claude.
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
PADRE_ETAPAB = ROOT / "tools" / "texturas" / "20261123_etapaB"
sys.path.insert(0, str(PADRE_ETAPAB))
import blender_modelos_etapaB as base  # noqa: E402  (helpers, NO ejecuta main)

TEX = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / "texturas_v3b"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / "modelos_v3"
RENDERS = AQUI / "_renders_v3"
FRAG = AQUI / "frag_v3.json"
RIPIO = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_piloto4" / "sets_pbr" / "piso_ripio_pedregoso_este_v4" / "piso_ripio_pedregoso_este_v4_albedo_1k.png"
PASTO = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "pasto_estepa_seca_etapaB" / "pasto_estepa_seca_etapaB_albedo_2k.png"

MATS = {}
P = lambda valor, foto, tipo, nota="": {"valor": valor, "foto": foto, "clasificacion": tipo, "nota": nota}  # noqa: E731
F_BAILEY = ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990", "IMG_6987", "IMG_6988"]
F_HORM = ["IMG_6973", "IMG_7046", "IMG_7048", "IMG_6998", "IMG_6999", "IMG_7001"]
F_CANAL = ["IMG_6973"]
F_GUARDA = ["IMG_7045", "IMG_7047"]
SIN_FOTO = []


# ------------------------------------------------------------------ materiales
def mat_img(nombre: str, png: Path, rough=0.8, metallic=0.0, normal=True):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(png), check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if normal:
        npath = png.with_name(png.name.replace("_albedo", "_normal"))
        if npath.exists():
            ntex = nt.nodes.new("ShaderNodeTexImage")
            ntex.image = bpy.data.images.load(str(npath), check_existing=True)
            ntex.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.35
            nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def mat_plain(nombre, rgb, rough=0.9, metallic=0.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    return m


def init_mats():
    def M(n, png, **kw):
        return mat_img(n, TEX / f"v3b_{png}_albedo.png", **kw)
    MATS.update({
        "hormigon": M("hormigon_v3b", "hormigon_manchado", rough=0.94),
        "hormigon_cabezal": M("cabezal_v3b", "hormigon_cabezal", rough=0.96),
        "naranja": M("naranja_v3b", "naranja_desgastado", rough=0.62, metallic=0.25),
        "rojo": M("rojo_v3b", "rojo_desgastado", rough=0.68, metallic=0.3),
        "blanco": M("blanco_v3b", "blanco_desgastado", rough=0.72, metallic=0.15),
        "madera": M("madera_v3b", "madera_gris", rough=0.94),
        "chapa": M("chapa_v3b", "chapa_oxido", rough=0.64, metallic=0.5),
        "tierra": M("tierra_v3b", "tierra_talud", rough=1.0),
        "acero": M("acero_v3b", "acero_oxido", rough=0.62, metallic=0.6),
        "alambre": M("alambre_v3b", "alambre_oxido", rough=0.74, metallic=0.45),
        "cartel": M("cartel_v3b", "amarillo_6997", rough=0.76),
        "mojon": M("mojon_v3b", "placa_mojon", rough=0.88),
        "oscuro": M("boca_v3b", "boca_oscura", rough=1.0),
        "borde": mat_plain("borde_negro_v3", (0.025, 0.024, 0.022), rough=0.9),
        "huella": mat_plain("huella_madera_v3", (0.115, 0.093, 0.075), rough=0.98),
        "ripio": mat_img("ripio_contexto", RIPIO, rough=0.95, normal=False),
        "pasto": mat_img("pasto_contexto", PASTO, rough=1.0, normal=False),
    })


# ------------------------------------------------------------------- modelos
def build_guardaganado(lod):
    w, d, z = 4.0, 3.0, 0.15
    base.box("fosa", (0, 0, 0.012), (w, d, 0.025), MATS["oscuro"])
    # Marco/fosa de hormigón visible, como en IMG_7045/7046.
    for sy in (-1, 1):
        base.box(f"marco_fosa_y_{sy}", (0, sy * (d / 2 + 0.10), 0.10),
                 (w + 0.5, 0.20, 0.20), MATS["hormigon_cabezal"])
    for sx in (-1, 1):
        base.box(f"marco_fosa_x_{sx}", (sx * (w / 2 + 0.10), 0, 0.10),
                 (0.20, d, 0.20), MATS["hormigon_cabezal"])
    n = 16 if lod == 0 else (9 if lod == 1 else 3)
    seg = 10 if lod == 0 else (6 if lod == 1 else 4)
    for i in range(n):
        y = -d / 2 + d * (i + 0.5) / n
        if lod == 2:
            base.box(f"barra_{i}", (0, y, z), (w, 0.035, 0.035), MATS["acero"])
        else:
            base.cyl(f"barra_{i}", (-w / 2, y, z), (w / 2, y, z), 0.028, MATS["acero"], seg=seg)
    for side in (-1, 1):
        base.box(f"riel_{side}", (side * (w / 2 - 0.05), 0, z + 0.03), (0.08, d, 0.08), MATS["acero"])
        for y in (-d / 2, d / 2):
            base.box(f"poste_{side}_{y}", (side * (w / 2 + 0.1), y, 0.6), (0.12, 0.12, 1.2), MATS["madera"])
        zs = (0.5, 0.95) if lod < 2 else (0.8,)
        for j, zz in enumerate(zs):
            base.alambre((side * (w / 2 + 0.1), 0, zz), (side * 8.0, 0, zz),
                         MATS["alambre"], lod, f"alambrado_{side}_{j}")
            base.box(f"baranda_rigida_{side}_{j}", (side * (w / 2 + 0.1), -4.0, zz),
                     (0.055, 6.5, 0.055), MATS["acero"])
        for k in (4.0, 8.0):
            base.box(f"poste_aux_{side}_{k}", (side * k, 0, 0.95), (0.11, 0.11, 1.9), MATS["madera"])
    if lod == 0:
        base.box("cartel", (2.45, 0, 1.5), (0.55, 0.04, 0.35), MATS["cartel"])
    return {"fotos": F_GUARDA,
            "forma": "rejilla de caños oxidados sobre fosa con marco de hormigón, postes de madera "
                     "y baranda lateral rígida + alambre (IMG_7045/7046)",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "diametro_cano_m": P(0.056, ",".join(F_GUARDA), "SUPUESTO",
                                     "IMG_7047 tiene funda declarada ~149,5x74,5 mm; este modelo NO ve imágenes, no midió"),
                "separacion_canos_m": P(round(d / n, 3), ",".join(F_GUARDA), "SUPUESTO", "sin medición lineal"),
                "ancho_rejilla_m": P(w, ",".join(F_GUARDA), "SUPUESTO"),
                "postes_y_baranda": P("postes madera 1,2 m + alambre", "IMG_7045", "DESCRITO / cotas SUPUESTO")}}


def build_bailey(lod):
    L, W, z0, alto = 12.0, 4.2, 1.6, 1.5
    for s in (-1, 1):
        r = base.wedge(f"rampa_tierra_{s}", W + 1.4, 4.0, z0, MATS["tierra"])
        r.location = (0, s * (L / 2 + 2.0), 0)
        # Estribo BAJO, retrasado: en v2 una pared oliva tapaba la vista frontal.
        base.box(f"estribo_{s}", (0, s * (L / 2 - 0.05), 0.32),
                 (W + 0.7, 0.45, 0.64), MATS["hormigon_cabezal"])
    n = 42 if lod == 0 else (18 if lod == 1 else 0)
    if n:
        for i in range(n):
            y = -L / 2 + L * (i + 0.5) / n
            base.box(f"tablon_{i}", (0, y, z0 + 0.06), (W, L / n - 0.015, 0.12), MATS["madera"])
    else:
        base.box("tablero_madera", (0, 0, z0), (W, L, 0.24), MATS["madera"])
    # Dos huellas de tablón DISCRETAS (no una franja lisa continua).
    nh = 20 if lod == 0 else 8
    for s in (-1, 1):
        for i in range(nh):
            y = -L / 2 + L * (i + 0.5) / nh
            base.box(f"huella_{s}_{i}", (s * 0.78, y, z0 + 0.135),
                     (0.46, L / nh - 0.06, 0.03), MATS["huella"])
    panels = 8 if lod == 0 else (4 if lod == 1 else 2)
    paso = L / panels
    for lado in (-1, 1):
        x = lado * (W / 2 + 0.06)
        if lod < 2:
            for i in range(panels + 1):
                y = -L / 2 + i * paso
                base.beam(f"montante_{lado}_{i}", (x, y, z0 + 0.12), (x, y, z0 + alto), 0.09, 0.09, MATS["rojo"])
            for i in range(panels):
                ya, yb = -L / 2 + i * paso, -L / 2 + (i + 1) * paso
                base.beam(f"marco_inf_{lado}_{i}", (x, ya, z0 + 0.12), (x, yb, z0 + 0.12), 0.08, 0.08, MATS["rojo"])
                base.beam(f"marco_sup_{lado}_{i}", (x, ya, z0 + alto), (x, yb, z0 + alto), 0.08, 0.08, MATS["rojo"])
                base.beam(f"diagonal_{lado}_{i}", (x, ya, z0 + 0.16), (x, yb, z0 + alto - 0.04), 0.07, 0.07, MATS["rojo"])
                if lod == 0:
                    base.beam(f"contradiagonal_{lado}_{i}", (x, ya, z0 + alto - 0.04),
                              (x, yb, z0 + 0.16), 0.06, 0.06, MATS["rojo"])
        else:
            base.box(f"panel_rojo_macizo_{lado}", (x, 0, z0 + 0.85), (0.1, L, 1.05), MATS["rojo"])
    segs = 6 if lod == 0 else (2 if lod == 1 else 1)
    for fin in (-1, 1):
        for lado in (-1, 1):
            p0 = (lado * W / 2, fin * L / 2)
            p1 = (lado * (W / 2 + 2.0), fin * (L / 2 + 2.0))
            for i in range(segs):
                t0, t1 = i / segs, (i + 1) / segs
                a = (p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0, 0.75)
                b = (p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1, 0.75)
                base.beam(f"defensa_{fin}_{lado}_{i}", a, b, 0.14, 0.42,
                          MATS["rojo"] if i % 2 == 0 else MATS["blanco"])
    return {"fotos": F_BAILEY, "forma": "reticulados rojos altos con marco y X, tablones con dos huellas, "
                                        "defensas rojo/blanco a 45° en ambas entradas, estribos con rampa de tierra",
            "estado_revision": "PENDIENTE_APROBACION_LUCAS_CLAUDE",
            "nota": "Propuesta retexturizada; Claude/lucas deben aprobar o corregir. NUNCA aprobado por este agente.",
            "parametros": {
                "largo_m": P(L, ",".join(F_BAILEY), "SUPUESTO"),
                "ancho_calzada_m": P(W, ",".join(F_BAILEY), "SUPUESTO", "índice: ≈1 carril"),
                "alto_panel_m": P(alto, ",".join(F_BAILEY), "SUPUESTO", "revisión dice ~1,5 m, no medido"),
                "altura_tablero_m": P(z0 + 0.12, ",".join(F_BAILEY), "SUPUESTO"),
                "defensas_rojo_blanco": P("45° ambas entradas", ",".join(F_BAILEY), "DESCRITO (sin cota)"),
                "tablero": P("tablones + dos huellas longitudinales", ",".join(F_BAILEY), "DESCRITO (sin cota)")}}


def baranda_naranja(lado, y0, y1, z, lod, tag):
    for k, zz in enumerate((z + 0.55, z + 1.05) if lod < 2 else (z + 0.85,)):
        base.box(f"{tag}_rail_{k}", (lado, (y0 + y1) / 2, zz), (0.09, y1 - y0, 0.09), MATS["naranja"])
    n = 7 if lod == 0 else (4 if lod == 1 else 2)
    for i in range(n):
        y = y0 + (y1 - y0) * i / max(1, n - 1)
        base.box(f"{tag}_poste_{i}", (lado, y, z + 0.55), (0.1, 0.1, 1.1), MATS["naranja"])


def build_puente_hormigon(lod):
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
            base.box(f"pila_{i}", (0, y, (z - 0.35) / 2), (3.6, 0.6, z - 0.35), MATS["hormigon"])
    for i, y in enumerate((-L / 4, L / 4)):
        base.box(f"junta_{i}", (0, y, z + 0.17), (W, 0.03, 0.01), MATS["oscuro"])
    for lado in (-1, 1):
        baranda_naranja(lado * (W / 2 - 0.12), -L / 2 + 0.3, L / 2 - 0.3, z + 0.16, lod,
                        f"baranda_naranja_{lado}")
    return {"fotos": F_HORM, "forma": "hormigón manchado sin camuflaje; baranda metálica naranja desgastada",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "largo_m": P(L, "IMG_7048", "SUPUESTO"),
                "ancho_calzada_m": P(W, "IMG_7048", "SUPUESTO", "índice: carril más ancho, sin número"),
                "altura_tablero_m": P(z, "IMG_7048", "SUPUESTO"),
                "alto_baranda_m": P(1.1, "IMG_7048", "SUPUESTO", "naranja DESCRITO por foto"),
                "color_hormigon": P([164.0, 162.5, 157.0], "IMG_6973, IMG_7046", "COLOR MUESTRADO",
                                    "mediana de píxeles grises; no es cota")}}


def build_puente_madera(lod):
    L, W, z = 10.0, 4.6, 1.9
    n = 34 if lod == 0 else (14 if lod == 1 else 0)
    if n:
        for i in range(n):
            y = -L / 2 + L * (i + 0.5) / n
            base.box(f"tabla_{i}", (0, y, z + 0.06), (W, L / n - 0.02, 0.12), MATS["madera"])
    else:
        base.box("tablero", (0, 0, z), (W, L, 0.24), MATS["madera"])
    for s in (-1, 1):
        base.box(f"estribo_{s}", (0, s * (L / 2 - 0.35), (z - 0.3) / 2),
                 (W + 0.6, 0.7, z - 0.3), MATS["hormigon"])
    if lod < 2:
        for i in range(3):
            x = -1.6 + 1.6 * i
            base.beam(f"vigamadera_{i}", (x, -4.8, 1.6), (x, 4.8, 1.6), 0.28, 0.45, MATS["madera"])
        for i, y in enumerate((-L / 4, L / 4)):
            base.box(f"pila_{i}", (0, y, (z - 0.35) / 2), (2.7, 0.6, z - 0.35), MATS["hormigon"])
    for lado in (-1, 1):
        x = lado * (W / 2 - 0.1)
        base.rail_post(f"baranda_madera_{lado}", x, -L / 2 + 0.3, L / 2 - 0.3, 1.05, MATS["madera"], lod)
    return {"fotos": [], "fuente_forma": "blender_modelos_etapaB.build_puente_madera (v1, SIN FOTO PROPIA)",
            "forma": "tablero de tablones de madera gris gastada, vigas y barandas de madera, estribos de hormigón manchado",
            "estado_revision": "PENDIENTE_APROBACION_LUCAS_CLAUDE",
            "nota": "Sin foto propia del puente de madera: se reutiliza paleta/textura de tablones Bailey. "
                    "Propuesta pendiente; no se declara aprobado. Si Claude lo rechaza, hace falta una foto concreta.",
            "parametros": {
                "largo_m": P(L, "-", "SUPUESTO"), "ancho_calzada_m": P(W, "-", "SUPUESTO"),
                "altura_tablero_m": P(z + 0.12, "-", "SUPUESTO"),
                "estado": P("texturizado y en escala 1:1; requiere juicio en AC", "-", "SUPUESTO")}}


def talud_alcantarilla(tag, s, xh, ancho):
    """Terraplén que sube desde el cabezal hacia afuera; deja la boca visible."""
    x0, x1 = s * (xh + 0.38), s * (xh + 2.7)
    y = ancho / 2 + 0.9
    verts = [(x0, -y, 0.02), (x0, y, 0.02), (x1, -y, 0.72), (x1, y, 0.72),
             (x0, -y, 0.16), (x0, y, 0.16), (x1, -y, 0.88), (x1, y, 0.88)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3),
             (0, 4, 6, 2), (1, 3, 7, 5)]
    return base.new_mesh(tag, verts, faces, MATS["tierra"], uv_tile=1.4)


def build_alcantarilla(kind, lod):
    """Cabezal con BOCA CIRCULAR real (aro + interior hueco + aletas).

    La revisión rechazó los bloques blanco/negro: acá la boca es un anillo de
    hormigón con interior texturizado (no placa negra), apoyado en un talud
    y semienterrado, como IMG_6973.
    """
    if kind == "simple":
        centros, ri, ro, wall_w = [0.0], 0.45, 0.68, 2.5
    elif kind == "doble":
        centros, ri, ro, wall_w = [-0.85, 0.85], 0.36, 0.55, 4.0
    else:
        centros, ri, ro, wall_w = [0.0], 0.60, 0.82, 2.7
    zc = ri + 0.20
    xh, seg = 3.9, (24 if lod == 0 else (14 if lod == 1 else 8))
    for s in (-1, 1):
        x = s * xh
        talud_alcantarilla(f"talud_{s}", s, xh, wall_w)
        base.box(f"solera_{s}", (s * (xh + 0.10), 0, 0.09),
                 (0.75, wall_w + 1.9, 0.18), MATS["hormigon_cabezal"])
        for cy in centros:
            if kind == "cajon":
                base.box(f"cajon_fondo_{s}_{cy}", (s * (xh - 0.30), cy, zc),
                         (0.04, ri * 1.9, ri * 1.9), MATS["oscuro"])
                for w in (-1, 1):
                    base.box(f"cajon_jamba_{s}_{cy}_{w}",
                             (s * xh, cy + w * (ri + 0.13), zc),
                             (0.34, 0.26, 2 * (ri + 0.13)), MATS["hormigon_cabezal"])
                base.box(f"cajon_dintel_{s}_{cy}", (s * xh, cy, zc + ri + 0.13),
                         (0.34, 2 * (ri + 0.26), 0.26), MATS["hormigon_cabezal"])
            else:
                base.cyl(f"aro_cabezal_{s}_{cy}",
                         (s * (xh - 0.17), cy, zc), (s * (xh + 0.17), cy, zc),
                         ro, MATS["hormigon_cabezal"], seg=seg, inner=ri)
                base.cyl(f"interior_boca_{s}_{cy}",
                         (s * (xh + 0.06), cy, zc), (s * (xh - 0.34), cy, zc),
                         ri * 0.97, MATS["oscuro"], seg=seg)
                base.cyl(f"cano_corto_{s}_{cy}",
                         (s * (xh - 0.16), cy, zc), (s * (xh - 0.92), cy, zc),
                         ri * 0.94, MATS["chapa"], seg=seg, inner=ri * 0.80)
                if lod < 2:
                    for k in (0.38, 0.62, 0.86):
                        base.cyl(f"corrugacion_{s}_{cy}_{k}",
                                 (s * (xh - k + 0.018), cy, zc),
                                 (s * (xh - k - 0.018), cy, zc),
                                 ri * 0.99, MATS["acero"], seg=seg, inner=ri * 0.90)
        for w in (-1, 1):
            for cy in centros:
                aleta = base.box(f"aleta_{s}_{cy}_{w}",
                                 (s * (xh + 0.34), cy + w * (wall_w / 2 - 0.2), zc * 0.52),
                                 (0.24, 1.35, zc * 1.05), MATS["hormigon_cabezal"])
                aleta.rotation_euler[2] = math.radians(w * 28 * s)
    return {"fotos": F_CANAL,
            "forma": "cabezal de hormigón con boca circular (aro texturizado + interior hueco), "
                     "caño corrugado corto, aletas y talud semienterrado",
            "estado_revision": "REHECHO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "diametro_boca_m": P(round(ri * 2, 2), "IMG_6973", "SUPUESTO",
                                     "sin medición lineal: el modelo no ve imágenes"),
                "diametro_exterior_aro_m": P(round(ro * 2, 2), "IMG_6973", "SUPUESTO"),
                "tramo_visible_m": P(0.76, "IMG_6973", "SUPUESTO", "resto bajo calzada"),
                "cabezal_x_m": P(xh, "IMG_6973", "SUPUESTO"),
                "color_hormigon": P("gris con manchas", "IMG_6973, IMG_7046", "COLOR MUESTRADO"),
                "referencia": P("cabezal de hormigón y agua oscura debajo", "IMG_6973", "DESCRITO")}}


def build_galpon(lod):
    W, D, h, subida = 12.0, 8.0, 3.2, 1.4
    base.box("piso", (0, 0, 0.05), (W, D, 0.1), MATS["hormigon"])
    base.box("pared_norte", (0, D / 2, h / 2), (W, 0.12, h), MATS["chapa"])
    for s in (-1, 1):
        base.box(f"pared_{s}", (s * W / 2, 0, h / 2), (0.12, D, h), MATS["chapa"])
    ancho_fachada = (W - 3.0) / 2
    base.box("frente_izq", (-W / 2 + ancho_fachada / 2, -D / 2, h / 2), (ancho_fachada, 0.12, h), MATS["chapa"])
    base.box("frente_der", (W / 2 - ancho_fachada / 2, -D / 2, h / 2), (ancho_fachada, 0.12, h), MATS["chapa"])
    base.box("dintel", (0, -D / 2, h - 0.3), (3.0, 0.12, 0.6), MATS["chapa"])
    base.box("puerta", (0, -D / 2 - 0.03, 1.4), (2.9, 0.06, 2.8), MATS["madera"])
    zc = h + subida
    izq = [(-W / 2, -D / 2, h), (0, -D / 2, zc), (0, D / 2, zc), (-W / 2, D / 2, h)]
    der = [(0, -D / 2, zc), (W / 2, -D / 2, h), (W / 2, D / 2, h), (0, D / 2, zc)]
    base.new_mesh("faldo_izquierdo", izq, [(0, 1, 2, 3)], MATS["chapa"], uv_tile=1.5)
    base.new_mesh("faldo_derecho", der, [(0, 1, 2, 3)], MATS["chapa"], uv_tile=1.5)
    base.box("cumbrera", (0, 0, zc + 0.02), (0.2, D + 0.5, 0.06), MATS["chapa"])
    if lod < 2:
        paso = 0.5 if lod == 0 else 1.0
        y = -D / 2 + paso / 2
        while y < D / 2:
            for s in (-1, 1):
                base.beam(f"canal_{s}_{round(y, 2)}", (s * W / 2, y, h + 0.03),
                          (0, y, zc + 0.03), 0.045, 0.03, MATS["chapa"])
            y += paso
    return {"fotos": SIN_FOTO, "fuente_forma": "REVISIÓN_CLAUDE_ETAPAB_Y_D.md:26",
            "forma": "techo a dos aguas CONTINUO con cumbrera, chapa acanalada con óxido, paredes de chapa; sin canaleta negra",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "ancho_m": P(W, "-", "SUPUESTO", "sin ID de foto de galpón"),
                "largo_m": P(D, "-", "SUPUESTO"), "alto_alero_m": P(h, "-", "SUPUESTO"),
                "altura_cumbrera_m": P(zc, "-", "SUPUESTO"),
                "color": P("gris galvanizado", "-", "SUPUESTO", "permitido por revisión")}}


def build_tranquera(lod):
    w, h, s = 3.6, 1.45, 0.12
    for side in (-1, 1):
        base.box(f"poste_{side}", (side * w / 2, 0, h / 2), (s, s, h), MATS["madera"])
    for z in (0.55, 1.2):
        base.box(f"hoja_rail_{z}", (0, 0, z), (w - s, 0.07, 0.09), MATS["madera"])
    pickets = 7 if lod == 0 else (5 if lod == 1 else 2)
    for i in range(pickets):
        x = -w / 2 + s + (w - 2 * s) * i / max(1, pickets - 1)
        base.box(f"picket_{i}", (x, 0, 0.9), (0.07, 0.06, 1.5), MATS["madera"])
    if lod < 2:
        base.beam("puntal", (-w / 2 + 0.1, -0.35, 0.15), (-w / 2 + 1.3, 0, 1.15), 0.07, 0.07, MATS["madera"])
        base.box("traba", (w / 2 - 0.25, -0.08, 1.0), (0.5, 0.06, 0.07), MATS["madera"])
    zs = (0.35, 0.70, 1.05, 1.40, 1.75) if lod < 2 else (0.85,)
    for side in (-1, 1):
        for j, z in enumerate(zs):
            base.cyl(f"alambrado_{side}_{j}", (side * w / 2, 0, z), (side * 8.0, 0, z),
                     0.0055, MATS["alambre"], seg=6 if lod == 0 else 4)
        for k in (4.0, 6.0, 8.0):
            base.box(f"poste_aux_{side}_{k}", (side * k, 0, 0.95), (0.11, 0.11, 1.9), MATS["madera"])
    if lod == 0:
        base.box("cartel_estancia", (-w / 2 - 0.35, 0, 1.65), (0.7, 0.04, 0.35), MATS["cartel"])
    # Rotar TODAS las mallas 90° en Z: el alambrado queda paralelo al camino.
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            ob.rotation_euler[2] = math.radians(90)
    return {"fotos": SIN_FOTO, "fuente_forma": "revisión: tranquera aprobada (v1); alambrado a los lados",
            "forma": "hoja de madera gris gastada con alambrado de 5 hilos a ambos lados",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "ancho_estructura_m": P(w, "-", "SUPUESTO"), "alto_m": P(h, "-", "SUPUESTO"),
                "alambrado_por_lado_m": P(8.0, "-", "SUPUESTO"),
                "estado": P("aprobada en 1ª pasada; escala a verificar en AC", "-", "PENDIENTE AC")}}


def build_mojon(lod):
    h = 1.0
    base.box("base", (0, 0, 0.06), (0.38, 0.38, 0.12), MATS["hormigon"])
    base.box("cuerpo", (0, 0, h / 2 + 0.12), (0.23, 0.23, h), MATS["hormigon"])
    # Cara legible hacia -Y (donde está la cámara), con texto KM 12 en la textura.
    base.box("placa_km", (0, -0.118, 0.68), (0.2, 0.006, 0.42), MATS["mojon"])
    if lod == 0:
        base.box("franja_negra", (0, -0.122, 0.42), (0.2, 0.007, 0.035), MATS["borde"])
    return {"fotos": SIN_FOTO, "fuente_forma": "v1 (mojón genérico KM 12)",
            "forma": "mojón de hormigón manchado con placa KM 12 legible y franja negra",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "alto_m": P(h + 0.12, "-", "SUPUESTO"), "base_m": P([0.38, 0.38], "-", "SUPUESTO"),
                "estado": P("texturizado; escala 1:1 a verificar en AC", "-", "PENDIENTE AC")}}


def dia_placa(tag, y, z, d, mat, uv_tile=0.9):
    """Rombo vertical en el plano XZ; cara frontal mirando a -Y (cámara)."""
    h = d / 2
    pts = [(0, z + h), (-h, z), (0, z - h), (h, z)]
    verts = [(x, y, zz) for x, zz in pts] + [(x, y + 0.05, zz) for x, zz in pts]
    faces = [(0, 1, 2, 3), (7, 6, 5, 4)] + [
        (i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    return base.new_mesh(tag, verts, faces, mat, uv_tile=uv_tile)


def simbolo_curva(zc, y):
    """Dos flechas curvas opuestas (curva / contracurva) en negro, sobre la placa."""
    mat = MATS["borde"]
    for idx, (x0, x1, z0, curva) in enumerate([
            (0.24, -0.16, zc + 0.14, 0.07), (-0.24, 0.16, zc - 0.14, -0.07)]):
        pts = [(x0 + (x1 - x0) * t, z0 + curva * math.sin(math.pi * t))
               for t in (0, 0.25, 0.5, 0.75, 1)]
        for k in range(len(pts) - 1):
            base.beam(f"simbolo_{idx}_{k}", (pts[k][0], y, pts[k][1]),
                      (pts[k + 1][0], y, pts[k + 1][1]), 0.035, 0.035, mat)
        sgn = 1 if x1 > x0 else -1
        for a in (-1, 1):
            base.beam(f"punta_{idx}_{a}", (x1, y, z0),
                      (x1 - sgn * 0.10, y, z0 + a * 0.075), 0.032, 0.032, mat)


def build_cartel(lod):
    base.box("poste", (0, 0, 1.08), (0.085, 0.085, 2.16), MATS["acero"])
    dia, zc = 0.90, 1.78
    # Borde negro POR DETRÁS de la cara amarilla; la placa queda FIJADA al poste.
    dia_placa("borde_negro", -0.075, zc, dia + 0.09, MATS["borde"])
    dia_placa("placa_amarilla", -0.115, zc, dia, MATS["cartel"])
    for z in (zc - 0.20, zc + 0.20):
        base.box(f"soporte_{z}", (0, -0.055, z), (0.10, 0.11, 0.05), MATS["acero"])
    if lod < 2:
        simbolo_curva(zc, -0.148)
    return {"fotos": ["IMG_6997"],
            "fuente_forma": "IMG_6997 convertida en este lote (antes citada pero no disponible)",
            "forma": "cartel amarillo con borde negro y símbolo de curva/contracurva, FIJADO al poste",
            "estado_revision": "REHECHO_PENDIENTE_REVISION_CLAUDE",
            "nota_simbolo": "trazado vectorial aproximado desde la descripción del índice; "
                            "no es un calco de la foto: Claude debe comparar con IMG_6997",
            "parametros": {
                "alto_m": P(2.16, "IMG_6997", "SUPUESTO"),
                "placa_m": P(dia, "IMG_6997", "SUPUESTO"),
                "color": P("amarillo con borde negro y símbolo", "IMG_6997", "DESCRITO"),
                "fijacion": P("placa y poste solapados con soportes", "IMG_6997", "CORREGIDO")}}


def build_poste(lod):
    span, h = 3.0, 2.35
    for y in (0, span):
        base.box(f"poste_{y}", (0, y, h / 2), (0.13, 0.13, h), MATS["madera"])
    zs = (0.35, 0.7, 1.05, 1.4, 1.75) if lod == 0 else ((0.5, 1.0, 1.5) if lod == 1 else (1.0,))
    for i, z in enumerate(zs):
        base.cyl(f"hilo_{i}", (0, 0, z), (0, span, z), 0.0055, MATS["alambre"],
                 seg=6 if lod == 0 else 4)
    return {"fotos": SIN_FOTO, "fuente_forma": "v1 poste de alambrado",
            "forma": "poste de madera gris gastada con 5 hilos de alambre oxidado más visibles",
            "estado_revision": "MEJORADO_PENDIENTE_REVISION_CLAUDE",
            "parametros": {
                "vano_m": P(span, "-", "SUPUESTO"), "alto_m": P(h, "-", "SUPUESTO"),
                "hilos": P(len(zs), "-", "SUPUESTO"),
                "estado": P("texturizado; escala a verificar en AC", "-", "PENDIENTE AC")}}


BUILDERS = {
    "guardaganado": build_guardaganado,
    "puente_bailey": build_bailey,
    "puente_hormigon": build_puente_hormigon,
    "puente_madera": build_puente_madera,
    "tranquera": build_tranquera,
    "alcantarilla_cano_simple": lambda lod: build_alcantarilla("simple", lod),
    "alcantarilla_cano_doble": lambda lod: build_alcantarilla("doble", lod),
    "alcantarilla_cajon": lambda lod: build_alcantarilla("cajon", lod),
    "galpon": build_galpon,
    "mojon": build_mojon,
    "cartel": build_cartel,
    "poste": build_poste,
}

# Contexto: los objetos de borde van en el origen y el camino se corre a -4.6 m.
BORDE = {"tranquera", "galpon", "mojon", "cartel", "poste"}
EN_CAMINO = {"guardaganado", "puente_bailey", "puente_hormigon", "puente_madera",
             "alcantarilla_cano_simple", "alcantarilla_cano_doble", "alcantarilla_cajon"}
OBJETOS = list(BUILDERS)

ALTOS = {"galpon": 2.3, "puente_bailey": 2.0, "puente_hormigon": 2.4, "puente_madera": 1.8,
         "tranquera": 1.0, "cartel": 1.6, "poste": 1.2, "mojon": 0.6, "guardaganado": 0.5}
LARGOS = {"puente_bailey": 12.0, "puente_hormigon": 12.0, "puente_madera": 10.0}


# --------------------------------------------------------------- contexto/renders
def clear_meshes():
    for ob in list(bpy.context.scene.objects):
        if ob.type == 'MESH':
            bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def contexto(road_x: float):
    # Calzada de ripio REAL (textura del repo). Superficie en z=0.
    base.box("contexto_ripio", (road_x, 0, -0.06), (7.0, 52.0, 0.12), MATS["ripio"], uv_tile=3.0)
    for s in (-1, 1):
        base.box(f"contexto_hombro_{s}", (road_x + s * 4.2, 0, -0.05),
                 (1.4, 52.0, 0.10), MATS["ripio"], uv_tile=3.0)
        base.box(f"contexto_pasto_{s}", (road_x + s * 13.0, 0, -0.045),
                 (17.2, 52.0, 0.09), MATS["pasto"], uv_tile=2.0)


def exportar_fbx(path: Path, objetos):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objetos:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]
    bpy.ops.export_scene.fbx(
        filepath=str(path), use_selection=True, object_types={'MESH'},
        apply_unit_scale=True, apply_scale_options='FBX_SCALE_ALL',
        axis_forward='-Z', axis_up='Y', use_mesh_modifiers=True,
        mesh_smooth_type='FACE', add_leaf_bones=False, bake_anim=False,
        path_mode='COPY', embed_textures=False)


def copiar_texturas(carpeta: Path):
    dest = carpeta / "texturas"
    dest.mkdir(parents=True, exist_ok=True)
    for f in sorted(TEX.iterdir()):
        if not f.is_file():
            continue
        dst = dest / f.name
        if not dst.exists():
            shutil.copy2(f, base.nuevo(dst))


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 14
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 640, 480
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    w = bpy.data.worlds.new("CieloObjetosFinal")
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.55, 0.65, 0.78, 1)
    bg.inputs["Strength"].default_value = 0.75
    sc.world = w
    sol = bpy.data.objects.new("SolObjetosFinal", bpy.data.lights.new("SolObjetosFinal", 'SUN'))
    sc.collection.objects.link(sol)
    sol.data.energy = 2.3
    sol.data.angle = math.radians(8)
    sol.rotation_euler = (0.58, -0.42, 0.62)
    cam = bpy.data.objects.new("CamaraObjetosFinal", bpy.data.cameras.new("CamaraObjetosFinal"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def destinos_render(objeto: str) -> dict:
    salida = {}
    for nombre in ("auto", "tres_cuartos"):
        p = RENDERS / objeto / f"{objeto}_{nombre}.png"
        p.parent.mkdir(parents=True, exist_ok=True)
        if p.exists():
            raise FileExistsError(f"No se sobrescribe: {p}")
        salida[nombre] = p
    return salida


def main():
    for salida in (OUT, RENDERS):
        if salida.exists():
            raise FileExistsError(f"No se reutiliza salida existente: {salida}")
    if FRAG.exists():
        raise FileExistsError(f"No se sobrescribe: {FRAG}")
    if not RIPIO.exists():
        raise FileNotFoundError(f"Falta textura ripio v4 sin funda: {RIPIO}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    init_mats()
    cam = setup_render()
    registro = {
        "id": "revision_objetos_v3_renders",
        "correccion": "lote NUEVO de revisión: alcantarillas y cartel rehechos, desgaste/AO y parche "
                      "fotográfico propio en todas las texturas; contexto ripio v4 sin funda heredado",
        "textura_contexto_version": "piso_ripio_pedregoso_este_v4_albedo_1k.png",
        "estado_global": "PARA REVISION VISUAL DE CLAUDE — NO APROBADO",
        "pendientes_explicitos": ["puente_bailey", "puente_madera"],
        "funda_celular": "NO se rehace ni se toca: corrección v2 intacta",
        "convencion_exportacion": {
            "axis_forward": "-Z", "axis_up": "Y", "apply_unit_scale": True,
            "apply_scale_options": "FBX_SCALE_ALL", "mesh_smooth_type": "FACE",
            "path_mode": "COPY", "embed_textures": False,
            "fuente": "src/app.js blenderScript (sin modificar)"},
        "orientacion": "+X ancho del camino, +Y circulación, -Y frente, +Z arriba; pivote en suelo (z=0)",
        "unidades": "metros, escala 1:1",
        "contexto": {
            "ripio": str(RIPIO), "pasto": str(PASTO),
            "declaracion": "ripio v4 y pasto REALES del repo (solo lectura); ripio v4 sin la funda del "
                           "celular de la v3; sin exposición especial; sol + cielo; dos cámaras por "
                           "objeto (1,2 m y 3/4 cercana)",
            "limitacion": "no se agregaron tarjetas de coirón al contexto por tiempo de render; "
                          "el pasto es textura de suelo"},
        "limitacion_visual": "Este modelo NO puede ver imágenes; las formas se reconstruyen de descripciones "
                             "del índice/revisión y se corrigen según REVISIÓN_CLAUDE_ETAPAB_Y_D.md. "
                             "Todas las cotas lineales son SUPUESTO; IMG_7047 no fue medida.",
        "objetos": {},
    }
    for objeto in OBJETOS:
        entrada = {"lod": {}}
        for lod in (0, 1, 2):
            clear_meshes()
            antes = set(bpy.context.scene.objects)
            datos = BUILDERS[objeto](lod)
            nuevos = [o for o in bpy.context.scene.objects if o not in antes and o.type == 'MESH']
            tris, mn, mx, nobj = base.metrics()
            carpeta = OUT / objeto
            carpeta.mkdir(parents=True, exist_ok=True)
            fbx = carpeta / f"{objeto}_lod{lod}.fbx"
            exportar_fbx(base.nuevo(fbx), nuevos)
            copiar_texturas(carpeta)
            entrada["lod"][f"lod{lod}"] = {
                "triangulos": tris, "objetos_malla": nobj,
                "bbox_min_m": mn, "bbox_max_m": mx,
                "dimensiones_m": [round(mx[i] - mn[i], 3) for i in range(3)],
                "fbx": str(fbx),
            }
            if lod == 0:
                road_x = -4.6 if objeto in BORDE else 0.0
                contexto(road_x)
                target_z = ALTOS.get(objeto, 1.0)
                destinos = destinos_render(objeto)
                poses = _poses(objeto, target_z)
                for nombre, p in destinos.items():
                    pos, aim, lens = poses[nombre]
                    cam.location = pos
                    cam.rotation_euler = (Vector(aim) - cam.location).to_track_quat('-Z', 'Y').to_euler()
                    cam.data.lens = lens
                    bpy.context.scene.render.filepath = str(p)
                    bpy.ops.render.render(write_still=True)
                    print(f"[contextos] {objeto} {nombre}", flush=True)
                entrada["renders"] = {k: str(v) for k, v in destinos.items()}
                entrada["fotos"] = datos["fotos"]
                if datos.get("fuente_forma"):
                    entrada["fuente_forma"] = datos["fuente_forma"]
                entrada["forma"] = datos["forma"]
                entrada["parametros"] = datos["parametros"]
                entrada["estado_revision"] = datos.get(
                    "estado_revision", "MEJORADO_PENDIENTE_REVISION_CLAUDE")
                if datos.get("nota"):
                    entrada["nota"] = datos["nota"]
                if datos.get("nota_simbolo"):
                    entrada["nota_simbolo"] = datos["nota_simbolo"]
                entrada["road_x_m"] = road_x
        registro["objetos"][objeto] = entrada
        print(f"[contextos] listo {objeto}: {entrada['lod']['lod0']['triangulos']} tris", flush=True)
    FRAG.write_text(
        json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[contextos] FIN: {len(registro['objetos'])} objetos", flush=True)


def _poses(objeto, target_z):
    """Devuelve las mismas poses que camaras(), para aplicarlas al render."""
    # Se calculan de nuevo de forma determinista (idénticas a camaras()).
    if objeto in EN_CAMINO and objeto.startswith("puente_"):
        L = LARGOS[objeto]
        return {"auto": ((0, -L / 2 - 8.5, 1.2), (0, 0, target_z), 42),
                "tres_cuartos": ((L * 0.42, -L * 0.6, 4.8), (0, 0, target_z), 38)}
    if objeto.startswith("alcantarilla"):
        return {"auto": ((8.5, -7.5, 1.2), (3.9, 0, target_z), 52),
                "tres_cuartos": ((8.0, -4.5, 2.9), (3.9, 0, target_z), 46)}
    if objeto == "guardaganado":
        return {"auto": ((0, -7.5, 1.2), (0, 0, target_z), 52),
                "tres_cuartos": ((5.5, -4.5, 2.4), (0, 0, target_z), 46)}
    if objeto == "galpon":
        return {"auto": ((-3.0, -13.0, 1.2), (0, 0, target_z), 40),
                "tres_cuartos": ((13.0, -13.0, 6.0), (0, 0, target_z), 36)}
    if objeto in ("mojon", "cartel", "poste"):
        # Objetos pequeños: acercar para que la textura se lea en la hoja.
        return {"auto": ((-3.2, -4.6, 1.2), (0, 0, target_z), 50),
                "tres_cuartos": ((3.2, -3.4, 2.0), (0, 0, target_z), 50)}
    return {"auto": ((-3.4, -8.0, 1.2), (0, 0, target_z), 50),
            "tres_cuartos": ((5.6, -5.2, 2.6), (0, 0, target_z), 46)}


if __name__ == "__main__":
    main()
