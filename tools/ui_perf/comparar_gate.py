"""Compuerta ZIP de Tarea D: compara dos exports por CONTENIDO funcional.

Uso:
  python tools/ui_perf/comparar_gate.py --base A.zip --cand B.zip --out gate.json \
      [--base-track NAME --cand-track NAME]

Comprueba, sin abrir AC ni tocar nada:
1. Mismo conjunto de entradas ZIP (nombre + bytes), con sha256 de cada contenido.
2. KN5: mismo conjunto de texturas, mismos materiales (shader + mapas), mismas
   mallas (nombre, material, número de vértices, hash de vértices e índices y
   normales nulas). Es decir: geometría, superficies y texturas idénticas.
3. fast_lane.ai / data/surfaces.ini / ui_track.json idénticos por sha256.

Tolerancia documentada (RUIDO_RASTER): el pintado procedural usa canvas2D +
SwiftShader y entre dos exports del MISMO bundle se observaron 3 bytes distintos
en ml_det_road.dds y 1 byte en ml_det_side.dds (máx. delta 32) — verificado
también entre v4b y base, ambos del bundle viejo. Se acepta esa diferencia como
ruido de rasterización SOLO si: mismos nombres de textura, mismo tamaño de blob,
mismo header DDS de 128 bytes, <= 16 bytes distintos y delta <= 128 (ampliable
tras repetir exports: 1 byte aislado con delta 128). Cualquier cambio real de
textura (miles de bytes) sigue fallando la compuerta.

Los hashes del ZIP crudo NO se usan como compuerta: el contenedor cambia por
timestamps/compresión. Se compara el contenido descomprimido de cada entrada.

Se excluye `ui/preview.png` de la comparación funcional: es un artefacto del
viewport (Nivel 1 punto 2 limita sus texturas a 512 px), no una textura del KN5.
El delta de ruido raster se amplió a 128 tras repetir exports: apareció 1 byte
aislado con delta 128 en `ml_det_side.dds`; sigue siendo como máximo 16 bytes y
nunca un cambio real de textura (miles de bytes).

No escribe nada fuera de --out. No modifica ningún ZIP.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import struct
import sys
import zipfile
from pathlib import Path


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def parse_kn5(d: bytes):
    """Parser KN5 con hash de buffers de geometría (basado en verificar_texturas_kn5.py)."""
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

    if d[:6] != b'sc6969':
        raise ValueError('KN5 sin mágica sc6969')
    p = 6
    ver = rd('i')
    if ver > 5:
        rd('i')
    tex = {}
    tex_raw = {}
    for _ in range(rd('i')):
        rd('i')
        name = s()
        ln = rd('I')
        blob = d[p:p + ln]
        p += ln
        tex[name] = sha(blob)
        tex_raw[name] = blob
    mats = []
    for _ in range(rd('i')):
        name, sh = s(), s()
        rd('B'); rd('?'); rd('i')
        for _ in range(rd('i')):
            s(); rd('f'); rd('9f')
        maps = [(s(), rd('i'), s()) for _ in range(rd('i'))]
        mats.append({'name': name, 'sh': sh, 'maps': [[a, b, c] for a, b, c in maps]})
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
            vb = d[p:p + nv * 44]
            p += nv * 44
            ni = rd('I')
            ib = d[p:p + ni * 2]
            p += ni * 2
            mid, layer = rd('2I')
            rd('2f'); rd('3f'); rd('f'); rd('?')
            nbad = 0
            values = struct.unpack('<%df' % (nv * 11), vb) if nv else ()
            for i in range(nv):
                nx, ny, nz = values[i * 11 + 3:i * 11 + 6]
                if math.hypot(nx, ny, nz) < 0.5:
                    nbad += 1
            meshes.append({'name': name, 'nv': nv, 'ni': ni,
                           'mat': mats[mid]['name'] if mid < len(mats) else None,
                           'layer': layer, 'v_hash': sha(vb), 'i_hash': sha(ib),
                           'normales_nulas': nbad})
        for _ in range(nch):
            node()

    node()
    return {'version': ver, 'texturas': tex, 'tex_raw': tex_raw, 'materiales': mats,
            'mallas': meshes, 'lectura_completa': p == len(d)}


def ruido_raster(a: bytes, b: bytes):
    """¿Es solo ruido de rasterización canvas2D/SwiftShader? Devuelve detalle o None."""
    if len(a) != len(b) or a[:128] != b[:128]:
        return None
    offs = [i for i in range(len(a)) if a[i] != b[i]]
    if not offs or len(offs) > 16:
        return None
    delta = max(abs(a[i] - b[i]) for i in offs)
    if delta > 128:
        return None
    return {'bytes_distintos': len(offs), 'delta_max': delta, 'offsets': offs[:16]}


def sin_raw(k):
    return {kk: vv for kk, vv in k.items() if kk != 'tex_raw'}


def norm_entrada(n: str, track: str | None) -> str:
    """Normaliza solo el prefijo content/tracks/<track>/ para comparar renombrados."""
    pref = f'content/tracks/{track}/' if track else None
    if pref and n.startswith(pref):
        rest = n[len(pref):]
        if rest == f'{track}.kn5':
            rest = '@TRACK@.kn5'
        return 'content/tracks/@TRACK@/' + rest
    return n


def entradas(z: zipfile.ZipFile, track: str | None = None):
    out = {}
    for i in z.infolist():
        n = norm_entrada(i.filename, track)
        if n.endswith('/ui/preview.png'):
            continue  # artefacto del viewport, no del KN5 (ver cabecera)
        out[n] = (i.file_size, sha(z.read(i.filename)))
    return out


def kn5_de(z: zipfile.ZipFile, track: str | None):
    nombres = [n for n in z.namelist() if n.lower().endswith('.kn5')]
    if track:
        esperado = f'content/tracks/{track}/{track}.kn5'
        if esperado not in nombres:
            raise ValueError(f'No está {esperado} en el ZIP')
        nombres = [esperado]
    if len(nombres) != 1:
        raise ValueError(f'Se esperaba un KN5, hay {len(nombres)}: {nombres}')
    return nombres[0], parse_kn5(z.read(nombres[0]))


def diff_dicts(a, b, clave):
    ka, kb = set(a), set(b)
    out = []
    if ka - kb:
        out.append(f'{clave}: solo en base: {sorted(ka - kb)[:8]}')
    if kb - ka:
        out.append(f'{clave}: solo en candidato: {sorted(kb - ka)[:8]}')
    for k in sorted(ka & kb):
        if a[k] != b[k]:
            if isinstance(a[k], dict) and isinstance(b[k], dict):
                for sub in sorted(set(a[k]) | set(b[k])):
                    if a[k].get(sub) != b[k].get(sub):
                        out.append(f'{clave}[{k}].{sub}: {str(a[k].get(sub))[:60]} != {str(b[k].get(sub))[:60]}')
            else:
                out.append(f'{clave}[{k}]: {str(a[k])[:60]} != {str(b[k])[:60]}')
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', type=Path, required=True)
    ap.add_argument('--cand', type=Path, required=True)
    ap.add_argument('--base-track')
    ap.add_argument('--cand-track')
    ap.add_argument('--out', type=Path, required=True)
    args = ap.parse_args()

    reasons = []
    with zipfile.ZipFile(args.base) as zb, zipfile.ZipFile(args.cand) as zc:
        eb, ec = entradas(zb, args.base_track), entradas(zc, args.cand_track)
        reasons += diff_dicts(eb, ec, 'zip')
        try:
            nb, kb = kn5_de(zb, args.base_track)
            nc, kc = kn5_de(zc, args.cand_track)
        except ValueError as e:
            print('ERROR:', e, file=sys.stderr)
            return 2
        reasons += diff_dicts(sin_raw(kb), sin_raw(kc), 'kn5')
        if not kb['lectura_completa'] or not kc['lectura_completa']:
            reasons.append('KN5 no se leyó completamente')

    # Tolerancia RUIDO_RASTER: solo para texturas del KN5, con límites estrictos.
    tolerado = []
    filtradas = []
    for r in reasons:
        if r.startswith('kn5[texturas].'):
            nombre = r[len('kn5[texturas].'):].split(':')[0]
            det = ruido_raster(kb['tex_raw'].get(nombre, b''), kc['tex_raw'].get(nombre, b''))
            if det:
                tolerado.append({'textura': nombre, **det})
                continue
        filtradas.append(r)
    # Si el KN5 quedó funcionalmente igual, el hash del archivo dentro del ZIP
    # deja de ser una razón (el ruido de rasterización cambia ese hash).
    if not any(r.startswith('kn5') for r in filtradas):
        filtradas = [r for r in filtradas if not (r.startswith('zip[') and '.kn5]' in r)]
    reasons = filtradas

    # Resumen legible, independientemente de que pase o falle.
    resumen = {
        'base': str(args.base), 'candidato': str(args.cand),
        'kn5_base': sin_raw(kb), 'kn5_candidato': sin_raw(kc),
        'entradas': len(eb), 'texturas': len(kb['texturas']),
        'materiales': len(kb['materiales']), 'mallas': len(kb['mallas']),
        'tolerancia_ruido_raster': {'max_bytes': 16, 'max_delta': 128, 'header_identico': True, 'preview_excluido': True},
        'diferencias_toleradas': tolerado,
        'ok': not reasons, 'reasons': reasons[:200],
        'total_reasons': len(reasons),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(resumen, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"ok={resumen['ok']} reasons={len(reasons)} toleradas={len(tolerado)} entradas={len(eb)} "
          f"texturas={resumen['texturas']} materiales={resumen['materiales']} mallas={resumen['mallas']}")
    for t in tolerado:
        print(' ~ ruido raster:', t['textura'], t['bytes_distintos'], 'bytes, delta', t['delta_max'])
    for r in reasons[:20]:
        print(' -', r)
    return 0 if resumen['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
