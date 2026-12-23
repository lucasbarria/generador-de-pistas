import importlib.util
import unittest
from pathlib import Path

from tools.pipeline import capture_ac
from tools.pipeline.gates import check_view_diversity, evaluate
from tools.pipeline.common import PipelineError

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / 'tools/pipeline/ac_apps/rg_cam_views/rg_cam_views.py'

SectorInfo = {
    'csv': 'x.csv',
    't_inicio_vuelta_rel': 0,
    'sectores': [
        {'sector': i, 'pos': p, 'replay_time_s': 30.0 + i,
         'lap_time_s': 30.0 + i, 'segment_offset_s': 0}
        for i, p in enumerate((0.1554, 0.3076, 0.4542, 0.6156, 0.7590, 0.9091, 0.9893), 1)
    ],
}


def _rec(view, ahash, *, ok=True, t=32.0, err=0.05, cos=0.999):
    rec = {
        'name': view,
        'audit': {'ok': True, 'metrics': {'ahash': ahash}},
        'focus': {'ok': True},
        'replay': {'view': view, 'replay_time_objetivo_s': t},
    }
    if view in ('window', 'curb'):
        rec['view_camera'] = {'ok': ok, 'position_error_m': err, 'direction_cos': cos}
    return rec


def _hash(pattern):
    return pattern * 256


class VerifiedViewPlanTests(unittest.TestCase):
    def test_plan_verificado_usa_tres_camaras_en_el_mismo_instante(self):
        plan = capture_ac.build_replay_plan(SectorInfo, include_verified_views=True)
        self.assertEqual(len(plan), 9)
        self.assertFalse(any(t.camera_key for t in plan), 'no se deben usar teclas F7/F5')
        views = [t.view for t in plan if t.view]
        self.assertEqual(views, ['window', 'curb'])
        base = plan[1]
        self.assertEqual(base.name, 'sector_02_pos3076.png')
        self.assertEqual(base.replay_time_s, 32.0)
        for t in plan:
            if t.view:
                self.assertEqual(t.replay_time_s, base.replay_time_s)
                self.assertEqual(t.pos, base.pos)

    def test_plan_verificado_no_necesita_allow_camera_keys(self):
        plan = capture_ac.build_replay_plan(SectorInfo, include_verified_views=True)
        self.assertEqual([t.name for t in plan if t.view],
                         ['ventanilla_sector_02_pos3076.png',
                          'primer_plano_sector_02_pos3076.png'])

    def test_run_pipeline_activa_el_app_para_vistas_verificadas(self):
        src = (ROOT / 'tools/pipeline/run_pipeline.py').read_text(encoding='utf-8')
        self.assertIn('closeup_app=verified_views', src)
        self.assertNotIn('closeup_app=args.primer_plano', src)


class ViewDiversityGateTests(unittest.TestCase):
    def setUp(self):
        self.a = _hash('1')
        self.b = '0' * 128 + '1' * 128
        self.c = '1' * 128 + '0' * 128
        self.caps = {'ok': True, 'captures': [_rec('base', self.a),
                                              _rec('window', self.b),
                                              _rec('curb', self.c)]}
        dummy = [{'name': f'sector_{i:02d}', 'audit': {'ok': True}, 'focus': {'ok': True}}
                 for i in (1, 3, 4, 5, 6, 7)]
        self.full_caps = {'ok': True, 'captures': dummy + self.caps['captures']}

    def test_tres_vistas_distintas_pasan(self):
        r = check_view_diversity(self.caps)
        self.assertTrue(r['ok'], r['detail'])
        self.assertGreaterEqual(min(r['pairwise'].values()), 16)

    def test_vista_corta_falla_con_hash_casi_identico(self):
        # Reproduce v10: base y "cordón" sólo se diferenciaban en 10 de 256 bits.
        near = '0' * 10 + '1' * 246
        caps = {'ok': True, 'captures': [_rec('base', self.a),
                                         _rec('window', self.b),
                                         _rec('curb', near)]}
        r = check_view_diversity(caps)
        self.assertFalse(r['ok'])
        self.assertIn('ahash demasiado parecido', r['detail'])
        self.assertEqual(r['pairwise']['base_vs_curb'], 10)

    def test_falta_vista_o_ack_falso_falla(self):
        caps = {'ok': True, 'captures': [_rec('base', self.a), _rec('window', self.b)]}
        self.assertIn('faltan vistas', check_view_diversity(caps)['detail'])
        caps = {'ok': True, 'captures': [_rec('base', self.a),
                                         _rec('window', self.b),
                                         _rec('curb', self.c, ok=False)]}
        self.assertFalse(check_view_diversity(caps)['ok'])

    def test_instante_distinto_falla_aunque_el_hash_sea_distinto(self):
        caps = {'ok': True, 'captures': [_rec('base', self.a, t=32.0),
                                         _rec('window', self.b, t=32.0),
                                         _rec('curb', self.c, t=45.0)]}
        self.assertIn('mismo instante', check_view_diversity(caps)['detail'])

    def test_evaluate_exige_vistas_solo_cuando_se_pide(self):
        common = dict(tests_ok=True, geometry_report={'ok': True, 'reasons': []},
                      personal_race_intact=True, overwrite_free=True,
                      captures=self.full_caps, allow_missing_optional=True)
        evaluate(**common)  # modo legacy no exige este check
        r = evaluate(**common, require_views=True)
        self.assertTrue(r['ok'] if 'ok' in r else r['status'] == 'PASS', r['checks'])
        names = {c['name'] for c in r['checks']}
        self.assertIn('vistas_tres_distintas', names)

        bad = dict(common)
        bad['captures'] = {'ok': True, 'captures': self.full_caps['captures'][:6]
                           + [_rec('base', self.a), _rec('window', self.b),
                              _rec('curb', self.a)]}
        with self.assertRaises(PipelineError) as cm:
            evaluate(**bad, require_views=True)
        self.assertIn('vistas_tres_distintas', str(cm.exception))


class AppGeometryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('rg_cam_views_app', APP)
        cls.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.mod)

    def test_ventanilla_y_cordon_son_poses_distintas(self):
        car = (10.0, 2.0, 20.0)
        forward = (0.0, 0.0, 1.0)
        win = self.mod.compute_view(capture_ac.VIEW_SPECS['window'], car, forward)
        curb = self.mod.compute_view(capture_ac.VIEW_SPECS['curb'], car, forward)
        self.assertGreater(win[0][0] - car[0], 0.5)   # lado derecho
        self.assertGreater(curb[0][2] - car[2], 1.5)  # delante del auto
        self.assertLess(curb[0][1] - car[1], 0.5)     # casi a ras del piso
        self.assertNotEqual(win[1], curb[1])
        self.assertEqual(win[3], (1.0, 0.0, 0.0))     # right = forward x up

    def test_pose_absoluta_no_depende_del_auto(self):
        req = {'ahead_m': 1500, 'cam_abs': [10, 5, -20], 'look_abs': [10, 5, -30]}
        a = self.mod.compute_view(req, (0, 0, 0), (0, 0, 1))
        b = self.mod.compute_view(req, (0.3, 0, 9), (-0.02, 0, 1))
        self.assertEqual(a[:2], b[:2])
        self.assertEqual(a[0], (10.0, 5.0, -20.0))
        self.assertEqual(a[1], (0.0, 0.0, -1.0))

    def test_forward_resolucion_por_cadena(self):
        # Con velocidad real: rumbo desde la velocidad.
        self.assertEqual(self.mod.forward_from_velocity((1.0, 0.0, 0.0)), (1.0, 0.0, 0.0))
        # Auto estacionado / replay pausado: la velocidad no define rumbo.
        self.assertIsNone(self.mod.forward_from_velocity((0.0, 0.0, 0.0)))
        # Sin entorno AC/CSP no hay puntos de contacto: None (cae al fallback
        # de la cadena: último válido -> car_forward del pedido -> (0,0,1)).
        self.assertIsNone(self.mod.forward_from_contact_points())


if __name__ == '__main__':
    unittest.main()
