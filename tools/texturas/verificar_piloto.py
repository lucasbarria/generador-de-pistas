"""Verificación final del lote piloto: hashes, DDS y umbrales de QC.

Solo lectura. No aprueba visualmente nada: contrasta lo declarado en el
manifiesto con los archivos reales y marca los valores que requieren revisión.
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

from pbr_pipeline import sha256_file

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
MANIFEST = ROOT / "docs" / "texturas" / "MANIFIESTO_PILOTO.json"
MAX_MB = 50


def dds_kind(path: Path) -> str:
    b = path.read_bytes()[:128]
    assert struct.unpack_from("<I", b, 0)[0] == 0x20534444, path
    flags = struct.unpack_from("<I", b, 80)[0]
    if flags == 0x4:
        return b[84:88].decode("ascii")
    if flags == 0x41:
        return "BGRA"
    raise AssertionError(f"formato DDS desconocido en {path}: {flags:#x}")


def main() -> int:
    m = json.loads(MANIFEST.read_text(encoding="utf-8"))
    problems: list[str] = []
    checked = 0
    formats: dict[str, int] = {}

    def check_file(p: str, expected_sha: str | None = None) -> None:
        nonlocal checked
        f = Path(p)
        if not f.is_file():
            problems.append(f"falta: {p}")
            return
        mb = f.stat().st_size / (1024 * 1024)
        if mb > MAX_MB:
            problems.append(f">50 MB: {p} ({mb:.1f})")
        if expected_sha:
            actual = sha256_file(f)
            if actual != expected_sha:
                problems.append(f"SHA no coincide: {p}")
        checked += 1

    for mat in m["materiales"]:
        for res in ("2k", "1k"):
            for label, meta in mat["archivos"][res].items():
                check_file(meta["png"], meta.get("sha256"))
                if "dds" in meta:
                    check_file(meta["dds"], meta.get("dds_sha256"))
                    try:
                        kind = dds_kind(Path(meta["dds"]))
                        expected = "BGRA" if label == "orm" else "DXT1"
                        if kind != expected:
                            problems.append(f"DDS {kind} != {expected}: {meta['dds']}")
                        formats[kind] = formats.get(kind, 0) + 1
                    except AssertionError as e:
                        problems.append(str(e))
                if "alias_png" in meta:
                    check_file(meta["alias_png"], meta.get("alias_sha256"))
        q = mat["qa"]["seam"]
        for axis in ("x", "y"):
            ratio = q[f"seam_{axis}_over_interior"]
            if ratio > 1.5:
                problems.append(f"costura {axis}={ratio} > 1.5 en {mat['id']}")

    atlas = m["vegetacion"]["atlas"]
    hash_keys = {
        "png_2k": "sha256_2k",
        "png_1k": "sha256_1k",
        "dds_2k": "sha256_dds_2k",
        "dds_1k": "sha256_dds_1k",
    }
    for key, hash_key in hash_keys.items():
        check_file(atlas[key], atlas.get(hash_key))
    for p in (atlas["dds_2k"], atlas["dds_1k"]):
        try:
            kind = dds_kind(Path(p))
            if kind != "DXT5":
                problems.append(f"DDS {kind} != DXT5: {p}")
            formats[kind] = formats.get(kind, 0) + 1
        except AssertionError as e:
            problems.append(str(e))
    for c in m["vegetacion"]["cards"]:
        check_file(c["png"], c["sha256"])
    for h in m["hojas_contacto"]:
        check_file(h["path"])
    if "contact_sheet" in atlas:
        check_file(atlas["contact_sheet"])

    print(json.dumps({
        "archivos_verificados": checked,
        "formatos_dds": formats,
        "materiales": len(m["materiales"]),
        "estado_manifiesto": m["estado"],
        "problemas": problems,
        "resultado": "OK (pendiente de revisión visual)" if not problems else "REVISAR",
    }, ensure_ascii=False, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
