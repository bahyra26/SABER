"""Metrics and quarantine checks for the material/OOD research protocol."""
import unittest
import numpy as np
from evaluate_phase15_material import classification_metrics, pipeline_metrics, material_accept
from phase15_material import OUT, CLASSES, read


class Phase15Tests(unittest.TestCase):
    def test_material_metrics_class_order_and_calibration(self):
        p = np.eye(5)
        result = classification_metrics(CLASSES, p)
        self.assertEqual(result['accuracy'], 1)
        self.assertEqual(result['macro_f1'], 1)
        self.assertEqual(result['calibration']['ece10'], 0)
        self.assertEqual(result['calibration']['nll'], 0)
        self.assertEqual(result['calibration']['multiclass_brier_sum'], 0)
        self.assertEqual(result['confusion_actual_rows_predicted_columns'], np.eye(5, dtype=int).tolist())
        uniform = classification_metrics(CLASSES, np.full((5, 5), .2))
        self.assertAlmostEqual(uniform['calibration']['ece10'], 0)
        self.assertAlmostEqual(uniform['accuracy'], .2)
        with self.assertRaises(ValueError):
            classification_metrics(CLASSES, np.zeros((5, 5)))

    def test_combination_can_reject_correct_materials(self):
        rows = [{'y': 0, 'material_target': 'plastic'}, {'y': 1, 'material_target': None}]
        p = np.asarray([[.01, .01, .96, .01, .01], [.01, .96, .01, .01, .01]])
        result = pipeline_metrics(rows, p, [.8, .9], .5)
        self.assertEqual(result['classifier_raw_top1']['final_correct_material_rate_all_supported'], 1)
        self.assertEqual(result['classifier_raw_top1']['unsupported_false_acceptance'], 1)
        self.assertEqual(result['classifier_plus_ood']['final_correct_material_rate_all_supported'], 0)
        self.assertEqual(result['classifier_plus_ood']['unsupported_false_acceptance'], 0)
        self.assertEqual(result['classifier_plus_ood']['valid_material_false_rejection'], 1)

    def test_material_confidence_policy(self):
        self.assertEqual(material_accept([[.2] * 5, [.01, .01, .96, .01, .01]]).tolist(), [False, True])

    def test_quarantine_and_known_failures(self):
        ready = read(OUT / 'readiness.json')
        self.assertFalse(ready['training_ready'])
        self.assertEqual(ready['inventory_n'], 3343)
        self.assertEqual(ready['training_runs'], 0)
        rows = read(OUT / 'research_manifest.json')
        self.assertTrue(all(not r['training_eligible'] and not r['human_verified'] for r in rows))
        self.assertTrue(all(not r['independent_evaluation_eligible'] for r in rows))
        self.assertEqual(read(OUT / 'deployment_eligible_manifest.json'), [])
        failures = read(OUT / 'six_plastic_regressions.json')
        self.assertEqual(len(failures), 6)
        self.assertTrue(all(r['split'] == 'test' and r['rejected'] for r in failures))
        self.assertFalse(list(OUT.rglob('*.pt')))


if __name__ == '__main__':
    unittest.main()
