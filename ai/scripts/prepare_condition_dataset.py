"""Inventory local Phase 2.10 assets and prepare a reviewer-gated condition dataset."""

import argparse
import csv
import hashlib
import json
import random
from collections import Counter, defaultdict
from datetime import datetime
from itertools import islice
from pathlib import Path
from zipfile import ZipFile

from PIL import Image, ImageDraw, ImageOps

from build_phase210 import AI, RAW, capture_group, duplicate_groups, read, union_find, write
from validate_annotations import SPECIAL, TYPES

SCHEMA = read(AI / "docs/condition_annotation_schema.json")
CONDITIONS = SCHEMA["conditions"]
SPLITS = {"train": .70, "val": .15, "test": .15}
KNOWN = {"present", "absent"}
METADATA = ["image_id", "image_path", "source_dataset", "source_ref", "prior_category",
            "domain_type", "capture_group", "license_status", "previous_disposition"]
FIELDS = ["pilot_id", *METADATA, "material_category", "material_type", "related_group",
          "review_status", "annotator_type", "annotator_id", "reviewed_at", "review_notes", *CONDITIONS]
PHASE210 = AI / "datasets/materials-phase210"
AUDIT = AI / "experiments/phase210-audit-v2"


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def json_lines(path):
    with path.open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def read_image(row):
    relative = Path(row["image_path"])
    path = (AI / relative).resolve()
    if relative.anchor or not path.is_relative_to(AI / "datasets") or sha256(path) != row["image_id"]:
        raise ValueError(f"Unsafe path or mismatched image hash: {relative}")
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB")


def write_csv(path, rows):
    with path.open("x", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def review_sheet(candidates, out, label):
    sheet = Image.new("RGB", (4 * 244, ((len(candidates) + 3) // 4) * 209), "white")
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(candidates):
        x, y = (index % 4) * 244, (index // 4) * 209
        image = read_image(row)
        image.thumbnail((232, 178))
        sheet.paste(image, (x + (244 - image.width) // 2, y + (178 - image.height) // 2))
        draw.text((x + 7, y + 180), f"{row['pilot_id']} {row['previous_disposition']}", fill="black")
    sheet.save(out / f"{label}.jpg", quality=90)


def select_pilot(candidates, seed, per_stratum, excluded_ids, include_mixed=False):
    rng = random.Random(seed)
    pilot = []
    categories = [*TYPES, "mixed"] if include_mixed else TYPES
    for category in categories:
        for disposition in ("accepted", "queued", "excluded"):
            pool = [row for row in candidates if row["prior_category"] == category and
                    row["previous_disposition"] == disposition and row["image_id"] not in excluded_ids]
            rng.shuffle(pool)
            pools = defaultdict(list)
            for row in pool:
                pools[row["source_dataset"]].append(row)
            depth = max(map(len, pools.values()), default=0)
            balanced = (rows[i] for i in range(depth) for rows in pools.values() if i < len(rows))
            for row in islice(balanced, per_stratum):
                pilot.append({"pilot_id": f"P{len(pilot) + 1:03}", **{key: row[key] for key in METADATA},
                              "material_category": "unknown", "material_type": "unknown",
                              "review_status": "pending", **dict.fromkeys(CONDITIONS, "not_reviewed")})
    return pilot


def save_pilot(out, pilot):
    write_csv(out / "review_template.csv", pilot)
    for label in [*TYPES, "mixed"]:
        subset = [row for row in pilot if row["prior_category"] == label]
        if subset:
            review_sheet(subset, out, label)


def inventory(out, seed, per_stratum):
    inventory_doc = read(AUDIT / "source_inventory.json")
    source_rows = inventory_doc["sources"]
    licenses = {src["source_dataset"]: src["license"] for src in source_rows}
    source_counts = {}
    for source in source_rows:
        with ZipFile(RAW / source["archive"]) as archive:
            count = sum(Path(item.filename).suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
                        for item in archive.infolist() if not item.is_dir())
        if count != source["images"]:
            raise ValueError(f"Archive inventory changed: {source['archive']}")
        source_counts[source["source_dataset"]] = {"entries": count, "license": source["license"]}
    accepted = {row["sha256"]: row for row in read(PHASE210 / "manifest.json").values() if row["status"] == "kept"}
    queue = {row["sha256"]: row for row in json_lines(PHASE210 / "review_queue.jsonl")}
    scanned = json_lines(AUDIT / "candidates.jsonl")
    valid = [row for row in scanned if not row.get("invalid")]
    groups, links = duplicate_groups(valid)
    candidates = []
    for row, duplicate in zip(valid, groups, strict=True):
        image_id = row["sha256"]
        kept, queued = accepted.get(image_id), queue.get(image_id)
        ref = kept["source_path"] if kept else row["source_path"]
        source = kept["source_dataset"] if kept else row["source_dataset"]
        candidates.append({
            "image_id": image_id,
            "image_path": f"datasets/materials-phase210/{kept['output']}" if kept else f"datasets/raw/{ref}",
            "source_ref": f"datasets/raw/{ref}", "source_dataset": source,
            "prior_category": kept["target_class"] if kept else row["hint"],
            "domain_type": kept["domain_type"] if kept else "unknown",
            "capture_group": (kept or queued or {}).get("capture_group") or capture_group(row) or "",
            "license_status": licenses[source],
            "previous_disposition": "accepted" if kept else "queued" if queued else "excluded",
            "duplicate_group": duplicate,
            "prior_duplicate_group": (kept or queued or {}).get("duplicate_group"),
            "prior_split_group": kept["split_group"] if kept else None,
            "aliases": row["source_aliases"],
        })
    ids = {row["image_id"] for row in candidates}
    if len(ids) != len(candidates) or accepted.keys() & queue.keys() or not (accepted.keys() | queue.keys()) <= ids:
        raise ValueError("Candidate index and Phase 2.10 manifests disagree.")
    pilot = select_pilot(candidates, seed, per_stratum, set())
    legacy = Counter()
    for path in sorted((AI / "annotations").glob("*.csv")):
        with path.open(encoding="utf-8-sig", newline="") as file:
            rows = csv.DictReader(file)
            if "visual_conditions" in (rows.fieldnames or []):
                for row in rows:
                    key = f"{path.name}/{row['review_status']}/{row['visual_conditions']}"
                    legacy[key] += 1
    out.mkdir(parents=True)
    with (out / "candidates.jsonl").open("x", encoding="utf-8") as stream:
        for row in candidates:
            stream.write(json.dumps(row) + "\n")
    save_pilot(out, pilot)
    write(out / "inventory.json", {
        "archives": source_counts, "canonical_rows": len(scanned), "valid_candidates": len(candidates),
        "invalid_candidates": len(scanned) - len(candidates), "by_disposition": Counter(r["previous_disposition"] for r in candidates),
        "by_material_hint": Counter(r["prior_category"] for r in candidates),
        "by_source": Counter(r["source_dataset"] for r in candidates),
        "known_capture_groups": Counter(r["capture_group"] or "(unrecorded)" for r in candidates),
        "near_duplicate_links": links, "legacy_review_states": legacy, "pilot_count": len(pilot),
        "pilot_by_stratum": Counter(f"{r['prior_category']}/{r['previous_disposition']}" for r in pilot), "seed": seed,
        "input_hashes": {p.name: sha256(p) for p in (
            AUDIT / "candidates.jsonl", PHASE210 / "manifest.json", PHASE210 / "review_queue.jsonl"
        )},
    })
    print(f"{len(candidates)} indexed candidates, {len(pilot)} pilot images")


def next_pilot(index, previous, out, seed, per_stratum, include_mixed):
    seen = set()
    for sheet in previous:
        with sheet.open(encoding="utf-8-sig", newline="") as file:
            seen.update(row["image_id"] for row in csv.DictReader(file))
    pilot = select_pilot(json_lines(index), seed, per_stratum, seen, include_mixed)
    if not pilot:
        raise ValueError("No new images matched the pilot strata.")
    out.mkdir(parents=True)
    save_pilot(out, pilot)
    print(f"{len(pilot)} pilot images after excluding {len(seen)} previous image IDs")


def read_reviews(paths, candidates):
    reviews = defaultdict(list)
    seen = set()
    for path in paths:
        with path.open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file)
            if reader.fieldnames != FIELDS:
                raise ValueError(f"Unexpected annotation header: {path}")
            for row in reader:
                if None in row or None in row.values():
                    raise ValueError(f"{path}:{reader.line_num}: invalid CSV")
                row = {key: value.strip() for key, value in row.items()}
                candidate = candidates.get(row["image_id"])
                if candidate is None or any(row[key] != candidate[key] for key in METADATA):
                    raise ValueError(f"{path}:{reader.line_num}: image/provenance mismatch")
                states = {row[label] for label in CONDITIONS}
                if states - set(SCHEMA["states"]) or row["review_status"] not in SCHEMA["review_status"]:
                    raise ValueError(f"{path}:{reader.line_num}: invalid condition or review state")
                if row["material_category"] not in TYPES.keys() | SPECIAL or (
                    row["material_type"] not in {*TYPES.get(row["material_category"], []), *SPECIAL}
                ):
                    raise ValueError(f"{path}:{reader.line_num}: invalid material or subtype")
                if row["review_status"] == "pending":
                    if states != {"not_reviewed"}:
                        raise ValueError(f"{path}:{reader.line_num}: pending labels must remain not_reviewed")
                    continue
                if (row["annotator_type"] not in SCHEMA["review_roles"] or not row["annotator_id"] or
                        datetime.fromisoformat(row["reviewed_at"]).utcoffset() is None or not row["review_notes"]):
                    raise ValueError(f"{path}:{reader.line_num}: review requires role, ID, timestamp and notes")
                key = (row["image_id"], row["annotator_id"])
                if key in seen:
                    raise ValueError(f"Reviewer duplicated on image: {key}")
                seen.add(key)
                reviews[row["image_id"]].append(row)
    return reviews


def resolve_reviews(reviews):
    humans = [row for row in reviews if row["annotator_type"] == "human"]
    adjudicators = [row for row in reviews if row["annotator_type"] == "adjudicator"]
    if len(adjudicators) > 1 or (adjudicators and len(humans) < 2):
        raise ValueError("Adjudication requires two independent human reviews and one different adjudicator.")
    if len(humans) < 2 or any(row["review_status"] == "excluded" for row in humans):
        return None
    decisions = [row for row in humans if row["review_status"] in {"reviewed", "needs_review"}]
    labels = ["material_category", "material_type", *CONDITIONS]
    resolution = {}
    for label in labels:
        values = {row[label] for row in decisions}
        if len(values) == 1:
            resolution[label] = values.pop()
        elif adjudicators and adjudicators[0]["review_status"] == "reviewed":
            resolution[label] = adjudicators[0][label]
        else:
            resolution[label] = "uncertain"
    if adjudicators and adjudicators[0]["review_status"] == "excluded":
        return None
    return resolution if resolution["material_category"] in TYPES else None


def group_candidates(rows, reviews, related_hints=None):
    root, join = union_find(len(rows))
    groups = {}
    for index, row in enumerate(rows):
        keys = [("near", row["duplicate_group"]), ("old_near", row["prior_duplicate_group"]),
                ("capture", row["capture_group"]), ("old_split", row["prior_split_group"])]
        keys.extend(("lot", review["related_group"]) for review in reviews.get(row["image_id"], [])
                    if review["annotator_type"] != "agent")
        if related_hints and row["image_id"] in related_hints:
            keys.append(("agent_related", related_hints[row["image_id"]]))
        for key in keys:
            if key[1]:
                join(index, groups.setdefault(key, index))
    return {row["image_id"]: rows[root(index)]["image_id"] for index, row in enumerate(rows)}


def label_counts(rows):
    counts = {label: Counter(row[label] for row in rows) for label in CONDITIONS}
    return {label: {state: counts[label][state] for state in SCHEMA["states"]} for label in CONDITIONS}


def supports(rows, label):
    values = {state: [row for row in rows if row[label] == state] for state in sorted(KNOWN)}
    return {
        "images": {state: len(group) for state, group in values.items()},
        "groups": {state: len({r["split_group"] for r in group}) for state, group in values.items()},
        "sources": {state: sorted({r["source_dataset"] for r in group}) for state, group in values.items()},
    }


def partition(rows, seed, minimum_groups=None):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row["split_group"]].append(row)
    diversity = {label: supports(rows, label) for label in CONDITIONS}
    minimum_groups = minimum_groups or dict.fromkeys(SPLITS, 1)
    labels = [label for label in CONDITIONS if all(
        diversity[label]["groups"][state] >= sum(minimum_groups.values()) and
        len(diversity[label]["sources"][state]) >= 2
        for state in KNOWN
    )]
    best = (-1, float("-inf"))
    result = {split: [] for split in SPLITS}
    if not labels:
        return result, [], diversity
    for offset in range(96):
        keys = sorted(grouped)
        random.Random(seed + offset).shuffle(keys)
        split_rows = {split: [] for split in SPLITS}
        for key in keys:
            split = min(SPLITS, key=lambda name: len(split_rows[name]) / SPLITS[name])
            split_rows[split].extend(grouped[key])
        eligible = [label for label in labels if all(
            len({row["split_group"] for row in subset if row[label] == state}) >= minimum_groups[split]
            for split, subset in split_rows.items() for state in KNOWN
        )]
        error = sum(abs(len(subset) - len(rows) * SPLITS[split]) for split, subset in split_rows.items())
        score = (len(eligible), -error)
        if score > best:
            best, result, selected = score, split_rows, eligible
    return result, selected, diversity


def prepare(index, sheets, out, seed, related_hints=None):
    rows = json_lines(index)
    candidates = {row["image_id"]: row for row in rows}
    reviews = read_reviews(sheets, candidates)
    groups = group_candidates(rows, reviews, related_hints)
    resolved = []
    for image_id, entries in reviews.items():
        final = resolve_reviews(entries)
        if final:
            row = candidates[image_id]
            read_image(row).close()
            states = {final[label] for label in CONDITIONS}
            clean = False if "present" in states else True if states == {"absent"} else None
            resolved.append({**row, **final, "split_group": groups[image_id], "visually_clean": clean})
    splits, supported, diversity = partition(resolved, seed)
    trainable = [{**row, "split": split} for split, split_rows in splits.items() for row in split_rows] if supported else []
    group_splits = defaultdict(set)
    for row in trainable:
        group_splits[row["split_group"]].add(row["split"])
    if any(len(split_names) > 1 for split_names in group_splits.values()):
        raise ValueError("Capture/duplicate group crossed partitions.")
    all_reviews = [row for entries in reviews.values() for row in entries]
    role_views = {role: [row for row in all_reviews if row["annotator_type"] == role] for role in SCHEMA["review_roles"]}
    summary = {
        "candidate_images": len(rows), "usable_for_visual_review": len(rows),
        "images_without_human_or_agent_review": len(rows) - len(reviews), "resolved_images": len(resolved),
        "commercial_deployment_cleared": False,
        "material_hints": Counter(row["prior_category"] for row in rows),
        "source_distribution": Counter(row["source_dataset"] for row in rows),
        "licenses": sorted({row["license_status"] for row in rows}),
        "capture_groups": Counter(row["capture_group"] or "(unrecorded)" for row in rows),
        "unique_images_reviewed_by_role": {role: len({row["image_id"] for row in items}) for role, items in role_views.items()},
        "per_state_by_reviewer_role": {role: label_counts(items) for role, items in role_views.items()},
        "per_state_resolved": label_counts(resolved), "label_diversity": diversity,
        "unresolved_or_unreviewed_per_label": {
            label: len(rows) - sum(row[label] in KNOWN for row in resolved) for label in CONDITIONS
        },
        "known_split_groups": len(set(groups.values())),
        "split_sizes": {split: sum(row["split"] == split for row in trainable) for split in SPLITS},
        "benchmarkable_labels": supported,
        "training_ready": bool(supported),
        "gate": "Two independent human reviews, both states in each split, >=2 sources per state, grouped splits. Confirm visual and lot diversity manually.",
    }
    out.mkdir(parents=True)
    write(out / "readiness.json", summary)
    write(out / "manifest.json", {
        "schema_version": SCHEMA["version"], "dataset_version": out.name, "seed": seed,
        "index_sha256": sha256(index), "review_sheet_sha256": {path.name: sha256(path) for path in sheets},
        "supported_labels": supported, "training_ready": bool(supported), "images": trainable,
    })
    print(f"{len(rows)} candidates, {len(resolved)} resolved, benchmarkable labels: {supported}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    scan = commands.add_parser("inventory")
    scan.add_argument("--output", type=Path, required=True)
    scan.add_argument("--per-stratum", type=int, default=8)
    batch = commands.add_parser("pilot")
    batch.add_argument("--output", type=Path, required=True)
    batch.add_argument("--index", type=Path, required=True)
    batch.add_argument("--previous", type=Path, nargs="+", required=True)
    batch.add_argument("--include-mixed", action="store_true", help="Include mixed-source images for subject screening")
    batch.add_argument("--per-stratum", type=int, default=8)
    build = commands.add_parser("prepare")
    build.add_argument("--output", type=Path, required=True)
    build.add_argument("--index", type=Path, required=True)
    build.add_argument("--reviews", type=Path, nargs="+", required=True)
    for command in (scan, batch, build):
        command.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    try:
        if args.command != "prepare" and args.per_stratum < 1:
            raise ValueError("--per-stratum must be positive")
        if args.command == "inventory":
            inventory(args.output, args.seed, args.per_stratum)
        elif args.command == "pilot":
            next_pilot(args.index, args.previous, args.output, args.seed, args.per_stratum, args.include_mixed)
        else:
            prepare(args.index, args.reviews, args.output, args.seed)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
