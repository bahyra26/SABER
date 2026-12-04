# Phase 7.2 visual-condition benchmark

The Phase 7.1 snapshot supplied 295 images tagged by agents. The benchmark tests agreement with those proposals. It has zero independently human-verified reference annotations and remains a local experiment.

## Dataset and reproducibility

The audit matched the canonical index and all four agent CSV hashes to the recorded manifest, matched each row to its source and agent decision, and hashed and decoded all 295 images. The original split has 206 train, 45 validation and 44 test images across 209 known groups. No exact ID or known near-image, capture, earlier split or related-view group crosses partitions. Producer lot metadata remains incomplete.

The benchmark covers 66 textile, 75 wood, 73 plastic and 81 organic images from five archive sources. Seventeen images carry prior production-waste provenance, all wood. The rest include finished products, generic materials and images without confirmed domains. Image rights remain uncleared for commercial use. [Phase 7.1 source and duplicate audit](PHASE71_CONDITION_DATASET_EXPANSION.md) · [Phase 7.2 dataset audit](../experiments/condition-classifier-phase72-weak-v1/dataset_audit.json)

| Experimental label | Train positive / negative | Validation positive / negative | Test positive / negative | Total masked |
|---|---:|---:|---:|---:|
| Suspected mold | 8 / 149 | 2 / 36 | 3 / 35 | 62 |
| Discoloration | 55 / 109 | 9 / 27 | 7 / 27 | 61 |
| Visible decay | 7 / 46 | 3 / 3 | 3 / 10 | 223 |
| Physical damage | 16 / 80 | 5 / 16 | 5 / 23 | 150 |

Every supported condition has at least five train and two validation and test groups per state, with at least two archive sources per state across the snapshot. Visible stains have six positives in one group. Visible dirt has 23 positives in six groups and zero positive validation images. Wet appearance has zero positives. Training excludes all three. Masked targets include uncertain, not observable, not reviewed and unknown states.

## Model and results

The model is MobileNetV3-Small initialized with TorchVision ImageNet-1K V1 weights and a four-logit classification head. Independent sigmoid scores allow multiple conditions for one image. The training loader uses RGB aspect-fit padding at 224 px, ImageNet normalization and random horizontal flips. Validation and test use deterministic preprocessing without flips. Masked BCE applies train-set positive weights for imbalanced conditions. AdamW uses learning rate 0.0003, batch 16, seed 42, up to 30 epochs and patience 7. Checkpoint selection uses minimum validation masked BCE. Per-label thresholds maximize F1 on validation and stay fixed for the held-out test.

The run used an NVIDIA GeForce RTX 4050 Laptop GPU with 6,141 MiB VRAM, driver 591.62, PyTorch 2.14.1+cu130 and TorchVision 0.29.1+cu130. Early stopping ended training at epoch 18. Epoch 11 yielded the lowest validation loss, 0.25130, with training loss 0.02281. By epoch 18, training loss was 0.02936 and validation loss was 0.35852. The widening gap suggests overfitting. [Checkpoint](../experiments/condition-classifier-phase72-weak-v1/best.pt) · [Configuration](../experiments/condition-classifier-phase72-weak-v1/config.json) · [Training history](../experiments/condition-classifier-phase72-weak-v1/loss.csv)

| Condition | Threshold | Precision | Recall | F1 | Positive / negative | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|
| Suspected mold | 0.1805 | 0.500 | 1.000 | 0.667 | 3 / 35 | 3 | 0 |
| Discoloration | 0.7297 | 0.500 | 0.571 | 0.533 | 7 / 27 | 4 | 3 |
| Visible decay | 0.6555 | 1.000 | 0.667 | 0.800 | 3 / 10 | 0 | 1 |
| Physical damage | 0.8493 | 0.000 | 0.000 | 0.000 | 5 / 23 | 2 | 5 |

Macro F1 and micro F1 were both **0.500** against the agent labels. Across the 44 test images, 113 condition decisions had binary references. The model matched 9 positives and 86 negatives, with 9 false positives and 9 false negatives. The remaining 63 condition decisions were masked. Precision-recall curves, thresholds, image IDs and raw test scores are in the evaluation JSON. The curves for suspected mold and decay each contain only three positive references. CUDA batch-one forward and sigmoid latency over 44 preprocessed device-resident images had a 16.86 ms median and 26.42 ms p95 after ten warmups. Decode, resize, device transfer and browser runtime are outside that timing. [Held-out metrics, curves and predictions](../experiments/condition-classifier-phase72-weak-v1/test_metrics.json)

## Material coverage and model errors

A category-only baseline used per-material positive frequencies from train, with thresholds fit on validation. It reached macro F1 0.514 and micro F1 0.529 on the same references. Its F1 exceeded the image model for discoloration (0.700 vs 0.533) and damage (0.556 vs 0.000). The image model did better for suspected mold (0.667 vs 0.400) and decay (0.800 vs 0.400). The result demonstrates how much signal the category alone can supply. It does not isolate what the image model learned.

| Material | Conditions with enough train and validation support for local experimental output | Held-out limits |
|---|---|---|
| Organic | Suspected mold, discoloration, visible decay | All positive mold and decay references are organic. Each has three held-out positives. |
| Plastic | Discoloration, physical damage | Zero positive discoloration references and 0/4 recalled damage positives. |
| Wood | Discoloration | Zero positive discoloration references. Damage has no positive validation group. |
| Textile | None | No condition meets the minimum coverage in both train and validation. |

The local gate requires at least two train and one validation groups per state for each material-condition pair. Other pairs return `not_assessed` in the diagnostic output. Visible stains, visible dirt and wet appearance have no model head and are also unassessed. Raw scores in the metrics file are retained for analysis across all held-out rows. Even within the gate, plastic damage and wood/plastic discoloration are unproven.

- Suspected mold false positives included an orange (`b3ff25a199a9`, score 0.244), an intact pumpkin (`9d9e396d806a`, score 0.189) and a pile of mixed squash (`7269697e3237`, score 0.203). The squash photo has partly obscured surfaces and merits rereview.
- Discoloration triggered on the orange and a crushed green bottle. Both show strong inherent color. The model missed discoloration and visible decay on peppers with visible deterioration (`ca4a86264e54`). Several peppers in that crowded image appear intact while others show dark and collapsed areas.
- Physical damage missed two grouped views of crushed green bottles and a board with long splits (`37b769868940`, score 0.008). It flagged molded anchor slots (`61cb65bf6a7a`, score 0.890) and a wood strip with protruding nails (`953abafcd4cc`, score 0.898) as damage. These examples show confusion between intended geometry, attached hardware and structural defects.

Keep these test cases frozen. Resolve disputed agent references in a new annotation version and retain the original test metrics.

## Independent human review

1. Give one CSV to each reviewer. Both cover H001 to H032 and start blank. Keep each reviewer’s completed file and the agent scores out of the other reviewer’s first pass. Open the photo gallery locally and click a thumbnail to see the original. Match the H identifier and SHA-256 image ID to the CSV. [Reviewer A](../annotations/phase72-v1/reviewer-a.csv) · [Reviewer B](../annotations/phase72-v1/reviewer-b.csv) · [Local photo gallery](../annotations/phase72-v1/photos.html)
2. Keep identifiers and source columns as provided. Set a consistent, distinct `annotator_id` per reviewer, `annotator_type=human`, and a timezone-aware `reviewed_at` such as `2026-12-04T09:00:00+07:00`. Record the dominant material category, observable condition states, and evidence in `review_notes`. Use `present`, `absent`, `uncertain`, or `not_observable` for a reviewed condition. Leave unreviewed cells as `not_reviewed`. Mark the row `reviewed`, `needs_review`, or `excluded`. Record repeated physical lots with a source-qualified `related_group`. [Condition definitions](PHASE7_VISUAL_CONDITION_CLASSIFIER.md#taxonomy)
3. Save both files as UTF-8 CSV with their headers. Import both to a new output folder. The importer validates queue IDs, source fields, condition vocabulary and reviewer identities. It reports percent agreement and Cohen’s kappa per condition over completed pairs, including a separate binary-only view. Undefined rates stay null.
4. Give disputes to a third reviewer via `adjudicator.csv` and `disagreements.json`. The adjudicator uses a distinct ID and `annotator_type=adjudicator`. For disputes involving exclusion, ask the original reviewers to inspect the source and supply corrected copies where warranted. Unresolved differences stay masked. Rerun import with `--adjudication <completed.csv>` and a fresh output folder. The importer saves paired resolved observations and runs the existing human training gate when paired data exists.

Both CSVs are still blank. A dry import verified the pending status and reported no agreement metrics or human-verified samples. This 32-image batch comes from the existing candidate pool. Its main purpose is to check annotation consistency. Plan a separately sourced MSME holdout to measure independent model performance. [Pending review audit](../annotations/phase72-v1/pending-import/agreement.json)

Run from the repository root in PowerShell. The selection of parameters and thresholds precedes test scoring. Repeat the recorded run using a fresh directory.

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
$run = 'ai/experiments/condition-classifier-phase72-weak-repeat'
& $python ai/scripts/run_weak_condition_benchmark.py train --run $run --device auto
& $python ai/scripts/run_weak_condition_benchmark.py evaluate --run $run --device auto
$review = 'ai/annotations/phase72-v1'
& $python ai/scripts/review_condition_batch.py import --reviewers "$review/reviewer-a.csv" "$review/reviewer-b.csv" --output "$review/first-completed-import"
```

`--device cpu` is available for both benchmark commands. The TorchVision pretrained checkpoint can populate the PyTorch cache on the first run.

## Before Phase 7.3 and ONNX export

Complete independent review on H001 to H032 and inspect agreement before promoting observations. Prioritize matched positives and negatives within each material, including sound wood with holes or cut edges and damaged wood with clear splits, then repeat for intact and deformed plastic. Gather producer and lot identifiers for an independent human-labeled holdout. Verify image rights before distribution. A future benchmark should beat the category-only baseline and meet agreed per-material recall and false-positive targets on that holdout. Then freeze preprocessing, output order, score thresholds and abstention behavior for PyTorch, ONNX Runtime and browser parity checks. These Phase 7.2 scores do not support exporting a condition model for production use.
