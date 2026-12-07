# SABER AI Phase 13.1: cross-domain hazard detector recovery

**Recovery training is stopped at the annotation-readiness gate. Zero recovery training runs were executed. The failed Phase 13 detector remains inactive and is unsuitable for deployment.** The evidence supports severe source/context sensitivity; no explanatory RGB, EXIF, box-conversion, class-output or NMS implementation error was found in the audited paths. Independent generalization remains unverified.

## Root-cause feedback loop

The minimal live repro uses screenv1-screen-0557: two clearly visible cylindrical cells in an original training-source image, outside all protected benchmark hashes/capture groups/near matches. Command: `ai/.venv/Scripts/python.exe -B ai/scripts/phase131_hazard.py reproduce --image-id screenv1-screen-0557`. It raises the expected assertion `Visible development battery not detected by frozen Phase 13 model`; no detection exceeds 0.001. Raw probing measures maximum confidence about 0.00048053. This is an expected red symptom check, not a passing model-quality test. Development images were inspected before any threshold adjustment, and the threshold was never adjusted.

Four hypotheses were tested: preprocessing mismatch, output/NMS interpretation, annotation geometry, and domain/context mismatch. The repro remains red because the current weights are not recovered; no false claim of a successful fix is made. A second training attempt is not started.

## Implementation audit

| Component | Evidence and result |
| --- | --- |
| Architecture and classes | Actual runtime head Detect, nc=1, end2end=False, class 0=battery. Runtime output is dense [1,5,8400], not an assumed end-to-end [1,300,6] output. |
| Preprocessing | FP32 normalized RGB, proportional 640px letterbox. Manual OpenCV/LetterBox RGB tensors match the actual predictor exactly on all 25 probed images. No classifier center-crop is applied to detector images. |
| EXIF and JPEG readers | All 440 nonbenchmark legacy candidates have EXIF orientation absent/1. PIL and OpenCV decoded RGB match on the probed images. No measured rotation/channel swap explains failure. |
| Dataset/inference compatibility | Six original RecyBat dataset images match predictor bytes exactly. CPU/GPU /255 rounding differs by at most 5.96e-08, one FP32 ULP, not a pixel/color discrepancy. Rectangular validation batching may pad differently; both paths preserve aspect and coordinate scaling. |
| Bounding boxes | All 1240 COCO xywh -> normalized center xywh -> pixel xywh roundtrips have maximum error 5.68e-14 px. All source battery subtypes map to detector class 0; provenance/subtypes remain unchanged. |
| Confidence/output | The dense head has one probability channel; it is not subjected to a second sigmoid/softmax. All decoded class IDs are zero, so a wrong-class selection is not the failure mode. |
| NMS | This observed checkpoint/backend uses dense predictions and NMS. Whenever raw maximum exceeds 0.001, NMS preserves that maximum within 1e-6. Fifteen of nineteen legacy dev images are already below the input confidence cutoff before NMS. |
| Threshold | Frozen Phase 13 threshold 0.64713001; no Phase 13 test, 93-image source regression or TACO regression is used for new tuning. The low raw confidences show a high final threshold alone does not explain the localization failure. |
| Evaluation identity | Image IDs/order/paths and weights stay frozen. Raw before-filter boxes are saved as machine predictions, never accepted annotations. No corrected inference candidate is justified by these checks. |

Probe instrumentation notes: an initial equality assertion was too strict for CPU versus GPU float division; it was replaced by exact uint8 pixel equality plus 1e-7 normalized tolerance. The initial raw evidence is retained. A later console-only missing json import occurred after measurement files and freeze checks completed; the import is corrected and completion validation verifies those files. Neither issue changes model inputs, outputs, thresholds, weights or historical metrics. Phase 13 wrapper-summary and plotting issues remain historical bookkeeping/visualization limitations, not evidence that the detector works cross-domain.

Additional mode audit: installed Ultralytics selects end2end=(args.nms is False), in both prediction and validation. Saved nms=None therefore consistently selects the dense/NMS branch. The checkpoint retains its one-to-one branch; explicitly setting nms=False produces [1,300,6] native outputs. On these same development images it detects 0/19 legacy and 4/6 RecyBat images at the old fixed threshold. This is an unretuned branch diagnostic, not a calibrated new candidate; switching branches does not rescue the legacy sample. Future protocols should pin nms=True for the historical dense path or explicitly validate/calibrate the native branch. Single-image rectangular auto-padding versus square 640 retains the same decisions on all 25 probed images: True. head_selection_audit.json and letterbox_variant_audit.json retain all scores/shapes. No historical pipeline or benchmark result is overwritten.

## Raw predictions on development images

Nineteen original legacy training candidates: 0/19 detected at the frozen threshold; raw maximum ranges from 0.00009250 to 0.00374545. Fifteen have no proposal above 0.001; four produce low-confidence proposals. Six RecyBat training examples: 6/6 detected. These are selected development diagnostics, not independent validation accuracy. raw_development_predictions.jpg displays highest raw proposals even when confidence is below filtering; boxes remain unverified. No old-source localization IoU or mAP is invented without boxes.

Agent inspection of the raw gallery also finds highest-scoring legacy proposals on cell ends/terminals, product fragments and empty background rather than complete batteries. Some proposals roughly overlap one visible pack but remain extremely low confidence. Thus the observed modes include low/no confidence and poor localization, not an incorrect class ID. No quantitative old-source localization score is claimed without valid object boxes.

## Background sensitivity experiment

For six nonbenchmark RecyBat development examples (two per subtype), keep pixels inside source battery boxes, position and scale unchanged; replace only surrounding context with flat white or gray. Original detections: 6/6. White background: 0/6. Gray background: 0/6. All object replacements are computed in memory, not saved as training images. background_sensitivity.json and background_sensitivity.png preserve measurements. Synthetic rectangular boundaries and context removal can also affect predictions; this supports context sensitivity but does not prove that background is the only causal factor.

## Dataset-domain comparison

| Dimension | RecyBat24 | Legacy battery_review development |
| --- | --- | --- |
| Images/annotations | 1,200 images; 1,240 source boxes | 440 nonbenchmark candidates; zero object boxes |
| Background/lighting | Repeated conveyor and dark stripe; related acquisition setup | Mostly stock/plain backgrounds plus tabletop, floor and clutter; variable reflections/shadows |
| Subtypes | Cylindrical, pouch, prismatic cells | Cylindrical/coin cells, phone/laptop packs, large battery products and enclosed power banks; source labels are broad |
| Resolution | [640.0, 640.0] | Median [225.0, 220.0]; maximum dimensions [456, 306] |
| Mean near-white border | 0.10% | 80.94% |
| Object size/position | Box-derived positions and sizes; selected test has no <32^2 small batteries at 640px | Object sizes/centers cannot be measured reliably without annotations; many reviewed products visually fill the frame |
| Angle/occlusion | Varied rotation, touching cells and low-contrast wrappers in controlled source | Stock poses, piles/multiple cells and partial occlusion in reviewed examples; unverified metadata |
| Mixed-material scenes | Not independent UMKM mixed waste | Some cluttered battery piles, but mixed-material scope requires review; not inferred from class name |

Border intensity is a measured context proxy, not a verified background mask. Agent visual inspection covers queue sheets 01, 02, 06, 10 and 15 (140 candidate thumbnails), with targeted tags explicitly labeled as agent observations. All 440 are available for human review; no specialist verification is fabricated. Existing 629-source labels split 440 train / 94 val / 95 test; all 189 nontraining images are excluded from development. Power banks/enclosed products need an explicit target decision rather than guessed internal battery boxes.

## Benchmark protection and independence

The new protected manifest locks 2051 unique existing images: all prior protected records/failures, Phase 12 validation/test/regression references, all 262 Phase 13 test images, the 93 source regression images and both TACO batteries. All referenced paths/hashes and prior Phase 12/13 experiment files are frozen. Development candidates pass exact/raw hash, capture-group and rotation-aware near-duplicate guards. Known physical identities and photographer independence are incomplete for web images. The 93+2 and previous internal test results are regression measurements because their aggregate outcomes are already known; they are not a fresh independent test set. Fresh source-separated test count is zero.

## Annotation availability and stopping rule

There are 440 development battery-product images, but zero reliable cross-domain battery detection annotations. The full cached TACO COCO metadata contains only two battery boxes (image IDs 82 and 456), both already locked; no unused battery boxes are hidden in that cache. RecyBat supplies same-domain source boxes, which cannot supply the missing diverse positives. Image-level labels, model boxes and blank labels are not converted into verified detection labels. With no adequate cross-domain boxes, zero recovery runs are authorized by readiness; automatic batch-size selection, early stopping and the 30-epoch recovery limit are therefore not invoked. Missing fresh test data is a separate evaluation limitation, not the sole training blocker.

## Human annotation queue and exact next-data requirements

human_annotation_queue.csv has 540 pending rows: 440 battery-product candidates and 100 former training controls needing exhaustive battery-absence review. Priority P0 includes selected clutter/multiple-cell/nonwhite-background examples and unrelated-object controls; annotations and target-scope decisions remain empty. Fifteen positive contact sheets and four negative-candidate sheets reuse original paths. Source license/URL/hash, resolution, future split, capture group, subtype, occlusion, annotator and reviewer fields are retained. Future split stays unassigned. Machine predictions are not inserted into annotation_file or box_count.

Planned pilot requirements (collection targets, not existing counts or accuracy guarantees): 200 diverse positive train + 50 positive validation images; 100 train + 50 validation verified battery-negative images; development captures spanning at least two independently documented non-conveyor families. Reserve a fresh third-source test of 100 positives + 50 negatives, with no photographed object/capture overlap. Target small-battery coverage 40/10/20 and mixed-material positives 40/10/20 across train/val/test; these subsets can overlap. Define small using annotated area after 640px letterboxing. Include all five materials, cans/containers/tools, multiple cells, occlusion and variable illumination. Exhaustively box every supported visible battery; record eligibility for enclosed products and unknown objects. All annotations need independent reviewer checks, and deployment-intended photos require cleared rights. annotation_requirements.json records the plan. These targets do not retroactively label the current queue or justify ignoring remaining field-validation uncertainty.

## Compatible baseline comparison

| Frozen image set | n | Old classifier P(battery)>=0.5 | Phase 13 detector | Scope |
| --- | --- | --- | --- | --- |
| RecyBat test (now regression) | 182 | 0/182 | 176/182 | Image-level source proxy |
| Old-source battery products (regression) | 93 | 93/93 | 0/93 | Image-level source proxy |
| TACO batteries (regression) | 2 | 0/2 | 0/2 | Both explicitly annotated batteries missed |

The same regression image IDs are used in each row. The historical generic review rule P(material_candidate)<0.8 reviews 39/182 RecyBat battery images, 93/93 legacy battery-product images, and 1/2 TACO battery scenes; that broader rule is not battery-specific recognition. Development comparison on identical 25 selected images recognizes 19/19 legacy and 0/6 RecyBat with the classifier, versus 0/19 and 6/6 with the detector. Both models have seen their respective training-source examples; this diagnostic contrast is not an independent accuracy claim. There is no corrected-pipeline candidate and no newly trained recovery model to compare.

## Preserved detector metrics, not new independent results

| Measurement | Frozen Phase 13 result |
| --- | --- |
| Internal mAP50 | 95.46% |
| Internal mAP50-95 | 78.26% |
| Image-level recall / FN rate | 96.70% / 3.30% |
| Object IoU50 precision / recall | 98.88% / 89.80% |
| Nominal valid-material false-positive rate | 0/60; 12 images per category; source labels do not establish safety |
| All battery-negative controls false-positive rate | 0/80; includes 20 unsupported controls |
| Small batteries | 0 small GT battery boxes; sensitivity not measured |
| Mixed TACO scene | 0/1 image detected; only one mixed regression example |
| Cross-source product recall / TACO recall | 0/93 / 0/2; now regression-only |
| Checkpoint | 5,435,141 bytes; SHA 6e8ec745719160472b1e68088833e8cc69e6bcadcf459203d44a25fd4f739519 |
| GPU inference median | 5.426 ms/image, warmed framework FP32 batch eight |
| End-to-end inference | 21.402 ms/image, Phase 13 decode/preprocess included |

No new test-set mAP, small-object performance or recovery improvement is fabricated. Current development raw-forward timings are diagnostic and not substituted for the previous warmed latency benchmark. No browser/mobile latency or contamination labels are available.

## Storage, preservation and verification

Phase 13.1 growth at report measurement: 10,137,486 bytes. Conservative cumulative acquisition peak plus post-cleanup phase growth: 877,917,075 / 5,000,000,000 bytes. No dataset/weight download, checkpoint overwrite, source-image duplicate tree, offline augmentation or protected-data deletion. All previous checkpoints/results and report digests remain unchanged. completion_verification.json records tests, queue separation, frozen hashes and no application changes.

## Recommendation

Retain the Phase 13 checkpoint as a failed research artifact; abandon its current weights as a deployment candidate. Keep hazard inference inactive. Continue declaration-based safety screening, server-side policies and admin review. Do not start another recovery iteration until suitable annotated development data exists and a separate next phase is requested. Battery recognition cannot certify B3, chemical or infectious safety and cannot automatically approve materials. No frontend, backend, Convex, SABER integration or production setting changed.
