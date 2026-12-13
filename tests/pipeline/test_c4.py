import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

from tools.pipeline.artifacts import measure as measure_artifacts
from tools.pipeline.common import PipelineError
from tools.pipeline.external_tools import find_free_stage
from tools.pipeline.gates import evaluate
from tools.pipeline.install import install_zip
from tools.pipeline.performance import fps_regression
from tools.pipeline.report import ab_contact_sheet, contact_sheet

GEOM = {'ok': True, 'reasons': []}
CAPS = {'ok': True, 'captures': [
    {'name': f'sector_{i:02d}', 'audit': {'ok': True}, 'focus': {'ok': True}}
    for i in range(1, 10)]}


class GateTests(unittest.TestCase):
    def base(self, **kw):
        opts = dict(tests_ok=True, geometry_report=GEOM, personal_race_intact=True,
                    overwrite_free=True, captures=CAPS, run_dir=None)
        opts.update(kw)
        return opts

    def test_todo_pasa_con_optional_permitido(self):
        r = evaluate(**self.base(allow_missing_optional=True))
        self.assertEqual(r['status'], 'PASS', r['checks'])
        statuses = {c['name']: c['status'] for c in r['checks']}
        self.assertEqual(statuses['fps_sin_regresion'], 'SKIP')
        self.assertEqual(statuses['artefactos_no_regresan'], 'SKIP')

    def test_falla_sin_rendimiento_cuando_no_se_permite(self):
        with self.assertRaises(PipelineError):
            evaluate(**self.base())

    def test_falla_por_capturas_incompletas(self):
        caps = {'ok': True, 'captures': CAPS['captures'][:8]}
        with self.assertRaises(PipelineError) as cm:
            evaluate(**self.base(captures=caps, allow_missing_optional=True))
        self.assertIn('capturas_validas', str(cm.exception))

    def test_regresion_fps(self):
        cur = {'metrics': {'fps_mean': 54.0, 'fps_min': 45.0}}
        base = {'metrics': {'fps_mean': 60.0, 'fps_min': 50.0}}
        r = fps_regression(cur, base)
        self.assertTrue(r['ok'])
        cur['metrics']['fps_mean'] = 53.0
        r = fps_regression(cur, base)
        self.assertFalse(r['ok'])
        self.assertIn('11.67', str(r))

    def test_gate_artefactos_reales(self):
        perf = {'metrics': {'fps_mean': 60.0, 'fps_min': 50.0}}
        clean = {'images': 9, 'artifact_fails': [], 'black_cluster_max_px': 0, 'toast_count': 0}
        bad = {'images': 9, 'artifact_fails': ['sector_02: cluster'],
               'black_cluster_max_px': 9306, 'toast_count': 0}
        r = evaluate(**self.base(perf_current=perf, perf_base=perf,
                                 artifacts_current=clean, artifacts_base=clean))
        self.assertEqual(r['status'], 'PASS', r['checks'])
        with self.assertRaises(PipelineError) as cm:
            evaluate(**self.base(perf_current=perf, perf_base=perf,
                                 artifacts_current=bad, artifacts_base=clean))
        self.assertIn('artefactos_no_regresan', str(cm.exception))


class InstallAndReportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def make_zip(self):
        p = self.dir / 'track.zip'
        with zipfile.ZipFile(p, 'w') as z:
            z.writestr('content/tracks/v4/map.png', b'PNG')
        return p

    def test_instala_en_carpeta_nueva_y_no_sobrescribe(self):
        z = self.make_zip()
        root = self.dir / 'tracks'
        info = install_zip(z, 'v4', tracks_root=root)
        self.assertTrue((root / 'v4' / 'map.png').is_file())
        self.assertFalse(info['overwrote'])
        with self.assertRaises(PipelineError):
            install_zip(z, 'v4', tracks_root=root)

    def test_hoja_contacto(self):
        caps = self.dir / 'caps'
        caps.mkdir()
        for i in range(3):
            Image.new('RGB', (32, 18), (i * 40, 0, 0)).save(caps / f'sector_{i + 1:02d}.png')
        out = self.dir / 'hoja.png'
        r = contact_sheet(caps, out)
        self.assertEqual(len(r['images']), 3)
        self.assertTrue(out.is_file())

    def test_medicion_artefactos_y_hoja_ab(self):
        a = self.dir / 'base'
        b = self.dir / 'actual'
        a.mkdir(); b.mkdir()
        import numpy as np
        rng = np.random.default_rng(11)
        for i in range(1, 3):
            base = rng.integers(90, 160, (180, 320, 3), dtype=np.uint8)
            Image.fromarray(base).save(a / f'sector_{i:02d}.png')
            Image.fromarray(np.clip(base.astype(np.int16) + 8, 0, 255).astype(np.uint8)).save(
                b / f'sector_{i:02d}.png')
        # El frame rechazado se conserva, pero no cuenta como captura válida.
        Image.new('RGB', (320, 180), (0, 0, 0)).save(b / 'sector_01.rechazado_intento1.png')
        ma = measure_artifacts(a)
        mb = measure_artifacts(b)
        self.assertEqual(mb['images'], 2)
        self.assertEqual(ma['artifact_fails'], [])
        self.assertEqual(mb['artifact_fails'], [])
        out = self.dir / 'ab.png'
        r = ab_contact_sheet(a, b, out)
        self.assertEqual(len(r['pairs']), 2)
        self.assertTrue(out.is_file())

    def test_defecto_visible_s2_regla_500px(self):
        """>500 px casi negros contiguos fuera de la máscara auto/sombra = FAIL.

        Regla absoluta: ni el umbral de luminancia ni el área se ajustan contra
        un candidato. La calibración de 0.03 quedó sin efecto.
        """
        import numpy as np
        from tools.pipeline.image_audit import DEFAULTS, audit

        rng = np.random.default_rng(7)
        base = rng.integers(130, 170, (720, 1280, 3), dtype=np.uint8)
        # Asfalto oscuro pero texturizado en la ROI: no es "casi negro".
        base[500:620, 1000:1160] = rng.integers(35, 60, (120, 160, 3), dtype=np.uint8)
        limpio = self.dir / 's2_limpio.png'
        Image.fromarray(base).save(limpio)
        v_limpio = audit(limpio, [], cfg=DEFAULTS)
        self.assertTrue(v_limpio['ok'], v_limpio['reasons'])
        self.assertLessEqual(v_limpio['metrics']['black_cluster_area_px'],
                             DEFAULTS['black_cluster_min_area_px'])

        # 22x22 = 484 px: no supera la regla.
        safe = base.copy()
        safe[520:542, 1020:1042] = 5
        p_safe = self.dir / 's2_484px.png'
        Image.fromarray(safe).save(p_safe)
        v_safe = audit(p_safe, [], cfg=DEFAULTS)
        self.assertTrue(v_safe['ok'], v_safe['reasons'])

        # 25x21 = 525 px: defecto visible.
        bad = base.copy()
        bad[520:541, 1020:1045] = 5
        p_bad = self.dir / 's2_525px.png'
        Image.fromarray(bad).save(p_bad)
        v_bad = audit(p_bad, [], cfg=DEFAULTS)
        self.assertFalse(v_bad['ok'])
        self.assertTrue(any(r.startswith('cluster casi negro S2')
                            for r in v_bad['reasons']), v_bad['reasons'])
        self.assertGreater(v_bad['metrics']['black_cluster_area_px'],
                           DEFAULTS['black_cluster_min_area_px'])

        # El mismo bloque dentro de la máscara del auto/sombra no cuenta.
        masked = base.copy()
        masked[680:710, 100:400] = 5
        p_masked = self.dir / 's2_bajo_auto.png'
        Image.fromarray(masked).save(p_masked)
        v_masked = audit(p_masked, [], cfg=DEFAULTS)
        self.assertTrue(v_masked['ok'], v_masked['reasons'])

    def test_defecto_s2_falla_en_capturas_reales_v3_y_v4a(self):
        """La regla nueva FALLA en v3 y en la v4a rechazada (mismo replay/cámara)."""
        from tools.pipeline.image_audit import DEFAULTS, audit

        raiz = Path(__file__).resolve().parents[2]
        capturas = {
            'v3': raiz / 'tools/pipeline/runs/run_20261123_010551_994283_pipeline_rio_grande_visual_v3'
                        / 'capturas/sector_02_pos3076.png',
            'v4a': raiz / 'tools/pipeline/runs/run_20261123_022130_816978_pipeline_rio_grande_visual_v4'
                         / 'capturas/sector_02_pos3076.png',
        }
        # SEG-06 (a): tools/pipeline/runs/ no está versionado. Si falta alguna captura real, el test se
        # saltea nombrándola (no se puede probar el defecto S2 sin la evidencia); si están, corre completo.
        faltan = [str(p.relative_to(raiz)) for p in capturas.values() if not p.is_file()]
        if faltan:
            self.skipTest('falta evidencia/recurso no versionado: ' + ', '.join(faltan))
        for version, path in capturas.items():
            v = audit(path, [], cfg=DEFAULTS)
            self.assertFalse(v['ok'], (version, v['reasons']))
            self.assertTrue(any(r.startswith('cluster casi negro S2')
                                for r in v['reasons']), (version, v['reasons']))
            self.assertGreater(v['metrics']['black_cluster_area_px'],
                               DEFAULTS['black_cluster_min_area_px'], version)

    def test_numero_tramo_libre(self):
        maps = self.dir / 'Maps'
        (maps / '7001-test').mkdir(parents=True)
        (maps / '7003-test').mkdir()
        self.assertEqual(find_free_stage(maps), 7002)


if __name__ == '__main__':
    unittest.main()
