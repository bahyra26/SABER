"""Frozen evaluation and reference-only human review consolidation; no model fitting."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json
from phase15_material import CLASSES, MATERIAL, EXPORT, P12

OUT = AI / 'experiments/phase16-combined-evaluation-v1'
P15 = AI / 'experiments/phase15-material-robustness-v1'


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save(name, value):
    write_json(OUT / name, value)


def budget():
    base = read(P12 / 'readiness.json'); current, _ = directory_size_bytes(AI)
    charged = base['prior_acquisition_peak_bytes'] + max(0, current - base['baseline_ai_bytes'])
    if charged + 100_000_000 > 5_000_000_000:
        raise RuntimeError('Storage reserve exhausted')
    return {'cumulative_additional_charged_bytes': charged, 'cap_bytes': 5_000_000_000,
            'phase16_growth_bytes': current - read(OUT / 'initial_state.json')['ai_bytes']}


def freeze_check():
    frozen = read(OUT / 'freeze.json')
    changed = [p for p, h in frozen.items() if not (AI / p).is_file() or sha256_file(AI / p) != h]
    if changed:
        raise RuntimeError(f'Protected assets changed: {changed}')
    return len(frozen)


def policy(probabilities, ood_score, config, *, confirmed_outside_scope=False, image_available=True):
    import math
    valid = isinstance(probabilities, (list, tuple)) and len(probabilities) == 5
    valid = valid and all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and 0 <= v <= 1 for v in probabilities)
    valid = valid and abs(sum(probabilities) - 1) <= 1e-4
    finite_ood = isinstance(ood_score, (int, float)) and not isinstance(ood_score, bool) and math.isfinite(ood_score) and 0 <= ood_score <= 1
    if confirmed_outside_scope is True:
        state, reason = 'unsupported', 'documented_scope_confirmation_required'
    elif not image_available or not valid or not finite_ood:
        state, reason = 'uncertain', 'unavailable_or_invalid_model_evidence'
    else:
        ranked = sorted(probabilities, reverse=True)
        supported = ranked[0] >= config['supported_min_material_confidence'] and \
            ranked[0] - ranked[1] >= config['supported_min_material_margin'] and ood_score < config['ood_review_threshold']
        state, reason = ('supported', 'frozen_development_thresholds_passed') if supported else ('uncertain', 'model_evidence_requires_category_review')
    return {'state': state, 'reason': reason, 'suggested_category':
            CLASSES[max(range(5), key=lambda i: probabilities[i])] if valid and state == 'supported' else None,
            'manual_category_review': state != 'supported', 'safety_assessment_required': True,
            'auto_publish': False, 'can_override_admin': False, 'hazard_or_condition_clearance': False}


def consolidate_queues(frozen):
    paths = [AI / 'datasets/manifests/human_review_queue.csv', P12 / 'human_review_queue.csv',
             AI / 'experiments/phase131-hazard-recovery-v1/human_annotation_queue.csv',
             AI / 'experiments/phase14-organic-deterioration-v1/human_review_queue.csv',
             P15 / 'human_review_queue.csv']
    protected = read(AI / 'experiments/phase14-organic-deterioration-v1/protected_evaluation_manifest.json')
    protected_hashes = {r['sha256'] for r in protected['records']}
    dev_hashes = {r['processed_sha256'] for r in read(P15 / 'development_diagnostic_manifest.json')}
    protected_hashes.update(r['sha256'] for r in read(P15 / 'material_predictions.json') if r['sha256'] not in dev_hashes)
    save('protected_evaluation_hashes.json', sorted(protected_hashes))
    indexed = {}; missing = []; references = 0
    inventory = {r['image_id']: r for r in csv.DictReader((AI / 'datasets/manifests/image_inventory.csv').open(encoding='utf-8'))}

    def append(row, source, position, task):
        nonlocal references
        relative = row.get('file_path') or row.get('image_path') or row.get('path') or inventory.get(row.get('image_id'), {}).get('file_path')
        if not relative:
            missing.append({'source': source, 'row': position, 'reason': 'no_resolvable_image_reference'}); return
        path = (AI / relative).resolve()
        if not path.is_relative_to(AI / 'datasets') or not path.is_file():
            missing.append({'source': source, 'row': position, 'path': relative, 'reason': 'missing_or_outside_dataset'}); return
        digest = sha256_file(path)
        supplied = row.get('sha256') or row.get('processed_sha256')
        if supplied and supplied != digest:
            raise ValueError('Queue image hash mismatch')
        frozen[path.relative_to(AI).as_posix()] = digest
        rec = indexed.setdefault(digest, {'sha256': digest, 'file_path': path.relative_to(AI).as_posix(),
             'references': [], 'tasks': [], 'priority': 'P1', 'human_verified': False,
             'expert_confirmed': False, 'evaluation_locked': digest in protected_hashes})
        references += 1
        rec['references'].append({'queue_path': source, 'row_index_zero_based': position,
             'image_id': row.get('image_id'), 'original_label': row.get('original_label'),
             'reason': row.get('review_reason') or row.get('reason_for_review') or row.get('exclusion_reason') or row.get('annotation_status'),
             'source_url': row.get('source_url'), 'license_id': row.get('license_id'),
             'original_human_verified': row.get('human_verified'), 'task': task})
        rec['tasks'] = sorted(set(rec['tasks'] + [task]))
        if 'hazard' in task or 'failure' in task or str(row.get('priority', '')).startswith('P0'):
            rec['priority'] = 'P0'
        if str(row.get('evaluation_locked', '')).lower() == 'true' or row.get('reviewer_decision') == 'holdout_locked':
            rec['evaluation_locked'] = True
    for path in paths:
        rel = path.relative_to(AI).as_posix(); frozen[rel] = sha256_file(path)
        task = 'acquisition_multi_objective' if 'datasets/manifests' in rel else \
               'ood' if 'phase12-' in rel else 'hazard_box_annotation' if 'phase131-' in rel else \
               'condition_and_capture_identity' if 'phase14-' in rel else 'material_and_production_status'
        for i, row in enumerate(csv.DictReader(path.open(encoding='utf-8'))):
            append(row, rel, i, task)
    for i, row in enumerate(read(P12 / 'candidate_failures.json')):
        append(row, 'experiments/phase12-ood-v1/candidate_failures.json', i, 'ood_protected_failure')
    rows = sorted(indexed.values(), key=lambda r: (r['priority'], r['sha256']))
    for i, row in enumerate(rows):
        row['review_id'] = f'AI16-{i + 1:05d}'
    save('consolidated_review_references.json', rows)
    save('unresolved_queue_references.json', missing)
    template = []
    for row in rows:
        template.append({**{k: row[k] for k in ['review_id', 'sha256', 'file_path', 'priority', 'evaluation_locked']},
             'tasks': '|'.join(row['tasks']), 'original_reference_count': len(row['references']),
             'confirmed_category': '', 'supported_scope': '', 'production_waste_status': '',
             'visible_hazard_annotation_file': '', 'condition_states': '', 'physical_object_id': '',
             'capture_session_id': '', 'production_batch_id': '', 'reviewer_id': '', 'reviewed_at': '',
             'reviewer_confidence': '', 'expert_id': '', 'expert_confirmed': False, 'human_verified': False,
             'notes': '', 'status': 'pending'})
    with (OUT / 'consolidated_review_index.csv').open('w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=list(template[0])); writer.writeheader(); writer.writerows(template)
    lines = ['# Phase 16 consolidated review index', '',
         'Use a separate copy of consolidated_review_index.csv for each reviewer. All review fields are blank.', '',
         'Original queues and labels remain unchanged. Inspect full originals. Do not tune on locked evaluations.', '',
         '| Review ID | Priority | Tasks | Image | References |', '|---|---|---|---|---|']
    for row in rows:
        lines.append(f"| {row['review_id']} | {row['priority']} | {', '.join(row['tasks'])} | [Original](../../{row['file_path']}) | {len(row['references'])} |")
    (OUT / 'review_gallery.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    save('review_consolidation_summary.json', {'source_queue_files': [p.relative_to(AI).as_posix() for p in paths],
         'indexed_references': references, 'unique_images': len(rows), 'deduplicated_references': references - len(rows),
         'unresolved_references': len(missing), 'priority': dict(Counter(r['priority'] for r in rows)),
         'human_verified': 0, 'expert_confirmed': 0, 'deduplication': 'Exact processed SHA only; no inferred physical-object merging'})


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    initial, _ = directory_size_bytes(AI); OUT.mkdir(parents=True)
    save('initial_state.json', {'ai_bytes': initial, 'model_training_runs': 0, 'calibration_fits': 0})
    frozen = dict(read(P15 / 'freeze.json'))
    for folder in [P15, AI / 'models']:
        for path in folder.rglob('*'):
            if path.is_file():
                frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    for folder in [AI / 'annotations', AI / 'docs']:
        for path in folder.rglob('*'):
            if path.is_file():
                frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    root = AI.parent
    for folder in [root / 'src/lib/ai', root / 'convex', root / 'tests']:
        for path in folder.rglob('*'):
            if path.is_file():
                frozen['../' + path.relative_to(root).as_posix()] = sha256_file(path)
    assets = []
    for folder in [AI / 'models', AI / 'experiments']:
        for path in folder.rglob('*'):
            if path.is_file() and path.suffix.lower() in {'.pt', '.onnx'}:
                rel = path.relative_to(AI).as_posix(); digest = sha256_file(path)
                frozen[rel] = digest
                assets.append({'path': rel, 'bytes': path.stat().st_size, 'sha256': digest})
    save('model_asset_inventory.json', assets)
    baseline = read(P12 / 'baseline_metrics.json')
    config = {'version': 'phase16-policy-v1-experimental', 'active': False,
         'supported_min_material_confidence': 1 - baseline['material_confidence']['threshold'],
         'supported_min_material_margin': 1 - baseline['material_margin']['threshold'],
         'ood_review_threshold': read(P12 / 'candidate_metrics.json')['candidate']['threshold'],
         'automatic_unsupported_threshold': None,
         'threshold_origin': 'Frozen Phase12 development-validation operating points; reused without refitting or test selection',
         'joint_policy_validated_on_fresh_development': False,
         'unsupported_evidence': 'Documented seller/admin scope confirmation only; model scores alone remain uncertain',
         'auto_listing_approval': False, 'safety_assessment_always_required': True,
         'new_calibration': 'Blocked: all existing validation outcomes are protected; no fresh reliable source/capture-separated labels'}
    save('decision_policy_configuration.json', config)
    save('calibration_readiness.json', {'ready': False, 'eligible_fresh_development_images': 0,
         'temperature_scaling_fit': False, 'temperature': None,
         'reasons': ['Existing material and OOD validation images are protected prior evaluations; no new fitting',
                     'Training images cannot provide honest held-out calibration',
                     'New-source candidate labels/group identities are unverified and SorTex partly seen by OOD'],
         'allowed': 'Report unmodified confidence calibration on historical cohorts; reuse frozen validation thresholds only'})
    consolidate_queues(frozen)
    save('freeze.json', frozen)
    save('preparation_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget()})
    print(json.dumps({'model_assets': len(assets), 'review': read(OUT / 'review_consolidation_summary.json'), 'config': config}, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('stage', choices=['prepare'])
    parser.parse_args(); prepare()
