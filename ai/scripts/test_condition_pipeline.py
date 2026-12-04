"""Pure pipeline tests. Fixtures stay in memory and produce no dataset or checkpoint."""

import unittest

import numpy as np
import torch

from evaluate_condition_classifier import curve, score
from prepare_condition_dataset import CONDITIONS, group_candidates, partition, resolve_reviews
from train_condition_classifier import masked_loss, model_for, select_device


class ConditionPipelineTests(unittest.TestCase):
    def test_human_consensus_and_adjudication(self):
        def row(role, observation):
            return {**dict.fromkeys(CONDITIONS, "not_reviewed"), "annotator_type": role,
                    "review_status": "reviewed", "material_category": "wood", "material_type": "unknown",
                    "visible_stains": observation}

        first = row("human", "present")
        second = row("human", "absent")
        self.assertIsNone(resolve_reviews([first, row("agent", "present")]))
        self.assertEqual(resolve_reviews([first, second])["visible_stains"], "uncertain")
        self.assertEqual(resolve_reviews([first, second, row("adjudicator", "absent")])["visible_stains"], "absent")

    def test_groups_use_unselected_bridge(self):
        sources = [
            {"image_id": "a", "duplicate_group": "pair", "capture_group": "site"},
            {"image_id": "b", "duplicate_group": "pair", "capture_group": "new-site"},
            {"image_id": "c", "duplicate_group": "another", "capture_group": "new-site"},
        ]
        rows = [{"prior_duplicate_group": None, "prior_split_group": None, **row} for row in sources]
        groups = group_candidates(rows, {})
        self.assertEqual(len(set(groups.values())), 1)
        result = group_candidates(
            [rows[0], rows[2]], {}, {"a": "catalog", "c": "catalog"}
        )
        self.assertEqual(result["a"], result["c"])

    def test_split_requires_diversity_and_support(self):
        rows = [{**dict.fromkeys(CONDITIONS, "unknown"), "visible_dirt": state,
                 "split_group": str(group), "source_dataset": source}
                for group in range(9) for state, source in (("present", "a"), ("absent", "a"),
                                                           ("present", "b"), ("absent", "b"))]
        splits, supported, _ = partition(rows, 42)
        self.assertEqual(["visible_dirt"], supported)
        self.assertEqual(9, sum(len({r["split_group"] for r in subset}) for subset in splits.values()))
        for subset in splits.values():
            self.assertEqual({"present", "absent"}, {r["visible_dirt"] for r in subset})
        self.assertEqual([], partition([r for r in rows if r["source_dataset"] == "a"], 42)[1])
        _, supported, _ = partition(rows, 42, {"train": 6, "val": 2, "test": 2})
        self.assertEqual([], supported)

    def test_unknown_does_not_update_loss(self):
        logits = torch.tensor([[0., 100.], [0., -100.]], requires_grad=True)
        targets = torch.tensor([[1., -1.], [0., -1.]])
        loss, count = masked_loss(logits, targets, torch.tensor([2., 1.]))
        loss.backward()
        self.assertEqual(2, count.item())
        self.assertEqual([0., 0.], logits.grad[:, 1].tolist())

    def test_metrics_ignore_unknown_and_report_abstention(self):
        scores = np.array([[.9], [.4], [.55], [.99]])
        targets = np.array([[1], [0], [1], [-1]])
        result = score(scores, targets, ["visible_dirt"], {"visible_dirt": .5}, .06)
        observed = result["per_label"]["visible_dirt"]
        self.assertEqual(3, observed["known"])
        self.assertAlmostEqual(2 / 3, observed["coverage"])
        self.assertEqual(1, observed["unassessed_by_annotation"])
        self.assertEqual(3, len(curve(scores[:3, 0], targets[:3, 0])))

    def test_model_output_shape_cpu_and_optional_cuda(self):
        devices = ["cpu"] + (["cuda"] if torch.cuda.is_available() else [])
        torch.set_num_threads(1)
        for device_name in devices:
            with self.subTest(device=device_name), torch.inference_mode():
                device = select_device(device_name)
                model = model_for(CONDITIONS).to(device).eval()
                self.assertEqual((1, len(CONDITIONS)), model(torch.zeros(1, 3, 224, 224, device=device)).shape)


if __name__ == "__main__":
    unittest.main()
