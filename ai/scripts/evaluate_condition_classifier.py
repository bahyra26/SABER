"""Choose thresholds on validation data and score condition labels on holdout."""

import argparse
from collections import Counter
from pathlib import Path
from time import perf_counter

import numpy as np
import torch
from torch.utils.data import DataLoader

from prepare_condition_dataset import read, sha256, write
from train_condition_classifier import SIZE, WEAK_ORIGIN, ConditionImages, checked_manifest, model_for, select_device


def predictions(model, manifest, split, device, batch):
    dataset = ConditionImages(manifest, split)
    scores, targets = [], []
    with torch.inference_mode():
        for images, labels in DataLoader(dataset, batch_size=batch):
            scores.append(model(images.to(device)).sigmoid().cpu().numpy())
            targets.append(labels.numpy())
    return dataset.rows, np.concatenate(scores), np.concatenate(targets)


def divide(numerator, denominator):
    return float(numerator / denominator) if denominator else None


def curve(scores, targets):
    if not len(targets) or not (targets == 1).any():
        return []
    order = np.argsort(-scores, kind="stable")
    ordered_scores, ordered_targets = scores[order], targets[order]
    ends = np.flatnonzero(np.r_[ordered_scores[:-1] != ordered_scores[1:], True])
    cumulative = np.cumsum(ordered_targets == 1)
    positives = int(cumulative[-1])
    return [{"threshold": float(ordered_scores[i]), "precision": float(cumulative[i] / (i + 1)),
             "recall": float(cumulative[i] / positives), "f1": float(2 * cumulative[i] / (i + 1 + positives))}
            for i in ends]


def metrics(counts):
    tp, fp, tn, fn = (counts[key] for key in ("tp", "fp", "tn", "fn"))
    return {
        **counts, "precision": divide(tp, tp + fp), "recall": divide(tp, tp + fn),
        "f1": divide(2 * tp, 2 * tp + fp + fn), "false_positive_rate": divide(fp, fp + tn),
        "false_negative_rate": divide(fn, fn + tp),
        "coverage": divide(tp + fp + tn + fn, counts["known"]),
    }


def score(scores, targets, labels, thresholds, margin, with_curves=False):
    per_label = {}
    keys = ("known", "tp", "fp", "tn", "fn")
    totals = dict.fromkeys(keys, 0)
    for index, label in enumerate(labels):
        known = targets[:, index] >= 0
        probabilities, target = scores[known, index], targets[known, index]
        threshold = thresholds[label]
        pos = probabilities >= threshold
        assessed = np.ones(len(target), dtype=bool) if margin == 0 else np.abs(probabilities - threshold) > margin
        counts = {
            "known": len(target), "tp": int((assessed & pos & (target == 1)).sum()),
            "fp": int((assessed & pos & (target == 0)).sum()), "tn": int((assessed & ~pos & (target == 0)).sum()),
            "fn": int((assessed & ~pos & (target == 1)).sum()),
        }
        for key in keys:
            totals[key] += counts[key]
        per_label[label] = {
            **metrics(counts), "positive_support": int((target == 1).sum()),
            "negative_support": int((target == 0).sum()), "unassessed_by_annotation": int((~known).sum()),
        }
        if with_curves:
            per_label[label]["precision_recall_curve"] = curve(probabilities, target)
    f1s = [row["f1"] for row in per_label.values() if row["f1"] is not None and
           row["positive_support"] and row["negative_support"]]
    return {"per_label": per_label, "macro_f1": divide(sum(f1s), len(f1s)), "micro": metrics(totals)}


def validation_thresholds(scores, targets, labels):
    thresholds = {}
    for index, label in enumerate(labels):
        known = targets[:, index] >= 0
        points = curve(scores[known, index], targets[known, index])
        chosen = max(points, key=lambda point: (point["f1"], -abs(point["threshold"] - .5)))
        thresholds[label] = chosen["threshold"]
    return thresholds


def model_latency(model, device, manifest):
    dataset = ConditionImages(manifest, "test")
    inputs = [dataset[i][0].unsqueeze(0).to(device) for i in range(len(dataset))]

    def synchronize():
        if device.type == "cuda":
            torch.cuda.synchronize(device)

    times = []
    with torch.inference_mode():
        for sample in inputs[:10]:
            model(sample).sigmoid()
        synchronize()
        for sample in inputs:
            start = perf_counter()
            model(sample).sigmoid()
            synchronize()
            times.append((perf_counter() - start) * 1000)
    return {
        "device": str(device), "batch": 1, "warmup": min(10, len(inputs)), "samples": len(times),
        "input_size": SIZE, "scope": "eager model forward and sigmoid on device",
        "median_ms": float(np.median(times)), "p95_ms": float(np.percentile(times, 95)),
    }


def weak_diagnostics(manifest, val_rows, val_targets, test_rows, test_scores, test_targets, thresholds):
    labels = manifest["supported_labels"]
    materials = sorted({row["material_category"] for row in manifest["images"]})
    train_rows = [row for row in manifest["images"] if row["split"] == "train"]
    material_gate = {}
    priors = {}
    for category in materials:
        material_gate[category] = {}
        priors[category] = {}
        for label in labels:
            groups = {}
            for split, rows in (("train", train_rows), ("val", val_rows)):
                groups[split] = {
                    state: len({row["split_group"] for row in rows if
                                row["material_category"] == category and row[label] == state})
                    for state in ("present", "absent")
                }
            assessed = min(groups["train"].values()) >= 2 and min(groups["val"].values()) >= 1
            material_gate[category][label] = {
                "status": "experimental_only" if assessed else "not_assessed", "groups": groups,
            }
            counts = Counter(row[label] for row in train_rows if row["material_category"] == category)
            global_counts = Counter(row[label] for row in train_rows)
            if counts["present"] + counts["absent"] == 0:
                counts = global_counts
            priors[category][label] = counts["present"] / (counts["present"] + counts["absent"])

    def prior_scores(rows):
        return np.array([[priors[row["material_category"]][label] for label in labels] for row in rows])

    prior_thresholds = validation_thresholds(prior_scores(val_rows), val_targets, labels)
    records = []
    for row, probabilities, targets in zip(test_rows, test_scores, test_targets, strict=True):
        conditions = {}
        for label, probability, target in zip(labels, probabilities, targets, strict=True):
            positive = bool(probability >= thresholds[label])
            covered = material_gate[row["material_category"]][label]["status"] == "experimental_only"
            error = "fp" if target == 0 and positive else "fn" if target == 1 and not positive else None
            conditions[label] = {
                "raw_experimental_score": float(probability), "reference_status": row[label],
                "assessment": ("detected" if positive else "not_detected") if covered else "not_assessed",
                "raw_benchmark_error": error,
            }
        records.append({
            **{key: row[key] for key in ("image_id", "image_path", "source_dataset", "material_category", "review_notes")},
            "conditions": conditions,
        })
    return {
        "material_gate": material_gate,
        "material_gate_scope": "Minimum two train and one val groups per state. Local research only.",
        "category_only_baseline": {
            "train_prevalence_by_material": priors, "thresholds_from_validation": prior_thresholds,
            **score(prior_scores(test_rows), test_targets, labels, prior_thresholds, 0),
        },
        "held_out_predictions": records,
    }


def evaluate(args, *, weak_manifest=None):
    if not 0 <= args.abstain_margin < .5 or args.batch < 1:
        raise ValueError("Invalid abstention margin or batch size.")
    manifest = checked_manifest(args.manifest) if weak_manifest is None else weak_manifest
    if args.output.exists():
        raise FileExistsError(args.output)
    config = read(args.run / "config.json")
    if config["manifest_sha256"] != sha256(args.manifest):
        raise ValueError("Checkpoint run belongs to a different dataset manifest.")
    labels = manifest["supported_labels"]
    checkpoint = args.run / "best.pt"
    device = select_device(args.device)
    saved = torch.load(checkpoint, map_location="cpu", weights_only=True)
    if saved["labels"] != labels or config["labels"] != labels:
        raise ValueError("Checkpoint and manifest label order differ.")
    model = model_for(labels).to(device).eval()
    model.load_state_dict(saved["model"])
    val_rows, val_scores, val_labels = predictions(model, manifest, "val", device, args.batch)
    thresholds = validation_thresholds(val_scores, val_labels, labels)
    rows, test_scores, test_labels = predictions(model, manifest, "test", device, args.batch)
    materials = {}
    for material in sorted({row["material_category"] for row in rows}):
        mask = np.array([row["material_category"] == material for row in rows])
        materials[material] = {"images": int(mask.sum()), **score(
            test_scores[mask], test_labels[mask], labels, thresholds, args.abstain_margin
        )}
    result = {
        "label_order": labels, "checkpoint_sha256": sha256(checkpoint),
        "manifest_sha256": config["manifest_sha256"], "best_epoch": saved["epoch"],
        "threshold_source": "validation maximum F1", "thresholds": thresholds,
        "abstain_margin": args.abstain_margin,
        "test": {"images": len(rows), **score(test_scores, test_labels, labels, thresholds, args.abstain_margin, True)},
        "by_material": materials,
    }
    if weak_manifest is not None:
        if any(doc.get("label_origin") != WEAK_ORIGIN or not doc.get("experimental_only") for doc in (saved, config)):
            raise ValueError("A weak benchmark requires a weakly supervised experimental checkpoint.")
        result.update(
            label_origin=WEAK_ORIGIN, human_verified=False, independent_accuracy_available=False,
            reference="Agreement against agent-proposed annotations",
            latency=model_latency(model, device, manifest),
            **weak_diagnostics(manifest, val_rows, val_labels, rows, test_scores, test_labels, thresholds),
        )
    write(args.output, result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    parser.add_argument("--abstain-margin", type=float, default=0)
    args = parser.parse_args()
    try:
        evaluate(args)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
