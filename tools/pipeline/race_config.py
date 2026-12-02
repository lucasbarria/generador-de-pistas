"""C2(b) — ``race.ini`` aislado para sesión con IA (noPractica).

El hallazgo de T4 fue que la sesión quedaba en briefing: se usó
``[SESSION_0] TYPE=1`` (Practice), donde AC vanilla no spawnea IA, con
``CARS=3`` pero sin bloques ``[CAR_1]`` -> ``invalid race configuration``.
Aquí se genera una carrera corta con un ``[CAR_1]`` completo.
"""
from __future__ import annotations

import re
from pathlib import Path

from .common import PipelineError, copy2, ini_get, ini_set, sha256_file

PERSONAL_RACE = Path(r'C:\Users\Lucas\Documents\Assetto Corsa\cfg\race.ini')
# SHA verificado por el coordinador en T6 antes de reproducir el replay v3.
PERSONAL_SHA_CONTROL = 'DE8E022469C38F5803024A71EF47D9FAE363D5FD96805994254C5AA1368759C4'


def _set_or_append(data: bytes, section: str, key: str, value: str) -> bytes:
    text = data.decode('utf-8', errors='replace')
    header = re.compile(rf'(?m)^\[{re.escape(section)}\]\s*$')
    if header.search(text):
        if ini_get(data, section, key) is not None:
            return ini_set(data, section, key, value)
        # La sección existe pero la clave no: se inserta antes de la siguiente.
        pat = re.compile(rf'(?ms)^\[{re.escape(section)}\]\s*$.*?(?=^\[|\Z)')
        block = pat.search(text).group(0)
        if not block.endswith('\n'):
            block += '\n'
        return pat.sub(lambda _m: block + f'{key}={value}\n', text, count=1).encode('utf-8')
    if not text.endswith('\n'):
        text += '\n'
    text += f'\n[{section}]\n{key}={value}\n'
    return text.encode('utf-8')


def _replace_section(data: bytes, section: str, body: dict[str, str]) -> bytes:
    text = data.decode('utf-8', errors='replace')
    header = f'[{section}]'
    pat = re.compile(rf'(?ms)^{re.escape(header)}\s*$.*?(?=^\[|\Z)')
    block = header + '\n' + ''.join(f'{k}={v}\n' for k, v in body.items()) + '\n'
    if pat.search(text):
        text = pat.sub(lambda _m: block, text, count=1)
    else:
        if not text.endswith('\n'):
            text += '\n'
        text += '\n' + block
    return text.encode('utf-8')


def build_ai_race_ini(base: bytes, *, track: str, car: str, skin: str,
                      ai_count: int = 1, ai_level: int = 100,
                      laps: int = 1, config_track: str | None = None,
                      session_type: int = 3, spawn_set: str = 'START',
                       duration_minutes: int | None = None) -> bytes:
    if ai_count < 1:
        raise PipelineError('ai_count debe ser >= 1')
    data = base
    race_pairs = [
        ('RACE', 'TRACK', track), ('RACE', 'MODEL', car), ('RACE', 'CARS', str(ai_count + 1)),
        ('RACE', 'AI_LEVEL', str(ai_level)), ('RACE', 'RACE_LAPS', str(laps)),
        ('RACE', 'JUMP_START_PENALTY', '0'), ('RACE', 'PENALTIES', '0'),
        ('REPLAY', 'FILENAME', ''), ('REPLAY', 'ACTIVE', '0'),
    ]
    if config_track:
        race_pairs.insert(1, ('RACE', 'CONFIG_TRACK', config_track))
    for section, key, value in race_pairs:
        data = _set_or_append(data, section, key, value)
    # En clasificación/práctica AC ignora LAPS y usa DURATION_MINUTES. Con 0
    # la sesión termina tras una sola vuelta ("CAR 1 RETIRED ... LC:1").
    # Se da tiempo suficiente para las vueltas pedidas; el runner corta en
    # cuanto la telemetría IA registra los cruces de meta esperados.
    if duration_minutes is None:
        duration_minutes = 0 if session_type == 3 else max(10, laps * 5)
    data = _replace_section(data, 'SESSION_0', {
        'NAME': ('Race' if session_type == 3 else
                 'Practice' if session_type == 1 else 'Qualifying'),
        'TYPE': str(session_type), 'DURATION_MINUTES': str(duration_minutes),
        # AC usa AC_START_* con SPAWN_SET=START. "GRID" no es un set válido en
        # race.ini: los IA caen al vacío. Ver run_20261124_083818.
        # TYPE=3 queda en "Starting light should show. TTS: inf" en este tramo
        # point-to-point; TYPE=2 (clasificación) no usa semáforo y permite
        # telemetría IA real sin depender de la cuenta de largada.
        'LAPS': str(laps), 'SPAWN_SET': spawn_set,
    })
    # CAR_0 conserva el slot del jugador (MODEL=-). Se eliminan IA sobrantes
    # de una preparación anterior y se escriben bloques consecutivos.
    data = re.sub(rb'(?ms)^\[CAR_[1-9][0-9]*\]\s*$.*?(?=^\[|\Z)', b'', data)
    for i in range(1, ai_count + 1):
        data = _replace_section(data, f'CAR_{i}', {
            'MODEL': car, 'MODEL_CONFIG': '', 'SKIN': skin,
            'AI_LEVEL': str(ai_level), 'DRIVER_NAME': f'PipelineAI{i}',
            'NATIONALITY': 'Argentina', 'NATION_CODE': 'ARG',
            'BALLAST': '0', 'RESTRICTOR': '0', 'SETUP': '',
        })
    if session_type == 3:
        # TYPE=3 con jugador espectador (MODEL=-) nunca largó: el log queda en
        # "Starting light should show. TTS: inf" (run_20261124_092308). Con un
        # auto real estacionado en AC_START_0 el semáforo tampoco contó en este
        # tramo (run_20261124_132606). Solo toca el race.ini del perfil aislado.
        for key, value in (('MODEL', car), ('MODEL_CONFIG', ''),
                           ('SKIN', skin), ('SETUP', '')):
            data = _set_or_append(data, 'CAR_0', key, value)
    else:
        # Determinismo entre sesiones: si una corrida TYPE=3 previa dejó
        # MODEL=car en CAR_0, las sesiones de telemetría vuelven a espectador
        # (modelo validado: el auto 0 no ocupa grilla y la IA larga sola).
        for key, value in (('MODEL', '-'), ('MODEL_CONFIG', ''), ('SETUP', '')):
            data = _set_or_append(data, 'CAR_0', key, value)
    return data


def build_parked_player_race_ini(base: bytes, *, track: str, car: str, skin: str,
                                  config_track: str | None = None,
                                  session_type: int = 1,
                                  duration_minutes: int = 10) -> bytes:
    """``race.ini`` con SOLO el auto del jugador estacionado en AC_START_0.

    Para capturas de cuneta/cordón en sesión viva: sin autos IA (nadie golpea
    al auto estacionado ni cruza el encuadre), sin replay, SPAWN_SET=START.
    Solo se escribe en el perfil aislado.
    """
    data = base
    for section, key, value in (
        ('RACE', 'TRACK', track), ('RACE', 'MODEL', car), ('RACE', 'CARS', '1'),
        ('REPLAY', 'FILENAME', ''), ('REPLAY', 'ACTIVE', '0'),
    ):
        data = _set_or_append(data, section, key, value)
    if config_track:
        data = _set_or_append(data, 'RACE', 'CONFIG_TRACK', config_track)
    data = _replace_section(data, 'SESSION_0', {
        'NAME': 'Practice' if session_type == 1 else 'Qualifying',
        'TYPE': str(session_type), 'DURATION_MINUTES': str(duration_minutes),
        'LAPS': '1', 'SPAWN_SET': 'START',
    })
    data = re.sub(rb'(?ms)^\[CAR_[1-9][0-9]*\]\s*$.*?(?=^\[|\Z)', b'', data)
    for key, value in (('MODEL', car), ('MODEL_CONFIG', ''),
                       ('SKIN', skin), ('SETUP', '')):
        data = _set_or_append(data, 'CAR_0', key, value)
    return data


def write_ai_profile(profile_dir: Path, run_dir: Path, *, track: str, car: str,
                     skin: str, ai_count: int = 1, laps: int = 1,
                     ai_level: int = 100, config_track: str | None = None,
                     session_type: int = 3, spawn_set: str = 'START') -> dict:
    """Backup y escritura del ``race.ini`` del perfil aislado. No lanza AC."""
    profile_dir, run_dir = Path(profile_dir), Path(run_dir)
    race = profile_dir / 'cfg' / 'race.ini'
    if not race.is_file():
        raise PipelineError(f'Falta race.ini del perfil aislado: {race}')
    personal_before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    backup_dir = run_dir / 'profile_backups'
    backup_dir.mkdir(parents=True, exist_ok=True)
    dst = backup_dir / f'race.ini.{sha256_file(race)[:12]}.bak'
    if not dst.exists():
        copy2(race, dst)
    base = race.read_bytes()
    out = build_ai_race_ini(base, track=track, car=car, skin=skin,
                            ai_count=ai_count, laps=laps,
                            ai_level=ai_level, config_track=config_track,
                            session_type=session_type, spawn_set=spawn_set)
    race.write_bytes(out)
    personal_after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    if personal_before != personal_after:
        raise PipelineError('El race.ini personal cambi? durante la preparaci?n')
    checks = {
        'track': ini_get(out, 'RACE', 'TRACK'),
        'config_track': ini_get(out, 'RACE', 'CONFIG_TRACK'),
        'cars': ini_get(out, 'RACE', 'CARS'),
        'session_type': ini_get(out, 'SESSION_0', 'TYPE'),
        'car_1_model': ini_get(out, 'CAR_1', 'MODEL'),
        'car_1_ai_level': ini_get(out, 'CAR_1', 'AI_LEVEL'),
        'replay_active': ini_get(out, 'REPLAY', 'ACTIVE'),
    }
    expected = {'track': track, 'config_track': config_track, 'cars': str(ai_count + 1),
                'session_type': str(session_type), 'car_1_model': car,
                'car_1_ai_level': str(ai_level), 'replay_active': '0'}
    if checks != expected:
        raise PipelineError(f'Verificaci?n de race.ini fall?: {checks} != {expected}')
    return {'profile': str(profile_dir), 'race_ini': str(race), 'backup': str(dst),
            'personal_race_sha256': personal_after, 'personal_race_intact': True,
            'overwrote': False, 'checks': checks}


def configure_replay_profile(profile_dir: Path, run_dir: Path, *, track: str, car: str,
                             replay: Path | str, require_control_sha: bool = True,
                             config_track: str | None = None) -> dict:
    """Configura el perfil aislado para reproducir un ``.acreplay`` (vía principal C2).

    Nunca toca el ``race.ini`` personal: exige que su SHA siga siendo el control
    verificado por el coordinador antes de escribir en el perfil aislado.
    ``config_track`` (layout del tramo varpilot) se escribe solo si se da.
    """
    profile_dir, run_dir = Path(profile_dir), Path(run_dir)
    race = profile_dir / 'cfg' / 'race.ini'
    replay = Path(replay)
    if not race.is_file():
        raise PipelineError(f'Falta race.ini del perfil aislado: {race}')
    if not replay.is_file():
        raise PipelineError(f'Falta el replay: {replay}')
    before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    if require_control_sha and before != PERSONAL_SHA_CONTROL:
        raise PipelineError(f'El race.ini personal cambió respecto del control '
                            f'({before} != {PERSONAL_SHA_CONTROL}); no se escribe nada')
    backup_dir = run_dir / 'profile_backups'
    backup_dir.mkdir(parents=True, exist_ok=True)
    dst = backup_dir / f'replay_race.ini.{sha256_file(race)[:12]}.bak'
    if not dst.exists():
        copy2(race, dst)
    data = race.read_bytes()
    pairs = [('RACE', 'TRACK', track), ('RACE', 'MODEL', car), ('RACE', 'CARS', '1'),
             ('REPLAY', 'FILENAME', str(replay.resolve())), ('REPLAY', 'ACTIVE', '1')]
    if config_track:
        pairs.insert(1, ('RACE', 'CONFIG_TRACK', config_track))
    for section, key, value in pairs:
        data = _set_or_append(data, section, key, value)
    race.write_bytes(data)
    after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    if before != after:
        raise PipelineError('El race.ini personal cambió durante la configuración de replay')
    checks = {'track': ini_get(data, 'RACE', 'TRACK'),
              'config_track': ini_get(data, 'RACE', 'CONFIG_TRACK'),
              'replay_file': ini_get(data, 'REPLAY', 'FILENAME'),
              'replay_active': ini_get(data, 'REPLAY', 'ACTIVE')}
    if checks['track'] != track or checks['replay_active'] != '1' or (checks['config_track'] or '') != (config_track or ''):
        raise PipelineError(f'Verificaci?n de replay fall?: {checks}')
    return {'profile': str(profile_dir), 'race_ini': str(race), 'backup': str(dst),
            'replay': str(replay.resolve()), 'personal_race_sha256': after,
            'personal_race_intact': True, 'overwrote': False, 'checks': checks}
