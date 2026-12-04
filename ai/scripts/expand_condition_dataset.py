"""Sample and consolidate local visual-condition reviews for Phase 7.1."""

import argparse
import csv
import random
from collections import Counter, defaultdict
from pathlib import Path

from prepare_condition_dataset import (
    AI, AUDIT, CONDITIONS, KNOWN, METADATA, SCHEMA, SPLITS, TYPES, group_candidates,
    json_lines, label_counts, partition, prepare, read, read_reviews, review_sheet,
    sha256, write, write_csv,
)

PILOT = AI / "annotations/phase7-v1"
INDEX = PILOT / "candidates.jsonl"
SEED = 42
PAGE = 16


def csv_rows(paths):
    for path in paths:
        with path.open(encoding="utf-8-sig", newline="") as file:
            yield from csv.DictReader(file)


def template(row, ref):
    return {
        "pilot_id": ref, **{key: row[key] for key in METADATA},
        "material_category": "unknown", "material_type": "unknown",
        "review_status": "pending", **dict.fromkeys(CONDITIONS, "not_reviewed"),
    }


def batch(out, previous, pages, seed, categories):
    rows = json_lines(INDEX)
    seen = {row["image_id"] for row in csv_rows([PILOT / "review_template.csv", *previous])}
    near_seen = {row["duplicate_group"] for row in rows if row["image_id"] in seen}
    rng = random.Random(seed)
    rng.shuffle(rows)
    out.mkdir(parents=True)
    selected = []
    for category in categories:
        pools = defaultdict(list)
        for row in rows:
            if row["prior_category"] != category or row["duplicate_group"] in near_seen:
                continue
            key = (row["source_dataset"], row["previous_disposition"], row["domain_type"])
            pools[key].append(row)
        chosen = []
        capture_counts = Counter()
        while pools and len(chosen) < pages * PAGE:
            for key in list(pools):
                options = [r for r in pools[key] if r["duplicate_group"] not in near_seen]
                if not options:
                    del pools[key]
                    continue
                row = min(options, key=lambda r: capture_counts[r["capture_group"]] if r["capture_group"] else 0)
                pools[key].remove(row)
                near_seen.add(row["duplicate_group"])
                if row["capture_group"]:
                    capture_counts[row["capture_group"]] += 1
                chosen.append(template(row, f"{category[0].upper()}{len(chosen) + 1:02}"))
                if len(chosen) == pages * PAGE:
                    break
        for start in range(0, len(chosen), PAGE):
            review_sheet(chosen[start:start + PAGE], out, f"{category}-{start // PAGE + 1:02}")
        selected.extend(chosen)
    write_csv(out / "review_template.csv", selected)


def by_field(rows, field):
    return Counter(row[field] or "(unrecorded)" for row in rows)


def weak_gate(rows):
    group_mins = {"train": 5, "val": 2, "test": 2}
    splits, supported, diversity = partition(rows, SEED, group_mins)
    support = {
        label: {
            split: {
                state: len({row["split_group"] for row in items if row[label] == state})
                for state in sorted(KNOWN)
            }
            for split, items in splits.items()
        }
        for label in CONDITIONS
    }
    return splits, supported, {"overall": diversity, "split_groups_per_state": support, "minima": group_mins}


def build(out, queue_out, agent_paths, sheets, human_paths):
    if out.exists() or queue_out.exists():
        raise FileExistsError("Use fresh dataset and review queue paths.")
    indexed = json_lines(INDEX)
    candidates = {row["image_id"]: row for row in indexed}
    pilot_rows = {row["image_id"]: row for row in csv_rows([PILOT / "review_template.csv"])}
    sheet_rows = list(csv_rows(sheets))
    seen = {row["image_id"]: row for row in sheet_rows}
    if len(seen) != len(sheet_rows):
        raise ValueError("An image appears in multiple expansion sheets.")
    if pilot_rows.keys() & seen.keys() or not (pilot_rows.keys() | seen.keys()) <= candidates.keys():
        raise ValueError("Expansion sheets must contain canonical IDs outside the Phase 7 pilot.")
    reviews = read_reviews([PILOT / "agent_observations.csv", *agent_paths, *human_paths], candidates)
    if any(row["annotator_type"] != "agent" for row in csv_rows(agent_paths)):
        raise ValueError("Expansion annotations require the agent role.")
    if any(row["annotator_type"] not in {"human", "adjudicator"} and row["review_status"] != "pending"
           for row in csv_rows(human_paths)):
        raise ValueError("Human sheets require human or adjudicator roles.")
    agent = {}
    for image_id, entries in reviews.items():
        proposals = [row for row in entries if row["annotator_type"] == "agent"]
        if len(proposals) > 1:
            raise ValueError(f"Multiple agent proposals for {image_id}")
        if proposals:
            agent[image_id] = proposals[0]
    if not agent.keys() <= pilot_rows.keys() | seen.keys():
        raise ValueError("Agent observations must reference a screened batch.")
    if not seen.keys() <= agent.keys():
        raise ValueError("Save an agent decision for every screened expansion image before building.")
    related_hints = {image_id: row["related_group"] for image_id, row in agent.items() if row["related_group"]}
    groups = group_candidates(indexed, reviews, related_hints)
    records = [
        {**candidates[image_id], **row, "split_group": groups[image_id]}
        for image_id, row in agent.items()
    ]
    accepted = [row for row in records if row["review_status"] != "excluded" and
                row["material_category"] in TYPES and any(row[label] in KNOWN for label in CONDITIONS)]
    rejected = [row for row in records if row["review_status"] == "excluded"]
    uncertain = [row for row in records if row["review_status"] == "needs_review" or
                 "uncertain" in {row[label] for label in CONDITIONS}]
    splits, supported, weak_audit = weak_gate(accepted)
    frequency = label_counts(accepted)
    priorities = {}
    for row in records:
        if row["review_status"] == "excluded":
            continue
        score = sum(
            12 / max(frequency[label]["present"], 1) if row[label] == "present" else
            2 / max(frequency[label]["absent"], 1) if row[label] == "absent" else
            .4 if row[label] == "uncertain" else 0
            for label in CONDITIONS
        )
        score += 1.5 if row["domain_type"] == "production_waste" else 0
        priorities[row["image_id"]] = score
    ordered = sorted(priorities, key=lambda image_id: (-priorities[image_id], image_id))
    queue_pools = {}
    for image_id in ordered:
        row = candidates[image_id]
        queue_pools.setdefault((row["source_dataset"], agent[image_id]["material_category"]), []).append(image_id)
    pool_depth = max(map(len, queue_pools.values()), default=0)
    ranked = [pool[i] for i in range(pool_depth) for pool in queue_pools.values() if i < len(pool)]
    queue_out.mkdir(parents=True)
    queue = [template(candidates[image_id], f"H{index:03}") for index, image_id in enumerate(ranked, 1)]
    write_csv(queue_out / "review_template.csv", queue)
    for start in range(0, len(queue), PAGE):
        review_sheet(queue[start:start + PAGE], queue_out, f"queue-{start // PAGE + 1:02}")
    prepare(INDEX, human_paths, out, SEED, related_hints)
    readiness = read(out / "readiness.json")
    audit = read(AUDIT / "source_inventory.json")
    screened = [candidates[image_id] for image_id in pilot_rows.keys() | seen.keys()]
    capture = by_field(indexed, "capture_group")
    images = [{**row, "split": split} for split in SPLITS for row in splits[split]] if supported else []
    if len({row["split_group"] for row in images}) != len({(row["split_group"], row["split"]) for row in images}):
        raise ValueError("Related images crossed partitions.")
    write(out / "experimental.json", {
        "label_origin": "agent-proposed weak supervision", "production_training_allowed": False,
        "experimental_training_ready": bool(supported), "supported_labels": supported,
        "seed": SEED, "split_ratios": SPLITS, "images": images,
        "candidate_records": records, "audit": weak_audit,
        "eligible_candidate_ids": sorted(row["image_id"] for row in accepted),
        "rejected_image_ids": sorted(row["image_id"] for row in rejected),
        "uncertain_image_ids": sorted(row["image_id"] for row in uncertain),
        "license_restricted_scope": "All indexed candidates lack commercial clearance.",
        "index_sha256": sha256(INDEX), "agent_input_sha256": {
            path.as_posix(): sha256(path) for path in [PILOT / "agent_observations.csv", *agent_paths]
        },
    })
    if supported:
        write(out / "weak_benchmark_config.json", {
            "purpose": "Local weakly supervised agreement benchmark",
            "dataset": "experimental.json", "labels": supported, "label_origin": "agent-proposed",
            "independent_accuracy_available": False, "production_use": False,
            "architecture": "MobileNetV3-Small", "seed": SEED, "size": 224,
            "batch": 16, "epochs": 10, "patience": 3, "learning_rate": .0003,
            "loss": "masked BCEWithLogitsLoss", "threshold_source": "validation only",
        })
    stats = {
        "indexed": len(indexed), "screened_phase7": len(pilot_rows), "screened_new": len(seen),
        "screened_total": len(screened), "unscreened": len(indexed) - len(screened),
        "agent_annotated": len(agent), "without_agent_annotation": len(indexed) - len(agent),
        "without_any_annotation": len(indexed) - len(reviews),
        "accepted": len(accepted), "rejected": len(rejected), "uncertain": len(uncertain),
        "deferred_without_known_state": len(agent) - len(accepted) - len(rejected),
        "screened_by_source": by_field(screened, "source_dataset"),
        "screened_by_disposition": by_field(screened, "previous_disposition"),
        "screened_by_hint": by_field(screened, "prior_category"),
        "accepted_by_source": by_field(accepted, "source_dataset"),
        "accepted_by_material": by_field(accepted, "material_category"),
        "accepted_by_domain": by_field(accepted, "domain_type"),
        "rejected_by_source": by_field(rejected, "source_dataset"),
        "per_state_agent": label_counts(records), "per_state_accepted": frequency,
        "not_reviewed_per_condition_in_full_index": {
            label: len(indexed) - len(records) + sum(row[label] == "not_reviewed" for row in records)
            for label in CONDITIONS
        },
        "per_state_human_resolved": readiness["per_state_resolved"],
        "human_resolved": readiness["resolved_images"],
        "human_reviewed": readiness["unique_images_reviewed_by_role"]["human"],
        "queue_count": len(queue), "licenses": by_field(indexed, "license_status"),
        "commercial_uncleared": len(indexed),
        "usable_groups": len({row["split_group"] for row in accepted}),
        "combined_groups": len(set(groups.values())),
        "near_groups_with_multiple_images": sum(n > 1 for n in by_field(indexed, "duplicate_group").values()),
        "capture_groups": len(capture) - ("(unrecorded)" in capture),
        "capture_unrecorded": capture["(unrecorded)"], "near_links": read(PILOT / "inventory.json")["near_duplicate_links"],
        "visual_related_hints": Counter(related_hints.values()),
        "archive_duplicate_entries": audit["exact_duplicate_entries"], "archive_exact_overlap_groups": audit["cross_source_exact_groups"],
        "experimental_supported": supported, "production_structural_labels": readiness["benchmarkable_labels"],
    }
    write(out / "expansion_summary.json", stats)
    print(f"Screened {len(screened)} candidates, {len(accepted)} eligible for agent triage, {len(queue)} queued for review.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    sample = commands.add_parser("batch")
    sample.add_argument("--output", type=Path, required=True)
    sample.add_argument("--previous", type=Path, nargs="*", default=[])
    sample.add_argument("--pages", type=int, required=True)
    sample.add_argument("--seed", type=int, default=SEED)
    sample.add_argument("--categories", nargs="+", choices=[*TYPES, "mixed"], default=[*TYPES, "mixed"])
    consolidate = commands.add_parser("build")
    consolidate.add_argument("--output", type=Path, required=True)
    consolidate.add_argument("--queue-output", type=Path, required=True)
    consolidate.add_argument("--agent", type=Path, nargs="+", required=True)
    consolidate.add_argument("--sheets", type=Path, nargs="+", required=True)
    consolidate.add_argument("--human", type=Path, nargs="*", default=[])
    args = parser.parse_args()
    if args.command == "batch":
        if args.pages < 1:
            parser.error("--pages must be positive")
        batch(args.output, args.previous, args.pages, args.seed, args.categories)
    else:
        build(args.output, args.queue_output, args.agent, args.sheets, args.human)


if __name__ == "__main__":
    main()
