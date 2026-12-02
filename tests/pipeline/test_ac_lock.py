import tempfile
import unittest
from pathlib import Path

from tools.pipeline.ac_lock import ACLockError, acquire, guard, read_lock, release, require_ac_free
from tools.pipeline.common import PipelineError, ini_get, ini_set, ini_set_or_add, slug


class LockTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'AC_EN_USO.lock'

    def test_sin_lock_permite(self):
        self.assertIsNone(read_lock(self.path))
        self.assertIsNone(require_ac_free('test', path=self.path))
        with guard('test', path=self.path):
            pass

    def test_con_lock_aborta_con_owner_y_motivo(self):
        self.path.write_text('owner=coordinador\nsince=2026-11-22T22:45:00-03:00\nreason=Tarea A\n', encoding='utf-8')
        with self.assertRaises(ACLockError) as cm:
            require_ac_free('c3.captura', path=self.path)
        msg = str(cm.exception)
        self.assertIn('ABORTADO [c3.captura]', msg)
        self.assertIn('owner=coordinador', msg)
        self.assertIn('Tarea A', msg)
        with self.assertRaises(ACLockError):
            with guard('c3.captura', path=self.path):
                self.fail('La compuerta no debió dejar pasar')

    def test_adquisicion_atomica_y_lock_ajeno_no_se_libera(self):
        info = acquire('pipeline-run', 'prueba', path=self.path)
        self.assertEqual(info.owner, 'pipeline-run')
        with self.assertRaises(ACLockError):
            acquire('otro', 'prueba', path=self.path)
        with self.assertRaises(ACLockError):
            release('otro', path=self.path)
        self.assertTrue(self.path.is_file())
        release('pipeline-run', path=self.path)
        self.assertFalse(self.path.exists())

    def test_lock_vacio_es_en_uso(self):
        self.path.write_text('', encoding='utf-8')
        with self.assertRaises(ACLockError):
            require_ac_free('test', path=self.path)


class CommonTests(unittest.TestCase):
    def test_slug_y_ini(self):
        self.assertEqual(slug('Río Grande visual v3'), 'rio_grande_visual_v3')
        data = b'[RACE]\r\nTRACK=old\r\nOTHER=x\r\n'
        out = ini_set(data, 'RACE', 'TRACK', 'new')
        self.assertIn(b'TRACK=new\r\n', out)
        self.assertIn(b'OTHER=x\r\n', out)
        self.assertEqual(ini_get(out, 'RACE', 'TRACK'), 'new')
        with self.assertRaises(PipelineError):
            raise PipelineError('control')

    def test_ini_set_or_add_crea_seccion_y_clave(self):
        # Regresión: RG_CAM_CLOSEUP no existía en python.ini; ensure_ini_section
        # creaba la sección vacía y ini_set abortaba con "No se encontró …ACTIVE".
        data = b'[RG_CAL]\r\nACTIVE=1\r\n'
        out = ini_set_or_add(data, 'RG_CAM_CLOSEUP', 'ACTIVE', '1')
        self.assertEqual(ini_get(out, 'RG_CAM_CLOSEUP', 'ACTIVE'), '1')
        self.assertEqual(ini_get(out, 'RG_CAL', 'ACTIVE'), '1')
        # Segunda pasada: reemplaza, no duplica.
        out2 = ini_set_or_add(out, 'RG_CAM_CLOSEUP', 'ACTIVE', '0')
        self.assertEqual(ini_get(out2, 'RG_CAM_CLOSEUP', 'ACTIVE'), '0')
        self.assertEqual(out2.count(b'[RG_CAM_CLOSEUP]'), 1)
        self.assertEqual(out2.count(b'ACTIVE='), 2)
        # Sección existente sin la clave: la agrega dentro de la sección.
        data3 = b'[RG_CAM_CLOSEUP]\r\nOTHER=x\r\n\r\n[RG_CAL]\r\nACTIVE=1\r\n'
        out3 = ini_set_or_add(data3, 'RG_CAM_CLOSEUP', 'ACTIVE', '1')
        self.assertEqual(ini_get(out3, 'RG_CAM_CLOSEUP', 'ACTIVE'), '1')
        self.assertEqual(ini_get(out3, 'RG_CAL', 'ACTIVE'), '1')


if __name__ == '__main__':
    unittest.main()
