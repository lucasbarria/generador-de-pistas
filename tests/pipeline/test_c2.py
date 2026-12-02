import struct
import tempfile
import unittest
from pathlib import Path

from tools.pipeline.ai_files import (DEFAULT_HINTS, generate_ai_hints, generate_pit_lane,
                                     parse_ai, stage_ai_files)
from tools.pipeline.common import PipelineError, sha256_file
from tools.pipeline.race_config import build_ai_race_ini
from tools.pipeline.replay_retarget import retarget_replay


def make_fast_lane(path: Path, count: int = 40) -> Path:
    raw = bytearray(struct.pack('<ii', 7, count))
    for stride in (16, 16, 16, 16, 16, 12):
        raw.extend(bytes((i % 256) for i in range(count * stride)))
    raw.extend(b'\x00' * 16)
    path.write_bytes(raw)
    return path


def make_replay(path: Path, old: str = 'rio_grande_visual_v3') -> Path:
    name = old.encode('ascii')
    body = b'HEADER' + struct.pack('<i', len(name)) + name + b'MIDDLE\nTRACK=' + name + b'\nTAIL'
    path.write_bytes(body)
    return path


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_reescribe_ambas_referencias_y_no_toca_original(self):
        src = make_replay(self.dir / 'orig.acreplay')
        before = sha256_file(src)
        dst = self.dir / 'copia.acreplay'
        res = retarget_replay(src, dst, old_track='rio_grande_visual_v3',
                              new_track='rio_grande_visual_v4', run_dir=self.dir)
        self.assertEqual(len(res.occurrences), 2)
        self.assertEqual(res.source_sha_before, before)
        self.assertEqual(res.source_sha_after, before)
        data = dst.read_bytes()
        self.assertNotIn(b'rio_grande_visual_v3', data)
        self.assertEqual(data.count(b'rio_grande_visual_v4'), 2)
        self.assertEqual(struct.unpack_from('<i', data, 6)[0], 20)
        self.assertTrue(res.manifest.is_file())
        with self.assertRaises(PipelineError):
            retarget_replay(src, dst, old_track='rio_grande_visual_v3',
                            new_track='rio_grande_visual_v4')

    def test_rechaza_nombre_de_distinto_largo(self):
        src = make_replay(self.dir / 'orig.acreplay')
        with self.assertRaises(PipelineError):
            retarget_replay(src, self.dir / 'x.acreplay',
                            old_track='rio_grande_visual_v3', new_track='otra')


class AITests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_parse_y_genera_pit_lane_valido(self):
        src = make_fast_lane(self.dir / 'fast_lane.ai', 40)
        self.assertEqual(parse_ai(src).count, 40)
        dst = self.dir / 'pit_lane.ai'
        info = generate_pit_lane(src, dst, fraction=0.25, min_points=4, run_dir=self.dir)
        self.assertEqual(info['pit_points'], 10)
        self.assertEqual(parse_ai(dst).count, 10)
        self.assertEqual(info['strategy'], 'fast_lane_prefix')
        with self.assertRaises(PipelineError):
            generate_pit_lane(src, dst)

    def test_stage_ai_files_y_hints(self):
        src = make_fast_lane(self.dir / 'fast_lane.ai', 40)
        root = self.dir / 'staging'
        staged = stage_ai_files(root, src)
        self.assertTrue((root / 'ai' / 'pit_lane.ai').is_file())
        text = (root / 'data' / 'ai_hints.ini').read_text(encoding='utf-8')
        self.assertIn('[HINT_0]', text)
        self.assertIn('VALUE=0.850', text)
        self.assertEqual(len(staged['ai_hints']['hints']), len(DEFAULT_HINTS))

    def test_race_ini_con_ia(self):
        base = b'[RACE]\nTRACK=rio_grande_visual_v3\nMODEL=ks_audi_a1s1\nCARS=1\n' \
               b'[SESSION_0]\nNAME=Practice\nTYPE=1\nSPAWN_SET=PIT\n' \
               b'[CAR_0]\nMODEL=-\nSKIN=azul\n' \
               b'[REPLAY]\nACTIVE=1\nFILENAME=x.acreplay\n'
        out = build_ai_race_ini(base, track='rio_grande_visual_v4',
                                car='ks_audi_a1s1', skin='azul', ai_count=1)
        text = out.decode('utf-8')
        self.assertIn('CARS=2', text)
        self.assertIn('TYPE=3', text)
        self.assertIn('SPAWN_SET=START', text)
        self.assertIn('[CAR_1]', text)
        self.assertIn('AI_LEVEL=100', text)
        self.assertIn('ACTIVE=0', text)
        self.assertEqual(text.count('[CAR_1]'), 1)
        twice = build_ai_race_ini(out, track='rio_grande_visual_v4',
                                  car='ks_audi_a1s1', skin='azul', ai_count=1)
        self.assertEqual(twice.decode('utf-8').count('[CAR_1]'), 1)

    def test_race_ini_clasificacion_sin_semforo(self):
        base = b'[RACE]\nTRACK=x\nMODEL=ks_audi_a1s1\nCARS=1\n' \
               b'[SESSION_0]\nNAME=Practice\nTYPE=1\nSPAWN_SET=PIT\n' \
               b'[CAR_0]\nMODEL=-\n'
        out = build_ai_race_ini(base, track='rio_grande_varpilot',
                                car='ks_audi_a1s1', skin='azul', ai_count=1,
                                session_type=2).decode('utf-8')
        self.assertIn('TYPE=2', out)
        self.assertIn('SPAWN_SET=START', out)
        self.assertIn('NAME=Qualifying', out)

    def test_race_ini_jugador_estacionado_sin_ia(self):
        from tools.pipeline.race_config import build_parked_player_race_ini
        base = (b'[RACE]\nTRACK=rio_grande_visual_v3\nMODEL=-\nCARS=2\n'
                b'[SESSION_0]\nNAME=Race\nTYPE=3\nDURATION_MINUTES=0\nSPAWN_SET=START\n'
                b'[CAR_0]\nMODEL=ks_audi_r8_ctse\nSKIN=rojo\n'
                b'[CAR_1]\nMODEL=ks_audi_a1s1\nSKIN=azul\n'
                b'[REPLAY]\nACTIVE=1\nFILENAME=viejo.acreplay\n')
        out = build_parked_player_race_ini(
            base, track='rio_grande_varpilot', car='ks_audi_a1s1', skin='azul',
            config_track='var_a_bigstones').decode('utf-8')
        self.assertIn('CARS=1', out)
        self.assertIn('TRACK=rio_grande_varpilot', out)
        self.assertIn('CONFIG_TRACK=var_a_bigstones', out)
        self.assertIn('TYPE=1', out)
        self.assertIn('DURATION_MINUTES=10', out)
        self.assertIn('SPAWN_SET=START', out)
        self.assertIn('ACTIVE=0', out)
        self.assertNotIn('[CAR_1]', out)
        # CAR_0 pasa de espectador a auto estacionado con el modelo pedido.
        i0 = out.index('[CAR_0]')
        block0 = out[i0:out.index('[', i0 + 1)] if '[' in out[i0 + 1:] else out[i0:]
        self.assertIn('MODEL=ks_audi_a1s1', block0)
        twice = build_parked_player_race_ini(
            out.encode('utf-8'), track='rio_grande_varpilot',
            car='ks_audi_a1s1', skin='azul', config_track='var_a_bigstones')
        self.assertEqual(twice.decode('utf-8').count('[CAR_1]'), 0)
        self.assertEqual(twice.decode('utf-8').count('[CAR_0]'), 1)


if __name__ == '__main__':
    unittest.main()
