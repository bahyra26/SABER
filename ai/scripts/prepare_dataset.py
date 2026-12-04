import argparse
import hashlib
import json
import random
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageOps

CLASSES = ("textile", "wood", "plastic", "organic")
RATIOS = {"train": 70, "val": 15, "test": 15}
FORMATS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "BMP": ".bmp"}
EXTENSIONS = set(FORMATS.values()) | {".jpeg"}
DATASETS = Path(__file__).resolve().parents[1] / "datasets"


def load_mapping(raw_dir, mapping_file):
    mapping = json.loads(mapping_file.read_text(encoding="utf-8-sig"))
    if not isinstance(mapping, dict) or not mapping:
        raise ValueError("Mapping must be a JSON object of raw folder paths to target labels.")

    sources = {}
    for name, label in mapping.items():
        relative = Path(name)
        if label not in CLASSES or relative == Path(".") or relative.anchor or ".." in relative.parts:
            raise ValueError(f"Invalid mapping: {name!r} -> {label!r}")
        directory = (raw_dir / relative).resolve()
        if not directory.is_relative_to(raw_dir) or not directory.is_dir():
            raise ValueError(f"Mapped folder must exist inside the raw directory: {name}")
        if any(directory.is_relative_to(other) or other.is_relative_to(directory) for other in sources):
            raise ValueError(f"Mapped folders cannot overlap: {name}")
        sources[directory] = label
    return sources


def load_selection(raw_dir, selection_file):
    selection = json.loads(selection_file.read_text(encoding="utf-8-sig"))
    if not isinstance(selection, dict) or not selection:
        raise ValueError("Selection must be a JSON object of reviewed raw image paths to labels.")
    sources = {}
    for name, label in selection.items():
        relative = Path(name)
        if label not in CLASSES or relative.anchor or ".." in relative.parts:
            raise ValueError(f"Invalid selection: {name!r} -> {label!r}")
        path = (raw_dir / relative).resolve()
        if not path.is_relative_to(raw_dir) or not path.is_file() or path.suffix.lower() not in EXTENSIONS:
            raise ValueError(f"Selected image must exist inside the raw directory: {name}")
        if path in sources:
            raise ValueError(f"Repeated selected image: {name}")
        sources[path] = label
    return sources


def orientation_hashes(image):
    thumbnail = ImageOps.exif_transpose(image).convert("L").resize((9, 9), Image.Resampling.LANCZOS)
    hashes = []
    for view in (
        thumbnail, thumbnail.transpose(Image.Transpose.ROTATE_90),
        thumbnail.transpose(Image.Transpose.ROTATE_180), thumbnail.transpose(Image.Transpose.ROTATE_270),
    ):
        pixels = view.tobytes()
        digest = 0
        for offset in (1, 9):
            for y in range(8):
                for x in range(8):
                    i = y * 9 + x
                    digest = (digest << 1) | (pixels[i] > pixels[i + offset])
        hashes.append(digest)
    return hashes


def scan_images(raw_dir, sources, near_distance=None):
    groups = {}
    invalid = []
    fingerprints = {}
    for directory, label in sorted(sources.items()):
        paths = [directory] if directory.is_file() else sorted(directory.rglob("*"))
        for path in paths:
            if path.is_symlink() or not path.is_file() or path.suffix.lower() not in EXTENSIONS:
                continue
            try:
                with Image.open(path) as image:
                    extension = FORMATS.get(image.format)
                    if extension is None or getattr(image, "is_animated", False):
                        raise ValueError("Unsupported or animated image format")
                    image.verify()
                with Image.open(path) as image:
                    image.load()
                    if near_distance is not None:
                        view_hashes = orientation_hashes(image)
                with path.open("rb") as file:
                    digest = hashlib.file_digest(file, "sha256").hexdigest()
            except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
                invalid.append({"path": path.relative_to(raw_dir).as_posix(), "label": label, "reason": str(error)})
                continue
            groups.setdefault(digest, []).append((path, label, extension))
            if near_distance is not None:
                fingerprints[digest] = view_hashes
    return groups, invalid, fingerprints


def split_sizes(count):
    sizes = {split: count * ratio // 100 for split, ratio in RATIOS.items()}
    remainder_order = sorted(RATIOS, key=lambda split: count * RATIOS[split] % 100, reverse=True)
    for split in remainder_order[: count - sum(sizes.values())]:
        sizes[split] += 1
    return sizes


def check_output(output):
    allowed_dirs = {Path(split) for split in RATIOS}
    class_dirs = {Path(split, label) for split in RATIOS for label in CLASSES}
    if output.exists() and not output.is_dir():
        raise ValueError(f"Output is not a directory: {output}")
    for path in output.rglob("*"):
        relative = path.relative_to(output)
        if not path.is_symlink():
            if path.is_dir() and relative in allowed_dirs | class_dirs:
                continue
            if relative.name == ".gitkeep" and relative.parent in class_dirs and path.is_file() and path.stat().st_size == 0:
                continue
        raise ValueError(f"Output already contains content: {output}. Choose a new --output folder.")


def prepare(raw_dir, output, mapping_file, seed, *, selection_file=None, near_distance=None):
    if raw_dir.is_relative_to(output) or output.is_relative_to(raw_dir):
        raise ValueError("Raw and output directories must be separate and cannot contain each other.")
    sources = load_selection(raw_dir, selection_file) if selection_file else load_mapping(raw_dir, mapping_file)
    check_output(output)

    groups, invalid, fingerprints = scan_images(raw_dir, sources, near_distance)
    images = {label: [] for label in CLASSES}
    duplicates = []
    manifest = {}
    for item in invalid:
        manifest[item["path"]] = {"label": item["label"], "status": "invalid"}
    near_duplicates = []
    blocked = set()
    if near_distance is not None:
        keys = sorted(fingerprints)
        for index, digest in enumerate(keys):
            first = fingerprints[digest][0]
            for other in keys[index + 1 :]:
                distance = min((first ^ view).bit_count() for view in fingerprints[other])
                if distance <= near_distance:
                    labels = {label for key in (digest, other) for _, label, _ in groups[key]}
                    excluded = (digest, other) if len(labels) > 1 else (other,)
                    blocked.update(excluded)
                    near_duplicates.append({
                        "distance": distance,
                        "sources": [groups[key][0][0].relative_to(raw_dir).as_posix() for key in (digest, other)],
                        "excluded": list(excluded),
                    })
    for digest, entries in sorted(groups.items()):
        path, label, extension = entries[0]
        conflict = any(other_label != label for _, other_label, _ in entries)
        if len(entries) > 1:
            duplicates.append({
                "sha256": digest,
                "action": "exclude_all" if conflict else "keep_first",
                "files": [
                    {"path": item.relative_to(raw_dir).as_posix(), "label": item_label}
                    for item, item_label, _ in entries
                ],
            })
        for index, (source, item_label, _) in enumerate(entries):
            status = "label_conflict" if conflict else "near_duplicate" if digest in blocked else "exact_duplicate" if index else "kept"
            manifest[source.relative_to(raw_dir).as_posix()] = {"label": item_label, "sha256": digest, "status": status}
        if not conflict and digest not in blocked:
            images[label].append((path, digest + extension))

    counts = {label: split_sizes(len(items)) for label, items in images.items()}
    totals = {label: len(items) for label, items in images.items()}
    warnings = []
    for label, count in totals.items():
        if not count:
            warnings.append(f"{label}: empty class.")
        elif count < 30:
            warnings.append(f"{label}: only {count} unique images. Fewer than 30 is a pipeline check, not a useful evaluation set.")
        if count and any(size == 0 for size in counts[label].values()):
            warnings.append(f"{label}: one or more splits are empty.")
    if max(totals.values()) > 2 * min(totals.values()):
        warnings.append("Class imbalance: the largest class has more than twice the smallest class count.")
    if invalid:
        warnings.append(f"Excluded {len(invalid)} invalid image files.")
    conflicts = sum(group["action"] == "exclude_all" for group in duplicates)
    if conflicts:
        warnings.append(f"Excluded {conflicts} exact duplicate groups with conflicting labels.")

    report = {
        "seed": seed,
        "split_percentages": RATIOS,
        "counts": counts,
        "totals_by_split": {split: sum(row[split] for row in counts.values()) for split in RATIOS},
        "invalid_images": invalid,
        "duplicate_groups": duplicates,
        "near_duplicate_distance": near_distance,
        "near_duplicate_pairs": near_duplicates,
        "warnings": warnings,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".prepare-", dir=output.parent) as temp_dir:
        stage = Path(temp_dir) / "dataset"
        previous = Path(temp_dir) / "previous"
        for label, items in images.items():
            random.Random(seed).shuffle(items)
            start = 0
            for split, size in counts[label].items():
                destination = stage / split / label
                destination.mkdir(parents=True)
                if (output / split / label / ".gitkeep").is_file():
                    (destination / ".gitkeep").touch()
                for source, filename in items[start : start + size]:
                    shutil.copyfile(source, destination / filename)
                    manifest[source.relative_to(raw_dir).as_posix()]["output"] = f"{split}/{label}/{filename}"
                start += size
        (stage / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        (stage / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

        lock = output.with_name(f".{output.name}.prepare-lock")
        lock.mkdir()
        try:
            check_output(output)
            if output.exists():
                output.rename(previous)
            try:
                stage.rename(output)
            except OSError:
                if previous.exists():
                    previous.rename(output)
                raise
        finally:
            lock.rmdir()
    return report


def main():
    parser = argparse.ArgumentParser(description="Prepare a reviewed YOLO material classification dataset.")
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--mapping", type=Path, help="JSON mapping from raw folders to material classes")
    inputs.add_argument("--selection", type=Path, help="JSON mapping from individually reviewed raw image paths to classes")
    parser.add_argument("--near-distance", type=int, help="Exclude visual duplicates within this 128-bit hash distance")
    parser.add_argument("--raw", type=Path, default=DATASETS / "raw")
    parser.add_argument("--output", type=Path, default=DATASETS / "materials")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    try:
        if args.near_distance is not None and not 0 <= args.near_distance <= 128:
            raise ValueError("Near-duplicate distance must be between 0 and 128.")
        report = prepare(args.raw.resolve(), args.output.resolve(), args.mapping, args.seed,
                         selection_file=args.selection, near_distance=args.near_distance)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Dataset preparation failed: {error}\n")
    for label, counts in report["counts"].items():
        print(label, *(f"{split}={size}" for split, size in counts.items()))
    print(f"Exact duplicate groups: {len(report['duplicate_groups'])}")
    for warning in report["warnings"]:
        print(f"Warning: {warning}")
    print(f"Report: {args.output.resolve() / 'report.json'}")


if __name__ == "__main__":
    main()
