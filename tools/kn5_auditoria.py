# Auditoría de un .kn5 de pista contra los límites y convenciones de Assetto Corsa
# Uso: python3 tools/kn5_auditoria.py pista.kn5 [data/surfaces.ini]
# Importable: auditar(bytes_kn5, texto_surfaces_ini=None) -> (info, problemas). La compuerta automática
# (AC-02) está en tools/kn5_preflight.py y usa esta misma lectura.
import struct, sys, collections, math, re, json

STD_SHADERS = {'ksPerPixel', 'ksPerPixelAT', 'ksPerPixelNM', 'ksPerPixelAT_NM', 'ksPerPixelMultiMap', 'ksPerPixelMultiMap_AT', 'ksPerPixelMultiMap_NMDetail',
               'ksMultilayer', 'ksMultilayer_fresnel_nm', 'ksMultilayer_objsp', 'ksPerPixelAlpha', 'ksTree', 'ksGrass', 'ksPerPixelReflection',
               'ksPerPixelSimpleRefl', 'ksPerPixelNM_UV2', 'ksFlags', 'ksDiffuse', 'ksPerPixel_dual_layer', 'ksPerPixelMultiMapSimpleRefl'}
# Relleno «sin uso» / alias del dedupe (src/app.js texUsed/texDedupe): DDS 4×4 con todos los bloques en cero (negro transparente).
# Hay texturas 4×4 legítimas (ml_mask roja, ml_flat_nm, ml_black = negro A PROPÓSITO): solo cuenta un 4×4 todo en cero que no sea ml_black.
NEGRO_INTENCIONAL = {'ml_black.dds'}
UV_MAX = 1e5  # UV de mundo / 2-8 m: un tramo de 60 km da ~3e4; más que esto es un valor roto (no NaN, pero inútil en float32)


class _Lector:
    def __init__(self, d): self.d = d; self.p = 0
    def rd(self, fmt):
        v = struct.unpack_from('<' + fmt, self.d, self.p); self.p += struct.calcsize('<' + fmt); return v if len(v) > 1 else v[0]
    def s(self):
        n = self.rd('i')
        if n < 0 or self.p + n > len(self.d): raise ValueError(f'cadena inválida de {n} bytes en {self.p}')
        v = self.d[self.p:self.p + n].decode('utf8', 'replace'); self.p += n; return v


FISICA_RE = re.compile(r'^\d+[A-Z]')  # convención de AC: <número><CLAVE de surfaces.ini> = malla con colisión


def _caras_chicas(vb, idx, lim=0.10):
    """(caras cuya arista mayor es < lim m, arista mayor más chica de la malla). vb: 11 floats por vértice (pos primero)."""
    n = 0; mn = math.inf
    for t in range(0, len(idx) - 2, 3):
        a, b, c = idx[t] * 11, idx[t + 1] * 11, idx[t + 2] * 11
        e = max(math.dist(vb[a:a + 3], vb[b:b + 3]), math.dist(vb[b:b + 3], vb[c:c + 3]), math.dist(vb[c:c + 3], vb[a:a + 3]))
        if e < lim: n += 1
        if e < mn: mn = e
    return n, mn


def auditar(d, surf_ini_txt=None):
    """Lee un KN5 completo (bytes). Devuelve (info, probs); probs = {tipo: [detalles]}. Lanza ValueError si no se puede leer."""
    if d[:6] != b'sc6969': raise ValueError('no es un KN5 (falta la firma sc6969)')
    L = _Lector(d); L.p = 6; rd, s = L.rd, L.s
    ver = rd('i'); extra = rd('i') if ver > 5 else 0
    probs = collections.defaultdict(list); info = {}
    tex = {}
    for _ in range(rd('i')):
        act = rd('i'); name = s(); ln = rd('I'); blob = d[L.p:L.p + ln]; L.p += ln
        if len(blob) != ln: raise ValueError(f'textura {name} cortada ({len(blob)}/{ln} bytes)')
        w = h = fmt = None
        if blob[:4] == b'DDS ' and len(blob) >= 128:
            h, w = struct.unpack_from('<2I', blob, 12); fourcc = blob[84:88]; fmt = fourcc.decode('latin1') if fourcc.strip(b'\0') else 'RGBA'
        else: fmt = blob[:4]
        if name in tex: probs['textura duplicada'].append(name)
        tex[name] = (w, h, fmt, ln, bool(w and w <= 4 and h <= 4 and not any(blob[128:])))
        if w and (w & (w - 1) or h & (h - 1)): probs['textura no potencia de 2'].append(f'{name} {w}x{h}')
        if w and max(w, h) > 4096: probs['textura > 4096'].append(f'{name} {w}x{h}')
        if blob[:4] != b'DDS ': probs['textura no DDS'].append(name)
    mats = []; mat_names = collections.Counter(); usadas = set()
    for _ in range(rd('i')):
        name = s(); sh = s(); blend = rd('B'); at = rd('?'); depth = rd('i')
        props = {}
        for _ in range(rd('i')): pn = s(); v = rd('f'); rest = rd('9f'); props[pn] = v
        maps = [(s(), rd('i'), s()) for _ in range(rd('i'))]
        mats.append(dict(name=name, sh=sh, at=at, maps=maps, props=props, blend=blend)); mat_names[name] += 1
        if sh not in STD_SHADERS: probs['shader no estándar'].append(f'{name}: {sh}')
        for pn, v in props.items():
            if not math.isfinite(v): probs['propiedad de material no finita'].append(f'{name}.{pn}')
        for mn, slot, tn in maps:
            usadas.add(tn)
            if tn not in tex: probs['textura faltante'].append(f'{name}.{mn} → {tn}')
            elif tex[tn][4] and tn not in NEGRO_INTENCIONAL:
                # 4×4 = relleno «sin uso» o alias del dedupe (AC-01): si un material la usa, en AC sale negra
                probs['textura en uso de 4×4 (relleno)'].append(f'{name}.{mn} → {tn}')
        if any(k in name for k in ('tree', 'lenga', 'tuft', 'people')) and not at and blend == 0: probs['follaje sin alpha test'].append(name)
    for n, c in mat_names.items():
        if c > 1: probs['material duplicado'].append(f'{n} ×{c}')
    meshes = []; nodes = []; fis_caras = {}

    def node(depth=0):
        cls = rd('i'); name = s(); nch = rd('i'); act = rd('?')
        if cls == 1: rd('16f'); nodes.append(name)
        elif cls in (2, 3):
            cast, vis, tr = rd('3?')
            # M6-A: clase 3 = malla con huesos (Kn5Writer de AcTools): huesos (nombre + matriz), vértices de 76 B
            # (44 + pesos 4f + índices de hueso 4f) y, al final, material + capa + 8 bytes (sin LOD, esfera ni renderizable)
            if cls == 3:
                for _ in range(rd('I')): s(); rd('16f')
            fl = 19 if cls == 3 else 11; nv = rd('I')
            if L.p + nv * fl * 4 > len(d): raise ValueError(f'malla {name}: vértices cortados')
            vb = struct.unpack_from('<%df' % (nv * fl), d, L.p); L.p += nv * fl * 4
            if cls == 3: vb = [x for i in range(nv) for x in vb[i * 19:i * 19 + 11]]
            ni = rd('I')
            if L.p + ni * 2 > len(d): raise ValueError(f'malla {name}: índices cortados')
            idx = struct.unpack_from('<%dH' % ni, d, L.p); L.p += ni * 2
            if cls == 3:
                mid, layer = rd('2I'); L.p += 8; lodin = lodout = 0.0; c = (0.0, 0.0, 0.0); r = 0.0; ren = True
            else:
                mid, layer = rd('2I'); lodin, lodout = rd('2f'); c = rd('3f'); r = rd('f'); ren = rd('?')
            nodes.append(name)
            bad = sum(1 for x in vb if not math.isfinite(x))
            nbad = 0; uvbad = 0
            for i in range(nv):
                nx, ny, nz = vb[i * 11 + 3:i * 11 + 6]; Ln = math.sqrt(nx * nx + ny * ny + nz * nz) if math.isfinite(nx + ny + nz) else 0
                if abs(Ln - 1) > 0.05: nbad += 1
                u, v = vb[i * 11 + 6:i * 11 + 8]
                if math.isfinite(u + v) and (abs(u) > UV_MAX or abs(v) > UV_MAX): uvbad += 1
            meshes.append(dict(name=name, nv=nv, nt=ni // 3, mat=mats[mid]['name'] if mid < len(mats) else None, r=r, vis=vis, cast=cast, lod=(lodin, lodout)))
            if FISICA_RE.match(name) and ni >= 3 and not bad and max(idx) < nv:  # AC-08: tamaño de las caras físicas
                fis_caras[name] = _caras_chicas(vb, idx)
            if nv > 65535: probs['malla > 65535 vértices'].append(f'{name} {nv}')
            num = re.match(r'\d+', name)
            if num and int(num[0]) > 2147483647: probs['número de malla física > 2147483647 (AC se cierra)'].append(name)
            if ni and max(idx) >= nv: probs['índice fuera de rango'].append(name)
            if ni % 3: probs['índices no múltiplo de 3'].append(name)
            if bad: probs['valores NaN/inf'].append(f'{name} ({bad})')
            if uvbad: probs['UV fuera de rango'].append(f'{name} {uvbad}/{nv}')
            if not all(math.isfinite(x) for x in (*c, r, lodin, lodout)): probs['valores NaN/inf'].append(f'{name} (centro/radio/LOD)')
            if nbad > nv * 0.01: probs['normales no unitarias'].append(f'{name} {nbad}/{nv}')
            if mid >= len(mats): probs['material inválido'].append(name)
            if nv == 0 or ni == 0: probs['malla vacía'].append(name)
        else: raise ValueError(f'nodo {name}: clase desconocida {cls}')
        for _ in range(nch): node(depth + 1)
    node()
    info['lectura'] = 'completa' if L.p == len(d) else f'SOBRAN {len(d) - L.p} bytes'
    if L.p != len(d): probs['lectura incompleta'].append(info['lectura'])
    dup_nodes = [f'{n} ×{c}' for n, c in collections.Counter(nodes).items() if c > 1]
    if dup_nodes: probs['nodo duplicado'].extend(dup_nodes)
    # mismo número y misma superficie en más de una malla física (un número compartido por superficies distintas, 1GRAVEL y 1DIRT, es lo habitual)
    num_rep = collections.defaultdict(list)
    for m in meshes:
        q = re.match(r'^(\d+)([A-Z]+)', m['name'])
        if q: num_rep[int(q[1]), q[2]].append(m['name'])
    for (i, k), v in num_rep.items():
        if len(v) > 1: probs['‼ número de malla física REPETIDO (mismo número y superficie)'].append(f'{i}{k}: {v[:4]}')
    # física: nombres <número><CLAVE> deben existir en surfaces.ini
    keys = set()
    if surf_ini_txt:
        for m in re.finditer(r'KEY\s*=\s*(\w+)', surf_ini_txt): keys.add(m.group(1))
    phys = collections.Counter(); phys_unknown = set(); foliage_phys = []
    for m in meshes:
        mm = re.match(r'^(\d+)([A-Z_]+?)(?:_\d+)?$', m['name']) or re.match(r'^(\d+)([A-Z]+)', m['name'])
        if mm:
            k = mm.group(2); phys[k] += m['nt']
            if keys and k not in keys and k != 'WALL': phys_unknown.add(k)
            if m['mat'] and any(f in m['mat'] for f in ('tree', 'lenga', 'tuft')): foliage_phys.append(m['name'])
    if phys_unknown: probs['superficie sin KEY en surfaces.ini'].extend(sorted(phys_unknown))
    if foliage_phys: probs['follaje con física'].extend(foliage_phys[:5])
    info['nodos_ac'] = sorted(n for n in set(nodes) if n.startswith('AC_'))  # Fase 3: el preflight los junta por layout (models_*.ini)
    for n in ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0']:
        if n not in nodes: probs['falta nodo de AC'].append(n)
    p2p = all(n in nodes for n in ['AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R']); circ = all(n in nodes for n in ['AC_TIME_0_L', 'AC_TIME_0_R'])
    info['cronometraje'] = 'tramo (AC_AB_START/FINISH)' if p2p else 'circuito (AC_TIME_0)' if circ else 'FALTA'
    if not (p2p or circ): probs['falta cronometraje'].append('AC_AB_START/FINISH_L/R o AC_TIME_0_L/R')
    # rendimiento
    tris = sum(m['nt'] for m in meshes); vis = [m for m in meshes if m['vis']]
    # Fase 3: far_* (horizonte, entorno.js buildHorizon: radio ≈ HZ.R 15 km + medio tramo) se ve SIEMPRE por diseño; va a info, no a avisos
    lejos = [m for m in vis if m['r'] > 1500 and m['name'].startswith('far_')]
    big = [m for m in vis if m['r'] > 1500 and not re.match(r'^\d', m['name']) and not m['name'].startswith('far_')]
    if lejos: info['horizonte'] = [f"{m['name']} r={m['r']:.0f}m" for m in lejos]
    tiny = [m for m in vis if m['nt'] < 20]
    vram = sum(v[3] for v in tex.values())
    lods = collections.Counter(f"{m['lod'][0]:.0f}-{m['lod'][1]:.0f}" for m in meshes if m['lod'][1] > 0)
    info['niveles_de_detalle'] = dict(lods)
    for m in meshes:
        if m['lod'][1] and m['lod'][1] <= m['lod'][0]: probs['LOD invertido (lodOut <= lodIn)'].append(m['name'])
    info.update(version=ver, bytes=len(d), mallas=len(meshes), visibles=len(vis), triangulos=tris, vertices=sum(m['nv'] for m in meshes), texturas=len(tex), texturas_MB=round(vram / 2**20, 1),
                texturas_en_uso=len(usadas & set(tex)), materiales=len(mats), mallas_radio_mayor_1500m=len(big), mallas_menos_20_tris=len(tiny),
                max_vert_por_malla=max((m['nv'] for m in meshes), default=0),
                superficies_fisicas={k: v for k, v in phys.most_common()}, shaders=dict(collections.Counter(m['sh'] for m in mats)))
    # AC-08 (14/12): geometría de colisión. Solo informa (no hay umbral aprobado): mallas y triángulos físicos, y caras físicas
    # chicas (arista mayor < 10 cm: piedras/terrones que pueden dar golpes en el force feedback). Por km lo agrega el preflight.
    fm = [m for m in meshes if FISICA_RE.match(m['name'])]
    info['fisica'] = dict(mallas=len(fm), triangulos=sum(m['nt'] for m in fm), invisibles=sum(1 for m in fm if not m['vis']),
                          caras_menores_10cm=sum(c[0] for c in fis_caras.values()),
                          arista_min_m=round(min((c[1] for c in fis_caras.values()), default=0), 4),
                          mallas_con_caras_chicas=sorted((n for n, c in fis_caras.items() if c[0]), key=lambda n: -fis_caras[n][0])[:8])
    if len(vis) > 3000: probs['demasiadas mallas (draw calls)'].append(str(len(vis)))
    if tris > 6_000_000: probs['demasiados triángulos'].append(str(tris))
    if len(tiny) > 200: probs['muchas mallas chicas (draw calls desperdiciadas)'].append(f'{len(tiny)} con <20 triángulos')
    if big: probs['mallas visibles muy extendidas (no se descartan fuera de cámara)'].extend(f"{m['name']} r={m['r']:.0f}m" for m in big[:8])
    return info, dict(probs)


def main(argv):
    kn5 = argv[1]; surf_ini = argv[2] if len(argv) > 2 else None
    info, probs = auditar(open(kn5, 'rb').read(), open(surf_ini, encoding='utf8', errors='replace').read() if surf_ini else None)
    print(json.dumps(info, ensure_ascii=False, indent=1))
    print('PROBLEMAS:' if probs else 'PROBLEMAS: ninguno')
    for k, v in probs.items(): print(f' - {k}: {len(v)} → {v[:8]}')


if __name__ == '__main__':
    main(sys.argv)
