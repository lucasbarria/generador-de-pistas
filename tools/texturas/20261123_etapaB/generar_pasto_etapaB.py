"""Etapa B — textura tileable de pasto/estepa seca fueguina (suelo con coirón).

Derivada de las fotos HEIC propias de Lucas (selección programática de recorte
con más cobertura de vegetación seca, sin cielo). Método del piloto v3/v4b:
delight suave + desplazamiento con corte duro DP de mínima energía (sin plumado),
mapas derivados (altura, normal OpenGL, rugosidad, AO, ORM), detalle de alta
frecuencia, 4 variantes con máscaras estocásticas. PNG + DDS con mipmaps según
la convención del repo (DXT1 albedo/normal/altura/detalle, BGRA para ORM).

Uso previsto: material de suelo de estepa seca bajo/alrededor del GrassFX y
fallback de vegetación estática. El atlas de tarjetas para GrassFX se genera
aparte (generar_atlas_coiron_etapaB.py).

Solo escribe en assets_fuente/texturas_fotos/20261123_etapaB/,
docs/texturas/contact_sheets/20261123_etapaB/ y tools/texturas/20261123_etapaB/.
Ningún archivo existente se sobrescribe.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import (load_heic, delight, derive_maps, resize, seam_metrics,
                          lowfreq_std, color_stats, contact_sheet, maps_sheet,
                          sha256_file, to_img, estimate_scale_m, _wrap_gaussian)
from tile_shift_v3 import mincut_shift_tile, variantes
from dds_writer import write_dxt1, write_bgra

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
HEIC_DIR = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "pasto_estepa_seca_etapaB"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB"
AQUI = Path(__file__).resolve().parent
ID = "pasto_estepa_seca_etapaB"

# Candidatas con vegetación de estepa según INVENTARIO_FOTOS.md.
CANDIDATAS = ["IMG_6891.HEIC", "IMG_6894.HEIC", "IMG_6887.HEIC", "IMG_6872.HEIC"]


def nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe archivo existente: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def score_region(px: np.ndarray) -> dict:
    """Cobertura de vegetación seca vs cielo/ripio claro, familias del palette v3."""
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    sat = px.max(axis=1) - px.min(axis=1)
    lum = px.mean(axis=1)
    base = (g >= r * 0.92) & (b >= r * 0.70) & (b >= g * 0.78) & \
           (lum > 0.16) & (lum < 0.47) & (sat < 0.24)
    pajizo = (r > g) & (g > b) & (sat > 0.06) & (sat < 0.38) & \
             (lum > 0.22) & (lum < 0.66)
    cielo = (b > r * 1.05) & (b > g * 1.02) & (lum > 0.55) & (sat < 0.30)
    ripio = (sat < 0.08) & (lum > 0.60)
    return {
        "base_pct": float(base.mean()), "pajizo_pct": float(pajizo.mean()),
        "cielo_pct": float(cielo.mean()), "ripio_pct": float(ripio.mean()),
        "score": float(0.6 * base.mean() + 0.4 * pajizo.mean()
                       - 2.0 * cielo.mean() - 1.0 * ripio.mean()),
    }


def elegir_recorte(rgb: np.ndarray) -> tuple[dict, np.ndarray]:
    """Ventana cuadrada con más vegetación seca en el 60 % inferior de la foto."""
    h, w = rgb.shape[:2]
    small = cv2.resize(rgb, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]
    side = int(sw * 0.62)
    best = None
    for y in range(int(sh * 0.38), sh - side + 1, max(1, side // 12)):
        for x in range(0, sw - side + 1, max(1, side // 8)):
            win = small[y:y + side, x:x + side]
            px = win.reshape(-1, 3).astype(np.float32) / 255
            sc = score_region(px[::3])
            gray = cv2.cvtColor(win, cv2.COLOR_RGB2GRAY)
            sc["nitidez"] = float(cv2.Laplacian(gray, cv2.CV_64F).var())
            sc["total"] = sc["score"] + min(sc["nitidez"] / 20000.0, 0.15)
            sc["xy"] = (x * 4, y * 4, side * 4)
            if best is None or sc["total"] > best["total"]:
                best = sc
    x, y, s = best["xy"]
    s = min(s, w - x, h - y)
    crop = rgb[y:y + s, x:x + s]
    return best, crop


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--foto", default=None,
                    help="fuerza una candidata (p. ej. IMG_6887.HEIC)")
    ap.add_argument("--crop", nargs=3, type=int, default=None,
                    metavar=("X", "Y", "LADO"),
                    help="fuerza el recorte; optimizado por qa_repeticion/seam")
    args = ap.parse_args()
    if OUT.exists() and any(OUT.iterdir()):
        raise FileExistsError(f"Salida existente: {OUT}")
    OUT.mkdir(parents=True, exist_ok=True)

    # 1) Selección de foto y recorte (programática; revisión visual pendiente).
    opciones = []
    for nombre in CANDIDATAS:
        p = HEIC_DIR / nombre
        if not p.exists():
            continue
        im, exif = load_heic(p)
        rgb = np.asarray(im)
        info, crop = elegir_recorte(rgb)
        opciones.append({"archivo": nombre, "exif": exif, "sha256_fuente": sha256_file(p),
                         "recorte": info, "crop_shape": list(crop.shape)})
    opciones.sort(key=lambda o: o["recorte"]["total"], reverse=True)
    elegida = opciones[0]
    if args.foto:
        elegida = next(o for o in opciones if o["archivo"] == args.foto)
    im, exif = load_heic(HEIC_DIR / elegida["archivo"])
    rgb = np.asarray(im)
    x, y, s = elegida["recorte"]["xy"]
    if args.crop:
        x, y, s = args.crop
    s = min(s, rgb.shape[1] - x, rgb.shape[0] - y)
    crop = rgb[y:y + s, x:x + s]
    (AQUI / "seleccion_pasto_final.json").write_text(
        json.dumps({"elegida": elegida["archivo"],
                    "criterio": "barrido de recortes de IMG_6887 (optimizar_recorte_pasto.py): "
                                "y=1764 pasa detector_repeticion y tiene costura 0.82x X / 0.81x Y; "
                                "IMG_6872 tenía mejor costura pero fallaba el test de parches desplazados",
                    "recorte_forzado_px": [x, y, s],
                    "opciones": opciones},
                   ensure_ascii=False, indent=2), encoding="utf-8")

    # 2) Tile 2K: delight + corte DP duro (método v3, sin plumado).
    crop2k = resize(crop.astype(np.float32) / 255, 2048)
    delit = delight(crop2k, strength=0.65)
    tile, corte = mincut_shift_tile((delit * 255).astype(np.uint8), 2048)
    tile = tile.astype(np.float32) / 255

    # 3) Mapas derivados + detalle de alta frecuencia.
    mapas = derive_maps(tile, normal_strength=5.0)
    gray = 0.299 * tile[:, :, 0] + 0.587 * tile[:, :, 1] + 0.114 * tile[:, :, 2]
    base_lp = _wrap_gaussian(gray, 2048 * 0.012)
    detail = np.clip(gray - base_lp + 0.5, 0, 1)
    detail1 = resize(detail, 1024)

    # 4) Variantes + máscaras.
    vars4 = variantes(tile, 1024, seed=20261123)

    # 5) Escritura PNG + DDS (convención repo: DXT1 color/normal/altura/detalle, BGRA ORM).
    archivos = {}

    def guardar(nombre: str, arr2: np.ndarray, fmt: str, es_rgb: bool = True):
        png = OUT / f"{ID}_{nombre}.png"
        if arr2.ndim == 2:  # monocromo (altura/detalle) -> RGB gris
            arr2 = np.dstack([arr2, arr2, arr2])
        u8 = (np.clip(arr2, 0, 1) * 255 + 0.5).astype(np.uint8)
        Image.fromarray(u8).save(nuevo(png))
        dds = OUT / f"{ID}_{nombre}.dds"
        if fmt == "bgra":
            rgba = np.dstack([u8, np.full(u8.shape[:2], 255, np.uint8)])
            info = write_bgra(rgba, nuevo(dds))
        else:
            info = write_dxt1(u8, nuevo(dds))
        archivos[nombre] = {
            "png": str(png), "sha256_png": sha256_file(png),
            "dds": str(dds), "sha256_dds": sha256_file(dds),
            "formato_dds": fmt, "dds_info": info,
            "resolucion": list(arr2.shape[:2]),
        }

    guardar("albedo_2k", tile, "dxt1")
    guardar("albedo_1k", resize(tile, 1024), "dxt1")
    guardar("normal_2k", mapas["normal"], "dxt1")
    guardar("normal_1k", resize(mapas["normal"], 1024), "dxt1")
    guardar("height_2k", mapas["height"], "dxt1")
    guardar("height_1k", resize(mapas["height"], 1024), "dxt1")
    guardar("orm_2k", mapas["orm"], "bgra")
    guardar("orm_1k", resize(mapas["orm"], 1024), "bgra")
    guardar("detail_1k", detail1, "dxt1")
    for v in vars4:
        guardar(f"{v['nombre']}_2k", v["tile"], "dxt1")
        m = v["mascara"]
        guardar(f"{v['nombre']}_mascara_1k", np.dstack([m, m, m]), "dxt1")

    # 6) QA.
    qa = {
        "costura": seam_metrics(tile),
        "lowfreq_std": lowfreq_std(tile),
        "color": color_stats(tile),
        "nitidez_retenida_pct": round(float(
            cv2.Laplacian(cv2.cvtColor((tile * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY), cv2.CV_64F).var()
            / max(1e-6, cv2.Laplacian(cv2.cvtColor((crop2k * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY), cv2.CV_64F).var())
        ) * 100, 1),
    }

    # 7) Hojas de contacto: albedo|mosaico 3x3|recorte fuente · mapas · tile 2x2.
    src_img = Image.fromarray((crop2k * 255).astype(np.uint8))
    contact_sheet(
        [{"title": f"{ID} — estepa seca (foto {elegida['archivo']})",
          "albedo": tile, "source": src_img,
          "source_label": f"recorte fuente {elegida['archivo']}"}],
        nuevo(SHEETS / "contact_etapaB_pasto_albedo.png"))
    maps_sheet(
        [{"title": ID, "albedo": tile, "normal": mapas["normal"],
          "orm": mapas["orm"], "height": mapas["height"]}],
        nuevo(SHEETS / "contact_etapaB_pasto_mapas.png"))
    t2 = np.tile(tile, (2, 2, 1))
    Image.fromarray((t2 * 255).astype(np.uint8)).save(nuevo(SHEETS / "contact_etapaB_pasto_tile_2x2.png"))

    # 8) Fragmento de manifiesto (lo consume generar_informe_etapaB.py).
    escala = estimate_scale_m(exif, crop_fraction=1.0, camera_height_m=1.5)
    frag = {
        "id": ID,
        "titulo": "Pasto/estepa seca fueguina — suelo tileable para GrassFX y fallback estático",
        "origen": "foto",
        "foto_fuente": {
            "archivo": elegida["archivo"],
            "ruta": str(HEIC_DIR / elegida["archivo"]),
            "sha256": elegida["sha256_fuente"],
            "exif": exif,
            "recorte_px": {"x": x, "y": y, "lado": s},
            "seleccion": "programática: barrido de recortes con score de vegetación seca + costura + detector de repetición (ver optimizar_recorte_pasto.py y seleccion_pasto_final.json); revisión visual pendiente",
        },
        "candidatas_evaluadas": [o["archivo"] for o in opciones],
        "procesos": [
            "HEIC -> RGB (pillow-heif, original intacto)",
            "recorte cuadrado de máxima vegetación seca en el 60% inferior",
            "delight suave (fuerza 0.65, desenfoque envolvente)",
            "desplazamiento + corte duro DP de mínima energía (método v3, sin plumado)",
            "altura/normal OpenGL/rugosidad/AO/ORM derivados (pbr_pipeline.derive_maps)",
            "detalle de alta frecuencia 1K (albedo - paso bajo)",
            "4 variantes por fase/rotación + máscaras estocásticas envolventes",
            "PNG + DDS con mipmaps: DXT1 albedo/normal/altura/detalle, BGRA sin comprimir ORM",
        ],
        "corte": corte,
        "escala": {
            **escala,
            "propuesta_m_por_tile_2k": 2.0,
            "nota": "toma oblicua, sin regla ni carta en cuadro: la escala métrica es estimada; 2 m por tile 2K propuesto, a verificar en AC",
        },
        "canales_orm": "R=AO, G=rugosidad, B=altura relativa (semántica declarada por el pipeline, no validada en motor)",
        "qa": qa,
        "archivos": archivos,
        "hojas_contacto": [
            str(SHEETS / "contact_etapaB_pasto_albedo.png"),
            str(SHEETS / "contact_etapaB_pasto_mapas.png"),
            str(SHEETS / "contact_etapaB_pasto_tile_2x2.png"),
        ],
        "uso_previsto": "Suelo de estepa seca bajo/alrededor del GrassFX (material de terreno) y fallback sin CSP. No es el atlas de tarjetas de GrassFX.",
        "licencia": "propia — Lucas Barria (foto propia de Río Grande, 14/11/2026; procesado por script del proyecto)",
        "estado": "LISTO PARA REVISIÓN — no aprobado; juicio visual final en AC",
    }
    frag["diagnostico_costura_candidatas"] = json.loads(
        (AQUI / "diagnostico_costura_pasto.json").read_text(encoding="utf-8"))
    (AQUI / "frag_pasto_final.json").write_text(json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"id": ID, "foto": elegida["archivo"], "qa": qa,
                      "archivos": len(archivos), "estado": frag["estado"]},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()