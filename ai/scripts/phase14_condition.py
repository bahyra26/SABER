"""One source-label organic deterioration experiment, isolated from application inference."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json
from prepare_dataset import orientation_hashes
from build_benchmark_protection import ProtectedBenchmarkMatcher

OUT = AI / 'experiments/phase14-organic-deterioration-v1'
PRIOR = AI / 'experiments/phase131-hazard-recovery-v1'
SPECIES_HOLDOUT = 'banana'


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save(name, value):
    write_json(OUT / name, value)


def budget():
    base = read(AI / 'experiments/phase12-ood-v1/readiness.json')
    current, _ = directory_size_bytes(AI)
    charged = base['prior_acquisition_peak_bytes'] + max(0, current - base['baseline_ai_bytes'])
    if charged + 100_000_000 > 5_000_000_000:
        raise RuntimeError('Insufficient storage reserve')
    return {'cumulative_additional_charged_bytes': charged, 'cap_bytes': 5_000_000_000,
            'phase14_growth_bytes': current - read(OUT / 'initial_state.json')['ai_bytes']}


def freeze_check():
    frozen = read(OUT / 'freeze.json')
    changed = [p for p, digest in frozen.items() if not (AI / p).is_file() or sha256_file(AI / p) != digest]
    if changed:
        raise RuntimeError(f'Protected assets changed: {changed}')
    return len(frozen)


def sheets(rows, prefix):
    for start in range(0, len(rows), 32):
        canvas = Image.new('RGB', (1600, 1120), 'white')
        pen = ImageDraw.Draw(canvas)
        for n, r in enumerate(rows[start:start + 32]):
            with Image.open(AI / r['file_path']) as src:
                im = ImageOps.exif_transpose(src).convert('RGB')
                im.thumbnail((195, 220))
            x, y = n % 8 * 200, n // 8 * 280
            canvas.paste(im, (x, y))
            pen.text((x + 2, y + 223), r['image_id'], fill='black')
            pen.text((x + 2, y + 240), r['original_label'], fill='black')
            pen.text((x + 2, y + 257), 'SOURCE LABEL / UNVERIFIED', fill='black')
        canvas.save(OUT / f'{prefix}-{start // 32 + 1:02d}.jpg', quality=85)


def near(a, b):
    return min((int(x, 16) ^ int(y, 16)).bit_count() for x in a for y in b) <= 8


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    initial, _ = directory_size_bytes(AI)
    OUT.mkdir(parents=True)
    save('initial_state.json', {'ai_bytes': initial, 'training_runs': 0, 'activated': False})
    frozen = dict(read(PRIOR / 'freeze.json'))
    for folder in [PRIOR, AI / 'datasets/conditions-phase73-v1', AI / 'datasets/conditions-phase71-v1',
                   AI / 'experiments/condition-classifier-phase72-weak-v1',
                   AI / 'experiments/condition-classifier-phase73-damage-v1']:
        for p in folder.rglob('*'):
            if p.is_file():
                frozen[p.relative_to(AI).as_posix()] = sha256_file(p)
    for name in ['PHASE7_VISUAL_CONDITION_CLASSIFIER.md', 'PHASE73_CONDITION_MODEL_RECOVERY.md',
                 'COMPACT_DATASET_ACQUISITION_REPORT.md', 'DATASET_LICENSE_REPORT.md',
                 'DATASET_TRAINING_READINESS_REPORT.md', 'PHASE131_HAZARD_RECOVERY_REPORT.md',
                 'condition_annotation_schema.json', 'AI_FALLBACKS.md']:
        frozen['docs/' + name] = sha256_file(AI / 'docs' / name)
    inventory_path = AI / 'datasets/manifests/image_inventory.csv'
    frozen[inventory_path.relative_to(AI).as_posix()] = sha256_file(inventory_path)
    inventory = list(csv.DictReader(inventory_path.open(encoding='utf-8')))
    rows = [dict(r) for r in inventory if r['objective'] == 'material_condition_assessment']
    meta = {r['image_id']: r for r in read(AI / 'datasets/processed/material_condition_assessment/fresh_rotten_fruits_bdd69gyhv8/records.json')}
    old = read(AI / 'datasets/conditions-phase73-v1/experimental.json')
    old_by_hash = {r['image_id']: r for r in old['images']}
    for r in rows:
        path = AI / r['file_path']
        assert path.resolve().is_relative_to(AI / 'datasets')
        assert sha256_file(path) == r['processed_sha256']
        frozen[r['file_path']] = r['processed_sha256']
        with Image.open(path) as src:
            src.load()
            r['fingerprints'] = [f'{v:032x}' for v in orientation_hashes(src)]
            r['actual_size'] = list(src.size)
            r['exif_orientation'] = src.getexif().get(274, 1)
        r.update(original_split=r['split'], human_verified=False, expert_confirmed=False,
                 machine_proposed_label=None, human_reviewed_label=None, expert_confirmed_label=None)
        if r['image_id'] in meta:
            r.update(capture_group=meta[r['image_id']].get('capture_group', ''),
                     species=r['original_label'].rsplit('_', 1)[0],
                     y=int(r['original_label'].endswith('_rotten')), label_origin='source_provided',
                     source_provided_label=r['original_label'], production_waste_relevance='whole_fruit_proxy_unverified')
        else:
            r.update(agent_conditions=old_by_hash[r['processed_sha256']], label_origin='agent_proposed',
                     source_provided_label=None)
    save('inventory_audit.json', rows)
    fruits = [r for r in rows if r['image_id'] in meta]
    parents = list(range(len(fruits)))

    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    links = []
    for i, a in enumerate(fruits):
        for j in range(i):
            b = fruits[j]
            reason = None
            if a['processed_sha256'] == b['processed_sha256'] or a['raw_sha256'] == b['raw_sha256']:
                reason = 'exact'
            elif a['capture_group'] == b['capture_group'] or a['split_group'] == b['split_group']:
                reason = 'prior_capture_or_split_group'
            elif near(a['fingerprints'], b['fingerprints']):
                reason = 'orientation_dhash_le8'
            if reason:
                parents[root(i)] = root(j)
                links.append({'a': a['image_id'], 'b': b['image_id'], 'reason': reason})
    groups = defaultdict(list)
    for i, r in enumerate(fruits):
        groups[root(i)].append(r)
    for group in groups.values():
        gid = min(r['image_id'] for r in group)
        for r in group:
            r['condition_group'] = gid
    protected = read(PRIOR / 'protected_regressions_manifest.json')
    matcher = ProtectedBenchmarkMatcher(protected)
    selected, excluded = [], []
    for group in groups.values():
        splits = {r['original_split'] for r in group}
        cross_eval = {'val', 'test'} <= splits
        species = {r['species'] for r in group}
        for r in group:
            reason = None
            match = matcher.match(raw_sha256=r['raw_sha256'], processed_sha256=r['processed_sha256'],
                                  fingerprints=r['fingerprints'], capture_group=r['capture_group'])
            if cross_eval:
                reason = 'related_group_spans_original_validation_and_test'
            elif len(species) > 1:
                reason = 'cross_species_near_group_requires_review'
            elif r['original_split'] == 'train' and len(splits) > 1:
                reason = 'related_to_original_evaluation'
            elif match:
                reason = 'existing_protected_regression:' + match['reason']
            if reason:
                excluded.append(dict(r, exclusion_reason=reason))
                continue
            r['split'] = 'species_holdout' if r['species'] == SPECIES_HOLDOUT else r['original_split']
            selected.append(r)
    save('research_manifest.json', selected)
    save('excluded_manifest.json', excluded)
    save('duplicate_group_links.json', links)
    save('freeze.json', frozen)
    counts = {s: dict(Counter(r['y'] for r in selected if r['split'] == s))
              for s in ['train', 'val', 'test', 'species_holdout']}
    groups_by_state = {s: {str(y): len({r['condition_group'] for r in selected if r['split'] == s and r['y'] == y})
                          for y in [0, 1]} for s in ['train', 'val', 'test', 'species_holdout']}
    ready = all(groups_by_state[s][str(y)] >= (5 if s == 'train' else 3)
                for s in ['train', 'val', 'test'] for y in [0, 1])
    save('readiness.json', {'research_training_ready': False, 'statistical_split_gate_passed': ready,
         'visual_identity_audit': 'pending', 'deployment_ready': False,
         'counts': counts, 'groups_by_state': groups_by_state, 'inventory_total': len(rows),
         'fruit_candidates': len(fruits), 'legacy_candidates': len(rows) - len(fruits),
         'human_verified': 0, 'independent_cross_source_count': 0,
         'label_scope': 'Fresh/rotten source-label agreement only; not severe decay, mold or contamination',
         'species_holdout_selected_before_training': SPECIES_HOLDOUT,
         'gate': 'At least 5 train and 3 validation/test known groups per class; source labels and local research only',
         'capture_identity_limit': 'Sequential groups are acquisition proxies, not verified physical fruit identities'})
    development = [r for r in selected if r['split'] == 'train']
    sheets(development, 'development')
    capture_audit = []
    for label in sorted({r['original_label'] for r in fruits}):
        for split in ['train', 'val', 'test']:
            capture_audit.extend([r for r in fruits if r['original_label'] == label and r['original_split'] == split][:2])
    sheets(capture_audit, 'capture-audit')
    save('capture_audit_gallery_index.json', [{'image_id': r['image_id'], 'original_split': r['original_split'],
         'sheet': f'capture-audit-{i // 32 + 1:02d}.jpg', 'cell_index': i % 32} for i, r in enumerate(capture_audit)])
    queue = []
    for r in rows:
        queue.append(dict(image_id=r['image_id'], image_path=r['file_path'], sha256=r['processed_sha256'],
                          original_split=r['original_split'], source_url=r['source_url'], license_id=r['license_id'],
                          original_label=r['original_label'], label_origin=r['label_origin'],
                          source_provided_label=r['source_provided_label'], machine_proposed_label='',
                          prior_agent_conditions=json.dumps(r.get('agent_conditions', {})),
                          human_reviewed_label='', expert_confirmed_label='', human_verified=False,
                          reviewer='', reviewed_at='', related_physical_fruit='', capture_environment='',
                          natural_dark_skin='', normal_spots='', ambiguous_ripeness='', occlusion='',
                          suspected_mold='', discoloration='', wet_appearance='', physical_damage='',
                          review_status='pending', evaluation_locked=r['original_split'] in {'val', 'test'} or
                          r.get('species') == SPECIES_HOLDOUT,
                          priority='P0' if r.get('species') in {'banana', 'jujube'} else 'P1'))
    with (OUT / 'human_review_queue.csv').open('w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=list(queue[0]))
        writer.writeheader(); writer.writerows(queue)
    save('storage_usage.json', budget())
    print(json.dumps(read(OUT / 'readiness.json'), indent=2), flush=True)


def binary_metrics(target, scores, threshold=.5):
    y = np.asarray(target, dtype=int)
    p = np.asarray(scores, dtype=float)
    assert len(y) == len(p) and np.isfinite(p).all() and set(y) <= {0, 1}
    pred = p >= threshold
    tp, fp = int(((y == 1) & pred).sum()), int(((y == 0) & pred).sum())
    tn, fn = int(((y == 0) & ~pred).sum()), int(((y == 1) & ~pred).sum())
    divide = lambda a, b: float(a / b) if b else None
    positive, negative = p[y == 1], p[y == 0]
    auc = float(((positive[:, None] > negative).sum() + .5 *
                 (positive[:, None] == negative).sum()) / (len(positive) * len(negative))) if len(positive) and len(negative) else None
    f1_positive = divide(2 * tp, 2 * tp + fp + fn)
    f1_negative = divide(2 * tn, 2 * tn + fp + fn)
    return {'n': len(y), 'positive_support': int(y.sum()), 'negative_support': int((y == 0).sum()),
            'threshold': threshold, 'accuracy': divide(tp + tn, len(y)), 'precision': divide(tp, tp + fp),
            'recall': divide(tp, tp + fn), 'macro_f1': (sum(v or 0 for v in [f1_positive, f1_negative]) / 2) if len(y) else None,
            'auroc': auc, 'false_positive_rate': divide(fp, fp + tn), 'false_negative_rate': divide(fn, fn + tp),
            'confusion_matrix_actual_rows_predicted_columns': [[tn, fp], [fn, tp]]}


def assess_output(score=None, *, available=False, supported=False, visibility=True):
    if not available or not supported or score is None or not np.isfinite(score) or not 0 <= score <= 1:
        return 'unavailable'
    if not visibility or .3 < score < .7:
        return 'uncertain'
    return 'visual_deterioration_suspected' if score >= .7 else 'no_supported_deterioration_indicator_detected'


def finalize_audit():
    if (OUT / 'final_readiness.json').exists():
        raise FileExistsError('Final audit already recorded')
    rows = read(OUT / 'inventory_audit.json')
    fruits = [r for r in rows if r['label_origin'] == 'source_provided']
    provisional = read(OUT / 'readiness.json')
    save('provisional_statistical_readiness.json', provisional)
    observations = {
        'review_role': 'agent_visual_audit_not_human_annotation',
        'inspected_development_sheets': [1, 4, 7, 10, 13],
        'inspected_capture_audit_sheets': [1, 2, 3], 'capture_audit_thumbnails': 90,
        'findings': [
            {'image_ids': ['frf-2608', 'frf-2632', 'frf-2636'],
             'observation': 'Distinct split blocks show a similarly torn orange on the same wrinkled white setup; suspected repeated physical fruit.'},
            {'image_ids': ['frf-1200', 'frf-1220', 'frf-1216'],
             'observation': 'Fresh pomegranate views share distinctive skin patterns and setup across original train, validation and test.'},
            {'image_ids': ['frf-3001', 'frf-3012'],
             'observation': 'Single strawberry views share backdrop/staining and fruit shape across original train/test.'},
            {'image_ids': ['frf-1436', 'frf-1437', 'frf-1438', 'frf-1439'],
             'observation': 'Fresh-labeled strawberry bunch has dark, mottled and obscured surfaces; label does not resolve visible deterioration severity.'}],
        'limitations': 'Identity links are agent suspicions; no physical-ID or expert annotations are fabricated. Outer dHash and blocks of four miss rotated views and overlapping bunches.'}
    save('visual_audit_observations.json', observations)
    family_groups = []
    for label in sorted({r['original_label'] for r in fruits}):
        group = [r for r in fruits if r['original_label'] == label]
        family_groups.append({'conservative_review_family': 'frf:setup_unresolved:' + label,
                              'image_ids': [r['image_id'] for r in group],
                              'original_splits': sorted({r['original_split'] for r in group}),
                              'physical_identity_verified': False,
                              'status': 'conservative_quarantine_bucket_not_confirmed_duplicate_identity'})
    save('capture_family_review_groups.json', family_groups)
    final = {**provisional, 'research_training_ready': False,
             'training_runs': 0, 'statistical_split_gate_passed': provisional['statistical_split_gate_passed'],
             'visual_identity_audit': 'completed_blocked', 'identity_independence_gate_passed': False,
             'blockers': ['Suspected same-fruit and capture-family overlap across existing evaluation partitions',
                          'No verified physical-fruit/capture IDs to resolve repeated views and bunches',
                          'Source fresh/rotten labels lack visible-sign and ambiguous-ripeness verification'],
             'final_train_count': 0, 'final_validation_count': 0, 'final_test_count': 0,
             'final_split_status': 'not_committed_due_to_readiness_failure',
             'provisional_counts_only': provisional['counts'],
             'independent_cross_source_count': 0,
             'conservative_family_buckets': len(family_groups)}
    save('final_readiness.json', final)
    save('readiness.json', final)
    save('research_manifest.json', [dict(r, training_eligible=False, split_status='provisional_blocked')
                                   for r in read(OUT / 'research_manifest.json')])
    for split in ['train', 'val', 'test', 'species_holdout']:
        save(f'{split}_manifest.json', {'status': 'blocked_not_training_eligible', 'images': [],
             'provisional_candidate_ids': [r['image_id'] for r in read(OUT / 'research_manifest.json') if r['split'] == split]})
    save('training_configuration.json', {'status': 'not_executed_readiness_failed', 'training_runs': 0,
         'architecture': 'MobileNetV3-Small', 'initialization': 'existing_cached_ImageNet1K_V1',
         'size': 224, 'batch': 16, 'max_epochs': 30, 'patience': 7, 'seed': 42,
         'device_required': 'RTX 4050 Laptop GPU', 'optimizer': 'AdamW', 'lr': .0003,
         'checkpoint_selection': 'development validation BCE only', 'threshold_selection': 'development validation macro F1 only',
         'augmentation': 'online horizontal flip only; no color changes before visual evidence review',
         'one_run_limit': 1, 'precondition': 'Resolve physical/capture grouping and pass final readiness; this phase stops before training'})
    save('model_limitations.json', {'candidate_available': False, 'activated': False,
         'supported_research_objective': 'source-label organic deterioration proxy only',
         'unavailable': {'suspected_mold': 'Rotten source label does not annotate mold',
                         'discoloration': 'Natural pigmentation and ripeness not separately annotated',
                         'physical_damage': 'Legacy damage recovery failed; no new independent damage labels',
                         'wet_appearance': 'Zero prior positive support and no new moisture appearance labels'},
         'not_inferred': ['food safety', 'mold absence', 'contamination absence', 'B3 absence', 'resale eligibility'],
         'independent_generalization_verified': False})
    save('safe_output_contract.json', {'experimental_only': True, 'activated': False,
         'current_output': 'unavailable', 'states': ['visual_deterioration_suspected',
          'no_supported_deterioration_indicator_detected', 'uncertain', 'unavailable'],
         'future_example_thresholds_not_calibrated': {'negative_max': .3, 'positive_min': .7},
         'requirements': ['validated model and supported target', 'adequate visibility',
                          'model version, photo hash, source and timestamp', 'always preserve seller declarations and review'],
         'manual_review_required': True, 'can_override_safety_or_admin_review': False})
    old = read(AI / 'datasets/conditions-phase73-v1/experimental.json')['images']
    save('legacy_condition_support.json', {label: {
        category: dict(Counter(r[label] for r in old if r['material_category'] == category))
        for category in ['organic', 'wood', 'plastic', 'textile']}
        for label in ['suspected_mold', 'discoloration', 'visible_decay', 'physical_damage', 'wet_appearance']})
    save('independent_evaluation.json', {'status': 'unavailable', 'n': 0, 'generalization_verified': False,
         'reason': 'AgML mirror and original Mendeley dataset are the same source, not independent datasets; legacy agent labels are incompatible references'})
    save('annotation_requirements.json', {
        'requirements': ['Assign real physical fruit, bunch, capture session and source IDs; group their entire image families',
          'Review fresh and rotten per species; preserve uncertain/occluded examples without forced binary labels',
          'Have two independent humans describe visible evidence and adjudicate disagreement; expert confirmation separate',
          'Add independently captured normal dark skin, harmless spots, overripe and obscured surfaces',
          'Reserve fresh source-separated UMKM waste captures before development; keep historical tests as regression',
          'Audit image rights and inherited attribution before any deployment-intended training'],
        'pilot_collection_targets_not_existing_counts': {'train': {'fresh': 100, 'deteriorated': 100},
          'validation': {'fresh': 30, 'deteriorated': 30}, 'independent_test': {'fresh': 50, 'deteriorated': 50}},
        'minimum_diversity_plan': 'Multiple verified physical lots and at least two development capture environments; fresh third-source test',
        'targets_are_not_accuracy_guarantees': True})
    save('completion_audit.json', {'frozen_files_checked': freeze_check(), 'training_runs': 0,
         'old_assets_changed': [], 'model_activated': False, 'application_changes': [], 'storage': budget()})
    print(json.dumps(final, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('stage', choices=['prepare', 'finalize'])
    args = parser.parse_args()
    prepare() if args.stage == 'prepare' else finalize_audit()
