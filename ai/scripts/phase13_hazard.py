"""Offline visible-indicator research. Never registers or serves a checkpoint."""

import argparse
import csv
import json
import os
import random
import time
from collections import Counter, defaultdict
from pathlib import Path

os.environ['YOLO_AUTOINSTALL'] = 'false'
from PIL import Image, ImageDraw, ImageOps
from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json
from phase12_ood import read, runtime, SCREEN, infer
from prepare_dataset import orientation_hashes
from build_benchmark_protection import ProtectedBenchmarkMatcher
from audit_and_build_manifests import _lsh_near_pairs

OUT = AI / 'experiments/phase13-hazard-v1'
PHASE12 = AI / 'experiments/phase12-ood-v1'


def save(name, value):
    write_json(OUT / name, value)


def budget(reserve=0):
    ref = read(PHASE12 / 'readiness.json')
    current, _ = directory_size_bytes(AI)
    charged = ref['prior_acquisition_peak_bytes'] + max(0, current - ref['baseline_ai_bytes'])
    if charged + reserve > 5_000_000_000:
        raise RuntimeError('Cumulative additional storage cap exceeded')
    return {'ai_bytes': current, 'conservative_cumulative_additional_bytes': charged,
            'cap_bytes': 5_000_000_000,
            'phase13_growth_bytes': current - read(OUT / 'initial_state.json')['ai_bytes']}


def validate_box(box, width, height):
    import math
    if len(box) != 4 or not all(math.isfinite(v) for v in box):
        raise ValueError('Nonfinite or malformed bounding box')
    x, y, w, h = box
    if min(x, y) < 0 or min(w, h) <= 0 or x+w > width+0.05 or y+h > height+0.05:
        raise ValueError('Out-of-bounds bounding box')
    return [(x+w/2)/width, (y+h/2)/height, w/width, h/height]


def validate_splits(rows, failure_hashes):
    groups = defaultdict(set)
    for r in rows:
        if r['split'] in {'train', 'val'} and r['processed_sha256'] in failure_hashes:
            raise ValueError('Historical failure in training/tuning')
        for key in ('processed_sha256', 'raw_sha256', 'capture_group', 'split_group', 'near_dup_group'):
            if r.get(key):
                groups[key, r[key]].add(r['split'])
    if any(len(s) > 1 for s in groups.values()):
        raise ValueError('Hash or capture group crosses splits')


def gallery(rows, prefix, boxes=False):
    for start in range(0, len(rows), 30):
        canvas = Image.new('RGB', (1500, 6*220), 'white')
        draw = ImageDraw.Draw(canvas)
        for offset, r in enumerate(rows[start:start+30]):
            im = Image.open(AI / r['file_path']).convert('RGB')
            if boxes:
                pen = ImageDraw.Draw(im)
                for b in r.get('objects', []):
                    x,y,w,h = b['bbox_xywh']
                    pen.rectangle((x,y,x+w,y+h), outline='red', width=3)
            im.thumbnail((295,180))
            x,y = (offset%5)*300, (offset//5)*220
            canvas.paste(im, (x,y))
            draw.text((x+2,y+182), f"{start+offset}: {r['image_id'][:35]}", fill='black')
            draw.text((x+2,y+199), r.get('original_label','')[:40], fill='black')
        canvas.save(OUT / f'{prefix}-{start//30+1:02d}.jpg', quality=85)


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    initial, _ = directory_size_bytes(AI)
    OUT.mkdir(parents=True)
    save('initial_state.json', {'ai_bytes': initial, 'activated': False})
    frozen = {}
    for r in read(AI / 'cleanup/pre_delete_protected_assets.json')['protected_files']:
        path = AI / r['path']
        if not path.is_file() or sha256_file(path) != r['sha256']:
            raise RuntimeError(f'Protected asset changed: {path}')
        frozen[r['path']] = r['sha256']
    for path in PHASE12.rglob('*'):
        if path.is_file():
            frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    inventory = list(csv.DictReader((AI/'datasets/manifests/image_inventory.csv').open(encoding='utf-8')))
    protected = read(AI/'datasets/benchmarks/protected_benchmarks_manifest.json')
    for r in protected['records']:
        if sha256_file(AI/r['path']) != r['sha256']:
            raise RuntimeError('Protected image changed')
    for rel in ['datasets/manifests/image_inventory.csv', 'datasets/manifests/dataset_registry.csv',
                'datasets/benchmarks/protected_benchmarks_manifest.json', 'datasets/benchmarks/failure_cases_registry.json']:
        frozen[rel] = sha256_file(AI/rel)
    merged, annotation_audit = {}, {}
    for directory in sorted((AI/'datasets/processed/visible_hazard_screening').iterdir()):
        records = read(directory/'records.json')
        coco_path = directory/'annotations_coco.json'
        by_name, cat_counts = {}, Counter()
        if coco_path.exists():
            coco = read(coco_path)
            categories = {r['id']:r['name'] for r in coco['categories']}
            by_id = defaultdict(list)
            for ann in coco['annotations']:
                by_id[ann['image_id']].append(ann)
            for im in coco['images']:
                objects=[]
                for ann in by_id[im['id']]:
                    normalized = validate_box(ann['bbox'], im['width'], im['height'])
                    label=categories[ann['category_id']]
                    mapped = ('battery' if directory.name=='recybat24' or label=='Battery' else
                              'medical_sharp' if label=='Syringe' else
                              'medical_item' if label=='Medical equipment' else
                              'visible_sharp_object' if label=='Broken glass' else None)
                    objects.append({'original_label': label, 'normalized_label': mapped,
                                    'bbox_xywh': ann['bbox'], 'bbox_xywhn': normalized,
                                    'source_annotation_id':ann['id'],
                                    'segmentation_preserved_in_source':bool(ann.get('segmentation')),
                                    'small_at_640':ann['bbox'][2]*ann['bbox'][3]*(640/max(im['width'],im['height']))**2 < 32**2})
                    cat_counts[label]+=1
                by_name[Path(im['file_name']).name]=objects
            frozen[coco_path.relative_to(AI).as_posix()] = sha256_file(coco_path)
        frozen[(directory/'records.json').relative_to(AI).as_posix()] = sha256_file(directory/'records.json')
        for r in records:
            merged[r['processed_sha256']] = dict(r, objects=by_name.get(Path(r['file_path']).name,[]))
        annotation_audit[directory.name]={'images':len(records),'objects_by_original_label':dict(cat_counts)}
    safety = read(AI/'datasets/safety-screening-v1/manifest.json')
    for r in safety.values():
        if r.get('sha256'):
            merged.setdefault(r['sha256'],dict(capture_group=r.get('capture_group',''),objects=[]))
    hazards=[]
    for r in inventory:
        if r['objective']!='visible_hazard_screening':
            continue
        extra=merged.get(r['processed_sha256'],{})
        r=dict(r, capture_group=extra.get('capture_group',''),objects=extra.get('objects',[]))
        path=AI/r['file_path']
        if sha256_file(path)!=r['processed_sha256']:
            raise RuntimeError('Inventory image changed')
        with Image.open(path) as im:
            im.load()
            if im.size!=(int(r['width']),int(r['height'])):
                raise ValueError('Dimensions mismatch')
        if r['dataset_id']=='recybat24':
            r['capture_group']='recybat24:unit_'+r['capture_group'].split(':unit_')[-1]
        hazards.append(r)
    failures={r['sha256'] for r in read(AI/'datasets/benchmarks/failure_cases_registry.json')['failure_cases']}
    matcher=ProtectedBenchmarkMatcher(protected)
    positives=[];excluded=[]
    for r in hazards:
        if r['dataset_id']!='recybat24':
            continue
        with Image.open(AI/r['file_path']) as im:
            x,y,w,h=r['objects'][0]['bbox_xywh']
            fps=[f'{v:032x}' for v in orientation_hashes(im.crop((x,y,x+w,y+h)))]
        r=dict(r,fingerprints=fps)
        match=matcher.match(raw_sha256=r['raw_sha256'],processed_sha256=r['processed_sha256'],
                            fingerprints=fps,capture_group=r['capture_group']) if r['split']=='train' else None
        if r['processed_sha256'] in failures or match:
            excluded.append(dict(r,reason='protected_or_historical_failure'))
        else:
            positives.append(r)
    selected=[]
    rng=random.Random(42)
    for group in ['organic','paper','plastic','textile','wood']:
        for split,n in [('train',16),('val',8),('test',12)]:
            candidates=[r for r in inventory if r['dataset_id']=='materials_five_expanded_v2'
                        and r['provisional_label']==group and r['split']==split
                        and r['processed_sha256'] not in failures]
            rng.shuffle(candidates)
            selected.extend(dict(r,objects=[],capture_group=merged.get(r['processed_sha256'],{}).get('capture_group','')) for r in candidates[:n])
    for split,n in [('train',20),('val',10),('test',20)]:
        candidates=[r for r in inventory if r['dataset_id']=='safety_screening_v1'
                    and r['objective']=='unknown_object_screening' and r['split']==split
                    and r['processed_sha256'] not in failures]
        rng.shuffle(candidates)
        selected.extend(dict(r,objects=[],capture_group=merged.get(r['processed_sha256'],{}).get('capture_group','')) for r in candidates[:n])
    save('negative_review_candidates.json',selected)
    gallery(selected,'negative-review')
    sample=[]
    for d in ['recybat24','openimages_v7_medical','hazmat13_symbols','taco_hazard']:
        group=[r for r in hazards if r['dataset_id']==d]
        sample.extend(group[::max(1,len(group)//20)][:20])
    save('annotation_review_index.json',sample)
    gallery(sample,'annotation-review',boxes=True)
    save('unified_annotation_inventory.json',hazards)
    save('positive_candidates.json',positives)
    save('excluded.json',excluded)
    save('class_mapping.json',{'trained':{0:'battery'},'provisional':['battery','medical_sharp','medical_item','hazard_label','visible_sharp_object'],
         'exclusions':{'medical_sharp':'19 syringe images / 28 boxes; needle visibility not assured; insufficient source-independent train/val/test',
                       'medical_item':'broad equipment taxonomy includes ordinary clinical devices; incomplete target-specific annotations',
                       'hazard_label':'39 images, image-level labels only; no bounding boxes, 13 grouped signs',
                       'visible_sharp_object':'15 broken-glass scenes (11/3/1 original train/val/test); no reliable blade/scalpel labels'},
         'policy':'Syringe is a review proxy, not proof of an exposed needle or infectious contamination.'})
    save('audit.json',{'inventory_count':len(inventory),'objectives':dict(Counter(r['objective'] for r in inventory)),
         'hazard_images':len(hazards),'sources':dict(Counter(r['dataset_id'] for r in hazards)),
         'annotations':annotation_audit,'protected_images_checked':len(protected['records']),
         'frozen_sha256':frozen,'human_verified':0,
         'baseline':'Four-way YOLO26n-cls image classifier, 224px; deterministic safety rules use declarations, not pixel detection.',
         'deployment_eligible':False})
    budget(300_000_000)
    print(json.dumps({'sources':dict(Counter(r['dataset_id'] for r in hazards)), 'negative_candidates':len(selected),'positive_candidates':len(positives)}),flush=True)


def build():
    receipt=read(OUT/'agent_negative_review.json')
    candidates=read(OUT/'negative_review_candidates.json')
    if receipt['reviewer_type']!='agent' or receipt['human_verified']:
        raise ValueError('Cannot fabricate human verification')
    decisions=receipt['decisions']
    if set(decisions)!=set(r['image_id'] for r in candidates):
        raise ValueError('Review receipt must cover every candidate')
    failures={r['sha256'] for r in read(AI/'datasets/benchmarks/failure_cases_registry.json')['failure_cases']}
    rows=read(OUT/'positive_candidates.json')
    negatives=[dict(r,negative_policy='agent visually assessed absence of visible battery at review resolution; other hazards unassessed',
                    agent_reviewed=True) for r in candidates if decisions[r['image_id']]=='no_visible_battery']
    for r in negatives:
        with Image.open(AI/r['file_path']) as im:
            r['fingerprints']=[f'{v:032x}' for v in orientation_hashes(im)]
    matcher=ProtectedBenchmarkMatcher(read(AI/'datasets/benchmarks/protected_benchmarks_manifest.json'))
    negatives=[r for r in negatives if r['split']!='train' or not matcher.match(raw_sha256=r['raw_sha256'],
               processed_sha256=r['processed_sha256'],fingerprints=r['fingerprints'],capture_group=r['capture_group'])]
    rows+=negatives
    pairs,_=_lsh_near_pairs(rows,8)
    crossings=[(i,j) for i,j,_ in pairs if rows[i]['split']!=rows[j]['split']]
    if crossings:
        raise ValueError(f'Cross-split near duplicates require exclusion: {crossings}')
    validate_splits(rows,failures)
    for split in ['train','val','test']:
        subset=[r for r in rows if r['split']==split]
        if sum(bool(r['objects']) for r in subset)<30 or sum(not r['objects'] for r in subset)<20:
            raise ValueError('Insufficient positive/negative split')
        (OUT/f'{split}.txt').write_text('\n'.join(str(AI/r['file_path']) for r in subset),encoding='utf-8')
    save('research_manifest.json',rows)
    save('deployment_candidates_manifest.json',[r for r in rows if r['deployment_training_eligible']=='true'])
    (OUT/'data.yaml').write_text(f'path: {OUT.as_posix()}\ntrain: train.txt\nval: val.txt\ntest: test.txt\nnames:\n  0: battery\n',encoding='utf-8')
    save('readiness.json',{'research_ready':True,'deployment_ready':False,'cross_split_near_pairs':0,
        'splits':{s:{'images':sum(r['split']==s for r in rows),'positive_images':sum(r['split']==s and bool(r['objects']) for r in rows),
                     'boxes':sum(len(r['objects']) for r in rows if r['split']==s)} for s in ['train','val','test']},
        'manifest_sha256':sha256_file(OUT/'research_manifest.json'),'human_verified':0,
        'threshold_protocol':'Validation only: maximize image-level F2 subject to negative battery-review rate <=5%; ties higher threshold.',
        'detector_selection':'Battery-only YOLO26n: 1240 source boxes, repository-compatible trainer, 640px preserves small objects. No architecture superiority claimed.',
        'limitations':['Source-provided positives, agent-reviewed negatives; no human verification.',
                      'RecyBat laboratory source confounding; evaluate TACO/old battery source separately.',
                      'Other hazard targets are unavailable, not negative.']})
    print(json.dumps(read(OUT/'readiness.json')),flush=True)


def freeze_check():
    for rel,digest in read(OUT/'audit.json')['frozen_sha256'].items():
        if sha256_file(AI/rel)!=digest:
            raise RuntimeError(f'Frozen asset changed: {rel}')


def train():
    import requests
    from ultralytics import YOLO
    torch=runtime()
    if not read(OUT/'readiness.json')['research_ready'] or (OUT/'train').exists():
        raise RuntimeError('Readiness failed or experiment already exists')
    freeze_check();budget(300_000_000)
    weights=OUT/'yolo26n.pt'
    if not weights.exists():
        url='https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt'
        response=requests.get(url,stream=True,timeout=60);response.raise_for_status()
        downloaded=0
        with weights.open('xb') as handle:
            for chunk in response.iter_content(1024*256):
                downloaded+=len(chunk)
                if downloaded>15_000_000:
                    raise RuntimeError('Unexpected detector weight size')
                handle.write(chunk)
        save('pretrained_weights.json',{'url':url,'bytes':downloaded,'sha256':sha256_file(weights),
             'license':'Ultralytics AGPL-3.0 obligations; image rights audited separately; no proprietary clearance.'})
    from phase13_trainer import ManifestTrainer
    settings=dict(data=str(OUT/'data.yaml'),device=0,epochs=30,patience=6,imgsz=640,batch=8,workers=0,
                  seed=42,deterministic=True,amp=True,optimizer='AdamW',lr0=0.001,weight_decay=0.0005,
                  project=str(OUT),name='train',exist_ok=False,cache=False,plots=True,save=True,save_period=-1,
                  mosaic=0,mixup=0,copy_paste=0,degrees=0,translate=0.05,scale=0.1,
                  fliplr=0,flipud=0,hsv_h=0,hsv_s=0.15,hsv_v=0.15,close_mosaic=0)
    save('training_config.json',dict(settings,initial_weights_sha256=sha256_file(weights),
         manifest_sha256=sha256_file(OUT/'research_manifest.json'),pretrained_model='YOLO26n detect',
         test_used_for_selection=False,activation=False))
    save('runtime.json',{'torch':torch.__version__,'cuda':torch.version.cuda,'gpu':torch.cuda.get_device_name(0)})
    model=YOLO(str(weights))
    model.add_callback('on_train_epoch_end',lambda trainer: save('storage_usage.json',budget(30_000_000)))
    torch.cuda.reset_peak_memory_stats()
    started=time.perf_counter()
    model.train(trainer=ManifestTrainer,**settings)
    save('training_summary.json',{'seconds':time.perf_counter()-started,
        'epochs_completed':model.trainer.epoch+1,'best_epoch':model.trainer.stopper.best_epoch,
        'peak_allocated_bytes':torch.cuda.max_memory_allocated(),'peak_reserved_bytes':torch.cuda.max_memory_reserved(),
        'best_sha256':sha256_file(OUT/'train/weights/best.pt'),'best_bytes':(OUT/'train/weights/best.pt').stat().st_size,
        'activated':False})
    freeze_check();save('storage_usage.json',budget())


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('stage',choices=['prepare','build','train'])
    globals()[parser.parse_args().stage]()
