"""Tarea G5 - calibracion de perfiles de render por destino (AC / RBR).

NO lanza Assetto Corsa ni RBR. NO lee ni escribe configuracion personal del juego.
Compara la mediana de luminancia de un ROI contra el albedo de referencia de las fichas
y busca la ganancia de cada clase por biseccion, sin bajar ksDiffuse del minimo declarado
en el propio perfil (config/render/<destino>.json -> restricciones.ksDiffuseMin).

Modos:
  --simular / --dry-run : curva SINTETICA derivada del perfil. No es evidencia. No escribe
                          nada salvo que se pase --salida (util para compuertas).
  --mediciones archivo.json : medians reales {"calzada": [r,g,b], ...} tomadas con el
                          pipeline existente. Si no hay mediciones, el script NO inventa
                          capturas: imprime el pasaje manual y termina sin escribir.

Uso:
  python tools/pipeline/calibrar_render.py --destino ac --simular
  python tools/pipeline/calibrar_render.py --destino ac --mediciones _tmp_e2e/mis_rois.json --evidencia "captura ..."
  python tools/pipeline/calibrar_render.py --destino rbr --simular --salida /tmp/rbr.json
"""
from __future__ import annotations

import argparse
import copy
import datetime
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG_DIR = ROOT / "config" / "render"
FICHA_DIRS = (
    ROOT / "assets_fuente" / "texturas_rbr",
    ROOT / "assets_fuente" / "texturas_fotos" / "20261123_tarea_f_cunetas",
)
REQUIRED_CLASSES = (
    "calzada", "banquina", "cordon", "cuneta", "talud", "pasto", "campo_lejano",
    "objeto_madera", "objeto_metal", "vegetation", "wet",
)


def load_json(path: Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf8"))


def rel(path: Path) -> str:
    """Ruta legible aunque el archivo este fuera del repo (tests usan temp)."""
    p = Path(path)
    try:
        return str(p.relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(p).replace("\\", "/")


def luminance(rgb) -> float:
    r, g, b = (float(x) for x in rgb[:3])
    return 0.299 * r + 0.587 * g + 0.114 * b


def clamp255(v: float) -> float:
    return max(0.0, min(255.0, v))


def py_round(x: float) -> int:
    # round() de Python (mitad al par), igual que _tmp_e2e/audit_v9.py.
    import math
    f = math.floor(x)
    r = x - f
    if r < 0.5:
        return f
    if r > 0.5:
        return f + 1
    return f if f % 2 == 0 else f + 1


def grade(albedo, clase: dict, gain: float, game_factor: float = 1.0) -> list[int]:
    """Modelo directo de la curva v9: ganancia * (pivot + (v-pivot)*contraste) * tinte."""
    contrast = float(clase.get("contrast", 1.0))
    pivot = float(clase.get("pivot", 128.0))
    tint = clase.get("tint") or [1.0, 1.0, 1.0]
    out = []
    for i, v in enumerate(albedo[:3]):
        t = float(tint[i]) if i < len(tint) else 1.0
        out.append(int(clamp255(py_round(gain * game_factor * (pivot + (v - pivot) * contrast) * t))))
    return out


def collect_fichas(destino: str) -> tuple[dict, list[str]]:
    """referencia por clase + rutas de evidencia. Solo datos medidos; nada inventado."""
    refs: dict[str, dict] = {}
    paths: list[str] = []
    for base in FICHA_DIRS:
        if not base.exists():
            continue
        for ficha in sorted(base.rglob("ficha.json")):
            data = load_json(ficha)
            paths.append(str(ficha.relative_to(ROOT)).replace("\\", "/"))
            for clase, info in (data.get("clases") or {}).items():
                if not isinstance(info, dict) or not info.get("albedo"):
                    continue
                objetivo = ((info.get("objetivos") or {}).get(destino) or {})
                refs[clase] = {
                    "albedo": list(info["albedo"]),
                    "estado": info.get("estado", "medido"),
                    "ficha": str(ficha.relative_to(ROOT)).replace("\\", "/"),
                    "archivo": info.get("archivo") or data.get("archivo"),
                    "objetivo": list(objetivo["mediana"]) if objetivo.get("mediana") else None,
                    "objetivo_evidencia": objetivo.get("evidencia"),
                    "Y": objetivo.get("Y"),
                }
    return refs, paths


def evidence_hashes(refs: dict) -> dict:
    out = {}
    for name, info in refs.items():
        archivo = info.get("archivo")
        if not archivo:
            continue
        candidate = ROOT / "assets_fuente" / "texturas_rbr" / Path(archivo).name
        if not candidate.exists():
            candidate = next((p for p in FICHA_DIRS[1].rglob(Path(archivo).name)), None)
        if candidate and candidate.exists():
            out[name] = {
                "archivo": str(candidate.relative_to(ROOT)).replace("\\", "/"),
                "sha256": hashlib.sha256(candidate.read_bytes()).hexdigest(),
            }
    return out


def bisect_gain(clase: dict, albedo, objetivo_Y: float, game_factor: float,
                bounds=(0.05, 1.8), iterations: int = 48) -> tuple[float, int, list[int], float]:
    """Biseccion monótona sobre la ganancia. Sin tocar ksDiffuse ni el shader."""
    lo, hi = float(bounds[0]), float(bounds[1])
    best_gain, best_rgb, best_delta = lo, grade(albedo, clase, lo, game_factor), float("inf")
    for i in range(1, iterations + 1):
        mid = (lo + hi) / 2.0
        rgb = grade(albedo, clase, mid, game_factor)
        y = luminance(rgb)
        delta = abs(y - objetivo_Y)
        if delta < best_delta:
            best_gain, best_rgb, best_delta = mid, rgb, delta
        if y < objetivo_Y:
            lo = mid
        else:
            hi = mid
    return round(best_gain, 6), i, best_rgb, round(best_delta, 4)


def calibrate(destino: str, profile: dict, refs: dict, measured: dict | None,
              simular: bool, fichas: list[str], evidencia_extra: str | None) -> dict:
    tolerance = float((profile.get("restricciones") or {}).get("toleranciaLuminancia", 8))
    ks_min = float((profile.get("restricciones") or {}).get("ksDiffuseMin", 0.30))
    game_factor = float((profile.get("referencia") or {}).get("factor_juego_simulado", 1.0))
    resultados: dict[str, dict] = {}
    for clase in REQUIRED_CLASSES:
        ref = refs.get(clase)
        cfg = ((profile.get("clases") or {}).get(clase) or {})
        if not ref or not ref.get("objetivo"):
            resultados[clase] = {
                "estado": "omitida",
                "razon": "sin albedo de referencia u objetivo medido para " + destino,
                "ganancia": cfg.get("albedoGain"),
                "ksDiffuse": cfg.get("ksDiffuse"),
            }
            continue
        objetivo = ref["objetivo"]
        target_y = float(ref.get("Y") or round(luminance(objetivo)))
        if simular:
            # Curva sintetica: se mide con el MISMO modelo directo, no es una captura.
            medida = grade(ref["albedo"], cfg, float(cfg.get("albedoGain", 1.0)), game_factor)
            modo = "simular"
        else:
            medida = measured.get(clase) if measured else None
            modo = "mediciones"
            if not medida:
                resultados[clase] = {
                    "estado": "omitida",
                    "razon": "sin ROI medido en --mediciones",
                    "ganancia": cfg.get("albedoGain"),
                    "ksDiffuse": cfg.get("ksDiffuse"),
                }
                continue
        gain, iters, simulada, delta = bisect_gain(cfg, ref["albedo"], target_y, game_factor)
        ks = cfg.get("ksDiffuse")
        clamp_note = None
        if isinstance(ks, (int, float)) and ks < ks_min:
            clamp_note = "ksDiffuse subido al minimo del perfil"
            ks = ks_min
        resultados[clase] = {
            "estado": "ok" if delta <= tolerance else "sin_convergencia",
            "modo": modo,
            "albedo_referencia": ref["albedo"],
            "objetivo_mediana": objetivo,
            "objetivo_Y": round(target_y, 4),
            "medida_roi_o_simulada": list(medida),
            "medida_Y": round(luminance(medida), 4),
            "resultado_mediana": simulada,
            "resultado_Y": round(luminance(simulada), 4),
            "diferencia_Y": delta,
            "tolerancia_Y": tolerance,
            "ganancia": gain,
            "ganancia_del_perfil": cfg.get("albedoGain"),
            "ksDiffuse": ks,
            "ksDiffuseMin": ks_min,
            "ksDiffuse_clamp": clamp_note,
            "iteraciones": iters,
            "ficha": ref["ficha"],
            "evidencia_objetivo": ref["objetivo_evidencia"],
        }
    return {
        "fecha": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "destino": destino,
        "modo": modo if resultados else ("simular" if simular else "mediciones"),
        "toleranciaLuminancia": tolerance,
        "ksDiffuseMin": ks_min,
        "fichas": fichas,
        "hashes": evidence_hashes(refs),
        "evidencia_adicional": evidencia_extra,
        "resultados": resultados,
        "aviso": "Modo simular usa una curva sintetica; NO constituye evidencia de una captura real."
        if simular else "Medidas tomadas con el pipeline existente; este script no lanza el juego.",
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--destino", choices=("ac", "rbr"), required=True)
    ap.add_argument("--perfil", help="Ruta del perfil de entrada (por defecto config/render/<destino>.json)")
    ap.add_argument("--salida", help="Donde escribir el perfil calibrado. En modo simular, sin esta opcion no se escribe nada.")
    ap.add_argument("--simular", "--dry-run", action="store_true", dest="simular",
                    help="Curva sintetica, sin abrir AC ni RBR. No es evidencia.")
    ap.add_argument("--mediciones", help="JSON con medianas reales por clase: {\"calzada\":[r,g,b]}")
    ap.add_argument("--evidencia", help="Descripcion de la captura/usuario de las mediciones reales")
    args = ap.parse_args(argv)

    profile_path = Path(args.perfil) if args.perfil else CONFIG_DIR / (args.destino + ".json")
    if not profile_path.exists():
        print(json.dumps({"estado": "error", "razon": "falta el perfil " + str(profile_path)}, ensure_ascii=False))
        return 2
    profile = load_json(profile_path)
    original_overrides = copy.deepcopy(profile.get("overrides", {}))

    measured = None
    if args.mediciones:
        measured = load_json(Path(args.mediciones))
        if not isinstance(measured, dict):
            print(json.dumps({"estado": "error", "razon": "--mediciones debe ser un objeto por clase"}, ensure_ascii=False))
            return 2

    if not args.simular and measured is None:
        print(json.dumps({
            "estado": "manual_requerido",
            "destino": args.destino,
            "razon": "sin captura: no se inventan ROI ni resultados",
            "pasos": [
                "AC: exportar el ZIP actual y capturar el ROI con tools/pipeline/capture_ac.py (o el flujo ya usado en v9).",
                "RBR: no hay captura automatica en este repositorio; medir el ROI a mano en el track 7006.",
                "Escribir un JSON {\"calzada\":[r,g,b], ...} y pasarlo con --mediciones --evidencia '...'.",
                "Volver a ejecutar sin --simular; el script no lanza ningun juego.",
            ],
            "perfil": str(profile_path),
        }, ensure_ascii=False, indent=2))
        return 0

    refs, fichas = collect_fichas(args.destino)
    report = calibrate(args.destino, profile, refs, measured, args.simular, fichas, args.evidencia)
    report["estado"] = "ok"
    report["perfil_entrada"] = rel(profile_path)

    if args.salida:
        out = copy.deepcopy(profile)
        out["calibracion"] = report
        out["overrides"] = original_overrides  # NUNCA pisa los overrides del usuario
        if out["overrides"] != original_overrides:
            raise RuntimeError("Los overrides del usuario se perdieron durante la calibracion")
        dest = Path(args.salida)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
        report["escrito"] = str(dest)
    else:
        report["escrito"] = None
        if not args.simular:
            out = copy.deepcopy(profile)
            out["calibracion"] = report
            out["overrides"] = original_overrides
            profile_path.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
            report["escrito"] = rel(profile_path)

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
