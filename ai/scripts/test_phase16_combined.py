import unittest
import numpy as np
from phase16_combined import OUT, P12, P15, read, policy
from evaluate_phase16_combined import decision_metrics


class Phase16Tests(unittest.TestCase):
    def setUp(self):
        self.config = read(OUT / 'decision_policy_configuration.json')

    def test_three_states_never_bypass_safety_or_publish(self):
        p = [.01, .01, .96, .01, .01]
        supported = policy(p, .01, self.config)
        uncertain = policy(p, .99, self.config)
        unsupported = policy(p, .99, self.config, confirmed_outside_scope=True)
        self.assertEqual([supported['state'], uncertain['state'], unsupported['state']], ['supported', 'uncertain', 'unsupported'])
        self.assertEqual(supported['suggested_category'], 'plastic')
        self.assertIsNone(unsupported['suggested_category'])
        for result in [supported, uncertain, unsupported]:
            self.assertFalse(result['auto_publish'])
            self.assertFalse(result['can_override_admin'])
            self.assertFalse(result['hazard_or_condition_clearance'])
            self.assertTrue(result['safety_assessment_required'])

    def test_invalid_or_unavailable_scores_require_review(self):
        for probabilities, ood in [(None, .1), ([.2] * 5, .1), ([1., 0., 0., 0., 0.], float('nan')),
                                   ([True, 0, 0, 0, 0], .1), ([.01, .01, .96, .01, .01], False),
                                   ([.3] * 5, .1), ([0, 0, 1, 0, 0], 1.1)]:
            self.assertEqual(policy(probabilities, ood, self.config)['state'], 'uncertain')
        self.assertEqual(policy([0, 0, 1, 0, 0], .1, self.config, image_available=False)['state'], 'uncertain')
        self.assertNotEqual(policy(None, None, self.config, confirmed_outside_scope='yes')['state'], 'unsupported')

    def test_metrics_keep_denominators_and_deferral_distinct(self):
        rows = [{'actual_ood': 0, 'material_target': 'plastic'}, {'actual_ood': 0, 'material_target': 'wood'},
                {'actual_ood': 1, 'material_target': None}]
        p = np.asarray([[0, 0, 1, 0, 0], [0, 0, 0, 0, 1], [1, 0, 0, 0, 0]])
        result = decision_metrics(rows, p, ['supported', 'uncertain', 'uncertain'])
        self.assertEqual(result['supported_acceptance'], {'count': 1, 'denominator': 2, 'rate': .5})
        self.assertEqual(result['unsupported_false_acceptance']['rate'], 0)
        self.assertEqual(result['manual_review']['denominator'], 3)
        self.assertEqual(result['supported_hard_unsupported']['count'], 0)
        self.assertEqual(result['supported_false_rejection_or_deferral']['count'], 1)

    def test_thresholds_are_frozen_not_test_selected(self):
        baseline = read(P12 / 'baseline_metrics.json')
        self.assertEqual(self.config['supported_min_material_confidence'], 1 - baseline['material_confidence']['threshold'])
        self.assertEqual(self.config['supported_min_material_margin'], 1 - baseline['material_margin']['threshold'])
        self.assertEqual(self.config['ood_review_threshold'], read(P12 / 'candidate_metrics.json')['candidate']['threshold'])
        self.assertIsNone(self.config['automatic_unsupported_threshold'])
        self.assertFalse(read(OUT / 'calibration_readiness.json')['temperature_scaling_fit'])
        self.assertFalse(read(OUT / 'threshold_analysis.json')['selection_performed'])

    def test_review_deduplication_keeps_references_and_no_fake_labels(self):
        rows = read(OUT / 'consolidated_review_references.json')
        summary = read(OUT / 'review_consolidation_summary.json')
        self.assertEqual(len(rows), len({r['sha256'] for r in rows}))
        self.assertEqual(sum(len(r['references']) for r in rows), summary['indexed_references'])
        self.assertTrue(all(not r['human_verified'] and not r['expert_confirmed'] for r in rows))
        self.assertEqual(summary['unresolved_references'], 0)
        self.assertFalse(list(OUT.rglob('*.pt')))

    def test_plastic_failures_do_not_become_auto_supported(self):
        rows = read(OUT / 'plastic_regression_analysis.json')['regressions']
        self.assertEqual(len(rows), 6)
        self.assertTrue(all(r['D_state'] == 'uncertain' and r['C_state'] == 'uncertain' for r in rows))
        self.assertTrue(all(r['correct_material'] and not r['inappropriate_automatic_listing_rejection'] for r in rows))

    def test_previously_scored_new_source_candidates_are_locked(self):
        locked = set(read(OUT / 'protected_evaluation_hashes.json'))
        added = [r for r in read(P15 / 'inventory_audit.json') if r['dataset_id'] != 'materials_five_expanded_v2']
        self.assertEqual(len(added), 210)
        self.assertTrue(all(r['processed_sha256'] in locked for r in added))
        index = {r['sha256']: r for r in read(OUT / 'consolidated_review_references.json')}
        self.assertTrue(all(index[r['processed_sha256']]['evaluation_locked'] for r in added))


if __name__ == '__main__':
    unittest.main()
