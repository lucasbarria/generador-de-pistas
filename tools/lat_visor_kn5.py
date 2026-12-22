#!/usr/bin/env python3
"""LAT-ITER2 · visor aproximado de un KN5 exportado (comparar antes/después con la MISMA cámara que las capturas de AC).

NO es Assetto Corsa: arma la escena con las mallas y texturas REALES del .kn5 (lo que llega a AC) alrededor de una cámara de
`vistas_banquina2.json` (mismo cálculo que tools/pipeline/ac_apps/rg_cam_views: auto en AC_START_0, adelante = eje Z del nodo,
derecha = eje X) y la dibuja en Chrome con una luz simple: color = textura × (ksAmbient·AMB + ksDiffuse·max(0, N·L)·SOL), alfa
recortado (ksAlphaRef) o mezclado (calcos fade_*), LOD por distancia al centro de la malla como AC. AMB/SOL se ajustaron con las
capturas reales de lat_v1 (ver evidencias/optimizacion_laterales/ITERACION_2.md). Sin GrassFX, sin sombras, sin bruma.

uso: lat_visor_kn5.py escena PISTA.kn5 LAYOUT_ida.kn5 VISTAS.json VISTA SALIDA_DIR [--radio 140]
     → SALIDA_DIR/escena_<VISTA>.js (datos) + texturas PNG; ver.html?e=<VISTA> las dibuja.
"""
import argparse
import base64
import io
import json
import math
import os
import struct
import sys

import numpy as np


def leer(path, con_tex=None):
    """KN5 completo: texturas (bytes, solo las pedidas), materiales, mallas con pos/normal/uv/índices; nodos con matriz."""
    b = open(path, 'rb').read(); p = 6

    def i32():
        nonlocal p; v = struct.unpack_from('<i', b, p)[0]; p += 4; return v

    def s():
        nonlocal p; n = i32(); v = b[p:p + n].decode('utf8', 'replace'); p += n; return v
    if i32() > 5: i32()
    tex = {}
    for _ in range(i32()):
        i32(); nm = s(); n = i32()
        if con_tex is None or nm in con_tex: tex[nm] = b[p:p + n]
        p += n
    mats = []
    for _ in range(i32()):
        nm = s(); sh = s(); p += 2; i32(); props = {}
        for _ in range(i32()):
            k = s(); props[k] = struct.unpack_from('<f', b, p)[0]; p += 40
        slots = {}
        for _ in range(i32()):
            sn = s(); i32(); slots[sn] = s()
        mats.append({'nombre': nm, 'shader': sh, 'props': props, 'tex': slots})
    mallas, nodos = [], {}

    def nodo():
        nonlocal p
        t = i32(); nm = s(); nch = i32(); p += 1
        if t == 1:
            nodos[nm] = struct.unpack_from('<16f', b, p); p += 64
        elif t == 2:
            cast, vis, transp = b[p], b[p + 1], b[p + 2]; p += 3
            nv = i32(); vb = np.frombuffer(b, dtype='<f4', count=nv * 11, offset=p).reshape(nv, 11); p += nv * 44
            ni = i32(); idx = np.frombuffer(b, dtype='<u2', count=ni, offset=p).reshape(-1, 3); p += ni * 2
            mid = i32(); i32(); lod = struct.unpack_from('<2f', b, p); p += 8; c = struct.unpack_from('<4f', b, p); p += 16; p += 1
            mallas.append({'nombre': nm, 'mat': mid, 'vis': vis, 'transp': transp, 'lod': lod, 'centro': np.array(c[:3]), 'radio': c[3], 'vb': vb, 'f': idx})
        else:
            raise ValueError('nodo tipo %d' % t)
        for _ in range(nch): nodo()
    nodo()
    return tex, mats, mallas, nodos


def camara(nodos, v):
    M = nodos['AC_START_0']; pos = np.array(M[12:15]); f = np.array([M[8], 0.0, M[10]]); f /= np.linalg.norm(f)
    r = np.array([f[2], 0.0, -f[0]])
    o = v['overrides']; cam = pos + f * o.get('ahead_m', 0) + r * o.get('right_m', 0) + np.array([0, o.get('height_m', 1.5), 0])
    tgt = cam + f * o.get('look_ahead_m', 1) + r * o.get('look_right_m', 0) - np.array([0, o.get('look_down_m', 0.5), 0])
    return cam, tgt, o.get('fov', 60)


def png_de_dds(data, lado_max=1024):
    from PIL import Image
    im = Image.open(io.BytesIO(data)); im.load(); im = im.convert('RGBA')
    if max(im.size) > lado_max:
        k = lado_max / max(im.size); im = im.resize((max(4, int(im.size[0] * k)), max(4, int(im.size[1] * k))), Image.LANCZOS)
    out = io.BytesIO(); im.save(out, 'PNG'); return out.getvalue()


def escena(a):
    vistas = json.load(open(a.vistas, encoding='utf8')); v = vistas[a.vista]
    _, _, _, nodos = leer(a.layout, con_tex=set())
    cam, tgt, fov = camara(nodos, v)
    tex, mats, mallas, _ = leer(a.kn5)
    R = a.radio; partes, usadas = [], set(); bins = []
    for m in mallas:
        if not m['vis'] or m['nombre'].startswith('AC_'): continue
        dc = float(np.linalg.norm(m['centro'] - cam))
        if dc - m['radio'] > R: continue
        lin, lout = m['lod']
        if lout > 0 and (dc > lout or dc < lin): continue  # AC: distancia al centro de la malla
        P = m['vb'][:, 0:3]; f = m['f'].astype(np.int64)
        cerca = np.linalg.norm(P - cam, axis=1) < R
        f = f[cerca[f].any(1)]
        if not len(f): continue
        usa = np.unique(f); remap = np.full(len(P), -1, np.int64); remap[usa] = np.arange(len(usa))
        vb = m['vb'][usa].astype('<f4').copy(); vb[:, 0:3] -= cam.astype('<f4')
        mt = mats[m['mat']]; td = mt['tex'].get('txDiffuse')
        if td: usadas.add(td)
        partes.append({'n': m['nombre'], 'mat': mt['nombre'], 'sh': mt['shader'], 'amb': mt['props'].get('ksAmbient', 0.3), 'dif': mt['props'].get('ksDiffuse', 0.4),
                       'aref': mt['props'].get('ksAlphaRef', 0), 'transp': int(m['transp']), 'tex': td, 'nv': len(usa), 'ni': int(f.size)})
        bins.append(vb.tobytes()); bins.append(remap[f].astype('<u4').tobytes())
    os.makedirs(a.salida, exist_ok=True)
    texs = {}
    for t in sorted(usadas):
        if t in tex:
            try: texs[t] = base64.b64encode(png_de_dds(tex[t])).decode()
            except Exception as e: print('textura sin leer', t, e, file=sys.stderr)
    datos = {'vista': a.vista, 'fov': fov, 'tgt': (tgt - cam).tolist(), 'partes': partes, 'tex': texs, 'bin': base64.b64encode(b''.join(bins)).decode()}
    out = os.path.join(a.salida, 'escena_%s.js' % a.vista)
    open(out, 'w').write('window.ESC=' + json.dumps(datos) + ';')
    print(json.dumps({'vista': a.vista, 'mallas': len(partes), 'tri': sum(p['ni'] for p in partes) // 3, 'texturas': len(texs), 'archivo': out}))


def main(argv):
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest='cmd', required=True)
    e = sp.add_parser('escena'); e.add_argument('kn5'); e.add_argument('layout'); e.add_argument('vistas'); e.add_argument('vista'); e.add_argument('salida')
    e.add_argument('--radio', type=float, default=140.0)
    a = ap.parse_args(argv)
    if a.cmd == 'escena': escena(a)


if __name__ == '__main__':
    main(sys.argv[1:])
