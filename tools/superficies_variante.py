#!/usr/bin/env python3
"""Post-M5 superficies (16/12/2026): variantes A/B del barro y de hielo/nieve para probar MANEJANDO en Assetto Corsa.

Cambia SOLO DAMPING (barro) o FRICTION (hielo/nieve) en el data/surfaces.ini de una pista YA EXPORTADA. No toca la malla ni el KN5.
Antes de escribir guarda una copia surfaces.ini.antes_variante (si no existe) para poder volver con --restaurar.

  python tools/superficies_variante.py RUTA/data/surfaces.ini barro_B      # barro −30 % de resistencia, mismo agarre
  python tools/superficies_variante.py RUTA/data/surfaces.ini --restaurar  # vuelve al surfaces.ini exportado
  python tools/superficies_variante.py --tabla                             # tabla de cálculo (estimaciones, no mediciones)

Claves de barro en surfaces.ini: MUD, MU_DD_EE_P (= MUDDEEP: acKeyMap intercala "_" porque contiene a MUD) y los costados del barro
DI_TC_HM_UD (DITCHMUD), SO_FT_MU_D (SOFTMUD), VE_RG_EM_UD (VERGEMUD): estos llevan DAMPING = barro + extra del costado, y la variante
escala SOLO la parte del barro.
"""
import re
import shutil
import sys
from pathlib import Path

# DAMPING del barro (valor de la parte "barro"); FRICTION sin cambios. A = exportado hoy (json, Misión 3).
BARRO = {
    'barro_A': {'MUD': 0.030, 'MUDDEEP': 0.045},     # actual (0,52 / 0,030 y 0,45 / 0,045)
    'barro_B': {'MUD': 0.021, 'MUDDEEP': 0.0315},    # −30 % de resistencia
    'barro_C': {'MUD': 0.015, 'MUDDEEP': 0.0225},    # −50 % de resistencia
}
# extra de DAMPING de cada costado (src/app.js SIDE_SURF, post-M5)
COSTADO = {'DITCH': 0.034, 'SOFT': 0.02, 'VERGE': 0.00425}
HIELO_NIEVE = {
    'hielo_nieve_antes': {'ICE': 0.28, 'SNOW': 0.50},
    'hielo_nieve_nuevo': {'ICE': 0.308, 'SNOW': 0.55},  # +10 % relativo (exportado desde el 16/12)
}


def ac_key(k, todas=('ROAD', 'GRASS', 'KERB', 'SAND', 'MUD', 'MUDDEEP', 'DITCHMUD', 'SOFTMUD', 'VERGEMUD', 'ICE', 'SNOW')):
    """Misma regla que acKeyMap de src/app.js: si la clave contiene a otra, se intercala "_" cada 2 letras."""
    return '_'.join(k[i:i + 2] for i in range(0, len(k), 2)) if any(j != k and j in k for j in todas) else k


def secciones(txt):
    return list(re.finditer(r'\[SURFACE_\d+\][^\[]*', txt))


def aplicar(ini: Path, variante: str) -> list:
    txt = ini.read_text(encoding='utf8')
    cambios, nuevos = [], {}
    if variante in BARRO:
        v = BARRO[variante]
        nuevos.update({ac_key('MUD'): ('DAMPING', v['MUD']), ac_key('MUDDEEP'): ('DAMPING', v['MUDDEEP'])})
        for lado, extra in COSTADO.items():
            nuevos[ac_key(lado + 'MUD')] = ('DAMPING', round(v['MUD'] + extra, 3))
    elif variante in HIELO_NIEVE:
        v = HIELO_NIEVE[variante]
        nuevos.update({'ICE': ('FRICTION', v['ICE']), 'SNOW': ('FRICTION', v['SNOW'])})
    else:
        raise SystemExit(f'variante desconocida: {variante}. Opciones: {", ".join(list(BARRO) + list(HIELO_NIEVE))}')
    out, pos = [], 0
    for m in secciones(txt):
        sec = m.group(0)
        k = re.search(r'^KEY=(\S+)', sec, re.M)
        if k and k.group(1) in nuevos:
            campo, val = nuevos[k.group(1)]
            fmt = f'{val:.3f}' if campo == 'FRICTION' else repr(val)
            sec2 = re.sub(rf'^{campo}=.*$', f'{campo}={fmt}', sec, count=1, flags=re.M)
            if sec2 != sec:
                cambios.append(f'{k.group(1)}: {campo} -> {fmt}')
            sec = sec2
        out.append(txt[pos:m.start()] + sec)
        pos = m.end()
    out.append(txt[pos:])
    nuevo = ''.join(out)
    if not cambios:
        return []
    copia = ini.with_name(ini.name + '.antes_variante')
    if not copia.exists():
        shutil.copy2(ini, copia)
    ini.write_text(f'; variante de prueba {variante} (tools/superficies_variante.py; original en {copia.name})\n' + nuevo, encoding='utf8')
    return cambios


def tabla():
    g, m, P, front, mu_t, N = 9.81, 1150, 60000, 0.62, 1.05, 4  # mismos supuestos que la Misión 3 (calc.py): auto de calle FWD
    print('| variante | superficie | FRICTION | DAMPING | g extra a 40/60/80 km/h | km/h perdidos c/100 m sin acelerar | v equilibrio potencia | v tope tracción FWD |')
    print('|---|---|---|---|---|---|---|---|')
    for nom, v in BARRO.items():
        for k, F in (('MUD', 0.52), ('MUDDEEP', 0.45)):
            D = v[k]
            gs = ' / '.join(f'{N * D * (kmh / 3.6) / g:.2f}' for kmh in (40, 60, 80))
            veq = (P / (N * D * m)) ** 0.5 * 3.6
            vtr = mu_t * F * front * g / (N * D) * 3.6
            print(f'| {nom} | {k} | {F} | {D} | {gs} | {N * D * 100 * 3.6:.0f} | {veq:.0f} km/h | {vtr:.0f} km/h |')


if __name__ == '__main__':
    a = sys.argv[1:]
    if a == ['--tabla']:
        tabla()
    elif len(a) == 2 and a[1] == '--restaurar':
        p = Path(a[0]); c = p.with_name(p.name + '.antes_variante')
        if not c.exists():
            raise SystemExit('no hay copia .antes_variante')
        shutil.copy2(c, p); print('restaurado', p)
    elif len(a) == 2:
        ch = aplicar(Path(a[0]), a[1])
        print('\n'.join(ch) if ch else 'sin cambios (la pista no tiene esas superficies)')
    else:
        print(__doc__)
