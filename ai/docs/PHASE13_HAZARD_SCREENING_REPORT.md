# SABER AI Phase 13: visible hazard indicator screening

A battery-only offline research detector completed GPU training and validation-selected evaluation. Other requested targets did not pass their annotation-readiness gates. No model is activated. A negative result is not evidence of chemical, biological, infectious or B3 safety, and cannot approve a listing.

**Critical result: candidate source-shift evaluation fails. It detects 0/93 previously held-out web-source batteries and 0/2 TACO battery scenes at the frozen threshold. Strong RecyBat internal metrics do not establish a usable general hazard screen. Keep the existing model and this candidate separate and inactive.**

## 1. Existing system and preservation

The previous experimental safety model is a four-way YOLO26n-cls classifier at 224px: battery_review, medical_review, unsupported_review, material_candidate. It supplies no localization, exposed-needle guarantee or chemical measurement. The existing suitability/safety engines use deterministic seller/reviewer declarations and trusted moderation, not pixel-based chemical tests. None of those application components changed.

Historical strict-FP32 evaluation: top-1 646/675 (95.70%); provisional generic-review recall 95/95 batteries and 138/138 medical images; nominal material false review 51/352 (14.49%). Those source-specific results did not establish field readiness. The current phase reruns compatible baselines on new, explicitly enumerated images below.

Verified 9,936 inventory records; 2,755 hazard image paths, SHA-256 digests, dimensions and decodes; 1,471 protected image hashes. Pre-cleanup protected model/checkpoint/annotation hashes and every Phase 12 experiment file are frozen in audit.json and verified again after evaluation. Phase 12 checkpoints, predictions, reports, regression cases and datasets remain unchanged.

## 2. Actual datasets and unified annotations

| Dataset | Images | Original train | Original val | Original test | Normalized object counts |
| --- | --- | --- | --- | --- | --- |
| hazmat13_symbols | 39 | 27 | 6 | 6 | {} |
| openimages_v7_medical | 319 | 223 | 48 | 48 | {'medical_item': 664, 'medical_sharp': 28} |
| recybat24 | 1200 | 841 | 177 | 182 | {'battery': 1240} |
| safety_screening_v1 | 1161 | 632 | 296 | 233 | {} |
| taco_hazard | 36 | 24 | 7 | 5 | {'battery': 2, 'unmapped': 143, 'visible_sharp_object': 138} |

RecyBat24 contributes 1,200 images and 1,240 battery boxes (440 cylindrical, 400 pouch, 400 prismatic boxes). Open Images has 319 scenes: 300 equipment-only, 17 syringe-only, two co-occurring; 664 equipment boxes and 28 syringe boxes. Nineteen syringe scenes split 13/3/3. The broad Medical equipment label is not a waste/sharps label. Existing safety data supplies 629 image-labeled battery and 532 medical examples without boxes.

The 36 TACO scenes contain 283 total object boxes, including two batteries and 138 broken-glass instances in 15 scenes. Aerosols, gloves and blister packaging are not inferred contaminated or infectious. HAZMAT13 has 39 scenes and 13 filename subtypes, no boxes. Agent inspection found multiple symbols in several scenes, so filenames are not exclusive whole-image labels. Original subtype metadata and source annotations remain intact.

Every existing COCO box is finite, positive and within image bounds (0.05px rounding tolerance). Detector boxes use the original COCO boxes; no new segmentation-to-box pseudo-labels are invented. Source polygons/RLE remain in frozen originals. Dimensions are checked against decoded images. A stratified 80-image, three-sheet agent review checks sample box alignment, visibility, mixed scenes and occlusion; it is not an exhaustive human label audit. Unannotated objects remain unknown.

## 3. Optional gap recovery

No ROBOFLOW_API_KEY was available in the process environment or repository root environment files. Official API probes for MedBin and GHS returned HTTP 401; no authenticated export, bypass or paid inference was used. optional_recovery.json records the attempts. Their public pages are readable and list CC BY 4.0, which does not provide access credentials or clear unseen annotations. No dataset download was required.

## 4. Supported classes and affected blockers

| Target | Disposition |
| --- | --- |
| battery | Train one detector class using 1,240 source boxes. |
| hazard_label | 39 images, image-level labels only; no bounding boxes, 13 grouped signs |
| medical_item | broad equipment taxonomy includes ordinary clinical devices; incomplete target-specific annotations |
| medical_sharp | 19 syringe images / 28 boxes; needle visibility not assured; insufficient source-independent train/val/test |
| visible_sharp_object | 15 broken-glass scenes (11/3/1 original train/val/test); no reliable blade/scalpel labels |

Syringe is retained only as a provisional medical_sharp mapping in the inventory, not a verified exposed-needle label. Additional agent inspection covers all 19 syringe scenes: some syringes are capped, packaged or lack needles; several multi-syringe photos appear only partly boxed. Whole-syringe boxes do not localize needle tips. Thirteen training scenes and three each validation/test are insufficient for a meaningful sharps experiment. Broad equipment images are unsuitable substitutes. A separate medical_item detector is deferred until its review target and exhaustive annotation policy are defined. Contamination remains an independent, unsupported research objective.

## 5. Negative controls

All 230 negative candidates were viewed on eight indexed contact sheets. The agent assessed only visible battery absence at thumbnail resolution (maximum 295x180), not safety or absence of all hazards. Human verification remains zero. Paper/carton, textile, wood, plastic and organic groups each contribute 36 candidates; another 50 show glass, cans and shoes. Ordinary containers, packaging, cylindrical lookalikes and a pictured tool are present. Some organic examples visibly decay, and some glass is broken: they remain battery-only negatives, never safe-material labels.

Fully visible simple objects provide provisional research controls. Hidden/tiny/occluded batteries can still be missed by this review. General Open Images scenes and partially annotated medical/TACO scenes are not inserted as empty-label detector training negatives. Known historical failures are excluded from training and tuning.

## 6. Frozen splits, licensing and leakage

| Split | Images | Battery-positive images | Battery boxes | Negative controls |
| --- | --- | --- | --- | --- |
| test | 262 | 182 | 196 | 80 |
| train | 941 | 841 | 853 | 100 |
| val | 227 | 177 | 191 | 50 |

Original split memberships are retained. RecyBat unit identifiers are normalized across original train/val archive prefixes so related captures cannot cross splits. Exact processed/raw SHA, capture/split/near groups and orientation-aware dHash <=8 are checked; zero selected cross-split near pairs. RecyBat uses object-crop hashes to avoid conveyor-background chaining. Training candidates are checked against protected benchmarks, and all known failures are excluded from training/threshold tuning. Unknown physical identities in web collections cannot be proven independent.

research_manifest.json includes source labels, URLs, hashes, subtypes, original memberships, box IDs and review status. The separate image-rights candidate manifest contains 1200 RecyBat positives and no eligible negative controls; it cannot support deployment-intended training. All 1200 remain pending human QC. Mixed/unresolved negative-source rights keep the actual experiment research-only.

RecyBat CC-BY-4.0 attribution and original DOI are preserved. Open Images attribution/source metadata remains attached. TACO Flickr rights and old web/medical archive image grants remain unresolved. HAZMAT MIT repository metadata is not a universal image-rights guarantee. Pretrained YOLO26n weights and Ultralytics code have separate AGPL-3.0 obligations or require an applicable alternative license; this phase establishes no proprietary deployment license.

## 7. Architecture and actual GPU training

YOLO26n detection is selected because battery boxes are adequate, the installed repository trainer/export family supports it, and 640px preserves more spatial detail than the old 224px center-crop classifier. This is a feasibility choice, not a measured claim of superiority over every architecture. Only a small official 5.54MB pretrained detector was downloaded, with URL and SHA in pretrained_weights.json. The classifier checkpoint was not repurposed as a detector.

Training: 9 epochs, 634.949 seconds (10.58 minutes), validation-selected best epoch 3. Device RTX 4050 Laptop GPU; image size 640, batch eight, seed 42, AMP, AdamW lr0=0.001, weight decay 0.0005, maximum 30 epochs, patience six. Installed Ultralytics chooses best checkpoint by validation fitness (mAP50-95). Actual resolved arguments are preserved in train/args.yaml, including default warmup and linear LR decay.

Online augmentation only: scale 0.1, translation 0.05, mild saturation/value 0.15; no mosaic, mixup, copy-paste, flips, hue shifts or rotations. Original image files are loaded through a manifest-backed YOLODataset subclass; no image tree, label cache or offline augmentation copy is created. Existing sources and checkpoints are never overwritten.

GPU evidence: 50 ten-second samples; maximum whole-device memory 3968 MiB; mean sampled utilization 27.9%, maximum 63%. Sampling began after training started and includes other GPU processes. These are not continuous utilization or isolated process-VRAM measurements. Training summary states separately whether PyTorch peak counters were recovered.

## 8. Validation thresholds and baseline comparison

Checkpoint selection uses validation only. Before test evaluation, select maximum image-level F2 subject to <=5% false battery review on validation negatives; ties prefer the higher threshold. Detector threshold 0.64713001; classifier battery-specific threshold 1.00000000. The old generic rule P(material_candidate)<0.80 is also retained unchanged. Threshold analysis records every evaluated validation operating point. Test data never selects thresholds or checkpoints.

| Approach | Test n | Image precision | Image recall | F1 | FN images | FP images | Negative FPR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Previous classifier, battery-specific validation threshold | 262 | 0.00% | 0.00% | 0.00% | 182 | 0 | 0.00% |
| Previous classifier, fixed battery probability >=0.5 | 262 | 0.00% | 0.00% | 0.00% | 182 | 0 | 0.00% |
| Previous classifier, historical generic review rule | 262 | 66.10% | 21.43% | 32.37% | 143 | 20 | 25.00% |
| New battery detector | 262 | 100.00% | 96.70% | 98.32% | 6 | 0 | 0.00% |

The battery-specific comparison is target-compatible. Generic review can fire on shoes, glass or another review label and therefore is not battery recognition. Precision/recall here are image-level review proxy metrics, not localization or chemical-safety metrics. Classifier context is 224px center-cropped; detector uses the full letterboxed image.

Baseline threshold 1.0 is a degenerate no-alert operating point: no battery-specific validation operating point has positive recall while satisfying the <=5% negative-review constraint. Fixed probability >=0.5 and four-way top-1 also recognize 0/182 RecyBat test scenes as battery. On the separate 93 old-source battery-product test images both fixed rules recognize 93/93, while the new detector recognizes 0/93. Thus both models show severe source dependence in opposite directions; the candidate is not a general replacement. Fixed-policy diagnostics are derived from saved probabilities and never alter the candidate or selected operating thresholds.

## 9. Detection results and per-class performance

| Class | Test GT boxes | IoU50 TP | FP boxes | FN boxes | Precision at selected threshold | Recall | F1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| battery | 196 | 176 | 2 | 20 | 98.88% | 89.80% | 94.12% |

Framework detection metrics: {"fitness": 0.7825883973023883, "metrics/mAP50(B)": 0.9545603271126085, "metrics/mAP50-95(B)": 0.7825883973023883, "metrics/precision(B)": 0.9846399566699241, "metrics/recall(B)": 0.9183673469387755}. mAP integrates ranking across confidence; framework headline precision/recall can use its own F1-selected curve point. The table above uses the frozen validation threshold, and must not be confused with framework headline P/R. PR/F1/confidence curves and the localization confusion matrix are saved under test_detection/.

Primary image confusion (actual negative/positive rows; predicted no-indicator/indicator columns): [[80, 0], [6, 176]]. Image false-negative rate 3.30%; false-positive rate on all battery-negative controls 0.00%. Subgroup rates, including the five material categories separately, are in candidate_metrics.json.

confusion_matrix_operating_point.png shows image and localization counts at the frozen validation threshold. The framework test_detection/confusion_matrix.png uses confidence 0.001 and therefore contains many low-confidence false boxes; it is not the operating-point false-review matrix. A visual artifact audit found the three framework label/prediction mosaics byte-identical. They are retained for traceability but excluded as independent predicted-box evidence; numerical saved predictions and custom matching remain the scoring evidence. No source package code was changed to repair those optional mosaics.

Nominal valid-material controls alone: 60 images (12 per material category), candidate false battery alerts 0 (0.00%); historical classifier generic false reviews 0 (0.00%). The additional 20 glass/can/shoe controls are excluded from this valid-material denominator. These source-category labels and agent battery reviews do not establish safety or listing approval.

## 10. Small objects and source generalization

Small box definition is area <32^2 after proportional 640px letterbox scaling. Primary test has 0 small battery boxes, so small-object recall is unavailable. The inventory contains small medical/glass objects but those cannot establish small-battery performance. Preliminary small_at_640 metadata assumes square normalization; evaluation recomputes correct longest-side scaling from source dimensions. Future preparation is corrected; frozen training rows remain unchanged, and this metadata never affects optimization.

Source-held-out TACO: 2 battery scenes, image recall 0.00%; localization {"f1": 0.0, "fn": 2, "fp": 0, "iou": 0.5, "precision": 0, "recall": 0.0, "small_definition": "box area after proportional 640px letterbox scale < 32^2 pixels, scale=640/max(width,height)", "small_matched": 0, "small_objects": 0, "small_recall": null, "tp": 0}. Both original TACO memberships remain in metadata, but none enters training or tuning. This is a tiny source-shift diagnostic, not a validated generalization estimate. Candidate old-battery-source test recall: 0.00% on 93 images. Historical failures are excluded from that denominator and reported separately; the previous classifier has trained on this source family.

Baseline source-bucket measurements:

| Source bucket | n | Battery recognition | Medical top-1 | Generic review |
| --- | --- | --- | --- | --- |
| hazmat13_symbols/hazard_symbol_placard | 39 | 0.00% | 0.00% | 0.00% |
| openimages_v7_medical/hazard_medical_equipment | 300 | 0.00% | 0.00% | 8.33% |
| openimages_v7_medical/hazard_medical_syringe | 19 | 0.00% | 5.26% | 52.63% |
| safety_screening_v1/hazard_battery | 93 | 0.00% | 0.00% | 100.00% |
| safety_screening_v1/hazard_medical_item | 138 | 0.00% | 100.00% | 100.00% |
| taco_hazard/hazard_battery | 2 | 0.00% | 0.00% | 50.00% |
| taco_hazard/hazard_broken_glass_or_blister_or_aerosol | 34 | 0.00% | 0.00% | 8.82% |

Medical equipment review is a broad source proxy. A low medical top-1 rate on Open Images and a high rate on the old controlled collection can reveal source shift. Generic review of a HAZMAT scene does not establish warning-symbol detection. The new battery detector has unavailable capability for medical items, sharps, symbols and contamination; those targets are not scored as successful negative safety decisions.

## 11. Mixed scenes and known failures

TACO mixed-scene identifiers: ['taco-0082']. They contain both battery and other material/object annotations. Per-image outcomes: [{"detected": false, "image_id": "taco-0082", "localization": {"f1": 0.0, "fn": 1, "fp": 0, "iou": 0.5, "precision": 0, "recall": 0.0, "small_definition": "box area after proportional 640px letterbox scale < 32^2 pixels, scale=640/max(width,height)", "small_matched": 0, "small_objects": 0, "small_recall": null, "tp": 0}, "mixed_scene": true, "score": 0.03455132246017456}, {"detected": false, "image_id": "taco-0456", "localization": {"f1": 0.0, "fn": 1, "fp": 0, "iou": 0.5, "precision": 0, "recall": 0.0, "small_definition": "box area after proportional 640px letterbox scale < 32^2 pixels, scale=640/max(width,height)", "small_matched": 0, "small_objects": 0, "small_recall": null, "tp": 0}, "mixed_scene": false, "score": 0}]. Compatible baseline battery-source measurements: {"old_test_excluding_failures": {"battery_recognition": 0.0, "generic_review": 1.0, "images": 93}, "taco": {"battery_recognition": 0.0, "generic_review": 0.5, "images": 2}}. Source localization and image decisions are retained per image in candidate_metrics.json; no synthetic copy-paste scene is used. These two scenes cannot support an independent mixed-UMKM performance claim.

Known hazard regression outcomes: [{"decision": "no_supported_indicator_detected", "image_id": "screenv1-screen-0594", "score": 0.004656289704144001, "sha256": "6f30b98c44d5e05650ced5f6601af1634d5abb9fa1afcc7076aabf2e33b880e0"}, {"decision": "no_supported_indicator_detected", "image_id": "screenv1-screen-0624", "score": 0, "sha256": "471fa7ce9e95c66e4b100c2bc41c274d7cb0427738c369adbb58d9b3a0f56d31"}]. The protected shoe cases and all Phase 12 regression artifacts remain intact and are not relabeled as hazard data. failure_case_inventory.json records 123 image/localization/source disagreements, with IDs, original annotations, confidence and indexed gallery. Multiple entries may refer to one image; entry count is not a unique error-image count. No test labels or operating thresholds are changed after inspection.

The agent viewed all five error sheets. RecyBat errors include touching/multiple cylindrical cells and low-contrast pouch/prismatic batteries. The 93 old-source labels cover battery products, including enclosed power banks and lead-acid/phone/laptop packs, rather than 93 expert-verified exposed cells. Clearly visible cylindrical batteries are also missed, along with both actual TACO batteries. Source/background/scale confounding is plausible, but no causal mechanism is proven. agent_failure_review.json records this distinction without changing frozen labels.

## 12. Footprint and latency

Best checkpoint: 5,435,141 bytes, SHA-256 `6e8ec745719160472b1e68088833e8cc69e6bcadcf459203d44a25fd4f739519`. Detector parameters: 2,533,886. Timings: {"end_to_end_ms_per_image": 21.401696183269074, "median_reported_gpu_ms_per_image": 5.425812498287996, "p95_reported_gpu_ms_per_image": 7.232051249593492, "precision": "FP32; batched 8; framework inference timer; not browser/mobile latency"}. FP32 batch-eight framework inference timings include no browser or mobile runtime guarantee. End-to-end timing includes decode, preprocessing and prediction orchestration. No new ONNX export or dedicated inference server is created.

## 13. Additional storage

Phase 13 AI workspace growth at report measurement: 41,881,780 bytes. Conservative cumulative acquisition peak + Phase 12/13 growth: 867,770,325 / 5,000,000,000 bytes. Full prior peak remains charged; no ledger reset or legacy pre-cleanup baseline is used to authorize growth. A 300MB reserve was checked before training and budget checked each epoch. No source/model deletion or redundant dataset copy occurred.

## 14. Review outcomes and deployment eligibility

Offline outcome counts: {'no_supported_indicator_detected': 80, 'uncertain': 6, 'visible_hazard_indicator_detected': 176}. Supported outcomes are visible_hazard_indicator_detected, no_supported_indicator_detected, uncertain and unavailable. Confidence between half the selected threshold and the threshold is a provisional uncalibrated uncertain band; binary indicator metrics above use the selected threshold and count this band separately. Unsupported target families are unavailable. No-supported-indicator means only that the supported battery indicator was not detected.

A negative prediction never means chemically safe, B3-free, infection-free or approved for publication. Seller declarations, server-side policies and admin verification remain mandatory. Deployment eligibility fails: missing expert QC, incomplete rights-compatible negatives, source shifts, missing target classes and independent UMKM validation. No frontend, backend, Convex, integration, production setting or public deployment changed.

## 15. Verification and reproducibility

Protocol tests cover box geometry, hash/capture leakage, known failure exclusion, threshold constraints, one-to-one localization and review-only outcomes. Existing Phase 12 and acquisition protocol tests are rerun. completion_verification.json records current frozen hashes, manifest/checkpoint integrity, artifacts and budget. Source annotations are provisional, and no human verification is fabricated.

Run the existing ai/.venv Python with phase13_hazard.py prepare; inspect galleries and create an explicit agent receipt; build; train; evaluate_phase13_hazard.py; report_phase13_hazard.py. This research builder accepts the agent receipt only and cannot manufacture human verification. A later human-reviewed dataset requires a separately versioned protocol. Use a fresh experiment path for a new run. Existing prepare/train/evaluation outputs refuse reuse. The preliminary negative list is retained; final selection matches normalized material labels rather than heterogeneous raw source strings.

## 16. Recommended next phase

Training-summary recovery: the first wrapper referenced trainer.best_epoch, which this installed version stores on trainer.stopper. Training, checkpoint validation and final weights completed before that bookkeeping error. Original console evidence is retained. Duration and selected epoch were recovered from the training CSV and console without retraining or test-driven selection. Framework optimizer stripping also clears saved stopper metadata. Duration covers cumulative epoch time, excluding final best-checkpoint validation and wrapper teardown. PyTorch peak counters from the exited process are unavailable; GPU sampling is reported instead. The wrapper is corrected for future runs.

Collect expert-reviewed, rights-cleared Indonesian UMKM mixed scenes with batteries occupying a small frame fraction. Define exposed-sharp and medical-item targets, obtain authenticated MedBin/GHS exports if authorized, annotate every supported target exhaustively, and acquire independently sourced negative controls. Use separate source/capture-held-out evaluation and repeated seeds before considering private ONNX parity checks. Keep this candidate inactive.

Sources: [RecyBat24 frozen record](https://zenodo.org/records/15232653), [YOLO26 detection documentation](https://docs.ultralytics.com/models/yolo26/), [Ultralytics license](https://www.ultralytics.com/license), [MedBin public metadata](https://universe.roboflow.com/uob-ylti8/medbin_dataset), [GHS public metadata](https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy). Local source records preserve the version and attribution; newer dataset versions are not silently substituted.
