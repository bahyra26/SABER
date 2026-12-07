"""Build a research-only visual review dataset, not chemical contamination labels."""

import argparse
import datetime as dt
import hashlib
import io
import json
import random
import shutil
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from build_phase210 import duplicate_groups, write
from prepare_dataset import orientation_hashes
from smoke_train_materials import AI, sha256, verified_images
from train_classifier import verify_dataset_report

RAW = AI / "datasets/raw"
BASE = AI / "datasets/materials-five-expanded-v2"
REVIEW = AI / "datasets/safety-screening-review-v1"
OUTPUT = AI / "datasets/safety-screening-v1"
CLASSES = {"battery_review", "medical_review", "unsupported_review", "material_candidate"}
REPO = "davidemoronicnr/Medical-Waste-4.0-Dataset"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def describe(path, label, source, group=None, split=None, **metadata):
    with Image.open(path) as image:
        image.load()
        fingerprints = [f"{value:032x}" for value in orientation_hashes(image)]
    return {"source_file": str(path.resolve()), "target_class": label, "source_dataset": source,
            "capture_group": group, "fixed_split": split, "sha256": sha256(path),
            "fingerprints": fingerprints, "commercial_eligible": False, **metadata}


def medical_candidates():
    tree = read(RAW / "medical-waste-4-tree.json")
    folders = defaultdict(list)
    for entry in tree["tree"]:
        if entry["path"].endswith(".jpeg"):
            timestamp = int(Path(entry["path"]).stem)
            day = dt.datetime.fromtimestamp(timestamp / 1000, dt.timezone.utc).date().isoformat()
            folders[(str(Path(entry["path"]).parent), day)].append(entry)
    selected = []
    for (folder, day), entries in sorted(folders.items()):
        entries.sort(key=lambda row: row["path"])
        limit = 10 if "DATASET B" in folder else 16
        entries = [entries[min(len(entries) - 1, i * len(entries) // min(limit, len(entries)))]
                   for i in range(min(limit, len(entries)))]
        for entry in entries:
            split = "test" if "DATASET B" in folder else "val" if day.startswith("2023-") else "train"
            selected.append((entry, day, split))
    cache = RAW / "medical-waste-4-rgb"
    cache.mkdir(exist_ok=True)

    def download(item):
        entry, day, split = item
        destination = cache / (entry["sha"] + ".jpeg")
        if destination.exists():
            raw = destination.read_bytes()
        else:
            url = f"https://raw.githubusercontent.com/{REPO}/{tree['sha']}/" + urllib.parse.quote(entry["path"])
            for attempt in range(3):
                try:
                    with urllib.request.urlopen(url, timeout=45) as response:
                        raw = response.read()
                    break
                except OSError:
                    if attempt == 2:
                        raise
                    time.sleep(attempt + 1)
        git_digest = hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()
        if git_digest != entry["sha"]:
            raise ValueError(f"Medical source blob changed: {entry['path']}")
        if not destination.exists():
            destination.write_bytes(raw)
        return describe(destination, "medical_review", "zenodo:7709001", f"medical-day:{day}", split,
                        source_path=entry["path"], source_revision=tree["sha"], git_blob_sha1=entry["sha"],
                        source_url="https://zenodo.org/records/7709001",
                        license_status="Zenodo other-open; no explicit image license in pinned GitHub tree")

    result = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for index, row in enumerate(pool.map(download, selected)):
            result.append(row)
            if (index + 1) % 25 == 0:
                print(f"Verified medical RGB downloads: {index + 1}/{len(selected)}", flush=True)
    return result


def prepare():
    if REVIEW.exists():
        raise ValueError("Review already exists; preserve it.")
    candidates = medical_candidates()
    randomizer = random.Random(20261206)
    root = RAW / "extracted/archive-1/garbage_classification"
    for label, folders, limit in [("battery_review", ["battery"], 650),
                                  ("unsupported_review", ["white-glass", "green-glass", "brown-glass", "metal", "shoes"], 120)]:
        for folder in folders:
            images = sorted((root / folder).glob("*.jpg"))
            randomizer.shuffle(images)
            for path in images[:limit]:
                candidates.append(describe(path, label, "mostafaabla/garbage-classification",
                                           source_path=path.relative_to(RAW).as_posix(), original_label=folder,
                                           source_url="https://www.kaggle.com/datasets/mostafaabla/garbage-classification",
                                           license_status="Original image authors retain rights; research only"))
    manifest = read(BASE / "manifest.json")
    groups = defaultdict(list)
    for key, row in manifest.items():
        groups[(row["split"], row["target_class"])].append((key, row))
    for (split, _), rows in sorted(groups.items()):
        randomizer.shuffle(rows)
        limit = 120 if split == "train" else 24 if split == "val" else len(rows)
        for key, row in rows[:limit]:
            candidates.append(describe(BASE / row["output"], "material_candidate", row["source_dataset"],
                                       row["capture_group"], split, source_path=key, material_class=row["target_class"],
                                       license_status=row.get("license_status", "Image rights unverified"),
                                       prior_review_status=row.get("review_status", "prior reviewed snapshot")))
    REVIEW.mkdir()
    for index, row in enumerate(candidates):
        row["review_id"] = f"screen-{index:04d}"
    write(REVIEW / "candidates.json", candidates)
    new = [row for row in candidates if row["target_class"] != "material_candidate"]
    for offset in range(0, len(new), 80):
        sheet = Image.new("RGB", (1280, 1240), "white")
        draw = ImageDraw.Draw(sheet)
        for index, row in enumerate(new[offset:offset + 80]):
            x, y = index % 10 * 128, index // 10 * 155
            with Image.open(row["source_file"]) as image:
                thumb = ImageOps.contain(ImageOps.exif_transpose(image).convert("RGB"), (124, 120))
            sheet.paste(thumb, (x, y))
            draw.text((x + 2, y + 121), row["review_id"], fill="black")
            draw.text((x + 2, y + 135), row["target_class"].replace("_review", ""), fill="black")
        sheet.save(REVIEW / f"review-{offset // 80:02d}.jpg", quality=92)
    print(json.dumps(Counter(row["target_class"] for row in candidates), indent=2), flush=True)


def build():
    if OUTPUT.exists():
        raise ValueError("Dataset already exists; preserve it.")
    candidates = read(REVIEW / "candidates.json")
    decisions = read(REVIEW / "decisions.json")
    if decisions.get("reviewed_ids") != [row["review_id"] for row in candidates if row["target_class"] != "material_candidate"]:
        raise ValueError("Every new image must have a recorded visual-review decision.")
    excluded = set(decisions["excluded_ids"])
    if excluded - {row["review_id"] for row in candidates}:
        raise ValueError("Unknown exclusion IDs.")
    rows = [row for row in candidates if row["review_id"] not in excluded]
    duplicate_ids, links = duplicate_groups(rows, 8)
    grouped = defaultdict(list)
    for row, group in zip(rows, duplicate_ids, strict=True):
        grouped[group].append(row)
    kept, rejected = [], []
    for group, members in sorted(grouped.items()):
        fixed = {row["fixed_split"] for row in members if row["fixed_split"]}
        labels = {row["target_class"] for row in members}
        if len(fixed) > 1 or len(labels) > 1:
            rejected.extend({"review_id": row["review_id"], "reason": "cross-split or conflicting-label near group"} for row in members)
            continue
        # One representative per near group avoids counting duplicate views as independent data.
        row = sorted(members, key=lambda item: item["sha256"])[0]
        row = dict(row, duplicate_group=group, split_group=row["capture_group"] or group)
        kept.append(row)
        rejected.extend({"review_id": other["review_id"], "reason": "near-image group representative selected"}
                        for other in members if other["review_id"] != row["review_id"])
    free = defaultdict(list)
    for row in kept:
        if row["fixed_split"]:
            row["split"] = row["fixed_split"]
        else:
            free[(row["target_class"], row.get("original_label"))].append(row)
    for _, items in sorted(free.items()):
        items.sort(key=lambda row: row["sha256"])
        random.Random(42).shuffle(items)
        for index, row in enumerate(items):
            row["split"] = "test" if index < len(items) * .15 else "val" if index < len(items) * .3 else "train"
    OUTPUT.mkdir()
    manifest = {}
    for row in kept:
        source = Path(row["source_file"])
        relative = Path(row["split"], row["target_class"], row["sha256"] + source.suffix.lower())
        destination = OUTPUT / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        manifest[row["review_id"]] = {key: value for key, value in row.items() if key not in {"source_file", "fingerprints", "fixed_split"}}
        manifest[row["review_id"]].update(status="kept", label=row["target_class"], output=relative.as_posix(),
                                         review_status="agent_visual_review_not_human", domain_type="generic_material")
    counts = {split: Counter(row["label"] for row in manifest.values() if row["split"] == split) for split in ("train", "val", "test")}
    write(OUTPUT / "manifest.json", manifest)
    write(OUTPUT / "class_distribution.json", {"counts_by_split": counts, "source_material_manifest_sha256": sha256(BASE / "manifest.json")})
    write(OUTPUT / "duplicate_audit.json", {"near_distance": 8, "near_union_links": links,
                                           "accepted_distinct_hashes": len(manifest), "excluded_candidates": rejected})
    write(OUTPUT / "promotion-gate.json", {
        "declared_before_training": True, "hazard_review_recall_minimum": .98, "unsupported_review_recall_minimum": .90,
        "hazard_recall_wilson_lower_minimum": .90,
        "material_candidate_false_review_maximum": .20, "review_if_material_probability_below": .80,
        "requires_independent_UMKM_validation": True, "requires_verified_image_rights": True,
        "does_not_establish": ["chemical contamination", "B3-free material", "all unknown objects"],
    })
    images, checked = verified_images(OUTPUT, CLASSES)
    verify_dataset_report(OUTPUT, checked, len(images))
    print(json.dumps({"images": len(images), "counts": counts, "excluded_near_groups": len(rejected)}, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("prepare", "build"))
    args = parser.parse_args()
    (prepare if args.action == "prepare" else build)()
