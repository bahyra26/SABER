"""Generate the Phase 13 report from frozen measurement artifacts."""
import csv
import json
from collections import Counter
from phase13_hazard import OUT, AI, read, save, budget, freeze_check


def percent(x):
    return 'unavailable' if x is None else f'{100*x:.2f}%'


def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |',
                      *['| '+' | '.join(str(x) for x in row)+' |' for row in rows]])


def report():
    freeze_check()
    audit=read(OUT/'audit.json');ready=read(OUT/'readiness.json')
    candidate=read(OUT/'candidate_metrics.json');baseline=read(OUT/'baseline_metrics.json')
    fixed=read(OUT/'baseline_fixed_policy_metrics.json')
    valid=read(OUT/'valid_material_control_metrics.json')
    training=read(OUT/'training_summary.json');stats=read(OUT/'annotation_statistics.json')
    storage=budget();save('storage_usage.json',storage)
    primary=candidate['primary'];loc=candidate['localization'];old=candidate['old_battery_source']
    taco=candidate['source_heldout_taco'];mapping=read(OUT/'class_mapping.json')
    negative_receipt=read(OUT/'agent_negative_review.json')
    samples=[json.loads(line) for line in (OUT/'gpu_samples.jsonl').read_text().splitlines()]
    gpu={'samples':len(samples),'max_total_device_memory_used_mib':max(s['total_device_memory_used_mib'] for s in samples),
         'mean_sampled_device_utilization_percent':sum(s['device_utilization_percent'] for s in samples)/len(samples),
         'max_sampled_device_utilization_percent':max(s['device_utilization_percent'] for s in samples),
         'scope':'10-second samples starting after training began; whole device includes other processes, not continuous telemetry.'}
    save('gpu_summary.json',gpu)
    source_rows=[]
    for source,s in stats.items():
        source_rows.append([source,s['images'],s['splits'].get('train',0),s['splits'].get('val',0),s['splits'].get('test',0),str(s['objects'])])
    compare=[]
    for name,m in [('Previous classifier, battery-specific validation threshold',baseline['battery_primary']),
                   ('Previous classifier, fixed battery probability >=0.5',fixed['primary_probability_05']),
                   ('Previous classifier, historical generic review rule',baseline['historical_generic_review_on_primary']),
                   ('New battery detector',primary)]:
        compare.append([name,m['images'],percent(m['precision']),percent(m['recall']),percent(m['f1']),m['fn'],m['fp'],percent(m['false_positive_rate'])])
    bsource=baseline['source_buckets']
    sourcetable=table(['Source bucket','n','Battery recognition','Medical top-1','Generic review'],
        [[k,v['images'],percent(v['battery_recognition_at_validation_threshold']),percent(v['medical_recognition_top1']),
          percent(v['generic_review_rate_historical_Pmaterial_below_08'])] for k,v in bsource.items()])
    limits=['Only visible battery detection is trained. Medical/sharp/symbol/contamination targets remain unavailable.',
        'RecyBat conveyor background and physical battery identity proxies limit independence; no independent UMKM field set.',
        'Zero specialist human verification; source labels and thumbnail agent-negative reviews are provisional.',
        'No small battery (<32^2 pixels at 640px) in this selected evaluation establishes small-object sensitivity.',
        'Image rights flags do not establish deployment clearance; all negative controls remain research-only.',
        'No chemical, infectious, B3, container-history or material publication certification.',
        'One seed; no repeated-run uncertainty, ONNX parity or browser/mobile latency measurement.']
    save('model_limitations.json',limits)
    save('deployment_eligibility.json',{'eligible':False,'activated':False,'reasons':limits,
          'rights_candidate_manifest':'deployment_candidates_manifest.json',
          'pretrained_weight_terms':'https://www.ultralytics.com/license',
          'mandatory_controls':['seller declarations','server-side policies','admin verification']})
    rights=read(OUT/'deployment_candidates_manifest.json')
    failure=read(OUT/'failure_case_inventory.json')
    lines=[
    '# SABER AI Phase 13: visible hazard indicator screening',
    'A battery-only offline research detector completed GPU training and validation-selected evaluation. Other requested targets did not pass their annotation-readiness gates. No model is activated. A negative result is not evidence of chemical, biological, infectious or B3 safety, and cannot approve a listing.',
    f"**Critical result: candidate source-shift evaluation fails. It detects {round(old['image_recall']*old['images'])}/{old['images']} previously held-out web-source batteries and {round(taco['image_recall']*taco['images'])}/{taco['images']} TACO battery scenes at the frozen threshold. Strong RecyBat internal metrics do not establish a usable general hazard screen. Keep the existing model and this candidate separate and inactive.**",
    '## 1. Existing system and preservation',
    'The previous experimental safety model is a four-way YOLO26n-cls classifier at 224px: battery_review, medical_review, unsupported_review, material_candidate. It supplies no localization, exposed-needle guarantee or chemical measurement. The existing suitability/safety engines use deterministic seller/reviewer declarations and trusted moderation, not pixel-based chemical tests. None of those application components changed.',
    'Historical strict-FP32 evaluation: top-1 646/675 (95.70%); provisional generic-review recall 95/95 batteries and 138/138 medical images; nominal material false review 51/352 (14.49%). Those source-specific results did not establish field readiness. The current phase reruns compatible baselines on new, explicitly enumerated images below.',
    f"Verified {audit['inventory_count']:,} inventory records; {audit['hazard_images']:,} hazard image paths, SHA-256 digests, dimensions and decodes; {audit['protected_images_checked']:,} protected image hashes. Pre-cleanup protected model/checkpoint/annotation hashes and every Phase 12 experiment file are frozen in audit.json and verified again after evaluation. Phase 12 checkpoints, predictions, reports, regression cases and datasets remain unchanged.",
    '## 2. Actual datasets and unified annotations',
    table(['Dataset','Images','Original train','Original val','Original test','Normalized object counts'],source_rows),
    'RecyBat24 contributes 1,200 images and 1,240 battery boxes (440 cylindrical, 400 pouch, 400 prismatic boxes). Open Images has 319 scenes: 300 equipment-only, 17 syringe-only, two co-occurring; 664 equipment boxes and 28 syringe boxes. Nineteen syringe scenes split 13/3/3. The broad Medical equipment label is not a waste/sharps label. Existing safety data supplies 629 image-labeled battery and 532 medical examples without boxes.',
    'The 36 TACO scenes contain 283 total object boxes, including two batteries and 138 broken-glass instances in 15 scenes. Aerosols, gloves and blister packaging are not inferred contaminated or infectious. HAZMAT13 has 39 scenes and 13 filename subtypes, no boxes. Agent inspection found multiple symbols in several scenes, so filenames are not exclusive whole-image labels. Original subtype metadata and source annotations remain intact.',
    'Every existing COCO box is finite, positive and within image bounds (0.05px rounding tolerance). Detector boxes use the original COCO boxes; no new segmentation-to-box pseudo-labels are invented. Source polygons/RLE remain in frozen originals. Dimensions are checked against decoded images. A stratified 80-image, three-sheet agent review checks sample box alignment, visibility, mixed scenes and occlusion; it is not an exhaustive human label audit. Unannotated objects remain unknown.',
    '## 3. Optional gap recovery',
    'No ROBOFLOW_API_KEY was available in the process environment or repository root environment files. Official API probes for MedBin and GHS returned HTTP 401; no authenticated export, bypass or paid inference was used. optional_recovery.json records the attempts. Their public pages are readable and list CC BY 4.0, which does not provide access credentials or clear unseen annotations. No dataset download was required.',
    '## 4. Supported classes and affected blockers',
    table(['Target','Disposition'],[['battery','Train one detector class using 1,240 source boxes.'],*[[k,v] for k,v in mapping['exclusions'].items()]]),
    'Syringe is retained only as a provisional medical_sharp mapping in the inventory, not a verified exposed-needle label. Additional agent inspection covers all 19 syringe scenes: some syringes are capped, packaged or lack needles; several multi-syringe photos appear only partly boxed. Whole-syringe boxes do not localize needle tips. Thirteen training scenes and three each validation/test are insufficient for a meaningful sharps experiment. Broad equipment images are unsuitable substitutes. A separate medical_item detector is deferred until its review target and exhaustive annotation policy are defined. Contamination remains an independent, unsupported research objective.',
    '## 5. Negative controls',
    f"All {len(negative_receipt['decisions'])} negative candidates were viewed on eight indexed contact sheets. The agent assessed only visible battery absence at thumbnail resolution (maximum 295x180), not safety or absence of all hazards. Human verification remains zero. Paper/carton, textile, wood, plastic and organic groups each contribute 36 candidates; another 50 show glass, cans and shoes. Ordinary containers, packaging, cylindrical lookalikes and a pictured tool are present. Some organic examples visibly decay, and some glass is broken: they remain battery-only negatives, never safe-material labels.",
    'Fully visible simple objects provide provisional research controls. Hidden/tiny/occluded batteries can still be missed by this review. General Open Images scenes and partially annotated medical/TACO scenes are not inserted as empty-label detector training negatives. Known historical failures are excluded from training and tuning.',
    '## 6. Frozen splits, licensing and leakage',
    table(['Split','Images','Battery-positive images','Battery boxes','Negative controls'],
          [[s,v['images'],v['positive_images'],v['boxes'],v['images']-v['positive_images']] for s,v in ready['splits'].items()]),
    'Original split memberships are retained. RecyBat unit identifiers are normalized across original train/val archive prefixes so related captures cannot cross splits. Exact processed/raw SHA, capture/split/near groups and orientation-aware dHash <=8 are checked; zero selected cross-split near pairs. RecyBat uses object-crop hashes to avoid conveyor-background chaining. Training candidates are checked against protected benchmarks, and all known failures are excluded from training/threshold tuning. Unknown physical identities in web collections cannot be proven independent.',
    f"research_manifest.json includes source labels, URLs, hashes, subtypes, original memberships, box IDs and review status. The separate image-rights candidate manifest contains {len(rights)} RecyBat positives and no eligible negative controls; it cannot support deployment-intended training. All {len(rights)} remain pending human QC. Mixed/unresolved negative-source rights keep the actual experiment research-only.",
    'RecyBat CC-BY-4.0 attribution and original DOI are preserved. Open Images attribution/source metadata remains attached. TACO Flickr rights and old web/medical archive image grants remain unresolved. HAZMAT MIT repository metadata is not a universal image-rights guarantee. Pretrained YOLO26n weights and Ultralytics code have separate AGPL-3.0 obligations or require an applicable alternative license; this phase establishes no proprietary deployment license.',
    '## 7. Architecture and actual GPU training',
    'YOLO26n detection is selected because battery boxes are adequate, the installed repository trainer/export family supports it, and 640px preserves more spatial detail than the old 224px center-crop classifier. This is a feasibility choice, not a measured claim of superiority over every architecture. Only a small official 5.54MB pretrained detector was downloaded, with URL and SHA in pretrained_weights.json. The classifier checkpoint was not repurposed as a detector.',
    f"Training: {training['epochs_completed']} epochs, {training['seconds']:.3f} seconds ({training['seconds']/60:.2f} minutes), validation-selected best epoch {training['best_epoch']}. Device RTX 4050 Laptop GPU; image size 640, batch eight, seed 42, AMP, AdamW lr0=0.001, weight decay 0.0005, maximum 30 epochs, patience six. Installed Ultralytics chooses best checkpoint by validation fitness (mAP50-95). Actual resolved arguments are preserved in train/args.yaml, including default warmup and linear LR decay.",
    'Online augmentation only: scale 0.1, translation 0.05, mild saturation/value 0.15; no mosaic, mixup, copy-paste, flips, hue shifts or rotations. Original image files are loaded through a manifest-backed YOLODataset subclass; no image tree, label cache or offline augmentation copy is created. Existing sources and checkpoints are never overwritten.',
    f"GPU evidence: {gpu['samples']} ten-second samples; maximum whole-device memory {gpu['max_total_device_memory_used_mib']} MiB; mean sampled utilization {gpu['mean_sampled_device_utilization_percent']:.1f}%, maximum {gpu['max_sampled_device_utilization_percent']}%. Sampling began after training started and includes other GPU processes. These are not continuous utilization or isolated process-VRAM measurements. Training summary states separately whether PyTorch peak counters were recovered.",
    '## 8. Validation thresholds and baseline comparison',
    f"Checkpoint selection uses validation only. Before test evaluation, select maximum image-level F2 subject to <=5% false battery review on validation negatives; ties prefer the higher threshold. Detector threshold {candidate['threshold']:.8f}; classifier battery-specific threshold {baseline['battery_threshold']:.8f}. The old generic rule P(material_candidate)<0.80 is also retained unchanged. Threshold analysis records every evaluated validation operating point. Test data never selects thresholds or checkpoints.",
    table(['Approach','Test n','Image precision','Image recall','F1','FN images','FP images','Negative FPR'],compare),
    'The battery-specific comparison is target-compatible. Generic review can fire on shoes, glass or another review label and therefore is not battery recognition. Precision/recall here are image-level review proxy metrics, not localization or chemical-safety metrics. Classifier context is 224px center-cropped; detector uses the full letterboxed image.',
    'Baseline threshold 1.0 is a degenerate no-alert operating point: no battery-specific validation operating point has positive recall while satisfying the <=5% negative-review constraint. Fixed probability >=0.5 and four-way top-1 also recognize 0/182 RecyBat test scenes as battery. On the separate 93 old-source battery-product test images both fixed rules recognize 93/93, while the new detector recognizes 0/93. Thus both models show severe source dependence in opposite directions; the candidate is not a general replacement. Fixed-policy diagnostics are derived from saved probabilities and never alter the candidate or selected operating thresholds.',
    '## 9. Detection results and per-class performance',
    table(['Class','Test GT boxes','IoU50 TP','FP boxes','FN boxes','Precision at selected threshold','Recall','F1'],
          [['battery',loc['tp']+loc['fn'],loc['tp'],loc['fp'],loc['fn'],percent(loc['precision']),percent(loc['recall']),percent(loc['f1'])]]),
    f"Framework detection metrics: {json.dumps(candidate['detection_map'],sort_keys=True)}. mAP integrates ranking across confidence; framework headline precision/recall can use its own F1-selected curve point. The table above uses the frozen validation threshold, and must not be confused with framework headline P/R. PR/F1/confidence curves and the localization confusion matrix are saved under test_detection/.",
    f"Primary image confusion (actual negative/positive rows; predicted no-indicator/indicator columns): {primary['confusion_actual_negative_positive_predicted_noindicator_indicator']}. Image false-negative rate {percent(primary['false_negative_rate'])}; false-positive rate on all battery-negative controls {percent(primary['false_positive_rate'])}. Subgroup rates, including the five material categories separately, are in candidate_metrics.json.",
    'confusion_matrix_operating_point.png shows image and localization counts at the frozen validation threshold. The framework test_detection/confusion_matrix.png uses confidence 0.001 and therefore contains many low-confidence false boxes; it is not the operating-point false-review matrix. A visual artifact audit found the three framework label/prediction mosaics byte-identical. They are retained for traceability but excluded as independent predicted-box evidence; numerical saved predictions and custom matching remain the scoring evidence. No source package code was changed to repair those optional mosaics.',
    f"Nominal valid-material controls alone: {valid['candidate']['negative_images']} images (12 per material category), candidate false battery alerts {valid['candidate']['fp']} ({percent(valid['candidate']['false_positive_rate'])}); historical classifier generic false reviews {valid['baseline_historical_generic_review']['fp']} ({percent(valid['baseline_historical_generic_review']['false_positive_rate'])}). The additional 20 glass/can/shoe controls are excluded from this valid-material denominator. These source-category labels and agent battery reviews do not establish safety or listing approval.",
    '## 10. Small objects and source generalization',
    f"Small box definition is area <32^2 after proportional 640px letterbox scaling. Primary test has {loc['small_objects']} small battery boxes, so small-object recall is {percent(loc['small_recall'])}. The inventory contains small medical/glass objects but those cannot establish small-battery performance. Preliminary small_at_640 metadata assumes square normalization; evaluation recomputes correct longest-side scaling from source dimensions. Future preparation is corrected; frozen training rows remain unchanged, and this metadata never affects optimization.",
    f"Source-held-out TACO: {taco['images']} battery scenes, image recall {percent(taco['image_recall'])}; localization {json.dumps(taco['localization'],sort_keys=True)}. Both original TACO memberships remain in metadata, but none enters training or tuning. This is a tiny source-shift diagnostic, not a validated generalization estimate. Candidate old-battery-source test recall: {percent(old['image_recall'])} on {old['images']} images. Historical failures are excluded from that denominator and reported separately; the previous classifier has trained on this source family.",
    'Baseline source-bucket measurements:',sourcetable,
    'Medical equipment review is a broad source proxy. A low medical top-1 rate on Open Images and a high rate on the old controlled collection can reveal source shift. Generic review of a HAZMAT scene does not establish warning-symbol detection. The new battery detector has unavailable capability for medical items, sharps, symbols and contamination; those targets are not scored as successful negative safety decisions.',
    '## 11. Mixed scenes and known failures',
    f"TACO mixed-scene identifiers: {taco['mixed_scene_ids']}. They contain both battery and other material/object annotations. Per-image outcomes: {json.dumps(taco['per_image'],sort_keys=True)}. Compatible baseline battery-source measurements: {json.dumps(baseline['compatible_external_battery'],sort_keys=True)}. Source localization and image decisions are retained per image in candidate_metrics.json; no synthetic copy-paste scene is used. These two scenes cannot support an independent mixed-UMKM performance claim.",
    f"Known hazard regression outcomes: {json.dumps(candidate['known_hazard_failures'],sort_keys=True)}. The protected shoe cases and all Phase 12 regression artifacts remain intact and are not relabeled as hazard data. failure_case_inventory.json records {len(failure)} image/localization/source disagreements, with IDs, original annotations, confidence and indexed gallery. Multiple entries may refer to one image; entry count is not a unique error-image count. No test labels or operating thresholds are changed after inspection.",
    'The agent viewed all five error sheets. RecyBat errors include touching/multiple cylindrical cells and low-contrast pouch/prismatic batteries. The 93 old-source labels cover battery products, including enclosed power banks and lead-acid/phone/laptop packs, rather than 93 expert-verified exposed cells. Clearly visible cylindrical batteries are also missed, along with both actual TACO batteries. Source/background/scale confounding is plausible, but no causal mechanism is proven. agent_failure_review.json records this distinction without changing frozen labels.',
    '## 12. Footprint and latency',
    f"Best checkpoint: {training['best_bytes']:,} bytes, SHA-256 `{training['best_sha256']}`. Detector parameters: {candidate['parameters']:,}. Timings: {json.dumps(candidate['latency'],sort_keys=True)}. FP32 batch-eight framework inference timings include no browser or mobile runtime guarantee. End-to-end timing includes decode, preprocessing and prediction orchestration. No new ONNX export or dedicated inference server is created.",
    '## 13. Additional storage',
    f"Phase 13 AI workspace growth at report measurement: {storage['phase13_growth_bytes']:,} bytes. Conservative cumulative acquisition peak + Phase 12/13 growth: {storage['conservative_cumulative_additional_bytes']:,} / 5,000,000,000 bytes. Full prior peak remains charged; no ledger reset or legacy pre-cleanup baseline is used to authorize growth. A 300MB reserve was checked before training and budget checked each epoch. No source/model deletion or redundant dataset copy occurred.",
    '## 14. Review outcomes and deployment eligibility',
    f"Offline outcome counts: {candidate['offline_outcomes']}. Supported outcomes are visible_hazard_indicator_detected, no_supported_indicator_detected, uncertain and unavailable. Confidence between half the selected threshold and the threshold is a provisional uncalibrated uncertain band; binary indicator metrics above use the selected threshold and count this band separately. Unsupported target families are unavailable. No-supported-indicator means only that the supported battery indicator was not detected.",
    'A negative prediction never means chemically safe, B3-free, infection-free or approved for publication. Seller declarations, server-side policies and admin verification remain mandatory. Deployment eligibility fails: missing expert QC, incomplete rights-compatible negatives, source shifts, missing target classes and independent UMKM validation. No frontend, backend, Convex, integration, production setting or public deployment changed.',
    '## 15. Verification and reproducibility',
    'Protocol tests cover box geometry, hash/capture leakage, known failure exclusion, threshold constraints, one-to-one localization and review-only outcomes. Existing Phase 12 and acquisition protocol tests are rerun. completion_verification.json records current frozen hashes, manifest/checkpoint integrity, artifacts and budget. Source annotations are provisional, and no human verification is fabricated.',
    'Run the existing ai/.venv Python with phase13_hazard.py prepare; inspect galleries and create an explicit agent receipt; build; train; evaluate_phase13_hazard.py; report_phase13_hazard.py. This research builder accepts the agent receipt only and cannot manufacture human verification. A later human-reviewed dataset requires a separately versioned protocol. Use a fresh experiment path for a new run. Existing prepare/train/evaluation outputs refuse reuse. The preliminary negative list is retained; final selection matches normalized material labels rather than heterogeneous raw source strings.',
    '## 16. Recommended next phase',
    'Collect expert-reviewed, rights-cleared Indonesian UMKM mixed scenes with batteries occupying a small frame fraction. Define exposed-sharp and medical-item targets, obtain authenticated MedBin/GHS exports if authorized, annotate every supported target exhaustively, and acquire independently sourced negative controls. Use separate source/capture-held-out evaluation and repeated seeds before considering private ONNX parity checks. Keep this candidate inactive.',
    'Sources: [RecyBat24 frozen record](https://zenodo.org/records/15232653), [YOLO26 detection documentation](https://docs.ultralytics.com/models/yolo26/), [Ultralytics license](https://www.ultralytics.com/license), [MedBin public metadata](https://universe.roboflow.com/uob-ylti8/medbin_dataset), [GHS public metadata](https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy). Local source records preserve the version and attribution; newer dataset versions are not silently substituted.'
    ]
    if training.get('summary_recovered_after_posttraining_error'):
        lines.insert(-2,'Training-summary recovery: the first wrapper referenced trainer.best_epoch, which this installed version stores on trainer.stopper. Training, checkpoint validation and final weights completed before that bookkeeping error. Original console evidence is retained. Duration and selected epoch were recovered from the training CSV and console without retraining or test-driven selection. Framework optimizer stripping also clears saved stopper metadata. Duration covers cumulative epoch time, excluding final best-checkpoint validation and wrapper teardown. PyTorch peak counters from the exited process are unavailable; GPU sampling is reported instead. The wrapper is corrected for future runs.')
    path=AI/'docs/PHASE13_HAZARD_SCREENING_REPORT.md'
    path.write_text('\n\n'.join(lines)+'\n',encoding='utf-8')
    print(path)


if __name__=='__main__':
    report()
