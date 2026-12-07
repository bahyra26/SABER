"""Verification test suite for storage-optimized dataset acquisition, integrity, and split protection."""

from __future__ import annotations

import csv
import json
import unittest
from collections import defaultdict
from pathlib import Path

from PIL import Image

from build_benchmark_protection import FAILURE_REGISTRY_PATH, PROTECTED_MANIFEST_PATH
from storage_budget import (
    AI_ROOT,
    HARD_LIMIT_BYTES,
    MANIFESTS_ROOT,
    PROCESSED_ROOT,
    TMP_ROOT,
    measure_current_ai_bytes,
    sha256_file,
)


class CompactDatasetAcquisitionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.storage_report = json.loads((MANIFESTS_ROOT / "storage_report.json").read_text(encoding="utf-8"))
        cls.baseline = json.loads((MANIFESTS_ROOT / ".baseline_storage_snapshot.json").read_text(encoding="utf-8"))
        cls.protected = json.loads(PROTECTED_MANIFEST_PATH.read_text(encoding="utf-8"))
        cls.failures = json.loads(FAILURE_REGISTRY_PATH.read_text(encoding="utf-8"))
        with (MANIFESTS_ROOT / "image_inventory.csv").open(encoding="utf-8") as handle:
            cls.inventory = list(csv.DictReader(handle))
        with (MANIFESTS_ROOT / "dataset_registry.csv").open(encoding="utf-8") as handle:
            cls.registry = {row["dataset_id"]: row for row in csv.DictReader(handle)}
        with (MANIFESTS_ROOT / "human_review_queue.csv").open(encoding="utf-8") as handle:
            cls.review_queue = list(csv.DictReader(handle))

    def test_storage_limits_strictly_obeyed(self) -> None:
        self.assertLessEqual(self.storage_report["peak_additional_bytes"], HARD_LIMIT_BYTES)
        self.assertLessEqual(self.storage_report["final_additional_bytes"], HARD_LIMIT_BYTES)
        self.assertTrue(self.storage_report["within_hard_limit"])
        cur_bytes, _ = measure_current_ai_bytes()
        actual_delta = max(0, cur_bytes - int(self.baseline["baseline_tracked_bytes"]))
        self.assertLessEqual(actual_delta, HARD_LIMIT_BYTES)
        # Ensure temporary download scratch directory was cleaned up
        leftover_tmp = [p for p in TMP_ROOT.rglob("*") if p.is_file()] if TMP_ROOT.exists() else []
        self.assertEqual(leftover_tmp, [])

    def test_existing_protected_files_unmodified(self) -> None:
        for rel, exp_hash in self.baseline["protected_hashes"].items():
            target = AI_ROOT / rel
            self.assertTrue(target.is_file(), f"Protected asset missing: {rel}")
            self.assertEqual(sha256_file(target), exp_hash, f"Protected asset modified: {rel}")

    def test_failed_auth_gated_sources_recorded_honestly(self) -> None:
        self.assertEqual(self.registry["medbin"]["acquisition_status"], "failed_auth_required")
        self.assertEqual(self.registry["ghs_hazard"]["acquisition_status"], "failed_auth_required")
        self.assertEqual(int(self.registry["medbin"]["image_count_total"]), 0)
        self.assertEqual(int(self.registry["ghs_hazard"]["image_count_total"]), 0)

    def test_newly_processed_images_decode_match_sha_and_max_dimensions(self) -> None:
        cap_by_obj = {
            "visible_hazard_screening": 1280,
            "unknown_object_screening": 640,
            "material_condition_assessment": 640,
            "material_classification": 640,
        }
        new_rows = [r for r in self.inventory if r["reused_existing"] == "false"]
        self.assertGreater(len(new_rows), 2500)
        for row in new_rows:
            fp = AI_ROOT / row["file_path"]
            self.assertTrue(fp.is_file(), f"Missing file: {row['file_path']}")
            self.assertEqual(sha256_file(fp), row["processed_sha256"])
            cap = cap_by_obj[row["objective"]]
            with Image.open(fp) as im:
                im.load()
                w, h = im.size
            self.assertEqual(w, int(row["width"]))
            self.assertEqual(h, int(row["height"]))
            self.assertLessEqual(max(w, h), cap, f"Exceeds {cap}px cap: {row['file_path']}")
            self.assertLessEqual(max(w, h), max(int(row["orig_width"]), int(row["orig_height"])), f"Upscaled image: {row['file_path']}")

    def test_coco_annotations_valid_and_in_bounds(self) -> None:
        for coco_path in sorted(PROCESSED_ROOT.glob("*/*/annotations_coco.json")):
            coco = json.loads(coco_path.read_text(encoding="utf-8"))
            im_map = {im["id"]: im for im in coco["images"]}
            for ann in coco["annotations"]:
                im = im_map[ann["image_id"]]
                x, y, w, h = ann["bbox"]
                self.assertGreater(w, 0.0, f"Non-positive bbox width in {coco_path}")
                self.assertGreater(h, 0.0, f"Non-positive bbox height in {coco_path}")
                self.assertGreaterEqual(x, -0.01)
                self.assertGreaterEqual(y, -0.01)
                self.assertLessEqual(x + w, im["width"] + 0.5)
                self.assertLessEqual(y + h, im["height"] + 0.5)

    def test_no_split_leakage_within_objectives(self) -> None:
        by_obj = defaultdict(lambda: defaultdict(lambda: defaultdict(set)))
        for row in self.inventory:
            obj = row["objective"]
            sp = row["split"]
            if sp not in ("train", "val", "test"):
                continue
            by_obj[obj]["raw_sha256"][sp].add(row["raw_sha256"])
            by_obj[obj]["processed_sha256"][sp].add(row["processed_sha256"])
            by_obj[obj]["near_dup_group"][sp].add(row["near_dup_group"])
            by_obj[obj]["split_group"][sp].add(row["split_group"])

        for obj, keys in by_obj.items():
            for field, sp_sets in keys.items():
                self.assertEqual(sp_sets["train"] & sp_sets["val"], set(), f"{obj} {field} leaks train<->val")
                self.assertEqual(sp_sets["train"] & sp_sets["test"], set(), f"{obj} {field} leaks train<->test")
                self.assertEqual(sp_sets["val"] & sp_sets["test"], set(), f"{obj} {field} leaks val<->test")

    def test_protected_benchmarks_and_shoe_failures_outside_training(self) -> None:
        protected_hashes = {r["sha256"] for r in self.protected["records"]}
        shoe_failures = set(self.protected["missed_shoe_failure_ids"])
        self.assertGreaterEqual(len(shoe_failures), 2)

        reused_val_test_by_obj = defaultdict(set)
        for row in self.inventory:
            if row["reused_existing"] == "true" and row["split"] in ("val", "test"):
                reused_val_test_by_obj[row["objective"]].add(row["processed_sha256"])

        for row in self.inventory:
            if row["split"] == "train":
                self.assertNotIn(row["raw_sha256"], shoe_failures, "Missed shoe failure leaked into train!")
                self.assertNotIn(row["processed_sha256"], shoe_failures, "Missed shoe failure leaked into train!")
                if row["reused_existing"] == "true":
                    self.assertNotIn(
                        row["processed_sha256"],
                        reused_val_test_by_obj[row["objective"]],
                        f"Reused train image overlaps val/test in {row['objective']}: {row['image_id']}",
                    )
            if row["reused_existing"] == "false":
                self.assertNotIn(row["raw_sha256"], protected_hashes, f"Protected benchmark image matched new image: {row['image_id']}")
                self.assertNotIn(row["processed_sha256"], protected_hashes, f"Protected benchmark image matched new image: {row['image_id']}")

    def test_no_fabricated_human_verification_or_unresolved_commercial_leak(self) -> None:
        self.assertGreater(len(self.review_queue), 100)
        for row in self.inventory:
            self.assertEqual(row["human_verified"], "false")
            if any(k in row["license_id"] for k in ("NC", "Flickr-Unverified", "Mixed", "mostafaabla", "techsash", "sumn2u", "zenodo:7709001", "uci:908")):
                self.assertEqual(
                    row["deployment_training_eligible"],
                    "false",
                    f"Unverified/non-commercial image marked deployment-eligible: {row['image_id']} ({row['license_id']})",
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
