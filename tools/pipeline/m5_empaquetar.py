"""M5-I8 · Empaqueta, revisa e instala una pista armada en una carpeta por el orquestador de sectores.

La carpeta tiene la misma estructura que el ZIP de la exportación normal (content/tracks/<pista>/..., LEEME.txt, referencias…).
  python tools/pipeline/m5_empaquetar.py --carpeta <out>/pista [--zip <pista.zip>] [--preflight]
         [--instalar <assettocorsa/content/tracks>] [--instalar-modo copiar|mover] [--json resultado.json]
- --zip: ZIP con ZIP64 (pistas de más de 4 GB) y DEFLATE; los .kn5 de más de 384 MiB van sin comprimir (como la app).
- --preflight: tools/kn5_preflight.py sobre el ZIP; sin ZIP, sobre la carpeta (cada .kn5 + layouts de models_*.ini).
- --instalar: con ZIP, tools.pipeline.install.install_zip; sin ZIP, copia (o mueve) la carpeta de la pista. Nunca sobrescribe.
Sale con 0 si todo lo pedido salió bien.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / 'tools'))
import kn5_preflight  # noqa: E402
from tools.pipeline.install import install_zip  # noqa: E402
from tools.pipeline.common import PipelineError  # noqa: E402

KN5_DEFLATE_MAX = 384 * 1048576
SIN_COMPRIMIR = ('.png', '.jpg', '.dds', '.wav')


def pista_de(carpeta: Path) -> str:
    tr = carpeta / 'content' / 'tracks'
    pistas = sorted(p.name for p in tr.iterdir() if p.is_dir()) if tr.is_dir() else []
    if len(pistas) != 1:
        raise PipelineError(f'{tr}: tiene que haber exactamente una pista (hay {pistas})')
    return pistas[0]


def archivos(carpeta: Path) -> list[tuple[Path, str]]:
    """(ruta, nombre dentro del ZIP) de todos los archivos, en orden; sin restos de una escritura cortada (.part)."""
    out = []
    for p in sorted(carpeta.rglob('*')):
        if p.is_file() and not p.name.endswith('.part'):
            out.append((p, p.relative_to(carpeta).as_posix()))
    return out


def empaquetar(carpeta: Path, destino: Path) -> dict:
    t0 = time.time()
    tmp = destino.with_name(destino.name + '.part')
    lista = archivos(carpeta)
    with zipfile.ZipFile(tmp, 'w', allowZip64=True) as z:
        for p, nombre in lista:
            tam = p.stat().st_size
            store = nombre.lower().endswith(SIN_COMPRIMIR) or (nombre.lower().endswith('.kn5') and tam > KN5_DEFLATE_MAX)
            z.write(p, nombre, compress_type=zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED, compresslevel=None if store else 6)
    os.replace(tmp, destino)
    return {'zip': str(destino), 'entradas': len(lista), 'bytes': destino.stat().st_size,
            'bytes_sin_comprimir': sum(p.stat().st_size for p, _ in lista), 'segundos': round(time.time() - t0, 1)}


def preflight_carpeta(carpeta: Path) -> dict:
    """El mismo control que kn5_preflight.revisar sobre un ZIP, leyendo la carpeta (cada .kn5 de a uno)."""
    lista = archivos(carpeta)
    nombres = [n for _, n in lista]
    por = dict((n, p) for p, n in lista)
    out = {'archivo': str(carpeta), 'kn5': [], 'zip': {'entradas': len(nombres), 'crc_malo': None}}
    for n in [x for x in nombres if x.lower().endswith('.kn5')]:
        base = n.rsplit('/', 1)[0]
        cand = sorted((c for c in nombres if c.endswith('data/surfaces.ini')), key=lambda c: -len(os.path.commonprefix([c, base + '/'])))
        surf = por[cand[0]].read_text('utf8', 'replace') if cand else None
        out['kn5'].append(kn5_preflight.revisar_kn5(n, por[n].read_bytes(), surf))
    out['layouts'] = kn5_preflight.revisar_layouts(nombres, lambda n: por[n].read_bytes(), out['kn5'])
    lay_mal = any(l['faltan_kn5'] for l in out['layouts'].values())
    out['ok'] = not lay_mal and bool(out['kn5']) and all(not k['bloqueantes'] for k in out['kn5'])
    return out


def resumen_preflight(r: dict) -> dict:
    return {'ok': r['ok'], 'kn5': len(r['kn5']), 'bloqueantes': {k['archivo']: k['bloqueantes'] for k in r['kn5'] if k['bloqueantes']},
            'layouts': {l: {'kn5': len(v['kn5']), 'faltan_kn5': v['faltan_kn5'], 'faltan_nodos': v['faltan_nodos']} for l, v in (r.get('layouts') or {}).items()}}


def instalar_carpeta(carpeta: Path, pista: str, tracks_root: Path, mover: bool) -> dict:
    """Como install_zip pero desde la carpeta: copia (o mueve) content/tracks/<pista> a tracks_root/<pista>. Nunca sobrescribe."""
    src, dest = carpeta / 'content' / 'tracks' / pista, Path(tracks_root) / pista
    if dest.exists():
        raise PipelineError(f'La pista ya existe y no se sobrescribe: {dest}')
    dest.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(str(dest) + '.pipeline_tmp_carpeta')
    if staging.exists():
        raise PipelineError(f'Staging ya existente, no se sobrescribe: {staging}')
    try:
        if mover:
            shutil.move(str(src), str(staging))
        else:
            shutil.copytree(src, staging, ignore=shutil.ignore_patterns('*.part'))
        if dest.exists():
            raise PipelineError(f'La pista apareció durante la instalación: {dest}')
        staging.rename(dest)
    finally:
        if staging.exists() and not mover:
            shutil.rmtree(staging, ignore_errors=True)
    return {'track': pista, 'installed': str(dest), 'overwrote': False, 'modo': 'mover' if mover else 'copiar'}


def main(argv=None) -> int:
    for st in (sys.stdout, sys.stderr):
        try:
            st.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--carpeta', required=True)
    ap.add_argument('--zip')
    ap.add_argument('--preflight', action='store_true')
    ap.add_argument('--instalar')
    ap.add_argument('--instalar-modo', choices=['copiar', 'mover'], default='copiar')
    ap.add_argument('--json')
    a = ap.parse_args(argv)
    carpeta, res, ok = Path(a.carpeta).resolve(), {}, True
    try:
        pista = pista_de(carpeta)
        res['pista'] = pista
        lista = archivos(carpeta)
        print(f'CARPETA {carpeta}: {len(lista)} archivos · {sum(p.stat().st_size for p, _ in lista) / 1e9:.2f} GB · pista {pista}')
        if a.zip:
            res['zip'] = empaquetar(carpeta, Path(a.zip).resolve())
            print(f"ZIP {res['zip']['zip']}: {res['zip']['entradas']} entradas · {res['zip']['bytes'] / 1e6:.1f} MB · {res['zip']['segundos']} s")
        if a.preflight:
            r = kn5_preflight.revisar(res['zip']['zip']) if a.zip else preflight_carpeta(carpeta)
            res['preflight'] = resumen_preflight(r)
            ok = ok and r['ok']
            lays = ', '.join('%s (%d .kn5)' % (l, v['kn5']) for l, v in res['preflight']['layouts'].items())
            print('PREFLIGHT %s: %d .kn5 · layouts %s' % ('OK' if r['ok'] else 'FALLA', len(r['kn5']), lays)
                  + (' · bloqueantes %s' % res['preflight']['bloqueantes'] if res['preflight']['bloqueantes'] else ''))
        if a.instalar and ok:
            res['instalacion'] = (install_zip(res['zip']['zip'], pista, tracks_root=Path(a.instalar)) if a.zip
                                  else instalar_carpeta(carpeta, pista, Path(a.instalar), a.instalar_modo == 'mover'))
            print(f"INSTALADA {res['instalacion']['installed']}")
        elif a.instalar:
            print('ERROR: no se instala porque el preflight falló')
    except (PipelineError, OSError, zipfile.BadZipFile) as e:
        res['error'] = str(e)
        ok = False
        print(f'ERROR: {e}')
    res['ok'] = ok
    if a.json:
        Path(a.json).write_text(json.dumps(res, ensure_ascii=False, indent=1), 'utf8')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
