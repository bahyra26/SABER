"""Check source-proxy metrics, abstention and blocked training artifacts."""
import unittest
import numpy as np
from phase14_condition import OUT, read, binary_metrics, assess_output, near


class Phase14Tests(unittest.TestCase):
    def test_metrics_and_auc_ties(self):
        result = binary_metrics([0, 0, 1, 1], [.1, .6, .4, .9])
        self.assertEqual(result['confusion_matrix_actual_rows_predicted_columns'], [[1, 1], [1, 1]])
        self.assertEqual(result['accuracy'], .5)
        self.assertEqual(result['macro_f1'], .5)
        self.assertEqual(result['auroc'], .75)
        self.assertEqual(binary_metrics([0, 1], [.5, .5])['auroc'], .5)
        self.assertIsNone(binary_metrics([0], [.1])['recall'])
        self.assertIsNone(binary_metrics([0], [.1])['auroc'])
        with self.assertRaises(AssertionError):
            binary_metrics([0], [np.nan])

    def test_unsupported_and_invalid_outputs_never_clear_safety(self):
        for score in [None, np.nan, -1, 2, .99]:
            self.assertEqual(assess_output(score), 'unavailable')
        self.assertEqual(assess_output(.8, available=True, supported=False), 'unavailable')
        self.assertEqual(assess_output(.8, available=True, supported=True, visibility=False), 'uncertain')
        self.assertEqual(assess_output(.5, available=True, supported=True), 'uncertain')
        self.assertEqual(assess_output(.7, available=True, supported=True), 'visual_deterioration_suspected')
        self.assertEqual(assess_output(.3, available=True, supported=True), 'no_supported_deterioration_indicator_detected')

    def test_rotated_near_match(self):
        self.assertTrue(near(['0', 'ffff'], ['1']))
        self.assertFalse(near(['0'], ['ffff']))

    def test_readiness_blocks_training_without_fabricating_labels(self):
        final = read(OUT / 'final_readiness.json')
        self.assertFalse(final['research_training_ready'])
        self.assertEqual(final['training_runs'], 0)
        self.assertEqual(final['inventory_total'], 1038)
        self.assertEqual(final['human_verified'], 0)
        self.assertFalse(list(OUT.rglob('*.pt')))
        for split in ['train', 'val', 'test', 'species_holdout']:
            self.assertEqual(read(OUT / f'{split}_manifest.json')['images'], [])
        rows = read(OUT / 'inventory_audit.json')
        self.assertTrue(all(r['human_reviewed_label'] is None and r['expert_confirmed_label'] is None for r in rows))
        selected = read(OUT / 'research_manifest.json')
        self.assertTrue(all(not r['training_eligible'] for r in selected))
        split_by_group = {}
        for row in selected:
            self.assertEqual(split_by_group.setdefault(row['condition_group'], row['split']), row['split'])
            if row['split'] == 'train':
                self.assertEqual(row['original_split'], 'train')
                self.assertNotEqual(row['species'], 'banana')


if __name__ == '__main__':
    unittest.main()
