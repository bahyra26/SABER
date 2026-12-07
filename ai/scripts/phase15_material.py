"""Audit five-category material data without modifying active models or applications."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps
from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json
from prepare_dataset import orientation_hashes
from audit_and_build_manifests import _lsh_near_pairs
from build_benchmark_protection import ProtectedBenchmarkMatcher

OUT = AI / 'experiments/phase15-material-robustness-v1'
P12 = AI / 'experiments/phase12-ood-v1'
P14 = AI / 'experiments/phase14-organic-deterioration-v1'
MATERIAL = AI / 'experiments/material-classifier-five-v2-finetune/train/weights/best.pt'
EXPORT = AI / 'models/material-classifier-five-v2/export'
CLASSES = ['organic', 'paper', 'plastic', 'textile', 'wood']


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save(name, value):
    write_json(OUT / name, value)


def budget():
    base = read(P12 / 'readiness.json')
    current, _ = directory_size_bytes(AI)
    charged = base['prior_acquisition_peak_bytes'] + max(0, current - base['baseline_ai_bytes'])
    if charged + 100_000_000 > 5_000_000_000:
        raise RuntimeError('Additional storage reserve exhausted')
    return {'cumulative_additional_charged_bytes': charged, 'cap_bytes': 5_000_000_000,
            'phase15_growth_bytes': current - read(OUT / 'initial_state.json')['ai_bytes']}


def freeze_check():
    frozen = read(OUT / 'freeze.json')
    changed = [p for p, h in frozen.items() if not (AI / p).is_file() or sha256_file(AI / p) != h]
    if changed:
        raise RuntimeError(f'Frozen assets changed: {changed}')
    return len(frozen)


def sheets(rows, prefix):
    index = []
    for start in range(0, len(rows), 30):
        canvas = Image.new('RGB', (1500, 1320), 'white'); pen = ImageDraw.Draw(canvas)
        name = f'{prefix}-{start // 30 + 1:02d}.jpg'
        for n, row in enumerate(rows[start:start + 30]):
            with Image.open(AI / row['file_path']) as src:
                image = ImageOps.exif_transpose(src).convert('RGB'); image.thumbnail((295, 170))
            x, y = n % 5 * 300, n // 5 * 220
            canvas.paste(image, (x, y)); pen.text((x + 2, y + 173), row['image_id'], fill='black')
            pen.text((x + 2, y + 188), row.get('provisional_label', row.get('group', 'unknown')), fill='black')
            pen.text((x + 2, y + 203), 'PENDING REVIEW / ' + row.get('split', ''), fill='black')
            index.append({'image_id': row['image_id'], 'sheet': name, 'cell_index': n, 'file_path': row['file_path']})
        canvas.save(OUT / name, quality=85)
    return index


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    initial, _ = directory_size_bytes(AI); OUT.mkdir(parents=True)
    save('initial_state.json', {'ai_bytes': initial, 'training_runs': 0, 'model_replaced': False})
    frozen = dict(read(P14 / 'freeze.json'))
    for folder in [P14, AI / 'experiments/material-classifier-five-v2-finetune',
                   AI / 'models/material-classifier-five-v2']:
        for path in folder.rglob('*'):
            if path.is_file():
                frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    for name in ['FIVE_CLASS_CLASSIFIER.md', 'MATERIAL_DATA_EXPANSION_V2.md', 'PHASE14_MATERIAL_CONDITION_REPORT.md']:
        frozen['docs/' + name] = sha256_file(AI / 'docs' / name)
    for name in ['materials.ts', 'ai/material-classifier.ts', 'ai/material-preprocessing.ts', 'ai/classification-policy.ts']:
        rel = '../src/lib/' + name; frozen[rel] = sha256_file(AI / rel)
    inventory = list(csv.DictReader((AI / 'datasets/manifests/image_inventory.csv').open(encoding='utf-8')))
    rows = [dict(r) for r in inventory if r['objective'] == 'material_classification']
    old = read(AI / 'datasets/materials-five-expanded-v2/manifest.json')
    byhash = {r['sha256']: r for r in old.values() if r.get('status') == 'kept'}
    meta = {}
    for folder in ['sortex_textile_remnants', 'fwnet_workshop_candidates']:
        path = AI / f'datasets/processed/material_classification/{folder}/records.json'
        meta.update({r['image_id']: r for r in read(path)})
        frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    protected = read(P14 / 'protected_evaluation_manifest.json')
    matcher = ProtectedBenchmarkMatcher(protected)
    protected_hashes = {r['sha256'] for r in protected['records']}
    for r in rows:
        path = (AI / r['file_path']).resolve()
        assert path.is_relative_to(AI / 'datasets') and sha256_file(path) == r['processed_sha256']
        frozen[r['file_path']] = r['processed_sha256']
        with Image.open(path) as src:
            src.load(); r['fingerprints'] = [f'{v:032x}' for v in orientation_hashes(src)]
            r['decoded_size'] = list(src.size); r['exif_orientation'] = src.getexif().get(274, 1)
        m = byhash.get(r['processed_sha256'], meta.get(r['image_id'], {}))
        r.update(source_dataset=m.get('source_dataset', r['dataset_id']),
                 capture_group=m.get('capture_group', ''), parent_image_id=m.get('parent_image_id', ''),
                 parent_image_sha256=m.get('parent_image_sha256', ''),
                 prior_duplicate_group=m.get('duplicate_group', ''), prior_split_group=m.get('split_group', ''),
                 source_archive_member=m.get('source_archive_member', ''),
                 domain_type=m.get('domain_type', 'post_consumer_textile_proxy' if r['dataset_id'] == 'sortex_textile_remnants' else 'unknown'),
                 domain_evidence='inherited_metadata_not_new_human_verification',
                 human_verified=False, physical_identity_verified=False, production_batch_verified=False,
                 capture_independence_verified=False, independent_evaluation_eligible=False,
                 training_eligible=False, deployment_training_eligible=False,
                 inherited_image_rights_candidate=r['deployment_training_eligible'] == 'true')
        r['protected_exact'] = r['processed_sha256'] in protected_hashes
        r['protected_match'] = matcher.match(raw_sha256=r['raw_sha256'], processed_sha256=r['processed_sha256'],
                                             fingerprints=r['fingerprints'], capture_group=r['capture_group'])
    pairs, _ = _lsh_near_pairs(rows)
    links = [{'a': rows[i]['image_id'], 'b': rows[j]['image_id'], 'distance': distance,
              'cross_split': rows[i]['split'] != rows[j]['split'],
              'same_class': rows[i]['provisional_label'] == rows[j]['provisional_label']}
             for i, j, distance in pairs]
    group_links = []
    for key in ['processed_sha256', 'raw_sha256', 'capture_group', 'parent_image_id',
                'parent_image_sha256', 'prior_duplicate_group', 'prior_split_group', 'near_dup_group', 'split_group']:
        groups = defaultdict(list)
        for r in rows:
            if r.get(key):
                groups[r[key]].append(r)
        for value, members in groups.items():
            if len(members) > 1:
                group_links.append({'key': key, 'value': value, 'image_ids': [r['image_id'] for r in members],
                                    'splits': sorted({r['split'] for r in members})})
    failures = [r for r in read(P12 / 'candidate_failures.json')
                if r['split'] == 'test' and r['group'] == 'plastic' and r['actual_ood'] == 0]
    assert len(failures) == 6
    save('six_plastic_regressions.json', failures)
    save('inventory_audit.json', rows)
    save('near_duplicate_links.json', links)
    save('known_group_links.json', group_links)
    save('research_manifest.json', rows)
    save('deployment_eligible_manifest.json', [])
    save('rights_candidates_manifest.json', [r for r in rows if r['inherited_image_rights_candidate']])
    readiness = {'training_ready': False, 'deployment_ready': False, 'training_runs': 0,
         'independent_evaluation_n': 0, 'inventory_n': len(rows),
         'by_dataset': dict(Counter(r['dataset_id'] for r in rows)),
         'legacy_by_class': dict(Counter(r['provisional_label'] for r in rows if r['dataset_id'] == 'materials_five_expanded_v2')),
         'inherited_domains': dict(Counter(r['domain_type'] for r in rows)),
         'near_pairs': len(links), 'cross_split_near_pairs': sum(r['cross_split'] for r in links),
         'known_cross_split_groups': sum(len(r['splits']) > 1 for r in group_links),
         'blockers': ['No suitable independently human-reviewed, source/capture-separated production-waste evaluation',
                      'New SorTex remnants are post-consumer proxies, not verified production offcuts',
                      'FWNet candidates are unreviewed with unresolved image-level rights and object identity',
                      'Legacy source rights are mixed; active weights inherit that unresolved training lineage'],
         'meaningful_diversity': 'New sources exist, but no new independent production-waste validation supports retraining',
         'pretrained_license': 'Inherited audit: YOLO26n-cls / Ultralytics AGPL-3.0 or appropriate alternative; not a proprietary deployment clearance'}
    save('readiness.json', readiness)
    save('training_configuration.json', {'executed': False, 'training_runs': 0, 'max_runs': 1,
         'architecture_if_ready': 'YOLO26n-cls', 'size': 224, 'batch': 16, 'max_epochs': 30, 'patience': 7,
         'seed': 42, 'amp': True, 'augmentation': 'online only', 'reason_not_run': readiness['blockers'],
         'deployment_initialization_allowed': False, 'active_checkpoint_overwritten': False})
    byid = {r['image_id']: r for r in rows}
    review = {r['processed_sha256']: dict(r, priority='P0', review_reason='new_material_candidate')
              for r in rows if r['dataset_id'] != 'materials_five_expanded_v2'}
    for r in rows:
        if r['domain_type'] == 'production_waste' or r['ambiguous_flag'] == 'true':
            review.setdefault(r['processed_sha256'], dict(r, priority='P1', review_reason='workshop_or_ambiguous_metadata'))
    for label in ['paper', 'textile', 'plastic']:
        for r in [r for r in rows if r['split'] == 'train' and r['provisional_label'] == label][:12]:
            review.setdefault(r['processed_sha256'], dict(r, priority='P1', review_reason='difficult_material_development_candidate'))
    for f in failures:
        r = byid[f['image_id']]
        review[r['processed_sha256']] = dict(r, priority='P0', review_reason='six_protected_plastic_ood_rejections')
    predictions = list(csv.DictReader((AI / 'experiments/material-classifier-five-v2-finetune/evaluation/test/predictions.csv').open(encoding='utf-8')))
    for f in predictions:
        if f['correct'] == 'False':
            r = next(r for r in rows if r['processed_sha256'] == Path(f['image']).stem)
            review[r['processed_sha256']] = dict(r, priority='P0', review_reason='protected_material_test_failure')
    review_rows = sorted(review.values(), key=lambda r: (r['priority'], r['dataset_id'], r['image_id']))
    save('review_candidates.json', review_rows)
    index = sheets(review_rows, 'review')
    save('review_gallery_index.json', index)
    positions = {r['image_id']: r for r in index}
    queue = []
    for r in review_rows:
        queue.append({'image_id': r['image_id'], 'image_path': r['file_path'], 'sha256': r['processed_sha256'],
             'source_url': r['source_url'], 'source_dataset': r['source_dataset'], 'license_id': r['license_id'],
             'original_label': r['original_label'], 'provisional_category': r['provisional_label'],
             'original_split': r['split'], 'priority': r['priority'], 'review_reason': r['review_reason'],
             'contact_sheet': positions[r['image_id']]['sheet'], 'cell_index': positions[r['image_id']]['cell_index'],
             'evaluation_locked': bool(r['protected_match']), 'confirmed_category': '', 'label_decision': '',
             'production_waste_status': '', 'reviewer_confidence': '', 'physical_object_id': '',
             'production_batch_id': '', 'capture_session_id': '', 'source_environment': '',
             'human_verified': False, 'reviewer_id': '', 'reviewed_at': '', 'notes': '', 'review_status': 'pending'})
    with (OUT / 'human_review_queue.csv').open('w', newline='', encoding='utf-8') as file:
        writer = csv.DictWriter(file, fieldnames=list(queue[0])); writer.writeheader(); writer.writerows(queue)
    save('annotation_schema.json', {'confirmed_category': CLASSES + ['unknown', 'mixed_material'],
         'label_decision': ['confirmed_source_label', 'incorrect_source_label', 'uncertain', 'not_observable'],
         'production_waste_status': ['production_waste', 'post_consumer_waste', 'finished_product', 'generic_material', 'mixed_material', 'unknown'],
         'reviewer_confidence': ['high', 'medium', 'low'], 'human_verified_default': False,
         'rules': ['Retain original labels and provenance', 'Record real object/batch/session IDs or unknown',
                   'Use distinct independent reviewers and resolve disagreements without overwriting old benchmarks',
                   'Never tune models or thresholds using protected failures']})
    gallery = ['# Phase 15 local material review gallery', '',
         'All rows are pending. Open each numbered sheet, match the cell index in human_review_queue.csv, then inspect the original photo.', '',
         'Fill confirmed_category, label_decision, production_waste_status, reviewer_confidence and notes. Allowed choices are in annotation_schema.json.', '',
         'Use separate reviewer CSVs. Keep physical object, production batch and capture session fields unknown unless supported. Do not use locked records for model selection.', '']
    for name in sorted({r['sheet'] for r in index}):
        gallery.append(f'- [{name}]({name})')
    gallery.extend(['', '| Image ID | Original photo | Sheet / cell |', '|---|---|---|'])
    for r in review_rows:
        pos = positions[r['image_id']]
        gallery.append(f"| {r['image_id']} | [Open original](../../{r['file_path']}) | {pos['sheet']} / {pos['cell_index']} |")
    (OUT / 'review_gallery.md').write_text('\n'.join(gallery) + '\n', encoding='utf-8')
    dev = []
    for label in CLASSES:
        dev.extend([r for r in rows if r['dataset_id'] == 'materials_five_expanded_v2' and r['split'] == 'train'
                    and r['provisional_label'] == label and not r['protected_match']][:5])
    save('development_diagnostic_manifest.json', dev)
    sheets(dev, 'development')
    save('freeze.json', frozen)
    save('preparation_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget()})
    print(json.dumps(readiness, indent=2), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('stage', choices=['prepare'])
    parser.parse_args(); prepare()
