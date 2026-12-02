"""Verificación final del piloto v2 (solo lectura).

Comprueba hashes, tamaño, cabeceras DDS, costuras, retención de nitidez y que la
cuneta no tenga horizonte declarado. No declara aprobación visual.
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

from pbr_pipeline import sha256_file

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
MANIFEST = ROOT / "docs" / "texturas" / "MANIFIESTO_PILOTO_V2.json"
MAX_MB = 50
EXPECTED_DDS = {"albedo": "DXT1", "normal": "DXT1", "orm": "BGRA",
                "height": "DXT1", "detail": "DXT1"}


def dds_kind(path: Path) -> str:
    b = path.read_bytes()[:128]
    assert struct.unpack_from("<I", b, 0)[0] == 0x20534444, path
    flags = struct.unpack_from("<I", b, 80)[0]
    if flags == 0x4:
        return b[84:88].decode("ascii")
    if flags == 0x41:
        return "BGRA"
    raise AssertionError(f"DDS desconocido {path}: {flags:#x}")


def main() -> int:
    m = json.loads(MANIFEST.read_text(encoding="utf-8"))
    problems: list[str] = []
    checked = 0
    formats: dict[str, int] = {}

    def check(path: str, sha: str | None = None) -> None:
        nonlocal checked
        f = Path(path)
        if not f.is_file():
            problems.append(f"falta: {path}")
            return
        mb = f.stat().st_size / (1024 * 1024)
        if mb > MAX_MB:
            problems.append(f">50 MB: {path} ({mb:.1f})")
        if sha and sha256_file(f) != sha:
            problems.append(f"SHA no coincide: {path}")
        checked += 1

    for mat in m["materiales"]:
        for label, resmap in mat["archivos"].items():
            for _res, info in resmap.items():
                check(info["png"], info.get("sha256"))
                if "dds" in info:
                    check(info["dds"], info.get("dds_sha256"))
                    try:
                        kind = dds_kind(Path(info["dds"]))
                        exp = EXPECTED_DDS[label]
                        if kind != exp:
                            problems.append(f"{kind} != {exp}: {info['dds']}")
                        formats[kind] = formats.get(kind, 0) + 1
                    except AssertionError as e:
                        problems.append(str(e))
                if "alias_png" in info:
                    check(info["alias_png"], info.get("alias_sha256"))
        for v in mat["variantes"]:
            check(v["png"], v["sha256"])
        check(mat["mascara_estocastica"]["png"],
              mat["mascara_estocastica"]["sha256"])
        q = mat["qa"]
        if not q["costura_ok"]:
            problems.append(f"costura fuera de umbral: {mat['id']}")
        if not q["nitidez_ok"]:
            problems.append(f"se perdió nitidez: {mat['id']}")
        rect = mat.get("rectificacion")
        if rect and rect.get("rechazar_por_horizonte"):
            problems.append(f"cuneta con horizonte no rectificado: {mat['id']}")

    veg = m["vegetacion"]
    for key, sh in (("png_2k", "sha256_2k"), ("png_1k", "sha256_1k"),
                    ("dds_2k", "sha256_dds_2k"), ("dds_1k", "sha256_dds_1k")):
        check(veg[key], veg[sh])
    for key in ("dds_2k", "dds_1k"):
        try:
            kind = dds_kind(Path(veg[key]))
            if kind != "DXT5":
                problems.append(f"{kind} != DXT5: {veg[key]}")
            formats[kind] = formats.get(kind, 0) + 1
        except AssertionError as e:
            problems.append(str(e))
    if veg["origen"] != "procedural":
        problems.append("el atlas no está marcado como procedural")
    cards = Path(veg["png_2k"]).parent / "coiron_procedural"
    if len(list(cards.glob("coiron_card_*.png"))) != 8:
        problems.append("no hay 8 tarjetas de coirón")
    for h in m["hojas_contacto"]:
        check(h["path"])

    print(json.dumps({
        "archivos_verificados": checked,
        "formatos_dds": formats,
        "materiales": len(m["materiales"]),
        "cuneta": m["materiales"][2]["rectificacion"]["resultado"],
        "estado_manifiesto": m["estado"],
        "problemas": problems,
        "resultado": "OK (pendiente de revisión visual)" if not problems else "REVISAR",
    }, ensure_ascii=False, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
