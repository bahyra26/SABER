# Phase 7.3 condition-model recovery

The recovery cycle focused training on physical damage in plastic and wood. The expanded dataset has agent-proposed labels. Human verification and deployment acceptance remain pending. The material-classification model and its browser ONNX integration continue independently.

## Phase 7.2 failure analysis

The checkpoint hash matches the original evaluation artifact. The four-head model scored macro F1 0.500 against the agent references, below the material-only baseline of 0.514. The damage threshold was 0.8493, chosen by validation F1. Every positive damage example fell below it on the old test. Some false positives, including molded anchor slots and a board with nails, scored higher than all of those positives. Lowering the threshold would leave ranking errors, and the old test cannot be used to choose a replacement threshold.

The data gave the model few examples that distinguish unwanted damage from intended geometry. The old validation positives for damage were all plastic. Two missed crushed-bottle images belonged to a single related group, and the split board was the only positive wood image in the old test. Negative controls need to include drilled holes, regular cut ends, and intact bottles of similar shape and material. All growth-like and decay positives were organic. Intact-looking orange and pumpkin triggered the mold head. The associated raw scores were 0.244 and 0.189, above the 0.1805 validation threshold. Some fruit scenes contain multiple targets and warrant independent review.

Masked labels removed 16 of 44 old test decisions for damage and 31 for decay. Rare states were also clustered by capture and source. Category alone gave higher F1 for damage and discoloration than the image model. This is evidence of a dataset shortcut, while the model’s actual reliance on category versus texture remains unresolved.

The model resized images to 224 pixels with aspect-fit padding. The old split-board miss retained its square 224 × 224 content area. An intact strip with nails was reduced to 224 × 106 content pixels, and a missed green bottle to 224 × 168. The full scene stays visible, but thin defects can lose detail, and background and object scale can dominate. No preprocessing mismatch was found between validation and test. Training used horizontal flips and inverse-frequency positive weights. Flips preserve the condition’s semantics but cannot add new defect forms or capture settings. Validation loss rose from 0.25130 at epoch 11 to 0.35852 by epoch 18. This supports overfitting. The data and threshold evidence justify a focused new dataset first. There was no controlled evidence that another backbone or more epochs would solve the error patterns. [Phase 7.2 report](PHASE72_CONDITION_BENCHMARK.md)

## Targeted reviews and split

Two source-stratified batches screened 224 previously unreviewed images. The first covered plastic, wood, textile, organic and mixed candidates. The second focused on plastic and wood. Prior sheets and known near-image matches were skipped during sampling. Agent observations prioritized crushed bottles, broken plastic, split and splintered boards, intact manufactured controls, uncertain fabric cuts, recognizable organic decay and intact naturally dark produce. There are 156 detailed records, including 147 usable candidates, seven exclusions and two deferred records. A further 68 screened photos were left without a detailed annotation. The agent excluded visible alternate crops and repeated stock images that had passed the hash filter. Source and license fields are preserved. 36,385 indexed candidates remain visually unreviewed.

| Material | New usable images | Notable additions |
|---|---:|---|
| Plastic | 58 | 13 positive damage images, including collapsed bottles and a broken collar |
| Wood | 39 | 4 positive damage images, including a fractured end and exposed splinters |
| Textile | 20 | Visible intact controls and uncertain fraying. Zero new definite damage positives. |
| Organic | 30 | Decay and discoloration examples plus intact dark-green produce and intact fruit controls |

| New conditions | Present | Absent | Uncertain | Not observable |
|---|---:|---:|---:|---:|
| Physical damage | 17 | 66 | 18 | 46 |
| Suspected mold | 1 | 132 | 14 | 0 |
| Discoloration | 14 | 93 | 40 | 0 |
| Visible decay | 3 | 44 | 9 | 91 |

The benchmark manifest combines 147 new usable records with 251 prior development records. All 44 old test images and their known groups stay outside the new experiment. The new test uses only groups entirely absent from the old snapshot and reserves new plastic and wood positives and intact controls before training. Exact IDs, prior near-image and split groups, capture groups and manually identified related views are kept together. The new test includes 11 groups across four sources. Wood damage positives remain confined to FWNet. Source rights remain uncleared for commercial use and capture or lot boundaries are incomplete.

| Split | Manifest records | Damage positives | Damage negatives | Masked for damage |
|---|---:|---:|---:|---:|
| Train | 337 | 26 | 138 | 173 |
| Validation | 50 | 7 | 18 | 25 |
| New test | 11 | 5 | 6 | 0 |

The experimental gate required at least 12 new positive groups outside every old partition, at least three in each focus material, and at least two positive and negative test groups in each. Nine new plastic groups and three new wood groups met the gate. This supports one focused damage experiment. Additional organic observations and textile negatives stay in the manifest for review. They did not justify recovery training for the other conditions. [Recovery counts and support](../datasets/conditions-phase73-v1/recovery_audit.json) · [Versioned manifest](../datasets/conditions-phase73-v1/experimental.json) · [First agent review](../annotations/phase73-v1/targeted-a/agent_observations.csv) · [Second agent review](../annotations/phase73-v1/targeted-b/agent_observations.csv)

## Model and acceptance criteria

The experiment uses the same pretrained MobileNetV3-Small backbone with a single sigmoid damage head. The train loader masks unresolved labels, uses inverse-frequency positive weighting and applies horizontal flips. AdamW uses learning rate 0.0003, batch 16, seed 42, a cap of 30 epochs and patience seven. Checkpoint selection uses validation masked BCE. The damage threshold is chosen using validation F1. Keeping the backbone and preprocessing fixed limits the number of changed factors. The main changes are targeted sampling and the single damage head.

The old checkpoint uses its frozen Phase 7.2 threshold on the new holdout. The category-only comparator uses material-specific positive frequencies from the new train split and the prevalence-only comparator uses the global train rate. Both baseline thresholds are selected on new validation data. Report the three comparisons on the same new 11-image test. The earlier 44-image benchmark stays a historical regression reference.

The experimental acceptance check looks for a clear improvement over all three comparators, usable recall with manageable false positives in both materials, and sufficient independent positive and negative examples per material. Production additionally requires human labels, adequate producer and capture diversity, rights clearance and an external holdout. A small agent-labeled set cannot satisfy those production requirements.

## Results on the new holdout

The RTX 4050 Laptop GPU completed ten epochs. Validation BCE was lowest at epoch 3 (0.39552) and rose to 0.86114 by epoch 10. The selected checkpoint used a damage threshold of 0.6120 from validation. The comparison below uses the same 11 photos and five positive agent references for every method.

| Method | Precision | Recall | F1 | TP | FP | FN | TN |
|---|---:|---:|---:|---:|---:|---:|---:|
| Phase 7.3 focused model | 1.000 | 0.200 | 0.333 | 1 | 0 | 4 | 6 |
| Phase 7.2 frozen model and threshold | 1.000 | 0.400 | 0.571 | 2 | 0 | 3 | 6 |
| Material-only baseline | 0.455 | 1.000 | 0.625 | 5 | 6 | 0 | 0 |
| Prevalence-only baseline | 0.455 | 1.000 | 0.625 | 5 | 6 | 0 | 0 |

The two simple baselines flagged every holdout photo at their validation-selected thresholds. Their F1 depends heavily on the positive-rich test composition. The focused model recalled one of three damaged plastic examples and zero of two damaged wood examples, with no false positives among the six negatives. It missed a deformed clear bottle, a pile with visibly crushed bottles, a splintered fragment photograph and a block with a jagged split end. The new data expansion cleared the training gate, but the trained model missed more positives than the frozen model on the same test. The old 44-image test scored damage F1 0.000 with Phase 7.2. Keep that historical result separate from the new table.

GPU model forward and sigmoid took a median of 20.30 ms and p95 of 21.73 ms across the 11 device-resident inputs after ten warmups. This scope excludes preprocessing, transfers and browser runtime. Every condition except damage is outside the new model. Plastic and wood have local experimental damage coverage only. Damage in textile or organic is unassessed.

The model fails the acceptance gate. It remains a local research checkpoint with condition inference disabled. [Checkpoint](../experiments/condition-classifier-phase73-damage-v1/best.pt) · [Training history](../experiments/condition-classifier-phase73-damage-v1/loss.csv) · [Per-image test output](../experiments/condition-classifier-phase73-damage-v1/test_metrics.json) · [Same-holdout comparison](../experiments/condition-classifier-phase73-damage-v1/comparison.json)

## Human verification

The H001–H032 reviewer sheets are still blank. The existing importer was rerun and found zero completed pairs, zero resolved observations and no agreement estimate. Give each reviewer a separate CSV and the local gallery, and have them write condition and evidence fields independently. Import both completed CSVs, review disputes with a distinct adjudicator where warranted and preserve immutable provenance. The recovery proposals remain separate from the human workflow. [Review instructions](PHASE72_CONDITION_BENCHMARK.md#independent-human-review) · [Current import status](../annotations/phase73-v1/human-review-status/agreement.json)

## Hybrid condition assessment contract

The contract adds a list of observations, each with a seller report, human reviewer, or future model as its required provenance. Preserve contradictory observations so downstream review can resolve them. Model observations require model version, photo ID, provider and time. Each observation carries a state such as `observed`, `not_observed`, `unknown`, `not_observable`, or `not_assessed`. An unsupported model output uses `not_assessed`. A missing observation is carried in `missingConditions`; it supplies no evidence of an undamaged material.

An input can carry `modelAvailability: "not_run"` with only seller and human observations, or an empty observation list. The separate assessment records missing labels and whether manual review is required, with reason codes such as missing information or conflicting observations. Suitability can consume this contract independently of a condition checkpoint. The contract adds types only and leaves inference inactive. [TypeScript contract](../../src/lib/ai/material-condition.ts)

Phase 8 can proceed independently using seller reports and human observations, with missing evidence surfaced explicitly. Continue condition research after the two human reviews and with new producer lots for clear wood fractures and damaged textile. Bigger independent test coverage and stronger matched controls are higher priorities than changing the training schedule. Phase 8 and condition ONNX export were outside this cycle.

## Reproduce

Use the existing Windows virtual environment and a fresh output directory for reproduction. The script reads the two saved proposal CSVs and their original templates.

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
$dataset = 'ai/datasets/conditions-phase73-repeat'
$run = 'ai/experiments/condition-classifier-phase73-damage-repeat'
& $python ai/scripts/recover_condition_model.py build --dataset $dataset
& $python ai/scripts/recover_condition_model.py train --dataset $dataset --run $run --device auto
& $python ai/scripts/recover_condition_model.py evaluate --dataset $dataset --run $run --device auto
```
