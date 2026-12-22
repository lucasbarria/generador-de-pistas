"""Auditoría de laterales (fase A) · medición detallada de KN5, de a un archivo por vez (para pistas por sectores grandes con poco disco).

Uso:
  python3 tools/laterales_medir_kn5.py medir <archivo.kn5> --json salida.json     # un KN5 -> JSON (mallas, materiales, texturas)
  python3 tools/laterales_medir_kn5.py juntar a.json b.json ... --km 10.08 [--md salida.md]

Solo lectura. Diferencias con m5_desglose_kn5.py:
- lee materiales completos (shader, blend, alphaTest, texturas por slot) y los campos de cada malla que hoy se saltean:
  castShadows/visible/transparent, layer, lodIn/lodOut (distancia de visibilidad), esfera envolvente;
- hash de cada textura (detecta duplicados reales con distinto nombre y repetidos entre KN5);
- no necesita tener todos los KN5 a la vez: cada uno se mide suelto y después se juntan los JSON.
Unidades: MB = 1e6 bytes, MiB = 2**20. Vértice KN5 = 44 B, índice = 2 B, triángulos = índices / 3.
La distancia al camino se mide contra las mallas de calzada (rs_* / *LOOSE*) del MISMO KN5 (en un sector, su propio tramo).
"""
import argparse, collections, hashlib, json, mmap, re, struct, sys

import numpy as np

BANDAS = [(0, 15), (15, 50), (50, 150), (150, 1e12)]


class KN5:
    def __init__(self, buf):
        self.b = buf; self.p = 0

    def i32(self):
        v = struct.unpack_from('<i', self.b, self.p)[0]; self.p += 4; return v

    def f32(self, n=1):
        v = struct.unpack_from('<%df' % n, self.b, self.p); self.p += 4 * n; return v if n > 1 else v[0]

    def u8(self):
        v = self.b[self.p]; self.p += 1; return v

    def s(self):
        n = self.i32(); v = bytes(self.b[self.p:self.p + n]).decode('utf8', 'replace'); self.p += n; return v

    def leer(self):
        assert bytes(self.b[:6]) == b'sc6969'; self.p = 6
        if self.i32() > 5: self.i32()
        self.tex = []
        for _ in range(self.i32()):
            self.i32(); nm = self.s(); n = self.i32(); h = bytes(self.b[self.p:self.p + 128])
            fmt = 'no-DDS'; w = hh = mips = 0
            if h[:4] == b'DDS ':
                fcc = h[84:88].decode('latin1'); bpp = struct.unpack_from('<I', h, 88)[0]
                fmt = fcc if fcc in ('DXT1', 'DXT3', 'DXT5', 'ATI2', 'BC5U', 'DX10') else ('BGRA32' if bpp == 32 else ('RGB24' if bpp == 24 else 'otro'))
                w, hh, mips = struct.unpack_from('<I', h, 16)[0], struct.unpack_from('<I', h, 12)[0], struct.unpack_from('<I', h, 28)[0]
            elif h[:4] == b'\x89PNG': fmt = 'PNG'
            md5 = hashlib.md5(self.b[self.p:self.p + n]).hexdigest()
            self.tex.append({'nombre': nm, 'bytes': n, 'fmt': fmt, 'w': w, 'h': hh, 'mips': mips, 'md5': md5}); self.p += n
        self.mats = []
        for _ in range(self.i32()):
            nm = self.s(); sh = self.s(); blend = self.u8(); atest = self.u8(); depth = self.i32()
            props = {}
            for _ in range(self.i32()):
                pn = self.s(); props[pn] = round(self.f32(), 4); self.p += 36
            slots = {}
            for _ in range(self.i32()):
                sn = self.s(); self.i32(); slots[sn] = self.s()
            self.mats.append({'nombre': nm, 'shader': sh, 'blend': blend, 'alphaTest': atest, 'depth': depth, 'props': props, 'tex': slots})
        self.mallas = []; self.dummies = 0; self._nodo(None)
        return self

    def _nodo(self, padre):
        t = self.i32(); nm = self.s(); nch = self.i32(); self.p += 1  # active
        if t == 1:
            self.p += 64; self.dummies += 1
        elif t == 2:
            cast, vis, transp = self.u8(), self.u8(), self.u8()
            nv = self.i32(); vb = np.frombuffer(self.b, dtype='<f4', count=nv * 11, offset=self.p).reshape(nv, 11); self.p += nv * 44
            ni = self.i32(); self.p += ni * 2
            mid = self.i32(); layer = self.i32(); lod_in = self.f32(); lod_out = self.f32(); bc = self.f32(3); br = self.f32(); rend = self.u8()
            self.mallas.append({'nombre': nm, 'padre': padre, 'mat': self.mats[mid]['nombre'], 'nv': nv, 'ni': ni, 'cast': cast, 'vis': vis,
                                'transp': transp, 'layer': layer, 'lodIn': round(lod_in, 2), 'lodOut': round(lod_out, 2), 'radio': round(br, 2),
                                'centro': [round(x, 1) for x in bc], 'rend': rend, 'vb': vb})
        else: raise ValueError('nodo tipo %d' % t)
        for _ in range(nch): self._nodo(nm if t == 1 else padre)


MAT_CALZADA = ('mud', 'clay', 'snow', 'ice', 'wet', 'asphalt', 'gravel', 'road', 'powder')


def es_camino(m):
    """Calzada física: malla con nombre de superficie (#KEY) y material del piso del camino (rs_* en seco; mud/clay/snow/ice… en la
    versión con barro). Ojo: #LOOSE/#GRAVEL/#CLAY con material 'stone' son PIEDRAS físicas, y #BLOOSE/#DSLOPE 'loose' es la banquina."""
    return bool(re.match(r'^\d', m['nombre'])) and (m['mat'].startswith('rs_') or m['mat'] in MAT_CALZADA)


def medir(path, camino_npy=None, guardar_camino=None):
    """camino_npy: puntos XZ de la calzada de TODA la pista (los KN5 por partes no traen su propio tramo de camino)."""
    from scipy.spatial import cKDTree
    f = open(path, 'rb'); buf = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    k = KN5(buf).leer()
    camino = [m['vb'][:, [0, 2]] for m in k.mallas if es_camino(m)]
    if guardar_camino is not None:
        np.save(guardar_camino, np.concatenate(camino)[::4].astype('f4') if camino else np.zeros((0, 2), 'f4'))
    if camino_npy:
        camino = [np.load(x) for x in camino_npy]; camino = [c for c in camino if len(c)]
    arbol = cKDTree(np.concatenate(camino)) if camino else None
    mallas = []
    for m in k.mallas:
        vb = m.pop('vb'); r = dict(m)
        r['dup'] = int(m['nv'] - len(np.unique(np.ascontiguousarray(vb).view(np.dtype((np.void, 44)))))) if m['nv'] else 0
        if m['nv']:
            mn, mx = vb[:, :3].min(0), vb[:, :3].max(0); r['bbox'] = [round(float(x), 2) for x in (*mn, *mx)]
        r['bandas_v'] = [0] * len(BANDAS); r['dist_min'] = r['dist_med'] = None
        if arbol is not None and m['nv']:
            d, _ = arbol.query(vb[:, [0, 2]], k=1)
            r['dist_min'] = round(float(d.min()), 1); r['dist_med'] = round(float(np.median(d)), 1)
            r['bandas_v'] = [int(((d >= a) & (d < b)).sum()) for a, b in BANDAS]
        mallas.append(r)
    return {'archivo': path, 'bytes': len(buf), 'tex': k.tex, 'mats': k.mats, 'mallas': mallas, 'dummies': k.dummies}


# ---------------- clasificación ----------------
GRUPOS = ['banquinas/cunetas', 'piedras sueltas', 'calzada', 'terreno cercano', 'huellas/transiciones', 'resto']


def cat_malla(n, mat):
    """(grupo de la tabla 4.1 de la misión, subcategoría). Nombres reales del exportador (core.js/app.js) medidos en Ruta B seca."""
    if n.startswith('far_') or mat.startswith('far') : return 'resto', 'horizonte far_terreno'
    if n.startswith('TREES_tufts'): return 'resto', 'matas 3D TREES_tufts'
    if n.startswith('STONES_C'): return 'piedras sueltas', 'cordón visual STONES_C* (lod 25)'
    if n.startswith('STONES_'): return 'piedras sueltas', 'gravilla visual STONES_<100m>[_k] (lod 40)'
    if mat == 'stone' and re.match(r'^\d', n): return 'piedras sueltas', 'piedras físicas #LOOSE/#GRAVEL… (mat stone)'
    if n.startswith(('ROCKS_', 'BIB_ROCK')) or mat in ('boulder', 'rock'): return 'piedras sueltas', 'rocas grandes ROCKS_/BIB_ROCK/#WALL'
    if n.startswith('OBJECTS_') and 'SURCO' in n: return 'huellas/transiciones', 'huellones visuales OBJECTS_*_BARRO_SURCO'
    if n.startswith('OBJECTS_AGUA') or mat.startswith('puddle'): return 'resto', 'agua/charcos visuales'
    if n.startswith('BIB_') or n.startswith(('BANNERS_', 'OBJECTS_', 'TREES_')) or mat == 'banner': return 'resto', 'objetos/biblioteca/carteles'
    if n.startswith('SIDEVIS_BLEND'): return 'huellas/transiciones', 'fundidos SIDEVIS_BLEND (fade_road)'
    if n.startswith('DECAL_') or mat.startswith('fade_'): return 'huellas/transiciones', 'calcos DECAL_*RODADA (fade_rodada)'
    if re.match(r'^SIDEVIS_[LR]_\d+__\d+', n): return 'banquinas/cunetas', 'banda visual SIDEVIS_[LR]_n__k (partida >65k vért.)'
    if n.startswith('SIDEVIS_CORDON'): return 'banquinas/cunetas', 'detalle cordón SIDEVIS_CORDON'
    if n.startswith('SIDEVIS'): return 'banquinas/cunetas', 'banda visual SIDEVIS_[LR]_n (sb_*)'
    if re.match(r'^\d', n):
        if mat.startswith('tc_') or mat in ('grass', 'forest', 'tf_pasto_ralo', 'tf_coiron', 'side_c', 'side_d', 'tf_transicion'):
            if re.search(r'(DWALL|DW)', n): return 'banquinas/cunetas', 'físico cuneta/talud (#DWALL… pasto)'
            return 'terreno cercano', 'físico terreno #GRASS (tc_*/grass)'
        if mat.startswith('rs_') or mat in MAT_CALZADA:
            if re.match(r'^\d+(MUD|CLAY|LOOSE|GRAVEL\w*|STONY\w*|SNOW|ICE|WET|ROAD|BANK)$', n) or mat.startswith('rs_'): return 'calzada', 'físico calzada (rs_* / mud, clay, snow, ice)'
        if mat.startswith('puddle'): return 'resto', 'agua/charcos visuales'
        return 'banquinas/cunetas', 'físico banquina/cuneta/cordón (#BANQ/#DBOT/#DSLOPE/#CORDON/#BLOOSE)'
    return 'resto', 'otros'


def cat_tex(n):
    """(grupo, subcategoría) de una textura por nombre."""
    n = n.lower()
    if re.match(r'(mk_)?sb_', n): return 'banquinas/cunetas', ('máscara mk_sb_*' if n.startswith('mk_') else 'bandas sb_[LR]_n (únicas por 100 m y lado)')
    if re.match(r'(ditch|verge|side_|cordon|bank|talud)', n): return 'banquinas/cunetas', 'suelos de cuneta/banquina compartidos'
    if n.startswith('tc_'): return 'terreno cercano', 'color terreno tc_* (único por tesela)'
    if n.startswith(('grass', 'tf_')): return 'terreno cercano', 'pasto/suelo compartido'
    if n.startswith('rs_') or n.startswith(('ml_', 'mk_', 'det_', 'road', 'loose', 'gravel')): return 'calzada', 'calzada rs_*/detalle ml_/mk_'
    if n.startswith('fade_'): return 'huellas/transiciones', 'calcos fade_*'
    if re.match(r'(mud|clay|snow|ice|wet|refl)', n): return 'calzada', 'piso del camino mud/clay/snow/ice (compartido)'
    if n.startswith('puddle'): return 'resto', 'agua/charcos'
    if re.match(r'(stone|rock|boulder)', n): return 'piedras sueltas', 'stone/boulder/rock'
    if n.startswith('far'): return 'resto', 'horizonte far*'
    if re.match(r'(tuft|tree|leaves|bark|usnea|lenga|bib_)', n): return 'resto', 'vegetación/biblioteca'
    return 'resto', 'otras'


def juntar(jsons, km):
    datos = [json.load(open(j, encoding='utf8')) for j in jsons]
    MB = 1e6
    # texturas: por nombre (lo que AC carga una vez si el nombre coincide? NO: cada KN5 carga las suyas) y por hash
    tex_inst = []  # cada aparición en cada KN5
    for d in datos:
        for t in d['tex']: tex_inst.append(dict(t, kn5=d['archivo']))
    por_nombre = collections.defaultdict(list); por_md5 = collections.defaultdict(list)
    for t in tex_inst: por_nombre[t['nombre']].append(t); por_md5[t['md5']].append(t)
    tex_disco = sum(t['bytes'] for t in tex_inst)
    tex_unicas = sum(v[0]['bytes'] for v in por_md5.values())
    dup_md5 = [(v[0]['bytes'], sorted({t['nombre'] for t in v}), len(v)) for v in por_md5.values() if len(v) > 1]
    cat_t = collections.defaultdict(lambda: {'n_inst': 0, 'bytes_inst': 0, 'n_unicas': 0, 'bytes_unicas': 0, 'res': collections.Counter(), 'fmt': collections.Counter(), 'sin_mips': 0})
    vistos = set()
    for t in tex_inst:
        c = cat_t[cat_tex(t['nombre'])]; c['n_inst'] += 1; c['bytes_inst'] += t['bytes']
        if t['md5'] not in vistos:
            vistos.add(t['md5']); c['n_unicas'] += 1; c['bytes_unicas'] += t['bytes']
            c['res']['%dx%d' % (t['w'], t['h'])] += 1; c['fmt'][t['fmt']] += 1
            if t['fmt'] != 'no-DDS' and t['w'] > 4 and t['mips'] <= 1: c['sin_mips'] += 1
    # mallas
    cat_m = collections.defaultdict(lambda: {'mallas': 0, 'v': 0, 'i': 0, 'dup': 0, 'bandas': [0] * 4, 'mats': set(), 'lodOut': collections.Counter(),
                                             'sombra': 0, 'transp': 0, 'prefijos': collections.Counter()})
    for d in datos:
        for m in d['mallas']:
            c = cat_m[cat_malla(m['nombre'], m['mat'])]; c['mallas'] += 1; c['v'] += m['nv']; c['i'] += m['ni']; c['dup'] += m['dup']
            for j in range(4): c['bandas'][j] += m['bandas_v'][j]
            c['mats'].add(m['mat']); c['lodOut'][m['lodOut']] += 1; c['sombra'] += m['cast']; c['transp'] += m['transp']
            c['prefijos'][re.sub(r'[\d_]+$', '', re.sub(r'^\d+', '#', m['nombre']))[:28]] += 1
    geo = sum(c['v'] * 44 + c['i'] * 2 for c in cat_m.values())
    total_disco = sum(d['bytes'] for d in datos)
    mats_tot = [mt for d in datos for mt in d['mats']]
    return {'kn5': [(d['archivo'], d['bytes'], len(d['mallas']), len(d['mats']), len(d['tex']), d['dummies']) for d in datos],
            'total_bytes_kn5': total_disco, 'tex_bytes_en_kn5': tex_disco, 'tex_bytes_unicas_md5': tex_unicas, 'geo_bytes': geo,
            'tex_dup_md5': sorted(dup_md5, reverse=True), 'tex_nombres': len(por_nombre), 'tex_md5': len(por_md5),
            'cat_t': cat_t, 'cat_m': cat_m, 'mats_total': len(mats_tot), 'mats_unicos': len({m['nombre'] for m in mats_tot}),
            'shaders': collections.Counter(m['shader'] for m in mats_tot), 'km': km, 'datos': datos}


def informe(o):
    MB = 1e6; MiB = 2 ** 20; km = o['km'] or 1; L = []
    L.append('KN5: %d archivos · %.1f MB (%.1f MiB) · texturas %.1f MB (únicas por hash %.1f MB) · geometría %.1f MB · otros %.1f MB' % (
        len(o['kn5']), o['total_bytes_kn5'] / MB, o['total_bytes_kn5'] / MiB, o['tex_bytes_en_kn5'] / MB, o['tex_bytes_unicas_md5'] / MB, o['geo_bytes'] / MB,
        (o['total_bytes_kn5'] - o['tex_bytes_en_kn5'] - o['geo_bytes']) / MB))
    G = collections.defaultdict(lambda: [0, 0, 0, 0, 0])  # bytes geo, bytes tex, triángulos, mallas, texturas
    for (g, _), c in o['cat_m'].items(): G[g][0] += c['v'] * 44 + c['i'] * 2; G[g][2] += c['i'] // 3; G[g][3] += c['mallas']
    for (g, _), c in o['cat_t'].items(): G[g][1] += c['bytes_inst']; G[g][4] += c['n_inst']
    tot = sum(v[0] + v[1] for v in G.values())
    L.append('| Grupo | MB total (MiB) | % | geometría MB | texturas MB | triángulos | mallas | texturas | MB/km |')
    L.append('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
    for g in sorted(G, key=lambda x: -(G[x][0] + G[x][1])):
        v = G[g]; L.append('| %s | %.1f (%.1f) | %.1f | %.1f | %.1f | %d | %d | %d | %.1f |' % (g, (v[0] + v[1]) / MB, (v[0] + v[1]) / MiB, 100 * (v[0] + v[1]) / tot, v[0] / MB, v[1] / MB, v[2], v[3], v[4], (v[0] + v[1]) / MB / km))
    L.append('| **total** | %.1f (%.1f) | 100 | %.1f | %.1f | %d | %d | %d | %.1f |' % (tot / MB, tot / MiB, sum(v[0] for v in G.values()) / MB, sum(v[1] for v in G.values()) / MB,
             sum(v[2] for v in G.values()), sum(v[3] for v in G.values()), sum(v[4] for v in G.values()), tot / MB / km))
    L.append('')
    L.append('| KN5 | MB | mallas | materiales | texturas | nodos dummy |'); L.append('|---|---:|---:|---:|---:|---:|')
    for a, b, nm, nmat, nt, nd in o['kn5']: L.append('| %s | %.1f | %d | %d | %d | %d |' % (a.split('/')[-1], b / MB, nm, nmat, nt, nd))
    L.append('')
    L.append('| Categoría mallas | mallas | triángulos | vértices | MB (MiB) | % geo | MB/km | vértices 0–15/15–50/50–150/>150 m | vért. duplicados | sombra | transp. | lodOut (valor×n) | materiales |')
    L.append('|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---|---|')
    for n, c in sorted(o['cat_m'].items(), key=lambda x: -(x[1]['v'] * 44 + x[1]['i'] * 2)):
        b = c['v'] * 44 + c['i'] * 2
        L.append('| %s | %d | %d | %d | %.1f (%.1f) | %.1f | %.2f | %s | %d | %d | %d | %s | %s |' % (
            ' · '.join(n), c['mallas'], c['i'] // 3, c['v'], b / MB, b / MiB, 100 * b / o['geo_bytes'], b / MB / km, ' / '.join(str(x) for x in c['bandas']), c['dup'],
            c['sombra'], c['transp'], ', '.join('%g×%d' % kv for kv in c['lodOut'].most_common(4)), ', '.join(sorted({re.sub(r'\d+', '#', x) for x in c['mats']}))[:120]))
    L.append('')
    L.append('| Categoría texturas | apariciones (en KN5) | MB en KN5 | únicas (hash) | MB únicas | resoluciones (únicas) | formatos | sin mipmaps |')
    L.append('|---|---:|---:|---:|---:|---|---|---:|')
    for n, c in sorted(o['cat_t'].items(), key=lambda x: -x[1]['bytes_inst']):
        L.append('| %s | %d | %.1f | %d | %.1f | %s | %s | %d |' % (' · '.join(n), c['n_inst'], c['bytes_inst'] / MB, c['n_unicas'], c['bytes_unicas'] / MB,
                                                         ', '.join('%s×%d' % kv for kv in c['res'].most_common(5)), ', '.join('%s×%d' % kv for kv in c['fmt'].items()), c['sin_mips']))
    L.append('')
    L.append('Texturas: %d nombres distintos, %d contenidos distintos (hash). Duplicados por contenido (top 15):' % (o['tex_nombres'], o['tex_md5']))
    for b, nombres, n in o['tex_dup_md5'][:15]: L.append('- %.2f MB × %d apariciones: %s' % (b / MB, n, ', '.join(nombres)[:160]))
    L.append('')
    L.append('Materiales: %d en total entre KN5, %d nombres distintos. Shaders: %s' % (o['mats_total'], o['mats_unicos'], dict(o['shaders'])))
    L.append('')
    L.append('Prefijos de nombre de malla por categoría (top 6):')
    for n, c in o['cat_m'].items(): L.append('- %s: %s' % (' · '.join(n), ', '.join('%s×%d' % kv for kv in c['prefijos'].most_common(6))))
    return '\n'.join(L)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest='cmd', required=True)
    a1 = sp.add_parser('medir'); a1.add_argument('kn5'); a1.add_argument('--json'); a1.add_argument('--camino', nargs='*', help='npy de puntos XZ de calzada (de --guardar-camino)')
    a1.add_argument('--guardar-camino', help='guarda los puntos XZ de la calzada de este KN5 (1 de cada 4) en un .npy')
    a2 = sp.add_parser('juntar'); a2.add_argument('jsons', nargs='+'); a2.add_argument('--km', type=float); a2.add_argument('--md')
    a = ap.parse_args()
    if a.cmd == 'medir':
        o = medir(a.kn5, a.camino, a.guardar_camino)
        if a.json: json.dump(o, open(a.json, 'w', encoding='utf8'), ensure_ascii=False)
        print('%s: %d mallas, %d materiales, %d texturas' % (a.kn5, len(o['mallas']), len(o['mats']), len(o['tex'])))
    else:
        t = informe(juntar(a.jsons, a.km)); print(t)
        if a.md: open(a.md, 'w', encoding='utf8').write(t + '\n')
