"""Package and compare the first 32 independent human condition reviews."""

import argparse
import os
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import quote

from expand_condition_dataset import INDEX, csv_rows
from prepare_condition_dataset import (
    AI, CONDITIONS, KNOWN, json_lines, prepare, read, read_image, read_reviews, resolve_reviews, write, write_csv,
)

QUEUE = AI / "annotations/phase71-v1/human-queue/review_template.csv"
AGENT_MANIFEST = AI / "datasets/conditions-phase71-v1/experimental.json"


def queue_rows():
    rows = list(csv_rows([QUEUE]))[:32]
    if [row["pilot_id"] for row in rows] != [f"H{i:03}" for i in range(1, 33)]:
        raise ValueError("Expected Phase 7.1 queue IDs H001 through H032.")
    return rows


def package(out):
    rows = queue_rows()
    for row in rows:
        read_image(row).close()
    out.mkdir(parents=True)
    for reviewer in ("a", "b"):
        write_csv(out / f"reviewer-{reviewer}.csv", rows)
    items = []
    for row in rows:
        url = quote(Path(os.path.relpath(AI / row["image_path"], out)).as_posix())
        items.append(f'<li><a href="{url}"><img src="{url}" alt="Open original photo {row["pilot_id"]}" '
                     f'loading="lazy"></a><strong>{row["pilot_id"]}</strong> '
                     f'<code>{escape(row["image_id"])}</code></li>')
    (out / "photos.html").write_text(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        '<title>Condition review photos H001 to H032</title>'
        '<style>body{font:16px system-ui;margin:2rem}ol{padding:0;display:grid;gap:1rem;'
        'grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}li{list-style:none;'
        'border:1px solid #bbb;padding:.75rem;overflow-wrap:anywhere}img{height:180px;width:100%;'
        'object-fit:contain}code{display:block;margin-top:.5rem}</style>'
        '<h1>Condition review photos H001 to H032</h1>'
        '<p>Open each original photo and match its H ID to your assigned CSV.</p>'
        '<ol>' + "".join(items) + '</ol></html>',
        encoding="utf-8",
    )


def agreement(pairs):
    if not pairs:
        return {"paired": 0, "matches": 0, "observed_agreement": None, "cohen_kappa": None}
    a, b = (Counter(side) for side in zip(*pairs))
    n = len(pairs)
    matches = sum(x == y for x, y in pairs)
    expected = sum(count * b[label] for label, count in a.items()) / n**2
    return {
        "paired": n, "matches": matches, "observed_agreement": matches / n,
        "cohen_kappa": (matches / n - expected) / (1 - expected) if expected < 1 else None,
    }


def import_reviews(paths, adjudication, out):
    if out.exists():
        raise FileExistsError(out)
    queue = queue_rows()
    queue_ids = {row["image_id"]: row["pilot_id"] for row in queue}
    all_rows = json_lines(INDEX)
    candidates = {row["image_id"]: row for row in all_rows}
    reviewers = []
    files = [*paths, *([adjudication] if adjudication else [])]
    for index, path in enumerate(files):
        sheet = list(csv_rows([path]))
        if len({row["image_id"] for row in sheet}) != len(sheet) or any(
            queue_ids.get(row["image_id"]) != row["pilot_id"] for row in sheet
        ):
            raise ValueError(f"Unexpected or duplicate queue row in {path}.")
        validated = read_reviews([path], candidates)
        rows = {key: entries[0] for key, entries in validated.items()}
        identities = {row["annotator_id"] for row in rows.values()}
        role = "human" if index < 2 else "adjudicator"
        if rows and (len(identities) != 1 or any(row["annotator_type"] != role for row in rows.values())):
            raise ValueError(f"Use one distinct {role} identifier per file: {path}.")
        reviewers.append(rows)
    combined = read_reviews(files, candidates)
    identities = [{row["annotator_id"] for row in rows.values()} for rows in reviewers]
    if len(set().union(*identities)) != sum(map(len, identities)):
        raise ValueError("Use a different ID for each reviewer and the adjudicator.")
    first, second = reviewers[:2]
    paired = first.keys() & second.keys()
    fields = ["material_category", "material_type", *CONDITIONS]
    disputes, resolved = [], []
    for key in sorted(paired, key=queue_ids.__getitem__):
        a, b = first[key], second[key]
        disagreements = [field for field in fields if a[field] != b[field]]
        if (a["review_status"] == "excluded") != (b["review_status"] == "excluded"):
            disagreements.append("exclusion")
        if disagreements:
            disputes.append({
                "pilot_id": queue_ids[key], "image_id": key, "fields": disagreements,
                "reviewer_a": a, "reviewer_b": b,
            })
        decision = resolve_reviews(combined[key])
        if decision and any(decision[label] in KNOWN for label in CONDITIONS):
            read_image(candidates[key]).close()
            resolved.append({
                **candidates[key], **decision, "label_origin": "independent human reviews",
                "reviewer_ids": [entry["annotator_id"] for entry in combined[key]],
            })
    if adjudication and reviewers[2].keys() - {item["image_id"] for item in disputes}:
        raise ValueError("Adjudication requires two completed human reviews and a recorded disagreement.")
    agreement_by_label = {}
    for label in CONDITIONS:
        pairs = [(first[key][label], second[key][label]) for key in paired
                 if all(rows[key]["review_status"] != "excluded" and rows[key][label] != "not_reviewed"
                        for rows in (first, second))]
        agreement_by_label[label] = {
            "observed_states": agreement(pairs),
            "both_binary": agreement([values for values in pairs if set(values) <= KNOWN]),
        }
    out.mkdir(parents=True)
    write(out / "agreement.json", {
        "queue_size": len(queue), "human_review_counts": [len(first), len(second)], "paired_images": len(paired),
        "status": "reviewed_in_part" if paired else "pending", "resolved_images": len(resolved),
        "agreement_by_label": agreement_by_label, "images_with_disagreement": len(disputes),
    })
    write(out / "disagreements.json", disputes)
    if resolved:
        write(out / "human_resolved_observations.json", resolved)
    if paired:
        related_hints = {row["image_id"]: row["related_group"]
                         for row in read(AGENT_MANIFEST)["candidate_records"] if row["related_group"]}
        prepare(INDEX, files, out / "dataset", 42, related_hints)
    if disputes:
        ids = {row["image_id"] for row in disputes if "exclusion" not in row["fields"]}
        write_csv(out / "adjudicator.csv", [row for row in queue if row["image_id"] in ids])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    create = actions.add_parser("package")
    create.add_argument("--output", type=Path, required=True)
    compare = actions.add_parser("import")
    compare.add_argument("--reviewers", type=Path, nargs=2, required=True)
    compare.add_argument("--adjudication", type=Path)
    compare.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.action == "package":
        package(args.output)
    else:
        import_reviews(args.reviewers, args.adjudication, args.output)


if __name__ == "__main__":
    main()
