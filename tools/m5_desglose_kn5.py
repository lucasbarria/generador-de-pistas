"""M5-I6 · Desglose del peso de un KN5 (o de los KN5 de un ZIP exportado por sectores) por categoría y por distancia al camino.

Uso: python3 tools/m5_desglose_kn5.py <zip|kn5> [--km 2.6] [--json salida.json]

- Texturas: por tipo (bandas sb_*, terreno tc_*, horizonte far_*, detalle ml_*/mk_*, vegetación, calcos fade_*, resto), formato
  (DXT1/DXT5/BGRA32), bytes. Una textura con el mismo nombre en varios KN5 (sectores) se cuenta una sola vez, como en un KN5 único.
- Mallas: por tipo (camino, cunetas/banquinas, talud, terreno, costados SIDEVIS, matas 3D, gravilla visual, árboles, biblioteca,
  rocas/objetos, calcos, horizonte); vértices (44 B c/u: posición, normal, UV y tangente, formato fijo del KN5), índices (2 B c/u).
- Distancia al camino de cada vértice (en planta, al vértice más cercano de las mallas de calzada rs_*/loose): bytes de vértices
  en 0–15, 15–50, 50–150 y > 150 m. Así se ve qué parte del peso está en el corredor (nivel A, ≤ ~50 m) y qué parte afuera.
- Vértices repetidos dentro de una malla (misma posición, normal, UV y tangente): lo que ahorraría «eliminar duplicados».
- «Fijo» = no crece con el largo (texturas de materiales compartidos); «por km» = el resto, dividido por --km.
Solo lectura. Lee el KN5 con numpy (para KN5 de más de 1 GB conviene pasar el .kn5 suelto: se lee con mmap).
"""
import argparse, collections, json, mmap, re, struct, sys, zipfile

import numpy as np

BANDAS = [(0, 15), (15, 50), (50, 150), (150, 1e12)]


def cat_textura(n):
    n = n.lower()
    if n.startswith('sb_'): return 'bandas costados sb_*'
    if n.startswith('tc_'): return 'terreno color tc_*'
    if n.startswith('far_'): return 'horizonte far_*'
    if n.startswith(('ml_', 'mk_')): return 'detalle multicapa ml_/mk_'
    if n.startswith('fade_') or n in ('puddle.dds',): return 'calcos/charcos fade_*'
    if re.match(r'(tuft|tree|leaves|bark|usnea|lenga|bib_|grass|bank)', n): return 'vegetación'
    return 'suelos/rocas (loose, verge, side_c, stone...)'


def textura_crece(n):
    """True si la textura es de una pieza del recorrido (crece con el largo)."""
    return bool(re.match(r'(sb_[lr]_\d+|tc_-?\d+_-?\d+|far_|rs_\d+|mk_)', n.lower()))


def cat_malla(nombre, mat):
    if nombre.startswith('far_') or mat.startswith('far_'): return 'horizonte'
    if nombre.startswith('TREES_tufts'): return 'matas 3D (TREES_tufts)'
    if nombre.startswith('STONES_'): return 'gravilla visual (STONES_)'
    if nombre.startswith('BIB_'): return 'biblioteca (BIB_)'
    if nombre.startswith('TREES_'): return 'árboles simples (TREES_)'
    if nombre.startswith('SIDEVIS_BLEND'): return 'costados: fundido'
    if nombre.startswith('SIDEVIS'): return 'costados: bandas SIDEVIS'
    if nombre.startswith('DECAL_'): return 'calcos (DECAL_)'
    if nombre.startswith(('ROCKS_', 'OBJECTS_')): return 'rocas/objetos'
    if re.match(r'^\d', nombre):
        if mat.startswith('tc_') or mat in ('grass', 'forest'): return 'terreno (físico)'
        if mat.startswith('rs_') or mat == 'loose' and 'LOOSE' in nombre: return 'camino (físico)'
        if mat == 'side_c' or 'GRASS' in nombre: return 'talud/pasto (físico)'
        return 'cunetas/banquinas/cordón (físico)'
    return 'otros'


class KN5:
    def __init__(self, buf, nombre):
        self.b = buf; self.p = 0; self.nombre = nombre

    def i32(self):
        v = struct.unpack_from('<i', self.b, self.p)[0]; self.p += 4; return v

    def s(self):
        n = self.i32(); v = bytes(self.b[self.p:self.p + n]).decode('utf8', 'replace'); self.p += n; return v

    def leer(self):
        assert bytes(self.b[:6]) == b'sc6969'; self.p = 6
        if self.i32() > 5: self.i32()
        self.tex = []
        for _ in range(self.i32()):
            self.i32(); nm = self.s(); n = self.i32(); h = bytes(self.b[self.p:self.p + 128])
            fmt = 'no-DDS'
            if h[:4] == b'DDS ':
                fcc = h[84:88].decode('latin1'); bpp = struct.unpack_from('<I', h, 88)[0]
                fmt = fcc if fcc in ('DXT1', 'DXT3', 'DXT5') else ('BGRA32' if bpp == 32 else 'otro')
                w, hh, mips = struct.unpack_from('<I', h, 16)[0], struct.unpack_from('<I', h, 12)[0], max(1, struct.unpack_from('<I', h, 28)[0])
            else: w = hh = mips = 0
            self.tex.append({'nombre': nm, 'bytes': n, 'fmt': fmt, 'w': w, 'h': hh, 'mips': mips}); self.p += n
        self.mats = []
        for _ in range(self.i32()):
            nm = self.s(); self.s(); self.p += 6
            for _ in range(self.i32()): self.s(); self.p += 40
            for _ in range(self.i32()): self.s(); self.i32(); self.s()
            self.mats.append(nm)
        self.mallas = []; self._nodo()
        return self

    def _nodo(self):
        t = self.i32(); nm = self.s(); nch = self.i32(); self.p += 1
        if t == 1: self.p += 64
        elif t == 2:
            self.p += 3; nv = self.i32(); vb = np.frombuffer(self.b, dtype='<f4', count=nv * 11, offset=self.p).reshape(nv, 11); self.p += nv * 44
            ni = self.i32(); self.p += ni * 2; mid = self.i32(); self.p += 29
            self.mallas.append({'nombre': nm, 'mat': self.mats[mid], 'nv': nv, 'ni': ni, 'vb': vb})
        else: raise ValueError('nodo tipo %d' % t)
        for _ in range(nch): self._nodo()


def fuentes(path):
    if path.endswith('.zip'):
        z = zipfile.ZipFile(path)
        for n in sorted(i for i in z.namelist() if i.endswith('.kn5')): yield n, z.read(n)
    else:
        f = open(path, 'rb'); yield path, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)


def desglose(path, km=None, distancias=True):
    from scipy.spatial import cKDTree
    texs = {}; kn5_bytes = 0; mallas_cat = collections.defaultdict(lambda: {'mallas': 0, 'vertices': 0, 'indices': 0, 'dup': 0, 'bandas': [0] * len(BANDAS)})
    datos = []
    for nombre, buf in fuentes(path):
        kn5_bytes += len(buf); k = KN5(buf, nombre).leer()
        for t in k.tex:
            if t['nombre'] not in texs or (texs[t['nombre']]['bytes'] < t['bytes']): texs[t['nombre']] = t  # el testigo 4x4 de un sector no tapa la textura real
        datos.append(k)
    camino = [m['vb'][:, [0, 2]] for k in datos for m in k.mallas if m['mat'].startswith('rs_') or (re.match(r'^\d', m['nombre']) and 'LOOSE' in m['nombre'])]
    arbol = cKDTree(np.concatenate(camino)[::3]) if (distancias and camino) else None
    for k in datos:
        for m in k.mallas:
            c = mallas_cat[cat_malla(m['nombre'], m['mat'])]; c['mallas'] += 1; c['vertices'] += m['nv']; c['indices'] += m['ni']
            vb = m['vb']
            c['dup'] += m['nv'] - len(np.unique(np.ascontiguousarray(vb).view(np.dtype((np.void, 44)))))
            if arbol is not None and m['nv']:
                d, _ = arbol.query(vb[:, [0, 2]], k=1)
                ib = m['ni'] * 2 / m['nv']  # bytes de índice repartidos por vértice
                for j, (a, b) in enumerate(BANDAS): c['bandas'][j] += int(((d >= a) & (d < b)).sum() * (44 + ib))
            m['vb'] = None
    tex_cat = collections.defaultdict(lambda: {'n': 0, 'bytes': 0, 'fijo': 0, 'crece': 0, 'formatos': collections.Counter(), 'ejemplo': ''})
    for t in texs.values():
        c = tex_cat[cat_textura(t['nombre'])]; c['n'] += 1; c['bytes'] += t['bytes']; c['formatos'][t['fmt']] += t['bytes']
        c['crece' if textura_crece(t['nombre']) else 'fijo'] += t['bytes']
        if not c['ejemplo'] or t['bytes'] > c['_max']: c['ejemplo'] = '%s %dx%d %s mips %d' % (t['nombre'], t['w'], t['h'], t['fmt'], t['mips']); c['_max'] = t['bytes']
    tex_total = sum(t['bytes'] for t in texs.values())
    geo_total = sum(c['vertices'] * 44 + c['indices'] * 2 for c in mallas_cat.values())
    total = tex_total + geo_total
    MB = 1e6
    out = {'archivo': path, 'km': km, 'kn5_bytes_archivos': kn5_bytes, 'total_como_kn5_unico': total, 'texturas_bytes': tex_total, 'geometria_bytes': geo_total,
           'bytes_por_vertice': 44, 'bytes_por_indice': 2, 'texturas': {}, 'mallas': {}, 'bandas_m': BANDAS[:-1] + [(150, None)]}
    fijo = 0
    for n, c in sorted(tex_cat.items(), key=lambda x: -x[1]['bytes']):
        c.pop('_max', None); fijo += c['fijo']
        out['texturas'][n] = {**c, 'formatos': dict(c['formatos']), 'MB': round(c['bytes'] / MB, 1), 'pct': round(100 * c['bytes'] / total, 1),
                              'MB_km_crece': round(c['crece'] / MB / km, 1) if km else None}
    for n, c in sorted(mallas_cat.items(), key=lambda x: -(x[1]['vertices'] * 44 + x[1]['indices'] * 2)):
        b = c['vertices'] * 44 + c['indices'] * 2
        out['mallas'][n] = {**c, 'MB': round(b / MB, 1), 'MB_vertices': round(c['vertices'] * 44 / MB, 1), 'MB_indices': round(c['indices'] * 2 / MB, 1),
                            'pct': round(100 * b / total, 1), 'MB_km': round(b / MB / km, 1) if km else None, 'MB_dup': round(c['dup'] * 44 / MB, 2),
                            'MB_por_distancia': [round(x / MB, 1) for x in c['bandas']]}
    out['fijo_bytes'] = fijo; out['crece_bytes'] = total - fijo
    if km: out['MB_km_crece'] = round((total - fijo) / MB / km, 1); out['MB_km_total'] = round(total / MB / km, 1)
    return out


def tabla(o):
    MB = 1e6; L = []
    L.append('Total como KN5 único: %.1f MB (texturas %.1f · geometría %.1f) · fijo %.1f MB · crece %.1f MB%s' % (
        o['total_como_kn5_unico'] / MB, o['texturas_bytes'] / MB, o['geometria_bytes'] / MB, o['fijo_bytes'] / MB, o['crece_bytes'] / MB,
        (' = %.1f MB/km' % o['MB_km_crece']) if o.get('km') else ''))
    L.append('| Texturas | n | MB | %% | MB/km (crece) | formatos (MB) | mayor |')
    L.append('|---|---|---|---|---|---|---|')
    for n, c in o['texturas'].items():
        L.append('| %s | %d | %.1f | %.1f | %s | %s | %s |' % (n, c['n'], c['MB'], c['pct'], c['MB_km_crece'], ', '.join('%s %.1f' % (f, b / MB) for f, b in c['formatos'].items()), c['ejemplo']))
    L.append('| Mallas | mallas | vértices | MB (vért.+índ.) | %% | MB/km | MB por distancia al camino 0–15/15–50/50–150/>150 m | MB duplicados |')
    L.append('|---|---|---|---|---|---|---|---|')
    for n, c in o['mallas'].items():
        L.append('| %s | %d | %d | %.1f (%.1f+%.1f) | %.1f | %s | %s | %.2f |' % (n, c['mallas'], c['vertices'], c['MB'], c['MB_vertices'], c['MB_indices'], c['pct'], c['MB_km'], ' / '.join(map(str, c['MB_por_distancia'])), c['MB_dup']))
    return '\n'.join(L)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('ruta'); ap.add_argument('--km', type=float); ap.add_argument('--json'); ap.add_argument('--sin-distancias', action='store_true')
    a = ap.parse_args(); o = desglose(a.ruta, a.km, not a.sin_distancias)
    if a.json: json.dump(o, open(a.json, 'w', encoding='utf8'), ensure_ascii=False, indent=1, default=str)
    print(tabla(o))
