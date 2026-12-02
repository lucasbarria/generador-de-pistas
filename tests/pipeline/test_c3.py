import csv
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image

from tools.pipeline.ac_lock import ACLockError, require_ac_free
from tools.pipeline.capture_ac import ReplayTarget, _capture_validated, _parse_positions, capture_run
from tools.pipeline.common import PipelineError, ini_get, write_json
from tools.pipeline.image_audit import audit, metrics
from tools.pipeline.ocr import hud_words
from tools.pipeline.session_profile import assert_camera_fixed, read_camera_state, prepare_profile
from tools.pipeline.telemetry import evaluate, find_pos_window, select_live


def make_csv(path: Path, start: float, positions, step: float = 0.1, rows: int = 40):
    with path.open('w', encoding='utf-8', newline='') as f:
        w = csv.writer(f)
        w.writerow(['t', 'pos', 'kmh', 'gear', 'rpm'])
        for i in range(rows):
            w.writerow([f'{start + i * step:.4f}', f'{positions(i):.4f}',
                        '60', '4', '5000'])
    os_time = start + (rows - 1) * step
    import os
    os.utime(path, (os_time, os_time))
    return path


class TelemetryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_rechaza_csv_viejo_y_pos_estancado(self):
        now = 1_800_000_000.0
        old = make_csv(self.dir / 'rg_cal_old.csv', now - 3600, lambda i: min(0.01 * i, 0.9969))
        res = evaluate(old, now=now)
        self.assertFalse(res.ok)
        self.assertTrue(any('viejo' in r or 'terminada' in r for r in res.reasons))
        stuck = make_csv(self.dir / 'rg_cal_new.csv', now - 2, lambda i: 0.9969)
        res = evaluate(stuck, now=now)
        self.assertFalse(res.ok)
        self.assertTrue(any('no avanza' in r or 'terminada' in r for r in res.reasons))

    def test_acepta_csv_vivo_con_pos_avanzando(self):
        now = 1_800_000_000.0
        live = make_csv(self.dir / 'rg_cal_live.csv', now - 4, lambda i: 0.1 + 0.01 * i)
        res = evaluate(live, now=now)
        self.assertTrue(res.ok, res.reasons)
        self.assertGreater(res.advanced, 0.002)
        self.assertIsNotNone(find_pos_window(res, 0.3, 0.01))
        self.assertIsNone(find_pos_window(res, 0.9, 0.01))
        with self.assertRaises(PipelineError):
            select_live(self.dir / 'vacios', now=now)
        selected = select_live(self.dir, now=now)
        self.assertEqual(selected.path.name, 'rg_cal_live.csv')


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_detecta_hud_y_texto_en_bordes(self):
        img = self.dir / 'hud.png'
        Image.new('RGB', (640, 360), (80, 120, 90)).save(img)
        words = [{'text': 'LAPTIME', 'x': 20, 'y': 10, 'w': 80, 'h': 12}]
        self.assertEqual(hud_words(words), ['LAPTIME'])
        v = audit(img, words)
        self.assertFalse(v['ok'])
        self.assertTrue(any('HUD' in r for r in v['reasons']))

    def test_detecta_bloque_negro_y_duplicado(self):
        img = self.dir / 'block.png'
        arr = np.full((360, 640, 3), (90, 110, 100), dtype=np.uint8)
        arr[:120, :200] = 0
        Image.fromarray(arr).save(img)
        v1 = audit(img, [], previous_hashes=[])
        self.assertFalse(v1['ok'])
        self.assertTrue(any('negros' in r for r in v1['reasons']))
        v2 = audit(img, [], previous_hashes=[v1['metrics']['ahash']])
        self.assertTrue(any('repetida' in r for r in v2['reasons']))

    def test_imagen_limpia_pasa(self):
        img = self.dir / 'clean.png'
        rng = np.random.default_rng(7)
        arr = rng.integers(60, 180, (360, 640, 3), dtype=np.uint8)
        Image.fromarray(arr).save(img)
        v = audit(img, [])
        self.assertTrue(v['ok'], v['reasons'])
        self.assertGreater(v['metrics']['sharpness'], 8)

    def test_cluster_negro_s2(self):
        img = self.dir / 's2.png'
        arr = np.full((360, 640, 3), (150, 160, 150), dtype=np.uint8)
        arr[200:260, 500:620] = 2
        Image.fromarray(arr).save(img)
        v = audit(img, [])
        self.assertFalse(v['ok'])
        self.assertTrue(any('cluster casi negro S2' in r for r in v['reasons']), v['reasons'])

    def test_toast_esquina_inferior_derecha(self):
        img = self.dir / 'toast.png'
        arr = np.full((360, 640, 3), (200, 210, 200), dtype=np.uint8)
        yy, xx = np.mgrid[290:360, 520:640]
        arr[290:360, 520:640] = np.where((xx + yy) % 8 < 4, 10, 235)[..., None]
        Image.fromarray(arr.astype(np.uint8)).save(img)
        v = audit(img, [])
        self.assertFalse(v['ok'])
        self.assertTrue(any('toast' in r for r in v['reasons']), v['reasons'])


class ProfileTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.profile = Path(self.tmp.name) / 'profile'
        cfg = self.profile / 'cfg'
        cfg.mkdir(parents=True)
        (cfg / 'camera_manager.ini').write_text('[LAST_CAMERA]\nMODE=0\nDRIVABLE_MODE=0\n', encoding='utf-8')
        (cfg / 'controls.ini').write_text('[ACTION_CHANGE_CAMERA]\nKEY=0x43\nXBOXBUTTON=BACK\n', encoding='utf-8')
        (cfg / 'python.ini').write_text('[CHAT]\nACTIVE=1\n[GMETER]\nACTIVE=1\n'
                                        '[RG_TELEMETRIA]\nACTIVE=1\n[RG_CAL]\nACTIVE=1\n', encoding='utf-8')

    def test_preparo_y_verifico_camara_fija(self):
        run = Path(self.tmp.name) / 'run'
        with mock.patch('tools.pipeline.session_profile.PERSONAL_RACE',
                        Path(self.tmp.name) / 'no_existe_race.ini'):
            info = prepare_profile(self.profile, run, camera_mode='0')
        self.assertEqual(info['camera']['change_camera_key'], '-1')
        self.assertEqual(info['camera']['hud_apps']['RG_CAL'], '1')
        self.assertEqual(len(info['backups']), 3)
        self.assertEqual(assert_camera_fixed(self.profile, info)['mode'], '0')
        cfg = self.profile / 'cfg'
        (cfg / 'controls.ini').write_text('[ACTION_CHANGE_CAMERA]\nKEY=0x43\n', encoding='utf-8')
        with self.assertRaises(PipelineError):
            assert_camera_fixed(self.profile, info)

    def test_preparo_habilita_app_de_camaras_verificadas(self):
        run = Path(self.tmp.name) / 'run_views'
        with mock.patch('tools.pipeline.session_profile.PERSONAL_RACE',
                        Path(self.tmp.name) / 'no_existe_race.ini'):
            info = prepare_profile(self.profile, run, camera_mode='0', closeup_app=True)
        py = (self.profile / 'cfg' / 'python.ini').read_bytes()
        self.assertEqual(ini_get(py, 'RG_CAM_VIEWS', 'ACTIVE'), '1')
        self.assertEqual(info['camera']['hud_apps']['RG_CAM_VIEWS'], '1')
        self.assertEqual(assert_camera_fixed(self.profile, info)['hud_apps']['RG_CAM_VIEWS'], '1')


class CaptureGateTests(unittest.TestCase):
    def test_captura_aborta_con_lock_antes_de_tocar_ac(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        lock = Path(tmp.name) / 'AC_EN_USO.lock'
        lock.write_text('owner=coordinador\nsince=x\nreason=y\n', encoding='utf-8')
        with mock.patch('tools.pipeline.capture_ac.require_ac_free',
                        lambda action: require_ac_free(action, path=lock)), \
             mock.patch('tools.pipeline.capture_ac.find_ac_windows') as find:
            with self.assertRaises(ACLockError):
                capture_run(profile=Path('x'), csv_dir=Path('y'), positions=[0.1],
                            output=Path(tmp.name) / 'out')
            find.assert_not_called()

    def test_reintenta_hasta_que_desaparece_la_barra_de_replay(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = Path(tmp.name)
        target = ReplayTarget('sector_01.png', 1, 0.1, 1.0, None, None)
        events = []
        sleeps = []
        buf = bytes(8 * 8 * 4)
        with mock.patch('tools.pipeline.capture_ac.capture_client',
                        return_value=(buf, 8, 8, {'size': [8, 8]})), \
             mock.patch('tools.pipeline.capture_ac.run_ocr',
                        side_effect=[[{'text': 'REWIND'}], [{'text': 'REWIND'}], []]), \
             mock.patch('tools.pipeline.capture_ac.audit',
                        return_value={'ok': True, 'reasons': [],
                                      'metrics': {'ahash': 'abc'}}):
            got = _capture_validated(out, target, 1, {}, [], events.append, sleeps.append)
        self.assertEqual(got['ocr_words'], [])
        tries = [e for e in events if e['event'] == 'CAPTURE_TRY']
        hides = [e for e in events if e['event'] == 'REPLAY_BAR_HIDE']
        self.assertEqual(len(tries), 3)
        self.assertEqual(len(hides), 3)
        self.assertEqual(sleeps, [1.0, 1.0])
        self.assertTrue((out / 'sector_01.png').is_file())
        self.assertTrue((out / 'sector_01.rechazado_intento1.png').is_file())
        self.assertTrue((out / 'sector_01.rechazado_intento2.png').is_file())

    def test_validado_falla_sin_abortar_y_guarda_evidencia_FAIL(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = Path(tmp.name)
        target = ReplayTarget('sector_02.png', 2, 0.3, 1.0, None, None)
        events = []
        sleeps = []
        buf = bytes(8 * 8 * 4)
        with mock.patch('tools.pipeline.capture_ac.capture_client',
                        return_value=(buf, 8, 8, {'size': [8, 8]})), \
             mock.patch('tools.pipeline.capture_ac.run_ocr', return_value=[]), \
             mock.patch('tools.pipeline.capture_ac.audit',
                        return_value={'ok': False, 'reasons': ['black_cluster_area_px'],
                                      'metrics': {'ahash': 'abc'}}):
            got = _capture_validated(out, target, 1, {}, [], events.append, sleeps.append,
                                     retries=2)
        self.assertFalse(got['accepted'])
        self.assertEqual(got['fail']['name'], 'sector_02')
        self.assertTrue((out / 'sector_02.png').is_file())
        self.assertTrue((out / 'sector_02.rechazado_intento2.png').is_file())
        fail = json.loads((out / 'sector_02.FAIL.json').read_text(encoding='utf-8'))
        self.assertEqual(fail['reasons'], ['black_cluster_area_px'])
        self.assertEqual(len([e for e in events if e['event'] == 'CAPTURE_TRY']), 2)

    def test_parse_posiciones(self):
        self.assertEqual(_parse_positions('0.1, 0.25,0.9'), [0.1, 0.25, 0.9])
        with self.assertRaises(PipelineError):
            _parse_positions('0.1, abc')
        with self.assertRaises(PipelineError):
            _parse_positions('1.2')


if __name__ == '__main__':
    unittest.main()
