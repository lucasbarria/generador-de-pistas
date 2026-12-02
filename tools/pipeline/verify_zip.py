"""C1 · verificación de ZIP y compuerta de geometría.

CRC completo, estructura esperada, nombres sin path traversal y comparación
byte-a-byte de los archivos que definen eje/longitud/alturas y superficies
contra la versión base. Si la geometría de manejo cambió, la corrida aborta.
"""
from __future__ import annotations

import hashlib
import json
import re
import zipfile
from pathlib import Path
from typing import Iterable

from .common import PipelineError, write_json

GEOMETRY_ENTRIES = (
    'referencia_rbr_btb/eje_camino.csv',
    'referencia_rbr_btb/eje_camino.gpx',
    'referencia_rbr_btb/relieve.asc',
    'referencia_rbr_btb/zonas_superficie.csv',
)
DRIVING_ENTRIES = (
    'ai/fast_lane.ai',
    'data/surfaces.ini',
    'data/generador_pacenotes.rc-notes',
)


# Sólo el nombre de la pista cambia entre v3 y v4; coordenadas e ítems no.
NOMBRE_GPX = re.compile(rb'<name>.*?</name>', re.S)
NOMBRE_PACENOTES = re.compile(rb'(metadata=\{)name="[^"]*"')


def _normalizar_nombre(suffix: str, data: bytes) -> bytes:
    if suffix == 'referencia_rbr_btb/eje_camino.gpx':
        return NOMBRE_GPX.sub(b'<name/>', data, count=1)
    if suffix == 'data/generador_pacenotes.rc-notes':
        return NOMBRE_PACENOTES.sub(rb'\1name=""', data, count=1)
    return data


def _sha_entries(z: zipfile.ZipFile, suffixes: Iterable[str],
                 ignore_track_name: bool = False) -> dict[str, str]:
    out = {}
    names = set(z.namelist())
    for suffix in suffixes:
        matches = sorted(n for n in names if n.endswith(suffix))
        if len(matches) != 1:
            out[suffix] = f'NO_UNICO({len(matches)})'
            continue
        with z.open(matches[0]) as f:
            data = f.read()
        if ignore_track_name:
            data = _normalizar_nombre(suffix, data)
        # Clave lógica, no ruta completa: la misma pista puede llamarse v3 o v4.
        out[suffix] = hashlib.sha256(data).hexdigest().upper()
    return out


def verify(zip_path: Path | str, *, expected_track: str | None = None,
           base_zip: Path | str | None = None, run_dir: Path | None = None,
           full_crc: bool = True) -> dict:
    p = Path(zip_path)
    if not p.is_file():
        raise PipelineError(f'No existe el ZIP: {p}')
    report: dict = {'zip': str(p), 'size': p.stat().st_size, 'ok': False, 'reasons': []}
    with zipfile.ZipFile(p) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        if len(names) != len(set(names)):
            report['reasons'].append('nombres de entrada duplicados')
        bad = [n for n in names if n.startswith(('/', '\\')) or '..' in Path(n).parts]
        if bad:
            report['reasons'].append('path traversal en: ' + ', '.join(bad[:5]))
        prefix = f'content/tracks/{expected_track}/' if expected_track else None
        if prefix:
            kn5 = [n for n in names if n.startswith(prefix) and n.lower().endswith('.kn5')]
            if len(kn5) != 1:
                report['reasons'].append(f'KN5 único bajo {prefix}: {len(kn5)}')
            expected = ('map.png', 'data/surfaces.ini', 'ai/fast_lane.ai', 'ui/ui_track.json')
            for e in expected:
                if not any(n.endswith(e) for n in names):
                    report['reasons'].append(f'falta {e}')
        if full_crc:
            corrupt = z.testzip()
            if corrupt:
                report['reasons'].append(f'CRC inválido en {corrupt}')
        report['entries'] = len(names)
        report['geometry_hashes'] = _sha_entries(z, GEOMETRY_ENTRIES, ignore_track_name=True)
        report['driving_hashes'] = _sha_entries(z, DRIVING_ENTRIES, ignore_track_name=True)
        report['geometry_raw_hashes'] = _sha_entries(z, GEOMETRY_ENTRIES)
        report['driving_raw_hashes'] = _sha_entries(z, DRIVING_ENTRIES)
        report['normalizacion'] = 'Se ignoran sólo <name> del GPX y metadata.name de los pacenotes.'
        if any(v.startswith('NO_UNICO') for v in report['geometry_hashes'].values()):
            report['reasons'].append('faltan archivos de geometría únicos')
        if base_zip is not None:
            with zipfile.ZipFile(Path(base_zip)) as b:
                base_geom = _sha_entries(b, GEOMETRY_ENTRIES, ignore_track_name=True)
                base_drive = _sha_entries(b, DRIVING_ENTRIES, ignore_track_name=True)
            report['base_zip'] = str(base_zip)
            changed = []
            for key, value in report['geometry_hashes'].items():
                if base_geom.get(key) != value:
                    changed.append(key)
            for key, value in report['driving_hashes'].items():
                if base_drive.get(key) != value:
                    changed.append(key)
            report['changed_vs_base'] = changed
            if changed:
                report['reasons'].append('geometría/superficies/IA distintas de la base: '
                                         + ', '.join(changed))
    report['ok'] = not report['reasons']
    if run_dir is not None:
        write_json(Path(run_dir) / 'verificacion_zip.json', report)
    return report
