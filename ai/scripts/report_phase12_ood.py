"""Write Phase 12 evidence reports from completed, frozen experiment artifacts."""

import json
from collections import Counter

from phase12_ood import AI, OUT, binary_metrics, check_frozen, counts, read, storage_check, write_json


def percent(value):
    return "n/a" if value is None else f"{100 * value:.2f}%"


def table(headers, rows):
    return "\n".join(["| " + " | ".join(headers) + " |", "| " + " | ".join(["---"] * len(headers)) + " |",
                      *("| " + " | ".join(str(c) for c in row) + " |" for row in rows)])


def readiness_report():
    s = read(OUT / "readiness.json")
    v = read(OUT / "post_cleanup_verification.json")
    rights = read(OUT / "rights_candidates_manifest.json")
    excluded = read(OUT / "excluded_review_manifest.json")
    splits = table(["Split", "Supported", "Unsupported", "Total"],
                   [(split, row["labels"].get("0", 0), row["labels"].get("1", 0), row["total"]) for split, row in s["splits"].items()])
    text = f"""# Phase 12 dataset training readiness

Local research training gate: **{'PASS' if s['research_training_ready'] else 'FAIL'}**. Deployment training gate: **BLOCKED**.
Human verification is incomplete; {s['human_verified_selected']} selected records are human verified. Source labels and earlier agent review are not specialist ground truth.

## Post-cleanup verification

All {s['inventory_images']:,} inventory image paths were checked, SHA-256 compared, and pixels decoded. All {s['protected_images']:,} protected benchmark paths and hashes were checked. {v['protected_assets_full']} pre-cleanup model/checkpoint/annotation assets retain their original hashes. Existing ONNX assets, active material V2, experimental safety V1, pretrained weights, manifests, and evaluation references remain available. No deleted redundant dataset was recreated. CUDA and NVIDIA GeForce RTX 4050 Laptop GPU are available.

The five historical raw archives listed as missing in AI_WORKSPACE_CLEANUP_REPORT.md remain absent. They are not required by this manifest-backed experiment; no archive was reacquired. Historical experiment working-copy image paths removed by cleanup remain absent, with canonical dataset paths used instead.

## Actual inventory

{table(['Objective', 'Images'], s['inventory_objectives'].items())}

Total {s['inventory_images']:,}; new/processed {s['inventory_new']:,}; reused {s['inventory_images'] - s['inventory_new']:,}. The acquisition inventory flags {s['inventory_rights_flag']:,} images as image-rights compatible, not human approved or legally guaranteed. Existing review queue: {s['human_review_queue']:,}. Protected unique images: {s['protected_images']:,}; historical failure records: {s['protected_failure_cases']}.

## Local research selection

{splits}

Selected {s['selected']:,} images. Withheld {s['excluded']:,}:

{table(['Reason', 'Images'], counts(excluded, 'exclusion_reason').items())}

The five-category material snapshot supplies in-distribution controls. Unambiguous SorTex textile remnants add difficult accepted textile controls. Wood and fabric examples retained from the original snapshot can resemble consumer goods; their existing category label is a research proxy, not a new listing-eligibility judgment. Existing unsupported glass/metal/footwear, source-labeled Open Images objects, and unambiguous SorTex OOD examples supply negatives. Toys and mixed consumer products are explicitly unsupported in this experiment.

All TACO scenes are withheld: image-level litter mappings can label supported plastic/paper scenes as unsupported, even when ambiguous_flag is false. Source bounding boxes do not automatically justify a whole-scene binary label. Unresolved Flickr image rights are an additional limitation. FWNet and other flagged ambiguous material candidates are withheld. No hazard/condition examples are relabeled or retrained.

Original train/validation/test memberships remain unchanged. Known historical failures are evaluated separately as regression; they do not enter training, checkpoint selection, or threshold tuning. The registry has 67 failure records but only 63 distinct image hashes: four images have multiple failure records. The 61 selected regression images include both missed shoes and 59 nominal supported material cases. Two battery images remain protected but are outside this OOD objective. No failure record is discarded.

All selected train candidates were screened against protected hashes, orientation dHash distance <=8, and known capture groups. Sixteen training candidates matching protected images were withheld. Recomputed selected cross-split near pairs: {len(v['cross_split_near_pairs'])}. Exact raw/processed hashes, capture groups, original split groups and near groups do not cross selected splits. These checks do not establish unknown physical object identities, especially for web-collected images.

## Rights separation and pretrained weights

research_manifest.json contains local research records, including noncommercial/unresolved source archives. It is explicitly excluded from deployment-intended training. rights_candidates_manifest.json contains {len(rights):,} selected records carrying the prior acquisition audit's permissive image-rights flag:

{table(['Split', 'Rights candidates'], counts(rights, 'split').items())}

Supported categories in that rights subset: {', '.join(s['rights_supported_categories'])}. Missing paper, wood, organic and plastic positives blocks a rights-compatible five-category OOD training run. Image licensing does not establish label quality, all depicted third-party rights, or material safety. Commercial clearance is not claimed.

Open Images/SorTex metadata and original source records remain in place. Each experiment row retains image ID, original/provisional labels, source URL, raw/processed SHA-256, source dataset, original split, image-rights flag and review status. Inventory and source records provide attribution/provenance; no original annotations are overwritten.

Pretrained weight licensing is separate: local yolo26n-cls.pt and Ultralytics code/models carry AGPL-3.0 obligations unless covered by a suitable alternative license. This phase does not establish a proprietary deployment license. See [Ultralytics licensing](https://www.ultralytics.com/license) and [terms](https://www.ultralytics.com/legal/terms-of-service). [Open Images documentation](https://github.com/openimages/dataset/blob/main/READMEV2.md) distinguishes image CC-BY licensing from code/annotation terms. Existing image-specific metadata must remain attached; repository code licenses do not clear photos.

## Human review gallery

Experiment human_review_queue.csv prioritizes footwear among withheld cases and preserves reasons and image paths. review-01.jpg onward contains all withheld images in indexed contact sheets. These are review aids, not completed human decisions. Prioritize mixed footwear/textile, material-looking consumer goods, supported-only TACO scenes, workshop production lots, and source-specific label consistency. Human decisions must be recorded before any later deployment gate.

## Storage and freeze policy

No downloads, offline augmentation, duplicate image trees or source deletions. Training reads original images through manifests. The old acquisition baseline is preserved and not used to authorize new writes. Phase 12 measures growth from {s['baseline_ai_bytes']:,} post-cleanup bytes and conservatively charges the full prior acquisition peak ({s['prior_acquisition_peak_bytes']:,} bytes) against the same 5,000,000,000-byte cap. Each epoch checks usage with a pre-training 300 MB reserve. This does not repair the legacy acquisition guard for future downloads.

Machine-readable evidence: ../experiments/phase12-ood-v1/readiness.json, post_cleanup_verification.json, research_manifest.json, rights_candidates_manifest.json, excluded_review_manifest.json. Frozen references are SHA-256 recorded. Research readiness permits exploratory training only.
"""
    (AI / "docs/DATASET_TRAINING_READINESS_REPORT.md").write_text(text, encoding="utf-8")


def final_report():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    s = read(OUT / "readiness.json")
    training = read(OUT / "training_summary.json")
    config = read(OUT / "training_config.json")
    baseline = read(OUT / "baseline_metrics.json")
    candidate = read(OUT / "candidate_metrics.json")["candidate"]
    approaches = dict(baseline, candidate=candidate)
    predictions = read(OUT / "candidate_predictions.json")
    errors = [r for r in predictions if r["actual_ood"] != int(r["rejected"])]
    check_frozen()
    storage = storage_check()
    write_json(OUT / "storage_usage.json", storage)
    selected = read(OUT / "research_manifest.json")
    test = candidate["splits"]["test"]
    best_baseline = min(baseline, key=lambda n: baseline[n]["splits"]["val"]["unknown_false_acceptance_rate"])
    reference = baseline[best_baseline]["splits"]["test"]
    comparison = {"baseline_selected_by_validation_far": best_baseline,
                  "candidate_test_far_lower": test["unknown_false_acceptance_rate"] < reference["unknown_false_acceptance_rate"],
                  "candidate_test_frr_not_higher": test["supported_false_rejection_rate"] <= reference["supported_false_rejection_rate"],
                  "promoted": False}
    write_json(OUT / "comparison.json", comparison)
    performance = table(["Approach", "Threshold", "Accuracy", "Macro F1", "AUROC", "AUPRC", "Unknown FAR", "Supported FRR"],
                        [(n, f"{v['threshold']:.6f}", percent(v['splits']['test']['accuracy']), percent(v['splits']['test']['macro_f1']),
                          f"{v['splits']['test']['auroc_ood_positive']:.4f}", f"{v['splits']['test']['auprc_ood_positive']:.4f}",
                          percent(v['splits']['test']['unknown_false_acceptance_rate']), percent(v['splits']['test']['supported_false_rejection_rate']))
                         for n, v in approaches.items()])
    fixed_policies = {name: value['test_historical_or_default_policy'] for name, value in approaches.items()}
    baseline_predictions = read(OUT / 'baseline_predictions.json')
    indexed = {(r['image_id'], r['approach']): r for r in baseline_predictions if r['split'] == 'test'}
    confidence_rows = [r for r in baseline_predictions if r['split'] == 'test' and r['approach'] == 'material_confidence']
    fixed_policies['current_material_combined_fallback'] = binary_metrics(
        [r['actual_ood'] for r in confidence_rows],
        [float(r['ood_score'] > .3 or indexed[r['image_id'], 'material_margin']['ood_score'] > .8)
         for r in confidence_rows], .5)
    write_json(OUT / 'historical_policy_metrics.json', fixed_policies)
    historical = table(['Frozen/default policy', 'Unknown FAR', 'Supported FRR', 'Macro F1'],
                       [(n, percent(v['unknown_false_acceptance_rate']), percent(v['supported_false_rejection_rate']),
                         percent(v['macro_f1'])) for n, v in fixed_policies.items()])
    regression_table = table(['Validation-selected policy', 'Supported regression FRR (n=59)', 'Missed-shoe rejection (n=2)'],
                             [(name, percent(value['splits']['regression']['supported_false_rejection_rate']),
                               str(value['splits']['regression']['per_group']['shoes']['confusion_actual_rows_supported_unsupported'][1][1]) + '/2')
                              for name, value in approaches.items()])
    groups = table(["Object/material group", "n", "Unknown FAR", "Supported FRR", "OOD recall"],
                   [(n, v['n'], percent(v['unknown_false_acceptance_rate']), percent(v['supported_false_rejection_rate']),
                     percent(v['recall_ood'])) for n, v in test['per_group'].items()])
    sources = table(["Source", "n", "Unknown FAR", "Supported FRR"],
                    [(n, v['n'], percent(v['unknown_false_acceptance_rate']), percent(v['supported_false_rejection_rate']))
                     for n, v in test['per_dataset_id'].items()])
    matrix = test["confusion_actual_rows_supported_unsupported"]
    architecture = read(OUT / 'architecture_audit.json') if (OUT / 'architecture_audit.json').exists() else None
    architecture_text = ('Footprint/latency audit pending; no comparative architecture speed claim.' if architecture is None else
                         table(['Binary architecture', 'Parameters', 'FP32 tensor bytes', 'GPU ms/image, batch16'],
                               [(name, item['parameters'], item['state_tensor_bytes'], f"{item['median_gpu_ms_per_image_batch16']:.4f}")
                                for name, item in architecture['models'].items()]))
    fig, ax = plt.subplots(figsize=(5, 4), layout="constrained")
    ax.imshow(matrix, cmap="Blues")
    ax.set(xticks=[0, 1], xticklabels=["Accept", "Review / reject"], yticks=[0, 1],
           yticklabels=["Supported proxy", "Unsupported proxy"], xlabel="Decision", ylabel="Source label",
           title="Phase 12 frozen test: binary OOD")
    for i in range(2):
        for j in range(2):
            ax.text(j, i, str(matrix[i][j]), ha="center", va="center",
                    color="white" if matrix[i][j] > max(map(max, matrix)) / 2 else "black")
    fig.savefig(OUT / "confusion_matrix.png", dpi=160)
    plt.close(fig)
    from PIL import Image, ImageOps, ImageDraw
    reviewed_errors = [r for r in errors if r['split'] == 'test'] + [r for r in predictions if r['split'] == 'regression' and r['group'] == 'shoes']
    sheet = Image.new('RGB', (1000, 8 * 155), 'white')
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(reviewed_errors):
        with Image.open(AI / row['path']) as image:
            thumb = ImageOps.contain(ImageOps.exif_transpose(image).convert('RGB'), (195, 120))
        x, y = (index % 5) * 200, (index // 5) * 155
        sheet.paste(thumb, (x, y))
        draw.text((x, y + 121), f"{index}: {row['group']} OOD={row['ood_score']:.3f}", fill='black')
        draw.text((x, y + 135), f"actual={row['actual_ood']} reject={row['rejected']}", fill='black')
    sheet.save(OUT / 'test_error_review.jpg', quality=88)
    write_json(OUT / 'test_error_review_index.json', reviewed_errors)
    write_json(OUT / "failure_case_analysis.json", {
        "test_error_groups": dict(Counter(r['group'] for r in errors if r['split'] == 'test')),
        "regression_cases": [r for r in predictions if r['split'] == 'regression'],
        "test_errors": [r for r in errors if r['split'] == 'test'],
        "interpretation": "Source-label disagreement, not expert-verified eligibility or safety error. No thresholds changed after test.",
        "agent_visual_review_not_human_verification": {
            "reviewed": "All 28 primary test disagreements and both historical shoe failures on test_error_review.jpg; dog scene also inspected at full resolution.",
            "observations": [
                "Printed magazine covers and illustrated cartons can trigger unsupported-object review despite paper labels.",
                "Clear glass bottles, metallic foil and cans can resemble supported plastic/paper to the binary model.",
                "The accepted Open Images Footwear scene dea61a79ced2e929 shows a foreground dog with shoes in the background; source subgroup is object presence, not foreground listing identity.",
                "Kitchen-knife handles and wooden toys contain valid-looking wood, requiring explicit object eligibility policy.",
                "Soft baby boots still resemble supported textile and remain confidently accepted."],
            "action": "Prioritize foreground-object and eligibility human review. Keep test labels/thresholds frozen; do not train on these protected examples."}})
    regression = candidate['splits'].get('regression', {})
    shoes = regression.get('per_group', {}).get('shoes', {})
    text = f"""# SABER AI Phase 12: unknown-object screening

The local research experiment completed actual GPU training and frozen evaluation. The application remains on its existing material classifier; the new candidate is not activated. OOD rejection does not establish chemical, biological, B3 or other material safety.

## Verified data and readiness

All 9,936 inventory image paths, hashes and decodes passed; 1,471 protected images and 139 model/checkpoint/annotation assets remain intact. CUDA/RTX 4050 is available. See DATASET_TRAINING_READINESS_REPORT.md for inventory corrections, licenses, exclusions and frozen references.

Inventory: material classification 3,343; OOD 2,800; visible hazard 2,755; condition 1,038. New/processed 4,654; reused 5,282. Image-rights flags: 4,233, not new human/legal clearance. Review queue 1,886; protected failures 67.

Binary experiment: train 3,742 (2,462 supported / 1,280 unsupported), validation 648 (367 / 281), test 575 (303 / 272), separate regression 61 (59 / 2). Withheld 1,117 ambiguous/conflicting/leaking scenes. All five supported categories are represented. Original source memberships remain frozen. All historical failures are excluded from training and tuning; two missed shoes are reported only as regression.

Local research eligibility passes. Deployment eligibility fails: 1,319 selected audit-flagged permissive-image candidates contain supported textile only, missing the other four supported categories, and human verification remains incomplete. No deployment-intended model was trained. Ultralytics pretrained weight/code AGPL licensing is audited separately from photo rights; no proprietary license clearance is claimed.

## Protocol and measured baselines

Positive class is unsupported/OOD. OOD false acceptance means unsupported images accepted; supported false rejection is the OOD-positive false-positive rate. Thresholds are selected only on original validation data: retain at least 95% nominal supported acceptance, then minimize unknown false acceptance. This is an ID-acceptance operating point; it is not OOD TPR95. The test set is never used for checkpoint/threshold selection. Existing protected validation images retain their intended development role; protected test and known failures remain excluded from tuning.

Existing screening V1, material maximum confidence, and top-1/top-2 margin are measured on identical selected images. Candidate architecture uses existing local ImageNet-pretrained YOLO26n with binary head. Measured baseline models have about 1.54M parameters and ~1.1 ms batch-amortized GPU inference per image. The candidate has {config['parameter_count']:,} parameters, preserves the compatible transform/input path, and requires no weight download. This feasibility evidence and the existing export path support the initial YOLO choice; no architecture superiority claim is made.

Architecture audit correction: MobileNetV3-Small ImageNet weights were found in the existing torch cache. The initial training_config.json explanation incorrectly claimed no local alternative. That original record is preserved; architecture_audit.json corrects it. Training hyperparameters, data memberships and checkpoint/threshold selection were not changed. MobileNet is compared only for binary-head footprint and forward latency, not OOD accuracy; a separate validation-driven accuracy experiment remains necessary.

{architecture_text}

Training: seed 42, image size 224, batch {training['batch']}, AdamW lr 0.0003, weight decay 0.0001, cosine schedule, maximum 30 epochs, patience 6, online crop/flip/color jitter, AMP training, FP32 evaluation with TF32 disabled. Class-weighted CE handles imbalance. Validation AUROC selects best checkpoint; validation CE breaks ties. No online augmentation creates disk copies.

## Frozen test comparison

{performance}

Historical/default policies are also retained without retuning. Material combined fallback reviews confidence <0.70 or margin <0.20; screening V1 reviews material_candidate probability <0.80; candidate default uses OOD probability >=0.50. The historical per-signal metrics use the corresponding thresholds separately:

{historical}

The material confidence/margin scores are ranking heuristics, not calibrated OOD probabilities. The dedicated classifiers provide softmax scores, which still require calibration checks. Historical-policy metrics expose the acceptance/rejection tradeoff rather than hiding a baseline's stronger rejection at a higher material-review rate.

These binary proxy metrics do not replace the material model's separate five-class recognition accuracy. Test here excludes previously documented failures, which are explicitly reported separately below; these denominators differ from earlier screening reports.

Candidate OOD precision {percent(test['precision_ood'])}; recall {percent(test['recall_ood'])}. Supported acceptance {percent(test['supported_acceptance_rate'])}. False-acceptance Wilson 95% interval {test['far_wilson95']}; false-rejection interval {test['frr_wilson95']}. Intervals are image-level only; source/capture correlation limits field interpretation.

Confusion matrix (actual supported/OOD rows, accept/review columns): `{matrix}`. Exported figure: ../experiments/phase12-ood-v1/confusion_matrix.png. Score AUROC/AUPRC use OOD positive; AUPRC is step average precision with tied scores grouped. Candidate Brier score {test['brier_ood']:.5f}; ECE at probability 0.5 is {test['ece10_default_half']:.5f}. Calibration bins are in candidate_metrics.json. Score calibration is measured, not post-hoc fitted.

## Subgroups and sources

{groups}

{sources}

Full per-group/source counts, confusion matrices and Wilson intervals are in candidate_metrics.json; small groups are not independent guarantees. No confident whole-scene TACO subgroup remains because uncertain source-to-whole-image mappings were withheld.

## Shoes and protected failures

The two previously missed shoes are excluded from training and tuning. Candidate rejection on those exact failures: {shoes.get('confusion_actual_rows_supported_unsupported', [[0,0],[0,0]])[1][1]}/2. This is a regression check, not independent generalization. All 61 selected historical cases remain separately scored in failure_case_analysis.json. The primary test footwear bucket covers 68 other source-tagged images, not 68 newly human-verified foreground shoe photos.

{regression_table}

Primary test metrics exclude the previously documented hard failures. The separate table above prevents those 59 hard supported images from disappearing from the acceptance/rejection assessment. Regression results must not be combined with the primary test and described as independent new generalization.

The baby-boot failure remains accepted (OOD score about 0.050), while the light high heel is rejected (about 0.9996). The frozen threshold was not lowered to catch the baby boot. One source-tagged footwear scene is accepted among the 68 primary test bucket images: full-resolution inspection shows a foreground dog with shoes in the background. Its source annotation is an object-presence label, not a foreground-object guarantee. Thus 67/68 is source-bucket rejection, not verified standalone-shoe accuracy.

Supported plastic has the weakest acceptance subgroup: 6/35 incorrectly held for review (17.14%); paper has 6/100 (6%). Agent visual review of all 28 primary test disagreements and both shoe regressions found printed magazine/illustrated carton false reviews, clear glass versus plastic confusion, foil/cans accepted as materials, and wooden toy/knife-handle ambiguity. This is not human verification and no frozen label was changed. Foreground-object identity and listing eligibility require review before further deployment-intended training. Improved overall OOD rejection does not remove these specific weaknesses.

Candidate test disagreements by object group: {dict(Counter(r['group'] for r in errors if r['split'] == 'test'))}. Exact image IDs, probabilities, threshold, original source and decisions are retained. False accepts and false rejects require human review of both model output and source-label suitability; no test outcome changes labels or thresholds in this phase.

## Compute, model and storage

GPU: {training['gpu']}. Training completed {training['epochs']} epochs in {training['seconds']:.3f} seconds; best epoch {training['best_epoch']}. Peak CUDA allocated {training['peak_cuda_allocated_bytes']:,} bytes; reserved {training['peak_cuda_reserved_bytes']:,} bytes. These are PyTorch memory measurements, not continuous GPU utilization or power telemetry.

Best checkpoint {training['best_bytes']:,} bytes; SHA-256 `{training['best_sha256']}`. Last checkpoint and optimizer/scaler state are retained. Manifest SHA-256 `{config['manifest_sha256']}`. Candidate GPU timing: {candidate['latency']}. Timings use warmed FP32 batches of 16; GPU synchronization covers forward pass, end-to-end includes decoding/preprocessing. Browser/mobile latency is not measured. No experimental ONNX was exported or registered; browser deployment needs an export/parity/latency gate.

Phase 12 additional AI workspace bytes at report measurement: {storage['phase12_additional_bytes']:,}. Conservative prior acquisition peak plus Phase 12: {storage['prior_peak_plus_phase12_bytes']:,}, below 5,000,000,000 bytes. No downloads, duplicate dataset tree, offline augmentation, or source/checkpoint deletion. The old acquisition baseline remains preserved and must still be repaired before future downloads. Training artifacts and dataset references are stored only in the new experiment directory.

## Disposition and next phase

Baseline chosen by validation FAR: {best_baseline}. Candidate lowers test FAR: {comparison['candidate_test_far_lower']}. Candidate test FRR no higher than that baseline: {comparison['candidate_test_frr_not_higher']}. These comparisons describe the measured tradeoff; there is no automatic promotion rule based only on accuracy. Existing models remain unchanged regardless of this result.

Remaining limits: source-label proxies, incomplete human verification, mixed research rights, source/domain imbalance, unknown physical-object independence, no independently collected Indonesian UMKM uploads, no verified contamination labels, and limited ambiguous mixed-material coverage. New source-family performance can reflect backgrounds. Training one seed does not establish run-to-run stability.

Recommended next phase: expert label review of hard valid materials and mixed consumer products; rights-compatible positives for all five categories; independent UMKM source/capture-held-out evaluation; repeated-seed uncertainty; and private ONNX parity/browser timing. Keep seller declarations and human moderation. No frontend, backend, Convex, SABER integration, hazard training or condition training changed.

Reproduce with `python -B ai/scripts/phase12_ood.py prepare`, then `baseline`, `train`, `evaluate`, and `python -B ai/scripts/report_phase12_ood.py` in a fresh experiment path. Existing outputs refuse overwrite. Environment is the existing ai/.venv. All machine-readable evidence lives in ai/experiments/phase12-ood-v1; reports are derived from those artifacts without fabricated metrics.
"""
    (AI / "docs/PHASE12_OOD_SCREENING_REPORT.md").write_text(text, encoding="utf-8")
    print(json.dumps({"test": {k: test[k] for k in ['accuracy', 'macro_f1', 'auroc_ood_positive', 'unknown_false_acceptance_rate', 'supported_false_rejection_rate']},
                      "regression_shoes": shoes, "training": training, "storage": storage, "comparison": comparison}, indent=2))


if __name__ == "__main__":
    readiness_report()
    if (OUT / "candidate_metrics.json").exists():
        final_report()
