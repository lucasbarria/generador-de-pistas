"""Piloto 4 de texturas: correcciones pedidas por la auditoría 2026-11-23 01:25.

Escribe SOLO en:
  assets_fuente/texturas_fotos/20261123_piloto4/
  docs/texturas/20261123_piloto4/
Ninguna salida existente se sobrescribe: si aparece, aborta.

Modos:
  --antes  : reconstruye (en carpeta nueva) el albedo/var2 del piloto v3 para
             demostrar FAIL de la compuerta de costuras y la presencia del celular.
  --despues: genera los sets corregidos (sin celular, sin costuras, variantes
             nuevas) y las máscaras.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dds_writer import write_bgra, write_dxt1
from pbr_pipeline import (_font, _wrap_gaussian, color_stats, crop_square, delight,
                          derive_maps, load_heic, resize, seam_metrics, sha256_file,
                          to_arr, to_img)
from rectificar import horizon_metrics, rectify_lower_strip
from tile_shift_v3 import mincut_shift_tile, variantes as variantes_v3
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import seamless

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
BASE = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_piloto4"
ANTES = BASE / "antes_v3_reconstruido"
SETS = BASE / "sets_pbr"
MASCARAS = BASE / "mascaras"
INTER = BASE / "intermedios"
DOCS = ROOT / "docs" / "texturas" / "20261123_piloto4"
SHEETS = DOCS / "contact_sheets"
TOOLS = ROOT / "tools" / "texturas" / "20261123_piloto4"

MATERIALES = [
    {"id": "piso_ripio_pedregoso_este_v4", "fuente": "IMG_6902.HEIC",
     "delight": 0.35, "seed": 423, "telefono": True},
    {"id": "piso_ripio_compactado_oeste_v4", "fuente": "IMG_6880.HEIC",
     "delight": 0.35, "seed": 411, "telefono": False},
    {"id": "cuneta_finos_rectificados_s6_v4", "fuente": "IMG_6896.HEIC",
     "delight": 0.45, "seed": 437, "telefono": False, "rectificar": True},
]

# Rectángulo del celular en el recorte cuadrado 3024×3024 de IMG_6902.
# Medido con perfil de luminancia: bordes x≈1308/1783, y≈1550/2480.
TELEFONO_BBOX = (1270, 1520, 1820, 2520)  # x0,y0,x1,y1 con margen


def nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def guardar_png(path: Path, arr: np.ndarray) -> Path:
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(path))
    return path


def imagen_base(mat: dict) -> tuple[np.ndarray, np.ndarray, dict]:
    im, exif = load_heic(ORIGINALES / mat["fuente"])
    if mat.get("rectificar"):
        rgb = rectify_lower_strip(to_arr(im))
        meta = horizon_metrics(rgb)
        if meta["rechazar_por_horizonte"]:
            raise RuntimeError(f"Horizonte rechazado en {mat['fuente']}: {meta}")
        arr = rgb.astype(np.float32) / 255
    else:
        arr = to_arr(crop_square(im, 1.0))
        meta = {}
    return arr, exif, meta


def albedo_v3(mat: dict) -> tuple[np.ndarray, dict]:
    """Receta exacta del piloto v3 (sin correcciones), para evidencia del FAIL."""
    arr, exif, meta = imagen_base(mat)
    lit = delight(arr, mat["delight"])
    tile, corte = mincut_shift_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8), 2048)
    return tile.astype(np.float32) / 255, {"exif": exif, "rectificacion": meta, "corte": corte}


def rellenar_telefono(arr: np.ndarray) -> tuple[np.ndarray, np.ndarray, dict]:
    """Sustituye el celular por suelo de la misma foto (inpainting + detalle donor)."""
    x0, y0, x1, y1 = TELEFONO_BBOX
    h, w = arr.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    cv2.rectangle(mask, (x0, y0), (x1, y1), 255, -1)
    bh, bw = y1 - y0, x1 - x0
    # Parche limpio de la MISMA foto, de igual tamaño que el rectángulo del celular.
    dx0, dy0 = 120, 1500
    donor = arr[dy0:dy0 + bh, dx0:dx0 + bw].copy()
    # Ajuste de color al anillo que rodea la zona enmascarada.
    m = 100
    anillo = np.concatenate([
        arr[y0 - m:y0, x0:x1].reshape(-1, 3),
        arr[y1:y1 + m, x0:x1].reshape(-1, 3),
        arr[y0:y1, x0 - m:x0].reshape(-1, 3),
        arr[y0:y1, x1:x1 + m].reshape(-1, 3),
    ], axis=0)
    donor = np.clip(donor + (np.median(anillo, axis=0) - np.median(donor.reshape(-1, 3), axis=0)),
                    0, 1)
    # Poisson blending: el parche conserva su textura pero hereda exactamente los
    # valores del borde, así que no queda ningún escalón de exposición.
    centro = ((x0 + x1) // 2, (y0 + y1) // 2)
    n_enmascarados = int((mask > 0).sum())
    src_full = arr.copy()
    src_full[y0:y1, x0:x1] = donor
    # seamlessClone MODIFICA la máscara en sitio: se le pasa una copia.
    salida = cv2.seamlessClone((np.clip(src_full, 0, 1) * 255).astype(np.uint8),
                               (np.clip(arr, 0, 1) * 255).astype(np.uint8),
                               mask.copy(), centro, cv2.NORMAL_CLONE).astype(np.float32) / 255
    info = {"bbox_xyxy_recorte": list(TELEFONO_BBOX),
            "metodo": ("parche de suelo limpio de la misma foto, igualado de color al anillo "
                       "circundante y fundido por Poisson (cv2.seamlessClone NORMAL_CLONE)"),
            "donor_xyxy_recorte": [dx0, dy0, dx0 + bw, dy0 + bh],
            "pixeles_enmascarados": n_enmascarados}
    return salida, mask, info


def corregir_exposicion(tile: np.ndarray) -> tuple[np.ndarray, dict]:
    """Quita el gradiento de baja frecuencia que produce parches de distinta exposición.

    Se estima la luz con un desenfoque envolvente de sigma grande, se normaliza
    alrededor de la mediana y se mezcla suavemente para no perder el detalle.
    """
    from pbr_pipeline import _wrap_gaussian
    lum = 0.299 * tile[:, :, 0] + 0.587 * tile[:, :, 1] + 0.114 * tile[:, :, 2]
    base = _wrap_gaussian(lum, 110.0)
    med = float(np.median(base))
    corr = np.clip(med / np.maximum(base, 1e-4), 0.72, 1.35)
    out = np.clip(tile * corr[:, :, None], 0, 1)
    return out, {"sigma_px_2k": 110, "mediana_lum": round(med, 4),
                 "rango_correccion": [0.72, 1.35]}


def variantes_v4(tile: np.ndarray, size: int, seed: int) -> list[dict]:
    """Sólo desplazamientos cíclicos: conservan la periodicidad, sin cortes nuevos."""
    from pbr_pipeline import _wrap_gaussian
    n = tile.shape[0]
    configs = (("var1", 0, 0), ("var2", n // 3, n // 5),
               ("var3", (2 * n) // 3, (2 * n) // 5), ("var4", n // 2, n // 2))
    out = []
    for i, (name, dy, dx) in enumerate(configs):
        v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
        rng = np.random.default_rng(seed + 17 * (i + 1))
        ruido = rng.random((size, size), dtype=np.float32)
        m = _wrap_gaussian(ruido, max(6.0, size * 0.012))
        lo, hi = float(m.min()), float(m.max())
        mask = np.clip((m - lo) / max(1e-6, hi - lo), 0, 1)
        out.append({"nombre": name, "tile": np.ascontiguousarray(v), "mascara": mask})
    return out


def preparar_antes() -> dict:
    salida = {}
    for mat in MATERIALES:
        tile, meta = albedo_v3(mat)
        stem = mat["id"].replace("_v4", "_v3")
        p_alb = guardar_png(ANTES / f"{stem}_albedo_2k.png", tile)
        vars3 = variantes_v3((tile * 255).astype(np.uint8), 2048, mat["seed"])
        var2 = next(v for v in vars3 if v["nombre"] == "var2")
        p_var = guardar_png(ANTES / f"{stem}_var2_2k.png", var2["tile"].astype(np.float32) / 255)
        salida[mat["id"]] = {"albedo": str(p_alb), "var2": str(p_var),
                             "corte": meta["corte"]}
    (nuevo(ANTES / "manifiesto_antes.json")).write_text(
        json.dumps({"descripcion": "Reconstrucción del piloto v3 con el mismo pipeline; "
                                   "no se tocaron los archivos v3 originales.",
                    "generado": datetime.now().isoformat(timespec="seconds"),
                    "materiales": salida}, ensure_ascii=False, indent=2), encoding="utf-8")
    return salida


def guardar_mapa(prefix: Path, label: str, arr: np.ndarray, size: int, fmt: str) -> dict:
    arr = np.stack([arr] * 3, axis=-1) if arr.ndim == 2 else arr
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    rgb = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    png = prefix.parent / f"{prefix.name}_{label}_{size//1024}k.png"
    Image.fromarray(rgb).save(nuevo(png))
    dds = png.with_suffix(".dds")
    info_dds = write_bgra(rgb, nuevo(dds)) if fmt == "bgra" else write_dxt1(rgb, nuevo(dds))
    info = {"png": str(png), "dds": str(dds), "sha256": sha256_file(png),
            "dds_sha256": sha256_file(dds), "dds_info": info_dds}
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size//1024}k.png"
        Image.fromarray(rgb).save(nuevo(alias))
        info["alias_png"] = str(alias)
    return info


def _lapiz(im: Image.Image, texto: str, y: int = 6) -> None:
    ImageDraw.Draw(im).text((8, y), texto, fill=(10, 10, 10), font=_font(15))


def hoja(filas: list[list[tuple[np.ndarray, str]]], titulos: list[str], path: Path,
         panel: int = 300) -> dict:
    h = 32
    sheet = Image.new("RGB", (len(titulos) * panel, len(filas) * (panel + h)), (245, 245, 245))
    for i, fila in enumerate(filas):
        y = i * (panel + h)
        for j, (arr, pie) in enumerate(fila):
            if isinstance(arr, Image.Image):
                arr = np.asarray(arr, dtype=np.float32) / 255
            im = to_img(arr).resize((panel, panel), Image.Resampling.LANCZOS)
            sheet.paste(im, (j * panel, y + h))
            d = ImageDraw.Draw(sheet)
            d.text((j * panel + 8, y + 8), pie if pie else titulos[j],
                   fill=(10, 10, 10), font=_font(13))
    sheet.save(nuevo(path))
    return {"path": str(path), "filas": len(filas), "bytes": path.stat().st_size}


def marcar(img: np.ndarray, costuras: list[dict], lado: int) -> Image.Image:
    """Dibuja sobre la imagen las posiciones de costura detectadas (rojo)."""
    im = to_img(img).resize((lado, lado), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(im)
    for p in costuras:
        x = int(p["pos"] * lado / c.UMBRALES["lado_analisis_px"]) if p["eje"] == "x" else 0
        y = int(p["pos"] * lado / c.UMBRALES["lado_analisis_px"]) if p["eje"] == "y" else 0
        if p["eje"] == "x":
            d.line((x, 0, x, lado), fill=(230, 30, 30), width=3)
        else:
            d.line((0, y, lado, y), fill=(230, 30, 30), width=3)
    return im


def procesar_v4(mat: dict) -> dict:
    arr, exif, meta = imagen_base(mat)
    fuente = to_arr(crop_square(load_heic(ORIGINALES / mat["fuente"])[0], 1.0)) \
        if not mat.get("rectificar") else arr
    telefono = None
    if mat.get("telefono"):
        arr, mask, telefono = rellenar_telefono(arr)
        mask_path = guardar_png(MASCARAS / f"{mat['id']}_telefono_mascara_2k.png",
                                mask.astype(np.float32))
        telefono["mascara"] = str(mask_path)
        src_marked = to_img(fuente).resize((512, 512), Image.Resampling.LANCZOS)
        d = ImageDraw.Draw(src_marked)
        x0, y0, x1, y1 = TELEFONO_BBOX
        s = 512 / fuente.shape[0]
        d.rectangle((x0*s, y0*s, x1*s, y1*s), outline=(230, 30, 30), width=4)
        telefono["fuente_marcada"] = src_marked
        telefono["mascara_img"] = to_img(mask.astype(np.float32)).resize(
            (512, 512), Image.Resampling.LANCZOS)

    lit = delight(arr, mat["delight"])
    tile, rep_seam = seamless.tile_final(lit)
    maps = derive_maps(tile)
    hp = tile - _wrap_gaussian(tile, 6.0)
    pico = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * pico), 0, 1)

    carpeta = SETS / mat["id"]
    prefix = carpeta / mat["id"]
    archivos = {}
    for label, data, fmt in (("albedo", tile, "dxt1"), ("normal", maps["normal"], "dxt1"),
                             ("orm", maps["orm"], "bgra"), ("height", maps["height"], "dxt1")):
        archivos[label] = {"2k": guardar_mapa(prefix, label, data, 2048, fmt),
                           "1k": guardar_mapa(prefix, label, data, 1024, fmt)}
    archivos["detail"] = {"1k": guardar_mapa(prefix, "detail", detail, 1024, "dxt1")}

    vars_out = []
    for v in variantes_v4(tile, 1024, mat["seed"]):
        name = v["nombre"]
        png = carpeta / f"{mat['id']}_{name}_2k.png"
        guardar_png(png, v["tile"])
        mpng = carpeta / f"{mat['id']}_{name}_mascara_1k.png"
        guardar_png(mpng, v["mascara"])
        # Mosaico 3x3 de LA VARIANTE (evidencia gráfica para la compuerta G3).
        pequeno = resize(v["tile"], 384)
        mosaico = np.tile(pequeno, (3, 3, 1))
        mpng2 = DOCS / "mosaicos" / f"{mat['id']}_{name}_mosaico_3x3.png"
        guardar_png(mpng2, mosaico)
        vars_out.append({"nombre": name, "png": str(png), "sha256": sha256_file(png),
                         "mascara": str(mpng), "mosaico_3x3": str(mpng2),
                         "mosaico_imagen": Image.fromarray((mosaico*255).astype(np.uint8))})

    return {
        "id": mat["id"], "fuente": str(ORIGINALES / mat["fuente"]),
        "exif": {"fecha": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
                 "camara": exif.get("Model", "")},
        "procesos": [
            "recorte cuadrado / rectificación por homografía",
            "exclusión del celular con parche de la misma foto + Poisson blending"
            if mat.get("telefono") else "sin objetos extraños detectados en la foto",
            "delighting suave",
            "periodización de bordes + aplanado de baja frecuencia (sin corte duro DP)",
            "detalle de alta frecuencia, altura, normal OpenGL, rugosidad y AO",
            "4 variantes por desplazamiento cíclico + máscara estocástica envolvente",
        ],
        "costuras_corregidas": rep_seam, "telefono": telefono,
        "seam_metrics": seam_metrics(tile), "color": color_stats(tile),
        "archivos": archivos, "variantes": vars_out,
        "fuente_img": Image.fromarray((np.clip(fuente, 0, 1)*255).astype(np.uint8))
                      .resize((300, 300), Image.Resampling.LANCZOS),
        "albedo_img": to_img(tile).resize((300, 300), Image.Resampling.LANCZOS),
        "mapas_img": {k: to_img(maps[k]).resize((300, 300), Image.Resampling.LANCZOS)
                      for k in ("normal", "orm", "height")},
        "detail_img": to_img(detail).resize((300, 300), Image.Resampling.LANCZOS),
    }


def preparar_despues() -> dict:
    SETS.mkdir(parents=True, exist_ok=True)
    MASCARAS.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    materiales = [procesar_v4(m) for m in MATERIALES]

    hojas = []
    hojas.append(hoja([[ (m["albedo_img"], ""),
                         (np.tile(m["albedo_img"], (3,3,1)), "3x3 albedo"),
                         (m["fuente_img"], "fuente")] for m in materiales],
                      ["albedo", "mosaico 3x3", "fuente"],
                      SHEETS / "contact_v4_albedo.png", 300))
    filas = []
    for m in materiales:
        for v in m["variantes"]:
            filas.append([(np.asarray(v["mosaico_imagen"], dtype=np.uint8)/255,
                           f"{m['id']} · {v['nombre']} 3x3")])
    hojas.append(hoja(filas, ["mosaico 3x3 de cada variante"],
                      SHEETS / "contact_v4_variantes.png", 300))
    hojas.append(hoja([[(m["albedo_img"], "albedo"), (m["mapas_img"]["normal"], "normal"),
                        (m["mapas_img"]["orm"], "ORM"), (m["mapas_img"]["height"], "altura"),
                        (m["detail_img"], "detalle")] for m in materiales],
                      ["albedo", "normal", "ORM", "altura", "detalle"],
                      SHEETS / "contact_v4_mapas.png", 260))
    tel = next(m for m in materiales if m["telefono"])
    hojas.append(hoja([[(tel["telefono"]["fuente_marcada"], "foto: rectángulo celular"),
                        (tel["telefono"]["mascara_img"], "máscara de exclusión"),
                        (tel["albedo_img"], "albedo final (sin celular)")]],
                      ["origen", "máscara", "resultado"],
                      SHEETS / "contact_v4_telefono_mascara.png", 420))

    # Antes/después de la cuneta con las costuras marcadas en rojo.
    antes_path = ANTES / "cuneta_finos_rectificados_s6_v3_albedo_2k.png"
    r_antes = c.analizar_costuras(antes_path)
    dep = next(m for m in materiales if m["id"].startswith("cuneta"))
    r_despues = c.analizar_costuras(Path(dep["archivos"]["albedo"]["2k"]["png"]))
    before_img = np.asarray(c.cargar(antes_path, lado=300))
    after_img = np.asarray(c.cargar(Path(dep["archivos"]["albedo"]["2k"]["png"]), lado=300))
    marked_before = marcar(before_img, r_antes["costuras"], 300)
    marked_after = marcar(after_img, r_antes["costuras"], 300)  # mismas posiciones
    hojas.append(hoja([[(marked_before, "ANTES v3: costuras rojas"),
                        (np.tile(np.asarray(marked_before, dtype=np.float32)/255, (3,3,1)), "3x3 ANTES"),
                        (marked_after, "DESPUÉS v4: mismas posiciones"),
                        (np.tile(np.asarray(marked_after, dtype=np.float32)/255, (3,3,1)), "3x3 DESPUÉS")]],
                      ["antes", "antes 3x3", "después", "después 3x3"],
                      SHEETS / "contact_v4_cuneta_antes_despues.png", 320))

    indice_hojas = {
        "filas": [{"material": m["id"],
                   "variantes": [v["nombre"] for v in m["variantes"]],
                   "mosaico_3x3": True,
                   "hoja": str(SHEETS / "contact_v4_variantes.png")}
                  for m in materiales],
        "otras_hojas": [h["path"] for h in hojas],
        "cuneta_antes_despues": {
            "antes": str(antes_path), "despues": dep["archivos"]["albedo"]["2k"]["png"],
            "resultado_antes": r_antes["resultado"], "resultado_despues": r_despues["resultado"],
            "costuras_antes": r_antes["costuras"], "costuras_despues": r_despues["costuras"]},
    }
    nuevo(DOCS / "INDICE_HOJAS_CONTACTO.json").write_text(
        json.dumps(indice_hojas, ensure_ascii=False, indent=2), encoding="utf-8")

    limpios = []
    for m in materiales:
        tel_limpio = ({k: v for k, v in m["telefono"].items()
                       if k not in ("fuente_marcada", "mascara_img")}
                      if m["telefono"] else None)
        limpios.append({
            "id": m["id"], "titulo": m["id"].replace("_", " "),
            "fuente": m["fuente"], "licencia": "propia — Lucas Barria",
            "archivos": {"albedo": {"2k": {"png": m["archivos"]["albedo"]["2k"]["png"]}}},
            "variantes": [{"nombre": v["nombre"], "png": v["png"]} for v in m["variantes"]],
            "archivos_completos": m["archivos"], "costuras_corregidas": m["costuras_corregidas"],
            "telefono": tel_limpio,
        })
    manifest = {"lote": "piloto_v4", "generado": datetime.now().isoformat(timespec="seconds"),
                "antecedentes": ["docs/AUDITORIA_20261123_0125.md §2",
                                 "docs/texturas/20261123_piloto4/REPORTE_PILOTO_V4.md"],
                "materiales": limpios, "hojas_contacto": hojas,
                "indice_hojas": str(DOCS / "INDICE_HOJAS_CONTACTO.json"),
                "detector_repeticion": {"script": str(TOOLS.parent / "detector_repeticion.py"),
                                        "version": "1.0 (sin modificar)"},
                "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado por Claude"}
    nuevo(DOCS / "MANIFIESTO_PILOTO_V4.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"manifest": str(DOCS / "MANIFIESTO_PILOTO_V4.json"),
            "materiales": [m["id"] for m in materiales],
            "hojas": [h["path"] for h in hojas],
            "costuras": {m["id"]: m["costuras_corregidas"]["reparacion_iteraciones"]
                         for m in materiales}}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--antes", action="store_true")
    ap.add_argument("--despues", action="store_true")
    args = ap.parse_args()
    if args.antes:
        print(json.dumps(preparar_antes(), ensure_ascii=False, indent=2))
    if args.despues:
        print(json.dumps(preparar_despues(), ensure_ascii=False, indent=2))
    if not (args.antes or args.despues):
        ap.error("indicar --antes o --despues")


if __name__ == "__main__":
    main()
