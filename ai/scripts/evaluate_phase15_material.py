"""Frozen material and OOD evaluation with development-only perturbations."""
import json
import time
from collections import Counter

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageEnhance, ImageOps
from ultralytics import YOLO
from ultralytics.data.augment import classify_transforms
from phase12_ood import runtime, infer, INITIAL, logits
from phase15_material import AI, OUT, P12, MATERIAL, EXPORT, CLASSES, read, save, budget, freeze_check
from storage_budget import sha256_file


def classification_metrics(target, probabilities):
    p = np.asarray(probabilities, dtype=float)
    y = np.asarray([CLASSES.index(v) for v in target], dtype=int)
    if p.shape != (len(y), len(CLASSES)) or not len(y) or not np.isfinite(p).all() or not np.allclose(p.sum(1), 1, atol=1e-5):
        raise ValueError('Expected aligned finite five-category probabilities')
    predicted = p.argmax(1); confidence = p.max(1); correct = predicted == y
    matrix = np.zeros((5, 5), dtype=int)
    for actual, guess in zip(y, predicted):
        matrix[actual, guess] += 1
    per_class = {}; f1s = []
    for i, label in enumerate(CLASSES):
        support, guesses, tp = int(matrix[i].sum()), int(matrix[:, i].sum()), int(matrix[i, i])
        f1 = 2 * tp / (support + guesses) if support + guesses else None
        per_class[label] = {'support': support, 'precision': tp / guesses if guesses else None,
                            'recall': tp / support if support else None, 'f1': f1}
        if support:
            f1s.append(f1 or 0)
    bins = []
    for b in range(10):
        mask = np.minimum((confidence * 10).astype(int), 9) == b
        if mask.any():
            bins.append({'low': b / 10, 'n': int(mask.sum()), 'accuracy': float(correct[mask].mean()),
                         'confidence': float(confidence[mask].mean())})
    return {'n': len(y), 'correct': int(correct.sum()), 'accuracy': float(correct.mean()),
            'macro_f1': float(np.mean(f1s)), 'macro_scope': 'classes with reference support',
            'per_class': per_class, 'class_order': CLASSES, 'confusion_actual_rows_predicted_columns': matrix.tolist(),
            'calibration': {'ece10': sum(abs(r['accuracy'] - r['confidence']) * r['n'] / len(y) for r in bins),
                'nll': float(-np.log(np.clip(p[np.arange(len(y)), y], 1e-12, 1)).mean()),
                'multiclass_brier_sum': float(((p - np.eye(5)[y]) ** 2).sum(1).mean()), 'bins': bins}}


def material_accept(probabilities):
    ranked = np.sort(np.asarray(probabilities), axis=1)
    return (ranked[:, -1] >= .7) & ((ranked[:, -1] - ranked[:, -2]) >= .2)


def pipeline_metrics(rows, material_p, ood_scores, threshold):
    supported = np.asarray([r['y'] == 0 for r in rows])
    unsupported = ~supported
    guess = material_p.argmax(1)
    correct = np.asarray([r['y'] == 0 and CLASSES[guess[i]] == r['material_target'] for i, r in enumerate(rows)])
    accept_ood = np.asarray(ood_scores) < threshold
    accept_material = material_accept(material_p)
    results = {}
    for name, accepted in [('classifier_raw_top1', np.ones(len(rows), dtype=bool)),
                           ('classifier_current_confidence_policy', accept_material),
                           ('classifier_plus_ood', accept_ood),
                           ('classifier_policy_plus_ood', accept_material & accept_ood)]:
        supported_n, unsupported_n = int(supported.sum()), int(unsupported.sum())
        accepted_supported = int((accepted & supported).sum())
        correct_supported = int((accepted & correct).sum())
        results[name] = {'n': len(rows), 'supported_n': supported_n, 'unsupported_n': unsupported_n,
            'supported_accepted': accepted_supported,
            'supported_material_acceptance': accepted_supported / supported_n if supported_n else None,
            'valid_material_false_rejection': int((~accepted & supported).sum()) / supported_n if supported_n else None,
            'unsupported_false_accepts': int((accepted & unsupported).sum()),
            'unsupported_false_acceptance': int((accepted & unsupported).sum()) / unsupported_n if unsupported_n else None,
            'final_correct_material_count': correct_supported,
            'final_correct_material_rate_all_supported': correct_supported / supported_n if supported_n else None,
            'correct_among_accepted_supported': correct_supported / accepted_supported if accepted_supported else None}
    return results


def evaluate():
    if (OUT / 'baseline_metrics.json').exists():
        raise FileExistsError('Phase 15 evaluation already exists')
    runtime(); torch.set_num_threads(2)
    inventory = read(OUT / 'inventory_audit.json')
    byhash = {r['processed_sha256']: r for r in inventory}
    internal = [r for r in inventory if r['dataset_id'] == 'materials_five_expanded_v2' and r['split'] == 'test']
    challenge = [r for r in inventory if r['dataset_id'] != 'materials_five_expanded_v2']
    ood_rows = [dict(r, material_target=byhash[r['processed_sha256']]['provisional_label'] if r['y'] == 0 else None)
                for r in read(P12 / 'research_manifest.json') if r['split'] in {'test', 'regression'}]
    dev = read(OUT / 'development_diagnostic_manifest.json')
    unique = {}
    for r in internal + challenge + ood_rows + dev:
        unique[r['processed_sha256']] = dict(r, y=r.get('y', 0))
    ordered = list(unique.values())
    wrapper = YOLO(str(MATERIAL))
    assert [wrapper.names[i] for i in range(5)] == CLASSES
    metadata = read(EXPORT / 'model_metadata.json')
    assert sha256_file(MATERIAL) == metadata['checkpoint']['sha256']
    assert sha256_file(EXPORT / 'best.onnx') == metadata['file']['sha256']
    assert sha256_file(AI / 'models/material-classifier-five-v2/browser-assets/best.onnx') == metadata['file']['sha256']
    assert metadata['class_indices'] == {str(i): c for i, c in enumerate(CLASSES)}
    assert read(EXPORT / 'labels.json') == CLASSES
    assert read(AI / 'models/material-classifier-five-v2/browser-assets/labels.json') == CLASSES
    save('model_audit.json', {'active_development_version': metadata['version'], 'model_class_order': CLASSES,
         'ui_category_display_order_is_separate': ['textile', 'wood', 'plastic', 'paper', 'organic'],
         'checkpoint_sha256_verified': metadata['checkpoint']['sha256'], 'onnx_sha256_verified': metadata['file']['sha256'],
         'browser_onnx_matches_export': True, 'output': metadata['output'], 'preprocessing': metadata['preprocessing'],
         'production_enabled': False, 'browser_rerun_this_phase': False,
         'inherited_onnx_parity_reference': 'models/material-classifier-five-v2/export/validation_report.json'})
    model = wrapper.model.cuda().eval()
    probabilities, timing = infer(model, ordered)
    scores_by_hash = {r['processed_sha256']: p for r, p in zip(ordered, probabilities)}

    def matrix(rows):
        return np.asarray([scores_by_hash[r['processed_sha256']] for r in rows])

    def score(rows):
        return classification_metrics([r['provisional_label'] for r in rows], matrix(rows))

    metrics = {'internal_archive_regression': score(internal),
               'candidate_challenge_provisional_labels_not_independent': score(challenge),
               'by_source_internal': {source: score([r for r in internal if r['source_dataset'] == source])
                   for source in sorted({r['source_dataset'] for r in internal})},
               'by_inherited_domain_internal': {domain: score([r for r in internal if r['domain_type'] == domain])
                   for domain in sorted({r['domain_type'] for r in internal})},
               'by_candidate_dataset': {source: score([r for r in challenge if r['dataset_id'] == source])
                   for source in sorted({r['dataset_id'] for r in challenge})},
               'independent_evaluation': {'n': 0, 'accuracy': None, 'reason': 'Object/batch/capture and label review incomplete'},
               'material_checkpoint_bytes': MATERIAL.stat().st_size, 'onnx_bytes': (EXPORT / 'best.onnx').stat().st_size,
               'material_inference': timing, 'new_training_runs': 0}
    save('baseline_metrics.json', metrics)
    material_predictions = [dict(image_id=r['image_id'], sha256=r['processed_sha256'], file_path=r['file_path'],
        material_scores=scores_by_hash[r['processed_sha256']].tolist(),
        predicted=CLASSES[int(scores_by_hash[r['processed_sha256']].argmax())],
        source_label=r.get('provisional_label'), split=r['split'], dataset=r.get('dataset_id')) for r in ordered]
    save('material_predictions.json', material_predictions)
    ood = YOLO(str(INITIAL)).model
    ood.model[-1].linear = torch.nn.Linear(ood.model[-1].linear.in_features, 2)
    checkpoint = torch.load(P12 / 'best.pt', map_location='cpu', weights_only=False)
    ood.load_state_dict(checkpoint['model_state']); ood = ood.cuda().eval()
    ood_p, ood_timing = infer(ood, ood_rows)
    ood_score = ood_p[:, 1]
    threshold = read(P12 / 'candidate_metrics.json')['candidate']['threshold']
    archived = {r['image_id']: r for r in read(P12 / 'candidate_predictions.json') if r['split'] in {'test', 'regression'}}
    delta = max(abs(float(ood_score[i]) - archived[r['image_id']]['ood_score']) for i, r in enumerate(ood_rows))
    decisions_changed = sum(bool(ood_score[i] >= threshold) != archived[r['image_id']]['rejected'] for i, r in enumerate(ood_rows))
    save('ood_frozen_reproduction.json', {'n': len(ood_rows), 'threshold_unchanged': threshold,
         'max_score_error_vs_phase12': delta, 'decisions_changed': decisions_changed, 'precision': 'FP32 TF32 off'})
    if decisions_changed:
        raise RuntimeError('OOD frozen decisions changed; investigate before combined reporting')
    combined = {'threshold_frozen_phase12_validation': threshold, 'splits': {},
         'scope': 'Historical test and protected regressions, never independent field evaluation',
         'material_policy': 'confidence >=0.7 and top-two margin >=0.2; no tuning',
         'hazard_assessment': 'Independent and unavailable; OOD acceptance never clears hazards'}
    for split in ['test', 'regression']:
        indices = [i for i, r in enumerate(ood_rows) if r['split'] == split]
        rows = [ood_rows[i] for i in indices]
        combined['splits'][split] = {'all': pipeline_metrics(rows, matrix(rows), ood_score[indices], threshold),
             'by_group': {group: pipeline_metrics([r for r in rows if r['group'] == group],
                  matrix([r for r in rows if r['group'] == group]),
                  np.asarray([ood_score[i] for i in indices if ood_rows[i]['group'] == group]), threshold)
                  for group in sorted({r['group'] for r in rows})}}
    combined_predictions = [dict(image_id=r['image_id'], sha256=r['processed_sha256'], file_path=r['file_path'],
         split=r['split'], group=r['group'], actual_ood=r['y'], material_target=r['material_target'],
         material_prediction=CLASSES[int(matrix([r])[0].argmax())],
         material_confidence=float(matrix([r])[0].max()), ood_score=float(ood_score[i]),
         rejected=bool(ood_score[i] >= threshold), threshold=threshold) for i, r in enumerate(ood_rows)]
    save('combined_predictions.json', combined_predictions)
    transform = classify_transforms(224)
    six_ids = {r['image_id'] for r in read(OUT / 'six_plastic_regressions.json')}
    six = [r for r in ood_rows if r['image_id'] in six_ids]
    import onnxruntime as ort
    options = ort.SessionOptions(); options.intra_op_num_threads = 1; options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(EXPORT / 'best.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
    parity = []; crop_audit = []
    for r in six + dev[:5]:
        with Image.open(AI / r['file_path']) as src:
            image = ImageOps.exif_transpose(src).convert('RGB'); tensor = transform(image)
            short = min(image.size); dimensions = [int(v * 224 / short) for v in image.size]
            crop_audit.append({'image_id': r['image_id'], 'source_size': list(image.size), 'resized_size': dimensions,
                 'center_crop_content_fraction': 224 * 224 / (dimensions[0] * dimensions[1]),
                 'exif_orientation': src.getexif().get(274, 1)})
        onnx_p = session.run(None, {session.get_inputs()[0].name: tensor.unsqueeze(0).numpy()})[0][0]
        p = scores_by_hash[r['processed_sha256']]
        parity.append({'image_id': r['image_id'], 'max_absolute_probability_error': float(np.abs(onnx_p - p).max()),
             'top1_agrees': bool(onnx_p.argmax() == p.argmax()), 'onnx_prediction': CLASSES[int(onnx_p.argmax())]})
    save('preprocessing_parity.json', {'n': len(parity), 'results': parity, 'crop_audit': crop_audit,
         'shared_preprocessing': 'EXIF RGB, bilinear short-edge224, half-even center crop, float32 /255 NCHW; no normalization',
         'browser_audit': 'Read source and inherited browser parity; no new browser execution or application changes',
         'no_explanatory_mapping_or_double_softmax_error_found': True})
    failure_results = [dict(r, attribution='OOD score exceeds fixed threshold; material prediction evaluated separately',
                          parity=next(p for p in parity if p['image_id'] == r['image_id']),
                          default_half_also_rejects=r['ood_score'] >= .5,
                          margin_above_frozen_threshold=r['ood_score'] - threshold,
                          ambiguity_status='pending_human_review_not_relabelled')
                       for r in combined_predictions if r['image_id'] in six_ids]
    save('six_plastic_failure_analysis.json', failure_results)
    sheets_for_six = [dict(r, provisional_label='plastic') for r in six]
    from phase15_material import sheets
    sheets(sheets_for_six, 'six-plastic')
    diagnostic = {}
    transformed = {'original': [], 'brightness_0.8': [], 'brightness_1.2': [], 'rotate90': [],
                   'scale0.65': [], 'center_occlusion15percent_area': [], 'outer_border_ablation': []}
    for r in dev:
        with Image.open(AI / r['file_path']) as src:
            original = ImageOps.exif_transpose(src).convert('RGB')
        base = transform(original)
        transformed['original'].append(base)
        transformed['brightness_0.8'].append(transform(ImageEnhance.Brightness(original).enhance(.8)))
        transformed['brightness_1.2'].append(transform(ImageEnhance.Brightness(original).enhance(1.2)))
        transformed['rotate90'].append(transform(original.transpose(Image.Transpose.ROTATE_90)))
        canvas = Image.new('RGB', (224, 224), (128, 128, 128))
        small = ImageOps.contain(original, (146, 146)); canvas.paste(small, ((224 - small.width) // 2, (224 - small.height) // 2))
        transformed['scale0.65'].append(transform(canvas))
        occlusion = base.clone(); occlusion[:, 69:155, 69:155] = .5
        transformed['center_occlusion15percent_area'].append(occlusion)
        border = base.clone(); border[:, :18] = .5; border[:, -18:] = .5; border[:, :, :18] = .5; border[:, :, -18:] = .5
        transformed['outer_border_ablation'].append(border)
    dev_scores = {}
    with torch.inference_mode():
        for name, tensors in transformed.items():
            values = []
            for start in range(0, len(tensors), 16):
                values.extend(logits(model, torch.stack(tensors[start:start + 16]).cuda()).softmax(1).cpu().tolist())
            dev_scores[name] = np.asarray(values)
    original = dev_scores['original']
    for name, p in dev_scores.items():
        diagnostic[name] = {'n': len(dev), 'top1_flips': int((p.argmax(1) != original.argmax(1)).sum()),
             'mean_absolute_probability_change': float(np.abs(p - original).mean()),
             'per_image': [{'image_id': r['image_id'], 'original_top1': CLASSES[int(original[i].argmax())],
                            'changed_top1': CLASSES[int(p[i].argmax())], 'scores': p[i].tolist()} for i, r in enumerate(dev)]}
    save('robustness_diagnostics.json', {'development_only': True, 'protected_samples_used': 0, 'variants': diagnostic,
         'background': 'Outer-border ablation is destructive context proxy; may hide material edges. No reviewed foreground masks for clean background replacement.',
         'camera_angle': '90-degree in-plane rotation only; perspective/camera viewpoint unmeasured',
         'scale': 'Full image shrunk onto gray canvas; includes object-size and crop/context changes',
         'occlusion': 'Evidence-removing center patch; sensitivity only, never assumed label-preserving training data',
         'multiple_objects': 'Natural multiple-object scenes require object-scope annotation; independent numeric evaluation unavailable'})
    times = []
    input_ = transformed['original'][0].unsqueeze(0).cuda()
    with torch.inference_mode():
        for _ in range(10):
            logits(model, input_).softmax(1); logits(ood, input_).softmax(1)
        torch.cuda.synchronize()
        for _ in range(50):
            start = time.perf_counter()
            logits(model, input_).softmax(1); logits(ood, input_).softmax(1)
            torch.cuda.synchronize(); times.append((time.perf_counter() - start) * 1000)
    combined['latency'] = {'batch1_sequential_forward_both_models_median_ms': float(np.median(times)),
         'p95_ms': float(np.percentile(times, 95)), 'n': 50, 'warmup': 10,
         'scope': 'GPU device-resident224 tensor FP32, both models always run; excludes preprocessing/transfers/browser; not simulated early exit',
         'material_batch16': timing, 'ood_batch16': ood_timing}
    save('ood_compatibility.json', combined)
    save('evaluation_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget(),
         'active_model_unchanged': True, 'candidate_training_runs': 0, 'ood_threshold_changed': False})
    print(json.dumps({'internal': metrics['internal_archive_regression']['accuracy'],
                     'combined_test': combined['splits']['test']['all'], 'ood_reproduction_error': delta}, indent=2), flush=True)


if __name__ == '__main__':
    evaluate()
