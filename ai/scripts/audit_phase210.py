import argparse
import hashlib
import io
import json
import os
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

from PIL import Image

from prepare_dataset import orientation_hashes

AI = Path(__file__).resolve().parents[1]
RAW = AI / "datasets" / "raw"
SOURCES = {
    "archive.zip": ("archive", "sumn2u/garbage-classification-v2", "MIT listing; image rights vary"),
    "archive (1).zip": ("archive-1", "mostafaabla/garbage-classification", "Open Database; original authors retain image rights"),
    "archive (2).zip": ("archive-2", "techsash/waste-classification-data", "CC BY-SA 4.0 listing; image rights unverified"),
    "fwnet-wood.zip": ("fwnet-wood", "zenodo:20674124", "CC BY 4.0 listing; mixed image provenance"),
    "realwaste.zip": ("realwaste", "uci:908", "CC BY-NC-SA 4.0 bundled terms; public listing differs"),
}
SUFFIXES = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def classify_source(folder, name):
    parts = PurePosixPath(name).parts
    label = parts[-2]
    if folder in {"archive", "archive-1"}:
        hint = {"clothes": "textile", "plastic": "plastic", "biological": "organic", "trash": "mixed"}.get(label)
        replica = folder == "archive" and parts[0] != "original"
    elif folder == "archive-2":
        hint = {"O": "organic", "R": "mixed"}.get(label)
        replica = parts[0] == "dataset"
    elif folder == "fwnet-wood":
        hint = {"Scraps": "wood", "Biomass": "wood", "Plastics": "plastic", "Non-Recyclable": "mixed"}.get(label)
        replica = False
    else:
        hint = {"Textile Trash": "textile", "Plastic": "plastic", "Food Organics": "organic",
                "Vegetation": "organic", "Miscellaneous Trash": "mixed"}.get(label)
        replica = False
    return label, hint, replica


def scan_archive(item):
    zipname, (folder, dataset, license_text) = item
    archive = RAW / zipname
    images, ancillary = [], []
    extracted = RAW / "extracted" / folder
    revisions = {}
    for directory, _, names in os.walk(extracted):
        for name in names:
            p = Path(directory) / name
            revisions[p.relative_to(extracted).as_posix().casefold()] = p.stat().st_size

    with ZipFile(archive) as z:
        for entry in z.infolist():
            if entry.is_dir():
                continue
            name = entry.filename
            if revisions.get(name.casefold()) != entry.file_size:
                raise ValueError(f"Extraction inventory differs from {zipname}: {name}")
            suffix = PurePosixPath(name).suffix.lower()
            if suffix not in SUFFIXES:
                ancillary.append(name)
                continue
            data = z.read(entry)
            label, hint, replica = classify_source(folder, name)
            images.append({
                "source_path": f"extracted/{folder}/{name}", "source_dataset": dataset,
                "original_label": label, "hint": hint, "structural_replica": replica,
                "sha256": hashlib.sha256(data).hexdigest(), "suffix": suffix, "bytes": entry.file_size,
            })
    if len(revisions) != len(images) + len(ancillary):
        raise ValueError(f"Unexpected files in {extracted}")
    return images, {
        "archive": zipname, "extracted": f"extracted/{folder}", "source_dataset": dataset, "license": license_text,
        "archive_bytes": archive.stat().st_size, "images": len(images), "formats": dict(Counter(r["suffix"] for r in images)),
        "labels": dict(Counter(r["original_label"] for r in images)), "ancillary": ancillary,
        "nested_archives": [p for p in ancillary if PurePosixPath(p).suffix.lower() in {".zip", ".7z", ".rar", ".tar", ".gz"}],
    }


def inspect_file(row):
    path = RAW / row["source_path"]
    try:
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("Extracted image content differs from archive")
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG", "BMP", "WEBP"} or getattr(image, "is_animated", False):
                raise ValueError("Unsupported or animated image")
            image.load()
            exif = image.getexif()
            timestamp = str(exif.get(306, "")).strip("\x00 ")
            camera = str(exif.get(272, "")).strip("\x00 ")
            row.update(width=image.width, height=image.height, format=image.format,
                       fingerprints=[f"{value:032x}" for value in orientation_hashes(image)],
                       capture_day=timestamp[:10] if timestamp else None, camera=camera or None)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        row["invalid"] = str(error)
    return row


def prior_records():
    dataset_dir = AI / "datasets"
    manifests = {}
    for path in sorted(dataset_dir.glob("materials*/manifest.json")):
        if path.parent.name.startswith("materials-phase210"):
            continue
        rows = json.loads(path.read_text(encoding="utf-8"))
        manifests[path.parent.name] = {key for key, row in rows.items() if row["status"] == "kept"}
    reviewed = {}
    for name in ("phase26-review", "phase27-review", "phase29-curation"):
        reviewed.update(json.loads((RAW / f"{name}.json").read_text(encoding="utf-8")))
    selected = manifests["materials-phase29"]
    return manifests, reviewed, selected


def main():
    parser = argparse.ArgumentParser(description="Inventory local Phase 2.10 sources and screen canonical candidates.")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    discovered = {p.relative_to(RAW).as_posix() for p in RAW.rglob("*.zip")}
    if discovered != set(SOURCES):
        parser.error(f"Source inventory changed; identify provenance first: {discovered ^ set(SOURCES)}")
    args.output.mkdir(parents=True, exist_ok=False)
    manifests, reviewed, selected = prior_records()
    rows = []
    inventory = []
    with ProcessPoolExecutor(max_workers=min(args.workers, len(SOURCES))) as pool:
        for items, source in pool.map(scan_archive, SOURCES.items()):
            rows.extend(items)
            inventory.append(source)
            print(f"Inventoried {source['images']:,}: {source['archive']}", flush=True)
    by_hash = defaultdict(list)
    for row in rows:
        by_hash[row["sha256"]].append(row)
    candidates = []
    for family in by_hash.values():
        eligible = [r for r in family if r["hint"] and not r["structural_replica"]]
        if eligible:
            item = min(eligible, key=lambda r: (r["source_path"] not in selected, r["hint"] == "mixed", r["source_path"]))
            item["exact_copies"] = len(family) - 1
            item["source_aliases"] = [r["source_path"] for r in family if r is not item]
            candidates.append(item)
    source_paths = {row["source_path"] for row in rows}
    previously_accepted = set().union(*manifests.values()) & source_paths
    reviewed_paths = set(reviewed) & source_paths
    inventory = {
        "sources": inventory, "total_entries": len(rows), "distinct_exact_hashes": len(by_hash),
        "exact_duplicate_entries": len(rows) - len(by_hash),
        "exact_duplicate_groups": sum(len(group) > 1 for group in by_hash.values()),
        "cross_source_exact_groups": sum(len({r["source_dataset"] for r in group}) > 1 for group in by_hash.values()),
        "structural_replica_entries": sum(r["structural_replica"] for r in rows),
        "candidate_entries": sum(bool(r["hint"]) and not r["structural_replica"] for r in rows),
        "canonical_candidates": len(candidates),
        "previously_reviewed_unique_paths": len(reviewed_paths),
        "previously_accepted_paths": len(previously_accepted),
        "previously_not_accepted_paths": len(reviewed_paths - previously_accepted),
        "not_in_previous_review_or_acceptance": len(source_paths - reviewed_paths - previously_accepted),
        "older_manifests": {name: len(paths) for name, paths in manifests.items()},
    }
    (args.output / "source_inventory.json").write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")
    print(f"Checking {len(candidates):,} canonical candidates.", flush=True)
    with ProcessPoolExecutor(max_workers=args.workers) as pool, (args.output / "candidates.jsonl").open("x", encoding="utf-8") as file:
        for index, row in enumerate(pool.map(inspect_file, candidates, chunksize=25), 1):
            file.write(json.dumps(row) + "\n")
            if index % 5000 == 0:
                print(f"Screened {index:,}/{len(candidates):,}", flush=True)
    print(f"Screened {len(candidates):,}/{len(candidates):,}", flush=True)


if __name__ == "__main__":
    main()
