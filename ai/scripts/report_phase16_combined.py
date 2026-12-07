"""Generate the Phase 16 component selection, decision policy and validation reports."""
import csv
import json
import re
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from phase16_combined import AI, OUT, P15, P12, read, save, budget, freeze_check


def rate(row):
    return f"{row['count']}/{row['denominator']}" + (f" ({row['rate'] * 100:.2f}%)" if row['rate'] is not None else ' (unavailable)')


def table(headers, rows):
    return '\n'.join(['| ' + ' | '.join(headers) + ' |', '| ' + ' | '.join(['---'] * len(headers)) + ' |'] +
                     ['| ' + ' | '.join(map(str, row)) + ' |' for row in rows])


def components():
    assets = read(OUT / 'model_asset_inventory.json')
    sizes = {r['path']: r['bytes'] for r in assets}
    material = read(P15 / 'baseline_metrics.json')['internal_archive_regression']
    ood = read(P12 / 'candidate_metrics.json')['candidate']['splits']['test']
    battery = read(AI / 'experiments/phase13-hazard-v1/candidate_metrics.json')
    condition = read(AI / 'experiments/condition-classifier-phase73-damage-v1/comparison.json')
    safety = read(AI / 'experiments/safety-screening-v1/evaluation/test/metrics.json')
    assert material['n'] == 353 and material['correct'] == 341
    assert ood['n'] == 575 and abs(ood['accuracy'] - .951304347826087) < 1e-12
    assert battery['old_battery_source']['images'] == 93 and battery['source_heldout_taco']['images'] == 2
    assert battery['old_battery_source']['image_recall'] == 0 and battery['source_heldout_taco']['image_recall'] == 0
    rows = []

    def add(name, version, purpose, input_, output, asset, evidence, activation, limits, license_, selection, readiness):
        rows.append(dict(component=name, version=version, purpose=purpose, input=input_, output=output,
             asset=asset, model_bytes=sizes.get(asset) if asset else None, evidence=evidence,
             activation=activation, limitations=limits, license_status=license_, selection=selection, integration_readiness=readiness))

    mixed = 'Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit'
    source = 'Repository deterministic code; no trained weights; separate project redistribution licensing not audited'
    add('Material classifier', 'material-classifier-five-v2', 'Suggest one of five broad materials',
        'EXIF RGB224 center-crop FP32 NCHW /255', '[organic,paper,plastic,textile,wood] probabilities',
        'models/material-classifier-five-v2/export/best.onnx',
        f"341/353 internal correct, macro F1 {material['macro_f1']:.6f}; production-tagged test 0/1; SorTex source proxy16/90", 'Local development enabled; production disabled',
        'Not OOD, subtype, contamination or safety recognition; source/capture independence unverified', mixed,
        'RETAIN_ACTIVE', 'Retain current local development only; existing ONNX/browser parity, no new production approval')
    add('Historical material models', 'v1/phase210/earlier and interrupted V2', 'Preserved historical baselines',
        'Historical 224px inputs', 'Version-specific class probabilities', None,
        'All historical weights/exports retained in model_asset_inventory.json; not substituted for current V2',
        'Inactive historical artifacts', 'Different class sets and datasets; interrupted V2 is not selected', mixed,
        'DISABLED_INSUFFICIENT_EVIDENCE', 'Not integration candidates; preserve for reproducibility')
    add('OOD screening', 'phase12-ood-v1', 'Object-scope review proxy', 'RGB224 tensor', 'Supported/unsupported logits and probabilities',
        'experiments/phase12-ood-v1/best.pt',
        f"n575 accuracy {ood['accuracy']:.6f}, AUROC {ood['auroc_ood_positive']:.6f}, FAR16/272, FRR12/303; baby boot missed", 'Inactive',
        'Six valid plastic rejections; mixed/object-presence ambiguity, unknown field calibration', mixed,
        'EXPERIMENTAL_CANDIDATE', 'Private evaluation only; no OOD ONNX/browser parity or integration adapter')
    add('Previous safety screening', 'safety-screening-v1', 'Four visual object-family review classes', 'RGB224 tensor',
        'battery_review/material_candidate/medical_review/unsupported_review probabilities',
        'models/safety-screening-v1/export/best.onnx',
        f"Own internal archive top1 {safety['correct']}/{safety['images']}; different sources/target from OOD; B2 comparison uses common575", 'Inactive',
        'Object families do not establish chemical/biological hazard; source sensitivity and missed shoes', mixed,
        'DISABLED_INSUFFICIENT_EVIDENCE', 'ONNX exists but not activated or exposed as safety verification')
    add('Battery detector', 'phase13-hazard-v1', 'Visible battery localization', 'RGB640 letterbox', 'Boxes/classes/scores',
        'experiments/phase13-hazard-v1/train/weights/best.pt',
        f"Internal176/182 image recall; external0/93 legacy+0/2 TACO; Phase13.1 background6/6 to0/6", 'Inactive',
        'Failed cross-domain generalization; chemical/biological status unsupported; no recovery annotations', mixed,
        'DISABLED_FAILED_GENERALIZATION', 'Do not integrate current weights')
    add('Condition multi-head', 'condition-classifier-phase72-weak-v1', 'Agent-defined visual condition research',
        'RGB224 aspect-fit normalized tensor', 'Four sigmoid observations',
        'experiments/condition-classifier-phase72-weak-v1/best.pt',
        'Historical44-image macro F1 .500 versus material-only .514; intact-looking fruit mold false positives', 'Inactive',
        'Agent labels, rare conditions and material shortcuts; no expert ground truth', 'TorchVision/ImageNet provenance plus mixed image rights; separate weight distribution terms not cleared',
        'DISABLED_INSUFFICIENT_EVIDENCE', 'No supported condition inference or ONNX integration')
    add('Condition damage recovery', 'condition-classifier-phase73-damage-v1', 'Plastic/wood damage research',
        'RGB224 aspect-fit normalized tensor', 'Damage sigmoid', 'experiments/condition-classifier-phase73-damage-v1/best.pt',
        f"Own11-image F1 {condition['phase73']['macro_f1']:.6f}; recall1/5", 'Inactive',
        'Failed small internal recovery; no textile/organic damage coverage', 'Mixed research images; deployment rights unresolved',
        'DISABLED_INSUFFICIENT_EVIDENCE', 'Do not expose as verified damage evidence')
    add('Organic deterioration research', 'phase14-organic-deterioration-v1', 'Dataset readiness and source-label audit',
        '1,038 photo candidates', 'Audit/review queue; no new prediction head', None,
        'No training; suspected physical-fruit overlap; 640 source fruit+398 legacy; zero human verification', 'Inactive; no candidate model',
        'No independent organic deterioration, mold, wetness or contamination model', 'Fruit source CC-BY flag; legacy mixed rights and unverified annotations',
        'HUMAN_VALIDATION_REQUIRED', 'Resolve grouping and labels first')
    add('Safety policy engines', 'sisa-safety-v1 / saber-policy-v1', 'Declaration and review-based safeguards',
        'Seller/admin evidence, risk checklist, moderation and validated classification status', 'Blocked/review/no-known-trigger or SABER review decisions', None,
        'Existing rule regressions and Phase16 synthetic scenarios; model evidence cannot certify safety',
        'Existing application code retained; live deployment not checked', 'No-known-trigger is not safe certification; publication needs admin policy gate', source,
        'RETAIN_ACTIVE', 'Keep existing rules; authenticated end-to-end deployment not verified')
    add('Suitability engine', 'sisa-suitability-v1', 'Use-specific provisional fit',
        'Confirmed material, observations and provenance, origin/storage/moisture/history', 'Nullable score, reasons, missing/conflicting evidence', None,
        'Existing suitability tests; model-origin observations ignored; paper profile absent', 'Existing deterministic code retained',
        'Scores are business rules, not probability or safety; no paper profile', source,
        'RETAIN_ACTIVE', 'Preserve existing supported profiles and null/unknown behavior')
    add('Upcycling engine', 'sisa-upcycling-v1 / sisa-upcycling-kb-v1', 'Provisional category/stock/process matching',
        'Confirmed category/evidence, quantity, tools, buyer goals', 'Eligible/conditional/excluded recipes with requirements/provenance', None,
        '25 provisional recipes: textile8 wood7 plastic6 organic4 paper0; scenario tests', 'Existing deterministic code retained',
        'No paper coverage or verified market outcomes; blocked/unknown evidence suppresses actionable steps', source,
        'RETAIN_ACTIVE', 'Retain existing scope; human validation of recipes remains needed')
    add('Economic estimator', 'unversioned module within current upcycling code', 'Arithmetic over declared batch assumptions',
        'Cost/yield/price ranges with user/sourced/provisional provenance', 'Nullable costs/revenue/gross-surplus/margin and missing fields', None,
        'Existing economics tests and explicit synthetic arithmetic scenario; no new market data', 'Existing deterministic code retained',
        'Not learned forecasting or verified earnings; missing inputs remain null', source,
        'RETAIN_ACTIVE', 'Use only explicit assumptions; no fabricated financial coverage')
    add('Integration entrypoints/browser inference', 'Current src/lib/ai, Convex and V2 browser assets', 'Existing advisory orchestration and publication guards',
        'Photo inference plus confirmed seller/admin records', 'Material suggestion, policy/suitability summaries, gate results', None,
        'Read-only audit, existing backend mocks/pure predicates; old V2 browser parity evidence', 'Existing code retained; no new wiring',
        'Phase12 OOD and policy D are not connected to active app; no real authenticated photo-to-publication test this phase', source,
        'HUMAN_VALIDATION_REQUIRED', 'Separate reviewed integration work required; no behavior change here')
    add('Uncertainty-aware decision policy', 'phase16-policy-v1-experimental', 'Separate category support, uncertainty and scope confirmation',
        'Five-class scores, OOD score, optional documented outside-scope confirmation', 'supported/uncertain/unsupported; safety always required', None,
        'Frozen-threshold historical575+61 evaluation; no fresh joint calibration', 'Research-only inactive',
        'More manual review and lower material acceptance; no automatic unsupported confidence threshold', source,
        'EXPERIMENTAL_CANDIDATE', 'Candidate logic only; not deployment-ready')
    add('New confidence calibration', 'Phase16 readiness decision', 'Potential future probability calibration',
        'Fresh reliable development labels required', 'No fitted temperature or recalibrated probabilities', None,
        'Raw ECE/Brier evaluated; all old validations protected; eligible fresh development n0', 'Not fitted/inactive',
        'Training data or old test outcomes cannot supply honest new calibration', 'Same data/weight rights constraints as relevant model',
        'DISABLED_INSUFFICIENT_EVIDENCE', 'Acquire separate development labels before fitting')
    save('component_inventory.json', rows)
    return rows


def report():
    rows = components(); c = read(OUT / 'combined_metrics.json'); cal = read(OUT / 'calibration_metrics.json')
    config = read(OUT / 'decision_policy_configuration.json'); queue = read(OUT / 'review_consolidation_summary.json')
    scenario = read(OUT / 'scenario_results.json'); plastic = read(OUT / 'plastic_development_diagnostics.json')
    timing = read(OUT / 'end_to_end_latency.json'); scenarios_initial = read(OUT / 'scenario_results_initial.json')
    decisions = read(OUT / 'decision_predictions.json')
    distributions = {}
    for split in ['test', 'regression']:
        distributions[split] = {}
        for actual in [0, 1]:
            subset = [row for row in decisions if row['split'] == split and row['actual_ood'] == actual]
            arrays = {'material_top1': [max(row['material_scores']) for row in subset],
                      'material_margin': [sorted(row['material_scores'])[-1] - sorted(row['material_scores'])[-2] for row in subset],
                      'ood_probability': [row['ood_score'] for row in subset]}
            distributions[split]['source_unsupported' if actual else 'source_supported'] = {
                name: {'n': len(values), 'mean': float(np.mean(values)),
                       'quantiles_0_10_25_50_75_90_100': np.quantile(values, [0, .1, .25, .5, .75, .9, 1]).tolist()}
                for name, values in arrays.items()}
    save('confidence_distributions.json', {'source_proxy_labels_only': True, 'threshold_selection': False, 'splits': distributions})
    failures = {}
    for split in ['test', 'regression']:
        subset = [row for row in decisions if row['split'] == split]
        failures[split] = {name: {
             'accepted_unsupported_source_ids': [row['image_id'] for row in subset if row['actual_ood'] and row['decisions'][name] == 'supported'],
             'supported_deferred_ids': [row['image_id'] for row in subset if not row['actual_ood'] and row['decisions'][name] != 'supported'],
             'accepted_wrong_material_ids': [row['image_id'] for row in subset if not row['actual_ood'] and row['decisions'][name] == 'supported' and row['material_prediction'] != row['material_target']]}
             for name in subset[0]['decisions']}
    save('decision_failure_analysis.json', {'cohorts_kept_separate': True,
         'source_label_limit': 'Failures against frozen proxy labels; no new human-confirmed annotations', 'by_split': failures})
    rules_tests = []
    for status in read(OUT / 'existing_rule_test_status.json'):
        file = OUT / f"{status['suite']}_tests.log"
        text = file.read_text(encoding='utf-8')
        count, passed, failed = [int(re.findall(r'\b' + name + r' (\d+)', text)[-1]) for name in ['tests', 'pass', 'fail']]
        rules_tests.append({'suite': file.name, 'tests': count, 'passed': passed, 'failed': failed})
    save('scenario_harness_correction.json', {'initial_passed': scenarios_initial['passed'], 'initial_failed': scenarios_initial['failed'],
         'cause': 'Harness incorrectly required nonempty seller tool lists for every recipe; plastic feedstock explicitly uses an external processor and tools=[]',
         'correction': 'Assert tool list matches recipe and processing requirements are present; no application code changed',
         'final_passed': scenario['passed'], 'final_failed': scenario['failed']})
    save('rule_test_summary.json', rules_tests)
    material_bins = cal['material_supported_test_only']['calibration']['bins']; ood_bins = cal['ood_full_test_binary']['calibration_bins']
    analysis = read(OUT / 'threshold_analysis.json')
    fig, axes = plt.subplots(2, 2, figsize=(11, 8), layout='constrained')
    for ax, bins, count_key, mean_key, title in [
        (axes[0, 0], material_bins, 'n', 'confidence', 'Material confidence: supported303 only'),
        (axes[0, 1], ood_bins, 'count', 'mean_confidence', 'OOD binary confidence: full575')]:
        ax.plot([0, 1], [0, 1], '--', color='gray')
        ax.scatter([r[mean_key] for r in bins], [r['accuracy'] for r in bins], s=[max(20, r[count_key]) for r in bins])
        ax.set(xlim=(0, 1), ylim=(0, 1.03), xlabel='Unmodified confidence', ylabel='Empirical bin accuracy', title=title)
    coverage = analysis['material_coverage_selective_error']
    axes[1, 0].plot([1 - r['manual_review']['rate'] for r in coverage],
        [r['selective_category_error']['rate'] if r['selective_category_error']['rate'] is not None else np.nan for r in coverage], marker='.')
    axes[1, 0].set(xlabel='Automatic category coverage (n575)', ylabel='Selective category error', title='Historical source-proxy curve; no selection')
    tradeoff = analysis['ood_far_frr']
    axes[1, 1].plot([r['ood_review_threshold'] for r in tradeoff], [r['unsupported_false_acceptance']['rate'] for r in tradeoff], label='FAR /272')
    axes[1, 1].plot([r['ood_review_threshold'] for r in tradeoff], [r['supported_false_rejection_or_deferral']['rate'] for r in tradeoff], label='FRR /303')
    axes[1, 1].axvline(config['ood_review_threshold'], linestyle=':', color='black', label='Frozen validation threshold')
    axes[1, 1].legend(); axes[1, 1].set(xlabel='OOD review threshold', ylabel='Rate', title='Descriptive grid; no new threshold fitted')
    fig.savefig(OUT / 'reliability_coverage_tradeoffs.png', dpi=150); plt.close(fig)
    aliases = {'A_raw_material_only': 'A raw material', 'B_existing_confidence_rules': 'B existing confidence rules',
        'B2_previous_safety_screening_frozen_validation_threshold': 'B2 prior safety-screen baseline',
        'C0_raw_material_plus_ood_reference': 'C0 raw material + OOD', 'C_confidence_rules_plus_ood': 'C existing rules + OOD',
        'D_uncertainty_aware': 'D proposed uncertainty policy'}
    headers = ['Configuration', 'Supported accepted', 'Correct category / all supported', 'Unsupported accepted', 'Supported review/deferral', 'Manual category review']
    def metric_table(split, group=None):
        values = c['split_results'][split]['all'] if group is None else c['split_results'][split]['by_group'][group]
        return table(headers, [(aliases[k], rate(v['supported_acceptance']), rate(v['correct_material_all_supported']),
            rate(v['unsupported_false_acceptance']), rate(v['supported_false_rejection_or_deferral']), rate(v['manual_review'])) for k, v in values.items()])
    current = c['split_results']['test']['all']['C_confidence_rules_plus_ood']; proposed = c['split_results']['test']['all']['D_uncertainty_aware']
    material_cal = cal['material_supported_test_only']['calibration']; ood_cal = cal['ood_full_test_binary']
    matrix_table = table(['Component', 'Version', 'Selection', 'Activation / integration limit'],
         [(r['component'], r['version'], r['selection'], r['activation'] + '; ' + r['integration_readiness']) for r in rows])
    full_inventory = []
    for component in rows:
        full_inventory.append(f"### {component['component']}\n\nVersion: {component['version']}. Purpose: {component['purpose']}. Input: {component['input']}. Output: {component['output']}. "
             f"Model bytes: {component['model_bytes'] if component['model_bytes'] is not None else 'not applicable / see historical asset inventory'}. "
             f"Evidence: {component['evidence']}. Activation: {component['activation']}. Limits: {component['limitations']}. "
             f"License: {component['license_status']}. Readiness: {component['integration_readiness']}.\n")
    matrix_doc = '# SABER AI model selection matrix — Phase 16\n\n' + \
        'RETAIN_ACTIVE means preserve existing implementation and local development scope; it is not a new production activation. All learned screening/condition/hazard candidates remain inactive.\n\n' + matrix_table + \
        '\n\nSelection compares evidence scope, source independence, acceptance/review costs, confidence calibration, size, ONNX/browser support, image/weight licensing and human validation. High archive accuracy alone does not permit promotion.\n\n' + '\n'.join(full_inventory)
    (AI / 'docs/AI_MODEL_SELECTION_MATRIX.md').write_text(matrix_doc, encoding='utf-8')
    policy_doc = f'''# SABER AI experimental decision policy — Phase 16

Version: {config['version']}. **Research-only, inactive, not connected to application behavior.** Category decisions are separate from safety, suitability and publication. Every outcome continues declaration-based safety assessment and mandatory admin publication checks.

| State | Required evidence | Proposed response |
|---|---|---|
| supported | Valid available scores pass the frozen development-derived support tests | Suggest category; seller confirms/corrects; safety/admin checks continue |
| uncertain | Invalid/unavailable input, ambiguous photo, OOD review signal, or material scores fail support tests | Retain predictions and provenance; request category information/review; do not automatically reject listing |
| unsupported | Documented outside-scope confirmation from the seller/reviewer workflow | Do not force a category; request review; continue safety independently |

Frozen thresholds: material top-1 >={config['supported_min_material_confidence']:.15f}; top-two margin >={config['supported_min_material_margin']:.15f}; OOD probability <{config['ood_review_threshold']:.15f}. The material thresholds are complements of the original Phase 12 validation-selected confidence/margin OOD operating points. They were not calibrated probabilities of category correctness, and their joint use has no fresh development validation. The OOD cutoff is the previously frozen Phase 12 validation cutoff. No protected image or known failure selected these values in Phase 16.

There is **no calibrated automatic unsupported cutoff**. High OOD confidence alone maps to uncertain. confirmed_outside_scope is an experimental trusted-workflow input; no application adapter/authentication or actual reviewer verification was added here. Dataset OOD labels were not injected into the decision function as confirmation. Consequently, photographic evaluation has zero automatic unsupported states. A future automatic interval would require fresh labeled development data; none is currently eligible.

Existing validation sets are protected prior evaluations, training images are not held-out calibration, and new candidate labels/physical groups are unverified. Temperature scaling and new support/rejection thresholds were therefore not fit. Raw confidence calibration is reported descriptively. Do not interpret raw softmax as real-world correctness probability.

No state grants safety clearance, chemical/B3/microbiological certification, resale eligibility or automatic publication. Unsupported is not hazardous. Missing/contradictory declarations and admin rejection remain independent triggers. Seller category correction cannot approve a listing. Inactive hazard/condition outputs are not authoritative evidence. Existing application rules and business profiles remain unchanged.

On the historical575 cohort, C accepts supported {rate(current['supported_acceptance'])} versus D {rate(proposed['supported_acceptance'])}; unsupported acceptance changes {rate(current['unsupported_false_acceptance'])} to {rate(proposed['unsupported_false_acceptance'])}. D increases manual review {rate(current['manual_review'])} to {rate(proposed['manual_review'])}. This is a coverage/review tradeoff, not evidence for activation. Both C and D defer the six known plastic cases; no recovered acceptance or new hard-listing-rejection benefit is claimed. Source/code: ai/scripts/phase16_combined.py and the isolated experiment configuration.
'''
    (AI / 'docs/AI_DECISION_POLICY.md').write_text(policy_doc, encoding='utf-8')
    human_doc = f'''# SABER AI human validation plan — Phase 16

Five original queues plus protected OOD failure references have been consolidated without modifying any original file. Exact processed SHA deduplication indexed **{queue['indexed_references']} references across {queue['unique_images']} unique photos**, removing {queue['deduplicated_references']} repeated index references only. Unresolved references: {queue['unresolved_references']}; zero human/expert labels were invented. Physical objects with different image hashes were not silently merged.

Use ../experiments/phase16-combined-evaluation-v1/review_gallery.md to open originals, consolidated_review_index.csv as a separate blank template for each reviewer, and consolidated_review_references.json to trace every original queue/image ID, task and source label. Original phase-specific galleries and annotation instructions remain authoritative. The consolidated CSV indexes images; its row count is not the number of completed annotations or independent physical lots.

Priority counts: {json.dumps(queue['priority'], sort_keys=True)}. Prioritize plastic false reviews and missed unsupported objects, battery cross-domain box annotation, disputed material/mixed scope, condition same-fruit/session links and genuine production lots. P0 assignment reflects the original priorities and hazard/failure tasks; it is not a learned risk score. Never train, calibrate or tune thresholds on locked historical cases. Previously evaluated Phase 15 new-source candidates are also locked as regression references.

| Review task | Record | Required distinction |
|---|---|---|
| Material/scope | Five categories, unknown or mixed; incorrect source-label flag and object scope | Production waste vs post-consumer vs finished product vs generic/unknown |
| OOD | Eligible object scope, primary subject, mixed/occluded state and rationale | Foreground listing eligibility vs merely an annotated object somewhere in scene |
| Hazard | Review target scope and box every supported visible battery; annotation file and reviewer | Missing boxes are not negatives; model boxes are not human truth; appearance cannot certify contamination |
| Condition | Visible-sign states plus ambiguity/not-observable and evidence | Source fresh/rotten vs agent proposal vs human vs expert; no forced severity/mold labels |
| Identity | Physical object/bunch, lot, capture session and source environment | Unknown identities stay unknown; same-session images remain grouped |

Two independent reviewers should inspect full-resolution originals before viewing model scores. Preserve disagreements, use a separate adjudicator, and keep role/ID/time/provenance. Hazard scope and difficult deterioration signs need appropriate specialist review; expert confirmation must be attributable to an actual expert. Reuse existing Phase 13.1 and Phase 14 annotation schemas rather than creating guessed boxes or replacing source labels. All consolidated confirmed-category, condition, box-file, reviewer and expert fields remain blank.

For future Phase 17, collect rights-cleared UMKM lots from independent producers across all five classes, supported difficult plastics and unsupported/mixed objects. Allocate entire physical/capture families before splitting. Reserve fresh calibration development labels and an untouched source-held-out test; keep present benchmarks as regression only. Determine sample size from required error tolerances and subgroup precision, not a promised target count. Confirm image attribution and pretrained/weight lineage separately. This document is a plan, not completed human verification, data collection, model training or Phase 17 execution.
'''
    (AI / 'docs/AI_HUMAN_VALIDATION_PLAN.md').write_text(human_doc, encoding='utf-8')
    usage = budget()
    rule_passed = sum(r['passed'] for r in rules_tests); rule_failed = sum(r['failed'] for r in rules_tests)
    scenario_table = table(['Synthetic scenario', 'Status'], [(r['name'], r['status']) for r in scenario['scenarios']])
    all_group_tables = '\n\n'.join(f"### {group}\n\n{metric_table('test', group)}" for group in c['split_results']['test']['by_group'])
    text = f'''# Phase 16: Combined AI Evaluation, Confidence Calibration and Decision Policy

**Phase 16 complete: no model retraining, no calibration fitting, no model export or activation, and no active application behavior changed.** Keep material V2 in its existing local development scope. OOD/policy D remain experimental; hazard and condition models remain disabled. No independent UMKM production-waste performance or fresh joint calibration is established.

## 1. Verified component and evidence inventory

The audit covers {len(rows)} logical components and all {len(read(OUT / 'model_asset_inventory.json'))} existing PT/ONNX assets, including meaningful historical/last/interrupted checkpoints. Full inputs, outputs, bytes, versions, activation, evidence, limits, license status and integration readiness are in component_inventory.json and AI_MODEL_SELECTION_MATRIX.md. Before/after SHA manifests protect models, reports, queues, source rules, benchmarks, licensing records and manifests. No original data or weights were deleted.

Repository evidence verifies: material341/353 (96.60%) internal correct; Phase12 OOD547/575 (95.13%), AUROC0.990075, FAR16/272 and FRR12/303; six rejected plastics all classified plastic by V2; Phase13 battery176/182 internal image recall but0/93 legacy+0/2 TACO external; Phase13.1 no recovery training; Phase14 no new condition model due to suspected object leakage; Phase15 no new training and405 pending review photos. The 95 external battery cases are two separate source cohorts, not 95 new expert-verified independent objects. Historical metrics are not reinterpreted as field results.

## 2. Comparable photographic configurations

All configurations use identical measured frozen scores and image IDs on the Phase12 historical primary575 cohort (303 supported /272 unsupported). The 61 hard regressions (59 nominal supported +2 known shoes) stay separate. Source labels, physical-object uncertainty and mixed/foreground ambiguity remain. The material classifier has no sixth unknown class, so raw top-1 forces every photo into a category; that is a diagnostic baseline, not permission to publish.

A: raw material. B: current confidence >=0.7 and margin >=0.2 review rules. B2: B plus the prior four-way screening model at its previously frozen validation threshold; it does not verify safety. C0: raw material plus Phase12 OOD. C: current confidence rules plus Phase12 OOD. D: proposed three-state policy using frozen development-derived confidence, margin and OOD thresholds. Missing seller declarations cannot be evaluated from these photographs; actual declaration/safety rules are tested separately in synthetic business scenarios.

{metric_table('test')}

Every numerator/denominator is reported explicitly. Supported false rejection here means review/deferral rather than a permanent listing rejection. Manual review is category-review only; the independent admin publication gate remains required for575/575 primary and61/61 regression examples in any proposed listing workflow, not completed human reviews. Mandatory safety/admin checks remain even when a category is supported. Automatic listing approvals are zero for all configurations. Selective category error counts incorrect accepted supported categories and accepted unsupported source objects, over all accepted categories; this is source-proxy decision error, not safety error.

## 3. Tradeoff and protected regressions

C accepts supported290/303 (95.71%) and unsupported15/272 (5.51%). D accepts286/303 (94.39%) and12/272 (4.41%); correct supported category throughput changes283/303 to280/303. Manual category review changes270/575 to277/575. The 3/272 fewer unsupported accepts cost four fewer supported acceptances and seven additional reviews. This does not justify automatic selection or promotion; D's joint thresholds lack fresh validation.

{metric_table('regression')}

Hard regressions are already known outcomes and never tune parameters. The baby boot remains an explicit difficult unsupported case. Six plastic failures remain uncertain under both C and D, with correct raw plastic predictions. No automatic unsupported decision or listing rejection is introduced. Because C already means review, D does not claim to recover six auto-accepted plastics or fix an existing hard-rejection behavior.

## 4. Confidence calibration and diagnostic curves

No fresh eligible calibration development set exists (n0). Original validation sets are protected prior evaluations, training images cannot supply honest held-out calibration, and new-source labels/identity groups remain unverified. Temperature scaling, separate automatic-unsupported thresholds and a newly optimized interval were therefore **not fitted**. No temperature or before/after gain is fabricated. The current raw confidence remains uncalibrated for real-world correctness.

Material calibration uses only303 supported source-labeled photos: ECE10={material_cal['ece10']:.6f}, multiclass Brier sum={material_cal['multiclass_brier_sum']:.6f}, NLL={material_cal['nll']:.6f}. OOD calibration uses575 binary source-labeled photos: ECE10 at the original0.5 class-confidence definition={ood_cal['ece10_default_half']:.6f}, binary Brier={ood_cal['brier_ood']:.6f}. These targets and denominators differ and must not be pooled. Reliability diagrams show unmodified confidence, not independent field calibration. confidence_distributions.json retains per-cohort supported/unsupported counts, means and fixed quantiles of material top-1, margin and OOD probability; these descriptive distributions do not select parameters.

threshold_analysis.json and reliability_coverage_tradeoffs.png contain a predeclared0..1 grid in0.05 increments for FAR/FRR and material coverage/selective error. These are descriptive curves on historical outcomes, with **no optimal point selected** and no parameter update. Threshold provenance in decision_policy_configuration.json references original Phase12 validation-selected operating points. Raw softmax is not a verified probability of correctness, hazard absence or suitability.

## 5. Experimental three-state policy

SUPPORTED: suggest category for seller confirmation/correction, continue safety/admin checks. UNCERTAIN: preserve scores, request category information/review, do not automatically reject. UNSUPPORTED: documented outside-scope confirmation, no forced category, safety remains independent. All paths prohibit automatic publication or admin override. Missing/invalid scores, unavailable inference and unclear photos yield uncertain.

Frozen support tests: top-1 >={config['supported_min_material_confidence']:.15f}, top-two margin >={config['supported_min_material_margin']:.15f}, OOD <{config['ood_review_threshold']:.15f}. They reuse previous development-selected thresholds without touching protected validation/test data for new fitting. Joint validity is unverified. No calibrated automatic unsupported cutoff exists; high OOD scores alone stay uncertain. No actual human confirmation was supplied from dataset labels, so all model-only photographic negative outcomes remain uncertain, not unsupported. Full contract: AI_DECISION_POLICY.md. It is isolated Python research code, not an application adapter.

## 6. Plastic failure analysis and development diagnostics

Phase15 reproduces the six OOD scores0.640–0.924 at frozen threshold0.4980655, while material plastic confidence is0.9675–0.999997 and PyTorch/ONNX top-1 agrees. All six are also reviewed at0.5. This localizes rejection to OOD rather than material class order, tiny cutoff error or a found preprocessing implementation mismatch. Ambiguous lids/disks, transparent containers, color/reflection, framing and source bias remain possible visual causes; no matched source/segmentation experiment proves a single cause.

Five nonprotected original training plastic examples were chosen from the frozen Phase15 development manifest, not the six failures. OOD reviews0/5 originals and0/5 after each brightness0.8/1.2,90-degree rotation, scale0.65 gray-canvas and border-ablation variant. Thus this tiny probe does not reproduce the six failures and cannot establish invariance or identify a remedy. Per-image score shifts are preserved. Some examples may have been seen by OOD training; all results are diagnostic rather than independent accuracy. Brightness changes color/reflections; scale alters framing/context; destructive border ablation can hide object evidence. No labels, thresholds or checkpoints changed.

## 7. Safety rules and publication boundaries

Read-only inspection and existing rule regressions verify seller risk declarations, missing/contradictory evidence, prohibited flags and moderation rejection. sisa-safety-v1 and SABER safety rules are distinct existing layers; their meanings are documented rather than merged. Unsupported category and supported category both continue safety assessment. Model failure contributes no safety evidence. Inactive model-origin condition observations are ignored by suitability. Confirmed prohibited material cannot be published even with a stale approved status; pending/rejected listings and seller corrections cannot satisfy mandatory publication approval.

Synthetic checks exercise pure functions and existing mocked backend handlers, not a live deployed user roundtrip. Safety no_known_policy_trigger means no known rule trigger from supplied evidence, never safe certification. The orchestration entrypoint treats classification as advisory alongside separately confirmed category/evidence; D is not wired into it. Routing an unconfirmed shoe/electronic/mixed/unclear example to unknown is an isolated proposed-policy fixture, not a claim that the active UI already runs OOD.

## 8. Suitability, upcycling and economic evaluation

Unknown critical fields and contradictory condition observations retain null scores/reasons/provenance and suppress actionable steps. Suitability is a provisional deterministic fit score, separate from classification confidence and safety certification. Blocked material yields no actionable recommendations. Current knowledge base has25 provisional recipes: textile8, wood7, plastic6, organic4, **paper0**. Paper also lacks a dedicated suitability profile. Its scenario correctly returns no actionable recipe/score; missing coverage was not fabricated or silently added.

For the four supported recipe groups, scenarios check category matching, required tools as defined by each recipe, processing constraints and source provenance. Plastic feedstock deliberately has no seller tool requirement because an external processor handles shredding. Missing economic inputs yield null costs/revenue/surplus. A separate explicitly synthetic arithmetic fixture uses costs200, revenue300–600 and gross surplus100–400 IDR; these are test assumptions, not market prices, forecasts or financial outcomes. No recommendation depends on inactive hazard/condition predictions.

## 9. Synthetic scenarios and regression tests

{scenario_table}

Final synthetic scenarios: {scenario['passed']} passed / {scenario['failed']} failed. Existing safety/suitability/upcycling/intelligence/backend rule regressions: {rule_passed} passed / {rule_failed} failed. Seven additional Python policy/protocol tests cover invalid evidence, all three states, exact denominators, frozen threshold provenance, review deduplication, plastic deferral and locking all210 previously scored new-source candidates. Final completion_verification.json records counts and asset checks.

One initial harness assertion failed because it required a nonempty tools list for external-processor plastic feedstock. The recipe explicitly specifies tools=[] and processing requirements. The harness now checks exact recipe tool representation plus processing constraints. Initial17-pass/1-failure results remain preserved in scenario_results_initial.json; final18-pass/0-failure results are separate. Application behavior was not changed to satisfy a test.

## 10. Local photo-to-decision latency

{table(['Configuration', 'n', 'Median ms', 'p95 ms'], [(name, value['n'], f"{value['median_ms']:.3f}", f"{value['p95_ms']:.3f}") for name, value in timing['measurements'].items()])}

Measured on RTX4050 FP32 batch1,40 deterministic historical images/configuration after five warmups. Includes JPEG decode, EXIF/RGB,224px preprocessing, transfer, GPU inference, CPU probability transfer and decision logic. Both-model load time ({timing['model_load_both_ms_separate']:.1f} ms) is separate. No network, browser, seller interaction or backend/admin workflow is included. Fixed measurement order/cache/thermal variation prevents claiming D is inherently faster than C. Actual deployed end-to-end integration latency remains unmeasured. B2 timing is not newly measured; previous model timing remains in frozen evidence.

## 11. Consolidated human validation

Five original CSV queues plus OOD failure references yield {queue['indexed_references']} indexed references, {queue['unique_images']} unique SHA photos, {queue['deduplicated_references']} repeated references, {queue['unresolved_references']} unresolved paths. P0={queue['priority']['P0']}, P1={queue['priority']['P1']}. Original files/annotations/images remain untouched. No physical-object grouping was inferred from different hashes. The CSV template remains blank for actual category/scope, condition, boxes, reviewer/time/confidence and expert fields. Review tasks cover OOD ambiguity, cross-domain battery boxes, condition leakage, six plastic rejections, uncertain material labels and real production lots. AI_HUMAN_VALIDATION_PLAN.md describes independent review and adjudication, rights checks and fresh source/capture-separated calibration/test collection.

## 12. Selection and Phase17 recommendation

{matrix_table}

Retain the current material model and existing rules within their present scope. C and D are offline experimental comparisons, not ready for activation. D's lower unsupported acceptance costs valid-material coverage and review load; its unsupported confidence tier is intentionally absent. Battery weights remain disabled for failed generalization; condition models lack sufficient verified evidence. No high archive score overrides those limits. New calibration and production promotion remain blocked.

For Phase17, recommend fresh human-reviewed production-lot evaluation, independent category/scope/condition declarations, a separate calibration development set, untouched source-held-out testing, explicit paper coverage decisions and a separately reviewed integration/parity/latency proposal. Keep historical cases as regression and hazard/admin checks independent. No Phase17 execution, retraining or active integration began here.

## 13. Storage, preservation and artifacts

At report measurement additional Phase16 AI bytes are {usage['phase16_growth_bytes']:,}; cumulative charged storage {usage['cumulative_additional_charged_bytes']:,}/5,000,000,000. The charge preserves the777,612,124-byte acquisition peak plus growth from the16,880,761,638-byte post-cleanup baseline. No new dataset/model download, offline augmentation, image copy tree, checkpoint, production ONNX export or protected deletion occurred. Compiled scenario code and review indexes stay inside this isolated experiment. Existing app source hashes and git tracked diff are checked at completion.

Main artifacts: component_inventory.json, model_asset_inventory.json, freeze.json, combined_metrics.json, decision_predictions.json, calibration_readiness.json, calibration_metrics.json, threshold_analysis.json, reliability_coverage_tradeoffs.png, decision_policy_configuration.json, plastic_regression_analysis.json, plastic_development_diagnostics.json, scenario_results*.json, existing rule test logs, rule_test_summary.json, consolidated_review_index.csv, consolidated_review_references.json, review_gallery.md, end_to_end_latency.json and completion_verification.json. All four requested documents are under ai/docs. Scripts are under ai/scripts; no active application imports them.

## Per-group photographic results

{all_group_tables}
'''
    (AI / 'docs/PHASE16_COMBINED_AI_EVALUATION_REPORT.md').write_text(text, encoding='utf-8')
    save('report_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget(),
         'documents': ['PHASE16_COMBINED_AI_EVALUATION_REPORT.md', 'AI_MODEL_SELECTION_MATRIX.md', 'AI_DECISION_POLICY.md', 'AI_HUMAN_VALIDATION_PLAN.md'],
         'rule_tests_passed': rule_passed, 'synthetic_scenarios_passed': scenario['passed']})
    print(json.dumps({'components': len(rows), 'rule_tests': rules_tests, 'scenario_passed': scenario['passed'], 'storage': budget()}, indent=2))


if __name__ == '__main__':
    report()
