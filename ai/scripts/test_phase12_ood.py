import unittest

from phase12_ood import binary_metrics, choose_threshold, validate_protocol


class OODProtocolTests(unittest.TestCase):
    def test_auroc_and_average_precision_handle_ties(self):
        metric = binary_metrics([0, 1, 0, 1], [.5, .5, .5, .5], .5)
        self.assertEqual(metric["auroc_ood_positive"], .5)
        self.assertEqual(metric["auprc_ood_positive"], .5)
        perfect = binary_metrics([0, 0, 1, 1], [.1, .2, .8, .9], .5)
        self.assertEqual(perfect["macro_f1"], 1)
        self.assertEqual(perfect["auroc_ood_positive"], 1)

    def test_operating_point_and_threshold_equality(self):
        y = [0] * 20 + [1] * 3
        scores = [.1] * 19 + [.6] + [.4, .6, .9]
        threshold, _ = choose_threshold(y, scores)
        metric = binary_metrics(y, scores, threshold)
        self.assertLessEqual(metric["supported_false_rejection_rate"], .05)
        self.assertEqual(metric["unknown_false_acceptance_rate"], 0)
        self.assertEqual(threshold, .4)

    def test_failures_and_duplicates_cannot_enter_tuning(self):
        row = {"processed_sha256": "known-shoe", "split": "val"}
        with self.assertRaises(ValueError):
            validate_protocol([row], {"known-shoe"})
        with self.assertRaises(ValueError):
            validate_protocol([row, dict(row, split="test")], set())
        validate_protocol([dict(row, split="regression")], {"known-shoe"})

    def test_invalid_scores_fail_and_single_class_has_no_auroc(self):
        with self.assertRaises(ValueError):
            binary_metrics([0, 1], [.2, float("nan")], .5)
        with self.assertRaises(ValueError):
            binary_metrics([0], [.2, .3], .5)
        metric = binary_metrics([1, 1], [.2, .8], .5)
        self.assertIsNone(metric["auroc_ood_positive"])
        self.assertIsNone(metric["supported_false_rejection_rate"])
        self.assertEqual(metric["unknown_false_acceptance_rate"], .5)


if __name__ == "__main__":
    unittest.main()
