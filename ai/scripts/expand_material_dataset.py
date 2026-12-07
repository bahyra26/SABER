"""Review new real-image examples and extend training without changing the holdout."""

import argparse
import hashlib
import io
import json
import random
import shutil
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

from PIL import Image, ImageDraw, ImageOps

from audit_phase210 import RAW
from build_phase210 import capture_group, duplicate_groups, write
from prepare_dataset import orientation_hashes
from smoke_train_materials import AI, sha256, verified_images
from train_classifier import verify_dataset_report

CLASSES = ("organic", "paper", "plastic", "textile", "wood")
BASE = AI / "datasets/materials-five-reviewed-v1"
LIMITS = {"organic": 192, "paper": 128, "plastic": 192, "textile": 160, "wood": 160}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def fingerprint(path):
    with Image.open(path) as image:
        image.load()
        return [f"{value:032x}" for value in orientation_hashes(image)]


def timber_candidates(output):
    archive = RAW / "construction-conveyor-17447590.zip"
    metadata = read(RAW / "construction-conveyor-17447590-source.json")
    if "md5:" + hashlib.md5(archive.read_bytes()).hexdigest() != metadata["file"]["checksum"]:
        raise ValueError("Downloaded archive checksum changed.")
    crops = output / "timber-crops"
    crops.mkdir()
    frames = set()
    rows = []
    with ZipFile(archive) as z:
        config = z.read(next(name for name in z.namelist() if name.endswith("data.yaml"))).decode()
        if "names: ['Brick', 'Concrete', 'Plastic Bottle', 'Reinforcement', 'timber']" not in config:
            raise ValueError("Unexpected source class order.")
        names = sorted(name for name in z.namelist() if "/train/images/" in name and name.endswith(".jpg"))
        random.Random(42).shuffle(names)
        for name in names:
            frame = Path(name).name.split(".rf.")[0]
            if frame in frames:
                continue
            label_path = name.replace("/images/", "/labels/").rsplit(".", 1)[0] + ".txt"
            boxes = [list(map(float, line.split())) for line in z.read(label_path).decode().splitlines() if line.strip()]
            wood = [box for box in boxes if len(box) == 5 and box[0] == 4 and min(box[3:]) >= .10]
            if not wood:
                continue
            box = max(wood, key=lambda b: b[3] * b[4])
            raw = z.read(name)
            with Image.open(io.BytesIO(raw)) as source:
                source = source.convert("RGB")
                width, height = source.size
                _, cx, cy, bw, bh = box
                side = max(bw * width, bh * height) * 1.08
                x0, y0 = max(0, int(cx * width - side / 2)), max(0, int(cy * height - side / 2))
                x1, y1 = min(width, int(cx * width + side / 2)), min(height, int(cy * height + side / 2))
                if min(x1 - x0, y1 - y0) < 80:
                    continue
                destination = crops / (hashlib.sha256(name.encode()).hexdigest() + ".jpg")
                source.crop((x0, y0, x1, y1)).save(destination, quality=95)
            frames.add(frame)
            rows.append({
                "source_file": str(destination), "source_path": "construction-conveyor-17447590/" + frame,
                "source_dataset": "zenodo:17447590", "source_url": metadata["record_url"],
                "target_class": "wood", "original_label": "timber", "sha256": sha256(destination),
                "fingerprints": fingerprint(destination), "capture_group": "conveyor:17447590:single-collection",
                "domain_type": "generic_material", "license_status": "CC BY 4.0 source record and bundled README",
                "parent_image_sha256": hashlib.sha256(raw).hexdigest(), "parent_image_id": frame,
                "crop_xyxy": [x0, y0, x1, y1], "source_archive_member": name,
            })
            if len(rows) == 192:
                break
    return rows


def prepare(output):
    if output.exists():
        raise ValueError("Choose an unused review directory.")
    output.mkdir(parents=True)
    base = read(BASE / "manifest.json")
    known = {row["sha256"] for row in base.values()}
    prior = read(RAW / "phase210-visual-review.json")
    candidates = [json.loads(line) for line in (AI / "experiments/phase210-audit-v2/candidates.jsonl").read_text().splitlines()]
    selected = []
    for category in ("organic", "plastic", "textile"):
        options = [row for row in candidates if row.get("hint") == category and "invalid" not in row
                   and row["sha256"] not in known
                   and prior.get(row["source_path"], {}).get("status") not in {"excluded", "exclude_from_snapshot"}]
        random.Random(42).shuffle(options)
        options.sort(key=lambda row: 0 if row["source_dataset"] == "uci:908" else 1)
        for row in options[:224]:
            selected.append({**row, "source_file": str(RAW / row["source_path"]), "target_class": category,
                             "capture_group": capture_group(row),
                             "domain_type": "generic_material" if row["source_dataset"] == "uci:908" else "unknown",
                             "license_status": "Existing archive provenance; rights not cleared for commercial use",
                             "prior_decision": prior.get(row["source_path"])})
    excluded = set(read(AI / "docs/paper-label-exclusions.json"))
    paper = []
    for directory in (RAW / "extracted/archive/original/paper", RAW / "extracted/archive/original/cardboard"):
        for path in sorted(directory.glob("*.jpg")):
            digest = sha256(path)
            if digest not in known | excluded:
                paper.append({"source_file": str(path), "source_path": path.relative_to(RAW).as_posix(),
                              "source_dataset": "sumn2u/garbage-classification-v2", "target_class": "paper",
                              "original_label": path.parent.name, "sha256": digest, "capture_group": None,
                              "domain_type": "generic_material", "license_status": "Archive listing; image rights unverified"})
    random.Random(42).shuffle(paper)
    for row in paper[:160]:
        row["fingerprints"] = fingerprint(Path(row["source_file"]))
        selected.append(row)
    selected.extend(timber_candidates(output))
    for category in CLASSES:
        items = [row for row in selected if row["target_class"] == category]
        for index, row in enumerate(items):
            row["review_id"] = f"{category}-{index:03d}"
            row["review_status"] = "not_reviewed"
        for start in range(0, len(items), 64):
            sheet = Image.new("RGB", (1280, 1152), "white")
            draw = ImageDraw.Draw(sheet)
            for index, row in enumerate(items[start:start + 64]):
                with Image.open(row["source_file"]) as image:
                    thumb = ImageOps.contain(ImageOps.exif_transpose(image).convert("RGB"), (156, 120))
                x, y = index % 8 * 160, index // 8 * 144
                sheet.paste(thumb, (x, y))
                draw.text((x, y + 122), row["review_id"], fill="black")
            sheet.save(output / f"{category}-{start // 64:02d}.jpg", quality=90)
    write(output / "candidates.json", {row["review_id"]: row for row in selected})
    write(output / "decisions.json", {})
    print(json.dumps(dict(Counter(row["target_class"] for row in selected))), flush=True)


def extend(review_dir, output):
    if output.exists() or not output.is_relative_to(AI / "datasets"):
        raise ValueError("Choose an unused dataset directory.")
    candidates, decisions = read(review_dir / "candidates.json"), read(review_dir / "decisions.json")
    if not decisions or set(decisions) - set(candidates):
        raise ValueError("Missing review decisions or unknown IDs.")
    base = read(BASE / "manifest.json")
    images, counts = verified_images(BASE, set(CLASSES))
    verify_dataset_report(BASE, counts, len(images))
    rows = [{**row, "source_file": str(BASE / row["output"]), "fingerprints": fingerprint(BASE / row["output"]),
             "base": True} for row in base.values()]
    known = {row["sha256"] for row in rows}
    for key, decision in sorted(decisions.items()):
        if decision["status"] != "accepted":
            continue
        row = candidates[key]
        if not decision.get("reason") or row["sha256"] in known:
            continue
        if sha256(Path(row["source_file"])) != row["sha256"]:
            raise ValueError(f"Reviewed image changed: {key}")
        rows.append({**row, "base": False, "review_status": "agent_visual_review_not_human",
                     "review_notes": decision["reason"], "split": "train", "commercial_eligible": False})
        known.add(row["sha256"])
    rows.sort(key=lambda row: row["sha256"])
    groups, links = duplicate_groups(rows, threshold=8)
    members = defaultdict(list)
    for row, group in zip(rows, groups):
        members[group].append(row)
    chosen, blocked = [], []
    held_capture = {row["capture_group"] for row in rows if row["base"] and row["split"] != "train" and row["capture_group"]}
    additions = Counter()
    for group, group_rows in sorted(members.items()):
        old = [row for row in group_rows if row["base"]]
        old_splits = {row["split"] for row in old}
        if len(old_splits) > 1:
            chosen.extend(old)
            blocked.extend({"review_id": row["review_id"], "reason": "bridges frozen splits"}
                           for row in group_rows if not row["base"])
            continue
        labels = {row["target_class"] for row in group_rows}
        for row in group_rows:
            if row["base"]:
                chosen.append(row)
                continue
            reason = ("near held-out image" if old_splits - {"train"} else
                      "conflicting near-image labels" if len(labels) > 1 else
                      "held-out capture group" if row["capture_group"] in held_capture else
                      "class expansion limit" if additions[row["target_class"]] >= LIMITS[row["target_class"]] else None)
            if reason:
                blocked.append({"review_id": row["review_id"], "reason": reason})
            else:
                row["duplicate_group"] = old[0]["duplicate_group"] if old else group
                row["split_group"] = old[0]["split_group"] if old else row["capture_group"] or group
                additions[row["target_class"]] += 1
                chosen.append(row)
    if set(additions) != set(CLASSES) or min(additions.values()) < 25:
        raise ValueError(f"Need at least 25 accepted new training examples per class: {additions}")
    output.mkdir(parents=True)
    manifest = {}
    for row in chosen:
        source = Path(row["source_file"])
        relative = Path(row["output"]) if row["base"] else Path("train", row["target_class"], row["sha256"] + source.suffix.lower())
        destination = output / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        record = {key: value for key, value in row.items() if key not in {"source_file", "fingerprints", "base", "hint", "source_aliases"}}
        manifest[row["source_path"]] = {**record, "status": "kept", "output": relative.as_posix(), "label": row["target_class"]}
    frozen = lambda records: {(row["output"], row["sha256"]) for row in records if row["split"] != "train"}
    if frozen(manifest.values()) != frozen(base.values()):
        raise ValueError("Frozen validation/test membership changed.")
    counts = {split: Counter(row["target_class"] for row in manifest.values() if row["split"] == split) for split in ("train", "val", "test")}
    write(output / "manifest.json", manifest)
    write(output / "class_distribution.json", {"counts_by_split": counts, "added_training_by_class": additions,
                                              "base_manifest_sha256": sha256(BASE / "manifest.json")})
    write(output / "duplicate_audit.json", {"near_distance": 8, "near_union_links": links,
                                            "accepted_distinct_hashes": len(manifest), "excluded_candidates": blocked,
                                            "validation_test_unchanged": True})
    checked, checked_counts = verified_images(output, set(CLASSES))
    verify_dataset_report(output, checked_counts, len(checked))
    print(json.dumps({"added": additions, "counts": counts, "images": len(manifest)}, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("prepare", "build"))
    parser.add_argument("--review", type=Path, default=AI / "datasets/materials-expansion-review-v2")
    parser.add_argument("--output", type=Path, default=AI / "datasets/materials-five-expanded-v2")
    args = parser.parse_args()
    if args.action == "prepare":
        prepare(args.review.resolve())
    else:
        extend(args.review.resolve(), args.output.resolve())
