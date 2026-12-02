import unittest

from tools.pipeline.perf_sampler import summarize


class PerfSamplerTests(unittest.TestCase):
    def test_resume_fps_real(self):
        samples = [(0.0, 100), (0.5, 130), (1.0, 160), (1.5, 190), (2.0, 220)]
        r = summarize(samples)
        self.assertTrue(r['ok'], r)
        self.assertEqual(r['fps_mean'], 60.0)
        self.assertEqual(r['fps_min'], 60.0)

    def test_detecta_caida_y_rechaza_contador_no_monotono(self):
        samples = [(0.0, 0), (1.0, 60), (2.0, 80), (3.0, 100)]
        r = summarize(samples)
        self.assertTrue(r['ok'])
        self.assertLess(r['fps_min'], r['fps_mean'])
        self.assertFalse(summarize([(0.0, 10), (1.0, 5), (2.0, 20)])['ok'])


if __name__ == '__main__':
    unittest.main()
