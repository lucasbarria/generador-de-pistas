"""v4a · copia las texturas aprobadas al preset, con nombres de rol v4a.

No sobrescribe nada: si algún destino existe, aborta. Las 2K se reducen a 1024
con LANCZOS, igual que el resto de las texturas del preset.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
SET_RIPIO = ROOT / "assets_fuente/texturas_fotos/sets_pbr/piso_ripio_compactado_oeste_v3"
SET_CUNETA = ROOT / "assets_fuente/texturas_fotos/20261123_v4a_correcciones"
DST = ROOT / "presets/pisos/ripio_rio_grande/texturas"

MAPAS = [
    (SET_RIPIO / "piso_ripio_compactado_oeste_v3_albedo_2k.png", "rg_west_dry_v4a.png"),
    (SET_RIPIO / "piso_ripio_compactado_oeste_v3_normal_2k.png", "rg_west_dry_nm_v4a.png"),
    (SET_RIPIO / "piso_ripio_compactado_oeste_v3_albedo_2k.png", "rg_track_compacted_v4a.png"),
    (SET_RIPIO / "piso_ripio_compactado_oeste_v3_detail_1k.png", "rg_detail_compacto_v4a.png"),
    (SET_CUNETA / "cuneta_finos_rectificados_s6_v4a_albedo_2k.png", "rg_ditch_cracked_v4a.png"),
]


def main() -> None:
    destinos = [DST / nombre for _, nombre in MAPAS]
    existentes = [str(p) for p in destinos if p.exists()]
    if existentes:
        raise FileExistsError("No se sobrescribe: " + ", ".join(existentes))
    for src, nombre in MAPAS:
        if not src.is_file():
            raise FileNotFoundError(src)
        with Image.open(src) as im:
            out = im.convert("RGB")
            if out.size != (1024, 1024):
                out = out.resize((1024, 1024), Image.Resampling.LANCZOS)
            out.save(DST / nombre, optimize=True)
        h = hashlib.sha256((DST / nombre).read_bytes()).hexdigest().upper()
        print(nombre, (DST / nombre).stat().st_size, h)


if __name__ == "__main__":
    main()
