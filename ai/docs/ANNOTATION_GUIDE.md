# Human annotation guide

Use the [CSV template](annotation_template.csv) and [version 2 vocabulary](annotation_schema.json). Keep annotation CSVs in the ignored `ai/annotations/` directory. Keep model outputs in `ai/experiments/`. Nothing in this workflow writes back to a dataset manifest. Version 2 accepts all version 1 condition values.

| Field | Enter |
|---|---|
| `image_id` | Lowercase SHA-256 of the original image bytes. Use the same ID for the same file across dataset versions. |
| `image_path` | Path relative to `ai/` under `datasets/`. |
| `source_dataset`, `source_ref` | Stable dataset or producer ID and raw file reference. For new producer lots, keep a separate source record with rights, capture date, producer and batch ID, and any supplier documentation. See the [existing provenance report](../datasets/DATASET_REPORT.md). |
| `material_category` | `textile`, `wood`, `plastic`, `organic`, or an unresolved value. Treat a prefilled category as a prior dataset label until reviewed. |
| `material_type`, `type_evidence` | Select a category-specific type from the vocabulary. Record `visible_form`, `visible_marking`, or `supplier_record` when making a specific identification. Composition types require a marking or record and a note referring to the evidence. |
| `visual_conditions` | Semicolon-separated observations, such as `frayed;surface_discoloration`. Use `none_visible` only after inspecting the visible material. Use unresolved values alone. |
| `visual_quality` | Severity of visible defects. Use `minor_visible_defects` for small/localized defects, `moderate_visible_defects` for substantial defects, and `major_visible_defects` for widespread or severe defects. Use `no_visible_defects` when none are visible in the inspected view. |
| `intended_use` | A recorded buyer or supplier use from the vocabulary, or an unresolved value. Record the source in notes when known. This field does not certify that the use is suitable. |
| `review_status` | `pending`, `needs_review`, `approved`, or `rejected`. Approval applies to the annotation and may still leave unknown fields. |
| `annotator_id`, `reviewed_at`, `annotator_notes` | A reviewer identifier, ISO 8601 timestamp including offset, and evidence, limitations, or rejection reason. Reviewed rows require reviewer and timestamp; rejected and needs-review rows require notes. |

Use `unknown` when evidence is missing, `uncertain` when available evidence is ambiguous, and `not_observable` when the feature cannot be assessed from the photo. For example, annotate a visible dark patch as `surface_discoloration`; keep its cause unknown. If the image has poor lighting or inaccessible surfaces, note the limitation. Mixed materials and disputed prior categories go to `needs_review` with a reason. Keep the original dataset label and record disagreements in the annotation sheet.

Use `visible_stains` for localized marks and `visible_mold` only for clearly mold-like visible growth. The latter records appearance and does not confirm mold or another organism. Discoloration alone is insufficient. `discoloration` and `wet_appearance` are aliases for `surface_discoloration` and `visible_moisture`. `visually_clean` means no visible defects or residue in the inspected area and is an alias for `none_visible`. Use it alone. These labels do not establish chemical or microbiological safety.

From `ai/` in PowerShell, initialize the sheet once and validate again after editing. Initialization refuses to overwrite a sheet. The 209 seeded rows copy category and provenance from Phase 2.7. Type, condition, visual quality, and intended use start as unknown pending human review.

```powershell
New-Item -ItemType Directory -Force .\annotations | Out-Null
.\.venv\Scripts\python.exe .\scripts\validate_annotations.py .\annotations\phase28-review.csv --init-phase27 --check-images
.\.venv\Scripts\python.exe .\scripts\validate_annotations.py .\annotations\phase28-review.csv --check-images
```

For future textile or wood photos, add them under `datasets/` and start rows from the blank template. Use separate photos for distinct lots. Have two reviewers independently annotate a pilot subset, then resolve disagreements before treating condition annotations as training labels. The validator checks format, permitted values, evidence requirements, and optional file hashes. Human review decides whether observations are supported.

To initialize only the additions in the Phase 2.9 manifest, run from `ai/`:

```powershell
.\.venv\Scripts\python.exe .\scripts\validate_annotations.py .\annotations\phase29-review.csv --init-phase29 --check-images
```
