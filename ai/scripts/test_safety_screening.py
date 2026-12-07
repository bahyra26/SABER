"""Exercise grouping with temporary synthetic fixtures, never training data."""

import random
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

import prepare_safety_screening as screening
from build_phase210 import write
from audit_safety_screening import wilson, summarize


class ScreeningIntegrityTest(unittest.TestCase):
    def test_review_metrics_keep_missed_cases_and_uncertainty_visible(self):
        summary = summarize([
            {"actual": "battery_review", "reviewed": True},
            {"actual": "battery_review", "reviewed": False},
            {"actual": "material_candidate", "reviewed": False},
        ], "reviewed")
        self.assertEqual(summary["battery_review"]["missed_review"], 1)
        self.assertEqual(summary["battery_review"]["review_rate"], .5)
        self.assertEqual(summary["material_candidate"]["false_review_rate"], 0)
        self.assertIsNone(wilson(0, 0))
        self.assertLess(wilson(10, 10)[0], .75)
        self.assertAlmostEqual(wilson(10, 10)[1], 1)

    def test_build_rejects_cross_split_duplicates_and_preserves_acquisition_days(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            review, base, output = (root / name for name in ("review", "base", "output"))
            review.mkdir()
            base.mkdir()
            write(base / "manifest.json", {})
            rows = []
            for label in sorted(screening.CLASSES):
                for index in range(12):
                    path = root / f"source-{len(rows)}.png"
                    Image.frombytes("RGB", (64, 64), random.Random(len(rows)).randbytes(64 * 64 * 3)).save(path)
                    split = ("train", "val", "test")[index % 3] if label in {"medical_review", "material_candidate"} else None
                    group = f"medical-day:{split}" if label == "medical_review" else None
                    rows.append(dict(screening.describe(path, label, "temporary-fixture", group, split),
                                     review_id=f"test-{len(rows)}"))
            duplicate = next(row for row in rows if row["target_class"] == "battery_review")
            rows.extend([dict(duplicate, review_id="duplicate-train", fixed_split="train"),
                         dict(duplicate, review_id="duplicate-test", fixed_split="test")])
            write(review / "candidates.json", rows)
            write(review / "decisions.json", {"reviewed_ids": [row["review_id"] for row in rows if row["target_class"] != "material_candidate"],
                                               "excluded_ids": []})
            with patch.multiple(screening, REVIEW=review, OUTPUT=output, BASE=base):
                screening.build()
            kept = screening.read(output / "manifest.json")
            self.assertNotIn("duplicate-train", kept)
            self.assertNotIn("duplicate-test", kept)
            groups = {}
            for row in kept.values():
                group = row["capture_group"]
                if group:
                    self.assertEqual(groups.setdefault(group, row["split"]), row["split"])
            rejected = screening.read(output / "duplicate_audit.json")["excluded_candidates"]
            self.assertEqual({row["review_id"] for row in rows}, set(kept) | {row["review_id"] for row in rejected})


if __name__ == "__main__":
    unittest.main()
