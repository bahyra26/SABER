# Phase 15: Material Classification Improvement and Real-World Robustness

**Phase 15 completed. Zero new training runs; preserve material-classifier-five-v2 for existing local development only. No experimental OOD, hazard or condition model was activated.** The active classifier reproduces 341/353 (96.60%) internal archive accuracy, but the available test has only one production-waste image and it is still misclassified. No suitable independent production-waste evaluation exists, so the requested training gate fails.

The six protected plastic rejections originate at the OOD stage: the material classifier predicts all six as plastic, while their frozen OOD scores are 0.640–0.924. Combining the models reduces unsupported-object acceptance but also rejects correctly classified valid materials. No threshold was changed to hide that tradeoff.

## Scope and evidence reviewed

Reviewed FIVE_CLASS_CLASSIFIER.md, MATERIAL_DATA_EXPANSION_V2.md, COMPACT_DATASET_ACQUISITION_REPORT.md, DATASET_LICENSE_REPORT.md, DATASET_TRAINING_READINESS_REPORT.md, PHASE12_OOD_SCREENING_REPORT.md, PHASE131_HAZARD_RECOVERY_REPORT.md and PHASE14_MATERIAL_CONDITION_REPORT.md. Inspected active weights/ONNX/browser metadata, source browser preprocessing and inference, material version mappings, training configuration, V2 historical predictions, source manifests, acquisition records and protected failures. Existing Phase 12–14 models, queues, reports and benchmarks are SHA-frozen. No frontend, backend, Convex, SABER integration or deployment changes occurred.

## Model, class mapping and preprocessing audit

The model output index order is **0 organic, 1 paper, 2 plastic, 3 textile, 4 wood**. The UI display order textile/wood/plastic/paper/organic is separate and must never be used to reinterpret output indices. Paper and cardboard share paper; no subtype recognition is claimed. Metadata, checkpoint names and export/browser label arrays agree. Active development version: material-classifier-five-v2; production inference remains disabled.

Checkpoint SHA-256: 4781ddac3428d65751156eab2648ff012441b00fd0d4b4b0a892c0b151c952f3. Export ONNX SHA-256: d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413; browser-staged ONNX matches the export. The output is [1,5] probabilities, not logits requiring another softmax. Input is float32 [1,3,224,224]: EXIF-oriented RGB, bilinear antialiased short-edge resize to 224, half-even center crop, NCHW /255 with no ImageNet normalization. GPU evaluation explicitly obtains logits from the model's tuple output and applies softmax once. Center cropping can discard edge context; its retained area is recorded for the six regressions. The browser implements corresponding resize/crop behavior and uses labeled scores, not the UI order.

Original V2 fine-tuning used 2,425 train images, the V1 checkpoint, a 25-epoch cap, patience 7, seed 42, 224px, batch 96, FP32 AdamW at 0.0001 with matching bias warmup. Eight epochs completed. Historical V2 export parity was 353/353 top-1 agreement, maximum probability difference 2.44379e-6. This phase checked the saved evidence and performed fresh Python ONNX comparisons on six plastic regressions plus five development images; browser execution was not repeated. No new ONNX was exported.

## Dataset audit and domain boundaries

All **3,343** material inventory paths were SHA-256 checked and decoded. Counts match the reported snapshot:

| Category | Legacy images |
| --- | --- |
| organic | 472 |
| paper | 928 |
| plastic | 574 |
| textile | 779 |
| wood | 380 |

Total legacy images: 3,133 (2,425 train / 355 validation / 353 test). Additional candidates: 90 SorTex textile remnants and 120 FWNet workshop candidates (80 provisional wood / 40 provisional plastic), totaling 210. These are reused through manifests; no original image trees were copied. All newly acquired candidates are in the review queue.

Inherited domain metadata across 3,343 records: {"finished_product": 875, "generic_material": 1976, "post_consumer_textile_proxy": 90, "production_waste": 154, "unknown": 248}. Production-waste tags are metadata proxies, not new human approval. The 154 legacy production-tagged examples are wood; their actual split counts are {"test": 1, "train": 152, "val": 1}. Finished garments, brackets, plugs, packaging and generic material photographs do not automatically become production waste. Post-consumer SorTex textiles are not verified factory offcuts. Legacy generic/unknown buckets can include post-consumer packaging; a complete independently reviewed domain breakdown is unavailable. Mixed/ambiguous status remains a separate review field rather than an invented binary label.

Agent inspection covered five review sheets (01,03,05,06,08: 150 thumbnails) and the 25-image development sheet, with overlap; this is not 175 unique human annotations. FWNet contains stock/shavings images with visible watermarks, repeated-looking hardware and wood-pile photographs. Related-looking FWNet biomass 010–013 include original train/validation scenes. SorTex images show multiple textiles around a repeated circular-table setup across original splits. Such frames may be useful review examples but do not establish independent physical objects or capture sessions. Agent notes are saved separately; original labels remain unchanged.

## Leakage and independence

Recomputed orientation-aware dHash <=8 found 18 near pairs and 0 cross-split near pairs. Known exact hashes, raw hashes, capture IDs, parent image/hash, original duplicate/split groups and current groups show 0 cross-split groups. Known grouping checks are not proof that different frame IDs identify independent objects. Whole-image hashes can miss changed views, watermarks, repeated setups and overlapping object piles, as Phase 14 demonstrated. Imported .rf. variants were deduplicated during acquisition and the conveyor importer; unknown alternate crops/augmentations are not declared absent.

Every current record has independent_evaluation_eligible=false pending object/batch/capture review. This quarantines uncertain data from independent performance claims while preserving historical regression measurements. Source environment is not silently treated as a verified physical-item ID. All protected test failures remain excluded from training/model selection. Development perturbations use 25 original training records screened against all prior protected hashes, capture groups and near matches, five per class. No protected failure was used to select thresholds or transformations.

## Baseline material performance: historical archive regression

On the unchanged 353-image archive test, accuracy is 96.60%, macro F1 0.961635. This reproduces the published 341 correct and 12 mismatches. Reference labels are source/agent records, not specialist ground truth. The test was already used as a historical promotion gate and remains regression evidence, not new independent generalization.

| Class | n | Precision | Recall | F1 |
| --- | --- | --- | --- | --- |
| organic | 47 | 95.65% | 93.62% | 94.62% |
| paper | 120 | 96.69% | 97.50% | 97.10% |
| plastic | 58 | 93.10% | 93.10% | 93.10% |
| textile | 93 | 97.89% | 100.00% | 98.94% |
| wood | 35 | 100.00% | 94.29% | 97.06% |

By original archive source:

| Source | n | Correct | Accuracy | Macro F1 |
| --- | --- | --- | --- | --- |
| mostafaabla/garbage-classification | 107 | 106 | 99.07% | 0.9925 |
| sumn2u/garbage-classification-v2 | 202 | 194 | 96.04% | 0.9453 |
| techsash/waste-classification-data | 3 | 2 | 66.67% | 0.4000 |
| zenodo:20674124 | 41 | 39 | 95.12% | 0.9853 |

By inherited domain:

| Inherited domain | n | Correct | Accuracy |
| --- | --- | --- | --- |
| finished_product | 134 | 130 | 97.01% |
| generic_material | 218 | 211 | 96.79% |
| production_waste | 1 | 0 | 0.00% |

The 0/1 production-waste result cannot estimate field accuracy. Finished-product success does not validate production offcuts. Source-specific rows are small and correlated; uncertainty from unknown physical lots remains unresolved. Full confusion matrix is stored in baseline_metrics.json and internal_confusion_calibration.png.

Confidence was measured, not recalibrated: ECE10=0.022254, multiclass Brier sum=0.051883, NLL=0.158586, using unmodified probabilities and ten fixed confidence bins. A small average calibration error on this archive cannot validate high-confidence unfamiliar objects or field calibration. No temperature or confidence threshold was fit on test.

## New-source exploratory challenges

The baseline was scored against the unreviewed provisional labels on all 210 candidates, separately from the archive test. FWNet: 87/120 (72.50%); SorTex: 16/90 (17.78%). These measure source-proxy agreement only. FWNet has mixed provenance/finished hardware, SorTex has multi-object textile scenes and a recurring setup. Some SorTex images were already used by the Phase 12 OOD model, so they cannot provide independent combined-pipeline evaluation. Whole-scene target scope, centering and source shift need review before treating mismatches as confirmed errors. Per-class metrics, predictions and source-proxy failures are preserved. No test labels were changed.

## Six protected plastic rejections

| Protected image ID | Material prediction | Confidence | OOD score | OOD threshold margin | ONNX same top-1 |
| --- | --- | --- | --- | --- | --- |
| m5v2-2a124e553e84 | plastic | 99.98% | 0.893196 | 0.395130 | True |
| m5v2-4396b640336b | plastic | 100.00% | 0.884070 | 0.386005 | True |
| m5v2-588549281f63 | plastic | 99.98% | 0.869967 | 0.371901 | True |
| m5v2-7cf1d210d2ec | plastic | 100.00% | 0.639782 | 0.141717 | True |
| m5v2-a16c43361916 | plastic | 99.22% | 0.923900 | 0.425835 | True |
| m5v2-b1e886c0b87e | plastic | 96.75% | 0.728937 | 0.230871 | True |

All six are correct plastic classifications under the frozen material reference labels. Fresh ONNX top-1 agrees with PyTorch for all six, and the OOD re-evaluation reproduces all 636 historical test/regression scores exactly (maximum error 0, no changed decisions). The six OOD scores are not close to the frozen threshold 0.498065501451492; every one is also rejected at 0.5. Thus a tiny numerical/threshold adjustment or class-index correction cannot explain these false reviews. The rejection originates in OOD screening, not material top-1. The predictor uses identical documented RGB/resize/crop rules; no explanatory mapping or double-softmax bug was found. Center cropping and ambiguous disk/lid/transparent-container appearance remain limitations, not proven sole causes. Source plastic is a material proxy, not a polymer/contamination assay. Human review remains pending.

## Frozen classifier–OOD compatibility

The existing Phase 12 primary test has 575 records: 303 supported materials and 272 unsupported objects. It is now historical regression evidence; 61 separate hard regressions are reported separately. OOD threshold 0.498065501451492 remains the Phase 12 validation-selected threshold. Classifier policy is the existing confidence >=0.7 and top-two margin >=0.2 for valid five-class probability inputs. Raw top-1 always forces a category; policy deferral and OOD rejection mean review, not confirmed prohibited material.

| Policy | Supported accepted /303 | Valid FRR | Unsupported accepted /272 | FAR | Correct category /303 |
| --- | --- | --- | --- | --- | --- |
| Raw top-1 classifier | 303 | 0.00% | 272 | 100.00% | 296 (97.69%) |
| Classifier with current confidence/margin policy | 302 | 0.33% | 228 | 83.82% | 295 (97.36%) |
| Raw classifier + frozen OOD | 291 | 3.96% | 16 | 5.88% | 284 (93.73%) |
| Classifier policy + frozen OOD | 290 | 4.29% | 15 | 5.51% | 283 (93.40%) |

Final correct material rate divides correctly classified **and accepted** supported images by all 303 supported images. Conditional accuracy among accepted supported images is also saved. OOD alone rejects twelve supported images that the classifier had classified correctly: final correct throughput drops from 296/303 to 284/303, while unsupported acceptance falls from 272/272 raw (or 228/272 under the current confidence policy) to 16/272. Adding both policies accepts 15/272 unsupported but reduces correct supported throughput to 283/303. There is a real tradeoff; higher OOD accuracy does not imply improved accepted-material coverage.

Plastic subgroup: classifier 35/35 correct; OOD accepts 29/35, rejecting six (17.14%). The footwear source bucket has 68 images: raw classifier accepts 68, current classifier policy 57, frozen OOD one. That accepted source scene was previously observed to show a foreground dog with shoes in the background; object-presence source labels are not foreground shoe verification. Other unrelated-object group results (electronics, toys, ceramics, accessories, mixed material and remaining unsupported groups) are separately retained in ood_compatibility.json.

Protected hard regressions, not combined with the 575-image denominator:

| Policy | Supported accepted /59 | Valid FRR | Known shoes accepted /2 | Correct category /59 |
| --- | --- | --- | --- | --- |
| Raw top-1 classifier | 59 | 0.00% | 2 | 47 |
| Classifier with current confidence/margin policy | 56 | 5.08% | 2 | 47 |
| Raw classifier + frozen OOD | 38 | 35.59% | 1 | 30 |
| Classifier policy + frozen OOD | 36 | 38.98% | 1 | 30 |

The baby boot remains accepted, while the light high heel is rejected. OOD rejects 21/59 nominal supported hard cases, reducing correct supported output from 47/59 classifier-only to 30/59. No threshold was lowered using these failures. A pipeline accepted material category never establishes chemical, biological or B3 safety; hazard assessment remains logically separate, declarations and admin review retain precedence.

## Development robustness and latency

| Development perturbation | Top-1 flips /25 | Mean absolute probability change |
| --- | --- | --- |
| brightness_0.8 | 0 | 0.000280 |
| brightness_1.2 | 0 | 0.000190 |
| center_occlusion15percent_area | 4 | 0.065435 |
| original | 0 | 0.000000 |
| outer_border_ablation | 2 | 0.052038 |
| rotate90 | 1 | 0.014996 |
| scale0.65 | 16 | 0.247043 |

These are paired prediction changes on development images, not accuracy estimates or new annotations. Brightness affects color evidence; 90-degree rotation is only in-plane rotation, not a new camera viewpoint. Scale0.65 embeds the full photo into a gray canvas, changing effective object size, crop and context; its 16/25 flips show substantial framing sensitivity but do not isolate background as the cause. The center patch hides about 15% of input area and can remove identifying evidence. Border ablation can hide material edges. Without reviewed object masks, pure background sensitivity is unavailable. Independent partial-occlusion, multi-object and camera-perspective accuracy remain unverified. No offline augmented dataset was created.

Material checkpoint size: 3,193,922 bytes. ONNX size: 6,157,906 bytes. Material GPU FP32 batch-16 median amortized forward time: 1.362 ms/image; measured decode/preprocess/batch inference wall time 13.176 ms/image. OOD batch-16 median: 1.415 ms/image. Actual sequential **both-model batch-one** GPU forward plus softmax median 41.096 ms, p95 51.490 ms, over 50 repeats after ten warmups. This excludes preprocessing, transfer, startup and browser runtime. The two models share one prepared 224px tensor; no early-exit speedup is claimed. Browser combined latency was not measured. There is no new candidate size/latency because training did not run.

## Training gate, rights and human work

Training gate: **FAIL**, zero runs. Exact blockers: no suitable independent production-waste evaluation, incomplete category/domain/physical-session verification for the added sources, and unresolved deployment-intended image rights/weight lineage. Meaningful new source diversity alone does not satisfy these criteria. research_manifest.json contains all 3,343 research candidates with training_eligible=false; deployment_eligible_manifest.json is empty. rights_candidates_manifest.json separately retains 90 image-rights candidates, all SorTex textile: image licensing is not label or deployment approval and does not cover all five classes.

Existing license evidence is inherited from DATASET_LICENSE_REPORT.md, not newly legally certified. SorTex has recorded CC-BY-4.0 attribution to the SorTex project/Wargon Innovation. FWNet's source-level CC-BY listing does not clear mixed stock/web image rights; watermarked examples remain held. Legacy RealWaste includes noncommercial restrictions; other archives retain unresolved author/image rights. Conveyor image source provenance is retained, not used to erase restrictions elsewhere in the mixed snapshot. Existing V2 weights inherit the full mixed-rights V1/V2 training lineage and must not initialize a deployment-intended model. Pretrained YOLO26n-cls and Ultralytics licensing was previously recorded as AGPL-3.0 or an appropriate alternative; image rights and pretrained/software licensing are separate. No new proprietary-use clearance is claimed.

human_review_queue.csv contains **405 pending unique images**, including all 210 additions, six plastic rejections, twelve protected material failures, production-tagged workshop images and paper/textile/plastic development examples. Fourteen indexed contact sheets, review_gallery.md with original-photo links, and annotation_schema.json form the local review workflow. Reviewers can choose the five confirmed categories, unknown or mixed_material; mark incorrect source labels; select production/post-consumer/finished/generic/mixed/unknown status; record confidence and notes; and assign supported physical object, batch and capture-session IDs. Blank fields remain blank, human_verified=false. Use separate independent reviewer CSVs and adjudicate disagreements. Historical test corrections require a new annotation version while preserving original results. Never tune on locked failures.

## Storage, preservation and model selection

At report measurement Phase 15 growth: 25,137,692 bytes. Cumulative charged additional storage: 915,962,258 / 5,000,000,000 bytes. The charge retains the 777,612,124-byte acquisition peak and growth from the 16,880,761,638-byte post-cleanup baseline; the obsolete pre-cleanup guard is not reused. No large download, new weights, dataset copy tree, offline augmentation, checkpoint overwrite, old-file deletion, export or activation. Frozen files and queue hashes are checked in completion_verification.json.

Verification: 17 tests passed for Phase 15 metrics/policy/quarantine, material expansion, Phase 12 OOD and acquisition protection. All 405 review-image hashes were checked. 6,133 frozen files retain their original SHA-256, including prior reports/queues/checkpoints and the active model/browser assets. Four new Python files parse successfully. No tracked application diff remains.

**Recommended selection:** retain the existing V2 classifier for its current local development scope; keep OOD inactive and do not promote a combined pipeline. No new material candidate exists. The internal score remains useful regression evidence, while the single missed production image, SorTex disagreement and framing sensitivity leave field robustness unverified. Phase 16 handoff is a plan only: collect rights-cleared independently captured UMKM lots across all classes, verify object/session grouping and category/unknown/mixed scope, predeclare end-to-end coverage/error criteria, preserve hazard declarations/admin review, then evaluate on fresh sources. Phase 16 and automatic recovery training were not started.

## Local artifacts and reproduction

Experiment directory: ../experiments/phase15-material-robustness-v1/. Includes audited research/rights/deployment manifests, near/known group links, model and training configuration, baseline metrics and material predictions, six-plastic failure analysis and live parity, frozen OOD reproduction, combined predictions/metrics, robustness diagnostics, failure inventory, calibration/confusion plot, review queue/schema/gallery, Phase 16 handoff and storage/hash verification. The original active model and all previous artifacts remain unchanged.

From repository root: ai/.venv/Scripts/python.exe ai/scripts/phase15_material.py prepare, then evaluate_phase15_material.py, then report_phase15_material.py. Preparation/evaluation require a fresh output path and refuse overwrite; report regeneration only writes derived Phase 15 artifacts. No command trains past the failed gate. Tests cover class mapping/calibration, rejection of correct material by OOD, current material confidence policy, protected regressions and blocked training. Final test counts are recorded in completion_verification.json.
