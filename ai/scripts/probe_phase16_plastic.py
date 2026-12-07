"""Small development-only OOD sensitivity probe, never threshold fitting."""
import json
import numpy as np
import torch
from PIL import Image, ImageEnhance, ImageOps
from ultralytics import YOLO
from ultralytics.data.augment import classify_transforms
from phase12_ood import runtime, logits, INITIAL
from phase16_combined import AI, OUT, P15, P12, read, save, freeze_check


def run():
    if (OUT / 'plastic_development_diagnostics.json').exists():
        raise FileExistsError('Development probe already exists')
    runtime(); torch.set_num_threads(2)
    rows = [r for r in read(P15 / 'development_diagnostic_manifest.json') if r['provisional_label'] == 'plastic']
    assert len(rows) == 5 and all(r['split'] == 'train' and not r['protected_match'] for r in rows)
    protected = {r['sha256'] for r in read(AI / 'experiments/phase14-organic-deterioration-v1/protected_evaluation_manifest.json')['records']}
    assert all(r['processed_sha256'] not in protected for r in rows)
    model = YOLO(str(INITIAL)).model
    model.model[-1].linear = torch.nn.Linear(model.model[-1].linear.in_features, 2)
    model.load_state_dict(torch.load(P12 / 'best.pt', map_location='cpu', weights_only=False)['model_state'])
    model = model.cuda().eval(); transform = classify_transforms(224)
    threshold = read(OUT / 'decision_policy_configuration.json')['ood_review_threshold']
    variants = {name: [] for name in ['original', 'brightness0.8', 'brightness1.2', 'rotation90', 'scale0.65', 'border_ablation']}
    for r in rows:
        with Image.open(AI / r['file_path']) as src:
            image = ImageOps.exif_transpose(src).convert('RGB')
        original = transform(image)
        variants['original'].append(original)
        variants['brightness0.8'].append(transform(ImageEnhance.Brightness(image).enhance(.8)))
        variants['brightness1.2'].append(transform(ImageEnhance.Brightness(image).enhance(1.2)))
        variants['rotation90'].append(transform(image.transpose(Image.Transpose.ROTATE_90)))
        canvas = Image.new('RGB', (224, 224), (128, 128, 128)); small = ImageOps.contain(image, (146, 146))
        canvas.paste(small, ((224 - small.width) // 2, (224 - small.height) // 2)); variants['scale0.65'].append(transform(canvas))
        border = original.clone(); border[:, :18] = .5; border[:, -18:] = .5; border[:, :, :18] = .5; border[:, :, -18:] = .5
        variants['border_ablation'].append(border)
    results = {}
    with torch.inference_mode():
        for name, tensors in variants.items():
            scores = logits(model, torch.stack(tensors).cuda()).softmax(1)[:, 1].cpu().tolist()
            results[name] = [{'image_id': r['image_id'], 'ood_score': float(score), 'review': score >= threshold}
                             for r, score in zip(rows, scores)]
    summary = {name: {'n': len(values), 'review_count': sum(r['review'] for r in values),
         'decision_flips_vs_original': sum(r['review'] != results['original'][i]['review'] for i, r in enumerate(values)),
         'mean_absolute_score_shift': float(np.mean([abs(r['ood_score'] - results['original'][i]['ood_score']) for i, r in enumerate(values)]))}
         for name, values in results.items()}
    save('plastic_development_diagnostics.json', {'n': len(rows), 'threshold': threshold, 'threshold_fitted': False,
         'selected_before_probe': 'Five nonprotected plastic training examples from frozen Phase15 development manifest',
         'image_ids': [r['image_id'] for r in rows], 'summary': summary, 'per_image': results,
         'source_limit': 'Some images may have been seen in OOD training; diagnostic sensitivity only, not independent accuracy',
         'interpretation': ['Transparent bottles, packaging/lids, small plastic objects and changing context are review candidates, not verified failure causes',
          'Brightness affects color/reflections; shrink/canvas changes scale and crop/context; border ablation may remove material pixels',
          'No verified segmentation, polymer labels, lighting metadata or matched cross-source identities isolate transparency/background/source as causes',
          'Known six test failures remain regression only and did not select thresholds or development examples'],
         'frozen_files_checked': freeze_check()})
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    run()
