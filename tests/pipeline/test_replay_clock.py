import json
import tempfile
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest import mock

import numpy as np

from tools.pipeline import capture_ac
from tools.pipeline.common import PipelineError
from tools.pipeline.replay_clock import (DEFAULT_SECTOR_POSITIONS, ReplayClock,
                                         load_targets, pos_at_time, read_rows,
                                         targets_from_csv)
from tools.pipeline.win32_window import Rect, WindowInfo

ROWS = [(0, 0.0), (1, 0.1), (2, 0.2), (3, 0.3), (4, 0.4),
        (5, 0.05), (6, 0.3), (7, 0.6), (8, 0.9), (9, 0.999)]


class ReplayClockTests(unittest.TestCase):
    def test_targets_respeta_reset_de_lap_timer(self):
        with tempfile.TemporaryDirectory() as tmp:
            csv = Path(tmp) / 'rg_cal_original.csv'
            csv.write_text('t,pos,kmh\n' + ''.join(f'{t},{p},60\n' for t, p in ROWS),
                           encoding='utf-8')
            info = targets_from_csv(csv, [0.15, 0.5, 0.8])
            self.assertEqual(info['t_inicio_vuelta_rel'], 1)
            self.assertEqual(len(info['reinicios_pos_rel']), 1)
            sectores = info['sectores']
            self.assertAlmostEqual(sectores[0]['replay_time_s'], 0.5)
            self.assertAlmostEqual(sectores[1]['replay_time_s'], 5.667, places=3)
            self.assertAlmostEqual(sectores[1]['lap_time_s'], 1.667, places=3)
            self.assertEqual(sectores[1]['segment_offset_s'], 4)
            self.assertAlmostEqual(pos_at_time(read_rows(csv), 1, 5.667), 0.5, places=3)

    def test_reloj_descuenta_pausas_y_calcula_disparo(self):
        clock = ReplayClock()
        clock.anchor(10.0, monotonic_t=100.0)
        self.assertEqual(clock.wall_target(20.0, lead_s=0), 110.0)
        clock.add_pause(105.0, monotonic_t=110.0)
        self.assertEqual(clock.wall_target(20.0, lead_s=0), 115.0)
        self.assertEqual(clock.replay_time_at(monotonic_t=115.0), 20.0)

    def test_load_targets_multi_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'targets.json'
            path.write_text(json.dumps({'targets': DEFAULT_SECTOR_POSITIONS,
                                        'versiones': {'v3': {'csv': 'x.csv'}}}), encoding='utf-8')
            self.assertEqual(load_targets(path, 'v3')['csv'], 'x.csv')
            with self.assertRaises(PipelineError):
                load_targets(path)


class ReplayPlanTests(unittest.TestCase):
    def setUp(self):
        self.info = {'csv': 'x.csv', 't_inicio_vuelta_rel': 1,
                     'sectores': [
                         {'sector': i, 'pos': p, 'replay_time_s': 10.0 + i,
                          'lap_time_s': 10.0 + i, 'segment_offset_s': 0}
                         for i, p in enumerate(DEFAULT_SECTOR_POSITIONS, 1)]}

    def test_plan_incluye_9_capturas_y_nombres_validados(self):
        plan = capture_ac.build_replay_plan(self.info, allow_camera_keys=True)
        self.assertEqual(len(plan), 9)
        self.assertEqual(plan[0].name, 'sector_01_pos1554.png')
        self.assertEqual(plan[3].name, 'lateral_sector_03_pos0454.png')
        self.assertEqual(plan[7].name, 'lateral_sector_06_pos0909.png')
        self.assertEqual(plan[7].camera_key, 'F5')
        self.assertEqual(plan[8].name, 'sector_07_pos9893.png')
        with self.assertRaises(PipelineError):
            capture_ac.build_replay_plan(self.info)

    def test_plan_con_primer_plano_no_cuenta_como_captura_de_las_9(self):
        plan = capture_ac.build_replay_plan(self.info, allow_camera_keys=True,
                                            include_closeup=True)
        self.assertEqual(len(plan), 10)
        closeups = [t for t in plan if t.closeup]
        self.assertEqual(len(closeups), 1)
        self.assertEqual(closeups[0].name, 'primer_plano_sector_02_pos3076.png')
        self.assertEqual(closeups[0].camera_key, 'F7')
        self.assertEqual(closeups[0].replay_time_s, plan[1].replay_time_s)
        # Sigue habiendo exactamente 9 targets de las compuertas A/B.
        self.assertEqual(len([t for t in plan if not t.closeup]), 9)

    def test_plan_v6_incluye_poses_de_referencia_sin_contar_en_las_9(self):
        plan = capture_ac.build_replay_plan(self.info, allow_camera_keys=True,
                                            include_closeup=True,
                                            include_reference_poses=True)
        poses = [t for t in plan if t.pose]
        self.assertEqual([t.pose for t in poses], ['rbr_ref', 'tile_far'])
        self.assertEqual(len(poses), 2)
        self.assertEqual([t.camera_key for t in poses], ['F7', 'F7'])
        self.assertEqual(len([t for t in plan if not t.closeup and not t.pose]), 9)
        with self.assertRaises(PipelineError):
            capture_ac.build_replay_plan(self.info, include_reference_poses=True)


class ReplayCaptureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.profile = self.root / 'profile'
        cfg = self.profile / 'cfg'
        cfg.mkdir(parents=True)
        (cfg / 'camera_manager.ini').write_text('[LAST_CAMERA]\nMODE=0\nDRIVABLE_MODE=0\n', encoding='utf-8')
        (cfg / 'controls.ini').write_text('[ACTION_CHANGE_CAMERA]\nKEY=0x43\n', encoding='utf-8')
        (cfg / 'python.ini').write_text('[CHAT]\nACTIVE=0\n[GMETER]\nACTIVE=0\n'
                                        '[RG_TELEMETRIA]\nACTIVE=0\n[RG_CAL]\nACTIVE=1\n',
                                        encoding='utf-8')
        # p = t/100, primer movimiento en t=1; replay_time = t - 1.
        self.rows = [(t, t / 100.0) for t in range(0, 101)]
        self.info = {'csv': str(self.root / 'original.csv'), 't_inicio_vuelta_rel': 1,
                     'sectores': [
                         {'sector': i, 'pos': p, 'replay_time_s': round(p * 100 - 1, 3),
                          'lap_time_s': round(p * 100 - 1, 3), 'segment_offset_s': 0}
                         for i, p in enumerate(DEFAULT_SECTOR_POSITIONS, 1)]}

    def test_captura_por_reloj_con_laterales_y_ocr_limpio(self):
        class FakeClock:
            now = 1000.0

            def monotonic(self):
                return self.now

            def sleep(self, seconds):
                self.now += max(0.0, seconds)

        clock = FakeClock()
        state = {'status': 1, 'iCurrentTime': 500, 'replayTimeMultiplier': 1.0}
        keys: list[str] = []

        def key_sender(combo, win):
            keys.append(combo)
            if combo == 'CTRL+SPACE':
                state['replayTimeMultiplier'] = 0.0 if state['replayTimeMultiplier'] else 1.0
            return True

        counter = {'n': 0}

        def fake_capture(hwnd):
            counter['n'] += 1
            arr = np.random.default_rng(counter['n']).integers(60, 180, (64, 64, 3), dtype=np.uint8)
            bgra = np.dstack((arr[:, :, 2], arr[:, :, 1], arr[:, :, 0],
                              np.full((64, 64), 255, dtype=np.uint8)))
            return (bgra.tobytes(), 64, 64,
                    {'window_rect': [0, 0, 64, 64], 'crop': {}, 'size': [64, 64]})

        win = WindowInfo(hwnd=1, pid=2, title='AC', class_name='', rect=Rect(0, 0, 64, 64),
                         visible=True, cloaked=False, process_path='acs.exe')
        patches = [
            mock.patch('time.monotonic', clock.monotonic),
            mock.patch('tools.pipeline.capture_ac.require_ac_free', lambda *a: None),
            mock.patch('tools.pipeline.capture_ac.find_ac_windows', lambda: [win]),
            mock.patch('tools.pipeline.capture_ac.topmost', lambda hwnd: nullcontext()),
            mock.patch('tools.pipeline.capture_ac.wait_for_focus',
                       lambda *a, **k: {'ok': True, 'overlaps': []}),
            mock.patch('tools.pipeline.capture_ac.inspect_window', lambda hwnd: win),
            mock.patch('tools.pipeline.capture_ac.capture_client', fake_capture),
            mock.patch('tools.pipeline.capture_ac.run_ocr', lambda png: []),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

        result = capture_ac.capture_replay_run(
            profile=self.profile, output=self.root / 'out', target_info=self.info,
            rows=self.rows, version='v3', allow_camera_keys=True,
            state_reader=lambda: state, key_sender=key_sender, sleep=clock.sleep)
        self.assertTrue(result['ok'], result.get('reason'))
        self.assertEqual(len(result['captures']), 9)
        names = [Path(r['png']).name for r in result['captures']]
        self.assertIn('lateral_sector_03_pos0454.png', names)
        self.assertIn('lateral_sector_06_pos0909.png', names)
        self.assertEqual(keys.count('CTRL+R'), 1)
        self.assertEqual(keys.count('CTRL+SPACE'), 18)
        self.assertIn('F7', keys)
        self.assertIn('F5', keys)
        self.assertEqual(keys.count('F4'), 3)  # base + 2 restauraciones
        self.assertTrue((self.root / 'out' / 'capturas.json').is_file())
        validas = [p for p in (self.root / 'out').glob('*.png')
                   if '.rechazado_intento' not in p.name]
        self.assertEqual(len(validas), 9)


if __name__ == '__main__':
    unittest.main()
