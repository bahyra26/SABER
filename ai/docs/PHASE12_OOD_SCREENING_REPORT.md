# SABER AI Phase 12: unknown-object screening

The local research experiment completed actual GPU training and frozen evaluation. The application remains on its existing material classifier; the new candidate is not activated. OOD rejection does not establish chemical, biological, B3 or other material safety.

## Verified data and readiness

All 9,936 inventory image paths, hashes and decodes passed; 1,471 protected images and 139 model/checkpoint/annotation assets remain intact. CUDA/RTX 4050 is available. See DATASET_TRAINING_READINESS_REPORT.md for inventory corrections, licenses, exclusions and frozen references.

Inventory: material classification 3,343; OOD 2,800; visible hazard 2,755; condition 1,038. New/processed 4,654; reused 5,282. Image-rights flags: 4,233, not new human/legal clearance. Review queue 1,886; protected failures 67.

Binary experiment: train 3,742 (2,462 supported / 1,280 unsupported), validation 648 (367 / 281), test 575 (303 / 272), separate regression 61 (59 / 2). Withheld 1,117 ambiguous/conflicting/leaking scenes. All five supported categories are represented. Original source memberships remain frozen. All historical failures are excluded from training and tuning; two missed shoes are reported only as regression.

Local research eligibility passes. Deployment eligibility fails: 1,319 selected audit-flagged permissive-image candidates contain supported textile only, missing the other four supported categories, and human verification remains incomplete. No deployment-intended model was trained. Ultralytics pretrained weight/code AGPL licensing is audited separately from photo rights; no proprietary license clearance is claimed.

## Protocol and measured baselines

Positive class is unsupported/OOD. OOD false acceptance means unsupported images accepted; supported false rejection is the OOD-positive false-positive rate. Thresholds are selected only on original validation data: retain at least 95% nominal supported acceptance, then minimize unknown false acceptance. This is an ID-acceptance operating point; it is not OOD TPR95. The test set is never used for checkpoint/threshold selection. Existing protected validation images retain their intended development role; protected test and known failures remain excluded from tuning.

Existing screening V1, material maximum confidence, and top-1/top-2 margin are measured on identical selected images. Candidate architecture uses existing local ImageNet-pretrained YOLO26n with binary head. Measured baseline models have about 1.54M parameters and ~1.1 ms batch-amortized GPU inference per image. The candidate has 1,533,666 parameters, preserves the compatible transform/input path, and requires no weight download. This feasibility evidence and the existing export path support the initial YOLO choice; no architecture superiority claim is made.

Architecture audit correction: MobileNetV3-Small ImageNet weights were found in the existing torch cache. The initial training_config.json explanation incorrectly claimed no local alternative. That original record is preserved; architecture_audit.json corrects it. Training hyperparameters, data memberships and checkpoint/threshold selection were not changed. MobileNet is compared only for binary-head footprint and forward latency, not OOD accuracy; a separate validation-driven accuracy experiment remains necessary.

| Binary architecture | Parameters | FP32 tensor bytes | GPU ms/image, batch16 |
| --- | --- | --- | --- |
| mobilenet_v3_small_binary | 1519906 | 6128344 | 1.2179 |
| yolo26n_binary | 1533666 | 6175616 | 1.4609 |

Training: seed 42, image size 224, batch 16, AdamW lr 0.0003, weight decay 0.0001, cosine schedule, maximum 30 epochs, patience 6, online crop/flip/color jitter, AMP training, FP32 evaluation with TF32 disabled. Class-weighted CE handles imbalance. Validation AUROC selects best checkpoint; validation CE breaks ties. No online augmentation creates disk copies.

## Frozen test comparison

| Approach | Threshold | Accuracy | Macro F1 | AUROC | AUPRC | Unknown FAR | Supported FRR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| material_confidence | 0.155596 | 65.74% | 59.99% | 0.8637 | 0.8568 | 70.59% | 1.65% |
| material_margin | 0.282932 | 65.57% | 59.85% | 0.8647 | 0.8571 | 70.59% | 1.98% |
| screening | 0.788902 | 73.74% | 70.82% | 0.9084 | 0.9194 | 55.51% | 0.00% |
| candidate | 0.498066 | 95.13% | 95.11% | 0.9901 | 0.9895 | 5.88% | 3.96% |

Historical/default policies are also retained without retuning. Material combined fallback reviews confidence <0.70 or margin <0.20; screening V1 reviews material_candidate probability <0.80; candidate default uses OOD probability >=0.50. The historical per-signal metrics use the corresponding thresholds separately:

| Frozen/default policy | Unknown FAR | Supported FRR | Macro F1 |
| --- | --- | --- | --- |
| material_confidence | 83.82% | 0.33% | 50.13% |
| material_margin | 92.65% | 0.00% | 42.16% |
| screening | 36.76% | 0.00% | 81.66% |
| candidate | 5.88% | 3.96% | 95.11% |
| current_material_combined_fallback | 83.82% | 0.33% | 50.13% |

The material confidence/margin scores are ranking heuristics, not calibrated OOD probabilities. The dedicated classifiers provide softmax scores, which still require calibration checks. Historical-policy metrics expose the acceptance/rejection tradeoff rather than hiding a baseline's stronger rejection at a higher material-review rate.

These binary proxy metrics do not replace the material model's separate five-class recognition accuracy. Test here excludes previously documented failures, which are explicitly reported separately below; these denominators differ from earlier screening reports.

Candidate OOD precision 95.52%; recall 94.12%. Supported acceptance 96.04%. False-acceptance Wilson 95% interval [0.0365288593410759, 0.09340613655811579]; false-rejection interval [0.022797886489758487, 0.06793776223156821]. Intervals are image-level only; source/capture correlation limits field interpretation.

Confusion matrix (actual supported/OOD rows, accept/review columns): `[[291, 12], [16, 256]]`. Exported figure: ../experiments/phase12-ood-v1/confusion_matrix.png. Score AUROC/AUPRC use OOD positive; AUPRC is step average precision with tied scores grouped. Candidate Brier score 0.04262; ECE at probability 0.5 is 0.02938. Calibration bins are in candidate_metrics.json. Score calibration is measured, not post-hoc fitted.

## Subgroups and sources

| Object/material group | n | Unknown FAR | Supported FRR | OOD recall |
| --- | --- | --- | --- | --- |
| accessories | 30 | 6.67% | n/a | 93.33% |
| ceramics | 26 | 3.85% | n/a | 96.15% |
| electronics | 31 | 0.00% | n/a | 100.00% |
| mixed_materials | 26 | 3.85% | n/a | 96.15% |
| organic | 35 | n/a | 0.00% | n/a |
| other_unsupported | 72 | 11.11% | n/a | 88.89% |
| paper | 100 | n/a | 6.00% | n/a |
| plastic | 35 | n/a | 17.14% | n/a |
| shoes | 68 | 1.47% | n/a | 98.53% |
| textile | 102 | n/a | 0.00% | n/a |
| toys | 19 | 15.79% | n/a | 84.21% |
| wood | 31 | n/a | 0.00% | n/a |

| Source | n | Unknown FAR | Supported FRR |
| --- | --- | --- | --- |
| materials_five_expanded_v2 | 294 | n/a | 4.08% |
| openimages_v7_ood | 161 | 4.97% | n/a |
| safety_screening_v1 | 88 | 9.09% | n/a |
| sortex_ood | 23 | 0.00% | n/a |
| sortex_textile_remnants | 9 | n/a | 0.00% |

Full per-group/source counts, confusion matrices and Wilson intervals are in candidate_metrics.json; small groups are not independent guarantees. No confident whole-scene TACO subgroup remains because uncertain source-to-whole-image mappings were withheld.

## Shoes and protected failures

The two previously missed shoes are excluded from training and tuning. Candidate rejection on those exact failures: 1/2. This is a regression check, not independent generalization. All 61 selected historical cases remain separately scored in failure_case_analysis.json. The primary test footwear bucket covers 68 other source-tagged images, not 68 newly human-verified foreground shoe photos.

| Validation-selected policy | Supported regression FRR (n=59) | Missed-shoe rejection (n=2) |
| --- | --- | --- |
| material_confidence | 10.17% | 0/2 |
| material_margin | 10.17% | 0/2 |
| screening | 25.42% | 0/2 |
| candidate | 35.59% | 1/2 |

Primary test metrics exclude the previously documented hard failures. The separate table above prevents those 59 hard supported images from disappearing from the acceptance/rejection assessment. Regression results must not be combined with the primary test and described as independent new generalization.

The baby-boot failure remains accepted (OOD score about 0.050), while the light high heel is rejected (about 0.9996). The frozen threshold was not lowered to catch the baby boot. One source-tagged footwear scene is accepted among the 68 primary test bucket images: full-resolution inspection shows a foreground dog with shoes in the background. Its source annotation is an object-presence label, not a foreground-object guarantee. Thus 67/68 is source-bucket rejection, not verified standalone-shoe accuracy.

Supported plastic has the weakest acceptance subgroup: 6/35 incorrectly held for review (17.14%); paper has 6/100 (6%). Agent visual review of all 28 primary test disagreements and both shoe regressions found printed magazine/illustrated carton false reviews, clear glass versus plastic confusion, foil/cans accepted as materials, and wooden toy/knife-handle ambiguity. This is not human verification and no frozen label was changed. Foreground-object identity and listing eligibility require review before further deployment-intended training. Improved overall OOD rejection does not remove these specific weaknesses.

Candidate test disagreements by object group: {'paper': 6, 'plastic': 6, 'toys': 3, 'mixed_materials': 1, 'accessories': 2, 'ceramics': 1, 'shoes': 1, 'other_unsupported': 8}. Exact image IDs, probabilities, threshold, original source and decisions are retained. False accepts and false rejects require human review of both model output and source-label suitability; no test outcome changes labels or thresholds in this phase.

## Compute, model and storage

GPU: NVIDIA GeForce RTX 4050 Laptop GPU. Training completed 11 epochs in 1542.446 seconds; best epoch 5. Peak CUDA allocated 231,658,496 bytes; reserved 287,309,824 bytes. These are PyTorch memory measurements, not continuous GPU utilization or power telemetry.

Best checkpoint 6,244,497 bytes; SHA-256 `f923ee32b64af2ada3552c912c2484b2dfe4015be5725f91151bd2459f35019b`. Last checkpoint and optimizer/scaler state are retained. Manifest SHA-256 `aa2ae125e34094e1daaf25ec8c17ff6e5cf81b564e1827ac4ef5ddb0efea26d3`. Candidate GPU timing: {'batch': 16, 'browser_latency_measured': False, 'end_to_end_ms_per_image': 12.284224922120508, 'median_batch_amortized_gpu_ms': 1.3452500006678747, 'p95_batch_amortized_gpu_ms': 2.2722812500433065, 'precision': 'FP32, TF32 disabled'}. Timings use warmed FP32 batches of 16; GPU synchronization covers forward pass, end-to-end includes decoding/preprocessing. Browser/mobile latency is not measured. No experimental ONNX was exported or registered; browser deployment needs an export/parity/latency gate.

Phase 12 additional AI workspace bytes at report measurement: 48,250,263. Conservative prior acquisition peak plus Phase 12: 825,862,387, below 5,000,000,000 bytes. No downloads, duplicate dataset tree, offline augmentation, or source/checkpoint deletion. The old acquisition baseline remains preserved and must still be repaired before future downloads. Training artifacts and dataset references are stored only in the new experiment directory.

## Disposition and next phase

Baseline chosen by validation FAR: screening. Candidate lowers test FAR: True. Candidate test FRR no higher than that baseline: False. These comparisons describe the measured tradeoff; there is no automatic promotion rule based only on accuracy. Existing models remain unchanged regardless of this result.

Remaining limits: source-label proxies, incomplete human verification, mixed research rights, source/domain imbalance, unknown physical-object independence, no independently collected Indonesian UMKM uploads, no verified contamination labels, and limited ambiguous mixed-material coverage. New source-family performance can reflect backgrounds. Training one seed does not establish run-to-run stability.

Recommended next phase: expert label review of hard valid materials and mixed consumer products; rights-compatible positives for all five categories; independent UMKM source/capture-held-out evaluation; repeated-seed uncertainty; and private ONNX parity/browser timing. Keep seller declarations and human moderation. No frontend, backend, Convex, SABER integration, hazard training or condition training changed.

Reproduce with `python -B ai/scripts/phase12_ood.py prepare`, then `baseline`, `train`, `evaluate`, and `python -B ai/scripts/report_phase12_ood.py` in a fresh experiment path. Existing outputs refuse overwrite. Environment is the existing ai/.venv. All machine-readable evidence lives in ai/experiments/phase12-ood-v1; reports are derived from those artifacts without fabricated metrics.
