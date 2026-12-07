"""Development-only numerical and preprocessing probes; no model selection."""
import time
import json
from collections import Counter
import numpy as np
from PIL import Image
from phase131_hazard import AI, OLD, OUT, read, save, freeze_check, budget
from phase12_ood import runtime, infer, SCREEN


def candidates_from_raw(output,end2end,nc):
    import torch
    from ultralytics.utils.ops import xywh2xyxy
    value=output[0] if isinstance(output,(tuple,list)) else output
    if end2end:
        if value.ndim!=3 or value.shape[-1]!=6:
            raise ValueError('Unexpected end-to-end output')
        return value[0]
    if value.ndim!=3 or value.shape[1]!=4+nc:
        raise ValueError('Unexpected dense detector output')
    boxes=xywh2xyxy(value[0,:4].T)
    scores,classes=value[0,4:].max(0)
    return torch.cat((boxes,scores[:,None],classes[:,None].float()),1)


def diagnostics():
    import torch
    import cv2
    from ultralytics import YOLO
    from ultralytics.utils.patches import imread
    from ultralytics.utils import nms,ops
    from ultralytics.data.augment import LetterBox
    from ultralytics.cfg import get_cfg
    from phase13_trainer import ManifestDataset
    torch=runtime();freeze_check()
    if (OUT/'development_probe_completed.json').exists():raise FileExistsError('Frozen probes exist')
    legacy=read(OUT/'development_annotation_candidates.json')
    protocol=read(OLD/'research_manifest.json')
    protected=read(OUT/'protected_regressions_manifest.json')
    hashes={r['sha256'] for r in protected['records']}
    captures=set(protected['protected_capture_groups'])
    rb=[r for r in protocol if r['split']=='train' and r['objects'] and r['processed_sha256'] not in hashes
        and r.get('capture_group') not in captures]
    rb_sample=[]
    for subtype in ['cylindric','pouch','prismatic']:
        rb_sample.extend([r for r in rb if r['original_label']==subtype][:2])
    selected=legacy[:12]+[legacy[i] for i in [60,120,180,240,300,360,420]]+rb_sample
    assert all(r['processed_sha256'] not in hashes for r in selected)
    assert len(rb_sample)==6
    model=YOLO(str(OLD/'train/weights/best.pt'))
    model.predict(str(AI/selected[0]['file_path']),imgsz=640,rect=False,conf=0.001,device=0,verbose=False)
    predictor=model.predictor;net=predictor.model.model;head=net.model[-1]
    architecture={'head':type(head).__name__,'classes':net.names,'nc':head.nc,'end2end':head.end2end,
                  'backend_end2end':predictor.model.end2end,'stride':int(net.stride.max()),
                  'parameters':sum(p.numel() for p in net.parameters()),'yaml':net.yaml}
    save('architecture_audit.json',architecture)
    threshold=read(OLD/'candidate_metrics.json')['threshold'];probes=[]
    for r in selected:
        image=imread(str(AI/r['file_path']))
        tensor=predictor.preprocess([image])
        padded=LetterBox((640,640),auto=False,stride=32)(image=image)
        manual=torch.from_numpy(np.ascontiguousarray(padded[:,:,::-1].transpose(2,0,1))).unsqueeze(0).cuda().float()/255
        tensor_error=float((tensor-manual).abs().max())
        assert tensor_error==0
        with torch.inference_mode():
            started=time.perf_counter();raw=net(tensor);torch.cuda.synchronize()
            milliseconds=(time.perf_counter()-started)*1000
            dense=candidates_from_raw(raw,head.end2end,head.nc)
            order=dense[:,4].argsort(descending=True)[:5]
            tops=dense[order].clone()
            tops[:,:4]=ops.scale_boxes(tensor.shape[2:],tops[:,:4],image.shape)
            # All normal single-class NMS settings must preserve the highest-confidence proposal.
            suppressed=nms.non_max_suppression(raw,0.001,0.7,nc=0,end2end=head.end2end)[0]
            score=float(dense[:,4].max());after=float(suppressed[:,4].max()) if len(suppressed) else 0
            if score>0.001:assert abs(after-score)<1e-6
            wrong_color=candidates_from_raw(net(tensor.flip(1)),head.end2end,head.nc)
        with Image.open(AI/r['file_path']) as pil:
            rgb=np.asarray(pil.convert('RGB'));orientation=pil.getexif().get(274,1)
            rgb_delta=int(np.abs(rgb.astype(int)-image[:,:,::-1].astype(int)).max()) if rgb.shape==image.shape else None
        probes.append({'image_id':r['image_id'],'file_path':r['file_path'],'role':'development_not_test',
          'source':r['dataset_id'],'source_shape':list(image.shape),'exif_orientation':orientation,
          'pil_opencv_rgb_max_difference':rgb_delta,'manual_preprocessing_max_error':tensor_error,
          'raw_output_shape':list(raw[0].shape),'raw_max_confidence':score,
          'proposals_above_0001':int((dense[:,4]>0.001).sum()),'after_nms_max_confidence':after,
          'frozen_threshold_detected':after>=threshold,'raw_top5_original_xyxy_conf_class':tops.cpu().tolist(),
          'wrong_channel_order_control_max_confidence':float(wrong_color[:,4].max()),
          'all_raw_classes_zero':bool((dense[:,5]==0).all()),'forward_ms':milliseconds,
          'raw_boxes_status':'machine predictions, unverified; never training annotations'})
    save('development_probe_completed.json',{'selected_threshold_unchanged':threshold,'images':probes,
          'hypotheses':['RGB/EXIF/resize mismatch','Output/class/NMS interpretation error','Annotation geometry error','Source/domain mismatch'],
          'threshold_tuned':False,'training_runs':0})
    geometry=[]
    for r in [r for r in protocol if r['objects']]:
        w,h=int(r['width']),int(r['height'])
        for b in r['objects']:
            x,y,bw,bh=b['bbox_xywh'];cx,cy,nw,nh=b['bbox_xywhn']
            geometry.append(max(abs((cx-nw/2)*w-x),abs((cy-nh/2)*h-y),abs(nw*w-bw),abs(nh*h-bh)))
    ds=ManifestDataset(rb_sample,imgsz=640,batch_size=8,augment=False,hyp=get_cfg(overrides={'imgsz':640}),
                       rect=False,cache=False,single_cls=False,stride=32,pad=0,task='detect',
                       classes=None,data={'names':{0:'battery'},'nc':1},fraction=1)
    tensor_checks=[]
    for i,r in enumerate(rb_sample):
        item=ds[i];image=imread(str(AI/r['file_path']))
        inference=predictor.preprocess([image]).cpu()[0]
        delta=float((item['img'].float()/255-inference).abs().max())
        pixel_error=int((item['img'].int()-(inference*255).round().int()).abs().max())
        tensor_checks.append({'image_id':r['image_id'],'validation_dataset_vs_predictor_max_error':delta,
                             'uint8_pixel_error':pixel_error})
        assert pixel_error==0 and delta<=1e-7
    save('annotation_preprocess_audit.json',{'recybat_bbox_roundtrips':len(geometry),'maximum_pixel_roundtrip_error':max(geometry),
         'source_coco_classes_preserved':True,'single_detector_class_battery_id':0,'recybat_tensor_checks':tensor_checks,
         'all_legacy_development_exif_orientation_one':all(r['exif_orientation']==1 for r in legacy),
         'legacy_annotations_are_image_level_only':all(int(r['bbox_count'])==0 and r['object_boxes'] is None for r in legacy)})
    ablations=[]
    for r in rb_sample:
        original=imread(str(AI/r['file_path']))
        with torch.inference_mode():
            for name in ['original','flat_white_background','flat_gray_background']:
                modified=original.copy() if name=='original' else np.full_like(original,255 if name=='flat_white_background' else 127)
                if name!='original':
                    for box in r['objects']:
                        x,y,w,h=box['bbox_xywh'];x0,y0=int(x),int(y);x1,y1=int(np.ceil(x+w)),int(np.ceil(y+h))
                        modified[y0:y1,x0:x1]=original[y0:y1,x0:x1]
                t=predictor.preprocess([modified]);d=candidates_from_raw(net(t),head.end2end,head.nc)
                ablations.append({'image_id':r['image_id'],'variant':name,'max_confidence':float(d[:,4].max()),
                    'detected':bool(d[:,4].max()>=threshold),'object_pixels_position_scale_unchanged':True,
                    'scope':'Synthetic background sensitivity probe only; never a real annotation or training sample.'})
    save('background_sensitivity.json',ablations)
    baseline=YOLO(str(SCREEN)).model.cuda().eval()
    classified=[]
    for r in selected:classified.append(dict(r,y=1))
    probs,timing=infer(baseline,classified);bi=next(k for k,v in baseline.names.items() if v=='battery_review')
    save('development_baseline_comparison.json',{'scope':'Diagnostic training-domain data; both models have seen their own source examples. Not independent performance.',
         'fixed_detector_threshold':threshold,'fixed_classifier_battery_threshold':0.5,
         'images':[{'image_id':r['image_id'],'source':r['dataset_id'],'classifier_battery_probability':float(p[bi]),
                    'classifier_recognized':bool(p[bi]>=0.5),'phase13_detector_recognized':q['frozen_threshold_detected']}
                   for r,p,q in zip(selected,probs,probes)],'classifier_latency':timing})
    freeze_check();save('storage_usage.json',budget())
    print(json.dumps({'probed_images':len(probes),'geometry_error':max(geometry),
          'legacy_detected':sum(p['frozen_threshold_detected'] for p in probes if p['source']=='safety_screening_v1'),
          'recybat_detected':sum(p['frozen_threshold_detected'] for p in probes if p['source']=='recybat24')}),flush=True)


if __name__=='__main__':diagnostics()
