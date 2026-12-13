# AC-02 / SEG-11: compuerta automática «el KN5 carga» antes de llevar la pista a Assetto Corsa.
# Uso: python3 tools/kn5_preflight.py <pista.zip | pista.kn5> [--json]
# Sale con código 0 si no hay problemas BLOQUEANTES, 1 si los hay, 2 si el archivo no se pudo leer.
# Controla: ZIP íntegro (CRC de cada entrada), cada .kn5 parseable de punta a punta, texturas referenciadas existentes
# y no de relleno 4×4, materiales/nodos duplicados, NaN/Infinity en vértices, normales, UV, centro/radio/LOD, UV fuera
# de rango, índices, tamaño. La lectura del KN5 es la de tools/kn5_auditoria.py (una sola implementación).
import json, os, posixpath, struct, sys, zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kn5_auditoria import auditar  # noqa: E402

BLOQUEANTES = {
    'lectura incompleta', 'textura faltante', 'textura en uso de 4×4 (relleno)', 'textura duplicada', 'material duplicado',
    'valores NaN/inf', 'propiedad de material no finita', 'UV fuera de rango', 'índice fuera de rango', 'índices no múltiplo de 3',
    'material inválido', 'malla > 65535 vértices', 'textura no DDS', 'tamaño',
}
KN5_MAX = 2**31 - 1  # el formato guarda longitudes en enteros de 32 bits con signo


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
                out['kn5'].append(revisar_kn5(n, datos, surf))
    zbad = out.get('zip', {}) and (out['zip'].get('crc_malo') or out['zip'].get('error'))
    out['ok'] = not zbad and bool(out['kn5']) and all(not k['bloqueantes'] for k in out['kn5'])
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
        for k in r['kn5']:
            i = k.get('info', {})
            print(f"{k['archivo']}: {k['bytes']} B · {i.get('mallas', '?')} mallas · {i.get('materiales', '?')} materiales · {i.get('texturas', '?')} texturas ({i.get('texturas_en_uso', '?')} en uso)")
            for t, v in k['bloqueantes'].items(): print(f'  BLOQUEA  {t}: {len(v)} → {v[:6]}')
            for t, v in k['avisos'].items(): print(f'  aviso    {t}: {len(v)} → {v[:4]}')
        print('PREFLIGHT: OK' if r['ok'] else 'PREFLIGHT: FALLA (no llevar a AC)')
    return 0 if r['ok'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
