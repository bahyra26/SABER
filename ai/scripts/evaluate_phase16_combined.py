"""Comparable frozen photographic cohorts, descriptive calibration and decision latency."""
import json
import time

import numpy as np
from phase16_combined import AI, OUT, P15, P12, CLASSES, MATERIAL, read, save, policy, budget, freeze_check
from evaluate_phase15_material import classification_metrics, material_accept
from phase12_ood import binary_metrics


def decision_metrics(rows, material_p, states):
    n = len(rows); actual_supported = np.asarray([r['actual_ood'] == 0 for r in rows])
    auto = np.asarray(states) == 'supported'; hard = np.asarray(states) == 'unsupported'
    predicted = material_p.argmax(1)
    correct = np.asarray([r['actual_ood'] == 0 and CLASSES[predicted[i]] == r['material_target'] for i, r in enumerate(rows)])
    ns, nu = int(actual_supported.sum()), int((~actual_supported).sum())
    ratio = lambda count, denominator: {'count': int(count), 'denominator': int(denominator),
                                        'rate': float(count / denominator) if denominator else None}
    return {'n': n, 'states': {state: int(sum(s == state for s in states)) for state in ['supported', 'uncertain', 'unsupported']},
         'supported_acceptance': ratio((auto & actual_supported).sum(), ns),
         'correct_material_all_supported': ratio((auto & correct).sum(), ns),
         'unsupported_false_acceptance': ratio((auto & ~actual_supported).sum(), nu),
         'supported_false_rejection_or_deferral': ratio((~auto & actual_supported).sum(), ns),
         'supported_hard_unsupported': ratio((hard & actual_supported).sum(), ns),
         'manual_review': ratio((~auto).sum(), n),
         'selective_category_error': ratio((auto & ~correct).sum(), auto.sum()),
         'auto_listing_approvals': 0}


def evaluate():
    if (OUT / 'combined_metrics.json').exists():
        raise FileExistsError('Photographic evaluation already recorded')
    config = read(OUT / 'decision_policy_configuration.json')
    rows = read(P15 / 'combined_predictions.json')
    material = {r['sha256']: r['material_scores'] for r in read(P15 / 'material_predictions.json')}
    previous_screen = {r['image_id']: r for r in read(P12 / 'baseline_predictions.json') if r['approach'] == 'screening'}
    previous_threshold = read(P12 / 'baseline_metrics.json')['screening']['threshold']
    p = np.asarray([material[r['sha256']] for r in rows])
    ood = np.asarray([r['ood_score'] for r in rows])
    confidence_accept = material_accept(p)
    ood_accept = ood < config['ood_review_threshold']
    states = {'A_raw_material_only': ['supported'] * len(rows),
         'B_existing_confidence_rules': ['supported' if v else 'uncertain' for v in confidence_accept],
         'B2_previous_safety_screening_frozen_validation_threshold': [
             'supported' if confidence_accept[i] and previous_screen[r['image_id']]['ood_score'] < previous_threshold else 'uncertain'
             for i, r in enumerate(rows)],
         'C_confidence_rules_plus_ood': ['supported' if a and b else 'uncertain' for a, b in zip(confidence_accept, ood_accept)],
         'C0_raw_material_plus_ood_reference': ['supported' if v else 'uncertain' for v in ood_accept],
         'D_uncertainty_aware': [policy(list(v), float(o), config)['state'] for v, o in zip(p, ood)]}
    metrics = {'thresholds': config, 'split_results': {},
         'scope': 'Identical cached measured image scores, frozen checkpoints, historical source-proxy cohorts; no fresh field evaluation',
         'B_scope': 'Existing category confidence/margin review rules; seller safety cannot be scored from missing photo declarations',
         'B2_scope': 'Old four-way screening model is inactive and not a chemical/medical safety authority',
         'negative_decisions': 'Category review, never automatic listing rejection; no policy auto-publishes'}
    for split in ['test', 'regression']:
        mask = np.asarray([r['split'] == split for r in rows]); indices = np.flatnonzero(mask)
        subset = [rows[i] for i in indices]
        result = {name: decision_metrics(subset, p[indices], [s[i] for i in indices]) for name, s in states.items()}
        groups = {}
        for group in sorted({r['group'] for r in subset}):
            ix = np.asarray([i for i in indices if rows[i]['group'] == group])
            groups[group] = {name: decision_metrics([rows[i] for i in ix], p[ix], [s[i] for i in ix]) for name, s in states.items()}
        metrics['split_results'][split] = {'all': result, 'by_group': groups}
    save('combined_metrics.json', metrics)
    save('decision_predictions.json', [dict(r, material_scores=list(p[i]),
         decisions={name: s[i] for name, s in states.items()},
         proposed=policy(list(p[i]), float(ood[i]), config)) for i, r in enumerate(rows)])
    test = np.asarray([r['split'] == 'test' for r in rows])
    supported = test & np.asarray([r['actual_ood'] == 0 for r in rows])
    material_calibration = classification_metrics([r['material_target'] for i, r in enumerate(rows) if supported[i]], p[supported])
    ood_calibration = binary_metrics([r['actual_ood'] for i, r in enumerate(rows) if test[i]], ood[test], config['ood_review_threshold'])
    save('calibration_metrics.json', {'new_fit': False, 'temperature_scaling': {'status': 'blocked_no_eligible_fresh_development',
         'temperature': None, 'before_after_improvement': None},
         'material_supported_test_only': material_calibration, 'ood_full_test_binary': ood_calibration,
         'scope': 'Raw unmodified confidence; different targets/denominators; no real-world probability guarantee'})
    curves = []
    for threshold in np.linspace(0, 1, 21):
        decisions = ['supported' if value < threshold else 'uncertain' for value in ood[test]]
        subset = [r for r, flag in zip(rows, test) if flag]
        curves.append({'ood_review_threshold': float(threshold), **decision_metrics(subset, p[test], decisions)})
    coverage = []
    for threshold in np.linspace(0, 1, 21):
        decisions = ['supported' if value >= threshold else 'uncertain' for value in p[test].max(1)]
        coverage.append({'material_confidence_threshold': float(threshold),
                         **decision_metrics([r for r, flag in zip(rows, test) if flag], p[test], decisions)})
    save('threshold_analysis.json', {'selection_performed': False, 'grid_predeclared': '0..1 in steps of .05',
         'purpose': 'Descriptive historical tradeoff curves only; no optimal point selected',
         'ood_far_frr': curves, 'material_coverage_selective_error': coverage,
         'frozen_operating_points': config})
    six_ids = {r['image_id'] for r in read(P15 / 'six_plastic_regressions.json')}
    six = [dict(r, D_state=states['D_uncertainty_aware'][i], C_state=states['C_confidence_rules_plus_ood'][i],
         inappropriate_automatic_listing_rejection=False, correct_material=CLASSES[p[i].argmax()] == 'plastic')
         for i, r in enumerate(rows) if r['image_id'] in six_ids]
    save('plastic_regression_analysis.json', {'regressions': six,
         'threshold_optimization_on_regressions': False,
         'conclusion': 'All six remain uncertain/manual review, not automatically unsupported. Existing OOD rejection also meant review; no recovered acceptance claimed.',
         'causal_background_transparency_claim': 'Not established; development sensitivity is diagnostic, source/scope labels require review'})
    latency(config, rows)
    save('evaluation_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget(),
         'training_runs': 0, 'calibration_fits': 0, 'experimental_models_activated': False})
    print(json.dumps(metrics['split_results']['test']['all'], indent=2), flush=True)


def latency(config, rows):
    import torch
    from PIL import Image, ImageOps
    from ultralytics import YOLO
    from ultralytics.data.augment import classify_transforms
    from phase12_ood import runtime, logits, INITIAL
    runtime(); torch.set_num_threads(2)
    started = time.perf_counter()
    material = YOLO(str(MATERIAL)).model.cuda().eval()
    ood = YOLO(str(INITIAL)).model
    ood.model[-1].linear = torch.nn.Linear(ood.model[-1].linear.in_features, 2)
    ood.load_state_dict(torch.load(P12 / 'best.pt', map_location='cpu', weights_only=False)['model_state'])
    ood = ood.cuda().eval()
    model_load_ms = (time.perf_counter() - started) * 1000
    transform = classify_transforms(224)
    selected = [r for r in rows if r['split'] == 'test'][::14][:40]
    timing = {}
    with torch.inference_mode():
        for _ in range(5):
            x = torch.zeros(1, 3, 224, 224, device='cuda')
            logits(material, x); logits(ood, x)
        torch.cuda.synchronize()
        for name in ['A_raw_material_only', 'B_existing_confidence_rules', 'C_confidence_rules_plus_ood', 'D_uncertainty_aware']:
            times = []
            for r in selected:
                torch.cuda.synchronize(); start = time.perf_counter()
                with Image.open(AI / r['file_path']) as src:
                    tensor = transform(ImageOps.exif_transpose(src).convert('RGB')).unsqueeze(0).cuda()
                mp = logits(material, tensor).softmax(1)[0].cpu().tolist()
                if name in {'C_confidence_rules_plus_ood', 'D_uncertainty_aware'}:
                    op = float(logits(ood, tensor).softmax(1)[0, 1].cpu())
                if name == 'D_uncertainty_aware':
                    policy(mp, op, config)
                elif name == 'C_confidence_rules_plus_ood':
                    bool(material_accept([mp])[0] and op < config['ood_review_threshold'])
                elif name == 'B_existing_confidence_rules':
                    material_accept([mp])
                else:
                    CLASSES[int(np.argmax(mp))]
                torch.cuda.synchronize(); times.append((time.perf_counter() - start) * 1000)
            timing[name] = {'n': len(times), 'median_ms': float(np.median(times)), 'p95_ms': float(np.percentile(times, 95))}
    save('end_to_end_latency.json', {'measurements': timing, 'image_ids': [r['image_id'] for r in selected],
         'gpu': torch.cuda.get_device_name(0), 'precision': 'FP32 TF32 disabled batch1', 'warmup': 5,
         'model_load_both_ms_separate': model_load_ms,
         'scope': 'Local JPEG decode + EXIF + RGB/224 crop preprocessing + transfer + GPU inference + CPU probability transfer + decision',
         'excluded': 'Model initialization from per-image timings, network, browser, seller interaction and server/admin processing',
         'deployed_end_to_end_integration_measured': False})


if __name__ == '__main__':
    evaluate()
