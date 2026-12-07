"""Cross-domain diagnosis with immutable benchmarks and no automatic retraining."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from PIL import Image, ImageDraw
from storage_budget import AI_ROOT as AI, sha256_file, directory_size_bytes, write_json
from phase12_ood import read
from prepare_dataset import orientation_hashes
from build_benchmark_protection import ProtectedBenchmarkMatcher

OLD=AI/'experiments/phase13-hazard-v1'
OUT=AI/'experiments/phase131-hazard-recovery-v1'


def save(name,value):
    write_json(OUT/name,value)


def budget():
    base=read(AI/'experiments/phase12-ood-v1/readiness.json')
    current,_=directory_size_bytes(AI)
    charged=base['prior_acquisition_peak_bytes']+max(0,current-base['baseline_ai_bytes'])
    if charged>5_000_000_000:
        raise RuntimeError('Additional storage cap exceeded')
    return {'cumulative_additional_charged_bytes':charged,'cap_bytes':5_000_000_000,
            'phase131_growth_bytes':current-read(OUT/'initial_state.json')['ai_bytes']}


def freeze_check():
    changed=[]
    for rel,digest in read(OUT/'freeze.json').items():
        if not (AI/rel).is_file() or sha256_file(AI/rel)!=digest:
            changed.append(rel)
    if changed:
        raise RuntimeError(f'Previously frozen assets changed: {changed}')


def validate_development(rows,protected):
    hashes={r['sha256'] for r in protected['records']}
    captures=set(protected.get('protected_capture_groups',[]))
    for r in rows:
        if r['split']!='train' or r['processed_sha256'] in hashes or r.get('capture_group') in captures:
            raise ValueError('Benchmark or related capture in development queue')
        if r.get('object_boxes') is not None or r.get('human_verified') is not False:
            raise ValueError('Unreviewed image labels must not become verified boxes or empty negatives')


def sheets(rows,prefix):
    for start in range(0,len(rows),30):
        canvas=Image.new('RGB',(1500,1320),'white');pen=ImageDraw.Draw(canvas)
        for n,r in enumerate(rows[start:start+30]):
            with Image.open(AI/r['file_path']) as source:
                im=source.convert('RGB');im.thumbnail((295,180))
            x,y=(n%5)*300,(n//5)*220
            canvas.paste(im,(x,y));pen.text((x+2,y+182),f"{start+n}: {r['image_id']}",fill='black')
            pen.text((x+2,y+199),'BOXES MISSING - REVIEW PENDING',fill='black')
        canvas.save(OUT/f'{prefix}-{start//30+1:02d}.jpg',quality=85)


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    initial,_=directory_size_bytes(AI);OUT.mkdir(parents=True)
    save('initial_state.json',{'ai_bytes':initial,'training_runs':0,'activated':False})
    frozen=dict(read(OLD/'audit.json')['frozen_sha256'])
    for directory in [OLD,AI/'experiments/phase12-ood-v1']:
        for path in directory.rglob('*'):
            if path.is_file():frozen[path.relative_to(AI).as_posix()]=sha256_file(path)
    for name in ['PHASE13_HAZARD_SCREENING_REPORT.md','PHASE12_OOD_SCREENING_REPORT.md']:
        frozen['docs/'+name]=sha256_file(AI/'docs'/name)
    for name in ['phase13_hazard.py','phase13_trainer.py','evaluate_phase13_hazard.py']:
        frozen['scripts/'+name]=sha256_file(AI/'scripts'/name)
    existing=read(AI/'datasets/benchmarks/protected_benchmarks_manifest.json')
    records={r['sha256']:dict(r) for r in existing['records']}
    inventory=list(csv.DictReader((AI/'datasets/manifests/image_inventory.csv').open(encoding='utf-8')))
    byid={r['image_id']:r for r in inventory}
    metrics=read(OLD/'candidate_metrics.json')
    extra_ids=set(metrics['old_battery_source']['image_ids']+metrics['source_heldout_taco']['image_ids'])
    additions=[r for r in read(OLD/'research_manifest.json') if r['split']=='test']
    additions += [byid[i] for i in extra_ids]
    additions += [r for r in read(AI/'experiments/phase12-ood-v1/research_manifest.json') if r['split'] in {'test','regression','val'}]
    capture=set(existing.get('protected_capture_groups',[]))
    for r in additions:
        digest=r['processed_sha256']
        with Image.open(AI/r['file_path']) as im:
            fps=[f'{v:032x}' for v in orientation_hashes(im)]
        if digest not in records:
            records[digest]={'sha256':digest,'path':r['file_path'],'fingerprints':fps,
                'benchmarks':['phase131_locked_prior_evaluation'],'capture_group':r.get('capture_group'),
                'failure_tags':[]}
        if r.get('capture_group'):capture.add(r['capture_group'])
    for r in records.values():
        path=AI/r['path']
        if sha256_file(path)!=r['sha256']:raise ValueError('Protected image changed')
        frozen[r['path']]=r['sha256']
    payload={'records':list(records.values()),'protected_capture_groups':sorted(capture),
             'near_duplicate_hamming_threshold':8,'purpose':'All old benchmarks locked; no training or threshold tuning.'}
    save('protected_regressions_manifest.json',payload)
    matcher=ProtectedBenchmarkMatcher(payload)
    metadata=read(AI/'datasets/safety-screening-v1/manifest.json')
    byhash={r['sha256']:r for r in metadata.values() if r.get('sha256')}
    candidates=[];blocked=[]
    for r in inventory:
        if r['dataset_id']!='safety_screening_v1' or r['provisional_label']!='hazard_battery':continue
        path=AI/r['file_path'];meta=byhash[r['processed_sha256']]
        if sha256_file(path)!=r['processed_sha256']:raise ValueError('Battery source image changed')
        with Image.open(path) as im:
            im.load();fps=[f'{v:032x}' for v in orientation_hashes(im)]
            exif=im.getexif();orientation=exif.get(274,1)
            attributes={'width':im.width,'height':im.height,'exif_orientation':orientation}
        r=dict(r,capture_group=meta.get('capture_group') or '',fingerprints=fps,**attributes)
        match=matcher.match(raw_sha256=r['raw_sha256'],processed_sha256=r['processed_sha256'],
                            fingerprints=fps,capture_group=r['capture_group'])
        if r['split']!='train' or match:
            blocked.append(dict(r,reason=match or 'original_nontraining_split'))
        else:
            candidates.append(dict(r,role='annotation_candidate_only',object_boxes=None,
                annotation_status='missing_bbox_not_negative',human_verified=False,reviewer_decision='pending',
                original_source_path=meta.get('source_path'),source_dataset=meta.get('source_dataset')))
    candidates.sort(key=lambda r:r['image_id'])
    validate_development(candidates,payload)
    save('development_annotation_candidates.json',candidates);save('blocked_candidates.json',blocked)
    sheets(candidates,'annotation-queue')
    safety=read(OLD/'unified_annotation_inventory.json')
    coco=read(AI/'datasets/raw/taco-meta/annotations.json')
    battery_ids={r['id'] for r in coco['categories'] if r['name']=='Battery'}
    raw_taco_batteries=[r for r in coco['annotations'] if r['category_id'] in battery_ids]
    rb=[r for r in safety if r['dataset_id']=='recybat24']
    domain_boxes=[r for r in safety if r['dataset_id']!='recybat24' and any(o['normalized_label']=='battery' for o in r['objects'])]
    save('annotation_availability.json',{'legacy_battery_images':629,'legacy_splits':dict(Counter(r['split'] for r in inventory if r['dataset_id']=='safety_screening_v1' and r['provisional_label']=='hazard_battery')),
        'nonbenchmark_image_level_candidates':len(candidates),'blocked_candidates':len(blocked),
        'legacy_bbox_annotations':0,'recybat_images':len(rb),'recybat_boxes':sum(len(r['objects']) for r in rb),
        'cross_domain_box_images':len(domain_boxes),'cross_domain_box_images_locked':len(domain_boxes),
        'full_cached_taco_battery_boxes':len(raw_taco_batteries),'full_cached_taco_battery_image_ids':sorted({r['image_id'] for r in raw_taco_batteries}),
        'fresh_source_separated_test_images':0,'recovery_training_ready':False,
        'blockers':['No reliable nonbenchmark cross-domain battery boxes.','Existing image-level labels cannot become detector boxes.','Only two cross-domain TACO battery images, both locked regressions.','No fresh source-separated test set.'],
        'training_runs_executed':0,'human_verified_annotations':0})
    save('freeze.json',frozen);freeze_check();save('storage_usage.json',budget())
    print(json.dumps(read(OUT/'annotation_availability.json')),flush=True)


def reproduce(image_id):
    from ultralytics import YOLO
    from phase12_ood import runtime
    runtime();freeze_check()
    candidates=read(OUT/'development_annotation_candidates.json')
    row=next(r for r in candidates if r['image_id']==image_id)
    model=YOLO(str(OLD/'train/weights/best.pt'))
    result=model.predict(str(AI/row['file_path']),imgsz=640,rect=False,conf=0.001,device=0,
                         quantize=None,verbose=False)[0]
    maximum=max(result.boxes.conf.cpu().tolist(),default=0)
    threshold=read(OLD/'candidate_metrics.json')['threshold']
    evidence={'image_id':image_id,'source_role':'nonbenchmark_original_train_development',
              'maximum_confidence':maximum,'frozen_phase13_threshold':threshold,
              'detected':maximum>=threshold,'classes':result.boxes.cls.cpu().tolist()}
    save('minimal_reproduction.json',evidence);print(json.dumps(evidence),flush=True)
    assert maximum>=threshold,'Visible development battery not detected by frozen Phase 13 model'


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('stage',choices=['prepare','reproduce'])
    parser.add_argument('--image-id');args=parser.parse_args()
    prepare() if args.stage=='prepare' else reproduce(args.image_id)
