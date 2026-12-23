# AC-02 / SEG-11: compuerta automática «el KN5 carga» antes de llevar la pista a Assetto Corsa.
# Uso: python3 tools/kn5_preflight.py <pista.zip | pista.kn5> [--json]
# Sale con código 0 si no hay problemas BLOQUEANTES, 1 si los hay, 2 si el archivo no se pudo leer.
# Controla: ZIP íntegro (CRC de cada entrada), cada .kn5 parseable de punta a punta, texturas referenciadas existentes
# y no de relleno 4×4, materiales/nodos duplicados, NaN/Infinity en vértices, normales, UV, centro/radio/LOD, UV fuera
# de rango, índices, tamaño. La lectura del KN5 es la de tools/kn5_auditoria.py (una sola implementación).
import collections, json, os, posixpath, re, struct, sys, zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kn5_auditoria import auditar  # noqa: E402

BLOQUEANTES = {
    'lectura incompleta', 'textura faltante', 'textura en uso de 4×4 (relleno)', 'textura duplicada', 'material duplicado',
    'valores NaN/inf', 'propiedad de material no finita', 'UV fuera de rango', 'índice fuera de rango', 'índices no múltiplo de 3',
    'material inválido', 'malla > 65535 vértices', 'textura no DDS', 'tamaño', 'número de malla física > 2147483647 (AC se cierra)',
}
KN5_MAX = 2**31 - 1  # el formato guarda longitudes en enteros de 32 bits con signo
NODOS_SALIDA = ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0']
TRAMO = ['AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R']
CIRCUITO = ['AC_TIME_0_L', 'AC_TIME_0_R']


def revisar_layouts(nombres, leer, kn5s):
    """Fase 3 (test373/374): con layouts, el generador deja el .kn5 grande SIN puntos de salida y pone AC_START/PIT/
    HOTLAP/AB_* en un .kn5 chico por layout (<pista>_ida.kn5, <pista>_vuelta.kn5), que AC carga junto al grande según
    models_<layout>.ini. Los nodos se juntan por layout: el aviso «falta nodo de AC» del .kn5 grande no aplica si cada
    layout que lo usa los trae. Un FILE= que no está en el ZIP es bloqueante (AC no puede cargar ese layout); un
    layout sin nodos de salida o de cronometraje queda como aviso del layout."""
    por = {k['archivo']: k for k in kn5s}
    lays, usa = {}, collections.defaultdict(list)
    for n in sorted(c for c in nombres if re.search(r'(^|/)models_[^/]+\.ini$', c)):
        base, lay = posixpath.dirname(n), posixpath.basename(n)[len('models_'):-len('.ini')]
        files = re.findall(r'^\s*FILE\s*=\s*(.+?)\s*$', leer(n).decode('utf8', 'replace'), re.M)
        rutas = [posixpath.join(base, f.replace('\\', '/')) for f in files]
        nodos = set()
        for r in rutas: nodos.update((por.get(r, {}).get('info') or {}).get('nodos_ac', []))
        faltan = [x for x in NODOS_SALIDA if x not in nodos]
        if not (all(x in nodos for x in TRAMO) or all(x in nodos for x in CIRCUITO)): faltan.append('cronometraje (AC_AB_START/FINISH_L/R o AC_TIME_0_L/R)')
        lays[lay] = {'ini': n, 'kn5': rutas, 'faltan_kn5': [r for r in rutas if r not in por], 'faltan_nodos': faltan}
        for r in rutas: usa[r].append(lay)
    for r, ls in usa.items():
        k = por.get(r)
        if not k or any(lays[l]['faltan_nodos'] for l in ls): continue
        for t in ('falta nodo de AC', 'falta cronometraje'):
            if k['avisos'].pop(t, None) is not None: k.setdefault('info', {})['nodos_de_AC'] = 'en los .kn5 de los layouts: ' + ', '.join(ls)
    return lays


def revisar_kn5(nombre, datos, surf_txt=None):
    r = {'archivo': nombre, 'bytes': len(datos)}
    if not datos: r['bloqueantes'] = {'tamaño': ['KN5 vacío']}; r['avisos'] = {}; return r
    try: info, probs = auditar(datos, surf_txt)
    except (ValueError, AssertionError, IndexError, struct.error) as e:
        r['bloqueantes'] = {'KN5 ilegible': [str(e)]}; r['avisos'] = {}; return r
    if len(datos) > KN5_MAX: probs.setdefault('tamaño', []).append(f'{len(datos)} bytes > {KN5_MAX}')
    r['info'] = info
    r['bloqueantes'] = {k: v for k, v in probs.items() if k in BLOQUEANTES}
    r['avisos'] = {k: v for k, v in probs.items() if k not in BLOQUEANTES}
    return r


def revisar(ruta):
    """Devuelve {'ok': bool, 'kn5': [...], 'zip': {...}}. ok=False si algo bloqueante."""
    out = {'archivo': ruta, 'kn5': []}
    if ruta.lower().endswith('.kn5'):
        out['kn5'].append(revisar_kn5(os.path.basename(ruta), open(ruta, 'rb').read()))
    else:
        try: z = zipfile.ZipFile(ruta)
        except (zipfile.BadZipFile, OSError) as e:
            out['zip'] = {'error': f'ZIP ilegible: {e}'}; out['ok'] = False; return out
        with z:
            malo = z.testzip()  # lee y valida el CRC de cada entrada
            nombres = z.namelist()
            out['zip'] = {'entradas': len(nombres), 'crc_malo': malo}
            # ERR-E2E-03: nombres repetidos en el ZIP. Mismo contenido (CRC y tamaño) = aviso (al descomprimir pide reemplazar);
            # contenido distinto = bloquea (según el programa que descomprima queda uno u otro).
            por = collections.defaultdict(list)
            for zi in z.infolist(): por[zi.filename].append((zi.CRC, zi.file_size))
            dup = [{'nombre': n, 'veces': len(v), 'distinto': len(set(v)) > 1} for n, v in por.items() if len(v) > 1]
            if dup: out['zip']['duplicados'] = dup
            kn5s = [n for n in nombres if n.lower().endswith('.kn5')]
            if not kn5s: out['zip']['error'] = 'el ZIP no trae ningún .kn5'
            for n in ([] if malo else kn5s):  # con un CRC roto no se sigue: lo que se lea no es lo que se escribió
                base = posixpath.dirname(n)
                # surfaces.ini de la pista: <pista>/data/surfaces.ini (o el de un layout: <pista>/<layout>/data/…)
                cand = sorted((c for c in nombres if c.endswith('data/surfaces.ini')), key=lambda c: -len(os.path.commonprefix([c, base + '/'])))
                surf = z.read(cand[0]).decode('utf8', 'replace') if cand else None
                try: datos = z.read(n)
                except (zipfile.BadZipFile, OSError, EOFError) as e:
                    out['kn5'].append({'archivo': n, 'bytes': 0, 'bloqueantes': {'ZIP ilegible': [str(e)]}, 'avisos': {}}); continue
                k = revisar_kn5(n, datos, surf)
                # AC-08: triángulos físicos por km con el largo de ui/ui_track.json de la pista (si está)
                ui = [c for c in nombres if c.startswith(base + '/') and c.endswith('ui_track.json')]
                fis = (k.get('info') or {}).get('fisica')
                if fis and ui:
                    try: largo = float(re.sub(r'[^0-9.]', '', json.loads(z.read(sorted(ui, key=len)[0]).decode('utf8', 'replace')).get('length', '')) or 0)
                    except (ValueError, json.JSONDecodeError): largo = 0
                    if largo > 0: fis['largo_m'] = largo; fis['triangulos_por_km'] = round(fis['triangulos'] / (largo / 1000))
                out['kn5'].append(k)
            if not malo: out['layouts'] = revisar_layouts(nombres, z.read, out['kn5'])
    zbad = out.get('zip', {}) and (out['zip'].get('crc_malo') or out['zip'].get('error'))
    lay_mal = any(l['faltan_kn5'] for l in (out.get('layouts') or {}).values())
    dup_mal = any(d['distinto'] for d in (out.get('zip') or {}).get('duplicados', []))
    out['ok'] = not zbad and not lay_mal and not dup_mal and bool(out['kn5']) and all(not k['bloqueantes'] for k in out['kn5'])
    return out


def main(argv):
    # 13/12 test372: en Windows la consola es cp1252 y los '→' de los avisos cortaban el preflight
    for st in (sys.stdout, sys.stderr):
        try: st.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError): pass
    if len(argv) < 2: print('uso: python3 tools/kn5_preflight.py <pista.zip | pista.kn5> [--json]'); return 2
    try: r = revisar(argv[1])
    except OSError as e: print(f'No se pudo leer {argv[1]}: {e}'); return 2
    if '--json' in argv: print(json.dumps(r, ensure_ascii=False, indent=1))
    else:
        z = r.get('zip')
        if z: print(f"ZIP: {z.get('entradas', '?')} entradas · CRC {'MAL en ' + z['crc_malo'] if z.get('crc_malo') else 'ok'}" + (f" · {z['error']}" if z.get('error') else ''))
        dup = (z or {}).get('duplicados') or []
        dd, di = [d for d in dup if d['distinto']], [d for d in dup if not d['distinto']]
        if dd: print(f"  BLOQUEA  nombres repetidos con OTRO contenido: {len(dd)} → {[d['nombre'] for d in dd[:6]]}")
        if di: print(f"  aviso    nombres repetidos (mismo contenido): {len(di)} → {[d['nombre'] for d in di[:4]]}")
        for k in r['kn5']:
            i = k.get('info', {})
            print(f"{k['archivo']}: {k['bytes']} B · {i.get('mallas', '?')} mallas · {i.get('materiales', '?')} materiales · {i.get('texturas', '?')} texturas ({i.get('texturas_en_uso', '?')} en uso)")
            f = i.get('fisica')
            if f: print(f"  física   {f['mallas']} mallas · {f['triangulos']} triángulos" + (f" ({f['triangulos_por_km']}/km)" if 'triangulos_por_km' in f else '') + f" · {f['caras_menores_10cm']} caras < 10 cm (arista mín. {f['arista_min_m']} m)")
            for t, v in k['bloqueantes'].items(): print(f'  BLOQUEA  {t}: {len(v)} → {v[:6]}')
            for t, v in k['avisos'].items(): print(f'  aviso    {t}: {len(v)} → {v[:4]}')
        for lay, l in (r.get('layouts') or {}).items():
            print(f"layout {lay}: {', '.join(posixpath.basename(x) for x in l['kn5'])}")
            if l['faltan_kn5']: print(f"  BLOQUEA  .kn5 del layout que no está en el ZIP: {l['faltan_kn5']}")
            if l['faltan_nodos']: print(f"  aviso    falta nodo de AC en el layout: {l['faltan_nodos']}")
        print('PREFLIGHT: OK' if r['ok'] else 'PREFLIGHT: FALLA (no llevar a AC)')
    return 0 if r['ok'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
