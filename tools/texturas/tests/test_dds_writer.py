"""Pruebas mínimas del escritor DDS local (sin dependencias del generador)."""

from __future__ import annotations

import struct
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dds_writer import write_bgra, write_dxt1, write_dxt5  # noqa: E402


def check(path: Path, fmt: str, w: int, h: int) -> dict:
    b = path.read_bytes()
    assert struct.unpack_from("<I", b, 0)[0] == 0x20534444
    assert struct.unpack_from("<I", b, 12)[0] == h
    assert struct.unpack_from("<I", b, 16)[0] == w
    assert struct.unpack_from("<I", b, 28)[0] >= 1
    assert struct.unpack_from("<I", b, 76)[0] == 32
    if fmt == "BGRA":
        assert struct.unpack_from("<I", b, 80)[0] == 0x41
        assert struct.unpack_from("<I", b, 20)[0] == w * 4
    else:
        assert struct.unpack_from("<I", b, 80)[0] == 0x4
        assert b[84:88] == fmt.encode("ascii")
    return {"bytes": len(b), "mips": struct.unpack_from("<I", b, 28)[0]}


def main() -> None:
    rng = np.random.default_rng(7)
    rgb = (rng.random((64, 64, 3)) * 255).astype("uint8")
    rgba = np.dstack([rgb, rng.integers(0, 256, (64, 64), dtype="uint8")])
    with tempfile.TemporaryDirectory() as td:
        p = Path(td)
        a = write_dxt1(rgb, p / "a.dds")
        b = write_dxt5(rgba, p / "b.dds")
        c = write_bgra(rgba, p / "c.dds")
        assert check(p / "a.dds", "DXT1", 64, 64)["mips"] == a["mips"]
        assert check(p / "b.dds", "DXT5", 64, 64)["mips"] == b["mips"]
        assert check(p / "c.dds", "BGRA", 64, 64)["mips"] == c["mips"]
        assert a["bytes"] < b["bytes"] < c["bytes"]
        # atlas no cuadrado (512x2048), mismo caso del atlas de pasto
        atlas = (rng.random((512, 2048, 4)) * 255).astype("uint8")
        d = write_dxt5(atlas, p / "atlas.dds")
        check(p / "atlas.dds", "DXT5", 2048, 512)
        assert d["mips"] == 12
    print("dds_writer OK: DXT1/DXT5/BGRA + mipmaps + cabecera + atlas no cuadrado")


if __name__ == "__main__":
    main()
