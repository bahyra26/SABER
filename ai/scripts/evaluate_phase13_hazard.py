"""Frozen battery localization and compatible image-screening comparisons."""
import json
import time
from collections import Counter
import numpy as np
from phase13_hazard import OUT, AI, SCREEN, read, save, budget, freeze_check, runtime, infer, gallery


def screening_outcome(score,threshold,available=True):
    if not available or score is None or not np.isfinite(score):
        return 'unavailable'
    if score>=threshold:
        return 'visible_hazard_indicator_detected'
    if score>=threshold/2:
        return 'uncertain'
    return 'no_supported_indicator_detected'


def image_metrics(rows,scores,threshold):
    truth=np.array([bool(r['objects']) for r in rows])
    pred=np.asarray(scores)>=threshold
    tp=int((truth & pred).sum());fp=int((~truth & pred).sum())
    fn=int((truth & ~pred).sum());tn=int((~truth & ~pred).sum())
    p=tp/(tp+fp) if tp+fp else 0
    r=tp/(tp+fn) if tp+fn else None
    return dict(images=len(rows),positive_images=int(truth.sum()),negative_images=int((~truth).sum()),
                tp=tp,fp=fp,fn=fn,tn=tn,precision=p,recall=r,
                f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0,
                f2=5*tp/(5*tp+4*fn+fp) if 5*tp+4*fn+fp else 0,
                false_negative_rate=fn/(tp+fn) if tp+fn else None,
                false_positive_rate=fp/(fp+tn) if fp+tn else None,
                confusion_actual_negative_positive_predicted_noindicator_indicator=[[tn,fp],[fn,tp]])


def select_threshold(rows,scores):
    if set(bool(r['objects']) for r in rows)!={False,True}:
        raise ValueError('Validation requires positive and negative controls')
    if not np.isfinite(scores).all() or len(scores)!=len(rows):
        raise ValueError('Invalid scores')
    analysis=[]
    for threshold in sorted({0.001,1.0,*[float(x) for x in scores if x>=0.001]}):
        m=image_metrics(rows,scores,threshold)
        analysis.append(dict(threshold=threshold,**m))
    eligible=[r for r in analysis if r['false_positive_rate']<=0.05]
    if not eligible:
        raise ValueError('No validation operating point meets negative-review constraint')
    best=max(eligible,key=lambda r:(r['f2'],r['threshold']))
    return best['threshold'],analysis


def xyxy(box):
    x,y,w,h=box
    return [x,y,x+w,y+h]


def iou(a,b):
    overlap=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1]))
    union=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-overlap
    return overlap/union if union else 0


def localization(rows,predictions,threshold):
    tp=fp=fn=0;small_total=small_found=0
    for row,pred in zip(rows,predictions):
        objects=[b for b in row['objects'] if b['normalized_label']=='battery']
        remaining=set(range(len(objects)));found=set()
        for p in sorted(pred,key=lambda x:-x['confidence']):
            if p['confidence']<threshold:
                continue
            matches=[(iou(p['xyxy'],xyxy(objects[i]['bbox_xywh'])),i) for i in remaining]
            overlap,index=max(matches,default=(0,None))
            if overlap>=0.5:
                tp+=1;remaining.remove(index);found.add(index)
            else:
                fp+=1
        fn+=len(remaining)
        is_small=lambda o:o['bbox_xywh'][2]*o['bbox_xywh'][3]*(640/max(int(row['width']),int(row['height'])))**2 < 32**2
        small_total+=sum(is_small(o) for o in objects)
        small_found+=sum(is_small(objects[i]) for i in found)
    return {'iou':0.5,'tp':tp,'fp':fp,'fn':fn,'precision':tp/(tp+fp) if tp+fp else 0,
            'recall':tp/(tp+fn) if tp+fn else None,'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0,
            'small_definition':'box area after proportional 640px letterbox scale < 32^2 pixels, scale=640/max(width,height)',
            'small_objects':small_total,'small_matched':small_found,'small_recall':small_found/small_total if small_total else None}


def predict(model,rows):
    all_predictions=[];times=[]
    started=time.perf_counter()
    for start in range(0,len(rows),8):
        batch=rows[start:start+8]
        results=model.predict([str(AI/r['file_path']) for r in batch],imgsz=640,conf=0.001,
                              device=0,batch=8,quantize=None,verbose=False,save=False,augment=False)
        for result in results:
            all_predictions.append([{'xyxy':b[:4],'confidence':b[4]} for b in result.boxes.data.cpu().tolist()])
            times.append(result.speed['inference'])
    return all_predictions,{'end_to_end_ms_per_image':(time.perf_counter()-started)*1000/len(rows),
            'median_reported_gpu_ms_per_image':float(np.median(times)),
            'p95_reported_gpu_ms_per_image':float(np.percentile(times,95)),
            'precision':'FP32; batched 8; framework inference timer; not browser/mobile latency'}


def score(predictions):
    return [max((p['confidence'] for p in preds),default=0) for preds in predictions]


def fixed_baseline_policies(test,bt,extra,eb,names):
    bi=next(int(k) for k,v in names.items() if v=='battery_review')
    output={'policy':'Fixed P(battery_review)>=0.5 and four-way top-1, no threshold fit or candidate change.',
            'primary_probability_05':image_metrics(test,bt[:,bi],0.5),
            'primary_top1':image_metrics(test,(bt.argmax(1)==bi).astype(float),0.5),'source_buckets':{}}
    for source in sorted({r['dataset_id'] for r in extra}):
        for label in sorted({r['provisional_label'] for r in extra if r['dataset_id']==source}):
            ids=[i for i,r in enumerate(extra) if r['dataset_id']==source and r['provisional_label']==label]
            output['source_buckets'][source+'/'+label]={'images':len(ids),
               'battery_probability_05_rate':float((eb[ids,bi]>=0.5).mean()),
               'battery_top1_rate':float((eb[ids].argmax(1)==bi).mean())}
    return output


def valid_material_controls(test,predictions,threshold,baseline_probabilities,names):
    indexes=[i for i,r in enumerate(test) if r['objective']=='material_classification']
    rows=[test[i] for i in indexes]
    scores=[score(predictions)[i] for i in indexes]
    material=next(int(k) for k,v in names.items() if v=='material_candidate')
    return {'candidate':image_metrics(rows,scores,threshold),
            'baseline_historical_generic_review':image_metrics(rows,1-baseline_probabilities[indexes,material],0.2),
            'source_labels_are_provisional_not_safety_verification':True}


def evaluate():
    from ultralytics import YOLO
    from phase13_trainer import ManifestValidator
    torch=runtime();freeze_check()
    if (OUT/'candidate_metrics.json').exists():
        raise FileExistsError('Frozen evaluation already exists')
    rows=read(OUT/'research_manifest.json')
    if read(OUT/'readiness.json')['manifest_sha256']!=__import__('storage_budget').sha256_file(OUT/'research_manifest.json'):
        raise ValueError('Manifest changed')
    model=YOLO(str(OUT/'train/weights/best.pt'))
    if read(OUT/'training_summary.json')['best_sha256']!=__import__('storage_budget').sha256_file(OUT/'train/weights/best.pt'):
        raise ValueError('Checkpoint changed')
    val=[r for r in rows if r['split']=='val'];test=[r for r in rows if r['split']=='test']
    vp,_=predict(model,val)
    threshold,analysis=select_threshold(val,score(vp))
    save('threshold_analysis.json',{'selected_threshold':threshold,'validation_only':True,'analysis':analysis,
                                   'validation_predictions':vp})
    # Test labels enter scoring only after the validation operating point is frozen.
    tp,latency=predict(model,test)
    dm=model.val(validator=ManifestValidator,data=str(OUT/'data.yaml'),split='test',device=0,
                 imgsz=640,batch=8,workers=0,conf=0.001,quantize=None,plots=True,
                 project=str(OUT),name='test_detection',exist_ok=False,save_json=False)
    negatives=[i for i,r in enumerate(test) if not r['objects']]
    primary=image_metrics(test,score(tp),threshold)
    loc=localization(test,tp,threshold)
    candidate={'threshold':threshold,'primary':primary,'localization':loc,
               'detection_map':{k:float(v) for k,v in dm.results_dict.items()},'latency':latency,
               'per_source':{},'negative_subgroups':{},'classes':{'battery':loc},'activation':False,
               'parameters':sum(p.numel() for p in model.model.parameters())}
    candidate['offline_outcomes']=dict(Counter(screening_outcome(s,threshold) for s in score(tp)))
    save('interpretation_contract.json',{'supported_indicators':['battery'],
         'unavailable_indicators':['medical_sharp','medical_item','hazard_label','visible_sharp_object','contamination'],
         'states':['visible_hazard_indicator_detected','no_supported_indicator_detected','uncertain','unavailable'],
         'uncertain_band':'Selected threshold/2 <= maximum battery confidence < selected threshold; provisional, uncalibrated.',
         'metrics_scope':'Reported binary indicator metrics use the selected threshold; uncertain is separately counted, not an approval.',
         'negative_meaning':'No supported battery indicator detected; no conclusion about other hazards or safety.',
         'mandatory_controls':['seller declarations','server-side policies','admin verification'],
         'integration_changed':False,'production_activation':False})
    for source in sorted({r['dataset_id'] for r in test}):
        ids=[i for i,r in enumerate(test) if r['dataset_id']==source]
        candidate['per_source'][source]=image_metrics([test[i] for i in ids],[score(tp)[i] for i in ids],threshold)
    for group in sorted({test[i]['provisional_label'] for i in negatives}):
        ids=[i for i in negatives if test[i]['provisional_label']==group]
        candidate['negative_subgroups'][group]=image_metrics([test[i] for i in ids],[score(tp)[i] for i in ids],threshold)
    hazards=read(OUT/'unified_annotation_inventory.json')
    failure_hashes={r['sha256'] for r in read(AI/'datasets/benchmarks/failure_cases_registry.json')['failure_cases']}
    external=[r for r in hazards if r['dataset_id']=='taco_hazard' and any(o['normalized_label']=='battery' for o in r['objects'])]
    old=[r for r in hazards if r['dataset_id']=='safety_screening_v1' and r['provisional_label']=='hazard_battery'
         and r['split']=='test' and r['processed_sha256'] not in failure_hashes]
    # Existing classification-only labels cannot supply localization ground truth.
    ep,_=predict(model,external);op,_=predict(model,old)
    candidate['source_heldout_taco']={'images':len(external),'image_recall':sum(s>=threshold for s in score(ep))/len(external),
          'localization':localization(external,ep,threshold),'predictions':ep,
          'image_ids':[r['image_id'] for r in external],'mixed_scene_ids':[r['image_id'] for r in external if len(r['objects'])>1],
          'note':'Two source-annotated battery scenes only; no population generalization claim or verified negative target.'}
    candidate['source_heldout_taco']['per_image']=[{'image_id':r['image_id'],'score':s,'detected':s>=threshold,
        'mixed_scene':len(r['objects'])>1,'localization':localization([r],[p],threshold)}
        for r,p,s in zip(external,ep,score(ep))]
    candidate['old_battery_source']={'images':len(old),'image_recall':sum(s>=threshold for s in score(op))/len(old),
          'predictions':op,'image_ids':[r['image_id'] for r in old],
          'note':'Classification source labels only, no localization metric; baseline has trained on this source family.'}
    known=[r for r in hazards if r['processed_sha256'] in failure_hashes]
    kp,_=predict(model,known) if known else ([],{})
    candidate['known_hazard_failures']=[dict(image_id=r['image_id'],sha256=r['processed_sha256'],score=s,
         decision='visible_hazard_indicator_detected' if s>=threshold else 'no_supported_indicator_detected') for r,s in zip(known,score(kp))]
    save('candidate_metrics.json',candidate)
    save('candidate_predictions.json',{'test_image_ids':[r['image_id'] for r in test],'predictions':tp})
    failures=[dict(r,score=s,error='battery_missed' if r['objects'] else 'battery_false_alert')
              for r,s in zip(test,score(tp)) if bool(r['objects'])!=(s>=threshold)]
    failures += [dict(r,score=s,error='source_heldout_battery_missed') for r,s in zip(external,score(ep)) if s<threshold]
    failures += [dict(r,score=s,error='old_battery_source_missed') for r,s in zip(old,score(op)) if s<threshold]
    for r,p in zip(test+external,tp+ep):
        detail=localization([r],[p],threshold)
        if detail['fn'] or detail['fp']:
            failures.append(dict(r,error='localization_disagreement',localization=detail,predictions=p))
    save('failure_case_inventory.json',failures);gallery(failures,'failure-review',boxes=True)
    baseline=YOLO(str(SCREEN)).model.cuda().eval()
    for r in val+test:
        r['y']=int(bool(r['objects']))
    bv,_=infer(baseline,val);bt,blatency=infer(baseline,test)
    names=baseline.names
    bi=next(k for k,v in names.items() if v=='battery_review')
    mi=next(k for k,v in names.items() if v=='medical_review')
    material=next(k for k,v in names.items() if v=='material_candidate')
    bthreshold,banalysis=select_threshold(val,bv[:,bi])
    extra=[r for r in hazards if r['dataset_id'] in {'openimages_v7_medical','hazmat13_symbols','taco_hazard'}
           or (r['dataset_id']=='safety_screening_v1' and r['split']=='test' and r['processed_sha256'] not in failure_hashes)]
    for r in extra:r['y']=0
    eb,_=infer(baseline,extra)
    groups={}
    for source in sorted({r['dataset_id'] for r in extra}):
        for label in sorted({r['provisional_label'] for r in extra if r['dataset_id']==source}):
            ids=[i for i,r in enumerate(extra) if r['dataset_id']==source and r['provisional_label']==label]
            groups[source+'/'+label]={'images':len(ids),'mean_battery_probability':float(eb[ids,bi].mean()),
                  'battery_recognition_at_validation_threshold':float((eb[ids,bi]>=bthreshold).mean()),
                  'medical_recognition_top1':float((eb[ids].argmax(1)==mi).mean()),
                  'generic_review_rate_historical_Pmaterial_below_08':float((eb[ids,material]<0.8).mean()),
                  'interpretation':'Source bucket recognition/review proxy; no localization or contamination ground truth.'}
    external_battery={}
    for name,target_rows in [('taco',external),('old_test_excluding_failures',old)]:
        ids={r['image_id'] for r in target_rows}
        indexes=[i for i,r in enumerate(extra) if r['image_id'] in ids]
        external_battery[name]={'images':len(indexes),'battery_recognition':float((eb[indexes,bi]>=bthreshold).mean()),
                               'generic_review':float((eb[indexes,material]<0.8).mean())}
    save('baseline_metrics.json',{'battery_threshold':bthreshold,'battery_primary':image_metrics(test,bt[:,bi],bthreshold),
         'historical_generic_review_on_primary':image_metrics(test,1-bt[:,material],0.2),
         'latency':blatency,'source_buckets':groups,'threshold_analysis':banalysis,
         'compatible_external_battery':external_battery,
         'unsupported_targets':['hazard_label','visible_sharp_object','exposed_needles'],
         'architecture':'YOLO26n-cls four-way 224px, classification only; no bounding boxes.'})
    save('baseline_predictions.json',{'test':bt.tolist(),'validation':bv.tolist(),'external':eb.tolist(),
                                    'external_image_ids':[r['image_id'] for r in extra],'class_names':names})
    save('baseline_fixed_policy_metrics.json',fixed_baseline_policies(test,bt,extra,eb,names))
    save('valid_material_control_metrics.json',valid_material_controls(test,tp,threshold,bt,names))
    freeze_check();save('storage_usage.json',budget())
    print(json.dumps({'candidate':primary,'localization':loc,'baseline':image_metrics(test,bt[:,bi],bthreshold)}),flush=True)


if __name__=='__main__':
    evaluate()
