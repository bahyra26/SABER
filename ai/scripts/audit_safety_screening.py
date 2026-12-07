"""Audit an isolated review model and compare abstention with the category model."""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

from build_phase210 import duplicate_groups, write
from prepare_dataset import orientation_hashes
from smoke_train_materials import AI, sha256, verified_images
from train_classifier import verify_dataset_report
from evaluate_classifier import configure_strict_fp32


def wilson(correct, total):
    if not total:
        return None
    p, z = correct / total, 1.95996398454
    center = p + z * z / (2 * total)
    half = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total))
    scale = 1 + z * z / total
    return [(center - half) / scale, (center + half) / scale]


def summarize(rows, key):
    result = {}
    for label in sorted({row["actual"] for row in rows}):
        cases = [row for row in rows if row["actual"] == label]
        reviewed = sum(row[key] for row in cases)
        result[label] = {"images": len(cases), "reviewed": reviewed, "review_rate": reviewed / len(cases),
                         "review_rate_wilson95": wilson(reviewed, len(cases))}
        if label == "material_candidate":
            result[label]["false_review_rate"] = reviewed / len(cases)
        else:
            result[label]["missed_review"] = len(cases) - reviewed
    return result


def audit(run, output=None, strict_fp32=False):
    output = output.resolve() if output else run / "safety_audit.json"
    if not output.is_relative_to(run):
        raise ValueError("Audit output must be inside the selected run.")
    if output.exists():
        raise FileExistsError(output)
    config = json.loads((run / "training_config.json").read_text())
    training = json.loads((run / "training_summary.json").read_text())
    dataset = Path(config["dataset"])
    if sha256(dataset / "manifest.json") != config["manifest_sha256"] or sha256(run / "train/weights/best.pt") != training["best_sha256"]:
        raise ValueError("Frozen training inputs or checkpoint changed.")
    classes = set(config["classes"])
    if (run / "data/test").exists():
        raise ValueError("Test images must not be copied into the training data directory.")
    images, counts = verified_images(dataset, classes)
    verify_dataset_report(dataset, counts, len(images))
    manifest = json.loads((dataset / "manifest.json").read_text())
    rows = list(manifest.values())
    fingerprints = []
    for row in rows:
        with Image.open(dataset / row["output"]) as image:
            fingerprints.append(dict(row, fingerprints=[f"{value:032x}" for value in orientation_hashes(image)]))
    groups, links = duplicate_groups(fingerprints, 8)
    group_splits = defaultdict(set)
    for group, row in zip(groups, rows, strict=True):
        group_splits[group].add(row["split"])
    crossing = sum(len(splits) > 1 for splits in group_splits.values())
    if crossing:
        raise ValueError("Near-image leakage found in independent recheck.")
    medical_days = defaultdict(set)
    for row in rows:
        if row["target_class"] == "medical_review":
            medical_days[row["capture_group"]].add(row["split"])
            if ("DATASET B" in row["source_path"]) != (row["split"] == "test"):
                raise ValueError("Medical source B must remain test-only.")
    base_hash = sha256(AI / "datasets/materials-five-expanded-v2/manifest.json")
    distribution = json.loads((dataset / "class_distribution.json").read_text())
    if base_hash != distribution["source_material_manifest_sha256"]:
        raise ValueError("Original material dataset changed.")

    import torch
    from ultralytics import YOLO
    torch.set_num_threads(1)
    if strict_fp32:
        configure_strict_fp32()
    baseline_run = AI / "experiments/material-classifier-five-v2-finetune"
    baseline_weights = baseline_run / "train/weights/best.pt"
    expected = json.loads((baseline_run / "training_summary.json").read_text())["best_sha256"]
    if sha256(baseline_weights) != expected:
        raise ValueError("Original material model changed.")
    baseline_config = json.loads((baseline_run / "training_config.json").read_text())
    if base_hash != baseline_config["manifest_sha256"]:
        raise ValueError("Original material training manifest changed.")
    baseline, candidate = YOLO(str(baseline_weights)), YOLO(str(run / "train/weights/best.pt"))
    gate = json.loads((dataset / "promotion-gate.json").read_text())
    test = sorted((row for row in rows if row["split"] == "test"), key=lambda row: row["output"])
    predictions = []
    for offset in range(0, len(test), 64):
        batch = test[offset:offset + 64]
        paths = [str(dataset / row["output"]) for row in batch]
        original = baseline.predict(paths, imgsz=224, device=0 if torch.cuda.is_available() else "cpu", verbose=False)
        screened = candidate.predict(paths, imgsz=224, device=0 if torch.cuda.is_available() else "cpu", verbose=False)
        for row, first, second in zip(batch, original, screened, strict=True):
            core_scores = sorted(first.probs.data.cpu().tolist(), reverse=True)
            probabilities = {second.names[i]: float(value) for i, value in enumerate(second.probs.data.cpu())}
            predictions.append({"image": row["output"], "actual": row["target_class"],
                                "original_kind": row.get("original_label", row.get("material_class", Path(row["source_path"]).parent.name)),
                                "baseline_category": first.names[first.probs.top1], "baseline_confidence": core_scores[0],
                                "baseline_review": core_scores[0] < .70 or core_scores[0] - core_scores[1] < .20,
                                "screening_review": probabilities["material_candidate"] < gate["review_if_material_probability_below"],
                                "screening_probabilities": probabilities})
    original, screened = summarize(predictions, "baseline_review"), summarize(predictions, "screening_review")
    checks = {}
    for label in ("battery_review", "medical_review"):
        checks[label + "_recall"] = screened[label]["review_rate"] >= gate["hazard_review_recall_minimum"]
        checks[label + "_wilson_lower"] = screened[label]["review_rate_wilson95"][0] >= gate["hazard_recall_wilson_lower_minimum"]
    checks["unsupported_recall"] = screened["unsupported_review"]["review_rate"] >= gate["unsupported_review_recall_minimum"]
    checks["material_false_review"] = screened["material_candidate"]["false_review_rate"] <= gate["material_candidate_false_review_maximum"]
    checks["independent_UMKM_validation"] = False
    checks["verified_image_rights"] = False
    document = {
        "dataset_images": len(rows), "counts_by_split": counts, "manifest_sha256": config["manifest_sha256"],
        "checkpoint_sha256": training["best_sha256"], "original_material_checkpoint_unchanged": True,
        "strict_fp32": strict_fp32,
        "cudnn_allow_tf32": torch.backends.cudnn.allow_tf32,
        "cross_split_near_groups": crossing, "near_union_links_recheck": links,
        "medical_days": {key: sorted(value) for key, value in medical_days.items()},
        "sources": dict(Counter(row["source_dataset"] for row in rows)),
        "baseline_review_policy": original, "candidate_review_policy": screened,
        "review_by_original_kind": {kind: summarize([dict(row, actual=kind) for row in predictions if row["original_kind"] == kind], "screening_review")[kind]
                                    for kind in sorted({row["original_kind"] for row in predictions})},
        "promotion_checks": checks, "promoted": all(checks.values()), "production_enabled": False,
        "limits": ["Medical source/background is confounded with its label; different-day B is still the same collection setup.",
                   "Battery object/producer identities are unavailable; perceptual deduplication cannot prove object independence.",
                   "No chemical contamination ground truth, severity labels, or independent UMKM field validation.",
                   "Unknown objects cover only selected glass, metal and shoes, not every out-of-scope object.",
                   "New visual labels are agent-reviewed, not human or hazardous-material expert verified.",
                   "Image rights are not cleared for commercial reuse; raw images and model weights remain private local files."],
        "predictions": predictions,
    }
    write(output, document)
    print(json.dumps({key: value for key, value in document.items() if key != "predictions"}, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--strict-fp32", action="store_true")
    args = parser.parse_args()
    audit(args.run.resolve(), args.output, args.strict_fp32)
