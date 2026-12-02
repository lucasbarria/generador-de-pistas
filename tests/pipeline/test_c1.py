import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from tools.pipeline import export_app
from tools.pipeline.common import PipelineError, write_json
from tools.pipeline.verify_zip import verify


def make_zip(path: Path, with_geometry: bool = True, extra: str = '',
             track: str = 'rio_grande_visual_v3', coord: str = '-53,-67,10',
             nota: str = 'RouteItem(1,6,0.072576,{})') -> Path:
    extra = extra.encode('ascii')
    prefix = f'content/tracks/{track}/'
    nombre = track.replace('_', ' ').title()
    files = {
        prefix + f'{track}.kn5': b'KN5',
        prefix + 'map.png': b'PNG',
        prefix + 'data/surfaces.ini': b'[SURFACE_0]\nNAME=asphalt\n',
        prefix + 'ai/fast_lane.ai': b'AI' + extra,
        prefix + 'ui/ui_track.json': b'{}',
        prefix + 'data/generador_pacenotes.rc-notes': (
            '{version=3,items={' + nota + '},metadata={name="Generador de pistas ('
            + nombre + ')",author="Generador de pistas"}}').encode('utf-8'),
    }
    if with_geometry:
        files['referencia_rbr_btb/eje_camino.csv'] = b'dist,lat,lon,z\n0,-53, -67, 10\n'
        files['referencia_rbr_btb/eje_camino.gpx'] = (
            '<gpx><trk><name>' + nombre + '</name><trkseg><trkpt lat="'
            + coord + '"/></trkseg></trk></gpx>').encode('utf-8')
        files['referencia_rbr_btb/relieve.asc'] = b'ncols 1\nnrows 1\n'
        files['referencia_rbr_btb/zonas_superficie.csv'] = b'd0,d1,tipo\n0,10,asphalt\n'
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return path


class VerifyZipTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_zip_valido_y_geometria_igual(self):
        base = make_zip(self.dir / 'base.zip')
        new = make_zip(self.dir / 'new.zip')
        r = verify(new, expected_track='rio_grande_visual_v3', base_zip=base,
                   run_dir=self.dir)
        self.assertTrue(r['ok'], r['reasons'])
        self.assertEqual(r['changed_vs_base'], [])
        self.assertTrue((self.dir / 'verificacion_zip.json').is_file())

    def test_detecta_cambio_de_geometria_o_ia(self):
        base = make_zip(self.dir / 'base.zip')
        new = make_zip(self.dir / 'new.zip', extra='CAMBIO')
        r = verify(new, expected_track='rio_grande_visual_v3', base_zip=base)
        self.assertFalse(r['ok'])
        self.assertTrue(any('fast_lane' in x for x in r['changed_vs_base']))

    def test_compara_pistas_con_nombres_distintos_por_rol_logico(self):
        base = make_zip(self.dir / 'v3.zip', track='rio_grande_visual_v3')
        new = make_zip(self.dir / 'v4.zip', track='rio_grande_visual_v4')
        r = verify(new, expected_track='rio_grande_visual_v4', base_zip=base)
        self.assertTrue(r['ok'], r['reasons'])
        self.assertEqual(r['changed_vs_base'], [])
        self.assertIn('ai/fast_lane.ai', r['driving_hashes'])
        self.assertIn('data/surfaces.ini', r['driving_hashes'])

    def test_sigue_detectando_coordenadas_e_items_distintos(self):
        base = make_zip(self.dir / 'v3.zip', track='rio_grande_visual_v3')
        coords = make_zip(self.dir / 'v4_coords.zip', track='rio_grande_visual_v4',
                          coord='-54,-68,11')
        r = verify(coords, expected_track='rio_grande_visual_v4', base_zip=base)
        self.assertFalse(r['ok'])
        self.assertIn('referencia_rbr_btb/eje_camino.gpx', r['changed_vs_base'])
        notas = make_zip(self.dir / 'v4_notas.zip', track='rio_grande_visual_v4',
                         nota='RouteItem(2,5,0.156373,{})')
        r = verify(notas, expected_track='rio_grande_visual_v4', base_zip=base)
        self.assertFalse(r['ok'])
        self.assertIn('data/generador_pacenotes.rc-notes', r['changed_vs_base'])

    def test_detecta_falta_de_eje(self):
        p = make_zip(self.dir / 'sin_eje.zip', with_geometry=False)
        r = verify(p, expected_track='rio_grande_visual_v3')
        self.assertFalse(r['ok'])
        with self.assertRaises(PipelineError):
            verify(self.dir / 'no_existe.zip')


class ExportWrapperTests(unittest.TestCase):
    def test_pasa_banderas_camel_case_que_entiende_chrome_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            project = root / 'proyecto.json'
            project.write_text('{}', encoding='utf-8')
            output = root / 'export'
            output.mkdir()
            zip_path = make_zip(output / 'rio_grande_visual_v4.zip',
                                track='rio_grande_visual_v4')
            write_json(output / 'cdp_export.json',
                       {'ok': True, 'zip': str(zip_path), 'size': zip_path.stat().st_size})
            with mock.patch.object(export_app.subprocess, 'run') as run:
                run.return_value.returncode = 0
                run.return_value.stdout = ''
                run.return_value.stderr = ''
                result = export_app.export(project, output=output,
                                           expected_track='rio_grande_visual_v4')
            cmd = run.call_args.args[0]
            self.assertIn('--outputDir', cmd)
            self.assertIn('--timeoutMs', cmd)
            self.assertIn('--expectName', cmd)
            self.assertIn('rio_grande_visual_v4.zip', cmd)
            self.assertNotIn('--output-dir', cmd)
            self.assertTrue(result['verification']['ok'])


if __name__ == '__main__':
    unittest.main()
