"""Build immutable benchmark & failure-case protection manifests to prevent split/training leakage."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from PIL import Image

from prepare_dataset import orientation_hashes
from storage_budget import AI_ROOT, BENCHMARKS_ROOT, ensure_required_dirs, sha256_file, write_json

PROTECTED_MANIFEST_PATH = BENCHMARKS_ROOT / "protected_benchmarks_manifest.json"
FAILURE_REGISTRY_PATH = BENCHMARKS_ROOT / "failure_cases_registry.json"


def _fingerprints_for_path(path: Path) -> list[str]:
    with Image.open(path) as img:
        img.load()
        return [f"{v:032x}" for v in orientation_hashes(img)]


def build_benchmark_protection() -> dict[str, Any]:
    ensure_required_dirs()
    protected_records: dict[str, dict[str, Any]] = {}
    failure_cases: list[dict[str, Any]] = []

    def add_protected(
        sha: str,
        path: Path,
        source_benchmark: str,
        split: str,
        label: str,
        capture_group: str | None = None,
        duplicate_group: str | None = None,
        failure_tag: str | None = None,
    ) -> None:
        if not path.is_file():
            return
        if sha in protected_records:
            rec = protected_records[sha]
            if source_benchmark not in rec["benchmarks"]:
                rec["benchmarks"].append(source_benchmark)
            if failure_tag and failure_tag not in rec["failure_tags"]:
                rec["failure_tags"].append(failure_tag)
            return
        protected_records[sha] = {
            "sha256": sha,
            "path": path.relative_to(AI_ROOT).as_posix(),
            "benchmarks": [source_benchmark],
            "protected_splits": [split],
            "label": label,
            "capture_group": capture_group,
            "duplicate_group": duplicate_group,
            "fingerprints": _fingerprints_for_path(path),
            "failure_tags": [failure_tag] if failure_tag else [],
        }

    # 1. Five-class material classifier held-out val/test (708 images) + test failure cases
    m5_dir = AI_ROOT / "datasets/materials-five-expanded-v2"
    m5_manifest = json.loads((m5_dir / "manifest.json").read_text(encoding="utf-8"))
    for row in m5_manifest.values():
        if row.get("split") in ("val", "test"):
            p = m5_dir / row["output"]
            add_protected(
                row["sha256"],
                p,
                "materials-five-expanded-v2",
                row["split"],
                row["target_class"],
                row.get("capture_group"),
                row.get("duplicate_group"),
            )

    m5_pred_csv = AI_ROOT / "experiments/material-classifier-five-v2-finetune/evaluation/test/predictions.csv"
    if m5_pred_csv.is_file():
        with m5_pred_csv.open(encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                if row.get("correct") == "False":
                    rel = row["image"]
                    p = m5_dir / rel
                    sha = sha256_file(p)
                    tag = f"material_v2_misclassified:{row['actual']}->predicted_{row['predicted']}"
                    add_protected(sha, p, "materials-five-expanded-v2", "test", row["actual"], failure_tag=tag)
                    failure_cases.append({
                        "failure_id": f"mat-v2-{sha[:12]}",
                        "source_experiment": "material-classifier-five-v2-finetune",
                        "image_path": p.relative_to(AI_ROOT).as_posix(),
                        "sha256": sha,
                        "actual_label": row["actual"],
                        "predicted_label": row["predicted"],
                        "confidence": float(row["confidence"]),
                        "domain_type": row.get("domain_type", ""),
                        "source_dataset": row.get("source_dataset", ""),
                        "category": "material_misclassification",
                        "must_stay_outside_training": True,
                    })

    # 2. Safety screening v1 held-out val/test (1,179 images) + error review cases (incl. missed shoes)
    s1_dir = AI_ROOT / "datasets/safety-screening-v1"
    s1_manifest = json.loads((s1_dir / "manifest.json").read_text(encoding="utf-8"))
    for row in s1_manifest.values():
        if row.get("split") in ("val", "test"):
            p = s1_dir / row["output"]
            tag = "heldout_footwear_screening" if row.get("original_label") == "shoes" else None
            add_protected(
                row["sha256"],
                p,
                "safety-screening-v1",
                row["split"],
                row["label"],
                row.get("capture_group"),
                row.get("duplicate_group"),
                failure_tag=tag,
            )

    s1_err_json = AI_ROOT / "experiments/safety-screening-v1/error_review_cases.json"
    if s1_err_json.is_file():
        for case in json.loads(s1_err_json.read_text(encoding="utf-8")):
            p = s1_dir / case["image"]
            sha = sha256_file(p) if p.is_file() else Path(case["image"]).stem
            kind = case.get("original_kind", "")
            is_shoe = kind == "shoes"
            missed_veto = not case.get("screening_review", True)
            tag = (
                "missed_shoe_veto_failure"
                if (is_shoe and missed_veto)
                else f"safety_screening_error:{case.get('actual')}:{kind}"
            )
            add_protected(sha, p, "safety-screening-v1", "test", case.get("actual", "unknown"), failure_tag=tag)
            failure_cases.append({
                "failure_id": f"screen-v1-{sha[:12]}",
                "source_experiment": "safety-screening-v1",
                "image_path": p.relative_to(AI_ROOT).as_posix() if p.is_file() else case["image"],
                "sha256": sha,
                "actual_label": case.get("actual"),
                "original_kind": kind,
                "baseline_category": case.get("baseline_category"),
                "baseline_confidence": case.get("baseline_confidence"),
                "screening_review": case.get("screening_review"),
                "screening_probabilities": case.get("screening_probabilities"),
                "category": "missed_shoe_ood_failure" if (is_shoe and missed_veto) else "safety_screening_error_review",
                "must_stay_outside_training": True,
            })

    # 3. Phase 7.3 & Phase 7.1 condition held-out benchmarks (val/test + 44 regression references)
    c73_path = AI_ROOT / "datasets/conditions-phase73-v1/experimental.json"
    if c73_path.is_file():
        c73 = json.loads(c73_path.read_text(encoding="utf-8"))
        reg_ids = set(c73.get("regression_reference_image_ids", []))
        for rec in c73.get("images", []):
            split = rec.get("split", "")
            img_id = rec.get("image_id", "")
            if split in ("val", "test") or img_id in reg_ids:
                p = AI_ROOT / rec["image_path"]
                add_protected(
                    img_id,
                    p,
                    "conditions-phase73-v1",
                    split or "regression_ref",
                    rec.get("material_category", "unknown"),
                    rec.get("capture_group") or None,
                    rec.get("duplicate_group") or None,
                    failure_tag="condition_regression_ref" if img_id in reg_ids else None,
                )

    # 4. Sample / diagnostic assets
    sample_paths = list((AI_ROOT / "datasets/samples").glob("*")) + list((AI_ROOT / "experiments").glob("sample-*.jpg")) + [
        AI_ROOT / "experiments/bus.jpg"
    ]
    for sp in sample_paths:
        if sp.is_file() and sp.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            sha = sha256_file(sp)
            add_protected(sha, sp, "local_diagnostic_samples", "sample_holdout", "sample", failure_tag="local_sample")

    protected_list = sorted(protected_records.values(), key=lambda r: r["sha256"])
    capture_groups = sorted({r["capture_group"] for r in protected_list if r.get("capture_group")})

    payload = {
        "purpose": "Immutable held-out benchmark and known failure protection registry for SisaJadi AI.",
        "near_duplicate_hamming_threshold": 8,
        "protected_unique_image_count": len(protected_list),
        "protected_capture_groups": capture_groups,
        "failure_case_count": len(failure_cases),
        "missed_shoe_failure_ids": [f["sha256"] for f in failure_cases if f["category"] == "missed_shoe_ood_failure"],
        "records": protected_list,
    }
    write_json(PROTECTED_MANIFEST_PATH, payload)
    write_json(FAILURE_REGISTRY_PATH, {"failure_cases": failure_cases})
    return payload


class ProtectedBenchmarkMatcher:
    """Fast 9-band LSH matcher blocking exact hashes, near duplicates (dist <= 8), and capture groups."""

    def __init__(self, manifest_payload: dict[str, Any] | None = None) -> None:
        if manifest_payload is None:
            manifest_payload = json.loads(PROTECTED_MANIFEST_PATH.read_text(encoding="utf-8"))
        self.records: list[dict[str, Any]] = manifest_payload["records"]
        self.sha_set = {r["sha256"]: r for r in self.records}
        self.capture_groups = set(manifest_payload.get("protected_capture_groups", []))
        self.threshold = int(manifest_payload.get("near_duplicate_hamming_threshold", 8))
        self.shifts = [14 * i for i in range(8)] + [112]
        self.masks = [(1 << 14) - 1] * 8 + [(1 << 16) - 1]
        self.bands: list[dict[int, list[int]]] = [{} for _ in range(9)]
        self.ref_ints: list[int] = []
        for idx, rec in enumerate(self.records):
            ref = int(rec["fingerprints"][0], 16)
            self.ref_ints.append(ref)
            for b_idx, (shift, mask) in enumerate(zip(self.shifts, self.masks)):
                self.bands[b_idx].setdefault((ref >> shift) & mask, []).append(idx)

    def match(
        self,
        *,
        raw_sha256: str | None = None,
        processed_sha256: str | None = None,
        fingerprints: list[str] | None = None,
        capture_group: str | None = None,
    ) -> dict[str, Any] | None:
        for sha in (raw_sha256, processed_sha256):
            if sha and sha in self.sha_set:
                rec = self.sha_set[sha]
                return {"reason": "exact_protected_benchmark_hash", "matched_sha256": sha, "benchmarks": rec["benchmarks"]}
        if capture_group and capture_group in self.capture_groups:
            return {"reason": "protected_benchmark_capture_group", "capture_group": capture_group}
        if fingerprints:
            views = [int(v, 16) for v in fingerprints]
            cands: set[int] = set()
            for b_idx, (shift, mask) in enumerate(zip(self.shifts, self.masks)):
                for view in views:
                    cands.update(self.bands[b_idx].get((view >> shift) & mask, ()))
            for idx in cands:
                dist = min((view ^ self.ref_ints[idx]).bit_count() for view in views)
                if dist <= self.threshold:
                    rec = self.records[idx]
                    return {
                        "reason": "near_duplicate_protected_benchmark",
                        "hamming_distance": dist,
                        "matched_sha256": rec["sha256"],
                        "benchmarks": rec["benchmarks"],
                        "failure_tags": rec.get("failure_tags", []),
                    }
        return None


if __name__ == "__main__":
    summary = build_benchmark_protection()
    print(json.dumps({
        "protected_unique_image_count": summary["protected_unique_image_count"],
        "protected_capture_groups": len(summary["protected_capture_groups"]),
        "failure_case_count": summary["failure_case_count"],
        "missed_shoe_failure_ids": summary["missed_shoe_failure_ids"],
    }, indent=2))
