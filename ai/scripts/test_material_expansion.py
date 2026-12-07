"""Check that adding training images cannot import held-out images or captures."""

import json
import random
import unittest
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

import expand_material_dataset as expansion
from build_phase210 import write
from smoke_train_materials import sha256


class ExpansionIntegrityTest(unittest.TestCase):
    def test_preserves_holdout_and_rejects_rotated_test_image_and_held_capture(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            base, review, output = (root / "datasets" / name for name in ("base", "review", "output"))
            review.mkdir(parents=True)
            manifest, candidates, decisions = {}, {}, {}
            sequence = 0

            def image(path):
                nonlocal sequence
                sequence += 1
                path.parent.mkdir(parents=True, exist_ok=True)
                Image.frombytes("RGB", (64, 64), random.Random(sequence).randbytes(64 * 64 * 3)).save(path)
                return sha256(path)

            for split in ("train", "val", "test"):
                for category in expansion.CLASSES:
                    relative = Path(split, category, "base.png")
                    digest = image(base / relative)
                    key = f"base-{split}-{category}"
                    manifest[key] = {
                        "source_path": key, "status": "kept", "label": category, "target_class": category,
                        "sha256": digest, "output": relative.as_posix(), "split": split,
                        "duplicate_group": digest, "split_group": digest,
                        "capture_group": "held-capture" if split == "val" and category == "wood" else None,
                    }
            counts = {split: Counter({category: 1 for category in expansion.CLASSES}) for split in ("train", "val", "test")}
            write(base / "manifest.json", manifest)
            write(base / "class_distribution.json", {"counts_by_split": counts})
            write(base / "duplicate_audit.json", {"near_distance": 8, "accepted_distinct_hashes": len(manifest)})

            def candidate(key, category, path, capture=None):
                candidates[key] = {
                    "review_id": key, "source_path": key, "source_file": str(path), "target_class": category,
                    "sha256": sha256(path), "fingerprints": expansion.fingerprint(path), "capture_group": capture,
                    "domain_type": "unknown", "review_status": "not_reviewed",
                }
                decisions[key] = {"status": "accepted", "reason": "Synthetic image for integrity testing only."}

            for category in expansion.CLASSES:
                for index in range(25):
                    key = f"new-{category}-{index}"
                    path = root / "raw" / (key + ".png")
                    image(path)
                    candidate(key, category, path)
            rotated = root / "raw/rotated-test.png"
            with Image.open(base / "test/wood/base.png") as source:
                source.transpose(Image.Transpose.ROTATE_90).save(rotated)
            candidate("rotated-test", "wood", rotated)
            captured = root / "raw/held-capture.png"
            image(captured)
            candidate("held-capture", "wood", captured, "held-capture")
            write(review / "candidates.json", candidates)
            write(review / "decisions.json", decisions)
            with patch.object(expansion, "AI", root), patch.object(expansion, "BASE", base):
                expansion.extend(review, output)
            result = json.loads((output / "manifest.json").read_text())
            audit = json.loads((output / "duplicate_audit.json").read_text())
            reasons = {row["review_id"]: row["reason"] for row in audit["excluded_candidates"]}
            self.assertEqual(reasons["rotated-test"], "near held-out image")
            self.assertEqual(reasons["held-capture"], "held-out capture group")
            self.assertEqual(len(result), 140)
            for key, row in manifest.items():
                self.assertEqual(result[key]["output"], row["output"])
                self.assertEqual(sha256(output / row["output"]), row["sha256"])
            self.assertTrue(all(row["split"] == "train" for key, row in result.items() if key not in manifest))


if __name__ == "__main__":
    unittest.main()
