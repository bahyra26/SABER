# SisaJadi AI â€” Compact Dataset Acquisition & Quality Audit Report

**Audit Date:** 2026-12-06
**Workspace:** `C:\Users\Rayyan\Documents\projects\SISAJADI\ai`
**Pipeline Scripts:** `ai/scripts/storage_budget.py`, `ai/scripts/build_benchmark_protection.py`, `ai/scripts/acquire_compact_datasets.py`, `ai/scripts/audit_and_build_manifests.py`, `ai/scripts/test_compact_dataset_acquisition.py`

> **Critical Safety Boundary:** Visual inspection of a photograph **never proves the absence of hazardous chemical, biological, infectious, sharp-object, or B3 contamination**. Acquired and reused datasets support offline visual triage and model benchmarking only; mandatory seller declarations, chemical/storage history checks, and human moderation gates remain required.

---

## 1. Executive Summary & Storage Budget Compliance

This acquisition cycle organized existing datasets in place and selectively acquired compact, deduplicated subsets across SisaJadi's four separated modeling objectives while remaining far below the strict **5,000,000,000-byte (5 GB)** additional disk usage ceiling and the **4,000,000,000-byte (4 GB)** permanent storage target.

| Storage Metric | Bytes | MiB / GB Equivalent | Budget / Limit | Status |
| --- | ---: | ---: | ---: | --- |
| Baseline Tracked `ai/` Size (`snapshots before acquisition`) | 19,759,397,608 | 18.40 GiB | Immutable baseline | Preserved |
| Baseline `ai/datasets/` Size | 11,173,364,929 | 10.41 GiB | Immutable baseline | Preserved |
| Total Bytes Downloaded (HTTP metadata, CSV streams, selected JPEGs) | 2,051,080,676 | 1.91 GiB | â€” | Streamed / Selective |
| Total Bytes Extracted (streamed from local `recybat24.tar.gz`) | 109,809,688 | 104.72 MiB | Reused local archive | Zero redundant extract |
| Total Newly Processed Image Payload | 373,959,641 | 356.64 MiB | â€” | Proportioned JPEGs |
| Temporary Scratch Cleaned (`quarantine/.tmp`) | 163,062,109 | 155.51 MiB | 1,000,000,000 B reserve | 0 bytes remaining in `.tmp` |
| **Peak Additional Disk Usage** | **777,612,124** | **741.59 MiB** | **5,000,000,000 B (5 GB)** | **PASS (15.55% of cap)** |
| **Final Permanent Additional Disk Usage** | **422,294,728** | **402.72 MiB** | **4,000,000,000 B target** | **PASS (10.56% of target)** |

### Tier Budget Allocation vs. Actual Processed Usage

| Priority Tier | Objective | Max Allocation | Processed Bytes | Tier Utilization |
| --- | --- | ---: | ---: | ---: |
| P0 | Visible Hazard Screening (`<= 1,280 px`) | 1,500,000,000 B (1.5 GB) | 174,378,287 B | 11.63% |
| P0 | Unknown / OOD Screening (`<= 640 px`) | 1,000,000,000 B (1.0 GB) | 157,588,776 B | 15.76% |
| P1 | Material Condition Assessment (`<= 640 px`) | 800,000,000 B (800 MB) | 30,356,604 B | 3.79% |
| P1 | Material Classification (`<= 640 px`) | 700,000,000 B (700 MB) | 11,635,974 B | 1.66% |

*(Difference between `final_additional_bytes` 422,294,728 B and `total_processed_bytes` 373,959,641 B is accounted for by metadata JSONs, COCO annotation files, CSV manifests, review queues, and benchmark protection ledgers.)*

---

## 2. Step 1 Audit: Existing Local Datasets & Gaps Preserved

All pre-existing raw archives (`archive.zip`, `archive (1).zip`, `archive (2).zip`, `fwnet-wood`, `realwaste.zip`, `recybat24.tar.gz`, `medical-waste-4-rgb`), frozen datasets, evaluation logs, and ONNX exports were verified intact via SHA-256 checksums (`ai/datasets/manifests/.baseline_storage_snapshot.json`):

1. **Five Supported Material Classes (`ai/datasets/materials-five-expanded-v2`, 3,133 images):**
   - `organic`: 472 (377 train / 48 val / 47 test)
   - `paper`: 928 (688 train / 120 val / 120 test)
   - `plastic`: 574 (457 train / 59 val / 58 test)
   - `textile`: 779 (593 train / 93 val / 93 test)
   - `wood`: 380 (310 train / 35 val / 35 test)
   - **Verified Gaps:** Heavy consumer/finished-product skew (`875` finished products vs. `154` production waste examples, all `wood`); mixed unverified commercial rights; active model `material-classifier-five-v2` achieves 96.60% internal holdout accuracy but still fails on unfamiliar/production lots and cannot detect OOD or hazardous waste reliably on confidence alone.
2. **Visual Safety Screening Baseline (`ai/datasets/safety-screening-v1`, 2,819 total; 1,751 non-material reused in inventory):**
   - Reused in place for non-material splits: `battery_review` (629), `medical_review` (532), `unsupported_review` (590). (Its 1,068 `material_candidate` images duplicate `materials-five-expanded-v2` and were omitted from redundant inventory rows.)
   - **Verified Gaps:** Unpromoted due to missing commercial rights clearance, single-lab background confounding in `Medical Waste 4.0`, and missed footwear OOD examples (`457c8071...` predicted material_candidate at 0.878; `acc83caf...` predicted material_candidate at 0.975).
3. **Material Condition Recovery (`ai/datasets/conditions-phase73-v1`, 398 records; `conditions-phase71-v1` 44-image holdout):**
   - Reused in place (`train: 337`, `val: 50`, `test: 11`). Remains experimental with agent-proposed labels and zero human specialist ground truth.
4. **Already-Available Raw Archive Discovery:**
   - `ai/datasets/raw/recybat24.tar.gz` (`262,839,713` bytes, MD5 `c5d716dd4ebca52c98c8bdbb860e6498`) was already cached locally and verified against Zenodo record `15232653` (`CC-BY-4.0`), saving 262.8 MB of redundant download while skipping the 2.62 GB pre-augmented `recybat24_aug.tar.gz`.

---

## 3. Unified Dataset Inventory by Separated Objective

A total of **9,936** images are tracked cleanly across **4 strictly separated objectives** (`4,654` newly acquired/processed + `5,282` reused canonical images):

| Objective | Total Images | Train | Val | Test | Newly Acquired | Reused | Deployment Rights Cleared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1. `material_classification` | 3,343 | 2,572 | 389 | 382 | 210 | 3,133 | 90 (SorTex remnants; pending human check) |
| 2. `unknown_object_screening` | 2,800 | 1,958 | 421 | 421 | 2,210 | 590 | 1,945 (SorTex + OID OOD) |
| 3. `visible_hazard_screening` | 2,755 | 1,747 | 534 | 474 | 1,594 | 1,161 | 1,558 (RecyBat24 + OID Med + HAZMAT13) |
| 4. `material_condition_assessment` | 1,038 | 785 | 146 | 107 | 640 | 398 | 640 (Fresh/Rotten Fruits raw) |
| **Total Unified Inventory** | **9,936** | **7,062** | **1,490** | **1,384** | **4,654** | **5,282** | **4,233 (raw image license cleared; pending human QC)** |

### Detailed Per-Dataset Acquisition Breakdown

| Dataset ID | Objective | Acquisition Status | Total | Train / Val / Test | Resolution & Format | Notes |
| --- | --- | --- | ---: | --- | --- | --- |
| `recybat24` | `visible_hazard_screening` | `downloaded_local_tar_subset` (reused tar) | 1,200 | 841 / 177 / 182 | `<= 1,280 px` (native `640x640`), COCO bbox+RLE | 400 `cylindric`, 400 `pouch`, 400 `prismatic` across battery units |
| `openimages_v7_medical` | `visible_hazard_screening` | `downloaded_selective` | 319 | 223 / 48 / 48 | `<= 1,280 px`, COCO bbox (`min_box >= 4 px`) | 300 `Medical equipment`, 17 `Syringe`, 2 co-occurring |
| `hazmat13_symbols` | `visible_hazard_screening` | `downloaded_selective` | 39 | 27 / 6 / 6 | `<= 1,280 px`, 13 placard classes | Real photos at 50/100/150 cm; grouped by `sign_01..13` |
| `taco_hazard` | `visible_hazard_screening` | `downloaded_selective` | 36 | 24 / 7 / 5 | `<= 1,280 px`, COCO bbox+polygon | Battery (2), Broken glass/Aerosol/Blister/Gloves (34) |
| `safety_screening_v1` (haz) | `visible_hazard_screening` | `reused_existing` | 1,161 | 632 / 296 / 233 | Existing in-place | 629 `battery_review` + 532 `medical_review` |
| `medbin` (`uob-ylti8`) | `visible_hazard_screening` | **`failed_auth_required`** | 0 | 0 / 0 / 0 | â€” | API HTTP `401` / web HTTP `403`; requires `ROBOFLOW_API_KEY` |
| `ghs_hazard` (`aiml-0umix`) | `visible_hazard_screening` | **`failed_auth_required`** | 0 | 0 / 0 / 0 | â€” | API HTTP `401` / Universe JS/auth gate; requires `ROBOFLOW_API_KEY` |
| `sortex_ood` | `unknown_object_screening` | `downloaded_selective` | 750 | 527 / 112 / 111 | `<= 640 px`, YOLO->COCO bbox | Deduplicated 1,882 -> 989 canonical stems first; 336 `footwear`, 414 composite/other |
| `openimages_v7_ood` | `unknown_object_screening` | `downloaded_selective` | 1,195 | 837 / 179 / 179 | `<= 640 px`, COCO bbox | Footwear 239, Electronics 208, Bags 200, Ceramics 189, Mixed 180, Toys 179 |
| `taco_ood` | `unknown_object_screening` | `downloaded_selective` | 265 | 184 / 40 / 41 | `<= 640 px`, COCO bbox+polygon | Footwear 6 + glass/metal/mixed litter 259 |
| `safety_screening_v1` (ood) | `unknown_object_screening` | `reused_existing` | 590 | 410 / 90 / 90 | Existing in-place | Preserved `unsupported_review` split |
| `fresh_rotten_fruits_bdd69gyhv8` | `material_condition_assessment` | `downloaded_selective_mirror` | 640 | 448 / 96 / 96 | `<= 640 px`, image label | Balanced 8 fruits x 40 fresh (320) / 40 rotten (320); **decay != chemical contamination** |
| `conditions_phase73_v1` | `material_condition_assessment` | `reused_existing` | 398 | 337 / 50 / 11 | Existing in-place | Agent-proposed condition recovery set |
| `sortex_textile_remnants` | `material_classification` | `downloaded_selective` | 90 | 63 / 14 / 13 | `<= 640 px`, YOLO->COCO bbox | Session-disjoint municipal textile remnants; pending human UMKM check |
| `fwnet_workshop_candidates` | `material_classification` | `reused_local_unreviewed` | 120 | 84 / 20 / 16 | `<= 640 px`, folder label | 80 workshop `wood` (`Scraps`/`Biomass`), 40 `plastic`; pending human review |
| `materials_five_expanded_v2` | `material_classification` | `reused_existing` | 3,133 | 2,425 / 355 / 353 | Existing in-place | Unchanged active dev 5-class benchmark |

---

## 4. Failed Downloads & Constraints Respected

- **MedBin (`https://universe.roboflow.com/uob-ylti8/medbin_dataset`):** Probed read-only; API returned `HTTP 401 Unauthorized` and web returned `HTTP 403 Forbidden` because `ROBOFLOW_API_KEY` is not set. Skipped cleanly without bypassing auth or anti-bot protections. **Mitigation applied:** Acquired 319 Open Images V7 `Medical equipment` + `Syringe` images (`CC-BY-2.0`) and 36 TACO hazard images, while retaining 532 local `Medical Waste 4.0` images in place.
- **GHS Hazard (`https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy`):** Probed read-only; API returned `HTTP 401 Unauthorized` without `ROBOFLOW_API_KEY`. Skipped cleanly without scraping JS/auth flows. **Mitigation applied:** Acquired 39 real multi-distance hazard placard images from `mrl-amrl/HAZMAT13` (`MIT` license).

---

## 5. Quality Audit, Deduplication & Benchmark Protection

- **Image & Annotation Integrity:** Every processed JPEG decoded via `Pillow`, obeyed proportional downscaling without upscaling (`<= 1,280 px` for `visible_hazard_screening`, `<= 640 px` for all others), and retained positive in-bounds COCO bboxes. During staging, 5 Open Images OOD candidate downloads failed validation/decoding and were excluded.
- **Roboflow Variant Deduplication:** Pre-augmented `.rf.<hash>` variants were eliminated **before download** in SorTex (reducing 1,882 files to 989 canonical base stems) and skipped in RecyBat24 (`recybat24_aug.tar.gz` excluded).
- **Near-Duplicate & Studio Chaining Control:** An initial whole-image dHash pass flagged `58,407` spurious pairs on `RecyBat24` because its white light-box backdrop dominated peripheral gradients. Switching `RecyBat24` near-duplicate hashing to its COCO battery bounding-box crop (`distance <= 8`) while keeping explicit unit grouping reduced false background chaining to **29 total LSH links across 16 groups** globally across all 4 objectives with **zero exact duplicates** remaining.
- **Benchmark & Failure-Case Leakage Protection:** `ai/datasets/benchmarks/protected_benchmarks_manifest.json` indexes **1,471** immutable held-out validation/test images and **67** documented failure cases (`failure_cases_registry.json`), explicitly including both missed OOD shoe cases (`457c80710f1baea7a8e6e0418c15b13e8d8491ecedcaf49e5f0a94c3f13aed4b` and `acc83caf672b9d7a4454368b3b1306449e68941bd13f032bb346ce725d855f0c`) and 12 V2 test errors. During FWNet extraction, **8** candidate files matching protected benchmarks were quarantined. Automated tests verify zero hash/group/near-duplicate leakage across `train`, `val`, and `test`.
- **Human Review Queue (`ai/datasets/manifests/human_review_queue.csv`):** Generated **1,886** unfabricated review rows (`604 P0-high`, `1,215 P1-medium`, `67 P0-benchmark-guard`) with `human_verified=false` and `reviewer_decision=pending` (or `holdout_locked` for historical failures).

---

## 6. Remaining Dataset Gaps & Training Readiness (By Objective)

No models were trained, exported, or activated in this task. Readiness differs strictly across the four separate objectives:

| Objective | Research / Internal Experimental Readiness | Deployment-Approved Readiness | Remaining Gaps |
| --- | --- | --- | --- |
| **1. Visible Hazard Screening** | **High** (2,755 images: RecyBat24 + Medical Waste 4.0 + OID Medical + TACO + HAZMAT13) | **Needs Human QC & Auth Sets** | Lacks authenticated **MedBin** surgical blades/scalpels/contaminated sharps (only 19 OID Syringes); lacks real UMKM drums/sacks bearing **GHS pictograms** (`ghs_hazard` gated); needs Indonesian industrial E-waste/B3 photos. |
| **2. Unknown / OOD Screening** | **High** (2,800 images across footwear, electronics, ceramics, toys, bags, scrap, mixed textiles) | **Close after Human QC** (1,945 open-licensed images: SorTex + OID OOD) | Still lacks Indonesian UMKM out-of-scope workshop tools/fixtures and real-world blurry upload OOD negatives. |
| **3. Material Condition Assessment** | **Moderate** (1,038 images: 640 balanced Fresh/Rotten Fruits + 398 Phase 7.3) | **Not Ready** | Fruit rot provides organic decay controls only; lacks human-verified condition annotations on real textile tears/mold, damp paper/cardboard, cracked plastic parts, and warped timber. Visible decay must never be labeled chemically contaminated. |
| **4. Material Classification** | **Moderate-High** (3,343 images; baseline `v2` unchanged) | **Not Ready (Mixed Rights)** | Newly added `sortex_textile_remnants` (90) and `fwnet_workshop_candidates` (120) are unverified by humans; still needs authentic Indonesian UMKM garment factory offcuts, wood sawmill/carpentry shavings, molding runners, and rights-cleared replacements for RealWaste/Kaggle archives. |
