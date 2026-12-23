"""PHASE41-B: abre AC con el PERFIL AISLADO, maneja la ruta, graba el audio y restaura todo. Usa las piezas del pipeline (ac_lock, race_config, common).

  python tools/phase41/sesion_ac.py --prueba C:\\p41\\prueba --salida C:\\p41\\corrida1 [--solo-agua] [--modo custom|linea] [--velocidades 25,45,70]
Antes de abrir AC espera --ocio minutos (6) sin teclado ni mouse. Si alguien toca la PC durante la corrida, corta todo, cierra AC, restaura y BORRA la grabación.
Sin --ejecutar sólo muestra el plan (no abre nada). La pista tiene que estar instalada (preparar_prueba_ac.py --instalar).

Qué toca, siempre en el perfil aislado (USERPROFILE propio) y con copia de respaldo que se restaura al terminar o si algo falla:
  cfg/race.ini (pista y autos) · cfg/extension/new_behaviour.ini ([CUSTOM_AI] ENABLED=1) · cfg/audio.ini (sólo con --solo-agua: motor, viento, gomas… en 0)
Con --modo linea, además ai/fast_lane.ai de la COPIA de prueba instalada y cfg/controls.ini del perfil aislado ([HEADER] INPUT_METHOD=AI: AC le da el
auto 0 a su IA; rustyAC, docs/atlas/ai_drivers.md §3.1). Los race.ini, controls.ini y audio.ini personales no se escriben: se compara su SHA-256."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from tools.pipeline.ac_lock import acquire, release, require_ac_free  # noqa: E402
from tools.pipeline.common import ini_get, ini_set_or_add, sha256_file  # noqa: E402
from tools.pipeline.race_config import build_ai_race_ini, build_parked_player_race_ini  # noqa: E402

DUENO = 'phase41-b'
PERSONAL = Path(r'C:\Users\Lucas\Documents\Assetto Corsa\cfg')


class UsuarioVolvio(Exception):
    pass


def ultima_entrada():
    """marca (ms desde el arranque, 32 bits) del último teclado o mouse, y la hora actual en la misma escala (GetLastInputInfo / GetTickCount)"""
    import ctypes

    class LII(ctypes.Structure):
        _fields_ = [('cbSize', ctypes.c_uint), ('dwTime', ctypes.c_uint)]
    q = LII(); q.cbSize = ctypes.sizeof(LII)
    if not ctypes.windll.user32.GetLastInputInfo(ctypes.byref(q)): raise OSError('GetLastInputInfo falló: no se puede saber si la PC está en uso')
    return q.dwTime, ctypes.windll.kernel32.GetTickCount() & 0xFFFFFFFF


def esperar_ocio(minutos, tope_min, leer=ultima_entrada, dormir=time.sleep, reloj=time.monotonic):
    """vuelve con la marca de entrada cuando la PC lleva `minutos` quieta; UsuarioVolvio si no pasa en tope_min"""
    t0 = reloj()
    while True:
        u, ya = leer()
        if ((ya - u) & 0xFFFFFFFF) >= minutos * 60000: return u
        if reloj() - t0 > tope_min * 60: raise UsuarioVolvio(f'la PC no estuvo {minutos} minutos quieta en {tope_min} minutos: no se abrió AC')
        dormir(5)


def vigilar(proc, marca, tope_s, leer=ultima_entrada, dormir=time.sleep, reloj=time.monotonic):
    """espera a que termine el conductor; corta si aparece una entrada nueva"""
    t0 = reloj()
    while proc.poll() is None:
        if leer()[0] != marca: proc.kill(); proc.wait(); raise UsuarioVolvio('hubo teclado o mouse durante la corrida: se cortó y se borró la grabación')
        if reloj() - t0 > tope_s: proc.kill(); proc.wait(); raise TimeoutError(f'el conductor pasó de {tope_s} s')
        dormir(.25)
    if leer()[0] != marca: raise UsuarioVolvio('hubo teclado o mouse al final de la corrida: se borró la grabación')
    return proc.returncode


def plan(a):
    cfg = Path(a.perfil) / 'Documents' / 'Assetto Corsa' / 'cfg'; R = json.loads((Path(a.prueba) / 'ruta.json').read_text(encoding='utf8'))
    return {'cfg': str(cfg), 'pista': R['pista'], 'layout': R['layout'], 'instalada': (Path(a.ac) / 'content' / 'tracks' / R['pista'] / 'PHASE41_PRUEBA.json').is_file(), 'auto': a.coche, 'conduce': 'programa externo (Custom AI de CSP)' if a.modo == 'custom' else 'IA de AC sobre la línea corrida', 'solo_agua': a.solo_agua, 'espera_sin_uso_min': a.ocio}


def ejecutar(a):
    P = plan(a); cfg = Path(P['cfg']); sal = Path(a.salida)
    if not P['instalada']: raise SystemExit(f"{P['pista']} no está instalada en AC (preparar_prueba_ac.py --instalar)")
    if not (cfg / 'race.ini').is_file(): raise SystemExit(f'falta el perfil aislado: {cfg}')
    if sal.exists() and any(sal.iterdir()): raise SystemExit(f'{sal} no está vacía')
    if PERSONAL.resolve() == cfg.resolve(): raise SystemExit('el perfil aislado no puede ser el personal')
    require_ac_free('phase41.sesion_ac'); print(f'esperando {a.ocio} minutos sin teclado ni mouse…', flush=True); marca = esperar_ocio(a.ocio, a.espera_max); require_ac_free('phase41.sesion_ac'); corte = None; sal.mkdir(parents=True, exist_ok=True); resp = sal / 'respaldo'; resp.mkdir()
    pers = {n: sha256_file(PERSONAL / n) for n in ('race.ini', 'controls.ini', 'audio.ini') if (PERSONAL / n).is_file()}
    tocar = [cfg / 'race.ini', cfg / 'extension' / 'new_behaviour.ini'] + ([cfg / 'audio.ini'] if a.solo_agua else []); ai = Path(a.ac) / 'content' / 'tracks' / P['pista'] / P['layout'] / 'ai' / 'fast_lane.ai'
    if a.modo == 'linea': tocar += [ai, cfg / 'controls.ini']
    antes = {}
    for i, p in enumerate(tocar):
        antes[p] = (resp / f'{i}_{p.name}') if p.is_file() else None
        if antes[p]: shutil.copy2(p, antes[p])
    acquire(DUENO, 'PHASE41: prueba de física y audio del agua'); pr = gr = None; parar = sal / 'PARAR'
    try:
        # sesión tipo 2 (clasificación): la que el proyecto ya comprobó que larga sola con un auto de IA (race_config.py); auto 1 = el que se maneja
        (cfg / 'race.ini').write_bytes(build_ai_race_ini((cfg / 'race.ini').read_bytes(), track=P['pista'], car=a.coche, skin=a.skin, ai_count=1, ai_level=90, laps=3, config_track=P['layout'] or None, session_type=2, duration_minutes=60))
        nb = cfg / 'extension' / 'new_behaviour.ini'; nb.parent.mkdir(exist_ok=True); b = nb.read_bytes() if nb.is_file() else b''
        for s, k, v in (('BASIC', 'ENABLED', '1'), ('CUSTOM_AI', 'ENABLED', '1' if a.modo == 'custom' else '0')): b = ini_set_or_add(b, s, k, v)
        nb.write_bytes(b)
        if a.solo_agua:   # claves de cfg/audio.ini [LEVELS]; lo que quede sonando sale del script de la pista
            q = cfg / 'audio.ini'; b = q.read_bytes() if q.is_file() else b''
            for k in ('WIND', 'TYRES', 'SURFACES', 'DIRT_BOTTOM', 'OPPONENTS', 'ENGINE', 'TRANSMISSION'): b = ini_set_or_add(b, 'LEVELS', k, '0')
            if ini_get(b, 'LEVELS', 'MASTER') in (None, '', '0'): b = ini_set_or_add(b, 'LEVELS', 'MASTER', '1')
            q.write_bytes(b)
        if a.modo == 'linea':
            shutil.copy2(ai.with_name('fast_lane.ai.ruta'), ai); (cfg / 'controls.ini').write_bytes(ini_set_or_add((cfg / 'controls.ini').read_bytes(), 'HEADER', 'INPUT_METHOD', 'AI'))
            (cfg / 'race.ini').write_bytes(build_parked_player_race_ini((cfg / 'race.ini').read_bytes(), track=P['pista'], car=a.coche, skin=a.skin, config_track=P['layout'] or None, session_type=1, duration_minutes=60))
        env = dict(os.environ, USERPROFILE=str(a.perfil)); t0 = time.time(); pr = subprocess.Popen([str(Path(a.ac) / 'acs.exe')], cwd=a.ac, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        gr = subprocess.Popen(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(Path(__file__).with_name('grabar_audio.ps1')), '-Salida', str(sal / 'audio.wav'), '-Segundos', str(a.tope), '-Parar', str(parar)], stdout=open(sal / 'grabador.txt', 'w'), stderr=subprocess.STDOUT)
        c = [sys.executable, str(Path(__file__).with_name('conducir_ac.py')), '--prueba', a.prueba, '--salida', a.salida, '--auto', '1', '--velocidades', a.velocidades] + (['--solo-medir'] if a.modo == 'linea' else [])
        print('conductor', vigilar(subprocess.Popen(c), marca, a.tope))
    except UsuarioVolvio as e:
        corte = str(e)
    finally:
        parar.write_text('1')
        if gr:
            try: gr.wait(20)
            except subprocess.TimeoutExpired: gr.kill()
        if pr and pr.poll() is None: subprocess.run(['taskkill', '/PID', str(pr.pid), '/T', '/F'], capture_output=True)   # sólo el AC que abrió este script
        time.sleep(2)
        for p, b in antes.items():
            if b: shutil.copy2(b, p)
            elif p.is_file(): p.unlink()
        release(DUENO)
    if corte:
        for n in ('audio.wav', 'audio.json'): (sal / n).unlink(missing_ok=True)
        (sal / 'ABORTADA.txt').write_text(corte, encoding='utf8')
    logs = Path(P['cfg']).parent / 'logs'
    for n in ('log.txt', 'custom_shaders_patch.log', 'errors.txt'):
        if (logs / n).is_file(): shutil.copy2(logs / n, sal / n)
    ok = all(sha256_file(PERSONAL / n) == h for n, h in pers.items()); print('configuración personal intacta:', ok)
    lg = (sal / 'custom_shaders_patch.log'); print('líneas de charcos.lua en el log:', [q.strip()[-200:] for q in lg.read_text(encoding='utf8', errors='replace').splitlines() if '[charcos]' in q][:8] if lg.is_file() else 'sin log')
    if not ok: raise SystemExit('CAMBIÓ un archivo personal: revisar ' + str(PERSONAL))
    if corte: raise SystemExit('CORRIDA ABORTADA: ' + corte + '. Repetir con otra carpeta de salida.')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--prueba', required=True); p.add_argument('--salida', required=True); p.add_argument('--modo', choices=('custom', 'linea'), default='custom'); p.add_argument('--velocidades', default='25,45,70'); p.add_argument('--solo-agua', action='store_true')
    p.add_argument('--ac', default=r'D:\steam\steamapps\common\assettocorsa'); p.add_argument('--perfil', default=r'C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile'); p.add_argument('--coche', default='ks_audi_a1s1'); p.add_argument('--skin', default='00_sepang_blue_pearl_effect_br')
    p.add_argument('--tope', type=int, default=2400); p.add_argument('--ocio', type=float, default=6, help='minutos sin teclado ni mouse antes de abrir AC'); p.add_argument('--espera-max', type=float, default=480, help='minutos que espera como mucho a que la PC quede libre'); p.add_argument('--ejecutar', action='store_true'); a = p.parse_args()
    if not a.ejecutar: print(json.dumps(plan(a), ensure_ascii=False, indent=1)); print('Plan solamente. Para abrir AC: --ejecutar (avisar antes: usa la PC y graba lo que suena)')
    else: ejecutar(a)
