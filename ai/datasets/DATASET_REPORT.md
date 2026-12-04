# SisaJadi dataset preparation

## Phase 2.7

No new raw directories or archives were present. A visual review of 832 distinct images from parts of the existing archives not reviewed in Phase 2.6 found **three additional organic examples**: carrot peel strips, green produce peels, and a bin of produce trimmings. The review excluded 807 out-of-scope examples and set aside 22 ambiguous examples with individual reasons. The archives still have no reliable source of textile offcuts or wood waste, and no new plastic production scraps were approved. Post-consumer bottles in the prior version were retained.

All three additions came from `raw/extracted/archive-2/DATASET/TRAIN/O/` in [Waste Classification data](https://www.kaggle.com/datasets/techsash/waste-classification-data). Kaggle lists CC BY-SA 4.0 for that dataset. The selection was made from individual images, and their actual producer or facility is undocumented. The earlier sources and their license notes appear in the Phase 2.6 section below.

| Class | Train | Validation | Test | Total |
|---|---:|---:|---:|---:|
| Textile | 0 | 0 | 0 | 0 |
| Wood | 0 | 0 | 0 | 0 |
| Plastic | 86 | 18 | 18 | 122 |
| Organic | 61 | 13 | 13 | 87 |
| **Total** | **147** | **31** | **31** | **209** |

The three additions passed image decoding, SHA-256 checks, and rotated visual hash comparisons against all 206 previously retained images and each other. The audit made 621 comparisons and flagged zero exact or visual matches at a distance of 28 or less. The final build again excluded the same eight exact copies inherited from the Phase 2.6 selection and found zero invalid inputs and zero visual pairs at distance 10. All 209 output files decoded and had unique SHA-256 hashes across the splits. Different crops or views can still evade the hash check.

The fresh split retained all 206 prior images by content hash and reproduced the same manifest and report on a second run. With the per-class 70/15/15 allocation and seed 42 reapplied, 31 prior images changed split in the Phase 2.7 version. Use a single dataset version for an experiment, including its holdout. The original `materials/` split and its manifest were preserved.

**Phase 4 readiness: insufficient for a four-class experiment.** Plastic and organic contain enough examples for a small pipeline check, but plastic is mostly household packaging and organic has limited production diversity. The test sets of 18 and 13 images are too small to assess performance on new producers. Collect around 100 distinct, rights-cleared photos each of textile offcuts and wood waste from multiple producers. Add verified production scrap and leftovers for the other two classes. Keep each producer batch together or retain one representative photo per batch.

- Approved selection uses the existing flat `raw-relative-path` to `label` schema in `raw/phase27-selection.json`.
- Curation records are in `raw/phase27-review.json` and `raw/phase27-needs-review.json`. The comparison log is `raw/phase27-duplicate-audit.json`.
- The new output is `materials-phase27/`, with file-level provenance in `manifest.json` and counts in `report.json`.

Rebuild from `ai/` into an unused directory:

```powershell
.\.venv\Scripts\python.exe .\scripts\prepare_dataset.py --selection .\datasets\raw\phase27-selection.json --near-distance 10 --seed 42 --output .\datasets\materials-phase27-rebuild
```

## Phase 2.6

## Sources and extraction

The three original ZIPs remain in `ai/datasets/raw/`. Extraction used separate directories, rejected unsafe or colliding paths, and read each entry through ZIP integrity checks. The drive had about 72.1 GiB free before extraction. The ZIP entries total 1,862,534,820 uncompressed bytes. All entries are images, with nested directories and no nested archives.

| ZIP | Compressed bytes | Image entries | Extracted folder | Source and listed license |
|---|---:|---:|---|---|
| `archive.zip` | 1,147,864,104 | 36,777 | `raw/extracted/archive` | [Garbage Dataset / Garbage Classification V2](https://www.kaggle.com/datasets/sumn2u/garbage-classification-v2), MIT |
| `archive (1).zip` | 250,641,573 | 15,515 | `raw/extracted/archive-1` | [Garbage Classification (12 classes)](https://www.kaggle.com/datasets/mostafaabla/garbage-classification), Open Database for the database and copyright retained by original authors for the images |
| `archive (2).zip` | 447,914,276 | 50,154 | `raw/extracted/archive-2` | [Waste Classification data](https://www.kaggle.com/datasets/techsash/waste-classification-data), CC BY-SA 4.0 |

Source matches and listed licenses were checked against Kaggle metadata and local layouts and sizes. Verify image-level rights before redistribution or commercial use, especially for web-scraped images in the 12-class archive.

### Original classes

- `archive.zip`: Per copy, `clothes` 1,892, `glass` 1,736, `plastic` 1,597, `shoes` 1,449, `cardboard` 1,411, `paper` 1,336, `metal` 930, `battery` 756, `biological` 699, `trash` 453. The archive has one `original` and two standardized copies at 256 and 384 pixels. Selection used only `original`.
- `archive (1).zip`: `clothes` 5,325, `shoes` 1,977, `paper` 1,050, `biological` 985, `battery` 945, `cardboard` 891, `plastic` 865, `white-glass` 775, `metal` 769, `trash` 697, `green-glass` 629, `brown-glass` 607.
- `archive (2).zip`: One directory tree contains `TRAIN/O` 12,565, `TRAIN/R` 9,999, `TEST/O` 1,401, and `TEST/R` 1,112. The other tree repeats those 25,077 files byte for byte. `O` means organic and `R` recyclable. Selection used only individually verified images from `DATASET/TRAIN` in the first tree.

An archive-wide SHA-256 audit confirmed **33,358 exact duplicate groups**, **34,072 redundant entries**, and **8,630 groups spanning ZIPs**. The redundant count is the number of entries beyond one per unique hash. The 25,077 mirror copies are included in that count. This audit measured exact equality. It did not count resized variants as visual matches.

## Visual review

Reviewed 764 distinct candidates from source contact sheets, including clothing, trash, and mixed recyclables. The selection recorded 221 proposals before image validation and deduplication. Only visible discarded or reusable plastic material and organic leftovers or visibly spoilt food were selected. Intact garments, fresh produce, intact retail stock photos, ambiguous or mixed material, and unrelated categories were excluded. A pile of unmistakable plastic bottles from `R` was individually approved; `R` was never mapped as a class.

No reviewed archive photo was approved as **textile offcut** or **wood waste**. The source has no dedicated wood class. The clothing candidates depict largely intact garments, which would give the model the wrong examples for production offcuts. Existing sample photos were kept outside the training dataset. The sources still skew toward household waste and contain stock-photo backgrounds and watermarks.

## Final splits

| Class | Train | Validation | Test | Total |
|---|---:|---:|---:|---:|
| Textile | 0 | 0 | 0 | 0 |
| Wood | 0 | 0 | 0 | 0 |
| Plastic | 86 | 18 | 18 | 122 |
| Organic | 59 | 13 | 12 | 84 |
| **Total** | **145** | **31** | **30** | **206** |

The first pass found nine redundant exact copies and zero corrupt images among the 221 reviewed proposals. The strict visual hash found zero pairs at distance 10. A second visual pass inspected ten pairs at distances up to 28. Six pairs looked like duplicate crops or alternate views, so seven source files were excluded, including one of the nine exact copies. The final pass omitted the remaining eight exact copies and retained 206 unique files. The decisions are recorded in `raw/phase26-visual-exclusions.json`.

All 12 class folders exist. All 206 output images decoded successfully, matched their source hashes, and had distinct SHA-256 hashes across the three splits. Images outside the curated subset were checked at the ZIP level during extraction, with no archive integrity failures. They were not individually decoded or assigned a target class.

## Readiness for Phase 4

**The four-class dataset is not ready for fine-tuning.** Textile and wood are empty. Plastic and organic can support a small pipeline check, but 18 and 12 test images respectively are too few for a strong estimate of field performance. Source backgrounds and the absence of representative MSME photos also limit what those splits can show.

Next, collect roughly 100 distinct examples per missing class from several producers. For textile, use actual offcuts and remnants across fabrics and colors. For wood, use real sawdust, shavings, and cutoffs across workshops and wood types. Save them in separate reviewed folders under `raw/`, add their accepted paths to the selection, and rebuild into a fresh output. Keep photos of the same material batch together when assigning splits, or retain one representative per batch. Add real MSME plastic and organic examples to reduce the household-photo bias.

## Reproduce

The approved file-to-class mapping is `raw/phase26-selection.json`. The full review ledger is `raw/phase26-review.json`, with `null` for candidates not approved. Both are local and ignored by Git. The split uses seed 42 and a per-class 70/15/15 allocation with whole-image rounding. To rebuild without replacing the current dataset, run from `ai/`:

```powershell
.\.venv\Scripts\python.exe .\scripts\prepare_dataset.py --selection .\datasets\raw\phase26-selection.json --near-distance 10 --seed 42 --output .\datasets\materials-rebuild
```

`materials/manifest.json` records source paths, target labels, dispositions, and the output path of each retained file. `materials/report.json` records the split counts, invalid candidates, and duplicate decisions. The visual check uses a 128-bit directional image hash with rotation comparisons and a distance threshold of 10. Similar crops or different views can still evade it.

The pre-exclusion review split is stored locally under `materials-review/` for audit only. Use `materials/` for the final Phase 2.6 output.
