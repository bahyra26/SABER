"""Build and run a single group-isolated physical-damage recovery experiment."""

import argparse
import random
from collections import Counter
from pathlib import Path

import numpy as np
import torch

from evaluate_condition_classifier import evaluate, predictions, score, validation_thresholds
from expand_condition_dataset import INDEX, PILOT, csv_rows
from prepare_condition_dataset import (
    AI, CONDITIONS, KNOWN, group_candidates, json_lines, label_counts, read, read_image,
    read_reviews, sha256, supports, write,
)
from train_condition_classifier import WEAK_ORIGIN, model_for, select_device, train, validate_splits

OLD_DATA = AI / "datasets/conditions-phase71-v1/experimental.json"
OLD_RUN = AI / "experiments/condition-classifier-phase72-weak-v1"
REVIEW = AI / "annotations/phase73-v1"
LABEL = "physical_damage"
FOCUS = ("plastic", "wood")
SEED = 42


def reserve(rows, held_out, rng):
    used = set(held_out)
    partitions = {}
    for split in ("test", "val"):
        for material in FOCUS:
            for state in sorted(KNOWN):
                limit = 1 if split == "val" else 2 if material == "wood" and state == "present" else 3
                by_group = {}
                for row in rows:
                    if row["material_category"] == material and row[LABEL] == state and row["split_group"] not in used:
                        by_group.setdefault(row["split_group"], row["source_dataset"])
                groups = sorted(by_group)
                rng.shuffle(groups)
                chosen = set()
                seen_sources = Counter()
                for _ in range(min(limit, len(groups))):
                    group = min(groups, key=lambda key: seen_sources[by_group[key]])
                    groups.remove(group)
                    seen_sources[by_group[group]] += 1
                    chosen.add(group)
                used.update(chosen)
                partitions.update(dict.fromkeys(chosen, split))
    return partitions


def build(out):
    old = read(OLD_DATA)
    templates = sorted(REVIEW.glob("targeted-*/review_template.csv"))
    sheets = sorted(REVIEW.glob("targeted-*/agent_observations.csv"))
    previous = [PILOT / "review_template.csv", *sorted((AI / "annotations/phase71-v1").glob("batch-*/review_template.csv"))]
    screened = {r["image_id"] for r in csv_rows(templates)}
    if not screened or screened & {r["image_id"] for r in csv_rows(previous)}:
        raise ValueError("The recovery batches must contain new, previously unscreened images.")
    index = json_lines(INDEX)
    source = {r["image_id"]: r for r in index}
    decisions = read_reviews(sheets, source)
    if not decisions.keys() <= screened or any(len(items) != 1 or items[0]["annotator_type"] != "agent"
                                                for items in decisions.values()):
        raise ValueError("Expected one agent proposal per annotated image in the new batches.")
    hints = {r["image_id"]: r["related_group"] for r in old["candidate_records"] if r["related_group"]}
    hints.update({key: items[0]["related_group"] for key, items in decisions.items() if items[0]["related_group"]})
    groups = group_candidates(index, {}, hints)
    old_rows = [{**r, "split_group": groups[r["image_id"]]} for r in old["images"]]
    old_partitions = {r["split_group"]: r["split"] for r in old_rows}
    validate_splits(old_rows, old["supported_labels"])
    usable = [
        {**source[key], **items[0], "split_group": groups[key]}
        for key, items in decisions.items()
        if items[0]["review_status"] != "excluded" and any(items[0][label] in KNOWN for label in CONDITIONS)
    ]
    for row in usable:
        read_image(row).close()
    distinct_new = [r for r in usable if r["split_group"] not in old_partitions]
    reservations = reserve(distinct_new, old_partitions, random.Random(SEED))
    development = [r for r in old_rows if r["split"] != "test"]
    new_rows = [
        {**r, "split": old_partitions.get(r["split_group"], reservations.get(r["split_group"], "train"))}
        for r in usable if old_partitions.get(r["split_group"]) != "test"
    ]
    rows = development + new_rows
    frozen = [r for r in old_rows if r["split"] == "test"]
    validate_splits(rows, [])
    if {r["split_group"] for r in rows if r["split"] == "test"} & old_partitions.keys():
        raise ValueError("Old groups would enter the new holdout.")
    splits = {name: [r for r in rows if r["split"] == name] for name in ("train", "val", "test")}
    new_positive_groups = {
        material: len({r["split_group"] for r in distinct_new if r[LABEL] == "present" and r["material_category"] == material})
        for material in FOCUS
    }
    test_by_material = {
        material: supports([r for r in splits["test"] if r["material_category"] == material], LABEL)
        for material in FOCUS
    }
    ready = (
        sum(new_positive_groups.values()) >= 12 and min(new_positive_groups.values()) >= 3
        and all(min(supports(splits[name], LABEL)["groups"].values()) >= floor
                for name, floor in (("train", 8), ("val", 2), ("test", 5)))
        and all(min(support["groups"].values()) >= 2 for support in test_by_material.values())
    )
    manifest = {
        "dataset_version": out.name, "label_origin": WEAK_ORIGIN, "human_verified": False,
        "experimental_training_ready": ready, "production_training_allowed": False,
        "supported_labels": [LABEL] if ready else [], "seed": SEED, "images": rows,
        "regression_reference_image_ids": sorted(r["image_id"] for r in frozen),
        "input_sha256": {"prior_manifest": sha256(OLD_DATA), "index": sha256(INDEX),
                         **{path.parent.name: sha256(path) for path in sheets}},
    }
    stats = {
        "screened": len(screened), "annotations": len(decisions), "accepted": len(usable),
        "rejected": sum(items[0]["review_status"] == "excluded" for items in decisions.values()),
        "deferred": len(decisions) - len(usable) - sum(items[0]["review_status"] == "excluded" for items in decisions.values()),
        "new_screened_by_source": Counter(source[key]["source_dataset"] for key in screened),
        "accepted_by_material": Counter(r["material_category"] for r in usable),
        "accepted_by_source": Counter(r["source_dataset"] for r in usable),
        "new_states": label_counts(usable), "new_states_by_material": {
            material: label_counts([r for r in usable if r["material_category"] == material])
            for material in sorted({r["material_category"] for r in usable})
        },
        "remaining_unscreened": 36609 - len(screened), "reused_development": len(development),
        "quarantined_new_regression_group_links": len(usable) - len(new_rows),
        "new_group_positives_by_material": new_positive_groups, "test_by_material": test_by_material,
        "split_sizes": {name: len(items) for name, items in splits.items()},
        "split_states": {name: label_counts(items) for name, items in splits.items()},
        "split_damage_support": {name: supports(items, LABEL) for name, items in splits.items()},
        "gate_passed": ready, "human_verified": 0,
    }
    out.mkdir(parents=True)
    write(out / "experimental.json", manifest)
    write(out / "recovery_audit.json", stats)
    print(f"Reviewed {len(screened)} new images, accepted {len(usable)}. Training gate: {ready}.", flush=True)


def compare(args, manifest):
    metrics = read(args.output)
    records = metrics["held_out_predictions"]
    old_config = read(OLD_RUN / "config.json")
    frozen = read(OLD_RUN / "test_metrics.json")
    old_checkpoint = OLD_RUN / "best.pt"
    if old_config["manifest_sha256"] != sha256(OLD_DATA) or sha256(old_checkpoint) != frozen["checkpoint_sha256"]:
        raise ValueError("Phase 7.2 regression artifacts changed.")
    device = select_device(args.device)
    saved = torch.load(old_checkpoint, map_location="cpu", weights_only=True)
    old_labels = saved["labels"]
    model = model_for(old_labels).to(device).eval()
    model.load_state_dict(saved["model"])
    old_index = old_labels.index(LABEL)
    old_manifest = {**manifest, "supported_labels": old_labels}
    old_rows, old_scores, _ = predictions(model, old_manifest, "test", device, args.batch)
    old_by_id = {r["image_id"]: p for r, p in zip(old_rows, old_scores[:, old_index], strict=True)}
    targets = np.array([[int(r["conditions"][LABEL]["reference_status"] == "present")] for r in records])
    if any(r["conditions"][LABEL]["reference_status"] not in KNOWN for r in records):
        raise ValueError("The focused test comparison requires binary damage references.")
    prior_rows = [r for r in manifest["images"] if r["split"] == "train" and r[LABEL] in KNOWN]
    prevalence = sum(r[LABEL] == "present" for r in prior_rows) / len(prior_rows)
    val_targets = np.array([[int(r[LABEL] == "present")] for r in manifest["images"]
                            if r["split"] == "val" and r[LABEL] in KNOWN])
    prevalence_thresholds = validation_thresholds(np.full(val_targets.shape, prevalence), val_targets, [LABEL])
    old_threshold = {LABEL: frozen["thresholds"][LABEL]}
    previous_scores = np.array([[old_by_id[r["image_id"]]] for r in records])
    write(args.run / "comparison.json", {
        "reference": "Same new holdout, agent-proposed physical damage annotations",
        "phase72_frozen_checkpoint": str(old_checkpoint.relative_to(AI)),
        "phase72_threshold": old_threshold[LABEL],
        "phase72": score(previous_scores, targets, [LABEL], old_threshold, 0),
        "phase72_original_regression_reference": frozen["test"]["per_label"][LABEL],
        "phase73": metrics["test"],
        "material_only": metrics["category_only_baseline"],
        "train_prevalence": prevalence, "prevalence_threshold": prevalence_thresholds[LABEL],
        "prevalence_only": score(np.full(targets.shape, prevalence), targets, [LABEL], prevalence_thresholds, 0),
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["build", "train", "evaluate"])
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--run", type=Path)
    parser.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    args = parser.parse_args()
    if args.action == "build":
        build(args.dataset)
        return
    if args.run is None:
        parser.error("--run is required for training or evaluation")
    args.manifest = args.dataset / "experimental.json"
    manifest = read(args.manifest)
    if (not manifest["experimental_training_ready"] or manifest["supported_labels"] != [LABEL] or
            manifest["label_origin"] != WEAK_ORIGIN or manifest["production_training_allowed"]):
        raise ValueError("The Phase 7.3 focused recovery gate is closed.")
    validate_splits(manifest["images"], [LABEL])
    args.epochs, args.patience, args.lr, args.batch, args.seed = 30, 7, .0003, 16, SEED
    args.diversity_note = "Agent-reviewed recovery focused on plastic and wood damage. Human review pending."
    if args.action == "train":
        args.output = args.run
        train(args, weak_manifest=manifest)
    else:
        args.output = args.run / "test_metrics.json"
        args.abstain_margin = 0
        evaluate(args, weak_manifest=manifest)
        compare(args, manifest)


if __name__ == "__main__":
    main()
