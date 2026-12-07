"""Generate the Phase 14 audit report from measured local artifacts."""
import csv
import json
from collections import Counter

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from phase14_condition import AI, OUT, PRIOR, read, save, budget, freeze_check


def percent(value):
    return 'unavailable' if value is None else f'{value * 100:.2f}%'


def report():
    rows = read(OUT / 'inventory_audit.json')
    fruits = [r for r in rows if r['label_origin'] == 'source_provided']
    baselines = read(OUT / 'baseline_results.json')
    diagnostic = read(OUT / 'shortcut_diagnostics.json')
    sizes = read(OUT / 'model_size_latency.json')
    support = read(OUT / 'legacy_condition_support.json')
    checks = read(OUT / 'completion_verification.json') if (OUT / 'completion_verification.json').exists() else None
    excluded = read(OUT / 'excluded_manifest.json')
    protected = read(PRIOR / 'protected_regressions_manifest.json')
    records = {r['sha256']: dict(r) for r in protected['records']}
    for r in fruits:
        if r['original_split'] in {'val', 'test'} or r['species'] == 'banana':
            records[r['processed_sha256']] = {'sha256': r['processed_sha256'], 'path': r['file_path'],
                 'fingerprints': r['fingerprints'], 'capture_group': r['capture_group'],
                 'benchmarks': ['phase14_locked_original_evaluation_or_preselected_species_holdout'],
                 'failure_tags': []}
    save('protected_evaluation_manifest.json', {'records': list(records.values()),
         'protected_capture_groups': sorted(set(protected['protected_capture_groups']) |
             {r['capture_group'] for r in fruits if r['original_split'] in {'val', 'test'} or r['species'] == 'banana'}),
         'near_duplicate_hamming_threshold': 8,
         'purpose': 'Previous benchmarks and current evaluated original test remain locked regressions, never threshold tuning'})
    queue_path = OUT / 'human_review_queue.csv'
    queue = list(csv.DictReader(queue_path.open(encoding='utf-8')))
    for row in queue:
        row['evaluation_locked'] = row['sha256'] in records
        row['training_eligible'] = False
    with queue_path.open('w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=list(queue[0]))
        writer.writeheader(); writer.writerows(queue)
    fig, axes = plt.subplots(1, 3, figsize=(11, 3.5), layout='constrained')
    for ax, key, title in zip(axes, ['majority_and_material_only', 'fruit_species_only',
                                    'legacy_decay_head_incompatible_construct_proxy'],
                              ['Majority / material', 'Fruit species only', 'Legacy decay proxy\nDifferent target construct']):
        matrix = baselines[key]['confusion_matrix_actual_rows_predicted_columns']
        ax.imshow(matrix, vmin=0, vmax=48, cmap='Blues')
        ax.set_xticks([0, 1], ['fresh proxy', 'rotten proxy'], rotation=15)
        ax.set_yticks([0, 1], ['fresh source', 'rotten source'])
        ax.set_xlabel('Prediction'); ax.set_ylabel('Source label'); ax.set_title(title)
        for y in range(2):
            for x in range(2):
                ax.text(x, y, str(matrix[y][x]), ha='center', va='center', color='white' if matrix[y][x] > 25 else 'black')
    fig.suptitle('Original 96-image test: descriptive diagnostics, independence unresolved')
    fig.savefig(OUT / 'confusion_matrix.png', dpi=150)
    plt.close(fig)
    species_table = []
    for species in sorted({r['species'] for r in fruits}):
        counts = Counter((r['original_split'], r['y']) for r in fruits if r['species'] == species)
        species_table.append(f"| {species} | {counts['train', 0]}/{counts['train', 1]} | {counts['val', 0]}/{counts['val', 1]} | {counts['test', 0]}/{counts['test', 1]} |")
    baseline_table = []
    for key, title in [('majority_and_material_only', 'Majority / material only'), ('fruit_species_only', 'Fruit species only'),
                       ('legacy_decay_head_incompatible_construct_proxy', 'Frozen legacy decay head (different construct)')]:
        m = baselines[key]
        baseline_table.append(f"| {title} | {m['n']} | {percent(m['accuracy'])} | {percent(m['precision'])} | {percent(m['recall'])} | {m['macro_f1']:.4f} | {m['auroc']:.4f} | {percent(m['false_positive_rate'])} | {percent(m['false_negative_rate'])} |")
    per_species = []
    for species, methods in baselines['per_species'].items():
        m = methods['legacy_decay_incompatible_proxy']
        per_species.append(f"| {species} | {m['n']} | {m['negative_support']}/{m['positive_support']} | {percent(m['accuracy'])} | {percent(m['recall'])} | {percent(m['false_positive_rate'])} | {percent(m['auroc'])} |")
    organic = support['visible_decay']['organic']
    usage = budget()
    text = f'''# Phase 14: Material Condition Assessment and Organic Deterioration Research

Phase 14 is complete as a readiness audit and frozen-model diagnostic. **Zero training runs. No new candidate checkpoint. All condition models remain inactive.** The preliminary class/group count gate passed, but the final physical-object/capture-independence gate failed. Repeated-looking fruit views cross original partitions; sequence blocks of four and whole-image dHash do not establish an independent test. The stopping rule requires resolving that issue before training.

## Previous research and preserved policies

Reviewed PHASE7_VISUAL_CONDITION_CLASSIFIER.md, PHASE73_CONDITION_MODEL_RECOVERY.md, COMPACT_DATASET_ACQUISITION_REPORT.md, DATASET_LICENSE_REPORT.md, DATASET_TRAINING_READINESS_REPORT.md and PHASE131_HAZARD_RECOVERY_REPORT.md, plus the Phase 7.2 report, condition_annotation_schema.json, src/lib/ai/material-condition.ts and AI_FALLBACKS.md. No application contracts or safety policies were edited.

Phase 7 initially had zero human-resolved training observations. Phase 7.2 used 295 agent-labeled records (206/45/44), four MobileNetV3-Small heads and 18 epochs. On its own 44-image historical test, macro F1 was 0.500 versus material-only 0.514; damage F1 was zero. All mold/decay positives were organic, allowing material shortcuts. Mold-like false positives included an intact-looking orange (0.244), pumpkin (0.189) and mixed squash scene (0.203), above the frozen 0.180489 threshold. Their agent references remain disputed rather than newly expert-verified.

Phase 7.3 focused on plastic/wood damage. Ten epochs selected epoch 3; its new 11-image test damage F1 was 0.333 and recall 0.200, below the old model F1 0.571 and category/prevalence F1 0.625 on that same test. It missed four of five positives. These historical metrics use different tests/targets from this phase and cannot establish deterioration accuracy on fruit. More epochs or another backbone would repeat the unresolved data problem.

## Actual inventory, labels and rights

All **1,038 image paths** were resolved within ai/datasets, SHA-256 verified against inventory and decoded. The original inventory and source records remain unchanged. Existing condition records: 398 (337 train / 50 validation / 11 test), comprising 95 organic, 107 wood, 119 plastic and 77 textile. Source fruit records: **640**, balanced 320 fresh / 320 rotten, with eight species at 40 per state. Zero newly human-reviewed or expert-confirmed labels exist.

The 398 legacy records are agent proposals, not source-confirmed deterioration labels. For organic visible_decay, their states are {organic}; suspected_mold has 11 proposed positives and 29 uncertain organic images. Physical damage has 27 plastic and 11 wood proposed positives, zero textile/organic positives. Wet appearance has zero positive observations across all 398. Other materials' visible_decay labels are mainly not observable. These records cannot be pooled into a fresh/rotten binary target without changing meaning.

The source fruit subset is the raw-label Mendeley bdd69gyhv8 version 1 dataset, accessed through its AgML mirror. The existing license report and local records flag its 640 images CC-BY-4.0 and preserve source URL, raw/processed SHA and labels. This phase inherits that recorded rights evidence; it did not conduct a fresh legal audit. Attribution: Sultana, Jahan and Uddin (2022), DOI 10.17632/bdd69gyhv8.1, with Project-AgML mirror provenance. The mirror is not a second independent source. The 398 legacy records retain mixed/unresolved research-only rights. An image-rights flag is not label verification, production-waste eligibility or safety certification.

These are whole-fruit/studio proxies, not documented UMKM production lots. Capture environments are incompletely identified. Light paper/cloth backgrounds, shadows, closeups, rotated views, bunches and cutout-like scenes recur. Metadata has no reliable physical-fruit, batch or photographer identity. Fresh/rotten does not annotate severity, mold, wetness or biological/chemical hazard. Some fresh-labeled strawberry bunches show dark/mottled or partly hidden surfaces, requiring review rather than fabricated corrections.

## Original and provisional partitions

The original source fruit partition is 448 train / 96 validation / 96 test. Fresh/rotten counts follow; all original labels and memberships are preserved:

| Species | Original train F/R | Original validation F/R | Original test F/R |
|---|---:|---:|---:|
{chr(10).join(species_table)}

The automatic audit found 159 original split groups. New all-orientation dHash comparisons (Hamming <=8), exact hashes and prior capture/split groups excluded {len(excluded)} original training images related to evaluation images. Initial research candidates were 396 train (196/200), 76 validation (40/36), 84 test (44/40), and 80 banana species-holdout (40/40). Banana was selected before any model evaluation to challenge natural spotting and unseen species. No banana image entered development diagnostics. These are **provisional counts only**, not accepted independent splits.

Agent inspection covered development sheets 01, 04, 07, 10 and 13 (140 thumbnails), plus 90 source-stratified capture-audit thumbnails on three sheets; coverage overlaps and is not 230 distinct human-reviewed examples. The capture audit sampled two per available original split/state/species. Suspected repeated physical fruit includes frf-2608 (train), frf-2632 (validation), frf-2636 (test), showing similarly torn orange tissue on the same setup; pomegranate frf-1200/1220/1216; and strawberry frf-3001/3012. These are explicitly agent suspicions, not verified identity annotations. Rotations, overlapping bunches and alternate crops can evade the hash threshold.

Sixteen conservative species/state setup buckets quarantine unresolved capture families. They are not claimed to be 16 true objects or 16 proven duplicate clusters. All buckets intersect original validation, and most also test. Conservatively keeping each unresolved family whole leaves no independent train/validation/test allocation while preserving old evaluation. Final accepted training/validation/test counts are therefore **0/0/0**; the blocked manifest files contain no eligible images. research_manifest.json retains provisional candidates marked training_eligible=false. Human capture-ID review or independent new captures must resolve this blocker. The locked evaluation manifest now protects {len(records)} unique historical/current images, including the original fruit evaluation and preselected banana holdout, in addition to frozen prior artifacts.

## Supported objectives and stopping decision

The only plausible new research target is **visual organic deterioration as source fresh/rotten proxy agreement**. It is not currently validated for real production waste. Suspected mold, discoloration, physical damage and wet appearance remain unavailable: the new source labels do not provide independent annotations for them, prior damage recovery failed, and wet appearance has no prior positive support. Ambiguous ripeness, natural dark skins, ordinary spots and obscured surfaces stay unresolved, not forced into negative or positive labels.

The class/group-size gate alone passed (at least five train and three validation/test known groups per state). The separate physical/capture-independence gate failed. Missing independent cross-source data is an additional generalization limit; it is not the sole training blocker. **No new model was trained**, and no extra recovery experiment begins. training_configuration.json records an unexecuted MobileNetV3-Small plan: cached ImageNet initialization, 224px, batch 16, AdamW 0.0003, seed 42, maximum 30 epochs, patience 7, RTX 4050, validation-only selection and online augmentation. It is not a training result or permission to bypass the failed gate.

## Descriptive baselines and frozen legacy diagnostic

For transparent comparison, majority and fruit-only source-prior baselines used original training labels and were scored on the **same original 96-image test**, 48 source fresh and 48 source rotten. Material-only is identical to prevalence because all examples are organic. Fixed 0.5 thresholds with ties negative were not tuned on test. Fruit-only uses train prevalence per species, not visual recognition. These are descriptive checks with unresolved physical independence, not newly valid final-test estimates.

The frozen Phase 7.2 decay head was also run on those exact 96 photos using its original preprocessing and threshold 0.6554640531539917. It predicts agent-defined visible_decay; fresh/rotten source labels are a **different construct**. Its proxy agreement below is not validated condition accuracy. No mold accuracy or new confirmed mold false-positive rate can be calculated without mold references. The Phase 7.3 damage-only head is incompatible with deterioration and was not repurposed.

| Method | n | Accuracy | Precision | Recall | Macro F1 | AUROC | FPR | FNR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
{chr(10).join(baseline_table)}

Confusion matrices use actual source-label rows [fresh, rotten], predicted columns [negative, positive]: majority [[48,0],[48,0]], fruit-only [[12,36],[32,16]], legacy decay proxy [[15,33],[27,21]]. The legacy proxy has 33 source-fresh positive disagreements and 27 source-rotten negative disagreements; they are not newly adjudicated condition errors. A new lightweight deterioration classifier has no metrics, checkpoint, size or inference latency because training was skipped. Full per-image outputs and all baseline per-species metrics are saved locally.

## Per-species legacy proxy results

These results measure the old decay head against source fresh/rotten on the same 96-image diagnostic, not a new model. F/R support differences and single-class slices matter:

| Species | n | F/R support | Accuracy | Recall | FPR | AUROC |
|---|---:|---:|---:|---:|---:|---:|
{chr(10).join(per_species)}

Jujube has no rotten original test examples and strawberry has no fresh examples; corresponding rates and AUROC are unavailable. Of four source-fresh banana photos, three exceeded the old decay threshold. Eight source-fresh jujubes produced two positive scores. Dark/spotted appearance and ambiguous ripeness are human-review candidates; no natural-spot false-positive annotation was invented. failure_case_inventory.json retains all 60 legacy source-proxy disagreements, candidate review IDs and no fabricated new-model failures.

## Shortcut diagnostics and inference scope

Source, species, angle, lighting and setup remain intertwined. The outer 5% border mean intensity was 190.01 for 320 fresh and 202.78 for 320 rotten images. This is a context proxy, not a segmentation mask, causal background experiment or evidence that a new classifier relies on borders. Fruit-only chance-level failure does not prove a visual model would learn deterioration; the suspected repeated fruit/setup remains the main readiness failure. No absence of watermarks is asserted; image-level watermark and capture metadata are unverified.

On 28 provisional development images (two per state for each of seven non-banana species), the **old** decay head received online 0.9x/1.1x brightness changes. At 0.9x, {diagnostic['brightness_variation']['0.9']['decay_decision_flips']}/28 decisions flipped; mean absolute score change {diagnostic['brightness_variation']['0.9']['mean_absolute_decay_score_change']:.5f}, maximum {diagnostic['brightness_variation']['0.9']['max_absolute_decay_score_change']:.5f}. At 1.1x, {diagnostic['brightness_variation']['1.1']['decay_decision_flips']}/28 flipped; mean {diagnostic['brightness_variation']['1.1']['mean_absolute_decay_score_change']:.5f}, maximum {diagnostic['brightness_variation']['1.1']['max_absolute_decay_score_change']:.5f}. Mild lighting changes preserve geometry but can alter/clamp subtle color cues, so these are diagnostics, not new truth labels. They were not used to select a model or threshold.

**Background sensitivity for a new candidate is unavailable.** Without reviewed foreground masks, background replacement might remove lesions or touching fruit. Object-preserving crops are likewise unavailable without reviewed extents; arbitrary crops would risk deleting deterioration evidence. No artificial capture environment is called an independent source. No augmented training image copies were saved. Current model size and latency are unavailable. The unchanged legacy checkpoint is {sizes['legacy_checkpoint_bytes']:,} bytes; FP32 batch-one CUDA forward plus sigmoid measured median {sizes['legacy_fp32_forward_sigmoid_batch1_median_ms']:.3f} ms and p95 {sizes['legacy_p95_ms']:.3f} ms over 50 repeats after ten warmups, excluding decode, preprocessing, transfers and browser runtime. Device: {sizes['gpu']}. Those numbers describe the old model only.

Independent cross-source evaluation: **0 images, unavailable**. No claim of independent generalization, meaningful new candidate improvement, or chemical/biological safety is supported.

## Review queue and output contract

human_review_queue.csv contains **1,038 pending records**, retaining original labels, URLs, licenses, hashes, prior agent observations and evaluation-lock flags. Machine-proposed, human-reviewed and expert-confirmed condition fields are separate and blank; no source label is called newly human-verified. The source fruit annotations and all old condition proposals remain intact. Prioritize natural spots/dark skins, uncertain overripe fruit, occlusion, fresh-labeled mottled strawberries and every suspected repeated physical fruit/bunch. Locked evaluation records can be reviewed for identity/annotation integrity, never used to tune thresholds.

Required human work: identify physical fruits/bunches and capture sessions, review condition evidence independently, preserve uncertain/not-observable states, resolve disagreements with a distinct adjudicator, and acquire rights-cleared production-waste views across genuinely independent lots/environments. Future pilot collection targets (not current counts or guarantees): 100 fresh and 100 deteriorated train, 30/30 validation, 50/50 fresh third-source test. Two development environments and a fresh source-held-out evaluation are a collection plan, not proof of sufficient sample size.

The proposed local experimental output states are visual_deterioration_suspected, no_supported_deterioration_indicator_detected, uncertain and unavailable. **Current state is unavailable.** Example future thresholds 0.3/0.7 are explicitly uncalibrated and unused by the application. Poor visibility, ambiguous evidence or unsupported targets require uncertainty/unavailability and manual review. Every future prediction must retain photo hash, model version, provenance and time. A negative observation never means safe to eat, mold-free, contamination-free, B3-free or automatically fit for resale. Seller declarations, storage/contamination history, safety rules and admin review keep precedence.

## Storage, preservation, checks and recommendation

At report measurement Phase 14 growth is {usage['phase14_growth_bytes']:,} bytes; conservative cumulative additional usage is {usage['cumulative_additional_charged_bytes']:,} / 5,000,000,000 bytes. Storage is charged using the preserved 777,612,124-byte acquisition peak plus growth from the 16,880,761,638-byte post-cleanup Phase 12 baseline. The stale pre-cleanup acquisition baseline is not reused. No dataset/weight download, original-image copy tree, offline augmentation, old-model deletion, benchmark overwrite, ONNX export or production activation occurred. Contact sheets are review aids. completion_verification.json records the final measurement and frozen hash verification.

The model remains inactive and manual condition assessment is recommended. The next phase should resolve capture/physical-fruit identities and ambiguous visual labels, then collect independently sourced UMKM organic waste before authorizing one new controlled experiment. Do not automatically begin recovery training. Frontend, backend, Convex, SABER integration and deployment settings are unchanged.

Verification: {checks['protocol_tests_passed'] if checks else 'pending final run'} protocol tests passed across Phase 14, the existing condition pipeline, Phase 12, Phase 13, Phase 13.1 and acquisition protection. All 1,038 queue hashes were verified; {len(read(OUT / 'freeze.json')):,} frozen files remain unchanged. Metrics tests cover confusion counts, AUROC ties and undefined rates; output tests keep unsupported/invalid predictions unavailable. Artifact tests ensure no eligible training split or fabricated human labels. Four new Python files parse successfully. Completion verification retains the final storage measurement.

## Reproduction and artifacts

Run from repository root using ai/.venv/Scripts/python.exe. phase14_condition.py prepare creates a fresh directory and preliminary audit; finalize records the inspected identity blocker. probe_phase14_condition.py evaluates fixed source-prior baselines and the old model only. report_phase14_condition.py regenerates derived reporting artifacts. Existing output guards prevent accidental repeated probe/evaluation. No command trains a new model after the failed gate.

Primary artifacts in ../experiments/phase14-organic-deterioration-v1/: inventory_audit.json, provisional_statistical_readiness.json, final_readiness.json, research_manifest.json, blocked train/val/test/species_holdout manifests, protected_evaluation_manifest.json, duplicate_group_links.json, capture_family_review_groups.json, visual_audit_observations.json, baseline_results.json, legacy_test_predictions.json, evaluation_metrics.json, confusion_matrix.json/png, shortcut_diagnostics.json, failure_case_inventory.json, model_size_latency.json, human_review_queue.csv, annotation_requirements.json, model_limitations.json, safe_output_contract.json and completion_verification.json. Prior reports, annotation queues and checkpoints are protected by SHA-256.
'''
    (AI / 'docs/PHASE14_MATERIAL_CONDITION_REPORT.md').write_text(text, encoding='utf-8')
    save('report_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget(),
         'queue_rows': len(queue), 'locked_unique_images': len(records)})
    print(json.dumps({'report': 'ai/docs/PHASE14_MATERIAL_CONDITION_REPORT.md', 'storage': budget()}, indent=2))


if __name__ == '__main__':
    report()
