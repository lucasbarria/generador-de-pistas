"""Screening de candidatos fuente · texturas del ENTORNO del camino (2026-11-24).

Materiales: cuneta_fondo, cuneta_pared, cordon_ripio, pasto_ralo (ids *_v5).
Fuentes: fotos de bordes de Lucas (HEIC originales del Parque Nacional, mismas
tomas que los JPG de fotos_bordes_lucas_20261123). NO usa las fotos con celular
de escala (IMG_6970/6971/6972/6974/7006/7007) como candidatos.

Por cada candidato (foto + caja de recorte relativa) mide, sobre el recorte:
  - color (RGB medio, hue/sat/v, lum p50) y detalle (varianza de Laplaciano,
    misma métrica que tools/pisos/catalogo_s1_s6.py)
  - artefactos: fracción de cielo, rojo y azul (heurística de la Tarea F),
    rectángulos oscuros (celular/objetos) con el detector del piloto4
  - G0 predictor: detector_repeticion sobre el recorte crudo (side=256) — si el
    recorte crudo ya falla por MAE de parches, el tile final casi seguro falla.

Escribe SOLO (nada se sobrescribe; si existe, aborta):
  docs/texturas/20261124_entorno_bordes/CANDIDATOS_ENTORNO_BORDES.json
  docs/texturas/contact_sheets/20261124_entorno_bordes/candidatos_<material>.png
Temporales fuera del repo (TEMP/opencode/entorno_bordes_tmp).

Este script NO genera texturas ni toca umbrales: sólo ordena candidatos.
"""
from __future__ import annotations

import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
HEIC = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
JPG = ROOT / "assets_fuente" / "fotos_bordes_lucas_20261123"
DOCS = ROOT / "docs" / "texturas" / "20261124_entorno_bordes"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261124_entorno_bordes"
TMP = Path("C:/Users/Lucas/AppData/Local/Temp/opencode/entorno_bordes_tmp")

sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
from pbr_pipeline import _wrap_gaussian, load_heic  # noqa: E402

# (foto, caja l,t,r,b relativa, delight) por material. Cajas base de la Tarea F
# (elegidas con visión sobre los JPG de bordes) + variantes para ampliar el pool.
CANDIDATOS: dict[str, list[tuple[str, tuple[float, float, float, float], float]]] = {
    "tf_cuneta_fondo_v5": [
        ("IMG_7011", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_7042", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_7014", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_6982", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_7039", (0.05, 0.25, 0.95, 0.85), 0.35),
        ("IMG_7036", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_7043", (0.05, 0.35, 0.95, 0.95), 0.35),
        ("IMG_7011", (0.05, 0.45, 0.95, 0.98), 0.40),
    ],
    "tf_cuneta_pared_v5": [
        ("IMG_7014", (0.05, 0.15, 0.95, 0.75), 0.45),
        ("IMG_6982", (0.05, 0.10, 0.95, 0.70), 0.45),
        ("IMG_7011", (0.05, 0.10, 0.95, 0.70), 0.45),
        ("IMG_7039", (0.05, 0.10, 0.95, 0.70), 0.40),
        ("IMG_7042", (0.05, 0.15, 0.95, 0.75), 0.45),
        ("IMG_7017", (0.05, 0.15, 0.95, 0.75), 0.45),
        ("IMG_7018", (0.05, 0.15, 0.95, 0.75), 0.45),
    ],
    "tf_cordon_ripio_v5": [
        ("IMG_7011", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_7014", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_7018", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_6975", (0.05, 0.45, 0.95, 0.90), 0.35),
        ("IMG_6968", (0.05, 0.45, 0.95, 0.90), 0.35),
        ("IMG_7036", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_7042", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_7017", (0.05, 0.55, 0.95, 0.98), 0.35),
        ("IMG_7032", (0.05, 0.50, 0.95, 0.95), 0.40),
    ],
    "tf_pasto_ralo_v5": [
        ("IMG_6983", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_6992", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_6968", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_6975", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_6994", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_7032", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_7014", (0.05, 0.20, 0.95, 0.80), 0.35),
        ("IMG_7011", (0.05, 0.20, 0.95, 0.80), 0.35),
    ],
}


def _nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _font(size: int):
    for p in ("C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


_cache: dict[str, Image.Image] = {}


def _foto(nombre: str) -> Image.Image:
    if nombre in _cache:
        return _cache[nombre]
    hp = HEIC / f"{nombre}.HEIC"
    if hp.exists():
        im, _ = load_heic(hp)
    else:
        im = Image.open(JPG / f"{nombre}.jpg").convert("RGB")
    _cache[nombre] = im
    return im


def crop_rel(im: Image.Image, box) -> Image.Image:
    w, h = im.size
    l, t, r, b = box
    px = (max(0, int(l * w)), max(0, int(t * h)), min(w, int(r * w)), min(h, int(b * h)))
    return im.crop(px)


def lum(a: np.ndarray) -> np.ndarray:
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def stats_crop(arr: np.ndarray) -> dict:
    a = arr.astype(np.float32)
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    v = mx
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    gray = (lum(a) * 255).astype(np.uint8)
    lap = (gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:] - 4 * gray[1:-1, 1:-1])
    detalle = float(lap.var()) / 1000.0
    return {
        "mean_rgb": [round(float(a[..., i].mean()), 3) for i in range(3)],
        "lum_p50": round(float(np.percentile(lum(a), 50)), 3),
        "sat_med": round(float(np.median(sat)), 3),
        "v_med": round(float(np.median(v)), 3),
        "detalle": round(detalle, 2),
        "lowfreq_std": round(float(_wrap_gaussian(lum(a), max(20.0, a.shape[1] * 0.06)).std()), 3),
    }


def artefactos(arr: np.ndarray) -> dict:
    a = arr.astype(np.float32)
    sky = (a[..., 2] > a[..., 0] * 1.08) & (a[..., 2] > 0.45) & (a[..., 2] > 0.45)
    red = (a[..., 0] > 0.30) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.35)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    return {
        "sky_frac": round(float(sky.mean()), 5),
        "red_frac": round(float(red.mean()), 5),
        "blue_frac": round(float(blue.mean()), 5),
    }


def analizar(material: str, idx: int, foto: str, box, delight: float) -> tuple[dict, Image.Image]:
    im = _foto(foto)
    crop = crop_rel(im, box)
    crop512 = crop.convert("RGB").resize((512, 512), Image.Resampling.BOX)
    arr512 = np.asarray(crop512, dtype=np.float32) / 255.0
    st = stats_crop(arr512)
    art = artefactos(arr512)

    # rectángulos oscuros sobre el recorte (a 1024 para el detector del piloto4)
    p1024 = TMP / f"{material}_cand{idx:02d}_1024.png"
    crop.convert("RGB").resize((1024, 1024), Image.Resampling.BOX).save(p1024)
    oscuros = c.detectar_rectangulo_oscuro(p1024)
    p1024.unlink()

    # G0 predictor sobre el recorte crudo (side=256, como en la compuerta real)
    p256 = TMP / f"{material}_cand{idx:02d}_256.png"
    crop.convert("RGB").resize((256, 256), Image.Resampling.LANCZOS).save(p256)
    g0 = rep.analizar_imagen(p256, side=256, periodo_tile=None, seed=1100 + idx)
    p256.unlink()

    r = {
        "foto": foto,
        "fuente": str(HEIC / f"{foto}.HEIC") if (HEIC / f"{foto}.HEIC").exists()
                  else str(JPG / f"{foto}.jpg"),
        "caja": list(box),
        "delight": delight,
        "stats": st,
        "artefactos": art,
        "rectangulos_oscuros": {
            "resultado": oscuros["resultado"],
            "candidatos": oscuros["candidatos"],
        },
        "g0_crudo": {
            "pasa": g0["pasa"],
            "razones": g0["razones"],
            "mae_parches": g0["parches_desplazados"]["mae"],
            "pico_autocorr": g0["autocorrelacion_2d"]["pico"],
            "grilla_media": g0["autocorrelacion_2d"]["grilla_media"],
        },
    }
    return r, crop512


def puntuar(r: dict) -> tuple[int, float]:
    """Orden de prueba: primero los que no tienen rechazos duros y mejor G0.

    Duro: rectángulo oscuro (celular/objeto), cielo, rojo/azul de la heurística F.
    Score: margen de MAE del G0 crudo (más alto = más diversidad) + detalle.
    """
    g0, st, art = r["g0_crudo"], r["stats"], r["artefactos"]
    duros = []
    if r["rectangulos_oscuros"]["resultado"] != "PASS":
        duros.append("rectangulo_oscuro")
    if art["sky_frac"] > 0.02:
        duros.append("cielo")
    if art["red_frac"] > 0.001:
        duros.append("rojo")
    if art["blue_frac"] > 0.03:
        duros.append("azul")
    if g0["mae_parches"] is not None and g0["mae_parches"] < 0.09:
        duros.append("mae_crudo_muy_bajo")
    margen = (g0["mae_parches"] or 0.0) - 0.115
    score = margen + 0.004 * min(st["detalle"], 25.0) + 0.5 * g0["pico_autocorr"] * -0.0
    return (0 if duros else 1, score), duros


def hoja(material: str, filas: list[tuple[dict, Image.Image]], out: Path) -> None:
    panel, alto_txt = 300, 54
    sheet = Image.new("RGB", (panel, len(filas) * (panel + alto_txt)), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    f, fs = _font(14), _font(11)
    for i, (r, im) in enumerate(filas):
        y = i * (panel + alto_txt)
        sheet.paste(im.resize((panel, panel), Image.Resampling.LANCZOS), (0, y + alto_txt))
        g0, st, art = r["g0_crudo"], r["stats"], r["artefactos"]
        txt = (f"{i}: {r['foto']} {r['caja']} delight={r['delight']} · "
               f"G0crudo mae={g0['mae_parches']} pico={g0['pico_autocorr']} "
               f"{'PASS' if g0['pasa'] else 'FAIL'}")
        txt2 = (f"hue≈{st['mean_rgb']} sat={st['sat_med']} v={st['v_med']} "
                f"detalle={st['detalle']} · sky={art['sky_frac']} red={art['red_frac']} "
                f"blue={art['blue_frac']} · oscuros={r['rectangulos_oscuros']['resultado']}")
        d.text((6, y + 4), txt, fill=(10, 10, 10), font=f)
        d.text((6, y + 26), txt2, fill=(70, 70, 70), font=fs)
    sheet.save(_nuevo(out))


def main() -> int:
    if TMP.exists():
        shutil.rmtree(TMP)  # sólo temporales propios de esta herramienta
    TMP.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    doc = {
        "tarea": "Entorno bordes 2026-11-24 · screening de candidatos fuente",
        "generado": datetime.now().isoformat(timespec="seconds"),
        "fuente_fotos": {
            "heic": str(HEIC),
            "jpg_equiv": str(JPG),
            "nota": ("Se usan los HEIC originales (3024x4032); los JPG de bordes son la "
                     "misma toma a 1512x2016. Excluidas las fotos con celular de escala: "
                     "IMG_6970/6971/6972/6974/7006/7007."),
        },
        "metodo": ("Recorte -> stats (catalogo_s1_s6) + artefactos (heurística Tarea F) + "
                   "rectángulos oscuros (compuertas piloto4) + detector_repeticion sobre el "
                   "recorte crudo como predictor de G0. NO genera tiles."),
        "umbrales_g0": rep.UMBRALES,
        "materiales": {},
    }
    for material, cands in CANDIDATOS.items():
        filas, resultados = [], []
        for idx, (foto, box, delight) in enumerate(cands):
            r, im = analizar(material, idx, foto, box, delight)
            (duro, score), razones_duras = puntuar(r)
            r["orden"] = {"duros": razones_duras, "score": round(score, 4)}
            resultados.append(r)
            filas.append((r, im))
            print(f"  {material} cand{idx} {foto} box={box} mae={r['g0_crudo']['mae_parches']} "
                  f"pico={r['g0_crudo']['pico_autocorr']} g0={r['g0_crudo']['pasa']} "
                  f"oscuros={r['rectangulos_oscuros']['resultado']} duros={razones_duras}")
        ranking = sorted(range(len(resultados)),
                         key=lambda i: (resultados[i]["orden"]["duros"] and 1 or 0,
                                        -resultados[i]["orden"]["score"]))
        doc["materiales"][material] = {
            "candidates": resultados,
            "ranking": [{"pos": k + 1, "cand": i, "foto": resultados[i]["foto"],
                         "caja": resultados[i]["caja"], "score": resultados[i]["orden"]["score"],
                         "duros": resultados[i]["orden"]["duros"]} for k, i in enumerate(ranking)],
        }
        hoja(material, filas, SHEETS / f"candidatos_{material}.png")
        print(f"{material}: ranking={[resultados[i]['foto'] for i in ranking[:4]]}")
    _nuevo(DOCS / "CANDIDATOS_ENTORNO_BORDES.json").write_text(
        json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.rmtree(TMP, ignore_errors=True)
    print("OK", DOCS / "CANDIDATOS_ENTORNO_BORDES.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
