"""PHASE41-B: lee un KN5 exportado y responde, con la MISMA regla que Assetto Corsa, qué toca cada rueda.

Regla del motor (rustyAC, docs/map/track_surface.md §5.2–5.3, lectura de acs.exe; ver PHASE41/DIAGNOSTICO_FISICA.md §1):
  · es física toda malla cuyo nombre empieza con un número distinto de 0 (se vea o no: el cargador no mira «renderable»);
  · la superficie es la única KEY de surfaces.ini contenida en el nombre en mayúsculas (0 o 2+ coincidencias = superficie sin nombre, agarre 1);
  · cada rueda tira UN rayo vertical desde 2 m arriba del centro: entre mallas gana el punto más alto.
Sin dependencias fuera de numpy. No abre AC."""
from __future__ import annotations

import math
import re
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np

KEYS_SISTEMA = ('ROAD', 'GRASS', 'KERB', 'SAND')


def leer_kn5(d: bytes):
    """[(nombre, material, vértices (n×11 float32: pos, normal, uv, tangente), índices (m×3), visible)]"""
    p = 6
    if d[:6] != b'sc6969':
        raise ValueError('no es un KN5')

    def i4():
        nonlocal p
        v = struct.unpack_from('<i', d, p)[0]
        p += 4
        return v

    def s():
        nonlocal p
        n = i4()
        v = d[p:p + n].decode('utf8', 'replace')
        p += n
        return v
    if i4() > 5:
        p += 4
    for _ in range(i4()):
        i4(); s()
        p += 4 + struct.unpack_from('<I', d, p)[0]
    mats = []
    for _ in range(i4()):
        nm = s(); s(); p += 6
        for _ in range(i4()):
            s(); p += 40
        for _ in range(i4()):
            s(); i4(); s()
        mats.append(nm)
    out = []

    def nodo():
        nonlocal p
        cls = i4(); nm = s(); nh = i4(); p += 1
        if cls == 1:
            p += 64
        else:
            vis = d[p + 1]; p += 3
            nv = i4(); vb = np.frombuffer(d, '<f4', nv * 11, p).reshape(nv, 11); p += nv * 44
            ni = i4(); ix = np.frombuffer(d, '<u2', ni, p).reshape(-1, 3); p += ni * 2
            mid = i4(); p += 4 + 8 + 12 + 4
            p += 1
            out.append((nm, mats[mid], vb, ix, bool(vis)))
        for _ in range(nh):
            nodo()
    nodo()
    if p != len(d):
        raise ValueError('lectura incompleta del KN5')
    return out


def leer_surfaces(txt: str) -> dict:
    S = {}
    for b in re.split(r'(?m)^\[', txt):
        if not b.startswith('SURFACE_'):
            continue
        q = dict(re.findall(r'(?m)^([A-Z_]+)=([^\r\n;]*)', b))
        if q.get('KEY'):
            S[q['KEY'].strip()] = {k: v.strip() for k, v in q.items()}
    return S


def clave_de(nombre: str, keys) -> str | None:
    """KEY que AC le asigna a la malla; None = no física; '' = física sin superficie (0 o varias coincidencias)."""
    m = re.match(r'^(\d+)', nombre)
    if not m or int(m.group(1)) == 0:
        return None
    N = nombre.upper()
    c = [k for k in {*keys, *KEYS_SISTEMA, 'WALL'} if k in N]
    return c[0] if len(c) == 1 else ''


class Suelo:
    """Rayo vertical contra un conjunto de triángulos (coordenadas de AC: X, Y arriba, Z)."""

    def __init__(self, mallas, celda=2.0):
        T, E = [], []
        self.etiquetas = []
        for et, vb, ix in mallas:
            if not len(ix):
                continue
            T.append(vb[:, :3].astype(np.float64)[ix])
            E.append(np.full(len(ix), len(self.etiquetas)))
            self.etiquetas.append(et)
        self.T = np.concatenate(T) if T else np.zeros((0, 3, 3))
        self.E = np.concatenate(E) if E else np.zeros(0, int)
        self.c = celda
        self.g = defaultdict(list)
        if len(self.T):
            a = np.floor(self.T[:, :, [0, 2]].min(1) / celda).astype(int)
            b = np.floor(self.T[:, :, [0, 2]].max(1) / celda).astype(int)
            for i in range(len(self.T)):
                for x in range(a[i, 0], b[i, 0] + 1):
                    for z in range(a[i, 1], b[i, 1] + 1):
                        self.g[(x, z)].append(i)
            self.g = {k: np.array(v) for k, v in self.g.items()}

    def golpes(self, x, z):
        """[(altura, etiqueta)] de arriba hacia abajo"""
        I = self.g.get((math.floor(x / self.c), math.floor(z / self.c)))
        if I is None:
            return []
        t = self.T[I]
        A, B, C = t[:, 0], t[:, 1], t[:, 2]
        d = (B[:, 0] - A[:, 0]) * (C[:, 2] - A[:, 2]) - (C[:, 0] - A[:, 0]) * (B[:, 2] - A[:, 2])
        with np.errstate(divide='ignore', invalid='ignore'):
            u = ((x - A[:, 0]) * (C[:, 2] - A[:, 2]) - (C[:, 0] - A[:, 0]) * (z - A[:, 2])) / d
            v = ((B[:, 0] - A[:, 0]) * (z - A[:, 2]) - (x - A[:, 0]) * (B[:, 2] - A[:, 2])) / d
        ok = (np.abs(d) > 1e-10) & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        h = A[ok, 1] + u[ok] * (B[ok, 1] - A[ok, 1]) + v[ok] * (C[ok, 1] - A[ok, 1])
        r = [(float(q), self.etiquetas[e]) for q, e in zip(h, self.E[I[ok]])]
        r.sort(key=lambda q: -q[0])
        return r


def abrir_pista(ruta):
    """ruta: ZIP exportado o carpeta de la pista → (mallas, surfaces, texto de charcos.lua o None)"""
    ruta = Path(ruta)
    if ruta.is_dir():
        fs = {str(p.relative_to(ruta)).replace('\\', '/'): p for p in ruta.rglob('*') if p.is_file()}
        leer = lambda n: fs[n].read_bytes()
        nombres = list(fs)
    else:
        import zipfile
        z = zipfile.ZipFile(ruta)
        nombres, leer = z.namelist(), z.read
    ini = sorted((n for n in nombres if n.endswith('data/surfaces.ini')), key=len)
    if not ini:
        raise SystemExit(f'{ruta}: sin data/surfaces.ini')
    # la carpeta de la pista es la del surfaces.ini más corto (con trazados: ida/data/…)
    base = re.sub(r'(ida/|vuelta/)?data/surfaces\.ini$', '', ini[0])
    mallas = []
    for n in nombres:
        if n.startswith(base) and n.endswith('.kn5') and '/' not in n[len(base):]:
            mallas += leer_kn5(leer(n))
    lua = base + 'extension/charcos.lua'
    return mallas, leer_surfaces(leer(ini[0]).decode('utf8', 'replace')), leer(lua).decode('utf8') if lua in nombres else None


def charcos_de(lua: str | None) -> np.ndarray:
    """filas [tipo, X, Y, Z, radio, hondura] de la tabla DATOS de charcos.lua"""
    i = (lua or '').find('local DATOS = '); j = (lua or '').find('local HASH', i)
    v = [float(x) for f in re.findall(r'(?m)^  (-?\d[^\n]*),$', lua[i:j]) for x in f.split(',')] if i >= 0 else []
    return np.array(v).reshape(-1, 6)
