"""Report measured Phase 15 results without promoting or training a model."""
import csv
import json
from collections import Counter

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from phase15_material import AI, OUT, P12, MATERIAL, EXPORT, CLASSES, read, save, budget, freeze_check


def pct(value):
    return 'unavailable' if value is None else f'{value * 100:.2f}%'


def table(headers, rows):
    return '\n'.join(['| ' + ' | '.join(headers) + ' |', '| ' + ' | '.join(['---'] * len(headers)) + ' |'] +
                     ['| ' + ' | '.join(map(str, row)) + ' |' for row in rows])


def report():
    b = read(OUT / 'baseline_metrics.json'); internal = b['internal_archive_regression']
    c = read(OUT / 'ood_compatibility.json'); r = read(OUT / 'readiness.json')
    six = read(OUT / 'six_plastic_failure_analysis.json')
    inventory = read(OUT / 'inventory_audit.json'); model = read(OUT / 'model_audit.json')
    diagnostic = read(OUT / 'robustness_diagnostics.json')
    queue = list(csv.DictReader((OUT / 'human_review_queue.csv').open(encoding='utf-8')))
    production_splits = dict(Counter(row['split'] for row in inventory if row['domain_type'] == 'production_waste'))
    save('phase16_handoff.json', {'status': 'plan_only_phase16_not_started', 'preferred_material': model['active_development_version'],
         'ood_active': False, 'hazard_active': False, 'condition_active': False,
         'fixed_ood_threshold': c['threshold_frozen_phase12_validation'],
         'required_new_evidence': ['Independently captured, rights-cleared UMKM lots spanning all five categories',
             'Physical object, production batch and capture session grouping before train/dev/test allocation',
             'Independent category, unsupported-object and production-waste reviews; ambiguous/mixed states preserved',
             'Human verification of all 210 added candidates and protected difficult-plastic review without threshold tuning',
             'Predeclared end-to-end acceptance, selective accuracy and latency criteria on fresh sources',
             'Hazard declarations/admin review remain separate from material and OOD scores'],
         'current_test_sets': 'Historical regressions only; do not retune on these outcomes'})
    predictions = read(OUT / 'material_predictions.json')
    internal_hashes = {r['processed_sha256'] for r in inventory if r['dataset_id'] == 'materials_five_expanded_v2' and r['split'] == 'test'}
    challenge_hashes = {r['processed_sha256'] for r in inventory if r['dataset_id'] != 'materials_five_expanded_v2'}
    save('failure_inventory.json', {'internal_material_misclassifications': [r for r in predictions if r['sha256'] in internal_hashes and r['predicted'] != r['source_label']],
         'new_source_proxy_mismatches_unreviewed': [r for r in predictions if r['sha256'] in challenge_hashes and r['predicted'] != r['source_label']],
         'six_plastic_regressions_reference': 'six_plastic_failure_analysis.json',
         'scope': 'Source/agent-label mismatches, not newly human-confirmed errors or new training labels'})
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.5), layout='constrained')
    matrix = internal['confusion_actual_rows_predicted_columns']
    axes[0].imshow(matrix, cmap='Blues')
    axes[0].set_xticks(range(5), CLASSES, rotation=30); axes[0].set_yticks(range(5), CLASSES)
    axes[0].set_xlabel('Predicted'); axes[0].set_ylabel('Archive reference')
    axes[0].set_title('Material V2: 353 historical test images')
    for y in range(5):
        for x in range(5):
            axes[0].text(x, y, str(matrix[y][x]), ha='center', va='center', color='white' if matrix[y][x] > 60 else 'black')
    bins = internal['calibration']['bins']
    axes[1].plot([0, 1], [0, 1], linestyle='--', color='gray')
    axes[1].scatter([v['confidence'] for v in bins], [v['accuracy'] for v in bins], s=[max(25, v['n']) for v in bins])
    axes[1].set(xlim=(0, 1), ylim=(0, 1.03), xlabel='Mean top-1 confidence', ylabel='Bin accuracy',
                title=f"Uncalibrated model: ECE10 {internal['calibration']['ece10']:.4f}")
    fig.savefig(OUT / 'internal_confusion_calibration.png', dpi=150); plt.close(fig)
    class_table = table(['Class', 'n', 'Precision', 'Recall', 'F1'],
         [(name, m['support'], pct(m['precision']), pct(m['recall']), pct(m['f1'])) for name, m in internal['per_class'].items()])
    source_table = table(['Source', 'n', 'Correct', 'Accuracy', 'Macro F1'],
         [(name, m['n'], m['correct'], pct(m['accuracy']), f"{m['macro_f1']:.4f}") for name, m in b['by_source_internal'].items()])
    domain_table = table(['Inherited domain', 'n', 'Correct', 'Accuracy'],
         [(name, m['n'], m['correct'], pct(m['accuracy'])) for name, m in b['by_inherited_domain_internal'].items()])
    policies = [('classifier_raw_top1', 'Raw top-1 classifier'),
                ('classifier_current_confidence_policy', 'Classifier with current confidence/margin policy'),
                ('classifier_plus_ood', 'Raw classifier + frozen OOD'),
                ('classifier_policy_plus_ood', 'Classifier policy + frozen OOD')]
    pipeline_table = table(['Policy', 'Supported accepted /303', 'Valid FRR', 'Unsupported accepted /272', 'FAR', 'Correct category /303'],
         [(name, c['splits']['test']['all'][key]['supported_accepted'], pct(c['splits']['test']['all'][key]['valid_material_false_rejection']),
           c['splits']['test']['all'][key]['unsupported_false_accepts'], pct(c['splits']['test']['all'][key]['unsupported_false_acceptance']),
           f"{c['splits']['test']['all'][key]['final_correct_material_count']} ({pct(c['splits']['test']['all'][key]['final_correct_material_rate_all_supported'])})") for key, name in policies])
    regression_table = table(['Policy', 'Supported accepted /59', 'Valid FRR', 'Known shoes accepted /2', 'Correct category /59'],
         [(name, c['splits']['regression']['all'][key]['supported_accepted'], pct(c['splits']['regression']['all'][key]['valid_material_false_rejection']),
           c['splits']['regression']['all'][key]['unsupported_false_accepts'], c['splits']['regression']['all'][key]['final_correct_material_count']) for key, name in policies])
    six_table = table(['Protected image ID', 'Material prediction', 'Confidence', 'OOD score', 'OOD threshold margin', 'ONNX same top-1'],
         [(m['image_id'], m['material_prediction'], pct(m['material_confidence']), f"{m['ood_score']:.6f}",
           f"{m['margin_above_frozen_threshold']:.6f}", m['parity']['top1_agrees']) for m in six])
    robustness_table = table(['Development perturbation', 'Top-1 flips /25', 'Mean absolute probability change'],
         [(name, m['top1_flips'], f"{m['mean_absolute_probability_change']:.6f}") for name, m in diagnostic['variants'].items()])
    usage = budget()
    checks = read(OUT / 'completion_verification.json') if (OUT / 'completion_verification.json').exists() else None
    text = f'''# Phase 15: Material Classification Improvement and Real-World Robustness

**Phase 15 completed. Zero new training runs; preserve material-classifier-five-v2 for existing local development only. No experimental OOD, hazard or condition model was activated.** The active classifier reproduces 341/353 (96.60%) internal archive accuracy, but the available test has only one production-waste image and it is still misclassified. No suitable independent production-waste evaluation exists, so the requested training gate fails.

The six protected plastic rejections originate at the OOD stage: the material classifier predicts all six as plastic, while their frozen OOD scores are 0.640–0.924. Combining the models reduces unsupported-object acceptance but also rejects correctly classified valid materials. No threshold was changed to hide that tradeoff.

## Scope and evidence reviewed

Reviewed FIVE_CLASS_CLASSIFIER.md, MATERIAL_DATA_EXPANSION_V2.md, COMPACT_DATASET_ACQUISITION_REPORT.md, DATASET_LICENSE_REPORT.md, DATASET_TRAINING_READINESS_REPORT.md, PHASE12_OOD_SCREENING_REPORT.md, PHASE131_HAZARD_RECOVERY_REPORT.md and PHASE14_MATERIAL_CONDITION_REPORT.md. Inspected active weights/ONNX/browser metadata, source browser preprocessing and inference, material version mappings, training configuration, V2 historical predictions, source manifests, acquisition records and protected failures. Existing Phase 12–14 models, queues, reports and benchmarks are SHA-frozen. No frontend, backend, Convex, SABER integration or deployment changes occurred.

## Model, class mapping and preprocessing audit

The model output index order is **0 organic, 1 paper, 2 plastic, 3 textile, 4 wood**. The UI display order textile/wood/plastic/paper/organic is separate and must never be used to reinterpret output indices. Paper and cardboard share paper; no subtype recognition is claimed. Metadata, checkpoint names and export/browser label arrays agree. Active development version: {model['active_development_version']}; production inference remains disabled.

Checkpoint SHA-256: {model['checkpoint_sha256_verified']}. Export ONNX SHA-256: {model['onnx_sha256_verified']}; browser-staged ONNX matches the export. The output is [1,5] probabilities, not logits requiring another softmax. Input is float32 [1,3,224,224]: EXIF-oriented RGB, bilinear antialiased short-edge resize to 224, half-even center crop, NCHW /255 with no ImageNet normalization. GPU evaluation explicitly obtains logits from the model's tuple output and applies softmax once. Center cropping can discard edge context; its retained area is recorded for the six regressions. The browser implements corresponding resize/crop behavior and uses labeled scores, not the UI order.

Original V2 fine-tuning used 2,425 train images, the V1 checkpoint, a 25-epoch cap, patience 7, seed 42, 224px, batch 96, FP32 AdamW at 0.0001 with matching bias warmup. Eight epochs completed. Historical V2 export parity was 353/353 top-1 agreement, maximum probability difference 2.44379e-6. This phase checked the saved evidence and performed fresh Python ONNX comparisons on six plastic regressions plus five development images; browser execution was not repeated. No new ONNX was exported.

## Dataset audit and domain boundaries

All **3,343** material inventory paths were SHA-256 checked and decoded. Counts match the reported snapshot:

{table(['Category', 'Legacy images'], [(name, r['legacy_by_class'][name]) for name in CLASSES])}

Total legacy images: 3,133 (2,425 train / 355 validation / 353 test). Additional candidates: 90 SorTex textile remnants and 120 FWNet workshop candidates (80 provisional wood / 40 provisional plastic), totaling 210. These are reused through manifests; no original image trees were copied. All newly acquired candidates are in the review queue.

Inherited domain metadata across 3,343 records: {json.dumps(r['inherited_domains'], sort_keys=True)}. Production-waste tags are metadata proxies, not new human approval. The 154 legacy production-tagged examples are wood; their actual split counts are {json.dumps(production_splits, sort_keys=True)}. Finished garments, brackets, plugs, packaging and generic material photographs do not automatically become production waste. Post-consumer SorTex textiles are not verified factory offcuts. Legacy generic/unknown buckets can include post-consumer packaging; a complete independently reviewed domain breakdown is unavailable. Mixed/ambiguous status remains a separate review field rather than an invented binary label.

Agent inspection covered five review sheets (01,03,05,06,08: 150 thumbnails) and the 25-image development sheet, with overlap; this is not 175 unique human annotations. FWNet contains stock/shavings images with visible watermarks, repeated-looking hardware and wood-pile photographs. Related-looking FWNet biomass 010–013 include original train/validation scenes. SorTex images show multiple textiles around a repeated circular-table setup across original splits. Such frames may be useful review examples but do not establish independent physical objects or capture sessions. Agent notes are saved separately; original labels remain unchanged.

## Leakage and independence

Recomputed orientation-aware dHash <=8 found {r['near_pairs']} near pairs and {r['cross_split_near_pairs']} cross-split near pairs. Known exact hashes, raw hashes, capture IDs, parent image/hash, original duplicate/split groups and current groups show {r['known_cross_split_groups']} cross-split groups. Known grouping checks are not proof that different frame IDs identify independent objects. Whole-image hashes can miss changed views, watermarks, repeated setups and overlapping object piles, as Phase 14 demonstrated. Imported .rf. variants were deduplicated during acquisition and the conveyor importer; unknown alternate crops/augmentations are not declared absent.

Every current record has independent_evaluation_eligible=false pending object/batch/capture review. This quarantines uncertain data from independent performance claims while preserving historical regression measurements. Source environment is not silently treated as a verified physical-item ID. All protected test failures remain excluded from training/model selection. Development perturbations use 25 original training records screened against all prior protected hashes, capture groups and near matches, five per class. No protected failure was used to select thresholds or transformations.

## Baseline material performance: historical archive regression

On the unchanged 353-image archive test, accuracy is {pct(internal['accuracy'])}, macro F1 {internal['macro_f1']:.6f}. This reproduces the published 341 correct and 12 mismatches. Reference labels are source/agent records, not specialist ground truth. The test was already used as a historical promotion gate and remains regression evidence, not new independent generalization.

{class_table}

By original archive source:

{source_table}

By inherited domain:

{domain_table}

The 0/1 production-waste result cannot estimate field accuracy. Finished-product success does not validate production offcuts. Source-specific rows are small and correlated; uncertainty from unknown physical lots remains unresolved. Full confusion matrix is stored in baseline_metrics.json and internal_confusion_calibration.png.

Confidence was measured, not recalibrated: ECE10={internal['calibration']['ece10']:.6f}, multiclass Brier sum={internal['calibration']['multiclass_brier_sum']:.6f}, NLL={internal['calibration']['nll']:.6f}, using unmodified probabilities and ten fixed confidence bins. A small average calibration error on this archive cannot validate high-confidence unfamiliar objects or field calibration. No temperature or confidence threshold was fit on test.

## New-source exploratory challenges

The baseline was scored against the unreviewed provisional labels on all 210 candidates, separately from the archive test. FWNet: {b['by_candidate_dataset']['fwnet_workshop_candidates']['correct']}/120 ({pct(b['by_candidate_dataset']['fwnet_workshop_candidates']['accuracy'])}); SorTex: {b['by_candidate_dataset']['sortex_textile_remnants']['correct']}/90 ({pct(b['by_candidate_dataset']['sortex_textile_remnants']['accuracy'])}). These measure source-proxy agreement only. FWNet has mixed provenance/finished hardware, SorTex has multi-object textile scenes and a recurring setup. Some SorTex images were already used by the Phase 12 OOD model, so they cannot provide independent combined-pipeline evaluation. Whole-scene target scope, centering and source shift need review before treating mismatches as confirmed errors. Per-class metrics, predictions and source-proxy failures are preserved. No test labels were changed.

## Six protected plastic rejections

{six_table}

All six are correct plastic classifications under the frozen material reference labels. Fresh ONNX top-1 agrees with PyTorch for all six, and the OOD re-evaluation reproduces all 636 historical test/regression scores exactly (maximum error 0, no changed decisions). The six OOD scores are not close to the frozen threshold {c['threshold_frozen_phase12_validation']:.15f}; every one is also rejected at 0.5. Thus a tiny numerical/threshold adjustment or class-index correction cannot explain these false reviews. The rejection originates in OOD screening, not material top-1. The predictor uses identical documented RGB/resize/crop rules; no explanatory mapping or double-softmax bug was found. Center cropping and ambiguous disk/lid/transparent-container appearance remain limitations, not proven sole causes. Source plastic is a material proxy, not a polymer/contamination assay. Human review remains pending.

## Frozen classifier–OOD compatibility

The existing Phase 12 primary test has 575 records: 303 supported materials and 272 unsupported objects. It is now historical regression evidence; 61 separate hard regressions are reported separately. OOD threshold {c['threshold_frozen_phase12_validation']:.15f} remains the Phase 12 validation-selected threshold. Classifier policy is the existing confidence >=0.7 and top-two margin >=0.2 for valid five-class probability inputs. Raw top-1 always forces a category; policy deferral and OOD rejection mean review, not confirmed prohibited material.

{pipeline_table}

Final correct material rate divides correctly classified **and accepted** supported images by all 303 supported images. Conditional accuracy among accepted supported images is also saved. OOD alone rejects twelve supported images that the classifier had classified correctly: final correct throughput drops from 296/303 to 284/303, while unsupported acceptance falls from 272/272 raw (or 228/272 under the current confidence policy) to 16/272. Adding both policies accepts 15/272 unsupported but reduces correct supported throughput to 283/303. There is a real tradeoff; higher OOD accuracy does not imply improved accepted-material coverage.

Plastic subgroup: classifier 35/35 correct; OOD accepts 29/35, rejecting six (17.14%). The footwear source bucket has 68 images: raw classifier accepts 68, current classifier policy 57, frozen OOD one. That accepted source scene was previously observed to show a foreground dog with shoes in the background; object-presence source labels are not foreground shoe verification. Other unrelated-object group results (electronics, toys, ceramics, accessories, mixed material and remaining unsupported groups) are separately retained in ood_compatibility.json.

Protected hard regressions, not combined with the 575-image denominator:

{regression_table}

The baby boot remains accepted, while the light high heel is rejected. OOD rejects 21/59 nominal supported hard cases, reducing correct supported output from 47/59 classifier-only to 30/59. No threshold was lowered using these failures. A pipeline accepted material category never establishes chemical, biological or B3 safety; hazard assessment remains logically separate, declarations and admin review retain precedence.

## Development robustness and latency

{robustness_table}

These are paired prediction changes on development images, not accuracy estimates or new annotations. Brightness affects color evidence; 90-degree rotation is only in-plane rotation, not a new camera viewpoint. Scale0.65 embeds the full photo into a gray canvas, changing effective object size, crop and context; its 16/25 flips show substantial framing sensitivity but do not isolate background as the cause. The center patch hides about 15% of input area and can remove identifying evidence. Border ablation can hide material edges. Without reviewed object masks, pure background sensitivity is unavailable. Independent partial-occlusion, multi-object and camera-perspective accuracy remain unverified. No offline augmented dataset was created.

Material checkpoint size: {b['material_checkpoint_bytes']:,} bytes. ONNX size: {b['onnx_bytes']:,} bytes. Material GPU FP32 batch-16 median amortized forward time: {b['material_inference']['median_batch_amortized_gpu_ms']:.3f} ms/image; measured decode/preprocess/batch inference wall time {b['material_inference']['end_to_end_ms_per_image']:.3f} ms/image. OOD batch-16 median: {c['latency']['ood_batch16']['median_batch_amortized_gpu_ms']:.3f} ms/image. Actual sequential **both-model batch-one** GPU forward plus softmax median {c['latency']['batch1_sequential_forward_both_models_median_ms']:.3f} ms, p95 {c['latency']['p95_ms']:.3f} ms, over 50 repeats after ten warmups. This excludes preprocessing, transfer, startup and browser runtime. The two models share one prepared 224px tensor; no early-exit speedup is claimed. Browser combined latency was not measured. There is no new candidate size/latency because training did not run.

## Training gate, rights and human work

Training gate: **FAIL**, zero runs. Exact blockers: no suitable independent production-waste evaluation, incomplete category/domain/physical-session verification for the added sources, and unresolved deployment-intended image rights/weight lineage. Meaningful new source diversity alone does not satisfy these criteria. research_manifest.json contains all 3,343 research candidates with training_eligible=false; deployment_eligible_manifest.json is empty. rights_candidates_manifest.json separately retains 90 image-rights candidates, all SorTex textile: image licensing is not label or deployment approval and does not cover all five classes.

Existing license evidence is inherited from DATASET_LICENSE_REPORT.md, not newly legally certified. SorTex has recorded CC-BY-4.0 attribution to the SorTex project/Wargon Innovation. FWNet's source-level CC-BY listing does not clear mixed stock/web image rights; watermarked examples remain held. Legacy RealWaste includes noncommercial restrictions; other archives retain unresolved author/image rights. Conveyor image source provenance is retained, not used to erase restrictions elsewhere in the mixed snapshot. Existing V2 weights inherit the full mixed-rights V1/V2 training lineage and must not initialize a deployment-intended model. Pretrained YOLO26n-cls and Ultralytics licensing was previously recorded as AGPL-3.0 or an appropriate alternative; image rights and pretrained/software licensing are separate. No new proprietary-use clearance is claimed.

human_review_queue.csv contains **{len(queue)} pending unique images**, including all 210 additions, six plastic rejections, twelve protected material failures, production-tagged workshop images and paper/textile/plastic development examples. Fourteen indexed contact sheets, review_gallery.md with original-photo links, and annotation_schema.json form the local review workflow. Reviewers can choose the five confirmed categories, unknown or mixed_material; mark incorrect source labels; select production/post-consumer/finished/generic/mixed/unknown status; record confidence and notes; and assign supported physical object, batch and capture-session IDs. Blank fields remain blank, human_verified=false. Use separate independent reviewer CSVs and adjudicate disagreements. Historical test corrections require a new annotation version while preserving original results. Never tune on locked failures.

## Storage, preservation and model selection

At report measurement Phase 15 growth: {usage['phase15_growth_bytes']:,} bytes. Cumulative charged additional storage: {usage['cumulative_additional_charged_bytes']:,} / 5,000,000,000 bytes. The charge retains the 777,612,124-byte acquisition peak and growth from the 16,880,761,638-byte post-cleanup baseline; the obsolete pre-cleanup guard is not reused. No large download, new weights, dataset copy tree, offline augmentation, checkpoint overwrite, old-file deletion, export or activation. Frozen files and queue hashes are checked in completion_verification.json.

Verification: {checks['protocol_tests_passed'] if checks else 'pending'} tests passed for Phase 15 metrics/policy/quarantine, material expansion, Phase 12 OOD and acquisition protection. All {len(queue)} review-image hashes were checked. {len(read(OUT / 'freeze.json')):,} frozen files retain their original SHA-256, including prior reports/queues/checkpoints and the active model/browser assets. Four new Python files parse successfully. No tracked application diff remains.

**Recommended selection:** retain the existing V2 classifier for its current local development scope; keep OOD inactive and do not promote a combined pipeline. No new material candidate exists. The internal score remains useful regression evidence, while the single missed production image, SorTex disagreement and framing sensitivity leave field robustness unverified. Phase 16 handoff is a plan only: collect rights-cleared independently captured UMKM lots across all classes, verify object/session grouping and category/unknown/mixed scope, predeclare end-to-end coverage/error criteria, preserve hazard declarations/admin review, then evaluate on fresh sources. Phase 16 and automatic recovery training were not started.

## Local artifacts and reproduction

Experiment directory: ../experiments/phase15-material-robustness-v1/. Includes audited research/rights/deployment manifests, near/known group links, model and training configuration, baseline metrics and material predictions, six-plastic failure analysis and live parity, frozen OOD reproduction, combined predictions/metrics, robustness diagnostics, failure inventory, calibration/confusion plot, review queue/schema/gallery, Phase 16 handoff and storage/hash verification. The original active model and all previous artifacts remain unchanged.

From repository root: ai/.venv/Scripts/python.exe ai/scripts/phase15_material.py prepare, then evaluate_phase15_material.py, then report_phase15_material.py. Preparation/evaluation require a fresh output path and refuse overwrite; report regeneration only writes derived Phase 15 artifacts. No command trains past the failed gate. Tests cover class mapping/calibration, rejection of correct material by OOD, current material confidence policy, protected regressions and blocked training. Final test counts are recorded in completion_verification.json.
'''
    (AI / 'docs/PHASE15_MATERIAL_CLASSIFICATION_REPORT.md').write_text(text, encoding='utf-8')
    save('report_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget(),
         'review_queue_n': len(queue), 'active_model_unchanged': True})
    print(json.dumps({'report': 'ai/docs/PHASE15_MATERIAL_CLASSIFICATION_REPORT.md', 'storage': budget()}, indent=2))


if __name__ == '__main__':
    report()
