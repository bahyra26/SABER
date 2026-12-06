"""Extend the immutable four-class snapshot with source-labeled paper/cardboard."""

import argparse
import json
import random
import shutil
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

from audit_phase210 import RAW, SOURCES
from build_phase210 import assign_splits, duplicate_groups, union_find, write
from prepare_dataset import orientation_hashes, RATIOS
from smoke_train_materials import AI, sha256, verified_images

CLASSES = ("organic", "paper", "plastic", "textile", "wood")


def build(output, paper_per_kind=400, seed=42, exclusions=None):
    exclusions = exclusions or {}
    base = AI / "datasets/materials-phase210"
    if output.exists() or not output.is_relative_to(AI / "datasets"):
        raise ValueError("Choose an unused directory under ai/datasets.")
    verified_images(base, set(CLASSES) - {"paper"})
    old = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    rows = []
    for row in old.values():
        if row["status"] != "kept":
            continue
        source = base / row["output"]
        with Image.open(source) as image:
            fingerprints = [f"{value:032x}" for value in orientation_hashes(image)]
        rows.append({**row, "source_file": str(source), "fingerprints": fingerprints,
                     "inherited_group": row["split_group"]})
    known = {row["sha256"] for row in rows}
    paper = {}
    invalid = []
    for archive, folder in (("archive.zip", "archive/original"), ("realwaste.zip", "realwaste/realwaste-main/RealWaste")):
        _, dataset, rights = SOURCES[archive]
        for kind in ("paper", "cardboard"):
            directory = RAW / "extracted" / folder / (kind.title() if archive == "realwaste.zip" else kind)
            for source in sorted(directory.glob("*")):
                if source.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
                    continue
                digest = sha256(source)
                if digest in exclusions:
                    continue
                if digest in known:
                    raise ValueError(f"Paper source conflicts with an existing category: {source}")
                if digest in paper:
                    continue
                try:
                    with Image.open(source) as image:
                        image.load()
                        fingerprints = [f"{value:032x}" for value in orientation_hashes(image)]
                except (OSError, ValueError) as error:
                    invalid.append({"source": str(source), "error": str(error)})
                    continue
                paper[digest] = {
                    "source_file": str(source), "source_path": source.relative_to(RAW).as_posix(),
                    "source_dataset": dataset, "original_label": kind, "target_class": "paper",
                    "sha256": digest, "content_hash": digest, "fingerprints": fingerprints,
                    "capture_group": "realwaste:single-collection-site" if archive == "realwaste.zip" else None,
                    "inherited_group": None, "domain_type": "generic_material",
                    "review_status": "source_label_not_human_verified", "license_status": rights,
                    "commercial_eligible": False,
                }
    selected = []
    for kind in ("paper", "cardboard"):
        candidates = sorted((row for row in paper.values() if row["original_label"] == kind), key=lambda row: row["sha256"])
        random.Random(seed).shuffle(candidates)
        if len(candidates) < paper_per_kind:
            raise ValueError(f"Insufficient {kind} images: {len(candidates)}")
        selected.extend(candidates[:paper_per_kind])
    rows.extend(selected)
    rows.sort(key=lambda row: row["sha256"])
    groups, links = duplicate_groups(rows, threshold=8)
    labels = defaultdict(set)
    for row, group in zip(rows, groups):
        labels[group].add(row["target_class"])
    conflicts = {group for group, categories in labels.items() if len(categories) > 1}
    accepted = []
    for row, group in zip(rows, groups):
        if group not in conflicts:
            accepted.append({**row, "duplicate_group": group})
    root, join = union_find(len(accepted))
    anchors = {}
    for index, row in enumerate(accepted):
        for kind in ("duplicate_group", "capture_group", "inherited_group"):
            if row.get(kind):
                join(index, anchors.setdefault((kind, row[kind]), index))
    split_groups = defaultdict(list)
    for index, row in enumerate(accepted):
        split_groups[accepted[root(index)]["sha256"]].append(row)
    assign_splits(split_groups, seed)
    # The entire RealWaste collection is a single site, retained in training.
    site_groups = {row["split_group"] for row in accepted
                   if row.get("capture_group") == "realwaste:single-collection-site"}
    for group in site_groups:
        for member in split_groups[group]:
            member["split"] = "train"
    counts = {split: Counter(row["target_class"] for row in accepted if row["split"] == split) for split in RATIOS}
    if any(set(counts[split]) != set(CLASSES) for split in RATIOS):
        raise ValueError(f"Missing class in split: {counts}")
    output.mkdir(parents=True)
    manifest = {}
    for split in RATIOS:
        for label in CLASSES:
            (output / split / label).mkdir(parents=True)
    for row in accepted:
        source = Path(row["source_file"])
        if sha256(source) != row["sha256"]:
            raise ValueError(f"Source changed: {source}")
        relative = Path(row["split"], row["target_class"], row["sha256"] + source.suffix.lower())
        shutil.copyfile(source, output / relative)
        record = {key: value for key, value in row.items() if key not in {"source_file", "fingerprints", "inherited_group"}}
        manifest[row["source_path"]] = {**record, "output": relative.as_posix(), "label": row["target_class"], "status": "kept"}
    write(output / "manifest.json", manifest)
    write(output / "class_distribution.json", {
        "seed": seed, "classes": CLASSES, "counts_by_split": counts,
        "by_class": dict(Counter(row["target_class"] for row in accepted)),
        "paper_by_kind": dict(Counter(row["original_label"] for row in accepted if row["target_class"] == "paper")),
        "limitations": ["Source labels for paper/cardboard are not human verified.",
                        "New grouped split; scores cannot be compared directly with the old holdout.",
                        "Local research only; image rights are not cleared for commercial use."],
    })
    write(output / "duplicate_audit.json", {
        "near_distance": 8, "near_union_links": links, "accepted_distinct_hashes": len(accepted),
        "excluded_conflicting_groups": sorted(conflicts), "invalid_paper_sources": invalid,
        "base_manifest_sha256": sha256(base / "manifest.json"),
        "excluded_paper_sources": exclusions,
    })
    verified_images(output, set(CLASSES))
    print(json.dumps({"images": len(accepted), "counts": counts}, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=AI / "datasets/materials-five-v1")
    parser.add_argument("--paper-per-kind", type=int, default=400)
    parser.add_argument("--exclusions", type=Path, default=AI / "docs/paper-label-exclusions.json")
    args = parser.parse_args()
    if args.paper_per_kind < 10:
        parser.error("Use at least ten images per paper/cardboard source label.")
    build(args.output.resolve(), args.paper_per_kind,
          exclusions=json.loads(args.exclusions.read_text(encoding="utf-8")))
