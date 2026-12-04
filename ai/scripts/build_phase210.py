import argparse
import hashlib
import json
import random
import shutil
from collections import Counter, defaultdict
from pathlib import Path

from audit_phase210 import AI, RAW, SOURCES
from prepare_dataset import CLASSES, RATIOS


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, document):
    path.write_text(json.dumps(document, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def union_find(size):
    parents = list(range(size))

    def root(index):
        while index != parents[index]:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    def join(a, b):
        a, b = root(a), root(b)
        if a != b:
            parents[max(a, b)] = min(a, b)
    return root, join


def duplicate_groups(rows, threshold=8):
    # Nine disjoint bands guarantee a shared band for distances of eight bits or fewer.
    bands = [{} for _ in range(9)]
    shifts = [14 * i for i in range(8)] + [112]
    masks = [(1 << 14) - 1] * 8 + [(1 << 16) - 1]
    root, join = union_find(len(rows))
    references = []
    matches = 0
    for index, row in enumerate(rows):
        views = [int(item, 16) for item in row["fingerprints"]]
        candidates = set()
        for n, (shift, mask) in enumerate(zip(shifts, masks)):
            for view in views:
                candidates.update(bands[n].get((view >> shift) & mask, ()))
            bands[n].setdefault((views[0] >> shift) & mask, []).append(index)
        for other in candidates:
            if root(index) == root(other):
                continue
            if min((view ^ references[other]).bit_count() for view in views) <= threshold:
                join(index, other)
                matches += 1
        references.append(views[0])
    return [rows[root(i)]["sha256"] for i in range(len(rows))], matches


def capture_group(row):
    folder = row["source_path"].split("/")[1]
    if folder == "realwaste":
        return "realwaste:single-collection-site"
    if row["capture_day"] and row["camera"]:
        return f"{folder}:camera-day:{row['camera']}:{row['capture_day']}"
    return None


def assign_splits(groups, seed):
    all_counts = Counter(row["target_class"] for rows in groups.values() for row in rows)
    counts = {split: Counter() for split in RATIOS}
    ordered = sorted(groups.items())
    random.Random(seed).shuffle(ordered)
    ordered.sort(key=lambda item: -len(item[1]))
    for group, rows in ordered:
        size = Counter(row["target_class"] for row in rows)

        def cost(split):
            delta = 0
            for category, amount in size.items():
                target = all_counts[category] * RATIOS[split] / 100
                before = counts[split][category] - target
                delta += ((before + amount) ** 2 - before**2) / max(target, 1)
            return delta

        split = min(RATIOS, key=cost)
        counts[split].update(size)
        for row in rows:
            row["split_group"] = group
            row["split"] = split
    return counts


def main():
    parser = argparse.ArgumentParser(description="Create the Phase 2.10 local research dataset from audited and reviewed sources.")
    parser.add_argument("--audit", required=True, type=Path)
    parser.add_argument("--review", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose an unused output directory.")
    source_inventory = read(args.audit / "source_inventory.json")
    with (args.audit / "candidates.jsonl").open(encoding="utf-8") as file:
        candidates = [json.loads(line) for line in file]
    if len(candidates) != source_inventory["canonical_candidates"]:
        parser.error("The candidate audit is incomplete.")

    prior = read(AI / "datasets" / "materials-phase29" / "manifest.json")
    prior = {path: item for path, item in prior.items() if item["status"] == "kept"}
    review = read(args.review)
    good = sorted((row for row in candidates if "invalid" not in row), key=lambda row: row["sha256"])
    groups, links = duplicate_groups(good)
    print(f"Grouped {len(good):,} decodable candidates: {links:,} visual links", flush=True)
    by_image = {name: row for row in candidates for name in [row["source_path"], *row["source_aliases"]]}
    if not set(review) <= set(by_image):
        raise ValueError(f"Review contains paths outside the candidate pool: {list(set(review) - set(by_image))[:5]}")
    index_groups = {row["sha256"]: group for row, group in zip(good, groups, strict=True)}
    decisions = defaultdict(list)
    for path, item in prior.items():
        row = by_image[path]
        decisions[row["sha256"]].append((path, item["label"], "prior_agent_review", None))
    for path, item in review.items():
        if item["status"] != "accepted":
            continue
        if item["category"] not in CLASSES or item["domain"] not in {"generic_material", "finished_product", "production_waste", "unknown"}:
            raise ValueError(f"Invalid review label: {path}")
        row = by_image[path]
        decisions[row["sha256"]].append((path, item["category"], "agent_visual_review", item["domain"]))
    blocked = {
        by_image[path]["sha256"]: item["reason"]
        for path, item in review.items() if item["status"] == "exclude_from_snapshot"
    }

    licenses = {value[1]: value[2] for value in SOURCES.values()}
    groups_selected = defaultdict(list)
    excluded = []
    for row in candidates:
        if row["sha256"] in blocked:
            excluded.append({"content_hash": row["sha256"], "reason": blocked[row["sha256"]]})
            continue
        options = decisions.get(row["sha256"], ())
        if not options:
            continue
        if "invalid" in row or len({label for _, label, _, _ in options}) != 1:
            excluded.append({"content_hash": row["sha256"], "reason": "invalid or conflicting exact labels"})
            continue
        path, label, status, domain = options[0]
        folder = path.split("/")[1]
        dataset = next(value[1] for value in SOURCES.values() if value[0] == folder)
        capture = capture_group({**row, "source_path": path})
        if domain is None:
            domain = "production_waste" if folder == "fwnet-wood" and capture else "generic_material"
        group = index_groups[row["sha256"]]
        groups_selected[group].append({
            "source_dataset": dataset, "original_label": Path(path).parent.name, "target_class": label,
            "source_path": path, "content_hash": row["sha256"], "duplicate_group": group,
            "capture_group": capture, "domain_type": domain, "review_status": status,
            "license_status": licenses[dataset], "commercial_eligible": False,
        })

    accepted = []
    for group, members in sorted(groups_selected.items()):
        if len({row["target_class"] for row in members}) > 1:
            excluded.append({"duplicate_group": group, "reason": "conflicting visual group labels"})
            continue
        accepted.extend(members)
    # Keep related views, including visually linked copies and recorded capture groups, together.
    root, join = union_find(len(accepted))
    anchors = {}
    for index, row in enumerate(accepted):
        for key in (row["duplicate_group"], row["capture_group"]):
            if key:
                join(index, anchors.setdefault(key, index))
    by_source = {row["source_path"]: index for index, row in enumerate(accepted)}
    for path, item in read(RAW / "phase29-curation.json").items():
        representative = item.get("representative")
        if path in by_source and representative in by_source:
            join(by_source[path], by_source[representative])
    split_groups = defaultdict(list)
    for index, row in enumerate(accepted):
        split_groups[accepted[root(index)]["content_hash"]].append(row)
    split_counts = assign_splits(split_groups, args.seed)

    args.output.mkdir(parents=True, exist_ok=False)
    for split in RATIOS:
        for category in CLASSES:
            (args.output / split / category).mkdir(parents=True)
    manifest = {}
    for row in accepted:
        source = RAW / row["source_path"]
        relative = Path(row["split"], row["target_class"], row["content_hash"] + source.suffix.lower())
        data = source.read_bytes()
        if hashlib.sha256(data).hexdigest() != row["content_hash"]:
            raise ValueError(f"Source changed since audit: {source}")
        (args.output / relative).write_bytes(data)
        manifest[row["source_path"]] = {**row, "output": relative.as_posix(), "status": "kept",
                                         "label": row["target_class"], "sha256": row["content_hash"]}
    accepted_hashes = {row["content_hash"] for row in accepted}
    accepted_groups = {row["duplicate_group"] for row in accepted}
    invalid = [row for row in candidates if "invalid" in row]
    priority = {"wood": 2, "textile": 2, "plastic": 2, "organic": 3, "mixed": 4}
    queue_size = 0
    queue = []
    for row in good:
        if row["sha256"] in accepted_hashes:
            continue
        notes = [{"path": path, **review[path]} for path in [row["source_path"], *row["source_aliases"]] if path in review]
        if notes and all(item["status"] == "excluded" for item in notes):
            continue
        group = index_groups[row["sha256"]]
        rank = 0 if notes else 1 if group in accepted_groups else priority[row["hint"]]
        queue.append({
            "source_path": row["source_path"], "source_dataset": row["source_dataset"],
            "original_label": row["original_label"], "suggested_category": row["hint"],
            "priority": rank, "sha256": row["sha256"],
            "duplicate_group": group, "capture_group": capture_group(row),
            "review_notes": notes,
        })
    with (args.output / "review_queue.jsonl").open("w", encoding="utf-8") as file:
        for item in sorted(queue, key=lambda row: (row["priority"], row["source_path"])):
            file.write(json.dumps(item) + "\n")
            queue_size += 1
    distribution = {
        "seed": args.seed, "target_split_percentages": RATIOS, "counts_by_split": split_counts,
        "by_class": dict(Counter(row["target_class"] for row in accepted)),
        "by_domain": dict(Counter(row["domain_type"] for row in accepted)),
        "by_source": dict(Counter(row["source_dataset"] for row in accepted)),
        "by_review_status": dict(Counter(row["review_status"] for row in accepted)),
    }
    audit = {
        "exact_duplicate_entries": source_inventory["exact_duplicate_entries"],
        "canonical_valid": len(good), "invalid_candidates": invalid, "near_distance": 8,
        "near_union_links": links, "near_groups": sum(count > 1 for count in Counter(groups).values()),
        "accepted_distinct_hashes": len(accepted), "split_groups": len(split_groups),
        "review_queue_unique_images": queue_size,
        "excluded_conflicts_or_invalid": excluded,
    }
    write(args.output / "manifest.json", manifest)
    write(args.output / "class_distribution.json", distribution)
    write(args.output / "duplicate_audit.json", audit)
    write(args.output / "source_inventory.json", source_inventory)
    print(json.dumps(distribution, indent=2), flush=True)


if __name__ == "__main__":
    main()
