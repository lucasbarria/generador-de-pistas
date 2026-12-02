"""Copia las texturas aprobadas del piloto 4 al preset Ripio Río Grande.

Solo crea archivos nuevos (nunca sobrescribe) y deja un manifiesto con los
hashes de origen y destino para trazabilidad. Las PNG ``v4a`` se conservan.
"""
from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

BASE = Path(__file__).resolve().parents[2]
SRC = BASE / 'assets_fuente' / 'texturas_fotos' / '20261123_piloto4'
DST = BASE / 'presets' / 'pisos' / 'ripio_rio_grande' / 'texturas'
MANIFEST = BASE / 'docs' / 'evidence' / 'v4b_texturas_instaladas.json'

MAPA = {
    'rg_west_dry_v4b.png': 'sets_pbr_v4b/piso_ripio_compactado_oeste_v4b/piso_ripio_compactado_oeste_v4b_albedo_1k.png',
    'rg_west_dry_nm_v4b.png': 'sets_pbr_v4b/piso_ripio_compactado_oeste_v4b/piso_ripio_compactado_oeste_v4b_normal_1k.png',
    'rg_detail_compacto_v4b.png': 'sets_pbr_v4b/piso_ripio_compactado_oeste_v4b/piso_ripio_compactado_oeste_v4b_detail_1k.png',
    'rg_ditch_cracked_v4b.png': 'sets_pbr/cuneta_finos_rectificados_s6_v4/cuneta_finos_rectificados_s6_v4_albedo_1k.png',
    'rg_east_dry_v4b.png': 'sets_pbr/piso_ripio_pedregoso_este_v4/piso_ripio_pedregoso_este_v4_albedo_1k.png',
    'rg_east_dry_nm_v4b.png': 'sets_pbr/piso_ripio_pedregoso_este_v4/piso_ripio_pedregoso_este_v4_normal_1k.png',
}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    out: dict[str, dict] = {}
    for name, rel in MAPA.items():
        src = SRC / rel
        dst = DST / name
        if not src.is_file():
            raise SystemExit(f'Falta maestro aprobado: {src}')
        h = sha(src)
        if dst.exists():
            if sha(dst) != h:
                raise SystemExit(f'YA EXISTE {dst} con otro hash; no se sobrescribe')
            state = 'ya_instalada'
        else:
            shutil.copy2(src, dst)
            state = 'creada'
        out[name] = {'estado': state, 'sha256': h, 'origen': rel}
        print(f'{state}: {name} sha256={h[:16]}')
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps({
        'lote': 'piloto_v4_final',
        'aprobado_por': 'docs/texturas/REVISION_CLAUDE_PILOTO4.md',
        'destino': 'presets/pisos/ripio_rio_grande/texturas',
        'archivos': out,
    }, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'MANIFIESTO={MANIFEST}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
