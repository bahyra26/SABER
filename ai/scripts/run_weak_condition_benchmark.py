"""Run the isolated local Phase 7.2 benchmark against agent proposals."""

import argparse
from collections import Counter
from pathlib import Path

from evaluate_condition_classifier import evaluate
from expand_condition_dataset import INDEX, PILOT
from prepare_condition_dataset import (
    AI, CONDITIONS, KNOWN, SPLITS, group_candidates, json_lines, label_counts, read, read_image,
    read_reviews, sha256, supports, write,
)
from train_condition_classifier import SIZE, WEAK_ORIGIN, train, validate_splits

DATASET = AI / "datasets/conditions-phase71-v1"
CONFIG = DATASET / "weak_benchmark_config.json"
LABELS = ["suspected_mold", "discoloration", "visible_decay", "physical_damage"]
SHEETS = [PILOT / "agent_observations.csv", *(
    AI / f"annotations/phase71-v1/batch-{batch}/agent_observations.csv" for batch in "abc"
)]


def audit(manifest, cfg):
    rows = manifest["images"]
    if (manifest["label_origin"] != WEAK_ORIGIN or not manifest["experimental_training_ready"] or
            manifest["production_training_allowed"] or cfg["production_use"] or
            cfg["label_origin"] != "agent-proposed" or manifest["supported_labels"] != cfg["labels"] or
            cfg["labels"] != LABELS or cfg["size"] != SIZE or manifest["seed"] != cfg["seed"]):
        raise ValueError("Invalid Phase 7.1 weak benchmark metadata.")
    sheet_hashes = {path.parent.name: sha256(path) for path in SHEETS}
    recorded_hashes = {
        Path(key).parent.name: value for key, value in manifest["agent_input_sha256"].items()
    }
    index_hash = sha256(INDEX)
    if sheet_hashes != recorded_hashes or index_hash != manifest["index_sha256"]:
        raise ValueError("Phase 7.1 annotation or index hash changed.")
    indexed = json_lines(INDEX)
    sources = {row["image_id"]: row for row in indexed}
    reviews = read_reviews(SHEETS, sources)
    related = {key: entries[0]["related_group"] for key, entries in reviews.items() if entries[0]["related_group"]}
    groups = group_candidates(indexed, reviews, related)
    sizes = Counter(row["split"] for row in rows)
    if sizes != {"train": 206, "val": 45, "test": 44} or {r["image_id"] for r in rows} != set(manifest["eligible_candidate_ids"]):
        raise ValueError("Phase 7.1 candidate set or split size changed.")
    validate_splits(rows, [])
    for row in rows:
        key = row["image_id"]
        record = reviews.get(key, [])
        source = sources[key]
        if (len(record) != 1 or record[0]["annotator_type"] != "agent" or record[0]["review_status"] == "excluded" or
                any(row[field] != value for field, value in record[0].items()) or
                any(row[field] != value for field, value in source.items()) or groups[key] != row["split_group"]):
            raise ValueError(f"Unexpected provenance or related group for {key}.")
        read_image(row).close()
    subsets = {split: [row for row in rows if row["split"] == split] for split in SPLITS}
    by_split = {split: {label: supports(subsets[split], label) for label in CONDITIONS} for split in SPLITS}
    overall = {label: supports(rows, label) for label in CONDITIONS}
    minimum = {"train": 5, "val": 2, "test": 2}
    supported = [
        label for label in LABELS if all(len(overall[label]["sources"][state]) >= 2 and all(
            by_split[split][label]["groups"][state] >= minimum[split] for split in SPLITS
        ) for state in KNOWN)
    ]
    if not supported:
        raise ValueError("No experimental labels pass the group and support gate.")
    validate_splits(rows, supported)
    return {
        "label_origin": WEAK_ORIGIN, "human_verified": False, "dataset_version": DATASET.name,
        "image_count": len(rows), "groups": len(set(groups[row["image_id"]] for row in rows)),
        "split_sizes": sizes, "usable_labels": supported, "excluded_configured_labels": sorted(set(LABELS) - set(supported)),
        "source_counts": Counter(row["source_dataset"] for row in rows),
        "material_counts": Counter(row["material_category"] for row in rows),
        "domain_counts": Counter(row["domain_type"] for row in rows),
        "overall_support": overall, "support_by_split": by_split,
        "annotation_states": {split: label_counts(items) for split, items in subsets.items()},
        "index_sha256": index_hash, "agent_sheet_sha256": sheet_hashes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["train", "evaluate"])
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--patience", type=int, default=7)
    args = parser.parse_args()
    cfg = read(CONFIG)
    args.manifest = DATASET / cfg["dataset"]
    args.batch, args.lr, args.seed = cfg["batch"], cfg["learning_rate"], cfg["seed"]
    args.diversity_note = "Agent proposals from five sources. Human review is pending. See dataset_audit.json."
    args.output = args.run if args.stage == "train" else args.run / "test_metrics.json"
    args.abstain_margin = 0
    try:
        manifest = read(args.manifest)
        if args.stage == "train":
            audit_result = audit(manifest, cfg)
            print(f"Audited {audit_result['image_count']} images. Supported labels: {audit_result['usable_labels']}",
                  flush=True)
            manifest["supported_labels"] = audit_result["usable_labels"]
            train(args, weak_manifest=manifest)
            write(args.run / "dataset_audit.json", {
                **audit_result, "manifest_sha256": sha256(args.manifest), "benchmark_config_sha256": sha256(CONFIG),
            })
        else:
            audit_result = read(args.run / "dataset_audit.json")
            if (audit_result["manifest_sha256"] != sha256(args.manifest) or
                    audit_result["benchmark_config_sha256"] != sha256(CONFIG)):
                raise ValueError("Benchmark inputs differ from the audited training run.")
            manifest["supported_labels"] = audit_result["usable_labels"]
            evaluate(args, weak_manifest=manifest)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
