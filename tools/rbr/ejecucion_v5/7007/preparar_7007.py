# -*- coding: utf-8 -*-
"""Prepara el paquete RBR del tramo 7007 a partir del paquete 7006, SIN ejecutar Blender ni AC.

Crea tools/rbr/ejecucion_v5/7007/ con:
  - los mismos OBJ, con baches suaves nuevos en la malla de calzada (colisión real);
  - las mismas texturas (hardlink/copia, no se modifican);
  - rbr_datos.json con partículas de grava, materiales físicos más sueltos, variación de color
    y detalle tileado en taludes;
  - copias de rbr_construir.py, chequeo_previo.py y CREAR_TRAMO_RBR.bat.

NO llama a CREAR_TRAMO_RBR.bat. Uso: python preparar_7007.py
"""
import json
import math
import os
import random
import shutil
import sys
from pathlib import Path

import numpy as np

SRC = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent
MARCA = OUT / "preparado_7007.json"

ROAD_FIS = {
    "GRAVEL", "GRAVELN", "LOOSE", "BANK", "STONY", "STONYN", "STONYL", "STONYB",
    "CLAY", "MUD", "ROAD", "WET", "SNOW", "ICE", "SAND",
}

# Más capa suelta = menos agarre y más polvo/partículas. Todos los nombres existen en MaterialID 0.3.3.
MATERIAL_7007 = {
    "GRAVEL":  ["GRAVEL_FINE_DEEP_DRY", "GRAVEL_FINE_DEEP_DAMP", "GRAVEL_FINE_DEEP_WET"],
    "GRAVELN": ["GRAVEL_MEDIUM_DEEP_DRY", "GRAVEL_MEDIUM_DEEP_DAMP", "GRAVEL_MEDIUM_DEEP_WET"],
    "LOOSE":   ["GRAVEL_MEDIUM_DEEPER_DRY", "GRAVEL_MEDIUM_DEEPER_DAMP", "GRAVEL_MEDIUM_DEEPER_WET"],
    "BANK":    ["GRAVEL_COARSE_DEEP_DRY", "GRAVEL_COARSE_DEEP_DAMP", "GRAVEL_COARSE_DEEP_WET"],
    "BLOOSE":  ["GRAVEL_COARSE_DEEPER_DRY", "GRAVEL_COARSE_DEEPER_DAMP", "GRAVEL_COARSE_DEEPER_WET"],
    "DSLOPE":  ["GRAVEL_FINE_DEEPER_DRY", "GRAVEL_FINE_DEEPER_DAMP", "GRAVEL_FINE_DEEPER_WET"],
    "DITCH":   ["GRAVEL_FINE_DEEPER_DRY", "GRAVEL_FINE_DEEPER_DAMP", "GRAVEL_FINE_DEEPER_WET"],
    "STONY":   ["GRAVEL_COARSE_DEEP_DRY", "GRAVEL_COARSE_DEEP_DAMP", "GRAVEL_COARSE_DEEP_WET"],
    "STONYN":  ["GRAVEL_COARSE_DEEP_DRY", "GRAVEL_COARSE_DEEP_DAMP", "GRAVEL_COARSE_DEEP_WET"],
    "STONYL":  ["GRAVEL_COARSE_DEEPER_DRY", "GRAVEL_COARSE_DEEPER_DAMP", "GRAVEL_COARSE_DEEPER_WET"],
    "STONYB":  ["GRAVEL_COARSE_DEEPER_DRY", "GRAVEL_COARSE_DEEPER_DAMP", "GRAVEL_COARSE_DEEPER_WET"],
}


def vincular(src: Path, dst: Path):
    if dst.exists():
        return "ya existe"
    try:
        os.link(src, dst)
        return "hardlink"
    except OSError:
        shutil.copy2(src, dst)
        return "copia"


def driveline(D):
    dl = np.asarray(D["driveline"], dtype=float)
    seg = np.hypot(np.diff(dl[:, 0]), np.diff(dl[:, 1]))
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    s = np.arange(0.0, cum[-1] + 0.001, 1.0)
    return dl, cum, s, np.interp(s, cum, dl[:, 0]), np.interp(s, cum, dl[:, 1]), cum[-1]


def grilla(xs, ys, celda=8.0):
    g = {}
    for i, (x, y) in enumerate(zip(xs, ys)):
        g.setdefault((int(math.floor(x / celda)), int(math.floor(y / celda))), []).append(i)
    return g, celda


def punto_en(s, xs, ys, m):
    m = float(np.clip(m, s[0], s[-1]))
    i = min(len(s) - 2, int(np.searchsorted(s, m) - 1))
    i = max(0, i)
    t = (m - s[i]) / max(1e-6, s[i + 1] - s[i])
    x = xs[i] + t * (xs[i + 1] - xs[i])
    y = ys[i] + t * (ys[i + 1] - ys[i])
    j0, j1 = max(0, i - 2), min(len(s) - 1, i + 3)
    tx, ty = xs[j1] - xs[j0], ys[j1] - ys[j0]
    n = math.hypot(tx, ty) + 1e-9
    return x, y, tx / n, ty / n


def nuevos_baches(D, s, xs, ys, largo):
    rng = random.Random(7007)
    viejos = [float(e.get("m", 0.0)) for e in (D.get("escalones_esperados") or [])]
    out = []
    m = 65.0
    while m < largo - 65.0:
        m += rng.uniform(32.0, 68.0)
        if any(abs(m - v) < 14.0 for v in viejos):
            continue
        x, y, tx, ty = punto_en(s, xs, ys, m)
        out.append({
            "m": round(m, 1),
            "x": x, "y": y, "tx": tx, "ty": ty,
            "lat": rng.uniform(-0.7, 0.7),
            "prof": rng.uniform(0.040, 0.075),
            "len": rng.uniform(2.4, 4.6),
            "ancho": rng.uniform(1.6, 2.4),
        })
    return out


def deformar_obj(src: Path, dst: Path, fis_por_objeto, baches, grid, celda, s, xs, ys):
    actual = None
    n_vertices = n_tocados = 0
    max_dep = 0.0
    with open(src, encoding="utf-8", errors="replace") as fin, open(dst, "w", encoding="utf-8", newline="\n") as fout:
        for ln in fin:
            if ln.startswith("o "):
                actual = ln[2:].strip().split(".")[0]
            if ln.startswith("v ") and fis_por_objeto.get(actual) in ROAD_FIS:
                p = ln.split()
                x, h, z = float(p[1]), float(p[2]), float(p[3])
                wy = -z  # OBJ: (x, altura, -y) -> mundo (x, y, z)
                gx, gy = int(math.floor(x / celda)), int(math.floor(wy / celda))
                mejor, dd = -1, 1e30
                for ax in (gx - 1, gx, gx + 1):
                    for ay in (gy - 1, gy, gy + 1):
                        for i in grid.get((ax, ay), ()):
                            d = (x - xs[i]) ** 2 + (wy - ys[i]) ** 2
                            if d < dd:
                                mejor, dd = i, d
                if mejor >= 0 and dd < 100.0:
                    rx, ry = x - xs[mejor], wy - ys[mejor]
                    j0, j1 = max(0, mejor - 2), min(len(s) - 1, mejor + 3)
                    tx, ty = xs[j1] - xs[j0], ys[j1] - ys[j0]
                    tn = math.hypot(tx, ty) + 1e-9
                    lat = (tx / tn) * ry - (ty / tn) * rx
                    along = s[mejor]
                    dh = 0.0
                    for b in baches:
                        da = abs(along - b["m"])
                        dl = abs(lat - b["lat"])
                        if da >= b["len"] or dl >= b["ancho"]:
                            continue
                        fa = (1.0 - (da / b["len"]) ** 2) ** 2
                        fb = (1.0 - (dl / b["ancho"]) ** 2) ** 2
                        dh += b["prof"] * fa * fb
                    if dh > 1e-5:
                        h -= dh
                        max_dep = max(max_dep, dh)
                        n_tocados += 1
                n_vertices += 1
                p[2] = f"{h:.6f}"
                fout.write(" ".join(p) + "\n")
                continue
            fout.write(ln)
    return n_vertices, n_tocados, max_dep


def main():
    if MARCA.exists():
        print("7007 ya está preparado; no se vuelve a tocar nada. Borrá", MARCA, "para repetir.")
        return
    permitidos = {Path(__file__).name, "__pycache__"}
    if OUT.exists() and any(p.name not in permitidos for p in OUT.iterdir()):
        raise SystemExit(f"La carpeta {OUT} no está vacía: no se sobrescribe nada.")

    D = json.loads((SRC / "rbr_datos.json").read_text(encoding="utf-8"))
    dl, cum, s, xs, ys, largo = driveline(D)
    grid, celda = grilla(xs, ys)
    baches = nuevos_baches(D, s, xs, ys, largo)
    fis_por_objeto = {k: (v or {}).get("fis") for k, v in D.get("objetos", {}).items()}

    OUT.mkdir(parents=True, exist_ok=True)
    for nombre in ("rbr_construir.py", "chequeo_previo.py", "CREAR_TRAMO_RBR.bat",
                   "LEEME_RBR.txt", "dds_alfa.py", "track.mtl"):
        vincular(SRC / nombre, OUT / nombre)

    nvec = ntoc = 0
    maxdep = 0.0
    for nombre in D["modelo"]:
        nv, nt, md = deformar_obj(SRC / nombre, OUT / nombre, fis_por_objeto, baches, grid, celda, s, xs, ys)
        nvec += nv
        ntoc += nt
        maxdep = max(maxdep, md)
        print(f"  {nombre}: {nv:,} vértices de calzada, {nt:,} bajados, depresión máx {md:.3f} m")

    tex = OUT / "texturas"
    tex.mkdir(exist_ok=True)
    ntex = 0
    for f in (SRC / "texturas").iterdir():
        if f.is_file():
            vincular(f, tex / f.name)
            ntex += 1

    D7007 = dict(D)
    D7007["nombre"] = "rio_grande_visual_v6_rbr"
    D7007["carpeta"] = "rbr_rio_grande_visual_v6_rbr"
    D7007["generado"] = D.get("generado", "") + " +7007"
    D7007["particles_rbr"] = "ps_usa"
    D7007["rbr_materiales"] = MATERIAL_7007
    D7007["variacion_color"] = {"activo": True, "base": 0.82, "amplitud": 0.075, "escala_m": 11.0}
    det = json.loads(json.dumps(D.get("detalle_calzada") or {}))
    det.setdefault("por_superficie", {})
    for k, v in {"GRASS": "tc_0_0", "DSLOPE": "loose", "DWALL": "ditchwall", "CORDON": "ditchwall"}.items():
        if v in D.get("texturas", {}) and not D["texturas"][v].get("alfa"):
            det["por_superficie"][k] = v
    det["tile_m_por_superficie"] = {"GRASS": 6.0, "DSLOPE": 4.0, "DWALL": 3.0, "CORDON": 3.0}
    det["nota"] = "DOUBLE_TEXTURE: calzada 2 m; talud/cordones con tile propio para evitar textura estirada (7007)."
    D7007["detalle_calzada"] = det
    D7007["escalones_esperados"] = list(D.get("escalones_esperados") or []) + [
        {"m": b["m"], "m_eje": b["m"], "r": round(max(b["len"], b["ancho"]) / 2, 1),
         "prof_m": round(b["prof"], 3), "tipo": "bache suave añadido en 7007 (depresión en la malla)"}
        for b in baches
    ]
    (OUT / "rbr_datos.json").write_text(json.dumps(D7007, ensure_ascii=False, indent=1), encoding="utf-8")

    resumen = (
        "TRAMO 7007 — PAQUETE PREPARADO (NO EXPORTADO A RBR TODAVÍA)\n"
        f"Origen: {SRC}\n"
        f"Partículas: ps_usa (PS_USA.ini confirmado en D:\\RBR\\Maps)\n"
        f"Materiales: capa suelta/deep en calzada y bordes; sin TARMAC en el camino\n"
        f"Baches nuevos: {len(baches)} depresiones suaves ({ntoc:,} vértices, máx {maxdep:.3f} m)\n"
        f"Texturas vinculadas: {ntex}\n"
        "Varios: variación de brillo en coordenadas de mundo; detalle tileado en talud\n"
        "Falta (con autorización): ejecutar CREAR_TRAMO_RBR.bat 7007 desde esta carpeta.\n"
    )
    (OUT / "PREPARACION_7007.txt").write_text(resumen, encoding="utf-8")
    MARCA.write_text(json.dumps({"baches": len(baches), "vertices": ntoc, "texturas": ntex}, indent=1), encoding="utf-8")
    print(resumen)


if __name__ == "__main__":
    main()
