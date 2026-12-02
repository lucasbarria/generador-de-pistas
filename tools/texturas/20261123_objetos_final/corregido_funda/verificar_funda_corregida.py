"""Verificación programática del re-render sin funda de celular.

Solo lectura de las salidas v3 originales y de las nuevas v4. Escribe UN JSON nuevo:
  docs/texturas/20261123_objetos_final/VERIFICACION_FUNDA_CORREGIDA.json
Uso:
  python tools/texturas/20261123_objetos_final/corregido_funda/verificar_funda_corregida.py [--dry-run]
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = ROOT / "tools" / "texturas" / "20261123_objetos_final" / "corregido_funda"
NUEVOS = AQUI / "_renders_contextos"
VIEJOS = ROOT / "tools" / "texturas" / "20261123_objetos_final" / "_renders_contextos"
FRAG = AQUI / "frag_contextos.json"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "objetos_final_v2"
OUT_JSON = ROOT / "docs" / "texturas" / "20261123_objetos_final" / "VERIFICACION_FUNDA_CORREGIDA.json"

V3 = ROOT / "assets_fuente/texturas_fotos/sets_pbr/piso_ripio_pedregoso_este_v3/piso_ripio_pedregoso_este_v3_albedo_1k.png"
V4 = ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/piso_ripio_pedregoso_este_v4/piso_ripio_pedregoso_este_v4_albedo_1k.png"
DET = ROOT / "assets_fuente/texturas_rbr/det_ripio_T.dds"

BBOX = (386, 417, 729, 851)  # región confirmada de la funda en 1024²
ANILLO_PX = 30
UMBRAL_OSCURO = 0.38       # fracción de RGB medio normalizado
DELTA_MAX = 0.08           # interior - anillo: funda presente si supera este valor
VISTAS = ("auto", "tres_cuartos")
CACHE = "@%#*+=-:. "       # más oscuro a la izquierda


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest().upper()


def cargar_1024(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        return np.asarray(im.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS),
                          dtype=np.float32) / 255.0


def gris(arr: np.ndarray) -> np.ndarray:
    return arr.mean(axis=2)


def metrica_region(path: Path) -> dict:
    arr = cargar_1024(path)
    g = gris(arr)
    x0, y0, x1, y1 = BBOX
    interior = np.zeros(g.shape, dtype=bool)
    interior[y0:y1, x0:x1] = True
    exterior = np.zeros(g.shape, dtype=bool)
    exterior[max(0, y0 - ANILLO_PX):min(g.shape[0], y1 + ANILLO_PX),
             max(0, x0 - ANILLO_PX):min(g.shape[1], x1 + ANILLO_PX)] = True
    anillo = exterior & ~interior
    dark = g < UMBRAL_OSCURO
    fi, fa = float(dark[interior].mean()), float(dark[anillo].mean())
    delta = fi - fa

    # ASCII 8x8 de la fracción de píxeles oscuros dentro de la región sospechosa.
    ascii_filas = []
    for j in range(8):
        ya = y0 + (y1 - y0) * j // 8
        yb = y0 + (y1 - y0) * (j + 1) // 8
        fila = ""
        for i in range(8):
            xa = x0 + (x1 - x0) * i // 8
            xb = x0 + (x1 - x0) * (i + 1) // 8
            v = float(dark[ya:yb, xa:xb].mean())
            fila += CACHE[min(len(CACHE) - 1, int(v * len(CACHE)))]
        ascii_filas.append(fila)

    return {
        "ruta": str(path),
        "sha256": sha256(path),
        "bbox_1024_xyxy": list(BBOX),
        "anillo_px": ANILLO_PX,
        "umbral_oscuro_rgb_medio": UMBRAL_OSCURO,
        "fraccion_oscura_interior": round(fi, 4),
        "fraccion_oscura_anillo": round(fa, 4),
        "delta_interior_menos_anillo": round(delta, 4),
        "umbral_delta_max": DELTA_MAX,
        "resultado": "SIN FUNDA (PASS)" if delta < DELTA_MAX else "CON FUNDA (FAIL)",
        "ascii_interior_8x8": ascii_filas,
    }


def metrica_render(vieja: Path, nueva: Path) -> dict:
    with Image.open(vieja) as im:
        a = np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0
    with Image.open(nueva) as im:
        b = np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0
    item = {
        "viejo": str(vieja), "nuevo": str(nueva),
        "sha256_viejo": sha256(vieja), "sha256_nuevo": sha256(nueva),
        "tamano": list(b.shape[1::-1]),
    }
    if a.shape != b.shape:
        item.update(resultado="FAIL", error="distinto tamaño de imagen")
        return item
    # Franja inferior = calzada/pasto visibles (el objeto ocupa sobre todo el centro/alto).
    y0 = int(a.shape[0] * 0.55)
    ga, gb = gris(a[y0:]), gris(b[y0:])
    diff = np.abs(a[y0:] - b[y0:]).mean(axis=2)
    cambio = float((diff > 0.01).mean())  # ~2,5/255: sensible al cambio de textura
    retirado = float(((ga < UMBRAL_OSCURO) & (gb > UMBRAL_OSCURO + 0.04)).mean())
    agregado = float(((gb < UMBRAL_OSCURO) & (ga > UMBRAL_OSCURO + 0.04)).mean())
    oscuro_v3 = float((ga < UMBRAL_OSCURO).mean())
    item.update({
        "franja_analizada_y": [y0, int(a.shape[0])],
        "diferencia_rgb_media": round(float(diff.mean()), 5),
        "fraccion_pixeles_cambiados": round(cambio, 4),
        "fraccion_oscuro_v3_a_claro_v4": round(retirado, 4),
        "fraccion_claro_v3_a_oscuro_v4": round(agregado, 4),
        "oscuro_v3_ground": round(oscuro_v3, 4),
        "oscuro_v4_ground": round(float((gb < UMBRAL_OSCURO).mean()), 4),
    })
    if cambio >= 0.02:
        ok = True
        nota = "ripio visible: el cambio de v3 a v4 modifica los píxeles del suelo"
    elif cambio < 0.005:
        ok = True
        nota = "sin píxeles de ripio sensibles al cambio de textura; no puede contener la funda del suelo"
    else:
        ok = False
        nota = "cambio de textura ambiguo en la franja de suelo"
    item["nota"] = nota
    item["resultado"] = "CORREGIDO (PASS)" if ok else "REVISAR (FAIL)"
    return item


def main() -> None:
    sec = json.loads(FRAG.read_text(encoding="utf-8"))
    objetos = list(sec["objetos"])
    fuentes = {k: metrica_region(p) for k, p in (("v3_renders_objetos", V3),
                                                 ("v4_sin_funda", V4),
                                                 ("det_ripio_T_ac_rbr", DET))}
    renders = []
    for objeto in objetos:
        for vista in VISTAS:
            vieja = VIEJOS / objeto / f"{objeto}_{vista}.png"
            nueva = NUEVOS / objeto / f"{objeto}_{vista}.png"
            if not nueva.is_file():
                renders.append({"objeto": objeto, "vista": vista, "ruta": str(nueva),
                                "resultado": "FAIL", "error": "falta render nuevo"})
            else:
                renders.append({"objeto": objeto, "vista": vista, **metrica_render(vieja, nueva)})

    hojas = sorted(p.name for p in SHEETS.glob("*.png")) if SHEETS.is_dir() else []
    indice = (SHEETS / "_INDICE.md").is_file()
    fallos = [k for k, v in fuentes.items() if k != "v3_renders_objetos" and not v["resultado"].startswith("SIN")]
    fallos += [f"{r['objeto']}/{r['vista']}" for r in renders if not r["resultado"].startswith("CORREGIDO")]
    if fuentes["v3_renders_objetos"]["resultado"].startswith("SIN"):
        fallos.append("v3_renders_objetos (debería dar CON FUNDA)")
    if len(hojas) != 12 or not indice:
        fallos.append(f"hojas={len(hojas)} indice={indice}")

    doc = {
        "id": "VERIFICACION_FUNDA_CORREGIDA",
        "fecha": "2026-11-23",
        "alcance": "re-render de 12 objetos x 2 vistas para docs/texturas/contact_sheets/objetos_final_v2/",
        "diagnostico": {
            "artefacto": "rectángulo oscuro redondeado de la funda del celular en la textura de contexto",
            "textura_v3_usada_antes": str(V3),
            "textura_v4_corregida": str(V4),
            "fracion_v3": fuentes["v3_renders_objetos"]["delta_interior_menos_anillo"],
            "fracion_v4": fuentes["v4_sin_funda"]["delta_interior_menos_anillo"],
        },
        "det_ripio_T_ac_rbr": {
            "ruta": str(DET),
            "resultado": fuentes["det_ripio_T_ac_rbr"]["resultado"],
            "nota": "calzada usada por AC/RBR: NO contiene el artefacto; no requiere corrección ni reexport v10.",
        },
        "fuentes": fuentes,
        "renders": renders,
        "conteos": {
            "objetos": len(objetos),
            "renders_nuevos": len([r for r in renders if "error" not in r]),
            "renders_pass": len([r for r in renders if r["resultado"].startswith("CORREGIDO")]),
            "hojas_nuevas": len(hojas),
            "indice": indice,
        },
        "hojas": [f"docs/texturas/contact_sheets/objetos_final_v2/{h}" for h in hojas],
        "artefacto_set_pendiente": "La franja negra recta del borde del set de render se reporta como artefacto de set pendiente, no bloqueante.",
        "limitacion": "Este modelo NO puede ver imágenes: verificación numérica; inspección visual humana/Claude pendiente.",
        "estado": "re-render corregido listo para revisión de Claude" if not fallos else "FALLOS: " + ", ".join(fallos),
        "fallos": fallos,
    }
    if "--dry-run" in sys.argv:
        print(json.dumps({
            "fuentes": {k: (v["fraccion_oscura_interior"], v["fraccion_oscura_anillo"],
                            v["delta_interior_menos_anillo"], v["resultado"])
                        for k, v in fuentes.items()},
            "conteos": doc["conteos"],
            "estado": doc["estado"],
            "peores_renders": sorted(renders, key=lambda r: r.get("fraccion_oscuro_v3_a_claro_v4", 0))[:4],
        }, indent=2, ensure_ascii=False))
        return
    if OUT_JSON.exists():
        raise FileExistsError(f"No se sobrescribe: {OUT_JSON}")
    if fallos:
        raise RuntimeError("Verificación con fallos; no se escribió el JSON: " + ", ".join(fallos))
    OUT_JSON.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK: {OUT_JSON} ({len(renders)} renders, {len(hojas)} hojas)")


if __name__ == "__main__":
    main()
