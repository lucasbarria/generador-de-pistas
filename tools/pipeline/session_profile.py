"""Preparación y verificación del perfil aislado de AC para capturas.

La cámara queda fija **por configuración**: ``camera_manager.ini`` guarda el
modo elegido y ``controls.ini`` desactiva la tecla de cambio de cámara. El
capturador solo lee esos archivos y aborta si cambiaron. `race.ini` personal
se lee para verificar su SHA, nunca se escribe.
"""
from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

from .common import PipelineError, copy2, ini_get, ini_set, ini_set_or_add, sha256_file

DEFAULT_PROFILE = Path(r'C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile\Documents\Assetto Corsa')
PERSONAL_RACE = Path(r'C:\Users\Lucas\Documents\Assetto Corsa\cfg\race.ini')


@dataclass(frozen=True)
class CameraState:
    mode: str | None
    drivable_mode: str | None
    change_key: str | None
    change_pad: str | None
    hud: dict[str, str]

    def as_dict(self) -> dict:
        return {'mode': self.mode, 'drivable_mode': self.drivable_mode,
                'change_camera_key': self.change_key, 'change_camera_pad': self.change_pad,
                'hud_apps': self.hud}


def read_camera_state(profile_dir: Path) -> CameraState:
    cfg = Path(profile_dir) / 'cfg'
    cm = cfg / 'camera_manager.ini'
    controls = cfg / 'controls.ini'
    py = cfg / 'python.ini'
    for p in (cm, controls, py):
        if not p.is_file():
            raise PipelineError(f'Falta archivo del perfil aislado: {p}')
    cmb = cm.read_bytes()
    cb = controls.read_bytes()
    pyb = py.read_bytes()
    hud = {}
    for app in ('CHAT', 'GMETER', 'RG_TELEMETRIA', 'RG_CAL', 'RG_CAM_VIEWS'):
        hud[app] = ini_get(pyb, app, 'ACTIVE', '') or '(ausente)'
    return CameraState(
        mode=ini_get(cmb, 'LAST_CAMERA', 'MODE'),
        drivable_mode=ini_get(cmb, 'LAST_CAMERA', 'DRIVABLE_MODE'),
        change_key=ini_get(cb, 'ACTION_CHANGE_CAMERA', 'KEY'),
        change_pad=ini_get(cb, 'ACTION_CHANGE_CAMERA', 'XBOXBUTTON'),
        hud=hud,
    )


def prepare_profile(profile_dir: Path, run_dir: Path, *, camera_mode: str = '0',
                    drivable_mode: str = '0', allow_camera_keys: bool = False,
                    closeup_app: bool = False) -> dict:
    """Backup + escritura mínima en el perfil aislado. No lanza AC ni envía teclas.

    ``allow_camera_keys=True`` conserva la tecla de cambio de cámara del perfil
    (necesaria para las laterales F7/F5 validadas); por defecto se desactiva.
    """
    profile_dir, run_dir = Path(profile_dir), Path(run_dir)
    cfg = profile_dir / 'cfg'
    cm, controls, py = cfg / 'camera_manager.ini', cfg / 'controls.ini', cfg / 'python.ini'
    for p in (cm, controls, py):
        if not p.is_file():
            raise PipelineError(f'Falta archivo del perfil aislado: {p}')
    backup_dir = run_dir / 'profile_backups'
    backup_dir.mkdir(parents=True, exist_ok=True)
    personal_before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None

    for p in (cm, controls, py):
        dst = backup_dir / f'{p.name}.{p.stat().st_size}.{sha256_file(p)[:12]}.bak'
        if not dst.exists():
            copy2(p, dst)

    data = ini_set(cm.read_bytes(), 'LAST_CAMERA', 'MODE', camera_mode)
    data = ini_set(data, 'LAST_CAMERA', 'DRIVABLE_MODE', drivable_mode)
    cm.write_bytes(data)

    controls_data = controls.read_bytes()
    if allow_camera_keys:
        state_before = read_camera_state(profile_dir)
        if not state_before.change_key or state_before.change_key == '-1':
            raise PipelineError('Se pidieron teclas de cámara, pero el perfil no tiene ACTION_CHANGE_CAMERA.KEY usable')
    else:
        controls_data = ini_set(controls_data, 'ACTION_CHANGE_CAMERA', 'KEY', '-1')
        controls_data = ini_set(controls_data, 'ACTION_CHANGE_CAMERA', 'XBOXBUTTON', '-1')
    controls.write_bytes(controls_data)

    data = py.read_bytes()
    if closeup_app:
        # El app instalado es rg_cam_views (no el histórico rg_cam_closeup).
        # Sin esta sección CSP no importa el módulo y nunca escribe el ACK.
        data = ini_set_or_add(data, 'RG_CAM_VIEWS', 'ACTIVE', '1')
    # Apps vanilla que ensucian las capturas con OCR legible contra cielo
    # oscuro (FUEL/GEAR medidos en run_20261124_183853): se apagan solo en el
    # perfil aislado de capturas; el restore devuelve el python.ini original.
    # v12 (30/11, revisión 11:15): también los apps de HUD (TIMING/TEMPERATURE/
    # etc.) para capturas sin UI; el pedido era no ver el menú de sesión encima.
    for app in ('FUEL', 'GEAR', 'CHAT', 'GMETER', 'RG_TELEMETRIA', 'RG_AI_TELEMETRY',
                'TIMING', 'TEMPERATURE', 'TRACK_MAP', 'LAP_TIME', 'BEST_LAP',
                'DELTA', 'DRIFT', 'POSITION', 'PENALTIES', 'SERVER_INFO', 'TEAM_INFO'):
        data = ini_set_or_add(data, app, 'ACTIVE', '0')
    if ini_get(data, 'RG_CAL', 'ACTIVE') is None:
        raise PipelineError('RG_CAL no existe en python.ini: no habría telemetría')
    data = ini_set(data, 'RG_CAL', 'ACTIVE', '1')
    py.write_bytes(data)

    personal_after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    if personal_before != personal_after:
        raise PipelineError('El race.ini personal cambió durante la preparación')
    state = read_camera_state(profile_dir)
    return {'profile': str(profile_dir), 'camera': state.as_dict(),
            'personal_race_sha256': personal_after, 'personal_race_intact': True,
            'allow_camera_keys': allow_camera_keys, 'overwrote': False,
            'backups': sorted(str(p) for p in backup_dir.glob('*.bak'))}


def restore_profile(profile_dir: Path, run_dir: Path) -> dict:
    """Restaura los archivos del perfil aislado desde los backups de la corrida.

    Nunca escribe en el ``race.ini`` personal. Los backups se eligieron por
    contenido (nombre con SHA) para no restaurar una versión ajena.
    """
    profile_dir, run_dir = Path(profile_dir), Path(run_dir)
    cfg = profile_dir / 'cfg'
    backup_dir = run_dir / 'profile_backups'
    if not backup_dir.is_dir():
        raise PipelineError(f'No hay backups para restaurar: {backup_dir}')
    before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    restored = []
    for p in sorted(backup_dir.glob('*.bak')):
        if p.name.startswith('race.ini.'):
            target = cfg / 'race.ini'
        elif p.name.startswith('replay_race.ini.'):
            target = cfg / 'race.ini'
        elif p.name.startswith('camera_manager.ini.'):
            target = cfg / 'camera_manager.ini'
        elif p.name.startswith('controls.ini.'):
            target = cfg / 'controls.ini'
        elif p.name.startswith('python.ini.'):
            target = cfg / 'python.ini'
        else:
            continue
        if not target.is_file():
            raise PipelineError(f'No existe el destino del backup: {target}')
        shutil.copy2(p, target)
        restored.append({'backup': str(p), 'target': str(target)})
    after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    if before != after:
        raise PipelineError('El race.ini personal cambió durante la restauración')
    return {'restored': restored, 'personal_race_intact': True}


def assert_camera_fixed(profile_dir: Path, expected: dict | None) -> dict:
    """Compara el estado actual con el esperado; aborta si alguien lo cambió."""
    actual = read_camera_state(Path(profile_dir))
    if expected is None:
        return actual.as_dict()
    want = expected.get('camera', expected)
    checks = {
        'mode': (actual.mode, str(want.get('mode'))),
        'drivable_mode': (actual.drivable_mode, str(want.get('drivable_mode'))),
        'change_camera_key': (actual.change_key, str(want.get('change_camera_key', want.get('key', '-1')))),
        'hud_apps': (actual.hud, want.get('hud_apps', {'CHAT': '0', 'GMETER': '0',
                                                      'RG_TELEMETRIA': '0', 'RG_CAL': '1',
                                                      'RG_CAM_VIEWS': '1'})),
    }
    bad = [f'{k}: {got!r} != {exp!r}' for k, (got, exp) in checks.items() if got != exp]
    if bad:
        raise PipelineError('La cámara/HUD del perfil aislado cambió: ' + '; '.join(bad))
    return actual.as_dict()
