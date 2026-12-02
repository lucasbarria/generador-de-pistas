"""Reempaqueta un ZIP de pista verificado bajo un nombre nuevo de 20 bytes.

Mismo contenido byte a byte (KN5, geometría, IA, superficies); solo cambian el
nombre de la carpeta, el nombre del archivo KN5 y el ``name`` de ui_track.json.
No toca el KN5 por dentro ni el replay. Pensado para el límite de 20 bytes del
nombre de pista en los ``.acreplay`` (v4b=21 no cabe; v5=20 sí).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import zipfile
from pathlib import Path


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--zip', type=Path, required=True)
    ap.add_argument('--old-track', required=True)
    ap.add_argument('--new-track', required=True)
    ap.add_argument('--out', type=Path, required=True)
    args = ap.parse_args()
    old, new = args.old_track, args.new_track
    if len(new.encode('ascii')) != 20:
        raise SystemExit(f'El nombre nuevo debe tener 20 bytes: {new!r} ({len(new.encode("ascii"))})')
    if args.out.exists():
        raise SystemExit(f'No se sobrescribe: {args.out}')
    old_prefix = f'content/tracks/{old}/'
    new_prefix = f'content/tracks/{new}/'
    old_name_disp = old.replace('_', ' ').capitalize()
    src_sha = sha(args.zip)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    renamed = []
    with zipfile.ZipFile(args.zip) as zin, zipfile.ZipFile(args.out, 'w', zipfile.ZIP_STORED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            name = info.filename
            if name.startswith(old_prefix):
                rel = name[len(old_prefix):]
                if rel == f'{old}.kn5':
                    rel = f'{new}.kn5'
                if rel == 'ui/ui_track.json':
                    obj = json.loads(data.decode('utf-8'))
                    # Solo el token de versión del nombre visible (v4b -> v5).
                    obj['name'] = obj.get('name', '').replace(old.split('_')[-1], new.split('_')[-1])
                    data = json.dumps(obj, ensure_ascii=False, indent=2).encode('utf-8')
                name = new_prefix + rel
                renamed.append(name)
            zout.writestr(name, data)
    report = {'origen': str(args.zip), 'origen_sha256': src_sha, 'destino': str(args.out),
              'destino_sha256': sha(args.out), 'old_track': old, 'new_track': new,
              'entradas_renombradas': renamed,
              'nota': 'Contenido idéntico; solo carpeta/KN5/ui_track.json.name. KN5 interno y replay intactos.'}
    man = args.out.with_suffix('.renombrado.json')
    man.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'OK {args.out.name} sha={report["destino_sha256"][:16]} entradas={len(renamed)}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
