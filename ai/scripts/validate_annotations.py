import argparse
import csv
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

AI = Path(__file__).resolve().parents[1]
SCHEMA = json.loads((AI / "docs" / "annotation_schema.json").read_text(encoding="utf-8"))
COLUMNS = SCHEMA["columns"]
SPECIAL = set(SCHEMA["special_values"])
TYPES = SCHEMA["material_types"]
SOURCES = {
    "archive": "sumn2u/garbage-classification-v2",
    "archive-1": "mostafaabla/garbage-classification",
    "archive-2": "techsash/waste-classification-data",
    "fwnet-wood": "zenodo:20674124",
    "realwaste": "uci:908",
}


def initialize(path, phase="phase27"):
    dataset = AI / "datasets" / f"materials-{phase}"
    manifest = json.loads((dataset / "manifest.json").read_text(encoding="utf-8"))
    prior_ids = set()
    if phase == "phase29":
        baseline = AI / "datasets" / "materials-phase27" / "manifest.json"
        prior = json.loads(baseline.read_text(encoding="utf-8"))
        prior_ids = {item["sha256"] for item in prior.values() if item["status"] == "kept"}
    with path.open("x", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, COLUMNS)
        writer.writeheader()
        for source, item in sorted(manifest.items()):
            if item["status"] != "kept" or item["sha256"] in prior_ids:
                continue
            writer.writerow({
                "image_id": item["sha256"],
                "image_path": (dataset / item["output"]).relative_to(AI).as_posix(),
                "source_dataset": SOURCES[Path(source).parts[1]],
                "source_ref": f"datasets/raw/{source}",
                "material_category": item["label"],
                "material_type": "unknown",
                "type_evidence": "unknown",
                "visual_conditions": "unknown",
                "visual_quality": "unknown",
                "intended_use": "unknown",
                "review_status": "pending",
            })


def validate_row(row, seen, check_images):
    category = row["material_category"]
    material_type = row["material_type"]
    status = row["review_status"]
    image_id = row["image_id"]
    if not re.fullmatch(r"[0-9a-f]{64}", image_id):
        yield "image_id must be a lowercase SHA-256."
    elif image_id in seen:
        yield "Duplicate image_id."
    seen.add(image_id)
    for key in ("source_dataset", "source_ref"):
        if not row[key]:
            yield f"{key} is required."
    relative = Path(row["image_path"])
    target = (AI / relative).resolve()
    if relative.anchor or ".." in relative.parts or not target.is_relative_to(AI / "datasets"):
        yield "image_path must be relative to ai/ and stay inside its datasets directory."
    elif check_images:
        try:
            with target.open("rb") as file:
                if hashlib.file_digest(file, "sha256").hexdigest() != image_id:
                    yield "image_id does not match the image bytes."
        except OSError as error:
            yield f"Cannot read image: {error}"

    if category not in TYPES and category not in SPECIAL:
        yield "Invalid material_category."
    if material_type not in SPECIAL and material_type not in TYPES.get(category, []):
        yield "material_type is not permitted for that category."
    for key in ("type_evidence", "visual_quality", "intended_use", "review_status"):
        allowed = set(SCHEMA[key])
        if key != "review_status":
            allowed |= SPECIAL
        if row[key] not in allowed:
            yield f"Invalid {key}."
    if material_type not in SPECIAL and row["type_evidence"] in SPECIAL:
        yield "A specific material_type requires evidence."
    if material_type in SCHEMA["composition_types"] and (
        row["type_evidence"] not in {"visible_marking", "supplier_record"} or not row["annotator_notes"]
    ):
        yield "Composition claims require a visible marking or supplier record, with a note."

    conditions = [value.strip() for value in row["visual_conditions"].split(";")]
    aliases = SCHEMA["condition_aliases"]
    canonical = {aliases.get(value, value) for value in conditions}
    if len(conditions) != len(canonical) or set(conditions) - (set(SCHEMA["visual_conditions"]) | SPECIAL):
        yield "visual_conditions requires unique, permitted labels separated by semicolons."
    if len(conditions) > 1 and canonical & (SPECIAL | {"none_visible"}):
        yield "Use an uncertainty value or none_visible alone."
    if status in {"approved", "rejected", "needs_review"}:
        if not row["annotator_id"]:
            yield "Reviewed rows require an annotator_id."
        try:
            timestamp = datetime.fromisoformat(row["reviewed_at"])
            if timestamp.utcoffset() is None:
                raise ValueError
        except ValueError:
            yield "Reviewed rows require an ISO 8601 reviewed_at timestamp with time zone."
    if status in {"rejected", "needs_review"} and not row["annotator_notes"]:
        yield "Rejected and needs_review rows require notes."
    if status == "approved" and category not in TYPES:
        yield "Approved rows require a confirmed material category."


def main():
    parser = argparse.ArgumentParser(description="Initialize or validate human material annotations.")
    parser.add_argument("csv_path", type=Path)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--init-phase27", action="store_true", help="Initialize pending Phase 2.7 annotations")
    modes.add_argument("--init-phase29", action="store_true", help="Initialize only newly retained Phase 2.9 images")
    parser.add_argument("--check-images", action="store_true", help="Verify disk paths and SHA-256 IDs")
    args = parser.parse_args()
    if args.init_phase27 or args.init_phase29:
        try:
            initialize(args.csv_path, "phase29" if args.init_phase29 else "phase27")
        except (OSError, ValueError) as error:
            parser.exit(1, f"Cannot initialize annotations: {error}\n")
    try:
        with args.csv_path.open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file)
            if reader.fieldnames != COLUMNS:
                parser.error("CSV header does not match annotation_template.csv.")
            seen = set()
            errors = 0
            count = 0
            for count, row in enumerate(reader, 1):
                if None in row or any(value is None for value in row.values()):
                    messages = ["Wrong number of columns."]
                else:
                    messages = validate_row({key: value.strip() for key, value in row.items()}, seen, args.check_images)
                for message in messages:
                    errors += 1
                    print(f"Line {reader.line_num}: {message}")
    except (OSError, csv.Error, UnicodeError) as error:
        parser.exit(1, f"Cannot read annotations: {error}\n")
    print(f"Checked {count} rows. {errors} validation errors.")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
