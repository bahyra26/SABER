"""Descriptive source-label baselines and frozen legacy-model diagnostics; no training."""
import json
import time

import numpy as np
import torch
from PIL import Image, ImageEnhance, ImageOps
from torchvision.transforms.functional import normalize, to_tensor
from train_condition_classifier import model_for, MEAN, STD
from phase14_condition import AI, OUT, read, save, binary_metrics, budget, freeze_check


def tensor_for(row, brightness=1.):
    with Image.open(AI / row['file_path']) as source:
        image = ImageOps.exif_transpose(source).convert('RGB')
        image = ImageEnhance.Brightness(image).enhance(brightness)
        image = ImageOps.pad(image, (224, 224), method=Image.Resampling.BILINEAR,
                             color=tuple(round(v * 255) for v in MEAN))
    return normalize(to_tensor(image), MEAN, STD)


def run():
    if (OUT / 'baseline_results.json').exists():
        raise FileExistsError('Diagnostic results already exist')
    rows = read(OUT / 'inventory_audit.json')
    fruits = [r for r in rows if r['label_origin'] == 'source_provided']
    train = [r for r in fruits if r['original_split'] == 'train']
    test = [r for r in fruits if r['original_split'] == 'test']
    rate = float(np.mean([r['y'] for r in train]))
    species_rates = {species: float(np.mean([r['y'] for r in train if r['species'] == species]))
                     for species in sorted({r['species'] for r in fruits})}
    baseline = {'scope': 'Original 96-image source-label test; descriptive only, physical/capture independence unresolved',
                'threshold_policy': 'Fixed 0.5 with ties negative; never tuned on test',
                'majority_and_material_only': binary_metrics([r['y'] for r in test], [rate] * len(test), np.nextafter(.5, 1.)),
                'fruit_species_only': binary_metrics([r['y'] for r in test], [species_rates[r['species']] for r in test], np.nextafter(.5, 1.)),
                'train_prevalence': rate, 'train_species_prevalence': species_rates,
                'material_baseline_note': 'All fruit images are organic, so material category reduces to global prevalence',
                'per_image': [{'image_id': r['image_id'], 'y_source_proxy': r['y'],
                               'species_score': species_rates[r['species']], 'majority_score': rate} for r in test]}
    legacy = AI / 'experiments/condition-classifier-phase72-weak-v1'
    checkpoint = torch.load(legacy / 'best.pt', map_location='cpu', weights_only=False)
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    model = model_for(checkpoint['labels']).to(device)
    model.load_state_dict(checkpoint['model']); model.eval()
    thresholds = read(legacy / 'test_metrics.json')['thresholds']
    decay = checkpoint['labels'].index('visible_decay')
    mold = checkpoint['labels'].index('suspected_mold')

    def predict(subset, brightness=1.):
        result = []
        with torch.inference_mode():
            for start in range(0, len(subset), 16):
                images = torch.stack([tensor_for(r, brightness) for r in subset[start:start + 16]]).to(device)
                result.extend(model(images).sigmoid().float().cpu().tolist())
        return np.asarray(result)

    scores = predict(test)
    per_image = [dict(image_id=r['image_id'], image_path=r['file_path'], species=r['species'],
                      y_source_proxy=r['y'], legacy_decay_score=float(scores[i, decay]),
                      legacy_mold_score=float(scores[i, mold]),
                      decay_proxy_mismatch=bool((scores[i, decay] >= thresholds['visible_decay']) != r['y']),
                      human_verified=False) for i, r in enumerate(test)]
    old_metrics = binary_metrics([r['y'] for r in test], scores[:, decay], thresholds['visible_decay'])
    baseline['legacy_decay_head_incompatible_construct_proxy'] = old_metrics
    baseline['legacy_scope'] = ('Same 96 images, but visible_decay agent head and fresh/rotten source labels are different constructs. '
                                'Proxy agreement only; not validated deterioration accuracy and not a mold benchmark.')
    baseline['lightweight_new_classifier'] = {'status': 'not_trained_readiness_failed', 'metrics': None}
    baseline['per_species'] = {}
    for species in species_rates:
        indices = [i for i, r in enumerate(test) if r['species'] == species]
        subset = [test[i] for i in indices]
        baseline['per_species'][species] = {
            'majority_material': binary_metrics([r['y'] for r in subset], [rate] * len(subset), np.nextafter(.5, 1.)),
            'fruit_only': binary_metrics([r['y'] for r in subset], [species_rates[species]] * len(subset), np.nextafter(.5, 1.)),
            'legacy_decay_incompatible_proxy': binary_metrics([r['y'] for r in subset], scores[indices, decay], thresholds['visible_decay'])}
    save('baseline_results.json', baseline)
    save('legacy_test_predictions.json', {'thresholds_frozen_from_phase72': thresholds, 'images': per_image})
    save('failure_case_inventory.json', {'new_model_failures': [], 'new_model_status': 'not_trained',
         'legacy_proxy_mismatches': [r for r in per_image if r['decay_proxy_mismatch']],
         'dark_or_spotted_source_fresh_review_candidates': [r for r in per_image if r['species'] in {'banana', 'jujube'} and not r['y_source_proxy']],
         'interpretation': 'Source-proxy disagreements and review candidates; no new human-confirmed condition or mold false positives'})
    manifest = read(OUT / 'research_manifest.json')
    dev = []
    for species in sorted({r['species'] for r in manifest if r['split'] == 'train'}):
        for state in [0, 1]:
            dev.extend([r for r in manifest if r['split'] == 'train' and r['species'] == species and r['y'] == state][:2])
    original = predict(dev)
    paired = {}
    for factor in [.9, 1.1]:
        changed = predict(dev, factor)
        paired[str(factor)] = {'n': len(dev), 'mean_absolute_decay_score_change': float(np.abs(changed[:, decay] - original[:, decay]).mean()),
             'max_absolute_decay_score_change': float(np.abs(changed[:, decay] - original[:, decay]).max()),
             'decay_decision_flips': int(((original[:, decay] >= thresholds['visible_decay']) !=
                                         (changed[:, decay] >= thresholds['visible_decay'])).sum()),
             'per_image': [{'image_id': r['image_id'], 'original_score': float(original[i, decay]),
                            'changed_score': float(changed[i, decay])} for i, r in enumerate(dev)]}
    border = []
    for r in fruits:
        with Image.open(AI / r['file_path']) as src:
            rgb = np.asarray(ImageOps.exif_transpose(src).convert('RGB'), dtype=float)
        h, w = rgb.shape[:2]
        k = max(1, int(min(h, w) * .05))
        pixels = np.concatenate([rgb[:k].reshape(-1, 3), rgb[-k:].reshape(-1, 3),
                                 rgb[k:-k, :k].reshape(-1, 3), rgb[k:-k, -k:].reshape(-1, 3)])
        border.append({'image_id': r['image_id'], 'species': r['species'], 'y': r['y'],
                       'border_rgb_mean': pixels.mean(axis=0).tolist(), 'border_intensity': float(pixels.mean()),
                       'near_white_fraction': float((pixels.min(axis=1) > 230).mean())})
    save('border_context_statistics.json', {'measurements': border,
         'by_source_state': {str(y): {'n': sum(r['y'] == y for r in border),
             'mean_border_intensity': float(np.mean([r['border_intensity'] for r in border if r['y'] == y]))} for y in [0, 1]},
         'interpretation': 'Outer-border proxy, not an object mask or proof of background-only reliance'})
    save('shortcut_diagnostics.json', {'candidate_model': 'unavailable_no_training',
         'legacy_model': 'Phase72 MobileNetV3-Small visible_decay head; old frozen threshold',
         'development_images': len(dev), 'development_ids': [r['image_id'] for r in dev],
         'brightness_variation': paired,
         'brightness_limit': 'Mild multiplicative RGB changes preserve geometry but can alter/clamp subtle color evidence; diagnostic only',
         'background_sensitivity': {'status': 'unavailable', 'reason': 'No reviewed foreground masks; background replacement could erase deterioration evidence'},
         'object_preserving_crop': {'status': 'unavailable', 'reason': 'No reviewed fruit extent; arbitrary crops could cut lesions/fruit edges'},
         'capture_environment': 'Repeated light-colored setups and some cutout-like backgrounds observed; no independent capture evaluation',
         'watermarks': 'No verified watermark metadata; absence not established',
         'camera_angle': 'Related rotated views visually suspected; numeric model angle sensitivity not measured'})
    with torch.inference_mode():
        image = tensor_for(test[0]).unsqueeze(0).to(device)
        for _ in range(10):
            model(image).sigmoid()
        if device.type == 'cuda':
            torch.cuda.synchronize()
        times = []
        for _ in range(50):
            start = time.perf_counter()
            model(image).sigmoid()
            if device.type == 'cuda':
                torch.cuda.synchronize()
            times.append((time.perf_counter() - start) * 1000)
    save('model_size_latency.json', {'candidate_model': None, 'candidate_size_bytes': None,
         'candidate_latency_ms': None, 'legacy_checkpoint_bytes': (legacy / 'best.pt').stat().st_size,
         'legacy_checkpoint_sha256': read(OUT / 'freeze.json')[(legacy / 'best.pt').relative_to(AI).as_posix()],
         'legacy_device': str(device), 'gpu': torch.cuda.get_device_name(0) if device.type == 'cuda' else None,
         'legacy_fp32_forward_sigmoid_batch1_median_ms': float(np.median(times)), 'legacy_p95_ms': float(np.percentile(times, 95)),
         'scope': '50 repeats of one device-resident 224px input after 10 warmups; excludes decode/preprocess/transfers/browser'})
    save('evaluation_metrics.json', {'candidate': None, 'reason': 'Training gate failed',
         'baseline_reference': 'baseline_results.json', 'independent_source_n': 0, 'model_activated': False})
    save('confusion_matrix.json', {'candidate': None, 'label_order': ['source_fresh', 'source_rotten'],
         'majority': baseline['majority_and_material_only']['confusion_matrix_actual_rows_predicted_columns'],
         'fruit_only': baseline['fruit_species_only']['confusion_matrix_actual_rows_predicted_columns'],
         'legacy_incompatible_proxy': old_metrics['confusion_matrix_actual_rows_predicted_columns']})
    save('probe_verification.json', {'frozen_files_checked': freeze_check(), 'storage': budget()})
    print(json.dumps({k: v for k, v in baseline.items() if k not in {'per_image', 'per_species'}}, indent=2))


if __name__ == '__main__':
    run()
