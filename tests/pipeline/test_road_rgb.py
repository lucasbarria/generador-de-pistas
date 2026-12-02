import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from tools.pipeline.road_rgb import measure, main


class RoadRGBTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.img = self.root / 'capture.png'
        Image.new('RGB', (200, 100), (138, 138, 132)).save(self.img)

    def test_measure_target_and_tolerance(self):
        r = measure(self.img, (0.25, 0.62, 0.75, 0.95))
        self.assertEqual(r['median_rgb'], [138, 138, 132])
        self.assertTrue(r['ok'])
        Image.new('RGB', (200, 100), (90, 90, 90)).save(self.img)
        self.assertFalse(measure(self.img, (0.25, 0.62, 0.75, 0.95))['ok'])

    def test_cli_escribe_json_y_no_sobrescribe(self):
        out = self.root / 'rgb.json'
        rc = main(['--images', str(self.img), '--out', str(out)])
        self.assertEqual(rc, 0)
        data = json.loads(out.read_text(encoding='utf-8'))
        self.assertTrue(data['ok'])
        with self.assertRaises(SystemExit):
            main(['--images', str(self.img), '--out', str(out)])


if __name__ == '__main__':
    unittest.main()
