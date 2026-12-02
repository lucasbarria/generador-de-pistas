"""Verifica dentro del KN5 exportado que las texturas v4b son las aprobadas.

Comprueba, sin depender del visor:
- qué texturas ``rg_*`` están embebidas y sus hashes;
- que los albedos v4b NO son byte-idénticos a los v3 (error de v4a);
- qué textura usa cada material de calzada/cuneta (txDiffuse/txDetail/txNormal);
- normales nulas en mallas ``SIDEVIS_*`` (debe ser 0 tras el fix).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import struct
import zipfile
from pathlib import Path


def parse_kn5(d: bytes):
    p = 0

    def rd(fmt):
        nonlocal p
        v = struct.unpack_from('<' + fmt, d, p)
        p += struct.calcsize('<' + fmt)
        return v if len(v) > 1 else v[0]

    def s():
        nonlocal p
        n = rd('i')
        v = d[p:p + n].decode('utf8', 'replace')
        p += n
        return v

    assert d[:6] == b'sc6969'
    p = 6
    ver = rd('i')
    if ver > 5:
        rd('i')
    tex = {}
    for _ in range(rd('i')):
        rd('i')
        name = s()
        ln = rd('I')
        blob = d[p:p + ln]
        p += ln
        tex[name] = blob
    mats = []
    for _ in range(rd('i')):
        name = s()
        sh = s()
        rd('B'); rd('?'); rd('i')
        for _ in range(rd('i')):
            s(); rd('f'); rd('9f')
        maps = [(s(), rd('i'), s()) for _ in range(rd('i'))]
        mats.append({'name': name, 'sh': sh, 'maps': maps})
    meshes = []

    def node():
        nonlocal p
        cls = rd('i')
        name = s()
        nch = rd('i')
        rd('?')
        if cls == 1:
            rd('16f')
        elif cls in (2, 3):
            rd('3?')
            nv = rd('I')
            vb = struct.unpack_from('<%df' % (nv * 11), d, p)
            p += nv * 44
            ni = rd('I')
            p += ni * 2
            mid, layer = rd('2I')
            rd('2f'); rd('3f'); rd('f'); rd('?')
            nbad = 0
            for i in range(nv):
                nx, ny, nz = vb[i * 11 + 3:i * 11 + 6]
                if math.hypot(nx, ny, nz) < 0.5:
                    nbad += 1
            meshes.append({'name': name, 'nv': nv, 'mat': mats[mid]['name'] if mid < len(mats) else None,
                           'normales_nulas': nbad})
        for _ in range(nch):
            node()

    node()
    return tex, mats, meshes, p == len(d)


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--zip', type=Path, required=True)
    ap.add_argument('--track', required=True)
    ap.add_argument('--base-zip', type=Path)
    ap.add_argument('--base-track')
    ap.add_argument('--out', type=Path, required=True)
    args = ap.parse_args()
    with zipfile.ZipFile(args.zip) as z:
        kn5name = f'content/tracks/{args.track}/{args.track}.kn5'
        tex, mats, meshes, completa = parse_kn5(z.read(kn5name))
    base_tex = {}
    if args.base_zip and args.base_track:
        with zipfile.ZipFile(args.base_zip) as z:
            base_tex, _, _, _ = parse_kn5(z.read(f'content/tracks/{args.base_track}/{args.base_track}.kn5'))
    # Nombres reales que usa el exportador para calzada/cuneta/bandas (no rg_*).
    clave = [n for n in tex if n in ('ditchbot.dds', 'ditchwall.dds', 'ml_det_strip.dds',
                                     'ml_det_side.dds', 'rs_0.dds', 'sb_R_0.dds', 'sb_L_0.dds')
             or n.startswith(('rs_', 'sb_R_', 'sb_L_'))]
    rg = {n: {'sha256': sha(b), 'bytes': len(b)} for n, b in tex.items() if n in clave}
    copias_v3 = []
    cambiadas = []
    if base_tex:
        for n, info in rg.items():
            if n in base_tex:
                if sha(base_tex[n]) == info['sha256']:
                    copias_v3.append(n)
                else:
                    cambiadas.append(n)
    road_mats = []
    for m in mats:
        if any(k in m['name'].lower() for k in ('road', 'ditch', 'track', 'ripio', 'calzada', 'cuneta')):
            road_mats.append({'name': m['name'], 'sh': m['sh'],
                              'maps': {mn: tn for mn, slot, tn in m['maps']}})
    sidevis = [m for m in meshes if m['name'].startswith('SIDEVIS')]
    nulas = sum(m['normales_nulas'] for m in sidevis)
    # V6: shader exacto y texturas de la capa tileada de 1 m.
    v6_mats = [m for m in mats if m['sh'] == 'ksMultilayer_fresnel_nm']
    v6_prohibidos = [m['name'] for m in mats
                     if m['sh'] in ('ksMultilayer_fancy', 'ksMultilayer_nm4')]
    v6_mask = sorted(n for n in tex if n.startswith('mk_') and n.endswith('.dds'))
    v6_det = sorted(n for n in tex if n.startswith('ml_det_') or n.startswith('ml_t_'))
    v6_capas = [f'ml_t_{c}.dds' for c in 'RGBA']
    v6_ok = (completa and bool(v6_mats) and not v6_prohibidos and
             bool(v6_mask) and bool(v6_det) and 'ml_mask.dds' in tex and
             all(capa in tex for capa in v6_capas))
    report = {
        'zip': str(args.zip), 'track': args.track, 'lectura_completa': completa,
        'v6': {'ok': v6_ok, 'materiales_multicapa': len(v6_mats),
               'shaders_prohibidos': v6_prohibidos, 'mascaras': v6_mask,
               'detalles': v6_det, 'capas_rgba': v6_capas,
               'capas_presentes': all(capa in tex for capa in v6_capas),
               'ml_mask': 'ml_mask.dds' in tex,
               'texturas': len(tex), 'materiales': len(mats), 'mallas': len(meshes)},
        'texturas_total': len(tex), 'texturas_clave': rg,
        'copias_byte_identica_de_v3': copias_v3,
        'cambiadas_vs_v3': cambiadas,
        'materiales_calzada_cuneta': road_mats,
        'sidevis_mallas': len(sidevis), 'sidevis_normales_nulas': nulas,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'texturas_clave={len(rg)} copias_v3={len(copias_v3)} cambiadas={len(cambiadas)} sidevis={len(sidevis)} normales_nulas={nulas} lectura_completa={completa} v6_ok={v6_ok} v6_mats={len(v6_mats)} mascaras={len(v6_mask)}')
    for n in sorted(rg):
        print(' ', n, rg[n]['sha256'][:16])
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
